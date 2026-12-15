import test from 'node:test';
import assert from 'node:assert/strict';

import { createTwgClient, GraphError } from '../src/adapters/twg.js';
import { createJiraClient, JiraError, userAri, workItemAri } from '../src/adapters/jira.js';
import { graphItem, doneItem, pullRequest, comment } from './helpers.js';

const conn = (nodes, pageInfo = { hasNextPage: false, endCursor: null }) => ({
  edges: nodes.map((node) => ({ node })),
  pageInfo
});

/** A requestTeamworkGraph stand-in that answers by document content. */
function fakeGraph(handlers) {
  const calls = [];
  const fn = async (document, variables) => {
    calls.push({ document, variables });
    for (const [needle, handler] of Object.entries(handlers)) {
      if (document.includes(needle)) return handler(variables, calls.length);
    }
    throw new Error(`unexpected document: ${document.slice(0, 60)}`);
  };
  fn.calls = calls;
  return fn;
}

test('work item ARIs are built in the documented shape', () => {
  assert.equal(workItemAri('site-1', '10001'), 'ari:cloud:jira:site-1:issue/10001');
  assert.equal(userAri('abc'), 'ari:cloud:identity::user/abc');
});

test('createTwgClient refuses to be built without a request function', () => {
  assert.throws(() => createTwgClient(null), TypeError);
});

test('fetchBlockedBy returns the blocker nodes', async () => {
  const request = fakeGraph({
    jiraWorkItemHierarchy: () => ({ data: { jiraWorkItemHierarchy: conn([doneItem()]) } })
  });
  const twg = createTwgClient(request);
  const rows = await twg.fetchBlockedBy('ari:1');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status.statusCategory.key, 'done');
  assert.deepEqual(request.calls[0].variables.kinds, ['BLOCKED_BY']);
});

test('fetchComments walks every page and stops at the last one', async () => {
  const request = fakeGraph({
    jiraWorkItemComments: (vars) =>
      vars.after
        ? { data: { jiraWorkItemComments: conn([comment('second', 1)]) } }
        : { data: { jiraWorkItemComments: conn([comment('first', 2)], { hasNextPage: true, endCursor: 'c1' }) } }
  });
  const twg = createTwgClient(request);
  const rows = await twg.fetchComments('ari:1', 'P30D');
  assert.deepEqual(rows.map((r) => r.content), ['first', 'second']);
  assert.equal(request.calls.length, 2);
  assert.equal(request.calls[1].variables.after, 'c1');
});

test('fetchComments stops after a bounded number of pages', async () => {
  let page = 0;
  const request = fakeGraph({
    jiraWorkItemComments: () => {
      page += 1;
      return { data: { jiraWorkItemComments: conn([comment(`p${page}`, 1)], { hasNextPage: true, endCursor: `c${page}` }) } };
    }
  });
  const twg = createTwgClient(request);
  const rows = await twg.fetchComments('ari:1', 'P30D');
  assert.equal(rows.length, 4, 'MAX_PAGES bounds a runaway connection');
});

test('a graph error raises GraphError with the operation name', async () => {
  const request = fakeGraph({
    jiraWorkItemDevelopmentArtifacts: () => ({ errors: [{ message: 'scope not granted' }] })
  });
  const twg = createTwgClient(request);
  await assert.rejects(() => twg.fetchArtefacts('ari:1'), (err) => {
    assert.ok(err instanceof GraphError);
    assert.equal(err.operation, 'artefacts');
    assert.match(err.message, /scope not granted/);
    return true;
  });
});

test('partial data with errors still returns rows', async () => {
  const request = fakeGraph({
    jiraWorkItemDevelopmentArtifacts: () => ({
      data: { jiraWorkItemDevelopmentArtifacts: conn([pullRequest('MERGED')]) },
      errors: [{ message: 'one edge failed' }]
    })
  });
  const twg = createTwgClient(request);
  const rows = await twg.fetchArtefacts('ari:1');
  assert.equal(rows.length, 1);
});

test('fetchGoals falls back to the minimal query when the schema rejects a field', async () => {
  const request = fakeGraph({
    targetDate: () => ({ errors: [{ message: 'Cannot query field "targetDate"' }] }),
    jiraWorkItemGoals: () => ({ data: { jiraWorkItemGoals: conn([{ id: 'g1' }]) } })
  });
  const twg = createTwgClient(request);
  const goals = await twg.fetchGoals('ari:1');
  assert.equal(goals.length, 1);
  assert.equal(request.calls.length, 2);
  assert.match(request.calls[1].document, /crosscheck_goals_minimal/);
});

test('fetchMyWork clamps the page size', async () => {
  const request = fakeGraph({
    atlassianUserAssignedJiraWorkItems: () => ({ data: { atlassianUserAssignedJiraWorkItems: conn([graphItem()]) } })
  });
  const twg = createTwgClient(request);
  await twg.fetchMyWork('ari:user', 999);
  assert.equal(request.calls[0].variables.first, 25);
});

// --- jira --------------------------------------------------------------

function fakeJira(routes) {
  const calls = [];
  const fn = async (path, init = {}) => {
    calls.push({ path, init });
    for (const [needle, handler] of Object.entries(routes)) {
      if (path.includes(needle)) return handler(path, init);
    }
    return { ok: false, status: 404, text: async () => 'not found' };
  };
  fn.calls = calls;
  return fn;
}

const okJson = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const fail = (status, text = 'nope') => ({ ok: false, status, json: async () => ({}), text: async () => text });

test('getIssue maps Jira REST fields into a graph-shaped node', async () => {
  const jira = createJiraClient(fakeJira({
    '/issue/PROJ-1': () =>
      okJson({
        id: '10001',
        key: 'PROJ-1',
        self: 'https://example.atlassian.net/rest/api/3/issue/10001',
        fields: {
          summary: 'Add retry',
          description: 'why',
          status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          assignee: { displayName: 'Mira Han', accountId: 'acc-1' },
          reporter: { displayName: 'Sara' },
          duedate: '2026-12-20',
          resolutiondate: null,
          created: '2026-11-01T00:00:00.000Z',
          issuetype: { name: 'Story' }
        }
      })
  }));
  const node = await jira.getIssue('PROJ-1', 'site-1');
  assert.equal(node.id, 'ari:cloud:jira:site-1:issue/10001');
  assert.equal(node.status.statusCategory.key, 'indeterminate');
  assert.equal(node.assignee.name, 'Mira Han');
  assert.equal(node.dueAt, '2026-12-20');
  assert.equal(node.webUrl, 'https://example.atlassian.net/browse/PROJ-1');
});

test('getIssue without a cloud id fails loudly instead of building a null ARI', async () => {
  const jira = createJiraClient(fakeJira({ '/issue/': () => okJson({ id: '10001', key: 'PROJ-1', fields: {} }) }));
  await assert.rejects(() => jira.getIssue('PROJ-1', null), (err) => {
    assert.ok(err instanceof JiraError);
    assert.match(err.message, /cloudId/);
    return true;
  });
});

test('getCurrentUserAri reads /myself', async () => {
  const jira = createJiraClient(fakeJira({ '/myself': () => okJson({ accountId: 'acc-1' }) }));
  assert.equal(await jira.getCurrentUserAri(), 'ari:cloud:identity::user/acc-1');
});

test('addComment posts ADF to v3 when it is accepted', async () => {
  const request = fakeJira({ '/rest/api/3/issue/PROJ-1/comment': () => okJson({ id: '555' }) });
  const jira = createJiraClient(request);
  const result = await jira.addComment('PROJ-1', { adf: { type: 'doc' }, text: 'plain' });
  assert.deepEqual(result, { ok: true, via: 'adf', id: '555' });
  assert.equal(request.calls.length, 1);
  const body = JSON.parse(request.calls[0].init.body);
  assert.deepEqual(body.body, { type: 'doc' });
});

test('addComment falls back to v2 plain text when v3 rejects the document', async () => {
  const request = fakeJira({
    '/rest/api/3/issue/PROJ-1/comment': () => fail(400, 'invalid adf'),
    '/rest/api/2/issue/PROJ-1/comment': () => okJson({ id: '556' })
  });
  const jira = createJiraClient(request);
  const result = await jira.addComment('PROJ-1', { adf: { type: 'doc' }, text: '*plain*' });
  assert.equal(result.via, 'text');
  assert.equal(request.calls.length, 2);
  assert.equal(JSON.parse(request.calls[1].init.body).body, '*plain*');
});

test('addComment throws a typed error when both versions fail', async () => {
  const request = fakeJira({
    '/rest/api/3/issue/PROJ-1/comment': () => fail(400),
    '/rest/api/2/issue/PROJ-1/comment': () => fail(403, 'forbidden')
  });
  const jira = createJiraClient(request);
  await assert.rejects(() => jira.addComment('PROJ-1', { adf: {}, text: '' }), (err) => {
    assert.ok(err instanceof JiraError);
    assert.equal(err.status, 403);
    assert.match(String(err.body), /forbidden/);
    return true;
  });
});

test('getIssue surfaces a REST failure as JiraError', async () => {
  const jira = createJiraClient(fakeJira({ '/issue/': () => fail(404, 'Issue does not exist') }));
  await assert.rejects(() => jira.getIssue('NOPE-1', 'site-1'), (err) => {
    assert.ok(err instanceof JiraError);
    assert.equal(err.status, 404);
    return true;
  });
});

// --- transport shape -------------------------------------------------------
// `requestTeamworkGraph` resolves to an HTTP Response, not to JSON. These tests
// exist because the first live-shaped fake was already parsed, which hid the fact
// that the adapter was reading a property the transport never sets.

/** A stand-in for the Forge API Response object. */
function httpResponse(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
  };
}

test('a GraphQL reply is read out of the HTTP Response the transport returns', async () => {
  const request = async () => httpResponse({ data: { jiraWorkItemHierarchy: conn([doneItem()]) } });
  const twg = createTwgClient(request);
  const rows = await twg.fetchBlockedBy('ari:1');
  assert.equal(rows.length, 1, 'a wrapped body must not read as an empty connection');
  assert.equal(rows[0].key, 'PROJ-9');
});

test('a 403 with no GraphQL errors becomes a GraphError, never an empty result', async () => {
  const request = async () => httpResponse({ message: 'Forbidden' }, { ok: false, status: 403 });
  const twg = createTwgClient(request);
  await assert.rejects(() => twg.fetchBlockedBy('ari:1'), (err) => {
    assert.ok(err instanceof GraphError);
    assert.match(err.message, /403/);
    return true;
  });
});

test('a 200 carrying errors and partial data keeps the data so the audit can warn', async () => {
  const request = async () =>
    httpResponse({
      data: { jiraWorkItemComments: conn([comment('in progress', 1)]) },
      errors: [{ message: 'partial scope' }]
    });
  const twg = createTwgClient(request);
  const rows = await twg.fetchComments('ari:1');
  assert.equal(rows.length, 1);
});

test('a response with no body at all is a transport error, not "nothing found"', async () => {
  const twg = createTwgClient(async () => undefined);
  await assert.rejects(() => twg.fetchArtefacts('ari:1'), (err) => {
    assert.ok(err instanceof GraphError);
    return true;
  });
});

test('a goal query whose schema is rejected falls back to the identity-only query', async () => {
  let calls = 0;
  const request = async (document) => {
    calls += 1;
    if (document.includes('targetDate')) {
      return httpResponse({ errors: [{ message: 'Cannot query field "targetDate"' }] });
    }
    return httpResponse({ data: { jiraWorkItemGoals: conn([{ __typename: 'AtlassianGoal', id: 'goal-1' }]) } });
  };
  const twg = createTwgClient(request);
  const goals = await twg.fetchGoals('ari:1');
  assert.equal(calls, 2);
  assert.deepEqual(goals.map((g) => g.id), ['goal-1']);
});
