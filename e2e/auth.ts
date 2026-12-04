import type { APIRequestContext } from '@playwright/test'
/** Signs the allowlisted operator in through the real password endpoint. */
export async function token(request: APIRequestContext) {
  const response = await request.post('/api/auth/sign-in/email', {
    headers: { Origin: process.env.APP_ORIGIN! },
    data: {
      email: process.env.E2E_USERNAME,
      password: process.env.E2E_PASSWORD
    }
  })
  if (!response.ok())
    throw new Error('Fixture password sign-in failed: ' + response.status())
  return response
    .headersArray()
    .filter((header) => header.name.toLowerCase() === 'set-cookie')
    .map((header) => header.value.split(';')[0])
    .join('; ')
}

/**
 * The denied user's session, issued by Better Auth while their address was
 * still allowlisted; the server under test runs after its removal. See
 * e2e/removed-session.ts. Use it to check that every protected request
 * re-checks the allowlist rather than trusting an existing session.
 */
export function sessionIssuedBeforeRemoval() {
  const cookie = process.env.E2E_REMOVED_SESSION_COOKIE
  if (!cookie) throw new Error('Run through `bun run test:e2e`.')
  return cookie
}

export async function clearAuthLimits() {
  const { default: postgres } = await import('postgres')
  const sql = postgres(process.env.E2E_DATABASE_URL!, {
    max: 1,
    onnotice: () => {}
  })
  try {
    await sql`TRUNCATE auth_rate_limit`
  } finally {
    await sql.end()
  }
}
