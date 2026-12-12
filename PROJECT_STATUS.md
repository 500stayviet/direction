# 현장동선 (Direction) — 프로젝트 현황 정밀 진단서

> **분석 기준:** 코드베이스(`src/`, `supabase/migrations/001~027`, `public/`, `.github/`, `scripts/`, `e2e/`) 직접 검증 결과 (2026-12-07 기준).  
> **참고:** 본 프로젝트는 Chrome 확장 프로그램이 없으며, **모바일 웹앱(PWA, 최대 폭 430px) + Service Worker(`public/sw.js`) + Next.js API + Supabase** 구조로 구성되어 있습니다.

---

## 최신 인수인계 (2026-12-12 · PLAN 13)
- PLAN 13(11·12 통합) 구현을 main에 반영했다(15c663b). Codex 연결이 끊긴 상태여서 Claude 모바일이 직접 구현했다.
  - 신규 고객 대화 카드: 자동 이동과 자동 듣기를 없애고 ‘다음’을 눌러야 넘어간다. 조작부는 카드 바로 아래에 둔다.
  - 고객 금액·평형 인식: ‘3000에 50’ 같은 월세 쌍, ‘2억부터 3억까지’ 범위, 평형 칸의 숫자만 답한 경우를 인식한다.
  - 매매 고객 주차 제외: 질문·검증·대화·메시지·매칭·표시에서 모두 뺐다.
  - 공용 확인 화면: 한 페이지 행 목록으로 바꿨다.
- 검증 상태: 단위 테스트 1,437건 중 1,432건 통과(신규 82건). 실패 5건은 이 환경에 Supabase 패키지가 없어서 생기며 main에서도 똑같이 실패한다. **lint·build·E2E(customer-talk-cards, intake-message-parser, register-choice-ui)는 미실행.** 실기기 음성·키보드·스크린리더 미측정. 근거: `docs/WORK_REPORTS/2026-12-12-plan13-11-12.md`.
- 다음: Codex가 main에서 공식 검증을 하고 실기기를 점검한다. 한글 숫자 평형(‘이십오’)은 미지원이며 별도 작업 후보다.

## 이전 인수인계 (2026-12-09)
- 8-9~8-12 구현·코드 검증 완료: 채팅 미읽음, 거래 종료·30일 보관, 개별 인앱 알림 일회 표시, 채팅방 내 목록 숨김/재등장. Codex: 단위 테스트 886건 통과, lint 오류 0·경고 16, build 성공, 032~034 격리 PostgreSQL 및 320/430px 헤더·스와이프/모달 격리 브라우저 검증 통과. 실제 두 계정·모바일 검증은 남음.
- 운영 적용: 사용자 보고 033·034 적용 완료 및 INQUIRY_CLEANUP_ENABLED/NEXT_PUBLIC_INQUIRY_RETENTION_NOTICE=true 설정 완료. 032 적용 여부와 실제 배포·정리 실행은 별도 확인 필요. 033 적용 자체로 만료 조회 제외 및 신규 문의 시 만료 방 삭제가 시작된다.
- **운영 정책:** 사용자 설명 확정 — 30일 삭제 기능의 운영 적용은 유지하고, 전체 기능 개발 완료 후 출시 전 이용약관·개인정보처리방침·법적 보존 의무를 종합 검토한다. 사용자는 033 적용 및 두 설정 true 등록을 보고함. `docs/CHAT_RETENTION_POLICY.md`에 30일 정책·법정 보존 예외·백업 확인 절차 보존. 정책 확인과 실제 자동 정리 실행 검증 필요. 채팅방 수동 정리는 구현 완료, 운영 검증 대기.

## 1. 구현 완료된 화면(URL 경로별) 및 실제 작동 기능

### 1.1 일반 사용자 앱 화면

| 경로 | 파일 | 실제 작동 기능 |
|---|---|---|
| `/` | `src/app/page.tsx` | 로그인/비로그인 분기 헤더(`내정보`/`로그아웃` vs `로그인`/`회원가입`), 업장명(`현장동선` 제외)·일일 인사(`getDailyGreeting`), 빠른 실행 4카드(고객·매물·방문일정·네비), 계약 마감 임박 모달(`CONTRACT_DEADLINE_DAYS=45`, `sessionStorage` 1일 1회), 고객·매물·일정 캐시 워밍, AdSense 배너(`home`), 사업자 푸터(`SiteFooter`) |
| `/login` | `src/app/login/page.tsx` | 아이디/비밀번호 로그인(`/api/auth/login`), 자동로그인 토글(`realty_auto_login_v1`), 앱 설치 안내(`InstallAppGuide`), 비밀번호 힌트 검증 기반 비밀번호 재설정 모달(`/api/auth/reset-password`) |
| `/signup` | `src/app/signup/page.tsx` | 아이디 실시간 중복확인(`/api/auth/check-username`), 작성 임시저장(`signupDraft`), 약관 동의, 업장명 정규화(`공인중개사사무소` 자동 접미), 가입(`/api/auth/register`), **※ 이벤트/추천인 입력 섹션은 `SIGNUP_EVENT_SECTION_UNLOCKED = false`로 잠금 상태** |
| `/customers` | `src/app/customers/page.tsx` | 고객 검색(이름·전화·금액·입주일), 계약완료 하단 정렬, 좌/우 스와이프(삭제·계약완료), 팀 공유 칩 토글, 미확인 매칭/팀공유 알림 뱃지, 스크롤 타겟 하이라이트(`?scrollMatch=1`, `?scrollShare=`) |
| `/customers/new` | `src/app/customers/new/page.tsx` | 고객 등록 폼(`CustomerForm`), 선호위치(서울 구/동 다중 선택), 빈 양식 공유 모달(`BlankFormModal`), 메시지 붙여넣기/음성/사진 OCR 인테이크 반영, 중복 연락처 체크 |
| `/customers/[id]` | `src/app/customers/[id]/page.tsx` | 고객 브리핑(`CustomerBrief`), 조건 매칭 매물 목록(`groupedMatchesForCustomer`: 내 매물/팀 매물 + 사이트내 풀), 팀 공유 토글(멤버 2명+일 때만 노출), 수정/복원(`?restore=1`)/소프트 삭제 |
| `/properties` | `src/app/properties/page.tsx` | 매물 검색(주소·호실·단지명·유형·거래·입주일), 계약완료 하단 정렬, 좌/우 스와이프(삭제·계약완료), 팀 공유 칩 토글, 알림 뱃지 |
| `/properties/new` | `src/app/properties/new/page.tsx` | 매물 등록(`PropertyEditor`: 원룸~건물·토지 유형별 동적 필드, 방/화장실, 관리비, 건물/토지 면적·호수, 협력부동산, 공동현관/호실 비밀번호), 동일 주소+호실 중복 체크, 팀 공유 확인 모달(`TeamShareConfirmModal`), 빈 양식 모달 |
| `/properties/[id]` | `src/app/properties/[id]/page.tsx` | 매물 브리핑(`PropertyBrief`), 조건 매칭 고객 목록(`MatchingCustomersSection`), 매물 공유 텍스트 생성(`SharePropertyModal`), 팀 공유 토글, 수정/복원/소프트 삭제 |
| `/navi` | `src/app/navi/page.tsx` | 방문 일정 목록, 정렬 전환(`방문일순` / `등록순`), 스와이프 삭제/방문종료, 팀 공유 칩 토글, 알림 뱃지 |
| `/schedules/new` | `src/app/schedules/new/page.tsx` | 고객 선택 또는 게스트(`고객없음`) 방문 일정 생성, 최대 6개 매물 슬롯(`MAX_SCHEDULE_PROPERTIES`), 매물리스트 불러오기(`PropertyLoadPicker`)·매칭 매물 픽(`MatchingPropertyPickModal`), 도착 시간 연쇄 계산(`arriveTime.ts`), 추정 구간 이동거리/시간(`distance.ts`), 저장 시 네비 미팅 샘플 자동 수집(`/api/navi-meeting-samples/collect`) |
| `/schedules/[id]` | `src/app/schedules/[id]/page.tsx` | 방문 일정 상세·수정·삭제·공유(`SharePropertyModal`), 순차 내비게이션 진행 상태(단일 매물 30분 경과 완료 표시 포함), 팀 공유 토글 |
| `/navi/[scheduleId]` | `src/app/navi/[scheduleId]/page.tsx` | **현장 리드 모드**(하단 탭바 숨김): 매물 스텝 인디케이터, 현장 고객 원클릭 전화(`PhoneChip`), 매물 브리핑 + 원클릭 네비 앱 연결(`NaviAppModal`: 티맵·네이버지도·카카오맵), 다음 매물 이동 |
| `/account` | `src/app/account/page.tsx` | 내 정보·요금/얼리버드 배지(`PlanBadge`), 비밀번호 힌트 보기(`PasswordReveal`), 팀 공유 공간 생성/참여/코드 재발급(5분 TTL)/팀명 변경/멤버 보기, 알림 스위치(`AccountNotificationSettings`, Web Push 구독), 로그아웃, 회원탈퇴 모달(`계정삭제에 동의합니다`) |
| `/account/edit` | `src/app/account/edit/page.tsx` | 업장명·이름·전화번호·비밀번호 힌트 수정 (`/api/auth/update-profile`) |
| `/about` | `src/app/about/page.tsx` | 서비스 소개 및 사용설명(`#guide`), AdSense 배너(`about`) |
| `/terms` | `src/app/terms/page.tsx` | 이용약관·개인정보·광고·면책 4탭(`?tab=privacy\|ads\|disclaimer`, `?from=login\|signup`) |

### 1.2 관리자 화면 & 기타 공개 라우트

| 경로 | 파일 | 실제 작동 기능 |
|---|---|---|
| `/admin` | `src/app/admin/page.tsx` | 별도 관리자 로그인(`/api/admin/login`, HMAC 12h 세션, 실패 5회 30분 잠금) & 전용 PWA(`manifest-admin.webmanifest`). **11개 탭:** 가입자(`accounts`), 매물(`properties`), 상세검색(`search`), 팀(`teams` — 멤버 강퇴), 삭제(`deleted` — 소프트 삭제/탈퇴 계정 복원), 데이터(`data` — 데모 시드 복구·E2E 테스트 데이터 정리), 직원(`staff` — super 전용), 이벤트(`events` — 얼리버드·프로모 코드), 파서(`parser` — 매물고객 인테이크/네비 미팅 샘플 조회·export·검토완료·초기화·백필), 에러(`errors` — `app_error_logs`), 로그(`logs` — `audit_logs` 조회/내보내기). `super` 역할만 PII 마스킹 해제(감사로그 기록)·복원·직원관리 가능 |
| `/ads.txt` | `src/app/ads.txt/route.ts` | AdSense `pub-` ID 설정 여부에 따라 `ads.txt` 동적 텍스트 응답 |

### 1.3 API 라우트 목록 (`src/app/api/`)

- **인증·계정:** `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/check-username`, `/api/auth/reset-password`, `/api/auth/update-profile`, `/api/auth/delete-account`, `/api/auth/account-status`
- **워크스페이스(팀):** `/api/workspace/status`, `/api/workspace/create`, `/api/workspace/join`, `/api/workspace/reissue`, `/api/workspace/rename`
- **매칭·알림·푸시:** `/api/match-pool`, `/api/alerts/dispatch`, `/api/cron/alerts`, `/api/push/subscribe`, `/api/push/unsubscribe`
- **입력 보조·지오코딩·데모:** `/api/intake-ai` (DeepSeek `deepseek-v4-flash`), `/api/intake-samples/collect`, `/api/navi-meeting-samples/collect`, `/api/geocode` (Kakao REST → Nominatim 폴백), `/api/demo/seed`
- **관리자:** `/api/admin/login`, `/api/admin/summary`, `/api/admin/accounts`, `/api/admin/accounts/[id]`, `/api/admin/accounts/[id]/entities`, `/api/admin/accounts/[id]/entities/[entityId]`, `/api/admin/properties`, `/api/admin/teams`, `/api/admin/teams/[id]`, `/api/admin/deleted`, `/api/admin/deleted/seed-test`, `/api/admin/deleted-accounts`, `/api/admin/staff`, `/api/admin/staff/[id]`, `/api/admin/promo-campaigns`, `/api/admin/promo-codes`, `/api/admin/promo-codes/[id]`, `/api/admin/audit-logs`, `/api/admin/audit-logs/export`, `/api/admin/audit/pii-reveal`, `/api/admin/error-logs`, `/api/admin/intake-samples/{,clear,export,mark-reviewed}`, `/api/admin/navi-meeting-samples/{,backfill,clear,export,mark-reviewed}`, `/api/admin/cleanup-e2e-data`, `/api/admin/restore-demo-seed`
- 모든 주요 API 라우트는 `withApiErrorLog`(`src/lib/appErrorLog.ts`)로 래핑되어 4xx/5xx 응답을 `app_error_logs`에 기록합니다.

### 1.4 외부 연동 및 PWA 구성

- **Supabase:** Auth(`@users.direction.app` 가상 이메일 매핑), PostgreSQL + RLS, Realtime(`customers`, `listed_properties`, `schedules`, `profiles`)
- **인테이크 입력 보조:**
  - **메시지:** `parseIntakeText` 규칙 파서 → `intakeAiLeftover` → 조건부 `/api/intake-ai` (DeepSeek API, 사용자당 8/분·40/시·80/일 제한)
  - **사진:** 브라우저 `tesseract.js` (`kor+eng` OCR, `next.config.ts`의 `serverExternalPackages`) → `normalizeOcrIntakeText` → 동일 파이프라인
  - **마이크(대화):** 브라우저 Web Speech API(`SpeechRecognition`) + `intakeSteps.ts` 단계별 파싱 (**AI 호출 없음**)
- **네비·지오코딩:** `/api/geocode` (`KAKAO_REST_API_KEY` 주소/키워드 검색 → OSM Nominatim 폴백) + 딥링크(`tmap://`, `nmap://`, `kakaomap://`)
- **Web Push & Cron:** `web-push`(VAPID) + `public/sw.js` + `.github/workflows/cron-alerts.yml`(매시 정각 `/api/cron/alerts` 호출)
- **광고:** Google AdSense (`AdSenseScript`, `AdBanner`, `AdConsentNotice` — `NEXT_PUBLIC_ADSENSE_ENABLED=true`일 때만 동작)
- **테스트·운영 스크립트:** `src/lib/*.test.ts` 단위 테스트(`node --import tsx --test`), `e2e/*.spec.ts` Playwright E2E(26개 스펙), `scripts/` 운영·정리 도구(`cleanup-e2e-users.mjs`, `cleanup-test-data.mjs`, `restore-demo-seed.ts` 등)

---

## 2. DB 테이블 구조 및 데이터 흐름 요약

### 2.1 테이블 목록 (`supabase/migrations/001~027`)

| 구분 | 테이블 | 핵심 컬럼·제약 및 RLS/권한 |
|---|---|---|
| **회원** | `profiles` | `id`(FK `auth.users`), `username`(소문자 unique), `shop_name`, `display_name`, `phone`, `password_hint`, `navi_preference`, `recent_customer_ids`, `demo_seed_version`, `ui_prefs`(알림 읽음·팀공유 숨김), `last_seen_at`, `plan_tier`, `matching_enabled`, `promo_source`. 본인만 SELECT/INSERT/UPDATE, **트리거(`trg_protect_profile_entitlements`)로 `plan_tier`/`matching_enabled`/`promo_source` 클라이언트 수정 차단**. Realtime 활성(`026`) |
| **업무 데이터** | `customers`, `listed_properties`, `schedules` | PK `(user_id, id)`, `payload`(jsonb), `workspace_id`, `workspace_shared`(opt-in boolean), `created_by`, `created_by_name`, `deleted_at`, `deleted_by`. RLS: **본인 행 항상 접근 + 같은 워크스페이스 팀원은 `workspace_shared = true`만 SELECT/UPDATE**. 트리거(`prevent_entity_identity_change`)로 일반 클라이언트의 `user_id`/`workspace_id` 변경 차단. Realtime 활성(`014`) |
| **팀 공간** | `workspaces`, `workspace_members` | `workspaces`: `share_code`(대문자 unique), `share_code_expires_at`(5분 TTL). `workspace_members`: PK `(workspace_id, user_id)` + `user_id` unique(1인 1팀). 멤버만 SELECT, 쓰기는 `service_role` API 전용 |
| **계정 탈퇴/보안** | `deleted_accounts`, `auth_reset_attempts` | `deleted_accounts`: 탈퇴 스냅샷 + 30일 재가입 쿨다운(`023`, `username_taken` RPC 연동). `auth_reset_attempts`: 비밀번호 힌트 재설정 브루트포스 잠금. `service_role` 전용 |
| **관리자·감사** | `admin_users`, `admin_login_attempts`, `audit_logs`, `app_error_logs` | 관리자 계정(`super`/`staff`), IP+ID 로그인 잠금, 감사로그, API 400~599 에러 로그. 모두 `service_role` 전용 |
| **프로모/추천** | `promo_campaigns`, `promo_codes`, `promo_redemptions`, `referrals` | 얼리버드 캠페인·코드 발급·사용 이력·추천인 기록(`018`). 모두 `service_role` 전용 |
| **파서 샘플** | `intake_parse_samples`, `navi_meeting_parse_samples` | 메시지/사진 파싱 원문(`raw_hash`, 마스킹) 및 네비 일정 스냅샷(`schedule_id` unique), 상태(`new`/`exported`/`reviewed`). `service_role` 전용 |
| **Web Push** | `push_subscriptions`, `alert_push_log` | 기기별 Web Push endpoint/키 및 `kind` (`match`\|`newMatch`\|`share`) + `pair_key` 중복 발송 방지 로그(`024`, `025`). `service_role` 전용 |

### 2.2 핵심 데이터 흐름

1. **인증·세션:** `/api/auth/login`이 `service_role`로 Supabase Auth 로그인 → 클라이언트는 `realty_app_auth_v1`(localStorage) + `realty_app_user_v1`(화면용 쿠키) 유지 + `subscribeAuthChange`로 홈/하단바/알람 상태 동기화. `AccountSuspendedGate`가 주기적으로 `/api/auth/account-status`로 정지/탈퇴 여부(`deleted` 시 세션 정리) 및 `last_seen_at` 동기화.
2. **엔티티 CRUD & 실시간 동기화:** `src/lib/storage.ts`가 Supabase 직접 조회/upsert(소프트 삭제는 `deleted_at` 세팅) 후 `entityCache.ts` 갱신. 화면이 `visible`일 때 `EntityRealtimeSync`가 Postgres 변경을 구독해 캐시 반영. 팀원 공유 항목을 내 목록에서 "삭제"하면 원본은 유지하고 `profiles.ui_prefs.hides`에 숨김 ID를 저장.
3. **매칭 풀 & 개인정보 차단:** `useMatchPoolEntities`가 `/api/match-pool` 호출 → 서버(`serverWorkspaceEntities.ts`)가 같은 `workspace_id`의 **비공유 항목 포함** 전체를 조회한 뒤 `applyMatchPoolRedaction`으로 타인(partner) 데이터의 고객명·전화·임대인/임차인 연락처·비밀번호·메모·등록자 개인명을 제거하고 상호·동·등록중개사 전화 스냅샷만 반환.
4. **알림 & Web Push:**
   - **인앱:** `TeamAlertsSync`가 캐시/매칭풀 변화를 계산해 `teamAlerts.ts`에 반영 → `BottomTabBar` 뱃지·`AlertBanner`·파비콘·브라우저 Notification 동기화.
   - **백그라운드 푸시:** 저장 직후 클라이언트 → `POST /api/alerts/dispatch` 즉시 발송 + GitHub Actions 1시간 cron → `GET /api/cron/alerts` 백업 발송 → `public/sw.js` 수신 및 딥링크(`/?scrollMatch=`, `/?scrollShare=`) 이동.

---

## 3. 미완성·게이트/더미 상태 및 버그·미비점 목록

### 3.1 코드가 존재하나 비활성화(게이트/"준비 중") 또는 더미 상태인 부분

| 항목 | 위치 | 현재 상태 |
|---|---|---|
| **사이트내공유 UI** | `src/lib/siteShare.ts` | `SITE_SHARE_UI_ENABLED = false`, `SITE_SHARE_CARD_BADGE_ENABLED = false` (`"사이트내공유 준비중"`). 2단계 유료 타업장 풀 출시 전까지 의도적으로 숨김. (동일 업장 내 매칭 엔진은 활성) |
| **회원가입 이벤트/프로모 입력 UI** | `src/app/signup/page.tsx` | `SIGNUP_EVENT_SECTION_UNLOCKED = false`로 아코디언 펼침 잠금(`"준비 중"`). 백엔드(`promoCodes.ts`)도 `PROMO_SIGNUP_ENABLED=true`일 때만 코드/추천인 파싱 (`early_bird` 캠페인은 별도 자동 적용) |
| **네비 앱 기억하기 & 카카오내비** | `src/lib/navi.ts`, `src/components/NaviAppModal.tsx` | `NAVI_REMEMBER_ENABLED = false`로 "항상 이 앱으로 열기" 비활성(매번 선택). `kakaonavi`는 `disabled: true`이며 선택 UI에서 제외됨 |
| **관리자 비번 초기화 이메일 발송** | `src/app/admin/page.tsx`, `src/app/api/admin/accounts/[id]/route.ts` | 이메일 수집/발송 미구현(`"이메일 발송 · 준비중"`). 관리자 화면에 10자리 임시 비밀번호를 출력해 수동 전달 |
| **팀 공유 공간 셀프 나가기** | `src/app/account/page.tsx` | `나가기` 버튼은 이메일 문의 모달(`bek94900@gmail.com`)만 띄움. 실제 탈퇴/제거는 `/api/admin/teams/[id]`(`remove-member`)를 통해 관리자만 실행 가능 |
| **Google AdSense 광고** | `src/lib/adsense.ts`, `src/components/ads/*` | 승인 전 `NEXT_PUBLIC_ADSENSE_ENABLED=false` 기본 비활성 상태 |
| **체험용 데모 시드** | `src/lib/demoSeedPayload.ts`, `src/app/api/demo/seed/route.ts` | 가입 직후 생성되는 `demo_*` 접두어 더미 데이터(7일 TTL, 팀 공유·관리자 통계 제외) |

### 3.2 다듬어야 할 버그 · 한계 · 문서/코드 불일치

1. **문구 vs DB 정책 불일치 (탈퇴 아이디 재사용):**
   - `supabase/migrations/023_withdrawn_username_cooldown.sql` 및 `src/lib/withdrawnAccount.ts`는 탈퇴 후 **30일 쿨다운 뒤 동일 아이디 재가입 허용**으로 구현되어 있으나, `src/app/about/page.tsx`(77행) 및 `src/app/terms/page.tsx`(194, 344, 539행)에는 여전히 *"탈퇴/삭제된 아이디는 재사용할 수 없습니다"*로 안내되고 있습니다.
2. **문서 vs 코드 불일치 (README · 매물 기본값 · 마이그레이션):**
   - `README.md`는 *"선호 앱은 LocalStorage에 기억"*이라고 설명하나 실제로는 `NAVI_REMEMBER_ENABLED = false`입니다.
   - `docs/APP_BRIEF_FOR_AI.md`는 `createEmptyProperty()`의 대출·보증보험·주차 기본값이 `"무"`라고 적혀 있으나, 실제 `src/lib/constants.ts`(391~445행)에서는 `parkingType`/`loanAvailable`/`insuranceType`/`elevator`가 `undefined`이고 `petAllowed`만 `"무"`입니다.
3. **구간 이동거리/시간 추정 휴리스틱 (`src/lib/distance.ts`):**
   - `buildRouteSummary`와 `findSmarterRouteHint`는 실제 도로 경로/거리 API가 아니라 `partnerAgency.dong` 일치 여부와 주소 문자열 겹침 비율, 시내 평균 `22km/h + 3분` 고정식으로 추정합니다.
4. **관리자 매물 검색 범위 누락 위험 (`src/app/api/admin/properties/route.ts`):**
   - 검색어(`q`) 입력 시 DB JSONB 쿼리 없이 최근 `fetchLimit`(기본 200, 최대 500건)만 가져와 JS에서 필터링하므로 데이터가 쌓이면 오래된 매물이 검색되지 않습니다.
5. **CI 파이프라인 테스트 커버리지 (`.github/workflows/ci.yml`):**
   - 현재 CI는 `npm run lint`와 `npm run build`만 실행하며 `npm run test:unit` 및 `npm run test:e2e`는 자동 실행되지 않습니다. (또한 `docs/AGENT_HANDOFF_INTAKE_PARSER.md`에 기재된 `extractBuildingNameMemo` 등 중복 룰 제거 작업이 후속 과제로 남아 있습니다.)
