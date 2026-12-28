import { expect, test } from './private-test'
test.use({ trace: 'off' })

test('searches and adds films and people directly from the keyboard', async ({
  page
}, info) => {
  await page.goto('/')
  const box = page.getByLabel('Search TMDB')
  await page.getByLabel('Look for').selectOption('movie')
  await box.fill('keyboard')
  await box.press('Enter')
  await expect(
    page.getByRole('heading', { name: 'Results for “keyboard”' })
  ).toBeVisible()
  const add = page.getByRole('button', { name: 'Add Keyboard film to Radarr' })
  await add.focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('status')).toContainText(
    'Keyboard film added to Radarr'
  )
  await expect(
    page.getByRole('button', { name: 'Added Keyboard film to Radarr' })
  ).toBeDisabled()
  await page.screenshot({
    path: info.outputPath('keyboard-film-added.png'),
    fullPage: true
  })
  await page.getByLabel('Look for').selectOption('person')
  await box.fill('Keyboard director desktop')
  await box.press('Enter')
  const person = page.getByRole('button', {
    name: 'Add Christopher Nolan to Radarr'
  })
  await person.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toContainText(
    'person list created in Radarr'
  )
  await expect(
    page.getByRole('button', { name: 'Added Christopher Nolan to Radarr' })
  ).toBeDisabled()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('keyboard-person-added.png'),
    fullPage: true
  })
})
