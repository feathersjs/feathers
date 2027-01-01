import { describe, it, expect } from 'vitest'
import { feathers, Params } from '../index.js'
import { BadRequest } from '../errors.js'
import { bodyParser, cors, createHandler, errorHandler, Middleware, queryParser } from './index.js'

const getHandler = (middleware?: Middleware[]) => {
  const app = feathers()

  app.use(
    'messages',
    {
      async get(id: string) {
        if (id === 'error') {
          throw new Error('Secret')
        }

        if (id === 'null') {
          throw null
        }

        throw new BadRequest('Visible')
      },
      async create(data: any, params: Params & { request: Request }) {
        return { data, bodyUsed: params.request.bodyUsed }
      }
    },
    { methods: ['get', 'create'] }
  )
  app.use('custom', { async run() {} } as any, { methods: ['run'] })
  app.use(
    'users/:userId/posts',
    {
      async find(params: Params) {
        return params.route
      },
      async get(id: string, params: Params) {
        return { id, ...params.route }
      }
    },
    { routeParams: { fixed: 'a%20b' } }
  )

  const handler = createHandler(app, middleware) as (request: Request) => Promise<Response>

  return (path: string, init?: RequestInit) => handler(new Request(`http://localhost${path}`, init))
}

const json = (body: BodyInit, headers = {}) =>
  ({
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
    duplex: 'half'
  }) as RequestInit

describe('http/middleware', () => {
  describe('errorHandler', () => {
    it('does not send the message of unknown errors', async () => {
      const errors: unknown[] = []
      const request = getHandler([errorHandler({ onError: (error) => errors.push(error) })])

      for (const id of ['error', 'null']) {
        const response = await request(`/messages/${id}`)

        expect(response.status).toBe(500)
        expect(await response.json()).toEqual({
          name: 'GeneralError',
          message: 'Internal server error',
          code: 500,
          className: 'general-error'
        })
      }

      expect((errors[0] as Error).message).toBe('Secret')
      expect(errors[1]).toBe(null)
    })

    it('sends Feathers errors from other copies of the package', async () => {
      const errors: unknown[] = []
      // Has the properties of a v5 error but does not extend the `FeathersError` of this package
      const v5Error = Object.assign(new Error('No record found'), {
        type: 'FeathersError',
        name: 'NotFound',
        code: 404,
        className: 'not-found',
        toJSON: () => ({ name: 'NotFound', message: 'No record found', code: 404, className: 'not-found' })
      })
      const app = feathers().use('records', {
        async get() {
          throw v5Error
        }
      })
      const handler = createHandler(app, [errorHandler({ onError: (error) => errors.push(error) })])
      const response = await handler(new Request('http://localhost/records/1'))

      expect(response.status).toBe(404)
      expect(await response.json()).toEqual(v5Error.toJSON())
      expect(errors).toEqual([])
    })

    it('sends Feathers errors without calling onError', async () => {
      const errors: unknown[] = []
      const request = getHandler([errorHandler({ onError: (error) => errors.push(error) })])
      const response = await request('/messages/bad')

      expect(response.status).toBe(400)
      expect((await response.json()).message).toBe('Visible')
      expect(errors).toEqual([])
    })
  })

  describe('bodyParser', () => {
    const middleware = (options = {}) => [errorHandler(), bodyParser({ maxSize: 20, ...options })]
    const stream = (...chunks: string[]) =>
      new ReadableStream({
        start(controller) {
          chunks.forEach((chunk) => controller.enqueue(new TextEncoder().encode(chunk)))
          controller.close()
        }
      })

    it('accepts bodies up to maxSize', async () => {
      const response = await getHandler(middleware())('/messages', json(stream('{"a":"', '123456789012"}')))

      expect(response.status).toBe(201)
      expect((await response.json()).data).toEqual({ a: '123456789012' })
    })

    it('responds with 413 for larger bodies', async () => {
      const request = getHandler(middleware())
      const formData = new FormData()

      formData.append('file', 'x'.repeat(100))

      const responses = [
        await request('/messages', json('{}', { 'content-length': '21' })),
        await request('/messages', json(stream('{"a":"', '1234567890123"}'))),
        await request('/messages', { method: 'POST', body: formData }),
        await request('/messages', { method: 'POST', body: new URLSearchParams({ a: 'x'.repeat(100) }) })
      ]

      expect(responses.map(({ status }) => status)).toEqual([413, 413, 413, 413])
      expect((await responses[0].json()).name).toBe('PayloadTooLarge')
    })

    it('still responds with 400 for invalid bodies', async () => {
      expect((await getHandler(middleware())('/messages', json('{'))).status).toBe(400)
    })

    it('limits the actual body size even when content-length is smaller', async () => {
      const response = await getHandler(middleware())(
        '/messages',
        json('{"a":"' + 'x'.repeat(100) + '"}', { 'content-length': '2' })
      )

      expect(response.status).toBe(413)
      expect((await response.json()).name).toBe('PayloadTooLarge')
    })

    it('does not limit streamed bodies', async () => {
      const response = await getHandler(middleware())(
        '/messages',
        json('x'.repeat(100), { 'content-type': 'text/plain' })
      )

      expect(response.status).toBe(201)
    })

    it('only keeps the request body with keepBody', async () => {
      const getBodyUsed = async (options = {}) =>
        (await (await getHandler(middleware(options))('/messages', json('{}'))).json()).bodyUsed

      expect(await getBodyUsed()).toBe(true)
      expect(await getBodyUsed({ keepBody: true })).toBe(false)
    })
  })

  describe('route parameters', () => {
    it('decodes route parameters but not routeParams', async () => {
      const response = await getHandler()('/users/a%2Fb%20%40/posts/c%20d')

      expect(await response.json()).toEqual({ id: 'c d', userId: 'a/b @', fixed: 'a%20b' })
    })

    it('responds with 400 for invalid encoding', async () => {
      expect((await getHandler()('/users/%zz/posts')).status).toBe(400)
      expect((await getHandler()('/messages/%zz')).status).toBe(400)
    })
  })

  describe('CORS', () => {
    const preflight = (origin = 'https://a.com') => ({ method: 'OPTIONS', headers: { origin } })
    const withCors = (options?: Parameters<typeof cors>[0]) =>
      getHandler([cors(options), errorHandler(), queryParser(), bodyParser()])

    it('allows POST for custom methods and no credentials by default', async () => {
      const { headers } = await getHandler()('/custom', preflight())

      expect(headers.get('access-control-allow-methods')).toBe('POST, OPTIONS')
      expect(headers.get('access-control-allow-origin')).toBe('https://a.com')
      expect(headers.get('access-control-allow-credentials')).toBe(null)
    })

    it('always varies by origin', async () => {
      const request = getHandler()

      for (const path of ['/users/1/posts', '/messages/bad']) {
        expect((await request(path)).headers.get('vary')).toBe('Origin')
      }

      expect((await request('/custom', preflight())).headers.get('vary')).toBe('Origin')
    })

    it('restricts origins, also for errors', async () => {
      for (const origin of [
        'https://a.com',
        ['https://a.com'],
        (value: string) => value === 'https://a.com'
      ]) {
        const request = withCors({ origin })

        for (const path of ['/users/1/posts', '/messages/bad']) {
          const allowed = await request(path, { headers: { origin: 'https://a.com' } })
          const denied = await request(path, { headers: { origin: 'https://b.com' } })

          expect(allowed.headers.get('access-control-allow-origin')).toBe('https://a.com')
          expect(denied.headers.get('access-control-allow-origin')).toBe(null)
          expect(denied.headers.get('access-control-allow-methods')).toBe(null)
          expect(denied.headers.get('access-control-allow-headers')).toBe(null)
          expect(denied.headers.get('access-control-allow-credentials')).toBe(null)
          expect(denied.headers.get('vary')).toBe('Origin')
          expect(denied.status).toBe(allowed.status)
        }
      }
    })

    it('adds Origin to vary unless it is an exact token', async () => {
      const app = feathers()

      app.use('messages', {
        async find() {
          return new Response('ok', { headers: { vary: 'Origin-Header', 'x-test': 'yes' } })
        }
      })

      const request = createHandler(app, [cors({ origin: 'https://a.com' })]) as (
        request: Request
      ) => Promise<Response>
      const response = await request(
        new Request('http://localhost/messages', { headers: { origin: 'https://a.com' } })
      )

      expect(response.headers.get('vary')).toBe('Origin-Header, Origin')
      expect(response.headers.get('access-control-allow-origin')).toBe('https://a.com')
    })

    it('removes a credentials header unless credentials are enabled', async () => {
      const app = feathers()

      app.use('messages', {
        async find() {
          return new Response('ok', { headers: { 'access-control-allow-credentials': 'true' } })
        }
      })

      const request = createHandler(app, [cors({ origin: 'https://a.com' })]) as (
        request: Request
      ) => Promise<Response>
      const response = await request(
        new Request('http://localhost/messages', { headers: { origin: 'https://a.com' } })
      )

      expect(response.headers.get('access-control-allow-origin')).toBe('https://a.com')
      expect(response.headers.get('access-control-allow-credentials')).toBe(null)
    })

    it('removes all CORS headers from denied preflight requests', async () => {
      const request = withCors({ origin: 'https://a.com' })
      const response = await request('/custom', preflight('https://b.com'))

      expect(response.status).toBe(204)
      expect(response.headers.get('access-control-allow-origin')).toBe(null)
      expect(response.headers.get('access-control-allow-methods')).toBe(null)
      expect(response.headers.get('access-control-allow-headers')).toBe(null)
      expect(response.headers.get('vary')).toBe('Origin')
    })

    it('supports credentials, additional headers and maxAge', async () => {
      const request = withCors({
        origin: 'https://a.com',
        credentials: true,
        headers: ['x-api-key'],
        maxAge: 60
      })
      const response = await request('/users/1/posts', { headers: { origin: 'https://a.com' } })
      const { headers, status } = await request('/custom', preflight())

      expect(response.headers.get('access-control-allow-credentials')).toBe('true')
      expect(await response.json()).toEqual({ userId: '1', fixed: 'a%20b' })
      expect(status).toBe(204)
      expect(headers.get('access-control-allow-credentials')).toBe('true')
      expect(headers.get('access-control-allow-headers')).toMatch(/x-service-method, x-api-key$/)
      expect(headers.get('access-control-max-age')).toBe('60')
      expect(
        (await request('/custom', preflight('https://b.com'))).headers.get('access-control-allow-credentials')
      ).toBe(null)
    })

    it('does not allow credentials for every origin', () => {
      expect(() => cors({ credentials: true })).toThrow('list of allowed origins')
      expect(() => cors({ credentials: true, origin: '*' })).toThrow('list of allowed origins')
    })
  })
})

describe('bodyParser content types', () => {
  const send = (contentType: string, body: string) =>
    getHandler()('/messages', { method: 'POST', headers: { 'content-type': contentType }, body })

  it('only looks at the media type', async () => {
    const { data } = await (await send('Application/JSON; charset=utf-8', '{"a":1}')).json()

    expect(data).toEqual({ a: 1 })
  })

  it('does not parse other types that mention JSON in a parameter', async () => {
    // Browsers send this to other origins without a preflight request
    const response = await send('text/plain; a=application/json', '{"a":1}')

    expect((await response.json()).data).not.toEqual({ a: 1 })
  })

  it('keeps repeated form fields and ignores `__proto__`', async () => {
    const response = await send('application/x-www-form-urlencoded', 'a=1&a=2&b=3&__proto__=4&__proto__=5')

    expect((await response.json()).data).toEqual({ a: ['1', '2'], b: '3' })
  })
})
