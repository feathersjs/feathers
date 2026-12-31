import { defineConfig } from 'astro/config'
import { unified } from '@astrojs/markdown-remark'
import tailwindcss from '@tailwindcss/vite'
import sitemap from '@astrojs/sitemap'
import rehypeAutolinkHeadings from 'rehype-autolink-headings'
import rehypeSlug from 'rehype-slug'
import { transformerMetaHighlight } from '@shikijs/transformers'
import { remarkMdcContainers, remarkNormalizeCodeLang } from './plugins/remark-mdc-containers.mjs'
import { rehypeImageCaptions } from './plugins/rehype-image-captions.mjs'
import { remarkResolveLinks } from './plugins/remark-resolve-links.mjs'

// https://astro.build/config
export default defineConfig({
  site: 'https://feathersjs.com',
  trailingSlash: 'ignore',
  build: {
    format: 'directory'
  },
  vite: {
    plugins: [tailwindcss()]
  },
  integrations: [sitemap()],
  markdown: {
    processor: unified({
      remarkPlugins: [remarkNormalizeCodeLang, remarkResolveLinks, remarkMdcContainers],
      rehypePlugins: [
        rehypeImageCaptions,
        rehypeSlug,
        [
          rehypeAutolinkHeadings,
          {
            behavior: 'wrap',
            properties: {
              className: ['heading-anchor']
            }
          }
        ]
      ]
    }),
    shikiConfig: {
      theme: 'github-dark',
      transformers: [transformerMetaHighlight()]
    }
  }
})
