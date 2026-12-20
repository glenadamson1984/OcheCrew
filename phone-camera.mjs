import {fixtureUrl} from './calendar.mjs'
import {qrcode} from './vendor/qrcode.mjs'

// A navigation shortcut only. Never encode credentials or WebRTC signalling data.
export function phoneCode(id){
  const url=fixtureUrl(id)
  const qr=qrcode(0,'M')
  qr.addData(url,'Byte')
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
