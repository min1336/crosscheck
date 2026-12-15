import test from 'node:test';
import assert from 'node:assert/strict';

import { auditIssue, makeHandlers } from '../src/index.js';
import { markerFor } from '../src/core/audit.js';
import { NOW, comment, doneItem, pullRequest } from './helpers.js';

/** A clients object that answers like the real adapters, without Forge. */
function fakeClients(overrides = {}) {
  const calls = { addComment: [], getIssue: [] };
  const base = {
    jira: {
      async getIssue(key, cloudId) {
        calls.getIssue.push({ key, cloudId });
        return {
          id: `ari:cloud:jira:${cloudId}:issue/10001`,
          key,
          summary: 'Add retry to the uploader',
          description: '',
          status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          assignee: { name: 'Mira Han' },
          reporter: { name: 'Sara' },
          dueAt: null,
          resolvedAt: null,
          createdAt: Date.parse('2026-11-01T00:00:00.000Z'),
          webUrl: `https://example.atlassian.net/browse/${key}`
        };
      },
      async getCurrentUserAri() {
        return 'ari:cloud:identity::user/acc-1';
      },
      async addComment(key, payload) {
        calls.addComment.push({ key, payload });
        return { ok: true, via: 'adf', id: '9001' };
      }
    },
    twg: {
      async fetchBlockedBy() {
        return overrides.blockedBy ?? [];
      },
      async fetchComments() {
        return overrides.comments ?? [];
      },
      async fetchArtefacts() {
        return overrides.artefacts ?? [];
      },
      async fetchGoals() {
        return overrides.goals ?? [];
      },
      async fetchMyWork() {
        return overrides.myWork ?? [];
      }
    }
  };
  if (overrides.breakArtefacts) {
    base.twg.fetchArtefacts = async () => {
      throw new Error('artefacts: scope not granted');
    };
  }
  return { clients: base, calls };
}

const ctx = { context: { cloudId: 'site-1' } };

test('auditIssue returns a report and markdown for one key', async () => {
  const { clients } = fakeClients({ artefacts: [pullRequest('MERGED')] });
  const { report, markdown } = await auditIssue({ key: 'PROJ-1', cloudId: 'site-1', clients, options: { now: NOW } });
  assert.equal(report.item.key, 'PROJ-1');
  assert.equal(report.findings[0].ruleId, 'shipped_but_open');
  assert.match(markdown, /shipped_but_open/);
});

test('auditIssue turns a dead graph edge into a warning, not a failure', async () => {
  const { clients } = fakeClients({ breakArtefacts: true });
  const { report } = await auditIssue({ key: 'PROJ-1', cloudId: 'site-1', clients, options: { now: NOW } });
  assert.equal(report.warnings.length, 1);
  assert.match(report.warnings[0], /^artefacts: .*scope not granted/);
  assert.equal(report.findings.length, 0);
});

test('auditWorkItem needs a key and says how to supply one', async () => {
  const { clients } = fakeClients();
  const { auditWorkItem } = makeHandlers(async () => clients);
  const res = await auditWorkItem({ ...ctx });
  assert.equal(res.ok, false);
  assert.match(res.error, /issueKey/);
});

test('auditWorkItem reads the key from the Jira context when it is not an input', async () => {
  const { clients } = fakeClients();
  const { auditWorkItem } = makeHandlers(async () => clients);
  const res = await auditWorkItem({ context: { cloudId: 'site-1', jira: { issueKey: 'PROJ-7' } } });
  assert.equal(res.ok, true);
  assert.equal(res.item.key, 'PROJ-7');
});

test('auditWorkItem refuses a numeric issueKey from the context instead of building a bad URL', async () => {
  // Atlassian's action-context example shows context.jira.issueKey as a number.
  const { clients } = fakeClients();
  const { auditWorkItem } = makeHandlers(async () => clients);
  const res = await auditWorkItem({ context: { cloudId: 'site-1', jira: { issueKey: 1, issueId: 123 } } });
  assert.equal(res.ok, false);
  assert.match(res.error, /PROJ-123/);
});

test('auditWorkItem normalises a lowercase key', async () => {
  const { clients } = fakeClients();
  const { auditWorkItem } = makeHandlers(async () => clients);
  const res = await auditWorkItem({ issueKey: 'proj-9', ...ctx });
  assert.equal(res.ok, true);
  assert.equal(res.item.key, 'PROJ-9');
});

test('auditWorkItem reports a client failure as ok:false rather than throwing', async () => {
  const { auditWorkItem } = makeHandlers(async () => {
    throw new Error('no atlassian connection');
  });
  const res = await auditWorkItem({ issueKey: 'PROJ-1', ...ctx });
  assert.equal(res.ok, false);
  assert.match(res.error, /atlassian/);
});

test('auditWorkItem honours a rule filter', async () => {
  const { clients } = fakeClients({ blockedBy: [doneItem()], artefacts: [pullRequest('MERGED')] });
  const { auditWorkItem } = makeHandlers(async () => clients);
  const res = await auditWorkItem({ issueKey: 'PROJ-1', rules: ['blocked_by_shipped'], ...ctx });
  assert.equal(res.total, 1);
  assert.equal(res.findings[0].ruleId, 'blocked_by_shipped');
});

test('postFindingComment previews without writing when dryRun is set', async () => {
  const { clients, calls } = fakeClients({ artefacts: [pullRequest('MERGED')] });
  const { postFindingComment } = makeHandlers(async () => clients);
  const res = await postFindingComment({ issueKey: 'PROJ-1', dryRun: true, ...ctx });
  assert.equal(res.posted, false);
  assert.equal(res.dryRun, true);
  assert.equal(res.adf.type, 'doc');
  assert.equal(calls.addComment.length, 0);
});

test('postFindingComment writes once and reports the transport it used', async () => {
  const { clients, calls } = fakeClients({ artefacts: [pullRequest('MERGED')] });
  const { postFindingComment } = makeHandlers(async () => clients);
  const res = await postFindingComment({ issueKey: 'PROJ-1', ...ctx });
  assert.equal(res.posted, true);
  assert.equal(res.via, 'adf');
  assert.equal(res.commentId, '9001');
  assert.equal(calls.addComment.length, 1);
});

test('postFindingComment does not re-post a finding already on the item', async () => {
  const probe = fakeClients({ artefacts: [pullRequest('MERGED')] });
  const first = await auditIssue({ key: 'PROJ-1', cloudId: 'site-1', clients: probe.clients, options: { now: NOW } });
  const fp = first.report.findings[0].fingerprint;

  const { clients, calls } = fakeClients({
    artefacts: [pullRequest('MERGED')],
    comments: [comment(`already here ${markerFor(fp)}`, 1)]
  });
  const { postFindingComment } = makeHandlers(async () => clients);
  const res = await postFindingComment({ issueKey: 'PROJ-1', ...ctx });
  assert.equal(res.posted, false);
  assert.match(res.reason, /already/);
  assert.equal(calls.addComment.length, 0);
});

test('postFindingComment says there is nothing to report on a clean item', async () => {
  const { clients, calls } = fakeClients();
  const { postFindingComment } = makeHandlers(async () => clients);
  const res = await postFindingComment({ issueKey: 'PROJ-1', ...ctx });
  assert.equal(res.posted, false);
  assert.match(res.reason, /nothing to report/);
  assert.equal(calls.addComment.length, 0);
});

test('auditMyWork skips items that are already done', async () => {
  const { clients } = fakeClients({
    myWork: [
      { ...doneItem({ key: 'PROJ-9' }) },
      { id: 'ari:x', key: 'PROJ-3', status: { statusCategory: { key: 'indeterminate' } } }
    ]
  });
  const { auditMyWork } = makeHandlers(async () => clients);
  const res = await auditMyWork({ ...ctx });
  assert.equal(res.ok, true);
  assert.equal(res.audited, 1);
});

test('auditMyWork reports items it could not audit instead of hiding them', async () => {
  const { clients } = fakeClients({
    myWork: [{ id: 'ari:x', key: 'PROJ-3', status: { statusCategory: { key: 'indeterminate' } } }],
    breakArtefacts: true
  });
  const original = clients.jira.getIssue;
  clients.jira.getIssue = async (key, cloudId) => {
    if (key === 'PROJ-3') throw new Error('PROJ-3: 404');
    return original(key, cloudId);
  };
  const { auditMyWork } = makeHandlers(async () => clients);
  const res = await auditMyWork({ ...ctx });
  assert.equal(res.audited, 0);
  assert.match(res.skipped.join(' '), /PROJ-3/);
});

test('auditMyWork clamps an absurd limit', async () => {
  const { clients } = fakeClients({ myWork: [] });
  const { auditMyWork } = makeHandlers(async () => clients);
  const res = await auditMyWork({ limit: 1000, ...ctx });
  assert.equal(res.ok, true);
});
