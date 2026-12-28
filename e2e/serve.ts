export {}
// Replace external services only in the test process. Production has no fixture mode.
const realFetch = globalThis.fetch
const films = [
  {
    id: 438631,
    title: 'Dune',
    release_date: '2021-09-15',
    vote_average: 7.8,
    poster_path: null
  },
  {
    id: 157336,
    title: 'Interstellar',
    release_date: '2014-11-05',
    vote_average: 8.5,
    poster_path: null
  },
  {
    id: 872585,
    title: 'Oppenheimer',
    release_date: '2023-07-19',
    vote_average: 8.1,
    poster_path: null
  }
]
const owned = { id: 900001, title: 'Already in Radarr', poster_path: null }
const arrival = { id: 329865, title: 'Arrival', release_date: '2016-11-10' }
const limits = Array.from({ length: 101 }, (_, i) => ({
  id: i + 1,
  title: `Limit film ${i + 1}`
}))
const library = [{ id: 1, tmdbId: owned.id, hasFile: false, monitored: true }]
const directFilms = (project: string) => [
  {
    id: project === 'desktop' ? 980011 : 980021,
    title: 'Immediate film',
    release_date: '2026-01-01'
  },
  {
    id: project === 'desktop' ? 980012 : 980022,
    title: 'Retry film',
    release_date: '2026-01-01'
  }
]
const failedOnce = new Set<string>()
let rejectPeopleCheck = false
// Each viewport gets its own IDs so state in this shared fixture never makes
// one project's assertions depend on whether the other has already run.
const projectId = (query: string, [desktop, mobile]: [number, number]) =>
  query.endsWith('desktop') ? desktop : mobile
const directorIds: Record<string, [number, number]> = {
  'New director': [990001, 990002],
  'Keyboard director': [990021, 990022],
  'Manual director': [990003, 990004],
  'Flaky director': [990005, 990006]
}
// Radarr rejects the first list or person import for these IDs, then accepts
// a retry, to exercise recovery in the browser.
const flakyFilmIds: [number, number] = [880011, 880012]
const flakyIds = new Set([
  ...flakyFilmIds.map(String),
  ...directorIds['Flaky director'].map(String)
])
const lists: Record<string, unknown>[] = [
  {
    id: 1,
    name: 'RPatz',
    implementation: 'TMDbPersonImport',
    enabled: true,
    fields: [
      { name: 'personId', value: '11288' },
      { name: 'personCast', value: true }
    ]
  }
]
globalThis.fetch = (async (
  input: Parameters<typeof fetch>[0],
  init?: RequestInit
) => {
  const url = new URL(
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url
  )
  if (url.hostname === 'api.themoviedb.org') {
    const queryKey = url.searchParams.get('query') || ''
    if (queryKey === 'keyboard')
      return Response.json({
        results: [{ id: 980061, title: 'Keyboard film' }],
        total_pages: 1
      })
    if (queryKey.startsWith('auto-person-'))
      return Response.json({
        results: [
          {
            id: queryKey.endsWith('desktop') ? 990011 : 990012,
            name: 'Retry actor',
            known_for_department: 'Acting'
          }
        ],
        total_pages: 1
      })
    if (queryKey.startsWith('direct-'))
      return Response.json({
        results: directFilms(queryKey.slice(7)),
        total_pages: 1
      })
    if (queryKey.startsWith('people-check-') && !failedOnce.has(queryKey)) {
      failedOnce.add(queryKey)
      rejectPeopleCheck = true
    }
    if (queryKey.startsWith('retry-') && !failedOnce.has(queryKey)) {
      failedOnce.add(queryKey)
      return Response.json({}, { status: 503 })
    }
    if (url.searchParams.get('query') === 'unavailable')
      return Response.json({ error: 'upstream unavailable' }, { status: 503 })
    if (
      url.pathname.includes('/search/person') ||
      url.pathname.includes('/person/popular')
    )
      return Response.json({
        results: [
          {
            id: 11288,
            name: 'Robert Pattinson',
            known_for_department: 'Acting',
            known_for: [films[0]]
          },
          {
            id: (() => {
              const prefix = Object.keys(directorIds).find((key) =>
                queryKey.startsWith(key)
              )
              return prefix ? projectId(queryKey, directorIds[prefix]) : 525
            })(),
            name: 'Christopher Nolan',
            known_for_department: 'Directing',
            profile_path: '/xuAIuYSmsUzKlUMBFGVZaWsY3DZ.jpg',
            known_for: [films[1], films[2]]
          },
          {
            id: 3894,
            name: 'Christian Bale',
            known_for_department: 'Acting',
            known_for: [films[0]]
          },
          {
            id: 1813,
            name: 'Anne Hathaway',
            known_for_department: 'Acting',
            profile_path: '/s6tflSD20MGz04ZR2R1lZvhmC4Y.jpg',
            known_for: [films[1]]
          },
          {
            id: 83002,
            name: 'Jessica Chastain',
            known_for_department: 'Acting',
            profile_path: '/lodMzLKSdrPcBry6TdoDsMN3Vge.jpg',
            known_for: [films[1]]
          },
          {
            id: 73968,
            name: 'Henry Cavill',
            known_for_department: 'Acting',
            profile_path: '/dgTD7Q9owL3DyX9uYoSX9KZeUUz.jpg',
            known_for: [films[0]]
          },
          {
            id: 1136406,
            name: 'Tom Holland',
            known_for_department: 'Acting',
            profile_path: '/tH8bNDcjiS399DlcnC5oubxNh23.jpg',
            known_for: [films[0]]
          },
          {
            id: 825,
            name: 'Stacy Keach',
            known_for_department: 'Acting',
            profile_path: '/gtYepb7Vu9bXcdZ62PXm56KalNl.jpg',
            known_for: [films[2]]
          },
          {
            id: 1238316,
            name: 'Johnny Flynn',
            known_for_department: 'Acting',
            profile_path: '/tS3HIDFJbD8uSLAvaxZfrPc3aM0.jpg',
            known_for: [films[0]]
          },
          {
            id: 15556,
            name: 'Kathleen Robertson',
            known_for_department: 'Acting',
            profile_path: '/nGaey63oyvcZWXFEwaihGP2YryY.jpg',
            known_for: [films[2]]
          },
          {
            id: 52866,
            name: 'Agnez Mo',
            known_for_department: 'Acting',
            profile_path: '/7GuBJxf5szQRCKLk3iG2ztfCo39.jpg',
            known_for: [films[0]]
          }
        ],
        total_pages: 2
      })
    if (url.pathname.includes('/search/collection'))
      return Response.json({
        results: [
          { id: 726871, name: 'Dune Collection' },
          { id: 726872, name: 'Owned Collection' }
        ],
        total_pages: 1
      })
    if (url.pathname.includes('/search/company'))
      return Response.json({
        results: [{ id: 41077, name: 'A24' }],
        total_pages: 1
      })
    if (/\/person\/(990011|990012)\/movie_credits$/.test(url.pathname))
      return Response.json({
        cast: [
          {
            id: url.pathname.includes('990011') ? 980051 : 980052,
            title: 'Profile film',
            release_date: '2026-01-01'
          }
        ],
        crew: []
      })
    if (url.pathname.includes('/movie_credits'))
      return Response.json({
        cast: [
          films[0],
          owned,
          { id: 999, title: 'Adult excluded', adult: true }
        ],
        crew: [
          { ...films[1], job: 'Director' },
          { ...films[2], job: 'Producer' },
          { ...films[1], job: 'Director' }
        ]
      })
    if (url.pathname.includes('/collection/'))
      return Response.json({
        parts: url.pathname.endsWith('/726872') ? [owned] : [owned, films[0]]
      })
    const query = url.searchParams.get('query')
    const page = Number(url.searchParams.get('page') || 1)
    if (query === 'rate-limited') return Response.json({}, { status: 429 })
    if (query?.startsWith('flaky-'))
      return Response.json({
        results: [
          {
            id: projectId(query, flakyFilmIds),
            title: 'Flaky film',
            release_date: '2020-01-01',
            poster_path: null
          }
        ],
        total_pages: 1
      })
    if (query === 'limit')
      return Response.json({
        results: limits.slice((page - 1) * 100, page * 100),
        total_pages: 2
      })
    if (
      url.pathname === '/3/discover/movie' &&
      url.searchParams.get('with_genres')
    ) {
      return Response.json({
        results:
          url.searchParams.get('with_genres') === '878' &&
          url.searchParams.get('primary_release_year') === '2021' &&
          url.searchParams.get('sort_by') === 'vote_average.desc'
            ? [films[0]]
            : [],
        total_pages: 1
      })
    }
    // Text search must not accidentally forward discovery-only filters.
    if (
      query &&
      ['with_genres', 'primary_release_year', 'sort_by'].some((key) =>
        url.searchParams.has(key)
      )
    )
      return Response.json({}, { status: 400 })
    return Response.json({
      results:
        query === 'missing'
          ? []
          : page === 2
            ? [owned, arrival]
            : [...films, owned],
      total_pages: query === 'missing' ? 1 : 2,
      total_results: 4
    })
  }
  if (url.hostname === 'radarr.fixture') {
    if (new Headers(init?.headers).get('X-Api-Key') !== 'fixture-only')
      return Response.json({}, { status: 401 })
    const route = `${init?.method || 'GET'} ${url.pathname}`

    if (
      url.pathname === '/api/v3/importlist' &&
      !init?.method &&
      rejectPeopleCheck
    ) {
      rejectPeopleCheck = false
      return Response.json({}, { status: 503 })
    }
    if (url.pathname === '/api/v3/movie/lookup/tmdb') {
      const tmdbId = Number(url.searchParams.get('tmdbId'))
      return Response.json({
        tmdbId: tmdbId === 980003 ? 999 : tmdbId,
        title: 'Radarr title',
        titleSlug: `radarr-title-${tmdbId}`,
        year: 2026,
        images: []
      })
    }
    if (url.pathname === '/api/v3/movie') {
      if (new Headers(init?.headers).get('X-Api-Key') !== 'fixture-only')
        return Response.json({}, { status: 401 })
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        if (
          body.title !== 'Radarr title' ||
          body.titleSlug !== `radarr-title-${body.tmdbId}` ||
          body.qualityProfileId !== 1 ||
          body.rootFolderPath !== '/movies' ||
          body.monitored !== true ||
          body.minimumAvailability !== 'released' ||
          body.addOptions?.searchForMovie !== false ||
          body.addOptions?.monitor !== 'movieOnly' ||
          body.year !== 2026 ||
          body.path !== undefined
        )
          return Response.json(
            { error: 'Invalid direct movie contract' },
            { status: 400 }
          )
        if (
          [980012, 980022].includes(body.tmdbId) &&
          !failedOnce.has(`movie-${body.tmdbId}`)
        ) {
          failedOnce.add(`movie-${body.tmdbId}`)
          return Response.json({}, { status: 503 })
        }
        if (library.some((movie) => movie.tmdbId === body.tmdbId))
          return Response.json({}, { status: 400 })
        const movie = {
          id: library.length + 1,
          tmdbId: body.tmdbId,
          monitored: true,
          hasFile: false
        }
        library.push(movie)
        return Response.json(movie, { status: 201 })
      }
      return Response.json(library)
    }
    if (route === 'GET /api/v3/importlist') return Response.json(lists)
    if (route === 'GET /api/v3/importlist/schema')
      return Response.json([
        {
          implementation: 'RadarrListImport',
          configContract: 'RadarrListSettings',
          fields: [{ name: 'url', value: '' }]
        },
        {
          implementation: 'TMDbPersonImport',
          configContract: 'TMDbPersonSettings',
          fields: [
            'personId',
            'personCast',
            'personCastDirector',
            'personCastProducer',
            'personCastSound',
            'personCastWriting'
          ].map((name) => ({ name, value: name === 'personId' ? '' : false }))
        }
      ])
    if (route === 'POST /api/v3/importlist') {
      const body = JSON.parse(String(init?.body))
      if (
        body.enabled !== true ||
        body.enableAuto !== true ||
        body.monitor !== 'movieOnly' ||
        body.searchOnAdd !== false ||
        body.qualityProfileId !== 1 ||
        body.rootFolderPath !== '/movies'
      )
        return Response.json(
          { error: 'Invalid Radarr contract' },
          { status: 400 }
        )
      if (body.implementation === 'TMDbPersonImport') {
        const fields = Object.fromEntries(
          body.fields.map((field: { name: string; value: unknown }) => [
            field.name,
            field.value
          ])
        )
        if (
          ['990011', '990012'].includes(fields.personId) &&
          !failedOnce.has(`person-${fields.personId}`)
        ) {
          failedOnce.add(`person-${fields.personId}`)
          return Response.json({}, { status: 503 })
        }
        if (
          body.configContract !== 'TMDbPersonSettings' ||
          !/^[1-9][0-9]*$/.test(fields.personId) ||
          ![
            'personCast',
            'personCastDirector',
            'personCastProducer',
            'personCastSound',
            'personCastWriting'
          ].some((key) => fields[key] === true) ||
          fields.url !== undefined
        )
          return Response.json(
            { error: 'Invalid person contract' },
            { status: 400 }
          )
      }
      if (body.name === 'Reject this list')
        return Response.json({ error: 'fixture error' }, { status: 500 })
      const target = body.fields.find(
        (field: { name: string }) =>
          field.name === 'personId' || field.name === 'url'
      )?.value
      const ids =
        body.implementation === 'TMDbPersonImport'
          ? [String(target)]
          : (new URL(String(target)).searchParams.get('ids') || '').split(',')
      const flaky = ids.find((id) => flakyIds.has(id))
      if (flaky && !failedOnce.has('radarr-' + flaky)) {
        failedOnce.add('radarr-' + flaky)
        return Response.json({ error: 'fixture outage' }, { status: 503 })
      }
      const list = { ...body, id: lists.length + 1 }
      lists.push(list)
      return Response.json(list)
    }
    return Response.json({ error: 'Unknown Radarr route' }, { status: 404 })
  }
  if (url.hostname === 'api.brevo.com')
    return Response.json({ messageId: 'fixture-only' })
  if (['127.0.0.1', 'localhost'].includes(url.hostname))
    return realFetch(input, init)
  throw new Error(`Unexpected outbound host: ${url.hostname}`)
}) as typeof fetch
await import('../server/production')
