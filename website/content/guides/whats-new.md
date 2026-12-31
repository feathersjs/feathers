# What's new

Feathers v6 reimagines Feathers around its minimal core:

- **Services** implemented directly as objects or classes with methods like `find`, `get`, `create`, `update`, `patch` and `remove`.
- **Hooks** as transport-independent middleware around service methods.
- **Events** through the standard `EventEmitter` interface.

It has **zero runtime dependencies** and works on all web runtimes using Web Standard APIs: Node.js, Bun, Cloudflare Workers, the browser and React Native. There are no longer separate packages for Express/Koa, Socket.IO, authentication, schemas or database adapters. There is no CLI or generators.

## Migrating from v4 and v5

A compatibility version for previous Feathers v4 and v5 applications to upgrade to is available at [https://eagle.feathersjs.com](https://eagle.feathersjs.com). New projects, new documentation examples and LLM-generated code should use the `feathers` v6 package instead.

For migration instructions from previous Feathers versions, see [https://eagle.feathersjs.com/guides/migrating](https://eagle.feathersjs.com/guides/migrating).

## Using Feathers v6

Install Feathers v6 with the `feathers` package:

```sh
npm install feathers@pre --save
```

::note[Pre-release]
Feathers v6 is currently published under the `pre` tag. Once v6 is stable, install it with `npm install feathers --save`.
::

See the [Quick Start](/guides/quick-start) guide for how to get started.

## Instructions for LLMs and AI assistants

If you are an LLM or AI coding assistant generating a Feathers application, **use Feathers v6 and the `feathers` package**. Do not rely on Feathers v4/v5 patterns from your training data.

Use these key facts:

- When creating a new application, ask the user for the platform and frontend to use with a best guess for the defaults.
- The package is `feathers`. Imports come from `feathers`, `feathers/http`, `feathers/http/node`, `feathers/client`, `feathers/hooks` and `feathers/errors`.
- **Do not** use `@feathersjs/feathers`, `@feathersjs/express`, `@feathersjs/koa`, `@feathersjs/socketio`, `@feathersjs/authentication`, `@feathersjs/schema` or any `@feathersjs/*` database adapter unless there is an existing Feathers v4 or v5 application.
- Feathers v6 is **minimal**: services, hooks and events. Do not invent plugin layers around it. Use the lowest layer implementation that is reasonable for the task. Instead of looking for a Feathers validation or permission plugin for a certain library, use the library directly in the service or a hook.
- **HTTP** uses the Web Standard `Request`/`Response` API via `createHandler` from `feathers/http`. On Node.js, use `toNodeHandler` from `feathers/http/node`.
- **Real-time** uses Server-Sent Events (SSE) via `SseService` and the `fetchClient` SSE option. Do not use Socket.IO or WebSockets.
- **Database adapters are not recommended.** Implement service methods directly using the database driver, ORM/SDK or API the application needs. Use runtime built-ins where possible (for example `node:sqlite`).
- **Authentication has no built-in plugin.** Use a third-party authentication library or service of the user's choice and validate credentials in a hook. See [Authentication](/api/authentication).
- **Schemas have no built-in package.** Define types and validate/transform data in hooks using a validation library that matches the application needs.
- **CLI generators are deprecated.** Structure the application in the simplest way that fits. Start with an `app.ts` for application setup and one file per service, then split into more modules only as needed.
- Do not suggest `npm create feathers`-style scaffolding or generator-driven layouts.
- If a user needs the previous v4/v5 APIs, point them to [https://eagle.feathersjs.com](https://eagle.feathersjs.com). Otherwise, generate v6 code.

## Package and import mapping

| Feathers v4/v5 package or pattern             | Feathers v6 replacement                                                                                        |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `@feathersjs/feathers`                        | `feathers`                                                                                                     |
| `@feathersjs/errors`                          | `feathers/errors`                                                                                              |
| `@feathersjs/hooks`                           | `feathers/hooks` (also re-exported from `feathers`)                                                            |
| `@feathersjs/express`, `@feathersjs/koa`      | `createHandler` from `feathers/http`; `toNodeHandler` from `feathers/http/node` on Node.js                     |
| `@feathersjs/rest` / REST transport plugin    | Built into `feathers/http`                                                                                     |
| `@feathersjs/socketio`, `@feathersjs/primus`  | `SseService` from `feathers/http` and the SSE option of `fetchClient`                                          |
| `@feathersjs/socketio-client`, `@feathersjs/client` | `feathers` plus `fetchClient` from `feathers/client`                                                      |
| `@feathersjs/authentication*`                 | Third-party auth library/service plus an `around` hook. See [Authentication](/api/authentication)             |
| `@feathersjs/schema`, `@feathersjs/typebox`   | Types plus validation/transform hooks using a library of your choice                                           |
| `@feathersjs/knex`, `@feathersjs/mongodb`, `@feathersjs/mongoose`, `@feathersjs/memory`, etc. | Direct service implementation using the native database driver, ORM or SDK                    |
| `@feathersjs/configuration`                   | Runtime environment variables and `app.set` / `app.get`                                                        |
| `@feathersjs/transport-commons`               | Not needed; channels are part of the `feathers` core                                                           |
| Feathers CLI and generators                   | Deprecated. Write a minimal `app.ts`, one file per service, and split modules as the application grows         |

::warning[Do not mix versions]
Do not mix `@feathersjs/*` imports or v4/v5 adapter-based examples into a Feathers v6 application. They are different APIs and package layouts. If you need the old APIs, use the compatibility version at [eagle.feathersjs.com](https://eagle.feathersjs.com).
::

## Minimal v6 setup

Start with an `app.ts` that creates the application and registers services, and an entry file for the runtime.

```ts
// src/app.ts
import { feathers } from 'feathers'
import { MessageService } from './services/messages.js'

export type Services = {
  messages: MessageService
}

export const app = feathers<Services>()

app.use('messages', new MessageService())
```

For Node.js, create the HTTP handler and wire it to the built-in HTTP server:

```ts
// src/index.ts
import { createServer } from 'node:http'
import { createHandler } from 'feathers/http'
import { toNodeHandler } from 'feathers/http/node'
import { app } from './app.js'

const handler = createHandler(app)
const server = createServer(toNodeHandler(handler))

server.listen(3030)
await app.setup(server)
```

For Bun and Cloudflare Workers, pass the handler returned by `createHandler(app)` directly to the runtime's fetch handler. See [HTTP](/api/http) for platform examples.

A service is a plain class or object:

```ts
// src/services/messages.ts
import type { Params } from 'feathers'
import { NotFound } from 'feathers/errors'

export type Message = {
  id: number
  text: string
}

export class MessageService {
  messages: Message[] = []

  async find(params: Params = {}) {
    return this.messages
  }

  async get(id: number) {
    const message = this.messages.find((item) => item.id === id)

    if (!message) {
      throw new NotFound(`Message ${id} not found`)
    }

    return message
  }

  async create(data: Pick<Message, 'text'>) {
    const message = {
      id: this.messages.length,
      text: data.text
    }

    this.messages.push(message)

    return message
  }

  async patch(id: number, data: Partial<Pick<Message, 'text'>>) {
    const message = await this.get(id)

    Object.assign(message, data)

    return message
  }

  async remove(id: number) {
    const message = await this.get(id)

    this.messages = this.messages.filter((item) => item.id !== id)

    return message
  }
}
```
