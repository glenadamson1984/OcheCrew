import {lifetime} from './chat-model.mjs'

// Only the random message reference travels in the URL fragment.
export function welcomeReference(hash){
  return /^#welcome-([A-Za-z0-9_]{20})$/.exec(hash)?.[1]??null
}

export function welcomeRoom(entry,now){
  const sent=entry?.sent?.toMillis?.()
  if(entry?.kind!=='welcome'||!entry.room||entry.sender!==entry.room||
    !Number.isFinite(sent)||sent+lifetime<=now)return null
  return entry.room
}
