// Smoke test for the compiled package with the native HTTP servers of Bun and Deno.
// Run `npm run compile` and then `npm run test:bun` or `npm run test:deno`.
import { strict as assert } from 'node:assert'
import process from 'node:process'
import { feathers } from '../lib/index.js'
import { createHandler } from '../lib/http/index.js'
import { fetchClient } from '../lib/client/index.js'

const app = feathers()

app.use('messages', {
  async find(params) {
    return params.query
  },

  async get(id) {
    return (async function* () {
      yield { id }
      yield { id, done: true }
    })()
  },

  async create(data) {
    return data
  }
})

const handler = createHandler(app)
const server = globalThis.Deno
  ? Deno.serve({ port: 0, onListen() {} }, (request) => handler(request))
  : Bun.serve({ port: 0, fetch: (request) => handler(request) })
const baseUrl = `http://localhost:${globalThis.Deno ? server.addr.port : server.port}`

await app.setup(server)

const service = feathers().configure(fetchClient(fetch, { baseUrl })).service('messages')
const query = { status: { $in: ['read', 'new'] } }

assert.deepEqual(await service.find({ query }), query)
assert.deepEqual(await service.create({ text: 'Hello' }), { text: 'Hello' })

const events = []

for await (const event of await service.get('test')) {
  events.push(event)
}

assert.deepEqual(events, [{ id: 'test' }, { id: 'test', done: true }])

const formData = new FormData()

formData.append('file', new File(['content'], 'test.txt'))

const upload = await fetch(`${baseUrl}/messages`, { method: 'POST', body: formData })

assert.equal(upload.status, 201)
await upload.body.cancel()

const notFound = await fetch(`${baseUrl}/unknown`)

assert.equal(notFound.status, 404)
await notFound.body.cancel()

// Errors after a response has been sent also have to fail this script
await new Promise((resolve) => setTimeout(resolve, 200))

console.log(`Feathers works on ${globalThis.Deno ? `Deno ${Deno.version.deno}` : `Bun ${Bun.version}`}`)

// Does not wait for idle connections like stopping the server does
process.exit()
