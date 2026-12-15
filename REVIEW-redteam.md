# Red-team review — Crosscheck (Codegeist 2026)

Written as an adversarial judge who has 9,678 entries to get through and a rubric that
weights **Technological Implementation** first (it breaks ties). Every "found" item below
was attacked against the actual code, not read about. Every "fixed" item names the test
that now proves it.

Severity: **D** disqualifying · **A** kills the score · **B** visible weakness · **C** polish.

---

## 1. Disqualifying and near-disqualifying

### D-1 · `app.rovo` becomes mandatory on 5 January 2027 — inside the judging window ✅ fixed
Atlassian enforces `app.rovo` for apps defining `rovo:mcp` or `rovo:skill` **from
2026-01-05**, and Codegeist judging runs 5 January – 3 February 2027. An app that deploys
in December and omits this block **fails to deploy on the first day a judge installs it**.
That is a zero with no error a judge would report.

Fixed before submission: `app.rovo` present with `tag: crosschk` (8/8 chars),
description 78/100, keywords 41/50 combined. `tools/lint_manifest.py` checks all three
limits, and `tools/selftest.py` proves the check fails when the block is removed.
Residual risk: `@forge/manifest` 13.9.1 rejects the block (`additionalProperties: false`).
Handled in `RUNBOOK.ko.md` — upgrade the CLI; if it still rejects, the block goes in after
the upgrade, and the runbook says so explicitly.

### D-2 · `rovo:mcp` name limit (30 chars) and `rovo:skill` frontmatter constraints ✅ fixed
`rovo:mcp.name` > 30 characters fails lint; `SKILL.md` `name` must equal its directory name
and be ≤ 55 characters; `allowed-tools` must cover every `dependencies.tools` entry.
All three are now checked mechanically, and each has a negative test in
`tools/selftest.py` (7 mutations, all rejected).

### D-3 · A judgment call stated as a fact would be a rule violation ⚠️ accepted risk
The rules require the project to be **original work, solely owned, not funded by the
sponsor**. This app was written for the hackathon inside the submission period; no
existing product was rebranded, no Atlassian support was received. Nothing in the
repository claims otherwise. Residual risk: none identified, but it depends on the entrant's
declaration being true, which is not something code can prove.

---

## 2. Score-killing defects

### A-1 · The dedupe marker was an HTML comment that Jira prints as debris ✅ fixed
The first implementation wrote `<!-- crosscheck:8af3c1d2 -->` into the comment. In Jira
Cloud a comment is ADF or wiki markup, **not HTML** — the marker would have been rendered
as literal text at the bottom of every audit comment, in the demo, on camera.

Fixed: the marker is now a visible token `cc-<hash>` in one footer line for the whole
comment, not one per finding.
Tests: `render.test.js` — *"the check id is a plain token, not an HTML comment that Jira
would print as debris"*, *"ADF carries one check id per rendered finding, in one footer
line"*.
Knock-on: three documents claimed a "hidden marker". All three were corrected
(`README.md`, `SUBMISSION.md`, `DEMO_SCRIPT.md`, `docs/architecture.md`). **A judge who
finds a doc describing behaviour the code does not have is entitled to doubt the rest of
it.**

### A-2 · Non-Latin owner names were silently never checked ✅ fixed
`claimedOwner` used `[\w][\w.\-]{1,60}`, and JavaScript's `\w` is ASCII-only. A comment
reading `owner: 김서연` produced **no claim at all**, so `owner_mismatch` never fired — on
a demo recorded in Korean, in front of judges for whom that is the normal case. The rule
would have looked broken exactly where it matters.

Fixed: the capture class is now "any run of non-separator characters".
Tests: *"claimedOwner reads non-Latin names, which is the common case here"* (Korean,
@handle Korean, Japanese), plus `samePerson` tests for full name / first name / handle.

### A-3 · A typo in a rule filter produced "consistent" ✅ fixed
`audit(ctx, { only: ['blocked_by_shipped_typo'] })` filtered the rule set to empty and
returned `verdict: 'consistent'` — a clean bill of health from an audit that ran nothing.
For an auditor, that is the worst possible failure: confidently wrong.

Fixed: `verdict: 'nothing_checked'` when no rule ran, and `unknownRules` is returned so the
caller can see the typo.
Tests: *"an unknown rule filter says nothing was checked, never 'consistent'"*.

### A-4 · A forced re-post posted a comment saying nothing was new ✅ fixed
`postFindingComment` with `force: true` bypassed the idempotence check, then rendered with
`showReported: false`, whose output is *"Every finding here has already been posted on this
work item."* — the app would have posted a comment about not posting a comment.
Fixed: `force` now propagates as `showReported: true` into both renderers.

### A-5 · A numeric `context.jira.issueKey` would have produced a 404 that looks like a bug ✅ fixed
Atlassian's own action-context example shows `"issueKey": 1` (a number) alongside
`issueId: 123`, and the documentation warns that inputs are model-extracted and must not be
trusted. The original resolver passed whatever it found straight into
`/rest/api/3/issue/<value>`.
Fixed: candidates are validated against `^[A-Z][A-Z0-9_]*-[0-9]+$`, normalised to upper
case, and a failure returns a message naming the required form.
Tests: *"refuses a numeric issueKey from the context"*, *"normalises a lowercase key"*.

### A-6 · `@forge/api` was not declared as a dependency ✅ fixed
The code imports it lazily, so tests passed — but `forge deploy` bundles the app and would
have failed to resolve the module. Fixed: `"@forge/api": "^8.6.0"` in `dependencies`
(8.6.0 is the current published version, checked against the npm registry).

### A-7 · The "tests" story could have been a house of cards ⚠️ accepted risk
120 tests pass, but they test **the code's behaviour against my model of the API**, not
against a live tenant. If Atlassian's `jiraWorkItemHierarchy` returns a different node
shape than the reference documents, findings go quiet rather than wrong — which is the safe
direction, but it is not proof.
Mitigation, stated in `docs/architecture.md` §9: adapters are tested with fakes, and the
docs say a fake is honest about being an assumption while a recorded cassette pretends to
be live data. Residual risk is real and disclosed rather than hidden.

---

## 3. Differentiation — the criterion I was most likely to lose

**The attack:** "This is a release-readiness gate. I have seen four of these in this
hackathon already." That is true — searching GitHub for other Codegeist 2026 entries turns
up deterministic release gates, blast-radius tools and spec-drift checkers. The space of
"deterministic Jira AI tools" is not empty.

**What actually differs, and is now stated first in the pitch:**

| Other entries in the space | Crosscheck |
| --- | --- |
| gate a *release* against external checks (readiness, cooling, SOW scope) | compare a team's **own record** to itself — claim vs fact |
| report findings | report findings **and refuse to repeat itself**, via check ids |
| write to the issue once | idempotent write-back with per-finding identity |

The load-bearing sentence is *"the team's record contradicts itself"*, not *"the release is
not ready"*. That is a different product with a different buyer (a tech lead cleaning up a
board vs. a release manager gating a deploy), and the submission now leads with it.

**Residual risk: moderate.** If judges see three similar entries in one sitting, the
difference has to be legible in fifteen seconds. `DEMO_SCRIPT.md` opens on the
contradiction for exactly that reason. I would not bet the entry on uniqueness; I would bet
it on the implementation depth below.

---

## 4. Implementation depth — what a sceptical judge would probe

| Probe | Result |
| --- | --- |
| "Is the core really dependency-free?" | `src/core/*.js` has zero `import` statements. Verified by reading; no bundler tricks. |
| "Do the tests run without installing anything?" | `node --test tests/*.test.js` → 120 pass with no `node_modules`. |
| "Is the LLM doing the judgement?" | No. Six pure functions; the model routes and phrases. `src/core/` cannot reach a network. |
| "What happens when the graph returns nothing?" | Empty results are distinguished from failures: a rejected fetch becomes `report.warnings`, and the agent prompt forbids calling an item clean when a warning is present. |
| "What if a Preview field moves?" | `summary`/`title` both accepted; the goals query falls back to an identity-only query on a schema error. |
| "Is the write path safe?" | ADF to v3, plain-text v2 fallback, and a typed error when both fail — never a silent drop. |
| "Does it spam?" | No: already-reported findings are skipped; `unreported` is reported honestly. |
| "Could it be a single hardcoded demo path?" | Six rules, each with a firing case **and** four near-miss quiet cases; `digest` aggregates across items. |

---

## 5. Presentation

- **B-1** The first demo script opened on architecture. Rewritten to open on the
  contradiction at 0:12, with the architecture reduced to a 40-second segment at 3:50.
- **B-2** The submission claimed "bonus prizes: up to $6,000" in an early draft. **The rules
  allow one Grand Prize and one Bonus Prize per submission.** The text now says plainly that
  four bonus pools are targeted to raise the chance of one, and states the $1,500 ceiling.
  Overstating a prize is the easiest claim for an administrator to check and the most
  embarrassing to be caught on.
- **B-3** Every number in the submission is now either a test count that reproduces, a line
  count you can check, or a regulation limit. No user counts, no time-saved figures, no
  accuracy percentages — inventing one is a disqualification risk under these rules.

---

## 6. What only a live tenant could reveal (added 15 December 2026)

The first version of this review said the biggest risk was that the tests proved the code
against *my model* of the API rather than the API. That risk was real and it cost five
defects, every one of them invisible to a green test suite:

| Defect found live | What it would have done to a judge |
| --- | --- |
| `requestJira` refused a plain string path (needs a `route` Route) | Panel and write-back die on first use — the app looks broken |
| Custom UI bridge wraps the call as `{ call: { functionKey, payload } }` | "Post findings" silently ran an audit instead: a button that does nothing |
| The graph returns 200 with `data` **and** `errors[]` for a bad field | "The field moved" reads as "nothing found": the exact failure the app claims to prevent |
| Docs say `JiraWorkItem.title`; the schema has `summary` (FieldUndefined) | Every hierarchy query empty — `blocked_by_shipped` never fires |
| Teamwork Graph is empty on a fresh site for a while | "No contradictions" on an item nobody could read |

All five are fixed, and each fix has a test that names the failure: routing is injected,
the resolver unwraps the bridge call, field errors become evidence warnings, the normaliser
accepts either title field, and an empty graph produces `evidence: 'empty'` with a warning
instead of a clean verdict. The lesson is the one this entry is built on: a tool that
reports its own uncertainty survives a new environment; a tool that reports confidence does
not.

## 7. What I could not fix, and why

1. **Deployment status is not read.** `ExternalDeployment`'s fields are absent from the
   published reference. Guessing them risks a query that errors wholesale, which would take
   down the working PR signal with it. The gap is documented in `docs/architecture.md` §8
   and named in the submission's "limits" section. A judge who reads it sees judgement; a
   judge who finds it themselves sees dishonesty — so it is written down.
2. **Claim detection is four regexes.** It will miss "we're stuck until infra lands". Recall
   is traded for predictability on purpose, and the patterns are four lines in
   `src/core/model.js` that anyone can read in ten seconds.
3. **`owner_mismatch` matches tokens, not identities.** Two people named Sara would confuse
   it. Identity matching needs account IDs, which free text does not carry.

Deployment, which an earlier draft listed here, is no longer outstanding: the app runs in
production on a live site, is installed, and has a judge installation link. What remains
outside the code is the video, the Devpost entry and keeping that link alive through
judging.

---

## 8. Verdict

The entry is not disqualified and is not a wrapper. Its weakest point is differentiation
in a crowded space; its strongest is that the judgement is code, is tested, and declines to
guess. If it loses, it should lose on taste, not on a defect a judge can point at — and the
four defects that would have been pointed at (A-1, A-2, A-3, A-5) are fixed and covered by
tests that name the failure.
