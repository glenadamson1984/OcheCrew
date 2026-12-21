// One active peer connection per tab. Keep media outside scorecard re-renders.
import {callStep} from './series.mjs'
import {prepareCallMedia} from './rtc-media.mjs'
import {screenAwake} from './screen-awake.mjs'
let active
export function closeRoom(){
  active?.leave('Call ended.')
}
export function updateRoom(records,table,now,holder){
  if(!active)return
  if(active.linked){
    const step=callStep(active.current,records,table,now)
    if(!step)return closeRoom()
    if(step.waiting||active.carried||step.id!==active.current)active.carry(step,holder,now)
    return
  }
  const m=records.find(r=>r.id===active.id)?.data()
  if(m?.status!=='accepted'||m.confirmed.length===2||now<m.at.toMillis()||now>=m.at.toMillis()+14400000)closeRoom()
}
export function attachRoom(parent,id,first,channel,multi=false){
  if(active?.id===id){parent.append(active.box);return}
  const box=document.createElement('section')
  box.className='room'
  box.innerHTML=`<h4>Live boards · Beta</h4>
    <p>Joining shares your camera directly with your opponent. They may see your IP address. OcheCrew does not record calls. Your mic stays off until you choose Turn mic on. Keep people out of frame.</p>
    <div class="boards" hidden><figure><video playsinline autoplay muted></video><figcaption>Your board</figcaption></figure>
    <figure><video playsinline autoplay muted></video><figcaption>Opponent</figcaption></figure></div>
    <audio autoplay></audio>
    <p class="room-audio-status" role="status">Microphone off · Opponent sound will play when available.</p>
    <p class="room-call-status" role="status">Camera and microphone off</p>
    <p hidden><label><input type="checkbox"> Keep this call live between legs</label>
    <span>Both players must opt in. Camera and any active mic stay live for up to three minutes between legs.</span></p>
    <button type="button" class="primary">Join with camera</button>
    <button type="button" aria-pressed="false" hidden>Turn mic on</button>
    <button type="button" hidden>Switch camera (live)</button>
    <button type="button" hidden>Play opponent sound</button>
    <button type="button" hidden>Reconnect</button>
    <button type="button" hidden>Leave call</button>
    <p class="screen-awake" hidden><button type="button">Keep screen awake</button>
    <span role="status"></span></p>`
  parent.append(box)
  const [join,mic,swap,play,retry,end]=box.querySelectorAll('button')
  const [local,remote]=box.querySelectorAll('video')
  const speaker=box.querySelector('audio'),audioStatus=box.querySelector('.room-audio-status')
  const keep=box.querySelector('input'),option=keep.closest('p'),hint=option.querySelector('span')
  const initialHint=hint.textContent
  const status=box.querySelector('.room-call-status'),boards=box.querySelector('.boards')
  // Only resize the local layout. Keep both video elements and their streams mounted.
  const layout=document.createElement('button')
  layout.type='button'
  layout.hidden=true
  boards.before(layout)
  function showOwnBoard(large){
    boards.classList.toggle('own-large',large)
    layout.textContent=large?'Enlarge opponent’s board':'Enlarge my board'
  }
  showOwnBoard(false)
  layout.onclick=()=>showOwnBoard(!boards.classList.contains('own-large'))
  const say=text=>status.textContent=text
  join.onclick=async()=>{
    if(active)return say('Leave your other call before joining this one.')
    if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)return say('Camera calling is unavailable in this browser.')
    let pc,stream,audio,unwatch,timer,peer,session,refreshRequested,closed=false
    let control,peerOpted=false,pauseTimer,deadline,limitTimer
    const token=crypto.randomUUID()
    let stopAwake
    function leave(message,restarting=false){
      if(closed)return
      closed=true
      stopAwake?.()
      active=null
      clearTimeout(timer)
      clearTimeout(pauseTimer)
      clearTimeout(limitTimer)
      option.hidden=true
      keep.checked=false
      hint.textContent=initialHint
      if(call.carried)box.remove()
      control?.close()
      unwatch?.()
      pc?.close()
      stream?.getTracks().forEach(t=>t.stop())
      audio?.stop()
      local.srcObject=remote.srcObject=speaker.srcObject=null
      audioStatus.textContent='Microphone off · Call audio stopped.'
      boards.hidden=end.hidden=mic.hidden=swap.hidden=retry.hidden=play.hidden=true
      layout.hidden=true
      showOwnBoard(false)
      mic.textContent='Turn mic on'
      mic.setAttribute('aria-pressed','false')
      join.hidden=false
      say(message)
      if(!restarting)channel.clear(token).catch(()=>{})
    }
    const call=active={id,current:id,box,leave,carry(step,holder,now){
      if(deadline&&now>=deadline)return leave('Break ended. Rejoin when ready.')
      if(!call.carried){
        call.carried=true
        holder.append(box)
        box.querySelector('h4').textContent='Series call · Camera live'
      }
      call.current=step.id
      if(step.waiting){
        if(!deadline){
          deadline=now+180000
          pauseTimer=setTimeout(()=>leave('Break ended. Rejoin when ready.'),180000)
        }
        say('Still live between legs · Accept the next invitation to continue.')
      }else{
        clearTimeout(pauseTimer)
        deadline=null
        say('Connected · Live boards')
      }
    }}
    function consent(){
      if(closed||control?.readyState!=='open')return
      if(!keep.checked||!peerOpted){
        if(call.linked)return leave('Series call ended.')
        hint.textContent=keep.checked?'Waiting for your opponent to opt in.':initialHint
        return
      }
      if(call.linked)return
      // After both opt in, the established peer channel handles hang-up.
      // No reads of the completed fixture's signalling documents are needed.
      call.linked=true
      limitTimer=setTimeout(()=>leave('Series call time limit reached.'),14400000)
      retry.hidden=true
      unwatch?.()
      unwatch=null
      hint.textContent='Both opted in. Your camera and any active mic stay live. Untick to end the call.'
    }
    join.hidden=true
    end.hidden=false
    end.onclick=()=>leave('Call ended. Scoring stays open.')
    retry.onclick=()=>{leave('Reconnecting…',true);join.click()}
    function playSound(){
      if(closed||!speaker.srcObject?.getAudioTracks().length)return Promise.resolve()
      speaker.muted=false
      speaker.volume=1
      return speaker.play().then(()=>{
        if(closed)return
        play.hidden=true
        audioStatus.textContent='Opponent sound enabled. Check your device volume.'
      }).catch(()=>{
        if(closed)return
        play.hidden=false
        audioStatus.textContent='Tap Play opponent sound to enable incoming audio.'
      })
    }
    play.onclick=()=>{
      remote.play().then(()=>{if(!closed&&!speaker.srcObject?.getAudioTracks().length)play.hidden=true}).catch(()=>{})
      playSound()
    }
    speaker.onpause=()=>{if(!closed&&speaker.srcObject?.getAudioTracks().length)play.hidden=false}
    say('Waiting for camera permission…')
    function fail(){leave('Could not connect. Check camera permissions and your network, then rejoin. Scoring still works.')}
    try{
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:960}},audio:false})
      if(closed)return stream.getTracks().forEach(t=>t.stop())
      const disconnected=()=>leave('Camera disconnected. Rejoin to try again.')
      stream.getVideoTracks()[0].onended=disconnected
      local.srcObject=stream
      boards.hidden=mic.hidden=retry.hidden=false
      layout.hidden=false
      stopAwake=screenAwake(box.querySelector('.screen-awake'),navigator.wakeLock)
      say('Camera on · Waiting for your opponent to join…')
      // Only offer other cameras after permission. Never request audio during a switch.
      async function cameras(){
        return (await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId)
      }
      cameras().then(list=>{
        if(!closed&&list.length>1&&stream.getVideoTracks()[0].getSettings().deviceId){
          swap.disabled=false
          swap.hidden=false
        }
      }).catch(()=>{})
      swap.onclick=async()=>{
        swap.disabled=true
        const old=stream.getVideoTracks()[0],previous=old.getSettings().deviceId
        let candidate
        const capture=deviceId=>navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:deviceId},width:{ideal:960}},audio:false})
        try{
          const list=await cameras()
          if(closed)return
          const next=list[(list.findIndex(d=>d.deviceId===previous)+1)%list.length]
          if(!next||next.deviceId===previous)return say('No other camera available.')
          let restored=false
          try{candidate=await capture(next.deviceId)}
          catch(error){
            // Some phones allow only one active lens. Restore the original on failure.
            if(closed||!['NotReadableError','AbortError'].includes(error.name))throw error
            old.stop()
            try{candidate=await capture(next.deviceId)}
            catch{
              if(closed)return
              restored=true
              candidate=await capture(previous)
            }
          }
          if(closed)return
          const track=candidate.getVideoTracks()[0]
          const link=pc
          if(link)await link.videoSender.replaceTrack(track)
          if(closed)return
          if(link!==pc||track.readyState==='ended')return leave('Camera changed during reconnection. Please rejoin.')
          old.onended=null
          old.stop()
          track.onended=disconnected
          stream=candidate
          candidate=null
          local.srcObject=stream
          say(restored?'Original camera restored.':'Camera switched. Check your board is in frame.')
        }catch{
          if(closed)return
          if(old.readyState==='ended')leave('Could not restart camera. Please rejoin.')
          else say('Could not switch. Your original camera is still on.')
        }finally{
          candidate?.getTracks().forEach(track=>track.stop())
          if(!closed)swap.disabled=false
        }
      }
      mic.onclick=async()=>{
        if(audio){audio.enabled=!audio.enabled;mic.textContent=audio.enabled?'Mute mic':'Turn mic on';mic.setAttribute('aria-pressed',String(audio.enabled));audioStatus.textContent=audio.enabled?'Your microphone is on.':'Your microphone is muted.';playSound();return}
        mic.disabled=true
        try{
          const captured=await navigator.mediaDevices.getUserMedia({audio:true,video:false})
          const track=captured.getAudioTracks()[0]
          if(closed)return track.stop()
          audio=track
          audio.onended=()=>{audio=null;mic.textContent='Turn mic on';mic.setAttribute('aria-pressed','false');audioStatus.textContent='Microphone stopped. Turn it on again to resume.'}
          if(pc?.audioSender)await pc.audioSender.replaceTrack(audio)
          mic.textContent='Mute mic'
          mic.setAttribute('aria-pressed','true')
          audioStatus.textContent='Your microphone is on. Ask your opponent to enable sound.'
          playSound()
        }catch{audio?.stop();audio=null;say('Microphone unavailable. Video can continue.')}
        finally{mic.disabled=false}
      }
      async function negotiate(offer){
        pc?.close()
        const link=pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})
        if(multi&&link.createDataChannel){
          peerOpted=false
          option.hidden=true
          const wire=control=link.createDataChannel('series',{negotiated:true,id:0})
          wire.onopen=()=>{
            if(closed||link!==pc)return
            option.hidden=false
            keep.onchange=()=>{
              if(wire.readyState!=='open')return leave('Call interrupted. Please rejoin.')
              wire.send(keep.checked?'stay':'stop')
              consent()
            }
            if(keep.checked)wire.send('stay')
          }
          wire.onmessage=e=>{
            if(closed||link!==pc)return
            peerOpted=e.data==='stay'
            consent()
          }
          wire.onclose=()=>{
            if(closed||link!==pc)return
            option.hidden=true
            if(call.linked)leave('Opponent left. Rejoin when ready.')
          }
        }
        const incoming=new MediaStream(),incomingAudio=new MediaStream()
        remote.srcObject=incoming
        speaker.srcObject=incomingAudio
        link.ontrack=e=>{
          if(link!==pc||closed)return
          if(e.track.kind==='audio'){
            incomingAudio.addTrack(e.track)
            e.track.onunmute=()=>{if(!closed&&link===pc)playSound()}
            playSound()
          }else{
            incoming.addTrack(e.track)
            remote.play().catch(()=>{if(!closed&&link===pc)play.hidden=false})
          }
        }
        link.onconnectionstatechange=()=>{
          if(link!==pc||closed)return
          if(link.connectionState==='connected'){clearTimeout(timer);say('Connected · Live boards')}
          if(['failed','disconnected'].includes(link.connectionState)){
            if(call.linked)return leave('Connection interrupted. Rejoin when ready.')
            say('Connection interrupted. Try Reconnect or switch networks.')
          }
        }
        await prepareCallMedia(link,stream,offer)
        // Read the current mic after negotiation setup; permission may finish mid-offer.
        if(audio)await link.audioSender.replaceTrack(audio)
        await link.setLocalDescription(offer?await link.createAnswer():await link.createOffer())
        if(link.iceGatheringState!=='complete')await new Promise(resolve=>{
          const timeout=setTimeout(resolve,4500)
          link.onicegatheringstatechange=()=>{if(link.iceGatheringState==='complete'){clearTimeout(timeout);resolve()}}
        })
        if(closed||pc!==link)return
        await channel.send({token,session,sdp:link.localDescription.sdp})
      }
      timer=setTimeout(()=>leave('Connection timed out. Both players can rejoin.'),120000)
      let queue=Promise.resolve()
      unwatch=channel.watch(data=>{
        queue=queue.then(async()=>{
          if(closed||call.linked)return
          if(!data){if(peer)leave('Opponent left. Rejoin when ready.');return}
          if(data.stale){
            // A metadata refresh on a long call is not a hang-up. On a
            // new guest connection request a new offer without reusing SDP.
            if(!first&&!session&&refreshRequested!==data.session){
              refreshRequested=data.session
              say('Requesting a fresh connection from your opponent…')
              await channel.send({token,session:data.session,sdp:''})
            }
            return
          }
          if(first){
            if(data.session!==session||!pc||peer===data.token)return
            if(peer||data.sdp===''){peer=null;session=crypto.randomUUID();return negotiate()}
            peer=data.token
            await pc.setRemoteDescription({type:'answer',sdp:data.sdp})
          }else if(session!==data.session){
            peer=data.token
            session=data.session
            await negotiate(data)
          }
        }).catch(fail)
      },fail)
      if(first){session=crypto.randomUUID();await negotiate()}
    }catch{fail()}
  }
}
window.addEventListener('pagehide',()=>closeRoom())
