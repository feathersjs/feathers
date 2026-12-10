import assert from 'assert'
import { hooks } from '@feathersjs/hooks'
import { feathers, ServiceInterface, Application, HookContext, NextFunction, Paginated } from '../src'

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

  async get(id: number) {
    return this.todos.find((todo) => todo.id === id) as Todo
  }

  async update(id: number, data: TodoData) {
    return { id, completed: false, message: data.message }
  }

  async patch(id: number, data: Partial<TodoData>) {
    return { id, completed: data.completed || false, message: data.message || '' }
  }

  async remove(id: number) {
    return this.todos.find((todo) => todo.id === id) as Todo
  }

  async setup(app: Application) {
    assert.ok(app)
  }
}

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

  it('narrows `context.result` per method (#3624)', async () => {
    const app = feathers<{ todos: TodoService }>()

    app.use('todos', new TodoService())

    const service = app.service('todos')

    service.hooks({
      create: [
        async (context, next) => {
          // `create` can never return a paginated result and - with
          // `strictNullChecks` - `result` is not `undefined`
          const created: Todo = context.result
          // @ts-expect-error - `create` result is never `Paginated<Todo>`
          const paginated: Paginated<Todo> = context.result
          // @ts-expect-error - `create` result is never `undefined`
          const missing: undefined = context.result

          assert.ok(created)
          assert.strictEqual(paginated, undefined)
          assert.strictEqual(missing, undefined)
          await next()
        }
      ],
      get: [
        async (context, next) => {
          const todo: Todo = context.result
          // @ts-expect-error - `get` result is never `Paginated<Todo>`
          const paginated: Paginated<Todo> = context.result

          assert.ok(todo)
          assert.strictEqual(paginated, undefined)
          await next()
        }
      ],
      find: [
        async (context, next) => {
          const result: Paginated<Todo> | Todo[] = context.result

          assert.ok(result)
          await next()
        }
      ]
    })
  })
})
