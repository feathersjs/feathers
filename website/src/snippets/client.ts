import { feathers } from 'feathers'
import { fetchClient, type ClientServices, type FetchClientParams } from 'feathers/client'
import type { Services } from '../server/src/app.js'

type ClientServiceTypes = ClientServices<Services, FetchClientParams>

const app = feathers<ClientServiceTypes>()

app.configure(
  fetchClient(fetch, {
    baseUrl: 'http://localhost:3030'
  })
)

const messages = await app.service('messages').find()

console.log(messages)
