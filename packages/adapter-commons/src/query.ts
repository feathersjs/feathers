import { _ } from '@feathersjs/commons'
import { BadRequest } from '@feathersjs/errors'
import { Query } from '@feathersjs/feathers'
import { FilterQueryOptions, FilterSettings, PaginationParams } from './declarations'

const parse = (value: any) => (typeof value !== 'undefined' ? parseInt(value, 10) : value)

export const isPlainObject = (value: any) => {
  if (!_.isObject(value)) {
    return false
  }

  const prototype = Object.getPrototypeOf(value)

  return prototype === Object.prototype || prototype === null
}

// `$where` runs JavaScript in some query matchers and databases, so it is never allowed
export const hasWhere = (query: unknown, seen = new WeakSet<object>()): boolean => {
  if (query === null || typeof query !== 'object') {
    return false
  }

  if (seen.has(query)) {
    return false
  }

  seen.add(query)

  if (Object.prototype.hasOwnProperty.call(query, '$where')) {
    return true
  }

  if (
    ArrayBuffer.isView(query) ||
    query instanceof ArrayBuffer ||
    query instanceof Date ||
    query instanceof RegExp ||
    query instanceof Map ||
    query instanceof Set
  ) {
    return false
  }

  return Object.keys(query).some((key) => hasWhere((query as any)[key], seen))
}

const validateQueryProperty = (query: any, operators: string[] = []): Query => {
  if (Array.isArray(query)) {
    return query.map((value) => validateQueryProperty(value, operators))
  }

  if (!isPlainObject(query)) {
    return query
  }

  for (const key of Object.keys(query)) {
    if (key === '$where' || (key.startsWith('$') && !operators.includes(key))) {
      throw new BadRequest(`Invalid query parameter ${key}`, query)
    }

    query[key] = validateQueryProperty(query[key], operators)
  }

  return {
    ...query
  }
}

const getFilters = (query: Query, settings: FilterQueryOptions) => {
  const filterNames = Object.keys(settings.filters)

  return filterNames.reduce(
    (current, key) => {
      const queryValue = query[key]
      const filter = settings.filters[key]

      if (filter) {
        const value = typeof filter === 'function' ? filter(queryValue, settings) : queryValue

        if (value !== undefined) {
          current[key] = value
        }
      }

      return current
    },
    {} as { [key: string]: any }
  )
}

const getQuery = (query: Query, settings: FilterQueryOptions) => {
  const keys = Object.keys(query).concat(Object.getOwnPropertySymbols(query) as any as string[])

  return keys.reduce((result, key) => {
    if (key === '$where') {
      throw new BadRequest(`Invalid query parameter ${key}`, query)
    }

    if (typeof key === 'string' && key.startsWith('$')) {
      if (settings.filters[key] === undefined) {
        throw new BadRequest(`Invalid filter value ${key}`)
      }
    } else {
      result[key] = validateQueryProperty(query[key], settings.operators)
    }

    return result
  }, {} as Query)
}

/**
 * Returns the converted `$limit` value based on the `paginate` configuration.
 * @param _limit The limit value
 * @param paginate The pagination options
 * @returns The converted $limit value
 */
export const getLimit = (_limit: any, paginate?: PaginationParams) => {
  const limit = parse(_limit)

  if (paginate && (paginate.default || paginate.max)) {
    const base = paginate.default || 0
    const lower = typeof limit === 'number' && !isNaN(limit) && limit >= 0 ? limit : base
    const upper = typeof paginate.max === 'number' ? paginate.max : Number.MAX_VALUE

    return Math.min(lower, upper)
  }

  return limit
}

export const OPERATORS = ['$in', '$nin', '$lt', '$lte', '$gt', '$gte', '$ne', '$or']

export const FILTERS: FilterSettings = {
  $skip: (value: any) => parse(value),
  $sort: (sort: any, { operators }: FilterQueryOptions): { [key: string]: any } => {
    if (typeof sort !== 'object' || Array.isArray(sort)) {
      return sort
    }

    return Object.keys(sort).reduce(
      (result, key) => {
        result[key] =
          typeof sort[key] === 'object' && sort[key] !== null
            ? validateQueryProperty(sort[key], operators)
            : parse(sort[key])

        return result
      },
      {} as { [key: string]: any }
    )
  },
  $limit: (_limit: any, { paginate }: FilterQueryOptions) => getLimit(_limit, paginate),
  $select: (select: any, { operators }: FilterQueryOptions) => {
    if (Array.isArray(select)) {
      return select.map((current) => `${current}`)
    }

    return validateQueryProperty(select, operators)
  },
  $or: (or: any, { operators }: FilterQueryOptions) => {
    if (Array.isArray(or)) {
      return or.map((current) => validateQueryProperty(current, operators))
    }

    return validateQueryProperty(or, operators)
  },
  $and: (and: any, { operators }: FilterQueryOptions) => {
    if (Array.isArray(and)) {
      return and.map((current) => validateQueryProperty(current, operators))
    }

    return validateQueryProperty(and, operators)
  }
}

/**
 * Converts Feathers special query parameters and pagination settings
 * and returns them separately as `filters` and the rest of the query
 * as `query`. `options` also gets passed the pagination settings and
 * a list of additional `operators` to allow when querying properties.
 *
 * @param query The initial query
 * @param options Options for filtering the query
 * @returns An object with `query` which contains the query without `filters`
 * and `filters` which contains the converted values for each filter.
 */
export function filterQuery(_query: Query, options: FilterQueryOptions = {}) {
  if (hasWhere(_query)) {
    throw new BadRequest('Invalid query parameter $where')
  }

  const query = _query || {}
  const settings = {
    ...options,
    filters: {
      ...FILTERS,
      ...options.filters
    },
    operators: OPERATORS.concat(options.operators || [])
  }

  return {
    filters: getFilters(query, settings),
    query: getQuery(query, settings)
  }
}
