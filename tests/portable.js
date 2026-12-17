import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdir} from 'node:fs/promises'
const b = await chromium.launch()
try {
  const page = await b.newPage({offline:true})
  const errors = []
  page.on('pageerror',e=>{console.error(e);errors.push(e)})
  page.on('requestfailed',r=>errors.push(r.url().slice(0,120)))
  page.setDefaultTimeout(4500)
  await mkdir('artifacts',{recursive:true})
  const now = new Date()
  await page.clock.install({time:now})
  await page.clock.pauseAt(new Date(+now+1000))
  await page.goto(pathToFileURL('招喚骰.html').href)
  await page.waitForSelector('.menu')
  const capture = async name=>page.screenshot({path:'artifacts/'+name+'.png',fullPage:true,animations:'disabled'})
  for (const [width,height] of [[390,844],[360,640],[768,1024],[1024,768],[1366,768]]) {
    await page.setViewportSize({width,height})
    await capture('portable'+width)
    console.log(width,height,'menu bottom',await page.locator('.menu').evaluate(el=>el.getBoundingClientRect().bottom))
  }
  await page.evaluate(()=>{
    const player=document.querySelector('#player')
    player.focus()
    player.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}))
    player.value='甲乙丙丁戊己庚辛壬癸ㄅ'
    player.dispatchEvent(new Event('input',{bubbles:true}))
    if (player.value.length!==11) throw Error('截斷組字')
    player.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}))
    player.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}))
  })
  assert.equal(await page.inputValue('#player'),'甲乙丙丁戊己庚辛壬癸')
  const press = key=>page.evaluate(k=>document.querySelector('[data-do="'+k+'"]').click(),key)
  await press('bots:1')
  await press('solo')
  const seen = new Set()
  for (let j=0;j<360;j++) {
    const stage = await page.evaluate(()=>document.querySelector('.overlay')?'end':
      document.querySelector('.action')?.classList[1] || (document.querySelector('.group:enabled')?'pick':'other'))
    if (stage==='end') break
    if (!seen.has(stage)) {
      console.log('phase',stage)
      seen.add(stage)
      if (stage!=='other') await capture('complete-'+stage)
      if (stage==='pick') {
        await page.clock.fastForward(29400)
        assert.equal(await page.textContent('#time'),'1')
        await page.clock.fastForward(720)
        assert.match(await page.textContent('.action strong'),/AI 代選/)
        continue
      }
    }
    if (stage==='pick') await page.evaluate(()=>document.querySelector('.group:enabled').click())
    await page.clock.fastForward(4000)
  }
  await page.waitForSelector('.winners')
  await capture('end')
  await press('again')
  assert.equal(await page.textContent('.roundNo'),'第 1 輪')
  assert.deepEqual(errors,[])
  console.log('Offline standalone full match, timeout and replay passed')
} finally {await b.close()}
