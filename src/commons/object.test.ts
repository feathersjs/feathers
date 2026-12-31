import { describe, it } from 'vitest'
import { strict as assert } from 'assert'
import { hasOwn, isObject, omit, pick, setOwn } from './index.js'

describe('feathers/commons object', () => {
  it('isObject', () => {
    assert.equal(isObject({}), true)
    assert.equal(isObject([]), false)
    assert.equal(isObject(null), false)
    assert.equal(isObject('object'), false)
  })

  it('hasOwn', () => {
    const obj: any = { a: 1, hasOwnProperty: 'shadowed' }

    assert.equal(hasOwn(obj, 'a'), true)
    assert.equal(hasOwn(obj, 'hasOwnProperty'), true)
    assert.equal(hasOwn(obj, 'toString'), false)
    assert.equal(hasOwn(obj, '__proto__'), false)
    assert.equal(hasOwn(Object.create(null), 'a'), false)
  })

  it('setOwn', () => {
    const obj: any = {}

    assert.equal(setOwn(obj, '__proto__', { polluted: true }), obj)
    setOwn(obj, 'toString', 'value')
    setOwn(obj, 'toString', 'changed')

    assert.deepEqual(Object.keys(obj), ['__proto__', 'toString'])
    assert.deepEqual(obj['__proto__'], { polluted: true })
    assert.equal(obj.toString, 'changed')
    assert.equal(obj.polluted, undefined)
    assert.equal(Object.getPrototypeOf(obj), Object.prototype)

    delete obj['__proto__']
    assert.deepEqual(Object.keys(obj), ['toString'])
  })

  it('pick', () => {
    assert.deepEqual(pick({ name: 'David', first: 1, second: 2 }, 'first', 'second'), {
      first: 1,
      second: 2
    })

    const partial: { name: string; first: number; second?: number } = { name: 'David', first: 1 }

    assert.deepEqual(pick(partial, 'first', 'second'), { first: 1 })

    const unsafe = pick({} as any, 'toString' as any, '__proto__' as any)

    assert.deepEqual(unsafe, {})
    assert.strictEqual(Object.getPrototypeOf(unsafe), Object.prototype)

    const parsed = JSON.parse('{"__proto__":{"polluted":true},"a":1}')
    const picked = pick(parsed, '__proto__' as any, 'a' as any) as any

    assert.strictEqual(Object.getPrototypeOf(picked), Object.prototype)
    assert.strictEqual(picked.polluted, undefined)
    assert.strictEqual(Object.hasOwn(picked, '__proto__'), true)
    assert.deepEqual(picked.__proto__, { polluted: true })
  })

  it('omit', () => {
    const data = { name: 'David', first: 1, second: 2 }

    assert.deepEqual(omit(data, 'first', 'second'), { name: 'David' })
    assert.deepEqual(data, { name: 'David', first: 1, second: 2 }, 'does not modify the original')
  })
})
