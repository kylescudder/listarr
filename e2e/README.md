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

Browser contexts start empty for each test. Browsing journeys obtain a real seeded allowlisted session through the password API; access tests start signed out. Session expiry and removed-allowlist cases verify denial before page HTML or browse data is returned. The direct-film journey seeds an old browser draft and verifies that it neither
marks films as added nor submits them automatically. Fixture films have no posters, exercising the app's real
placeholder rendering without live image traffic. TMDB pages contain distinct
films; discovery fixtures match all three upstream filter values. Text-search
fixtures reject leaked discovery parameters. People fixtures include cast, crew,
a repeated credit and an adult result to check merge, deduplication and exclusion.

Radarr fixtures include a monitored film with no file, mixed into discovery,
search, subsequent pages, credits and collection results. A collection containing
only that film verifies the filtered empty state. `integration/auth.test.ts` also checks
fresh library membership, downloaded/unmonitored films, optional configuration,
URL bases and rejected/unreachable/malformed Radarr responses at the API boundary.

Person browsing also checks Radarr TMDb Person import lists by `personId`,
including a custom-named `RPatz` list for Robert Pattinson. Desktop and mobile
checks cover popular results, search, pagination, reload, failed checks and retry.
The authenticated journey uses a different person ID per project and verifies
that a single click creates a person list, confirms success and hides their card after search/reload.

## Coverage

| Journey                          | Automated checks                                                                                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Desktop and mobile browsing      | Initial results, search, empty results, previous/next bounds, distinct page content, responsive overflow check                                                                             |
| People / collections / discovery | Expand people and collection results, cast + crew, duplicate/adult exclusion, genre + year + sort propagated to upstream, discovery filters ignored for text searches                      |
| Immediate film addition          | One poster click sends `/api/movies`, with no custom-list POST; pending controls stay disabled without a success check; only confirmed success shows a check; reload hides the added movie |
| Film add failure and recovery    | Rejected Radarr write displays error and restores the button; retry succeeds; legacy browser drafts never imply library membership                                                         |
| Native person lists              | One click from card creates a list using the known department, with no modal; confirmed success, disabled added button, fresh search/reload hides existing people                          |
| Existing public snapshot APIs    | Sorted/deduplicated public feed, malformed/oversized feeds rejected; existing list API creation, concurrent/reordered deduplication and failure recovery retained                          |
| Protected direct writes          | Missing/invalid sessions, denied user, wrong request origin and invalid TMDB IDs rejected; movie metadata, destination and search options owned by server; malformed lookup rejected       |
| Concurrent movie additions       | Two simultaneous requests produce one added movie; repeated requests return the same existing Radarr ID                                                                                    |
| Upstream failure / recovery      | Empty search, TMDB 503 and 429; real Try again button recovers a transient error                                                                                                           |

Legacy list API-only cases run once in the desktop project. Direct-movie API assertions currently run in both projects with independent IDs. UI cases run in both Chromium projects. Tests have no
retries; failures remain failures. CI forbids focused tests.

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
  an empty operator allowlist and multi-instance external-write races are not currently covered by this suite.
- The harness provisions and migrates an ephemeral PostgreSQL database; it never uses production data.
