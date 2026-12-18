const endpoint = import.meta.env.VITE_LOBBY_URL || (import.meta.env.DEV ? 'http://127.0.0.1:8787/api/rooms' : '')
const seatKey = 'calldice-seat-'
const seatID = /^[a-f0-9]{48}$/
const timeout = () => AbortSignal.timeout(8000)
export const lobbyAvailable = Boolean(endpoint)

export function savedSeats() {
  try {
    const rooms = []
    for (let i=0; i<localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(seatKey) && seatID.test(key.slice(seatKey.length))) {
        const {saved} = JSON.parse(localStorage.getItem(key))
        rooms.push({id:key.slice(seatKey.length),saved})
      }
    }
    return rooms.sort((a,b)=>b.saved-a.saved).slice(0,10).map(r=>r.id)
  } catch {return []}
}

export function seatToken(id) {
  try {return JSON.parse(localStorage.getItem(seatKey+id))?.token || ''} catch {return ''}
}

export function rememberSeat(id,token) {
  localStorage.setItem(seatKey+id,JSON.stringify({token,saved:Date.now()}))
}

export function forgetSeat(id,token) {
  try {
    if (seatToken(id)===token) localStorage.removeItem(seatKey+id)
  } catch {}
}

export async function listRooms() {
  const url = new URL(endpoint,location.href)
  for (const id of savedSeats()) url.searchParams.append('reconnect',id)
  const response = await fetch(url,{signal:timeout()})
  if (!response.ok) throw Error('無法載入大廳')
  return response.json()
}

export async function writeRoom(room,closing=false) {
  // 字串內容使用 text/plain，讓離開頁面時的 keepalive 可直接送到 Worker。
  const response = await fetch(endpoint,{method:'POST',body:JSON.stringify(room),
    ...(closing ? {keepalive:true} : {signal:timeout()})})
  if (!response.ok) throw Error('無法更新大廳')
}
