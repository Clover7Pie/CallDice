import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {WebSocketServer} from 'ws'
import {createServer} from 'vite'
import {mkdir} from 'node:fs/promises'
import {version} from '../src/room.js'
import {lobbyResponse} from '../worker/rooms.js'
import {localDirectory} from './lobby-sql.js'

// Only relays WebRTC negotiation on loopback. Game packets go over PeerJS data channels.
const ws = new WebSocketServer({host:'127.0.0.1',port:0})
await new Promise(r=>ws.once('listening',r))
const peers = new Map()
ws.on('connection',(socket,request)=>{
  const id = new URL(request.url,'http://localhost').searchParams.get('id')
  peers.set(id,socket)
  socket.on('message',data=>{
    const msg = JSON.parse(data)
    if (msg.dst) peers.get(msg.dst)?.send(JSON.stringify({...msg,src:id}))
  })
  socket.on('close',()=>peers.delete(id))
  socket.send(JSON.stringify({type:'OPEN'}))
})
process.env.VITE_SIGNAL_PORT = String(ws.address().port)
process.env.VITE_LOBBY_URL = '/api/rooms'
const {directory,close} = localDirectory()
// SQLite 與 HTTP 路由沿用正式 Worker，瀏覽器不需讀寫線上的大廳。
const server = await createServer({
  server:{host:'127.0.0.1',port:5186,hmr:false},
  plugins:[{name:'test-lobby',configureServer(vite) {
    vite.middlewares.use(async (incoming,outgoing,next)=>{
      if (!incoming.url.startsWith('/api/rooms')) return next()
      const chunks = []
      for await (const chunk of incoming) chunks.push(chunk)
      const response = await lobbyResponse(new Request('http://localhost'+incoming.url,{
        method:incoming.method,body:chunks.length?Buffer.concat(chunks):undefined
      }),directory)
      outgoing.writeHead(response.status,Object.fromEntries(response.headers))
      outgoing.end(await response.text())
    })
  }}]
})
await server.listen()
const url = server.resolvedUrls.local[0]
await mkdir('artifacts',{recursive:true})
const browser = await chromium.launch()
const errors = []
const watch = async p=>{
  p.setDefaultTimeout(7800)
  p.on('pageerror',e=>{console.log('browser error',e);errors.push(e)})
  p.on('console',e=>{if(e.type()==='error') console.log(e.text())})
  await p.goto(url)
  await p.waitForSelector('.menu')
  return p
}
const page = async ()=>watch(await browser.newPage({viewport:{width:1440,height:900}}))
const click = (p,act)=>p.locator('[data-do="'+act+'"]').first().click()
const shot = async(p,name)=>{
  await p.screenshot({path:'artifacts/'+name+'.png',animations:'disabled',fullPage:true})
  const size = await p.evaluate(()=>[innerWidth,innerHeight,document.documentElement.scrollWidth,document.documentElement.scrollHeight])
  console.log(name,size.join(' '))
  assert.equal(size[0],size[2])
}
const refresh = async p=>{
  await click(p,'refresh')
  await p.waitForSelector('#room-list[aria-busy="false"]')
}
const join = async(p,action='join')=>{
  await refresh(p)
  await p.locator(`[data-do^="${action}:"]`).first().click()
  await p.waitForSelector('.waiting')
}
const listed = p=>p.locator('[data-do^="join:"]')
try {
  if (process.argv.includes('--long')) {
    // Keep the real WebRTC data channels and speed up the host's turn timers.
    const host = await page()
    const guests = await Promise.all([page(),page(),page()])
    await host.evaluate(()=>{
      const timeout = window.setTimeout
      window.setTimeout = (fn,ms,...args)=>timeout(fn,fn.name==='progress'?85:ms,...args)
    })
    await click(host,'host')
    await host.waitForSelector('.waiting')
    await refresh(guests[0])
    const room = await listed(guests[0]).getAttribute('data-do')
    for (const guest of guests) await join(guest)
    await host.waitForSelector('.seat:nth-child(4) .id')
    const observer = await page()
    await refresh(observer)
    assert.equal(await listed(observer).count(),0,'滿房從大廳移除')
    assert.equal(directory.list([room.split(':')[1]]).rooms.length,0)
    for (const p of [host,...guests]) await click(p,'ready')
    await Promise.all([host,...guests].map(p=>p.waitForSelector('.winners',{timeout:65000})))
    const scores = await host.locator('.winners').innerText()
    for (const g of guests) assert.equal(await g.locator('.winners').innerText(),scores)
    await click(host,'again')
    for (const g of guests) {
      await g.waitForSelector('.seats')
      assert.equal(await g.textContent('.waiting h2'),await host.textContent('.waiting h2'))
      assert.equal(await g.locator('.seat .id').count(),4)
    }
    assert.deepEqual(errors,[])
    console.log('Four browsers completed match with identical scores and returned to original room')
  } else {
  const host = await page()
  await shot(host,'lobby')
  const mob = await page()
  await mob.setViewportSize({width:390,height:844})
  await shot(mob,'mobile')
  await click(mob,'bots:1')
  await click(mob,'solo')
  await mob.waitForTimeout(1150)
  await shot(mob,'phonegame')
  await mob.close()
  await host.fill('#player','粉紅小河馬測試十個字之外')
  assert.equal((await host.inputValue('#player')).length,10)
  await host.fill('#player','小熊')
  await click(host,'palette')
  await click(host,'color:4')
  await click(host,'solo')
  await host.waitForSelector('.group:enabled',{timeout:25000})
  await shot(host,'game')
  await host.locator('.group:enabled').first().click()
  await host.waitForSelector('.action')
  await shot(host,'effect')
  await click(host,'exit')
  await click(host,'leave')
  assert.equal(await host.inputValue('#player'),'小熊')
  console.log('single-player passed')
  await click(host,'host')
  await host.waitForSelector('.waiting')
  const newer = await browser.newPage()
  const [major,minor] = version.split('.')
  const guestVersion = `${major}.${Number(minor)+1}.0`
  await newer.route('**/src/room.js*',async route=>{
    const r = await route.fetch()
    const source = await r.text()
    const body = source.replace(/(version\s*=\s*)['"]\d+\.\d+\.\d+['"]/, `$1'${guestVersion}'`)
    assert.notEqual(source,body)
    await route.fulfill({response:r,body})
  })
  await watch(newer)
  assert.equal(await newer.textContent('.version'),'v'+guestVersion)
  await refresh(newer)
  assert.match(await listed(newer).innerText(),/小熊的房間\s*1 \/ 4/)
  await listed(newer).click()
  await newer.waitForSelector('#toast.show, .waiting')
  assert.ok((await newer.textContent('#toast')).includes(`房主 v${version}，訪客 v${guestVersion}。請房主更新`))
  await newer.close()
  const guest = await page()
  await join(guest)
  await host.waitForSelector('.seat:nth-child(2) .id')
  const observer = await page()
  await refresh(observer)
  assert.match(await listed(observer).innerText(),/2 \/ 4/)
  await shot(observer,'lobby-rooms')
  await shot(host,'room')
  await click(host,'ready')
  await click(guest,'ready')
  await host.waitForSelector('.count')
  await click(guest,'ready')
  await host.waitForSelector('.count',{state:'detached'})
  await click(guest,'ready')
  await guest.waitForSelector('.board')
  await host.waitForSelector('.board')
  await refresh(observer)
  assert.equal(await listed(observer).count(),0,'對戰中從大廳移除')
  const actor = await Promise.race([host,guest].map(async p=>{await p.waitForSelector('.group:enabled');return p}))
  await actor.locator('.group:enabled').first().click()
  await guest.waitForSelector('.action')
  assert.equal(await guest.textContent('.action strong'),await host.textContent('.action strong'))
  await guest.reload()
  await host.waitForSelector('.lost')
  await shot(host,'pause')
  await refresh(guest)
  assert.equal(await listed(guest).count(),0)
  await guest.getByRole('button',{name:/重新連線/}).click()
  await guest.waitForSelector('.board')
  await host.waitForSelector('.overlay',{state:'detached'})
  await guest.reload()
  await host.waitForSelector('.lost')
  await click(host,'vote:1:ai')
  await host.waitForSelector('.overlay',{state:'detached'})
  await refresh(guest)
  await guest.getByRole('button',{name:/重新連線/}).click()
  await guest.waitForSelector('.board')
  await guest.waitForSelector('.self .status small:text-is("你")')
  await guest.reload()
  await host.waitForSelector('.lost')
  await click(host,'force:1:open')
  const replacement = await page()
  await replacement.fill('#player','新隊友')
  await refresh(replacement)
  assert.match(await listed(replacement).innerText(),/對戰中・可補位/)
  await listed(replacement).click()
  await host.waitForSelector('.overlay',{state:'detached'})
  assert.equal(await replacement.textContent('.self .id'),'新隊友')
  await refresh(guest)
  await guest.getByRole('button',{name:/重新連線/}).click()
  await guest.waitForSelector('#toast.show')
  assert.match(await guest.textContent('#toast'),/原席位已失效/)
  await refresh(guest)
  assert.equal(await guest.getByRole('button',{name:/重新連線/}).count(),0)
  await host.close()
  await replacement.waitForSelector('#toast.show',{timeout:22000})
  assert.match(await replacement.textContent('#toast'),/房主斷線/)
  await refresh(observer)
  assert.equal(await listed(observer).count(),0)
  await click(observer,'host')
  await observer.waitForSelector('.waiting')
  await refresh(guest)
  assert.equal(await listed(guest).count(),1)
  await Promise.all([
    observer.waitForResponse(r=>r.url().endsWith('/api/rooms') && r.request().method()==='POST'),
    click(observer,'leave')
  ])
  await refresh(guest)
  assert.equal(await listed(guest).count(),0,'房主離開時移除房間')
  assert.deepEqual(errors,[])
  console.log('WebRTC, version check, countdown, votes, reconnect, seat replacement and AI takeover passed')
  }
} finally {
  await browser.close()
  await server.close()
  ws.close()
  close()
}
