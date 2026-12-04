import { test, expect } from '@playwright/test'
import { clearAuthLimits } from './auth'

// Do not record password entry or retain auth traces. Screenshots show only
// public sign-in controls or the authenticated application after login.
test.use({ video: 'off', trace: 'off' })
test.beforeEach(clearAuthLimits)

test('signs in with Better Auth, adds a person, manages a profile and signs out', async ({
  page,
  request
}, info) => {
  await page.goto('/auth/sign-in')
  await expect(page.getByRole('link', { name: /sign up/i })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /passkey/i })).toBeVisible()
  await page.screenshot({
    path: info.outputPath('better-auth-sign-in.png'),
    fullPage: true
  })
  await page
    .getByLabel('Email', { exact: true })
    .fill(process.env.E2E_USERNAME!)
  await page
    .getByLabel('Password', { exact: true })
    .fill(process.env.E2E_PASSWORD!)
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await expect(page).toHaveURL(process.env.APP_ORIGIN! + '/')
  await page.getByLabel('Search TMDB').fill(`New director ${info.project.name}`)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page
    .getByRole('button', { name: 'Add Christopher Nolan to Radarr' })
    .click()
  const dialog = page.getByRole('dialog', {
    name: 'Add Christopher Nolan to Radarr'
  })
  await dialog
    .getByRole('button', { name: 'Add person to Radarr', exact: true })
    .click()
  await expect(dialog.getByRole('status')).toHaveText(
    'Person added to Radarr. Their films will be added on its next list sync; automatic search is off.'
  )
  await expect(
    dialog.getByRole('button', { name: 'Added to Radarr', exact: true })
  ).toBeDisabled()
  await page.screenshot({
    path: info.outputPath('person-added.png'),
    fullPage: true
  })
  await dialog.getByRole('button', { name: 'Close person' }).click()
  await expect(
    page.getByRole('heading', { name: 'Anne Hathaway', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Christopher Nolan', exact: true })
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Anne Hathaway', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Christopher Nolan', exact: true })
  ).toHaveCount(0)
  await page.reload()
  await page.getByLabel('Search TMDB').fill(`New director ${info.project.name}`)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Anne Hathaway', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Christopher Nolan', exact: true })
  ).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('added-person-hidden.png'),
    fullPage: true
  })
  await page.goto('/profile')
  await expect(
    page.getByRole('heading', { name: 'Your profile', exact: true })
  ).toBeVisible()
  await expect(
    page.getByText('Passkeys', { exact: true }).first()
  ).toBeVisible()
  await page.screenshot({
    path: info.outputPath('better-auth-profile.png'),
    fullPage: true
  })
  await page.getByRole('button', { name: 'Save changes' }).first().click()
  await expect(page.getByText('Profile updated successfully')).toBeVisible()
  await page.screenshot({
    path: info.outputPath('profile-updated-toast.png'),
    fullPage: true
  })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
  const signedIn = (await page.context().cookies())
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join('; ')
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page).toHaveURL(/\/auth\/sign-in/)
  await expect(page.getByRole('button', { name: /^sign in$/i })).toBeVisible()
  // Signing out ends the session on the server: replaying its cookie fails.
  expect(
    (
      await request.get('/api/search?q=Dune', {
        headers: { Cookie: signedIn }
      })
    ).status()
  ).toBe(401)
  expect(
    (
      await request.post('/api/lists', {
        headers: { Origin: process.env.APP_ORIGIN!, Cookie: signedIn },
        data: { name: 'After sign-out', ids: [157336] }
      })
    ).status()
  ).toBe(401)
})

test('an address outside the allowlist cannot sign in, even with the right password', async ({
  page
}, info) => {
  await page.goto('/auth/sign-in')
  await page
    .getByLabel('Email', { exact: true })
    .fill(process.env.E2E_DENIED_USERNAME!)
  await page
    .getByLabel('Password', { exact: true })
    .fill(process.env.E2E_DENIED_PASSWORD!)
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await expect(
    page.getByText('This account does not have access.')
  ).toBeVisible()
  await expect(page).toHaveURL(/\/auth\/sign-in/)
  await expect(page.getByLabel('Search TMDB')).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('outside-allowlist-refused.png'),
    fullPage: true
  })
  expect(
    (await page.context().cookies()).some((c) =>
      c.name.includes('session_token')
    )
  ).toBe(false)
  expect((await page.request.get('/api/search?q=Dune')).status()).toBe(401)
  await page.goto('/')
  await expect(page).toHaveURL(/\/auth\/sign-in/)
})

test('a wrong password is refused without a session, and the right one still works', async ({
  page
}, info) => {
  await page.goto('/auth/sign-in')
  await page
    .getByLabel('Email', { exact: true })
    .fill(process.env.E2E_USERNAME!)
  await page
    .getByLabel('Password', { exact: true })
    .fill('not-the-password-' + info.project.name)
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await expect(page.getByText('Invalid email or password')).toBeVisible()
  await expect(page).toHaveURL(/\/auth\/sign-in/)
  await expect(page.getByLabel('Search TMDB')).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('wrong-password-refused.png'),
    fullPage: true
  })
  expect(
    (await page.context().cookies()).some((c) =>
      c.name.includes('session_token')
    )
  ).toBe(false)
  expect((await page.request.get('/api/search?q=Dune')).status()).toBe(401)

  await page
    .getByLabel('Password', { exact: true })
    .fill(process.env.E2E_PASSWORD!)
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await expect(page).toHaveURL(process.env.APP_ORIGIN! + '/')
  await expect(page.getByLabel('Search TMDB')).toBeVisible()
})

test('a signed-in session survives closing and reopening the browser', async ({
  browser,
  page
}) => {
  const { token } = await import('./auth')
  await token(page.request)
  await page.goto('/')
  await expect(page.getByLabel('Search TMDB')).toBeVisible()
  // A persistent cookie (not a browser-session cookie) lasting about the
  // seven-day session, so a restarted browser keeps it.
  const session = (await page.context().cookies()).find((c) =>
    c.name.includes('session_token')
  )
  const days = ((session?.expires ?? -1) * 1000 - Date.now()) / 86400000
  expect(days).toBeGreaterThan(6.9)
  expect(days).toBeLessThanOrEqual(7)
  expect(session?.httpOnly).toBe(true)

  // Kept in memory only; nothing about the session is written to disk.
  const state = await page.context().storageState()
  await page.context().close()
  const reopened = await browser.newContext({ storageState: state })
  try {
    const again = await reopened.newPage()
    await again.goto('/')
    await expect(again).toHaveURL(process.env.APP_ORIGIN! + '/')
    await expect(again.getByLabel('Search TMDB')).toBeVisible()
  } finally {
    await reopened.close()
  }
})

test('signing out from Profile or the account menu clears the film draft', async ({
  page
}) => {
  const { token } = await import('./auth')
  const { showFilms } = await import('./browse')
  const draft = () => page.evaluate(() => localStorage.getItem('listarr-draft'))
  for (const via of ['Profile', 'account menu'] as const) {
    await token(page.request)
    await page.goto('/')
    await showFilms(page)
    await page.getByRole('button', { name: 'Add Dune', exact: true }).click()
    await expect(
      page.getByRole('button', { name: 'Your list 1' })
    ).toBeVisible()
    await expect.poll(draft).toContain('438631')
    if (via === 'Profile') {
      await page.goto('/profile')
      await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    } else {
      await page.getByRole('button', { name: 'Account', exact: true }).click()
      await page.getByRole('menuitem', { name: /sign out/i }).click()
    }
    await expect(page).toHaveURL(/\/auth\/sign-in/)
    await expect.poll(draft).toBeNull()
    // The next person to sign in on this browser starts with an empty list.
    await token(page.request)
    await page.goto('/')
    await expect(
      page.getByRole('button', { name: 'Your list 0' })
    ).toBeVisible()
  }
})

test('offers email code and magic link, keeps sign-up closed and protects Profile', async ({
  page
}, info) => {
  await page.goto('/auth/sign-up')
  await expect(page).toHaveURL(/\/auth\/sign-in/)
  await page.getByRole('link', { name: /email code/i }).click()
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
  await page.screenshot({
    path: info.outputPath('better-auth-email-code.png'),
    fullPage: true
  })
  await page.goto('/auth/magic-link')
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
  await page.screenshot({
    path: info.outputPath('better-auth-magic-link.png'),
    fullPage: true
  })
  await page.goto('/profile')
  await expect(page).toHaveURL(/\/auth\/sign-in\?redirectTo=%2Fprofile/)
})

test('asks for a fresh sign-in before enrolling a passkey and returns to Profile', async ({
  page
}, info) => {
  const { token } = await import('./auth')
  await token(page.request)
  const session = await (await page.request.get('/api/auth/get-session')).json()
  const { default: postgres } = await import('postgres')
  const sql = postgres(process.env.E2E_DATABASE_URL!, {
    max: 1,
    onnotice: () => {}
  })
  try {
    await sql`UPDATE auth_session SET created_at = now() - interval '2 hours' WHERE user_id = ${session.user.id}`
  } finally {
    await sql.end()
  }
  await page.goto('/profile')
  await page.getByRole('button', { name: /^add passkey$/i }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /^add passkey$/i }).click()
  await expect(
    dialog.getByRole('button', { name: /sign in again/i })
  ).toBeVisible()
  await page.screenshot({
    path: info.outputPath('passkey-reauthentication.png'),
    fullPage: true
  })
  // Signing in again starts with a sign-out, which clears any film draft.
  await page.evaluate(() =>
    localStorage.setItem(
      'listarr-draft',
      JSON.stringify({ name: 'Before', picks: [{ id: 438631, title: 'Dune' }] })
    )
  )
  await dialog.getByRole('button', { name: /sign in again/i }).click()
  await expect(page).toHaveURL(/\/auth\/sign-in\?/)
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('listarr-draft')))
    .toBeNull()
  await page
    .getByLabel('Email', { exact: true })
    .fill(process.env.E2E_USERNAME!)
  await page
    .getByLabel('Password', { exact: true })
    .fill(process.env.E2E_PASSWORD!)
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await expect(page).toHaveURL(process.env.APP_ORIGIN! + '/profile')
  await expect(
    page.getByRole('heading', { name: 'Your profile', exact: true })
  ).toBeVisible()
})
