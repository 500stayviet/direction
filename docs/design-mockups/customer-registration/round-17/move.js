// 시안에서만 날짜별 상태를 표시한다. 날짜와 선택 이벤트는 기존 양식을 사용한다.
(() => {
 const q = new URLSearchParams(location.search)
 const variant = q.get('move')
 if (['A','B','C','AB'].includes(variant)) {
   document.documentElement.dataset.move = variant
   const css = document.createElement('link')
   css.rel='stylesheet'
   css.href='../round-17/move.css'
   document.head.append(css)
 }
 const card = () => document.querySelector('[data-flow-step=moveIn]')
 const trigger = '.space-y-1>.space-y-1>button'
 function sync() {
   const frame = card()
   if(!frame || variant==='current')return
   const btn=frame.querySelector(trigger)
   if(btn){
     const label=btn.textContent.trim()
     const filled=label.includes('년')
     btn.dataset.state=filled?'done':'idle'
     const split=label.split(' ~ ')
     if (variant==='B' && split.length===2) {
       btn.dataset.left=filled?split[0]:'기간 선택'
       btn.dataset.right=filled?split[1]:'(시작일 ~ 종료일)'
       btn.dataset.range=filled?'yes':'empty'
     } else delete btn.dataset.range
   }
   frame.querySelectorAll('.fixed .mb-3.grid>button').forEach(b=>{
     b.dataset.chosen=String(b.lastElementChild.textContent.includes('년'))
   })
 }
 new MutationObserver(sync).observe(document.querySelector('#root'),{childList:true,subtree:true,characterData:true})
 sync()
 const pause = ms=>new Promise(ok=>setTimeout(ok,ms))
 async function preview(){
   for(let i=0;i<120&&!card();i++)await pause(80)
   if(!card())return
   await pause(625)
   const frame=card()
   const align=()=>frame.scrollIntoView({block:'center',behavior:'instant'})
   align()
   const mode=q.get('when')
   if(!mode)return
   const press=async(t,delay=240)=>{
     const button=[...frame.querySelectorAll('button')].find(b=>b.innerText.trim()===t)
     button?.click()
     await pause(delay)
   }
   if(mode==='off'||mode==='single'){
     const toggle=frame.querySelector(mode==='off'?'label:first-child input':'label:last-child input')
     toggle?.click()
     await pause(570);align()
     if(mode==='off')return
   }
   frame.querySelector(trigger)?.click()
   await pause(220)
   if(mode==='start')return
   await press('›')
   await press('12',540)
   if(mode==='single'){await press('선택하기',590);align();return}
   if(mode==='from')return
   await press('21')
   if(mode==='done'){await press('선택 완료',590);align()}
 }
 preview()
})()
