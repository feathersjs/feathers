import assert from 'assert'
import { hooks } from '@feathersjs/hooks'
import {
  feathers,
  ServiceInterface,
  Application,
  HookContext,
  HookOptions,
  NextFunction,
  Paginated
} from '../src'

interface Todo {
  id: number
  message: string
  completed: boolean
}

interface TodoData {
  message: string
  completed?: boolean
}

class TodoService implements ServiceInterface<Todo, TodoData> {
  constructor(public todos: Todo[] = []) {}

  async find() {
    return this.todos
  }

  async create(data: TodoData) {
    const { completed = false } = data
    const todo: Todo = {
      id: this.todos.length,
      completed,
      message: data.message
    }

    this.todos.push(todo)

    return todo
  }

  async setup(app: Application) {
    assert.ok(app)
  }
}

interface Company {
  id: number
}

interface CompanyData {
  id: number
}

class CompanyService {
  async find(): Promise<Paginated<Company> | Company[]> {
    return []
  }

  async get(id: number): Promise<Company> {
    return { id }
  }

  async create(data: CompanyData): Promise<Company>
  async create(data: CompanyData[]): Promise<Company[]>
  async create(data: CompanyData | CompanyData[]): Promise<Company | Company[]> {
    return Array.isArray(data) ? [] : data
  }

  async update(id: number | null, data: CompanyData): Promise<Company | Company[]> {
    return data
  }

  async patch(id: number | null, data: Partial<CompanyData>): Promise<Company | Company[]> {
    return { id: id ?? 0, ...data }
  }

  async remove(id: number | null): Promise<Company | Company[]> {
    return { id: id ?? 0 }
  }

  hooks(_options: HookOptions<Application, CompanyService>) {
    return this
  }
}

type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false

interface Configuration {
  port: number
}

interface Services {
  todos: TodoService
  v2: Application<Record<string, unknown>, Configuration>
}

type MainApp = Application<Services, Configuration>

const myHook = async (context: HookContext<MainApp>, next: NextFunction) => {
  assert.ok(context.app.service('todos'))
  await next()
}

hooks(TodoService.prototype, [
  async (_ctx: HookContext<MainApp>, next) => {
    await next()
  }
])

hooks(TodoService, {
  create: [myHook]
})

describe('Feathers typings', () => {
  it('initializes the app with proper types', async () => {
    const app: MainApp = feathers<Services, Configuration>()
    const app2 = feathers<Record<string, unknown>, Configuration>()

    app.set('port', 80)
    app.use('todos', new TodoService(), {
      methods: ['find', 'create']
    })
    app.use('v2', app2)

    const service = app.service('todos')

    service.on('created', (data) => {
      assert.ok(data)
    })

    service.hooks({
      before: {
        all: [],
        create: [
          async (context) => {
            const { result, data, service } = context

            assert.ok(service instanceof TodoService)
            assert.ok(result)
            assert.ok(data)
            assert.ok(context.app.service('todos'))
          }
        ]
      }
    })

    service.hooks({
      create: [
        async (context, next) => {
          assert.ok(context)
          await next()
        },
        async (context, next) => {
          assert.ok(context)
          await next()
        },
        myHook
      ]
    })
  })

  it('narrows the hook context result by service method', () => {
    const checks: [
      Equal<HookContext<Application, CompanyService, 'create'>['result'], Company | Company[] | undefined>,
      Equal<
        HookContext<Application, CompanyService, 'find'>['result'],
        Paginated<Company> | Company[] | undefined
      >,
      Equal<HookContext<Application, CompanyService, 'get'>['result'], Company | undefined>,
      Equal<
        HookContext<Application, CompanyService>['result'],
        Company | Company[] | Paginated<Company> | undefined
      >
    ] = [true, true, true, true]

    assert.deepStrictEqual(checks, [true, true, true, true])

    const service = new CompanyService()

    service.hooks({
      create: [
        async (context, next) => {
          await next()

          if (context.result && !Array.isArray(context.result)) {
            const id: number = context.result.id
            assert.ok(id)
          }

          // @ts-expect-error
          const paginated: Paginated<Company> | undefined = context.result
          assert.strictEqual(paginated, undefined)
        }
      ],
      find: [
        async (context, next) => {
          await next()

          if (context.result && !Array.isArray(context.result)) {
            const total: number = context.result.total
            assert.ok(total)
          }
        }
      ],
      before: {
        create: [
          async (context) => {
            if (context.result && !Array.isArray(context.result)) {
              const id: number = context.result.id
              assert.ok(id)
            }
          }
        ]
      },
      after: {
        get: [
          async (context) => {
            if (context.result) {
              const id: number = context.result.id
              assert.ok(id)
            }
          }
        ]
      }
    })
  })
})
