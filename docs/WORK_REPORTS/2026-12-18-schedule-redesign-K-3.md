# K-3 일정 목록과 상세

2026-12-18 · 작업 브랜치 `claude/schedule-redesign-k`

| 항목 | 결과 |
| --- | --- |
| Claude Code 구현 | `src/app/schedules/page.tsx`, `src/components/ScheduleAgendaDetail.tsx`, `src/lib/scheduleAgenda.ts`, `src/lib/visitScheduleProperties.ts`에서 주소가 포함된 목록과 상세 카드, 전화·네비 버튼, 조건 비교·접힘을 구현했다. `src/lib/matchCustomerProperty.ts`에서는 기존 판정 함수의 export만 추가했다. |
| 테스트 코드 | `src/lib/scheduleAgenda.test.ts`, `src/lib/visitScheduleProperties.test.ts`, `e2e/schedule-agenda.spec.ts`, `e2e/helpers.ts`에 관련 검증을 추가했다. |
| Codex 단위·lint·빌드·E2E | 전체 단위 2,092개, 일정 E2E 18개 통과. lint 오류 0개와 기존 경고 13개. 최종 프로덕션 빌드와 타입 검사 통과. |
| Codex 화면 | Chromium 320·360·390·430px에서 목록·계약 상세·방문 상세를 변경 전후 비교했다. 주소 순서와 글자 넘침, 기본 접힘과 수정 후 복귀, 전화·네비 44px를 확인했다. 매물을 불러온 계약 상세의 기존 `현장 네비 시작` 링크도 유지했다. |
| Codex 교차검증 | 격리 DB에서 등록 매물을 불러와 저장했다. 관리비와 포함 항목, 입주, 대출·보증보험·주차·엘베, 옵션, 메모, 평형, 방·화가 복원됐다. 대출 조건 불충족 매물은 매칭 탭에서 제외되고 상세의 대출 칩에 ✓가 붙지 않았다. 옵션 ✓는 고객 희망 옵션과의 일치만 나타낸다. 매매에는 보험과 주차를 표시하지 않는다. |
| Codex 전화·네비 | 등록 고객 레코드의 번호로 `tel:`을 만들고, 매물 네비 요청의 주소 인자에 건물명·호실이 섞이지 않았다. 앱 실행 전 검증용 요청을 가로채서 확인했다. |
| 검증 중 보완 | 날짜가 비어 있을 수 있는 기존 일정 타입 오류, 펼쳐 본 상세에서 수정 후 돌아올 때의 접힘, 320px 등에서 진했던 경계와 분리선, E2E 미리보기 가림과 선택자 중복을 수정했다. |

실기기에서는 전화 앱과 네비 앱 전환, 긴 주소에서 버튼을 누르기 쉬운지 확인할 수 있다. 운영 DB와 배포는 사용하지 않았다.
