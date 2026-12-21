import test from 'node:test'
import assert from 'node:assert/strict'
import {phoneCode} from '../phone-camera.mjs'
import {fixtureUrl,fixtureFromHash,pairFromHash,updateSignInLinks} from '../calendar.mjs'
import {qrcode} from '../vendor/qrcode.mjs'

test('weekly pairing links survive sign-in without becoming booked fixtures',()=>{
  const link={},nav={}
  const hash='#pair=island_2026-12-21_2'
  assert.equal(pairFromHash(hash),'island_2026-12-21_2')
  assert.equal(fixtureFromHash(hash),null)
  for(const signedIn of [true,false]){
    updateSignInLinks(hash,signedIn,link,nav)
    assert.equal(nav.href,'player.html'+hash)
    assert.equal(link.href,nav.href)
  }
  assert.match(link.textContent,/weekly pairing/)
  for(const invalid of ['#pair=','#pair='+('a'.repeat(46)),'#pair=a&b','#pair=a#fixture=other','#pair=../']){
    updateSignInLinks(invalid,false,link,nav)
    assert.equal(nav.href,'player.html')
    assert.equal(link.href,nav.href)
  }
})

test('a reused phone tab updates both sign-in links and forgets stale fixture IDs',()=>{
  const link={},nav={}
  for(const hash of ['#fixture=wk_first','#fixture=wk_second','#weekly','#fixture=bad&token=private','']){
    updateSignInLinks(hash,false,link,nav)
    const valid=hash.startsWith('#fixture=wk_')
    assert.equal(link.href,'player.html'+(valid?hash:''))
    assert.equal(nav.href,link.href)
    assert.match(link.textContent,valid?/open this match/:/view your fixtures/)
  }
  updateSignInLinks('#fixture=abc',true,link,nav)
  assert.match(link.textContent,/Open player area/)
  assert.equal(nav.href,'player.html#fixture=abc')
})

test('phone shortcut encodes only the canonical authenticated fixture link',()=>{
  for(const id of ['wk_island_2026-12-21_1','bo3_abcdefghijklmnopqrst_2','A'.repeat(48)]){
    const actual=phoneCode(id)
    assert.equal(fixtureUrl(id),'https://ochecrew.ie/matches.html#fixture='+id)
    assert.equal(fixtureFromHash(new URL(fixtureUrl(id)).hash),id)
    const expected=qrcode(0,'M')
    expected.addData('https://ochecrew.ie/matches.html#fixture='+id,'Byte')
    expected.make()
    assert.equal(actual.getModuleCount(),expected.getModuleCount())
    for(let y=0;y<actual.getModuleCount();y++)for(let x=0;x<actual.getModuleCount();x++)
      assert.equal(actual.isDark(y,x),expected.isDark(y,x))
  }
  for(const id of [null,undefined,'','A'.repeat(49),'a&token=private','https://example.org','a#b']){
    assert.throws(()=>phoneCode(id))
    assert.throws(()=>fixtureUrl(id))
  }
})
