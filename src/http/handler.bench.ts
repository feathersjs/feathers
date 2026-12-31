import { beforeAll, describe, test } from 'vitest'
import { feathers, type Params } from '../index.js'
import { createHandler } from './index.js'

const RUN_OPTIONS = { time: 500, warmupTime: 100 }

const app = feathers()

app.use('todos', {
  async find(params: Params) {
    return [{ id: '1', text: 'Buy milk', query: params.query }]
  },
  async get(id: string) {
    return { id, text: 'Buy milk' }
  },
  async create(data: Record<string, unknown>) {
    return { id: '1', ...data }
  }
})

const handler = createHandler(app)

describe('feathers/http handler benchmark', () => {
  beforeAll(async () => {
    await app.setup()
  })

  test('GET collection with query', async ({ bench }) => {
    await bench.compare(
      bench(
        'Request',
        () => new Request('http://localhost/todos?status=active&tags[]=one&tags[]=two&$limit=10')
      ),
      bench('handler', () =>
        handler(new Request('http://localhost/todos?status=active&tags[]=one&tags[]=two&$limit=10'))
      ),
      RUN_OPTIONS
    )
  })

  test('GET by id', async ({ bench }) => {
    await bench.compare(
      bench('Request', () => new Request('http://localhost/todos/12345')),
      bench('handler', () => handler(new Request('http://localhost/todos/12345'))),
      RUN_OPTIONS
    )
  })

  test('POST JSON', async ({ bench }) => {
    const createRequest = () =>
      new Request('http://localhost/todos', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Buy milk' })
      })

    await bench.compare(
      bench('Request', () => createRequest()),
      bench('handler', () => handler(createRequest())),
      RUN_OPTIONS
    )
  })

  test('not found', async ({ bench }) => {
    await bench.compare(
      bench('Request', () => new Request('http://localhost/missing')),
      bench('handler', () => handler(new Request('http://localhost/missing'))),
      RUN_OPTIONS
    )
  })
})
