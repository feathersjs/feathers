import { createServer } from 'node:http'
import { feathers } from 'feathers'
import { createHandler } from 'feathers/http'
import { toNodeHandler } from 'feathers/http/node'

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
const server = createServer(toNodeHandler(handler))

server.listen(3030)
