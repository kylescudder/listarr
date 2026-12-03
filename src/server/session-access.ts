import { allowedEmails } from './env'
import { isVerifiedAdmin } from './auth-policy'

/** Revalidate both the session and the current allowlist on every request. */
export async function sessionAccess(headers: Headers) {
  if (!headers.get('cookie')) return 401
  const { getBetterAuth } = await import('./auth')
  const session = await getBetterAuth().api.getSession({ headers })
  if (!session) return 401
  return isVerifiedAdmin(session.user, allowedEmails()) ? null : 403
}
