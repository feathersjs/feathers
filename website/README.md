# feathersjs.com

Static [Astro](https://astro.build) site for the Feathers documentation and homepage.

## Commands

```sh
npm install
npm run dev      # Start the dev server on http://localhost:3000
npm run build    # Build the static site into dist/ and index it with Pagefind
npm run preview  # Preview the production build
npm run check    # Run Astro type checks
npm test         # Alias for npm run check
```

## Structure

- `content/` – Markdown documentation (`guides`, `api`, `help`) and sidebar menus (`menus/*.json`)
- `src/pages/` – Routes
- `src/components/` – Astro components
- `plugins/` – Markdown plugins (MDC-style note/warning/tip/danger containers, relative links)
- `public/` – Static assets copied to the build output

Documentation content uses a small subset of the Nuxt Content syntax:

```md
::note[Optional title]
Markdown content
::
```

Supported container types are `note`, `warning`, `tip` and `danger`.

## Deployment

The build output in `dist/` is deployed as static assets on Cloudflare Workers using
`wrangler.jsonc`. Search is powered by a static [Pagefind](https://pagefind.app) index
generated during `npm run build`.
