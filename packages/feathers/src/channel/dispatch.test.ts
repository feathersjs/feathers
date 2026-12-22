import { describe, it, beforeEach } from 'vitest'
import assert from 'assert'
import { feathers, Application, HookContext } from '../index.js'
import { Channel } from './base.js'
import { CombinedChannel } from './combined.js'

class TestService {
  events = ['foo']

  async create(payload: any) {
    return payload
  }
}

describe('app.publish', () => {
  let app: Application

  beforeEach(() => {
    app = feathers()
  })

  it('throws an error if service does not send the event', () => {
    try {
      app.use('/test', {
        create(data: any) {
          return Promise.resolve(data)
        }
      })

      app.service('test').registerPublisher('created', function () {})
      app.service('test').registerPublisher('bla', function () {})
      assert.ok(false, 'Should never get here')
    } catch (e: any) {
      assert.strictEqual(e.message, "'bla' is not a valid service event")
    }
  })

  describe('registration and `dispatch` event', () => {
    const c1 = { id: 1, test: true }
    const c2 = { id: 2, test: true }
    const data = { message: 'This is a test' }

    beforeEach(() => {
      app.use('/test', new TestService())
    })

    it('error in publisher is handled gracefully (#1707)', async () => {
      app.service('test').publish('created', () => {
        throw new Error('Something went wrong')
      })

      try {
        await app.service('test').create({ message: 'something' })
      } catch (_error: any) {
        assert.fail('Should never get here')
      }
    })

    it('simple event registration and dispatching', async () => {
      app.channel('testing').join(c1)

      app.service('test').registerPublisher('created', () => app.channel('testing'))

      const publishPromise = new Promise<void>((resolve, reject) => {
        app.once('publish', (event: string, channel: Channel, hook: HookContext) => {
          try {
            assert.strictEqual(event, 'created')
            assert.strictEqual(hook.path, 'test')
            assert.deepStrictEqual(hook.result, data)
            assert.deepStrictEqual(channel.connections, [c1])
            resolve()
          } catch (error: any) {
            reject(error)
          }
        })
      })

      await app.service('test').create(data)
      await publishPromise
    })

    it('app and global level dispatching and precedence', async () => {
      app.channel('testing').join(c1)
      app.channel('other').join(c2)

      app.registerPublisher('created', () => app.channel('testing'))
      app.registerPublisher(() => app.channel('other'))

      const publishPromise = new Promise<void>((resolve) => {
        app.once('publish', (_event: string, channel: Channel) => {
          assert.ok(channel.connections.indexOf(c1) !== -1)
          resolve()
        })
      })

      await app.service('test').create(data)
      await publishPromise
    })

    it('does not keep empty channels created by a publisher', async () => {
      app.channel('existing')
      app.channel('joined').join(c1)
      app
        .service('test')
        .publish((data: any) => [
          app.channel('existing'),
          app.channel('joined'),
          app.channel(`rooms/${data.id}`).send({}),
          app.channel(`users/${data.id}`, 'admins')
        ])

      const published: Channel[] = []

      app.on('publish', (_event: string, channel: Channel) => published.push(channel))

      for (let id = 0; id < 5; id++) {
        await app.service('test').create({ id })
      }

      await new Promise((resolve) => setTimeout(resolve, 10))
      assert.strictEqual(published.length, 5)
      assert.deepStrictEqual(app.channels, ['existing', 'joined'])
    })

    it('promise event dispatching', async () => {
      app.channel('testing').join(c1)
      app.channel('othertest').join(c2)

      app
        .service('test')
        .registerPublisher(
          'created',
          () => new Promise((resolve) => setTimeout(() => resolve(app.channel('testing')), 50))
        )
      app
        .service('test')
        .registerPublisher(
          'created',
          () => new Promise((resolve) => setTimeout(() => resolve(app.channel('testing', 'othertest')), 100))
        )

      const publishPromise = new Promise<void>((resolve) => {
        app.once('publish', (_event: string, channel: Channel, hook: HookContext) => {
          assert.deepStrictEqual(hook.result, data)
          assert.deepStrictEqual(channel.connections, [c1, c2])
          resolve()
        })
      })

      await app.service('test').create(data)
      await publishPromise
    })

    it('custom event dispatching', async () => {
      const eventData = { testing: true }

      app.channel('testing').join(c1)
      app.channel('othertest').join(c2)

      app.service('test').registerPublisher('foo', () => app.channel('testing'))

      const publishPromise = new Promise<void>((resolve) => {
        app.once('publish', (event: string, channel: Channel, hook: HookContext) => {
          assert.strictEqual(event, 'foo')
          assert.deepStrictEqual(hook, {
            app,
            path: 'test',
            service: app.service('test'),
            result: eventData
          })
          assert.deepStrictEqual(channel.connections, [c1])
          resolve()
        })
      })

      app.service('test').emit('foo', eventData)
      await publishPromise
    })

    it('does not sent `dispatch` event if there are no dispatchers', async () => {
      const publishPromise = new Promise<void>((resolve, reject) => {
        app.once('publish', () => reject(new Error('Should never get here')))

        // Set a timeout to resolve the promise if no publish event occurs
        setTimeout(resolve, 100)
      })

      await app.service('test').create(data)
      await publishPromise
    })

    it('does not send `dispatch` event if there are no connections', async () => {
      app.service('test').registerPublisher('created', () => app.channel('dummy'))

      const publishPromise = new Promise<void>((resolve, reject) => {
        app.once('publish', () => reject(new Error('Should never get here')))

        // Set a timeout to resolve the promise if no publish event occurs
        setTimeout(resolve, 100)
      })

      await app.service('test').create(data)
      await publishPromise
    })

    it('dispatcher returning an array of channels', async () => {
      app.channel('testing').join(c1)
      app.channel('othertest').join(c2)

      app
        .service('test')
        .registerPublisher('created', () => [app.channel('testing'), app.channel('othertest')])

      const publishPromise = new Promise<void>((resolve) => {
        app.once('publish', (_event: string, channel: Channel, hook: HookContext) => {
          assert.deepStrictEqual(hook.result, data)
          assert.deepStrictEqual(channel.connections, [c1, c2])
          resolve()
        })
      })

      await app.service('test').create(data)
      await publishPromise
    })

    it('dispatcher can send data', async () => {
      const c1data = { channel: 'testing' }

      app.channel('testing').join(c1)
      app.channel('othertest').join(c2)

      app
        .service('test')
        .registerPublisher('created', () => [app.channel('testing').send(c1data), app.channel('othertest')])

      const publishPromise = new Promise<void>((resolve) => {
        app.once('publish', (_event: string, channel: CombinedChannel, hook: HookContext) => {
          assert.deepStrictEqual(hook.result, data)
          assert.deepStrictEqual(channel.dataFor(c1), c1data)
          assert.ok(channel.dataFor(c2) === null)
          assert.deepStrictEqual(channel.connections, [c1, c2])
          resolve()
        })
      })

      await app.service('test').create(data)
      await publishPromise
    })

    it('publisher precedence and preventing publishing', async () => {
      app.channel('test').join(c1)

      app.registerPublisher(() => app.channel('test'))
      app.service('test').registerPublisher('created', (): null => null)

      const publishPromise = new Promise<void>((resolve, reject) => {
        app.once('publish', () => reject(new Error('Should never get here')))

        // Set a timeout to resolve the promise if no publish event occurs
        setTimeout(resolve, 100)
      })

      await app.service('test').create(data)
      await publishPromise
    })

    it('data of first channel has precedence', async () => {
      const sendData = { test: true }

      app.channel('testing').join(c1)
      app.channel('othertest').join(c1)

      app.service('test').registerPublisher('created', () => {
        return [app.channel('testing'), app.channel('othertest').send(sendData)]
      })

      const publishPromise = new Promise<void>((resolve) => {
        app.once('publish', (_event: string, channel: CombinedChannel) => {
          assert.strictEqual(channel.dataFor(c1), null)
          assert.deepStrictEqual(channel.connections, [c1])
          resolve()
        })
      })

      await app.service('test').create(data)
      await publishPromise
    })
  })
})
