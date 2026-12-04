import * as feathersHttp from 'feathers/http'

/**
 * Local override of the HTTP helpers to include fixes that have not been
 * released in the `feathers` package yet (mapping HEAD requests like GET).
 */
export const http = {
  ...feathersHttp,

  getServiceMethod(_httpMethod: string, id: unknown, headerOverride?: string) {
    const httpMethod = _httpMethod.toLowerCase()

    if (httpMethod === 'head') {
      return feathersHttp.getServiceMethod('GET', id, headerOverride)
    }

    return feathersHttp.getServiceMethod(_httpMethod, id, headerOverride)
  }
}

export { Channel, CombinedChannel } from '@feathersjs/feathers'
export * from './socket/index.js'
