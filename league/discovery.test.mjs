import test from 'node:test'
import {generate} from '../scripts/counties.mjs'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
const file=name=>new URL('../'+name,import.meta.url)
const read=name=>readFileSync(file(name),'utf8')
const origin='https://ochecrew.ie/'
test('discovery files include public pages and exclude account and demo pages',()=>{
  assert.ok(read('robots.txt').includes('Sitemap: '+origin+'sitemap.xml'))
  const locations=[...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1])
  const titles=new Set()
  for(const name of ['index.html','dartboard-height-and-distance.html','darts-average-calculator.html','darts-scorer.html','darts-practice.html','darts-checkout-chart.html','counties.html','501.html','camera.html','guide.html','matches.html','player.html','planner.html','admin.html']){
    const body=read(name)
    const url=origin+(name==='index.html'?'':name)
    const privatePage=['player.html','matches.html','planner.html','admin.html'].includes(name)
    assert.equal(body.includes('content="noindex"'),privatePage)
    assert.equal(locations.includes(url),!privatePage)
    if(privatePage)continue
    assert.ok(body.includes('rel="canonical" href="'+url+'"'))
    assert.ok(body.includes('property="og:url" content="'+url+'"'))
    assert.match(body,/<meta name="description" content="[^"]+"/)
    titles.add(body.match(/<title>(.+?)<\/title>/)[1])
    for(const [,target] of body.matchAll(/(?:href|src)="\/?([\w.-]+\.[a-z]+)(?:[#?][^"]*)?"/g))
      assert.ok(existsSync(file(target)),target)
  }
  assert.equal(titles.size,10)
  assert.ok(locations.includes(origin+'membership.html'))
  assert.equal(new Set(locations).size,43)
  assert.equal(locations.length,43)
  assert.match(read('index.html').split('</head>')[0],/<head>\s*<meta charset="utf-8">\s*<meta name="google-site-verification"/)
  assert.equal(JSON.parse(read('index.html').match(/application\/ld\+json">([\s\S]+?)<\/script>/)[1])['@graph'][0].url,origin)
})
test('pilot upgrade opens a dated notice without a payment form or checkout',()=>{
  const page=read('membership.html')
  assert.match(page,/<section class="plan" id="pro">/)
  assert.match(page,/href="player.html#membership"/)
  assert.match(page,/if\(state.available\)/)
  assert.doesNotMatch(page,/<form\b|checkout\.stripe|buy\.stripe|api\/stripe/i)
  assert.ok(read('membership.mjs').includes('membership.html#pro'))
})
test('every sitemap page is reachable in two links from home without scripts',()=>{
  const pages=new Set([...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]))
  const reached=new Set([origin])
  for(let depth=0;depth<2;depth++){
    for(const url of [...reached]){
      const html=read(url.slice(origin.length)||'index.html').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'')
      for(const [,href] of html.matchAll(/<a\s[^>]*?href="([^"]+)"/g)){
        const target=new URL(href,url)
        target.hash=''
        if(pages.has(target.href))reached.add(target.href)
      }
    }
  }
  assert.deepEqual([...pages].filter(url=>!reached.has(url)),[])
})
test('guide chapters resolve and players can reach the guide from each stage',()=>{
  const guide=read('guide.html')
  for(const [,id] of guide.matchAll(/href="#([a-z]+)"/g))assert.ok(guide.includes('id="'+id+'"'))
  for(const name of ['index.html','player.html','matches.html'])assert.ok(read(name).includes('href="guide.html'))
})
test('each county page is discoverable, links to its stored profile index and offers a distinct checkout',()=>{
  const names=read('player.js').match(/const counties='([^']+)'/)[1].split('|')
  assert.equal(names.length,32)
  const paths=[...read('counties.html').matchAll(/href="\/(counties\/[a-z-]+\.html)">([^<]+)</g)]
  assert.equal(paths.length,32)
  const scores=new Set(),titles=new Set(),descriptions=new Set()
  paths.forEach(([,path,name],i)=>{
    assert.equal(name,names[i])
    const page=read(path),url=origin+path
    assert.ok(page.includes('href="/player.html?county='+i+'#register"'))
    assert.ok(page.includes('rel="canonical" href="'+url+'"'))
    assert.ok(page.includes('property="og:url" content="'+url+'"'))
    assert.ok(read('sitemap.xml').includes('<loc>'+url+'</loc>'))
    assert.ok(!page.includes('noindex')&&!page.includes('firebase'))
    assert.equal(JSON.parse(page.match(/application\/ld\+json">(.+?)<\/script>/)[1]).itemListElement.at(-1).item,url)
    for(const [,target] of page.matchAll(/(?:href|src)="\/([\w./-]+)(?:[#?][^"]*)?"/g))assert.ok(existsSync(file(target)),target)
    titles.add(page.match(/<title>(.+?)<\/title>/)[1])
    descriptions.add(page.match(/name="description" content="([^"]+)"/)[1])
    const [,type,n,last]=page.match(/(Single|Treble) (\d+) <b>2<\/b> Double (\d+)/)
    assert.ok(+n>=1&&+n<=20&&+last>=1&&+last<=20)
    const total=+n*(type==='Single'?1:3)+2*last
    assert.equal(total,i+41)
    const target=(type==='Single'?'S':'T')+n+' → D'+last
    assert.ok(read('darts-practice.html').includes(`data-id="${i}"><b>${total}</b><a href="/${path}#challenge">${name}</a><span>${target}</span>`))
    assert.ok(page.includes('href="/darts-practice.html"'))
    assert.ok(page.includes('Finish '+total+' in two darts'))
    scores.add(total)
  })
  for(const set of [scores,titles,descriptions])assert.equal(set.size,32)
})
test('homepage and social descriptions use all-Ireland branding',()=>{
  const home=read('index.html')
  assert.ok(home.includes('OcheCrew · All-Ireland Darts'))
  assert.ok(home.includes('Search by town or browse all 32 counties'))
  for(const tag of ['name="description"','property="og:description"'])
    assert.ok(home.split('\n').some(line=>line.includes(tag)&&line.includes('across all 32 counties of Ireland')))
})
test('homepage directly links all counties once and the six Northern Ireland counties are identifiable',()=>{
  const directory=read('counties.html')
  const home=read('index.html')
  const paths=html=>[...html.matchAll(/href="(\/counties\/[a-z-]+\.html)"/g)].map(m=>m[1]).sort()
  assert.deepEqual(paths(home),paths(directory))
  const northern=[...directory.matchAll(/data-region="ni"[^>]*>([^<]+)/g)].map(m=>m[1])
  assert.deepEqual(northern,['Antrim','Armagh','Derry/Londonderry','Down','Fermanagh','Tyrone'])
  assert.equal(directory.match(/data-region="roi"/g).length,26)
})
test('published county files match the generator',()=>{
  for(const [name,html] of generate())assert.equal(read(name).replaceAll('\r',''),html,name)
})

import {rows} from '../scripts/chart.mjs'
test('public checkout chart stays in sync with match finishes',()=>{
  assert.ok(read('darts-checkout-chart.html').includes(rows))
  assert.equal(rows.split('\n').length,169)
  assert.equal(rows.split('No finish').length-1,7)
})
