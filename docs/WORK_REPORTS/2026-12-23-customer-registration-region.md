# 고객 등록 · D4 확정과 희망 지역 시안

2026-12-23 · [3/8 확정 기록](../design-mockups/customer-registration/round-15/README.md) · [4/8 비교](../design-mockups/customer-registration/round-16/README.md) · [워크플로](../DESIGN_WORKFLOW.md)

| 검토 항목 | 결과 |
| --- | --- |
| 결정 | 금액 화면은 D4의 빨간 세로선과 단일 스위치로 확정했다. 희망 지역은 C형 카드와 B형 동 선택창을 선택했다. |
| 범위 | registrationReview, CustomerRegistrationFlow, CustomerFormFields, PreferredLocationPicker, Modal, seoulRegions 기준으로 노출 조건과 순서를 확인했다. round-15 기록, round-16 시안과 디자인 문서만 작업했다. |
| Chrome 검증 | 현행과 세 안에서 강남구 3개 동 선택, 다음 질문 자동 진행, 마포구 추가, 기존 선택 재편집, 전체 선택, 구 삭제를 확인했다. 390px에서 선택 전후와 구·동 선택창, 긴 목록을 직접 비교했다. |
| 모바일 폭 | 320·360·390·430px에서 A·B·C의 문구와 버튼 넘침, 선택창 하단 조작부와 최소 터치 영역을 확인했다. 320px에서 긴 결과를 다시 볼 때 추가 버튼이 AI 비서와 겹치지 않도록 표시 위치를 조정했다. 마지막 구 삭제 후 초기 상태 복귀와 선택 전 완료 비활성화도 확인했다. |
| 제한 | 브라우저로 렌더링한 로컬 시안이다. 실기기와 서비스 E2E, 전체 빌드, 실제 저장은 검증하지 않았다. 자동 진행 후 보이는 5/8은 기존 화면이다. |
| 상태 | main 로컬. Codex 직접 검토. 기존 작업 파일은 그대로 두었다. 서비스 수정, 커밋, 푸시, 배포, DB 작업 없음. |
## C형 카드와 B형 선택창 조합

[조합 시안](../design-mockups/customer-registration/round-16/CB-summary.png)에서 강남구 전체 선택, 재편집, 대치동 해제와 재선택, 마포구 일부 선택과 강남구 삭제를 Chrome에서 확인했다. 320·360·390·430px에서 여러 구 결과의 가로 넘침이 없었다. 구 선택창은 B형을 제안했다. 등록 중 표시만 시안에서 줄였고 서비스 코드 변경, 실기기 검증, 서비스 E2E는 하지 않았다.

