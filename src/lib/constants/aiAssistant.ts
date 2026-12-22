/**
 * AI 비서 버튼·대화창 UI 게이트.
 * 테스트 단계라 기본은 켜짐이다(2026-12-22 사용자 승인). 끄려면 NEXT_PUBLIC_AI_ASSISTANT_UI=0 으로 지정한다.
 */
export const AI_ASSISTANT_UI_ENABLED =
  process.env.NEXT_PUBLIC_AI_ASSISTANT_UI !== "0";
