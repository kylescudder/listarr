import { Outlet, createRootRoute, redirect } from '@tanstack/react-router'
import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import styles from '../styles.css?url'
import { canOpenApp } from '../lib/page-access'
import { NotFoundPage } from '../views/NotFoundPage'
import { Document } from '../views/RootLayout'

export const Route = createRootRoute({
  beforeLoad: async ({ location }) => {
    if (
      location.pathname.startsWith('/auth/') ||
      location.pathname === '/sign-in'
    )
      return
    if (!(await canOpenApp())) {
      throw redirect({
        statusCode: 302,
        href:
          '/auth/sign-in?redirectTo=' +
          encodeURIComponent(location.pathname + location.searchStr)
      })
    }
  },
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Listarr, the film directory' },
      { name: 'theme-color', content: '#1f4a7a' }
    ],
    links: [
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', href: '/favicon.ico', sizes: 'any' },
      { rel: 'icon', href: '/icon.svg', type: 'image/svg+xml' },
      {
        rel: 'icon',
        href: '/favicon-32x32.png',
        type: 'image/png',
        sizes: '32x32'
      },
      {
        rel: 'icon',
        href: '/favicon-16x16.png',
        type: 'image/png',
        sizes: '16x16'
      },
      {
        rel: 'apple-touch-icon',
        href: '/apple-touch-icon.png',
        sizes: '180x180'
      }
    ]
  }),
  component: AppRoot,
  notFoundComponent: NotFoundPage,
  shellComponent: Document
})

function AppRoot() {
  const [client] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={client}>
      <Outlet />
    </QueryClientProvider>
  )
}
