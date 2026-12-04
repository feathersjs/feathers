import { strict as assert } from 'assert'
import { expressFixture, TestOAuthStrategy } from './utils/fixture.js'
import { AuthenticationService } from '@feathersjs/authentication'

describe('@feathersjs/authentication-oauth/strategy security', () => {
  let app: Awaited<ReturnType<typeof expressFixture>>
  let authService: AuthenticationService
  let strategy: TestOAuthStrategy

  before(async () => {
    app = await expressFixture(9779, 5116)
    authService = app.service('authentication')
    strategy = authService.getStrategy('github') as TestOAuthStrategy
  })

  after(async () => {
    await app.teardown()
  })

  describe('open redirect via URL authority injection', () => {
    beforeEach(() => {
      app.get('authentication').oauth.origins = ['https://target.com']
    })

    afterEach(() => {
      delete app.get('authentication').oauth.origins
    })

    it('should reject redirect parameter containing @ character', async () => {
      // Attack: ?redirect=@attacker.com would result in https://target.com@attacker.com
      // which browsers parse as username "target.com" and host "attacker.com"
      await assert.rejects(
        () =>
          strategy.getRedirect(
            { accessToken: 'testing' },
            {
              redirect: '@attacker.com',
              headers: {
                referer: 'https://target.com/login'
              }
            }
          ),
        {
          name: 'NotAuthenticated'
        }
      )
    })

    it('should reject redirect parameter containing // for protocol-relative URLs', async () => {
      // Attack: ?redirect=//attacker.com would result in https://target.com//attacker.com
      // which some parsers might interpret as protocol-relative URL
      await assert.rejects(
        () =>
          strategy.getRedirect(
            { accessToken: 'testing' },
            {
              redirect: '//attacker.com',
              headers: {
                referer: 'https://target.com/login'
              }
            }
          ),
        {
          name: 'NotAuthenticated'
        }
      )
    })

    it('should reject redirect with backslash characters', async () => {
      // Some browsers treat backslash as forward slash
      await assert.rejects(
        () =>
          strategy.getRedirect(
            { accessToken: 'testing' },
            {
              redirect: '\\\\attacker.com',
              headers: {
                referer: 'https://target.com/login'
              }
            }
          ),
        {
          name: 'NotAuthenticated'
        }
      )
    })
  })

  describe('open redirect with a relative oauth.redirect', () => {
    afterEach(() => {
      delete app.get('authentication').oauth.redirect
    })

    it('should reject a redirect parameter that makes a protocol-relative URL', async () => {
      app.get('authentication').oauth.redirect = '/'

      await assert.rejects(
        () => strategy.getRedirect({ accessToken: 'testing' }, { redirect: '/evil.example/steal' }),
        { name: 'NotAuthenticated', message: 'Invalid redirect path.' }
      )
    })

    it('should reject a redirect parameter starting with a backslash', async () => {
      app.get('authentication').oauth.redirect = '/'

      await assert.rejects(
        () => strategy.getRedirect({ accessToken: 'testing' }, { redirect: '\\evil.example/steal' }),
        { name: 'NotAuthenticated', message: 'Invalid redirect path.' }
      )
    })

    it('should reject a protocol-relative redirect hidden by a tab', async () => {
      app.get('authentication').oauth.redirect = '/'

      await assert.rejects(
        () => strategy.getRedirect({ accessToken: 'testing' }, { redirect: '/\t/evil.example' }),
        { name: 'NotAuthenticated', message: 'Invalid redirect path.' }
      )
    })

    it('should reject an error redirect that leaves the origin', async () => {
      app.get('authentication').oauth.redirect = '/'

      await assert.rejects(() => strategy.getRedirect(new Error('failed'), { redirect: '/evil.example' }), {
        name: 'NotAuthenticated',
        message: 'Invalid redirect path.'
      })
    })

    it('should allow same origin redirects', async () => {
      app.get('authentication').oauth.redirect = '/'

      assert.equal(
        await strategy.getRedirect({ accessToken: 'testing' }, { redirect: 'dashboard' }),
        '/dashboard#access_token=testing'
      )
      assert.equal(await strategy.getRedirect({ accessToken: 'testing' }), '/#access_token=testing')

      app.get('authentication').oauth.redirect = '/home'

      assert.equal(
        await strategy.getRedirect({ accessToken: 'testing' }, { redirect: '/hi-there' }),
        '/home/hi-there#access_token=testing'
      )
    })

    it('should reject a protocol-relative redirect with a relative path base', async () => {
      app.get('authentication').oauth.redirect = '/home'

      await assert.rejects(
        () => strategy.getRedirect({ accessToken: 'testing' }, { redirect: '//evil.example' }),
        { name: 'NotAuthenticated', message: 'Invalid redirect path.' }
      )
    })

    it('should validate redirects against a protocol-relative oauth.redirect', async () => {
      app.get('authentication').oauth.redirect = '//app.example.com'

      assert.equal(
        await strategy.getRedirect({ accessToken: 'testing' }, { redirect: '/dashboard' }),
        '//app.example.com/dashboard#access_token=testing'
      )
      await assert.rejects(
        () => strategy.getRedirect({ accessToken: 'testing' }, { redirect: '.evil.example' }),
        { name: 'NotAuthenticated', message: 'Invalid redirect path.' }
      )
    })
  })

  describe('open redirect via domain suffix attack', () => {
    beforeEach(() => {
      app.get('authentication').oauth.origins = ['https://target.com']
    })

    afterEach(() => {
      delete app.get('authentication').oauth.origins
    })

    it('should reject redirect starting with dot (domain suffix attack)', async () => {
      // Attack: ?redirect=.attacker.com -> https://target.com.attacker.com
      await assert.rejects(
        () =>
          strategy.getRedirect(
            { accessToken: 'testing' },
            {
              redirect: '.attacker.com',
              headers: {
                referer: 'https://target.com/login'
              }
            }
          ),
        {
          name: 'NotAuthenticated'
        }
      )
    })

    it('should reject redirect starting with hyphen (domain suffix attack)', async () => {
      // Attack: ?redirect=-attacker.com -> https://target.com-attacker.com
      await assert.rejects(
        () =>
          strategy.getRedirect(
            { accessToken: 'testing' },
            {
              redirect: '-attacker.com',
              headers: {
                referer: 'https://target.com/login'
              }
            }
          ),
        {
          name: 'NotAuthenticated'
        }
      )
    })

    it('should reject redirect with bare domain', async () => {
      // Attack: ?redirect=attacker.com -> https://target.comattacker.com
      await assert.rejects(
        () =>
          strategy.getRedirect(
            { accessToken: 'testing' },
            {
              redirect: 'attacker.com',
              headers: {
                referer: 'https://target.com/login'
              }
            }
          ),
        {
          name: 'NotAuthenticated'
        }
      )
    })

    it('should allow valid relative path redirect', async () => {
      const redirect = await strategy.getRedirect(
        { accessToken: 'testing' },
        {
          redirect: '/dashboard',
          headers: {
            referer: 'https://target.com/login'
          }
        }
      )
      assert.equal(redirect, 'https://target.com/dashboard#access_token=testing')
    })

    it('should allow relative path with query string', async () => {
      const redirect = await strategy.getRedirect(
        { accessToken: 'testing' },
        {
          redirect: '/callback?state=abc',
          headers: {
            referer: 'https://target.com/login'
          }
        }
      )
      assert.ok(redirect!.startsWith('https://target.com/callback?state=abc'))
    })
  })

  describe('origin validation bypass via startsWith', () => {
    beforeEach(() => {
      app.get('authentication').oauth.origins = ['https://target.com']
    })

    afterEach(() => {
      delete app.get('authentication').oauth.origins
    })

    it('should reject referer from domain that shares prefix with allowed origin', async () => {
      // Attack: attacker registers target.com.attacker.com
      // startsWith('https://target.com') would incorrectly return true
      await assert.rejects(
        () =>
          strategy.getRedirect(
            { accessToken: 'testing' },
            {
              headers: {
                referer: 'https://target.com.attacker.com/login'
              }
            }
          ),
        {
          message:
            'Referer origin "https://target.com.attacker.com" is not allowed. ' +
            'Configured origins: https://target.com. ' +
            'Use a full origin (scheme + host + port when non-default). ' +
            'Loopback hosts (localhost, 127.0.0.1, ::1, 0.0.0.0) match any port.'
        }
      )
    })

    it('should reject referer with extra subdomain-like prefix', async () => {
      // Another variant: target.com-evil.attacker.com
      await assert.rejects(
        () =>
          strategy.getRedirect(
            { accessToken: 'testing' },
            {
              headers: {
                referer: 'https://target.com-evil.attacker.com/login'
              }
            }
          ),
        {
          message:
            'Referer origin "https://target.com-evil.attacker.com" is not allowed. ' +
            'Configured origins: https://target.com. ' +
            'Use a full origin (scheme + host + port when non-default). ' +
            'Loopback hosts (localhost, 127.0.0.1, ::1, 0.0.0.0) match any port.'
        }
      )
    })

    it('should accept exact origin match with path', async () => {
      // Legitimate use case should still work
      const redirect = await strategy.getRedirect(
        { accessToken: 'testing' },
        {
          headers: {
            referer: 'https://target.com/some/path'
          }
        }
      )
      assert.equal(redirect, 'https://target.com#access_token=testing')
    })
  })

  describe('loopback origin port matching (#3684)', () => {
    afterEach(() => {
      delete app.get('authentication').oauth.origins
    })

    it('should allow any port on localhost when configured without a port', async () => {
      app.get('authentication').oauth.origins = ['http://localhost']

      const redirect = await strategy.getRedirect(
        { accessToken: 'testing' },
        {
          headers: {
            referer: 'http://localhost:5173/login'
          }
        }
      )

      // Redirect must use the referer port, not the config string
      assert.equal(redirect, 'http://localhost:5173#access_token=testing')
    })

    it('should allow a different loopback port than the configured one', async () => {
      app.get('authentication').oauth.origins = ['http://localhost:3030']

      const redirect = await strategy.getRedirect(
        { accessToken: 'testing' },
        {
          headers: {
            referer: 'http://localhost:3000/app'
          }
        }
      )

      assert.equal(redirect, 'http://localhost:3000#access_token=testing')
    })

    it('should allow any port on 127.0.0.1', async () => {
      app.get('authentication').oauth.origins = ['http://127.0.0.1:8080']

      const redirect = await strategy.getRedirect(
        { accessToken: 'testing' },
        {
          headers: {
            referer: 'http://127.0.0.1:5173/'
          }
        }
      )

      assert.equal(redirect, 'http://127.0.0.1:5173#access_token=testing')
    })

    it('should allow any port on IPv6 loopback', async () => {
      app.get('authentication').oauth.origins = ['http://[::1]']

      const redirect = await strategy.getRedirect(
        { accessToken: 'testing' },
        {
          headers: {
            referer: 'http://[::1]:4173/path'
          }
        }
      )

      assert.equal(redirect, 'http://[::1]:4173#access_token=testing')
    })

    it('should allow any port on 0.0.0.0', async () => {
      app.get('authentication').oauth.origins = ['http://0.0.0.0:3030']

      const redirect = await strategy.getRedirect(
        { accessToken: 'testing' },
        {
          headers: {
            referer: 'http://0.0.0.0:5173/app'
          }
        }
      )

      assert.equal(redirect, 'http://0.0.0.0:5173#access_token=testing')
    })

    it('should not treat localhost and 127.0.0.1 as the same host', async () => {
      app.get('authentication').oauth.origins = ['http://localhost']

      await assert.rejects(
        () =>
          strategy.getRedirect(
            { accessToken: 'testing' },
            {
              headers: {
                referer: 'http://127.0.0.1:3000/login'
              }
            }
          ),
        {
          message:
            'Referer origin "http://127.0.0.1:3000" is not allowed. ' +
            'Configured origins: http://localhost. ' +
            'Use a full origin (scheme + host + port when non-default). ' +
            'Loopback hosts (localhost, 127.0.0.1, ::1, 0.0.0.0) match any port.'
        }
      )
    })

    it('should still require exact port match for non-loopback hosts', async () => {
      app.get('authentication').oauth.origins = ['https://app.example.com']

      await assert.rejects(
        () =>
          strategy.getRedirect(
            { accessToken: 'testing' },
            {
              headers: {
                referer: 'https://app.example.com:8443/login'
              }
            }
          ),
        {
          message:
            'Referer origin "https://app.example.com:8443" is not allowed. ' +
            'Configured origins: https://app.example.com. ' +
            'Use a full origin (scheme + host + port when non-default). ' +
            'Loopback hosts (localhost, 127.0.0.1, ::1, 0.0.0.0) match any port.'
        }
      )
    })

    it('should require matching scheme on loopback', async () => {
      app.get('authentication').oauth.origins = ['https://localhost']

      await assert.rejects(
        () =>
          strategy.getRedirect(
            { accessToken: 'testing' },
            {
              headers: {
                referer: 'http://localhost:3000/login'
              }
            }
          ),
        {
          message:
            'Referer origin "http://localhost:3000" is not allowed. ' +
            'Configured origins: https://localhost. ' +
            'Use a full origin (scheme + host + port when non-default). ' +
            'Loopback hosts (localhost, 127.0.0.1, ::1, 0.0.0.0) match any port.'
        }
      )
    })
  })
})

describe('@feathersjs/authentication-oauth/strategy', () => {
  let app: Awaited<ReturnType<typeof expressFixture>>
  let authService: AuthenticationService
  let strategy: TestOAuthStrategy

  before(async () => {
    app = await expressFixture(9778, 5115)
    authService = app.service('authentication')
    strategy = authService.getStrategy('github') as TestOAuthStrategy
  })

  after(async () => {
    await app.teardown()
  })

  it('initializes, has .entityId and configuration', () => {
    assert.ok(strategy)
    assert.strictEqual(strategy.entityId, 'id')
    assert.ok(strategy.configuration.entity)
  })

  it('reads configuration from the oauth key', () => {
    const testConfigValue = Math.random()
    app.get('authentication').oauth.github.hello = testConfigValue
    assert.strictEqual(strategy.configuration.hello, testConfigValue)
  })

  it('getRedirect', async () => {
    app.get('authentication').oauth.redirect = '/home'

    let redirect = await strategy.getRedirect({ accessToken: 'testing' })
    assert.equal(redirect, '/home#access_token=testing')

    redirect = await strategy.getRedirect(
      { accessToken: 'testing' },
      {
        redirect: '/hi-there'
      }
    )
    assert.strictEqual('/home/hi-there#access_token=testing', redirect)

    redirect = await strategy.getRedirect(
      { accessToken: 'testing' },
      {
        redirect: '/hi-there?'
      }
    )
    assert.equal(redirect, '/home/hi-there?#access_token=testing')

    redirect = await strategy.getRedirect({ accessToken: 'testing' }, { redirect: '?' })
    assert.equal(redirect, '/home?#access_token=testing')

    redirect = await strategy.getRedirect(new Error('something went wrong'), { redirect: '/hi-there?' })
    assert.equal(redirect, '/home/hi-there?#error=something%20went%20wrong')

    redirect = await strategy.getRedirect(new Error('something went wrong'))
    assert.equal(redirect, '/home#error=something%20went%20wrong')

    redirect = await strategy.getRedirect(new Error())
    assert.equal(redirect, '/home#error=OAuth%20Authentication%20not%20successful')

    app.get('authentication').oauth.redirect = '/home?'

    redirect = await strategy.getRedirect({ accessToken: 'testing' })
    assert.equal(redirect, '/home?access_token=testing')

    redirect = await strategy.getRedirect({ accessToken: 'testing' }, { redirect: '/hi-there' })
    assert.equal(redirect, '/home?/hi-there#access_token=testing')

    delete app.get('authentication').oauth.redirect

    redirect = await strategy.getRedirect({ accessToken: 'testing' })
    assert.equal(redirect, null)

    app.get('authentication').oauth.redirect = '/#dashboard'

    redirect = await strategy.getRedirect({ accessToken: 'testing' })
    assert.equal(redirect, '/#dashboard?access_token=testing')
  })

  it('getRedirect with referrer and allowed origins (#2430)', async () => {
    app.get('authentication').oauth.origins = ['https://feathersjs.com', 'https://feathers.cloud']

    let redirect = await strategy.getRedirect(
      { accessToken: 'testing' },
      {
        headers: {
          referer: 'https://feathersjs.com/somewhere'
        }
      }
    )
    assert.equal(redirect, 'https://feathersjs.com#access_token=testing')

    redirect = await strategy.getRedirect({ accessToken: 'testing' }, {})
    assert.equal(redirect, 'https://feathersjs.com#access_token=testing')

    redirect = await strategy.getRedirect(
      { accessToken: 'testing' },
      {
        headers: {
          referer: 'HTTPS://feathers.CLOUD'
        }
      }
    )
    assert.equal(redirect, 'https://feathers.cloud#access_token=testing')

    redirect = await strategy.getRedirect(
      { accessToken: 'testing' },
      {
        redirect: '/home',
        headers: {
          referer: 'https://feathersjs.com/somewhere'
        }
      }
    )
    assert.equal(redirect, 'https://feathersjs.com/home#access_token=testing')

    redirect = await strategy.getRedirect(
      { accessToken: 'testing' },
      {
        redirect: '/home?',
        headers: {
          referer: 'https://feathersjs.com/somewhere'
        }
      }
    )
    assert.equal(redirect, 'https://feathersjs.com/home?#access_token=testing')

    await assert.rejects(
      () =>
        strategy.getRedirect(
          { accessToken: 'testing' },
          {
            headers: {
              referer: 'https://example.com'
            }
          }
        ),
      {
        message:
          'Referer origin "https://example.com" is not allowed. ' +
          'Configured origins: https://feathersjs.com, https://feathers.cloud. ' +
          'Use a full origin (scheme + host + port when non-default). ' +
          'Loopback hosts (localhost, 127.0.0.1, ::1, 0.0.0.0) match any port.'
      }
    )
  })

  describe('authenticate', () => {
    it('with new user', async () => {
      const authResult = await strategy.authenticate(
        {
          strategy: 'test',
          profile: {
            id: 'newEntity'
          }
        },
        {}
      )

      assert.deepEqual(authResult, {
        authentication: { strategy: 'github' },
        user: { githubId: 'newEntity', id: authResult.user.id }
      })
    })

    it('with existing user and already linked strategy', async () => {
      const existingUser = await app.service('users').create({
        githubId: 'existingEntity',
        name: 'David'
      })
      const authResult = await strategy.authenticate(
        {
          strategy: 'test',
          profile: {
            id: 'existingEntity'
          }
        },
        {}
      )

      assert.deepEqual(authResult, {
        authentication: { strategy: 'github' },
        user: existingUser
      })
    })

    it('links user with existing authentication', async () => {
      const user = await app.service('users').create({
        name: 'David'
      })
      const jwt = await authService.createAccessToken(
        {},
        {
          subject: `${user.id}`
        }
      )

      const authResult = await strategy.authenticate(
        {
          strategy: 'test',
          profile: {
            id: 'linkedEntity'
          }
        },
        {
          authentication: {
            strategy: 'jwt',
            accessToken: jwt
          }
        }
      )

      assert.deepEqual(authResult, {
        authentication: { strategy: 'github' },
        user: { id: user.id, name: user.name, githubId: 'linkedEntity' }
      })
    })

    it('rejects a missing profile', async () => {
      await assert.rejects(() => strategy.authenticate({ strategy: 'test' }, {}), {
        name: 'NotAuthenticated',
        message: 'Could not get oAuth profile'
      })
    })

    it('rejects a profile with an error', async () => {
      await assert.rejects(
        () =>
          strategy.authenticate(
            {
              strategy: 'test',
              profile: { error: { message: 'Bad credentials' } }
            },
            {}
          ),
        {
          name: 'NotAuthenticated',
          message: 'Could not get oAuth profile'
        }
      )
    })

    it('rejects a profile without an id and does not return an existing user', async () => {
      await app.service('users').create({ name: 'Victim' })

      await assert.rejects(
        () =>
          strategy.authenticate(
            {
              strategy: 'test',
              profile: { name: 'No id' }
            },
            {}
          ),
        {
          name: 'NotAuthenticated',
          message: 'oAuth profile has no id'
        }
      )
    })

    it('rejects an entity query with undefined values', async () => {
      const original = strategy.getEntityQuery

      strategy.getEntityQuery = async (profile) => ({ email: profile.email })

      try {
        await assert.rejects(() => strategy.findEntity({ id: 'someone' }, {}), {
          name: 'NotAuthenticated',
          message: 'Invalid oAuth entity query'
        })
      } finally {
        strategy.getEntityQuery = original
      }
    })

    it('rejects an empty entity query but allows null values', async () => {
      const original = strategy.getEntityQuery

      try {
        strategy.getEntityQuery = async () => ({})
        await assert.rejects(() => strategy.findEntity({ id: 'someone' }, {}), {
          name: 'NotAuthenticated',
          message: 'Invalid oAuth entity query'
        })

        strategy.getEntityQuery = async (profile) => ({ githubId: profile.id, deletedAt: null })
        assert.equal(await strategy.findEntity({ id: 'nobody' }, {}), null)
      } finally {
        strategy.getEntityQuery = original
      }
    })

    it('rejects a profile with a null id', async () => {
      await assert.rejects(() => strategy.findEntity({ id: null as any }, {}), {
        name: 'NotAuthenticated',
        message: 'oAuth profile has no id'
      })
    })
  })
})
