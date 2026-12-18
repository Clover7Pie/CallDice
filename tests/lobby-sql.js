import {DatabaseSync} from 'node:sqlite'
import {RoomDirectory} from '../worker/rooms.js'

export function localDirectory() {
  const db = new DatabaseSync(':memory:')
  const directory = new RoomDirectory({
    exec(query,...params) {
      const rows = db.prepare(query).all(...params)
      return {toArray:()=>rows}
    }
  })
  return {directory,close:()=>db.close()}
}
