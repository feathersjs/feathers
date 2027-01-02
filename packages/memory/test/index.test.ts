import assert from 'assert'
import adapterTests from '@feathersjs/adapter-tests'
import * as errors from '@feathersjs/errors'
import { feathers } from '@feathersjs/feathers'

import { MemoryService } from '../src/index.js'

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
  '.find + paginate + query',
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
  '.update + id + query id',
  '.update + query + NotFound',
  '.patch',
  '.patch + $select',
  '.patch + id + query',
  '.patch multiple',
  '.patch multiple no pagination',
  '.patch multi query same',
  '.patch multi query changed',
  '.patch + query + NotFound',
  '.patch + NotFound',
  '.patch + id + query id',
  '.create',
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
  '.find + $in',
  '.find + $nin',
  '.find + $lt',
  '.find + $lte',
  '.find + $gt',
  '.find + $gte',
  '.find + $ne',
  '.find + $gt + $lt + $sort',
  '.find + $or nested + $sort',
  '.find + paginate',
  '.find + paginate + $limit + $skip',
  '.find + paginate + $limit 0',
  '.find + paginate + params',
  'params.adapter + paginate',
  'params.adapter + multi'
])

describe('Feathers Memory Service', () => {
  type Person = {
    id: number
    name: string
    age: number
  }

  type Animal = {
    type: string
    age: number
  }

  const events = ['testing']
  const app = feathers<{
    people: MemoryService<Person>
    'people-paginate': MemoryService<Person>
    'people-customid': MemoryService<Person>
    animals: MemoryService<Animal>
    matcher: MemoryService
  }>()

  app.use(
    'people',
    new MemoryService<Person>({
      events
    })
  )

  app.use(
    'people-paginate',
    new MemoryService<Person>({
      events,
      multi: true,
      paginate: {
        default: 10,
        max: 100
      }
    })
  )

  app.use(
    'people-customid',
    new MemoryService<Person>({
      id: 'customid',
      events
    })
  )

  it('update with string id works', async () => {
    const people = app.service('people')
    const person = await people.create({
      name: 'Tester',
      age: 33
    })

    const updatedPerson: any = await people.update(person.id.toString(), person)

    assert.strictEqual(typeof updatedPerson.id, 'number')

    await people.remove(person.id.toString())
  })

  it('update record with prop also in query', async () => {
    const people = new MemoryService<Person>()
    const person = await people.create({
      name: 'Tester',
      age: 33
    })

    const updated = await people.update(
      person.id,
      { name: 'Tester', age: 40 },
      { query: { age: 33, $select: ['age'] } }
    )

    assert.deepStrictEqual(updated, { id: person.id, age: 40 })
  })

  it('patch record with prop also in query', async () => {
    app.use('animals', new MemoryService<Animal>({ multi: true }))
    const animals = app.service('animals')
    await animals.create([
      {
        type: 'cat',
        age: 30
      },
      {
        type: 'dog',
        age: 10
      }
    ])

    const [updated] = await animals.patch(null, { age: 40 }, { query: { age: 30 } })

    assert.strictEqual(updated.age, 40)

    await animals.remove(null, {})
  })

  it('allows to pass custom find and sort matcher', async () => {
    let sorterCalled = false
    let matcherCalled = false

    app.use(
      'matcher',
      new MemoryService({
        matcher() {
          matcherCalled = true
          return function () {
            return true
          }
        },

        sorter() {
          sorterCalled = true
          return function () {
            return 0
          }
        }
      })
    )

    await app.service('matcher').find({
      query: { something: 1, $sort: { something: 1 } }
    })

    assert.ok(sorterCalled, 'sorter called')
    assert.ok(matcherCalled, 'matcher called')
  })

  it('does not modify the original data', async () => {
    const people = app.service('people')

    const person = await people.create({
      name: 'Delete tester',
      age: 33
    })

    delete person.age

    const otherPerson = await people.get(person.id)

    assert.strictEqual(otherPerson.age, 33)

    await people.remove(person.id)
  })

  it('update with null throws error', async () => {
    try {
      await app.service('people').update(null, {})
      throw new Error('Should never get here')
    } catch (error: any) {
      assert.strictEqual(error.message, "You can not replace multiple instances. Did you mean 'patch'?")
    }
  })

  it('use $select as only query property', async () => {
    const people = app.service('people')
    const person = await people.create({
      name: 'Tester',
      age: 42
    })

    const results = await people.find({
      paginate: false,
      query: {
        $select: ['name']
      }
    })

    assert.deepStrictEqual(results[0], { id: person.id, name: 'Tester' })

    await people.remove(person.id)
  })

  it('using $limit still returns correct total', async () => {
    const service = app.service('people-paginate')

    for (let i = 0; i < 10; i++) {
      await service.create({
        name: `Tester ${i}`,
        age: 19
      })

      await service.create({
        name: `Tester ${i}`,
        age: 20
      })
    }

    try {
      const results = await service.find({
        query: {
          $skip: 3,
          $limit: 5,
          age: 19
        }
      })

      assert.strictEqual(results.total, 10)
      assert.strictEqual(results.skip, 3)
      assert.strictEqual(results.limit, 5)
    } finally {
      await service.remove(null, {
        query: {
          age: {
            $in: [19, 20]
          }
        }
      })
    }
  })

  describe('invalid ids and queries', () => {
    const isBadRequest = (error: any) => error.name === 'BadRequest'

    it('get rejects a null id', async () => {
      const service = new MemoryService<Person>()
      await service.create({ name: 'Dave', age: 32 })

      await assert.rejects(
        () => service.get(null as any),
        (error: any) => isBadRequest(error) && error.message === "Invalid id 'null'"
      )
    })

    it('rejects object and array ids', async () => {
      const service = new MemoryService<Person>()
      const dave = await service.create({ name: 'Dave', age: 32 })

      for (const id of [{ $ne: 0 }, [dave.id], [String(dave.id)]] as any[]) {
        await assert.rejects(() => service.get(id), isBadRequest)
        await assert.rejects(() => service.update(id, { name: 'Changed', age: 1 } as any), isBadRequest)
        await assert.rejects(() => service.patch(id, { name: 'Changed' }), isBadRequest)
        await assert.rejects(() => service.remove(id), isBadRequest)
      }

      assert.deepStrictEqual(await service.get(dave.id), dave)
    })

    it('does not treat inherited object keys as records', async () => {
      const service = new MemoryService<Person>()
      await service.create({ name: 'Dave', age: 32 })

      for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
        await assert.rejects(
          () => service.get(id),
          (error: any) => error.name === 'NotFound'
        )
        await assert.rejects(
          () => service.update(id, { name: 'Changed', age: 1 } as any),
          (error: any) => error.name === 'NotFound'
        )
        await assert.rejects(
          () => service.patch(id, { name: 'Changed' }),
          (error: any) => error.name === 'NotFound'
        )
        await assert.rejects(
          () => service.remove(id),
          (error: any) => error.name === 'NotFound'
        )
      }

      assert.strictEqual(Object.getPrototypeOf(service.store), null)
      assert.deepStrictEqual(Object.keys(service.store), ['0'])
    })

    it('stores a record with an inherited key as its id', async () => {
      const service = new MemoryService<Person>()
      const record = await service.create({ id: '__proto__', name: 'Proto', age: 1 } as any)

      assert.deepStrictEqual(await service.get('__proto__'), record)
      assert.deepStrictEqual(await service.find({ paginate: false }), [record])
      assert.strictEqual(Object.getPrototypeOf(service.store), null)
    })

    it('does not overwrite a record with an explicit id when generating ids', async () => {
      const service = new MemoryService<Person>({ multi: true })
      const explicit = await service.create({ id: 1, name: 'Explicit', age: 1 })
      const first = await service.create({ name: 'First', age: 2 })
      const second = await service.create({ name: 'Second', age: 3 })

      assert.deepStrictEqual(await service.get(explicit.id), explicit)
      assert.notStrictEqual(first.id, explicit.id)
      assert.notStrictEqual(second.id, explicit.id)
      assert.strictEqual((await service.find({ paginate: false })).length, 3)
    })

    it('does not overwrite seeded records when generating ids', async () => {
      const service = new MemoryService<Person>({
        multi: true,
        store: {
          0: { id: 0, name: 'Seeded', age: 1 },
          1: { id: 1, name: 'Also seeded', age: 2 }
        }
      })
      const created = await service.create({ name: 'Created', age: 3 })

      assert.strictEqual(created.id, 2)
      assert.strictEqual((await service.find({ paginate: false })).length, 3)
    })

    it('keeps a falsy explicit id', async () => {
      const service = new MemoryService<Person>({ multi: true, startId: 5 })
      const zero = await service.create({ id: 0, name: 'Zero', age: 1 })
      const empty = await service.create({ id: '', name: 'Empty', age: 2 } as any)

      assert.strictEqual(zero.id, 0)
      assert.strictEqual(empty.id, '' as any)
      assert.deepStrictEqual(await service.get(0), zero)
      assert.deepStrictEqual(await service.get('' as any), empty)
    })

    it('rejects $and and $or that are not arrays', async () => {
      const service = new MemoryService<Person>({ multi: true })
      await service.create({ name: 'Dave', age: 32 })

      for (const query of [{ $and: { name: 'Dave' } }, { $or: { name: 'Dave' } }] as any[]) {
        await assert.rejects(() => service.find({ paginate: false, query }), isBadRequest)
        await assert.rejects(() => service._find({ paginate: false, query }), isBadRequest)
        await assert.rejects(() => service.patch(null, { age: 1 }, { query }), isBadRequest)
        await assert.rejects(() => service.remove(null, { query }), isBadRequest)
      }
    })

    it('disables $where in the default matcher', async () => {
      const service = new MemoryService<Person>({ multi: true })
      const dave = await service.create({ name: 'Dave', age: 32 })
      await service.create({ name: 'Alice', age: 25 })
      const isBadRequest = (error: any) =>
        error.name === 'BadRequest' && error.message === 'Invalid query parameter $where'

      for (const query of [
        { $where: 'this.age > 30' },
        { $and: [{ $where: 'this.age > 30' }] },
        { name: { $where: 'true' } }
      ] as any[]) {
        await assert.rejects(() => service._find({ paginate: false, query }), isBadRequest)
        await assert.rejects(() => service._get(dave.id, { query }), isBadRequest)
      }

      assert.deepStrictEqual(await service.get(dave.id), dave)
    })

    it('still supports $and and $or arrays', async () => {
      const service = new MemoryService<Person>({ multi: true })
      await service.create([
        { name: 'Dave', age: 32 },
        { name: 'Dave', age: 40 }
      ])

      const data: any = await service.find({
        paginate: false,
        query: {
          $and: [{ name: 'Dave' }, { age: 32 }],
          $or: [{ age: 32 }, { name: 'Nobody' }]
        } as any
      })

      assert.strictEqual(data.length, 1)
      assert.strictEqual(data[0].age, 32)
    })
  })

  testSuite(app, errors, 'people')
  testSuite(app, errors, 'people-customid', 'customid')
})
