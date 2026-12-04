import { expect, test } from './private-test'
import { openList, showFilms } from './browse'
test.use({ trace: 'off' })

const rejected =
  'Radarr rejected the request. Check its connection, list URL, quality profile and root folder.'

// The fixture Radarr rejects the first import for each "Flaky" ID and accepts
// the next, and each viewport uses its own IDs, so every message is exact.
test('creates a list in Radarr after a rejected attempt, keeps the draft and reports the repeat', async ({
  page
}, info) => {
  const id = info.project.name === 'desktop' ? 880011 : 880012
  const name = `Flaky programme ${info.project.name}`
  await page.goto('/')
  await showFilms(page, `flaky-${info.project.name}`)
  await page
    .getByRole('button', { name: 'Add Flaky film', exact: true })
    .click()
  await openList(page)
  await page.getByLabel('List name').fill(name)
  const drawer = page.getByRole('dialog', { name: 'Your list', exact: true })
  const create = drawer.getByRole('button', {
    name: 'Create list in Radarr',
    exact: true
  })
  const status = drawer.getByRole('status')
  const listUrl = drawer.getByLabel('List URL', { exact: true })

  await create.click()
  await expect(status).toHaveText(rejected)
  await expect(listUrl).toHaveCount(0)
  await expect(create).toBeEnabled()
  await page.screenshot({
    path: info.outputPath('radarr-list-rejected.png'),
    fullPage: true
  })

  // The draft survives the failure and a reload.
  await page.reload()
  await openList(page)
  await expect(page.getByLabel('List name')).toHaveValue(name)
  await expect(
    page.getByRole('button', { name: 'Remove Flaky film from list' })
  ).toBeVisible()

  await create.click()
  await expect(status).toHaveText(
    'List created in Radarr. Films will be added on its next list sync; automatic search is off.'
  )
  await expect(listUrl).toHaveValue(
    `${process.env.APP_ORIGIN}/api/feed?ids=${id}`
  )
  expect(
    await (await page.request.get(await listUrl.inputValue())).json()
  ).toEqual([{ id }])
  await page.screenshot({
    path: info.outputPath('radarr-list-created.png'),
    fullPage: true
  })

  await create.click()
  await expect(status).toHaveText('This list is already in Radarr.')
  await expect(listUrl).toHaveValue(
    `${process.env.APP_ORIGIN}/api/feed?ids=${id}`
  )
})

test('adds a person to Radarr after a rejected attempt and then hides them', async ({
  page
}, info) => {
  const query = `Flaky director ${info.project.name}`
  const search = async () => {
    await page.getByLabel('Search TMDB').fill(query)
    await page.getByRole('button', { name: 'Search', exact: true }).click()
  }
  const nolan = page.getByRole('heading', {
    name: 'Christopher Nolan',
    exact: true
  })
  await page.goto('/')
  await search()
  await expect(nolan).toBeVisible()
  await page
    .getByRole('button', { name: 'Add Christopher Nolan to Radarr' })
    .click()
  const dialog = page.getByRole('dialog', {
    name: 'Add Christopher Nolan to Radarr'
  })
  const add = dialog.getByRole('button', {
    name: 'Add person to Radarr',
    exact: true
  })

  await add.click()
  await expect(dialog.getByRole('status')).toHaveText(rejected)
  await expect(dialog).toBeVisible()
  await expect(add).toBeEnabled()
  await page.screenshot({
    path: info.outputPath('radarr-person-rejected.png'),
    fullPage: true
  })

  await add.click()
  await expect(dialog.getByRole('status')).toHaveText(
    'Person added to Radarr. Their films will be added on its next list sync; automatic search is off.'
  )
  await expect(
    dialog.getByRole('button', { name: 'Added to Radarr', exact: true })
  ).toBeDisabled()
  await dialog.getByRole('button', { name: 'Close person' }).click()
  await expect(nolan).toHaveCount(0)

  // Radarr now has their import list, so they stay hidden after a reload.
  await page.reload()
  await search()
  await expect(
    page.getByRole('heading', { name: 'Anne Hathaway', exact: true })
  ).toBeVisible()
  await expect(nolan).toHaveCount(0)
})
