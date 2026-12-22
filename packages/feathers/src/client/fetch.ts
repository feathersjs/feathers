import { Params, Id, Query, NullableId } from '../declarations.js'
import { BadRequest, Unavailable, convert, errors } from '../errors.js'
import { _, stripSlashes } from '../commons.js'
import { protectedProperties } from '../service.js'

// Properties JavaScript looks up on its own, e.g. when awaiting or stringifying a service
const nonRemoteProperties = ['then', 'toJSON']

function toError(error: Error & { code: string }, status?: number) {
  if (error.code === 'ECONNREFUSED') {
    return new Unavailable(error.message, _.pick(error, 'address', 'port', 'config'))
  }

  return convert(error, status)
}

export interface FetchClientParams extends Params {
  connection?: any
}

interface FetchClientSettings {
  name: string
  baseUrl: string
  connection: typeof fetch
  stringify: (query: Query) => string
  events?: string[]
}

export type RequestOptions = Omit<RequestInit, 'body'> & { url: string; body?: unknown }

export class FetchClient<T = any, D = Partial<T>, P extends Params = FetchClientParams> {
  name: string
  base: string
  connection: typeof fetch
  stringify: (query: Query) => string
  events?: string[]

  constructor(settings: FetchClientSettings) {
    this.name = stripSlashes(settings.name)
    this.connection = settings.connection
    this.base = `${settings.baseUrl}/${this.name}`
    this.stringify = settings.stringify
    this.events = settings.events
  }

  makeUrl(query: Query, id?: string | number | null, route?: { [key: string]: string }) {
    let url = this.base

    if (route) {
      url = url.replace(/\/:([^/]+)/g, (placeholder, key) =>
        Object.prototype.hasOwnProperty.call(route, key) ? `/${route[key]}` : placeholder
      )
    }

    if (typeof id !== 'undefined' && id !== null) {
      url += `/${encodeURIComponent(id)}`
    }

    return url + this.getQuery(query || {})
  }

  getQuery(query: Query) {
    const queryString = this.stringify(query)

    return queryString ? `?${queryString}` : ''
  }

  async request(options: RequestOptions, params: FetchClientParams = {}) {
    const { url, ...requestInit } = options
    const fetchOptions: RequestInit = {
      ...requestInit,
      ...params.connection
    }

    fetchOptions.headers = {
      Accept: 'application/json',
      ...fetchOptions.headers,
      ...params.headers
    }

    if (options.body !== undefined && options.body !== null) {
      // Pass through FormData directly (browser sets Content-Type with boundary)
      if (options.body instanceof FormData) {
        fetchOptions.body = options.body
      } else if (options.body instanceof ReadableStream) {
        // Pass through ReadableStream directly for streaming uploads
        fetchOptions.body = options.body
        // @ts-expect-error duplex is required for streaming bodies
        fetchOptions.duplex = 'half'
        // Default to application/octet-stream if no Content-Type specified
        fetchOptions.headers = {
          'Content-Type': 'application/octet-stream',
          ...fetchOptions.headers
        }
      } else {
        fetchOptions.body = JSON.stringify(options.body)
        fetchOptions.headers = {
          'Content-Type': 'application/json',
          ...fetchOptions.headers
        }
      }
    }

    const response = await this.connection(url, fetchOptions)

    await this.checkStatus(response)

    if (response.status === 204) {
      return null
    }

    if (response.headers.get('content-type')?.startsWith('text/event-stream')) {
      return this.handleEventStream(response)
    }

    return response.json()
  }

  callCustomMethod(method: string, body: unknown, params: FetchClientParams) {
    return this.request(
      {
        url: this.makeUrl(params?.query, null, params?.route),
        method: 'POST',
        headers: {
          'X-Service-Method': method
        },
        body
      },
      params
    )
  }

  async *handleEventStream(res: Response) {
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    try {
      while (true) {
        const { value, done } = await reader.read()

        if (done) {
          break
        }

        buffer += decoder.decode(value, { stream: true })

        // SSE events are separated by an empty line
        const events = buffer.split(/\r\n\r\n|\n\n|\r\r/)
        // Keep the last potentially incomplete event in the buffer
        buffer = events.pop() || ''

        for (const event of events) {
          const data = event
            .split(/\r\n|\n|\r/)
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.substring('data:'.length).replace(/^ /, ''))
            .join('\n')

          if (data) {
            yield JSON.parse(data)
          }
        }
      }
    } finally {
      // Close the connection when the consumer stops early
      reader.cancel().catch(() => {})
    }
  }

  async checkStatus(response: Response) {
    if (response.ok) {
      return response
    }

    const ErrorClass = (errors as any)[response.status] || Error

    let error: Error & { response: Response } = new ErrorClass('JSON parsing error')

    try {
      const data = await response.json()

      error = await toError(data, response.status)
    } catch (_error) {}

    error.response = response

    throw error
  }

  _find(params: P = {} as P) {
    return this.request(
      {
        url: this.makeUrl(params.query, null, params.route),
        method: 'GET',
        headers: Object.assign({}, params.headers)
      },
      params
    )
  }

  find(params?: P) {
    return this._find(params)
  }

  async _get(id: Id, params: P = {} as P) {
    if (id === null || typeof id === 'undefined') {
      throw new BadRequest("id for 'get' can not be null of undefined")
    }

    return this.request(
      {
        url: this.makeUrl(params.query, id, params.route),
        method: 'GET'
      },
      params
    )
  }

  get(id: Id, params?: P) {
    return this._get(id, params)
  }

  _create(data: D, params: P = {} as P) {
    return this.request(
      {
        url: this.makeUrl(params.query, null, params.route),
        body: data,
        method: 'POST'
      },
      params
    )
  }

  create(data: D, params?: P) {
    return this._create(data, params)
  }

  async _update(id: NullableId, data: D, params: P = {} as P) {
    if (typeof id === 'undefined') {
      throw new Error("id for 'update' can not be undefined, only 'null' when updating multiple entries")
    }

    return this.request(
      {
        url: this.makeUrl(params.query, id, params.route),
        body: data,
        method: 'PUT'
      },
      params
    )
  }

  update(id: NullableId, data: D, params?: P) {
    return this._update(id, data, params)
  }

  async _patch(id: NullableId, data: D, params: P = {} as P) {
    if (typeof id === 'undefined') {
      throw new Error("id for 'patch' can not be undefined, only 'null' when updating multiple entries")
    }

    return this.request(
      {
        url: this.makeUrl(params.query, id, params.route),
        body: data,
        method: 'PATCH'
      },
      params
    )
  }

  patch(id: NullableId, data: D, params?: P) {
    return this._patch(id, data, params)
  }

  async _remove(id: NullableId, params: P = {} as P) {
    if (typeof id === 'undefined') {
      throw new Error("id for 'remove' can not be undefined, only 'null' when removing multiple entries")
    }

    return this.request(
      {
        url: this.makeUrl(params.query, id, params.route),
        method: 'DELETE'
      },
      params
    )
  }

  remove(id: NullableId, params?: P) {
    return this._remove(id, params)
  }
}

export class ProxiedFetchClient<
  T = any,
  D = Partial<T>,
  P extends Params = FetchClientParams
> extends FetchClient<T, D, P> {
  constructor(settings: FetchClientSettings) {
    super(settings)

    // Create and return a proxy after construction is complete
    const proxy = new Proxy(this, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver)
        if (value !== undefined) {
          return value
        }

        // Proxy other custom methods
        if (
          typeof prop === 'string' &&
          !prop.startsWith('_') &&
          !prop.startsWith('Symbol(') &&
          !protectedProperties.includes(prop) &&
          !nonRemoteProperties.includes(prop)
        ) {
          return function (data: any, params?: P) {
            return target.callCustomMethod(prop, data, params)
          }
        }

        return undefined
      }
    })

    return proxy
  }
}
