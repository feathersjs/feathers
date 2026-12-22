import type { SsePayload } from './sse.service.js'

/** An event that is sent to several connections and only has to be encoded once */
export type SharedEvent = SsePayload & { encoded?: Uint8Array }

const encoder = new TextEncoder()
const sharedEvents = new WeakMap<object, SharedEvent>()

const encode = (value: unknown) => encoder.encode(`data: ${JSON.stringify(value)}\n\n`)

export const HEARTBEAT = encoder.encode(': heartbeat\n\n')

/**
 * Creates the payload for a single connection. Every connection gets its own object
 * so that hooks can change it without affecting other connections.
 */
export function createPayload(shared: SharedEvent): SsePayload {
  const payload = { event: shared.event, data: shared.data, path: shared.path }

  sharedEvents.set(payload, shared)

  return payload
}

/**
 * Encodes a value for an event stream. Payloads of a shared event that have not been
 * changed are only encoded for the first connection.
 */
export function encodeEvent(value: any): Uint8Array {
  const shared = value !== null && typeof value === 'object' ? sharedEvents.get(value) : undefined

  if (
    !shared ||
    value.event !== shared.event ||
    value.data !== shared.data ||
    value.path !== shared.path ||
    Object.keys(value).length !== 3
  ) {
    return encode(value)
  }

  return (shared.encoded ||= encode(value))
}
