# AI 비서 기능 지도

2026-12-22 · direction main `5521b3c` · 입구 정리 반영 2026-12-23(T01·B04 행) · [결정과 이유](AI_ASSISTANT_HANDOFF.md) · [단계별 계획](PLAN_AI_ASSISTANT.md) · [전체 경로·DB](../PROJECT_STATUS.md)

## 연결 기준

**현재 앱**은 원래 화면의 구현 여부다. **비서 처리**는 승인 후 연결할 방식이다. 현재 비서에는 이동 가능한 버튼과 대화창 틀만 있다. 업무 동작 하나를 아래 네 가지 중 한 가지로 분류했다.

| 비서 처리 | 해석 | 기존 프로그램이 하는 일 |
|---|---|---|
| 규칙으로 처리 | 명확한 명령·항목·버튼을 규칙으로 식별한다. 외부 AI 0회. 불분명하면 선택지를 묻는다. | 화면 이동, 검색, 검증, 중복·충돌 검사, 확인 뒤 저장을 각각 해당 앱 함수가 수행한다. |
| AI 문장 해석 + 기존 기능 실행 | 문장 안의 값이 규칙으로 모두 확정되면 AI 0회다. 허용된 발화 해석만 애매할 때 가린 문장으로 한 번 보조한다. | 대상 조회·후보 선택·권한 확인·검증·카드·저장은 앱이 처리한다. 모델은 작업과 허용 값만 제안한다. |
| 화면 안내만 | 모델 없이 위치나 사용법을 알려준다. 부수효과 없는 경우에만 기존 화면을 연다. | 최종 조작은 원래 화면에서 사용자가 한다. 비서가 발신·동의·강제 저장·복구를 실행하지 않는다. |
| 제외 | 실행 목록과 외부 해석 대상에서 제외한다. | 읽기·수정·전송·우회 실행을 하지 않는다. |

- 비서에서 업무 데이터 변경은 매번 **확인 카드의 저장 버튼**을 눌러야 한다. 발화·문자 ‘확인/저장’은 실행 신호가 아니다. 화면 안내·제외가 허용 동작보다 우선한다. 도움말은 기존 사용법만 설명한다.
- ‘있음’은 코드 확인, ‘조건부’는 특정 상태에서만 가능, ‘꺼짐’은 코드가 있으나 비활성이다. 코드 없는 제안은 아래 후속 후보로 분리한다. 실제 운영 적용은 미확인이다. 관계·복귀·확인 칸은 원래 화면 기준이다.
- **관계**의 ‘개’는 개인정보·인증·위치·자유문, ‘팀’은 팀/공유, ‘타’는 타인·외부 전달, ‘삭’은 삭제다. ‘없음’은 네 범주가 없다. ‘개 분리’는 앱 안에서 본인이 대상을 선택하고 비서에는 가린 업무 정보만 제공한다는 제안이다.
- **복귀**의 ‘닫기’는 업무 원본 변경이 없음, ‘재수정’은 수동으로 다시 저장 가능, ‘불가’는 원상복구 기능 없음이다. 외부 전송·상대가 본 내용·이미 발생한 알림은 회수할 수 없다. 초안 취소는 저장 뒤 되돌리기와 다르다.
- **확인**은 소스 근거다. ‘코드’는 정적 확인, ‘조건’은 분기·권한·스위치가 있는 코드, ‘미확인’은 근거가 부족한 부분이다. 실제 기기·DB·배포 상태는 전 행 미확인이다. 같은 화면에서 검사·권한·복귀가 같은 연속 조작은 한 행에 병기했다.

### 근거와 공통 검사

경로는 `src/app/<경로>/page.tsx` 기준이며 루트는 `src/app/page.tsx`다. 대문자 컴포넌트는 `src/components/<이름>.tsx`, 훅은 `src/hooks`, 나머지 모듈은 `src/lib`다. 표의 /api 경로는 `src/app/api/…/route.ts`로 이어진다. API와 메서드 전수표는 PROJECT_STATUS 1.2를 참조한다. ‘화면 상태’는 별도 업무 저장이 없다는 뜻이다. 별도 중복·충돌 검사는 업무 변경에만 해당하며 표시·탐색·링크에는 해당하지 않는다.

| 표기 | 실제 조회·저장 및 검사 위치 |
|---|---|
| **공개 / 본인** | 공개는 해당 페이지의 입력·링크만, 본인은 AppShell·AuthGate·AccountSuspendedGate와 auth.ts의 getCurrentUser/peekCurrentUser, getAuthEpoch. 서버는 각 라우트에서 인증·입력 재검증. ‘본인 한정’은 비서 추가 제한이며 현재 UI는 허용된 공유 행도 다룬다. |
| **C / P / S** | storage.ts → Supabase 직접. C는 customers의 loadCustomersList(ForEntry)·loadCustomerDetail·getCustomerById, P는 listed_properties의 loadListedPropertiesList(ForEntry)·loadPropertyDetail·getListedPropertyById, S는 schedules의 loadSchedulesList·loadUpcomingSchedulesList·loadSchedulesListForEntry·loadScheduleDetail·getScheduleById. useEntityList.ts와 entityCache.ts 연계. |
| **읽기 주의** | storage.ts의 listActivePayloads·canAccessEntityRow, RLS와 teamShareHides.ts가 본인/공유 경계를 정한다. fetchCustomersList·fetchListedPropertiesList·fetchSchedulesList는 contractAutoComplete 적용 후 persistDueCustomers/Properties/Schedules로 쓰기도 한다. 비서는 확정 전 쓰기가 없는 별도 읽기 분기를 써야 한다. 상세 진입·목록 배지도 읽음이 바뀔 수 있다. |
| **C+ / P+ / S+** | 각각 storage.upsertCustomer / upsertListedProperty / upsertSchedule. resolveActor → 기존 행 검사 → writeEntityRow(신규 INSERT·기존 UPDATE, 미반영 실패) → 반환 행·캐시·postImmediateAlertDispatch → POST /api/alerts/dispatch. 013 소유자·소속 잠금, 019 프로필 권리 보호. C/P는 networkShare.planEntityWrite, S는 scheduleNetworkPolicy.assertScheduleWrite. 별도 고객·매물·일정 CRUD API 없음. |
| **충돌** | 화면 검사는 DB 전체의 고유 제약과 다르다. S+는 editBase를 넘겨야 assertScheduleEditBase가 소유자·수정시각·공유를 비교한다. writeEntityRow의 조건부 updatedAt·공유 비교는 networkScheduleKind(계약·잔금) 분기다. C/P와 모든 일정에 공통인 원자적 동시 수정 방지는 미확인. |
| **D** | storage.deleteCustomer / deleteListedProperty / deleteSchedule → hideForeignSharedRow(타인 공유 숨김) 또는 assertNotSharedBeforeDelete → permanentDeleteRow → 039 permanent_delete_entity. 본인·공유 해제·연결 목록 재검사, 로그·재삽입 차단. 복구 버튼은 계약/일정 상태용이다. |
| **M** | useMatchPool → storage.loadMatchPool → GET /api/match-pool 및 허용된 대체 조회. applyMatchPoolRedaction 유지. matchDisplay.groupedMatchesForCustomer/Property, useMatchAmountFilter, useMatchPrefs. 협업은 별도 useExternalMatches·networkMatchClient → GET /api/network-matches, /api/network-match-alerts. |
| **A** | ScheduleAgendaComposer.performSave → scheduleAgenda.agendaIssue → loadSchedulesList 성공 검사 → agendaConflicts(자기 ID·종료 건 제외, 날짜와 유효한 시각 일치) → S+. ‘합치기’는 같은 시각 저장 허용이며 원본 두 건을 한 건으로 덮어쓰지 않는다. 신규·복구는 종류별 상세 필수, 일반 수정은 requireDetails=false. |
| **I** | inquiryClient.ts → /api/property-inquiries 아래 경로. 인증·참여자·종료/만료·숨김 경계와 요청 ID 검사. SQL 030, 032~034, 037, 041, 048, 051. 팀·채팅 동작은 전부 제외한다. |

### 분류를 바꾼 근거

- **계약완료는 확인 카드로 실행(본인 것만, 팀원·공유받은 것은 목록 화면 안내만), 복구는 상세 화면 안내만**(2026-12-24 7단계, `aiAssistantContract.ts`). 고객 목록 122~126·222행, 매물 목록 112~116·238행 → useListShareActions.complete → storage.completeCustomerContract / completeListedPropertyContract → 028_network_shared.sql 230~268행. 소유자 미삭제 행의 완료 처리와 동시에 팀·협업공유 두 열을 false로 쓴다. 029의 복구는 공개 범위를 다시 정한다. 일정의 visitCompleted와 별개다.
- **검색은 항목 일치만**. 고객 matchesQuery는 여러 항목을 OR로 검사한다. format.ts 108행 이후의 전화·금액은 숫자 부분 일치도 가능하다. 검색 숫자가 전화인지 예산인지 불명확하면 항목을 먼저 묻는다. 매물 matchesPropertyListQuery는 문자열 포함 검사다. 전화 원문은 기기 안에서만 비교하고 모델·음성 응답·기록에 남기지 않는다.
- **오늘·내일 요약은 기존 조회**. DailyAgendaPrompt.tsx 16·26~27행의 목록을 scheduleAgenda.ts 347~350행 agendaUpcomingItems가 오늘부터 모레까지 정렬한다. 비서는 요청일의 본인 미종료 건만 고른다. 15~16·237~244행은 이름 대신 전화번호를 넣을 수 있어 낭독용 텍스트를 별도로 제한한다.
- **비서 자체**. H11은 입력 장치와 처리 흐름의 향후 연결을 설명하는 예외 행이다. 원래 업무가 없으면 실행 목록에 추가하지 않는다. 등록·수정 문장과 저장 버튼의 역할은 C04/C06, P05/P07, K01~06/S17처럼 분리한다.

### 금지 요청과 프로그램 실행

- 요청하지 않은 값 낭독과 여러 고객·매물 일괄 수정은 **제외**다(값은 사용자가 ‘읽어 줘’라고 할 때만 읽는다). 후자는 단일 저장 함수를 여러 번 호출해서도 안 된다. 번호 낭독과 일괄 수정 자체를 지원하는 별도 사용자 메뉴는 미확인이다.
- 규칙의 역할은 의도·항목을 구분하는 데서 끝난다. 예컨대 ‘저장’ 글자를 인식하는 것과 실제 저장은 분리한다. 확인 카드 버튼을 누른 후 C+/P+/S+가 수행하는 검사·DB 반영·캐시·알림은 기존 코드 실행이다. 조회 결과 원문이나 화면 접점에 딸린 알림을 외부 모델에 넘기지 않는다.
- 단계는 홈·이동·사용법 0, 입력 1, 조회 2, 일정 만들기 3, 일정 변경·완료 4, 고객 5, 매물 6, 계약완료(확인 카드)·복구 안내 7이다. 일정 관리의 복구는 계약완료 복구와 구분한다.

## 1. 홈·공통·소식

| ID · 경로와 동작 | 현재 앱 | 비서 처리 | 기존 기능 실행 · 조회·저장/API · 권한/중복/충돌 근거 | 관계 | 복귀 | 확인 |
|---|---|---|---|---|---|---|
| H01 / 인사·상단 내정보/로그인/가입·접근 안내 | 있음 | 화면 안내만 | HomePage.useAuthUser·onMenuClick, RequireAuthModal, AccountSuspendedGate, auth.getCurrentUser. 세션별 분기 | 개 | 닫기 | 코드 |
| H02 / 고객·매물·일정 등록 바로가기 | 있음 | 규칙으로 처리 | HomeUpdatesCarousel의 SHORTCUTS, 각 목록의 ListPageHeader 등록 링크. 홈은 /customers/new·/properties/new·/schedules/new에 from=home. 본인, 이동만 | 없음 | 뒤로 | 코드 |
| H03 하단 홈·고객·매물·일정 탭 | 있음 | 규칙으로 처리 | BottomTabBar.onTabClick, 본인 화면 접근 검사. 배지와 채팅은 분리 | 없음 | 뒤로 | 코드 |
| H04 / 임박 고객 보기·닫기 | 있음 | 규칙으로 처리 | C, deadline.isContractDeadlineActive와 deadlineModalKey. 희망 입주 시작 45~30일 전, 탭 세션 날짜 키. 본인 것만 요약 | 개 분리 | 닫기 | 코드 |
| H05 / 무료 안내·기능 설명 열람/닫기·일주일 숨김 | 있음 | 화면 안내만 | HomePage.closeFreeNotice·FeatureIntroHost·snoozeFeatureIntro. 세션/사용자별 표시, 숨김은 UI에서 선택 | 없음 | 기한 후 | 코드 |
| H06 / 뉴스·시행 법령 탭, 좌우 전환·더 보기·신규 법령 | 있음 | 규칙으로 처리 | HomeUpdatesCarousel·useHomeUpdates, GET /api/home-updates?view=preview, getNewLegal·rememberHomeUpdateTab. 공개 자료, 홈 링크 로그인 분기 유지 | 없음 | 뒤로 | 코드 |
| H07 /updates/[category] 뉴스 최신/이전, 법령 상태·기관·추가 조회·재시도 | 있음 | 규칙으로 처리 | UpdatesPage, isUpdateCategory·isValidDate·parseLegalStatus/Agency, serverHomeUpdates.getNewsPage/getLegalPage, GET /api/home-updates. 유효한 news/legal만 | 없음 | 필터 변경 | 코드 |
| H08 /updates/[category]/[slug] 상세·목록 복귀 | 있음 | 규칙으로 처리 | UpdateDetailPage·getPublicUpdate. 공개된 후보만 선택, 없는 항목 처리 | 없음 | 뒤로 | 코드 |
| H09 소식 원문·후속 원문·첨부 링크 | 조건부 | 화면 안내만 | HomeUpdatesCarousel 상세의 외부 링크. 공개 링크를 화면에서 사용자가 선택 | 타 | 외부 이동 회수 불가 | 조건 |
| H10 전역 비서 이동·열기·닫기·힌트 | 있음 | 규칙으로 처리 | AiAssistantButton·aiAssistant.ts, 로그인 사용자만·관리자 제외·입력줄 숨김. 위치·기기 사용·힌트만 로컬, loginUser/logoutUser가 위치 초기화 | 없음 | 이동/닫기 | 코드 |
| H11 비서 입력·전송 버튼(기반 UI) | 없음(틀만) | 규칙으로 처리 | AiAssistantButton.tsx 417~424행의 입력·마이크·보내기는 disabled. 승인 후 입력만 라우터에 전달한다. 해석은 해당 작업 행을 따른다. | 개 분리 | 초안 취소 예정 | 비활성 확인 |
| H12 전역 로그아웃·정지 계정 처리 | 있음 | 제외 | auth.logoutUser, /api/auth/logout·/api/auth/account-status, 정지 게이트. 계정 전환 시 초안 폐기 | 개 | 재로그인 | 코드 |

## 2. 고객·매물 등록 공통

| ID · 경로와 동작 | 현재 앱 | 비서 처리 | 기존 기능 실행 · 조회·저장/API · 권한/중복/충돌 근거 | 관계 | 복귀 | 확인 |
|---|---|---|---|---|---|---|
| R01 /customers/new · /properties/new 직접 입력, 이전·다음·건너뛰기·취소 | 있음 | 규칙으로 처리 | USE_STEP_REGISTRATION=true, RegistrationStepper·registrationFlow.firstMissingInStep, 고객/매물별 단계 정의. 해당하는 필수 항목 재검사 | 개 분리 | 초안 수정/취소 | 코드 |
| R02 확인 행 선택·고치기·연동된 선택 재확인 | 있음 | 규칙으로 처리 | registrationReview.customerReviewRows/propertyReviewRows, registrationFlow.firstBlockedRow·nextReselectKeys·canRegister. 새 확인 카드에서도 유지 | 개 분리 | 저장 전 재편집 | 코드 |
| R03 빈 양식 보기·복사 | 있음 | 화면 안내만 | BlankFormModal.handleCopy, 클립보드 권한·실패 처리. 저장 API 없음 | 타·개 | 복사 회수 불가 | 코드 |
| R04 메시지 붙여넣기·사진 OCR·기존 초안 반영/초기화(상세 편집 포함) | 조건부 | 화면 안내만 | CustomerForm·PropertyEditor(enableIntake)·useIntakeApply.tsx·intakeParse·registrationIntake, intakeAiLeftover → 기존 화면에서만 조건부 POST /api/intake-ai → sanitizeIntakeAiPatch. 인증·intakeAiGuard. recordIntakeSample → /api/intake-samples/collect 조건부 | 개·타 | 초안 취소, 전송 회수 불가 | 조건 |
| R05 기존 대화 카드 듣기·이전·다음·건너뛰기·수동 계속·적용 | 있음 | 화면 안내만 | IntakeTalkModal.startListening/goNextCard/handleApply·intakeSteps. 기기 권한, 카드 누락 검사. 등록 마이크의 AI 호출 없음 | 개 | 적용 전 취소 | 코드 |
| R06 저장 전 팀/협업 범위 결정 | 조건부 | 제외 | NetworkShareConfirmModal, useHasTeam 및 각 new 페이지의 saveCustomer/saveProperty. 비서는 비공유만 제안, 공유 선택은 기존 화면 | 팀·타 | 나중 해제, 공개 이력 회수 불가 | 조건 |

## 3. 고객

| ID · 경로와 동작 | 현재 앱 | 비서 처리 | 기존 기능 실행 · 조회·저장/API · 권한/중복/충돌 근거 | 관계 | 복귀 | 확인 |
|---|---|---|---|---|---|---|
| C01 /customers 목록·이름/금액/입주일 검색·거래 필터·완료 구분·재시도 | 있음 | 규칙으로 처리 | C·customers/page.tsx의 matchesQuery·format.matchesBudgetSearch·useDealTypeFilter·splitByCustomerShareView·useMatchListOrder. 실명 대조는 앱 내부, 숫자 의미가 모호하면 항목 확인 | 개 분리 | 초기화 | 코드 |
| C02 기존 고객 전화번호 검색 | 있음 | 규칙으로 처리 | C·matchesQuery → format.matchesPhoneSearch. 사용자 입력값을 본인 목록에서만 대조한다. 결과에 번호를 넣지 않고 외부 전송 또는 낭독하지 않는다. | 개 분리 | 검색 초기화 | 코드 |
| C14 고객 목록·상세 전화 걸기 | 있음 | 화면 안내만 | CustomerListCard·CustomerBrief의 전화 버튼 위치만 안내한다. 실제 발신은 사용자가 직접 한다. | 개·타 | 발신 회수 불가 | 코드 |
| C03 전체/비공유/팀공유/협업공유 탭·공유 알림 위치 | 있음 | 화면 안내만 | useCustomerShareView·ListScrollShareTarget·scrollShare, 본인/팀 범위와 필터 복원. 비서는 공유 항목 탐색 안 함 | 팀·타 | 탭 변경 | 코드 |
| C04 /customers/new 조건 문장 해석·유형·방/욕실·평형·거래·금액 범위·무보증·입주·대출/보험/주차/승강기·선호 지역·메모 | 있음 | AI 문장 해석 + 기존 기능 실행 | CustomerRegistrationFlow, customerSteps·customerMissingFields → getMissingCustomerFields, buildCustomerFromDraft. 토지·건물 매매 고정, 매매 주차 제외, 자유문 민감값 차단 | 개 분리 | 초안 취소 | 코드 |
| C05 신규 고객명·필수 연락처 직접 입력 | 있음 | 규칙으로 처리 | CustomerFormFields·customerValidation.getMissingCustomerFields. 이름 선택, 전화 필수. 말한 칸에 규칙으로만 넣고(AI 전송 안 함) 확인 카드에서 저장 | 개 | 화면 재수정 | 코드 |
| C06 신규 등록 검증·확정·완료 화면 | 있음 | 규칙으로 처리 | NewCustomerPage.handleSubmit → duplicateEntity.findCustomerBySamePhone → saveCustomer → C+ → touchRecentCustomer. 숫자 9자리 이상 동일 시 차단. 필수 검증의 7자리 하한과 다름. 비공유·직접 입력 충족 전 저장 불가 | 개 분리 | 재수정, 생성 취소 없음 | 코드 |
| C07 /customers/[id] 브리핑·다시 시도·목록 복귀 | 있음 | 규칙으로 처리 | C·CustomerBrief, 세션 변경·접근 철회 검사. 전체 상세 대신 본인 조건만 요약. 번호·메모 원문 제외 | 개 분리 | 닫기 | 코드 |
| C08 고객 한 건의 비민감 조건 변경 문장·초안 | 있음 | AI 문장 해석 + 기존 기능 실행 | canEdit·startEditing → CustomerForm.handleSubmit → C+. 소유자 한정. 수정 시 같은 번호 힌트가 있으나 신규와 같은 강제 차단은 미확인. 저장은 C15 | 개 분리 | 재수정 | 코드 |
| C15 고객 수정 취소·검증·저장 | 있음 | 규칙으로 처리 | CustomerForm.handleSubmit → getMissingCustomerFields·buildCustomerFromDraft → C+. 자기 ID 제외·소유자 확인, 충돌 시 기존 화면 안내. 취소는 쓰기 없음 | 개 분리 | 재수정 | 코드 |
| C09 목록/상세 팀·협업 전환·공유 일괄 해제 | 조건부 | 제외 | useListShareActions·toggleTeamShare→C+, toggleNetworkShare→setCustomerNetworkShared, clearCustomerAllSharing→028. 소유·멤버·완료 검사 | 팀·타 | 재설정 | 조건 |
| C10 목록 스와이프 계약완료 | 있음 | 확인 카드 + 기존 기능 실행(본인 것만, 복구는 화면 안내) | confirmPending → actions.complete → completeCustomerContract → 028 complete_entity_contract. 소유자, 공유 동시 해제. 공유 건은 항상 제외 | 팀·타 가능 | C11 | 코드 |
| C11 완료 건 복구/수정 | 조건부 | 화면 안내만 | ?restore=1 → confirmRestoreShare → C+ → 029 restore_entity_contract. 완료 상태·소유자·공유 재선택 검사 | 팀·타 | 다시 완료 | 조건 |
| C12 목록/상세 삭제 | 있음 | 제외 | D 경로의 deleteCustomer, getSchedulesByCustomer·expectedLinkedIds, 039. 본인 연결 일정도 삭제, 공유·목록 변경 시 차단/재확인 | 삭·개·팀 | 불가 | 코드 |
| C13 타인 고객 숨기기 | 조건부 | 제외 | D의 hideForeignSharedRow·teamShareHides.hideSharedEntity, 외부 원본 유지 | 팀·타 | 수동 복원 UI 미확인 | 조건 |

## 4. 매물

| ID · 경로와 동작 | 현재 앱 | 비서 처리 | 기존 기능 실행 · 조회·저장/API · 권한/중복/충돌 근거 | 관계 | 복귀 | 확인 |
|---|---|---|---|---|---|---|
| P01 /properties 주소·호실·건물명·유형·거래·입주 검색, 필터·완료·재시도 | 있음 | 규칙으로 처리 | P, propertyListView.selectPropertyList·matchesPropertyListQuery. 앱에서 본인 행 대조, 호실 등 상세값 전송 금지 | 개 분리 | 초기화 | 코드 |
| P02 공유 탭·같은 호실 묶음 펼치기·공유 위치 이동 | 조건부 | 화면 안내만 | useListShareView·TeamPropertyGroupCard·buildPropertyListEntries·planPropertyListReveal. 거래 필터 후 전체/팀 탭 묶음 | 팀·타 | 탭/접기 | 조건 |
| P03 전화 선택·발신 | 조건부 | 화면 안내만 | openPhoneChoice·propertyListPhoneContacts·canRecheckSharedPhone·PropertyPhoneChoiceModal·PropertyBrief. 기존 화면 위치만 안내하며 번호 조회·tel 실행 금지 | 개·타 | 발신 회수 불가 | 조건 |
| P04 목록/상세 주소 길안내 열기 | 있음 | 화면 안내만 | openAddressNavi·PropertyBrief·NaviAppModal. 유효 주소와 외부 앱은 사용자가 확인(N02) | 개·타 | 닫기 | 코드 |
| P05 /properties/new 조건 문장 해석·유형·구조 주소·면적·방/욕실·거래/관리비·입주·옵션·건물/토지 세부 | 있음 | AI 문장 해석 + 기존 기능 실행 | PropertyRegistrationFlow·PropertyEditor·propertySteps·propertyMissingFields, propertyUnitError. 주거형 평형·옵션 응답, 명시 무보증, 토지/건물 구조 주소 예외 | 개 분리 | 초안 취소 | 코드 |
| P06 협력업체 정보·공동현관/호실 암호·민감 메모 입력/보기 | 있음 | 규칙으로 처리 | PropertyEditor·PropertyBrief·PasswordReveal, propertyPasswords.foldDoorPasswordsIntoNotes/notesWithDoorPasswords. 비밀번호 전용 칸은 없고 메모에 적는다. 말한 값은 칸 이름이 있으면 그 칸, 없으면 메모에 넣고 낭독은 ‘읽어 줘’일 때만, AI 전송 시 숫자는 가린다 | 개·타 | 수정 가능, 노출 회수 불가 | 코드 |
| P17 임대인·임차인 연락처 직접 입력 | 있음 | 규칙으로 처리 | PropertyEditor·propertyValidation.hasUsableContact·registrationReview.propertyMissingFields. 기존 신규 검사는 완성 번호 또는 협력업체 번호를 확인한다. 말한 번호를 규칙으로 칸에 넣고 기존 검사를 그대로 적용한다. | 개·타 | 화면 재수정 | 코드 |
| P07 신규 중복 확인·정상 건 저장·완료 후 이동 | 있음 | 규칙으로 처리 | registerFromSteps/handleSubmit → findRegistrationDuplicate → saveProperty → P+. 구조 주소 또는 정규화 주소·호실 검사, 비공유·사용자 직접 입력 충족·카드 저장이 필요. 중복이면 P16 | 개 분리 | 재수정 | 코드 |
| P16 동일 매물 경고 뒤 강제 등록 | 조건부 | 화면 안내만 | properties/new/page.tsx 113·145·234~247행, 상세 handleSave → DuplicatePropertyModal.onConfirm. 비서는 이 콜백과 강제 저장 경로를 호출하지 않는다. | 개 | 저장 뒤 재수정 | 조건 |
| P08 /properties/[id] 브리핑·입주 정보·재시도 | 있음 | 규칙으로 처리 | P·PropertyBrief. 본인 비공유의 비민감 필드만 요약, 원문 메모·비번 제외 | 개 분리 | 닫기 | 코드 |
| P09 매물 한 건의 비민감 조건 변경 문장·초안 | 있음 | AI 문장 해석 + 기존 기능 실행 | startEditing·PropertyEditor·handleSave. 화면의 confirmForeignTeamEdit 대상은 비서에서 차단. 소유자 비공유 건만, 검증·저장은 P18 | 개 분리·팀 경계 | 재수정 | 코드 |
| P18 매물 수정 취소·검증·저장 | 있음 | 규칙으로 처리 | handleSave → getMissingRequiredFields·validateUnitAddress·findDuplicateProperty(자기 제외) → proceedSave·saveProperty → P+. 중복 예외는 P16, 취소 시 미저장 | 개 분리 | 재수정 | 코드 |
| P10 공유 문구 미리보기·호실/추가내용 제외·복사 | 있음 | 제외 | SharePropertyModal, 클립보드 실패 시 수동 복사 안내. 전송 API 없음 | 타·개 | 복사 회수 불가 | 코드 |
| P11 팀·협업 전환/일괄 해제 | 조건부 | 제외 | useListShareActions·toggleTeamShare→P+, setListedPropertyNetworkShared·clearListedPropertyAllSharing. 소유자·팀·완료 검사 | 팀·타 | 재설정 | 조건 |
| P12 목록 계약완료 | 있음 | 확인 카드 + 기존 기능 실행(본인 것만, 복구는 화면 안내) | confirmPending → completeListedPropertyContract → 028 complete_entity_contract. 소유자·공유 해제. 공유 건 제외 | 팀·타 가능 | P13 | 코드 |
| P13 완료 복구·수정 | 조건부 | 화면 안내만 | ?restore=1·confirmRestoreShare → P+ → 029 restore_entity_contract. RPC 소유자/완료 상태·공유 재선택 | 팀·타 | 다시 완료 | 조건 |
| P14 삭제 | 있음 | 제외 | D 경로의 deleteListedProperty·PermanentDeleteConfirmModal. 본인 소유·공유 해제 | 삭·개 | 불가 | 코드 |
| P15 팀 매물 숨기기 | 조건부 | 제외 | D 경로의 hideForeignSharedRow·confirmForeignTeamDelete. 상대 원본 유지 | 팀·타 | 수동 복원 UI 미확인 | 조건 |

### 두 목록·상세의 매칭

| ID · 동작 | 현재 앱 | 비서 처리 | 기존 기능 실행 · 조회·저장/API · 권한/중복/충돌 근거 | 관계 | 복귀 | 확인 |
|---|---|---|---|---|---|---|
| M01 목록 매칭 수·알림 위치·상세 진입 | 있음 | 화면 안내만 | useCustomerMatchCounts/usePropertyMatchCounts, POST /api/customer-match-counts·/api/property-match-counts. scrollMatch·match·extTarget 등 상세 위치, 표시 범위·접근 철회 확인 | 팀·타 | 닫기, 배지 원복 미확인 | 코드 |
| M02 등록된 내 고객과 내 매물의 기존 매칭 보기 | 있음 | 규칙으로 처리 | M, groupedMatchesForCustomer/Property·matchCustomerProperty.ts. 이미 계산 가능한 본인 비공유 후보만 표시. 혼합 집계와 새로운 조건 해석 제외 | 개 분리 | 닫기 | 코드 |
| M03 금액 범위·기본 범위·필터 저장/초기화 | 있음 | 화면 안내만 | useMatchAmountFilter·matchAmountFilter.parseAmountBound·sanitizeMatchFilterPrefs, 상세별 선택. 기존 공유 결과에도 영향 | 팀·타 | 초기화 | 코드 |
| M04 후보 제외·즉시 취소·확인 표시 | 있음 | 화면 안내만 | MatchListPanel·useMatchExcludes.exclude/undo·MatchExcludeUndoToast·useMatchSeen. 외부 쌍은 external.excludeItem 분기, 권한 재조회 | 팀·타 | 제외 취소 가능, 읽음 복귀 미확인 | 코드 |
| M05 팀·사이트·협업 후보 조회/새로고침·연락/문의 | 조건부 | 제외 | M·NetworkMatchSection, verifyNetworkCard·prepareInquiry. 본인 진행 건·외부 공개 범위/동의 재검증, /api/property-inquiries/prepare | 타·팀·개 | 발신 회수 불가 | 조건 |

## 5. 일정 목록과 새 입력

| ID · 경로와 동작 | 현재 앱 | 비서 처리 | 기존 기능 실행 · 조회·저장/API · 권한/중복/충돌 근거 | 관계 | 복귀 | 확인 |
|---|---|---|---|---|---|---|
| S01 /schedules 예정·월/일 이동·휴일·날짜 복귀 | 있음 | 규칙으로 처리 | S·agendaUpcomingList·agendaMonthGroups·useAgendaReturn, GET /api/korean-holidays. 본인 예정과 날짜 미정, 전체·기록 조회와 구분 | 개 분리 | 닫기 | 코드 |
| S02 기록 펼치기·더 읽기·검색·재시도 | 있음 | 규칙으로 처리 | useScheduleHistory·loadScheduleHistoryPage·agendaRecords·matches. 일정명/고객/장소/메모/공동중개/매물 주소 대조. 비서는 본인 안전 필드만, 일부 결과를 전체로 표현 금지 | 개 분리 | 검색 지우기 | 코드 |
| S03 오늘 이후 날짜의 + ·일정 추가 화면 | 있음 | 규칙으로 처리 | SchedulesPage.goAdd·agendaNewHref·agendaFixedDate. 유효 날짜·로딩/실패 검사, 시간 확정 전 진행 잠금 | 없음 | 뒤로 | 코드 |
| S04 상세 열기·목록 위치 유지 | 조건부 | 규칙으로 처리 | /schedules/[id]?from=schedules, loadScheduleDetail. 본인 식별 후 열기, 팀 markShareRowSeen은 대행 금지 | 개 분리 | 뒤로 | 조건 |
| S05 목록 스와이프 종료·완료 상태 복구 진입 | 있음 | 규칙으로 처리 | confirmPending → S+ visitCompleted=true, 완료 건은 restore=1. 타인 편집 UI 확인 분기는 비서 제외. 상세와 달리 목록에서는 editBase 전달 없음 | 개 분리 | 재편집·저장 | 코드 |
| S06 팀 공유 토글/공유 배지 | 조건부 | 제외 | toggleTeamShare·setScheduleWorkspaceShared·blockScheduleShare. 소유자·workspace·공유 상태·협업 사본 검사 | 팀·타 | 조건부 해제 | 조건 |
| S07 스와이프·상세 삭제 또는 팀 일정 숨김 | 있음 | 제외 | D 경로의 deleteSchedule, 039 공유 중 삭제 차단. 타인은 본인 숨김 처리 | 삭·팀·타 | 영구 삭제 불가역, 숨김 복원 UI 미확인 | 코드 |
| S08 /schedules/new 직접 입력·종류 선택·날짜/시간·수정/취소 | 있음 | 규칙으로 처리 | ScheduleNewEntry → ScheduleAgendaComposer.beginKind/patch, ScheduleDateTimePicker·validDate/validTime·A. 날짜별 추가 시 고정일 유지 | 없음 | 초안 취소 | 코드 |
| S09 기존 대화 입력·마이크/문자 전환·다시 듣기·이전·취소·직접 전환 | 있음 | 화면 안내만 | beginChat/send·collectAgendaAnswer/collectFixedDateAnswer·undoVoice·stopAndDirect·useAgendaVoice. 단계형, 권한/가시성 처리. 기존 확인 답변은 performSave 가능, 비서에 연결 금지 | 개 | 저장 전 취소 | 코드 |
| S10 기존 기타 일정 AI 정리 | 조건부 | 화면 안내만 | scheduleAiInput, 제목+내용 200자 내·내용 존재·가림 검사·aiCalls 제한 → POST /api/schedule-ai → reserve_schedule_ai → callAiJson. 실패 시 원문 확인 | 개·타 | 전송 회수 불가 | 조건 |
| S11 고객 검색·최근/매칭/내 고객 선택·직접 입력으로 변경 | 있음 | 규칙으로 처리 | ScheduleLoadSheet·customerLoadTabs·C. 이름은 로컬 일치, 동명이인 선택, 비서는 전화·팀·타인 후보 제외 | 개 분리 | 재선택 | 코드 |
| S12 주소 직접 입력·매물 검색/선택·해제 | 있음 | 규칙으로 처리 | ScheduleLoadSheet·propertyLoadTabs·P·selectProperty. 내 매물/허용된 매칭만, 본인 확인, 종류별 단일 사본. 방문 다중은 V02 | 개 분리 | 재선택 | 코드 |
| S13 공동중개 여부·상호·전화 변경 | 조건부 | 제외 | agendaHasJointBrokerage·agendaJointPhoneToSave. 계약·잔금의 타인 정보. 연락처 직접 입력은 S18 | 개·타 | 화면 재수정 | 조건 |
| S18 일정 선택 연락처 직접 입력 | 조건부 | 규칙으로 처리 | ScheduleAgendaComposer·cleanAgendaPhone·agendaContactToSave. 등록 고객은 전화 사본을 저장하지 않는다. 말한 번호는 규칙으로 해당 칸에 넣는다 | 개 | 화면 재수정 | 조건 |
| S14 거래 종류·보증금/가격·월세·메모 추가 | 있음 | AI 문장 해석 + 기존 기능 실행 | agendaHasDeal(계약·잔금·입주)·performSave. 월세일 때 월세액, 다른 종류 잔여값 제거. 비서는 모호한 단위 재질문 | 개 분리 | 재수정 | 코드 |
| S15 계약·잔금 협업 매물 선택 | 꺼짐 | 제외 | useScheduleNetworkProperties·SCHEDULE_NETWORK_PICKER_ENABLED=false, GET /api/schedules/network-properties 비활성 시 404. 기존 사본도 privateNetworkSchedule 검사 | 팀·타 | 미실행 | 조건 |
| S16 겹침 안내·시간 변경·같은 시각 추가 선택 | 있음 | 규칙으로 처리 | A·changeConflict·groupAgenda. 실패 시 중단, ‘합치기’ 선택 후에도 비서 최종 저장 필요. 팀 일정 충돌은 내용 비공개, 동일 시각 선택만으로 저장하지 않음 | 팀 가능 | 저장 전 취소, 이후 재수정 | 코드 |
| S17 신규·수정 검증, 취소·최종 저장 | 있음 | 규칙으로 처리 | A·performSave 232~305행. agendaIssue·전체 목록 충돌 확인 후 S+. 수정은 editBase 검증, 저장 직전 계정·공유·시각 확인. 취소 시 쓰기 없음 | 개 분리 | 재수정 | 코드 |

### 종류별 신규 저장 조건

아래는 날짜와 시각이 공통 필수다. ‘고객’은 기존 검사에서 연결 고객·직접 이름·연락처 숫자 중 하나, ‘주소’는 장소 문자열 또는 선택 매물이다. 비서는 전화번호만으로 고객을 만들지 않는다.

| ID · 종류 | 현재 앱 | 비서 처리 | 기존 기능 실행 · 값·저장·검사 근거 | 관계 | 복귀 | 확인 |
|---|---|---|---|---|---|---|
| K01 기타 other | 있음 | AI 문장 해석 + 기존 기능 실행 | A·agendaMissingField. 업무명도 필수, 내용 선택. 별도 일정 AI 재호출 없음 | 개 분리 | 재수정 | 코드 |
| K02 계약서 작성 contract | 있음 | AI 문장 해석 + 기존 기능 실행 | A·agendaHasAddress·agendaHasDeal. 고객 또는 주소, 거래 조건 선택. 계약완료 RPC와 무관 | 개 분리 | 재수정 | 코드 |
| K03 잔금 balance | 있음 | AI 문장 해석 + 기존 기능 실행 | A. 고객 또는 주소, 거래·금액 선택. 입금·금전 이체 기능 없음 | 개 분리 | 재수정 | 코드 |
| K04 입주 moveIn | 있음 | AI 문장 해석 + 기존 기능 실행 | A. 고객 또는 주소, 거래·금액 선택. 공동중개 입력 대상 아님. 입주 주소 카드 유지 | 개 분리 | 재수정 | 코드 |
| K05 임장 outing | 있음 | AI 문장 해석 + 기존 기능 실행 | SCHEDULE_KINDS·A. 고객 칸 없음, 임장 주소/선택 매물 필수. 선택 시 연락처 자동 채움 경로는 비서에 허용하지 않음 | 개 분리 | 재수정 | 코드 |
| K06 고객 방문 visit | 있음 | AI 문장 해석 + 기존 기능 실행 | A. 고객 필수, 새 양식은 매물 0~6곳. visitNotes·visitMemoFields로 장소와 메모 보존. 장소가 없어도 선택값을 강요하지 않음 | 개 분리 | 재수정 | 코드 |

## 6. 방문 일정·상세·길안내

| ID · 경로와 동작 | 현재 앱 | 비서 처리 | 기존 기능 실행 · 조회·저장/API · 권한/중복/충돌 근거 | 관계 | 복귀 | 확인 |
|---|---|---|---|---|---|---|
| V01 /schedules/new 방문지 직접 입력·수정·도착시각 자동/직접 선택 | 있음 | 규칙으로 처리 | VisitPropertyPicker.saveDraft·visitDirectPrepare. 신규는 openVisitSheet에서 시간 선확정, 직접 방문지는 주소 필수. assignVisitSlotTimes는 자동 +30분, 상한 23:59. 주소 검색은 V15 | 개 분리 | 초안 취소 | 코드 |
| V15 방문 주소 검색·결과 선택 | 있음 | 화면 안내만 | VisitPropertyPicker → GET /api/geocode. 빈 검색어 차단, 검색과 주소 적용은 사용자가 직접 선택한다. | 개·타 | 초안 변경, 전송 회수 불가 | 코드 |
| V02 내 매물 불러오기·복수 선택·초안에서 빼기·순서 조정 | 있음 | 규칙으로 처리 | P·addVisitSlot/visitSlotKey·moveVisitSlot·assignVisitSlotTimes·buildRouteSummary. 슬롯 키 중복/7번째 거절. A에서 새로 연결한 매물 재조회·완료 확인, 기존 사본은 별도 보존. 원본 삭제 없음 | 개 분리 | 재배열 | 코드 |
| V03 팀·외부 매칭 매물 가져오기 | 조건부 | 제외 | VisitPropertyPicker·useVisitNetworkProperties → M·external.verify, 외부 사본 주소/접근 확인. S15와 별도 | 타·팀·개 | 초안 취소 | 조건 |
| V04 직접 입력 방문지를 내 매물로 등록/이어하기 | 조건부 | 화면 안내만 | VISIT_REGISTRATION_ENABLED·ownsVisitDraft → VisitListingBatch → assertVisitRegistrationSource·readVisitRegistrationListings·visitListingId/Check → P+ createForVisit. 일정 저장 뒤 독립 비공개 저장, 다른 거래 예외·응답 유실 확인 | 개·타 가능 | 일정 유지, 매물 재수정 | 조건 |
| V05 /schedules/new?customerId=… 또는 ?legacy=1 고객/고객없음·명칭·날짜/시간 | 있음 | 화면 안내만 | ScheduleCreateInner·getCustomerById·applyCustomerDealType·resetCustomer. 게스트 명칭 또는 고객 선택, 날짜·시간 필수 | 개 | 초안 취소 | 코드 |
| V06 구형 방문 매물 추가·불러오기·매칭·삭제/순서·도착시각·구간 보기 | 있음 | 화면 안내만 | PropertyEditor·PropertyLoadPicker·MatchingPropertyPickModal·swapProperty·arriveTime.ts·distance.ts. MAX_SCHEDULE_PROPERTIES=6, 초안에서만 제거 | 개·팀 가능 | 재편집 | 코드 |
| V07 구형 동선 등록 | 있음 | 화면 안내만 | handleSubmit·findPropertiesValidationIssue → useLegacyScheduleConflict.confirm → S+ → POST /api/navi-meeting-samples/collect·touchRecentCustomer → 상세. 중복 조회 실패 중단 | 개 | 재수정, 표본 전송 회수 불가 | 코드 |
| V08 /schedules/[id] 새 상세·방문 카드 펼치기·새로 읽기 | 있음 | 규칙으로 처리 | S→ScheduleAgendaDetail·ScheduleAgendaView. scheduleKind 존재, 로그인·유실 재검사. 원문 연락처·외부 사본은 요약 제외 | 개 분리 | 닫기 | 코드 |
| V09 새 일정 한 건 수정 문장·복구 초안 | 있음 | AI 문장 해석 + 기존 기능 실행 | ScheduleAgendaComposer(existing,restore) → A·S+(editBase). 날짜·시각·대상 변경값만 해석. 방문 메모만 바꾸면 사본/도착시간 유지. 취소·저장은 S17 | 개 분리 | 재수정 | 코드 |
| V10 새 일정 완료·방문 종료 버튼 실행 | 있음 | 규칙으로 처리 | ScheduleAgendaView.run → S+(next,undefined,item), visitCompleted=true. 완료 건 복구 저장은 false, 타인 확인 분기 제외 | 개 분리 | V09 | 코드 |
| V11 고객·현장·매물 전화 버튼 위치 안내 | 조건부 | 화면 안내만 | ScheduleAgendaDetail·VisitPhoneModal·visitContacts·등록 고객 최신 번호 또는 일정 사본. tel 링크 | 개·타 | 발신 회수 불가 | 조건 |
| V12 구형 상세 고객/매물 보기·수정·복구 | 있음 | 화면 안내만 | scheduleKind 없음 → ScheduleDetailInner.handleSave, findPropertiesValidationIssue·legacyConflict.confirm(자기 제외) → S+·touchRecentCustomer. 구형 그대로 유지 | 개 | 재수정 | 코드 |
| V13 구형 상세 순서 즉시 교환·길안내 시작/다음 | 있음 | 화면 안내만 | handleViewSwap → swapPropertySlots·buildRouteSummary → S+. goToNavStep·singleNavStartedKey의 단일 30분 완료 문구는 visitCompleted 저장과 별개 | 개 | 순서 재교환 | 코드 |
| V14 구형 공유·삭제·숨김 | 조건부 | 제외 | SharePropertyModal·setScheduleWorkspaceShared·runDelete → D, 팀원/소유 검사. 새 상세의 공유·삭제는 S06~07 | 삭·팀·타 | 공유 해제, 삭제 불가역 | 조건 |
| N01 /navi 요청·현장 모드 열기 | 조건부 | 화면 안내만 | 단독 page 없음. 목록은 /schedules, /navi/[scheduleId]는 FieldLeadPage·getScheduleById, 미발견/매물 0개면 일정 이동. /navi 자체 리디렉션 미확인 | 개 분리 | 뒤로 | 조건 |
| N02 현재 주소·다음 매물 네비, 앱 선택/취소 | 조건부 | 화면 안내만 | FieldLeadPage.openCurrentNavi/goNextWithNavi 및 새 상세 launch, useNaviLaunch·visitCanNavigate·openNavi·GET /api/geocode. 티맵/네이버 지도/카카오맵, 기억·카카오내비 꺼짐 | 개·타 | 외부 전달 회수 불가 | 조건 |
| N03 현장 단계 선택·브리핑·홈 복귀 | 있음 | 화면 안내만 | FieldLeadPage.setStep·PropertyBrief·RouteSummaryCard·router.push. 현장 탭 숨김, 진행은 화면 상태 | 개 | 재선택 | 코드 |
| N04 현장 고객 전화 버튼 위치 안내 | 조건부 | 화면 안내만 | FieldLeadPage·PhoneChip, 번호 존재 분기, 발신은 기기 | 개·타 | 회수 불가 | 조건 |

## 7. 채팅·문의

| ID · 경로와 동작 | 현재 앱 | 비서 처리 | 기존 기능 실행 · 조회·저장/API · 권한/중복/충돌 근거 | 관계 | 복귀 | 확인 |
|---|---|---|---|---|---|---|
| T01 /chat 목록·검색·계속 찾기·더 보기·재시도·방 열기 | 있음 | 화면 안내 + 읽기(안 읽은 문의 요약, 읽음 처리 없음) | ChatListView·I 경로의 listThreads → GET /api/property-inquiries, cursor·계정 세대·목록 캐시. 미읽음은 loadUnread → GET /unread | 타·개 | 검색 초기화 | 코드 |
| T02 좌/우 밀어 방 숨기기 | 있음 | 제외 | confirmHide → I 경로의 hideInquiryThread → POST /[threadId]/hide. 마지막 메시지·요청 ID·참여자 검사. 상대 기록 유지 | 타·개 | 새 메시지/재문의 시 재등장 | 코드 |
| T03 /chat/new 문의 대상 확인·기존 방 복귀 | 조건부 | 제외 | DraftChat.refresh·I 경로의 prepareInquiry → POST /prepare. 접근·공개 상태 재확인 | 타·개 | 취소 | 조건 |
| T04 첫 메시지 전송 | 있음 | 제외 | DraftChat.send·I 경로의 createInquiry → POST /api/property-inquiries → create_property_inquiry. clientRequestId 재전송 구분 | 타·개 | 전송 회수 불가 | 코드 |
| T05 /chat/[threadId] 최신·과거·새 메시지·맨 아래·재접속 | 있음 | 제외 | ChatThreadView·I 경로의 loadLatestMessages/loadOlderMessages/loadMessageDelta → GET /[threadId]/messages, useInquiryRealtime·가시성·커서·수명 검사 | 타·개 | 닫기 | 코드 |
| T06 읽음·상대 읽음 상태 확인 | 조건부 | 제외 | I 경로의 markMessagesRead/loadReadStatuses → POST /[threadId]/read 및 /read-status. 보이는 수신 메시지·참여자·중복 ID, mark_property_inquiry_read 또는 051 mark_inquiry_read_and_ack | 타·개 | 원복 미확인 | 조건 |
| T07 답장·실패 재전송·대기 취소 | 있음 | 확인 카드 + "보내기" 말로만 실행(기존 대화방 한정, 새 채팅 제외) | dispatchOutbox·resendOutbox·cancelOutbox → I 경로의 sendInquiryMessage → POST /[threadId]/messages. 진행/요청 ID·거래 종료·만료 검사 | 타·개 | 미발송 취소만 | 코드 |
| T08 연결 카드·공개 번호 전화·종료 안내 | 조건부 | 제외 | InquiryOwnMiniCard·InquiryMatchCards·ChatThreadView의 tel, 공개 동의·종료 분기. 033 및 /api/cron/inquiry-cleanup의 보관 정리 | 개·타 | 발신/정리 회수 불가 | 조건 |

## 8. 로그인·계정·소개·약관

| ID · 경로와 동작 | 현재 앱 | 비서 처리 | 기존 기능 실행 · 조회·저장/API · 권한/중복/충돌 근거 | 관계 | 복귀 | 확인 |
|---|---|---|---|---|---|---|
| U01 /login 설치법·가입/약관 이동 | 있음 | 화면 안내만 | LoginPageInner·InstallAppGuide, 공개 화면·기기 분기. 로그인 전 비서 없음 | 없음 | 뒤로 | 코드 |
| U02 로그인·자동 로그인 설정·가입 완료 안내 확인 | 있음 | 제외 | handleSubmit→auth.loginUser → POST /api/auth/login, loginPrefs·세션 검사·위치 초기화 | 개 | 로그아웃/재설정 | 코드 |
| U03 비밀번호 찾기/재설정 | 있음 | 제외 | handleFind → resetPasswordWithHint → POST /api/auth/reset-password, authResetAttempts·힌트 검증 | 개 | 재설정만 | 코드 |
| U04 /signup 필수 동의·선택 전화 공개·상세/약관 복귀 | 있음 | 제외 | SignupConsentPage.goNext·signupConsentFlow, 필수 누락 시 차단, 선택 기본 해제 | 개·타 | 제출 전 변경 | 코드 |
| U05 /signup/input 아이디 확인·가입 | 있음 | 제외 | SignupInputPage·signupValidation·checkUsername → POST /api/auth/check-username·registerUser → /api/auth/register. 동의 인계·023 재가입·선택 동의·이벤트 잠금 | 개·타 | 가입 취소 불가 | 코드 |
| U06 /account 내 정보·요금·힌트 보기 | 있음 | 제외 | AccountPage·getCurrentUser·PlanBadge·PasswordReveal·/api/auth/account-status. 본인 확인 | 개 | 닫기 | 코드 |
| U07 /account/edit 업장·이름·전화·힌트 변경 | 있음 | 제외 | handleSubmit → auth.updateProfile → POST /api/auth/update-profile. 본인 입력 검증, ID 편집 불가 | 개 | 재수정 | 코드 |
| U19 고객·매물·일정의 전화번호 변경 대행 | 있음 | 규칙으로 처리 | CustomerFormFields·PropertyEditor·ScheduleAgendaComposer. 사용자가 칸 이름을 말한 경우에만 그 칸을 바꾸고 확인 카드에서 저장한다(2026-12-22 결정). | 개·타 | 화면 재수정 | 코드 |
| U08 등록 번호 공개 동의·철회·충돌 재조회 | 있음 | 제외 | loadPublicContact/savePublicContactConsent → GET/PUT /api/account/public-contact. 035 번호/버전 검사, 변경 시 동의 무효, 409 재확인 | 개·타 | 철회 가능 | 코드 |
| U09 팀 정보·멤버·코드 보기/복사 | 조건부 | 제외 | workspace.fetchWorkspaceStatus → GET /api/workspace/status·copyCode, 팀 소속 및 만료 확인 | 팀·타 | 복사 회수 불가 | 조건 |
| U10 팀 생성·코드로 참여 | 있음 | 제외 | createWorkspace/joinWorkspace → POST /api/workspace/create·/join. 소속 중복·코드 만료 검사, 생성 시 migrateUserDataToWorkspace | 팀·타 | 직접 나가기 없음 | 코드 |
| U11 코드 재발급·팀명 변경 | 있음 | 제외 | reissueShareCode/renameWorkspace → POST /api/workspace/reissue·/rename. 동의/소속·이름 검사 | 팀·타 | 이름 재수정, 구 코드 복원 미확인 | 코드 |
| U12 팀 나가기 문의 | 있음 | 제외 | AccountPage의 leaveOpen 안내. 이메일 문의, 즉시 나가기 API 없음 | 팀·타 | 닫기 | 코드 |
| U13 탈퇴/계정 삭제(로그아웃은 H12) | 있음 | 제외 | handleDelete → auth.deleteAccount → POST /api/auth/delete-account, 확인 문구·본인 세션·023. deleted_accounts 보관, 비공유 등 대상 행 삭제 표시·removeMemberKeepSharedData·인증 정지 | 삭·개·팀 | 탈퇴 자체 복구 미확인 | 코드 |
| U14 /about 서비스 소개·#guide 항목 열람 | 있음 | 규칙으로 처리 | SiteFooter·AboutPage·GuideItem. 공개, 현재 코드와 일치하는 사용법만 설명 | 없음 | 뒤로 | 코드 |
| U15 소개의 이메일 문의·사업자 연락 | 조건부 | 제외 | AboutPage의 mailto·SiteFooter 연결. 외부 앱에서 사용자 작성 | 타·개 | 전송 회수 불가 | 조건 |
| U16 /terms 이용·개인정보·광고·면책 탭·복귀 | 있음 | 화면 안내만 | TermsPageInner·tabFromSearch·termsBackHref. tab=service/privacy/ads/disclaimer, from=login/signup 보존. 동의 대행 금지 | 없음 | 탭/뒤로 | 코드 |
| U17 광고 동의 안내·설치/브라우저 설정 | 조건부 | 화면 안내만 | AppShell·AdConsentNotice·InstallAppGuide. 기기·광고 게이트. dismiss가 localStorage에 표시 기록 저장, 실제 노출 미확인 | 개·타 | 기기별 미확인 | 조건 |
| U18 /admin 전체 및 관리자 API | 있음 | 제외 | 관리자 page.tsx의 Tab·관리자 세션, AppShell.isAdmin 배제. 관리자 하위 31경로는 현황표에만 수록 | 삭·팀·개·타 | 세부 미확인 | 경로 확인 |

## 9. 일정 안내와 알림

| ID · 동작 | 현재 앱 | 비서 처리 | 기존 기능 실행 · 조회·저장/API · 권한/중복/충돌 근거 | 관계 | 복귀 | 확인 |
|---|---|---|---|---|---|---|
| B01 오늘·내일 일정 브리핑 및 기존 3일 일정 상세/전체 연결 | 있음 | 규칙으로 처리 | S·DailyAgendaPrompt·agendaUpcomingItems·agendaDayGroups. 서울 오늘 또는 내일만 필터링, 종료 제외. 이름 누락 시 번호 대신 ‘고객명 없음’. 본문·숫자 임의 낭독 금지 | 개 분리 | 닫기 | 코드 |
| B02 팝업 닫기·오늘 하루 안 보기 | 있음 | 화면 안내만 | DailyAgendaPrompt.close/hide·shouldShowDailyAgenda, localStorage 사용자·날짜 키. 비서 임의 표시 차단 금지 | 없음 | 다음 날 | 코드 |
| B03 기기 알림 허용·나중에·계정 화면 켜기/끄기 | 조건부 | 화면 안내만 | PushPermissionPrompt·AccountNotificationSettings.toggle·requestWebNotificationPermission·pushClient.subscribeWebPush/unsubscribeWebPush, POST /api/push/subscribe·/api/push/unsubscribe. iOS Safari 설치 여부·브라우저 권한·사용자 설정 | 개·타 | 설정 변경, 거절은 기기에서 | 조건 |
| B04 팀·매칭·문의 배지/배너 보기·누르기·닫기 | 조건부 | 읽기만(개수, 읽음·확인 처리 없음) | AlertUxHost·AlertBanner·TeamAlertsSync·InquiryUnreadSync, GET /api/network-match-alerts·/api/property-inquiries/unread. 권한·세대·경로 검사, 표시와 읽음 분리 | 팀·타·개 | 배지 원복 미확인 | 조건 |
| B05 배너 중복 선점·여러 기기 확인 동기화 | 조건부 | 제외 | claimServerBanner → POST /api/alerts/banner-claim(049), alertAcknowledgements·alertAuth → GET/POST /api/alerts/acknowledgements·GET /api/alerts/preview. 050~051 수신자·사건 키·순번, 로컬/시험 허용 분기 | 팀·타 | 수동 취소 미확인 | 조건 |
| B06 저장 뒤 즉시 알림·예약 발송·푸시 열기 | 조건부 | 제외 | postImmediateAlertDispatch → POST /api/alerts/dispatch, GET /api/cron/alerts·alert_push_log, notificationNavigation. 서버 대상·구독·중복 검사. 비서의 별도 발송 금지 | 팀·타·개 | 발송 회수 불가 | 조건 |

## 10. 누락 점검

- 기존 123행을 보존하고 전화·연락처 입력·검증·강제 등록 등 처리 방식이 다른 조작을 별도 행으로 분리했다. 총 132개 행 중 규칙으로 처리 41개, AI 문장 해석 + 기존 기능 실행 12개, 화면 안내만 38개, 제외 41개다(2026-12-22 연락처·비밀번호 입력 결정으로 C05·P06·P17·S18·U19가 ‘규칙으로 처리’로 바뀜). 이는 분류 건수이며 실제 AI 호출 비율은 미확인이다.
- 경로 24개를 현황표와 대조했다. 홈·소식 3, 고객 3, 매물 3, 일정 3, 현장 1, 채팅 3, 로그인/가입 3, 계정 2, 소개/약관 2, 관리자 1이다. /ads.txt와 /api/app-version은 화면이 아니다. 단독 /navi 화면과 /customers·/properties의 별도 수정 경로를 만들지 않는다.
- 6종 일정, 기본/구형 동선, 스와이프와 팝업, 등록 뒤 추가 처리, 완료와 복구, 삭제와 숨김, 재시도·알림·권한을 확인했다. 메뉴가 없거나 화면의 검사와 저장이 섞인 경우에는 임의 구현을 가정하지 않는다.
- 미확인 항목은 운영 DB 적용·실배포·실발송·실기기·단독 /navi 리디렉션·관리자 상세 권한·동시 쓰기 보장 범위다. 이 조사로 사용자의 모든 접근 상태를 실행 검증한 것은 아니다.

## 11. 후속 후보

| 범위 | 이번 연결 목록에서 제외한 항목 |
|---|---|
| 기존 화면에서 해당 동작 미확인 | 뜻으로 찾는 복합 검색 · 앞선 검색 결과를 기억하는 연속 대화 · 매물 간 비교 · 가격 변경 가상 매칭 · 아침 업무 브리핑의 신규 항목 · 업무 누락 확인 |
