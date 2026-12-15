/**
 * Crosscheck — Forge entry points.
 *
 * Three exported functions back three manifest actions:
 *   auditWorkItem      (GET)    audit one work item
 *   auditMyWork        (GET)    audit everything assigned to the caller
 *   postFindingComment (UPDATE) write the findings onto the work item
 *
 * Everything below is glue. The judgement lives in src/core/ (pure, tested) and the
 * side effects live in src/adapters/ (injected, tested with fakes). The handlers are
 * built by `makeHandlers(getClients)` so tests can hand them fake clients without
 * touching Forge, and the module-level exports below are the real thing.
 */

import { audit, buildContext, digest } from './core/audit.js';
import { toAdf, toMarkdown, toPlainText } from './core/render.js';
import { createJiraClient } from './adapters/jira.js';
import { createTwgClient } from './adapters/twg.js';

const CONTEXT_WINDOW = 'P90D';

/** Resolve the Forge API object without a top-level import (keeps core test-runnable). */
async function forgeApi() {
  const mod = await import('@forge/api');
  return mod?.default ?? mod;
}

/** The real client factory: both APIs run as the current user, never as the app. */
async function realClients() {
  const api = await forgeApi();
  const asUser = api.asUser();
  return {
    jira: createJiraClient((path, init) => asUser.requestJira(path, init)),
    twg: createTwgClient((query, variables) => asUser.requestTeamworkGraph(query, variables))
  };
}

const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-[0-9]+$/;

/**
 * Resolve the work item key, preferring an explicit input and validating whatever we get.
 *
 * This is not paranoia. Atlassian's own action-context example shows
 * `context.jira.issueKey: 1` — a number — next to `issueId: 123` and `projectKey: "FAA"`,
 * and the documentation explicitly warns that inputs are model-extracted and must not be
 * trusted for anything load-bearing. Passing `1` to `/rest/api/3/issue/1` would produce a
 * 404 that reads like a permissions bug.
 */
function issueKeyFrom(payload) {
  const candidates = [
    payload?.issueKey,
    payload?.context?.jira?.issueKey,
    payload?.context?.jira?.key,
    payload?.context?.issue?.key
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && ISSUE_KEY.test(candidate.trim().toUpperCase())) {
      return candidate.trim().toUpperCase();
    }
  }
  return null;
}

function cloudIdFrom(payload) {
  return payload?.context?.cloudId ?? null;
}

/** Run a fetch, converting a failure into `{ error }` so one dead edge cannot sink the audit. */
async function safe(promise, label) {
  try {
    return { value: await promise };
  } catch (err) {
    return { error: `${label}: ${err?.message ?? err}` };
  }
}

/** Audit one issue key against injected clients. Returns `{ report, markdown }`. */
export async function auditIssue({ key, cloudId, clients, options = {} }) {
  const item = await clients.jira.getIssue(key, cloudId);
  if (!item?.id) throw new Error(`could not resolve an ARI for ${key}`);

  const warnings = [];
  const [blockedBy, comments, artefacts, goals] = await Promise.all([
    safe(clients.twg.fetchBlockedBy(item.id), 'blockers'),
    safe(clients.twg.fetchComments(item.id, CONTEXT_WINDOW), 'comments'),
    safe(clients.twg.fetchArtefacts(item.id), 'artefacts'),
    safe(clients.twg.fetchGoals(item.id), 'goals')
  ]);
  for (const r of [blockedBy, comments, artefacts, goals]) if (r.error) warnings.push(r.error);

  const ctx = buildContext(
    {
      item,
      blockedBy: blockedBy.value ?? [],
      comments: comments.value ?? [],
      artefacts: artefacts.value ?? [],
      goals: goals.value ?? []
    },
    { now: options.now ?? new Date().toISOString(), config: options.config }
  );

  const report = audit(ctx, { only: options.only, limit: options.limit });
  report.warnings = warnings;
  return { report, markdown: toMarkdown(report) };
}

/** Build the three manifest handlers around a client factory. */
export function makeHandlers(getClients = realClients) {
  async function auditWorkItem(payload = {}) {
    const key = issueKeyFrom(payload);
    if (!key) {
      return {
        ok: false,
        error: 'No work item key was provided. Pass issueKey in the form "PROJ-123". The issue view context does not always carry a usable key.',
        hint: 'Try: audit PROJ-123'
      };
    }
    try {
      const clients = await getClients();
      const { report, markdown } = await auditIssue({
        key,
        cloudId: cloudIdFrom(payload),
        clients,
        options: { only: payload.rules, limit: payload.limit }
      });
      return { ok: true, ...report, markdown };
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err), issueKey: key };
    }
  }

  async function auditMyWork(payload = {}) {
    try {
      const clients = await getClients();
      const userAri = await clients.jira.getCurrentUserAri();
      if (!userAri) return { ok: false, error: 'Could not resolve the current user.' };

      const limit = Number.isFinite(Number(payload.limit)) ? Math.max(1, Math.min(20, Number(payload.limit))) : 8;
      const nodes = await clients.twg.fetchMyWork(userAri, limit);
      const open = nodes.filter((n) => String(n?.status?.statusCategory?.key ?? '').toLowerCase() !== 'done');

      const reports = [];
      const skipped = [];
      for (const node of open.slice(0, limit)) {
        if (!node?.key) continue;
        const result = await safe(
          auditIssue({ key: node.key, cloudId: cloudIdFrom(payload), clients, options: { only: payload.rules } }),
          node.key
        );
        if (result.value) reports.push(result.value.report);
        else skipped.push(result.error);
      }

      const summary = digest(reports);
      const markdown = [
        `### Crosscheck: ${summary.itemsWithFindings}/${summary.itemsAudited} open items contradict themselves`,
        '',
        ...summary.findings.slice(0, 6).map((f) => `- **[${f.severity}] ${f.itemKey} · ${f.ruleId}** — ${f.claim}`)
      ].join('\n');

      return {
        ok: true,
        audited: summary.itemsAudited,
        itemsWithFindings: summary.itemsWithFindings,
        counts: summary.counts,
        findings: summary.findings,
        skipped,
        markdown
      };
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err) };
    }
  }

  async function postFindingComment(payload = {}) {
    const key = issueKeyFrom(payload);
    if (!key) return { ok: false, error: 'No work item key was provided in the form "PROJ-123".' };
    try {
      const clients = await getClients();
      const { report } = await auditIssue({ key, cloudId: cloudIdFrom(payload), clients });

      if (report.total === 0) {
        return { ok: true, posted: false, reason: 'nothing to report', markdown: toMarkdown(report) };
      }
      if (report.unreported === 0 && !payload.force) {
        return {
          ok: true,
          posted: false,
          reason: 'every current finding is already on the item',
          markdown: toMarkdown(report)
        };
      }
      if (payload.dryRun) {
        return {
          ok: true,
          posted: false,
          dryRun: true,
          markdown: toMarkdown(report, { showReported: Boolean(payload.force) }),
          adf: toAdf(report, { showReported: Boolean(payload.force) })
        };
      }

      const result = await clients.jira.addComment(key, {
        // On a forced re-post, show the findings again; otherwise the comment would say
        // "everything here has already been posted" and post nothing useful.
        adf: toAdf(report, { showReported: Boolean(payload.force) }),
        text: toPlainText(report, { showReported: Boolean(payload.force) })
      });
      return { ok: true, posted: true, via: result.via, commentId: result.id, findings: report.total };
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err), issueKey: key };
    }
  }

  return { auditWorkItem, auditMyWork, postFindingComment };
}

const handlers = makeHandlers();

// Manifest function handlers: `index.auditWorkItem` etc.
export const auditWorkItem = handlers.auditWorkItem;
export const auditMyWork = handlers.auditMyWork;
export const postFindingComment = handlers.postFindingComment;
