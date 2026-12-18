import {checkout} from '../score.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
export const rows=Array.from({length:169},(_,i)=>{
  const n=i+2
  return '<div><dt>'+n+'</dt><dd>'+(checkout(n)||'No finish')+'</dd></div>'
}).join('\n')
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const file=new URL('../darts-checkout-chart.html',import.meta.url)
  writeFileSync(file,readFileSync(file,'utf8').replace(/<dl id="routes">[\s\S]*?<\/dl>/,'<dl id="routes">\n'+rows+'\n</dl>'))
}
