# 일정 등록자 표시와 날짜·시간 다시 선택

| 항목 | 확인 결과 |
| --- | --- |
| Claude Code 구현 | src/app/navi/page.tsx에서 타인이 작성한 경우에만 공유자명을 표시한다. 공동중개 정보는 유지했다. src/components/TimePicker.tsx에서 공통 시간 휠의 숫자와 버튼을 조정했다. |
| 날짜 변경 | src/components/ScheduleDateTimePicker.tsx와 ScheduleAgendaComposer.tsx에서 날짜별 직접 등록 시 시간 휠을 먼저 띄우고 ‹ 버튼으로 달력을 열 수 있게 했다. 날짜와 시간을 함께 확정하고 취소 시 직전 확정값을 보존한다. 대화 입력 정책은 유지했다. |
| Codex 검수 | 날짜 변경 후 다시 열면 처음 날짜가 나타나는 오류를 재현해 Claude가 보완하고 e2e/schedule-agenda.spec.ts를 갱신했다. 단위 1,890개와 빌드 통과. lint 오류 0개, 기존 경고 13개. |
| 격리 Chromium | 예시 데이터에서 본인 등록자명 6건 숨김, 다른 팀원 및 공동중개 표시 유지 확인. 320·360·390·430px에서 휠 폭 284px, 숫자 16px 확인. 날짜 변경, 재진입, 시간 미선택, 취소, 중복 및 시간 변경, 연말에서 새해로 변경, 일반 등록과 기존 일정 수정을 확인했다. |
| 범위 | main에 U15만 반영한다. DB 변경 없음. 실제 계정 E2E 및 실기기 검증은 진행하지 않았다. |

[목록](../design-mockups/agenda-owner-after.png) · [시간 선택](../design-mockups/agenda-time-compact.png)
