import { beforeAll, describe, it, expect } from 'vitest'
import { restTests, verify, getApp, createTestServer } from '../../fixtures/index.js'
import { feathers, HookContext } from '../index.js'
import { CORS_HEADERS, createHandler } from './index.js'

const TEST_PORT = 4444

describe('http test', () => {
  beforeAll(async () => {
    const app = getApp()
    await createTestServer(TEST_PORT, app)
  })

  it('throws 404 for not found pages', async () => {
    const res = await fetch(`http://localhost:${TEST_PORT}/fdshjkl`)

    expect(res.status).toBe(404)

    const error = await res.json()

    expect(res.headers.get('Access-Control-Allow-Origin')).toBeTruthy()
    expect(error.message).toBe('Path /fdshjkl not found')
    expect(error.name).toBe('NotFound')
  })

  it('works with form encoded body', async () => {
    const res = await fetch(`http://localhost:${TEST_PORT}/todos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({ description: 'Form encoded' }).toString()
    })

    expect(res.status).toBe(201)
    verify.create({ description: 'Form encoded' }, await res.json())
  })

  it('works with multipart/form-data body', async () => {
    const formData = new FormData()
    formData.append('description', 'Multipart form data')
    formData.append('name', 'test-upload')

    const res = await fetch(`http://localhost:${TEST_PORT}/todos`, {
      method: 'POST',
      body: formData
    })

    expect(res.status).toBe(201)

    const result = await res.json()
    // Single FormData fields are unwrapped
    expect(result.description).toBe('Multipart form data')
    expect(result.name).toBe('test-upload')
    expect(result.id).toBe(42)
    expect(result.status).toBe('created')
  })

  it('handles multiple values for same field in multipart/form-data', async () => {
    const formData = new FormData()
    formData.append('tags', 'one')
    formData.append('tags', 'two')
    formData.append('tags', 'three')
    formData.append('description', 'Multiple tags')

    const res = await fetch(`http://localhost:${TEST_PORT}/todos`, {
      method: 'POST',
      body: formData
    })

    expect(res.status).toBe(201)

    const result = await res.json()
    // Multiple values become an array, single values are unwrapped
    expect(result.tags).toEqual(['one', 'two', 'three'])
    expect(result.description).toBe('Multiple tags')
  })

  it('handles file uploads in multipart/form-data', async () => {
    const formData = new FormData()
    const fileContent = 'Hello, this is a test file!'
    const file = new File([fileContent], 'test.txt', { type: 'text/plain' })
    formData.append('file', file)
    formData.append('description', 'File upload test')

    const res = await fetch(`http://localhost:${TEST_PORT}/todos`, {
      method: 'POST',
      body: formData
    })

    expect(res.status).toBe(201)

    const result = await res.json()
    expect(result.description).toBe('File upload test')
    // File objects are serialized when sent through JSON response
    expect(result.file).toBeDefined()
  })

  it('handles CORS', async () => {
    let res = await fetch(`http://localhost:${TEST_PORT}/todos`, {
      method: 'OPTIONS',
      headers: {
        'Access-Control-Request-Method': 'GET',
        Origin: 'http://localhost:3000'
      }
    })

    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:3000')

    res = await fetch(`http://localhost:${TEST_PORT}/fdshjkl`)
    expect(res.headers.get('access-control-allow-origin')).toBeTruthy()

    res = await fetch(`http://localhost:${TEST_PORT}/todos`)
    expect(res.headers.get('access-control-allow-origin')).toBeTruthy()
  })

  it('throws error on invalid request body', async () => {
    const res = await fetch(`http://localhost:${TEST_PORT}/todos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: 'invalid'
    })

    expect(res.status).toBe(400)

    const error = await res.json()
    expect(error.message).toBe('Invalid request body')
    expect(error.name).toBe('BadRequest')
  })

  it('errors when method is not allowed', async () => {
    const res = await fetch(`http://localhost:${TEST_PORT}/todos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Service-Method': 'notAllowed'
      },
      body: JSON.stringify({ description: 'Not allowed' })
    })

    expect(res.status).toBe(405)
    expect(res.headers.get('content-type')).toBe('application/json')

    const error = await res.json()
    expect(error.message).toBe('Method `notAllowed` is not supported by this endpoint.')
    expect(error.name).toBe('MethodNotAllowed')
  })

  it('does not allow standard methods via method override header', async () => {
    for (const method of ['find', 'get', 'create', 'update', 'patch', 'remove']) {
      const res = await fetch(`http://localhost:${TEST_PORT}/todos`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Service-Method': method
        },
        body: JSON.stringify({ description: 'Override' })
      })

      expect(res.status).toBe(405)

      const error = await res.json()
      expect(error.message).toBe(`Method \`${method}\` is not supported by this endpoint.`)
      expect(error.name).toBe('MethodNotAllowed')
    }
  })

  describe('CORS and returning reponses', () => {
    it('returns a custom response', async () => {
      const res = await fetch(`http://localhost:${TEST_PORT}/test`)
      const body = await res.text()

      expect(body).toBe('Plain text')
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toBe('text/plain')
      expect(res.headers.get('x-custom-header')).toBe('test')
    })

    it('supports OPTIONS method', async () => {
      const res = await fetch(`http://localhost:${TEST_PORT}/test`, {
        method: 'OPTIONS',
        headers: {
          'Access-Control-Request-Method': 'POST',
          Origin: 'https://example.com'
        }
      })

      expect(res.status).toBe(204)
      expect(res.headers.get('access-control-allow-origin')).toBe('https://example.com')
      expect(res.headers.get('access-control-allow-headers')).toBe(CORS_HEADERS.join(', '))
      expect(res.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS')
    })

    it('returns 204 for no content', async () => {
      const res = await fetch(`http://localhost:${TEST_PORT}/todos/nocontent`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json'
        }
      })

      expect(res.status).toBe(204)
    })
  })

  describe('streams async iterables', () => {
    it('returns a stream', async () => {
      const res = await fetch(`http://localhost:${TEST_PORT}/test/world`)

      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toBe('text/event-stream')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      const messages = []

      let done = false
      while (!done) {
        const { value, done: readerDone } = await reader.read()
        done = readerDone

        if (value) {
          const text = decoder.decode(value)
          const eventChunks = text.split('\n\n').filter(Boolean)

          for (const chunk of eventChunks) {
            const lines = chunk.split('\n')
            const dataLine = lines.find((line) => line.startsWith('data: '))

            if (dataLine) {
              const jsonData = JSON.parse(dataLine.substring('data: '.length))
              messages.push(jsonData)
            }
          }
        }
      }

      expect(messages.length).toBe(5)

      for (let i = 1; i <= 5; i++) {
        expect(messages[i - 1]).toEqual({ message: `Hello world ${i}` })
      }
    })
  })

  describe('streaming request body', () => {
    it('streams text data to a service', async () => {
      const data = 'Hello, this is streamed text data!'
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(data))
          controller.close()
        }
      })

      const res = await fetch(`http://localhost:${TEST_PORT}/streaming`, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain'
        },
        body: stream,
        // @ts-expect-error duplex required for streaming
        duplex: 'half'
      })

      expect(res.status).toBe(201)

      const result = await res.json()
      expect(result.received).toBe(data)
      expect(result.size).toBe(data.length)
      expect(result.contentType).toBe('text/plain')
    })

    it('streams binary data to a service', async () => {
      const bytes = new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f]) // "Hello"
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(bytes)
          controller.close()
        }
      })

      const res = await fetch(`http://localhost:${TEST_PORT}/streaming`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream'
        },
        body: stream,
        // @ts-expect-error duplex required for streaming
        duplex: 'half'
      })

      expect(res.status).toBe(201)

      const result = await res.json()
      expect(result.received).toBe('Hello')
      expect(result.size).toBe(5)
    })

    it('streams chunked data to a service', async () => {
      const chunks = ['chunk1', 'chunk2', 'chunk3']
      let chunkIndex = 0

      const stream = new ReadableStream({
        pull(controller) {
          if (chunkIndex < chunks.length) {
            controller.enqueue(new TextEncoder().encode(chunks[chunkIndex]))
            chunkIndex++
          } else {
            controller.close()
          }
        }
      })

      const res = await fetch(`http://localhost:${TEST_PORT}/streaming`, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain'
        },
        body: stream,
        // @ts-expect-error duplex required for streaming
        duplex: 'half'
      })

      expect(res.status).toBe(201)

      const result = await res.json()
      expect(result.received).toBe('chunk1chunk2chunk3')
      expect(result.size).toBe(18)
    })
  })

  describe('hook responses', () => {
    const run = async (http: any, init?: RequestInit) => {
      const app = feathers()

      app.use('messages', {
        async find() {
          return [{ id: 1 }]
        }
      })
      app.service('messages').hooks({
        after: {
          find: [
            async (context: HookContext) => {
              context.http = http
            }
          ]
        }
      })

      return createHandler(app)(
        new Request('http://localhost/messages', { headers: { origin: 'https://a.com' }, ...init })
      )
    }

    it('sends every entry of headers that are an array', async () => {
      const { headers } = await run({ headers: { 'Set-Cookie': ['a=1', 'b=2; Path=/'] } })

      expect(headers.getSetCookie()).toEqual(['a=1', 'b=2; Path=/'])
    })

    it('replaces default headers independent of their case and keeps `vary`', async () => {
      const { headers } = await run({
        headers: { 'Access-Control-Allow-Origin': 'https://b.com', Vary: 'Accept' }
      })

      expect(headers.get('access-control-allow-origin')).toBe('https://b.com')
      expect(headers.get('vary')).toBe('Origin, Accept')
    })

    it('does not send a body for status codes that do not support it', async () => {
      for (const status of [204, 304]) {
        const response = await run({ status })

        expect(response.status).toBe(status)
        expect(await response.text()).toBe('')
      }
    })

    it('responds to HEAD like to GET but without a body', async () => {
      const response = await run({ headers: { 'x-test': 'yes' } }, { method: 'HEAD' })

      expect(response.status).toBe(200)
      expect(response.headers.get('x-test')).toBe('yes')
      expect(response.headers.get('content-type')).toBe('application/json')
      expect(await response.text()).toBe('')
    })
  })

  describe('QUERY method', () => {
    const run = (path: string, init?: RequestInit) => {
      const app = feathers()

      app.use('messages', {
        async find(params: any) {
          return params.query
        },
        async get(id: string, params: any) {
          return { id, query: params.query }
        }
      })

      return createHandler(app)(new Request(`http://localhost${path}`, init))
    }

    it('maps QUERY to find and merges the JSON body over the URL query', async () => {
      const res = await run('/messages?read=false&keep=yes', {
        method: 'QUERY',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ read: true, limit: 10 })
      })

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ read: true, keep: 'yes', limit: 10 })
    })

    it('maps QUERY with an id to get', async () => {
      const res = await run('/messages/1?read=false', {
        method: 'QUERY',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ read: true })
      })

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ id: '1', query: { read: true } })
    })

    it('supports QUERY without a body', async () => {
      const res = await run('/messages?read=false', {
        method: 'QUERY'
      })

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ read: 'false' })
    })
  })

  it('initializes context.http so hooks can set status and headers', async () => {
    const app = feathers()

    app.use('hello', {
      async find() {
        return { message: 'Hello' }
      }
    })

    app.service('hello').hooks({
      after: {
        find: [
          (context) => {
            context.http.status = 203
            context.http.headers = { 'x-hello': 'world' }
          }
        ]
      }
    })

    const handler = createHandler(app)
    const res = await handler(new Request('http://localhost/hello'))

    expect(res.status).toBe(203)
    expect(res.headers.get('x-hello')).toBe('world')
    expect(await res.json()).toEqual({ message: 'Hello' })
  })

  restTests('http', 'todos', TEST_PORT)
})
