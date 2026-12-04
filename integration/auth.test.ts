import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test
} from 'bun:test'
import { randomUUID } from 'node:crypto'
import { hashPassword } from 'better-auth/crypto'
import sharp from 'sharp'
import { authAccount, authUser } from '../src/server/auth-schema'
import { createListarrAuth } from '../src/server/auth-factory'
import { db, sql } from '../src/server/db'
import { allowedEmails } from '../src/server/env'
import { handleApi } from '../src/server/api'

const origin = process.env.APP_ORIGIN!
const baseAllowlist = process.env.AUTH_ALLOWED_EMAILS!
const mail: { email: string; code?: string; url?: string; kind?: string }[] = []
const auth = createListarrAuth(
  db,
  {
    baseURL: origin,
    secret: process.env.BETTER_AUTH_SECRET!,
    get adminEmails() {
      return allowedEmails()
    },
    dailyEmailLimit: 40
  },
  async (email, code) => {
    mail.push({ email, code })
  },
  async (email, kind, url) => {
    mail.push({ email, kind, url })
  }
)
const request = (path: string, data?: unknown, cookie = '') =>
  auth.handler(
    new Request(origin + '/api/auth' + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        Cookie: cookie
      },
      body: data === undefined ? undefined : JSON.stringify(data)
    })
  )
const cookies = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ')
async function user() {
  const email = `auth-${randomUUID()}@example.test`
  process.env.AUTH_ALLOWED_EMAILS = baseAllowlist + ',' + email
  const sent = await request('/email-otp/send-verification-otp', {
    email,
    type: 'sign-in'
  })
  expect(sent.status).toBe(200)
  const code = [...mail].reverse().find((item) => item.email === email)?.code
  expect(code).toMatch(/^\d{6}$/)
  const signed = await request('/sign-in/email-otp', { email, otp: code })
  expect(signed.status).toBe(200)
  return { email, code, cookie: cookies(signed), data: await signed.json() }
}
beforeEach(async () => {
  await sql`TRUNCATE auth_rate_limit, auth_email_limit`
  process.env.AUTH_ALLOWED_EMAILS = baseAllowlist
  mail.length = 0
})
afterAll(async () => {
  process.env.AUTH_ALLOWED_EMAILS = baseAllowlist
  await sql.end()
})

test('email code creates a verified allowlisted session and cannot be reused', async () => {
  const signed = await user()
  const session = await request('/get-session', undefined, signed.cookie)
  expect((await session.json()).user).toMatchObject({
    email: signed.email,
    emailVerified: true
  })
  expect(
    (
      await request('/sign-in/email-otp', {
        email: signed.email,
        otp: signed.code
      })
    ).status
  ).toBe(400)
  const denied = await request('/email-otp/send-verification-otp', {
    email: 'unlisted@example.test',
    type: 'sign-in'
  })
  const throttled = await request('/email-otp/send-verification-otp', {
    email: signed.email,
    type: 'sign-in'
  })
  expect(await throttled.json()).toEqual(await denied.json())
  expect(mail).toHaveLength(1)
  expect(
    (
      await request('/sign-up/email', {
        name: 'Unlisted',
        email: 'unlisted@example.test',
        password: 'NotAllowedPassword123!'
      })
    ).status
  ).toBeGreaterThanOrEqual(400)
})

test('removing an allowlisted email immediately denies protected requests and passkey enrollment', async () => {
  const signed = await user()
  const protectedRequest = () =>
    handleApi(
      new Request(origin + '/api/profile', {
        headers: { Cookie: signed.cookie }
      })
    )
  expect((await protectedRequest()).status).toBe(200)
  process.env.AUTH_ALLOWED_EMAILS = baseAllowlist
  expect((await protectedRequest()).status).toBe(403)
  const list = await handleApi(
    new Request(origin + '/api/people', {
      method: 'POST',
      headers: {
        Origin: origin,
        Cookie: signed.cookie,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'Person',
        personId: 525,
        credits: ['personCastDirector']
      })
    })
  )
  expect(list.status).toBe(403)
  expect(
    (
      await request(
        '/passkey/generate-register-options',
        undefined,
        signed.cookie
      )
    ).status
  ).toBe(401)
})

test('an empty allowlist denies every session and sends no sign-in email', async () => {
  const signed = await user()
  const get = (path: string) =>
    handleApi(
      new Request(origin + path, { headers: { Cookie: signed.cookie } })
    )
  expect((await get('/api/profile')).status).toBe(200)
  process.env.AUTH_ALLOWED_EMAILS = ''
  expect((await get('/api/search?q=Dune')).status).toBe(403)
  expect((await get('/api/person/525')).status).toBe(403)
  expect((await get('/api/profile')).status).toBe(403)
  const list = await handleApi(
    new Request(origin + '/api/lists', {
      method: 'POST',
      headers: {
        Origin: origin,
        Cookie: signed.cookie,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Denied', ids: [157336] })
    })
  )
  expect(list.status).toBe(403)
  await sql`TRUNCATE auth_rate_limit, auth_email_limit`
  const sent = mail.length
  expect(
    (
      await request('/email-otp/send-verification-otp', {
        email: signed.email,
        type: 'sign-in'
      })
    ).status
  ).toBe(200)
  expect(mail.length).toBe(sent)
})

test('sign-in is refused, without starting a session, for removed or unverified addresses', async () => {
  const password = 'Disposable Password123!'
  async function credentialUser(email: string, emailVerified: boolean) {
    const id = randomUUID()
    await db
      .insert(authUser)
      .values({ id, name: 'Fixture', email, emailVerified })
    await db.insert(authAccount).values({
      id: randomUUID(),
      accountId: id,
      providerId: 'credential',
      userId: id,
      password: await hashPassword(password)
    })
    return id
  }
  const sessionsFor = async (userId: string) =>
    (await sql`SELECT 1 FROM auth_session WHERE user_id = ${userId}`).length
  const removedEmail = `removed-${randomUUID()}@example.test`
  const unverifiedEmail = `unverified-${randomUUID()}@example.test`
  const memberEmail = `member-${randomUUID()}@example.test`
  const removed = await credentialUser(removedEmail, true)
  const unverified = await credentialUser(unverifiedEmail, false)
  const member = await credentialUser(memberEmail, true)
  process.env.AUTH_ALLOWED_EMAILS =
    baseAllowlist + ',' + unverifiedEmail + ',' + memberEmail

  // A wrong password still gets the ordinary answer, so the refusal below
  // reveals nothing to someone who does not hold the credential.
  expect(
    (
      await request('/sign-in/email', {
        email: removedEmail,
        password: 'not-the-password'
      })
    ).status
  ).toBe(401)
  // Better Auth refuses unverified passwords itself ("Email not verified");
  // the session hook is what stops the address outside the allowlist.
  for (const [email, userId, message] of [
    [removedEmail, removed, 'This account does not have access.'],
    [unverifiedEmail, unverified, 'Email not verified']
  ] as const) {
    await sql`TRUNCATE auth_rate_limit`
    const refused = await request('/sign-in/email', { email, password })
    expect(refused.status).toBe(403)
    expect((await refused.json()).message).toBe(message)
    expect(cookies(refused)).not.toContain('session_token=')
    expect(await sessionsFor(userId)).toBe(0)
  }

  // Removing an address revokes sign-in for an account that used to work.
  await sql`TRUNCATE auth_rate_limit`
  const allowed = await request('/sign-in/email', {
    email: memberEmail,
    password
  })
  expect(allowed.status).toBe(200)
  expect(cookies(allowed)).toContain('session_token=')
  process.env.AUTH_ALLOWED_EMAILS = baseAllowlist
  await sql`TRUNCATE auth_rate_limit`
  const revoked = await request('/sign-in/email', {
    email: memberEmail,
    password
  })
  expect(revoked.status).toBe(403)
  expect((await revoked.json()).message).toBe(
    'This account does not have access.'
  )
  expect(cookies(revoked)).not.toContain('session_token=')
  expect(await sessionsFor(member)).toBe(1)
})

test('unverified and expired sessions cannot authorize Radarr writes', async () => {
  const signed = await user()
  const create = () =>
    handleApi(
      new Request(origin + '/api/people', {
        method: 'POST',
        headers: {
          Origin: origin,
          Cookie: signed.cookie,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: 'Person',
          personId: 525,
          credits: ['personCast']
        })
      })
    )
  await sql`UPDATE auth_user SET email_verified = false WHERE email = ${signed.email}`
  expect((await create()).status).toBe(403)
  await sql`UPDATE auth_session SET expires_at = now() - interval '1 day' WHERE user_id = ${signed.data.user.id}`
  expect((await create()).status).toBe(401)
})

test('magic links and reset tokens are single-use, and reset enables password sign-in', async () => {
  const signed = await user()
  await sql`TRUNCATE auth_email_limit, auth_rate_limit`
  expect(
    (
      await request('/sign-in/magic-link', {
        email: signed.email,
        callbackURL: '/profile'
      })
    ).status
  ).toBe(200)
  const link = [...mail]
    .reverse()
    .find((item) => item.kind === 'magic-link')!.url!
  const first = await auth.handler(new Request(link))
  expect(cookies(first)).toContain('session_token=')
  const replay = await auth.handler(new Request(link))
  expect(cookies(replay)).not.toContain('session_token=')
  await sql`TRUNCATE auth_email_limit, auth_rate_limit`
  expect(
    (
      await request('/request-password-reset', {
        email: signed.email,
        redirectTo: '/auth/reset-password'
      })
    ).status
  ).toBe(200)
  const reset = [...mail]
    .reverse()
    .find((item) => item.kind === 'reset-password')!.url!
  const token = new URL(reset).pathname.split('/').at(-1)!
  const newPassword = 'NewPasswordForFixture123!'
  expect(
    (await request('/reset-password', { token, newPassword })).status
  ).toBe(200)
  expect(
    (await request('/reset-password', { token, newPassword })).status
  ).toBe(400)
  const password = await request('/sign-in/email', {
    email: signed.email,
    password: newPassword
  })
  expect(password.status).toBe(200)
  expect(cookies(password)).toContain('session_token=')
})

test('off-site callbacks and cross-site OTP requests are refused', async () => {
  const email = `links-${randomUUID()}@example.test`
  process.env.AUTH_ALLOWED_EMAILS = baseAllowlist + ',' + email
  for (const target of [
    'https://evil.example',
    '//evil.example',
    '/.//evil.example',
    '/\t/evil.example',
    '/\\evil.example'
  ]) {
    for (const [path, field] of [
      ['/sign-in/magic-link', 'callbackURL'],
      ['/request-password-reset', 'redirectTo']
    ]) {
      await sql`TRUNCATE auth_rate_limit`
      expect((await request(path, { email, [field]: target })).status).toBe(403)
    }
  }
  const cross = await auth.handler(
    new Request(origin + '/api/auth/email-otp/send-verification-otp', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, type: 'sign-in' })
    })
  )
  expect(cross.status).toBe(403)
  expect(mail).toHaveLength(0)
})

test('profile photos are private, bounded, re-encoded without metadata, replaceable and removable', async () => {
  const signed = await user()
  const profile = (
    method: string,
    cookie = signed.cookie,
    body?: Uint8Array,
    type = 'image/jpeg'
  ) =>
    handleApi(
      new Request(origin + '/api/profile/avatar', {
        method,
        headers: { Origin: origin, Cookie: cookie, 'Content-Type': type },
        body: body as BodyInit | undefined
      })
    )
  expect((await profile('GET', '')).status).toBe(401)
  expect(
    (await profile('PUT', signed.cookie, new Uint8Array(2 * 1024 * 1024 + 1)))
      .status
  ).toBe(413)
  expect(
    (
      await profile(
        'PUT',
        signed.cookie,
        new TextEncoder().encode('<svg/>'),
        'image/svg+xml'
      )
    ).status
  ).toBe(415)
  expect(
    (await profile('PUT', signed.cookie, new Uint8Array([1, 2, 3]))).status
  ).toBe(400)
  const image = await sharp({
    create: { width: 400, height: 300, channels: 3, background: '#1f4a7a' }
  })
    .jpeg()
    .withMetadata()
    .toBuffer()
  expect((await profile('PUT', signed.cookie, image)).status).toBe(200)
  const fetched = await profile('GET')
  expect(fetched.headers.get('cache-control')).toBe('no-store')
  expect(fetched.headers.get('cross-origin-resource-policy')).toBe(
    'same-origin'
  )
  const metadata = await sharp(
    Buffer.from(await fetched.arrayBuffer())
  ).metadata()
  expect(metadata.width).toBe(256)
  expect(metadata.height).toBe(256)
  expect(metadata.exif).toBeUndefined()
  const replaced = await profile('PUT', signed.cookie, image)
  const version = (await replaced.json()).image
  expect(version).toContain('/api/profile/avatar?v=')
  const second = await user()
  expect((await profile('GET', second.cookie)).status).toBe(404)
  process.env.AUTH_ALLOWED_EMAILS += ',' + signed.email
  expect((await profile('DELETE')).status).toBe(200)
  expect((await profile('GET')).status).toBe(404)
})

test('code storage is hashed, attempts are bounded and expired codes cannot sign in', async () => {
  const signed = await user()
  await sql`TRUNCATE auth_email_limit, auth_rate_limit`
  await request('/email-otp/send-verification-otp', {
    email: signed.email,
    type: 'sign-in'
  })
  const code = [...mail]
    .reverse()
    .find((item) => item.email === signed.email)!.code!
  const [stored] =
    await sql`SELECT value FROM auth_verification WHERE identifier = ${'sign-in-otp-' + signed.email} ORDER BY created_at DESC LIMIT 1`
  expect(stored.value).not.toContain(code)
  expect(stored.value).toMatch(/^[a-f0-9]{64}:0$/)
  const wrong = code === '000000' ? '999999' : '000000'
  for (let attempt = 0; attempt < 5; attempt++)
    expect(
      (await request('/sign-in/email-otp', { email: signed.email, otp: wrong }))
        .status
    ).toBe(400)
  expect(
    (await request('/sign-in/email-otp', { email: signed.email, otp: code }))
      .status
  ).toBeGreaterThanOrEqual(400)
  await sql`TRUNCATE auth_email_limit, auth_rate_limit`
  await request('/email-otp/send-verification-otp', {
    email: signed.email,
    type: 'sign-in'
  })
  const fresh = [...mail]
    .reverse()
    .find((item) => item.email === signed.email)!.code!
  await sql`UPDATE auth_verification SET expires_at = now() - interval '1 minute' WHERE identifier = ${'sign-in-otp-' + signed.email}`
  expect(
    (await request('/sign-in/email-otp', { email: signed.email, otp: fresh }))
      .status
  ).toBe(400)
})

test('concurrent cooldown requests preserve the code and app-wide budget returns 429', async () => {
  const email = `budget-${randomUUID()}@example.test`
  process.env.AUTH_ALLOWED_EMAILS = baseAllowlist + ',' + email
  const send = () =>
    request('/email-otp/send-verification-otp', { email, type: 'sign-in' })
  const first = await send()
  expect(first.status).toBe(200)
  const original = mail[0].code!
  const responses = await Promise.all([send(), send()])
  expect(responses.map((response) => response.status)).toEqual([200, 200])
  expect(mail).toHaveLength(1)
  expect(
    (await request('/sign-in/email-otp', { email, otp: original })).status
  ).toBe(200)
  await sql`TRUNCATE auth_rate_limit`
  await sql`UPDATE auth_email_limit SET count = 40 WHERE key = 'global:day'`
  const other = `budget-${randomUUID()}@example.test`
  process.env.AUTH_ALLOWED_EMAILS += ',' + other
  expect(
    (
      await request('/email-otp/send-verification-otp', {
        email: other,
        type: 'sign-in'
      })
    ).status
  ).toBe(429)
})

test('eligible, unlisted and throttled link requests have identical generic replies', async () => {
  const signed = await user()
  for (const path of ['/request-password-reset', '/sign-in/magic-link']) {
    await sql`TRUNCATE auth_email_limit, auth_rate_limit`
    const eligible = await request(path, { email: signed.email })
    const unknown = await request(path, { email: 'unlisted@example.test' })
    const throttled = await request(path, { email: signed.email })
    expect(eligible.status).toBe(200)
    const body = await eligible.json()
    expect(await unknown.json()).toEqual(body)
    expect(await throttled.json()).toEqual(body)
  }
})

describe('authenticated Radarr browsing', () => {
  let browseCookie = ''
  beforeEach(async () => {
    browseCookie = (await user()).cookie
  })
  const realFetch = globalThis.fetch
  const originalEnv = { ...process.env }
  const movies = [
    { id: 10, title: 'Downloaded film' },
    { id: 20, title: 'Pending film' },
    { id: 30, title: 'New film' }
  ]
  let library: unknown = [
    { id: 999, tmdbId: 10, hasFile: true, monitored: false },
    { id: 30, tmdbId: 20, hasFile: false, monitored: true }
  ]
  function configure(failure?: 'http' | 'network') {
    process.env.TMDB_READ_TOKEN = 'test-tmdb'
    process.env.RADARR_URL = 'http://radarr.fixture/radarr/'
    process.env.RADARR_API_KEY = 'test-secret'
    globalThis.fetch = (async (input, init) => {
      const url = new URL(String(input))
      if (url.hostname === 'api.themoviedb.org') {
        if (url.pathname.includes('movie_credits'))
          return Response.json({ cast: movies, crew: movies })
        if (url.pathname.includes('/collection/'))
          return Response.json({ parts: movies })
        return Response.json({ results: movies, total_pages: 3 })
      }
      expect([
        'http://radarr.fixture/radarr/api/v3/movie',
        'http://radarr.fixture/radarr/api/v3/importlist'
      ]).toContain(url.href)
      expect(init?.headers).toMatchObject({ 'X-Api-Key': 'test-secret' })
      if (failure === 'network') throw new Error('Connection refused')
      return Response.json(library, { status: failure === 'http' ? 401 : 200 })
    }) as typeof fetch
  }
  afterEach(() => {
    globalThis.fetch = realFetch
    process.env = { ...originalEnv }
    library = [
      { id: 999, tmdbId: 10, hasFile: true, monitored: false },
      { id: 30, tmdbId: 20, hasFile: false, monitored: true }
    ]
  })
  const request = (path: string) =>
    handleApi(
      new Request(`http://localhost${path}`, {
        headers: { Cookie: browseCookie }
      })
    )

  test('hides every existing Radarr TMDB ID across movie browsing with an allowlisted session', async () => {
    configure()
    for (const path of [
      '/api/search',
      '/api/search?q=film&page=2',
      '/api/person/1',
      '/api/collection/2'
    ]) {
      const response = await request(path)
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect((await response.json()).results).toEqual([movies[2]])
    }
  })
  test('refreshes library membership and preserves TMDB pagination on empty pages', async () => {
    configure()
    expect((await (await request('/api/search')).json()).results).toEqual([
      movies[2]
    ])
    library = movies.map((movie) => ({ tmdbId: movie.id }))
    expect(await (await request('/api/search')).json()).toMatchObject({
      results: [],
      total_pages: 3,
      radarrFiltered: true
    })
    library = []
    expect((await (await request('/api/search')).json()).results).toEqual(
      movies
    )
  })
  test('browses without Radarr when both credentials are absent and leaves person results alone', async () => {
    configure('network')
    delete process.env.RADARR_URL
    delete process.env.RADARR_API_KEY
    expect(await (await request('/api/search')).json()).toMatchObject({
      results: movies,
      radarrFiltered: false
    })
    expect((await request('/api/search?kind=person&q=person')).status).toBe(200)
  })
  test('shows a retryable error for rejected, unreachable, malformed or incomplete Radarr connections', async () => {
    for (const failure of ['http', 'network', undefined] as const) {
      configure(failure)
      library = { error: 'Unexpected response' }
      const response = await request('/api/search')
      expect(response.status).toBe(502)
      expect(await response.json()).toEqual({
        error:
          'Could not check films already in Radarr. Check RADARR_URL and RADARR_API_KEY, then try again.'
      })
    }
    configure()
    delete process.env.RADARR_API_KEY
    expect((await request('/api/search')).status).toBe(502)
  })

  test('hides people already in TMDb Person import lists by ID regardless of name, credits or enabled state', async () => {
    configure()
    const upstream = globalThis.fetch
    let lists: unknown = [
      {
        name: 'RPatz',
        implementation: 'TMDbPersonImport',
        enabled: true,
        fields: [
          { name: 'personId', value: '10' },
          { name: 'personCast', value: true }
        ]
      },
      {
        implementation: 'TMDbPersonImport',
        enabled: false,
        fields: [{ name: 'personId', value: 20 }]
      },
      {
        implementation: 'RadarrListImport',
        fields: [{ name: 'personId', value: 30 }]
      }
    ]
    globalThis.fetch = (async (input, init) => {
      if (String(input).endsWith('/api/v3/importlist')) {
        expect(init?.headers).toMatchObject({ 'X-Api-Key': 'test-secret' })
        return Response.json(lists)
      }
      return upstream(input, init)
    }) as typeof fetch
    for (const path of [
      '/api/search?kind=person',
      '/api/search?kind=person&q=Robert&page=2'
    ]) {
      const response = await request(path)
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(await response.json()).toMatchObject({
        results: [movies[2]],
        total_pages: 3,
        radarrFiltered: true
      })
    }
    lists = []
    expect(
      (await (await request('/api/search?kind=person')).json()).results
    ).toEqual(movies)
    lists = movies.map((movie) => ({
      implementation: 'TMDbPersonImport',
      fields: [{ name: 'personId', value: movie.id }]
    }))
    expect(
      await (await request('/api/search?kind=person')).json()
    ).toMatchObject({ results: [], total_pages: 3 })
  })

  test('person browsing reports retryable Radarr errors instead of showing unfiltered people', async () => {
    for (const failure of ['http', 'network', undefined] as const) {
      configure(failure)
      // This fixture supplies movie-shaped data instead of import lists.
      const response = await request('/api/search?kind=person')
      expect(response.status).toBe(502)
      expect(await response.json()).toEqual({
        error:
          'Could not check people already in Radarr. Check RADARR_URL and RADARR_API_KEY, then try again.'
      })
    }
    configure()
    delete process.env.RADARR_API_KEY
    expect((await request('/api/search?kind=person')).status).toBe(502)
  })
})

test('search validation rejects unbounded pages and invalid discovery fields', async () => {
  const { cookie } = await user()
  for (const query of [
    'page=501',
    'genre=invalid',
    'year=abc',
    'sort=unknown',
    'kind=tv'
  ]) {
    expect(
      (
        await handleApi(
          new Request(`http://localhost/api/search?${query}`, {
            headers: { Cookie: cookie }
          })
        )
      ).status
    ).toBe(400)
  }
})
