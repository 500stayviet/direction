// 등록 6/8 미리보기. 현행은 원래 양식, A/B/C는 기존 시안의 Card와 Badge를 사용한다.
(() => {
 const query=new URLSearchParams(location.search)
 const version=query.get('cond')
 if(['A','B','C'].includes(version)){
   document.documentElement.dataset.conditions=version
   const css=document.createElement('link')
   css.rel='stylesheet'
   css.href='../round-18/conditions.css'
   document.head.append(css)
 }
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 const find=()=>document.querySelector('[data-flow-step="conditions"]')
 async function show(){
   for(let i=0;i<180&&!find();i++)await pause(80)
   const card=find()
   if(!card)return
   await pause(830)
   const state=query.get('state')||'first'
   const choose=async(id,text)=>{
     const buttons=card.querySelectorAll('[data-condition="'+id+'"] button')
     const btn=[...buttons].find(b=>b.textContent.trim()===text)
     if(btn){btn.click();await pause(155)}
   }
   // 짧은 화면에서는 마지막 질문까지 스크롤하고, 답을 지우면 다시 열린 질문을 보여 준다.
   const limits=()=>{
     const bottomOfHeader=document.querySelector('header[data-alert-anchor]')?.getBoundingClientRect().bottom||54
     const bar=document.querySelector('[data-keyboard-bar]')?.getBoundingClientRect().top||innerHeight-128
     const assistant=document.querySelector('.aiasst-btn')?.getBoundingClientRect().top||bar
     return {top:bottomOfHeader+10,bottom:Math.min(bar,assistant)-14}
   }
   const center=()=>{
     const box=card.getBoundingClientRect()
     const {top,bottom}=limits()
     const offset=box.height<bottom-top?(bottom-top-box.height)/2+top:bottom-box.height
     window.scrollBy({top:box.top-offset,behavior:'instant'})
   }
   let timer
   const follow=()=>{
     clearTimeout(timer)
     timer=setTimeout(()=>{
       if(!card.hasAttribute('data-flow-current'))return
       const row=card.querySelector('[data-condition]:last-child')
       if(!row)return
       const box=row.getBoundingClientRect()
       const {top,bottom}=limits()
       if(box.bottom>bottom||box.top<top)center()
     },360)
   }
   if(state!=='first'){
     await choose('loan','필요')
     if(state!=='second'){
       await choose('insurance','무관')
       await choose('parking','필요')
       if(state!=='progress'){
         await choose('elevator','무관')
         if(state==='none')await choose('options','무관')
         if(['open','selected','all'].includes(state)){
            await choose('options','필요')
            if(state!=='open'){
             for(const b of card.querySelectorAll('button[aria-pressed]')){
               if(state==='all'||['에어컨','세탁기'].includes(b.textContent)) {b.click();await pause(45)}
             }
            }
         }
       }
     }
   }
   await pause(510)
   if(state!=='none')center()
   if(version!=='current'){
     card.addEventListener('click',event=>{
       if(event.target.closest('[data-condition] .grid button'))follow()
     })
     window.addEventListener('resize',follow)
   }
   document.documentElement.dataset.conditionReady='yes'
 }
 show()
})()