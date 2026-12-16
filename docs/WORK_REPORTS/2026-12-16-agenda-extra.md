# 방문 일정 요약 최종 반영

기존 main에서는 전체 주소를 이어 붙였다. 로컬 U13에서 추가한 고객명 옆 전화 버튼과 희망 조건을 유지하고 방문 매물 표시를 첫 주소와 나머지 건수로 바꿨다.

| 단계 | 결과 |
| --- | --- |
| Claude 구현 | src/app/navi/page.tsx와 src/lib/scheduleAgenda.ts에서 첫 주소만 표시하고 외 N건 공간을 확보했다. src/lib/scheduleAgenda.test.ts에 단일·다중·주소 미정 회귀 검사를 추가했다. 이전 src/components/ScheduleAgendaDetail.tsx의 고객 조건 및 매물 수 표기를 유지했다. |
| Codex 검수 | 단위 1,890개 통과, 프로덕션 빌드 통과, lint 오류 0개와 기존 경고 13개. 별도 전체 tsc는 U13 시점에 기존 테스트 오류 188개가 있었다. |
| 화면 | 격리 Chromium 320·360·390·430px에서 4곳과 6곳의 추가 건수, 미등록·단일 방문, 전화와 상세 동작 분리, 생략한 주소 검색, 상세의 전체 매물을 확인했다. |
| 범위 | 사용자 승인에 따라 main에 일정 변경만 반영한다. U14에서 온라인 테스트 일정은 읽기만 했다. 실기기 및 로그인한 온라인 화면은 별도 확인이 필요하다. |

[320px](../design-mockups/agenda-extra-320.png) · [390px](../design-mockups/agenda-extra-390.png)
