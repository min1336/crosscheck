import test from 'node:test';
import assert from 'node:assert/strict';

import { buildContext } from '../src/core/audit.js';
import { RULES, RULES_BY_ID } from '../src/core/rules.js';
import {
  NOW,
  comment,
  daysAgo,
  daysAhead,
  doneItem,
  goal,
  graphItem,
  pullRequest,
  rawContext
} from './helpers.js';

const ctxOf = (raw, opts = {}) => buildContext(rawContext(raw), { now: NOW, ...opts });
const run = (id, ctx) => RULES_BY_ID[id].evaluate(ctx);

test('every rule has an id, a severity and a stable title', () => {
  const ids = new Set();
  for (const rule of RULES) {
    assert.equal(typeof rule.id, 'string');
    assert.ok(['high', 'medium', 'low'].includes(rule.severity), rule.id);
    assert.ok(rule.title.length > 5, rule.id);
    assert.equal(ids.has(rule.id), false, `duplicate rule id ${rule.id}`);
    ids.add(rule.id);
  }
  assert.equal(RULES.length, 6);
});

test('blocked_by_shipped fires when every blocker is done', () => {
  const ctx = ctxOf({ blockedBy: [doneItem()] });
  const f = run('blocked_by_shipped', ctx);
  assert.ok(f);
  assert.equal(f.severity, 'high');
  assert.match(f.claim, /PROJ-9/);
  assert.match(f.reality, /done/i);
});

test('blocked_by_shipped stays quiet while a blocker is still open', () => {
  const ctx = ctxOf({ blockedBy: [graphItem({ key: 'PROJ-9' })] });
  assert.equal(run('blocked_by_shipped', ctx), null);
});

test('blocked_by_shipped stays quiet on an item that is itself done', () => {
  const ctx = ctxOf({ item: doneItem({ key: 'PROJ-1' }), blockedBy: [doneItem()] });
  assert.equal(run('blocked_by_shipped', ctx), null);
});

test('shipped_but_open fires on a merged pull request', () => {
  const ctx = ctxOf({ artefacts: [pullRequest('MERGED')] });
  const f = run('shipped_but_open', ctx);
  assert.ok(f);
  assert.match(f.reality, /merged pull request/);
  assert.match(f.reality, /pull-requests\/212/);
});

test('shipped_but_open ignores open, draft and declined pull requests', () => {
  for (const status of ['OPEN', 'DRAFT', 'DECLINED']) {
    const ctx = ctxOf({ artefacts: [pullRequest(status)] });
    assert.equal(run('shipped_but_open', ctx), null, status);
  }
});

test('shipped_but_open stays quiet on a done item', () => {
  const ctx = ctxOf({ item: doneItem({ key: 'PROJ-1' }), artefacts: [pullRequest('MERGED')] });
  assert.equal(run('shipped_but_open', ctx), null);
});

test('stale_claim fires on an old progress claim with no movement', () => {
  const ctx = ctxOf({ comments: [comment('In progress, finishing the retry path', 21)] });
  const f = run('stale_claim', ctx);
  assert.ok(f);
  assert.equal(f.severity, 'medium');
  assert.match(f.claim, /In progress/);
});

test('stale_claim stays quiet inside the stale window', () => {
  const ctx = ctxOf({ comments: [comment('In progress', 5)] });
  assert.equal(run('stale_claim', ctx), null);
});

test('stale_claim stays quiet when a pull request moved after the comment', () => {
  const ctx = ctxOf({
    comments: [comment('In progress', 21)],
    artefacts: [pullRequest('OPEN', { lastUpdatedAt: daysAgo(1) })]
  });
  assert.equal(run('stale_claim', ctx), null);
});

test('stale_claim ignores a comment that does not claim progress', () => {
  const ctx = ctxOf({ comments: [comment('Waiting for design sign-off', 30)] });
  assert.equal(run('stale_claim', ctx), null);
});

test('stale_claim honours a configured window', () => {
  const ctx = ctxOf({ comments: [comment('In progress', 8)] }, { config: { staleDays: 7 } });
  assert.ok(run('stale_claim', ctx));
});

test('owner_mismatch compares the named owner to the current assignee', () => {
  const ctx = ctxOf({ comments: [comment('owner: Sara', 2)] });
  const f = run('owner_mismatch', ctx);
  assert.ok(f);
  assert.match(f.reality, /Mira Han/);
});

test('owner_mismatch stays quiet when the named owner is the assignee', () => {
  const ctx = ctxOf({ comments: [comment('owner: Mira Han', 2)] });
  assert.equal(run('owner_mismatch', ctx), null);
});

test('owner_mismatch matches a first name against a full assignee name', () => {
  const ctx = ctxOf({ comments: [comment('owner: mira', 2)] });
  assert.equal(run('owner_mismatch', ctx), null);
});

test('owner_mismatch reports an unassigned item when a comment names an owner', () => {
  const ctx = ctxOf({ item: graphItem({ assignee: null }), comments: [comment('assignee: @j.park', 2)] });
  const f = run('owner_mismatch', ctx);
  assert.ok(f);
  assert.match(f.reality, /no assignee/);
});

test('owner_mismatch only looks at the five most recent comments', () => {
  const old = comment('owner: Sara', 40);
  const recent = [1, 2, 3, 4, 5].map((d) => comment(`note ${d}`, d));
  const ctx = ctxOf({ comments: [old, ...recent] });
  assert.equal(run('owner_mismatch', ctx), null);
});

test('orphan_blocker reports blockers the graph cannot read', () => {
  const ctx = ctxOf({ blockedBy: [null] });
  const f = run('orphan_blocker', ctx);
  assert.ok(f);
  assert.equal(f.severity, 'low');
});

test('orphan_blocker stays quiet when every blocker resolves', () => {
  const ctx = ctxOf({ blockedBy: [graphItem({ key: 'PROJ-9' })] });
  assert.equal(run('orphan_blocker', ctx), null);
});

test('goal_date_drift compares the due date with the linked goal date', () => {
  const ctx = ctxOf({
    item: graphItem({ dueAt: daysAhead(2) }),
    goals: [goal({ targetDate: daysAhead(20) })]
  });
  const f = run('goal_date_drift', ctx);
  assert.ok(f);
  assert.match(f.reality, /18 days later/);
});

test('goal_date_drift stays quiet inside the tolerance', () => {
  const ctx = ctxOf({
    item: graphItem({ dueAt: daysAhead(10) }),
    goals: [goal({ targetDate: daysAhead(12) })]
  });
  assert.equal(run('goal_date_drift', ctx), null);
});

test('goal_date_drift gives up quietly when the goal has no date', () => {
  const ctx = ctxOf({ item: graphItem({ dueAt: daysAhead(10) }), goals: [goal({ targetDate: null })] });
  assert.equal(run('goal_date_drift', ctx), null);
});

test('goal_date_drift gives up quietly when the item has no due date', () => {
  const ctx = ctxOf({ item: graphItem({ dueAt: null }), goals: [goal()] });
  assert.equal(run('goal_date_drift', ctx), null);
});

test('a rule that throws does not stop the other rules', async () => {
  const { audit } = await import('../src/core/audit.js');
  const ctx = ctxOf({});
  // Two rules read `blockedBy`; make that read explode and check the other four still run.
  const broken = {
    ...ctx,
    get blockedBy() {
      throw new Error('boom');
    }
  };
  const report = audit(broken);
  const errored = report.findings.filter((f) => f.error);
  assert.equal(errored.length, 2);
  assert.deepEqual(errored.map((f) => f.ruleId).sort(), ['blocked_by_shipped', 'orphan_blocker']);
  assert.equal(report.findings.length, 2, 'no other rule fires on an otherwise consistent item');
});
