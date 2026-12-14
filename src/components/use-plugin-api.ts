'use client'

import { useConfig } from '@payloadcms/ui'
import { useCallback } from 'react'

export type PluginApiResult<T> = { data: T; ok: true } | { error: string; ok: false }

/**
 * Posts JSON to one of the plugin's endpoints, under the site's configured
 * server URL and API route, and unwraps the standard response shape.
 */
export function usePluginApi() {
  const {
    config: {
      routes: { api },
      serverURL,
    },
  } = useConfig()

  return useCallback(
    async <T = Record<string, unknown>>(
      path: string,
      body: unknown,
      signal?: AbortSignal,
    ): Promise<PluginApiResult<T>> => {
      try {
        const response = await fetch(`${serverURL}${api}${path}`, {
          body: JSON.stringify(body),
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          method: 'POST',
          signal,
        })

        const json = (await response.json().catch(() => null)) as {
          data?: T
          error?: { message?: string }
        } | null

        if (!response.ok) {
          return { error: json?.error?.message || `Request failed (${response.status})`, ok: false }
        }

        return { data: (json?.data ?? {}) as T, ok: true }
      } catch (err) {
        if ((err as Error).name === 'AbortError') {
          throw err
        }
        return { error: 'Could not reach the server', ok: false }
      }
    },
    [api, serverURL],
  )
}
