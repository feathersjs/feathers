/**
 * Resolve relative Markdown links against the page URL (without a trailing
 * slash) so they keep working with Astro's directory-based static output.
 */
function pageUrlForFile(path) {
  const normalized = path.replace(/\\/g, '/')
  const marker = '/content/'
  const index = normalized.lastIndexOf(marker)
  if (index < 0) return null

  const relative = normalized.slice(index + marker.length)
  const parts = relative.split('/')
  const collection = parts.shift()
  let file = parts.join('/').replace(/\.md$/, '')

  if (file === 'index') file = ''
  else if (file.endsWith('/index')) file = file.slice(0, -'/index'.length)

  if (collection === 'pages') return `/${file}`

  // Index pages are directories, everything else is a page (no trailing slash)
  return file
    ? `/${[collection, file].filter(Boolean).join('/')}`
    : `/${collection}/`
}

export function remarkResolveLinks() {
  return (tree, file) => {
    if (!file.path) return
    const pageUrl = pageUrlForFile(file.path)
    if (!pageUrl) return

    const visit = (node) => {
      if (node.type === 'link' && typeof node.url === 'string' && /^\.\.?\//.test(node.url)) {
        try {
          const resolved = new URL(node.url, `https://feathersjs.com${pageUrl}`)
          node.url = `${resolved.pathname}${resolved.search}${resolved.hash}`
        } catch {
          /* keep the original URL */
        }
      }
      node.children?.forEach(visit)
    }

    visit(tree)
  }
}
