# PLAN.md — 고객·매물 상세의 매칭 금액 조정

## Claude Code 작업 순서

한 번에 아래 작업 하나만 맡긴다. 이번에 선택한 행과 연결된 본문만 이번 범위다. `CLAUDE.md`에 따라 작업할 파일과 변경 내용을 5줄 이내로 요약해 확인받은 뒤 구현한다.

| 순서 | 작업 | 완료 기준과 세션 전환 |
| --- | --- | --- |
| 1 | 자동 매칭 판정과 정렬 | 두 상세와 알림이 공통 후보 판정을 사용한다. 입주일·엘리베이터 등 기존 필수 조건도 양방향에서 동일하게 검사한다. 화면 정렬·개수 제한은 후보 판정 뒤에 적용한다. 금액 경계와 양방향 일치 테스트가 통과하면 종료한다. 2번은 계산 함수를 바로 재사용하므로 세션이 짧으면 이어서 진행한다. |
| 1-보완 | 입주 가능 시작일과 종료일 판정 수정 | `src/lib/matchCustomerProperty.ts`에서 매물의 시작일·종료일을 만료와 고객 희망 기간 비교에 일관되게 해석한다. 시작일만 지난 열린 기간과 종료일이 남은 기간은 유지하고, 명시한 종료일이 지난 기간은 제외한다. 명시적 단일일·공실·협의 가능은 기존 의미를 유지한다. `src/lib/matchAmountFilter.test.ts`에서 종료일 당일, 종료일 없는 매물의 미래 희망 입주일, 기간 종료, 명시적 단일일을 검증한 뒤 같은 세션에서 2번으로 진행한다. |
| 2 | 금액 조정 모달과 계정별 저장 | 첫 열기·초기화·재로그인에서 해당 범위를 복원하고 수동 조회가 푸시에 영향을 주지 않는지 확인한다. 검증과 인수인계를 남긴 뒤 세션을 비워도 된다. |
| 2-보완 | 계정 설정 저장 누락 방지 | `src/lib/userUiPrefs.ts`에서 서버 설정을 읽거나 쓰는 중에 새 저장·초기화가 발생해도 최신 변경을 후속 서버 저장으로 반영한다. 읽기 직후 병합본을 보내려는 요청도 버리지 않는다. 계정 전환 시 다른 계정으로 보내지 않고 기존 알림·숨김 값을 보존한다. `src/lib/userUiPrefs.test.ts`에서 지연된 읽기·쓰기 도중의 저장 및 초기화와 후속 반영을 검증한 뒤 3번으로 진행한다. |
| 2-보완 후속 | 서버 저장 실패 후 재시도 | `src/lib/userUiPrefs.ts`에서 일시적인 서버 쓰기 오류로 금액 저장·초기화가 완료되지 않으면 해당 계정의 미전송 변경을 유지한다. 네트워크가 회복되면 추가 편집 없이 안전한 재시도 경로에서 원격 값과 병합해 반영한다. 지속 오류에 즉시 반복 요청하지 않으며 계정 전환 시 다른 계정으로 보내지 않는다. `src/lib/userUiPrefs.test.ts`에서 첫 쓰기 실패, 복구 후 최신 조정·초기화 반영 및 기존 설정 보존을 검증한 뒤 3번을 재개한다. |
| 3 | 신규 매칭과 매칭 제외 | 신규 그룹, 카드 버튼·좌우 스와이프의 제외 확인, 제외 저장과 실행 취소를 검증한다. 검증과 인수인계 뒤 세션을 비워도 된다. |
| 3-보완 | 신규 기준과 알림 진입 분리 | 두 상세 및 `src/lib/matchDisplay.ts`에서 10개 표시 제한 전에 전체 적격 결과를 신규 판정에 사용한다. 제외로 순위가 올라온 기존 후보와 실행 취소로 돌아온 후보는 신규로 표시하지 않는다. 저장한 수동 필터와 알림 진입을 분리해 자동 매칭 대상이 수동 범위 밖이어도 확인할 수 있게 한다. 저장 필터를 변경하거나 제외한 쌍을 되살리지 않는다. `src/lib/matchNewMatch.test.ts`에서 기존 11번째 매물이 제외·정렬 변화로 보이게 되는 경우, 실제 신규 후보, 수동 범위 밖 알림 대상을 검증하고 4번으로 진행한다. |
| 4 | 삭제·계약 완료 갱신과 이전 알림 | 열린 목록과 미리보기 제거, 재조회, 이전 알림 안내를 검증한다. 비공개 철회는 7번에서 서버 권한과 함께 검증한다. 광고 종료는 상태를 정한 뒤 적용한다. 완료 뒤 등록 작업으로 넘어가기 전에 세션을 비운다. |
| 4-보완 | 매칭 풀 오류·이벤트 누락 처리 | `src/lib/serverWorkspaceEntities.ts`와 `src/app/api/match-pool/route.ts`에서 필수 DB 조회 실패를 성공한 빈·부분 응답과 구별한다. `src/lib/storage.ts`의 최신 상태 확인은 서버 오류를 권한이 더 좁은 일반 조회 성공으로 대체해 삭제로 판단하지 않는다. `src/hooks/useMatchPool.ts`에서 RLS 때문에 상대 원본 이벤트를 받지 못해도 열린 상세가 활성 상태에서 인증된 매칭 풀을 제한된 주기로 확인하고 재포커스 시 갱신한다. 요청 세대가 무효화된 응답은 카드 탭 확인에도 사용하지 않는다. 서버 오류 시 카드 유지, 이벤트 없이 상대 삭제·계약완료 감지, 이전 응답이 미리보기를 열지 않는 경우를 검증한 후 5번으로 진행한다. |
| 5 | 신규 등록의 직접 입력과 공통 확인 | 기존 폼을 복구할 경로를 남긴 뒤, 두 신규 등록 페이지의 입력 방법 선택, 직접 입력 슬라이드, 공통 확인, 의존 항목 재선택을 만든다. 기존 저장 방식으로 검증한 뒤 종료한다. 6번은 바로 이 화면에 연결하므로 세션이 짧으면 이어서 진행한다. |
| 5-보완 | 직접 입력 슬라이드 세분화 | `src/components/CustomerRegistrationFlow.tsx`, `src/components/PropertyRegistrationFlow.tsx`, `src/components/PropertyEditor.tsx`, `src/components/RegistrationStepper.tsx`, `src/lib/registrationReview.ts`에서 유형·거래 종류·금액처럼 별개 판단을 한 슬라이드에 묶은 부분을 분리한다. 한 질문에 필요한 입력은 함께 표시한다. 단일 선택으로 끝나는 단계는 선택 확정 후 진행하며, 금액·주소 입력은 `다음`에서 검증한다. 적용되지 않는 단계는 생략하고 진행 번호·검증·확인 행 이동에 같은 실제 단계 목록을 사용한다. 의존값이 변경되면 해당 값을 다시 확인하거나 선택해야 하며, 관계없는 슬라이드를 완료해도 재선택 표시가 풀리지 않아야 한다. 기존 폼 복구 경로와 저장 변환을 보존하고, `src/lib/registrationFlow.test.ts`에서 단계 생략과 재선택을 검증한다. 최종 430px 화면과 저장 경로 검증 후 6번으로 진행한다. |
| 5-보완 후속 | 매물 옵션·건물 정보와 메모 분리 | `src/components/PropertyEditor.tsx`와 `src/lib/registrationReview.ts`에서 현재 `메모를 남기시겠어요?` 카드에 섞인 옵션과 건물 정보(면적·층수 등)를 각각 해당 유형에만 보이는 질문으로 분리한다. `src/components/PropertyRegistrationFlow.tsx`의 단계와 공통 확인 행에서 해당 질문으로 이동할 수 있게 하고 저장·기존 폼 경로는 보존한다. `src/lib/registrationFlow.test.ts`에서 주거 매물·건물·토지의 단계 표시 차이를 검증한 뒤 6번으로 진행한다. |
| 5-입력 개선 | 등록 첫 화면과 유형 선택 흐름 개선 | 고객명 선택 입력, 연락처 한 장, 입력 방법 세로 버튼, 처음으로 돌아갈 때 초안 초기화, 유형별 후속 입력과 필수 평형 검증을 반영한다. 아래 세부 조건을 확인한 뒤 6번으로 진행한다. |
| 5-입력 검증 보완 | 월세 매물의 필수 금액 검사 | 신규 슬라이드의 월세 매물에서 보증금만 입력하고 월세액을 비워도 진행·등록되는 경로를 막는다. `src/lib/propertyValidation.ts`의 신규 슬라이드 전용 검증에서 양수 월세액을 요구하고, `src/lib/registrationReview.ts`의 거래 단계·금액 확인 행에 오류를 연결한다. `src/components/PropertyEditor.tsx`의 월세 입력에 오류를 표시한다. 기존 한 화면 폼·기록 편집에는 새 검증을 강제하지 않는다. `src/lib/registrationFlow.test.ts`에서 미입력·0·유효 월세와 매매·전세의 기존 진행을 검증한 후 6번으로 진행한다. |
| 5-조건 입력 보완 | 대출·주차·엘리베이터 등을 같은 장에서 순차 표시 | 고객·매물의 조건 선택이 슬라이드를 넘기지 않도록 아래 순차 표시 기준을 적용하고, 입력 유지와 완료 검증 후 6번으로 진행한다. |
| 5-버튼 배치 개선 | 입력 내용 바로 아래에 이동·등록 버튼 배치 | `src/components/RegistrationStepper.tsx`의 신규 등록 단계에서 버튼을 입력 내용 바로 아래의 일반 레이아웃에 배치한다. 순차 입력이 펼쳐지면 버튼도 자연스럽게 아래로 이동하며, 확인 화면과 수정 화면도 동일하다. 아래 배치 기준을 확인한 뒤 6번으로 진행한다. |
| 5-버튼 여백 보완 | 신규 등록 경로의 고정 버튼 여백 제거 | `src/components/AppShell.tsx`의 상세 경로 정규식이 `/customers/new`와 `/properties/new`까지 상세로 판정해 단계형 등록에서 10.5rem 고정 버튼 여백이 남는 문제를 수정한다. 단계형 신규 등록은 일반 탭 여백, 복구한 한 화면 폼과 실제 상세는 기존 고정 버튼 여백을 사용한다. 경로별 판정과 430px 스크롤을 검증한 뒤 6번으로 진행한다. |
| 5-확인 화면 개선 | 전체 확인 여백 축소와 적용 항목 정리 | `src/components/RegistrationStepper.tsx`의 확인 행 높이·패딩과 글자 간격을 줄인다. 적용되지 않는 조건 행을 숨기고 주거 전세 및 보증금 있는 월세의 보험 행은 아래 보증보험 기준에 맞게 표시한다. |
| 5-보증보험 범위 개선 | 보증금 있는 주거 월세·반전세의 보증보험 반영 | 공통 보험 적용 조건을 전세와 양수 보증금이 있는 주거 월세까지 확장한다. 등록·수정·확인 화면, 인테이크, 상세·공유 표시와 양방향 매칭·알림 판정의 호출부를 일치시킨다. 아래 적용 기준과 회귀 테스트를 확인한 뒤 6번으로 진행한다. |
| 5-보증보험 보완 | 인테이크 입력 순서와 기존 미확인값 보존 | `src/lib/intakeParse.ts`의 고객·매물 반영에서 보증금이 아직 입력되지 않았을 때 먼저 들어온 보험 응답을 잃지 않게 한다. 초안의 초기값 0과 확정된 비대상 상태를 구분해 보류된 값을 금액 확정 후 반영하거나 비대상이 확정되면 제거한다. `src/lib/customerFormDraft.ts`에서 기존 월세 고객의 보험 미입력을 `무`로 자동 확정하지 않는다. `src/lib/insuranceScope.test.ts`에서 보험→금액 순서의 고객·매물 인테이크, 비대상 확정, 기존 월세 고객 편집의 미확인값을 검증하며, 6번에서 음성 순차 입력을 연결하기 전에 완료한다. |
| 5-보증보험 보완 후속 | 거래 종류 및 보증금 미확정 응답 보존 | `src/lib/format.ts`와 `src/lib/intakeParse.ts`에서 거래 종류가 아직 미선택이거나 월세액만 먼저 입력된 경우에도 보험 응답을 보존한다. 초안의 초기 보증금 0이나 월세액의 존재만으로 무보증을 확정하지 않는다. 실제 입력값 또는 완료된 파싱 결과에서 무보증·매매·비대상이 확정될 때만 보험 응답을 제거한다. 기존 저장 기록의 적용 판정은 변경하지 않는다. `src/lib/insuranceScope.test.ts`에서 보험→거래종류→금액, 보험→월세액→양수 보증금, 명시적인 비대상 확정의 양방향 입력을 검증하고 6번을 진행한다. |
| 5-검증 표시 보완 | 신규 슬라이드 최초 진입 시 오류 테두리 정리 | `src/components/CustomerRegistrationFlow.tsx`, `src/components/PropertyRegistrationFlow.tsx`, `src/components/RegistrationStepper.tsx`의 공용 `validationActive` 값을 현재 검증한 단계에만 적용한다. 이전 단계에서 오류를 경험했더라도 새 장은 기본 상태로 시작한다. 현재 장의 `다음`·`수정 완료` 실패에서만 해당 필수 오류를 표시하고, 성공·이전·일반 확인 행 이동 시 오류·포커스를 정리한다. 최종 등록 누락으로 강제 이동한 경우는 해당 오류를 즉시 표시한다. 자동 진행의 조용한 검증과 전체 확인의 붉은 `입력 필요`는 유지한다. `PropertyEditor.tsx`의 슬라이드 오류 표시용 필수 목록도 실제 신규 검증과 같은 `requireArea` 조건(평형·화장실·월세 포함)을 사용한다. 기존 한 화면 폼은 유지한다. 430px에서 앞 장 오류 해결 후 새 장 최초 진입, 현재 장 누락, 최종 누락 이동을 확인한 뒤 6번으로 진행한다. |
| 6 | 마이크 슬라이드와 메시지·사진 결과 연결 | 음성 인식 후 `다음`을 누르기 전 현재 카드에서 대기하고, 세 입력 방식의 결과가 같은 확인 화면에 연결되는지 검증한다. 완료 뒤 공유 정책 작업으로 넘어가기 전에 세션을 비운다. |
| 6-음성 카드 보완 | 신규 음성 카드 이동·입력 보존 | `src/components/IntakeTalkModal.tsx`의 `waitForNext`에서 정지·이전·다음이 `stopCurrentTake`의 `clearStep`을 호출해 저장된 응답을 삭제하지 않게 한다. 현재 카드 인식 확정 후 이동하고 늦은 인식 이벤트가 다른 카드에 반영되지 않게 한다. 메모 초안도 이동·반영 전에 확정한다. `src/lib/intakeSteps.ts`의 `guideStepComplete`와 신규 등록의 적용·필수 조건(`registrationReview.ts`, 고객·매물 검증)을 참고하여 필수 카드의 불완전 응답은 다음 이동을 막고 선택 항목만 건너뛰게 한다(고객명·선택 조건, 매물 연락처 중 하나 등 기존 기준 유지). 일반 확인 버튼은 마지막 카드에서 표시한다. 마이크 미지원·권한 거부 또는 오류 시 `useIntakeApply.tsx`와 두 RegistrationFlow 및 `RegistrationStepper.tsx`를 통해 인식된 초안을 보존하고 직접 입력으로 연결한다. 미입력은 공통 확인 화면에서 수정할 수 있게 하고 최종 등록 검증은 유지한다. 기존 수정 화면의 목록 UI·자동 진행 및 규칙 기반 파싱 유지. 정지·이전·다음의 값 보존, 필수/선택 이동, 메모, 직접 입력 대체 경로의 테스트를 추가하고 신규 카드 UI를 430px에서 확인한다. |
| 6-음성 필수 판정 보완 | 직접 입력과 음성 필수 조건 일치 및 최신 메모 반영 | `src/lib/intakeSteps.ts`의 신규 음성 카드 조건 판정에서 `flagFieldsForContext`, `flagsGuideCopy`, `flagsStepComplete`가 실제 금액(`money.partial.deposit`/`depositTo`)과 고객·매물별 `registrationReview.ts` 조건 기준을 사용하도록 연결한다. 무보증 월세에서 보험을 요구하지 않고, 건물 매수 고객에 대출 질문을 강제하지 않는다. 신규 음성 방·화장실 단계는 `needsRoomBathCounts`와 동일하게 적용한다. 날짜 범위는 시작일만 인식한 상태를 확정 범위로 오인해 자동 정지하지 않도록 실제 단일일/범위/협의 입력을 구분한다. `src/components/IntakeTalkModal.tsx`의 `commitNotesDraft`는 `handleApply`·`continueManually`가 같은 이벤트에서 읽는 `stepsRef.current`에도 최신 메모를 동기적으로 반영한다. 기존 수정 모드 UI·동작 보존. 신규 음성 카드 단위 테스트에 위 사례와 마지막 메모를 정지 없이 바로 반영하는 경로를 추가한다. |
| 6-입력 경계값 확인 | 신규 음성 방 수 검증 | `src/lib/intakeSteps.ts`의 `guideStepComplete`·`talkCardRecognitionDone`에서 신규 음성 3룸+ 방 수 최소 3, 투룸 방 수 2 고정과 화장실 양수 조건을 실제 파싱 결과로 검증한다. `src/lib/intakeParse.ts`의 `parseTalkRoomBathField` 및 `parseIntakeStep` 연결에서 투룸→화장실 1, 3룸+→방 2/화 1 거부 후 방 3/화 1 허용을 테스트한다. |
| 6-무보증 월세 허용 | 명시적 무보증과 미입력 구분 | 사용자 승인: 고객·매물 월세에서 보증금 없음 또는 0원을 명시한 경우만 허용하며 초기값 0·공란은 미입력으로 유지한다. `src/components/ManAmountInput.tsx`, `CustomerFormFields.tsx`, `PropertyEditor.tsx`의 월세 보증금 입력에 `보증금 없음` 선택과 명시적 0 표시를 제공하고 선택 해제·삭제·거래 유형 변경 시 초안의 확정 상태를 정리한다. `customerFormDraft.ts`, `customerFromDraft.ts`, 두 RegistrationFlow, `customerValidation.ts`, `propertyValidation.ts`, `registrationReview.ts`에 초안 확정 상태를 전달해 카드 검증·전체 확인(보증금 없음)·최종 저장을 일치시킨다. 기존 상세 편집과 복구 폼도 저장된 무보증 월세를 다시 수정·저장할 수 있어야 한다. 저장은 기존 숫자 0을 사용하고 초안용 확정 상태는 DB에 별도 저장하지 않는다. `intakeSteps.ts`의 `moneyFieldsComplete`, `intakeParse.ts`의 고객·매물 반영에서 명시적인 보증금 0과 양수 월세를 허용하되 월세액만 말한 경우는 보증금 미확정으로 유지한다. 메시지·사진·음성 모두 동일한 정책을 사용한다. 고객 희망 보증금 0~양수 범위는 실제 경계로 처리하며 보험 적용 기준은 양수 보증금 희망 여부를 유지한다. `matchCustomerProperty.ts`의 `wishBounds`·`amountFits` 및 `matchAmountFilter.ts` 관련 경계를 확인하여 무보증만 원하는 고객이 보증금 있는 매물에 무조건 매칭되지 않게 하고 무보증 자동 범위는 0으로 유지한다(수동 조정은 기존 방식). 매매·전세의 양수 필수 규칙 및 월세액 양수 검증 유지. DB 스키마 변경이나 기존 기록 일괄 수정 금지. `registrationFlow.test.ts`, `insuranceScope.test.ts`, `intakeSteps.test.ts`, `matchAmountFilter.test.ts`에 공란/명시 0/양수, 거래 전환, 기존 무보증 재편집·저장, 양방향 매칭과 알림 경계를 검증한다. |
| 6-무보증 후속 | 일정·기존 폼 검증 연결 | `src/app/schedules/new/page.tsx`, `src/app/schedules/[id]/page.tsx`의 `PropertyEditor`와 `findPropertiesValidationIssue` 호출에 매물 ID별 무보증 확정 상태를 전달한다. 일정에 직접 추가한 새 매물의 공란과 명시적 0을 구분하고 기존 저장된 무보증 매물 재편집·등록 매물 연결은 유지한다. `src/lib/propertyValidation.ts`에서 매물별 확정 상태를 적용하고 `src/components/CustomerForm.tsx`의 `draft.depositNone` 누락 useMemo 의존성을 보완한다. 기존 일정 저장·다른 매물·검증 정책을 유지하고 공란/무보증/복수 매물 테스트를 추가한다. |
| 7-1 | 공유 DB·타입·저장 기반 | 아래 `028_network_shared.sql`, `types.ts`(공유·완료 필드만), `networkShare.ts` 및 테스트, `storage.ts` 절의 공유·계약완료·복구 경로만 구현한다. 기존 권한·PII 차단 유지. 028 SQL은 작성만 하고 실제 DB 적용은 Codex 검수 후 사용자에게 안내한다. 앱 배포 전에 적용 및 확인한다. 신규 등록 모달·주소·목록 UI·029는 제외한다. |
| 7-1 보완 | 공유·완료 상태 저장의 원자성 및 검증 | 아직 미적용인 `supabase/migrations/028_network_shared.sql`과 `src/lib/storage.ts`에서 계약완료·복구의 소유자 전용 서버 경로를 보장한다. 일반 저장과 동시 요청이 DB의 최신 완료 상태·서버 완료일·공유 상태를 덮어쓰지 않도록 서버에서 원자적으로 보호하고, 복구는 명시적 소유자 동작으로 두 공유 OFF를 유지한다. 일반 UPDATE와 완료 RPC를 분리 호출하여 부분 성공하는 경로를 정리한다. 저장·공유 변경은 실제 반환 행을 확인해 캐시에 반영하며, 조회 실패와 행 없음 및 변경 실패를 구분한다. 기존 팀원 편집 정책·013/RLS/PII 차단을 유지한다. `networkShare.test.ts`를 `package.json`의 `test:unit`에 추가하고 완료·복구·동시 저장 및 실패 정합성에 대한 테스트 작성. 028은 DB에 적용하지 않는다. 운영 DB 적용은 SQL 검수와 7-4 배포 준비 후 별도 안내한다. |
| 7-1 최종 보완 | 완료·복구 상태 경계 | `src/lib/networkShare.ts`의 `planEntityWrite`와 미적용 `028_network_shared.sql`의 복구 RPC에서 실제 완료된 소유자 미삭제 행만 복구 대상으로 인정한다. 이미 복구된 진행 건에 재차 복구 요청이 오면 상태와 편집값을 바꾸지 않고 명확히 실패 처리한다. 완료 상태로 새로 등록되는 경우에도 서버 완료일·공유 OFF 규칙을 일관되게 적용한다. `networkShare.test.ts`에 진행 건 복구 거부 및 신규 완료 상태 경계를 추가한다. SQL 권한 및 원자성은 운영 적용 전에 별도 검증한다. 028 실제 적용 금지. |
| 7-2 | 구조화 주소·동일 호실 비교 | `types.ts`의 ListedProperty 구조 주소, `PropertyEditor.tsx`, `propertyRoomNo.ts`·테스트, `duplicateEntity.ts`·테스트, `PropertyRegistrationFlow.tsx`, 두 매물 신규/상세 페이지의 주소·중복 검사 연결만 구현한다. 기존 자유 입력 기록과 일정은 유지하고 기존 행을 백필하지 않는다. 같은 호실 묶음 UI는 7-4에서 연결한다. |
| 7-2 보완 | 자동 입력 주소 및 호실 확인 정합성 | `PropertyRegistrationFlow.tsx`의 `applyIntakeParsed`에서 주소 슬라이드를 방문하지 않고 확인 화면으로 바로 이동하는 메시지·음성·사진도 `propertyRoomNo.ts`의 구조 변환을 거쳐 초안에 반영한다. 신규 구조 대상의 `unitAddress` 누락이나 가져온 동 미확인은 최종 등록을 막고 확인 행에 `입력 필요`를 표시한다(`registrationReview.ts`, `properties/new/page.tsx`). `PropertyUnitAddressField.tsx`의 지상/지하 충돌 안내는 미해결 상태에서 잘못된 호실 키로 저장되지 않게 검증과 연결한다. 토지·건물과 기존 자유 입력 기록 및 일정은 유지한다. `matchPoolRedaction.ts`에서 권한 없는 사이트 매칭 요약에 신규 구조 주소 필드를 추가 노출하지 않으며 기존 허용 필드와 개인정보 차단은 유지한다. `propertyRoomNo.test.ts`, `registrationFlow.test.ts`, `matchPoolRedaction.test.ts`에 자동 입력→확인→저장, 동 미확인, 지하 충돌, 신규 필드 제한 회귀 테스트를 추가한다. |
| 7-3 | 신규 등록 공유 범위 선택 | 먼저 7-2의 작은 마무리: `duplicateEntity.ts`의 `syncUnitAddress`는 구조 변환 결과와 `composeUnitAddress` 표시 문자열을 함께 갱신하고, 기존 확정 구조가 보존되는지 `registrationFlow.test.ts`에서 실제 반환 객체로 확인한다. `properties/[id]/page.tsx` 저장에서 토지·건물 전환 시 `structuredUnitOf`로 불필요한 구조 데이터를 제거하고 같은 호실 그룹에서도 토지·건물을 제외한다. 이후 아래 `NetworkShareConfirmModal.tsx` 및 두 신규 페이지, `CustomerForm.tsx` 관련 등록 절만 구현한다. 두 공유 값을 같은 저장에 반영하고 취소 시 초안 유지, 중복 확인 및 등록 후 이동을 확인한다. 5~6번 입력 UI와 검증은 유지한다. |
| 7-4 | 공유 목록·상세·철회 갱신 | 아래 두 목록 페이지, `ListScrollShareTarget.tsx`, `TeamPropertyGroupCard.tsx`, `SwipeRevealRow.tsx`, 두 상세 페이지 절을 구현한다. 7-1의 저장 경로와 7-2의 동일 호실 키를 재사용한다. 두 신규 페이지의 등록 완료 탭도 요청값 대신 `upsertCustomer`/`upsertListedProperty` 반환 목록의 해당 ID(실제 DB 반영 상태)로 분류한다. 공유 철회·계약완료·복구와 기존 매칭 풀 갱신을 연결하고 기존 `applyMatchPoolRedaction` 및 권한 경계를 유지한다. 두 계정 확인 후 7번 완료, 세션 초기화. 외부 매칭·문의·채팅·029는 제외한다. |
| 7-4 보완 | 비공유 철회 서버 반영 | `src/lib/serverWorkspaceEntities.ts`의 `loadMatchPool*ForUser`와 `src/app/api/match-pool/route.ts`, `storage.ts`의 기존 매칭 풀 조회 및 `matchPools.ts`·`serverAlertDispatch.ts` 호출 경로에서 현재 공유 권한을 서버 기준으로 적용한다. 본인 진행 건과 접근 허용된 팀 공유 건만 기존 내부 매칭에 포함하고 두 공유가 OFF인 타인 건을 응답·알림 후보에서 제외한다. 협업 전용 공개는 8번의 전용 요약 API에서만 연결하고 기존 사이트 게이트를 해제하지 않는다. `applyMatchPoolRedaction`, 엄격 조회 실패 처리 및 이전 알림 기록 유지. 비공유·계약완료·삭제의 갱신과 기본/수동 조회 일치, 공유 철회 후 알림 대상 제외를 `matchPoolFreshness.test.ts`, `matchPools.test.ts`에 검증한다. 공유 중 삭제 금지 또한 028의 서버 상태 검증과 일치하도록 보완하고 기존 팀원 숨기기·일정 정책은 유지한다. 028은 적용하지 않는다. |
| 7-4 최종 보완 | 매칭 조회 경로·삭제 정책 일치 | `src/lib/storage.ts`의 기존 `getMatchPoolCustomers`/`getMatchPoolProperties`와 `listWorkspaceMatchPoolPayloads`에도 내부 매칭의 본인 진행·팀 공유 기준 및 조회 실패 구분을 적용한다. `matchPools.ts`의 실제 후보 계산에서 타인 비공유 건을 재분류해 사용하지 않도록 같은 기준을 적용하고, 기존 사이트 게이트와 알림 기록은 유지한다. `matchPools.test.ts`는 철회된 객체가 남아 있는 경우에도 후보에서 제외하는지 검증한다. 028의 실제 저장 시 공유 상태 확인을 통해 공유 중 삭제 금지를 보장하고, 기존 팀원 숨김·연결 일정 정책을 유지한다. 028은 아직 적용하지 않는다. 운영 배포 전 SQL과 두 계정 검증을 별도 실시한다. |
| 7-배포 검증 | DB 적용·두 계정 실환경 확인 | 7-4 최종 보완 코드 검증: 단위 563건 통과, lint 오류 0/기존 경고 17, build 성공. 격리 PostgreSQL 15의 합성 테이블·가상 두 계정에서 028 실행, 기존 완료 건 정리, 공유 중 삭제 차단, 완료일 보존, 복구·중복 복구 차단, 모든 공유 해제 및 타 계정 조회 제외 확인. 사용자가 Supabase SQL Editor의 028 실행 성공 화면을 확인했다. 실제 Supabase 스키마·RLS·앱의 두 계정 및 430px 화면 검증은 아직 남아 있다. 028은 재실행하지 않으며 배포 후 공유·철회·계약완료·복구를 확인한다. |
| 7-배포 입력 UI 보완 | 무보증 체크 제거 및 숫자 직접 입력 | `src/components/ManAmountInput.tsx`의 월세 보증금 전용 입력 옵션으로 공란과 명시적인 숫자 0을 구별해 호출부에 전달한다. 0 입력은 `0원`으로 표시하고 다시 눌러 수정할 수 있게 한다. `CustomerFormFields.tsx`·`PropertyEditor.tsx`에서 별도 `보증금 없음` 체크와 전용 칩을 제거하고 기존 내부 `depositNone`/`noDepositConfirmed`는 명시적인 0 입력으로만 설정·공란 삭제/양수/거래 전환으로 해제한다. 고객 단일·범위 토글 유지, 월세 희망 보증금 범위의 두 경계는 각각 공란과 명시적인 0을 구분한다(`customerFormDraft.ts`, `customerFromDraft.ts`, `customerValidation.ts`, `CustomerForm.tsx`, `CustomerRegistrationFlow.tsx`, `registrationReview.ts`의 관련 전달 구조 확인). 직접 입력, 자동 입력, 기존 무보증 재편집, 일정 매물 편집에서 0/공란 표시와 검증을 동일하게 유지한다. 처음 진입은 오류 없이, 현재 장의 필수 공란에서만 오류 표시. 매매·전세·월세액 및 기존 매칭 규칙은 유지. 430px에서 금액 라벨 겹침이 없어야 한다. `registrationFlow.test.ts`·관련 기존 테스트에 공란→0→삭제, 범위 경계, 거래 전환을 추가한다. 적용된 028 및 DB는 수정하지 않는다. |
| 7-금액 배치 개선 | 신규 등록 월세 금액 수직 배치 | `src/components/CustomerFormFields.tsx`와 `src/components/PropertyEditor.tsx`의 신규 슬라이드 월세 금액 그룹을 좌우 2열에서 보증금 위·월세 아래의 전폭 세로 배치로 변경한다. 고객은 각 금액의 제목 오른쪽에 기존 `단일`을 두고 단일이면 전폭 입력 1개, 범위이면 해당 그룹 안에서 `부터`·`까지`를 동일 너비 2열로 배치한다. 두 그룹의 토글은 독립적이며 값·검증·명시적 0·기존 금액 계산을 그대로 유지한다. 매물은 보증금과 월세 각각 전폭 입력, 관리비는 기존 순서 유지. 430px 이하에서 라벨 겹침과 가로 넘침이 없도록 확인한다. 기존 한 화면 폼 복구 경로 및 일정·상세 편집 레이아웃은 변경하지 않는다. DB 변경 없음. |
| 7-복구 공유 범위 | 계약완료 복구 시 공유 다시 선택 | 사용자 확정: `복구/수정` 동작 및 기존 ID·최초 등록일을 유지하고 재등록으로 바꾸지 않는다. 두 상세 페이지(`customers/[id]/page.tsx`, `properties/[id]/page.tsx`)의 복구 저장 경로에서 검증·중복 확인 후 `NetworkShareConfirmModal.tsx`를 재사용하여 두 공유를 OFF 기본값으로 다시 선택한다. 모달 확인은 `복구하기`, 취소는 수정 초안을 유지하며 원본은 완료 상태로 유지한다. 기존 일반 수정에는 모달을 추가하지 않는다. 선택값과 완료 해제·편집값은 `storage.ts`·`networkShare.ts`의 복구 경로와 신규 `supabase/migrations/029_restore_contract_sharing.sql`을 통해 원자적으로 저장하고 실제 반환 행을 반영한다. 이미 적용된 028은 수정하지 않는다. 등록자·팀 자격·미삭제·완료 상태의 서버 검증을 유지하며 공유 자격 없는 항목은 OFF로 처리한다. 실패 시 모달·초안·기존 완료 상태 유지. 두 상세 및 `networkShare.test.ts`에 공유 조합·취소·실패·일반 수정 회귀를 검증한다. 029는 작성만 하며 Codex 로컬 SQL 검증 후 적용 안내. 기존 계획의 외부 문의 마이그레이션은 아직 미작성이라 030으로 번호를 이동한다. |
| 8-1 | 외부 협력업체 매칭 서버·공개 응답 | 아래 `publicNetworkMatch.ts`·테스트 및 `src/app/api/network-matches/route.ts` 절의 서버 조회와 공개 DTO만 구현한다. 기존 `propertyMatchesCustomer`를 재사용하고 기준 기록은 본인 소유만 인정한다. 사용자 확정: 동일 팀이라도 상대의 팀 공유 OFF·협업 공유 ON 건은 외부 업체와 동일한 제한된 요약으로 매칭 가능하며, 팀 공유 ON인 동일 팀 기록은 기존 내부 매칭을 우선해 외부 결과에서 중복 제외한다. 타 팀/독립 업체의 협업 공유 ON은 외부 후보, 두 공유 OFF·삭제·완료·데모는 제외한다. 기본 내부 API·기존 사이트 게이트 및 개인정보 보호 유지. 공개 DTO와 양방향 일치 테스트 작성; UI·문의·채팅·030은 제외한다. 완료 검증 후 8-2 진행. |
| 8-1 보완 | 공개 DTO·조회 완전성 | `src/lib/publicNetworkMatch.ts`, `src/lib/publicNetworkMatch.test.ts`, `src/app/api/network-matches/route.ts`: 공개 지역은 `src/lib/seoulRegions.ts` 등 확인된 지역 목록을 사용해 새로 구성하고 확인되지 않은 부분은 생략한다. 유형·거래·건물 종류도 기존 허용값만 전달한다. 후보 조회는 안정적인 순서로 페이지를 끝까지 읽고, 조건 판정 후 적격 업체만 묶음 조회하여 조회 상한으로 후보가 누락되지 않게 한다. 조회 오류는 빈 성공 응답과 구별한다. 테스트에 공개 DTO 허용값, 복수 페이지와 조회 오류를 추가한다. `publicBusinessPhone`은 현재 `src/lib/userUiPrefs.ts`의 전체 덮어쓰기와 병합에서 보존되지 않으므로 공개 설정이 안전하게 저장되는 후속 작업 전까지 번호를 공개하지 않는다. 기존 로그인 전화번호는 사용하지 않는다. 불투명 ID는 운영 공개 전 독립적인 고정 서버 비밀로 확정하며 서비스 키 교체와 분리한다. 기존 내부 매칭·게이트·DB는 변경하지 않는다. Codex 검증 후 8-2 진행. |
| 8-2 | 외부 매칭 화면 연결 | 두 상세 페이지의 기존 `MatchingPropertiesSection`/`MatchingCustomersSection` 인근에 8-1의 공개 요약만 표시하고 전화 연결, 오류/빈 상태, 최신 조회·공유 철회 갱신을 연결한다. 내부 매칭과 같은 건 중복 표시 금지. 기존 상세별 금액 조정·신규·제외 기능과의 정합성을 확인하여 외부 공개 ID 기준으로 연결하고 기존 내부 설정과 알림 기록을 보존한다. 수동 금액 조회는 `src/app/api/network-matches/route.ts`와 `src/lib/publicNetworkMatch.ts`에서 검증한 범위를 `propertyMatchesCustomer`의 기존 `ManualAmountFilter`로 전달한다. 자동 후보를 받은 뒤 화면에서만 금액을 필터링하지 않는다(자동 범위 밖 신규 후보도 찾아야 함). 두 상세와 `src/hooks/useMatchAmountFilter.ts`, `src/hooks/useMatchPrefs.ts`의 건별 저장을 재사용하되 외부 공개 ID와 내부 원본 ID 영역을 구분한다. `deposit`과 `monthlyRent`의 최소·최대를 각각 독립적으로 전달하며 공란과 0을 구분하고 `parseAmountBound` 기준으로 검증한다. 외부 신규·제외 기능도 이번 단계에서 연결한다(내부 구현·알림 정책은 변경하지 않음). 외부 전용 상세 키와 공개 ID 기준으로 첫 성공 조회를 기준 기록으로 삼고, 동일 조건의 실제 신규만 상단에 표시한다. 조회 오류는 기준 기록을 바꾸지 않으며 금액 변경은 새 기준으로 삼는다. 카드의 매칭에서 제외 버튼·좌우 스와이프는 기존 `MatchListPanel.tsx`의 확인 모달 및 실행 취소 UX와 동일하게 동작하고, 제외 기록은 `userUiPrefs.ts`의 계정별 동기화 경로를 재사용하여 금액 변경·재진입에도 유지한다. 제외 취소는 신규로 표시하지 않는다. 중복 제거는 서버 판정에 맡기고 원본 ID를 공개 DTO에 추가하거나 공개 ID와 내부 ID를 직접 비교하지 않는다. 관련 상태·범위·오류 테스트를 작성한다. 번호는 현재 항상 미공개이므로 전화 버튼을 숨기고, 문의 버튼은 실제 문의 연결 전에는 노출하지 않는다. 공개 업무 번호 설정은 8-2 이후 별도 작업으로 정한다. 운영 검증 전 서버 전용 `NETWORK_MATCH_ID_SECRET`을 설정하고 이후 동일 값을 유지한다. DB 페이지 조회 상한이 500 이상인지 운영 검증 때 확인한다. 완료 검증 및 두 계정 확인 후 클리어. |
| 8-2 보완 | 외부 매칭 최신 상태·미리보기 정합성 | `src/hooks/useNetworkMatches.ts`, `src/lib/networkMatchClient.ts`, `src/hooks/useExternalMatches.ts`, `src/components/NetworkMatchSection.tsx`, 두 상세 페이지: 기준 기록 소유·진행 여부와 현재 계정을 조회 조건에 포함하고 비대상 화면에서는 조회·카드·모달을 표시하지 않는다. 계정 또는 기준/금액 변경과 로그아웃 시 이전 결과를 정리한다. 404는 카드 전체 제거, 인증 실패는 이전 결과 노출 중단, 일시적 조회 오류만 동일 조건의 기존 카드 유지(상태 확인 안내)로 구분한다. `src/lib/matchPoolFreshness.ts`의 세대 판정은 성공뿐 아니라 실패에도 적용(기존 내부 갱신 회귀 테스트 유지); 취소·세대 지난 응답은 상태를 변경하지 않는다. 외부 카드 탭은 최신 서버 조회 결과에서 공개 ID를 확인한 뒤에만 미리보기 열고 확인 처리한다. 조회 오류·철회 시 기존 내부 카드와 같은 안내, 열린 미리보기는 대상이 사라지면 닫는다. 신규에서 일반으로 이동해도 미리보기는 유지되도록 두 그룹의 모달 상태를 공통 위치에서 관리한다. 외부 신규 그룹은 서버 등록순 유지, 기존 전체 신규 그룹 인근 상단에 표시한다. `networkMatchClient.ts`의 금액 미입력은 무보증과 구별해 표시한다. 기존 `networkMatchClient.test.ts`·`matchPoolFreshness.test.ts`에 상태 전환·금액·최신 응답 판정 회귀 및 필요한 화면 테스트를 추가한다. DB·문의·채팅·공개 업무 번호 설정은 제외, Codex 검증 후 8-3 준비. |
| 8-2 최종 보완 | 조회 취소·카드 상태 마무리 | `src/hooks/useNetworkMatches.ts`의 효과 정리에서 폐기된 조회 세션 자체를 종료하고 `verifyNetworkCard` 재시도까지 중단한다(진행 중 카드 확인이 정리 뒤 새 요청을 시작하지 않도록). `src/components/NetworkMatchSection.tsx`의 카드 컨트롤러는 계정·기준·금액·활성 상태 키가 바뀌면 모달/확인/안내를 초기화하고 지난 카드 확인의 완료 처리도 무시한다. 두 상세에서 외부 매칭용 현재 계정은 `src/lib/auth.ts`의 `subscribeAuthChange` 및 `getAuthEpoch`를 통해 반응하도록 연결하고 이전 agent 정보로 대체하지 않는다. `src/hooks/useExternalMatches.ts`는 신규 구분 후 원래 서버 순서를 보존한다(날짜만 가지고 다시 정렬하면 같은 날 등록 순서가 바뀜). `src/lib/networkMatchClient.ts` 및 `networkMatchClient.test.ts`에 조회 세션 취소와 카드 검증 종료, 서버 순서 보존 테스트를 작성한다. 기존 내부 기능·DB·문의·채팅 제외. Codex 검증 후 430px/두 계정 운영 확인은 서버 비밀 설정 뒤 수행한다. |
| 8-3 | 외부 매칭 문의 기반 | 아래 `030_network_property_inquiries.sql`과 두 문의 API 절만 구현한다. Codex 검수 후 운영 DB 적용을 안내하며, 채팅 화면은 다음 단계에서 연결한다. |
| 8-3 보완 | 문의 DB 정합성·목록 및 권한 | 미적용 `supabase/migrations/030_network_property_inquiries.sql`, `src/lib/propertyInquiry.ts`, `src/lib/propertyInquiry.test.ts`, `src/app/api/property-inquiries/route.ts`, `src/app/api/property-inquiries/[threadId]/messages/route.ts`, `src/lib/publicNetworkMatch.ts` 및 해당 테스트: ① 고객 소유자·매물 소유자·고객 ID·매물 ID의 방향 독립 고유 키로 한 방을 유지하고 양방향 재요청·동시 생성에서 기존 방 반환. 최초 문의 방향 및 공개 요약은 별도로 보존. ② 원본 연결 정보 테이블은 서버 전용 권한으로 제한하고 참여자 확인 및 RLS 유지. 요약은 공개 DTO 허용값만 사용, 상대 비공유 기준 기록을 공개하지 않음. ③ 새 방 생성 시 DB에서도 잠금/현재 상태 확인을 통해 공유 철회·완료·삭제 및 기준/대상 변경과의 정합성을 확보하고, 변경된 경우 재조회 판정 경로로 처리한다. 기존 방은 목록/메시지 API에서 계속 읽고 대화 가능. ④ 메시지 추가와 최신 시각·마지막 메시지 갱신은 하나의 DB 트랜잭션으로 처리하고 시간 역전 및 중복 전송 방지(요청 식별자 재사용), 실패 시 성공 표시 금지. 최초 메시지도 같은 원칙. ⑤ 목록은 마지막 메시지를 각 방 기준으로 정확히 조회하고 안정적인 시각+ID 커서로 페이지 처리, 메시지 조회는 최신 페이지부터 과거/신규를 누락 없이 조회하며 같은 시각의 메시지도 유지. 상세 응답에 상대 업체 상호 포함. ⑥ 메시지 속도 제한은 계정별 분당 20건, 같은 방에서 해당 발신자별 분당 10건(두 참여자의 합산 제한 아님), 중복 재시도는 새 전송 횟수에 포함하지 않는다. 동시 전송에도 한도를 유지하고 429에 재시도 안내를 제공한다. 방의 마지막 메시지 본문 중복 저장은 허용하되 메시지 원본 및 마지막 메시지 ID·시각·본문을 같은 트랜잭션에서 갱신한다. 선택적 최초 메시지 포함 생성 요청도 원자적으로 처리한다. 새 RPC는 서버 전용 실행 권한과 고정 search_path, 명시적 참여자 확인을 유지하고 일반 역할의 직접 접근을 제한한다. 테스트 및 SQL 검증 기준 추가. DB 적용은 Codex 검수 전 금지, 기존 001~029·채팅 화면·전화 공개는 변경하지 않음. |
| 8-3 최종 보완 | 문의 생성 시점과 응답 정합성 | 미적용 `supabase/migrations/030_network_property_inquiries.sql`, `src/lib/publicNetworkMatch.ts`, `src/lib/propertyInquiry.ts`, `src/app/api/property-inquiries/route.ts` 및 해당 테스트: 서버가 매칭 판정에 사용한 기준/대상 레코드 상태와 RPC에서 잠근 현재 상태가 동일한지 확인한다(금액·유형·조건·기간 등도 포함, 서버 내부에서만 비교). 상태 변경 시 PI001 재판정 경로를 사용한다. 원본 ID뿐 아니라 계정 연결 정보도 서버 전용으로 제한하고 클라이언트는 공개 응답 API만 사용한다(RLS 유지). 최초 메시지를 요청했는데 RPC 반환 메시지가 없으면 성공 응답하지 않는다. 기존방 조회 및 메시지 정책, 방향 독립 키, 트랜잭션, 속도 제한 유지. 관련 회귀 테스트 작성. 실제 격리 PostgreSQL 검증은 Codex가 수행하며 Docker 엔진 실행 필요, 운영 030 적용은 그 이후. |
| 8-3 전화번호 공개 설정 | 선택적 공개 업무 연락처 | 8-3 문의 기반 이후 8-4 이전에 진행. `src/app/account/edit/page.tsx`의 기존 전화 입력과 별도로 업무용 번호 및 협력업체 공개 동의를 제공한다. 기본 OFF, 기존 로그인/등록 전화번호 자동 복사 금지, 동의 철회 시 신규 조회에서 번호 제거. `src/lib/userUiPrefs.ts`의 전체 JSON 저장과 분리된 소유자 전용 DB 저장 구조를 새 마이그레이션 031로 설계하고, 인증된 본인 설정 조회·변경 API와 `src/lib/publicNetworkMatch.ts`의 공개 업체 DTO를 연결한다. 기존 프로필·알림·숨김 저장 보존, 공개 동의 없는 번호는 매칭/채팅 응답에 포함하지 않으며 채팅 전화번호는 최신 동의 기준으로 판단한다. `agency_public_contacts`는 서버 전용 접근 및 본인 설정 API(`/api/account/public-contact` GET/PUT)로 독립 저장한다. `src/app/account/edit/page.tsx`의 기존 프로필 폼과 독립된 저장 버튼으로 처리하고 번호 변경 시 공개 동의를 해제해 다시 확인받는다. 동의 철회/번호 삭제는 즉시 서버 저장하고 실패하면 저장 완료로 표시하지 않는다. `src/lib/publicNetworkMatch.ts`의 문의 대상 스냅샷에는 번호를 포함하지 않으며 `src/lib/propertyInquiry.ts` 및 두 문의 API에서 상대 업체의 최신 공개 동의만 사용한다. 030 및 기존 마이그레이션은 수정하지 않는다. 상세 구현 전 관련 호출부 및 030 구조를 대조하여 확정한다. Codex 검증 및 SQL 적용 안내. |
| 8-3 전화번호 공개 보완 | 동의 저장 정합성·최신 표시 | 미적용 `supabase/migrations/031_agency_public_contacts.sql`, `src/lib/publicContact.ts`, `src/lib/publicContactClient.ts`, `src/app/api/account/public-contact/route.ts`, `src/app/account/edit/page.tsx`, `src/components/NetworkMatchSection.tsx`, 두 상세 페이지, `src/lib/publicContact.test.ts`, `src/lib/propertyInquiry.test.ts`: 공개 동의 ON은 사용자가 화면에서 확인한 저장 번호와 최신 DB 번호가 일치할 때만 처리한다. 계정별 저장을 원자적으로 처리하여 동시에 번호 변경·삭제·동의 철회가 들어와도 이전 상태를 다시 덮어쓰지 않도록 한다(서버 전용 RPC 또는 버전 조건부 저장, 충돌은 재조회 안내). 버전은 삭제·재등록 후에도 이전 요청의 버전과 같아지지 않는 값으로 발급하고, 존재하지 않는 행의 동시 생성도 계정 단위로 직렬화한다. 동의 ON 요청은 확인 번호와 버전을 모두 일치시켜야 한다. 동의 OFF·삭제는 항상 가능하도록 하며 입력값 변경 중에도 기존 공개를 끌 수 있게 한다. 계정 전환/로그아웃 및 비동기 응답 정리에는 `src/hooks/useAuthUserId.ts`를 재사용한다. 조회 실패 시 이전 공개 번호를 최신 확인된 번호처럼 표시하지 않고 전화 버튼을 숨긴다. 기존 매칭 목록의 오류 안내는 유지한다. `loadCounterparts`의 동의 ON/OFF 및 최신 번호, 스냅샷 번호 미노출, 번호 변경 및 저장 충돌 회귀 테스트 추가. 030 및 기존 마이그레이션 수정 금지, 031은 검증 전 미적용. |
| 8-3 전화번호 공개 최종 보완 | 동의 버전의 영속성과 필수 검증 | 미적용 `supabase/migrations/031_agency_public_contacts.sql`, `src/lib/publicContact.ts`, `src/lib/publicContactClient.ts`, `src/app/api/account/public-contact/route.ts`, `src/app/account/edit/page.tsx`, `src/lib/publicContact.test.ts`: 기존 보완의 완료 조건 중 누락된 버전 규칙만 마무리한다. 번호 삭제 후 재등록에서도 이전 버전이 재사용되지 않도록 번호 없는 상태의 버전 기록을 유지하거나 동등한 영속적 설계를 사용한다(삭제 시 번호·동의 정보는 제거). 번호 저장과 동의 ON은 확인 버전 필수, ON은 확인 번호도 필수이며 서버·RPC 모두 검증한다. OFF/삭제는 항상 가능하고 이미 비공개/번호 없음이어도 이전 동의 요청을 무효화하도록 버전을 갱신한다. 초기 조회 미완료/실패 상태에서는 번호 저장·ON을 막고 재조회 안내, OFF/삭제는 가능한 상태에서 유지. 관련 테스트와 SQL 기준을 맞춘다. 030 수정 금지, 031 운영 적용 전 Codex 검증. |
| 8-3 전화번호 SQL 실행 보완 | 031 실제 PostgreSQL 문법 및 제약 | Codex 격리 PostgreSQL 15 실행에서 `supabase/migrations/031_agency_public_contacts.sql`의 `if p_expected_version <> case ... end then` 구문이 함수 생성 시 syntax error를 발생시킴. CASE 표현식을 괄호로 묶어 비교한다(파일 변경 없이 격리 검증에서 이 수정으로 함수 생성·번호 저장·공개·철회·변경·삭제·재등록 정상 확인). 동의 ON CHECK는 `consented_phone is not null`도 명시하여 SQL NULL 판정에도 동의 당시 번호 필수 조건을 명확히 보장한다. `src/lib/publicContact.test.ts`의 기존 SQL 정적 검사도 필요한 만큼만 갱신한다. 다른 기능 및 001~030 변경 금지. 031 운영 적용은 최종 파일의 격리 실행 검증 후. |
| 8-4 | 간단한 문의 채팅 UI | 아래 채팅 화면 절의 1:1 텍스트 문의·전화·공개 요약 연결을 구현한다. 대화 목록과 상세는 화면이 보이는 동안 제한된 주기(목록 15초, 열린 대화 5초 정도) 및 재포커스 시 최신 API로 갱신하며 중복 요청·오래된 응답·계정/방 변경을 정리한다. 기존 메시지 ID와 서버 커서를 보존하고 `after`의 hasMore를 끝까지 처리, 과거 메시지 추가 시 스크롤 위치 유지, 하단에 있을 때만 새로운 메시지로 자동 스크롤한다. 메시지 입력은 최대 1000자·공란 금지, 실패한 전송은 같은 본문과 요청 ID로 재시도하며 성공 전 입력을 지우지 않고 중복 클릭을 막는다. 전화 버튼은 최신 `counterpartPhone`이 확인된 경우만 원터치 연결(조회 오류 시 숨김). `NetworkMatchSection.tsx` 및 두 상세의 문의 버튼은 대상 공개 ID와 현재 저장 금액 범위를 API로 전달하고 처리 중 중복 클릭을 막으며 409/오류 시 안내한다. 새 메시지 푸시·읽음 표시·첨부 기능은 이번 범위 제외. `BottomTabBar.tsx`와 `AppShell.tsx`의 모바일 하단바·키보드·safe-area 및 입력 접근을 검증한다. 완료 후 전체 검증. |
| 8-4 보완 | 채팅 상태·메시지 순서 및 재시도 | `src/app/chat/page.tsx`, `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts`, `src/hooks/useVisiblePolling.ts`, `src/components/NetworkMatchSection.tsx` 및 직접 호출부: 전송 응답·폴링·과거 조회를 ID 중복 없이 서버 시각+ID 순으로 병합(마이크로초 보존, 전송 응답으로 커서를 건너뛰지 않음). 전송 중 수정한 새 초안 보존 또는 입력 잠금으로 유실 방지. 429는 retryAfterSeconds에 맞는 재시도 안내와 버튼 대기, 타이머 정리. 목록 갱신·더 보기 응답의 최신성/커서 일관성, 계정/방 변경시 moreBusy 등 상태 초기화, 마운트 해제 후 오래된 응답 및 이동 차단. 인증 실패/404는 모든 조회 경로에서 기존 목록·대화·상호·번호와 커서 정리, 일시 오류만 동일 계정/방의 내용 유지 및 전화 숨김. 문의 생성 409/404 안내 후 실제 목록 최신 조회, 성공 응답의 방 ID와 메시지 필수값 확인. 병합/초안/재시도/페이지 회귀 테스트 추가, 430px 및 좁은 화면 키보드/스크롤/탭바 검증 기준. 기존 DB·푸시·읽음·첨부 변경 금지. |
| 8-4 최종 보완 | 인증 종료와 채팅 응답 완료 조건 | `src/app/chat/page.tsx`, `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryClient.ts` 및 `inquiryClient.test.ts`: 목록의 인증 종료에서 진행 중 갱신/더 보기 세대도 무효화하고 이전 응답이 목록을 다시 채우지 않게 한다(대화 화면 clearAll과 같은 원칙). 계정/방 키와 현재 표시 상태를 함께 확인하고 인증 종료 시 초안·커서·전화 및 이전 결과 정리. 메시지 페이지의 hasMore/cursor와 방 ID 일치, 전송 응답의 본문·mine·필수값 검증을 완료하여 불완전 응답이 성공으로 표시되지 않도록 한다. 동일 원칙의 정상 상태 전환/응답 검증 회귀 테스트 추가. 기존 DB 및 다른 기능 변경 금지. 최종 Codex 검증 뒤 운영 031 적용 여부 확인, 배포 후 두 계정·430px 및 좁은 화면 확인. |

- 4-보완은 두 상세 페이지의 빈 매칭 결과에도 `GroupedMatches`의 `ownAll`과 `partnerAll`을 포함한다. 5-입력 검증 보완은 월세 매물의 전체 확인에서 입력된 보증금을 유지하고 누락된 월세만 `입력 필요`로 표시한다. 두 행 모두 같은 거래 슬라이드로 이동한다.
- 순서 1에서는 판정·정렬·테스트까지만 한다. 모달, 저장, 신규 표시, 제외, 알림 문구, 공유 UI는 해당 작업에서 진행한다. 합의되지 않은 필수 조건 미입력의 푸시 정책은 이 단계에서 새로 정하지 않는다.
- 각 작업이 끝나면 `완료 번호 / 변경 파일 / 다음에 재사용할 함수·컴포넌트 / 실행한 검증과 결과 / 실제로 남은 작업`을 짧게 출력한다. 작업과 검증이 끝난 상태에서 이 내용을 복사해 두면 세션을 비운 뒤에도 이어갈 수 있다. 수정 중이거나 실패 원인을 확인하는 중에는 현재 세션에서 해당 문제를 먼저 마무리한다.
- 2번의 출시 전 브라우저 검증에는 모바일 모달, 재로그인 복원, 실제 Supabase 연결에서 두 브라우저 간 저장·초기화와 오프라인 후 복구를 포함한다. 백오프 단위 테스트는 현재 실제 시간 구간에 의존하므로 반복 실행에서 간헐 실패가 확인되면 테스트 타이머를 제어하도록 보완한다.
- 새 세션의 첫 지시는 `PLAN.md의 Claude Code 작업 순서에서 N번만 진행해. 직전 인수인계는 아래와 같아. 완료된 내용은 관련 파일에서 확인하고, 그 범위를 다시 구현하지 마.`로 시작하고 인수인계를 붙인다. 앞 단계의 전체 대화와 긴 로그를 전달할 필요는 없다.

## ① 작업 개요

자동 매칭에 거래별 기본 금액 범위를 적용하고, 고객·매물 상세 하단에서 금액을 조정해 다시 조회할 수 있게 한다.
수동 조정값은 계정의 고객·매물별 조회 설정으로 저장한다. 저장 조건에 새로 들어온 결과는 `신규 매칭`으로 목록 상단에 표시한다.

## ② 수정·생성할 정확한 파일 경로

| 구분 | 경로 |
| --- | --- |
| 수정 | `src/app/customers/[id]/page.tsx` |
| 수정 | `src/app/properties/[id]/page.tsx` |
| 신규 | `src/components/MatchAmountFilterModal.tsx` |
| 신규 | `src/hooks/useMatchAmountFilter.ts` |
| 신규 | `src/lib/matchAmountFilter.ts` |
| 신규 | `src/lib/matchAmountFilter.test.ts` |
| 수정 | `src/lib/matchDisplay.ts` |
| 수정 | `src/lib/matchCustomerProperty.ts` |
| 수정 | `src/lib/matchPools.ts` |
| 수정 | `src/lib/matchPools.test.ts` |
| 수정 | `src/components/MatchListPanel.tsx` |
| 수정 | `src/components/SwipeRevealRow.tsx` |
| 수정 | `src/lib/alertMessaging.ts` |
| 수정 | `src/lib/alertLabels.test.ts` |
| 수정 | `src/hooks/useMatchPool.ts` |
| 수정 | `src/lib/storage.ts` |
| 수정 | `src/app/api/match-pool/route.ts` |
| 수정 | `src/lib/serverWorkspaceEntities.ts` |
| 수정 | `src/lib/userUiPrefs.ts` |

## ③ 파일별 변경 로직

- 두 상세 페이지에서 기존 `조건에 맞는 매물` 또는 `조건에 맞는 고객` 제목과 같은 줄 오른쪽에 `금액 조정` 버튼을 둔다. 버튼 하나가 아래의 내 목록과 현장동선내 공유 목록에 함께 적용된다. 두 목록이 모두 비어 있을 때도 같은 자리에 버튼을 유지한다. 기존 `MatchingPropertiesSection`·`MatchingCustomersSection` 카드는 재사용한다.
- 두 상세 페이지는 상세 종류와 ID별 저장 설정을 불러온다. `이 범위로 다시 찾기`를 누르면 조정 범위를 저장하고 목록에 적용한다. 모달에서 `기본 금액으로 초기화` 후 적용하거나 목록에서 `기본 결과 보기`를 누르면 저장된 범위를 지우고 자동 결과로 돌아간다. 닫기는 미적용 입력을 버린다. 다른 상세로 이동하면 그 대상의 설정을 불러온다. 기본 자동 매칭 결과는 기존 알림 딥링크와 알림 읽음 처리에 사용한다.
- `userUiPrefs.ts`의 기존 `profiles.ui_prefs` 읽기·병합·저장 경로에 계정별 매칭 조회 설정을 추가한다. 키는 상세 종류와 엔티티 ID, 값은 적용한 범위와 변경 순서를 판단할 정보다. 초기화도 병합에서 유지될 수 있도록 기록한다. 기존 알림·숨김 설정을 보존하고, 다시 로그인하거나 새로고침해도 동일한 계정과 상세에서 설정을 복원한다.
- `MatchAmountFilterModal.tsx`는 기존 `src/components/ui/Modal.tsx`의 하단 시트와 `footer`를 사용한다. 푸터에 전폭 버튼 두 개를 세로로 배치한다. 위는 **`이 범위로 다시 찾기`**, 바로 아래는 **`닫기`**다. `showClose={false}`로 두고 `headerRight`는 지정하지 않는다. `닫기`는 `type="button"`으로 처리한다. 적용 성공 시 시트를 닫고 기존 목록 자리에서 결과를 갱신한다.
- 모달 입력은 매매 `매매가`, 전세 `보증금`, 월세 `보증금`과 `월세`를 각각 한 줄씩 표시한다. 각 줄에 `최소`, `최대`, `만원` 단위를 표시한다. 고객 상세의 안내는 `이 금액에 맞는 매물을 찾아요.`, 매물 상세의 안내는 `이 금액으로 맞는 고객을 찾아요.`로 한다. 고객 상세에는 저장된 희망 금액을, 매물 상세에는 등록 금액을 기준으로 표시한다.
- 첫 모달 열기와 `기본 금액으로 초기화` 시 고객 상세의 입력칸에 실제 자동 조회 최소·최대값을 채운다. 월세는 두 항목 모두 채운다. 매물 상세에는 등록 금액을 최소·최대 양쪽에 채우고, 기본 조회는 그 금액을 각 고객의 자동 매칭 범위와 비교한다. 기준값이 미입력이면 해당 칸을 비운다. 조정 뒤 다시 열면 마지막 적용값을 채운다. 기본값 그대로 다시 찾으면 자동 조회 상태를 유지한다.
- `matchAmountFilter.ts`에서 공란과 0을 구분하고, 음수·정수가 아닌 값·안전한 정수 범위 초과·하한이 상한보다 큰 값을 검증한다. 양쪽 경계는 각각 생략할 수 있으며 입력한 경계는 포함한다. 모두 비우고 적용하면 기본 결과로 돌아간다. 직접 입력한 경계는 입력값 그대로 적용한다.
- 기본 자동 범위 밖으로 넓혀 수동 입력할 때는 모달에 기준과 차액을 표시하고 `입력한 금액으로 조회할게요` 확인 후 진행한다. 매물 상세는 등록 금액에 거래 유형별 범위 계산을 적용한 값을 확인 기준으로만 사용한다. 기준 미입력인 항목은 확인 기준을 계산하지 않는다. 금액이 바뀌면 확인 상태를 초기화한다.
- 입력 확인은 모달 안에서 보여준다. 사용자가 확인하면 수동 조회는 가능하며 이 입력으로 매칭 푸시를 발송하지 않는다. 기본 자동 범위 밖의 매물도 자동 매칭 푸시 대상에서 제외한다.
- `matchDisplay.ts`의 `groupedMatchesForCustomer`와 `groupedMatchesForProperty`에 상세 화면만 전달하는 선택적 수동 범위를 추가한다. 기존 호출은 현재 기본 경로를 사용한다. `splitCustomersForMatching`·`splitPropertiesForMatching`과 내 항목·상대 항목 구성을 유지한다.
- `matchCustomerProperty.ts`의 수동 조회는 접근 가능한 전체 후보 풀에 금액 조건을 적용한다. 고객 상세는 후보 매물의 실제 금액이 입력 범위 안인지 확인한다. 매물 상세는 입력한 금액 범위와 후보 고객의 등록 희망 범위가 겹치는지 확인한다. 금액을 조정한 항목의 후보 금액이 미입력이면 해당 조건을 충족한 것으로 취급하지 않는다. 월세는 조정한 두 금액 조건을 모두 충족해야 한다. 미조정 항목과 금액 외 조건은 기존 규칙을 적용한다.
- 자동 매칭은 매매가·전세 보증금·월세 보증금에 희망 금액의 80~120%를 적용하고, 두 경계를 각각 가장 가까운 1,000만 원 단위로 반올림한다. 1억 미만에도 같은 단위를 쓴다. 월세액에는 80~140%를 적용한다. 희망 범위가 등록된 경우 하한에는 최소 금액을, 상한에는 최대 금액을 사용한다. 경계값은 포함한다. 반올림한 범위가 원래 양수 희망 금액 또는 희망 범위 전체를 포함하지 못하거나 양쪽 경계가 같아지면, 해당 항목은 반올림 전 경계로 조회한다. `matchPools.ts`도 같은 판정을 쓰고, 화면 노출 개수와 후보 수가 금액 조건을 바꾸지 않게 한다. 기본 범위 안에서 등록 상한을 넘은 결괏값은 `예산 협의`와 초과 금액을 표시한다.
- 자동·수동 결과 모두 각 목록 안에서 희망 금액과의 차이가 작은 순으로 정렬한다. 희망액 하나면 그 금액과의 차이를, 희망 범위가 있으면 범위까지의 차이를 사용한다. 범위 안은 차이 0으로 처리한다. 월세는 보증금과 월세의 차이를 각 희망 기준 대비 비율로 계산해 평균한다. 금액 적합도가 같으면 결과에 표시되는 매물 또는 고객의 최초 등록일(`createdAt`)이 최신인 순으로 정렬하고, 동시각에는 ID로 순서를 고정한다. 수정일이나 가격 자체를 우선 정렬 기준으로 쓰지 않는다.
- 현재 조회 조건에 이미 들어 있던 결과는 기존 목록에 둔다. 같은 조건에서 새 등록이나 조건 변경으로 들어온 항목은 고객·매물 쌍 기준으로 중복 제거하고, 상세의 두 일반 목록 위에 `신규 매칭` 그룹으로 올린다. 조건 저장 시 현재 결과를 기준으로 기록해 과거 항목에 신규 표시가 한꺼번에 붙는 일을 막는다. 신규 상태는 계정별로 유지하고, 카드를 열어 확인하면 기존 목록으로 이동한다. 각 그룹 안에서는 금액 적합도 순, 동점이면 최근 등록순을 적용한다. 신규 표시와 푸시 판정은 독립적으로 유지한다.
- 3번에서 두 상세의 기존 알림 진입과 스크롤 대상은 자동 매칭을 기준으로 분리한다. 저장한 수동 범위가 알림 대상을 가린 경우 해당 진입에서만 자동 결과 또는 대상 카드를 확인할 수 있게 하고, 저장 범위는 보존한다. 특정 대상의 조회 불가 안내와 예전 일반 이동 링크 처리는 4번에서 연결한다.
- 4번의 알림 대상 확인은 `src/lib/matchDisplay.ts`의 일반 목록 표시 제한 전에 수행한다. 두 상세 페이지와 `src/lib/matchNewMatch.ts`를 연결해 자동 매칭에서 11번째 이후의 알림 대상도 정상 조회할 수 있게 하고, 같은 상세에서 다른 알림을 열면 새 대상에 맞게 표시·스크롤 상태를 갱신한다. 일반 목록의 개수 제한과 개인 제외는 유지한다. 새 대상 및 기존 링크의 회귀를 검증한다.
- `MatchListPanel.tsx`에서 매칭 카드의 기존 삭제용 `×`를 `매칭에서 제외` 버튼으로 교체한다. 버튼을 누르거나 카드를 좌우로 스와이프하면 같은 제외 확인을 연다. 제스처만으로 즉시 제외하지 않는다. `SwipeRevealRow.tsx`에 양방향 액션 문구를 지정할 수 있도록 확장하고, 기존 일반 고객·매물 목록의 스와이프 동작과 세로 스크롤은 유지한다.
- 제외 확인 모달의 제목은 `이 매칭을 제외할까요?`로 한다. 고객 상세에서는 `제외하면 금액을 바꿔 다시 조회해도 이 매물은 표시되지 않습니다.`를 보여준다. 매물 상세에서는 같은 문구에 `이 고객`을 사용한다. `매칭에서 제외`를 누를 때만 적용하고 `취소` 또는 모달 닫기는 기존 목록을 유지한다.
- 확인한 제외는 `userUiPrefs.ts`의 같은 계정 설정에 고객·매물 쌍으로 저장한다. 해당 쌍은 양쪽 상세의 신규·기존·금액 조정 목록에서 제외한다. 기본 금액 초기화나 재조회 후에도 제외를 유지한다. 다른 고객·매물과의 매칭, 상대 계정의 목록, 원본 등록 건은 보존한다. 제외 직후 `실행 취소`로 되돌릴 수 있게 한다.

## ④ 변경 금지 및 작업 범위

- 매칭 목록은 처음 조회할 때와 이미 열린 상태에서 모두 현재 매물 상태를 반영해야 한다. 등록자가 매칭 공개를 철회하거나 계약완료 처리하면 상대의 기본·금액 조정 매칭 목록에서 해당 카드를 제거한다. 삭제 및 광고 종료도 동일한 제외 조건으로 적용한다. 금액 필터보다 공개·활성 상태를 먼저 판정한다.
- 매칭 공개 철회는 일반 팀 공유 옵션과 구별한다. 현재 매칭 API는 `workspace_shared = false`인 팀원 항목도 조회하므로 이 값만으로 공개 철회를 판정하지 않는다. 기존 공유 설정 계획의 협업 공개 상태가 구현되면 이를 서버에서 확인한다. 광고 종료 상태의 저장 기준은 별도 확정이 필요하다. 등록자 본인의 장부는 기존 상태 표시 정책을 따른다.
- 상태 변경을 기존 동기화 경로에서 감지한 뒤 매칭 풀 캐시를 무효화하고 열린 상세의 결과를 재조회한다. 상대에게 비공개 원본을 전달해서 갱신하지 않는다. 오래된 응답이 이미 제거된 카드를 되살리지 않도록 한다. 이 변경에 필요한 현재 호출부는 `src/hooks/useMatchPool.ts`, `src/lib/storage.ts`, `src/app/api/match-pool/route.ts`, `src/lib/serverWorkspaceEntities.ts`다.
- 이미 발송한 알림과 발송 기록은 유지한다. `MatchListPanel.tsx`에서 갱신 전에 남은 카드를 누르면 현재 접근 및 활성 상태를 확인한다. 더 이상 조회할 수 없는 매물이면 카드를 제거하고 `이 매물은 더 이상 조회할 수 없습니다.`를 표시한다. 미리보기가 이미 열려 있으면 상태 갱신 시 닫는다. 알림 링크에 새로 넣는 대상 식별 정보는 `alertMessaging.ts`에서 구성하고 상세 화면은 현재 매칭 결과에서 대상을 확인한다. 이전에 발송된 `?scrollMatch=1` 링크는 특정 매물 ID가 없으므로 현재 목록을 표시하고, 목록이 비었을 때 조회 불가 안내를 표시할 수 있다. 일시적인 조회 오류와 접근 철회를 구별한다.
- 필수 조건이 미입력일 때 푸시를 보류할지와 광고 종료 상태를 어떤 이벤트로 기록할지는 별도 확정 사항으로 남긴다.
- 개인이 제외한 쌍의 새 푸시를 억제할지는 별도로 확정한다. 현재 개인 제외는 목록과 알림 진입 시 카드 노출에 적용하며, 자동 푸시 후보 선정에는 적용하지 않는다.

- 수동 조정값은 개인 조회 설정에만 저장한다. 고객·매물 등록 조건과 상대 화면, 푸시 판정 및 일정의 매칭 매물 선택에는 영향을 주지 않는다.
- `applyMatchPoolRedaction`, 팀 공유·워크스페이스 권한, 사이트내공유 게이트, `.env*`, 기존 마이그레이션을 변경하지 않는다. 업장 간 풀 개방은 별도 작업이다.
- 구현 전에 `AGENTS.md`가 지정한 `node_modules/next/dist/docs/`의 관련 App Router 가이드를 확인한다.

## ⑤ 완료 후 테스트

- `src/lib/matchAmountFilter.test.ts`에서 단일 경계, 양쪽 경계, 정확한 경계값, 0과 공란, 잘못된 입력, 월세 두 금액 조건, 매물 금액 직접 비교, 고객 희망 범위 교차, 큰 금액 차이 확인 조건을 검증한다.
- `npm run test:unit`, `npm run lint`, `npm run build`를 실행한다.
- 모바일 폭에서 고객·매물 상세 각각 결과가 있는 경우와 0건인 경우를 확인한다. 공통 제목 오른쪽 버튼, 두 목록 동시 갱신, 월세의 네 입력란, `이 범위로 다시 찾기` 아래의 `닫기`, 상단 닫기 아이콘 미노출, 닫기 시 미적용을 확인한다. 저장 뒤 새로고침·재로그인·상세 재진입에서 적용 범위를 복원하고, 초기화 뒤에는 기본 결과를 복원하는지 확인한다.
- 저장 조건에서 기존 매칭과 신규 매칭을 함께 확인한다. 나중에 들어온 항목만 상단 그룹에 한 번 표시되고, 미리보기를 열면 일반 결과로 이동하는지 확인한다. 새로고침이나 같은 응답 재수신으로 신규 표시가 중복되지 않는지 확인한다.
- 매칭 카드의 버튼과 좌·우 스와이프가 같은 제외 확인을 여는지 확인한다. 확인을 닫으면 카드가 유지되고, 제외 후에는 재조회·새로고침·기본 금액 초기화에도 해당 쌍이 빠져 있는지 확인한다. 실행 취소, 세로 스크롤과 카드 열기, 원본 장부와 다른 쌍의 보존을 검증한다.
- 제외 확인 모달에서 두 상세의 대상별 안내가 올바르게 표시되고 `취소` 후에도 카드가 보이는지 확인한다.
- 두 계정으로 상대 매물이 이미 표시된 상태에서 등록자가 매칭 공개를 철회하거나 계약완료 처리한다. 상대가 상세를 열린 채로 두어도 카드가 사라지고, `금액 조정` 재조회와 페이지 재진입 후에도 같은 매물이 나타나지 않는지 확인한다.
- 매칭 링크 대상이 내려간 경우 이미 발송된 알림은 유지되고, 사용자가 탭하면 안내가 표시되는지 확인한다. 기존 `?scrollMatch=1` 링크의 목록 이동도 검증한다.
- 희망 3,000만 원의 보증금은 2,000만~4,000만 원, 희망 1억 원은 8,000만~1억 2,000만 원, 희망 월세 50만 원은 40만~70만 원으로 조회되는지 확인한다. 월세는 두 금액 중 하나라도 범위를 벗어나면 제외한다. 희망가 1억이면 1억 500만 원이 9천만 원보다 먼저 나오고, 적합도가 같은 건은 최초 등록일 최신순인지 검증한다.
- 모달 첫 열기와 초기화에서 실제 자동 범위가 채워지는지 확인한다. 희망가 1억에서 최대 1억 3천만 원을 입력하면 확인 문구가 표시되고, 확인 후 수동 결과만 바뀌며 푸시가 발송되지 않는지 검증한다.

---

# 기존 계획 — 고객·매물 공유 설정 통합

## ① 작업 개요

고객·매물 신규 등록을 현재 입력 순서의 단계형 화면으로 바꾸고, 전체 확인과 검증을 거쳐 한 모달에서 공유 범위를 정해 저장한다.
두 리스트는 공유 상태를 관리하고, 팀만 공유중인 같은 호실은 묶어 조회한다. 외부 협업 매칭은 행정동과 공개 조건만 제공하며 등록 업체에 전화·채팅으로 문의할 수 있게 한다.

## ② 수정·생성할 정확한 파일 경로 목록

| 구분 | 경로 |
| --- | --- |
| 신규 | `supabase/migrations/028_network_shared.sql` |
| 수정 | `src/lib/types.ts` |
| 수정 | `src/lib/storage.ts` |
| 신규 | `src/lib/networkShare.ts` |
| 신규 | `src/lib/networkShare.test.ts` |
| 신규 | `src/components/NetworkShareConfirmModal.tsx` |
| 수정 | `src/components/CustomerForm.tsx` |
| 수정 | `src/components/CustomerFormFields.tsx` |
| 신규 | `src/components/RegistrationStepper.tsx` |
| 수정 | `src/components/IntakeTalkModal.tsx` |
| 수정 | `src/hooks/useIntakeApply.tsx` |
| 수정 | `src/app/customers/new/page.tsx` |
| 수정 | `src/app/properties/new/page.tsx` |
| 수정 | `src/components/PropertyEditor.tsx` |
| 신규 | `src/components/TeamPropertyGroupCard.tsx` |
| 수정 | `src/lib/propertyRoomNo.ts` |
| 수정 | `src/lib/propertyRoomNo.test.ts` |
| 수정 | `src/lib/duplicateEntity.ts` |
| 신규 | `src/lib/duplicateEntity.test.ts` |
| 수정 | `src/app/customers/page.tsx` |
| 수정 | `src/app/properties/page.tsx` |
| 수정 | `src/components/ListScrollShareTarget.tsx` |
| 수정 | `src/components/SwipeRevealRow.tsx` |
| 수정 | `src/app/customers/[id]/page.tsx` |
| 수정 | `src/app/properties/[id]/page.tsx` |
| 신규 — 외부 협업 | `supabase/migrations/030_network_property_inquiries.sql` |
| 신규 — 외부 협업 | `src/lib/publicNetworkMatch.ts` |
| 신규 — 외부 협업 | `src/lib/publicNetworkMatch.test.ts` |
| 신규 — 외부 협업 | `src/app/api/network-matches/route.ts` |
| 신규 — 외부 협업 | `src/app/api/property-inquiries/route.ts` |
| 신규 — 외부 협업 | `src/app/api/property-inquiries/[threadId]/messages/route.ts` |
| 신규 — 외부 협업 | `src/app/chat/page.tsx` |
| 신규 — 외부 협업 | `src/app/chat/[threadId]/page.tsx` |
| 수정 — 외부 협업 | `src/components/BottomTabBar.tsx` |

## ③ 파일별 구체적 변경 로직

### `supabase/migrations/028_network_shared.sql`

- `public.customers`와 `public.listed_properties`에 각각 `network_shared boolean NOT NULL DEFAULT false`를 추가한다. 기존 팀 공유 값은 유지한다. 027의 등록 부동산 스냅샷과 기존 사이트 공유 필드는 백필에 사용하지 않는다.
- 두 테이블에 공용 UPDATE 트리거를 추가한다. `network_shared`가 실제로 변경될 때 일반 인증 사용자가 행 소유자(`OLD.user_id = auth.uid()`)인지 확인한다. 기존 013의 관리 역할 예외와 RLS 정책을 유지한다.
- 카드의 `모든 공유 끄기`를 위해 `SECURITY INVOKER` RPC를 추가한다. 허용 대상은 고객·매물 두 테이블로 제한하고 인증된 소유자의 미삭제 행을 `user_id`와 `id`로 특정한다. 한 UPDATE로 두 공유 컬럼을 false로 쓰고 `payload.workspaceShared`도 false로 갱신한다. 최신 DB의 JSONB에 해당 키만 병합해 다른 필드를 보존한다. 변경 행을 반환하고 호출 권한은 인증 사용자로 제한한다.
- 같은 028에 계약완료용 인증 소유자 RPC를 추가한다. 고객·매물의 미삭제 행을 복합 키로 특정하고, 한 UPDATE에서 `payload.contractCompleted: true`, 서버 시각의 `payload.contractCompletedAt`, 두 공유 컬럼 OFF와 `payload.workspaceShared: false`를 저장한다. 최신 JSONB에 해당 키만 병합한다. 이미 완료된 건을 재요청해도 최초 완료 시각을 덮어쓰지 않는다. DB에서 완료 상태의 두 공유 값 ON을 차단해 이전 화면이나 동시 요청으로 완료 건이 다시 공유되지 않게 한다.
- 028 적용 시 기존 미삭제 완료 건도 두 공유 값을 OFF로 정리한다. 기존 완료일이 없는 건은 현재 행의 `updated_at`을 정렬용 추정값으로 한 번 기록한다. 해당 값이 없는 경우 등록일을 사용한다. 추정값을 실제 계약완료일로 표시하지 않는다.
- 028을 앱보다 먼저 적용한다. 등록·리스트의 공유 상태 관리와 외부 열람·문의 구현을 순서대로 진행한다. 외부 기능은 아래 전용 조회·문의 경로를 사용한다.

### `src/lib/types.ts` · `src/lib/networkShare.ts` · `src/lib/networkShare.test.ts`

- `Customer`와 `ListedProperty extends Property`에 `networkShared?: boolean`을 추가한다. 일정에 포함되는 `Property`와 `Schedule`은 수정 범위에서 제외한다. 기존 객체와 캐시의 미정의 값은 OFF로 처리한다.
- `ListedProperty`에 신규 주소 입력을 식별할 선택형 구조 데이터를 추가한다. 동 구분은 단일 건물 또는 동 지정으로 저장하고, 동 식별자·지상/지하·호 식별자를 분리한다. 토지·건물 전체는 기존 주소 흐름을 사용한다. 기존 행에는 이 데이터를 백필하지 않는다. 신규 구조는 매물 JSONB payload에 저장하며 기존 `buildingName`과 `roomNo`는 카드·상세·공유 텍스트 호환을 위해 구조 데이터로부터 함께 갱신한다. 일정의 공용 `Property` 형태는 유지한다.
- 고객·매물에 서버가 기록하는 `contractCompletedAt?: string`을 추가한다. 완료 건은 공통 분류에서 항상 `private`에 배정한다. 비공유 탭의 완료 구역은 완료일 최신순으로 정렬하고, 동률일 때 등록일과 ID로 정렬을 고정한다.
- `networkShare.ts`에 두 등록 페이지와 두 리스트가 공통으로 사용하는 탭 분류 함수를 둔다. 네 가지 조합을 다음 우선순위로 각 항목당 한 탭에만 배정한다.

  | 협업업체 공유 | 팀 공유 | 탭 | URL |
  | --- | --- | --- | --- |
  | ON | ON | 협업 공유중 | `?shareTab=shared` |
  | ON | OFF | 협업 공유중 | `?shareTab=shared` |
  | OFF | ON | 팀만 공유중 | `?shareTab=team` |
  | OFF | OFF | 비공유 | `?shareTab=private` |

- 단위 테스트에서 네 가지 조합, 값 누락, 협업 공유만 해제한 뒤 팀만 공유중으로 이동하는 경우, 두 공유 해제 후 비공유로 이동하는 경우, 완료 건의 비공유 배정과 완료일 정렬을 검증한다.

### `src/lib/storage.ts`

- `RowMeta`, `findRow`, 고객·매물 목록 SELECT(본인 행과 팀 행), `enrichCustomer`, `enrichProperty`, `asRealtimeRow`에 매핑을 추가한다. 테이블별 SELECT를 구성해 일정 쿼리를 유지한다. DB 컬럼을 협업업체 공유의 원본으로 사용한다.
- `upsertCustomer`와 `upsertListedProperty` 등록 INSERT에서 모달의 두 값을 같은 행에 기록한다. 다른 신규 호출은 `network_shared`의 DB 기본값을 사용한다. `networkShared`는 JSONB payload에서 제외하고 일반 수정·복원·팀 공유 토글 UPDATE에는 해당 컬럼을 보내지 않는다. 쓰기 후 캐시에는 DB가 반환한 공유 상태를 반영한다. 기존 팀 공유 컬럼 폴백이 명시적인 공유 선택을 누락한 채 등록 성공을 반환하는 일이 없게 한다.
- 리스트와 상세의 협업 공유 토글은 인증된 소유자의 미삭제 행에서 `network_shared`만 갱신한다. `모든 공유 끄기`는 028의 RPC를 호출한다. 데모 항목과 비로그인 요청을 거부하고, 반환 행이 없으면 실패로 처리한다. 두 경로 모두 반환 행을 enrich한 뒤 기존 `upsertCustomerInCache` / `upsertPropertyInCache`로 반영한다. 기존 팀 공유 토글과 알림 흐름을 재사용하고 협업 공유 전환과 모든 공유 해제에 팀 공유 신규 알림을 보내지 않는다.

- 두 리스트의 계약완료 처리에서는 기존 객체 전체 `upsert` 대신 028의 계약완료 RPC를 호출한다. DB 성공 행만 기존 enrich 및 캐시 경로로 반영한다. 완료된 건의 일반 수정은 완료 상태와 완료일을 보존한다. `복구/수정` 저장은 완료 상태와 완료일을 해제하며 두 공유 값은 OFF로 유지한다. 오래된 저장 요청이 완료 상태를 덮어쓰지 않도록 완료 전환·복구를 명시적 저장 경로로 처리한다.

### `src/components/NetworkShareConfirmModal.tsx`

- 기존 `TeamShareConfirmModal.tsx`와 같은 `Modal`·`Button`을 사용한다. 제목은 `공유 범위 선택`으로 두고 `협업업체에 공유`, `팀에 공유` 스위치를 한 모달에 배치한다. 최초 기본값은 둘 다 OFF로 둔다. 팀 공유 자격은 기존 팀 노출 조건을 따르며, 팀 공유를 사용할 수 없는 경우 해당 스위치를 숨기고 false를 제출한다.
- 스위치를 조작하는 동안에는 선택 상태만 갱신한다. 모달의 최종 `등록하기`에서 두 boolean을 한 번에 전달한다. 닫기·취소는 저장 대기 스냅샷만 해제하고 초안을 보존한 채 전체 확인 화면으로 돌아간다. 저장 중에는 재제출과 모달 닫기를 막고, 실패하면 같은 입력과 선택으로 재시도할 수 있게 한다.

### `src/components/RegistrationStepper.tsx`

- `/customers/new`와 `/properties/new`에서만 쓰는 공통 단계 틀을 추가한다. 첫 화면 최상단에 독립 전폭 `직접 입력` 버튼을 두고 아래에 `메시지로 입력`, `대화로 입력`, `사진으로 입력`을 배치한다. `직접 입력`은 첫 입력 슬라이드를 연다. 메시지는 붙여넣기 창, 대화는 음성 입력 첫 슬라이드, 사진은 사진 선택·촬영을 먼저 연다. 버튼 선택만으로 등록 단계가 진행되지 않는다. 입력을 마치면 같은 초안에 채우고 `입력 내용 확인`으로 이동한다. 취소 시 기존 초안을 보존한다.
- 현재 단계의 입력 그룹 하나를 중앙 카드에 렌더링한다. 입력 단계 카드 우측 상단에 `1/10` 형태로 표시하고 분모는 현재 유형에서 실제로 거치는 입력 단계 수로 계산한다. 입력 방법과 전체 확인 화면은 번호에서 제외한다. 한 카드에 긴 입력이 필요한 경우 스크롤을 허용한다.
- `5-버튼 배치 개선`에서 신규 고객·매물의 `RegistrationStepper.tsx` 이동 버튼은 `StickyActionBar` 대신 현재 카드의 마지막 입력 바로 아래에 같은 너비의 일반 레이아웃으로 배치한다. `이전`·`다음`과 수정 중 `취소`·`수정 완료`를 가로 두 칸으로 두며, 순차 입력이나 오류 표시가 추가되면 버튼도 콘텐츠와 함께 아래로 이동한다. 전체 확인의 `등록하기`도 마지막 확인 행 아래에 전폭으로 배치한다. 입력 방법 선택 화면은 기존 네 버튼이 중앙 콘텐츠 순서대로 배치되는 흐름을 유지한다. 화면 하단 고정 버튼용 빈 여백을 제거하고, 앱 하단 탭 영역·키보드·safe-area에 가리지 않도록 필요한 여백과 세로 스크롤을 유지한다. 기존 한 화면 폼 및 다른 페이지의 `StickyActionBar`는 유지한다. 430px에서 짧은 슬라이드, 길게 펼쳐지는 거래·조건 슬라이드, 수정 화면, 전체 확인의 마지막 버튼 접근을 확인한다.
- 5-보완의 단계 생략은 고객·매물 유형을 한 규칙으로 묶지 않고 `src/lib/customerValidation.ts`와 `src/lib/propertyValidation.ts`의 기존 필수 조건 및 각 폼의 노출 조건을 따른다. 건물 매수 고객의 입주 희망일은 비입주 선택 전에는 필요하고, 건물 매물은 입주일을 생략하되 필수 대출·엘리베이터 입력 기회를 유지한다. 필수 항목이 숨겨져 등록을 막는 일이 없는지 검증한다.
- 5-입력 개선에서 `src/lib/customerValidation.ts`, `src/lib/registrationReview.ts`, `src/components/CustomerRegistrationFlow.tsx`, `src/components/CustomerFormFields.tsx`의 고객명 필수 표시·검증을 해제한다. 고객명과 전화번호를 `고객 연락처` 한 장에 함께 표시하고 전화번호의 기존 검증은 유지한다. 빈 고객명은 확인 화면에 선택 `미입력`으로 표시한다.
- `src/components/RegistrationStepper.tsx`, `src/components/IntakeSourceBar.tsx`, `src/hooks/useIntakeApply.tsx`에서 단계형 등록 첫 화면의 `직접 입력`, `메시지로 입력`, `대화로 입력`, `사진으로 입력`을 위에서 아래로 배치하고 같은 너비·높이·버튼 스타일을 사용한다. 단계형 등록에 옵션을 전달해 해당 화면에 적용하고, 세 자동 입력 버튼은 각자 기존 기능을 연다. 고객·매물 플로우의 초안 초기화 경로를 연결해 첫 슬라이드에서 `이전`으로 입력 방법 화면에 돌아갈 때만 초안·검증·재선택 상태를 초기화한다. 슬라이드 사이 이동과 확인 화면에서의 수정은 값을 보존한다.
- `src/components/CustomerFormFields.tsx`와 `src/components/PropertyEditor.tsx`에서 단계형 유형 화면은 매물 유형 선택지를 처음부터 카드 안에 표시한다. 해당 유형을 선택한 뒤 방 수·화장실 수·평형 등 해당하는 입력을 같은 카드 아래에 순서대로 보여준다. 화장실 수는 새 입력에서 기본 선택을 표시하지 않고, 사용자가 선택하면 평형을 표시한다. 상가·사무실은 방·화장실 질문을 거치지 않고 평형을 보여주며, 평형을 볼 기회 없이 자동 진행하지 않는다. 선택지가 많은 지목·용도지역의 기존 선택창은 유지한다.
- `5-조건 입력 보완`은 `src/lib/registrationReview.ts`, `src/components/CustomerRegistrationFlow.tsx`, `src/components/PropertyRegistrationFlow.tsx`, `src/components/CustomerFormFields.tsx`, `src/components/PropertyEditor.tsx`에서 고객·매물의 조건 입력을 각각 한 슬라이드로 구성한다. 적용되는 항목만 `대출 → 전세보증보험 → 주차 → 엘리베이터 → 매물 옵션` 순서로 사용한다. 처음에는 첫 질문을 보여주고, 선택·필수 세부 입력을 완료할 때마다 같은 카드 아래에 다음 질문을 표시한다. 고객에게 매물 옵션은 표시하지 않는다. 기존 주차 세부 항목과 옵션 복수 선택은 유지하고, 선택값을 자동으로 채우거나 각 선택으로 장을 넘기지 않는다. 적용되는 조건이 없으면 장을 생략한다. 모든 적용 필수값 입력 뒤 `다음`으로 이동하고, 옵션은 선택 입력으로 둔다. 전체 확인의 조건 행은 같은 장에서 해당 항목을 수정하도록 연결한다. `src/lib/registrationFlow.test.ts`에서 빈 상태의 첫 질문, 선택 후 아래 질문 표시, 유형별 생략, 데이터 보존, 필수 대기와 다음 장 이동을 검증한다. 기존 한 화면 폼의 복구 경로와 저장 규칙을 유지한다.
- 조건 슬라이드에는 제목 하나와 `대출`, `보증보험`, `주차`, `엘리베이터`처럼 짧은 선택 항목명만 표시한다. `주차가 필요한가요?`처럼 항목명과 선택 버튼만으로 의미를 알 수 있는 문장형 질문과 중복 설명은 생략한다. 고객과 매물의 의미가 다른 경우 선택 버튼 문구로 구분한다.
- 신규 매물의 옵션은 바로 나열하지 않고 `옵션`의 있음·없음 선택을 먼저 표시한다. 처음에는 선택되지 않은 상태이며, 있음(유)을 선택하면 같은 장 아래에 기존 옵션 목록을 복수 선택할 수 있게 펼친다. 없음(무)을 선택하면 목록을 숨기고 선택된 옵션을 해제한다. 기존 옵션이 입력되어 있으면 있음과 선택 내역을 복원한다. 옵션 자체는 선택 입력이라는 기존 결정과 기존 한 화면 폼의 동작을 유지한다.
- 매물 옵션은 주거용 매물의 매매·전세·월세 모두에 적용한다. 보험 적용 여부나 보증금 유무에 따라 옵션까지 숨기지 않는다. 상가·사무실·건물·토지는 기존대로 생략하고, 전체 확인 화면에서도 동일한 적용 조건을 사용한다. `5-보증보험 범위 개선` 검증에서 보험 적용 기준 변경으로 주거 매매·전세·월세 옵션의 기존 표시가 바뀌지 않는지 확인한다.
- `5-조건 입력 보완`에서 거래 입력에도 같은 장 안의 순차 표시를 적용한다. 신규 고객·매물의 거래 종류 선택지를 먼저 보여주고, 선택 직후 새 장으로 넘기지 않고 바로 아래에 해당 희망 금액 또는 매물 금액을 표시한다. 이미 같은 장인 매물 동작은 유지하고, 고객의 분리된 거래·금액 단계를 하나로 합친다. 매물 관리비가 적용되면 같은 장 아래에 표시한다. 거래 종류가 고정된 유형은 금액부터 표시한다. 거래·금액 관련 확인 행은 이 장으로 돌아오고, 필수 금액이 충족된 뒤에만 `다음`을 허용한다. 거래·금액 장과 대출·주차·엘리베이터 등 조건 장은 각각의 장으로 둔다.
- 고객·매물의 신규 슬라이드에서 평형 입력이 적용되는 유형은 평형을 필수로 표시하고, 양수인 유효한 면적이 들어올 때까지 진행과 등록을 막는다. 기존 면적 단위 입력을 재사용하며, 평형 입력이 적용되지 않는 유형에는 이 검증을 요구하지 않는다. `src/lib/customerValidation.ts`와 `src/lib/propertyValidation.ts`에서 단계형 신규 등록에 해당 조건을 적용하고, `src/lib/registrationReview.ts`에서 평형을 현재 단계의 검증 키와 전체 확인의 수정 행에 연결한다. 기존 한 화면 폼의 복구 경로와 기존 기록 편집에는 신규 슬라이드 전용 평형 조건을 강제하지 않는다.
- `src/components/RegistrationStepper.tsx`에서 `다음`, 선택 후 자동 진행, 확인 화면에서의 `수정 완료`는 모두 현재 슬라이드의 적용 가능한 필수값이 유효할 때만 이동한다. 화장실 등을 골라 뒤의 필수 평형 칸이 열리면 그 화면에서 기다린다. 현재 단계의 필수값이 비어 있으면 해당 입력에 `입력 필요`를 표시하고, 적용되지 않는 값이나 선택값은 이동을 막지 않는다. 최종 등록에서도 누락을 재검증해 자동 입력·전체 확인을 통해 필수 항목을 우회하지 않도록 한다. `src/lib/registrationFlow.test.ts`에서 주거·상가·사무실의 평형 미입력·유효값, 평형 비대상 유형, 자동 진행 차단과 필수 전화번호 검증을 확인한다.
- 매물 신규 등록은 `거래 종류 → 금액 → 관리비`를 한 슬라이드에 둔다. `src/lib/registrationReview.ts`와 `src/components/PropertyEditor.tsx`에서 거래 종류를 고르면 아래에 매매가, 전세 보증금 또는 월세 보증금·월세를 표시한다. 관리비가 적용되면 금액 아래에 관리비를 표시한다. 건물·토지는 매매가부터 표시한다. 필수 거래 금액을 검증한 뒤 `다음`은 주소로 이동한다. 거래 종류·금액·관리비의 전체 확인 행은 같은 슬라이드에 연결한다.
- 관리비는 `src/lib/constants.ts`의 `needsMaintenanceFee`와 `MAINTENANCE_OPTIONS` 및 기존 로직을 재사용한다. 매매·토지·건물의 관리비는 숨기고, 상가·사무실은 적용되는 관리비 금액만 표시한다. 양수 관리비를 입력한 포함 항목 대상 매물에는 인터넷·TV·수도·가스·전기·청소·주차를 복수 선택할 수 있게 한다. 관리비 공란과 0은 기존 의미를 유지한다. 거래 종류를 바꿔 월세나 관리비가 적용되지 않게 되면 기존 변경 규칙으로 해당 금액과 포함 항목을 정리하고 확인 화면에도 남지 않게 한다. 전세·월세에서 `주차·엘리베이터·옵션`의 옵션이 적용되는 유형은 동일하게 옵션 선택을 제공한다. 430px에서 월세 금액 및 포함 항목이 길어져도 스크롤로 접근하고 하단 `다음`을 조작할 수 있는지 확인한다.
- 모바일 설문처럼 한 슬라이드에는 짧은 질문 하나와 그 질문을 완료하는 데 필요한 입력칸 또는 선택지만 둔다. 설명은 입력 형식이나 판단에 꼭 필요한 경우 한 줄로 표시한다. 여백, 읽기 쉬운 큰 질문, 충분한 터치 영역을 사용하고 `다음` 위치는 일정하게 유지한다. 단일 선택만으로 완료되는 직접 입력 단계는 선택 후 진행할 수 있게 하고, 금액·주소처럼 입력을 마쳐야 하는 단계는 `다음`에서 검증한다. 음성 슬라이드는 인식 결과를 확인한 뒤 사용자가 `다음`을 누르는 흐름을 유지한다.
- 고객·매물 신규 등록 슬라이드에서 기존 한 화면 폼의 첫 입력 그룹 위에 쓰던 구분선을 숨긴다. 질문 제목과 첫 입력 사이에는 여백을 쓰고, 입력 컨트롤의 테두리와 기존 한 화면 폼의 구분선은 유지한다. `src/components/RegistrationStepper.tsx`, `src/components/CustomerFormFields.tsx`, `src/components/PropertyEditor.tsx`의 단계형 렌더링을 확인한다.
- 단계 이동은 폼 값을 하나의 초안에 보존한다. 폼의 기존 변경 핸들러를 재사용한다. `다음`은 현재 표시된 단계의 필수값과 오류를 검사한다. 유형 또는 거래 종류만 있는 독립 단계는 선택값 적용 후 유효하면 자동으로 다음 단계로 넘어갈 수 있다. 같은 단계에 필수 입력이 더 있으면 `다음`에서 진행한다. 숨은 항목 또는 뒤 단계 미입력으로 현재 단계의 진행을 차단하지 않는다.
- `입력 내용 확인`은 항목명과 값을 간단한 행으로 보여준다. 입력된 값은 기본 글자색, 필수 미입력은 붉은색 `입력 필요`, 선택 미입력은 기본 강조 없이 `미입력`으로 표시한다. 입력 여부와 관계없이 편집 가능한 행 전체를 누르면 해당 직접 입력 슬라이드로 이동한다. 별도 행별 수정 버튼은 두지 않는다. `수정 완료`로 확인 화면의 해당 항목 위치에 돌아간다.
- `5-확인 화면 개선`에서 `RegistrationStepper.tsx`의 전체 확인은 기존 행 최소 높이 52px, 세로 패딩 12px보다 여백을 줄여 44px 전후의 터치 영역과 8px 전후의 세로 패딩으로 간결하게 구성한다. 여러 줄 값은 자연스럽게 늘어나고 항목명·값·필수 누락 표시는 명확하게 구분한다. 행 이동과 `수정 완료` 복귀는 유지한다. 고객 전세보증보험은 `src/lib/format.ts`의 `needsJeonseInsurance`, `src/lib/registrationReview.ts`의 `customerConditions`, `src/components/CustomerFormFields.tsx`의 `showInsurance`와 `CUSTOMER_NEED_TOGGLE`, `src/lib/customerValidation.ts`의 기존 필수 판정을 연결해 확인한다. 전세 주거 고객의 대출 선택 후 보험 `필요`·`불필요`가 표시되고 미선택이면 다음 진행이 막히는지 테스트한다.
- 현재 `rowsForSteps`는 슬라이드 ID만 비교하므로 통합된 `conditions` 장의 세부 항목이 적용되지 않아도 확인 화면에 남는다. `src/lib/registrationReview.ts`에서 `customerConditions`·`propertyConditions`의 실제 적용 항목과 확인 행을 연결해 매매·무보증 월세 등 보험 비대상과 유형에 맞지 않는 대출·주차·엘리베이터·옵션 행을 숨긴다. 보증금 있는 주거 월세는 보험 행을 표시한다. 적용되는 선택 미입력 항목은 계속 `미입력`으로 표시한다. `src/components/CustomerRegistrationFlow.tsx`, `src/components/PropertyRegistrationFlow.tsx`의 확인 행 호출과 `src/lib/registrationFlow.test.ts`에서 전세·매매·월세, 상가·건물·토지 및 거래 유형 변경 후 확인 행을 검증한다.
- `5-보증보험 범위 개선`은 `src/lib/format.ts`의 `needsJeonseInsurance`를 공통 기준으로 확장한다. 기존 주거 전세와 보증금이 양수인 주거 월세에 해당하며, 고객 희망 금액 범위는 양수 보증금 희망값이 있는 경우 포함한다. 매매·무보증 월세·상가·사무실·토지·건물은 생략한다. 금액 미입력 상태는 보험 불가로 단정하지 않으며 금액이 확정된 이후 적용 여부를 다시 판단한다. 고객은 `보증보험`의 필요·불필요, 매물은 가능·불가를 직접 입력한다. 입력 대상에서는 기존 필수 선택과 순차 표시를 적용한다. 실제 상품 가입 자격이나 가입 완료를 자동 판단하지 않는다. 기존 주거 월세 기록에 보험값이 없으면 미확인으로 유지하고 저장값 없이 가능·불가를 자동 확정하지 않는다.
- 위 공통 판정의 기존 호출부인 `src/lib/customerFormDraft.ts`, `src/lib/customerFromDraft.ts`, `src/lib/customerValidation.ts`, `src/lib/propertyValidation.ts`, `src/components/CustomerFormFields.tsx`, `src/components/PropertyEditor.tsx`, `src/lib/registrationReview.ts`, `src/lib/intakeParse.ts`, `src/lib/intakeSteps.ts`, `src/lib/matchCustomerProperty.ts`, `src/components/CustomerBrief.tsx`, `src/components/PropertyBrief.tsx`, `src/lib/shareProperty.ts`, `src/lib/adminEntityDetail.ts`, `src/app/schedules/[id]/page.tsx`에서 거래 종류와 보증금 흐름을 확인해 일관되게 반영한다. 전세에서 보증금 있는 월세로 바꿀 때 기존 보험값을 무조건 지우지 않고 변경에 맞게 재확인하며, 매매·비대상으로 전환하면 부적용 값을 제거한다. 보험 필요 고객과 불가 매물은 양방향 자동 매칭·알림에서 제외하고, 기존 미확인 항목 정책을 유지한다. 관련 검증·인테이크·매칭 단위 테스트에 전세·월세·반전세·무보증 월세·매매 및 기존 데이터 회귀를 추가한다.
- 같은 유형 변경 경로에서 신규 슬라이드의 조건 재선택도 확인한다. 예를 들어 주거 고객을 상가로 바꾸면 내부 기본값으로 들어가는 대출 `무`가 다시 주거 유형으로 바꿨을 때 사용자의 답으로 표시되면 안 된다. `customerFormDraft.ts`와 `CustomerRegistrationFlow.tsx`의 신규 슬라이드 경로 및 `PropertyEditor.tsx`에서 비대상 상태의 내부 기본값을 다시 적용되는 조건의 미선택 또는 재선택으로 처리한다. 기존 한 화면 폼의 규칙과 무관한 입력값은 유지한다. `registrationFlow.test.ts`에서 주거→상가→주거, 토지→주거의 조건 재선택을 확인한다.
- 앞 항목의 값이 실제로 바뀌면 기존 변경 핸들러와 유형별 입력 규칙을 기준으로 의존 항목을 다시 계산한다. 연관된 뒤 항목은 이미 값이 채워져 있어도 자동 확정하지 않는다. 의미가 바뀐 값은 초기화하고, 계속 참고할 수 있는 값은 `다시 선택 필요`로 표시한 채 사용자가 확인하거나 다시 선택할 때까지 등록을 보류한다. 새 유형에서 더 이상 적용되지 않는 항목은 화면·등록값에서 제외하고, 관련 없는 값은 보존한다. 예를 들어 `매매 → 월세` 변경 시 보증금·월세를 다시 입력하되 주소·메모는 유지한다.
- 상단에 `등록 취소`를 두고 페이지 헤더의 등록 화면 이탈 동작도 같은 종료 처리로 연결한다. `이전`은 초안을 유지하며 한 단계만 돌아간다. 입력 또는 인테이크로 채운 데이터가 있으면 `입력한 내용이 저장되지 않습니다. 등록을 취소할까요?`라고 확인한다. 취소 확정 시 DB에 쓰지 않고 고객 또는 매물 리스트로 이동한다. 확인을 닫으면 현재 단계와 초안을 유지한다. 저장 진행 중에는 중복 제출과 등록 이탈을 막는다.
- `등록하기`는 전체 확인에만 노출한다. 전체 유효성 검사에서 누락된 항목이 있으면 해당 단계로 돌아가 포커스하고, 검증과 유형별 중복 절차를 통과한 뒤에만 공유 모달을 연다. 단계 이동·리뷰 진입으로 저장을 시작하지 않는다.

### `src/components/IntakeTalkModal.tsx` · `src/hooks/useIntakeApply.tsx`

- 신규 등록에서 `대화로 입력`을 선택하면 거래 종류, 금액, 위치처럼 현재 음성 입력 항목 하나만 카드로 표시한다. 상단에 `현재/전체` 진행 상태, 본문에 짧은 질문과 예시 하나, 마이크 버튼과 인식된 값을 둔다. 기존 전체 가이드 행 목록 대신 현재 항목의 입력 상태에 집중한다.
- 음성 인식이 끝나면 인식된 값을 현재 카드에 표시한 채 기다린다. 사용자는 `다시 말하기`로 현재 값만 수정하거나 `다음`을 눌러 다음 항목으로 이동한다. `이전`은 입력을 보존하며, 선택 항목은 `건너뛰기`를 제공한다. 마지막은 `입력 내용 확인`으로 공통 확인 화면에 들어간다. 마이크 권한 거부나 미지원 시 직접 입력으로 이어갈 수 있게 한다.
- `6-음성 카드 보완`에 포함: 신규 대화 입력에서 사용자가 마이크 권한을 허용한 뒤 미입력 카드에 진입하면 자동으로 해당 카드의 음성 인식을 시작한다(브라우저가 허용하는 경우, 불가하면 말하기 버튼 제공). 해당 카드의 필요한 값이 모두 인식·확정되면 인식을 정지하고 값을 보여주며 `다음`을 기다린다. 일부 값만 들어온 금액·방/화장실·조건 등은 완료로 처리하지 않는다. 메모 같은 자유 응답은 정지 또는 발화 종료로 확정한다. 이미 완료한 카드로 이전 이동할 때는 값을 보존하며 자동 재녹음하지 않고 `다시 말하기`로 수정한다. 카드 이동·닫기 시 이전 인식을 종료하고, 권한 오류 시 자동 반복하지 않는다. 고객·매물 신규 등록 모두 적용하며 기존 수정 화면은 유지한다.
- `useIntakeApply`에서 신규 등록에만 성공 시 공통 확인으로 이동하는 연결을 추가한다. 기존 음성 인식·규칙 기반 파싱과 `onApply` 결과 구조를 재사용하고, 일반 수정 화면의 기존 동작과 DeepSeek 미연결 원칙을 유지한다.

### `src/components/CustomerForm.tsx` · `src/components/CustomerFormFields.tsx` · `src/app/customers/new/page.tsx`

- 구현 전 기존 고객·매물 신규 등록 화면과 폼의 기준 Git 리비전을 확인해 인수인계에 기록한다. `CustomerForm`과 `PropertyEditor`의 기존 한 화면 폼 레이아웃을 코드 내 별도 경로로 보존한다. 새 단계형 화면은 두 신규 등록 페이지에서 명시적으로 선택하며, 추후 그 선택만 전환해 기존 폼을 다시 사용할 수 있게 한다. 필드, 검증, 저장 로직은 두 레이아웃에서 공유한다. 사용자 화면에는 기존 폼으로 바꾸는 별도 버튼이나 경로를 노출하지 않는다.

- 신규 등록 전용 단계 옵션을 사용한다. 기존 `CustomerFormIdentityFields` → `CustomerFormTypeMoneyFields` → `CustomerFormLocationMoveInFields` → `CustomerFormExtraFields` 순서와 하위 필드의 화면 순서를 유지한다. 필요하면 유형·거래·예산을 연속된 화면으로만 분리한다. `applyCustomerRoomType`·`applyCustomerDealType`에 연결된 기존 변경 경로와 한 고객 초안을 재사용한다.
- `CustomerForm.handleSubmit`의 필수값 검사와 포커스 안내를 유지한다. 기존 `findCustomerBySamePhone`은 연락처 힌트에 사용된다. 신규 등록에서는 제출 시 같은 검사를 적용해 중복이면 안내하고 `onSubmit` 호출 전에 중단한다. 고객 수정 방식은 유지한다.
- 신규 페이지에서만 폼의 팀 공유 필드를 숨길 수 있는 옵션을 추가한다. `CustomerFormExtraFields`의 기존 팀 공유 노출 조건을 재사용하고 수정 화면과 인테이크 처리는 유지한다. 저장 시 모달 선택값으로 폼 객체의 공유 값을 확정한다.
- `handleSubmit`은 검증을 마친 고객 스냅샷을 보관하고 모달을 연다. 모달의 `등록하기`에서만 두 공유 값을 포함해 `upsertCustomer`를 한 번 호출한다. 공유 모달 취소 시 초안을 보존해 전체 확인으로 돌아간다. DB 성공 후 `touchRecentCustomer` 실패가 등록 실패로 이어지지 않게 한다.
- `SaveCompleteModal`에서 `등록이 완료되었습니다`를 표시하고, 자동 종료 또는 닫기 시 공통 분류 결과에 따라 `/customers?shareTab=shared|team|private` 중 하나로 `router.replace`한다.

### `src/components/PropertyEditor.tsx` · `src/lib/propertyRoomNo.ts` · `src/lib/propertyRoomNo.test.ts`

- 신규 매물 모드에서는 현재 편집기의 위→아래 입력 그룹을 단계 화면으로 나눈다. 협력부동산 여부와 해당 연락처 → 매물 유형과 그에 딸린 유형별 필드 → 거래 종류 → 금액·관리비 → 위치·현장과 주소 세부 → 나머지 조건 순서를 유지한다. 협력부동산 선택에 따른 연락처 가지치기, 건물·토지의 매매 고정, 거래 종류 변경 시 금액 전환을 기존 `update`와 `handleRoomTypeChange`로 처리한다. 건물·토지의 거래 종류 선택은 건너뛰고 현재 확정 값은 전체 확인에서 보여준다. 협력부동산이 아닌 경우 임차인·임대인 두 번호를 모두 요구하지 않고 기존 연락처 검증을 유지한다.
- 현재 `PropertyEditor`의 `나머지 주소`는 `composeRestAddress`로 표시하고 `onBlur`에서 `splitRestAddress`로 나눈다. 신규 매물 페이지에서 명시적으로 활성화하는 구조화 입력을 추가한다. 저장된 구조 데이터가 있는 신규 매물의 상세 수정에서도 같은 입력을 사용해 표시용 주소와 비교 키를 함께 갱신한다. 등록 시점부터 기존 형식인 매물과 방문 일정은 현재 자유 입력을 유지한다.
- 입력 순서는 기본 주소 → 건물명 → 동 → 지상/지하 → 호로 둔다. 건물명은 `건물명 없음`, 동은 `단일 건물 (동 없음)`을 기본으로 표시하고, 각각 선택하면 입력란을 연다. 선택을 되돌릴 수 있게 하고, 동 입력을 연 채 값이 비어 있으면 단일 건물로 저장하지 않는다. 안내 문구는 주소에 붙이지 않는다.
- 기존 선택 입력과 같은 스타일로 구성한다. `건물명 없음`, `단일 건물 (동 없음)` 및 실제 긴 건물명 모두 전체 너비 또는 줄바꿈으로 표시한다. 430px 이하에서 말줄임과 가로 넘침 없이 읽을 수 있게 한다. 긴 건물명은 입력 중에도 줄바꿈 가능한 컨트롤이나 전체 내용을 보여주는 미리보기를 사용한다.
- 호 입력 바로 위에 `지상` / `지하` 선택을 두고 기본값을 `지상`으로 설정한다. 숫자와 영문 식별자를 허용해 `A동` 같은 값을 저장할 수 있게 한다. `101`과 `101동` 또는 `101호`에서 해당 필드의 접미사를 정규화한다. `B101호`처럼 지하 표기가 명확한 입력은 `지하 101호`로 정규화하고 지하 표기를 중복 부착하지 않는다. 명시적 선택과 입력의 지하 표기가 충돌하면 사용자에게 정리할 수 있게 안내한다. 호가 없는 매물은 공란을 허용한다.
- 기존 주소 붙여넣기와 인테이크가 채운 건물명·동·호는 가능한 경우 선택 값에 반영한다. 가져온 주소에서 동이 추출되지 않으면 사용자가 단일 건물을 확인하거나 동을 입력하게 한다. 기존 `composeRestAddress` 및 `splitRestAddress` 호출자의 동작을 유지한다. `propertyRoomNo.test.ts`에서 숫자·영문, 접미사, 지하 붙여넣기, 공란 및 주소 문자열 호환을 확인한다.

### `src/lib/duplicateEntity.ts` · `src/lib/duplicateEntity.test.ts`

- 현재 `findPropertyBySameAddressRoom`은 주소와 건물명·동호를 합친 문자열을 비교한다. 기존 호출의 호환성을 유지하고, 구조 데이터를 가진 신규 매물끼리 비교하는 별도 키를 추가한다. 키는 정규화한 기본 주소, 동 구분과 동 식별자, 지상/지하, 호 식별자로 구성한다. 건물명은 주소 표시와 검색에 사용한다. 거래 종류, 매매가·보증금·월세, 관리비, 입주일, 등록 계정 등 거래 조건과 등록 정보가 달라도 동일 호실 키는 유지한다. 키가 같은 기록은 등록 시 중복 후보로 보고, 팀만 공유중 탭에서는 같은 호실의 등록 건으로 묶는다.
- 두 단일 건물은 기본 주소·지상/지하·호가 같을 때, 동이 있는 두 매물은 이 값들과 동도 같을 때 후보로 본다. 구조 데이터 없는 기존 행, 동 정보가 불명확한 행, 호 공란은 새 비교에서 제외한다. 등록 후보 검사는 현재 조회할 수 있는 신규 매물만 비교하며 자기 자신을 제외한다.
- 목록에서 같은 호실을 묶는 함수는 현재 사용자가 조회할 수 있는 진행 중 매물 중 `workspaceShared === true`이고 `networkShared !== true`인 행만 받는다. 각 행의 구조 주소 키로 묶고, 키가 없는 행은 개별 항목으로 유지한다. 팀 공유와 협업 공유가 모두 ON인 행은 이 목록에서 제외한다.
- 단위 테스트에 건물명 차이, 단일 건물 같은 호, 동 차이, 지상·지하 같은 호, 숫자 접미사 및 공백 차이, 기존 데이터 공란과 자기 자신 제외를 포함한다. 거래 종류나 금액이 달라도 같은 호실은 함께 묶이고, 협업 공유 ON(팀 공유 동시 ON 포함), 비공유, 계약완료가 묶음 대상에서 빠지는지 검증한다.

### `src/app/properties/new/page.tsx`

- `PropertyEditor`의 신규 등록 단계 옵션과 구조화 주소 옵션을 활성화한다. `handleSubmit`에서 필수값 검증 → 새 비교 기준으로 중복 검사 → 기존 `DuplicatePropertyModal` 확인 순으로 진행한다. 토지·건물 전체는 기존 검사를 유지한다. 중복 모달에서 취소하면 화면에 머물고, 계속 등록하면 공유 모달을 연다. 최종 저장에는 주소 구조와 표시용 건물명·동호를 함께 전달한다.
- `proceedToSave`에서 검증된 매물 스냅샷으로 통합 모달을 연다. 이 페이지의 `TeamShareConfirmModal` 호출과 관련 상태를 제거한다. 기존 컴포넌트 파일은 유지한다.
- `등록하기`에서 `saveProperty`가 두 공유 값, 주소 정규화, 타임스탬프를 포함해 `upsertListedProperty`를 한 번 호출한다. 공유 모달 취소 시 대기 스냅샷만 해제하고 전체 확인 초안을 보존한다. 저장 성공 안내 종료 시 `/properties?shareTab=shared|team|private` 중 해당 URL로 `router.replace`한다.
- 두 등록 페이지 모두 저장 중과 완료 안내 중 새 제출을 차단한다. DB 실패 시 완료 안내나 이동 없이 입력과 선택을 유지한다.

### `src/app/customers/page.tsx` · `src/app/properties/page.tsx` · `src/components/ListScrollShareTarget.tsx`

- `PageHeader` 다음의 `ListSearchInput` 바로 위에 `협업 공유중 (N)`, `팀만 공유중 (N)`, `비공유 (N)`을 배치한다. 430px 화면에서도 라벨과 건수를 읽을 수 있도록 배치한다. 기존 목록 훅으로 볼 수 있는 본인 행과 팀 공유 행에서 검색 전 카운트를 구한다. 각 탭에서 기존 검색을 유지한다. 진행 중인 항목은 기존 등록일 최신순으로 정렬하고, `비공유` 탭 하단에만 `계약완료` 구역을 둬 완료일 최신순으로 표시한다. 항목당 한 탭만 카운트하며 비공유 건수에는 완료 건도 포함한다. 빈 탭과 검색 결과 없음 안내를 각각 표시한다.
- URL의 `shareTab`을 읽고 기본값을 `private`으로 둔다. 탭 클릭 시 다른 쿼리와 검색어를 유지한다. `scrollShare` 딥링크는 대상이 로드되면 해당 탭을 열고 카드 렌더 후 스크롤한다. `ListScrollShareTarget`의 기존 내비 사용처 기본 동작을 유지한다. `useSearchParams` 사용부는 `Suspense`로 감싼다. 구현 전 `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/`의 `use-search-params.md`와 `use-router.md`를 확인한다.
- `CustomerListCard`·`PropertyListCard`의 `right` 슬롯에서 기존 팀 공유 칩과 협업 공유 버튼을 제공한다. 두 공유가 켜진 카드는 협업 공유중 탭에 두고 팀 공유 상태도 표시한다. 소유자에게만 전환 액션을 제공하고 데모에 신규 전환 액션을 노출하지 않는다. 클릭이 카드 상세 열기나 스와이프를 실행하지 않게 한다.
- 협업 공유만 OFF로 하면 팀 공유가 켜진 항목은 팀만 공유중으로 이동한다. 팀 공유만 OFF로 하면 협업 공유는 유지된다. 카드에 명시적으로 제공하는 `모든 공유 끄기`는 두 설정을 함께 끄고 비공유로 이동시킨다. 다른 팀원이 공유한 항목은 해당 소유자가 팀 공유를 끄면 내 목록에서 빠진다.
- 현재 두 리스트의 `onSwipeRight`가 여는 삭제 확인을 공유 해제 확인으로 교체한다. 좌→우는 본인 소유의 실제 공유 중인 일반 카드에서만 `비공유로 전환`을 노출한다. 양쪽 공유가 ON이면 `모든 공유 끄기`로 표시한다. 스와이프 임계값에서 확인 UI를 열고, 확인 시 기존 일괄 해제 RPC로 두 값을 함께 끈다. 취소 시 상태를 유지한다. 성공하면 항목은 즉시 비공유 탭으로 분류되며 현재 보고 있던 탭은 유지한다. 비공유·팀원 소유·데모 카드는 좌→우 액션을 숨긴다. 우→좌는 본인 소유 진행 건에서 `계약완료` 확인을 열고, 완료 건에서는 기존 `복구/수정`을 연다. 팀원의 공유 항목에는 계약완료 액션을 노출하지 않는다. 공유 중인 건의 완료 확인창에는 `계약완료하면 팀과 협업업체 공유가 해제됩니다`를 표시한다. 완료 성공 후 비공유 하단으로 분류하고 현재 탭을 유지한다. 실패하면 완료 상태와 두 공유 값을 유지한다.
- 실제로 팀 공유가 켜진 고객·매물은 권한이 있는 같은 팀원에게 기존 팀 공유 경로에서 등록자가 입력한 상세 내용을 보여준다. 팀 리스트 카드의 등록자 표시 이름과 최초 등록일을 유지한다. 협업과 팀이 둘 다 ON인 행도 협업 공유중 탭에 한 번만 표시한다. 외부 협업 응답의 필드 제한을 팀 공유 상세에 적용하지 않고, 팀 공유 OFF인 타인 기록에 상세 접근을 추가하지 않는다.
- 요청 중에는 해당 카드의 중복 조작을 막고, 바뀔 공유 값만 임시 표시해 항목과 카운트를 즉시 갱신한다. 성공 시 캐시에서 확정하고, 실패 시 임시 값만 해제해서 최신 캐시 상태로 되돌린다. 현재 선택 탭은 유지한다. 새 전역 저장소나 Realtime 구독을 추가하지 않는다.

### `src/app/properties/page.tsx` · `src/components/TeamPropertyGroupCard.tsx`

- `팀만 공유중` 탭의 미완료 항목만 같은 호실 키로 묶는다. 이 탭 안에서 원본 행을 먼저 묶고, 검색어에 구성원 하나라도 맞으면 묶음 카드를 표시한다. 2건 이상은 주소·동호와 `등록 N건`을 보여주는 카드 한 장으로 표시하고, 1건은 기존 `PropertyListCard`에서 바로 상세로 이동한다. 탭의 `(N)`은 개별 등록 건수를 유지하고, 묶음 카드에는 그 호실의 등록 건수를 표시한다. 저장된 기록은 합치지 않는다.
- `TeamPropertyGroupCard`는 기존 `Modal`을 사용해 등록 건 선택 목록을 연다. 등록 건마다 등록자 표시 이름, 거래 종류, 해당 매매가·보증금·월세, 등록일을 보여준다. 금액 표시는 `PropertyListCard`와 같은 `formatDepositRent`·`formatSavedDate` 규칙을 사용한다. 선택 시 목록의 기존 `openProperty`로 해당 ID의 상세를 열어 알림 확인 동작을 유지한다. 같은 주소라도 거래 종류와 가격이 다른 기록을 각각 선택할 수 있다.
- 묶음과 모달은 `팀만 공유중`의 최신 조회 결과만 사용한다. 팀 공유 해제 또는 협업 공유 ON으로 제외된 기록을 열린 모달이나 건수에 남기지 않는다. 이미 보던 묶음이 해제되면 모달을 닫고 최신 목록으로 갱신한다. 협업 공유중과 비공유 탭은 개별 카드에서 바로 상세를 열며 묶음·등록 건수·다른 계정 정보·모달 후보를 추가하지 않는다.
- 묶음 대표 카드에서 특정 등록 건이나 여러 건에 스와이프 작업을 실행하지 않는다. 완료·공유 변경 등 개별 작업은 해당 등록 건을 선택한 다음 수행한다. 각 원본 ID의 `list-property-` 스크롤 타겟이 묶음 카드로 연결되도록 하여 기존 `scrollShare` 딥링크를 보존한다. 고객 및 다른 목록은 기존 카드 동작을 유지한다.

### `src/components/SwipeRevealRow.tsx`

- 현재 좌→우 배경에 `삭제`가 하드코딩되어 있고 임계값을 넘으면 `onSwipeRight`가 호출된다. 좌→우 라벨을 호출부에서 지정하고 액션을 생략할 수 있게 한다. 액션 생략 시 배경과 오른쪽 드래그·호출을 모두 막고, 우→좌 동작과 일반 탭·세로 스크롤은 유지한다. 내비 리스트는 기존 좌→우 삭제 라벨과 콜백을 그대로 사용한다.

### `src/app/customers/[id]/page.tsx` · `src/app/properties/[id]/page.tsx`

- 매물 상세 수정은 구조 데이터를 가진 매물에만 새 주소 선택 입력과 새 중복 검사를 사용한다. 기존 매물은 현재 검증과 자유 입력을 유지하고, 수정 진입만으로 데이터 형식을 바꾸지 않는다.
- 기존 상세 `PageHeader`의 `TeamShareButton`과 `toggleTeamShare` 동작을 유지하면서 `협업업체 공유` ON/OFF 버튼을 추가한다. 두 버튼은 현재 상태와 대상을 각각 표시한다. 430px에서 헤더가 빽빽해지면 읽기 뷰의 헤더 바로 아래에 공유 설정을 배치하고 `titlePlacement="below"`를 유지한다.
- 본인 소유 일반 항목에서만 변경 가능하게 하고, 팀원 소유 카드에서는 팀 공유 표시를 잠금 상태로 유지한다. 기존 `hasTeammates`의 팀 버튼 자격, 수정 모드에서 숨기는 조건, 데모 제외 조건을 유지한다. 협업업체 공유 토글은 리스트와 같은 `storage.ts` 경로와 캐시를 사용하고, 두 토글 요청을 중복 실행하지 않게 한다. 각 토글은 해당 공유 값만 변경하고 실패 시 최신 저장 상태로 돌아간다. 상세에서 돌아오면 각 리스트의 탭과 카운트에 반영돼야 한다.
- 계약완료된 항목에는 공유를 다시 켜는 조작을 숨기고 `복구/수정` 후에 설정할 수 있게 한다. 실제 삭제는 상세의 본인 소유 비공유 항목에서만 확인을 거쳐 실행한다. 공유 중인 항목에는 `공유를 모두 끈 후 삭제할 수 있습니다`를 안내한다. `deleteCustomer`·`deleteListedProperty` 경로에서도 현재 저장 상태를 기준으로 제한을 확인하고, 고객 삭제의 연결 일정 처리 전에 조건을 검증한다. 매물 상세의 `SharePropertyModal`을 여는 기존 `공유하기` 기능은 공유 상태 토글과 별도로 유지한다. 사용자용 삭제 기록 조회·복구 화면은 후속 범위다.

### 고객·매물 기준 외부 협업 매칭 · `src/lib/publicNetworkMatch.ts` · `src/lib/publicNetworkMatch.test.ts` · `src/app/api/network-matches/route.ts`

- 기존 `src/app/api/match-pool/route.ts`는 같은 워크스페이스의 매칭 경로이므로 유지한다. 외부 연동은 별도 서버 Route Handler에서 `getBearerToken` 및 `getAuthUserFromToken`으로 세션을 확인하고 `withApiErrorLog`를 적용한다. 로그인은 필요하며 중개업체 확인이나 상대 계정과의 사전 협업 관계는 요구하지 않는다. 로그인만으로 외부 목록을 둘러보는 화면이나 API는 제공하지 않는다. 서버에서 조회를 요청한 회원의 소유이며 삭제·완료되지 않은 고객 또는 매물의 ID를 기준으로 요청받는다. 타인 ID나 기준 ID 없는 요청을 거부한다.
- 내 고객 기준 요청은 다른 계정이 협업 공유 ON으로 둔 진행 중 매물 중 조건이 맞는 건만 반환한다. 내 매물 기준 요청은 다른 계정이 협업 공유 ON으로 둔 진행 중 고객 중 조건이 맞는 건의 등록 업체만 연결한다. 동일 팀에서 팀 공유 OFF·협업 공유 ON인 기록도 외부와 동일한 공개 요약으로 매칭하며, 동일 팀에서 팀 공유 ON으로 내부 조회 권한이 있는 건은 내부 우선으로 외부 응답에서 제외한다. 외부 공유가 OFF인 타 업체의 기록은 반환하지 않는다. 서버에서 `src/lib/matchCustomerProperty.ts`의 기존 고객·매물 매칭 규칙을 재사용하고 계약완료·삭제·데모 및 조건이 맞지 않는 후보를 제외한다. 기준으로 쓰는 내 기록과 상대에게 노출될 기록을 구분해 내 기록을 기준으로 조회하는 동작이 그 기록을 외부에 공개하지 않게 한다. 협력부동산이 등록된 매물도 등록자가 협업 공유를 ON으로 선택하면 같은 조건으로 공개한다. 카드에는 등록 업체의 상호와 공개를 허용한 업무 번호만 표시하고, 협력부동산 상호나 전화번호는 전송하지 않는다. 공개 업무 번호가 없으면 문의 기능이 연결된 뒤 `채팅 문의`만 제공한다.
- 전용 응답 DTO를 공개 허용 항목으로 새로 구성한다. 기본 주소에서는 시·구·행정동으로 확인된 부분까지만 추출한다. 행정동을 확인할 수 없으면 더 넓게 확인된 지역만 제공한다. 공개 항목은 매물 유형, 거래 종류, 매매가·보증금·월세, 관리비, 면적대, 방·욕실 수, 입주 가능 월 또는 기간, 주차·엘리베이터·반려동물 등 선택형 옵션, 등록 업체 상호와 공개 업무 연락처, 날짜 단위의 최초 등록일이다. 실제 면적과 입주일은 서버 매칭에만 사용하고, 외부에 제공하는 요약은 예를 들어 `20평대`, `1월 입주 가능`으로 표현한다. 옵션은 기존 `PROPERTY_OPTIONS` 등 서비스의 허용 선택값을 사용하고 임의 문자열을 전달하지 않는다.
- 상세 지번과 원본 주소, 건물명, 건물 동·호수, 좌표·정확한 지도 위치, 임대인·임차인 및 협력부동산 상호·전화번호 등 협력업체 정보, 공동현관·호실 출입 비밀번호, 개인 메모 전체, 내부 방문 예약 일시와 일정 내용은 DTO에 포함하지 않는다. 원본 `ListedProperty`를 펼쳐서 응답에 담지 않는다. 위치를 유추할 수 있는 사진과 동일 호실 비교용 키·묶음 건수·다른 등록 업체 목록·원본 ID도 외부 응답에 포함하지 않는다. 문의에 필요한 경우 등록 건 단위로 발급한 불투명 식별자만 사용한다. HTML, 조회·검색 응답, 채팅 요약, 알림에도 같은 공개 범위를 적용한다. 상대 업체가 공개 카드에서 원본 상세로 직접 들어가는 경로는 제공하지 않는다.
- 기존 고객 상세의 `MatchingPropertiesSection` 인근에 협업 매칭 매물을 표시하고, 기존 매물 상세의 `MatchingCustomersSection` 인근에 협업 매칭 업체를 표시한다. 기존 팀 매칭 결과와 개인 `협업 공유중` 탭의 공유 상태 관리를 유지한다. 고객 기준 외부 매물 카드에는 매물 공개 DTO를, 매물 기준에는 상대 고객의 조건 요약과 등록 업체 상호·공개 업무 연락처만 제공한다. 상대 고객의 이름·직접 연락처·메모 등 원본 정보는 보내지 않는다. 두 방향 모두 결과 단위로 등록 업체에 `전화` 또는 `채팅 문의`를 제공한다. 외부 매물은 기존 매칭 카드와 유사한 형태의 개별 카드로 보여준다. 서버가 조건에 맞는 결과를 먼저 선정한 뒤 최초 등록 시각(`createdAt`) 최신순으로 정렬한다. 동시각에는 내부에서 일관된 순서를 정하고, 클라이언트에는 한국 시간 기준 날짜만 전송한다. 수정일과 정확한 등록 시각을 표시하거나 순번 결정에 수정일을 사용하지 않는다. 같은 호실의 기록도 각각 표시하고 `중복 의심`, 묶음 건수, 다른 등록 업체 연결 표시를 제공하지 않는다. 기존 내부 매칭의 점수순 정렬은 유지한다.
- `publicNetworkMatch.test.ts`에 공개 항목이 보존되는지와 금지 항목이 직렬화된 전체 응답에 들어가지 않는지의 회귀 테스트를 추가한다. 옵션에 임의 메모가 섞인 상황, 주소 전체·좌표·출입 정보·개인 메모가 모두 들어 있는 원본, 공개 업무 번호가 없는 상황도 포함한다.

### 매물 문의 · `supabase/migrations/030_network_property_inquiries.sql` · `src/app/api/property-inquiries/route.ts` · `src/app/api/property-inquiries/[threadId]/messages/route.ts`

- 매칭 문의는 매칭된 외부 기록의 등록 계정과 문의한 회원 계정 간 대화로 연결한다. 030에서 대화방과 메시지 저장 구조를 추가하고, 참여자만 조회·전송할 수 있도록 RLS와 서버 권한 검사를 둔다. 대화 생성 시 서버가 결과의 공개용 식별자로 로그인, 기준 기록 소유권, 후보 공유 상태와 매칭 조건을 재검증하고 상대를 외부 기록 등록 계정으로 결정한다. 같은 계정 쌍과 같은 고객·매물 연결 건에서 중복 생성 요청은 기존 대화로 연결한다. 고객→매물과 매물→고객 두 방향에서 문의하더라도 고객 ID/매물 ID 및 각 소유 계정으로 정규화한 고유 키를 사용하고, 동시에 생성해도 DB unique 제약으로 한 대화만 유지한다. 문의 생성은 서버가 `publicNetworkMatch.ts`의 기존 후보 기준과 `parseNetworkMatchFilter`/`ManualAmountFilter`의 검증된 수동 범위를 재사용하여 실제 표시된 후보를 인정한다. 공유·완료·삭제 변경과 생성 시점의 정합성도 보장한다. 원본 기록 ID, 소유 계정 ID 등 내부 연결 정보는 DB에만 두고 클라이언트에는 허용한 대화 식별자·상대 업체 요약·메시지만 보낸다. 원본 연결 정보가 있는 테이블은 직접 클라이언트 접근을 제한하고 RLS와 서버 참여자 확인을 함께 적용한다. 대화방 생성 및 메시지 작성은 서버 API의 검증 경로로 단일화한다. 비공유인 기준 기록을 상대에게 자동 공유하지 않으며 대상의 공개 DTO만 요약으로 저장한다. 본문 길이·공백 검증, 메시지 작성자는 인증 계정으로 확정, 목록 및 메시지 조회는 안정적인 순서와 페이지 처리, 공유 종료 후 기존 방 열람·대화 유지 규칙을 검증한다. Route Handler는 `withApiErrorLog`를 유지한다.
- `전화`는 공개 업무 번호로 직접 연결한다. `채팅 문의`는 텍스트 메시지를 주고받는 대화방을 연다. 시스템이 자동으로 붙이는 매물 요약에는 공개 DTO만 사용한다. 거래 가능 여부, 변경 조건, 정확한 호실이나 방문 위치 등 세부 사항은 상대가 전화 또는 채팅으로 문의하고 등록 업체가 필요한 경우 직접 전달한다. 문의를 시작해도 원본 주소·메모·동일 호실 관계를 자동으로 전달하지 않는다. 공유 해제·완료·삭제 후 신규 문의 생성은 막고, 기존 대화는 참여자만 읽을 수 있게 유지하며 서비스가 더 이상 공개되지 않는 매물의 주소나 상태를 자동으로 첨부하지 않는다.
- 문의 채팅의 목적은 매칭에 올라온 매물에 대해 전화 전에 `금액 협의가 될까요?`, `언제 매물을 볼 수 있을까요?`처럼 금액 협의나 방문 가능 시간을 짧게 확인하는 것이다. 첫 버전은 등록 업체와 문의 업체 간 1:1 텍스트 대화로 구성한다. 대화 상단에는 상대 업체 상호, 어느 매칭 건인지 알아볼 수 있는 공개 요약, 공개 업무 번호가 있는 경우 `전화` 버튼을 둔다. 전화는 채팅 중에도 바로 연결되며 문의 메시지 전송을 요구하지 않는다. 첫 버전의 입력은 텍스트로 제한한다.

### 채팅 화면 · `src/app/chat/page.tsx` · `src/app/chat/[threadId]/page.tsx` · `src/components/BottomTabBar.tsx`

- `/chat`에는 내 매물 문의 목록을, `/chat/[threadId]`에는 참여 중인 대화와 메시지 입력을 표시한다. 상대 업체 상호와 허용된 매물 요약으로 대화를 구분한다. 현재 하단바의 4개 탭을 `홈 → 고객 → 매물 → 채팅 → 네비` 순서의 5개로 바꾸고 430px 화면과 더 좁은 화면에서 라벨·터치 영역·하단 safe-area를 확인한다.

## ④ 절대 건드리지 말아야 할 주의사항

- `001~027` 마이그레이션, `.env*`·비밀키, 013 소유자·팀 잠금과 019 entitlement 보호를 유지한다.
- `SITE_SHARE_UI_ENABLED`, `SITE_SHARE_CARD_BADGE_ENABLED` 및 기존 기능 게이트를 유지한다. `workspace_shared`, `siteShared`, `partnerAgencyShared`의 의미와 팀 공유 노출 조건(기존 멤버 자격, 데모 제외)을 유지한다.
- `withApiErrorLog`, 기존 RLS, `applyMatchPoolRedaction`과 기존 매칭풀 범위를 유지한다. 외부 협업에 원본 고객·매물 테이블을 읽을 수 있는 공개 정책을 추가하지 않는다. 외부 업체로 전송되는 데이터는 전용 응답 DTO와 대화 참여 권한으로 제한한다.
- `entityCache.ts`와 기존 Realtime 단일 동기화 경로, 430px `AppShell`, `StickyActionBar` safe-area를 유지한다. 구현 담당은 `PROJECT_STATUS.md`를 수정하지 않는다.

## ⑤ 완료 후 테스트 방법

1. `npm run test:unit`, `npm run lint`, `npm run build`를 실행한다.
2. 028을 적용한 테스트 DB에서 기존 행의 OFF 기본값, NULL 거부, 기존 팀 공유 값 보존을 확인한다. 고객·매물을 네 가지 조합으로 등록해 컬럼 두 개와 완료 안내 후 이동 탭을 확인한다. 팀 공유 자격이 없으면 스위치가 없고 팀 공유는 OFF로 저장되어야 한다.
3. 필수값 누락·고객 중복 전화·매물 중복 확인 취소/계속·공유 모달 취소를 확인한다. 취소할 때 행이 생성되지 않고 입력이 유지되어야 한다. 스위치 조작 중에는 저장이 일어나지 않아야 한다. 중복 클릭에서 한 행만 생성되고 저장 실패 시 같은 선택으로 재시도할 수 있는지 확인한다.
4. 검색창 위 세 탭, 검색 전 건수, 검색·정렬, 각 공유 토글의 탭 이동, 모든 공유 해제의 원자적 반영, 실패 시 복원, 새로고침·Realtime, 기존 `scrollShare` 및 카드 조작을 검증한다. 일반 수정은 공유를 유지하고, 계약완료와 완료 후 복구는 두 공유가 OFF인지 확인한다.
5. 두 팀원 계정에서 팀 공유 행만 상대 리스트에 보이고, 해제 후 상대 리스트에서 빠지는지 확인한다. 팀원이 기존 허용 범위 내에서 본문을 수정할 수 있고 소유자의 협업 공유 변경이나 일괄 해제는 할 수 없는지 확인한다.
6. 고객·매물의 본인 공유 카드에서 좌→우 공유 해제와 확인 취소를 검증한다. 해제 성공 시 원본 행이 남고 비공유 탭에서 조회되어야 한다. 비공유·팀원 소유·데모 카드의 좌→우 액션 숨김, 우→좌 계약완료·복구, 내비의 기존 좌→우 삭제를 확인한다.
7. 두 상세에서 토글을 각각 조작해 다른 공유 값이 유지되는지, 리스트에서 분류와 건수가 갱신되는지, 기존 상세 삭제 확인과 매물 텍스트 공유가 유지되는지 확인한다. 두 공유를 모두 켠 항목이 협업 공유중 탭 한 곳에만 나타나고, 팀원 화면에 등록자 이름과 최초 등록일이 표시되는지 검증한다.
8. 본인 고객·매물을 세 탭 각각에서 계약완료 처리한다. 공유 해제 안내, 두 공유 값과 완료 시각의 원자적 저장, 팀원 목록에서 제거, 비공유 하단 완료일 최신순, 기존 완료 건의 정리, 중복 요청에서 완료 시각 유지, 실패 후 기존 상태 유지, 복구 후 비공유 진행 목록 복귀를 검증한다. 공유 중인 본인 건은 상세에서 삭제할 수 없고, 비공유로 변경한 뒤에만 삭제할 수 있는지 확인한다.
9. 430px와 더 좁은 화면에서 `건물명 없음`, 긴 실제 건물명, `단일 건물 (동 없음)`이 모두 읽히고 가로 스크롤이 없는지 확인한다. 단일 건물 `101호`, `A동`, 지상과 지하의 `101호`, `B101호` 붙여넣기, 호 공란, 인테이크로 동이 들어오거나 빠진 경우를 확인한다. 기존 매물 및 방문 일정은 현재 입력 방식과 값을 유지해야 한다.
10. 두 팀원이 서로 다른 건물명·거래 종류·금액으로 같은 호실을 신규 등록해 기존 등록 중복 확인이 유지되는지 검증한다. 두 건 모두 팀만 공유하면 `등록 2건` 카드 한 장과 각 등록자의 이름·실제 금액·등록일을 보여주는 모달이 열리고, 각 행은 올바른 상세로 이동해야 한다. 한 건만 있으면 바로 상세를 연다. 한 건을 협업 공유 ON으로 바꾸면 팀 공유도 ON인 상태라도 열린 모달과 묶음 건수에서 즉시 빠지고 협업 공유중에는 개별 카드만 보여야 한다. 비공유, 계약완료, 다른 동·지상/지하, 호 공란, 기존 데이터 및 다른 팀의 건도 묶음에 포함되지 않아야 한다. 검색 일치 행과 각 `scrollShare` 링크가 올바른 묶음 위치에 연결되는지도 검증한다.
11. 고객·매물 각각에서 최상단 직접 입력과 메시지·대화·사진의 개별 진입을 검증한다. 음성 인식 후 현재 슬라이드에서 대기하는지, `다음`·`이전`·`다시 말하기`가 초안을 보존하는지, 마지막에 공통 확인으로 이동하는지 확인한다. 공통 확인에서 입력된 행과 미입력 행이 모두 해당 슬라이드를 여는지, 필수 누락은 붉은 글자와 상태 문구로 보이는지, 수정 후 원래 위치로 복귀하는지 확인한다. `매매 → 월세` 변경 시 금액 재입력과 주소·메모 보존, 이미 값이 있던 의존 항목의 재선택, 적용되지 않는 단계의 생략을 검증한다. 430px 및 키보드가 열린 상태에서 주요 버튼을 조작할 수 있는지 확인한다.
    - 두 신규 등록의 단계형 옵션을 껐을 때 기존 한 화면 폼을 다시 사용할 수 있는지 확인한다. 짧은 화면에서 한 장에 현재 질문과 필요한 입력만 보이고 세로 이동 및 다음 버튼 조작이 가능한지 확인한다.
12. 입력 전과 입력 후 `등록 취소`, 취소 확인 닫기, 인테이크 취소, 공유 모달만 취소, 재확인 후 최종 저장을 두 등록 화면에서 검증한다. 등록 취소는 해당 리스트로 돌아가고, 모달 취소는 초안을 유지해야 한다. 기존 고객·매물 상세 수정 및 방문 일정 등록에 단계형 화면이 나타나지 않는지 확인한다.
13. 중개업체 확인이나 이전 협업 이력이 없는 로그인 계정으로 양방향 매칭을 검증한다. 기준 기록이 없거나 타인 ID를 보내면 결과를 볼 수 없어야 한다. 내 고객이 있으면 조건이 맞는 타 계정의 공유 매물만, 내 매물이 있으면 조건이 맞는 타 계정의 공유 고객을 등록한 업체만 나타나야 한다. 비로그인, 공유 OFF, 조건 불일치에는 외부 결과가 없어야 하며 상대 고객명·직접 연락처·메모가 응답에 없는지 확인한다. 행정동·옵션·입주일·가격은 보이고 상세 지번, 건물명, 동호수, 좌표, 비밀번호, 개인 연락처와 메모가 브라우저 응답·채팅 요약·화면에 전달되지 않아야 한다. 협력부동산이 설정된 매물도 공유 ON이면 표시되지만, 공개 정보와 전화·채팅 수신자는 등록 업체여야 하며 협력부동산 상호·전화번호는 응답에 없어야 한다. 공유 해제·완료·삭제 매물은 외부 조회에서 제외되는지 검증한다.
14. 두 업체가 공개 요약이 붙은 1:1 대화에서 짧은 질문·답변을 주고받고, 공개 업무 번호가 있으면 대화 중 전화로 바로 연결되는지 확인한다. 번호 미공개 시 채팅만 표시되는지, 같은 매물에서 문의가 중복 생성되지 않는지, 제3자의 대화 접근과 매물 공유 해제 후 신규 문의가 막히는지 검증한다. 하단바의 매물·채팅·네비 순서 및 모바일 표시와 기존 팀 전용 호실 묶음 격리를 검증한다.
15. 내부 팀 공유 상세와 외부 매칭 결과를 같은 매물로 비교한다. 팀 공유된 항목은 권한이 있는 팀원에게 기존 상세와 등록자 표시를 제공하고, 외부에는 허용된 공개 요약만 보낸다. 외부에서 같은 호실의 두 등록 건이 개별 카드로 나오고 최초 등록일 최신순이며, 정확한 등록 시각, 사진, 동일 호실 키·묶음·다른 업체 정보가 없는지 검증한다. 매물 수정으로 최초 등록일 순서가 바뀌지 않아야 한다.
16. E2E를 실행한 경우 `npm run cleanup:e2e-users`와 `npm run cleanup:test-data`를 실행한다.
