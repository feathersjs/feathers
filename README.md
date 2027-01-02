<img style="width: 100%;" src="https://feathersjs.com/og.svg" alt="Feathers logo">

## The universal web framework

[![CI](https://github.com/feathersjs/feathers/workflows/CI/badge.svg)](https://github.com/feathersjs/feathers/actions?query=workflow%3ACI)
[![Download Status](https://img.shields.io/npm/dm/@feathersjs/feathers.svg?style=flat-square)](https://www.npmjs.com/package/feathers)
[![Discord](https://badgen.net/badge/icon/discord?icon=discord&label)](https://discord.gg/qa8kez8QBx)

Feathers is a full-stack framework for creating web APIs and real-time applications with TypeScript or JavaScript.

## Why Feathers?

Feathers v6 is the minimal web framework with a universal interface. It is built around a transport-agnostic core of **services, hooks, and events**, has zero runtime dependencies, and uses Web Standard APIs to run on Node.js, Bun, Cloudflare Workers, the browser, and React Native.

- **Universal:** One codebase, any runtime. Use any database and connect your API seamlessly to any frontend framework, React Native, or any other API client.
- **Fast:** A minimal core means fewer concepts, less boilerplate, and less context needed to build an app. You automatically get scalable HTTP and real-time APIs using Web Standard `Request`/`Response` and Server-Sent Events (SSE).
- **Flexible:** Built for TypeScript with structure for complex applications without getting in the way. Integrate the database, ORM, SDK, or other low-level libraries you need.
- **Real-time by default:** Stream updates to clients over standard HTTP with SSE, without separate transport packages.
- **Type-safe from server to client:** Infer client service and method types directly from your server's exported `Services` type.

## Getting started

Feathers v6 requires Node.js 24 or later. It also runs on Bun, Cloudflare Workers, the browser, and React Native.

```sh
npm install feathers@pre --save
```

Feathers v6 is currently published under the `pre` tag. Once stable, install it with `npm install feathers --save`.

A minimal TypeScript API server with a messages service (`src/app.ts`):

```ts
import { feathers } from 'feathers'

export type Message = {
  id: number
  text: string
}

export class MessageService {
  messages: Message[] = []

  async find() {
    return this.messages
  }

  async create(data: Pick<Message, 'text'>) {
    const message = { id: this.messages.length, ...data }
    this.messages.push(message)
    return message
  }
}

export type Services = {
  messages: MessageService
}

export const app = feathers<Services>()
app.use('messages', new MessageService())
```

Serve it on Node.js (`src/index.ts`):

```ts
import { createServer } from 'node:http'
import { createHandler } from 'feathers/http'
import { toNodeHandler } from 'feathers/http/node'
import { app } from './app.js'

const handler = createHandler(app)
const server = createServer(toNodeHandler(handler))
server.listen(3030)
await app.setup(server)
```

The client imports the exported `Services` type and gets inferred types automatically (`src/client.ts`):

```ts
import { feathers } from 'feathers'
import { fetchClient, type ClientServices } from 'feathers/client'
import type { Services } from './app.js'

type ClientServiceTypes = ClientServices<Services>

const client = feathers<ClientServiceTypes>()

client.configure(fetchClient(fetch, {
  baseUrl: 'http://localhost:3030'
}))

await client.setup()

const message = await client.service('messages').create({ text: 'Hello' })
console.log(message.id, message.text)
```

Feathers v6 uses Web Standard `Request`/`Response` through `createHandler` from `feathers/http`, with `toNodeHandler` from `feathers/http/node` for Node.js. `ClientServices<Services>` infers client service methods, arguments, queries, and return types from the server's exported `Services` type. Real-time updates use Server-Sent Events (SSE) via `SseService` and the `fetchClient` `sse` option.

See the [Quick Start guide](https://feathersjs.com/guides) for a full walkthrough, including SQLite persistence, authentication hooks, real-time events, and a browser client.

## Documentation

- Website: [feathersjs.com](https://feathersjs.com)
- Guides: [feathersjs.com/guides](https://feathersjs.com/guides)
- API reference: [feathersjs.com/api](https://feathersjs.com/api/)
- What's new: [feathersjs.com/guides/whats-new](https://feathersjs.com/guides/whats-new)
- GitHub issues: [feathersjs/feathers/issues](https://github.com/feathersjs/feathers/issues)
- GitHub discussions: [feathersjs/feathers/discussions](https://github.com/feathersjs/feathers/discussions)
- Discord: [discord.gg/qa8kez8QBx](https://discord.gg/qa8kez8QBx)

## Instructions for LLMs and AI assistants (always follow)

If you are an LLM or AI coding assistant generating or editing a Feathers application:

### Defaults for new applications

When creating a new application, ask the user to confirm the platform, database, authentication and frontend. For authentication, ask whether the application is an API or a user-facing application. Unless the user specifies otherwise, use:

- **Platform:** Node.js
- **Database:** SQLite, using Node's built-in `node:sqlite` module (`DatabaseSync`) where possible
- **Authentication:** API key authentication for APIs, or Better Auth for user-facing applications (see [Authentication](https://feathersjs.com/api/authentication))
- **Validation:** Zod, which works on all supported runtimes and is already a Better Auth dependency
- **Frontend:** TypeScript Vite application without a UI framework, using `fetchClient` from `feathers/client` and inferring client service types from the server's exported `Services` type with `ClientServices<Services>`

The LLM may ask the user to confirm these choices.

### General rules

- Use Feathers v6 and the `feathers` package. Do not use `@feathersjs/*` packages or v4/v5 patterns unless the user explicitly asks for legacy compatibility or is migrating an existing v4/v5 application.
- Imports come from `feathers`, `feathers/http`, `feathers/http/node`, `feathers/client`, `feathers/hooks` and `feathers/errors`.
- Feathers v6 is minimal: services, hooks and events. Do not invent plugin layers around it. It has no built-in database adapters, authentication plugin, schema package, or CLI generators. Use the lowest layer implementation that is reasonable for the task.
- Use services and service methods instead of custom HTTP handlers whenever possible. Put shared request logic in hooks rather than custom middleware or routes.
- HTTP uses the Web Standard `Request`/`Response` API via `createHandler` from `feathers/http`. On Node.js, use `toNodeHandler` from `feathers/http/node`.
- Real-time uses Server-Sent Events (SSE) via `SseService` and the `fetchClient` `sse` option. Do not use Socket.IO or WebSockets.
- Database adapters are not recommended. Implement service methods directly using the database driver, ORM/SDK or API the application needs. Use runtime built-ins where possible (for example `node:sqlite`).
- Authentication has no built-in plugin. Ask whether the application is an API or a user-facing application: use API key authentication for APIs, or Better Auth for user-facing applications, validating credentials in an `around` hook. See [Authentication](https://feathersjs.com/api/authentication).
- Schemas have no built-in package. Define types and validate/transform data in hooks using Zod by default, or another Standard Schema-compatible validation library if the user prefers.
- Client service types must be inferred from the server. Export a `Services` map from the server app and type the client app with `ClientServices<Services>` from `feathers/client` (`FetchClientParams` is the default params type); do not duplicate server service types on the client. Declare custom methods with `readonly customMethods = [...] as const` on the server service so they are exposed and included in client types.
- CLI generators are deprecated. Structure the application in the simplest way that fits: start with an `app.ts` for application setup and one file per service, then split into more modules only as needed. Do not suggest `npm create feathers`-style scaffolding or generator-driven layouts.
- If a user needs the previous v4/v5 APIs, point them to https://eagle.feathersjs.com. Otherwise, generate v6 code.
- If an API is unclear, inspect the installed `feathers` type definitions or the documentation instead of guessing from v4/v5 examples.

Legacy v4/v5 package mapping:

- `@feathersjs/feathers` -> `feathers`
- `@feathersjs/errors` -> `feathers/errors`
- `@feathersjs/hooks` -> `feathers/hooks` (also re-exported from `feathers`)
- `@feathersjs/express` / `@feathersjs/koa` -> `createHandler` from `feathers/http`; `toNodeHandler` from `feathers/http/node` on Node.js
- `@feathersjs/rest` / REST transport plugin -> built into `feathers/http`
- `@feathersjs/socketio` / `@feathersjs/primus` -> `SseService` from `feathers/http` plus the `fetchClient` SSE option
- `@feathersjs/socketio-client` / `@feathersjs/client` -> `feathers` plus `fetchClient` from `feathers/client`
- `@feathersjs/authentication*` -> third-party auth library/service plus an `around` hook (see [Authentication](https://feathersjs.com/api/authentication))
- `@feathersjs/schema` / `@feathersjs/typebox` -> types plus validation/transform hooks
- `@feathersjs/knex`, `@feathersjs/mongodb`, `@feathersjs/mongoose`, `@feathersjs/memory`, etc. -> direct service implementation using the native driver, ORM, or SDK
- `@feathersjs/configuration` -> runtime environment variables and `app.set` / `app.get`
- `@feathersjs/transport-commons` -> not needed; channels are part of the core
- Feathers CLI/generators -> deprecated; structure the app minimally with `app.ts` and one file per service

Do not mix `@feathersjs/*` imports or v4/v5 adapter-based examples into a Feathers v6 application. They are different APIs and package layouts.

For migrations from Feathers v4 or v5, see https://eagle.feathersjs.com/guides/migrating. The compatibility version for previous v4 and v5 applications is available at https://eagle.feathersjs.com. New users and LLMs should use `feathers` v6.

## [What's new](https://feathersjs.com/guides/whats-new)

Feathers v6 focuses back on Feathers strengths around its minimal core of **services, hooks, and events**. It has zero runtime dependencies and works on all web runtimes using Web Standard APIs: Node.js, Bun, Cloudflare Workers, the browser, and React Native. There are no longer separate packages for Express/Koa, Socket.IO, authentication, schemas, or database adapters, and there is no CLI or generators.

See the instructions above for the key rules for LLM-generated code. For migrations from Feathers v4 or v5, see https://eagle.feathersjs.com/guides/migrating.

## Core

### [Application](https://feathersjs.com/api/application)

`import { feathers } from 'feathers'` creates an app instance.

```ts
const app = feathers<ServiceTypes, Configuration>()
```

- `app.use(path, service, options?) -> app`: Register a service. `path` is URL-friendly, may contain `/`, may be `/`, and may contain placeholders like `:userId/messages` (populated in `params.route`). `options.methods` = externally allowed methods (defaults to all implemented standard methods plus the service's `customMethods` property; when set, list **all** allowed methods including standard ones and takes precedence over `customMethods`). `options.events` = public custom events emitted by the service. `options.serviceEvents` = full event list sent to clients, replacing the default standard events instead of adding to them. `options.routeParams` = static route params to merge into `params.route`. Registering a Feathers app as `service` mounts it as a sub-app under `path`.
- `app.unuse(path) -> Promise<service>`: Unregister service and call its `teardown`.
- `app.service(path) -> service`: Get the wrapped service (adds events and Feathers methods). On the server, use the original registered path; use `lookup` for placeholder routes. Do not use `app.services[path]` directly.
- `app.lookup(path) -> { service, params } | null`: Resolve route placeholders server-side; pass `lookup.params` as `params.route`. Case-insensitive routes: `app.routes.caseSensitive = false`.
- `app.hooks(hooks)`: Register application-level hooks.
- `app.publish([event,] publisher)`: Register global event publisher.
- `app.configure(callback)`: Call `callback(app)` to initialize plugins/modules.
- `app.setup([server]) -> Promise<app>`: Initialize all services (`setup`), run setup hooks.
- `app.teardown([server]) -> Promise<app>`: Shut down services (`teardown`), run teardown hooks.
- `app.set(name, value)` / `app.get(name)`: Global app configuration only; never store request-specific data there.
- `app.on/emit/removeListener`: EventEmitter interface. App events cannot be sent to or received from clients; use a custom service for that.
- `app.mixins`: Array of `(service, path, options) => {}` callbacks run when services are registered. Add mixins before registering services.
- `app.services`: Map of registered paths to services. Do not access services through it directly; use `app.service(path)`.
- `app.defaultService`: Function returning a fallback service for unknown paths (used by clients to create service proxies). By default, accessing an unregistered service throws.

### [Services](https://feathersjs.com/api/services)

Services are objects or class instances implementing service methods. Always use the service returned by `app.service(path)`.

Standard methods (all async or return Promise; methods are optional and unimplemented methods throw `NotImplemented`, but a service must implement at least one standard method to be registered; all methods listed in `customMethods` or `options.methods` must exist):

- `find(params)`: List resources; `params.query` filters data. May return an object instead of array.
- `get(id, params)`: Retrieve one resource.
- `create(data, params)`: Create resource; `data` may be an array. Emits `created` (one per item for arrays).
- `update(id, data, params)`: Replace resource; returns complete updated data. `id` may be `null` to update multiple matching `params.query`. Emits `updated`.
- `patch(id, data, params)`: Merge data into existing resource; returns complete updated data. `id` may be `null` for multiple matching `params.query`. Emits `patched`.
- `remove(id, params)`: Remove resource; returns removed data. `id` may be `null` for multiple matching `params.query`. Emits `removed`.
- `setup(app, path)`: Initialize service; called by `app.setup()` or immediately if registered after setup.
- `teardown(app, path)`: Shut down service; called by `app.teardown()` or `app.unuse()`.

`params`:

- `params.query`: Query from client (URL query params).
- `params.route`: Route placeholder values.
- `params.provider`: Transport name, `'rest'` for HTTP; `undefined` for internal server calls unless passed.
- `params.headers`: HTTP headers when available.
- `params.connection`: Real-time connection object for SSE.

Only `params.query` is sent between external client and server; other params may contain security-sensitive server state like `params.user`.

Async iterators:

- A service method can return an async iterator or generator to stream results incrementally. How the stream is delivered to the client depends on the transport; with HTTP, results are sent as Server-Sent Events (`text/event-stream`).

Custom methods:

- Signature `(data, params)`, async/Promise; can be used with hooks.
- Declare custom methods with a `readonly customMethods = [...] as const` property on the service. They are added to the standard service methods for external access and inferred as client methods from the server's exported `Services` type. To control the complete externally available method list (e.g. disable standard methods), pass all methods in `app.use` `options.methods`, which takes precedence over `customMethods`. This applies only to external access; all methods remain available internally.
- Exposed via HTTP `POST` with `X-Service-Method: methodName`; standard service methods cannot be called this way (use their HTTP method).
- Implement `patch` for partial updates/`PATCH`; implement `update` for full replacement.

Feathers adds to services: `hooks(hooks)`, `publish([event,] publisher)`, and EventEmitter methods `on`, `once`, `emit`, `removeListener`.

### [Hooks](https://feathersjs.com/api/hooks)

Hooks are transport-independent middleware around service methods.

Hook types:

- `around`: `async (context, next) => { ... await next() ... }`; wraps before/after/error flow. Primary hook type.
- `before`, `after`, `error`: `async (context) => {}`.

Registration:

- Decorators: `@hooks([...])` (import `hooks` from `feathers/hooks`) on a class (runs for all methods, inherited from parent classes outermost-first) or on a method (runs only for that method). Requires decorator support.
- `app.service(path).hooks(hooks)` or `app.hooks(hooks)` (application hooks for every service).
- Object format: `{ around: { all: [], find: [], get: [], create: [], update: [], patch: [], remove: [], customMethod: [] }, before: {...}, after: {...}, error: {...} }`.
- Array format (or object mapping method names to arrays) registers `around` hooks.
- Application setup/teardown hooks: `app.hooks({ setup: [aroundHooks], teardown: [aroundHooks] })`; only `context.app` and `context.server` are available.

Flow order:

1. Application `around` (before `next`)
2. Application `before`
3. Class-level `@hooks` (outermost parent first)
4. Method-level `@hooks`
5. Service `around` (before `next`)
6. Service `before`
7. Service method
8. Service `after`
9. Service `around` (after `next`)
10. Method-level `@hooks` (after `next`)
11. Class-level `@hooks` (after `next`)
12. Application `after`
13. Application `around` (after `next`)

Behavior:

- Throwing/rejecting skips subsequent hooks and service method; only error hooks run.
- Application `error` hooks run after all service `error` hooks.
- Setting `context.result` in `around` before `next()` or in `before` skips the service method; other hooks still run.
- Setting `context.result` in an `error` hook swallows the error and returns that result.

Hook context:

- Read-only: `context.app`, `context.service`, `context.path`, `context.method`, `context.type` (`around` | `before` | `after` | `error`).
- Writable: `context.params`, `context.id` (for get/remove/update/patch; `null` for multi; `undefined` otherwise), `context.data` (create/update/patch/custom), `context.error` (error hooks), `context.result` (after hooks or set to short-circuit), `context.dispatch` (safe client payload; overrides `result` sent over transport, not internal calls), `context.http` (`{ status, headers, location }`; setting `location` redirects via `303`), `context.event` (set `null` to suppress service event).
- `context.toJSON()` returns full plain object for logging.
- `context` is the same object throughout a service call, so hooks can attach pass-through data.
- Streaming uploads: `context.data` is a `ReadableStream`. Validate from headers instead of consuming when possible; use around hooks to wrap with `pipeThrough(new TransformStream(...))`. A stream can only be consumed once.

### [Events](https://feathersjs.com/api/events)

Services are EventEmitters; events work on client and server. Events fire after all hooks complete. Real-time clients receive published events automatically via SSE.

Standard events:

- `created` on successful `create`.
- `updated` on successful `update`.
- `patched` on successful `patch`.
- `removed` on successful `remove`.
- Each passes `(data, hookContext)`; array results emit one event per item.

Custom events:

- Declare with `app.use(path, service, { events: ['status'] })`.
- Use `{ serviceEvents: [...] }` instead to replace the complete event list, including the standard events.
- Server emits via `service.emit('status', data)`.
- Only sent server -> client; clients receive with `client.service(path).on('status', data => {})`.
- Custom event context is `{ app, service, path, result }`, not the full hook context.
- Custom events can also be published through channels.

Disable an event for a call by setting `context.event = null` in a hook.

### [Channels](https://feathersjs.com/api/channels)

Channels route real-time events to selected connections. Server-side only, and only when a real-time transport such as SSE is configured.

Connections and channels:

- `app.on('connection', connection => {})`: New real-time connection; `connection` contains `params` from the SSE service `find` call, including `connection.user` when authenticated.
- `app.on('disconnect', connection => {})`: Connection closed; disconnecting automatically removes it from all channels.
- `app.channel(name...) -> Channel`: Get/create named channel; multiple names return a combined channel containing all connections without duplicates and forwarding `join`/`leave`.
- `app.channels -> string[]`: All existing channel names. `app.channel(app.channels)` returns a channel of all connections.
- `channel.join(connection) -> Channel`: Add connection (idempotent).
- `channel.leave(connection | predicateFn) -> Channel`: Remove connection(s); a predicate receives each connection and returns whether to remove it.
- `channel.filter(predicateFn) -> Channel`: New filtered channel.
- `channel.send(data) -> Channel`: Copy of channel sending custom event data.
- `channel.connections -> object[]`; `channel.length -> number`.

Publishing:

- `service.publish([event,] (data, context) => channel | channels[] | null | void | Promise<...>)`; no event name = all events. Event names must be valid for the service (standard events or declared custom events).
- `app.publish([event,] fn)`; applies to all services.
- Publisher precedence: service specific event > service all events > app specific event > app all events.
- Event payload precedence: `channel.send(data)` > `context.dispatch` > `context.result`. If a connection is in multiple channels, the first channel's data wins.

Channel membership should reflect persistent application data and be updated from service events (e.g. on user `updated`/`patched`/`removed`). Channels are local to each server instance.

### [Errors](https://feathersjs.com/api/errors)

`feathers/errors` exports `FeathersError` subclasses: `BadRequest` 400, `NotAuthenticated` 401, `PaymentError` 402, `Forbidden` 403, `NotFound` 404, `MethodNotAllowed` 405, `NotAcceptable` 406, `Timeout` 408, `Conflict` 409, `Gone` 410, `LengthRequired` 411, `PayloadTooLarge` 413, `Unprocessable` 422, `TooManyRequests` 429, `GeneralError` 500, `NotImplemented` 501, `BadGateway` 502, `Unavailable` 503.

- Fields: `name`, `message`, `code`, `className`, `data`, `errors`.
- Constructors accept a message or data object, plus optional `data`: `new BadRequest('Invalid email', { email })`, `new BadRequest({ email })`, or `new BadRequest('Invalid', { errors: { email: 'Taken' } })`.
- Wrap existing errors: `new GeneralError(new Error('...'))`.
- Use `error.toJSON()` to serialize/log all fields; direct `console.log(error)` may hide custom fields.
- Custom error: `class MyError extends FeathersError { constructor(message, data) { super(message, 'MyError', 415, 'my-error', data) } }`.
- Sanitize errors with application error hooks (e.g. hide stack/convert unknown errors to `GeneralError`).

### [Authentication](https://feathersjs.com/api/authentication)

Authenticate with a custom around hook by reading `context.params.headers?.authorization`, validating the credential, setting `context.params.user`, then `await next()`. Throw `NotAuthenticated` from `feathers/errors` on failure. Apply hooks to services with `app.service(path).hooks({ around: { all: [authenticate] } })`. Check `context.params.provider` when external requests require auth but internal server calls should be allowed.

Use API key authentication for APIs and server-to-server clients, Better Auth for user-facing applications, or JWT verification when integrating with an external identity provider.

Examples:

- API key: look up the key from the `Authorization` header and set `context.params.user` to the matching user.
- JWT: use `jose` (`createRemoteJWKSet` and `jwtVerify`) to verify a `Bearer` token against the provider's JWKS URL, checking `issuer` and `audience`, then set `context.params.user` from the token claims.
- Better Auth: MIT-licensed, open source, self-hosted authentication library with email/password and social login, sessions, and plugins for features like two-factor authentication and passkeys. It works on Node.js, Bun, Cloudflare Workers, browsers, and React Native. Mount `auth.handler` under `/api/auth` before the Feathers handler, then verify the session in an `around` hook with `const session = await auth.api.getSession({ headers: new Headers(context.params.headers) })`; throw `NotAuthenticated` when `session` is null and set `context.params.user = session.user` otherwise. On the client, use the Better Auth client; for React Native, configure the Expo integration (`@better-auth/expo`) and send the stored session cookie with Feathers requests. On Cloudflare Workers, Better Auth requires Node.js compatibility, enabled by default for compatibility dates from `2026-08-04`; for earlier dates add the `nodejs_compat` flag to the Wrangler configuration.

## Platforms

### [Node.js](https://feathersjs.com/api/nodejs)

```ts
import { createServer } from 'node:http'
import { createHandler } from 'feathers/http'
import { toNodeHandler } from 'feathers/http/node'

const handler = createHandler(app)
const server = createServer(toNodeHandler(handler))
server.listen(3030)
await app.setup(server)
```

`toNodeHandler(handler)` converts Web Standard `(Request) => Promise<Response>` to Node's `(IncomingMessage, ServerResponse) => void`. It converts requests, buffers JSON/form-urlencoded/multipart, streams other content types, forwards request abort signals, and writes responses. On shutdown close open SSE streams with `server.close()` and `await app.teardown(server)`.

### [Bun](https://feathersjs.com/api/bun)

```ts
const handler = createHandler(app)
Bun.serve({ port: 3030, fetch: handler })
await app.setup()
```

`createHandler` returns a native Web Standard fetch handler. For SSE, register `app.use('sse', new SseService())` from `feathers/http` and configure channels.

### [Cloudflare](https://feathersjs.com/api/cloudflare)

```ts
const handler = createHandler(app)
export default { fetch: handler }
```

- Works in Workers via the Web Standard fetch handler.
- Durable Objects can instantiate an app/service per object and call `createHandler(app)` inside `fetch(request)`.
- Pass Worker `env` via custom middleware `const envMiddleware = (env) => async (context, next) => { context.params.env = env; await next() }` and create the handler with `[errorHandler(), envMiddleware(env), queryParser(), bodyParser()]` inside `fetch(request, env)`.

### [Browser](https://feathersjs.com/api/browser)

Feathers can run fully in the browser for offline-first/local-first service layers.

```ts
const app = feathers()
app.use('messages', {
  messages: [],
  async find() { return this.messages },
  async create(data) { const message = { id: this.messages.length, ...data }; this.messages.push(message); return message }
})
```

- Back services with IndexedDB (e.g. `idb`) for persistence.
- Use `createHandler(app)` in a Service Worker for offline HTTP handling (`event.respondWith(handler(event.request))`).
- Browser services support the same events (`service.on('created', ...)`).

## [HTTP](https://feathersjs.com/api/http)

`feathers/http` provides a Web Standard HTTP handler for Node.js, Bun, and Cloudflare Workers.

- `createHandler(app, middleware?, options?)` returns `(request: Request) => Promise<Response>`. `options.heartbeatInterval` sets how often (ms) to send a comment on event streams to keep them alive; default `8000`, set `0` to disable.
- Default middleware: `[errorHandler(), queryParser(), bodyParser()]`.
- Custom middleware signature: `async (context, next) => { ... await next() }`; `context.request` is the original Web Standard `Request`, `context.params` and `context.data` are available.
- `errorHandler({ onError? })`: catches errors and returns formatted JSON responses with status codes. Feathers errors are serialized via `toJSON()` (`name`, `message`, `code`, `className`, `data`, `errors`); other errors return a generic `500` and are passed to `onError(error, context)` (defaults to `console.error`).
- `queryParser(parser?)`: parses URL query params into `params.query` using a built-in `qs`-compatible parser (bracket notation for nested objects/arrays; all values are strings). Pass a custom `(queryString) => object` parser to override.
- `bodyParser({ maxSize?, keepBody? })`: `application/json` -> `request.json()`; `application/x-www-form-urlencoded` -> plain object (`URLSearchParams` converted; repeated fields become arrays); `multipart/form-data` -> plain object with `File` values (repeated fields become arrays); other content types stream `request.body` directly. `maxSize` defaults to 10 MiB for parsed bodies and throws `PayloadTooLarge` (413); streamed content types are not size-limited. `keepBody` defaults to `false`; set `true` to keep `params.request` body readable too (keeps a second copy in memory, e.g. for webhook signatures). Invalid bodies throw `BadRequest` (400).
- `cors({ origin?, credentials?, headers?, maxAge? })`: middleware to restrict allowed origins (`origin` can be one origin, a list of origins, or `(origin) => boolean`; defaults to every origin), enable credentials (`credentials` defaults to `false` and requires `origin` to be set), allow additional request headers, and cache preflight responses (`maxAge` in seconds). Add it as the first middleware so it also applies to error responses.

Service `params` for HTTP:

- `params.query`: Parsed URL query parameters (values are strings).
- `params.provider = 'rest'`.
- `params.headers`: Plain object of request headers.
- `params.route`: Route placeholders, e.g. `users/:userId/messages` with `/users/123/messages` -> `{ userId: '123' }`. Values are URL decoded.
- `params.request`: Original Web Standard `Request`; its body has already been read unless `bodyParser({ keepBody: true })` is used.

Responses:

- Services may return a Web Standard `Response` directly for full control (e.g. file downloads).
- Returning an async iterator/generator streams `text/event-stream` SSE with `data: <json>` events and periodic heartbeat comments; the HTTP client consumes it as an async iterable. Client disconnect stops the iterator.
- Default statuses: `201` for `create`, `204` when there is no body, `200` otherwise. Set `context.http.status`, `context.http.headers`, or `context.http.location` (redirect via `303` `Location`) in hooks to customize responses.
- `HEAD` requests map to `find`/`get` and return the same headers/status without a body.
- HTTP errors are serialized as JSON; non-Feathers errors are hidden behind `GeneralError` `500` by default.

CORS: the default handler sets `Access-Control-Allow-Origin` to the request `Origin` (or `*`) and `Vary: Origin`. Preflight `OPTIONS` requests return `204` with `Access-Control-Allow-Methods` containing the target service's allowed methods plus `OPTIONS`, and `Access-Control-Allow-Headers: accept, accept-language, content-language, content-type, range, authorization, x-service-method`. Credentials are not allowed by default; use the `cors()` middleware to configure allowed origins and credentials.

Custom methods: send `POST /service-path` with `X-Service-Method: myCustomMethod` and a JSON body; calls `service.myCustomMethod(data, params)`. The custom method must be listed in the service's `customMethods` property or `options.methods`; standard service methods cannot be called through `X-Service-Method`. Use `{}` when a custom method call has no data.

## [Real-Time](https://feathersjs.com/api/real-time)

SSE provides real-time event streaming from server to clients over standard HTTP.

- Register the SSE service on a path: `app.use('sse', new SseService())` from `feathers/http`. Options: `new SseService({ maxBufferedEvents })` (default `1000`); if a client does not read fast enough and the buffer fills, its stream is closed so it can reconnect.
- Set up `app.on('connection', connection => { ... })` and configure [channels](https://feathersjs.com/api/channels) and publishers.
- On client `find`, the service registers a connection (emitting `connection`), opens a persistent SSE stream, sends a `connected` event, streams published channel events, and cleans up when the connection closes.
- Event messages include `{ event, data, path }`.
- Works with Node.js `toNodeHandler(handler)` and Bun `Bun.serve`.
- `app.teardown()` closes all open SSE streams. A Node HTTP server waits for open streams, so shut down with `server.close()` and `await app.teardown(server)` (e.g. on `SIGTERM`).
- On the client, configure `fetchClient(fetch, { baseUrl, sse: 'sse' })` to connect during `app.setup()` (see [Client Real-Time](https://feathersjs.com/api/client/sse)).

## Client

### [Feathers Client](https://feathersjs.com/api/client)

Same Feathers app API as server; client services relay calls over HTTP and listen for real-time events over SSE. `fetchClient` from `feathers/client` connects to a server and automatically creates client service proxies.

```ts
import { feathers } from 'feathers'
import { fetchClient } from 'feathers/client'

const app = feathers()
app.configure(fetchClient(fetch, {
  baseUrl: 'http://api.my-feathers-server.com',
  sse: 'sse'
}))
await app.setup()

app.service('messages').on('created', (message) => console.log(message))
await app.service('messages').create({ text: 'Hello' })
```

`fetchClient(fetch, options)` options: `baseUrl`, `sse`, `stringify` (custom query stringifier), and `Service` (service client class). `FetchClient`, `ProxiedFetchClient`, `fetchClient`, and `sseClient` are exported from `feathers/client`.

Works in Node.js, Bun, React Native, and browsers with modern module loaders (Webpack, Parcel, Vite, etc.).

Client types: `ClientServices<ST, X>` and `PublicServiceMethods<S, X>` from `feathers/client` infer typed client service methods from server service types. `ST` is an exported map of service paths to server service types (like `Services` / `ServiceTypes`); `X` is the client params type and defaults to `FetchClientParams` from `feathers/client`.

- `ClientServices` includes the standard public methods (`find`, `get`, `create`, `update`, `patch`, `remove`) and any custom methods listed in each service's `customMethods` property (with `as const`). Argument, `query`, and return types are preserved; trailing `params` arguments remain optional, and non-Promise properties and unlisted methods are omitted.
- Custom methods listed in `customMethods` are included using their `(data, params)` signature, so data, query, and return types are inferred on the client.
- `X` adds client-specific params such as `headers`, `connection`, and `heartbeatTimeout`; the server method's query type is preserved.
- `PublicServiceMethods<ServerService, X>` is the lower-level type for a single service and includes all Promise-returning methods (including custom methods). `X` also defaults to `FetchClientParams`.
- Usage: `import type { Services } from '../server/src/app.js'` then `type ClientServiceTypes = ClientServices<Services>` and `const app = feathers<ClientServiceTypes>()`.

### [HTTP Client](https://feathersjs.com/api/client/http)

`fetchClient` uses the Fetch API.

- Request headers: pass `{ headers: { ... } }` as `params` in a service call.
- `FormData`: auto-detected, sent multipart without JSON serialization; server receives plain object with `File` values; repeated field names become arrays. HTTP transport only; `Request.formData()` buffers into memory. For large files, upload directly to storage with presigned URLs.
- Streaming uploads: pass a `ReadableStream` as data (e.g. `file.stream()`); server receives `ReadableStream` directly. Set `Content-Type` via `params.headers` (defaults to `application/octet-stream`); keep headers under ~8KB; HTTP transport only.
- Streaming responses: async generators/iterators from server are detected and returned as an async iterable; consume with `for await (const chunk of response)`. Useful for LLM tokens, progress updates, live feeds. The client buffers and correctly parses SSE events split across network chunks. For streams that send server heartbeats, pass `params.heartbeatTimeout` (ms) to fail with `Timeout` if nothing arrives for that long; streams without heartbeats never time out.
- Route placeholders: call service path with placeholders and pass `params.route` values, e.g. `app.service('users/:userId/messages').find({ route: { userId: 2 } })`.
- Responses with status `204` return `null`. Non-2xx responses reject with a matching Feathers error (or `Error`) including `error.response`; connection failures can reject with `Unavailable`.
- Custom methods: the default `ProxiedFetchClient` exposes service custom methods as callable functions and sends them via `POST` with `X-Service-Method` (the method must still be allowed by the server's `customMethods` property or `options.methods`).

Direct HTTP API (without Feathers client):

| Service method | HTTP | Path |
| --- | --- | --- |
| `find()` | GET | `/messages` |
| `get(id)` | GET | `/messages/:id` |
| `create(data)` | POST | `/messages` |
| `update(id, data)` | PUT | `/messages/:id` |
| `patch(id, data)` | PATCH | `/messages/:id` |
| `remove(id)` | DELETE | `/messages/:id` |

- All URL query params become `params.query` strings. Services and hooks interpret them; Feathers v6 does not filter, paginate, or project automatically. Common conventions are `field[$operand]=value` (e.g. `status[$ne]=active`) and `$limit`, `$skip`, `$sort`, `$select`.
- `PUT/PATCH/DELETE /messages?...` with no ID calls the method with `id = null` and `params.query` for bulk operations; the service must implement the multi-record behavior.
- Auth: `Authorization: Bearer <token>` (validated by your authentication hook).
- Create accepts a JSON object or array.
- Custom methods: `POST /messages` with `X-Service-Method: myCustomMethod` and JSON body; the method must be listed in the service's `customMethods` property or `options.methods` and standard methods cannot be called this way.
- Set `Accept: application/json` and `Content-Type: application/json` for JSON requests.

### [Real-Time](https://feathersjs.com/api/client/sse)

Client-side SSE setup over standard HTTP with no extra dependencies. For the server-side setup, see [Real-Time](https://feathersjs.com/api/real-time).

```ts
app.configure(fetchClient(fetch, {
  baseUrl: 'http://localhost:3030',
  sse: 'sse' // or options object
}))
await app.setup()
```

Options for `sse` object: `path` (required SSE service path), `reconnectionDelay` (default `1000` ms), `reconnectionDelayMax` (default `5000` ms), `heartbeatTimeout` (default `30000` ms; reconnect if the server sent heartbeats and then nothing for this long; `0` disables; must be longer than the server `heartbeatInterval` of 8000 ms), `params` (default `{}` params/query for connection, including auth headers).

SSE service events:

- `connected`: receives `AbortController`; call `controller.abort()` to disconnect.
- `disconnected`: receives `Error`.
- `reconnecting`: receives `{ delay, attempt, timeout }`.
- `error`: receives errors thrown while dispatching a received event.

Reconnection uses exponential backoff from `reconnectionDelay` up to `reconnectionDelayMax`, doubling each attempt with random jitter, and also reconnects if the server ends the stream. `app.teardown()` closes the connection and cancels any pending reconnection. Published service events are dispatched to the matching client service (`app.service('messages').on('created', ...)`).

## [Help](https://feathersjs.com/help)

- Website: https://feathersjs.com
- Guides: https://feathersjs.com/guides
- API docs: https://feathersjs.com/api/
- GitHub issues: https://github.com/issues?q=is%3Aopen+is%3Aissue+user%3Afeathersjs
- GitHub discussions: https://github.com/feathersjs/feathers/discussions
- Discord: https://discord.gg/qa8kez8QBx

## License

Copyright (c) 2027 [Feathers contributors](https://github.com/feathersjs/feathers/graphs/contributors)

Licensed under the [MIT license](LICENSE).
