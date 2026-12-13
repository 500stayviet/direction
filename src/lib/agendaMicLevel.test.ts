import {test} from "node:test";
import assert from "node:assert/strict";
import {agendaMicLevels,AGENDA_METER_BARS,startAgendaMicMeter} from "./agendaMicLevel";

test("음량 막대는 실제 RMS 무음/입력 레벨을 사용한다",()=>{
 assert.deepEqual(agendaMicLevels(new Float32Array(512)),Array(AGENDA_METER_BARS).fill(0));
 const quiet=agendaMicLevels(new Float32Array(512).fill(.025)),loud=agendaMicLevels(new Float32Array(512).fill(.15));
 assert.ok(quiet.every(n=>n>0));assert.ok(loud.every((n,i)=>n>quiet[i]&&n<=1));
 assert.equal(agendaMicLevels(new Float32Array(0)).length,11);
});
test("측정 해제 후 지연된 권한 응답의 트랙도 종료",async()=>{
 let resolve!:(s:MediaStream)=>void,stopped=0,contexts=0;
 const stream={getTracks:()=>[{stop:()=>{stopped++;}}]} as unknown as MediaStream;
 const stop=startAgendaMicMeter({acquire:()=>new Promise(r=>{resolve=r;}),context:()=>{contexts++;throw Error("unexpected");},frame:()=>0,cancelFrame:()=>{},onLevels:()=>{}});
 stop();resolve(stream);await Promise.resolve();await Promise.resolve();
 assert.equal(stopped,1);assert.equal(contexts,0);
});
test("측정 종료에서 프레임/소스/분석기/스트림/컨텍스트를 해제",async()=>{
 let stopped=0,closed=0,disconnects=0,cancelled=0;let frame:FrameRequestCallback|undefined,values:number[]=[];
 const stream={getTracks:()=>[{stop:()=>{stopped++;}}]} as unknown as MediaStream;
 const analyser={fftSize:512,disconnect:()=>{disconnects++;},getFloatTimeDomainData:(a:Float32Array)=>a.fill(.12)};
 const ctx={state:"running",createAnalyser:()=>analyser,createMediaStreamSource:()=>({connect:()=>{},disconnect:()=>{disconnects++;}}),close:async()=>{closed++;}} as unknown as AudioContext;
 const stop=startAgendaMicMeter({acquire:async()=>stream,context:()=>ctx,frame:fn=>{frame=fn;return 1;},cancelFrame:()=>{cancelled++;},onLevels:v=>{values=v;}});
 await Promise.resolve();await Promise.resolve();frame?.(100);assert.ok(values.every(n=>n>0));assert.equal(values.length,11);
 stop();stop();assert.deepEqual([stopped,closed,disconnects,cancelled],[1,1,2,1]);
});
