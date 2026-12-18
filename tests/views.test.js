import {test} from 'node:test'
import assert from 'node:assert/strict'
import {makeRoom,addBot,begin,command,advance,current} from '../src/room.js'
import {board,lobby,rules,details} from '../src/views.js'

// 固定盤面：玩家 0 的狼人已有 4 星，拿 2 顆 4 點必定暴走。
function ragePick() {
  const s = makeRoom({name:'甲',color:1,level:1})
  addBot(s)
  begin(s)
  s.phase = 'pick'
  s.until = Date.now()+30000
  s.game.current = 0
  s.game.dice = [4,4,1]
  s.game.players[0].stars[4] = 4
  assert.ok(command(s,0,{kind:'pick',turn:s.game.turn,face:4}))
  return s
}
const heldStar = html => html.includes('rage-star held')
const prefs = {name:'甲',color:1,bots:2,level:1,mute:false}

test('暴走星留在餵食幕，暴走幕隨星星歸零一起消失',()=>{
  const s = ragePick()
  assert.deepEqual(s.events.map(e=>e.type),['feed','rage'])
  assert.equal(s.phase,'fx')
  assert.ok(heldStar(board(s,0,prefs)),'餵食幕')
  advance(s)
  assert.equal(s.events[0].type,'rage')
  assert.ok(!heldStar(board(s,0,prefs)),'暴走幕與星星一起消失')
  advance(s)
  assert.equal(s.phase,'roll')
  assert.ok(!heldStar(board(s,0,prefs)),'播完後消失')
})

test('暴走星掛在被選的那隻怪物上，對手視角與非暴走結算沒有',()=>{
  const s = ragePick()
  const mine = board(s,0,prefs)
  const card = mine.slice(mine.indexOf('id="p0-4"'),mine.indexOf('id="p0-5"'))
  assert.ok(heldStar(card))
  assert.ok(!heldStar(board(s,1,prefs)))
  const t = makeRoom({name:'甲',color:1,level:1})
  addBot(t)
  begin(t)
  t.phase = 'pick'
  t.until = Date.now()+30000
  t.game.current = 0
  t.game.dice = [4,1]
  t.game.players[0].stars[4] = 4
  command(t,0,{kind:'pick',turn:t.game.turn,face:4})
  assert.equal(t.events.at(-1).type,'evolve')
  assert.ok(!heldStar(board(t,0,prefs)))
})

test('說明書依序為重點規則、怪物、細節補充，細節留到最後',()=>{
  const required = ['先得到','15 分','每回合自動擲','首回合玩家會多 3 顆開局骰','全部帶走','沒帶走的骰子會留在桌上',
    '帶走的骰子會成為','每一個','成長','進化','暴走','不會發動成長效果','＜ 進化值','＝ 進化值','＞ 進化值']
  for (const text of required) assert.ok(rules.includes(text),text)
  assert.equal(rules.match(/class="food"/g).length,3,'三處「食物」框')
  assert.equal(rules.match(/class="foodsrc"/g).length,1)
  const order = ['帶走的骰子會成為','class="detail"','細節補充','30 秒','領先對手依分數']
  const at = order.map(x=>rules.indexOf(x))
  assert.ok(at.every(n=>n>=0),at.join())
  assert.deepEqual([...at].sort((a,b)=>a-b),at)
  assert.ok(rules.lastIndexOf('class="detail"')<rules.indexOf('細節補充'))
})

test('崩落與守護順序寫在石像鬼圖片下方，其他怪物沒有',()=>{
  const gargoyle = details(3)
  assert.ok(gargoyle.indexOf('<img')<gargoyle.indexOf('先扣石像鬼自己的星'))
  assert.ok(!details(1).includes('先扣石像鬼自己的星'))
  assert.ok(!rules.replace(gargoyle,'').includes('先扣石像鬼自己的星'))
})

test('大廳直接顯示玩法與說明書提示，但不含細節補充',()=>{
  const html = lobby(prefs)
  for (const text of ['先得到','全部帶走','沒帶走的骰子會留在桌上','請點右上方的說明書']) assert.ok(html.includes(text),text)
  assert.ok(!html.includes('細節補充'))
  assert.ok(!html.includes('30 秒'))
})

test('旋風鳥有隨機移除骰子的成長說明，只有它多一欄進化說明',()=>{
  assert.ok(details(5).includes('隨機移除中央 2 顆骰子，不足 2 顆時全部移除。'))
  assert.equal(rules.match(/<b>進化<\/b>　得 5 分/g).length,1)
  assert.ok(details(5).includes('每顆再得 1 分'))
  assert.ok(!details(4).includes('<b>進化</b>'))
})
