import { _ as feathersUtils } from 'feathers/commons'

export * from 'feathers/commons'

// Checks for an own (not inherited) property, also on objects that shadow
// or lack `hasOwnProperty`
export function hasOwn(target: object, key: PropertyKey) {
  return Object.prototype.hasOwnProperty.call(target, key)
}

// Sets an own, enumerable property. Unlike assignment, this stores keys like
// `__proto__` as a plain key instead of changing the object's prototype
export function setOwn<T extends object>(target: T, key: PropertyKey, value: unknown): T {
  return Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true })
}

/**
 * Local override of the shared utilities to include fixes that have not been
 * released in the `feathers` package yet (prototype pollution in `_.merge`).
 */
export const _ = {
  ...feathersUtils,

  // Recursively merge the source object into the target object
  merge(target: any, source: any) {
    if (_.isObject(target) && _.isObject(source)) {
      Object.keys(source).forEach((key) => {
        // Skip prototype-polluting keys (e.g. JSON-parsed `__proto__`)
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
          return
        }

        if (_.isObject(source[key])) {
          if (!target[key]) {
            Object.assign(target, { [key]: {} })
          }

          _.merge(target[key], source[key])
        } else {
          Object.assign(target, { [key]: source[key] })
        }
      })
    }

    return target
  }
}
