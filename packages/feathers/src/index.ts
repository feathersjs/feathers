import {
  Feathers as CoreFeathers,
  defaultServiceMethods,
  hookMixin as coreHookMixin,
  type Application,
  type FeathersService,
  type Service,
  type ServiceInterface,
  type ServiceOptions
} from 'feathers'
import { stripSlashes } from 'feathers/commons'

export * from 'feathers'

// Checks for an own (not inherited) property, also on objects that shadow
// or lack `hasOwnProperty`
const hasOwn = (target: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(target, key)

// Sets an own, enumerable property. Unlike assignment, this stores keys like
// `__proto__` as a plain key instead of changing the object's prototype
const setOwn = <T extends object>(target: T, key: PropertyKey, value: unknown): T =>
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true })

export interface LookupData {
  params: { [key: string]: string }
}

export interface LookupResult<T> extends LookupData {
  data?: T
}

export class RouteNode<T = any> {
  data?: T
  // Null prototype so path segments like `toString` or `__proto__`
  // never resolve to inherited Object.prototype members
  children: { [key: string]: RouteNode } = Object.create(null)
  placeholders: RouteNode[] = []

  constructor(
    public name: string,
    public depth: number
  ) {}

  get hasChildren() {
    return Object.keys(this.children).length !== 0 || this.placeholders.length !== 0
  }

  get isEmpty() {
    return this.data === undefined && !this.hasChildren
  }

  insert(path: string[], data: T): RouteNode<T> {
    if (this.depth === path.length) {
      if (this.data !== undefined) {
        throw new Error(`Path ${path.join('/')} already exists`)
      }

      this.data = data
      return this
    }

    const current = path[this.depth]
    const nextDepth = this.depth + 1

    if (current.startsWith(':')) {
      // Insert a placeholder node like /messages/:id
      const placeholderName = current.substring(1)
      let placeholder = this.placeholders.find((p) => p.name === placeholderName)

      if (!placeholder) {
        placeholder = new RouteNode(placeholderName, nextDepth)
        this.placeholders.push(placeholder)
      }

      return placeholder.insert(path, data)
    }

    const child = this.children[current] || new RouteNode(current, nextDepth)

    if (!hasOwn(this.children, current)) {
      setOwn(this.children, current, child)
    } else {
      this.children[current] = child
    }

    return child.insert(path, data)
  }

  remove(path: string[]) {
    if (path.length === this.depth) {
      delete this.data
      return
    }

    const current = path[this.depth]

    if (current.startsWith(':')) {
      const placeholderName = current.substring(1)
      const placeholder = this.placeholders.find((p) => p.name === placeholderName)

      if (placeholder) {
        placeholder.remove(path)

        // Other routes can share this placeholder, only drop it if it is unused
        if (placeholder.isEmpty) {
          this.placeholders = this.placeholders.filter((p) => p !== placeholder)
        }
      }
    } else if (hasOwn(this.children, current)) {
      const child = this.children[current]

      child.remove(path)

      if (child.isEmpty) {
        delete this.children[current]
      }
    }
  }

  lookup(path: string[], info: LookupData): LookupResult<T> | null {
    if (path.length === this.depth) {
      return this.data === undefined
        ? null
        : {
            ...info,
            data: this.data
          }
    }

    const current = path[this.depth]
    const child = hasOwn(this.children, current) ? this.children[current] : undefined

    if (child) {
      const lookup = child.lookup(path, info)

      if (lookup !== null) {
        return lookup
      }
    }

    // This will return the first placeholder that matches early
    for (const placeholder of this.placeholders) {
      const result = placeholder.lookup(path, info)

      if (result !== null) {
        result.params[placeholder.name] = current
        return result
      }
    }

    return null
  }
}

export class Router<T = any> {
  public caseSensitive = true

  constructor(public root: RouteNode<T> = new RouteNode<T>('', 0)) {}

  getPath(path: string) {
    const result = stripSlashes(path).split('/')

    if (!this.caseSensitive) {
      return result.map((p) => (p.startsWith(':') ? p : p.toLowerCase()))
    }

    return result
  }

  insert(path: string, data: T) {
    return this.root.insert(this.getPath(path), data)
  }

  remove(path: string) {
    return this.root.remove(this.getPath(path))
  }

  lookup(path: string) {
    if (typeof path !== 'string') {
      return null
    }

    return this.root.lookup(this.getPath(path), { params: {} })
  }
}

export function getHookMethods(service: any, options: ServiceOptions) {
  const { methods } = options

  return (defaultServiceMethods as any as string[])
    .filter((m) => typeof service[m] === 'function' && !methods.includes(m))
    .concat(methods.filter((m) => typeof service[m] === 'function'))
}

// Local override of the hook mixin to use the fixed getHookMethods filter
const hookMixin = function (this: any, service: any, path: string, options: ServiceOptions) {
  const methods = options.methods.filter((method) => typeof service[method] === 'function')

  return (coreHookMixin as any).call(this, service, path, { ...options, methods })
}

export class Feathers<Services = any, Settings = any> extends CoreFeathers<Services, Settings> {
  constructor() {
    super()
    this.routes = new Router() as any
    this.mixins[0] = hookMixin as any
  }

  // Services and settings are plain objects, so entries are written with `setOwn`
  // and read with `hasOwn`. Names like `__proto__` or `toString` are then stored
  // as keys instead of hitting the `__proto__` setter or Object.prototype members.
  get<L extends keyof Settings & string>(name: L): Settings[L] {
    return hasOwn(this.settings as object, name) ? (this.settings as any)[name] : (undefined as any)
  }

  set<L extends keyof Settings & string>(name: L, value: Settings[L]) {
    setOwn(this.settings as object, name, value)
    return this
  }

  service<L extends keyof Services & string>(
    location: L
  ): FeathersService<this, keyof any extends keyof Services ? Service : Services[L]> {
    const path = (stripSlashes(location) || '/') as L
    const current = hasOwn(this.services as object, path) ? (this.services as any)[path] : undefined

    if (typeof current === 'undefined') {
      this.use(path, this.defaultService(path) as any)
      return this.service(path)
    }

    return current as any
  }

  use<L extends keyof Services & string>(
    path: L,
    service: keyof any extends keyof Services ? ServiceInterface | Application : Services[L],
    options?: ServiceOptions<keyof any extends keyof Services ? string : keyof Services[L]>
  ): this {
    const previousPrototype = Object.getPrototypeOf(this.services as object)

    super.use(path as any, service as any, options as any)

    const location = stripSlashes(path as string) || '/'

    if (!hasOwn(this.services as object, location)) {
      const stored = (this.services as any)[location]

      setOwn(this.services as object, location, stored)
      Object.setPrototypeOf(this.services as object, previousPrototype)
    }

    return this
  }

  async unuse<L extends keyof Services & string>(
    location: L
  ): Promise<FeathersService<this, keyof any extends keyof Services ? Service : Services[L]>> {
    const path = (stripSlashes(location) || '/') as L
    const service = (
      hasOwn(this.services as object, path) ? (this.services as any)[path] : undefined
    ) as Service

    if (service && typeof service.teardown === 'function') {
      await service.teardown(this as any, path)
    }

    delete (this.services as any)[path]

    this.routes.remove(path)
    this.routes.remove(`${path}/:__id`)

    return service as any
  }
}

// Keep all inherited application methods as own properties of the prototype
// so adapters that copy prototype descriptors (e.g. Express) still see them
for (const key of Reflect.ownKeys(CoreFeathers.prototype)) {
  if (!Object.prototype.hasOwnProperty.call(Feathers.prototype, key)) {
    Object.defineProperty(
      Feathers.prototype,
      key,
      Object.getOwnPropertyDescriptor(CoreFeathers.prototype, key)!
    )
  }
}

export function feathers<T = any, S = any>() {
  return new Feathers<T, S>() as unknown as Application<T, S>
}
