import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const root=new URL('../',import.meta.url)
const read=file=>readFileSync(new URL(file,root),'utf8').replaceAll('\r','')
const names=read('player.js').match(/const counties='([^']+)'/)[1].split('|')
// County ID, province, places, nearby county IDs, first target and finishing double.
// Target choices are practice suggestions, not fixtures or local participation data.
const data=[
[0,'Ulster','Ballymena, Larne and Ballycastle',6,8,'S9',16],
[1,'Ulster','Portadown, Lurgan and Armagh city',8,27,'S10',16],
[2,'Leinster','Carlow town, Tullow and Bagenalstown',14,31,'S11',16],
[3,'Ulster','Cavan town, Ballyjamesduff and Belturbet',22,10,'S12',16],
[4,'Munster','Ennis, Kilrush and Shannon',11,17,'S13',16],
[5,'Munster','Cork city, Mallow and Skibbereen',12,28,'S6',20],
[6,'Ulster','Coleraine, Limavady and Derry city',0,7,'S15',16],
[7,'Ulster','Letterkenny, Buncrana and Donegal town',6,27,'S16',16],
[8,'Ulster','Bangor, Downpatrick and Banbridge',1,0,'S17',16],
[9,'Leinster','Swords, Dublin city and Dún Laoghaire',13,31,'S10',20],
[10,'Ulster','Enniskillen, Lisnaskea and Irvinestown',27,3,'S19',16],
[11,'Connacht','Galway city, Tuam and Ballinasloe',20,4,'S20',16],
[12,'Munster','Tralee, Killarney and Dingle',5,17,'S13',20],
[13,'Leinster','Naas, Newbridge and Athy',9,15,'S14',20],
[14,'Leinster','Kilkenny city, Callan and Thomastown',2,28,'S15',20],
[15,'Leinster','Portlaoise, Portarlington and Abbeyleix',23,13,'S16',20],
[16,'Connacht','Manorhamilton, Drumshanbo and Ballinamore',25,24,'S17',20],
[17,'Munster','Limerick city, Newcastle West and Kilmallock',4,26,'S18',20],
[18,'Leinster','Longford town, Granard and Ballymahon',29,24,'S19',20],
[19,'Leinster','Dundalk, Ardee and Carlingford',21,1,'S20',20],
[20,'Connacht','Castlebar, Westport and Ballina',11,25,'T15',8],
[21,'Leinster','Navan, Trim and Kells',19,9,'T10',16],
[22,'Ulster','Monaghan town, Carrickmacross and Clones',3,1,'T13',12],
[23,'Leinster','Tullamore, Birr and Edenderry',15,29,'T16',8],
[24,'Connacht','Roscommon town, Boyle and Castlerea',16,11,'T11',16],
[25,'Connacht','Sligo town, Ballymote and Enniscrone',20,16,'T14',12],
[26,'Munster','Clonmel, Nenagh and Thurles',17,14,'T17',8],
[27,'Ulster','Omagh, Dungannon and Strabane',1,10,'T20',4],
[28,'Munster','Waterford city, Dungarvan and Tramore',5,30,'T19',6],
[29,'Leinster','Mullingar, Moate and Kinnegad',18,23,'T18',8],
[30,'Leinster','Wexford town, Gorey and Enniscorthy',28,31,'T13',16],
[31,'Leinster','Bray, Arklow and Wicklow town',9,30,'T16',12]
]
if(data.length!==names.length||data.some(([id],i)=>id!==i))throw Error('County ID mismatch')
const origin='https://ochecrew.ie'
const northern=new Set([0,1,6,8,10,27])
const path=id=>'/counties/'+names[id].toLowerCase().replace('/','-')+'.html'
const link=id=>`<a href="${path(id)}">${names[id]}</a>`
const signup=id=>'/player.html?county='+id+'#register'
const numbers=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5]
function point(radius,angle){
  const radians=angle*Math.PI/180
  return [Math.sin(radians)*radius,-Math.cos(radians)*radius].map(x=>x.toFixed(2))
}
function band(inner,outer){
  return `M${point(inner,-9)} L${point(outer,-9)} A${outer} ${outer} 0 0 1 ${point(outer,9)} L${point(inner,9)} A${inner} ${inner} 0 0 0 ${point(inner,-9)}Z`
}
function board(first,last){
  const sectors=numbers.map((n,i)=>{
    const a=18*i,[x,y]=point(113,a)
    const ring=i%2?'#01866a':'#d84438'
    return `<g transform="rotate(${a})"><path d="${band(9,100)}" fill="${i%2?'#f9e9c3':'#15221f'}"/><path d="${band(58,63)}${band(95,100)}" fill="${ring}"/></g><text x="${x}" y="${y}">${n}</text>`
  }).join('')
  const marks=[first,'D'+last].map((target,index)=>{
    const [x,y]=point({S:79,T:60.5,D:97.5}[target[0]],numbers.indexOf(+target.slice(1))*18)
    return `<circle cx="${x}" cy="${y}" r="8" fill="${index?'#c3fc83':'#ffc18b'}" stroke="#092923" stroke-width="1.5"/><text x="${x}" y="${y}" fill="#092923">${index+1}</text>`
  }).join('')
  return `<svg viewBox="-128 -128 256 256" text-anchor="middle" dominant-baseline="central" fill="#fff6dc" font-size="11" font-weight="800" aria-hidden="true"><circle r="126" fill="#061611"/>${sectors}<circle r="9.4" fill="#01866a"/><circle r="3.75" fill="#d84438"/>${marks}</svg>`
}
function render([id,province,places,near,also,first,last]){
  const name=names[id],url=origin+path(id)
  const score=Number(first.slice(1))*(first[0]==='T'?3:1)+last*2
  const lead=(first[0]==='T'?'Treble ':'Single ')+first.slice(1)
  const title=name+' Darts League | Play 501 Online Free | OcheCrew'
  const desc=`Play online darts for ${name} from home. Players aged 18+ from ${places} can join free and find 501 opponents across Ireland.`
  const crumbs=['Home','Counties',name].map((label,i)=>({'@type':'ListItem',position:i+1,name:label,item:[origin+'/',origin+'/counties.html',url][i]}))
  return `<!doctype html>
<html lang="en-IE">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="OcheCrew">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${origin}/icon-512.png">
<meta name="twitter:card" content="summary">
<link rel="icon" href="/favicon.svg">
<link rel="stylesheet" href="/guide.css">
<link rel="stylesheet" href="/county.css">
<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:crumbs})}</script>
</head>
<body>
<header><a href="/"><img src="/favicon.svg" width="36" alt=""> OcheCrew</a><a href="/player.html">Player login</a></header>
<main data-county="${id}">
<p class="trail"><a href="/counties.html">All counties</a> &nbsp; / &nbsp; ${province}${northern.has(id)?' · Northern Ireland':''}</p>
<div class="hero">
<section>
<small>Pre-season · Registration open</small>
<h1>${name.replace('/','/<wbr>')} <span>online darts league</span></h1>
<p>Play 501 from home by webcam. We welcome beginners and experienced players from ${places} and across the county.</p>
<a class="join" href="${signup(id)}">Join ${name.replace('/','/<wbr>')} free ↗</a>
<p class="note">18+ · No team needed · Check your county before saving</p>
</section>
<aside aria-label="County checkout challenge" id="challenge">
<small>County challenge · ${String(id+1).padStart(2,'0')} / 32</small>
<h2>Finish ${score} in two darts</h2>
${board(first,last)}
<p class="route"><b>1</b> ${lead} <b>2</b> Double ${last}</p>
<p>Try it on your board. Leave ${last*2} after your first dart, then hit the outer double.</p>
<button id="finish" hidden>Mark as completed</button>
<p id="progress" role="status"></p>
<p><a href="/darts-practice.html">All 32 finishes and printable scorecard</a></p>
<a href="${path((id+1)%32)}#challenge">Next challenge · ${names[(id+1)%32]} →</a>
</aside>
</div>
<section class="how">
<h2>Find a game in ${name.replace('/','/<wbr>')}</h2>
<ol>
<li><strong>Choose your hours.</strong> Verify your email, check that ${name} is selected and save at least one hour in Irish local time.</li>
<li><strong>Find an opponent.</strong> Check the private county roster. If no one in ${name} is free, join the optional all-island pool to arrange a friendly. County divisions depend on player numbers.</li>
<li><strong>Play a leg.</strong> Offer up to three start times in My fixtures. Once accepted, use the shared scorer and optional board cameras. Both players confirm the result.</li>
</ol>
<h2>Who will I play each week?</h2>
<p>The Introduction League pairs players across Ireland when their hours overlap. You can represent ${name} without waiting for a local division. Join the pool and play a welcome leg with an admin for approval. Friendlies are open before approval. Pre-season games don’t award county points.</p>
<a class="join" href="${signup(id)}">Create free account ↗</a>
<div class="invite"><strong>Know another ${name} player?</strong><button hidden id="copy">Copy county link</button><span role="status" id="copied"></span></div>
</section>
<nav aria-label="More about online darts"><a href="/guide.html">Player guide</a><a href="/camera.html">Test your camera</a><a href="/501.html">501 checkouts</a><a href="/darts-scorer.html">Free 301 &amp; 501 scorer</a><a href="/darts-checkout-chart.html">Printable checkout chart</a></nav>
</main>
<footer><span>Nearby &nbsp; ${link(near)} · ${link(also)}</span><a href="/counties.html">All 32 counties</a></footer>
<script type="module" src="/county.js"></script>
</body>
</html>
`
}
export function generate(){
  const pages=new Map(data.map(row=>[path(row[0]).slice(1),render(row)]))
  const card=data.map(([id,,,,,first,last])=>{
    const total=Number(first.slice(1))*(first[0]==='T'?3:1)+last*2
    return `<li data-id="${id}"><b>${total}</b><a href="${path(id)}#challenge">${names[id]}</a><span>${first} → D${last}</span><input type="checkbox" disabled aria-label="Completed ${names[id]}"></li>`
  }).join('\n')
  pages.set('darts-practice.html',read('darts-practice.html').replace(/<ol id="scorecard">[\s\S]*?<\/ol>/,'<ol id="scorecard">\n'+card+'\n</ol>'))
  const extra={0:'Belfast',8:'Belfast Newry',1:'Newry',19:'Drogheda',21:'Drogheda',24:'Athlone',29:'Athlone'}
  const provinces=['Connacht','Leinster','Munster','Ulster'].map(province=>{
    const counties=data.filter(row=>row[1]===province)
    return `<details><summary>${province} · ${counties.length}</summary>${counties.map(([id])=>link(id)).join('')}</details>`
  }).join('\n')
  pages.set('index.html',read('index.html').replace(/(<nav aria-label="County leagues by province">)[\s\S]*?<\/nav>/,(_,tag)=>tag+'\n'+provinces+'\n</nav>'))
  const nav=data.map(([id,province,places])=>link(id).replace('<a ',`<a data-region="${northern.has(id)?'ni':'roi'}" data-places="${province} ${places} ${extra[id]||''}" `)).join('\n')
  pages.set('counties.html',read('counties.html').replace(/(<nav aria-label="Choose a county">)[\s\S]*?<\/nav>/,(_,tag)=>tag+'\n'+nav+'\n</nav>'))
  const sitemap=read('sitemap.xml').replace(/^  <url><loc>https:\/\/ochecrew\.ie\/counties\/.*\n/gm,'')
  pages.set('sitemap.xml',sitemap.replace('</urlset>',names.map((_,id)=>'  <url><loc>'+origin+path(id)+'</loc></url>').join('\n')+'\n</urlset>'))
  return pages
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  mkdirSync(new URL('counties/',root),{recursive:true})
  for(const [name,html] of generate())writeFileSync(new URL(name,root),html)
}
