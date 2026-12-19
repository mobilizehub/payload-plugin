import path from 'path'
import { loadEnv } from 'payload/node'
import { fileURLToPath } from 'url'
import tsconfigPaths from 'vite-tsconfig-paths'
import { configDefaults, defineConfig } from 'vitest/config'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default defineConfig(() => {
  loadEnv(path.resolve(dirname, './dev'))

  return {
    // Next compiles the plugin's server components with the automatic JSX runtime,
    // so they don't import React; match that when tests render them.
    esbuild: {
      jsx: 'automatic',
    },
    plugins: [
      tsconfigPaths({
        ignoreConfigErrors: true,
      }),
    ],
    test: {
      environment: 'node',
      // Playwright owns the e2e specs - it matches them with its own testMatch.
      // Vitest's default include picks them up too, and calling Playwright's
      // test() outside its runner throws at collection time.
      exclude: [...configDefaults.exclude, '**/e2e.spec.{ts,js}'],
      hookTimeout: 30_000,
      // Integration tests push their schema and keep the rows they create, so
      // each app runs against its own file rather than the database a running
      // dev server has open, whatever dev/.env sets DATABASE_URI to.
      projects: [
        {
          extends: true,
          test: {
            env: { DATABASE_URI: 'file:./payload-test.db' },
            exclude: [...configDefaults.exclude, '**/e2e.spec.{ts,js}', 'dev-tenants/**'],
            name: 'dev',
          },
        },
        {
          extends: true,
          test: {
            env: { DATABASE_URI: 'file:./payload-tenants-test.db' },
            include: ['dev-tenants/**/*.spec.ts'],
            exclude: [...configDefaults.exclude, '**/e2e.spec.{ts,js}'],
            name: 'dev-tenants',
          },
        },
      ],
      testTimeout: 30_000,
    },
  }
})
