# 2번 고객·매물 상세 인수인계 · 고객 방문 일정 버튼

2026-12-23 · [스크롤 체험](index.html) · [동일한 위치에서 비교](compare.png) · [첫 화면](start.png) · [스크롤 중](folded.png) · [멈춘 뒤](restored.png)

## 이어서 작업할 기준

- 1번은 [목록 R2](../../customer-property-lists/round-7/README.md) 잠정 선택. 2번은 [A38 본문과 H2 상단](../round-16/H2-full-pair.png) 유지. 고객과 매물의 연락처를 옅은 청회색으로 나누고, 상단은 아이콘과 글자를 함께 쓴다. 기존 문구와 권한별 노출 조건은 유지한다.
- **사용자 요청**은 고객 상세 조회 화면에서 ‘이 고객으로 방문 일정 만들기’를 본문 폭에 맞추고 스크롤 중 접었다가 멈추면 부드럽게 다시 올리는 것이다. AI 비서와 하단 탭은 접히지 않는다. 매물 상세와 고객 수정 화면에는 추가하지 않는다.
- **조정 가능한 제안**은 아래 시간과 비서 위치다. [J1과 J2](../round-17/README.md) 모두 동작한다. J1을 미리보기 기본값으로 사용했다. J1은 버튼 위 16px 간격, J2는 위쪽 모서리에 8px 겹친다. 두 안 중 최종 선택은 열어 두었다. [J1 고객·매물 한 쌍](../round-17/J1-pair.png).
- 실제 서비스에는 미적용이다. 다음 디자인 순서는 3번 일정 목록·상세와 현장 네비다. [전체 작업 순서](../../../DESIGN_WORKFLOW.md).

- **2026-12-26 추가:** 매물 상세에 [매물 변경 표시](../../property-change-20261226/README.md)를 함께 넣는다. [확정 그림](../../property-change-20261226/confirmed/property-detail.png). 팀원 매물의 `수정` 버튼은 넣지 않는다(수정 불허 확정).

## 상태와 시간

| 상태 | 화면 동작 |
| --- | --- |
| 처음 열기, 스크롤이 없는 짧은 화면 | 버튼을 펼친다. 390px에서 좌우 12px씩 남기고 366×56px로 표시한다. |
| 위 또는 아래로 본문 이동 | 160ms 동안 흰 배경과 버튼을 함께 아래로 내리며 흐리게 한다. 접기 시작부터 터치를 통과시킨다. |
| 연속 스크롤과 관성 이동 | 마지막 세로 이동마다 대기 시간을 다시 센다. 본문과 탭, 비서 좌표와 페이지 전체 높이는 유지한다. |
| 마지막 이동 후 350ms | 280ms 동안 원래 위치로 올라오며 선명해진다. 재이동하면 현재 위치에서 다시 접힌다. 화면 끝에서도 복귀한다. |
| 키보드 초점 및 동작 줄이기 | 버튼으로 초점이 오면 즉시 열고 초점이 있는 동안 유지한다. 동작 줄이기에서는 전환 애니메이션을 생략한다. |

## 시안 수정과 향후 서비스 적용

1. 이 폴더의 [index.html](index.html)을 로컬 브라우저에서 열고 고객 정보 안에서 스크롤한다. 데스크톱에서 J1과 J2를 전환할 수 있다. [motion.css](motion.css)에서 접기·복귀 속도를, [motion.js](motion.js)의 `idleMs`에서 대기 시간을 조정한다. JS 또는 이전 회차 원본 변경 후 프로젝트 루트에서 아래 명령으로 이 폴더의 `detail.html`만 다시 생성한다. 이전 회차의 상대 경로를 유지한다.

```powershell
node docs/design-mockups/customer-property-details/round-18/build.cjs
```

2. 서비스 적용 승인을 받은 뒤 `src/app/customers/[id]/page.tsx`의 조회 분기에서 `StickyActionBar` 안에 있는 `Link`와 `Button fullWidth size="lg"`를 찾는다. 고객 ID가 들어가는 `/schedules/new?customerId=${customer.id}` 경로, 문구와 기존 노출 조건을 보존한다. 시안의 가상 링크와 DOM 선택자는 옮기지 않는다.
3. `src/components/StickyActionBar.tsx`에 기본값이 꺼진 선택 속성을 두고 고객 조회 호출부에서만 켜는 방식을 권장한다. 실제 스크롤 요소에 passive 리스너를 연결하고 React effect 해제 시 리스너와 타이머를 정리한다. 고정 바 바깥 좌표와 하단 여백은 보존하고 안쪽 배경과 버튼만 transform과 opacity로 전환한다. 탭 영역에 그려지지 않도록 자른다. 터치 차단과 키보드 초점 복귀를 함께 처리한다.
4. `src/components/AiAssistantButton.tsx`와 `src/components/BottomTabBar.tsx`의 위치·쌓임 순서를 확인한다. 기존 코드의 비서는 41, 고정 바는 45다. 시안은 비서를 46으로 두었다. 드래그 위치, 안전 영역과 모달 우선순위를 보존하고 AI 비서 때문에 버튼 폭을 줄이지 않는다. 떠 있는 비서가 일부 본문을 가릴 수 있다.
5. 320·360·390·430px에서 첫 화면, 연속·역방향 스크롤, 중간 정지, 끝, 접힌 영역 터치, 탭 이동, 비서 이동, 동작 줄이기를 점검한다. 실기기에서 관성 스크롤과 하단 안전 영역, 뒤로 가기 복귀와 고객 ID 전달까지 확인한다. 다른 저장·등록 바와 매물 상세는 기존 동작을 유지해야 한다.

## 다음 세션에서 디자인을 다시 열 때

```text
docs/DESIGN_WORKFLOW.md의 2번과 docs/design-mockups/customer-property-details/round-18/README.md를 읽고 A38·H2 상세 시안을 이어서 작업해 주세요. 고객 방문 일정 버튼의 스크롤 접기와 자동 복귀를 유지하고, 서비스 코드는 변경하지 마세요.
```

[시안 생성 스크립트](build.cjs) · [기존 스타일](../round-17/visit.css) · [라이선스](../round-6/LICENSES.txt) · [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-property-details-round-18.md)