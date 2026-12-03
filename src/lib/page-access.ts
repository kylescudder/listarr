import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'

export const canOpenApp = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { sessionAccess } = await import('../server/session-access')
    return (await sessionAccess(getRequestHeaders())) === null
  }
)
