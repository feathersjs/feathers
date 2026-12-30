import assert from 'assert'
import { BadRequest } from '@feathersjs/errors'

import type { FromSchema } from '../src/index.js'
import { Resolver, resolve, schema, virtual } from '../src/index.js'

describe('@feathersjs/schema/resolver', () => {
  const userSchema = {
    $id: 'simple-user',
    type: 'object',
    required: ['firstName', 'lastName'],
    additionalProperties: false,
    properties: {
      firstName: { type: 'string' },
      lastName: { type: 'string' },
      password: { type: 'string' }
    }
  } as const
  const context = {
    isContext: true
  }

  type User = FromSchema<typeof userSchema> & {
    name: string
  }

  it('simple resolver', async () => {
    const userResolver = resolve<User, typeof context>({
      password: async (): Promise<undefined> => undefined,

      name: async (_value, user, ctx, status) => {
        assert.deepStrictEqual(ctx, context)
        assert.deepStrictEqual(status.path, ['name'])
        assert.strictEqual(typeof status.stack[0], 'function')

        return `${user.firstName} ${user.lastName}`
      }
    })

    const u = await userResolver.resolve(
      {
        firstName: 'Dave',
        lastName: 'L.'
      },
      context
    )

    assert.deepStrictEqual(u, {
      firstName: 'Dave',
      lastName: 'L.',
      name: 'Dave L.'
    })

    const withProps = await userResolver.resolve(
      {
        firstName: 'David',
        lastName: 'L'
      },
      context,
      {
        properties: ['name', 'lastName']
      }
    )

    assert.deepStrictEqual(withProps, {
      name: 'David L',
      lastName: 'L'
    })
  })

  it('simple resolver with virtual', async () => {
    const userResolver = resolve<User, typeof context>({
      password: async (): Promise<undefined> => undefined,

      name: virtual(async (user, ctx, status) => {
        assert.deepStrictEqual(ctx, context)
        assert.deepStrictEqual(status.path, ['name'])
        assert.strictEqual(typeof status.stack[0], 'function')

        return `${user.firstName} ${user.lastName}`
      })
    })

    const u = await userResolver.resolve(
      {
        firstName: 'Dave',
        lastName: 'L.'
      },
      context
    )

    assert.deepStrictEqual(u, {
      firstName: 'Dave',
      lastName: 'L.',
      name: 'Dave L.'
    })
  })

  it('simple resolver with synchronous virtual', async () => {
    const userResolver = resolve<User, typeof context>({
      password: (): undefined => undefined,

      name: virtual((user, ctx, status) => {
        assert.deepStrictEqual(ctx, context)
        assert.deepStrictEqual(status.path, ['name'])
        assert.strictEqual(typeof status.stack[0], 'function')

        return `${user.firstName} ${user.lastName}`
      })
    })

    const u = await userResolver.resolve(
      {
        firstName: 'Dave',
        lastName: 'L.'
      },
      context
    )

    assert.deepStrictEqual(u, {
      firstName: 'Dave',
      lastName: 'L.',
      name: 'Dave L.'
    })
  })

  it('simple resolver with schema and validation', async () => {
    const userFeathersSchema = schema(userSchema)
    const userBeforeResolver = resolve<User, typeof context>({
      schema: userFeathersSchema,
      validate: 'before',
      properties: {
        name: async (_name, user) => `${user.firstName} ${user.lastName}`
      }
    })
    const userAfterResolver = resolve<User, typeof context>({
      schema: userFeathersSchema,
      validate: 'after',
      properties: {
        firstName: async (): Promise<undefined> => undefined
      }
    })

    await assert.rejects(() => userBeforeResolver.resolve({}, context), {
      message: 'validation failed'
    })
    await assert.rejects(
      () =>
        userAfterResolver.resolve(
          {
            firstName: 'Test',
            lastName: 'Me'
          },
          context
        ),
      {
        message: 'validation failed'
      }
    )
  })

  it('simple resolver with converter', async () => {
    const userConverterResolver = resolve<User, typeof context>({
      converter: async (data) => ({
        firstName: 'Default',
        lastName: 'Name',
        ...data
      }),
      properties: {
        name: async (_name, user) => `${user.firstName} ${user.lastName}`
      }
    })

    const u = await userConverterResolver.resolve({}, context)

    assert.deepStrictEqual(u, {
      firstName: 'Default',
      lastName: 'Name',
      name: 'Default Name'
    })
  })

  it('synchronous resolver with converter', async () => {
    const userConverterResolver = resolve<User, typeof context>({
      converter: (data) => ({
        firstName: 'Default',
        lastName: 'Name',
        ...data
      }),
      properties: {
        name: (_name, user) => `${user.firstName} ${user.lastName}`
      }
    })

    const u = await userConverterResolver.resolve({}, context)

    assert.deepStrictEqual(u, {
      firstName: 'Default',
      lastName: 'Name',
      name: 'Default Name'
    })
  })

  it('converter and property methods return promises', async () => {
    const data = { firstName: 'Dave', lastName: 'L.' }
    const userResolver = resolve<User, typeof context>({
      name: (_name, user) => `${user.firstName} ${user.lastName}`
    })
    const converted = userResolver.convert(data, context)
    const property = userResolver.resolveProperty('name', data, context)

    assert.ok(converted instanceof Promise)
    assert.ok(property instanceof Promise)
    assert.deepStrictEqual(await converted, data)
    assert.strictEqual(await property, 'Dave L.')
  })

  it('resolves synchronous and asynchronous values', async () => {
    type Data = {
      empty: string
      zero: number
      boolean: boolean
      nullable: null
      omitted?: string
      object: { then: boolean }
    }
    const resolver = resolve<Data, typeof context>({
      empty: () => '',
      zero: () => Promise.resolve(0),
      boolean: async () => false,
      nullable: (): null => null,
      omitted: () => undefined,
      object: () => ({ then: true })
    })

    assert.deepStrictEqual(await resolver.resolve({ omitted: 'secret' }, context), {
      empty: '',
      zero: 0,
      boolean: false,
      nullable: null,
      object: { then: true }
    })
  })

  it('waits for all asynchronous properties', async () => {
    const userResolver = resolve<User, typeof context>({
      firstName: () => new Promise<string>((resolve) => setImmediate(() => resolve('Dave'))),
      lastName: async () => 'L.'
    })
    const u = await userResolver.resolve({}, context)

    assert.deepStrictEqual(u, { firstName: 'Dave', lastName: 'L.' })
  })

  it('uses overridden converter and property resolver methods', async () => {
    class UserResolver extends Resolver<User, typeof context> {
      async convert<D>(data: D, ctx: typeof context) {
        const user = await super.convert(data, ctx)

        return { ...user, firstName: 'David' }
      }

      async resolveProperty<D, K extends keyof User>(name: K, data: D, ctx: typeof context) {
        const value = await super.resolveProperty(name, data, ctx)

        return value.toUpperCase()
      }
    }
    const userResolver = new UserResolver({
      properties: {
        name: (_name, user) => `${user.firstName} ${user.lastName}`
      }
    })
    const u = await userResolver.resolve({ firstName: 'Dave', lastName: 'L.' }, context)

    assert.deepStrictEqual(u, {
      firstName: 'David',
      lastName: 'L.',
      name: 'DAVID L.'
    })
  })

  it('resolves thenable converters and properties', async () => {
    const userResolver = resolve<User, typeof context>({
      converter: () =>
        ({
          then(resolve: (value: Partial<User>) => void) {
            resolve({ firstName: 'Dave', lastName: 'L.' })
          }
        }) as any,
      properties: {
        name: (_name, user) =>
          ({
            then(resolve: (value: string) => void) {
              resolve(`${user.firstName} ${user.lastName}`)
            }
          }) as any
      }
    })

    assert.deepStrictEqual(await userResolver.resolve({}, context), {
      firstName: 'Dave',
      lastName: 'L.',
      name: 'Dave L.'
    })
  })

  it('synchronous resolver with schema and validation', async () => {
    const userFeathersSchema = schema(userSchema)
    const userBeforeResolver = resolve<User, typeof context>({
      schema: userFeathersSchema,
      validate: 'before',
      properties: {
        name: (_name, user) => `${user.firstName} ${user.lastName}`
      }
    })
    const userAfterResolver = resolve<User, typeof context>({
      schema: userFeathersSchema,
      validate: 'after',
      properties: {
        firstName: (): undefined => undefined
      }
    })

    assert.deepStrictEqual(await userBeforeResolver.resolve({ firstName: 'Dave', lastName: 'L.' }, context), {
      firstName: 'Dave',
      lastName: 'L.',
      name: 'Dave L.'
    })
    await assert.rejects(() => userAfterResolver.resolve({ firstName: 'Dave', lastName: 'L.' }, context), {
      message: 'validation failed'
    })
  })

  it('resolving with synchronous and asynchronous errors', async () => {
    const dummyResolver = resolve<{ name: string; age: number }, Record<string, unknown>>({
      name: () => {
        throw new Error('Invalid name')
      },
      age: async () => {
        throw new BadRequest('Invalid age')
      }
    })

    await assert.rejects(() => dummyResolver.resolve({}, {}), {
      name: 'BadRequest',
      message: 'Error resolving data',
      data: {
        name: { message: 'Invalid name' },
        age: {
          name: 'BadRequest',
          message: 'Invalid age',
          code: 400,
          className: 'bad-request'
        }
      }
    })
  })

  it('explains when there is no data to resolve properties on', async () => {
    const userResolver = resolve<User, typeof context>({ name: (value) => value })

    await assert.rejects(userResolver.resolve(null, context), {
      name: 'TypeError',
      message: 'Cannot resolve properties of null. Pass an object to the resolver.'
    })
  })

  it('identifies a missing converter result when selecting properties', async () => {
    const userResolver = resolve<User, typeof context>({}, { converter: () => undefined })

    await assert.rejects(userResolver.resolve({}, context, { properties: ['name'] }), {
      name: 'TypeError',
      message: 'Cannot resolve properties of undefined. Return an object from the resolver converter.'
    })
  })

  it('resolving with errors', async () => {
    const dummyResolver = resolve<{ name: string; age: number }, Record<string, unknown>>({
      properties: {
        name: async (value) => {
          if (value === 'Dave') {
            throw new Error(`No ${value}s allowed`)
          }

          return value
        },
        age: async (value) => {
          if (value && value < 18) {
            throw new BadRequest('Invalid age')
          }

          return value
        }
      }
    })

    assert.rejects(
      () =>
        dummyResolver.resolve(
          {
            name: 'Dave',
            age: 16
          },
          {}
        ),
      {
        name: 'BadRequest',
        message: 'Error resolving data',
        code: 400,
        className: 'bad-request',
        data: {
          name: { message: 'No Daves allowed' },
          age: {
            name: 'BadRequest',
            message: 'Invalid age',
            code: 400,
            className: 'bad-request'
          }
        }
      }
    )
  })

  it('empty resolver returns original data', async () => {
    const resolver = resolve({
      properties: {}
    })
    const data = { message: 'Hello' }
    const resolved = await resolver.resolve(data, {})

    assert.strictEqual(data, resolved)
  })

  it('empty resolver still allows to select properties', async () => {
    const data = { message: 'Hello', name: 'David' }
    const resolver = resolve<typeof data, any>({
      properties: {}
    })
    const resolved = await resolver.resolve(data, {}, { properties: ['message'] })

    assert.deepStrictEqual(resolved, { message: 'Hello' })
  })
})
