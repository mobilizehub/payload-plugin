import React from 'react'

import { Link } from './_components/Link.js'

/**
 * Root layout for the public dev site.
 *
 * The admin panel has its own root layout under `(payload)`, so this group keeps
 * Payload's global styles out of the public pages.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: 'system-ui, sans-serif',
          margin: '0 auto',
          maxWidth: 720,
          padding: 20,
        }}
      >
        <nav style={{ display: 'flex', gap: 16 }}>
          <Link href="/">Home</Link>
          <Link href="/about">About</Link>
          <Link href="/admin" style={{ marginLeft: 'auto' }}>
            Admin
          </Link>
        </nav>
        <main>{children}</main>
      </body>
    </html>
  )
}
