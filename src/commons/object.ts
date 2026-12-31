// Returns true for objects that are not `null` or an array
export function isObject(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function hasOwn(target: object, key: PropertyKey) {
  return Object.prototype.hasOwnProperty.call(target, key)
}

export function setOwn<T extends object>(target: T, key: PropertyKey, value: unknown): T {
  return Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true })
}

// Copies own enumerable properties like Object.assign without triggering the `__proto__` setter
export function assignOwn<T extends object>(target: T, ...sources: any[]): T {
  for (const source of sources) {
    if (source === null || source === undefined) continue

    const object = Object(source)

    if (!hasOwn(object, '__proto__')) {
      Object.assign(target, source)
      continue
    }

    for (const key of Reflect.ownKeys(object)) {
      const descriptor = Object.getOwnPropertyDescriptor(object, key)

      if (descriptor?.enumerable) {
        const value = (object as any)[key]

        if (key === '__proto__') {
          setOwn(target, key, value)
        } else {
          ;(target as any)[key] = value
        }
      }
    }
  }

  return target
}

// Returns a shallow copy of `source` with only the given own keys whose values are not `undefined`
export function pick<T extends object, K extends keyof T>(source: T, ...keys: K[]): Partial<Pick<T, K>> {
  const result: Partial<Pick<T, K>> = {}

  for (const key of keys) {
    if (hasOwn(source, key) && source[key] !== undefined) {
      setOwn(result, key, source[key])
    }
  }

  return result
}

// Returns a shallow copy of `source` without the given keys
export function omit<T extends object, K extends keyof T>(source: T, ...keys: K[]): Omit<T, K> {
  const result = { ...source }

  for (const key of keys) {
    delete result[key]
  }

  return result
}
