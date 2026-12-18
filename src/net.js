import { Peer } from 'peerjs'
import {version, join, disconnect, command, makeRoom, takeOver} from './room.js'
import {forgetSeat,rememberSeat,seatToken,writeRoom} from './directory.js'

const stamp = () => performance.now()
const random = size => crypto.getRandomValues(new Uint8Array(size))
const peerID = code => 'calldice-room-'+code
const secret = () => Array.from(random(24),n=>n.toString(16).padStart(2,'0')).join('')
const send = (c,msg) => { if (c?.open) c.send(msg) }
export function mismatch(remote) {
  const localParts = version.split('.').map(Number)
  const parts = String(remote).split('.').map(Number)
  const first = localParts.findIndex((v,i)=>v!==parts[i])
  return '版本不同。房主 v'+version+'，訪客 v'+String(remote).slice(0,20)+'。請'+
    (localParts[first]<parts[first]?'房主':'訪客')+'更新遊戲。'
}

export class Link {
  constructor(callbacks) {
    this.ui = callbacks
    this.peers = new Map()
    this.secrets = new Map()
    this.myID = 0
    this.isHost = true
    this.closed = false
    this.pulse = setInterval(()=>this.heartbeat(),2000)
  }
  start(profile,code='',reconnect=false) {
    this.isHost = !code
    this.profile = profile
    this.code = code || secret()
    this.reconnect = reconnect
    if (this.isHost) {
      this.roomToken = secret()
      this.roomSeq = 0
    }
    const port = import.meta.env.VITE_SIGNAL_PORT
    const options = port ? {host:location.hostname, port:Number(port), secure:location.protocol==='https:',
      config:{iceServers:[]}} : {}
    const peer = this.peer = new Peer(this.isHost ? peerID(this.code) : 'cd-'+secret(),options)
    this.wait = setTimeout(()=>this.fail('連線逾時，請檢查網路或刷新大廳。'),15000)
    peer.on('error',err=>{
      if (this.closed) return
      if (!this.state) this.fail(err.type==='peer-unavailable'?'找不到房間，請刷新大廳。':
        '無法連上配對伺服器，請檢查網路後再試。')
      else if (this.isHost && peer.destroyed) {
        this.syncLobby()
        this.ui.notice('配對連線已中斷，無法接受新玩家。')
      }
    })
    peer.on('disconnected',()=>{
      if (!this.closed && !peer.destroyed) {
        if (this.isHost) this.syncLobby()
        setTimeout(()=>{ if (!this.closed && peer.disconnected && !peer.destroyed) peer.reconnect() },1800)
      }
    })
    peer.on('open',()=>{
      if (this.closed) return
      if (this.isHost) {
        if (this.state) this.syncLobby()
        else this.openRoom(profile)
      } else if (!this.host) this.connectGuest()
    })
    peer.on('connection',c=>this.isHost ? this.accept(c) : c.close())
  }
  async openRoom(profile) {
    this.state = makeRoom(profile,this.code)
    try {
      await this.announce()
    } catch {
      if (!this.closed) this.fail('無法在大廳登記房間，請稍後再試。')
      return
    }
    if (this.closed) return
    clearTimeout(this.wait)
    this.ui.update(this.state,0,true)
  }
  roomListing() {
    const s = this.state
    const vacancies = s.phase==='pause' ? s.members.filter(m=>m.open && m.missing).length : 0
    const occupied = s.members.length-vacancies
    let status = 'hidden'
    if (!this.peer.disconnected && !this.peer.destroyed) {
      if (s.phase==='room' && occupied<4) status = 'waiting'
      else if (vacancies) status = 'replacement'
      else if (s.game && s.phase!=='end') status = 'playing'
    }
    return {name:s.members[0].name,occupied,status}
  }
  announce() {
    const room = this.roomListing()
    const key = room.status+':'+room.occupied
    const now = Date.now()
    if (key===this.listingKey && now-this.announcedAt<25_000) return
    this.listingKey = key
    this.announcedAt = now
    return writeRoom({...room,id:this.code,token:this.roomToken,seq:++this.roomSeq})
  }
  syncLobby() {
    if (this.closed || !this.state) return
    const pending = this.announce()
    const seq = this.roomSeq
    pending?.then(()=>{
      if (seq===this.roomSeq) this.listingFailed = false
    }).catch(()=>{
      if (this.closed || seq!==this.roomSeq) return
      this.announcedAt -= 19_000
      if (!this.listingFailed) this.ui.notice('大廳更新失敗，正在重試。')
      this.listingFailed = true
    })
  }
  connectGuest() {
    // 連續多回合的快照可能超過 JSON 通道的 16 KB，使用 PeerJS 自動分塊。
    const c = this.host = this.peer.connect(peerID(this.code),{reliable:true,serialization:'binary'})
    const token = seatToken(this.code)
    c.on('open',()=>{
      c.last = stamp()
      const {name,color} = this.profile
      send(c,{type:'hello',token,reconnect:this.reconnect,version,profile:{name,color}})
    })
    c.on('data',msg=>{
      if (this.closed || !msg) return
      c.last = stamp()
      if (msg.type==='reject') {
        if (msg.expired) forgetSeat(this.code,token)
        return this.fail(msg.message)
      }
      if (msg.type==='welcome') {
        clearTimeout(this.wait)
        this.myID = msg.id
        try { rememberSeat(this.code,msg.token) } catch {this.ui.notice('此瀏覽器無法儲存重連憑證')}
      } else if (msg.type==='state') {
        this.state = msg.s
        if (this.state.until) this.state.until = Date.now()+msg.left
        this.ui.update(this.state,this.myID,false)
      } else if (msg.type==='cursor') this.ui.cursor(msg)
      else if (msg.type==='bye') this.lostHost()
    })
    c.on('close',()=>this.lostHost())
    c.on('error',()=>this.lostHost())
  }
  accept(c) {
    let id
    c.last = stamp()
    const deadline = setTimeout(()=>{if (!id) c.close()},12000)
    const reject = (message,expired=false)=>{
      send(c,{type:'reject',message,expired})
      setTimeout(()=>c.close(),400)
    }
    c.on('data',msg=>{
      if (!msg || this.closed) return
      c.last = stamp()
      if (!id) {
        if (msg.type!=='hello' || !msg.profile) return
        clearTimeout(deadline)
        if (msg.version!==version) return reject(mismatch(msg.version))
        const oldID = msg.token && this.secrets.get(msg.token)
        const result = join(this.state,msg.profile,oldID,msg.reconnect===true)
        if (result.error) return reject(result.error,result.expired)
        id = result.id
        for (const [key,seat] of this.secrets) if (seat===id) this.secrets.delete(key)
        const token = secret()
        this.secrets.set(token,id)
        this.peers.set(id,c)
        send(c,{type:'welcome',token,id})
        this.publish()
        return
      }
      if (this.peers.get(id)!==c) return
      if (msg.type==='cmd') this.act(msg.action,id)
      else if (msg.type==='cursor') this.move(msg.x,msg.y,id)
      else if (msg.type==='bye') this.drop(id,c)
    })
    c.on('close',()=>this.drop(id,c))
    c.on('error',()=>this.drop(id,c))
  }
  heartbeat() {
    const poke = c=>send(c,{type:'ping'})
    const stale = c=>stamp()-c.last>15000
    if (this.isHost) {
      this.syncLobby()
      for (const [id,c] of this.peers) {
        if (stale(c)) this.drop(id,c)
        else poke(c)
      }
    }
    else if (this.state && this.host) {
      if (stale(this.host)) this.lostHost()
      else poke(this.host)
    }
  }
  drop(id,c) {
    if (!this.closed && id && this.peers.get(id)===c) {
      this.peers.delete(id)
      disconnect(this.state,id)
      c.close()
      this.publish()
    }
  }
  act(action,id=this.myID) {
    if (this.isHost) {
      if (command(this.state,id,action)) this.publish()
    } else send(this.host,{type:'cmd',action})
  }
  publish() {
    const s = this.state
    this.ui.update(s,this.myID,true)
    for (const c of this.peers.values()) send(c,{type:'state',s,left:Math.max(0,s.until-Date.now())})
    this.syncLobby()
  }
  move(x,y,id=this.myID) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !this.state?.code) return
    const msg = {type:'cursor',x,y,id}
    if (this.isHost) {
      if (id!==this.myID) this.ui.cursor(msg)
      for (const [other,c] of this.peers) if (id!==other) send(c,msg)
    } else send(this.host,msg)
  }
  lostHost() {
    if (this.closed) return
    if (!this.state?.game) return this.fail('房主已離線，房間已解散。')
    this.shutdown()
    takeOver(this.state,this.myID)
    this.ui.update(this.state,this.myID,true)
    this.ui.notice('房主斷線，其他玩家皆以AI代理')
  }
  fail(reason) {
    this.shutdown()
    this.ui.failed(reason)
  }
  shutdown() {
    if (this.closed) return
    this.closed = true
    clearTimeout(this.wait)
    clearInterval(this.pulse)
    if (this.isHost && this.roomSeq) {
      writeRoom({...this.roomListing(),status:'closed',id:this.code,token:this.roomToken,seq:++this.roomSeq},true).catch(()=>{})
    }
    for (const c of this.peers.values()) send(c,{type:'bye'})
    send(this.host,{type:'bye'})
    setTimeout(()=>this.peer?.destroy(),120)
  }
}
