import { Link } from '@tanstack/react-router'

// Unknown URLs, for signed-in members only: the root route sends everyone
// else to sign-in first. Set like a directory entry with no one in it.
export function NotFoundPage() {
  return (
    <div className='app'>
      <header className='masthead'>
        <Link to='/' className='brand'>
          <img src='/icon.svg' alt='' />
          Listarr
        </Link>
      </header>
      <main>
        <section className='not-found'>
          <p className='profile-role'>404</p>
          <h1>This page doesn’t exist</h1>
          <p>
            Check the address, or find the people and films you were after in
            the directory.
          </p>
          <Link to='/'>Back to the directory</Link>
        </section>
      </main>
    </div>
  )
}
