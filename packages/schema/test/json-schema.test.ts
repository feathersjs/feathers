import Ajv from 'ajv'
import assert from 'assert'
import { ObjectId as MongoObjectId } from 'mongodb'
import { keywordObjectId } from '@feathersjs/mongodb'
import type { FromSchema } from '../src/index.js'
import { querySyntax, ObjectIdSchema } from '../src/json-schema.js'

describe('@feathersjs/schema/json-schema', () => {
  it('querySyntax works with no properties', async () => {
    const schema = {
      type: 'object',
      properties: querySyntax({})
    }

    new Ajv().compile(schema)
  })

  it('querySyntax with extensions', async () => {
    const schema = {
      name: {
        type: 'string'
      },
      age: {
        type: 'number'
      }
    } as const

    const querySchema = {
      type: 'object',
      properties: querySyntax(schema, {
        name: {
          $ilike: {
            type: 'string'
          }
        },
        age: {
          $value: {
            type: 'null'
          }
        }
      } as const)
    } as const

    type Query = FromSchema<typeof querySchema>

    const q: Query = {
      name: {
        $ilike: 'hello'
      },
      age: {
        $value: null,
        $gte: 42
      }
    }

    const validator = new Ajv({ strict: false }).compile(querySchema)

    assert.ok(validator(q))
  })

  it('can extend common operators people typically add', async () => {
    const ajv = new Ajv({ strict: false })
    ajv.addKeyword(keywordObjectId)

    const querySchema = {
      type: 'object',
      additionalProperties: false,
      properties: querySyntax(
        {
          _id: { anyOf: [ObjectIdSchema(), { type: 'null' }] },
          name: { type: 'string' }
        },
        {
          name: {
            $regex: { type: 'string' },
            $options: { type: 'string' },
            $like: { type: 'string' },
            $exists: { type: 'boolean' }
          }
        }
      )
    }
    const validator = ajv.compile(querySchema)

    assert.equal(validator({ name: { $regex: 'Dav', $options: 'i' } }), true)
    assert.equal(validator({ name: { $like: 'D%' } }), true)
    assert.equal(validator({ name: { $exists: true } }), true)
    assert.equal(validator({ _id: null }), true)
    assert.equal(validator({ _id: { $ne: null } }), true)
    assert.equal(validator({ name: { $where: '1==1' } }), false)
  })

  it('$in and $nin works with array definitions', async () => {
    const schema = {
      things: {
        type: 'array',
        items: { type: 'number' }
      }
    } as const

    const querySchema = {
      type: 'object',
      properties: querySyntax(schema)
    } as const

    type Query = FromSchema<typeof querySchema>

    const q: Query = {
      things: {
        $in: [10, 20],
        $nin: [30]
      }
    }

    const validator = new Ajv({ strict: false }).compile(querySchema)

    assert.ok(validator(q))
  })

  // Test ObjectId validation
  it('ObjectId', async () => {
    const schema = {
      type: 'object',
      properties: {
        _id: ObjectIdSchema()
      }
    }

    const validator = new Ajv({
      strict: false
    }).compile(schema)
    const validated = await validator({
      _id: '507f191e810c19729de860ea'
    })
    assert.ok(validated)

    const validated2 = await validator({
      _id: new MongoObjectId()
    })
    assert.ok(validated2)
  })

  it('ObjectIdSchema rejects operator objects when the objectid keyword is registered', async () => {
    const ajv = new Ajv({ strict: false })
    ajv.addKeyword(keywordObjectId)

    const schema = {
      type: 'object',
      properties: {
        _id: ObjectIdSchema()
      }
    }
    const validator = ajv.compile(schema)

    assert.equal(validator({ _id: '507f191e810c19729de860ea' }), true)
    assert.equal(validator({ _id: new MongoObjectId() }), true)
    assert.equal(validator({ _id: { $where: '1==1' } }), false)
    assert.equal(validator({ _id: { $regex: '.*' } }), false)
    assert.equal(validator({ _id: { $ne: null } }), false)
  })

  it('querySyntax with ObjectIdSchema does not treat operator objects as ids', async () => {
    const ajv = new Ajv({ strict: false })
    ajv.addKeyword(keywordObjectId)

    const querySchema = {
      type: 'object',
      additionalProperties: false,
      properties: querySyntax({
        _id: ObjectIdSchema(),
        text: { type: 'string' }
      })
    }
    const validator = ajv.compile(querySchema)

    assert.equal(validator({ _id: '507f191e810c19729de860ea' }), true)
    assert.equal(validator({ _id: { $ne: '507f191e810c19729de860ea' } }), true)
    assert.equal(validator({ _id: { $where: '1==1' } }), false)
    assert.equal(validator({ $or: [{ _id: { $where: '1==1' } }] }), false)
  })

  it('querySyntax does not allow additional properties in $sort', async () => {
    const querySchema = {
      type: 'object',
      additionalProperties: false,
      properties: querySyntax({ id: { type: 'number' }, text: { type: 'string' } })
    } as const
    const validator = new Ajv({ strict: false }).compile(querySchema)

    assert.equal(validator({ $sort: { id: 1 } }), true)
    assert.equal(validator({ $sort: { id: 1, text: -1 } }), true)

    assert.equal(validator({ $sort: { $where: 1 } }), false)
    assert.equal(validator({ $sort: { something: 1 } }), false)
    assert.equal(validator(JSON.parse('{"$sort": {"__proto__": 1}}')), false)
  })

  it('querySyntax additionalProperties option also applies inside $or and $and', async () => {
    const querySchema = {
      type: 'object',
      additionalProperties: true,
      properties: querySyntax(
        { name: { type: 'string' }, age: { type: 'number' } },
        {},
        { additionalProperties: true }
      )
    } as const
    const validator = new Ajv({ strict: false }).compile(querySchema)

    assert.equal(validator({ 'some.nested.path': true }), true)
    assert.equal(validator({ $or: [{ 'some.nested.path': true }] }), true)
    assert.equal(validator({ $and: [{ 'some.nested.path': true }] }), true)
    assert.equal(validator({ $and: [{ $or: [{ 'some.nested.path': true }] }] }), true)

    // Known properties are still validated
    assert.equal(validator({ $or: [{ age: 'not a number' }] }), false)

    // Without the option, $or and $and still reject additional properties
    const strictValidator = new Ajv({ strict: false }).compile({
      type: 'object',
      additionalProperties: true,
      properties: querySyntax({ name: { type: 'string' } })
    })
    assert.equal(strictValidator({ $or: [{ 'some.nested.path': true }] }), false)
    assert.equal(strictValidator({ $and: [{ 'some.nested.path': true }] }), false)
  })
})
