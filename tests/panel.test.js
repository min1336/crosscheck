import test from 'node:test';
import assert from 'node:assert/strict';

import { createPanelResolver } from '../src/resolvers/panel.js';
import { comment, doneItem, graphItem } from './helpers.js';

/** Clients that answer like the real adapters, without Forge. */
function fakeClients(overrides = {}) {
  return {
    jira: {
      async getIssue(key, cloudId) {
        return {
          id: `ari:cloud:jira:${cloudId}:issue/10001`,
          key,
          summary: 'Retry path for failed uploads',
          description: '',
          status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          assignee: { name: 'Mira Han' },
          reporter: { name: 'Sara Lindqvist' },
          dueAt: null,
          resolvedAt: null,
          createdAt: null,
          webUrl: `https://example.atlassian.net/browse/${key}`
        };
      },
      async getCurrentUserAri() {
        return 'ari:cloud:identity::user/acc-1';
      },
      async addComment() {
        return { ok: true, via: 'adf', id: '9001' };
      }
    },
    twg: {
      async fetchBlockedBy() {
        if (overrides.blockersFail) throw new Error('blockers: scope not granted');
        return overrides.blockedBy ?? [doneItem()];
      },
      async fetchComments() {
        return overrides.comments ?? [];
      },
      async fetchArtefacts() {
        return overrides.artefacts ?? [];
      },
      async fetchGoals() {
        return [];
      }
    }
  };
}

const CONTEXT = {
  context: {
    cloudId: 'site-1',
    extension: { issue: { key: 'KAN-1' } }
  }
};

test('the panel resolver reads the key out of the issue panel context', async () => {
  const resolver = createPanelResolver(async () => fakeClients());
  const result = await resolver(CONTEXT);
  assert.equal(result.state, 'ready');
  assert.equal(result.issueKey, 'KAN-1');
  assert.equal(result.findings[0].ruleId, 'blocked_by_shipped');
});

test('every finding the panel renders carries both citations and a fix', async () => {
  const resolver = createPanelResolver(async () => fakeClients());
  const result = await resolver(CONTEXT);
  assert.ok(result.findings.length >= 1);
  for (const f of result.findings) {
    assert.ok(f.claim && f.claim.length > 0, 'a claim');
    assert.ok(f.reality && f.reality.length > 0, 'a contradicting fact');
    assert.ok(f.fix && f.fix.length > 0, 'a fix');
  }
});

test('the panel caps findings at three, like the comment does', async () => {
  const many = [
    doneItem({ key: 'KAN-2' }),
    doneItem({ key: 'KAN-3' }),
    doneItem({ key: 'KAN-4' })
  ];
  const resolver = createPanelResolver(async () => fakeClients({ blockedBy: many }));
  const result = await resolver(CONTEXT);
  assert.ok(result.findings.length <= 3);
  assert.equal(result.total, 1, 'one rule fires once, however many blockers it cites');
});

test('a failed graph query is reported as incomplete evidence, not as a clean item', async () => {
  const resolver = createPanelResolver(async () => fakeClients({ blockersFail: true }));
  const result = await resolver(CONTEXT);
  assert.equal(result.state, 'ready');
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /scope not granted/);
});

test('an error in the audit is a state the panel can show, not an exception', async () => {
  const clients = fakeClients();
  clients.jira.getIssue = async () => {
    throw new Error('jira GET /rest/api/3/issue/KAN-1 failed with 404');
  };
  const resolver = createPanelResolver(async () => clients);
  const result = await resolver(CONTEXT);
  assert.equal(result.state, 'error');
  assert.match(result.message, /404/);
});

test('a panel opened without a usable key says so instead of guessing one', async () => {
  const resolver = createPanelResolver(async () => fakeClients());
  const result = await resolver({ context: { cloudId: 'site-1' } });
  assert.equal(result.state, 'no_key');
});

test('a comment naming its author does not become a finding of its own', async () => {
  const resolver = createPanelResolver(async () =>
    fakeClients({ comments: [comment('owner: Mira Han', 2)] })
  );
  const result = await resolver(CONTEXT);
  assert.equal(result.findings.filter((f) => f.ruleId === 'owner_mismatch').length, 0);
});

test('an empty graph is reported as no evidence, never as a clean item', async () => {
  const clients = fakeClients();
  clients.twg.fetchBlockedBy = async () => [];
  const resolver = createPanelResolver(async () => clients);
  const result = await resolver(CONTEXT);
  assert.equal(result.verdict, 'consistent');
  assert.equal(result.evidence, 'empty');
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /returned no rows/);
});

test('the panel resolver posts through the same write path the agent uses', async () => {
  let posted = null;
  const clients = fakeClients({ comments: [comment('owner: Sara Lindqvist', 2)] });
  clients.jira.addComment = async (key, payload) => {
    posted = { key, payload };
    return { ok: true, via: 'adf', id: '9001' };
  };
  const resolver = createPanelResolver(async () => clients);
  const result = await resolver({ ...CONTEXT, action: 'post' });
  assert.equal(result.state, 'posted');
  assert.equal(result.posted, true);
  assert.equal(posted.key, 'KAN-1');
  assert.ok(posted.payload.adf, 'ADF is sent to the REST v3 endpoint');
  assert.match(posted.payload.text, /Crosscheck/);
});

test('a second post of the same findings is skipped instead of duplicated', async () => {
  const comments = [comment('owner: Sara Lindqvist', 2)];
  const clients = fakeClients({ comments });
  let calls = 0;
  clients.twg.fetchComments = async () => comments;
  clients.jira.addComment = async (key, payload) => {
    calls += 1;
    // What Jira would store, and what the graph would hand back on the next audit.
    comments.push({
      id: `c${calls}`,
      content: payload.text,
      author: { name: '김민혁' },
      createdAt: new Date().toISOString()
    });
    return { ok: true, via: 'adf', id: String(9000 + calls) };
  };
  const resolver = createPanelResolver(async () => clients);
  const first = await resolver({ ...CONTEXT, action: 'post' });
  assert.equal(first.posted, true);
  const second = await resolver({ ...CONTEXT, action: 'post' });
  assert.equal(second.posted, false);
  assert.match(String(second.reason), /already/);
  assert.equal(calls, 1, 'the second post is skipped, not repeated');
});

test('the panel resolver unwraps the Forge call wrapper that a Custom UI bridge sends', async () => {
  const clients = fakeClients({ comments: [comment('owner: Sara Lindqvist', 2)] });
  let posted = false;
  clients.jira.addComment = async () => {
    posted = true;
    return { ok: true, via: 'adf', id: '9003' };
  };
  const resolver = createPanelResolver(async () => clients);
  const wrapper = {
    call: { functionKey: 'postFindingComment', payload: { issueKey: 'KAN-1' } },
    context: { cloudId: 'site-1', extension: { issue: { key: 'KAN-1' } } },
    contextToken: 'opaque'
  };
  const result = await resolver(wrapper);
  assert.equal(result.state, 'posted');
  assert.equal(posted, true, 'the bridge wrapper must not turn a post into an audit');
});
