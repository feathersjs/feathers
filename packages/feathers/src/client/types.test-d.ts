import { describe, it, expectTypeOf } from 'vitest'
import { feathers, type Id, type Paginated, type Params } from '../index.js'
import { fetchClient, type FetchClientParams } from './index.js'
import type { ClientServices, PublicServiceMethods } from './types.js'

interface Message {
  id: number
  text: string
}

interface MessageData {
  text: string
}

interface MessageQuery {
  text?: string
}

class MessageService {
  async find(params: Params<MessageQuery>): Promise<Paginated<Message>> {
    return { total: params.query?.text?.length || 0, limit: 10, skip: 0, data: [] }
  }

  async get(id: Id, params: Params): Promise<Message> {
    return { id: Number(id), text: params.provider || 'message' }
  }

  async create(data: MessageData, _params: Params): Promise<Message> {
    return { id: 1, text: data.text }
  }

  async update(id: Id, data: MessageData, _params: Params): Promise<Message> {
    return { id: Number(id), text: data.text }
  }

  async patch(id: Id, data: Partial<MessageData>, _params: Params): Promise<Message> {
    return { id: Number(id), text: data.text || 'message' }
  }

  async remove(id: Id, params: Params): Promise<Message> {
    return { id: Number(id), text: params.provider || 'message' }
  }

  async customMethod(data: { value: string }, _params: Params): Promise<{ value: string }> {
    return data
  }

  syncMethod() {
    return 'not a promise'
  }

  property = 'not a method'
}

class OtherService {
  async find(params: Params<{ active?: boolean }>): Promise<string[]> {
    return [params.provider || 'other']
  }
}

type Services = {
  messages: MessageService
  other: OtherService
}

type ClientServiceTypes = ClientServices<Services, FetchClientParams>
type MessageClientService = ClientServiceTypes['messages']

describe('ClientServices', () => {
  it('only includes the standard public service methods', () => {
    expectTypeOf<keyof ClientServiceTypes>().toEqualTypeOf<'messages' | 'other'>()
    expectTypeOf<keyof MessageClientService>().toEqualTypeOf<
      'find' | 'get' | 'create' | 'update' | 'patch' | 'remove'
    >()
    expectTypeOf<MessageClientService>().not.toHaveProperty('customMethod')
    expectTypeOf<MessageClientService>().not.toHaveProperty('syncMethod')
    expectTypeOf<MessageClientService>().not.toHaveProperty('property')
  })

  it('infers method arguments and return types from the server service', () => {
    expectTypeOf<MessageClientService['find']>().returns.toEqualTypeOf<Promise<Paginated<Message>>>()
    expectTypeOf<MessageClientService['get']>().returns.toEqualTypeOf<Promise<Message>>()
    expectTypeOf<MessageClientService['create']>().returns.toEqualTypeOf<Promise<Message>>()
    expectTypeOf<MessageClientService['update']>().returns.toEqualTypeOf<Promise<Message>>()
    expectTypeOf<MessageClientService['patch']>().returns.toEqualTypeOf<Promise<Message>>()
    expectTypeOf<MessageClientService['remove']>().returns.toEqualTypeOf<Promise<Message>>()

    expectTypeOf<MessageClientService['create']>().parameter(0).toEqualTypeOf<MessageData>()
    expectTypeOf<MessageClientService['update']>().parameter(0).toEqualTypeOf<Id>()
    expectTypeOf<MessageClientService['update']>().parameter(1).toEqualTypeOf<MessageData>()
    expectTypeOf<MessageClientService['patch']>().parameter(1).toEqualTypeOf<Partial<MessageData>>()
  })

  it('keeps the server query type and supports client params', async () => {
    const app = feathers<ClientServiceTypes>().configure(fetchClient(fetch))
    const messages = app.service('messages')
    const other = app.service('other')

    const found = await messages.find({
      query: { text: 'Hello' },
      headers: { authorization: 'token' },
      heartbeatTimeout: 1000
    })
    const created = await messages.create({ text: 'Hello' })
    const otherFound = await other.find({ query: { active: true } })

    expectTypeOf(found).toEqualTypeOf<Paginated<Message>>()
    expectTypeOf(created).toEqualTypeOf<Message>()
    expectTypeOf(otherFound).toEqualTypeOf<string[]>()

    // @ts-expect-error Invalid query property
    await messages.find({ query: { unknown: true } })
    // @ts-expect-error Query type is retained from the server service
    await other.find({ query: { text: 'Hello' } })
    // @ts-expect-error Invalid create data
    await messages.create({ unknown: true })
    // @ts-expect-error Invalid update id
    await messages.update(true, { text: 'Hello' })
    // @ts-expect-error Custom methods are not part of the client service
    await messages.customMethod({ value: 'test' })
  })
})

describe('PublicServiceMethods', () => {
  it('infers all Promise-returning methods for a single service', () => {
    type Methods = PublicServiceMethods<MessageService, FetchClientParams>

    expectTypeOf<Methods['create']>().returns.toEqualTypeOf<Promise<Message>>()
    expectTypeOf<Methods['customMethod']>().returns.toEqualTypeOf<Promise<{ value: string }>>()
    expectTypeOf<Methods['syncMethod']>().toEqualTypeOf<never>()
    expectTypeOf<Methods['property']>().toEqualTypeOf<never>()
  })
})
