import { test, expect } from '@playwright/test'

test('adds a person without choosing films and provides manual Radarr setup', async ({
  page
}, info) => {
  await page.goto('/')
  await page
    .getByRole('button', { name: 'Add Christopher Nolan to Radarr' })
    .click()
  const dialog = page.getByRole('dialog', {
    name: 'Add Christopher Nolan to Radarr'
  })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('TMDb person ID')).toHaveValue('525')
  await expect(dialog.getByLabel('Directing', { exact: true })).toBeChecked()
  await expect(dialog.getByLabel('Acting', { exact: true })).not.toBeChecked()
  await expect(dialog.getByText('TMDb Person', { exact: true })).toBeVisible()
  await dialog
    .getByRole('button', { name: 'Add person to Radarr', exact: true })
    .click()
  await expect(dialog.getByRole('status')).toContainText('Sign in')
  await expect(page.getByRole('button', { name: 'Your list 0' })).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('add-person.png'),
    fullPage: true
  })
  await dialog.getByRole('button', { name: 'Close person' }).click()
  await page
    .getByRole('button', { name: 'Christopher Nolan', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Add Christopher Nolan to Radarr' })
    .click()
  await expect(dialog).toBeVisible()
})
