/**
 * Teamwork Graph adapter.
 *
 * Wraps `api.asUser().requestTeamworkGraph(query, variables)` — injected, never
 * imported, so every code path here is exercised by tests with a fake client.
 *
 * Three behaviours matter:
 *  - pagination: curated queries return Relay connections capped at 25 rows
 *  - schema tolerance: a Preview field that moved must not kill the audit
 *  - error surfacing: GraphQL returns HTTP 200 with `errors[]`, so we look there
 */

import {
  ARTEFACTS_QUERY,
  COMMENTS_QUERY,
  GOALS_MINIMAL_QUERY,
  GOALS_QUERY,
  HIERARCHY_QUERY,
  MY_WORK_QUERY,
  nodesOf
} from '../queries.js';

const PAGE_SIZE = 25;
const MAX_PAGES = 4; // 100 rows is plenty to decide about one work item

export class GraphError extends Error {
  constructor(message, { operation, errors } = {}) {
    super(message);
    this.name = 'GraphError';
    this.operation = operation;
    this.errors = errors ?? [];
  }
}

function graphErrors(result) {
  return Array.isArray(result?.errors) ? result.errors : [];
}

/**
 * Turn whatever the transport handed back into the GraphQL body.
 *
 * `api.asUser().requestTeamworkGraph()` resolves to an HTTP `Response`, not to JSON: the
 * body has to be read with `.json()`. Reading `res.data` straight off that object returns
 * undefined, every connection comes back empty, and the audit reports "nothing found" on
 * a site where the graph answered perfectly — the one failure mode this app exists to
 * avoid, and one that a fake client returning parsed objects can never catch. So the
 * normalisation lives here, inside the client, for every call path.
 *
 * Parsed bodies (tests, and any future SDK that parses for us) pass straight through.
 */
export async function normalizeGraphResponse(res) {
  if (!res) throw new GraphError('teamwork graph returned no response', { operation: 'transport' });
  const isHttpResponse = typeof res.json === 'function' && typeof res.ok === 'boolean';
  if (!isHttpResponse) return res;

  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  const hasGraphBody = body && typeof body === 'object' && ('data' in body || Array.isArray(body.errors));
  if (hasGraphBody) return body;

  const detail = body && typeof body === 'object' ? JSON.stringify(body).slice(0, 200) : '';
  throw new GraphError(
    `teamwork graph returned HTTP ${res.status}${detail ? `: ${detail}` : ''}`,
    { operation: 'transport' }
  );
}

/** Build a Teamwork Graph client around an injected request function. */
export function createTwgClient(requestTeamworkGraph) {
  if (typeof requestTeamworkGraph !== 'function') {
    throw new TypeError('createTwgClient needs a request function');
  }

  /** Field-level complaints from the graph, kept so the audit can report them.
   *
   * A GraphQL response can carry HTTP 200, partial `data` AND an `errors[]` array — a field
   * this Preview schema renamed, for example. Throwing would lose the rows that did come
   * back; ignoring the array would turn "we asked for a field that no longer exists" into
   * "nothing found", which is the failure this app exists to prevent. So they are recorded
   * and surfaced as evidence warnings.
   */
  const notes = [];

  async function query(operation, document, variables) {
    const result = await normalizeGraphResponse(await requestTeamworkGraph(document, variables));
    const errors = graphErrors(result);
    if (errors.length > 0 && !result?.data) {
      throw new GraphError(errors[0]?.message ?? 'graph query failed', { operation, errors });
    }
    for (const err of errors) {
      const message = String(err?.message ?? err).slice(0, 200);
      if (!notes.includes(`${operation}: ${message}`)) notes.push(`${operation}: ${message}`);
    }
    return result;
  }

  async function paged(operation, document, variables, field) {
    const rows = [];
    let after = null;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const result = await query(operation, document, { ...variables, first: PAGE_SIZE, ...(after ? { after } : {}) });
      rows.push(...nodesOf(result, field));
      const info = result?.data?.[field]?.pageInfo;
      if (!info?.hasNextPage || !info?.endCursor) break;
      after = info.endCursor;
    }
    return rows;
  }

  return {
    /** Everything the graph complained about while answering, for the report's warnings. */
    notes,

    /** Work items that block this one. `missing` nodes are kept: a dead link is a finding. */
    async fetchBlockedBy(ari) {
      const kinds = ['BLOCKED_BY'];
      const result = await query('hierarchy', HIERARCHY_QUERY, { id: ari, kinds });
      // Field-level failures still return partial data; treat empty as "no blockers".
      return nodesOf(result, 'jiraWorkItemHierarchy');
    },

    async fetchComments(ari, since = 'P90D') {
      return paged('comments', COMMENTS_QUERY, { id: ari, since }, 'jiraWorkItemComments');
    },

    async fetchArtefacts(ari) {
      const result = await query('artefacts', ARTEFACTS_QUERY, { id: ari });
      return nodesOf(result, 'jiraWorkItemDevelopmentArtifacts');
    },

    /**
     * Linked goals. Tries the full shape, falls back to identity-only when the
     * schema rejects a field we asked for optimistically.
     */
    async fetchGoals(ari) {
      try {
        const result = await query('goals', GOALS_QUERY, { id: ari });
        return nodesOf(result, 'jiraWorkItemGoals');
      } catch (err) {
        if (!(err instanceof GraphError)) throw err;
        const result = await query('goals-minimal', GOALS_MINIMAL_QUERY, { id: ari });
        return nodesOf(result, 'jiraWorkItemGoals');
      }
    },

    async fetchMyWork(userAri, limit = 20) {
      const result = await query('my-work', MY_WORK_QUERY, { userId: userAri, first: Math.min(limit, PAGE_SIZE) });
      return nodesOf(result, 'atlassianUserAssignedJiraWorkItems');
    }
  };
}
