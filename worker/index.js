import {DurableObject} from 'cloudflare:workers'
import {RoomDirectory, lobbyResponse} from './rooms.js'

export class Lobby extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env)
    this.rooms = new RoomDirectory(ctx.storage.sql)
  }

  list(ids) {return this.rooms.list(ids)}
  write(room) {return this.rooms.write(room)}
}

export default {
  fetch(request,env) {
    return lobbyResponse(request,env.LOBBY.getByName('public-lobby'))
  }
}
