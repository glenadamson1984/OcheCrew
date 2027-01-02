import {readMarker} from './chat-seen.mjs'
import {alertFailure,draftLength,readMessage,senderLabel,lifetime,messageBody,messageDeadline,reportLink,timeline,earlierUnread,readingWindow,historyPage} from './chat-model.mjs'
const clock=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
function add(parent,tag,text=''){
  const el=document.createElement(tag)
  el.textContent=text
  parent.append(el)
  return el
}
// Only a mounted conversation with a working refresh action can retry.
// A terminal access failure must never offer a history read.
const historyRetries=new WeakMap()
// Reuse the existing conversation counters without fetching any message bodies.
export function unreadShortcut(main,button,reveal,feed){
  if(!button)return
  const tray=add(document.createDocumentFragment(),'section')
  tray.className='chat-inbox'
  tray.id=button.id+'List'
  tray.hidden=true
  const anchor=button.closest('header')||button
  anchor.after(tray)
  if(!feed)button.hidden=false
  button.classList.add('chat-bell')
  button.setAttribute('aria-controls',tray.id)
  button.setAttribute('aria-expanded','false')
  button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 3 4 0M12 2v1"/></svg>'
  const badge=add(button,'span')
  const scope=button.dataset.scope
  tray.setAttribute('aria-label',scope)
  tray.tabIndex=-1
  // Use the conversation element itself, never the player's display name.
  const targets=new WeakMap()
  function focusItem(item){
    item.focus({preventScroll:true})
    item.scrollIntoView({block:'nearest'})
  }
  function expand(open){
    tray.hidden=!open
    button.setAttribute('aria-expanded',String(open))
  }
  function openPanel(panel){
    expand(false)
    reveal?.(panel)
    if(panel.closest('[hidden]'))return button.focus()
    for(let el=panel;el;el=el.parentElement)if(el.tagName==='DETAILS')el.open=true
    panel.dispatchEvent(new Event('open-unread'))
    panel.querySelector('summary').focus({preventScroll:true})
    panel.scrollIntoView({block:'start'})
  }
  function refresh(){
    const all=Array.from(main.querySelectorAll('.private-chat'))
    const drafts=all.filter(panel=>panel.dataset.draft==='true')
    const pending=all.filter(p=>Number(p.dataset.unread)>0)
      .sort((a,b)=>Number(b.dataset.recent)-Number(a.dataset.recent))
    const {actions=[],messages=[]}=feed||{}
    const count=actions.length+messages.reduce((n,m)=>n+m.unread,0)+pending.reduce((n,p)=>n+Number(p.dataset.unread),0)
    const checking=feed?.checking||feed?.adminWaiting||all.some(p=>p.dataset.history==='waiting')
    const unavailable=feed?.failed||feed?.adminFailed||all.some(p=>p.dataset.history==='failed'&&!historyRetries.has(p))
    const failed=unavailable||feed?.retryable||all.some(p=>p.dataset.history==='failed')
    const text=scope+' · '+(count?count+' unread':checking?'Checking…':failed?'Check chats':'0 unread')
    const label=feed?scope+' · '+count+' pending'+(failed?' · Some unavailable':checking?' · Checking…':''):text
    const draftLabel=drafts.length?' · '+drafts.length+(drafts.length===1?' draft':' drafts'):''
    const value=feed?(count?String(count):failed?'!':checking?'…':''):text+draftLabel
    if(feed)button.setAttribute('aria-label',label+draftLabel)
    if(badge.textContent!==value)badge.textContent=value
    if(tray.hidden)return
    const active=document.activeElement
    const focused=targets.get(active)
    const scroll=tray.scrollTop
    tray.replaceChildren()
    if(feed){
      if(actions.length)add(tray,'h3','Needs your attention')
      for(const alert of [...actions,...messages]){
        if(alert===messages[0])add(tray,'h3','Unread messages')
        const link=add(tray,'a')
        link.href=alert.href
        targets.set(link,alert.href)
        add(link,'span',alert.title)
        add(link,'small',alert.detail)
      }
    }
    if(!count&&!checking&&!failed&&!drafts.length)add(tray,'p',feed?'You’re all caught up.':'No unread messages here.')
    if(checking)add(tray,'p',feed?'Checking notifications…':'Checking for messages…')
    if(feed?.retry){
      add(tray,'p','Some match notifications could not load.')
      const retry=add(tray,'button','Retry match notifications')
      retry.type='button'
      targets.set(retry,'retry-notifications')
      retry.onclick=feed.retry
    }
    if(unavailable)add(tray,'p','Some notifications are unavailable. Save any drafts before reloading to check access.')
    const retryable=all.filter(p=>p.dataset.history==='failed'&&historyRetries.has(p))
    const otherFailures=retryable.filter(p=>!pending.includes(p))
    if(pending.length)add(tray,'h3',feed?'Admin messages':'Unread conversations')
    for(const panel of [...pending,...otherFailures]){
      if(panel===otherFailures[0])add(tray,'h3','Check message history')
      const item=add(tray,'button')
      item.type='button'
      targets.set(item,panel)
      add(item,'span',panel.querySelector('[data-recipient]').textContent)
      if(Number(panel.dataset.unread)>0)
        add(item,'small',panel.dataset.unread+' unread · '+clock.format(Number(panel.dataset.recent))+' Ireland')
      if(panel.dataset.breakdown)add(item,'small',panel.dataset.breakdown)
      if(retryable.includes(panel))add(item,'small','Open chat and retry history')
      item.onclick=()=>{
        openPanel(panel)
        if(panel.open&&!panel.closest('[hidden]')&&panel.dataset.history==='failed')
          historyRetries.get(panel)?.()
      }
    }
    if(drafts.length)add(tray,'h3','Unsent drafts on this page')
    for(const panel of drafts){
      const input=panel.querySelector('textarea')
      const item=add(tray,'button')
      item.type='button'
      targets.set(item,input)
      add(item,'span',panel.querySelector('[data-recipient]').textContent)
      add(item,'small','Continue writing')
      item.onclick=()=>{
        openPanel(panel)
        if(panel.open&&!panel.closest('[hidden]')&&!input.disabled)focusItem(input)
      }
    }
    tray.scrollTop=scroll
    if(focused){
      const same=Array.from(tray.children).find(item=>targets.get(item)===focused)
      // Never put a different invitation under the user's next Enter press.
      focusItem(same||tray)
    }
  }
  if(feed)feed.refresh=refresh
  button.onclick=event=>{
    expand(tray.hidden)
    if(tray.hidden)return
    refresh()
    tray.scrollTop=0
    if(event.detail===0)focusItem(tray.querySelector('a,button')||tray)
  }
  button.onkeydown=e=>{if(e.key==='Escape')expand(false)}
  tray.onkeydown=e=>{if(e.key==='Escape'){expand(false);button.focus()}}
  main.addEventListener('chat-count',refresh)
  main.addEventListener('chat-draft',refresh)
  const observer=new MutationObserver(changes=>{
    if(changes.some(c=>[...c.addedNodes,...c.removedNodes].some(n=>
      n.matches?.('.private-chat')||n.querySelector?.('.private-chat'))))refresh()
  })
  observer.observe(main,{childList:true,subtree:true})
  refresh()
  return openPanel
}

let composerId=0
export function conversation(store,{title,uid,other,key,closes,welcomePlayer}){
  const panel=document.createElement('details')
  panel.className='private-chat'
  const label=add(panel,'summary',title)
  panel.dataset.history='waiting'
  function historyState(state,force=false){
    if(!force&&panel.dataset.history===state)return
    panel.dataset.history=state
    panel.dispatchEvent(new Event('chat-count',{bubbles:true}))
  }
  function unreadCount(n,recent=0,adminCount=0){
    const breakdown=adminCount?(n-adminCount)+' from player · '+adminCount+' from other admins':''
    updateLabel(n)
    if(panel.dataset.unread===String(n)&&panel.dataset.recent===String(recent)&&panel.dataset.breakdown===breakdown)return
    panel.dataset.breakdown=breakdown
    panel.dataset.recent=String(recent)
    panel.dataset.unread=String(n)
    panel.dispatchEvent(new Event('chat-count',{bubbles:true}))
  }
  add(panel,'p','Private · Messages expire after 14 days. Agree times using the booking buttons. Chat alone does not change a fixture.')
  if(closes)add(panel,'small','Weekly chat closes '+clock.format(closes)+' (Irish time).')
  const summary=add(panel,'p')
  summary.setAttribute('role','status')
  const refresh=add(panel,'button','Refresh messages')
  refresh.type='button'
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
  list.before(older)
  older.type='button'
  older.hidden=true
  const field=add(panel,'label','')
  const destination=add(field,'strong',title)
  destination.dataset.recipient=''
  const input=add(field,'textarea')
  function updateLabel(n){
    label.textContent=title+(n?' · '+n+' new':'')+(panel.dataset.draft?' · Draft':'')
  }
  // A native maxlength would silently discard the end of pasted booking details.
  const counter=add(panel,'small',draftLength('').label)
  counter.id='chat-length-'+(++composerId)
  input.setAttribute('aria-describedby',counter.id)
  function syncDraft(){
    const {tooLong,label}=draftLength(input.value)
    counter.textContent=label
    if(tooLong)input.setAttribute('aria-invalid','true')
    else input.removeAttribute('aria-invalid')
    updateConnection()
    const draft=!stopped&&!input.disabled&&!!input.value.trim()
    if(draft===!!panel.dataset.draft)return
    if(draft)panel.dataset.draft='true'
    else delete panel.dataset.draft
    if(!stopped)updateLabel(Number(panel.dataset.unread))
    panel.dispatchEvent(new Event('chat-draft',{bubbles:true}))
  }
  input.addEventListener('input',syncDraft)
  input.addEventListener('draft-prepared',syncDraft)
  input.rows=2
  input.placeholder='Would Monday at 9pm suit?'
  const send=add(panel,'button','Send message')
  send.type='button'
  const status=add(panel,'p')
  status.setAttribute('role','status')
  const connection=add(panel,'p')
  connection.setAttribute('role','status')
  let interrupted=false,generation=0
  function updateConnection(){
    if(stopped)return
    const offline=!navigator.onLine
    send.disabled=offline||input.disabled||interrupted||input.hasAttribute('aria-invalid')
    connection.hidden=!offline
    connection.textContent=!offline?'':input.disabled?
      'Offline. Waiting for delivery confirmation. Keep this page open and avoid sending twice.':
      'Offline. You can type here and press Send when connected. Drafts are lost if you leave this page.'
  }
  const help=add(panel,'small','Report opens an email draft. Include the relevant text if you want it reviewed. Avoid sharing personal contact details.')
  let rows=[],timer,revision=0,count=20,stopped=false,unsubscribe,showEarlier=false
  let retryOnReconnect=false,reconnections=0,historyConnection=0,missingMessage
  function viewingChat(){
    return !stopped&&navigator.onLine&&panel.open&&!document.hidden&&visibleLog
  }
  function reconnect(){
    updateConnection()
    reconnections++
    if(!viewingChat())return
    if(panel.dataset.history==='failed')return draw()
    // An offline read can reject just after the browser reports it is online.
    if(retry.disabled)retryOnReconnect=true
    else if(!retry.hidden)draw()
  }
  window.addEventListener('offline',updateConnection)
  window.addEventListener('online',reconnect)
  updateConnection()
  let seekUnread=true,pendingFirstId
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
  let readObserver
  function stopReadObserver(){
    readObserver?.disconnect()
    readObserver=null
  }
  const marker=readMarker(key,draw)
  function stop(reason){
    stopped=true
    historyRetries.delete(panel)
    marker.close()
    window.removeEventListener('offline',updateConnection)
    window.removeEventListener('online',reconnect)
    connection.hidden=true
    clearTimeout(timer)
    revision++
    unsubscribe?.()
    observer?.disconnect()
    stopReadObserver()
    cache.clear()
    rows=[]
    pendingFirstId=undefined
    summary.textContent=''
    refresh.hidden=true
    historyState(reason.startsWith('Conversation')?'failed':'closed',true)
    input.value=''
    syncDraft()
    list.replaceChildren()
    input.disabled=send.disabled=true
    latest.hidden=retry.hidden=older.hidden=help.hidden=true
    unreadCount(0)
    label.textContent=title+' · Closed'
    status.textContent=reason
  }
  async function draw(){
    const seen=marker.value
    if(stopped)return
    stopReadObserver()
    const rev=++revision,now=Date.now()
    clearTimeout(timer)
    if(closes&&now>=closes)return stop('This fixture week has ended.')
    // A reconnect can precede a slow failure or happen while the tab is
    // hidden. Retry once when visible unless a live snapshot already won.
    if(panel.dataset.history==='failed'&&historyConnection!==reconnections&&viewingChat())
      return reload()
    const {active,expired,unread,next}=timeline(rows,uid,seen,now)
    // While older messages load, the DOM still starts at the previous page.
    // Preserve the requested row if a live reply shifts the end of the window.
    if(pendingFirstId)count=readingWindow(active,count,pendingFirstId)
    else if(panel.open&&visibleLog&&!document.hidden&&!atBottom())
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
    const adminCount=unread&&welcomePlayer&&welcomePlayer!==uid
      ?active.filter(row=>row.sent>seen&&row.sender!==uid&&row.sender!==welcomePlayer).length:0
    unreadCount(unread,unread?active.findLast(row=>row.sender!==uid).sent:0,adminCount)
    const mine=active.findLast(row=>row.sender===uid)
    const waiting=panel.dataset.history==='waiting'
    summary.textContent=interrupted?
      (waiting?'Reconnecting chat…':'Chat interrupted. Reconnect to send. Your draft stays on this page.'):
      (waiting?'Checking message history… ':panel.dataset.history==='failed'?'Could not check history. Refresh to retry. ':'')+
      (mine?'Last sent by you · '+clock.format(mine.sent)+' Ireland':'')
    if(!panel.open){retryOnReconnect=false;seekUnread=true;latest.hidden=retry.hidden=true;list.replaceChildren();cache.clear();return}
    older.hidden=active.length<=count
    const earlier=earlierUnread(active,count,uid,seen)
    const page=historyPage(active,count,uid,seen)
    older.onclick=()=>{
      count=page.count
      pendingFirstId=active.at(-count)?.id
      seekUnread=page.firstUnread
      showEarlier=!seekUnread
      list.focus({preventScroll:true})
      list.scrollIntoView({block:'nearest'})
      draw()
    }
    older.textContent=page.firstUnread?'Go to first unread message':earlier?'Show earlier messages · '+earlier+' unread':'Show earlier messages'
    const visible=active.slice(-count)
    // A server cleanup may remove an index entry before the local expiry timer.
    const displayed=new Set(visible.map(row=>row.id))
    for(const id of cache.keys())if(!displayed.has(id))cache.delete(id)
    for(const el of [...list.children])if(!displayed.has(el.dataset.id))el.remove()
    if(!visible.length){
      pendingFirstId=undefined
      seekUnread=true
      latest.hidden=retry.hidden=true
      list.replaceChildren()
      if(panel.dataset.history==='ready')add(list,'p','No messages in this chat in the last 14 days.')
      return
    }
    if(!visibleLog||document.hidden)return
    retry.disabled=true
    const results=await Promise.allSettled(visible.map(row=>readMessage(cache,store,row.id)))
    if(rev!==revision||stopped)return
    // A suspended tab can finish its reads before the deadline timer runs.
    // Recheck both expiry and weekly closure before displaying or marking anything read.
    if(Date.now()>=wake)return draw()
    if(!panel.open||document.hidden||!visibleLog)return
    if(retryOnReconnect){
      retryOnReconnect=false
      if(navigator.onLine&&results.some(result=>result.status==='rejected'))return draw()
    }
    const firstUnread=visible.find(row=>row.sender!==uid&&row.sent>seen)
    const fragment=document.createDocumentFragment()
    let complete=true
    visible.forEach((row,i)=>{
      if(Date.now()>=row.sent+lifetime)return
      const item=add(fragment,'div')
      item.dataset.id=row.id
      const mine=row.sender===uid
      if(mine)item.className='mine'
      if(row===firstUnread)add(item,'strong',earlier?'Unread · More above':'First unread').className='unread-start'
      add(item,'small',senderLabel(row.sender,uid,other,welcomePlayer)+' · '+clock.format(row.sent))
      const deadline=messageDeadline(row.sent,closes)
      if(deadline.at-Date.now()<=86400000)
        add(item,'small',deadline.label+' '+clock.format(deadline.at)+' (Irish time)')
      if(results[i].status==='fulfilled'){
        add(item,'p',results[i].value)
      }else{complete=false;add(item,'p','Message unavailable. Check your connection and retry below.')}
      if(!mine)add(item,'a','Report').href=reportLink(row.id)
    })
    if(Date.now()>=wake)return draw()
    // The log can intersect the screen while its newest text is still below it.
    const end=complete&&!earlier&&unread&&observer
      ?add(fragment.lastElementChild.querySelector('p'),'span'):null
    if(end)end.style.cssText='display:inline-block;width:1px;height:1px;vertical-align:middle'
    // Keep the same message in view while reading back through a busy chat.
    const top=list.getBoundingClientRect().top
    const anchor=atBottom()?null:[...list.children].find(el=>el.getBoundingClientRect().bottom>top)
    const offset=anchor?.getBoundingClientRect().top
    list.replaceChildren(fragment)
    pendingFirstId=undefined
    retry.disabled=false
    retry.hidden=complete
    const start=seekUnread&&list.querySelector('.unread-start')
    seekUnread=false
    if(start){
      list.scrollTop+=start.parentElement.getBoundingClientRect().top-top
    }else if(showEarlier){
      list.scrollTop=0
      showEarlier=false
    }else if(anchor){
      const current=[...list.children].find(el=>el.dataset.id===anchor.dataset.id)
      if(current)list.scrollTop+=current.getBoundingClientRect().top-offset
    }else list.scrollTop=list.scrollHeight
    latest.hidden=atBottom()
    if(!complete||earlier||!latest.hidden||!list.getClientRects().length)return
    function markRead(){
      if(rev!==revision||stopped||document.hidden||!panel.open||!atBottom())return
      if(Date.now()>=wake)return draw()
      stopReadObserver()
      marker.mark(visible.at(-1).sent)
      unreadCount(0)
      list.querySelector('.unread-start')?.remove()
    }
    if(!end)return markRead()
    readObserver=new IntersectionObserver(entries=>{
      if(entries.at(-1).intersectionRatio===1)markRead()
    },{threshold:1})
    readObserver.observe(end)
  }
  panel.addEventListener('open-unread',()=>{
    seekUnread=true
    showEarlier=false
    draw()
  })
  panel.ontoggle=()=>{pendingFirstId=undefined;count=20;showEarlier=false;draw()}
  send.onclick=async()=>{
    if(stopped||input.disabled||interrupted)return
    if(!navigator.onLine)return updateConnection()
    if(closes&&Date.now()>=closes)return stop('This fixture week has ended.')
    try{messageBody(input.value)}catch(e){status.textContent=e.message;return}
    if(!input.dispatchEvent(new Event('chat-before-send',{bubbles:true,cancelable:true})))return
    send.disabled=input.disabled=true
    syncDraft()
    status.textContent='Sending…'
    try{
      const notice=await store.send(input.value,id=>{
        if(!stopped&&!rows.some(row=>row.id===id))void reload(id)
      })
      if(!stopped){input.value='';status.textContent=notice||'Sent.'}
    }catch{
      if(!stopped)status.textContent='Could not send. Check your connection and whether this conversation is still open.'
    }finally{
      if(!stopped){
        input.disabled=false
        syncDraft()
      }
    }
  }
  let version=0,activeReload
  function receive(data){
    if(stopped)return
    version++
    rows=data
    missingMessage=undefined
    historyState('ready')
    draw()
  }
  async function reload(expected=missingMessage){
    if(stopped)return
    if(interrupted){
      if(expected)missingMessage=expected
      if(panel.dataset.history==='failed')connect()
      return
    }
    if(!store.refresh)return
    const ticket=++version
    historyConnection=reconnections
    activeReload=ticket
    refresh.disabled=true
    historyState('waiting')
    draw()
    try{
      const data=await store.refresh()
      if(stopped||ticket!==version)return
      if(expected&&!data.some(row=>row.id===expected))throw Error()
      cache.clear()
      receive(data)
    }catch{
      if(stopped||ticket!==version)return
      missingMessage=expected
      historyState('failed')
      draw()
    }finally{
      if(activeReload===ticket)refresh.disabled=false
    }
  }
  refresh.onclick=()=>reload()
  if(store.refresh)historyRetries.set(panel,refresh.onclick)
  function connect(){
    const attempt=++generation
    const current=()=>!stopped&&attempt===generation
    if(interrupted){
      historyConnection=reconnections
      refresh.disabled=true
      historyState('waiting')
      draw()
      if(stopped)return
    }
    const detach=store.watch(data=>{
      if(!current())return
      if(interrupted){
        interrupted=false
        refresh.disabled=false
        refresh.textContent='Refresh messages'
        updateConnection()
      }
      receive(data)
    },error=>{
      if(!current())return
      if(alertFailure(error)!=='retryable')return stop('Conversation closed or unavailable. Refresh to check your access.')
      // Firestore ends this listener on error. Invalidate late reads and
      // preserve only the local draft until a new server snapshot arrives.
      generation++
      activeReload=undefined
      version++
      interrupted=true
      historyConnection=reconnections
      rows=[]
      cache.clear()
      list.replaceChildren()
      refresh.disabled=false
      refresh.textContent='Reconnect chat'
      updateConnection()
      historyState('failed')
      draw()
      unsubscribe?.()
      unsubscribe=undefined
    },()=>{
      if(current()){version++;historyState('waiting');draw()}
    })
    if(current())unsubscribe=detach
    else detach()
  }
  connect()
  return {panel,stop,draw}
}
