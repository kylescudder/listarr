import { db } from './db'
import { allowedEmails, readEnv } from './env'
import { createListarrAuth } from './auth-factory'
import { sendLinkEmail, sendLoginEmail } from './auth-email'
import { createProfileHandler } from './profile-handler'
let instance: ReturnType<typeof createListarrAuth> | undefined
export function getBetterAuth() {
  if (instance) return instance
  const env = readEnv()
  const mail = { apiKey: env.BREVO_API_KEY, from: env.AUTH_EMAIL_FROM }
  instance = createListarrAuth(
    db,
    {
      baseURL: env.BETTER_AUTH_URL,
      secret: env.BETTER_AUTH_SECRET,
      get adminEmails() {
        return allowedEmails()
      },
      dailyEmailLimit: env.AUTH_EMAIL_DAILY_LIMIT
    },
    (email, otp) => sendLoginEmail(mail, env.APP_ORIGIN, email, otp),
    (email, kind, url) => sendLinkEmail(mail, env.APP_ORIGIN, email, kind, url)
  )
  return instance
}
export function handleProfile(request: Request) {
  return createProfileHandler(db, {
    origin: readEnv().APP_ORIGIN,
    adminEmails: allowedEmails(),
    getSession: (headers) => getBetterAuth().api.getSession({ headers })
  })(request)
}
