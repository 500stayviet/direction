# 2026-12-16 V2 카드 세로 간격 정리 — Claude 구현 인계

- 담당: Claude (구현·테스트 코드 작성) → Codex (완료 검증·main 병합)
- 기준: `main` `16519d3` / 작업 브랜치 `claude/v2-card-vertical-spacing` / 구현 커밋 `2962e13`
- 범위: PLAN.md V2 A~D 전체 (사용자 승인 2026-12-16 18:07)
- 상태: **구현 완료, 완료 검증 전** — 테스트·lint·build·E2E 미실행

## 1. 변경 파일

| 구분 | 파일 |
|---|---|
| 공용 | `src/components/ListMoveIn.tsx`(ListCardInfo·ListMoveIn), `src/components/ListConditionBadges.tsx` |
| A 목록·상세 매칭 | `CustomerListCard.tsx`, `PropertyListCard.tsx`, `NetworkMatchCompactCard.tsx`, `CustomerDetailMatchCard.tsx` |
| B 팀·기본형 | `TeamPropertyGroupCard.tsx`, `CustomerListCard.tsx`·`PropertyListCard.tsx` 기본형 |
| C 방문·채팅 | `VisitPropertyPicker.tsx`, `InquiryMatchCards.tsx` |
| D 테스트 | 신규 `e2e/card-vertical-spacing.spec.ts`, 신규 `e2e/cardSpacingAsserts.ts`, 수정 `e2e/customer-list-design.spec.ts`, `e2e/property-list-design.spec.ts`, `e2e/network-match-card-design.spec.ts` |

## 2. 구현 내용

### 입주일 배치 (목록형 고객·매물, 협업 카드 공통 — `ListCardInfo`)
- 상단 동작 버튼 묶음을 `float-right ml-1`로 두고(기존 `PropertyCardAddressActions`와 같은 흐름), 정보 영역은 `flow-root`, 글 묶음은 flex 열(독립 서식 문맥)로 버튼 높이 동안 왼쪽 열 폭을 유지한다.
- 입주일 행(`card-move-in-row`)은 `w-max max-w-full`로 **한 번만** 렌더링한다.
  - 글 묶음이 버튼보다 짧고 입주일 전체가 버튼 왼쪽 남는 폭에 들어가면 → 직전 정보 1px 아래(`beside`)
  - 들어가지 않으면 → 쪼개지지 않고 버튼 아래 전체 폭(`below`)
  - 글 묶음이 이미 버튼 이상 길면 → 그 바로 아래 1px(`after-text`)
- 텍스트의 `min-h-11`, 정보 행 `mt-auto` 제거. 버튼이 없으면 빈 열 없음(`empty:hidden`).
- 화면 폭 분기 없음. DOM 순서상 버튼 묶음이 글 앞으로 이동(키보드 포커스 순서는 동일, 화면낭독 순서는 버튼이 먼저).

### 간격 수치
| 위치 | 전 | 후 |
|---|---|---|
| 목록형·협업 배지 위 (`ListConditionBadges tight`) | 4px | 2px |
| 목록형·협업 금액 위 | 3px | 1px |
| 제외 버튼 있는 카드 하단 | 4px | 6px (32px 터치 영역 2px 잘림 해소) |
| 기본형 고객·매물 정보 사이 | 6px | 4px |
| 상세 매칭·파트너 배지 중복 여백 | 8px | 4px |
| 팀 묶음 등록자 행 위아래 | 10px | 8px |
| 방문 매물 결과 행 위아래 / 주소 행간 | 4px / 1.5 | 2px / 1.375 |
| 채팅 MiniCard 위아래 / 행 간격 | 7px / 3px | 6px / 2px |

### 변경하지 않은 것
글자 크기·색, 버튼 크기·위치(44×44), 68px 거래유형 열, 카드 최소 높이 96px, 상단 배지 11px 영역, 카드 사이 간격, 팀 묶음 "등록 N건" 44px 터치 영역, 매칭·알림·공유 정책, DB·환경변수·인증.

## 3. 테스트 코드
- `cardSpacingAsserts.ts`: `expectCardInfoLayout`(입주일 DOM 1개, 버튼 44px·우측 상단, 글 묶음과 4px 비겹침, 배치별 위치 규칙, 배지 위 ≤2px, 글자 12/11px), `expectExcludeButtonInside`(제외 버튼 32px가 카드 테두리 안).
- 기존 "입주일은 항상 버튼 아래" 단언을 배치별 검증으로 대체. 430px는 `beside`, 320px 긴 기간+D-day는 `below` 명시 기대.
- 신규 spec: 고객 목록 320·360·390·430px(짧은/긴 기간/긴 지역), 상세 매칭 내 매물·내 고객 제외 버튼(320·390px), 팀 묶음 카드·등록자 모달, 일정 기본형 고객 카드 간격·방문 매물 행 체크/해제/스크롤.

## 4. 실행한 확인
- 변경 14개 파일 TypeScript 파서 문법 검사: 통과
- 같은 CSS 규칙의 독립 모의 카드(실제 앱 아님)를 Chrome 320·390·430px 렌더링: `beside`/`below`/`after-text` 의도대로, 390px 짧은 카드 약 108px(Tailwind 기본 margin 초기화 기준).
- `npm run test:unit`·`lint`·`build`·E2E: **미실행** (작업 공간에 의존성 미설치, 네트워크 설치 불가)

## 5. 미검증·주의 사항 (Codex 확인 요청)
- 실제 앱 화면: 320·360·390·430px·PC, 큰 글자 설정에서 입주일 세 가지 배치와 배지·금액 간격.
- 채팅 카드(InquiryMatchCards) E2E 미작성 — 문의 스레드 준비 경로 부재.
- 팀 묶음 E2E는 두 번째 매물의 `payload.address`를 서비스 키로 첫 매물과 같게 바꿔 묶음을 만든다. 실제로 묶음 조건을 만족하는지 실행 확인 필요.
- 신규 E2E의 `futureYmd(40)/(75)` 기간이 320px에서 버튼 옆 폭을 넘는다는 가정(약 158px 대비 약 190px).

## 6. Codex 검증 요청
`claude/v2-card-vertical-spacing`(`2962e13` 이후)에서 `npm run test:unit`, `npm run lint`, `npm run build`, `e2e/card-vertical-spacing.spec.ts`, `customer-list-design`, `property-list-design`, `network-match-card-design`, 일정 관련 spec 실행 및 실제 화면 검수 후 PLAN.md V2 상태와 최종 보고서 갱신, main 병합 판단.
