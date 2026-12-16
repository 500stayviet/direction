# 일정 시작시간 단일화

2026년 12월 16일 · PLAN U10

| 단계 | 결과 |
| --- | --- |
| Claude Code 구현 | scheduleAgenda와 agendaConversation에서 종료시간 입력·검증·패치를 제거했다. 같은 날 같은 시각에 시작하는 미종료 일정만 중복으로 판단한다. 수정 중인 일정은 제외한다. |
| 화면 | ScheduleAgendaComposer, ScheduleAgendaDetail, LegacyScheduleConflict, DailyAgendaPrompt, navi 목록에서 종료시간을 제거했다. 남은 추가 항목이 없는 기타일정은 옵션 버튼도 숨겼다. |
| Codex 검수 | 테스트의 중복 import를 발견해 Claude가 보완했다. 전체 단위 1,884개와 프로덕션 빌드 통과. lint 오류 0개, 기존 경고 13개. |
| 격리 Chromium | 320~430px 목록, 상세·모달의 시작시간만 표시, 직접·대화 입력의 종료시간 없는 저장, 같은 시작시각 중복 안내와 시간 변경, 시간대만 겹치는 경우 저장을 확인했다. 기존 일정 수정 후 원래 종료시간 값이 유지됐다. |
| 범위 | 기존 매물별 도착시간 및 완료 판정을 유지했다. main 커밋과 origin/main 푸시 대상은 U10에 한정했다. 운영 DB 변경 없음. 온라인 계정 E2E와 실기기 및 배포는 미검증이다. |

[시작시간만 표시한 일정 목록](../design-mockups/agenda-start-only.png)
