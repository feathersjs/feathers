import { ObjectId } from 'mongodb'

export type ObjectIdParam = string | number | ObjectId

export type IdQueryObject<T> = {
  $in?: T[]
  $nin?: T[]
  $ne?: T
  $gt?: T
  $gte?: T
  $lt?: T
  $lte?: T
}

const LIST_OPERATORS = ['$in', '$nin']
const VALUE_OPERATORS = ['$ne', '$gt', '$gte', '$lt', '$lte']

// `new ObjectId(null)` and `new ObjectId(undefined)` generate a new random id
const toObjectId = (value: ObjectIdParam) =>
  value === null || value === undefined
    ? (value as null)
    : new ObjectId(typeof value === 'number' ? String(value) : value)

export async function resolveObjectId(value: ObjectIdParam) {
  return toObjectId(value)
}

export async function resolveQueryObjectId(
  value: IdQueryObject<ObjectIdParam>
): Promise<IdQueryObject<ObjectId>>
export async function resolveQueryObjectId(value: ObjectIdParam): Promise<ObjectId>
export async function resolveQueryObjectId(value: ObjectIdParam | IdQueryObject<ObjectIdParam>) {
  if (!value) {
    return value === null ? null : undefined
  }

  if (typeof value === 'string' || typeof value === 'number' || value instanceof ObjectId) {
    return toObjectId(value)
  }

  const convertedObject: any = { ...value }

  for (const key of LIST_OPERATORS) {
    if (Array.isArray(convertedObject[key])) {
      convertedObject[key] = convertedObject[key].map(toObjectId)
    }
  }

  for (const key of VALUE_OPERATORS) {
    if (convertedObject[key] !== undefined) {
      convertedObject[key] = toObjectId(convertedObject[key])
    }
  }

  return convertedObject as IdQueryObject<ObjectId>
}

const isObjectId = (value: any): value is ObjectId => {
  if (value == null || typeof value !== 'object') {
    return false
  }

  if (value instanceof ObjectId) {
    return true
  }

  // Another mongodb/bson copy of ObjectId (instanceof fails across duplicates).
  // Reject plain JSON such as `{ _bsontype: 'ObjectId' }`.
  return (
    value._bsontype === 'ObjectId' && value.constructor !== Object && typeof value.toHexString === 'function'
  )
}

export const keywordObjectId = {
  keyword: 'objectid',
  modifying: true,
  compile(schemaVal: boolean) {
    if (!schemaVal) return () => true

    return function (value: any, obj: any) {
      if (isObjectId(value)) {
        return true
      }

      if (typeof value !== 'string') {
        return false
      }

      const { parentData, parentDataProperty } = obj
      try {
        parentData[parentDataProperty] = new ObjectId(value)
        return true
      } catch (error) {
        return false
      }
    }
  }
} as const
