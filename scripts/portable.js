import {readFileSync,writeFileSync,readdirSync} from 'node:fs'

// 單檔版在 file:// 下不需模組伺服器，也不必從外部下載圖片與音樂。
const read = path=>readFileSync('dist/'+path,'utf8')
const files = {}
for (const name of readdirSync('dist')) {
  if (!/\.(webp|ogg)$/.test(name)) continue
  files[name] = readFileSync('dist/'+name).toString('base64')
}
const html = read('index.html')
const licenses = ['peerjs','peerjs-js-binarypack','eventemitter3','@msgpack/msgpack','webrtc-adapter','sdp'].map(name=>{
  const file = name==='webrtc-adapter'?'LICENSE.md':'LICENSE'
  return name+'\n'+readFileSync('node_modules/'+name+'/'+file,'utf8')
}).join('\n\n')
writeFileSync('dist/THIRD-PARTY.txt',licenses)
const bundle = read(html.match(/src="\.\/(assets\/[^"]+.js)"/)[1])
const css = read(html.match(/href="\.\/(assets\/[^"]+.css)"/)[1])
  .replace(/url\(\.\.\/(\w+)\.webp\)/g,'var(--$1)')
const start = `
const files = globalThis.__CALLDICE_FILES__ = {}
for (const [name,data] of Object.entries(${JSON.stringify(files)})) {
  const bytes = Uint8Array.from(atob(data), c=>c.charCodeAt(0))
  const type = name.endsWith('ogg')?'audio/ogg':'image/webp'
  files[name] = URL.createObjectURL(new Blob([bytes],{type}))
  if (type==='image/webp') document.documentElement.style.setProperty('--'+name.split('.')[0],'url('+files[name]+')')
}
const ico = document.createElement('link')
ico.rel = 'icon'
ico.href = files['monster-1.webp']
document.head.append(ico)
`
const standalone = html.replace(/<link [^>]+>|<script [^>]+><\/script>/g,'')
  .replace('</head>',()=>'<style>'+css+'</style><!--\n'+licenses+'\n--></head>')
  .replace('</body>',()=>'<script>'+start+'</script><script type="module">'+bundle.replace(/<\/script/gi,'<\\/script')+'</script></body>')
writeFileSync('招喚骰.html',standalone)
console.log('已建立 招喚骰.html')
