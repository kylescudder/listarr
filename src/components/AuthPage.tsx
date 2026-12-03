import { getRouteApi, Link, Navigate } from '@tanstack/react-router'
import { Auth } from '@/components/auth/auth'
import { BetterAuthUIProvider } from '@/components/BetterAuthUIProvider'

const routeApi = getRouteApi('/auth/$path')

export function AuthPage() {
  const { path } = routeApi.useParams()
  // Admin accounts are never self-registered.
  if (path === 'sign-up')
    return <Navigate to='/auth/$path' params={{ path: 'sign-in' }} replace />
  return (
    <div className='bg-background text-foreground min-h-screen px-4 py-8 sm:px-8'>
      <header className='mx-auto flex max-w-sm items-center justify-between'>
        <Link to='/' className='flex items-center gap-2 text-xl font-bold'>
          <img src='/icon.svg' alt='' className='h-8 w-8' />
          Listarr
        </Link>
      </header>
      <main className='mx-auto mt-8 flex w-full max-w-sm flex-col items-center gap-6 sm:mt-16'>
        <BetterAuthUIProvider>
          <Auth path={path} className='w-full text-left' />
        </BetterAuthUIProvider>
        <p className='text-muted-foreground text-center text-sm'>
          Browse people and export film lists without signing in.{' '}
          <Link to='/' className='underline underline-offset-4'>
            Back to Listarr
          </Link>
        </p>
      </main>
    </div>
  )
}
