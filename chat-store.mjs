import {notifyPlayer as notifyWelcomeChat} from './admin-notice.mjs'
import {collection,doc,getDocFromServer,getDocsFromServer,limit,onSnapshot,query,serverTimestamp,Timestamp,where,writeBatch} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js'
import {lifetime,messageBody} from './chat-model.mjs'

export async function purge(db,id){
  const batch=writeBatch(db)
  for(const name of ['chatIndex','chatText','chatExpiry'])batch.delete(doc(db,name,id))
  await batch.commit()
}
// Only random references and server timestamps. No message or conversation details.
export async function cleanExpired(db){
  const past=Timestamp.fromMillis(Date.now()-lifetime-60000)
  for(let page=0;page<10;page++){
    const rows=await getDocsFromServer(query(collection(db,'chatExpiry'),where('sent','<=',past),limit(50)))
    for(let i=0;i<rows.size;i+=5)await Promise.all(rows.docs.slice(i,i+5).map(d=>purge(db,d.id)))
    if(rows.size<50)return
  }
}
export function thread(db,auth,kind,room){
  const uid=auth.currentUser.uid
  const index=collection(db,'chatIndex')
  const history=query(index,where('kind','==',kind),where('room','==',room))
  function entries(snap){
    if(auth.currentUser?.uid!==uid||snap.metadata.fromCache||snap.metadata.hasPendingWrites)throw Error()
    return snap.docs.map(d=>({id:d.id,sender:d.data().sender,sent:d.data().sent.toMillis()}))
  }
  return {
    watch(update,fail,waiting){
      if(auth.currentUser?.uid!==uid){fail();return ()=>{}}
      return onSnapshot(history,{includeMetadataChanges:true},snap=>{
        if(auth.currentUser?.uid!==uid)return fail()
        if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return waiting()
        update(entries(snap))
      },fail)
    },
    async refresh(){
      return entries(await getDocsFromServer(history))
    },
    async read(id){
      const row=await getDocFromServer(doc(db,'chatText',id))
      if(auth.currentUser?.uid!==uid||!row.exists())throw Error()
      return row.data().body
    },
    async send(value,committed){
      if(auth.currentUser?.uid!==uid)throw Error()
      const ref=doc(index),batch=writeBatch(db)
      batch.set(ref,{kind,room,sender:uid,sent:serverTimestamp()})
      batch.set(doc(db,'chatText',ref.id),{body:messageBody(value)})
      batch.set(doc(db,'chatExpiry',ref.id),{sent:serverTimestamp()})
      await batch.commit()
      if(auth.currentUser?.uid===uid)committed?.(ref.id)
      if(kind==='welcome'&&auth.currentUser?.uid===uid)
        return notifyWelcomeChat(auth.currentUser,ref.id)
    },
    purge:id=>purge(db,id)
  }
}
