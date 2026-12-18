import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareCallMedia} from '../rtc-media.mjs'
test('answerer adopts the remote offer before attaching video and reuses its audio sender',async()=>{
 const calls=[],sender={},audio={receiver:{track:{kind:'audio'}},sender,direction:'recvonly'}
 const link={setRemoteDescription:async offer=>calls.push(offer.type),addTrack:()=>{calls.push('video');return {}},getTransceivers:()=>[audio],addTransceiver:()=>assert.fail('must reuse offered audio')}
 await prepareCallMedia(link,{getVideoTracks:()=>[{}]},{sdp:'incoming'})
 assert.deepEqual(calls,['offer','video']);assert.equal(link.audioSender,sender);assert.equal(audio.direction,'sendrecv')
})
test('offerer reserves a bidirectional audio channel so an optional mic can be enabled later',async()=>{
 const sender={};const link={addTrack:()=>({}),addTransceiver:(kind,options)=>{assert.equal(kind,'audio');assert.equal(options.direction,'sendrecv');return {sender}}}
 await prepareCallMedia(link,{getVideoTracks:()=>[{}]});assert.equal(link.audioSender,sender)
})
test('an answer without an audio channel fails clearly instead of attaching an unnegotiated mic',async()=>{
 const link={setRemoteDescription:async()=>{},addTrack:()=>({}),getTransceivers:()=>[]}
 await assert.rejects(prepareCallMedia(link,{getVideoTracks:()=>[{}]},{sdp:'no-audio'}),/No offered audio/)
})
