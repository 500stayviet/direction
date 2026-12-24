# 고객 등록 디자인 · 앱에서 이어가기

2026-12-24 기준. [디자인 진행표](DESIGN_WORKFLOW.md) 5번 고객 신규 등록의 직접 입력 경로에서 **1/8~8/8과 입력 내용 확인 E2-1을 확정했다.** 확인 화면에는 항목별 아이콘과 F2 화이트를 확정했다. 미입력 표시는 B안, 공유 범위 선택은 C안 기본 화면과 B안 선택 칸의 조합으로 확정했다. 서비스 적용은 보류한다.

## 진행 원칙

- [AI 비서가 떠 있는 화면의 공통 규칙](UI_GUIDELINES.md#ai-비서가-떠-있는-화면)을 적용한다. 개선 시안은 AI 비서를 상단에 띄운다. 고객 등록 확인 화면의 ‘고객등록하기’와 ‘취소’는 하단 탭 바로 위에 두며 두 버튼 아래에 비서 전용 줄을 두지 않는다.

- 먼저 AGENTS.md, PROJECT_STATUS.md, [공통 UI 지침](UI_GUIDELINES.md), [디자인 프롬프트](DESIGN_PROMPT.md), [진행표](DESIGN_WORKFLOW.md)를 확인한다. 사용자와 한 화면씩 결정한다.
- 실제 서비스 적용은 모든 디자인이 확정된 뒤 별도 요청으로 진행한다. 지금은 문서와 로컬 시안만 작업한다. 서비스 소스, DB, 마이그레이션, 환경 파일, 기능 설정을 건드리지 않는다. 기존 다른 변경도 보존한다.
- 실제 문구·기능·노출 조건·순서와 진행 동작을 유지한다. 로컬 shadcn/ui 시안 양식에서 렌더링한 PNG를 대화에 직접 보여 주고, 확대 원본과 비교 결과 및 추천안을 제공한다. 링크 대상을 먼저 열어 확인한다. 사용자가 고르기 전 다음 화면으로 넘어가지 않는다.

## 확정한 디자인

| 화면 | 확정 내용 |
| --- | --- |
| 목록과 상세 | 고객·매물 목록 R2, 상세 A38과 H2. 구체적인 조건과 방문일정 버튼 동작은 진행표 참조. |
| [등록 첫 화면](design-mockups/customer-registration/round-1/README.md) | 상단 C형 2×2 배치 |
| [1/8 거래종류](design-mockups/customer-registration/round-5/README.md) | F형 카드 안에 E형 중앙 정렬을 적용한 F1 |
| [2/8 매물 유형](design-mockups/customer-registration/round-6/README.md) | B형. [방 수 C형과 화장실 A형](design-mockups/customer-registration/round-11/README.md)은 방만 표시하고 샤워기 아이콘을 사용한다. |
| [2/8 평형과 상태](design-mockups/customer-registration/round-13/README.md) | S5. 미선택은 옅은 회색, 입력 중은 흰 바탕에 짙은 파란색 2px 선, 완료는 #284C91 바탕에 흰 글자. 현재 항목 표시는 이후 D4 기준이다. |
| [3/8 희망 금액](design-mockups/customer-registration/round-15/README.md) | B 배치와 D4. 현재 항목 앞에 필수 별표와 같은 빨강 4×16px 세로선이 따라간다. 단일은 글자 오른쪽 스위치다. |
| [4/8 희망 지역](design-mockups/customer-registration/round-16/README.md) | C형 한 줄 카드와 B형 동 선택창. 구별로 모든 동을 선택한 경우에만 ‘강남구 · 전체’로 표시하고 실제 동 배열은 유지한다. |
| [5/8 입주 희망일](design-mockups/customer-registration/round-17/README.md) | [A형 카드](design-mockups/customer-registration/round-17/AB-cards.png)와 [B형 중앙 정렬 달력](design-mockups/customer-registration/round-17/AB-detail.png). 비입주와 단일은 3/8과 같은 36×21px 스위치, 흰 원 15px, 글자 간격 8px이다. 매매의 비입주를 켜면 단일이 꺼지고 비활성화된다. |
| [6/8 희망 조건](design-mockups/customer-registration/round-19/README.md) | round-19 C형. 현행 세로 배치, 항목별 아이콘, 필요·무관 둥근 버튼. |
| [7/8 고객 연락처](design-mockups/customer-registration/round-20/README.md) | round-20 B형. 항목명 앞 아이콘, 둥근 입력칸, 값 가운데 정렬. |
| [8/8 추가내용](design-mockups/customer-registration/confirmed/memo-B.png) | B형. 편집 아이콘, 둥근 메모칸, 본문 왼쪽 정렬. |
| [입력 내용 확인](design-mockups/customer-registration/confirmed/review-F2.png) | E2-1 입력 순서형, 항목별 아이콘, F2 화이트, [미입력 B안](design-mockups/customer-registration/confirmed/missing-B.png). |
| [공유 범위 선택](design-mockups/customer-registration/confirmed/share-CB.png) | C안의 기본 화면에 B안의 선택 칸을 적용한다. |

## 6/8 확정 결과

**6/8 ‘조건을 알려주세요’는 [round-19 C형](design-mockups/customer-registration/round-19/compare.png)으로 확정했다(2026-12-24).** 현행 한 열 배치와 질문 순서를 유지한다. 각 항목명 앞에는 아이콘을 둔다. 아래에는 둥근 버튼 두 개를 놓고 왼쪽에 ‘필요’, 오른쪽에 ‘무관’을 표시한다. D4 현재 항목 표시와 S5 선택 상태를 유지한다. [직접 조작](design-mockups/customer-registration/round-19/index.html) · [선택 기준](design-mockups/customer-registration/round-19/README.md). 서비스 미적용.

## 검증과 이전 시안

- [round-18](design-mockups/customer-registration/round-18/README.md)의 네 가지 비교 PNG와 검증을 마쳤다. 사용자가 기존 틀과 순서 유지를 요청해 round-19에서 모든 안을 현행 세로 배치로 다시 만들었다. 향후 기준은 round-19 C형이다.
- [검증 기록](WORK_REPORTS/2026-12-23-customer-registration-conditions.md)과 [round-19 양식](design-mockups/customer-registration/round-19/form.html)을 참고한다. 양식은 4/8 CB와 5/8 AB를 유지한다. 조건 스크립트는 같은 폴더의 conditions.js와 form.html 끝부분에 동일하게 들어 있다.
- 원본 동작은 src/components/CustomerRegistrationFlow.tsx, CustomerFormFields.tsx, CustomerOptionsField.tsx, OptionToggle.tsx와 src/lib/registrationReview.ts, customerParking.ts, customerFormDraft.ts, format.ts, constants.ts를 대조한다. 예시는 전세 아파트 25평, 보증금 2억 5000만원, 2027년 1월 12~21일이다.
- 전세 아파트는 대출 → 전세보증보험 → 주차 → 엘리베이터 → 희망 옵션 순으로 답한 뒤 다음 질문이 나타난다. 앞 네 항목은 필수이며 희망 옵션은 선택이다. 필요·무관을 모두 유지한다. 희망 옵션 필요 시 에어컨·냉장고·세탁기·인덕션·가스레인지를 원래 순서로 표시하고 여러 개를 선택한 뒤 다음을 누른다. 무관이면 옵션을 비우고 자동으로 넘어간다. 상세에서 제목을 숨기는 규칙을 등록에 적용하지 않는다. 매매 아파트는 전세보증보험과 주차를 생략한다. 나머지 유형도 현행 조건을 따른다.

## 7/8 확정 결과

**7/8 ‘고객 연락처를 알려주세요’는 [round-20 B형](design-mockups/customer-registration/round-20/partial.png)으로 확정했다(2026-12-24).** 고객명 또는 명칭(선택) → 고객 전화번호(필수) 순서를 유지한다. 항목명 앞에 아이콘을 두고 둥근 입력칸의 값을 가운데 정렬한다. 원터치 전화 안내는 배경 상자 없이 표시한다. D4 현재 항목 표시와 S5 입력 상태, 전화번호 자동 하이픈, 중복 안내와 필수 입력 검증을 유지한다. [상태별 비교와 검증](design-mockups/customer-registration/round-20/README.md) · [직접 조작](design-mockups/customer-registration/round-20/index.html). 서비스 미적용.

## 8/8 추가내용 B형

‘추가내용을 남기시겠어요?’ 화면에서는 편집 아이콘 옆에 항목명을 두고 둥근 메모칸의 본문은 왼쪽으로 정렬한다. D4와 S5 표시를 유지한다. 메모는 선택 사항이며 높이가 280px에 도달하면 내부에서 스크롤한다. 하단은 이전 → 입력 내용 확인 → 취소 순서다.

## 입력 내용 확인 E2-1과 F2 화이트

- 1/8부터 입력한 순서를 유지한다. 희망 옵션은 엘리베이터 다음에 두고 고객명 → 전화번호 → 추가내용 순으로 마친다.
- 왼쪽 열은 흰 배경에 항목명 #202C3B, 아이콘 #3366AD를 사용한다. 오른쪽에 수정용 연필을 둔다. 상단에는 이동식 AI 비서를 띄우고 하단 탭 바로 위에는 고객등록하기와 취소를 둔다.
- 선택한 희망 옵션만 ‘필요’와 같은 진한 파란 바탕과 흰 체크로 표시한다. 아무것도 고르지 않으면 옵션 행을 생략한다. 직접 고른 ‘무관’은 옅은 파란색으로 표시한다.
- 미입력 B안에서 선택 사항인 고객명·추가내용이 비면 회색 ‘미입력’ 배지를 쓴다. 필수인 전화번호가 비면 값 칸에 연분홍 배경, 빨간 느낌표와 ‘입력 필요’를 표시한다. 선택 항목은 ‘확인 필요’ 건수에 포함하지 않는다.

## 공유 범위 선택

기본 화면은 C안의 남색 제목줄과 아이콘, 구분선을 유지한다. 스위치를 켠 칸에만 B안의 파란 테두리(#284C91, 2px), 둥근 모서리(13px), 옅은 배경(#EDF4FF)을 적용한다. 두 곳을 켜면 각 칸을 따로 강조하고 모두 끄면 구분선을 복원한다. 선택 전후에 행과 스위치의 위치는 그대로 둔다.

창을 열면 두 스위치는 꺼져 있다. 협업업체에 공유 → 팀에 공유 → 취소 → 등록하기 순서다. 팀 소속이 없으면 팀 행을 표시하지 않는다. 취소하면 입력 내용은 보존한다.

서비스 적용은 전체 디자인을 확정한 뒤 별도 요청이 있을 때 진행한다.
