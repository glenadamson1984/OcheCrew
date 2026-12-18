function stamp(ms){
  return new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g,'')
}

// Keep player names, email addresses and account IDs out of calendar exports.
export function fixtureCalendar(id,start,now=Date.now()){
  if(!/^[a-zA-Z0-9_-]{1,48}$/.test(id))throw Error('Invalid fixture reference')
  return [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//OcheCrew//County Darts//EN',
    'BEGIN:VEVENT','UID:'+id+'@ochecrew.com','DTSTAMP:'+stamp(now),
    'DTSTART:'+stamp(start),'DTEND:'+stamp(start+3600000),
    'SUMMARY:OcheCrew - County darts match','CLASS:PRIVATE',
    'DESCRIPTION:Open My Fixtures to check the match and record scores.',
    'URL:https://ochecrew.com/matches.html',
    'BEGIN:VALARM','TRIGGER:-PT15M','ACTION:DISPLAY',
    'DESCRIPTION:OcheCrew match in 15 minutes','END:VALARM',
    'END:VEVENT','END:VCALENDAR',''
  ].join('\r\n')
}
