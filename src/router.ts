import { setOwn, stripSlashes } from './commons/index.js'

export interface LookupData {
  params: { [key: string]: string }
}

export interface LookupResult<T> extends LookupData {
  data?: T
}

export class RouteNode<T = any> {
  data?: T
  // Has no prototype so that paths like `/constructor` do not match inherited properties
  children: { [key: string]: RouteNode } = Object.create(null)
  placeholders: RouteNode[] = []

  constructor(
    public name: string,
    public depth: number
  ) {}

  get hasChildren() {
    return Object.keys(this.children).length !== 0 || this.placeholders.length !== 0
  }

  get isEmpty() {
    return this.data === undefined && !this.hasChildren
  }

  insert(path: string[], data: T): RouteNode<T> {
    if (this.depth === path.length) {
      if (this.data !== undefined) {
        throw new Error(`Path ${path.join('/')} already exists`)
      }

      this.data = data
      return this
    }

    const current = path[this.depth]
    const nextDepth = this.depth + 1

    if (current.startsWith(':')) {
      // Insert a placeholder node like /messages/:id
      const placeholderName = current.substring(1)
      let placeholder = this.placeholders.find((p) => p.name === placeholderName)

      if (!placeholder) {
        placeholder = new RouteNode(placeholderName, nextDepth)
        this.placeholders.push(placeholder)
      }

      return placeholder.insert(path, data)
    }

    const child = this.children[current] || new RouteNode(current, nextDepth)

    this.children[current] = child

    return child.insert(path, data)
  }

  remove(path: string[]) {
    if (path.length === this.depth) {
      delete this.data
      return
    }

    const current = path[this.depth]

    if (current.startsWith(':')) {
      const placeholderName = current.substring(1)
      const placeholder = this.placeholders.find((p) => p.name === placeholderName)

      if (placeholder) {
        placeholder.remove(path)

        // Other routes can share this placeholder, only drop it if it is unused
        if (placeholder.isEmpty) {
          this.placeholders = this.placeholders.filter((p) => p !== placeholder)
        }
      }
    } else if (this.children[current]) {
      const child = this.children[current]

      child.remove(path)

      if (child.isEmpty) {
        delete this.children[current]
      }
    }
  }

  lookup(path: string[], info: LookupData): LookupResult<T> | null {
    if (path.length === this.depth) {
      return this.data === undefined
        ? null
        : {
            ...info,
            data: this.data
          }
    }

    const current = path[this.depth]
    const child = this.children[current]

    if (child) {
      const lookup = child.lookup(path, info)

      if (lookup !== null) {
        return lookup
      }
    }

    // This will return the first placeholder that matches early
    for (const placeholder of this.placeholders) {
      const result = placeholder.lookup(path, info)

      if (result !== null) {
        if (placeholder.name === '__proto__') {
          setOwn(result.params, placeholder.name, current)
        } else {
          result.params[placeholder.name] = current
        }
        return result
      }
    }

    return null
  }
}

function lookupPath<T>(
  node: RouteNode<T>,
  path: string,
  start: number,
  end: number,
  info: LookupData,
  caseSensitive: boolean
): LookupResult<T> | null {
  if (start === -1) {
    return node.data === undefined
      ? null
      : {
          ...info,
          data: node.data
        }
  }

  const slash = path.indexOf('/', start)
  const hasNext = slash !== -1 && slash < end
  const segmentEnd = hasNext ? slash : end
  let current = path.slice(start, segmentEnd)

  if (!caseSensitive && !current.startsWith(':')) {
    current = current.toLowerCase()
  }

  const nextStart = hasNext ? slash + 1 : -1
  const child = node.children[current]

  if (child) {
    const lookup = lookupPath(child, path, nextStart, end, info, caseSensitive)

    if (lookup !== null) {
      return lookup
    }
  }

  for (let i = 0; i < node.placeholders.length; i++) {
    const placeholder = node.placeholders[i]
    const lookup = lookupPath(placeholder, path, nextStart, end, info, caseSensitive)

    if (lookup !== null) {
      if (placeholder.name === '__proto__') {
        setOwn(lookup.params, placeholder.name, current)
      } else {
        lookup.params[placeholder.name] = current
      }
      return lookup
    }
  }

  return null
}

export class Router<T = any> {
  public caseSensitive = true

  constructor(public root: RouteNode<T> = new RouteNode<T>('', 0)) {}

  getPath(path: string) {
    const result = stripSlashes(path).split('/')

    if (!this.caseSensitive) {
      return result.map((p) => (p.startsWith(':') ? p : p.toLowerCase()))
    }

    return result
  }

  insert(path: string, data: T) {
    return this.root.insert(this.getPath(path), data)
  }

  remove(path: string) {
    return this.root.remove(this.getPath(path))
  }

  lookup(path: string) {
    if (typeof path !== 'string') {
      return null
    }

    let start = 0
    let end = path.length

    while (start < end && path.charCodeAt(start) === 47) {
      start++
    }

    while (end > start && path.charCodeAt(end - 1) === 47) {
      end--
    }

    return lookupPath(this.root, path, start, end, { params: {} }, this.caseSensitive)
  }
}
