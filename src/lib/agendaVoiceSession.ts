import {SCHEDULE_KINDS,SCHEDULE_LABEL} from "./scheduleAgenda";

export function agendaVoiceMenu(question:string):string {
 return question+" "+SCHEDULE_KINDS.map((kind,i)=>`${i+1}번, ${SCHEDULE_LABEL[kind]}.`).join(" ")+" 원하는 번호를 말씀해 주세요.";
}
export function agendaVoiceCommand(text:string):"back"|"restart"|"cancel"|"direct"|null {
 const v=text.trim().replace(/[.,!?。！？]/g,"").replace(/\s+/g,"");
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
 return text.toLowerCase().replace(/([일이삼사오육])\s*번/g,(_,n)=>String("일이삼사오육".indexOf(n)+1)+"번").replace(/[^가-힣a-z0-9]/g,"");
}
/** 음성 API는 발화자의 신원을 제공하지 않는다. 현재/직전 TTS와 같거나 유사한 결과는 보수적으로 버린다. */
export function isAgendaSpeechEcho(text:string,spoken:readonly string[],fullPrompt=""):boolean {
 const v=normalizeSpeech(text);if(!v)return true;
 const prompts=spoken.map(normalizeSpeech).filter(Boolean);
 if(prompts.some(p=>p.includes(v)||(p.length>=6&&v.includes(p))))return true;
 // 문장이 길면 앱 낭독의 여러 단위가 한꺼번에 인식된 경우도 막는다.
 const full=normalizeSpeech(fullPrompt);
 // 저장/합치기 안내의 짧은 긍정·명령은 스피커 소리와 구분하기 어렵다. 명시적으로 다른 표현을 받거나 낭독 종료 뒤 확인한다.
 if(/저장|합치기/.test(full+prompts.join(""))&&/^(?:네|예|응|맞아|맞아요|저장|확정|등록|합치기|1번)$/.test(v))return true;
 if(v.length>=8&&full.includes(v))return true;
 if(v.length>=7){
  const grams=Array.from({length:v.length-1},(_,i)=>v.slice(i,i+2));
  if([...prompts,...(full?[full]:[])].some(p=>grams.filter(g=>p.includes(g)).length/grams.length>=0.86))return true;
 }
 return false;
}
export type AgendaRecognition={
 lang:string;interimResults:boolean;continuous?:boolean;
 onresult:((e:{resultIndex?:number;results:ArrayLike<ArrayLike<{transcript:string}>&{isFinal?:boolean}>})=>void)|null;
 onstart?:(()=>void)|null;onend:(()=>void)|null;onerror:((e:{error?:string})=>void)|null;
 start:()=>void;abort:()=>void;
};
export type AgendaVoiceState={active:boolean;enabled:boolean;reading:boolean;listening:boolean;output:boolean;consent:boolean;error:string};
export const EMPTY_AGENDA_VOICE:AgendaVoiceState={active:false,enabled:false,reading:false,listening:false,output:true,consent:false,error:""};
type Env={
 supportsRecognition:()=>boolean;
 recognition:()=>AgendaRecognition;
 speak:(text:string,done:()=>void,chunk:(text:string)=>void)=>()=>void;
 permitted:()=>boolean;
 onState:(state:AgendaVoiceState)=>void;
 onTranscript:(text:string)=>void;
 schedule:(fn:()=>void,ms:number)=>()=>void;
 now?:()=>number;
};
/** 실제 인식은 TTS/AI 중에도 유지. 사용자 응답만 대화 진행에 반영하고 오래된 이벤트는 폐기한다. */
export function createAgendaVoiceSession(env:Env){
 let state={...EMPTY_AGENDA_VOICE},awaiting=false,visible=true,busy=false,opening:string|null=null;
 let rec:AgendaRecognition|null=null,stopTimer:(()=>void)|null=null,stopTts:(()=>void)|null=null,watchdog:(()=>void)|null=null,version=0,retries=0;
 let previousPrompts:string[]=[];let lastSpeechEnd=0;
 let currentChunk="",fullPrompt="",fullUntil=0,recent:{text:string;until:number}[]=[],spokenChunks:string[]=[];
 const now=env.now??Date.now;
 const set=(patch:Partial<AgendaVoiceState>)=>{state={...state,...patch};env.onState(state);};
 const clearTimer=()=>{stopTimer?.();stopTimer=null;};
 const remember=()=>{recent=recent.filter(p=>p.until>now());if(currentChunk)recent.push({text:currentChunk,until:now()+10000});currentChunk="";fullUntil=now()+10000;lastSpeechEnd=now();};
 const stopRecognition=()=>{clearTimer();const current=rec;rec=null;if(current){try{current.abort();}catch{/* 이미 종료 */}}if(state.listening)set({listening:false});};
 const cancelSpeech=()=>{
  version++;watchdog?.();watchdog=null;const stop=stopTts;stopTts=null;remember();
  try{stop?.();}catch{/* 이미 종료 */}if(state.reading)set({reading:false});
 };
 const eligible=()=>state.active&&state.enabled&&visible&&!state.consent;
 const queue=(ms=0)=>{clearTimer();if(!eligible()||rec)return;stopTimer=env.schedule(()=>{stopTimer=null;if(eligible()&&!rec)startRecognition();},ms);};
 const fail=(message:string)=>{stopRecognition();set({enabled:false,error:message});};
 function startRecognition(){
  if(!eligible()||rec)return;
  if(!env.supportsRecognition()){fail("이 기기는 음성 입력을 지원하지 않습니다. 키보드로 입력해 주세요.");return;}
  if(!env.permitted()){set({enabled:false,consent:true});return;}
  try{
   const current=env.recognition();rec=current;current.lang="ko-KR";current.interimResults=false;current.continuous=true;
   let lastFinal=-1;
   current.onstart=()=>{if(rec===current&&eligible())set({listening:true,error:""});};
   current.onresult=e=>{
    if(rec!==current||!eligible())return;
    const start=e.resultIndex??0,answers:string[]=[];
    for(let i=start;i<e.results.length;i++){
     if(e.resultIndex!==undefined&&i<=lastFinal)continue;
     const result=e.results[i];if(result?.isFinal===false)continue;
     if(e.resultIndex!==undefined)lastFinal=i;
     const text=result?.[0]?.transcript?.trim();if(!text)continue;
     const echoChunks=[currentChunk,...(state.reading||fullUntil>now()?spokenChunks:[]),...recent.filter(p=>p.until>now()).map(p=>p.text)];
     const normalized=normalizeSpeech(text);
     if(normalized===normalizeSpeech(fullPrompt)||previousPrompts.some(p=>normalizeSpeech(p)===normalized&&normalized.length>=5)||spokenChunks.some(p=>normalizeSpeech(p)===normalized&&normalized.length>=5))continue;
     if((state.reading||normalized.length>=5||now()-lastSpeechEnd<1800)&&isAgendaSpeechEcho(text,echoChunks,state.reading||fullUntil>now()?fullPrompt:""))continue;
     if((!awaiting||busy)&&!agendaVoiceCommand(text))continue;
     if(agendaVoiceCommand(text)){answers.length=0;answers.push(text);break;}
     answers.push(text);
    }
    if(!answers.length)return;
    retries=0;pause();env.onTranscript(answers.join(" "));
   };
   current.onend=()=>{if(rec!==current)return;rec=null;set({listening:false});queue(350);};
   current.onerror=e=>{
    if(rec!==current)return;
    const reason=e?.error??"unknown";stopRecognition();
    if(reason==="no-speech"){queue(350);return;}
    if((reason==="network"||reason==="aborted")&&retries++<2){queue(1200*retries);return;}
    fail(reason==="not-allowed"||reason==="service-not-allowed"?"마이크 권한을 허용한 뒤 다시 시도해 주세요.":"음성 인식을 계속할 수 없습니다. 마이크를 다시 켜거나 직접 입력해 주세요.");
   };
   set({listening:false,error:""});current.start();
  }catch{stopRecognition();if(retries++<2)queue(1000*retries);else fail("마이크를 열지 못했습니다. 다시 시도해 주세요.");}
 }
 function pause(){awaiting=false;cancelSpeech();queue();}
 function speak(text:string){
  cancelSpeech();awaiting=true;
  if(!state.active)return;
  queue();
  if(!state.output||!visible)return;
  const token=++version;previousPrompts=[...previousPrompts,fullPrompt,...spokenChunks].filter(Boolean).slice(-30);fullPrompt=text;spokenChunks=[];set({reading:true});
  const chunk=(value:string)=>{if(version!==token)return;remember();currentChunk=value;spokenChunks.push(value);};
  const done=()=>{if(version!==token)return;version++;watchdog?.();watchdog=null;stopTts=null;remember();set({reading:false});queue();};
  try{
   // 구형/테스트 어댑터에서도 발화 전체를 초기 echo 대상으로 사용.
   currentChunk=text;
   const cancel=env.speak(text,done,value=>{if(currentChunk===text)currentChunk="";chunk(value);});
   if(version===token){stopTts=cancel;watchdog=env.schedule(()=>{if(version!==token)return;cancelSpeech();queue();},Math.min(90000,Math.max(10000,text.length*260)));}
  }catch{done();}
 }
 function enter(prompt:string){
  leave();awaiting=true;opening=prompt;retries=0;
  const supported=env.supportsRecognition(),permitted=supported&&env.permitted();
  set({active:true,enabled:permitted,consent:supported&&!permitted,error:supported?"":"이 기기는 음성 입력을 지원하지 않습니다. 키보드로 입력해 주세요."});
  if(!state.consent){opening=null;speak(prompt);}
 }
 function leave(){awaiting=false;stopRecognition();cancelSpeech();opening=null;currentChunk="";recent=[];spokenChunks=[];previousPrompts=[];fullPrompt="";fullUntil=0;set({active:false,enabled:false,consent:false,error:""});}
 function stopReading(){cancelSpeech();queue();}
 function allow(){if(!state.active)return;retries=0;set({enabled:true,consent:false,error:""});const prompt=opening;opening=null;if(prompt)speak(prompt);else{awaiting=true;stopReading();}}
 function deny(){stopRecognition();set({enabled:false,consent:false});const prompt=opening;opening=null;if(prompt)speak(prompt);}
 function toggleMic(){
  if(!state.active)return;
  if(state.enabled){stopRecognition();set({enabled:false});return;}
  if(!env.supportsRecognition()){fail("이 기기는 음성 입력을 지원하지 않습니다. 키보드로 입력해 주세요.");return;}
  if(!env.permitted()){cancelSpeech();set({consent:true});return;}allow();
 }
 function toggleOutput(){set({output:!state.output});if(!state.output)stopReading();}
 function setBusy(value:boolean){busy=value;queue();}
 function setVisible(value:boolean){visible=value;const wasActive=state.active;if(!visible)leave();else queue();return wasActive;}
 return {enter,leave,speak,pause,stopReading,toggleMic,toggleOutput,allow,deny,setBusy,setVisible};
}
