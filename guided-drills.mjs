import {drills} from './virtual-calendar.mjs'

export function drillStep(id,attempts){
  const count=attempts.length
  if(count===10)return 'Session complete'
  if(id===2)return 'Score 60+ · Aim for '+(count<5?'20s':'19s')
  return drills[id].targets[Math.floor(count/2)]
}

export function updateAttempts(attempts,action){
  if(action==='undo')return attempts.slice(0,-1)
  if(attempts.length>=10||!['hit','miss'].includes(action))return attempts
  return [...attempts,action==='hit']
}

export function sessionScore(attempts){
  return attempts.length===10&&attempts.every(a=>typeof a==='boolean')?
    attempts.filter(Boolean).length:null
}

export function guide(root,id,initial,onChange,onFinish,label){
  let attempts=initial||[]
  const button=(action,title)=>`<button type="button" data-drill="${action}">${title}</button>`
  function render(){
    const score=sessionScore(attempts)
    root.innerHTML=`<div role="status">
      <strong>${drillStep(id,attempts)}</strong>
      <p>${score===null?'Attempt '+(attempts.length+1)+' of 10 · '+attempts.filter(Boolean).length+' successes':'Result · '+score+'/10'}</p>
      </div>
      <div class="marks" aria-label="Attempt history">${Array.from({length:10},(_,i)=>
        `<span aria-label="Attempt ${i+1} ${i>=attempts.length?'pending':attempts[i]?'hit':'miss'}">${i>=attempts.length?'·':attempts[i]?'✓':'×'}</span>`).join('')}</div>
      <div class="throw-buttons">${score===null?button('hit',id===2?'60 or more':'Hit')+button('miss',id===2?'Under 60':'Miss'):button('finish',label)}</div>
      ${attempts.length?button('undo','Undo last attempt'):''}`
  }
  root.onclick=e=>{
    const action=e.target.dataset.drill
    if(!action)return
    e.stopPropagation()
    if(action==='finish'){
      const score=sessionScore(attempts)
      if(score!==null)onFinish(score)
      return
    }
    attempts=updateAttempts(attempts,action)
    onChange(attempts)
    render()
    const focus=root.querySelector('[data-drill="'+action+'"]')||root.querySelector('button')
    focus.focus({preventScroll:true})
  }
  render()
}
