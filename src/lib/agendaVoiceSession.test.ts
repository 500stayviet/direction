import {test} from "node:test";
import assert from "node:assert/strict";
import {agendaVoiceMenu,createAgendaVoiceSession,EMPTY_AGENDA_VOICE,type AgendaRecognition,type AgendaVoiceState} from "./agendaVoiceSession";
import {resolveAgendaKind} from "./scheduleAgenda";

function fixture(permitted=true){
 let state:AgendaVoiceState=EMPTY_AGENDA_VOICE;
 const transcript:string[]=[],spoken:{text:string;done:()=>void;cancelled:boolean}[]=[],recognitions:AgendaRecognition[]=[];
 const tasks:{fn:()=>void;ms:number;cancelled:boolean}[]=[];
 let aborts=0;
 const session=createAgendaVoiceSession({
  supportsRecognition:()=>true,permitted:()=>permitted,onState:s=>{state=s;},onTranscript:t=>transcript.push(t),
  recognition:()=>{const r:AgendaRecognition={lang:"",interimResults:true,onresult:null,onerror:null,onend:null,start(){recognitions.push(r);r.onstart?.();},abort(){aborts++;}};return r;},
  speak:(text,done)=>{const s={text,done,cancelled:false};spoken.push(s);return()=>{s.cancelled=true;};},
  schedule:(fn,ms)=>{const t={fn,ms,cancelled:false};tasks.push(t);return()=>{t.cancelled=true;};}
 });
 function tick(){const t=tasks.filter(x=>!x.cancelled).sort((a,b)=>a.ms-b.ms)[0];if(t){t.cancelled=true;t.fn();}}
 function result(r:AgendaRecognition,text:string){r.onresult?.({results:[Object.assign([{transcript:text}],{isFinal:true})]});}
 return {session,transcript,spoken,recognitions,tick,result,get state(){return state;},get aborts(){return aborts;},permit:()=>{permitted=true;}};
}

test("일정 유형 6개 보기 순서대로 읽고 한글 번호도 인식",()=>{
 const text=agendaVoiceMenu("어떤 일정인가요?");
 for(const [i,label] of ["고객 방문일정","계약서 작성","잔금일정","입주일정","임장일정","기타일정"].entries())assert.ok(text.includes(`${i+1}번, ${label}`));
 assert.deepEqual(resolveAgendaKind("삼 번"),{kind:"balance",remainder:""});
 assert.deepEqual(resolveAgendaKind("6 번"),{kind:"other",remainder:""});
});
test("읽는 동안 녹음 금지, 질문 완료 후 재개, 응답은 한 번만 전송",()=>{
 const f=fixture();f.session.enter("보기");assert.equal(f.state.enabled,true);assert.equal(f.state.reading,true);assert.equal(f.recognitions.length,0);
 f.spoken[0].done();f.tick();const r=f.recognitions[0];assert.equal(f.state.listening,true);
 f.result(r,"3번");assert.deepEqual(f.transcript,["3번"]);assert.equal(f.state.listening,false);
 f.result(r,"3번");r.onend?.();f.tick();assert.equal(f.recognitions.length,1);
 f.session.speak("날짜와 시간");assert.equal(f.state.reading,true);f.spoken[1].done();f.tick();assert.equal(f.recognitions.length,2);
});
test("번호 직접 선택·읽기 중지·마이크 끄기와 이탈에서 이전 작업 무효화",()=>{
 const f=fixture();f.session.enter("보기");const old=f.spoken[0];f.session.pause();assert.equal(old.cancelled,true);
 old.done();f.tick();assert.equal(f.recognitions.length,0);
 f.session.speak("다음 질문");f.session.stopReading();f.tick();assert.equal(f.state.listening,true);
 const r=f.recognitions[0];f.session.toggleMic();assert.equal(f.state.enabled,false);f.result(r,"저장");assert.deepEqual(f.transcript,[]);
 f.session.toggleMic();f.tick();assert.equal(f.state.listening,true);
 f.session.leave();f.result(f.recognitions[1],"저장");f.tick();assert.equal(f.state.active,false);assert.deepEqual(f.transcript,[]);
});
test("동의 필요, 무음·정상종료 재대기, 권한 오류에서 중단",()=>{
 const f=fixture(false);f.session.enter("보기");assert.equal(f.state.consent,true);assert.equal(f.spoken.length,0);
 f.permit();f.session.allow();f.spoken[0].done();f.tick();assert.equal(f.recognitions.length,1);
 f.recognitions[0].onerror?.({error:"no-speech"});f.tick();assert.equal(f.recognitions.length,2);
 f.recognitions[1].onend?.();f.tick();assert.equal(f.recognitions.length,3);
 f.recognitions[2].onerror?.({error:"not-allowed"});f.tick();assert.equal(f.state.enabled,false);assert.match(f.state.error,/권한/);assert.equal(f.recognitions.length,3);
});
test("처리 중·백그라운드에선 녹음하지 않고 복귀 후 자동 대기",()=>{
 const f=fixture();f.session.enter("보기");f.session.setBusy(true);f.spoken[0].done();f.tick();assert.equal(f.recognitions.length,0);
 f.session.setBusy(false);f.tick();assert.equal(f.recognitions.length,1);
 f.session.setVisible(false);assert.equal(f.state.listening,false);f.tick();assert.equal(f.recognitions.length,1);
 f.session.setVisible(true);f.tick();assert.equal(f.recognitions.length,2);
});
test("마이크 권한 거절 시 질문 읽기와 직접입력만 유지",()=>{
 const f=fixture(false);f.session.enter("보기");f.session.deny();assert.equal(f.state.consent,false);assert.equal(f.state.enabled,false);
 assert.equal(f.spoken[0].text,"보기");f.spoken[0].done();f.tick();assert.equal(f.recognitions.length,0);
});
test("네트워크 오류는 제한 재시도 후 음성 입력을 끈다",()=>{
 const f=fixture();f.session.enter("보기");f.spoken[0].done();f.tick();
 for(let i=0;i<3;i++){f.recognitions[i].onerror?.({error:"network"});f.tick();}
 assert.equal(f.recognitions.length,3);assert.equal(f.state.enabled,false);assert.match(f.state.error,/다시/);
});
