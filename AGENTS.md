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
- **역할 분리:** Claude Code는 `PLAN.md`에 명시된 구현과 필요한 테스트 코드 작성·수정까지 담당한다. 변경 결과를 넘겨받은 Codex가 코드 검수와 해당 단계의 단위 테스트·lint·build·필요한 E2E 실행을 맡는다. 구현 중 확인이 필요한 관련 테스트만 Claude Code가 실행할 수 있으며, 실행 결과는 Codex가 재사용한다. `PROJECT_STATUS.md` 최신화·120줄 압축은 기획/관리 담당(GPT Codex / DeepSeek)이 수행한다.
1. **`PLAN.md` 작성/갱신:** 사용자와 수정·개발 방향을 논의한 뒤 사용자가 **"플랜 정리해 줘"** 또는 **"PLAN 업데이트해 줘"**라고 말하면, 코드는 직접 수정하지 말고 Claude Code가 즉시 실행할 수 있도록 루트의 `PLAN.md`를 최신 논의 내용으로 덮어쓴다.
2. **`PLAN.md` 필수 5항목:** ① 작업 개요(2줄 요약), ② 수정/생성할 정확한 파일 경로 목록, ③ 각 파일별 구체적 변경 로직, ④ 절대 건드리지 말아야 할 주의사항, ⑤ 완료 후 테스트 방법 (`CLAUDE.md`가 최소 파일만 읽도록 경로를 정확히 명시).
3. **`PROJECT_STATUS.md` 최신화:** 작업 완료 후 사용자가 **"현황 업데이트해 줘"**라고 하면 변경된 파일만 확인해 `PROJECT_STATUS.md`를 최신화한다.

## 7. Codex의 Claude Code 세션 클리어 안내

- 사용자가 Claude Code에 맡길 명령을 요청하거나 진행 상황을 공유하면, Codex는 `PLAN.md`의 작업 순서를 확인하고 현재 단계, 바로 다음 단계, 어느 작업과 검증이 끝나면 세션을 클리어하기 좋은지 함께 안내한다.
- Claude Code의 완료 보고나 검증 결과를 받으면 계획의 완료 조건과 대조한다. 클리어 지점에 도달했다면 `지금 클리어해도 됩니다`라고 명시하고 다음에 붙여 넣을 단계와 인수인계를 알려준다. 초기 범위 승인, 미완료 구현, 실패한 필수 검증은 완료로 보지 않는다. 다음 단계가 방금 만든 함수나 화면을 곧바로 재사용하고 대화가 짧으면 같은 세션에서 이어갈 수 있음을 안내한다.
- 클리어 후에는 `완료 단계 / 변경 파일 / 재사용할 함수·컴포넌트 / 검증 결과 / 남은 작업`만 넘긴다. 구현 범위가 달라지면 현재 `PLAN.md`에 맞춰 클리어 지점을 다시 판단한다. Codex는 별도의 Claude 세션을 자동으로 감시하지 않으므로, 사용자가 공유한 보고와 확인 가능한 작업 상태를 바탕으로 안내한다.

## 8. Codex의 Claude Code 결과 검토 및 플랜 반영

- Claude Code 협업 문맥에서 사용자가 단계 완료, 변경 파일, 검증 결과, 남은 작업이 담긴 메시지를 붙여 넣으면 `Claude의 완료 보고` 또는 `검증해 줘`라는 별도 표시 없이도 완료 보고로 보고 검토를 시작한다. `아직 수정하지 않았습니다`, `진행해도 될까요?`처럼 착수 전 상태가 명확하면 승인 요청으로 보고 계획과 범위를 검토한 뒤 붙여 넣을 답변을 제공한다. 문맥으로 구별하기 어려울 때만 확인한다.
- 사용자가 전달한 단계별 작업 결과지는 Claude Code의 보고로 취급한다. Codex가 직접 구현하거나 검증한 내용과 구분해 설명한다. 해당 `PLAN.md` 단계와 실제 변경 파일·직접 호출부를 대조하고, 필요한 경우 관련 테스트를 확인하거나 실행한다. 보고에 나온 문제, 기존 실패, 이번 변경으로 생긴 문제, 확인하지 못한 동작을 근거에 따라 구별한다.
- 오류의 재현 여부와 다음 단계에 미치는 영향은 Codex가 직접 확인한다. 필요한 경우 테스트를 재실행하고, 확인된 문제의 재현 조건·기대 동작·검증 기준을 `PLAN.md`에 기록한다. Claude Code에는 확정한 수정 범위를 맡기고, 완료 보고를 받은 Codex가 수정 결과를 다시 확인한다.
- 현재 단계의 완료 조건이나 다음 단계의 전제에 영향을 주는 긴급 수정은 `PLAN.md`의 작업 순서에서 기존 다음 단계 바로 앞에 독립된 다음 실행 작업으로 삽입한다. 수정 이유, 대상 파일, 검증 조건을 기록하고 그 수정의 실행 명령을 먼저 전달한다. Claude에 맡긴 작업이면 완료 보고와 실제 변경·검증 결과를 확인하고, Codex가 구현을 맡은 경우에는 직접 수정하고 검증한다. 긴급 수정이 완료된 뒤 기존 다음 단계로 이어간다.
- 현재 작업을 막지 않는 문제는 알맞은 후속 단계에 추가한다. 원인 또는 정책이 미확정인 내용은 확인할 질문과 영향을 기록한다. 기존 항목과 겹치면 갱신하고, 사용자가 확정한 정책은 유지한다. 이 검토에서 필요한 계획 보완은 별도 플랜 갱신 요청을 기다리지 않고 반영한다.
- 보고 검토를 마치면 진행 가능 여부, 먼저 고칠 항목 또는 나중에 할 항목, 다음 Claude 명령, 클리어 시점을 알려준다. Claude에 맡긴 구현은 계획과 지시로 이어가며, 사용자가 별도로 요청하면 Codex가 코드를 수정한다.

## 9. Codex의 Claude Code 명령 작성 원칙

- Codex는 사용자와 요구사항을 확정하고 `PLAN.md`에 작업 순서·범위·완료 기준을 정리한다. Claude Code는 지정된 구현과 필요한 테스트 코드 작업을 마치면 변경 내용과 발견 사항을 보고한다. Codex는 해당 단계의 검증을 실행하고 결과를 계획에 대조해 다음 작업을 결정한다. 플랜에 검증 명령이 적혀 있으면 별도 지시가 없는 한 Codex의 완료 확인에 적용한다. 이미 확정한 기획을 Claude에게 다시 맡기거나 완료된 구현을 중복 작업으로 지시하지 않는다. 범위를 바꿔야 하면 Codex가 사용자 의도에 맞춰 계획과 다음 지시를 갱신한다.
- 사용자가 붙여 넣을 Claude Code 명령은 Codex가 완성한다. 기본 형식은 `PLAN.md의 N번만 진행해 주세요.`이며, 이미 계획이나 직전 승인 범위에 명시된 구현 세부사항, 테스트 목록, 공통 지침은 명령에서 반복하지 않는다.
- 보고 검토에서 새로 확인한 필수 수정이나 검증 조건은 먼저 `PLAN.md`의 해당 단계 또는 선행 작업에 기록한 뒤, 명령에서는 그 번호와 실행 순서만 짧게 지정한다. 현재 요청에만 적용되는 예외, 승인 조건 또는 다음 단계 진행 조건이 있을 때만 한두 문장을 덧붙인다.
- 승인 요청에 답할 때는 승인 여부를 먼저 쓰고 이번에 달라진 조건만 전달한다. 같은 세션의 인수인계는 반복하지 않고, 클리어한 뒤 새 세션에는 필요한 인수인계만 붙인다. 사용자에게는 그대로 붙여 넣을 명령과 클리어 시점을 제공한다.
- **복사 가능한 Claude 명령 필수:** 사용자가 Claude의 작업 계획·승인 요청·완료 보고를 붙여 넣으면 별도 요청이 없어도 매번 검토 결과와 함께 `Claude에게 전달할 명령어` 제목 아래 `text` 코드 블록으로 완성된 명령을 제공한다. 승인하는 경우 명령 자체에 승인 문구와 정확한 PLAN.md 단계(그 단계만 진행), 이번에 추가된 조건(있는 경우), `완료 검증은 Codex가 맡습니다.`를 포함한다. 승인하지 않는 경우에는 수정할 계획 또는 선행 작업을 명령으로 제공한다. 명령 블록 밖에 Claude 세션 클리어 여부를 명시한다. 단순 승인 설명만 하고 복사 가능한 명령을 누락하지 않는다. 모든 작업이 끝나 Claude에 전달할 다음 작업이 없으면 그 사실과 클리어 가능 여부를 명시한다.

## 10. Codex의 사용자 조치 안내

- 서버·DB·Git 등에서 오류가 나면 Codex가 먼저 원인과 영향 범위를 확인하고, 이미 권한이 있는 안전한 복구는 직접 진행한다. 사용자가 직접 해야 하는 로그인·권한 승인·운영 설정·원격 저장소 조치 등이 확인되면 바로 알린다.
- 안내에는 확인한 오류 또는 차단 이유, 막힌 작업, 사용자가 해야 할 구체적인 조치와 완료 후 확인할 사항을 적는다. 비밀키나 비밀번호의 원문을 보내 달라고 요청하지 않는다. 사용자의 조치가 필요한 동안 독립적으로 진행할 수 있는 작업은 계속하고, 조치가 끝나면 막힌 작업의 재검증부터 이어간다.
