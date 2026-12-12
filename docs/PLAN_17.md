# PLAN 17 — 고객·매물 리스트 매칭 수 재진입 지연 개선

## 개요
기존 디자인·매칭 조건·서버 권한 유지. 내부 인증 매칭 풀 캐시를 화면 진입 즉시 활용하고, 외부 매칭 ID 결과를 같은 로그인 세션 안에서 짧게 재사용하며 백그라운드 갱신한다.

## 수정 범위
- `src/lib/storage.ts`, `src/hooks/useMatchPool.ts`, `src/lib/matchPoolFreshness.ts`, `src/lib/matchPoolCacheStore.ts`: 기존 내부 풀 캐시 조회 및 이벤트 세대 검증을 목록 수에만 연결.
- `src/lib/listMatchCountCache.ts`, `src/hooks/useListExternalMatchIds.ts`: 외부 결과 계정/인증 세대/유형/기준 항목 버전/금액 조건별 메모리 캐시, 중복 요청 합치기, 배치 완료 즉시 반영, 오류/계정/변경 이벤트 안전 폐기.
- `src/hooks/useCustomerMatchCounts.ts`, `src/hooks/usePropertyMatchCounts.ts`: 공통 외부 캐시 사용. 제외·숨김은 현 상태로 재계산.
- `src/lib/customerMatchCounts.test.ts`, `src/lib/matchPoolCacheStore.test.ts`: 캐시 TTL·재진입·동시 요청·세대/계정·부분 실패 테스트.

## 제한/검증
- 목록/상세 매칭 판정·UI·API 권한·DB·환경 파일 변경 금지. 미확정 결과는 가짜 0 표시 금지. 외부 결과는 개인정보 없는 공개 ID만 메모리 보관(디스크 저장 없음).
- 단위 테스트, lint, build, 가능한 격리 브라우저에서 지연 응답을 모의해 재진입·갱신·무효화 확인.
