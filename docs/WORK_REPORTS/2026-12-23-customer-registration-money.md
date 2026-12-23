# 고객 등록 · S5 확정과 희망 금액 비교

2026-12-23 · [S5 확정 기록](../design-mockups/customer-registration/round-13/README.md) · [희망 금액 A·B·C](../design-mockups/customer-registration/round-14/README.md) · [워크플로](../DESIGN_WORKFLOW.md)

| 항목 | 결과 |
| --- | --- |
| 범위 | 고객 등록 2/8 S5 단일선 확정. round-13 기본 보기와 기록 갱신. round-14에 3/8 희망 금액 비교 저장. B 추천, 선택 대기 |
| 기준 | registrationReview의 customerSteps, CustomerRegistrationFlow, CustomerFormFields, ManAmountInput, CircleCheck의 노출 조건과 금액 처리 확인 |
| Chrome | 현행과 A·B·C를 390×844에서 렌더링하고 총 42개 PNG를 열어 확인했다. 전세 단일과 범위, 매매가, 월세 보증금과 월세를 비교했다. |
| 동작 | A·B·C에서 공란, 명시적 0원, 완료값 재편집, 단일 전환을 확인했다. 320·360·390·430px에서 월세 범위 네 칸의 크기, 가로 넘침과 중앙 가림을 확인했다. C에서 보이던 하단 가림은 미리보기 스크롤을 보완했다. |
| 미검증 | 로컬 시안 전용 검토. 실기기 가상 키보드, 서비스 E2E와 전체 빌드 미실행. 토지·건물 별도 경로는 이번 비교에서 제외 |
| 상태 | main 로컬. Codex가 시안과 문서만 작업했다. 커밋·푸시·배포·DB 작업 없음 |