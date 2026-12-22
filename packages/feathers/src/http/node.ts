import type { IncomingMessage, ServerResponse } from 'node:http'
import { createDebug } from '../debug.js'
import { BadRequest, FeathersError, GeneralError } from '../errors.js'

const debug = createDebug('@feathersjs/feathers/http/node')

/**
 * Content types that require buffering (structured data formats).
 * These cannot be streamed because they need to be fully parsed.
 */
const BUFFERED_CONTENT_TYPES = [
  'multipart/form-data',
  'application/x-www-form-urlencoded',
  'application/json'
]

/**
 * Converts a Node.js IncomingMessage to a Web Standard Request.
 */
async function toRequest(req: IncomingMessage, signal: AbortSignal): Promise<Request> {
  const headers = new Headers()

  for (const [key, value] of Object.entries(req.headers)) {
    if (value) {
      if (Array.isArray(value)) {
        value.forEach((v) => headers.append(key, v))
      } else {
        headers.set(key, value)
      }
    }
  }

  const url = `http://${req.headers.host || 'localhost'}${req.url}`
  const method = req.method || 'GET'
  const contentType = req.headers['content-type'] || ''
  const hasBody = ['POST', 'PUT', 'PATCH'].includes(method)

  if (!hasBody) {
    return new Request(url, { method, headers, signal })
  }

  const needsBuffering = BUFFERED_CONTENT_TYPES.some((type) => contentType.includes(type))

  if (needsBuffering) {
    const chunks: Uint8Array[] = []

    for await (const chunk of req) {
      chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk))
    }

    const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
    const body = new Uint8Array(totalLength)
    let offset = 0

    for (const chunk of chunks) {
      body.set(chunk, offset)
      offset += chunk.length
    }

    return new Request(url, {
      method,
      headers,
      signal,
      body: body.length > 0 ? body : undefined
    })
  }

  // Stream non-buffered content types
  return new Request(url, {
    method,
    headers,
    signal,
    body: req as unknown as ReadableStream<Uint8Array>,
    duplex: 'half'
  } as RequestInit)
}

/**
 * Writes a Web Standard Response to a Node.js ServerResponse.
 */
async function writeResponse(response: Response, res: ServerResponse): Promise<void> {
  res.statusCode = response.status

  response.headers.forEach((value, key) => {
    // Multiple cookies can not be combined into a single header
    if (key !== 'set-cookie') {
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
      request = await toRequest(req, abortController.signal)
    } catch (error) {
      debug('Could not convert Node request', error)
      writeError(new BadRequest('Invalid request'), res)
      return
    }

    try {
      await writeResponse(await handler(request), res)
    } catch (error) {
      debug('Could not send response', error)
      writeError(new GeneralError('Internal server error'), res)
    }
  }
}
