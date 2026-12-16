# 카드 상단 버튼 및 입주일 정렬 (2026-12-16)

Codex가 U8을 직접 구현하고 검수했다. [승인 시안](../design-mockups/card-info-top-actions.png)의 오른쪽 배치를 적용했다.

- CustomerListCard, PropertyListCard, PropertyListAddress, NetworkMatchCompactCard, ListMoveIn에서 주소와 연락 버튼의 시작선을 맞추고 평수·방수·화장실 수·관리비를 입주일 1px 위에 배치했다.
- 왼쪽은 새 매칭 또는 확정 총수 중 하나만 표시한다. 오른쪽은 목록에서 기존 공유 권한에 따른 조작 버튼, 상세 하단에서 해당 카드의 출처 표시를 유지한다.
- 격리 Chromium에서 예시 데이터와 실제 카드 컴포넌트로 320·360·390·430px를 검사했다. 팀원공유 배지 아래 여백을 수정하고 상단 배지 및 44px 터치 영역 분리, 조건 한 줄, 가로 넘침 없음, 공유 버튼 콜백, 미확인 및 총수 전환을 확인했다.
- 단위 검사 1,878개, 앱 및 변경 테스트 타입 검사, 빌드 통과. lint 오류 0개, 기존 경고 13개. 온라인 계정 E2E와 실기기는 미검증이다. 사용자 요청에 따라 U8 변경만 main 커밋 및 origin/main 푸시 대상으로 분리했다. 운영 DB 변경과 배포 확인은 진행하지 않았다.

[320px 화면](../design-mockups/card-top-verified-320.png) · [390px 화면](../design-mockups/card-top-verified-390.png)
