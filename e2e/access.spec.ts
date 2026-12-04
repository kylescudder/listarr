import { test, expect } from '@playwright/test'
import { clearAuthLimits, sessionIssuedBeforeRemoval, token } from './auth'
test.use({ video: 'off', trace: 'off' })
test.beforeEach(clearAuthLimits)

test('signed-out visitors only see sign-in, including direct links and expired sessions', async ({
  page,
  request
}, info) => {
  for (const path of ['/', '/profile', '/unknown-page']) {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(302)
    expect(response.headers().location).toMatch(/^\/auth\/sign-in/)
    expect(await response.text()).not.toContain('Search TMDB')
    await page.goto(path)
    await expect(page).toHaveURL(/\/auth\/sign-in/)
    await expect(page.getByRole('button', { name: /^sign in$/i })).toBeVisible()
    await expect(page.getByLabel('Search TMDB')).toHaveCount(0)
    await expect(page.getByText(/without signing in/i)).toHaveCount(0)
  }
  for (const path of [
    '/api/search?q=Dune',
    '/api/person/525',
    '/api/company/1',
    '/api/collection/1'
  ]) {
    expect((await request.get(path)).status()).toBe(401)
  }
  await token(page.request)
  await page.goto('/')
  await expect(page.getByLabel('Search TMDB')).toBeVisible()
  const session = await (await page.request.get('/api/auth/get-session')).json()
  const { default: postgres } = await import('postgres')
  const sql = postgres(process.env.E2E_DATABASE_URL!, {
    max: 1,
    onnotice: () => {}
  })
  try {
    await sql`UPDATE auth_session SET expires_at = now() - interval '1 minute' WHERE id = ${session.session.id}`
  } finally {
    await sql.end()
  }
  await page.reload()
  await expect(page).toHaveURL(/\/auth\/sign-in/)
  await page.getByRole('link', { name: 'Listarr', exact: true }).click()
  await expect(page).toHaveURL(/\/auth\/sign-in/)
  await page.screenshot({
    path: info.outputPath('signed-out-login-only.png'),
    fullPage: true
  })
})

test('removed allowlist access is rejected before page HTML or browsing data is returned', async ({
  request
}) => {
  const cookie = sessionIssuedBeforeRemoval()
  // Precondition: the session itself is still live and belongs to the removed
  // address, so a refusal below comes from the allowlist, not a bad cookie.
  const session = await (
    await request.get('/api/auth/get-session', { headers: { Cookie: cookie } })
  ).json()
  expect(session?.user?.email).toBe(process.env.E2E_DENIED_USERNAME)
  const response = await request.get('/', {
    headers: { Cookie: cookie },
    maxRedirects: 0
  })
  expect(response.status()).toBe(302)
  expect(response.headers().location).toMatch(/^\/auth\/sign-in/)
  expect(await response.text()).not.toContain('Search TMDB')
  expect(
    (
      await request.get('/api/search?q=Dune', { headers: { Cookie: cookie } })
    ).status()
  ).toBe(403)
})
