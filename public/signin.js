const form=document.querySelector('#form')
const feedback=document.querySelector('#feedback')
const errors={
  google:'Google sign-in did not finish. Please try again.',
  mail:'The email could not be sent. Please try again later.',
  state:'Your sign-in expired. Start again.',
  limit:'Too many codes requested. Try again later.'
}
const google='<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.27-4.74 3.27-8.09Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76a6.6 6.6 0 0 1-9.84-3.48H2.18v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.87 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88Z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.07.56 4.21 1.65l3.15-3.15A10.55 10.55 0 0 0 12 1 11 11 0 0 0 2.18 7.06L5.87 9.9A6.57 6.57 0 0 1 12 5.38Z"/></svg>'
let timer
async function post(action,data={}) {
  const res=await fetch('/api/'+action,{method:'POST',body:JSON.stringify(data),headers:{'Content-Type':'application/json'}})
  if(!res.ok) {
    if(res.status===401) await render()
    throw Error((await res.json()).error)
  }
}
async function render() {
  clearInterval(timer)
  const {demo,challenge,user}=await fetch('/api/session').then(r=>r.json())
  if(user && !demo) return location.replace('/')
  if(!challenge) {
    form.innerHTML='<span class="label">Your music player</span><h1>Welcome to Pulse</h1><p>Sign in with Google, then verify the code sent to your email to open your library.</p>'+
      (demo ? '<button class="pill google" disabled>'+google+'Continue with Google</button><p class="notice">Local demo · Google and email delivery are off. Try the code screen with a sample account.</p><button class="pill primary" data-action="preview">Try demo verification</button><a class="back" href="/">Back to player</a>' :
      '<a class="pill google" href="/auth/google">'+google+'Continue with Google</a>')
    return
  }
  form.innerHTML='<span class="label">Verification</span><h1>Enter your code</h1><p id="address"></p><form><input id="code" type="text" inputmode="numeric" autocomplete="one-time-code" required pattern="[0-9]{6}" placeholder="000000" maxlength="6" aria-label="6-digit code"><button type="submit" class="pill primary">Verify &amp; continue</button></form><button class="back" data-action="resend"></button><button class="back muted" data-action="logout">Back to sign in</button>'
  form.querySelector('#address').textContent=demo ? 'Local demo code is '+challenge.preview+'. No email was sent.' : 'We sent a six-digit code to '+challenge.email+'. It expires in 5 minutes.'
  const button=form.querySelector('[data-action=resend]')
  const until=Date.now()+challenge.wait*1000
  function tick(){
    const sec=Math.max(0,Math.ceil((until-Date.now())/1000))
    button.textContent=sec?'Resend code in '+sec+'s':'Resend code'
    button.disabled=!!sec
  }
  tick()
  timer=setInterval(tick,1000)
  form.querySelector('input').focus()
}
let busy=false
async function handle(action) {
  if (busy) return
  busy=true
  feedback.textContent=''
  try {
    await post(action,action==='verify'?{code:form.querySelector('input').value}:{})
    if(action==='verify') return location.replace('/')
    await render()
  } catch(e) { feedback.textContent=e.message }
  finally { busy=false }
}
form.addEventListener('submit',e=>{e.preventDefault();handle('verify')})
form.addEventListener('click',e=>{if(e.target.dataset.action) handle(e.target.dataset.action)})
render().catch(()=>feedback.textContent='Cannot connect to Pulse. Please reload.')
feedback.textContent=errors[new URLSearchParams(location.search).get('error')]||''
