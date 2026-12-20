import test from 'node:test'
import assert from 'node:assert/strict'
import {phoneCode} from '../phone-camera.mjs'
import {fixtureUrl,fixtureFromHash} from '../calendar.mjs'
import {qrcode} from '../vendor/qrcode.mjs'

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
