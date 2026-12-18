# K-1 일정 종류별 연락처

2026-12-18 · 기준 `main` 54d7264 · 작업 브랜치 `claude/schedule-redesign-k`

| 항목 | 결과 |
| --- | --- |
| Claude Code 구현 | `src/lib/types.ts`, `src/lib/scheduleAgenda.ts`, `src/components/ScheduleAgendaComposer.tsx`에 선택 연락처와 공동중개 연락처를 추가했다. 일정 수정에서 복원하고, 임장은 선택 매물의 방문 연락처를 기본값으로 쓴다. 연결 고객은 고객 레코드 전화번호를 표시한다. |
| 테스트 코드 | `src/lib/scheduleAgenda.test.ts`, `e2e/schedule-create.spec.ts`에서 종류별 입력·선택값·저장과 복원을 추가했다. `e2e/schedule-agenda.spec.ts`의 기존 계약 카드 선택자는 배지와 제목을 각각 검사하도록 수정했다. 원본 main에서 재현한 `src/lib/networkShare.test.ts`의 클래스 검사 오류는 사용자 승인 후 수정했다. |
| Codex 단위·빌드·lint | 전체 단위 테스트 2,085개 통과. Next.js 프로덕션 빌드와 타입 검사 통과. lint 오류 0개, 기존 경고 13개. |
| Codex 브라우저 | Chromium 320·360·390·430px에서 확정 시안 s1 기준으로 계약 화면의 고객 연락처와 공동중개 연락처 순서, 길이, 가로 넘침을 변경 전후 비교했다. 두 연락처는 네 폭에서 모두 잘 보였다. 320px의 긴 주소 입력값 끝이 일부 가려지는 기존 현상은 K-4 입력 레이아웃에서 재확인한다. |
| Codex 실제 저장 교차검증 | 마이그레이션 001~049를 적용한 별도 로컬 Supabase와 Chromium을 사용했다. 연결 고객 번호를 화면에 표시하고 일정에는 복사하지 않는 것, 고객 레코드 번호 변경의 재진입 반영, 임장 매물 연락처 자동 입력과 사용자 수정값의 DB 저장·재진입 복원을 확인했다. |
| 관련 E2E | `schedule-create`, `schedule-agenda`, `schedule-navi` 총 15개 통과. 기존 화면과 다른 안내 문구·선택자, 일정 미리보기와 겹치는 테스트 날짜를 고친 뒤 재실행했다. |

실기기에서는 전화 키보드와 하단 가림 여부를 확인할 수 있다. 상세의 전화·네비 버튼 크기와 매물 정보 접힘은 K-3, 입력 화면 최종 배치와 길안내 인자는 K-4에서 확인한다. 운영 DB와 배포는 사용하지 않았다.
