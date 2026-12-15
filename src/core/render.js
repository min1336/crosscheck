/**
 * Rendering a report into the three shapes the app actually needs:
 *
 *   toMarkdown   — what the Rovo agent, the MCP tool and a human in a terminal read
 *   toAdf        — Atlassian Document Format, for POST /rest/api/3/issue/{key}/comment
 *   toPlainText  — wiki-markup body for the REST v2 fallback, when ADF is rejected
 *
 * The comment is capped on purpose: three findings with citations change behaviour,
 * twelve become noise and get ignored. Everything is deterministic — same report in,
 * same bytes out.
 *
 * One footer line carries the check ids (`cc-…`), which is how a later audit knows what
 * it has already said. It is visible on purpose: an HTML comment would render as debris
 * in a Jira comment, so pretending to be invisible is worse than being small.
 */

import { markerFor } from './audit.js';
import { SELF_NOTE } from './model.js';

const SEVERITY_LABEL = { high: 'HIGH', medium: 'MEDIUM', low: 'LOW' };
const DEFAULT_MAX = 3;

function headline(report) {
  if (report.total === 0) return 'Crosscheck: no contradictions found';
  const { high, medium, low } = report.counts;
  const parts = [high && `${high} high`, medium && `${medium} medium`, low && `${low} low`].filter(Boolean);
  return `Crosscheck found ${report.total} contradiction${report.total === 1 ? '' : 's'} (${parts.join(', ')})`;
}

function visible(report, { max, showReported }) {
  return report.findings.filter((f) => showReported || !f.alreadyReported).slice(0, max);
}

function idsLine(findings) {
  const ids = findings.map((f) => markerFor(f.fingerprint)).filter(Boolean);
  return ids.length ? `Check ids: ${ids.join(', ')}` : '';
}

export function toMarkdown(report, { max = DEFAULT_MAX, showReported = false } = {}) {
  const lines = [];
  const item = report.item ?? {};
  lines.push(`### ${headline(report)}`);
  lines.push('');
  lines.push(`${item.key ?? item.ari ?? 'work item'} — ${item.title ?? ''}${item.status ? ` · ${item.status}` : ''}`);

  if (report.total === 0) {
    lines.push('');
    lines.push(`Checked ${report.ruleCount ?? 6} rules against the Teamwork Graph; what the item says and what it shows agree.`);
    return lines.join('\n');
  }

  const shown = visible(report, { max, showReported });
  if (shown.length === 0) {
    lines.push('');
    lines.push('Every finding here has already been posted on this work item. Nothing new to raise.');
    return lines.join('\n');
  }

  for (const f of shown) {
    lines.push('');
    lines.push(`**[${SEVERITY_LABEL[f.severity] ?? 'INFO'}] ${f.ruleId}**`);
    lines.push(`- claims: ${f.claim}`);
    lines.push(`- graph: ${f.reality}`);
    lines.push(`- fix: ${f.fix}`);
  }

  const hidden = report.findings.filter((f) => showReported || !f.alreadyReported).length - shown.length;
  if (hidden > 0) {
    lines.push('');
    lines.push(`_${hidden} more finding${hidden === 1 ? '' : 's'} below the cap._`);
  }
  return lines.join('\n');
}

// --- Atlassian Document Format ---------------------------------------------

const text = (value, marks) => (marks ? { type: 'text', text: value, marks } : { type: 'text', text: value });
const bold = (value) => text(value, [{ type: 'strong' }]);
const paragraph = (...content) => ({ type: 'paragraph', content: content.length ? content : [] });

function bullet(items) {
  return {
    type: 'bulletList',
    content: items.map((parts) => ({ type: 'listItem', content: [paragraph(...parts)] }))
  };
}

/** Build an ADF document for a Jira issue comment. */
export function toAdf(report, { max = DEFAULT_MAX, showReported = false } = {}) {
  const content = [paragraph(bold(headline(report)))];

  if (report.total === 0) {
    content.push(paragraph(text(`Checked ${report.ruleCount ?? 6} rules against the Teamwork Graph; the item and the graph agree.`)));
    return { version: 1, type: 'doc', content };
  }

  const shown = visible(report, { max, showReported });
  if (shown.length === 0) {
    content.push(paragraph(text('Every finding here has already been posted on this work item.')));
    return { version: 1, type: 'doc', content };
  }

  for (const f of shown) {
    content.push(paragraph(bold(`[${SEVERITY_LABEL[f.severity] ?? 'INFO'}] ${f.ruleId}`)));
    content.push(bullet([
      [bold('claims: '), text(f.claim)],
      [bold('graph: '), text(f.reality)],
      [bold('fix: '), text(f.fix)]
    ]));
  }

  content.push(paragraph(text(`${SELF_NOTE} Remove a block above and re-run the audit to confirm it is resolved.`)));
  const ids = idsLine(shown);
  if (ids) content.push(paragraph(text(ids)));
  return { version: 1, type: 'doc', content };
}

/** Plain wiki-markup body, for the REST v2 fallback. */
export function toPlainText(report, { max = DEFAULT_MAX, showReported = false } = {}) {
  const out = [`*${headline(report)}*`];
  if (report.total === 0) {
    out.push(`Checked ${report.ruleCount ?? 6} rules against the Teamwork Graph; the item and the graph agree.`);
    return out.join('\n');
  }
  const shown = visible(report, { max, showReported });
  if (shown.length === 0) {
    out.push('Every finding here has already been posted on this work item.');
    return out.join('\n');
  }
  for (const f of shown) {
    out.push('');
    out.push(`*[${SEVERITY_LABEL[f.severity] ?? 'INFO'}] ${f.ruleId}*`);
    out.push(`* claims: ${f.claim}`);
    out.push(`* graph: ${f.reality}`);
    out.push(`* fix: ${f.fix}`);
  }
  out.push('');
  out.push(`${SELF_NOTE} Remove a block above and re-run the audit to confirm it is resolved.`);
  const ids = idsLine(shown);
  if (ids) out.push(ids);
  return out.join('\n');
}
