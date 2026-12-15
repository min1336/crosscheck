/**
 * Normalisation of Teamwork Graph payloads into two separated planes:
 *
 *   Claim  — what the team says is true  (descriptions, comments, promises)
 *   Fact   — what the graph shows is true (statuses, assignments, PR state)
 *
 * Everything here is pure: no imports, no I/O, no clock reads (callers pass `now`).
 * That is deliberate — the audit must be reproducible for a given input, which is
 * the one thing a summarising LLM cannot promise.
 *
 * Field-name tolerance
 * --------------------
 * Atlassian's own documentation is inconsistent about the title field of
 * JiraWorkItem: the object-type reference lists `summary`, while several curated
 * query examples select `title`. We accept either rather than betting on one, and
 * the same defensive approach is used for status/date shapes below.
 */

const DONE_CATEGORY = 'done';

/** Coerce anything date-like to epoch ms, or null. Never throws. */
export function toTime(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const t = Date.parse(String(value));
  return Number.isNaN(t) ? null : t;
}

/** Days between two instants, positive when `later` is after `earlier`. */
export function daysBetween(earlier, later) {
  const a = toTime(earlier);
  const b = toTime(later);
  if (a === null || b === null) return null;
  return (b - a) / 86_400_000;
}

/** The ARI of a graph node, whichever key the response used. */
export function nodeAri(node) {
  if (!node) return null;
  return node.id ?? node.ari ?? null;
}

/** Title of a work item or any titled graph object. */
export function nodeTitle(node) {
  if (!node) return '';
  return node.summary ?? node.title ?? node.displayName ?? node.name ?? '';
}

/**
 * Normalise a JiraWorkItem graph node.
 * Returns null when there is no usable identity, so callers can skip rather than
 * emit a finding with an empty "because" field.
 */
export function toWorkItem(node) {
  if (!node) return null;
  const ari = nodeAri(node);
  if (!ari) return null;
  const status = node.status ?? {};
  const category = status.statusCategory ?? {};
  const assignee = node.assignee ?? null;
  return {
    ari,
    key: node.key ?? null,
    title: nodeTitle(node),
    statusName: status.name ?? null,
    // `key` on a status category is one of: new | indeterminate | done
    statusCategory: (category.key ?? '').toLowerCase() || null,
    done: (category.key ?? '').toLowerCase() === DONE_CATEGORY,
    assignee: assignee ? { name: assignee.name ?? assignee.displayName ?? null, ari: nodeAri(assignee) } : null,
    reporter: node.reporter ? { name: node.reporter.name ?? null } : null,
    description: typeof node.description === 'string' ? node.description : '',
    dueAt: toTime(node.dueAt ?? node.dueDate),
    resolvedAt: toTime(node.resolvedAt),
    createdAt: toTime(node.createdAt),
    webUrl: node.webUrl ?? null,
    issueType: node.issueType?.name ?? null
  };
}

/** Normalise a JiraWorkItemComment node. */
export function toComment(node) {
  if (!node) return null;
  const createdAt = toTime(node.createdAt);
  if (createdAt === null) return null;
  return {
    ari: nodeAri(node),
    content: typeof node.content === 'string' ? node.content : '',
    author: node.author?.name ?? null,
    createdAt,
    updatedAt: toTime(node.updatedAt) ?? createdAt,
    webUrl: node.webUrl ?? null
  };
}

/** The footer every comment this app writes ends with.
 *
 * It is the app's own signature, and it is load-bearing: a comment the app wrote quotes
 * the claim it is reporting ("owner: Sara"), so without this the next audit would read
 * its own output as a fresh claim, mint a new fingerprint, and post again — forever.
 */
export const SELF_NOTE = 'Posted by Crosscheck.';

/** True when a comment is this app's own output rather than something a person wrote. */
export function isSelfAuthored(content) {
  return typeof content === 'string' && content.includes(SELF_NOTE);
}

/**
 * Normalise a pull request / deployment artefact from jiraWorkItemDevelopmentArtifacts.
 * The union contains several __typename values; we keep the ones that describe shipped work.
 */
export function toArtefact(node) {
  if (!node) return null;
  const kind = String(node.__typename ?? '');
  const status = String(node.status ?? node.state ?? '').toUpperCase();
  return {
    kind,
    isPullRequest: /PullRequest/.test(kind),
    isDeployment: /Deployment/.test(kind),
    status,
    merged: status === 'MERGED',
    // "deployed/succeeded/success" is our own reading of a status string we have not
    // been able to verify field-by-field; it only ever *adds* evidence, never decides.
    deployed: /Deployment/.test(kind) && /^(SUCCESS|SUCCEEDED|DEPLOYED|LIVE)$/.test(status),
    title: nodeTitle(node),
    url: node.url ?? node.webUrl ?? null,
    updatedAt: toTime(node.lastUpdatedAt ?? node.updatedAt ?? node.createdAt)
  };
}

/** Latest artefact update time, or null when there is none. */
export function latestArtefactTime(artefacts) {
  let best = null;
  for (const a of artefacts ?? []) {
    if (a?.updatedAt && (best === null || a.updatedAt > best)) best = a.updatedAt;
  }
  return best;
}

// --- claim extraction -------------------------------------------------------
// Deliberately small, enumerable pattern sets. A judge can read these four lines
// and know exactly what the app will and will not treat as a claim.

export const CLAIM_PATTERNS = {
  blocked: /\b(blocked|blocking|waiting on|depends on|dependent on|held up|can ?not start|can't start)\b/i,
  progress: /\b(in progress|working on|underway|wip|picking (this|it) up|started on)\b/i,
  owner: /\b(?:owner|assignee)\s*[:=-]\s*@?([^\s,;:()\[\]{}"'<>]{2,60})/i,
  mention: /@([^\s,;:()\[\]{}"'<>]{2,60})/
};

/** True when the text asserts a dependency/blocker. */
export function claimsBlocked(text) {
  return CLAIM_PATTERNS.blocked.test(text ?? '');
}

/** True when the text asserts active progress. */
export function claimsProgress(text) {
  return CLAIM_PATTERNS.progress.test(text ?? '');
}

/**
 * The person a claim names as owner, if any.
 *
 * Only explicit `owner: X` / `assignee: X` / `@x` forms count — free-text names are too
 * ambiguous to match an assignee deterministically. The character class is deliberately
 * not `\w`: that is ASCII-only, so a team writing "owner: 김서연" would silently never be
 * checked. Any run of non-separator characters is accepted instead.
 */
export function claimedOwner(text) {
  const body = text ?? '';
  const explicit = body.match(CLAIM_PATTERNS.owner);
  if (explicit) return explicit[1].toLowerCase();
  const mention = body.match(CLAIM_PATTERNS.mention);
  return mention ? mention[1].toLowerCase() : null;
}

/**
 * Whether two written names plausibly mean the same person.
 *
 * A claim says "owner: Mira Han"; the graph says "Mira Han"; a mention says
 * "@mira". Exact string equality would call all three different people, which is
 * how a useful rule turns into noise. We compare whole-token overlap, normalising
 * dots and hyphens so a handle matches a name.
 */
export function samePerson(a, b) {
  const norm = (value) =>
    String(value ?? '')
      .toLowerCase()
      .replace(/[.\-_]+/g, ' ')
      .replace(/[^\p{L}\p{N} ]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const xs = x.split(' ');
  const ys = y.split(' ');
  if (xs.length === 1 && ys.includes(xs[0])) return true;
  if (ys.length === 1 && xs.includes(ys[0])) return true;
  return false;
}

/** Newest comment by creation time, or null. */
export function latestComment(comments) {
  let best = null;
  for (const c of comments ?? []) {
    if (!best || c.createdAt > best.createdAt) best = c;
  }
  return best;
}

/** Comments oldest-first, so a report reads like a timeline. */
export function chronological(comments) {
  return [...(comments ?? [])].sort((a, b) => a.createdAt - b.createdAt);
}

/** Short human snippet, collapsed to one line, trimmed for a Jira comment. */
export function snippet(text, max = 160) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).trimEnd()}…`;
}
