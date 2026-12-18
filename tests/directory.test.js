import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import test from 'node:test'
import {lobbyResponse} from '../worker/rooms.js'
import {localDirectory} from './lobby-sql.js'

test('公開房間狀態、私人重連清單、更新順序與房間逾期',async t=>{
  t.mock.timers.enable({apis:['Date'],now:1})
  const {directory,close} = localDirectory()
  t.after(close)
  const url = 'https://example.com/api/rooms'
  const secret = ()=>randomBytes(24).toString('hex')
  const room = {id:secret(),token:secret(),seq:1,name:'小熊',occupied:1,status:'waiting'}
  const write = patch=>lobbyResponse(new Request(url,{method:'POST',body:JSON.stringify({...room,...patch})}),directory)
  const list = async (id='')=>(await lobbyResponse(new Request(url+'?reconnect='+id),directory)).json()

  assert.equal((await write({})).status,200)
  assert.deepEqual(await list(),{rooms:[{id:room.id,name:'小熊',occupied:1,status:'waiting'}],reconnect:[]})
  assert.equal((await write({token:secret(),status:'closed',seq:2})).status,403)
  assert.equal((await write({occupied:4,seq:2})).status,400)
  await write({status:'playing',seq:2})
  assert.deepEqual(await list(),{rooms:[],reconnect:[]})
  assert.deepEqual((await list(room.id)).reconnect,[{id:room.id,name:'小熊'}])
  await write({status:'replacement',seq:3})
  await write({status:'hidden',seq:2})
  assert.equal((await list()).rooms[0].status,'replacement')
  await write({status:'closed',seq:4})
  await write({status:'replacement',seq:3})
  assert.deepEqual(await list(room.id),{rooms:[],reconnect:[]})

  const other = secret()
  await write({id:other})
  t.mock.timers.tick(100_000)
  await write({id:other,seq:2})
  t.mock.timers.tick(25_000)
  assert.equal((await list()).rooms.length,1)
  t.mock.timers.tick(96_000)
  assert.deepEqual(await list(),{rooms:[],reconnect:[]})
})
