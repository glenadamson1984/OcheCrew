const copy=document.getElementById('copy')
const url=document.querySelector('link[rel=canonical]').href
const status=document.getElementById('copied')
if(typeof navigator.share==='function'){
  const share=document.createElement('button')
  share.type='button'
  share.textContent='Share invite'
  share.onclick=async()=>{
    status.textContent=''
    share.disabled=true
    try{
      await navigator.share({
        title:document.title,
        text:'Fancy a game of 501 from home? Join me on OcheCrew for free online darts across Ireland. Ages 18+.',
        url
      })
    }catch(error){
      if(error.name!=='AbortError')status.textContent='Sharing unavailable. Use Copy county link instead.'
    }finally{share.disabled=false}
  }
  copy.before(share)
}
copy.hidden=false
copy.onclick=async()=>{
  try{
    await navigator.clipboard.writeText(url)
    status.textContent='County link copied.'
  }catch{status.textContent='Copy this link · '+url}
}
const finish=document.getElementById('finish')
const progress=document.getElementById('progress')
const key=id=>'ochecrew:checkout:v1:'+id
const id=document.querySelector('main').dataset.county
function render(){
  try{
    const done=localStorage.getItem(key(id))==='1'
    const count=Array.from({length:32},(_,i)=>localStorage.getItem(key(i))).filter(v=>v==='1').length
    finish.hidden=false
    finish.setAttribute('aria-pressed',String(done))
    finish.textContent=done?'Completed · Undo':'Mark as completed'
    progress.textContent=(count===32?'All 32 complete!':count+' of 32 complete')+' · Saved on this device only'
  }catch{unavailable()}
}
function unavailable(){
  finish.hidden=true
  progress.textContent='Progress can’t be saved in this browser. You can still try every finish.'
}
finish.onclick=()=>{
  try{
    if(localStorage.getItem(key(id))==='1')localStorage.removeItem(key(id))
    else localStorage.setItem(key(id),'1')
    render()
  }catch{unavailable()}
}
window.addEventListener('pageshow',render)
window.addEventListener('storage',render)
render()
