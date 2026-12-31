---
outline: deep
---

# Migrating from v5 (Dove) to v6-compat

This guide explains the changes necessary to migrate a Feathers v5 (Dove) application to the Feathers v6 compatibility layer (`6.0.0-pre.*`, published as Eagle). The compatibility packages keep the v5 application APIs while running on the new v6 core packages, so most application code will continue to work. The main changes are the runtime requirements, ES module packaging, updated dependencies and TypeScript setup.

## Upgrading dependencies

Update all `@feathersjs/*` packages to the matching `6.0.0-pre.*` version. Prerelease versions are published with the `pre` npm tag:

```bash
npx npm-check-updates --upgrade --filter /@feathersjs/ --target @pre
npm install
```

If your application uses hooks utilities directly, also install `@feathersjs/hooks` at the same version:

```bash
npm install @feathersjs/hooks@pre
```

The generated application templates now also include `@feathersjs/hooks` as a direct dependency.

Additional dependency requirements:

- **If you use `@feathersjs/schema`:** it now requires TypeScript `>=5.9`.
- **If you use `@feathersjs/typebox`:** install `typebox@^1.4.7` and remove `@sinclair/typebox` (see [TypeBox v1](#typebox-v1)).
- **If you use `@feathersjs/mongodb`:** it now requires the MongoDB driver `mongodb@^7.10.0` (previously `^6.19.0 || ^7.9.0`).
- **If you use `@feathersjs/express`:** it now uses Express 5 (see [Express 5](#express-5)).

You do not need to adopt schemas, resolvers or any new v5/v6 features just to upgrade an existing application.

### Node.js

The packages declare Node.js `>= 20`, while the v6 compatibility monorepo targets Node.js `>= 22` and the test matrix runs Node.js 22 and 24. Use Node.js 22 or later. If your application still compiles to CommonJS and loads the ES modules with `require()`, use a Node.js version with `require(esm)` support (Node.js 20.19+ or 22+).

## ES modules only

All `@feathersjs/*` packages are now ES modules only. Every package has `"type": "module"` and points its `main` field to `lib/index.js`. The previous CommonJS builds and the `module.exports = Object.assign(...)` compatibility shims have been removed.

### Application imports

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

### CommonJS usage

Because the packages are ES modules, CommonJS consumers need a Node.js version with `require(esm)` support and must access the module namespace directly. Named exports are available as properties, and default exports require `.default`:

```js
const { feathers } = require('@feathersjs/feathers')
const express = require('@feathersjs/express').default
const configuration = require('@feathersjs/configuration').default
const socketio = require('@feathersjs/socketio').default
const restClient = require('@feathersjs/rest-client').default
```

TypeScript projects that compile to CommonJS with `esModuleInterop: true` (the generated application setup) continue to handle default imports automatically.

### Deep imports and module augmentation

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

### `@feathersjs/client` browser bundles

The browser bundles in `@feathersjs/client` (`dist/feathers.js` and `dist/core.js`) are now ES module bundles instead of UMD bundles. The global `window.feathers` fallback is no longer available. Load the bundle with a module script or import it through a bundler:

```html
<script type="module">
  import feathers, { socketio, authentication } from 'https://unpkg.com/@feathersjs/client@pre/dist/feathers.js'

  const app = feathers()
  app.configure(socketio(socket))
  app.configure(authentication())
</script>
```

If you use a module bundler like Webpack, Vite or Parcel, continue importing the individual client packages or `@feathersjs/client` as an ES module.

## TypeScript

In addition to module augmentations using `@feathersjs/feathers` (see above), use explicit type-only imports for types to match the ESM package output and the generated application templates:

```ts
import type { Application, HookContext, NextFunction, Params } from '@feathersjs/feathers'
import type { Static } from '@feathersjs/typebox'
import { feathers } from '@feathersjs/feathers'
```

Update any imports of internal declaration paths such as `@feathersjs/feathers/lib/declarations` to the package root. The generated TypeScript application still compiles to CommonJS by default; change the module format of your application if you prefer a native ESM build.

## Express 5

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

## TypeBox v1

If your application uses TypeBox schemas, note that `@feathersjs/typebox` now integrates with [TypeBox v1](https://github.com/sinclairzx81/typebox), published under the package name `typebox` instead of `@sinclair/typebox`. `typebox` is a peer dependency of `@feathersjs/typebox`, so install it directly in your application:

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

## Core, channels and routing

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

`@feathersjs/commons` and `@feathersjs/errors` continue to expose their APIs, but now re-export the implementations from the v6 core. Import them from the package root instead of through `/lib` paths.

### Debug logging

The `feathers.setDebug` helper property on the `feathers` app factory is no longer available. Import the named `setDebug` export instead:

```ts
// Before
import { feathers } from '@feathersjs/feathers'
import debug from 'debug'

feathers.setDebug(debug)

// After
import { feathers, setDebug } from '@feathersjs/feathers'
import debug from 'debug'

setDebug(debug)
```

`setDebug`, `createDebug` and `noopDebug` remain available from `@feathersjs/feathers` and `@feathersjs/commons`.

## REST client, fetch and hooks

`node-fetch` has been removed from the Feathers packages and test suites. Use the global `fetch` available in Node.js and modern browsers instead of passing a `node-fetch` import:

```ts
import { feathers } from '@feathersjs/feathers'
import rest from '@feathersjs/rest-client'

const app = feathers()

// Node.js
app.configure(rest().fetch(fetch))

// In browsers, bind window.fetch
app.configure(rest().fetch(window.fetch.bind(window)))
```

The `@feathersjs/hooks` package is now versioned with Feathers as a `6.0.0-pre.*` compatibility package that wraps the v6 hooks implementation. Install it at the same version if your application imports `hooks`, `compose`, `middleware` or other hooks utilities directly.
