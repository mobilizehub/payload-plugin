import { RichText } from '@payloadcms/richtext-lexical/react'
import React from 'react'

import type { Page } from '../../../payload-types.js'

export function Blocks({ blocks }: { blocks: Page['blocks'] }) {
  return (
    <>
      {blocks?.map((block) => {
        if (block.blockType === 'hero') {
          return <h1 key={block.id}>{block.headline}</h1>
        }

        return block.richText ? <RichText data={block.richText} key={block.id} /> : null
      })}
    </>
  )
}
