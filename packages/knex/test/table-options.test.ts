import knex from 'knex'
import assert from 'assert'
import { KnexAdapterTransaction, KnexService } from '../src'

const pg = knex({ client: 'pg' })

describe('Feathers Knex Service tableOptions', () => {
  const tableOptions = { only: true }

  it('passes tableOptions to the query builder', () => {
    const service = new KnexService({ Model: pg, name: 'people', tableOptions })

    assert.strictEqual(service.db({}).toString(), 'select * from only "people"')
  })

  it('passes tableOptions to the query builder when a schema is set', () => {
    const service = new KnexService({ Model: pg, name: 'people', schema: 'public', tableOptions })

    assert.strictEqual(service.db({}).toString(), 'select * from only "public"."people"')
  })

  it('passes tableOptions to the query builder inside a transaction', () => {
    const transaction = { trx: pg } as unknown as KnexAdapterTransaction
    const service = new KnexService({ Model: pg, name: 'people', tableOptions })
    const withSchema = new KnexService({ Model: pg, name: 'people', schema: 'public', tableOptions })

    assert.strictEqual(service.db({ transaction }).toString(), 'select * from only "people"')
    assert.strictEqual(withSchema.db({ transaction }).toString(), 'select * from only "public"."people"')
  })
})
