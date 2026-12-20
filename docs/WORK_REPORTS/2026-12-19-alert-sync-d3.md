# 2-D3 팀 공유와 일정 확인 동기화

2026-12-19 · `feat/alert-sync-d3` · D2 기준 `e14a3c2` · Codex 직접 구현 및 로컬 검증

| 구분 | 결과 |
|---|---|
| 구현 범위 | 고객·매물·일정의 팀 공유만 구현했다. Claude를 호출하지 않았다. 원본 PLAN과 D1 보고서는 읽기 전용으로 참고했다. |
| 기기별 표시 | 계정별로 탭, 소유자, 항목 ID, 서버 세대(0 포함)를 구별한다. 첫 설치의 과거 미읽음은 배지만 복원한다. 이후 미표시 대기와 기존 기기의 미표시 건을 보존하고 D1의 탭 간 예약 및 실제 DOM 입장 후 확정을 재사용한다. |
| 직접 확인 | 배너 탭·X·완료 스와이프, 목록의 실제 행 열기, 고객·매물 상세의 실제 로드만 해당 세대에 연결했다. 단순 scrollShare 진입과 5초 자동 종료는 확인을 만들지 않는다. 일정 모달과 일정 종료 판정은 그대로다. |
| 동기화 | 전송 대기는 해당 기기에서만 숨기고 서버 확정 후 계정 설정에 반영한다. 이전 세대의 지연 확인과 ID만 있는 설정으로 새 세대를 지우지 않는다. 공유 해제와 탈퇴는 현재 후보에서 제거하고 확인으로 기록하지 않는다. |
| 운영·Git | D1 빌드 플래그와 로컬 Supabase·접속 호스트 조건을 유지했다. 기본 모드에서 기존 ALERT-MULTI 선점 경로를 유지한다. 050 적용, 운영 DB 접근, 배포, 커밋과 푸시는 하지 않았다. 001~049, 환경 파일, 사이트 상수, 개인정보 마스킹, 협업 공개 규칙, 채팅·OS 푸시 변경 없음. |

## 050 변경 이유와 함수

기존 049의 검증은 계정 단위 선점 쓰기와 묶여 있다. 기기별 표시 전에는 쓰기 없이 현재 권한을 확인하고, 실제 확인 저장 시점에는 해제·탈퇴·재공유와 경합해도 잘못된 세대를 기록하지 않아야 한다. 미적용 050에 아래 두 함수와 실행 권한만 추가하고 롤백에 두 함수 삭제를 추가했다. 테이블 변경은 없다.

- `public.alert_share_snapshot(uuid, uuid, text)`는 현재 수신자와 소유자의 팀 소속, 공유·삭제 상태, 숨김과 세대를 검사한다. 세 종류의 사건 키와 미읽음·확인 여부를 한 조회에서 반환한다. 계정의 전체 확인 조회와 별도로 현재 후보를 대조하고 배너 예약 전에도 재확인한다.
- `public.ack_alert_share(uuid, text, uuid, text, bigint)`는 대상 행과 소속을 잠근 뒤 같은 검증을 다시 한다. 수신자별 기존 순번 잠금과 유일 키를 재사용한다. 두 함수 모두 서비스 역할 전용이다.

## 검증 결과

- Codex가 `node --import tsx --test`로 관련 파일 20개를 실행했다. **476건 통과, 실패·건너뜀 0건**이다. 신규 공유 테스트 16건은 모의 서버와 메모리 기기 저장소를 사용했다. 세대 0·해제와 재공유·오프라인 세대 상승·응답 유실·이전 확인 지연·탈퇴·다른 소유자·추가 탭·첫 기준 지연·상세 선확인·부분 응답을 포함했다.
- 대상은 `src/lib/` 아래 `alertAcknowledgements.test.ts`, `deviceBannerHistory.test.ts`, `teamAlerts.test.ts`, `userUiPrefs.test.ts`, `inAppAlerts.test.ts`, `internalMatchAck.test.ts`, `matchDeviceSync.test.ts`, `matchBannerHistory.test.ts`, `externalMatchAck.test.ts`, `externalMatchAlerts.test.ts`, `alertSyncGate.test.ts`, `notificationBadgeSync.test.ts`, `serverShareAlertScan.test.ts`, `teamShareHides.test.ts`, `shareAck.test.ts`, `scheduleAgenda.test.ts`, `scheduleNavigation.test.ts`, `teamHiddenMatchPool.test.ts`, `serverInternalMatchAck.test.ts`, `notificationNavigation.test.ts`이다.
- Windows 샌드박스 사용자 정보 조회가 ENOMEM으로 실패해 tsx가 시작되지 않았다. 일반 권한 승인 요청이 처리되지 않아 D2처럼 테스트 프로세스에서만 해당 오류 시 사용자 이름 대체값을 주고 tsx 캐시를 껐다. 의존성과 앱에 보완 코드를 저장하지 않았다. 첫 회귀에서 기존 배너 코드 형태를 검사한 1건이 실패해 D3 공유까지 포함한 기기별 표시 대상을 검사하도록 갱신하고 재실행했다.
- `npx.cmd --offline eslint`로 변경 TS·TSX 24개를 확인했다. 오류 0건과 기존 `src/lib/teamAlerts.ts`의 `deadlineAlertKey` 미사용 경고 1건이다.
- E2E 3개 파일은 작성·보강만 했다. 브라우저, 독립 기기와 같은 프로필 여러 탭, 격리 DB의 SQL 적용·권한·동시성·롤백·Realtime, 운영 환경은 미검증이다. 빌드·별도 타입 검사·전체 회귀도 실행하지 않았다. 기기 저장소가 차단되면 탭 간 중복 방지와 재시작 시 이력 유지가 제한된다. 대규모 공유 목록의 전체 조회 및 입장 직전 재검증 부하는 측정하지 않았다.

## 변경 파일

- `e2e/alert-cross-device-sync.spec.ts`
- `e2e/alert-team-share-dismiss.spec.ts`
- `e2e/inapp-banner-multi-device.spec.ts`
- `src/app/api/alerts/acknowledgements/route.ts`
- `src/app/customers/page.tsx`
- `src/app/properties/page.tsx`
- `src/app/schedules/page.tsx`
- `src/components/AlertAcknowledgementSync.tsx`
- `src/components/AlertBanner.tsx`
- `src/components/CustomerListCard.tsx`
- `src/components/PropertyListCard.tsx`
- `src/components/TeamAlertsSync.tsx`
- `src/hooks/useListCardAlertBadges.ts`
- `src/hooks/useTeamShareDetailSeen.ts`
- `src/lib/alertAcknowledgements.ts`
- `src/lib/alertDismissRules.ts`
- `src/lib/inAppAlerts.test.ts`
- `src/lib/inAppAlerts.ts`
- `src/lib/internalMatchAck.ts`
- `src/lib/serverShareAck.ts`
- `src/lib/shareAck.test.ts`
- `src/lib/shareAck.ts`
- `src/lib/teamAlerts.ts`
- `src/lib/userUiPrefs.ts`
- `supabase/migrations/050_alert_acknowledgements.sql`
- `supabase/rollback/050_alert_acknowledgements.sql`
- `docs/WORK_REPORTS/2026-12-19-alert-sync-d3.md`
