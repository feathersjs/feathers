import assert from 'assert'
import { ObjectId } from 'mongodb'
import { filterQuery } from '../src'

describe('@feathersjs/adapter-commons/filterQuery', () => {
  describe('$sort', () => {
    it('returns $sort when present in query', () => {
      const originalQuery = { $sort: { name: 1 } }
      const { filters, query } = filterQuery(originalQuery)

      assert.strictEqual(filters.$sort.name, 1)
      assert.deepStrictEqual(query, {})
      assert.deepStrictEqual(
        originalQuery,
        {
          $sort: { name: 1 }
        },
        'does not modify original query'
      )
    })

    it('returns $sort when present in query as an object', () => {
      const { filters, query } = filterQuery({
        $sort: { name: { something: 10 } }
      })

      assert.strictEqual(filters.$sort.name.something, 10)
      assert.deepStrictEqual(query, {})
    })

    it('converts strings in $sort', () => {
      const { filters, query } = filterQuery({ $sort: { test: '-1' } })

      assert.strictEqual(filters.$sort.test, -1)
      assert.deepStrictEqual(query, {})
    })

    it('does not convert $sort arrays', () => {
      const $sort = [
        ['test', '-1'],
        ['a', '1']
      ]
      const { filters, query } = filterQuery({ $sort })

      assert.strictEqual(filters.$sort, $sort)
      assert.deepStrictEqual(query, {})
    })

    it('throws an error when special parameter is not known', () => {
      try {
        const query = { $foo: 1 }
        filterQuery(query)
        assert.ok(false, 'Should never get here')
      } catch (error: any) {
        assert.strictEqual(error.name, 'BadRequest')
        assert.strictEqual(error.message, 'Invalid filter value $foo')
      }
    })

    it('returns undefined when not present in query', () => {
      const query = { foo: 1 }
      const { filters } = filterQuery(query)

      assert.strictEqual(filters.$sort, undefined)
    })
  })

  describe('$limit', () => {
    let testQuery: any

    beforeEach(() => {
      testQuery = { $limit: 1 }
    })

    it('returns $limit when present in query', () => {
      const { filters, query } = filterQuery(testQuery)

      assert.strictEqual(filters.$limit, 1)
      assert.deepStrictEqual(query, {})
    })

    it('returns undefined when not present in query', () => {
      const query = { foo: 1 }
      const { filters } = filterQuery(query)

      assert.strictEqual(filters.$limit, undefined)
    })

    it('removes $limit from query when present', () => {
      assert.deepStrictEqual(filterQuery(testQuery).query, {})
    })

    it('parses $limit strings into integers (#4)', () => {
      const { filters } = filterQuery({ $limit: '2' })

      assert.strictEqual(filters.$limit, 2)
    })

    it('allows $limit 0', () => {
      const { filters } = filterQuery({ $limit: 0 }, { paginate: { default: 10 } })

      assert.strictEqual(filters.$limit, 0)
    })

    describe('pagination', () => {
      it('limits with default pagination', () => {
        const { filters } = filterQuery({}, { paginate: { default: 10 } })
        const { filters: filtersNeg } = filterQuery({ $limit: -20 }, { paginate: { default: 5, max: 10 } })

        assert.strictEqual(filters.$limit, 10)
        assert.strictEqual(filtersNeg.$limit, 5)
      })

      it('limits with max pagination', () => {
        const { filters } = filterQuery({ $limit: 20 }, { paginate: { default: 5, max: 10 } })

        assert.strictEqual(filters.$limit, 10)
      })

      it('limits with default pagination when not a number', () => {
        const { filters } = filterQuery({ $limit: 'something' }, { paginate: { default: 5, max: 10 } })

        assert.strictEqual(filters.$limit, 5)
      })

      it('limits to 0 when no paginate.default and not a number', () => {
        const { filters } = filterQuery({ $limit: 'something' }, { paginate: { max: 10 } })

        assert.strictEqual(filters.$limit, 0)
      })

      it('still uses paginate.max when there is no paginate.default (#2104)', () => {
        const { filters } = filterQuery({ $limit: 100 }, { paginate: { max: 10 } })

        assert.strictEqual(filters.$limit, 10)
      })
    })
  })

  describe('$skip', () => {
    let testQuery: any

    beforeEach(() => {
      testQuery = { $skip: 1 }
    })

    it('returns $skip when present in query', () => {
      const { filters } = filterQuery(testQuery)

      assert.strictEqual(filters.$skip, 1)
    })

    it('removes $skip from query when present', () => {
      assert.deepStrictEqual(filterQuery(testQuery).query, {})
    })

    it('returns undefined when not present in query', () => {
      const query = { foo: 1 }
      const { filters } = filterQuery(query)

      assert.strictEqual(filters.$skip, undefined)
    })

    it('parses $skip strings into integers (#4)', () => {
      const { filters } = filterQuery({ $skip: '33' })

      assert.strictEqual(filters.$skip, 33)
    })
  })

  describe('$select', () => {
    let testQuery: any

    beforeEach(() => {
      testQuery = { $select: 1 }
    })

    it('returns $select when present in query', () => {
      const { filters } = filterQuery(testQuery)

      assert.strictEqual(filters.$select, 1)
    })

    it('removes $select from query when present', () => {
      assert.deepStrictEqual(filterQuery(testQuery).query, {})
    })

    it('returns undefined when not present in query', () => {
      const query = { foo: 1 }
      const { filters } = filterQuery(query)

      assert.strictEqual(filters.$select, undefined)
    })

    it('includes Symbols', () => {
      const TEST = Symbol('testing')
      const original = {
        [TEST]: 'message',
        other: true,
        sub: { [TEST]: 'othermessage' }
      }

      const { query } = filterQuery(original)

      assert.deepStrictEqual(query, {
        [TEST]: 'message',
        other: true,
        sub: { [TEST]: 'othermessage' }
      })
    })

    it('only converts plain objects', () => {
      const userId = new ObjectId()
      const original = {
        userId
      }

      const { query } = filterQuery(original)

      assert.deepStrictEqual(query, original)
    })
  })

  describe('arrays', () => {
    it('validates queries in arrays', () => {
      assert.throws(
        () => {
          filterQuery({
            $or: [{ $exists: false }]
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $exists'
        }
      )
    })

    it('allows default operators in $or', () => {
      const { filters } = filterQuery({
        $or: [{ value: { $gte: 10 } }]
      })

      assert.deepStrictEqual(filters, {
        $or: [{ value: { $gte: 10 } }]
      })
    })

    it('rejects unknown operators nested one array level under $or', () => {
      assert.throws(
        () => {
          filterQuery({
            $or: [[{ $where: '1==1' }]]
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('rejects unknown operators nested one array level under $and', () => {
      assert.throws(
        () => {
          filterQuery({
            $and: [[{ $where: '1==1' }]]
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('rejects unknown operators in a property value array', () => {
      assert.throws(
        () => {
          filterQuery({
            name: [{ $where: '1==1' }]
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('rejects unknown operators nested inside an allowed operator array', () => {
      assert.throws(
        () => {
          filterQuery({
            name: { $in: [{ $where: '1==1' }] }
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('rejects unknown operators in deeply nested arrays', () => {
      assert.throws(
        () => {
          filterQuery({
            $or: [[[{ $exists: false }]]]
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $exists'
        }
      )
    })

    it('allows primitive arrays and valid nested objects', () => {
      const { query, filters } = filterQuery({
        tags: ['a', 'b'],
        name: { $in: ['dave', 'alice'] },
        $or: [{ value: { $gte: 10 } }, { name: 'dave' }]
      })

      assert.deepStrictEqual(query, {
        tags: ['a', 'b'],
        name: { $in: ['dave', 'alice'] }
      })
      assert.deepStrictEqual(filters, {
        $or: [{ value: { $gte: 10 } }, { name: 'dave' }]
      })
    })

    it('rejects unknown operators in a non-array $or object', () => {
      assert.throws(
        () => {
          filterQuery({
            $or: { $where: '1==1' }
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('rejects unknown operators in a non-array $and object', () => {
      assert.throws(
        () => {
          filterQuery({
            $and: { $where: '1==1' }
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('rejects unknown operators nested in an object $select', () => {
      assert.throws(
        () => {
          filterQuery({
            $select: {
              owned: { $function: { body: 'return 1', lang: 'js', args: [] } }
            }
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $function'
        }
      )
    })

    it('allows MongoDB inclusion-style object $select', () => {
      const { filters } = filterQuery({
        $select: { name: 1, age: 1 }
      })

      assert.deepStrictEqual(filters.$select, { name: 1, age: 1 })
    })

    it('allows extra operators in object $select when listed on operators', () => {
      const { filters } = filterQuery(
        {
          $select: { score: { $meta: 'textScore' } }
        },
        { operators: ['$meta'] }
      )

      assert.deepStrictEqual(filters.$select, { score: { $meta: 'textScore' } })
    })

    it('rejects unknown operators nested in a $sort value', () => {
      assert.throws(
        () => {
          filterQuery({
            $sort: { score: { $function: { body: 'return 1', lang: 'js', args: [] } } }
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $function'
        }
      )
    })
  })

  describe('objects with a constructor property', () => {
    const constructor = 'function Object() { [native code] }'

    it('rejects unknown operators in $or when constructor is set', () => {
      assert.throws(
        () => {
          filterQuery({
            $or: [{ $where: '1==1', constructor }]
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('rejects unknown operators in $and when constructor is set', () => {
      assert.throws(
        () => {
          filterQuery({
            $and: [{ $where: '1==1', constructor }]
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('rejects unknown operators in a property value when constructor is set', () => {
      assert.throws(
        () => {
          filterQuery({
            name: { $where: '1==1', constructor }
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('rejects unknown operators in an object $select when constructor is set', () => {
      assert.throws(
        () => {
          filterQuery({
            $select: { name: { $where: '1==1', constructor } }
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('rejects unknown operators in a $sort value when constructor is set', () => {
      assert.throws(
        () => {
          filterQuery({
            $sort: { name: { $where: '1==1', constructor } }
          })
        },
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('still allows a constructor property on a plain object', () => {
      const { query } = filterQuery({ constructor: 'model' })

      assert.deepStrictEqual(query, { constructor: 'model' })
    })
  })

  describe('additional filters', () => {
    it('throw error when not set as additionals', () => {
      try {
        filterQuery({ $select: 1, $known: 1 })
        assert.ok(false, 'Should never get here')
      } catch (error: any) {
        assert.strictEqual(error.message, 'Invalid filter value $known')
      }
    })

    it('returns default and known additional filters (array)', () => {
      const query = { $select: ['a', 'b'], $known: 1, $unknown: 1 }
      const { filters } = filterQuery(query, {
        filters: {
          $known: true,
          $unknown: true
        }
      })

      assert.strictEqual(filters.$unknown, 1)
      assert.strictEqual(filters.$known, 1)
      assert.deepStrictEqual(filters.$select, ['a', 'b'])
    })

    it('returns default and known additional filters (object)', () => {
      const { filters } = filterQuery(
        {
          $known: 1,
          $select: 1
        },
        { filters: { $known: (value: any) => value.toString() } }
      )

      assert.strictEqual(filters.$unknown, undefined)
      assert.strictEqual(filters.$known, '1')
      assert.strictEqual(filters.$select, 1)
    })
  })

  describe('configured operators', () => {
    it('allows $exists when listed on operators', () => {
      const { query } = filterQuery({ name: { $exists: true } }, { operators: ['$exists'] })

      assert.deepStrictEqual(query, { name: { $exists: true } })
    })

    it('allows $regex and $options when listed on operators', () => {
      const { query } = filterQuery(
        { name: { $regex: 'Dav', $options: 'i' } },
        { operators: ['$regex', '$options'] }
      )

      assert.deepStrictEqual(query, { name: { $regex: 'Dav', $options: 'i' } })
    })

    it('allows $like when listed on operators', () => {
      const { query } = filterQuery({ name: { $like: 'D%' } }, { operators: ['$like'] })

      assert.deepStrictEqual(query, { name: { $like: 'D%' } })
    })

    it('allows $meta in $select and $sort when listed on operators', () => {
      const { filters } = filterQuery(
        {
          $select: { score: { $meta: 'textScore' } },
          $sort: { score: { $meta: 'textScore' } }
        },
        { operators: ['$meta'] }
      )

      assert.deepStrictEqual(filters.$select, { score: { $meta: 'textScore' } })
      assert.deepStrictEqual(filters.$sort, { score: { $meta: 'textScore' } })
    })

    it('always rejects $where even when listed on operators', () => {
      for (const query of [
        { $where: '1==1' },
        { name: { $where: '1==1' } },
        { $and: [{ $where: '1==1' }] },
        { $or: [{ name: 'Dave' }, { $where: '1==1' }] },
        { name: { $not: { $where: '1==1' } } }
      ] as any[]) {
        assert.throws(() => filterQuery(query, { operators: ['$where', '$not'] }), {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        })
      }
    })

    it('always rejects $where even when configured as a filter', () => {
      assert.throws(
        () =>
          filterQuery(
            { $where: '1==1' },
            {
              operators: ['$where'],
              filters: { $where: true }
            }
          ),
        {
          name: 'BadRequest',
          message: 'Invalid query parameter $where'
        }
      )
    })

    it('rejects $where on arrays with extra own properties', () => {
      const query: any = []

      query.$where = '1==1'

      assert.throws(() => filterQuery({ name: query } as any), {
        name: 'BadRequest',
        message: 'Invalid query parameter $where'
      })
    })

    it('rejects $where on non-plain objects', () => {
      const query: any = Object.create({})

      Object.defineProperty(query, 'constructor', { value: Object })
      query.$where = '1==1'

      assert.throws(() => filterQuery(query), {
        name: 'BadRequest',
        message: 'Invalid query parameter $where'
      })
    })
  })

  describe('additional operators', () => {
    it('returns query with default and known additional operators', () => {
      const { query } = filterQuery(
        {
          prop: { $ne: 1, $known: 1 }
        },
        { operators: ['$known'] }
      )

      assert.deepStrictEqual(query, { prop: { $ne: 1, $known: 1 } })
    })

    it('throws an error with unknown query operator', () => {
      assert.throws(
        () =>
          filterQuery({
            prop: { $unknown: 'something' }
          }),
        {
          message: 'Invalid query parameter $unknown'
        }
      )
    })
  })
})
