import { describe, it, expectTypeOf } from 'vitest'
import { feathers, type Id, type Paginated, type Params } from '../index.js'
import { fetchClient } from './index.js'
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

  async oneArgMethod(data: { value: string }): Promise<string> {
    return data.value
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

class CustomService {
  readonly customMethods = ['customMethod', 'oneArgMethod', 'missingMethod', 'syncMethod'] as const

  async find(_params: Params): Promise<Message[]> {
    return []
  }

  async get(id: Id, params: Params): Promise<Message> {
    return { id: Number(id), text: params.provider || 'custom' }
  }

  async customMethod(
    data: MessageData,
    params: Params<MessageQuery>
  ): Promise<{ data: MessageData; query?: MessageQuery }> {
    return { data, query: params.query }
  }

  async oneArgMethod(data: { count: number }): Promise<number> {
    return data.count
  }

  async notExposed(data: MessageData, _params: Params): Promise<Message> {
    return { id: 1, text: data.text }
  }

  syncMethod(data: MessageData) {
    return data
  }
}

type Services = {
  messages: MessageService
  other: OtherService
  custom: CustomService
}

type ClientServiceTypes = ClientServices<Services>
type MessageClientService = ClientServiceTypes['messages']
type CustomClientService = ClientServiceTypes['custom']

describe('ClientServices', () => {
  it('only includes the standard public service methods by default', () => {
    expectTypeOf<keyof ClientServiceTypes>().toEqualTypeOf<'messages' | 'other' | 'custom'>()
    expectTypeOf<keyof MessageClientService>().toEqualTypeOf<
      'find' | 'get' | 'create' | 'update' | 'patch' | 'remove'
    >()
    expectTypeOf<MessageClientService>().not.toHaveProperty('customMethod')
    expectTypeOf<MessageClientService>().not.toHaveProperty('oneArgMethod')
    expectTypeOf<MessageClientService>().not.toHaveProperty('syncMethod')
    expectTypeOf<MessageClientService>().not.toHaveProperty('property')
  })

  it('includes standard methods and custom methods listed in customMethods', () => {
    expectTypeOf<keyof CustomClientService>().toEqualTypeOf<
      'find' | 'get' | 'customMethod' | 'oneArgMethod'
    >()
    expectTypeOf<CustomClientService>().not.toHaveProperty('notExposed')
    expectTypeOf<CustomClientService>().not.toHaveProperty('missingMethod')
    expectTypeOf<CustomClientService>().not.toHaveProperty('syncMethod')
    expectTypeOf<CustomClientService['customMethod']>().returns.toEqualTypeOf<
      Promise<{ data: MessageData; query?: MessageQuery }>
    >()
    expectTypeOf<CustomClientService['customMethod']>().parameter(0).toEqualTypeOf<MessageData>()
    expectTypeOf<CustomClientService['oneArgMethod']>().returns.toEqualTypeOf<Promise<number>>()
    expectTypeOf<CustomClientService['oneArgMethod']>().parameter(0).toEqualTypeOf<{ count: number }>()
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
    const custom = app.service('custom')

    const found = await messages.find({
      query: { text: 'Hello' },
      headers: { authorization: 'token' },
      heartbeatTimeout: 1000
    })
    const created = await messages.create({ text: 'Hello' })
    const otherFound = await other.find({ query: { active: true } })
    const customResult = await custom.customMethod(
      { text: 'Hello' },
      {
        query: { text: 'Hello' },
        headers: { authorization: 'token' }
      }
    )
    const oneArgResult = await custom.oneArgMethod({ count: 1 })

    expectTypeOf(found).toEqualTypeOf<Paginated<Message>>()
    expectTypeOf(created).toEqualTypeOf<Message>()
    expectTypeOf(otherFound).toEqualTypeOf<string[]>()
    expectTypeOf(customResult).toEqualTypeOf<{ data: MessageData; query?: MessageQuery }>()
    expectTypeOf(oneArgResult).toEqualTypeOf<number>()

    // @ts-expect-error Invalid query property
    await messages.find({ query: { unknown: true } })
    // @ts-expect-error Query type is retained from the server service
    await other.find({ query: { text: 'Hello' } })
    // @ts-expect-error Invalid create data
    await messages.create({ unknown: true })
    // @ts-expect-error Invalid update id
    await messages.update(true, { text: 'Hello' })
    // @ts-expect-error Custom methods are not part of the client service by default
    await messages.customMethod({ value: 'test' })
    // @ts-expect-error Invalid custom method query
    await custom.customMethod({ text: 'Hello' }, { query: { unknown: true } })
    // @ts-expect-error Invalid custom method data
    await custom.customMethod({ unknown: true })
    // @ts-expect-error Invalid one argument custom method data
    await custom.oneArgMethod({ count: 'one' })
    // @ts-expect-error Custom methods not listed in customMethods are not part of the client service
    await custom.notExposed({ text: 'Hello' })
  })
})

describe('PublicServiceMethods', () => {
  it('infers all Promise-returning methods for a single service', () => {
    type Methods = PublicServiceMethods<MessageService>

    expectTypeOf<Methods['create']>().returns.toEqualTypeOf<Promise<Message>>()
    expectTypeOf<Methods['customMethod']>().returns.toEqualTypeOf<Promise<{ value: string }>>()
    expectTypeOf<Methods['customMethod']>().parameter(0).toEqualTypeOf<{ value: string }>()
    expectTypeOf<Methods['oneArgMethod']>().returns.toEqualTypeOf<Promise<string>>()
    expectTypeOf<Methods['oneArgMethod']>().parameter(0).toEqualTypeOf<{ value: string }>()
    expectTypeOf<Methods['syncMethod']>().toEqualTypeOf<never>()
    expectTypeOf<Methods['property']>().toEqualTypeOf<never>()
  })
})
