# 방문일정 120차 확정 자료

## 2026-12-26 · 방문일정 120차 B·B·B 재확정

일정 만들기 → 직접 입력 → 고객 방문일정. 신규 등록과 일정 수정에 아래 기준을 적용한다. 기존 원본은 선택 당시의 화면으로 보존하고 이후 결정한 항목을 우선한다.

### 확정 범위

- 120차 [입력 방법 B](design-mockups/schedule-registration/confirmed/method-120-B.png), [일정 종류 B](design-mockups/schedule-registration/confirmed/kind-120-B.png), [방문일정 B](design-mockups/schedule-registration/confirmed/visit-120-B.png)를 유지한다. 날짜·시간, 고객, 메모, 방문 매물 순서다. 고객 불러오기는 [고객명 직접 입력 칸 오른쪽의 연한 파란색 ‘불러오기’ 버튼](design-mockups/schedule-registration/confirmed/timed-120-B.png)이다.
- 날짜 선택과 시간 선택은 121차 [달력](design-mockups/schedule-registration/confirmed/date-121-B.png)과 [시간 선택창](design-mockups/schedule-registration/confirmed/wheel-121-B.png)을 유지한다. 날짜 지정 진입 시 [시간 선택 안내](design-mockups/schedule-registration/confirmed/fixed-121-B.png)를 따른다. 본문에는 달력 아이콘과 날짜를 키우고 날짜와 시간을 한 줄에 배치해 위아래 여백을 맞춘다.
- 고객은 파란 선, 매물은 초록 선으로 구분한다. 고객은 사람 아이콘, 거래 유형, 고객명 순으로 표시하고 전화번호 앞에 ‘연락처’를 쓴다. 매물은 번호, 거래 유형, 내 매물 등 출처 순으로 표시한다. 방문 시간은 카드 왼쪽 위 테두리에 걸친다. 주소와 건물명은 왼쪽 정렬하고 긴 금액은 다음 줄 오른쪽에 표시한다.
- 전화번호는 B2의 좁은 여백을 적용한다. 임차인과 임대인 또는 매도인이 함께 있으면 명칭과 번호 간격을 좁히고 각 번호를 분리한다. AI 비서는 별도 공간 없이 본문 위에 띄운다.
- 등록된 고객·매물 카드를 누르면 원본 상세로 이동한다. 돌아오면 작성 중인 일정과 스크롤 위치를 유지한다. 원본에 연결되지 않은 직접 입력 항목은 일정에서 편집한다. 전화·시간·×를 누를 때는 상세가 열리지 않게 한다.
- 매물을 길게 눌러 [방문 순서를 변경](design-mockups/schedule-registration/reference-137/A-reverse-390.png)한다. 자동 배정 시간은 새 순서에 맞추고 직접 지정한 시간은 유지한다. 고객 변경 문구, 별도 매물 수정 버튼과 순서 변경 손잡이는 표시하지 않는다.

### 연결 해제와 후속 작업

고객 또는 매물 카드의 ×는 이 일정에서 해당 항목만 제외한다. 원본은 보존한다. 고객 연결을 해제해도 날짜, 시간, 메모, 방문 매물과 순서는 유지한다.

**고객 × 이후의 입력 화면은 보류한다.** 고객 입력 페이지 수정이 끝나면 그때 확정된 동일한 입력 화면을 재사용한다. 137차의 글자 링크 및 138차의 복원 비교 화면을 별도 확정 화면으로 구현하지 않는다.

### 금액 표시 선택 대기

[검정 숫자 A](design-mockups/schedule-registration/reference-137/A-linked-390.png) · [색상 구분 B](design-mockups/schedule-registration/reference-137/B-linked-390.png) · [큰 숫자 두 열 C](design-mockups/schedule-registration/reference-137/C-linked-390.png). 예시 화면에 쓰인 금액 스타일은 선택 전이다. 방문일정 원본 연동과 AI 비서의 저장 처리 등 실제 동작은 별도 구현·검증 대상이다.

### 보관 자료

아래 자료에는 최초 승인 원본과 137차 참고 화면을 구분해 담았다. 진행표와 인수인계 문서는 이번 결정분만 담고 있다.

- [back-121-B-320.png](design-mockups/schedule-registration/confirmed/back-121-B-320.png)
- [back-121-B-360.png](design-mockups/schedule-registration/confirmed/back-121-B-360.png)
- [back-121-B-430.png](design-mockups/schedule-registration/confirmed/back-121-B-430.png)
- [back-121-B.png](design-mockups/schedule-registration/confirmed/back-121-B.png)
- [date-121-B-320.png](design-mockups/schedule-registration/confirmed/date-121-B-320.png)
- [date-121-B-360.png](design-mockups/schedule-registration/confirmed/date-121-B-360.png)
- [date-121-B-430.png](design-mockups/schedule-registration/confirmed/date-121-B-430.png)
- [date-121-B.png](design-mockups/schedule-registration/confirmed/date-121-B.png)
- [fixed-120-B-320-end.png](design-mockups/schedule-registration/confirmed/fixed-120-B-320-end.png)
- [fixed-120-B-320.png](design-mockups/schedule-registration/confirmed/fixed-120-B-320.png)
- [fixed-120-B-360.png](design-mockups/schedule-registration/confirmed/fixed-120-B-360.png)
- [fixed-120-B-430.png](design-mockups/schedule-registration/confirmed/fixed-120-B-430.png)
- [fixed-120-B.png](design-mockups/schedule-registration/confirmed/fixed-120-B.png)
- [fixed-121-B-320-end.png](design-mockups/schedule-registration/confirmed/fixed-121-B-320-end.png)
- [fixed-121-B-320.png](design-mockups/schedule-registration/confirmed/fixed-121-B-320.png)
- [fixed-121-B-360-end.png](design-mockups/schedule-registration/confirmed/fixed-121-B-360-end.png)
- [fixed-121-B-360.png](design-mockups/schedule-registration/confirmed/fixed-121-B-360.png)
- [fixed-121-B-430.png](design-mockups/schedule-registration/confirmed/fixed-121-B-430.png)
- [fixed-121-B.png](design-mockups/schedule-registration/confirmed/fixed-121-B.png)
- [initial-121-B-320.png](design-mockups/schedule-registration/confirmed/initial-121-B-320.png)
- [initial-121-B-360.png](design-mockups/schedule-registration/confirmed/initial-121-B-360.png)
- [initial-121-B-430.png](design-mockups/schedule-registration/confirmed/initial-121-B-430.png)
- [initial-121-B.png](design-mockups/schedule-registration/confirmed/initial-121-B.png)
- [kind-120-B-320.png](design-mockups/schedule-registration/confirmed/kind-120-B-320.png)
- [kind-120-B-360.png](design-mockups/schedule-registration/confirmed/kind-120-B-360.png)
- [kind-120-B-430.png](design-mockups/schedule-registration/confirmed/kind-120-B-430.png)
- [kind-120-B.png](design-mockups/schedule-registration/confirmed/kind-120-B.png)
- [method-120-B-320.png](design-mockups/schedule-registration/confirmed/method-120-B-320.png)
- [method-120-B-360.png](design-mockups/schedule-registration/confirmed/method-120-B-360.png)
- [method-120-B-430.png](design-mockups/schedule-registration/confirmed/method-120-B-430.png)
- [method-120-B.png](design-mockups/schedule-registration/confirmed/method-120-B.png)
- [timed-120-B-320-end.png](design-mockups/schedule-registration/confirmed/timed-120-B-320-end.png)
- [timed-120-B-320.png](design-mockups/schedule-registration/confirmed/timed-120-B-320.png)
- [timed-120-B-360.png](design-mockups/schedule-registration/confirmed/timed-120-B-360.png)
- [timed-120-B-430.png](design-mockups/schedule-registration/confirmed/timed-120-B-430.png)
- [timed-120-B.png](design-mockups/schedule-registration/confirmed/timed-120-B.png)
- [visit-120-B-320-end.png](design-mockups/schedule-registration/confirmed/visit-120-B-320-end.png)
- [visit-120-B-320.png](design-mockups/schedule-registration/confirmed/visit-120-B-320.png)
- [visit-120-B-360.png](design-mockups/schedule-registration/confirmed/visit-120-B-360.png)
- [visit-120-B-430.png](design-mockups/schedule-registration/confirmed/visit-120-B-430.png)
- [visit-120-B.png](design-mockups/schedule-registration/confirmed/visit-120-B.png)
- [wheel-121-B-320.png](design-mockups/schedule-registration/confirmed/wheel-121-B-320.png)
- [wheel-121-B-360.png](design-mockups/schedule-registration/confirmed/wheel-121-B-360.png)
- [wheel-121-B-430.png](design-mockups/schedule-registration/confirmed/wheel-121-B-430.png)
- [wheel-121-B.png](design-mockups/schedule-registration/confirmed/wheel-121-B.png)
- [A-linked-320-end.png](design-mockups/schedule-registration/reference-137/A-linked-320-end.png)
- [A-linked-320.png](design-mockups/schedule-registration/reference-137/A-linked-320.png)
- [A-linked-360-end.png](design-mockups/schedule-registration/reference-137/A-linked-360-end.png)
- [A-linked-360.png](design-mockups/schedule-registration/reference-137/A-linked-360.png)
- [A-linked-390-end.png](design-mockups/schedule-registration/reference-137/A-linked-390-end.png)
- [A-linked-390.png](design-mockups/schedule-registration/reference-137/A-linked-390.png)
- [A-linked-430.png](design-mockups/schedule-registration/reference-137/A-linked-430.png)
- [A-reverse-320-end.png](design-mockups/schedule-registration/reference-137/A-reverse-320-end.png)
- [A-reverse-320.png](design-mockups/schedule-registration/reference-137/A-reverse-320.png)
- [A-reverse-360-end.png](design-mockups/schedule-registration/reference-137/A-reverse-360-end.png)
- [A-reverse-360.png](design-mockups/schedule-registration/reference-137/A-reverse-360.png)
- [A-reverse-390-end.png](design-mockups/schedule-registration/reference-137/A-reverse-390-end.png)
- [A-reverse-390.png](design-mockups/schedule-registration/reference-137/A-reverse-390.png)
- [A-reverse-430.png](design-mockups/schedule-registration/reference-137/A-reverse-430.png)
- [B-linked-320-end.png](design-mockups/schedule-registration/reference-137/B-linked-320-end.png)
- [B-linked-320.png](design-mockups/schedule-registration/reference-137/B-linked-320.png)
- [B-linked-360-end.png](design-mockups/schedule-registration/reference-137/B-linked-360-end.png)
- [B-linked-360.png](design-mockups/schedule-registration/reference-137/B-linked-360.png)
- [B-linked-390-end.png](design-mockups/schedule-registration/reference-137/B-linked-390-end.png)
- [B-linked-390.png](design-mockups/schedule-registration/reference-137/B-linked-390.png)
- [B-linked-430.png](design-mockups/schedule-registration/reference-137/B-linked-430.png)
- [C-linked-320-end.png](design-mockups/schedule-registration/reference-137/C-linked-320-end.png)
- [C-linked-320.png](design-mockups/schedule-registration/reference-137/C-linked-320.png)
- [C-linked-360-end.png](design-mockups/schedule-registration/reference-137/C-linked-360-end.png)
- [C-linked-360.png](design-mockups/schedule-registration/reference-137/C-linked-360.png)
- [C-linked-390-end.png](design-mockups/schedule-registration/reference-137/C-linked-390-end.png)
- [C-linked-390.png](design-mockups/schedule-registration/reference-137/C-linked-390.png)
- [C-linked-430-end.png](design-mockups/schedule-registration/reference-137/C-linked-430-end.png)
- [C-linked-430.png](design-mockups/schedule-registration/reference-137/C-linked-430.png)
