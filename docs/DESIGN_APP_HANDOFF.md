# 고객·매물 등록 디자인 · 앱에서 이어가기

2026-12-25 기준. [디자인 진행표](DESIGN_WORKFLOW.md) 5번 고객 신규 등록의 직접 입력 경로에서 **1/8~8/8과 입력 내용 확인 E2-1을 확정했다.** 확인 화면에는 항목별 아이콘과 F2 화이트를 확정했다. 미입력 표시는 B안, 공유 범위 선택은 C안 기본 화면과 B안 선택 칸의 조합으로 확정했다. 등록 완료 안내는 중앙 K안, 등록 취소와 대화 입력의 마이크 사용 확인창은 각각 B안으로 확정했다. [저장·취소 등 공통 확인 모달](UI_GUIDELINES.md#저장취소-등-공통-확인-모달) 시안은 B·K를 참고하되 각 창마다 현행과 A·B·C를 보여 준 뒤 별도 선택을 받는다. 서비스 적용은 보류한다.

**대화로 입력 진행 상황**　매매 아파트 기준 7/8 고객명 또는 명칭 C안·전화번호 A안과 8/8 추가내용 B안까지 확정했다. round-88의 입력 후 확인 버튼·전세보증보험·주차는 보류했다. round-89 대화 입력의 마이크 연결 실패·전화번호 미입력·추가내용 없이 확인은 보류 중이다. 기존 확정안은 그대로 유지한다. 직접 입력의 7/8 B안은 별도 결정이다. 전세보증보험과 주차처럼 매매 아파트에서 생략된 항목은 해당 거래 유형의 시안을 확인하고 별도로 결정한다.

**고객 등록 · round-90 확정**　① 고객등록 양식 미리보기 C안 → ② 메시지로 입력 B안 → ③ 메시지 반영 후 AI 분석 중 A안. 세 화면은 확정 목록에 포함하며 다음 시안으로 다시 제안하지 않는다.

**고객 등록 · round-91 사진으로 입력 B·B·B 확정**　접근 허용 → 기존 입력이 있을 때만 삭제 전 확인 → 사진 속 글자 인식 실패 시 안내. 거래 유형 공통이며 세 화면 모두 재제안하지 않는다.

**고객 등록 · round-92 v3 수정 카드 위치 A·A·A 확정**　전세 아파트 예시. 고객 등록 → 입력 내용 확인 → 연필로 연 1/8 거래종류, 2/8 매물 유형, 3/8 희망 금액 카드를 모두 상단 AI 비서 아래에 배치한다. 펼치거나 값을 바꿔도 카드 윗선을 유지한다. v3의 A는 위치 결정이며 이전 비교의 단계 표시와 버튼 비율은 예시로 남긴다.

**고객 등록 · round-93 수정 화면 B·B·B 확정**　전세 아파트 예시. 고객 등록 → 입력 내용 확인 → 연필로 여는 4/8 희망 지역, 5/8 입주 희망일, 6/8 희망 조건은 B안이다. 상단 AI 비서 아래에 카드를 두고 우측 상단에 ‘수정 4/8’처럼 단계를 표시한다. 하단 탭 위에 왼쪽 ‘취소’와 오른쪽 ‘수정 완료’를 1대 2 비율로 고정한다. 기존 지역 C형과 동 선택창 B형, 날짜 카드 A형과 달력 B형, 조건 C형을 유지한다. 다른 단계의 확정 범위는 그대로 둔다.

**고객 등록 · round-94 수정 및 필수 입력 안내 B·B·B 확정**　전세 아파트 예시. 입력 내용 확인에서 연필로 여는 연락처·추가내용 수정은 기존 직접 입력 B형 카드를 유지한다. 상단 AI 비서 아래에 배치하고 우측 상단에 ‘수정 7/8’ 또는 ‘수정 8/8’을 표시한다. 하단 탭 위의 취소와 수정 완료는 1대 2로 고정한다. 고객명과 전화번호는 가운데, 메모 본문은 왼쪽에 정렬한다. 번호를 비우고 수정 완료를 누르면 흐린 남색 배경 중앙에 노란 느낌표, ‘고객 전화번호 칸 입력은 필수입니다.’와 흰 확인 버튼을 표시한다. 확인 후 빈 전화번호 칸에 빨간 테두리를 유지한다. 대화 입력 중 미입력 안내는 별도로 검토한다.

**고객 등록 · round-95 입력 확인 및 등록 진행 B·B·B 확정**　희망 금액 다시 선택은 값 칸 연분홍 강조, 중복 전화번호 안내는 중앙 노란 느낌표, 공유 범위 선택 후 등록 중에는 버튼 안의 원형 진행 표시를 사용한다.

## 매물 등록 · round-96 B·B·B 확정

매물리스트 → 매물 등록(`/properties/new`) → 직접 입력. 첫 화면, 1/8 거래종류, 2/8 매물 유형 모두 B안이다. 고객 등록의 C형 첫 화면, F1 거래종류, B형 매물 유형을 기준으로 한다. AI 비서를 우측 상단에 띄우고 카드는 비서 아래에 둔다. 직접 입력의 이전·다음·취소는 하단 탭 위에 고정한다. 방 수·화장실 수·평형은 round-97에서 정했다.

- [입력 방법 선택 B안](design-mockups/property-registration/confirmed/method-96-B.png) — 직접 입력·대화로 입력·메시지로 입력·사진으로 입력을 2×2로 배치하고 직접 입력 카드를 진한 파랑으로 강조한다.
- [1/8 거래종류 B안](design-mockups/property-registration/confirmed/deal-96-B.png) — ‘어떤 거래인가요?’ 아래에 매매·전세·월세 순으로 아이콘과 거래명을 카드 가운데에 정렬한다. 선택 후 한 줄로 접고 다시 누르면 펼친다.
- [2/8 매물 유형 B안](design-mockups/property-registration/confirmed/type-96-B.png) · [매매 9개](design-mockups/property-registration/confirmed/sale-96-B.png) — ‘어떤 매물인가요?’ 아래에 전세·월세 7개는 4+3으로, 토지와 건물을 포함한 매매 9개는 3×3으로 표시한다.

## 매물 등록 · round-97 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트의 2/8 단계다. 방 수·화장실 수·평형 모두 B안으로 정했다. 입력 중인 항목에는 빨간 세로 표시를 붙인다. 선택한 값은 진한 파랑(#284C91)과 흰 체크로 표시하고 다시 누르면 수정할 수 있다.

- [방 수](design-mockups/property-registration/confirmed/rooms-97-B.png) · [방 수 다시 선택](design-mockups/property-registration/confirmed/rooms-open-97-B.png) — 1~6개를 3열 2행으로 놓고 각 숫자 위에 방 구획 그림을 표시한다.
- [화장실 수](design-mockups/property-registration/confirmed/baths-97-B.png) · [화장실 수 다시 선택](design-mockups/property-registration/confirmed/baths-open-97-B.png) — 샤워기 아이콘 아래 1~6개를 3열 2행으로 표시한다. 선택한 방 수와 화장실 수는 나란히 접는다.
- [평형](design-mockups/property-registration/confirmed/area-97-B.png) · [빈칸](design-mockups/property-registration/confirmed/empty-97-B.png) · [완료](design-mockups/property-registration/confirmed/done-97-B.png) · [㎡ 입력](design-mockups/property-registration/confirmed/reverse-97-B.png) — 고객 등록 S5를 따른다. 흰색 입력칸의 포커스는 남색 단일선 2px, 자동 환산 칸은 회색 화살표로 표시한다. 25평 → 82.64㎡, 99.17㎡ → 30평 양방향 환산 후 두 칸을 파란색으로 표시한다.

## 매물 등록 · round-98 B·B·B 확정

매물 등록 → 직접 입력 → 아파트 → 3/8 거래 금액. 매매·전세·월세 모두 B안이다. 고객 등록 D4의 전폭 입력칸과 항목별 구분선을 유지한다. 금액은 단일 값이며 범위 선택이 없다. 현재 입력 라벨에 빨간 세로 표시, 흰 입력칸에 남색 단일 테두리, 완료 시 진한 파랑과 흰 체크를 쓴다.

- [매매가](design-mockups/property-registration/confirmed/sale-98-B.png) · [매매 완료](design-mockups/property-registration/confirmed/sale-done-98-B.png) — 만원 단위로 매매가를 입력하면 라벨 오른쪽에 억·만원으로 환산한 금액을 표시한다.
- [전세](design-mockups/property-registration/confirmed/jeonse-98-B.png) · [전세 완료](design-mockups/property-registration/confirmed/jeonse-done-98-B.png) — 보증금 → 관리비 순서로 입력한다. 관리비가 양수일 때만 포함 항목을 4+3으로 보여 준다.
- [월세](design-mockups/property-registration/confirmed/monthly-98-B.png) · [월세 완료](design-mockups/property-registration/confirmed/monthly-done-98-B.png) · [무보증·관리비 0원](design-mockups/property-registration/confirmed/zero-98-B.png) — 보증금 → 월세 → 관리비 순서다. 보증금에 직접 입력한 0과 미입력을 구별한다. 관리비가 0이면 포함 항목을 숨긴다.

## 매물 등록 · round-99 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트 → 4/8 매물 주소. 주소 입력·구 선택·동 선택을 모두 B안으로 정했다. 고객 등록 round-16에서 확정한 C형 한 줄 카드와 B형 선택창을 기준으로 한다. 구와 동을 각각 한 곳만 선택한다.

- [매물 주소](design-mockups/property-registration/confirmed/address-99-B.png) · [주소 선택 후](design-mockups/property-registration/confirmed/selected-99-B.png) — 왼쪽에 매물 주소와 도로명 주소 사용불가 안내, 오른쪽에 지도 아이콘과 선택 버튼을 둔다. 선택 후 진한 파랑과 흰 체크를 표시한다. 본번과 부번은 나란히 배치하고 아래에 원터치네비 안내를 둔다.
- [구 선택](design-mockups/property-registration/confirmed/gu-99-B.png) · [구 다시 선택](design-mockups/property-registration/confirmed/gu-reopen-99-B.png) — 가운데에 서울 25개 구를 둥근 버튼 4열로 표시한다. 작은 화면은 3열과 내부 스크롤을 사용한다. 하단에 닫기를 둔다.
- [동 선택](design-mockups/property-registration/confirmed/dong-99-B.png) · [동 다시 선택](design-mockups/property-registration/confirmed/dong-reopen-99-B.png) — 강동구 예시는 3열이다. 동을 누르면 즉시 반영하고 취소하면 구 선택으로 돌아간다. 다시 열면 기존 선택에 진한 파랑과 흰 체크를 표시한다.

## 매물 등록 · round-100 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트. 4/8 상세 주소, 5/8 입주 가능일 카드와 기간 달력을 모두 B안으로 확정했다. 앞서 선택한 round-99 주소 카드·구 선택·동 선택을 유지한다. 입주 가능일은 고객 등록 round-17 A형 카드와 B형 달력이 기준이다.

- [4/8 상세 주소](design-mockups/property-registration/confirmed/unit-100-B.png) · [건물명 없음 기본 상태](design-mockups/property-registration/confirmed/empty-100-B.png) · [동 없음·지하](design-mockups/property-registration/confirmed/none-100-B.png) — 지번의 본번 입력 뒤 건물명 → 동·호 순으로 표시한다. 건물명 없음이 기본이며 없음·동 없음·지하는 스위치로 표시한다. 동과 호는 나란히 두고 입력 중인 칸에는 남색 단일 테두리, 완료한 칸에는 진한 파랑과 흰 체크를 쓴다.
- [5/8 입주 가능일](design-mockups/property-registration/confirmed/move-100-B.png) · [단일 날짜](design-mockups/property-registration/confirmed/single-100-B.png) — 협의가능·단일·공실을 한 줄의 스위치로 두고 아래에 달력 아이콘과 기간 또는 단일 날짜 선택 버튼을 둔다.
- [기간 달력](design-mockups/property-registration/confirmed/calendar-100-B.png) — 시작일과 종료일을 각 칸 중앙에 표시한다. 양 끝 날짜는 남색 원, 그 사이는 연한 파란색으로 연결한다. 하단에 이전과 선택 완료를 둔다.

## 매물 등록 · round-101 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트 → 6/8 조건. 대출·전세보증보험·주차, 주차비, 옵션을 모두 B안으로 확정했다. 고객 등록 round-19 C형의 아이콘과 둥근 버튼, 진한 파랑과 흰 체크를 유지하고 매물의 선택지와 표시 순서를 따른다. 아파트는 엘리베이터 질문을 생략한다.

- [대출·전세보증보험·주차](design-mockups/property-registration/confirmed/basic-101-B.png) · [대출 선택 전](design-mockups/property-registration/confirmed/first-101-B.png) · [전세보증보험 선택 전](design-mockups/property-registration/confirmed/insurance-101-B.png) — 순서대로 열리는 각 질문 아래에 가능·불가를 나란히 배치한다. 현재 항목은 빨간 세로선과 남색 테두리로 구분한다.
- [주차비 입력](design-mockups/property-registration/confirmed/fee-101-B.png) · [관리비 포함](design-mockups/property-registration/confirmed/included-101-B.png) — 주차 가능 시 주차비 항목 오른쪽에 관리비 포함 스위치를 둔다. 별도 금액 입력칸은 만원 단위이며 포함을 켜면 관리비 포함으로 표시한다.
- [옵션 복수 선택](design-mockups/property-registration/confirmed/options-101-B.png) · [옵션 펼침](design-mockups/property-registration/confirmed/expand-101-B.png) — 있음·없음에서 있음을 고르면 에어컨·냉장고·세탁기·인덕션·가스레인지가 순서대로 열린다. 고객 등록과 동일한 둥근 텍스트 버튼을 사용한다. 선택한 옵션은 진한 파랑과 흰 체크로 구분한다.

## 매물 등록 · round-102 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트 → 7/8 연락처. 직접 연락처 선택, 두 번째 전화번호, 협력 부동산 매물을 모두 B안으로 확정했다. 안내 문구는 “임차인 또는 임대인을 선택해 주세요.”로 짧게 바꿨다. 고객 등록 round-20 B형의 아이콘과 가운데 정렬된 둥근 입력칸을 유지한다.

- [연락처 선택](design-mockups/property-registration/confirmed/role-102-B.png) · [첫 번호 입력 중](design-mockups/property-registration/confirmed/first-102-B.png) — 협력 부동산 매물 스위치 아래에 임차인·임대인 버튼을 나란히 둔다. 한쪽의 번호를 입력하면 다른 역할 선택을 잠근다.
- [추가 연락처](design-mockups/property-registration/confirmed/phones-102-B.png) · [두 번호 입력 완료](design-mockups/property-registration/confirmed/done-102-B.png) — 첫 전화번호를 입력하고 다음을 누르면 다른 쪽 전화번호가 열린다. 두 번째 번호는 건너뛸 수 있다. 입력 완료 칸은 진한 파랑과 흰 체크로 표시한다.
- [협력 부동산 선택](design-mockups/property-registration/confirmed/agencyEmpty-102-B.png) · [협력 부동산 연락처](design-mockups/property-registration/confirmed/agency-102-B.png) · [입력 완료](design-mockups/property-registration/confirmed/agencyDone-102-B.png) — 스위치를 켜면 상호명 → 소속 지역(동) → 연락처를 한 칸씩 세로로 표시한다. 상호명과 연락처만 필수다.

## 매물 등록 · round-103 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트. 8/8 추가내용과 입력 내용 확인(직접 연락처·협력 부동산)을 모두 B안으로 확정했다. 고객 등록의 round-21 B형과 E2-1·F2 화이트, 미입력 B형을 기준으로 한다. 매물등록하기 이후의 모달은 별도로 검토한다.

- [8/8 추가내용](design-mockups/property-registration/confirmed/memo-103-B.png) · [추가내용 입력 전](design-mockups/property-registration/confirmed/empty-103-B.png) · [작성 중](design-mockups/property-registration/confirmed/typing-103-B.png) — 편집 아이콘과 왼쪽 정렬된 둥근 메모칸을 쓴다. 입력을 마치면 남색 배경에 흰 글자와 체크를 표시한다. 하단은 이전 → 입력 내용 확인 → 취소 순서다.
- [입력 내용 확인 · 직접 연락처](design-mockups/property-registration/confirmed/review-103-B.png) — 상단 AI 비서 아래 흰색 왼쪽 열과 파란 아이콘, 오른쪽 연필을 유지한다. 입력한 순서대로 매물 정보, 조건, 연락처·추가내용을 구분한다. 가능과 선택 옵션은 남색 체크 버튼으로 표시한다. 임차인·임대인 라벨 옆에 각각 전화번호를 표시한다. 하단 탭 위에 매물등록하기와 취소를 고정한다.
- [입력 내용 확인 · 협력 부동산](design-mockups/property-registration/confirmed/partner-103-B.png) — 협력 부동산 행의 첫 줄에 상호명과 옅은 파란 지역 라벨, 그 아래에 전화번호를 표시한다. 선택 사항인 추가내용을 비우면 회색 미입력 배지를 표시한다.

## 매물 등록 · round-104 B·B·B 확정

매물 등록 → 직접 입력 → 전세 아파트 → 입력 내용 확인 → 매물등록하기. 중복 매물 안내, 공유 범위 선택, 등록 완료를 B·B·B로 확정했다. 매물 등록의 세 화면에 한정하며 다른 업무의 모달은 별도 시안으로 검토한다.

- [중복 매물 안내](design-mockups/property-registration/confirmed/duplicate-104-B.png) — 같은 주소와 호실의 매물이 있을 때만 표시한다. 반투명 남색 배경 중앙에 연노랑 느낌표, “같은 주소와 호실의 매물이 있습니다.”와 굵은 “그래도 저장할까요?”를 둔다. 왼쪽 취소는 테두리, 오른쪽 그래도 저장은 흰 바탕이다. 취소하면 확인 화면으로 돌아가고 그래도 저장은 공유 범위 선택으로 이어진다.
- [공유 선택 전](design-mockups/property-registration/confirmed/off-104-B.png) · [팀만 선택](design-mockups/property-registration/confirmed/share-104-B.png) · [협업업체만 선택](design-mockups/property-registration/confirmed/network-104-B.png) · [두 곳 선택](design-mockups/property-registration/confirmed/both-104-B.png) · [등록 중](design-mockups/property-registration/confirmed/saving-104-B.png) — 고객 등록 C형의 남색 제목줄, 아이콘과 구분선을 유지한다. 처음에는 두 스위치 모두 꺼져 있고 팀이 없으면 팀 항목을 숨긴다. 켠 행에만 B형의 옅은 파란 배경과 2px 남색 테두리를 적용한다. 등록 중에는 스위치와 버튼을 잠그고 등록 버튼 안에 원형 진행 표시를 둔다.
- [등록 완료](design-mockups/property-registration/confirmed/complete-104-B.png) — 고객 등록 K형과 같은 중앙 민트색 원형 체크와 흰색 “등록이 완료되었습니다” 문구를 사용한다. 1.6초 후 닫히고 저장한 공유 상태에 맞는 매물 목록으로 이동한다.

## 진행 원칙

- 고객 등록 ‘입력 내용 확인’에서 연필로 여는 수정 화면은 해당 단계의 직접 입력 확정 원본과 먼저 대조한다. 같은 항목의 카드, 순서, 아이콘, 선택색·체크, 입력 상태와 스위치 모양을 유지한다. 수정 상태 표시와 ‘취소·수정 완료’ 버튼을 비교하되 각 수정안은 사용자가 선택한 뒤에 확정한다.

- [같은 항목의 확정 시안 재사용](UI_GUIDELINES.md#같은-항목의-확정-시안-재사용)을 모든 경로에 적용한다. 고객 등록 수정 카드의 위치를 검토할 때도 앞서 확정한 직접 입력 카드와 대조하고, 위치 선택을 단계 배지나 하단 버튼의 확정으로 간주하지 않는다.

- [AI 비서가 떠 있는 화면의 공통 규칙](UI_GUIDELINES.md#ai-비서가-떠-있는-화면)을 적용한다. 개선 시안은 AI 비서를 상단에 띄운다. 고객 등록 확인 화면의 ‘고객등록하기’와 ‘취소’는 하단 탭 바로 위에 두며 두 버튼 아래에 비서 전용 줄을 두지 않는다.

- 먼저 AGENTS.md, PROJECT_STATUS.md, [공통 UI 지침](UI_GUIDELINES.md), [디자인 프롬프트](DESIGN_PROMPT.md), [진행표](DESIGN_WORKFLOW.md)를 확인한다. [시안 저장 확인과 다음 화면 검토](UI_GUIDELINES.md#시안-저장-확인과-다음-화면-검토)에 따라 마지막 확정 문서와 PNG 및 원격 반영 범위를 확인한 뒤 다음 미확정 화면 약 3개를 묶어 보여 준다.
- 실제 서비스 적용은 모든 디자인이 확정된 뒤 별도 요청으로 진행한다. 지금은 문서와 로컬 시안만 작업한다. 서비스 소스, DB, 마이그레이션, 환경 파일, 기능 설정을 건드리지 않는다. 기존 다른 변경도 보존한다.
- 실제 문구·기능·노출 조건·순서와 진행 동작을 유지한다. 경로와 상태를 밝히고 로컬 shadcn/ui로 렌더링한 현행·A·B·C 전체 화면 PNG를 대화에 먼저 보여 준다. 제목부터 하단 탭까지 담고 모달은 배경과 함께 표시한다. 확대본은 보조로만 쓰며 전체 원본과 비교 결과 및 추천안을 제공한다. 링크 대상을 먼저 열어 확인한다. 선택한 화면만 확정한다. 나머지는 검토 대기로 남긴다.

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
| [대화로 입력 · 고객명 또는 명칭 C안](design-mockups/customer-registration/confirmed/talk-name-C.png) | 사람 아이콘 옆에는 이름, 태그 아이콘 옆에는 고객을 구분하는 명칭을 예시로 표시한다. |
| [고객등록 양식 미리보기 C안](design-mockups/customer-registration/confirmed/blank-C.png) | 항목별 흰색 카드와 회색 예시. [양식 끝](design-mockups/customer-registration/confirmed/blank-C-end.png)까지 스크롤해도 닫기·복사하기는 하단에 유지한다. |
| [메시지로 입력 B안](design-mockups/customer-registration/confirmed/msg-B.png) | 중앙 입력창에 메시지 아이콘과 글자 수를 표시한다. [빈 입력창](design-mockups/customer-registration/confirmed/msg-B-empty.png)에서 반영하기는 비활성화된다. |
| [메시지 반영 후 AI 분석 중 A안](design-mockups/customer-registration/confirmed/busy-A.png) | 흐린 남색 배경 위에 기존 지구본 애니메이션과 안내 문구를 중앙 정렬한다. |
| [사진으로 입력 · 사진 및 카메라 접근 허용 B안](design-mockups/customer-registration/confirmed/photo-permission-B.png) | 중앙의 민트색 카메라 아이콘과 30일 안내, 왼쪽 ‘허용 안 함’과 오른쪽 ‘허용’. |
| [사진으로 입력 · 기존 입력 내용 삭제 전 확인 B안](design-mockups/customer-registration/confirmed/photo-reset-B.png) | 제목 위 노란 느낌표와 ‘다시 입력할까요?’ 안내. ‘취소’를 흰색으로 강조하고 ‘다시 입력’은 테두리 버튼으로 둔다. |
| [사진으로 입력 · 사진 속 글자 인식 실패 B안](design-mockups/customer-registration/confirmed/photo-error-B.png) | 입력 방식 카드 아래 연분홍 배너에 경고 아이콘, 굵은 오류 문구와 ‘메시지로 입력해 주세요.’ 안내를 두 줄로 배치한다. 메시지 카드를 별도로 강조하지 않는다. |
| [1/8 거래종류 수정 A안](design-mockups/customer-registration/confirmed/edit-deal-92v3-A.png) · [거래종류 펼침](design-mockups/customer-registration/confirmed/edit-deal-92v3-A-open.png) | round-92 v3 상단 배치 확정. |
| [2/8 매물 유형 수정 A안](design-mockups/customer-registration/confirmed/edit-type-92v3-A.png) · [방 4개 선택](design-mockups/customer-registration/confirmed/edit-type-92v3-A-open.png) | round-92 v3 상단 배치 확정. |
| [3/8 희망 금액 수정 A안](design-mockups/customer-registration/confirmed/edit-money-92v3-A.png) · [보증금 범위 전환](design-mockups/customer-registration/confirmed/edit-money-92v3-A-open.png) | round-92 v3 상단 배치 확정. |
| [4/8 희망 지역 수정 B안](design-mockups/customer-registration/confirmed/edit-location-93-B.png) · [강동구 동 선택창](design-mockups/customer-registration/confirmed/edit-location-93-B-open.png) | round-93 B안. 상단 배치, 수정 단계 표시, 넓은 완료 버튼. |
| [5/8 입주 희망일 수정 B안](design-mockups/customer-registration/confirmed/edit-move-93-B.png) · [기간 달력](design-mockups/customer-registration/confirmed/edit-move-93-B-open.png) | round-93 B안. 상단 배치, 수정 단계 표시, 넓은 완료 버튼. |
| [6/8 희망 조건 수정 B안](design-mockups/customer-registration/confirmed/edit-conditions-93-B.png) · [냉장고 추가 선택](design-mockups/customer-registration/confirmed/edit-conditions-93-B-open.png) | round-93 B안. 상단 배치, 수정 단계 표시, 넓은 완료 버튼. |
| [7/8 연락처 수정 B안](design-mockups/customer-registration/confirmed/edit-contact-94-B.png) · [전화번호 편집 중](design-mockups/customer-registration/confirmed/edit-contact-94-B-open.png) | round-94 B안. 수정 7/8, 가운데 정렬, 넓은 완료 버튼. |
| [8/8 추가내용 수정 B안](design-mockups/customer-registration/confirmed/edit-memo-94-B.png) · [메모 편집 중](design-mockups/customer-registration/confirmed/edit-memo-94-B-open.png) | round-94 B안. 수정 8/8, 메모 왼쪽 정렬, 넓은 완료 버튼. |
| [수정 중 전화번호 미입력 안내 B안](design-mockups/customer-registration/confirmed/edit-missing-94-B.png) · [확인 후 빈 전화번호 칸](design-mockups/customer-registration/confirmed/edit-missing-94-B-open.png) | round-94 B안. 중앙 노란 느낌표와 확인 버튼. |
| [희망 금액 다시 선택 B안](design-mockups/customer-registration/confirmed/reselect-95-B.png) | round-95 B안. 기존 금액을 유지하고 오른쪽 값 칸을 연분홍으로 강조한다. 금액 아래에 빨간 느낌표와 ‘다시 선택 필요’를 표시한다. 왼쪽 항목명은 흰 바탕을 유지한다. |
| [중복 고객 등록 안내 B안](design-mockups/customer-registration/confirmed/duplicate-95-B.png) | round-95 B안. 고객등록하기를 눌렀을 때 동일한 전화번호가 있으면 공유 범위 선택 전에 멈춘다. 흐린 남색 배경 중앙에 노란 느낌표와 ‘같은 전화번호로 이미 등록된 고객이 있습니다.’를 표시한다. 흰색 확인 버튼을 누르면 입력 내용 확인 화면으로 돌아간다. |
| [고객 등록 진행 중 B안](design-mockups/customer-registration/confirmed/saving-95-B.png) | round-95 B안. 공유 범위 선택 창과 선택한 칸의 강조를 유지한다. 남색 등록 버튼에 흰색 원형 진행 표시와 ‘등록 중...’ 문구를 함께 둔다. 저장 중에는 선택 변경, 닫기, 취소와 중복 제출을 막는다. |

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

## 대화로 입력 · 7/8 고객명 또는 명칭 C안

[round-85 C안](design-mockups/customer-registration/confirmed/talk-name-C.png)을 확정했다. ‘고객 연락처를 알려주세요’ 아래에 ‘고객명 또는 명칭’을 표시한다. ‘예)’ 오른쪽에는 사람 아이콘과 ‘홍길동’, 세로 구분선 다음에는 태그 아이콘과 ‘포레온 30평대 전세 고객’을 두 줄로 배치한다. 명칭은 고객을 구별하기 위한 별칭이다. 이름과 명칭은 하나의 선택 입력란에 들어간다.

[개인 이름](design-mockups/customer-registration/confirmed/talk-name-C-name.png) 또는 [긴 명칭](design-mockups/customer-registration/confirmed/talk-name-C-alias.png)을 인식하면 예시 자리에 전체 문구를 파란색으로 표시한다. 숫자와 공백이 포함된 명칭을 유지하고, 명칭에 들어 있는 평형이나 거래종류로 앞서 입력한 값을 바꾸지 않는다. 이름을 건너뛰고 전화번호부터 말할 수 있다.

현행 음성 입력 로직은 ‘포레온 30평대 전세 고객’ 중 ‘포레온’만 이름으로 처리한다. 전체 문구 표시는 확정 시안의 목표다. 서비스 적용 시 음성 처리와 실제 저장 결과를 별도로 검증해야 한다.

## 대화로 입력 · 7/8 전화번호 A안

[round-86 A안](design-mockups/customer-registration/confirmed/talk-phone-A.png)을 확정했다. ‘고객 연락처를 알려주세요’ 아래에 ‘전화번호’만 표시한다. 회색 예시 ‘예) 010-1234-5678’ 자리에 [인식 중인 번호](design-mockups/customer-registration/confirmed/talk-phone-A-live.png)를 파란색 한 줄로 표시한다. 010 휴대전화 번호는 하이픈으로 3·4·4자리씩 나누고, 빈칸 표시나 별도 입력 칸은 두지 않는다.

이미 답한 고객명과 하단의 중복 인식 문구는 숨긴다. 상단 AI 비서와 구분선 아래 16px 간격의 파형을 유지한다. 전화번호가 완성되면 기존 흐름대로 8/8 추가내용으로 넘어간다.

## 대화로 입력 · 8/8 추가내용 B안

[round-87 B안](design-mockups/customer-registration/confirmed/talk-memo-B.png)을 확정했다. ‘추가내용을 남기시겠어요?’와 ‘추가내용’ 아래에 회색 문장 ‘예) 고층에 남향이면 좋겠어요’를 둔다. [짧은 문장](design-mockups/customer-registration/confirmed/talk-memo-B-short.png)과 [긴 문장](design-mockups/customer-registration/confirmed/talk-memo-B-long.png) 모두 예시 자리에 인식한 문장을 파란색으로 한 번만 표시한다. 두 줄까지는 질문과 파형 위치를 유지한다. 구분선과 붉은 주황색 파형 사이 간격은 16px이다. 음성 입력을 마친 뒤의 확인 버튼 배치는 별도 검토한다.

## 고객 등록 · round-90 양식과 메시지 입력 C·B·A

2026-12-25에 고객 등록의 세 화면을 아래 순서로 확정했다. 등록 첫 화면의 상단 C형 배치와 AI 비서 위치는 그대로 유지한다.

1. **고객등록 양식 미리보기 C안**　고객 등록 상단의 ‘고객등록 양식’에서 연다. 연한 회색 바탕 위에 문서 아이콘과 제목을 두고, 기존 15개 항목을 원래 순서대로 흰색 카드에 나눠 담는다. 항목명 아래에 회색 예시를 둔다. 양식 본문만 스크롤하고 ‘닫기’와 ‘복사하기’는 고정한다. 복사할 양식의 원문은 유지한다.
2. **메시지로 입력 B안**　중앙의 흰 창 안에 말풍선 아이콘, 제목, 사용 안내, 연한 청회색 입력 영역, ‘취소’와 ‘반영하기’를 순서대로 둔다. 입력란 오른쪽 아래에 현재 글자 수와 600자 한도를 표시한다. 공백뿐이거나 비어 있으면 반영하기를 비활성화한다.
3. **AI 분석 중 A안**　메시지에서 ‘반영하기’를 누르면 배경 전체에 남색 막과 흐림 효과를 적용한다. 기존 회전 지구본, 흰색 ‘AI가 분석 중입니다’, ‘글에서 칸을 찾아 넣는 중…’을 화면 중앙에 세로로 배치한다. 지구본 뒤에는 흰 카드를 두지 않는다.

서비스 적용은 전체 디자인을 확정한 뒤 별도 요청이 있을 때 진행한다.
