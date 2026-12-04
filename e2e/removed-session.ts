// Fixture: a session issued before its address was removed from the allowlist.
//
// Listarr checks the allowlist twice: when a session starts and again on every
// protected request. The second check is what revokes access for someone who
// was already signed in when their address was removed. To test it, the e2e
// setup signs the denied fixture user in through the real Better Auth password
// endpoint while their address is still allowed, then the server under test
// starts with an allowlist that no longer contains it. The resulting cookie is
// genuine: nothing writes session rows by hand or skips a check.
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { createListarrAuth } from '../src/server/auth-factory'
import * as schema from '../src/server/schema'

export async function issueSessionBeforeRemoval(options: {
  databaseUrl: string
  origin: string
  secret: string
  email: string
  password: string
}) {
  const sql = postgres(options.databaseUrl, { max: 1, onnotice: () => {} })
  try {
    const auth = createListarrAuth(
      drizzle(sql, { schema }),
      {
        baseURL: options.origin,
        secret: options.secret,
        // The moment before removal: this address is still allowed.
        adminEmails: [options.email],
        dailyEmailLimit: 0
      },
      async () => {
        throw new Error('The removed-session fixture never sends email.')
      }
    )
    const response = await auth.handler(
      new Request(options.origin + '/api/auth/sign-in/email', {
        method: 'POST',
        headers: { Origin: options.origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: options.email,
          password: options.password
        })
      })
    )
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ')
    if (!response.ok || !cookie.includes('session_token='))
      throw new Error(
        `Could not issue the pre-removal session (${response.status}).`
      )
    return cookie
  } finally {
    await sql.end()
  }
}
