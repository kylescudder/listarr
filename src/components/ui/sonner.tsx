import type { CSSProperties } from 'react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'

/** Renders toasts raised with `toast()` from `sonner`. Listarr is light only. */
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme='light'
      className='toaster group'
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)'
        } as CSSProperties
      }
      {...props}
    />
  )
}
