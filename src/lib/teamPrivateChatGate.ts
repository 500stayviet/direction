/**
 * '팀원 비공유' 매칭의 채팅 문의. DB 054가 운영에 적용되어야 방을 만들 수 있다.
 * 054 운영 적용 확인(2026-12-25) 뒤 사용자 승인으로 켰다. 문제가 있으면 false로 되돌리고 배포한다.
 * 전화는 이 스위치와 무관하다.
 */
export const TEAM_PRIVATE_CHAT_ENABLED: boolean = true;
