export const AGENDA_CANCEL_QUESTION="작성 중인 일정을 취소할까요?";
/** 일반 저장 확인과 분리: 취소 여부가 명확한 응답만 소비한다. */
export function agendaCancelDecision(text:string):"yes"|"no"|null{
 const v=text.trim().replace(/[.,!?。！？]/g,"").replace(/\s+/g,"");
 if(/^(?:네|예|응|맞아|맞아요|그래|그래요|(?:네|예|응|그래|맞아)취소|취소하기|(?:(?:네|예|응|그래))?취소(?:해줘|해주세요|할게|할게요|해|합니다))$/.test(v))return "yes";
 if(/^(?:아니|아니요|아니오|아니에요|아냐|(?:(?:아니|아니요|아니오|아냐))?계속(?:작성)?(?:해|해줘|해주세요|할게|할게요)?|취소(?:안해|안할게|하지마|하지마세요)|뒤로|이전|다시)$/.test(v))return "no";
 return null;
}
