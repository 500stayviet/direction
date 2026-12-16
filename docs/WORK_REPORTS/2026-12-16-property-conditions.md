# 2026-12-16 매물 조건과 채팅 주차비

| 구분 | 결과 |
| --- | --- |
| T4 구현 | Claude Code가 PropertyBrief.tsx에서 조건 이름과 상태 색을 고객상세에 맞추고 상태 문구는 화면 읽기용으로 유지했다. format.ts의 공통 비용 계산을 보완하고 serverInquiryOwnCard.ts 및 inquiryMatchCards.ts에 매물 상세용 주차비를 연결했다. propertyInquiry.test.ts 및 e2e/property-detail-design.spec.ts 검증 항목을 갱신했다. |
| T4 검수 | Codex가 매물상세에 남은 별도 계산을 발견해 Claude Code 보완 후 재검수했다. 유료 표기는 Codex가 월 5만원 형식으로 정리했다. 관리비 포함, 별도 주차비 없음, 금액 미입력을 구별한다. 등록 검증상 적용되는 필수 조건은 선택해야 하며 누락 상태는 회색이다. |
| Codex 화면 검사 | 격리 Chromium에서 320·390·430px × 내·상대 매물 × 8개 조건 48건 통과. 매물상세 및 채팅 상세, 목록·축소 카드의 비용 미표시를 확인했다. |
| Codex 자동 검사 | build 통과, lint 오류 0개 및 경고 13개. 전체 단위 1752건 중 1751건 통과. 변경 전에도 실패했던 serverHomeUpdates.test.ts의 홈 법령 미리보기 1건이 남았다. 주차비 테스트 통과. |
| 반영 범위 | main 로컬 변경. 커밋·푸시·배포 및 DB 변경 없음. 이번 작업에서 실제 계정 간 E2E와 실기기 검증은 수행하지 않았다. |
