import { startGame, nextTurn, resolve, chooseAI, faces } from './game.js'

export const version = '0.3.0'
export const difficulties = ['簡單','普通','困難']
export const colors = ['紅','藍','綠','黃','紫','棕','灰紅','灰藍','灰綠','灰黃','灰紫','灰棕']
export const palette = ['#e44955','#277eee','#0eaa70','#ffc529','#904fe2','#916049']
const segmenter = new Intl.Segmenter('zh-Hant',{granularity:'grapheme'})
export function cleanName(s) {
  const name = String(s ?? '').slice(0,256).replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').trim()
  return [...segmenter.segment(name)].slice(0,10).map(x=>x.segment).join('')
}
export const isAI = m => m.bot || m.proxy
export function member(id,profile,used=[]) {
  const taken = value => used.some(m=>m.color===value)
  let color = profile.color
  if (!Number.isInteger(color) || !colors[color] || taken(color)) color = colors.findIndex((_,i)=>!taken(i))
  return {id,name:cleanName(profile.name)||'小熊',color,ready:false,level:1}
}

export function makeRoom(profile,code='') {
  return {code, members:[member(0,profile)], phase:'room', level:profile.level, seq:0, nextID:1,
    game:null, events:[], history:[], until:0, tick:0}
}
function enter(s,phase,ms=0) {
  s.phase = phase
  s.until = ms ? Date.now()+ms : 0
  s.seq++
}
function reset(s) {
  s.game = null
  s.events = []
  s.history = []
  s.members.forEach(m=>m.ready=!!m.bot)
  enter(s,'room')
}
export function addBot(s) {
  if (s.phase!=='room'||s.members.length>=4) return
  const names = ['薄荷兔','布丁熊','栗子狐','小橘貓']
  const name = names.find(n=>!s.members.some(m=>m.bot && m.name===n))
  s.members.push({...member(s.nextID++,{name},s.members), bot:true, ready:true, level:s.level})
  reset(s)
}
function countDown(s) {
  s.tick = 3
  enter(s,'count',1000)
}
export function begin(s) {
  s.game = startGame(s.members.length)
  s.events = []
  s.history = []
  enter(s,'roll',1050)
}
export function current(s) { return s.members[s.game.current] }
function startPick(s,ms) {
  enter(s,'pick',ms ?? (isAI(current(s)) ? 1450 : 30000))
}
function reveal(s) {
  const event = s.events[0]
  s.game = event.game
  s.history.unshift({turn:s.game.turn, name:current(s).name, text:event.label,
    details:event.changes.map(c=>({...c,name:s.members[c.p].name}))})
  s.history.length = Math.min(60,s.history.length)
  const targets = new Set(event.changes.filter(c=>c.p!==s.game.current).map(c=>c.p))
  const special = ['evolve','rage'].includes(event.type)
  enter(s,'fx',(special ? 2050 : event.type==='feed' ? 1050 : 1350)+targets.size*320)
}
function play(s,face,timeout=false) {
  const result = resolve(s.game,face)
  s.events = result.frames
  if (timeout) s.events[0].label = '時間到，AI 代選 · '+s.events[0].label
  s.won = result.win
  reveal(s)
}
export function advance(s) {
  switch (s.phase) {
    case 'count':
      if (--s.tick>0) return enter(s,'count',1000)
      if (!s.game) return begin(s)
      if (s.resume.phase==='pick' && isAI(current(s))) return startPick(s)
      return enter(s,s.resume.phase,s.resume.ms)
    case 'roll': return startPick(s)
    case 'pick': return play(s,chooseAI(s.game,current(s).level),!isAI(current(s)))
    case 'fx':
      s.events.shift()
      if (s.events.length) return reveal(s)
      if (s.won) return enter(s,'end')
      s.game = nextTurn(s.game)
      return enter(s,'roll',950)
  }
}

export function join(s,profile,returnID,returnOnly=false) {
  if (s.phase==='count') return {error:'倒數中，請稍後再試'}
  if (s.phase==='room') {
    if (returnOnly) return {error:'房間已回到等待區，請從大廳加入'}
    if (s.members.length>=4) return {error:'房間已滿'}
    const m = member(s.nextID++,profile,s.members)
    s.members.push(m)
    return {id:m.id}
  }
  if (s.phase==='end') return {error:'結算中，請稍後再試'}
  const previous = s.members.find(m=>m.id===returnID && (m.missing || m.proxy))
  if (previous) {
    if (previous.proxy && s.game.current===s.members.indexOf(previous) && s.phase==='pick') {
      // 已開始的 AI 決定由代理完成，本人接手後續回合。
      previous.pending = true
    }
    previous.missing = previous.open = false
    if (!previous.pending) previous.proxy = false
    resumeIfFull(s)
    return {id:previous.id}
  }
  if (returnOnly) return returnID ?
    {error:'原席位仍在連線，請稍後再試'} : {error:'原席位已失效，請刷新大廳',expired:true}
  const vacancy = s.members.find(m=>m.open && m.missing)
  if (!vacancy) return {error:'對戰進行中，請用原瀏覽器重連或等待開放席位'}
  const id = vacancy.id
  Object.assign(vacancy,member(id,profile,s.members.filter(m=>m!==vacancy)),{missing:false,open:false,proxy:false})
  resumeIfFull(s)
  return {id}
}
function resumeIfFull(s) {
  if (s.phase==='pause' && !s.members.some(m=>m.missing)) countDown(s)
}
export function disconnect(s,id) {
  const m = s.members.find(m=>m.id===id)
  if (!m || m.bot || m.missing) return
  if (!s.game) {
    s.members.splice(s.members.indexOf(m),1)
    reset(s)
    return
  }
  if (s.phase==='end') {m.gone = true; return}
  if (s.phase!=='pause' && s.phase!=='count') {
    s.resume = {phase:s.phase,ms:Math.max(1,s.until-Date.now())}
  }
  m.missing = true
  m.proxy = m.pending = m.open = false
  s.members.forEach(x=>x.votes={})
  enter(s,'pause')
}
function vote(s,m,cmd) {
  const lost = s.members.find(x=>x.id===cmd.id && x.missing && !x.open)
  if (!lost || !['wait','ai','open'].includes(cmd.choice)) return false
  m.votes ??= {}
  m.votes[lost.id] = cmd.choice
  const unanimous = s.members.filter(x=>!x.missing&&!isAI(x)).every(x=>x.votes?.[lost.id]===cmd.choice)
  if (unanimous || (cmd.force && m.id===0)) {
    if (cmd.choice==='open') lost.open = true
    if (cmd.choice==='ai') {
      lost.proxy = true
      lost.missing = false
      lost.level = s.level
      resumeIfFull(s)
    }
  }
  return true
}

// 所有訪客指令都由房主以連線對應的席位驗證。
export function command(s,id,cmd) {
  const m = s.members.find(x=>x.id===id)
  if (!m || isAI(m) || m.missing || !cmd) return false
  if (cmd.kind==='ready' && !s.game && ['room','count'].includes(s.phase)) {
    m.ready = !m.ready
    if (s.phase==='count') enter(s,'room')
    else if (s.members.length>=2 && s.members.every(x=>x.ready)) countDown(s)
  } else if (cmd.kind==='color' && s.phase==='room' && Number.isInteger(cmd.color) &&
    colors[cmd.color] && !s.members.some(x=>x.color===cmd.color)) {
    m.color = cmd.color
  } else if (cmd.kind==='bot' && !id && s.phase==='room') {
    addBot(s)
  } else if (cmd.kind==='remove' && !id && s.phase==='room' && s.members.some(x=>x.bot && x.id===cmd.id)) {
    s.members = s.members.filter(x=>x.id!==cmd.id)
    reset(s)
  } else if (cmd.kind==='level' && !id && s.phase==='room' && Number.isInteger(cmd.level) && difficulties[cmd.level]) {
    s.level = cmd.level
    s.members.filter(x=>x.bot).forEach(x=>x.level=s.level)
    reset(s)
  } else if (cmd.kind==='pick' && s.phase==='pick' && m===current(s) && cmd.turn===s.game.turn &&
      faces.includes(cmd.face) && s.game.dice.includes(cmd.face) && s.until>Date.now()) {
    play(s,cmd.face)
  } else if (cmd.kind==='vote' && s.phase==='pause') {
    return vote(s,m,cmd)
  } else if (cmd.kind==='again' && (!id || !s.code) && s.phase==='end') {
    s.members = s.members.filter(x=>!x.gone)
    for (const x of s.members) if (x.proxy) {x.bot = true; x.proxy = false}
    reset(s)
    if (!s.code) begin(s)
  } else return false
  return true
}

export function takeOver(s,id) {
  s.code = ''
  for (const m of s.members) {
    m.missing = m.open = m.proxy = m.pending = m.gone = false
    m.bot = m.id!==id
  }
  if (s.phase==='count'||s.phase==='pause') {
    enter(s,s.resume.phase,s.resume.ms)
  }
  if (s.phase==='pick' && isAI(current(s))) startPick(s)
}
export function settleProxies(s) {
  if (s.phase==='fx' || s.phase==='roll') {
    for (const m of s.members) if (m.pending) m.proxy = m.pending = false
  }
}
