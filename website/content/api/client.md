# Feathers Client

One of the most notable features of Feathers is that it can also be used as the client. In contrast with most other frameworks, it isn't a separate library; instead you get the exact same functionality with a client and on a server. This means you can use [services](./services) and [hooks](./hooks) and configure plugins. By default, a Feathers client automatically creates services that talk to a Feathers server.

In order to connect to a Feathers server, a client creates [Services](./services) that use [HTTP](./client/http) to relay method calls and allow listening to real-time [events](./events) via [Server-Sent Events (SSE)](./client/sse). This means the [Feathers application instance](./application) is usable the exact same way as on the server.

::warning[Important]
You do not have to use Feathers on the client to connect to a Feathers server. See the [HTTP API](./client/http#http-api) section for how to use a direct HTTP connection without Feathers on the client side.
::

## Client connection

To connect to a Feathers server on a web standard runtime (Node, Bun, Browser etc.) install the Feathers library and use the `fetch` client:

```
npm install feathers --save
```

Then initialize like this:

```ts
import { feathers } from 'feathers'
import { fetchClient } from 'feathers/client'

const app = feathers()

app.configure(
  fetchClient(fetch, {
    baseUrl: 'http://api.my-feathers-server.com',
    sse: 'sse'
  })
)

await app.setup()

const messageService = app.service('messages')

messageService.on('created', (message: Message) => console.log('Created a message', message))

// Use the messages service from the server
messageService.create({
  text: 'Message from client'
})
```

## Client types

Feathers also exports the `ClientServices` and `PublicServiceMethods` utility types from `feathers/client`. They can be used to infer the types of client side service methods from the service types defined on the server. This includes the type of method arguments (`id`, `data` and `params`) as well as the return type.

`ClientServices<ST, X>` takes two type parameters:

- `ST`: A map of service paths to server service types, like the exported `Services` type used on the server application
- `X`: The client side `params` type. Defaults to `FetchClientParams` from `feathers/client`, which is used by the HTTP client

```ts
import { feathers } from 'feathers'
import { fetchClient, type ClientServices } from 'feathers/client'
import type { Services } from '../server/src/app.js'

type ClientServiceTypes = ClientServices<Services>

const app = feathers<ClientServiceTypes>()

app.configure(
  fetchClient(fetch, {
    baseUrl: 'http://api.my-feathers-server.com',
    sse: 'sse'
  })
)

const messageService = app.service('messages')

// `created` is inferred as `Message`
const created = await messageService.create({
  text: 'Message from client'
})

// The query type is inferred from the server service params and
// the result is inferred as `Paginated<Message>`
const messages = await messageService.find({
  query: { text: 'Message' }
})

// Type error: `wrong` does not exist on `MessageData`
await messageService.create({ wrong: true })

// Type error: `unknown` is not a valid query property
await messageService.find({
  query: { unknown: true }
})
```

The inference works based on the method signatures of the server service type:

- The standard public service methods (`find`, `get`, `create`, `update`, `patch` and `remove`) are included, plus any custom methods listed in the service's `customMethods` property. Other methods and non-Promise properties are omitted.
- Custom methods use the `(data, params)` signature. Their data, query, and return types are inferred from the server method.
- The `query` type for `params` is retained from the server method's `Params<Query>` type. All other client parameters come from `X`, so client specific options like `headers` or `heartbeatTimeout` are available as well.
- Trailing `params` arguments remain optional.
- Return types are inferred from the server service methods (for example `Promise<Paginated<Message>>`).

To include custom methods in client-side inference, declare them in the server service's `customMethods` property with `as const` (see [Custom Methods](./services#custom-methods)):

```ts
import type { Params } from 'feathers'

class MessageService {
  readonly customMethods = ['markRead'] as const

  async markRead(data: { id: number }, params: Params): Promise<Message> {
    // ...
  }
}
```

On the client, `app.service('messages').markRead({ id: 1 })` is then inferred as returning `Promise<Message>`.

`PublicServiceMethods<S, X>` is the lower level type used to infer all Promise-returning methods for a single service type, including custom methods. `X` also defaults to `FetchClientParams`:

```ts
import type { PublicServiceMethods } from 'feathers/client'
import type { MessageService } from '../server/src/services/messages'

type MessageClientService = PublicServiceMethods<MessageService>
```

## React Native

React Native usage is the same as for the [Node client](#node). Install the required packages into your [React Native](https://facebook.github.io/react-native/) project.

```bash
npm install feathers
```

Then in the main application file:

```ts
import { feathers } from 'feathers'
import { fetchClient } from 'feathers/client'

const app = feathers()

app.configure(
  fetchClient(fetch, {
    baseUrl: 'http://api.my-feathers-server.com',
    sse: 'sse'
  })
)

await app.setup()

const messageService = app.service('messages')

messageService.on('created', (message: Message) => console.log('Created a message', message))

// Use the messages service from the server
messageService.create({
  text: 'Message from client'
})
```
