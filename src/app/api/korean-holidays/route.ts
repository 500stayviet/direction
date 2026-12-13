import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { baseKoreanHolidays, parseKoreanHolidayItems } from "@/lib/koreanHolidays";

// 공공데이터포털 한국천문연구원 특일 정보. 인증키는 서버 환경변수에만 보관.
export const GET=withApiErrorLog(async(request:Request)=>{
 const year=new URL(request.url).searchParams.get("year")??"";
 if(!/^20\d{2}$/.test(year))return NextResponse.json({ok:false},{status:400});
 const baseline=baseKoreanHolidays(year);
 const key=process.env.KASI_HOLIDAY_API_KEY?.trim();
 const reply=(holidays:Record<string,string>,source:"official"|"baseline")=>NextResponse.json({ok:true,holidays,source},{headers:{"Cache-Control":source==="official"?"public, max-age=3600, s-maxage=3600":"public, max-age=300, s-maxage=300"}});
 if(!key)return reply(baseline,"baseline");
 try{
  const url=new URL("https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo");
  url.searchParams.set("serviceKey",key);
  url.searchParams.set("solYear",year);
  url.searchParams.set("numOfRows","100");
  url.searchParams.set("pageNo","1");
  url.searchParams.set("_type","json");
  const res=await fetch(url,{next:{revalidate:86400},signal:AbortSignal.timeout(5000)});
  if(!res.ok)return reply(baseline,"baseline");
  const data=await res.json();
  if(String(data?.response?.header?.resultCode)!=="00"||!data?.response?.body)return reply(baseline,"baseline");
  const holidays=parseKoreanHolidayItems(data.response.body.items?.item,year);
  return reply({...baseline,...holidays},"official");
 }catch{return reply(baseline,"baseline");}
});
