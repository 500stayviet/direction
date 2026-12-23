# 고객 등록 5/8 입주 희망일 시안

2026-12-23 · [비교 기록](../design-mockups/customer-registration/round-17/README.md) · [로컬 미리보기](../design-mockups/customer-registration/round-17/index.html)

| 구분 | 결과 |
| --- | --- |
| 범위 | 기존 등록 4/8 시안의 오프라인 양식에 5/8 미리보기를 연결했다. [A형 카드](../design-mockups/customer-registration/round-17/AB-cards.png)와 [B형 달력](../design-mockups/customer-registration/round-17/AB-calendar.png)을 확정했다. |
| 확정 조합 | Chrome에서 희망 금액과 입주 희망일의 스위치를 대조했다. 36×21px, 흰 원 15px, 글자 간격 8px, 켜짐과 꺼짐 색이 일치했다. 매매에서 기간·단일·비입주를 전환하고 시작일과 종료일의 중앙 정렬을 확인했다. 320·360·390·430px에서 두 스위치가 한 줄에 들어간다. |
| 대조 | CustomerRegistrationFlow, CustomerFormFields, DatePicker, DateRangePicker, registrationReview의 순서와 표시 조건을 확인했다. 토지 제외는 소스에서 확인했다. |
| 렌더링 | Chrome 390×844에서 현행과 세 안의 전세 기간·단일, 매매 비입주, 달력과 날짜 확정을 캡처했다. 시안 시계가 멈춰 종료일 선택이 막히던 문제를 5/8 미리보기에서 수정했다. |
| 검증 | 세 안 모두 320·360·390·430px에서 날짜 선택과 결과를 확인했다. 매매에서 비입주 선택 시 단일이 비활성화됐다. 시작일만 고르고 완료하면 단일로 전환됐다. 비교 이미지와 미리보기를 열어 확인했다. |
| 제한 | 시안과 문서만 작성했다. 실제 저장, 서비스 E2E, 실기기 및 전체 빌드는 실행하지 않았다. 다음 단계는 기존 자동 이동 화면만 보인다. |
| 상태 | main 로컬. 커밋·푸시·배포·DB 변경 없음. |
