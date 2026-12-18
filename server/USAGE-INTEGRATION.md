# 7PK rolling usage advisory candidate

Isolated from production `07ff162` on `feature/usage-advisory`. Backend deployed as Apps Script version 7; frontend release v2.1.4 / TV v1.0.2.
Shared contract: `arcade-lobby/shared/USAGE-CONTRACT.md`; shared browser module is copied unchanged.

## Server

- `beginPlayerUsage` scopes timestamps to one `doPost`. `quotaAwareFetch` records an attempt immediately before the actual fetch, including failures/412/retries. Cooldown skips and local rejects are not counted. Editor checks/health GET do not start a player report.
- Only a fully verified `accounts:lookup` Google provider `rawId` becomes the server-only subject. It is removed from the player projection object. Missing/failed identity is unattributed, not zero.
- After all canonical/projection calls, exactly one `ArcadeUsage.recordUsage` report runs. Responses are serialized after this step, including the authenticated error path. No report retry and no extra URL Fetch. Library absent/failure/malformed response returns typed unavailable usage while preserving the original game result.
- Existing cold initialization 9, warm action 6, replay/load 2 URL Fetch budgets remain unchanged. Library property/lock usage is separate: normal existing identity one read/one write; new-identity pruning may scan/delete extra properties. No new locks around game network calls.
- Platform hard termination may omit a report. Recorded attempts are not a complete Google billing ledger; no historical reconstruction from game revision/rounds.

## Browser and TV

- Existing trusted RTDB request receipt still completes play immediately. Its original HTTP request may finish in the background only until the existing whole-operation deadline (20 seconds from initial click).
- Background completion can deliver advisory metadata, never mutate game state, clear a newer pending request, or send another POST. All outstanding requests abort on service disposal/account change. Errors in advisory callbacks cannot fail a successful game operation.
- Original UI and TV phone controller mount separate compact banners after their main controls (`.control-deck` / `.keys`), below cards and play buttons. Same-account storage is managed by the unchanged shared module. Notices do not disable play, replace game messages, or travel to the TV through the pairing relay.
- Expiry displays awaiting update; only the next normal response confirms clearing. No polling/timed network requests.

## Validation / release boundary

- Synthetic tests cover attempted timestamps, retry attribution, failed lookup, missing subject, projection failure, CAS conflict, daily fuse, Library failure/privacy, late HTTP, deadlines, account/reconnect isolation, no pending/state rollback, nonblocking notices and expired/stale snapshots.
- Local regression result: 215 tests passed; JavaScript syntax and diff whitespace checks passed. Shared notice copy SHA-256: `A7DAD0A1F669E7B75742B3BFF8BD620B6CF36B42A893DB2A26977E4792A5D03D`.
- No real-player actions or quota endpoint probes. The coordinated diagnostic-only Library invocation completed on 2026-12-18 at 17:55:24 Asia/Taipei.
- Candidate manifest pins owner-only `ArcadeUsage` Library version 1 with development mode disabled and unchanged OAuth scopes. Frontend cache keys are prepared for original v2.1.4 / TV v1.0.2.
- `verifyUsageIntegrationRuntime` must run once only after the other two games have recorded 600 + 300 diagnostic attempts for `usage-integration-20261218-1750-v1`. It adds 100 in the separate diagnostic namespace, requires combined lower-bound 1000/warning true, and asserts zero URL Fetch. Failure requires stopping, not retrying.
- Cloud diagnostic passed once: +100 after Mary +600 / 5PK +300, combined lower bound 1000, warning true, asOf 1797587724544. Zero URL Fetch and no player data changes.
- Existing deployment updated to version 7 at 17:56. One anonymous static health GET confirmed HTTP 200 and usageVersion 1. Deployment URL, owner/access, enabled service, Firebase rules and account schema were preserved. No transfers/triggers/scopes enabled and no forced refresh/signout.
- Frontend-only v2.1.5 / TV v1.0.3 moves the same banner containers below the main controls to avoid pushing phone gameplay downward. Syntax/static placement checks passed; backend version 7 unchanged and cloud diagnostic not rerun.
