# 홈 뉴스·법령 상세 복귀 탭 유지

- 사용자 요청: 홈 뉴스 또는 시행 법령에서 상세에 들어갔다 돌아오는 경우 바로가기 탭으로 초기화하지 말고 직전 카테고리로 복귀한다.
- 원인: HomeUpdatesCarousel은 mount마다 index=0으로 시작했고, 상세/더보기의 뒤로가기는 기존 history를 이용하지만 홈 탭 상태는 기록하지 않았다.
- 구현: 홈 상세/더보기 링크의 Next Link onNavigate 시점에 현재 홈 history entry에 탭만 병합 저장한다. 화면 뒤로가기 및 브라우저 뒤로가기가 같은 기존 history entry를 복원한다. 홈 상단 새 법령 바로가기 링크도 법령 탭으로 저장한다. 일반 바로가기의 복귀 탭은 바로가기이며 신규 홈 기록은 기본값 바로가기. Next 기록·기타 폼 기록 유지 및 실제 내비게이션 시점에만 저장. 기존 자동 넘김 15초 및 선택 후 10초 정책 보존.
- 파일: src/lib/homeUpdates.ts, src/lib/homeUpdates.test.ts, src/components/HomeUpdatesCarousel.tsx, src/app/page.tsx, e2e/home-updates.spec.ts. 기존 D 변경에 추가했고 법령/뉴스 데이터 수집 및 운영 설정/DB는 변경하지 않았다.
- 검증: 관련 단위 50/50, 전체 단위 1645/1645. E2E 24개 목록 확인, 신규 테스트는 홈 뉴스·법령 상세의 화면/브라우저 뒤로가기 및 신규 홈 기록을 검사하며 기존 더보기 복귀 기대값을 수정했다. 실행 환경 Chromium 바이너리 부재로 실제 브라우저 테스트는 미실행.
- 커밋·푸시·배포 없음. 기존 [D] 작업 사본의 미커밋 변경을 그대로 유지.
- 최종 lint 오류 0(기존 경고 13), production build/TypeScript, git diff --check 통과.
