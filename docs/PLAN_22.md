# PLAN 22 — 고객·매물 리스트 공통 조건 뱃지

- 기존 공유/매칭 윗선, 거래색 블록, 스와이프·상세·전화 선택·팀공유 전화 재확인 유지.
- 본문: 상단 희망지역/지번 → 평·방·화(매물 관리비 마지막) → 입주 → 대출·보증보험 작은 색 뱃지 → 주차·엘베·옵션 뱃지(매물 옵션이 있는 경우만 옵션 유 표시; 무/미입력은 목록 숨김, 상세 확인; 고객 저장 항목 없음) → 하단 금액·등록일. 짧은 이름, 촘촘한 2px 간격, 좁은 화면에서 줄바꿈 허용. 2개면 남은 폭을 나눠 넓게, 3개면 작게, 1개는 필요한 폭만 유지. 매매 주차·보증보험 미표시, 해당 없는 조건은 빈칸 없이 왼쪽 정렬. 매물 가능/유 초록·불가/무 빨강·미입력 회색, 고객 필요 초록·무관/미입력 회색. 실제 저장값만 사용.
- 매물 우측 전화 위 동일 청록 테두리 네비 버튼. 주소 터치도 유지, 기존 페이지 상위 NaviAppModal 연결, 구분된 버튼과 스와이프 유지. 묶음에도 네비·전화 버튼 유지.
- `src/lib/listCardPresentation.ts` 표시 전용 helper, `ListConditionBadges.tsx`, `PropertyListAddress.tsx`, `PropertyListCard.tsx`, `CustomerListCard.tsx`, `TeamPropertyGroupCard.tsx`. 상세·DB·매칭·접근권한 변경 없음.
- 단위/lint/build, 격리 SSR 및 가능한 320/430px UI 검증. 기존 실제 모바일 환경 및 인증 DB 검증 제한은 명시.

## 후속 — 목록 세로 밀도 개선
- 원인: 매물 주소 아래에 44px 네비/전화 버튼 2개의 88px 높이가 별도 누적, 고객/매물 본문 line-height·상하 padding·하단 빈 spacer 누적, 매물 카드 간 8px 간격.
- `src/components/PropertyListCard.tsx`: 주소부터 조건까지의 본문과 우측 액션을 한 줄 레이아웃으로 공유. 버튼 44px 터치 영역 보존. 주소·금액은 잘리지 않고 필요 시 줄바꿈.
- `src/components/CustomerListCard.tsx`, `ListConditionBadges.tsx`, `PropertyListAddress.tsx`: 폰트 크기/색 유지, line-height와 내부 여백을 줄여 행을 밀착. 데이터 없는 조건은 공간을 차지하지 않음.
- `src/app/properties/page.tsx`, `TeamPropertyGroupCard.tsx`: 목록 카드 사이 간격 및 묶음 카드 중복 높이 축소. 상세/입력/DB/매칭/전화·네비 동작 변경 금지.
- `e2e/property-list-design.spec.ts`, `e2e/customer-list-design.spec.ts`: 320/430px 높이 상한 및 기존 버튼·가로 오버플로 검증 유지. 단위 테스트, lint, build, 가능한 격리 검증 수행.

## 후속 — 신규 팀공유 확인 · 매매 상세 주차 · 원룸 고객 표시
- 고객/매물의 실제 상세 내용을 성공적으로 열면 신규 팀공유만 읽음 처리(팀공유 자체는 유지). 직접 진입·늦게 도착한 알림 상태도 처리하고, 계정 일치 및 외부 팀 공유 항목만 대상으로 한다. 스크롤/전화/네비/공유 버튼만으로는 해제하지 않는다. 일반 매칭 알림은 별도 유지.
- `src/lib/teamAlerts.ts`, `src/hooks/useTeamShareDetailSeen.ts`, 고객·매물 상세 페이지, 알림 규칙·E2E: 읽음 기록과 구독을 기존 계정별 UI prefs에 연결, 늦은 동기화 시 확인 상태 유지 검증.
- `src/components/PropertyBrief.tsx`: 매매 상세에 과거 저장 주차 조건·비용이 있어도 숨김(건물 매매의 층수는 유지, 주차 수 표시 제외). 저장 데이터/등록 폼/매칭 변경 금지.
- `src/lib/listCardPresentation.ts`: 월세 원룸 고객의 방·화장실 위치에 원룸 표시(희망 평형 유지), 기타 유형/거래는 기존 방·화장실 규칙 유지.
- 단위/lint/build와 격리 렌더링 확인, 팀공유 E2E 읽음 전후/다른 계정 격리 테스트 보강.

## 후속 — 매매 카드 조건 뱃지 한 줄 당김
- 매매 고객/매물만 대출 → 엘베 → 옵션(있는 매물만)을 한 줄로 당긴다. 주차·보증보험 제외, 단독 뱃지는 기존 폭, 2개 균등 폭, 3개 작은 균등 폭. 좁은 화면은 글자가 잘리지 않게 자연 줄바꿈.
- `src/lib/listCardPresentation.ts`의 두 목록 조건 함수 반환만 변경하고 기존 `ListConditionBadges.tsx` 렌더러·색·자동 폭·다른 거래 두 줄 유지. 상세·입력·매칭·공유 읽음·전화/네비 변경 금지.
- `src/lib/customerDetailFormat.test.ts`에서 매매 옵션 유/무, 고객·토지·상가/건물 및 전월세 기존 행을 검증. 단위/lint/build 및 실제 컴포넌트 격리 SSR 확인.

## 후속 — 주소 앞 네비 아이콘, 우측 별도 네비 삭제
- 승인 시안대로 `PropertyListAddress.tsx`에서 주소 버튼 내부의 앞쪽에 테두리 없는 청록 네비 화살표(16px) 표시. 주소·아이콘 어느 쪽도 기존 동일 목적지 네비 선택창 실행. 유효 주소/콜백이 없으면 아이콘 미표시.
- `PropertyListCard.tsx`의 주소를 전체 폭 상단에 배치, 오른쪽은 전화만 유지. `TeamPropertyGroupCard.tsx`에서도 독립 버튼 제거 및 네비·등록건/전화 선택 기존 동작 유지. 독립 컴포넌트 제거. 고객·상세·스와이프·매칭·DB 변경 금지.
- `e2e/property-list-design.spec.ts` 및 `e2e/team-member-edit-hide.spec.ts`에서 주소 내 아이콘/독립 버튼 부재/모달 경로 검증 추가. 단위/lint/build 및 격리 SSR 확인.

## 후속 — 팀공유 주체 구분 이름표
- 고객·매물 목록/고객 상세의 기존 label 톤만 변경: 내 공유 OFF 흰색 테두리 '팀공유', ON 청록 '팀공유', 팀원 공유 미확인 파란 테두리/반짝임 '신규 팀공유', 확인 완료 파란 배경 '팀원공유'. 팀공유 체크 삭제, 협업공유/일정/기타 화면 유지.
- `src/components/SiteShareUi.tsx`: 기존 locked(타인 소유), shared, isNew로 표시만 결정. 기존 읽음, 토글 권한, 안내 모달 및 데이터·매칭 변경 금지.
- `e2e/alert-team-share-dismiss.spec.ts`, `e2e/alert-cross-device-sync.spec.ts`에서 팀원공유 전환, 색, 공유 상태 유지와 본인팀공유 구분 검증. 단위/lint/build 및 격리 SSR 네 가지 상태 확인.
