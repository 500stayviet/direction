# PLAN.md — 현장동선 (Direction) 개선 작업 계획

## ① 작업 개요 (2줄 요약)

`PROJECT_STATUS.md` 3.2절의 5·6·7번 항목을 해결한다. (5) 비밀번호 재설정의 유저 조회를 `listUsers` 50페이지 순회에서 `admin.auth.admin.getUserById(id)` 단건 조회로 최적화하고, (6) 샘플 수집 API 두 곳에 익명 요청(`user_id: null`) 차단을 적용해 DB 스팸 적재를 방지하며, (7) 프로필(업장명·연락처) 수정 시 고객/매물 `payload` 내부의 `createdByShopName`·`createdByPhone` 스냅샷을 함께 최신화한다.

## ② 수정/생성할 정확한 파일 경로 목록

1. `src/app/api/auth/reset-password/route.ts` (수정)
2. `src/app/api/intake-samples/collect/route.ts` (수정)
3. `src/app/api/navi-meeting-samples/collect/route.ts` (수정)
4. `src/app/schedules/new/page.tsx` (수정 — navi 샘플 수집 호출에 Authorization 헤더 추가)
5. `src/app/api/auth/update-profile/route.ts` (수정)
6. (선택) `src/lib/intakeSampleCollect.ts` — `recordIntakeSample`이 토큰 없을 때 fetch 생략

> 신규 DB 변경이 필요한 경우에만 `supabase/migrations/028_*.sql` 신규 파일 추가 (기존 001~027 수정 금지).

## ③ 각 파일별 구체적 변경 로직

### (5) 비밀번호 재설정 유저 조회 최적화 — `src/app/api/auth/reset-password/route.ts`

- 현재 상태: `findAuthUserByUsername(admin, username)`(12~34행)가 `admin.auth.admin.listUsers({ page, perPage: 200 })`를 최대 50페이지 순차 호출. 핸들러는 이보다 **먼저** `profiles`에서 `id, password_hint`를 조회(104~108행)하고, 111행에서 `userId = (profile?.id as string) ?? authUser?.id`로 사용한다.
- 변경:
  - `findAuthUserByUsername`에 세 번째 인자 `knownUserId?: string`를 추가한다.
  - `knownUserId`가 주어지면 `admin.auth.admin.getUserById(knownUserId)`를 **1회** 호출해 `data.user`가 있으면 즉시 반환한다(단건 조회). `getUserById`가 null/에러이면 기존 `listUsers` 순회로 폴백한다.
  - `knownUserId`가 없을 때(profiles 행이 없는 이례 케이스)는 기존 `listUsers` 루프를 그대로 유지한다.
  - 호출부(110행)를 `const authUser = await findAuthUserByUsername(admin, username, profile?.id ?? undefined);`로 변경한다.
- 주의: 힌트 검증(120~123행)이 `authUser.user_metadata.password_hint`를 사용하므로, `getUserById` 결과의 `user_metadata`를 그대로 사용한다. `usernameToEmail` import는 폴백 경로에서 계속 사용되므로 유지.

### (6) 샘플 수집 API 익명 차단 — `intake-samples/collect/route.ts`, `navi-meeting-samples/collect/route.ts`, `src/app/schedules/new/page.tsx`

- 서버(두 route):
  - `const auth = await getAuthUserFromToken(getBearerToken(request));` 직후에 `if (!auth) return NextResponse.json({ ok: true, skipped: true });`를 추가한다.
  - 익명 요청을 401 대신 `{ ok: true, skipped: true }`(2xx)로 응답해 ① DB 적재 차단, ② `withApiErrorLog`의 4xx/5xx 에러 로그 스팸 방지, ③ 클라이언트 best-effort 흐름 비파괴를 동시에 만족시킨다.
  - `user_id: auth?.user.id ?? null` → `user_id: auth.user.id`로 변경(null 불가).
- 클라이언트(`src/app/schedules/new/page.tsx`, 300~304행):
  - 현재 `fetch("/api/navi-meeting-samples/collect")`를 **Authorization 헤더 없이** 호출 → 지금은 항상 `user_id: null`로 저장됨.
  - `@/lib/auth`의 `getAccessToken()`으로 토큰을 받아 `headers: { "Content-Type": "application/json", Authorization: \`Bearer ${token}\` }`를 추가하도록 변경한다(토큰이 없으면 fetch 생략해도 무방).
  - intake 쪽 `recordIntakeSample`(`src/lib/intakeSampleCollect.ts` 94~96행)은 이미 `accessToken`이 있으면 `Authorization` 헤더를 붙이고, `useIntakeApply.tsx`(108행)가 `getAccessToken()` 값을 넘기므로 정상 동작 유지.
- (선택·심화) IP/사용자 기준 Rate Limit: 익명 차단만으로 요구사항을 충족하나, 추가 강화가 필요하면 `getClientIp`(`src/lib/adminAuth.ts`) 기반으로 `auth_reset_attempts`와 유사한 제한을 적용할 수 있다(신규 마이그레이션 028 필요 시에만).

### (7) 프로필 수정 시 매칭풀 스냅샷 동기화 — `src/app/api/auth/update-profile/route.ts`

- 현재 상태: `syncCreatorDisplayName(admin, userId, name)`(9~31행)이 `customers`/`listed_properties`/`schedules`의 `created_by_name` 컬럼과 `workspace_members.display_name`만 갱신하고, `payload` 내부의 `createdByShopName`·`createdByPhone` 스냅샷은 갱신하지 않는다.
- 변경: 새 함수 `syncCreatorAgencySnapshots(admin, userId, shopName, phone)`를 추가한다.
  - 대상 테이블: `customers`, `listed_properties`만(스냅샷은 이 두 테이블에만 존재 — `schedules` 제외).
  - 각 테이블에서 `created_by = userId` AND `id not like DEMO_ENTITY_ID_LIKE`(데모 제외) 행을 `select("id, payload")`로 조회한다.
  - 각 행의 `payload`(jsonb)를 병합하여 `createdByShopName`·`createdByPhone`을 갱신한 뒤 `.update({ payload })`로 저장한다.
    - `createdByShopName`: `shopName`이 비어 있거나 `"현장동선"`이면 기존 값 유지(`src/lib/storage.ts`의 `withCreatorMeta`(218~227행) 및 `027` 마이그레이션과 동일 규칙).
    - `createdByPhone`: `phone`이 비어 있지 않을 때만 갱신.
  - 기존 `syncCreatorDisplayName`의 패턴을 따라 `user_id = userId` 케이스도 함께 갱신한다(등록자 동일 케이스 보정).
- 호출부: `syncCreatorDisplayName(admin, userId, name)` 호출(148행) 직후 `try { await syncCreatorAgencySnapshots(admin, userId, shopName, phone); } catch {}`를 추가한다(기존과 동일하게 실패 무시).

## ④ 절대 건드리지 말아야 할 주의사항

- `.env.local`/`.env*` 및 `SUPABASE_SERVICE_ROLE_KEY` 등 비밀키 열람·수정 금지.
- `supabase/migrations/001~027` 원본 SQL 수정 금지. DB 변경이 필요하면 `028_*.sql` 신규 파일.
- `reset-password`: 기존 브루트포스 잠금(`checkResetLock`/`recordResetFailure`/`clearResetFailures`, `auth_reset_attempts`)과 `deleted_accounts` 체크 로직을 훼손하지 말 것. `listUsers` 폴백 경로를 완전히 제거하지 말고 남겨둘 것.
- 샘플 수집: `withApiErrorLog` 래핑 유지. `DEMO_ENTITY_ID_LIKE` 제외, `shouldRecordIntakeSample`/`shouldRecordNaviMeetingSample` 스킵 동작, `hashIntakeSampleText`/`onConflict: "schedule_id"` upsert 동작 유지.
- `update-profile`: `applyMatchPoolRedaction`(`src/lib/matchPoolRedaction.ts`) PII 차단 규칙과 `profiles` entitlement 보호 트리거(`019`) 우회 금지. `"현장동선"` 상호 스냅샷 제외 규칙 유지.
- 클라이언트 `recordIntakeSample`의 "수집 실패 시 입력 흐름을 막지 않음"(catch 무시) 의미 유지.

## ⑤ 완료 후 테스트 방법

1. `npm run lint` 통과.
2. `npm run build` 통과.
3. `npm run test:unit` (`node --import tsx --test src/lib/*.test.ts`) — lib 변경이 없으면 기존 테스트 통과만 확인. 신규 lib 헬퍼를 추가하면 해당 `*.test.ts` 작성.
4. 수동 확인:
   - 비밀번호 재설정: 로그인 화면의 힌트 기반 재설정이 정상 동작하고, `profiles`에 `id`가 존재하는 경우 `getUserById` 단건 호출로 처리되는지 확인.
   - 샘플 수집: 로그인 상태에서 고객/매물 등록 시 `intake-samples/collect`, 일정 저장 시 `navi-meeting-samples/collect`가 실제 `user_id`로 기록되는지 관리자 파서 탭에서 확인. 비로그인(토큰 없이) curl 호출 시 `{ ok: true, skipped: true }` 반환 및 DB 미기록 확인.
   - 프로필 수정: `/account/edit`에서 업장명·전화 변경 후 기존 고객/매물 `payload`의 `createdByShopName`·`createdByPhone`이 갱신되고 매칭풀(`/api/match-pool`)에 최신 스냅샷이 반영되는지 확인.
5. E2E 실행 후 `npm run cleanup:e2e-users` / `npm run cleanup:test-data` 실행.
