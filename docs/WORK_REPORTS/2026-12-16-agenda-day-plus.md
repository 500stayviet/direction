# 날짜별 일정 추가와 시간 필수 선택

2026년 12월 16일 · PLAN U9 및 검수 보완 1~4

| 구분 | 결과 |
| --- | --- |
| 시안과 구현 | Codex가 [시안](../design-mockups/agenda-day-plus.html)을 수정하고 Claude Code가 일정 소스와 단위·E2E 테스트를 작성했다. |
| 일정 목록 | src/app/navi/page.tsx에서 예정일별 우측 + 하나와 빈 날짜의 전체 폭 일정 추가를 적용했다. 시간·종류·대상·주소를 분리하고 전화와 팀공유를 유지했다. |
| 등록 | src/app/schedules/new/page.tsx, ScheduleAgendaComposer, ScheduleDateTimePicker, agendaConversation에서 날짜별 등록 시 날짜를 고정했다. 시간 확정 전 후속 입력과 저장을 차단한다. 일반 등록에서는 달력과 기존 양식을 유지하며 시작 시간 없이 방문 매물 단계 진입과 저장을 막는다. |
| 모달 | DailyAgendaPrompt와 scheduleAgenda에서 한국시간 오전 9시 이후 오늘부터 모레까지 남은 일정을 표시한다. 오늘이 비어도 내일이나 모레에 일정이 있으면 표시한다. |
| Codex 검증 | 단위 1,883개 통과. 빌드와 병행할 때 기존 알림 테스트가 한 번 실패해 해당 파일 43개와 전체를 단독 재검사했다. 빌드 통과, lint 오류 0개와 기존 경고 13개. |
| 격리 Chromium | 실제 컴포넌트와 예시 데이터, 모의 저장소로 320·360·390·430px 목록, 날짜별 진입, 시간 취소·확정·중복 변경, 일반 달력, 3일 모달 및 숨김을 확인했다. 문자 대화에서 날짜를 다시 묻는 문제와 저장 버튼 가림을 보완했다. 390px에서 17일 고정 후 다른 날짜를 입력해도 17일 15시로 저장됐다. |
| 범위 | main 커밋 및 origin/main 푸시 대상은 U9와 관련 자료만 포함한다. 운영 DB 변경 없음. 온라인 계정 E2E, 실기기 음성·키보드, 배포는 미검증이다. |

[320px 목록](../design-mockups/agenda-verified-320.png) · [390px 목록](../design-mockups/agenda-verified-390.png) · [다가오는 일정](../design-mockups/agenda-verified-modal.png)
