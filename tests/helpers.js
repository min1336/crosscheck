/**
 * Builders for test fixtures. Kept deliberately dumb: each one produces the shape
 * the real adapter produces, so a rule that passes here passes on live data.
 */

export const NOW = '2026-12-12T00:00:00.000Z';

export function daysAgo(n) {
  return new Date(Date.parse(NOW) - n * 86_400_000).toISOString();
}

export function daysAhead(n) {
  return new Date(Date.parse(NOW) + n * 86_400_000).toISOString();
}

/** A JiraWorkItem node as the graph returns it. */
export function graphItem(overrides = {}) {
  return {
    id: 'ari:cloud:jira:site-1:issue/10001',
    key: 'PROJ-1',
    summary: 'Add retry to the uploader',
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    assignee: { name: 'Mira Han' },
    resolvedAt: null,
    webUrl: 'https://example.atlassian.net/browse/PROJ-1',
    ...overrides
  };
}

/** A work item already in a done status. */
export function doneItem(overrides = {}) {
  return graphItem({
    key: 'PROJ-9',
    summary: 'Provision the queue',
    status: { name: 'Done', statusCategory: { key: 'done' } },
    resolvedAt: daysAgo(20),
    webUrl: 'https://example.atlassian.net/browse/PROJ-9',
    ...overrides
  });
}

/** A comment node. */
export function comment(content, ageDays = 1, overrides = {}) {
  return {
    id: `comment-${ageDays}-${content.slice(0, 8)}`,
    content,
    author: { name: 'Mira Han' },
    createdAt: daysAgo(ageDays),
    updatedAt: daysAgo(ageDays),
    webUrl: 'https://example.atlassian.net/browse/PROJ-1?focusedCommentId=1',
    ...overrides
  };
}

/** A linked pull request. */
export function pullRequest(status = 'OPEN', overrides = {}) {
  return {
    __typename: 'ExternalPullRequest',
    id: 'pr-1',
    title: 'Retry uploader (#212)',
    displayName: 'Retry uploader (#212)',
    url: 'https://bitbucket.org/team/repo/pull-requests/212',
    status,
    lastUpdatedAt: daysAgo(2),
    ...overrides
  };
}

/** A goal node. */
export function goal(overrides = {}) {
  return {
    id: 'ari:cloud:townsquare:site-1:goal/abc',
    summary: 'Ship reliable uploads',
    targetDate: daysAhead(10),
    ...overrides
  };
}

/** The shape `buildContext` accepts. */
export function rawContext(overrides = {}) {
  return {
    item: graphItem(),
    blockedBy: [],
    comments: [],
    artefacts: [],
    goals: [],
    ...overrides
  };
}
