import {test} from "node:test";
import assert from "node:assert/strict";
import {agendaVoiceCommand,agendaVoiceMenu,agendaSpeechChunks,isAgendaSpeechEcho,isAgendaInstructionEcho,createAgendaSpeechPlayback,createAgendaVoiceSession,EMPTY_AGENDA_VOICE,type AgendaRecognition,type AgendaVoiceState} from "./agendaVoiceSession";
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
 function tick(){const t=tasks.filter(x=>!x.cancelled&&x.ms<5000).sort((a,b)=>a.ms-b.ms)[0];if(t){t.cancelled=true;t.fn();}}
 function result(r:AgendaRecognition,text:string,final=true){r.onresult?.({results:[Object.assign([{transcript:text}],{isFinal:final})]});}
 return {advance:(ms:number)=>{now+=ms;},session,transcript,spoken,recognitions,tick,result,get state(){return state;},get aborts(){return aborts;},permit:()=>{permitted=true;}};
}

test("일정 유형 6개 보기 순서대로 읽고 한글 번호도 인식",()=>{
 const text=agendaVoiceMenu("어떤 일정인가요?");
 for(const [i,label] of ["고객 방문일정","계약서 작성","잔금일정","입주일정","임장일정","기타일정"].entries())assert.ok(text.includes(`${["첫","두","세","네","다섯","여섯"][i]} 번째는 ${label}입니다.`));
 assert.deepEqual(resolveAgendaKind("삼 번"),{kind:"balance",remainder:""});
 assert.deepEqual(resolveAgendaKind("6 번"),{kind:"other",remainder:""});
 assert.deepEqual(resolveAgendaKind("3번 선택"),{kind:"balance",remainder:""});
 assert.deepEqual(resolveAgendaKind("삼번으로 할게"),{kind:"balance",remainder:""});
});
test("낭독 중 연속 인식, 자기 읽기 제외, 다른 번호는 즉시 답변",()=>{
 const f=fixture();f.session.enter(agendaVoiceMenu("어떤 일정인가요?"));f.tick();
 assert.equal(f.state.enabled,true);assert.equal(f.state.reading,true);assert.equal(f.state.listening,true);
 const r=f.recognitions[0];assert.equal(r.continuous,true);
 f.spoken[0].chunk("첫 번째는 고객 방문일정입니다.");
 f.result(r,"첫 번째는 고객 방문일정입니다.");assert.deepEqual(f.transcript,[]);
 f.result(r,"3번");assert.deepEqual(f.transcript,["3번"]);assert.equal(f.spoken[0].cancelled,true);assert.equal(f.state.listening,true);
 f.result(r,"3번");assert.deepEqual(f.transcript,["3번"]);
 f.session.speak("날짜와 시간");f.tick();f.result(r,"늦은 이전 답변");assert.deepEqual(f.transcript,["3번"]);f.result(f.recognitions.at(-1)!,"다음주 금요일 오후 3시");assert.equal(f.transcript.at(-1),"다음주 금요일 오후 3시");assert.equal(f.recognitions.length,2);
});
const MENU=agendaVoiceMenu("어떤 일정을 등록할까요? 번호를 선택해 주세요.");
/** 보기 index(0~5)를 낭독 중인 상태. */
function reading(index:number){
 const f=fixture();f.session.enter(MENU);f.tick();
 const chunks=agendaSpeechChunks(MENU).filter(c=>c.includes("번째는"));
 for(const chunk of chunks.slice(0,index+1))f.spoken[0].chunk(chunk);
 return {f,r:f.recognitions[0],chunk:chunks[index]};
}
test("1~6번은 현재·이전·다음 보기 낭독 중에도 표기별로 1회 선택",()=>{
 for(let n=0;n<6;n++)for(const index of [n-1,n,n+1].filter(i=>i>=0&&i<6))for(const answer of [`${n+1}`,`${n+1}번`,`${"일이삼사오육"[n]} 번`,`${n+1}번 선택`,`${n+1}번입니다`,`${n+1}번으로할게요`]){
  const {f,r}=reading(index);f.result(r,answer);f.result(r,answer);
  assert.deepEqual(f.transcript,[answer],`${answer} @${index}`);assert.equal(f.spoken[0].cancelled,true);
 }
});
test("이름 단독과 번호·이름+내용은 낭독 중에도 선택",()=>{
 for(const [index,answer] of [[0,"고객 방문일정"],[1,"계약서 작성"],[2,"잔금일정"],[3,"입주일정"],[4,"임장일정"],[5,"기타일정"],[2,"3번 내일 오후 두 시"],[2,"잔금일정 내일 오후 두 시"],[0,"1번 고객 방문일정"]] as const){
  const {f,r}=reading(index);f.result(r,answer);assert.deepEqual(f.transcript,[answer]);
 }
});
test("메뉴 낭독 문장·조각·연결된 보기는 선택하지 않고, 이후 실제 답변은 허용",()=>{
 for(let index=0;index<6;index++){
  const {f,r,chunk}=reading(index);
  const all=agendaSpeechChunks(MENU);
  for(const echo of [chunk,chunk.slice(0,4),chunk.replace(/^\S+ 번째는 /,""),`${index+1}번째는`,all.slice(2,4).join(" "),"고객 방문일정 계약서 작성","첫 번째 두 번째",all[0],MENU]){
   f.result(r,echo,false);f.result(r,echo);
  }
  assert.deepEqual(f.transcript,[]);assert.equal(f.state.reading,true);
 }
 const {f,r}=reading(5);f.spoken[0].done();f.advance(3000);
 f.result(r,"첫 번째는 고객 방문일정입니다.");assert.deepEqual(f.transcript,[]);
 f.result(r,"세 번째");assert.deepEqual(f.transcript,["세 번째"]);
});
test("중간 결과는 제출하지 않고, 보기 외 단계의 번호는 기존 자기음성 보호 유지",()=>{
 const {f,r}=reading(2);f.result(r,"3번",false);assert.equal(f.spoken[0].cancelled,true);assert.deepEqual(f.transcript,[]);
 f.result(r,"3번");assert.deepEqual(f.transcript,["3번"]);
 f.session.speak("1번 별도의 일정으로 추가, 2번 시간 변경 중 선택해 주세요.");f.tick();
 f.result(f.recognitions.at(-1)!,"2번");assert.deepEqual(f.transcript,["3번"]);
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
 f.session.setBusy(false);f.session.speak("다음 질문");f.tick();f.result(f.recognitions.at(-1)!,"다시");assert.equal(f.transcript.at(-1),"다시");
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
 f.session.speak("고객명을 말씀해 주세요.");f.tick();f.result(f.recognitions.at(-1)!,"직접입력");
 assert.equal(f.transcript.at(-1),"직접입력");assert.equal(f.state.enabled,true);
});

test("낭독 종료 뒤에도 일시정지/재생 가능, 재생은 현재 질문 처음부터 읽는다",()=>{
 const f=fixture();const prompt="날짜를 말씀해 주세요. 예를 들면, 내일.";
 f.session.enter(prompt);f.tick();
 const original=f.spoken[0],oldRecognition=f.recognitions[0];
 original.done();assert.equal(f.state.reading,false);assert.equal(f.state.paused,false);
 f.session.pauseReading();assert.equal(f.state.paused,true);assert.equal(f.state.enabled,true);
 f.tick();f.result(oldRecognition,"의도하지 않은 답변");assert.deepEqual(f.transcript,[]);
 f.session.resumeReading();assert.equal(f.state.reading,true);assert.equal(f.state.paused,false);assert.equal(f.spoken.length,2);assert.equal(f.spoken[1].text,prompt);
 f.tick();const replayRecognition=f.recognitions.at(-1)!;
 f.result(replayRecognition,"일시정지");assert.equal(f.state.paused,true);assert.deepEqual(f.transcript,[]);
 f.tick();f.result(f.recognitions.at(-1)!,"재생");assert.equal(f.state.reading,true);assert.equal(f.spoken.length,3);assert.equal(f.spoken[2].text,prompt);
 f.tick();f.session.pauseReading();f.tick();f.result(f.recognitions.at(-1)!,"모레 오후 세 시");
 assert.equal(f.spoken[2].cancelled,true);assert.equal(f.state.paused,false);assert.deepEqual(f.transcript,["모레 오후 세 시"]);
 f.session.speak("업무내용을 말씀해 주세요.");f.spoken[3].done();assert.equal(f.state.reading,false);assert.equal(f.state.paused,false);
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

test("사용자 화면의 혼합 안내 '어떤 일정 업무명'은 재생 전/후에도 제출하지 않는다",()=>{
 const menu=agendaVoiceMenu("어떤 일정을 등록할까요? 번호를 선택해 주세요.");
 const prompt="업무명, 업무내용, 날짜와 시간을 한 번에 말씀하시거나 순서대로 입력해 주세요. 예를 들면, 은행 방문, 대출 서류 제출, 내일 오후 두 시.";
 assert.equal(isAgendaInstructionEcho("어떤 일정 업무명",[menu,prompt]),true);
 assert.equal(isAgendaInstructionEcho("내일 오후 두 시",[menu,prompt]),false);
 const f=fixture();f.session.enter(menu);f.tick();f.session.speak(prompt);f.tick();
 const old=f.recognitions.at(-1)!;f.session.pauseReading();f.tick();f.session.resumeReading();f.tick();
 f.result(old,"어떤 일정 업무명");f.result(f.recognitions.at(-1)!,"어떤 일정 업무명");assert.deepEqual(f.transcript,[]);assert.equal(f.state.reading,true);
 f.advance(20000);f.spoken.at(-1)!.done();f.advance(2000);f.result(f.recognitions.at(-1)!,"은행 방문");assert.deepEqual(f.transcript,["은행 방문"]);
});
test("자체 음성이 아닌 중간 후보는 안내 즉시 중단, 확정 답변만 1회 제출",()=>{
 const f=fixture();f.session.enter("업무명을 말씀해 주세요. 예를 들면, 은행 방문.");f.tick();
 const r=f.recognitions.at(-1)!;assert.equal(r.interimResults,true);
 f.result(r,"업무명을",false);assert.equal(f.state.reading,true);
 f.result(r,"서류 제출",false);assert.equal(f.state.reading,false);assert.equal(f.spoken[0].cancelled,true);assert.deepEqual(f.transcript,[]);assert.equal(f.state.listening,true);
 f.result(r,"서류 제출",true);assert.deepEqual(f.transcript,["서류 제출"]);f.result(r,"서류 제출",true);assert.deepEqual(f.transcript,["서류 제출"]);
});
test("실제 낭독 예시의 지연 결과는 막고 잔향 이후 같은 예시 실제 답변은 허용",()=>{
 const f=fixture();const prompt="시간을 말씀해 주세요. 예를 들면, 내일 오후 두 시.";
 f.session.enter(prompt);f.tick();const r=f.recognitions.at(-1)!;
 // 첫 질문만 실제로 낭독했으므로 아직 읽지 않은 예시는 실제 답변으로 사용할 수 있다.
 f.spoken[0].chunk("예를 들면, 내일 오후 두 시.");
 r.onspeechstart?.();f.spoken[0].done();f.advance(5000);
 f.result(r,"내일 오후 두 시");assert.deepEqual(f.transcript,[]);
 r.onspeechstart?.();f.result(r,"내일 오후 두 시");assert.deepEqual(f.transcript,["내일 오후 두 시"]);
});
test("음량 분석 스트림 경합 가능성이 있으면 측정만 끄고 인식 재시도",()=>{
 const f=fixture();f.session.enter("업무명을 말씀해 주세요.");f.tick();assert.equal(f.state.meterAllowed,true);
 f.recognitions[0].onerror?.({error:"audio-capture"});assert.equal(f.state.meterAllowed,false);assert.equal(f.state.enabled,true);
 f.tick();assert.equal(f.recognitions.length,2);assert.equal(f.state.meterAllowed,false);assert.equal(f.state.listening,true);
});
