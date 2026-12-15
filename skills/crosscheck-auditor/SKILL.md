---
name: crosscheck-auditor
description: Audit a Jira work item for contradictions between what it claims and what the Teamwork Graph shows — stale blockers, merged-but-open work, stale progress claims, owner drift and goal date drift — then record the findings on the item.
allowed-tools: audit-work-item audit-my-work post-finding-comment
license: MIT
---

# Crosscheck auditor

Use this skill when someone asks why work is stuck, whether an item's state can be
trusted, what to clean up before a standup or handoff, or "what is wrong with my
open work". The skill answers with citations from the graph, not with a summary.

## The three tools

| Tool | Use it when | Returns |
| --- | --- | --- |
| `audit-work-item` | the user names a key (`PROJ-123`) or is looking at one item | ranked findings with claim, contradicting fact, fix |
| `audit-my-work` | the user asks about their own open work | a digest across assigned items, with counts |
| `post-finding-comment` | the user asks to record the findings on the item | confirmation, plus the comment id |

Both audit tools are read-only. Only `post-finding-comment` writes, and only when
asked.

## Procedure

1. Resolve the target. If the user gives a key, use it. If they say "my work", call
   `audit-my-work` once and then `audit-work-item` for the one or two items that
   actually have high-severity findings — do not audit twenty items to fill a table.
2. Read the findings in severity order: `high` (blocked_by_shipped, shipped_but_open),
   `medium` (stale_claim, owner_mismatch, goal_date_drift), `low` (orphan_blocker).
3. Quote the pair. Each finding already has a claim and a fact; present them as a pair,
   because the contradiction is the product.
4. Offer the fix, not a lecture. One sentence, imperative.
5. If the user wants it recorded, call `post-finding-comment`. Do not call it twice;
   the tool skips findings that are already on the item and reports
   `posted: false, reason: every current finding is already on the item`.

## Interpreting results

- `verdict: "consistent"` with `total: 0` means the item and the graph agree. Say so.
  Absence of findings is not absence of checking — `ruleCount` says how many rules ran.
- `warnings: []` empty is normal. A non-empty `warnings` array means part of the graph
  could not be read (usually a scope the site admin has not granted). Say the evidence
  is partial; never claim an item is clean when a warning is present.
- `alreadyReported: true` means a comment with that finding's marker is already on the
  item. It is not a new finding — do not re-raise it as new.

## Failure handling

- `ok: false` with `error` — report the error text and stop. Do not retry a write.
- No key provided — ask for one key in the form `PROJ-123`. Do not guess.
- A scope error from Jira — the site admin must grant the Teamwork Graph read scopes;
  the audit cannot see relationships without them.
