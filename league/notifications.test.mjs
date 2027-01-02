import test from 'node:test'
import assert from 'node:assert/strict'
import {alertFailure,playerAlerts,watchAlerts} from '../notifications.mjs'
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

test('one invitation shows every distinct future option in Irish time with conflicts marked',()=>{
  const midnight=Date.UTC(2027,0,4),noon=midnight+12*3600000
  const invite={...invitation,at:stamp(noon),alternatives:[stamp(midnight),stamp(noon)]}
  const booked={...fixture,at:stamp(midnight+1800000)}
  const alerts=now=>playerAlerts([invite,booked],[],'me',now).actions
  assert.equal(alerts(midnight-1).length,1)
  const lines=alerts(midnight-1)[0].detail.split('\n')
  assert.equal(lines.length,2)
  assert.match(lines[0],/00:00 \(midnight\).*Clashes/)
  assert.match(lines[1],/12:00 \(noon\)/)
  assert.doesNotMatch(lines[1],/Clashes/)
  assert.equal(alerts(midnight)[0].detail,lines[1])
  assert.equal(alerts(noon).length,0)
})

test('a time change keeps the original booking distinct and checks other reservations only',()=>{
  const at=Date.UTC(2027,0,4,18)
  const move={...fixture,at:stamp(at),move:{by:'host',options:[stamp(at+1800000),stamp(at+7200000)]}}
  const outgoing={...invitation,players:['me','host'],at:stamp(at+7200000)}
  const [action]=playerAlerts([move,outgoing],[],'me',at-1).actions
  const lines=action.detail.split('\n')
  assert.match(lines[0],/^Still booked for .*18:00/)
  assert.match(lines[1],/18:30/)
  assert.doesNotMatch(lines[1],/Clashes/)
  assert.match(lines[2],/20:00.*Clashes/)
  assert.equal(action.href,'matches.html#fixture=friendly')
})

test('bell drops each time at its deadline and catches up after a hidden tab resumes',t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:100})
  globalThis.window=Object.assign(new EventTarget(),{document:new EventTarget()})
  const {document}=window
  const sources={}
  let feed,updates=0
  const stop=watchAlerts('me',(source,cb)=>{sources[source]=cb;return ()=>{}},
    ()=>()=>{},value=>{feed=value;updates++})
  t.after(()=>{stop();delete globalThis.window})
  sources.weekly('ready')
  sources.fixtures('ready',[{...invitation,alternatives:[stamp(400)]}])
  assert.equal(feed.actions[0].detail.split('\n').length,2)
  t.mock.timers.tick(99)
  assert.equal(feed.actions[0].detail.split('\n').length,2)
  t.mock.timers.tick(1)
  assert.equal(feed.actions[0].detail.split('\n').length,1)
  t.mock.timers.tick(200)
  assert.deepEqual(feed.actions,[])
  sources.fixtures('ready',[{...fixture,move:{by:'host',options:[stamp(600)]}}])
  assert.equal(feed.actions.length,1)
  t.mock.timers.setTime(700)
  document.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(feed.actions,[])
  stop()
  const last=updates
  document.dispatchEvent(new Event('visibilitychange'))
  t.mock.timers.tick(31000)
  assert.equal(updates,last)
})

test('bell releases clashes when my outgoing invitation or change expires without a new snapshot',t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:100})
  globalThis.window=new EventTarget()
  const sources={}
  let feed
  const stop=watchAlerts('me',(source,cb)=>{sources[source]=cb;return ()=>{}},
    ()=>()=>{},value=>feed=value)
  t.after(()=>{stop();delete globalThis.window})
  const hour=3600000
  const other={...invitation,id:'out',players:['me','guest'],at:stamp(200)}
  const change={...fixture,at:stamp(5*hour),move:{by:'me',options:[stamp(400)]}}
  const incoming={...invitation,at:stamp(hour),alternatives:[stamp(3*hour)]}
  sources.weekly('ready')
  sources.fixtures('ready',[incoming,other,change])
  assert.match(feed.actions[0].title,/1 of 2 free/)
  t.mock.timers.tick(100)
  assert.match(feed.actions[0].detail,/Clashes/)
  t.mock.timers.tick(200)
  assert.equal(feed.actions.length,1)
  assert.equal(feed.actions[0].title,'Match invitation · Host')
  assert.doesNotMatch(feed.actions[0].detail,/Clashes/)
  sources.fixtures('ready',[incoming,{...fixture,at:stamp(hour)}, {...fixture,id:'third',at:stamp(3*hour)}])
  assert.match(feed.actions[0].title,/All times clash/)
})

test('prioritise the earliest free start across invitations and moves, then fully blocked offers',()=>{
  const hour=3600000
  const at=h=>stamp(h*hour)
  const booked={...fixture,id:'booked',at:at(1)}
  const mixed={...invitation,id:'mixed',at:at(1),alternatives:[at(8)]}
  const blocked={...invitation,id:'blocked',at:at(1.5)}
  const move={...fixture,id:'change',at:at(12),move:{by:'host',options:[at(5)]}}
  const early={...invitation,id:'early',at:at(9),alternatives:[at(3)]}
  const rows=[blocked,booked,mixed,move,early]
  const order=(data,now)=>playerAlerts(data,[],'me',now).actions.map(a=>a.href.split('=')[1])
  assert.deepEqual(order(rows,0),['early','change','mixed','blocked'])
  assert.deepEqual(order([...rows].reverse(),0),order(rows,0))
  assert.deepEqual(order(rows,3*hour),['change','mixed','early'])
})

test('weekly reminders follow booking availability and expire after the final Irish offer deadline',()=>{
  const start=Date.UTC(2027,0,4),end=start+7*86400000,deadline=end-3660000
  const pair={...weekly,opens:stamp(start),closes:stamp(end),weekOf:'2027-01-04'}
  const later={...pair,id:'next',weekOf:'2027-01-11',opens:stamp(end),closes:stamp(end+7*86400000)}
  const wakes=[]
  const feed=playerAlerts([], [later,pair],'me',start,at=>wakes.push(at))
  assert.deepEqual(feed.actions.map(a=>a.href),['matches.html#pair=pair','matches.html#pair=next'])
  assert.equal(feed.actions[0].title,'Arrange weekly match · Host')
  assert.match(feed.actions[0].detail,/10 Jan.*22:59/)
  assert.ok(wakes.includes(deadline+1))
  assert.equal(playerAlerts([],[pair],'me',deadline).actions.length,1)
  const late=playerAlerts([],[pair],'me',deadline+1)
  assert.equal(late.actions.length,0)
  assert.equal(late.rooms.length,1)
  const linked={...fixture,weeklyId:pair.id,weekOf:pair.weekOf,at:stamp(start+3600000)}
  const actions=m=>playerAlerts([m],[pair],'me',start).actions
  assert.deepEqual(actions(linked),[])
  assert.equal(actions({...linked,status:'cancelled'}).length,1)
  const offer={...linked,status:'invited'}
  assert.deepEqual(actions(offer).map(a=>a.href),['matches.html#fixture=friendly'])
  assert.deepEqual(actions({...offer,at:stamp(start-1)}),[])
  assert.deepEqual(playerAlerts([offer],[pair],'host',start).actions,[])
})

test('weekly chat remains available while the bell waits for a verified fixture list',t=>{
  globalThis.window=new EventTarget()
  const sources={}
  let feed,room
  const stop=watchAlerts('me',(name,cb)=>{sources[name]=cb;return ()=>{}},
    value=>{room=value;return ()=>{}},value=>feed=value)
  t.after(()=>{stop();delete globalThis.window})
  sources.weekly('ready',[{...weekly,weekOf:'2099-01-05',opens:stamp(Date.UTC(2099,0,5)),closes:stamp(Date.UTC(2099,0,12))}])
  assert.equal(room.kind,'weekly')
  assert.deepEqual(feed.actions,[])
  sources.fixtures('ready',[])
  assert.equal(feed.actions.length,1)
  sources.fixtures('failed')
  assert.deepEqual(feed.actions,[])
})

test('expired weekly invitations direct both players to the blocked fixture until the offer cutoff',()=>{
  const start=Date.UTC(2027,0,4),end=start+7*86400000,deadline=end-3660000
  const pair={...weekly,opens:stamp(start),closes:stamp(end),weekOf:'2027-01-04'}
  const last=start+7200000
  const offer={...invitation,id:'wk_pair',weeklyId:pair.id,weekOf:pair.weekOf,
    at:stamp(start+3600000),alternatives:[stamp(last)]}
  const wakes=[]
  const alerts=(uid,now,m=offer)=>playerAlerts([m],[pair],uid,now,t=>wakes.push(t)).actions
  assert.deepEqual(alerts('host',last-1),[])
  assert.ok(wakes.includes(last))
  assert.match(alerts('me',last-1)[0].title,/Match invitation/)
  const incoming=alerts('me',last)
  assert.equal(incoming.length,1)
  assert.equal(incoming[0].href,'matches.html#fixture=wk_pair')
  assert.equal(incoming[0].title,'Weekly invitation expired · Host')
  assert.match(incoming[0].detail,/Suggest another time.*22:59/)
  assert.match(alerts('host',deadline)[0].detail,/Withdraw the invitation/)
  assert.ok(wakes.includes(deadline+1))
  assert.deepEqual(alerts('host',deadline+1),[])
  assert.deepEqual(alerts('me',last,{...offer,status:'accepted'}).map(a=>a.title),['No score recorded · Host'])
  assert.equal(alerts('me',last,{...offer,status:'cancelled'})[0].href,'matches.html#pair=pair')
  assert.deepEqual(alerts('me',last,{...offer,id:'bad/id'}),[])
})

test('weekly start reminders track the agreed time and stop after scoring or week close',()=>{
  const at=Date.UTC(2027,0,4,12),quarter=15*60000,end=Date.UTC(2027,0,11)
  const match={...fixture,id:'wk_pair',weeklyId:'pair',weekOf:'2027-01-04',at:stamp(at)}
  const wakes=[]
  const actions=(now,patch={})=>playerAlerts([{...match,...patch}],[],'me',now,t=>wakes.push(t)).actions
  assert.deepEqual(actions(at-quarter-1),[])
  assert.equal(wakes.pop(),at-quarter)
  const [soon]=actions(at-quarter)
  assert.equal(soon.title,'Starting soon · Host')
  assert.equal(soon.href,'matches.html#fixture=wk_pair')
  assert.match(soon.detail,/12:00/)
  assert.equal(wakes.pop(),at)
  assert.match(actions(at)[0].title,/Scheduled start reached/)
  assert.equal(wakes.pop(),at+quarter)
  assert.match(actions(at+quarter)[0].detail,/request an admin review.*No automatic forfeit/)
  assert.equal(wakes.pop(),end)
  assert.deepEqual(actions(end),[])
  assert.deepEqual(actions(at,{visits:[{score:60}]}),[])
  assert.deepEqual(actions(at,{status:'cancelled'}),[])
  assert.deepEqual(actions(at,{at:stamp(at+3600000)}),[])
  const move={by:'host',options:[stamp(at+3600000)]}
  assert.deepEqual(actions(at,{move}).map(a=>a.title),['Time change request · Host'])
  assert.match(actions(at+3600000,{move})[0].title,/No score recorded/)
})

test('retry reconnects only failed transient sources and ignores replaced listeners',async t=>{
  globalThis.window=new EventTarget()
  const inputs={fixtures:[],weekly:[],friendly:[],other:[]}
  const closed=[]
  function listen(name,cb){
    inputs[name].push(cb)
    return ()=>closed.push(name)
  }
  let feed
  const stop=watchAlerts('me',listen,(room,cb)=>listen(room.id,cb),value=>feed=value)
  t.after(()=>{delete globalThis.window})
  inputs.fixtures[0]('ready',[fixture,{...fixture,id:'other'}])
  inputs.weekly[0](alertFailure({code:'deadline-exceeded'}))
  inputs.friendly[0](alertFailure({code:'unavailable'}))
  inputs.other[0]('ready',[{sender:'host',sent:Date.now()-1}])
  await Promise.resolve()
  const retry=feed.retry
  retry()
  assert.deepEqual(closed,['friendly','weekly'])
  assert.equal(feed.retry,null)
  assert.equal(feed.checking,true)
  assert.equal(feed.messages.length,1)
  inputs.weekly[1]('ready')
  inputs.friendly[1]('ready',[{sender:'host',sent:Date.now()-1}])
  inputs.weekly[0]('retryable')
  inputs.friendly[0]('failed')
  await Promise.resolve()
  assert.equal(feed.messages.length,2)
  assert.equal(feed.checking||feed.failed||feed.retryable,false)
  inputs.weekly[1](alertFailure({code:'permission-denied'}))
  assert.equal(feed.failed,true)
  assert.equal(feed.retry,null)
  assert.equal(alertFailure({code:'unauthenticated'}),'failed')
  assert.equal(alertFailure(),'failed')
  retry()
  assert.equal(inputs.weekly.length,2)
  inputs.fixtures[0]('retryable')
  stop()
  retry()
  assert.equal(inputs.fixtures.length,1)
})
