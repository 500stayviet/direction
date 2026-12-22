/**
 * AI 비서 버튼·대화창 UI 게이트.
 * 기본은 꺼짐이다. 켜는 것은 별도 승인 대상이며, 켤 때만 NEXT_PUBLIC_AI_ASSISTANT_UI=1 로 지정한다.
 */
export const AI_ASSISTANT_UI_ENABLED =
  process.env.NEXT_PUBLIC_AI_ASSISTANT_UI === "1";
