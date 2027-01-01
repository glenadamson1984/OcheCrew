import test from 'node:test'
import assert from 'node:assert/strict'
import {playerAlerts,watchAlerts} from '../notifications.mjs'
import {lifetime} from '../chat-model.mjs'

const stamp=n=>({toMillis:()=>n})
const fixture={id:'friendly',players:['host','me'],names:['Host','Player'],status:'accepted',
  left:[501,501],visits:[],confirmed:[],at:stamp(200)}
const invitation={...fixture,status:'invited',id:'invite'}
const weekly={...fixture,id:'pair',closes:stamp(300)}
test('show incoming offers, proposed times and outstanding results with exact destinations',()=>{
  const move={...fixture,move:{by:'host',options:[stamp(250)]}}
  const result={...fixture,id:'leg',left:[0,30],confirmed:['host']}
  const alerts=playerAlerts([invitation,move,result],[],'me',100)
  assert.deepEqual(alerts.actions.map(a=>a.href),['matches.html#fixture=invite','matches.html#fixture=friendly','matches.html#fixture=leg'])
  assert.deepEqual(playerAlerts([invitation,move,result],[],'host',100).actions,[])
  assert.deepEqual(playerAlerts([invitation,move,result],[weekly],'other',100),{actions:[],rooms:[]})
  assert.deepEqual(playerAlerts([invitation,move],[],'me',250).actions,[])
})
test('watch only open chats and avoid counting a weekly match twice',()=>{
  const match={...fixture,id:'wk_pair',weeklyId:'pair'}
  assert.deepEqual(playerAlerts([match],[weekly],'me',100).rooms.map(r=>r.href),['matches.html#pair=pair'])
  assert.deepEqual(playerAlerts([{...match,confirmed:['me','host']}],[weekly],'me',100).rooms,[])
  assert.deepEqual(playerAlerts([invitation],[weekly],'me',300).rooms,[])
})
test('ignore expired and own messages, remove closed rooms and ignore late updates',async t=>{
  globalThis.window=new EventTarget()
  const sources={}
  let receive,feed,closed=0
  const stop=watchAlerts('me',(name,cb)=>{sources[name]=cb;return ()=>{}},
    (_,cb)=>{receive=cb;return ()=>closed++},value=>feed=value)
  t.after(()=>{stop();delete globalThis.window})
  sources.weekly('ready')
  sources.fixtures('ready',[fixture])
  const now=Date.now()
  receive('ready',[{sender:'me',sent:now},{sender:'host',sent:now-lifetime},{sender:'host',sent:now-5}])
  await Promise.resolve()
  assert.equal(feed.messages[0].unread,1)
  assert.equal(feed.messages[0].href,'matches.html?chat=1#fixture=friendly')
  sources.fixtures('ready',[])
  receive('ready',[{sender:'host',sent:now}])
  await Promise.resolve()
  assert.equal(closed,1)
  assert.deepEqual(feed.messages,[])
  sources.weekly('failed')
  assert.equal(feed.failed,true)
})
