import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
const file=name=>new URL('../'+name,import.meta.url)
const read=name=>readFileSync(file(name),'utf8')
const origin='https://ochecrew.com/'
test('discovery files include public pages and exclude account and demo pages',()=>{
  assert.ok(read('robots.txt').includes('Sitemap: '+origin+'sitemap.xml'))
  const locations=[...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1])
  const titles=new Set()
  for(const name of ['index.html','counties.html','501.html','camera.html','guide.html','matches.html','player.html','planner.html','admin.html']){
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
  assert.equal(titles.size,5)
  assert.equal(locations.length,5)
  assert.match(read('index.html').split('</head>')[0],/<head>\s*<meta charset="utf-8">\s*<meta name="google-site-verification"/)
  assert.equal(JSON.parse(read('index.html').match(/application\/ld\+json">([\s\S]+?)<\/script>/)[1])['@graph'][0].url,origin)
})
test('guide chapters resolve and players can reach the guide from each stage',()=>{
  const guide=read('guide.html')
  for(const [,id] of guide.matchAll(/href="#([a-z]+)"/g))assert.ok(guide.includes('id="'+id+'"'))
  for(const name of ['index.html','player.html','matches.html'])assert.ok(read(name).includes('href="guide.html'))
})
test('each county link uses its stored profile index',()=>{
  const names=read('player.js').match(/const counties='([^']+)'/)[1].split('|')
  assert.equal(names.length,32)
  names.forEach((name,i)=>assert.ok(read('counties.html').includes('href="player.html?county='+i+'#register">'+name+'</a>')))
})
