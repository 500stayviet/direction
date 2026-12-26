# 현장동선 · 방문일정 120차 B안

## 2026-12-26 · 후속 디자인 복구

[방문 매물 순차등록 및 중복 안내 확정 원본](confirmed/visit-120-sequential-registration/README.md) · [기능 변경 의도와 다음 일정 작업 인수인계](../../WORK_REPORTS/2026-12-26-design-recovery.md) · [복구 비교 자료](review/recovered-2026-12-26/README.md). 이전 확정 화면은 유지하고 이후 확인된 결정만 우선한다. 기존 변경 254개 전체의 복구가 확인된 것은 아니다. 앱 미적용.

## 2026-12-26 · 방문일정 120차 B·B·B 재확정

일정 만들기 → 직접 입력 → 고객 방문일정. 신규 등록과 일정 수정에 아래 기준을 적용한다. 기존 원본은 선택 당시의 화면으로 보존하고 이후 결정한 항목을 우선한다.

### 확정 범위

- 120차 [입력 방법 B](confirmed/method-120-B.png), [일정 종류 B](confirmed/kind-120-B.png), [방문일정 B](confirmed/visit-120-B.png)를 유지한다. 날짜·시간, 고객, 메모, 방문 매물 순서다. 고객 불러오기는 [고객명 직접 입력 칸 오른쪽의 연한 파란색 ‘불러오기’ 버튼](confirmed/timed-120-B.png)이다.
- 날짜 선택과 시간 선택은 121차 [달력](confirmed/date-121-B.png)과 [시간 선택창](confirmed/wheel-121-B.png)을 유지한다. 날짜 지정 진입 시 [시간 선택 안내](confirmed/fixed-121-B.png)를 따른다. 본문에는 달력 아이콘과 날짜를 키우고 날짜와 시간을 한 줄에 배치해 위아래 여백을 맞춘다.
- 고객은 파란 선, 매물은 초록 선으로 구분한다. 고객은 사람 아이콘, 거래 유형, 고객명 순으로 표시하고 전화번호 앞에 ‘연락처’를 쓴다. 매물은 번호, 거래 유형, 내 매물 등 출처 순으로 표시한다. 방문 시간은 카드 왼쪽 위 테두리에 걸친다. 주소와 건물명은 왼쪽 정렬하고 긴 금액은 다음 줄 오른쪽에 표시한다.
- 전화번호는 B2의 좁은 여백을 적용한다. 임차인과 임대인 또는 매도인이 함께 있으면 명칭과 번호 간격을 좁히고 각 번호를 분리한다. AI 비서는 별도 공간 없이 본문 위에 띄운다.
- 등록된 고객·매물 카드를 누르면 원본 상세로 이동한다. 돌아오면 작성 중인 일정과 스크롤 위치를 유지한다. 원본에 연결되지 않은 직접 입력 항목은 일정에서 편집한다. 전화·시간·×를 누를 때는 상세가 열리지 않게 한다.
- 매물을 길게 눌러 [방문 순서를 변경](reference-137/A-reverse-390.png)한다. 자동 배정 시간은 새 순서에 맞추고 직접 지정한 시간은 유지한다. 고객 변경 문구, 별도 매물 수정 버튼과 순서 변경 손잡이는 표시하지 않는다.

### 연결 해제와 후속 작업

고객 또는 매물 카드의 ×는 이 일정에서 해당 항목만 제외한다. 원본은 보존한다. 고객 연결을 해제해도 날짜, 시간, 메모, 방문 매물과 순서는 유지한다.

**고객 × 이후의 입력 화면은 보류한다.** 고객 입력 페이지 수정이 끝나면 그때 확정된 동일한 입력 화면을 재사용한다. 이전 비교용 글자 링크와 임시 복원 화면을 독립된 양식으로 구현하지 않는다.

### 매물 변경 표시 (2026-12-26 추가)

방문 매물 카드에 [변경 표시](../property-change-20261226/README.md)를 함께 넣는다. [접힌 카드](../property-change-20261226/confirmed/schedule-card.png) · [펼친 카드](../property-change-20261226/confirmed/schedule-open.png). 그림의 금액 모양은 A안을 바탕으로 한 예시이며 아래 금액 선택은 그대로 대기다.

### 금액 표시 선택 대기

[검정 숫자 A](reference-137/A-linked-390.png) · [색상 구분 B](reference-137/B-linked-390.png) · [큰 숫자 두 열 C](reference-137/C-linked-390.png). 예시 화면에 쓰인 금액 스타일은 선택 전이다. 원본 연결, 접근 권한과 AI 비서의 저장 정책은 저장소 PLAN.md의 방문일정 매물 관리 정책을 따른다. 실제 동작은 별도 구현·검증 대상이다.

## 입력 순서와 원본

기존 등록 절차와 고객명 옆 불러오기 버튼을 확인하는 자료다. 날짜별 추가의 시간 안내는 아래 시간 선택 안내 화면을 따른다.

| 화면 | 390px | 320px | 320px 끝 | 360px | 430px |
| --- | --- | --- | --- | --- | --- |
| ① 입력 방법 | [390](confirmed/method-120-B.png) | [320](confirmed/method-120-B-320.png) | 한 화면 | [360](confirmed/method-120-B-360.png) | [430](confirmed/method-120-B-430.png) |
| ② 일정 종류 | [390](confirmed/kind-120-B.png) | [320](confirmed/kind-120-B-320.png) | 한 화면 | [360](confirmed/kind-120-B-360.png) | [430](confirmed/kind-120-B-430.png) |
| ③ 고객 방문일정 | [390](confirmed/visit-120-B.png) | [320](confirmed/visit-120-B-320.png) | [끝](confirmed/visit-120-B-320-end.png) | [360](confirmed/visit-120-B-360.png) | [430](confirmed/visit-120-B-430.png) |
| ③ 날짜별 추가 | [390](confirmed/fixed-120-B.png) | [320](confirmed/fixed-120-B-320.png) | [끝](confirmed/fixed-120-B-320-end.png) | [360](confirmed/fixed-120-B-360.png) | [430](confirmed/fixed-120-B-430.png) |
| ③ 일시 선택 후 | [390](confirmed/timed-120-B.png) | [320](confirmed/timed-120-B-320.png) | [끝](confirmed/timed-120-B-320-end.png) | [360](confirmed/timed-120-B-360.png) | [430](confirmed/timed-120-B-430.png) |

### 날짜·시간 선택창

| 상태 | 390px | 320px | 360px | 430px |
| --- | --- | --- | --- | --- |
| ① 날짜 선택 | [390px](confirmed/date-121-B.png) | [320px](confirmed/date-121-B-320.png) | [360px](confirmed/date-121-B-360.png) | [430px](confirmed/date-121-B-430.png) |
| ① 달력으로 복귀 | [390px](confirmed/back-121-B.png) | [320px](confirmed/back-121-B-320.png) | [360px](confirmed/back-121-B-360.png) | [430px](confirmed/back-121-B-430.png) |
| ② 오전 9시 | [390px](confirmed/initial-121-B.png) | [320px](confirmed/initial-121-B-320.png) | [360px](confirmed/initial-121-B-360.png) | [430px](confirmed/initial-121-B-430.png) |
| ② 오후 2시 | [390px](confirmed/wheel-121-B.png) | [320px](confirmed/wheel-121-B-320.png) | [360px](confirmed/wheel-121-B-360.png) | [430px](confirmed/wheel-121-B-430.png) |
| ③ 시간 선택 안내 | [390px](confirmed/fixed-121-B.png) | [320px](confirmed/fixed-121-B-320.png) | [360px](confirmed/fixed-121-B-360.png) | [430px](confirmed/fixed-121-B-430.png) |

[안내 스크롤 끝 320px](confirmed/fixed-121-B-320-end.png) · [360px](confirmed/fixed-121-B-360-end.png)

## 고객과 매물이 연결된 상태

금액은 비교용이다. 카드 동작과 간격을 검토할 때 사용한다.

| 상태 | 320px | 360px | 390px | 430px |
|---|---|---|---|---|
| 금액 A | [전체](reference-137/A-linked-320.png) · [끝](reference-137/A-linked-320-end.png) | [전체](reference-137/A-linked-360.png) · [끝](reference-137/A-linked-360-end.png) | [전체](reference-137/A-linked-390.png) · [끝](reference-137/A-linked-390-end.png) | [전체](reference-137/A-linked-430.png) |
| 금액 B | [전체](reference-137/B-linked-320.png) · [끝](reference-137/B-linked-320-end.png) | [전체](reference-137/B-linked-360.png) · [끝](reference-137/B-linked-360-end.png) | [전체](reference-137/B-linked-390.png) · [끝](reference-137/B-linked-390-end.png) | [전체](reference-137/B-linked-430.png) |
| 금액 C | [전체](reference-137/C-linked-320.png) · [끝](reference-137/C-linked-320-end.png) | [전체](reference-137/C-linked-360.png) · [끝](reference-137/C-linked-360-end.png) | [전체](reference-137/C-linked-390.png) · [끝](reference-137/C-linked-390-end.png) | [전체](reference-137/C-linked-430.png) · [끝](reference-137/C-linked-430-end.png) |
| 순서 변경 예시 | [전체](reference-137/A-reverse-320.png) · [끝](reference-137/A-reverse-320-end.png) | [전체](reference-137/A-reverse-360.png) · [끝](reference-137/A-reverse-360-end.png) | [전체](reference-137/A-reverse-390.png) · [끝](reference-137/A-reverse-390-end.png) | [전체](reference-137/A-reverse-430.png) |

[전체 진행표](../../DESIGN_WORKFLOW.md) · [인수인계](../../DESIGN_APP_HANDOFF.md) · [UI 지침](../../UI_GUIDELINES.md)
