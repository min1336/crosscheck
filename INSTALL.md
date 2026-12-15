# Install Crosscheck (judges: start here)

Crosscheck installs the normal Forge way: a signed installation link, no API keys, no
external service, no configuration file.

## 1. Open the installation link

<https://developer.atlassian.com/console/install/25b92c11-2609-446f-88cd-9c6933d6acff?signature=AYABeMrYQzJIH4tz%2F8UnBaMccqkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBd6TX7j%2BfeNuKzSA%2BT4dY4QAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDCK6pC0FDeOegsM0ZQIBEIA7nLK6X%2B8HYv4HTwaG33QAn8rLg0bqGkWUStHagcReDbha1gUYr7gIf8F8wlj2KFS2X14kSpBi0eiIfi8AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHXEubTzoCVjm25sxVbjJ7jAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMEuoTyJ1JqkQoAc1RAgEQgDtXdW3wA1E3TL%2FmvXVhofkH1m%2BnjimvTmqbY1PbKvoqMsAY3%2BeT4cQWVQ0OkfCquwBGRU8g8r%2FDMSEXjgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAeC1xRqLcn88V44JIfUuNq4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzp%2BqUB4QtfZ5n6iLYCARCAO0LCRrY8RZ%2FEBmzz3xe%2FJpoC%2BMf%2FpLbgknCs46dKN4259hH9om00WkBo9wyn04KjNrSir4sNCEKk4Yh8AgAAAAAMAAAQAAAAAAAAAAAAAAAAAG%2FC8WvN4Ov0K2%2Bora5LVsj%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJz8RmBCzAVA0KztdSamdBn%2BTrfUDzrhchuHXNCBJbIu7sOI8wpJnhaDgMVAy6r9kNjBZt27pQdkhNNd6Udm2c%2FkGw%3D&product=jira>

(That URL is signed for this app's production distribution. If it ever stops resolving,
tell us through the Devpost project page and we will regenerate it.)

## 2. Install on a Jira site you administer

Free developer sites work: create one at <https://developer.atlassian.com/cloud>. The
install screen lists the ten permissions the app asks for; approve them. If you decline the
`read:graph:*` scopes the app still installs, but every audit will say the evidence is
incomplete instead of inventing a clean result.

## 3. Open it

- In a work item: **앱 / Apps → Crosscheck** (the panel appears in the issue view), or
- **Rovo → Agents → Crosscheck Auditor**, and ask `Audit <ISSUE-KEY>`.

The audit is read-only until you press **Post findings to this issue**.

## 4. Try it without a tenant

```bash
npm test          # 120 tests, no dependencies, no network
node tools/demo.js
```

## What to look at first

A work item that says "blocked by X" where X is Done, or a comment naming an owner who is
no longer the assignee. Those are the two findings a judge can produce in five minutes.
