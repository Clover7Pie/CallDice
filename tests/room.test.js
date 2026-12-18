import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {cleanName,makeRoom,join,begin,disconnect,command,advance,takeOver,current,addBot,settleProxies,version} from '../src/room.js'
function two() {
  const s = makeRoom({name:'甲',color:1,level:1},'ABC123')
  join(s,{name:'乙',color:1})
  return s
}
test('十個可見字、顏色互斥、訪客不可加 AI',()=>{
  assert.equal(cleanName('甲乙丙丁戊己庚辛壬👪甲'),'甲乙丙丁戊己庚辛壬👪')
  const s = two()
  assert.notEqual(s.members[0].color,s.members[1].color)
  assert.ok(!command(s,1,{kind:'color',color:1}))
  assert.ok(!command(s,1,{kind:'bot'}))
})
test('倒數鎖房，取消中止，離開全員取消',()=>{
  const s = two()
  for (const id of [0,1]) command(s,id,{kind:'ready'})
  assert.equal(s.tick,3)
  assert.ok(join(s,{name:'丙'}).error)
  command(s,1,{kind:'ready'})
  assert.equal(s.phase,'room')
  command(s,1,{kind:'ready'})
  advance(s)
  disconnect(s,1)
  assert.equal(s.phase,'room')
  assert.ok(!s.members[0].ready)
  assert.equal(s.members.length,1)
})
test('30 秒從擲骰完成開始，逾時只代選一次，阻擋越權與過期指令',()=>{
  const s = two()
  begin(s)
  advance(s)
  assert.ok(s.until-Date.now()>29950)
  const action = {kind:'pick',face:s.game.dice[0],turn:1}
  assert.ok(!command(s,1-current(s).id,action))
  assert.ok(!command(s,current(s).id,{...action,turn:0}))
  s.until = Date.now()-1
  assert.ok(!command(s,current(s).id,action))
  advance(s)
  assert.equal(s.phase,'fx')
  assert.match(s.events[0].label,/AI 代選/)
  assert.ok(!current(s).bot)
  assert.ok(!command(s,current(s).id,action))
})
test('全員同意開放後接手原分數，原憑證無法搶回',()=>{
  const s=two()
  join(s,{name:'丙'})
  begin(s)
  s.game.players[1].score=9
  disconnect(s,1)
  command(s,0,{kind:'vote',id:1,choice:'open'})
  assert.ok(join(s,{name:'丁'}).error)
  command(s,2,{kind:'vote',id:1,choice:'open'})
  assert.ok(s.members[1].open)
  assert.equal(join(s,{name:'丁'}).id,1)
  assert.equal(s.phase,'count')
  for (let j=0;j<3;j++) advance(s)
  assert.equal(s.game.players[1].score,9)
  assert.ok(join(s,{name:'乙'},1).error)
})
test('多人斷線需全部補齊，代理可重連，房主消失獨立接手',()=>{
  const s=two()
  join(s,{name:'丙'})
  begin(s)
  s.game.current=1
  disconnect(s,1)
  disconnect(s,2)
  command(s,0,{kind:'vote',id:1,choice:'ai',force:true})
  assert.equal(s.phase,'pause')
  assert.equal(join(s,{},2).id,2)
  for(let j=0;j<4;j++) advance(s)
  assert.ok(s.members[1].proxy)
  join(s,{},1)
  assert.ok(s.members[1].pending)
  advance(s)
  settleProxies(s)
  assert.ok(!s.members[1].proxy)
  takeOver(s,2)
  assert.deepEqual(s.members.map(m=>m.bot),[true,true,false])
  assert.ok(!s.code)
})
test('分段結算完才顯示結算，原房再戰清除準備並保留成員',()=>{
  const s=two()
  addBot(s)
  begin(s)
  s.game.current=0
  s.game.players[0].score=10
  s.game.dice=[1,1,1,1]
  advance(s)
  assert.ok(command(s,0,{kind:'pick',turn:1,face:1}))
  for (const step of ['feed','grow','evolve']) {
    assert.equal(s.events[0].type,step)
    advance(s)
  }
  assert.equal(s.phase,'end')
  assert.ok(command(s,0,{kind:'again'}))
  assert.equal(s.phase,'room')
  assert.equal(s.code,'ABC123')
  assert.deepEqual(s.members.map(x=>x.ready),[false,false,true])
})

test('遊戲內版號與 package.json、README 標題一致，連線才不會誤判版本',()=>{
  const pkg = JSON.parse(readFileSync('package.json','utf8')).version
  assert.equal(version,pkg)
  assert.match(readFileSync('README.md','utf8').split(/\r?\n/)[0],new RegExp(' v'+pkg.replaceAll('.','\\.')+'$'))
})
