# 2번 고객·매물 상세 시안 3차

2026-12-23 · [세 안과 실제 렌더링 PNG](../design-mockups/customer-property-details/round-3/README.md) · [조건 표시](../design-mockups/customer-property-details/round-3/conditions.png) · [오프라인 비교](../design-mockups/customer-property-details/round-3/index.html)

| 항목 | 결과 |
| --- | --- |
| 결정 | 목록과 상세의 계약 조건이 미입력이면 회색 점과 항목명만 표시한다. 입력 안내는 등록·수정에서 사용한다. I 추천, 디자인 선택 대기 |
| 문서 | UI_GUIDELINES.md, DESIGN_PROMPT.md, DESIGN_WORKFLOW.md, 목록 round-7 README에 공통 표시 기준을 기록했다. |
| 시안 | 상세 round-3에 shadcn/ui Card·Button·Badge를 사용한 H·I·J와 현행, HTML·CSS, PNG 67장을 보관했다. |
| Codex 검증 | Chrome에서 현행과 세 안 × 2페이지 × 12상태 × 4폭을 비교했다. 시안에서 가로 넘침, 공유와 거래 종류 겹침, 안내와 연락처 겹침, 미입력 표시 오류가 검출되지 않았다. HTML 비교 링크와 PNG 67장 열기를 확인했다. |
| 보완 | 현행 고객 화면에서 AI 비서와 일정 버튼의 영역이 겹쳤다. 시안은 기본 위치를 오른쪽으로 맞추고 매물의 하단 공간을 조정했다. I의 좁은 화면에서 네 조건이 보이도록 간격을 줄였고 J의 매칭 시작선을 맞춘 뒤 두 안을 재검증했다. |
| 조작 | 로컬에서 뒤로, 수정 진입, 공유 전환·잠금, 삭제 차단·취소, 금액 조정, 전화 대역, 지도 선택창, 복사 미리보기, 일정 진입을 확인했다. 서비스 구현이나 Claude 호출은 없었다. |
| 미확인 | 일부 조작부는 44px 미만이며 비서 이동 시 본문을 가릴 수 있다. 실기기·실제 발신·저장·삭제·실시간 매칭·화면 읽기·E2E 미검증 |
| 범위 | main의 로컬 시안과 문서만 작업했다. 기존 AI 관련 변경은 손대지 않았다. 서비스·DB 변경, 커밋·푸시·배포 및 3번 미진행 |
