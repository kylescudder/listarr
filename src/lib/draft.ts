import type { BetterAuthClientPlugin } from 'better-auth/client'

// The film draft lives only in this browser's storage. It is cleared whenever
// a sign-out succeeds, so the next person to sign in on a shared browser
// starts with an empty list.
export const DRAFT_KEY = 'listarr-draft'

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    /* Storage is unavailable (or this is the server); nothing to clear. */
  }
}

// A fetch plugin rather than per-button handlers, so every way of signing
// out (Profile, the user menu, signing in again before adding a passkey)
// clears the draft.
export const clearDraftOnSignOut = {
  id: 'clear-draft-on-sign-out',
  fetchPlugins: [
    {
      id: 'clear-draft-on-sign-out',
      name: 'Clear the film draft on sign-out',
      hooks: {
        onSuccess(context) {
          const url = new URL(String(context.request.url), 'http://local')
          if (url.pathname.endsWith('/sign-out')) clearDraft()
        }
      }
    }
  ]
} satisfies BetterAuthClientPlugin
