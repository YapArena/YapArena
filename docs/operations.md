# Operations runbook

This runbook covers the local production-like stack. Adapt commands, credentials, storage, and
approval procedures before using them in a hosted environment.

It covers the current service and local reference deployment. Starting or deploying it does not activate either
planned financial market. Follow the [product PRD](product-prd.md) and the
[pre-funds evidence checklist](product-specification-outlines.md#e-evidence-required-before-accepting-real-funds)
before any real-fund release; the Compose health check and migrations below are only part of that
evidence.

For local live debate and replay, use the optional [media prototype runbook](decisions/0004-live-debate-replay.md).
For event chat, reports, case review, appeals, share assets, and retention, use the
[community operations runbook](community-operations.md).
During an incident, inspect the event's media state and history, pause the clock, and verify Egress
and object storage before resuming or publishing replay. Recording stop failures are retried by the
server worker and surfaced as an incident in media state.
The [playback runbook](media-playback-operations.md), [delivery controls](media-delivery-controls.md)
and [automatic replay guide](replay-automation.md) supersede the prototype's routine manual
packaging/publication requirement when packaging is enabled. The separate encoder publishes only
after verifying the package; recording readiness alone is not adaptive readiness. The
[hosted trial](replay-starter-trial-2026-10-07.md) records the existing encoder and staging rollout.

Run local commands from the repository root, where `compose.yaml` is located. The setup requires
Docker with Compose and an active Docker daemon. Commands containing values such as
`/secure/location/yaparena.dump`, `OWNER`, `REPOSITORY`, `USER`, or `DATABASE_HOST` use placeholders;
replace them with real values before running the command. The [glossary](glossary.md) defines the
container, migration, image, digest, and deployment terms used below.

For A4 Yap Coins, use [financial operations](financial-operations.md) for explicit play-only
activation, reconciliation, durable settlement recovery and future adapter dependencies.
Stopping admission must preserve recovery of existing obligations. The replay encoder remains separate.

## Start and verify

```sh
cp .env.example .env
docker compose up --detach --wait db
docker compose --profile release run --rm --build provision
docker compose --profile release run --rm migrate
docker compose up --detach --build --wait app
docker compose ps
```

- `cp .env.example .env` creates the local configuration file from development defaults. If `.env`
  already exists, inspect it instead of overwriting local ports, passwords, or other changes.
- `docker compose up --detach --wait db` starts PostgreSQL and waits until it is healthy.
- `provision` is the separate administrative operator container that creates/adopts the private
  schemas and identities. `migrate` applies node-pg-migrate changes using only the owner login.
  The app receives only runtime credentials. `--rm` removes these one-off containers, not data.
- `docker compose up --detach --build --wait app` builds and starts the API, then waits for health.
- `docker compose ps` shows service state and health.

Expected state: both `app` and `db` are healthy.

```sh
curl --fail http://localhost:3000/health
curl --fail http://localhost:3000/ready
```

The `--fail` option makes either check return an error for unsuccessful HTTP responses.

- `/health` confirms the HTTP process is alive.
- `/ready` confirms PostgreSQL is reachable.
- `/ready/jobs` answers `200` while the jobs worker's heartbeat is at most 60 seconds old and `503`
  otherwise, with `ageSeconds` (`null` before the first beat). The worker beats every 15 seconds,
  and only while each one-second job keeps finishing ticks, so a job stuck in a tick also turns it
  stale (logged as `background jobs stopped ticking`). Point the jobs uptime alert here; never use it
  as web's health check, which stays `/ready`.

### Monitoring checks

Start the optional local monitoring profile:

```sh
docker compose --profile monitoring up --detach --build --wait
```

A Compose profile is an optional group of services. The `monitoring` profile starts Prometheus and
Grafana in addition to the API and database; it is not required for ordinary application development.

Confirm that Prometheus sees the application target as healthy:

```sh
curl --fail http://localhost:9090/api/v1/targets
```

Grafana is available at <http://localhost:3001>. Its Prometheus data source and
the **YapArena overview** dashboard are provisioned from version-controlled files
under `monitoring/grafana/`.

Review alert state at <http://localhost:9090/alerts>. The local rules detect an
unavailable API, a 5xx rate above 5%, and p95 latency above 500 ms. Connect
Prometheus to an Alertmanager in a deployed environment to route notifications;
the local stack intentionally does not send them.

## Local verification

The superseded [email-first account operating contract](email-first-accounts.md)
records the Privy-era runtime variables, provider-session fences and financial gates
and the explicit guarded staging-reset command. Provision/migrate as a separate owner
process; web and worker processes must keep runtime credentials only. The narrowed
four-account staging reset was executed after backup and rehearsal; retained
accounts and the later manual signup must remain. The guarded reset command must
never run at startup or from a migration. Do not repeat the reset for acceptance.

Current state (2026-10-22): the founder decided on 2026-10-22 to reset, not repair,
the frozen staging accounts. This supersedes the retention rule above. The guarded
command ran on 2026-10-22 at 04:54:25 UTC with `--user-ids=72,73,134,135,136`
(every account; `--all-users` fails its own post-delete check while an unowned
wallet challenge exists). It removed five users, one session and one linked
wallet after an encrypted backup and a passing local restore rehearsal, with both
Render services suspended. Play runs, journals, media and subject IDs remain. The
two linked Privy users were deleted in the Privy dashboard. Staging then had no accounts.
Readiness returned 200 after resume and a fresh email signup succeeded; passkey,
wallet and other journeys were not retested after this reset.

Use Node.js 24 and locked dependencies. Before pushing, run `npm run check:fast` (lint, format,
tracked-file policy, types and unit tests; about 30 seconds) plus the tests for the code you
changed that it skips, then push and watch CI with `gh pr checks <number> --watch`. CI is the full
gate. Use the commands below to debug a CI failure, for migration work, or when a prompt asks
for the full local gate.

The complete source quality gate needs explicit
disposable A4, wallet and revocation PostgreSQL identities; without them those suites skip
and the unchanged 90% coverage thresholds can fail. The supported isolation harness creates
the identities, applies migrations, runs runtime-role journeys, and supplies all six test URLs:

```sh
A4_QUALITY=true npm run verify:database-isolation
# Native alternative: PostgreSQL 17/18 tools on PATH, non-root user:
LC_ALL=C LANG=C DATABASE_TEST_MODE=host A4_QUALITY=true npm run verify:database-isolation
# Include the expanded account/security/coin/media PostgreSQL regression suites:
LC_ALL=C LANG=C DATABASE_TEST_MODE=host ACCOUNT_SECURITY_VERIFY=true A4_QUALITY=true npm run verify:database-isolation
```

`A4_QUALITY=true` runs the full `npm run check` once against the fresh database.
Add `A4_VERIFY=true` to run the focused A4 PostgreSQL suite separately in both fresh and
upgrade scenarios. Native initdb explicitly uses UTF-8; the harness verifies server/client
encoding and C locale when requested. Account-security verification runs its focused
suites on fresh and upgrade paths. The account-security and full-quality modes also
create separate Base Sepolia treasury fixture databases; these never change the
simulation rail used by the general suites. Every run removes its disposable cluster on exit.
No application process should load the combined operator `.env` or receive owner credentials.

To reproduce the CI browser gate, `npm run verify:browser` coordinates the full database-backed
quality gate and account/A4, workspace, shared-data, homepage and preview journeys. Set
`DATABASE_TEST_MODE=host` for its native alternative. See
[browser prerequisites and fixture isolation](browser-release-checks.md).
The native Unicode smoke (`npm run verify:community-native-setup`), full community delivery,
replay pipeline and media packaging checks retain their separate scopes.

GitHub requires `quality / check`, `container`, `integration`, `monitoring` and `deployment`.
All five start in parallel. `integration` is a gate over four parallel jobs: core browser and database isolation; the Compose stack with discovery, backup/restore,
smoke and browser journeys; community delivery with the native C-locale smoke; and media
packaging with the replay pipeline. It passes only when all four pass. When every changed file
is Markdown or under `docs/`, `quality / check` runs only the format check, tracked-file policy
and repository-file tests, and `container` and the four integration jobs are skipped; pushes to
main always run everything. The same checks run for `merge_group` events, using the merge
group's base and head commits. A new push to a pull request cancels its older run.
`deployment` validates production Compose configuration; passing it does not deploy a hosted
service. The active `Protect main` ruleset (rechecked 2026-10-23) requires those five checks and
a merge queue: merge commits, groups of up to five pull requests, a 5-minute wait, a 60-minute
check timeout, and a merge only when every check in the group passes. Branches need not be up
to date with main, because the queue tests each pull request merged onto the latest main.
[Current merge/CI evidence](evidence/ci-integration/2026-10-19.md#completed-integration--2026-10-19)
is separate from hosted acceptance.

### CI caches

CI keeps two caches. Both are speed-ups only: a miss is slower, never less tested.

- **Docker layers.** The `container` job builds the web and encoder images with the GitHub
  Actions cache, scopes `image-web-YYYYMMDD` and `image-encoder-YYYYMMDD` (UTC day). The
  Compose-stack integration job reads the web scope. The main-only `publish` job and releases use
  their own scopes, `publish-web-YYYYMMDD` and `publish-encoder-YYYYMMDD`, which test jobs never
  read or write. A new scope each day reruns the base image's
  `apt-get upgrade` at least daily, so the Trivy scans see current Debian fixes. The first run of
  a day therefore builds cold and takes several minutes longer, and the first publication of a
  day builds without any cache.
- **apt packages.** `.github/actions/apt-packages` saves the `.deb` files for FFmpeg and
  PostgreSQL 17 under a key made of the runner image version and the package list, and
  installs them from that cache when they match. Otherwise it downloads them with retries, and
  moves to archive.ubuntu.com when the Azure mirror is still downloading after 5 minutes.

GitHub scopes caches by branch: a pull request reads its own caches and main's, and caches
written by a pull request never reach main or another pull request. If a failure might come from
a cache, rerun the job first. To discard one, list it with
`gh cache list --repo YapArena/YapArena --key apt-` (apt packages), `--key index-image-` or
`--key index-publish-` (one entry per Docker scope; the `buildkit-blob-` entries are shared layer
data), then remove it with
`gh cache delete <id>`. The next run rebuilds it.

## Account credential and session incidents

Use the [account session revocation procedure](security/account-session-revocation.md) for
owner session sign-out and incident revocation. It defines account-first transaction locks,
audit and generation checks. By founder decision on 2026-10-22, **Sign out** ends only this
device's session, without a generation change; the browser then visits Auth0's logout
endpoint to end its Auth0 session. Sign out all sessions and Sign out other sessions were
removed. The account page's Active sessions list signs out one chosen device. To end every
session for an incident, an operator revokes the account's sessions or suspends the account.
Revocation allows a fresh sign-in; suspension does not. The integrated media revocation
queue disconnects tracked speakers separately and retries provider failures. Cloud token
rejection, legacy-grant drainage and hosted acceptance retain the separate gates documented
in that procedure.

Sign-in uses Auth0 only ([Decision 0009](decisions/0009-auth0.md)): email code and Google.
Signed-in requests never call Auth0, so an Auth0 outage blocks only new sign-ins and
confirmations. `GET /api/auth/provider` reports whether Auth0 is configured and which
methods it offers. Sensitive operations (each withdrawal and each recovery consent)
are confirmed by a fresh sign-in; opening the coin sandbox is automatic
([Decision 0013](decisions/0013-yap-coins-always-on-and-debate-staking.md)). See
[the confirmation contract](security/account-session-revocation.md#confirmation-by-fresh-sign-in).
`yaparena_auth_journey_total` counts `login_started`, `signin_completed`,
`signup_completed`, `link_required`, `link_completed`, `confirmation_started`,
`confirmation_completed`, `provider_error`, `signin_expired` and `signin_<code>` /
`confirmation_<code>` refusals.

Migration `1792426019000_remove-legacy-sign-in` (PR B) drops the wallet, password and
identity-recovery schema. Deploy it only after the release without legacy sign-in runs and
the account reset has finished. It refuses, naming the account IDs, while any account still
has a password, wallet or native passkey; reset those accounts rather than editing the
migration.

Migration `1792426020000_remove-privy-schema` (prompt 12) drops the Privy, passkey and
embedded-wallet schema: `provider_revocation_jobs` with its trigger, the passkey and access
challenge tables, `provider_passkey_*`, `provider_session_exchanges`,
`embedded_wallet_provisioning`, `users.auth_changed_at` and the Privy columns of
`provider_identities`, which then accepts only `auth0`. It deletes remaining Privy identities and
account operations from removed approval flows. Deploy it only after the release without the
Privy code runs. It refuses, naming each account, while any provider freeze/unfreeze job is
unfinished; check first, read-only:

```sql
SELECT state, failure_reason, control_phase, count(*) AS jobs
  FROM yaparena.provider_revocation_jobs
 WHERE state <> 'complete'
 GROUP BY state, failure_reason, control_phase;
```

Prompt 12 deleted the Privy code, the provider freeze/unfreeze jobs and their owner repair
scripts, and the embedded-wallet job; no request or background job calls a sign-in provider.
Their dated records stay in [`docs/evidence`](evidence/) and the
[embedded-wallet history](history/embedded-wallets.md).

Staging migration release uses `scripts/release-account-staging.ts` explicitly:
stop and independently verify all writers, pass the exact-revision release gates,
then run `prepare` for encrypted backup/restore rehearsal before `migrate`.
`ACCOUNT_STAGING_WRITERS_STOPPED` and
`ACCOUNT_STAGING_RELEASE_GATES_PASSED` are operator assertions, not proof. Its
reviewed pending migration list is exact. Preserve earlier release evidence and
verify retained/manual account counts, runtime-role grants and zero live history
afterward. Web runtime configuration uses `AUTH0_ISSUER_BASE_URL`, `AUTH0_CLIENT_ID`,
`AUTH0_CLIENT_SECRET` and the optional `REDIS_SECURITY_URL`, `REDIS_NAMESPACE` and
`REDIS_KEY_SECRET` ([Decision 0009](decisions/0009-auth0.md)); the jobs worker needs none of
them. Owner credentials and private backup material are never runtime variables.

Deploy the auth fixes with a coordinated restart. The additive F03 migration signs out all
legacy sessions and consumes pending challenges. Its schema guards must stay installed
through application rollback; restored session rows must be retired before reopening traffic.

### Suspend or reinstate an account

`scripts/suspend-account.ts` is an owner command. The owner runs it from a built checkout of
the deployed release with the owner environment file, never from CI, an agent or a runtime
service:

```sh
npm run build
node --env-file="$HOME/yaparena-private/production/owner.env" scripts/suspend-account.ts suspend 123 "Reason for the record"
node --env-file="$HOME/yaparena-private/production/owner.env" scripts/suspend-account.ts suspend 123 "Reason for the record" --execute
```

Without `--execute` it previews the change and rolls it back. It refuses any login but the
dedicated `yaparena_owner`, and the reason must be 5–500 characters. A suspension:

- sets `users.account_status` to `suspended`: the database deletes every session, advances the
  account's generation, queues the disconnection of any live speaker grant, and sign-in
  refuses the account;
- runs the incident revocation (`sessions.incident`), which closes the account's open live
  streams (`/api/me/stream`, `/api/matchmaking/stream`) on every web process when the
  transaction commits;
- records `account.suspended` in `identity_audit_events` with the owner role, the previous
  status and the reason.

`reinstate` sets the status back to `active` and records `account.reinstated`; the person then
signs in again. Neither changes Auth0: block the user there too if new sign-in attempts should
not reach the provider. Changing `account_status` with raw SQL also ends sessions, but open
streams then stay up until they disconnect, so use the command.

### Delete an account

There is no in-app deletion. To act on a deletion request, the owner first suspends the account
with the command above, then opens an interactive owner session from the repository checkout
and runs `scripts/delete-account.sql` in it:

```sh
(set -a; source ~/yaparena-private/production/owner.env; psql "$DATABASE_URL" -v id=123)
```

```text
\i scripts/delete-account.sql
```

It stops unless the account is suspended. It prints the account's Auth0 subjects, deletes its
sign-in identities and their email addresses, replaces its public profile (a profile that
appears in a debate cannot be deleted) with a hidden "Deleted account" under a random handle,
records `account.deleted`, and deletes the account row. Sessions, settings, follows,
notifications, consents, measurement events, transcript segments and the other personal rows
go with it. It ends without `COMMIT`: review the output, then type `COMMIT;` or `ROLLBACK;`.
Afterwards, delete the printed subjects' users in the Auth0 dashboard.

What remains is keyed only by the numeric account id: Yap Coins ledger rows (append-only),
debate seats, moderation records, the audit trail (90-day retention) and debate recordings and
replays. Removing a recording or replay is a separate decision for each debate, which also
involves the other speaker.

### Change a topic's category

`scripts/set-topic-category.ts` is an owner command
([Decision 0003](decisions/0003-topics-matching-events.md#topic-and-event-identity)). The owner
runs it like the suspension command, from a built checkout of the deployed release with the
owner environment file:

```sh
npm run build
node --env-file="$HOME/yaparena-private/production/owner.env" scripts/set-topic-category.ts topic-slug politics "Reason for the record"
node --env-file="$HOME/yaparena-private/production/owner.env" scripts/set-topic-category.ts topic-slug politics "Reason for the record" --execute
```

The slug is the one in the topic's address (`/topics/topic-slug`), and the category is one of
`politics`, `society`, `cities`, `technology`, `work`, `climate`, `education`, `economy` or
`other`. Without `--execute` it previews the change and rolls it back. It refuses any login but
the dedicated `yaparena_owner`, and the reason must be 5–500 characters. A change sets the
topic's category and records the previous one, the new one, the reason and the owner role in
`topic_category_changes`; choosing the current category changes nothing. The web process
cannot change a category: the database refuses it.

### Review which side answers yes

Side A answers yes to a topic's question
([Decision 0015](decisions/0015-last-answer-endorsement.md), D4). Topics created before the
forms said so may have labels the other way round. `scripts/topic-answer-sides.ts` is an owner
command, run like the category command:

```sh
npm run build
node --env-file="$HOME/yaparena-private/production/owner.env" scripts/topic-answer-sides.ts list --flagged
node --env-file="$HOME/yaparena-private/production/owner.env" scripts/topic-answer-sides.ts review topic-slug side-a-not-yes "Reason for the record"
node --env-file="$HOME/yaparena-private/production/owner.env" scripts/topic-answer-sides.ts review topic-slug side-a-not-yes "Reason for the record" --execute
```

`list` only reads. It prints every published topic (or, with `--flagged`, those flagged or
already reviewed) with its title, both labels, its published debates, those whose question is
the topic title, the answers in their turn windows, flags such as "side B starts with Yes", and
the latest review. `review` records `side-a-yes` or `side-a-not-yes` with a 5–500 character
reason in `topic_answer_reviews`; without `--execute` it previews and rolls back. The latest
review of a topic wins, and repeating it records nothing. Reviews can't be changed or deleted,
and stored side labels are never swapped. The web process can only read them. Unreviewed topics
follow the rule that side A answers yes.

### Seed the Noir home's synthetic debates (staging only)

`scripts/seed-noir-demo.ts` writes the made-up debates the Noir home shows with generated figures
([Decision 0019](decisions/0019-noir-identity.md#home-live-and-explore)). The owner runs it on
staging from a built checkout, with the staging owner file:

```sh
npm run build
node --env-file="$HOME/yaparena-private/owner.env" scripts/seed-noir-demo.ts
node --env-file="$HOME/yaparena-private/owner.env" scripts/seed-noir-demo.ts --remove
```

It writes 16 debates, their 16 topics and 6 speakers, all marked demo and named `noir-demo-…`,
and no coin, ledger, stake or window row. Running it again refreshes their times, so the debates
starting soon are due within a day again; ids and figures stay the same. `--remove` deletes only
rows with both marks. It stops without changes if a `noir-demo-` name belongs to a real row. It
refuses `NODE_ENV=production`, `PRODUCTION_SERVICE=true`, a URL from the production owner folder
and any login but `yaparena_owner`. No list but the Noir home shows the rows, so with
`NOIR_UI_ENABLED` off no list shows them. Their rooms have no video or turn windows.

## Web push for "Notify me"

Web push sends the "Notify me" reminder to the viewer's phone or computer, not only to their
in-app notifications ([how it works](debate-workspace.md)). It needs the live queue
(`MATCHMAKING_ENABLED=true`) and stays off until `WEB_PUSH_PUBLIC_KEY` is set, so the release can
deploy before the keys exist. On iPhone and iPad (iOS 16.4 or later) only a site added to the
Home Screen gets push; the web app manifest opens it standalone, without Safari's address bar.

Each environment has its own VAPID key pair, made once with the repository's generator (Node.js
24, nothing to install). It prints two lines and stores nothing:

```sh
node scripts/generate-web-push-keys.ts
```

| Variable               | Web service                                           | Jobs worker | Value                                     |
| ---------------------- | ----------------------------------------------------- | ----------- | ----------------------------------------- |
| `WEB_PUSH_PUBLIC_KEY`  | ✓                                                     | ✓           | The generated public key (87 characters)  |
| `WEB_PUSH_PRIVATE_KEY` | Only if it runs the jobs (`RUN_BACKGROUND_JOBS=true`) | ✓           | The generated private key (43 characters) |

The jobs worker also needs `APP_ORIGIN`, which it already has: it signs each message with that
origin as its contact. The worker refuses to start with only one key or with keys from different
pairs; web refuses a private key that doesn't belong to its public key. The encoder needs neither.

Order: apply the release's owner migrations (`1794009019883_add-web-push-subscriptions`), deploy
the release to web and the jobs worker, then add the keys to the jobs worker and to web. The
founder's click-by-click steps are [staging step 9](staging-rollout.md#9-turn-on-web-push-for-notify-me)
and [production 9.6](production-rollout.md#96-web-push-for-notify-me).

Checks and signals:

- The worker logs `background job ran` with `"job":"web-push"` once after it starts, and
  `web push deliveries sent` with counts after each reminder that has subscriptions.
- `web push not delivered` names the push service and its status, never the address. A `403`
  from every service means the browsers subscribed with a different public key than the worker
  signs with: give web and the worker the same pair, and viewers tap Notify me again.
- `SELECT count(*) FROM yaparena.web_push_subscriptions;` counts saved browsers;
  `yaparena.web_push_deliveries` is empty except in the seconds after a reminder.

To turn it off, delete both variables from the jobs worker and `WEB_PUSH_PUBLIC_KEY` from web.
Saved subscriptions stay unused, and queued deliveries expire within ten minutes. Don't replace a
pair that's in use: every saved subscription stops working, and each viewer would have to tap
Notify me again.

## Diagnose an incident

1. Check container state and health: `docker compose ps`.
2. Read recent logs: `docker compose logs --tail=100 app db`.
3. Follow application logs: `docker compose logs --follow app`.
4. Call `/health`; failure suggests a process or network problem.
5. Call `/ready`; `503` suggests a database problem. Call `/ready/jobs`; `503` means the jobs worker
   stopped or a job is stuck.
6. Correlate a request using its `X-Request-Id`:

   ```sh
   docker compose logs app | grep 'REQUEST_ID'
   ```

   Replace `REQUEST_ID` with the identifier from the failed HTTP response or log entry. This filters
   application logs for that one request so its events can be followed together.

Logs redact incoming Authorization/Cookie headers and the entire outgoing Set-Cookie field.
Keep log access restricted. Error fields (`error`, `err`, `permissionError`, `pauseError`,
`stopError`) never contain an error's text: raw messages, stack headers, nested causes and provider
diagnostics can include credentials. Each holds `redacted: true` and only values whose shape no
credential has: `type` (the class), `name` when it is capitalised words such as `NoSuchKey`, `code`
when it is a SQLSTATE (`57014`), a system code (`ECONNREFUSED`) or a constant such as
`ERR_INVALID_ARG_TYPE`, an HTTP `status`, up to ten `frames` (function and repository-relative
`file:line`), and the same for up to three levels of `cause` and the first three aggregated
`errors`. Frames are kept only when the stack still contains the error's message, so a message
rewritten after its stack was read keeps none, and frames outside the repository read `[external]`.
Only an `OperatorError`, whose message is operator guidance written in code, also keeps its
`message`: a failed start logs `database migrations are pending: <names>` or `database runtime
identity violates the server-only boundary` this way. Diagnose using these, fixed event messages,
request IDs, status, timing and safe structured context. Field redaction does not sanitize
arbitrary free-text log messages; do not interpolate credentials or raw errors into messages or
other context fields.

An uncaught exception or unhandled rejection in web, the jobs worker or the encoder is logged
as `process crashed` (level `fatal`, with `origin` and the same safe `error`), then the service stops
within 10 seconds and exits with status 1 for Render to restart it. Node no longer prints the raw
error to stderr. Web and jobs statements are cancelled after 15 seconds (`code` `57014`);
transactions that need longer set their own limit.

### Credential logging follow-up (F01)

Before this fix, successful registration, password login, SIWE login and measurement consent
responses could write bearer cookies into HTTP completion logs. Hosted log permissions and
historical access have not been inspected; this finding does not establish a production compromise.
Local regressions verify the code with real Pino 10.3.1 / pino-http 11.0.0 output, isolated streams
and synthetic accounts. The registration regression failed against the original logging configuration
(with destination injection only) and passed after redaction. Deployed verification is separate.

**Pending operator actions; none performed by this local fix:**

1. Restrict read/export access to affected application logs and connected log drains; review who
   could access them.
2. Establish the historical exposure period from deployed versions and log retention. Inventory
   retained copies, exports, drains and backups; assess access using restricted incident procedures.
   Do not paste bearer values into tickets or diagnostics. Historical-log changes require separate
   authorization.
3. Determine the affected session scope and actual expiry configuration. Obtain separate authorization
   and execute session revocation; consider revoking all outstanding sessions if exposure cannot be
   bounded. Review exposed measurement credentials as well. Record the scope and counts without tokens.
   Deploying this patch alone does not invalidate previously issued credentials.
4. Obtain deployment authorization, release the fix, then verify the deployed application and every
   logging destination/drain with synthetic registration, password/SIWE login, logout and consent
   grant/withdrawal. Check incoming headers, multiple cookies and explicit/automatic errors. Compare
   returned bearer values to captured output in memory, reporting only pass/fail; never print cookies,
   signatures, passwords or provider secrets. Confirm usable client cookies, redacted Set-Cookie,
   correlated request IDs, status, timing, levels and monitoring exclusions.
5. Record the deployed commit/image, UTC verification time, reviewer, exposure assessment and
   revocation decision as sanitized incident evidence. Retain access restrictions until follow-up is complete.

## Apply migrations

The Work Package 6 measurement release adds two additive migrations. Its deploy, smoke,
consent/retention review, and rollback sequence is in
[measurement operations](measurement-operations.md#release-and-rollback-sequence). CI runs an
isolated backup/restore check against disposable local PostgreSQL; repeat a provider restore
verification in staging before treating backups as operational evidence.

Back up the database before a risky schema change. Apply migrations once as a release step, before
sending traffic to code that requires the new schema:

```sh
docker compose --profile release run --rm --build migrate
```

This starts a one-off migration container with the owner identity; it does not give that credential
to the running app. See [database isolation](security/database-isolation.md) for fresh/upgrade
provisioning, grants/RLS maintenance, inventory, hosted checks and recovery. Keep migration/admin
secrets out of web and worker environments, mounts and shared secret groups.

“Pending” means migration files present in the application image that are not yet recorded as applied
in that database. Do not run two release migration jobs concurrently. The advisory lock protects this
project's migration execution, but the release process should still have one clear owner and outcome.

Migrations are transactional by default and protected by an advisory lock. Review both `up` and
`down` code. Prefer a forward-fix in production; rollback can be destructive after new code has
written data in a new format.

## Create a backup

Store real backups in encrypted, access-controlled storage outside the host running PostgreSQL.

```sh
docker compose up --detach --wait db
docker compose exec -T db sh -c \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' \
  > /secure/location/yaparena.dump
```

- The first command starts PostgreSQL and waits until it is healthy.
- The second creates a custom-format database backup at the specified secure location. Replace
  `/secure/location/yaparena.dump` with an existing, writable path on the host computer. The `>` is
  performed by the host shell, so the backup file is written on the host, not inside the container.

Validate that PostgreSQL can read the archive:

```sh
docker compose exec -T db pg_restore --list \
  < /secure/location/yaparena.dump | head
```

Lists the beginning of the archive contents to confirm PostgreSQL can read it.

A backup is not proven until a restore test succeeds.

## Test a restore

Restore into a new database first. Never overwrite the live database as an initial test.

The commands below use `restore_test` as a disposable database name and assume the backup path was
replaced with the same real host path used above. The underscore keeps this name valid as an unquoted
PostgreSQL identifier even when the project slug contains hyphens.

```sh
docker compose exec db sh -c \
  'createdb -U "$POSTGRES_USER" restore_test'

docker compose exec -T db sh -c \
  'pg_restore -U "$POSTGRES_USER" -d restore_test --no-owner --no-privileges' \
  < /secure/location/yaparena.dump

docker compose exec db sh -c \
  'psql -U "$POSTGRES_USER" -d restore_test -c "SELECT count(*) FROM yaparena.messages;"'
```

- `createdb` creates an isolated database for the restore test.
- `pg_restore` loads data without restoring ownership or privileges. This checks data restoration
  only; it does not restore the server-only database boundary. Before any runtime promotion,
  restore reviewed owners/ACLs/policies and repeat the database isolation checks. See the
  [isolation recovery instructions](security/database-isolation.md#future-migrations-and-recovery).
- `psql ... SELECT count(*)` verifies that restored message data is queryable.

After verification, remove only the throwaway database:

```sh
docker compose exec db sh -c \
  'dropdb -U "$POSTGRES_USER" restore_test'
```

Deletes only the temporary restore-test database.

## Stop and clean up

Stop containers and preserve data:

```sh
docker compose down
```

Stops containers while retaining their persistent volumes.

Danger: the following command deletes the local PostgreSQL volume and all of its data:

```sh
docker compose down --volumes
```

Stops containers and permanently deletes their local volumes.

Use it only when intentionally resetting the local database and after confirming that no needed data
exists solely in that volume. A normal `docker compose down` is sufficient when you only want to stop
the project.

## Rollback principles

1. Stop sending traffic to the failing release.
2. Preserve logs, request IDs, image digest, and migration state.
3. Prefer deploying the last known-good immutable image.
4. Verify schema compatibility before rolling application code backward.
5. Restore data only for corruption or loss—not as a routine code rollback.
6. Document the timeline and follow-up actions after recovery.

An image tag can move; record and deploy the immutable image digest for an actual release.

## Release and deploy an image

Create releases from a clean, reviewed `main` commit using a strict semantic version tag:

```sh
git tag -a v1.0.0 -m "Release v1.0.0"
git push origin v1.0.0
```

- The annotated `vMAJOR.MINOR.PATCH` tag identifies the reviewed release and triggers publication.
- Semantic versions communicate compatibility; the resulting digest identifies the exact bytes to
  deploy.

Replace `v1.0.0` with the intended release version. `git tag` creates the tag locally; `git push
origin v1.0.0` sends that specific tag to GitHub, where the release workflow starts. Confirm
`git status` is clean and that the checked-out commit is the reviewed `main` commit before tagging.
The workflow accepts only a `vMAJOR.MINOR.PATCH` tag whose commit is in `main` history. Protect
release tags in GitHub when that setting is available, since anyone allowed to create one can start
a publication run. Make sure the release workflow has reached `main` before tagging.

The `Release container` workflow publishes Linux AMD64 and ARM64 images to GHCR with OCI build
provenance and an SBOM, and signs each digest. Copy the `image@sha256:...` reference from the
workflow summary and [verify its signature](#verify-an-image-signature) before deploying it. Version
and commit tags are convenient discovery pointers, but deployments must use the digest.
After the first release, verify the registry manifest lists both platforms, the provenance and SBOM
are attached to the published image, and the summary digest resolves to that manifest. Confirm the
deployment host has read access to the package if GHCR keeps it private.

Releases and the `CI` workflow's `main`-only `publish` jobs share `reusable-publish.yml`. Each
push to `main` publishes `linux/amd64` web and encoder images tagged `sha-<full commit SHA>`, which
the [Render staging runbook](render-staging.md#deploy-the-ci-published-images) deploys. The shared
workflow pushes by digest without a tag, scans every platform of that pushed digest with the
`container` job's Trivy settings, signs the digest, checks that signature, and tags it only after
all three pass. A failed scan or signature leaves the digest untagged and fails the run; rerunning
the failed job builds, scans and signs a new digest. The workflow never moves an existing tag; if
the first requested tag exists, the run checks that its digest carries this workflow's signature
for the same commit, reports it and publishes nothing.

On the deployment host, provide the immutable image reference and production database URL through
an access-controlled environment file. Apply migrations as a separate release step:

```dotenv
APP_IMAGE=ghcr.io/OWNER/REPOSITORY@sha256:IMMUTABLE_DIGEST
DATABASE_URL=postgresql://yaparena_runtime:RUNTIME_PASSWORD@DATABASE_HOST:5432/DATABASE
APP_ORIGIN=https://service.example.com
TRUST_PROXY=1
LOG_LEVEL=info
HOST_PORT=3000
METRICS_TOKEN=RANDOM_SCRAPER_TOKEN
```

This block is an example of the file's contents, not a command to paste into the shell. Create the
protected file using the deployment host's secret-management procedure, replace every placeholder,
and restrict who can read it. It is separate from the local `.env` file and must never be committed.

- `APP_IMAGE` pins the exact reviewed artifact so a moving tag cannot change the deployment.
- `DATABASE_URL` grants runtime database access and must be secret-managed and rotated.
- `APP_ORIGIN` is the exact public HTTPS origin used to validate browser mutations.
- `TRUST_PROXY` is the number of trusted proxy hops; set it to the real topology, not an arbitrary
  large value. Too few hops make every rate limit key on a proxy's address, so all visitors share
  a few budgets. On Render, set it to the number of addresses in `X-Forwarded-For` as the app
  receives it; the most common count in recent request logs is that number (staging: 3, for
  Cloudflare, Render's router and a local proxy). Check it after a plan or domain change:

  ```sh
  render logs -r <WEB_SERVICE_ID> --limit 100 -o json --confirm \
    | jq -r '.message | fromjson? | .req.headers["x-forwarded-for"] // empty | split(", ") | length' \
    | sort | uniq -c
  ```

- `LOG_LEVEL` controls operational detail, while `HOST_PORT` selects the loopback port used by the
  host reverse proxy.
- `METRICS_TOKEN` is the bearer token the metrics collector sends to `/metrics`; without it the
  production endpoint returns 404.

```sh
docker compose --env-file /secure/yaparena.env \
  --env-file /secure/yaparena-migration.env \
  --file compose.production.yaml --profile release run --rm migrate
```

The separate protected `/secure/yaparena-migration.env` supplies `DATABASE_MIGRATION_URL` with the
owner identity to the one-off service. Do not mount either operator file in app/worker containers;
the Compose environment mapping passes only the runtime URL to `app`. Do not print full Compose
configuration containing secrets; use `config --quiet` for validation.

The `release` profile enables only the one-off `migrate` service. A zero exit status means the schema
update completed; any nonzero status must stop the deployment until the failure is understood.

Only after migrations succeed, update the application:

```sh
docker compose --env-file /secure/yaparena.env \
  --file compose.production.yaml up --detach --wait app
```

This replaces or recreates the application container from the exact `APP_IMAGE` digest and waits for
its readiness check. It does not publish an image; publication happened in GitHub Actions when the
version tag was pushed.

The production port binds to loopback and should sit behind a TLS-terminating reverse proxy. Do not
store `DATABASE_URL`, registry tokens, or other production secrets in the repository.

This Compose flow is a single-host reference, not universal CD. A hosted product should translate the
same contract—digest, migration, health gate, and rollback digest—into its platform's deployment
mechanism and protect production with environment approvals or an equivalent control.

### Verify an image signature

Each digest is signed with a keyless [Sigstore](https://www.sigstore.dev/) attestation of SLSA build
provenance, made by [`actions/attest`](https://github.com/actions/attest). No signing key exists:
GitHub Actions proves the publishing workflow's identity with a short-lived certificate, and the
attestation is stored with the repository's
[attestations](https://github.com/YapArena/YapArena/attestations). Before deploying a digest, check
that `reusable-publish.yml` signed it for the commit you chose. The GitHub CLI needs only to be
signed in:

```sh
gh attestation verify oci://ghcr.io/yaparena/yaparena@sha256:DIGEST \
  --repo YapArena/YapArena \
  --signer-workflow YapArena/YapArena/.github/workflows/reusable-publish.yml \
  --source-ref refs/heads/main --source-digest COMMIT_SHA \
  --deny-self-hosted-runners
```

Replace the image with the `image@sha256:...` line from the run summary
(`ghcr.io/yaparena/yaparena-encoder@sha256:...` for the encoder) and `COMMIT_SHA` with that run's
full commit. For a release image, use `--source-ref refs/tags/vX.Y.Z` and the tagged commit.
Success prints `Verification succeeded`. The options require, in order: an attestation from this
repository, signed by the publishing workflow rather than any other workflow in it, built from
`main` (or the release tag) at that exact commit, on a GitHub-hosted runner.

- `No attestations found`, or an HTTP 404 from `api.github.com`: this repository never signed the
  digest. Images published before signing was added (audit YA-16) have no signature; choose a later
  run. Otherwise do not deploy the digest.
- A policy mismatch, such as a different source ref or commit: the digest was signed for another
  build. Recheck the digest and commit you copied; do not deploy a digest that still fails.
- `remote registry authorization failed`: `gh` reads the digest's manifest from GHCR, and the
  package is private. Make it public as
  [the staging guide recommends](render-staging.md#registry-access), or sign Docker in to `ghcr.io`
  with a token that has `read:packages`, such as the one in Render's registry credential:
  `docker login ghcr.io --username GITHUB_USERNAME`.

The publish job runs the same check before it tags a digest, so a tagged digest was already
verified once. The check before a deploy protects against a digest copied from the wrong run and
against a tag moved by someone with write access to the package.

## Auth regression gate

Wallet credential changes, wallet sign-in and the F02 operation routes were removed with
[Decision 0009](decisions/0009-auth0.md); their migrations stay applied, and the
[wallet authorization design](security/wallet-authorization.md) is historical. Sign-in and
sensitive-operation confirmation follow the
[session revocation procedure](security/account-session-revocation.md). Never capture
cookies, authorization codes, ID tokens or confirmations in incident artifacts.

Run the regression gate against a **disposable local** database provisioned as owner/runtime:

```sh
A4_TEST_DATABASE_URL="$AUTH_TEST_RUNTIME_URL" \
A4_TEST_OWNER_URL="$AUTH_TEST_OWNER_URL" \
WALLET_TEST_DATABASE_URL="$AUTH_TEST_RUNTIME_URL" \
WALLET_TEST_OWNER_DATABASE_URL="$AUTH_TEST_OWNER_URL" \
REVOCATION_TEST_DATABASE_URL="$AUTH_TEST_OWNER_URL" \
REVOCATION_TEST_RUNTIME_URL="$AUTH_TEST_RUNTIME_URL" npm run check
```

Use a database named `revocation_test_ci` (the Auth0 sign-in and confirmation suites accept
no other name outside the isolation harness) and loopback URLs. Keep operator
connection values in the local shell/secret store. PostgreSQL tests create unique synthetic
accounts; do not point them at shared development, staging or production data. Without the
explicit URLs those integration suites are skipped; that is not race-safety evidence. CI's
quality job provisions a disposable PostgreSQL service and includes both suites under coverage.
Wallet sign-in, retained wallets and their browser trial were removed with
[Decision 0009](decisions/0009-auth0.md); `node scripts/verify-email-auth-browser.ts` (with a
disposable `A4_TEST_DATABASE_URL`) drives Auth0 sign-in, the new-account handle pop-up, Google
linking and sign-out in Chrome against a local OIDC issuer instead. Browser verifiers that sign
in through the test identity entry give their accounts a profile first
(`createProfileForTest` in `scripts/browser-sign-in.ts`), because every page asks a profile-less
account to choose its handle.

The [operational TypeScript guide](operational-typescript.md) lists the maintained database,
release and security sources, direct Node 24 commands and explicit quality-gate coverage.
