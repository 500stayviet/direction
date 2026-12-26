# 등록 화면 1–119차 결정 기록 (보관 HTML 기반 복구)

이 문서는 보관된 원본 HTML의 119개 차수별 기록을 텍스트로 추출해 만든 복구본이다. 원래 Markdown의 완전한 바이트 사본은 아니다. 각 항목의 상태와 변경 이유 근거를 그대로 유지했다. 추론은 사용자 확정 의도를 의미하지 않는다. 원래 코드 행 번호는 당시 대조 기준이며 최신 사실로 재검증하지 않았다.

상태: 확정 59건, 비교 이력 46건, 부분 확정 10건, 원본 미확인 1건, 보류 3건
근거: 설계 해석 105건, 기록 근거 8건, 이유 미확인 3건, 사용자 요청 3건

출처: 보관 원본 `design-decisions-001-119.html`. 대표 시안 118건, 46차 원본 미확인. 비교 이력은 구현 대상이 아니며 보류와 부분 확정을 구분한다.

## 001 · 등록 첫 화면 C
**확정** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
입력 방법 네 가지를 제목 바로 아래 2×2로 둔다. 전체 단계 시안 중 첫 화면만 선택했다.

### 이유 · 설계 해석
원하는 입력 방식을 스크롤 없이 찾게 한다.

### 구현 시 확인할 점
직접·대화·메시지·사진이 각자 맞는 화면을 여는지 확인한다.

**코드 대조 · 입력 방법**
현행은 세로 버튼 스타일을 쓴다. 초안이 있으면 ‘입력 내용 확인’이 추가된다.

**적용 기준**
상단 2×2로 바꿔도 초안 복귀 경로를 지우지 않는다. 빈 상태의 그림에는 이 버튼이 없다.

- src/components/IntakeSourceBar.tsx · 93행
- src/components/RegistrationStepper.tsx · 464행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-1/C-home.png](design-mockups/customer-registration/round-1/C-home.png)
- [design-mockups/customer-registration/round-1/README.md](design-mockups/customer-registration/round-1/README.md)

## 002 · 버튼 안 중앙 정렬
**비교 이력** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
A2·B2는 가로, C2는 세로로 묶었다. 이 비교가 상단 C를 대체하지 않는다.

### 이유 · 설계 해석
안쪽 글자와 아이콘의 중심을 비교했다.

### 구현 시 확인할 점
화살표를 별도 기능으로 만들지 않는다.

**코드 대조 · 입력 방법**
현행은 세로 버튼 스타일을 쓴다. 초안이 있으면 ‘입력 내용 확인’이 추가된다.

**적용 기준**
상단 2×2로 바꿔도 초안 복귀 경로를 지우지 않는다. 빈 상태의 그림에는 이 버튼이 없다.

- src/components/IntakeSourceBar.tsx · 93행
- src/components/RegistrationStepper.tsx · 464행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-2/C2.png](design-mockups/customer-registration/round-2/C2.png)
- [design-mockups/customer-registration/round-2/README.md](design-mockups/customer-registration/round-2/README.md)

## 003 · 버튼 묶음 중앙 배치
**비교 이력** · 고객 · 직접 입력 · 근거: 기록 근거

### 변경 전후와 적용 범위
버튼 내부와 화면 전체의 중심을 구분했다. 채택 기준은 1차 상단 C다.

### 이유 · 기록 근거
사용자가 말한 중앙 정렬은 버튼 네 개의 묶음을 화면 중앙으로 옮기는 뜻이었다.

### 구현 시 확인할 점
비교용 배치로 상단 C를 덮어쓰지 않는다.

**코드 대조 · 입력 방법**
현행은 세로 버튼 스타일을 쓴다. 초안이 있으면 ‘입력 내용 확인’이 추가된다.

**적용 기준**
상단 2×2로 바꿔도 초안 복귀 경로를 지우지 않는다. 빈 상태의 그림에는 이 버튼이 없다.

- src/components/IntakeSourceBar.tsx · 93행
- src/components/RegistrationStepper.tsx · 464행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-3/C3.png](design-mockups/customer-registration/round-3/C3.png)
- [design-mockups/customer-registration/round-3/README.md](design-mockups/customer-registration/round-3/README.md)

## 004 · 거래종류 첫 질문
**비교 이력** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
직접 입력 뒤 첫 질문 배치를 비교했다. 최종 형태는 5차 F1이다.

### 이유 · 설계 해석
등록 방법과 거래종류를 별개의 선택으로 구별한다.

### 구현 시 확인할 점
첫 화면을 바꾸지 않고 거래종류를 선택한다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-4/compare.png](design-mockups/customer-registration/round-4/compare.png)
- [design-mockups/customer-registration/round-4/README.md](design-mockups/customer-registration/round-4/README.md)

## 005 · 거래종류 F1
**확정** · 고객 · 직접 입력 · 근거: 기록 근거

### 변경 전후와 적용 범위
F의 개별 카드와 E의 가운데 정렬을 결합한다. 매매·전세·월세를 유지한다.

### 이유 · 기록 근거
사용자가 말한 FE 정렬의 두 요소를 한 안에 결합했다.

### 구현 시 확인할 점
각 카드 전체를 눌러 거래를 한 번만 선택한다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-5/F1-deal.png](design-mockups/customer-registration/round-5/F1-deal.png)
- [design-mockups/customer-registration/round-5/README.md](design-mockups/customer-registration/round-5/README.md)

## 006 · 매물 유형 B
**확정** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
전세·월세는 7개를 4+3, 매매는 토지와 건물을 포함한 9개를 표시한다.

### 이유 · 설계 해석
거래에 맞지 않는 유형을 잘못 선택할 가능성을 줄인다.

### 구현 시 확인할 점
거래를 바꿀 때 이전 유형의 적용 가능 여부를 확인한다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-6/B-sale.png](design-mockups/customer-registration/round-6/B-sale.png)
- [design-mockups/customer-registration/round-6/README.md](design-mockups/customer-registration/round-6/README.md)

## 007 · 방 수 C
**확정** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
가구를 넣지 않은 방 구획 그림을 쓴다. 선택하면 한 칸으로 접고 화장실 수를 연다.

### 이유 · 설계 해석
그림에서 세어야 하는 대상이 방이라는 점을 분명히 한다.

### 구현 시 확인할 점
방 수를 다시 누르면 선택지가 열린다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-7/C-apt.png](design-mockups/customer-registration/round-7/C-apt.png)
- [design-mockups/customer-registration/round-7/README.md](design-mockups/customer-registration/round-7/README.md)

## 008 · 방 수 평면도
**비교 이력** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
평면도 변형을 비교했다. 실제 선택은 7차 C다.

### 이유 · 설계 해석
숫자와 평면도의 구획이 일치하는지 비교한다.

### 구현 시 확인할 점
그림 안 가구를 별도 입력 항목으로 만들지 않는다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-8/compare.png](design-mockups/customer-registration/round-8/compare.png)
- [design-mockups/customer-registration/round-8/README.md](design-mockups/customer-registration/round-8/README.md)

## 009 · 평면도 간소화
**비교 이력** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
가구와 여러 배경색을 덜어냈다. 이후에도 7차 C를 유지한다.

### 이유 · 설계 해석
방 개수 읽기에 필요 없는 장식을 줄인다.

### 구현 시 확인할 점
방 수와 선택 가능 범위가 바뀌지 않는다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-9/compare.png](design-mockups/customer-registration/round-9/compare.png)
- [design-mockups/customer-registration/round-9/README.md](design-mockups/customer-registration/round-9/README.md)

## 010 · 화장실 수 A
**확정** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
샤워기 아이콘으로 화장실 수를 구별한다. 11차에서 방 수와 함께 확정했다.

### 이유 · 설계 해석
두 숫자를 뒤바꿔 입력하는 실수를 줄인다.

### 구현 시 확인할 점
방 수가 유지된 상태에서 화장실 수만 수정한다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-10/A-apt.png](design-mockups/customer-registration/round-10/A-apt.png)
- [design-mockups/customer-registration/round-10/README.md](design-mockups/customer-registration/round-10/README.md)

## 011 · 방 C와 화장실 A
**확정** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
두 값을 선택하면 한 행에 접는다. 욕조 비교안 대신 샤워기를 사용한다.

### 이유 · 설계 해석
앞서 입력한 값은 남기면서 다음 항목을 위한 공간을 확보한다.

### 구현 시 확인할 점
하나를 다시 펼쳐도 다른 값이 사라지지 않는다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-11/room-shower-apt.png](design-mockups/customer-registration/round-11/room-shower-apt.png)
- [design-mockups/customer-registration/round-11/README.md](design-mockups/customer-registration/round-11/README.md)

## 012 · 평형 입력 비교
**비교 이력** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
빈칸·입력 중·입력 후 A~C를 비교했다. 상태 표현은 13차 S5를 따른다.

### 이유 · 설계 해석
비어 있는 칸과 현재 입력하는 칸을 구별한다.

### 구현 시 확인할 점
비교 예시 25평을 기본값으로 넣지 않는다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-12/compare.png](design-mockups/customer-registration/round-12/compare.png)
- [design-mockups/customer-registration/round-12/README.md](design-mockups/customer-registration/round-12/README.md)

## 013 · 입력 상태 S5
**확정** · 고객 · 직접 입력 · 근거: 기록 근거

### 변경 전후와 적용 범위
미선택은 회색, 입력 중에는 흰색과 남색 단일선 2px, 완료는 남색과 흰 글자다.

### 이유 · 기록 근거
초점이 옮겨가도 입력칸 크기를 유지하도록 단일선을 쓴다.

### 구현 시 확인할 점
입력과 재수정 사이에 행 위치가 흔들리지 않는다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-13/S5-focus.png](design-mockups/customer-registration/round-13/S5-focus.png)
- [design-mockups/customer-registration/round-13/README.md](design-mockups/customer-registration/round-13/README.md)

## 014 · 희망 금액 B
**부분 확정** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
범위의 ‘부터·까지’를 구별하는 B 배치를 계승한다. 단일 선택 조작은 15차로 갱신했다.

### 이유 · 설계 해석
범위의 어느 끝을 입력 중인지 남긴다.

### 구현 시 확인할 점
단일과 범위, 월세의 보증금과 월세를 각각 점검한다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-14/B-range.png](design-mockups/customer-registration/round-14/B-range.png)
- [design-mockups/customer-registration/round-14/README.md](design-mockups/customer-registration/round-14/README.md)

## 015 · 현재 항목 D4
**확정** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
빨간 세로선이 현재 항목을 따라가고 완료하면 사라진다. ‘단일’ 오른쪽에 스위치를 둔다.

### 이유 · 설계 해석
입력 위치와 완료 여부를 한눈에 구분한다.

### 구현 시 확인할 점
필수 별표와 현재 위치 표시를 혼동하지 않는다.

**코드 대조 · 고객 거래·구조·금액**
사용자가 고른 값에 따라 질문을 열고 단일 선택 뒤 다음 단계 진행을 요청한다.

**적용 기준**
순서와 적용 조건은 유지한다. 선택 카드의 아이콘과 단일 스위치, 입력 중 강조를 구분한다.

- src/components/CustomerRegistrationFlow.tsx · 112행
- src/components/CustomerFormFields.tsx · 536행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-15/D4-single.png](design-mockups/customer-registration/round-15/D4-single.png)
- [design-mockups/customer-registration/round-15/README.md](design-mockups/customer-registration/round-15/README.md)

## 016 · 희망 지역 C·B
**확정** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
한 줄 지역 카드 C와 동 선택창 B를 쓴다. 구의 모든 동을 선택한 때만 ‘전체’로 줄여 보여준다.

### 이유 · 설계 해석
여러 구를 골라도 읽기 쉽게 하면서 세부 선택을 보존한다.

### 구현 시 확인할 점
‘전체’ 표시 뒤에도 실제 동 배열이 유지되고 한 동 해제 시 요약이 풀린다.

**코드 대조 · 지역 요약**
구별로 동을 여러 개 고르고 완료하는 구조다. 16차 설명서는 기존 입력창에 동 이름이 나열된다고 기록했다.

**적용 기준**
표시만 ‘구 · 전체’로 줄인다. 각 동을 보존하고 한 동 해제 뒤 복원되는지 확인한다.

- src/components/PreferredLocationPicker.tsx · 258행
- src/lib/preferredLocation.ts · 127행
- src/components/CustomerFormFields.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-16/CB-summary.png](design-mockups/customer-registration/round-16/CB-summary.png)
- [design-mockups/customer-registration/round-16/README.md](design-mockups/customer-registration/round-16/README.md)

## 017 · 입주 희망일 A·B
**확정** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
날짜 카드 A와 중앙 정렬 달력 B를 쓴다. 매매에서 비입주를 켜면 단일이 꺼진다.

### 이유 · 설계 해석
비입주와 특정 날짜 지정이 동시에 보이는 혼란을 방지한다.

### 구현 시 확인할 점
전월세에는 비입주를 표시하지 않고 단일·기간을 각각 점검한다.

**코드 대조 · 입주 희망일**
단일 날짜 선택과 범위 입력이 같은 입주 항목에 있다.

**적용 기준**
매매 비입주에서는 단일을 끄고 비활성화한다. 전월세까지 비입주를 확대하지 않는다.

- src/components/CustomerFormFields.tsx · 813행
- src/components/DateRangePicker.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-17/AB-cards.png](design-mockups/customer-registration/round-17/AB-cards.png)
- [design-mockups/customer-registration/round-17/README.md](design-mockups/customer-registration/round-17/README.md)

## 018 · 희망 조건 비교
**비교 이력** · 고객 · 직접 입력 · 근거: 기록 근거

### 변경 전후와 적용 범위
조건 카드 여러 배치를 비교한 뒤 19차에서 기존 세로 배치로 돌아갔다.

### 이유 · 기록 근거
사용자가 기존 틀과 질문 순서 유지를 요청했다.

### 구현 시 확인할 점
비교안으로 질문을 재배열하지 않는다.

**코드 대조 · 조건별 노출**
현재 거래·유형과 보증금에 따라 조건 질문을 거른다.

**적용 기준**
전체 항목을 그림대로 항상 노출하지 않는다. 기존 조건 판정을 유지한다.

- src/lib/registrationReview.ts · 122행
- src/components/CustomerFormFields.tsx · 910행
- src/components/CustomerOptionsField.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-18/compare.png](design-mockups/customer-registration/round-18/compare.png)
- [design-mockups/customer-registration/round-18/README.md](design-mockups/customer-registration/round-18/README.md)

## 019 · 희망 조건 C
**확정** · 고객 · 직접 입력 · 근거: 기록 근거

### 변경 전후와 적용 범위
한 열을 유지하고 항목별 아이콘과 ‘필요·무관’ 버튼을 둔다. 거래별 대상 질문만 순차 표시한다.

### 이유 · 기록 근거
기존 순서를 유지하면서 현재 조건을 구분하는 방식이다.

### 구현 시 확인할 점
전세 아파트에서 대출·보증보험·주차·엘리베이터·옵션을 확인한다.

**코드 대조 · 조건별 노출**
현재 거래·유형과 보증금에 따라 조건 질문을 거른다.

**적용 기준**
전체 항목을 그림대로 항상 노출하지 않는다. 기존 조건 판정을 유지한다.

- src/lib/registrationReview.ts · 122행
- src/components/CustomerFormFields.tsx · 910행
- src/components/CustomerOptionsField.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-19/first.png](design-mockups/customer-registration/round-19/first.png)
- [design-mockups/customer-registration/round-19/README.md](design-mockups/customer-registration/round-19/README.md)

## 020 · 고객 연락처 B
**확정** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
이름 또는 명칭은 선택, 전화번호는 필수다. 둥근 입력칸의 값만 가운데에 둔다.

### 이유 · 설계 해석
이름을 모르는 경우에도 번호로 등록할 수 있음을 보여준다.

### 구현 시 확인할 점
이름 없이 진행하고 번호 자동 하이픈·필수 검증·중복 안내를 유지한다.

**코드 대조 · 고객 연락처와 메모**
고객명은 선택이고 전화번호는 필수다. 동일 번호를 확인한다.

**적용 기준**
번호 검증을 이름이나 선택 메모까지 확대하지 않는다. 중앙 정렬은 연락처에만 적용한다.

- src/lib/registrationReview.ts · 136행
- src/components/CustomerRegistrationFlow.tsx · 43행
- src/components/CustomerFormFields.tsx
- src/lib/duplicateEntity.ts
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/round-20/duplicate.png](design-mockups/customer-registration/round-20/duplicate.png)
- [design-mockups/customer-registration/round-20/README.md](design-mockups/customer-registration/round-20/README.md)

## 021 · 추가내용 B
**확정** · 고객 · 직접 입력 · 근거: 설계 해석

### 변경 전후와 적용 범위
둥근 메모칸과 편집 아이콘을 쓰고 본문은 왼쪽에 맞춘다.

### 이유 · 설계 해석
전화번호와 달리 긴 문장을 줄마다 같은 위치에서 읽게 한다.

### 구현 시 확인할 점
빈 메모·여러 줄 메모에서 확인 화면으로 이동할 수 있다.

**코드 대조 · 고객 연락처와 메모**
고객명은 선택이고 전화번호는 필수다. 동일 번호를 확인한다.

**적용 기준**
번호 검증을 이름이나 선택 메모까지 확대하지 않는다. 중앙 정렬은 연락처에만 적용한다.

- src/lib/registrationReview.ts · 136행
- src/components/CustomerRegistrationFlow.tsx · 43행
- src/components/CustomerFormFields.tsx
- src/components/RegistrationStepper.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/memo-B.png](design-mockups/customer-registration/confirmed/memo-B.png)
- direction-round-21.zip

## 022 · 입력 내용 확인
**비교 이력** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
한 목록·항목별 카드·두 열 표를 비교했다. 후속 검토에서는 C형 표를 발전시켰다.

### 이유 · 설계 해석
확인 화면에서 값과 항목명을 짝지어 검토한다.

### 구현 시 확인할 점
필수 미입력과 긴 메모를 포함해 값 누락을 비교한다.

**코드 대조 · 검토 목록 순서**
현재 고객 행 정의는 엘리베이터 → 고객명 → 희망 옵션이다. rowsForSteps는 해당 단계의 행을 필터링한다.

**적용 기준**
28차 기준은 엘리베이터 → 희망 옵션 → 고객명이다. 미선택 옵션은 행을 생략하고 명시적 무관은 남긴다.

- src/lib/registrationReview.ts · 307행
- src/components/CustomerRegistrationFlow.tsx · 255행
- src/components/RegistrationStepper.tsx
**관련 원본 또는 최종 참조**
- direction-round-22.zip / round-22/overview.png

## 023 · 확인 표 C1~C3
**비교 이력** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
값 칸 확장·그룹·편집 표시를 비교했다. 24차 비교 기준은 C2다.

### 이유 · 설계 해석
정보가 많을 때 편집할 행을 찾기 쉽게 한다.

### 구현 시 확인할 점
좁은 화면에서도 긴 값과 수정 위치를 구분한다.

**코드 대조 · 검토 목록 순서**
현재 고객 행 정의는 엘리베이터 → 고객명 → 희망 옵션이다. rowsForSteps는 해당 단계의 행을 필터링한다.

**적용 기준**
28차 기준은 엘리베이터 → 희망 옵션 → 고객명이다. 미선택 옵션은 행을 생략하고 명시적 무관은 남긴다.

- src/lib/registrationReview.ts · 307행
- src/components/CustomerRegistrationFlow.tsx · 255행
- src/components/RegistrationStepper.tsx
**관련 원본 또는 최종 참조**
- direction-round-23.zip / round-23/overview.png

## 024 · 한 화면 비교
**비교 이력** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
기본 표 C4, 조건 두 칸 C5, 큰 글씨 C6를 비교했다.

### 이유 · 설계 해석
확인할 정보량과 글자 크기의 균형을 살핀다.

### 구현 시 확인할 점
화면에 맞추려 값이나 아래쪽 버튼을 생략하지 않는다.

**코드 대조 · 검토 목록 순서**
현재 고객 행 정의는 엘리베이터 → 고객명 → 희망 옵션이다. rowsForSteps는 해당 단계의 행을 필터링한다.

**적용 기준**
28차 기준은 엘리베이터 → 희망 옵션 → 고객명이다. 미선택 옵션은 행을 생략하고 명시적 무관은 남긴다.

- src/lib/registrationReview.ts · 307행
- src/components/CustomerRegistrationFlow.tsx · 255행
- src/components/RegistrationStepper.tsx
**관련 원본 또는 최종 참조**
- direction-round-24.zip / round-24/compare.png

## 025 · 확인 표 행 높이
**비교 이력** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
40·36·32px를 비교했다. 26차는 C8을 기준으로 비교를 이어갔다.

### 이유 · 설계 해석
긴 목록에서 스크롤과 가독성의 균형을 살핀다.

### 구현 시 확인할 점
36px을 모든 입력칸과 버튼의 공통 규격으로 적용하지 않는다.

**코드 대조 · 검토 목록 순서**
현재 고객 행 정의는 엘리베이터 → 고객명 → 희망 옵션이다. rowsForSteps는 해당 단계의 행을 필터링한다.

**적용 기준**
28차 기준은 엘리베이터 → 희망 옵션 → 고객명이다. 미선택 옵션은 행을 생략하고 명시적 무관은 남긴다.

- src/lib/registrationReview.ts · 307행
- src/components/CustomerRegistrationFlow.tsx · 255행
- src/components/RegistrationStepper.tsx
**관련 원본 또는 최종 참조**
- direction-round-25.zip / round-25/rows.png

## 026 · AI 비서와 목록
**부분 확정** · 고객 · 확인과 저장 · 근거: 기록 근거

### 변경 전후와 적용 범위
아이콘·세 묶음·색상 라벨을 비교했다. AI 비서는 이동식으로 본문 위에 띄운다.

### 이유 · 기록 근거
비서가 떠 있는 화면에서 본문에 별도 영역을 잡지 않는다.

### 구현 시 확인할 점
AI 버튼을 옮겨도 목록 행과 하단 탭 위치가 유지된다.

**코드 대조 · 검토 목록 순서**
현재 고객 행 정의는 엘리베이터 → 고객명 → 희망 옵션이다. rowsForSteps는 해당 단계의 행을 필터링한다.

**적용 기준**
28차 기준은 엘리베이터 → 희망 옵션 → 고객명이다. 미선택 옵션은 행을 생략하고 명시적 무관은 남긴다.

- src/lib/registrationReview.ts · 307행
- src/components/CustomerRegistrationFlow.tsx · 255행
- src/components/RegistrationStepper.tsx
**관련 원본 또는 최종 참조**
- direction-round-26.zip / round-26/compare.png
- UI_GUIDELINES.md

## 027 · 검토 화면 E1~E3
**비교 이력** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
아이콘 카드·항목별 표·목록을 비교했다. E2 표는 28차의 출발점이다.

### 이유 · 설계 해석
수정해야 할 값을 항목 단위로 찾도록 한다.

### 구현 시 확인할 점
표 안에서 각 값과 연필의 연결을 확인한다.

**코드 대조 · 검토 목록 순서**
현재 고객 행 정의는 엘리베이터 → 고객명 → 희망 옵션이다. rowsForSteps는 해당 단계의 행을 필터링한다.

**적용 기준**
28차 기준은 엘리베이터 → 희망 옵션 → 고객명이다. 미선택 옵션은 행을 생략하고 명시적 무관은 남긴다.

- src/lib/registrationReview.ts · 307행
- src/components/CustomerRegistrationFlow.tsx · 255행
- src/components/RegistrationStepper.tsx
**관련 원본 또는 최종 참조**
- direction-round-27.zip / round-27/compare.png

## 028 · 입력 순서 E2-1
**확정** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
고객을 먼저 배치하는 E2-2 대신 입력 순서를 유지한다. 희망 옵션은 엘리베이터 다음이다.

### 이유 · 설계 해석
입력한 흐름대로 빠진 내용을 대조한다.

### 구현 시 확인할 점
고객명·전화번호·추가내용 순서와 항목별 수정 경로를 확인한다.

**코드 대조 · 검토 목록 순서**
현재 고객 행 정의는 엘리베이터 → 고객명 → 희망 옵션이다. rowsForSteps는 해당 단계의 행을 필터링한다.

**적용 기준**
28차 기준은 엘리베이터 → 희망 옵션 → 고객명이다. 미선택 옵션은 행을 생략하고 명시적 무관은 남긴다.

- src/lib/registrationReview.ts · 307행
- src/components/CustomerRegistrationFlow.tsx · 255행
- src/components/RegistrationStepper.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/review-F2.png](design-mockups/customer-registration/confirmed/review-F2.png)
- direction-round-28.zip

## 029 · 아이콘과 미입력
**부분 확정** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
E2-1의 항목 아이콘과 필수·선택 누락 표시를 나눴다. 최종 미입력 표현은 32차 기준이다.

### 이유 · 설계 해석
빈 선택값을 필수 입력 오류로 받아들이지 않게 한다.

### 구현 시 확인할 점
고객명만 빈 경우와 전화번호만 빈 경우를 구별한다.

**코드 대조 · 검토 목록 순서**
현재 고객 행 정의는 엘리베이터 → 고객명 → 희망 옵션이다. rowsForSteps는 해당 단계의 행을 필터링한다.

**적용 기준**
28차 기준은 엘리베이터 → 희망 옵션 → 고객명이다. 미선택 옵션은 행을 생략하고 명시적 무관은 남긴다.

- src/lib/registrationReview.ts · 307행
- src/components/CustomerRegistrationFlow.tsx · 255행
- src/components/RegistrationStepper.tsx
**관련 원본 또는 최종 참조**
- direction-round-29.zip / round-29/missing.png

## 030 · 희망 옵션 표시
**확정** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
선택 항목은 진한 파랑과 흰 체크, 명시적 무관은 옅은 파랑, 미선택은 행을 생략한다.

### 이유 · 설계 해석
아무 답을 하지 않은 경우와 조건이 무관하다는 답을 분리한다.

### 구현 시 확인할 점
무관·미선택·복수 선택의 세 경우를 확인한다.

**코드 대조 · 검토 목록 순서**
현재 고객 행 정의는 엘리베이터 → 고객명 → 희망 옵션이다. rowsForSteps는 해당 단계의 행을 필터링한다.

**적용 기준**
28차 기준은 엘리베이터 → 희망 옵션 → 고객명이다. 미선택 옵션은 행을 생략하고 명시적 무관은 남긴다.

- src/lib/registrationReview.ts · 307행
- src/components/CustomerRegistrationFlow.tsx · 255행
- src/components/RegistrationStepper.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/review-F2.png](design-mockups/customer-registration/confirmed/review-F2.png)
- direction-round-30.zip

## 031 · 왼쪽 열 F2 화이트
**확정** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
배경색 6안을 비교하고 흰 바탕에 짙은 항목명과 파란 아이콘을 선택했다.

### 이유 · 설계 해석
값 칸의 상태색이 항목명 색에 묻히지 않게 한다.

### 구현 시 확인할 점
배경색만으로 선택 상태를 판단하지 않는다.

**코드 대조 · 검토 경고와 수정**
상태별 문구와 조치 건수가 있고 행 자체로 편집한다.

**적용 기준**
연필을 추가해도 행을 누르는 경로를 보존한다. 선택 항목 공란은 경고 건수에서 제외한다.

- src/components/RegistrationStepper.tsx · 754행
- src/components/RegistrationStepper.tsx · 775행
- src/lib/registrationReview.ts
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/review-F2.png](design-mockups/customer-registration/confirmed/review-F2.png)
- direction-round-31.zip

## 032 · 미입력 B
**확정** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
선택값은 회색 ‘미입력’, 필수 전화번호는 연분홍·느낌표·‘입력 필요’로 표시한다.

### 이유 · 설계 해석
필수로 고칠 값과 선택해서 비워 둔 값을 구분한다.

### 구현 시 확인할 점
선택값을 확인 필요 건수에 포함하지 않는다.

**코드 대조 · 검토 경고와 수정**
상태별 문구와 조치 건수가 있고 행 자체로 편집한다.

**적용 기준**
연필을 추가해도 행을 누르는 경로를 보존한다. 선택 항목 공란은 경고 건수에서 제외한다.

- src/components/RegistrationStepper.tsx · 754행
- src/components/RegistrationStepper.tsx · 775행
- src/lib/registrationReview.ts
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/missing-B.png](design-mockups/customer-registration/confirmed/missing-B.png)
- direction-round-32.zip

## 033 · 공유 범위 기본창
**부분 확정** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
C의 남색 제목줄·아이콘·구분선을 사용한다. 스위치 선택 강조는 34차의 결합안이다.

### 이유 · 설계 해석
두 공유 대상의 차이를 읽은 뒤 선택하게 한다.

### 구현 시 확인할 점
초기에는 모두 꺼지고 팀이 없으면 팀 행이 없다.

**코드 대조 · 저장 직전 공유**
저장 전 팀 자격을 확인하고 스위치 선택값을 최종 확인할 때 전달한다.

**적용 기준**
켜진 행을 따로 강조한다. 104차 일반 매물의 중복 확인과 120차 방문 매물 중복 분기를 서로 바꾸지 않는다.

- src/components/NetworkShareConfirmModal.tsx · 56행
- src/components/NetworkShareConfirmModal.tsx · 51행
- src/app/customers/new/page.tsx
**관련 원본 또는 최종 참조**
- direction-round-33.zip / round-33/compare.png

## 034 · 공유 범위 C+B
**확정** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
켜진 대상에만 파란 선과 옅은 배경을 넣는다. 두 곳을 켜면 각 행을 따로 강조한다.

### 이유 · 설계 해석
선택한 공개 범위를 등록 전에 다시 확인하게 한다.

### 구현 시 확인할 점
한 곳씩 켜고 끄며 취소했을 때 입력 초안이 남는지 확인한다.

**코드 대조 · 저장 직전 공유**
저장 전 팀 자격을 확인하고 스위치 선택값을 최종 확인할 때 전달한다.

**적용 기준**
켜진 행을 따로 강조한다. 104차 일반 매물의 중복 확인과 120차 방문 매물 중복 분기를 서로 바꾸지 않는다.

- src/components/NetworkShareConfirmModal.tsx · 56행
- src/components/NetworkShareConfirmModal.tsx · 51행
- src/app/customers/new/page.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/share-CB.png](design-mockups/customer-registration/confirmed/share-CB.png)
- direction-round-34.zip

## 035 · 완료 안내 A~C
**비교 이력** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
흰색 중앙·한 줄·남색 강조형을 비교했다. 최종 완료 안내는 38차 K다.

### 이유 · 설계 해석
등록 성공을 별도 조작 없이 알린다.

### 구현 시 확인할 점
저장에 실패했을 때 완료 안내가 뜨지 않는다.

**코드 대조 · 등록 완료**
현재 완료 안내의 자동 닫힘은 1.6초다. 고객 공유 상태에 따른 이동 경로가 있다.

**적용 기준**
38차 K로 표현을 바꾸어도 성공 후 이동을 유지한다. 비공유는 비공유 탭, 공유는 전체 탭이다.

- src/components/SaveCompleteModal.tsx · 19행
- src/app/customers/new/page.tsx · 3행
**관련 원본 또는 최종 참조**
- direction-round-35.zip / round-35/compare.png

## 036 · 완료 안내 D~F
**비교 이력** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
흰색·네이비·초록 체크를 비교했다. 같은 성공 상태의 색상 변형이다.

### 이유 · 설계 해석
흐린 바탕 위에서 체크와 문구의 대비를 비교한다.

### 구현 시 확인할 점
표현이 달라도 실제 저장 횟수는 한 번이다.

**코드 대조 · 등록 완료**
현재 완료 안내의 자동 닫힘은 1.6초다. 고객 공유 상태에 따른 이동 경로가 있다.

**적용 기준**
38차 K로 표현을 바꾸어도 성공 후 이동을 유지한다. 비공유는 비공유 탭, 공유는 전체 탭이다.

- src/components/SaveCompleteModal.tsx · 19행
- src/app/customers/new/page.tsx · 3행
**관련 원본 또는 최종 참조**
- round-36-compare.png

## 037 · 완료 안내 G~I
**비교 이력** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
상단 안내·하단 알림·등록 버튼 전환을 비교했다. 최종 선택은 38차다.

### 이유 · 설계 해석
성공을 어느 위치에서 가장 쉽게 발견하는지 비교한다.

### 구현 시 확인할 점
등록 버튼 전환안을 최종 동작에 중복해서 넣지 않는다.

**코드 대조 · 등록 완료**
현재 완료 안내의 자동 닫힘은 1.6초다. 고객 공유 상태에 따른 이동 경로가 있다.

**적용 기준**
38차 K로 표현을 바꾸어도 성공 후 이동을 유지한다. 비공유는 비공유 탭, 공유는 전체 탭이다.

- src/components/SaveCompleteModal.tsx · 19행
- src/app/customers/new/page.tsx · 3행
**관련 원본 또는 최종 참조**
- round-37-compare.png

## 038 · 완료 안내 K
**확정** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
상자 없이 남색 흐림 위 중앙에 민트 체크와 ‘등록이 완료되었습니다’를 둔다.

### 이유 · 설계 해석
저장 성공과 사용자의 추가 선택이 필요한 경고를 구별한다.

### 구현 시 확인할 점
성공 후 약 1.6초 표시하고 기존 복귀 경로를 유지한다.

**코드 대조 · 등록 완료**
현재 완료 안내의 자동 닫힘은 1.6초다. 고객 공유 상태에 따른 이동 경로가 있다.

**적용 기준**
38차 K로 표현을 바꾸어도 성공 후 이동을 유지한다. 비공유는 비공유 탭, 공유는 전체 탭이다.

- src/components/SaveCompleteModal.tsx · 19행
- src/app/customers/new/page.tsx · 3행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/complete-K.png](design-mockups/customer-registration/confirmed/complete-K.png)
- round-38-compare.png

## 039 · 등록 취소 B
**확정** · 고객 · 확인과 저장 · 근거: 설계 해석

### 변경 전후와 적용 범위
노란 느낌표와 삭제 경고 아래 ‘계속 입력’을 흰색, ‘등록 취소’를 테두리로 둔다.

### 이유 · 설계 해석
작성 중인 내용을 실수로 잃을 가능성을 줄인다.

### 구현 시 확인할 점
계속 입력은 초안을 유지하고 등록 취소만 입력 방식 선택으로 돌아간다.

**코드 대조 · 취소 확인**
호출 위치에 따라 입력 방법이나 목록으로 돌아갈 수 있다.

**적용 기준**
‘계속 입력’은 작성 중인 값을 지키는 동작이다. 취소 후 목적지를 일률적으로 바꾸지 않는다.

- src/components/RegistrationStepper.tsx · 410행
- src/components/RegistrationStepper.tsx · 874행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/cancel-B.png](design-mockups/customer-registration/confirmed/cancel-B.png)
- direction-round-39.zip

## 040 · 마이크 사용 확인 B
**확정** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
대화 입력 직전 앱 안내에 민트 마이크와 질문을 중앙 배치한다.

### 이유 · 설계 해석
사용자가 지금 요구받는 권한이 마이크임을 알아보게 한다.

### 구현 시 확인할 점
앱 안내와 기기 권한을 구분하고 허용 전에 녹음을 시작하지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/microphone-B.png](design-mockups/customer-registration/confirmed/microphone-B.png)
- direction-round-40.zip

## 041 · 첫 음성 질문 A~C
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
입력 카드·가운데 정렬·남색 제목줄을 비교했다. 이후 69차 화면을 기준으로 삼는다.

### 이유 · 설계 해석
마이크 허용 직후 무엇을 말할지 바로 알리려는 비교다.

### 구현 시 확인할 점
예시가 실제 답변으로 저장되지 않게 한다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-41.zip / round-41/compare.png

## 042 · 인식 전후 D~F
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
왼쪽 정렬·입력칸 강조·한 줄 표시를 ‘전세’ 인식 전후로 대조했다.

### 이유 · 설계 해석
말하기 전 안내와 인식 결과가 같은 위치에서 읽히는지 살핀다.

### 구현 시 확인할 점
대기와 듣는 중, 인식 중을 별개 상태로 확인한다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-42.zip / round-42/compare.png

## 043 · 거래종류 G~I
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
한 칸·화이트·가운데 정렬을 비교했다. 44차는 H를 이어 썼다.

### 이유 · 설계 해석
질문과 예시가 다른 조작처럼 보이는 현상을 줄인다.

### 구현 시 확인할 점
H를 후속 비교의 기준으로만 사용한다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-43.zip / round-43/compare.png

## 044 · H1 글자 위계
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
H의 단계·질문·항목·예시 크기를 H1과 비교했다.

### 이유 · 설계 해석
사용자가 읽을 것과 답할 것을 구분한다.

### 구현 시 확인할 점
글자 크기가 질문 수나 음성 진행을 바꾸지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-44.zip / round-44/compare.png

## 045 · H2~H4
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
큰 글자·배경 강조·왼쪽 정렬을 비교했다. 47차에 H2가 비교 기준으로 재등장한다.

### 이유 · 설계 해석
작은 화면에서도 질문을 쉽게 읽도록 한다.

### 구현 시 확인할 점
H2 이후의 파형을 별도 선택으로 본다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-45.zip / round-45/compare.png

## 046 · 원본 미확인
**원본 미확인** · 고객 · 음성 화면 · 근거: 이유 미확인

### 변경 전후와 적용 범위
번호에 대응하는 파일이나 확정 기록을 찾지 못했다. 45차와 47차 사이의 내용을 임의로 채우지 않았다.

### 이유 · 이유 미확인
해당 차수가 발행됐는지와 목적 모두 미확인이다.

### 구현 시 확인할 점
이 번호에서 새 기능이나 규격을 가져오지 않는다.


## 047 · J~L 음성 표시
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
H2 막대와 물결·마이크·점 파형을 비교했다.

### 이유 · 설계 해석
실제 발화가 들어오는 상태를 알아보기 쉽게 한다.

### 구현 시 확인할 점
모의 파형이 실제 음성 인식 성능을 검증하지는 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-47.zip / round-47/compare.png

## 048 · M~O 답변 배치
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
말풍선·중앙 마이크·입력 카드에서 회색 예시와 파란 인식 결과를 대조했다.

### 이유 · 설계 해석
답변 위치를 놓치지 않게 한다.

### 구현 시 확인할 점
같은 문장을 별도 답변으로 두 번 추가하지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-48.zip / round-48/compare.png

## 049 · P~R 강조 정도
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
잔물결·작은 빛·연한 민트를 비교했다.

### 이유 · 설계 해석
음성 표시가 질문보다 지나치게 강조되지 않게 한다.

### 구현 시 확인할 점
표시 변화가 녹음 시작이나 정지를 의미하지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-49.zip / round-49/compare.png

## 050 · S~V 파형 크기
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
미니 파형·마이크·음량 눈금·한 줄 파형을 비교했다.

### 이유 · 설계 해석
답변을 읽는 공간과 음성 상태 영역을 나눈다.

### 구현 시 확인할 점
각 상태에서 조작부가 가리지 않는지 본다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-50.zip / round-50/compare.png

## 051 · S1~S4 파형 위치
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
가로 막대·중앙 마이크·입력칸 안·한 줄 파형을 비교했다.

### 이유 · 설계 해석
파형과 입력 결과가 서로 가리지 않는 위치를 찾는다.

### 구현 시 확인할 점
기존 정지·이동 동작과 표시용 파형을 구분한다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-51.zip / round-51/compare.png

## 052 · W1~W4 색과 형태
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
빨간 점·주홍 마이크·겹곡선·주황 막대를 비교했다.

### 이유 · 설계 해석
듣는 중 상태를 파란 답변과 구분한다.

### 구현 시 확인할 점
색으로 권한 오류나 저장 성공을 새로 표현하지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-52.zip / round-52/compare.png

## 053 · 음성 표시 8종
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
막대·점 곡선·원형 눈금 등 음성 표시 자체를 비교했다.

### 이유 · 설계 해석
상태를 짧은 시선으로 구별할 방법을 찾는다.

### 구현 시 확인할 점
전체 등록 폼 선택으로 확대하지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- voice-53.png
- voice-53.html

## 054 · 빛 효과 6종
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
빛 구슬·입자 고리·겹파형 등 여섯 표현을 대조했다.

### 이유 · 설계 해석
움직임의 복잡도가 시선을 분산시키는지 비교한다.

### 구현 시 확인할 점
실제 서비스에 모든 효과를 합쳐 넣지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- voice-54.png
- voice-54.html

## 055 · 간결한 음성 표시 6종
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
작은 별·말풍선·한 줄 파형 등을 비교했다. 후속 56차는 03 단일 곡선을 썼다.

### 이유 · 설계 해석
작은 공간에서도 인식 상태가 보이게 한다.

### 구현 시 확인할 점
표시만 보고 별도 마이크 기능을 추가하지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- voice-55.png
- voice-55.html

## 056 · 03 단일 곡선
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
주홍색 한 줄 파형을 모바일 거래종류 질문에 적용해 봤다.

### 이유 · 설계 해석
독립 효과가 실제 질문과 함께 보일 때 균형을 살핀다.

### 구현 시 확인할 점
‘말하기’ 전과 ‘듣는 중’, 결과를 구분한다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-56.zip / round-56/states.png

## 057 · 회색 예시 30px
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
예시 글자 크기를 30px로 키운 비교다.

### 이유 · 설계 해석
읽어야 할 발화 예시가 작아 보이는 문제를 줄인다.

### 구현 시 확인할 점
인식 답변의 규격은 58·69차와 함께 확인한다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-57.zip / round-57/sizes.png

## 058 · 예시와 결과 30px
**부분 확정** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
예시와 인식 결과에 모두 30px를 적용했다. 거래종류 기준은 69차에 반영됐다.

### 이유 · 설계 해석
인식 결과로 교체될 때 글줄이 튀지 않게 한다.

### 구현 시 확인할 점
유형처럼 긴 목록의 예시는 72차 별도 규격을 적용한다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-58.zip / round-58/sizes.png

## 059 · 음성 하단 조작부
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
개별 버튼·구분선·둥근 바·다음 강조를 비교했다. 후속 시안의 C는 비교용이다.

### 이유 · 설계 해석
이전과 다음 이동, 정지의 역할을 구분한다.

### 구현 시 확인할 점
첫 질문에서는 이전 비활성 상태를 확인한다. 버튼 모양을 독립 확정하지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-59.zip / round-59/full.png

## 060 · 파형과 상태 위치
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
버튼 위 두 줄·한 줄과 버튼 아래를 비교했다.

### 이유 · 설계 해석
‘듣는 중’이 어떤 파형에 해당하는지 분명하게 한다.

### 구현 시 확인할 점
상태 안내가 버튼 터치를 가리지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-60.zip / round-60/full.png

## 061 · 질문 수직 위치
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
L1에서 질문과 음성 표시를 조금 내린 안과 더 내린 안을 비교했다.

### 이유 · 설계 해석
중앙 여백의 균형을 확인한다.

### 구현 시 확인할 점
짧은 화면에서 하단 조작부와 겹치지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-61.zip / round-61/full.png

## 062 · 예시와 파형 간격
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
L1-B보다 예시와 파형 사이 간격을 좁혔다.

### 이유 · 설계 해석
예시와 인식 상태가 한 질문에 속해 보이게 한다.

### 구현 시 확인할 점
69차의 구분선 아래 간격과 측정 기준을 혼동하지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-62.zip / round-62/full.png

## 063 · 질문·답·듣기 구분
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
구분선·답변 배경·영역별 색을 비교했다.

### 이유 · 설계 해석
어디까지 질문이고 어디부터 인식 상태인지 알려 준다.

### 구현 시 확인할 점
경계선을 새 입력칸으로 만들지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-63.zip / round-63/full.png

## 064 · 질문과 항목 간격
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
질문과 ‘거래종류’ 사이의 48px와 28px를 비교했다.

### 이유 · 설계 해석
항목명을 위 질문과 묶어 읽게 한다.

### 구현 시 확인할 점
390px 기준의 비교 수치를 모든 기기에 고정하지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-64.zip / round-64/full.png

## 065 · 항목명 강조
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
A2에서 거래종류 라벨 크기를 비교했다. 최종 거래종류는 69차의 24px다.

### 이유 · 설계 해석
질문과 말할 값 사이에 항목명이 묻히지 않게 한다.

### 구현 시 확인할 점
단계·항목명·예시의 크기를 각각 확인한다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- voice-label-65.png

## 066 · 질문 크기
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
질문 30·28·26px를 비교했다. 항목 24px와 예시 30px를 유지했다.

### 이유 · 설계 해석
현재 질문보다 답을 말할 단서가 먼저 읽히게 한다.

### 구현 시 확인할 점
거래종류 최종 28·24·30px 위계를 확인한다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-66.zip / round-66/full.png

## 067 · 질문 묶음 이동
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
묶음을 40px 또는 72px 올리고 예시와 항목 사이를 좁혔다.

### 이유 · 설계 해석
상단과 하단의 여백을 배분한다.

### 구현 시 확인할 점
작은 화면에서 같은 픽셀만큼 강제로 올리지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-67.zip / round-67/full.png

## 068 · 하단 구분선 제거안
**비교 이력** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
A2-2에서 구분선을 빼고 10px 간격을 시험했다. 이 선택은 69차로 변경됐다.

### 이유 · 설계 해석
구분선 없이도 두 영역을 나눌 수 있는지 비교한다.

### 구현 시 확인할 점
구분선 없는 상태를 최종안으로 쓰지 않는다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-68.zip / round-68/full.png

## 069 · 구분선 복원 B
**확정** · 고객 · 음성 화면 · 근거: 설계 해석

### 변경 전후와 적용 범위
예시 아래 구분선을 복원하고 파형까지 16px를 둔다. 회색 예시 자리에 파란 답변을 한 번 표시한다.

### 이유 · 설계 해석
인식한 말을 읽으면서 듣기 상태와 답변 영역도 구별한다.

### 구현 시 확인할 점
하단에 같은 인식 원문을 중복 표시하지 않는다. 실제 음성 입력은 유지한다.

**코드 대조 · 음성 표시와 조작**
현행에는 하단 인식 원문과 정지 시 중간 인식을 확정하는 동작이 있다.

**적용 기준**
69차는 예시 자리에 답을 한 번 보여 준다. 중복 표시는 줄이되 정지·이동·인식 결과 처리까지 없애지 않는다.

- src/components/IntakeTalkModal.tsx · 2105행
- src/components/IntakeTalkModal.tsx · 1957행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-deal-B-live.png](design-mockups/customer-registration/confirmed/talk-deal-B-live.png)
- direction-round-69.zip

## 070 · 이전 답변 표시
**보류** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
누적 표시·현재 질문만·전세 표시·한 줄 요약을 비교했다. 앞 답변을 남기는 규칙은 미확정이다.

### 이유 · 설계 해석
현재 질문에 집중하면서 직전 답변을 얼마나 남길지 비교한다.

### 구현 시 확인할 점
후속 예시의 이전 행 생략을 전체 대화 기록 삭제로 해석하지 않는다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- direction-round-70.zip / round-70/full.png

## 071 · 매물유형 예시 정렬
**비교 이력** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
가운데·왼쪽·세 열을 비교했다. 왼쪽 정렬은 72차로 이어졌다.

### 이유 · 설계 해석
여러 유형을 같은 시작점에서 훑어보게 한다.

### 구현 시 확인할 점
예시의 줄바꿈이 선택 가능한 목록에 영향을 주지 않는다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- direction-round-71.zip / round-71/full.png

## 072 · 매매 유형 B2
**부분 확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
매매 9개를 왼쪽 정렬로 세 줄에 세 개씩 표시한다. 전월세 구성과 이전 답변 노출은 별도다.

### 이유 · 설계 해석
긴 예시를 한 화면에 고르게 나눠 읽는다.

### 구현 시 확인할 점
390px 예시 22px·인식 결과 30px를 확인하고 매매 전용 항목을 전월세에 넣지 않는다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-type-B2.png](design-mockups/customer-registration/confirmed/talk-type-B2.png)
- direction-round-72.zip

## 073 · 방·화장실 A
**확정** · 고객 · 음성 질문 · 근거: 기록 근거

### 변경 전후와 적용 범위
현재 질문만 두고 ‘방 3개 화장실 1개’와 ‘방3 화1’을 예시로 든다.

### 이유 · 기록 근거
현재 항목에 집중하도록 완료한 유형과 다음 평형 행을 함께 띄우지 않는다.

### 구현 시 확인할 점
두 숫자가 각 필드에 맞고 종료된 질문의 값은 유지된다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-rooms-A.png](design-mockups/customer-registration/confirmed/talk-rooms-A.png)
- DESIGN_APP_HANDOFF.md

## 074 · 평형 A
**확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
‘25 또는 25평’ 한 줄을 인식한 평형으로 교체한다.

### 이유 · 설계 해석
숫자만 말해도 된다는 입력 방법을 알려 준다.

### 구현 시 확인할 점
단위 유무에 따라 값이 달라지지 않는지 확인한다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-area-A.png](design-mockups/customer-registration/confirmed/talk-area-A.png)

## 075 · 희망 금액 A
**확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
거래가액 예시를 매매·전세·월세별로 바꾼다.

### 이유 · 설계 해석
거래마다 다른 숫자의 의미를 발화 전에 알려 준다.

### 구현 시 확인할 점
보증금과 월세가 바뀌거나 예시가 값으로 남지 않는다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-money-A.png](design-mockups/customer-registration/confirmed/talk-money-A.png)

## 076 · 선호지역 A
**확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
‘강동구 성내동’처럼 구와 동을 한 줄로 안내한다.

### 이유 · 설계 해석
동명만으로 지역이 모호해지는 일을 줄인다.

### 구현 시 확인할 점
예시와 인식된 구·동을 구분하고 지역 선택값을 유지한다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-location-A.png](design-mockups/customer-registration/confirmed/talk-location-A.png)

## 077 · 입주 희망일 C
**확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
단일과 기간의 발화 예시를 좌우로 구분하고 답변은 예시 자리에 표시한다.

### 이유 · 설계 해석
날짜 하나와 시작·종료 두 날짜의 차이를 알려 준다.

### 구현 시 확인할 점
단일·기간을 각각 시험한다. 비입주 조건은 거래에 따라 유지한다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-dates-C.png](design-mockups/customer-registration/confirmed/talk-dates-C.png)

## 078 · 대출 C
**확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
‘대출 필요’와 ‘대출 무관’을 세로선 양쪽에 표시한다.

### 이유 · 설계 해석
고객이 말할 수 있는 서로 다른 두 답을 보여준다.

### 구현 시 확인할 점
‘무관’을 누락이나 매물의 ‘불가’로 저장하지 않는다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-loan-C.png](design-mockups/customer-registration/confirmed/talk-loan-C.png)

## 079 · 엘리베이터 C
**확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
필요와 무관을 대출과 같은 구조로 표시한다.

### 이유 · 설계 해석
조건마다 설명을 새로 익히지 않아도 답할 수 있게 한다.

### 구현 시 확인할 점
해당 조건이 적용되는 유형에서만 노출한다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-elevator-C.png](design-mockups/customer-registration/confirmed/talk-elevator-C.png)

## 080 · 희망 옵션 일괄 질문
**비교 이력** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
옵션 전체를 한 번에 예시로 보여주는 방식을 비교했다. 81·82차가 이를 대체한다.

### 이유 · 설계 해석
옵션이 필요한지와 무엇이 필요한지를 구분할 필요가 있다.

### 구현 시 확인할 점
기존 한 질문을 두 새 질문에 더해 세 번 묻지 않는다.

**코드 대조 · 고객 희망 옵션**
현재 음성 안내는 품목과 무관을 한 질문에서 받는다.

**적용 기준**
81·82차는 필요 여부 → 품목으로 나눈다. 선택 전 ‘건너뛰기’, 선택 후 ‘다음’, ‘이전’은 필요 여부로 돌아간다.

- src/lib/intakeSteps.ts · 176행
- src/lib/intakeSteps.ts · 1977행
- src/components/IntakeTalkModal.tsx
**관련 원본 또는 최종 참조**
- direction-round-80.zip / round-80/full.png

## 081 · 옵션 필요 여부 C
**확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
한 질문에서 받던 옵션을 필요 여부와 품목으로 분리한다. ‘무관’은 목록을 비우고 7/8로, 건너뛰기는 미입력이다.

### 이유 · 설계 해석
무관한 고객에게 가전 목록을 읽거나 고르게 하지 않는다.

### 구현 시 확인할 점
‘필요’에서만 6/8에 머물고 ‘무관’과 미응답을 따로 시험한다.

**코드 대조 · 고객 희망 옵션**
현재 음성 안내는 품목과 무관을 한 질문에서 받는다.

**적용 기준**
81·82차는 필요 여부 → 품목으로 나눈다. 선택 전 ‘건너뛰기’, 선택 후 ‘다음’, ‘이전’은 필요 여부로 돌아간다.

- src/lib/intakeSteps.ts · 176행
- src/lib/intakeSteps.ts · 1977행
- src/components/IntakeTalkModal.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-options-need-C.png](design-mockups/customer-registration/confirmed/talk-options-need-C.png)
- WORK_REPORTS/2026-12-25-customer-registration-voice.md

## 082 · 옵션 복수 선택 C
**확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
필요한 경우에만 가전 5개를 3+2로 표시하고 음성과 터치로 추가·해제한다.

### 이유 · 설계 해석
말로 고른 여러 개 중 일부만 바로잡기 쉽게 한다.

### 구현 시 확인할 점
이전은 필요 여부, 다음은 연락처로 이동한다. 선택을 중복 저장하지 않는다.

**코드 대조 · 고객 희망 옵션**
현재 음성 안내는 품목과 무관을 한 질문에서 받는다.

**적용 기준**
81·82차는 필요 여부 → 품목으로 나눈다. 선택 전 ‘건너뛰기’, 선택 후 ‘다음’, ‘이전’은 필요 여부로 돌아간다.

- src/lib/intakeSteps.ts · 176행
- src/lib/intakeSteps.ts · 1977행
- src/components/IntakeTalkModal.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-options-C-multi.png](design-mockups/customer-registration/confirmed/talk-options-C-multi.png)
- WORK_REPORTS/2026-12-25-customer-registration-voice.md

## 083 · 이름과 상호 비교
**비교 이력** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
기본형·선택 안내·이름과 상호 예시를 비교했다. 85차의 고객명 또는 명칭으로 이어졌다.

### 이유 · 설계 해석
사람 이름 이외의 고객 식별 방식을 안내한다.

### 구현 시 확인할 점
상호를 추가 필수 필드로 만들지 않는다.

**코드 대조 · 긴 고객 명칭**
현재 이름 해석기는 첫 단어 또는 라벨 다음 단어를 취한다. 긴 명칭을 표시만 고치면 저장값이 잘릴 수 있다.

**적용 기준**
85차는 원문 전체를 명칭으로 유지한다. 숫자와 거래 표현이 다른 필드에 들어가지 않는지 저장 후 재조회한다.

- src/lib/intakeSteps.ts · 462행
- src/lib/intakeSteps.ts · 461행
- src/components/IntakeTalkModal.tsx
**관련 원본 또는 최종 참조**
- direction-round-83.zip / round-83/full.png

## 084 · 이름과 별칭 비교
**비교 이력** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
이름 또는 별칭 예시로 표현을 조정했다. 최종 문구는 ‘고객명 또는 명칭’이다.

### 이유 · 설계 해석
‘상호’만 가능한 것으로 오해하지 않게 한다.

### 구현 시 확인할 점
두 예시를 각기 입력해야 하는 두 칸으로 만들지 않는다.

**코드 대조 · 긴 고객 명칭**
현재 이름 해석기는 첫 단어 또는 라벨 다음 단어를 취한다. 긴 명칭을 표시만 고치면 저장값이 잘릴 수 있다.

**적용 기준**
85차는 원문 전체를 명칭으로 유지한다. 숫자와 거래 표현이 다른 필드에 들어가지 않는지 저장 후 재조회한다.

- src/lib/intakeSteps.ts · 462행
- src/lib/intakeSteps.ts · 461행
- src/components/IntakeTalkModal.tsx
**관련 원본 또는 최종 참조**
- direction-round-84.zip / round-84/full.png

## 085 · 고객명 또는 명칭 C
**확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
기존 첫 단어 처리에서 공백·숫자를 포함한 전체 명칭 보존으로 변경한다. 사람과 태그 아이콘으로 예시를 나눈다.

### 이유 · 설계 해석
긴 명칭이 잘리거나 그 안의 숫자가 거래 정보로 잘못 해석되는 일을 막는다.

### 구현 시 확인할 점
‘포레온 30평대 전세 고객’을 그대로 저장하고 기존 평형·거래를 유지한다. 이름은 생략 가능하다.

**코드 대조 · 긴 고객 명칭**
현재 이름 해석기는 첫 단어 또는 라벨 다음 단어를 취한다. 긴 명칭을 표시만 고치면 저장값이 잘릴 수 있다.

**적용 기준**
85차는 원문 전체를 명칭으로 유지한다. 숫자와 거래 표현이 다른 필드에 들어가지 않는지 저장 후 재조회한다.

- src/lib/intakeSteps.ts · 462행
- src/lib/intakeSteps.ts · 461행
- src/components/IntakeTalkModal.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-name-C-alias.png](design-mockups/customer-registration/confirmed/talk-name-C-alias.png)
- voice-name-85.png

## 086 · 전화번호 A
**확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
현재 전화번호만 한 줄에 표시한다. 010 휴대전화는 3·4·4로 구분한다.

### 이유 · 설계 해석
긴 숫자를 읽어 확인하기 쉽게 하고 직전 답의 반복을 줄인다.

### 구현 시 확인할 점
완성 후 추가내용으로 이동한다. 번호 누락 안내 디자인은 89차와 분리한다.

**코드 대조 · 고객 음성 마무리**
전화번호 누락 안내와 메모를 생략하고 검토하는 경로가 있다.

**적용 기준**
86·87차는 정상 입력 상태다. 88·89차 예외 표시의 최종 선택까지 추정하지 않는다.

- src/components/IntakeTalkModal.tsx · 2031행
- src/components/IntakeTalkModal.tsx · 2237행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-phone-A-live.png](design-mockups/customer-registration/confirmed/talk-phone-A-live.png)

## 087 · 추가내용 B
**확정** · 고객 · 음성 질문 · 근거: 설계 해석

### 변경 전후와 적용 범위
짧거나 긴 문장 모두 회색 예시 자리에 파란색으로 한 번 표시한다.

### 이유 · 설계 해석
인식 결과를 반복 없이 대조한다.

### 구현 시 확인할 점
긴 문장이 잘리지 않는지 확인한다. 확인 버튼 선택까지 확장하지 않는다.

**코드 대조 · 고객 음성 마무리**
전화번호 누락 안내와 메모를 생략하고 검토하는 경로가 있다.

**적용 기준**
86·87차는 정상 입력 상태다. 88·89차 예외 표시의 최종 선택까지 추정하지 않는다.

- src/components/IntakeTalkModal.tsx · 2031행
- src/components/IntakeTalkModal.tsx · 2237행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/talk-memo-B-long.png](design-mockups/customer-registration/confirmed/talk-memo-B-long.png)

## 088 · 확인 전환·전세 조건
**보류** · 고객 · 음성 질문 · 근거: 이유 미확인

### 변경 전후와 적용 범위
고객 음성 추가내용 후 확인 버튼, 전세보증보험, 주차 세 화면은 보류다.

### 이유 · 이유 미확인
세 화면의 최종 선택과 보류 이유가 확인되지 않는다.

### 구현 시 확인할 점
매물 111·112·115차 결정을 고객에게 자동 적용하지 않는다.

**코드 대조 · 고객 음성 마무리**
전화번호 누락 안내와 메모를 생략하고 검토하는 경로가 있다.

**적용 기준**
86·87차는 정상 입력 상태다. 88·89차 예외 표시의 최종 선택까지 추정하지 않는다.

- src/components/IntakeTalkModal.tsx · 2031행
- src/components/IntakeTalkModal.tsx · 2237행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-88.zip / round-88/finish-full.png
- DESIGN_APP_HANDOFF.md

## 089 · 음성 예외 3종
**보류** · 고객 · 음성 질문 · 근거: 이유 미확인

### 변경 전후와 적용 범위
고객 마이크 연결 실패·전화번호 미입력·추가내용 없이 확인의 표현은 보류다.

### 이유 · 이유 미확인
직접 입력과 매물 음성 화면의 결정만으로 고객 음성 예외를 확정할 수 없다.

### 구현 시 확인할 점
기존 필수 검증을 없애지 않는다. 94차는 고객 직접 수정의 경고다.

**코드 대조 · 고객 음성 마무리**
전화번호 누락 안내와 메모를 생략하고 검토하는 경로가 있다.

**적용 기준**
86·87차는 정상 입력 상태다. 88·89차 예외 표시의 최종 선택까지 추정하지 않는다.

- src/components/IntakeTalkModal.tsx · 2031행
- src/components/IntakeTalkModal.tsx · 2237행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- direction-round-89.zip / round-89/mic-full.png
- DESIGN_APP_HANDOFF.md

## 090 · 고객 양식·메시지·분석 C/B/A
**확정** · 고객 · 기타 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
15개 양식 항목은 순서대로, 닫기·복사는 하단에 둔다. 메시지 600자와 중앙 분석 상태를 유지한다.

### 이유 · 설계 해석
복사, 입력, 분석 대기를 구분하고 빈 내용을 제출하지 않게 한다.

### 구현 시 확인할 점
공백만 입력하면 반영하기가 비활성이다. 분석 시작을 등록 성공으로 표시하지 않는다.

**코드 대조 · 메시지·사진·양식**
빈 메시지는 반영이 차단되고 기존 초안을 초기화할 때 확인하는 별도 창이 있다.

**적용 기준**
고객 15항목과 매물 18항목을 구별한다. 확인 취소 시 초안과 이미 입력한 값을 유지한다.

- src/components/IntakeMessageModal.tsx · 69행
- src/components/IntakeResetModal.tsx · 6행
- src/components/BlankFormModal.tsx
- src/components/IntakeAiBusyOverlay.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/msg-B.png](design-mockups/customer-registration/confirmed/msg-B.png)

## 091 · 고객 사진 입력 B 3종
**확정** · 고객 · 기타 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
접근 허용, 기존 값이 있을 때만 초기화 확인, 문자 인식 실패 시 메시지 입력 안내를 표시한다.

### 이유 · 설계 해석
첫 입력 때 불필요한 경고를 피하고 기존 초안은 보호한다.

### 구현 시 확인할 점
취소 시 기존 값이 남고 인식 실패만으로 내용을 지우지 않는다.

**코드 대조 · 메시지·사진·양식**
빈 메시지는 반영이 차단되고 기존 초안을 초기화할 때 확인하는 별도 창이 있다.

**적용 기준**
고객 15항목과 매물 18항목을 구별한다. 확인 취소 시 초안과 이미 입력한 값을 유지한다.

- src/components/IntakeMessageModal.tsx · 69행
- src/components/IntakeResetModal.tsx · 6행
- src/components/IntakePhotoPicker.tsx
- src/components/IntakeSourceBar.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/photo-reset-B.png](design-mockups/customer-registration/confirmed/photo-reset-B.png)

## 092 · 고객 수정 1~3 v3 A
**부분 확정** · 고객 · 기타 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
거래·유형·금액 카드를 상단 AI 비서 아래에 두고 펼치거나 값을 바꿔도 윗선을 유지한다. v3 선택은 위치에 한정한다.

### 이유 · 설계 해석
수정 중 현재 조작 위치를 잃지 않게 한다.

### 구현 시 확인할 점
1~3단계 모두 펼치기 전후를 비교한다. 이전 예시의 버튼 비율까지 확정하지 않는다.

**코드 대조 · 확인 화면에서 수정**
수정 완료·취소 후 원래 행으로 돌아가며 의존 값은 다시 선택해야 할 수 있다.

**적용 기준**
92차 v3은 카드 위치만 확정했다. 매물 수정 1~3단계는 119차 기준이다. 106차의 입주 스위치 정렬은 수정 화면에 명시됐다.

- src/components/RegistrationStepper.tsx · 366행
- src/components/RegistrationStepper.tsx · 107행
- src/components/CustomerRegistrationFlow.tsx
- src/components/CustomerFormFields.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/edit-type-92v3-A-open.png](design-mockups/customer-registration/confirmed/edit-type-92v3-A-open.png)
- direction-round-92.zip
- direction-round-92v2.zip
- direction-round-92v3.zip

## 093 · 고객 수정 4~6 B
**확정** · 고객 · 기타 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
기존 지역·입주일·조건 카드를 재사용한다. ‘수정 N/8’과 ‘취소·수정 완료’를 1:2로 둔다.

### 이유 · 설계 해석
검토 중의 수정과 신규 입력 진행을 구별한다.

### 구현 시 확인할 점
연필로 연 행에 돌아올 때 취소와 완료 결과를 구분한다.

**코드 대조 · 확인 화면에서 수정**
수정 완료·취소 후 원래 행으로 돌아가며 의존 값은 다시 선택해야 할 수 있다.

**적용 기준**
92차 v3은 카드 위치만 확정했다. 매물 수정 1~3단계는 119차 기준이다. 106차의 입주 스위치 정렬은 수정 화면에 명시됐다.

- src/components/RegistrationStepper.tsx · 366행
- src/components/RegistrationStepper.tsx · 107행
- src/components/CustomerRegistrationFlow.tsx
- src/components/CustomerFormFields.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/edit-move-93-B.png](design-mockups/customer-registration/confirmed/edit-move-93-B.png)

## 094 · 고객 수정 7~8 B
**확정** · 고객 · 기타 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
이름·번호는 가운데, 메모는 왼쪽에 둔다. 번호를 지우고 수정 완료하면 필수 경고와 빨간 테두리를 남긴다.

### 이유 · 설계 해석
경고를 닫은 뒤에도 고쳐야 할 필드를 찾게 한다.

### 구현 시 확인할 점
빈 이름과 빈 전화번호를 달리 처리한다. 대화 입력 경고와 분리한다.

**코드 대조 · 확인 화면에서 수정**
수정 완료·취소 후 원래 행으로 돌아가며 의존 값은 다시 선택해야 할 수 있다.

**적용 기준**
92차 v3은 카드 위치만 확정했다. 매물 수정 1~3단계는 119차 기준이다. 106차의 입주 스위치 정렬은 수정 화면에 명시됐다.

- src/components/RegistrationStepper.tsx · 366행
- src/components/RegistrationStepper.tsx · 107행
- src/components/CustomerRegistrationFlow.tsx
- src/components/CustomerFormFields.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/edit-missing-94-B.png](design-mockups/customer-registration/confirmed/edit-missing-94-B.png)

## 095 · 고객 재선택·중복·진행 B
**확정** · 고객 · 기타 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
희망 금액 재선택은 값 칸, 중복 전화는 중앙 경고, 등록 중에는 버튼 안 회전 표시를 쓴다.

### 이유 · 설계 해석
필드 수정, 사용자 결정, 응답 대기를 구별한다.

### 구현 시 확인할 점
중복 경고와 저장 중 안내가 동시에 활성화되지 않는지 확인한다.

**코드 대조 · 검토 경고와 수정**
상태별 문구와 조치 건수가 있고 행 자체로 편집한다.

**적용 기준**
연필을 추가해도 행을 누르는 경로를 보존한다. 선택 항목 공란은 경고 건수에서 제외한다.

- src/components/RegistrationStepper.tsx · 754행
- src/components/RegistrationStepper.tsx · 775행
- src/components/CustomerRegistrationFlow.tsx
- src/components/NetworkShareConfirmModal.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/customer-registration/confirmed/reselect-95-B.png](design-mockups/customer-registration/confirmed/reselect-95-B.png)

## 096 · 매물 시작·거래·유형 B
**확정** · 매물 · 직접 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
네 입력 방법, 거래 3종과 전월세 7종·매매 9종을 구별한다. 고객과 같은 2×2 구성을 사용한다.

### 이유 · 설계 해석
같은 진입 방식을 유지하면서 거래별 선택 범위를 알린다.

### 구현 시 확인할 점
각 입력 방법의 기존 연결과 매매 전용 유형의 조건을 확인한다.

**코드 대조 · 입력 방법**
현행은 세로 버튼 스타일을 쓴다. 초안이 있으면 ‘입력 내용 확인’이 추가된다.

**적용 기준**
상단 2×2로 바꿔도 초안 복귀 경로를 지우지 않는다. 빈 상태의 그림에는 이 버튼이 없다.

- src/components/IntakeSourceBar.tsx · 93행
- src/components/RegistrationStepper.tsx · 464행
- src/components/PropertyRegistrationFlow.tsx
- src/components/PropertyEditor.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/method-96-B.png](design-mockups/property-registration/confirmed/method-96-B.png)

## 097 · 매물 방·화장실·평형 B
**확정** · 매물 · 직접 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
방과 화장실 수는 각 1~6을 3열 2행으로 표시하고 선택 뒤 한 줄에 접는다. 평·㎡ 양방향 환산을 표시한다.

### 이유 · 설계 해석
여러 숫자 중 사용자가 입력한 값과 환산한 값을 구별한다.

### 구현 시 확인할 점
25평과 82.64㎡, 99.17㎡와 30평의 표시 및 재입력을 확인한다.

**코드 대조 · 평형과 무보증**
무보증을 명시했는지 따로 추적한다. 금액이 비어 있는 상태와 다르다.

**적용 기준**
0과 공란, 단위 환산을 구분한다. 화면에 예시가 있다는 이유로 미입력 자료를 채우지 않는다.

- src/components/PropertyEditor.tsx · 217행
- src/lib/registrationReview.ts · 216행
- src/components/PropertyRegistrationFlow.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/reverse-97-B.png](design-mockups/property-registration/confirmed/reverse-97-B.png)

## 098 · 매물 금액 B
**확정** · 매물 · 직접 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
매매가는 만원 입력 후 억·만원으로 표시한다. 월세의 직접 입력한 보증금 0과 미입력을 구분한다. 관리비가 양수일 때만 포함 항목을 연다.

### 이유 · 설계 해석
실제 무보증 조건을 값 누락으로 처리하지 않게 한다.

### 구현 시 확인할 점
매매·전세·월세와 관리비 0·양수, 보증금 공란·0을 각각 시험한다.

**코드 대조 · 평형과 무보증**
무보증을 명시했는지 따로 추적한다. 금액이 비어 있는 상태와 다르다.

**적용 기준**
0과 공란, 단위 환산을 구분한다. 화면에 예시가 있다는 이유로 미입력 자료를 채우지 않는다.

- src/components/PropertyEditor.tsx · 217행
- src/lib/registrationReview.ts · 216행
- src/components/PropertyRegistrationFlow.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/zero-98-B.png](design-mockups/property-registration/confirmed/zero-98-B.png)

## 099 · 매물 지번 주소 B
**확정** · 매물 · 직접 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
구 → 동 → 본번·부번 순으로 고른다. 동 선택은 즉시 반영하고 취소는 구 선택으로 돌아간다.

### 이유 · 설계 해석
지번 주소 입력과 선택한 행정구역의 수정을 쉽게 한다.

### 구현 시 확인할 점
재진입 시 선택값 유지, 좁은 화면의 내부 스크롤을 확인한다. 120차 방문 주소와 구별한다.

**코드 대조 · 주소와 입주 스위치**
코드에는 협의가능·단일·공실 순서가 있고 100차 신규 원본도 이 순서를 쓴다.

**적용 기준**
106차 수정 화면은 협의가능·공실·단일 우측 정렬이다. 신규 화면까지 일괄 변경하는 범위는 미확인이다.

- src/components/PropertyEditor.tsx · 1585행
- src/components/PropertyEditor.tsx · 1701행
- src/components/PropertyUnitAddressField.tsx
- src/components/SeoulAddressField.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/address-99-B.png](design-mockups/property-registration/confirmed/address-99-B.png)

## 100 · 상세 주소와 입주일 B
**부분 확정** · 매물 · 직접 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
건물명 없음·동 없음·지하를 구별한다. 입주일은 기간과 단일 달력을 쓴다. 후속 수정 화면은 106차 정렬이 우선한다.

### 이유 · 설계 해석
주소 예외를 억지로 입력하거나 날짜 범위로 오해하지 않게 한다.

### 구현 시 확인할 점
상세 주소 예외와 달력 범위를 확인한다. 신규·수정의 배치 차이는 적용 범위를 먼저 확인한다.

**코드 대조 · 주소와 입주 스위치**
코드에는 협의가능·단일·공실 순서가 있고 100차 신규 원본도 이 순서를 쓴다.

**적용 기준**
106차 수정 화면은 협의가능·공실·단일 우측 정렬이다. 신규 화면까지 일괄 변경하는 범위는 미확인이다.

- src/components/PropertyEditor.tsx · 1585행
- src/components/PropertyEditor.tsx · 1701행
- src/components/PropertyUnitAddressField.tsx
- src/components/SeoulAddressField.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/move-100-B.png](design-mockups/property-registration/confirmed/move-100-B.png)

## 101 · 매물 조건·주차비·옵션 B
**확정** · 매물 · 직접 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
주차 가능 시 별도 금액과 관리비 포함을 구분한다. 옵션 ‘있음’ 뒤에만 복수 선택을 펼친다.

### 이유 · 설계 해석
연관된 조건만 보여주고 중복 비용 표기를 줄인다.

### 구현 시 확인할 점
주차 불가·관리비 포함·별도 금액을 구별하고 옵션 없음과 미선택을 따로 점검한다.

**코드 대조 · 직접 입력 옵션·연락처**
옵션 응답을 따로 보관하고 직접 연락처는 먼저 선택한 역할부터 입력한다.

**적용 기준**
선택된 옵션이 0개라는 이유만으로 ‘없음’을 자동 확정하지 않는다. 연락처는 역할별 기존 번호 칸에 저장한다.

- src/components/PropertyEditor.tsx · 240행
- src/components/PropertyEditor.tsx · 486행
- src/components/PropertyRegistrationFlow.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/expand-101-B.png](design-mockups/property-registration/confirmed/expand-101-B.png)

## 102 · 매물 직접 연락처 B
**확정** · 매물 · 직접 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
아는 역할부터 번호를 받고 다음에 다른 번호를 연다. 둘째 번호는 생략 가능하다. 협력 부동산은 상호·지역·번호를 구분한다.

### 이유 · 설계 해석
거래에 필요한 연락처를 한쪽만 알아도 등록하도록 한다.

### 구현 시 확인할 점
직접 연락처 최소 한 명, 협력 부동산은 상호와 번호 필수 및 지역 선택을 검증한다.

**코드 대조 · 직접 입력 옵션·연락처**
옵션 응답을 따로 보관하고 직접 연락처는 먼저 선택한 역할부터 입력한다.

**적용 기준**
선택된 옵션이 0개라는 이유만으로 ‘없음’을 자동 확정하지 않는다. 연락처는 역할별 기존 번호 칸에 저장한다.

- src/components/PropertyEditor.tsx · 240행
- src/components/PropertyEditor.tsx · 486행
- src/components/PropertyRegistrationFlow.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/role-102-B.png](design-mockups/property-registration/confirmed/role-102-B.png)

## 103 · 추가내용과 확인 B
**확정** · 매물 · 직접 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
추가내용 뒤 ‘입력 내용 확인’으로 간다. 직접 연락처는 역할별 번호를, 협력 부동산은 상호·지역·번호를 표시한다.

### 이유 · 설계 해석
등록 전에 누가 어떤 번호로 연결되는지 대조하게 한다.

### 구현 시 확인할 점
메모 공란은 회색 미입력이다. 수정 연필과 등록 버튼은 별개로 작동한다.

**코드 대조 · 검토와 제출**
검토 화면 진입과 최종 등록이 별도 경로다.

**적용 기준**
메모 다음은 검토 화면이다. 확인용 버튼을 저장 동작으로 연결하지 않는다.

- src/components/PropertyRegistrationFlow.tsx · 118행
- src/components/RegistrationStepper.tsx · 470행
- src/lib/registrationReview.ts
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/review-103-B.png](design-mockups/property-registration/confirmed/review-103-B.png)

## 104 · 일반 매물 중복·공유·완료 B
**확정** · 매물 · 직접 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
같은 주소·호실이면 취소 또는 ‘그래도 저장’을 묻는다. 이후 공유 선택과 저장 성공 안내를 거쳐 매물 목록으로 이동한다.

### 이유 · 설계 해석
중복 저장 결정과 공개 범위 결정을 분리한다.

### 구현 시 확인할 점
취소는 확인 화면으로, 계속은 공유 선택으로 간다. 방문일정 120차의 중복 분기와 섞지 않는다.

**코드 대조 · 저장 직전 공유**
저장 전 팀 자격을 확인하고 스위치 선택값을 최종 확인할 때 전달한다.

**적용 기준**
켜진 행을 따로 강조한다. 104차 일반 매물의 중복 확인과 120차 방문 매물 중복 분기를 서로 바꾸지 않는다.

- src/components/NetworkShareConfirmModal.tsx · 56행
- src/components/NetworkShareConfirmModal.tsx · 51행
- src/app/properties/new/page.tsx
- src/components/DuplicatePropertyModal.tsx
- src/components/SaveCompleteModal.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/duplicate-104-B.png](design-mockups/property-registration/confirmed/duplicate-104-B.png)

## 105 · 매물 수정 1~3 초안
**비교 이력** · 매물 · 직접 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
세 화면의 후보는 미선택으로 남았다가 119차 B 3종으로 대체됐다. ‘수정’ 표시와 하단 비율은 뒤 시안에 이어졌다.

### 이유 · 설계 해석
검토 중 한 항목만 고치는 상황을 신규 입력과 다르게 표시한다.

### 구현 시 확인할 점
105차를 별도 승인안으로 사용하지 않는다. 119차를 참조한다.

**코드 대조 · 확인 화면에서 수정**
수정 완료·취소 후 원래 행으로 돌아가며 의존 값은 다시 선택해야 할 수 있다.

**적용 기준**
92차 v3은 카드 위치만 확정했다. 매물 수정 1~3단계는 119차 기준이다. 106차의 입주 스위치 정렬은 수정 화면에 명시됐다.

- src/components/RegistrationStepper.tsx · 366행
- src/components/RegistrationStepper.tsx · 107행
- src/components/PropertyRegistrationFlow.tsx
- src/components/PropertyEditor.tsx
**관련 원본 또는 최종 참조**
- direction-round-105.zip / deal-full.png
- [design-mockups/property-registration/confirmed/edit-119-deal-B.png](design-mockups/property-registration/confirmed/edit-119-deal-B.png)

## 106 · 매물 수정 4~6 B
**확정** · 매물 · 직접 입력과 수정 · 근거: 사용자 요청

### 변경 전후와 적용 범위
입주 스위치를 ‘협의가능·단일·공실’에서 ‘협의가능·공실·단일’로 바꾸고 오른쪽에 모은다. 주소와 조건도 기존 폼을 재사용한다.

### 이유 · 사용자 요청
사용자가 순서를 바로잡고 간격을 좁혀 우측 정렬로 정했다. 추가적인 업무상 이유는 밝히지 않았다.

### 구현 시 확인할 점
간격 14px, 350px 미만 11px, 터치 높이 44px를 유지한다. 표시 순서와 실제 상태를 구별한다.

**코드 대조 · 확인 화면에서 수정**
수정 완료·취소 후 원래 행으로 돌아가며 의존 값은 다시 선택해야 할 수 있다.

**적용 기준**
92차 v3은 카드 위치만 확정했다. 매물 수정 1~3단계는 119차 기준이다. 106차의 입주 스위치 정렬은 수정 화면에 명시됐다.

- src/components/RegistrationStepper.tsx · 366행
- src/components/RegistrationStepper.tsx · 107행
- src/components/PropertyRegistrationFlow.tsx
- src/components/PropertyEditor.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/edit-move-106-B-right.png](design-mockups/property-registration/confirmed/edit-move-106-B-right.png)
- DESIGN_WORKFLOW.md

## 107 · 매물 수정 7~8 B
**확정** · 매물 · 직접 입력과 수정 · 근거: 설계 해석

### 변경 전후와 적용 범위
역할별 연락처와 협력 부동산 편집을 구분하고 메모는 왼쪽에 둔다. 번호를 전부 지우고 완료하면 필수 안내를 띄운다.

### 이유 · 설계 해석
사용자가 검토 화면에 돌아가기 전에 누락을 고칠 수 있게 한다.

### 구현 시 확인할 점
한 번호만 있을 때는 통과한다. 두 번호가 모두 없을 때만 직접 연락처 경고를 확인한다.

**코드 대조 · 확인 화면에서 수정**
수정 완료·취소 후 원래 행으로 돌아가며 의존 값은 다시 선택해야 할 수 있다.

**적용 기준**
92차 v3은 카드 위치만 확정했다. 매물 수정 1~3단계는 119차 기준이다. 106차의 입주 스위치 정렬은 수정 화면에 명시됐다.

- src/components/RegistrationStepper.tsx · 366행
- src/components/RegistrationStepper.tsx · 107행
- src/components/PropertyRegistrationFlow.tsx
- src/components/PropertyEditor.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/edit-missing-107-B.png](design-mockups/property-registration/confirmed/edit-missing-107-B.png)

## 108 · 매물 취소·마이크·첫 질문 B
**확정** · 매물 · 음성과 예외 · 근거: 설계 해석

### 변경 전후와 적용 범위
취소 확인의 ‘계속 입력’을 강조한다. 마이크 권한은 별도 창으로 묻고 첫 질문에서는 넓은 주황색 파형을 쓴다.

### 이유 · 설계 해석
정보 삭제 경고와 권한 요청, 실제 듣기 상태를 구분한다.

### 구현 시 확인할 점
취소 철회 시 초안을 보존하고 마이크 허용·거절과 인식 전후를 확인한다.

**코드 대조 · 취소 확인**
호출 위치에 따라 입력 방법이나 목록으로 돌아갈 수 있다.

**적용 기준**
‘계속 입력’은 작성 중인 값을 지키는 동작이다. 취소 후 목적지를 일률적으로 바꾸지 않는다.

- src/components/RegistrationStepper.tsx · 410행
- src/components/RegistrationStepper.tsx · 874행
- src/components/IntakeTalkModal.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/talk-108-B.png](design-mockups/property-registration/confirmed/talk-108-B.png)

## 109 · 매물 음성 유형·방·평형 B
**확정** · 매물 · 음성과 예외 · 근거: 설계 해석

### 변경 전후와 적용 범위
현재 답할 항목만 표시한다. 매매 유형은 3×3, 방·화장실은 두 가지 발화 예시, 평형은 한 줄이다.

### 이유 · 설계 해석
인식 결과와 다음에 말할 내용을 혼동하지 않게 한다.

### 구현 시 확인할 점
회색 예시가 파란 답으로 바뀔 때 이전에 확정한 값이 유지된다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/talk-rooms-109-B.png](design-mockups/property-registration/confirmed/talk-rooms-109-B.png)

## 110 · 매물 음성 금액·주소 B
**확정** · 매물 · 음성과 예외 · 근거: 설계 해석

### 변경 전후와 적용 범위
거래별 금액을 구분하고 주소지와 나머지 주소를 나눠 묻는다. 동·호를 인식하면 ‘건너뛰기’가 ‘다음’으로 바뀐다.

### 이유 · 설계 해석
선택 항목에 값이 들어왔다는 사실을 동작명에도 반영한다.

### 구현 시 확인할 점
동·호 공란과 인식 후 상태를 비교하고 본번·부번과 호수를 구분한다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/talk-unit-sample-110-B.png](design-mockups/property-registration/confirmed/talk-unit-sample-110-B.png)

## 111 · 매물 음성 입주일·대출·보험 B
**확정** · 매물 · 음성과 예외 · 근거: 설계 해석

### 변경 전후와 적용 범위
단일과 기간, 가능과 불가를 세로선 양쪽의 발화 예시로 보여준다. 보험은 대상 거래만 표시한다.

### 이유 · 설계 해석
말하는 예시와 실제 선택 버튼을 구별한다.

### 구현 시 확인할 점
전세 아파트와 보증금 있는 월세 등 해당 조건을 검증한다. 고객의 필요·무관과 다르다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/talk-dates-111-B.png](design-mockups/property-registration/confirmed/talk-dates-111-B.png)

## 112 · 매물 음성 주차·옵션·역할 B
**확정** · 매물 · 음성과 예외 · 근거: 기록 근거

### 변경 전후와 적용 범위
주차·옵션은 읽는 예시로, 연락처 역할은 눌러 고르는 버튼으로 둔다. 매매는 매도인, 전월세는 임대인이다.

### 이유 · 기록 근거
읽고 답하는 예시와 터치 가능한 선택지를 구분한다.

### 구현 시 확인할 점
매매에서 임대인으로 잘못 표기하지 않는다. 역할을 누르면 해당 전화번호로 이어진다.

**코드 대조 · 대화 질문**
질문별 카드와 항목 누락 상태가 있다. 발화 순서와 화면의 예시는 구분된다.

**적용 기준**
답변 전체 이력은 고객 70차의 별도 검토 사항이다. 매물 109차처럼 현재 질문만 보이는 그림을 데이터 삭제로 구현하지 않는다.

- src/components/IntakeTalkModal.tsx · 2616행
- src/lib/intakeSteps.ts · 343행
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/talk-role-112-B.png](design-mockups/property-registration/confirmed/talk-role-112-B.png)
- DESIGN_WORKFLOW.md

## 113 · 첫 연락처 전환 B
**부분 확정** · 매물 · 음성과 예외 · 근거: 사용자 요청

### 변경 전후와 적용 범위
‘다른 역할 선택’을 ‘임대인으로 변경’, ‘매도인으로 변경’ 또는 ‘임차인으로 변경’으로 바꾼다. 선택창을 다시 거치지 않는다.

### 이유 · 사용자 요청
번호를 순서대로 받는 과정에서 ‘다른 역할’은 누구를 가리키는지 모호했다.

### 구현 시 확인할 점
첫 번호 인식 중에도 전환할 수 있다. 전환 자체를 번호 생략으로 처리하지 않는다. 첫 번호가 입력되면 버튼을 숨기고 다음 역할로 진행한다. 둘째 번호는 115차를 따른다.

**코드 대조 · 전화번호 역할 전환**
기존 ‘다른 역할 선택’은 선택 상태를 비우고 다시 선택하도록 한다.

**적용 기준**
대상 이름으로 문구를 바꾸고 그 역할의 질문으로 바로 이동한다. 번호 저장 뒤에는 전환 버튼을 숨긴다.

- src/components/IntakeTalkModal.tsx · 528행
- src/components/IntakeTalkModal.tsx · 465행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/talk-first-113-B.png](design-mockups/property-registration/confirmed/talk-first-113-B.png)
- DESIGN_WORKFLOW.md

## 114 · 연락처 경고·추가내용 없음 B
**부분 확정** · 매물 · 음성과 예외 · 근거: 사용자 요청

### 변경 전후와 적용 범위
두 번호를 모두 건너뛴 경우에만 ‘연락처를 알려주세요’ 바로 아래에 ‘임차인과 임대인 중 최소 한 명의 전화번호는 입력해야 합니다.’를 표시한다. 매매는 임대인 대신 매도인을 쓴다. 경고 아래와 전화번호 영역 아래에 분리선을 둔다. 메모의 ‘추가내용 없이 확인’을 ‘추가내용 없음’으로 바꾼다.

### 이유 · 사용자 요청
선택된 칸처럼 보이는 버튼과 모호한 문구를 고쳐 누르면 다음 단계로 간다는 점을 분명히 했다.

### 구현 시 확인할 점
경고 상자 높이 42px, 기본 글자 15px, 320×568에서는 14px다. 마이크 대기·인식 상태를 확인한다. ‘추가할 내용이 없으면 아래 버튼을 눌러 주세요.’ 아래 남색 직사각형 버튼을 누르면 검토 화면이 열린다. ②는 115차로 이관했다.

**코드 대조 · 메모 생략과 경고**
기존 메모 생략 버튼은 확인 화면으로 보낸다. 연락처 최소 개수 검사도 이미 있다.

**적용 기준**
메모 생략 동작은 유지한다. 공통 컴포넌트이므로 매물용 버튼명과 경고 배치를 고객 89차에 퍼뜨리지 않는다.

- src/components/IntakeTalkModal.tsx · 2237행
- src/components/IntakeTalkModal.tsx · 528행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/talk-empty-114-B.png](design-mockups/property-registration/confirmed/talk-empty-114-B.png)
- [design-mockups/property-registration/confirmed/talk-contact-missing-114-B-mic.png](design-mockups/property-registration/confirmed/talk-contact-missing-114-B-mic.png)
- DESIGN_WORKFLOW.md
- [design-mockups/property-registration/confirmed/talk-contact-114-B.png](design-mockups/property-registration/confirmed/talk-contact-114-B.png)

## 115 · 둘째 번호·메모·확인·실패 B
**확정** · 매물 · 음성과 예외 · 근거: 설계 해석

### 변경 전후와 적용 범위
첫 번호를 체크로 남기고 다음 역할을 묻는다. 메모 입력 완료 후 ‘정지’ 자리에 ‘입력 내용 확인’을 둔다. 실패 시 직접 입력 또는 말하기를 제공한다.

### 이유 · 설계 해석
이미 받은 답을 반복 입력하지 않고 음성 인식이 중단돼도 작업을 이어가게 한다.

### 구현 시 확인할 점
역할 순서를 바꿔 시험한다. 둘째 번호 생략 가능, 직접 입력 전환 시 저장한 답 유지, 확인 버튼은 최종 저장을 실행하지 않는다.

**코드 대조 · 마이크 오류·완료**
마이크 오류 시 인식한 초안을 보존하는 직접 입력 경로와 검토 준비 상태가 있다.

**적용 기준**
둘째 번호 생략, 메모 정지와 확인 전환, 인식 실패 후 초안을 각각 시험한다. 마이크 표시는 상태에 맞춰 유지한다.

- src/components/IntakeTalkModal.tsx · 2271행
- src/components/IntakeTalkModal.tsx · 1887행
- src/lib/intakeSteps.ts
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/talk-review-115-B.png](design-mockups/property-registration/confirmed/talk-review-115-B.png)
- [design-mockups/property-registration/confirmed/talk-failure-115-B.png](design-mockups/property-registration/confirmed/talk-failure-115-B.png)
- DESIGN_WORKFLOW.md

## 116 · 매물 양식·메시지·분석 C/B/A
**확정** · 매물 · 음성과 예외 · 근거: 설계 해석

### 변경 전후와 적용 범위
18개 항목과 순서, 복사·닫기를 유지한다. 600자 제한과 빈 입력 비활성, 중앙 분석 상태를 적용한다.

### 이유 · 설계 해석
고객 입력과 같은 조작 방식을 쓰면서 매물 양식의 고유 필드를 보존한다.

### 구현 시 확인할 점
고객 15개 항목으로 대체하지 않는다. 공백과 한도, 처리 중 중복 실행을 확인한다.

**코드 대조 · 메시지·사진·양식**
빈 메시지는 반영이 차단되고 기존 초안을 초기화할 때 확인하는 별도 창이 있다.

**적용 기준**
고객 15항목과 매물 18항목을 구별한다. 확인 취소 시 초안과 이미 입력한 값을 유지한다.

- src/components/IntakeMessageModal.tsx · 69행
- src/components/IntakeResetModal.tsx · 6행
- src/components/BlankFormModal.tsx
- src/components/IntakeAiBusyOverlay.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/msg-116-B.png](design-mockups/property-registration/confirmed/msg-116-B.png)

## 117 · 매물 사진 접근·초기화·실패 B
**확정** · 매물 · 음성과 예외 · 근거: 설계 해석

### 변경 전후와 적용 범위
권한 안내, 기존 입력 삭제 전 확인, 사진 읽기·문자 인식 실패 안내를 분리한다. 취소가 강조된다.

### 이유 · 설계 해석
사진 처리 실패와 사용자가 의도한 초기화를 구분한다.

### 구현 시 확인할 점
기존 값이 있는 경우만 삭제를 묻고 취소 시 초안을 보존한다.

**코드 대조 · 메시지·사진·양식**
빈 메시지는 반영이 차단되고 기존 초안을 초기화할 때 확인하는 별도 창이 있다.

**적용 기준**
고객 15항목과 매물 18항목을 구별한다. 확인 취소 시 초안과 이미 입력한 값을 유지한다.

- src/components/IntakeMessageModal.tsx · 69행
- src/components/IntakeResetModal.tsx · 6행
- src/components/IntakePhotoPicker.tsx
- src/components/IntakeSourceBar.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/error-117-B.png](design-mockups/property-registration/confirmed/error-117-B.png)

## 118 · 매물 검토 상태 B
**확정** · 매물 · 음성과 예외 · 근거: 설계 해석

### 변경 전후와 적용 범위
‘입력 필요’는 필수 누락, ‘확인 필요’는 인식값 검토, ‘다시 선택 필요’는 조건 변경이다. 뒤 두 경우 참고할 기존 값은 남긴다.

### 이유 · 설계 해석
같은 경고처럼 보여도 사용자가 할 일이 다르다.

### 구현 시 확인할 점
누락·확인·재선택과 혼합 상태를 확인한다. 선택 공란은 제외하고 모두 처리하면 건수도 숨긴다.

**코드 대조 · 검토 경고와 수정**
상태별 문구와 조치 건수가 있고 행 자체로 편집한다.

**적용 기준**
연필을 추가해도 행을 누르는 경로를 보존한다. 선택 항목 공란은 경고 건수에서 제외한다.

- src/components/RegistrationStepper.tsx · 754행
- src/components/RegistrationStepper.tsx · 775행
- src/lib/registrationReview.ts
- src/components/PropertyRegistrationFlow.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/mixed-118-B.png](design-mockups/property-registration/confirmed/mixed-118-B.png)

## 119 · 매물 수정 1~3 B
**확정** · 매물 · 음성과 예외 · 근거: 설계 해석

### 변경 전후와 적용 범위
105차의 거래종류·매물 유형·거래 금액 수정을 확정한다. 상단 수정 단계와 하단 취소·수정 완료 1:2를 유지한다.

### 이유 · 설계 해석
수정할 대상과 완료 동작을 106·107차와 같은 방식으로 인지하게 한다.

### 구현 시 확인할 점
선택한 거래종류를 다시 눌러 펼친다. 방 수만 바꾸면 화장실 수와 평형을, 보증금만 바꾸면 관리비와 포함 항목을 유지한다. 취소·완료 후 원래 검토 행으로 돌아가는지 확인한다.

**코드 대조 · 확인 화면에서 수정**
수정 완료·취소 후 원래 행으로 돌아가며 의존 값은 다시 선택해야 할 수 있다.

**적용 기준**
92차 v3은 카드 위치만 확정했다. 매물 수정 1~3단계는 119차 기준이다. 106차의 입주 스위치 정렬은 수정 화면에 명시됐다.

- src/components/RegistrationStepper.tsx · 366행
- src/components/RegistrationStepper.tsx · 107행
- src/components/PropertyRegistrationFlow.tsx
- src/components/PropertyEditor.tsx
**관련 원본 또는 최종 참조**
- [design-mockups/property-registration/confirmed/edit-119-expand-B.png](design-mockups/property-registration/confirmed/edit-119-expand-B.png)
- DESIGN_WORKFLOW.md

