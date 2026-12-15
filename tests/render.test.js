import test from 'node:test';
import assert from 'node:assert/strict';

import { audit, buildContext, markerFor } from '../src/core/audit.js';
import { toAdf, toMarkdown, toPlainText } from '../src/core/render.js';
import { comment, doneItem, pullRequest, rawContext, NOW } from './helpers.js';

const reportOf = (raw, opts) =>
  audit(buildContext(rawContext(raw), { now: NOW }), opts);

const busy = () => reportOf({
  blockedBy: [doneItem()],
  artefacts: [pullRequest('MERGED')],
  comments: [comment('In progress', 30)]
});

test('markdown headline counts findings by severity', () => {
  const md = toMarkdown(busy());
  assert.match(md, /Crosscheck found \d+ contradictions? \(/);
  assert.match(md, /high/);
});

test('markdown names the work item and its status', () => {
  const md = toMarkdown(busy());
  assert.match(md, /PROJ-1/);
  assert.match(md, /In Progress/);
});

test('markdown caps the listed findings and says how many it hid', () => {
  const md = toMarkdown(busy(), { max: 1 });
  assert.equal((md.match(/^- claims:/gm) ?? []).length, 1);
  assert.match(md, /more finding/);
});

test('markdown of a clean item says so plainly', () => {
  const md = toMarkdown(reportOf({}));
  assert.match(md, /no contradictions found/);
  assert.match(md, /agree/);
});

test('markdown shows nothing new when every finding is already reported', () => {
  const first = busy();
  const comments = first.findings.map((f, i) => comment(`x ${markerFor(f.fingerprint)}`, i + 1));
  const second = reportOf({
    blockedBy: [doneItem()],
    artefacts: [pullRequest('MERGED')],
    comments
  });
  assert.equal(second.unreported, 0);
  const md = toMarkdown(second);
  assert.match(md, /already been posted/);
});

test('showReported lets a reader see repeated findings on request', () => {
  const first = busy();
  const comments = first.findings.map((f, i) => comment(`x ${markerFor(f.fingerprint)}`, i + 1));
  const second = reportOf({
    blockedBy: [doneItem()],
    artefacts: [pullRequest('MERGED')],
    comments
  });
  const md = toMarkdown(second, { showReported: true, max: 5 });
  assert.doesNotMatch(md, /already been posted/);
  assert.match(md, /claims:/);
});

test('ADF is a well-formed document with typed nodes', () => {
  const doc = toAdf(busy());
  assert.equal(doc.type, 'doc');
  assert.equal(doc.version, 1);
  assert.ok(Array.isArray(doc.content));
  for (const node of doc.content) {
    assert.equal(typeof node.type, 'string');
    if (node.type === 'bulletList') {
      for (const li of node.content) {
        assert.equal(li.type, 'listItem');
        assert.equal(li.content[0].type, 'paragraph');
        assert.ok(li.content[0].content.length > 0);
      }
    }
    if (node.type === 'paragraph') {
      assert.ok(Array.isArray(node.content));
    }
  }
});

test('ADF carries one check id per rendered finding, in one footer line', () => {
  const report = busy();
  const doc = toAdf(report, { max: 5 });
  const text = JSON.stringify(doc);
  for (const f of report.findings) {
    assert.ok(text.includes(markerFor(f.fingerprint)), f.ruleId);
  }
  assert.equal((text.match(/Check ids:/g) ?? []).length, 1, 'one footer line, not one per finding');
});

test('the check id is a plain token, not an HTML comment that Jira would print as debris', () => {
  const doc = toAdf(busy());
  const text = JSON.stringify(doc);
  assert.match(text, /cc-[0-9a-f]{8}/);
  assert.ok(!text.includes('<!--'), 'HTML comments render literally in a Jira comment');
});

test('ADF keeps every text node non-empty (Atlassian rejects empty text)', () => {
  const doc = toAdf(busy(), { max: 5 });
  const walk = (node) => {
    if (!node) return;
    if (node.type === 'text') {
      assert.ok(node.text.length > 0, 'empty text node');
    }
    for (const child of node.content ?? []) walk(child);
  };
  walk(doc);
});

test('plain text fallback uses wiki markup bold', () => {
  const txt = toPlainText(busy());
  assert.match(txt, /^\*Crosscheck found/);
  assert.match(txt, /\*\[HIGH\]/);
});

test('plain text fallback of a clean item stays one paragraph', () => {
  const txt = toPlainText(reportOf({}));
  assert.equal(txt.split('\n').length, 2);
});
