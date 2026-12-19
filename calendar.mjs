function stamp(ms){
  return new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g,'')
}

// Keep player names, email addresses and account IDs out of calendar exports.
export function fixtureCalendar(id,start,now=Date.now(),revision=0){
  return calendar([{id,start,revision}],now)
}

export function upcomingCalendar(records,now=Date.now()){
  const entries=[]
  for(const record of records){
    const m=record.data()
    if(m.status!=='accepted'||m.confirmed.length===2||!validId(record.id))continue
    const start=m.at.toMillis()
    if(start>now)entries.push({id:record.id,start,revision:m.prior?.length||0})
  }
  entries.sort((a,b)=>a.start-b.start)
  return {count:entries.length,content:entries.length?calendar(entries,now):''}
}

const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(id)
function calendar(entries,now){
  return [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//OcheCrew//County Darts//EN',
    ...entries.flatMap(entry=>event(entry,now)),
    'END:VCALENDAR',''
  ].join('\r\n')
}
function event({id,start,revision},now){
  if(!validId(id)||!Number.isSafeInteger(revision)||revision<0)throw Error('Invalid fixture reference')
  const weekly=id.startsWith('wk_')
  return [
    'BEGIN:VEVENT','UID:'+id+'@ochecrew.com','DTSTAMP:'+stamp(now),
    'SEQUENCE:'+revision,'STATUS:CONFIRMED',
    'DTSTART:'+stamp(start),'DTEND:'+stamp(start+3600000),
    weekly?'SUMMARY:OcheCrew - Weekly pre-season match':'SUMMARY:OcheCrew - Friendly or welcome match','CLASS:PRIVATE',
    'DESCRIPTION:Open My Fixtures to check the match and record scores.',
    'URL:https://ochecrew.ie/matches.html',
    'BEGIN:VALARM','TRIGGER:-PT15M','ACTION:DISPLAY',
    'DESCRIPTION:OcheCrew match in 15 minutes','END:VALARM',
    'END:VEVENT'
  ]
}
