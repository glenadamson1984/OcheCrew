import {checkout} from './score.mjs'
const points=document.getElementById('points')
const darts=document.getElementById('darts')
function calculate(){
  const route=checkout(points.valueAsNumber,Number(darts.value))
  document.getElementById('route').textContent=!points.validity.valid?'Enter a whole number from 2 to 501.':
    route||'No finish with the darts left.'
}
points.oninput=darts.onchange=calculate
calculate()
