# 고객 등록 디자인 · 앱에서 이어가기

2026-12-25 기준. [디자인 진행표](DESIGN_WORKFLOW.md) 5번 고객 신규 등록의 직접 입력 경로에서 **1/8~8/8과 입력 내용 확인 E2-1을 확정했다.** 확인 화면에는 항목별 아이콘과 F2 화이트를 확정했다. 미입력 표시는 B안, 공유 범위 선택은 C안 기본 화면과 B안 선택 칸의 조합으로 확정했다. 등록 완료 안내는 중앙 K안, 등록 취소와 대화 입력의 마이크 사용 확인창은 각각 B안으로 확정했다. [저장·취소 등 공통 확인 모달](UI_GUIDELINES.md#저장취소-등-공통-확인-모달) 시안은 B·K를 참고하되 각 창마다 현행과 A·B·C를 보여 준 뒤 별도 선택을 받는다. 서비스 적용은 보류한다.

**대화로 입력 진행 상황**　매매 아파트 기준 6/8 옵션 선택 C안까지 확정했다. 다음 검토는 7/8 고객 연락처다. 직접 입력의 7/8 B안은 별도 결정이다. 전세보증보험과 주차처럼 매매 아파트에서 생략된 항목은 해당 거래 유형의 시안을 확인하고 별도로 결정한다.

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
| [등록 완료 K안](design-mockups/customer-registration/confirmed/complete-K.png) | 흐린 배경 위에 민트색 체크와 흰 문구를 정중앙에 표시한다. |
| [등록 취소 B안](design-mockups/customer-registration/confirmed/cancel-B.png) | 중앙 배경 흐림, 노란 느낌표, 흰색 ‘계속 입력’과 테두리형 ‘등록 취소’. 다른 확인창 시안의 참고안이다. |
| [대화로 입력 · 마이크 사용 확인 B안](design-mockups/customer-registration/confirmed/microphone-B.png) | 흐린 배경 위에 민트색 원형 마이크 아이콘과 질문을 중앙에 표시한다. |
| [대화로 입력 · 첫 질문 B안](design-mockups/customer-registration/confirmed/talk-deal-B.png) | 예시 아래 구분선과 음성 파형 영역 사이를 16px 띄운다. [인식 중 예시](design-mockups/customer-registration/confirmed/talk-deal-B-live.png) |
| [대화로 입력 · 매물유형 B2안](design-mockups/customer-registration/confirmed/talk-type-B2.png) | 매매 예시는 왼쪽 정렬로 세 줄에 세 항목씩 표시한다. |
| [대화로 입력 · 방 수와 화장실 수 A안](design-mockups/customer-registration/confirmed/talk-rooms-A.png) | 현재 항목과 두 줄 예시를 표시하고 인식한 두 값을 한 줄에 보여 준다. |
| [대화로 입력 · 평형 A안](design-mockups/customer-registration/confirmed/talk-area-A.png) | 평형 아래 한 줄 예시와 인식한 값을 같은 자리에 표시한다. |
| [대화로 입력 · 희망 금액 A안](design-mockups/customer-registration/confirmed/talk-money-A.png) | 거래가액 아래 거래종류별 회색 예시를 한 줄로 표시한다. |
| [대화로 입력 · 희망 지역 A안](design-mockups/customer-registration/confirmed/talk-location-A.png) | 선호지역 아래 구와 동을 한 줄로 표시한다. |
| [대화로 입력 · 입주 희망일 C안](design-mockups/customer-registration/confirmed/talk-dates-C.png) | 단일 날짜는 왼쪽, 기간은 오른쪽에 표시한다. |
| [대화로 입력 · 대출 C안](design-mockups/customer-registration/confirmed/talk-loan-C.png) | ‘대출 필요’와 ‘대출 무관’을 세로 구분선 양쪽에 표시한다. |
| [대화로 입력 · 엘리베이터 C안](design-mockups/customer-registration/confirmed/talk-elevator-C.png) | ‘엘리베이터 필요’와 ‘엘리베이터 무관’을 세로 구분선 양쪽에 표시한다. |
| [대화로 입력 · 희망 옵션 필요 여부 C안](design-mockups/customer-registration/confirmed/talk-options-need-C.png) | 먼저 ‘옵션 필요’와 ‘옵션 무관’을 좌우로 표시한다. 필요일 때만 다음 질문에서 옵션을 고른다. |
| [대화로 입력 · 옵션 선택 C안](design-mockups/customer-registration/confirmed/talk-options-C.png) | 음성과 터치로 여러 개를 선택한다. 선택한 항목은 남색 바탕에 흰 체크와 글자로 표시한다. |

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

## 등록 완료 K안

저장에 성공하면 화면 정중앙에 별도 상자 없이 민트색 체크와 ‘등록이 완료되었습니다’를 세로로 배치한다. 배경은 남색 반투명 막과 5px 흐림 효과를 적용한다. 체크 원은 28px, 문구는 흰색 21px이다. 1.6초 뒤 자동으로 닫히며 바깥을 눌러도 닫힌다. 비공유는 고객 목록의 비공유 탭으로, 공유한 경우는 전체 탭으로 이동한다.

## 등록 취소 B안과 공통 확인창

‘입력한 내용이 저장되지 않습니다. 입력 방법 선택으로 돌아갈까요?’를 두 줄로 보여 준다. 왼쪽 ‘계속 입력’, 바깥 터치, Esc는 입력을 유지한다. 오른쪽 ‘등록 취소’는 입력 방법 선택으로 돌아간다. 입력 방법 선택 화면에서 나갈 때는 별도의 기존 문구와 이동 경로를 유지한다.

앱 전체의 모달은 미확정이다. 저장·취소 확인은 B안, 완료 안내는 K안을 참고해 각각 시안을 제시하고 따로 결정한다. 다른 화면에 자동 적용하지 않는다.

## 대화로 입력 · 마이크 사용 확인 B안

고객 등록에서 ‘대화로 입력’을 누른 뒤 표시되는 앱 내부 확인창은 [round-40 B안](design-mockups/customer-registration/confirmed/microphone-B.png)으로 확정했다. 반투명 남색 배경에 5px 흐림 효과를 적용하고 36px 민트색 원형 마이크 아이콘, 22px 질문, 16px 안내, 높이 46px 버튼을 화면 중앙에 배치한다. 왼쪽 ‘허용 안 함’은 투명한 바탕에 테두리, 오른쪽 ‘허용’은 흰 배경에 남색 글자다. 허용 시 30일간 앱에서 다시 묻지 않는 안내와 기존 동작을 유지한다. 운영체제의 권한 창과 다른 권한 요청 디자인은 이 선택의 범위에 포함하지 않는다.

## 대화로 입력 · 1/8 거래종류 B안

2026-12-25에 round-69 B안을 선택했다. 질문은 28px, 거래종류는 24px, 예시와 인식 중인 값은 30px이다. 위아래 구분선을 유지하고 아래쪽 선에서 16px 띄워 붉은 주황색 파형을 배치한다. 그 아래에 ‘듣는 중…’을 표시한다.

회색(#707070) ‘예) 매매, 전세, 월세’ 자리에 인식 중인 ‘전세’를 파란색으로 보여 준다. 시안은 같은 문구가 하단에 중복될 때 그 칸을 숨긴다. 현행 서비스는 인식 중인 원문을 하단에도 표시하며, 다음 질문이 열리면 이전 질문과 답변을 위에 남긴다. 다음 단계에서 이전 답변을 어떻게 표시할지는 아직 결정하지 않았다.

## 대화로 입력 · 2/8 매물유형 예시 B2안

[round-72 B2안](design-mockups/customer-registration/confirmed/talk-type-B2.png)을 확정했다. 회색 ‘예)’ 옆에서 세 줄의 시작점을 맞춘다. 매매 예시는 ‘아파트 · 2룸 · 3룸’, ‘원룸 · 오피스텔 · 상가’, ‘사무실 · 토지 · 건물’ 순이다. 390px 화면에서 예시는 22px, 음성 인식 중인 답변은 30px, 아래 구분선과 파형 사이는 16px이다. 이 선택은 매물유형 예시 배치에 해당한다. 이전 답변 표시 방식과 전세·월세 예시 구성은 별도 검토한다.

## 대화로 입력 · 2/8 방 수와 화장실 수 A안

[round-73 A안](design-mockups/customer-registration/confirmed/talk-rooms-A.png)을 확정했다. 아파트를 입력한 다음에는 ‘방 수 · 화장실 수’에 집중하도록 완료한 항목과 다음 평형 행을 함께 띄우지 않는다. 기존 ‘어떤 매물을 찾으세요?’와 2/8 표시를 유지한다. 회색 ‘예)’ 옆에 ‘방 3개 화장실 1개’와 ‘또는 방3 화1’을 두 줄로 왼쪽 정렬한다. [인식 중](design-mockups/customer-registration/confirmed/talk-rooms-A-live.png)에는 같은 자리에 ‘방 3개 · 화장실 2개’를 파란색 30px로 표시하고 파형 위치를 유지한다.

## 대화로 입력 · 2/8 평형 A안

[round-74 A안](design-mockups/customer-registration/confirmed/talk-area-A.png)을 확정했다. 방 수와 화장실 수를 입력한 뒤 2/8 ‘어떤 매물을 찾으세요?’를 유지하고, 현재 항목인 ‘평형’ 아래에 회색 ‘예) 25 또는 25평’을 한 줄로 표시한다. [인식 중](design-mockups/customer-registration/confirmed/talk-area-A-live.png)에는 예시 자리에 ‘32평’처럼 파란색 30px로 표시한다. 아래 구분선과 음성 파형 사이의 간격은 16px이다.

## 대화로 입력 · 3/8 희망 금액 A안

[round-75 기본형 A안](design-mockups/customer-registration/confirmed/talk-money-A.png)을 확정했다. ‘희망 금액은요?’ 아래에 현재 항목인 ‘거래가액’과 회색 예시를 중앙 정렬한다. 매매는 ‘예) 매매가 3억 5천’, 전세는 ‘예) 보증금 1억’, 월세는 ‘예) 보증금 1억 · 월세 50’으로 표시한다. [인식 중](design-mockups/customer-registration/confirmed/talk-money-A-live.png)에는 같은 위치에 파란색으로 금액을 표시한다. 아래 구분선과 파형 사이 16px을 유지한다.

## 대화로 입력 · 4/8 희망 지역 A안

[round-76 기본형 A안](design-mockups/customer-registration/confirmed/talk-location-A.png)을 확정했다. ‘희망 지역을 선택해 주세요’ 아래에 ‘선호지역’을 중앙 정렬한다. 회색 ‘예) 강동구 성내동’ 자리에 [인식 중인 지역](design-mockups/customer-registration/confirmed/talk-location-A-live.png)을 파란색으로 표시한다. 구와 동은 띄어쓰기로 구분한다. 아래 구분선과 음성 파형 사이의 간격은 16px이다.

## 대화로 입력 · 5/8 입주 희망일 C안

[round-77 좌우 정렬 C안](design-mockups/customer-registration/confirmed/talk-dates-C.png)을 확정했다. ‘입주 희망일은요?’ 아래에 ‘입주희망일’을 표시한다. 회색 ‘예)’ 옆에 ‘단일’과 ‘기간’을 좌우로 나누고 가운데에 세로 구분선을 둔다. 기간은 시작일과 종료일을 두 줄로 표시한다. 인식 중에는 예시 자리에 [단일 날짜](design-mockups/customer-registration/confirmed/talk-dates-C-live.png) 또는 [기간](design-mockups/customer-registration/confirmed/talk-dates-C-period.png)을 파란색으로 표시한다. 아래 구분선과 파형 사이는 16px로 유지한다.

## 대화로 입력 · 6/8 희망 조건 · 대출 C안

[round-78 좌우 구분 C안](design-mockups/customer-registration/confirmed/talk-loan-C.png)을 확정했다. ‘조건을 알려주세요’ 아래 현재 항목 ‘대출’을 표시한다. 회색 ‘예)’ 옆에 ‘대출 필요’와 ‘대출 무관’을 가는 세로선으로 구분한다. 음성 인식 중에는 예시 자리에 [대출 필요](design-mockups/customer-registration/confirmed/talk-loan-C-live.png) 또는 [대출 무관](design-mockups/customer-registration/confirmed/talk-loan-C-either.png)을 파란색으로 한 번만 표시한다. 인식 중 문구와 저장값은 구분한다. 아래 구분선과 파형 사이의 간격은 16px이다.

## 대화로 입력 · 6/8 희망 조건 · 엘리베이터 C안

[round-79 좌우 구분 C안](design-mockups/customer-registration/confirmed/talk-elevator-C.png)을 확정했다. ‘조건을 알려주세요’ 아래 현재 항목 ‘엘리베이터’를 표시한다. 회색 ‘예)’ 옆에 ‘엘리베이터 필요’와 ‘엘리베이터 무관’을 가는 세로선으로 구분한다. 예시는 화면 너비에 맞춰 16~21px로 한 줄에 표시한다. 인식 중에는 예시 자리에 [엘리베이터 필요](design-mockups/customer-registration/confirmed/talk-elevator-C-live.png) 또는 [엘리베이터 무관](design-mockups/customer-registration/confirmed/talk-elevator-C-either.png)을 파란색으로 표시한다. 아래 구분선과 파형 사이의 간격은 16px이다.

## 대화로 입력 · 6/8 희망 조건 · 희망 옵션 필요 여부 C안

[round-81 좌우 구분 C안](design-mockups/customer-registration/confirmed/talk-options-need-C.png)을 확정했다. ‘조건을 알려주세요’ 아래 ‘희망 옵션’을 표시하고 회색 ‘예)’ 옆에 ‘옵션 필요’와 ‘옵션 무관’을 가는 세로선으로 나눈다. 대출·엘리베이터와 같은 위치와 간격을 유지한다. 이 질문에는 가전 이름을 노출하지 않는다.

‘옵션 필요’라고 답한 경우에만 6/8 안에서 별도 질문으로 넘어가 가전을 여러 개 고를 수 있게 한다. ‘옵션 무관’은 옵션 목록을 비우고 7/8 고객 연락처로 넘어간다. ‘건너뛰기’는 미입력으로 구분한다. 현행 대화 입력은 가전 이름과 무관을 한 질문에서 받는다. 두 질문으로 나누는 변경은 디자인 결정이며 서비스 적용은 보류한다.

## 대화로 입력 · 6/8 희망 조건 · 옵션 선택 C안

[round-82 다중 선택 C안](design-mockups/customer-registration/confirmed/talk-options-C.png)을 확정했다. ‘옵션 필요’라고 답하면 진행 표시는 6/8로 유지하고 ‘어떤 옵션이 필요하세요?’ 아래에 빨간 세로선과 ‘옵션 선택’을 표시한다. ‘옵션 무관’은 앞 질문에서만 보여 준다.

- 첫 줄은 에어컨 · 냉장고 · 세탁기, 둘째 줄은 인덕션 · 가스레인지 순으로 가운데 정렬한다.
- 미선택은 옅은 회색 바탕과 가는 테두리다. [하나 선택](design-mockups/customer-registration/confirmed/talk-options-C-one.png)과 [여러 개 선택](design-mockups/customer-registration/confirmed/talk-options-C-multi.png) 모두 선택한 칸에만 #284C91 바탕과 흰 체크·글자를 적용한다. 음성으로 인식한 항목을 터치해 해제하거나 다른 항목을 추가할 수 있다.
- 선택 전에는 ‘건너뛰기’, 한 개 이상 고르면 ‘다음’을 표시한다. ‘이전’은 옵션 필요 여부 C안으로 돌아간다. ‘다음’은 선택한 항목을 가지고 7/8 고객 연락처로 진행한다.
- 상단 AI 비서와 아래 구분선에서 16px 떨어진 파형을 유지한다. 선택 수가 바뀌어도 칸과 파형은 움직이지 않는다. 인식한 항목을 하단에 중복해서 표시하지 않는다.

서비스 적용은 전체 디자인을 확정한 뒤 별도 요청이 있을 때 진행한다.
