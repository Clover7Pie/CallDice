import './style.css'
import {lobby,lobbyRooms,room,board,swatches,paint,rules,log,details,h,die} from './views.js'
import {bindPreviews} from './preview.js'
import {icon} from './icons.js'
import {unlock,audioSettings,sound} from './sound.js'
import {Link} from './net.js'
import {listRooms,lobbyAvailable} from './directory.js'
import {makeRoom,begin,addBot,advance,command,cleanName,current,settleProxies} from './room.js'
import {nameOf} from './game.js'

const $ = selector=>document.querySelector(selector)
const app = $('#app'), modal = $('#modal'), fx = $('#fx')
const randomAnimal = ()=>['小浣熊','胖企鵝','紅熊貓','小雪狐','棉花兔','奶油貓','水豚君','小海獺'][Math.floor(Math.random()*8)]
const a = {name:randomAnimal(),color:1,bots:2,level:1,music:24,effects:60,mute:false}
try {Object.assign(a,JSON.parse(localStorage.getItem('calldice-preferences')))} catch {}
function save() {
  try {localStorage.setItem('calldice-preferences',JSON.stringify(a))} catch {}
}
let s,link,id=0,authority=true, timer, toastTimer, composing=false, lastScene, lastMove=0, modalType
let unbindPreviews
let directory
const notice = message=>{
  $('#toast').textContent = message
  $('#toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(()=>$('#toast').classList.remove('show'),3400)
}
function dialog(title,content,type='') {
  modalType = type
  modal.innerHTML = `<article class="panel"><div class="heading"><h2>${title}</h2>
    <button class="round" data-do="${type==='connecting'?'leave':'close'}" aria-label="關閉">${icon('close')}</button>
    </div><div class="body">${content}</div></article>`
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
function settings() {
  const range = (k,title)=>`<label class="range">${title}<input type="range" data-setting="${k}" min="0" max="100" value="${a[k]}"><output>${a[k]}</output></label>`
  dialog('遊戲設定',`${range('music','背景音樂')}${range('effects','遊戲音效')}
    <p>每回合 30 秒，時間到會由 AI 代選一次。</p>
    <small>配樂　Flowerbed Fields · Zane Little Music（CC0）</small>`)
}
function home(message) {
  unbindPreviews?.()
  unbindPreviews = null
  clearTimeout(timer)
  link?.shutdown()
  link = s = lastScene = null
  id = 0
  authority = true
  modal.close()
  $('#cursors').replaceChildren()
  fx.replaceChildren()
  document.body.className = 'home'
  directory = {}
  app.innerHTML = lobby(a,directory)
  refreshLobby()
  if (message) notice(message)
}
function renderDirectory() {
  const list = $('#room-list')
  if (!list) return
  $('[data-do="host"]').disabled = directory.disabled
  $('[data-do="refresh"]').disabled = directory.disabled || directory.loading
  list.setAttribute('aria-busy',String(Boolean(directory.loading)))
  list.innerHTML = lobbyRooms(directory)
}
async function refreshLobby() {
  if (!$('#room-list')) return
  if (!lobbyAvailable || !navigator.onLine) {
    directory = {disabled:true,message:lobbyAvailable?'連上網路即可使用多人連線。':'目前未設定多人連線大廳。'}
    renderDirectory()
    return
  }
  if (directory.loading) return
  const request = directory
  Object.assign(request,{disabled:false,loading:true,rooms:[],reconnect:[],message:'正在載入房間…'})
  renderDirectory()
  try {
    const {rooms,reconnect} = await listRooms()
    Object.assign(request,{rooms,reconnect,message:rooms.length||reconnect.length?'':'目前沒有可加入的房間。'})
  } catch {
    request.message = '載入失敗，請按「刷新大廳」再試。'
  }
  request.loading = false
  if (request===directory) renderDirectory()
}
function cursor({id:other,x,y}) {
  const m = s?.members.find(p=>p.id===other)
  if (!m || other===id) return
  let node = $('#cursor'+other)
  if (!node) {
    node = document.createElement('span')
    node.id = 'cursor'+other
    $('#cursors').append(node)
  }
  node.innerHTML = icon('cursor')+'<b>'+h(m.name)+'</b>'
  node.style.cssText = `left:${x*100}vw;top:${y*100}vh;--color:${paint(m.color)};color:${paint(m.color%6)}`
  clearTimeout(node.fade)
  node.fade = setTimeout(()=>node.remove(),2400)
}
function connect(code,reconnect=false) {
  dialog('連線中','正在連接房間…','connecting')
  link = new Link({notice,update,failed:home,cursor})
  try {link.start(a,code,reconnect)} catch {home('無法建立 WebRTC 連線，請使用支援的瀏覽器。')}
}
function act(action) {
  if (!s) return
  if (link) link.act(action)
  else if (command(s,id,action)) update(s,id,true)
}
function update(state,myID,isHost) {
  unbindPreviews?.()
  clearTimeout(timer)
  s = state
  id = myID
  authority = isHost
  if (!s.code && link) link = null
  const scene = s.phase+'-'+s.seq
  if (modalType==='connecting'||s.phase==='pause'||s.phase==='end'||s.phase==='count') modal.close()
  if (s.game && s.phase!=='pause') document.body.className = 'playing'
  else document.body.className = s.game?'playing':'inRoom'
  const me = s.members.find(x=>x.id===id)
  if (me && me.color!==a.color) {a.color = me.color;save()}
  const event = s.phase==='fx' && s.events[0]
  const source = event?.type==='feed' && $('.group[data-face="'+event.face+'"]')
  const origin = source && point(source)
  app.innerHTML = s.game ? board(s,id,a) : room(s,id,a)
  unbindPreviews = s.game && !$('.overlay') ? bindPreviews($('.board'),s.game) : null
  if (modal.open && modalType==='palette') showColors()
  if (scene!==lastScene) {
    lastScene = scene
    fx.replaceChildren()
    if (event) showEvent(event,origin)
    else if (s.phase!=='pick' || current(s).id===id) sound(s.phase)
  }
  if (authority && s.until) {
    timer = setTimeout(progress,Math.max(0,s.until-Date.now()))
  }
  clock()
}
function progress() {
  if (!s || !authority || !s.until) return
  advance(s)
  settleProxies(s)
  if (link) link.publish()
  else update(s,id,true)
}
function clock() {
  const time = $('#time')
  if (!time || s?.phase!=='pick') return
  const n = Math.max(0,Math.ceil((s.until-Date.now())/1000))
  const bot = current(s).bot||current(s).proxy
  time.textContent = bot?'AI':n
  time.parentElement.classList.toggle('urgent',!bot && n<=5)
}
setInterval(clock,110)
function point(node) {
  const r = node.getBoundingClientRect()
  return {x:r.left+r.width/2,y:r.top+r.height/2}
}
function fly(from,to,text,cls,delay,duration) {
  const start = from instanceof Element ? point(from) : from, end = point(to)
  const node = document.createElement('span')
  node.className = cls
  node.innerHTML = text
  fx.append(node)
  const pos = (x,y,z)=>`translate(${x}px,${y}px) translate(-50%,-50%) scale(${z})`
  const animation = node.animate([
    {transform:pos(start.x,start.y,.4),opacity:0},
    {opacity:1,offset:.12},
    {transform:pos((start.x+end.x)/2,(start.y+end.y)/2-25,1.25),opacity:1,offset:.55},
    {transform:pos(end.x,end.y,.9),opacity:1,offset:.9},
    {transform:pos(end.x,end.y,.7),opacity:0}
  ],{duration,delay,easing:'ease-out'})
  animation.onfinish=()=>node.remove()
}
function showEvent(e,origin) {
  sound(e.type)
  const hero = $('#hero')
  const card = (p,f)=>$('#p'+p+'-'+f)
  const caster = card(s.game.current,e.face)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  if (origin) fly(origin,hero,die(e.face),'spark intake',0,390)
  const special = e.type==='evolve'||e.type==='rage'
  if (special) {
    for (let j=0;j<18;j++) {
      const angle = j*Math.PI/9, particle = document.createElement('i')
      particle.innerHTML = icon(e.type==='rage'?'bolt':'star')
      particle.style.setProperty('--x',Math.cos(angle)*(65+Math.random()*90)+'px')
      particle.style.setProperty('--y',Math.sin(angle)*(65+Math.random()*90)+'px')
      particle.style.animationDelay = (j%5)*70+'ms'
      hero.append(particle)
    }
  }
  const changes = []
  for (const c of e.changes) {
    const prior = changes.find(x=>x.p===c.p && x.f===c.f)
    if (prior) prior.n+=c.n
    else changes.push({...c})
  }
  changes.forEach(({p,f,n,shield},k)=>{
    const dest = card(p,f)
    const loss = n<0, delay = Math.min(k*120,920)
    if (!dest || (loss && p===s.game.current && f)) return
    if (shield) {
      fly(card(p,shield),dest,'守護','floater guard',delay,680)
      if (e.type==='steal') fly(dest,caster,icon('star'),'spark',delay+320,720)
    }
    else if (e.type==='steal' && loss) fly(dest,caster,icon('star'),'spark',delay,770)
    else if (e.type==='feed') {
      for (let j=0;j<Math.min(n,6);j++) fly(hero,dest,icon('star'),'spark',200+j*56,485)
    } else if (loss && !f && e.face===2) {
      fly(dest,card(s.game.current,0),icon('trophy'),'spark',delay,810)
    } else {
      const symbols = ['','●','✦','◆','❯','❖','♨']
      fly(hero,dest,loss?symbols[e.face]:icon(f?'star':'trophy'),'spark shot'+e.face,delay,520)
    }
    fly(dest,dest,(n>0?'+':'')+n+(f?' ★':' 分'),'floater '+(loss?'loss':'gain'),delay+300,730)
    dest.animate(loss?[{translate:'0'},{translate:'-5px',filter:'brightness(1.8)'},{translate:'5px'},{translate:'0'}]:
      [{scale:1},{scale:1.13,filter:'brightness(1.4)'},{scale:1}],{duration:450,delay:delay+345})
  })
}
function showColors() {
  dialog('選擇玩家顏色',swatches(a.color,s?.members,id),'palette')
}
function nameInput(el) {
  const name = cleanName(el.value)
  if (name!==el.value && !el.value.endsWith(' ')) el.value = name
  if (name) { a.name = name; save() }
}
document.addEventListener('compositionstart',()=>composing=true)
document.addEventListener('compositionend',e=>{
  composing = false
  if (e.target.id==='player') nameInput(e.target)
})
document.addEventListener('input',e=>{
  const el = e.target
  if (composing || e.isComposing) return
  if (el.id==='player') nameInput(el)
  if (el.dataset.setting) {
    a[el.dataset.setting] = Number(el.value)
    el.nextElementSibling.value = el.value
    a.mute = false
    audioSettings(a)
    save()
    refreshSound()
  }
})
document.addEventListener('focusout',e=>{
  if (e.target.id==='player') {nameInput(e.target);e.target.value=a.name}
})
function refreshSound() {
  const b = $('[data-do="mute"]')
  b.innerHTML = icon(a.mute?'mute':'sound')
  b.title = a.mute?'開啟聲音':'靜音'
  b.ariaLabel = b.title
}
function stepper(k,n) {
  if (s) {
    const level = (s.level+n+3)%3
    act({kind:'level',level})
    a.level = level
  } else {
    const base = k==='bots'?1:0
    a[k] = base + (a[k]-base+n+3)%3
    app.innerHTML = lobby(a,directory)
  }
  save()
}
function pick(face) {
  if (!s || s.phase!=='pick' || current(s).id!==id) return
  act({kind:'pick',turn:s.game.turn,face})
}
document.addEventListener('pointerdown',()=>unlock(a))
document.addEventListener('click',e=>{
  const btn = e.target.closest('button[data-do]')
  if (!btn || btn.disabled || composing) return
  unlock(a)
  sound('click')
  const [action,param,choice] = btn.dataset.do.split(':')
  const n = Number(param)
  switch(action) {
    case 'close': modal.close();break
    case 'palette': showColors();break
    case 'color':
      modal.close()
      if (s) act({kind:'color',color:n})
      else {
        a.color = n
        const tag = $('.profile .id')
        tag.style.background = paint(n)
        tag.className = 'id c'+n%6
        save()
      }
      break
    case 'rules': dialog('遊戲規則',rules);break
    // 有滑鼠的裝置靠 :hover 高亮；觸控裝置沒有 hover，改成輕點切換。
    case 'food': if (!matchMedia('(hover:hover)').matches) btn.closest('.howto').classList.toggle('lit');break
    case 'history': dialog('回合紀錄',log(s));break
    case 'settings': settings();break
    case 'mute': a.mute=!a.mute; audioSettings(a);refreshSound();save();break
    case 'bots': case 'level': stepper(action,n);break
    case 'solo': {
      save()
      const state = makeRoom(a)
      for (let j=0;j<a.bots;j++) addBot(state)
      begin(state)
      update(state,0,true)
      break
    }
    case 'host': save();connect();break
    case 'refresh': refreshLobby();break
    case 'join': case 'reconnect': {
      save()
      connect(param,action==='reconnect')
      break
    }
    case 'ready': case 'bot': case 'again': case 'remove': act({kind:action,id:n}); break
    case 'pick': pick(n);break
    case 'info': dialog(nameOf(n),details(n));break
    case 'exit':
      dialog('離開遊戲？',`<p>${s.code ? (id?'其他玩家將暫停等待，你可以從大廳重新連線。':'房間會解散，其他玩家將各自與 AI 繼續遊戲。'):'這一局的進度將會消失。'}</p>
        <footer><button class="big pale" data-do="leave">離開</button><button class="big gold" data-do="close">繼續遊戲</button></footer>`)
      break
    case 'leave': home();break
    case 'vote': case 'force': act({kind:'vote',id:n,choice,force:action==='force'});break
  }
})
modal.addEventListener('cancel',()=>{if (modalType==='connecting') home()})
document.addEventListener('keydown',e=>{
  if (e.isComposing || composing || e.repeat || e.keyCode===229 || modal.open) return
  if (s?.phase==='pick' && /^[1-6]$/.test(e.key)) pick(Number(e.key))
})
document.addEventListener('pointermove',e=>{
  if (link && s && performance.now()-lastMove>55) {
    link.move(e.clientX/innerWidth,e.clientY/innerHeight)
    lastMove = performance.now()
  }
})
window.addEventListener('pagehide',()=>link?.shutdown())
window.addEventListener('pageshow',e=>{if (e.persisted) home()})
window.addEventListener('online',refreshLobby)
window.addEventListener('offline',refreshLobby)
home()
