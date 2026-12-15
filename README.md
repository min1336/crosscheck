# Crosscheck

**Every claim your team makes, checked against the work itself.**

A Forge app for Jira. It reads what a work item *says* — its description, its comments,
the goal it is linked to — and what the Teamwork Graph *shows* — dependency status,
merged pull requests, the current assignee, the goal's committed date. Where the two
disagree, it says so, with both citations, and offers the smallest fix.

That is the whole idea. It is not a summariser: the judgement is deterministic code, so
the same work item gives the same answer twice, and a judge can read the rules and
predict what the app will say.

```
$ node --test tests/*.test.js
# tests 120
# pass 120
# fail 0
```

It is deployed and installed on a live Jira site, and this was not taken on faith: the
panel below is a screenshot of the real thing, finding a real contradiction in a real work
item, then writing the finding back as a comment that a second audit refuses to repeat.

![Crosscheck issue panel on a live Jira site](docs/live-panel-crop.png)

---

## The problem, precisely

A team does not fail to ship because it lacks information. It fails because its own
record contradicts itself and nobody is reading both halves.

- The ticket says **blocked by** an item that was closed nine days ago. The block is
  imaginary, but nobody re-checks a link they made a month ago.
- The pull request was **merged** on Tuesday. The ticket still says *In Progress*, so
  the release note misses it.
- Someone wrote *"in progress, finishing the retry path"* three weeks ago. Nothing has
  happened since. That is the ticket a plan is counting on.
- A comment names **Sara** as owner. The assignee changed to **Joon** last week. The
  stakeholder is still messaging Sara.
- The goal is committed for **20 December**. The ticket's due date says **2 December**.

Each one is cheap to fix and expensive to miss. Each one is invisible to a single-prompt
assistant, because answering it requires walking the graph and comparing two states —
not generating a paragraph.

## What it finds

Six rules, each a pure function over normalised claims and facts:

| Rule | What it catches | Severity |
| --- | --- | --- |
| `blocked_by_shipped` | every blocking work item has reached a done status | high |
| `shipped_but_open` | a `MERGED` pull request on an item still marked open | high |
| `stale_claim` | a progress claim older than the stale window, with nothing linked since | medium |
| `owner_mismatch` | a comment naming an owner who is not the current assignee | medium |
| `goal_date_drift` | the item's due date and the linked goal's committed date disagree | medium |
| `orphan_blocker` | a blocker that cannot be read at all (deleted, archived, out of scope) | low |

Findings are ranked by severity, then capped at three in the comment. Three findings
change behaviour; twelve get ignored.

## Three surfaces, one engine

| Surface | What it is for |
| --- | --- |
| **Issue panel** (`Crosscheck`) | The audit, inside the issue view next to the status field it is about — no chat box in between. Custom UI, 99 KB. |
| **Rovo agent** (`Crosscheck Auditor`) | Ask in Rovo Studio or Jira: *"What contradicts itself in my open work?"* |
| **Rovo skill** (`crosscheck-auditor`) | The audit procedure, packaged so other Rovo agents can invoke it as a tool |
| **Rovo MCP** (`Crosscheck MCP`) | The same actions as MCP tools, including the one write tool, for Rovo Studio custom agents and third-party clients such as Claude Code |

The MCP module also ships a `SKILL.md` (`skills/crosscheck-auditor/SKILL.md`) that works
as an [Agent Skill](https://agentskills.io/specification) in any MCP client — the app's
judgement, without the app's UI.

## Why it is not a wrapper

`src/core/` has **no imports**. It is normalisation, six rules, a ranking function and
three renderers — about 700 lines with no dependency on Forge, on an LLM, or on the
network. That gives three properties that matter to a reviewer:

1. **It is testable without a tenant.** 120 tests run on `node --test` with no
   `node_modules`, no credentials and no network. Every rule has a firing case and a
   quiet case.
2. **It is reproducible.** A finding's identity is a fingerprint over the rule, the item,
   the claim and the fact. Re-auditing an unchanged item reproduces the same
   fingerprints, which is how the app avoids posting the same comment every morning.
3. **It degrades instead of lying.** A GraphQL field that moved, a scope the admin did
   not grant, a rule that throws on an unexpected shape — each becomes a `warning` or a
   skipped rule, never a silent "no problems found".

The Rovo agent's prompt is explicit about this: report only what the tool returned, and
say the evidence is incomplete when a warning is present.

## Demo

Submitted to Codegeist 2026 on Devpost: https://devpost.com/software/crosscheck-gcnif4

A 90-second demo recorded on the live site — including the write-back and the second audit
that refuses to duplicate it: https://youtu.be/J0lHJqPbWqk (`docs/video/crosscheck-demo.mp4`,
captions in `docs/video/crosscheck-demo.srt`).

## Install

Requires the Forge CLI and a free Atlassian Cloud developer site.

```bash
forge register crosscheck        # registers the source tree, writes app.id
npm install                      # installs @forge/api, the only dependency
forge deploy -e production       # the sharing link serves the production environment
forge install -e production      # choose Jira, then your site; grant the graph scopes
```

Then in the developer console (`developer.atlassian.com/console/myapps`) → Distribution →
**Sharing**, which produces the installation link a judge uses. `forge install` has no
`--distribution` flag; sharing is a console action.

Then open the **Crosscheck** panel from the issue view (앱 작업 보기 → Crosscheck), or open
**Rovo → Agents → Crosscheck Auditor**, or call the MCP tools from a client.

The app is already deployed for judging: the signed installation link is in `INSTALL.md`, and
`RUNBOOK.ko.md` records exactly what was done, in order, including the two places where the
platform disagreed with its own documentation.

### Scopes

Seven Teamwork Graph scopes, one per object type actually queried, plus three Jira scopes
for reading the item and writing the comment. Nothing wider. A missing scope does not
raise an error — the graph simply returns no rows — which is why the app reports the
absence as a warning rather than concluding an item is clean.

## Verify it yourself

```bash
npm test                        # 120 unit tests, no dependencies
python3 tools/lint_manifest.py  # manifest rules that forge lint enforces, offline
python3 tools/selftest.py       # proves the linter rejects 9 broken manifests
```

`tools/lint_manifest.py` exists because `forge lint` needs a logged-in CLI and because
two rules are easy to miss: an app that defines `rovo:mcp` must declare `app.rovo`
metadata, **enforced from 5 January 2027** — inside this hackathon's judging window — and
every GraphQL object type the code names needs its own Teamwork Graph scope, or the query
comes back empty and the rule looks like it found nothing.
An app that deploys in December can fail to deploy in January.

## Repository layout

```
manifest.yml                      modules, scopes, app.rovo metadata
src/core/                         pure: no imports, fully tested
  model.js                        normalise graph payloads into claims and facts
  rules.js                        the six rules
  audit.js                        rank, fingerprint, dedupe, digest
  render.js                       markdown, ADF and plain-text output
src/adapters/                     the only code that touches the network
  twg.js                          Teamwork Graph: pagination, schema tolerance
  jira.js                         Jira REST: read the item, write the comment
src/index.js                      three Forge handlers, built around injected clients
src/queries.js                    the GraphQL documents, with field choices explained
prompts/agent.md                  the Rovo agent's instructions
skills/crosscheck-auditor/        SKILL.md for Rovo and for third-party MCP clients
src/frontend/static/              the issue panel (Custom UI, bundled by esbuild)
src/resolvers/panel.js            the panel's resolver: audit, or post through the same write path
tests/                            120 tests
tools/                            manifest linter and its selftest
docs/architecture.md              why the pieces are shaped this way
SUBMISSION.md                     the Devpost submission text
DEMO_SCRIPT.md                    the 5-minute demo, shot by shot
```

## Limits, stated plainly

- **The graph is Preview.** Field names can move with a month's notice. Where Atlassian's
  documentation itself disagrees (`summary` vs `title` on a work item), the code accepts
  both rather than betting on one.
- **Deployment status is not selected.** `ExternalDeployment`'s field names are not in
  the published reference, so the shipped-work signal rests on
  `ExternalPullRequest.status = MERGED`, an enum we can verify. A deployment-only change
  will not be detected; that gap is named in `docs/architecture.md` rather than papered
  over with a guess.
- **Goal date drift needs a goal date.** If the goal object exposes no target date, the
  rule stays quiet instead of inventing one.
- **It reads comments, it does not read your mind.** Claim detection is four explicit
  regular expressions, listed in `src/core/model.js`. You can read them and know exactly
  what the app will and will not treat as a claim.

## Licence

MIT.
