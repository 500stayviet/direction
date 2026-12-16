# 일정 제목과 주소 정렬

Claude Code가 src/app/navi/page.tsx와 src/components/DailyAgendaPrompt.tsx에서 주소를 제목 바로 아래에 정렬했다. 목록 전화 버튼은 내용 묶음 중앙에 두고 날짜별 추가 버튼은 유지했다.

Codex가 예시 데이터로 격리 Chromium 320·360·390·430px에서 두 화면을 검수했다. 최초 스와이프 안내가 끝난 뒤 배지와 주소 왼쪽 차이는 0px, 제목과 주소 간격은 2px였다. 전화 버튼 중앙 정렬, 가로 넘침 없음, 날짜별 추가 버튼 이동을 확인했다. 빌드 통과, lint 오류 0개와 기존 경고 13개. main 반영 범위는 U11이다. DB 변경 없음. 실기기·운영 E2E·배포는 미확인이다.

[목록](../design-mockups/agenda-aligned-navi.png) · [다가오는 일정](../design-mockups/agenda-aligned-modal.png)
