import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdir} from 'node:fs/promises'
const browser = await chromium.launch()
try {
  const p = await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}})
  const errors = []
  p.on('pageerror',e=>errors.push(e))
  await mkdir('artifacts',{recursive:true})
  await p.goto(pathToFileURL('招喚骰.html').href)
  await p.locator('[data-do="solo"]').tap()
  await p.waitForTimeout(240)
  await p.screenshot({path:'artifacts/roll.png'})
  await p.waitForSelector('.group:enabled',{timeout:22000})
  const button = p.locator('.group:enabled').first()
  const box = await button.boundingBox()
  const client = await p.context().newCDPSession(p)
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]})
  await p.waitForTimeout(560)
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await p.waitForTimeout(250)
  assert.ok(await button.isVisible())
  const tip = p.getByRole('tooltip')
  assert.ok(await tip.isVisible(),'長按骰子應顯示怪物資訊')
  const face = await button.getAttribute('data-face')
  const monster = p.locator('.self .card[data-face="'+face+'"]')
  assert.ok((await tip.innerText()).includes(await monster.locator(':scope > b').textContent()))
  assert.match(await tip.innerText(),/成長[\s\S]+暴走/)
  const previewStars = ()=>monster.locator('.stars em svg path').evaluateAll(paths=>
    paths.filter(path=>getComputedStyle(path).fill.startsWith('url(')).length)
  assert.ok(await previewStars()>0,'手機長按放開後保留預覽星')
  assert.equal(await p.locator('#hint').isVisible(),false)
  await p.screenshot({path:'artifacts/preview.png'})
  await button.tap()
  await p.waitForSelector('.action',{timeout:1500})
  assert.equal(await tip.isVisible(),false)
  assert.equal(await previewStars(),0,'正式出手時清除預覽星')
  assert.deepEqual(errors,[])
  console.log('Touch preview stays on turn, tap commits')
} finally {await browser.close()}
