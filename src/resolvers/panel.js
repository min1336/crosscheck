/**
 * The issue panel resolver: the same audit, shaped for a small UI.
 *
 * This is the surface a judge sees first. A Rovo agent lives behind a chat box; the panel
 * sits in the issue view next to the status field the finding is about, which is where a
 * person decides to act on it.
 *
 * One resolver, two actions
 * -------------------------
 * For a Custom UI module, every bridge call lands on the module's resolver whatever
 * function key the frontend names, and Forge hands it a wrapper:
 *
 *   { call: { functionKey, payload }, context, extensionPayload, contextToken }
 *
 * A live test caught this by asking to post findings and getting the audit back. So the
 * resolver unwraps `call.payload`, reads the requested function key, and dispatches:
 * audit (default) or post — the post path being the same one the Rovo agent and the MCP
 * tool use. Tests call it with a bare payload, so both shapes are accepted.
 */

import { auditIssue, cloudIdFrom, issueKeyFrom, realClients } from '../engine.js';
import { makeHandlers } from '../handlers.js';

/** The cap is part of the product: three findings get fixed, twelve get ignored. */
const PANEL_LIMIT = 3;

function unwrap(payload = {}) {
  const call = payload?.call ?? {};
  const userPayload = call.payload ?? payload;
  return {
    userPayload,
    requested: call.functionKey ?? null,
    merged: { ...userPayload, context: payload?.context ?? userPayload.context }
  };
}

function viewModel(report) {
  return {
    verdict: report.verdict,
    evidence: report.evidence,
    counts: report.counts,
    total: report.total,
    unreported: report.unreported,
    auditedAt: report.auditedAt,
    ruleCount: report.ruleCount,
    warnings: report.warnings ?? [],
    findings: (report.findings ?? []).slice(0, PANEL_LIMIT).map((f) => ({
      ruleId: f.ruleId,
      severity: f.severity,
      claim: f.claim,
      reality: f.reality,
      fix: f.fix,
      alreadyReported: Boolean(f.alreadyReported)
    }))
  };
}

/** True when this call is the write action, however the frontend named it. */
function isPost(requested, userPayload) {
  return requested === 'postFindingComment' || userPayload?.action === 'post';
}

/**
 * Build a resolver around a client factory. Tests pass fakes; the manifest handler uses
 * the real Forge clients bound to the caller's identity.
 */
export function createPanelResolver(getClients = realClients) {
  const handlers = makeHandlers(getClients);

  return async function panelResolver(payload = {}) {
    const { userPayload, requested, merged } = unwrap(payload);
    const key = issueKeyFrom(merged);
    if (!key) {
      return {
        state: 'no_key',
        message: 'Crosscheck could not read the work item key from this panel context.'
      };
    }

    if (isPost(requested, userPayload)) {
      const result = await handlers.postFindingComment({ ...merged, issueKey: key });
      return { state: 'posted', issueKey: key, ...result };
    }

    if (requested === 'auditWorkItem' || userPayload?.action === 'audit') {
      const result = await handlers.auditWorkItem({ ...merged, issueKey: key });
      if (!result?.ok) return { state: 'error', issueKey: key, message: result?.error ?? 'the audit failed' };
      return { state: 'ready', issueKey: key, item: result.item ?? null, ...viewModel(result) };
    }

    try {
      const clients = await getClients();
      const { report, item } = await auditIssue({
        key,
        cloudId: cloudIdFrom(merged),
        clients,
        options: { limit: PANEL_LIMIT }
      });
      return {
        state: 'ready',
        issueKey: key,
        item: {
          key: item.key ?? key,
          title: item.title ?? '',
          status: item.statusName ?? null,
          assignee: item.assignee?.name ?? null,
          url: item.webUrl ?? null
        },
        ...viewModel(report)
      };
    } catch (err) {
      return {
        state: 'error',
        issueKey: key,
        message: String(err?.message ?? err)
      };
    }
  };
}

export const panelResolver = createPanelResolver();
