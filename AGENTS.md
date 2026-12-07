<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# 현장동선 (Direction) — Gemini & Codex 작업 지침서

## 1. 기술 스택 및 명령어
- **스택:** Next.js `16.2.12` (App Router), React `19.2.4`, TypeScript `5`, Tailwind CSS `4`, Supabase (`@supabase/supabase-js`, `@supabase/ssr`), Tesseract.js `7`, `web-push`, Playwright
- **실행/검증:** `npm run dev` (`localhost:3000`) · `npm run lint` · `npm run build` · `npm run test:unit` (`node --import tsx --test src/lib/*.test.ts`) · `npm run test:e2e`
- **테스트 정리:** `npm run cleanup:e2e-users` · `npm run cleanup:test-data` (`.env.local` 대상 DB — E2E 후 필수 실행)

## 2. 주요 폴더 위치
- `src/app/` — App Router 화면 (`/`, `/customers`, `/properties`, `/navi`, `/schedules`, `/account`, `/admin`, `/about`, `/terms`)
- `src/app/api/` — Route Handlers (`auth/`, `workspace/`, `match-pool/`, `alerts/`, `cron/`, `push/`, `intake-ai/`, `geocode/`, `demo/`, `admin/`)
- `src/components/` — UI 컴포넌트 (`AppShell`, `PropertyEditor`, `CustomerForm`, `Intake*Modal`, `admin/`, `ads/`, `ui/`)
- `src/lib/` · `src/hooks/` — 비즈니스 로직·파서·알림·스토리지 및 커스텀 훅
- `supabase/migrations/` (`001`~`027`) · `public/` (`manifest*.webmanifest`, `sw.js`) · `e2e/` · `scripts/` · `docs/`

## 3. 절대 수정·우회 금지 규칙 (`PROJECT_STATUS.md` 참조)
1. **환경·비밀키 파일 금지:** `.env.local`, `.env*` 열람·커밋·수정 금지. `SUPABASE_SERVICE_ROLE_KEY`, `DEEPSEEK_API_KEY`, `ADMIN_SESSION_SECRET`, `VAPID_PRIVATE_KEY` 등은 서버 전용이며 클라이언트(`NEXT_PUBLIC_*`)로 노출 금지.
2. **적용 완료 마이그레이션 수정 금지:** `supabase/migrations/001~027` 원본 SQL 수정 금지. DB 변경 시 `028_*.sql` 이후 새 번호 파일로 추가.
3. **핵심 보안·정합성 장치 유지:**
   - 모든 Route Handler에 `withApiErrorLog` (`src/lib/appErrorLog.ts`) 유지.
   - `/api/match-pool`의 `applyMatchPoolRedaction` 개인정보 차단(고객명·전화·비밀번호·메모·`createdByName` 제거, 상호·동·중개사 전화만 노출) 유지.
   - `profiles` entitlement 보호 트리거(`019`) 및 `user_id`/`workspace_id` 잠금 트리거(`013`) 우회 금지.
   - `src/lib/constants/site.ts`의 사업자 법적 정보(`SITE`) 임의 변경 금지.
4. **의도적 기능 게이트 임의 해제 금지:** `SITE_SHARE_UI_ENABLED = false` (`src/lib/siteShare.ts`), `SIGNUP_EVENT_SECTION_UNLOCKED = false` (`src/app/signup/page.tsx`), `NAVI_REMEMBER_ENABLED = false` (`src/lib/navi.ts`), `NEXT_PUBLIC_ADSENSE_ENABLED` 무단 활성화 금지.
5. **인테이크 마이크 원칙:** `IntakeTalkModal.tsx` / `src/lib/intakeSteps.ts`는 규칙 기반이며 DeepSeek AI 연결 금지.

## 4. 기존 기능 디버깅·수정 코딩 규칙
- 작업 전 `PROJECT_STATUS.md`에서 현재 구현 상태와 알려진 미비점을 먼저 확인한다.
- Next.js 16 규약 준수: 동적 라우트 `params`는 Promise(`await params`)로 처리하고, 클라이언트 전용 모듈(`storage.ts`, `auth.ts`)을 서버 컴포넌트에서 import하지 않는다.
- `tesseract.js`는 `next.config.ts`의 `serverExternalPackages`를 유지하고 브라우저 동적 import로만 사용한다.
- 상태 동기화는 `subscribeAuthChange` · `teamAlerts.ts` · `entityCache.ts` 단일 경로를 탄다.

## 5. 역할별 작업 컨벤션
- **Antigravity Gemini (UI · 전체 구조 · 기획/정합성 검토):**
  - `AppShell` (`max-w-[430px]`, `#F9FAFB`, `StickyActionBar` safe-area), 상세 `PageHeader` `titlePlacement="below"`, 팀공유 노출 조건(멤버 2명+, `demo_*` 제외), `/navi/[scheduleId]` 광고 제외 원칙 준수.
  - UI/약관 문구와 실제 구현(`023` 탈퇴 30일 쿨다운 등) 및 `docs/PRODUCT_ROADMAP.md` 정합성 검증.
- **ChatGPT Codex (백엔드 · 에러 디버깅 · 단위 코드 수정):**
  - Route Handler 입력 검증·HTTP 상태 코드·`createAdminClient()`(`service_role`) 권한 경계 및 PII 마스킹 준수.
  - `src/lib/` 수정 시 `*.test.ts` 갱신 후 `npm run test:unit`, `npm run lint`, `npm run build` 통과 검증.

## 6. 자동 문서 관리 규칙 (필수 — Claude Code 협업)
- **`PLAN.md` 작성 전 필수 확인:** `PLAN.md`를 작성하기 전에는 반드시 수정 대상이 될 실제 소스 파일과 호출부(import/API 요청)를 먼저 직접 열어서 현재 코드와 타입 구조를 확인한 뒤 계획을 작성한다. (추측으로 파일 경로나 함수명을 적지 않는다.)
- **`PROJECT_STATUS.md` 최신화 원칙:** "현황 업데이트해 줘" 지시를 받으면 전체 코드를 다시 읽지 말고 방금 수정된 파일만 확인해 `PROJECT_STATUS.md`를 최신화한다. 이때 `PROJECT_STATUS.md` 전체 분량이 **120줄 이내**를 유지하도록 해결 완료된 미비점(3.2절)은 삭제하고 중복·장황한 설명을 압축해 Claude Code의 토큰 소모를 최소화한다.
- **역할 분리:** 구현 담당(Claude Code)은 `PLAN.md` 기반 코드 수정과 `npm run build` 검증까지만 수행하며 `PROJECT_STATUS.md`를 직접 수정하지 않는다. 코드 검수 및 `PROJECT_STATUS.md` 최신화·120줄 압축은 기획/관리 담당(GPT Codex / DeepSeek)이 수행한다.
1. **`PLAN.md` 작성/갱신:** 사용자와 수정·개발 방향을 논의한 뒤 사용자가 **"플랜 정리해 줘"** 또는 **"PLAN 업데이트해 줘"**라고 말하면, 코드는 직접 수정하지 말고 Claude Code가 즉시 실행할 수 있도록 루트의 `PLAN.md`를 최신 논의 내용으로 덮어쓴다.
2. **`PLAN.md` 필수 5항목:** ① 작업 개요(2줄 요약), ② 수정/생성할 정확한 파일 경로 목록, ③ 각 파일별 구체적 변경 로직, ④ 절대 건드리지 말아야 할 주의사항, ⑤ 완료 후 테스트 방법 (`CLAUDE.md`가 최소 파일만 읽도록 경로를 정확히 명시).
3. **`PROJECT_STATUS.md` 최신화:** 작업 완료 후 사용자가 **"현황 업데이트해 줘"**라고 하면 변경된 파일만 확인해 `PROJECT_STATUS.md`를 최신화한다.
