import { expect, test } from './private-test'
test.use({ trace: 'off' })
const rejected =
  'Radarr rejected the request. Check its connection, list URL, quality profile and root folder.'

// Legacy custom-list API stays compatible even though the draft UI is gone.
test('retries a rejected legacy list and returns the existing list on repeat', async ({
  request
}, info) => {
  const { token } = await import('./auth')
  const headers = {
    Origin: process.env.APP_ORIGIN!,
    Cookie: await token(request)
  }
  const id = info.project.name === 'desktop' ? 880011 : 880012
  const data = { name: `Flaky programme ${info.project.name}`, ids: [id] }
  const failed = await request.post('/api/lists', { headers, data })
  expect(failed.status()).toBe(502)
  expect((await failed.json()).error).toBe(rejected)
  const recovered = await request.post('/api/lists', { headers, data })
  expect(recovered.status()).toBe(200)
  const list = await recovered.json()
  expect(list.existing).toBe(false)
  expect(await (await request.get(list.url)).json()).toEqual([{ id }])
  const repeated = await request.post('/api/lists', { headers, data })
  expect(await repeated.json()).toEqual({ ...list, existing: true })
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
  const add = page.getByRole('button', {
    name: 'Add Christopher Nolan to Radarr'
  })
  await expect(page.getByRole('alert')).toHaveText(
    `Christopher Nolan: ${rejected}`
  )
  await expect(add).toBeEnabled()
  await page.screenshot({
    path: info.outputPath('radarr-person-rejected.png'),
    fullPage: true
  })
  await add.click()
  await expect(page.getByRole('status')).toHaveText(
    'Christopher Nolan: person list created in Radarr. Films will be added on its next list sync; automatic search is off.'
  )
  await expect(
    page.getByRole('button', { name: 'Added Christopher Nolan to Radarr' })
  ).toBeDisabled()
  await search()
  await expect(nolan).toHaveCount(0)

  // Radarr now has their import list, so they stay hidden after a reload.
  await page.reload()
  await search()
  await expect(
    page.getByRole('heading', { name: 'Anne Hathaway', exact: true })
  ).toBeVisible()
  await expect(nolan).toHaveCount(0)
})
