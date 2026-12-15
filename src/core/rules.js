/**
 * The six contradiction rules.
 *
 * Each rule is a pure function of an audit context. A rule returns a finding or
 * null; it never throws and never fetches. Adding a rule means adding an object
 * here and a test in tests/rules.test.js — nothing else.
 *
 * Contract of a finding:
 *   ruleId    stable machine id (used for fingerprints and for `--only` filters)
 *   severity  high | medium | low
 *   claim     what the team asserts, with its source
 *   reality   what the graph shows, with its source
 *   fix       the smallest action that resolves the contradiction
 *
 * Both sides carry a source string (a Jira key, a URL, an ARI) because a finding
 * without a citation is an opinion.
 */

import {
  claimsProgress,
  claimedOwner,
  daysBetween,
  latestArtefactTime,
  latestComment,
  nodeTitle,
  samePerson,
  snippet,
  toComment
} from './model.js';

export const DEFAULT_CONFIG = {
  staleDays: 14,
  dateDriftDays: 3
};

function sourceOf(obj) {
  return obj?.webUrl ?? obj?.key ?? obj?.ari ?? 'graph';
}

/** Comments a person wrote. This app's own output quotes the claim it reports, so it is
 * not evidence of what the team believes; reading it back would mint a new finding every
 * time the app posts one. */
function humanComments(comments) {
  return (comments ?? []).filter((c) => !c?.selfAuthored);
}

function finding(ruleId, severity, claim, reality, fix) {
  return { ruleId, severity, claim, reality, fix };
}

export const RULES = [
  {
    id: 'blocked_by_shipped',
    title: 'Blocker already done',
    severity: 'high',
    evaluate(ctx) {
      if (ctx.item.done) return null;
      const shipped = (ctx.blockedBy ?? []).filter((b) => b && b.done === true);
      if (shipped.length === 0) return null;
      const names = shipped.map((b) => `${b.key ?? nodeTitle(b)} (${b.statusName ?? 'done'})`).join(', ');
      return finding(
        'blocked_by_shipped',
        'high',
        `Still recorded as blocked by ${names}.`,
        `Every blocking work item has reached a done status, so the block no longer exists — this item is free to move.`,
        `Clear the blocks link (or move the item to the next column); the dependency graph is out of date.`
      );
    }
  },

  {
    id: 'shipped_but_open',
    title: 'Work shipped, ticket not moved',
    severity: 'high',
    evaluate(ctx) {
      if (ctx.item.done) return null;
      const merged = (ctx.artefacts ?? []).filter((a) => a?.merged);
      const deployed = (ctx.artefacts ?? []).filter((a) => a?.deployed);
      if (merged.length === 0 && deployed.length === 0) return null;
      const listed = [...merged, ...deployed]
        .slice(0, 3)
        .map((a) => `${a.title || a.kind}${a.url ? ` <${a.url}>` : ''}`)
        .join('; ');
      const what = merged.length > 0 ? 'merged pull request' : 'successful deployment';
      return finding(
        'shipped_but_open',
        'high',
        `The work item is still in "${ctx.item.statusName ?? 'open'}".`,
        `A ${what} is linked to it: ${listed}.`,
        `Close the item, or reopen the decision in a comment if the merge was not the whole job.`
      );
    }
  },

  {
    id: 'stale_claim',
    title: 'Claimed in progress, nothing has moved',
    severity: 'medium',
    evaluate(ctx) {
      if (ctx.item.done) return null;
      const last = latestComment(humanComments(ctx.comments));
      if (!last || !claimsProgress(last.content)) return null;

      const idleDays = daysBetween(last.createdAt, ctx.now);
      if (idleDays === null || idleDays < ctx.config.staleDays) return null;

      // A pull request touched after the comment is a sign of movement, not staleness.
      const artefactTime = latestArtefactTime(ctx.artefacts);
      if (artefactTime !== null && artefactTime > last.createdAt) return null;

      return finding(
        'stale_claim',
        'medium',
        `"${snippet(last.content)}" — ${last.author ?? 'someone'}, ${Math.floor(idleDays)} days ago.`,
        `No pull request, comment or status change since then; no work is linked to this item.`,
        `Either this is genuinely in progress (say what moved and link it) or it is parked — set the status honestly so the plan stops counting on it.`
      );
    }
  },

  {
    id: 'owner_mismatch',
    title: 'A comment names a different owner',
    severity: 'medium',
    evaluate(ctx) {
      if (ctx.item.done) return null;
      const comments = [...humanComments(ctx.comments)].sort((a, b) => b.createdAt - a.createdAt);
      for (const c of comments.slice(0, 5)) {
        const claimed = claimedOwner(c.content);
        if (!claimed) continue;
        const actual = ctx.item.assignee?.name?.toLowerCase();
        if (!actual) {
          return finding(
            'owner_mismatch',
            'medium',
            `${c.author ?? 'A commenter'} names "${claimed}" as the owner (${snippet(c.content, 100)}).`,
            `The work item has no assignee at all.`,
            `Assign the item to ${claimed}, or correct the comment.`
          );
        }
        if (samePerson(claimed, actual)) return null;
        return finding(
          'owner_mismatch',
          'medium',
          `${c.author ?? 'A commenter'} names "${claimed}" as the owner (${snippet(c.content, 100)}).`,
          `The graph's current assignee is "${ctx.item.assignee.name}".`,
          `Confirm who owns this and make the assignee match — a stale name is how work falls between people.`
        );
      }
      return null;
    }
  },

  {
    id: 'orphan_blocker',
    title: 'Blocker cannot be read',
    severity: 'low',
    evaluate(ctx) {
      if (ctx.item.done) return null;
      const missing = (ctx.blockedBy ?? []).filter((b) => b && b.missing);
      if (missing.length === 0) return null;
      return finding(
        'orphan_blocker',
        'low',
        `The item is recorded as blocked by ${missing.length} work item(s) that cannot be read.`,
        `Those blockers are deleted, archived, or outside this app's permissions — the block may be imaginary.`,
        `Re-link the real blocker or remove the dead link.`
      );
    }
  },

  {
    id: 'goal_date_drift',
    title: 'Committed date differs from the goal',
    severity: 'medium',
    evaluate(ctx) {
      if (ctx.item.done || ctx.item.dueAt === null) return null;
      const goal = (ctx.goals ?? []).find((g) => g && g.targetAt !== null && g.targetAt !== undefined);
      if (!goal) return null;
      const drift = daysBetween(ctx.item.dueAt, goal.targetAt);
      if (drift === null || Math.abs(drift) <= ctx.config.dateDriftDays) return null;
      const dir = drift > 0 ? 'later' : 'earlier';
      return finding(
        'goal_date_drift',
        'medium',
        `This item is due ${new Date(ctx.item.dueAt).toISOString().slice(0, 10)}.`,
        `The linked goal "${goal.title || goal.ari}" is committed for ${new Date(goal.targetAt).toISOString().slice(0, 10)} — ${Math.abs(Math.round(drift))} days ${dir}.`,
        `Reconcile the two dates, or link the item to the goal it actually contributes to.`
      );
    }
  }
];

/** Rules keyed by id, for `--only` filters and for the MCP tool schema. */
export const RULES_BY_ID = Object.fromEntries(RULES.map((r) => [r.id, r]));

/** Comment nodes are normalised on the way in; re-exported so tests use one path. */
export { toComment };
