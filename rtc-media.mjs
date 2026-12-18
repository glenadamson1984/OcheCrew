// Answerers must adopt the offered audio transceiver, not create an unpaired one.
export async function prepareCallMedia(link,stream,offer){
  if(offer)await link.setRemoteDescription({type:'offer',sdp:offer.sdp})
  link.videoSender=link.addTrack(stream.getVideoTracks()[0],stream)
  if(offer){
    const audio=link.getTransceivers().find(t=>!t.stopped&&t.receiver.track.kind==='audio')
    if(!audio)throw Error('No offered audio channel. Reconnect both devices.')
    audio.direction='sendrecv'
    link.audioSender=audio.sender
  }else{
    link.audioSender=link.addTransceiver('audio',{direction:'sendrecv'}).sender
  }
}
