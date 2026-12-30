// Create a file-only player preview. This artifact is never served by the login server.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {extname} from 'node:path'
const read=(name,encoding='utf8')=>readFileSync(new URL('../public/'+name,import.meta.url),encoding)
const types={'.js':'text/javascript','.mp3':'audio/mpeg','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2'}
const data=name=>'data:'+types[extname(name)]+';base64,'+read(name,'base64')
const images={}
for(const folder of ['art','music']) {
  for(const file of readdirSync(new URL('../public/'+folder,import.meta.url))) {
    if(!types[extname(file)]) continue
    const name=folder+'/'+file
    images['/'+name]=data(name)
  }
}
const embed=src=>src.replace(/\/art\/[\w-]+\.(?:woff2|webp|png)/g,path=>images[path])
const html=embed(read('index.html')
 .replace(/.*rel="(?:manifest|preload|apple-touch-icon)".*\n/g,'')
 .replace('<title>Pulse • Music player</title>','<title>Pulse • Offline demo</title>')
 .replace('<link rel="stylesheet" href="/styles.css">',()=>'<style>'+read('styles.css')+'</style>'))
const script=[
  "if(location.protocol!=='file:'){document.body.textContent='Open this demo as a local file. For a hosted player use the Pulse server.';throw Error('File only')}",
  "const session={user:{name:'Offline listener',id:'offline-demo'},demo:true},portable=true",
  'const assets='+JSON.stringify(images),
  'const asset=path=>assets[path]',
  read('icons.js'),
  read('library.js').replace("'./metadata.js'","'"+data('metadata.js')+"'"),
  read('app.js').replace(/^import .+$/gm,'')
].join('\n')
const licenses=['dm-sans-license','lucide-license','metadata-licenses'].map(file=>read('art/'+file+'.txt')).join('\n')
const output=html.replace('<script type="module" src="/app.js"></script>',()=>'<script type="module">'+
  script.replace(/<\/script/gi,'<\\/script')+'</script>\n<!--\n'+licenses.replaceAll('-->','-- >')+'\n-->')
writeFileSync(new URL('../Pulse-Offline-Demo.html',import.meta.url),output)
