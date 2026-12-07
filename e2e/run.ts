// Self-contained e2e run: `bun run test:e2e [playwright args]`.
//
// 1. Starts a throwaway Postgres cluster (initdb in a temp dir, free port),
//    unless E2E_DATABASE_URL already names a disposable local database.
// 2. Migrates it and seeds throwaway, verified password users: an allowlisted
//    operator, and a denied user holding a session issued before their
//    address was removed from the allowlist (see e2e/removed-session.ts).
//    The random credentials exist only in this process and its children.
// 3. Builds the app, then runs Playwright. playwright.config.ts starts the
//    production server against the throwaway database on a free port.
// 4. Writes evidence and, for a full run, fails if any test failed, was
//    skipped, was flaky or went missing (e2e/verify-results.ts).
// 5. Stops the cluster and deletes its directory, even on failure.
//
// No production data, accounts or secrets are used.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { hashPassword } from 'better-auth/crypto'
import postgres from 'postgres'
import { issueSessionBeforeRemoval } from './removed-session'

// Per-repository settings.
const DATABASE_NAME = 'listarr_e2e'
const MIGRATE = ['bun', 'server/migrate.ts']
const BUILD = ['bun', 'run', 'build']

const run = (command: string[], env: NodeJS.ProcessEnv = process.env) => {
  const result = spawnSync(command[0], command.slice(1), {
    stdio: 'inherit',
    env
  })
  if (result.status !== 0)
    throw new Error(`${command.join(' ')} exited with ${result.status}`)
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number }
      server.close(() => resolve(port))
    })
  })

const cleanup: (() => Promise<void> | void)[] = []
async function teardown() {
  for (const step of cleanup.reverse()) {
    try {
      await step()
    } catch (error) {
      console.error('e2e cleanup:', error)
    }
  }
  cleanup.length = 0
}
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => void teardown().then(() => process.exit(130)))

async function throwawayDatabase() {
  const external = process.env.E2E_DATABASE_URL
  if (external) {
    const url = new URL(external)
    if (!['localhost', '127.0.0.1'].includes(url.hostname))
      throw new Error('E2E_DATABASE_URL must be a local disposable database.')
    if (!url.pathname.slice(1).startsWith(DATABASE_NAME))
      throw new Error('Use a disposable e2e database for this app.')
    return external
  }
  const pgConfig = spawnSync('pg_config', ['--bindir'], { encoding: 'utf8' })
  if (pgConfig.status === 0)
    process.env.PATH = pgConfig.stdout.trim() + delimiter + process.env.PATH
  if (spawnSync('initdb', ['--version']).status !== 0)
    throw new Error(
      'initdb not found. Install Postgres (brew install postgresql@18) or set E2E_DATABASE_URL to a disposable local database.'
    )
  const dir = await mkdtemp(join(tmpdir(), `${DATABASE_NAME}-`))
  cleanup.push(() => rm(dir, { recursive: true, force: true }))
  const data = join(dir, 'data')
  const port = await freePort()
  // macOS Postgres refuses to start without a valid locale in the
  // environment; TCP only, because temp-dir socket paths can exceed the limit.
  const pgEnv = { ...process.env, LC_ALL: 'C', LANG: 'C' }
  run(
    [
      'initdb',
      '-D',
      data,
      '-U',
      'postgres',
      '--auth=trust',
      '-E',
      'UTF8',
      '--locale=C',
      '--no-instructions'
    ],
    pgEnv
  )
  run(
    [
      'pg_ctl',
      '-D',
      data,
      '-l',
      join(dir, 'postgres.log'),
      '-o',
      `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,
      '-w',
      'start'
    ],
    pgEnv
  )
  cleanup.push(() =>
    run(['pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop'], pgEnv)
  )
  const admin = postgres(`postgres://postgres@127.0.0.1:${port}/postgres`, {
    max: 1,
    connect_timeout: 2,
    onnotice: () => {}
  })
  await admin.unsafe(`CREATE DATABASE ${DATABASE_NAME}`)
  await admin.end()
  return `postgres://postgres@127.0.0.1:${port}/${DATABASE_NAME}`
}

async function seedUser(databaseUrl: string) {
  const email = `e2e-${randomUUID()}@example.test`
  const password = randomBytes(24).toString('base64url')
  const userId = randomUUID()
  const sql = postgres(databaseUrl, {
    max: 1,
    connect_timeout: 2,
    onnotice: () => {}
  })
  try {
    // Reused disposable databases must start a new run's auth budget.
    // Rate limits remain enabled and accumulate normally within the run.
    await sql`TRUNCATE auth_rate_limit`
    await sql`INSERT INTO auth_user (id, name, email, email_verified)
      VALUES (${userId}, 'E2E Tester', ${email}, true)`
    await sql`INSERT INTO auth_account (id, account_id, provider_id, user_id, password)
      VALUES (${randomUUID()}, ${userId}, 'credential', ${userId}, ${await hashPassword(password)})`
  } finally {
    await sql.end()
  }
  return { email, password }
}

let exitCode = 1
try {
  const databaseUrl = await throwawayDatabase()
  run(MIGRATE, { ...process.env, DATABASE_URL: databaseUrl })
  const user = await seedUser(databaseUrl)
  const denied = await seedUser(databaseUrl)
  if (process.env.E2E_SKIP_BUILD !== '1') run(BUILD)

  const port = await freePort()
  const origin = `http://127.0.0.1:${port}`
  const secret = randomBytes(32).toString('hex')
  const removedSession = await issueSessionBeforeRemoval({
    databaseUrl,
    origin,
    secret,
    email: denied.email,
    password: denied.password
  })
  const environment = {
    ...process.env,
    E2E_PORT: String(port),
    E2E_BASE_URL: origin,
    E2E_DATABASE_URL: databaseUrl,
    E2E_USERNAME: user.email,
    E2E_PASSWORD: user.password,
    E2E_DENIED_USERNAME: denied.email,
    E2E_DENIED_PASSWORD: denied.password,
    E2E_REMOVED_SESSION_COOKIE: removedSession,
    RADARR_URL: 'http://radarr.fixture',
    RADARR_API_KEY: 'fixture-only',
    RADARR_QUALITY_PROFILE_ID: '1',
    RADARR_ROOT_FOLDER: '/movies',
    TMDB_READ_TOKEN: 'fixture-only',
    FEED_ORIGIN: origin,
    AUTH_EMAIL_DAILY_LIMIT: '40',
    // Production server settings for the throwaway environment. Email is
    // never sent: the seeded user signs in with a password.
    NODE_ENV: 'test',
    PORT: String(port),
    DATABASE_URL: databaseUrl,
    APP_ORIGIN: origin,
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: secret,
    BREVO_API_KEY: 'e2e-unused',
    AUTH_EMAIL_FROM: 'e2e@example.test',
    // The denied user's address has now been removed.
    AUTH_ALLOWED_EMAILS: user.email
  }
  const integrationReport = 'artifacts/full-e2e/integration-junit.xml'
  await mkdir('artifacts/full-e2e', { recursive: true })
  run(
    [
      'bun',
      'test',
      'integration',
      '--reporter=junit',
      `--reporter-outfile=${integrationReport}`
    ],
    environment
  )
  run([
    'bun',
    'scripts/verify-bun-results.ts',
    'integration',
    integrationReport
  ])
  const filters = process.argv.slice(2)
  const child = spawn(
    'bunx',
    ['--no-install', 'playwright', 'test', ...filters],
    { stdio: 'inherit', env: environment }
  )

  const revision = Bun.spawnSync(['git', 'rev-parse', 'HEAD'])
    .stdout.toString()
    .trim()
  await Bun.write(
    'artifacts/full-e2e/provenance.json',
    JSON.stringify(
      {
        revision,
        dirty: Boolean(
          Bun.spawnSync(['git', 'status', '--porcelain'])
            .stdout.toString()
            .trim()
        ),
        bun: Bun.version,
        origin,
        command: 'bun run test:e2e',
        capturedAt: new Date().toISOString(),
        boundary:
          'Real Postgres and Better Auth; external TMDB, Radarr and Brevo HTTP fixtures'
      },
      null,
      2
    )
  )
  const playwrightCode = await new Promise<number>((resolve) =>
    child.on('exit', (code) => resolve(code ?? 1))
  )
  // Evidence is written for failed runs too. Either step failing throws, so
  // the run cannot pass without its evidence or with an incomplete suite.
  run(['bun', 'e2e/evidence.ts'])
  // A filtered run is a developer convenience; only full runs must prove
  // that nothing was skipped, retried or silently dropped.
  if (!filters.length) run(['bun', 'e2e/verify-results.ts'])
  exitCode = playwrightCode
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
} finally {
  await teardown()
}
process.exit(exitCode)
