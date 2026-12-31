---
outline: deep
---

# Migrating from v4 to v6

This guide explains the new features and changes necessary to migrate a Feathers v4 (Crow) application to the Feathers v6 compatibility layer (`6.0.0-pre.*`, published as Eagle). It includes all changes introduced in Feathers v5 (Dove) as well as the additional changes required by the v6 compatibility layer. If your application is already on v5, see [Migrating from v5](./migrating.md) for the v6-specific changes. See the [v4 (Crow) migration guide](https://crow.docs.feathersjs.com/guides/migrating.html) for upgrading to the previous version.

## Testing the prerelease

Update all `@feathersjs/*` packages to the matching `6.0.0-pre.*` version. Prerelease versions are published with the `pre` npm tag:

```bash
npx npm-check-updates --upgrade --filter /@feathersjs/ --target @pre
npm install
```

If your application uses hooks utilities directly, also install `@feathersjs/hooks` at the same version:

```bash
npm install @feathersjs/hooks@pre
```

The generated application templates now include `@feathersjs/hooks` as a direct dependency.

Additional dependency requirements:

- **Node.js:** the packages declare Node.js `>= 20`, while the v6 compatibility monorepo targets Node.js `>= 22` (CI runs Node.js 22 and 24). Use Node.js 22 or later. If your application still compiles to CommonJS and loads the ES modules with `require()`, use Node.js 20.19+ or 22+.
- **If you use `@feathersjs/schema`:** it now requires TypeScript `>= 5.9`.
- **If you use `@feathersjs/typebox`:** install `typebox@^1.4.7` and remove `@sinclair/typebox` (see [TypeBox v1](#typebox-v1)).
- **If you use `@feathersjs/mongodb`:** it now requires the MongoDB driver `mongodb@^7.10.0` (previously `^6.19.0 || ^7.9.0`).
- **If you use `@feathersjs/express`:** it now uses Express 5 (see [Express 5](#express-5)).

For reference, the migration steps for the Feathers chat to v5 can be seen [here for Javascript](https://github.com/feathersjs/feathers-chat/compare/dove-pre) and [here for TypeScript](https://github.com/feathersjs/feathers-chat-ts/compare/dove-pre).


## Core SQL and MongoDB

The new [schemas and resolvers](../api/schema/index.md) cover most use cases previously provided by higher level ORMs like Sequelize or Mongoose in a more flexible and Feathers friendly way. This allows for a better database integration into Feathers without the overhead of a full ORM which is why the more low level [MongoDB](../api/databases/mongodb.md) and [Knex](../api/databases/knex.md) (SQL) database adapters have been moved into Feathers core for first-class SQL and MongoDB database support.

These are new capabilities and are optional when upgrading an existing application. You do not need to adopt schemas, resolvers or the core database adapters just to migrate an existing app; existing services and adapters can continue to be used.

## TypeScript

<LanguageBlock global-id="js">

You have selected JavaScript as the language which does not have type information.

</LanguageBlock>

<LanguageBlock global-id="ts">

The new version comes with major improvements in TypeScript support from improved service typings, fully typed hook context and typed configuration. You can see the changes necessary in the Feathers chat [here](https://github.com/feathersjs/feathers-chat-ts/compare/dove-pre).

The v6 compatibility layer uses explicit type imports and exposes declarations from the package root. Use `import type` for type-only imports, update `@types/express` to version 5 if you import Express types directly, and update module augmentations from `@feathersjs/feathers/lib/declarations` to `@feathersjs/feathers` (see [Deep imports and module augmentation](#deep-imports-and-module-augmentation)).

### Application and hook context

To get the typed hook context and application configuration update your `declarations.ts` as follows:

```ts
import type { Application as ExpressFeathers } from '@feathersjs/express'
import type { HookContext as FeathersHookContext } from '@feathersjs/feathers'

export interface Configuration {
  // Put types for app.get and app.set here
  port: number
}
// A mapping of service names to types. Will be extended in service files.
export interface ServiceTypes {}
// The application instance type that will be used everywhere else
export type Application = ExpressFeathers<ServiceTypes, Configuration>
export type HookContext = FeathersHookContext<Application>
```

Now `import { HookContext } from './declarations'` can be used as the context in hooks. The `import '@feathersjs/transport-commons'` side-effect import that was previously needed for channel typings is no longer required because channel types are part of `@feathersjs/feathers`.

### Service types



Service types now only need the actual service class type and should no longer include the `& ServiceAddons<any>`. E.g. for the messages service like this:

```ts
// Add this service to the service type index
declare module '../../declarations' {
  interface ServiceTypes {
    messages: Messages
  }
}
```

### Configuration types

A Feathers application can now also include types for the values of `app.set` and `app.get`. The configuration can also be validated and the type inferred from a [Feathers schema](../api/schema/index.md).

### Typed params and query

Service `Params` no longer include a catchall property type and need to be explicitly declared for services that use extended `params`. It is also possible to pass your own query type to use with `params.query`:

```ts
import type { Params } from '@feathersjs/feathers'

export type MyQuery = {
  name: string
}

export interface MyServiceParams extends Params<MyQuery> {
  user: User
}
```

You can revert to the previous behaviour by overriding the `Params` declaration:

```ts
declare module '@feathersjs/feathers' {
  interface Params {
    [key: string]: any
  }
}
```

</LanguageBlock>

## Deprecations and breaking changes

### Express middleware order

The Express `rest` adapter now needs to be configured in the correct order, usually right after the `json()` middleware and before any services are registered. This is already the case in generated applications but it may have to be adjusted in a custom setup.

### Express 5

`@feathersjs/express` now depends on Express 5 and no longer depends on the Express 4 type packages (`@types/express@4`, `@types/express-serve-static-core@4`). If your application imports Express types directly, update `@types/express` to version 5.

The `query` middleware import has been removed because Express 5 no longer exports `express.query`:

```ts
// Before
import express, { json, urlencoded, query, rest } from '@feathersjs/express'

app.use(query())

// After
import express, { json, urlencoded, rest } from '@feathersjs/express'
```

Feathers application instances configure `app.set('query parser', 'extended')` automatically to preserve the v5 query string parsing behaviour. If you create or configure an Express application yourself and replace the query parser, set it explicitly:

```ts
app.set('query parser', 'extended')
```

Also review custom Express routes and middleware against the [Express 5 migration guide](https://expressjs.com/en/guide/migrating-5.html), including the new path-to-regexp route syntax (wildcards must be named) and removed Express APIs.

### Core named export

The import of `feathers` has changed from

```ts
const feathers = require('@feathersjs/feathers')

import feathers from '@feathersjs/feathers'
```

To

```ts
const { feathers } = require('@feathersjs/feathers')

import { feathers } from '@feathersjs/feathers'
```

The Express exports for TypeScript have changed from

```ts
import express from '@feathersjs/express'

app.use(express.json())
app.use(express.urlencoded())
app.use(express.notFound())
app.use(express.errorHandler())
```

To

```ts
import express, { json, urlencoded, notFound, errorHandler } from '@feathersjs/express'

app.use(json())
app.use(urlencoded())
app.use(notFound())
app.use(errorHandler())
```

### ES modules only

All `@feathersjs/*` packages are now ES modules only. Every package has `"type": "module"` and points its `main` field to `lib/index.js`. The previous CommonJS builds and the `module.exports = Object.assign(...)` compatibility shims have been removed.

In an ES module application, use standard ESM imports:

```ts
import { feathers } from '@feathersjs/feathers'
import express, { rest, json, urlencoded, notFound, errorHandler } from '@feathersjs/express'
import configuration from '@feathersjs/configuration'
import socketio from '@feathersjs/socketio'
import restClient from '@feathersjs/rest-client'
```

The packages with a default export include `@feathersjs/express`, `@feathersjs/configuration`, `@feathersjs/socketio`, `@feathersjs/rest-client`, `@feathersjs/socketio-client`, `@feathersjs/authentication-client` and `@feathersjs/client`. `@feathersjs/configuration` and `@feathersjs/socketio` previously used TypeScript `export =` and now use ESM default exports. `@feathersjs/feathers` has no default export; use the named `feathers` export.

If your application itself is an ES module, make sure it has `"type": "module"` in its `package.json` and that relative imports in TypeScript/JavaScript source include the `.js` extension (for example `import { logger } from './logger.js'`).

CommonJS consumers need a Node.js version with `require(esm)` support and must access the module namespace directly. Named exports are available as properties, and default exports require `.default`:

```js
const { feathers } = require('@feathersjs/feathers')
const express = require('@feathersjs/express').default
const configuration = require('@feathersjs/configuration').default
const socketio = require('@feathersjs/socketio').default
const restClient = require('@feathersjs/rest-client').default
```

TypeScript projects that compile to CommonJS with `esModuleInterop: true` (the generated application setup) continue to handle default imports automatically.

#### Deep imports and module augmentation

The former `/lib` directory imports no longer work as deep imports. Update imports to use the package root and include the `.js` extension if you import a specific file:

```ts
// Before
import { MethodNotAllowed } from '@feathersjs/errors/lib'
import { HookContext } from '@feathersjs/feathers/lib/declarations'

// After
import { MethodNotAllowed } from '@feathersjs/errors'
import type { HookContext } from '@feathersjs/feathers'
```

Module augmentations must now target the package name `@feathersjs/feathers` instead of `@feathersjs/feathers/lib/declarations`:

```ts
// Before
declare module '@feathersjs/feathers/lib/declarations' {
  interface Params {
    user?: User
  }
}

// After
declare module '@feathersjs/feathers' {
  interface Params {
    user?: User
  }
}
```

`@feathersjs/commons` and `@feathersjs/errors` continue to expose their APIs, but now re-export the implementations from the v6 core. Import them from the package root instead of through `/lib` paths.

### Channels and routing

Channels and routing are now built into the Feathers application core and are initialized automatically. The `channels()` and `routing()` configuration helpers have been removed from `@feathersjs/transport-commons`, and the old internal routing/channel files are no longer part of the package.

If your application manually configured them, remove that setup:

```ts
// Before
import { channels, routing } from '@feathersjs/transport-commons'

app.configure(channels())
app.configure(routing())
```

`app.channel()`, `app.publish()` and `service.publish()` continue to work out of the box. If you imported helper classes directly, import them from `@feathersjs/feathers`:

```ts
import { Router, RouteNode, Channel, CombinedChannel, channelUtils } from '@feathersjs/feathers'
```

`@feathersjs/transport-commons` still exports `http`, `socket`, `Channel` and `CombinedChannel`; `RealTimeConnection` and the router classes should be imported from `@feathersjs/feathers`. `channelUtils` exposes the channel constants that were previously available as the low-level `keys` export.

### Custom Filters & Operators

<BlockQuote type="warning" label="pending">

We are exploring the best migration strategy to replace "whitelisting" options with a solution based on [Feathers schema](/api/schema/index). We'll update this guide once the solution is in place.

</BlockQuote>

The `whitelist` option is now split into two options: `operators` and `filters`. To migrate, you need to figure out how you're using each item from your old `whitelist`, then move them to the correct option. You can determine if each one is a filter or an operator based on where it is used in a query.

- `filters` are top-level query properties.
- `operators` are positioned under an attribute.

In the below example, `$customFilter` would be a filter, `$regex` and `$options` would be operators.

```ts
const query = {
  $customFilter: 'value',
  name: {
    $regex: /pattern/,
    $options: 'igm'
  }
}
```

For v5 service adapters, split the `whitelist` options into the `filters` object or the `operators` array.

```ts
// 👎`whitelist` and `allow are unsupported.
const oldServiceOptions = {
  whitelist: ['$customFilter', '$ignoreCase', '$regex', '$options']
}

// 👍 Separate items into `filters` and `operators` for v5 service adapters
const serviceOptions = {
  filters: {
    // Map a custom filter to a converter function
    $ignoreCase: (value: any) => (value === 'true' ? true : false),
    // Enable a custom param without converting
    $customQueryOperator: true
  } as const,
  operators: ['$regex', '$options']
}
```

<LanguageBlock global-id="ts">

If you're using TypeScript, notice the `as const` after the `filters` object in the options, above. That will keep type errors from happening when passing the `serviceOptions` to the service.

</LanguageBlock>

<BlockQuote>

This change only affects service adapters that have been upgraded to v5, like [@feathersjs/mongodb](/api/databases/mongodb), [@feathersjs/knex](/api/databases/knex), and [@feathersjs/memory](/api/databases/memory). This also applies to any community-supported adapters which have been upgraded to v5. If you use a v4 adapter for a service in your v5 app, you do not need to make this change for that service.

</BlockQuote>

### Asynchronous setup

`service.setup`, `app.setup` and `app.listen` return a Promise:

```js
// Before
const server = app.listen(3030)

// Now
app.listen(3030).then((server) => {})
```

Usually you would call `app.listen`. In case you are calling `app.setup` instead (e.g. for internal jobs or seed scripts) it is now also asynchronous:

```js
// Before
app.setup()
// Do something here

// Now
await app.setup()
// Do something here
```

### Socket.io 4 and Grant 5

The Socket.io and Grant (oAuth) dependencies have been updated to their latest versions. For more information on breaking changes see:

- The Socket.io [version 3](https://socket.io/docs/v3/migrating-from-2-x-to-3-0/index.html#How-to-upgrade-an-existing-production-deployment) and [version 4](https://socket.io/docs/v3/migrating-from-3-x-to-4-0/) upgrade guide. Important points to note are a new improved [CORS policy](https://socket.io/docs/v3/migrating-from-2-x-to-3-0/index.html#CORS-handling) and an [explicit v2 client compatibility opt-in](https://socket.io/docs/v3/migrating-from-2-x-to-3-0/index.html#How-to-upgrade-an-existing-production-deployment)
- For oAuth authentication the Grant standard configuration should continue to work as is. If you customized any other settings, see the [Grant v4 to v5 migration guide](https://github.com/simov/grant/blob/master/MIGRATION.md) for the changes necessary.

### Configuration

The automatic environment variable substitution in `@feathersjs/configuration` was causing subtle and hard to debug issues. It has been removed to instead rely on the functionality already provided and battle tested by the underlying [node-config](https://github.com/lorenwest/node-config). To update your configuration:

- Relative paths are no longer relative to the configuration file, but instead to where the application runs. This normally (when running from the application folder) means that paths starting with `../` and `./` have to be replaced with `./` and `./config/`.
- Configuration through environment variables should be included via the `NODE_CONFIG` JSON string or as [Custom Environment Variable support](https://github.com/lorenwest/node-config/wiki/Environment-Variables#custom-environment-variables). To use existing environment variables add the following configuration file in `config/custom-environment-variables.json` like this:

```json
// config/custom-environment-variables.json
{
  "hostname": "HOSTNAME",
  "port": "PORT",
  "someSetting": {
    "apiKey": "MY_CUSTOM_API_KEY"
  }
}
```

### Debugging

The `debug` module has been removed as a direct dependency. This reduces the client bundle size and allows to support other platforms (like Deno). The original `debug` functionality can now be initialized as follows:

```ts
import { setDebug } from '@feathersjs/feathers'
import debug from 'debug'

setDebug(debug)
```

It is also possible to set a custom logger like this:

```ts
import { setDebug } from '@feathersjs/feathers'

const customDebug =
  (name) =>
  (...args) => {
    console.log(name, ...args)
  }

setDebug(customDebug)
```

Setting the debugger will apply to all `@feathersjs` modules. In v5 this was available as `feathers.setDebug`; that property has been removed in the v6 compatibility layer, so use the named `setDebug` export (also available from `@feathersjs/commons`).

### Client

- The `request` library has been deprecated and request support has been removed from the REST client.
- Since all modern browsers now support built-in [fetch](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API), the Angular and jQuery REST clients have been removed as well.
- `node-fetch` has been removed from the Feathers packages. Use the global `fetch` available in Node.js and modern browsers with `restClient.fetch(fetch)` (or `window.fetch.bind(window)` in browsers).
- The `@feathersjs/client` package now only comes with a full (`dist/feathers.js`) and core (`dist/core.js`) browser build. In the v6 compatibility layer these are ES module bundles instead of UMD bundles, so the global `window.feathers` fallback is no longer available. Load them with a module script or import them through a bundler:

```html
<script type="module">
  import feathers, { socketio, authentication } from 'https://unpkg.com/@feathersjs/client@pre/dist/feathers.js'

  const app = feathers()
  app.configure(socketio(socket))
  app.configure(authentication())
</script>
```

Using Feathers [with a module loader](../api/client.md#module-loaders) is recommended for all other use cases.

### TypeBox v1

If your application uses TypeBox schemas through `@feathersjs/typebox`, note that it now integrates with [TypeBox v1](https://github.com/sinclairzx81/typebox), published under the package name `typebox` instead of `@sinclair/typebox`. `typebox` is a peer dependency of `@feathersjs/typebox`, so install it directly in your application:

```bash
npm uninstall @sinclair/typebox
npm install typebox@^1.4.7
```

Update imports: `@feathersjs/typebox` re-exports `Type` and `Static` from TypeBox, but no longer re-exports the entire TypeBox API. Import other TypeBox utilities and types directly from `typebox` and its subpaths:

```ts
import { Type } from '@feathersjs/typebox'
import type { Static } from '@feathersjs/typebox'
import { TypeGuard } from 'typebox'
import { Value } from 'typebox/value'
```

TypeBox v1 removes `Type.Composite`. Use `Type.Evaluate(Type.Intersect([...]))` to create a flattened schema. Generated configuration and query schemas now use this pattern:

```ts
// Configuration schema
export const configurationSchema = Type.Evaluate(
  Type.Intersect([
    defaultAppConfiguration,
    Type.Object({
      host: Type.String(),
      port: Type.Number(),
      public: Type.String()
    })
  ])
)

// Query schema
export const messageQuerySchema = Type.Evaluate(
  Type.Intersect(
    [
      querySyntax(messageQueryProperties, {}),
      Type.Object({}, { additionalProperties: false })
    ],
    { additionalProperties: false }
  )
)
```

Pass an explicit empty extensions object (`{}`) to `querySyntax` and `queryProperty` when no extensions are needed (`queryProperty` now requires the second argument). Query schemas created with `querySyntax` are now single object schemas rather than intersections, and the static types of the query helpers have been updated for TypeBox v1. For array property schemas, `$in` and `$nin` are now validated with `Type.Array(propertySchema)`; review custom query schemas if they relied on the previous array-property special case.

### Removed Primus Transport

Due to low usage `@feathersjs/primus` and `@feathers/primus-client` have been removed from Feathers core.

### Changes to WebSockets

#### Legacy Socket Format

The legacy `servicename::method` socket message format has been deprecated since Feathers 3 and has now been removed. Use a v3 or later [Feathers client](../api/client.md) or the [current Socket.io direct connection API](../api/client/socketio.md).

#### Timeouts

The `timeout` setting for socket services has been removed. It was mainly intended as a fallback for the old message format and interfered with the underlying timeout and retry mechanism provided by the websocket libraries themselves.

### NotFound for `app.service`

By default, when getting a non existing service via `app.service('something')` on the server, it will now throw a `NotFound` error instead of returning `undefined`. The previous behaviour can be restored by setting [app.defaultService](../api/application.md#defaultservice):

```js
app.defaultService = () => {
  return null // undefined
}
```

### Removed `service.mixin()`

Services are no longer Uberproto (an ES5 inheritance utility) objects and instead rely on modern JavaScript classes and extension. This means `app.service(name).mixin(data)` is no longer available which can be replaced with a basic `Object.assign(app.service(name), data)`:

```js
// Before
app.mixins.push((service, path) => {
  service.mixin({
    create(data, params) {
      // do something here
      return this._super(data, params)
    }
  })
})

// Now
app.mixins.push((service, path) => {
  const { create } = service

  Object.assign(service, {
    create(data, params) {
      // do something here, then invoke the old method
      // through normal JavaScript functionality
      return create.call(this, data, params)
    }
  })
})
```

### `finally` hook

The undocumented `finally` hook type is no longer available and should be replaced by the new `around` hooks which offer the same functionality using plain JavaScript:

```js
app.service('myservice').hooks([
  async (context, next) => {
    try {
      await next()
    } finally {
      // Do finally hook stuff here
    }
  }
])
```

### Other internal changes

- The undocumented `service._setup` method introduced in v1 will no longer be called. It was used to circumvent middleware inconsistencies from Express 3 and is no longer necessary.
- The undocumented `app.providers` has been removed since it provided the same functionality as [`app.mixins`](../api/application.md#mixins)
- `app.disable`, `app.disabled`, `app.enable` and `app.enabled` have been removed from basic Feathers applications. It will still be available in an Express-compatible Feathers application. `app.get()` and `app.set()` should be used instead.
- The `req.authentication` property is no longer set on the express requests, use `req.feathers.authentication` instead.
