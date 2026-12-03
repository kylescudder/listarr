import type { APIRequestContext } from '@playwright/test'
export async function token(
  request: APIRequestContext,
  subject = 'user_operator'
) {
  const denied = subject === 'user_other'
  const response = await request.post('/api/auth/sign-in/email', {
    headers: { Origin: process.env.APP_ORIGIN! },
    data: {
      email: denied
        ? process.env.E2E_DENIED_USERNAME
        : process.env.E2E_USERNAME,
      password: denied
        ? process.env.E2E_DENIED_PASSWORD
        : process.env.E2E_PASSWORD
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
