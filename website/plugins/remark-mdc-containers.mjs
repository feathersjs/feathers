/**
 * Remark plugin that turns Nuxt Content style containers
 *
 *   ::note[Optional title]
 *   Content **with markdown**
 *   ::
 *
 * into daisyUI alert markup. Supported types: note, warning, tip, danger.
 *
 * Blocks can be a single paragraph (no blank lines) or span several blocks.
 */

const ALERTS = {
  note: {
    className: 'alert-info',
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4m0-4h.01"/></g>'
  },
  warning: {
    className: 'alert-warning',
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0M12 9v4m0 4h.01"/>'
  },
  tip: {
    className: 'alert-success',
    body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/></g>'
  },
  danger: {
    className: 'alert-error',
    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7.86 2h8.28L22 7.86v8.28L16.14 22H7.86L2 16.14V7.86zM12 8v4m0 4h.01"/>'
  }
}

const OPEN = /^::(note|warning|tip|danger)(?:\[([^\]]*)\])?\s*$/
const CLOSE = /^::\s*$/

function svg(type) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" class="w-6 h-6 shrink-0" aria-hidden="true">${ALERTS[type].body}</svg>`
}

function container(className, children) {
  return {
    type: 'container',
    data: { hName: 'div', hProperties: { className } },
    children
  }
}

function textOf(node) {
  if (node.type === 'text') return node.value
  if (!node.children) return ''
  return node.children.map(textOf).join('')
}

function buildAlert(type, title, body) {
  const inner = []

  if (title) {
    inner.push({
      type: 'paragraph',
      data: { hName: 'div', hProperties: { className: ['font-bold'] } },
      children: [{ type: 'text', value: title }]
    })
  }

  inner.push(container(['text-sm'], body))

  return {
    type: 'container',
    data: { hName: 'div', hProperties: { className: ['alert', ALERTS[type].className, 'my-4'] } },
    children: [{ type: 'html', value: svg(type) }, container(['min-w-0'], inner)]
  }
}

function stripFirstLine(children) {
  const kids = structuredClone(children)
  const first = kids[0]

  if (first && first.type === 'text') {
    const newline = first.value.indexOf('\n')
    first.value = newline >= 0 ? first.value.slice(newline + 1) : ''
    first.value = first.value.replace(/^\s+/, '')
  }

  return kids.filter((child) => !(child.type === 'text' && child.value === ''))
}

function stripLastLine(children) {
  const kids = structuredClone(children)
  const last = kids[kids.length - 1]

  if (last && last.type === 'text') {
    const newline = last.value.lastIndexOf('\n')
    last.value = newline >= 0 ? last.value.slice(0, newline) : ''
    last.value = last.value.replace(/\s+$/, '')
  }

  return kids.filter((child) => !(child.type === 'text' && child.value === ''))
}

/**
 * Extract the content between the opening marker line and the closing `::`
 * line of a single paragraph node.
 */
function innerChildren(node) {
  return stripLastLine(stripFirstLine(node.children))
}

/**
 * Remove a trailing `::` line that CommonMark may have merged into the last
 * block of a container (e.g. the final list item).
 */
function stripTrailingClose(node) {
  let last = null
  const findLast = (current) => {
    if (current.type === 'text') {
      last = current
      return
    }
    current.children?.forEach(findLast)
  }
  findLast(node)

  if (!last) return false

  const match = last.value.match(/\n::[ \t]*$/)
  if (!match) return false

  last.value = last.value.slice(0, match.index).replace(/\s+$/, '')
  return true
}

export function remarkNormalizeCodeLang() {
  return (tree) => {
    const visit = (node) => {
      if (node.type === 'code' && typeof node.lang === 'string') {
        node.lang = node.lang.split(/[\s{]/)[0].toLowerCase()
        if (!node.lang) delete node.lang
      }
      node.children?.forEach(visit)
    }
    visit(tree)
  }
}

export function remarkMdcContainers() {
  return (tree) => {
    const children = tree.children
    const result = []
    let i = 0

    while (i < children.length) {
      const node = children[i]
      const text = node.type === 'paragraph' ? textOf(node) : ''
      const lines = text.split('\n')
      const match = node.type === 'paragraph' && OPEN.exec(lines[0].trim())

      if (!match) {
        result.push(node)
        i++
        continue
      }

      const type = match[1]
      const title = match[2]?.trim()

      // Single paragraph block: `::note\nContent\n::`
      if (lines.length > 1 && CLOSE.test(lines[lines.length - 1].trim())) {
        const kids = innerChildren(node)
        result.push(buildAlert(type, title, kids.length ? [{ type: 'paragraph', children: kids }] : []))
        i++
        continue
      }

      // Anything that is not a standalone opening marker starts with content
      // on the same paragraph; keep that content as the first body paragraph.
      const rest = stripFirstLine(node.children)
      const body = rest.length ? [{ type: 'paragraph', children: rest }] : []
      i++
      let closed = false

      while (i < children.length) {
        const next = children[i]
        if (next.type === 'paragraph' && CLOSE.test(textOf(next).trim())) {
          closed = true
          i++
          break
        }

        if (stripTrailingClose(next)) {
          if (!(next.type === 'paragraph' && textOf(next).trim() === '')) body.push(next)
          closed = true
          i++
          break
        }

        body.push(next)
        i++
      }

      if (!closed) {
        // Unbalanced container: leave the original markdown alone
        result.push(node)
        i = i - body.length
        continue
      }

      result.push(buildAlert(type, title, body))
    }

    tree.children = result
  }
}
