import {icon as i} from './icons.js'
import {asset} from './assets.js'
import {palette,colors,version,difficulties,isAI,current} from './room.js'
import {choices,previewMove,monsters,faces,cap,nameOf,goal} from './game.js'

export const h = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const art = (f,angry=false)=>`<img class="art" draggable="false" alt="" src="${asset((angry?'rage':'monster')+'-'+f+'.webp')}">`
export const paint = n => n<6 ? palette[n] : `linear-gradient(#878799 12%,${palette[n%6]} 78%)`
const tools = (a,playing=false)=>`<nav>${playing?round('history','history','回合紀錄'):''}
  ${round('rules','book','遊戲規則') }${round('mute',a.mute?'mute':'sound',a.mute?'開啟聲音':'靜音') }
  ${round('settings','gear','設定') }</nav>`
const round = (action,symbol,title)=>`<button class="round" data-do="${action}" title="${title}" aria-label="${title}">${i(symbol)}</button>`
export const badge = m=>`<span class="id c${m.color%6}" style="background:${paint(m.color)}">${h(m.name)}</span>`
const title = `<img class="title" src="${asset('title.webp')}" alt="招喚骰">`
const brand = `<div class="brand">${title}<small>v${version}</small></div>`
const total = n => `<span class="points">${i('trophy')}<b>${n}</b><small>/ ${goal}</small></span>`
function step(label,prop,value,symbol,locked=false) {
  return `<div class="step"><span>${i(symbol)}${label}</span><div>
  <button data-do="${prop}:-1" aria-label="減少${label}" ${locked?'disabled':''}>${i('left')}</button>
  <strong>${value}</strong><button data-do="${prop}:1" aria-label="增加${label}" ${locked?'disabled':''}>${i('right')}</button>
  </div></div>`
}
export function lobbyRooms({rooms=[],reconnect=[],message=''}={}) {
  const row = ({id,name,occupied,status},back=false)=>`<li><button class="room-option" data-do="${back?'reconnect':'join'}:${h(id)}">
    <span><strong>${h(name)}的房間</strong>${!back && status==='replacement'?'<small>對戰中・可補位</small>':''}</span>
    <span class="room-action">${back?'重新連線':`${occupied} / 4 · 加入 ${i('enter')}`}</span>
    </button></li>`
  return `${message ? `<p class="room-message" role="status">${h(message)}</p>` : ''}
    ${rooms.length || reconnect.length ? `<ul class="room-options">${reconnect.map(r=>row(r,true)).join('')}
      ${rooms.map(r=>row(r)).join('')}</ul>` : ''}`
}
export function lobby(a,directory={}) {
  return `<section class="lobby">
    <header><div class="profile">
      <span class="portrait">${art(1)}</span>
      <label class="id c${a.color%6}" style="background:${paint(a.color)}"><input aria-label="玩家 ID" id="player" autocomplete="off" spellcheck="false" value="${h(a.name)}">${i('pencil')}</label>
      ${round('palette','palette','選擇玩家顏色')}
    </div>${tools(a)}</header>
    <div class="welcome">
      <h1>${title}<span>CALL DICE</span></h1>
      <div class="panel menu">
        <button class="big gold start" data-do="solo">${i('play')}單人開始遊戲</button>
        <div class="selectors">
          ${step('AI 人數','bots',a.bots+' 人','party')}
          ${step('AI 難度','level',difficulties[a.level],'bot')}
        </div>
        <div class="separator"><b>多人連線</b></div>
        <button class="big blue" data-do="host" ${directory.disabled?'disabled':''}>${i('party')}創建房間</button>
        <section class="directory" aria-labelledby="rooms-heading">
          <div class="directory-heading"><h2 id="rooms-heading">大廳房間</h2>
            <button class="mini refresh" data-do="refresh" ${directory.disabled||directory.loading?'disabled':''}>${i('refresh')}刷新大廳</button>
          </div>
          <div id="room-list" aria-busy="${Boolean(directory.loading)}">${lobbyRooms(directory)}</div>
        </section>
      </div>
    </div>
    <aside class="panel guide" aria-label="遊戲玩法">${guide}</aside>
    <span class="version">v${version}</span></section>`
}
export function swatches(chosen,members=[],id) {
  return `<div class="swatches">${colors.map((c,n)=>{
    const used = members.some(m=>m.id!==id && m.color===n)
    return `<button style="background:${paint(n)}" class="${chosen===n?'selected':''}" title="${c}" aria-label="${c}" data-do="color:${n}" ${used?'disabled':''}>${used?'⊘':chosen===n?i('check'):''}</button>`
  }).join('')}</div>`
}
export function room(s,id,a) {
  const me = s.members.find(x=>x.id===id)
  const counting = s.phase==='count'
  return `<section class="room"><header>${brand}${tools(a)}</header>
    <div class="panel waiting"><h2>${h(s.members[0].name)}的房間 <small>${s.members.length} / 4</small></h2>
    <div class="seats">${[0,1,2,3].map((n)=>{
      const m = s.members[n]
      if (!m) return `<div class="seat empty"><span>${n+1}</span>等待玩家加入${!id?'<button class="mini" data-do="bot">＋ 加入 AI</button>':''}</div>`
      return `<div class="seat"><span>${n+1}</span>${badge(m)}<small>${!n?'房主':m.bot?'AI':''}${m===me?' · 你':''}</small>
        ${m===me&&!counting?round('palette','palette','選擇玩家顏色'):''}
        <strong class="${m.ready?'good':''}">${m.ready?'已準備':'未準備'}</strong>
        ${m.bot&&!id?round('remove:'+m.id,'close','移除 AI'):''}</div>`
    }).join('')}</div>
    ${step('AI 難度','level',difficulties[s.level],'bot',!!id||counting)}
    <div class="center">${counting?`<strong class="count">${s.tick}</strong>`:s.members.length<2?'等候大廳玩家加入，也可加入 AI':'全員準備後倒數開始'}</div>
    <footer><button class="big pale" data-do="leave">退出房間</button><button class="big ${me.ready?'grey':'gold'}" data-do="ready">${me.ready?'按下取消準備':'準備開始'}</button></footer>
    </div></section>`
}

const pips = [[],[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]]
export const die = (f,cls='')=>`<span aria-label="${f} 點" class="die d${f} ${cls}">${pips[f].map(n=>`<b style="grid-area:${Math.ceil(n/3)} / ${(n-1)%3+1}"></b>`).join('')}</span>`
function cube(f) {
  const adjacent = faces.filter(n=>n!==f && n!==7-f)
  const [a,b,c,d] = adjacent
  return `<span class="cube">${[f,7-f,a,d,b,c].map(n=>die(n)).join('')}</span>`
}
const starPatterns = `<svg width="0" height="0" aria-hidden="true" style="position:absolute"><defs>
  ${[['feed','#fff'],['skill','#ff383e']].map(([source,color])=>`
    <pattern id="star-${source}" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="${color}"/>
      <path d="M-1 7 7-1 M-1 1 1-1 M5 7 7 5" stroke="#808087" stroke-width="1.25"/>
    </pattern>`).join('')}
</defs></svg>`
const rageSvg = (cls,label,held='') => `<svg class="${cls}${held}" role="img" aria-label="${label}" viewBox="0 0 40 40"
  stroke-linecap="round" stroke-linejoin="round">
  <path d="M24 4 28 14 39 15 30.5 22 33 33 24 27 14 33 17 22 8 15 19 14Z"
    fill="#ff841e" stroke="#402239" stroke-width="2.2"/>
  <path d="M3 8 Q10 9 10 2 M11 11 Q12 6 17 6 M2 27 7 21 M5 33 10 27 M14 39 18 35"
    fill="none" stroke="#f97713" stroke-width="2.4"/>
</svg>`

// held：選骰後進入結算，暴走星沿用預覽時的位置，直到暴走動畫播完。
function starRow(n,f,preview,held=false) {
  const slots = Array(cap(f)).fill('').fill('filled',0,n)
  // 進化與暴走會歸零，依結算順序只取歸零前本隻怪物增加的星。
  let next = n
  for (const {type,changes,game} of preview?.frames??[]) {
    for (const change of changes) {
      if (change.p!==game.current || change.f!==f || change.n<=0) continue
      slots.fill(type==='feed'?'feed-star':'skill-star',next,next+change.n)
      next += change.n
    }
  }
  const stars = slots.map(cls=>`<em class="${cls}">${i('star')}</em>`).join('')
  return `<div class="stars">${stars}${preview?.outcome==='rage'?rageSvg('rage-star','即將暴走'):held?rageSvg('rage-star','即將暴走',' held'):''}</div>`
}
function player(s,p,own,previews,active) {
  const m = s.members[p], {stars,score} = s.game.players[p]
  const up = p===s.game.current
  // 暴走星只留到星星歸零的暴走幕之前，之後隨星星一起消失。
  const raging = own && up && s.phase==='fx' && s.events[0].type!=='rage' && s.events.some(e=>e.type==='rage')
  return `<div class="player ${own?'self':'other'} ${up?'up':''}" data-player="${p}">
    <div class="status">${badge(m)}<small>${m.proxy?'AI 代理':m.bot?'AI':own?'你':''}</small>
    ${up?'<b class="turnTag">行動中</b>':''}
    <span id="p${p}-0">${total(score)}</span></div>
    <div class="cards">${faces.map(f=>{
      const n = stars[f], hint = active && previews[f]
      const classes = [n?'alive':'back',n===cap(f)-1?'near':'',hint?'able '+hint.outcome:''].join(' ')
      return `<button class="card m${f} ${classes}" id="p${p}-${f}" data-do="${hint?'pick:':'info:'}${f}" data-face="${f}"
        aria-label="${nameOf(f)} ${n} 星，進化值 ${cap(f)}${hint?'，選取 '+f+' 點':''}">
        ${die(f)}<div class="creature">${art(f)}</div><b>${nameOf(f)}</b>
        ${own?starRow(n,f,hint,raging && f===s.events[0].face):''}
        <span class="fraction">${i('star')}${n}/${cap(f)}</span>
      </button>`
    }).join('')}</div>
  </div>`
}
function previewText(result) {
  const {outcome,gain,game} = result
  const f = result.frames[0].face
  if (outcome==='evolve') return '進化 +'+gain+' 分'
  if (outcome==='rage') return '暴走'+(gain?' +'+gain+' 分':'')
  return '成長 '+game.players[game.current].stars[f]+'/'+cap(f)
}
function diceRow(s,previews,active) {
  const game = s.game
  const grouped = choices(game)
  const fresh = game.dice.slice(-game.drawn)
  return `<div class="dice">${grouped.map(f=>{
    const amount = game.dice.filter(x=>x===f).length, rolls = fresh.filter(x=>x===f).length
    const result = previews[f]
    return `<button class="group ${result?.outcome||''}" data-face="${f}" data-do="pick:${f}" ${active?'':'disabled'}>
      <span class="heap">${Array.from({length:amount>3?1:amount},(_,j)=>s.phase==='roll'&&j<rolls?cube(f):die(f)).join('')}${amount>3?'<strong>×'+amount+'</strong>':''}</span>
      <b>${nameOf(f)}</b>
      ${result?`<small>${i(result.outcome==='rage'?'bolt':result.outcome==='grow'?'up':'star')}${previewText(result)}</small>`:''}
    </button>`
  }).join('')}</div>`
}
const delta = c => `${c.shield?'守護'+nameOf(c.shield)+'，':''}${c.f?nameOf(c.f):''}${c.n>0?'+':''}${c.n}${c.f?' 星':' 分'}`
function describe(s,event) {
  const affected = event.changes.filter(c=>c.p!==s.game.current)
  if (!affected.length && ['steal','hit','rage'].includes(event.type)) return event.face===5?'清空中央骰子':'對手沒有損失'
  return s.members.map((m,p)=>{
    const changes = affected.filter(c=>c.p===p)
    if (!changes.length) return ''
    return `<span>${h(m.name)}　${changes.map(delta).join('、')}</span>`
  }).join('')
}
const chooseTip = () => globalThis.matchMedia?.('(pointer:coarse)').matches ?
  '輕點選取，長按預覽效果' : '選取後會拿走該點數的所有骰子'
function center(s,active,previews) {
  const event = s.phase==='fx'?s.events[0]:null
  const who = h(current(s).name)
  if (event) {
    const {type,face,label} = event
    return `<div class="action ${type} m${face}">
      <div class="hero" id="hero">${art(face,type==='rage')}<span>${i(type==='rage'?'bolt':'star')}</span></div>
      <div><small>${who} · ${face} 點</small><strong>${label}</strong>
      <div class="effectText">${describe(s,event)}</div></div></div>
      <div class="kept">${s.game.dice.length ? '中央剩餘 '+s.game.dice.length+' 顆' : '中央沒有剩餘骰子'}
      ${choices(s.game).map(f=>`<span>${die(f)} × ${s.game.dice.filter(x=>x===f).length}</span>`).join('')}</div>`
  }
  return `<div class="prompt">
    <strong>${s.phase==='roll'?who+' 擲骰中':active?'輪到你了！選擇一種點數':who+' 正在選擇'}</strong>
    <span class="clock">${i('time')}<b id="time">30</b></span></div>
    ${diceRow(s,previews,active)}
    <div id="hint">${s.phase==='roll'?s.game.turn===1?'開局 3 顆 ＋ 本回合 3 顆':'本回合擲出 3 顆':active?chooseTip():'等待對手行動'}</div>`
}
export function board(s,id,a) {
  const p = s.members.findIndex(m=>m.id===id)
  const active = s.phase==='pick' && current(s).id===id && !isAI(current(s))
  const previews = {}
  if (s.phase==='pick') for (const f of choices(s.game)) previews[f] = previewMove(s.game,f)
  const opponents = Array.from({length:s.members.length-1},(_,j)=>player(s,(p+j+1)%s.members.length,false,{},false))
  return `<section class="board">
    ${active?starPatterns:''}
    <header>${brand}<button class="round exit" data-do="exit" aria-label="離開遊戲">${i('leave')}</button>
    <strong class="roundNo">第 ${Math.ceil(s.game.turn/s.members.length)} 輪</strong>${tools(a,true)}</header>
    <div class="opponents">${opponents.join('')}</div>
    <section class="table">${center(s,active,previews)}</section>
    ${player(s,p,true,previews,active)}
  </section>${overlay(s,id)}`
}
function overlay(s,id) {
  let body
  if (s.phase==='end') {
    const players = s.members.map((m,p)=>({m,...s.game.players[p]})).sort((a,b)=>b.score-a.score)
    const winner = players[0].m
    body = `<h2>${i('trophy')} ${winner.id===id?'你獲勝了！':h(winner.name)+' 獲勝！'}</h2>
      <div class="winners">${players.map(({m,score},n)=>`<div class="seat">${n+1} ${badge(m)} ${total(score)}</div>`).join('')}</div>
      <footer><button class="big pale" data-do="leave">回大廳</button>
      ${!s.code||!id?`<button class="big gold" data-do="again">${s.code?'回到房間':'再玩一局'}</button>`:'等待房主返回房間'}</footer>`
  } else if (s.phase==='count') body = `<h2>即將繼續遊戲</h2><div class="count">${s.tick}</div>`
  else if (s.phase==='pause') {
    const me = s.members.find(x=>x.id===id)
    const voters = s.members.filter(x=>!x.missing&&!isAI(x))
    body = `<h2>玩家斷線，已暫停</h2>
      <p>原玩家可回大廳按「重新連線」。</p>
      ${s.members.filter(x=>x.missing).map(m=>`<div class="lost">${badge(m)}
        ${m.open?'席位已開放，等候大廳玩家加入':`<div>${['wait','ai','open'].map((choice,j)=>{
          const votes = voters.filter(x=>(x.votes?.[m.id]||'wait')===choice).length
          return `<button class="mini ${(me.votes?.[m.id]||'wait')===choice?'chosen':''}" data-do="vote:${m.id}:${choice}">${['等待','AI 代理','開放席位'][j]} ${votes}/${voters.length}</button>`
        }).join('')}</div>${!id?`<div><button class="mini" data-do="force:${m.id}:ai">強制 AI 代理</button>
        <button class="mini" data-do="force:${m.id}:open">強制開放席位</button></div>`:''}`}</div>`).join('')}
      <button class="mini" data-do="exit">退出房間</button>`
  } else return ''
  return `<div class="overlay"><div class="panel waiting">${body}</div></div>`
}
const gargoyleNote = '崩落先扣石像鬼自己的星，再從星數最高的怪物開始保護。'
export function details(f) {
  const [name,limit,grow,rage,desc,evolve] = monsters[f]
  return `<div class="detail">${art(f)}<div><strong>${f} · ${name}　★ ${limit}</strong><p>${grow}</p>${evolve?`<p><b>進化</b>　${evolve}</p>`:''}<p><b>${rage}</b>　${desc}</p></div>
    ${f===3?`<p class="detail-note">${gargoyleNote}</p>`:''}</div>`
}

const star = `<span class="st">${i('star')}</span>`
const points = `<span class="pt">${i('trophy')}</span>`
// 「食物」是可聚焦的小框：滑鼠移上、鍵盤聚焦或（觸控）輕點，都會高亮第一句的「帶走的骰子會成為食物」。
const food = `<button type="button" class="food" data-do="food" aria-label="食物，點選高亮說明"><span aria-hidden="true">${die(5)}</span>食物</button>`
const example = (n,total,rage=false)=>`<span class="eg" role="img" aria-label="${n}/${total} 星${rage?'，旁邊多一顆暴走星':''}">
  <span class="stars">${Array.from({length:total},(_,k)=>`<em class="${k<n?'filled':''}">${i('star')}</em>`).join('')}</span>${rage?rageSvg('rage-mark','暴走星'):''}</span>`
const outcome = (kind,name,when,sample,text)=>`<li class="out ${kind}">
  <div class="verdict"><b>${name}</b><small>${when}</small>${sample}</div><div class="effect">${text}</div></li>`

// 大廳與說明書共用同一份重點規則；compact 只調整版面，文字不變。
export const howto = (compact=false)=>`<div class="howto${compact?' compact':''}">
  <p class="goal">${points}先得到 <b>15 分</b>就獲勝。</p>
  <p>每回合自動擲 <b>3 顆</b>骰子。<small class="note">＊注意：首回合玩家會多 3 顆開局骰。</small></p>
  <p class="take">玩家只需從桌上選擇一個點數，並將相同點數的骰子<b>全部帶走</b>。<small>沒帶走的骰子會留在桌上。</small></p>
  <p class="feed"><span class="foodsrc">帶走的骰子會成為${food}</span>，餵給該點數的怪物：</p>
  <ul>
    <li class="each">每一個${food}會使怪物提升 1 星${star}。</li>
    ${outcome('grow','成長','星數 ＜ 進化值',example(3,5),
      `保留${star}並發動成長效果。<small class="note">＊注意：吃${food}才會發動成長效果。因為效果增加的${star}不會發動成長效果。</small>`)}
    ${outcome('evolve','進化','星數 ＝ 進化值',example(5,5),
      `清空${star}，獲得${star}數量的分數${points}。<small class="note">＊注意：不會發動成長效果。</small>`)}
    ${outcome('rage','暴走','星數 ＞ 進化值',example(5,5,true),
      `清空${star}，發動暴走效果。`)}
  </ul></div>`
export const guide = `${howto(true)}<p class="more">${i('book')}完整說明與怪物效果請點右上方的說明書。</p>`
export const rules = `${howto()}<h3>怪物效果</h3>${faces.map(details).join('')}
  <h3>細節補充</h3>
  <p>每回合限時 30 秒，30 秒內未選由 AI 代選一次。</p>
  <p>領先對手依分數、總星數、出手先後決定。怪物同星選點數較大的。</p>
  <p>失去所有星的怪物回到未召喚狀態。</p>`
export function log(s) {
  return s.history.map(e=>`<div class="entry"><b>#${e.turn} · ${h(e.name)}</b>　${e.text}
  <p>${e.details.map(c=>h(c.name)+' '+delta(c)).join(' ｜ ')}</p></div>`).join('')||'尚無回合紀錄'
}
