const rows=Array.from(document.querySelectorAll('#scorecard li'))
const controls=document.getElementById('practiceControls')
const status=document.getElementById('practiceProgress')
const next=document.getElementById('resume')
const key=row=>'ochecrew:checkout:v1:'+row.dataset.id
const session=new Set()
let persistent=true
function render(){
  if(persistent){
    try{
      const done=rows.filter(row=>localStorage.getItem(key(row))==='1')
      session.clear()
      done.forEach(row=>session.add(row))
    }catch{persistent=false}
  }
  for(const row of rows){
    const done=session.has(row)
    row.querySelector('input').checked=done
    row.classList.toggle('done',done)
  }
  const first=rows.find(row=>!session.has(row))
  next.hidden=!first
  if(first){
    next.href=first.querySelector('a').href
    next.textContent='Next · '+first.querySelector('a').textContent
  }
  controls.querySelector('progress').value=session.size
  status.textContent=(first?session.size+' of 32 complete':'All 32 complete!')+
    (persistent?' · Saved in this browser':' · Temporary only. Print before leaving.')
}
for(const row of rows){
  const box=row.querySelector('input')
  box.disabled=false
  box.onchange=()=>{
    if(box.checked)session.add(row)
    else session.delete(row)
    if(persistent){
      try{
        if(box.checked)localStorage.setItem(key(row),'1')
        else localStorage.removeItem(key(row))
      }catch{persistent=false}
    }
    render()
  }
}
controls.hidden=false
document.getElementById('printCard').onclick=()=>window.print()
window.addEventListener('pageshow',render)
window.addEventListener('storage',render)
render()
