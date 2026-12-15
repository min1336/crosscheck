# Privacy policy — Crosscheck (Forge app)

_Last updated: 15 December 2026_

Crosscheck is a Forge app that runs inside Atlassian's platform. It is a Codegeist 2026
hackathon entry, distributed to judges through an installation link and not sold.

## What the app processes

When an audit runs, the app reads, via Atlassian's own APIs and with the permissions of the
person who invoked it:

- the Jira work item being audited (summary, description, status, assignee, dates),
- its comments and blocking links,
- linked development artefacts (pull request status) and linked goals,
- and, for "audit my open work", the keys of work items assigned to that person.

The app reads this data in memory to produce a report. It does not write it anywhere except
back to the work item, when the person explicitly asks for the findings to be posted as a
comment on that same work item.

## What the app stores

Nothing. Crosscheck has no database, no object store, no key-value store, no external
service and no egress. Forge platform logs record that a function ran; the app does not log
work item content.

## Third parties

None. The app makes no requests outside Atlassian's own APIs. No analytics, no telemetry, no
model provider.

## Data residency and retention

All processing happens in Atlassian's Forge runtime, in the region of the installation. The
only thing the app leaves behind is the comment a user asked it to post, which lives in the
work item like any other comment and is deleted with it.

## Contact

Open an issue at https://github.com/min1336/crosscheck/issues.

## Source

The full source is published at https://github.com/min1336/crosscheck under the MIT licence,
so every claim above can be checked against the code: `src/adapters/` is the only place that
touches the network, and it contains two files.
