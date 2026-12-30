import * as feathersHttp from 'feathers/http'

/**
 * Local override of the HTTP helpers to include fixes that have not been
 * released in the `feathers` package yet (mapping HEAD and QUERY requests
 * like GET and reading the query body for QUERY requests).
 */
export const http = {
  ...feathersHttp,

  getServiceMethod(_httpMethod: string, id: unknown, headerOverride?: string) {
    const httpMethod = _httpMethod.toLowerCase()

    if (httpMethod === 'head' || httpMethod === 'query') {
      return feathersHttp.getServiceMethod('GET', id, headerOverride)
    }

    return feathersHttp.getServiceMethod(_httpMethod, id, headerOverride)
  },

  getQuery(httpMethod: string, urlQuery: any, body: any) {
    const isQuery = httpMethod.toLowerCase() === 'query'
    const hasObjectBody = body !== null && typeof body === 'object' && !Array.isArray(body)

    return isQuery && hasObjectBody ? { ...urlQuery, ...body } : urlQuery
  }
}

export { Channel, CombinedChannel } from '@feathersjs/feathers'
export * from './socket/index.js'
