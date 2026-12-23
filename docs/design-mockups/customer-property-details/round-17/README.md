# 고객 정보 · H2와 방문 일정 버튼

2026-12-23 · [하단 비교](bottom.png) · [전체 화면 비교](compare.png) · [직접 옮겨 보기](index.html) · [고객과 매물](J1-pair.png)

상단은 사용자가 선호한 [H2](../round-16/README.md), 연락처는 A38을 유지한다. 기존 시안의 고정 바 오른쪽 여백을 없애고 버튼을 본문과 정렬했다. 390px 화면에서 266px였던 버튼이 366px가 된다. ‘이 고객으로 방문 일정 만들기’는 가운데에 두고 AI 비서는 위에서 독립적으로 움직인다. 하단 배치는 선택 대기 중이다.

| 안 | 전체 입력 | 기본 입력 | 매칭 하단 | 320px | 비서를 왼쪽으로 이동 |
| --- | --- | --- | --- | --- | --- |
| 기존 H2 | [기존](H2-full.png) | [기본](../round-16/H2-short-customers.png) | [하단](H2-full-end.png) | [기존](../round-16/H2-full-customers-320.png) | — |
| J1 버튼 위 16px | [전체](J1-full.png) | [기본](J1-short.png) | [하단](J1-full-end.png) | [작은 화면](J1-full-320.png) | [이동](J1-320-left.png) |
| J2 위쪽 모서리 8px 겹침 | [전체](J2-full.png) | [기본](J2-short.png) | [하단](J2-full-end.png) | [작은 화면](J2-full-320.png) | [이동](J2-320-left.png) |

**J1 추천.** 버튼 전체를 누를 수 있고 두 동작이 구분된다. J2는 본문을 조금 더 보여 주지만 겹치는 부분을 누르면 AI 비서가 선택된다. 비서가 떠 있는 위치의 본문은 가려질 수 있다. 작은 화면에서는 스크롤하거나 비서를 옮겨 확인한다.

[기존과 J1](before-after.png) · [시안 스타일](visit.css) · [렌더링 파일](detail.html) · [H2 버튼](../round-16/header.css) · [라이선스](../round-6/LICENSES.txt) · [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-property-details-round-17.md)

시안 주소에서 visit=H2, J1, J2로 배치를 바꾼다. 이전 회차의 공통 스타일을 상대 경로로 읽는다. 실제 서비스에서는 일정 버튼이 이미 fullWidth다. 시안은 AI 비서를 하단 바보다 위에 표시하도록 조정했다. 향후 구현할 때는 하단 바와 비서의 쌓임 순서 및 드래그 가능 범위를 함께 확인한다.