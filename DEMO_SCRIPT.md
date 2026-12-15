# Demo video — 5 minutes, shot by shot

Rules being satisfied: under five minutes, shows the Project working on the device it was
built for, public on YouTube, no third-party trademarks or copyrighted music.

The single most expensive mistake in this category is a video that opens with slides. A
judge scores five criteria across hundreds of entries; the first fifteen seconds decide
whether they watch the rest. **Open on the contradiction, already found.**

Record at 1080p, browser at 100% zoom, one Jira tab and one Rovo panel. No terminal in
the first two minutes.

---

## 0:00 – 0:15 · The contradiction

**Screen:** a Jira issue `PAY-142`, status *In Progress*, description says
*"Blocked by PAY-118 — waiting on the queue migration."*

**Voice:** "This ticket says it's blocked. PAY-118 was closed nine days ago. Nobody has
noticed, because re-reading your own dependency links is nobody's job."

**On screen:** cut to PAY-118 showing *Done*, then back to PAY-142.

---

## 0:15 – 0:40 · What Crosscheck is

**Screen:** Rovo panel, agent selector shows **Crosscheck Auditor**.

**Voice:** "Crosscheck reads what a ticket claims and what the Teamwork Graph actually
shows — dependency status, merged pull requests, who's assigned, what the goal committed
to — and reports where the two disagree. The judgement is code, not a model, so the same
ticket gives the same answer every time."

**Do not** describe the architecture yet. One sentence of product, then show it.

---

## 0:40 – 1:40 · Run it

**Action:** ask the agent: `Audit PAY-142`.

**Screen:** the returned report. Read one finding aloud, slowly. On the demo data in
`tools/demo.js` the top finding is `shipped_but_open` (it outranks on the merged PR); on a
`DEMO` project built as in `RUNBOOK.ko.md` §4 without a linked PR it is
`blocked_by_shipped`. Read whichever one is on screen — never a finding that is not:

> **[HIGH] blocked_by_shipped**
> claims: Still recorded as blocked by PAY-118 (Done).
> graph: Every blocking work item has reached a done status.
> fix: Clear the blocks link; the dependency graph is out of date.

**Voice:** "Three things per finding: what the team claims, what the graph shows, and the
smallest fix. The cap is three findings on purpose — three gets fixed, twelve gets
ignored."

---

## 1:40 – 2:30 · The second rule, which the judges will like more

**Screen:** `PAY-151`, status *In Progress*, linked pull request **merged** two days ago.

**Action:** `Audit PAY-151`.

**Voice:** "This one is worse than a stale link. The work shipped — the pull request was
merged on Tuesday — and the ticket still says In Progress. That's the item that goes
missing from a release note."

**On screen:** hover the PR link in the finding; open the merged PR; come back.

---

## 2:30 – 3:10 · Write it back, once

**Action:** ask the agent to record the findings: `Post the findings to PAY-142`.

**Screen:** the comment appears: headline, per-finding blocks, and one footer line of
check ids.

**Voice:** "Every finding carries a check id. Run the audit tomorrow and it reports nothing
new rather than posting the same comment again."

**Action:** run the audit again. It returns *"every current finding is already on the
item."*

**Voice:** "That's the difference between a tool a team keeps installed and one they mute
in a week."

---

## 3:10 – 3:50 · My work, in one answer

**Action:** `What contradicts itself in my open work?`

**Screen:** the digest — "3 of 8 open items contradict themselves", then the top findings
with their item keys.

**Voice:** "Assignees get the audit of their own work without naming a single key. This is
the standup question, answered before the meeting."

---

## 3:50 – 4:30 · Why it is not a wrapper

**Screen:** editor showing `src/core/rules.js` — the six rule objects side by side.

**Voice:** "Six rules, pure functions, no imports. The whole core runs under Node's test
runner with no dependencies: one hundred and four tests, each rule with a case that fires
and a case that stays quiet. The model is used for two things only — deciding what to
look at, and putting the finding into words."

**Screen:** terminal, `node --test tests/*.test.js`, all green. Cut before it scrolls.

---

## 4:30 – 4:50 · It declines to guess

**Screen:** `docs/architecture.md`, the "limits" section.

**Voice:** "If a scope isn't granted, a field moved, or a rule meets a shape it doesn't
expect, the app says the evidence is incomplete. It never reports a clean ticket it could
not actually read. In an audit tool, that distinction is the whole product."

---

## 4:50 – 5:00 · Close

**Screen:** the three surfaces — Rovo agent, the MCP tool list, the skill file.

**Voice:** "One engine, three ways in: a Rovo agent, an MCP server for your own coding
agent, and a skill other agents can call. Crosscheck — every claim your team makes,
checked against the work itself."

---

## Pre-flight checklist

- [ ] Total runtime **under 5:00** — trim the middle, never the opening
- [ ] The first 15 seconds show a real finding, not a title card
- [ ] No third-party trademarks in frame; blur other people's avatars and names you do
      not have permission to show (use a demo site with invented people)
- [ ] No copyrighted music. Voice only, or a licensed track
- [ ] Uploaded to YouTube as **Public**, and the link opens in a private window
- [ ] Every claim in the voice-over is visible on screen at that moment — an unshown
      claim is the fastest way to lose the Presentation criterion
- [ ] Re-record if the app returns a `warning` on camera: fix the scope first, then shoot

## What not to say

- Do not say "AI-powered" — the point is that the judgement is deterministic. Say what it
  checks and show it.
- Do not claim a user count, a time saving or an accuracy figure you have not measured.
  Fabricated metrics are a disqualification risk under every one of these rule sets.
- Do not narrate the manifest. Nobody has ever awarded a prize for a correct `app.rovo`
  block; they award for the contradiction on screen at 0:12.
