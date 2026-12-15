/**
 * Crosscheck — the three Rovo/MCP handlers.
 *
 * Split from the manifest entry module so the issue panel resolver can reuse the same
 * write path without importing the module that imports it.
 */

import { audit, digest } from './core/audit.js';
import { toAdf, toMarkdown, toPlainText } from './core/render.js';
import { auditIssue, cloudIdFrom, issueKeyFrom, realClients } from './engine.js';

/** Run a fetch, converting a failure into `{ error }` so one dead edge cannot sink the audit. */
async function safe(promise, label) {
  try {
    return { value: await promise };
  } catch (err) {
    return { error: `${label}: ${err?.message ?? err}` };
  }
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

      console.log(`crosscheck: posting ${report.total} findings to ${key} (unreported ${report.unreported})`);
      const result = await clients.jira.addComment(key, {
        // On a forced re-post, show the findings again; otherwise the comment would say
        // "everything here has already been posted" and post nothing useful.
        adf: toAdf(report, { showReported: Boolean(payload.force) }),
        text: toPlainText(report, { showReported: Boolean(payload.force) })
      });
      console.log(`crosscheck: posted to ${key} via ${result.via} as comment ${result.id}`);
      return { ok: true, posted: true, via: result.via, commentId: result.id, findings: report.total };
    } catch (err) {
      console.error(`crosscheck: posting to ${key} failed: ${err?.stack ?? err}`, err?.body ? JSON.stringify(err.body).slice(0, 500) : '');
      return { ok: false, error: String(err?.message ?? err), detail: err?.body ?? null, issueKey: key };
    }
  }

  return { auditWorkItem, auditMyWork, postFindingComment };
}

