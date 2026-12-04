<img src="assets/icon.svg" width="64" height="64" alt="">

# Listarr

A people-first film directory powered by TMDB. Find actors and directors, follow them in Radarr with a TMDb Person import list, or collect individual films into a custom import list. Studios, film titles and collections are also searchable. No public hostname has been deployed yet.

## Development

Use Bun 1.4.4 throughout local development, CI and Docker:

```sh
bun install --frozen-lockfile
cp .env.example .env
# Configure DATABASE_URL, Better Auth, Brevo and the email allowlist.
bun run db:migrate
bun run dev
```

Open http://127.0.0.1:3211. Set `TMDB_READ_TOKEN` to the API Read Access Token from your TMDB account. This stays on the server. The directory and list URL export require an allowlisted sign-in. Signed-out page requests redirect to `/auth/sign-in`; browsing APIs return 401 (or 403 for an ineligible session). Configure the runtime authentication settings below before starting the server.

## Checks

See [CONTRIBUTING.md](CONTRIBUTING.md).

```sh
bun run typecheck
bun run lint
bun run format:check
bun run test
bun run build
bunx --no-install playwright install chromium
bun run test:e2e
```

The end-to-end harness creates a disposable local Postgres database, applies Drizzle migrations, seeds random verified password users and builds the production app. It runs real Better Auth integration tests, then desktop/mobile browser journeys. Only outbound TMDB, Radarr and Brevo requests are substituted. No real Radarr or email service is contacted. Homebrew Postgres (`initdb`, `pg_ctl`) is required locally; CI uses the installed Postgres tools. See [the evidence guide](e2e/README.md).

## Database

Authentication and profile photos use PostgreSQL with Drizzle. Use a dedicated Listarr database on the existing PostgreSQL service. Generate schema changes with `bun run db:generate`, then apply committed migrations using the database owner role with `bun run db:migrate` before deploying. Use a runtime role with CRUD access to the application tables and no DDL permissions. Migrations are additive; no legacy identity data needs linking in this unlaunched app.

Film drafts remain in browser local storage. Exported film URLs remain immutable public snapshots; Radarr stores its own import lists. Drafts do not sync between devices, and signing out clears the draft from that browser.

## Deployment

Deploy this service alongside Radarr, following Sortarr's container pattern. Checks on `main` publish `ghcr.io/kylescudder/listarr:main` and a `sha-<full commit>` tag after passing. Release calls the same CI workflow used for pull requests, including a production image build and health/revision smoke test, then builds AMD64 and ARM64 images on native runners and publishes their shared manifest. Forge pulls the checked image; GitHub never reaches the host. CodeQL scans Actions and TypeScript on pushes, pull requests and a daily schedule.

Authentication has no build-time secrets or public provider key. Build the image, apply migrations with the owner database URL, then start it with runtime settings:

```sh
docker build -t listarr .
docker run --rm --env-file .env listarr bun server/migrate.ts
docker run --rm --env-file .env -e HOST=0.0.0.0 -p 3211:3211 listarr
```

The migration command must receive the owner role URL; the running app should receive its restricted runtime role URL. Production requires HTTPS and `BETTER_AUTH_URL` equal to `APP_ORIGIN`. The Brevo sender domain must already be authenticated. No host, DNS or mail-provider changes are made by this code change.

Set `APP_ORIGIN` to the public HTTPS origin. Route that hostname to port 3211. Set `FEED_ORIGIN` if Radarr needs an internal URL, for example `http://listarr:3211`. Radarr must be able to reach `/api/feed` without an interactive login; leave this route outside any reverse-proxy login gate. The feed contains only the film IDs already in its URL and is intentionally public. Search and all browsing APIs require a verified, currently allowlisted session. `/api/health`, `/api/feed` and the sign-in/recovery endpoints remain available without a session for machine access and authentication.

No host, DNS, existing Compose stack or real Radarr is changed by installing this repository. Add the service to your stack and configure secrets before deploying. Pin a SHA image tag to roll back. `/api/health` reports the image revision.

## Adding people

Choose **Add person to Radarr** on a person’s card or profile. Select acting, directing, producing, sound or writing credits, then add the person. The default follows their known department (acting for other departments). Radarr stores a native **TMDb Person** import list and refreshes their filmography, including new films, on future syncs. No individual film selection is needed. Automatic search is off; the configured root folder and quality profile apply. Repeating the same person and credit selection returns the existing list.

Direct addition uses the same sign-in and operator allowlist as film lists. Without direct creation configured, the dialog provides the TMDb person ID and instructions for adding it in Radarr’s Settings → Import Lists → + → TMDb Person.

## Building a programme

Start with people, or switch to films, studios or collections, then choose **View films**. People include both cast and crew credits with duplicates removed; use Acting or Directing to narrow their filmography. Studio results show the company’s films with pagination. Leave the search box empty to discover by genre, release year and sort order. These discovery filters do not apply to text searches.

Pagination follows TMDB’s original pages, so a page can be shorter or empty after filtering; use Next to continue. Existing saved drafts and exported list snapshots are preserved.

Pick up to 100 films across result pages and give the programme a name.

- **Copy Radarr list URL** exports a snapshot. In Radarr, choose Settings → Import Lists → Custom Lists and paste the URL.
- **Create list in Radarr** registers that same snapshot using the configured root folder and quality profile. Films are enabled for automatic addition on Radarr's next sync, monitored as movies only, with **Search on Add off**. This does not trigger an immediate sync, search or download. Existing Radarr monitoring and RSS behaviour still applies.
- Retrying the same film selection returns the existing list rather than creating another. Renaming the draft does not rename an existing Radarr list. Editing the selection produces a new snapshot; existing lists keep their original films.

## Sign-in

Better Auth owns PostgreSQL-backed sessions. `/auth/sign-in` defaults to password and offers email code, magic link and passkey sign-in. Open sign-up is disabled; allowlisted addresses create their account by email code or magic link, then can set a password from Profile. `/profile` manages names, an app-owned photo, password and passkeys, and sign-out. Codes expire after ten minutes and five attempts; links are single-use. Email is delivered through Brevo with persistent recipient and application budgets.

All application pages, browsing APIs, Radarr creation and profile management require sign-in. Only the authentication pages are visible when signed out. Health and immutable Radarr feeds remain sessionless machine endpoints. Every protected server request checks the session, verified email and current `AUTH_ALLOWED_EMAILS`. Removing an address revokes access on its next request. An empty allowlist denies everyone. Sessions last seven days, refresh daily, and require a fresh sign-in for sensitive passkey operations. Unlisted email requests receive the same generic response as eligible requests without sending mail. Old `/sign-in` links redirect to `/auth/sign-in`.

## Runtime configuration

| Variable                    | Required                 | Purpose                                                                   |
| --------------------------- | ------------------------ | ------------------------------------------------------------------------- |
| `TMDB_READ_TOKEN`           | for search               | TMDB API Read Access Token                                                |
| `APP_ORIGIN`                | for direct creation      | Exact browser origin; local default in example is `http://127.0.0.1:3211` |
| `DATABASE_URL`              | yes                      | PostgreSQL connection string; runtime only                                |
| `BETTER_AUTH_URL`           | yes                      | Must equal APP_ORIGIN; HTTPS in production                                |
| `BETTER_AUTH_SECRET`        | yes                      | Stable random secret, at least 32 characters                              |
| `BREVO_API_KEY`             | yes                      | Runtime transactional email API key                                       |
| `AUTH_EMAIL_FROM`           | yes                      | Email sender on an authenticated app domain                               |
| `AUTH_EMAIL_DAILY_LIMIT`    | no                       | Per-app daily mail budget, defaults to 40                                 |
| `AUTH_ALLOWED_EMAILS`       | yes                      | Comma-separated allowlist, empty denies everyone                          |
| `FEED_ORIGIN`               | no                       | Origin Radarr can reach; defaults to `APP_ORIGIN`                         |
| `RADARR_URL`                | for filtering / creation | Radarr base URL for filtering and creation, including any URL base        |
| `RADARR_API_KEY`            | for filtering / creation | Radarr API key for filtering and creation; server-only                    |
| `RADARR_QUALITY_PROFILE_ID` | for direct creation      | Existing Radarr quality profile ID                                        |
| `RADARR_ROOT_FOLDER`        | for direct creation      | Existing Radarr root folder path                                          |
| `HOST`                      | no                       | Bind address, `127.0.0.1` locally / `0.0.0.0` in Docker                   |
| `PORT`                      | no                       | Defaults to `3211`                                                        |
| `LISTARR_REVISION`          | no                       | Source revision reported by the health endpoint                           |

This product uses the [TMDB API](https://developer.themoviedb.org/) but is not endorsed or certified by TMDB. Custom feed format follows [Radarr's parser](https://github.com/Radarr/Radarr/blob/develop/src/NzbDrone.Core/ImportLists/RadarrList/RadarrListParser.cs). Never commit `.env`.
