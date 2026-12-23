// 오프라인 동작 미리보기. 브라우저의 실제 마이크와 클립보드를 사용하지 않는다.
window.SpeechRecognition=window.webkitSpeechRecognition=class {
  start(){this.onstart?.()} stop(){this.onend?.()} abort(){}
}
window.addEventListener('click',e=>{
 const label=e.target.closest('button')?.innerText.trim()
 if(['복사하기','반영하기'].includes(label)){
  e.preventDefault()
  e.stopImmediatePropagation()
 }
},true)
const params=new URLSearchParams(location.search)
const pause=ms=>new Promise(done=>setTimeout(done,ms))
async function jump(){
 const section=params.get('section')
 const press=label=>Array.from(document.querySelectorAll('button')).find(b=>b.innerText.trim()===label)?.click()
 await pause(200)
 if(!section||section==='home')return
 const entry={blank:'고객등록 양식',msg:'메시지로 입력',talk:'대화로 입력',photo:'사진으로 입력'}
 if(entry[section]){press(entry[section]);return}
 press('직접 입력')
 await pause(180)
 const count={first:0,type:3,money:4,location:5,date:6,conditions:7,any:7,review:9,share:9,saved:9,contact:8,memo:9,error:1}[section]||0
 for(let i=0;i<count;i++){
  press('다음');await pause(120)
  if(i===6&&section!=='conditions'){
    document.querySelector('[data-condition=parking] button:nth-child(2)')?.click()
    await pause(120)
  }
 }
 if(['review','share','saved'].includes(section)){
  press('입력 내용 확인');await pause(390)
  window.scrollTo({top:section==='review'?0:document.body.scrollHeight,behavior:'instant'})
  if(section!=='review'){press('고객등록하기');await pause(260)}
  if(section==='saved')press('등록하기')
 }
}
if(params.get('v')!=='current'){
 let bar
 new MutationObserver(()=>{
   const next=document.querySelector('[data-keyboard-bar]')
   if(next!==bar){bar=next;requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')))}
 }).observe(document.getElementById('root'),{subtree:true,childList:true})
}
jump()