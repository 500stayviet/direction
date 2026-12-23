# 2번 고객·매물 상세 Q·R·S

2026-12-23 · **R 추천, 선택 대기** · [조작 가능한 비교](index.html) · [개수별 조건 비교](conditions.png) · [연락처 비교](contacts.png) · [이전 O](../round-5/O-pair.png)

왼쪽은 고객, 오른쪽은 매물이다. 현행과 세 시안에 같은 가상 자료를 넣었다. 추천안 R은 이름·주소와 전화 행을 분리하고 거래 조건 아래 매칭을 남색 제목으로 구분한다.

## R 기본 입력과 전체 입력 비교

[고객 기본·전체](R-compare-customers.png) · [매물 기본·전체](R-compare-properties.png) · [전체 입력 고객과 매물](R-filled-pair.png) · [매칭 1건까지 스크롤](R-filled-end-pair.png)

왼쪽 기본과 오른쪽 전체는 투룸 전세 가상 사례다. 전체 입력은 보증금 범위, 선호 동 6곳, 상세 주소, 임차인·임대인 연락처, 관리비 내역, 입주 기간, 주차비 월 8만원, 옵션 5개와 두 줄 메모를 조합했다. 등록·수정 검증과 매칭 함수를 통과한 한 쌍을 별도로 캡처했다. 비교 화면의 기존 ‘상세 입력’ 사례는 주차 불가, 매칭 0건으로 유지한다.

390×844에서 매칭 시작점은 고객 521→601px, 매물 521→696px다. 매물의 첫 화면에서는 고정 하단 영역에 매칭 제목 일부가 가려져 스크롤이 필요하다. 320·360·390·430px에서 가로 넘침과 조건 칸 정렬을 확인했다.

## 선택한 항목만 이어서 표시

- 현행 [고객 상세](../../../../src/components/CustomerBrief.tsx#L344)는 선택한 이름만 ‘희망 옵션’ 아래 나열한다. [매물 상세](../../../../src/components/PropertyBrief.tsx#L761)도 표시 대상인 매물에 한해 선택한 이름만 보여 준다. 비어 있으면 두 화면 모두 생략한다.
- Q·R·S에서는 요청에 따라 ‘희망 옵션’ 제목을 없앴다. ‘옵션’ 제목, 전용 아이콘, 구분선, 강제 줄바꿈도 없다. 네 계약 조건과 선택한 항목에 같은 크기와 간격을 적용한다. [매매 예시](R-compact-pair.png)에서는 대출·엘리베이터 다음 두 칸에 냉장고·세탁기가 들어간다.
- 투룸 전세는 등록 때 네 조건 모두 답한다. 거래와 유형별 생략·자동 처리, 과거 자료의 회색 점은 [공통 지침](../../../UI_GUIDELINES.md)을 따른다. 고객 미선택과 단계형 주거 매물 등록의 ‘없음’은 빈칸 없이 접힌다. R 전세에서 한 줄이 줄면 매칭 시작점이 521px에서 483px로 올라간다.
- [고객 등록 확인](../../../../src/lib/registrationReview.ts#L308)에서 구별하는 무관 응답은 [저장용 고객 생성](../../../../src/lib/customerFromDraft.ts#L182) 시 미선택과 같은 빈 목록이 된다. [현행 상세](current-any-pair.png)에는 둘 다 보이지 않는다. **[고객 무관 제안](R-any-pair.png)**은 명시적 응답을 별도로 보존할 경우에만 ‘옵션 무관’ 한 칸을 보여 준다. 기존 빈 목록에서 무관을 추정하지 않는다.

## 확대 PNG

| 안 | 기본 4개 | 개별 원본 | 고객 무관 | 선택 없음 | 2개 | 5개·복수 전화 | 매매 | 주차비 | 매칭 한 건 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 현행 | [기본](current-pair.png) | [고객](current-customers.png) · [매물](current-properties.png) | [숨김](current-any-pair.png) | [0개](current-none-pair.png) | [2개](current-two-pair.png) | [5개](current-long-pair.png) | [한 줄](current-compact-pair.png) | [비용](current-fee-pair.png) | [시작](current-matched-pair.png) · [하단](current-matched-end-pair.png) |
| Q | [기본](Q-pair.png) | [고객](Q-customers.png) · [매물](Q-properties.png) | [제안](Q-any-pair.png) | [0개](Q-none-pair.png) | [2개](Q-two-pair.png) | [5개](Q-long-pair.png) | [한 줄](Q-compact-pair.png) | [비용](Q-fee-pair.png) | [시작](Q-matched-pair.png) · [하단](Q-matched-end-pair.png) |
| R | [기본](R-pair.png) | [고객](R-customers.png) · [매물](R-properties.png) | [제안](R-any-pair.png) | [0개](R-none-pair.png) | [2개](R-two-pair.png) | [5개](R-long-pair.png) | [한 줄](R-compact-pair.png) | [비용](R-fee-pair.png) | [시작](R-matched-pair.png) · [하단](R-matched-end-pair.png) |
| S | [기본](S-pair.png) | [고객](S-customers.png) · [매물](S-properties.png) | [제안](S-any-pair.png) | [0개](S-none-pair.png) | [2개](S-two-pair.png) | [5개](S-long-pair.png) | [한 줄](S-compact-pair.png) | [비용](S-fee-pair.png) | [시작](S-matched-pair.png) · [하단](S-matched-end-pair.png) |

[R 좁은 화면](R-short-320.png) · [좁은 화면 긴 값](R-long-320.png) · [긴 값 하단](R-long-end-pair.png) · [기본 하단](R-end-pair.png)

## 배치 비교

390×844 기본 화면의 상단에서 잰 시작 위치다. 단위는 CSS px이며 고객 / 매물 순서다.

| 안 | 금액 | 입주 | 계약 조건 영역 | 매칭 | 차이 |
| --- | ---: | ---: | ---: | ---: | --- |
| 현행 | 243 / 278 | 415 / 490 | 476 / 544 | 655 / 706 | 고객은 별도 제목과 문자열, 매물은 개별 칸으로 표시한다. |
| Q | 247 / 247 | 341 / 341 | 371 / 371 | 501 / 501 | 이름·주소와 전화를 독립된 카드에 둔다. 긴 주소가 일찍 줄바꿈한다. |
| R | 255 / 255 | 340 / 340 | 387 / 387 | 521 / 521 | 연락처 안에 가는 선을 두고 옅은 바탕색으로 조건을 묶는다. 매칭 구역이 뚜렷하다. |
| S | 242 / 242 | 327 / 327 | 375 / 375 | 500 / 500 | 전화에 청록색을 쓰고 표에 조건을 모았다. 화면이 짧고 경계선이 많다. |

R의 기본 칸은 79.5×32px, 간격은 가로·세로 6px다. 360·390·430px에서는 네 열, 320px에서는 두 열이다. 긴 값은 필요한 줄만 늘어난다. 네 조건과 네 선택값을 넣은 세 안 모두 기본 첫 화면에 추가내용과 매칭 0건의 두 그룹 안내까지 보인다. 매칭 1건은 아래로 스크롤해 카드 전체를 확인한다.

주소는 현행 약 16px에서 Q 17px, R·S 18px로 바꿨다. 전화는 18→19px, 금액은 15→20px(R 21px), 조건과 선택 항목은 14px다. 1번 R2의 투명 원형 네비·전화 버튼과 14% 테두리, 공유 스위치를 유지했다. 상세 확인 0회, 전화·공유·수정 진입·복사 창·일정 진입·금액 조정 창은 각각 1회, 길안내 앱 선택까지 2회다.

## 보관과 검증

[비교 화면](index.html), [렌더링 파일](detail.html), [수정용 CSS](detail.css)를 함께 유지한다. data-v로 Q·R·S를 구분한다. 현행 React 상세 구성과 [shadcn/ui](LICENSES.txt) Card·Button·Badge를 사용했다. [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-property-details-round-6.md)에 확인 범위를 남겼다. 실제 저장·발신과 연결되지 않는다. 일부 보조 버튼은 높이 44px 미만이며 실기기 터치와 E2E는 미검증이다.
