import {resolveAgendaKind,SCHEDULE_KINDS,SCHEDULE_LABEL} from "./scheduleAgenda";

const ORDINALS=["첫","두","세","네","다섯","여섯"];
/** 낭독은 서수 문장으로, 사용자의 'N번' 답변과 구분한다. */
export function agendaVoiceMenu(question:string):string {
 return question+" "+SCHEDULE_KINDS.map((kind,i)=>`${ORDINALS[i]} 번째는 ${SCHEDULE_LABEL[kind]}입니다.`).join(" ")+" 원하는 번호나 일정 이름을 말씀해 주세요.";
}
const isAgendaMenuPrompt=(prompt:string)=>prompt.includes(`첫 번째는 ${SCHEDULE_LABEL.visit}`);
/** 낭독 보기 문장이나 여러 보기가 이어진 인식 결과. 시간과 무관하게 선택으로 쓰지 않는다. */
export function isAgendaMenuEcho(text:string):boolean {
 const v=normalizeSpeech(text);
 if(/[1-6]번째는/.test(v))return true;
 if(resolveAgendaKind(text))return false;
 const labels=SCHEDULE_KINDS.filter(kind=>v.includes(normalizeSpeech(SCHEDULE_LABEL[kind]))).length;
 return labels>=2||(v.match(/[1-6]번째/g)?.length??0)>=2;
}
/** 낭독 문장에 없는 형태의 번호·이름 답변. 낭독과 겹쳐도 사용자 선택으로 받는다. */
function isAgendaDirectAnswer(text:string):boolean {
 const normalized=normalizeSpeech(text);
 const selected=resolveAgendaKind(text);
 if(!selected||normalized.includes("번째"))return false;
 // 낭독에서 잘린 '잔금일정입니다'는 기존 필터로 보내되, '3번입니다'와 추가 내용은 허용한다.
 return !normalized.endsWith("입니다")||/^[1-6](?:번)?입니다$/.test(normalized)||!!selected.remainder;
}
export function agendaVoiceCommand(text:string):"back"|"restart"|"cancel"|"direct"|"pauseSpeech"|"resumeSpeech"|null {
 const v=text.trim().replace(/[.,!?。！？]/g,"").replace(/\s+/g,"");
 if(/^(?:일시정지|낭독일시정지|읽기일시정지)(?:해(?:줘|주세요))?$/.test(v))return "pauseSpeech";
 if(/^(?:재생|다시읽기|이어읽기|계속읽기|계속읽어|이어서읽어)(?:해(?:줘|주세요))?$/.test(v))return "resumeSpeech";
 if(/^(?:직접입력|직접입력으로변경|키보드입력)$/.test(v))return "direct";
 if(/^(?:취소(?:해(?:줘|주세요))?|(?:작업|일정|등록|작성)취소(?:해(?:줘|주세요))?|그만(?:할게|해줘)?|저장(?:안해|안할게|하지마|하지마세요))$/.test(v))return "cancel";
 if(/^(?:처음부터|처음으로|처음부터다시|일정다시시작|다시시작)$/.test(v))return "restart";
 if(/^(?:다시|뒤로|뒤로가|뒤로가기|뒤로가줘|이전|이전질문|이전단계|이전으로|다시입력|다시말할게|다시말할래|다시할게|잘못말했어|잘못말했어요)$/.test(v))return "back";
 return null;
}
/** 짧은 낭독 단위: 현재 읽는 보기와 다음 보기를 구분해 중간 번호 답변을 받는다. */
export function agendaSpeechChunks(text:string):string[]{
 return text.match(/[^.!?\n。！？]+[.!?。！？]*/g)?.map(v=>v.trim()).filter(Boolean)??[text];
}
function normalizeSpeech(text:string):string {
 return text.toLowerCase().replace(/(첫|두|세|네|다섯|여섯)\s*번/g,(_,n)=>String(ORDINALS.indexOf(n)+1)+"번").replace(/([일이삼사오육])\s*번/g,(_,n)=>String("일이삼사오육".indexOf(n)+1)+"번").replace(/[^가-힣a-z0-9]/g,"");
}
/** 음성 API는 발화자의 신원을 제공하지 않는다. 현재/직전 TTS와 같거나 유사한 결과는 보수적으로 버린다. */
export function isAgendaSpeechEcho(text:string,spoken:readonly string[],fullPrompt=""):boolean {
 const v=normalizeSpeech(text);if(!v)return true;
 const prompts=spoken.map(normalizeSpeech).filter(Boolean);
 if(prompts.some(p=>p.includes(v)||(p.length>=6&&v.includes(p))))return true;
 // 문장이 길면 앱 낭독의 여러 단위가 한꺼번에 인식된 경우도 막는다.
 const full=normalizeSpeech(fullPrompt);
 // 저장/별도 일정 추가 안내의 짧은 긍정·명령은 스피커 소리와 구분하기 어렵다. 명시적으로 다른 표현을 받거나 낭독 종료 뒤 확인한다.
 if(/저장|합치기|추가/.test(full+prompts.join(""))&&/^(?:네|예|응|맞아|맞아요|저장|확정|등록|합치기|추가|추가하기|1번)$/.test(v))return true;
 if(v.length>=8&&full.includes(v))return true;
 if(v.length>=7){
  const grams=Array.from({length:v.length-1},(_,i)=>v.slice(i,i+2));
  if([...prompts,...(full?[full]:[])].some(p=>grams.filter(g=>p.includes(g)).length/grams.length>=0.86))return true;
 }
 return false;
}
export const AGENDA_ECHO_TAIL_MS=1800;
/** 질문 원문만 남기고 나중에 실제 답으로 말할 수 있는 보기·예시를 제외한다. */
export function agendaInstructionParts(prompt:string):string[]{
 if(prompt.includes("등록하시겠습니까"))return [normalizeSpeech("등록하시겠습니까")];
 const question=prompt.split(/\s*예를 들면[,，:]?\s*/)[0].split(/\s*첫 번째는\s*/)[0];
 return [...new Set([question,...agendaSpeechChunks(question)].map(normalizeSpeech).filter(p=>p.length>=3))];
}
/** 두 질문의 일부가 이어진 음성 인식 결과도 자체 안내로 판정한다.
 * 3글자 이상 연속 부분을 두 개 이상 연결해 전체 문장이 설명되는 경우만 차단한다.
 * 날짜/보기/예시 자체는 질문 참조에서 제외하여 조용해진 후 실제 재답변 가능.
 */
export function isAgendaInstructionEcho(text:string,prompts:readonly string[]):boolean{
 const value=normalizeSpeech(text);if(value.length<6)return false;
 const parts=[...new Set(prompts.flatMap(agendaInstructionParts))];
 if(parts.some(p=>p===value))return true;
 // 단일 질문의 긴 일부나 여러 질문이 이어진 전적인 복사는 답변이 아니다.
 if(parts.some(p=>p.includes(value)))return true;
 if(value.length>120)return false;
 const covered=new Uint8Array(value.length+1);covered[0]=1;
 for(let i=0;i<value.length;i++){
  if(!covered[i])continue;
  for(let j=i+3;j<=value.length;j++){
   if(parts.some(p=>p.includes(value.slice(i,j))))covered[j]=1;
  }
 }
 return covered[value.length]===1;
}
export type AgendaRecognition={
 lang:string;interimResults:boolean;continuous?:boolean;
 onresult:((e:{resultIndex?:number;results:ArrayLike<ArrayLike<{transcript:string}>&{isFinal?:boolean}>})=>void)|null;
 onstart?:(()=>void)|null;onspeechstart?:(()=>void)|null;onend:(()=>void)|null;onerror:((e:{error?:string})=>void)|null;
 start:()=>void;abort:()=>void;
};
export type AgendaVoiceState={active:boolean;enabled:boolean;reading:boolean;paused:boolean;listening:boolean;meterAllowed:boolean;output:boolean;consent:boolean;error:string};
export const EMPTY_AGENDA_VOICE:AgendaVoiceState={active:false,enabled:false,reading:false,paused:false,listening:false,meterAllowed:false,output:true,consent:false,error:""};
export type AgendaSpeechPlayback={cancel:()=>void;pause:()=>void;resume:()=>void};
/** 브라우저 낭독 어댑터: native pause/resume 우선, 미지원 시 현재 문장만 다시 재생한다. */
export function createAgendaSpeechPlayback(synth:SpeechSynthesis,Utterance:typeof SpeechSynthesisUtterance,text:string,done:()=>void,onChunk:(text:string)=>void):AgendaSpeechPlayback {
 const chunks=agendaSpeechChunks(text);let current:SpeechSynthesisUtterance|null=null,index=0,cancelled=false,paused=false,nativePause=false;
 const clearCurrent=()=>{if(current){current.onend=null;current.onerror=null;current=null;}};
 const releaseNativePause=()=>{if(synth.paused&&typeof synth.resume==="function")synth.resume();};
 const fallback=()=>{if(current){index=Math.max(0,index-1);clearCurrent();}nativePause=false;synth.cancel();releaseNativePause();};
 const next=()=>{
  if(cancelled||paused)return;
  if(index>=chunks.length){done();return;}
  const value=chunks[index++];onChunk(value);
  const u=new Utterance(value);current=u;u.lang="ko-KR";u.rate=1;
  u.onend=()=>{if(current===u&&!cancelled){clearCurrent();nativePause=false;next();}};
  u.onerror=()=>{if(current===u&&!cancelled){if(paused){fallback();return;}clearCurrent();cancelled=true;done();}};
  synth.speak(u);
 };
 next();
 return {
  cancel:()=>{cancelled=true;clearCurrent();synth.cancel();releaseNativePause();},
  pause:()=>{
   if(cancelled||paused)return;paused=true;
   if(typeof synth.pause==="function"&&typeof synth.resume==="function"){
    try{synth.pause();nativePause=synth.paused===true;}catch{nativePause=false;}
   }
   if(!nativePause)fallback();
  },
  resume:()=>{
   if(cancelled||!paused)return;paused=false;
   if(nativePause&&current){try{synth.resume();if(!synth.paused){nativePause=false;return;}}catch{/* 문장 단위 재생 */}fallback();}
   else {nativePause=false;releaseNativePause();}
   next();
  },
 };
}
type Env={
 supportsRecognition:()=>boolean;
 recognition:()=>AgendaRecognition;
 speak:(text:string,done:()=>void,chunk:(text:string)=>void)=>AgendaSpeechPlayback;
 permitted:()=>boolean;
 onState:(state:AgendaVoiceState)=>void;
 onTranscript:(text:string)=>void;
 schedule:(fn:()=>void,ms:number)=>()=>void;
 now?:()=>number;
};
/** 실제 인식은 TTS/AI 중에도 유지. 사용자 응답만 대화 진행에 반영하고 오래된 이벤트는 폐기한다. */
export function createAgendaVoiceSession(env:Env){
 let state={...EMPTY_AGENDA_VOICE},awaiting=false,visible=true,busy=false,opening:string|null=null;
 let rec:AgendaRecognition|null=null,stopTimer:(()=>void)|null=null,playback:AgendaSpeechPlayback|null=null,watchdog:(()=>void)|null=null,version=0,retries=0;
 let meterBlocked=false;let previousPrompts:string[]=[];let lastSpeechEnd=-Infinity;let lastPrompt="";
 let currentChunk="",fullPrompt="",recent:{text:string;until:number}[]=[],spokenChunks:string[]=[];
 const now=env.now??Date.now;
 const set=(patch:Partial<AgendaVoiceState>)=>{state={...state,...patch};env.onState(state);};
 const clearTimer=()=>{stopTimer?.();stopTimer=null;};
 const remember=()=>{recent=recent.filter(p=>p.until>now());if(currentChunk)recent.push({text:currentChunk,until:now()+10000});currentChunk="";lastSpeechEnd=now();};
 const stopRecognition=()=>{clearTimer();const current=rec;rec=null;if(current){try{current.abort();}catch{/* 이미 종료 */}}if(state.listening)set({listening:false});};
 const cancelSpeech=()=>{
  version++;watchdog?.();watchdog=null;const stop=playback;playback=null;if(stop||currentChunk||state.reading)remember();
  try{stop?.cancel();}catch{/* 이미 종료 */}if(state.reading||state.paused)set({reading:false,paused:false});
 };
 const eligible=()=>state.active&&state.enabled&&visible&&!state.consent;
 const queue=(ms=0)=>{clearTimer();if(!eligible()||rec)return;stopTimer=env.schedule(()=>{stopTimer=null;if(eligible()&&!rec)startRecognition();},ms);};
 const fail=(message:string)=>{stopRecognition();cancelSpeech();set({enabled:false,meterAllowed:false,error:message});};
 function startRecognition(){
  if(!eligible()||rec)return;
  if(!env.supportsRecognition()){fail("이 기기는 음성 입력을 지원하지 않습니다. 키보드로 입력해 주세요.");return;}
  if(!env.permitted()){set({enabled:false,meterAllowed:false,consent:true});return;}
  try{
   const current=env.recognition();rec=current;current.lang="ko-KR";current.interimResults=true;current.continuous=true;
   let lastFinal=-1,beganDuringEcho=false;
   current.onspeechstart=()=>{if(rec===current)beganDuringEcho=state.reading||now()-lastSpeechEnd<AGENDA_ECHO_TAIL_MS;};
   current.onstart=()=>{if(rec===current&&eligible())set({listening:true,meterAllowed:!meterBlocked,error:""});};
   current.onresult=e=>{
    if(rec!==current||!eligible())return;
    const start=e.resultIndex??0,answers:string[]=[];
    for(let i=start;i<e.results.length;i++){
     if(e.resultIndex!==undefined&&i<=lastFinal)continue;
     const result=e.results[i];const final=result?.isFinal!==false;
     if(final&&e.resultIndex!==undefined)lastFinal=i;
     const text=result?.[0]?.transcript?.trim();if(!text)continue;
     const normalized=normalizeSpeech(text);
     const control=agendaVoiceCommand(text);
     if((!awaiting||busy)&&!control)continue;
     // 안내 원문 및 여러 질문을 합친 자기음성은 시간과 무관하게 차단한다.
     if(normalized===normalizeSpeech(fullPrompt)||previousPrompts.some(p=>normalizeSpeech(p)===normalized&&normalized.length>=6)||isAgendaInstructionEcho(text,[...previousPrompts,fullPrompt]))continue;
     // 아직 읽지 않은 예시/선택지는 차단하지 않는다. 실제 낭독한 문장만 잔향 구간에서 비교한다.
     const echoChunks=[currentChunk,...(state.reading?spokenChunks:[]),...recent.filter(p=>p.until>now()).map(p=>p.text)];
     const echoWindow=state.reading||now()-lastSpeechEnd<AGENDA_ECHO_TAIL_MS||beganDuringEcho;
     // 보기 선택 단계만 번호·이름을 특별 처리한다. 동일하게 전사된 스피커 소리는 구별할 수 없다.
     const menu=isAgendaMenuPrompt(lastPrompt);
     if(menu&&isAgendaMenuEcho(text))continue;
     if(!(menu&&isAgendaDirectAnswer(text))&&echoWindow&&isAgendaSpeechEcho(text,echoChunks))continue;
     if(!final){
      // 중간 결과는 TTS의 빠른 끼어들기 판단에만 사용한다. 업무값으로 절대 제출하지 않는다.
      if(state.reading&&(normalized.length>=3||/^[1-6]번?$/.test(normalized)||control))cancelSpeech();
      continue;
     }
     if(agendaVoiceCommand(text)){answers.length=0;answers.push(text);break;}
     answers.push(text);
    }
    if(Array.from({length:e.results.length-start},(_,i)=>e.results[start+i]).some(r=>r?.isFinal!==false))beganDuringEcho=false;
    if(!answers.length)return;
    const command=agendaVoiceCommand(answers.join(" "));
    if(command==="pauseSpeech"){pauseReading();return;}
    if(command==="resumeSpeech"){resumeReading();return;}
    retries=0;pause();env.onTranscript(answers.join(" "));
   };
   current.onend=()=>{if(rec!==current)return;rec=null;set({listening:false});queue(350);};
   current.onerror=e=>{
    if(rec!==current)return;
    const reason=e?.error??"unknown";stopRecognition();
    if(reason==="no-speech"){queue(350);return;}
    // 일부 모바일에서 보조 분석 스트림과 ASR 마이크가 경합하면 파형보다 인식을 우선한다.
    if(reason==="audio-capture"&&!meterBlocked){meterBlocked=true;set({meterAllowed:false});queue(400);return;}
    if((reason==="network"||reason==="aborted")&&retries++<2){queue(1200*retries);return;}
    fail(reason==="not-allowed"||reason==="service-not-allowed"?"마이크 권한을 허용한 뒤 다시 시도해 주세요.":"음성 인식을 계속할 수 없습니다. 마이크를 다시 켜거나 직접 입력해 주세요.");
   };
   set({listening:false,error:""});current.start();
  }catch{stopRecognition();if(retries++<2)queue(1000*retries);else fail("마이크를 열지 못했습니다. 다시 시도해 주세요.");}
 }
 function pause(){awaiting=false;cancelSpeech();queue();}
 function speak(text:string){
  cancelSpeech();stopRecognition();awaiting=true;lastPrompt=text;
  if(!state.active)return;
  // ASR start를 발화 시작보다 먼저 요청한다. 기기에서 실제 인식 시작은 비동기일 수 있다.
  if(eligible())startRecognition();
  if(!state.output||!visible)return;
  const token=++version;previousPrompts=[...previousPrompts,fullPrompt].filter(Boolean).slice(-12);fullPrompt=text;spokenChunks=[];set({reading:true,paused:false});
  const chunk=(value:string)=>{if(version!==token)return;remember();currentChunk=value;spokenChunks.push(value);};
  const done=()=>{if(version!==token)return;version++;watchdog?.();watchdog=null;playback=null;remember();set({reading:false,paused:false});queue();};
  try{
   // 구형/테스트 어댑터에서도 발화 전체를 초기 echo 대상으로 사용.
   currentChunk=text;
   const cancel=env.speak(text,done,value=>{if(currentChunk===text)currentChunk="";chunk(value);});
   if(version===token){playback=cancel;armWatchdog(token);}
  }catch{done();}
 }
 function armWatchdog(token=version){
  watchdog?.();watchdog=env.schedule(()=>{if(version!==token||state.paused)return;cancelSpeech();queue();},Math.min(90000,Math.max(10000,fullPrompt.length*260)));
 }
 function pauseReading(){
  // 안내 종료 뒤에도 동일 버튼으로 현재 질문을 다시 재생할 수 있게 한다.
  if(!state.active||!awaiting||state.paused||!lastPrompt)return;
  cancelSpeech();stopRecognition();
  set({reading:false,paused:true});queue();
 }
 function resumeReading(){
  if(!state.paused||!state.active||!visible||!awaiting||!lastPrompt)return;
  // 재생은 항상 같은 질문의 처음부터. 이전 ASR 결과는 세대 교체로 폐기한다.
  speak(lastPrompt);
 }
 function enter(prompt:string){
  leave();awaiting=true;opening=prompt;retries=0;
  const supported=env.supportsRecognition(),permitted=supported&&env.permitted();
  set({active:true,enabled:permitted,consent:supported&&!permitted,error:supported?"":"이 기기는 음성 입력을 지원하지 않습니다. 키보드로 입력해 주세요."});
  if(!state.consent){opening=null;speak(prompt);}
 }
 function leave(){awaiting=false;stopRecognition();cancelSpeech();opening=null;currentChunk="";recent=[];spokenChunks=[];previousPrompts=[];fullPrompt="";lastPrompt="";lastSpeechEnd=-Infinity;meterBlocked=false;set({active:false,enabled:false,meterAllowed:false,consent:false,error:""});}
 function stopReading(){cancelSpeech();queue();}
 function allow(){if(!state.active)return;retries=0;set({enabled:true,consent:false,error:""});const prompt=opening;opening=null;if(prompt)speak(prompt);else{awaiting=true;stopReading();}}
 function deny(){stopRecognition();set({enabled:false,meterAllowed:false,consent:false});const prompt=opening;opening=null;if(prompt)speak(prompt);}
 function toggleMic(){
  if(!state.active)return;
  if(state.enabled){stopRecognition();set({enabled:false,meterAllowed:false});return;}
  if(!env.supportsRecognition()){fail("이 기기는 음성 입력을 지원하지 않습니다. 키보드로 입력해 주세요.");return;}
  if(!env.permitted()){cancelSpeech();set({consent:true});return;}allow();
 }
 function toggleOutput(){set({output:!state.output});if(!state.output)stopReading();}
 function setBusy(value:boolean){busy=value;queue();}
 function setVisible(value:boolean){visible=value;const wasActive=state.active;if(!visible)leave();else queue();return wasActive;}
 return {enter,leave,speak,pause,pauseReading,resumeReading,stopReading,toggleMic,toggleOutput,allow,deny,setBusy,setVisible};
}
