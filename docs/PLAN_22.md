# PLAN 22 — 고객·매물 리스트 공통 조건 뱃지

- 기존 공유/매칭 윗선, 거래색 블록, 스와이프·상세·전화 선택·팀공유 전화 재확인 유지.
- 본문: 상단 희망지역/지번 → 평·방·화(매물 관리비 마지막) → 입주 → 대출·보증보험 작은 색 뱃지 → 주차·엘베·옵션 뱃지(매물 옵션만; 고객 저장 항목 없음) → 하단 금액·등록일. 짧은 이름, 촘촘한 2px 간격, 좁은 화면에서 줄바꿈 허용. 매매 주차·보증보험 미표시, 해당 없는 조건은 빈칸 없이 왼쪽 정렬. 매물 가능/유 초록·불가/무 빨강·미입력 회색, 고객 필요 초록·무관/미입력 회색. 실제 저장값만 사용.
- 매물 우측 전화 위 동일 청록 테두리 네비 버튼. 주소 터치도 유지, 기존 페이지 상위 NaviAppModal 연결, 구분된 버튼과 스와이프 유지. 묶음에도 네비·전화 버튼 유지.
- `src/lib/listCardPresentation.ts` 표시 전용 helper, `ListConditionBadges.tsx`, `PropertyListAddress.tsx`, `PropertyListCard.tsx`, `CustomerListCard.tsx`, `TeamPropertyGroupCard.tsx`. 상세·DB·매칭·접근권한 변경 없음.
- 단위/lint/build, 격리 SSR 및 가능한 320/430px UI 검증. 기존 실제 모바일 환경 및 인증 DB 검증 제한은 명시.
