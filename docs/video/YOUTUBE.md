# YouTube upload package — Crosscheck demo

Upload this file, set these fields, then paste the URL into Devpost.

- Video: `docs/video/crosscheck-demo.mp4` (1:30, 1920×1080, H.264 + AAC)
- Captions: `docs/video/crosscheck-demo.srt` (English)
- Thumbnail: `docs/video/youtube-thumbnail.png`

## Title (100 characters max)

Crosscheck — every claim your Jira makes, checked against the work itself

## Visibility

**Public.** Unlisted and private are not accepted by the rules.

## Description

```
Crosscheck is a Forge app for Jira that finds where a team's own record contradicts
itself — and writes the smallest fix onto the ticket.

A ticket says "blocked by PAY-118". PAY-118 shipped nine days ago. A comment names
Sara as the owner; the assignee changed last week. A pull request merged on Tuesday;
the item still says In Progress. Jira holds both halves of that story and never
compares them. Crosscheck does.

What is shown:
0:00  a real work item in Jira, blocked by an item that is Done
0:15  the Crosscheck panel, inside the issue view, on a real finding
0:30  claim, contradicting fact, and the smallest fix — capped at three findings
0:50  the write-back: a comment with a check id, and a second audit that refuses to
      duplicate it
1:10  the engine: 120 tests, no dependencies, no network
1:25  what it does when the graph has nothing to say

One engine, four surfaces: the issue panel, a Rovo agent, a Rovo MCP server, and a
Rovo skill other agents can call. The judgement is deterministic code, not a model,
so the same work item gives the same answer twice.

Source (MIT): https://github.com/min1336/crosscheck
Built for Codegeist 2026. Recorded on a live Jira site; nothing in this video is a
mock-up.
```

## Tags

```
Atlassian Forge, Jira, Teamwork Graph, Rovo, MCP, Model Context Protocol, developer
tools, codegeist, hackathon, jira app, AI agents, audit
```

## After upload

1. Copy the watch URL (`https://www.youtube.com/watch?v=…`).
2. In Devpost → Project details → **Demo video URL**, paste it.
3. Confirm the video opens in a **private window** (proves it is public).
4. Then Save & continue → Additional info → category + bonus prizes → Submit.
