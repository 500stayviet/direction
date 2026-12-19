# 2-D2 외부 협업 매칭 확인 동기화

2026-12-19 · `feat/alert-sync-d2` · D1 기준 커밋 `ee364c6` · Codex 직접 구현 및 로컬 검증

|항목|결과|
|---|---|
|범위|2-D2 구현과 관련 단위 검증 완료. Claude 호출 없음. 2-D3~D5 미착수. 원본 PLAN과 D1 보고서는 읽기 전용으로 참고했다.|
|기기 표시|계정과 `ext:기준종류:기준ID:공개ID`를 기준으로 D1의 탭 간 예약과 DOM 입장 후 확정을 재사용한다. 첫 설치의 이전 미읽음은 배지로 복원한다. 계정 설정 도착 전 첫 성공 기준과 이후 미표시 대기를 분리했다.|
|확인과 표시|닫기·탭·완료 스와이프·상세의 개별 확인과 제외는 해당 쌍만 처리한다. 자동 종료는 미읽음을 유지한다. 전송 대기는 로컬 화면에만 적용하고 서버 확정을 설정에 병합한다. 수동 금액 조건에서만 보이는 상세 항목은 기존 설정 경로를 유지했다.|
|서버|기존 협업 알림 조회로 인증 수신자의 현재 허용 쌍을 확인한다. 공개 해제 등으로 거절된 쌍은 읽음으로 기록하지 않고 다시 조회한다. 미적용 050에 전용 RPC와 롤백을 추가했다. D1의 로컬 빌드·Supabase·접속 호스트 차단 조건을 유지한다.|
|운영·Git|기본 비활성. 001~049, 협업 공개 규칙, 개인정보 마스킹, 사이트 상수, 환경 파일 변경 없음. 운영 DB 접근, SQL 적용, 배포, 커밋, 푸시 없음.|

## 변경 파일

- 서버와 공통 확인 경로는 `src/app/api/alerts/acknowledgements/route.ts`, `src/lib/alertAcknowledgements.ts`, `src/lib/internalMatchAck.ts`, `src/lib/externalMatchAck.ts`, `src/lib/serverExternalMatchAck.ts`이다.
- 클라이언트는 `src/components/AlertAcknowledgementSync.tsx`, `src/components/AlertBanner.tsx`, `src/hooks/useExternalMatchAlerts.ts`, `src/hooks/useExternalMatches.ts`, `src/lib/externalMatchAlerts.ts`, `src/lib/alertDismissRules.ts`이다.
- SQL은 `supabase/migrations/050_alert_acknowledgements.sql`, `supabase/rollback/050_alert_acknowledgements.sql`이다.
- 테스트는 `src/lib/externalMatchAck.test.ts`, `src/lib/externalMatchAlerts.test.ts`, `src/lib/inAppAlerts.test.ts`, `e2e/alert-external-match-sync.spec.ts`이다.

## 검증 결과와 한계

- Codex가 `node --import tsx --test`로 관련 파일 15개를 실행했다. 478건 통과, 실패·건너뜀 0건. 신규 11건에 공개 ID 두 개, 설정 지연과 재시작, 선행 확인, 권한 철회, 탭 경쟁, 오프라인·응답 유실, 복귀 중 재조회와 혼합 대기열을 포함했다. 서버·기기 동작은 모의로 확인했다.
- 실행 파일은 `src/lib/` 아래의 externalMatchAlerts, externalMatchAck, alertAcknowledgements, deviceBannerHistory, matchDeviceSync, internalMatchAck, inAppAlerts, userUiPrefs, notificationBadgeSync, matchBannerHistory, serverInternalMatchAck, publicNetworkMatch, alertSyncGate, networkMatchClient, teamAlerts의 각 `.test.ts`다.
- 최초 실행은 샌드박스의 Windows 사용자 정보 조회 오류(ENOMEM)로 tsx 초기화에서 중단됐다. 일반 권한 실행 승인 요청이 처리되지 않아 샌드박스 안에서 테스트 프로세스의 임시 경로용 사용자 이름 조회만 보완하고 tsx 캐시를 꺼서 실행했다. 앱과 의존성에는 이 보완을 저장하지 않았다.
- 변경한 TS·TSX 15개 파일에 `npx.cmd --offline eslint`를 실행해 오류·경고 0건을 확인했다.
- 브라우저 E2E 3건은 작성만 했다. 독립 브라우저 저장소와 같은 프로필 두 탭, 실제 기기, 격리 DB의 050 적용·권한·동시성·롤백, 운영 환경은 미검증이다. 전체 회귀, 빌드와 타입 검사는 실행 범위에서 제외했다. 저장소 사용이 막힌 환경에서는 D1과 동일하게 탭 간 중복 방지와 재시작 후 이력 유지를 보장할 수 없다.
