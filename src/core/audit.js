/**
 * The audit: turn raw graph payloads into a ranked, de-duplicated, reproducible report.
 *
 * Two behaviours here matter more than the rules themselves:
 *
 *  1. `dedupe` — a finding is identified by a fingerprint over (rule, item, claim,
 *     reality). Re-running the audit on the same unchanged work item yields the same
 *     fingerprints, so the app can avoid re-posting the same comment. That is the
 *     difference between a tool a team keeps installed and one they mute in a week.
 *
 *  2. `alreadyReported` — a fingerprint found in an existing comment marker means a
 *     human has already been told. The report says so instead of pretending it is new.
 */

import { DEFAULT_CONFIG, RULES } from './rules.js';
import {
  isSelfAuthored,
  toArtefact,
  toComment,
  toTime,
  toWorkItem
} from './model.js';

const SEVERITY_WEIGHT = { high: 100, medium: 60, low: 25 };

/** FNV-1a, 32-bit. Small, stable, and needs no crypto import. */
export function hash32(input) {
  let h = 0x811c9dc5;
  const s = String(input);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Stable identity of a finding, so repeated audits do not repeat themselves. */
export function fingerprint(item, finding) {
  return hash32([finding.ruleId, item?.ari ?? '', finding.claim, finding.reality].join('\u0001'));
}

/** Marker written into a Jira comment so a later audit can recognise itself.
 *
 * Deliberately a visible token rather than an HTML comment: Jira Cloud renders `<!-- -->`
 * as literal text in a comment, so an "invisible" marker would show up as debris. A short
 * `cc-` prefixed id in one footer line is legible, unambiguous, and survives the trip
 * through both ADF and wiki markup.
 */
export function markerFor(fp) {
  return `cc-${fp}`;
}

/** True when a comment already carries this fingerprint. */
export function isReported(comments, fp) {
  const marker = markerFor(fp);
  return (comments ?? []).some((c) => typeof c.content === 'string' && c.content.includes(marker));
}

/**
 * Build the audit context from raw query results.
 * Raw shapes are the GraphQL `edges[].node` payloads; missing pieces are allowed.
 */
export function buildContext(raw = {}, { now = new Date().toISOString(), config = {} } = {}) {
  const item = toWorkItem(raw.item);
  if (!item) throw new Error('audit needs a work item with an id');

  const blockedBy = (raw.blockedBy ?? [])
    .map((node) => {
      if (!node) return { missing: true, done: false, key: null };
      const w = toWorkItem(node);
      return w ?? { missing: true, done: false, key: null };
    });

  const artefacts = (raw.artefacts ?? []).map(toArtefact).filter(Boolean);
  const comments = (raw.comments ?? []).map(toComment).filter(Boolean)
    // A comment this app wrote is not a teammate's claim — it quotes one. Keeping it in
    // the list (for its check ids) while marking it lets dedupe read it and the rules skip it.
    .map((c) => ({ ...c, selfAuthored: isSelfAuthored(c.content) }));

  const goals = (raw.goals ?? []).map((node) => {
    if (!node) return null;
    return {
      ari: node.id ?? null,
      title: node.summary ?? node.title ?? node.name ?? '',
      // Atlassian has moved goal target dates between fields across Preview versions;
      // check the plausible ones and give up quietly if none is present.
      targetAt: toTime(node.targetAt ?? node.targetDate ?? node.dueAt ?? node.targetDateAt)
    };
  }).filter(Boolean);

  return {
    item,
    blockedBy,
    artefacts,
    comments,
    goals,
    now: toTime(now) ?? Date.now(),
    config: { ...DEFAULT_CONFIG, ...config }
  };
}

/** Rank: severity first, then recency of the claim, then rule id for stability. */
function score(f, ctx) {
  const base = SEVERITY_WEIGHT[f.severity] ?? 0;
  // A shipped-but-open item is the most expensive error class, so it gets a nudge.
  const bias = f.ruleId === 'shipped_but_open' ? 10 : f.ruleId === 'blocked_by_shipped' ? 5 : 0;
  void ctx;
  return base + bias;
}

/**
 * Run the rules.
 * @param {object} ctx            from buildContext
 * @param {object} [opts]
 * @param {string[]} [opts.only]  restrict to these rule ids
 * @param {number} [opts.limit]   keep at most this many findings (after ranking)
 */
export function audit(ctx, opts = {}) {
  const requested = opts.only?.length ? opts.only : [];
  const rules = requested.length ? RULES.filter((r) => requested.includes(r.id)) : RULES;
  const unknownRules = requested.filter((id) => !RULES.some((r) => r.id === id));
  const findings = [];

  for (const rule of rules) {
    let f;
    try {
      f = rule.evaluate(ctx);
    } catch (err) {
      // A broken rule must never take the whole audit down: the other five are still true.
      findings.push({
        ruleId: rule.id,
        severity: 'low',
        claim: 'This rule could not be evaluated.',
        reality: String(err?.message ?? err),
        fix: 'Report this; the rule input was a shape it did not expect.',
        error: true
      });
      continue;
    }
    if (!f) continue;
    const fp = fingerprint(ctx.item, f);
    findings.push({
      ...f,
      fingerprint: fp,
      score: score(f, ctx),
      alreadyReported: isReported(ctx.comments, fp)
    });
  }

  findings.sort((a, b) => b.score - a.score || a.ruleId.localeCompare(b.ruleId));
  const limited = typeof opts.limit === 'number' ? findings.slice(0, opts.limit) : findings;

  const counts = limited.reduce((acc, f) => {
    acc[f.severity] = (acc[f.severity] ?? 0) + 1;
    return acc;
  }, { high: 0, medium: 0, low: 0 });

  return {
    item: {
      ari: ctx.item.ari,
      key: ctx.item.key,
      title: ctx.item.title,
      status: ctx.item.statusName,
      assignee: ctx.item.assignee?.name ?? null,
      dueAt: ctx.item.dueAt ? new Date(ctx.item.dueAt).toISOString().slice(0, 10) : null,
      webUrl: ctx.item.webUrl
    },
    findings: limited,
    counts,
    total: limited.length,
    unreported: limited.filter((f) => !f.alreadyReported).length,
    // A typo in a rule filter must not look like a clean bill of health: nothing was
    // checked, and saying "consistent" there is the worst possible failure mode for an auditor.
    verdict:
      limited.length > 0
        ? counts.high > 0
          ? 'contradicted'
          : 'needs_review'
        : rules.length === 0
          ? 'nothing_checked'
          : 'consistent',
    unknownRules,
    auditedAt: new Date(ctx.now).toISOString(),
    ruleCount: rules.length
  };
}

/** Aggregate several item reports into one team-level digest. */
export function digest(reports) {
  const merged = [];
  for (const r of reports ?? []) {
    for (const f of r.findings ?? []) merged.push({ ...f, itemKey: r.item?.key ?? null, itemUrl: r.item?.webUrl ?? null });
  }
  merged.sort((a, b) => b.score - a.score);
  const counts = merged.reduce((acc, f) => {
    acc[f.severity] = (acc[f.severity] ?? 0) + 1;
    return acc;
  }, { high: 0, medium: 0, low: 0 });
  return {
    itemsAudited: (reports ?? []).length,
    itemsWithFindings: (reports ?? []).filter((r) => (r.findings ?? []).length > 0).length,
    findings: merged,
    counts,
    total: merged.length,
    unreported: merged.filter((f) => !f.alreadyReported).length
  };
}
