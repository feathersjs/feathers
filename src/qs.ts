/**
 * High-performance query string parser and stringifier.
 * Wire-format compatible with qs@6 default options:
 *   - Bracket notation for nesting: a[b][c]=v
 *   - Numeric bracket indices for arrays: a[0]=x&a[1]=y
 *   - All parsed values are strings
 *   - Array index limit of 2000 (indices beyond the limit are silently dropped)
 *   - Nesting depth limit of 10 instead of 5 (deeper segments kept as literal bracket keys)
 *   - Keys inherited from Object.prototype (__proto__, constructor, toString...) and `prototype` ignored
 *   - Malformed percent-encoding falls back to raw string (not dropped)
 *   - Empty bracket notation a[]=x treated as implicit sequential index
 *   - Parameter count limit of 2000 (pairs beyond the limit are silently dropped)
 *   - Stringify throws for everything the limits above would drop or change when parsing, since a
 *     query that lost some of its filters can match more records than intended
 */
import { BadRequest } from './errors.js'

// ---------------------------------------------------------------------------
// Shared constants
// ---------------------------------------------------------------------------

/** Indices strictly less than this become array elements; >= are silently dropped. */
const ARRAY_INDEX_LIMIT = 2000
/** Maximum bracket nesting depth before remaining segments are kept as literals. */
const DEPTH_LIMIT = 10
/** Maximum number of key=value pairs to parse before silently dropping the rest. */
const PARAMETER_LIMIT = 2000
const UNSAFE_KEYS = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype'])

// ---------------------------------------------------------------------------
// Stringify
// ---------------------------------------------------------------------------

type StringifyValue =
  string | number | boolean | null | undefined | Date | StringifyValue[] | { [key: string]: StringifyValue }
export type StringifyInput = Record<string, StringifyValue> | StringifyValue[]

function stringifyValue(prefix: string, value: StringifyValue, pairs: string[], depth: number): void {
  if (value === undefined) return

  if (depth > DEPTH_LIMIT) {
    throw new BadRequest(`Query can not be nested more than ${DEPTH_LIMIT} levels deep`)
  }

  if (value === null) {
    pairs.push(encodeURIComponent(prefix) + '=')
    return
  }

  if (value instanceof Date) {
    pairs.push(encodeURIComponent(prefix) + '=' + encodeURIComponent(value.toISOString()))
    return
  }

  if (Array.isArray(value)) {
    if (value.length > ARRAY_INDEX_LIMIT) {
      throw new BadRequest(`Query array '${prefix}' can not have more than ${ARRAY_INDEX_LIMIT} entries`)
    }

    for (let i = 0; i < value.length; i++) {
      stringifyValue(`${prefix}[${i}]`, value[i], pairs, depth + 1)
    }
    return
  }

  if (typeof value === 'object') {
    for (const key of Object.keys(value)) {
      stringifyValue(`${prefix}[${key}]`, (value as Record<string, StringifyValue>)[key], pairs, depth + 1)
    }
    return
  }

  pairs.push(encodeURIComponent(prefix) + '=' + encodeURIComponent(String(value)))
}

export function stringify(obj: StringifyInput): string {
  if (!obj || typeof obj !== 'object') return ''

  const pairs: string[] = []

  for (const key of Object.keys(obj)) {
    stringifyValue(key, (obj as Record<string, StringifyValue>)[key], pairs, 1)
  }

  if (pairs.length > PARAMETER_LIMIT) {
    throw new BadRequest(`Query can not have more than ${PARAMETER_LIMIT} values`)
  }

  return pairs.join('&')
}

// ---------------------------------------------------------------------------
// Parse
// ---------------------------------------------------------------------------

/** Hoisted regex for bracket segment extraction — reused across calls. */
const BRACKET_RE = /\[([^\]]*)\]/g

/**
 * Split a bracket-notation key into path segments, respecting depth limit.
 * 'filter[status]'        → ['filter', 'status']
 * 'a[0][b]'               → ['a', '0', 'b']
 * '$limit'                → ['$limit']
 * 'a[0][1]...[9][10]'     → ['a', '0', '1', ..., '8', '[9][10]']  (depth 10)
 */
function splitPath(key: string): string[] {
  const bracket = key.indexOf('[')

  if (bracket === -1) return [key]

  // A key that starts with '[' has an empty root — skip the empty root segment.
  const root = key.slice(0, bracket)
  const rest = key.slice(bracket)

  const segments: string[] = []
  if (root !== '') segments.push(root)

  BRACKET_RE.lastIndex = 0
  let m: RegExpExecArray | null
  let depth = segments.length // root counts as depth 1 if present

  while ((m = BRACKET_RE.exec(rest)) !== null) {
    if (depth >= DEPTH_LIMIT) {
      // Append remaining bracket string as a literal final segment
      segments.push(rest.slice(m.index))
      break
    }
    segments.push(m[1])
    depth++
  }

  // No bracket pairs matched — treat entire key as a literal (e.g., `[=toString`)
  if (segments.length === 0) return [key]

  return segments
}

/**
 * Compact a plain object whose own keys are all non-negative integers
 * strictly less than ARRAY_INDEX_LIMIT into a dense array.
 * Called recursively after the full key tree is built.
 */
function compactArrays(obj: Record<string, any>): any {
  const keys = Object.keys(obj)

  // Recurse into children first
  for (const key of keys) {
    if (obj[key] !== null && typeof obj[key] === 'object' && !Array.isArray(obj[key])) {
      obj[key] = compactArrays(obj[key])
    }
  }

  if (keys.length === 0) return obj

  // Check if all own keys are non-negative integers
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]
    const code = key.charCodeAt(0)
    const n = Number(key)

    if (code < 48 || code > 57 || !Number.isInteger(n) || n < 0 || String(n) !== key) {
      return obj
    }
  }

  // Integer-index keys are already enumerated in ascending numeric order
  const arr: any[] = []
  for (let i = 0; i < keys.length; i++) {
    arr.push(obj[keys[i]])
  }
  return arr
}

function isOutOfRange(key: string): boolean {
  if (key === '') return false

  const code = key.charCodeAt(0)

  if (code < 48 || code > 57) {
    if (code > 127) {
      const n = Number(key)
      return Number.isInteger(n) && n >= ARRAY_INDEX_LIMIT
    }

    if (code !== 43 && code !== 45 && code !== 46 && code !== 32 && (code < 9 || code > 13)) {
      return false
    }
  }

  const n = Number(key)
  return Number.isInteger(n) && n >= ARRAY_INDEX_LIMIT
}

/** Repeated keys become arrays. Their `length` and methods can not be set, e.g. a=x&a=y&a[length]=z */
function isArrayProperty(node: Record<string, any>, key: string): boolean {
  return Array.isArray(node) && key in Array.prototype
}

/** Tracks from where to look for the next free index of an object or array. */
type NextIndices = Map<object, number>

/**
 * Get the next free index for the empty bracket notation a[]=x. Indices are never
 * removed so the search can continue where the previous one stopped.
 */
function getNextIndex(node: Record<string, any>, nextIndices: NextIndices): string {
  let index = nextIndices.get(node) || 0

  while (Object.prototype.hasOwnProperty.call(node, String(index))) {
    index++
  }

  nextIndices.set(node, index)

  return String(index)
}

/**
 * Set a value at a deep path inside result, creating intermediaries as needed.
 * Empty-string segments (from a[]=x notation) are converted to implicit
 * sequential indices within that parent object.
 */
function setDeep(root: Record<string, any>, keys: string[], value: string, nextIndices: NextIndices): void {
  let node = root

  for (let i = 0; i < keys.length - 1; i++) {
    let key = keys[i]

    // Empty bracket a[]=x — resolve to next sequential numeric index
    if (key === '') {
      key = getNextIndex(node, nextIndices)
    }

    if (isArrayProperty(node, key)) return

    if (node[key] === undefined || node[key] === null || typeof node[key] !== 'object') {
      node[key] = {}
    }
    node = node[key]
  }

  let last = keys[keys.length - 1]

  // Empty bracket a[]=x — resolve to next sequential numeric index
  if (last === '') {
    last = getNextIndex(node, nextIndices)
  }

  if (isArrayProperty(node, last)) return

  if (node[last] === undefined) {
    node[last] = value
  } else if (Array.isArray(node[last])) {
    node[last].push(value)
  } else {
    // Repeated scalar key — promote to array
    node[last] = [node[last], value]
  }
}

/** Decode a URI component, falling back to the raw string on malformed input. */
function safeDecode(s: string): string {
  const hasPercent = s.indexOf('%') !== -1
  const hasPlus = s.indexOf('+') !== -1

  if (!hasPercent && !hasPlus) return s

  const value = hasPlus ? s.replace(/\+/g, ' ') : s

  if (!hasPercent) return value

  try {
    return decodeURIComponent(value)
  } catch {
    return s
  }
}

export function parse(str: string): Record<string, any> {
  if (!str) return {}

  const result: Record<string, any> = {}
  const nextIndices: NextIndices = new Map()
  let count = 0
  let mayHaveArrays = false

  for (const pair of str.split('&')) {
    if (!pair) continue
    if (++count > PARAMETER_LIMIT) break

    // qs@6-compatible: prefer `]=` to split on (handles `=` inside brackets)
    const bracketEq = pair.indexOf(']=')
    const eq = bracketEq === -1 ? pair.indexOf('=') : bracketEq + 1
    const rawKey = eq === -1 ? pair : pair.slice(0, eq)
    const rawVal = eq === -1 ? '' : pair.slice(eq + 1)

    const key = safeDecode(rawKey)
    const val = safeDecode(rawVal)

    if (!key) continue

    if (key.indexOf('[') === -1) {
      if (UNSAFE_KEYS.has(key) || isOutOfRange(key)) continue

      if (result[key] === undefined) {
        result[key] = val
      } else if (Array.isArray(result[key])) {
        result[key].push(val)
      } else {
        result[key] = [result[key], val]
      }
      continue
    }

    const keys = splitPath(key)
    let valid = true

    // Validate all segments before mutating — prevents empty parent shells
    for (let i = 0; i < keys.length; i++) {
      const segment = keys[i]
      const code = segment.charCodeAt(0)

      if (UNSAFE_KEYS.has(segment) || isOutOfRange(segment)) {
        valid = false
        break
      }

      if (segment === '' || (code >= 48 && code <= 57)) {
        mayHaveArrays = true
      }
    }

    if (!valid) continue

    setDeep(result, keys, val, nextIndices)
  }

  if (mayHaveArrays) {
    // Compact nested objects into arrays (but not the root — top-level keys are
    // never from bracket notation, matching qs@6 behavior)
    for (const key of Object.keys(result)) {
      if (result[key] !== null && typeof result[key] === 'object' && !Array.isArray(result[key])) {
        result[key] = compactArrays(result[key])
      }
    }
  }

  return result
}
