import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { multiTenantPlugin } from '@payloadcms/plugin-multi-tenant'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { sharpTransformer } from '@payloadcms/transformer-sharp'
import path from 'path'
import { buildConfig } from 'payload'
import { createContentCollection } from 'payload-plugin/collections'
import { mobilizehubTenantCollections } from 'payload-plugin/helpers'
import { fileURLToPath } from 'url'

import { testEmailAdapter } from '../dev/helpers/testEmailAdapter.js'
import { mobilizehub, mobilizehubConfig } from './mobilizehub.config.js'
import { seed } from './seed.js'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

if (!process.env.ROOT_DIR) {
  process.env.ROOT_DIR = dirname
}

/**
 * The multi-tenant dev app: several organisations in one database, each at
 * `/<org-slug>/…`. The standard single-organisation app is in `dev/`.
 */
export default buildConfig({
  admin: {
    importMap: {
      baseDir: path.resolve(dirname),
    },
    user: 'users',
  },
  collections: [
    {
      slug: 'users',
      auth: true,
      fields: [
        // Super admins see every organisation; everyone else only the ones in
        // their `tenants` array, which the multi-tenant plugin adds.
        { name: 'superAdmin', type: 'checkbox', defaultValue: false },
      ],
    },
    {
      slug: 'media',
      fields: [],
      upload: {
        staticDir: path.resolve(dirname, 'media'),
      },
    },
    {
      slug: 'tenants',
      admin: { useAsTitle: 'name' },
      fields: [
        { name: 'name', type: 'text', required: true },
        { name: 'slug', type: 'text', index: true, required: true, unique: true },
      ],
    },
    createContentCollection({
      slug: 'pages',
      contentFields: [{ name: 'body', type: 'richText', label: 'Body' }],
      tenantField: 'tenant',
    }),
  ],
  db: sqliteAdapter({
    client: {
      url: process.env.DATABASE_URI || 'file:./payload-tenants.db',
    },
  }),
  editor: lexicalEditor(),
  email: testEmailAdapter,
  jobs: {
    autoRun: [
      { cron: '* * * * *', queue: 'send-broadcasts' },
      { cron: '* * * * *', queue: 'send-emails' },
    ],
  },
  onInit: async (payload) => {
    await seed(payload)
  },
  plugins: [
    // mobilizehub first, so its collections exist when the multi-tenant plugin
    // adds the tenant field to them.
    mobilizehub,
    multiTenantPlugin({
      collections: {
        ...mobilizehubTenantCollections(mobilizehubConfig),
        media: {},
        pages: {},
      },
      userHasAccessToAllTenants: (user) => Boolean(user?.superAdmin),
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'test-secret_key',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  upload: {
    transformers: [sharpTransformer()],
  },
})
