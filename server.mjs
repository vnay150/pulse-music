import { createServer } from 'node:http'
import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto'
import { existsSync, createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('./public/', import.meta.url))
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' }
const random = () => randomBytes(32).toString('base64url')
const hash = str => createHash('sha256').update(str).digest()
const minute = 60_000
const loopback = ['127.0.0.1', 'localhost', '[::1]']
const required = ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','RESEND_API_KEY','MAIL_FROM']

function fail(message, status=400) { throw Object.assign(new Error(message),{status}) }
function json(res, data, status=200) {
  res.writeHead(status,{'Content-Type':'application/json'})
  res.end(JSON.stringify(data))
}
function redirect(res, location) { res.writeHead(303, { Location:location }); res.end() }
async function body(req) {
  let text = ''
  for await (const chunk of req) {
    text += chunk
    if (text.length > 1024) fail('Request too large',413)
  }
  try { return JSON.parse(text) || {} } catch { fail('Invalid request') }
}
async function serve(req, res, path) {
  if (!/^\/(?:art\/|music\/)?[\w-]+\.[a-z0-9]+$/.test(path) || !mime[extname(path)]) fail('Not found',404)
  const file = resolve(root, '.' + path)
  const info = await stat(file).catch(()=>null)
  if (!info?.isFile()) fail('Not found',404)
  const size = info.size
  res.setHeader('Content-Type', mime[extname(path)])
  if (path.startsWith('/art/')) res.setHeader('Cache-Control','public, max-age=86400')
  let start=0, end=size-1
  if(path.endsWith('.mp3')) {
    res.setHeader('Accept-Ranges','bytes')
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    if(range) {
      start = Number(range[1])
      if (range[2]) end=Math.min(end,Number(range[2]))
      if(start>end) {
        res.writeHead(416,{'Content-Range':'bytes */'+size})
        return res.end()
      }
      res.statusCode=206
      res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
    }
  }
  res.setHeader('Content-Length',end-start+1)
  if (req.method==='HEAD') return res.end()
  createReadStream(file,{start,end}).on('error',()=>res.destroy()).pipe(res)
}

export function pulse({env=process.env, demo=false, request=fetch, now=Date.now}={}) {
  const origin=new URL(env.APP_ORIGIN || 'http://localhost:'+(env.PORT || 4173))
  const secure=origin.protocol==='https:'
  if(!secure && !(loopback.includes(origin.hostname) && origin.protocol==='http:')) throw Error('Set an HTTPS APP_ORIGIN.')
  if(demo && (!loopback.includes(origin.hostname) || required.some(key=>env[key]))) {
    throw Error('Demo only runs locally without provider credentials. Use node server.mjs for live mode.')
  }
  if(!demo && required.some(key=>!env[key])) throw Error('Set up .env first, or run node server.mjs --demo for the local preview.')
  const pending=new Map(), sessions=new Map(), states=new Map(), limits=new Map()
  const sweep=setInterval(()=>{
    for(const map of [pending,sessions,states,limits]) for(const [k,v] of map) if(v.until<=now()) map.delete(k)
  },minute)
  sweep.unref()
  function active(map,key) {
    const value=map.get(key)
    if(value && value.until>now()) return value
    map.delete(key)
  }
  function limit(key, max, period) {
    const bucket=active(limits,key) || {count:0, until:now()+period}
    if(bucket.count>=max) fail('Too many requests. Please try again later.',429)
    bucket.count++
    limits.set(key,bucket)
  }
  async function upstream(url, options) {
    const response=await request(url,{...options, signal:AbortSignal.timeout(12000),redirect:'error'})
    if(!response.ok) throw Error('Service request failed')
    return response.json()
  }
  const redirectUri=origin.origin+'/auth/callback'
  async function identify(code,verifier) {
    const token=await upstream('https://oauth2.googleapis.com/token',{
      method:'POST', body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,
        client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:redirectUri,grant_type:'authorization_code',code_verifier:verifier})
    })
    if(!token.access_token) fail('Google sign-in failed')
    // This access token comes directly from the code exchange, never from the browser.
    const info=await upstream('https://openidconnect.googleapis.com/v1/userinfo',{
      headers:{Authorization:'Bearer '+token.access_token}
    })
    if(!info.sub || !info.email || info.email_verified!==true) fail('Use a verified Google account.')
    return {id:hash('google:'+info.sub).toString('hex'), email:info.email, name:info.name||info.email.split('@')[0]}
  }
  async function sendCode(login) {
    const time=now()
    if(login.readyAt>time || login.sending) fail('Please wait before requesting a new code.',429)
    limit('mail:'+login.user.id,5,15*minute)
    login.sending=true
    const code=String(randomInt(100000,1000000))
    try {
      if (!demo) {
        const result=await upstream('https://api.resend.com/emails',{method:'POST',
          headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
          body:JSON.stringify({from:env.MAIL_FROM,to:[login.user.email],subject:'Your Pulse sign-in code',
            text:'Your Pulse verification code is '+code+'. It expires in 5 minutes. Do not share it. If you did not request this sign-in, ignore this email.'})
        })
        if(!result.id) throw Error('Mail not accepted')
      } else login.preview=code
      login.digest=hash(code)
      login.expires=now()+5*minute
      login.readyAt=now()+minute
    } finally { login.sending=false }
  }
  const cookiePrefix=secure?'__Host-pulse_':'pulse_'
  async function handle(req,res) {
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
    const local = loopback.some(host=>req.headers.host===host+':'+origin.port)
    if(req.headers.host!==origin.host && !(demo && local)) fail('Unknown host',403)
    const url=new URL(req.url,origin)
    const path=url.pathname
    const post=req.method==='POST'
    if(post && (req.headers.origin!==(demo?'http://'+req.headers.host:origin.origin) ||
      req.headers['content-type']!=='application/json')) fail('Invalid request origin',403)
    if(!['GET','HEAD','POST'].includes(req.method)) fail('Method not allowed',405)
    const cookies=Object.fromEntries((req.headers.cookie||'').split(/;\s*/).map(c=>c.split('=')))
    const get=name=>cookies[cookiePrefix+name]
    function set(name,value,seconds=0) {
      res.appendHeader('Set-Cookie',cookiePrefix+name+'='+value+'; HttpOnly; SameSite=Lax; Path=/; Max-Age='+seconds+(secure?'; Secure':''))
    }
    const session=active(sessions,get('sid'))
    const login=active(pending,get('otp'))
    const ip=req.socket.remoteAddress
    async function challenge(user) {
      const record={user,until:now()+15*minute,tries:0}
      await sendCode(record)
      const id=random()
      pending.delete(get('otp'))
      pending.set(id,record)
      set('otp',id,900)
    }
    if(!post && path==='/auth/google' && !demo) {
      limit('auth:'+ip,60,5*minute)
      const state=random(), verifier=random()
      states.set(state,{verifier,until:now()+10*minute})
      set('state',state,600)
      const query=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:redirectUri,response_type:'code',
        scope:'openid email profile',state,prompt:'select_account',code_challenge:hash(verifier).toString('base64url'),code_challenge_method:'S256'})
      return redirect(res,'https://accounts.google.com/o/oauth2/v2/auth?'+query)
    }
    if(!post && path==='/auth/callback' && !demo) {
      const state=get('state'), flow=active(states,state)
      if(!flow || url.searchParams.get('state')!==state) return redirect(res,'/signin?error=state')
      states.delete(state)
      set('state','')
      if(!url.searchParams.get('code')) return redirect(res,'/signin?error=google')
      let user
      try { user=await identify(url.searchParams.get('code'),flow.verifier) }
      catch { return redirect(res,'/signin?error=google') }
      try { await challenge(user) }
      catch(e) { return redirect(res,e.status===429?'/signin?error=limit':'/signin?error=mail') }
      return redirect(res,'/signin')
    }
    if(post && path==='/api/preview' && demo) {
      await challenge({id:'sample',name:'Demo listener',email:'listener@example.com'})
      return json(res,{ok:true})
    }
    if(!post && path==='/api/session') {
      const user=session?.user || (demo ? {id:'demo',name:'Demo listener'} : null)
      const challenge=login && {email:login.user.email,wait:Math.max(0,Math.ceil((login.readyAt-now())/1000)),
        ...(demo && {preview:login.preview})}
      return json(res,{user,demo,challenge})
    }
    if(post && path==='/api/logout') {
      sessions.delete(get('sid'))
      pending.delete(get('otp'))
      states.delete(get('state'))
      for(const name of ['sid','otp','state']) set(name,'')
      return json(res,{ok:true})
    }
    if(post && path==='/api/resend') {
      if(!login) fail('Please sign in again.',401)
      await sendCode(login)
      return json(res,{ok:true})
    }
    if(post && path==='/api/verify') {
      const {code}=await body(req)
      // Re-check after reading the body. Only one request can consume a challenge.
      if(!login || active(pending,get('otp'))!==login) fail('Please sign in again.',401)
      if(login.expires<=now()) fail('This code has expired. Request a new code.')
      if(typeof code!=='string' || !/^\d{6}$/.test(code) || !timingSafeEqual(login.digest,hash(code))) {
        if(++login.tries>=5) {
          pending.delete(get('otp'))
          fail('Too many incorrect codes. Please sign in again.',401)
        }
        fail('Incorrect code. Try again.')
      }
      pending.delete(get('otp'))
      sessions.delete(get('sid'))
      const sid=random()
      sessions.set(sid,{user:login.user,until:now()+7*86400000})
      set('otp','')
      set('sid',sid,604800)
      return json(res,{ok:true})
    }
    if(post) fail('Not found',404)
    if(path==='/signin') return serve(req,res,'/signin.html')
    const allowed=demo || session
    if(path==='/') return allowed ? serve(req,res,'/index.html') : redirect(res,'/signin')
    const open=['/styles.css','/signin.js','/icons.js','/manifest.webmanifest','/sw.js']
    if(!allowed && !open.includes(path) && !path.startsWith('/art/')) fail('Please sign in.',401)
    return serve(req,res,path)
  }
  const server=createServer((req,res)=>handle(req,res).catch(e=>{
    if(res.headersSent) return res.destroy()
    json(res,{error:e.status?e.message:'Service unavailable. Please try again.'},e.status||503)
  }))
  server.on('close',()=>clearInterval(sweep))
  return server
}

if (resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)) {
  if(existsSync('.env')) process.loadEnvFile('.env')
  const demo=process.argv.includes('--demo')
  const port=Number(process.env.PORT||4173)
  const host=demo?'127.0.0.1':(process.env.HOST||'127.0.0.1')
  const app=pulse({demo})
  app.listen(port,host,()=>console.log('Pulse '+(demo?'· local demo ':'')+' → '+(process.env.APP_ORIGIN||'http://localhost:'+port)))
}
