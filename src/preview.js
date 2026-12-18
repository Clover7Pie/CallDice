import './preview.css'
import {monsters,nameOf,previewMove} from './game.js'
import {icon} from './icons.js'

function tooltip(face,stars,removeCount) {
  const [name,limit,grow,rage,desc,evolve] = monsters[face]
  const dice = removeCount ? `<span class="removal-dice" role="img" aria-label="隨機移除 ${removeCount} 顆骰子，點數未知">
    ${'<span class="die removal-die" aria-hidden="true">?</span>'.repeat(removeCount)}</span>` : ''
  return `<div class="monster-tip" role="tooltip" id="monster-tip">
    <div><strong>${name}</strong> ${face} 點 <span>${icon('star')} ${stars}/${limit}</span></div>
    <p><b>成長</b>${grow}${dice}</p>
    ${evolve?`<p><b class="evolve">進化</b>${evolve}</p>`:''}
    <p><b class="rage">暴走</b><strong>${rage}</strong>　${desc}</p>
  </div>`
}

// 優先在卡片附近的空白放說明，空間不足時避開指向的按鈕與倒數。
function placeTip(board,anchor,tip) {
  const {width,height} = tip.getBoundingClientRect()
  const a = anchor.getBoundingClientRect()
  const cx = a.left+a.width/2, cy = a.top+a.height/2
  const rects = selector=>[...board.querySelectorAll(selector)].map(el=>el.getBoundingClientRect())
  const boxes = rects('header,.other,.self .cards,.self .status>*,.prompt strong,.group,.action,.guard-line')
  const important = [a,...rects('.impact,.clock')]
  const xs = [cx-width/2], ys = [cy-height/2]
  for (const r of [...important,...boxes]) {
    xs.push(r.right+12,r.left-width-12)
    ys.push(r.bottom+12,r.top-height-12)
  }
  // 長箭頭的外接矩形可能涵蓋整桌，只需避開線條本身。
  const line = board.querySelector('.steal-line')
  if (line) {
    const length = line.getTotalLength()
    for (let d=0;d<length;d+=12) {
      const {x,y} = line.getPointAtLength(d)
      boxes.push(new DOMRect(x-5,y-5,10,10))
    }
  }
  const positions = (values,max)=>new Set(values.map(v=>Math.max(6,Math.min(Math.round(v),max-6))))
  const lefts = positions(xs,document.documentElement.clientWidth-width)
  const tops = positions(ys,innerHeight-height)
  let best = Infinity
  for (const x of lefts) for (const y of tops) {
    const overlap = r=>Math.max(0,Math.min(x+width,r.right+6)-Math.max(x,r.left-6))*
      Math.max(0,Math.min(y+height,r.bottom+6)-Math.max(y,r.top-6))
    const cost = Math.hypot(x+width/2-cx,y+height/2-cy)+important.reduce((n,r)=>n+overlap(r)*100,0)+
      boxes.reduce((n,r)=>n+overlap(r),0)
    if (cost<best) {
      best = cost
      tip.style.left = x+'px'
      tip.style.top = y+'px'
    }
  }
}

function stealPath(board,{from,to,guardedTarget},compact) {
  // 由較近的外側繞過骰子與倒數，兩端分別在卡片下方與上方。
  const dice = [...board.querySelectorAll('.group,.prompt>*')].map(el=>el.getBoundingClientRect())
  const left = Math.max(6,Math.min(...dice.map(r=>r.left))-22)
  const right = Math.min(innerWidth-6,Math.max(...dice.map(r=>r.right))+22)
  let side = from.x+to.x<left+right ? left : right
  const pad = compact?13:21
  let start = from.y+pad, x = from.x, path = `M${x} ${start}`
  if (from.firstRow) {
    // 手機第一排從卡片間隙出發，沿玩家面板的邊緣繞開第二排。
    const rightExit = guardedTarget ? guardedTarget.firstRow : from.x>from.panel.left+from.panel.width/2
    const dx = rightExit?1:-1
    side = rightExit?right:left
    x = rightExit?from.panel.right+3:from.panel.left-3
    start = from.panel.bottom+6
    path = `M${from.x+dx*12} ${from.y} H${x-dx*5} Q${x} ${from.y} ${x} ${from.y+5} V${start}`
  }
  const top = Math.max(start,Math.min(...dice.map(r=>r.top))-10)
  path += ` C${x} ${top},${side} ${start},${side} ${top}`
  if (compact && to.aboveStatus) {
    const dx = Math.sign(to.x-side)
    return `${path} V${to.y-10} Q${side} ${to.y} ${side+dx*10} ${to.y} H${to.x-dx*14}`
  }
  const end = to.y-pad
  const bottom = compact ? end-16 : Math.min(end,Math.max(...dice.map(r=>r.bottom))+12)
  return `${path} V${bottom} C${side} ${end},${to.x} ${bottom},${to.x} ${end}`
}

function guardPath(a,b,compact,theft) {
  const pad = compact?11:18
  if (b.firstRow) {
    if (a.firstRow) {
      if (!b.n) return `M${a.x+9} ${a.y} H${b.x-11}`
      // 崩落時同排有其他扣星數字，從下緣匯入盾牌。
      const y = a.y+14
      return `M${a.x} ${a.y+9} Q${a.x} ${y} ${a.x+6} ${y} H${b.x-10} Q${b.x} ${y} ${b.x} ${b.y+9}`
    }
    const x = b.panel.right+3, y = a.y+18
    return `M${a.x} ${a.y+9} Q${a.x} ${y} ${a.x+9} ${y} H${x-6}
      Q${x} ${y} ${x} ${y-6} V${b.y+6} Q${x} ${b.y} ${x-6} ${b.y} H${b.x+11}`
  }
  const bend = a.y+pad+Math.min(compact?14:46,Math.abs(a.x-b.x)*.3+10)
  const offset = Math.sign(a.x-b.x)*(theft?pad*.7:5)
  return `M${a.x} ${a.y+pad} C${a.x} ${bend},${b.x+offset*2} ${bend},${b.x+offset} ${b.y+pad}`
}

function collectImpacts(game,face,frames) {
  const marks = new Map(), guards = []
  let theft
  function mark(p,f) {
    const id = `#p${p}-${f}`
    if (!marks.has(id)) marks.set(id,{id,f,own:p===game.current,n:0,blocked:0})
    return marks.get(id)
  }
  // 跳過餵食與進化、暴走時的歸零，只標技能影響與得分。
  for (const {type,changes} of frames) {
    if (type==='feed') continue
    for (const {p,f,n,shield} of changes) {
      if (p===game.current && f && n<0) continue
      const target = mark(p,shield||f)
      target.n += n
      if (shield) {
        const stone = mark(p,f)
        stone.blocked -= n
        guards.push([target,stone])
      }
      if (type==='steal' && n<0) {
        theft = {from:mark(p,f),to:mark(game.current,face),guardedTarget:shield?target:null}
      }
    }
  }
  return {marks:[...marks.values()],guards,theft}
}

function drawImpacts(board,layer,game,face,frames) {
  const {marks,guards,theft} = collectImpacts(game,face,frames)
  const compact = matchMedia('(max-width:760px)').matches
  for (const m of marks) {
    const {f,n,blocked,own} = m
    const el = board.querySelector(m.id)
    const r = el.getBoundingClientRect()
    m.x = f ? r.left+r.width/2 : r.left-(compact?14:24)
    m.y = !f ? r.top+r.height/2 : own ? r.top-(compact?18:28) : r.bottom+(compact?12:29)
    if (f && own) {
      const tag = board.querySelector('.self .turnTag')?.getBoundingClientRect()
      m.aboveStatus = tag && m.x<tag.right+20
      if (m.aboveStatus) m.y = tag.top-(compact?16:21)
    }
    if (f && !own) {
      el.classList.add(blocked?'protect':'target')
      m.panel = el.closest('.other').getBoundingClientRect()
      m.firstRow = r.bottom<m.panel.bottom-20
      if (m.firstRow) m.y = r.bottom+10
    }
    const signed = (n>0?'+':'')+n
    const label = f ? `${nameOf(f)} ${signed} 星` : `${signed} 分`
    layer.insertAdjacentHTML('beforeend',`<div class="impact" style="left:${m.x}px;top:${m.y}px">
      ${n?`<span class="${n>0?'plus':'minus'}" role="img" aria-label="${label}">${signed}</span>`:''}
      ${blocked?`<span class="shield" role="img" aria-label="守護 ${blocked} 星">
        <svg viewBox="0 0 32 36" aria-hidden="true"><path d="M16 2 Q23 6 30 6 C30 21 28 28 16 34 C4 28 2 21 2 6 Q9 6 16 2Z"/></svg>
        ${blocked}</span>`:''}
    </div>`)
    m.badge = layer.lastElementChild
  }
  if (!guards.length && !theft) return
  for (const m of marks) {
    if (m.n && m.blocked) {
      const r = m.badge.querySelector('.shield').getBoundingClientRect()
      m.x = r.left+r.width/2
    }
  }
  const lines = guards.map(([a,b])=>`<path class="guard-line" role="img" aria-label="守護箭頭"
    d="${guardPath(a,b,compact,theft)}"/>`)
  if (theft) lines.push(`<path class="steal-line" role="img" aria-label="偷星箭頭"
    d="${stealPath(board,theft,compact)}"/>`)
  layer.insertAdjacentHTML('afterbegin',`<svg class="arrows" width="100%" height="100%">
    <defs><marker id="arrow-tip" markerWidth="4" markerHeight="4" refX="3.6" refY="2" orient="auto">
      <path d="M0 0 L4 2 0 4 1 2Z" fill="currentColor"/>
    </marker></defs>${lines.join('')}</svg>`)
}

export function bindPreviews(board,game) {
  const controller = new AbortController()
  const on = (node,type,fn)=>node.addEventListener(type,fn,{signal:controller.signal})
  const button = e=>e.target.closest('.group,.card')
  let anchor,layer,hold,held
  function clear() {
    clearTimeout(hold)
    if (!anchor) return
    anchor.removeAttribute('aria-describedby')
    board.querySelectorAll('.linked,.target,.protect').forEach(el=>el.classList.remove('linked','target','protect'))
    layer.remove()
    anchor = layer = null
  }
  function show(el) {
    if (!el || el===anchor) return
    clear()
    anchor = el
    const face = Number(el.dataset.face)
    const player = el.closest('.player')?.dataset.player ?? game.current
    const preview = el.matches('.group:enabled,.card.able') ? previewMove(game,face) : null
    layer = document.createElement('div')
    layer.className = 'preview'
    layer.innerHTML = tooltip(face,game.players[player].stars[face],preview?.removeCount)
    board.append(layer)
    el.setAttribute('aria-describedby','monster-tip')
    if (preview) {
      board.querySelectorAll(`.self .card[data-face="${face}"],.group[data-face="${face}"]`)
        .forEach(node=>node.classList.add('linked'))
      drawImpacts(board,layer,game,face,preview.frames)
    }
    placeTip(board,el,layer.querySelector('.monster-tip'))
  }
  on(board,'pointerover',e=>{if (e.pointerType!=='touch') show(button(e))})
  on(board,'pointerout',e=>{
    if (e.pointerType!=='touch' && anchor && !anchor.contains(e.relatedTarget)) clear()
  })
  on(board,'focusin',e=>{if (e.target.matches(':focus-visible')) show(button(e))})
  on(board,'focusout',e=>{if (e.target===anchor) clear()})
  on(board,'pointerdown',e=>{
    held = null
    clear()
    const el = button(e)
    if (e.pointerType==='touch' && el) {
      hold = setTimeout(()=>{
        held = el
        show(el)
      },380)
    }
  })
  on(board,'pointerup',()=>clearTimeout(hold))
  on(board,'pointercancel',clear)
  on(board,'click',e=>{
    if (held && button(e)===held) {
      held = null
      e.stopPropagation()
    }
  })
  on(window,'keydown',e=>{if (e.key==='Escape') clear()})
  on(window,'blur',clear)
  on(window,'resize',clear)
  on(window,'scroll',clear)
  return ()=>{clear(); controller.abort()}
}
