import { test, expect } from 'bun:test'
import { handleApi } from '../src/server/api'
test('a Radarr custom list remains readable without a session and ignores duplicate IDs', async () => {
  const response = await handleApi(
    new Request('http://localhost/api/feed?ids=438631,157336,438631')
  )
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual([{ id: 157336 }, { id: 438631 }])
})
test('rejects malformed feeds rather than returning an empty list to Radarr', async () => {
  for (const ids of [
    '',
    '-1',
    '1.2',
    '1,0',
    'abc',
    Array.from({ length: 101 }, (_, i) => i + 1).join(',')
  ]) {
    const response = await handleApi(
      new Request(`http://localhost/api/feed?ids=${ids}`)
    )
    expect(response.status).toBe(400)
  }
})
test('browsing APIs refuse anonymous requests before validation or upstream calls', async () => {
  for (const path of [
    '/api/search?page=501',
    '/api/person/525',
    '/api/collection/1',
    '/api/company/1'
  ]) {
    expect(
      (await handleApi(new Request('http://localhost' + path))).status
    ).toBe(401)
  }
})
