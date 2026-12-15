import test from 'node:test';
import assert from 'node:assert/strict';

import {
  claimedOwner,
  claimsBlocked,
  claimsProgress,
  daysBetween,
  latestArtefactTime,
  latestComment,
  samePerson,
  snippet,
  toArtefact,
  toComment,
  toTime,
  toWorkItem
} from '../src/core/model.js';
import { comment, daysAgo, graphItem, pullRequest } from './helpers.js';

test('toTime accepts ISO strings, epoch numbers and null, and never throws', () => {
  assert.equal(toTime('2026-12-12T00:00:00.000Z'), Date.parse('2026-12-12T00:00:00.000Z'));
  assert.equal(toTime(0), 0);
  assert.equal(toTime(null), null);
  assert.equal(toTime(undefined), null);
  assert.equal(toTime(''), null);
  assert.equal(toTime('not a date'), null);
});

test('daysBetween is signed and returns null when either side is unusable', () => {
  assert.equal(daysBetween(daysAgo(10), daysAgo(0)), 10);
  assert.equal(daysBetween(daysAgo(0), daysAgo(10)), -10);
  assert.equal(daysBetween(null, daysAgo(1)), null);
});

test('toWorkItem reads the documented summary field', () => {
  const item = toWorkItem(graphItem());
  assert.equal(item.key, 'PROJ-1');
  assert.equal(item.title, 'Add retry to the uploader');
  assert.equal(item.statusCategory, 'indeterminate');
  assert.equal(item.done, false);
  assert.equal(item.assignee.name, 'Mira Han');
});

test('toWorkItem survives the summary/title naming inconsistency in Atlassian docs', () => {
  const item = toWorkItem({ id: 'ari:1', key: 'A-1', title: 'Only a title' });
  assert.equal(item.title, 'Only a title');
});

test('toWorkItem marks a done status from the status category, not the status name', () => {
  const localized = toWorkItem(graphItem({
    status: { name: '완료', statusCategory: { key: 'DONE' } }
  }));
  assert.equal(localized.done, true);
  assert.equal(localized.statusCategory, 'done');
});

test('toWorkItem refuses to build a work item without an id, so callers can skip it', () => {
  assert.equal(toWorkItem(null), null);
  assert.equal(toWorkItem({ key: 'NO-ARI' }), null);
});

test('toWorkItem tolerates a missing status, assignee and dates', () => {
  const item = toWorkItem({ id: 'ari:2', key: 'B-2' });
  assert.equal(item.statusName, null);
  assert.equal(item.done, false);
  assert.equal(item.assignee, null);
  assert.equal(item.dueAt, null);
});

test('toComment drops comments with no usable timestamp', () => {
  assert.equal(toComment({ content: 'hi' }), null);
  const kept = toComment(comment('hello', 3));
  assert.equal(kept.content, 'hello');
  assert.equal(kept.updatedAt, kept.createdAt);
});

test('toArtefact reads MERGED from the verified pull request status enum', () => {
  const pr = toArtefact(pullRequest('MERGED'));
  assert.equal(pr.isPullRequest, true);
  assert.equal(pr.merged, true);
  assert.equal(pr.deployed, false);
});

test('toArtefact never claims a deployment from a status it cannot verify', () => {
  const dep = toArtefact({ __typename: 'ExternalDeployment', id: 'd1', status: 'SUCCESS' });
  assert.equal(dep.isDeployment, true);
  assert.equal(dep.deployed, true);
  const unknown = toArtefact({ __typename: 'ExternalDeployment', id: 'd2' });
  assert.equal(unknown.deployed, false);
});

test('latestArtefactTime picks the newest update and ignores missing dates', () => {
  const arts = [
    toArtefact(pullRequest('OPEN', { lastUpdatedAt: daysAgo(9) })),
    toArtefact(pullRequest('OPEN', { lastUpdatedAt: daysAgo(2) })),
    toArtefact({ __typename: 'ExternalCommit', id: 'c1' })
  ];
  assert.equal(latestArtefactTime(arts), Date.parse(daysAgo(2)));
  assert.equal(latestArtefactTime([]), null);
});

test('claim patterns recognise the phrasings a real team actually uses', () => {
  for (const text of [
    'Blocked by PROJ-118',
    'we are waiting on infra',
    'this depends on the queue migration',
    "can't start until the API ships"
  ]) {
    assert.equal(claimsBlocked(text), true, text);
  }
  assert.equal(claimsBlocked('Blocker cleared'), false, 'a cleared blocker is not a claim of being blocked');
  assert.equal(claimsBlocked('Done and shipped'), false);
});

test('progress claims are recognised without matching "will start"', () => {
  assert.equal(claimsProgress('In progress, half way'), true);
  assert.equal(claimsProgress('working on it now'), true);
  assert.equal(claimsProgress('will start next week'), false);
});

test('claimedOwner reads explicit owner forms and @mentions only', () => {
  assert.equal(claimedOwner('owner: Sara'), 'sara');
  assert.equal(claimedOwner('Assignee = @j.park'), 'j.park');
  assert.equal(claimedOwner('cc @ops-team please'), 'ops-team');
  assert.equal(claimedOwner('Sara is on it'), null, 'a bare name is too ambiguous to match');
});

test('claimedOwner reads non-Latin names, which is the common case here', () => {
  assert.equal(claimedOwner('owner: 김서연'), '김서연');
  assert.equal(claimedOwner('담당자 @박준'), '박준');
  assert.equal(claimedOwner('owner: 山田太郎'), '山田太郎');
});

test('samePerson compares full names, first names and handles', () => {
  assert.equal(samePerson('Mira Han', 'mira han'), true);
  assert.equal(samePerson('mira', 'Mira Han'), true);
  assert.equal(samePerson('김서연', '김서연'), true);
  assert.equal(samePerson('sara', 'Sara Lindqvist'), true);
  assert.equal(samePerson('sara', 'Sara Kim'), true, 'a first-name claim matches any Sara; the rule errs quiet');
  assert.equal(samePerson('sara', 'Joon Park'), false);
  assert.equal(samePerson('', 'Joon Park'), false);
});

test('latestComment picks by creation time, not array order', () => {
  const older = toComment(comment('old', 9));
  const newer = toComment(comment('new', 1));
  assert.equal(latestComment([older, newer]).content, 'new');
  assert.equal(latestComment([]), null);
});

test('snippet collapses whitespace and truncates with an ellipsis', () => {
  assert.equal(snippet('  a\n\n b  '), 'a b');
  const long = snippet('x'.repeat(300), 20);
  assert.equal(long.length, 20);
  assert.ok(long.endsWith('…'));
});
