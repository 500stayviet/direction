# 고객·매물 등록 뒤로가기 검증 (2026-12-12)

**최종 판정은 통과다.** 직전 보류 사유였던 취소 확인창과 저장 후 이동 테스트 두 건을 해결했다.

## 2026-12-12 Codex 최종 재검증

Claude가 전달한 보완 내용을 실제 변경 파일과 대조했다. RegistrationStepper의 popstate 처리에서 경고를 해제하고 onDismissModals를 호출한 후 기록을 다시 쌓는다. CustomerRegistrationFlow와 PropertyRegistrationFlow는 모두 setCancelOpen(false)를 연결했다. networkShare.test.ts 608·613행은 탭 주소 계산 검사를 유지하면서 leaveRegistration(router, savedHref)를 검사한다. 두 new/page.tsx의 저장·취소 종료 지점 네 곳과 registrationHistory.ts도 확인했다.

| Codex 직접 검증 | 결과 |
| --- | --- |
| 격리 Chromium | React StrictMode에서 실제 스테퍼·취소창·필수 경고·공통 Modal·기록 처리 모듈을 사용했다. 부모 상태와 저장 처리는 모사하고 router.replace는 history.replaceState로 대체했다. 고객·매물 각각 저장과 취소로 나눠 4개 시나리오를 실행하고 추가 조건을 넣어 4개 모두 재실행했다. |
| 취소 확인·초안 | 첫 뒤로가기에 모달 수가 1에서 0으로 바뀌고 ‘계속 입력’이 사라졌다. 입력 단계·값·추가 기록이 유지됐다. 다음 뒤로가기에만 선택 화면으로 복귀하고 초안이 초기화됐다. |
| 필수 경고·이전 | 첫 뒤로가기로 경고만 닫혔다. 다음 뒤로가기로 선택 화면에 복귀하고 직접 입력을 다시 열어도 경고가 없었다. 화면 안 ‘이전’은 초기화와 pop이 각 1회였다. |
| 저장·취소 종료 | 확인 단계에서 종료할 때 추가 초기화 없이 기록 표식이 제거됐다. 저장 시 전달한 탭 쿼리가 유지됐고 목록에서 뒤로가면 원래 목록으로 돌아갔다. /new 재진입 없음. |
| 기존 관찰 사항 | 선택 화면 복귀 후 앞으로가기와 그다음 뒤로가기 모두 선택 화면에 머무는 기존 현상은 재현됐다. 직전 보류 두 건과 별개로 남는다. 모사한 role=dialog가 열린 경우 초안과 기록은 보존됐으나 해당 창은 자동으로 닫히지 않았다. |
| npm run test:unit | 1,355건 통과, 실패·건너뜀 0건. 직전 실패한 공유 탭 이동 검사 포함. 첫 실행에서 Windows 샌드박스의 tsx 사용자 조회가 ENOMEM으로 중단됐고 외부 실행 승인 요청이 실패했다. 테스트 프로세스에만 geteuid 대체값을 제공하고 tsx 캐시를 꺼 재실행했다. |
| npm run lint / npm run build | 오류 0건, 경고 16건 / 빌드 성공, 정적 페이지 75개 생성 |
| 앱 E2E·미검증 | 격리 DB·계정을 확인할 수 없고 playwright.config.ts가 로컬 환경을 자동으로 읽으므로 실행하지 않았다. 테스트 데이터 생성·정리 없음. 실제 Next 라우터·DB 저장·공유·중복·저장 중·완료 모달·인테이크 비동기 경합·모바일 실기기는 이번 검증에서 확인하지 않았다. |
| 작업 범위 | main에서 이 보고서만 갱신했다. Claude 재호출, 소스·PLAN.md 편집, 커밋·푸시, 배포·운영 DB 확인 없음. |

## 이전 검증 이력

아래 결과는 최종 보완을 적용하기 전 기록이다.

## 2026-12-12 Codex 보완 재검증

Claude가 전달한 5개 파일의 변경과 고객·매물 등록 흐름의 호출부를 확인했다. 격리 Chromium에서 실제 RegistrationStepper, RegistrationCancelModal, RequiredFieldWarnModal, ui/Modal, registrationHistory를 React StrictMode로 실행했다. 부모 입력 상태와 저장 완료 처리는 모사했고 router.replace는 history.replaceState로 대체했다. 고객·매물 URL별로 취소와 저장을 각각 검증했다.

| 직전 재현 항목 | 이번 결과 |
| --- | --- |
| 취소 확인 중 뒤로가기 | 부분 해결. 4회 모두 입력값과 단계, 추가 기록이 유지됐다. 그러나 뒤로가기 후 열린 모달 수가 1이고 ‘계속 입력’이 그대로 보였다. 직접 눌러야 창이 닫힌다. RegistrationStepper의 onPop은 setWarn(null)만 호출하고 ui/Modal은 개수만 관리한다. 두 등록 흐름의 cancelOpen을 닫는 onKeep이 호출되지 않는다. 첫 뒤로가기로 창만 닫히고 다음 뒤로가기로 선택 화면에 복귀해야 한다. |
| 저장·취소 후 목록에서 뒤로가기 | 격리 검증 통과. 두 new/page.tsx의 종료 지점 4곳에서 leaveRegistration을 호출한다. 종료 중 초기화 횟수 증가 없이 추가 기록 표식이 사라지고 저장 탭 쿼리가 유지됐다. 뒤로가기 4회 모두 기존 목록으로 이동했고 /new 재진입은 없었다. |
| 필수 입력 경고 재등장 | 통과. 빈 단계에서 다음을 누른 뒤 첫 뒤로가기로 경고만 닫혔다. 두 번째에 선택 화면으로 돌아갔고 직접 입력을 다시 열어도 경고가 나타나지 않았다. |

| 직접 실행 | 결과 |
| --- | --- |
| npm run test:unit | 1,355건 중 1,354건 통과, 실패 1건, 건너뜀 0건. src/lib/networkShare.test.ts의 ‘신규 등록은 저장된 공유 상태에 맞는 탭으로 이동한다’가 매물 608행에서 실패했다. 고객 613행도 같은 직접 호출을 요구한다. 두 검사 모두 새 leaveRegistration(router, savedHref) 경로와 맞지 않는다. 탭 주소 계산 검사와 실제 전달·이동 검증을 유지하며 갱신해야 한다. |
| 실행 환경 | 첫 실행은 tsx의 Windows 사용자 조회 ENOMEM으로 중단됐다. 샌드박스 외부 실행 승인 요청이 실패해 직전과 같이 테스트 프로세스에만 geteuid 대체값을 제공하고 tsx 캐시를 꺼 재실행했다. |
| npm run lint / npm run build | 오류 0건, 기존 경고 16건 / 빌드 성공 |
| 앱 E2E | 격리 DB·계정이 확인되지 않고 playwright.config.ts가 로컬 환경을 자동 로드하므로 미실행. 테스트 데이터 생성 없음. 실제 Next 라우터, DB 저장, 공유·중복·완료 모달 및 모바일 실기기는 미검증이다. |
| 범위 | main. 보고서만 갱신했다. Claude 재호출, 소스·PLAN.md 변경, 커밋·푸시, 배포·운영 DB 확인 없음. |

## 아래는 보완 전 최초 검증 기록

## Claude에 반환할 결함과 재검증 기준

1. **높음 · 취소 확정 전 초안 손실** — 내용을 입력하고 등록 취소 또는 상단 화살표로 취소 확인을 연 뒤 기기 뒤로가기를 누른다. `RegistrationStepper.tsx:125–135`가 열린 모달을 구분하지 않고 부모의 `backToStart`를 호출한다. 고객과 매물 모두 초안을 초기화하지만 형제 모달의 `cancelOpen`은 그대로다. 이후 ‘계속 입력’을 눌러도 작성 내용이 사라진다. 코드 경로로 확인했다. 모달을 먼저 닫고 입력 단계·초안·다음 뒤로가기 동작을 보존해야 한다. 공유 확인, 매물 중복 확인, 저장 중과 완료 모달도 같은 이벤트를 받으므로 함께 확인한다.
2. **중간 · 저장이나 취소 후 등록 화면 재진입** — 목록 → 등록 선택 → 단계/확인 → 저장 완료 또는 취소 확정 → 목록에서 뒤로가기 순서다. 두 페이지의 `router.replace`는 마지막 한 칸만 교체해 최초 등록 URL이 남는다. `src/app/customers/new/page.tsx:121,156`, `src/app/properties/new/page.tsx:192,261`에서 확인했다. 격리 Chromium에서 같은 기록을 구성해 replaceState 후 뒤로가면 /new로 돌아옴을 재현했다. 실제 Next 앱에서 저장한 결과는 미검증이다. 종료 시 추가 기록을 정리하고 원래 목록 이전의 탐색 흐름을 보존해야 한다.
3. **중간 · 필수 입력 경고 재등장** — 빈 필수 단계에서 다음 → 경고가 열린 채 브라우저 뒤로가기 → 직접 입력을 누르면 이전 경고가 즉시 다시 뜬다. 실제 스테퍼로 재현했다. `RegistrationStepper.tsx:125–135,225–228,275`에서 경고 상태가 남는다. 모달을 먼저 처리하고 새 입력에는 이전 경고가 없어야 한다.

## 라우터와 입력 방법별 검토

- 로컬 `node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md`의 Native History API와 `node_modules/next/dist/client/components/app-router.js:252–261,284–301`을 대조했다. 현재 버전에서 기존 state의 __NA가 있으면 원래 pushState를 호출한다. 같은 URL과 기존 라우터 트리를 유지하므로 정상 경로에서 직접 충돌할 근거는 없다. Next도 popstate를 처리하며 스테퍼가 다른 URL로의 이동을 취소할 수는 없다.
- 개발 React StrictMode에서 실제 스테퍼로 직접 입력 시 push 1회, 첫 단계 ‘이전’ 시 초기화와 pop 각 1회를 확인했다. 단계 간 이동은 ref가 중복 push를 막는다. 브라우저 앞으로가기로 추가 기록을 다시 방문하면 선택 화면에 그대로 머물고 다음 뒤로가기도 같은 화면에 머무는 현상을 재현했다. regStepper 표식을 읽거나 복원하지 않는다.
- `src/hooks/useIntakeApply.tsx:165–182`와 `src/hooks/useModalBackClose.ts:19–55`에서 선택 화면의 대화·메시지는 모달 자체 기록을 사용한다. 뒤로가기는 해당 모달을 닫고 메시지 분석 중에는 기록을 다시 쌓는다. 사진은 `IntakePhotoPicker.tsx`의 네이티브 파일 선택기다. 동의·초기화 팝업과 사진 처리 중에는 이 훅이 보호하지 않아 웹으로 뒤로가기가 전달되면 등록을 이탈할 수 있다. 이 부분은 기존 동작이며 실기기는 미검증이다.
- `src/components/CustomerRegistrationFlow.tsx:137–145,225–228,373–381`와 `src/components/PropertyRegistrationFlow.tsx:108–129,204–207,297–305` 모두 비동기 반영 후 reviewRequest를 보낸다. 실제 훅과 스테퍼에 모달 닫기와 Promise 기반 확인 요청을 모사한 5회 모두 모달 pop 후 확인 push 순서였다. 다만 이전의 비동기 back이 끝나기 전에 새 push가 발생하면 늦은 pop이 새 초안을 초기화할 위험이 있다. 화면 안 ‘이전’ 직후 재선택도 같다. 경합에 따른 손실이나 이탈은 재현하지 못했다.
- 두 페이지의 상단 뒤로가기 화살표는 기존 취소 요청 경로다. 브라우저·기기 뒤로가기와 동작이 다르다. 일반 단계에서 선택 화면으로 복귀하면 요청된 onBackToStart에 따라 고객·매물 초안이 초기화된다.

## Codex 직접 검증

| 항목 | 결과 |
| --- | --- |
| npm run test:unit | 1,355건 통과, 실패·건너뜀 0. 첫 실행은 Windows 샌드박스의 tsx 사용자 조회 ENOMEM으로 중단됐다. 외부 실행 승인 요청이 실패해 재실행 프로세스에만 임시 경로 계산용 geteuid 반환값을 제공하고 tsx 캐시를 껐다. |
| npm run lint / npm run build | lint 오류 0, 경고 16. 빌드 성공 |
| 브라우저 | Playwright Chromium에서 메모리 번들로 격리 컴포넌트 검증. 부모 입력·라우터 이동은 모사했다. |
| 앱 E2E | 격리 DB·계정이 확인되지 않았고 playwright.config.ts가 로컬 환경을 자동 로드하므로 실행하지 않았다. DB 데이터 생성·정리 없음 |
| 작업 범위 | main. Claude가 전달한 변경은 src/components/RegistrationStepper.tsx 한 파일이며 추적 파일 diff와 일치한다. Codex는 이 보고서만 추가했다. Claude 재호출, 소스·PLAN.md 수정, 커밋·푸시, 배포·운영 DB 확인 없음 |

통과
