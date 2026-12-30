// Only cache public assets. Login, music and the player always pass through the session gate.
const cacheName = 'pulse-assets-v1'
self.addEventListener('install', e=>e.waitUntil(self.skipWaiting()))
self.addEventListener('activate', e=>e.waitUntil((async()=>{
  for(const key of await caches.keys()) {
    if(key.startsWith('pulse-assets-') && key!==cacheName) await caches.delete(key)
  }
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url)
  if(e.request.method!=='GET' || url.origin!==self.location.origin || !url.pathname.startsWith('/art/')) return
  e.respondWith((async()=>{
    const cache=await caches.open(cacheName)
    const cached=await cache.match(e.request)
    if(cached) return cached
    const response=await fetch(e.request)
    if(response.ok) await cache.put(e.request,response.clone())
    return response
  })())
})
