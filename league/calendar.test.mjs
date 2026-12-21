import test from 'node:test'
import assert from 'node:assert/strict'
import {fixtureCalendar,upcomingCalendar,fixtureFromHash,reminderMinutes,bookingReference,fixtureUrl,reviewFormat} from '../calendar.mjs'

test('admin review separates replacement legs from weekly games and flags conflicting references',()=>{
  const weekly={weeklyId:'draw',weekOf:'2027-01-04'}
  const series='bo3_'+'x'.repeat(20)+'_'
  assert.equal(reviewFormat(series+'2_r3',{}),'Friendly best of 3 - leg 2 · Replacement invitation 3')
  assert.equal(reviewFormat(series+'4',{}),null)
  assert.equal(reviewFormat(series+'1',weekly),null)
  assert.equal(reviewFormat('wk_draw',weekly),'Weekly pre-season')
  assert.equal(reviewFormat('wk_other',weekly),null)
  assert.equal(reviewFormat('wk_draw',{}),null)
  assert.equal(reviewFormat('friendly',{}),'Friendly or welcome match')
})

test('admin booking lookup accepts exact references and links without mistaking pairings for bookings',()=>{
  for(const id of ['wk_island_2027-01-04_0','bo3_abcdefghijklmnopqrst_2_r1','x'.repeat(48)]){
    assert.equal(bookingReference(' '+id+' '),id)
    assert.equal(bookingReference(fixtureUrl(id)),id)
    assert.equal(bookingReference(fixtureUrl(id).replace('.ie/','.com/')),id)
  }
  for(const bad of ['x'.repeat(49),null,'https://ochecrew.ie/matches.html#pair=one',
    'https://ochecrew.ie.example.org/matches.html#fixture=abc',fixtureUrl('abc')+'&token=extra',
    'https://ochecrew.ie/admin.html#fixture=abc','https://ochecrew.ie/matches.html#fixture=a%2Fb'])
    assert.equal(bookingReference(bad),null)
})

test('individual and combined calendars use the same optional display reminders',()=>{
  const records=['wk_test','friendly'].map(id=>({id,data:()=>({
    status:'accepted',confirmed:[],at:{toMillis:()=>9000000}
  })}))
  const alarms=text=>text.split('\r\n').filter(line=>line.startsWith('TRIGGER:'))
  for(const [choice,minutes] of [['15',[15]],['60',[60]],['both',[60,15]],['none',[]]]){
    const expected=minutes.map(n=>'TRIGGER:-PT'+n+'M')
    assert.deepEqual(alarms(fixtureCalendar('friendly',9000000,0,0,choice)),expected)
    const {content}=upcomingCalendar(records,0,choice)
    assert.deepEqual(alarms(content),[...expected,...expected])
    assert.equal(content.split('BEGIN:VEVENT').length,3)
  }
  assert.throws(()=>fixtureCalendar('friendly',9000000,0,0,'15\r\nACTION:EMAIL'))
})

test('early reminders keep a full 24 hours across Irish clock changes and skip past alerts per booking',()=>{
  const start=Date.parse('2027-03-28T18:00:00Z')
  const now=start-86400000
  assert.deepEqual(reminderMinutes(start,now-1,'early'),[1440,15])
  assert.deepEqual(reminderMinutes(start,now,'early'),[15])
  assert.deepEqual(reminderMinutes(start,start-900000,'early'),[])
  const single=fixtureCalendar('wk_early',start,now-1,1,'early')
  assert.match(single,/TRIGGER:-PT1440M/)
  assert.match(single,/Weekly pre-season match in 24 hours/)
  const records=[start,start+60000].map((time,i)=>({id:'wk_'+i,data:()=>({
    status:'accepted',confirmed:[],at:{toMillis:()=>time}
  })}))
  const {content}=upcomingCalendar(records,now,'early')
  assert.deepEqual(content.match(/TRIGGER:-PT\d+M/g),['TRIGGER:-PT15M','TRIGGER:-PT1440M','TRIGGER:-PT15M'])
})

test('calendar notifications distinguish weekly bookings from friendlies without player details',()=>{
  const records=['wk_island_2027-01-04_0','friendly'].map(id=>({id,data:()=>({
    status:'accepted',confirmed:[],names:['PrivateAlias','OtherPlayer'],at:{toMillis:()=>9000000}
  })}))
  const {content}=upcomingCalendar(records,0,'both')
  const alerts=content.split('\r\n').filter(s=>s.startsWith('DESCRIPTION:OcheCrew'))
  assert.deepEqual(alerts,['Weekly pre-season match','Friendly or welcome match'].flatMap(label=>
    [60,15].map(n=>'DESCRIPTION:OcheCrew - '+label+' in '+n+' minutes')))
  assert.doesNotMatch(content,/PrivateAlias|OtherPlayer/)
})

test('best-of reminders show the booked leg and format even on replacement invitations',()=>{
  for(const [format,leg,suffix] of [[3,1,''],[5,4,'_r2'],[7,7,'_r9999']]){
    const id='bo'+format+'_'+'x'.repeat(20)+'_'+leg+suffix
    const record={id,data:()=>({status:'accepted',confirmed:[],at:{toMillis:()=>9000000}})}
    const text=fixtureCalendar(id,9000000,0,0,'both')
    assert.equal(upcomingCalendar([record],0,'both').content,text)
    const label='Friendly best of '+format+' - leg '+leg
    assert.ok(text.includes('SUMMARY:OcheCrew - '+label+'\r\n'))
    for(const n of [60,15])assert.ok(text.includes('DESCRIPTION:OcheCrew - '+label+' in '+n+' minutes'))
    assert.ok(text.replaceAll('\r\n ','').includes('#fixture='+id+'\r\n'))
    assert.ok(text.split('\r\n').every(line=>line.length<=75))
  }
  assert.doesNotMatch(fixtureCalendar('bo3_'+'x'.repeat(20)+'_4',9000000,0),/best of/)
})

test('late downloads keep each booking but skip alerts already due for that match',()=>{
  const now=Date.parse('2027-01-03T20:00:00Z')
  const records=[15,60,61].map(n=>({id:'wk_'+n,data:()=>({
    status:'accepted',confirmed:[],at:{toMillis:()=>now+n*60000}
  })}))
  const {count,content}=upcomingCalendar(records,now,'both')
  assert.equal(count,3)
  const events=content.split('BEGIN:VEVENT').slice(1)
  for(const [i,n] of [15,60,61].entries()){
    const single=fixtureCalendar('wk_'+n,now+n*60000,now,0,'both')
    assert.deepEqual(reminderMinutes(now+n*60000,now,'both'),[60,15].filter(min=>min<n))
    for(const text of [single,events[i]]){
      assert.equal(text.includes('TRIGGER:-PT60M'),n>60)
      assert.equal(text.includes('TRIGGER:-PT15M'),n>15)
    }
  }
})
test('five-minute reminder covers imminent bookings and skips alerts already due',()=>{
  const records=[300000,300001].map(start=>({id:'match'+start,data:()=>({
    status:'accepted',confirmed:[],at:{toMillis:()=>start}
  })}))
  const {content,count}=upcomingCalendar(records,0,'5')
  assert.equal(count,2)
  assert.equal(content.match(/TRIGGER:-PT5M/g).length,1)
  assert.deepEqual(reminderMinutes(300000,0,'5'),[])
  assert.deepEqual(reminderMinutes(300001,0,'5'),[5])
})
test('fixture calendar preserves the Irish summer instant and reminder across midnight',()=>{
  const start=Date.parse('2027-07-01T00:00:00+01:00')
  const lines=fixtureCalendar('abc123',start,start-3600000).split('\r\n')
  for(const field of ['UID:abc123@ochecrew.com','DTSTAMP:20270630T220000Z',
    'DTSTART:20270630T230000Z','DTEND:20270701T000000Z','TRIGGER:-PT15M',
    'CLASS:PRIVATE','URL:https://ochecrew.ie/matches.html#fixture=abc123'])assert.ok(lines.includes(field))
  assert.ok(lines.every(line=>line.length<=75))
  assert.throws(()=>fixtureCalendar('abc\r\nSUMMARY:extra',start))
})
test('calendar links open one fixture even when a calendar reader only displays the description',()=>{
  for(const id of ['wk_island_2026-12-14_0','bo3_abcdefghijklmnopqrst_2','A'.repeat(48)]){
    const content=fixtureCalendar(id,9000000,2)
    assert.ok(content.split('\r\n').every(line=>line.length<=75))
    const lines=content.replaceAll('\r\n ','').split('\r\n')
    const url=lines.find(line=>line.startsWith('URL:')).slice(4)
    assert.equal(fixtureFromHash(new URL(url).hash),id)
    assert.ok(lines.some(line=>line.startsWith('DESCRIPTION:')&&line.endsWith(url)))
  }
  for(const hash of ['#weekly','#fixture=','#fixture=https://example.org','#fixture=a&b','#fixture='+'x'.repeat(49)])
    assert.equal(fixtureFromHash(hash),null)
})
test('combined export excludes proposals, history and private data, preserving revision and order',()=>{
  const record=(id,start,extra={})=>({id,data:()=>({status:'accepted',confirmed:[],names:['PrivateAlias'],players:['secretUID'],
    at:{toMillis:()=>start},...extra})})
  const hidden=[record('past',1),record('withdrawn',5,{status:'cancelled'}),record('pending',6,{status:'invited'}),
    record('done',7,{confirmed:['a','b']}),record('bad\nID',8)]
  assert.deepEqual(upcomingCalendar(hidden,2),{count:0,content:''})
  const {count,content}=upcomingCalendar([...hidden,record('friend',9000000),record('wk_test',4000000,{prior:[1],move:{options:[123]}})],2)
  assert.equal(count,2)
  assert.equal(content.match(/BEGIN:VCALENDAR/g).length,1)
  assert.equal(content.match(/TRIGGER:-PT15M/g).length,2)
  for(const id of ['wk_test','friend'])assert.ok(content.includes('URL:https://ochecrew.ie/matches.html#fixture='+id+'\r\n'))
  assert.ok(content.indexOf('UID:wk_test@')<content.indexOf('UID:friend@'))
  assert.match(content,/SEQUENCE:1/)
  assert.match(content,/Weekly pre-season/)
  assert.doesNotMatch(content,/PrivateAlias|secretUID|pending|withdrawn/)
  assert.throws(()=>fixtureCalendar('abc',9000000,2,'1\nURL:extra'))
})
