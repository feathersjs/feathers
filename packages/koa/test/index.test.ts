import { strict as assert } from 'assert'
import Koa from 'koa'
import axios from 'axios'
import { ApplicationHookMap, feathers, Id } from '@feathersjs/feathers'
import { Service, restTests } from '@feathersjs/tests'
import { koa, rest, Application, bodyParser, errorHandler } from '../src'

describe('@feathersjs/koa', () => {
  let app: Application

  before(async () => {
    app = koa(feathers())
    app.use(errorHandler())
    app.use(bodyParser())
    app.use(async (ctx, next) => {
      if (ctx.request.path === '/middleware') {
        ctx.body = {
          feathers: ctx.feathers,
          message: 'Hello from middleware'
        }
      } else {
        await next()
      }
    })
    app.configure(rest())
    app.use('/', new Service())
    app.use('query', {
      async find(params: any) {
        return {
          isObjectPrototype: params.query === Object.prototype,
          isSharedFunction: typeof params.query === 'function',
          prototypeIsObject: Object.getPrototypeOf(params.query) === Object.prototype,
          keys: Object.keys(params.query)
        }
      }
    })
    app.use('todo', new Service(), {
      koa: {
        after: [
          async (ctx, next) => {
            const body = ctx.body as any

            if (body.id === 'custom-middleware') {
              body.description = 'Description from custom middleware'
            }

            await next()
          }
        ]
      },
      methods: ['get', 'find', 'create', 'update', 'patch', 'remove', 'customMethod']
    })

    app.hooks({
      setup: [
        async (context, next) => {
          assert.ok(context.app)
          await next()
        }
      ],
      teardown: [
        async (context, next) => {
          assert.ok(context.app)
          await next()
        }
      ]
    } as ApplicationHookMap<Application>)

    await app.listen(8465)
  })

  after(() => app.teardown())

  it('throws an error when initialized with invalid application', () => {
    try {
      koa({} as Application)
      assert.fail('Should never get here')
    } catch (error: any) {
      assert.equal(error.message, '@feathersjs/koa requires a valid Feathers application instance')
    }
  })

  it('returns Koa instance when no Feathers app is passed', () => {
    assert.ok(koa() instanceof Koa)
  })

  it('Koa wrapped and context.app are the same', async () => {
    const app = koa(feathers())

    app.use('/test', {
      async get(id: Id) {
        return { id }
      }
    })

    app.service('test').hooks({
      before: {
        get: [
          (context) => {
            assert.ok(context.app === app)
          }
        ]
      }
    })

    assert.deepStrictEqual(await app.service('test').get('testing'), {
      id: 'testing'
    })
  })

  it('starts as a Koa and Feathers application', async () => {
    const { data } = await axios.get<any>('http://localhost:8465/middleware')
    const todo = await app.service('todo').get('dishes', {
      query: {}
    })

    assert.deepEqual(data, {
      message: 'Hello from middleware',
      feathers: {
        provider: 'rest'
      }
    })
    assert.deepEqual(todo, {
      id: 'dishes',
      description: 'You have to do dishes!'
    })
  })

  it('does not return shared prototypes from the query cache', async () => {
    for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      const { data } = await axios.get<any>(`http://localhost:8465/query?${key}`)

      assert.deepStrictEqual(data, {
        isObjectPrototype: false,
        isSharedFunction: false,
        prototypeIsObject: true,
        keys: []
      })
    }
  })

  it('supports custom service middleware', async () => {
    const { data } = await axios.get<any>('http://localhost:8465/todo/custom-middleware')

    assert.deepStrictEqual(data, {
      id: 'custom-middleware',
      description: 'Description from custom middleware'
    })
  })

  it('works with custom methods that are allowed', async () => {
    const { data } = await axios.post<any>(
      'http://localhost:8465/todo',
      {
        message: 'Custom hello'
      },
      {
        headers: {
          'X-Service-Method': 'customMethod'
        }
      }
    )

    assert.deepStrictEqual(data, {
      data: { message: 'Custom hello' },
      method: 'customMethod',
      provider: 'rest'
    })

    await assert.rejects(
      () =>
        axios.post<any>(
          'http://localhost:8465/todo',
          {},
          {
            headers: {
              'X-Service-Method': 'internalMethod'
            }
          }
        ),
      (error: any) => {
        const { data } = error.response

        assert.strictEqual(data.code, 405)
        assert.strictEqual(data.message, 'Method `internalMethod` is not supported by this endpoint.')

        return true
      }
    )
  })

  it('throws a 404 NotFound JSON error', async () => {
    await assert.rejects(
      () =>
        axios.post<any>(
          'http://localhost:8465/no/where',
          {},
          {
            headers: {
              'X-Service-Method': 'internalMethod',
              Accept: 'application/json'
            }
          }
        ),
      (error: any) => {
        const { data } = error.response

        assert.deepStrictEqual(data, {
          name: 'NotFound',
          message: 'Path /no/where not found',
          code: 404,
          className: 'not-found'
        })

        return true
      }
    )
  })

  it('.teardown closes http server', async () => {
    const app = koa(feathers())
    let called = false

    const server = await app.listen(8787)

    server.on('close', () => {
      called = true
    })

    await app.teardown()
    assert.ok(called)
  })

  it('.teardown works without server (#3224)', async () => {
    const app = koa(feathers())

    await app.teardown()
  })

  restTests('Services', 'todo', 8465)
  restTests('Root service', '/', 8465)
})

describe('@feathersjs/koa QUERY method', () => {
  let app: Application
  const port = 8789

  before(async () => {
    app = koa(feathers())
    app.use(errorHandler())
    app.use(bodyParser())
    // koa-body does not parse the body of QUERY requests
    app.use(async (ctx, next) => {
      if (ctx.method === 'QUERY') {
        const chunks: Buffer[] = []

        for await (const chunk of ctx.req) {
          chunks.push(chunk)
        }

        const raw = Buffer.concat(chunks).toString()

        ;(ctx.request as any).body = raw ? JSON.parse(raw) : undefined
      }

      return next()
    })
    app.configure(rest())
    app.use('todo', {
      async find(params: any) {
        return { method: 'find', query: params.query }
      },
      async get(id: Id, params: any) {
        return { method: 'get', id, query: params.query }
      }
    })
    app.use('nofind', {
      async create(data: any) {
        return data
      }
    })

    await app.listen(port)
  })

  after(() => app.teardown())

  it('calls find with the JSON body as the query', async () => {
    const res = await axios.request({
      method: 'QUERY',
      url: `http://localhost:${port}/todo?name=dishes&done=false`,
      data: { done: true, priority: { $gt: 2 } }
    })

    assert.deepEqual(res.data, {
      method: 'find',
      query: { name: 'dishes', done: true, priority: { $gt: 2 } }
    })
  })

  it('calls get with an id', async () => {
    const res = await axios.request({
      method: 'QUERY',
      url: `http://localhost:${port}/todo/dishes`,
      data: { $select: ['name'] }
    })

    assert.deepEqual(res.data, { method: 'get', id: 'dishes', query: { $select: ['name'] } })
  })

  it('uses the URL query without a body', async () => {
    const res = await axios.request({ method: 'QUERY', url: `http://localhost:${port}/todo?a=b` })

    assert.deepEqual(res.data, { method: 'find', query: { a: 'b' } })
  })

  it('throws a 405 if the service has no find method', async () => {
    await assert.rejects(
      () => axios.request({ method: 'QUERY', url: `http://localhost:${port}/nofind`, data: {} }),
      (error: any) => {
        assert.equal(error.response.status, 405)
        return true
      }
    )
  })
})

describe('@feathersjs/koa context.http', () => {
  let app: Application
  const port = 8790
  const request = (path: string) =>
    axios.get(`http://localhost:${port}/${path}`, { maxRedirects: 0, validateStatus: () => true })

  before(async () => {
    app = koa(feathers())
    app.use(errorHandler())
    app.configure(rest())

    const service = (result: any, http: any) => ({
      async find(params: any) {
        params.http = http
        return result
      }
    })

    app.use('redirect', service(null, { location: '/elsewhere' }))
    app.use('accepted', service(null, { status: 202, headers: { 'X-Job': '12' } }))
    app.use('accepted-body', service({ id: 12 }, { status: 202 }))
    app.use('nothing', service(null, {}))
    app.use('false', service(false, {}))
    app.use('zero', service(0, {}))
    app.hooks({
      around: {
        all: [
          async (context, next) => {
            await next()
            context.http = context.params.http
          }
        ]
      }
    })

    await app.listen(port)
  })

  after(() => app.teardown())

  it('redirects to http.location without a result', async () => {
    const res = await request('redirect')

    assert.equal(res.status, 303)
    assert.equal(res.headers.location, '/elsewhere')
  })

  it('uses http.status with and without a result', async () => {
    const empty = await request('accepted')
    const withBody = await request('accepted-body')

    assert.equal(empty.status, 202)
    assert.equal(empty.headers['x-job'], '12')
    assert.equal(empty.data, '')
    assert.equal(withBody.status, 202)
    assert.deepEqual(withBody.data, { id: 12 })
  })

  it('still returns 204 without a result by default', async () => {
    const res = await request('nothing')

    assert.equal(res.status, 204)
  })

  it('sends false and 0 results with a 200', async () => {
    const falseResult = await request('false')
    const zeroResult = await request('zero')

    assert.equal(falseResult.status, 200)
    assert.strictEqual(falseResult.data, false)
    assert.equal(zeroResult.status, 200)
    assert.strictEqual(zeroResult.data, 0)
  })
})
