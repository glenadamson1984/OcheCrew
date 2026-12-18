// One active peer connection per tab. Keep media outside scorecard re-renders.
let active
export function closeRoom(unlessOpen){
  if(active&&!unlessOpen?.has(active.id))active.leave('Call ended.')
}
export function attachRoom(parent,id,first,channel){
  if(active?.id===id){parent.append(active.box);return}
  const box=document.createElement('section')
  box.className='room'
  box.innerHTML=`<h4>Live boards · Beta</h4>
    <p>Joining shares your camera directly with your opponent. They may see your IP address. OcheCrew does not record calls. Keep people out of frame.</p>
    <div class="boards" hidden><figure><video playsinline autoplay muted></video><figcaption>Your board</figcaption></figure>
    <figure><video playsinline autoplay></video><figcaption>Opponent</figcaption></figure></div>
    <p role="status">Camera and microphone off</p>
    <button type="button" class="primary">Join with camera</button>
    <button type="button" hidden>Turn mic on</button>
    <button type="button" hidden>Play sound</button>
    <button type="button" hidden>Reconnect</button>
    <button type="button" hidden>Leave call</button>`
  parent.append(box)
  const [join,mic,play,retry,end]=box.querySelectorAll('button')
  const [local,remote]=box.querySelectorAll('video')
  const status=box.querySelector('[role=status]'),boards=box.querySelector('.boards')
  const say=text=>status.textContent=text
  join.onclick=async()=>{
    if(active)return say('Leave your other call before joining this one.')
    if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)return say('Camera calling is unavailable in this browser.')
    let pc,stream,audio,unwatch,timer,peer,session,closed=false
    const token=crypto.randomUUID()
    function leave(message,restarting=false){
      if(closed)return
      closed=true
      active=null
      clearTimeout(timer)
      unwatch?.()
      pc?.close()
      stream?.getTracks().forEach(t=>t.stop())
      audio?.stop()
      local.srcObject=remote.srcObject=null
      boards.hidden=end.hidden=mic.hidden=retry.hidden=play.hidden=true
      mic.textContent='Turn mic on'
      join.hidden=false
      say(message)
      if(!restarting)channel.clear(token).catch(()=>{})
    }
    active={id,box,leave}
    join.hidden=true
    end.hidden=false
    end.onclick=()=>leave('Call ended. Scoring stays open.')
    retry.onclick=()=>{leave('Reconnecting…',true);join.click()}
    play.onclick=()=>remote.play().then(()=>play.hidden=true).catch(()=>say('Reconnect to try playing the opponent video again.'))
    say('Waiting for camera permission…')
    function fail(){leave('Could not connect. Check camera permissions and your network, then rejoin. Scoring still works.')}
    try{
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:960}},audio:false})
      if(closed)return stream.getTracks().forEach(t=>t.stop())
      stream.getVideoTracks()[0].onended=()=>leave('Camera disconnected. Rejoin to try again.')
      local.srcObject=stream
      boards.hidden=mic.hidden=retry.hidden=false
      say('Camera on · Waiting for your opponent to join…')
      mic.onclick=async()=>{
        if(audio){audio.enabled=!audio.enabled;mic.textContent=audio.enabled?'Mute mic':'Turn mic on';return}
        mic.disabled=true
        try{
          const captured=await navigator.mediaDevices.getUserMedia({audio:true})
          const track=captured.getAudioTracks()[0]
          if(closed)return track.stop()
          audio=track
          audio.onended=()=>{audio=null;mic.textContent='Turn mic on'}
          if(pc)await pc.audioSender.replaceTrack(audio)
          mic.textContent='Mute mic'
        }catch{audio?.stop();audio=null;say('Microphone unavailable. Video can continue.')}
        finally{mic.disabled=false}
      }
      async function negotiate(offer){
        pc?.close()
        const link=pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})
        const incoming=new MediaStream()
        remote.srcObject=incoming
        link.ontrack=e=>{
          if(link!==pc||closed)return
          incoming.addTrack(e.track)
          remote.play().catch(()=>{if(!closed&&link===pc)play.hidden=false})
        }
        link.onconnectionstatechange=()=>{
          if(link!==pc||closed)return
          if(link.connectionState==='connected'){clearTimeout(timer);say('Connected · Live boards')}
          if(['failed','disconnected'].includes(link.connectionState))say('Connection interrupted. Try Reconnect or switch networks.')
        }
        link.addTrack(stream.getVideoTracks()[0],stream)
        link.audioSender=link.addTransceiver('audio',{direction:'sendrecv'}).sender
        if(audio)await link.audioSender.replaceTrack(audio)
        if(offer)await link.setRemoteDescription({type:'offer',sdp:offer.sdp})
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
          if(closed)return
          if(!data){if(peer)leave('Opponent left. Rejoin when ready.');return}
          if(first){
            if(data.session!==session||!pc||peer===data.token)return
            if(peer){peer=null;session=crypto.randomUUID();return negotiate()}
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
