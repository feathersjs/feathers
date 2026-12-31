import { describe, test } from 'vitest'
import { Router } from './router.js'

const RUN_OPTIONS = { time: 500, warmupTime: 100 }

function createRouter() {
  const router = new Router()

  router.insert('/users', 'users')
  router.insert('/users/:id', 'user')
  router.insert('/users/:id/posts', 'user-posts')
  router.insert('/messages/:id', 'message')
  router.insert('/messages/:id/replies/:replyId', 'reply')

  for (let i = 0; i < 100; i++) {
    router.insert(`/api/v1/resources-${i}/items/:itemId`, `resource-${i}`)
  }

  return router
}

const router = createRouter()
const staticRoutes = new Map([
  ['users', 'users'],
  ['messages', 'messages']
])

describe('feathers/router benchmark', () => {
  test('static path', async ({ bench }) => {
    await bench.compare(
      bench('Map.get', () => staticRoutes.get('users')),
      bench('router.lookup', () => router.lookup('/users')),
      RUN_OPTIONS
    )
  })

  test('placeholder path', async ({ bench }) => {
    await bench.compare(
      bench('Map.get', () => staticRoutes.get('users')),
      bench('router.lookup', () => router.lookup('/users/12345')),
      RUN_OPTIONS
    )
  })

  test('nested placeholder path', async ({ bench }) => {
    await bench.compare(
      bench('Map.get', () => staticRoutes.get('messages')),
      bench('router.lookup', () => router.lookup('/messages/abc/replies/def')),
      RUN_OPTIONS
    )
  })

  test('large route table', async ({ bench }) => {
    await bench.compare(
      bench('Map.get', () => staticRoutes.get('users')),
      bench('router.lookup', () => router.lookup('/api/v1/resources-99/items/12345')),
      RUN_OPTIONS
    )
  })

  test('not found', async ({ bench }) => {
    await bench.compare(
      bench('Map.get', () => staticRoutes.get('missing')),
      bench('router.lookup', () => router.lookup('/missing/path/here')),
      RUN_OPTIONS
    )
  })

  test('case insensitive', async ({ bench }) => {
    const caseInsensitive = createRouter()
    caseInsensitive.caseSensitive = false

    await bench.compare(
      bench('case sensitive', () => router.lookup('/api/v1/resources-99/items/12345')),
      bench('case insensitive', () => caseInsensitive.lookup('/API/V1/Resources-99/Items/12345')),
      RUN_OPTIONS
    )
  })
})
