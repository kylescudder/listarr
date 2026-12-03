export const redirectFields = [
  'callbackURL',
  'newUserCallbackURL',
  'errorCallbackURL',
  'redirectTo'
] as const
export function isSameSiteTarget(target: unknown, origin: string) {
  if (
    typeof target !== 'string' ||
    [...target].some(
      (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 || c === '\\'
    )
  )
    return false
  if (!URL.canParse(target, origin)) return false
  const url = new URL(target, origin)
  return url.origin === origin && !url.pathname.startsWith('//')
}
