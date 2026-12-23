# 고객 등록 디자인 · 앱에서 이어가기

2026-12-23 기준. [디자인 진행표](DESIGN_WORKFLOW.md) 5번 중 고객 신규 등록의 직접 입력 경로를 검토하고 있다. **5/8까지 확정했고, 다음 작업은 6/8 ‘조건을 알려주세요’의 현행 및 A·B·C 시안 완성이다.** 6/8은 아직 선택하지 않았다.

## 진행 원칙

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

## 6/8에서 이어갈 일

1. [임시 미리보기](design-mockups/customer-registration/round-18/index.html), [조건 스타일](design-mockups/customer-registration/round-18/conditions.css), [상태 예시](design-mockups/customer-registration/round-18/conditions.js), [공유 양식](design-mockups/customer-registration/round-16/form.html)을 확인한다. 공유 양식은 로컬 전용이며 6/8은 cond 매개변수로 실행한다. 조건 스크립트는 공유 양식 끝에도 인라인으로 들어 있어 변경할 때 맞춘다. 이전 단계의 확정 조합은 loc=CB, move=AB다.
2. 원본 동작은 src/components/CustomerRegistrationFlow.tsx, CustomerFormFields.tsx, CustomerOptionsField.tsx, OptionToggle.tsx와 src/lib/registrationReview.ts, customerParking.ts, customerFormDraft.ts, format.ts, constants.ts를 대조한다. 예시는 전세 아파트 25평, 보증금 2억 5000만원, 2027년 1월 12~21일이다.
3. 전세 아파트는 대출 → 전세보증보험 → 주차 → 엘리베이터 → 희망 옵션 순으로 답한 뒤 다음 질문이 나타난다. 앞 네 항목은 필수이며 희망 옵션은 선택이다. 필요·무관을 모두 유지한다. 희망 옵션 필요 시 에어컨·냉장고·세탁기·인덕션·가스레인지를 원래 순서로 표시하고 여러 개를 선택한 뒤 다음을 누른다. 무관이면 옵션을 비우고 자동으로 넘어간다. 상세에서 제목을 숨기는 규칙을 등록에 적용하지 않는다. 매매 아파트는 전세보증보험과 주차를 생략한다. 나머지 유형도 현행 조건을 따른다.
4. A는 질문과 답 한 줄, B는 아이콘과 두 열, C는 아이콘이 있는 목록과 둥근 버튼이다. 입력 위치는 D4, 답은 S5의 짙은 파란색과 흰 글자로 표시한다. ‘필요’는 체크, ‘무관’은 가로선으로 구분한다. 처음 렌더링에서 선택한 칸의 배경이 회색으로 남고 C의 행 간격이 붙어 보였다. CSS 우선순위와 간격을 고쳤으나 수정 후 렌더링과 검증은 미완료다.
5. 390×844 기준 현행과 A·B·C를 동일 데이터로 렌더링한다. 첫 질문, 입력 중, 옵션 펼침과 복수 선택, 무관, 매매를 비교한다. 320·360·390·430px에서 항목명, 선택 표시, 하단 고정 버튼과 AI 비서 겹침을 확인한다. 이전 답 해제와 자동 이동도 점검한다. 이전 임시 폴더가 없어도 저장된 HTML에서 다시 렌더링할 수 있다. 비교 PNG 링크는 실제 생성 후 확인한다.
6. 마지막 캡처 재시도에서 Windows가 CLR 시작 중 0x8007000E를 반환했다. 새 세션에서 실행 환경과 결과 파일 유무부터 확인한다. 앱에서 같은 PC의 C:\dev\direction 작업 폴더를 볼 수 없다면 로컬 미커밋 자료가 있는지 먼저 확인한다. 기존 선택을 추측으로 다시 만들지 않는다.

6/8 시안까지만 제시한다. 7/8 연락처, 8/8 추가내용, 일정과 매물 등록은 다음 지시까지 보류한다. 이 인수인계는 커밋·푸시·배포 지시를 포함하지 않는다.
