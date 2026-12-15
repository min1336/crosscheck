/**
 * Crosscheck — the engine wiring shared by every entry point.
 *
 * The Rovo actions, the issue panel resolver and the MCP tools all need the same
 * three things: real clients bound to the caller's identity, the key resolvers, and
 * `auditIssue`. Keeping them here (rather than in the handler module) means the panel
 * can use them without importing the handlers that import the panel.
 */

import { audit, buildContext } from './core/audit.js';
import { toMarkdown } from './core/render.js';
import { createJiraClient } from './adapters/jira.js';
import { createTwgClient } from './adapters/twg.js';

export const CONTEXT_WINDOW = 'P90D';

/** Resolve the Forge API object without a top-level import (keeps core test-runnable). */
async function forgeApi() {
  const mod = await import('@forge/api');
  return mod?.default ?? mod;
}

/** The real client factory: both APIs run as the current user, never as the app. */
export async function realClients() {
  const api = await forgeApi();
  const asUser = api.asUser();
  return {
    // `route` is required: the runtime rejects a plain string path ("You must create your
    // route using the 'route' export from '@forge/api'"). It encodes interpolated values,
    // so the work item key goes in as a value and never as raw path text.
    jira: createJiraClient((path, init) => asUser.requestJira(path, init), { route: api.route }),
    // The transport hands back an HTTP Response; the client normalises it. Passing the
    // Response through unchanged is the bug that makes every graph query look empty.
    twg: createTwgClient((query, variables) => asUser.requestTeamworkGraph(query, variables))
  };
}

export const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-[0-9]+$/;

/**
 * Resolve the work item key, preferring an explicit input and validating whatever we get.
 *
 * Atlassian's own action-context example shows `context.jira.issueKey: 1` — a number —
 * next to `issueId: 123`, and the documentation warns that inputs are model-extracted
 * and must not be trusted. Passing `1` to `/rest/api/3/issue/1` would produce a 404 that
 * reads like a permissions bug.
 */
export function issueKeyFrom(payload) {
  const candidates = [
    payload?.issueKey,
    payload?.context?.jira?.issueKey,
    payload?.context?.jira?.key,
    payload?.context?.issue?.key,
    payload?.context?.extension?.issue?.key,
    payload?.context?.issueKey
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && ISSUE_KEY.test(candidate.trim().toUpperCase())) {
      return candidate.trim().toUpperCase();
    }
  }
  return null;
}

export function cloudIdFrom(payload) {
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

  // An empty graph is not the same as a clean item. On a brand-new site the graph has no
  // rows for hours after the first issue exists, and a missing scope returns empty rows
  // rather than an error. Either way, saying "nothing contradicts itself" would be a guess
  // dressed as a finding, so the report says which it is.
  const rows = ctx.blockedBy.length + ctx.comments.length + ctx.artefacts.length + ctx.goals.length;
  // Anything the graph complained about while answering (a renamed Preview field, a
  // rate-limited page) is evidence about the evidence, so it goes in the report.
  for (const note of clients.twg.notes ?? []) {
    if (!warnings.includes(note)) warnings.push(note);
  }
  report.evidence = rows > 0 ? 'partial_or_full' : 'empty';
  if (rows === 0 && warnings.length === 0) {
    warnings.push(
      'the graph returned no rows for this work item — it may not be indexed yet, the graph scope may not be granted, or the item genuinely has no comments, links or goals'
    );
  }
  report.warnings = warnings;
  return { report, markdown: toMarkdown(report), item: ctx.item };
}
