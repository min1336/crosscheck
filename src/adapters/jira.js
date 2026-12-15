/**
 * Jira adapter: the work item itself, plus writing the comment back.
 *
 * `requestJira` is injected (Forge's `api.asUser().requestJira`), so tests drive
 * every branch with a fake that returns canned Responses.
 *
 * The comment writer is deliberately two-step: ADF to REST v3 is correct, and a
 * plain-text v2 retry keeps the app useful if a tenant rejects the document. A
 * write path that fails silently is worse than no write path.
 */

const API_V3 = '/rest/api/3';
const API_V2 = '/rest/api/2';

/** The default route builder: concatenates the template and its values. */
function identityRoute(strings, ...values) {
  return strings.reduce((acc, part, i) => acc + part + (i < values.length ? String(values[i]) : ''), '');
}

export class JiraError extends Error {
  constructor(message, { status, body, operation } = {}) {
    super(message);
    this.name = 'JiraError';
    this.status = status;
    this.body = body;
    this.operation = operation;
  }
}

function workItemAri(cloudId, issueId) {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

function userAri(accountId) {
  return `ari:cloud:identity::user/${accountId}`;
}

/** Build a Jira client around an injected request function.
 *
 * `route` is injected too: newer Forge runtimes refuse a plain string and insist on a
 * Route built with the `route` tagged template (the error is "You must create your route
 * using the 'route' export from '@forge/api'"). The default here is an identity tag so
 * tests and the pure code paths stay free of the Forge runtime, while production passes the
 * real tag and gets its interpolation encoding.
 */
export function createJiraClient(requestJira, { route = identityRoute } = {}) {
  if (typeof requestJira !== 'function') {
    throw new TypeError('createJiraClient needs a request function');
  }

  async function call(path, init = {}) {
    const res = await requestJira(path, init);
    const status = res?.status ?? 0;
    const text = typeof res?.text === 'function' ? await res.text() : '';
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (!res?.ok) {
      throw new JiraError(`jira ${init.method ?? 'GET'} ${path} failed with ${status}`, { status, body });
    }
    return body;
  }

  return {
    /**
     * Read one issue and shape it like a graph node, so the core normaliser is the
     * single place that understands work-item fields.
     */
    async getIssue(key, cloudId) {
      if (!cloudId) {
        throw new JiraError('the call did not carry a cloudId, so a work item ARI cannot be built', {
          operation: 'getIssue'
        });
      }
      const issue = await call(route`/rest/api/3/issue/${key}`);
      const f = issue?.fields ?? {};
      const status = f.status ?? {};
      const category = status.statusCategory ?? {};
      return {
        id: issue?.id ? workItemAri(cloudId, issue.id) : null,
        key: issue?.key ?? key,
        summary: f.summary ?? '',
        description: f.description ?? '',
        status: { name: status.name ?? null, statusCategory: { key: category.key ?? null } },
        assignee: f.assignee ? { name: f.assignee.displayName ?? f.assignee.accountId ?? null } : null,
        reporter: f.reporter ? { name: f.reporter.displayName ?? null } : null,
        dueAt: f.duedate ?? null,
        resolvedAt: f.resolutiondate ?? null,
        createdAt: f.created ?? null,
        issueType: { name: f.issuetype?.name ?? null },
        webUrl: issue?.self ? issue.self.replace(/\/rest\/api\/\d+\/issue\/\d+$/, '/browse/' + (issue.key ?? key)) : null
      };
    },

    /** The current user, as an identity ARI for `assigned work` queries. */
    async getCurrentUserAri() {
      const me = await call(route`/rest/api/3/myself`);
      return me?.accountId ? userAri(me.accountId) : null;
    },

    /**
     * Post a comment. `adf` is tried first; on rejection the plain `text` body goes
     * to v2, which still renders wiki markup.
     */
    async addComment(key, { adf, text }) {
      const path = route`/rest/api/3/issue/${key}/comment`;
      const res = await requestJira(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: adf })
      });
      if (res?.ok) {
        const body = await res.json().catch(() => null);
        return { ok: true, via: 'adf', id: body?.id ?? null };
      }
      const v2 = await requestJira(route`/rest/api/2/issue/${key}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: text })
      });
      if (v2?.ok) {
        const body = await v2.json().catch(() => null);
        return { ok: true, via: 'text', id: body?.id ?? null };
      }
      const detail = typeof v2?.text === 'function' ? await v2.text() : '';
      throw new JiraError('could not post the comment in either format', {
        status: v2?.status,
        body: detail,
        operation: 'addComment'
      });
    }
  };
}

export { workItemAri, userAri };
