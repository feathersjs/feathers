import { describe, it, expect } from 'vitest'
import { createPayload, encodeEvent } from './event-stream.js'

const decode = (value: Uint8Array) => new TextDecoder().decode(value)

describe('http/event-stream', () => {
  it('encodes values as server sent events', () => {
    for (const value of [{ a: 1 }, 'text', 0, null, [1]]) {
      expect(decode(encodeEvent(value))).toBe(`data: ${JSON.stringify(value)}\n\n`)
    }
  })

  it('encodes an object that is sent several times with its current state', () => {
    const value = { count: 1 }

    expect(decode(encodeEvent(value))).toBe('data: {"count":1}\n\n')
    value.count = 2
    expect(decode(encodeEvent(value))).toBe('data: {"count":2}\n\n')
  })

  it('encodes the payloads of a shared event once', () => {
    let calls = 0
    const data = {
      toJSON() {
        calls++
        return 'data'
      }
    }
    const shared = { event: 'created', data, path: 'test' }
    const first = encodeEvent(createPayload(shared))
    const second = encodeEvent(createPayload(shared))

    expect(second).toBe(first)
    expect(calls).toBe(1)
    expect(decode(first)).toBe('data: {"event":"created","data":"data","path":"test"}\n\n')
  })

  it('encodes changed payloads separately', () => {
    const shared = { event: 'created', data: { id: 1 }, path: 'test' }

    encodeEvent(createPayload(shared))

    const changed = createPayload(shared)
    const extended = Object.assign(createPayload(shared), { extra: true })

    changed.data = { id: 2 }

    expect(decode(encodeEvent(changed))).toContain('"data":{"id":2}')
    expect(decode(encodeEvent(extended))).toContain('"extra":true')
    expect(decode(encodeEvent(createPayload(shared)))).toContain('"data":{"id":1}')
  })
})
