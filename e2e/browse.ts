import type { Page } from '@playwright/test'

/** The directory opens on people; switch to film search. */
export async function showFilms(page: Page, query = '') {
  await page.getByLabel('Look for').selectOption('movie')
  await page.getByLabel('Search TMDB').fill(query)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
}
