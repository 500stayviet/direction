# 현장동선 (Direction) 프로젝트 현황

2026-12-22 · direction main `5521b3c` · 화면·API·DB 정적 대조 및 비서 범위 재검토. [기능 지도](docs/AI_ASSISTANT_FEATURE_MAP.md) · [비서 계획](docs/PLAN_AI_ASSISTANT.md) · [결정 기록](docs/AI_ASSISTANT_HANDOFF.md)
기준은 `src/app` 경로 목록, 해당 화면·직접 연결된 처리기, `supabase/migrations` 001~051의 정의다. 운영 DB 적용 상태와 배포 결과는 미확인이다. 비서 실행 기능은 계획 단계다.

## 2026-12-12 표에서 달라진 점

1. 홈의 빠른 실행 4개와 /navi 목록 설명을 교체했다. `HomeUpdatesCarousel.SHORTCUTS`는 3개, `BottomTabBar`의 일정 탭은 /schedules다. `ScheduleNewEntry`는 신규·구형 입력을 분기하고 `SCHEDULE_KINDS`는 임장 포함 6종이다.
2. 채팅·소식·가입 2단계·비서 틀과 API 목록을 반영했다. `src/app/api`에 75개 라우트가 있고 예전 /api/demo/seed 파일은 없다. 두 AI 경로는 `aiProvider.callAiJson`을 쓴다.
3. 028~051의 공유·복구, 영구 삭제, 문의, 사용량, 소식, 알림 표를 추가했다. 특히 039의 삭제는 계약완료 복구와 다르고 049의 배너 선점은 050~051의 확인과 다르다.

이전 기록은 12월 9일 문의 수명·숨김, 12월 12일 PLAN 13(`15c663b`) 고객 대화 카드·금액/평형·매매 주차 제외·공통 확인 화면이다. 당시 단위 1,432/1,437, lint·빌드·E2E 미실행 기록을 현재 통과 근거로 쓰지 않는다.

## 1. 화면과 API

### 1.1 화면 24개

경로마다 `src/app/<경로>/page.tsx`가 진입점이다. 루트는 `src/app/page.tsx`다. 수정은 상세 내부 상태로 열린다.

| 경로 | 화면·근거 | 현재 동작 |
|---|---|---|
| / | HomePage · HomeUpdatesCarousel | 로그인 분기, 인사·내정보, 고객/매물/일정 등록, 뉴스·시행 법령, 희망 입주 시작 45~30일 전 안내, 기능 안내·광고·푸터 |
| /updates/[category] | UpdatesPage | news 이전/최신, legal 상태·기관·추가 조회. serverHomeUpdates에서 공개 자료 조회 |
| /updates/[category]/[slug] | UpdateDetailPage | 소식 상세·출처·적용 정보·목록 복귀 |
| /login | LoginPageInner | 로그인·자동 로그인·설치 안내·힌트 기반 재설정 |
| /signup | SignupConsentPage | 필수 약관·개인정보, 선택 전화 공개 동의 |
| /signup/input | SignupInputPage | 동의 인계 확인·중복 조회·가입. 이벤트 입력 잠금 |
| /customers | CustomerListPageInner | 이름·전화·금액·입주일 검색(matchesQuery), 거래/공유 필터, 매칭 수, 공유, 계약완료·복구, 삭제/숨김 |
| /customers/new | NewCustomerPage | 단계 입력·확인·빈 양식, 같은 전화 차단, 공유 범위 선택·저장 |
| /customers/[id] | CustomerDetailPageContent | 브리핑·조건별 매칭·제외/취소, 소유자 수정·복구, 공유·영구 삭제/숨김 |
| /properties | PropertyListPageInner | 주소·호실·건물명·유형·거래·입주 검색(matchesPropertyListQuery), 거래/공유·동일 호실 묶음, 전화·네비, 매칭·계약완료·복구·삭제/숨김 |
| /properties/new | NewPropertyPage | 유형별 단계 등록·구조 주소·중복 확인·공유 범위·저장 |
| /properties/[id] | PropertyDetailPageContent | 매물 요약·연락·공유 미리보기, 고객 매칭, 수정·복구·삭제/숨김 |
| /schedules | SchedulesPage | 날짜별 예정·기록·검색·휴일·오늘/내일 데이터·날짜별 추가·공유·종료/복구·삭제/숨김 |
| /schedules/new | ScheduleNewEntry | 기본 직접/대화 입력, 방문·계약서·잔금·입주·임장·기타. 오늘 이후 유효한 date만 고정. customerId 값 또는 legacy=1이면 구형 방문 동선 |
| /schedules/[id] | ScheduleDetailInner | scheduleKind 있으면 ScheduleAgendaDetail, 없으면 구형 상세. 수정·복구, 방문지·동선, 완료/공유/삭제는 분기별 차이 |
| /navi/[scheduleId] | FieldLeadPage | 현장 순서·전화·주소 네비·다음 매물·홈. /navi 단독 page.tsx 없음, 별도 리디렉션 미확인 |
| /chat | ChatListView | 검색·더 보기·미읽음·숨김/재등장 |
| /chat/new | DraftChat | 문의 준비·기존 방 복귀 또는 첫 발송 |
| /chat/[threadId] | ChatThreadView | 대화·이전 내역·읽음·실패 재시도·전화, 종료/만료 처리 |
| /account | AccountPage | 요금·힌트·팀/코드·알림 설정·로그아웃·탈퇴 |
| /account/edit | AccountEditPage | 업장·이름·전화·힌트 및 계정 전화 공개 동의/철회 |
| /about | AboutPage | 서비스 소개·#guide·문의·광고 |
| /terms | TermsPageInner | 이용·개인정보·광고·면책, 로그인/가입 복귀 |
| /admin | page.tsx의 Tab | 계정·매물·팀·삭제·데이터·직원·이벤트·파서·에러·로그 10개 타입 값. 별도 관리자 세션, 비서 제외 |
| 공통 (경로 외) | AppShell · BottomTabBar | 홈/고객/매물/채팅/일정, 동기화·배너·DailyAgendaPrompt의 오늘~모레 미종료 일정 안내. 로그인 사용자 비서 버튼·말풍선·창, 입력/마이크/전송 비활성 |
| /ads.txt (페이지 외) | ads.txt/route.ts | 광고 텍스트 응답 경로. 운영 응답 미확인 |

### 1.2 API 75개

근거는 각 경로의 `src/app/api/…/route.ts`다. 일반 44개는 export와 withApiErrorLog를 대조했다. 관리자 31개는 경로 목록만 확인했다. DB 직접 호출은 이 수에 포함하지 않는다.

| 묶음 | 메서드와 경로 | 경계 |
|---|---|---|
| 인증·계정 (9) | GET/PUT `/api/account/public-contact`<br>GET `/api/auth/account-status`<br>POST `/api/auth/check-username` · `/api/auth/delete-account` · `/api/auth/login` · `/api/auth/logout` · `/api/auth/register` · `/api/auth/reset-password` · `/api/auth/update-profile` | 본인 세션·가입·계정 복구·번호 공개 동의 |
| 팀 (5) | POST `/api/workspace/create` · `/api/workspace/join` · `/api/workspace/reissue` · `/api/workspace/rename`<br>GET `/api/workspace/status` | 멤버십과 코드 수명 검사 |
| 매칭 (5) | POST `/api/customer-match-counts` · `/api/property-match-counts`<br>GET `/api/match-pool` · `/api/network-match-alerts` · `/api/network-matches` | 건수·가림 처리된 풀·협업 후보와 변경 알림 |
| 문의 (7) | POST `/api/property-inquiries/[threadId]/hide` · `/api/property-inquiries/[threadId]/read-status` · `/api/property-inquiries/[threadId]/read` · `/api/property-inquiries/prepare`<br>GET/POST `/api/property-inquiries/[threadId]/messages` · `/api/property-inquiries`<br>GET `/api/property-inquiries/unread` | 참여자·읽음·숨김·수명 경계 |
| 알림 (6) | POST/GET `/api/alerts/acknowledgements`<br>POST `/api/alerts/banner-claim` · `/api/alerts/dispatch` · `/api/push/subscribe` · `/api/push/unsubscribe`<br>GET `/api/alerts/preview` | 구독·발송·선점·확인 동기화는 별도 처리 |
| 등록·일정 (7) | GET `/api/geocode` · `/api/korean-holidays` · `/api/schedules/network-properties`<br>POST `/api/intake-ai` · `/api/intake-samples/collect` · `/api/navi-meeting-samples/collect` · `/api/schedule-ai` | 입력 보조·샘플·달력·주소·제한된 매물 선택 |
| 홈·버전 (2) | GET `/api/app-version` · `/api/home-updates` | 공개 소식·앱 버전 |
| 자동 작업 (3) | GET `/api/cron/alerts` · `/api/cron/home-updates` · `/api/cron/inquiry-cleanup` | 예약 호출 인증 필요, 운영 주기 미확인 |
| 관리자 계정·업무 (11) | `/api/admin/accounts/[id]/entities/[entityId]` · `/api/admin/accounts/[id]/entities` · `/api/admin/accounts/[id]` · `/api/admin/accounts` · `/api/admin/login` · `/api/admin/properties` · `/api/admin/staff/[id]` · `/api/admin/staff` · `/api/admin/summary` · `/api/admin/teams/[id]` · `/api/admin/teams` | 경로 확인, 메서드·세부 권한 미확인 |
| 관리자 기록·정리 (11) | `/api/admin/audit-logs/export` · `/api/admin/audit-logs` · `/api/admin/audit/pii-reveal` · `/api/admin/cleanup-e2e-data` · `/api/admin/deleted-accounts` · `/api/admin/deleted` · `/api/admin/deleted/seed-test` · `/api/admin/error-logs` · `/api/admin/promo-campaigns` · `/api/admin/promo-codes/[id]` · `/api/admin/promo-codes` | 경로 확인, 메서드·세부 권한 미확인 |
| 관리자 입력 표본 (9) | `/api/admin/intake-samples/clear` · `/api/admin/intake-samples/export` · `/api/admin/intake-samples/mark-reviewed` · `/api/admin/intake-samples` · `/api/admin/navi-meeting-samples/backfill` · `/api/admin/navi-meeting-samples/clear` · `/api/admin/navi-meeting-samples/export` · `/api/admin/navi-meeting-samples/mark-reviewed` · `/api/admin/navi-meeting-samples` | 경로 확인, 메서드·세부 권한 미확인 |

### 1.3 저장·연동

- `src/lib/storage.ts` → Supabase 클라이언트·RLS 또는 소유자 RPC → 반환 행·entityCache·Realtime. 업무 엔티티를 일괄 저장하는 별도 REST 경로는 없다. upsert 뒤 immediateAlertDispatch가 알림을 요청한다. 실제 수신은 미확인.
- 목록은 `contractAutoComplete.ts`와 `persistDue*`로 기한 경과 시 쓰기를 유발할 수 있다. 고객·매물은 입주일 경과와 예외, 구형 방문은 시작 12시간 경과를 적용한다. 새 일정은 같은 자동 종료 대상에서 빠진다.
- `registrationFlag.ts` 단계 등록 켜짐. 메시지·사진 OCR의 남은 글은 조건부 intake-ai, IntakeTalkModal은 규칙만 쓴다. 기존 일정 대화는 기타 제목·내용만 조건부 schedule-ai로 정리한다.
- `aiProvider.ts`는 OpenAI 우선, 실패 시 DeepSeek 대체, 키가 없으면 실패 결과를 돌려준다. 비서는 이때 규칙·직접 입력으로 이어갈 계획이다. `intakeAiGuard.ts` 사용자 분/시/일 8/40/80, 전체 시간당 200, 중복 90초. 비서 한도는 미정이다.
- `navi.ts`의 티맵·네이버 지도·카카오맵, geocode의 Kakao→Nominatim, Web Push 구독·서비스 워커, 홈 뉴스·법령 피드와 예약 처리기가 있다. 실기기 동작·운영 주기 미확인.

## 2. DB 정의 39개

`supabase/migrations/NNN_*.sql` 번호 기준이다. 016은 테이블 선언부만 대조했다. 서버 전용 데이터는 인증·권한을 검증한 서버 경로를 거치며 비서에 관리자 권한을 주지 않는다.

| 근거 | 테이블 | 역할·변경·검사 |
|---|---|---|
| 001~003, 009, 015, 017~019, 026 | profiles | 사용자 정보·최근 고객·ui_prefs·접속·요금/매칭 권리. admin_upsert_profile, 019 권리 보호, 026 Realtime |
| 001, 005~014, 027~029, 038~040, 047 | customers, listed_properties, schedules | (user_id,id), payload, 소속·작성자·workspace_shared·workspace_share_generation. 본인/허용된 팀 행 RLS, 013 소유·소속 고정, 014 Realtime. 고객·매물만 network_shared |
| 005~006 | workspaces, workspace_members | 공유 코드·만료, 멤버십과 사용자 단일 팀. 서버에서 가입·변경 |
| 004, 019, 023 | deleted_accounts, auth_reset_attempts | 탈퇴 보관·비공유 등 대상 행 삭제 표시·인증 정지, username_taken 30일 재가입 제한, 재설정 시도 관리 |
| 005, 016~017, 020 | audit_logs, admin_users, admin_login_attempts, app_error_logs | 감사·관리자·로그인 제한·오류. 비서 제외 |
| 018 | promo_codes, promo_redemptions, promo_campaigns, referrals | 캠페인·코드·사용·추천 이력 |
| 021~022 | intake_parse_samples, navi_meeting_parse_samples | 파싱·구형 방문 표본. 비서 대화 저장소로 쓰지 않음 |
| 024~025 | push_subscriptions, alert_push_log | 기기 구독·종류/쌍별 발송 중복 관리 |
| 030, 032~034, 037, 048, 051 | property_inquiry_threads, property_inquiry_thread_links, property_inquiry_messages, property_inquiry_message_reads, property_inquiry_thread_hides | 방·대상 연결·메시지·읽음·개별 숨김. 참여자/종료/30일 정리, 미읽음 위치 추가 |
| 031, 035 | agency_public_contacts, profile_public_contacts | 031 별도 번호 테이블 잔존. 현재 동의는 profiles.phone과 동의 시점 번호 비교, 변경 시 무효화 |
| 039 | permanent_entity_delete_logs | 소유자 영구 삭제 메타데이터. payload 미보관, 재삽입·삭제 고객 참조 방지 |
| 041 | property_inquiry_signals | 본인 변경 신호만 Realtime으로 조회 |
| 042~043 | schedule_ai_requests | reserve_schedule_ai. 사용자 분당 5·시간당 10·서울 월 150, 전역 월 추정 4만 원 |
| 044~045 | home_update_feed, home_update_hidden, home_update_source_status | 소식 승인·최초 공개일·숨김·출처별 수집 성공 시각 |
| 046 | network_match_revisions | 범위와 소유자별 매칭 변경 버전. 본인 제외 합계 조회 |
| 049 | in_app_share_banner_claims, in_app_chat_banner_claims | 팀 공유 세대·채팅 위치별 표시권 원자적 선점 |
| 050~051 | alert_ack_cursors, alert_acknowledgements, alert_synthetic_events | 수신자별 순번·사건 중복 방지·시험 사건. 매칭/공유 확인, 문의 확인·읽음 결합/숨김 후 건수 RPC |

- 028의 set_entity_all_sharing_off·complete_entity_contract, 029의 restore_entity_contract는 상태/소유자를 검사한다. 038·040·047은 공유 재개 시 세대를 올린다. 039 permanent_delete_entity는 본인 연결 일정까지 원자 처리하며 이전 soft-delete 행과 구별한다.
- 036은 retire_demo_data 함수 정의다. 실행 여부는 미확인이다. 037은 문의 생성의 데모 가드를 정리했다. 048의 미읽음 위치, 049의 표시, 050~051의 확인, 실제 메시지 읽음은 서로 다른 상태다.

## 3. 비서 연결 시 확인된 경계

- **기존 검색** · 고객 페이지의 matchesQuery(73~82행)는 format.matchesPhoneSearch·matchesBudgetSearch 등 항목 일치 검사다. 매물은 propertyListView.ts 6~10행의 문자열 포함 검사다. 고객 금액 검색을 매물 가격 범위 검색으로 확대하지 않는다.
- **기존 일정 읽기** · DailyAgendaPrompt.tsx 16·26~27행 → scheduleAgenda.ts 347~350행의 agendaUpcomingItems가 서울 오늘부터 모레까지 미종료 건을 정렬한다. 그중 요청일만 읽는 브리핑은 기존 데이터 연결이다. agendaSubject·agendaCustomerTitle은 이름 대신 번호를 반환할 수 있으므로 비서 낭독에 그대로 쓰지 않는다.
- **계약완료** · 고객/매물 page.tsx의 actions.complete → storage.ts 1159·1729행 → 028_network_shared.sql 230~268행. complete_entity_contract는 본인 미삭제 행에 contractCompleted=true, workspace_shared=false, network_shared=false를 함께 쓴다. 029 복구는 공유 범위를 다시 고르므로 두 동작 모두 화면 안내만 한다.
- **계획과 현행 구분** · 비서의 규칙 우선 해석, 제한된 AI 보조, 호출 비율 측정과 평가 도구는 미구현이다. 기존 intake-ai·schedule-ai는 그대로 둔다. 050~051은 알림 확인용이며 비서 호출 기록용 DB가 아니다.

## 4. 유지할 제한과 미확인 사항

- siteShare.ts의 사이트 공유, signup/input의 이벤트, navi.ts의 앱 기억·카카오내비, scheduleNetworkGate.ts의 계약·잔금 협업 선택은 비활성이다. 방문의 협업 조회 경로는 별개다. 광고·알림 시험 계정 및 배포 스위치 실효값은 미확인이다.
- `/terms`의 마이크 제외 설명과 기존 기타 일정 AI 경로를 구분해 검토해야 한다. `/about#guide`의 네비 목록 표현도 현재 일정 탭과 다르다. 약관·안내는 이번에 변경하지 않았다.
- 인수인계상 기본 OpenAI 모델 ID·실응답 검증, 재로그인 위치 복귀, 기존 타입 오류·E2E 실패 재현은 미확인이다. 이번에는 실행 시험·배포·DB 조회를 하지 않았다. 상세 근거와 단계별 시험은 연결 문서 참조.
