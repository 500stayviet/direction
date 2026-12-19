# 2-D4 채팅 알림 확인 동기화

2026-12-19 · `feat/alert-sync-d4` · D3 기준 `fb0d880` · Codex 직접 구현 및 로컬 검증

|항목|결과|
|---|---|
|진행 범위|2-D4 코드와 테스트 작성 완료. Claude 호출 없음. 원본 PLAN과 D1 보고서는 원본 프로젝트에서 읽기 전용으로 확인했다. D5는 시작하지 않았다.|
|사용자 동작|격리 모드에서 닫기·완료 스와이프·탭은 해당 묶음의 내 알림만 확인한다. 탭은 기존 방으로 이동한다. 상대 읽음은 실제 말풍선이 보일 때만 기존 읽음 경로가 기록한다. 5초 자동 종료는 미읽음을 유지한다.|
|표시와 확인|계정별로 방·서버 UTC 마이크로초·메시지 UUID를 사용한다. 첫 설치 이전 미읽음은 배지만 복원한다. 이후 후보는 기기 예약과 DOM 표시 확정으로 구분한다. 기기별로 묶음 구성이 달라도 메시지별로 대조하고 후속 수신을 분리한다. 기본 모드는 049 선점과 2-C 오류 복구를 유지한다.|
|서버와 복귀|051은 050의 기존 chat 종류와 수신자별 순번을 사용한다. 참여 여부·숨김·보관 기간·수신자·위치를 검증한다. 알림 확인과 실제 열람의 합집합을 제외해 방별 수와 전체 합계를 계산한다. 조회는 동일 버전 250건씩, 표시는 최대 100건씩, 전송은 20건씩 나눈다. 전송 대기는 기존 계정별 저장소와 만료 규칙을 사용한다.|
|기존 화면|채팅 목록은 전역 방별 수를 구독하고 채팅방은 보이는 말풍선만 읽음 API로 보낸다. 두 화면 파일과 레이아웃은 그대로 유지했다.|
|운영·Git|명시적 D1 테스트 빌드와 로컬 Supabase·로컬 호스트 조건을 유지했다. 운영 비활성. 001~050, 비밀 파일, 협업 공개·마스킹 규칙, 사이트 상수 변경 없음. DB 접근·SQL 적용·배포·커밋·푸시 없음.|

## Codex 검증

- `node --import tsx --test` 관련 18개 파일에서 최종 647건 통과, 실패·건너뜀 0건. 신규 13건에 같은 시각 다른 ID, 같은 건수의 교체, 부분 확인, 다른 방, 실제 열람과 확인 경합, 거절·재시작, 표시 예약 경쟁, 오프라인 121건과 응답 유실, 페이지 변경을 포함했다. DB·기기 동작은 모의 및 소스 검사다.
- Windows 샌드박스에서 tsx가 사용자 정보 조회 오류로 시작되지 않았고 일반 권한 승인 요청도 처리되지 않았다. D2와 같이 테스트 프로세스에서만 해당 ENOMEM에 대한 사용자 이름 대체와 tsx 캐시 비활성화를 적용했다. 앱·의존성에는 저장하지 않았다.
- 기존 배너 소스 검사 한 건이 변경 전 표현을 요구해 채팅 메시지별 이력 기록과 기존 DOM 확정 조건을 함께 검사하도록 수정했다. SQL 정적 검토에서 발견한 함수 종료 구분자 두 곳을 바로잡고 검사에 추가했다.
- 변경한 TS·TSX 23개 파일에 `npx.cmd --offline eslint`를 실행해 오류·경고 0건을 확인했다.

검증한 단위 테스트 파일은 다음과 같다.

- `src/lib/inquiryUnread.test.ts`
- `src/lib/propertyInquiry.test.ts`
- `src/lib/inquiryClient.test.ts`
- `src/lib/inAppAlerts.test.ts`
- `src/lib/alertAcknowledgements.test.ts`
- `src/lib/internalMatchAck.test.ts`
- `src/lib/alertSyncGate.test.ts`
- `src/lib/deviceBannerHistory.test.ts`
- `src/lib/chatAck.test.ts`
- `src/lib/inquiryRealtime.test.ts`
- `src/lib/inquiryThreadCache.test.ts`
- `src/lib/inquiryPrefetch.test.ts`
- `src/lib/inquiryListCache.test.ts`
- `src/lib/matchDeviceSync.test.ts`
- `src/lib/shareAck.test.ts`
- `src/lib/externalMatchAck.test.ts`
- `src/lib/teamAlerts.test.ts`
- `src/lib/notificationBadgeSync.test.ts`

## 미검증

- 다기기 E2E를 작성하고 구모드 채팅 선점 시험과 분리했다. 브라우저, 실제 독립 기기와 같은 프로필 두 탭, 실시간 전파·오프라인 복귀, 실기기 열람 표시를 실행 검증하지 않았다.
- 격리 DB에서 050·051 적용, 권한·동시성·대량 조회 성능·롤백은 미검증이다. 051 롤백은 공통 순번의 공백을 막기 위해 함수만 제거하고 확인 기록은 보존하도록 작성했다. 운영 적용과 보존 기간 변경은 하지 않았다.
- 저장소 차단 시 탭 간 중복 방지와 재시작 후 복원에 한계가 있다. 네트워크 명령, Docker, 전체 회귀, 빌드와 타입 검사는 실행하지 않았다.

## 변경 파일

- `e2e/inapp-banner-claim-retry.spec.ts`
- `e2e/inapp-banner-multi-device.spec.ts`
- `src/app/api/alerts/acknowledgements/route.ts`
- `src/app/api/property-inquiries/[threadId]/hide/route.ts`
- `src/app/api/property-inquiries/[threadId]/messages/route.ts`
- `src/app/api/property-inquiries/[threadId]/read/route.ts`
- `src/app/api/property-inquiries/route.ts`
- `src/app/api/property-inquiries/unread/route.ts`
- `src/components/AlertAcknowledgementSync.tsx`
- `src/components/AlertBanner.tsx`
- `src/components/InquiryUnreadSync.tsx`
- `src/lib/alertAcknowledgements.ts`
- `src/lib/alertDismissRules.ts`
- `src/lib/inAppAlerts.test.ts`
- `src/lib/inAppAlerts.ts`
- `src/lib/inquiryClient.ts`
- `src/lib/inquiryUnread.test.ts`
- `src/lib/inquiryUnread.ts`
- `src/lib/internalMatchAck.ts`
- `src/lib/propertyInquiry.test.ts`
- `src/lib/propertyInquiry.ts`
- `src/lib/chatAck.test.ts`
- `src/lib/chatAck.ts`
- `supabase/migrations/051_inquiry_notification_ack.sql`
- `supabase/rollback/051_inquiry_notification_ack.sql`
- `docs/WORK_REPORTS/2026-12-19-alert-sync-d4.md`
