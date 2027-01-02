import type { Query } from '../declarations.js'
import type { FetchClientParams } from './fetch.js'

// Utility type to pick only the `query` property from Params if it exists
type QueryParams<T> = T extends { query?: infer Q } ? { query?: Q } : never

type ArgsOf<T> = T extends (...args: infer A) => any ? A : never

type ArgOf<T, I extends number> = I extends keyof ArgsOf<T> ? ArgsOf<T>[I] : never

type WithParams<Base extends any[], T, I extends number, X> = I extends keyof ArgsOf<T>
  ? [...Base, Omit<X, 'query'> & QueryParams<ArgsOf<T>[I]>] | Base
  : [...Base, Omit<X, 'query'> & { query?: Query }] | Base

// Infer the types of `id`, `data`, and `params` for a given method signature
type MethodParams<K, T, X> = T extends (...args: any[]) => any
  ? K extends 'find'
    ? WithParams<[], T, 0, X>
    : K extends 'update' | 'patch'
      ? WithParams<[ArgOf<T, 0>, ArgOf<T, 1>], T, 2, X>
      : WithParams<[ArgOf<T, 0>], T, 1, X>
  : never

// Infer the return type of a given method
type MethodReturnType<T> = T extends (...args: any[]) => infer R ? R : any

// Define a type that represents the methods and their inferred types
export type PublicServiceMethods<S, X = FetchClientParams> = {
  [K in keyof S]: S[K] extends (...args: any[]) => Promise<any>
    ? (...args: MethodParams<K, S[K], X>) => MethodReturnType<S[K]>
    : never
}

type ConditionalPick<Base, Condition> = {
  [Key in keyof Base]: Key extends Condition ? Base[Key] : never
}

type NonNeverKeys<T> = {
  [Key in keyof T]: T[Key] extends never ? never : Key
}[keyof T]

type ConditionalPublicMethods<T, Keys> = Pick<T, NonNeverKeys<ConditionalPick<T, Keys>>>

type DefaultMethodNames = 'create' | 'find' | 'get' | 'update' | 'remove' | 'patch'

type CustomMethodNames<S> = S extends { customMethods: readonly (infer M)[] } ? Extract<M, string> : never

export type ClientServices<ST, X = FetchClientParams> = {
  [K in keyof ST]: ConditionalPublicMethods<
    PublicServiceMethods<ST[K], X>,
    DefaultMethodNames | CustomMethodNames<ST[K]>
  >
}
