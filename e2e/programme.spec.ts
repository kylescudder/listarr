import { test, expect } from './private-test'
test.use({ trace: 'off' })
test('builds a programme, restores the draft and creates a fixed Radarr list', async ({
  page,
  request
}, info) => {
  // Each viewport picks its own films, so each creates a new Radarr list.
  const [keep, keepId] =
    info.project.name === 'desktop'
      ? ['Interstellar', 157336]
      : ['Dune', 438631]
  const ids = [keepId, 872585].sort((a, b) => a - b)
  const name = `Space season ${info.project.name}`
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Christopher Nolan', exact: true })
  ).toBeVisible()
  await page.getByLabel('Look for').selectOption('movie')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Dune', exact: true })
  ).toBeVisible()
  await page.getByLabel('Search TMDB').fill('space')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Results for “space”' })
  ).toBeVisible()
  await page.getByRole('button', { name: `Add ${keep}`, exact: true }).click()
  await page
    .getByRole('button', { name: 'Add Oppenheimer', exact: true })
    .click()
  await expect(page.getByRole('button', { name: 'Your list 2' })).toBeVisible()
  await page.getByRole('button', { name: /^Your list/ }).click()
  await page.getByLabel('List name').fill(name)
  await page.reload()
  await page.getByRole('button', { name: /^Your list/ }).click()
  await expect(page.getByLabel('List name')).toHaveValue(name)
  await expect(
    page.getByRole('button', { name: 'Remove Oppenheimer from list' })
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Create list in Radarr', exact: true })
    .click()
  await expect(page.getByRole('status')).toHaveText(
    'List created in Radarr. Films will be added on its next list sync; automatic search is off.'
  )
  const listUrl = page.getByLabel('List URL', { exact: true })
  const url = `${process.env.APP_ORIGIN}/api/feed?ids=${ids.join(',')}`
  await expect(listUrl).toHaveValue(url)
  expect(await (await request.get(url)).json()).toEqual(
    ids.map((id) => ({ id }))
  )
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('programme.png'),
    fullPage: true
  })
  // Editing the draft afterwards leaves the Radarr list's films unchanged.
  await page
    .getByRole('button', { name: 'Remove Oppenheimer from list' })
    .click()
  await expect(listUrl).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Your list 1' })).toBeVisible()
  expect(await (await request.get(url)).json()).toEqual(
    ids.map((id) => ({ id }))
  )
})
test('explores people and collections, paginates and applies discovery filters', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Christopher Nolan', exact: true })
  ).toBeVisible()
  await page.getByLabel('Look for').selectOption('movie')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Dune', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('Page 2 of 2')).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Arrival', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Next', exact: true })
  ).toBeDisabled()
  await page.getByRole('button', { name: 'Previous', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Dune', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Previous', exact: true })
  ).toBeDisabled()
  await page.getByLabel('Look for').selectOption('person')
  await page.getByLabel('Search TMDB').fill('Nolan')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Christopher Nolan', exact: true })
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Christopher Nolan', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Interstellar', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Interstellar', exact: true })
  ).toHaveCount(1)
  await expect(
    page.getByRole('heading', { name: 'Oppenheimer', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Adult excluded', exact: true })
  ).toHaveCount(0)
  await page.getByLabel('Look for').selectOption('collection')
  await page.getByLabel('Search TMDB').fill('Dune')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Dune Collection', exact: true })
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Dune Collection', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Dune', exact: true })
  ).toBeVisible()
  await page.getByLabel('Look for').selectOption('movie')
  await page.getByLabel('Search TMDB').fill('')
  await page.getByText('Discover by genre, year & rating').click()
  await page.getByLabel('Genre', { exact: true }).selectOption('878')
  await page.getByLabel('Release year').fill('2021')
  await page.getByLabel('Sort by').selectOption('vote_average.desc')
  const request = page.waitForRequest(
    (r) => r.url().includes('/api/search') && r.url().includes('genre=878')
  )
  await page
    .getByRole('button', { name: 'Discover films', exact: true })
    .click()
  expect((await request).url()).toContain('year=2021')
  await expect(
    page.getByRole('heading', { name: 'Discover films' })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Dune', exact: true })
  ).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await expect
    .poll(() =>
      page
        .locator('.films img')
        .evaluateAll((images) =>
          images.every((image) => (image as HTMLImageElement).complete)
        )
    )
    .toBe(true)
  await page.screenshot({
    path: info.outputPath('discovery.png'),
    fullPage: true
  })
})
test('shows no results and upstream failures from TMDB', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Christopher Nolan', exact: true })
  ).toBeVisible()
  await page.getByLabel('Look for').selectOption('movie')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByLabel('Search TMDB').fill('missing')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'No results found' })
  ).toBeVisible()
  await page.getByLabel('Search TMDB').fill('unavailable')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('TMDB could not load')
  await page.screenshot({
    path: info.outputPath('upstream-failure.png'),
    fullPage: true
  })
})
test('starts with people, filters a filmography by credit and browses studio films', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.getByLabel('Look for')).toHaveValue('person')
  await expect(
    page.getByRole('heading', { name: 'Christopher Nolan', exact: true })
  ).toBeVisible()
  await page.locator('.headshot img').evaluateAll(async (images) => {
    await Promise.all(
      images.map((image) => (image as HTMLImageElement).decode())
    )
  })
  await page.screenshot({
    path: info.outputPath('people-directory.png'),
    fullPage: true
  })
  await page
    .getByRole('button', { name: 'Christopher Nolan', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Christopher Nolan', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Directing', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Interstellar', exact: true })
  ).toHaveCount(1)
  await expect(
    page.getByRole('heading', { name: 'Oppenheimer', exact: true })
  ).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('directing-credits.png'),
    fullPage: true
  })
  await page.getByRole('button', { name: 'Acting', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Dune', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Interstellar', exact: true })
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Add Dune', exact: true }).click()
  await page.screenshot({
    path: info.outputPath('acting-credits.png'),
    fullPage: true
  })
  await page.getByRole('button', { name: 'Back to results' }).click()
  await expect(
    page.getByRole('heading', { name: 'People to explore', exact: true })
  ).toBeVisible()
  await page.getByLabel('Look for').selectOption('company')
  await page.getByLabel('Search TMDB').fill('A24')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'A24', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'A24', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Dune', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('Page 2 of 2')).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('studio-films.png'),
    fullPage: true
  })
})

test('returns from a profile to the same page of results', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('Page 2 of 2')).toBeVisible()
  await page
    .getByRole('button', { name: 'Christopher Nolan', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Interstellar', exact: true })
  ).toBeVisible()
  // An unsubmitted edit to the search box must not replace the results.
  await page.getByLabel('Search TMDB').fill('unavailable')
  const request = page.waitForRequest((r) => r.url().includes('/api/search'))
  await page.getByRole('button', { name: 'Back to results' }).click()
  expect((await request).url()).toContain('page=2')
  await expect(page.getByText('Page 2 of 2')).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'People to explore', exact: true })
  ).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
