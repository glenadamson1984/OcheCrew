import {watch} from './career-auth.mjs'

export function connect(game,open,reset,initial,legacy){
  const status=document.querySelector('#sync')
  const account=document.querySelector('#account')
  const panel=(title,body)=>{
    game.innerHTML='<article class="match"><h2>'+title+'</h2>'+body+'</article>'
  }
  let session
  window.addEventListener('beforeunload',e=>{
    if(session?.pending){e.preventDefault();e.returnValue=true}
  })
  function report(message,retry,label='Retry save'){
    status.textContent=message
    if(retry){
      const button=document.createElement('button')
      button.textContent=label
      button.onclick=retry
      status.append(' ',button)
    }
  }
  watch(async user=>{
    const current=session={pending:null}
    reset()
    game.replaceChildren()
    game.inert=false
    account.textContent=''
    report('')
    if(!user?.emailVerified){
      const view=new URLSearchParams(location.search).get('view')
      const title=view==='ranks'?'World Rankings':view==='room'?'Trophy Room':'Career Mode'
      const login='/player.html?virtual=1'+(view==='ranks'||view==='room'?'&view='+view:'')
      panel(title,'<p>Use your OcheCrew account to keep your fixtures, training and trophies across devices. Verify your email to play. Ages 18+.</p><a href="'+login+'#login">'+(user?'Finish verification':'Sign in')+'</a>'+(!user?'<a href="'+login+'#register">Create free account</a>':'')+'<a href="/virtual.html">Play a guest Quick Match</a>')
      return
    }
    account.textContent=user.email
    let revision=null,busy=false
    async function request(action,state){
      const token=await user.getIdToken()
      if(current!==session)throw Error()
      const response=await fetch('/api/virtual-save',{
        method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({action,state,revision})
      })
      if(!response.ok)throw response.status
      const data=await response.json()
      if(current!==session||(!data.revision&&(action==='write'||data.state!==null)))throw Error()
      revision=data.revision
      return data.state
    }
    async function flush(){
      if(busy||current!==session)return
      busy=true
      report('Saving…')
      try{
        while(current.pending){
          const snapshot=current.pending
          await request('write',snapshot)
          if(current!==session)return
          if(snapshot===current.pending)current.pending=null
        }
        report('Career saved')
      }catch(code){
        if(current!==session)return
        if(code===409){
          game.inert=true
          report('Another tab or device saved first. Reloading discards unsaved changes here.',()=>{
            if(confirm('Discard unsaved changes and load the account save?')){
              current.pending=null
              location.reload()
            }
          },'Load account save')
        }else report('Unsaved changes. Keep this page open and check your connection.',flush)
      }finally{busy=false}
    }
    function save(next){
      if(current!==session)return
      current.pending=next
      flush()
    }
    function start(state){
      open(state,save)
      save(state)
    }
    report('Opening your career…')
    try{
      const saved=await request('read')
      if(current!==session)return
      if(saved){
        open(saved,save)
        report('Career saved')
      }else if(legacy){
        report('Choose your starting point')
        panel('Bring your career with you?','<p>This browser has an older guest save. Import only if it belongs to you. The original stays on this device. Starting fresh keeps the account separate and closes this import option.</p><button class="primary">Import my guest career</button><button>Start a new career</button>')
        const [take,skip]=game.querySelectorAll('button')
        take.onclick=()=>start(legacy)
        skip.onclick=()=>start(initial)
      }else{
        report('Ready to begin')
        panel('Your first season','<p>Your career will save to this account. Sign in on another browser to pick up where you left off.</p><p>Already have a guest career? Open Career Mode in the original browser on the same site to import it before starting here.</p><button class="primary">Start a new career</button>')
        game.querySelector('button').onclick=()=>start(initial)
      }
    }catch{
      if(current!==session)return
      game.replaceChildren()
      report('Could not open your career. Your account save has not been changed.',()=>location.reload(),'Try again')
    }
  })
}
