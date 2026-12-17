import { Peer } from 'peerjs'
import {version, join, disconnect, command, makeRoom, takeOver} from './room.js'

const stamp = () => performance.now()
const random = size => crypto.getRandomValues(new Uint8Array(size))
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const codeFor = () => Array.from(random(6),n=>alphabet[n%32]).join('')
const peerID = code => 'calldice-room-'+code
const secret = () => Array.from(random(24),n=>n.toString(16).padStart(2,'0')).join('')
const send = (c,msg) => { if (c?.open) c.send(msg) }
const storeKey = code => 'calldice-seat-'+code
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
  start(profile,code='') {
    this.isHost = !code
    this.profile = profile
    this.code = code || codeFor()
    const port = import.meta.env.VITE_SIGNAL_PORT
    const options = port ? {host:location.hostname, port:Number(port), secure:location.protocol==='https:',
      config:{iceServers:[]}} : {}
    const peer = this.peer = new Peer(this.isHost ? peerID(this.code) : 'cd-'+secret(),options)
    this.wait = setTimeout(()=>this.fail('連線逾時，請確認網路與邀請碼。'),15000)
    peer.on('error',err=>{
      if (this.closed) return
      if (!this.state) this.fail(err.type==='peer-unavailable'?'找不到房間，請確認邀請碼。':
        err.type==='unavailable-id'?'邀請碼重複，請再試一次。':'無法連上配對伺服器，請檢查網路。')
      else if (this.isHost && peer.destroyed) this.ui.notice('配對連線已中斷，無法接受新玩家。')
    })
    peer.on('disconnected',()=>{
      if (!this.closed && !peer.destroyed) {
        setTimeout(()=>{ if (!this.closed && peer.disconnected && !peer.destroyed) peer.reconnect() },1800)
      }
    })
    peer.once('open',()=>{
      if (this.closed) return
      if (this.isHost) {
        clearTimeout(this.wait)
        this.state = makeRoom(profile,this.code)
        this.ui.update(this.state,0,true)
        this.ui.created(this.code)
      } else this.connectGuest()
    })
    peer.on('connection',c=>this.isHost ? this.accept(c) : c.close())
  }
  connectGuest() {
    // 連續多回合的快照可能超過 JSON 通道的 16 KB，使用 PeerJS 自動分塊。
    const c = this.host = this.peer.connect(peerID(this.code),{reliable:true,serialization:'binary'})
    c.on('open',()=>{
      let token
      try { token = localStorage.getItem(storeKey(this.code)) } catch {}
      c.last = stamp()
      const {name,color} = this.profile
      send(c,{type:'hello',token:token||'',version,profile:{name,color}})
    })
    c.on('data',msg=>{
      if (this.closed || !msg) return
      c.last = stamp()
      if (msg.type==='reject') return this.fail(msg.message)
      if (msg.type==='welcome') {
        clearTimeout(this.wait)
        this.myID = msg.id
        try { localStorage.setItem(storeKey(this.code),msg.token) } catch {this.ui.notice('此瀏覽器無法儲存重連憑證')}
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
    const reject = message=>{
      send(c,{type:'reject',message})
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
        const result = join(this.state,msg.profile,oldID)
        if (result.error) return reject(result.error)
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
    if (this.isHost) for (const [id,c] of this.peers) {
      if (stale(c)) this.drop(id,c)
      else poke(c)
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
    this.closed = true
    clearTimeout(this.wait)
    clearInterval(this.pulse)
    for (const c of this.peers.values()) send(c,{type:'bye'})
    send(this.host,{type:'bye'})
    setTimeout(()=>this.peer?.destroy(),120)
  }
}
