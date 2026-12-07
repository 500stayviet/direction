# CLAUDE.md — Claude Code 토큰 절약 & PLAN 실행 전용 규칙

> **스택:** Next.js `16.2.12` (App Router) · React `19` · TS `5` · Tailwind `4` · Supabase · Web Push · Tesseract · DeepSeek · Playwright

## 1. 작업 실행 규칙 (필수)
1. **전체 프로젝트 스캔 금지:** 별도 지시가 없는 한 전체 폴더나 모든 파일을 한꺼번에 탐색하지 마라.
2. **`PLAN.md` 우선 실행:** 작업 시작 시 반드시 루트의 `PLAN.md`만 먼저 읽고, 어떤 파일을 어떻게 수정할지 **5줄 이내**로 요약해 사용자에게 확인받은 뒤 명시된 대상 파일만 열어 수정하라.
3. **최소 파일 읽기:** 수정 대상 파일과 직접 `import`된 최소한의 관련 파일만 열어라. (`node_modules`, `.next`, `dist`, 로그, lock 파일 읽기 절대 금지)
4. **필요 시 발췌 참조:** 전체 현황은 `PROJECT_STATUS.md`, 상세 규칙은 `AGENTS.md`에 있으나 꼭 필요한 경우에만 해당 섹션만 발췌해 확인하라.
5. **간결 보고:** 응답은 수정한 파일 경로와 변경 핵심만 **3줄 이내**로 간결하게 보고하라.

## 2. 절대 수정 금지 · 핵심 불변 규칙
- `.env*` 및 적용된 `supabase/migrations/001~027` 원본 SQL 수정 금지 (DB 변경 시 `028_*.sql` 이후 신규 추가).
- `src/lib/constants/site.ts` 사업자 정보 및 의도적 게이트(`SITE_SHARE_UI_ENABLED`, `SIGNUP_EVENT_SECTION_UNLOCKED`, `NAVI_REMEMBER_ENABLED`) 무단 수정 금지.
- `/api/match-pool`의 `applyMatchPoolRedaction`, API `withApiErrorLog`, 마이크(`IntakeTalkModal`) AI 미사용, `service_role` 서버 전용 유지.
- `src/lib/` 수정 후 `npm run test:unit`, `npm run lint`, `npm run build` 검증 · E2E 후 `npm run cleanup:e2e-users` 필수.
