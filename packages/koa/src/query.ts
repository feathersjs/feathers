import qs, { IParseOptions } from 'qs'
import { Application } from './declarations'

type QueryRequest = {
  querystring: string
  _querycache?: { [key: string]: any }
  query: any
}

/**
 * Installs a secure extended querystring parser on a Koa application.
 * Uses `qs` with prototype pollution protection disabled overrides and a
 * null-prototype cache so keys like `__proto__` never resolve to shared
 * prototype members.
 */
export const queryParser = <S = any, C = any>(app: Application<S, C>, options: IParseOptions = {}) => {
  const parseOptions: IParseOptions = {
    ...options,
    allowPrototypes: false
  }

  Object.defineProperty(app.request, 'query', {
    enumerable: true,
    configurable: true,
    get(this: QueryRequest) {
      const str = this.querystring

      if (!str) {
        return {}
      }

      const cache = (this._querycache = this._querycache || Object.create(null))
      let query = cache[str]

      if (!query) {
        query = cache[str] = qs.parse(str, parseOptions)
      }

      return query
    },
    set(this: QueryRequest, obj: any) {
      this.querystring = qs.stringify(obj)
    }
  })

  return app
}
