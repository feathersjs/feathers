import { assignOwn } from './commons/object.js'

export interface FeathersErrorJSON {
  name: string
  message: string
  code: number
  className: string
  data?: any
  errors?: any
}

export type DynamicError = Error & { [key: string]: any }
export type ErrorMessage = null | string | DynamicError | { [key: string]: any } | any[]

export interface FeathersErrorOptions {
  captureStack?: boolean
}

export class FeathersError extends Error {
  readonly type: string
  readonly code: number
  readonly className: string
  readonly data: any
  readonly errors: any

  constructor(
    err: ErrorMessage,
    name: string,
    code: number,
    className: string,
    _data: any,
    options?: FeathersErrorOptions
  ) {
    let msg = typeof err === 'string' ? err : 'Error'
    let errors: any
    let data: any
    let hasErrors = false
    let hasData = false

    if (Array.isArray(_data)) {
      data = _data
      hasData = true
    } else if (typeof err === 'object' || _data !== undefined) {
      const { message, errors: errorErrors, ...rest } = err !== null && typeof err === 'object' ? err : _data

      msg = message || msg
      errors = errorErrors
      data = rest
      hasErrors = true
      hasData = true
    }

    const stackTraceLimit =
      options?.captureStack === false && typeof Error.stackTraceLimit === 'number'
        ? Error.stackTraceLimit
        : null

    if (stackTraceLimit !== null) {
      Error.stackTraceLimit = 0
    }

    try {
      super(msg)
    } finally {
      if (stackTraceLimit !== null) {
        Error.stackTraceLimit = stackTraceLimit
      }
    }

    this.name = name
    this.code = code
    this.className = className
    this.type = 'FeathersError'

    if (hasErrors) {
      this.errors = errors
    }

    if (hasData) {
      this.data = data
    }
  }

  toJSON() {
    const result: FeathersErrorJSON = {
      name: this.name,
      message: this.message,
      code: this.code,
      className: this.className
    }

    if (this.data !== undefined) {
      result.data = this.data
    }

    if (this.errors !== undefined) {
      result.errors = this.errors
    }

    return result
  }
}

export class BadRequest extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'BadRequest', 400, 'bad-request', data, options)
  }
}

// 401 - Not Authenticated
export class NotAuthenticated extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'NotAuthenticated', 401, 'not-authenticated', data, options)
  }
}

// 402 - Payment Error
export class PaymentError extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'PaymentError', 402, 'payment-error', data, options)
  }
}

// 403 - Forbidden
export class Forbidden extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'Forbidden', 403, 'forbidden', data, options)
  }
}

// 404 - Not Found
export class NotFound extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'NotFound', 404, 'not-found', data, options)
  }
}

// 405 - Method Not Allowed
export class MethodNotAllowed extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'MethodNotAllowed', 405, 'method-not-allowed', data, options)
  }
}

// 406 - Not Acceptable
export class NotAcceptable extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'NotAcceptable', 406, 'not-acceptable', data, options)
  }
}

// 408 - Timeout
export class Timeout extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'Timeout', 408, 'timeout', data, options)
  }
}

// 409 - Conflict
export class Conflict extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'Conflict', 409, 'conflict', data, options)
  }
}

// 410 - Gone
export class Gone extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'Gone', 410, 'gone', data, options)
  }
}

// 411 - Length Required
export class LengthRequired extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'LengthRequired', 411, 'length-required', data, options)
  }
}

// 413 - Payload Too Large
export class PayloadTooLarge extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'PayloadTooLarge', 413, 'payload-too-large', data, options)
  }
}

// 422 Unprocessable
export class Unprocessable extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'Unprocessable', 422, 'unprocessable', data, options)
  }
}

// 429 Too Many Requests
export class TooManyRequests extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'TooManyRequests', 429, 'too-many-requests', data, options)
  }
}

// 500 - General Error
export class GeneralError extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'GeneralError', 500, 'general-error', data, options)
  }
}

// 501 - Not Implemented
export class NotImplemented extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'NotImplemented', 501, 'not-implemented', data, options)
  }
}

// 502 - Bad Gateway
export class BadGateway extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'BadGateway', 502, 'bad-gateway', data, options)
  }
}

// 503 - Unavailable
export class Unavailable extends FeathersError {
  constructor(message?: ErrorMessage, data?: any, options?: FeathersErrorOptions) {
    super(message, 'Unavailable', 503, 'unavailable', data, options)
  }
}

export interface Errors {
  FeathersError: FeathersError
  BadRequest: BadRequest
  NotAuthenticated: NotAuthenticated
  PaymentError: PaymentError
  Forbidden: Forbidden
  NotFound: NotFound
  MethodNotAllowed: MethodNotAllowed
  NotAcceptable: NotAcceptable
  Timeout: Timeout
  Conflict: Conflict
  LengthRequired: LengthRequired
  PayloadTooLarge: PayloadTooLarge
  Unprocessable: Unprocessable
  TooManyRequests: TooManyRequests
  GeneralError: GeneralError
  NotImplemented: NotImplemented
  BadGateway: BadGateway
  Unavailable: Unavailable
  400: BadRequest
  401: NotAuthenticated
  402: PaymentError
  403: Forbidden
  404: NotFound
  405: MethodNotAllowed
  406: NotAcceptable
  408: Timeout
  409: Conflict
  411: LengthRequired
  413: PayloadTooLarge
  422: Unprocessable
  429: TooManyRequests
  500: GeneralError
  501: NotImplemented
  502: BadGateway
  503: Unavailable
}

export const errors = {
  FeathersError,
  BadRequest,
  NotAuthenticated,
  PaymentError,
  Forbidden,
  NotFound,
  MethodNotAllowed,
  NotAcceptable,
  Timeout,
  Conflict,
  LengthRequired,
  PayloadTooLarge,
  Unprocessable,
  TooManyRequests,
  GeneralError,
  NotImplemented,
  BadGateway,
  Unavailable,
  400: BadRequest,
  401: NotAuthenticated,
  402: PaymentError,
  403: Forbidden,
  404: NotFound,
  405: MethodNotAllowed,
  406: NotAcceptable,
  408: Timeout,
  409: Conflict,
  410: Gone,
  411: LengthRequired,
  413: PayloadTooLarge,
  422: Unprocessable,
  429: TooManyRequests,
  500: GeneralError,
  501: NotImplemented,
  502: BadGateway,
  503: Unavailable
}

export function convert(error: any, status?: number) {
  if (!error) {
    return error
  }

  const name = status || error.name
  const FeathersError =
    (typeof name === 'string' || typeof name === 'number') &&
    Object.prototype.hasOwnProperty.call(errors, name)
      ? (errors as any)[name]
      : undefined
  const result =
    typeof FeathersError === 'function'
      ? new FeathersError(error.message, error.data)
      : new Error(error.message || error)

  if (typeof error === 'object') {
    assignOwn(result, error)
  }

  return result
}
