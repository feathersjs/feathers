import { defineCollection } from 'astro:content'
import { z } from 'astro/zod'
import { glob } from 'astro/loaders'

const docs = (base: string) =>
  defineCollection({
    loader: glob({
      pattern: '**/*.md',
      base,
      generateId: ({ entry }) => entry.replace(/\\/g, '/').replace(/\.md$/, '')
    }),
    schema: z.object({
      title: z.string().optional(),
      description: z.string().optional(),
      sidebar: z.boolean().optional()
    })
  })

export const collections = {
  guides: docs('./content/guides'),
  api: docs('./content/api'),
  help: docs('./content/help'),
  pages: docs('./content/pages')
}
