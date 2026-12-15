# Architecture

Why the pieces are shaped this way, and what each choice costs.

---

## 1. Two planes: claims and facts

Every input is normalised into one of two planes.

| Plane | Source | Example |
| --- | --- | --- |
| **Claim** | text a person wrote | `"blocked by PAY-118"`, `"in progress"`, `"owner: Sara"` |
| **Fact** | structural state the graph holds | `statusCategory: done`, `pullRequest.status: MERGED`, `assignee: Joon` |

A rule may only compare a claim to a fact. It may never compare two claims. That single
constraint is what keeps findings falsifiable: if both sides are opinions, the report is
an argument; if one side is graph state, the report is a contradiction.

Claim extraction is deliberately four regular expressions (`src/core/model.js`), not an
LLM. It is weaker — it will miss a blocker described as "we're stuck until infra lands" —
but it is enumerable, so a reviewer can predict its output, and it cannot hallucinate a
claim that was never made. Precision over recall is the right trade for an auditor whose
findings get acted on.

## 2. The rule contract

```js
{ id, title, severity, evaluate(ctx) -> Finding | null }
```

`ctx` is a plain object: the item, blockers, artefacts, comments, goals, `now`, `config`.
A rule returns one finding or nothing. It cannot fetch, cannot write, cannot read the
clock, and cannot throw usefully — `audit()` catches a throw and records it as a
low-severity note so the other five rules still run.

Adding a rule is adding an object here plus a firing test and a quiet test. The intended
next step for a real team is their own rules: *our PRs need a changelog label*, *our
migrations need two approvals*. The engine does not care what a rule looks at.

## 3. Why the item comes from REST and the connections come from the graph

The Teamwork Graph has a direct work-item query, and we deliberately do not use it for the
item itself.

- Jira REST `/rest/api/3/issue/{key}` has stable, documented fields (`fields.summary`,
  `fields.status.statusCategory.key`, `fields.duedate`) and returns the numeric `issueId`
  that the ARI needs: `ari:cloud:jira:{cloudId}:issue/{issueId}`.
- The graph is where *relationships* live: `jiraWorkItemHierarchy`,
  `jiraWorkItemComments`, `jiraWorkItemDevelopmentArtifacts`, `jiraWorkItemGoals`.

This split means a Preview-era rename in `JiraWorkItem` breaks decoration, not identity.
It also means one REST call resolves both the item and its ARI, so the graph calls can run
in parallel.

## 4. Seven scopes, one per object type read

| Object | Scope | Used for |
| --- | --- | --- |
| JiraWorkItem | `read:graph:issue:jira` | blockers, assigned work |
| JiraWorkItemStatus | `read:graph:issue-status:jira` | blocker state |
| JiraWorkItemComment | `read:graph:issue-comment:jira` | claims, ownership, staleness |
| JiraSpace | `read:graph:project:jira` | reserved for project-level digests |
| AtlassianUser | `read:graph:user:atlassian` | assignee identity |
| AtlassianGoal | `read:graph:goal:atlassian` | committed dates |
| ExternalPullRequest | `read:graph:pull-request:external` | merged pull requests |

The last row is the one the first draft of this app got wrong: `shipped_but_open` reads
`ExternalPullRequest`, which has its own scope under the per-object-type scheme that
replaced the Early Access `read:graph:jira`. Without that scope the development-artifact
query returns zero rows and the rule looks like it simply found nothing — the API's
failing-closed behaviour turning a missing permission into a silent "clean".
`tools/lint_manifest.py` now fails a manifest that queries an object type without
declaring its scope, and `tools/selftest.py` proves the check rejects exactly that
mutation.

No product-wide `read:graph:jira`. A missing scope returns **empty results, not an error**,
which is why the app treats "no rows" differently from "could not read" wherever it can:
a failed `fetchArtefacts` produces a warning attached to the report, and the agent prompt
forbids calling a warned item clean.

## 5. Determinism, and the fingerprint

`hash32` is FNV-1a over `ruleId + item ARI + claim + reality`. No `crypto` import, no
randomness, no clock.

Consequences:

- Re-auditing an unchanged item reproduces the same fingerprints.
- A fingerprint is written into a comment as the token `cc-8af3c1d2`, in one footer line,
  which lets the next audit recognise its own prior output and skip it. Running the audit
  daily adds nothing when nothing changed. The token is visible rather than an HTML
  comment because Jira Cloud renders `<!-- -->` literally, and a marker that prints as
  debris is worse than a small one.
- Two different findings never collide in practice: the claim and the reality strings
  differ, and the item ARI is in the hash.

The cost is that a *changed* claim produces a new fingerprint, so an item whose blocker
text was edited will be reported again. That is intended: the contradiction changed shape.

## 6. Output: three renderers, one report

| Renderer | Consumer | Why it exists |
| --- | --- | --- |
| `toMarkdown` | Rovo agent, MCP tools, terminals | readable in a chat surface |
| `toAdf` | `POST /rest/api/3/issue/{key}/comment` | v3 expects Atlassian Document Format |
| `toPlainText` | `POST /rest/api/2/issue/{key}/comment` | fallback when a tenant rejects the ADF |

The ADF builder is tested for two properties that Atlassian enforces and that are easy to
violate by accident: every `text` node must be non-empty, and every `listItem` must
contain a `paragraph`.

## 7. Failure modes, and what the app does

| Failure | Behaviour | Why not otherwise |
| --- | --- | --- |
| Graph returns `errors[]` with `data` | use the data, surface a warning | GraphQL fails partially; treating it as total loss hides usable facts |
| Graph returns `errors[]` with no data | `GraphError`, caught per fetch, turned into a warning | one dead edge should not fail the audit |
| Goal schema rejects `targetDate` | retry an identity-only query | a Preview field should cost one rule, not the app |
| Scope not granted | empty rows → rule stays quiet, warning recorded | the API gives no error to key off |
| A rule throws on an unexpected shape | low-severity "rule could not be evaluated" note | failing loudly is better than a silent clean result |
| ADF rejected (400) | retry v2 with wiki markup | a write path that silently drops is worse than no write |
| `cloudId` missing from the call context | `JiraError` before any graph call | a malformed ARI produces a confusing empty result three layers later |

## 8. Known limits

1. **Deployments are not read.** `ExternalDeployment`'s fields are absent from the
   published reference, so `shipped_but_open` fires on `ExternalPullRequest.status =
   MERGED` only. A deployment without a linked merged PR will not be detected. Fixing this
   means adding the fragment and the deployment scope once the fields are documented.
2. **Claim recall is limited by four regexes.** No negation handling: "no longer blocked"
   still matches `blocked`. In practice the rule then compares against blocker status and
   usually stays quiet, but it is a false-positive path worth naming.
3. **`owner_mismatch` matches tokens, not identities.** A claim naming "Sara" matches an
   assignee "Mira Sara Lindqvist"; two different people named Sara would confuse it.
   Identity matching needs account IDs, which free text rarely contains.
4. **The stale window is a constant (14 days).** Per-project configuration is the obvious
   next step; the manifest has no config surface for hackathon scope.
5. **`atlassianUserAssignedJiraWorkItems` is capped at 25 per page and 4 pages.** The
   `audit-my-work` limit is 8 by default for latency, not correctness.

## 9. Test strategy

104 tests, no dependencies, no network.

| File | What it proves |
| --- | --- |
| `model.test.js` | field-name tolerance, status-category reading, claim patterns |
| `rules.test.js` | every rule fires on its case and stays quiet on four near-misses |
| `audit.test.js` | fingerprint stability, dedupe, ranking, digests, config |
| `render.test.js` | markdown caps, ADF well-formedness, empty-text rejection |
| `adapters.test.js` | pagination bounds, GraphError, goal fallback, ADF→v2 write path |
| `index.test.js` | handlers under injected clients, partial failure, dry run, dedupe |

The adapters are tested with fakes rather than with recorded traffic: a fake is honest
about being an assumption, while a cassette pretends to be live data.
