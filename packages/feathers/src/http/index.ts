import type { Application, HookContext, Params } from '../index.js'
import type { Middleware } from './middleware.js'
import { BadRequest, MethodNotAllowed, NotFound } from '../errors.js'
import { hooks, middleware } from '../hooks/index.js'
import * as utils from './utils.js'
import { BODY_METHODS, bodyParser, errorHandler, queryParser } from './middleware.js'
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

function handleResponse(request: Request, context: HookContext) {
  const { status, headers: responseHeaders, body } = utils.getResponse(context)
  const init = {
    status,
    headers: {
      'access-control-allow-origin': request.headers.get('Origin') || '*',
      vary: 'Origin',
      ...(responseHeaders as Record<string, string>)
    }
  }

  if (!body) {
    return new Response(null, init)
  }

  return Response.json(body, init)
}

function handleAsyncIterable(request: Request, context: HookContext) {
  const iterator: AsyncIterator<unknown> = context.result[Symbol.asyncIterator]()
  const encoder = new TextEncoder()
  // Not awaited since a generator only returns once its pending `await` is settled
  const stopIterator = () => {
    Promise.resolve(iterator.return?.()).catch(() => {})
  }
  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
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
      // An error thrown by the iterator errors the stream
      const { done, value } = await iterator.next()

      if (request.signal.aborted) {
        return
      }

      if (done) {
        controller.close()
      } else {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(value)}\n\n`))
        } catch (error) {
          stopIterator()
          throw error
        }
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
      connection: 'keep-alive'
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
      result[name] = value === routeParams[name] ? value : decodeURIComponent(value)
    } catch (_error) {
      throw new BadRequest(`Invalid URL parameter '${name}'`)
    }
  }

  return result
}

export function createHandler(
  app: Application,
  mw: Middleware[] = [errorHandler(), queryParser(), bodyParser()]
) {
  const handler = async (request: Request, ...rest: unknown[]) => {
    const [params = {}, data] = rest as [Params, Record<string, unknown> | null]
    const url = new URL(request.url)
    const lookup = app.lookup(url.pathname)
    const headers = params.headers || Object.fromEntries(request.headers)

    if (lookup === null) {
      throw new NotFound(`Path ${url.pathname} not found`)
    }

    if (BODY_METHODS.includes(request.method) && data === null) {
      throw new BadRequest('Invalid request body')
    }

    // lookup the route for the request
    const { service, params: lookupParams } = lookup

    if (request.method === 'OPTIONS') {
      const { methods } = getServiceOptions(service)
      const httpMethods = new Set(
        methods.map((name) => serviceToHttpMethod[name as keyof typeof serviceToHttpMethod] || 'POST')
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
      throw new MethodNotAllowed(`Method \`${method}\` is not supported by this endpoint.`)
    }

    // Create the arguments for the service method.
    const createArguments =
      utils.argumentsFor[method as keyof typeof utils.argumentsFor] || utils.argumentsFor.default

    // Create the params object
    const serviceParams: HttpParams<any> = {
      provider: 'rest',
      request,
      headers,
      route,
      ...params
    }

    // Create the hook context.
    const hookContext = createContext(service, method, { http: {} })
    // Run the service method.
    const args = createArguments({ id, data, params: serviceParams })
    const context = await (service as any)[method](...args, hookContext)

    if (context.result instanceof Response) {
      return context.result
    } else if (context.result?.[Symbol.asyncIterator]) {
      return handleAsyncIterable(request, context)
    } else {
      return handleResponse(request, context)
    }
  }

  return hooks(handler, middleware(mw).params('request', 'params', 'data'))
}
