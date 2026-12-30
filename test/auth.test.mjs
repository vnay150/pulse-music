import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {pulse} from '../server.mjs'

async function fixture(t,options={}) {
  let time=0, code, mails=0
  const env={APP_ORIGIN:'https://pulse.example',GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',RESEND_API_KEY:'test',MAIL_FROM:'dev@pulse.example'}
  const server=pulse({env,now:()=>time,request:async(url,init)=>{
    if(url==='https://oauth2.googleapis.com/token') {
      assert.equal(init.body.get('code'),'consent')
      assert.ok(init.body.get('code_verifier'))
      return Response.json({access_token:'access'})
    }
    if(url==='https://openidconnect.googleapis.com/v1/userinfo') {
      assert.equal(init.headers.Authorization,'Bearer access')
      return Response.json({email_verified:!options.unverified,sub:'123',name:'Demo',email:'user@example.com'})
    }
    assert.equal(url,'https://api.resend.com/emails')
    assert.equal(init.headers.Authorization,'Bearer test')
    const email=JSON.parse(init.body)
    assert.deepEqual(email.to,['user@example.com'])
    code=email.text.match(/\d{6}/)[0]
    mails++
    return Response.json(options.mailFails?{}:{id:'test'})
  }})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const {port}=server.address()
  env.APP_ORIGIN='http://127.0.0.1:'+port
  // Exercise HTTP through a test-only proxy boundary with the configured public Host.
  server.prependListener('request',req=>{req.headers.host='pulse.example'})
  t.after(()=>server.close())
  const cookies=new Map()
  async function call(path,body,origin='https://pulse.example',reuseCookie) {
    const headers={cookie:reuseCookie||[...cookies].map(([k,v])=>k+'='+v).join('; ')}
    if(body) Object.assign(headers,{Origin:origin,'Content-Type':'application/json'})
    const res=await fetch(env.APP_ORIGIN+path,{redirect:'manual',headers,method:body?'POST':'GET',body:body&&JSON.stringify(body)})
    for(const cookie of res.headers.getSetCookie()) {
      assert.match(cookie,/HttpOnly; SameSite=Lax; Path=\/; Max-Age=\d+; Secure/)
      const [k,v]=cookie.split(';')[0].split('=')
      if(v) cookies.set(k,v)
      else cookies.delete(k)
    }
    return res
  }
  async function login(){
    const redirect=await call('/auth/google')
    const location=new URL(redirect.headers.get('location'))
    assert.equal(location.hostname,'accounts.google.com')
    assert.equal(location.searchParams.get('redirect_uri'),'https://pulse.example/auth/callback')
    assert.equal(location.searchParams.get('code_challenge_method'),'S256')
    const state=location.searchParams.get('state')
    return call('/auth/callback?code=consent&state='+state)
  }
  return {call,login,cookies,code:()=>code,mails:()=>mails,advance:ms=>time+=ms}
}
test('live mode refuses incomplete setup and demo only runs locally without credentials',()=>{
  assert.throws(()=>pulse({env:{}}))
  assert.throws(()=>pulse({env:{APP_ORIGIN:'https://example.org'},demo:true}))
  assert.throws(()=>pulse({env:{GOOGLE_CLIENT_ID:'any'},demo:true}))
})
test('verified Google account still needs an emailed code. Sessions can be revoked',async t=>{
  const {call,login,code,cookies}=await fixture(t)
  assert.equal((await call('/')).headers.get('location'),'/signin')
  assert.equal((await call('/api/preview',{})).status,404)
  assert.equal((await call('/auth/callback?state=wrong')).headers.get('location'),'/signin?error=state')
  assert.equal((await login()).headers.get('location'),'/signin')
  const session=await (await call('/api/session')).json()
  assert.equal(session.user,null)
  assert.deepEqual(session.challenge,{email:'user@example.com',wait:60})
  for(const path of ['/index.html','/app.js','/music/0.mp3','/library.js']) assert.equal((await call(path)).status,401)
  assert.equal((await call('/api/verify',{code:code()},'https://other.example')).status,403)
  const otp='__Host-pulse_otp='+cookies.get('__Host-pulse_otp')
  const results=await Promise.all([call('/api/verify',{code:code()}),call('/api/verify',{code:code()})])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,401])
  assert.equal((await call('/api/verify',{code:code()},undefined,otp)).status,401)
  assert.equal((await call('/')).status,200)
  assert.equal((await call('/app.js')).status,200)
  assert.equal((await call('/.env')).status,404)
  assert.equal((await call('/server.mjs')).status,404)
  assert.equal((await (await call('/api/session')).json()).user.email,'user@example.com')
  const sid='__Host-pulse_sid='+cookies.get('__Host-pulse_sid')
  await call('/api/logout',{})
  assert.equal((await call('/app.js',undefined,undefined,sid)).status,401)
})
test('expired codes, cooldown, resend and incorrect-attempt limit',async t=>{
  const {login,call,advance,code,mails}=await fixture(t)
  await login()
  assert.equal((await call('/api/resend',{})).status,429)
  assert.equal(mails(),1)
  advance(300001)
  assert.equal((await call('/api/verify',{code:code()})).status,400)
  assert.equal((await call('/api/resend',{})).status,200)
  assert.equal(mails(),2)
  for(let i=0;i<5;i++) assert.equal((await call('/api/verify',{code:'000000'})).status,i===4?401:400)
  assert.equal((await call('/api/verify',{code:code()})).status,401)
})
test('unverified Google email is rejected before sending',async t=>{
  const {login,mails}=await fixture(t,{unverified:true})
  assert.equal((await login()).headers.get('location'),'/signin?error=google')
  assert.equal(mails(),0)
})
test('a failed email does not unlock the player or leave an active code',async t=>{
  const {login,call}=await fixture(t,{mailFails:true})
  assert.equal((await login()).headers.get('location'),'/signin?error=mail')
  assert.equal((await call('/api/verify',{code:'000000'})).status,401)
  assert.equal((await call('/app.js')).status,401)
})
