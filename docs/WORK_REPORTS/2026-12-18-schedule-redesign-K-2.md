# K-2 일정 불러오기 하단 시트

2026-12-18 · 작업 브랜치 `claude/schedule-redesign-k`

| 항목 | 결과 |
| --- | --- |
| Claude Code 구현 | `src/components/ScheduleLoadSheet.tsx`, `src/components/ScheduleAgendaComposer.tsx`, `src/components/VisitPropertyPicker.tsx`, `src/lib/scheduleLoadSheet.ts`에서 탭과 검색, 요약 행, 선택 후 일정에 반영하는 흐름을 구현했다. 방문은 여러 매물 선택과 협업 매물 공용 공개 정보를 쓰고, 방문 외는 내부 후보를 사용한다. |
| 테스트 코드 | `src/lib/scheduleLoadSheet.test.ts`에 탭과 검색, 매칭 제외, 팀 배지를 검증하는 테스트를 추가했다. `e2e/schedule-agenda.spec.ts`에 고객을 검색하고 불러온 결과가 등록 화면에 표시되는 사례를 추가했다. |
| Codex 단위·lint·빌드·E2E | 전체 단위 2,085개 및 신규 단위 6개, 일정 E2E 16개 통과. lint 오류 0개, 기존 경고 13개. K-2 최종 프로덕션 빌드와 타입 검사 통과. |
| Codex 교차검증 | 격리 Supabase의 기존 고객·매물 카드와 일정 양방향 매칭 탭이 같은 조건에서 모두 1건을 표시했다. 탭 행에서 해당 실제 고객·매물을 확인하고 선택값이 일정 입력 화면에 반영됐다. 방문 외 일정의 대조 범위는 내부 후보만 적용했다. |
| Codex 화면 | Chromium 320·360·390·430px에서 K-1과 K-2 화면을 렌더링해 s3 시안과 탭 순서, 검색, 라디오, 고정 선택 버튼을 대조했다. 360px에서 평형 숫자와 단위가 갈라지는 문제를 고쳤다. |

실기기 검색 키보드, 물리 뒤로가기, 외부 협업이 포함된 운영 계정은 확인하지 않았다. 테스트는 격리된 로컬 Supabase에서 실행했다.
