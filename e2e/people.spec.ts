import { test, expect } from './private-test'
test.use({ trace: 'off' })

test('adds a person without choosing films and provides manual Radarr setup', async ({
  page
}, info) => {
  await page.goto('/')
  await page
    .getByLabel('Search TMDB')
    .fill(`Manual director ${info.project.name}`)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page
    .getByRole('button', { name: 'Add Christopher Nolan to Radarr' })
    .click()
  const dialog = page.getByRole('dialog', {
    name: 'Add Christopher Nolan to Radarr'
  })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('TMDb person ID')).toHaveValue(
    info.project.name === 'desktop' ? '990003' : '990004'
  )
  await expect(dialog.getByLabel('Directing', { exact: true })).toBeChecked()
  await expect(dialog.getByLabel('Acting', { exact: true })).not.toBeChecked()
  await expect(dialog.getByText('TMDb Person', { exact: true })).toBeVisible()
  await dialog
    .getByRole('button', { name: 'Add person to Radarr', exact: true })
    .click()
  await expect(dialog.getByRole('status')).toHaveText(
    'Person added to Radarr. Their films will be added on its next list sync; automatic search is off.'
  )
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
  await page.getByRole('button', { name: 'Anne Hathaway', exact: true }).click()
  await page
    .getByRole('button', { name: 'Add Anne Hathaway to Radarr' })
    .click()
  await expect(
    page.getByRole('dialog', { name: 'Add Anne Hathaway to Radarr' })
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
