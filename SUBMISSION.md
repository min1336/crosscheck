# Devpost submission text — Crosscheck

Everything below is written to paste into the Devpost form. It is in English because
Codegeist requires English submission materials.

Checked against the submission requirements in the official rules:
access/installation link · demo video under 5 minutes on public YouTube · category ·
bonus prizes with the material each one asks for · explanation of the technology
requirement · text description · configuration instructions.

---

## Project name

Crosscheck

## Elevator pitch (200 characters)

Your Jira says "blocked". The graph says the blocker shipped last week. Crosscheck finds
where a team's record contradicts itself, cites both sides, and writes the fix onto the
ticket.

## Category

**Apps for Software Teams**

## Bonus prizes submitted for

- **Best Agents — Rovo/Assignable agents** (uses the `rovo:agent` module and a reusable
  `rovo:skill`)
- **Best app with Atlassian MCP** (uses `rovo:mcp`; ships an open-source `SKILL.md`)
- **Best apps with Teamwork Graph integration** (consumes the Teamwork Graph API across
  seven object types)
- **Best Marketplace published app** (marketplace review ticket link)

> The rules allow one Grand Prize and one Bonus Prize per submission. This entry is
> eligible for four bonus pools because eligibility is cheap to satisfy and the pools are
> judged separately — not because we expect four prizes.

## Links

- Installation link for judges: `<START-SHARING LINK>` (see RUNBOOK.ko.md, step 5)
- Demo video (under 5 minutes, public YouTube): `<YOUTUBE URL>`
- Source: `<GITHUB URL>` (MIT)
- Marketplace review ticket: `<TICKET URL>` (bonus: Marketplace published app)

## How this meets the technology requirement

Codegeist asks for an app built on **Atlassian Forge** that integrates with at least one
Atlassian product or platform capability. Crosscheck is a Forge app (`manifest.yml`,
`nodejs24.x` runtime) and it integrates with three:

- **Jira** — reads the work item over REST `/rest/api/3/issue/{key}`, writes findings as a
  comment (ADF on v3, wiki markup on v2 as fallback), behind `read:jira-work`,
  `write:jira-work`, `read:jira-user`.
- **Rovo** — ships three Rovo module types in one app: `rovo:agent` (the *Crosscheck
  Auditor* agent), `rovo:skill` (a reusable audit procedure other agents can invoke), and
  `rovo:mcp` (the same actions as MCP tools for Rovo Studio custom agents and third-party
  MCP clients). Plus `app.rovo` metadata, which becomes mandatory for `rovo:mcp` and
  `rovo:skill` apps on 5 January 2027 — inside the judging window.
- **Teamwork Graph** — the actual context source: `jiraWorkItemHierarchy`,
  `jiraWorkItemComments`, `jiraWorkItemDevelopmentArtifacts` and `jiraWorkItemGoals`, under
  one per-object-type scope each, and nothing wider.

## Setup, for a judge

1. Open the installation link above and install the app on a Jira site you administer
   (free developer sites work: `developer.atlassian.com/cloud`). The install screen lists
   the scopes; approve them. If you decline the `read:graph:*` scopes the app still
   installs, but every audit will say the evidence is incomplete instead of inventing a
   clean result.
2. In Jira, open any work item. Ask Rovo: **Ask Rovo → Crosscheck Auditor →
   `Audit <ISSUE-KEY>`**. The audit is read-only.
3. To see a finding write itself back: `Post the findings to <ISSUE-KEY>`. Running the same
   audit again reports that everything current is already on the item, instead of posting
   a second comment.
4. No API keys, no external service, no configuration file. The judgement runs in Forge
   with the caller's own permissions.
5. To see the rules fire on invented data without a tenant: `node tools/demo.js`, and
   `npm test` (104 tests, no dependencies).

If the Rovo agent is missing after install, the site has Rovo turned off or the app's
Rovo modules have not propagated yet — the app's actions still work from Rovo Studio and
through the MCP tools.

Every engineering team we have worked in had one person who knew why things were the way
they were. When that person went on holiday, the team shipped less confidently, not
because the information was gone, but because nobody could tell which parts of it were
still true.

Atlassian's framing for this hackathon is exact: "AI can think. But knowing what to do
takes context." We think the hard part is narrower than context — it is **contradiction
inside the context**. The graph knows both halves of the story: the ticket says one
thing, the linked pull request, status, assignee and goal say another. Nothing in the
product compares them. So we built the comparison.

## What it does

Crosscheck audits a Jira work item and returns ranked findings. Each finding is a pair:
what the team claims, and the fact that contradicts it.

| Rule | Claim | Reality it is checked against |
| --- | --- | --- |
| `blocked_by_shipped` | "blocked by PROJ-118" | PROJ-118's status category is `done` |
| `shipped_but_open` | status is *In Progress* | a linked pull request has `status: MERGED` |
| `stale_claim` | "in progress, finishing the retry path" | no pull request, comment or status change since |
| `owner_mismatch` | "owner: Sara" | the current assignee is someone else |
| `goal_date_drift` | due 2 December | the linked goal is committed for 20 December |
| `orphan_blocker` | "blocked by" something | the blocker cannot be read at all |

Findings are capped at three in the comment and ranked by severity. Each carries the
smallest fix: *clear the blocks link*, *close the item*, *set the status honestly*.

Three surfaces over one engine:

- a **Rovo agent** — "What contradicts itself in my open work?"
- a **Rovo skill** — the audit procedure other agents can invoke
- a **Rovo MCP server** — the same tools, including the write-back, for Rovo Studio custom
  agents and third-party clients such as Claude Code

## How we built it

The app is one deterministic engine with a thin Forge skin.

**Two planes.** Graph payloads are normalised into `claims` (text a person wrote) and
`facts` (structural state the graph holds). Rules only ever compare a claim to a fact, so
a rule cannot accidentally compare two opinions.

**Rules are pure functions.** `src/core/` has no imports at all — no Forge, no LLM, no
network, not even `crypto` (findings are fingerprinted with FNV-1a in 12 lines). That is
what lets 102 tests run with `node --test` and no `node_modules`, and what makes the same
work item produce the same bytes on every run.

**The graph is queried only for connections.** The work item itself comes from Jira REST
(`/rest/api/3/issue/{key}`), which has stable, documented fields. The Teamwork Graph
supplies what REST cannot: `jiraWorkItemHierarchy` for blockers,
`jiraWorkItemComments` for claims, `jiraWorkItemDevelopmentArtifacts` for merged pull
requests, `jiraWorkItemGoals` for the committed date. Seven object types, seven scopes, no
wider.

**Schema tolerance, because the API is Preview.** Atlassian's own reference lists
`JiraWorkItem.summary`, while several curated-query examples select `title`; the
normaliser accepts either. The goals query asks for a target date optimistically and
falls back to an identity-only query if the schema rejects the field. A rule that throws
becomes a low-severity note, not a failed audit.

**Write-back that does not spam.** Before posting, the app checks the item's existing
comments for the check ids (`cc-…`) it wrote last time. Already-reported findings are
skipped, so running the audit every morning adds one comment, not thirty. It also refuses
to read its own output as a claim: the posted comment quotes the claim it reports, and a
naive reading of that quote would create a slightly different finding on every run — a
comment loop that never settles. The app's comments are recognised by their footer and
ignored by the rules, while still carrying the check ids dedupe needs. The ids are
visible in a single footer line on purpose: HTML comments render as literal debris in a
Jira comment, so a marker that claims to be invisible is worse than a small one.

**ADF, with a fallback.** Comments are posted as Atlassian Document Format to REST v3. If
a tenant rejects the document, the same comment goes to v2 as wiki-markup text. A write
path that fails silently is worse than no write path.

## Challenges we ran into

- **A Preview API with two names for the same field.** The first live query returned an
  empty title because the response used `summary` and the example used `title`. The fix
  was a normaliser that takes either — and a test named after the inconsistency so nobody
  "cleans it up" later.
- **GraphQL says 200 when it fails.** Errors arrive in an `errors[]` array alongside
  `data`. Handling only HTTP status would have turned a scope problem into "no
  findings". The adapter checks `errors` and distinguishes "failed" from "partially
  returned".
- **Deciding what *not* to detect.** Deployment status looked like an easy seventh
  signal, but `ExternalDeployment`'s field names are not in the published reference.
  Rather than guess and ship something that reports nothing (or lies), the shipped-work
  signal rests on `ExternalPullRequest.status`, a verified enum. The gap is documented in
  `docs/architecture.md`.
- **An app that deploys in December and not in January.** `app.rovo` metadata becomes
  mandatory for `rovo:mcp` apps on 5 January 2027 — the first day of judging. It is in
  the manifest, with a linter rule and a selftest that fail when it is removed.

## Accomplishments we are proud of

- **104 tests, zero dependencies, zero network.** `npm test` works on a clean checkout.
- **A manifest linter with negative tests.** `tools/lint_manifest.py` checks the rules
  that actually break deployments (action→function wiring, export names, `app.rovo`
  limits, graph scope shape, `SKILL.md` frontmatter). `tools/selftest.py` proves it
  rejects seven deliberately broken manifests.
- **Honest degradation.** Missing scope, moved field, unreadable blocker, broken rule —
  each has a defined, visible outcome, and none of them is "looks clean".

## What we learned

A summariser and an auditor fail differently. A summariser fails by being vague, which is
annoying. An auditor fails by being confidently wrong, which is worse than useless — the
"evidence" field is not decoration, it is the thing that makes the finding checkable. The
discipline that followed: no finding without two citations, no rule without a quiet case
in the test suite, and no claim of a clean item when a warning is present.

## What's next

- **Deployment reality.** Add `ExternalDeployment` once its fields are published, so
  "shipped" means deployed, not just merged.
- **Scheduled audits.** A Forge scheduled trigger that audits a team's open work each
  morning and posts one digest, instead of on-demand only.
- **Issue panel.** The same report inside the Jira issue view, so a person sees it where
  they change the status.
- **Rule contributions.** The rule interface is six objects in one file; the intended
  shape is that a team writes its own rule (their process, their contradiction) and the
  engine ranks it with ours.

## Built with

Atlassian Forge (`nodejs24.x`), Rovo agent + skill + MCP modules, Teamwork Graph API
(GraphQL), Jira REST API v3/v2, Atlassian Document Format, Node.js built-in test runner.
No third-party npm dependencies.
