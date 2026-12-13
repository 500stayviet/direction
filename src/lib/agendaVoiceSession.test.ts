import {test} from "node:test";
import assert from "node:assert/strict";
import {agendaVoiceCommand,agendaVoiceMenu,agendaSpeechChunks,isAgendaSpeechEcho,createAgendaSpeechPlayback,createAgendaVoiceSession,EMPTY_AGENDA_VOICE,type AgendaRecognition,type AgendaVoiceState} from "./agendaVoiceSession";
import {resolveAgendaKind} from "./scheduleAgenda";

function fixture(permitted=true){
 let state:AgendaVoiceState=EMPTY_AGENDA_VOICE;
 const transcript:string[]=[],spoken:{text:string;done:()=>void;chunk:(text:string)=>void;cancelled:boolean;paused:boolean;resumes:number}[]=[],recognitions:AgendaRecognition[]=[];
 const tasks:{fn:()=>void;ms:number;cancelled:boolean}[]=[];
 let aborts=0;let now=0;
 const session=createAgendaVoiceSession({
  now:()=>now,supportsRecognition:()=>true,permitted:()=>permitted,onState:s=>{state=s;},onTranscript:t=>transcript.push(t),
  recognition:()=>{const r:AgendaRecognition={lang:"",interimResults:true,onresult:null,onerror:null,onend:null,start(){recognitions.push(r);r.onstart?.();},abort(){aborts++;}};return r;},
  speak:(text,done,chunk)=>{const s={text,done,chunk,cancelled:false,paused:false,resumes:0};spoken.push(s);chunk(agendaSpeechChunks(text)[0]);return {cancel:()=>{s.cancelled=true;},pause:()=>{s.paused=true;},resume:()=>{s.paused=false;s.resumes++;}};},
  schedule:(fn,ms)=>{const t={fn,ms,cancelled:false};tasks.push(t);return()=>{t.cancelled=true;};}
 });
 function tick(){const t=tasks.filter(x=>!x.cancelled).sort((a,b)=>a.ms-b.ms)[0];if(t){t.cancelled=true;t.fn();}}
 function result(r:AgendaRecognition,text:string){r.onresult?.({results:[Object.assign([{transcript:text}],{isFinal:true})]});}
 return {advance:(ms:number)=>{now+=ms;},session,transcript,spoken,recognitions,tick,result,get state(){return state;},get aborts(){return aborts;},permit:()=>{permitted=true;}};
}

test("일정 유형 6개 보기 순서대로 읽고 한글 번호도 인식",()=>{
 const text=agendaVoiceMenu("어떤 일정인가요?");
 for(const [i,label] of ["고객 방문일정","계약서 작성","잔금일정","입주일정","임장일정","기타일정"].entries())assert.ok(text.includes(`${i+1}번, ${label}`));
 assert.deepEqual(resolveAgendaKind("삼 번"),{kind:"balance",remainder:""});
 assert.deepEqual(resolveAgendaKind("6 번"),{kind:"other",remainder:""});
 assert.deepEqual(resolveAgendaKind("3번 선택"),{kind:"balance",remainder:""});
 assert.deepEqual(resolveAgendaKind("삼번으로 할게"),{kind:"balance",remainder:""});
});
test("낭독 중 연속 인식, 자기 읽기 제외, 다른 번호는 즉시 답변",()=>{
 const f=fixture();f.session.enter(agendaVoiceMenu("어떤 일정인가요?"));f.tick();
 assert.equal(f.state.enabled,true);assert.equal(f.state.reading,true);assert.equal(f.state.listening,true);
 const r=f.recognitions[0];assert.equal(r.continuous,true);
 f.spoken[0].chunk("1번, 고객 방문일정.");
 f.result(r,"1번");assert.deepEqual(f.transcript,[]);
 f.result(r,"3번");assert.deepEqual(f.transcript,["3번"]);assert.equal(f.spoken[0].cancelled,true);assert.equal(f.state.listening,true);
 f.result(r,"3번");assert.deepEqual(f.transcript,["3번"]);
 f.session.speak("날짜와 시간");f.result(r,"다음주 금요일 오후 3시");assert.equal(f.transcript.at(-1),"다음주 금요일 오후 3시");assert.equal(f.recognitions.length,1);
});
test("다시·뒤로 명령과 저장 안내 자기음성 차단",()=>{
 assert.equal(agendaVoiceCommand("다시 말할게."),"back");assert.equal(agendaVoiceCommand("뒤로 가"),"back");assert.equal(agendaVoiceCommand("처음부터"),"restart");
 assert.equal(isAgendaSpeechEcho("삼번",["3번, 잔금일정"]),true);
 assert.equal(isAgendaSpeechEcho("저장",["맞으면 저장이라고 말씀해 주세요"]),true);
 assert.equal(isAgendaSpeechEcho("네",["저장할까요"]),true);
 assert.equal(isAgendaSpeechEcho("저장해 줘",["맞으면 저장이라고 말씀해 주세요"]),false);
 const f=fixture();f.session.enter("보기");f.tick();const r=f.recognitions[0];
 f.session.setBusy(true);f.result(r,"잘못된 답변");assert.deepEqual(f.transcript,[]);
 f.result(r,"뒤로");assert.deepEqual(f.transcript,["뒤로"]);
 f.session.setBusy(false);f.session.speak("다음 질문");f.result(r,"다시");assert.equal(f.transcript.at(-1),"다시");
});
test("마이크 끄기와 이탈에서 이전 작업 무효화",()=>{
 const f=fixture();f.session.enter("보기");f.tick();const old=f.spoken[0];const r=f.recognitions[0];
 f.session.pause();assert.equal(old.cancelled,true);old.done();f.result(r,"3번");assert.deepEqual(f.transcript,[]);
 f.session.speak("다음 질문");f.session.toggleMic();assert.equal(f.state.enabled,false);f.result(r,"저장");assert.deepEqual(f.transcript,[]);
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
test("백그라운드 진입은 완전 종료, 복귀 시 기존 녹음 재개 금지",()=>{
 const f=fixture();f.session.enter("보기");f.tick();assert.equal(f.recognitions.length,1);
 const old=f.recognitions[0];f.session.setVisible(false);assert.equal(f.state.active,false);assert.equal(f.state.listening,false);
 f.result(old,"저장");f.tick();assert.equal(f.recognitions.length,1);
 f.session.setVisible(true);f.tick();assert.equal(f.recognitions.length,1);
 f.session.enter("처음부터 보기");f.tick();assert.equal(f.recognitions.length,2);assert.equal(f.state.reading,true);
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
test("취소는 낭독 및 AI 처리 중에도 인식하는 명시 제어 명령",()=>{
 for(const text of ["취소","작업 취소","일정 취소해 주세요","저장 안 해","그만","저장하지 마"])assert.equal(agendaVoiceCommand(text),"cancel");
 assert.equal(agendaVoiceCommand("계약 취소 관련 회의"),null);
 const f=fixture();f.session.enter("날짜와 시간을 말씀해 주세요.");f.tick();
 f.session.setBusy(true);const r=f.recognitions[0];f.result(r,"취소");
 assert.deepEqual(f.transcript,["취소"]);assert.equal(f.spoken[0].cancelled,true);
 f.session.leave();f.result(r,"저장");f.tick();assert.deepEqual(f.transcript,["취소"]);assert.equal(f.state.active,false);
});

test("읽기 정지 후 동일 질문은 시간 경과에도 차단하고 실제 답변/직접입력 허용",()=>{
 const f=fixture();f.session.enter("날짜와 시간을 말씀해 주세요.");f.tick();
 const r=f.recognitions[0];f.session.stopReading();f.advance(30000);
 f.result(r,"날짜와 시간을 말씀해 주세요.");assert.deepEqual(f.transcript,[]);
 f.result(r,"내일 오후 두 시");assert.deepEqual(f.transcript,["내일 오후 두 시"]);
 f.session.speak("고객명을 말씀해 주세요.");f.result(r,"직접입력");
 assert.equal(f.transcript.at(-1),"직접입력");assert.equal(f.state.enabled,true);
});

test("낭독 일시정지·재생은 기존 낭독과 마이크를 유지하고 응답 시 폐기",()=>{
 const f=fixture();f.session.enter("날짜를 말씀해 주세요. 예를 들면, 내일.");f.tick();
 const current=f.spoken[0],r=f.recognitions[0];
 f.session.pauseReading();assert.equal(f.state.paused,true);assert.equal(f.state.reading,false);assert.equal(current.paused,true);assert.equal(f.state.listening,true);
 f.advance(120000);f.session.resumeReading();assert.equal(f.state.reading,true);assert.equal(f.state.paused,false);assert.equal(current.resumes,1);assert.equal(f.spoken.length,1);
 f.result(r,"일시정지");assert.equal(f.state.paused,true);assert.deepEqual(f.transcript,[]);
 f.result(r,"재생");assert.equal(f.state.reading,true);assert.equal(current.resumes,2);
 f.session.pauseReading();f.result(r,"모레 오후 세 시");assert.equal(current.cancelled,true);assert.equal(f.state.paused,false);assert.deepEqual(f.transcript,["모레 오후 세 시"]);
 current.done();f.session.speak("업무내용을 말씀해 주세요.");f.spoken[1].done();assert.equal(f.state.reading,false);assert.equal(f.state.paused,false);
});
test("중단 이후 화면 이탈 또는 새 질문에서 과거 재생 금지",()=>{
 const f=fixture();f.session.enter("첫 질문");f.tick();f.session.pauseReading();
 f.session.speak("새 질문");assert.equal(f.spoken[0].cancelled,true);assert.equal(f.state.paused,false);f.spoken[0].done();assert.equal(f.state.reading,true);
 f.session.pauseReading();f.session.leave();f.session.resumeReading();assert.equal(f.state.paused,false);assert.equal(f.spoken[1].cancelled,true);assert.equal(f.spoken[1].resumes,0);
});

function playbackFixture(native:boolean){
 const played:string[]=[],chunks:string[]=[];let ended=0;
 type U={text:string;onend:(()=>void)|null;onerror:(()=>void)|null;lang:string;rate:number};
 let active:U|null=null;
 class Utterance implements U{onend:(()=>void)|null=null;onerror:(()=>void)|null=null;lang="";rate=1;constructor(public text:string){}}
 const synth={paused:false,speak(u:U){active=u;played.push(u.text);},cancel(){active=null;},...(native?{pause(){synth.paused=true;},resume(){synth.paused=false;}}:{})};
 const player=createAgendaSpeechPlayback(synth as unknown as SpeechSynthesis,Utterance as unknown as typeof SpeechSynthesisUtterance,"첫 문장. 둘째 문장. 마지막 문장.",()=>{ended++;},s=>chunks.push(s));
 return {player,played,chunks,finish:()=>{const u=active;active=null;u?.onend?.();},get ended(){return ended;},get active(){return active;}};
}
test("낭독 어댑터 native 일시정지/재생은 발화 객체 유지, 이전 문장 반복 없음",()=>{
 const f=playbackFixture(true);f.finish();const utterance=f.active;
 f.player.pause();f.player.resume();assert.equal(f.active,utterance);assert.deepEqual(f.played,["첫 문장.","둘째 문장."]);
 f.finish();f.finish();assert.equal(f.ended,1);assert.deepEqual(f.played,["첫 문장.","둘째 문장.","마지막 문장."]);
});
test("native 미지원 어댑터는 중단된 문장만 재생하고 취소된 콜백은 무효화",()=>{
 const f=playbackFixture(false);f.finish();const old=f.active;
 f.player.pause();assert.equal(old?.onend,null);f.player.resume();
 assert.deepEqual(f.played,["첫 문장.","둘째 문장.","둘째 문장."]);
 f.finish();f.finish();assert.equal(f.ended,1);
 const g=playbackFixture(false);g.player.pause();g.player.cancel();g.player.resume();assert.deepEqual(g.played,["첫 문장."]);
});
