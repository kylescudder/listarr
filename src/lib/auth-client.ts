import { createAuthClient } from 'better-auth/react'
import {
  emailOTPClient,
  inferAdditionalFields,
  magicLinkClient
} from 'better-auth/client/plugins'
import { passkeyClient } from '@better-auth/passkey/client'
import { clearDraftOnSignOut } from './draft'

export const authClient = createAuthClient({
  plugins: [
    emailOTPClient(),
    magicLinkClient(),
    passkeyClient(),
    clearDraftOnSignOut,
    inferAdditionalFields({
      user: {
        givenName: { type: 'string', required: false, defaultValue: '' },
        familyName: { type: 'string', required: false, defaultValue: '' }
      }
    })
  ]
})
