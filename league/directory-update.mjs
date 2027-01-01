// Refresh membership inside the same transaction as the approval check.
// Never recreate a deleted member or restore an opt-out from a stale dashboard.
export async function updateListing(tx,refs){
  const approval=await tx.get(refs.approval)
  if(!approval.exists())return false
  const member=await tx.get(refs.member)
  if(!member.exists())return false
  const pool=await tx.get(refs.pool)
  if(member.data().listed!==true)tx.update(refs.member,{listed:true})
  if(pool.exists()&&pool.data().listed!==true)tx.update(refs.pool,{listed:true})
  return true
}

export function directoryUpdate(panel,missing,save,current){
  const status=document.createElement('p')
  status.setAttribute('role','status')
  const button=document.createElement('button')
  button.type='button'
  button.textContent='Update approved player lists'
  panel.append(status,button)
  status.textContent=missing.length+(missing.length===1?' approved player needs':' approved players need')+
    ' a directory update. This lists them in their county and any pool they joined. It does not approve new players.'
  let completed=0,skipped=0
  button.onclick=async()=>{
    if(button.disabled||!current())return
    button.disabled=true
    try{
      while(completed<missing.length){
        if(!current())return
        status.textContent='Checking player '+(completed+1)+' of '+missing.length+'…'
        const listed=await save(missing[completed].id)
        if(!current())return
        if(!listed)skipped++
        completed++
      }
      status.textContent=skipped?'Directory check complete. Skipped '+skipped+' because membership or approval changed. Refresh the dashboard.':'Approved player lists updated.'
      button.hidden=true
    }catch(error){
      if(!current())return
      const progress='Checked '+completed+' of '+missing.length+'. '
      if(error.code==='permission-denied'){
        status.textContent=progress+'Firebase denied the directory update. Check admin access and the published Firestore rules for members and pool before retrying.'
        const link=document.createElement('a')
        link.href='https://console.firebase.google.com/project/ochecrew/firestore/rules'
        link.textContent='Open OcheCrew Firestore rules ↗'
        link.target='_blank'
        link.rel='noopener'
        status.append(' ',link)
      }else if(error.code==='unauthenticated'){
        status.textContent=progress+'Sign back in with your admin account and refresh the dashboard.'
      }else if(['unavailable','deadline-exceeded'].includes(error.code)){
        status.textContent=progress+'Could not reach Firebase. Check your connection and retry.'
      }else{
        status.textContent=progress+'Directory update interrupted. Refresh the dashboard and try again.'
      }
      button.textContent='Retry remaining checks'
      button.disabled=false
    }
  }
}
