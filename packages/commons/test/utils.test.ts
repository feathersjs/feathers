/* tslint:disable:no-unused-expression */
import { strict as assert } from 'assert'
import * as _ from '../src'
import { hasOwn, setOwn } from '../src'

describe('@feathersjs/commons utils', () => {
  it('stripSlashes', () => {
    assert.equal(_.stripSlashes('some/thing'), 'some/thing')
    assert.equal(_.stripSlashes('/some/thing'), 'some/thing')
    assert.equal(_.stripSlashes('some/thing/'), 'some/thing')
    assert.equal(_.stripSlashes('/some/thing/'), 'some/thing')
    assert.equal(_.stripSlashes('//some/thing/'), 'some/thing')
    assert.equal(_.stripSlashes('//some//thing////'), 'some//thing')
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

  it('isPromise', () => {
    assert.equal(_.isPromise(Promise.resolve()), true)
    assert.ok(
      _.isPromise({
        then() {
          return true
        }
      })
    )
    assert.equal(_.isPromise(null), false)
  })

  it('createSymbol', () => {
    assert.equal(typeof _.createSymbol('a test'), 'symbol')
  })

  describe('_', () => {
    it('isObject', () => {
      assert.equal(_.isObject({}), true)
      assert.equal(_.isObject([]), false)
      assert.equal(_.isObject(null), false)
    })

    it('isObjectOrArray', () => {
      assert.equal(_.isObjectOrArray({}), true)
      assert.equal(_.isObjectOrArray([]), true)
      assert.equal(_.isObjectOrArray(null), false)
    })

    it('each', () => {
      _.each({ hi: 'there' }, (value, key) => {
        assert.equal(key, 'hi')
        assert.equal(value, 'there')
      })

      _.each(['hi'], (value, key) => {
        assert.equal(key, 0)
        assert.equal(value, 'hi')
      })

      // @ts-expect-error (should fail)
      _.each('moo', () => assert.fail('Should never get here'))
    })

    it('some', () => {
      assert.ok(_.some(['a', 'b'], (current) => current === 'a'))
      assert.ok(!_.some(['a', 'b'], (current) => current === 'c'))
    })

    it('every', () => {
      assert.ok(_.every(['a', 'a'], (current) => current === 'a'))
      assert.ok(!_.every(['a', 'b'], (current) => current === 'a'))
    })

    it('keys', () => {
      const data = { hi: 'there', name: 'David' }
      assert.deepEqual(_.keys(data), ['hi', 'name'])
    })

    it('values', () => {
      const data = { hi: 'there', name: 'David' }
      assert.deepEqual(_.values(data), ['there', 'David'])
    })

    it('isMatch', () => {
      assert.ok(
        _.isMatch(
          {
            test: 'me',
            hi: 'you',
            more: true
          },
          {
            test: 'me',
            hi: 'you'
          }
        )
      )

      assert.ok(
        !_.isMatch(
          {
            test: 'me',
            hi: 'you',
            more: true
          },
          {
            test: 'me',
            hi: 'there'
          }
        )
      )
    })

    it('isEmpty', () => {
      assert.ok(_.isEmpty({}))
      assert.ok(!_.isEmpty({ name: 'David' }))
    })

    it('extend', () => {
      assert.deepEqual(_.extend({ hi: 'there' }, { name: 'david' }), {
        hi: 'there',
        name: 'david'
      })
    })

    it('omit', () => {
      assert.deepEqual(
        _.omit(
          {
            name: 'David',
            first: 1,
            second: 2
          },
          'first',
          'second'
        ),
        {
          name: 'David'
        }
      )
    })

    it('pick', () => {
      assert.deepEqual(
        _.pick(
          {
            name: 'David',
            first: 1,
            second: 2
          },
          'first',
          'second'
        ),
        {
          first: 1,
          second: 2
        }
      )

      assert.deepEqual(
        _.pick(
          {
            name: 'David',
            first: 1
          },
          'first',
          'second'
        ),
        {
          first: 1
        }
      )
    })

    it('merge', () => {
      assert.deepEqual(_.merge({ hi: 'there' }, { name: 'david' }), {
        hi: 'there',
        name: 'david'
      })

      assert.deepEqual(
        _.merge(
          {},
          {
            name: 'david',
            nested: { obj: true }
          }
        ),
        {
          name: 'david',
          nested: { obj: true }
        }
      )

      assert.deepEqual(_.merge({ name: 'david' }, {}), {
        name: 'david'
      })

      assert.deepEqual(
        _.merge(
          {
            hi: 'there',
            my: {
              name: { is: 'david' },
              number: { is: 1 }
            }
          },
          { my: { name: { is: 'eric' } } }
        ),
        {
          hi: 'there',
          my: {
            number: { is: 1 },
            name: { is: 'eric' }
          }
        }
      )

      assert.equal(_.merge('hello', {}), 'hello')

      // A nested object replaces a non-object target value instead of
      // being silently dropped
      assert.deepEqual(_.merge({ a: 'x', b: [1], c: 1 }, { a: { y: 2 }, b: { z: 3 }, c: { w: 4 } }), {
        a: { y: 2 },
        b: { z: 3 },
        c: { w: 4 }
      })
    })

    it('merge does not pollute Object.prototype', () => {
      _.merge({}, JSON.parse('{"__proto__":{"polluted":"x"}}'))
      _.merge({}, JSON.parse('{"constructor":{"prototype":{"polluted2":"y"}}}'))
      assert.strictEqual(({} as any).polluted, undefined)
      assert.strictEqual(({} as any).polluted2, undefined)
      assert.strictEqual((Object.prototype as any).polluted, undefined)
      assert.strictEqual((Object.prototype as any).polluted2, undefined)
    })
  })
})
