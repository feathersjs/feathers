import { EventEmitter } from '../event-emitter.js'
import { RealTimeConnection } from '../declarations.js'

export class Channel extends EventEmitter {
  connections: RealTimeConnection[]
  data: any
  /**
   * The channels every connection has joined. Shared by all channels of an application
   * so that a disconnected connection does not have to be searched in each of them.
   */
  memberships?: WeakMap<RealTimeConnection, Set<Channel>>

  constructor(connections: RealTimeConnection[] = [], data: any = null) {
    super()

    this.connections = connections
    this.data = data
  }

  get length() {
    return this.connections.length
  }

  leave(...connections: RealTimeConnection[]) {
    connections.forEach((current) => {
      if (typeof current === 'function') {
        const callback = current as (connection: RealTimeConnection) => boolean

        this.leave(...this.connections.filter(callback))
      } else {
        const index = this.connections.indexOf(current)

        if (index !== -1) {
          this.connections.splice(index, 1)
          this.memberships?.get(current)?.delete(this)
        }
      }
    })

    if (this.length === 0) {
      this.emit('empty')
    }

    return this
  }

  join(...connections: RealTimeConnection[]) {
    connections.forEach((connection) => {
      if (connection && this.connections.indexOf(connection) === -1) {
        this.connections.push(connection)
        this.addMembership(connection)
      }
    })

    return this
  }

  private addMembership(connection: RealTimeConnection) {
    const channels = this.memberships?.get(connection)

    if (channels) {
      channels.add(this)
    } else {
      this.memberships?.set(connection, new Set([this]))
    }
  }

  filter(fn: (connection: RealTimeConnection) => boolean) {
    return new Channel(this.connections.filter(fn), this.data)
  }

  send(data: any) {
    return new Channel(this.connections, data)
  }
}
