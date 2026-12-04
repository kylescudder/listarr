import { expect, test } from './private-test'
test.use({ trace: 'off' })

// Desktop only (see playwright.config.ts): a phone has no hardware keyboard.
test('searches, picks films and closes dialogs from the keyboard', async ({
  page
}, info) => {
  await page.goto('/')
  const box = page.getByLabel('Search TMDB')
  await page.getByLabel('Look for').selectOption('movie')
  await box.fill('space')
  await box.press('Enter')
  await expect(
    page.getByRole('heading', { name: 'Results for “space”' })
  ).toBeVisible()

  // Space and Enter both toggle a film, and focus stays on its button.
  const pick = page.getByRole('button', { name: /^(Add|Remove) Dune$/ })
  await pick.focus()
  await page.keyboard.press('Space')
  await expect(pick).toHaveAccessibleName('Remove Dune')
  await expect(pick).toHaveAttribute('aria-pressed', 'true')
  await expect(pick).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(pick).toHaveAccessibleName('Add Dune')
  await expect(pick).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Your list 1' })).toBeVisible()

  // The list opens from the keyboard, takes focus, and Escape closes it and
  // returns focus to the button that opened it.
  const openList = page.getByRole('button', { name: /^Your list/ })
  await openList.focus()
  await page.keyboard.press('Enter')
  const drawer = page.getByRole('dialog', { name: 'Your list', exact: true })
  await expect(drawer).toBeVisible()
  await expect(
    drawer.getByRole('button', { name: 'Remove Dune from list' })
  ).toBeVisible()
  await expect(drawer.locator(':focus')).toHaveCount(1)
  await page.screenshot({
    path: info.outputPath('keyboard-list-open.png'),
    fullPage: true
  })
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(openList).toBeFocused()

  // The person dialog behaves the same way, and its credit checkboxes toggle
  // with Space.
  await page.getByLabel('Look for').selectOption('person')
  await box.fill('Nolan')
  await box.press('Enter')
  const addPerson = page.getByRole('button', {
    name: 'Add Christopher Nolan to Radarr'
  })
  await addPerson.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', {
    name: 'Add Christopher Nolan to Radarr'
  })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator(':focus')).toHaveCount(1)
  const acting = dialog.getByLabel('Acting', { exact: true })
  await expect(acting).not.toBeChecked()
  await acting.focus()
  await page.keyboard.press('Space')
  await expect(acting).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(addPerson).toBeFocused()
  // Closing the dialog added nothing: the person is still listed.
  await expect(
    page.getByRole('heading', { name: 'Christopher Nolan', exact: true })
  ).toBeVisible()
})
