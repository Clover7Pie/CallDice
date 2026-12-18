import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
import {createServer} from 'vite'

const server = await createServer({server:{host:'127.0.0.1',port:0,hmr:false}})
await server.listen()
const browser = await chromium.launch()
try {
  await mkdir('artifacts',{recursive:true})
  const page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'})
  const errors = []
  page.on('pageerror',e=>errors.push(e))
  page.setDefaultTimeout(15000)
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('.menu')
  // 用固定盤面重現實際選骰介面，不必等待 AI 擲出特定組合。
  const mount = async (stars,dice=[1,2,3,4,5,6],scores=[])=>{
    await page.mouse.move(0,0)
    await page.evaluate(async ({stars,dice,scores})=>{
      const {board} = await import('/src/views.js')
      const {bindPreviews} = await import('/src/preview.js')
      const {makeRoom,addBot,begin} = await import('/src/room.js')
      const s = makeRoom({name:'紅熊貓',color:1})
      stars.slice(1).forEach(()=>addBot(s))
      begin(s)
      s.phase = 'pick'
      s.game.current = 0
      s.game.dice = dice
      stars.forEach((values,p)=>{
        Object.assign(s.game.players[p].stars,values)
        s.game.players[p].score = scores[p]??0
      })
      window.unbind?.()
      document.body.className = 'playing'
      document.querySelector('#app').innerHTML = board(s,0,{})
      window.unbind = bindPreviews(document.querySelector('.board'),s.game)
      await Promise.all([...document.images].map(img=>img.decode()))
    },{stars,dice,scores})
  }
  const group = f=>page.locator('.group[data-face="'+f+'"]')
  const card = (p,f)=>page.locator('#p'+p+'-'+f)
  const tip = page.getByRole('tooltip')
  const shot = name=>page.screenshot({path:'artifacts/preview-'+name+'.png'})
  const sample = arrow=>arrow.evaluate(path=>{
    const length = path.getTotalLength(), steps = Math.ceil(length/3)
    return Array.from({length:steps+1},(_,i)=>{
      const {x,y} = path.getPointAtLength(length*i/steps)
      return {x,y}
    })
  })
  const crosses = (points,r)=>points.some(({x,y})=>x>=r.x && x<=r.x+r.width && y>=r.y && y<=r.y+r.height)
  // 移入時外圈是淺藍圓角框（outline），結果色框（成長綠、進化橘黃、暴走紅）保留在邊框。
  const lit = el=>el.evaluate(node=>{
    const {outlineStyle,outlineWidth,outlineColor} = getComputedStyle(node)
    return outlineStyle==='solid' && outlineWidth==='4px' && outlineColor==='rgb(143, 220, 255)'
  })
  const frame = el=>el.evaluate(node=>getComputedStyle(node).borderTopColor)
  const starColors = f=>card(0,f).locator('.stars em svg path').evaluateAll(paths=>paths.map(path=>{
    const fill = getComputedStyle(path).fill
    if (fill==='rgb(255, 191, 24)') return '金'
    if (!fill.startsWith('url(')) return '灰'
    const pattern = document.getElementById(fill.match(/#([^")]+)/)[1])
    const bg = getComputedStyle(pattern.querySelector('rect')).fill
    const [r,g,b] = bg.match(/\d+/g).map(Number)
    return bg==='rgb(255, 255, 255)'?'白':r>220 && g<100 && b<100?'紅':bg
  }).join(''))
  await mount([{2:1},{4:3,3:1},{},{}],[2,4,5,5,5,6,6,6])
  const unknownDice = tip.locator('.removal-die')
  await group(5).hover()
  assert.equal(await starColors(5),'白白白灰灰灰灰','三顆骰子應預覽三顆白色斜線星')
  assert.deepEqual(await unknownDice.allTextContents(),['?','?'])
  assert.equal(await unknownDice.first().evaluate(el=>getComputedStyle(el,'::after').content),'"×"')
  await shot('dice-stars')
  await card(0,5).hover()
  assert.equal(await unknownDice.count(),2)
  await card(1,5).hover()
  assert.equal(await unknownDice.count(),0)
  await card(0,2).hover()
  assert.equal(await starColors(5),'灰灰灰灰灰灰灰')
  assert.equal(await starColors(2),'金白紅灰灰','哥布林的原有星、餵食星和守護偷星要分色')
  await shot('skill-stars')
  await page.mouse.move(0,0)
  assert.equal(await starColors(2),'金灰灰灰灰')

  await mount([{},{}],[5,6])
  await group(5).hover()
  assert.equal(await unknownDice.count(),1)
  await mount([{},{}],[5,5])
  await group(5).hover()
  assert.equal(await unknownDice.count(),0)

  const rageStar = page.getByRole('img',{name:'即將暴走',exact:true})
  await mount([{1:3,4:4,5:4},{4:3}],[1,4,4,4,5,5,5])
  await group(1).hover()
  assert.equal(await starColors(1),'金金金白紅','史萊姆補星進化時仍要預覽補星')
  assert.equal(await rageStar.count(),0)
  await group(5).hover()
  assert.equal(await starColors(5),'金金金金白白白','剛好進化時保留填滿的星星條')
  assert.equal(await unknownDice.count(),0)
  assert.equal(await rageStar.count(),0)
  await group(4).hover()
  assert.equal(await starColors(4),'金金金金白')
  assert.equal(await rageStar.count(),1,'超過兩星也只彈出一顆暴走星')
  await shot('rage-star')
  await page.mouse.move(0,0)
  assert.equal(await rageStar.count(),0)
  assert.equal(await starColors(4),'金金金金灰')

  await mount([{2:2},{2:4},{},{}])
  await group(2).hover()
  assert.ok(await lit(card(0,2)),'移入骰子時，自己的對應怪物應套淺藍外框')
  assert.equal(await frame(card(0,2)),'rgb(47, 191, 113)','成長應為綠色框，hover 不覆蓋結果色')
  assert.match(await tip.innerText(),/哥布林\s+2 點\s+2\/5/)
  await card(0,2).hover()
  assert.ok(await lit(group(2)),'移入己方怪物時，對應骰子應套淺藍外框')
  await card(1,2).hover()
  assert.match(await tip.innerText(),/哥布林\s+2 點\s+4\/5/)
  assert.equal(await lit(group(2)),false)
  await page.mouse.move(0,0)
  assert.equal(await tip.isVisible(),false)

  const labelColor = name=>tip.locator('b',{hasText:name}).evaluate(el=>getComputedStyle(el).color)
  await card(0,5).hover()
  assert.equal(await labelColor('成長'),'rgb(122, 255, 210)')
  assert.equal(await labelColor('進化'),'rgb(255, 203, 55)','進化標籤用獎盃的橘黃色')
  assert.equal(await labelColor('暴走'),'rgb(255, 173, 150)')
  await card(0,2).hover()
  assert.equal(await labelColor('暴走'),'rgb(255, 173, 150)','沒有進化行的怪物，暴走標籤也要維持原色')
  await page.mouse.move(0,0)

  await mount([{4:4},{1:4,3:1},{5:4},{3:3}],[1,2,3,4,4,5,6])
  await group(4).hover()
  const mark = label=>page.getByRole('img',{name:label,exact:true})
  assert.ok(await mark('史萊姆 -3 星').isVisible(),'部分守護應在原目標顯示合計扣星')
  assert.ok(await mark('守護 1 星').isVisible())
  assert.ok(await mark('旋風鳥 -3 星').isVisible())
  assert.ok(await mark('石像鬼 -3 星').isVisible())
  assert.equal(await mark('守護箭頭').count(),1)
  const under = async (badge,el)=>{
    const a = await badge.boundingBox(), b = await el.boundingBox()
    assert.ok(a.y>=b.y+b.height && Math.abs(a.x+a.width/2-b.x-b.width/2)<3)
  }
  await under(mark('史萊姆 -3 星'),card(1,1))
  await under(mark('守護 1 星'),card(1,3))
  await shot('partial')

  for (const guarded of [false,true]) {
    await mount([{}, {3:guarded?2:0,4:3},{},{}])
    await group(2).hover()
    const steal = mark('偷星箭頭')
    assert.ok(await steal.isVisible(),'哥布林偷星應有指向自己 +1 的箭頭')
    await under(mark('狼人 -1 星'),card(1,4))
    const from = await mark(guarded?'守護 1 星':'狼人 -1 星').boundingBox()
    const to = await mark('哥布林 +1 星').boundingBox()
    assert.equal(await mark('守護箭頭').count(),guarded?1:0)
    const points = await sample(steal)
    assert.ok(Math.abs(points[0].x-from.x-from.width/2)<3)
    assert.ok(Math.abs(points.at(-1).x-to.x-to.width/2)<3)
    assert.ok(points[0].y>=from.y+from.height && points.at(-1).y<=to.y)
    const obstacles = await page.locator('.group,.prompt>*,[role=tooltip]').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()))
    for (const box of obstacles) assert.ok(!crosses(points,box),'偷星箭頭避開骰子、提示與浮窗')
    await shot(guarded?'shield-steal':'steal')
  }
  await mount([{3:5},{1:4,2:3,3:3,4:1,5:3,6:1},{2:1},{3:1,4:2}],[1,2,3,3,4,5,6])
  await group(3).hover()
  await shot('collapse')
  assert.equal(await mark('守護箭頭').count(),2)
  assert.ok(await mark('守護 2 星').isVisible())
  assert.equal(await mark('石像鬼 -1 星').count(),2)

  await mount([{2:4},{4:2},{2:1},{}],[1,2,2,3,4,5,6],[3,4,1,0])
  await page.keyboard.press('Tab')
  await group(2).focus()
  assert.equal(await rageStar.count(),1)
  assert.equal(await mark('-1 分').count(),2)
  assert.ok(await mark('+2 分').isVisible())
  assert.equal(await mark('偷星箭頭').count(),0)
  await shot('score')
  await page.keyboard.press('Escape')
  assert.equal(await rageStar.count(),0)
  assert.equal(await tip.isVisible(),false)
  assert.equal(await mark('-1 分').count(),0)

  await mount([{},{},{}],[2,4])
  await group(2).hover()
  assert.ok(await tip.isVisible())
  assert.equal(await starColors(2),'白灰灰灰灰','對手無星時不可預覽技能加星')
  assert.equal(await mark('偷星箭頭').count(),0)
  assert.equal(await mark('哥布林 +1 星').count(),0)
  await card(0,1).hover()
  assert.match(await tip.innerText(),/史萊姆\s+1 點\s+0\/5/)
  assert.equal(await lit(group(2)),false)

  for (const [width,height] of [[1912,922],[1366,768],[1024,768],[768,1024],[390,844],[360,640]]) {
    await page.setViewportSize({width,height})
    await mount([{2:3},{},{1:4,3:1,4:4},{2:3}])
    await group(2).hover()
    assert.equal(await starColors(2),'金金金白紅')
    await shot('guard-'+width)
    assert.ok(await mark('哥布林 +1 星').isVisible())
    assert.ok(await mark('+5 分').isVisible())
    const box = await tip.boundingBox()
    assert.ok(box.x>=0 && box.y>=0 && box.x+box.width<=width && box.y+box.height<=height)
    assert.ok(!crosses(await sample(mark('偷星箭頭')),box),'箭頭不應被浮窗截斷 '+width)
    for (const el of [group(2),card(0,2),mark('守護 1 星'),mark('狼人 -1 星'),mark('哥布林 +1 星')]) {
      const r = await el.boundingBox()
      assert.ok(box.x>=r.x+r.width || box.x+box.width<=r.x || box.y>=r.y+r.height || box.y+box.height<=r.y,'浮窗不可遮住目標或數字 '+width)
    }
  }
  await mount([{3:5},{1:4,2:3,3:3,4:1,5:3,6:1},{2:1},{3:1,4:2}],[1,2,3,3,4,5,6])
  await group(3).hover()
  await shot('mobile-collapse')
  assert.equal(await rageStar.count(),1)
  await mount([{},{1:4,3:2},{},{}])
  await group(2).hover()
  await shot('mobile-top')
  const original = await mark('史萊姆 -1 星').boundingBox()
  assert.ok(!crosses(await sample(mark('偷星箭頭')),original),'同排守護的偷星箭頭不能穿過原目標數字')
  assert.deepEqual(errors,[])
  console.log('選骰預覽測試通過')
} finally {
  await browser.close()
  await server.close()
}
