# 일정·고객·방문 매물 필드 사용표

기준은 2026-12-20 main 50bf9f1의 `src/lib/types.ts`와 실제 입력·저장·조회 코드다. 샘플 설명은 [샘플 확인표](SCHEDULE_SAMPLE_CHECKLIST.md)에 있다.

- **현재 사용**은 입력·저장 외에 표시, 계산, 권한, 연결, 검색 중 하나 이상에 실제 사용처가 있다는 뜻이다. 조건이 맞아야 보이는 항목도 포함한다.
- **옛 값이라 읽기만 함**은 과거 기록의 값을 대신 읽거나 원래 값만 보존한다. 새 입력으로 의미 있는 값을 만드는 경로가 없다.
- **사용하지 않음**은 해당 필드에 대해 현재 코드에서 유효한 쓰기·읽기·동작을 찾지 못했다. 타입 선언, 빈 기본값, 무조건 복사만으로 사용 중이라 판단하지 않았다. 삭제해도 된다는 뜻은 아니다.
- **확인 필요**는 다른 객체에선 쓰지만 일정 매물 사본에서 독립적인 용도가 확인되지 않은 경우다.

## 읽는 방법

- 공통 작성 정보는 세 자료에 한 번만 센다. 배열·객체 자체와 그 안의 필드를 구분한다. 같은 구조가 반복되면 한 번만 적고, 유형별 임대료는 실제 키별로 펼쳤다. 아래 합계는 DB 행 수가 아니다.
- 파일은 기본적으로 `src/lib/파일명.ts`, 화면 컴포넌트는 `src/components/파일명.tsx`, `app/…/page`는 `src/app/…/page.tsx`다. # 뒤는 함수·컴포넌트이며 줄 번호는 기준 커밋에서의 예시다. 아래 각 표의 공통 경로도 해당 행의 근거다.
- 일정 작성은 `ScheduleAgendaComposer#performSave`, 직접 입력 시트는 `VisitPropertyPicker#VisitPropertyPicker`, 일정 상세는 `ScheduleAgendaDetail#ScheduleAgendaView`, 목록은 `app/schedules/page#SchedulesPage`와 `scheduleAgenda#agendaListSummary`다. 고객 카드는 `scheduleAgenda#agendaCustomerLines`, 고객 불러오기는 `ScheduleLoadSheet#ScheduleLoadSheet`와 `scheduleLoadSheet#customerLoadRow`다.
- 고객 작성은 `CustomerForm#CustomerForm` → `customerFromDraft#buildCustomerFromDraft` → `storage#upsertCustomer`다. 고객 조건이 카드에 일부만 나와도 매칭 함수가 원본의 다른 조건을 읽을 수 있다.
- 매물 사본은 `PropertyLoadPicker#applyListedToProperty` 또는 `visitScheduleProperties#newVisitSlot`에서 시작한다. `storage#upsertSchedule`이 일정 JSON 안에 함께 저장한다. 매칭과 공개 변환에서 매물 원본만 읽는 경우 그 차이를 적었다. 방문에 저장한다고 원본 매물로 등록되는 것은 아니다.
- 테이블 열 `id`, `user_id`, `created_by`, `created_by_name`, `workspace_id`, `workspace_shared`, `workspace_share_generation`, `created_at`, `updated_at`은 아래 식별·작성·공유·시각 행과 대응한다. `payload`는 본문 전체이고 고객의 `network_shared`는 별도 열이다. `storage#enrichSchedule`·`enrichCustomer`가 서버 기준을 합친다. 운영 데이터의 개별 값은 이 문서에 넣지 않았다.

| 범위 | 현재 사용 | 옛 값이라 읽기만 함 | 사용하지 않음 | 확인 필요 | 합계 |
|---|---:|---:|---:|---:|---:|
| 공통 DB 저장 열 | 3 | 0 | 0 | 0 | 3 |
| 공통 작성 정보 | 6 | 0 | 0 | 0 | 6 |
| 일정 | 23 | 0 | 1 | 0 | 24 |
| 이동 구간 | 4 | 0 | 0 | 0 | 4 |
| 고객 | 39 | 2 | 1 | 0 | 42 |
| 방문 매물 | 54 | 1 | 6 | 3 | 64 |
| 공동중개 사무소 | 3 | 0 | 0 | 0 | 3 |
| 구조화 주소 | 7 | 0 | 0 | 0 | 7 |
| 원본 매물을 불러올 때 함께 넘어올 수 있는 정보 | 1 | 0 | 0 | 4 | 5 |
| 건물 호수 | 5 | 0 | 0 | 0 | 5 |
| 유형별 화장실 | 0 | 0 | 3 | 0 | 3 |
| 유형별 면적 | 0 | 0 | 0 | 3 | 3 |
| 유형별 임대료 | 0 | 0 | 10 | 0 | 10 |
| **합계** | 145 | 3 | 21 | 10 | 179 |

## 공통 DB 저장 열 · `Storage`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 저장 본문 `payload` | 고객·일정 저장 | 화면이 읽는 JSON | 각 필드의 저장과 조회 | 현재 사용 | 방문 매물은 일정의 properties 안에 있음 · `storage#upsertSchedule` · `storage#upsertCustomer` |
| 삭제 시각 `deleted_at` | 보관·탈퇴 | 관리자 보관함 | 일반 목록 제외·복원 | 현재 사용 | 영구 삭제 이력은 별도 테이블 · `storage#listActivePayloads` · `app/api/admin/deleted/route.ts#__POST_handler` |
| 삭제한 계정 `deleted_by` | 탈퇴 등 보관 처리 | 일반 화면에 표시 안 함 | 삭제자 기록·복원 때 비움 | 현재 사용 | `app/api/auth/delete-account/route.ts#__POST_handler` · `app/api/admin/deleted/route.ts#__POST_handler` |

## 공통 작성 정보 · `SharedMeta`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 소속 팀 `workspaceId` | 팀 소속으로 결정 | 공유 영역 | 팀 범위 구분 | 현재 사용 | 서버 workspace_id 우선 · `storage#enrichCustomer:731` · `storage#enrichProperty:747` |
| 작성자 ID `createdBy` | 최초 저장 | 팀원 구분 | 다른 작성자 확인·등록 권한 | 현재 사용 | `visitScheduleProperties#visitOwnerLabel:23` · `scheduleNetworkProperties#isScheduleNetworkCustomer:16` |
| 작성자 이름 `createdByName` | 작성 계정 | 목록·매물 소유자 | 공유자 이름 표시 | 현재 사용 | `visitScheduleProperties#visitOwnerLabel:24` · `storage#enrichCustomer:729` |
| 작성 사무소 `createdByShopName` | 저장 당시 프로필 | 매칭 상대 정보 | 공동중개 연락처 표시 | 현재 사용 | `storage#upsertSchedule:2186` · `matchAgencyContact#resolveMatchAgencyContact:51` |
| 작성 사무소 번호 `createdByPhone` | 저장 당시 프로필 | 매칭 상대 연락처 | 공동중개 전화 연결 | 현재 사용 | `storage#upsertSchedule:2187` · `matchAgencyContact#resolveMatchAgencyContact:52` |
| 작성 사무소 동 `createdByDong` | 저장 당시 프로필 | 매칭 상대 지역 | 중개사 지역 구분 | 현재 사용 | `storage#upsertSchedule:2188` · `matchAgencyContact#resolveDong:34` |

## 일정 · `Schedule`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 일정 ID `id` | 자동 생성 | 상세 링크 | 상세 조회·중복 검사에서 자기 자신 제외·알림 이동 | 현재 사용 | `storage#loadScheduleDetail` · `scheduleNetworkPolicy#assertScheduleEditBase:24` |
| 일정 종류 `scheduleKind` | 등록 첫 단계 | 목록 칩·상세·수정 | 입력 분기·제목·자동 완료 판단 | 현재 사용 | 없으면 옛 방문 · `contractAutoComplete#shouldAutoCompleteSchedule` · `scheduleNetworkPolicy#privateNetworkSchedule:10` |
| 일정명 `title` | 기타 업무명 | 목록·상세 | 검색·알림 제목 후보 | 현재 사용 | 다른 종류는 기존 제목 유지 · `serverWorkspaceEntities#loadForeignSharedEntitiesForUser` · `scheduleAgenda#agendaSubject:239` |
| 연결 고객 `customerId` | 고객 불러오기 | 고객 카드·상세 | 원본 이름·현재 번호 조회·고객별 일정 | 현재 사용 | `scheduleAgenda#agendaCustomerContact:251` · `storage#getSchedulesByCustomer:2324` |
| 직접 쓴 고객명 `guestName` | 고객 직접 입력 | 목록·카드·상세 | 검색·고객 표시 대체·알림 제목 후보 | 현재 사용 | `serverWorkspaceEntities#resolveAlertDispatchTarget` · `scheduleAgenda#agendaCustomerContact:250` |
| 직접 쓴 연락처 `contactPhone` | 고객·현장 연락처 | 상세·현장 네비 | 전화·이름 없을 때 번호 표시 | 현재 사용 | 연결 고객 번호를 여기에 복사하지 않음 · `scheduleAgenda#agendaContactToSave` · `scheduleAgenda#agendaCustomerContact:253` |
| 일정 날짜 `visitDate` | 날짜 선택 | 목록·상세·수정 | 정렬·중복 검사·지난 일정·복원 | 현재 사용 | `scheduleAgenda#agendaConflicts:140` · `scheduleAgenda#sort:144` |
| 시작 시각 `visitTime` | 시간 선택 | 목록·상세·수정 | 중복 검사·방문 시각 자동 배정 | 현재 사용 | `scheduleAgenda#agendaConflicts:140` · `scheduleAgenda#sort:144` |
| 종료 시각 `endTime` | 현재 입력 없음 | 없음 | 종료·중복 판단에 사용하지 않음 | 사용하지 않음 | `scheduleAgenda#agendaConflicts` |
| 장소 `location` | 기타·임장 등 주소 | 목록·상세·수정 | 검색·지난 방문 호환 | 현재 사용 | 기존 방문은 수정 초안의 장소 줄로 옮기고 저장 시 비움 · `visitPlace#visitNotes` · `visitPlace#agendaPlace` |
| 옛 장소의 첫 줄 구분 `visitPlaceInNotes` | 옛 장소를 메모로 옮긴 뒤 명시 저장 | 목록·다가오는 일정 | 장소 줄만 구분하고 일반 메모 노출 방지 | 현재 사용 | 신규 일반 메모에는 넣지 않음 · `visitPlace#visitMemoFields` · `visitPlace#agendaPlace` |
| 메모 `notes` | 방문 장소 · 메모 등 | 상세·수정·기타 목록 | 검색·방문 장소 줄 추출 | 현재 사용 | 일반 메모 전체를 장소로 노출하지 않음 · `visitPlace#agendaPlace` · `app/schedules/page#SchedulesPage:75` |
| 방문 매물 배열 `properties` | 직접 입력·불러오기 | 작성 행·상세·네비 | 방문 순서·중복·공유 제한·연결 | 현재 사용 | 방문은 최대 6개, 상담은 0개 · `scheduleNetworkPolicy#privateNetworkSchedule:11` · `scheduleNetworkPolicy#assertScheduleWrite:40` |
| 이동 구간 배열 `routeSummary` | 순서·주소로 계산 | 경로·현장 네비 | 변경 없는 경로 재사용 | 현재 사용 | `distance#savedVisitRoute:14` · `app/navi/[scheduleId]/page#FieldLeadPage:54` |
| 공동중개 여부 `jointBrokerage` | 계약서·잔금 | 상세·수정 | 연락처 입력칸과 저장 여부 | 현재 사용 | `scheduleAgenda#agendaBrokeragePatch` · `ScheduleAgendaComposer#ScheduleAgendaComposer:65` |
| 공동중개 상호 `jointBrokerageName` | 선택한 매물 또는 수기 | 목록·상세·수정 | 검색·상호 자동 입력 | 현재 사용 | `scheduleAgenda#agendaBrokeragePatch` · `ScheduleAgendaComposer#ScheduleAgendaComposer:65` |
| 중개사 번호 `jointBrokeragePhone` | 선택한 매물 또는 수기 | 상세·수정 | 전화·번호 자동 입력 | 현재 사용 | `scheduleAgenda#agendaBrokeragePatch` · `ScheduleAgendaComposer#ScheduleAgendaComposer:65` |
| 협업 출처 `networkBrokerageSource` | 협업 매물 선택·사본 보존 | 일반 사용자용 값 없음 | 협업 사본의 팀 공유 차단 | 현재 사용 | `scheduleNetworkPolicy#privateNetworkSchedule:11` · `ScheduleAgendaComposer#performSave:266` |
| 팀 공유 `workspaceShared` | 공유 버튼 | 목록·상세 | 조회 범위·공유 확인·동시 수정 검사 | 현재 사용 | `scheduleNetworkPolicy#blockScheduleShare:15` · `scheduleNetworkPolicy#assertScheduleEditBase:25` |
| 공유 세대 `workspaceShareGeneration` | 서버가 공유 때 부여 | 직접 표시 안 함 | 재공유 구별·숨김·알림 처리 | 현재 사용 | 행에서 읽음 · `serverWorkspaceEntities#pushGeneration` · `storage#enrichSchedule:832` |
| 원 소유자 `ownerUserId` | 서버 user_id | 소유 구분 | 수정·공유 권한 확인 | 현재 사용 | `scheduleNetworkPolicy#assertScheduleEditBase:24` · `storage#enrichSchedule:833` |
| 완료 `visitCompleted` | 완료·명시적 복원 | 상세·지난 일정 | 분류·중복 검사 제외·옛 자동 완료 | 현재 사용 | 일반 방문 수정으로 풀리지 않음 · `ScheduleAgendaDetail#ScheduleAgendaView` · `storage#persistDueSchedules:1807` |
| 등록 시각 `createdAt` | 최초 저장 | 등록순 | 정렬·생성일 보존 | 현재 사용 | `storage#upsertSchedule:2200` · `ScheduleAgendaComposer#performSave:284` |
| 수정 시각 `updatedAt` | 저장 시 | 직접 표시 안 함 | 최신값과 수정 시작 시점 비교 | 현재 사용 | `scheduleNetworkPolicy#assertScheduleEditBase` · `storage#runOnce:408` |

## 이동 구간 · `RouteSummary`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 출발 매물 순번 `routeSummary[].fromIndex` | 방문 순서 | 경로·네비 | 출발지 연결 | 현재 사용 | `distance#buildRouteSummary:54` · `app/navi/[scheduleId]/page#FieldLeadPage:54` |
| 도착 매물 순번 `routeSummary[].toIndex` | 방문 순서 | 경로·네비 | 도착지 연결·주소 없는 구간 제외 | 현재 사용 | `distance#buildRouteSummary:55` · `ScheduleAgendaComposer#performSave:275` |
| 이동 거리 `routeSummary[].distanceKm` | 경로 계산 | 경로 카드 | 거리 안내·순서 제안 | 현재 사용 | `distance#buildRouteSummary:56` · `distance#findSmarterRouteHint:73` |
| 이동 시간 `routeSummary[].durationMin` | 경로 계산 | 경로 카드 | 예상 시간 안내 | 현재 사용 | `distance#buildRouteSummary:57` · `RouteSummaryCard#RouteSummaryCard:14` |

## 고객 · `Customer`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 고객 ID `id` | 등록 시 자동 | 연결 카드·상세 링크 | 일정 연결·매칭·중복 제외 | 현재 사용 | `matchCustomerProperty#findMatchingCustomers:996` · `matchCustomerProperty#findMatchingCustomersGrouped:1054` |
| 이름 `name` | 고객 등록 | 목록·상세·카드·불러오기 | 검색·제목·전화번호 대체 표시 | 현재 사용 | `scheduleLoadSheet#customerMatchesQuery` · `customerFormDraft#createCustomerFormDraft:135` |
| 전화번호 `phone` | 고객 등록 | 상세·카드·불러오기 | 전화·검색·중복 검사·이름 대체 | 현재 사용 | `duplicateEntity#findCustomerBySamePhone` · `customerFormDraft#createCustomerFormDraft:136` |
| 거래 `dealType` | 거래 선택 | 고객 카드·목록·상세 | 매칭·금액 라벨 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:131` · `matchCustomerProperty#customerWantsNoDeposit:124` |
| 희망 유형 `roomType` | 유형 선택 | 카드·목록·불러오기 | 유형 매칭·입력 조건 분기 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:123` · `matchCustomerProperty#moveInPeriodsOverlap:87` |
| 건물 종류 `buildingKind` | 건물 조건 | 고객 조건 | 건물 간 매칭 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:139` · `matchCustomerProperty#roomTypesCompatible:181` |
| 방 수 `roomCount` | 주거 조건 | 카드·상세 | 유형·방 수 매칭 | 현재 사용 | 단일 숫자 · `scheduleAgenda#agendaCustomerLines` · `customerFormDraft#createCustomerFormDraft:141` |
| 화장실 수 `bathroomCount` | 주거 조건 | 카드·상세 | 희망 조건 표시 | 현재 사용 | 단일 숫자 · `scheduleAgenda#agendaCustomerLines` · `customerFormDraft#createCustomerFormDraft:145` |
| 보증금·매매가 하한 `deposit` | 금액 | 목록·카드·불러오기 | 매칭 하한·무보증 판정 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:128` · `matchCustomerProperty#customerWantsNoDeposit:124` |
| 보증금·매매가 상한 `depositTo` | 금액 범위 | 목록·카드·불러오기 | 매칭 상한 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:149` · `matchCustomerProperty#propertyMatchesCustomer:295` |
| 보증금·매매가 단일 `depositSingle` | 금액 방식 | 카드·수정 | 상한 사용 여부 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:151` · `matchCustomerProperty#propertyMatchesCustomer:296` |
| 월세 하한 `monthlyRent` | 월세 | 목록·카드·불러오기 | 월세 매칭 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:129` · `matchCustomerProperty#propertyMatchesCustomer:305` |
| 월세 상한 `monthlyRentTo` | 월세 범위 | 목록·카드·불러오기 | 월세 매칭 상한 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:162` · `matchCustomerProperty#propertyMatchesCustomer:305` |
| 월세 단일 `monthlyRentSingle` | 금액 방식 | 카드·수정 | 월세 상한 사용 여부 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:164` · `matchCustomerProperty#propertyMatchesCustomer:305` |
| 예산 요약 `budget` | 금액으로 생성 | 고객 카드 | 숫자 조건이 없을 때 대체 표시 | 현재 사용 | `customerFromDraft#buildCustomerFromDraft` · `scheduleAgenda#agendaCustomerLines:271` |
| 입주 시작일 `moveInFrom` | 입주 날짜 | 고객 상세·불러오기 | 입주 기간 겹침 | 현재 사용 | `customerFormDraft#initialMoveInSingle:88` · `customerFormDraft#createCustomerFormDraft:171` |
| 입주 종료일 `moveInTo` | 입주 날짜 | 고객 상세·불러오기 | 매칭·기한·계약 완료 계산 | 현재 사용 | `customerFormDraft#initialMoveInSingle:88` · `customerFormDraft#createCustomerFormDraft:172` |
| 하루 지정 `moveInSingle` | 날짜 방식 | 수정·기간 표시 | 단일 날짜 범위 판정 | 현재 사용 | `customerFormDraft#initialMoveInSingle:87` · `matchCustomerProperty#moveInPeriodsOverlap:91` |
| 입주 표시값 `moveInDate` | 날짜로 생성 | 입주 조건·수정 | 구형 날짜 보완·기한 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:171` · `deadline#getCustomerMoveInTarget:36` |
| 비입주 `nonOccupancy` | 거래·입주 선택 | 입주 조건 | 입주 기간 비교 제외 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:131` · `matchCustomerProperty#moveInPeriodsOverlap:87` |
| 대출 필요 `loanNeeded` | 대출 선택 | 상세·조건 카드 | 대출 조건 매칭 | 현재 사용 | `format#customerLoanValue` · `matchCustomerProperty#propertyMatchesCustomer` |
| 과거 대출 종류 `loanType` | 옛 자료 | 대출 조건 | 필요 여부가 없을 때 해석 | 옛 값이라 읽기만 함 | 현재는 빈값·해당없음만 생성 · `format#resolveCustomerLoanNeeded` · `customerFromDraft#buildCustomerFromDraft` |
| 보증보험 필요 `insuranceNeeded` | 고객 조건 | 상세·불러오기 | 보험 조건 매칭 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:177` · `matchCustomerProperty#propertyMatchesCustomer:313` |
| 승강기 필요 `elevatorNeeded` | 고객 조건 | 상세·불러오기 | 승강기 조건 매칭 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:178` · `matchCustomerProperty#propertyMatchesCustomer:316` |
| 희망 옵션 `preferredOptions` | 옵션 선택 | 상세·방문 매물 정보 | 요청 옵션과 일치 표시 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:180` · `visitScheduleProperties#visitPropertyInfo:110` |
| 주차 필요 `parkingType` | 주차 선택 | 상세·불러오기 | 주차 조건 매칭 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:176` · `matchCustomerProperty#propertyMatchesCustomer:315` |
| 차종 `carType` | 신규 저장 시 비움 | 없음 | 유효한 사용처 없음 | 사용하지 않음 | `customerFromDraft#buildCustomerFromDraft:179` |
| 반려동물 `petAllowed` | 새 고객 저장은 무 고정 | 공개 조건 | 매칭 점수에 기존 값 사용 | 현재 사용 | `customerFromDraft#buildCustomerFromDraft` · `matchCustomerProperty#petScore:774` |
| 고객 메모 `notes` | 고객 입력 | 고객 상세·옛 일정 상세 | 수정·메모 표시 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:179` · `app/schedules/[id]/page#ScheduleDetailInner:1054` |
| 희망 면적 `usableArea` | 유형별 입력 | 고객 목록·상세 | 희망 면적 표시 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:182` · `listCardPresentation#customerListBasicFacts:93` |
| 희망 지목 `landCategory` | 토지 입력 | 고객 목록·상세 | 토지 조건 표시 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:181` · `listCardPresentation#customerListBasicFacts:94` |
| 희망 구 `preferredGus` | 지역 선택 | 상세·불러오기 | 동이 없을 때 구 표시 | 현재 사용 | `customerFormDraft#initialPreferred:98` · `scheduleLoadSheet#customerLoadRow:69` |
| 희망 동 `preferredDongs` | 지역 선택 | 상세·불러오기 | 지역 키로 매칭 | 현재 사용 | 구와 동을 나눠 표시 · `customerFormDraft#initialPreferred:101` · `matchCustomerProperty#propertyMatchesCustomer:286` |
| 계약 완료 `contractCompleted` | 완료·복구·기한 | 고객 분류 | 매칭 제외·협업 선택 제한 | 현재 사용 | `matchCustomerProperty#propertyMatchesCustomer:284` · `scheduleNetworkProperties#isScheduleNetworkCustomer:15` |
| 계약 완료 시각 `contractCompletedAt` | 완료 처리 | 완료 정렬 | 완료 최신순 | 현재 사용 | `networkShare#compareCompletedDesc` · `storage#upsertCustomer` |
| 팀 공유 `workspaceShared` | 팀 공유 조작 | 공유 탭 | 팀원 조회·알림 | 현재 사용 | `customerFormDraft#createCustomerFormDraft:185` · `storage#enrichCustomer:732` |
| 옛 사이트 공유 `siteShared` | 옛 자료 | 직접 표시 없음 | 기존 참값만 보존 | 옛 값이라 읽기만 함 | 현재 협업 여부는 networkShared · `customerFromDraft#buildCustomerFromDraft:192` |
| 협업 공유 `networkShared` | 협업 공유 조작 | 협업 분류 | 공개 범위·매칭 건수 | 현재 사용 | 서버 열 우선 · `storage#enrichCustomer:734` · `hooks/useCustomerMatchCounts#useCustomerMatchCounts:84` |
| 공유 세대 `workspaceShareGeneration` | 서버 | 직접 표시 없음 | 재공유 구별·숨김 해제 | 현재 사용 | `storage#enrichCustomer` · `storage#getCustomerById:1304` |
| 원 소유자 `ownerUserId` | 서버 | 소유 구분 | 목록·선택 권한 | 현재 사용 | `scheduleNetworkProperties#isScheduleNetworkCustomer:16` · `storage#enrichCustomer:736` |
| 등록 시각 `createdAt` | 최초 저장 | 등록순 | 매칭 정렬 | 현재 사용 | `matchCustomerProperty#findMatchingCustomers:996` · `storage#upsertCustomer:1092` |
| 수정 시각 `updatedAt` | 저장 시 | 최근 순 | 불러오기 정렬 | 현재 사용 | `storage#upsertCustomer:1093` · `scheduleLoadSheet#customerLoadTabs:129` |

## 방문 매물 · `Property`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 매물 칸 ID `id` | 추가·불러오기 | 작성 행·수정 시트 | 칸 식별·중복·저장 재시도 | 현재 사용 | `visitPropertyRegistration#visitListingId` · `matchCustomerProperty#findMatchingProperties:978` |
| 기본 주소 `address` | 시트 주소 검색·불러오기 | 목록·상세·수정 | 검색·중복·네비·거리 | 현재 사용 | 지도에는 건물명·호실 제외 · `navi#toNaviAddress` · `distance#savedVisitRoute` |
| 호실 `roomNo` | 시트·불러오기 | 목록·상세·네비 화면 | 주소 조합·같은 장소 판정 | 현재 사용 | `matchCustomerProperty#elevatorScore:487` · `visitScheduleProperties#visitDirectPrepare:138` |
| 건물명 `buildingName` | 시트·불러오기 | 목록·상세·수정 | 주소 표기·검색 보조 | 현재 사용 | `visitScheduleProperties#visitAddressLabel` · `visitScheduleProperties#visitDirectPrepare:138` |
| 공동현관 비밀번호 `floorPassword` | 매물 편집·복사 | 옛 매물 상세·비밀번호 보기 | 출입 안내·공개 정보에서 차단 | 현재 사용 | `propertyPasswords#doorPasswordMemoText` · `PropertyEditor#PropertyEditor:307` |
| 호실 비밀번호 `roomPassword` | 매물 편집·복사 | 옛 매물 상세·비밀번호 보기 | 출입 안내·공개 정보에서 차단 | 현재 사용 | `propertyPasswords#doorPasswordMemoText` · `PropertyEditor#PropertyEditor:309` |
| 과거 통합 비밀번호 `password` | 옛 자료 | 비밀번호 보기 | 호실 비밀번호가 없을 때 읽음 | 옛 값이라 읽기만 함 | 새 입력은 두 종류로 분리 · `propertyPasswords#doorPasswordMemoText` · `PropertyEditor#PropertyEditor:309` |
| 도착 시각 `arriveTime` | 자동 배정·직접 선택 | 작성 행·상세·네비 | 방문 순서와 시간 계산 | 현재 사용 | `visitScheduleProperties#assignVisitSlotTimes:159` · `SchedulePropertySwapModal#SchedulePropertySwapModal:67` |
| 일정 전용 여부 `visitScheduleOnly` | 직접 입력·협업 선택 | 직접 입력 시트 | 내 매물 저장 대상 판정 | 현재 사용 | `visitPropertyRegistration#isDirectVisitProperty` · `visitScheduleProperties#newVisitSlot:27` |
| 공개 매물 식별자 `visitExternalId` | 외부 협업 선택 | 공동중개 표시 | 중복·출처 대조·일반 등록 제외 | 현재 사용 | `visitScheduleProperties#visitSlotKey:16` · `visitScheduleProperties#externalVisitSlot:32` |
| 공개 지역 `visitPublicRegion` | 공개 매물 선택 | 주소 없는 작성 행·상세 | 주소 미입력 시 지역 표시 | 현재 사용 | `visitScheduleProperties#externalVisitSlot:32` · `visitScheduleProperties#visitAddressLabel:50` |
| 직접 시간 선택 `visitManualTime` | 시간 방식 | 시트·작성 행 | 자동 배정 때 기존 시각 보존 | 현재 사용 | `visitScheduleProperties#newVisitSlot:27` · `visitScheduleProperties#assignVisitSlotTimes:159` |
| 금액 입력 여부 `visitPriceKnown` | 직접 금액·거래 변경 | 시트·상세 | 미입력과 0 구분·거래 변경 초기화 | 현재 사용 | `visitScheduleProperties#visitPriceLabel` · `visitScheduleProperties#newVisitSlot:27` |
| 방문 임차인 번호 `visitContactPhone` | 내매물 연락처 | 작성 행·전화 모달 | 임차인 전화·내 매물 등록 | 현재 사용 | 이전 단일 번호도 같은 칸을 사용 · `VisitPropertyPicker#renderForm` · `visitScheduleProperties#visitContacts:65` |
| 방문 임대인 번호 `visitLandlordPhone` | 내매물 연락처 | 작성 행·전화 모달 | 임대인 전화·내 매물 등록 | 현재 사용 | `VisitPropertyPicker#renderForm` · `visitScheduleProperties#visitContacts:66` |
| 원본 임차인 번호 `tenantPhone` | 매물 편집·불러오기 | 전화 모달·옛 상세 | 방문 전용 값이 없을 때 사용 | 현재 사용 | `visitScheduleProperties#visitContacts:65` · `storage#upsertListedProperty:1622` |
| 원본 임대인 번호 `landlordPhone` | 매물 편집·불러오기 | 전화 모달·옛 상세 | 방문 전용 값이 없을 때 사용 | 현재 사용 | `visitScheduleProperties#visitContacts:66` · `storage#upsertListedProperty:1623` |
| 공동중개 여부 `hasPartnerAgency` | 내매물·공동중개 선택 | 뱃지·연락처 | 연락처 종류·상호 자동 입력 | 현재 사용 | 외부 ID도 공동중개로 판정 · `visitScheduleProperties#visitBadge` · `visitScheduleProperties#newVisitSlot:27` |
| 협력 사무소 `partnerAgency` | 공동중개 선택 | 전화 모달·계약서·잔금 | 하위 상호·번호·동 묶음 | 현재 사용 | `visitScheduleProperties#externalVisitSlot:33` · `visitScheduleProperties#visitContacts:63` |
| 거래 `dealType` | 시트·불러오기 | 작성 행·목록·상세 | 금액 구분·유사 매물 판정 | 현재 사용 | `matchCustomerProperty#propertyMatchesCustomer:285` · `matchCustomerProperty#propertyFilterBasis:918` |
| 유형 `roomType` | 시트·불러오기 | 작성 행·상세 | 세부 입력 분기·원본 매칭 | 현재 사용 | `matchCustomerProperty#isStudioOfficetelPair:167` · `matchCustomerProperty#roomTypesCompatible:177` |
| 방 수 `roomCount` | 상세 정보·불러오기 | 매물 조건·수정 | 투룸 고정과 원본 매칭 | 현재 사용 | `matchCustomerProperty#isStudioOfficetelPair:168` · `matchCustomerProperty#roomTypesCompatible:190` |
| 화장실 수 `bathroomCount` | 상세 정보·불러오기 | 매물 조건·수정 | 유형에 따른 노출 | 현재 사용 | `listCardPresentation#propertyListBasicFacts:116` · `visitScheduleProperties#visitDirectPrepare:141` |
| 보증금·매매가 `deposit` | 금액 입력 | 작성 행·상세 | 표시·거래 전환·등록 검사 | 현재 사용 | `matchCustomerProperty#propertyMatchesCustomer:293` · `matchCustomerProperty#totalBurdenScore:439` |
| 월세 `monthlyRent` | 월세 금액 | 작성 행·상세 | 월세 조건·등록 검사 | 현재 사용 | `matchCustomerProperty#propertyMatchesCustomer:305` · `matchCustomerProperty#totalBurdenScore:440` |
| 관리비 `maintenanceFee` | 상세 정보·불러오기 | 매물 정보 | 유형별 금액 표시 | 현재 사용 | `listCardPresentation#propertyListBasicFacts:117` · `visitScheduleProperties#visitPropertyInfo:104` |
| 관리비 포함 항목 `maintenanceIncludes` | 상세 정보·불러오기 | 매물 정보 | 포함 항목 문구 | 현재 사용 | `visitScheduleProperties#visitPropertyInfo:105` · `PropertyEditor#update:389` |
| 주차 가능 `parkingType` | 상세 정보·불러오기 | 조건·수정 | 희망 조건 강조·원본 매칭 | 현재 사용 | `matchCustomerProperty#propertyMatchesCustomer:315` · `matchCustomerProperty#parkingScore:509` |
| 주차비 포함 여부 `parkingFeeType` | 매물 편집·불러오기 | 주차비 표시 | 포함·별도 분기 | 현재 사용 | `format#formatParkingFeeText` · `PropertyEditor#update:388` |
| 주차비 `parkingFee` | 매물 편집·불러오기 | 세부 주차 조건 | 별도 금액 표시 | 현재 사용 | `format#formatParkingFeeText` · `PropertyEditor#handleRoomTypeChange:588` |
| 대출 가능 `loanAvailable` | 상세 정보·불러오기 | 매물 정보 | 고객 조건 강조·원본 매칭 | 현재 사용 | `matchCustomerProperty#propertyMatchesCustomer:312` · `matchCustomerProperty#loanAvailableScore:526` |
| 반려동물 가능 `petAllowed` | 매물 편집·불러오기 | 매물 조건 | 원본 매칭 점수 | 현재 사용 | `matchCustomerProperty#petScore:779` · `PropertyEditor#handleRoomTypeChange:580` |
| 승강기 `elevator` | 상세 정보·불러오기 | 매물 정보 | 고객 조건 강조·원본 매칭 | 현재 사용 | `matchCustomerProperty#propertyMatchesCustomer:316` · `matchCustomerProperty#elevatorScore:485` |
| 옵션 `options` | 상세 정보·불러오기 | 매물 정보 | 고객 희망 옵션과 비교 | 현재 사용 | `listCardPresentation#propertyListConditions:87` · `visitScheduleProperties#visitPropertyInfo:110` |
| 입주 시작 `moveInFrom` | 상세 정보·불러오기 | 입주 조건 | 기간 표시·원본 매칭 | 현재 사용 | `matchCustomerProperty#moveInPeriodsOverlap:94` · `matchCustomerProperty#isMoveInExpired:234` |
| 입주 종료 `moveInTo` | 상세 정보·불러오기 | 입주 조건 | 마감·원본 매칭 | 현재 사용 | `matchCustomerProperty#moveInPeriodsOverlap:95` · `matchCustomerProperty#isMoveInExpired:235` |
| 입주일 하루 지정 `moveInSingle` | 날짜 선택 | 입주 조건 | 단일 날짜와 기간 구분 | 현재 사용 | `matchCustomerProperty#moveInPeriodsOverlap:96` · `matchCustomerProperty#isMoveInExpired:236` |
| 공실 `moveInVacant` | 입주 방식 | 매물 정보 | 공실 문구·만료 예외 | 현재 사용 | `matchCustomerProperty#isMoveInExpired:232` · `matchCustomerProperty#moveInScore:556` |
| 입주 협의 `moveInNegotiable` | 입주 방식 | 매물 정보 | 협의 문구·만료 예외 | 현재 사용 | `matchCustomerProperty#isMoveInExpired:232` · `matchCustomerProperty#moveInScore:557` |
| 표시 입주일 `moveInDate` | 날짜로 생성·불러오기 | 매물 정보 | 단일 문자값 호환·등록 초안 | 현재 사용 | `visitPropertyRegistration#visitRegistrationPreview:74` · `PropertyEditor#PropertyEditor:525` |
| 보증보험 `insuranceType` | 상세 정보·불러오기 | 매물 정보 | 고객 조건 강조·원본 매칭 | 현재 사용 | `matchCustomerProperty#propertyMatchesCustomer:313` · `matchCustomerProperty#insuranceScore:542` |
| 매물 메모 `notes` | 상세 정보·불러오기 | 매물 정보·상세 | 사본 표시·원본에서 건축연도 등 점수 반영 | 현재 사용 | `visitScheduleProperties#visitPropertyInfo` · `matchCustomerProperty#buildYearScore:711` |
| 협력 공유 표시 `partnerAgencyShared` | 불러온 매물 사본 | 일정에서 별도 표시 없음 | 내 매물 등록은 비공개로 초기화 | 확인 필요 | 매물 원본과 일정 공유는 별도 · `visitPropertyRegistration#visitListingDraft` · `storage#upsertListedProperty:1597` |
| 매물의 팀 공유 `workspaceShared` | 매물에서 복사 | 원본 공유 구분 | 등록 시 해제 | 확인 필요 | 일정 자체 공유 판정은 일정 값을 사용 · `visitPropertyRegistration#visitListingDraft` · `storage#enrichProperty:748` |
| 불러온 매물 ID `listedFromId` | 매물 선택 | 잠긴 매물 시트 | 원본 재조회·중복 방지·신규 등록 제외 | 현재 사용 | `visitScheduleProperties#visitSlotKey:16` · `storage#assertVisitRegistrationSource:1355` |
| 실사용면적 `usableArea` | 상세 정보·불러오기 | 매물 기본 조건 | 면적 표시·원본 점수 | 현재 사용 | `matchCustomerProperty#areaSizeScore:736` · `listCardPresentation#propertyListBasicFacts:112` |
| 대지면적 `landArea` | 토지·건물 편집 | 매물 기본 조건 | 유형별 면적 표시 | 현재 사용 | `listCardPresentation#propertyListBasicFacts:112` · `customerDetailFormat#propertyDetailFacts:47` |
| 토지 용도 `landUse` | 토지 편집 | 토지 요약·상세 | 용도 문구 | 현재 사용 | `listCardPresentation#propertyListBasicFacts:110` · `customerDetailFormat#propertyDetailFacts:46` |
| 지목 `landCategory` | 토지 편집 | 토지 요약·상세 | 지목 문구 | 현재 사용 | `listCardPresentation#propertyListBasicFacts:109` · `customerDetailFormat#propertyDetailFacts:45` |
| 건물 종류 `buildingKind` | 건물 편집 | 건물 요약·상세 | 세부 유형·등록 초안 | 현재 사용 | `matchCustomerProperty#roomTypesCompatible:181` · `visitPropertyRegistration#visitRegistrationPreview:65` |
| 지하 층수 `floorsBasement` | 건물 편집 | 건물 상세 | 건물 정보 요약 | 현재 사용 | `BuildingLandFields#BuildingLandFields` · `registrationReview#buildingInfoSummary` |
| 지상 층수 `floorsAbove` | 건물 편집 | 건물 상세 | 건물 정보 요약 | 현재 사용 | `BuildingLandFields#BuildingLandFields` · `registrationReview#buildingInfoSummary` |
| 건축면적 `buildingArea` | 건물 편집 | 건물 기본 조건 | 건축면적 표시 | 현재 사용 | `listCardPresentation#propertyListBasicFacts:112` · `customerDetailFormat#propertyDetailFacts:49` |
| 주차 총 대수 `parkingSpaces` | 지상·지하 합산 | 건물 정보 | 주차 합계 | 현재 사용 | `BuildingLandFields#BuildingLandFields` · `registrationReview#buildingInfoSummary` |
| 지상 주차 `parkingSpacesAbove` | 건물 편집 | 건물 정보 | 주차 합산 | 현재 사용 | `BuildingLandFields#BuildingLandFields` · `registrationReview#buildingInfoSummary` |
| 지하 주차 `parkingSpacesBasement` | 건물 편집 | 건물 정보 | 주차 합산 | 현재 사용 | `BuildingLandFields#BuildingLandFields` · `registrationReview#buildingInfoSummary` |
| 유형별 호수 `unitCounts` | 건물 편집 | 건물 정보 | 건물 종류에 맞는 호수 정리 | 현재 사용 | `BuildingLandFields#BuildingLandFields` · `PropertyEditor#handleRoomTypeChange:563` |
| 유형별 화장실 수 `bathroomCounts` | 현재 입력 없음 | 없음 | 단일 bathroomCount와 별개 | 사용하지 않음 | `types#Property` · `src 전체 사용처 없음` |
| 유형별 면적 `roomAreas` | 원본에 값이 있으면 복사 | 공개 매물 면적 | 공개 변환에서 읽음 | 확인 필요 | 방문 사본의 독립 사용 미확인 · `publicNetworkMatch#propertyArea` |
| 상가별 면적 배열 `commercialAreas` | 현재 입력 없음 | 없음 | 타입 선언만 확인 | 사용하지 않음 | `types#Property` · `src 전체 사용처 없음` |
| 임대료 입력 방식 `rentInputMode` | 현재 입력 없음 | 없음 | 합계·상세 분기 없음 | 사용하지 않음 | `types#Property` · `src 전체 사용처 없음` |
| 유형별 임대료 `typeRents` | 현재 입력 없음 | 없음 | 타입 선언만 확인 | 사용하지 않음 | `types#Property` · `src 전체 사용처 없음` |
| 저장 위도 `lat` | 현재 입력 없음 | 없음 | 지도 호출은 별도 주소 변환 결과 사용 | 사용하지 않음 | `navi#geocodeDestination` |
| 저장 경도 `lng` | 현재 입력 없음 | 없음 | 지도 호출은 별도 주소 변환 결과 사용 | 사용하지 않음 | `navi#geocodeDestination` |

## 공동중개 사무소 · `PartnerAgency`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 상호 `partnerAgency.name` | 공동중개 상호 | 작성 행·전화 모달 | 계약서·잔금 자동 입력 | 현재 사용 | `scheduleAgenda#agendaBrokeragePatch` · `visitScheduleProperties#externalVisitSlot:33` |
| 사무소 번호 `partnerAgency.phone` | 공동중개 연락처 | 전화 모달·상세 | 전화·계약서·잔금 자동 입력 | 현재 사용 | `scheduleAgenda#agendaBrokeragePatch` · `visitScheduleProperties#externalVisitSlot:33` |
| 사무소 동 `partnerAgency.dong` | 매물 원본·공개 정보 | 사무소 정보 | 같은 동 거리 계산 | 현재 사용 | `visitScheduleProperties#externalVisitSlot:33` · `distance#savedVisitRoute:12` |

## 구조화 주소 · `PropertyUnitAddress`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 건물명 없음 `unitAddress.buildingNameNone` | 동호 입력 | 주소 표시 | 빈 건물명 구분 | 현재 사용 | `propertyRoomNo#propertyAddressView:265` · `propertyRoomNo#defaultUnitAddress:295` |
| 구조화 건물명 `unitAddress.buildingName` | 동호 입력 | 주소 표시 | 표시용 건물명과 동기화 | 현재 사용 | `propertyRoomNo#propertyListPlaceLine:179` · `propertyRoomNo#propertyAddressView:261` |
| 동 입력 방식 `unitAddress.dongMode` | 동호 입력 | 동 표기 | 단일·동 지정·미확정 구분 | 현재 사용 | `visitPropertyRegistration#visitRegistrationCandidates:103` · `propertyRoomNo#propertyAddressView:266` |
| 건물 동 `unitAddress.dong` | 동호 입력 | 주소 표시 | 매물 중복 비교 | 현재 사용 | `propertyRoomNo#propertyAddressView:266` · `propertyRoomNo#defaultUnitAddress:298` |
| 지상·지하 구분 `unitAddress.floorKind` | 동호 입력 | 호실 표시 | 중복 비교 | 현재 사용 | `customerDetailFormat#propertyDetailFacts:63` · `visitPropertyRegistration#visitRegistrationCandidates:105` |
| 호실 `unitAddress.ho` | 동호 입력 | 주소 표시 | 표시용 호실·중복 비교 | 현재 사용 | `customerDetailFormat#propertyDetailFacts:62` · `visitPropertyRegistration#visitRegistrationCandidates:104` |
| 층 충돌 `unitAddress.floorConflict` | 옛 호실 해석 | 입력 확인 | 중복 확정 전 재확인 | 현재 사용 | `visitPropertyRegistration#visitRegistrationCandidates:102` · `propertyRoomNo#unitAddressHasContent:315` |

## 원본 매물을 불러올 때 함께 넘어올 수 있는 정보 · `ListedProperty`

원본의 `createdAt`, `updatedAt`, `contractCompleted`는 복사 함수에서 제거되므로 방문 필드 수에 넣지 않았다. 나머지 확장값은 객체 펼치기로 전달될 수 있다.

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 구조화 주소 `unitAddress` | 동호 입력·원본 복사 | 주소 표시 | 중복 검사·등록 초안 | 현재 사용 | PropertyWithUnit에도 있는 확장값 · `PropertyLoadPicker#applyListedToProperty` · `customerDetailFormat#propertyDetailFacts:61` |
| 원본 완료 시각 `contractCompletedAt` | 원본 선택 시 나머지 값 복사 | 방문에서 별도 표시 없음 | 원본에서는 사용 | 확인 필요 | 일정 안에서 해당 값만 읽는 별도 동작 미확인 · `PropertyLoadPicker#applyListedToProperty` · `networkShare#compareCompletedDesc` |
| 원본 협업 여부 `networkShared` | 원본 선택 시 나머지 값 복사 | 방문에서 별도 표시 없음 | 원본에서는 사용 | 확인 필요 | 일정 안에서 해당 값만 읽는 별도 동작 미확인 · `PropertyLoadPicker#applyListedToProperty` · `storage#enrichProperty:750` |
| 원본 공유 세대 `workspaceShareGeneration` | 원본 선택 시 나머지 값 복사 | 방문에서 별도 표시 없음 | 원본에서는 사용 | 확인 필요 | 일정 안에서 해당 값만 읽는 별도 동작 미확인 · `PropertyLoadPicker#applyListedToProperty` · `storage#enrichProperty:751` |
| 원본 소유자 `ownerUserId` | 원본 선택 시 나머지 값 복사 | 방문에서 별도 표시 없음 | 원본에서는 사용 | 확인 필요 | 일정 안에서 해당 값만 읽는 별도 동작 미확인 · `PropertyLoadPicker#applyListedToProperty` · `storage#enrichProperty:752` |

## 건물 호수 · `BuildingUnitCounts`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 원룸 호수 `unitCounts.원룸` | 건물 편집 | 건물 상세 | 호수 합산·종류별 정리 | 현재 사용 | `constants#normalizeUnitCounts:155` · `constants#pruneUnitCountsForKind:179` |
| 투룸 호수 `unitCounts.투룸` | 건물 편집 | 건물 상세 | 호수 합산·종류별 정리 | 현재 사용 | `constants#normalizeUnitCounts:156` · `constants#pruneUnitCountsForKind:180` |
| 3룸+ 호수 `unitCounts.3룸+` | 건물 편집 | 건물 상세 | 호수 합산·종류별 정리 | 현재 사용 | `constants#normalizeUnitCounts:157` · `constants#pruneUnitCountsForKind:181` |
| 상가 호수 `unitCounts.상가` | 건물 편집 | 건물 상세 | 호수 합산·종류별 정리 | 현재 사용 | `constants#normalizeUnitCounts:158` · `constants#pruneUnitCountsForKind:182` |
| 사무실 호수 `unitCounts.사무실` | 건물 편집 | 건물 상세 | 호수 합산·종류별 정리 | 현재 사용 | `constants#normalizeUnitCounts:159` · `constants#pruneUnitCountsForKind:183` |

## 유형별 화장실 · `BuildingBathroomCounts`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 원룸 화장실 `bathroomCounts.원룸` | 현재 입력 없음 | 없음 | 개별 키를 읽는 동작 없음 | 사용하지 않음 | `types#BuildingBathroomCounts` |
| 투룸 화장실 `bathroomCounts.투룸` | 현재 입력 없음 | 없음 | 개별 키를 읽는 동작 없음 | 사용하지 않음 | `types#BuildingBathroomCounts` |
| 3룸+ 화장실 `bathroomCounts.3룸+` | 현재 입력 없음 | 없음 | 개별 키를 읽는 동작 없음 | 사용하지 않음 | `types#BuildingBathroomCounts` |

## 유형별 면적 · `BuildingRoomAreas`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 원룸 면적 `roomAreas.원룸` | 원본에서 전달 가능 | 공개 면적 대체값 | 원본의 유형 키로 참조 | 확인 필요 | 방문 사본 용도 미확인 · `publicNetworkMatch#propertyArea:251` |
| 투룸 면적 `roomAreas.투룸` | 원본에서 전달 가능 | 공개 면적 대체값 | 원본의 유형 키로 참조 | 확인 필요 | 방문 사본 용도 미확인 · `publicNetworkMatch#propertyArea:251` |
| 3룸+ 면적 `roomAreas.3룸+` | 원본에서 전달 가능 | 공개 면적 대체값 | 원본의 유형 키로 참조 | 확인 필요 | 방문 사본 용도 미확인 · `publicNetworkMatch#propertyArea:251` |

## 유형별 임대료 · `BuildingTypeRent`

| 화면 이름과 코드 | 입력·생성 | 표시 위치 | 기능에 쓰이는 곳 | 상태 | 비고와 코드 근거 |
|---|---|---|---|---|---|
| 원룸 보증금 `typeRents.원룸.deposit` | 현재 입력 없음 | 없음 | 유형별 임대료 객체 사용처 없음 | 사용하지 않음 | `types#BuildingTypeRent` |
| 원룸 월세 `typeRents.원룸.monthlyRent` | 현재 입력 없음 | 없음 | 유형별 임대료 객체 사용처 없음 | 사용하지 않음 | `types#BuildingTypeRent` |
| 투룸 보증금 `typeRents.투룸.deposit` | 현재 입력 없음 | 없음 | 유형별 임대료 객체 사용처 없음 | 사용하지 않음 | `types#BuildingTypeRent` |
| 투룸 월세 `typeRents.투룸.monthlyRent` | 현재 입력 없음 | 없음 | 유형별 임대료 객체 사용처 없음 | 사용하지 않음 | `types#BuildingTypeRent` |
| 3룸+ 보증금 `typeRents.3룸+.deposit` | 현재 입력 없음 | 없음 | 유형별 임대료 객체 사용처 없음 | 사용하지 않음 | `types#BuildingTypeRent` |
| 3룸+ 월세 `typeRents.3룸+.monthlyRent` | 현재 입력 없음 | 없음 | 유형별 임대료 객체 사용처 없음 | 사용하지 않음 | `types#BuildingTypeRent` |
| 상가 보증금 `typeRents.상가.deposit` | 현재 입력 없음 | 없음 | 유형별 임대료 객체 사용처 없음 | 사용하지 않음 | `types#BuildingTypeRent` |
| 상가 월세 `typeRents.상가.monthlyRent` | 현재 입력 없음 | 없음 | 유형별 임대료 객체 사용처 없음 | 사용하지 않음 | `types#BuildingTypeRent` |
| 사무실 보증금 `typeRents.사무실.deposit` | 현재 입력 없음 | 없음 | 유형별 임대료 객체 사용처 없음 | 사용하지 않음 | `types#BuildingTypeRent` |
| 사무실 월세 `typeRents.사무실.monthlyRent` | 현재 입력 없음 | 없음 | 유형별 임대료 객체 사용처 없음 | 사용하지 않음 | `types#BuildingTypeRent` |
