import { afterEach, expect, test } from 'bun:test'
import { handleApi } from '../src/server/api'

const realFetch = globalThis.fetch
const originalEnv = { ...process.env }
const movies = [
  { id: 10, title: 'Downloaded film' },
  { id: 20, title: 'Pending film' },
  { id: 30, title: 'New film' }
]
let library: unknown = [
  { id: 999, tmdbId: 10, hasFile: true, monitored: false },
  { id: 30, tmdbId: 20, hasFile: false, monitored: true }
]
function configure(failure?: 'http' | 'network') {
  process.env.TMDB_READ_TOKEN = 'test-tmdb'
  process.env.RADARR_URL = 'http://radarr.fixture/radarr/'
  process.env.RADARR_API_KEY = 'test-secret'
  globalThis.fetch = (async (input, init) => {
    const url = new URL(String(input))
    if (url.hostname === 'api.themoviedb.org') {
      if (url.pathname.includes('movie_credits'))
        return Response.json({ cast: movies, crew: movies })
      if (url.pathname.includes('/collection/'))
        return Response.json({ parts: movies })
      return Response.json({ results: movies, total_pages: 3 })
    }
    expect([
      'http://radarr.fixture/radarr/api/v3/movie',
      'http://radarr.fixture/radarr/api/v3/importlist'
    ]).toContain(url.href)
    expect(init?.headers).toMatchObject({ 'X-Api-Key': 'test-secret' })
    if (failure === 'network') throw new Error('Connection refused')
    return Response.json(library, { status: failure === 'http' ? 401 : 200 })
  }) as typeof fetch
}
afterEach(() => {
  globalThis.fetch = realFetch
  process.env = { ...originalEnv }
  library = [
    { id: 999, tmdbId: 10, hasFile: true, monitored: false },
    { id: 30, tmdbId: 20, hasFile: false, monitored: true }
  ]
})
const request = (path: string) =>
  handleApi(new Request(`http://localhost${path}`))

test('hides every existing Radarr TMDB ID across movie browsing without sign-in', async () => {
  configure()
  for (const path of [
    '/api/search',
    '/api/search?q=film&page=2',
    '/api/person/1',
    '/api/collection/2'
  ]) {
    const response = await request(path)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect((await response.json()).results).toEqual([movies[2]])
  }
})
test('refreshes library membership and preserves TMDB pagination on empty pages', async () => {
  configure()
  expect((await (await request('/api/search')).json()).results).toEqual([
    movies[2]
  ])
  library = movies.map((movie) => ({ tmdbId: movie.id }))
  expect(await (await request('/api/search')).json()).toMatchObject({
    results: [],
    total_pages: 3,
    radarrFiltered: true
  })
  library = []
  expect((await (await request('/api/search')).json()).results).toEqual(movies)
})
test('browses without Radarr when both credentials are absent and leaves person results alone', async () => {
  configure('network')
  delete process.env.RADARR_URL
  delete process.env.RADARR_API_KEY
  expect(await (await request('/api/search')).json()).toMatchObject({
    results: movies,
    radarrFiltered: false
  })
  expect((await request('/api/search?kind=person&q=person')).status).toBe(200)
})
test('shows a retryable error for rejected, unreachable, malformed or incomplete Radarr connections', async () => {
  for (const failure of ['http', 'network', undefined] as const) {
    configure(failure)
    library = { error: 'Unexpected response' }
    const response = await request('/api/search')
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({
      error:
        'Could not check films already in Radarr. Check RADARR_URL and RADARR_API_KEY, then try again.'
    })
  }
  configure()
  delete process.env.RADARR_API_KEY
  expect((await request('/api/search')).status).toBe(502)
})

test('hides people already in TMDb Person import lists by ID regardless of name, credits or enabled state', async () => {
  configure()
  const upstream = globalThis.fetch
  let lists: unknown = [
    {
      name: 'RPatz',
      implementation: 'TMDbPersonImport',
      enabled: true,
      fields: [
        { name: 'personId', value: '10' },
        { name: 'personCast', value: true }
      ]
    },
    {
      implementation: 'TMDbPersonImport',
      enabled: false,
      fields: [{ name: 'personId', value: 20 }]
    },
    {
      implementation: 'RadarrListImport',
      fields: [{ name: 'personId', value: 30 }]
    }
  ]
  globalThis.fetch = (async (input, init) => {
    if (String(input).endsWith('/api/v3/importlist')) {
      expect(init?.headers).toMatchObject({ 'X-Api-Key': 'test-secret' })
      return Response.json(lists)
    }
    return upstream(input, init)
  }) as typeof fetch
  for (const path of [
    '/api/search?kind=person',
    '/api/search?kind=person&q=Robert&page=2'
  ]) {
    const response = await request(path)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toMatchObject({
      results: [movies[2]],
      total_pages: 3,
      radarrFiltered: true
    })
  }
  lists = []
  expect(
    (await (await request('/api/search?kind=person')).json()).results
  ).toEqual(movies)
  lists = movies.map((movie) => ({
    implementation: 'TMDbPersonImport',
    fields: [{ name: 'personId', value: movie.id }]
  }))
  expect(await (await request('/api/search?kind=person')).json()).toMatchObject(
    { results: [], total_pages: 3 }
  )
})

test('person browsing reports retryable Radarr errors instead of showing unfiltered people', async () => {
  for (const failure of ['http', 'network', undefined] as const) {
    configure(failure)
    // This fixture supplies movie-shaped data instead of import lists.
    const response = await request('/api/search?kind=person')
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({
      error:
        'Could not check people already in Radarr. Check RADARR_URL and RADARR_API_KEY, then try again.'
    })
  }
  configure()
  delete process.env.RADARR_API_KEY
  expect((await request('/api/search?kind=person')).status).toBe(502)
})
