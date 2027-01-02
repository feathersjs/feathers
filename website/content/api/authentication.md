# Authentication

## Custom Authentication Hook

You can write a custom hook that authenticates requests and adds the user information to the service call `params`. Use API key authentication for APIs and server-to-server clients, or Better Auth for user-facing applications. JWT verification is useful when integrating with an external identity provider.

### API Key

The following example checks for an API key in the `Authorization` header:

```ts
import type { HookContext, NextFunction } from 'feathers'
import { NotAuthenticated } from 'feathers/errors'

const API_KEYS: Record<string, { email: string }> = {
  'my-secret-api-key': { email: 'admin@example.com' }
}

export async function authenticateApiKey(context: HookContext, next: NextFunction) {
  const apiKey = context.params.headers?.authorization

  if (!apiKey || !API_KEYS[apiKey]) {
    throw new NotAuthenticated('Invalid API key')
  }

  context.params.user = API_KEYS[apiKey]

  await next()
}

app.service('messages').hooks({
  around: {
    all: [authenticateApiKey]
  }
})
```

### JWT

The following example uses [jose](https://github.com/panva/jose) to verify a JWT from the `Authorization` header against a JSON Web Key Set (JWKS):

```sh
npm install jose
```

```ts
import type { HookContext, NextFunction } from 'feathers'
import { NotAuthenticated } from 'feathers/errors'
import { createRemoteJWKSet, jwtVerify } from 'jose'

const JWKS = createRemoteJWKSet(new URL('https://your-auth-provider/.well-known/jwks.json'))

export async function authenticate(context: HookContext, next: NextFunction) {
  const authorization = context.params.headers?.authorization

  if (!authorization?.startsWith('Bearer ')) {
    throw new NotAuthenticated('Not authenticated')
  }

  const token = authorization.slice('Bearer '.length)

  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: 'https://your-auth-provider/',
      audience: 'https://your-api.example.com'
    })

    if (!payload.sub) {
      throw new NotAuthenticated('Invalid token')
    }

    context.params.user = {
      id: payload.sub,
      email: payload.email
    }
  } catch {
    throw new NotAuthenticated('Invalid or expired token')
  }

  await next()
}

app.service('messages').hooks({
  around: {
    all: [authenticate]
  }
})
```

Replace the JWKS URL, `issuer`, and `audience` with the values for your authentication provider.

### Better Auth

[Better Auth](https://www.better-auth.com/) is an open source, self-hosted authentication library that works on Node.js, Bun, Cloudflare Workers, browsers and React Native. It provides email/password and social login, sessions, and plugins for features like two-factor authentication and passkeys.

```sh
npm install better-auth
```

Create an auth instance with your database and authentication methods configured (see the [installation guide](https://www.better-auth.com/docs/installation)):

```ts
import { betterAuth } from 'better-auth'

export const auth = betterAuth({
  // Database and authentication methods
})
```

Better Auth provides a Web Standard request handler. Mount it under its own path before the Feathers handler:

```ts
import { feathers } from 'feathers'
import { createHandler } from 'feathers/http'
import { auth } from './auth'

const app = feathers()

// ... register services

const feathersHandler = createHandler(app)

export async function handler(request: Request) {
  const url = new URL(request.url)

  if (url.pathname.startsWith('/api/auth')) {
    return auth.handler(request)
  }

  return feathersHandler(request)
}
```

Then verify the session in a hook and add the user to `params`:

```ts
import type { HookContext, NextFunction } from 'feathers'
import { NotAuthenticated } from 'feathers/errors'
import { auth } from './auth'

export async function authenticate(context: HookContext, next: NextFunction) {
  const headers = new Headers(context.params.headers)
  const session = await auth.api.getSession({ headers })

  if (!session) {
    throw new NotAuthenticated('Not authenticated')
  }

  context.params.user = session.user

  await next()
}

app.service('messages').hooks({
  around: {
    all: [authenticate]
  }
})
```

On the client, use the [Better Auth client](https://www.better-auth.com/docs/concepts/client). For React Native, configure the [Expo integration](https://www.better-auth.com/docs/integrations/expo) and send the stored session cookie with Feathers requests.

::note
On Cloudflare Workers, Better Auth requires Node.js compatibility. It is enabled by default for compatibility dates from `2026-08-04`; for earlier dates add the `nodejs_compat` flag to your Wrangler configuration.
::
