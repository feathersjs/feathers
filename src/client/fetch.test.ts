import { beforeAll, describe, it, expect } from 'vitest'
import { feathers } from '../index.js'
import { clientTests } from '../../fixtures/client.js'
import { NotAcceptable, NotFound, MethodNotAllowed } from '../errors.js'

import { getApp, createTestServer, TestServiceTypes, verify } from '../../fixtures/index.js'
import { fetchClient, FetchClient } from './index.js'

describe('fetch REST connector', function () {
  const port = 8888
  const baseUrl = `http://localhost:${port}`
  const connection = fetchClient(fetch, { baseUrl })
  const app = feathers<TestServiceTypes>().configure(connection)
  const service = app.service('todos')

  beforeAll(async () => {
    const testApp = getApp()
    await createTestServer(port, testApp)
  })

  it('supports custom headers', async () => {
    const headers = {
      Authorization: 'let-me-in'
    }
    const todo = await service.get('taxes', {
      headers,
      query: { returnheaders: true }
    })

    expect(todo.headers?.authorization).toBe('let-me-in')
  })

  it('supports params.connection', async () => {
    const connection = {
      headers: {
        Authorization: 'let-me-in'
      }
    }
    const todo = await service.get('taxes', {
      connection,
      query: { returnheaders: true }
    })

    expect(todo.headers?.authorization).toBe('let-me-in')
  })

  it('handles errors properly', async () => {
    await expect(() => service.get('notfound', {})).rejects.toMatchObject({
      code: 404,
      name: 'NotFound',
      message: 'Not found'
    })

    await expect(() => service.get('notfound', {})).rejects.toBeInstanceOf(NotFound)
  })

  it('supports nested arrays in queries', async () => {
    const query = { test: { $in: ['0', '1', '2'] }, returnquery: 'true' }
    const data = await service.get('dishes', { query })

    expect(data.query).toEqual(query)
  })

  it('can initialize a client instance', async () => {
    const init = fetchClient(fetch, {
      baseUrl: baseUrl
    })
    const todoService = init.service('todos')

    expect(todoService).toBeInstanceOf(init.Service)

    const todos = await todoService.find({})

    verify.find(todos)
  })

  it('remove many', async () => {
    const todo = await service.remove(null)

    expect(todo).toEqual({ id: null })
  })

  it('converts feathers errors (#50)', async () => {
    await expect(() => service.get('notacceptable', {})).rejects.toMatchObject({
      code: 406,
      name: 'NotAcceptable',
      message: 'This is a Feathers error',
      data: {
        testData: true
      }
    })

    await expect(() => service.get('notacceptable', {})).rejects.toBeInstanceOf(NotAcceptable)
  })

  it('converts error responses without prototype pollution', async () => {
    const client = fetchClient(
      (async () =>
        new Response('{"name":"BadRequest","message":"Invalid","__proto__":{"polluted":true}}', {
          status: 400,
          headers: { 'content-type': 'application/json' }
        })) as typeof fetch
    )

    const error = await client
      .service('test')
      .find({})
      .catch((err: any) => err)

    expect(error).toBeInstanceOf(Error)
    expect(error.message).toBe('Invalid')
    expect(error.polluted).toBeUndefined()
    expect(Object.getPrototypeOf(error).polluted).toBeUndefined()
  })

  it('returns null for 204 responses', async () => {
    const response = await service.get('nocontent', {})
    expect(response).toBeNull()
  })

  it('works with custom method .customMethod', async () => {
    const result = await service.customMethod({ message: 'hi' }, {})

    expect(result).toEqual({
      data: { message: 'hi' },
      provider: 'rest',
      method: 'customMethod'
    })
  })

  it('errors for non existing custom and existing internal method', async () => {
    //@ts-expect-error Testing non existent method
    await expect(() => service.wrongCustomMethod({})).rejects.toThrow(MethodNotAllowed)
    //@ts-expect-error Testing method with parameters
    await expect(() => service.internalMethod({})).rejects.toThrow(MethodNotAllowed)
  })

  it('errors when id property for get, patch, update or remove is undefined or empty string', async () => {
    await expect(() => service.get(undefined, {})).rejects.toMatchObject({
      name: 'BadRequest',
      message: 'id for .get is required'
    })
    await expect(() => service.get('', {})).rejects.toMatchObject({
      name: 'BadRequest',
      message: 'id for .get is required'
    })
    await expect(() => service.get(null, {})).rejects.toMatchObject({
      name: 'BadRequest',
      message: 'id for .get is required'
    })

    await expect(() => service.remove(undefined, {})).rejects.toMatchObject({
      name: 'BadRequest',
      message: 'id for .remove is required'
    })
    await expect(() => service.remove('', {})).rejects.toMatchObject({
      name: 'BadRequest',
      message: 'id for .remove is required'
    })

    await expect(() => service.update(undefined, {}, {})).rejects.toMatchObject({
      name: 'BadRequest',
      message: 'id for .update is required'
    })
    await expect(() => service.update('', {}, {})).rejects.toMatchObject({
      name: 'BadRequest',
      message: 'id for .update is required'
    })

    await expect(() => service.patch(undefined, {}, {})).rejects.toMatchObject({
      name: 'BadRequest',
      message: 'id for .patch is required'
    })
    await expect(() => service.patch('', {}, {})).rejects.toMatchObject({
      name: 'BadRequest',
      message: 'id for .patch is required'
    })
  })

  it('supports async iterable streams', async () => {
    const messages: any[] = []
    const stream = await app.service('test').get('test')

    for await (const data of stream) {
      messages.push(data)
    }

    expect(messages).toHaveLength(5)
    expect(messages[0]).toEqual({ message: 'Hello test 1' })
    expect(messages[1]).toEqual({ message: 'Hello test 2' })
    expect(messages[2]).toEqual({ message: 'Hello test 3' })
    expect(messages[3]).toEqual({ message: 'Hello test 4' })
    expect(messages[4]).toEqual({ message: 'Hello test 5' })
  })

  it('supports FormData in create', async () => {
    const formData = new FormData()
    formData.append('description', 'FormData test')
    formData.append('name', 'test-file')

    const result = await app.service('uploads').create(formData, {})

    // Single FormData fields are unwrapped on the server
    expect(result.description).toBe('FormData test')
    expect(result.name).toBe('test-file')
    expect(result.id).toBe(1)
    expect(result.status).toBe('uploaded')
  })

  it('supports FormData with multiple values', async () => {
    const formData = new FormData()
    formData.append('tags', 'one')
    formData.append('tags', 'two')
    formData.append('description', 'Multi-value test')

    const result = await app.service('uploads').create(formData, {})

    // Multiple values become array, single values unwrapped
    expect(result.tags).toEqual(['one', 'two'])
    expect(result.description).toBe('Multi-value test')
  })

  it('supports FormData in patch', async () => {
    const formData = new FormData()
    formData.append('description', 'Patched with FormData')

    const result = await app.service('uploads').patch(42, formData, {})

    expect(result.description).toBe('Patched with FormData')
    expect(result.id).toBe('42') // ID comes from URL path, returned as string
    expect(result.status).toBe('patched')
  })

  it('supports streaming request body with ReadableStream', async () => {
    const data = 'Streamed from client!'
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(data))
        controller.close()
      }
    })

    const result = await app.service('streaming').create(stream as any, {
      headers: {
        'Content-Type': 'text/plain'
      }
    })

    expect(result.received).toBe(data)
    expect(result.size).toBe(data.length)
    expect(result.contentType).toBe('text/plain')
  })

  it('defaults to application/octet-stream for streams without Content-Type', async () => {
    const data = 'Binary-ish data'
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(data))
        controller.close()
      }
    })

    const result = await app.service('streaming').create(stream, {})

    expect(result.received).toBe(data)
    expect(result.contentType).toBe('application/octet-stream')
  })

  clientTests(app, 'todos')
})

describe('FetchClient queries', () => {
  it('rejects if the query can not be sent completely', async () => {
    const service = fetchClient(fetch).service('todos')
    const query = { id: { $in: Array.from({ length: 2001 }, (_, i) => i) } }

    await expect(service.find({ query })).rejects.toMatchObject({ name: 'BadRequest' })
    await expect(service.create({}, { query })).rejects.toMatchObject({ name: 'BadRequest' })
    await expect(service.remove(null, { query })).rejects.toMatchObject({ name: 'BadRequest' })
  })
})

describe('FetchClient.handleEventStream', () => {
  /**
   * Creates a mock Response with a ReadableStream that emits chunks
   * simulating TCP fragmentation of SSE data
   */
  function createChunkedSSEResponse(chunks: string[]): Response {
    const encoder = new TextEncoder()
    let chunkIndex = 0

    const stream = new ReadableStream({
      pull(controller) {
        if (chunkIndex < chunks.length) {
          controller.enqueue(encoder.encode(chunks[chunkIndex]))
          chunkIndex++
        } else {
          controller.close()
        }
      }
    })

    return new Response(stream, {
      headers: { 'content-type': 'text/event-stream' }
    })
  }

  it('handles SSE events split across chunks', async () => {
    // Simulate TCP fragmentation where JSON is split mid-object
    const chunks = ['data: {"message":"Hel', 'lo"}\n\ndata: {"message":" wor', 'ld"}\n\n']

    const client = new FetchClient({
      name: 'test',
      baseUrl: 'http://localhost',
      connection: fetch,
      stringify: (_q) => ''
    })

    const response = createChunkedSSEResponse(chunks)
    const messages: any[] = []

    for await (const data of client.handleEventStream(response)) {
      messages.push(data)
    }

    expect(messages).toHaveLength(2)
    expect(messages[0]).toEqual({ message: 'Hello' })
    expect(messages[1]).toEqual({ message: ' world' })
  })

  it('handles multiple events in a single chunk', async () => {
    const chunks = ['data: {"a":1}\n\ndata: {"b":2}\n\ndata: {"c":3}\n\n']

    const client = new FetchClient({
      name: 'test',
      baseUrl: 'http://localhost',
      connection: fetch,
      stringify: (_q) => ''
    })

    const response = createChunkedSSEResponse(chunks)
    const messages: any[] = []

    for await (const data of client.handleEventStream(response)) {
      messages.push(data)
    }

    expect(messages).toHaveLength(3)
    expect(messages[0]).toEqual({ a: 1 })
    expect(messages[1]).toEqual({ b: 2 })
    expect(messages[2]).toEqual({ c: 3 })
  })

  it('handles event split at delimiter boundary', async () => {
    // Split right at the \n\n boundary
    const chunks = ['data: {"first":true}\n', '\ndata: {"second":true}\n\n']

    const client = new FetchClient({
      name: 'test',
      baseUrl: 'http://localhost',
      connection: fetch,
      stringify: (_q) => ''
    })

    const response = createChunkedSSEResponse(chunks)
    const messages: any[] = []

    for await (const data of client.handleEventStream(response)) {
      messages.push(data)
    }

    expect(messages).toHaveLength(2)
    expect(messages[0]).toEqual({ first: true })
    expect(messages[1]).toEqual({ second: true })
  })

  it('handles multi-byte UTF-8 characters split across chunks', async () => {
    // UTF-8 encoding of emoji can be split across chunks
    const fullMessage = 'data: {"emoji":"🎉"}\n\n'
    const bytes = new TextEncoder().encode(fullMessage)
    // Split in the middle of the emoji (which is 4 bytes in UTF-8)
    const chunk1 = bytes.slice(0, 18) // cuts into the emoji
    const chunk2 = bytes.slice(18)

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(chunk1)
        controller.enqueue(chunk2)
        controller.close()
      }
    })

    const response = new Response(stream, {
      headers: { 'content-type': 'text/event-stream' }
    })

    const client = new FetchClient({
      name: 'test',
      baseUrl: 'http://localhost',
      connection: fetch,
      stringify: (_q) => ''
    })

    const messages: any[] = []

    for await (const data of client.handleEventStream(response)) {
      messages.push(data)
    }

    expect(messages).toHaveLength(1)
    expect(messages[0]).toEqual({ emoji: '🎉' })
  })
})

describe('FetchClient without a server', () => {
  const getService = (handler: (url: string, init: RequestInit) => Response, name = 'test') =>
    fetchClient((async (url: string, init: RequestInit) => handler(url, init)) as typeof fetch).service(name)
  const readEvents = async (body: BodyInit, contentType = 'text/event-stream') => {
    const service = getService(() => new Response(body, { headers: { 'content-type': contentType } }))
    const events: unknown[] = []

    for await (const event of await service.find({})) {
      events.push(event)
    }

    return events
  }

  it('services can be awaited and stringified', async () => {
    const methods: string[] = []
    const service = getService((_url, init) => {
      methods.push((init.headers as Record<string, string>)['X-Service-Method'])
      return Response.json({})
    })
    const getAsync = async () => service

    expect(await getAsync()).toBe(service)
    JSON.stringify(service)
    expect(methods).toEqual([])
  })

  it('params are optional', async () => {
    const calls: string[] = []
    const service = getService((url, init) => {
      calls.push(`${init.method} ${url}`)
      return Response.json({})
    })

    await service.find()
    await service.get(1)
    await service.create({})
    await service.update(1, {})
    await service.patch(1, {})
    await service.remove(1)

    expect(calls).toEqual([
      'GET /test',
      'GET /test/1',
      'POST /test',
      'PUT /test/1',
      'PATCH /test/1',
      'DELETE /test/1'
    ])
  })

  it('replaces route placeholders by their entire name', () => {
    const service = getService(() => null, 'users/:idx/posts/:id/:other')

    expect(service.makeUrl({}, null, { id: '$&', idx: '2' })).toBe('/users/2/posts/$&/:other')
  })

  it('sends falsy bodies', async () => {
    const bodies: unknown[] = []
    const service = getService((_url, init) => {
      bodies.push(init.body)
      return Response.json({})
    })

    for (const body of [0, false, '', null]) {
      await service.create(body as any)
    }

    expect(bodies).toEqual(['0', 'false', '""', null])
  })

  it('reads event streams with a charset', async () => {
    expect(await readEvents('data: 1\n\n', 'text/event-stream; charset=utf-8')).toEqual([1])
  })

  it('reads event streams with other line endings, multiple data lines and comments', async () => {
    const encoder = new TextEncoder()
    const chunks = ['data: 1\r', '\n\r', '\ndata:2\n\n: comment\n\n', 'event: x\ndata: {"a":\ndata: 3}\n\n']
    const body = new ReadableStream({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)))
        controller.close()
      }
    })

    expect(await readEvents(body)).toEqual([1, 2, { a: 3 }])
  })

  it('closes the connection when an event stream is no longer read', async () => {
    let cancelled = false
    const body = new ReadableStream({
      start: (controller) => controller.enqueue(new TextEncoder().encode('data: 1\n\n')),
      cancel: () => {
        cancelled = true
      }
    })
    const service = getService(() => new Response(body, { headers: { 'content-type': 'text/event-stream' } }))

    for await (const event of await service.find({})) {
      expect(event).toBe(1)
      break
    }

    expect(cancelled).toBe(true)
  })

  it('reads events independent of how they are split into chunks', async () => {
    const text =
      ': comment\r\n\r\ndata: {"a":"é"}\r\n\r\nevent: x\ndata:1\n\ndata: [1,\ndata: 2]\r\rdata: 3\n\n'
    const bytes = new TextEncoder().encode(text)

    for (let size = 1; size <= bytes.length; size++) {
      const body = new ReadableStream({
        start(controller) {
          for (let i = 0; i < bytes.length; i += size) {
            controller.enqueue(bytes.slice(i, i + size))
          }
          controller.close()
        }
      })

      expect(await readEvents(body)).toEqual([{ a: 'é' }, 1, [1, 2], 3])
    }
  })

  it('sends an empty object for custom methods without data', async () => {
    let body: unknown
    const service = getService(async (_url: any, init: RequestInit) => {
      body = init.body

      return Response.json({})
    })

    await (service as any).customMethod()
    expect(body).toBe('{}')
  })
})
