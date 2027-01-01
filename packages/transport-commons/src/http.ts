import { MethodNotAllowed } from '@feathersjs/errors/lib'
import { HookContext, NullableId, Params } from '@feathersjs/feathers'
import encodeUrl from 'encodeurl'

export const METHOD_HEADER = 'x-service-method'

export interface ServiceParams {
  id: NullableId
  data: any
  params: Params
}

export const statusCodes = {
  created: 201,
  noContent: 204,
  methodNotAllowed: 405,
  success: 200,
  seeOther: 303
}

export const knownMethods: { [key: string]: string } = {
  post: 'create',
  patch: 'patch',
  put: 'update',
  delete: 'remove'
}

export function getServiceMethod(_httpMethod: string, id: unknown, headerOverride?: string) {
  const httpMethod = _httpMethod.toLowerCase()

  if (httpMethod === 'post' && headerOverride) {
    return headerOverride
  }

  const mappedMethod = knownMethods[httpMethod]

  if (mappedMethod) {
    return mappedMethod
  }

  // HEAD is semantically a GET without a body (RFC 9110). Map it the same
  // way so Express/Koa REST endpoints do not 405/500 on HEAD probes.
  // QUERY is a safe, idempotent GET that carries the query in the request body.
  if (httpMethod === 'get' || httpMethod === 'head' || httpMethod === 'query') {
    return id === null ? 'find' : 'get'
  }

  throw new MethodNotAllowed(`Method ${_httpMethod} not allowed`)
}

/**
 * Returns the query for a request. For the HTTP `QUERY` method the query is
 * sent in the (parsed) request body and merged over the URL query string so
 * that value types like numbers and booleans are preserved. For all other
 * methods the URL query is returned as is.
 */
export function getQuery(httpMethod: string, urlQuery: any, body: any) {
  const isQuery = httpMethod.toLowerCase() === 'query'
  const hasObjectBody = body !== null && typeof body === 'object' && !Array.isArray(body)

  return isQuery && hasObjectBody ? { ...urlQuery, ...body } : urlQuery
}

export const argumentsFor = {
  get: ({ id, params }: ServiceParams) => [id, params],
  find: ({ params }: ServiceParams) => [params],
  create: ({ data, params }: ServiceParams) => [data, params],
  update: ({ id, data, params }: ServiceParams) => [id, data, params],
  patch: ({ id, data, params }: ServiceParams) => [id, data, params],
  remove: ({ id, params }: ServiceParams) => [id, params],
  default: ({ data, params }: ServiceParams) => [data, params]
}

export function getStatusCode(context: HookContext, body: any, location: string | string[]) {
  const { http = {} } = context

  if (http.status) {
    return http.status
  }

  if (location !== undefined) {
    return statusCodes.seeOther
  }

  // `false` and `0` are valid results, a 204 would drop them from the response
  if (body === undefined || body === null || body === '') {
    return statusCodes.noContent
  }

  if (context.method === 'create') {
    return statusCodes.created
  }

  return statusCodes.success
}

export function getResponse(context: HookContext) {
  const { http = {} } = context
  const body = context.dispatch !== undefined ? context.dispatch : context.result

  let headers = http.headers || {}
  let location = headers.Location

  if (http.location !== undefined) {
    location = encodeUrl(http.location)
    headers = { ...headers, Location: location }
  }

  const status = getStatusCode(context, body, location)

  return { status, headers, body }
}
