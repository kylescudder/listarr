import { test, expect } from './private-test'
test.use({ trace: 'off' })

test('creates a person list on the first click using their department', async ({
  page
}, info) => {
  await page.goto('/')
  await page
    .getByLabel('Search TMDB')
    .fill(`Manual director ${info.project.name}`)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const request = page.waitForRequest(
    (r) => r.url().endsWith('/api/people') && r.method() === 'POST'
  )
  await page
    .getByRole('button', { name: 'Add Christopher Nolan to Radarr' })
    .click()
  expect((await request).postDataJSON()).toEqual({
    name: 'Christopher Nolan',
    personId: info.project.name === 'desktop' ? 990003 : 990004,
    credits: ['personCastDirector']
  })
  await expect(page.getByRole('status')).toContainText(
    'person list created in Radarr'
  )
  await expect(
    page.getByRole('button', { name: 'Added Christopher Nolan to Radarr' })
  ).toBeDisabled()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('person-list-created.png'),
    fullPage: true
  })
  await page.reload()
  await page
    .getByLabel('Search TMDB')
    .fill(`Manual director ${info.project.name}`)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Christopher Nolan', exact: true })
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Anne Hathaway', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Anne Hathaway', exact: true })
  ).toBeVisible()
})

test('hides existing person lists in popular people, search and later pages, and retries failed checks', async ({
  page
}, info) => {
  await page.goto('/')
  const hidden = page.getByRole('heading', {
    name: 'Robert Pattinson',
    exact: true
  })
  const available = page.getByRole('heading', {
    name: 'Christopher Nolan',
    exact: true
  })
  await expect(available).toBeVisible()
  await expect(hidden).toHaveCount(0)
  await expect(
    page.getByText('People already in Radarr are hidden.')
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Add Robert Pattinson to Radarr' })
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('Page 2 of 2', { exact: true })).toBeVisible()
  await expect(available).toBeVisible()
  await expect(hidden).toHaveCount(0)
  await page.getByLabel('Search TMDB').fill('Robert')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Results for “Robert”' })
  ).toBeVisible()
  await expect(available).toBeVisible()
  await expect(hidden).toHaveCount(0)
  await page.reload()
  await expect(available).toBeVisible()
  await expect(hidden).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('existing-person-hidden.png'),
    fullPage: true
  })

  await page.getByLabel('Search TMDB').fill(`people-check-${info.project.name}`)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(
    'Could not check people already in Radarr'
  )
  await expect(available).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('people-check-error.png'),
    fullPage: true
  })
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await expect(available).toBeVisible()
  await expect(hidden).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('people-check-recovered.png'),
    fullPage: true
  })
})

test('retries a failed person add from their profile using acting by default', async ({
  page
}, info) => {
  await page.goto('/')
  await page.getByLabel('Search TMDB').fill(`auto-person-${info.project.name}`)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page
    .getByRole('button', { name: 'Add Retry actor to Radarr', exact: true })
    .click()
  await expect(page.getByRole('alert')).toContainText(
    'Radarr rejected the request'
  )
  await expect(
    page.getByRole('button', { name: 'Add Retry actor to Radarr', exact: true })
  ).toBeEnabled()
  await expect(page.getByRole('status')).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('person-add-failed.png'),
    fullPage: true
  })
  await page.getByRole('button', { name: 'Retry actor', exact: true }).click()
  const post = page.waitForRequest(
    (r) => r.url().endsWith('/api/people') && r.method() === 'POST'
  )
  await page
    .getByRole('button', { name: 'Add Retry actor to Radarr', exact: true })
    .click()
  expect((await post).postDataJSON().credits).toEqual(['personCast'])
  await expect(page.getByRole('status')).toContainText(
    'person list created in Radarr'
  )
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(
    page.getByRole('button', {
      name: 'Added Retry actor to Radarr',
      exact: true
    })
  ).toBeDisabled()
  await page.screenshot({
    path: info.outputPath('person-profile-added.png'),
    fullPage: true
  })
  await page
    .getByRole('button', { name: 'Add Profile film to Radarr', exact: true })
    .click()
  await expect(page.getByRole('status')).toContainText(
    'Profile film added to Radarr'
  )
  await expect(
    page.getByRole('button', {
      name: 'Added Profile film to Radarr',
      exact: true
    })
  ).toBeDisabled()
  await page.screenshot({
    path: info.outputPath('profile-film-added.png'),
    fullPage: true
  })
})
