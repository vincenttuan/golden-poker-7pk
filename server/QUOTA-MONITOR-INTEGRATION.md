# 7PK aggregate quota reporting candidate

Based on production `6094cd0`, isolated branch `feature/quota-monitor`. Published as Apps Script version 8 on the existing deployment, 2026-12-18 18:29 Asia/Taipei.
Contract: `arcade-lobby/shared/QUOTA-MONITOR-CONTRACT.md`.

- Every nonempty `doPost` execution reports its actual timestamped URL Fetch attempts once. Verified Google provider subjects retain the personal advisory; failed verification or missing/invalid provider subject is reported as `googleSubject:null` for the fixed game aggregate only.
- Zero-attempt requests (local rejection, maintenance, cached daily cooldown) do not call the Library. Failed reports are not retried and never change the original game result.
- `quotaExhausted` is a per-execution boolean set only inside the URL Fetch wrapper after recognizing a real Google daily-quota exception. Projection failures caught above the wrapper are still observed. Cached cooldowns, 429, short-time throttling and upper-layer lookalike messages cannot renew this observation.
- Anonymous reports always expose only `{schemaVersion:1,status:'unavailable'}` to players. Verified reports retain the existing explicit personal-field whitelist. Aggregate totals never enter the public account, leaderboard, TV relay, or player response.
- No new URL Fetch, OAuth scope, trigger, maintenance, account-schema or Firebase-rule change. Existing cold create/warm action/replay-load budgets remain 9/6/2. New Library aggregate Properties costs are separate from URL Fetch and are controlled by the shared Library contract.
- The quota monitor UI/API belongs only to Mary. All 7PK frontend/TV files are unchanged.

## Release gates

The manifest pins published Library v3 with development mode disabled (source `1c93007`). Wait for the coordinating chat's diagnostic window before running or deploying. Do not execute the previous personal-counter diagnostic again. The server-only `aggregateRecorded` field is removed by the existing player response allowlist.

`verifyQuotaMonitorIntegrationRuntime` defaults to the assigned `quota-monitor-20261218-1822-v3` run ID and rejects an explicit empty ID. It adds exactly 100 isolated diagnostic attempts after the other games' 600 + 300, checks the returned summary's per-game shares and total 1000 without another Properties read, requires actual/reference remaining to remain unknown for the initial collection window, and asserts zero URL Fetch. A failure stops verification; never retry it or test using a real player's account.

The health response adds `quotaMonitorVersion:1` as an integration schema marker, not the Library version or a quota-availability claim.

Local verification: 221 tests passed, including six new aggregate consumer/diagnostic cases. Existing personal-warning and TV regressions remain passing. No production probes, player operations, or cloud diagnostic executions were performed.

## Cloud acceptance

Exactly one diagnostic executed at 18:28 on Library v3: total 1000, shares 600/300/100, actual/reference remaining null, complete window false, zero URL Fetch and no player data modified. Existing endpoint updated to version 8; one static GET returned HTTP 200 with quotaMonitorVersion 1. No other diagnostic or player operation was performed.
