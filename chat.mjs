import {seenKey} from './chat-model.mjs'
import {thread} from './chat-store.mjs'
import {conversation} from './chat-view.mjs'
import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-auth.js'
const chats=new Map()
let watching=false
export function mountChat(host,db,auth,kind,room,title,other,closes,context=''){
  const uid=auth.currentUser?.uid
  if(!uid||!host)return
  if(!watching){
    watching=true
    onAuthStateChanged(auth,user=>{
      for(const [key,item] of chats){
        if(user?.uid===item.owner)continue
        item.stop('Sign in again to view messages.')
        item.panel.remove()
        chats.delete(key)
      }
    })
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)for(const item of chats.values())item.draw()})
    new MutationObserver(()=>{
      for(const [key,item] of chats)if(!item.panel.isConnected){
        item.stop('Closed')
        chats.delete(key)
      }
    }).observe(document.body,{childList:true,subtree:true})
  }
  const key=seenKey(uid,kind,room)
  if(!chats.has(key))chats.set(key,{owner:uid,...conversation(thread(db,auth,kind,room),{title,uid,other,key,closes,welcomePlayer:kind==='welcome'?room:null})})
  const {panel}=chats.get(key)
  const destination=panel.querySelector('[data-recipient]')
  if(destination)destination.textContent=context?title+' · '+context:title
  host.append(panel)
}
