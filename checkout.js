const points=document.getElementById('points')
const darts=document.getElementById('darts')
const numbers=Array.from({length:20},(_,i)=>20-i)
const doubles=numbers.map(n=>[2*n,'D'+n]).concat([[50,'Bull']])
const targets=[...numbers.map(n=>[3*n,'T'+n]),...numbers.map(n=>[n,'S'+n]),[25,'25'],...doubles]
const routes=new Map(doubles.map(([value,label])=>[value,[label]]))
for(let length=2;length<=3;length++){
  for(const [score,label] of targets){
    for(const [remaining,route] of routes){
      if(route.length===length-1&&!routes.has(score+remaining))
        routes.set(score+remaining,[label,...route])
    }
  }
}
function calculate(){
  const route=routes.get(points.valueAsNumber)
  document.getElementById('route').textContent=!points.validity.valid?'Enter a whole number from 2 to 501.':
    route&&route.length<=Number(darts.value)?route.join(' → '):'No finish with the darts left.'
}
points.oninput=darts.onchange=calculate
calculate()
