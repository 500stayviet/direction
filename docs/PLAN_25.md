# PLAN 25 — 채팅 실시간 수신·조회 비용 개선
## 1. 개요
앱 전면에서 계정별 하나의 기존 Supabase 클라이언트 연결을 공유하고, 전체 문의방의 변경 신호만 구독한다. 실제 메시지·읽음·비공개 카드 데이터는 기존 참여자 검증 API로 확인한다. 연결 정상 시 60초 보조 조회, 장애/미적용 시 기존 5초(목록 15초) 조회를 유지한다.
## 2. 파일
- `supabase/migrations/041_inquiry_realtime_signals.sql`: 본인 행 SELECT만 허용하는 계정별 신호 테이블, 메시지·읽음·숨김·연락처/등록 건 변경 트리거, publication 추가. 기존 RPC·테이블 권한 유지.
- `src/lib/inquiryRealtime.ts`, `src/hooks/useInquiryRealtime.ts`: 계정/인증 세대 기준 구독 수명·연결 복구·신호 병합·폴링 간격. 앱 전역 `src/components/InquiryUnreadSync.tsx`에서 연결 관리, 목록/미읽음 갱신.
- `src/app/chat/[threadId]/page.tsx`, `src/app/chat/page.tsx`, `src/app/chat/new/page.tsx`: 열린 문의방만 관련 변경에 갱신; 다른 방은 목록·미읽음만. 준비 결과 단기 인계와 기존 송신 낙관적 UI 유지, 신규 첫 송신도 전송 중 말풍선과 확정 메시지 인계.
- `src/lib/inquiryClient.ts`, `src/app/api/property-inquiries/[threadId]/messages/route.ts`, `src/components/NetworkMatchSection.tsx`: 메시지 증분 경량 응답, 준비 조회 중복 제거.
- `src/lib/inquiryRealtime.test.ts`, `src/lib/inquiryThreadCache.test.ts`, `scripts/verify-inquiry-realtime.mjs`, `package.json`: 신호 병합, 폴링/권한·캐시 경계 테스트.
## 3. 변경 상세
- RLS로 본인 신호 행만 읽기 허용, anon/authenticated 쓰기 금지. 신호는 사용자 ID·리비전·방 ID(참여 방 또는 null)·종류만; 원본 메시지/고객/매물/전화번호 없음. 멱등 읽음은 새 행만 신호 생성. 신호는 갱신 힌트이며 권한 판정/메시지 데이터로 사용 금지.
- 같은 탭 안에서는 앱 공용 Supabase WebSocket을 공유하며 방 수와 무관하게 채팅 채널 하나. 숨김/로그아웃/계정 변경 때 해제, 재연결·포커스 후 서버 커서 기반 누락 복구. 이벤트 폭주 120ms 병합. 신호 없는 상태에서는 기존 폴링 유지.
- 메시지 신호에서 열린 방의 증분 메시지만 조회, 읽음 신호에서 읽음 상태, metadata/재연결/보조 폴링에서 연락처·종료 상태·본인 카드도 갱신. 서버의 기존 참여자 및 보관 기간 검증 유지.
- 신규 문의 진입은 같은 계정·세대·경로의 준비 응답 단기 1회 인계, 전송 시 기존 원자 RPC로 다시 검증. 준비 중복 방 생성 없음. 최초 문의 전에는 아직 상대의 연결 방이 없으므로 공개 조건 검증을 위한 5초 준비 조회는 유지한다.
## 4. 금지
기존 디자인, 소유권/공개 범위, 최초 실제 메시지 생성, 읽음/보관/숨김, 기존 마이그레이션 및 환경 파일 변경 금지. 운영 DB 자동 적용 금지. 모든 기존 API 권한 검증 유지.
## 5. 검증
관련 단위/전체 테스트, lint, build, 새 SQL 격리 DB 검증(가능 시), 계정별 권한/신호/동시 방/재접속/연결 실패/기존 폴백, 실운영 계정 E2E 미실행 명시. 041은 배포 전 별도로 승인받아 적용. 미적용 시 기존 폴링으로 동작.

## 검수 결과
- 단위 테스트 1,508개 통과(실시간 신호 분류/병합, 폴백, 계정 경계, 준비 인계, 증분 응답, 최초 송신 캐시 포함). ESLint 오류 0개(기존 경고 15개), Next 프로덕션 빌드 성공.
- 격리 PostgreSQL(PGlite 0.6.3, 합성 스키마)에서 041 SQL 실제 실행: 빈 방 미신호, 최초 메시지 롤백, 서로 다른 두 방의 계정별 신호, 읽음 중복 방지, 본인 RLS SELECT 외 거부, 비공개 일반 편집 상대 미통지, 종료/공개 전화 동의 변경, publication 등록, 계정 삭제 통과. 재현: `node scripts/verify-inquiry-realtime.mjs /path/to/pglite/dist/index.js`.
- 운영 Supabase 041 미적용, 실제 연결·재연결 및 두 계정 PWA E2E, 실측 지연/부하 테스트는 미실행. 041 적용 전에는 probe 실패 시 기존 폴링 유지. 운영 마이그레이션은 별도 승인 및 적용 후 실기기 확인 필요.
