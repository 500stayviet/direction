export const AGENDA_METER_BARS=11;
export const EMPTY_AGENDA_METER=Array<number>(AGENDA_METER_BARS).fill(0);

/** 11개 시간영역 RMS: 무음은 0, 캡처한 실제 신호만 표시하며 메모리 외 저장하지 않는다. */
export function agendaMicLevels(samples:Float32Array):number[]{
 if(samples.length<AGENDA_METER_BARS)return [...EMPTY_AGENDA_METER];
 return Array.from({length:AGENDA_METER_BARS},(_,i)=>{
  const begin=Math.floor(i*samples.length/AGENDA_METER_BARS),end=Math.floor((i+1)*samples.length/AGENDA_METER_BARS);
  let sum=0;for(let k=begin;k<end;k++){const value=Number.isFinite(samples[k])?samples[k]:0;sum+=value*value;}
  const rms=Math.sqrt(sum/Math.max(1,end-begin));
  return Math.max(0,Math.min(1,Math.sqrt(Math.max(0,rms-0.004)*5)));
 });
}

type MeterEnv={
 acquire:()=>Promise<MediaStream>;
 context:()=>AudioContext;
 frame:(fn:FrameRequestCallback)=>number;
 cancelFrame:(id:number)=>void;
 onLevels:(values:number[])=>void;
};
/** 측정 전용. 캡처 완료가 늦거나 화면 이탈/오류가 발생해도 stream/AudioContext를 해제한다. */
export function startAgendaMicMeter(env:MeterEnv):()=>void{
 let closed=false,stream:MediaStream|null=null,context:AudioContext|null=null,source:MediaStreamAudioSourceNode|null=null,analyser:AnalyserNode|null=null,frame:number|null=null,last=0;
 const stopTracks=(s:MediaStream)=>{for(const track of s.getTracks())track.stop();};
 const stop=()=>{
  if(closed)return;closed=true;
  if(frame!==null)env.cancelFrame(frame);frame=null;
  source?.disconnect();analyser?.disconnect();
  if(stream){stopTracks(stream);stream=null;}
  if(context){void context.close().catch(()=>{});context=null;}
 };
 const run=async()=>{
  try{
   const acquired=await env.acquire();
   if(closed){stopTracks(acquired);return;}
   stream=acquired;context=env.context();
   analyser=context.createAnalyser();analyser.fftSize=512;
   source=context.createMediaStreamSource(stream);source.connect(analyser);
   if(context.state==="suspended")void context.resume().catch(()=>{});
   const samples=new Float32Array(analyser.fftSize);
   const tick=(now:number)=>{
    if(closed||!analyser||!context)return;
    try{
     if(now-last>=65){
      last=now;
      if(context.state==="running"){analyser.getFloatTimeDomainData(samples);env.onLevels(agendaMicLevels(samples));}
      else env.onLevels([...EMPTY_AGENDA_METER]);
     }
     frame=env.frame(tick);
    }catch{stop();env.onLevels([...EMPTY_AGENDA_METER]);}
   };
   frame=env.frame(tick);
  }catch{if(!closed){stop();env.onLevels([...EMPTY_AGENDA_METER]);}}
 };
 void run();return stop;
}
