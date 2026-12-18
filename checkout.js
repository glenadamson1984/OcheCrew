import {checkout} from './score.mjs'
const points=document.getElementById('points')
const darts=document.getElementById('darts')
const finish=document.getElementById('finish')
const recovery=document.getElementById('recovery')
for(let n=20;n>=1;n--)finish.add(new Option('D'+n,'D'+n))
finish.add(new Option('Bull','Bull'))
function calculate(){
  const left=points.valueAsNumber, count=Number(darts.value)
  const preferred=checkout(left,count,finish.value)
  const route=preferred||checkout(left,count)
  const note=[]
  if(finish.value&&!preferred&&route)note.push('No route to '+finish.value+' with these darts. Showing another finish.')
  if(count>1&&route){
    const first=route.split(' → ')[0]
    const single=first==='Bull'?25:/^[TD]/.test(first)?Number(first.slice(1)):0
    if(single){
      const rest=left-single
      const next=checkout(rest,count-1,finish.value)||checkout(rest,count-1)
      const target=single===25?'outer bull':'single '+single
      note.push('If you hit '+target+' instead of '+first+', '+(rest===1?'you bust.':rest+' remains. '+(next?'Try '+next+'.':'No finish this visit.')))
    }
  }
  const output=document.getElementById('route')
  output.textContent=!points.validity.valid?'Enter a whole number from 2 to 501.':route||'No finish with the darts left.'
  recovery.textContent=note.join(' ')
  recovery.hidden=!note.length
}
points.oninput=darts.onchange=finish.onchange=calculate
calculate()
