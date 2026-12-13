import { validDate } from "./scheduleAgenda";

export type HolidayMap = Record<string, string>;

// 우주항공청 2026·2027 월력요항 및 2026.4 노동절·제헌절 공휴일 지정 반영.
// 출처: https://astro.kasi.re.kr/kor/life/post/almanac?search_year=2027
// https://www.korea.kr/briefing/pressReleaseView.do?newsId=156768474
// 아래 연도는 공식 발표 기준의 오프라인 기본값이며 추후 임시 지정은 API에서 보완한다.
const BASE: Record<string, Record<string, string>> = {
 "2026": {
  "01-01":"신정","02-16":"설날 연휴","02-17":"설날","02-18":"설날 연휴","03-01":"삼일절","03-02":"대체공휴일",
  "05-01":"노동절","05-05":"어린이날","05-24":"부처님오신날","05-25":"대체공휴일","06-03":"지방선거","06-06":"현충일",
  "07-17":"제헌절","08-15":"광복절","08-17":"대체공휴일","09-24":"추석 연휴","09-25":"추석","09-26":"추석 연휴",
  "10-03":"개천절","10-05":"대체공휴일","10-09":"한글날","12-25":"성탄절",
 },
 "2027": {
  "01-01":"신정","02-06":"설날 연휴","02-07":"설날","02-08":"설날 연휴","02-09":"대체공휴일","03-01":"삼일절",
  "05-01":"노동절","05-03":"대체공휴일","05-05":"어린이날","05-13":"부처님오신날","06-06":"현충일","07-17":"제헌절",
  "07-19":"대체공휴일","08-15":"광복절","08-16":"대체공휴일","09-14":"추석 연휴","09-15":"추석","09-16":"추석 연휴",
  "10-03":"개천절","10-04":"대체공휴일","10-09":"한글날","10-11":"대체공휴일","12-25":"성탄절","12-27":"대체공휴일",
 },
};
export function baseKoreanHolidays(year:string):HolidayMap {
 return Object.fromEntries(Object.entries(BASE[year]??{}).map(([date,name])=>[year+"-"+date,name]));
}

export function shortHolidayName(name:string) {
 const value=name.trim();
 if(value.includes("대체공휴일"))return "대체공휴일";
 if(value.includes("임시공휴일"))return "임시공휴일";
 if(/기독탄신일|성탄절|크리스마스/.test(value))return "성탄절";
 if(value==="1월 1일"||value==="1월1일")return "신정";
 if(/전국동시지방선거/.test(value))return "지방선거";
 return value.slice(0,24);
}
type ApiItem={locdate?:unknown;dateName?:unknown;isHoliday?:unknown};
/** 정부 응답의 실제 공휴일만 사용, 연도 및 날짜 검증. */
export function parseKoreanHolidayItems(raw:unknown,year:string):HolidayMap {
 const rows=Array.isArray(raw)?raw:raw&&typeof raw==="object"?[raw]:[];
 const result:HolidayMap={};
 for(const item of rows) {
  if(!item||typeof item!=="object")continue;
  const {locdate,dateName,isHoliday}=item as ApiItem;
  const d=String(locdate??"");
  if(isHoliday!=="Y"||!/^\d{8}$/.test(d)||!d.startsWith(year)||typeof dateName!=="string"||!dateName.trim())continue;
  const date=d.slice(0,4)+"-"+d.slice(4,6)+"-"+d.slice(6);
  if(!validDate(date))continue;
  const name=shortHolidayName(dateName);
  if(result[date]&&!result[date].split(" · ").includes(name))result[date]+=" · "+name;
  else if(!result[date])result[date]=name;
 }
 return result;
}
