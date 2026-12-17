import {asset} from './assets.js'
const bgm = new Audio(asset('fields.ogg'))
bgm.loop = true
let ctx, soundLevel = .6
export function audioSettings(settings) {
  bgm.volume = settings.mute ? 0 : settings.music/100
  soundLevel = settings.mute ? 0 : settings.effects/100
  if (!bgm.volume) bgm.pause()
  else if (ctx && bgm.paused) bgm.play().catch(()=>{})
}
export function unlock(settings) {
  if (!window.AudioContext) return
  ctx ??= new AudioContext()
  if (ctx.state==='suspended') ctx.resume()
  audioSettings(settings)
}
function note(hz,delay,duration,gain,shape='sine',end=hz) {
  const t = ctx.currentTime+delay
  const o = ctx.createOscillator(), v = ctx.createGain()
  o.type = shape
  o.frequency.setValueAtTime(hz,t)
  o.frequency.exponentialRampToValueAtTime(end,t+duration)
  v.gain.setValueAtTime(0,t)
  v.gain.linearRampToValueAtTime(gain*soundLevel,t+.008)
  v.gain.exponentialRampToValueAtTime(.0001,t+duration)
  o.connect(v).connect(ctx.destination)
  o.start(t)
  o.stop(t+duration)
}
export function sound(type) {
  if (!ctx || !soundLevel) return
  if (type==='roll') {
    for (let i=0;i<14;i++) {
      const t = (i/16)**1.4
      note(320+Math.random()*490,t,.07,.17,'triangle',100)
      note(1400+Math.random()*820,t,.048,.065,'triangle',470)
    }
    return
  }
  const notes = {
    click:[560,790], count:[720], feed:[392,523,659], grow:[659,880], shield:[330,660,990],
    steal:[987,494,740], hit:[247,147], evolve:[523,659,784,1047,1319],
    rage:[220,165,123,82], end:[523,659,784,1047,784,1047,1568], pick:[523,784]
  }[type]||[]
  const harsh = type==='rage'||type==='hit'
  notes.forEach((hz,i)=>note(hz,i*(type==='click'?.035:.105),type==='click'?.11:.38,
    harsh?.21:.14,harsh?'triangle':'sine',harsh?hz/2:hz))
}
