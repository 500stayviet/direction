// 비용 추정은 캐시 미적용·보수 환율 1,650원/달러 기준, 100만분의 1원 단위.
// 공급자 가격 변동 시 운영자가 이 상수를 재검토한다.
export const SCHEDULE_AI_MAX_OUTPUT = 240;
export const SCHEDULE_AI_INPUT_MAX = 500;
export const SCHEDULE_AI_RATES = {input:0.3,output:1.2,krwPerUsd:1650};
export function estimatedScheduleAiMicros(inputTokens:number,outputTokens:number) {
 return Math.ceil((inputTokens*SCHEDULE_AI_RATES.input+outputTokens*SCHEDULE_AI_RATES.output)*SCHEDULE_AI_RATES.krwPerUsd);
}
export function reserveScheduleAiMicros(prompt:string) {
 // UTF-8 바이트 및 메시지 framing 여유를 토큰으로 잡는다.
 return estimatedScheduleAiMicros(new TextEncoder().encode(prompt).length+512,SCHEDULE_AI_MAX_OUTPUT);
}
export function redactScheduleAiText(text:string) {
 return text.replace(/(?:\+82[-\s]?)?(?:0?1[016789])[-\s]?\d{3,4}[-\s]?\d{4}/g,"[연락처 제외]").replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,"[연락처 제외]").replace(/\d{6}-?[1-4]\d{6}/g,"[개인번호 제외]");
}
