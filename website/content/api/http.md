

# HTTP

The `feathers/http` module provides a Web Standard HTTP handler that works across all JavaScript runtimes: Node.js, Deno, Bun, and Cloudflare Workers.

## createHandler

`createHandler(app, middleware?, options?)` creates a Web Standard request handler that processes HTTP requests for your Feathers application.

```ts
import { feathers } from 'feathers'
import { createHandler } from 'feathers/http'

const app = feathers()

app.use('messages', {
  async find() {
    return [{ id: 1, text: 'Hello world' }]
  }
})

const handler = createHandler(app)
```

The handler has the signature `(request: Request) => Promise<Response>` which is the Web Standard used by Deno, Bun, and Cloudflare Workers.

### Options

- `app` - The Feathers application
- `middleware` - Optional array of middleware. Defaults to `[errorHandler(), queryParser(), bodyParser()]`
- `options` - Optional settings:
  - `heartbeatInterval` - How often to send a comment on event streams, in milliseconds. This keeps servers and proxies from closing idle connections. Set to `0` to disable. Defaults to `8000`

## Runtime Usage

### Deno

```ts
import { feathers } from 'feathers'
import { createHandler } from 'feathers/http'

const app = feathers()
// ... configure your app

const handler = createHandler(app)

Deno.serve({ port: 3030 }, handler)

// Call app.setup to initialize all services
await app.setup()
```

### Bun

```ts
import { feathers } from 'feathers'
import { createHandler } from 'feathers/http'

const app = feathers()
// ... configure your app

const handler = createHandler(app)

Bun.serve({
  port: 3030,
  fetch: handler
})

// Call app.setup to initialize all services
await app.setup()
```

### Cloudflare Workers

```ts
import { feathers } from 'feathers'
import { createHandler } from 'feathers/http'

const app = feathers()
// ... configure your app

const handler = createHandler(app)

export default {
  fetch: handler
}
```

### Node.js

Node.js does not have a built-in Web Standard HTTP server, so an adapter is required. The `toNodeHandler` function converts the Web Standard handler to work with Node's `http.createServer`.

```ts
import { createServer } from 'node:http'
import { feathers } from 'feathers'
import { createHandler } from 'feathers/http'
import { toNodeHandler } from 'feathers/http/node'

const app = feathers()
// ... configure your app

const handler = createHandler(app)
const server = createServer(toNodeHandler(handler))

server.listen(3030, () => {
  console.log('Server running on http://localhost:3030')
})

// Call app.setup to initialize all services
await app.setup(server)
```

## toNodeHandler

`toNodeHandler(handler)` converts a Web Standard `(Request) => Promise<Response>` handler to Node's `(IncomingMessage, ServerResponse) => void` signature.

```ts
import { toNodeHandler } from 'feathers/http/node'

const nodeHandler = toNodeHandler(handler)
```

This adapter:

- Converts Node's `IncomingMessage` to a Web Standard `Request`
- Streams the request body
- Writes the Web Standard `Response` back to Node's `ServerResponse`

## Middleware

The HTTP handler uses a middleware chain for request processing. The default middleware handles common tasks like error handling, query parsing, and body parsing.

### errorHandler

Catches errors and returns them as properly formatted JSON responses with appropriate status codes.

```ts
import { errorHandler } from 'feathers/http'
```

Only the message and data of [Feathers errors](./errors) are sent to the client. Any other error responds with a generic `500` since its message may contain internal information. Those errors are passed to `onError`, which defaults to `console.error`:

```ts
errorHandler({
  onError: (error, context) => logger.error(error)
})
```

### queryParser

Parses URL query parameters using [qs](https://www.npmjs.com/package/qs) and adds them to `params.query`.

```ts
import { queryParser } from 'feathers/http'

// With custom parser
import qs from 'qs'
queryParser((query) => qs.parse(query, { arrayLimit: 200 }))
```

### bodyParser

Parses request bodies based on content type:

| Content-Type                        | Parsing Method                       |
| ----------------------------------- | ------------------------------------ |
| `application/json`                  | `request.json()`                     |
| `application/x-www-form-urlencoded` | `request.text()` → `URLSearchParams` |
| `multipart/form-data`               | `request.formData()`                 |
| Everything else                     | Streams `request.body` directly      |

```ts
import { bodyParser } from 'feathers/http'
```

Options:

- `maxSize` - The maximum size of JSON, form-urlencoded and multipart bodies in bytes. Larger bodies respond with a `413`. Defaults to 10 MiB. Streamed content types are not limited, so the service has to check their size.
- `keepBody` - Set to `true` if you need to read the body of `params.request`, for example to verify a webhook signature. This keeps a second copy of the body in memory. Defaults to `false`.

### Custom Middleware

You can provide custom middleware to the handler:

```ts
import { createHandler, errorHandler, queryParser, bodyParser } from 'feathers/http'

const customLogger = async (context, next) => {
  console.log(`${context.request.method} ${context.request.url}`)
  await next()
}

const handler = createHandler(app, [errorHandler(), customLogger, queryParser(), bodyParser()])
```

## params

### params.query

Contains the URL query parameters parsed by the `queryParser` middleware.

```ts
// GET /messages?status=read&limit=10
// params.query = { status: 'read', limit: '10' }
```

### params.provider

For any service method call made through HTTP, `params.provider` will be set to `'rest'`.

### params.headers

Contains the request headers as a plain object.

```ts
// params.headers = { 'content-type': 'application/json', ... }
```

### params.route

Route placeholders in a service URL will be added to `params.route`.

```ts
app.use('users/:userId/messages', messageService)

// GET /users/123/messages
// params.route = { userId: '123' }
```

Values are URL decoded, so `GET /users/a%20b/messages` sets `userId` to `a b`.

### params.request

The original Web Standard `Request` object is available as `params.request`. Its body has already been read unless the `keepBody` option of the [bodyParser](#bodyparser) is set.

## Content Types

### JSON

Standard JSON requests and responses:

```ts
// Request
POST /messages
Content-Type: application/json

{ "text": "Hello world" }

// Service receives
data = { text: 'Hello world' }
```

### Form Data

URL-encoded and multipart form data are automatically parsed:

```ts
// Request
POST /messages
Content-Type: application/x-www-form-urlencoded

text=Hello+world&status=sent

// Service receives
data = { text: 'Hello world', status: 'sent' }
```

### File Uploads

Multipart file uploads use the Web Standard `FormData` API:

```ts
// Request
POST /uploads
Content-Type: multipart/form-data

// Service receives
data = {
  file: File,           // Web Standard File object
  description: 'string'
}
```

Multiple files with the same field name become an array:

```ts
data = {
  files: [File, File, File]
}
```

### Streaming

Non-buffered content types are streamed directly to the service:

```ts
class UploadService {
  async create(stream: ReadableStream, params: Params) {
    // Stream data directly to storage
    const reader = stream.getReader()

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      // Process chunks
    }

    return { uploaded: true }
  }
}
```

## Returning Responses

Services can return a Web Standard `Response` directly for full control:

```ts
class DownloadService {
  async get(id: string) {
    const file = await storage.get(id)

    return new Response(file.stream, {
      headers: {
        'Content-Type': file.contentType,
        'Content-Disposition': `attachment; filename="${file.name}"`
      }
    })
  }
}
```

## Async Iterators (SSE)

Services can return async iterators for Server-Sent Events:

```ts
class StreamService {
  async find() {
    return (async function* () {
      for (let i = 0; i < 10; i++) {
        yield { count: i }
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
    })()
  }
}
```

The response will be sent as `text/event-stream`:

```
data: {"count":0}

data: {"count":1}

data: {"count":2}
...
```

## SSE Service

The `SseService` provides real-time event streaming to clients using Server-Sent Events. It works with [channels](./channels) to push `created`, `updated`, `patched`, `removed` and [custom events](./events#custom-events) to connected clients over a persistent HTTP connection.

### Setup

Register the `SseService` on a path in your application:

```ts
import { feathers } from 'feathers'
import { createHandler } from 'feathers/http'
import { SseService } from 'feathers/sse'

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
import { createHandler } from 'feathers/http'
import { toNodeHandler } from 'feathers/http/node'
import { SseService } from 'feathers/sse'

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

## CORS

The handler automatically sets CORS headers based on the request's `Origin` header:

```
Access-Control-Allow-Origin: <request origin or *>
Vary: Origin
```

For preflight `OPTIONS` requests, the handler returns:

```
Access-Control-Allow-Origin: <origin>
Access-Control-Allow-Methods: <methods supported by the service>, OPTIONS
Access-Control-Allow-Headers: accept, accept-language, content-language, content-type, range, authorization, x-service-method
Vary: Origin
```

### cors

Use the `cors` middleware to restrict origins or to allow requests with credentials. It has to be the first middleware so that it also applies to errors.

```ts
import { createHandler, cors, errorHandler, queryParser, bodyParser } from 'feathers/http'

const handler = createHandler(app, [
  cors({ origin: 'https://example.com', credentials: true }),
  errorHandler(),
  queryParser(),
  bodyParser()
])
```

- `origin` - An allowed origin, a list of origins or a function `(origin) => boolean`. Defaults to every origin.
- `credentials` - Allow requests with credentials like cookies. Requires `origin` to be set. Defaults to `false`.
- `headers` - Request headers to allow in addition to the default ones.
- `maxAge` - How long browsers can cache a preflight response, in seconds.

## Custom Methods

[Custom service methods](./services#custom-methods) can be called via HTTP by setting the `X-Service-Method` header:

```
POST /messages
X-Service-Method: myCustomMethod
Content-Type: application/json

{ "data": "value" }
```

This will call `messages.myCustomMethod({ data: 'value' }, params)`.
