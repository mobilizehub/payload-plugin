import React from 'react'

import { Link } from '../../../dev/app/(app)/_components/Link.js'

/**
 * Root layout for the multi-tenant dev site.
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
          <Link href="/">Organisations</Link>
          <Link href="/admin" style={{ marginLeft: 'auto' }}>
            Admin
          </Link>
        </nav>
        <main>{children}</main>
      </body>
    </html>
  )
}
