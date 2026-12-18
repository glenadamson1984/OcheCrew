import test from 'node:test'
import assert from 'node:assert/strict'
import {fixtureCalendar} from '../calendar.mjs'

test('fixture calendar preserves the Irish summer instant and reminder across midnight',()=>{
  const start=Date.parse('2027-07-01T00:00:00+01:00')
  const lines=fixtureCalendar('abc123',start,start-3600000).split('\r\n')
  for(const field of ['UID:abc123@ochecrew.com','DTSTAMP:20270630T220000Z',
    'DTSTART:20270630T230000Z','DTEND:20270701T000000Z','TRIGGER:-PT15M',
    'CLASS:PRIVATE','URL:https://ochecrew.com/matches.html'])assert.ok(lines.includes(field))
  assert.ok(lines.every(line=>line.length<=75))
  assert.throws(()=>fixtureCalendar('abc\r\nSUMMARY:extra',start))
})
