import type { Application, HookContext, Http, Params } from '../index.js'
import type { NextFunction } from '../hooks/index.js'
import type { HandlerContext, Middleware } from './middleware.js'
import { hasOwn, setOwn } from '../commons/index.js'
import { BadRequest, MethodNotAllowed, NotFound } from '../errors.js'
import { hooks, middleware } from '../hooks/index.js'
import * as utils from './utils.js'
import { BODY_METHODS, bodyParser, errorHandler, queryParser } from './middleware.js'
import { encodeEvent, HEARTBEAT } from './event-stream.js'
import { createContext, defaultServiceMethods, getServiceOptions } from '../index.js'

export type HttpParams<Q> = Params<Q> & {
  request?: Request
}

export * from './middleware.js'
export * from './sse.service.js'
export * from './utils.js'

export const serviceToHttpMethod = {
  find: 'GET',
  get: 'GET',
  create: 'POST',
  update: 'PUT',
  patch: 'PATCH',
  remove: 'DELETE'
} as const

export const CORS_HEADERS = [
  'accept',
  'accept-language',
  'content-language',
  'content-type',
  'range',
  'authorization',
  utils.METHOD_HEADER
]

// Responses with these status codes can not have a body
const NULL_BODY_STATUS = [101, 204, 205, 304]

function handleResponse(request: Request, context: HookContext) {
  const { status, headers: responseHeaders, body } = utils.getResponse(context)
  const headers = new Headers({
    'access-control-allow-origin': request.headers.get('Origin') || '*',
    vary: 'Origin'
  })

  for (const [name, value] of Object.entries(responseHeaders as Http['headers'])) {
    // The default `vary` header has to stay since the response depends on the origin
    if (name.toLowerCase() !== 'vary') {
      headers.delete(name)
    }

    for (const entry of Array.isArray(value) ? value : [value]) {
      headers.append(name, entry)
    }
  }

  if (!body || NULL_BODY_STATUS.includes(status)) {
    return new Response(null, { status, headers })
  }

  return Response.json(body, { status, headers })
}

/**
 * Removes the body from responses to `HEAD` requests, which otherwise are the same as for `GET`.
 */
async function headResponse(context: HandlerContext, next: NextFunction) {
  await next()

  if (context.request.method === 'HEAD' && context.result instanceof Response) {
    const { status, statusText, headers, body } = context.result

    body?.cancel().catch(() => {})
    context.result = new Response(null, { status, statusText, headers })
  }
}

export interface HandlerOptions {
  /**
   * How often to send a comment on event streams, in milliseconds. This keeps servers and proxies
   * from closing idle connections. Set to `0` to disable. Default: `8000`
   */
  heartbeatInterval?: number
}

function handleAsyncIterable(request: Request, context: HookContext, heartbeatInterval: number) {
  const iterator: AsyncIterator<unknown> = context.result[Symbol.asyncIterator]()
  let heartbeat: ReturnType<typeof setInterval> | undefined
  // Not awaited since a generator only returns once its pending `await` is settled
  const stopIterator = () => {
    clearInterval(heartbeat)
    try {
      Promise.resolve(iterator.return?.()).catch(() => {})
    } catch (_error) {}
  }
  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
      if (request.signal.aborted) {
        stopIterator()
        controller.close()
        return
      }

      if (heartbeatInterval > 0) {
        heartbeat = setInterval(() => {
          // Skip clients that have not read the previous data yet
          if (controller.desiredSize > 0) {
            controller.enqueue(HEARTBEAT)
          }
        }, heartbeatInterval)
      }

      request.signal.addEventListener(
        'abort',
        () => {
          stopIterator()
          try {
            controller.close()
          } catch (_error) {
            // The stream is already closed, cancelled or errored
          }
        },
        { once: true }
      )
    },
    async pull(controller) {
      try {
        const { done, value } = await iterator.next()

        if (request.signal.aborted) {
          return
        }

        if (done) {
          clearInterval(heartbeat)
          controller.close()
        } else {
          controller.enqueue(encodeEvent(value))
        }
      } catch (error) {
        // Throwing errors the stream
        stopIterator()
        throw error
      }
    },
    cancel: stopIterator
  })

  return new Response(readable, {
    headers: {
      'access-control-allow-origin': request.headers.get('Origin') || '*',
      vary: 'Origin',
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
      // Otherwise nginx holds events back until its buffer is full
      'x-accel-buffering': 'no'
    }
  })
}

/**
 * Decodes the URL parameters. Does not change the static `routeParams` from the service options.
 */
function decodeParams(params: { [key: string]: string } = {}, routeParams: { [key: string]: any } = {}) {
  const result: { [key: string]: string } = {}

  for (const [name, value] of Object.entries(params)) {
    try {
      const decoded =
        hasOwn(routeParams, name) && value === routeParams[name] ? value : decodeURIComponent(value)

      if (name === '__proto__') {
        setOwn(result, name, decoded)
      } else {
        result[name] = decoded
      }
    } catch (_error) {
      throw new BadRequest(`Invalid URL parameter '${name}'`, undefined, { captureStack: false })
    }
  }

  return result
}

export function createHandler(
  app: Application,
  mw: Middleware[] = [errorHandler(), queryParser(), bodyParser()],
  { heartbeatInterval = 8000 }: HandlerOptions = {}
) {
  const handler = async (request: Request, ...rest: unknown[]) => {
    const [params = {}, data] = rest as [Params, Record<string, unknown> | null]
    const url = new URL(request.url)
    const lookup = app.lookup(url.pathname)
    const headers = params.headers || Object.fromEntries(request.headers)

    if (lookup === null) {
      throw new NotFound(`Path ${url.pathname} not found`, undefined, { captureStack: false })
    }

    if (BODY_METHODS.includes(request.method) && data === null) {
      throw new BadRequest('Invalid request body', undefined, { captureStack: false })
    }

    // lookup the route for the request
    const { service, params: lookupParams } = lookup

    if (request.method === 'OPTIONS') {
      const { methods } = getServiceOptions(service)
      const httpMethods = new Set(
        methods.map((name) =>
          hasOwn(serviceToHttpMethod, name)
            ? serviceToHttpMethod[name as keyof typeof serviceToHttpMethod]
            : 'POST'
        )
      )
      // Handle CORS pre-flight request
      return new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-origin': headers.origin || '*',
          'access-control-allow-methods': [...httpMethods, 'OPTIONS'].join(', '),
          'access-control-allow-headers': CORS_HEADERS.join(', '),
          vary: 'Origin'
        }
      })
    }

    const { __id: id = null, ...route } = decodeParams(lookupParams, getServiceOptions(service).routeParams)
    // If the request has a method override header, use it instead of the request method.
    const methodOverride = headers[utils.METHOD_HEADER]
    // Get the service method for the request.
    const method = utils.getServiceMethod(request.method, id, methodOverride)
    // Get the methods supported by the service.
    const { methods } = getServiceOptions(service)

    // If the service does not support the requested method, throw an error.
    // Standard methods can only be called via their HTTP verb, not the method override header.
    if (
      (methods && !methods.includes(method)) ||
      (methodOverride !== undefined && defaultServiceMethods.includes(methodOverride))
    ) {
      throw new MethodNotAllowed(`Method \`${method}\` is not supported by this endpoint.`, undefined, {
        captureStack: false
      })
    }

    // Create the arguments for the service method.
    const createArguments = hasOwn(utils.argumentsFor, method)
      ? utils.argumentsFor[method as keyof typeof utils.argumentsFor]
      : utils.argumentsFor.default

    // Create the params object
    const query = utils.getQuery(request.method, params.query, data)
    const serviceParams: HttpParams<any> = {
      provider: 'rest',
      request,
      headers,
      route,
      ...params,
      ...(query !== params.query ? { query } : {})
    }

    // Create the hook context.
    const hookContext = createContext(service, method, { http: {} })
    // Run the service method.
    const args = createArguments({ id, data, params: serviceParams })
    const context = await (service as any)[method](...args, hookContext)

    if (context.result instanceof Response) {
      return context.result
    } else if (context.result?.[Symbol.asyncIterator]) {
      return handleAsyncIterable(request, context, heartbeatInterval)
    } else {
      return handleResponse(request, context)
    }
  }

  return hooks(handler, middleware([...mw, headResponse]).params('request', 'params', 'data'))
}
