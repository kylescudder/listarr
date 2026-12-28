import { test, expect } from './private-test'
import { showFilms } from './browse'
test.use({ trace: 'off' })
test('recovers from rate limiting and keeps text search independent of discovery filters', async ({
  page
}) => {
  await page.goto('/')
  await showFilms(page, 'rate-limited')
  await expect(page.getByRole('alert')).toContainText(
    'TMDB is busy. Try again shortly.'
  )
  await page.getByText('Discover by genre, year & rating').click()
  await page.getByLabel('Genre', { exact: true }).selectOption('878')
  await page.getByLabel('Release year').fill('2021')
  await page.getByLabel('Search TMDB').fill('space')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Interstellar', exact: true })
  ).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('retries a failed upstream search', async ({ page }, info) => {
  await page.goto('/')
  await showFilms(page)
  await showFilms(page, `retry-${info.project.name}`)
  await expect(page.getByRole('alert')).toContainText('TMDB could not load')
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Interstellar', exact: true })
  ).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
