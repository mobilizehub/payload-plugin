import NextLinkImport from 'next/link.js'

/**
 * Next's `Link`. Under NodeNext resolution TypeScript sees the CommonJS module
 * object, while Next's bundler hands back the component itself, so unwrap
 * `.default` only when it's there.
 */
export const Link = 'default' in NextLinkImport
  ? NextLinkImport.default
  : NextLinkImport
