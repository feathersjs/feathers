import { feathers } from 'feathers'
import { createHandler } from 'feathers/http'

class MessageService {
  async find() {
    return [{ id: 1, text: 'Hello world' }]
  }
}

export type Services = {
  messages: MessageService
}

const app = feathers<Services>()

app.use('messages', new MessageService())

const handler = createHandler(app)

Bun.serve({
  port: 3030,
  fetch: handler
})
