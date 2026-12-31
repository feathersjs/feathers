# Real-Time

Feathers uses [Server-Sent Events (SSE)](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events) for real-time communication between the server and client. SSE is built on top of standard HTTP, requires no additional dependencies, and works across all JavaScript runtimes.

## SSE Service

The `SseService` provides real-time event streaming to clients using Server-Sent Events. It works with [channels](./channels) to push `created`, `updated`, `patched`, `removed` and [custom events](./events#custom-events) to connected clients over a persistent HTTP connection.

### Setup

Register the `SseService` on a path in your application:

```ts
import { feathers } from 'feathers'
import { createHandler, SseService } from 'feathers/http'

const app = feathers()

// Register your services
app.use('messages', new MessageService())

// Register the SSE service
app.use('sse', new SseService())

// Set up channels
app.on('connection', (connection) => {
  app.channel('anonymous').join(connection)
})

app.publish(() => app.channel('anonymous'))

const handler = createHandler(app)
```

### How it works

When a client connects to the SSE service via `find`, the service:

1. Registers the client's connection with the application (emitting the `connection` event)
2. Opens a persistent SSE stream
3. Sends a `connected` event to confirm the connection
4. Listens for events published through [channels](./channels) and streams them to the client
5. Automatically cleans up when the connection is closed

Each event sent to the client includes:

- `event` - The event name (e.g. `created`, `patched`)
- `data` - The event payload
- `path` - The service path that emitted the event

If a client does not read events fast enough, up to 1000 of them are kept in memory. After that its stream is closed and the client can connect again. This limit can be changed with `new SseService({ maxBufferedEvents: 5000 })`.

### Shutting down

[app.teardown()](./application#teardownserver) closes all open event streams. A Node server waits for them, so call it together with `server.close()`:

```ts
process.on('SIGTERM', async () => {
  server.close()
  await app.teardown(server)
})
```

### With Node.js

```ts
import { createServer } from 'node:http'
import { feathers } from 'feathers'
import { createHandler, SseService } from 'feathers/http'
import { toNodeHandler } from 'feathers/http/node'

const app = feathers()

app.use('messages', new MessageService())
app.use('sse', new SseService())

app.on('connection', (connection) => {
  app.channel('authenticated').join(connection)
})

app.publish(() => app.channel('authenticated'))

const handler = createHandler(app)
const server = createServer(toNodeHandler(handler))

server.listen(3030)
await app.setup(server)
```

### Client connection

On the client, enable SSE by passing the `sse` option to `fetchClient`. The SSE connection is automatically established during `app.setup()`:

```ts
import { feathers } from 'feathers'
import { fetchClient } from 'feathers/client'

const app = feathers()

app.configure(fetchClient(fetch, {
  baseUrl: 'http://localhost:3030',
  sse: 'sse' // The path where SseService is registered
}))

await app.setup()

// Real-time events are now received automatically
app.service('messages').on('created', (message) => {
  console.log('New message', message)
})
```

For more details on the client-side SSE configuration, see the [SSE client](./client/sse) documentation.
