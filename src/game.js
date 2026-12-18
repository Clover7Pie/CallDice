export const goal = 15
export const faces = [1, 2, 3, 4, 5, 6]
export const monsters = [
  null,
  ['史萊姆', 5, '補充 1 星，再檢查進化。', '黏液噴發', '每位對手星數最多的怪物失去 2 星。'],
  ['哥布林', 5, '偷取領先對手星數最多的怪物 1 星。', '大搶劫', '從每位有分數的對手身上搶走 1 分。'],
  ['石像鬼', 6, '守護常駐，有星時代替己方怪物承受扣星和偷星，超出的傷害由原目標承受。', '崩落', '每位對手的所有怪物各失去 1 星。'],
  ['狼人', 5, '領先對手星數最多的怪物失去 1 星。', '狼嚎', '每位對手星數最多的怪物失去 3 星。'],
  ['旋風鳥', 7, '隨機移除中央 2 顆骰子，不足 2 顆時全部移除。', '龍捲', '清空中央，每位對手星數最多的怪物失去 1 星。', '得 5 分，場中央剩下的骰子每顆再得 1 分，之後清空中央。'],
  ['惡魔', 4, '每位對手星數最多的怪物失去 1 星。', '血之契約', '每位對手失去 2 分，最低 0 分。']
]
export const nameOf = f => monsters[f][0]
export const cap = f => monsters[f][1]
export const sum = a => a.reduce((s, n) => s + n, 0)
export const choices = game => faces.filter(f => game.dice.includes(f))
export const roll = n => Array.from({length:n}, () => 1 + Math.floor(Math.random() * 6))

export function startGame(count, first = Math.floor(Math.random() * count)) {
  return {
    players: Array.from({length:count}, () => ({score:0, stars:Array(7).fill(0)})),
    current:first, turn:1, dice:roll(6), drawn:6
  }
}

export function nextTurn(game, extra = roll(3)) {
  return {...game, turn:game.turn+1, current:(game.current+1)%game.players.length,
    dice:[...game.dice, ...extra], drawn:extra.length}
}

function copy(game) {
  return {...game, players:game.players.map(p => ({...p, stars:p.stars.slice()}))}
}

// 依出手順序排列，穩定排序讓同分同星的最近玩家優先。
function opponents(game) {
  const {players, current} = game
  return Array.from({length:players.length-1}, (_,i) => (current+i+1)%players.length)
    .sort((a,b) => players[b].score-players[a].score || sum(players[b].stars)-sum(players[a].stars))
}

export function resolve(before, face, record = true) {
  return resolveMove(before,face,record,Math.random)
}

export function previewMove(before, face, record = true) {
  return resolveMove(before,face,record)
}

function resolveMove(before, face, record, random) {
  if (!faces.includes(face) || !before.dice.includes(face)) throw Error('場上沒有這個點數')
  const game = copy(before)
  const {players, current} = game
  const me = players[current], others = opponents(before), leader = others[0]
  const frames = []
  let changes = [], removeCount = 0
  function frame(type, label) {
    if (!record) return
    frames.push({type, label, face, changes, game:copy(game)})
    changes = []
  }
  function change(p,f,n,shield=0) {
    if (!n) return
    if (f) players[p].stars[f] += n
    else players[p].score += n
    if (record) changes.push({p,f,n,shield})
  }
  function hit(p, damage, all = false) {
    const stars = players[p].stars
    const ranked = faces.filter(f => stars[f]).sort((a,b) => stars[b]-stars[a] || b-a)
    if (!ranked.length) return 0
    // 崩落先打石像鬼本身，依受擊前星數決定其餘保護順序。
    const targets = all ? [3, ...ranked.filter(f => f !== 3)] : [ranked[0]]
    let lost = 0
    for (const f of targets) {
      const guarded = f === 3 ? 0 : Math.min(stars[3], damage)
      change(p,3,-guarded,f)
      const direct = Math.min(stars[f], damage-guarded)
      change(p,f,-direct)
      lost += direct + guarded
    }
    return lost
  }

  game.dice = before.dice.filter(d => d !== face)
  const count = before.dice.length-game.dice.length
  const summoned = !me.stars[face]
  change(current,face,count)
  frame('feed', (summoned ? '召喚' : '餵食') + nameOf(face) + '　+' + count + ' 星')

  // 只有玩家拿骰會觸發成長，效果給的星只參加下方的檢查。
  if (me.stars[face] < cap(face)) {
    switch (face) {
      case 1:
        change(current,1,1)
        frame('grow','史萊姆補充 1 星')
        break
      case 2: {
        const stolen = hit(leader,1)
        change(current,2,stolen)
        frame('steal',stolen ? '哥布林偷取 1 星' : '對手沒有可偷的星星')
        break
      }
      case 3: frame('shield','石像鬼展開守護'); break
      case 4: frame('hit',hit(leader,1) ? '狼人突襲' : '對手沒有可攻擊的怪物'); break
      case 5: {
        removeCount = Math.min(2,game.dice.length)
        if (!removeCount || !random) break
        const remaining = game.dice.slice(), removed = []
        for (let i=0;i<removeCount;i++) {
          const index = Math.floor(random()*remaining.length)
          removed.push(...remaining.splice(index,1))
        }
        game.dice = remaining
        frame('grow',`旋風鳥移除 ${removeCount} 顆骰子（${removed.join('、')} 點）`)
        break
      }
      case 6:
        others.forEach(p => hit(p,1))
        frame('hit','惡魔襲擊所有對手')
        break
    }
  }
  const stars = me.stars[face]
  let outcome = 'grow'
  if (stars === cap(face)) {
    outcome = 'evolve'
    // 旋風鳥進化固定 5 分，場中央剩下的骰子每顆再 1 分，算完收回。
    const base = face === 5 ? 5 : stars
    const bonus = face === 5 ? game.dice.length : 0
    if (face === 5) game.dice = []
    change(current,face,-stars)
    change(current,0,base+bonus)
    frame('evolve',nameOf(face)+'進化！ +'+(base+bonus)+' 分'+(bonus ? '（含餘骰 '+bonus+' 分）' : ''))
  } else if (stars > cap(face)) {
    outcome = 'rage'
    change(current,face,-stars)
    switch (face) {
      case 1: others.forEach(p => hit(p,2)); break
      case 2:
        for (const p of others) {
          if (players[p].score > 0) {
            change(p,0,-1)
            change(current,0,1)
          }
        }
        break
      case 3: others.forEach(p => hit(p,1,true)); break
      case 4: others.forEach(p => hit(p,3)); break
      case 5:
        game.dice = []
        others.forEach(p => hit(p,1))
        break
      case 6: others.forEach(p => change(p,0,-Math.min(2,players[p].score))); break
    }
    frame('rage',nameOf(face)+'暴走！'+monsters[face][3])
  }
  return {game, frames, outcome, removeCount, win:me.score >= goal, gain:me.score-before.players[current].score}
}

function value(game,p) {
  const {stars,score} = game.players[p]
  return score * (score >= goal ? 100 : 1) +
    sum(faces.map(f => stars[f] * (f === 3 ? .65 : .47) + (stars[f] === cap(f)-1 ? .3 : 0)))
}
function advantage(game,p) {
  const threat = game.players.map((_,i) => i===p ? 0 : value(game,i))
  return value(game,p)-Math.max(...threat)*.65-sum(threat)*.12
}

// 困難模式枚舉三骰 56 種組合，依排列數加權；不讀取實際下一擲。
const possibilities = []
for (const a of faces) for (const b of faces) for (const c of faces) {
  if (a<=b && b<=c) possibilities.push([[a,b,c],a===c ? 1 : a===b || b===c ? 3 : 6])
}
function forecast(game) {
  const p = game.current
  let total = 0
  for (const [dice,weight] of possibilities) {
    const next = nextTurn(game,dice)
    const outcomes = choices(next).map(f => previewMove(next,f,false).game)
    const best = outcomes.sort((a,b) => advantage(b,next.current)-advantage(a,next.current))[0]
    total += weight*advantage(best,p)
  }
  return total/216
}

// 旋風鳥成長會改變留給下一位玩家的骰子，按每組點數能抽出的配對數加權。
function forecastMove({game,removeCount}) {
  if (!removeCount) return forecast(game)
  if (removeCount===game.dice.length) return forecast({...game,dice:[]})
  const values = choices(game)
  const counts = values.map(f => game.dice.filter(d => d===f).length)
  let total = 0, pairs = 0
  for (let i=0;i<values.length;i++) for (let j=i;j<values.length;j++) {
    const weight = i===j ? counts[i]*(counts[i]-1)/2 : counts[i]*counts[j]
    if (!weight) continue
    const dice = game.dice.slice()
    dice.splice(dice.indexOf(values[i]),1)
    dice.splice(dice.indexOf(values[j]),1)
    total += weight*forecast({...game,dice})
    pairs += weight
  }
  return total/pairs
}

export function chooseAI(game, level = 1) {
  const moves = choices(game)
  if (level === 0 && Math.random() < .35) return moves[Math.floor(Math.random()*moves.length)]
  let best = -Infinity, face = moves[0]
  for (const f of moves) {
    const result = previewMove(game,f,false)
    if (result.win) return f
    const score = level === 0 ? result.gain+Math.random() :
      level === 2 ? forecastMove(result) : advantage(result.game,game.current)
    if (score > best) { face = f; best = score }
  }
  return face
}
