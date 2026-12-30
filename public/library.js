// Every account has its own browser-local database. Audio never leaves this device.
let db
const request = req => new Promise((resolve,reject)=>{
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
})
export function openLibrary(id) {
  const req=indexedDB.open('pulse-library-'+id,1)
  req.onupgradeneeded=()=>req.result.createObjectStore('tracks',{keyPath:'id'})
  return request(req).then(database=>{
    db=database
    return request(db.transaction('tracks').objectStore('tracks').getAll())
  })
}
export function saveTrack(track,remove=false){
  if(!db) return Promise.reject(Error('Storage unavailable'))
  const tx=db.transaction('tracks','readwrite')
  const store=tx.objectStore('tracks')
  if(remove) store.delete(track.id)
  else store.put(track)
  return new Promise((resolve,reject)=>{
    tx.oncomplete=resolve
    tx.onabort=()=>reject(tx.error)
  })
}
async function coverArt(pic) {
  if(!pic || pic.data.length>12*1024*1024 || !/^image\/(png|jpeg|webp|jpg)$/i.test(pic.format)) return
  const image=await createImageBitmap(new Blob([pic.data],{type:pic.format}))
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=420
  const side=Math.min(image.width,image.height)
  canvas.getContext('2d').drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,420,420)
  image.close()
  return new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9))
}
function duration(file) {
  return new Promise(resolve=>{
    const audio=document.createElement('audio')
    const url=URL.createObjectURL(file)
    const end=()=>{
      clearTimeout(timer)
      audio.onloadedmetadata=audio.onerror=null
      resolve(Number.isFinite(audio.duration) ? audio.duration : 0)
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
    }
    const timer=setTimeout(end,8000)
    audio.onloadedmetadata=audio.onerror=end
    audio.preload='metadata'
    audio.src=url
  })
}

export const audioFile=file=>file.type.startsWith('audio/') || /\.(mp3|wav|aac|m4a|flac|ogg|opus|oga|webm|aiff|alac|weba)$/i.test(file.name)
// File pickers can report a fresh modification time for the same file.
// Compare equal-size files in chunks so large audio files don't fill the JS heap.
export async function isDuplicate(file,candidates=[]) {
  const chunk=256*1024
  for(const candidate of candidates) {
    if(candidate.size!==file.size) continue
    let equal=true
    for(let offset=0;offset<file.size;offset+=chunk) {
      const [a,b]=await Promise.all([file,candidate].map(async f=>
        new Uint8Array(await f.slice(offset,offset+chunk).arrayBuffer())))
      for(let i=0;i<a.length;i++) {
        if(a[i]!==b[i]) {equal=false;break}
      }
      if(!equal) break
    }
    if(equal) return true
  }
  return false
}
export async function readTrack(file) {
  const seconds=await duration(file)
  if(!seconds) return null
  let tags={}, picture
  try {
    const {parseBlob}=await import('./metadata.js')
    tags=(await parseBlob(file,{skipPostHeaders:true})).common
    picture=await coverArt(tags.picture?.[0])
  } catch { /* A playable file can have damaged or missing tags. */ }
  const name=file.name.replace(/\.[^.]+$/,'')
  const parts=name.split(' - ')
  const artist=parts.length>1?parts.shift():'Unknown artist'
  const id=crypto.randomUUID()
  return {id,title:tags.title?.trim()||parts.join(' - ')||name,artist:tags.artist?.trim()||artist,
    album:tags.album?.trim()||file.webkitRelativePath?.split('/').at(-2)||'Local files',
    added:Date.now(),seconds,file,picture,art:Number.parseInt(id.slice(0,2),16)%9}
}
