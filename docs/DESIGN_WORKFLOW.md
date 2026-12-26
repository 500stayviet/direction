# 현장동선 모바일 시안 작업 순서와 새 창 인수인계

## 2026-12-26 · 디자인 후속 작업 복구

[복구 인수인계 및 확정 결정](WORK_REPORTS/2026-12-26-design-recovery.md) · [방문 매물 순차등록 확정 원본](design-mockups/schedule-registration/confirmed/visit-120-sequential-registration/README.md) · [복구 시안 목록](design-mockups/schedule-registration/review/recovered-2026-12-26/README.md). 원본 254개 변경 목록을 모두 확보한 것은 아니며, 앱 코드는 변경하지 않았다. 계약서 작성 등록·수정 및 상세 후속 결정은 보고서 참고. 잔금일정 검토부터 이어간다.

## 2026-12-26 · 디자인 진행 상황

**방문일정은 [120차 B안](design-mockups/schedule-registration/README.md)을 기준으로 확정했다.** 고객 × 이후의 입력 화면은 고객 입력 페이지를 수정한 뒤 같은 화면을 재사용한다. 금액 디자인 A·B·C는 선택 전이다. 파일명에 붙은 후속 비교 번호는 120차를 다듬은 과정의 식별자다.

매물 등록은 [수정 1~3단계](design-mockups/property-registration/confirmed/edit-119-deal-B.png)와 [입주 조건 우측 정렬](design-mockups/property-registration/confirmed/edit-move-106-B-right.png), [연락처 필수 안내](design-mockups/property-registration/confirmed/talk-contact-missing-114-B.png)를 포함해 119차까지의 확정분을 반영했다. 원본 이미지와 선택 기록만 포함한다. 앱 구현과 배포는 별도 작업이다.


**2026-12-23 기준 · 1번 고객리스트와 매물리스트는 [R2를 잠정 선택](design-mockups/customer-property-lists/round-7/README.md)했다. 2번은 A38·H2와 [고객 방문 일정 버튼 스크롤 동작](design-mockups/customer-property-details/round-18/README.md)을 기록했다. J1은 미리보기 기본값이며 J2도 비교할 수 있다. 3번은 준비 중 중단하고 [5번 중 고객 등록 시안](design-mockups/customer-registration/round-1/README.md)을 먼저 제작했다. 전체 디자인 확정 후 서비스에 반영한다.** [비교 결과와 원본](design-mockups/customer-property-lists/README.md) · 이전 홈 A·B안은 참고용이다. 기존 서비스 화면이나 다른 기능의 `PLAN.md`를 변경하는 작업은 포함하지 않는다.

**2026-12-23 확정 사항**　고객·매물 목록과 상세에서 기존 자료의 계약 조건이 누락된 경우에는 회색 점과 회색 항목명만 보인다. ‘입력 필요’와 ‘미입력’ 안내는 등록·수정 화면에서 사용한다. 이전 기록과 다를 경우 [공통 UI 지침](UI_GUIDELINES.md)을 우선한다. 상세 디자인 선택은 별도다.

**2026-12-26 추가**　매물리스트·매물 상세·방문일정에 [매물 변경 표시](design-mockups/property-change-20261226/README.md)를 함께 넣는다. 규칙은 `PLAN.md`의 `디자인 반영과 함께 할 작업`에 있다. 일정 목록과 앱 안 알림 시안은 확정 전이다.

## 최초 시안 제작 명령 기록

```text
C:\dev\direction에서 docs/DESIGN_WORKFLOW.md의 1번만 진행해 주세요.
AGENTS.md, PROJECT_STATUS.md, docs/UI_GUIDELINES.md, docs/DESIGN_PROMPT.md와 1번 인수인계를 읽고,
고객리스트와 매물리스트를 한 쌍으로 현행 원본과 shadcn/ui A·B·C 시안 각각 3개씩 제작해 주세요.
기존 문구·기능·노출 조건·순서를 유지하고 같은 정보의 위치, 칸 크기, 행과 묶음을 두 페이지에서 맞춰 주세요.
같은 역할의 버튼과 배지도 가능한 한 같은 자리에 배치하고 두 목록을 나란히 비교해 주세요.
실제 렌더링한 PNG, 확대 원본, 비교 결과와 추천안을 보여 주세요. 시안 제작까지만 진행하고 2번은 시작하지 마세요.
```

## 전체 순서

한 단계에서 선택한 공통 배치와 예외를 다음 단계의 비교 기준으로 넘긴다. 아래 경로는 `src/app` 아래 각 `page.tsx`에 대응한다. 수정·모달·비서처럼 별도 주소가 없는 화면도 함께 다룬다.

| 순서 | 대상 | 이 단계에서 확인할 디자인 |
| --- | --- | --- |
| **1** | `/customers` · `/properties` | 고객리스트와 매물리스트의 머리글, 검색·필터, 카드, 공통 위치와 조건 구분. 두 화면을 한 쌍으로 선택한다. |
| **2** | `/customers/[id]` · `/properties/[id]` | 상세 브리핑, 연락, 금액·입주·조건, 공유와 주요 동작. 목록에서 익힌 위치를 상세로 이어간다. |
| **3** | `/schedules` · `/schedules/[id]` · `/navi/[scheduleId]` | 날짜·시간·종류, 예정·기록, 일정 안내, 신규·구형 상세, 현장 방문 순서와 네비. 고객·매물 정보가 반복되는 곳을 대조한다. |
| **4** | `/` · `/updates/[category]` · `/updates/[category]/[slug]` | 로그인 전후 홈, 인사·계정 동작, 바로가기·뉴스·시행 법령, 소식 목록·상세, 공통 안내와 하단 탭. |
| **5** | `/customers/new` · `/properties/new` · `/schedules/new` 및 세 상세의 수정 상태 | 고객·매물 입력을 먼저 비교하고 일정 입력으로 이어간다. 단계·대화·빈 양식·기존 방문 입력 등 실제 분기별로 입력칸, 선택칸, 확인·오류·저장 화면을 검토한다. |
| **6** | 상세의 조건 매칭·협업 매칭, 선택·미리보기 · `/chat` · `/chat/new` · `/chat/[threadId]` | 목록 카드의 재사용, 매칭 필터, 문의 준비, 대화와 입력부. 권한별 정보 범위를 대조한다. |
| **7** | 공통 AI 비서 버튼·말풍선·대화창 | 현행과 소폭 개선 2안. 빛과 글자 대비, 듣기·말하기·입력 구분을 비교한다. |
| **8** | `/login` · `/signup` · `/signup/input` · `/account` · `/account/edit` · `/about` · `/terms` · `/admin` | 인증·동의, 계정·팀·알림, 소개·안내·약관. 관리자는 별도 화면군으로 분리해 기존 데스크톱 레이아웃과 탭별 권한까지 확인한다. |

## 1번 인수인계

### 범위와 우선순위

- 고객의 희망 조건과 매물의 실제 조건을 두 목록에서 같은 방향으로 찾을 수 있어야 한다. **전체 페이지**를 비교한다. 카드만 떼어 낸 확대본은 보조 자료로 쓴다.
- A·B·C 각 안에서 두 목록의 등록·전화 버튼과 신규·매칭·공유·입주일 배지의 상대 위치를 대조한다. 네비 버튼 유무, 긴 주소, 배지 건수 변화에도 공통 요소의 정렬선이 유지되는지 확인한다.
- 현행 기능·명칭·단어·표시 내용·순서가 우선이다. 같은 역할의 정보를 같은 위치에 맞추되 원본 순서가 다르면 행·간격·정렬선으로 대응시킨다. 문구를 줄이거나 아이콘·메뉴 속에 숨기지 않는다.
- 글자 위계는 현재 약 80%, AI 비서는 약 90% 만족한다는 사용자 평가를 기준으로 삼는다. 일반 화면에는 AI 버튼의 블루·바이올렛을 절제해 적용하고 기존 AI 버튼의 별, 문구, 빛, 그라데이션을 유지한다. 비서 자체 개선은 7번에 맡긴다.
- 1번의 입력·선택 범위는 **목록 검색, 거래·공유 필터와 목록에서 여는 조작부**다. 등록 버튼은 유지하되 등록·수정 양식 시안은 5번에서 다룬다. 상세·일정·채팅·비서는 공통 카드 재사용과 위치만 참고한다.

### 시작할 때 열어 볼 코드

| 확인 대상 | 파일 |
| --- | --- |
| 목록 호출부와 고객 공유 필터 | `src/app/customers/page.tsx`, `src/app/customers/CustomerShareFilter.tsx`, `src/app/properties/page.tsx` |
| 공통 틀과 실제 표시 범위 | `src/components/AppShell.tsx`, `src/components/BottomTabBar.tsx`, `src/components/AiAssistantButton.tsx`, `src/app/globals.css` |
| 목록 상단 | `src/components/ListPageHeader.tsx`, `src/components/CustomerSearchInput.tsx`의 `ListSearchInput`, `src/components/DealTypeFilter.tsx`, `src/components/ListShareFilter.tsx` |
| 목록 카드 | `src/components/CustomerListCard.tsx`와 `src/components/PropertyListCard.tsx`의 `variant="list"`, `src/components/TeamPropertyGroupCard.tsx`, `src/components/PropertyListAddress.tsx` |
| 카드 내부와 동작 | `src/components/ListMoveIn.tsx`, `src/components/ListConditionBadges.tsx`, `src/components/ListCardAlertBadges.tsx`, `src/components/ListShareChips.tsx`, `src/components/SwipeRevealRow.tsx`, `src/components/PropertyPhoneChoiceModal.tsx`, `src/components/NaviAppModal.tsx` |
| 표시 조건과 순서 | `src/lib/listCardPresentation.ts`, `src/lib/listDealFilter.ts`, `src/lib/networkShare.ts`, `src/lib/propertyListView.ts`, `src/lib/duplicateEntity.ts` |

과거 참고 자료는 [고객 목록 승인 시안](design-preview/customer-list-approved.html)이다. 현행과 다르면 차이를 기록하고 이번 보존 기준은 현재 화면에서 잡는다. 기존 작업 중인 파일은 덮어쓰지 않는다.

### 현행과 맞춰야 할 항목

1. **상단**　고객리스트·매물리스트, 총 인원·건수와 단위, ‘+ 고객 등록’·‘+ 매물 등록’을 유지한다. 현재 제목 줄은 고정되고 검색·필터는 본문과 함께 움직인다. 고정 영역이 바뀐 안은 첫 화면의 카드 수와 스크롤 중 가림을 원본과 비교한다.
2. **검색과 선택**　검색창은 ‘이름 · 전화 · 보증금’과 ‘주소 · 호실 · 유형’을 그대로 둔다. 다음 행은 필터 → 전체 → 협업공유 → 팀공유 → 비공유 순이다. ‘필터’ 메뉴는 전체 거래 → 매매 → 전세 → 월세 순이다. 선택 표시와 건수, 검색 전후 집계 기준, 조건별 초기화를 보존한다. 좁으면 순서대로 행을 나눈다.
3. **목록 카드**　거래·유형, 신규·매칭·공유, 선호지역과 주소, 기본 정보, 입주와 남은 일수, 조건, 금액, 등록일·등록자, 전화·네비 등 원래 나오는 요소를 상태별로 대조한다. 본문 시작선과 금액 끝선, 버튼 위치를 맞춘다. 대출·보증보험·주차·엘베·옵션은 해당 카드에 표시되는 것만 각각 구별한다.
4. **예외**　본인·공유받은 건, 신규·확인 후, 연락처 유무, 거래별 조건 생략, 계약완료 구역과 건수를 확인한다. 매물은 전체·팀공유에서 조건이 맞을 때 같은 호실의 여러 등록 건을 묶는다. 대표 카드의 등록 건 선택과 전화 선택을 보존하고 개별 카드의 스와이프 동작을 대표 카드에 추가하지 않는다.
5. **상태와 동작**　검색 결과 없음, 등록 전, 필터 결과 없음, 로딩·실패·재시도, 스와이프 시 계약완료·복구/수정·공유 해제·숨김·삭제 등 실제 권한에 따른 분기를 대조한다. 가상 데이터와 모의 동작으로 확인하고 실제 전화·외부 발송·데이터 변경은 하지 않는다.

### 제작과 제출

1. 같은 가상 계정, 같은 순서와 건수, 같은 화면 크기로 각각의 현행 원본을 먼저 렌더링한다. 고객과 매물에는 대조 가능한 지역·금액·입주일을 사용한다. 한쪽만 주차 조건이 맞지 않는 사례도 포함한다.
2. 실제 shadcn/ui 컴포넌트를 서비스와 분리된 시안에 사용한다. A는 현행 정돈, B는 항목별 비교, C는 행·묶음·조작부 배치를 중심으로 한다. 각 안의 고객·매물 두 페이지에 같은 규칙을 적용한다.
3. 기본 비교는 390×844px에서 **현행 2장과 신규 6장**이다. 같은 안의 두 화면을 나란히 보여 주고 원본도 제공한다. 추가로 320·360·430px와 짧은 화면에서 긴 값·선택 전후·스크롤 끝을 점검한다. 필요한 상태는 보조 캡처나 조작 가능한 미리보기로 보여 준다.
4. 결과는 `docs/design-mockups/customer-property-lists/` 아래에 정리한다. 직접 열어 확인한 PNG와 확대 링크를 대화에 표시한다. 페이지별로 첫 화면의 카드 수, 글자 크기, 순서와 노출, 조작 횟수의 차이를 보고한다. 검증하지 않은 동작은 구분한다.
5. 추천안과 이유를 제시하고 사용자의 선택을 기다린다. 실제 페이지 구현, 2번 이후 시안, E2E, 커밋·푸시·배포는 이번 명령에 포함되지 않는다.

## 다음 창으로 넘길 기록

단계가 끝나면 이 문서 맨 아래에 **완료 단계 / 원본·시안 경로 / 사용자가 선택한 안 또는 선택 대기 / 공통 배치와 예외 / 검증 결과와 미확인 항목 / 다음 작업**을 남긴다. 추천안과 사용자 선택을 구분한다.

### 2026-12-23 · 1번 목록 한 쌍

- **완료**　고객·매물 목록 현행 2장과 shadcn/ui A·B·C 6장. [원본과 비교](design-mockups/customer-property-lists/README.md) · [로컬 미리보기](design-mockups/customer-property-lists/index.html).
- **선택 대기**　추천은 B. 두 목록에서 입주와 주차 등 조건의 칸이 맞고 기호로 필요·가능과 불가를 구분한다. 사용자가 선택한 안은 아직 없다.
- **공통 배치와 예외**　제목과 등록, 검색, 필터, 목록, 하단 탭 순서 유지. 상단 왼쪽 매칭·오른쪽 공유, 지역과 주소 오른쪽 전화, 네비는 전화 왼쪽. 긴 값은 줄바꿈하고 빈 항목은 생략한다. C는 높이 660px 초과에서 필터도 고정한다. 대표 매물은 선택창을 유지하고 스와이프를 제공하지 않는다.
- **검증**　Chrome 가상 자료로 320·360·390·430px에서 문구·조작 요소 순서, 첫 화면과 중간·끝을 대조했다. 390×844에서 두 목록 모두 네 장이 탭 위에 들어온다. 비서 버튼은 화면 높이와 스크롤에 따라 일부 내용을 가릴 수 있다. 실기기·운영 데이터·실제 발신·E2E는 미검증이다.
- **다음 작업**　사용자의 1번 선택과 예외를 기다린다. 서비스 반영과 2번은 시작하지 않았다.

### 2026-12-23 · 1번 추가 시안 D·E·F

- **완료**　같은 자료의 현행 2장과 shadcn/ui D·E·F 6장. 기존 A·B·C도 보존했다. [실측 비교와 원본](design-mockups/customer-property-lists/round-2/README.md) · [조작 가능한 비교 화면](design-mockups/customer-property-lists/round-2/index.html).
- **선택 대기**　추가안 중 추천은 E. 입주와 주차 등 조건을 같은 칸에서 비교하며 금액은 별도 행에 둔다. D는 연속 목록, F는 거래별 색 띠와 전화·네비 묶음이 특징이다.
- **공통 배치와 예외**　제목만 상단 고정. 두 목록에서 매칭·공유, 지역·주소, 입주와 조건, 전화와 금액 끝선을 맞췄다. 긴 값은 줄을 늘리고 항목과 대표 매물의 노출 조건을 보존했다.
- **검증**　Chrome 320·360·390·430px에서 문구·조작 요소 순서와 스크롤을 대조했다. 390×844에서 양쪽 모두 4건, 첫 네 건의 하단 위치가 각 안에서 일치한다. 가상 자료로 검색·필터·공유·대표 선택·스와이프를 확인했다. 중간 스크롤에서 비서 버튼이 일부 내용을 가릴 수 있다. 실기기·실제 발신·운영 데이터·E2E는 미검증이다.
- **다음 작업**　1번의 사용자 선택 대기. 서비스 반영과 2번은 시작하지 않았다.

### 2026-12-23 · 1번 추가 시안 G·H·I

- **완료와 선택 대기**　[원본과 세 쌍](design-mockups/customer-property-lists/round-3/README.md) · [미리보기](design-mockups/customer-property-lists/round-3/index.html). H 추천, 사용자 미선택.
- **공통 배치와 예외**　사용자가 설명한 기존 여백의 용도에 맞춰 주소·선호지역에 기본 두 줄을 두고, 아직 입력되지 않은 정보와 연락 버튼의 자리를 비워 둔다. 긴 값은 줄을 늘린다. 예시처럼 조건은 독립 행에 초록 ✓, 파랑 −, 연분홍 바탕의 빨강 ×로 표시한다. 거래별 생략과 기존 미입력 표기를 유지한다.
- **검증**　Chrome 320·360·390·430px에서 입력 전후·긴 값과 기본 목록을 확인했다. H의 390px 예시에서 조건·금액 행의 위치는 동일하다. 첫 화면은 4건에서 3건으로 줄었다. 좁은 화면이나 중간 스크롤에서는 비서와 일부 내용이 겹칠 수 있다. 실기기·외부 동작·E2E는 미검증이다.
- **다음 작업**　사용자의 1번 선택 대기. 실제 반영과 2번은 진행하지 않았다.

### 2026-12-23 · 1번 추가 시안 J·K·L

- **완료와 선택 대기**　[현행 및 J·K·L 비교](design-mockups/customer-property-lists/round-4/README.md) · [가상 값을 입력하는 미리보기](design-mockups/customer-property-lists/round-4/index.html) · [K 높이 변화](design-mockups/customer-property-lists/round-4/K-growth.png). K 추천, 사용자 선택 대기.
- **사용자 요청 반영**　직전 H를 기준으로 주소는 짧으면 한 줄, 선호지역·건물명·동호수 등이 추가되면 필요한 만큼 늘린다. 기존 D의 원형 전화·네비와 사용자가 올린 청록·회색 공유 스위치 형태를 사용한다. 팀원 공유는 잠금 안내를 유지한다. K는 기본 정보와 입주일이 함께 들어갈 때만 한 행에 둔다.
- **검증**　Chrome 320·360·390·430px에서 기본·입력 전후·긴 값의 문구와 가로 넘침, 버튼과 본문 겹침을 대조했다. 390×844 기본 화면에서 J와 K는 고객·매물 각 4건, L은 각 3건이다. 가상 값을 지웠을 때 첫 카드 높이가 복원됐다. 좁은 화면과 중간 스크롤에서 비서가 일부 내용을 가릴 수 있다. 실기기·외부 연결·E2E 미검증.
- **다음 작업**　1번 선택 대기. 서비스 적용과 2번 미착수.

### 2026-12-23 · 1번 추가 시안 M·N·O

- **완료와 선택 대기**　[현행과 시안 원본](design-mockups/customer-property-lists/round-5/README.md) · [입력 상태별 미리보기](design-mockups/customer-property-lists/round-5/index.html) · [N의 입력 4단계](design-mockups/customer-property-lists/round-5/N-steps.png). M은 현행 개선, N은 K 개선, O는 주소 우선이다. N 추천, 사용자 선택 대기.
- **공통 배치와 예외**　협업공유 앞의 ✓를 제거하고 기존 권한·전환 동작을 유지했다. 조건 행의 기호는 그대로 둔다. 내용에 따라 필요한 줄만 늘리고 전화·네비와 금액의 오른쪽 기준선을 유지한다. 미리보기 기본 상태는 상세 입력 완료다.
- **검증**　Chrome 네 크기에서 두 목록과 네 가지 입력 상태를 대조했다. 390px에서 N 첫 매물은 145→145→171→205px이다. 긴 자료나 작은 화면에서는 AI 비서가 일부 본문과 겹친다. 실기기·운영 연결·E2E는 미검증이다.
- **다음 작업**　사용자의 1번 선택 대기. 서비스 반영 및 2번 미착수.

### 2026-12-23 · 1번 추가 시안 P·Q·R·S·T

- **완료와 선택 대기**　[현행과 다섯 안](design-mockups/customer-property-lists/round-6/README.md) · [매칭 확인 전후](design-mockups/customer-property-lists/round-6/match-comparison.png) · [입력 미리보기](design-mockups/customer-property-lists/round-6/index.html). 거래·유형에 매칭을 붙인 R 추천. 긴 주소가 우선이면 Q. 사용자 선택 대기.
- **공통 배치와 예외**　네비와 전화는 파랑·청록 아이콘, 투명 배경, 연한 1px 원형 테두리로 통일한다. 매칭 확인 전후 같은 칸을 쓰고 협업공유 앞 체크를 없앤 상태를 유지한다. 내용 길이에 따라 행이 늘어난다. 네비와 전화, 공유 권한은 해당 조건에서만 표시한다.
- **검증**　Chrome 네 크기, 두 목록, 다섯 상태에서 5안을 확인했다. 390×844 기본 화면에서 P·R·T는 각 4건, Q·S는 각 3건이다. AI 비서가 스크롤 중 일부 내용을 가릴 수 있다. 실기기·외부 연결·E2E 미검증.
- **다음 작업**　1번 사용자 선택 대기. 서비스 적용 및 2번 미착수.

### 2026-12-23 · 1번 R안의 입력량별 확장 선택과 원형 버튼 비교

- **선택 범위**　직전 입력량별 예시인 R의 자동 확장 배치를 기준으로 한다. 네비·전화의 원형 테두리 농도는 선택 대기. [세 농도 비교](design-mockups/customer-property-lists/round-7/rings.png) · [입력 과정과 원본](design-mockups/customer-property-lists/round-7/README.md).
- **검증**　R1 20%, R2 14%, R3 8% 중 R2 추천. 투명 배경, 아이콘 색, 1px 선과 44px 터치 영역 유지. Chrome에서 양쪽 목록의 입력 4단계와 4개 폭의 배치 확인. 실기기와 E2E 미검증. 서비스 적용과 2번 미착수.

### 2026-12-23 · 1번 사용자 잠정 선택 R2

- **선택**　고객리스트와 매물리스트에 [R2](design-mockups/customer-property-lists/round-7/README.md)를 잠정 선택했다. 이후 사용자가 수정을 요청하면 [기본 화면](design-mockups/customer-property-lists/round-7/R14-short.png)과 [입력 4단계](design-mockups/customer-property-lists/round-7/R14-steps.png)를 기준으로 비교한다.
- **공통 배치와 예외**　입력량에 따라 행을 늘리고 거래·유형·매칭은 한 묶음으로 둔다. 협업공유 앞 체크는 생략한다. 전화와 매물 네비는 투명 배경에 불투명도 14%의 1px 원형 테두리를 쓴다. 기존 노출 조건은 유지한다.
- **확인과 다음 작업**　원본과 수정용 설정값을 기록했다. 이번에는 문서만 갱신했다. 실기기와 E2E는 미검증이다. 추가 요청까지 보류하며 서비스 적용 및 2번은 시작하지 않는다.

### 2026-12-23 · 2번 고객 정보와 매물 정보

- **완료 단계**　1번 R2 잠정 선택을 기준으로 현행과 shadcn/ui A·B·C를 두 상세 페이지에 각각 제작했다. 1번의 이전 보류 기록 이후 사용자 요청으로 2번 시안만 진행했다.
- **원본·시안 경로**　[현행과 세 안](design-mockups/customer-property-details/README.md) · [미리보기](design-mockups/customer-property-details/index.html) · [B 기본](design-mockups/customer-property-details/B-pair.png) · [B 긴 값](design-mockups/customer-property-details/B-long-pair.png). 오프라인 detail.html과 detail.css를 함께 보존한다.
- **선택 대기**　B 추천. 390×844 가상 기본 자료에서 금액·입주일·계약 조건·매칭 제목이 양쪽에서 각각 241·343·401·546px에서 시작한다. 사용자 선택은 아직 없다.
- **공통 배치와 예외**　실제 두 상세 화면의 제목 줄과 표시 순서를 유지했다. R2의 전화·네비 테두리와 공유 전환을 이어받고 긴 값만 아래로 늘렸다. B는 화면 읽기용 상태 문구도 눈에 보이게 했다. 고객은 고정 일정 버튼과 비서를 나란히 놓고 매물은 내용 복사와 주소·복수 연락처를 유지했다.
- **검증과 미확인**　Chrome에서 두 화면과 11상태·네 폭을 확인했다. 실제 발신·저장·실기기·E2E는 미검증이다. 작은 조작부와 비서 가림은 [보고서](WORK_REPORTS/2026-12-23-customer-property-details.md)에 기록했다.
- **다음 작업**　2번 시안 선택이나 수정 요청 대기. 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 고객·매물 상세 D·E·F·G

- **완료**　[현행과 네 안](design-mockups/customer-property-details/round-2/README.md) · [연락처 비교](design-mockups/customer-property-details/round-2/contacts.png) · [R2 조건 표시](design-mockups/customer-property-details/round-2/conditions.png) · [미리보기](design-mockups/customer-property-details/round-2/index.html).
- **선택 대기**　E 추천. [기본 화면](design-mockups/customer-property-details/round-2/E-pair.png)에서 양쪽 금액·입주·조건·매칭 시작선이 일치한다. [긴 값](design-mockups/customer-property-details/round-2/E-long-pair.png)은 필요한 행만 늘어난다. G는 연락처를 독립 카드로 분리했다.
- **공통 배치**　주소와 전화의 개별 테두리를 제거했다. 네비와 전화는 오른쪽에 R2의 14% 원형 테두리를 유지했다. 필요·가능은 초록 체크, 무관은 파란 선, 불가·없음은 연한 빨강 바탕의 가위표, 누락은 회색 점이다. 상세 문구와 주차 비용은 유지하고 옵션은 뒤에 표시한다.
- **검증과 다음 작업**　Chrome 네 폭과 11개 상태를 대조했다. [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-2.md). 실기기·실제 발신 및 저장·E2E 미검증. 2번 선택 대기, 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 고객·매물 상세 H·I·J

- **확정**　목록과 상세에서 빈 계약 조건은 회색 점과 회색 이름만 표시한다. 노출 대상, 순서, 무관·불가·없음, 이미 입력한 비용과 화면 읽기용 상태를 유지한다. [현행과 변경 후 비교](design-mockups/customer-property-details/round-3/conditions.png).
- **선택 대기**　[I 추천](design-mockups/customer-property-details/round-3/I-pair.png). 카드 하나와 구분선 하나로 연락처와 거래 정보를 나눈다. H는 한 줄씩 읽고 J는 연락처에 배경색을 둔다. [비교표와 원본](design-mockups/customer-property-details/round-3/README.md) · [조작 가능한 미리보기](design-mockups/customer-property-details/round-3/index.html).
- **검증과 다음 작업**　[검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-3.md). 2번 수정이나 선택 요청이 오면 round-3의 detail.html과 detail.css에서 이어간다. 1번 R2 잠정 선택 유지. 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 고객·매물 상세 K·L·M

- **요청**　이름·주소와 전화 행을 분리하고 금액·상세 내용과 매칭 결과를 다른 구역으로 나눴다. 계약 조건과 각 옵션은 같은 너비와 간격의 칸에 놓는다. 기존 노출 순서와 회색 점 규칙을 유지한다.
- **선택 대기**　[L 추천](design-mockups/customer-property-details/round-4/L-pair.png). 이름과 전화를 별도 카드에 놓은 K, 전화 행을 청록색으로 강조한 M도 [비교표](design-mockups/customer-property-details/round-4/README.md)에 보관했다. [매칭 한 건](design-mockups/customer-property-details/round-4/L-matched-end-pair.png) · [조건과 옵션](design-mockups/customer-property-details/round-4/conditions.png).
- **이어서 작업**　[미리보기](design-mockups/customer-property-details/round-4/index.html)의 detail.html과 detail.css를 함께 유지한다. 매물 옵션 첫 칸 아이콘은 시안 제안이다. [확인 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-4.md). 1번 R2 잠정 선택 유지, 2번 수정·선택 대기, 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 고객·매물 상세 N·O·P

- **기준**　투룸 전세는 필수 네 조건을 전부 선택한 사례로 비교한다. 등록 화면의 다섯 가지 옵션만 쓴다. 고객의 ‘희망 옵션’은 작은 제목으로 분리하고 매물 격자 아이콘을 제거했다. 양쪽 모두 옵션 0개면 해당 행 전체를 생략한다. 과거 자료의 누락 표시와 정상 등록 사례를 구분한다.
- **선택 대기**　[O 추천](design-mockups/customer-property-details/round-5/O-pair.png) · [옵션 없음](design-mockups/customer-property-details/round-5/O-none-pair.png) · [개수별 비교](design-mockups/customer-property-details/round-5/conditions.png) · [현행과 세 안](design-mockups/customer-property-details/round-5/README.md).
- **이어갈 위치**　[로컬 비교](design-mockups/customer-property-details/round-5/index.html)와 같은 폴더의 detail.html·detail.css. [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-5.md). 1번 R2 잠정 선택 유지. 3번은 준비 중 중단하고 [5번 중 고객 등록 시안](design-mockups/customer-registration/round-1/README.md)을 먼저 제작했다. 전체 디자인 확정 후 서비스에 반영한다.

### 2026-12-23 · 2번 고객·매물 상세 Q·R·S

- **이전 O에서 변경**　고객 ‘희망 옵션’ 제목을 없앴다. 두 상세 모두 선택한 이름만 계약 조건과 같은 칸에 이어서 넣는다. [매매](design-mockups/customer-property-details/round-6/R-compact-pair.png)처럼 앞줄에 자리가 있으면 거기부터 채운다. [개수별 비교](design-mockups/customer-property-details/round-6/conditions.png).
- **무관 처리**　현재 저장 후에는 고객 무관과 미선택이 같은 빈 목록이다. 둘 다 숨긴다. [옵션 무관 한 칸](design-mockups/customer-property-details/round-6/R-any-pair.png)은 명시적 응답을 별도로 보존할 경우의 제안이다. 기존 빈 목록에 무관을 붙이지 않는다.
- **선택 대기**　[R 추천](design-mockups/customer-property-details/round-6/R-pair.png) · [현행과 세 안](design-mockups/customer-property-details/round-6/README.md) · [로컬 비교](design-mockups/customer-property-details/round-6/index.html) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-6.md). 다음 수정은 round-6의 detail.html·detail.css에서 이어간다. 1번 R2 잠정 선택 유지. 3번은 준비 중 중단하고 [5번 중 고객 등록 시안](design-mockups/customer-registration/round-1/README.md)을 먼저 제작했다. 전체 디자인 확정 후 서비스에 반영한다.

### 2026-12-23 · 2번 상세 R 개선 A·B·C

- 주소와 전화의 안내 문구를 생략한다. 임차인·임대인이 둘 다 있으면 같은 행에 나란히, 한 번호는 전체 폭으로 놓는다. 주차비가 있으면 오른쪽 두 칸에 금액을 함께 적고 엘리베이터는 다음 줄 첫 칸으로 내린다. 선택한 항목만 이어서 놓는다.
- [B 추천](design-mockups/customer-property-details/round-7/B-full-pair.png) · [이전 R과 비교](design-mockups/customer-property-details/round-7/B-change.png) · [입력과 폭 변경](design-mockups/customer-property-details/round-7/index.html) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-7.md). 다음 수정은 round-7의 layout.css와 detail.html에서 이어간다. round-6의 detail.css도 유지한다. 2번 선택 대기, 1번 목록 R2 유지, 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 상세 A 배경색

- 사용자가 선호한 round-7 A의 고객명·주소에만 배경을 넣고 전화 행의 구분선은 투명하게 했다. [기존 A와 A1·A2·A3 비교](design-mockups/customer-property-details/round-8/colors.png) · [배치와 주소 길이](design-mockups/customer-property-details/round-8/index.html) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-8.md).
- A1 연한 파랑 추천, 선택 대기. 다음 색상 수정은 round-8/colors.css에서 이어간다. 1번 목록 R2 유지, 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 상세 A 고객명·주소와 전화 배경

- 고객명과 고객 전화, 주소와 임차인·임대인 전화 모두 배경색을 채운다. [단색 A4~A7](design-mockups/customer-property-details/round-9/single.png) · [두 색 A8~A11](design-mockups/customer-property-details/round-9/dual.png) · [입력 사례와 화면 크기 변경](design-mockups/customer-property-details/round-9/index.html) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-9.md).
- 하늘색과 민트 A8 추천, 사용자 선택 대기. 다음 수정은 round-9/colors.css를 기준으로 한다. 1번 목록 R2 유지, 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 상세 A 단색 배경

- 사용자 지정 기준에 따라 한 시안의 고객명·고객 전화·매물 주소·임차인 전화·임대인 전화는 모두 같은 배경색을 쓴다. 이전 A8~A11 두 색 조합은 제외한다. [기존 단색](design-mockups/customer-property-details/round-10/single.png) · [추가 단색](design-mockups/customer-property-details/round-10/more.png) · [비교 화면](design-mockups/customer-property-details/round-10/index.html) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-10.md).
- 색상 선택 대기. 다음 수정은 round-10/colors.css의 공통 배경색으로 이어간다. 1번 R2 유지. 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 상세 A 짙은 단색 배경

- [A16 매칭 제목과 같은 남색](design-mockups/customer-property-details/round-11/A16-full-pair.png)과 짙은 색 7개를 비교했다. 각 안은 고객명·주소·전화에 같은 배경을 쓴다. [비교 화면](design-mockups/customer-property-details/round-11/index.html) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-11.md).
- A16 추천, 색상 선택 대기. 다음 색상 수정은 round-11/colors.css를 기준으로 한다. 1번 R2 유지. 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 상세 A 밝은 단색 배경

- 사용자 요청으로 상단 배경색을 밝게 조정했다. 고객명·주소와 전화는 같은 색, 하단 매칭 제목은 기존 남색이다. [A25 하늘색](design-mockups/customer-property-details/round-12/A25-full-pair.png) · [비교 화면](design-mockups/customer-property-details/round-12/index.html) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-12.md).
- A25 추천, 색상 선택 대기. 다음 수정은 round-12/colors.css에서 이어간다. 1번 R2 유지. 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 상세 A 주소와 전화번호 칸 분리

- 고객명과 고객 전화, 주소와 각 전화번호를 같은 배경색의 독립된 칸에 넣는다. 임차인·임대인은 같은 줄의 별도 칸으로 두고 한 번호는 전체 폭을 쓴다. [입력별 예시](design-mockups/customer-property-details/round-13/A25-inputs.png) · [비교 화면](design-mockups/customer-property-details/round-13/index.html) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-13.md).
- A25를 예시로 사용했다. 선택 대기. 다음 수정은 round-13/colors.css에서 이어간다. 1번 R2 유지. 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 상세 A 분리형 옅은 회색

- 주소와 각 전화번호, 고객명과 고객 전화의 분리형 배치와 공통 배경색 원칙을 유지한다. [밝기 비교](design-mockups/customer-property-details/round-14/single.png) · [A33 전체 입력](design-mockups/customer-property-details/round-14/A33-full-pair.png) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-14.md).
- A33 추천, 선택 대기. round-14/index.html에서 비교하고 round-13/colors.css에서 색상을 조정한다. 1번 R2 유지. 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 상세 A 분리형 옅은 청회색

- 이름·주소와 각 전화번호의 분리형 배치와 공통 배경색 원칙을 유지한다. [A33과 A35~A39 비교](design-mockups/customer-property-details/round-15/single.png) · [A37 전체 입력](design-mockups/customer-property-details/round-15/A37-full-pair.png) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-15.md).
- A37 추천, 선택 대기. round-15/index.html에서 비교하고 round-13/colors.css에서 색상을 조정한다. 1번 R2 유지. 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 상세 A38 상단 버튼

- A38 본문을 유지하고 상단 작업 버튼을 바꿨다. H0는 직전 A38이다. [H1~H5 비교](design-mockups/customer-property-details/round-16/headers.png) · [H2 전체 입력](design-mockups/customer-property-details/round-16/H2-full-pair.png) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-16.md).
- H2 추천, 선택 대기. round-16/index.html에서 비교하고 round-16/header.css에서 이어간다. 1번 R2 유지. 서비스 적용과 3번 미착수.

### 2026-12-23 · 2번 고객 상세 H2와 방문 일정

- 사용자 선호는 H2 상단이다. 고객 일정 버튼은 본문 폭 전체를 쓰고 AI 비서는 별도로 위에 뜬다. [하단 비교](design-mockups/customer-property-details/round-17/bottom.png) · [두 안 직접 비교](design-mockups/customer-property-details/round-17/index.html) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-17.md).
- J1은 16px 위, J2는 위쪽 모서리에 8px 겹친다. J1 추천, 선택 대기. round-17/visit.css와 detail.html에서 이어간다. 매물 H2와 목록 R2 유지. 서비스 적용과 3번 미착수.

## 2번 상세 인수인계 · 2026-12-23

- [다시 시작할 문서와 적용 위치](design-mockups/customer-property-details/round-18/README.md) · [동작 미리보기](design-mockups/customer-property-details/round-18/index.html) · [스크롤 중과 멈춘 뒤](design-mockups/customer-property-details/round-18/compare.png) · [검증 기록](WORK_REPORTS/2026-12-23-customer-property-details-round-18.md).
- A38 본문과 H2 상단을 유지한다. 고객 조회의 ‘이 고객으로 방문 일정 만들기’는 전체 본문 폭을 쓰며 스크롤 중 접히고 멈추면 서서히 올라온다. 하단 탭과 AI 비서는 고정한다. J1·J2 최종 선택과 전환 시간은 조정 가능하다. 서비스 미적용.
- 다음 디자인 작업은 **3번 일정 목록·일정 상세·현장 네비**다. 날짜·시간·종류, 예정과 기록, 신규·구형 상세, 방문 순서와 반복되는 고객·매물 정보를 비교한다. 3번은 아직 시작하지 않았다.

## 5번 중 고객 등록 우선 진행 · 2026-12-23

- 2번 직후 사용자의 순서 변경 요청으로 3번은 준비 단계에서 중단했다. 5번 중 고객 신규 등록만 진행했다. 3번 일정 화면, 매물·일정 등록 및 각 수정 화면은 이번 시안 범위에 포함하지 않았다.
- [현행과 A·B·C](design-mockups/customer-registration/round-1/README.md) · [미리보기](design-mockups/customer-registration/round-1/index.html) · [등록 방식](design-mockups/customer-registration/round-1/methods.png) · [조건 비교](design-mockups/customer-registration/round-1/choices.png) · [검증 기록](WORK_REPORTS/2026-12-23-customer-registration-round-1.md).
- **고객 등록 첫 화면은 [상단 C안](design-mockups/customer-registration/round-1/C-home.png)으로 선택했다.** 제목 바로 아래에 2×2 카드로 직접 입력·대화로 입력·메시지로 입력·사진으로 입력을 배치한다. 아이콘과 글자는 왼쪽 정렬이다. C2와 C3는 이전 비교 기록으로 둔다.
- **직접 입력 1/8 거래종류는 [F1 · F형 카드와 E형 중앙 정렬](design-mockups/customer-registration/round-5/README.md)로 선택했다.** F의 색상, 카드 높이 97px, 진행 표시를 유지하고 31px 아이콘 아래에 16px 거래명을 7px 간격으로 중앙 정렬한다. 우측 화살표는 뺀다. [선택 후 한 줄 및 재선택](design-mockups/customer-registration/round-5/F1-jeonse.png) 동작을 유지한다. 실제 서비스 적용은 전체 디자인 확정 후 진행한다.
- **직접 입력 2/8 매물 유형은 [B안](design-mockups/customer-registration/round-6/README.md)으로 선택했다.** [전세·월세 7개](design-mockups/customer-registration/round-6/B-rent.png)는 4+3, [매매 9개](design-mockups/customer-registration/round-6/B-sale.png)는 3×3으로 배치한다. F1처럼 아이콘 아래에 명칭을 중앙 정렬하고, 선택 후 한 줄 표시와 다시 누르면 펼쳐지는 동작을 유지한다. 기존 유형별 후속 질문 조건과 순서를 따른다.
- **2/8 [방 수 C · 방만 표시](design-mockups/customer-registration/round-7/README.md)와 [화장실 수 A · 샤워기](design-mockups/customer-registration/round-11/README.md)를 함께 확정했다(2026-12-23).** [비교 원본](design-mockups/customer-registration/round-11/room-shower-apt.png)처럼 파란 선 아이콘 아래에 숫자를 중앙 정렬한다. 방은 개수만큼 칸을 나누며 거실·주방·가구는 생략한다. 화장실은 같은 샤워기를 쓴다. 390px의 6개 선택지는 3열 2행, 칸 높이 71px, 숫자 16px다. [선택 후](design-mockups/customer-registration/round-10/picked.png)는 같은 너비로 한 줄에 놓고 다시 누르면 선택지가 펼쳐진다.
- 아파트·오피스텔은 방과 화장실 각각 1~6개, 투룸은 방 2개 고정과 화장실 1~6개, [3룸+](design-mockups/customer-registration/round-11/room-shower-plus.png)는 방 3~8개와 화장실 1~8개다. 기존 노출 조건과 자동 진행을 유지한다. [C1·C2·C3](design-mockups/customer-registration/round-8/README.md)와 [D1·D2·D3](design-mockups/customer-registration/round-9/README.md)는 비교 기록이다.
- **2/8 평형(약)과 등록 입력 상태는 [S5 단일선](design-mockups/customer-registration/round-13/README.md)으로 확정했다(2026-12-23).** [카테고리 이동](design-mockups/customer-registration/round-13/S5-flow.png) 시 현재 항목명 앞에 ▶가 따라간다. 미입력·미선택은 옅은 회색, 현재 칸은 흰 바탕과 #284C91 2px 단일선, 완료는 같은 파란 바탕에 흰 글자와 체크를 쓴다. 평·㎡ 양방향 환산과 재입력, 기존 다음 동작을 유지한다. [이전 배치 비교](design-mockups/customer-registration/round-12/README.md)는 참고용이다. 서비스 적용은 전체 디자인 확정 후 진행한다.
- **3/8 희망 금액은 [D4 빨간 세로선과 단일 스위치](design-mockups/customer-registration/round-15/README.md)로 확정했다(2026-12-23).** [이전 B안](design-mockups/customer-registration/round-14/README.md)의 배치와 S5 입력 상태를 유지한다. [현재 항목 앞 4×16px 세로선](design-mockups/customer-registration/round-15/D4-move.png)은 필수 별표와 같은 빨강을 사용하고 완료 시 사라진다. 입력 테두리와 완료 칸, 스위치는 짙은 파란색이다.
- **4/8 희망 지역은 [C형 한 줄 카드](design-mockups/customer-registration/round-16/CB-summary.png)와 [B형 동 선택창](design-mockups/customer-registration/round-16/CB-options.png)을 선택했다(2026-12-23).** 한 구의 동을 모두 선택하면 등록 확인·고객 상세와 같이 ‘강남구 · 전체’로 표시한다. [일부 선택 및 구 선택창 기준](design-mockups/customer-registration/round-16/README.md)을 참고한다. 서비스는 미적용이다.
- **5/8 입주 희망일은 [A형 카드](design-mockups/customer-registration/round-17/AB-cards.png)와 [B형 중앙 정렬 달력](design-mockups/customer-registration/round-17/AB-calendar.png)으로 확정했다(2026-12-23).** 비입주와 단일은 3/8 D4 단일 스위치와 동일하게 표시한다. [기준과 동작](design-mockups/customer-registration/round-17/README.md) · [확정안 직접 조작](design-mockups/customer-registration/round-17/index.html). 서비스는 미적용이다.
- **6/8 ‘조건을 알려주세요’는 [round-19 C형](design-mockups/customer-registration/round-19/compare.png)으로 확정했다(2026-12-24).** 현행 한 열 배치와 질문 순서를 유지한다. 각 항목명 앞에는 아이콘을 둔다. 아래에는 둥근 버튼 두 개를 놓고 왼쪽에 ‘필요’, 오른쪽에 ‘무관’을 표시한다. D4 현재 항목 표시와 S5 선택 상태를 유지한다. [직접 조작](design-mockups/customer-registration/round-19/index.html) · [선택 기준](design-mockups/customer-registration/round-19/README.md). 서비스 미적용. [이전 round-18 비교](design-mockups/customer-registration/round-18/README.md) · [인수인계](DESIGN_APP_HANDOFF.md).
- **7/8 ‘고객 연락처를 알려주세요’는 [round-20 B형](design-mockups/customer-registration/round-20/partial.png)으로 확정했다(2026-12-24).** 고객명 또는 명칭(선택) → 고객 전화번호(필수) 순서를 유지한다. 항목명 앞에 아이콘을 두고 둥근 입력칸의 값을 가운데 정렬한다. 원터치 전화 안내는 배경 상자 없이 표시한다. D4 현재 항목 표시와 S5 입력 상태, 전화번호 자동 하이픈, 중복 안내와 필수 입력 검증을 유지한다. [상태별 비교와 검증](design-mockups/customer-registration/round-20/README.md) · [직접 조작](design-mockups/customer-registration/round-20/index.html). 서비스 미적용.
- **2026-12-24 고객 등록 확정 기록**　[8/8 추가내용 B형](design-mockups/customer-registration/confirmed/memo-B.png), [입력 순서형 E2-1과 F2 화이트](design-mockups/customer-registration/confirmed/review-F2.png), [미입력 B안](design-mockups/customer-registration/confirmed/missing-B.png), [공유 범위 C안 기본 화면과 B안 선택 칸](design-mockups/customer-registration/confirmed/share-CB.png)을 확정했다. [확정 사항과 표시 규칙](DESIGN_APP_HANDOFF.md)을 따른다. 서비스 미적용.
- **2026-12-24 고객 등록 완료**　[중앙 K안](design-mockups/customer-registration/confirmed/complete-K.png) 확정. 배경을 흐리게 하고 민트색 체크와 흰 문구를 표시한다. 1.6초 자동 닫기와 바깥 터치, 공유 상태에 따른 목록 이동을 유지한다. 서비스 미적용.
- **2026-12-24 등록 취소와 공통 모달**　[등록 취소 B안](design-mockups/customer-registration/confirmed/cancel-B.png) 확정. 다른 저장·취소 등 확인은 B안, 완료 안내는 K안을 참고해 시안을 만든다. 공통 디자인은 미확정이며, 모달마다 현행과 A·B·C를 직접 보여 주고 화면별 선택을 받는다. [공통 규칙](UI_GUIDELINES.md#저장취소-등-공통-확인-모달)을 따른다. 서비스 미적용.
- **2026-12-24 고객 등록 대화 입력**　앱 내 [마이크 사용 확인 B안](design-mockups/customer-registration/confirmed/microphone-B.png) 확정. 민트색 마이크 아이콘, 중앙 정렬, ‘허용 안 함’과 ‘허용’ 순서를 유지한다. 다른 모달은 별도 선택한다. 서비스 미적용.
- **2026-12-25 대화로 입력 1/8 거래종류**　[round-69 B안](design-mockups/customer-registration/confirmed/talk-deal-B.png) 확정. 예시 아래 구분선과 파형 영역은 16px 간격이다. [인식 중](design-mockups/customer-registration/confirmed/talk-deal-B-live.png)에는 예시 자리에 파란 글씨로 답을 표시하고 같은 원문을 중복해서 보여 주지 않는다. 다음 질문에서의 이전 답변 표시는 별도 검토한다. 서비스 미적용.
- **2026-12-25 대화로 입력 2/8 매물유형 예시**　[round-72 B2안](design-mockups/customer-registration/confirmed/talk-type-B2.png) 확정. 매매 예시 9개를 왼쪽 정렬로 세 줄에 세 종류씩 표시한다. 서비스 미적용.
- **2026-12-25 대화로 입력 2/8 방 수와 화장실 수**　[round-73 A안](design-mockups/customer-registration/confirmed/talk-rooms-A.png) 확정. 현재 항목만 표시하고 회색 예시는 두 줄 왼쪽 정렬로 둔다. 서비스 미적용.
- **2026-12-25 대화로 입력 2/8 평형**　[round-74 A안](design-mockups/customer-registration/confirmed/talk-area-A.png) 확정. 현재 항목 아래 회색 예시 한 줄을 표시한다. 서비스 미적용.
- **2026-12-25 대화로 입력 3/8 희망 금액**　[round-75 기본형 A안](design-mockups/customer-registration/confirmed/talk-money-A.png) 확정. 예시는 거래종류에 따라 바꾸고 인식한 답변은 같은 자리에 표시한다. 서비스 미적용.
- **2026-12-25 대화로 입력 4/8 희망 지역**　[round-76 기본형 A안](design-mockups/customer-registration/confirmed/talk-location-A.png) 확정. 선호지역 아래 회색 예시와 인식한 지역을 같은 위치에 표시한다. 서비스 미적용.
- **2026-12-25 대화로 입력 5/8 입주 희망일**　[round-77 좌우 정렬 C안](design-mockups/customer-registration/confirmed/talk-dates-C.png) 확정. 단일과 기간 예시를 세로선으로 나누고 인식한 날짜는 중앙에 표시한다. 서비스 미적용.
- **2026-12-25 대화로 입력 6/8 희망 조건 · 대출**　[round-78 좌우 구분 C안](design-mockups/customer-registration/confirmed/talk-loan-C.png) 확정. ‘대출 필요’와 ‘대출 무관’을 좌우로 나누고 인식 중인 답변을 중앙에 표시한다. 서비스 미적용.
- **2026-12-25 대화로 입력 6/8 희망 조건 · 엘리베이터**　[round-79 좌우 구분 C안](design-mockups/customer-registration/confirmed/talk-elevator-C.png) 확정. 대출과 동일하게 전체 답변 예시를 좌우로 구분한다. 서비스 미적용.
- **2026-12-25 대화로 입력 6/8 희망 조건 · 희망 옵션 필요 여부**　[round-81 좌우 구분 C안](design-mockups/customer-registration/confirmed/talk-options-need-C.png) 확정. ‘옵션 필요’만 6/8 옵션 선택 질문으로 이어진다. ‘옵션 무관’과 미입력은 구분하고 둘 다 7/8로 넘어간다. 서비스 미적용.
- **2026-12-25 대화로 입력 6/8 희망 조건 · 옵션 선택**　[round-82 다중 선택 C안](design-mockups/customer-registration/confirmed/talk-options-C.png) 확정. 가전 5개를 3개와 2개로 나눠 표시한다. 음성으로 고른 항목을 터치로 수정할 수 있다. [한 개](design-mockups/customer-registration/confirmed/talk-options-C-one.png) · [여러 개](design-mockups/customer-registration/confirmed/talk-options-C-multi.png) 선택. 서비스 미적용.
- **2026-12-25 대화로 입력 7/8 고객명 또는 명칭**　[round-85 C안](design-mockups/customer-registration/confirmed/talk-name-C.png) 확정. 이름과 고객을 구분하는 명칭을 좌우 예시로 표시한다. [숫자와 공백을 포함한 긴 명칭](design-mockups/customer-registration/confirmed/talk-name-C-alias.png)은 전체 문구를 유지한다. 서비스 미적용.
- **2026-12-25 대화로 입력 7/8 전화번호**　[round-86 A안](design-mockups/customer-registration/confirmed/talk-phone-A.png) 확정. [인식 중인 번호](design-mockups/customer-registration/confirmed/talk-phone-A-live.png)는 회색 예시 자리에 하이픈을 넣어 파란색으로 한 번만 표시한다. 서비스 미적용.
- **2026-12-25 대화로 입력 8/8 추가내용**　[round-87 B안](design-mockups/customer-registration/confirmed/talk-memo-B.png) 확정. 회색 문장 예시에 이어 인식한 문구를 파란색으로 표시한다. 서비스 미적용.
- **다음 검토**　[저장 확인 절차](UI_GUIDELINES.md#시안-저장-확인과-다음-화면-검토)를 따른다. round-88의 추가내용 입력 후 확인 전환, 전세 아파트 6/8 전세보증보험과 주차는 각각 미확정으로 보류한다.
- **2026-12-25 round-89 검토 중**　마이크 연결 실패, 전화번호 미입력 시 안내, 추가내용 없이 확인을 비교한다. 현행·A·B·C를 전체 화면으로 먼저 제공하며, 부분 확대는 보조 자료로만 제공한다. 직접 입력 6~8단계 C·B·B와 대화 입력의 확정 내용은 유지한다.

### 2026-12-25 · 고객 등록 round-90 C·B·A 확정

- ① [고객등록 양식 미리보기 C안](design-mockups/customer-registration/confirmed/blank-C.png) · [양식 끝](design-mockups/customer-registration/confirmed/blank-C-end.png) — 항목별 카드와 하단 고정 버튼.
- ② [메시지로 입력 B안](design-mockups/customer-registration/confirmed/msg-B.png) · [입력 전](design-mockups/customer-registration/confirmed/msg-B-empty.png) — 중앙 입력창과 내부 글자 수 표시.
- ③ [메시지 반영 후 AI 분석 중 A안](design-mockups/customer-registration/confirmed/busy-A.png) — 흐린 남색 배경, 중앙 지구본과 안내 문구.
- [인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 5장에 기록했다. 서비스 미적용.

### 2026-12-25 · 고객 등록 · round-91 사진으로 입력 B·B·B 확정

고객 등록 첫 화면 → 사진으로 입력. 거래 유형 공통이며 두 번째 창은 기존 입력이 있을 때만, 세 번째 안내는 인식 실패 시에만 표시한다.

- ① [사진으로 입력 · 사진 및 카메라 접근 허용 B안](design-mockups/customer-registration/confirmed/photo-permission-B.png) — 중앙의 민트색 카메라 아이콘과 30일 안내, 왼쪽 ‘허용 안 함’과 오른쪽 ‘허용’.
- ② [사진으로 입력 · 기존 입력 내용 삭제 전 확인 B안](design-mockups/customer-registration/confirmed/photo-reset-B.png) — 제목 위 노란 느낌표와 ‘다시 입력할까요?’ 안내. ‘취소’를 흰색으로 강조하고 ‘다시 입력’은 테두리 버튼으로 둔다.
- ③ [사진으로 입력 · 사진 속 글자 인식 실패 B안](design-mockups/customer-registration/confirmed/photo-error-B.png) — 입력 방식 카드 아래 연분홍 배너에 경고 아이콘, 굵은 오류 문구와 ‘메시지로 입력해 주세요.’ 안내를 두 줄로 배치한다. 메시지 카드를 별도로 강조하지 않는다.

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 3장에 기록했다. 서비스 미적용.

### 2026-12-25 · 고객 등록 · round-92 v3 수정 카드 위치 A·A·A 확정

전세 아파트 예시. 고객 등록 → 입력 내용 확인 → 연필로 연 1/8 거래종류, 2/8 매물 유형, 3/8 희망 금액 카드를 모두 상단 AI 비서 아래에 배치한다. 펼치거나 값을 바꿔도 카드 윗선을 유지한다. v3의 A는 위치 결정이며 이전 비교의 단계 표시와 버튼 비율은 예시로 남긴다.

- [1/8 거래종류 수정 A안](design-mockups/customer-registration/confirmed/edit-deal-92v3-A.png) · [거래종류 펼침](design-mockups/customer-registration/confirmed/edit-deal-92v3-A-open.png)
- [2/8 매물 유형 수정 A안](design-mockups/customer-registration/confirmed/edit-type-92v3-A.png) · [방 4개 선택](design-mockups/customer-registration/confirmed/edit-type-92v3-A-open.png)
- [3/8 희망 금액 수정 A안](design-mockups/customer-registration/confirmed/edit-money-92v3-A.png) · [보증금 범위 전환](design-mockups/customer-registration/confirmed/edit-money-92v3-A-open.png)

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 6장에 기록했다. 서비스 미적용.

### 2026-12-25 · 고객 등록 · round-93 수정 화면 B·B·B 확정

전세 아파트 예시. 고객 등록 → 입력 내용 확인 → 연필로 여는 4/8 희망 지역, 5/8 입주 희망일, 6/8 희망 조건은 B안이다. 상단 AI 비서 아래에 카드를 두고 우측 상단에 ‘수정 4/8’처럼 단계를 표시한다. 하단 탭 위에 왼쪽 ‘취소’와 오른쪽 ‘수정 완료’를 1대 2 비율로 고정한다. 기존 지역 C형과 동 선택창 B형, 날짜 카드 A형과 달력 B형, 조건 C형을 유지한다. 다른 단계의 확정 범위는 그대로 둔다.

- [4/8 희망 지역 수정 B안](design-mockups/customer-registration/confirmed/edit-location-93-B.png) · [강동구 동 선택창](design-mockups/customer-registration/confirmed/edit-location-93-B-open.png)
- [5/8 입주 희망일 수정 B안](design-mockups/customer-registration/confirmed/edit-move-93-B.png) · [기간 달력](design-mockups/customer-registration/confirmed/edit-move-93-B-open.png)
- [6/8 희망 조건 수정 B안](design-mockups/customer-registration/confirmed/edit-conditions-93-B.png) · [냉장고 추가 선택](design-mockups/customer-registration/confirmed/edit-conditions-93-B-open.png)

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 6장에 기록했다. 서비스 미적용.

### 2026-12-25 · 고객 등록 · round-94 수정 및 필수 입력 안내 B·B·B 확정

전세 아파트 예시. 입력 내용 확인에서 연필로 여는 연락처·추가내용 수정은 기존 직접 입력 B형 카드를 유지한다. 상단 AI 비서 아래에 배치하고 우측 상단에 ‘수정 7/8’ 또는 ‘수정 8/8’을 표시한다. 하단 탭 위의 취소와 수정 완료는 1대 2로 고정한다. 고객명과 전화번호는 가운데, 메모 본문은 왼쪽에 정렬한다. 번호를 비우고 수정 완료를 누르면 흐린 남색 배경 중앙에 노란 느낌표, ‘고객 전화번호 칸 입력은 필수입니다.’와 흰 확인 버튼을 표시한다. 확인 후 빈 전화번호 칸에 빨간 테두리를 유지한다. 대화 입력 중 미입력 안내는 별도로 검토한다.

- [7/8 연락처 수정 B안](design-mockups/customer-registration/confirmed/edit-contact-94-B.png) · [전화번호 편집 중](design-mockups/customer-registration/confirmed/edit-contact-94-B-open.png)
- [8/8 추가내용 수정 B안](design-mockups/customer-registration/confirmed/edit-memo-94-B.png) · [메모 편집 중](design-mockups/customer-registration/confirmed/edit-memo-94-B-open.png)
- [수정 중 전화번호 미입력 안내 B안](design-mockups/customer-registration/confirmed/edit-missing-94-B.png) · [확인 후 빈 전화번호 칸](design-mockups/customer-registration/confirmed/edit-missing-94-B-open.png)

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 6장에 기록했다. 서비스 미적용.

### 2026-12-25 · 고객 등록 · round-95 입력 확인 및 등록 진행 B·B·B 확정

- [희망 금액 다시 선택 B안](design-mockups/customer-registration/confirmed/reselect-95-B.png) — 기존 금액을 유지하고 오른쪽 값 칸을 연분홍으로 강조한다. 금액 아래에 빨간 느낌표와 ‘다시 선택 필요’를 표시한다. 왼쪽 항목명은 흰 바탕을 유지한다.
- [중복 고객 등록 안내 B안](design-mockups/customer-registration/confirmed/duplicate-95-B.png) — 고객등록하기를 눌렀을 때 동일한 전화번호가 있으면 공유 범위 선택 전에 멈춘다. 흐린 남색 배경 중앙에 노란 느낌표와 ‘같은 전화번호로 이미 등록된 고객이 있습니다.’를 표시한다. 흰색 확인 버튼을 누르면 입력 내용 확인 화면으로 돌아간다.
- [고객 등록 진행 중 B안](design-mockups/customer-registration/confirmed/saving-95-B.png) — 공유 범위 선택 창과 선택한 칸의 강조를 유지한다. 남색 등록 버튼에 흰색 원형 진행 표시와 ‘등록 중...’ 문구를 함께 둔다. 저장 중에는 선택 변경, 닫기, 취소와 중복 제출을 막는다.

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 3장에 기록했다. 서비스 미적용.

### 2026-12-25 · 매물 등록 · round-96 B·B·B 확정

매물리스트 → 매물 등록(`/properties/new`) → 직접 입력. 첫 화면, 1/8 거래종류, 2/8 매물 유형 모두 B안이다. 고객 등록의 C형 첫 화면, F1 거래종류, B형 매물 유형을 기준으로 한다. AI 비서를 우측 상단에 띄우고 카드는 비서 아래에 둔다. 직접 입력의 이전·다음·취소는 하단 탭 위에 고정한다. 방 수·화장실 수·평형은 round-97에서 정했다.

- [입력 방법 선택 B안](design-mockups/property-registration/confirmed/method-96-B.png) — 직접 입력·대화로 입력·메시지로 입력·사진으로 입력을 2×2로 배치하고 직접 입력 카드를 진한 파랑으로 강조한다.
- [1/8 거래종류 B안](design-mockups/property-registration/confirmed/deal-96-B.png) — ‘어떤 거래인가요?’ 아래에 매매·전세·월세 순으로 아이콘과 거래명을 카드 가운데에 정렬한다. 선택 후 한 줄로 접고 다시 누르면 펼친다.
- [2/8 매물 유형 B안](design-mockups/property-registration/confirmed/type-96-B.png) · [매매 9개](design-mockups/property-registration/confirmed/sale-96-B.png) — ‘어떤 매물인가요?’ 아래에 전세·월세 7개는 4+3으로, 토지와 건물을 포함한 매매 9개는 3×3으로 표시한다.

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 4장에 기록했다. 서비스 미적용.

### 2026-12-25 · 매물 등록 · round-97 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트의 2/8 단계다. 방 수·화장실 수·평형 모두 B안으로 정했다. 입력 중인 항목에는 빨간 세로 표시를 붙인다. 선택한 값은 진한 파랑(#284C91)과 흰 체크로 표시하고 다시 누르면 수정할 수 있다.

- [방 수](design-mockups/property-registration/confirmed/rooms-97-B.png) · [방 수 다시 선택](design-mockups/property-registration/confirmed/rooms-open-97-B.png) — 1~6개를 3열 2행으로 놓고 각 숫자 위에 방 구획 그림을 표시한다.
- [화장실 수](design-mockups/property-registration/confirmed/baths-97-B.png) · [화장실 수 다시 선택](design-mockups/property-registration/confirmed/baths-open-97-B.png) — 샤워기 아이콘 아래 1~6개를 3열 2행으로 표시한다. 선택한 방 수와 화장실 수는 나란히 접는다.
- [평형](design-mockups/property-registration/confirmed/area-97-B.png) · [빈칸](design-mockups/property-registration/confirmed/empty-97-B.png) · [완료](design-mockups/property-registration/confirmed/done-97-B.png) · [㎡ 입력](design-mockups/property-registration/confirmed/reverse-97-B.png) — 고객 등록 S5를 따른다. 흰색 입력칸의 포커스는 남색 단일선 2px, 자동 환산 칸은 회색 화살표로 표시한다. 25평 → 82.64㎡, 99.17㎡ → 30평 양방향 환산 후 두 칸을 파란색으로 표시한다.

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 8장에 기록했다. 서비스 미적용.

### 2026-12-25 · 매물 등록 · round-98 B·B·B 확정

매물 등록 → 직접 입력 → 아파트 → 3/8 거래 금액. 매매·전세·월세 모두 B안이다. 고객 등록 D4의 전폭 입력칸과 항목별 구분선을 유지한다. 금액은 단일 값이며 범위 선택이 없다. 현재 입력 라벨에 빨간 세로 표시, 흰 입력칸에 남색 단일 테두리, 완료 시 진한 파랑과 흰 체크를 쓴다.

- [매매가](design-mockups/property-registration/confirmed/sale-98-B.png) · [매매 완료](design-mockups/property-registration/confirmed/sale-done-98-B.png) — 만원 단위로 매매가를 입력하면 라벨 오른쪽에 억·만원으로 환산한 금액을 표시한다.
- [전세](design-mockups/property-registration/confirmed/jeonse-98-B.png) · [전세 완료](design-mockups/property-registration/confirmed/jeonse-done-98-B.png) — 보증금 → 관리비 순서로 입력한다. 관리비가 양수일 때만 포함 항목을 4+3으로 보여 준다.
- [월세](design-mockups/property-registration/confirmed/monthly-98-B.png) · [월세 완료](design-mockups/property-registration/confirmed/monthly-done-98-B.png) · [무보증·관리비 0원](design-mockups/property-registration/confirmed/zero-98-B.png) — 보증금 → 월세 → 관리비 순서다. 보증금에 직접 입력한 0과 미입력을 구별한다. 관리비가 0이면 포함 항목을 숨긴다.

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 7장에 기록했다. 서비스 미적용.

### 2026-12-25 · 매물 등록 · round-99 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트 → 4/8 매물 주소. 주소 입력·구 선택·동 선택을 모두 B안으로 정했다. 고객 등록 round-16에서 확정한 C형 한 줄 카드와 B형 선택창을 기준으로 한다. 구와 동을 각각 한 곳만 선택한다.

- [매물 주소](design-mockups/property-registration/confirmed/address-99-B.png) · [주소 선택 후](design-mockups/property-registration/confirmed/selected-99-B.png) — 왼쪽에 매물 주소와 도로명 주소 사용불가 안내, 오른쪽에 지도 아이콘과 선택 버튼을 둔다. 선택 후 진한 파랑과 흰 체크를 표시한다. 본번과 부번은 나란히 배치하고 아래에 원터치네비 안내를 둔다.
- [구 선택](design-mockups/property-registration/confirmed/gu-99-B.png) · [구 다시 선택](design-mockups/property-registration/confirmed/gu-reopen-99-B.png) — 가운데에 서울 25개 구를 둥근 버튼 4열로 표시한다. 작은 화면은 3열과 내부 스크롤을 사용한다. 하단에 닫기를 둔다.
- [동 선택](design-mockups/property-registration/confirmed/dong-99-B.png) · [동 다시 선택](design-mockups/property-registration/confirmed/dong-reopen-99-B.png) — 강동구 예시는 3열이다. 동을 누르면 즉시 반영하고 취소하면 구 선택으로 돌아간다. 다시 열면 기존 선택에 진한 파랑과 흰 체크를 표시한다.

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 6장에 기록했다. 서비스 미적용.

### 2026-12-25 · 매물 등록 · round-100 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트. 4/8 상세 주소, 5/8 입주 가능일 카드와 기간 달력을 모두 B안으로 확정했다. 앞서 선택한 round-99 주소 카드·구 선택·동 선택을 유지한다. 입주 가능일은 고객 등록 round-17 A형 카드와 B형 달력이 기준이다.

- [4/8 상세 주소](design-mockups/property-registration/confirmed/unit-100-B.png) · [건물명 없음 기본 상태](design-mockups/property-registration/confirmed/empty-100-B.png) · [동 없음·지하](design-mockups/property-registration/confirmed/none-100-B.png) — 지번의 본번 입력 뒤 건물명 → 동·호 순으로 표시한다. 건물명 없음이 기본이며 없음·동 없음·지하는 스위치로 표시한다. 동과 호는 나란히 두고 입력 중인 칸에는 남색 단일 테두리, 완료한 칸에는 진한 파랑과 흰 체크를 쓴다.
- [5/8 입주 가능일](design-mockups/property-registration/confirmed/move-100-B.png) · [단일 날짜](design-mockups/property-registration/confirmed/single-100-B.png) — 협의가능·단일·공실을 한 줄의 스위치로 두고 아래에 달력 아이콘과 기간 또는 단일 날짜 선택 버튼을 둔다.
- [기간 달력](design-mockups/property-registration/confirmed/calendar-100-B.png) — 시작일과 종료일을 각 칸 중앙에 표시한다. 양 끝 날짜는 남색 원, 그 사이는 연한 파란색으로 연결한다. 하단에 이전과 선택 완료를 둔다.

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 6장에 기록했다. 서비스 미적용.

### 2026-12-25 · 매물 등록 · round-101 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트 → 6/8 조건. 대출·전세보증보험·주차, 주차비, 옵션을 모두 B안으로 확정했다. 고객 등록 round-19 C형의 아이콘과 둥근 버튼, 진한 파랑과 흰 체크를 유지하고 매물의 선택지와 표시 순서를 따른다. 아파트는 엘리베이터 질문을 생략한다.

- [대출·전세보증보험·주차](design-mockups/property-registration/confirmed/basic-101-B.png) · [대출 선택 전](design-mockups/property-registration/confirmed/first-101-B.png) · [전세보증보험 선택 전](design-mockups/property-registration/confirmed/insurance-101-B.png) — 순서대로 열리는 각 질문 아래에 가능·불가를 나란히 배치한다. 현재 항목은 빨간 세로선과 남색 테두리로 구분한다.
- [주차비 입력](design-mockups/property-registration/confirmed/fee-101-B.png) · [관리비 포함](design-mockups/property-registration/confirmed/included-101-B.png) — 주차 가능 시 주차비 항목 오른쪽에 관리비 포함 스위치를 둔다. 별도 금액 입력칸은 만원 단위이며 포함을 켜면 관리비 포함으로 표시한다.
- [옵션 복수 선택](design-mockups/property-registration/confirmed/options-101-B.png) · [옵션 펼침](design-mockups/property-registration/confirmed/expand-101-B.png) — 있음·없음에서 있음을 고르면 에어컨·냉장고·세탁기·인덕션·가스레인지가 순서대로 열린다. 고객 등록과 동일한 둥근 텍스트 버튼을 사용한다. 선택한 옵션은 진한 파랑과 흰 체크로 구분한다.

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 7장에 기록했다. 서비스 미적용.

### 2026-12-25 · 매물 등록 · round-102 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트 → 7/8 연락처. 직접 연락처 선택, 두 번째 전화번호, 협력 부동산 매물을 모두 B안으로 확정했다. 안내 문구는 “임차인 또는 임대인을 선택해 주세요.”로 짧게 바꿨다. 고객 등록 round-20 B형의 아이콘과 가운데 정렬된 둥근 입력칸을 유지한다.

- [연락처 선택](design-mockups/property-registration/confirmed/role-102-B.png) · [첫 번호 입력 중](design-mockups/property-registration/confirmed/first-102-B.png) — 협력 부동산 매물 스위치 아래에 임차인·임대인 버튼을 나란히 둔다. 한쪽의 번호를 입력하면 다른 역할 선택을 잠근다.
- [추가 연락처](design-mockups/property-registration/confirmed/phones-102-B.png) · [두 번호 입력 완료](design-mockups/property-registration/confirmed/done-102-B.png) — 첫 전화번호를 입력하고 다음을 누르면 다른 쪽 전화번호가 열린다. 두 번째 번호는 건너뛸 수 있다. 입력 완료 칸은 진한 파랑과 흰 체크로 표시한다.
- [협력 부동산 선택](design-mockups/property-registration/confirmed/agencyEmpty-102-B.png) · [협력 부동산 연락처](design-mockups/property-registration/confirmed/agency-102-B.png) · [입력 완료](design-mockups/property-registration/confirmed/agencyDone-102-B.png) — 스위치를 켜면 상호명 → 소속 지역(동) → 연락처를 한 칸씩 세로로 표시한다. 상호명과 연락처만 필수다.

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 7장에 기록했다. 서비스 미적용.

### 2026-12-25 · 매물 등록 · round-103 B·B·B 확정

매물 등록 → 직접 입력 → 전세 → 아파트. 8/8 추가내용과 입력 내용 확인(직접 연락처·협력 부동산)을 모두 B안으로 확정했다. 고객 등록의 round-21 B형과 E2-1·F2 화이트, 미입력 B형을 기준으로 한다. 매물등록하기 이후의 모달은 별도로 검토한다.

- [8/8 추가내용](design-mockups/property-registration/confirmed/memo-103-B.png) · [추가내용 입력 전](design-mockups/property-registration/confirmed/empty-103-B.png) · [작성 중](design-mockups/property-registration/confirmed/typing-103-B.png) — 편집 아이콘과 왼쪽 정렬된 둥근 메모칸을 쓴다. 입력을 마치면 남색 배경에 흰 글자와 체크를 표시한다. 하단은 이전 → 입력 내용 확인 → 취소 순서다.
- [입력 내용 확인 · 직접 연락처](design-mockups/property-registration/confirmed/review-103-B.png) — 상단 AI 비서 아래 흰색 왼쪽 열과 파란 아이콘, 오른쪽 연필을 유지한다. 입력한 순서대로 매물 정보, 조건, 연락처·추가내용을 구분한다. 가능과 선택 옵션은 남색 체크 버튼으로 표시한다. 임차인·임대인 라벨 옆에 각각 전화번호를 표시한다. 하단 탭 위에 매물등록하기와 취소를 고정한다.
- [입력 내용 확인 · 협력 부동산](design-mockups/property-registration/confirmed/partner-103-B.png) — 협력 부동산 행의 첫 줄에 상호명과 옅은 파란 지역 라벨, 그 아래에 전화번호를 표시한다. 선택 사항인 추가내용을 비우면 회색 미입력 배지를 표시한다.

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 5장에 기록했다. 서비스 미적용.

### 2026-12-25 · 매물 등록 · round-104 B·B·B 확정

매물 등록 → 직접 입력 → 전세 아파트 → 입력 내용 확인 → 매물등록하기. 중복 매물 안내, 공유 범위 선택, 등록 완료를 B·B·B로 확정했다. 매물 등록의 세 화면에 한정하며 다른 업무의 모달은 별도 시안으로 검토한다.

- [중복 매물 안내](design-mockups/property-registration/confirmed/duplicate-104-B.png) — 같은 주소와 호실의 매물이 있을 때만 표시한다. 반투명 남색 배경 중앙에 연노랑 느낌표, “같은 주소와 호실의 매물이 있습니다.”와 굵은 “그래도 저장할까요?”를 둔다. 왼쪽 취소는 테두리, 오른쪽 그래도 저장은 흰 바탕이다. 취소하면 확인 화면으로 돌아가고 그래도 저장은 공유 범위 선택으로 이어진다.
- [공유 선택 전](design-mockups/property-registration/confirmed/off-104-B.png) · [팀만 선택](design-mockups/property-registration/confirmed/share-104-B.png) · [협업업체만 선택](design-mockups/property-registration/confirmed/network-104-B.png) · [두 곳 선택](design-mockups/property-registration/confirmed/both-104-B.png) · [등록 중](design-mockups/property-registration/confirmed/saving-104-B.png) — 고객 등록 C형의 남색 제목줄, 아이콘과 구분선을 유지한다. 처음에는 두 스위치 모두 꺼져 있고 팀이 없으면 팀 항목을 숨긴다. 켠 행에만 B형의 옅은 파란 배경과 2px 남색 테두리를 적용한다. 등록 중에는 스위치와 버튼을 잠그고 등록 버튼 안에 원형 진행 표시를 둔다.
- [등록 완료](design-mockups/property-registration/confirmed/complete-104-B.png) — 고객 등록 K형과 같은 중앙 민트색 원형 체크와 흰색 “등록이 완료되었습니다” 문구를 사용한다. 1.6초 후 닫히고 저장한 공유 상태에 맞는 매물 목록으로 이동한다.

[인수인계](DESIGN_APP_HANDOFF.md)와 전체 화면 원본 7장에 기록했다. 서비스 미적용.

## 2026-12-25 · 매물 등록 · round-106 B·B·B 선택

매물 등록 → 직접 입력 → 전세 아파트 → 입력 내용 확인 → 연필로 수정. 수정 단계 표기와 취소·수정 완료 1대 2 배치를 적용한다. 105차 세 화면은 119차에서 B·B·B로 확정했다.

- [4/8 주소 수정 B](design-mockups/property-registration/confirmed/edit-address-106-B.png) · [구](design-mockups/property-registration/confirmed/edit-gu-106-B.png) · [동](design-mockups/property-registration/confirmed/edit-dong-106-B.png) · [호수](design-mockups/property-registration/confirmed/edit-unit-106-B.png)
- [5/8 입주 가능일 수정 B 우측 정렬](design-mockups/property-registration/confirmed/edit-move-106-B-right.png) · [단일 선택](design-mockups/property-registration/confirmed/edit-single-106-B-right.png) — 협의가능 → 공실 → 단일 순서로 오른쪽에 모은다. 항목 간격 14px, 350px 미만 11px. 터치 높이 44px 유지. 우측 정렬 ②를 확정했다.
- [6/8 조건 수정 B](design-mockups/property-registration/confirmed/edit-conditions-106-B.png) · [옵션 변경](design-mockups/property-registration/confirmed/edit-options-106-B.png)

다른 화면의 선택은 유지한다. 서비스 미적용.

## 2026-12-25 · 매물 등록 · round-107 B·B·B 확정

매물 등록 → 직접 입력 → 전세 아파트 → 입력 내용 확인 → 연필로 수정. 106차의 수정 단계와 취소·수정 완료 1대 2 배치를 유지한다.

- [7/8 연락처 수정](design-mockups/property-registration/confirmed/edit-contact-107-B.png) · [번호 편집 중](design-mockups/property-registration/confirmed/edit-phone-107-B.png) · [협력 부동산](design-mockups/property-registration/confirmed/edit-partner-107-B.png) — 역할과 전화번호는 102차의 순서와 가운데 정렬을 유지한다.
- [8/8 추가내용 수정](design-mockups/property-registration/confirmed/edit-memo-107-B.png) · [입력 중](design-mockups/property-registration/confirmed/edit-typing-107-B.png) · [빈 메모](design-mockups/property-registration/confirmed/edit-empty-107-B.png) — 본문은 왼쪽 정렬, 입력 중에는 흰색 바탕, 완료 시 남색 바탕에 흰 글자를 쓴다.
- [연락처 미입력 안내](design-mockups/property-registration/confirmed/edit-missing-107-B.png) · [확인 후](design-mockups/property-registration/confirmed/edit-after-107-B.png) — 직접 연락처를 모두 지우고 수정 완료를 누르면 노란 느낌표와 ‘연락처 칸 입력은 필수입니다.’, 흰 확인 버튼을 중앙에 둔다. 닫으면 빈칸이 빨간 테두리로 표시된다. 한쪽 번호만 완성해도 된다.

## 2026-12-25 · 매물 등록 · 108차 B·B·B 확정

- [등록 취소 확인](design-mockups/property-registration/confirmed/cancel-108-B.png) — 화면 전체를 어둡게 처리하고 노란 느낌표와 흰색 ‘계속 입력’ 버튼을 강조한다. 오른쪽에 ‘등록 취소’를 둔다.
- [마이크 사용 확인](design-mockups/property-registration/confirmed/mic-108-B.png) — 민트색 마이크를 중앙에 배치한다. 30일간 다시 묻지 않는다는 안내와 허용 안 함·허용을 유지한다.
- [1/8 거래종류](design-mockups/property-registration/confirmed/talk-108-B.png) — 회색 예시 아래 넓은 주황색 파형과 ‘듣는 중…’을 표시한다. [말하기 전](design-mockups/property-registration/confirmed/ready-108-B.png)과 [인식 중](design-mockups/property-registration/confirmed/sample-108-B.png)도 함께 보관한다. 인식한 답은 같은 자리에서 파란색으로 표시한다.

다음 시안은 매물 등록 → 대화로 입력 → 2/8 매물유형, 방 수·화장실 수, 평형 순으로 진행한다. 서비스 미적용.

## 2026-12-25 · 매물 등록 · 109차 B·B·B 확정

매물 등록 → 대화로 입력 → 2/8 ‘어떤 매물인가요?’에서 현재 질문만 보여 준다. 기존 108차의 넓은 파형과 하단 버튼 배치를 유지한다.

- [매물유형](design-mockups/property-registration/confirmed/talk-type-109-B.png) — 매매 유형 9개를 한 줄에 3개씩 왼쪽 정렬로 표시한다. [아파트 인식 중](design-mockups/property-registration/confirmed/talk-type-sample-109-B.png)
- [방 수와 화장실 수](design-mockups/property-registration/confirmed/talk-rooms-109-B.png) — ‘방 3개 화장실 1개’와 ‘또는 방3 화1’ 두 줄을 왼쪽 정렬로 표시한다. [방 3개와 화장실 2개 인식 중](design-mockups/property-registration/confirmed/talk-rooms-sample-109-B.png)
- [평형](design-mockups/property-registration/confirmed/talk-area-109-B.png) — 평형 아래 ‘예) 25 또는 25평’을 한 줄에 표시한다. [32평 인식 중](design-mockups/property-registration/confirmed/talk-area-sample-109-B.png)

세 화면 모두 인식한 값은 회색 예시 자리에서 파란색으로 표시한다. 다음 시안은 3/8 거래가액과 4/8 주소지, 나머지 주소다. 서비스 미적용.

## 2026-12-25 · 매물 등록 · 110차 B·B·B 확정

매물 등록 → 대화로 입력에서 숫자와 주소를 회색 예시로 한 줄에 표시한다. 예시가 있던 자리에서 인식 결과를 파란색으로 보여 준다.

- 3/8 거래가액 B — [매매](design-mockups/property-registration/confirmed/talk-money-110-B.png) · [매매 인식](design-mockups/property-registration/confirmed/talk-money-sample-110-B.png) · [전세](design-mockups/property-registration/confirmed/talk-deposit-110-B.png) · [전세 인식](design-mockups/property-registration/confirmed/talk-deposit-sample-110-B.png) · [월세](design-mockups/property-registration/confirmed/talk-rent-110-B.png) · [월세 인식](design-mockups/property-registration/confirmed/talk-rent-sample-110-B.png)
- 4/8 [주소지 B](design-mockups/property-registration/confirmed/talk-address-110-B.png) — 구와 동, 지번을 순서대로 표시한다. [주소 인식](design-mockups/property-registration/confirmed/talk-address-sample-110-B.png)
- 4/8 [나머지 주소 B](design-mockups/property-registration/confirmed/talk-unit-110-B.png) — 동과 호수를 표시한다. [동·호수 인식](design-mockups/property-registration/confirmed/talk-unit-sample-110-B.png) 후 건너뛰기가 다음으로 바뀐다.

다음 작업은 5/8 날짜와 6/8 조건 질문이다. 서비스 미적용.

## 2026-12-25 · 매물 등록 · 111차 B·B·B 확정

매물 등록 → 대화로 입력 → 전세 아파트. 예시를 좌우로 나누고 가운데에 옅은 세로선을 넣는다. 음성 파형과 하단 조작부를 그대로 유지한다.

- 5/8 [입주 가능일 B](design-mockups/property-registration/confirmed/talk-dates-111-B.png) — 왼쪽은 단일 날짜, 오른쪽은 기간이다. [단일](design-mockups/property-registration/confirmed/talk-single-111-B.png) 또는 [기간](design-mockups/property-registration/confirmed/talk-range-111-B.png)을 인식하면 예시 자리에 답을 표시한다.
- 6/8 [대출 B](design-mockups/property-registration/confirmed/talk-loan-111-B.png) — 대출 가능과 대출 불가를 좌우로 표시한다.
- 6/8 [보증보험 B](design-mockups/property-registration/confirmed/talk-insurance-111-B.png) — 보증보험 가능과 보증보험 불가를 좌우로 표시한다. 아파트 전세 및 보증금이 있는 월세에서 표시한다.

다음 시안은 전세 아파트의 주차, 옵션, 연락처 역할 선택이다. 서비스 미적용.

## 2026-12-25 · 매물 등록 · 112차 B·B·B 확정

매물 등록 → 대화로 입력. 주차와 옵션은 읽는 예시임을 알 수 있도록 세로선으로 나누고 연락처는 직접 누를 수 있는 둥근 버튼으로 표시한다.

- 6/8 [주차 B](design-mockups/property-registration/confirmed/talk-parking-112-B.png) — 주차 가능과 주차 불가를 좌우에 표시한다.
- 6/8 [옵션 B](design-mockups/property-registration/confirmed/talk-options-112-B.png) — 왼쪽에 에어컨, 세탁기 예시를, 오른쪽에 옵션 없음을 표시한다.
- 7/8 [연락처 선택 B](design-mockups/property-registration/confirmed/talk-role-112-B.png) — 전세와 월세는 임차인·임대인, [매매 B](design-mockups/property-registration/confirmed/talk-sale-112-B.png)는 임차인·매도인을 표시한다. 역할을 말하거나 선택할 수 있다.

다음 검토는 역할 선택 후 전화번호 입력부터 진행한다. 서비스 미적용.

## 2026-12-25 · 매물 등록 · 113차 ① 수정 B 확정

대화로 입력 7/8에서 먼저 선택한 사람부터 차례로 묻는다. 첫 번호를 저장하기 전에는 지금 바꿀 대상을 둥근 버튼에 표시한다. 누르면 선택 화면을 다시 거치지 않고 해당 번호 입력으로 바로 이동한다. 전환만으로 번호를 건너뛴 것으로 처리하지 않는다.

- 임차인 번호 입력 중에는 [전월세](design-mockups/property-registration/confirmed/talk-first-113-B.png)에서 ‘임대인으로 변경’, [매매](design-mockups/property-registration/confirmed/talk-saleFirst-113-B.png)에서 ‘매도인으로 변경’을 표시한다.
- [임대인](design-mockups/property-registration/confirmed/talk-owner-113-B.png)이나 [매도인](design-mockups/property-registration/confirmed/talk-saleOwner-113-B.png) 번호 입력 중에는 ‘임차인으로 변경’을 표시한다.
- [첫 번호 인식 중](design-mockups/property-registration/confirmed/talk-number-113-B.png)에는 버튼을 유지하고 한 번호를 저장하면 숨긴다. 연락처는 한 개 이상 필요하다.

앞선 ①의 문구와 선택 대기 상태를 이 기록으로 갱신한다. 113차 ② 두 번째 번호와 ③ 추가내용은 선택 대기다. 서비스 미적용.

## 2026-12-25 · 매물 등록 · 114차 ③ 수정 B 확정

매물 등록 → 대화로 입력 → 8/8 추가내용. 전세·월세·매매 공통으로 음성 입력이 멈추고 추가할 내용이 없을 때의 화면이다. [확정 화면](design-mockups/property-registration/confirmed/talk-empty-114-B.png)과 [선택 항목 및 실행 버튼 기준](UI_GUIDELINES.md#선택한-항목과-실행-버튼-구분)을 따른다.

> 추가할 내용이 없으면<br>
> 아래 버튼을 눌러 주세요.

‘추가내용 없음’은 남색 직사각형 실행 버튼이다. 누르면 등록 전 입력 내용 확인으로 이어진다. ‘말하기’로 내용을 추가할 수 있다. 버튼 위 안내의 첫 줄만 고쳤고 질문, 항목명, 버튼명과 하단 조작부는 유지했다.

[320px](design-mockups/property-registration/confirmed/talk-empty-114-B-320.png) · [360px](design-mockups/property-registration/confirmed/talk-empty-114-B-360.png) · [390px](design-mockups/property-registration/confirmed/talk-empty-114-B.png) · [430px](design-mockups/property-registration/confirmed/talk-empty-114-B-430.png)

이 결정은 앞선 114차 ③ 제안을 대체한다. 서비스 미적용.

## 2026-12-25 · 매물 등록 · 114차 ① 연락처 안내 최종 B 확정

대화로 입력 → 7/8 연락처. [전세·월세와 매매](design-mockups/property-registration/confirmed/talk-contact-114-B.png) 모두 ‘연락처를 알려주세요’ 바로 아래에 공통 안내를 둔다. 두 번호를 모두 건너뛴 경우에만 표시한다. 한 번호가 있으면 나머지 번호는 건너뛸 수 있다.

- 전세·월세 — 임차인과 임대인 중 최소 한 명의 전화번호는 입력해야 합니다.
- 매매 — 임차인과 매도인 중 최소 한 명의 전화번호는 입력해야 합니다.

오른쪽 수정안을 최종 선택했다. 박스 높이는 42px, 글자는 15px다. 제목과 박스 간격은 이전 42px 시안보다 12px 좁혔다. 320 × 568에서는 14px 글자와 5px 간격 축소를 적용한다. 경고 아래와 전화번호 영역 아래에 분리선을 각각 둔다.

[마이크 상태 비교](design-mockups/property-registration/confirmed/talk-contact-state-114-B.png) · [대기 화면](design-mockups/property-registration/confirmed/talk-contact-idle-114-B.png). 대기 중에는 마이크 아이콘과 ‘말하기’를, 음성 인식 중에는 주황색 파형, 마이크 아이콘, ‘듣는 중…’과 정지 버튼을 표시한다. 이 기록은 앞선 경고 위치·크기·마이크 표시 검토 기록을 대체한다.

| 번호 입력 대상 | 상태 | 기본 | 소형 | 360px | 430px |
| --- | --- | --- | --- | --- | --- |
| 전세·월세 · 임대인 | 인식 중 | [390px](design-mockups/property-registration/confirmed/talk-contact-missing-114-B-mic.png) | [320px](design-mockups/property-registration/confirmed/talk-contact-missing-114-B-mic-320.png) | [360px](design-mockups/property-registration/confirmed/talk-contact-missing-114-B-mic-360.png) | [430px](design-mockups/property-registration/confirmed/talk-contact-missing-114-B-mic-430.png) |
| 전세·월세 · 임대인 | 대기 | [390px](design-mockups/property-registration/confirmed/talk-contact-missing-114-B.png) | [320px](design-mockups/property-registration/confirmed/talk-contact-missing-114-B-320.png) | [360px](design-mockups/property-registration/confirmed/talk-contact-missing-114-B-360.png) | [430px](design-mockups/property-registration/confirmed/talk-contact-missing-114-B-430.png) |
| 전세·월세 · 임차인 | 인식 중 | [390px](design-mockups/property-registration/confirmed/talk-contact-renter-114-B-mic.png) | [320px](design-mockups/property-registration/confirmed/talk-contact-renter-114-B-mic-320.png) | [360px](design-mockups/property-registration/confirmed/talk-contact-renter-114-B-mic-360.png) | [430px](design-mockups/property-registration/confirmed/talk-contact-renter-114-B-mic-430.png) |
| 전세·월세 · 임차인 | 대기 | [390px](design-mockups/property-registration/confirmed/talk-contact-renter-114-B.png) | [320px](design-mockups/property-registration/confirmed/talk-contact-renter-114-B-320.png) | [360px](design-mockups/property-registration/confirmed/talk-contact-renter-114-B-360.png) | [430px](design-mockups/property-registration/confirmed/talk-contact-renter-114-B-430.png) |
| 매매 · 매도인 | 인식 중 | [390px](design-mockups/property-registration/confirmed/talk-contact-sale-114-B-mic.png) | [320px](design-mockups/property-registration/confirmed/talk-contact-sale-114-B-mic-320.png) | [360px](design-mockups/property-registration/confirmed/talk-contact-sale-114-B-mic-360.png) | [430px](design-mockups/property-registration/confirmed/talk-contact-sale-114-B-mic-430.png) |
| 매매 · 매도인 | 대기 | [390px](design-mockups/property-registration/confirmed/talk-contact-sale-114-B.png) | [320px](design-mockups/property-registration/confirmed/talk-contact-sale-114-B-320.png) | [360px](design-mockups/property-registration/confirmed/talk-contact-sale-114-B-360.png) | [430px](design-mockups/property-registration/confirmed/talk-contact-sale-114-B-430.png) |
| 매매 · 임차인 | 인식 중 | [390px](design-mockups/property-registration/confirmed/talk-contact-tenant-114-B-mic.png) | [320px](design-mockups/property-registration/confirmed/talk-contact-tenant-114-B-mic-320.png) | [360px](design-mockups/property-registration/confirmed/talk-contact-tenant-114-B-mic-360.png) | [430px](design-mockups/property-registration/confirmed/talk-contact-tenant-114-B-mic-430.png) |
| 매매 · 임차인 | 대기 | [390px](design-mockups/property-registration/confirmed/talk-contact-tenant-114-B.png) | [320px](design-mockups/property-registration/confirmed/talk-contact-tenant-114-B-320.png) | [360px](design-mockups/property-registration/confirmed/talk-contact-tenant-114-B-360.png) | [430px](design-mockups/property-registration/confirmed/talk-contact-tenant-114-B-430.png) |

114차 ③ 추가내용 없음은 기존 수정 B를 유지한다. 115차의 선택 결과는 아래 확정 기록을 따른다. 서비스 미적용.

## 2026-12-25 · 매물 등록 · 대화로 입력 · 115차 B·B·B·B 확정

①~④ 모두 마이크 표시를 보완한 115차 최종 비교본의 B안을 선택했다. 앞선 113차 ②·③ 및 114차 ② 대기 기록을 대체한다.

1. 7/8 두 번째 번호를 물을 때 먼저 입력한 번호는 연한 파란색 줄에 체크와 함께 표시한다. 임차인부터 입력했다면 전세·월세는 임대인, 매매는 매도인 번호를 묻는다. 반대 순서로도 입력할 수 있다. 한 명의 번호가 있으면 다른 쪽은 생략할 수 있다.
2. 8/8 추가내용은 두 줄 가운데 정렬로 표시한다. 인식한 문장을 예시 자리에 파란색으로 보여 준다. 듣는 동안 파형, 마이크 아이콘, 듣는 중 표시와 정지 버튼을 유지한다.
3. 입력을 마치면 ‘정지’ 자리에 오른쪽 화살표가 있는 남색 직사각형 ‘입력 내용 확인’ 버튼을 둔다. 누르면 등록 전 검토 화면으로 이동한다.
4. 마이크 연결 실패 시 제목 아래 42px 안내 박스를 두고 직사각형 ‘직접 입력으로 이어가기’와 ‘말하기’를 제공한다. 이미 입력한 내용이 있는 경우 직접 입력으로 전환해도 내용을 유지한다.

| 화면 | 기본 | 소형 | 360px | 430px |
| --- | --- | --- | --- | --- |
| ① 전세·월세 · 임대인 번호 | [390px](design-mockups/property-registration/confirmed/talk-second-115-B.png) | [320px](design-mockups/property-registration/confirmed/talk-second-115-B-320.png) | [360px](design-mockups/property-registration/confirmed/talk-second-115-B-360.png) | [430px](design-mockups/property-registration/confirmed/talk-second-115-B-430.png) |
| ① 매매 · 매도인 번호 | [390px](design-mockups/property-registration/confirmed/talk-seller-115-B.png) | [320px](design-mockups/property-registration/confirmed/talk-seller-115-B-320.png) | [360px](design-mockups/property-registration/confirmed/talk-seller-115-B-360.png) | [430px](design-mockups/property-registration/confirmed/talk-seller-115-B-430.png) |
| ① 임대인부터 입력 · 임차인 번호 | [390px](design-mockups/property-registration/confirmed/talk-reverse-115-B.png) | [320px](design-mockups/property-registration/confirmed/talk-reverse-115-B-320.png) | [360px](design-mockups/property-registration/confirmed/talk-reverse-115-B-360.png) | [430px](design-mockups/property-registration/confirmed/talk-reverse-115-B-430.png) |
| ② 추가내용 예시 | [390px](design-mockups/property-registration/confirmed/talk-memo-115-B.png) | [320px](design-mockups/property-registration/confirmed/talk-memo-115-B-320.png) | [360px](design-mockups/property-registration/confirmed/talk-memo-115-B-360.png) | [430px](design-mockups/property-registration/confirmed/talk-memo-115-B-430.png) |
| ② 추가내용 인식 중 | [390px](design-mockups/property-registration/confirmed/talk-note-115-B.png) | [320px](design-mockups/property-registration/confirmed/talk-note-115-B-320.png) | [360px](design-mockups/property-registration/confirmed/talk-note-115-B-360.png) | [430px](design-mockups/property-registration/confirmed/talk-note-115-B-430.png) |
| ③ 입력 내용 확인 | [390px](design-mockups/property-registration/confirmed/talk-review-115-B.png) | [320px](design-mockups/property-registration/confirmed/talk-review-115-B-320.png) | [360px](design-mockups/property-registration/confirmed/talk-review-115-B-360.png) | [430px](design-mockups/property-registration/confirmed/talk-review-115-B-430.png) |
| ④ 마이크 연결 실패 | [390px](design-mockups/property-registration/confirmed/talk-failure-115-B.png) | [320px](design-mockups/property-registration/confirmed/talk-failure-115-B-320.png) | [360px](design-mockups/property-registration/confirmed/talk-failure-115-B-360.png) | [430px](design-mockups/property-registration/confirmed/talk-failure-115-B-430.png) |

다음은 매물등록 양식 미리보기, 메시지로 입력, AI 분석 중 화면이다. 실제 서비스에는 적용하지 않았다.

## 2026-12-25 · 매물 등록 · 116차 C·B·A 확정

매물리스트 → 매물 등록. 거래 유형을 고르기 전의 공통 화면이다. 116차 비교의 선택 대기 상태를 아래 결정으로 갱신한다.

1. 양식 미리보기 C. 항목명과 회색 예시를 흰 카드에 표시한다. [18개 항목과 순서](design-mockups/property-registration/confirmed/property-template-116.txt)는 유지한다. 본문만 스크롤하고 닫기와 복사하기를 하단에 고정한다.
2. 메시지로 입력 B. 가운데 입력창에 말풍선 아이콘과 현재 글자 수를 표시한다. 600자 한도를 유지하고 빈 상태와 공백만 있는 상태에서 반영하기는 비활성화한다.
3. AI 분석 중 A. 흐린 남색 배경의 중앙에 기존 지구본과 분석 안내를 세로로 배치한다. PNG에는 애니메이션 중 한 장면을 담았다.

| 화면 | 기본 | 소형 | 360px | 430px |
| --- | --- | --- | --- | --- |
| ① 양식 처음 · C | [390px](design-mockups/property-registration/confirmed/blank-116-C.png) | [320px](design-mockups/property-registration/confirmed/blank-116-C-320.png) | [360px](design-mockups/property-registration/confirmed/blank-116-C-360.png) | [430px](design-mockups/property-registration/confirmed/blank-116-C-430.png) |
| ① 양식 끝 · C | [390px](design-mockups/property-registration/confirmed/blank-116-C-end.png) | [320px](design-mockups/property-registration/confirmed/blank-116-C-end-320.png) | [360px](design-mockups/property-registration/confirmed/blank-116-C-end-360.png) | [430px](design-mockups/property-registration/confirmed/blank-116-C-end-430.png) |
| ② 109자 입력 · B | [390px](design-mockups/property-registration/confirmed/msg-116-B.png) | [320px](design-mockups/property-registration/confirmed/msg-116-B-320.png) | [360px](design-mockups/property-registration/confirmed/msg-116-B-360.png) | [430px](design-mockups/property-registration/confirmed/msg-116-B-430.png) |
| ② 빈 상태 · B | [390px](design-mockups/property-registration/confirmed/empty-116-B.png) | [320px](design-mockups/property-registration/confirmed/empty-116-B-320.png) | [360px](design-mockups/property-registration/confirmed/empty-116-B-360.png) | [430px](design-mockups/property-registration/confirmed/empty-116-B-430.png) |
| ③ 분석 중 · A | [390px](design-mockups/property-registration/confirmed/busy-116-A.png) | [320px](design-mockups/property-registration/confirmed/busy-116-A-320.png) | [360px](design-mockups/property-registration/confirmed/busy-116-A-360.png) | [430px](design-mockups/property-registration/confirmed/busy-116-A-430.png) |

다음은 사진으로 입력에서의 접근 허용, 기존 입력 삭제 전 확인, 사진 속 글자 인식 실패 안내다. 실제 서비스에는 적용하지 않았다.

## 2026-12-25 · 매물 등록 · 117차 B·B·B 확정

매물 등록 → 사진으로 입력. 아래 결정으로 117차 선택 대기 상태를 갱신한다.

1. 사진 및 카메라 접근 허용 B. 중앙 민트색 카메라 아이콘과 30일 안내, 왼쪽 허용 안 함과 오른쪽 허용.
2. 기존 입력 삭제 전 확인 B. 기존 내용이 있을 때 노란 느낌표를 표시하고 흰색 취소 버튼을 강조한다. 취소하면 내용을 유지한다.
3. 인식 실패 안내 B. 입력 방식 카드 아래에 연분홍 배너를 두고 오류와 후속 안내를 나눈다. 사진 파일 읽기 실패, 글자 인식 실패와 등록 정보 인식 실패의 문구를 구분한다.

| 화면 | 기본 | 소형 | 360px | 430px |
| --- | --- | --- | --- | --- |
| ① 접근 허용 · B | [390px](design-mockups/property-registration/confirmed/permission-117-B.png) | [320px](design-mockups/property-registration/confirmed/permission-117-B-320.png) | [360px](design-mockups/property-registration/confirmed/permission-117-B-360.png) | [430px](design-mockups/property-registration/confirmed/permission-117-B-430.png) |
| ② 삭제 전 확인 · B | [390px](design-mockups/property-registration/confirmed/reset-117-B.png) | [320px](design-mockups/property-registration/confirmed/reset-117-B-320.png) | [360px](design-mockups/property-registration/confirmed/reset-117-B-360.png) | [430px](design-mockups/property-registration/confirmed/reset-117-B-430.png) |
| ③ 글자 인식 실패 · B | [390px](design-mockups/property-registration/confirmed/error-117-B.png) | [320px](design-mockups/property-registration/confirmed/error-117-B-320.png) | [360px](design-mockups/property-registration/confirmed/error-117-B-360.png) | [430px](design-mockups/property-registration/confirmed/error-117-B-430.png) |
| ③ 파일 읽기 실패 · B | [390px](design-mockups/property-registration/confirmed/file-117-B.png) | [320px](design-mockups/property-registration/confirmed/file-117-B-320.png) | [360px](design-mockups/property-registration/confirmed/file-117-B-360.png) | [430px](design-mockups/property-registration/confirmed/file-117-B-430.png) |
| ③ 등록 정보 인식 실패 · B | [390px](design-mockups/property-registration/confirmed/info-117-B.png) | [320px](design-mockups/property-registration/confirmed/info-117-B-320.png) | [360px](design-mockups/property-registration/confirmed/info-117-B-360.png) | [430px](design-mockups/property-registration/confirmed/info-117-B-430.png) |

다음은 입력 내용 확인에서 입력 필요, 확인 필요, 다시 선택 필요 안내다. 실제 서비스에는 적용하지 않았다.

## 2026-12-25 · 매물 등록 · 118차 B·B·B 확정

매물 등록 → 전세 아파트 → 입력 내용 확인. 118차 세 화면 모두 B로 확정했다. 확인할 행의 개수만 제목 아래에 표시하고 모두 처리하면 건수 표시를 숨긴다.

1. 필수 항목 누락 B. 평형이 비어 있으면 값 칸의 연분홍 배경에 빨간 느낌표와 ‘입력 필요’를 표시한다. 선택 사항 누락은 건수에서 제외한다.
2. 금액 확인 B. 인식한 보증금은 유지하고 그 아래에 주황색 느낌표와 ‘확인 필요’를 표시한다.
3. 조건 변경에 따른 재선택 B. 금액과 관리비에 기존 값을 남기고 각각 빨간 느낌표와 ‘다시 선택 필요’를 표시한다. 항목명 바탕은 흰색으로 둔다.

| 화면 | 기본 | 소형 | 360px | 430px |
| --- | --- | --- | --- | --- |
| ① 평형 입력 필요 · B | [390px](design-mockups/property-registration/confirmed/required-118-B.png) | [320px](design-mockups/property-registration/confirmed/required-118-B-320.png) | [360px](design-mockups/property-registration/confirmed/required-118-B-360.png) | [430px](design-mockups/property-registration/confirmed/required-118-B-430.png) |
| ② 금액 확인 필요 · B | [390px](design-mockups/property-registration/confirmed/check-118-B.png) | [320px](design-mockups/property-registration/confirmed/check-118-B-320.png) | [360px](design-mockups/property-registration/confirmed/check-118-B-360.png) | [430px](design-mockups/property-registration/confirmed/check-118-B-430.png) |
| ③ 금액과 관리비 다시 선택 필요 · B | [390px](design-mockups/property-registration/confirmed/reselect-118-B.png) | [320px](design-mockups/property-registration/confirmed/reselect-118-B-320.png) | [360px](design-mockups/property-registration/confirmed/reselect-118-B-360.png) | [430px](design-mockups/property-registration/confirmed/reselect-118-B-430.png) |
| 두 상태 함께 표시 | [390px](design-mockups/property-registration/confirmed/mixed-118-B.png) | [320px](design-mockups/property-registration/confirmed/mixed-118-B-320.png) | [360px](design-mockups/property-registration/confirmed/mixed-118-B-360.png) | [430px](design-mockups/property-registration/confirmed/mixed-118-B-430.png) |
| 모두 확인한 뒤 | [390px](design-mockups/property-registration/confirmed/done-118-B.png) | [320px](design-mockups/property-registration/confirmed/done-118-B-320.png) | [360px](design-mockups/property-registration/confirmed/done-118-B-360.png) | [430px](design-mockups/property-registration/confirmed/done-118-B-430.png) |

320px 스크롤 끝 화면　[① 평형 입력 필요 · B](design-mockups/property-registration/confirmed/required-118-B-320-end.png) · [② 금액 확인 필요 · B](design-mockups/property-registration/confirmed/check-118-B-320-end.png) · [③ 금액과 관리비 다시 선택 필요 · B](design-mockups/property-registration/confirmed/reselect-118-B-320-end.png) · [두 상태 함께 표시](design-mockups/property-registration/confirmed/mixed-118-B-320-end.png) · [모두 확인한 뒤](design-mockups/property-registration/confirmed/done-118-B-320-end.png)

360px와 430px는 비율 조정 참고본이다. 105차에서 선택 대기로 남은 거래종류, 매물 유형, 거래 금액 수정 화면을 119차에서 검토한다. 실제 서비스에는 적용하지 않았다.

## 2026-12-25 · 매물 등록 · 119차 B·B·B 확정 및 105차 선택 완료

매물 등록 → 전세 아파트 → 입력 내용 확인 → 연필로 수정. 105차에서 미확정으로 남았던 세 화면은 119차 사용자 선택 B·B·B로 확정한다. 106~107차의 수정 4~8단계는 그대로 유지한다.

상단 AI 비서 아래에 카드를 배치하고 우측 상단에 ‘수정 1/8’처럼 단계를 표시한다. 하단 탭 위에 ‘취소’와 ‘수정 완료’를 1대 2 비율로 고정한다.

1. 거래종류 B. 전세를 한 번 더 눌러 매매·전세·월세를 펼친다.
2. 매물 유형 B. 아파트 방 3개에서 4개로 수정하는 예시다. 화장실 2개, 25평은 유지한다.
3. 거래 금액 B. 보증금 8억 5천만원에서 8억 7천만원으로 수정하는 예시다. 관리비 15만원과 수도·주차 포함은 유지한다.

| 화면 | 처음 | 편집 중 | 320px 처음 | 320px 끝 |
| --- | --- | --- | --- | --- |
| ① 거래종류 수정 1/8 | [수정 전](design-mockups/property-registration/confirmed/edit-119-deal-B.png) | [수정 중](design-mockups/property-registration/confirmed/edit-119-expand-B.png) | [소형](design-mockups/property-registration/confirmed/edit-119-small-deal-B.png) | 한 화면 |
| ② 매물 유형 수정 2/8 | [수정 전](design-mockups/property-registration/confirmed/edit-119-type-B.png) | [수정 중](design-mockups/property-registration/confirmed/edit-119-rooms-B.png) | [소형](design-mockups/property-registration/confirmed/edit-119-small-type-B.png) | [스크롤 끝](design-mockups/property-registration/confirmed/edit-119-small-type-B-end.png) |
| ③ 거래 금액 수정 3/8 | [수정 전](design-mockups/property-registration/confirmed/edit-119-money-B.png) | [수정 중](design-mockups/property-registration/confirmed/edit-119-amount-B.png) | [소형](design-mockups/property-registration/confirmed/edit-119-small-money-B.png) | [스크롤 끝](design-mockups/property-registration/confirmed/edit-119-small-money-B-end.png) |

다음은 일정 만들기 → 직접 입력 → 고객 방문일정이다. 서비스에는 적용하지 않았다.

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

**고객 × 이후의 입력 화면은 보류한다.** 고객 입력 페이지 수정이 끝나면 그때 확정된 동일한 입력 화면을 재사용한다. 이전 비교용 글자 링크와 임시 복원 화면을 독립된 양식으로 구현하지 않는다.

### 금액 표시 선택 대기

[검정 숫자 A](design-mockups/schedule-registration/reference-137/A-linked-390.png) · [색상 구분 B](design-mockups/schedule-registration/reference-137/B-linked-390.png) · [큰 숫자 두 열 C](design-mockups/schedule-registration/reference-137/C-linked-390.png). 예시 화면에 쓰인 금액 스타일은 선택 전이다. 원본 연결, 접근 권한과 AI 비서의 저장 정책은 저장소 PLAN.md의 방문일정 매물 관리 정책을 따른다. 실제 동작은 별도 구현·검증 대상이다.
