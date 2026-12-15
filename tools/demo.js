#!/usr/bin/env node
/**
 * Offline demo: run the audit engine on a synthetic team with no Forge tenant,
 * no credentials and no network. Useful for a first look, for screenshots, and for
 * proving that the judgement does not depend on an LLM being reachable.
 *
 *   node tools/demo.js
 *   node tools/demo.js --json
 */

import { audit, buildContext } from '../src/core/audit.js';
import { toAdf, toMarkdown, toPlainText } from '../src/core/render.js';

const NOW = '2026-12-12T09:00:00.000Z';
const day = 86_400_000;
const ago = (n) => new Date(Date.parse(NOW) - n * day).toISOString();
const ahead = (n) => new Date(Date.parse(NOW) + n * day).toISOString();

const item = {
  id: 'ari:cloud:jira:demo-site:issue/1042',
  key: 'PAY-142',
  summary: 'Add retry to the card uploader',
  description: 'Blocked by PAY-118 — waiting on the queue migration.',
  status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
  assignee: { name: 'Joon Park' },
  dueAt: ahead(2),
  webUrl: 'https://demo.atlassian.net/browse/PAY-142'
};

const raw = {
  item,
  blockedBy: [
    {
      id: 'ari:cloud:jira:demo-site:issue/1118',
      key: 'PAY-118',
      summary: 'Queue migration',
      status: { name: 'Done', statusCategory: { key: 'done' } },
      resolvedAt: ago(9),
      webUrl: 'https://demo.atlassian.net/browse/PAY-118'
    }
  ],
  comments: [
    {
      id: 'c1',
      content: 'In progress, finishing the retry path.',
      author: { name: 'Sara Lindqvist' },
      createdAt: ago(21),
      updatedAt: ago(21),
      webUrl: 'https://demo.atlassian.net/browse/PAY-142?focusedCommentId=1'
    },
    {
      id: 'c2',
      content: 'owner: Sara — she has the context on the retry budget.',
      author: { name: 'Joon Park' },
      createdAt: ago(18),
      updatedAt: ago(18)
    }
  ],
  artefacts: [
    {
      __typename: 'ExternalPullRequest',
      id: 'pr-212',
      title: 'Retry budget for uploads (#212)',
      displayName: 'Retry budget for uploads (#212)',
      url: 'https://bitbucket.org/demo/payments/pull-requests/212',
      status: 'MERGED',
      lastUpdatedAt: ago(2)
    }
  ],
  goals: [
    {
      id: 'ari:cloud:townsquare:demo-site:goal/77',
      summary: 'Zero failed uploads in Q1',
      targetDate: ahead(20)
    }
  ]
};

const asJson = process.argv.includes('--json');

const ctx = buildContext(raw, { now: NOW });
const report = audit(ctx);

if (asJson) {
  console.log(JSON.stringify({ report, adf: toAdf(report) }, null, 2));
} else {
  console.log(toMarkdown(report, { max: 6 }));
  console.log('\n' + '─'.repeat(78) + '\n');
  console.log('Plain-text fallback for REST v2:\n');
  console.log(toPlainText(report, { max: 2 }));
  console.log('\n' + '─'.repeat(78));
  console.log(`verdict: ${report.verdict} · findings: ${report.total} · warnings: ${report.warnings?.length ?? 0}`);
}
