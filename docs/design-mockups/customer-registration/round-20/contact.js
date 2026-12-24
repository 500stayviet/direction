// 로컬 미리보기에서 기존 연락처 단계로 이동한다. 예시 값만 사용한다.
;(async()=>{
 const q=new URLSearchParams(location.search),ver=q.get('contact'),mode=q.get('sample')||'empty'
 const wait=t=>new Promise(ok=>setTimeout(ok,t))
 if(['A','B','C'].includes(ver))document.documentElement.dataset.contact=ver
 const find=sel=>document.querySelector(sel)
 const next=()=>[...document.querySelectorAll('[data-keyboard-bar] button')].find(b=>b.textContent.trim()==='다음')?.click()
 for(let i=0;i<300&&!document.documentElement.dataset.conditionReady;i++)await wait(80)
 next()
 for(let i=0;i<80&&!find('[data-flow-step=contact]');i++)await wait(60)
 const card=find('[data-flow-step=contact]')
 if(!card)return
 const [name,phone]=card.querySelectorAll('input')
 const sync=()=>{
   for(const field of [name,phone]){
      const label=field.closest('label')
      const invalid=field.className.includes('border-red-400')||field.getAttribute('aria-invalid')==='true'
      const done=field===name?field.value.trim().length>0:field.value.replace(/\D/g,'').length>=7
      label.dataset.status=invalid?'error':document.activeElement===field?'active':done?'done':'idle'
   }
 }
 const align=()=>{
   if(!card.hasAttribute('data-flow-current'))return
   const box=card.getBoundingClientRect()
   const low=Math.min(find('[data-keyboard-bar]')?.getBoundingClientRect().top||innerHeight,find('.aiasst-btn')?.getBoundingClientRect().top||innerHeight)-14
   const high=(find('header[data-alert-anchor]')?.getBoundingClientRect().bottom||54)+8
   const focused=card.contains(document.activeElement)?document.activeElement:null
   const region=box.height<=low-high?card:(focused?.closest('label')||phone.closest('label'))
   const frame=region.getBoundingClientRect()
   if(frame.bottom>low||frame.top<high)window.scrollBy({top:frame.bottom>low?frame.bottom-low:frame.top-high,behavior:'instant'})
 }
 let timer
 const follow=()=>{clearTimeout(timer);timer=setTimeout(align,280)}
 for(const event of ['focusin','focusout','input','change'])card.addEventListener(event,()=>{requestAnimationFrame(sync);if(ver!=='current'&&event==='focusin')follow()})
 new MutationObserver(sync).observe(card,{attributes:true,attributeFilter:['class','aria-invalid'],subtree:true,childList:true})
 if(ver!=='current'){window.addEventListener('resize',follow);window.visualViewport?.addEventListener('resize',follow)}
 await wait(650)
 const fill=async(field,value)=>{
    field.focus({preventScroll:true})
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,value)
    field.dispatchEvent(new Event('input',{bubbles:true}));await wait(100)
 }
 if(mode==='name')name.focus({preventScroll:true})
 if(['partial','done','duplicate'].includes(mode)){await fill(name,'홍길동');name.blur()}
 if(mode==='partial')await fill(phone,'0100000')
 if(['done','duplicate','phone'].includes(mode)){await fill(phone,'01000001234');phone.blur()}
 if(mode==='error'){next();await wait(400)}
 sync();await wait(300);align();document.documentElement.dataset.contactReady='yes'
})()
