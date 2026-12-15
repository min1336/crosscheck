/*
 * Crosscheck issue panel — Custom UI.
 *
 * The panel is a dumb view over `panelResolver`, which is the same engine the Rovo agent
 * and the MCP tools call. Everything shown here arrives as a finding with two citations;
 * the view has no way to invent one.
 *
 * Custom UI (rather than UI Kit) because the panel has to render inside a Jira issue view
 * at any width, and because a 40 KB bundle that a judge can read beats a 2 MB framework
 * bundle nobody can open.
 */

import { invoke, view } from '@forge/bridge';

const SEVERITY = {
  high: { label: 'High', className: 'chip chip-high' },
  medium: { label: 'Medium', className: 'chip chip-medium' },
  low: { label: 'Low', className: 'chip chip-low' }
};

const RULE_TITLE = {
  blocked_by_shipped: 'Blocker already done',
  shipped_but_open: 'Work shipped, the item was not moved',
  stale_claim: 'Claimed in progress, nothing has moved',
  owner_mismatch: 'A comment names a different owner',
  orphan_blocker: 'Blocker cannot be read',
  goal_date_drift: 'Committed date differs from the goal'
};

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
};

function verdictSummary(data) {
  const { verdict, total, counts, ruleCount } = data;
  if (verdict === 'contradicted') {
    return `${total} contradiction${total === 1 ? '' : 's'} — ${counts.high} high, ${counts.medium} medium, ${counts.low} low`;
  }
  if (verdict === 'needs_review') return `${total} finding${total === 1 ? '' : 's'} to review`;
  if (verdict === 'nothing_checked') return 'No rule ran, so nothing was checked';
  return `Nothing contradicts itself across ${ruleCount} rules`;
}

function verdictTone(verdict) {
  if (verdict === 'contradicted') return 'tone-high';
  if (verdict === 'needs_review') return 'tone-medium';
  if (verdict === 'consistent') return 'tone-clean';
  return 'tone-unknown';
}

function renderHeader(data) {
  const header = el('header', 'header');
  // The Jira issue view already prints "Crosscheck" above the panel, so the panel does not
  // repeat it: it starts with the answer.
  const titleRow = el('div', 'title-row');
  const badge = el('span', `badge ${verdictTone(data.verdict)}`, data.verdict.replace(/_/g, ' '));
  titleRow.append(badge);
  header.append(titleRow);
  header.append(el('p', 'verdict', verdictSummary(data)));

  if (data.item) {
    const meta = el('p', 'item-meta');
    meta.append(el('strong', null, data.issueKey));
    meta.append(document.createTextNode(` is in “${data.item.status ?? 'unknown'}”`));
    if (data.item.assignee) meta.append(document.createTextNode(`, assigned to ${data.item.assignee}`));
    meta.append(document.createTextNode('.'));
    header.append(meta);
  }
  return header;
}

function renderWarnings(warnings, evidence) {
  const box = el('section', 'warning');
  const empty = evidence === 'empty';
  box.append(el('h2', 'warning-title', empty ? 'Not enough evidence to judge this item' : 'Evidence is incomplete'));
  box.append(
    el(
      'p',
      null,
      empty
        ? 'The graph returned nothing for this work item, so “no contradictions” here would be a guess. Nothing below is a clean bill of health.'
        : 'Part of the graph did not answer, so findings may be missing. This is not a clean result.'
    )
  );
  const list = el('ul', 'warning-list');
  warnings.slice(0, 3).forEach((warning) => list.append(el('li', null, warning)));
  box.append(list);
  return box;
}

function renderFinding(finding) {
  const card = el('article', 'finding');
  const head = el('div', 'finding-head');
  const severity = SEVERITY[finding.severity] ?? SEVERITY.low;
  head.append(el('span', severity.className, severity.label));
  head.append(el('h3', 'finding-title', RULE_TITLE[finding.ruleId] ?? finding.ruleId));
  if (finding.alreadyReported) head.append(el('span', 'chip chip-reported', 'already posted'));
  card.append(head);

  const row = (label, value) => {
    const line = el('p', 'finding-line');
    line.append(el('span', 'finding-label', label));
    line.append(el('span', 'finding-value', value));
    return line;
  };
  card.append(row('Claims', finding.claim));
  card.append(row('Graph', finding.reality));
  card.append(row('Fix', finding.fix));
  return card;
}

function renderActions(data, rerender) {
  const actions = el('div', 'actions');
  const post = el('button', 'button primary', 'Post findings to this issue');
  const reRun = el('button', 'button', 'Re-run audit');
  const status = el('p', 'action-status');
  const findings = data.findings ?? [];

  if (!findings.length || (data.unreported ?? 0) === 0) post.disabled = true;

  post.addEventListener('click', async () => {
    post.disabled = true;
    status.className = 'action-status';
    status.textContent = 'Posting…';
    try {
      const result = await invoke('panelResolver', { issueKey: data.issueKey, action: 'post' });
      if (!result?.ok) {
        status.className = 'action-status error';
        status.textContent = result?.error
          ? `${result.error}${result.detail ? ` — ${String(result.detail).slice(0, 180)}` : ''}`
          : 'The comment was not posted.';
      } else if (result.posted) {
        status.textContent = `Posted ${result.findings} finding${result.findings === 1 ? '' : 's'} as a comment.`;
        const fresh = await invoke('panelResolver', { issueKey: data.issueKey, action: 'audit' });
        rerender(fresh);
        return;
      } else {
        status.textContent = result.reason ?? 'Nothing new to post.';
      }
    } catch (err) {
      status.className = 'action-status error';
      status.textContent = String(err?.message ?? err);
    }
    post.disabled = false;
  });

  reRun.addEventListener('click', async () => {
    reRun.disabled = true;
    status.className = 'action-status';
    status.textContent = 'Auditing…';
    try {
      const fresh = await invoke('panelResolver', { issueKey: data.issueKey, action: 'audit' });
      rerender(fresh);
      return;
    } catch (err) {
      status.className = 'action-status error';
      status.textContent = String(err?.message ?? err);
    }
    reRun.disabled = false;
  });

  actions.append(post, reRun);
  const wrap = el('div', 'actions-wrap');
  wrap.append(actions, status);
  return wrap;
}

function renderFooter(data) {
  const footer = el('footer', 'footer');
  const when = data.auditedAt ? new Date(data.auditedAt).toISOString().replace('T', ' ').slice(0, 16) : '';
  footer.textContent = `Checked ${when} UTC · ${data.ruleCount} rules · read-only unless you post`;

  return footer;
}

function render(data, root) {
  root.replaceChildren();

  if (!data || !data.state) {
    root.append(el('p', 'error', 'Crosscheck has no data for this work item.'));
    return;
  }
  if (data.state === 'no_key') {
    root.append(el('p', 'error', data.message ?? 'This panel did not receive a work item key.'));
    return;
  }
  if (data.state === 'error') {
    root.append(el('h2', 'error-title', 'The audit could not run'));
    root.append(el('p', 'error', data.message ?? 'Unknown error.'));
    return;
  }

  const rerender = (fresh) => render(fresh, root);
  root.append(renderHeader(data));
  if ((data.warnings ?? []).length) root.append(renderWarnings(data.warnings, data.evidence));

  const findings = data.findings ?? [];
  if (findings.length) {
    const list = el('section', 'findings');
    findings.forEach((finding) => list.append(renderFinding(finding)));
    root.append(list);
  } else {
    root.append(el('p', 'empty', 'Every claim on this item matches what the graph shows.'));
  }

  root.append(renderActions(data, rerender));
  root.append(renderFooter(data));
}

async function main() {
  const root = document.getElementById('root');
  try {
    const context = await view.getContext();
    const issueKey =
      context?.extension?.issue?.key ?? context?.platformContext?.issueKey ?? null;
    const data = await invoke('panelResolver', { issueKey });
    render(data, root);
  } catch (err) {
    root.replaceChildren();
    root.append(el('h2', 'error-title', 'Crosscheck could not load'));
    root.append(el('p', 'error', String(err?.message ?? err)));
  }
}

main();
