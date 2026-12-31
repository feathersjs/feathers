/**
 * Wrap standalone images in a centered figure-like block and render the alt
 * text as a caption, matching the previous ProseImg component.
 */
export function rehypeImageCaptions() {
  return (tree) => {
    const visit = (node) => {
      if (node.type === 'element' && node.tagName === 'p') {
        const images = node.children.filter(
          (child) => child.type === 'element' && child.tagName === 'img'
        )
        const onlyImage = node.children.every(
          (child) =>
            (child.type === 'text' && child.value.trim() === '') ||
            (child.type === 'element' && child.tagName === 'img')
        )

        if (images.length === 1 && onlyImage) {
          const image = images[0]
          const alt = image.properties?.alt
          node.tagName = 'div'
          node.properties = { className: ['prose-img', 'mb-4', 'text-center'] }
          node.children = [image]

          if (alt) {
            node.children.push({
              type: 'element',
              tagName: 'small',
              properties: {},
              children: [{ type: 'text', value: String(alt) }]
            })
          }
        }
      }

      node.children?.forEach(visit)
    }

    visit(tree)
  }
}
