import { CombinedChannel } from '../channel/combined.js'
import { Application, HookContext, Params } from '../declarations.js'
import { Unavailable } from '../errors.js'
import { createPayload, SharedEvent } from './event-stream.js'

export type SsePayload = {
  event: string
  data: unknown
  path?: string
}

type EventListener = (payload: SsePayload) => void

/**
 * Passes published events on to the streams of the connections in the channel. Uses a single
 * `publish` listener so that an event only has to look at the connections it is sent to.
 */
class EventStreams {
  listeners = new Map<Params, Set<EventListener>>()

  constructor(public app: Application) {}

  add(connection: Params, listener: EventListener) {
    if (this.listeners.size === 0) {
      this.app.addListener('publish', this.publish)
    }

    const listeners = this.listeners.get(connection)

    if (listeners) {
      listeners.add(listener)
    } else {
      this.listeners.set(connection, new Set([listener]))
    }
  }

  remove(connection: Params, listener: EventListener) {
    const listeners = this.listeners.get(connection)

    listeners?.delete(listener)

    if (listeners?.size === 0) {
      this.listeners.delete(connection)
    }

    if (this.listeners.size === 0) {
      this.app.removeListener('publish', this.publish)
    }
  }

  publish = (event: string, channel: CombinedChannel, hook: HookContext, data: unknown) => {
    const { path } = hook
    const shared: SharedEvent = { event, data, path }

    for (const connection of channel.connections) {
      const listeners = this.listeners.get(connection)

      if (!listeners) {
        continue
      }

      const connectionData = channel.dataFor ? (channel.dataFor(connection) ?? data) : data

      for (const listener of listeners) {
        listener(connectionData === data ? createPayload(shared) : { event, data: connectionData, path })
      }
    }
  }
}

export interface SseServiceOptions {
  /**
   * How many events can wait for a client that does not read them fast enough. The stream is
   * closed when there are more. Default: `1000`
   */
  maxBufferedEvents?: number
}

export class SseService {
  app?: Application
  path?: string
  streams?: EventStreams
  openStreams = new Set<AsyncGenerator<SsePayload>>()
  isClosed = false

  constructor(public options: SseServiceOptions = {}) {}

  async find(connection: Params) {
    const eventBuffer: SsePayload[] = []
    const { app, path, streams, openStreams } = this
    const { maxBufferedEvents = 1000 } = this.options

    if (this.isClosed) {
      throw new Unavailable('The server is shutting down')
    }

    if (!app || !path) {
      throw new Error('Can not initialize SSE. Did you call app.setup()?')
    }

    let isActive = true
    let pendingResolve: (() => void) | null = null

    // Wakes up a waiting generator so that it can finish and clean up
    const stop = () => {
      isActive = false
      pendingResolve?.()
      pendingResolve = null
    }

    const addEvent: EventListener = (payload) => {
      if (eventBuffer.length >= maxBufferedEvents) {
        // Ends the stream instead of leaving out events. Clients can connect again.
        eventBuffer.length = 0
        stream.return(undefined).catch(() => {})
        return
      }

      eventBuffer.push(payload)
      pendingResolve?.()
      pendingResolve = null
    }

    const createStream = async function* (): AsyncGenerator<SsePayload, void, unknown> {
      const { signal } = (connection as Params & { request?: Request }).request || {}

      if (!isActive || signal?.aborted) {
        return
      }

      // Only connect once the stream is read since otherwise it is never cleaned up
      signal?.addEventListener('abort', stop, { once: true })
      streams.add(connection, addEvent)
      openStreams.add(stream)

      try {
        app.emit('connection', connection)

        yield {
          event: 'connected',
          data: connection.query || {},
          path
        }

        while (isActive) {
          while (isActive && eventBuffer.length > 0) {
            yield eventBuffer.shift()!
          }

          if (!isActive) {
            break
          }

          await new Promise<void>((resolve) => {
            pendingResolve = resolve
          })
        }
      } finally {
        isActive = false
        signal?.removeEventListener('abort', stop)
        streams.remove(connection, addEvent)
        openStreams.delete(stream)
        app.emit('disconnect', connection)
      }
    }

    const stream = createStream()
    const originalReturn = stream.return.bind(stream)

    // A generator that is waiting for the next event only returns after it has been woken up
    stream.return = (value) => {
      stop()
      return originalReturn(value)
    }

    return stream
  }

  async setup(app: Application, path: string) {
    this.app = app
    this.path = path
    this.isClosed = false

    // Keep open streams if the application is set up again
    if (this.streams?.app !== app) {
      this.streams = new EventStreams(app)
    }
  }

  /** Closes all open streams since servers wait for them when shutting down */
  async teardown(_app: Application, _path: string) {
    this.isClosed = true
    await Promise.all([...this.openStreams].map((stream) => stream.return(undefined)))
  }
}
