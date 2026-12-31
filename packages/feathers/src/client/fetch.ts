import { Params, Id, Query, NullableId } from '../declarations.js'
import { BadRequest, Timeout, Unavailable, convert, errors } from '../errors.js'
import { pick, stripSlashes } from '../commons/index.js'
import { protectedProperties } from '../service.js'

// Properties JavaScript looks up on its own, e.g. when awaiting or stringifying a service
const nonRemoteProperties = ['then', 'toJSON']

function toError(
  error: Error & { code: string; address?: string; port?: number; config?: unknown },
  status?: number
) {
  if (error.code === 'ECONNREFUSED') {
    return new Unavailable(error.message, pick(error, 'address', 'port', 'config'))
  }

  return convert(error, status)
}

function withTimeout<T>(promise: Promise<T>, timeout: number): Promise<T> {
  if (!(timeout > 0)) {
    return promise
  }

  let timer: ReturnType<typeof setTimeout>
  const timedOut = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Timeout(`Received nothing from the event stream for ${timeout} ms`)),
      timeout
    )
  })

  return Promise.race([promise, timedOut]).finally(() => clearTimeout(timer))
}

export interface FetchClientParams extends Params {
  connection?: any
  /**
   * Fail event streams that send heartbeats if nothing has been received for this many
   * milliseconds. Streams without heartbeats never time out since they can be idle.
   */
  heartbeatTimeout?: number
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
      return this.handleEventStream(response, params.heartbeatTimeout)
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
        // The server does not accept custom method calls without a body
        body: body === undefined ? {} : body
      },
      params
    )
  }

  async *handleEventStream(res: Response, heartbeatTimeout = 0) {
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    // The parts of the last line that is still incomplete
    let pending: string[] = []
    let data: string[] = []
    let endsWithCR = false
    let hasHeartbeat = false

    try {
      while (true) {
        const { value, done } = await withTimeout(reader.read(), hasHeartbeat ? heartbeatTimeout : 0)

        if (done) {
          break
        }

        const text = decoder.decode(value, { stream: true })

        if (text === '') {
          continue
        }

        // Lines can end with \r\n, \n or \r and \r\n can be split between two chunks
        const lines = (endsWithCR && text[0] === '\n' ? text.substring(1) : text).split(/\r\n|\n|\r/)

        endsWithCR = text.endsWith('\r')

        const incomplete = lines.pop()

        for (let line of lines) {
          if (pending.length > 0) {
            line = pending.join('') + line
            pending = []
          }

          if (line.startsWith('data:')) {
            data.push(line.substring(line[5] === ' ' ? 6 : 5))
          } else if (line.startsWith(':')) {
            hasHeartbeat = true
          } else if (line === '' && data.length > 0) {
            // An empty line ends the event
            const event = data.join('\n')

            data = []

            if (event) {
              yield JSON.parse(event)
            }
          }
        }

        if (incomplete) {
          pending.push(incomplete)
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

  async find(params?: P) {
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

  async create(data: D, params?: P) {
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
