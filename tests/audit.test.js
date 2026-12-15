import test from 'node:test';
import assert from 'node:assert/strict';

import {
  audit,
  buildContext,
  digest,
  fingerprint,
  hash32,
  isReported,
  markerFor
} from '../src/core/audit.js';
import { toComment } from '../src/core/model.js';
import { toPlainText } from '../src/core/render.js';
import {
  NOW,
  comment,
  daysAgo,
  doneItem,
  goal,
  graphItem,
  pullRequest,
  rawContext
} from './helpers.js';

const ctxOf = (raw, opts = {}) => buildContext(rawContext(raw), { now: NOW, ...opts });

test('buildContext normalises every plane and merges config', () => {
  const ctx = ctxOf({ blockedBy: [doneItem()], artefacts: [pullRequest('MERGED')], comments: [comment('hi', 1)] });
  assert.equal(ctx.item.key, 'PROJ-1');
  assert.equal(ctx.blockedBy[0].done, true);
  assert.equal(ctx.artefacts[0].merged, true);
  assert.equal(ctx.comments[0].content, 'hi');
  assert.equal(ctx.config.staleDays, 14);
  assert.equal(ctx.now, Date.parse(NOW));
});

test('buildContext refuses to run without an identifiable work item', () => {
  assert.throws(() => buildContext({ item: { key: 'NO-ARI' } }), /id/);
});

test('hash32 is stable across runs and sensitive to one character', () => {
  assert.equal(hash32('abc'), hash32('abc'));
  assert.notEqual(hash32('abc'), hash32('abd'));
  assert.match(hash32('anything'), /^[0-9a-f]{8}$/);
});

test('a finding fingerprint ignores ordering but changes with the evidence', () => {
  const item = { ari: 'ari:1' };
  const f1 = { ruleId: 'stale_claim', claim: 'in progress', reality: 'nothing moved' };
  const f2 = { ruleId: 'stale_claim', claim: 'in progress', reality: 'nothing moved' };
  const f3 = { ruleId: 'stale_claim', claim: 'in progress', reality: 'a PR moved' };
  assert.equal(fingerprint(item, f1), fingerprint(item, f2));
  assert.notEqual(fingerprint(item, f1), fingerprint(item, f3));
  assert.notEqual(fingerprint(item, f1), fingerprint({ ari: 'ari:2' }, f1));
});

test('already-reported findings are detected from the comment marker', () => {
  const ctx = ctxOf({ blockedBy: [doneItem()] });
  const first = audit(ctx);
  const fp = first.findings[0].fingerprint;
  assert.equal(isReported(ctx.comments, fp), false);

  const second = audit(ctxOf({
    blockedBy: [doneItem()],
    comments: [comment(`seen\n${markerFor(fp)}`, 1)]
  }));
  assert.equal(second.findings[0].alreadyReported, true);
  assert.equal(second.unreported, 0);
});

test('ranking puts high severity first', () => {
  const report = audit(ctxOf({
    comments: [comment('In progress', 30)],
    artefacts: [pullRequest('MERGED')]
  }));
  assert.equal(report.findings[0].ruleId, 'shipped_but_open');
  assert.equal(report.findings[0].severity, 'high');
  assert.equal(report.verdict, 'contradicted');
});

test('verdict is needs_review when only medium findings exist', () => {
  const report = audit(ctxOf({ comments: [comment('In progress', 30)] }));
  assert.equal(report.counts.high, 0);
  assert.equal(report.verdict, 'needs_review');
});

test('verdict is consistent and ruleCount still reports the work done', () => {
  const report = audit(ctxOf({}));
  assert.equal(report.total, 0);
  assert.equal(report.verdict, 'consistent');
  assert.equal(report.ruleCount, 6);
});

test('limit keeps the top findings and reports the honest total it kept', () => {
  const report = audit(
    ctxOf({
      blockedBy: [doneItem()],
      artefacts: [pullRequest('MERGED')],
      comments: [comment('In progress', 30)]
    }),
    { limit: 2 }
  );
  assert.equal(report.total, 2);
  assert.equal(report.findings.length, 2);
});

test('only restricts the rule set, and ruleCount shows it', () => {
  const report = audit(
    ctxOf({ blockedBy: [doneItem()], artefacts: [pullRequest('MERGED')] }),
    { only: ['blocked_by_shipped'] }
  );
  assert.equal(report.total, 1);
  assert.equal(report.findings[0].ruleId, 'blocked_by_shipped');
  assert.equal(report.ruleCount, 1);
});

test('an unknown rule filter says nothing was checked, never "consistent"', () => {
  const report = audit(ctxOf({}), { only: ['blocked_by_shipped_typo'] });
  assert.equal(report.total, 0);
  assert.equal(report.ruleCount, 0);
  assert.deepEqual(report.unknownRules, ['blocked_by_shipped_typo']);
  assert.equal(report.verdict, 'nothing_checked');
});

test('a known rule filter reports the unknown remainder alongside real results', () => {
  const report = audit(ctxOf({ blockedBy: [doneItem()] }), { only: ['blocked_by_shipped', 'nope'] });
  assert.equal(report.total, 1);
  assert.deepEqual(report.unknownRules, ['nope']);
  assert.equal(report.verdict, 'contradicted');
});

test('report carries the item identity a human needs to act', () => {
  const report = audit(ctxOf({ item: graphItem({ dueAt: '2026-12-20T00:00:00.000Z' }) }));
  assert.equal(report.item.key, 'PROJ-1');
  assert.equal(report.item.status, 'In Progress');
  assert.equal(report.item.assignee, 'Mira Han');
  assert.equal(report.item.dueAt, '2026-12-20');
  assert.match(report.item.webUrl, /browse\/PROJ-1/);
});

test('digest merges findings across items and keeps the item key on each', () => {
  const a = audit(ctxOf({ artefacts: [pullRequest('MERGED')] }));
  const b = audit(
    buildContext(rawContext({ item: graphItem({ id: 'ari:2', key: 'PROJ-2' }), comments: [comment('In progress', 30)] }), { now: NOW })
  );
  const d = digest([a, b]);
  assert.equal(d.itemsAudited, 2);
  assert.equal(d.itemsWithFindings, 2);
  assert.equal(d.findings.length, 2);
  assert.equal(d.findings[0].itemKey, 'PROJ-1');
});

test('digest copes with an empty run', () => {
  const d = digest([]);
  assert.equal(d.itemsAudited, 0);
  assert.equal(d.total, 0);
  assert.deepEqual(d.counts, { high: 0, medium: 0, low: 0 });
});

test('a comment with an updated timestamp keeps the newer one for staleness', () => {
  const c = toComment({
    id: 'c',
    content: 'In progress',
    author: { name: 'A' },
    createdAt: daysAgo(30),
    updatedAt: daysAgo(1)
  });
  assert.equal(c.createdAt, Date.parse(daysAgo(30)));
  assert.equal(c.updatedAt, Date.parse(daysAgo(1)));
});

test('goal targets are read from whichever date field the schema exposes', () => {
  const viaTargetDate = ctxOf({ goals: [goal({ targetDate: daysAheadHelper(5) })] });
  assert.ok(viaTargetDate.goals[0].targetAt > Date.parse(NOW));
  const viaDueAt = buildContext(rawContext({ goals: [{ id: 'g', summary: 'G', dueAt: daysAheadHelper(5) }] }), { now: NOW });
  assert.ok(viaDueAt.goals[0].targetAt > Date.parse(NOW));
});

function daysAheadHelper(n) {
  return new Date(Date.parse(NOW) + n * 86_400_000).toISOString();
}

// --- the app must not audit its own output ---------------------------------

test('a comment the app wrote is kept for its check ids, and marked as not a claim', () => {
  const ctx = ctxOf({
    comments: [
      comment('owner: Sara', 9),
      comment('Posted by Crosscheck. Check ids: cc-1234abcd'),
    ]
  });
  assert.equal(ctx.comments[0].selfAuthored, false);
  assert.equal(ctx.comments[1].selfAuthored, true);
  // the marker still has to be readable, or dedupe stops working
  assert.equal(isReported(ctx.comments, '1234abcd'), true);
});

test('posting the findings twice reports nothing new the second time', () => {
  // The comment body quotes the claim it reports ("owner: Sara"). Reading it back as a
  // fresh claim would mint a new fingerprint on every run and post forever.
  const raw = rawContext({ comments: [comment('owner: Sara — she has the retry context.', 20)] });
  const first = audit(buildContext(raw, { now: NOW }), { only: ['owner_mismatch'] });
  assert.equal(first.total, 1);
  assert.equal(first.unreported, 1);

  const posted = toPlainText(first, { max: 3 });
  const second = audit(
    buildContext({ ...raw, comments: [...raw.comments, comment(posted, 0)] }, { now: NOW }),
    { only: ['owner_mismatch'] }
  );
  assert.equal(second.total, 1, 'the finding is still there');
  assert.equal(second.unreported, 0, 'and nothing new is claimed');
});
