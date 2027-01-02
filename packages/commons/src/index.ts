import { assignOwn, isObject, omit as feathersOmit, pick as feathersPick, setOwn } from 'feathers/commons'

export * from 'feathers/commons'
export { createDebug, noopDebug, setDebug } from 'feathers'
export type { DebugFunction, DebugInitializer } from 'feathers'

export type KeyValueCallback<T> = (value: any, key: string) => T

/**
 * Return a shallow copy of the object with only the keys provided
 */
export function pick(source: any, ...keys: string[]): any {
  return feathersPick(source, ...keys)
}

/**
 * Return a shallow copy of the object with the keys removed
 */
export function omit(source: any, ...keys: string[]): any {
  return feathersOmit(source, ...keys)
}

/**
 * If the object is an array, it will iterate over every element.
 * Otherwise, it will iterate over every key in the object.
 */
export function each(obj: Record<string, any> | any[], callback: KeyValueCallback<void>) {
  if (Array.isArray(obj)) {
    obj.forEach(callback as any)
  } else if (isObject(obj)) {
    Object.keys(obj).forEach((key) => callback(obj[key], key))
  }
}

/**
 * Check if some values in the object pass the test implemented by the provided function
 */
export function some(value: Record<string, any>, callback: KeyValueCallback<boolean>) {
  return Object.keys(value).some((key) => callback(value[key], key))
}

/**
 * Check if all values in the object pass the test implemented by the provided function
 */
export function every(value: Record<string, any>, callback: KeyValueCallback<boolean>) {
  return Object.keys(value).every((key) => callback(value[key], key))
}

/**
 * @deprecated use `Object.keys` instead
 */
export function keys(obj: any) {
  return Object.keys(obj)
}

/**
 * @deprecated use `Object.values` instead
 */
export function values(obj: any) {
  return Object.values(obj)
}

/**
 * Check if values in the source object are equal to the target object
 */
export function isMatch(target: any, source: any) {
  return Object.keys(source).every((key) => target[key] === source[key])
}

/**
 * Check if the object is empty
 */
export function isEmpty(obj: any) {
  return Object.keys(obj).length === 0
}

/**
 * Check if the value is an object or an array
 */
export function isObjectOrArray(value: any): value is Record<string, any> | any[] {
  return typeof value === 'object' && value !== null
}

/**
 * @deprecated use `Object.assign` instead.
 */
export function extend(first: any, ...rest: any[]) {
  return assignOwn(first, ...rest)
}

/**
 * Recursively merge the source object into the target object
 */
export function merge(target: any, source: any) {
  if (isObject(target) && isObject(source)) {
    Object.keys(source).forEach((key) => {
      // Skip prototype-polluting keys (e.g. JSON-parsed `__proto__`)
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return
      }

      if (isObject(source[key])) {
        if (!target[key]) {
          setOwn(target, key, {})
        }

        merge(target[key], source[key])
      } else {
        setOwn(target, key, source[key])
      }
    })
  }

  return target
}

/**
 * Duck-checks if an object looks like a promise
 */
export function isPromise(result: any): result is Promise<any> {
  return isObject(result) && typeof result.then === 'function'
}

export function createSymbol(name: string) {
  return typeof Symbol !== 'undefined' ? Symbol.for(name) : name
}

// A set of lodash-y utility functions that use ES6.
// The `feathers` package replaced `_` with standalone functions so the
// compatibility layer provides the full v5 `_` API here.
export const _ = {
  each,
  some,
  every,
  keys,
  values,
  isMatch,
  isEmpty,
  isObject,
  isObjectOrArray,
  extend,
  omit,
  pick,
  merge,
  isPromise,
  createSymbol
}

export default _
