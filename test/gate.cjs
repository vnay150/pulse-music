// Exercise live-mode page routing and the real session cookie with provider responses stubbed locally.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {once}=require('node:events')
;(async()=>{
 const {pulse}=await import('../server.mjs')
 const env={PORT:48193,GOOGLE_CLIENT_ID:'localtest',GOOGLE_CLIENT_SECRET:'fixture',RESEND_API_KEY:'fixture',MAIL_FROM:'test@example.com',APP_ORIGIN:'http://127.0.0.1:48193'}
 let code
 const server=pulse({env,request:async(url,opts)=>{
   if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'from-provider'})
   if(url==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({sub:'demo',email:'user@example.com',email_verified:true})
   assert.equal(url,'https://api.resend.com/emails')
   code=JSON.parse(opts.body).text.match(/\d{6}/)[0]
   return Response.json({id:'fixture'})
 }})
 // Redirect to the local callback before any provider URL reaches Chrome.
 server.prependListener('request',(req,res)=>{
   const original=res.writeHead.bind(res)
   res.writeHead=(status,headers)=>{
     if(headers?.Location?.startsWith('https://accounts.google.com/')) {
       const state=new URL(headers.Location).searchParams.get('state')
       headers.Location='/auth/callback?code=fixture&state='+state
     }
     return original(status,headers)
   }
 })
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try {
  server.listen(env.PORT,'127.0.0.1')
  await once(server,'listening')
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true})
  page.setDefaultTimeout(6000)
  page.on('pageerror',e=>console.error(e.message))
  await page.goto(env.APP_ORIGIN)
  assert.equal(page.url(),env.APP_ORIGIN+'/signin')
  await page.click('a.google')
  await page.waitForSelector('#code')
  assert.equal(await page.locator('.hero').count(),0)
  assert.equal(await page.locator('#address').textContent(),'We sent a six-digit code to user@example.com. It expires in 5 minutes.')
  await page.fill('#code',code)
  await page.click('form button')
  await page.waitForSelector('.hero')
  assert.equal(await page.locator('.card').count(),0)
  await page.click('[data-do="samples"]')
  assert.equal(await page.locator('.card').count(),6)
  await page.click('#profile')
  await page.click('[data-do="logout"]')
  await page.waitForSelector('a.google')
  await page.goto(env.APP_ORIGIN)
  assert.equal(page.url(),env.APP_ORIGIN+'/signin')
  console.log('Live-mode login gate passed with simulated providers, including logout.')
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
