import { z } from 'zod'
import { sessionAccess } from './session-access'
import { allowedEmails } from './env'
import { isVerifiedAdmin } from './auth-policy'
import {
  decodeList,
  listSchema,
  listUrl,
  personListSchema,
  personCredits
} from '../list'

class ApiError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message)
  }
}
const searchSchema = z.object({
  q: z.string().trim().max(150).default(''),
  kind: z.enum(['movie', 'person', 'collection', 'company']).default('movie'),
  page: z.coerce.number().int().min(1).max(500).default(1),
  genre: z.string().regex(/^\d*$/).default(''),
  year: z
    .string()
    .regex(/^(\d{4})?$/)
    .default(''),
  sort: z
    .enum(['popularity.desc', 'vote_average.desc', 'primary_release_date.desc'])
    .default('popularity.desc')
})
async function tmdb(path: string, params: Record<string, string> = {}) {
  if (!process.env.TMDB_READ_TOKEN)
    throw new ApiError(
      'Set TMDB_READ_TOKEN on the server to search films.',
      503
    )
  const url = new URL(`https://api.themoviedb.org/3/${path}`)
  for (const [key, value] of Object.entries(params))
    if (value) url.searchParams.set(key, value)
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${process.env.TMDB_READ_TOKEN}` },
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok)
    throw new ApiError(
      response.status === 429
        ? 'TMDB is busy. Try again shortly.'
        : 'TMDB could not load these results. Try again.',
      502
    )
  return response.json()
}
async function requireOperator(request: Request) {
  const origin = process.env.APP_ORIGIN
  if (!origin || request.headers.get('origin') !== origin)
    throw new ApiError('Request must come from APP_ORIGIN.', 403)
  if (!request.headers.get('cookie'))
    throw new ApiError('Sign in to create a list in Radarr.', 401)
  const { getBetterAuth } = await import('./auth')
  const session = await getBetterAuth().api.getSession({
    headers: request.headers
  })
  if (!session) throw new ApiError('Your session expired. Sign in again.', 401)
  if (!isVerifiedAdmin(session.user, allowedEmails()))
    throw new ApiError('This account cannot create lists in Radarr.', 403)
}
async function radarr(path: string, init: RequestInit = {}) {
  const base = process.env.RADARR_URL
  const key = process.env.RADARR_API_KEY
  if (!base || !key)
    throw new ApiError('Set RADARR_URL and RADARR_API_KEY on the server.', 503)
  const response = await fetch(`${base.replace(/\/$/, '')}/api/v3/${path}`, {
    ...init,
    headers: { 'X-Api-Key': key, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(20000)
  })
  if (!response.ok)
    throw new ApiError(
      'Radarr rejected the request. Check its connection, list URL, quality profile and root folder.',
      502
    )
  return response.json()
}
// Read on every browse request so newly added films disappear on the next search.
// Never expose the library or its credentials through a separate public endpoint.
async function excludeRadarrMovies<T extends { id: number }>(movies: T[]) {
  if (!process.env.RADARR_URL && !process.env.RADARR_API_KEY)
    return { results: movies, radarrFiltered: false }
  let library: { tmdbId: number }[]
  try {
    library = z
      .array(z.object({ tmdbId: z.number().int().nonnegative() }))
      .parse(await radarr('movie'))
  } catch {
    throw new ApiError(
      'Could not check films already in Radarr. Check RADARR_URL and RADARR_API_KEY, then try again.',
      502
    )
  }
  const existing = new Set(library.map((movie) => movie.tmdbId))
  return {
    results: movies.filter((movie) => !existing.has(movie.id)),
    radarrFiltered: true
  }
}
// Match TMDb IDs rather than operator-chosen list names or credit selections.
async function excludeRadarrPeople<T extends { id: number }>(people: T[]) {
  if (!process.env.RADARR_URL && !process.env.RADARR_API_KEY)
    return { results: people, radarrFiltered: false }
  const existing = new Set<number>()
  try {
    const lists = z
      .array(
        z.object({
          implementation: z.string(),
          fields: z
            .array(z.object({ name: z.string(), value: z.unknown() }))
            .default([])
        })
      )
      .parse(await radarr('importlist'))
    for (const list of lists) {
      if (list.implementation !== 'TMDbPersonImport') continue
      const field = list.fields.find((field) => field.name === 'personId')
      existing.add(
        z
          .union([z.string(), z.number()])
          .pipe(z.coerce.number<string | number>().int().positive())
          .parse(field?.value)
      )
    }
  } catch {
    throw new ApiError(
      'Could not check people already in Radarr. Check RADARR_URL and RADARR_API_KEY, then try again.',
      502
    )
  }
  return {
    results: people.filter((person) => !existing.has(person.id)),
    radarrFiltered: true
  }
}
let creation: Promise<unknown> = Promise.resolve()
function radarrDestination() {
  const qualityProfileId = Number(process.env.RADARR_QUALITY_PROFILE_ID)
  const rootFolderPath = process.env.RADARR_ROOT_FOLDER
  if (
    !Number.isInteger(qualityProfileId) ||
    qualityProfileId < 1 ||
    !rootFolderPath
  )
    throw new ApiError(
      'Set RADARR_QUALITY_PROFILE_ID and RADARR_ROOT_FOLDER on the server.',
      503
    )
  return { qualityProfileId, rootFolderPath }
}
const radarrMovie = z.object({
  id: z.number().int().positive(),
  tmdbId: z.number().int().positive()
})
async function addMovie(request: Request) {
  await requireOperator(request)
  const { tmdbId } = z
    .object({ tmdbId: z.number().int().positive().max(2147483647) })
    .parse(await request.json())
  const run = async () => {
    try {
      const findExisting = async () =>
        z
          .array(radarrMovie)
          .parse(await radarr('movie'))
          .find((movie) => movie.tmdbId === tmdbId)
      const existing = await findExisting()
      if (existing) return { ...existing, existing: true }
      const destination = radarrDestination()
      const lookup = z
        .object({
          tmdbId: z.literal(tmdbId),
          title: z.string().min(1),
          titleSlug: z.string().min(1)
        })
        .passthrough()
        .parse(await radarr(`movie/lookup/tmdb?tmdbId=${tmdbId}`))
      let result
      try {
        result = await radarr('movie', {
          method: 'POST',
          body: JSON.stringify({
            ...lookup,
            id: undefined,
            path: undefined,
            ...destination,
            monitored: true,
            minimumAvailability: 'released',
            tags: [],
            addOptions: { monitor: 'movieOnly', searchForMovie: false }
          })
        })
      } catch (error) {
        // Another client or Radarr list sync may have added it after our read.
        const concurrent = await findExisting()
        if (concurrent) return { ...concurrent, existing: true }
        throw error
      }
      const confirmed = radarrMovie
        .extend({ tmdbId: z.literal(tmdbId) })
        .parse(result)
      return { ...confirmed, existing: false }
    } catch (error) {
      if (error instanceof ApiError) throw error
      throw new ApiError(
        'Could not confirm the film in Radarr. Try again.',
        502
      )
    }
  }
  const next = creation.then(run, run)
  creation = next.catch(() => {})
  return next
}
async function createList(request: Request, person = false) {
  await requireOperator(request)
  const input = await request.json()
  const personBody = person ? personListSchema.parse(input) : null
  const body = personBody || listSchema.parse(input)
  const implementation = person ? 'TMDbPersonImport' : 'RadarrListImport'
  const personFields: Record<string, unknown> = personBody
    ? {
        personId: String(personBody.personId),
        ...Object.fromEntries(
          Object.keys(personCredits).map((key) => [
            key,
            personBody.credits.includes(key as keyof typeof personCredits)
          ])
        )
      }
    : {}
  const origin = process.env.FEED_ORIGIN || process.env.APP_ORIGIN!
  const url = personBody
    ? undefined
    : listUrl(origin, listSchema.parse(input).ids)
  const run = async () => {
    const existing = (await radarr('importlist')) as {
      id: number
      implementation: string
      fields: { name: string; value: unknown }[]
    }[]
    const found = existing.find((list) =>
      personBody
        ? list.implementation === implementation &&
          Object.entries(personFields).every(([key, value]) =>
            list.fields.some(
              (field) =>
                field.name === key &&
                (key === 'personId'
                  ? String(field.value) === value
                  : field.value === value)
            )
          )
        : list.fields.some(
            (field) => field.name.toLowerCase() === 'url' && field.value === url
          )
    )
    if (found) return { id: found.id, url, existing: true }
    const schemas = (await radarr('importlist/schema')) as {
      implementation: string
      fields: { name: string; value: unknown }[]
    }[]
    const schema = schemas.find(
      (item) => item.implementation === implementation
    )
    if (!schema)
      throw new ApiError(
        person
          ? 'This Radarr does not support TMDb Person lists.'
          : 'This Radarr does not support custom Radarr lists.',
        502
      )
    const { qualityProfileId, rootFolderPath } = radarrDestination()
    const result = await radarr('importlist', {
      method: 'POST',
      body: JSON.stringify({
        ...schema,
        id: undefined,
        name: body.name,
        enabled: true,
        enableAuto: true,
        searchOnAdd: false,
        monitor: 'movieOnly',
        qualityProfileId,
        rootFolderPath,
        minimumAvailability: 'released',
        tags: [],
        fields: schema.fields.map((field) =>
          personBody
            ? field.name in personFields
              ? { ...field, value: personFields[field.name] }
              : field
            : field.name.toLowerCase() === 'url'
              ? { ...field, value: url }
              : field
        )
      })
    })
    const confirmed = z
      .object({ id: z.number().int().positive() })
      .safeParse(result)
    if (!confirmed.success)
      throw new ApiError(
        'Could not confirm the list in Radarr. Try again.',
        502
      )
    return { id: confirmed.data.id, url, existing: false }
  }
  const next = creation.then(run, run)
  creation = next.catch(() => {})
  return next
}
export async function handleApi(request: Request): Promise<Response> {
  const url = new URL(request.url)
  try {
    if (
      url.pathname === '/api/profile' ||
      url.pathname === '/api/profile/avatar'
    ) {
      const { handleProfile } = await import('./auth')
      return handleProfile(request)
    }
    if (url.pathname === '/api/health')
      return Response.json({
        ok: true,
        revision: process.env.LISTARR_REVISION || 'development'
      })
    if (url.pathname === '/api/feed' && request.method === 'GET')
      return Response.json(
        decodeList(url.searchParams.get('ids') || '').map((id) => ({ id })),
        { headers: { 'Cache-Control': 'public, max-age=300' } }
      )
    const access = await sessionAccess(request.headers)
    if (access)
      return Response.json(
        {
          error:
            access === 401
              ? 'Sign in to use Listarr.'
              : 'This account cannot access Listarr.'
        },
        { status: access, headers: { 'Cache-Control': 'no-store' } }
      )
    if (url.pathname === '/api/search' && request.method === 'GET') {
      const { q, kind, page, genre, year, sort } = searchSchema.parse(
        Object.fromEntries(url.searchParams)
      )
      if (kind !== 'movie' && kind !== 'person' && !q)
        return Response.json({ results: [], total_pages: 0, total_results: 0 })
      const result = await tmdb(
        q
          ? `search/${kind}`
          : kind === 'person'
            ? 'person/popular'
            : 'discover/movie',
        {
          query: q,
          page: String(page),
          include_adult: 'false',
          language: 'en-GB',
          ...(!q
            ? {
                with_genres: genre,
                primary_release_year: year,
                sort_by: sort,
                'vote_count.gte': '100'
              }
            : {})
        }
      )
      return Response.json(
        kind === 'movie'
          ? { ...result, ...(await excludeRadarrMovies(result.results)) }
          : kind === 'person'
            ? { ...result, ...(await excludeRadarrPeople(result.results)) }
            : result,
        { headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const expansion = url.pathname.match(
      /^\/api\/(person|collection|company)\/(\d+)$/
    )
    if (expansion && request.method === 'GET') {
      const page = searchSchema.shape.page.parse(
        url.searchParams.get('page') || 1
      )
      const role = z
        .enum(['all', 'acting', 'directing'])
        .parse(url.searchParams.get('role') || 'all')
      const result = await tmdb(
        expansion[1] === 'company'
          ? 'discover/movie'
          : expansion[1] === 'person'
            ? `person/${expansion[2]}/movie_credits`
            : `collection/${expansion[2]}`,
        expansion[1] === 'company'
          ? {
              with_companies: expansion[2],
              page: String(page),
              include_adult: 'false'
            }
          : {}
      )
      const movies: { id: number; adult?: boolean }[] =
        expansion[1] === 'person'
          ? role === 'acting'
            ? result.cast
            : role === 'directing'
              ? result.crew.filter(
                  (credit: { job?: string }) => credit.job === 'Director'
                )
              : [...result.cast, ...result.crew]
          : expansion[1] === 'company'
            ? result.results
            : result.parts
      const uniqueMovies = [
        ...new Map(
          movies
            .filter((m: { adult?: boolean }) => !m.adult)
            .map((m: { id: number }) => [m.id, m])
        ).values()
      ]
      return Response.json(
        {
          ...(await excludeRadarrMovies(uniqueMovies)),
          total_pages: expansion[1] === 'company' ? result.total_pages : 1
        },
        { headers: { 'Cache-Control': 'no-store' } }
      )
    }
    if (url.pathname === '/api/movies' && request.method === 'POST')
      return Response.json(await addMovie(request))
    if (url.pathname === '/api/people' && request.method === 'POST')
      return Response.json(await createList(request, true))
    if (url.pathname === '/api/lists' && request.method === 'POST')
      return Response.json(await createList(request))
    return Response.json({ error: 'Not found' }, { status: 404 })
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 400
    const message =
      error instanceof ApiError
        ? error.message
        : error instanceof z.ZodError
          ? 'Check the search or list values. Lists need 1–100 films.'
          : 'The request could not be completed. Try again.'
    return Response.json(
      { error: message },
      { status, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
