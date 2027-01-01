import knex, { Knex } from 'knex'
import assert from 'assert'
import { feathers, HookContext, Service } from '@feathersjs/feathers'
import adapterTests from '@feathersjs/adapter-tests'
import { errors } from '@feathersjs/errors'
import { Ajv, getValidator, querySyntax, hooks } from '@feathersjs/schema'

import connection from './connection'
import {
  ERROR,
  KnexAdapter,
  KnexAdapterParams,
  KnexService,
  supportsReturning,
  transaction
} from '../src/index'
import { AdapterQuery } from '@feathersjs/adapter-commons/lib'

const testSuite = adapterTests([
  '.options',
  '.events',
  '._get',
  '._find',
  '._create',
  '._update',
  '._patch',
  '._remove',
  '.get',
  '.get + $select',
  '.get + id + query',
  '.get + NotFound',
  '.get + id + query id',
  '.find',
  '.remove',
  '.remove + $select',
  '.remove + id + query',
  '.remove + multi',
  '.remove + multi no pagination',
  '.remove + id + query id',
  '.update',
  '.update + $select',
  '.update + id + query',
  '.update + NotFound',
  '.update + query + NotFound',
  '.update + id + query id',
  '.patch',
  '.patch + $select',
  '.patch + id + query',
  '.patch multiple',
  '.patch multiple no pagination',
  '.patch multi query same',
  '.patch multi query changed',
  '.patch + NotFound',
  '.patch + query + NotFound',
  '.patch + id + query id',
  '.create',
  '.create ignores query',
  '.create + $select',
  '.create multi',
  'internal .find',
  'internal .get',
  'internal .create',
  'internal .update',
  'internal .patch',
  'internal .remove',
  '.find + equal',
  '.find + equal multiple',
  '.find + $sort',
  '.find + $sort + string',
  '.find + $limit',
  '.find + $limit 0',
  '.find + $skip',
  '.find + $select',
  '.find + $or',
  '.find + $and',
  '.find + $in',
  '.find + $nin',
  '.find + $lt',
  '.find + $lte',
  '.find + $gt',
  '.find + $gte',
  '.find + $ne',
  '.find + $gt + $lt + $sort',
  '.find + $or nested + $sort',
  '.find + $and + $or',
  'params.adapter + paginate',
  'params.adapter + multi',
  '.find + paginate',
  '.find + paginate + query',
  '.find + paginate + $limit + $skip',
  '.find + paginate + $limit 0',
  '.find + paginate + params'
])

const TYPE = process.env.TEST_DB || 'sqlite'
const db = knex(connection(TYPE) as any)

// Create a public database to mimic a "schema"
const schemaName = 'public'

const clean = async () => {
  await db.schema.dropTableIfExists('todos')
  await db.schema.dropTableIfExists(people.fullName)
  await db.schema.createTable(people.fullName, (table) => {
    table.increments('id')
    table.string('name').notNullable()
    table.integer('age')
    table.integer('time')
    table.boolean('created')
    return table
  })
  await db.schema.createTable('todos', (table) => {
    table.increments('id')
    table.string('text')
    table.integer('personId')
    return table
  })
  await db.schema.dropTableIfExists(peopleId.fullName)
  await db.schema.createTable(peopleId.fullName, (table) => {
    table.increments('customid')
    table.string('name')
    table.integer('age')
    table.integer('time')
    table.boolean('created')
    return table
  })
  await db.schema.dropTableIfExists(peopleExtendedOps.fullName)
  await db.schema.createTable(peopleExtendedOps.fullName, (table) => {
    table.increments('id')
    table.string('name')
    table.integer('age')
    table.integer('time')
    table.boolean('created')
    return table
  })
  await db.schema.dropTableIfExists(users.fullName)
  await db.schema.createTable(users.fullName, (table) => {
    table.increments('id')
    table.string('name')
    table.integer('age')
    table.integer('time')
    table.boolean('created')
    return table
  })
}

const personSchema = {
  $id: 'Person',
  type: 'object',
  additionalProperties: false,
  required: ['_id', 'name', 'age'],
  properties: {
    id: { type: 'number' },
    name: { type: 'string' },
    age: { type: ['number', 'null'] },
    time: { type: 'string' },
    create: { type: 'boolean' }
  }
} as const
const personQuery = {
  $id: 'PersonQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    ...querySyntax(personSchema.properties, {
      name: {
        $like: { type: 'string' },
        $ilike: { type: 'string' },
        $notlike: { type: 'string' }
      }
    })
  }
} as const
const validator = new Ajv({
  coerceTypes: true
})
const personQueryValidator = getValidator(personQuery, validator)

type Person = {
  id: number
  name: string
  age: number | null
  time: string
  create: boolean
}

type Todo = {
  id: number
  text: string
  personId: number
  personName: string
}

type ServiceTypes = {
  people: KnexService<Person>
  'people-customid': KnexService<Person>
  users: KnexService<Person>
  todos: KnexService<Todo>
  'people-extended-ops': KnexService<Person>
}

class TodoService extends KnexService<Todo> {
  createQuery(params: KnexAdapterParams<AdapterQuery>) {
    const query = super.createQuery(params)

    query.join('people as person', 'todos.personId', 'person.id').select('person.name as personName')

    return query
  }
}

const people = new KnexService({
  Model: db,
  name: 'people',
  events: ['testing']
})

// Not registered with the app, so no schema hooks run before the adapter
const rawPeople = new KnexService<Person>({
  Model: db,
  name: 'people'
})

const peopleId = new KnexService({
  Model: db,
  id: 'customid',
  name: 'people-customid',
  events: ['testing']
})

const users = new KnexService({
  Model: db,
  name: 'users',
  events: ['testing']
})

const todos = new TodoService({
  Model: db,
  name: 'todos'
})

const peopleExtendedOps = new KnexService({
  Model: db,
  name: 'people-extended-ops',
  events: ['testing'],
  extendedOperators: {
    $neq: '<>', // Not equal (alternative syntax)
    $startsWith: 'like' // Same as $like but with a different name
  }
})

describe('returning clause support', () => {
  const client = (driverName: string, config: any = {}) => ({ driverName, config }) as unknown as Knex.Client

  const createStubAdapter = (config: any) => {
    const calls: string[][] = []
    // Minimal stand-in for a knex instance: callable (like `knex('table')`) with
    // the client information and an `insert` that records the returning argument
    const Model: any = () => Model

    Model.client = { driverName: 'node-firebird-driver-native', config }
    Model.insert = (_data: any, returning: string[]) => {
      calls.push(returning)

      return Promise.resolve(returning.length > 0 ? [{ id: 42 }] : [1])
    }

    const service = new KnexAdapter<any>({ Model, name: 'people', id: 'id' })

    service._get = async (id: any) => ({ id, name: 'Dave' })

    return { service, calls }
  }

  it('uses the default list of clients when the returning option is not set', () => {
    assert.strictEqual(supportsReturning(client('postgresql')), true)
    assert.strictEqual(supportsReturning(client('oracledb')), true)
    assert.strictEqual(supportsReturning(client('sqlite3')), true)
    assert.strictEqual(supportsReturning(client('node-firebird-driver-native')), false)
  })

  it('can be enabled for a client that is not in the default list', () => {
    assert.strictEqual(supportsReturning(client('node-firebird-driver-native', { returning: true })), true)
  })

  it('falls back to the default list when the returning option is falsy', () => {
    assert.strictEqual(supportsReturning(client('node-firebird-driver-native', { returning: false })), false)
    assert.strictEqual(supportsReturning(client('postgresql', { returning: false })), true)
  })

  it('passes the id to insert when the returning option is enabled', async () => {
    const { service, calls } = createStubAdapter({ returning: true })
    const created = await service._create({ name: 'Dave' })

    assert.deepStrictEqual(calls, [['id']])
    assert.strictEqual(created.id, 42)
  })

  it('does not pass the id to insert when it is not supported or enabled', async () => {
    const { service, calls } = createStubAdapter({})
    const created = await service._create({ name: 'Dave' })

    assert.deepStrictEqual(calls, [[]])
    assert.strictEqual(created.id, 1)
  })
})

describe('Feathers Knex Service', () => {
  const app = feathers<ServiceTypes>()
    .hooks({
      before: [transaction.start()],
      after: [transaction.end()],
      error: [transaction.rollback()]
    })
    .use('people', people)
    .use('people-customid', peopleId)
    .use('users', users)
    .use('todos', todos)
    .use('people-extended-ops', peopleExtendedOps)
  const peopleService = app.service('people')

  peopleService.hooks({
    before: {
      find: [hooks.validateQuery(personQueryValidator)]
    }
  })
  before(() => {
    if (TYPE === 'sqlite') {
      // Attach the public database to mimic a "schema"
      db.schema.raw(`attach database '${schemaName}.sqlite' as ${schemaName}`)
    }
  })
  before(clean)
  after(clean)

  describe('$like method', () => {
    let charlie: Person

    beforeEach(async () => {
      charlie = await peopleService.create({
        name: 'Charlie Brown',
        age: 10
      })
    })

    afterEach(() => peopleService.remove(charlie.id))

    it('$like in query', async () => {
      const data = await peopleService.find({
        paginate: false,
        query: { name: { $like: '%lie%' } }
      })

      assert.strictEqual(data[0].name, 'Charlie Brown')
    })
  })

  describe('$notlike method', () => {
    let hasMatch: Person
    let hasNoMatch: Person

    beforeEach(async () => {
      hasMatch = await peopleService.create({
        name: 'XYZabcZYX'
      })
      hasNoMatch = await peopleService.create({
        name: 'XYZZYX'
      })
    })

    afterEach(() => {
      peopleService.remove(hasMatch.id)
      peopleService.remove(hasNoMatch.id)
    })

    it('$notlike in query', async () => {
      const data = await peopleService.find({
        paginate: false,
        query: { name: { $notlike: '%abc%' } }
      })

      assert.strictEqual(data.length, 1)
      assert.strictEqual(data[0].name, 'XYZZYX')
    })
  })

  describe('adapter specifics', () => {
    let daves: Person[]

    beforeEach(async () => {
      daves = await Promise.all([
        peopleService.create({
          name: 'Ageless',
          age: null
        }),
        peopleService.create({
          name: 'Dave',
          age: 32
        }),
        peopleService.create({
          name: 'Dada',
          age: 1
        })
      ])
    })

    afterEach(async () => {
      try {
        await peopleService.remove(daves[0].id)
        await peopleService.remove(daves[1].id)
        await peopleService.remove(daves[2].id)
      } catch (error: unknown) {}
    })

    it('$or works properly (#120)', async () => {
      const data = await peopleService.find({
        paginate: false,
        query: {
          name: 'Dave',
          $or: [
            {
              age: 1
            },
            {
              age: 32
            }
          ]
        }
      })

      assert.strictEqual(data.length, 1)
      assert.strictEqual(data[0].name, 'Dave')
      assert.strictEqual(data[0].age, 32)
    })

    it('$and works properly', async () => {
      const data = await peopleService.find({
        paginate: false,
        query: {
          $and: [
            {
              $or: [{ name: 'Dave' }, { name: 'Dada' }]
            },
            {
              age: { $lt: 23 }
            }
          ]
        }
      })

      assert.strictEqual(data.length, 1)
      assert.strictEqual(data[0].name, 'Dada')
      assert.strictEqual(data[0].age, 1)
    })

    it('where conditions support NULL values properly', async () => {
      const data = await peopleService.find({
        paginate: false,
        query: {
          age: null
        }
      })

      assert.strictEqual(data.length, 1)
      assert.strictEqual(data[0].name, 'Ageless')
      assert.strictEqual(data[0].age, null)
    })

    it('where conditions support NOT NULL case properly', async () => {
      const data = await peopleService.find({
        paginate: false,
        query: {
          age: { $ne: null }
        }
      })

      assert.strictEqual(data.length, 2)
      assert.notStrictEqual(data[0].name, 'Ageless')
      assert.notStrictEqual(data[0].age, null)
      assert.notStrictEqual(data[1].name, 'Ageless')
      assert.notStrictEqual(data[1].age, null)
    })

    it('where conditions support NULL values within AND conditions', async () => {
      const data = await peopleService.find({
        paginate: false,
        query: {
          age: null,
          name: 'Ageless'
        }
      })

      assert.strictEqual(data.length, 1)
      assert.strictEqual(data[0].name, 'Ageless')
      assert.strictEqual(data[0].age, null)
    })

    it('where conditions support NULL values within OR conditions', async () => {
      const data = await peopleService.find({
        paginate: false,
        query: {
          $or: [
            {
              age: null
            },
            {
              name: 'Dada'
            }
          ]
        }
      })

      assert.strictEqual(data.length, 2)
      assert.notStrictEqual(data[0].name, 'Dave')
      assert.notStrictEqual(data[0].age, 32)
      assert.notStrictEqual(data[1].name, 'Dave')
      assert.notStrictEqual(data[1].age, 32)
    })

    it('attaches the SQL error', async () => {
      await assert.rejects(
        () => peopleService.create({}),
        (error: any) => {
          assert.ok(error[ERROR])
          return true
        }
      )
    })

    it('get by id works with `createQuery` as params.knex', async () => {
      const knex = peopleService.createQuery()
      const dave = await peopleService.get(daves[0].id, { knex })

      assert.deepStrictEqual(dave, daves[0])
    })

    it('update works when it changes a property from the query', async () => {
      const updated = await peopleService.update(
        daves[1].id,
        { name: 'Dave', age: 33 },
        { query: { age: 32, $select: ['age'] } }
      )

      assert.deepStrictEqual(updated, { id: daves[1].id, age: 33 })
    })

    describe('create with multiple records', () => {
      const columns = Array.from({ length: 150 }, (_, index) => `column${index}`)
      const options = { Model: db, name: 'batches', multi: true }
      const batches = new KnexService(options)
      const itPostgres = TYPE === 'postgres' ? it : it.skip
      // Returns the number of queries that `callback` runs
      const countQueries = async (callback: () => Promise<any>) => {
        let count = 0
        const onQuery = () => count++

        db.on('query', onQuery)

        try {
          await callback()
        } finally {
          db.removeListener('query', onQuery)
        }

        return count
      }

      before(async () => {
        await db.schema.dropTableIfExists('batches')
        await db.schema.createTable('batches', (table) => {
          table.increments('id')
          table.string('name').unique()
          table.integer('age').defaultTo(18)
          table.json('meta')
          columns.forEach((column) => table.integer(column))
        })
      })

      afterEach(() => db('batches').delete())

      after(() => db.schema.dropTable('batches'))

      it('returns all records in order', async () => {
        const data = Array.from({ length: 20 }, (_, index) => ({ name: `Person ${index}`, age: index }))
        let result: any[]
        const count = await countQueries(async () => {
          result = await batches.create(data)
        })

        assert.deepStrictEqual(
          result.map(({ name, age }) => ({ name, age })),
          data
        )

        for (const person of result) {
          assert.deepStrictEqual(await batches.get(person.id), person)
        }

        if (TYPE === 'postgres') {
          assert.strictEqual(count, 2)
        }
      })

      itPostgres('returns all records in order when they are selected in another order', async () => {
        const data = [3, 1, 2].map((id) => ({ id, name: `Person ${id}` }))

        await db.transaction(async (trx) => {
          // Makes PostgreSQL read the records sorted by id
          await trx.raw('SET LOCAL enable_seqscan = off')
          await trx.raw('SET LOCAL enable_bitmapscan = off')

          const params = { transaction: { trx }, query: { $select: ['name'] } } as any

          assert.deepStrictEqual(await batches.create(data, params), data)
        })
      })

      itPostgres('creates more values than fit into one query', async () => {
        const data = Array.from({ length: 500 }, (_, index) =>
          Object.fromEntries(columns.map((column) => [column, index]))
        )
        const result: any[] = await batches.create(data)

        assert.deepStrictEqual(
          result.map(({ column0 }) => column0),
          data.map(({ column0 }) => column0)
        )
      })

      itPostgres('creates raw values that do not fit into one query together', async () => {
        const values = Array.from({ length: 40000 }, () => 1)
        const raw = db.raw(`array_length(ARRAY[${values.map(() => '?::int')}], 1)`, values)

        for (const age of [raw, db.select(raw), (query: any) => query.select(raw)]) {
          const result: any[] = await batches.create([{ age }, { age }])

          assert.deepStrictEqual(
            result.map(({ age }) => age),
            [40000, 40000]
          )
        }
      })

      itPostgres('rejects records with more different properties than values in a query', async () => {
        const data = ['a', 'b'].map((prefix) =>
          Object.fromEntries(Array.from({ length: 33000 }, (_, index) => [`${prefix}${index}`, 1]))
        )

        await assert.rejects(() => batches.create(data), { name: 'Unprocessable' })
      })

      it('creates records from arrays with holes and nested arrays', async () => {
        const data = [{ name: 'A' }, { name: 'B' }, { name: 'C' }]

        delete data[1]

        const result: any[] = await batches.create(data)

        assert.deepStrictEqual(
          result.map((person) => person?.name),
          ['A', undefined, 'C']
        )

        const nested: any[] = await batches.create([[{ name: 'D' }], [{ name: 'E' }]])

        assert.deepStrictEqual(
          nested.map(([{ name }]) => name),
          ['D', 'E']
        )
      })

      it('creates records with objects, default values and different properties', async () => {
        const result: any[] = await batches.create([
          { name: 'A', meta: { tags: ['a'] } },
          { age: 2, meta: { tags: [] } },
          {},
          { name: 'D', age: null }
        ])

        assert.deepStrictEqual(
          result.map(({ name, age, meta }) => [
            name,
            age,
            typeof meta === 'string' ? JSON.parse(meta) : meta
          ]),
          [
            ['A', 18, { tags: ['a'] }],
            [null, 2, { tags: [] }],
            [null, 18, null],
            ['D', null, null]
          ]
        )

        const empty: any[] = await batches.create([{}, {}])

        assert.deepStrictEqual(
          empty.map(({ age }) => age),
          [18, 18]
        )
      })

      it('throws the same error as for a single record', async () => {
        await batches.create({ name: 'Taken' })

        const error = await batches.create({ name: 'Taken' }).catch((error) => error)

        assert.ok(error.className)
        await assert.rejects(() => batches.create([{ name: 'New' }, { name: 'Taken' }]), {
          name: error.name,
          code: error.code
        })

        if (TYPE === 'postgres') {
          assert.strictEqual((await db('batches')).length, 1)
        }
      })

      it('throws an error if a new record can not be found by its id', async () => {
        const byName = new KnexService({ ...options, id: 'name' })
        const byAge = new KnexService({ ...options, id: 'age' })

        await assert.rejects(() => byName.create([{ age: 1 }, { age: 2 }]), { name: 'BadRequest' })
        // The ages are not unique, so they match two records
        await assert.rejects(() => byAge.create([{ age: 1 }, { age: 3 }]), { name: 'NotFound' })
        await assert.rejects(() => byAge.create([{ age: 4 }, { age: 4 }]), { name: 'NotFound' })
      })

      it('uses params.knex for every record', async () => {
        const knex = batches.createQuery().select(db.raw('1 as extra'))
        const result: any[] = await batches.create([{ name: 'A' }, { name: 'B' }], { knex } as any)

        assert.deepStrictEqual(
          result.map(({ name, extra }) => [name, extra]),
          [
            ['A', 1],
            ['B', 1]
          ]
        )
      })

      it('uses overridden methods for every record', async () => {
        const calls: string[] = []

        class CreateService extends KnexService {
          async _create(data: any, params?: any): Promise<any> {
            calls.push(Array.isArray(data) ? 'all' : data.name)
            return super._create(data, params)
          }
        }

        class GetService extends KnexService {
          async _get(id: any, params?: any): Promise<any> {
            return { ...(await super._get(id, params)), fromGet: true }
          }
        }

        class FindOrGetService extends KnexService {
          async _findOrGet(id: any, params?: any): Promise<any> {
            return (await super._findOrGet(id, params)).map(({ name }: any) => ({ name }))
          }
        }

        class QueryService extends KnexService {
          createQuery(params?: any) {
            return super.createQuery(params).select(db.raw('count(*) over () as total'))
          }
        }

        await new CreateService(options).create([{ name: 'A' }, { name: 'B' }])
        assert.deepStrictEqual(calls, ['all', 'A', 'B'])

        const fromGet: any[] = await new GetService(options).create([{ name: 'C' }, { name: 'D' }])
        assert.deepStrictEqual(
          fromGet.map((person) => [person.name, person.fromGet]),
          [
            ['C', true],
            ['D', true]
          ]
        )

        assert.deepStrictEqual(await new FindOrGetService(options).create([{ name: 'G' }, { name: 'H' }]), [
          { name: 'G' },
          { name: 'H' }
        ])

        const fromQuery: any[] = await new QueryService(options).create([{ name: 'E' }, { name: 'F' }])
        assert.deepStrictEqual(
          fromQuery.map(({ name, total }) => [name, Number(total)]),
          [
            ['E', 1],
            ['F', 1]
          ]
        )
      })
    })

    it('get rejects a null id instead of returning a queried record', async () => {
      await assert.rejects(
        () => peopleService.get(null as any, { query: { name: 'Dave' } }),
        (error: any) => error.name === 'BadRequest' && error.message === "Invalid id 'null'"
      )
      await assert.rejects(
        () => peopleService.get(null as any, { query: { $limit: 1, $skip: 1 } }),
        (error: any) => error.name === 'BadRequest'
      )
    })

    it('rejects object and array ids', async () => {
      for (const id of [{ $ne: 0 }, [daves[1].id]] as any[]) {
        await assert.rejects(
          () => peopleService.get(id),
          (error: any) => error.name === 'BadRequest'
        )
        await assert.rejects(
          () => peopleService.patch(id, { name: 'Changed' }),
          (error: any) => error.name === 'BadRequest'
        )
        await assert.rejects(
          () => peopleService.remove(id),
          (error: any) => error.name === 'BadRequest'
        )
      }

      const data = await peopleService.find({ paginate: false, query: { name: 'Changed' } })

      assert.strictEqual(data.length, 0)
    })

    it('validates operators inside $and', async () => {
      await assert.rejects(
        () =>
          rawPeople.find({
            paginate: false,
            query: { $and: [{ name: { $where: 'Dave' } }] } as any
          }),
        (error: any) => error.name === 'BadRequest' && error.message === 'Invalid query parameter $where'
      )
    })

    it('rejects $and and $or that are not arrays', async () => {
      for (const query of [{ $and: { name: 'Dave' } }, { $or: { name: 'Dave' } }] as any[]) {
        await assert.rejects(
          () => rawPeople.find({ paginate: false, query }),
          (error: any) => error.name === 'BadRequest'
        )
      }
    })

    it('still supports nested $and', async () => {
      const data: any = await rawPeople.find({
        paginate: false,
        query: {
          $and: [{ $and: [{ name: 'Dave' }, { age: 32 }] }, { $or: [{ $and: [{ name: 'Dave' }] }] }]
        } as any
      })

      assert.strictEqual(data.length, 1)
      assert.strictEqual(data[0].name, 'Dave')
    })

    it('does not treat inherited object keys as operators', async () => {
      const data: any = await rawPeople.find({
        paginate: false,
        query: { name: { constructor: 'Dave', toString: 'Dave' } } as any
      })

      assert.strictEqual(data.length, 1)
      assert.strictEqual(data[0].name, 'Dave')
    })

    it('rejects $select columns with aliases or expressions', async () => {
      for (const $select of [
        ['name as alias'],
        ['name AS alias'],
        ['people.name as alias'],
        ['name as n, age as a'],
        ['name; drop table people'],
        ['name)']
      ]) {
        await assert.rejects(
          () => rawPeople.find({ paginate: false, query: { $select } }),
          (error: any) => error.name === 'BadRequest' && error.message.startsWith('Invalid $select column')
        )
      }

      await assert.rejects(
        () => rawPeople.find({ paginate: false, query: { $select: 'name' } as any }),
        (error: any) =>
          error.name === 'BadRequest' && error.message === '$select must be an array of column names'
      )
    })

    it('allows qualified $select columns and wildcards', async () => {
      const [person] = await rawPeople.find({
        paginate: false,
        query: { name: 'Dave', $select: ['people.name', 'age'] }
      })

      assert.deepStrictEqual(person, { id: daves[1].id, name: 'Dave', age: 32 })

      const [wildcard] = await rawPeople.find({
        paginate: false,
        query: { name: 'Dave', $select: ['*'] }
      })

      assert.strictEqual(wildcard.name, 'Dave')
      assert.strictEqual(wildcard.age, 32)
    })
  })

  describe('hooks', () => {
    type ModelStub = { getModel: () => Knex }

    afterEach(async () => {
      await db('people').truncate()
    })

    it('does reject on problem with commit', async () => {
      const app = feathers()

      app.hooks({
        before: transaction.start(),
        after: [
          (context: HookContext) => {
            const client = context.params.transaction.trx.client
            const query = client.query

            client.query = (conn: any, sql: any) => {
              let result = query.call(client, conn, sql)

              if (sql === 'COMMIT;') {
                result = result.then(() => {
                  throw new TypeError('Deliberate')
                })
              }

              return result
            }
          },
          transaction.end()
        ],
        error: transaction.rollback()
      })

      app.use('/people', people)

      await assert.rejects(() => app.service('/people').create({ name: 'Foo' }), {
        message: 'Deliberate'
      })
    })

    it('does commit, rollback, nesting', async () => {
      const app = feathers<{
        people: typeof people
        test: Pick<Service, 'create'> & ModelStub
      }>()

      app.hooks({
        before: transaction.start(),
        after: transaction.end(),
        error: transaction.rollback()
      })

      app.use('people', people)

      app.use('test', {
        getModel: () => db,
        create: async (data: any, params) => {
          const created = await app.service('people').create({ name: 'Foo' }, { ...params })

          if (data.throw) {
            throw new TypeError('Deliberate')
          }

          return created
        }
      })

      await assert.rejects(() => app.service('test').create({ throw: true }), {
        message: 'Deliberate'
      })

      assert.strictEqual((await app.service('people').find({ paginate: false })).length, 0)

      await app.service('test').create({})

      assert.strictEqual((await app.service('people').find({ paginate: false })).length, 1)
    })

    it('does use savepoints for nested calls', async () => {
      const app = feathers<{
        people: typeof people
        success: Pick<Service, 'create'> & ModelStub
        fail: Pick<Service, 'create'> & ModelStub
        test: Pick<Service, 'create'> & ModelStub
      }>()

      app.hooks({
        before: transaction.start(),
        after: transaction.end(),
        error: transaction.rollback()
      })

      app.use('people', people)

      app.use('success', {
        getModel: () => db,
        create: async (_data, params) => {
          return app.service('people').create({ name: 'Success' }, { ...params })
        }
      })

      app.use('fail', {
        getModel: () => db,
        create: async (_data, params) => {
          await app.service('people').create({ name: 'Fail' }, { ...params })
          throw new TypeError('Deliberate')
        }
      })

      app.use('test', {
        getModel: () => db,
        create: async (_data, params) => {
          await app.service('success').create({}, { ...params })
          await app
            .service('fail')
            .create({}, { ...params })
            // eslint-disable-next-line @typescript-eslint/no-empty-function
            .catch(() => {})
          return []
        }
      })

      await app.service('test').create({})

      const created = await app.service('people').find({ paginate: false })

      assert.strictEqual(created.length, 1)
      assert.ok(created[0].name)
    })

    it('allows waiting for transaction to complete', async () => {
      const app = feathers<{
        people: typeof people
        test: Pick<Service, 'create'> & ModelStub
      }>()

      let seq: string[] = []

      app.hooks({
        before: [
          transaction.start(),
          (context: HookContext) => {
            seq.push(`${context.path}: waiting for trx to be committed`)
            context.params.transaction.committed.then((success: any) => {
              seq.push(`${context.path}: committed ${success}`)
            })
          },
          async (context: HookContext) => {
            seq.push(`${context.path}: another hook`)
          }
        ],
        after: [
          transaction.end(),
          (context: HookContext) => {
            seq.push(`${context.path}: trx ended`)
          }
        ],
        error: [
          transaction.rollback(),
          (context: HookContext) => {
            seq.push(`${context.path}: trx rolled back`)
          }
        ]
      })

      app.use('people', people)

      app.use('test', {
        getModel: () => db,
        create: async (data: any, params) => {
          const peeps = await app.service('people').create({ name: 'Foo' }, { ...params })

          if (data.throw) {
            throw new TypeError('Deliberate')
          }
          return peeps
        }
      })

      assert.deepStrictEqual(seq, [])

      await assert.rejects(() => app.service('test').create({ throw: true }), {
        message: 'Deliberate'
      })

      assert.deepStrictEqual(seq, [
        'test: waiting for trx to be committed',
        'test: another hook',
        'people: waiting for trx to be committed',
        'people: another hook',
        'people: trx ended',
        'test: committed false',
        'people: committed false',
        'test: trx rolled back'
      ])

      seq = []

      assert.strictEqual((await app.service('people').find({ paginate: false })).length, 0)

      assert.deepStrictEqual(seq, [
        'people: waiting for trx to be committed',
        'people: another hook',
        'people: committed true',
        'people: trx ended'
      ])

      seq = []

      await app.service('test').create({})

      assert.deepStrictEqual(seq, [
        'test: waiting for trx to be committed',
        'test: another hook',
        'people: waiting for trx to be committed',
        'people: another hook',
        'people: trx ended',
        'test: committed true',
        'people: committed true',
        'test: trx ended'
      ])

      seq = []

      assert.strictEqual((await app.service('people').find({ paginate: false })).length, 1)

      assert.deepStrictEqual(seq, [
        'people: waiting for trx to be committed',
        'people: another hook',
        'people: committed true',
        'people: trx ended'
      ])
    })
  })

  describe('associations', () => {
    const todoService = app.service('todos')

    it('create, query and get with associations, can unambigiously $select', async () => {
      const dave = await peopleService.create({
        name: 'Dave',
        age: 133
      })
      const todo = await todoService.create({
        text: 'Do dishes',
        personId: dave.id
      })

      const [found] = await todoService.find({
        paginate: false,
        query: {
          'person.age': { $gt: 100 }
        }
      })
      const got = await todoService.get(todo.id)

      assert.deepStrictEqual(
        await todoService.get(todo.id, {
          query: { $select: ['id', 'text'] }
        }),
        {
          id: todo.id,
          text: todo.text,
          personName: 'Dave'
        }
      )
      assert.strictEqual(got.personName, dave.name)
      assert.deepStrictEqual(got, todo)
      assert.deepStrictEqual(found, todo)

      peopleService.remove(dave.id)
      todoService.remove(todo.id)
    })
  })

  describe('extendedOperators', () => {
    const extendedService = app.service('people-extended-ops')
    let testData: Person[]

    beforeEach(async () => {
      testData = await Promise.all([
        extendedService.create({
          name: 'StartWithA',
          age: 25
        }),
        extendedService.create({
          name: 'MiddleAMiddle',
          age: 30
        }),
        extendedService.create({
          name: 'EndWithA',
          age: 35
        })
      ])
    })

    afterEach(async () => {
      try {
        for (const item of testData) {
          await extendedService.remove(item.id)
        }
      } catch (error: unknown) {}
    })

    it('supports custom operators through extendedOperators option', async () => {
      // Test the $startsWith custom operator
      const startsWithResults = await extendedService.find({
        paginate: false,
        query: {
          name: {
            $startsWith: 'Start%' // LIKE operator with % wildcard
          }
        }
      })

      assert.strictEqual(startsWithResults.length, 1)
      assert.strictEqual(startsWithResults[0].name, 'StartWithA')

      // Test that regular operators still work alongside extended ones
      const combinedResults = await extendedService.find({
        paginate: false,
        query: {
          $and: [{ name: { $neq: 'EndWithA' } }, { age: { $gt: 26 } }]
        }
      })

      assert.strictEqual(combinedResults.length, 1)
      assert.strictEqual(combinedResults[0].name, 'MiddleAMiddle')
    })
  })

  testSuite(app, errors, 'users')
  testSuite(app, errors, 'people')
  testSuite(app, errors, 'people-customid', 'customid')
  testSuite(app, errors, 'people-extended-ops')
})
