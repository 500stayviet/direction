import {SCHEDULE_KINDS,SCHEDULE_LABEL} from "./scheduleAgenda";

export function agendaVoiceMenu(question:string):string {
 return question+" "+SCHEDULE_KINDS.map((kind,i)=>`${i+1}번, ${SCHEDULE_LABEL[kind]}.`).join(" ")+" 원하는 번호를 말씀해 주세요.";
}

export type AgendaRecognition = {
 lang:string;interimResults:boolean;continuous?:boolean;
 onresult:((e:{resultIndex?:number;results:ArrayLike<ArrayLike<{transcript:string}>&{isFinal?:boolean}>})=>void)|null;
 onstart?:(()=>void)|null;onend:(()=>void)|null;onerror:((e:{error?:string})=>void)|null;
 start:()=>void;abort:()=>void;
};
export type AgendaVoiceState = {active:boolean;enabled:boolean;reading:boolean;listening:boolean;output:boolean;consent:boolean;error:string};
export const EMPTY_AGENDA_VOICE:AgendaVoiceState={active:false,enabled:false,reading:false,listening:false,output:true,consent:false,error:""};
type Env = {
 supportsRecognition:()=>boolean;
 recognition:()=>AgendaRecognition;
 speak:(text:string,done:()=>void)=>()=>void;
 permitted:()=>boolean;
 onState:(state:AgendaVoiceState)=>void;
 onTranscript:(text:string)=>void;
 schedule:(fn:()=>void,ms:number)=>()=>void;
};

/** 마이크 켜짐은 세션 의사, 실제 녹음은 TTS/처리 중 금지. 모든 콜백은 세대/인스턴스로 무효화한다. */
export function createAgendaVoiceSession(env:Env) {
 let state={...EMPTY_AGENDA_VOICE},awaiting=false,visible=true,busy=false,opening:string|null=null;
 let rec:AgendaRecognition|null=null,stopTimer:(()=>void)|null=null,stopTts:(()=>void)|null=null,watchdog:(()=>void)|null=null,version=0,retries=0;
 const set=(patch:Partial<AgendaVoiceState>)=>{state={...state,...patch};env.onState(state);};
 const clearTimer=()=>{stopTimer?.();stopTimer=null;};
 const stopRecognition=()=>{
  clearTimer();const current=rec;rec=null;if(current){try{current.abort();}catch{/* 이미 종료 */}}if(state.listening)set({listening:false});
 };
 const cancelSpeech=()=>{
  version++;watchdog?.();watchdog=null;const stop=stopTts;stopTts=null;try{stop?.();}catch{/* 이미 종료 */}if(state.reading)set({reading:false});
 };
 const eligible=()=>state.active&&state.enabled&&awaiting&&visible&&!busy&&!state.reading&&!state.consent;
 const queue=(ms=180)=>{
  clearTimer();if(!eligible()||rec)return;
  stopTimer=env.schedule(()=>{stopTimer=null;if(eligible()&&!rec)startRecognition();},ms);
 };
 const fail=(message:string)=>{stopRecognition();set({enabled:false,error:message});};
 function startRecognition(){
  if(!eligible()||rec)return;
  if(!env.supportsRecognition()){fail("이 기기는 음성 입력을 지원하지 않습니다. 키보드로 입력해 주세요.");return;}
  if(!env.permitted()){set({enabled:false,consent:true});return;}
  try{
   const current=env.recognition();rec=current;current.lang="ko-KR";current.interimResults=false;current.continuous=false;
   current.onstart=()=>{if(rec===current&&eligible())set({listening:true,error:""});};
   current.onresult=e=>{
    if(rec!==current||!eligible())return;
    const result=e.results[e.resultIndex??0];if(result?.isFinal===false)return;
    const text=result?.[0]?.transcript?.trim();if(!text)return;
    retries=0;pause();env.onTranscript(text);
   };
   current.onend=()=>{if(rec!==current)return;rec=null;set({listening:false});queue(750);};
   current.onerror=e=>{
    if(rec!==current)return;
    const reason=e?.error??"unknown";stopRecognition();
    if(reason==="no-speech"){queue(800);return;}
    if((reason==="network"||reason==="aborted")&&retries++<2){queue(1200*retries);return;}
    fail(reason==="not-allowed"||reason==="service-not-allowed"?"마이크 권한을 허용한 뒤 다시 시도해 주세요.":"음성 인식을 계속할 수 없습니다. 마이크를 다시 켜거나 직접 입력해 주세요.");
   };
   set({listening:false,error:""});current.start();
  }catch{
   stopRecognition();if(retries++<2)queue(1000*retries);else fail("마이크를 열지 못했습니다. 다시 시도해 주세요.");
  }
 }
 function pause(){awaiting=false;stopRecognition();cancelSpeech();}
 function speak(text:string){
  stopRecognition();cancelSpeech();awaiting=true;
  if(!state.active)return;
  if(!state.output||!visible){queue();return;}
  const token=++version;set({reading:true});
  const done=()=>{if(version!==token)return;version++;watchdog?.();watchdog=null;stopTts=null;set({reading:false});queue();};
  try{
   const cancel=env.speak(text,done);
   if(version===token){stopTts=cancel;watchdog=env.schedule(()=>{if(version!==token)return;cancelSpeech();queue();},Math.min(90000,Math.max(10000,text.length*260)));}
  }catch{done();}
 }
 function enter(prompt:string){
  leave();awaiting=true;opening=prompt;retries=0;
  const supported=env.supportsRecognition(),permitted=supported&&env.permitted();
  set({active:true,enabled:permitted,consent:supported&&!permitted,error:supported?"":"이 기기는 음성 입력을 지원하지 않습니다. 키보드로 입력해 주세요."});
  if(!state.consent){opening=null;speak(prompt);}
 }
 function leave(){pause();opening=null;set({active:false,enabled:false,consent:false,error:""});}
 function stopReading(){cancelSpeech();queue();}
 function allow(){if(!state.active)return;retries=0;set({enabled:true,consent:false,error:""});const prompt=opening;opening=null;if(prompt)speak(prompt);else{awaiting=true;stopReading();}}
 function deny(){set({enabled:false,consent:false});const prompt=opening;opening=null;if(prompt)speak(prompt);}
 function toggleMic(){
  if(!state.active)return;
  if(state.enabled){if(state.reading){stopReading();return;}stopRecognition();set({enabled:false});return;}
  if(!env.supportsRecognition()){fail("이 기기는 음성 입력을 지원하지 않습니다. 키보드로 입력해 주세요.");return;}
  if(!env.permitted()){cancelSpeech();set({consent:true});return;}
  allow();
 }
 function toggleOutput(){set({output:!state.output});if(!state.output)stopReading();}
 function setBusy(value:boolean){busy=value;if(busy)stopRecognition();else queue();}
 function setVisible(value:boolean){visible=value;if(!visible){stopRecognition();cancelSpeech();}else queue();}
 return {enter,leave,speak,pause,stopReading,toggleMic,toggleOutput,allow,deny,setBusy,setVisible};
}
