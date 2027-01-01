import { afterEach, describe, it, expect } from 'vitest'
import { createServer, Server } from 'node:http'
import { connect as connectHttp2, createServer as createHttp2Server } from 'node:http2'
import { AddressInfo, connect } from 'node:net'
import { feathers } from '../index.js'
import { createHandler, SseService } from './index.js'
import { toNodeHandler } from './node.js'

describe('http/node', () => {
  let server: Server

  const listen = async (handler: (request: Request) => Promise<Response>) => {
    server = createServer(toNodeHandler(handler))
    await new Promise<void>((resolve) => server.listen(0, resolve))

    return (server.address() as AddressInfo).port
  }

  const sendRaw = (port: number, message: string) =>
    new Promise<string>((resolve, reject) => {
      const socket = connect(port, 'localhost')
      let result = ''

      socket.on('data', (data) => (result += data))
      socket.on('end', () => resolve(result))
      socket.on('error', reject)
      socket.write(message)
    })

  afterEach(async () => {
    server?.closeAllConnections()
    await new Promise((resolve) => (server ? server.close(resolve) : resolve(undefined)))
    server = undefined
  })

  it('responds with 400 when the request can not be converted', async () => {
    const port = await listen(async () => new Response('ok'))
    const method = await sendRaw(port, 'TRACE / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n')
    const host = await sendRaw(port, 'GET / HTTP/1.1\r\nHost: a b\r\nConnection: close\r\n\r\n')

    expect(method).toMatch(/^HTTP\/1.1 400/)
    expect(method).toContain('"name":"BadRequest"')
    expect(host).toMatch(/^HTTP\/1.1 400/)
    expect(await (await fetch(`http://localhost:${port}`)).text()).toBe('ok')
  })

  it('rejects host headers that would change the request path', async () => {
    const port = await listen(async (request) => new Response(request.url))

    for (const host of [
      'localhost/evil',
      'localhost?x=1',
      'localhost#fragment',
      'user@localhost',
      'localhost\\evil'
    ]) {
      const response = await sendRaw(port, `GET /foo HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`)

      expect(response).toMatch(/^HTTP\/1.1 400/)
    }

    const valid = await sendRaw(
      port,
      'GET /foo HTTP/1.1\r\nHost: example.com:3000\r\nConnection: close\r\n\r\n'
    )

    expect(valid).toContain('http://example.com:3000/foo')
  })

  it('forwards request bodies for query style methods', async () => {
    const app = feathers()

    app.use('messages', {
      async find(params: any) {
        return params.query
      }
    })

    const port = await listen(createHandler(app) as (request: Request) => Promise<Response>)
    const result = await sendRaw(
      port,
      'QUERY /messages?keep=yes HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 9\r\nConnection: close\r\n\r\n{"a":"1"}'
    )

    expect(result).toMatch(/^HTTP\/1.1 200/)
    expect(result).toContain('{"keep":"yes","a":"1"}')
  })

  it('supports requests that contain the entire URL', async () => {
    const port = await listen(async (request) => new Response(request.url))
    const result = await sendRaw(
      port,
      'GET http://example.com/test HTTP/1.1\r\nHost: example.com\r\nConnection: close\r\n\r\n'
    )

    expect(result).toMatch(/^HTTP\/1.1 200/)
    expect(result).toContain('http://example.com/test')
  })

  it('works with HTTP/2 servers', async () => {
    const app = feathers()

    app.use('messages', {
      async find() {
        return [{ id: 1 }]
      },
      async create(data: any) {
        return data
      },
      async get() {
        return (async function* () {
          yield 1
          yield 2
        })()
      }
    })

    const http2Server = createHttp2Server(toNodeHandler(createHandler(app)))

    await new Promise<void>((resolve) => http2Server.listen(0, resolve))

    const client = connectHttp2(`http://localhost:${(http2Server.address() as AddressInfo).port}`)
    const send = (headers: any, body?: string) =>
      new Promise<[number, string]>((resolve, reject) => {
        const request = client.request(headers)
        let status: number
        let result = ''

        request.on('response', (headers) => (status = headers[':status']))
        request.on('data', (data) => (result += data))
        request.on('end', () => resolve([status, result]))
        request.on('error', reject)
        request.end(body)
      })

    try {
      expect(await send({ ':path': '/messages' })).toEqual([200, '[{"id":1}]'])
      expect(await send({ ':path': '/messages/1' })).toEqual([200, 'data: 1\n\ndata: 2\n\n'])
      expect(
        await send(
          { ':method': 'POST', ':path': '/messages', 'content-type': 'application/json' },
          '{"text":"hi"}'
        )
      ).toEqual([201, '{"text":"hi"}'])
    } finally {
      client.close()
      await new Promise<void>((resolve) => http2Server.close(() => resolve()))
    }
  })

  it('responds with a generic 500 when the handler rejects', async () => {
    const port = await listen(async () => {
      throw new Error('Secret')
    })
    const response = await fetch(`http://localhost:${port}`)

    expect(response.status).toBe(500)
    expect((await response.json()).message).toBe('Internal server error')
  })

  it('sends every set-cookie header', async () => {
    const headers = new Headers({ 'x-test': 'yes' })

    headers.append('set-cookie', 'a=1')
    headers.append('set-cookie', 'b=2')

    const port = await listen(async () => new Response('ok', { headers }))
    const response = await fetch(`http://localhost:${port}`)

    expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2'])
    expect(response.headers.get('x-test')).toBe('yes')
  })

  it('aborts the request signal and cancels the body when the client disconnects', async () => {
    let signal: AbortSignal
    let onCancel: () => void
    const cancelled = new Promise<void>((resolve) => (onCancel = resolve))
    const port = await listen(async (request) => {
      signal = request.signal

      return new Response(
        new ReadableStream({
          start: (controller) => controller.enqueue(new TextEncoder().encode('first')),
          cancel: () => onCancel()
        })
      )
    })
    const abortController = new AbortController()
    const response = await fetch(`http://localhost:${port}`, { signal: abortController.signal })

    await response.body.getReader().read()
    expect(signal.aborted).toBe(false)

    abortController.abort()
    await cancelled

    expect(signal.aborted).toBe(true)
  })

  it('does not abort the request signal after a complete response', async () => {
    let signal: AbortSignal
    const port = await listen(async (request) => {
      signal = request.signal
      return new Response('ok')
    })

    await (await fetch(`http://localhost:${port}`, { headers: { connection: 'close' } })).text()
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(signal.aborted).toBe(false)
  })

  it('stops reading the response body while the client is not reading', async () => {
    const total = 200
    let chunks = 0
    const port = await listen(
      async () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              if (++chunks > total) {
                controller.close()
              } else {
                controller.enqueue(new Uint8Array(1024 * 1024))
              }
            }
          })
        )
    )
    const socket = connect(port, 'localhost')

    socket.pause()
    socket.write('GET / HTTP/1.1\r\nHost: localhost\r\n\r\n')
    await new Promise((resolve) => setTimeout(resolve, 300))
    socket.destroy()

    expect(chunks).toBeGreaterThan(0)
    expect(chunks).toBeLessThan(total)
  })

  it('closes the connection when an async iterable fails and keeps serving requests', async () => {
    const app = feathers()

    app.use('stream', {
      async find() {
        return (async function* () {
          yield { message: 'first' }
          throw new Error('Stream failed')
        })()
      },
      async get(id: string) {
        return { id }
      }
    })

    const port = await listen(createHandler(app) as (request: Request) => Promise<Response>)
    const readStream = async () => (await fetch(`http://localhost:${port}/stream`)).text()

    // Depending on timing the connection closes before or after the first event has been sent
    await expect(readStream()).rejects.toThrow()
    expect(await (await fetch(`http://localhost:${port}/stream/1`)).json()).toEqual({ id: '1' })
  })

  it('sends heartbeats and disconnects idle event streams', async () => {
    const app = feathers()

    app.use('sse', new SseService())
    await app.setup()

    const handler = createHandler(app, undefined, { heartbeatInterval: 20 })
    const port = await listen(handler as (request: Request) => Promise<Response>)
    const disconnected = new Promise((resolve) => app.once('disconnect', resolve))
    const abortController = new AbortController()
    const response = await fetch(`http://localhost:${port}/sse`, { signal: abortController.signal })
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    let text = ''

    while (!text.includes(': heartbeat\n\n: heartbeat\n\n')) {
      text += (await reader.read()).value
    }

    expect(text).toMatch(/^data: {"event":"connected"/)

    abortController.abort()
    await disconnected

    expect(app.listenerCount('publish')).toBe(0)
  })
})
