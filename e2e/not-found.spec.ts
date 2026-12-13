import { test, expect } from './private-test'

// Signed-out visitors to unknown URLs are sent to sign-in (access.spec.ts).
test('an unknown URL shows a member the 404 page, with a way back to the directory', async ({
  page
}, info) => {
  const response = await page.goto('/no-such-page')
  expect(response?.status()).toBe(404)
  await expect(
    page.getByRole('heading', { name: 'This page doesn’t exist', level: 1 })
  ).toBeVisible()
  await page.screenshot({
    path: info.outputPath('not-found.png'),
    fullPage: true
  })
  await page.getByRole('link', { name: 'Back to the directory' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(
    page.getByRole('heading', { name: 'People to explore', exact: true })
  ).toBeVisible()
})
