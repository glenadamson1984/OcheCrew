import test from 'node:test'
import assert from 'node:assert/strict'
import {fixtureCalendar,upcomingCalendar} from '../calendar.mjs'

test('fixture calendar preserves the Irish summer instant and reminder across midnight',()=>{
  const start=Date.parse('2027-07-01T00:00:00+01:00')
  const lines=fixtureCalendar('abc123',start,start-3600000).split('\r\n')
  for(const field of ['UID:abc123@ochecrew.com','DTSTAMP:20270630T220000Z',
    'DTSTART:20270630T230000Z','DTEND:20270701T000000Z','TRIGGER:-PT15M',
    'CLASS:PRIVATE','URL:https://ochecrew.ie/matches.html'])assert.ok(lines.includes(field))
  assert.ok(lines.every(line=>line.length<=75))
  assert.throws(()=>fixtureCalendar('abc\r\nSUMMARY:extra',start))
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
  assert.ok(content.indexOf('UID:wk_test@')<content.indexOf('UID:friend@'))
  assert.match(content,/SEQUENCE:1/)
  assert.match(content,/Weekly pre-season/)
  assert.doesNotMatch(content,/PrivateAlias|secretUID|pending|withdrawn/)
  assert.throws(()=>fixtureCalendar('abc',9000000,2,'1\nURL:extra'))
})
