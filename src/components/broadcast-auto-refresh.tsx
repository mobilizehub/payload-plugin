'use client'

import { useFormModified, useRouter } from '@payloadcms/ui'
import { useEffect } from 'react'

/**
 * Re-renders the broadcast's server components on an interval, so progress
 * and metrics update while it sends. Pauses while the form has unsaved edits.
 */
export const BroadcastAutoRefresh: React.FC<{ intervalMs?: number }> = ({
  intervalMs = 10_000,
}) => {
  const router = useRouter()
  const modified = useFormModified()

  useEffect(() => {
    if (modified) {
      return
    }

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        router.refresh()
      }
    }, intervalMs)

    return () => clearInterval(timer)
  }, [intervalMs, modified, router])

  return null
}
