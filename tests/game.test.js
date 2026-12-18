import {test} from 'node:test'
import assert from 'node:assert/strict'
import {startGame,resolve,previewMove,chooseAI,faces,cap,nextTurn,goal,choices} from '../src/game.js'

function setup(dice,starLists,scores=[]) {
  const g = startGame(starLists.length,0)
  g.dice = dice
  starLists.forEach((stars,i)=>{
    Object.assign(g.players[i].stars,stars)
    g.players[i].score=scores[i]??0
  })
  return g
}
const times=(f,n)=>Array(n).fill(f)
test('開局六骰，移除同點數，保留餘骰，再擲三顆',()=>{
  const g = startGame(4)
  assert.equal(g.dice.length,6)
  g.dice = [4,1,4,5,5,3]
  const after=resolve(g,4).game
  assert.deepEqual(after.dice,[1,5,5,3])
  assert.equal(after.players[g.current].stars[4],2)
  assert.equal(nextTurn(after).dice.length,7)
  assert.throws(()=>resolve(g,6))
})
test('史萊姆補星不連鎖，預測不修改原局',()=>{
  const g = setup([1],[{},{}])
  assert.equal(resolve(g,1).game.players[0].stars[1],2)
  assert.equal(g.players[0].stars[1],0)
  g.players[0].stars[1]=3
  const r = resolve(g,1)
  assert.deepEqual(r.frames.map(f=>f.type),['feed','grow','evolve'])
  assert.equal(r.gain,5)
  assert.equal(r.game.players[0].stars[1],0)
})
test('達到進化值直接進化，超量直接暴走，不先成長',()=>{
  for (const f of faces) {
    const g = setup(times(f,cap(f)),[{},{}])
    const r=resolve(g,f)
    assert.equal(r.gain,f===5 ? 5 : cap(f))
    assert.equal(r.game.players[0].stars[f],0)
    assert.deepEqual(r.frames.map(x=>x.type),['feed','evolve'])
    g.dice.push(f)
    const rage = resolve(g,f)
    assert.deepEqual(rage.frames.map(x=>x.type),['feed','rage'])
    assert.equal(rage.gain,0)
    assert.equal(rage.game.players[0].stars[f],0)
  }
})
test('狼嚎由守護分攤，剩餘傷害回到原目標',()=>{
  const g = setup([4,4],[{4:4},{1:4,3:1},{2:2,3:4},{3:2,5:4}])
  const r = resolve(g,4)
  assert.deepEqual(r.game.players.map(p=>p.stars.slice(1)),[
    [0,0,0,0,0,0],[2,0,0,0,0,0],[0,2,1,0,0,0],[0,0,0,0,3,0]])
  assert.equal(r.frames[1].changes.find(c=>c.p===1 && c.f===3).shield,1)
})
test('崩落先打守護，再保護星數高且點數大的怪物',()=>{
  const g = setup(times(3,7),[{}, {1:4,2:3,3:3,4:1,5:3,6:1}])
  assert.deepEqual(resolve(g,3).game.players[1].stars.slice(1),[4,2,0,0,3,0])
})
test('偷取守護的一星後進化，對手無星時不會憑空增加',()=>{
  const g = setup([2],[{2:3},{1:4,3:1}])
  const r = resolve(g,2)
  assert.equal(r.gain,5)
  assert.deepEqual(r.game.players[1].stars.slice(1),[4,0,0,0,0,0])
  assert.equal(resolve(setup([2],[{},{}]),2).game.players[0].stars[2],1)
})
test('目標優先看分數、總星數、相對順序，再選較大點數',()=>{
  const g = setup([4],[{2:2,5:2},{6:2},{1:1},{1:2,4:2}],[8,8,10,8])
  g.current = 2
  assert.equal(resolve(g,4).game.players[3].stars[4],1)
  g.players[1].score=9
  assert.equal(resolve(g,4).game.players[1].stars[6],1)
})
test('大搶劫只收實際分數，也可觸發 15 分勝利',()=>{
  const r = resolve(setup(times(2,6),[{},{},{},{}],[13,0,3,5]),2)
  assert.deepEqual(r.game.players.map(p=>p.score),[15,0,2,4])
  assert.equal(r.win,true)
})
test('旋風鳥只在結算抽骰，可移除兩顆同點數骰子，餘骰不足時全移除',t=>{
  const g = setup([5,2,1,2,4,5],[{},{}])
  const one = setup([5,6],[{},{}])
  const none = setup([5,5],[{},{}])
  const samples = [.52,.04,0]
  const random = t.mock.method(Math,'random',()=>samples.shift())
  const preview = previewMove(g,5)
  assert.equal(preview.removeCount,2)
  assert.equal(preview.game.players[0].stars[5],2)
  assert.deepEqual(preview.game.dice,[2,1,2,4])
  assert.equal(previewMove(one,5).removeCount,1)
  assert.equal(previewMove(none,5).removeCount,0)
  assert.ok(choices(g).includes(chooseAI(g,2)))
  assert.equal(random.mock.callCount(),0)

  const result = resolve(g,5)
  assert.deepEqual(result.frames.map(f=>f.type),['feed','grow'])
  assert.deepEqual(result.frames[0].game.dice,[2,1,2,4])
  assert.deepEqual(result.game.dice,[1,4])
  assert.match(result.frames[1].label,/2、2 點/)
  assert.deepEqual(g.dice,[5,2,1,2,4,5])
  const lastDie = resolve(one,5)
  assert.deepEqual(lastDie.game.dice,[])
  assert.match(lastDie.frames[1].label,/6 點/)
  assert.deepEqual(resolve(none,5).frames.map(f=>f.type),['feed'])
  assert.equal(random.mock.callCount(),3)
})
test('旋風鳥進化含餘骰，暴走清場且扣星',()=>{
  assert.equal(cap(5),7)
  const g = setup([1,3,3,5,5,6],[{5:5},{1:1}])
  const r = resolve(g,5)
  assert.equal(r.gain,9)
  assert.equal(r.game.dice.length,0)
  g.dice.push(5)
  const rage=resolve(g,5)
  assert.equal(rage.gain,0)
  assert.equal(rage.game.dice.length,0)
  assert.equal(rage.game.players[1].stars[1],0)
})
test('惡魔不扣到負分，史萊姆暴走每人各扣兩星',()=>{
  assert.deepEqual(resolve(setup(times(6,5),[{},{},{}],[3,1,5]),6).game.players.map(p=>p.score),[3,0,3])
  const g=setup(times(1,6),[{}, {2:4},{4:1}])
  assert.equal(resolve(g,1).game.players[1].stars[2],2)
  assert.equal(resolve(g,1).game.players[2].stars[4],0)
})
test('困難與普通 AI 會取得勝利，完整對局不產生非法星數及分數',()=>{
  const win = setup([3,2,5,1],[{1:3},{}],[10,11])
  for (const level of [1,2]) assert.equal(chooseAI(win,level),1)
  for (const size of [2,3,4]) for (let k=0;k<15;k++) {
    let game = startGame(size)
    for (let turn=0;turn<200;turn++) {
      const f = chooseAI(game,k%2)
      assert.ok(choices(game).includes(f))
      const result = resolve(game,f)
      for (const p of result.game.players) {
        assert.ok(p.score>=0)
        for (const face of faces) assert.ok(p.stars[face]>=0 && p.stars[face]<cap(face))
      }
      if (result.win) {
        assert.ok(result.game.players[game.current].score>=goal)
        break
      }
      game = nextTurn(result.game)
    }
    assert.ok(game.turn<200)
  }
})
