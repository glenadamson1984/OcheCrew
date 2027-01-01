import {lifetime,messageBody,messageDeadline,reportLink,timeline,earlierUnread,readingWindow} from './chat-model.mjs'
const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
function add(parent,tag,text=''){
  const el=document.createElement(tag)
  el.textContent=text
  parent.append(el)
  return el
}
// Reuse the existing conversation counters without fetching any message bodies.
export function unreadShortcut(main,button,reveal){
  if(!button)return
  let last=null
  const panels=()=>Array.from(main.querySelectorAll('.private-chat[data-unread]'))
    .filter(panel=>Number(panel.dataset.unread)>0)
  function refresh(){
    const pending=panels()
    if(!pending.includes(last))last=null
    const count=pending.reduce((n,panel)=>n+Number(panel.dataset.unread),0)
    button.hidden=!count
    const label=count===1?'1 new message · Open chat':count+' new messages · Open next chat'
    if(button.textContent!==label)button.textContent=label
  }
  button.onclick=()=>{
    const pending=panels()
    if(!pending.length)return refresh()
    last=pending[(pending.indexOf(last)+1)%pending.length]
    reveal?.(last)
    last.open=true
    last.querySelector('summary').focus({preventScroll:true})
    last.scrollIntoView({block:'start'})
  }
  main.addEventListener('chat-count',refresh)
  const observer=new MutationObserver(refresh)
  for(const section of main.querySelectorAll('#weekly,#active'))observer.observe(section,{childList:true})
  refresh()
}

export function conversation(store,{title,uid,other,key,closes}){
  const panel=document.createElement('details')
  panel.className='private-chat'
  const label=add(panel,'summary',title)
  function unreadCount(n){
    label.textContent=title+(n?' · '+n+' new':'')
    if(panel.dataset.unread===String(n))return
    panel.dataset.unread=String(n)
    panel.dispatchEvent(new Event('chat-count',{bubbles:true}))
  }
  add(panel,'p','Private · Messages expire after 14 days. Agree times using the booking buttons. Chat alone does not change a fixture.')
  if(closes)add(panel,'small','Weekly chat closes '+clock.format(closes)+' (Irish time).')
  const list=add(panel,'div')
  list.className='chat-log'
  list.setAttribute('role','log')
  const latest=add(panel,'button','Jump to latest message')
  latest.type='button'
  latest.hidden=true
  const atBottom=()=>list.scrollHeight-list.clientHeight-list.scrollTop<=4
  latest.onclick=()=>{
    list.scrollTop=list.scrollHeight
    list.focus({preventScroll:true})
    draw()
  }
  list.tabIndex=0
  list.onscroll=()=>{
    if(stopped||!panel.open||document.hidden)return
    const caughtUp=atBottom()
    if(caughtUp&&!latest.hidden&&Number(panel.dataset.unread)>0)draw()
    latest.hidden=caughtUp
  }
  const retry=add(panel,'button','Retry unavailable messages')
  retry.type='button'
  retry.hidden=true
  retry.onclick=()=>{
    if(!visibleLog)list.scrollIntoView({block:'center'})
    else draw()
  }
  const older=add(panel,'button','Show earlier messages')
  older.type='button'
  older.hidden=true
  const field=add(panel,'label','')
  const destination=add(field,'strong',title)
  destination.dataset.recipient=''
  const input=add(field,'textarea')
  input.maxLength=500
  input.rows=2
  input.placeholder='Would Monday at 9pm suit?'
  const send=add(panel,'button','Send message')
  send.type='button'
  const status=add(panel,'p')
  status.setAttribute('role','status')
  const connection=add(panel,'p')
  connection.setAttribute('role','status')
  function updateConnection(){
    if(stopped)return
    const offline=!navigator.onLine
    send.disabled=offline||input.disabled
    connection.hidden=!offline
    connection.textContent=!offline?'':input.disabled?
      'Offline. Waiting for delivery confirmation. Keep this page open and avoid sending twice.':
      'Offline. You can type here and press Send when connected. Drafts are lost if you leave this page.'
  }
  const help=add(panel,'small','Report opens an email draft. Include the relevant text if you want it reviewed. Avoid sharing personal contact details.')
  let rows=[],seen=0,timer,revision=0,count=20,stopped=false,unsubscribe,showEarlier=false
  window.addEventListener('offline',updateConnection)
  window.addEventListener('online',updateConnection)
  updateConnection()
  const cache=new Map(),purging=new Set()
  // A chat can stay open inside a collapsed admin section or a hidden player card.
  let visibleLog=typeof IntersectionObserver==='undefined'
  const observer=visibleLog?null:new IntersectionObserver(entries=>{
    const visible=entries.at(-1).isIntersecting
    if(visible===visibleLog)return
    visibleLog=visible
    draw()
  })
  observer?.observe(list)
  try{seen=Number(sessionStorage.getItem(key))||0}catch{}
  function stop(reason){
    stopped=true
    window.removeEventListener('offline',updateConnection)
    window.removeEventListener('online',updateConnection)
    connection.hidden=true
    clearTimeout(timer)
    revision++
    unsubscribe?.()
    observer?.disconnect()
    cache.clear()
    rows=[]
    input.value=''
    list.replaceChildren()
    input.disabled=send.disabled=true
    latest.hidden=retry.hidden=older.hidden=help.hidden=true
    unreadCount(0)
    label.textContent=title+' · Closed'
    status.textContent=reason
  }
  async function draw(){
    if(stopped)return
    const rev=++revision,now=Date.now()
    clearTimeout(timer)
    if(closes&&now>=closes)return stop('This fixture week has ended.')
    const {active,expired,unread,next}=timeline(rows,uid,seen,now)
    if(panel.open&&visibleLog&&!document.hidden&&!atBottom())
      count=readingWindow(active,count,list.firstElementChild?.dataset.id)
    let wake=Math.min(next??Infinity,closes??Infinity)
    if(panel.open&&visibleLog&&!document.hidden){
      for(const row of active.slice(-count)){
        const warning=messageDeadline(row.sent,closes).at-86400000
        if(warning>now)wake=Math.min(wake,warning)
      }
    }
    if(Number.isFinite(wake))timer=setTimeout(draw,Math.min(2147483647,wake-now+10))
    for(const id of expired){
      cache.delete(id)
      if(purging.has(id))continue
      purging.add(id)
      store.purge(id).catch(()=>purging.delete(id))
    }
    unreadCount(unread)
    if(!panel.open){latest.hidden=retry.hidden=true;list.replaceChildren();cache.clear();return}
    older.hidden=active.length<=count
    const earlier=earlierUnread(active,count,uid,seen)
    older.textContent=earlier?'Show earlier messages · '+earlier+' unread':'Show earlier messages'
    const visible=active.slice(-count)
    // A server cleanup may remove an index entry before the local expiry timer.
    const displayed=new Set(visible.map(row=>row.id))
    for(const id of cache.keys())if(!displayed.has(id))cache.delete(id)
    for(const el of [...list.children])if(!displayed.has(el.dataset.id))el.remove()
    if(!visibleLog||document.hidden)return
    if(!visible.length){latest.hidden=retry.hidden=true;add(list,'p','No messages yet.');return}
    retry.disabled=true
    const results=await Promise.allSettled(visible.map(row=>cache.get(row.id)??store.read(row.id)))
    if(rev!==revision||stopped)return
    // A suspended tab can finish its reads before the deadline timer runs.
    // Recheck both expiry and weekly closure before displaying or marking anything read.
    if(Date.now()>=wake)return draw()
    if(!panel.open||document.hidden||!visibleLog)return
    const fragment=document.createDocumentFragment()
    let complete=true
    visible.forEach((row,i)=>{
      if(Date.now()>=row.sent+lifetime)return
      const item=add(fragment,'div')
      item.dataset.id=row.id
      const mine=row.sender===uid
      if(mine)item.className='mine'
      add(item,'small',(mine?'You':other)+' · '+clock.format(row.sent))
      const deadline=messageDeadline(row.sent,closes)
      if(deadline.at-Date.now()<=86400000)
        add(item,'small',deadline.label+' '+clock.format(deadline.at)+' (Irish time)')
      if(results[i].status==='fulfilled'){
        cache.set(row.id,results[i].value)
        add(item,'p',results[i].value)
      }else{complete=false;add(item,'p','Message unavailable. Check your connection and retry below.')}
      if(!mine)add(item,'a','Report').href=reportLink(row.id)
    })
    // Keep the same message in view while reading back through a busy chat.
    const top=list.getBoundingClientRect().top
    const anchor=atBottom()?null:[...list.children].find(el=>el.getBoundingClientRect().bottom>top)
    const offset=anchor?.getBoundingClientRect().top
    list.replaceChildren(fragment)
    retry.disabled=false
    retry.hidden=complete
    if(showEarlier){
      list.scrollTop=0
      showEarlier=false
    }else if(anchor){
      const current=[...list.children].find(el=>el.dataset.id===anchor.dataset.id)
      if(current)list.scrollTop+=current.getBoundingClientRect().top-offset
    }else list.scrollTop=list.scrollHeight
    latest.hidden=atBottom()
    if(complete&&!earlier&&latest.hidden&&list.getClientRects().length){
      seen=visible.at(-1).sent
      try{sessionStorage.setItem(key,String(seen))}catch{}
      unreadCount(0)
    }
  }
  older.onclick=()=>{count+=20;showEarlier=true;draw()}
  panel.ontoggle=()=>{count=20;showEarlier=false;draw()}
  send.onclick=async()=>{
    if(stopped||input.disabled)return
    if(!navigator.onLine)return updateConnection()
    if(closes&&Date.now()>=closes)return stop('This fixture week has ended.')
    try{messageBody(input.value)}catch(e){status.textContent=e.message;return}
    send.disabled=input.disabled=true
    status.textContent='Sending…'
    try{
      const notice=await store.send(input.value)
      if(!stopped){input.value='';status.textContent=notice||'Sent.'}
    }catch{
      if(!stopped)status.textContent='Could not send. Check your connection and whether this conversation is still open.'
    }finally{
      if(!stopped){
        input.disabled=false
        updateConnection()
      }
    }
  }
  unsubscribe=store.watch(data=>{rows=data;draw()},()=>stop('Conversation closed or unavailable. Refresh to check your access.'))
  return {panel,stop,draw}
}
