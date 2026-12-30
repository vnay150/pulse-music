import {icons} from './icons.js'
import {openLibrary, saveTrack, audioFile, isDuplicate, readTrack} from './library.js'
import {session,portable,asset} from './platform.js'

const $=s=>document.querySelector(s)
const $$=s=>[...document.querySelectorAll(s)]
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icon=(name,size=20,fill=false)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill?'currentColor':'none'}" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
function btn(action,name,label,size=20,style='',extra='') {
  return `<button type="button" class="icon-btn ${style}" data-do="${action}" title="${esc(label)}" aria-label="${esc(label)}" ${extra}>${icon(name,size,['Play','Pause','SkipBack','SkipForward'].includes(name))}</button>`
}
const link=(view,name,text)=>`<button data-view="${view}">${icon(name)}<span>${text}</span></button>`
const time=t=>Number.isFinite(t)?Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0'):'0:00'
const count=n=>n+' '+(n===1?'song':'songs')
const art=i=>asset('/art/'+i+'.webp')
const modal=$('#modal'),audio=$('#audio'), page=$('#page'), search=$('#search')
if (!session.user) {location.replace('/signin'); throw Error('Sign in required')}
const {user,demo}=session
const storageKey='pulse-v1-'+user.id
const samples=[
  ['Afterglow','Nova Lane','Golden Hour'],
  ['Butterfly Effect','Eli Vale','Blue Room'],
  ['Slow Motion','Kairo','Monochrome'],
  ['Tokyo Drift','Vanta','Night Drive'],
  ['Daydream','Sky Atlas','Open Air'],
  ['In Bloom','Mira Sol','Wildflowers']
].map(([title,artist,album],art)=>({title,artist,album,art,id:'s'+art,seconds:24,src:asset('/music/'+art+'.mp3')}))
const sampleLists=[
  {id:'night',name:'Night Drive',art:3,ids:['s3','s0','s2']},
  {id:'focus',name:'Deep Focus',art:6,ids:['s2','s4','s1']},
  {id:'vibes',name:'Good Vibes',art:8,ids:['s5','s1','s4','s3']}
]
let settings={lists:demo?sampleLists:[],likes:demo?['s0','s3']:[],history:[],volume:.75,shuffle:false,repeat:0,showSamples:demo,motion:true}
try {Object.assign(settings,JSON.parse(localStorage.getItem(storageKey)||'{}'))} catch {}
const save=()=>{try{localStorage.setItem(storageKey,JSON.stringify(settings))}catch{notify('Could not save preferences on this device.')}}
let noticeTimer
function notify(text,delay=3000) {
  const el=$('#toast')
  el.textContent=text
  el.classList.add('visible')
  clearTimeout(noticeTimer)
  noticeTimer=setTimeout(()=>el.classList.remove('visible'),delay)
}
let local=[], storageAvailable=true
try {local=await openLibrary(user.id)} catch {
  storageAvailable=false
  notify('Storage unavailable. Imported songs will only stay in this tab.',6000)
}
local.sort((a,b)=>b.added-a.added)
const tracks=new Map()
function indexTracks() {
  tracks.clear()
  for(const t of [...local,...(settings.showSamples?samples:[])]) tracks.set(t.id,t)
}
indexTracks()
const all=()=>[...tracks.values()]
const get=id=>tracks.get(id)
const from=ids=>ids.map(get).filter(Boolean)
const ids=list=>list.map(t=>t.id)
const playlist=id=>settings.lists.find(p=>p.id===id)
const urls=new Map()
function cover(t) {
  if(!t) return asset('/art/icon-192.png')
  if(!t.picture) return art(t.art)
  if(!urls.has(t.id)) urls.set(t.id,URL.createObjectURL(t.picture))
  return urls.get(t.id)
}
function img(t) { return `<img src="${cover(t)}" alt="" loading="lazy" draggable="false">` }
let view='home', order='default', current=get(settings.last)||all()[0], queue=ids(all()),baseQueue=queue.slice()
let slide=0, picked=[],visible=[], limit=50, lastView='home', musicUrl, activeMix, installing
const sections={library:'My Library',liked:'Liked Songs',recent:'Recently Played',playlists:'Playlists',search:'Search',picks:'Quick Picks',queue:'Play Queue',device:'On This Device'}
const mixes=[
  {name:'Daily Mix',sub:'A fresh blend of your music, picked for today.'},
  {name:'On Repeat',sub:'Revisit the songs you keep coming back to.'},
  {name:'Fresh Finds',sub:'The newest additions to your library.'}
]
function mix(i) {
  const pool=local.length?[...local]:all()
  if(i===2) return pool
  if(i===1) return from([...new Set([...settings.history,...settings.likes,...ids(pool)])]).slice(0,20)
  let seed=Math.floor(Date.now()/86400000)
  for(let j=pool.length-1;j>0;j--) {
    seed=(seed*16807)%2147483647
    const k=seed%(j+1)
    ;[pool[k],pool[j]]=[pool[j],pool[k]]
  }
  return pool.slice(0,30)
}
const avatar=`<svg class="avatar" viewBox="0 0 44 44" aria-hidden="true">
<defs><linearGradient id="lime" x2="0.7" y2="1"><stop stop-color="#f3ffb6"/><stop offset="1" stop-color="#a3dc35"/></linearGradient></defs>
<circle cx="22" cy="22" r="22" fill="url(#lime)"/><path d="M7 26V21a15 15 0 0 1 30 0v6" fill="none" stroke="#141416" stroke-width="2.7"/>
<rect x="5" y="20" width="34" height="12" rx="5" fill="#151519"/><rect x="10" y="12" width="24" height="25" rx="11" fill="#161619"/>
<path d="M16 15q4-3 9-1" stroke="#535359" fill="none" stroke-width="1.4" stroke-linecap="round"/>
<path d="M17 22v3m10-3v3m-8 4q3 3 6 0" stroke="#cdff52" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>`
$('#menu').innerHTML=link('home','House','Home')+link('library','LibraryBig','My Library')+link('liked','Heart','Liked Songs')+link('recent','History','Recently Played')
$('#tabs').innerHTML=link('home','House','Home')+link('library','LibraryBig','Library')+link('liked','Heart','Liked')+link('playlists','ListMusic','Playlists')
$('.side-title button').innerHTML=icon('Plus',19)
$('#side-end').innerHTML=`<button data-do="settings">${icon('Settings')}Settings</button>`
$('#searchbar').insertAdjacentHTML('afterbegin',icon('Search',19))
$('.mobile-search').innerHTML=icon('Search',21)
$('#import').innerHTML=icon('FolderInput',18)+'<span>Import music</span>'
$('#profile').innerHTML=avatar+icon('ChevronDown',16)
$('#profile').setAttribute('aria-label',demo?'Demo account':user.name)
document.body.classList.toggle('reduce',!settings.motion)

function listCover(p) {
  const t=p.art!==undefined?{art:p.art}:from(p.ids)[0]
  return t?img(t):`<span class="blank-cover">${icon('ListMusic')}</span>`
}
function side() {
  $('#playlists').innerHTML=settings.lists.map(p=>`<button data-view="${p.id}" title="${esc(p.name)}">${listCover(p)}<span>${esc(p.name)}</span></button>`).join('')||'<button data-do="create" title="Create playlist">Create a playlist</button>'
  $$('aside [data-view], #tabs [data-view]').forEach(b=>{
    const selected=b.dataset.view===view || (!!playlist(view) && b.dataset.view==='playlists')
    b.classList.toggle('selected',selected)
    if(selected) b.setAttribute('aria-current','page')
    else b.removeAttribute('aria-current')
  })
}
function navigate(next,reset=true) {
  if(next!=='search') {
    lastView=next
    search.value=''
    $('header').classList.remove('searching')
  }
  view=next
  if(reset) {order='default';limit=50;window.scrollTo(0,0)}
  if(modal.open) modal.close()
  render()
}
function hero() {
  const empty=!tracks.size
  const title=empty?'Your Music':mixes[slide].name
  return `<section class="hero tone${slide}" aria-label="${title}">
    <div class="hero-image"></div><div class="shine"></div>
    <div class="hero-copy">
      <div class="label">${icon('AudioLines',20)}${empty?'Welcome to Pulse':'Made for you'}</div>
      <h1>${title}</h1>
      <p>${empty?'Import your songs to get started.':mixes[slide].sub}</p>
      <div class="hero-buttons">${empty?`<button class="pill primary" data-do="import">${icon('Plus',19)}Import music</button>`:
      `<button class="pill primary" data-do="mix"></button>${btn('mix-shuffle','Shuffle','Shuffle mix',19,'circle')}`}</div>
    </div>
    ${empty?'':`<div class="carousel">${btn('slide-prev','ChevronLeft','Previous mix',18,'circle')}${btn('slide-next','ChevronRight','Next mix',18,'circle')}</div>
    <div class="dots">${mixes.map((m,i)=>`<button data-do="slide" data-at="${i}" class="${i===slide?'chosen':''}" aria-label="${m.name}"></button>`).join('')}</div>`}
  </section>`
}
function heading(text,target) { return `<div class="heading"><h2>${text}</h2>${target?`<button class="sub-link" data-view="${target}">View all ${icon('ChevronRight',16)}</button>`:''}</div>` }
function like(id) {
  const yes=settings.likes.includes(id)
  return btn('like','Heart',yes?'Unlike':'Like',20,yes?'liked':'',`data-id="${id}" aria-pressed="${yes}"`)
}
function cards(list) {
  return `<div class="cards">${list.map(t=>`<button class="card" data-do="card" data-id="${t.id}" aria-label="Play ${esc(t.title)}">
    <span class="art">${img(t)}<span class="card-play">${icon('Play',19,true)}</span></span>
    <strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small></button>`).join('')}</div>`
}
function rows(list) {
  if(!list.length) return emptyState()
  return `<div class="song-list">
  <div class="row column-labels"><span>#</span><span>Title</span><span class="album">Album</span><span></span><span title="Duration">${icon('Clock3',16)}</span><span></span></div>
  ${list.slice(0,limit).map((t,i)=>`<div class="row song" data-song="${t.id}">
    <span class="num">${String(i+1).padStart(2,'0')}</span>
    <button class="track" data-do="track" data-id="${t.id}">${img(t)}<span><strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small></span></button>
    <span class="album">${esc(t.album)}</span>${like(t.id)}<span class="duration">${time(t.seconds)}</span>
    ${btn('more','Ellipsis','Options for '+t.title,21,'','data-id="'+t.id+'"')}
    </div>`).join('')}
    ${list.length>limit?'<button class="pill more" data-do="more-rows">Show more</button>':''}</div>`
}
function emptyState() {
  let message='Import audio files or choose your music folder.'
  if(view==='search') message='Try a different title, artist or album.'
  if(view==='liked') message='Tap the heart on a song to save it here.'
  if(view==='recent') message='Songs you play will appear here.'
  if(playlist(view)) message='Use a song’s options to add it to this playlist.'
  return `<div class="empty">${icon(view==='search'?'Search':'Music2',34)}<h3>${view==='search'?'No matches':'No songs yet'}</h3><p>${message}</p>
    ${view==='search'?'':view==='device'||view==='library'||!tracks.size?'<button data-do="import" class="pill primary">Import music</button>':'<button data-view="library" class="pill">Browse library</button>'}</div>`
}
function render() {
  side()
  page.classList.toggle('home',view==='home')
  if(view==='home') {
    picked=all().slice(0,6)
    visible=all().slice(0,8)
    page.innerHTML=hero()+(tracks.size?`<section>${heading('Quick Picks',tracks.size>6?'picks':'')}${cards(picked)}</section>
      <section>${heading('Recently Added','library')}${rows(visible)}</section>`:
      `<div class="empty">${icon('Disc3',38)}<h3>Explore the player</h3>
        <p>Try six original instrumentals before adding your own songs.</p>
        <button class="pill" data-do="samples">Load demo music</button></div>`)
  } else if(view==='playlists') {
    page.innerHTML=`<div class="heading top"><h1>Playlists</h1>${btn('create','Plus','Create playlist',22,'circle')}</div>
    <div class="playlist-cards">${settings.lists.map(p=>`<button data-view="${p.id}">${listCover(p)}<span><strong>${esc(p.name)}</strong><small>${count(from(p.ids).length)}</small></span>${icon('ChevronRight')}</button>`).join('')}
    <button data-do="create">${icon('Plus')} New playlist</button></div>`
  } else {
    const p=playlist(view)
    const filter=search.value.trim().toLowerCase()
    if(p) visible=from(p.ids)
    else if(view==='liked') visible=from(settings.likes)
    else if(view==='recent') visible=from(settings.history)
    else if(view==='queue') visible=from(queue)
    else if(view==='device') visible=local.slice()
    else if(view==='search') visible=all().filter(t=>[t.title,t.artist,t.album].some(x=>x.toLowerCase().includes(filter)))
    else visible=all()
    if(order!=='default') visible.sort((a,b)=>a[order].localeCompare(b[order]))
    page.innerHTML=`<div class="heading top"><h1>${esc(p?.name||sections[view])}</h1>
      ${p?btn('edit-list','Ellipsis','Playlist options',22,'circle'):''}</div>
    ${view==='library'?`<div class="filters">${link('device','HardDrive','On this device')}${link('recent','History','Recently played')}${link('playlists','ListMusic','Playlists')}</div>`:''}
    <div class="list-tools">
    ${visible.length?`<button class="pill primary" data-do="play-all">${icon('Play',16,true)}Play all</button>${btn('shuffle-all','Shuffle','Shuffle all',19,'circle')}`:''}
    <small>${count(visible.length)}</small>
    ${view==='queue'?'':`<label class="sort">${icon('ArrowUpDown',16)}<select aria-label="Sort by"><option value="default">Default order</option><option value="title">Title</option><option value="artist">Artist</option><option value="album">Album</option></select></label>`}
    </div>${rows(visible)}`
    if($('.sort select')) $('.sort select').value=order
  }
  syncPlaying()
}
function controls() {
  return `<div class="controls">
    ${btn('shuffle','Shuffle','Shuffle queue',19)}
    ${btn('previous','SkipBack','Previous song',20)}
    ${btn('play','Play','Play',20,'primary round')}
    ${btn('next','SkipForward','Next song',20)}
    ${btn('repeat','Repeat','Repeat',19)}
  </div>`
}
function timeline() {
  return `<div class="timeline"><span class="elapsed">0:00</span><input type="range" class="seek" aria-label="Seek" value="0" min="0" max="1000"><span class="total">${time(current?.seconds)}</span></div>`
}
function player() {
  const footer=$('#player')
  footer.hidden=!current
  document.body.classList.toggle('no-track',!current)
  if(!current) {footer.innerHTML='';return}
  footer.innerHTML=`<div class="player-track">
    <button class="track" data-do="expand" title="Now playing">${img(current)}
      <span><strong>${esc(current.title)}</strong><small>${esc(current.artist)}</small></span>
    </button>${like(current.id)}</div>
    <div class="middle">${controls()}${timeline()}</div>
    <div class="player-actions">${btn('queue','ListMusic','Play queue',21)}${btn('mute','Volume2','Mute',20)}
    <input type="range" class="vol" aria-label="Volume" min="0" max="100" value="${Math.round(settings.volume*100)}">
    ${btn('expand','Maximize2','Expand player',18)}</div>`
  if(modal.open && modal.classList.contains('expanded')) expanded()
  syncPlaying()
  syncTime()
  syncVolume()
}
function syncTime() {
  const t=audio.currentTime||0
  const duration=Number.isFinite(audio.duration)?audio.duration:current?.seconds||0
  $$('.elapsed').forEach(el=>el.textContent=time(t))
  $$('.total').forEach(el=>el.textContent=time(duration))
  $$('.seek').forEach(el=>{
    el.value=duration?1000*t/duration:0
    el.style.setProperty('--value',el.value/10+'%')
    el.setAttribute('aria-valuetext',time(t)+' of '+time(duration))
  })
}
function syncVolume() {
  const vol=$('.vol')
  if(!vol) return
  vol.value=audio.muted?0:Math.round(settings.volume*100)
  vol.style.setProperty('--value',vol.value+'%')
  const mute=$('[data-do="mute"]')
  mute.innerHTML=icon(+vol.value===0?'VolumeX':+vol.value<50?'Volume1':'Volume2')
  mute.title=+vol.value?'Mute':'Unmute'
  mute.setAttribute('aria-label',mute.title)
}
function syncPlaying() {
  const playing=!audio.paused
  document.body.classList.toggle('playing',playing)
  const glyph=playing?'Pause':'Play'
  $$('[data-do="play"]').forEach(b=>{b.innerHTML=icon(glyph,20,true); b.title=glyph; b.setAttribute('aria-label',glyph)})
  $$('[data-do="shuffle"]').forEach(b=>b.setAttribute('aria-pressed',settings.shuffle))
  $$('[data-do="repeat"]').forEach(b=>{
    b.setAttribute('aria-pressed',settings.repeat!==0)
    b.title=['Repeat off','Repeat all','Repeat one'][settings.repeat]
    b.setAttribute('aria-label',b.title)
    b.innerHTML=icon(settings.repeat===2?'Repeat1':'Repeat',19)
  })
  const mixBtn=$('[data-do="mix"]')
  if(mixBtn) {
    const running=activeMix===slide && playing
    mixBtn.innerHTML=icon(running?'Pause':'Play',16,true)+(running?'Pause mix':'Play mix')
  }
  $$('.song').forEach((row,i)=>{
    const selected=current?.id===row.dataset.song
    row.classList.toggle('current',selected)
    row.querySelector('.num').innerHTML=selected?'<span class="equalizer"><i></i><i></i><i></i><i></i></span>':String(i+1).padStart(2,'0')
  })
  $$('.card').forEach(b=>{
    const on=b.dataset.id===current?.id && playing
    b.classList.toggle('active',on)
    b.querySelector('.card-play').innerHTML=icon(on?'Pause':'Play',18,true)
    b.setAttribute('aria-label',(on?'Pause ':'Play ')+get(b.dataset.id).title)
  })
}
function reorder(list) {
  const copy=list.slice()
  for(let i=copy.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1))
    ;[copy[j],copy[i]]=[copy[i],copy[j]]
  }
  return copy
}
function toggleShuffle() {
  settings.shuffle=!settings.shuffle
  queue=settings.shuffle ? [current.id,...reorder(queue.filter(id=>id!==current.id))] : baseQueue.slice()
  save()
  if(view==='queue') render()
  syncPlaying()
}
function setTrack(t, autoplay=true) {
  audio.pause()
  if(musicUrl) URL.revokeObjectURL(musicUrl)
  current=t
  settings.last=t?.id
  save()
  if(!t) {
    audio.removeAttribute('src')
    audio.load()
    if('mediaSession' in navigator) navigator.mediaSession.metadata=null
    player()
    return
  }
  musicUrl=t.file?URL.createObjectURL(t.file):null
  audio.src=musicUrl||t.src
  if('mediaSession' in navigator && 'MediaMetadata' in window) {
    navigator.mediaSession.metadata=new MediaMetadata({title:t.title,artist:t.artist,album:t.album,artwork:[{src:new URL(cover(t),location.href).href}]})
  }
  if(autoplay) play()
  player()
}
function play() {
  if(!current) return
  audio.play().catch(e=>{ if(e.name!=='AbortError') notify('This song could not play. Try another audio file.') })
}
function toggle() { if(audio.paused) play(); else audio.pause() }
function start(list,first,shuffle=settings.shuffle,source) {
  if(!list.length) return
  activeMix=source
  baseQueue=ids(list)
  settings.shuffle=shuffle
  queue=shuffle?reorder(baseQueue):baseQueue.slice()
  if(first && shuffle) queue=[first,...queue.filter(id=>id!==first)]
  setTrack(get(first||queue[0]))
  if(view==='queue') render()
}
function step(direction, ended=false) {
  if(!current||!queue.length) return
  if(direction===-1 && audio.currentTime>3) {audio.currentTime=0;return}
  if(ended && settings.repeat===2) {audio.currentTime=0;play();return}
  const next=queue.indexOf(current.id)+direction
  if(ended && next>=queue.length && !settings.repeat) {audio.currentTime=0;audio.pause();syncPlaying();return}
  setTrack(get(queue[(next+queue.length)%queue.length]))
}
audio.volume=settings.volume
audio.addEventListener('timeupdate',syncTime)
audio.addEventListener('loadedmetadata',syncTime)
audio.addEventListener('pause',syncPlaying)
audio.addEventListener('play',syncPlaying)
audio.addEventListener('playing',()=>{
  settings.history=[current.id,...settings.history.filter(id=>id!==current.id)].slice(0,100)
  save()
  if(view==='recent') render()
})
audio.addEventListener('ended',()=>step(1,true))
audio.addEventListener('error',()=>{if(current)notify('Could not load this song. Try another file.')})
if('mediaSession' in navigator) {
  const actions={play,pause:()=>audio.pause(),previoustrack:()=>step(-1),nexttrack:()=>step(1),
    seekto:e=>{audio.currentTime=e.seekTime},seekforward:e=>{audio.currentTime+=e.seekOffset||10},
    seekbackward:e=>{audio.currentTime=Math.max(0,audio.currentTime-(e.seekOffset||10))}}
  for(const [action,fn] of Object.entries(actions)) {
    try {navigator.mediaSession.setActionHandler(action,fn)} catch {}
  }
}
function changeLike(id) {
  const liked=settings.likes.includes(id)
  settings.likes=liked?settings.likes.filter(l=>l!==id):[id,...settings.likes]
  save()
  if(view==='liked') render()
  $$('[data-do="like"]').filter(b=>b.dataset.id===id).forEach(b=>b.outerHTML=like(id))
  notify(liked?'Removed from Liked Songs':'Added to Liked Songs')
}
function updateCollection(){
  const playingCurrent=current && get(current.id)
  baseQueue=baseQueue.filter(get)
  queue=queue.filter(get)
  if(!playingCurrent) {
    activeMix=undefined
    queue=ids(all())
    baseQueue=queue.slice()
    setTrack(all()[0],false)
  }
  render()
}
const option=(action,glyph,text,extra='',style='')=>`<button class="option ${style}" data-do="${action}" ${extra}>${icon(glyph,20)}<span>${esc(text)}</span></button>`
function show(title,html,style='') {
  modal.className=style
  modal.innerHTML=`<div class="dialog-head"><h2>${esc(title)}</h2>${btn('close',style==='expanded'?'ChevronDown':'X','Close',21)}</div>${html}`
  if(!modal.open) modal.showModal()
  modal.scrollTop=0
}
modal.onclose=()=>{if(!modal.open){modal.className='';modal.innerHTML=''}}
function expanded() {
  show('Now playing',`<div class="stage"><div class="record">${img(current)}<div></div></div></div>
    <div class="track-big"><div><h2>${esc(current.title)}</h2><p>${esc(current.artist)}</p></div>${like(current.id)}</div>
    ${timeline()}${controls()}
    <div class="expanded-tools">${btn('queue','ListMusic','Play queue',22)}${btn('more','Ellipsis','Song options',23,'','data-id="'+current.id+'"')}</div>`,'expanded')
  modal.style.setProperty('--art','url("'+cover(current)+'")')
  syncTime()
  syncPlaying()
}
function options(t) {
  const attrs='data-id="'+t.id+'"'
  const p=playlist(view)
  show('Song options',`<div class="track summary">${img(t)}<span><strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small></span></div>`+
    option('add','ListPlus','Add to playlist',attrs)+
    (current?.id===t.id?'':option('play-next','ListStart','Play next',attrs)+option('append','ListEnd','Move to end of queue',attrs))+
    (p?option('unlist','ListMinus','Remove from playlist',attrs):'')+
    (view==='queue'&&current?.id!==t.id?option('dequeue','ListMinus','Remove from queue',attrs):'')+
    (t.file?option('remove','Trash2','Remove from library',attrs,'danger'):''))
}
function addTo(t) {
  show('Add to playlist',option('create','Plus','New playlist','data-id="'+t.id+'"')+
    settings.lists.map(p=>`<button class="option" data-do="save-to" data-list="${p.id}" data-id="${t.id}" ${p.ids.includes(t.id)?'disabled':''}>${listCover(p)}<span>${esc(p.name)}</span>${p.ids.includes(t.id)?icon('Check'):''}</button>`).join(''))
}
function editList(p,track) {
  show(p?'Rename playlist':'New playlist',`<form id="list-form"><label for="name">Playlist name</label>
  <input id="name" type="text" placeholder="Give your playlist a name" maxlength="55" required value="${esc(p?.name)}">
  <button class="pill primary" type="submit">${p?'Save changes':'Create playlist'}</button></form>`)
  $('#name').focus()
  $('#list-form').onsubmit=e=>{
    e.preventDefault()
    const name=$('#name').value.trim()
    if(!name) return $('#name').focus()
    if(p) p.name=name
    else settings.lists.unshift({name,id:crypto.randomUUID(),ids:track?[track]:[]})
    save()
    modal.close()
    render()
    notify(track?'Song added to '+name:p?'Playlist renamed':'Playlist created')
  }
}
function confirmAction(title,description,label,fn) {
  show(title,`<p>${esc(description)}</p><button class="pill confirm" id="yes">${label}</button>`)
  $('#yes').onclick=async()=>{
    $('#yes').disabled=true
    try {await fn()} catch {notify('Could not complete this action.')}
    modal.close()
  }
}
function queueTrack(id,first) {
  function insert(list) {
    const clean=list.filter(x=>x!==id)
    clean.splice(first?clean.indexOf(current.id)+1:clean.length,0,id)
    return clean
  }
  queue=insert(queue)
  baseQueue=insert(baseQueue)
  modal.close()
  if(view==='queue') render()
  notify(first?'Playing next':'Moved to end of queue')
}
function account() {
  if(portable) return show('Offline demo','<p>This local preview runs without an account. Use the hosted Pulse app for Google sign-in and email verification.</p>'+option('settings','Settings','Settings')+option('recent','History','Recently played'))
  show('Account',`<div class="track summary">${avatar}<span><strong>${esc(user.name)}</strong><small>${demo?'Local demo':esc(user.email)}</small></span></div>`+
    (demo?'<p>Demo mode is running on this computer. Real Google sign-in and email delivery are off.</p>'+option('signin','KeyRound','Preview sign-in & code'):'')+
    option('settings','Settings','Settings')+option('recent','History','Recently played')+
    (!demo||user.id==='sample'?option('logout','LogOut','Sign out'):''))
}
function preferences() {
  const toggle=(key,title)=>`<label class="option">${icon(key==='motion'?'AudioLines':'Disc3')}<span>${title}</span><input type="checkbox" data-set="${key}" ${settings[key]?'checked':''}></label>`
  show('Settings',toggle('motion','3D motion')+toggle('showSamples','Show demo music')+
    (portable?'':option('install','Download','Install Pulse'))+option('import','FolderInput','Import music')+
    `<p class="notice">${count(local.length)} in this browser. Your audio stays on this device. Keep your original files as a backup.${local.some(t=>t.temporary)?' Temporary songs are cleared when you reload.':''}</p>`+
    option('account','CircleUserRound','Account'))
}
function importDialog() {
  show('Import music','<p>Select audio files from your device. Pulse saves a local copy and skips duplicate files.</p>'+
    option('files','FileAudio2','Choose audio files')+
    ('webkitdirectory' in $('#folders')?option('folders','FolderOpen','Choose a music folder'):'')+
    '<p class="notice">MP3, M4A, WAV, FLAC, OGG and other formats your browser can play.</p>')
}
let importing=false
async function importFiles(input) {
  if(importing) return notify('An import is already running.')
  const files=[...input].filter(audioFile)
  if(!files.length) return notify('No audio files found.')
  importing=true
  let duplicates=0,failed=0,added=0,temporary=0,cancelled=false,storageFull=false
  const seen=new Map()
  const remember=file=>{
    if(!seen.has(file.size)) seen.set(file.size,[])
    seen.get(file.size).push(file)
  }
  for(const t of local) remember(t.file)
  const wasEmpty=!local.length
  show('Importing music','<p id="progress"></p><progress max="'+files.length+'" value="0"></progress><button id="stop" class="back">Stop import</button>')
  const progress=$('#progress'),bar=$('progress')
  $('#stop').onclick=()=>{cancelled=true}
  try {
    for(const [i,file] of files.entries()) {
      if(cancelled) break
      progress.textContent=(i+1)+' / '+files.length+' · '+file.name
      bar.value=i
      try {
        if(await isDuplicate(file,seen.get(file.size))) {duplicates++;continue}
        const track=await readTrack(file)
        if(!track) { failed++;continue }
        if(storageAvailable&&!storageFull) {
          try {await saveTrack(track)}
          catch(e) {
            if(e.name==='QuotaExceededError') storageFull=true
            else storageAvailable=false
          }
        }
        if(!storageAvailable || storageFull) {track.temporary=true;temporary++}
        local.unshift(track)
        remember(file)
        added++
      } catch {failed++}
    }
  } finally {
    importing=false
    if(modal.contains(bar)) modal.close()
    indexTracks()
    if(added) {
      if(wasEmpty && demo && !settings.history.length && current?.src) {
        queue=ids(local);baseQueue=queue.slice()
        setTrack(local[0],false)
      }
      updateCollection()
      navigate('device')
    }
    notify([count(added)+' imported',duplicates&&duplicates+' duplicates',failed&&failed+' failed',storageFull&&'Storage full',temporary&&temporary+' available only in this tab',cancelled&&'Stopped'].filter(Boolean).join(' · '),5000)
  }
}
for (const el of [$('#files'),$('#folders')]) {
  el.onchange=()=>{if(el.files.length) importFiles(el.files);el.value=''}
}
window.addEventListener('dragover',e=>e.preventDefault())
window.addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer.files.length) importFiles(e.dataTransfer.files)})
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installing=e})
async function install() {
  if(installing) {await installing.prompt();installing=null;modal.close();return}
  const installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone
  show('Install Pulse',installed?'<p>You’re already using the installed player.</p>':
    '<p>Open Pulse in your phone browser. On Android, open the browser menu and choose Install app or Add to Home screen. On iPhone, use Share, then Add to Home Screen.</p>'+(demo?'<p class="notice">This preview is local to your computer. Phone access requires hosting Pulse on HTTPS.</p>':''))
}

const actions={
  'samples':()=>{settings.showSamples=true;save();indexTracks();updateCollection()},
  'mix':()=>activeMix===slide?toggle():start(mix(slide),null,false,slide),
  'mix-shuffle':()=>start(mix(slide),null,true,slide),
  'slide-prev':()=>changeSlide((slide+2)%3),'slide-next':()=>changeSlide((slide+1)%3),
  'slide':b=>changeSlide(Number(b.dataset.at)),
  'play-all':()=>start(visible,null,false),
  'shuffle-all':()=>start(visible,null,true),
  'more-rows':()=>{limit+=50;render()},
  'card':b=>current?.id===b.dataset.id?toggle():start(picked,b.dataset.id),
  'track':b=>current?.id===b.dataset.id?toggle():start(visible,b.dataset.id),
  'play':toggle,'next':()=>step(1),'previous':()=>step(-1),'shuffle':toggleShuffle,
  'repeat':()=>{settings.repeat=(settings.repeat+1)%3;save();syncPlaying()},
  'like':b=>changeLike(b.dataset.id),
  'mute':()=>{if(!settings.volume){settings.volume=.7;audio.volume=.7;audio.muted=false;save()}else audio.muted=!audio.muted;syncVolume()},
  'expand':expanded,'queue':()=>navigate('queue'),'recent':()=>navigate('recent'),
  'more':b=>options(get(b.dataset.id)),
  'play-next':b=>queueTrack(b.dataset.id,true),'append':b=>queueTrack(b.dataset.id,false),
  'dequeue':b=>{queue=queue.filter(id=>id!==b.dataset.id);baseQueue=baseQueue.filter(id=>id!==b.dataset.id);modal.close();render()},
  'add':b=>addTo(get(b.dataset.id)),
  'save-to':b=>{const p=playlist(b.dataset.list);p.ids.push(b.dataset.id);save();modal.close();render();notify('Added to '+p.name)},
  'unlist':b=>{const p=playlist(view);p.ids=p.ids.filter(id=>id!==b.dataset.id);save();modal.close();render();notify('Removed from playlist')},
  'remove':b=>{
    const t=get(b.dataset.id)
    confirmAction('Remove song?','“'+t.title+'” will be removed from Pulse. The original file on your device stays untouched.','Remove song',async()=>{
      if(!t.temporary) await saveTrack(t,true)
      local=local.filter(x=>x.id!==t.id)
      for(const p of settings.lists) p.ids=p.ids.filter(id=>id!==t.id)
      settings.likes=settings.likes.filter(id=>id!==t.id)
      settings.history=settings.history.filter(id=>id!==t.id)
      save()
      if(urls.has(t.id)) URL.revokeObjectURL(urls.get(t.id))
      urls.delete(t.id)
      indexTracks()
      updateCollection()
    })
  },
  'create':b=>editList(null,b.dataset.id),
  'edit-list':()=>show('Playlist options',option('rename','Pencil','Rename playlist')+option('delete','Trash2','Delete playlist','','danger')),
  'rename':()=>editList(playlist(view)),
  'delete':()=>confirmAction('Delete playlist?','Your songs will stay in the library.','Delete playlist',()=>{
    settings.lists=settings.lists.filter(p=>p.id!==view);save();navigate('playlists')
  }),
  'settings':preferences,'account':account,'install':install,
  'import':importDialog,
  'files':()=>{modal.close();$('#files').click()},
  'folders':()=>{modal.close();$('#folders').click()},
  'close':()=>modal.close(),
  'signin':()=>location.assign('/signin'),
  'logout':async()=>{
    const res=await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).catch(()=>null)
    if(res?.ok) location.replace('/signin')
    else {modal.close();notify('Could not sign out. Check your connection.')}
  },
  'search':()=>{
    if($('header').classList.contains('searching')) {navigate(lastView);return}
    $('header').classList.add('searching')
    window.scrollTo(0,0)
    search.focus()
  }
}
function changeSlide(n) {slide=n;$('.hero').outerHTML=hero();syncPlaying()}
document.addEventListener('click',event=>{
  const button=event.target.closest('button')
  if(!button){
    const row=event.target.closest('.song')
    if(row) row.querySelector('.track').click()
    if(event.target===modal) {
      const r=modal.getBoundingClientRect()
      if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom) modal.close()
    }
    return
  }
  if(button.dataset.view) navigate(button.dataset.view)
  else actions[button.dataset.do]?.(button)
})
document.addEventListener('input',e=>{
  const el=e.target
  if(el===search) {
    if(el.value.trim()) navigate('search')
    else {view=lastView;render()}
  }
  if(el.matches('.seek')&&audio.duration) {
    audio.currentTime=audio.duration*Number(el.value)/1000
    syncTime()
  }
  if(el.matches('.vol')) {
    audio.muted=false
    settings.volume=Number(el.value)/100
    audio.volume=settings.volume
    save()
    syncVolume()
  }
})
document.addEventListener('change',e=>{
  const el=e.target
  if(el.matches('.sort select')) {order=el.value;render()}
  if(el.dataset.set) {
    settings[el.dataset.set]=el.checked
    document.body.classList.toggle('reduce',!settings.motion)
    save()
    indexTracks()
    updateCollection()
  }
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && !modal.open && (view==='search'||document.activeElement===search)) {e.preventDefault();search.blur();navigate(lastView);return}
  if(e.target.closest('input,select,textarea')||e.ctrlKey||e.metaKey||e.altKey) return
  if(e.key==='/'&&!modal.open) {e.preventDefault();search.focus()}
  if(e.key===' '&&current&&!e.target.closest('button')&&(!modal.open||modal.matches('.expanded'))) {e.preventDefault();toggle()}
})
page.addEventListener('pointermove',e=>{
  if(!settings.motion || e.pointerType!=='mouse')return
  const el=e.target.closest('.card,.hero')
  if(!el)return
  const r=el.getBoundingClientRect()
  el.style.setProperty('--x',(e.clientX-r.left)/r.width-.5)
  el.style.setProperty('--y',(e.clientY-r.top)/r.height-.5)
})
page.addEventListener('pointerout',e=>{
  const el=e.target.closest('.card,.hero')
  if(el&&!el.contains(e.relatedTarget)) {el.style.removeProperty('--x');el.style.removeProperty('--y')}
})
if(!demo) {
  async function checkSession() {
    if(document.hidden) return
    const data=await fetch('/api/session').then(r=>r.json()).catch(()=>null)
    if(data && data.user?.id!==user.id) {audio.pause();location.replace('/')}
  }
  document.addEventListener('visibilitychange',checkSession)
  window.addEventListener('pageshow',checkSession)
  setInterval(checkSession,60000)
}
if(!portable && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{})
if(settings.shuffle && current) queue=[current.id,...reorder(queue.filter(id=>id!==current.id))]
render()
setTrack(current,false)
