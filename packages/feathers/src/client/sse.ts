import { Application, HookContext, NextFunction, Params } from '../declarations.js'

export interface SseClientOptions {
  path: string
  reconnectionDelay?: number
  reconnectionDelayMax?: number
  /**
   * Reconnect if the server sent heartbeats but then nothing for this many milliseconds, for
   * example after the network changed. Set to `0` to disable. Default: `30000`
   */
  heartbeatTimeout?: number
  params?: Params
}

export interface ReconnectingEvent {
  delay: number
  attempt: number
  timeout: number | null
}

function getDelay(attempt: number, reconnectionDelay: number, reconnectionDelayMax: number, jitter = 0.3) {
  const baseDelay = Math.min(reconnectionDelay * Math.pow(2, attempt - 1), reconnectionDelayMax)
  const jit = (Math.random() - 0.5) * (jitter * 2)

  return Math.round(baseDelay * (1 + jit))
}

export function sseClient(options: SseClientOptions) {
  return (client: Application) => {
    const {
      path,
      reconnectionDelay = 1000,
      reconnectionDelayMax = 5000,
      heartbeatTimeout = 30000,
      params: defaultParams = {}
    } = options
    const sseService = client.service(path)

    let attempt = 0
    let timeout: number | null = null
    let currentConnection: AbortController | null = null
    let isActive = false

    const reconnect = (params: Params) => {
      if (timeout !== null || !isActive) {
        return
      }

      const delay = getDelay(++attempt, reconnectionDelay, reconnectionDelayMax)

      timeout = setTimeout(() => {
        timeout = null
        connect(params)
      }, delay) as unknown as number
      sseService.emit('reconnecting', {
        delay,
        attempt,
        timeout: timeout
      })
    }

    const connect = (params: Params) => {
      const abortController = new AbortController()

      currentConnection = abortController

      const sseParams = {
        heartbeatTimeout,
        ...params,
        connection: {
          ...params.connection,
          signal: abortController.signal
        }
      }

      // Do not await the request since the promise won't resolve until an event happens
      sseService
        .find(sseParams)
        .then(async (stream) => {
          try {
            for await (const payload of stream) {
              attempt = 0

              if (abortController.signal.aborted) {
                break
              }

              try {
                if (payload.path === options.path && payload.event === 'connected') {
                  sseService.emit('connected', abortController)
                } else {
                  client.service(payload.path).emit(payload.event, payload.data)
                }
              } catch (error) {
                sseService.emit('error', error)
              }
            }

            // The server ended the stream, e.g. because it is restarting
            if (!abortController.signal.aborted) {
              throw new Error('The server closed the SSE connection')
            }
          } catch (error: unknown) {
            if ((error as Error).name !== 'AbortError') {
              throw error
            }
          }
        })
        .catch((error) => {
          abortController.abort()
          sseService.emit('disconnected', error)

          if ((error as Error).name !== 'AbortError') {
            timeout = null
            reconnect(params)
          }
        })
    }

    client.hooks({
      setup: [
        async (_context: HookContext, next: NextFunction) => {
          await next()
          isActive = true
          connect(defaultParams)
        }
      ],
      teardown: [
        async (_context: HookContext, next: NextFunction) => {
          isActive = false
          clearTimeout(timeout)
          timeout = null
          currentConnection?.abort()
          await next()
        }
      ]
    })
  }
}
