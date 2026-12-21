function stamp(ms){
  return new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g,'')
}

// Keep player names, email addresses and account IDs out of calendar exports.
export function fixtureCalendar(id,start,now=Date.now(),revision=0,reminder='15'){
  return calendar([{id,start,revision}],now,reminder)
}

export function upcomingCalendar(records,now=Date.now(),reminder='15'){
  const entries=[]
  for(const record of records){
    const m=record.data()
    if(m.status!=='accepted'||m.confirmed.length===2||!validId(record.id))continue
    const start=m.at.toMillis()
    if(start>now)entries.push({id:record.id,start,revision:m.prior?.length||0})
  }
  entries.sort((a,b)=>a.start-b.start)
  return {count:entries.length,content:entries.length?calendar(entries,now,reminder):''}
}

const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(id)
export function fixtureUrl(id){
  if(!validId(id))throw Error('Invalid fixture reference')
  return 'https://ochecrew.ie/matches.html#fixture='+id
}
export function fixtureFromHash(hash){
  const prefix='#fixture='
  if(!hash.startsWith(prefix))return null
  const id=hash.slice(prefix.length)
  return validId(id)?id:null
}
// Accept copied booking links without visiting them or resolving redirects.
export function bookingReference(input){
  if(typeof input!=='string')return null
  const value=input.trim()
  if(validId(value))return value
  const link=/^https:\/\/ochecrew\.(?:ie|com)\/matches\.html(#fixture=.+)$/.exec(value)
  return link?fixtureFromHash(link[1]):null
}

export function pairFromHash(hash){
  return /^#pair=([A-Za-z0-9_-]{1,45})$/.exec(hash)?.[1]??null
}

// Keep unbooked pairings distinct from fixtures across sign-in.
export function updateSignInLinks(hash,hasAccount,link,nav){
  const id=fixtureFromHash(hash),pair=pairFromHash(hash)
  link.href=nav.href=id||pair?'player.html'+hash:'player.html'
  link.textContent=hasAccount?'Open player area ↗':pair?'Sign in to open this weekly pairing ↗':
    id?'Sign in to open this match ↗':'Sign in to view your fixtures ↗'
}

// The link contains only ASCII and the validated public-facing fixture reference.
// Fold long iCalendar lines without splitting the link after unfolding.
function linkLine(field,url){
  const line=field+url
  return line.length<=75?line:line.slice(0,75)+'\r\n '+line.slice(75)
}
export function reminderMinutes(start,now,reminder){
  if(!['5','15','60','both','early','none'].includes(reminder))throw Error('Unknown reminder')
  const minutes=reminder==='early'?[1440,15]:reminder==='both'?[60,15]:reminder==='none'?[]:[Number(reminder)]
  return minutes.filter(n=>start-n*60000>now)
}
function calendar(entries,now,reminder){
  return [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//OcheCrew//County Darts//EN',
    ...entries.flatMap(entry=>event(entry,now,reminderMinutes(entry.start,now,reminder))),
    'END:VCALENDAR',''
  ].join('\r\n')
}
function seriesDetails(id){
  const series=/^bo([357])_[A-Za-z0-9]{20}_([1-7])(?:_r([1-9]\d{0,3}))?$/.exec(id)
  if(!series||Number(series[2])>Number(series[1]))return null
  return {label:'Friendly best of '+series[1]+' - leg '+series[2],retry:series[3]}
}
export function reviewFormat(id,match){
  if(id.startsWith('wk_')||match.weeklyId!=null||match.weekOf!=null){
    if(!match.weeklyId||id!=='wk_'+match.weeklyId||!match.weekOf)return null
    return 'Weekly pre-season'
  }
  const series=seriesDetails(id)
  if(series)return series.label+(series.retry?' · Replacement invitation '+series.retry:'')
  return /^bo[357]_/.test(id)?null:'Friendly or welcome match'
}
function event({id,start,revision},now,minutes){
  if(!validId(id)||!Number.isSafeInteger(revision)||revision<0)throw Error('Invalid fixture reference')
  const label=id.startsWith('wk_')?'Weekly pre-season match':
    seriesDetails(id)?.label||'Friendly or welcome match'
  const url=fixtureUrl(id)
  return [
    'BEGIN:VEVENT','UID:'+id+'@ochecrew.com','DTSTAMP:'+stamp(now),
    'SEQUENCE:'+revision,'STATUS:CONFIRMED',
    'DTSTART:'+stamp(start),'DTEND:'+stamp(start+3600000),
    'SUMMARY:OcheCrew - '+label,'CLASS:PRIVATE',
    linkLine('DESCRIPTION:Open your match in OcheCrew: ',url),
    linkLine('URL:',url),
    ...minutes.flatMap(n=>['BEGIN:VALARM','TRIGGER:-PT'+n+'M','ACTION:DISPLAY',
      'DESCRIPTION:OcheCrew - '+label+' in '+(n===1440?'24 hours':n+' minutes'),'END:VALARM']),
    'END:VEVENT'
  ]
}
