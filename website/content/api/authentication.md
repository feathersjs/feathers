# Authentication

## Custom Authentication Hook

You can write a custom hook that authenticates requests and adds the user information to the service call `params`.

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
