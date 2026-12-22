import { CombinedChannel } from '../channel/combined.js'
import { Application, HookContext, Params } from '../declarations.js'

export type SsePayload = {
  event: string
  data: unknown
  path?: string
}

export class SseService {
  app?: Application
  path?: string

  async find(connection: Params) {
    const eventBuffer: SsePayload[] = []
    const { app, path } = this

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

    const publishHandler = (event: string, channel: CombinedChannel, hook: HookContext, data: unknown) => {
      if (isActive && channel.connections.includes(connection)) {
        const eventData = channel.dataFor ? (channel.dataFor(connection) ?? data) : data
        eventBuffer.push({
          event,
          data: eventData,
          path: hook.path
        })

        if (pendingResolve) {
          pendingResolve()
          pendingResolve = null
        }
      }
    }

    const createStream = async function* () {
      const { signal } = (connection as Params & { request?: Request }).request || {}

      if (!isActive || signal?.aborted) {
        return
      }

      // Only connect once the stream is read since otherwise it is never cleaned up
      signal?.addEventListener('abort', stop, { once: true })
      app.addListener('publish', publishHandler)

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
        app.removeListener('publish', publishHandler)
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
  }
}
