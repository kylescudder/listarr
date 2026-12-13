# Production application end-to-end tests

Run with Bun 1.4.4, after `bun install --frozen-lockfile`:

```sh
bunx --no-install playwright install chromium
E2E_EVIDENCE=1 bun run test:e2e
```

The existing harness builds the real TanStack Start application and serves its
production output through `server/production.ts`. Playwright drives the real UI
and calls its HTTP API. No application routes, React components, authorization
functions or storage implementation are mocked. The server process substitutes
only outbound TMDB, Radarr and Brevo fetches. Unexpected outbound hosts throw, and all
service credentials and origins are replaced in the child
environment. The harness needs local Postgres tools (Homebrew Postgres on macOS). It runs authentication integration tests before Playwright. No real Radarr writes, deployment, live service restart or UDMS
integration is involved. A free loopback port isolates concurrent worktrees.

Browser contexts start empty for each test. Browsing journeys obtain a real seeded allowlisted session through the password API; access tests start signed out. Session expiry and removed-allowlist cases verify denial before page HTML or browse data is returned. A denied user can no longer sign in, so the
removed-allowlist cases use a named fixture: `e2e/removed-session.ts` signs that
user in through the real Better Auth password endpoint while their address is
still allowed, and the server under test then starts with the address removed.
`sessionIssuedBeforeRemoval()` in `e2e/auth.ts` returns that genuine cookie; no
session rows are rewritten. The access test first confirms the session is still
live, so its 403 comes from the per-request allowlist check. The two damaged-draft tests deliberately
write corrupt browser storage as their input; persistence tests otherwise pick
through the actual UI. Fixture films have no posters, exercising the app's real
placeholder rendering without live image traffic. TMDB pages contain distinct
films; discovery fixtures match all three upstream filter values. Text-search
fixtures reject leaked discovery parameters. People fixtures include cast, crew,
a repeated credit and an adult result to check merge, deduplication and exclusion.

Radarr fixtures include a monitored film with no file, mixed into discovery,
search, subsequent pages, credits and collection results. A collection containing
only that film verifies the filtered empty state. `integration/auth.test.ts` also checks
fresh library membership, downloaded/unmonitored films, optional configuration,
URL bases and rejected/unreachable/malformed Radarr responses at the API boundary.

The fixture Radarr answers only the routes Listarr uses (`GET movie`,
`GET importlist`, `GET importlist/schema`, `POST importlist`), requires the API
key on every request and returns 404 for anything else, so a wrong path or a
missing key fails loudly. It rejects the first import for each "Flaky" film or
director ID and accepts the next. Desktop and mobile use different IDs, so the
shared fixture state never decides which message a test sees.

Person browsing also checks Radarr TMDb Person import lists by `personId`,
including a custom-named `RPatz` list for Robert Pattinson. Desktop and mobile
checks cover popular results, search, pagination, reload, failed checks and retry.
The authenticated journey uses a different person ID per project and verifies
that adding a person hides their card immediately and after search/reload.

## Coverage

| Journey                              | Automated checks                                                                                                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Desktop and mobile browsing          | Initial results, search, empty results, previous/next bounds, distinct page content, responsive overflow check                                                                                         |
| People / collections / discovery     | Expand people and collection results, cast + crew, duplicate/adult exclusion, genre + year + sort propagated to upstream, discovery filters ignored for text searches                                  |
| Picking and limits                   | Add/remove from posters and the list drawer, 100 real UI picks, reject 101st across pages, remove then replace, reload all 100, create a Radarr list with the exact IDs                                |
| Drafts and validation                | Name and picks survive reload, removal survives reload, malformed JSON and invalid IDs recover, empty selection or blank name disables create                                                          |
| Public snapshot URL                  | Authenticated browse/pick/create, signed-out page redirects and API denial, sorted public feed, deduplicated IDs, list URL's films unchanged after draft edits, malformed and oversized feeds rejected |
| Allowed direct creation (HTTP)       | Real Better Auth password sign-in, signed cookie and verified email allowlist; safe Radarr payload checked by upstream fixture; resulting URL is anonymously readable                                  |
| Denied direct creation (HTTP)        | Missing/invalid/tampered session cookies, denied user and wrong request origin; invalid name/IDs/size                                                                                                  |
| Duplicate creation / recovery (HTTP) | Same selection, reordered/duplicate IDs and renamed draft return existing list; simultaneous identical requests create once; failed Radarr POST followed by successful retry of same selection         |
| Upstream failure / recovery          | Empty search, TMDB 503 and 429, successful subsequent search; real Try again button recovers transient 503 without losing picks; Radarr rejection gives 502 and queue remains usable                   |
| Radarr creation in the browser       | Exact created and already-in-Radarr messages; first Radarr attempt rejected with picks, name and reload kept, then retry creates; feed URL readable                                                    |
| Adding a person in the browser       | Exact added message; rejected first attempt keeps the dialog open, retry adds, person hidden after search and reload                                                                                   |
| Sign-out and empty allowlist         | Replaying the cookie after sign-out gets 401; an empty allowlist denies browsing, profile and Radarr writes and sends no email (integration)                                                           |
| Password and saved sessions          | Wrong password shows an error with no session cookie and API 401, then the right password works; the session cookie is persistent (~7 days, HttpOnly) and survives a new browser context               |
| Keyboard (desktop)                   | Enter searches; Space and Enter toggle a film with focus kept; list and person dialogs open with focus inside, Space toggles a credit, Escape closes and returns focus                                 |
| Sign-out clears the draft            | Signing out from Profile, the account menu or "sign in again" removes the browser draft; the next sign-in starts with an empty list                                                                    |
| Unknown URLs                         | A signed-in member gets a 404 status and page, and its link returns to the directory; signed-out visitors are sent to sign-in                                                                          |

API-only cases (`lists.spec.ts`) and keyboard journeys (`keyboard.spec.ts`) run once in the desktop project: repeating them under a mobile
viewport adds no coverage. UI cases run in both Chromium projects. Tests have no
retries; failures remain failures. CI forbids focused tests, and ESLint rejects
`.only`, `.skip`, `.todo` and `.fixme` in test folders. After a full (unfiltered)
run, `e2e/verify-results.ts` fails the run if any test failed, was skipped or
flaky, or if fewer than `MINIMUM_TESTS` passed. Raise that floor when adding
journeys. `scripts/verify-bun-results.ts` applies the same rule to Bun's JUnit
reports: the integration run inside `bun run test:e2e` and the CI unit run fail
on any failed or skipped test, or fewer tests than their floors (unit 15,
integration 18).

## Pull request check

Every pull request runs the full desktop and mobile suite in the dedicated
`E2E tests` job in `.github/workflows/ci.yml`, independently of the other CI checks.
The job installs Chromium and its system dependencies, then runs
`E2E_EVIDENCE=1 bun run test:e2e`. A failing test fails the check. The release
workflow also calls this CI workflow, so publishing waits for both jobs.

## Evidence and provenance

`artifacts/full-e2e/` (ignored) contains `run.log` in CI, `provenance.json`,
`results.json`, generated `evidence.md`, and a per-test PNG publishing inventory.
`playwright-report/` contains the HTML report; `test-results/` contains screenshots,
recordings and failure traces. CI always uploads all three directories as
`playwright-evidence` for seven days, even on failure. `E2E_EVIDENCE=1` retains
successful videos too; screenshots always remain. The harness records source SHA,
dirty state, time, Bun version, boundary scope and actual allocated origin without
logging secrets. Do not publish token headers or raw auth storage.

Attach inspected PNGs and relevant recordings to the Listarr PR using `gh`'s
`--attach`; relative image references in generated `evidence.md` are rewritten to
GitHub URLs. The HTML report and CI artifact are complementary to viewable PR
attachments. Generated inventory is not a claim of visual inspection.

## Deliberate gaps

- Live Brevo delivery, physical passkey enrollment/sign-in and production deployment are not exercised. Browser tests use real password sign-in; integration tests cover real email-code, magic-link, reset, allowlist revocation, expired/unverified sessions and private photos against Postgres.
- Live TMDB data/posters, real Radarr compatibility, sync/download behavior,
  deployment networking and reverse-proxy authentication are not exercised.
- Mobile is a Chromium viewport, not physical-device or iOS Safari coverage.
- Network timeouts, malformed upstream JSON, missing Radarr schema/configuration,
  browser storage quota denial and
  cross-tab draft behavior are not currently covered by this suite.
- The harness provisions and migrates an ephemeral PostgreSQL database; it never uses production data.
