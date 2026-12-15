/**
 * Crosscheck — Forge entry points.
 *
 * Five exported functions: three manifest actions, one panel resolver, and the handler
 * factory tests use. Everything below is glue; the judgement lives in src/core/ (pure,
 * tested) and the side effects live in src/adapters/ (injected, tested with fakes).
 */

import { makeHandlers } from './handlers.js';
import { realClients } from './engine.js';

export { auditIssue, cloudIdFrom, issueKeyFrom, realClients } from './engine.js';
export { makeHandlers } from './handlers.js';

const handlers = makeHandlers();

// Manifest function handlers: `index.auditWorkItem` etc.
export const auditWorkItem = handlers.auditWorkItem;
export const auditMyWork = handlers.auditMyWork;
export const postFindingComment = handlers.postFindingComment;

// The issue panel shares this one resolver: the platform invokes the module's resolver for
// every bridge call, so the panel sends an explicit `action` instead of a function key.
export { panelResolver } from './resolvers/panel.js';
