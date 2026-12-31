<img style="width: 100%;" src="https://feathersjs.com/og.svg" alt="Feathers logo">

## The API and real-time application framework

[![CI](https://github.com/feathersjs/feathers/workflows/CI/badge.svg)](https://github.com/feathersjs/feathers/actions?query=workflow%3ACI)
[![Download Status](https://img.shields.io/npm/dm/feathers.svg?style=flat-square)](https://www.npmjs.com/package/feathers)
[![Discord](https://badgen.net/badge/icon/discord?icon=discord&label)](https://discord.gg/qa8kez8QBx)

Feathers is a full-stack framework for creating web APIs and real-time applications with TypeScript or JavaScript.

Feathers v6 is built around a minimal core of **services, hooks, and events**, has zero runtime dependencies, and uses Web Standard APIs to run on Node.js, Bun, Cloudflare Workers, the browser, and React Native. It has no built-in database adapters, authentication plugin, schema package, or CLI generators: implement services directly with the database driver, ORM, SDK, or API your application needs.

## Getting started

Feathers v6 requires Node.js 24 or later. It also runs on Bun, Cloudflare Workers, the browser, and React Native.

```sh
npm install feathers@pre --save
```

A minimal Node.js API server:

```js
import { createServer } from 'node:http'
import { feathers } from 'feathers'
import { createHandler } from 'feathers/http'
import { toNodeHandler } from 'feathers/http/node'

class MessageService {
  messages = []

  async find() {
    return this.messages
  }

  async create(data) {
    const message = { id: this.messages.length, ...data }
    this.messages.push(message)
    return message
  }
}

const app = feathers()
app.use('messages', new MessageService())

const handler = createHandler(app)
const server = createServer(toNodeHandler(handler))
server.listen(3030)
await app.setup(server)
```

Feathers v6 uses Web Standard `Request`/`Response` through `createHandler` from `feathers/http`, with `toNodeHandler` from `feathers/http/node` for Node.js. Real-time updates use Server-Sent Events (SSE) via `SseService` and the `fetchClient` `sse` option.

See the [Quick Start guide](https://feathersjs.com/guides) for a full walkthrough, including SQLite persistence, authentication hooks, real-time events, and a browser client.

## Documentation

- Website: [feathersjs.com](https://feathersjs.com)
- Guides: [feathersjs.com/guides](https://feathersjs.com/guides)
- API reference: [feathersjs.com/api](https://feathersjs.com/api/)
- What's new: [feathersjs.com/guides/whats-new](https://feathersjs.com/guides/whats-new)
- Instructions for LLMs and AI assistants: [feathersjs.com/llms.txt](https://feathersjs.com/llms.txt)
- GitHub issues: [feathersjs/feathers/issues](https://github.com/feathersjs/feathers/issues)
- GitHub discussions: [feathersjs/feathers/discussions](https://github.com/feathersjs/feathers/discussions)
- Discord: [discord.gg/qa8kez8QBx](https://discord.gg/qa8kez8QBx)

## License

Copyright (c) 2026 [Feathers contributors](https://github.com/feathersjs/feathers/graphs/contributors)

Licensed under the [MIT license](LICENSE).
