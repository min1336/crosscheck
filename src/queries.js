/**
 * GraphQL documents for the Teamwork Graph API.
 *
 * Design rule: the work item itself comes from Jira REST (stable, well-known
 * fields); the Teamwork Graph supplies only the *connections* — dependencies,
 * comments, artefacts, goals. That split is what the graph is for, and it keeps
 * the app working when a Preview-era graph field is renamed.
 *
 * `summary` is the field that actually exists on JiraWorkItem in this schema, even though
 * the curated-query page's example selects `title`: on a live tenant the `title` selection
 * comes back as FieldUndefined, which the adapter now reports instead of hiding. The
 * normaliser still accepts either name, so a future rename costs one line.
 *
 * Only fields confirmed in the object-type reference are selected. Deployment
 * status is deliberately not selected (its field names are not in the reference),
 * so the shipped-work signal rests on `ExternalPullRequest.status = MERGED`,
 * which is a verified enum value.
 */

/** Work items blocking the given item, with enough state to judge the block. */
export const HIERARCHY_QUERY = `
query crosscheck_hierarchy($id: ID!, $kinds: [JiraWorkItemHierarchyKind!]) {
  jiraWorkItemHierarchy(id: $id, kinds: $kinds) {
    edges {
      node {
        __typename
        ... on JiraWorkItem {
          id
          key
          summary
          status { name statusCategory { key } }
          assignee { name }
          resolvedAt
          webUrl
        }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}
`;

/** Comments on the item, over a duration window (ISO-8601 duration, e.g. P90D). */
export const COMMENTS_QUERY = `
query crosscheck_comments($id: ID!, $since: String!) {
  jiraWorkItemComments(id: $id, since: $since) {
    edges {
      node {
        __typename
        ... on JiraWorkItemComment {
          id
          content
          createdAt
          updatedAt
          author { name }
          webUrl
        }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}
`;

/**
 * Pull requests, commits, builds and deployments linked to the item.
 * `status` on ExternalPullRequest is an enum: DECLINED | DRAFT | MERGED | OPEN | UNKNOWN.
 */
export const ARTEFACTS_QUERY = `
query crosscheck_artefacts($id: ID!) {
  jiraWorkItemDevelopmentArtifacts(id: $id) {
    edges {
      node {
        __typename
        ... on ExternalPullRequest {
          id
          title
          displayName
          url
          status
          lastUpdatedAt
        }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}
`;

/**
 * Goals linked to the item.
 * Two shapes: the target date field is not in the published object-type reference,
 * so we ask for it optimistically and fall back to identity-only on a schema error.
 */
export const GOALS_QUERY = `
query crosscheck_goals($id: ID!) {
  jiraWorkItemGoals(id: $id) {
    edges {
      node {
        __typename
        ... on AtlassianGoal {
          id
          summary
          targetDate
        }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}
`;

/** Fallback when the goal schema rejects `targetDate`/`summary`. */
export const GOALS_MINIMAL_QUERY = `
query crosscheck_goals_minimal($id: ID!) {
  jiraWorkItemGoals(id: $id) {
    edges {
      node {
        __typename
        ... on AtlassianGoal { id }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}
`;

/** Work items assigned to the current user — the "audit my open work" entry point. */
export const MY_WORK_QUERY = `
query crosscheck_my_work($userId: ID!, $first: Int) {
  atlassianUserAssignedJiraWorkItems(userId: $userId, first: $first) {
    edges {
      node {
        __typename
        ... on JiraWorkItem {
          id
          key
          summary
          status { name statusCategory { key } }
          assignee { name }
          dueAt
          webUrl
        }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}
`;

/** Extract `edges[].node` from a Relay-style connection, tolerating a missing payload. */
export function nodesOf(result, field) {
  const conn = result?.data?.[field] ?? result?.[field];
  const edges = conn?.edges ?? [];
  return edges.map((e) => e?.node).filter((n) => n !== undefined);
}

/** The ARIs of a result, for evidence lines. */
export function arisOf(result, field) {
  return nodesOf(result, field).map((n) => n?.id).filter(Boolean);
}
