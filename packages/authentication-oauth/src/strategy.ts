import type {
  AuthenticationRequest,
  AuthenticationResult,
  AuthenticationParams
} from '@feathersjs/authentication'
import { AuthenticationBaseStrategy } from '@feathersjs/authentication'
import type { Params } from '@feathersjs/feathers'
import { NotAuthenticated } from '@feathersjs/errors'
import { createDebug, _ } from '@feathersjs/commons'
import qs from 'qs'
import { getGrantConfig } from './utils.js'

const debug = createDebug('@feathersjs/authentication-oauth/strategy')

// Local machine addresses: match any port when scheme + host are allowlisted.
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0'])

/** Strip IPv6 brackets so `[::1]` and `::1` compare the same. */
function normalizeHostname(hostname: string) {
  return hostname.toLowerCase().replace(/^\[|\]$/g, '')
}

function isLoopbackHost(hostname: string) {
  return LOOPBACK_HOSTS.has(normalizeHostname(hostname))
}

/**
 * Match key for origin allowlisting.
 * Non-loopback hosts use the full WHATWG origin (scheme + host + port).
 * Loopback hosts drop the port so local frontends on any port can match a single allowlist entry.
 */
function originMatchKey(value: string) {
  const url = new URL(value)
  const host = normalizeHostname(url.hostname)

  if (isLoopbackHost(host)) {
    return `${url.protocol}//${host}`
  }

  return url.origin.toLowerCase()
}

function isOriginAllowed(refererOrigin: string, configured: string) {
  try {
    return originMatchKey(refererOrigin) === originMatchKey(configured)
  } catch {
    return false
  }
}

function originNotAllowedMessage(refererOrigin: string, origins: string[]) {
  return (
    `Referer origin "${refererOrigin}" is not allowed. ` +
    `Configured origins: ${origins.join(', ')}. ` +
    `Use a full origin (scheme + host + port when non-default). ` +
    `Loopback hosts (localhost, 127.0.0.1, ::1, 0.0.0.0) match any port.`
  )
}

// Relative redirects are checked against a placeholder origin that can never be a real host
const RELATIVE_ORIGIN = 'http://feathers.invalid'

/**
 * Validates that appending a user-supplied path to a base URL does not change the origin.
 * Uses both URL resolution and string concatenation checks to catch all open redirect vectors:
 * authority injection (@), protocol-relative (//), backslash, and domain suffix attacks.
 * A relative base URL (e.g. `/`) is resolved against a placeholder origin and checked the same way.
 *
 * @throws NotAuthenticated if the redirect path would change the URL origin
 */
function validateRedirectOrigin(baseUrl: string, redirectPath: string) {
  try {
    // A relative baseUrl is checked too, since '/' + '/evil.com' is //evil.com
    const base = new URL(baseUrl, RELATIVE_ORIGIN)
    const allowedOrigin = base.origin

    // URL resolution catches protocol-relative (//) and backslash attacks
    // e.g. new URL('//attacker.com', 'https://target.com') → https://attacker.com
    const resolvedUrl = new URL(redirectPath, base)

    if (resolvedUrl.origin !== allowedOrigin) {
      throw new NotAuthenticated('Invalid redirect path.')
    }

    // String concatenation check catches domain suffix attacks
    // e.g. 'https://target.com' + '.evil.com' → https://target.com.evil.com
    const concatenatedUrl = new URL(`${baseUrl}${redirectPath}`, RELATIVE_ORIGIN)

    if (concatenatedUrl.origin !== allowedOrigin) {
      throw new NotAuthenticated('Invalid redirect path.')
    }
  } catch (error: any) {
    if (error instanceof NotAuthenticated) throw error
    throw new NotAuthenticated('Invalid redirect path.')
  }
}

export interface OAuthProfile {
  id?: string | number
  [key: string]: any
}

export class OAuthStrategy extends AuthenticationBaseStrategy {
  get configuration() {
    const { entity, service, entityId, oauth } = this.authentication.configuration
    const config = oauth[this.name] as any

    return {
      entity,
      service,
      entityId,
      ...config
    }
  }

  get entityId(): string {
    const { entityService } = this

    return this.configuration.entityId || (entityService && (entityService as any).id)
  }

  async getEntityQuery(profile: OAuthProfile, _params: Params) {
    const id = profile.sub || profile.id

    if (id === undefined || id === null) {
      throw new NotAuthenticated('oAuth profile has no id')
    }

    return {
      [`${this.name}Id`]: id
    }
  }

  async getEntityData(profile: OAuthProfile, _existingEntity: any, _params: Params) {
    return {
      [`${this.name}Id`]: profile.sub || profile.id
    }
  }

  async getProfile(data: AuthenticationRequest, _params: Params) {
    if (!data.profile || data.profile.error) {
      throw new NotAuthenticated('Could not get oAuth profile')
    }

    return data.profile
  }

  async getCurrentEntity(params: Params) {
    const { authentication } = params
    const { entity } = this.configuration

    if (authentication && authentication.strategy) {
      debug('getCurrentEntity with authentication', authentication)

      const { strategy } = authentication
      const authResult = await this.authentication.authenticate(authentication, params, strategy)

      return authResult[entity]
    }

    return null
  }

  async getAllowedOrigin(params?: Params) {
    const { redirect, origins = this.app.get('origins') } = this.authentication.configuration.oauth

    if (Array.isArray(origins)) {
      const referer = params?.headers?.referer || origins[0]

      // Parse the referer to get its origin for proper comparison
      let refererOrigin: string
      try {
        refererOrigin = new URL(referer).origin
      } catch {
        throw new NotAuthenticated(
          `Invalid referer "${referer}". Expected an absolute URL (e.g. http://localhost:3000).`
        )
      }

      // Exact origin match; loopback hosts also match any port (see originMatchKey).
      // Always return the referer origin so redirects use the port the client came from.
      const allowedOrigin = origins.find((current) => isOriginAllowed(refererOrigin, current))

      if (!allowedOrigin) {
        throw new NotAuthenticated(originNotAllowedMessage(refererOrigin, origins))
      }

      return refererOrigin
    }

    return redirect
  }

  /**
   * Account linking with a `feathers_token` must be started from the app (the request host, the
   * configured oAuth origin or an allowed origin), since anyone can send a link with their own token.
   * Override to allow linking from clients that send no referer.
   *
   * @throws NotAuthenticated if the referer is missing or not an allowed origin
   */
  async validateLink(params: Params) {
    const { redirect, origins = this.app.get('origins') } = this.authentication.configuration.oauth
    const { referer, host } = params.headers || {}
    const allowed = Array.isArray(origins) ? origins : redirect ? [redirect] : []
    const { origin } = getGrantConfig(this.authentication as any).defaults
    let url: URL

    try {
      url = new URL(referer)
    } catch {
      throw new NotAuthenticated('Account linking must be started from an allowed origin.')
    }

    if (
      url.host !== host &&
      !isOriginAllowed(url.origin, origin) &&
      !allowed.some((current: string) => isOriginAllowed(url.origin, current))
    ) {
      throw new NotAuthenticated('Account linking must be started from an allowed origin.')
    }
  }

  async getRedirect(
    data: AuthenticationResult | Error,
    params?: AuthenticationParams
  ): Promise<string | null> {
    const queryRedirect = (params && params.redirect) || ''
    const redirect = await this.getAllowedOrigin(params)

    if (!redirect) {
      return null
    }

    if (queryRedirect) {
      validateRedirectOrigin(redirect, queryRedirect)
    }

    const redirectUrl = `${redirect}${queryRedirect}`
    // Only the configured redirect can put the token in the query string, a client supplied redirect can not
    const separator = redirect.endsWith('?') && !queryRedirect ? '' : redirect.indexOf('#') !== -1 ? '?' : '#'
    const authResult: AuthenticationResult = data
    const query = authResult.accessToken
      ? { access_token: authResult.accessToken }
      : { error: data.message || 'OAuth Authentication not successful' }

    return `${redirectUrl}${separator}${qs.stringify(query)}`
  }

  async findEntity(profile: OAuthProfile, params: Params) {
    const query = await this.getEntityQuery(profile, params)
    const values = Object.values(query)

    // Adapters drop undefined values, so an empty or undefined query returns any entity
    if (!values.length || values.includes(undefined)) {
      throw new NotAuthenticated('Invalid oAuth entity query')
    }

    debug('findEntity with query', query)

    const result = await this.entityService.find({
      ...params,
      query
    })
    const [entity = null] = result.data ? result.data : result

    debug('findEntity returning', entity)

    return entity
  }

  async createEntity(profile: OAuthProfile, params: Params) {
    const data = await this.getEntityData(profile, null, params)

    debug('createEntity with data', data)

    return this.entityService.create(data, _.omit(params, 'query'))
  }

  async updateEntity(entity: any, profile: OAuthProfile, params: Params) {
    const id = entity[this.entityId]
    const data = await this.getEntityData(profile, entity, params)

    debug(`updateEntity with id ${id} and data`, data)

    return this.entityService.patch(id, data, _.omit(params, 'query'))
  }

  async getEntity(result: any, params: Params) {
    const { entityService } = this
    const { entityId = (entityService as any).id, entity } = this.configuration

    if (!entityId || result[entityId] === undefined) {
      throw new NotAuthenticated('Could not get oAuth entity')
    }

    if (!params.provider) {
      return result
    }

    return entityService.get(result[entityId], {
      ..._.omit(params, 'query'),
      [entity]: result
    })
  }

  async authenticate(authentication: AuthenticationRequest, originalParams: AuthenticationParams) {
    const entity: string = this.configuration.entity
    const { provider, ...params } = originalParams
    const profile = await this.getProfile(authentication, params)
    const existingEntity = (await this.findEntity(profile, params)) || (await this.getCurrentEntity(params))

    debug('authenticate with (existing) entity', existingEntity)

    const authEntity = !existingEntity
      ? await this.createEntity(profile, params)
      : await this.updateEntity(existingEntity, profile, params)

    return {
      authentication: { strategy: this.name },
      [entity]: await this.getEntity(authEntity, originalParams)
    }
  }
}
