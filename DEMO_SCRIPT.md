# Demo video — 5 minutes, shot by shot (2026-12-15, live-tenant version)

Everything below is recordable **today**, on the live site, with the app already installed.
Rules being satisfied: under five minutes · the Project working on the device it was built
for · public on YouTube · no third-party trademarks or copyrighted music.

Record at 1080p, browser at 100% zoom, one Jira tab. No title card before 0:20.

---

## 0:00 – 0:15 · The contradiction, in Jira, before any app

**Screen:** `KAN-1`, status *진행 중 (In Progress)*, description says
*"Blocked by KAN-2 - waiting on the queue migration."* Click the linked `KAN-2`: its status
is **완료 (Done)**. Back to KAN-1.

**Voice:** "This ticket says it is blocked. The thing blocking it was finished. Nothing in
Jira compares those two sentences — the link is a month old and re-reading your own
dependency links is nobody's job."

*Do not* explain the architecture yet. This is the whole product in one screen.

---

## 0:15 – 0:40 · What Crosscheck is

**Action:** on the same issue, **앱 작업 보기 → Crosscheck**. The panel opens.

**Voice:** "Crosscheck reads what a work item claims and what the Teamwork Graph actually
shows — dependency status, merged pull requests, who is assigned, what the goal committed
to — and reports where the two disagree. The judgement is code, not a model, so the same
item gives the same answer every time."

---

## 0:40 – 1:40 · A real finding, read slowly

**Screen:** `KAN-3` → **앱 작업 보기 → Crosscheck**. The panel reports

> **Medium · A comment names a different owner**
> Claims — "owner: Sara Lindqvist — she is picking this up while Joon is on leave."
> Graph — the current assignee is 김민혁.
> Fix — confirm who owns this and make the assignee match.

**Voice:** "Two weeks ago someone wrote who owns this. The assignee changed. The person
being messaged about it is still Sara. Three things per finding: what the team claims, what
the graph shows, and the smallest fix — and the cap is three findings, because three get
fixed and twelve get ignored."

**On screen:** hover the claim line, then the graph line, so a viewer can see they are two
different sources.

---

## 1:40 – 2:20 · Write it back, once

**Action:** press **Post findings to this issue**.

**Screen:** the comment appears in the activity feed: `Crosscheck found 1 contradiction
(1 medium)`, `[MEDIUM] owner_mismatch`, claims / graph / fix, `Check ids: cc-…`.

**Voice:** "Every finding carries a check id. The comment is written in the issue, not in a
dashboard nobody opens."

**Action:** reopen the panel (or **Re-run audit**). The same finding now says
**already posted**, and the button is disabled.

**Voice:** "Run it again tomorrow and it does not post twice. That is the difference between
a tool a team keeps installed and one they mute in a week."

---

## 2:20 – 3:00 · It is code, and you can run it

**Screen:** terminal.

```bash
$ npm test
# tests 120
# pass 120
# fail 0
```

**Voice:** "One hundred and twenty tests, no dependencies, no network. The core has no
imports at all — the rules are pure functions over two planes, claims and facts, so a rule
can never compare two opinions."

**Screen:** `node tools/demo.js` — the same engine on invented data, showing
`blocked_by_shipped` and `shipped_but_open` findings.

**Voice:** "This is the same engine on a prepared work item. The panel, the Rovo agent and
the MCP tools all call it; none of them re-implements a rule."

---

## 3:00 – 3:40 · What it refuses to do

**Screen:** back to Jira, a work item whose graph rows are empty (a fresh item). The panel
shows **Not enough evidence to judge this item** instead of a clean result.

**Voice:** "If the graph returns nothing — not indexed, scope not granted, an item with no
comments or links — it says the evidence is incomplete. It never reports a clean item it
could not read. In an audit tool that distinction is the entire product."

---

## 3:40 – 4:10 · Close

**Screen:** the four surfaces — issue panel, Rovo agent card, the MCP tool list, the
`SKILL.md`.

**Voice:** "One engine, four ways in: the issue panel, a Rovo agent, an MCP server for your
own coding agent, and a skill other agents can call. Crosscheck — every claim your team
makes, checked against the work itself."

---

## Pre-flight checklist

- [ ] Total runtime **under 5:00**
- [ ] First 15 seconds show a real contradiction in Jira, not a title card
- [ ] Every claim in the voice-over is visible on screen at that moment
- [ ] The write-back segment shows the comment **and** the "already posted" state
- [ ] No copyrighted music; voice only
- [ ] Uploaded to YouTube as **Public**; link opens in a private window
- [ ] Re-record if the panel shows a warning on an item that should be readable — that is a
      real signal, not a cosmetic one

## What not to say

- Do not say "AI-powered" — the point is that the judgement is deterministic.
- Do not claim a user count, a time saving or an accuracy figure that was not measured.
- Do not narrate the manifest; nobody has ever awarded a prize for a correct `app.rovo`.
