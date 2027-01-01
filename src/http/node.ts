import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import type { TLSSocket } from 'node:tls'
import { createDebug } from '../debug.js'
import { BadRequest, FeathersError, GeneralError } from '../errors.js'

const debug = createDebug('@feathersjs/feathers/http/node')

const INVALID_HOST = /[\s\u0000-\u001f\u007f/\\?#@]/
const HTTP2_FORBIDDEN_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-connection',
  'transfer-encoding',
  'upgrade'
])

function getHost(req: IncomingMessage): string {
  const host = req.headers[':authority'] || req.headers.host

  if (host === undefined || host === '') {
    return 'localhost'
  }

  if (typeof host !== 'string' || INVALID_HOST.test(host)) {
    throw new TypeError('Invalid host header')
  }

  return host
}

/**
 * Converts a Node.js IncomingMessage to a Web Standard Request.
 */
function toRequest(req: IncomingMessage, signal: AbortSignal): Request {
  const headers = new Headers()

  for (const [key, value] of Object.entries(req.headers)) {
    // HTTP/2 pseudo headers like `:path` are not valid header names
    if (value && !key.startsWith(':')) {
      if (Array.isArray(value)) {
        value.forEach((v) => headers.append(key, v))
      } else {
        headers.set(key, value)
      }
    }
  }

  const protocol = (req.socket as TLSSocket).encrypted ? 'https' : 'http'
  const target = req.url || '/'
  // Proxies can send the entire URL instead of only the path
  const isAbsoluteUrl = /^https?:\/\//i.test(target)
  let url: string

  if (isAbsoluteUrl) {
    const parsed = new URL(target)

    if (parsed.username || parsed.password) {
      throw new TypeError('Invalid request URL')
    }

    url = target
  } else {
    if (!target.startsWith('/')) {
      throw new TypeError('Invalid request target')
    }

    url = `${protocol}://${getHost(req)}${target}`
  }

  const method = req.method || 'GET'
  const hasBody =
    !['GET', 'HEAD'].includes(method.toUpperCase()) &&
    (req.httpVersionMajor > 1 ||
      req.headers['content-length'] !== undefined ||
      req.headers['transfer-encoding'] !== undefined)

  if (!hasBody) {
    return new Request(url, { method, headers, signal })
  }

  return new Request(url, {
    method,
    headers,
    signal,
    body: Readable.toWeb(req),
    duplex: 'half'
  } as RequestInit)
}

/**
 * Writes a Web Standard Response to a Node.js ServerResponse.
 */
async function writeResponse(response: Response, res: ServerResponse): Promise<void> {
  res.statusCode = response.status
  const isHttp2 = res.req.httpVersionMajor > 1

  response.headers.forEach((value, key) => {
    // Multiple cookies can not be combined into a single header and HTTP/2 has connection-specific headers
    if (key !== 'set-cookie' && !(isHttp2 && HTTP2_FORBIDDEN_HEADERS.has(key))) {
      res.setHeader(key, value)
    }
  })

  const cookies = response.headers.getSetCookie()

  if (cookies.length > 0) {
    res.setHeader('set-cookie', cookies)
  }

  if (!response.body) {
    res.end()
    return
  }

  const reader = response.body.getReader()
  const cancel = () => {
    reader.cancel().catch(() => {})
  }

  // The client already disconnected while the handler was running
  if (res.destroyed) {
    cancel()
    return
  }

  const closed = new Promise<void>((resolve) => {
    res.once('close', () => {
      cancel()
      resolve()
    })
  })

  // Reading ends when the body is complete or has been cancelled
  while (true) {
    const { done, value } = await reader.read()

    if (done) {
      break
    }

    if (res.write(value) === false) {
      // Wait for slow clients instead of buffering the entire body
      await Promise.race([new Promise((resolve) => res.once('drain', resolve)), closed])
    }
  }

  res.end()
}

/**
 * Ends the response with an error or closes the connection if the response already started.
 */
function writeError(error: FeathersError, res: ServerResponse) {
  if (res.headersSent) {
    res.destroy()
    return
  }

  for (const name of res.getHeaderNames()) {
    res.removeHeader(name)
  }

  res.statusCode = error.code
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(error))
}

/**
 * Creates a Node.js HTTP request handler from a Web Standard handler.
 *
 * @example
 * ```typescript
 * import { createServer } from 'node:http'
 * import { createHandler } from '@feathersjs/feathers/http'
 * import { toNodeHandler } from '@feathersjs/feathers/http/node'
 *
 * const app = feathers()
 * const handler = createHandler(app)
 * const server = createServer(toNodeHandler(handler))
 *
 * server.listen(3000)
 * ```
 */
export function toNodeHandler(handler: (request: Request) => Promise<Response>) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const abortController = new AbortController()
    let request: Request

    res.once('close', () => {
      if (!res.writableFinished) {
        abortController.abort()
      }
    })

    try {
      request = toRequest(req, abortController.signal)
    } catch (error) {
      debug('Could not convert Node request', error)
      writeError(new BadRequest('Invalid request', undefined, { captureStack: false }), res)
      return
    }

    try {
      await writeResponse(await handler(request), res)
    } catch (error) {
      debug('Could not send response', error)
      writeError(new GeneralError('Internal server error', undefined, { captureStack: false }), res)
    }
  }
}
