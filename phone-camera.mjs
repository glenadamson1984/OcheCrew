import {fixtureFromHash} from './calendar.mjs'
import {qrcode} from './vendor/qrcode.mjs'

// A navigation shortcut only. Never encode credentials or WebRTC signalling data.
export function phoneCode(id){
  if(!id||fixtureFromHash('#fixture='+id)!==id)throw Error('Invalid fixture reference')
  const qr=qrcode(0,'M')
  qr.addData('https://ochecrew.ie/matches.html#fixture='+id,'Byte')
  qr.make()
  return qr
}

export function drawPhoneCode(canvas,id){
  const qr=phoneCode(id),size=qr.getModuleCount(),scale=8
  canvas.width=canvas.height=(size+8)*scale
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle='#000'
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)
    if(qr.isDark(y,x))ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale)
}
