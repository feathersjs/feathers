import assert from 'assert'
import { Router } from '@feathersjs/feathers'

describe('router', () => {
  it('can lookup and insert a simple path and returns null for invalid path', () => {
    const r = new Router<string>()

    r.insert('/hello/there/you', 'test')

    const result = r.lookup('hello/there/you/')

    assert.deepStrictEqual(result, {
      params: {},
      data: 'test'
    })

    assert.strictEqual(r.lookup('not/there'), null)
    assert.strictEqual(r.lookup('not-me'), null)
  })

  it('can insert data at the root', () => {
    const r = new Router<string>()

    r.insert('', 'hi')

    const result = r.lookup('/')

    assert.deepStrictEqual(result, {
      params: {},
      data: 'hi'
    })
  })

  it('can insert with placeholder and has proper specificity', () => {
    const r = new Router<string>()

    r.insert('/hello/:id', 'one')
    r.insert('/hello/:id/you', 'two')
    r.insert('/hello/:id/:other', 'three')

    const first = r.lookup('hello/there/')

    assert.throws(() => r.insert('/hello/:id/you', 'two'), {
      message: 'Path hello/:id/you already exists'
    })

    assert.deepStrictEqual(first, {
      params: { id: 'there' },
      data: 'one'
    })

    const second = r.lookup('hello/yes/you')

    assert.deepStrictEqual(second, {
      params: { id: 'yes' },
      data: 'two'
    })

    const third = r.lookup('hello/yes/they')

    assert.deepStrictEqual(third, {
      params: {
        id: 'yes',
        other: 'they'
      },
      data: 'three'
    })

    assert.strictEqual(r.lookup('hello/yes/they/here'), null)
  })

  it('works with different placeholders in different paths (#2327)', () => {
    const r = new Router<string>()

    r.insert('/hello/:id', 'one')
    r.insert('/hello/:test/you', 'two')
    r.insert('/hello/:test/:two/hi/:three', 'three')
    r.insert('/hello/:test/:two/hi', 'four')

    assert.deepStrictEqual(r.lookup('/hello/there'), {
      params: { id: 'there' },
      data: 'one'
    })
    assert.deepStrictEqual(r.lookup('/hello/there/you'), {
      params: { test: 'there' },
      data: 'two'
    })
    assert.strictEqual(r.lookup('/hello/there/bla'), null)
    assert.deepStrictEqual(r.lookup('/hello/there/maybe/hi'), {
      params: { test: 'there', two: 'maybe' },
      data: 'four'
    })
    assert.deepStrictEqual(r.lookup('/hello/there/maybe/hi/test'), {
      params: { three: 'test', two: 'maybe', test: 'there' },
      data: 'three'
    })
  })

  it('can remove paths (#2035)', () => {
    const r = new Router<string>()

    r.insert('/hello/:id', 'one')
    r.insert('/hello/:test/you', 'two')
    r.insert('/hello/here/thing', 'else')

    assert.deepStrictEqual(r.lookup('hello/there'), { params: { id: 'there' }, data: 'one' })

    r.remove('/hello/:id')

    assert.deepStrictEqual(r.lookup('hello/here/you'), { params: { test: 'here' }, data: 'two' })
    assert.deepStrictEqual(r.lookup('hello/here/thing'), { params: {}, data: 'else' })
    assert.strictEqual(r.lookup('hello/there'), null)

    r.remove('/hello/:test/you')
    assert.deepStrictEqual(r.lookup('hello/here/you'), null)
    assert.deepStrictEqual(r.lookup('hello/here/thing'), { params: {}, data: 'else' })

    r.remove('/hello/here/thing')
    assert.ok(!r.root.hasChildren)
  })

  it('keeps sibling routes that share a placeholder when removing a path', () => {
    const r = new Router<string>()

    r.insert('/users/:userId/posts', 'posts')
    r.insert('/users/:userId/comments', 'comments')

    r.remove('/users/:userId/posts')

    assert.strictEqual(r.lookup('users/1/posts'), null)
    assert.deepStrictEqual(r.lookup('users/1/comments'), { params: { userId: '1' }, data: 'comments' })

    r.remove('/users/:userId/comments')

    assert.ok(!r.root.hasChildren)
  })

  it('keeps routes nested below a removed placeholder or parent path', () => {
    const r = new Router<string>()

    r.insert('/hello/:id', 'one')
    r.insert('/hello/:id/you', 'two')
    r.insert('/other', 'parent')
    r.insert('/other/child', 'child')

    r.remove('/hello/:id')
    r.remove('/other/child')

    assert.strictEqual(r.lookup('hello/there'), null)
    assert.deepStrictEqual(r.lookup('hello/there/you'), { params: { id: 'there' }, data: 'two' })
    assert.deepStrictEqual(r.lookup('other'), { params: {}, data: 'parent' })
    assert.strictEqual(r.lookup('other/child'), null)
  })

  it('does nothing when removing a path that does not exist', () => {
    const r = new Router<string>()

    r.insert('/hello/:id', 'one')
    r.remove('/hello/:other')
    r.remove('/nothing/:id')

    assert.deepStrictEqual(r.lookup('hello/there'), { params: { id: 'there' }, data: 'one' })
  })

  it('re-initialize a service with children. (#3432)', () => {
    const r = new Router<string>()

    r.insert('/hello', 'one')
    r.insert('/hello/world', 'else')

    assert.deepStrictEqual(r.lookup('hello'), { params: {}, data: 'one' })

    r.remove('/hello')

    assert.deepStrictEqual(r.lookup('hello/world'), { params: {}, data: 'else' })

    r.insert('/hello', 'two')

    assert.deepStrictEqual(r.lookup('hello'), { params: {}, data: 'two' })
    assert.deepStrictEqual(r.lookup('hello/world'), { params: {}, data: 'else' })
  })

  it('does not match Object.prototype members as path segments', () => {
    const r = new Router<string>()

    r.insert('/users', 'users')
    r.insert('/users/:id', 'user')

    for (const name of ['toString', 'constructor', 'hasOwnProperty', '__proto__']) {
      assert.strictEqual(r.lookup(name), null)
      assert.strictEqual(r.lookup(`users/${name}/extra`), null)
      assert.deepStrictEqual(r.lookup(`users/${name}`), { params: { id: name }, data: 'user' })
    }
  })

  it('can insert and remove paths named like Object.prototype members', () => {
    const r = new Router<string>()

    for (const name of ['toString', 'constructor', 'hasOwnProperty', '__proto__']) {
      r.insert(`/${name}`, name)
      assert.deepStrictEqual(r.lookup(name), { params: {}, data: name })
    }

    assert.strictEqual(r.lookup('valueOf'), null)

    for (const name of ['toString', 'constructor', 'hasOwnProperty', '__proto__']) {
      r.remove(`/${name}`)
      assert.strictEqual(r.lookup(name), null)
    }

    assert.strictEqual(r.root.hasChildren, false)
  })
})
