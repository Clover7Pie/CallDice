const roomID = /^[a-f0-9]{48}$/
const states = ['waiting','replacement','playing','hidden','closed']
const expiry = 120_000
const headers = {'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'}
const json = (data,status=200) => Response.json(data,{status,headers})

export class RoomDirectory {
  constructor(sql) {
    this.sql = sql
    sql.exec(`CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY, token TEXT NOT NULL, seq INTEGER NOT NULL, name TEXT NOT NULL,
      occupied INTEGER NOT NULL, status TEXT NOT NULL, expires INTEGER NOT NULL
    )`)
    sql.exec('CREATE INDEX IF NOT EXISTS rooms_expiry ON rooms(expires)')
  }

  list(ids) {
    const now = Date.now()
    const rooms = this.sql.exec(`SELECT id,name,occupied,status FROM rooms
      WHERE expires > ? AND status IN ('waiting','replacement')
      ORDER BY id`,now).toArray()
    const reconnect = ids.length ? this.sql.exec(`SELECT id,name FROM rooms
      WHERE expires > ? AND status IN ('playing','replacement') AND id IN (${ids.map(()=>'?').join(',')})`,
      now,...ids).toArray() : []
    return {rooms,reconnect}
  }

  write({id,token,seq,name,occupied,status}) {
    const now = Date.now()
    this.sql.exec('DELETE FROM rooms WHERE expires <= ?',now)
    const current = this.sql.exec('SELECT token,seq,status FROM rooms WHERE id = ?',id).toArray()[0]
    if (current?.token && current.token!==token) return false
    // 關閉記錄保留到逾期，以免在途的更新讓房間重新出現。
    if (current && (current.status==='closed' || (status!=='closed' && current.seq>=seq))) return true
    this.sql.exec(`INSERT INTO rooms (id,token,seq,name,occupied,status,expires) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET seq=excluded.seq,name=excluded.name,occupied=excluded.occupied,
      status=excluded.status,expires=excluded.expires`,id,token,seq,name,occupied,status,now+expiry)
    return true
  }
}

export async function lobbyResponse(request,directory) {
  const url = new URL(request.url)
  if (url.pathname!=='/api/rooms') return json({error:'找不到此服務'},404)
  if (request.method==='GET') {
    const ids = url.searchParams.getAll('reconnect').slice(0,10).filter(id=>roomID.test(id))
    return json(await directory.list(ids))
  }
  if (request.method!=='POST') return json({error:'不支援的請求'},405)
  let data
  try {
    const reader = request.body.getReader()
    const decoder = new TextDecoder()
    let size = 0, body = ''
    while (true) {
      const {done,value} = await reader.read()
      if (done) break
      size += value.byteLength
      if (size>2048) {
        await reader.cancel()
        return json({error:'請求資料過長'},413)
      }
      body += decoder.decode(value,{stream:true})
    }
    data = JSON.parse(body+decoder.decode())
  } catch {return json({error:'無法讀取房間資料'},400)}
  const {id,token,seq,name,occupied,status} = data ?? {}
  if (typeof id!=='string' || !roomID.test(id) || typeof token!=='string' || !roomID.test(token) ||
    !Number.isSafeInteger(seq) || seq<1 || typeof name!=='string' || !name.trim() || name.length>256 ||
    !Number.isInteger(occupied) || occupied<1 || occupied>4 || !states.includes(status) ||
    (['waiting','replacement'].includes(status) && occupied===4)) {
    return json({error:'房間資料有誤'},400)
  }
  if (!await directory.write({id,token,seq,name,occupied,status})) return json({error:'無法更新此房間'},403)
  return json({ok:true})
}
