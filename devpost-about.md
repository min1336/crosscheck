## Inspiration

Every engineering team I have worked in had one person who knew why things were the way they were. When that person went on holiday, the team shipped less confidently — not because the information was gone, but because nobody could tell which parts of it were still true.

Atlassian's framing for this hackathon is exact: "AI can think. But knowing what to do takes context." I think the hard part is narrower than context — it is **contradiction inside the context**. The graph knows both halves of the story: the ticket says one thing, the linked pull request, status, assignee and goal say another. Nothing in the product compares them. So I built the comparison.

Jira is full of sentences people wrote weeks ago and never edited: *"blocked by PAY-118"*, *"in progress, finishing the retry path"*, *"owner: Sara"*. The graph knows PAY-118 shipped nine days ago, that no pull request exists, that the assignee changed to Joon. Each of those is cheap to fix and expensive to miss — and each is invisible to a summariser, because answering it requires walking the graph and comparing two states, not generating a paragraph.

## What it does

Crosscheck audits a Jira work item and returns ranked findings. Each finding is a pair: what the team claims, and the fact that contradicts it, both cited.

| Rule | Claim | Reality it is checked against |
| --- | --- | --- |
| `blocked_by_shipped` | "blocked by PROJ-118" | PROJ-118's status category is `done` |
| `shipped_but_open` | status is *In Progress* | a linked pull request has `status: MERGED` |
| `stale_claim` | "in progress, finishing the retry path" | no pull request, comment or status change since |
| `owner_mismatch` | "owner: Sara" | the current assignee is someone else |
| `goal_date_drift` | due 2 December | the linked goal is committed for 20 December |
| `orphan_blocker` | "blocked by" something | the blocker cannot be read at all |

Findings are capped at three and ranked by severity. Each carries the smallest fix: *clear the blocks link*, *close the item*, *set the status honestly*.

There are four surfaces over one engine:

- an **issue panel** — the audit sits in the issue view, next to the status field the finding is about, with the write action one press away;
- a **Rovo agent** — "What contradicts itself in my open work?";
- a **Rovo skill** — the audit procedure other agents can invoke;
- a **Rovo MCP server** — the same tools, including the write-back, for Rovo Studio custom agents and third-party clients such as Claude Code.

## How we built it

One deterministic engine with a thin Forge skin.

**Two planes.** Graph payloads are normalised into `claims` (text a person wrote) and `facts` (structural state the graph holds). Rules only ever compare a claim to a fact, so a rule cannot accidentally compare two opinions.

**Rules are pure functions.** `src/core/` has no imports at all — no Forge, no LLM, no network, not even `crypto` (findings are fingerprinted with FNV-1a in twelve lines). That is what lets 120 tests run with `node --test` and no `node_modules`, and what makes the same work item produce the same bytes on every run.

**The graph is queried only for connections.** The work item comes from Jira REST, which has stable, documented fields. The Teamwork Graph supplies what REST cannot: `jiraWorkItemHierarchy` for blockers, `jiraWorkItemComments` for claims, `jiraWorkItemDevelopmentArtifacts` for merged pull requests, `jiraWorkItemGoals` for the committed date. Seven object types, one scope each, nothing wider.

**Write-back that does not spam.** Before posting, the app checks the item's existing comments for the check ids it wrote last time. Already-reported findings are skipped, so running the audit every morning adds one comment, not thirty. It also refuses to read its own output as a claim: the posted comment quotes the claim it reports, and a naive reading of that quote would create a slightly different finding on every run — a comment loop that never settles.

## Challenges we ran into

The app is deployed to a live Jira site, and that is where the expensive bugs were. Five defects were invisible to a green test suite and obvious the first time a judge would have clicked:

- `@forge/api` rejects a plain string path — `requestJira` needs a Route built with the `route` tag. Fixed by injecting the tag and interpolating the key as a value.
- A Custom UI bridge call arrives wrapped as `{ call: { functionKey, payload }, context }`. Reading `payload.action` off the top level silently turned *post the findings* into *audit again* — a button that did nothing. The panel resolver now unwraps the call.
- The graph answers HTTP 200 with `data` **and** `errors[]` when a field is wrong. Ignoring the array turns "the field moved" into "nothing found", which is the exact failure this app exists to prevent. Those errors are now evidence warnings on the report.
- Atlassian's curated-query page shows `title` on `JiraWorkItem`; the live schema has `summary` and returns `FieldUndefined` for `title`. The code accepts either, and the disagreement is named in `src/queries.js`.
- On a fresh site the graph has no rows for a while. A report whose evidence is empty now says *not enough evidence to judge this item* rather than *consistent*.

## Accomplishments we are proud of

- **120 tests, zero dependencies, zero network.** `npm test` works on a clean checkout.
- **A manifest linter with negative tests.** `tools/lint_manifest.py` checks the rules that actually break deployments, and `tools/selftest.py` proves it rejects nine deliberately broken manifests.
- **Honest degradation.** Missing scope, moved field, unreadable blocker, broken rule, empty graph — each has a defined, visible outcome, and none of them is "looks clean".

## What we learned

A summariser and an auditor fail differently. A summariser fails by being vague, which is annoying. An auditor fails by being confidently wrong, which is worse than useless. The discipline that followed: no finding without two citations, no rule without a quiet case in the test suite, and no claim of a clean item when a warning is present.

## What's next

- **Deployment reality.** Add `ExternalDeployment` once its fields are published, so "shipped" means deployed, not just merged.
- **Scheduled audits.** A Forge scheduled trigger that audits a team's open work each morning and posts one digest.
- **Rule contributions.** The rule interface is a handful of objects in one file; a team should be able to write its own rule and have the engine rank it with ours.

## Built with

Atlassian Forge (`nodejs24.x`), Rovo agent + skill + MCP modules, Teamwork Graph API (GraphQL), Jira REST API v3/v2, Atlassian Document Format, Custom UI, Node.js built-in test runner. No third-party runtime dependencies.
