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
   const center=()=>{
     const box=card.getBoundingClientRect()
     const top=innerWidth<360?78:60
     const bottom=innerHeight-(version==='current'?137:192)
     const offset=box.height<bottom-top?(bottom-top-box.height)/2+top:bottom-box.height
     window.scrollBy({top:box.top-offset,behavior:'instant'})
   }
   // 새 항목이 긴 경우에도 아래 두 줄이 고정 영역 뒤에 남지 않게 한다.
   if(version!=='current')card.addEventListener('click',event=>{
      if(event.target.closest('[data-condition=options] .grid button:first-child'))setTimeout(()=>{
        const options=card.querySelector('fieldset>.flex')
        if(options && options.getBoundingClientRect().bottom>innerHeight-190)center()
      },280)
   })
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
   document.documentElement.dataset.conditionReady='yes'
 }
 show()
})()