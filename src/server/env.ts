import { z } from 'zod'

const database = z
  .string()
  .url()
  .refine((value) => {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return (
      ['postgres:', 'postgresql:'].includes(url.protocol) &&
      !!url.hostname &&
      url.pathname.length > 1
    )
  })
const origin = z
  .string()
  .url()
  .refine((value) => {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash
    )
  })
  .transform((value) => new URL(value).origin)
const settings = z.object({
  DATABASE_URL: database,
  APP_ORIGIN: origin,
  BETTER_AUTH_URL: origin,
  BETTER_AUTH_SECRET: z.string().min(32),
  BREVO_API_KEY: z.string().min(1),
  AUTH_EMAIL_FROM: z.string().email(),
  AUTH_EMAIL_DAILY_LIMIT: z.coerce.number().int().min(1).max(300).default(40),
  AUTH_ALLOWED_EMAILS: z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean)
    )
    .pipe(z.array(z.string().email())),
  NODE_ENV: z.string().optional()
})
function parse<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(env)
  if (!result.success)
    throw new Error(
      'Invalid environment variables: ' +
        result.error.issues.map((issue) => issue.path.join('.')).join(', ')
    )
  return result.data
}
export function readDatabaseEnv(env = process.env) {
  return parse(z.object({ DATABASE_URL: database }), env)
}
export function readEnv(env = process.env) {
  const value = parse(settings, env)
  if (
    value.BETTER_AUTH_URL !== value.APP_ORIGIN ||
    (value.NODE_ENV === 'production' &&
      !value.BETTER_AUTH_URL.startsWith('https://'))
  )
    throw new Error(
      'Invalid environment variables: BETTER_AUTH_URL, APP_ORIGIN'
    )
  return value
}
export function allowedEmails() {
  return (process.env.AUTH_ALLOWED_EMAILS || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
}
