import { describe, it, expect, beforeEach } from 'vitest'
import { feathers, Application } from '../index.js'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createHandler } from './index.js'
import { toNodeHandler } from './node.js'
import { SseService, SsePayload } from './sse.service.js'

class TestService {
  events = ['foo', 'bar']

  async create(payload: any) {
    return payload
  }

  async update(id: any, payload: any) {
    return { id, ...payload }
  }

  async remove(id: any) {
    return { id }
  }
}

describe('SseService', () => {
  let app: Application<{ test: TestService; sse: SseService }>
  let connection: any

  beforeEach(async () => {
    app = feathers()
    app.use('sse', new SseService())
    app.use('test', new TestService())

    connection = { query: { name: 'feathers' } }

    await app.setup()
  })

  describe('find method', () => {
    it('creates an async generator that listens to publish events', async () => {
      const generator = await app.service('sse').find(connection)

      expect(generator).toBeDefined()
      expect(typeof generator[Symbol.asyncIterator]).toBe('function')
    })

    it('yields initial connected event', async () => {
      const generator = await app.service('sse').find(connection)
      const iterator = generator[Symbol.asyncIterator]()
      const result = await iterator.next()

      expect(result.done).toBe(false)
      expect(result.value).toEqual({
        event: 'connected',
        data: { name: 'feathers' },
        path: 'sse'
      })

      await iterator.return()
    })

    it('yields events when connection is included in channel', async () => {
      const generator = await app.service('sse').find(connection)
      const iterator = generator[Symbol.asyncIterator]()
      const connectedResult = await iterator.next()
      expect((connectedResult.value as SsePayload).event).toBe('connected')

      app.channel('test-channel').join(connection)
      app.publish('created', () => app.channel('test-channel'))

      setImmediate(async () => {
        await app.service('test').create({ id: 1, text: 'Test todo' })
      })

      const result = await iterator.next()

      expect(result.done).toBe(false)
      expect(result.value).toEqual({
        event: 'created',
        data: { id: 1, text: 'Test todo' },
        path: 'test'
      })

      await iterator.return()
    })

    it('only publishes to joined channels', async () => {
      const generator = await app.service('sse').find(connection)
      const iterator = generator[Symbol.asyncIterator]()
      const connectedResult = await iterator.next()
      expect((connectedResult.value as SsePayload).event).toBe('connected')

      app.channel('test-channel').join(connection)
      app.publish((data: { name: string }) => app.channel(`${data.name}-channel`))

      setImmediate(async () => {
        await app.service('test').create({
          id: 1,
          text: 'Test todo',
          name: 'something'
        })
        await app.service('test').create({
          id: 2,
          text: 'Actual test todo',
          name: 'test'
        })
      })

      const result = await iterator.next()

      expect(result.done).toBe(false)
      expect(result.value).toEqual({
        event: 'created',
        data: {
          id: 2,
          text: 'Actual test todo',
          name: 'test'
        },
        path: 'test'
      })

      await iterator.return()
    })

    it('uses channel.dataFor when available', async () => {
      const generator = await app.service('sse').find(connection)
      const iterator = generator[Symbol.asyncIterator]()
      const connectedResult = await iterator.next()

      expect((connectedResult.value as SsePayload).event).toBe('connected')

      const customData = { customized: true, id: 1 }
      const channel = app.channel('test-channel').join(connection).send(customData)

      app.service('test').registerPublisher('updated', () => channel)

      setImmediate(async () => {
        await app.service('test').update(1, { name: 'John' })
      })

      const result = await iterator.next()

      expect(result.value).toEqual({
        event: 'updated',
        data: customData,
        path: 'test'
      })

      await iterator.return()
    })

    it('queues multiple events correctly', async () => {
      const generator = await app.service('sse').find(connection)
      const iterator = generator[Symbol.asyncIterator]()
      const connectedResult = await iterator.next()
      expect((connectedResult.value as SsePayload).event).toBe('connected')

      const channel = app.channel('test-channel').join(connection)

      app.service('test').registerPublisher('created', () => channel)
      app.service('test').registerPublisher('updated', () => channel)
      app.service('test').registerPublisher('removed', () => channel)

      setImmediate(async () => {
        await app.service('test').create({ id: 1, text: 'First' })
        setImmediate(async () => {
          await app.service('test').update(1, { text: 'Updated' })
          setImmediate(async () => {
            await app.service('test').remove(1)
          })
        })
      })

      const events: SsePayload[] = []
      const result1 = await iterator.next()
      events.push(result1.value as SsePayload)

      const result2 = await iterator.next()
      events.push(result2.value as SsePayload)

      const result3 = await iterator.next()
      events.push(result3.value as SsePayload)

      expect(events).toHaveLength(3)
      expect(events[0].event).toBe('created')
      expect(events[1].event).toBe('updated')
      expect(events[2].event).toBe('removed')

      await iterator.return()
    })

    it('handles multiple connections in the same channel', async () => {
      const connection1 = { query: { name: 'daffl' } }
      const connection2 = { query: { name: 'someone' } }

      const generator1 = await app.service('sse').find(connection1)
      const generator2 = await app.service('sse').find(connection2)

      const iterator1 = generator1[Symbol.asyncIterator]()
      const iterator2 = generator2[Symbol.asyncIterator]()

      const connectedResult1 = await iterator1.next()
      expect((connectedResult1.value as SsePayload).event).toBe('connected')
      const connectedResult2 = await iterator2.next()
      expect((connectedResult2.value as SsePayload).event).toBe('connected')

      const channel = app.channel('broadcast-channel').join(connection1, connection2)
      app.service('test').registerPublisher('created', () => channel)

      setImmediate(async () => {
        await app.service('test').create({ id: 1, text: 'Broadcast message' })
      })

      const [result1, result2] = await Promise.all([iterator1.next(), iterator2.next()])

      expect(result1.value).toEqual({
        event: 'created',
        data: { id: 1, text: 'Broadcast message' },
        path: 'test'
      })

      expect(result2.value).toEqual({
        event: 'created',
        data: { id: 1, text: 'Broadcast message' },
        path: 'test'
      })

      await Promise.all([iterator1.return(), iterator2.return()])
    })

    it('properly cleans up when generator is closed', async () => {
      const generator = await app.service('sse').find(connection)
      const iterator = generator[Symbol.asyncIterator]()

      await iterator.return()

      const result = await iterator.next()
      expect(result.done).toBe(true)
    })

    it('emits disconnect event when generator is closed', async () => {
      const generator = await app.service('sse').find(connection)
      const iterator = generator[Symbol.asyncIterator]()

      await iterator.next() // consume connected event

      const disconnectPromise = new Promise<any>((resolve) => {
        app.once('disconnect', resolve)
      })

      await iterator.return()

      const disconnectedConnection = await disconnectPromise
      expect(disconnectedConnection).toBe(connection)
    })

    it('cleans up a waiting generator when it is closed', async () => {
      const generator = await app.service('sse').find(connection)

      await generator.next()

      const next = generator.next()

      expect(app.listenerCount('publish')).toBe(1)
      await generator.return(undefined)

      expect((await next).done).toBe(true)
      expect(app.listenerCount('publish')).toBe(0)
    })

    it('cleans up a waiting generator when the request is aborted', async () => {
      const abortController = new AbortController()
      const request = new Request('http://localhost/sse', { signal: abortController.signal })
      const disconnected = new Promise((resolve) => app.once('disconnect', resolve))
      const params = { ...connection, request }
      const generator = await app.service('sse').find(params)

      await generator.next()

      const next = generator.next()

      abortController.abort()

      expect((await next).done).toBe(true)
      expect(await disconnected).toBe(params)
      expect(app.listenerCount('publish')).toBe(0)
    })

    it('does not connect until the stream is read', async () => {
      let connections = 0

      app.on('connection', () => connections++)

      const generator = await app.service('sse').find(connection)

      expect(connections).toBe(0)
      expect(app.listenerCount('publish')).toBe(0)

      await generator.next()

      expect(connections).toBe(1)
      expect(app.listenerCount('publish')).toBe(1)
      await generator.return(undefined)
    })

    it('leaves all channels on disconnect', async () => {
      const other = {}
      const empty = app.channel('empty')

      app.on('connection', (connection) => app.channel('first', 'second').join(connection))
      app.channel('second').join(other)

      const generator = await app.service('sse').find(connection)

      await generator.next()
      expect(app.channel('first').connections).toEqual([connection])

      await generator.return(undefined)

      expect(app.channels).toEqual(['empty', 'second'])
      expect(app.channel('second').connections).toEqual([other])
      expect(app.channel('empty')).toBe(empty)
    })

    it('uses a single publish listener for all streams', async () => {
      const connections = [{}, {}, {}]
      const generators = await Promise.all(connections.map((params) => app.service('sse').find(params)))

      await Promise.all(generators.map((generator) => generator.next()))
      expect(app.listenerCount('publish')).toBe(1)

      await generators[0].return(undefined)
      expect(app.listenerCount('publish')).toBe(1)

      app.channel('all').join(...connections)
      app.publish(() => app.channel('all'))

      const events = generators.slice(1).map((generator) => generator.next())

      await app.service('test').create({ id: 1 })

      for (const { value } of await Promise.all(events)) {
        expect(value).toEqual({ event: 'created', data: { id: 1 }, path: 'test' })
      }

      await Promise.all(generators.map((generator) => generator.return(undefined)))
      expect(app.listenerCount('publish')).toBe(0)
    })

    it('supports several streams for the same connection', async () => {
      const first = await app.service('sse').find(connection)
      const second = await app.service('sse').find(connection)

      await Promise.all([first.next(), second.next()])
      await first.return(undefined)

      app.channel('all').join(connection)
      app.publish(() => app.channel('all'))

      const next = second.next()

      await app.service('test').create({ id: 1 })

      expect(((await next).value as SsePayload).data).toEqual({ id: 1 })
      await second.return(undefined)
    })
  })

  describe('teardown', () => {
    it('ends open streams, also when they are waiting for an event', async () => {
      const waiting = await app.service('sse').find(connection)
      const idle = await app.service('sse').find({ query: {} })
      const disconnected: any[] = []

      app.on('disconnect', (connection) => disconnected.push(connection))
      await waiting.next()
      await idle.next()

      const next = waiting.next()

      await app.teardown()

      expect((await next).done).toBe(true)
      expect((await idle.next()).done).toBe(true)
      expect(disconnected.length).toBe(2)
    })

    it('does not accept connections until the application is set up again', async () => {
      await app.teardown()
      await expect(app.service('sse').find(connection)).rejects.toMatchObject({ code: 503 })
      await app.setup()

      const stream = await app.service('sse').find(connection)

      expect((await stream.next()).value.event).toBe('connected')
      await stream.return()
    })

    it('lets a Node server close', async () => {
      const server = createServer(toNodeHandler(createHandler(app)))

      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

      const { port } = server.address() as AddressInfo
      const response = await fetch(`http://127.0.0.1:${port}/sse`)
      const reader = response.body.getReader()

      await reader.read()

      const closed = new Promise((resolve) => server.close(resolve))

      await app.teardown()
      expect((await reader.read()).done).toBe(true)
      server.closeIdleConnections()
      await closed
    })
  })

  it('ends the stream of clients that are too slow', async () => {
    const limited = feathers()

    limited.use('sse', new SseService({ maxBufferedEvents: 2 }))
    limited.use('test', new TestService())
    limited.on('connection', (connection) => limited.channel('all').join(connection))
    limited.publish(() => limited.channel('all'))
    await limited.setup()

    const stream = await limited.service('sse').find(connection)
    const create = async (id: number) => {
      await limited.service('test').create({ id })
      await new Promise((resolve) => setTimeout(resolve, 5))
    }

    await stream.next()
    await create(1)
    await create(2)
    expect((await stream.next()).value.data).toEqual({ id: 1 })
    await create(3)
    expect(limited.channels).toEqual(['all'])
    await create(4)
    expect(limited.channels).toEqual([])
    expect((await stream.next()).done).toBe(true)
  })
})
