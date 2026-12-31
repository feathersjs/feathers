import { describe, test } from 'vitest'
import { parse, stringify } from './qs.js'

const parseQuery = parse
const stringifyQuery = stringify
const RUN_OPTIONS = { time: 500, warmupTime: 100 }

const queries = [
  ['simple', 'name=Dave&age=42&active=true'],
  [
    'nested filter',
    'status=active&tags[]=one&tags[]=two&filter[createdAt][$gte]=2024-01-01&filter[owner][name]=Dave'
  ],
  ['complex', 'a[0][b]=c&a[1][b]=d&a[2][b]=e&nested[x][y][z]=value&empty=&encoded=hello%20world&plus=a+b']
] as const

const stringifyInput = {
  status: 'active',
  tags: ['one', 'two'],
  filter: { createdAt: { $gte: '2024-01-01' }, owner: { name: 'Dave' } }
}

describe('feathers/qs benchmark', () => {
  for (const [name, query] of queries) {
    test(`parse ${name}`, async ({ bench }) => {
      await bench.compare(
        bench('URLSearchParams', () => new URLSearchParams(query)),
        bench('parse', () => parseQuery(query)),
        RUN_OPTIONS
      )
    })
  }

  test('stringify nested query', async ({ bench }) => {
    await bench.compare(
      bench('URLSearchParams', () => new URLSearchParams({ status: 'active' }).toString()),
      bench('stringify', () => stringifyQuery(stringifyInput)),
      RUN_OPTIONS
    )
  })
})
