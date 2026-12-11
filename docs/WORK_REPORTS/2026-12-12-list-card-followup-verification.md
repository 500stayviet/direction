# DESIGN-7-LIST-CARD 후속 검증

2026-12-12 · Claude 모바일 중계 모드

| 검증 | 결과 |
| --- | --- |
| Codex 단위 테스트 | 스크립트에 등록된 전체 파일 기준 1,285/1,285 통과, 253 suites, 실패·건너뜀 0. 새 `readBodyLimited` 테스트 3건 포함. |
| Codex lint | 종료 코드 0, 오류 0건, 변경 범위 밖 경고 16건. |
| Codex build | 종료 코드 0, TypeScript 통과, 정적 생성 75/75. |
| Claude 로컬 Docker E2E 보고 | customer-list-design, customer-preferred-location, property-list-design, team-member-edit-hide, permanent-delete-more에서 15/15 통과. Codex는 테스트 소스를 확인했으며 Docker E2E는 재실행하지 않았다. |
| Git | `main`이 `origin/main`을 추적한다. 검토 대상은 기존 파일 변경 5개와 새 라이브러리·테스트 2개다. 별도 미추적 작업물이 있다. `git diff HEAD --check` 통과. 커밋·푸시·배포·운영 DB 변경 없음. |

PowerShell 실행 정책으로 `npm.ps1` 실행이 막혀 `npm.cmd`를 사용했다. 기본 단위 테스트 실행은 Windows의 `tsx` 초기화에서 `uv_os_get_passwd` ENOMEM으로 중단됐다. 해당 호출 실패에만 대체 UID를 반환하는 메모리 내 preload를 추가하고, 기존 `tsx` 로더와 package.json의 동일한 테스트 파일 목록으로 다시 실행했다.

## 코드 검토

- 본문 제한 — `readBodyLimited`는 청크를 쌓기 전에 누적 바이트를 검사하고 초과 시 스트림을 취소한다. 정상 완료·초과·읽기 예외 모두 `finally`에서 reader 잠금을 해제한다. UTF-8 청크 경계, 상한과 상한+1, 본문 없음이 테스트에 포함된다. 매물 집계 route의 인증, 64 KiB 헤더·본문 검사, 400 응답과 `withApiErrorLog` 연결을 확인했다. 잠금 해제 자체 및 읽기 오류는 코드 검토로 확인했다.
- 이벤트 — `usePropertyMatchCounts`가 이벤트를 받을 때 `latest`를 즉시 올려 이전 응답을 무효화하고 마지막 이벤트 후 400ms에 조회한다. 직전 확정 수치는 새 응답이 도착할 때까지 표시될 수 있다. effect 정리에서 fetch를 중단하고 타이머·이벤트 구독·폴링을 해제한다. 외부 조회는 매칭 풀 이벤트를 다시 발행하지 않고, 결과 상태도 effect 의존값에 포함되지 않아 코드상 구독 누수나 자기 유발 재조회 루프를 확인하지 못했다.
- 낮음 · 접근성 — 두 카드의 `role="group"`은 내부 전화 링크 등 독립 컨트롤과 함께 쓸 수 있다. `aria-label`의 거래·방종류 및 Enter 안내는 실제 키 처리와 일치한다. 그룹은 상세 열기 동작을 링크나 버튼으로 노출하지 않으며, 거래·방종류가 같은 카드의 포커스 이름도 같다. 실제 스크린리더 발화는 확인하지 않았다.
- 금액 줄바꿈 — 본문 `min-w-0`와 금액 조각 `max-w-full`에 `break-keep` 및 `overflow-wrap:anywhere`가 적용된다. 긴 조각은 좁은 본문 안에서 줄을 바꿀 수 있고, 금액과 하단 본문은 세로 흐름에 있어 카드 높이가 늘어난다. Claude가 통과를 보고한 320/430px E2E는 문서 가로 넘침과 고객 카드의 일부 요소 겹침을 검사한다. 긴 금액 자체의 200% 확대 시 잘림과 겹침은 이 검증에서 실측하지 않았다.

## 개인 숨김과 커밋 판단

고객 상세는 `matchPool.properties ?? properties`, 매물 상세는 `matchPool.customers ?? customers`를 각각 `groupedMatchesForCustomer`와 `groupedMatchesForProperty`에 전달한다. 정상 매칭 풀 경로에서 `loadMatchPool`은 API 응답에 기한 자동완료를 적용하고, API의 워크스페이스 조회와 그룹 함수에도 개인 팀 공유 숨김 ID 필터가 없다. 그룹 함수에 전달되는 `excluded`는 고객·매물 쌍의 매칭 제외 설정이다. 따라서 정상 풀을 공유하는 상황에서 총수에만 개인 숨김을 적용하면 상세와 어긋날 수 있다. 양쪽에 함께 적용할지 정하는 PLAN.md 후속 항목으로 두는 판단이 타당하다.

검토한 변경 7개는 커밋 가능하다. 접근성의 남은 한계와 200% 확대 실측 범위는 위와 같다.
