import type { Params, Service, Query } from '../index.js'
import type { HookContext, NextFunction } from '../hooks/index.js'
import { BadRequest, FeathersError, GeneralError, PayloadTooLarge } from '../errors.js'
import { parse } from '../qs.js'

interface RouteLookup {
  service: Service
  params: {
    [key: string]: any
  }
}

export const BODY_METHODS = ['POST', 'PUT', 'PATCH']
const BODY_PARSER_METHODS = [...BODY_METHODS, 'QUERY']

export interface HandlerContext extends HookContext {
  request: Request
  data: Record<string, unknown> | null
  params: Params & { http: Record<string, unknown> }
  lookup: RouteLookup | null
}

export type Middleware = (context: HandlerContext, next: NextFunction) => Promise<void>

function formDataToObject(
  formData: FormData | URLSearchParams
): Record<string, File | string | (File | string)[]> {
  const result: Record<string, File | string | (File | string)[]> = {}

  for (const key of new Set(formData.keys())) {
    // Would change the prototype of the result
    if (key === '__proto__') {
      continue
    }

    const values = formData.getAll(key) as (File | string)[]
    result[key] = values.length === 1 ? values[0] : values
  }

  return result
}

export const DEFAULT_MAX_BODY_SIZE = 10 * 1024 * 1024

export interface BodyParserOptions {
  /**
   * The maximum size of JSON, form-urlencoded and multipart bodies in bytes. Default: 10 MiB
   */
  maxSize?: number
  /**
   * Keep the body of `params.request` readable, for example to verify a webhook signature.
   * This keeps a second copy of the body in memory. Default: `false`
   */
  keepBody?: boolean
}

/**
 * Returns the request body, failing with a `PayloadTooLarge` error if it is larger than `maxSize`.
 */
function limitBody(request: Request, maxSize: number): Request | Response {
  const contentLength = request.headers.get('content-length')
  const hasLength = /^\d+$/.test(contentLength || '')

  if (hasLength && Number(contentLength) > maxSize) {
    throw new PayloadTooLarge(`Request body is larger than ${maxSize} bytes`, undefined, {
      captureStack: false
    })
  }

  if (!request.body) {
    return request
  }

  let size = 0
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength

      if (size > maxSize) {
        throw new PayloadTooLarge(`Request body is larger than ${maxSize} bytes`, undefined, {
          captureStack: false
        })
      }

      controller.enqueue(chunk)
    }
  })

  return new Response(request.body.pipeThrough(counter), {
    headers: { 'content-type': request.headers.get('content-type') }
  })
}

export function bodyParser({ maxSize = DEFAULT_MAX_BODY_SIZE, keepBody = false }: BodyParserOptions = {}) {
  return async (context: HandlerContext, next: NextFunction) => {
    const { request } = context
    // Without parameters like `charset` since those can have any value
    const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    const getBody = () => limitBody(keepBody ? request.clone() : request, maxSize)

    if (BODY_PARSER_METHODS.includes(request.method.toUpperCase())) {
      try {
        if (contentType === 'application/json') {
          context.data = await getBody().json()
        } else if (contentType === 'application/x-www-form-urlencoded') {
          context.data = formDataToObject(new URLSearchParams(await getBody().text()))
        } else if (contentType === 'multipart/form-data') {
          context.data = formDataToObject(await getBody().formData())
        } else {
          // Stream all other content types directly to the service
          context.data = request.body as any
        }
      } catch (error) {
        throw error instanceof PayloadTooLarge
          ? error
          : new BadRequest('Invalid request body', undefined, { captureStack: false })
      }
    }

    return next()
  }
}

export function queryParser(parser: (query: string) => Query = parse) {
  return async (context: HandlerContext, next: NextFunction) => {
    const { request } = context
    const url = new URL(request.url)

    context.params = {
      ...context.params,
      query: parser(url.search.substring(1))
    }

    return next()
  }
}

export interface ErrorHandlerOptions {
  /**
   * Called with every error that is not a Feathers error. Default: `console.error`
   */
  onError?: (error: unknown, context: HandlerContext) => void
}

/**
 * Feathers errors can also come from another copy of this package or from Feathers v5 packages,
 * like database adapters, where `instanceof` does not match.
 */
function isKnownError(error: unknown): error is FeathersError {
  return (
    error instanceof FeathersError ||
    (error instanceof Error && (error as Partial<FeathersError>).type === 'FeathersError')
  )
}

export function errorHandler({ onError = (error) => console.error(error) }: ErrorHandlerOptions = {}) {
  return async (context: HandlerContext, next: NextFunction) => {
    try {
      await next()
    } catch (error: unknown) {
      const isKnown = isKnownError(error)
      // The message of other errors may contain internal information
      const feathersError = isKnown
        ? error
        : new GeneralError('Internal server error', undefined, { captureStack: false })

      if (!isKnown) {
        onError(error, context)
      }

      context.result = Response.json(feathersError, {
        status: feathersError.code || 500,
        headers: {
          'access-control-allow-origin': context.request.headers.get('origin') || '*',
          vary: 'Origin'
        }
      })
    }
  }
}

export interface CorsOptions {
  /**
   * The origins that are allowed to read responses. Either one or more origins or a function
   * that returns if an origin is allowed. Default: every origin
   */
  origin?: string | string[] | ((origin: string) => boolean)
  /**
   * Allow requests with credentials like cookies. Requires `origin` to be set. Default: `false`
   */
  credentials?: boolean
  /**
   * Request headers to allow in addition to the default ones
   */
  headers?: string[]
  /**
   * How long browsers can cache a preflight response, in seconds
   */
  maxAge?: number
}

/**
 * Customizes the CORS headers. Has to be the first middleware so that it also applies to errors.
 */
export function cors({ origin, credentials = false, headers = [], maxAge }: CorsOptions = {}) {
  const origins = typeof origin === 'string' ? [origin] : origin

  if (credentials && (origins === undefined || (Array.isArray(origins) && origins.includes('*')))) {
    throw new Error('CORS credentials require a list of allowed origins')
  }

  const isAllowed = (value: string) =>
    origins === undefined ||
    (typeof origins === 'function' ? origins(value) : origins.includes(value) || origins.includes('*'))

  return async (context: HandlerContext, next: NextFunction) => {
    await next()

    // Informational responses, like a WebSocket upgrade, can not be copied
    if (!(context.result instanceof Response) || context.result.status < 200) {
      return
    }

    const { body, status, statusText, headers: originalHeaders } = context.result
    const requestOrigin = context.request.headers.get('origin')
    const responseHeaders = new Headers(originalHeaders)
    const vary = responseHeaders.get('vary')
    const varyTokens = vary?.split(',').map((value) => value.trim().toLowerCase()) || []

    if (!varyTokens.includes('origin')) {
      responseHeaders.append('vary', 'Origin')
    }

    if (requestOrigin !== null && isAllowed(requestOrigin)) {
      responseHeaders.set('access-control-allow-origin', requestOrigin)

      if (credentials) {
        responseHeaders.set('access-control-allow-credentials', 'true')
      } else {
        responseHeaders.delete('access-control-allow-credentials')
      }

      if (context.request.method === 'OPTIONS') {
        for (const name of headers) {
          responseHeaders.append('access-control-allow-headers', name)
        }

        if (maxAge !== undefined) {
          responseHeaders.set('access-control-max-age', `${maxAge}`)
        }
      }
    } else {
      responseHeaders.delete('access-control-allow-origin')
      responseHeaders.delete('access-control-allow-credentials')
      responseHeaders.delete('access-control-allow-methods')
      responseHeaders.delete('access-control-allow-headers')
      responseHeaders.delete('access-control-expose-headers')
      responseHeaders.delete('access-control-max-age')
    }

    context.result = new Response(body, { status, statusText, headers: responseHeaders })
  }
}
