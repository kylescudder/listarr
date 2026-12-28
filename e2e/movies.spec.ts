import { test, expect } from './private-test'
import { showFilms } from './browse'
import { token, sessionIssuedBeforeRemoval } from './auth'
test.use({ trace: 'off' })

test('adds an individual film immediately and hides it after reload', async ({
  page
}, info) => {
  await page.goto('/')
  // Saved drafts must never be mistaken for confirmed membership or submitted automatically.
  await page.evaluate(() =>
    localStorage.setItem(
      'listarr-draft',
      JSON.stringify({
        name: 'Old draft',
        picks: [
          { id: 980011, title: 'Immediate film' },
          { id: 980021, title: 'Immediate film' }
        ]
      })
    )
  )
  await page.reload()
  await showFilms(page, `direct-${info.project.name}`)
  const add = page.getByRole('button', {
    name: 'Add Immediate film to Radarr',
    exact: true
  })
  await expect(add).toHaveText('+')
  const posts: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST') posts.push(new URL(r.url()).pathname)
  })
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/movies') && r.request().method() === 'POST'
  )
  await add.click()
  expect((await response).status()).toBe(200)
  await expect(page.getByRole('status')).toContainText(
    'Immediate film added to Radarr'
  )
  const confirmed = page.getByRole('button', {
    name: 'Added Immediate film to Radarr',
    exact: true
  })
  await expect(confirmed).toBeDisabled()
  await expect(confirmed).toHaveText('✓')
  expect(posts).toEqual(['/api/movies'])
  await confirmed.scrollIntoViewIfNeeded()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('film-added.png'),
    fullPage: true
  })
  await page.reload()
  await showFilms(page, `direct-${info.project.name}`)
  await expect(
    page.getByRole('heading', { name: 'Immediate film', exact: true })
  ).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'Retry film', exact: true })
  ).toBeVisible()
})

test('keeps an unsuccessful film add retryable and never shows a success check early', async ({
  page
}, info) => {
  await page.goto('/')
  await showFilms(page, `direct-${info.project.name}`)
  const add = page.getByRole('button', {
    name: 'Add Retry film to Radarr',
    exact: true
  })
  // Hold the browser request to assert the real pending state before Radarr responds.
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    '**/api/movies',
    async (route) => {
      await gate
      await route.continue()
    },
    { times: 1 }
  )
  await add.click()
  await expect(add).toBeDisabled()
  await expect(add).toHaveAttribute('aria-busy', 'true')
  await expect(add).not.toHaveText('✓')
  await expect(page.getByRole('status')).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('film-add-pending.png'),
    fullPage: true
  })
  release()
  await expect(page.getByRole('alert')).toContainText(
    'Radarr rejected the request'
  )
  await expect(add).toBeEnabled()
  await expect(add).toHaveText('+')
  await page.screenshot({
    path: info.outputPath('film-add-failed.png'),
    fullPage: true
  })
  await add.click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText(
    'Retry film added to Radarr'
  )
  await expect(
    page.getByRole('button', {
      name: 'Added Retry film to Radarr',
      exact: true
    })
  ).toBeDisabled()
  await page.screenshot({
    path: info.outputPath('film-add-recovered.png'),
    fullPage: true
  })
})

test('protects direct film writes and deduplicates concurrent requests', async ({
  request
}, info) => {
  const headers = {
    Origin: process.env.APP_ORIGIN!,
    Cookie: await token(request)
  }
  const data = { tmdbId: info.project.name === 'desktop' ? 980031 : 980041 }
  for (const cookie of ['', 'listarr-auth.session_token=invalid']) {
    expect(
      (
        await request.post('/api/movies', {
          data,
          headers: { ...headers, Cookie: cookie }
        })
      ).status()
    ).toBe(401)
  }
  expect(
    (
      await request.post('/api/movies', {
        data,
        headers: { ...headers, Cookie: sessionIssuedBeforeRemoval() }
      })
    ).status()
  ).toBe(403)
  expect(
    (
      await request.post('/api/movies', {
        data,
        headers: { ...headers, Origin: 'https://evil.example' }
      })
    ).status()
  ).toBe(403)
  for (const invalid of [
    { tmdbId: -1 },
    { tmdbId: '438631' },
    { tmdbId: 1.5 },
    {}
  ]) {
    expect(
      (await request.post('/api/movies', { data: invalid, headers })).status()
    ).toBe(400)
  }
  const malformed = await request.post('/api/movies', {
    data: { tmdbId: 980003 },
    headers
  })
  expect(malformed.status()).toBe(502)
  const results = await Promise.all(
    [1, 2].map(async () => {
      const response = await request.post('/api/movies', {
        data: {
          ...data,
          qualityProfileId: 999,
          rootFolderPath: '/attacker',
          title: 'Client title',
          addOptions: { searchForMovie: true }
        },
        headers
      })
      expect(response.status()).toBe(200)
      return response.json()
    })
  )
  expect(results.map((r) => r.existing).sort()).toEqual([false, true])
  expect(results[0].id).toBe(results[1].id)
  const existing = await request.post('/api/movies', { data, headers })
  expect(await existing.json()).toEqual({ ...results[0], existing: true })
})
