import type { APIRequestContext } from '@playwright/test'
export async function token(
  request: APIRequestContext,
  subject = 'user_operator'
) {
  const response = await request.post('/api/auth/sign-in/email', {
    headers: { Origin: process.env.APP_ORIGIN! },
    data: {
      email: process.env.E2E_USERNAME,
      password: process.env.E2E_PASSWORD
    }
  })
  if (!response.ok())
    throw new Error('Fixture password sign-in failed: ' + response.status())
  const cookie = response
    .headersArray()
    .filter((header) => header.name.toLowerCase() === 'set-cookie')
    .map((header) => header.value.split(';')[0])
    .join('; ')
  // The denied account can no longer sign in at all, so stand in for a
  // session it started before its address left the allowlist: hand this
  // fresh session to that account.
  if (subject === 'user_other') await reassignSession(request, cookie)
  return cookie
}

async function reassignSession(request: APIRequestContext, cookie: string) {
  const session = await (
    await request.get('/api/auth/get-session', { headers: { Cookie: cookie } })
  ).json()
  const { default: postgres } = await import('postgres')
  const sql = postgres(process.env.E2E_DATABASE_URL!, {
    max: 1,
    onnotice: () => {}
  })
  try {
    const moved = await sql`UPDATE auth_session SET user_id = auth_user.id
      FROM auth_user
      WHERE auth_session.id = ${session.session.id}
        AND auth_user.email = ${process.env.E2E_DENIED_USERNAME!}`
    if (moved.count !== 1) throw new Error('Denied fixture session not moved')
  } finally {
    await sql.end()
  }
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
