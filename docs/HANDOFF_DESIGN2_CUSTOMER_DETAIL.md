# DESIGN-2 고객 상세 인계 — 2026-12-11 (미착수)

## 배경 / 현재 상태
- 고객 목록 DESIGN-1 변경 커밋: 525c9cc, e1cf01e, 3329aef, e93a702. main HEAD e93a702 (Match customer list header to approved design and show 나 for own registrant).
- 즉시 실행 계획은 루트 PLAN.md의 마지막 **DESIGN-2 고객 상세 — 승인 시안 적용 (미착수)**. 시안은 docs/design-preview/customer-detail-draft.html (시안 1~4 및 원룸/상가/토지 전환), 사용자 결정은 1 타입 블록만. 목록 참고 docs/design-preview/customer-list-approved.html.
- Codex는 모바일 중계로 E2E 수정/정적 검사와 이 인계만 수행했다. src 수정 및 커밋/푸시 없음. 기존 untracked .claudeignore, docs/MODU_STARTUP_APPLICATION.md, docs/design-preview/는 보존. 이번 E2E 변경 7개 파일, PLAN.md와 본 문서/작업보고서 미커밋; 다음 세션에서 git 상태 재확인.
- 실제 E2E 미실행: Playwright 설정이 .env.local 자동 로드, DB 격리 확인 불가. 변경 E2E 독립 tsc 및 ESLint 통과. 전체 tsc 미수정 단위 테스트 타입 오류로 실패. 기존 matchPools의 타인 비공유 제외 정책과 alert-site-match/site-share-match-privacy의 구 기대값 불일치 확인; 기대 약화/정책 복원 금지. PLAN DESIGN-1 후속 기록 참고. 운영 DB에 실행하지 말 것.

## 확정 디자인 (새 기획 없이 구현)
- 하늘색 그라데이션 #E0F2FE→#F8FAFC, 흰 카드 radius 12~14, 청록 #0E7490, 월세 #2F6F9F/전세 #2D7A6E/매매 #6458A8. 320/430px에서 긴 금액은 한 줄 우선, 잘림 금지(필요 시 줄바꿈), swipe 투명 여백/클리핑 로컬 해결.
- 최상단 고객명(상세는 이름 표시)과 번호 자체의 청록 테두리 원터치 tel 링크(44px+, 별도 박스·전화 아이콘 없음); 이름은 링크 밖. 그 아래 거래/룸타입/금액/선호지역/방·화장실/입주희망/대출·보험·주차·엘리베이터/메모, 유형별 기존 노출 조건과 testid 유지.
- 매칭 카드는 왼쪽 큰 룸타입+거래종류 색 블록, 오른쪽 금액·동/건물명·핵심 확인정보. 거주형 면적·방/욕실·입주·관리비·주차·엘리베이터, 상가 기존 층·대출·주차, 토지 지목·용도·면적; 도로 접함은 현재 전용 필드 없음. 출처는 실제 소유/공개 agency 기준. 외부 공개 DTO 그대로, 없는 값 표시하지 않음. 새 매칭은 실제 미확인 상태에만 주황 #C2410C/#EA580C 및 새 매칭 N건. 기존 섹션 그대로.
- 협업공유/팀공유 이름표 ON=청록+체크, OFF=흰색, 신규 팀공유=파란 테두리, 팀원 소유는 잠금 경고, 완료는 표시만(기존 상세 노출 조건을 넘지 않음). 하단 고정 방문 일정 만들기 유지.
- 미확정/별도 사용자 승인: 시안3 ✓/△/✕ 판정, 시안4 탭/필터, 신규 필드/API/DB, 공개 DTO 확대, 매칭/공유/완료 정책 변경. 시안 샘플 데이터·JS 로직 복사 금지.

## 최소 읽기 목록 (PLAN의 해당 부분만)
1. PLAN.md DESIGN-2 및 DESIGN-1 후속, CLAUDE.md와 AGENTS.md 관련 규칙, PROJECT_STATUS.md 필요 섹션, 시안 HTML, node_modules/next/dist/docs/01-app/01-getting-started/11-css.md.
2. src/app/customers/[id]/page.tsx: CustomerDetailPage, groupedMatchesForCustomer/splitNewMatches, useMatchSeen/Excludes/AmountFilter, useExternalMatches/useNetworkCardController, verifyCard/handleExclude/undoPair, scrollMatch/match/extAlert, toggleTeamShare/toggleNetworkShare/showTeamShare/shareRights, edit/delete/restore. 표시 JSX만 변경.
3. src/components/CustomerBrief.tsx: CustomerBrief의 상세 전용 variant; 기존 CustomerTouchPhoneBlock과 matchPartnerPreview 및 공통 기본은 보존. PhoneLink.tsx, CustomerPreferredLocationBlock.tsx, src/lib/format.ts (formatPhone/toTelHref/getCustomerBudgetLabel), src/lib/types.ts.
4. src/components/MatchListPanel.tsx: MatchingPropertiesSection의 variant→PropertyListCard.tsx의 전용 variant 또는 새 CustomerDetailMatchCard.tsx. 기존 tryOpen/openPreview/markMatchSeen, SwipeRevealRow, 제외 모달, PropertyBrief 미리보기, match-property- 앵커 유지. MatchingCustomersSection 영향 금지.
5. src/components/NetworkMatchSection.tsx: NetworkMatchList 전용 variant, controller 유지, ext-match- 앵커 및 공개 ID/채팅 문의. src/lib/networkMatchClient.ts summarizeNetworkItem, src/lib/publicNetworkMatch.ts PublicNetworkProperty 타입만 확인(공개 region/areaBand 등, 미공개 상세 금지).
6. src/components/ListShareChips.tsx variant=label, SiteShareUi.tsx TeamShareChip tone=label, src/app/customers/page.tsx 및 CustomerListCard.tsx variant=list 참조. 상세 hasTeammates/rights/foreign/busy/contractCompleted 조건 유지. 기본 공유 컴포넌트 수정 금지.
7. 직접 사용처 확인만: src/app/schedules/new/page.tsx, src/app/schedules/[id]/page.tsx, src/app/properties/[id]/page.tsx, src/app/properties/page.tsx. 기본 UI 수정 금지. E2E: PLAN ⑤에 명시된 경로만, 신규 e2e/customer-detail-design.spec.ts. 필요시 customerDetailFormat.ts 및 .test.ts 새 파일로 포맷 격리.

## Claude 실행 규칙 / 순서
- CLAUDE.md: 프로젝트 전수 스캔 금지, 필요한 파일/import만 읽기, 명시적 단계 승인 후 동일 범위 재승인 불필요, 범위/정책·완료 기준 변경은 먼저 확인. 구현 및 관련 테스트 작성 후 3줄 보고(파일/변경, 실제 검증, 실패/미확인); 공식 검증은 Codex. Next 16 로컬 가이드 확인.
- .env* 열람/수정 금지, 기존 migration/PII redaction/RLS/API 로그/사업자 정보/기능 게이트 금지. PageHeader/SwipeRevealRow/ShareCategoryTabs/AppShell/공통 포맷터 기본 수정 금지. 상세 전용 variant만 변경. 고객 상세에서 실제 매칭 계산, 제외/undo/읽음/금액 조정 모달/scrollMatch/외부 협업·채팅/권한/수정·삭제·복구/하단 링크 보존.
- 순서: Codex가 작성한 PLAN DESIGN-2 확인 → 사용자에게 요약 및 구현 승인 질문 → 승인 후 DESIGN-2만 구현/관련 테스트 작성 → Codex 모바일 중계 모드 완료 검증 호출(Claude 재호출 금지) → 결과 확인/보완 → 커밋·푸시는 별도 사용자 승인 후 Claude가 수행. 실제 E2E는 격리 DB 확인·승인 후만, 실행 후 지정 두 cleanup. 별도 세션과 동시 편집하지 말 것.
- 첫 명령: 이 인계 파일과 PLAN.md DESIGN-2를 읽고 확정된 시안 1 범위 및 검증 기준을 확인하여 사용자에게 짧게 요약하고 구현 승인을 요청해 주세요. 승인 전 코드 수정 없이 대기하고, 승인 후 DESIGN-2만 구현 및 관련 테스트를 작성해 주세요. 완료 검증은 Codex가 맡습니다. 커밋/푸시는 별도 승인 후 진행하세요.