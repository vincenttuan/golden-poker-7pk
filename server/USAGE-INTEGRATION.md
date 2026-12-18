# 7PK rolling usage advisory candidate

Isolated from production `07ff162` on `feature/usage-advisory`. Not deployed.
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
- Original UI and TV phone controller mount separate compact banners below the account area. Same-account storage is managed by the unchanged shared module. Notices do not disable play, replace game messages, or travel to the TV through the pairing relay.
- Expiry displays awaiting update; only the next normal response confirms clearing. No polling/timed network requests.

## Validation / release boundary

- Synthetic tests cover attempted timestamps, retry attribution, failed lookup, missing subject, projection failure, CAS conflict, daily fuse, Library failure/privacy, late HTTP, deadlines, account/reconnect isolation, no pending/state rollback, nonblocking notices and expired/stale snapshots.
- Local regression result: 213 tests passed; JavaScript syntax and diff whitespace checks passed. Shared notice copy SHA-256: `BB7B70A1440B0CBEA34BEEB902C5C66813112C3A87A5F0CFDAE81CCB45958693`.
- No real-player actions, no quota endpoint probes, no live Library invocation in this branch.
- Pending before deployment: pinned owner-only Library ID/version in the Apps Script manifest, coordinated diagnostic-only zero-UrlFetch runtime check, release version/cache-key update and deployment approval from integration coordination. Do not deploy a draft or enable transfers/triggers/scopes.
