# PLAN — 2026-12-13 매물카드 조건 행 간격 정렬 (구현 및 코드 검증 완료)

- 매물/고객 공통 ListConditionBadges의 기본 행 간격은 1px(gap-px). 매물만 가격과 마지막 조건 행을 하단 정렬하여 가격 높이 차이만큼 대출·보증보험과 주차 행 사이 공백이 커짐.
- src/components/ListConditionBadges.tsx: 가격 동반 행의 조건은 상단 정렬, 가격만 우측 하단 정렬 유지. 고객카드와 매물카드의 조건 표시, 글자 크기, 카드 너비, 가격/전화/네비 동작 및 DB 불변.
- src/lib/customerDetailFormat.test.ts: 공통 행 간격 및 가격 정렬 회귀 확인. e2e/property-list-design.spec.ts: 320/390/430px에서 실제 조건 행 사이 0~2px 및 기존 가격 겹침 방지 검증. 단위·lint·build·diff check 및 E2E 환경 확인 후 결과 기록.

- 결과: 단위 1578/1578, lint 오류 0(기존 경고 13), Next production build 및 TypeScript, diff check 통과. E2E 4개 목록 확인, 브라우저 바이너리 및 격리 인증 DB 환경 미비로 실제 화면 미검수. DB 변경 없음.

---

# PLAN — 2026-12-13 계약서/잔금 공동중개 상호 추가 (구현 및 코드 검증 완료)

- 현재 계약서·잔금은 jointBrokerage boolean만 저장, 신규 방문 매물의 별도 partnerAgency 상호/전화는 유지.
- Schedule/AgendaDraft JSON 선택 필드 jointBrokerageName 추가. 직접 등록/수정에서 공동중개 선택 아래 상호(선택)만 표시, 해제 시 값 제거, 최대 100자/공백 정리. 기존 일정 호환. 전화번호 추가 금지.
- 대화 입력: 공동중개 긍정 답변 후 상호 한 번 질문(없음/건너뛰기 가능, 로컬 문자열 처리). 답변 이미 명시됐으면 재질문하지 않음, 음성 되돌리기/초기화/저장 확인에 반영, DeepSeek 추가 호출 없음. 목록은 작은 청록색 공동중개·상호 행, 상세와 검색에도 반영. 기존 방문 매물 및 권한/AI 한도 유지.
- 단위·E2E 선언 및 lint/build/diff check. DB 마이그레이션 없음, main 커밋·푸시 승인. 결과: 단위 1577/1577, 마지막 상호 생략 추가 단위 및 대상 lint 통과, 전체 lint 오류 0(기존 경고 13), Next production build/TypeScript 및 diff check 통과. 일정 Playwright 7개 목록 확인(등록·해제·수정·음성 상호 및 AI 호출 수 검증 추가), 격리 인증 DB/실기기 미검수.

---

# PLAN — 2026-12-13 일정 음성 취소 재확인 (구현 및 코드 검증 완료)

- 기존 취소 명령/버튼은 즉시 초안 삭제 및 복귀. 취소는 음성/텍스트/버튼 동일하게 먼저 “작성 중인 일정을 취소할까요?” 질문, 확인 버튼 취소하기/계속 작성. 명확한 긍정 확인만 미저장 데이터 폐기/마이크·TTS·AI 종료/목록 복귀, 아니오·뒤로는 직전 작성 상태/질문 유지, 불명확 답변은 재질문. 기존 완료 일정 삭제 금지.
- AI 처리 중 취소 질문은 요청을 즉시 폐기하지 않고 결과/오류를 대기시켜 계속 작성 선택 시 재사용(불필요한 추가 비용 방지). 긍정 취소만 요청 abort 및 초기화. 저장 전 검증 중에는 취소 결정까지 DB 쓰기 보류, 거부 시 저장 검증 재개, 실제 DB 쓰기 시작 이후 취소 불가. 읽는 중 음성 인식/기존 echo 방지 유지, 취소 질문 동안 정상 저장·번호 등 오작동 방지.
- 취소 확인/거절/모호 답변 단위, 일정 E2E mock 취소 거절 및 확정 후 초기화 검증, 전체 단위·lint·build·diff check. DB/AI 한도 불변.

---

# PLAN — 2026-12-13 일정 대화 음성 취소 (구현 및 코드 검증 완료)

- 기존 "취소"는 직접입력 전환으로 미완료 데이터 유지. 음성 제어 명령에 취소/작업 취소/저장 안 해/그만 등 명시적 취소 추가. 메뉴 읽기 및 질문·AI 처리 중에도 수용, 읽기/마이크/AI 요청 종료, 미저장 초안·이전 기록 폐기, 일정 목록(기존 수정이면 상세) 복귀. 별도의 직접입력 전환은 보존. 저장 쓰기 전 취소 가능, DB 쓰기가 시작된 경우 자동 삭제·취소 불가. 음성 echo 필터 유지, 재진입 처음부터.
- 단위 명령/읽기·처리 중 취소 검증, 일정 E2E mock 취소/재진입 검증, 단위·lint·build·diff check. 기존 DB/AI 한도 변경 없음. 결과: 단위 1574/1574, lint 오류 0(기존 경고 13), Next production build/TypeScript 및 diff check 통과. E2E 7개 목록 확인, 실제 로그인 환경 및 실기기 음성 미검수.

---

# PLAN — 2026-12-13 일정 대화 동시 인식·음성 되돌리기·이탈 초기화 (구현 및 코드 검증 완료)

## AGENDA-VOICE-BARGE-RESET
- 현재 agendaVoiceSession은 TTS/AI 처리 동안 stopRecognition 및 awaiting gate로 음성인식 중단, useAgendaVoice 백그라운드 복귀 시 이전 세션 재개. ScheduleAgendaComposer는 답변 히스토리/음성 되돌리기 없고 브라우저 앞으로가기로 기존 대화 부활 가능.
- 1. 음성 세션 지속: TTS 중 실제 SpeechRecognition continuous=true로 유지, 자연 종료/무음 재대기. 질문을 문장/보기 단위로 낭독하고 현재/직전 낭독 텍스트·전체 문장과 비교하여 자기 음성 또는 중복 결과를 필터링. 읽는 도중 다른 번호/답변/다시/뒤로 인식 시 즉시 발화 취소, 해당 응답 처리. 동일한 소리(특히 저장 명령)는 분리 보장 불가이므로 자기 음성 오인·자동 저장을 방지하기 위해 모호한 짧은 겹침은 보수적으로 무시. 브라우저 Web Speech API의 하드웨어/OS 음향 제거 한계와 실기기 검증 필요 명시. AI 처리 중 정상 답변은 무시하되 제어 명령 허용; 권한/오류/마이크 끄기/이탈은 종료.
- 2. 음성 명령: "다시", "뒤로", "이전 질문", "다시 말할게" 직전 답변 이전 스냅샷 복원(질문/초안/미정리 원문/단계/대화/중복 확인). 첫 질문이면 유형 보기 재안내. "처음부터" 현재 새 대화 초기화. 같은 세션에서 AI 사용 횟수 되돌리지 않음. AI 처리 중 뒤로는 요청 중단·늦은 응답 무시. 이미 저장 요청 중인 DB 쓰기는 되돌리기 금지.
- 3. 대화에서 뒤로/나가기/앱 숨김 및 복귀·브라우저 앞으로가기 시 마이크/TTS/타이머/AI 요청 폐기 및 초안·질문·히스토리 초기화, 새로운 대화는 1~6 보기부터. 사용자 명시 직접 입력 전환·AI 실패의 원문 전달은 유지(단 다시 대화를 열면 신규). 기존 직접 폼/사용량 한도/DB 수정 없음.
- 4. 단위 mock 동시 인식/자기 TTS 필터/명시 답변 끼어들기/무음·권한/백그라운드 종료/되돌리기·초기화/늦은 응답 경계 및 E2E mock 검수. 전체 단위/lint/build/diff check. 실기기/실음성은 미검증 시 명시. main 커밋·푸시 승인.
- 검증: 전체 단위 1573/1573, lint 0 오류(기존 경고 13, 최종 수정 대상 lint 통과), Next production build/TypeScript/diff check 통과. Playwright 일정 7개 목록 확인(동시 읽기 중 1번 echo·다른 번호·뒤로·재진입 mock 추가). 격리 인증 DB/실기기 부재로 실제 로그인 E2E 및 스피커/마이크 동시 인식 실측 미실시. Web Speech API 기본 마이크 사용, 기기별 echo cancellation 및 동시 인식 보장 불가, 겹치는 짧은 발화 필터링. DB 변경 없음.

---

# PLAN — 2026-12-13 일정 대화 DeepSeek 최종 일괄 정리 및 선택 항목 질문 (구현 및 코드 검증 완료)

## AGENDA-AI-BATCH
- 기존 send는 복합 답변마다 즉시 AI 호출(최대 2회)하여 순서 질문 중 응답 대기/비용 발생. 기존 날짜/시간 로컬 파서 및 scheduleAiPolicy 500자·서버 월간 제한/개인정보 삭제·최대 2회 유지.
- 1. 대화 전용 순서/세션 상태: 필수 날짜·시간·고객명/주소·업무명 순차 질문, 이미 파악한 항목 생략. 복합/불명확 답변만 임시 수집(필요한 다음 항목 질문, 반복 질문 방지); 단순 미입력/오전오후 모호는 로컬 재질문. 계약/잔금 공동중개 및 기타 상세 내용 선택 질문, 예/아니오/없음/건너뛰기 앱 규칙 처리. 직접 입력 기본값·기존 일정 및 음성 세션 유지.
- 2. 필수 질문과 선택 질문 종료 후 미해석 문장이 있을 때만 하나의 요청으로 정리. 앱에서 파악된 정보/명시 선택 덮어쓰지 않음. 정상 0회, 복합 1회, 후속 불명확 답변 발생 시 최대 추가 1회. 500자 초과·한도/실패는 원문과 확정값 유지하여 직접입력(임의 추정/잘림 금지). AI 결과로 필수값 미충족 시 다시 질문, 저장 확인 후 기존 중복 처리/DB 저장. 대화 종료/이탈 시 요청 및 임시 정보 정리. 서버의 제한, 요청 스키마, 비용 정책 변경 없음.
- 3. 테스트: 순차/복합/동시 항목/선택 질문/건너뛰기/모호 시간/배치 입력/결과 병합/원문 보존 단위 및 E2E mock 호출 수, 전체 단위·lint·build·diff check. 실기기/격리 DB 제한 별도 기재. DB 마이그레이션 없음.
- 검증: 단위 1571/1571, lint 오류 0(기존 13 경고, 마지막 수정 대상 lint 통과), Next production build 및 TypeScript/diff check 통과. 일정 Playwright 7개 목록 확인(0/1회 mock 단언 추가). 격리 DB 부재로 실제 로그인 E2E, 실기기 음성/실제 DeepSeek 호출 비용 측정 미실시. 운영 한도·API/DB 미변경.

---

# PLAN — 2026-12-13 일정 대화 음성 연속 입력 및 보기 읽기 (구현 및 코드 검증 완료)

## AGENDA-HANDSFREE-VOICE
- 기존 ScheduleAgendaComposer는 6종 보기 화면만 표시, 질문 TTS 후 수동 마이크 1회로 끝남. 일정 대화만 자동 음성 모드, 기존 30일 기기 권한/OS 권한 존중, 미지원/거절 시 텍스트 입력.
- 새 음성 세션 컨트롤러/훅: 진입 즉시 마이크 활성화(이미 허용 시) 또는 허용 요청. TTS는 첫 질문 및 실제 1~6번 보기 모두 순서대로 읽고, 질문/중복 보기 후 자동 인식 재개. 무음 및 정상 종료 자동 대기, 일시 오류만 제한 재시도, 권한/치명 오류는 끄고 안내. 자기 TTS를 답변/저장으로 인식하지 않도록 발화 중 실제 녹음 중단, 화면 번호/전송/읽기 중지·마이크 버튼으로 중간 즉시 끊기. 마이크 계속 켜짐 상태 표기, 읽기만 끄거나 음성 입력 끄기 분리. 화면 이탈·취소·저장·백그라운드·계정 전환/앱 종료 시 정리. 브라우저가 동시 발화/인식을 보장하지 않으므로 읽는 중 음성 끼어들기는 지원 보장하지 않음.
- 일정 유형 숫자/한글 번호 인식, 중복 1 합치기/2 시간 변경 읽기, 확인 답변/수정 질문. 기존 AI 한도 및 직접 입력·저장 동작, 기타 인테이크 불변. 자동 음성 인식은 텍스트가 확정된 경우만 전송. 사용 중 화면 응답 없이도 음성 질문/응답 순환.
- 단위 fake speech/recognition/timer로 메뉴, 재개, 중단, 오류, 마이크 토글/숨김/이탈, 중복 실행 검증; E2E 음성 mock 갱신, 전체 단위/lint/build/diff check. 실기기/브라우저 한계 명시. DB 변경 없음.
- 검증: 전체 단위 1566/1566, lint 오류 0(기존 13 경고), Next production build/TypeScript/diff check 통과, 일정 E2E 6개 목록 확인. 격리 인증 DB/실기기 부재로 실제 로그인 E2E 및 음성 인식·TTS 실측 미실시. 발화 중 실제 마이크 일시 중단 및 포그라운드 한정은 자기음성 입력·개인정보 방지 결정.

---

# PLAN — 2026-12-13 신규 방문 매물 공동중개 기본값 정정 (구현 및 코드 검증 완료)

- VISIT-PROPERTY-PICKER 후속: 신규 방문 매물의 공동중개 여부 기본 선택을 일반에서 공동중개로 정정. 기존 매물/일정·계약/잔금 유형의 기존 값은 유지, 사용자가 직접 일반 선택 가능. 기본 상호 및 연락처 표시, 상호/연락처 선택사항 유지. DB 변경 없음.
- 검증: 신규 슬롯 기본값 및 일반 선택 회귀 테스트, 기존 일정 E2E 시퀀스에 기본 공동중개/일반 전환 확인 추가. 단위·lint·build 및 diff check. 결과: 단위 1559/1559, lint 오류 0(기존 경고 13), Next production build 및 diff check 통과. Playwright 일정 6개 목록 확인, 로그인 E2E/실기기 미실시.

---

# PLAN — 2026-12-13 고객 방문 매물 선택·외부 신규 방문 스케줄 (구현 및 코드 검증 완료)

## VISIT-PROPERTY-PICKER
- 현황: ScheduleAgendaComposer 방문 매물은 기존 리스트 검색 후 ID만 선택, 신규/협업/시간별 방문·등록자 UI 미구현. 기존 matchDisplay, useNetworkMatches(공개 DTO/검증), 저장된 금액필터·제외, PropertyLoadPicker 슬롯 복사 및 schedules JSON 활용.
- 1. 방문 전용 선택 시트: 등록 고객 선택 시 내+팀원 매칭 통합, 중복 제거 및 등록자 '나'/팀원 이름 청록, 협업 공개 지역/가격/상호 보라 별도. 제외·완료·숨김·철회 규칙 유지. 타인 고객은 기존 외부 API 권한으로 외부 매칭 금지. 매칭 화면 검색 없음, 전체 매물리스트에서만 검색. 고객 직접 입력이면 전체 목록. 리스트 아이콘/신규 작성 아이콘 각각 한 행, 작은 행간과 선택 완료. 기존 매물 외부 DTO를 섞지 않음.
- 2. 신규 방문 입력: 방문시간 먼저(기존 시간 휠, 자동 기본값/선택 변경), 주소만 필수, 건물명/동호수 별도칸 제외, 거래유형·가격/공동중개 여부·상호/연락처·메모 선택. 일반은 연락처만. 내 매물리스트 등록 금지. 협업매물 선택 시 공개 확인 후 공동중개/공개 연락처 자동 입력, 정확한 주소는 직접 입력 전까지 비워 두고 공개 지역만 표시(네비 금지). 일정 내 정보만 저장, 원본/공유 권한·API 변경 없음.
- 3. 선택한 슬롯 임시 편집/취소/확정, 최대 6개, 원본/공개 ID 중복 방지, 방문순서 손잡이 드래그 및 이동 버튼, 시간 수정·제거. 신규/협업/내·팀 혼합 저장, 수정 재진입 보존. 자동 시간은 시작시간부터 30분씩, 명시 시간 우선, 날짜 넘김 금지. 새로 선택한 리스트 원본은 저장 전 권한 재확인. 상세 시간/연락처/네비 및 현장 리드에서 정확한 주소 없는 협업매물은 실행 방지, 거리 추정 제외.
- 4. 테스트: 슬롯 중복/소유자/협업 비공개/시간/순서/금액 미입력 단위 테스트 및 기존 단위·lint·build·diff check, 관련 E2E. 실기기/로그인 E2E 가능 범위 명시. DB 마이그레이션 없음. main 커밋푸시 승인.
- 검증: 단위 1559/1559, lint 오류 0(기존 경고 13, 마지막 수정 대상 lint 통과), Next production build/TypeScript 및 diff check 통과. Playwright 일정 테스트 6개 목록 확인(신규 일정 전용 등록/취소 검증 포함). 격리 인증 DB 부재로 로그인 E2E/실기기 드래그·네비 미실행. 외부 협업 연락은 공개 전화만 연결, 채팅은 작성 중 초안 이탈 방지를 위해 기존 고객 상세에서 문의. 주소는 직접 입력, 레거시 방문 동선 폼은 유지.

---

# PLAN — 2026-12-13 상세 진입 속도 및 공통 로딩 UX (구현 및 코드 검증 완료)

## DETAIL-ENTRY-LOADING
- 고객/매물 상세의 Promise.all 대기로 팀 상태·프로필·상세 조회 중 가장 느린 응답까지 본문이 지연됨. useHasTeam 중복 조회, 매물 캐시 있어도 서버 재요청, 라우트 loading 경계 부재, 조회 실패/없음 혼동 원인 확인.
- 1. 상세 전용 엄격 조회(storage.ts)로 서버 실패와 실제 부재 구분, 현재 계정/세대 검증, 기존 공유·숨김·자동 계약 완료 정책 유지. 기존 getById 호출부 유지. 최근 조회 성공한 동일 계정 소유 캐시만 읽기 전용 미리보기(팀 공유 타인 캐시 금지), 서버 확인 후 일반 화면. 상세 자체와 팀 상태/프로필 각각 독립; 팀 상태 단일 요청으로 hasTeam/hasTeammates 분기. 실패/15초 대기 제한 시 재시도(서버 부재만 기존 안내). 계정/경로 전환 시 이전 응답 배제.
- 2. 공통 AppLoading: 흰 카드/청록 회전/작은 회색 문구, 실제 대기만 표시. 고객·매물 상세 loading.tsx + 고객/매물/채팅/일정 목록·상세 라우트 경계, 목록 카드 클릭 전환 중 150ms 이상이면 공통 표시, PrefetchHref는 화면 가까운 카드만 사전 조회, 최초 조회 중 공통 표시. 매칭 부분은 조회 중일 때만 로딩, 오류는 기존 데이터 보존/안내; 다른 작업·권한/UI 정책 변경 금지.
- 3. 순차 검수: 단위(캐시 권한/경계 및 타임아웃)/기존 단위 전체, lint/build/diff check, 관련 E2E 목록 및 가능한 검증. 실제 모바일/네트워크 성능 측정 미실시 시 명시. 운영 DB·환경변수 변경 없음. main 커밋·푸시 승인.
- 검증 결과: 단위 1555/1555 통과, lint 0 오류(기존 13 경고), Next production build/TypeScript 및 diff check 통과. E2E 29개 목록 확인(신규 팀 상태 지연 검증 포함), 격리 인증 DB 부재로 실제 로그인 E2E/실기기 및 응답 시간 실측 미실시. 별도 전체 tsc는 기존 테스트 파일의 타입 오류로 실패(Next production TypeScript 통과).

---

# PLAN — 2026-12-13 일정 뒤로가기·하단 선택창·7일 화면 채우기 (구현 및 코드 검증 완료)

## SCHEDULE-NAV-SHEET-WEEK
- 원인 확인: `src/components/ScheduleAgendaComposer.tsx`의 내부 mode는 로컬 상태만 바뀌므로 스마트폰/브라우저 뒤로가기가 일정 등록을 이탈할 수 있다. `src/components/ui/Modal.tsx`의 하단 손잡이는 장식, 드래그 처리 없음. `src/app/navi/page.tsx` 7일 카드 고정 최소 43px로 빈 화면 발생.
- 1. 신규 `src/hooks/useScheduleRegistrationNavigation.ts`, `src/lib/scheduleNavigation.ts`, `src/components/ScheduleAgendaComposer.tsx`, `src/lib/registrationHistory.ts`: 일정 전용 history state로 method→kind→direct / method→chat / chat→direct 경로를 기록·복원. 상단과 기기 뒤로가기 동일, 신규 method에서 목록으로, 기존 수정에서 상세로, 하단/중복/달력/시간·마이크 권한 모달이 열린 경우 먼저 해당 모달 닫기(입력 보존). 기존 Next history 메타데이터·타 등록 history 유지. 저장 성공 시 쌓인 내부 기록 정리 후 기존 복귀. 모드 재선택 시 같은 유형 초안 유지, 다른 유형 선택은 신규 초안. 음성/AI 중단 cleanup 유지.
- 2. `src/components/ScheduleAgendaComposer.tsx` 고객 찾기→고객리스트, 매물 찾기→매물리스트 버튼/시트 제목. 방문 매물 스케줄 만들기 버튼 이름 유지, 해당 시트 제목 매물리스트. 검색 및 선택 동작 유지.
- 3. `src/components/ui/Modal.tsx` opt-in 일정용 하단 시트 드래그: 손잡이/제목에서 아래로 끌면 따라 움직이고 일정 거리 이상 드래그 종료 시 취소/닫기, 짧게 끌면 원래 위치 복귀. 내용 스크롤 및 시간 휠/중앙 모달과 충돌 금지. `src/components/DatePicker.tsx` 일정 전용 단일 달력, `src/components/TimePicker.tsx` 일정용 중앙 시간창은 드래그 제외/뒤로 닫기만, `src/components/DeviceConsentModal.tsx` 일정에서만 뒤로 닫기 옵션, 고객/매물 및 충돌 확인 모달은 일정 전용 뒤로 닫기 적용. 기존 일시/고객/매물 선택 값과 입력 초안 유지. 방문 매물 다중 선택은 닫으면 임시 선택 취소, 확인 후 반영.
- 4. `src/app/navi/page.tsx`, `src/components/BottomTabBar.tsx`, `src/lib/scheduleAgenda.ts`: 화면 실제 남는 높이(뷰포트, 헤더·검색, 하단탭, 월 제목/간격)를 측정하여 기본 오늘~6일 카드 최소 높이를 균등 확대, 1주가 최대한 화면을 채움(최소 56px). 일정 다건은 자연스럽게 늘고 스크롤, 이후/지난/완료 카드 기존 크기 유지. 연월/공휴일/색 점·기존 일정 데이터 유지. 모바일 회전·창 크기 변경 대응.
- 5. 검증: `src/lib/scheduleAgenda.test.ts` 및 신규 `src/lib/scheduleNavigation.test.ts`(순서, 되돌리기, 저장 시 단계 기록 정리, 드래그 기준·화면 높이), `e2e/schedule-agenda.spec.ts`(상단/브라우저 뒤로, 선택창 닫힘, 드래그, 7일 높이·기존 동작). npm run test:unit/lint/build/diff check. 실기기 및 실제 로그인 E2E 가능 범위 별도 기록.
- 사용자가 코드·검수·main 커밋·푸시 승인. 운영 DB/환경변수/AI 한도·기존 고객/매물 폼 정책 변경 없음.
- 검증: 단위 테스트 1552/1552 통과(최초 병렬 검수에서 기존 알림 배지 타이밍 1건 실패, 단독 60/60 및 전체 재실행 통과), lint 오류 0(기존 경고 13), production build 및 diff check 통과. Playwright 일정 테스트 5개 목록 확인. 격리 인증 DB 및 브라우저 실행 환경 부재로 실기기/E2E는 미실행.

---

# PLAN — 2026-12-13 일정 단일 날짜→시간 선택 통합 (구현·코드 검증 완료)

## SCHEDULE-DATE-TIME
- 목표: 일정 6종 직접 등록·수정 및 기존 고객 상세/레거시 방문 동선 등록의 날짜/시간 두 입력칸을 방문일시 또는 일정일시 한 줄로 통합. 고객 등록에서 쓰는 달력 `DatePicker` 및 현 시간 휠 `TimePicker` 디자인/코드 재사용.
- 대상: `src/components/DatePicker.tsx`(일정용 외부 제어/숨은 트리거/날짜 단일 즉시 선택/현재 월 표시만 신규 opt-in), `src/components/TimePicker.tsx`(일정용 외부 제어/숨은 트리거/날짜 헤더·뒤로/정오 허용 및 분 옵션), 신규 `src/components/ScheduleDateTimePicker.tsx`(날짜→시간 순차 상태), `src/lib/scheduleAgenda.ts`(일시 표기 및 선택 흐름), `src/components/ScheduleAgendaComposer.tsx`, `src/app/schedules/new/page.tsx`, `src/app/schedules/[id]/page.tsx`.
- 동작: 입력칸 탭→단일 달력 하단 시트(월·일, 요일, 전월/다음달; 기간·단일 체크 없음). 날짜를 누르면 추가 확인 없이 달력 닫고 시간 휠 표시. 시간 선택하기 후에만 날짜와 시간을 함께 draft에 반영(취소/바깥 클릭/Escape는 이전 값 유지). 시간창 뒤로 버튼으로 달력 재선택. 연도는 현재 연도일 때 달력에서 생략, 연도 넘어가는 달력 제목에는 연도 표기해 혼동 방지. 입력칸은 월·일·요일·오전/오후 시:분만 표시, 내부는 ISO YYYY-MM-DD와 HH:mm 유지. 기존 날짜가 과거인 수정은 해당 날짜 선택 가능, 신규는 고객 달력과 동일하게 오늘 이후; 제한된 1년 선택을 강제하지 않는다.
- 새 일정 시간은 기존 native time과 동일하게 00:00~23:59 및 정오·1분 정밀도 유지. 기존 레거시 방문 동선의 08~23시, 정오 제외, 10분 단위 정책은 기존 동선·도착시간 산정과의 호환을 위해 유지. 기존 종료시간/고객·매물·공유·중복·채팅·알림·DB·공휴일 기능은 변경 금지. 새 날짜/시간 확정 전 기존 값 또는 동선 시각 변경 금지; 레거시 확정 시 기존 applyVisitTimeToArriveTimes 연결 유지. 고객/매물의 DatePicker/DateRangePicker/TimePicker 기본 동작·기간 모드/기존 시간 정책 유지.
- 테스트: `src/lib/scheduleAgenda.test.ts` (연말·연초/정오·자정/정확한 분·취소/확정 상태), `e2e/schedule-agenda.spec.ts`, `e2e/formHelpers.ts`, 기존 `e2e/schedule-create.spec.ts` 테스트를 통합 UI에 맞춘다. 달력에서 즉시 시간창, 뒤로/취소 시 기존 값 유지, 수정 시 기존 날짜/시간 보존, 기존 등록 회귀, npm run test:unit / lint / build / git diff --check. E2E·실기기 검수 가능 범위 별도 명시.
- 사용자 구현·검수·main 커밋 푸시 승인 완료. 운영 DB·환경변수 변경 없음.
- 검증 결과: 단위 테스트 1548/1548 통과, lint 오류 0(기존 경고 13), production build 및 diff check 통과. Playwright 6개 관련 테스트 목록 확인, 격리 인증 DB/브라우저 실행 환경 부재로 실제 E2E·모바일 휠 동작 검수 미실시.

---

# PLAN — 2026-12-13 일정 등록 UX 간소화 및 시안 보완 (사용자 승인, 구현 및 코드 검증)

## SCHEDULE-REGISTRATION-REFINE
### ① 작업 개요
- 현 main `e9a9664`의 일정 리스트(월별/날짜 블록/공휴일/시간 묶음)는 보존하면서 직접·대화 등록 화면을 간결하게 재설계한다.
- 기존 논의에서 누락된 컬러 유형 아이콘 및 컬러 중복 일정 점, 유형별 최소 입력칸, 읽는 메시지 자체의 명확한 중지 버튼을 복원한다. 사용자 승인에 따라 아래 1~5번을 구현하고 검증한다.

### ②~③ 수정 대상 및 구체적 변경
1. `src/components/ScheduleAgendaComposer.tsx`, 신규 `src/components/ScheduleIcons.tsx`: 입력 방식의 분기는 기존 구현(`mode=method/kind/direct/chat`, `beginChat`/ `beginKind`)을 보존한다.
   - 일정 리스트의 '+ 일정 만들기' → 첫 화면에는 '직접 입력'(펜 아이콘), '대화로 입력'(마이크 아이콘) 두 선택지만 표시. 이 화면에 6가지 일정 유형을 동시에 노출하지 않는다. 배경 흰색, 짧은 행, 우측 화살표.
   - 직접 입력만 독립된 6종 유형 선택 화면으로 이동(`method→kind→direct`). 흰색 카드, 좌측 번호+컬러 선형 아이콘(고객 파랑, 계약 보라, 잔금 주황, 입주 청록, 임장 진파랑, 기타 회청색), 유형 이름, 우측 화살표. 유형 선택 후 해당 유형 입력 폼.
   - 대화로 입력은 유형 선택 페이지나 별도 마이크 모달로 이동하지 않고 즉시 채팅 화면으로 이동(`method→chat`). 채팅 안에서 첫 질문 '어떤 일정을 등록할까요?'와 1~6번 보기를 표시하고, 번호/텍스트/음성/보기 터치로 선택. 마이크 버튼은 채팅 입력창에 두고 허용 후 음성을 문자로 변환하여 채팅 메시지로 자동 전송(현 동작 유지). 타입 선택만으로 마이크 자동 시작하지 않음.
2. `src/components/ScheduleAgendaComposer.tsx`, `src/lib/scheduleAgenda.ts`, `src/lib/types.ts`, `src/components/ScheduleAgendaDetail.tsx`: 직접 입력 화면은 기존 종류 선택 이후 진입, 별도 반복 제목·과도한 여백/칸 제거, 날짜/시간 한 행, 고객/매물 찾아오기 버튼을 해당 입력 칸 안에 배치, 한 개 저장 버튼. 제목은 종류명 기본값, 기타일정은 입력한 업무명 그대로. 표시용 내용은 고객명·주소/자유 내용으로 구성. 기존 상세/수정의 숨겨진 값은 변경하지 않으면 보존한다.
   - 고객 방문: 방문일자/시간, 고객명 직접 입력 또는 기존 고객 검색/선택. '방문 매물 스케줄 만들기'는 선택이며, 기존 등록 매물 선택 및 동선·현장 네비를 연결, 매물 없이 저장 후 나중에 추가 가능.
   - 계약서 작성/잔금: 날짜/시간, 고객명 또는 매물 주소 중 하나 이상, 필요하면 둘 다 입력 및 기존 리스트 검색. 공동중개 여부는 선택 체크박스(기본 해제), 별도 필수 질문·상대 정보 없음.
   - 입주: 날짜/시간, 고객명 또는 물건지 주소 중 하나 이상.
   - 임장: 날짜/시간과 주소만(직접 입력/매물 찾기), 고객 없음.
   - 기타: 날짜/시간, 업무명, 내용(자유 텍스트), 고객/매물 필수 아님. 내용은 입력한 원문 유지.
   - 신규 등록은 날짜/시간 필수. 방문 고객명·계약/잔금/입주 고객명 또는 주소·임장 주소·기타 업무명 필수; 내용/공동중개/매물 선택은 선택. 종료시각·이전 장소/메모는 기존 데이터에 값이 있는 경우 수정에서 보존하고 필요할 때만 추가 옵션으로 제공. 공동중개는 신규 optional `jointBrokerage?: boolean` JSON payload로 저장/재편집, 스키마 변경 없음. 기존 일정 원본·권한·공유 보존. 검색은 현재 인가된 고객/매물 캐시 사용, 외부 협업 매물 주소 노출 금지.
3. `src/components/ScheduleAgendaComposer.tsx`, `src/lib/scheduleAgenda.ts`, `src/app/api/schedule-ai/route.ts`: 대화는 채팅 화면 내부에서 유형 및 필요한 누락 항목만 자연스러운 단문으로 순서대로 질문, 날짜·시간/번호/저장/중복/공동중개 여부는 규칙 우선. 한 번에 충분한 문장은 다시 묻지 않음. 음성 인식 텍스트는 기존 채팅 메시지로 자동 전송, 명시적 저장 확인 전 DB 갱신 금지. AI 한도·기존 042·고객/매물 AI 정책 유지. 기타 내용 원문 보존. 공동중개는 선택 사항이므로 응답 없어도 저장 가능(필요한 경우 한 번만 확인).
4. `src/components/ScheduleAgendaComposer.tsx`: 구 중앙 88px 정지 오버레이/뒤 흐림 제거(이전 SCHEDULE-WORKFLOW 5번의 해당 UI 요구만 대체). 현재 읽고 있는 AI 말풍선 오른쪽 아래에 작은 '■ 읽기 중지' 버튼을 표시, 왼쪽에 작게 '읽어주는 중'. 현재 음성만 멈추고 입력/질문 단계 유지, 완료/중단 즉시 버튼 사라짐, 새 AI 답변 읽기 재활성 여부는 기존 상단 스피커 전체 음성 켜기/끄기 설정 유지. 접근 가능한 aria-label, 터치 목표 확보. 상단은 작은 스피커 토글만 유지, 별도 원형 정지 버튼/배경 차단 없음. 기존 음성 미지원 대체 텍스트·권한 동의·unmount cleanup 보존.
5. `src/app/navi/page.tsx`, `src/lib/scheduleAgenda.ts` 및 필요 시 `src/components/ScheduleAgendaDetail.tsx`: 기존 검은 점을 SCHEDULE_COLOR 기반 채색 원으로 변경. 같은 날짜·시작시간에는 시간 한 번, 각 항목 왼쪽 색 점+일정명/고객명·주소, 각 항목별 우측 작은 화살표(기존 스와이프/전화/팀공유 유지). 시간대 간 얇은 구분선만 3px. 동일 종류에도 점 표시, 독립 ID/수정/완료 보존. 직접·대화 중복 경고도 날짜/시간과 기존 항목 색 점으로 짧게 표시, 시간 변경/합치기 두 선택만. 합칠 경우에도 명시적 저장 확인. 완료/복구, 월별 정렬·오늘~7일·공휴일·상단바 모두 보존.

### ④ 범위 제한
- 기존 운영 041/042 DB/환경변수/AI 공급자 및 한도/공휴일 API/고객·매물 등록 및 협업 공개 정책 변경 금지. 신규 DB 마이그레이션 불필요. 이번 작업의 코드 구현 및 main 커밋·푸시는 사용자 승인 완료. 운영 DB·환경 설정은 변경하지 않는다. 이미 저장된 일정의 장소·메모·동선·종료시간을 삭제하지 않는다. 기존 `/schedules/new?legacy=1` 및 고객 상세 preset 레거시 방문 동선 흐름 유지.

### ⑤ 검증 계획
- `src/lib/scheduleAgenda.test.ts`: 유형별 최소 필수 값, optional 공동중개와 기존 payload 호환, 기타 원문, 동시간 그룹·중복, 고객/매물 검색·기존 상세 수정 데이터 보존.
- `e2e/schedule-agenda.spec.ts` (및 기존 `e2e/schedule-create.spec.ts`): 첫 화면 두 입력 방식만 노출, 직접 입력만 독립 유형 화면, 대화 선택 즉시 채팅으로 이동/채팅 내 6종 번호 보기/마이크 자동 전송, 직접/대화 6종/기존 고객 및 매물 선택/직접 입력/취소 재진입, 음성 읽기 중지·완료 시 UI, 중복의 시간 변경·합치기, 저장 여부 확인, 색 점 + 개별 카드 행동, 320/390/430px 입력 잘림/키보드/스크롤. 로그인 DB 없는 경우 검증 대기 표기. npm run test:unit, npm run lint, npm run build, git diff --check. 실기기 마이크/TTS·배포 확인 별도.
- 구현 범위 1~5번. 필수/선택 사항은 상기 승인된 시안 기준.
- 최종 검증: 단위 1546/1546, lint 오류 0(기존 경고 13), 프로덕션 build, diff check 통과. E2E 6개 테스트 목록 확인(격리 인증 DB 및 실행 가능한 브라우저 부재로 실행하지 않음), 실제 모바일 마이크·TTS 검증은 남음. 신규 DB 마이그레이션/환경 설정/외부 유료 AI 호출 없음.

---

# PLAN.md — 2026-12-13 부동산 업무 일정관리 확장 (사용자 승인, 작업 착수)

## SCHEDULE-WORKFLOW — 통합 계획 (소스 구현·단위/lint/build 검증 완료, 운영 DB 및 실기기 대기)
1. 기존 /navi·/schedules/new·/schedules/[id]·Schedule payload·RLS/공유·네비 연결 직접 확인. DB 일정 payload에 선택적 종류/endTime/location/notes를 추가, 기존 방문 일정은 레거시 호환. 새 잔금·입주 등은 임의 시간 경과로 완료하지 않음. 합치기는 같은 시간 카드에 점 목록으로 표시하되 원본 일정 ID/권한/개별 수정·완료 보존.
2. 하단 ‘네비’ → ‘일정’, /navi URL 및 기존 알림 링크 보존. 일정리스트는 고객·매물처럼 safe-area+12/검색 간격 4, 상단 + 일정 만들기, 검색 및 7일(한국 오늘~+6), 그 이후 시간순 아래, 지난 미완료/완료 분리. 기존 팀공유/알림/삭제/종료/복구 유지.
3. /schedules/new 기본은 직접 입력/대화 입력 → 6종 고객 방문일정·계약서 작성·잔금일정·입주일정·임장일정·기타일정. 직접 입력은 날짜·시간 필수, 종료 선택, 고객·매물·장소·메모 선택; 기타 제목 원문 유지. 기존 고객 상세의 preset/상세 동선 입력 보존, 새 일정은 매물 없이 저장 후 등록 매물 추가 및 현장 네비 가능. /schedules/[id] 신규 종류 상세·수정·삭제·팀공유·완료/복구.
4. 일정 중복: 저장/수정 전 현재 인가된 목록 확인, 동일 일시·명시된 시간대 겹침 체크. compact 직접 확인: 날짜와 기존 일정 행 간격 0~2px, 시간 변경/합치기만. 동일 시작은 한 카드에 ● 줄 단위, 다른 시간대는 실제 시각 보존. 새로운 일정으로 저장(기존 원본 수정/삭제 없음). 팀원 원본 권한 유지.
5. 대화 입력은 별도 채팅창, 13~14px, AI 자연스러운 짧은 문장/타이핑 효과, 번호/선택 터치·키보드·마이크. 날짜/시간/종류/저장/중복은 자체 처리; 복잡한 문장만 일정 전용 AI. 명시적 저장 확정 전 DB 변경 금지. 음성 읽기 중 화면 가운데 큰 반투명 정지 버튼 및 뒤 채팅 흐릿하게 유지, 읽기 중지/완료 시 오버레이 제거, 입력 진행 유지, 음성 미지원은 텍스트.
6. AI: 개인 월 150, 분 5/시간 10, 일·주 제한 없음, KST 월초 초기화, 전체 일정 AI 월 60,000원 예산(추정 환율/토큰보수 예약 및 실제 사용 정산; 기타 서비스 비용 미포함), 실제 공급자 자격 확인. 원자적 영속 DB quota RPC 신규 042 이후, 운영 적용 별도 승인. 미적용/실패/한도 초과 시 fail-closed, 직접 입력으로 초안 인계. 기존 고객·매물 AI/음성 규칙 변경 금지, AI에 기존 목록/연락처/원문 로그 보내지 않음.
7. 로그인 일반 경로 공용 오늘의 일정: KST 오전 9시 이후 실제 접속/사용 중 표시, 일정 없음 미표시, 닫기 세션 단위·오늘 하루 안 보기 계정/날짜 단위, 기존 앱 내부 알림 스택/푸시 보존.
8. 검증: 신규 일정 분류/날짜/그룹·충돌·음성 상태·quota 동시성/실패·9시 안내 단위, 기존 E2E 경로 회귀; lint/build/unit 및 가능한 격리 검증. 운영 DB·환경변수·배포/커밋·푸시 별도 승인 필요. 이전 기능 게이트 유지.


### 구현 파일 및 검증 결과
- 목록/공통 UI: `src/app/navi/page.tsx`, `src/app/page.tsx`, `src/components/{ListPageHeader,BottomTabBar,AppShell,DailyAgendaPrompt}.tsx`.
- 등록/상세: `src/app/schedules/{new,[id]}/page.tsx`, `src/components/{ScheduleAgendaComposer,ScheduleAgendaDetail,LegacyScheduleConflict}.tsx`.
- 정책·저장: `src/lib/{scheduleAgenda,scheduleAiPolicy,types,date,contractAutoComplete,teamActionGuard,storage,stickySavePath}.ts`, `src/app/api/schedule-ai/route.ts`, `supabase/migrations/042_schedule_ai_quota.sql`.
- 테스트: `src/lib/scheduleAgenda.test.ts`, `src/lib/stickySavePath.test.ts`, `e2e/{schedule-agenda,schedule-create}.spec.ts`. 최종 전체 unit 1540/1540, lint 오류 0(기존 경고 13), build 통과. 격리 E2E DB가 없어 4개 E2E 테스트 목록 확인만 수행. 실제 음성·네비·DB quota 동시성 검증 및 운영 마이그레이션 별도.
- AI는 DeepSeek 기존 설정만 사용; GPT API 크레딧 활성화 확인 및 운영 설정 승인 전 공급자 변경 없음. 마이그레이션 미적용 시 외부 API 호출하지 않고 직접 입력으로 안전하게 전환.

# PLAN.md — 2026-12-13 네비 앱 선택창 간결화 및 마지막 앱 기본 선택

## NAVI-CHOOSER — 사용자 승인, 구현 및 코드 검증 완료 (실기기 대기)
### ① 목표
- 승인 최종 시안: 하단 시트 제목 ‘네비 앱 선택’, 바로 아래 11px 주황 ‘미설치 앱은 다운로드 후 이용해 주세요.’, 앱 아이콘 36px·이름·선택 표시, 흰색/선택 시 하늘색 카드, 행 간격 3px, 하단 취소/연결하기. 항상 이 앱으로 열기 체크박스는 제거.
- 항상 앱을 직접 선택할 수 있게 한다. 마지막 연결 시도한 지원 앱만 다음 기본 선택으로 기억하되 자동 실행 금지. 앱 미설치/실패 시 재선택 가능.
### ②~③ 대상 및 구현
- `src/components/NaviAppModal.tsx`: 시트 UI 변경. 기존 public/navi/*.png 배너의 실제 아이콘 영역만 CSS crop으로 사용(원본 파일·외부 이미지 다운로드 변경 없음), 텍스트 앱명 별도. 지원 3종(티맵/네이버 지도/카카오맵), 카카오내비 비활성 보존. 선택·취소·연결 버튼 44px 이상. 로컬 마지막 선택 읽기, 연결 버튼 연타 방지, 닫기/주소 변경/계정 전환 시 대기 요청 취소. 실행 예외 시 오류 표시 및 재선택.
- `src/lib/naviLastApp.ts` 신규: 기기 localStorage, 계정별 realty_u_ 접두어(기존 로그아웃 정리 규칙), 지원 앱만 저장. 없거나 잘못된 값/저장 불가/비로그인은 티맵 기본, 저장은 실제 딥링크 실행 요청 후(best effort). 브라우저는 설치 여부나 앱 실행 성공을 직접 확인할 수 없으므로 ‘마지막 연결 시도한 앱’으로 정의한다. 기존 profiles navi_preference 읽기/쓰기 없이 실행하고 설정 저장 실패가 연결을 차단하지 않게 한다.
- `src/lib/navi.ts`: NAVI_REMEMBER_ENABLED=false 유지. 기존 주소 변환, 딥링크, 앱 스킴/웹·스토어 자동 폴백 없음 유지. 네이버/카카오 도착지 좌표 조회의 취소·5초 제한 후 기존 주소검색 스킴 폴백. openNavi는 시도 여부 반환, 실제 성공 판정은 하지 않는다. 취소 후 늦은 요청이 다른 앱을 열지 않는다.
- `src/components/AddressLink.tsx`, `src/hooks/useNaviLaunch.ts`: 자동 실행 분기 제거, 항상 공용 선택창. `src/app/navi/[scheduleId]/page.tsx`: 구 항상사용 표시 및 초기화(DB 읽기·쓰기)를 제거하되 기존 일정 이동/네비 주소는 변경하지 않는다. 매물 목록·매칭·PropertyBrief 등 기존 호출부 유지.
### ④ 금지
- DB/API/스키마/환경·비밀키 수정 금지, 자동 실행 게이트 활성화 및 카카오내비 활성화 금지, 외부 앱의 설치/실행 성공을 임의 판정하지 않는다. 기존 권한·주소 처리·카드 디자인 변경 금지.
### ⑤ 검증
- 신규 `src/lib/navi.test.ts`와 `package.json` test:unit 목록: 계정별 기억·기본/손상값·저장 실패·취소/시간 제한/스킴/항상 선택/선택창 SSR. `e2e/property-list-design.spec.ts` 제목/선택/취소/재선택 및 실제 앱 호출 없이 기억 기능 검증, 제목 의존 E2E `e2e/team-member-edit-hide.spec.ts`, `e2e/alert-match-dismiss.spec.ts` 갱신. 전체 단위/lint/build, 가능한 격리 브라우저 확인. 실기기 외부 앱 연결/운영 배포 미검증은 구분. 작업보고서 작성 후 승인된 main 커밋·푸시.
- 검증: 전체 단위 1,535/1,535(신규 9건), lint 오류 0·기존 경고 13(기존 이미지 린트 경고 2건 제거), build 성공, 프로덕션 HTTP 응답 및 기존 아이콘 자산 로드 확인. Playwright 3개 스펙 9건 목록 확인. Chromium 바이너리 없음/격리 인증 DB 미확보로 실제 모바일 앱 연결 및 E2E 미실행. 상세 `docs/WORK_REPORTS/2026-12-13-navi-chooser.md`.

# PLAN.md — 2026-12-13 목록 헤더 및 내부 알림 상단 위치·순차 등장

## LIST-HEADER / INAPP-ALERT-TOP — 사용자 승인, 구현·코드 검증 완료 (실기기 검증 대기)

### ① 목표
- 고객/매물 목록에서만 뒤로가기 링크 제거. 상단바는 안전영역 아래 약 12px, 등록 버튼 44px 유지, 헤더와 검색창 간격 4px. 고객/매물 UI는 동일하게 동작하며 검색·카드·공유·필터·등록 흐름은 보존.
- 모든 일반 로그인 화면(홈/목록/상세/채팅/일정/내정보 등) 내부 알림을 화면 최상단 안전영역 +8px의 고정 오버레이로 통일. 기존 헤더 높이 측정/스크롤 관찰을 제거. 로그인·가입·관리자는 기존처럼 숨김.

### ②~③ 대상 및 구현
1. `src/components/ListPageHeader.tsx` 신규 공용 헤더: 기존 색, 제목, 건수, 44px 등록 링크 유지, 뒤로가기 없음, sticky top-0, safe-area+12px, mb-1. `src/app/{customers,properties}/page.tsx` 두 호출부 변경. `src/components/AppShell.tsx`는 두 목록 경로만 일반 상단 패딩 제외(안전영역 이중 적용 방지). 타 페이지의 PageHeader와 하단 탭바, 검색/필터/카드는 유지한다.
2. `src/components/AlertBanner.tsx` 및 `src/lib/inAppAlerts.ts`: 고정 top CSS, max 3장/대기 20건 유지. 첫 카드는 즉시, 동시에 대기한 후속 카드는 약 320ms 간격으로 하나씩 실제 마운트(애니메이션 시간차). 새 알림은 뒤에 합류. 대기 카드의 표시 이력·5초 타이머는 실제 표시 전 시작하지 않는다. 화면 이동 시 일반 경로의 활성 카드/자동 타이머를 유지. 숨김 경로·백그라운드에서는 신규 입장 중단, 백그라운드의 기존 카드 타이머도 중지, 표시 이력 기록은 실제 표시한 카드만. 닫기/스와이프/클릭/기존 출력·개인정보 규칙·계정 분리 보존. 기존 5초 맨 위 자동 종료, 220ms 위로 사라짐 및 행 접힘은 그대로 사용. 시간차는 접근성 움직임 감소 환경에서도 순서만 유지.
3. `src/app/globals.css`의 기존 입장·퇴장 CSS 점검. 헤더와 무관한 고정 오버레이는 본문을 밀지 않으며 알림 표시 중 상단 버튼 일부를 일시적으로 덮을 수 있다(사용자 승인 시안).
4. `src/lib/inAppAlerts.test.ts` 신규 순차 입장/최대 3장/타이머/미표시·숨김/정확한 ID 테스트, `src/lib/networkShare.test.ts` 또는 목록 공용 헤더 SSR/호출부 테스트. `e2e/{customer-list-design,property-list-design,inapp-alert-stack}.spec.ts`에 헤더/검색 간격, 홈과 다른 페이지 고정 위치, 시간차 및 기존 순차 종료/개별 종료 회귀 추가.

### ④ 금지
- 리스트 외 상세/등록 헤더 변경 금지. OS 푸시/읽음·미확인·매칭·공유·채팅 사건 소비·API·DB·비밀 파일 변경 금지. 기존 alert 표시 출처·문구·개인정보·계정 격리 보존. 승인 범위 외 조치 금지.

### ⑤ 검증
- 전체 단위/lint/build, 헤더 SSR·순차 표시 순수 함수/소스 검증, 320/390/430px 격리 브라우저 및 E2E 가능한 범위. 인증 DB/실기기/배포 미검증은 명시한다. 사용자 승인에 따라 main 커밋·푸시 및 원격 파일 일치 확인. docs/WORK_REPORTS에 보고서 작성.
- 결과: 단위 1,526/1,526(신규 6건), lint 오류 0·기존 경고 15, build 성공. Next 프로덕션 서버 주요 화면 HTTP 200. 3개 Playwright 스펙 10건 등록 확인. Chromium 실행 바이너리 없음 및 격리 인증 DB 미확보로 실제 모바일 픽셀/제스처/애니메이션 검증 미실시. 상세 `docs/WORK_REPORTS/2026-12-13-list-header-alert-top.md`.

# PLAN.md — 2026-12-13 매물리스트 고객리스트 동일 UX 개편

## DESIGN-PROPERTY-LIST-PARITY — 사용자 승인 · 구현 및 Codex 검증 완료 (실기기/E2E 대기)

### ① 작업 개요
- 최신 원격 main(c2cfff8) 기준 `src/app/customers/page.tsx`와 `src/app/properties/page.tsx` 및 직접 호출부를 비교했다. 고객은 하늘색 배경·상단 고정 헤더·우측 등록·거래종류 및 4개 공유 필터, 매물은 회색 배경·일반 헤더·하단 고정 등록·공유중/비공유 2탭 및 세부 드롭다운이다.
- 매물 목록의 화면 구조와 필터 조작을 고객 목록과 동일하게 한다. 매물 고유 정보, 안전한 연락처 확인·네비, 동일 호실 묶음, 매칭·공유·알림·스와이프 권한은 유지한다.

### ② 수정/생성 파일과 ③ 구체적 변경 순서

**A. 상단 UI와 하단 여백**
- `src/app/properties/page.tsx`: 고객과 같은 배경(#E0F2FE→#F8FAFC), 투명 sticky header, safe-area, data-alert-anchor, 좌측 홈 뒤로가기·제목 ‘매물리스트’·총 N건·우측 ‘+ 매물 등록’ 링크(/properties/new), 글꼴/간격/색상 동일 적용. 기존 PageHeader 및 목록 하단 StickyActionBar 제거(등록 화면 자체의 등록하기 버튼은 유지).
- 검색을 헤더 아래 전폭, 44px 높이/10px radius/sky 테두리로 적용. 주소·호실·단지명·유형·거래·입주일 기존 검색 범위 보존. 검색 아래 한 줄 [필터 ▾][전체 N][협업공유 N][팀공유 N][비공유 N]. 로딩·빈 목록·검색 결과 없음·필터 결과 없음/거래종류 초기화 UI를 고객과 같은 형태로 적용. 카드 간격 유지.
- `src/lib/stickySavePath.ts`에서 /properties 목록만 고정 CTA 추가 여백 대상에서 제외. `src/lib/stickySavePath.test.ts`에서 고객/매물 목록 false, 상세/일정 등의 기존 규칙 유지 확인.

**B. 필터 로직 공통화**
- `src/components/ListShareFilter.tsx` 신규: `src/app/customers/CustomerShareFilter.tsx`의 현재 디자인/순서/건수/aria-pressed를 그대로 공통화하고 그룹 aria-label을 prop으로 받는다. 기존 CustomerShareFilter는 래퍼로 유지해 고객 목록 UI/테스트를 변경하지 않는다. `src/components/DealTypeFilter.tsx` 및 `src/hooks/useDealTypeFilter.ts`는 그대로 매물에서도 재사용한다.
- `src/lib/networkShare.ts` 및 `src/hooks/useShareTab.ts`: 기존 고객 단일 필터의 정책(기본 all, network/team/private, 구 URL 호환, 다른 쿼리 보존, clearDeal 옵션)을 공용 API로 제공하고 기존 고객 이름은 호환 래퍼/alias로 유지한다. 기존 ShareView(shared/private)·ShareCategoryTabs·ShareFilterControl 및 다른 호출부 계약은 건드리지 않는다.
- `src/app/properties/page.tsx`: actions.view(권한·optimistic 변경 반영)에서 거래종류 필터를 먼저 적용. 공유별 건수는 거래종류 적용 후, 거래별 건수는 공유 필터 적용 후 검색 전 원본 ID 기준으로 계산. 전체=인가된 전체(진행+완료), 협업/팀=해당 공유 ON인 진행 건, 비공유=두 공유 OFF 진행+완료. 양쪽 공유 ON은 전체 한 번, 협업·팀 각각 한 번. 신규 고객 방식과 같은 URL dealType 및 shareTab/shareDetail, 기존 private/team/shared/both/completed 링크 호환. 공유와 거래 필터는 AND 조합.
- 진행 최신순/완료 최신순 및 완료 섹션은 전체·비공유 하단에만 유지. 신규 `src/lib/propertyListView.ts`에서 선택·알림 조건을 테스트 가능한 순수 함수로 만들고 기존 `src/lib/duplicateEntity.ts`의 buildPropertyListEntries로 전체·팀 필터에서 팀만 공유된 동일 호실 묶음 유지. 거래 필터를 묶음 생성 전에 적용해 월세 필터에서 전세 구성원이 노출되지 않도록 한다. 협업 ON 원본은 개별, 비공유·협업 화면은 묶지 않는다. 기존 묶음 검색(구성원 하나라도 검색어에 맞으면 거래 필터를 통과한 같은 묶음 표시)은 유지. 숫자는 카드 수가 아니라 등록 원본 건수로 표시하되 묶음 자체에는 기존 등록 n건 배지를 보존.
- `src/app/properties/new/page.tsx`: 고객 신규 등록과 동일한 복귀 정책(비공유 저장→비공유, 공유 저장→전체)을 명시적 공통 href API로 연결한다. 신규 등록 파싱·저장·취소 로직은 수정하지 않는다.
- `src/app/properties/page.tsx`의 ListScrollShareTarget/알림 노출: 현재 공유 필터에 대상이 있으면 유지, 아니면 전체. 거래 필터가 대상 제외 시 해제, 검색에 가려지면 검색만 해제. 공유/거래를 동시에 바꿔야 하면 한 번의 URL 갱신. 묶음 내 모든 ID 앵커 유지. 접근 불가 대상 노출 금지, 열기 전 읽음 처리 금지. 계약완료·공유해제 안내 문구는 실제 전체/비공유 필터 동작에 맞춘다.

**C. 매물 고유 카드 유지**
- `src/components/PropertyListCard.tsx`, `src/components/PropertyListAddress.tsx`, `src/components/PropertyListPhoneButton.tsx`, `src/components/TeamPropertyGroupCard.tsx`는 보존 대상. 이미 고객과 같은 68px 거래유형 블록, 오른쪽 본문·금액, 상단 매칭/공유 배지 스타일을 쓰므로 재설계하지 않는다. 주소/건물명/동호수 완전 표기와 너비에 맞춘 네비·전화 배치, 다중 연락처 선택·공유 연락처 재확인, 동일 호실 등록건 선택을 유지한다. 배경 변화로 배지 주변 대비/가독성에 문제가 확인될 경우 목록 variant의 배경 연결만 최소 보정.
- 거래종류/공유 필터/검색으로 인해 서버 요청·매칭 계산을 추가하지 않는다. 기존 usePropertyMatchCounts, 공유/삭제 권한, 스와이프·숨김·완료/복원, 실패 rollback 유지.

### ④ 범위 금지
- 고객 목록의 시각·동작 변경 금지. 매물 상세/매칭/협업 주소 공개 정책·채팅·등록 단계 변경 금지. DB·API·비밀 파일·운영 설정·기능 게이트 변경 금지. 외부 풀이나 비공유 타인의 원본을 추가 조회하지 않는다.
- 사용자 후속 지시로 구현·검증·main 커밋/푸시 승인 완료. 기존 계획과 상충하는 매물 2탭 유지 제한은 매물 목록 범위에서만 대체한다.

### ⑤ 검증 기준
- `src/lib/networkShare.test.ts`: 기존 properties 2탭 소스 연결 계약을 양쪽 단일 필터로 갱신, 기존 고객 및 구 링크 정책 회귀 보존. `src/lib/listDealFilter.test.ts`, `src/lib/duplicateEntity.test.ts`: 거래별 공유 건수, 양쪽 공유 중복, 완료 위치, 같은 호실 내 서로 다른 거래/검색/알림 대상, 묶음 원본 정확성 테스트 추가. `src/lib/stickySavePath.test.ts`: 목록만 추가 여백 제거.
- `e2e/property-list-design.spec.ts`: 기본 전체, 상단 등록 링크 1개, 구 링크·필터 전환/검색·건수·빈 화면·완료 구역; 320/390/430px 긴 주소/단지/동호수, 등록·필터 버튼 잘림 없음, 스크롤/안전영역/알림 오버레이. 기존 전화/네비/금액/매칭/스와이프 및 동일 호실 선택 유지. `e2e/customer-list-design.spec.ts`, `e2e/team-share-visible.spec.ts`, `e2e/team-share-toggle.spec.ts`, `e2e/alert-team-share-badge.spec.ts`, `e2e/property-save.spec.ts`, `e2e/empty-account.spec.ts` 관련 회귀.
- npm run test:unit, npm run lint, npm run build, 격리 브라우저/E2E. 실제 인증 DB/실기기 사용 가능 범위 및 미검증 항목 구분, 운영 DB 사용 금지. 결과 보고서 docs/WORK_REPORTS에 기록.
- 검증 결과: 전체 단위 1,520/1,520(신규 8건 포함), 고객/매물 공통 필터 SSR 마크업 동일 확인, lint 오류 0·기존 경고 15, build 성공, 실제 프로덕션 서버 /properties·/customers HTTP 200. E2E 9개 파일 16건 등록 확인, Chromium 실행 파일 및 격리 인증 DB 미확보로 실화면 실행 미검증. 상세: `docs/WORK_REPORTS/2026-12-13-property-list-parity.md`.

# PLAN.md — 2026-12-13 고객 등록 메시지·사진 재입력 확인 화면 복구

## 신규 작업 — 메시지·사진 재입력 및 취소 후 상태 초기화

- **목표:** 고객 등록에서 첫 메시지 반영 → 확인 → 중도 취소/기기 뒤로가기 → 새 메시지 반영 시 매번 새 확인 화면을 표시한다. 사진 입력 및 메시지↔사진 전환, 공용 매물 등록도 같은 경로를 검증한다.
- **원인 후보:** `useModalBackClose`의 성공 후 history.back()과 `RegistrationStepper`의 확인 화면 history.pushState()가 경합한다. 사진 선택기는 단계 전환 후 다시 마운트될 때 이전 requestId로 파일 선택을 재호출한다. 초안 초기화 시 요청 nonce를 재사용하지 않는다.
- **변경:** `src/lib/registrationHistory.ts` 및 `src/hooks/useModalBackClose.ts` — 단계형 성공 시 모달 기록을 확인 화면 기록으로 인계(추가 pop 없음). `src/hooks/useIntakeApply.tsx` — 성공 반영과 모달 기록 인계를 한 흐름으로 처리, 사진 picker를 단계에 독립된 위치로 옮겨 재마운트 방지. `src/components/RegistrationStepper.tsx` — 인계 기록 재사용. `src/components/{Customer,Property}RegistrationFlow.tsx` — 단계형 인계 명시, 초안/일회성 상태 정리 및 요청 시퀀스 단조 증가 유지.
- **검증:** `src/lib/registrationHistory.test.ts`에서 기록 인계·재입력 4건 및 실제 공용 파서·OCR 정규화 경로 검증, 전체 1,512/1,512 단위 통과. lint 오류 0·경고 15, build 성공. `e2e/register-choice-ui.spec.ts`에 OCR Worker 결과를 고정한 파일 선택/취소/뒤로가기/재입력 회귀 추가(Playwright 목록 확인). Chromium 실행 파일 부재 및 격리 인증 DB 미확보로 기존 앱 증상 재현·수정 후 실제 UI E2E·실기기/OCR 엔진 검증은 미실행. 전체 tsc 별도 실행은 기존 테스트 파일 타입 오류로 실패했으며 새 변경 파일 오류는 없었다. 상세: `docs/WORK_REPORTS/2026-12-13-intake-reentry.md`.
- **금지:** DB·비밀 파일·파서 규칙·매칭·등록 디자인·기능 게이트 변경 금지. 사용자 승인으로 검증 후 main 커밋·푸시한다.

# PLAN.md — 14 직접 입력 취소 및 입력 방법 복귀

## 14 — 2026-12-12 직접 입력 취소 및 입력 방법 복귀 (Codex 구현·로컬 검증 완료, 앱 E2E·실기기 대기)

- 고객·매물 공용 직접 입력에서 취소하면 목록이 아닌 입력 방법 선택 화면으로 복귀한다. 첫 카드 이전 비활성, 카드 아래 이전/다음·취소 배치(대화 입력과 동일한 원칙). 작성값 폐기 전 확인, 계속 입력 시 값 유지. 확인 행 수정 취소는 원래 확인 화면으로 복귀.
- `src/components/RegistrationStepper.tsx`: 단계/확인 취소와 선택 화면에서의 등록 종료를 분리하고 직접 입력 클릭 시 기록을 동기적으로 추가한다. 기록 정리는 현재 표식이 있을 때만 수행한다. 기존 모달·저장 경로 보존.
- `src/components/{Customer,Property}RegistrationFlow.tsx`: 헤더 취소 요청을 스테퍼에 전달하고 선택 화면에서만 기존 종료 경로를 사용한다. `src/components/ui/PageHeader.tsx` 및 두 신규 등록 page.tsx: 다른 화면은 그대로 두고 등록 헤더에 ‘취소’ 표시.
- `e2e/register-choice-ui.spec.ts`: 입력 방법→직접 입력→취소/계속 입력·기기 뒤로가기·재진입 회귀. 단위 테스트, lint, build, 격리 브라우저 검증 및 미검증 범위 보고.
- 비밀 파일·DB·운영 설정·대화 파싱·매칭·기능 게이트 변경 금지. 사용자가 검증 후 main 커밋·푸시를 별도 승인했다.
- 검증: 단위 1,437/1,437, lint 오류 0/기존 경고 16, build 성공. 실제 Next 라우터와 공용 스테퍼를 연결한 격리 Chromium 320/390/430px 통과. 운영 DB·실기기·인증된 전체 앱 E2E 미검증. 상세: `docs/WORK_REPORTS/2026-12-12-plan14-registration-cancel.md`.
- **14번 UI 정정 — 사용자 재지시 우선:** 기존 입력 카드·질문·제목·이전/다음 배치 및 입력 방법 선택 화면은 그대로. 직접 입력/공용 확인 화면 상단의 뒤로가기·취소 중복을 제거하고 카드 아래의 취소 하나만 대화 입력과 같은 Button secondary/fullWidth/고객 52px·매물 44px 스타일로 유지한다. 입력 방법 화면에서만 기존 뒤로가기 화살표를 표시. 취소 복귀·초안 확인·기기 기록 처리와 나머지 기능은 유지. 검증 후 main 커밋·푸시는 사용자 승인.

## 13 — 2026-12-12 Claude 모바일 작성 · 11·12 통합 실행 순서

> **진행 기록(2026-12-12)** 사용자 전체 승인 → 6단계 모두 구현·단위 테스트 완료, 사용자 지시로 main에 푸시(1744662..15c663b; 12-a 1555857 · 12-b 8abd286 · 11-a ad66882 · 11-b eb9cb6e · 11-c 3ad8fd7 · 12-c 84a5a85). **lint·build·E2E 미실행 — Codex 공식 검증 대기.** 검증 명령·확인 항목은 `docs/WORK_REPORTS/2026-12-12-plan13-11-12.md`의 ‘Codex 검증 요청’.

Codex 연결이 끊겨 Claude가 사용자 확정 사항으로 11·12번을 하나의 실행 순서로 정리했다. 아래 12번·11번 본문이 각 단계의 상세 범위이며, 이 절의 확정 사항이 본문과 다르면 이 절을 우선한다. 뒤로가기 변경은 1744662로 커밋·푸시 완료되어 보존 대상에서 제외한다.

### 13-0 사용자 확정 사항

1. **카드 구성** 연락처 → 거래종류 → 매물유형(방·화장실·평형) → 금액 → 희망지역 → 입주일 → 조건 → 메모의 8장 유지. 연락처·매물유형·조건 카드는 항목별로 쪼개지 않는다(현행 유지).
2. **자동 이동 제거** 신규 고객 카드는 말하고 결과를 확인한 뒤 ‘다음’을 눌러야 넘어간다(12-a). 매물 대화는 기존 그대로.
3. **버튼 위치(12-a 본문의 Modal footer·하단 고정 안 대체)** 현재 앱 화면 디자인을 유지하고 조작부를 카드 바로 아래에 붙인다. 순서: 카드 → `TALK_STOP_HINT`(‘녹화버튼을 눌러 대화를 이어가세요.’) → 3열 [‹이전 | 말하기/다시 말하기(빨강) | 다음›] → 전폭 [취소]. 하단 고정·중복 fixed·빈 하단 여백을 만들지 않는다. 기존 제목·설명·주황 ‘수정 팁’ 문구, 카드 상단 ‘n/8’, 질문 제목, 현재 항목의 파란 테두리, 미입력 placeholder(‘마이크 버튼을 눌러 말해 주세요.’, ‘예) 25평’ 등), 인식된 값의 초록 굵은 글씨, 첫 카드 ‘이전’ 비활성 표시를 유지한다. 12-a 본문의 새 안내 문장 추가는 하지 않는다. 버튼 높이 52px·터치 폭 44px 이상과 접근성 요구는 유지한다. 매물 대화 화면 배치는 바꾸지 않는다.
4. **금액** ‘3000에50’·‘3000에 50’·‘3천에 50’·‘1억에 100’과 ‘2억부터 3억까지’ 인식을 대화 카드와 메시지 입력에 함께 적용한다(12-b, 사진은 공용 파서로 따라감).
5. **평형 숫자만(12-b 추가)** 고객 대화 카드의 평형(usableArea) 답에서만 단위 없는 숫자 ‘25’·‘25.5’를 평으로 인식한다. 현재 `src/lib/landArea.ts`의 `parseIntakeAreaFromText`는 ‘평/평형/㎡’가 있어야 읽으므로 `src/lib/intakeSteps.ts`의 usableArea 단계 분기에서 해당 단계 단독 답일 때만 보완한다. ‘방 3 화장실 2’ 등 방·화장실 숫자, 함께 말한 체인 발화, 메시지·사진 반영에는 적용하지 않는다. 0 이하·비정상 값 무시. ‘이십오’ 같은 한글 숫자는 기존 숫자 인식 경로로 지원 가능한지 구현 때 확인해 보고한다. `src/lib/intakeSteps.test.ts`에 숫자만·소수·방화장실 오인 방지·기존 ‘25평’·‘25 평형’·‘82㎡’ 회귀를 추가한다.
6. **최종 확인 화면** 한 페이지 행 목록(12-c A안). 행을 누르면 눌림 효과 후 해당 수정 단계로 이동.
7. **주차(11번)** 매매 고객은 필수·선택 모두 제외하고 매칭에서도 무시. 월세·전세는 현행 필수.

### 13-1 실행 순서

같은 파일을 겹쳐 고치는 단계가 있어 아래 순서로 한 단계씩 진행한다.

| 순서 | 단계 | 이유 |
| --- | --- | --- |
| 1 | 12-a 수동 다음·카드 아래 조작부 | `IntakeTalkModal.tsx`·`customerTalkCards.ts`의 자동 이동을 먼저 걷어내야 11-b의 카드 재계산이 단순해진다 |
| 2 | 12-b 금액 ‘에’ 구문·범위 + 평형 숫자만 | `intakeParse.ts`·`intakeSteps.ts` 파서를 먼저 고치고 11-b에서 주차 필터만 얹는다 |
| 3 | 11-a 매매 주차 조건·검증·저장·수정 폼 | `registrationReview.ts` 행 변경이 12-c 확인 화면 행에 반영되도록 12-c 전에 둔다 |
| 4 | 11-b 매매 주차 대화·메시지·사진 반영 | 1·2단계 결과 위에서 주차만 제외 |
| 5 | 11-c 매매 주차 매칭·표시 | 등록 경로 완료 후 매칭·표시 |
| 6 | 12-c 공용 최종 확인 행 목록 | 행 구성이 확정된 뒤 화면을 바꾼다 |

### 13-2 검증·진행 방식 (Codex 연결 복구 전 임시)

- 구현과 테스트 코드 작성은 Claude가 한 단계씩 한다. 이 클라우드 환경에는 `node_modules`가 없고 패키지 설치가 막혀 있어 `npm run test:unit`·`lint`·`build`·E2E를 실행할 수 없다. 각 단계는 코드 검토로 1차 확인하고, 공식 검증은 PC·Codex 복구 후 일괄 실행한다. 미실행 항목은 단계 보고에 명시한다.
- 3번 버튼 배치는 PC 쪽 미커밋 작업(사진의 화면)과 겹칠 수 있다. PC에서 해당 변경을 커밋·푸시하면 그것을 기준으로 이어 가고, 없으면 사진 기준으로 다시 구현한다.
- 커밋·푸시는 단계별로 사용자 승인 후 브랜치에 한다. DB·마이그레이션·비밀 파일·게이트·운영 설정 변경 금지는 11·12 본문과 같다.

## 12 — 2026-12-12 모바일 중계 · 13번으로 통합해 구현 완료(검증 대기)

신규 고객이 카드별 인식값을 직접 확인하고 이동하도록 하고 월세 보증금·월액과 고객 금액 범위를 정확히 읽는다.
고객·매물의 최종 확인은 기존 행과 수정 경로를 유지하면서 좁은 화면에서 값과 누락을 빠르게 구분하게 한다.

12번 승인 시 12-a → 12-b → 12-c 순으로 Claude가 한 단계씩 구현·테스트 작성 후 Codex가 검증한다. 11번은 별도 승인 대기이며 12번에 포함하지 않는다. 10번 순서와 9-c 입력 보존은 유지하고 고객 자동 진행에 한해 아래 계획이 과거 기록보다 우선한다.

### 12-a — 신규 고객만 수동 다음·하단 조작부

- **권고** 한 번 더 눌러야 하지만 오인식과 추가 발화를 같은 카드에서 확인할 수 있다. 녹화도 고객이 명시적으로 시작한다. 매물은 주소·지번 등 질문 흐름과 권한 허용 후 자동 듣기 동작이 달라 함께 바꾸면 현장 입력 속도와 기존 테스트에 영향을 준다. 버튼 순서·녹화/정지 표현은 맞추고 매물 대화 변경은 제외한다.
- 호출 확인용 `src/components/CustomerRegistrationFlow.tsx`·`src/components/PropertyRegistrationFlow.tsx` → `src/hooks/useIntakeApply.tsx` → `src/components/intakeLazy.tsx` → `src/components/IntakeTalkModal.tsx`. 두 신규 등록 모두 waitForNext가 true이므로 모달의 cardMode(신규 고객)로 한정한다. 연락처 → 거래종류 → 유형 → 금액 → 지역 → 입주일 → 조건 → 메모 및 유형별 생략 유지.
- 수정 `src/components/IntakeTalkModal.tsx`에서 applySteps의 tryCardAdvance 두 경로, 즉시·예약 이동과 메모 자동 확인 예약을 제거한다. 권한 granted 초기 시작과 activeIndex 변경 시 자동 듣기도 고객에서 차단한다. 같은 카드 내 하위 질문, 연속·분할 발화, 무음 정지·메모 확정, 지우기·다시 말하기, 이전 값 보존, 유형 전환 정리, 매물·기존 모드의 타이머는 유지한다. 이동·닫기 때 settleTake 등 기존 정리 경로로 최신 값 반영 후 늦은 인식·재시도와 연타로 인한 이중 이동을 막는다.
- goPrevious·handlePrimary·goNextCard 재사용. 첫 이전 비활성, 필수 누락은 customerTalkFirstBlockedCard로 차단·안내, 선택은 건너뛰기 허용. 마지막은 오른쪽 다음 자리에 ‘입력 내용 확인’을 두고 handleApply로 한 번만 확인 화면을 연다. 취소와 권한 거부·미지원 시 직접 입력 전환은 별도 유지한다. 자동 저장 금지.
- 모달 제목 바로 아래에 ‘녹화버튼을 눌러 말한 뒤, 내용을 확인하고 다음을 누르세요.’와 현재 질문을 먼저 보인다. 정지 시 `src/lib/talkSession.ts`의 TALK_STOP_HINT 원문과 재개 동작 유지. 기존 `src/components/ui/Modal.tsx`의 본문 스크롤·footer·safe-area 패딩을 그대로 사용한다. 이미 있는 3열을 이전 | 마이크(녹화·정지·다시 말하기) | 다음 순으로 높이 52px 이상, 터치 폭 44px 이상으로 키운다. 긴 실시간 텍스트로 버튼이 밀리지 않게 한다. 중복 fixed·하단 여백 금지. 상태별 접근 가능한 이름, 포커스 표시, 누락·정지 상태 알림과 키보드 조작을 제공한다.
- `src/lib/customerTalkCards.ts`에서 미사용 이동 결정 타입·HOLD_CARDS·customerTalkMoveDecision만 정리한다. `src/lib/customerTalkCards.test.ts`의 9-c·10-b 자동 진행 기대를 수동 이동 전제의 필수·선택·보존 검증으로 교체한다. `e2e/customer-talk-cards.spec.ts`의 자동 이동 시나리오를 변경해 권한 허용 후에도 직접 시작, 연락처·거래종류와 금액·지역·메모에서 최종 인식 후 2초 초과 대기해도 그대로, 한 번 탭 시 한 장, 이전·재녹화·미완료·마지막 빈 메모와 채운 메모·수동 전환·AI 요청 0건을 검증한다. `e2e/intake-talk-wizard.spec.ts` 매물 회귀 확인.

### 12-b — 고객 월세 ‘에’ 구문과 금액 범위

- **현재 확인** `src/lib/intakeSteps.ts`의 parseIntakeStepChain → parseIntakeStep → stepParseInput(기존 거래 문맥) → `src/lib/intakeParse.ts`의 parseIntakeText. `src/components/IntakeMessageModal.tsx` → useIntakeApply.applyIntakeText → `src/lib/intakeAiClient.ts`의 resolveIntakeWithAi도 전처리 후 같은 규칙을 먼저 쓰고 남은 내용에 조건부 AI 보완을 한다. 직접 입력 폼 숫자 칸과 메시지 입력은 별개다. 사진도 공용 파서를 사용한다.
- 기존 함수에 예시를 넣어 보니 월세 문맥에서 대화 단일 단계와 메시지 규칙 모두 ‘3000에50’·‘3000에 50’은 월액만 3000, ‘3천에 50’은 둘 다 누락, ‘1억에 100’은 보증금만 10000이다. 한 번에 말한 ‘2억부터 3억까지’는 전세 체인에서도 하한 20000만 남는다. 기존 분할 테스트와 별개의 결함이라 이번 수정에 포함한다.
- 수정 `src/lib/intakeParse.ts`에서 고객 금액 문맥을 parseMoneyManwon에 명시적으로 전달한다. 전화·날짜 마스킹 뒤 일반 월세 라벨 단일액 추출보다 먼저 완전한 두 금액을 읽고 천·억을 만원으로 변환한다. 월세 선택/명시 또는 고객 메시지 전체가 명백한 독립 금액 쌍인 경우만 허용한다. 전세·매매·토지·건물 우선, 매물 제외. ‘에’를 전역 치환하거나 twoPartSlash로 거래를 강제하지 않는다. ‘에서’, 지번, 날짜, 호수, 면적, 관리비, 불완전한 쌍을 제외하고 usedSpans로 양쪽 소비 범위를 기록해 중복 메모·다른 필드 오인을 막는다.
- 고객의 금액 단위가 명확한 ‘부터 …까지’는 기존 parseTildeMoneyRange와 같은 하한·상한으로 처리한다. 날짜 범위와 분리한다. `src/lib/intakeSteps.ts`에서 moneyConsumedEnd와 체인의 잔여 발화 처리도 확인·보완한다. 뒤 지역을 삼키거나 월액을 다음 필드로 넘기지 않는다. 기존 분할 병합 유지. 대화 AI 연결 및 메시지 AI 정책 변경 금지.
- 수정 `src/lib/intakeParse.test.ts`·`src/lib/intakeSteps.test.ts`에서 위 네 형식의 deposit/monthlyRent를 순서대로 3000/50, 3000/50, 3000/50, 10000/100으로 단언한다. 월세 선선택·명시, 단독 메시지, 전세·매매 동일 문자열에서 거래 유지와 월액 없음, 한 번/두 번 말한 전세 2억부터 3억까지와 2억~3억의 20000~30000, 매매 범위, 기존 3000/50·무보증·단일 금액·주소·전화·날짜·매물 및 금액 뒤 지역 체인 검증. `e2e/intake-message-parser.spec.ts`에 고객 메시지 반영, `e2e/customer-talk-cards.spec.ts`에 월세 카드 표시와 수동 다음을 추가한다. AI 응답 없이 두 값이 확인 행까지 유지되어야 한다.

### 12-c — 공용 최종 확인 화면

- **HTML 후보** 승인 후 신규 `docs/design-mockups/registration-review.html` 한 파일에 같은 가상 고객·매물 데이터로 A/B를 비교한다. A(권고)는 한 카드에 고정 폭 항목명 | 우측 값·상태 | 꺾쇠를 두고 얇은 구분선과 누락 건수를 쓴다. B는 같은 행을 기본 정보·거래 조건 등 짧은 구역으로 나눠 탐색은 쉽지만 세로 공간이 더 든다. 별도 선택이 없으면 A로 구현한다.
- 수정 `src/components/RegistrationStepper.tsx`의 review 렌더와 복귀 포커스에 한정한다. 두 RegistrationFlow의 rows·reviewRequest가 공용이라 고객·매물 직접/대화와 메시지·사진에서 같은 review에 도달하면 함께 적용된다. 입력 단계·데이터·검증·등록 로직은 유지한다. 현재도 행 버튼과 active:bg-gray-50, row.stepId 전환이 있다. 중복 핸들러 없이 누름 배경을 뚜렷이 하고 focus-visible과 장식용 꺾쇠를 제공한다.
- filled 값, required ‘입력 필요’, optional ‘미입력’, reselect 원값과 ‘다시 선택 필요’를 텍스트로 구별한다. 필수·재선택만 조치 건수에 합산한다. 행 전체 44px 이상, 일반 고객은 390×844 기본 글꼴·짧은 값에서 제목부터 등록까지 한눈에 보이게 한다. 긴 메모·주소·다항목 매물·확대는 값 생략 없이 줄바꿈과 한 페이지 세로 스크롤 허용. 등록·취소·saving 유지.
- 수정 `e2e/register-choice-ui.spec.ts`에서 두 종류 × 직접/대화 진입, 상태별 행 탭·Enter·Space → 해당 stepId → 수정 완료/취소 후 원행 스크롤·포커스, 조건 변경으로 행이 사라질 때 안전한 복귀, 시스템 뒤로가기와 중복 등록 방지를 검증한다. `src/lib/registrationFlow.test.ts` 기존 회귀도 확인한다.

### 공통 위험·완료 기준

- 기존 미커밋 뒤로가기 작업(두 등록 페이지·Flow, RegistrationStepper, Modal, registrationHistory 등)과 11번 계획 보존. 동시 편집 금지. 구현 전 관련 Next.js 로컬 가이드 확인. 비밀 파일·DB·마이그레이션·보안·게이트·운영 설정 변경, 커밋·푸시·배포 금지.
- 각 단계 관련 단위·브라우저 확인 후 Codex가 최종 `npm run test:unit`, `npm run lint`, `npm run build` 및 위 Playwright 시나리오를 격리 환경에서 검증한다. E2E 후 `npm run cleanup:e2e-users`, `npm run cleanup:test-data` 필수. 320/390/430px, 짧은 화면·200% 확대, 키보드 열림/닫힘 및 직접 입력 전환에서 조작부·포커스 가림과 가로 넘침이 없어야 한다. iOS/Android 실제 음성·키보드·하단 안전 영역·스크린리더 미실측은 별도 기록한다.

## 11 — 2026-12-12 모바일 중계 · 13번으로 통합해 구현 완료(검증 대기)

매매 고객은 모든 유형에서 주차 질문·선택·필수 검증·확인 표시를 제외하고 기존 주차값도 후보 판정과 순위에 사용하지 않는다.
월세·전세의 주차 필수 및 토지·건물의 기존 생략을 유지한다. 매물 정책과 저장 형식은 그대로 둔다.

활성 범위는 11-a → 11-b → 11-c다. 아래 10번은 본문 최종 재검증 통과 기록을 따른다. 각 단계 구현·테스트 작성은 Claude, 단계별 검증은 모바일 중계로 Codex가 담당한다. 전체 승인 시 각 단계 통과 후 이어간다.

### 11-a — 조건·검증·저장과 수정 폼

- **승인 제안** 고객 수정·복원에도 동일하게 적용한다. `src/app/customers/new/page.tsx`의 기본 `src/components/CustomerRegistrationFlow.tsx`와 대체 `src/components/CustomerForm.tsx`, `src/app/customers/[id]/page.tsx`의 수정·복원이 같은 검증·저장을 쓴다. CustomerForm은 part 없이 전체 필드를 열어 조건 목록만 바꾸면 수정에서 무효인 주차를 계속 받는다. 통일하면 과거 값을 이 화면에서 편집할 수 없으므로 원값 보존을 검증한다.
- 신설 `src/lib/customerParking.ts`에 의존성 없는 고객용 적용 판정을 둔다. 매매 또는 토지·건물이면 제외하고 거래 미정은 기존 동작 유지. 매물 전용 propertySkipsParkingSelection과 분리한다.
- `src/lib/registrationReview.ts`의 customerConditions와 `src/lib/customerValidation.ts`의 getMissingCustomerFields가 같은 판정을 사용한다. customerSteps의 필수 키, visibleCustomerConditions, customerReviewRows의 적용 행, 누락·포커스가 같이 빠지는지 확인한다. 주거 매매는 대출 후 선택 엘리베이터, 상가·사무실·건물 매매는 선택 엘리베이터만 유지하고 토지는 조건 카드 생략. 빈 필수 키로 진행을 막지 않는다.
- `src/components/CustomerFormFields.tsx`의 CustomerFormExtraFields 주차 렌더 조건을 전체 폼과 단계 폼 모두에 적용한다. `src/lib/memoPlaceholders.ts`의 customerMemoPlaceholder에 거래를 전달해 사무실 매매 메모 예시에서도 희망 주차 대수를 뺀다. 사용자 메모 원문은 유지한다.
- `src/lib/customerFromDraft.ts`의 buildCustomerFromDraft에서 매매 저장 시 initial의 유효한 유/무를 우선 보존한다. 신규 미응답은 기존 토지·건물과 같은 내부 기본값 ‘무’로 저장한다. `src/lib/types.ts`의 필수 ParkingType에 빈 문자열을 캐스팅하지 않는다. `src/lib/customerFormDraft.ts`의 applyCustomerDealType에서 매매→임대로 전환 시 숨겨졌던 값이나 내부 기본값으로 필수를 통과하지 않도록 미선택으로 돌린다. 기존 임대 유지 수정은 값 보존. 전환 후 재선택 부담이 있으나 과거 ‘무’와 기본값은 구분할 수 없다.
- `src/lib/registrationFlow.test.ts`, `src/lib/customerFromDraft.test.ts`, `src/lib/customerFormDraft.test.ts`에 위 유형별 질문·행·필수 일치, 신규 저장, 기존 유/무 수정·복원, 거래 왕복과 임대 재선택을 추가한다. 이 단계는 해당 단위 테스트 통과가 기준이다.

### 11-b — 대화 카드·메시지·사진 반영

- `src/lib/intakeSteps.ts`의 고객 flagFieldsForContext와 skipTalkGuideLine을 맞춘다. 매매 주거는 flags가 대출만 남고 상가·사무실은 빈 flags 줄 자체를 제거한다. flagsGuideCopy의 제목·힌트·예시, flagsStepComplete, 병합·값 표시·연속 발화·자동 이동에서 동일한 필드만 사용한다. talkNotesExample에도 거래를 전달한다. 임대 보증보험 기준과 엘리베이터 질문은 유지한다.
- `src/lib/customerTalkCards.ts`의 customerTalkCards/Overview가 customerSteps와 talkGuideSteps로 만드는 voiceKeys·누락·가시 조건을 대조한다. `src/components/IntakeTalkModal.tsx`에서 이전 거래 변경 후 기존 flags 표시 문자열이나 부분 응답이 살아나지 않도록 적용 대상만 재계산한다. 임대 복귀 시 주차를 다시 묻고 대출 등 유효한 답은 유지한다. `src/lib/intakeGuideHits.ts`의 고객 flags 요약에도 매매 주차를 넣지 않는다. 파생 결과가 이미 일치하는 호출부는 수정하지 않는다.
- `src/hooks/useIntakeApply.tsx` → 두 고객 폼 → `src/lib/intakeParse.ts`의 applyIntakeToCustomer에서 유형·거래 반영 후 최종 초안 기준으로 parsed.parking을 걸러낸다. 매매가 명시되거나 기존 매매에 주차만 추가된 경우 모두 무시한다. 임대로 바꾸며 명시한 주차는 반영한다. 공용 텍스트 인식·매물 적용·메모 보존은 유지한다.
- `src/components/BlankFormModal.tsx`는 거래 정보 없이 범용 양식을 공유한다. `src/lib/blankIntakeForm.ts` 고객 양식의 주차 예시에 월세·전세 전용임을 명시하고 기존 라벨 인식과 구 양식 호환을 유지한다. 거래별 양식 분리나 매물 양식 변경은 제외한다.
- `src/lib/customerTalkCards.test.ts`, `src/lib/intakeSteps.test.ts`, `src/lib/intakeGuideHits.test.ts`, `src/lib/intakeParse.test.ts`, `src/lib/blankIntakeForm.test.ts`에서 11-a 조합과 직접 입력 비교, 거래 변경, 주차 포함 발화와 후속 엘리베이터, 메시지·OCR 공통 결과 적용, 기존 값 미덮어쓰기, 임대·매물 회귀를 검증한다. 주차 없이 다음 카드·확인까지 진행 가능해야 한다.

### 11-c — 매칭·표시·통합 검증

- `src/lib/matchCustomerProperty.ts`의 propertyMatchesCustomer에서 매매 고객의 주차 wantsYesFits 호출만 건너뛴다. parkingScore는 매매면 기존 무요구 중립값 0.5로 고정한다. 공용 wantsYesFits, 다른 점수·가중치·수동 금액 필터는 유지한다.
- `src/lib/publicNetworkMatch.ts`의 공개 고객 wantsParking은 매매 시 기존 nullable 형식의 null로 반환한다. 실제 매물 parking은 유지한다. buildNetworkMatches와 buildNetworkAlertPairs 양방향이 같은 판정을 쓰는지 검증한다.
- `src/components/CustomerBrief.tsx`의 두 showParking 분기, `src/app/schedules/[id]/page.tsx` 고객 메타, `src/lib/adminEntityDetail.ts` 고객 showParking에서 행 자체를 숨긴다. `src/lib/format.ts`의 getCustomerParkingLabel은 빈 값도 ‘무’로 표시하므로 라벨 변경만으로 처리하지 않는다. `src/lib/customerDetailFormat.ts`의 매물 요약은 유지한다.
- 검증 경로는 `src/lib/matchDisplay.ts`의 양방향 그룹, `src/lib/customerMatchCounts.ts`·`src/lib/propertyMatchCounts.ts`의 건수, `src/lib/matchPools.ts`의 computeMatchPairKeys → `src/components/TeamAlertsSync.tsx`·`src/lib/serverAlertScan.ts`다. 기존 매매 쌍이 새 후보가 되어 건수·신규 알림이 늘 수 있다. 숨김·중복 방지·읽음·공유 경계는 유지하고 알림 이력을 초기화하지 않는다.
- `src/lib/matchNewMatch.test.ts`, `src/lib/publicNetworkMatch.test.ts`에서 다른 조건이 같은 매매 고객 유/무 × 매물 유/무/미지정의 후보·scorePropertyForCustomer 동일성, 양방향 결과·알림 키·공개값, 임대 유 요구와 무 매물 불일치, 대출·엘리베이터 등 다른 탈락 조건 유지를 확인한다. 기존 건수·숨김 테스트도 실행한다.

### 금지 사항과 최종 완료 기준

- 매물 등록·수정·매물 파싱, DB·마이그레이션·저장 스키마·기존 데이터 일괄 변경, 비밀 파일 접근, 마이크 AI 연결, 권한·개인정보 필터·게이트 변경 금지. 작업 트리의 등록 뒤로가기 관련 미커밋 변경을 보존한다. 커밋·푸시·배포·실제 알림 발송은 범위 밖이다.
- 구현 전 해당 Next.js 로컬 가이드를 확인한다. 단계별 관련 테스트 후 Codex가 최종 `npm run test:unit`, `npm run lint`, `npm run build`를 검증한다. 브라우저에서 신규·수정·복원, 대화 뒤로가기, 메시지·사진, 상세·일정·관리자, 매물 폼 회귀를 점검한다. 격리 환경의 관련 E2E 실행 후 `npm run cleanup:e2e-users`, `npm run cleanup:test-data`로 정리한다. 실제 기기 음성·OCR, DB·푸시 등 확인하지 못한 범위는 별도 보고한다.

## Claude Code 작업 순서

> **2026-12-12 상태** — 로컬 main과 origin/main 추적 참조는 aac08a7이다. 아래 표와 본문의 과거 대기·승인 문구보다 최신 단계 제목과 이 기록을 우선한다. 구현 완료는 운영 배포나 실기기 검증을 보증하지 않는다.
>
> - 1~6 및 보완은 7645158·5c42d11·115d7cb·aaf2ab2, 7~8-15는 2ac1fd9·49bb843·54307c6·4b0dca7·f905e71·842efc1·7e501bf·f5f2093·f82ccdb·2223ec7 기준 주요 기능 구현 확인, 개별 보완 전체 완료는 **추정**. 8-16~20은 5b62c5d·5135b54·86eb665 및 본문 로컬 검증 기록 확인. 중복된 8-9와 변경 전 8-17은 별도 신규 작업으로 집계하지 않는다.
> - 7-배포·8-2·8-10·8-14~24 — 본문 12월 10일 사용자 보고상 028~035 대표 구조 확인, 036 정리·037 적용 완료. 재실행 대상에서 제외. 배포 버전, 서버 매칭 키 설정 여부·조회 한도, 30일 정리 실행, 빈 계정 재생성 여부, 두 계정 공유·철회·복구·문의·전화·알림, 채팅 성능 및 실기기 배지는 확인 기록 부족. 8-21-7 탈퇴 30일과 약관 재가입 불가 문구 불일치 유지.
> - 근거는 docs/WORK_REPORTS/의 2026-12-10-8-21-integrated.md, 2026-12-10-8-23-8-24.md, 2026-12-10-8-25.md부터 8-29.md까지 및 본문 8-22-4 검증 기록. 가입 실제 DB 연동·BFCache 복귀·모바일 키보드는 별도 확인 대상이다.
> - DESIGN-1 후속은 2026-12-11-design2-handoff.md의 구 사이트 매칭 E2E 2건 정합성 미확인. DESIGN-5·6·8의 038~040 운영 적용 여부 미확인. 2026-12-12-permanent-delete-step8-recheck.md의 일정 중복 확인·캐시 범위·rowExists 오류 처리는 현재 코드에 보완됨. 039 동일 키 삭제·재삽입 경합은 미재현 위험이며 격리 DB 확인 필요.
> - DESIGN-7은 2026-12-12-list-card-body-limit-verification.md 및 2026-12-12-list-card-followup-verification.md 기준. 아래 후속 중 200% 확대·스크린리더 실측 및 외부 집계 API·배치 전용 테스트가 남음.
> - DESIGN-8은 2026-12-12-hide-match-verification.md 및 2026-12-12-hide-match-followup.md 기준. 사용자 지정 별도 후속은 **기기 간 동기화로 해제한 숨김이 되살아나는 문제**와 **`?match=`로 숨긴 후보에 진입했을 때 전용 안내** 두 건이다.

한 번에 아래 작업 하나만 맡긴다. 이번에 선택한 행과 연결된 본문만 이번 범위다. 사용자가 해당 단계 진행을 지시하면 이미 승인된 것으로 보고 `CLAUDE.md`에 따라 실제 대상 파일·직접 호출부를 확인한 뒤 계획과 일치하면 추가 확인 없이 바로 구현한다. 범위·정책·완료 기준의 변경 또는 별도 승인 대상 작업만 확인받는다. 완료 검증은 Codex가 맡는다. 사용자가 활성 계획의 전체 진행을 승인하면 AGENTS.md 11절에 따라 Codex가 미완료 단계를 순서대로 Claude CLI에 직접 맡기고 검증·보완·다음 단계 지시를 이어간다. 완료 후 대화와 docs/WORK_REPORTS/에 결과를 보고한다. Claude 모바일 쪽에서 시작한 경우 AGENTS.md 12절의 중계 모드를 적용하여 Claude가 Codex에게 계획/검증/다음 지시를 요청하고 사용자에게 결과를 보여 준다(상호 재귀 호출 금지).

| 순서 | 작업 | 완료 기준과 세션 전환 |
| --- | --- | --- |
| 14 | 직접 입력 취소 및 입력 방법 복귀 | 구현·로컬 검증 완료, 인증된 전체 앱 E2E·실기기 확인 대기 |
| 13 | 11·12 통합(12-a → 12-b → 11-a → 11-b → 11-c → 12-c) | 2026-12-12 Claude 구현·단위 테스트 완료, main 15c663b. lint·build·E2E는 Codex 검증 대기 |
| 11-a | 매매 고객 주차 조건·검증·저장 | 13번에서 구현(ad66882), 검증 대기 |
| 11-b | 고객 대화·파싱 | 13번에서 구현(eb9cb6e), 검증 대기 |
| 11-c | 매칭·표시·통합 테스트 | 13번에서 구현(3ad8fd7), 검증 대기 |
| 10-a | 신규 고객 직접 입력 순서·금액 정책 | 10번 최종 재검증 통과 |
| 10-b | 대화 카드·음성 질문 정렬 | 두 방식의 ID·생략·정리 결과 일치 확인 후 10-c로 진행 |
| 10-c | 통합 회귀 테스트·검증 | 검증 결과와 미검증 항목을 구분해 보고 |
| 9-a | 신규 고객 대화 입력 단계·필수 판정 통일 | 2026-12-12 Codex 재검증 완료. 9-b 시작 가능. |
| 9-b | 고객 음성 카드 통합 | 2026-12-12 Codex 2차 재검증 완료. 9-c 시작 가능. |
| 9-c | 자동 이동·입력 보존 | 추가 발화·이전 수정·확인 화면 전환 검증 후 9-d. |
| 9-d | 고객 입력방식 순서 변경·회귀 검증 | 순서 변경 구현·코드 검토 완료. E2E 미실행(격리 환경 없음), 잔여 회귀·실기기 검증 이월. |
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
| 8-5 | 상세 매칭 목록 2개로 정리 | 사용자 확정: 일반 목록은 `내 고객`/`내 매물`(본인 + 동일 팀의 팀 공유 ON)과 `현장동선내 공유 고객`/`현장동선내 공유 매물`(외부 협업 공유 ON, 동일 팀의 팀 공유 OFF·협업 ON 포함) 두 개만 표시. 실제 `src/lib/matchPools.ts`의 splitCustomersForMatching/splitPropertiesForMatching은 이미 팀 공유 ON을 ownPool에 포함하고 sitePool은 비워 둔다. `src/app/customers/[id]/page.tsx`, `src/app/properties/[id]/page.tsx`에서 비어 있는 구 사이트 공유 섹션만 제거하고 불필요한 SiteShareMatchingEmpty import 제거, 외부 NetworkMatchList 명칭/빈 문구/외부 신규 제목을 현장동선내 공유로 통일한다. `split.own`의 팀 공유자 표시, 기존 신규 그룹/금액 정렬/개수 제한/제외/알림 확인/카드 미리보기 유지. 외부 채팅과 공개 전화만 외부 목록에 유지하고 두 공유 OFF는 제외, 같은 팀 두 공유 ON은 내 리스트 우선. 서버/DB/매칭 풀/기존 공유 게이트 변경 금지. `src/lib/matchPools.test.ts`, `src/lib/publicNetworkMatch.test.ts`의 기존 공유 조합 검증을 확인하고 필요한 화면 검증 기준 추가. `e2e/site-share-match-privacy.spec.ts`의 구 사이트 섹션 전제는 현 정책에 맞는 후속 회귀 검증 대상으로 기록하되 개인정보 보호 검증을 약화하거나 게이트를 열지 않는다. 완료 검증은 Codex. |
| 8-6 | 매물 주소·임대희망일 입력 UI 개선 | `src/components/PropertyEditor.tsx`, `src/components/SeoulAddressField.tsx`, `src/components/PropertyUnitAddressField.tsx` 및 필요시 `src/lib/propertyRoomNo.ts`/`propertyRoomNo.test.ts`: 신규 매물 구조 주소 슬라이드에서는 구·동 선택 및 실제 본번 입력이 유효해진 뒤 건물명·동·호 입력 그룹을 같은 장 하단에 표시한다(부번은 선택, 부번만 입력한 것을 본번으로 오인하지 않도록 SeoulAddressField의 실제 본번 상태 전달). 자동 입력/기존 구조 주소·수정값을 유지하며 토지·건물은 기존처럼 구조 호실 입력 제외. 건물명은 입력칸 옆 작은 `없음` CircleCheck, 동은 입력칸 옆 `동 없음` CircleCheck(단일 건물), 호는 입력칸 옆 `지하` CircleCheck만 사용한다. 두 개의 큰 선택 버튼 제거, 지하 미선택=지상, 지하 선택=지하. 체크 시 해당 불필요 입력을 숨기고 일관된 구조 값으로 저장, 해제 시 입력 가능. 기존 저장/중복 호실 키/정규화(B101 및 지하 표기)/미확인 동·충돌 검증을 유지하며 중복 지하 표기 금지. 신규 직접 입력에서 불필요한 기본 선택 버튼을 강제하지 않고 기존 구조 입력 및 필수 검증의 의미를 보존한다. `PropertyEditor.tsx`의 임대희망일 옵션 순서를 `협의가능 → 단일 → 공실`로 변경, 세 옵션은 모바일 320~430px에서 한 줄(no-wrap, 컴팩트 간격과 적정 터치 영역, 가로 넘침 금지), 필요한 경우 좁은 폭에서 제목만 위로 배치. 기존 상호배타·날짜 필수/범위/공실/협의 동작은 변경하지 않는다. 고객 입주희망일과 무관한 슬라이드/DB/매칭 로직 변경 금지. 기존 폼·상세·일정 공용 에디터 영향 확인, 관련 단위 테스트 및 430px/320px 화면 확인은 Codex. |
| 8-6 보완 | 주소 체크 UI의 독립 조작 | `src/components/PropertyUnitAddressField.tsx`: 기존 `src/components/ui/Input.tsx`의 Field는 전체를 label로 감싸므로 현재 labelRight의 SideCheck(label 및 checkbox)가 중첩되어 잘못된 HTML 및 터치/포커스 문제가 생길 수 있다. 건물명·동·호 각각 제목/체크와 텍스트 입력을 독립된 형제 요소로 배치해 체크와 입력의 접근성 이름·포커스가 분리되도록 한다. 기존 디자인(오른쪽 작은 체크), 값, 본번 표시 조건, 저장 및 검증을 유지. 전역 Input/Field 변경 금지. 가능한 화면 검증에서 각 체크와 텍스트 입력이 독립적으로 작동하고 320/430px 넘침이 없는지 확인. Code review·전체 검증은 Codex. |
| 8-7 | 기존 내부 매칭 알림 갱신 보완 | `src/components/TeamAlertsSync.tsx`, `src/hooks/useMatchPool.ts`, `src/lib/teamAlerts.ts`, `src/lib/matchPools.ts`, `src/lib/entityRealtime.ts`, `src/lib/storage.ts`의 실제 갱신 경로를 기준으로 내부 알림이 전체 화면에서 신속히 갱신되게 보완. 전체 매칭 동기화가 일정 캐시 준비나 상세 진입에 불필요하게 종속되지 않도록 하고, 제한된 활성 화면 갱신/재포커스, 이벤트 기반 갱신, 실패와 빈 목록 분리, 계정 세대 확인, 기존 알림 읽음·중복 방지 유지. 기존 고객·매물 알림 방향 정책과 푸시 정책 변경 금지. 관련 테스트 및 두 계정 실제 갱신 검증. |
| 8-7 보완 | 매칭 풀 계정별 캐시와 중복 조회 정리 | `src/lib/storage.ts`, `src/hooks/useMatchPool.ts`, `src/components/TeamAlertsSync.tsx`, `src/lib/alertSyncGate.ts` 및 관련 테스트: 현재 훅의 계정 구분만으로는 전역 매칭 풀 캐시 및 진행 중 요청의 계정 구분이 보장되지 않는다. 인증된 현재 계정·세대에 맞춰 캐시 및 진행 중 조회를 격리하고 계정 전환/로그아웃·무효화 뒤 이전 응답은 사용하지 않는다. 일반/강제 조회, `getMatchPoolCustomers`/`getMatchPoolProperties` 호출부 모두 같은 기준 적용. 상세와 앱 전역의 동시 폴링/이벤트 요청은 같은 계정에서 중복 조회를 합칠 수 있도록 하되 최신성 확인을 유지하며, 폐기된 훅 세션의 응답과 재시도는 정리한다. 응답 실패가 빈 결과로 알림을 변경하지 않도록 유지. `alertSyncGate.test.ts`·`matchPoolFreshness.test.ts` 등 정상 계정별 캐시 수명·동시 갱신·실패 회귀 테스트. 기존 매칭 조건/공유 권한/알림 방향/푸시 정책 변경 금지. Codex 검증 후 8-8. |
| 8-7 최종 보완 | 무효화된 조회 결과의 표시 차단 | `src/lib/matchPoolCacheStore.ts`, `src/lib/matchPoolCacheStore.test.ts`, `src/lib/storage.ts`, `src/hooks/useMatchPool.ts`: 무효화 이전 결과는 캐시뿐 아니라 호출자에게도 최신 성공으로 전달하지 않는다. 무효화 세대가 지난 풀 및 join 결과를 폐기하고 최신 재조회 또는 실패 상태로 구분(일반 조회 fallback도 이전 세대에서는 중단). changed 이벤트도 진행 중 응답을 즉시 무효화한 후 재조회한다. 훅의 카드 확인 재시도는 폐기된 세션에서 중단(8-2의 AbortController/closed 방식 참고). 기존 테스트의 OLD 반환 기대를 최신성 보장 기준으로 수정하고 정상 새 조회 및 실패 보존을 검증. 서버/API·공유·알림 정책 변경 금지. |
| 8-8 | 외부 매칭 알림 서버 조회 | 신규 `src/app/api/network-match-alerts/route.ts`, `src/lib/publicNetworkMatch.ts`, `src/lib/publicNetworkMatch.test.ts`: 인증된 본인 진행 고객/매물 전체와 외부 협업 공유 후보를 종류별로 한 번씩 페이지 조회한 뒤 기존 `isOwnedBase`, `isExternalCandidate`, `propertyMatchesCustomer`의 기본 금액 기준으로 매칭한다. 상세별 API 반복 호출 금지, 후보 조회는 기존 페이지/오류 기준 재사용. 응답은 본인 기준 종류·ID와 상대 공개 ID의 매칭 쌍만(상대 원본 ID·연락처·주소·메모·원본 payload 금지), 양방향 기준, 데모·삭제·완료·비공유·내부 우선 제외 검증. 인증·withApiErrorLog 유지, 오류는 빈 성공과 구분. 조회 규모 상한 초과는 부분 성공 금지. 기존 상세 API·DB·알림 상태·푸시 변경 금지. 서버 테스트 작성 및 Codex 검증 후 8-8 연결. |
| 8-8 서버 보완 | 반복 조회의 계산량 관리 | `src/lib/publicNetworkMatch.ts` 및 `src/lib/publicNetworkMatch.test.ts`: 현재 2만 쌍 상한은 전체 계산·정렬 뒤 검사하므로 계산 중에도 한도를 적용한다. 본인 기준 기록이 없는 방향은 외부 후보 조회를 생략하고, 거래 종류처럼 기존 판정상 반드시 같아야 하는 조건으로 후보를 묶어 비교 대상을 줄인다. 공개 ID는 필요한 후보당 한 번만 계산해 재사용. 2만 쌍의 응답 상한 유지, 입력/비교 규모에 합리적인 상한을 두고 넘으면 부분 성공 없이 기존 오류 경로로 종료한다(상한 및 선택 이유 보고, 이후 실제 규모에 맞춰 조정). 기존 후보 자격·양방향·정렬·공개 필드와 결과 일치 유지, 정상 범위/빈 방향/상한 처리 회귀 테스트. DB·상세·알림 UI 변경 금지. |
| 8-8 연결 | 외부 매칭 앱 내부 알림·배지 | `src/components/TeamAlertsSync.tsx`, `src/lib/teamAlerts.ts`, `src/lib/alertCounts.ts`, `src/lib/userUiPrefs.ts`, `src/hooks/useExternalMatches.ts`, 두 상세 페이지 및 신규 `src/hooks/useExternalMatchAlerts.ts`, 관련 테스트: 8-8 서버 스냅샷을 앱 전역의 활성 화면에서 15초 정도 제한 갱신·재포커스·로컬 저장 이벤트로 읽는다. 계정/세대별 최신 성공만 적용, 오류/미로드는 읽음 기록을 정리하지 않음. 기존 내부 매칭 알림과 외부 공개 ID 쌍을 구분하며 기존 partner/newMatch 알림 상태 재사용 여부는 실제 호출부 기준으로 결정(내부 siteKeys 빈 결과로 외부 알림을 지우지 않도록 별도 동기화). 첫 성공은 기준으로 기록하여 과거 알림 폭증 방지, 이후 신규만 고객/매물 배지·기존 앱 배너로 연동, 읽음 확인/제외·실행 취소·재로그인/동기화에서 재등장 방지. 외부 알림 대상은 본인의 기준 상세와 공개 ID로 연결하고 저장 수동 범위는 유지, 기본 조회에서만 보이는 알림 대상도 별도 확인 가능. `WebNotificationSync.tsx`/기존 푸시 경로에는 외부 쌍을 무리하게 연결하지 않는다. DB·OS 푸시·채팅 제외. 회귀 테스트 및 Codex 검증. |
| 8-8 연결 보완 | 외부 알림 저장·표시 정합성 | `src/lib/externalMatchAlerts.ts`, `src/lib/externalMatchAlerts.test.ts`, `src/lib/userUiPrefs.ts`·테스트, `src/hooks/useExternalMatchAlerts.ts`, `src/hooks/useExternalMatches.ts`, `src/hooks/useListCardAlertBadges.ts`, `src/components/AlertBanner.tsx`, 두 상세 페이지: 외부 읽음/known 상태를 기존 계정별 profiles.ui_prefs 병합·재시도 경로에 추가(기존 설정 보존, DB 추가 없음); 서버 상태 준비 후 최초 기준 설정, 다른 기기의 읽음/제외 처리 및 먼저 열어 본 쌍은 나중에 신규 알림이 되지 않도록 병합. known 상한에서 과거 읽음 기록을 조용히 초기화하지 않는다. 계정별 스냅샷 가드, 조회 중 변경 이벤트의 후속 갱신, 세대/언마운트 정리, 불변 상태 변경 없으면 저장/emit 생략. 외부 알림 쌍을 신규 그룹과 해당 고객·매물 리스트 카드 배지에 표시하고 탭/배너 건수 단위를 일관되게 적용. 배너 링크는 본인 기준 및 공개 대상 ID를 포함, 외부 대상 위치(또는 더 이상 조회 불가 안내)를 확인, 저장 필터는 보존. 금액 조정 적용 시 임시 기본 범위 보기를 종료하여 입력한 조건 다시 조회. 내부 알림과 외부 알림의 순서·중복 방지 유지, 새 미사용 import 경고 제거. 관련 정상 상태·읽음 병합·링크·응답 검증 테스트. DB/OS 푸시/채팅 변경 금지. |
| 8-8 연결 최종 보완 | 여러 기기의 미확인 알림 일치 | `src/lib/externalMatchAlerts.ts`, `src/lib/externalMatchAlerts.test.ts`, `src/lib/userUiPrefs.ts`·테스트, `src/hooks/useExternalMatchAlerts.ts` 및 직접 호출부: 현재 서버 저장에 known/read만 있고 미확인 기록은 로컬만 남으므로 다른 기기가 먼저 알림을 수신한 경우 새 기기에서 아직 안 읽은 알림도 누락될 수 있다. 공개 ID 기반 미확인 기록(발생 시각 포함)을 계정 설정에 함께 보존하고 병합 시 읽음/제외를 우선, 성공한 현재 스냅샷으로 유효성 확인 후 표시한다. 첫 기준 기록만 있던 쌍은 신규로 부활시키지 않는다. 계정별 저장소 스냅샷은 현재 계정이 소유한 상태만 반환하고 계정 전환 전후 조회/확인 처리 가드 유지. 최초 설정 읽기 실패 후에는 기존 재시도 정책으로 복구, 설정 준비 전 기준을 잡지 않음. 필요한 정상 두 기기 미확인/읽음 병합 및 최초 기준 회귀 테스트. DB/푸시/채팅/다른 디자인 변경 금지. |
| 8-8 알림 이동 보완 | 스마트폰 PWA 알림 클릭 경로 | 우선 `src/lib/externalMatchAlerts.ts`·`src/lib/userUiPrefs.ts` 및 테스트에서 첫 설정 조회 실패가 외부 스냅샷 도착보다 앞선 경우도 기존 백오프 재조회에 연결(중복 예약 금지, 정상 준비 뒤 종료)하고 중복 emit 정리. 이후 `public/sw.js`, `src/lib/webPushSend.ts`, `src/lib/webNotifications.ts`, `src/components/ServiceWorkerRegister.tsx`, `src/lib/pwaDetect.ts`, `src/components/AuthGate.tsx`, `src/app/login/page.tsx`와 신규 `src/lib/notificationNavigation.ts`·테스트: 기존 푸시 URL을 같은 서비스의 안전한 내부 경로로 정규화(고객/매물/네비/채팅 등 실제 알림 경로 및 필요한 쿼리만, 관리자/다른 origin 제외). 서버 푸시에는 상대 경로를 보내고 이전 같은 서비스 절대 링크도 호환. Service Worker는 같은 origin/scope의 설치 앱(standalone)·로그인 여부를 안전한 상태 응답으로 확인하여 기존 설치 앱 우선 focus 및 앱 내 router 이동, 응답 없는/닫힌 앱은 같은 내부 경로의 openWindow/navigate 대체. 인증 정보·토큰·상대 데이터 전달 금지. 일반 페이지 Notification 클릭도 유효한 내부 목적지 사용. 세션 없는 경우 알림 목적지를 잃지 않고 정상 로그인 뒤 안전한 내부 경로로 이동하며 기존 권한/세션 만료 정책 유지(인증 우회 금지). 앱이 이미 로그인돼 있으면 홈으로 초기화하지 않음. Android/iOS 실제 설치 앱의 열린/닫힌/백그라운드 및 브라우저 탭 공존, 로그인 상태/만료 시 목적지 복원, 기존 알림 링크 및 안전한 경로 검증. OS의 창 선택은 보장할 수 없음을 안내. DB·채팅 읽음·푸시 발송 대상 변경 금지. Codex 검증 후 8-9. |
| 8-8 알림 이동 최종 보완 | 설치 앱 선택과 목적지 복원 마무리 | `public/sw.js`, `src/components/ServiceWorkerRegister.tsx`, `src/components/AuthGate.tsx`, `src/lib/notificationNavigation.ts` 및 테스트: 관리자 창은 실제 목적지뿐 아니라 알림을 받을 창 후보에서도 제외한다. 일반 브라우저와 설치 앱 중 로그인된 설치 앱을 우선하고, 세션 없는 기존 창에는 정상 로그인 화면으로 이어지게 한다(보관한 내부 목적지는 유지). 앱 부팅 중 세션 복원과 알림 클릭이 겹쳐도 저장 목적지를 잃지 않도록 인증 확인 후 한 번만 이동/소비하며, 사용자가 취소하거나 만료된 목적지는 기존 정책대로 제거한다. 동일 계정 인증 확인 및 권한 정책 유지, 토큰/계정 정보 전달 금지. SW JS 자체를 Node vm 등 격리 테스트에서 정상 설치 앱 선택·닫힌 앱 대체·상태 응답 불가·관리자 창 제외 동작까지 검증한다. 030/031, 푸시 대상, 채팅 변경 금지. Codex 검증 뒤 실제 Android/iOS 작동 확인 대상으로 유지. |
| 8-8 알림 목적지 복원 마무리 | 인증 부팅 중 목적지 보존 | `src/components/AuthGate.tsx`, `src/components/ServiceWorkerRegister.tsx`, `src/lib/notificationNavigation.ts`, `src/app/login/page.tsx` 직접 호출부 및 관련 테스트만: AuthGate가 로그인된 임의 화면 도착만으로 보관 목적지를 삭제하는 현재 분기와 세션 키 변경에 따른 하위 트리 재마운트 시 진행 중 이동 정리를 단일 목적지 복원 흐름으로 정리한다. 인증 확인 후 최신 목적지로 이동하고 실제 경로 및 쿼리 도착이 확인될 때만 제거한다. 로그인 복원 중 이전 비동기 콜백은 이동하지 않도록 정리하며 명시적 로그아웃과 만료 시 삭제 정책은 유지한다. 이미 검증된 SW 창 선택은 변경하지 않는다. 부팅 중 홈에서 인증 복원, 로그인 후 목적지 이동, 최신 클릭 우선, 재마운트 및 목적지 도착 처리 회귀 테스트를 작성한다. DB/푸시/채팅 변경 금지. |
| 8-9 서버 | 채팅 미읽음 저장·집계 기반 | 신규 `supabase/migrations/032_property_inquiry_read_state.sql`, `src/app/api/property-inquiries/unread/route.ts`, `src/app/api/property-inquiries/[threadId]/read/route.ts`, `src/app/api/property-inquiries/route.ts`, `src/lib/propertyInquiry.ts`, `src/lib/propertyInquiry.test.ts` 및 필요한 신규 테스트·package.json: 계정별로 실제 확인한 수신 메시지 ID의 읽음 상태를 DB에 멱등 저장하고 여러 기기에서 합쳐진 상태 유지. 기존 030의 참여자·메시지 관계를 사용해 읽음 요청의 방·메시지·인증 계정 일치 여부를 확인한다. 본인 발신은 미읽음에서 제외하며 읽지 않은 페이지나 나중에 도착한 메시지는 자동 읽음 처리하지 않는다. 목록의 방별 unreadCount와 별도 unread API의 전체 합계·방별 건수(페이지 제한과 무관)를 제공한다. 직접 테이블 권한 확대 없이 서버 인증·withApiErrorLog 유지, 응답에 상대 계정 ID/본문 등 불필요한 정보 금지. SQL은 새 파일 작성만 하고 적용 금지. 기존 030/031, 전송·문의 생성, UI 및 OS 푸시는 수정하지 않는다. 테스트는 정상 읽음·반복 요청·두 기기·새 메시지·자기 발신·페이지 경계·집계 정확성·권한 유지 및 격리 DB 검증 기준을 포함한다. Codex 검증 후 032 적용 안내, 이어서 8-9 UI 연결 범위를 확정한다. |
| 8-9 서버 보완 | API 행 제한과 집계 정확성 | 미적용 `supabase/migrations/032_property_inquiry_read_state.sql`, `src/lib/propertyInquiry.ts`, `src/lib/propertyInquiry.test.ts`, `src/app/api/property-inquiries/unread/route.ts`, `src/app/api/property-inquiries/[threadId]/read/route.ts`만 필요한 범위 수정. 현재 방별 행 반환 RPC를 한 번 호출해 JS에서 합산하면 PostgREST max_rows 제한 시 누락될 수 있으므로 SQL에서 전체 합계와 방별 결과를 단일 일관된 집계 응답으로 반환(또는 누락 없는 명시적 페이지 처리)한다. 기존 목록 API 계약 유지, 집계 응답의 null/공란/중복 방/음수·비정수·안전 정수 범위 오류를 성공으로 처리하지 않고 읽음 응답도 같은 기준 검증. 1000개 초과 방 집계와 정상·빈 결과 회귀 테스트 추가. 030/031·UI 변경 금지, 032는 DB 미적용 유지. Codex 격리 PostgreSQL 재검증 후 적용 안내. |
| 8-9 UI 연결 | 미읽음 배지·실제 읽음·앱 내부 알림 | `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts`, 신규 `src/lib/inquiryUnread.ts` 및 테스트, 신규 `src/components/InquiryUnreadSync.tsx`, `src/components/AppShell.tsx`, `src/components/BottomTabBar.tsx`, `src/app/chat/page.tsx`, `src/app/chat/[threadId]/page.tsx`, `package.json`: 032의 GET /api/property-inquiries/unread(total,threads)과 POST /api/property-inquiries/[threadId]/read(messageIds, 최대 100개)를 인증된 기존 클라이언트 호출로 연결한다. 앱 전역 계정별 단일 미읽음 상태를 두고 기존 useVisiblePolling으로 화면 표시 중 5초 주기·재포커스 갱신, 읽음 성공 뒤 즉시 갱신(진행 중 갱신이면 후속 1회), 계정 전환/로그아웃/401 정리 및 이전 응답 무효화. 일시 실패는 마지막 성공 상태 유지, 가짜 0 금지. 하단 채팅 탭 총 미읽음 메시지 수와 목록 방별 숫자(99+ 표시, 전체 집계 기준, 더 보기와 무관), 다른 방의 미읽음 증가 시 앱 내부 알림과 채팅방 이동 링크; 첫 스냅샷은 배지만, 동일 스냅샷 반복·감소는 알림 없음. 미읽음 증가를 알리는 폴링 방식이며 OS 푸시·실시간 전송 보장은 범위 밖. 현재 방은 기존 5초 갱신 유지, 실제 보이는 수신 말풍선만 스크롤 영역 IntersectionObserver 등으로 확인 후 읽음 저장(화면 숨김·포커스 상실·이전 페이지 미노출·본인 메시지 제외), 요청 중 새로 보인 ID는 별도 합류, 실패 재시도·중복 방지, 저장 응답 이전 계정/방 무효화. 기존 채팅 스크롤·전송·전화·페이지 커서 유지. 032 포함 모든 SQL 변경/적용 금지, 직접 테이블 접근 금지, 상대에게 보이는 읽음 표시 및 OS 푸시 제외. 회귀 테스트는 초기/증가/감소/동일·계정 전환·실패·100개 단위 읽음·실제 표시 및 후속 갱신·배지 99+·응답 검증, Codex 전체 검사 및 320/430px과 두 계정 확인. |
| 8-9 | 채팅 미읽음 숫자·앱 내부 알림 | `src/app/chat/page.tsx`, `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryClient.ts`, `src/components/BottomTabBar.tsx`, `src/components/AppShell.tsx` 및 문의 API를 기준으로 후속 설계: 내가 받았고 아직 확인하지 않은 메시지만 대화별 숫자와 하단 채팅 탭 합계(1,2…)로 표시, 실제 읽은 메시지만 읽음 처리, 여러 기기·계정별 상태 보존. 앱 전역에서 새 메시지 갱신 및 알림, 열린 방은 신속히 갱신, 중복 알림 방지. 030/031 수정 및 원본 메시지 테이블 직접 권한 확대 금지. 필요한 새 서버 읽음 저장·최소 정보 이벤트 구조의 SQL 번호/파일·검증 기준은 착수 전 확정. OS 푸시·상대에게 읽음 여부(카카오톡식 말풍선 1) 노출은 사용자 별도 결정. |
| 8-9 UI 보완 | 읽음 처리 종료·화면 표시 경계 | `src/lib/inquiryUnread.ts`, `src/lib/inquiryUnread.test.ts`, `src/components/InquiryUnreadSync.tsx`, `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts`, `src/app/chat/[threadId]/page.tsx` 필요한 범위만: 읽음 큐의 401은 현재 대기분 삭제만 하지 말고 해당 세션의 이후 see/flush도 차단하고 전역 미읽음·방 인증 실패 처리에 연결한다. 404 또는 방 종료/이탈·계정 전환 시 큐·관찰기·늦은 콜백을 정리하여 실패한 이전 메시지를 계속 보내지 않게 한다. 실제 메시지 관찰은 긴 말풍선(화면보다 큰 1000자 포함)도 화면에서 읽을 수 있는 기준으로 처리하고 숨김/포커스 상실 및 방 변경 뒤 이전 관찰 콜백은 무시한다. 401 뒤 추가 노출, 404, 오래된 콜백, 긴 말풍선·정상 짧은 말풍선, 갱신 실패와 재시도 회귀 테스트를 추가한다. 기존 미읽음·알림 정책/SQL/전송·전화/보관 정책은 변경하지 않는다. Codex 재검증 뒤 8-10으로 진행. |
| 8-10 서버 | 거래 종료 및 30일 보관 정책 | 신규 `supabase/migrations/033_property_inquiry_lifecycle.sql`, `src/lib/propertyInquiry.ts`, `src/lib/propertyInquiry.test.ts`, `src/app/api/property-inquiries/route.ts`, `src/app/api/property-inquiries/[threadId]/messages/route.ts`, `src/app/api/property-inquiries/unread/route.ts`, `src/app/api/property-inquiries/[threadId]/read/route.ts` 및 관련 테스트: 030의 서버 전용 링크로 원본 고객·매물 현재 상태를 확인한다. 둘 중 계약완료/삭제/존재하지 않음이면 기존 대화 열람만 허용, 둘 다 진행 중으로 복구되면 남아 있는 방만 재활성화. 공유 해제만으로 기존 채팅을 막지 않고 신규 문의는 기존 기준 유지. 입주·임대희망 날짜 자체는 종료 조건 아님. 서버에서 상태·전송을 일관되게 판정하며 동시 상태 변경에도 전송 정책을 유지한다. 새 마이그레이션에서 필요한 기존 RPC 갱신만 수행, 030~032 파일 원본 불변. 메시지는 작성 30일 경과 시 삭제 대상, 방은 마지막 대화(메시지 없는 방은 생성일)부터 30일 경과 시 삭제 대상. 종료도 즉시 삭제하지 않으며 동일한 보관 기준 적용, 복구해도 만료 데이터 되살리지 않음. 조회·목록 미리보기·미읽음 집계에 만료된 기록이 남지 않게 하고 읽음 기록/링크 cascade 및 마지막 메시지 요약 정합성 유지. 정기 삭제는 신설 `src/app/api/cron/inquiry-cleanup/route.ts`와 `.github/workflows/cron-inquiry-cleanup.yml`에서 기존 CRON_SECRET/APP_URL 인증 방식을 재사용하여 푸시 설정과 무관하게 주기 실행, 삭제 건수만 기록, 제한 배치·재실행 안전·실패 처리. 신규 SQL 작성만 하고 DB 적용 금지. 격리 DB에서 날짜 경계·완료/삭제/복구·공유철회·잔존 요약 제거·읽음 집계·동시 전송/정리·멱등 및 기존 권한 검증. Codex 검증 후 운영 033 적용 및 자동 정리 실행 확인 필요. |
| 8-10 서버 보완 | 신규 문의와 만료 정리 동시성·운영 안전 | 미적용 `supabase/migrations/033_property_inquiry_lifecycle.sql`, `src/lib/propertyInquiry.ts`, `src/lib/propertyInquiry.test.ts`, `src/app/api/cron/inquiry-cleanup/route.ts`, `.github/workflows/cron-inquiry-cleanup.yml` 필요한 범위: 기존 방 링크 확인과 방 유효성 판단을 정리 작업과 일관되게 처리하여 정리 직후 사라진 방 ID를 성공으로 반환하지 않도록 한다. 현재 링크 조회 후 만료 확인 사이에 삭제된 방은 새 방 생성 또는 명확한 실패 처리, 정상 재사용·중복 및 원자성 유지. 살아 있는 방의 만료 메시지 정리와 이미 진행 중인 읽음/전송의 충돌을 점검하고 명확한 결과 처리 및 동시성·정렬 경계 회귀 검증 기준 추가. 자동 삭제 cron은 운영자 승인 전 기본 OFF(명시적 INQUIRY_CLEANUP_ENABLED=true 서버 설정 시에만 실행, 기존 CRON_SECRET 인증 유지)로 하여 main 푸시만으로 실제 삭제되지 않게 한다. 법정 보존 대상과 백업 정책 확인 후에만 켠다. 030~032 원본 불변, 033 미적용, UI 변경 금지. 8-10 UI에는 만료 메시지를 기존 열린 방/목록 캐시에서도 제거하고 읽음 요청의 만료 실패가 다른 정상 메시지 읽음을 계속 막지 않게 하는 검증도 포함한다. |
| 8-10 서버 최종 보완 | 동시 문의 및 전송 정합성 | 미적용 `supabase/migrations/033_property_inquiry_lifecycle.sql`과 `src/lib/propertyInquiry.test.ts`만 필요한 범위: 기존 방 재사용 및 첫 메시지 전송, 일반 메시지 전송, 정리 작업의 잠금 획득 순서가 서로 충돌하지 않도록 일관되게 정렬한다. 기존 030의 계정별 속도 제한, 중복 요청, 원자성 및 상태 확인을 보존하며 정상 동시 사용에서 교착 없이 처리되도록 격리 DB 회귀 검증 기준을 추가한다. cron OFF는 정기 삭제만 정지시키며 033 적용 자체가 만료 조회 제외와 신규 문의 시 만료 방 삭제를 도입하므로 운영자의 보관 정책 확인 전 033도 적용하지 않는다. 030~032와 UI 변경 금지. |
| 8-10 UI | 간단한 거래 문의 안내·종료 표시 | `src/app/chat/page.tsx`, `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts` 및 관련 테스트: 8-10 서버의 실제 종료 상태와 보관 정책을 연결한다. 채팅 상단에 간결하게 “간단한 거래 문의는 채팅으로, 자세한 협의는 전화로 진행해 주세요. 대화 내용은 30일간 보관됩니다.” 안내, 입력 예시 “거래 가능 여부, 금액 협의 등을 문의해 보세요.” 진행 중 방 상단·종료 방 하단 구분(페이지 경계 포함, 서버 정렬 필요 시 8-10 서버에서 설계), 종료 방은 거래 종료 표시와 읽기 전용, 원터치 전화는 최신 공개 동의 번호가 있을 때만 유지, 복구 시 전송 활성화, 만료 방은 목록에서 제거하고 열린 방은 종료 안내 후 목록 복귀. 기존 읽음 배지/스크롤/계정 격리 유지. 033 적용 및 정리 운영 확인 전 30일 보관 확정 문구를 배포하지 않는다. 사진·파일·영구 백업·OS 푸시·상대 읽음 표시 추가하지 않음. Codex 전체 검증과 320/430px, 두 계정 및 보관 경계 검증. |
| 8-10 UI 최종 보완 | 보관 안내·목록 최신 상태 마무리 | `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts`, `src/app/chat/page.tsx`, 필요 시 `src/app/chat/[threadId]/page.tsx`만: 보관 안내는 확정한 “대화 내용은 원칙적으로 작성일로부터 30일 후 삭제됩니다.”로 맞추고 기존 NEXT_PUBLIC_INQUIRY_RETENTION_NOTICE 기본 OFF 유지. 목록 갱신이 전체 결과를 받았을 때(freshNextCursor=null) 이미 읽어 둔 예전 뒤쪽 방을 재삽입하지 않는다. 진행/종료 정렬 기준이 이동하면 낡은 페이지 커서를 재사용하지 않도록 하고, 종료·복구·만료 등 최신 서버 상태에 맞게 목록 재조회/캐시 정리. 열린 방의 만료된 메시지와 관찰 대상도 캐시에서 실제 제거되게 확인한다. 새 응답이 전체·빈 목록·종료/복구 구역 변경·만료에 대한 회귀 테스트. 032/033과 전송/읽음 서버 및 OS 푸시 변경 금지. Codex 검증 뒤 보관 정책 확정·운영 적용 안내. |
| 8-11 앱 내부 알림 디자인 | 겹침 없는 개별 알림 카드·스와이프 | `src/components/AlertBanner.tsx`, `src/components/InquiryUnreadSync.tsx`, `src/components/AlertUxHost.tsx`, `src/components/AppShell.tsx`, `src/lib/alertCounts.ts`, `src/lib/alertMessaging.ts`의 기존 deepLinkForMatchPair/deepLinkForShareAlert, `src/lib/externalMatchAlerts.ts`의 externalAlertHref, `src/lib/inquiryUnread.ts`, `src/app/globals.css`, 관련 단위 테스트 및 필요 시 신규 순수 큐 모듈: 매칭·팀공유·채팅 인앱 알림을 동일한 간결한 카드와 단일 표시 큐로 통합한다. 현재 총 건수+첫 대상 이동 대신 실제 알림별(채팅은 방별 묶음) 개별 식별자·유형·대상 링크를 만든다. 같은 대상 중복 제거, 내부/외부/공유/채팅 각 알림의 정확한 기존 상세 링크 재사용, PII·메시지 본문 표시 금지. 한 번에 한 카드만 보이고 여러 건이면 1/2 등 작은 순번 또는 다음 버튼으로 구분, 항목별 탭 시 그 대상만 이동. 상단 로그인/로그아웃·뒤로/제목 버튼을 가리지 않게 safe-area + 헤더 아래에 컴팩트 배치(320/430px, 스크롤·키보드·채팅/상세/홈). 위에서 내려오는 애니메이션, 위로 쓸어 올리거나 닫기·5초 경과 시 위로 사라지고 다음 대기 카드로 자연스럽게 전환; 사용자 실제 스크롤/탭 구분, 접근성·reduced-motion·타이머 정리. 닫기/자동 숨김은 화면 표시만 종료하며 미확인/읽음·배지 상태 유지; 같은 알림 발생 건은 자동 배너로 한 번만 표시(미확인이어도 홈/목록 재진입·새로고침·재로그인 때 재표시하지 않음). 실제 표시한 시점에 계정별 로컬 표시 이력을 남기고, 채팅은 방별 새 증가 이벤트·매칭/공유는 기존 알림 식별자와 발생 시점으로 구분한다. 아직 표시하지 않은 대기 항목은 소비하지 않고, 기존 알림이 사라지면 이력을 안전하게 정리하며 새로 발생한 별개 알림은 표시한다. 표시 이력은 읽음 기록과 독립, 계정 전환 시 큐 초기화, 비로그인/관리자에서는 표시 금지. 기존 인앱 알림의 데이터·읽음 정책·OS 푸시/SW/SQL 및 기존 화면 기능은 변경하지 않는다. 테스트: 동시 알림 2건 이상 서로 다른 정확한 링크, 같은 방/대상 중복, 스와이프 후 오동작 없는 이동, 자동 종료·다음 카드·새 알림 합류, 계정 전환, 모바일 화면 헤더 겹침 없음. Codex 전체 검사 및 화면 검증. |
| 8-11 앱 내부 알림 보완 | 표시 이력·제스처·헤더 경계 안정화 | `src/lib/inAppAlerts.ts`, `src/lib/inAppAlerts.test.ts`, `src/lib/inquiryUnread.ts`, `src/lib/inquiryUnread.test.ts`, `src/components/AlertBanner.tsx`, 필요 시 `src/lib/teamAlerts.ts`, `src/app/page.tsx`, `src/components/ui/PageHeader.tsx`: 현재 채팅 사건의 문서 내 증가 번호는 재로드 후 다시 시작하므로 계정별 영속 표시 이력과 충돌하지 않는 발생 식별자로 구분한다. 내부 알림 발생 시각이 없는 기존 데이터도 재계산 시 ID가 바뀌지 않도록 안정화한다. 현재 계정에 초기화된 알림 상태만 후보로 사용, 가려진 화면/마운트 전에는 표시 이력 기록하지 않음. 동일 이벤트 재진입·재로그인 반복 금지, 별개 신규 이벤트는 표시. 순번은 실제 1/2→2/2 또는 남은 건수로 일관되게 표시. 가로·아래 드래그/취소는 탭 이동으로 오인하지 않고 위로 쓸기만 닫는다. 홈에는 기존 브랜드/계정 버튼 및 업장명 높이가 가변이므로 고정 3.75rem만 가정하지 말고 실제 헤더 아래 기준으로 배치한다. 기존 페이지 스타일·읽음·배지·OS 푸시/DB는 유지. 테스트: 페이지 재로드 뒤 새 채팅 이벤트, 시각 없는 동일 알림, 계정 교체, 숨김/재진입, 순번, 제스처 방향, 헤더 겹침(320/430px). Codex 검증 후 다음 단계. |
| 8-11 알림 화면 최종 보완 | 고정 상세 헤더와 대기 알림 마무리 | `src/components/ui/PageHeader.tsx`, `src/components/AlertBanner.tsx`, `src/lib/inAppAlerts.ts`, `src/lib/inAppAlerts.test.ts`만 필요한 범위: PageHeader의 inline 헤더뿐 아니라 titlePlacement=below의 fixed 실제 버튼 영역에도 data-alert-anchor를 부여한다. 안전 영역이 큰 모바일에서 미측정 fallback은 safe-area와 기본 헤더 높이를 모두 반영하고, 최초 측정 전 알림이 버튼 위로 잠시 나타나지 않도록 한다. 이미 표시된 카드가 숨김 경로 진입 등으로 사라진 뒤 같은 발생 건으로 다시 나타나지 않도록 정리하되 미표시 대기 건은 유지. MAX_QUEUE 한도 밖 대기 후보는 앞 카드 종료 때 다시 합류하도록 해 표시하지 않은 알림이 누락되지 않게 한다. 기존 읽음·배지·DB·OS 푸시 및 알림 문구 유지. 실제 헤더 두 형태, 320/430px 안전영역·스크롤, 한도 초과 대기 및 숨김 경로에서 돌아오기 회귀 검증. |

- 8-11 최종 검수 후 남은 소규모 보완: `src/components/AlertBanner.tsx`에서 실제 헤더 위치가 확정되어 카드가 렌더링된 상태일 때만 표시 이력을 기록한다. 현재 이력 effect가 top=null(측정 전)이어도 실행되므로 화면 전환 직전 미표시 알림을 소비할 수 있다. 현재 경로에 해당하는 헤더 측정값을 사용하고 가려진 화면·측정 전에는 표시 기록 및 소비 금지. 이에 대한 회귀 검증만 추가하며 이미 통과한 큐·헤더 디자인은 재작업하지 않는다. 8-11 마무리 후 배포.

| 8-12 서버 | 채팅방 내 목록에서 숨기기 | 신규 `supabase/migrations/034_property_inquiry_hide.sql`, `src/app/api/property-inquiries/[threadId]/hide/route.ts`, `src/lib/propertyInquiry.ts`, `src/lib/propertyInquiry.test.ts`, 기존 문의 목록·생성 API 필요한 범위: 참여자 계정별 숨김 상태와 숨김 시점의 마지막 메시지 경계를 저장한다. 실제 방/메시지/상대방 목록·읽음 기록은 영구 삭제하지 않는다. 새 상대 메시지 또는 본인의 정상 신규 문의로 다시 표시되는 정책, 숨긴 시점 이전 미확인 배지는 제거하되 읽음으로 기록하지 않고 이후 새 메시지만 미확인으로 계산. DB 목록에서 숨김을 제외한 뒤 페이지 처리, 전체 미읽음 집계도 일치. 재요청·동시 전송·숨김 경계·재문의·양쪽 독립·계정 전환·30일 만료/방 삭제 cascade, 기존 033 종료·정리 및 권한·속도 제한 보존. 030~033 원본 변경 금지, 새 SQL 작성만, 적용은 Codex 검증 후 안내. UI는 다음 단계. |
| 8-12 서버 보완 | 빈 방·재요청의 숨김 경계 | 미적용 `supabase/migrations/034_property_inquiry_hide.sql`, `src/app/api/property-inquiries/[threadId]/hide/route.ts`, `src/lib/propertyInquiry.ts`, `src/lib/propertyInquiry.test.ts`: 마지막 메시지를 아직 보지 못한 빈 방에서 숨김 요청과 새 수신이 겹칠 때 현재 null/누락 요청의 DB 최신 메시지 fallback은 새 메시지까지 숨길 수 있다. API는 실제 목록 스냅샷의 lastMessageId 필드를 명시적으로 요구(빈 방이면 null); null은 관측 메시지 없음 경계로 해석하며 요청 처리 시점 최신 값으로 대체하지 않는다. 오래된 요청이 경계를 뒤로 이동시키지 않고 새 문의로 다시 표시한 상태를 동일 요청 재전송이 뒤집지 않게 멱등 처리한다(필요한 스냅샷/요청 식별자 계약 명시). 새로운 상대 메시지는 두 도착 순서 모두 미읽음 및 재표시 대상으로 남기고, 본인 발신/상대 목록/원본 읽음 기록은 기존 정책 유지. 격리 DB 회귀 검증: 빈 방의 첫 수신·정상 마지막 ID·오래된 재요청과 재문의, 권한 및 033 보관 유지. UI는 다음 단계, 030~033 변경 금지, 034 미적용. |
| 8-12 UI | 채팅방 스와이프 숨김 | `src/app/chat/page.tsx`, `src/components/SwipeRevealRow.tsx` 및 `src/components/ui/Modal.tsx` 기존 재사용(전역 동작 변경 금지), `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts`, `src/lib/inquiryUnread.ts` 및 관련 테스트: 채팅 목록 카드에서 스와이프 액션 “숨기기”와 확인 모달, 키보드/버튼 대체 접근. 기존 링크를 감싼 경우 SwipeRevealRow의 인터랙티브 요소 판정으로 스와이프가 막히지 않도록 일반 탭 이동과 별도 접근성 동작을 보존한다. 숨김 API에 확인 모달에서 선택한 목록 스냅샷의 lastMessageId(빈 방이면 명시적 null)와 clientRequestId를 보내며, 같은 동작의 재시도는 같은 ID 및 경계를 유지한다. 성공 응답 hidden=true일 때만 내 목록에서 제거, hidden=false이면 새 수신 등 현재 서버 상태를 재조회하여 유지. replayed 응답도 현재 상태 기준. 미읽음 즉시 갱신·진행 중 조회에서 숨긴 방이 다시 살아나지 않도록 최신 상태 동기화. 실패 시 원래 상태 유지하고 안내. 상대방 기록은 남으며 새 메시지/새 문의가 오면 다시 표시. 채팅 본문·30일 정책·다른 목록·알림 디자인 변경 금지. 320/430px, 일반 탭/세로 스크롤/스와이프, 확인/취소, 두 계정 검증. |
| 8-12 UI 보완 | 숨김 중 인증·미읽음 갱신 정합성 | `src/app/chat/page.tsx`, `src/lib/inquiryUnread.ts`, `src/lib/inquiryUnread.test.ts`, `src/components/InquiryUnreadSync.tsx`, `src/lib/inquiryClient.ts` 및 테스트 필요한 범위: 목록/더보기 401이 숨김 요청 진행 중 도착해도 clearAuth에서 숨김 모달·busy·재시도 상태를 함께 정리하여 늦은 응답이 UI를 잠그지 않게 한다. 숨김 성공(hidden=true) 시 해당 방의 오래된 미읽음 배지 및 이미 대기 중인 채팅 인앱 알림을 정리하고, 성공 이전에 시작한 전역 unread 조회 응답이 방 건수를 되살리거나 중복 팝업을 생성하지 못하게 무효화·후속 즉시 조회한다. hidden=false 응답은 경계 뒤 새 미읽음이 실제 있으면 보존, 서버의 최신 결과로 맞춘다. 404는 오래된 방을 제거하고 새 목록 조회, 실패 시 기존 상태 유지. 새 수신과 계정 전환·로그아웃 중 갱신 세대 처리 검증, 후속 정상 응답으로 새 메시지/재문의 방 다시 표시. 기존 SQL(034 포함), 30일 정책, 다른 페이지 스와이프 및 OS 푸시 변경 금지. |

| 8-13 서버 | 상대방 읽음 표시 데이터 | 신규 `src/app/api/property-inquiries/[threadId]/read-status/route.ts`, `src/lib/propertyInquiry.ts`, `src/lib/propertyInquiry.test.ts`, 필요 시 관련 응답 검증 테스트: 기존 032 `property_inquiry_message_reads` 사용, 새 SQL 불필요. 인증된 참여자 본인 발신 메시지에 한해 상대 참여자의 실제 읽음 기록 유무를 boolean으로 제공(방/메시지 소속·발신자·30일 보관 기준 확인, 숨김은 읽음으로 취급하지 않음). 읽음 확인용 요청은 읽기 전용, 최대 100개 ID 단위, withApiErrorLog·no-store, 타인 계정 ID/읽음 시각/메시지 본문 반환 금지. 기존 최신/과거/after 조회 계약과 전송·내 읽음·숨김·정리 정책 유지. 이미 보낸 메시지를 상대가 뒤늦게 확인하는 경우도 별도 현재 상태를 얻을 수 있도록 한다. DB 테이블 직접 권한 변경 및 030~034 SQL 수정 금지. 테스트: 미확인/확인, 내 발신만, 숨김과 읽음 구분, 계정별 독립, 만료, 실패/빈 응답 및 요청 검증. |
| 8-13 UI | 회색/초록 읽음 점·30분 전화 안내 | `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts` 및 필요한 순수 로직 테스트. 내 발신 말풍선의 시각 옆에 작은 회색 원(미확인)과 초록 원(상대가 실제 확인) 표시, aria-label로 의미 구분, 오류/조회 전은 확인 중/불가로 구별하며 읽음 확정은 후속 오류로 되돌리지 않는다. 기존 5초 가시 폴링과 함께 화면에 로드된 내 메시지의 상태를 갱신(100개 이하 묶음·읽음 확인된 항목 재조회 최소화, 계정/방 변경 또는 401/404/만료 시 정리). 상대 사무소명 바로 아래 연락처를 별도 버튼으로 배치 “원터치 전화걸기”, 최신 공개 동의 번호가 있을 때만 tel 연결, 번호 미공개/일시 조회 오류는 이유 안내, 로그인 전화번호 등 대체 금지. 정상 진행 방에서 마지막 실제 메시지가 내 발신이며 보낸 뒤 30분 이상 상대 응답이 없는 동안 간결한 인라인 안내 “아직 답변이 없어요. 필요하면 전화로 문의해 보세요.”와 전화 버튼(공개 번호가 있을 때만)을 표시. 상대 답변/새 발신/계약완료/만료/계정 또는 방 변경 시 안내 정리, 자동 전화/푸시/반복 팝업 금지. 기기 시간 오차·최신 발신/수신 확인 실패에 유의하며 현재 서버 상태가 최신일 때만 표시. 기존 입력창·미읽음 배지·키보드·스크롤 유지. 320/430px, 실제 두 계정 읽음 전후·공개번호 ON/OFF/철회, 29:59/30:00·답변·종료 테스트. |
| 8-13 UI 보완 | 읽음 점 순환 갱신·미응답 안내 정합성 | `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts`, `src/app/chat/[threadId]/page.tsx`만 필요한 범위: 최신 100개 미확인 메시지를 매번 재조회하면 이전 페이지의 메시지가 계속 확인되지 않을 수 있으므로 아직 조회하지 않은 항목 우선 및 제한 배치 순환으로 로드된 발신 메시지가 모두 조회 기회를 갖게 한다(확정 초록 재조회 제외, 방/계정 변경 시 순환 상태 초기화). 30분 안내는 서버 최신 lastMessage와 로컬 성공 발신을 비교하여 실제 최신 메시지 기준으로 판단하고 after 페이지가 다 도착하지 않은 경우에도 이미 도착한 상대 답변을 무시하지 않는다. 공개 번호 없는 경우 “아직 답변이 없어요.”만 표시하여 누를 수 없는 전화를 권하지 않는다. 최신 조회 실패/번호 철회/종료 시 기존 가드 유지. 100개 초과·계속 미확인·새 메시지 합류, 최신 상대 답변과 지연된 로컬 목록, 30분 경계·번호 없음 회귀 테스트. 서버 API/SQL/다른 채팅 기능 변경 금지. |

| 8-14 목록 캐시 | 고객·매물·네비 화면 전환 및 중복 요청 최적화 | `src/lib/entityCache.ts`, `src/lib/storage.ts`, `src/hooks/useEntityList.ts`, `src/components/EntityListWarmup.tsx`, `src/components/EntityRealtimeSync.tsx`, `src/lib/entityRealtime.ts`, `src/lib/auth.ts` 호출부 및 관련 신규 테스트: 기존 sessionStorage/메모리 캐시를 재사용해 같은 인증 계정의 탭 재진입 시 즉시 목록 표시, 최초 조회/캐시 미준비는 정상 로딩. 화면 진입용 조회만 최근 성공 후 약 15~30초(초기 15초 권장) TTL 내 중복 서버 요청 생략, 만료 시 표시 유지하며 백그라운드 최신 조회. 일반 강제 조회·등록/수정/삭제·팀 공유 변경·재포커스/Realtime 재연결은 정합성을 우선하여 필요한 경우 즉시 재조회. 버킷별 성공 조회 시각과 로컬 수정/Realtime 변경을 구분, 동시 요청은 계정+인증 세대+버킷 기준 합류, 오래된 계정/무효화된 응답은 캐시에 쓰지 않음. 실제 조회 실패와 정상 빈 결과 구별, 공유 철회·권한 변경 시 이전 내용 유지 금지. 로그아웃·계정 변경 시 캐시 및 진행 응답 정리, 인증 미확인 상태에는 이전 캐시 노출 금지. 민감한 고객/매물 전체 데이터를 쿠키/장기 localStorage로 옮기지 않으며 기존 저장 정책보다 보존기간 늘리지 않음. 기존 매칭·알림 정책, SQL, 인증 방식 변경 금지. 테스트: 재진입 내 요청절감·TTL 만료·동시 진입·빈 목록·실패·저장/삭제/공유 철회·계정 교체/네트워크 복구. Codex 전체 검증 및 실제 탭 전환/요청 횟수 확인. |
| 8-14 목록 캐시 보완 | 목록 최신성 및 조회 정합성 마무리 | `src/lib/storage.ts`, `src/lib/entityCache.ts`, `src/hooks/useEntityList.ts`, `src/lib/entityRealtime.ts`, `src/components/EntityRealtimeSync.tsx`, 관련 테스트: 성공한 빈 목록은 정상 반영하고 실제 조회 실패와 구분(기존 rejectSuspiciousEmptyFetch 재검토, 팀 조회 실패도 성공으로 처리하지 않음). 재연결·재포커스 시 보이는 목록 즉시 갱신. 저장·삭제·공유 변경·Realtime 무효화 이후 이전 진행 요청 결과가 최신 캐시를 덮어쓰지 않도록 버킷별 조회 세대 적용, 동일 세대만 합류. 인증 확인 전 캐시 표시 금지 및 계정 변경 시 조회/화면 상태 정리. 15초 진입 TTL과 기존 알림 주기 유지. 정상 빈 결과·실패·변경 이후 최신 반영·동시 합류·계정 전환·재연결 테스트 추가. SQL 및 채팅 캐시 변경 금지. |
| 8-14 목록 캐시 최종 보완 | 중복 통합과 최신 조회 정합성 | `src/lib/entityCache.ts`, `src/lib/storage.ts`, `src/lib/entityRealtime.ts`, `src/components/EntityRealtimeSync.tsx`, `src/hooks/useEntityList.ts`, `src/lib/entityCache.test.ts`: 현재 createCoalescedRunner는 계정/조회 세대와 무관하게 합류하고 실패도 1.5초 차단하므로 동일 계정·인증·버킷 세대에서만 합류/성공 직후 중복 생략, 변경/재연결 중 새 갱신 요청은 유실하지 말고 최신 세대로 후속 조회. 무효화된 최초 목록 조회는 최신 세대에서 제한 재시도하여 로딩에 머무르지 않게 함. 로컬 부분 갱신과 완전한 목록 조회 성공 구분, 필요 시 TTL 무효화. Realtime 실제 SUBSCRIBED 재연결 완료 시 갱신하고 계정 변경 시 구독·응답 정리. 기존 15초 진입 TTL 및 알림 갱신 주기 유지. 실패 직후 재시도, 갱신 중 변경, 계정 전환, 최초 목록과 부분 갱신 경합, 중복 복귀 이벤트 테스트 추가. SQL·채팅 캐시 변경 금지. |
| 8-14 목록 캐시 실패 UI 연결 | 실제 목록 실패 복구 마무리 | `src/app/customers/page.tsx`, `src/app/properties/page.tsx`, `src/app/navi/page.tsx`, `src/hooks/useEntityList.ts`, `src/lib/storage.ts`, `src/lib/entityCache.test.ts`: 세 목록이 훅의 loading/failed/retry를 직접 사용(기존 showEntityListLoading 재계산 제거), 최초 실패 시 불러오기 실패 안내와 다시 시도 버튼을 표시하고 정상 빈 목록과 구분. 부분 캐시는 유지하되 완전 조회 실패 안내와 재시도 가능. retryStaleFirstLoad의 peek()===null 판정을 isEntityListComplete 기준으로 변경하여 부분 캐시가 생겨도 최대 2회 재시도. 재시도 성공 및 복귀 갱신 시 실패 표시 해제. 15초 TTL·알림 주기·목록 디자인/공유 정책 유지. 테스트: 최초 빈 캐시/부분 캐시 경합과 실패→재시도→정상 빈/데이터 표시. SQL·채팅 캐시 변경 금지. |
| 8-14 채팅 캐시 | 채팅 목록 재진입 즉시 표시 | `src/app/chat/page.tsx`, `src/lib/inquiryClient.ts`, `src/lib/inquiryUnread.ts`, 신규 `src/lib/inquiryListCache.ts` 및 관련 테스트, `src/components/InquiryUnreadSync.tsx` 호출부: 로그인한 동일 계정의 최근 성공 목록을 앱 메모리에서만 재사용해 탭 반복 진입 시 즉시 표시하고 최신 조회를 백그라운드 실행(짧은 15초 TTL로 중복 조회 합류). 기존 15초 목록/5초 열린 방·미읽음 갱신 원칙 및 알림 지연 기준 유지. 미읽음·숨김·새 메시지·재문의·계약완료/복구/만료 반영, 계정별 조회 세대·TTL·페이지 커서 정합성, 401/404/로그아웃 시 이전 캐시 제거. 메시지 전문과 연락처를 장기 저장하거나 새로운 영구 캐시로 만들지 않으며 전화는 기존 최신 동의 확인 기준 유지. 실패는 가짜 빈 성공 금지, 실제 권한 상실/만료 시 옛 카드 노출 금지. 진입/복귀·숨김 후 재등장·계정 교체·응답 순서·요청 횟수 회귀 검증. 다른 페이지, SQL, 읽음 표시·알림 정책 변경 금지. |
| 8-14 채팅 캐시 보완 | 계정·갱신 세대 및 즉시 반영 마무리 | `src/lib/inquiryListCache.ts`, `src/lib/inquiryListCache.test.ts`, `src/app/chat/page.tsx`, `src/lib/inquiryClient.ts`, `src/components/InquiryUnreadSync.tsx`, `src/lib/auth.ts` 직접 호출부: 앱 전역에서 실제 계정/인증 세대 변경·로그아웃 시 목록과 진행 응답 정리(채팅 화면 밖에서도), 첫 조회/더 보기/부분 갱신 모두 현재 계정·세대·커서 확인 후 화면과 캐시에 반영. 무효화된 응답은 화면에도 적용하지 않고 필요한 최신 조회 예약. 401 전역 정리 및 해당 방 404 제거를 화면과 캐시에 동시에 반영, 늦은 응답 무시. 새 수신/전송/문의 성공은 최신 목록 갱신으로 연결하되 숨김 성공/실패와 경합 시 기존 숨김 경계 유지. 기존 subscribeMatchPoolEvents의 계약완료/복구 등 변경 신호 활용 가능 여부 확인해 필요한 경우 캐시 무효화 및 갱신, 만료 방은 재진입/주기 정리에서 제거. 5초 미읽음·열린 방, 15초 목록/진입 TTL, 30일 정책 유지. 실제 호출 경로 또는 격리 UI 테스트로 계정 전환, 401/404, 무효화 중 첫 조회/더 보기, 숨김·재등장, 탭 왕복 요청 수 확인. SQL·기존 알림 정책 변경 금지. |
| 8-14 채팅 캐시 최종 보완 | 전역 캐시와 화면 정합성 연결 | `src/lib/inquiryListCache.ts`, `src/lib/inquiryClient.ts`, `src/lib/auth.ts`, `src/components/InquiryUnreadSync.tsx`, `src/app/chat/page.tsx`, `src/lib/inquiryListCache.test.ts`: 승인된 계정+인증 세대 기준을 실제 캐시 소유 및 API 응답 처리에 적용. 인증 변경 시 이전 요청의 결과/전역 상태 변경 무시. 현재 계정의 인증 종료·방 접근 종료는 전역 캐시뿐 아니라 열린 목록에도 반영. 신규 문의/전송 성공의 목록 갱신 신호 연결(숨김 자체는 확정 이후 처리), 기존 매칭 변경 신호와 중복 요청 통합. 만료 방을 화면과 메모리에서 정리하고 재진입 시 갱신. 15초 진입 TTL·기존 폴링·읽음·숨김 정책 유지. 회귀 테스트는 실제 적용 판정과 갱신 호출을 포함. SQL 변경 금지. |
| 8-14 통합 검증 | 목록·채팅 캐시 및 알림 연결 최종 확인 | `src/app/chat/page.tsx`, `src/lib/inquiryListCache.ts`, `src/lib/inquiryClient.ts`, `src/components/InquiryUnreadSync.tsx` 및 기존 캐시 테스트 직접 호출부: 실제 화면의 조회 시작 당시 인증 세대가 현재 세대와 일치할 때만 결과 반영하도록 읽기·쓰기·합류·부분 갱신의 공통 기준을 확인하고 필요한 최소 수정. 앱 전역 정리와 화면 이벤트, 300ms 통합의 계정 변경 시 예약 정리 및 후속 갱신을 확인. 고객/매물/네비/채팅 탭 왕복, 실패 후 재시도, 새 메시지·읽음·숨김·계약 상태 전환, 계정 변경을 격리 환경 또는 정상 로그인 실사용 검증으로 확인하고 요청 수 기록. 15초 진입 TTL 및 5초/15초/30초 기존 알림 주기 유지. `src/lib/inquiryListCache.test.ts:258`의 prefer-const lint 오류 수정 및 전체 검증 재실행. SQL/환경변수 변경 금지. 운영 확장성은 전체 기능 완료 후 별도 부하 측정과 인덱스/매칭 비용 점검. |
| 8-15 채팅 즉시 전송 UI | 서버 응답 전 내 말풍선 표시 및 안전한 재전송 | `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts`, `src/app/api/property-inquiries/[threadId]/messages/route.ts`, `src/lib/propertyInquiry.ts`, `src/lib/propertyInquiry.test.ts`: 보내기 클릭 즉시 검증된 본문을 로컬 임시 말풍선으로 표시하고 입력창을 비우며 하단 스크롤, 전송 중 작은 상태 표시. 서버 확인 메시지와 임시 상태를 분리(커서/읽음 조회/미읽음/30분 안내/서버 기록에는 확정 메시지만). 기존 clientRequestId 멱등 규칙 및 1건 진행 중 중복 클릭 방지 유지. 성공 응답은 임시 말풍선을 서버 ID/시각의 확정 메시지로 교체하고 기존 회색→초록 읽음 점 유지. 폴링이 먼저 저장된 내 메시지를 받는 경우에도 중복 표시하지 않도록 기존 DB client_request_id를 내 발신 DTO에만 선택적으로 연결(상대 요청 식별자·계정 ID 노출 금지), 본문/시각 유사성으로 추측해 합치지 않음. 전송 실패는 임시 말풍선에 오류 표시 및 다시 보내기/취소, 동일 본문·동일 요청 ID로 재시도; 새 초안 보존. 429 대기·409 종료 재조회·401/404 정리, 계정/방/인증 세대 변경과 이탈 후 응답 무시, 임시 상태는 메모리만 사용. 기존 5초 폴링·15초 목록·300ms 갱신·30일 정책·서버 저장 및 속도 제한 유지, SQL/환경변수 변경 금지. 테스트: 지연 응답 이전 즉시 표시, 성공/실패/재시도/중복 방지, 폴링 선도착, 동일 본문 별개 전송, 새 초안, 종료/인증 변경, 429, 발신 요청 ID 공개 범위, 320/430px 스크롤. Claude 구현·테스트 작성, Codex 전체 검증. |
| 8-15 채팅 즉시 전송 보완 | 거래 종료 시 재전송 제한 및 취소 안내 | `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts`: 일반 전송과 실패 말풍선 재전송에 같은 진행 중/최신 상태/429 조건 적용, 계약 종료 확인 시 다시 보내기 버튼 비활성 및 재전송 함수에서도 차단(복구되어 정상 조회 성공 시 재활성). 실패 말풍선 취소는 내 화면의 임시 항목 정리이며 이미 서버에 저장된 메시지 취소/삭제가 아님을 짧게 안내. 기존 초안 보존, 동일 요청 ID, 폴링 병합, SQL·서버 정책·캐시/알림 주기 유지. 관련 테스트 추가. Codex 8-15 검증: 전체 968건 통과, lint 오류 0/기존 경고 16, build 성공, 격리 Chromium 실제 채팅 페이지(320/430px, 모의 API)에서 즉시 표시/실패 차단/동일 ID 재시도/단일 확정/새 초안 보존 확인. 실제 모바일 CSS 레이아웃·운영 계정 확인은 남음. |
| 8-16 주소·입력 UI 개선 | 신규 매물 주소 기본값·동호 배치·모바일 키패드 개선 | `src/lib/propertyRoomNo.ts`, `src/lib/propertyRoomNo.test.ts`, `src/lib/duplicateEntity.ts`, `src/lib/duplicateEntity.test.ts`, `src/components/PropertyUnitAddressField.tsx`, `src/components/PropertyEditor.tsx`, `src/components/PropertyRegistrationFlow.tsx`, `src/lib/registrationFlow.test.ts`: 신규 직접 입력의 건물명 없음/동 없음은 기본 OFF, 호 지하도 OFF(지상), 건물명·동·호 입력칸이 기본 보임. 실제 본번 입력 후 펼쳐지는 조건 유지(빈 기본 구조를 기존 입력값으로 오인하지 않도록). 건물명 전폭, 동·호 동일 폭 한 줄; 각 제목 오른쪽에 건물명 없음/동 없음/지하 체크, 동 없음 선택 시 동 입력 숨김·호 전폭 확장 및 동 없음 해제 조작 유지, 지하 선택 시 호 입력 유지. 기존 저장값·인테이크의 동 미확인/지하 충돌·호실 정규화·토지/건물 제외·필수 검증 유지, 건물명과 호를 새 필수 항목으로 만들지 않음. 동/호는 문자열 저장 유지, 기본 inputMode=numeric과 A/B동·문자 호 입력을 위한 명시적 문자 키패드 전환 수단(붙여넣기 포함), 본번/부번·금액 숫자 키패드 유지. `src/components/PhoneInput.tsx`, `src/components/ui/Input.tsx` 및 직접 호출부(`CustomerFormFields.tsx`, `PropertyEditor.tsx`, `src/app/account/edit/page.tsx`, `src/app/signup/page.tsx`): 전화 type=tel/inputMode=tel, 16px 중심의 글자 크기·간격·패딩 조정, 두 칸 전화번호 전체 표시 및 320px 좁은 폭 필요 시 세로 배치; 공통 Input 전역 디자인 변경 금지, 하이픈 포맷·전화 검증·선행 0 유지. 평형·방수 등 실제 숫자 입력은 기존 의미와 소수 허용 범위에 맞게 키패드 설정 확인. 테스트: 신규 기본값, 기존/인테이크 주소 보존, 없음 토글·동호/지하 정규화·유효성·전화 입력 형식, 320/430px 넘침·키패드·터치 검증. SQL/공유/매칭/알림 변경 금지. |
| 8-17 고객·매물 목록 공유 필터 | 세 탭 제거하고 하나의 전체 목록과 검색 옆 필터 | `src/app/customers/page.tsx`, `src/app/properties/page.tsx`, `src/components/ShareTabBar.tsx`, `src/components/CustomerSearchInput.tsx`, `src/components/ListShareChips.tsx`, 신규 `src/components/ShareFilterControl.tsx`, `src/hooks/useShareTab.ts`, `src/lib/networkShare.ts`, `src/lib/networkShare.test.ts`, `src/lib/duplicateEntity.ts`, `src/lib/duplicateEntity.test.ts`, `src/components/ListScrollShareTarget.tsx`, `src/app/customers/new/page.tsx`, `src/app/properties/new/page.tsx`: 상단 3개 탭 제거, 검색칸을 유연하게 줄이고 같은 줄 오른쪽에 현재 필터가 보이는 필터 버튼(전체 기본, 협업 공유중, 팀 공유중, 비공유, 계약완료). 전체는 접근 가능한 진행 항목 최신순, 계약완료는 하단 별도 구역(완료일 최신순), 한 원본은 한 번만 표시. 협업·팀 동시 ON은 각각의 공유 필터에 포함하고 전체에서 중복 금지, 비공유는 둘 다 OFF인 진행 건, 계약완료는 별도 필터. 기존 카드 공유 칩으로 실제 두 공유 상태 표시, 소유권·팀 숨김·공유 토글·스와이프·계약완료/복구/삭제·알림 배지/링크 유지. 기존 팀만 공유 동일 호실 묶음 카드 정합성 유지(전체/팀 필터에서 같은 원본 중복 없음, 협업 ON 원본을 임의로 합치지 않음), 묶음 검색/원본 scrollShare 도착 유지. 기존 shareTab URL 호환(명시된 기존 shared/team/private는 대응 필터, 새 진입은 전체), 신규 등록 후 저장값 기준 카드가 보이는 전체 목록으로 이동, 공유 상태 변경 후 전체에서 카드가 사라지지 않음; 특정 필터에 맞지 않으면 자연스럽게 제외. 기존 classifyShareTab의 저장/권한 의미를 바꾸지 말고 별도 필터 판정 도입. 검색과 필터는 앱에 이미 로드된 목록에서 처리해 새 서버 요청을 만들지 않음. 테스트: 공유 4조합·완료, 검색 교집합, 정렬/중복/묶음, 구 URL·알림 이동/권한, 320/430px 검색+필터. SQL·서버 매칭/공유 규칙·TTL·푸시 정책 변경 금지. |
| 8-17 알림 링크 보완 | 검색 중에도 알림 대상 카드 위치 이동 | `src/app/customers/page.tsx`, `src/app/properties/page.tsx`, `src/components/ListScrollShareTarget.tsx`, 관련 `src/lib/networkShare.test.ts`/`src/lib/duplicateEntity.test.ts`: 현재 scrollShare는 필터만 맞추므로 검색어가 대상(묶음이면 구성원 모두)을 가리고 있을 때 카드가 렌더되지 않아 스크롤 실패. 신규 알림 대상 이동 시 접근 가능한 원본 또는 기존 묶음의 실제 표시 여부를 확인, 검색이 가리는 경우에만 검색을 해제하고 현재 필터가 맞지 않으면 전체로 전환한 뒤 DOM에 대상 생성 확인 후 스크롤. 일반 검색/필터 변경은 건드리지 않음, 같은 알림에 과도한 반복 자동 이동 금지, 대상이 없거나 접근 불가면 기존 권한 유지. 테스트: 필터만 불일치/검색만 불일치/둘 다 불일치/이미 보임/묶음 원본/미로드·대상 없음. 기존 알림 확인 처리는 카드 열기에서만, 스크롤만으로 읽음 처리하지 않음. SQL·서버 요청·알림 정책 변경 금지. Codex 8-17 검사: 전체 997건 통과, lint 오류 0/기존 경고 16, build 성공, 격리 Chromium 320/430px 실제 필터/검색 컴포넌트 및 빌드 CSS에서 동일 행·44px·5개 메뉴·넘침 없음, 필터 불일치 시 전체 전환 및 스크롤 확인(검색 미포함 fixture). |
| 8-18 채팅 표시 및 안내 개선 | 짧은 입력 문구·줄바꿈·하루 한 번 안내 | `src/app/chat/page.tsx`, `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts`, 신규 `src/components/InquiryGuideNotice.tsx`, 신규 `src/lib/inquiryGuideNotice.ts` 및 `src/lib/inquiryGuideNotice.test.ts`, `src/app/globals.css`(이 안내 전용 모션 필요 시), `package.json` 테스트 등록: 입력 placeholder는 '문의 내용을 입력하세요.'로 단축(긴 상담 안내를 입력칸에 넣지 않음). 채팅방 공개 고객/매물 요약과 목록의 핵심 물건 정보가 320/430px에서 잘리지 않도록 truncate 제거·min-w-0·break-words/자연 줄바꿈, 상호·전화·미읽음·날짜 정렬 유지. 메시지 미리보기는 필요한 경우 1~2줄 말줄임 유지(전체 메시지는 대화방에서 볼 수 있음). 긴 입력은 기존 최대 1000자·textarea 높이/스크롤과 전송 유지. 기존 '간단한 거래 문의는 채팅으로…' 및 활성화된 30일 보관 안내는 로그인 계정별 해당 기기의 마지막 표시 시각만 기록해 최초 진입 및 24시간 경과 이후 한 번 표시(목록/방에서 공통, 데이터/연락처 영구 저장 금지), 상단에서 내려와 약 5초 뒤 위로 사라짐, 닫기/위 스와이프 가능, 헤더·전화·메시지 입력 및 알림 방해 금지, prefers-reduced-motion 존중, 가려진 화면에서 표시 이력 소비하지 않음. 정보 버튼 등 간결한 재확인 수단으로 안내/보관 문구 언제든 열람 가능. 보관 기능·환경변수 스위치·실제 삭제 정책 변경 금지. 테스트: 계정별 24시간 경계·재진입/닫기/복귀/수동 재확인, 공개 문구와 보관 설정, 320/430px 긴 요약/입력/스크롤 및 즉시 전송/읽음/전화 회귀. SQL·채팅 캐시·서버/알림 정책 변경 금지. |
| 8-18 읽음 점 표시 보완 | PC·Android·iOS 발신 읽음 점 일치 | `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts`, `src/app/api/property-inquiries/[threadId]/read-status/route.ts` 및 `src/lib/propertyInquiry.ts` 호출부(조회 원인 확인만, 실제 불일치 발견 시 최소 수정): PC에서 회색 점이 보이지 않는다는 사용자 보고. 현재 ReadDot은 PC/모바일 공통, 서버 확인 전/조회 오류는 8px 연한 빈 원, 정상 미읽음은 회색, 읽음은 초록. 실제 PC/320/430px 브라우저에서 발신 직후·5초 조회 후·상대 읽음 후 DOM/색/크기 및 read-status 정상 응답을 확인하여 원인을 구별. 서버 전송 성공 직후에는 읽음 확인 대기 표시도 충분한 대비의 회색 점으로 표시하되 접근성 이름/툴팁은 확인 중, 실제 미읽음은 회색, 확정 읽음만 초록, 조회 실패는 구분되는 테두리 등 명확한 상태(미읽음으로 단정 금지). 점 크기·대비를 모바일 및 PC에서 가독성 있게 개선하고 시간 글자와 겹치지 않게 함. 임시 전송중/실패 말풍선에는 확정 읽음 점 없음. 5초 폴링·100개 순환·확정 초록 유지·계정/방 변경 정리·기존 읽음/알림 정책 유지, 추가 반복 호출 금지. 테스트: 지연/정상/실패/읽음/확정 상태 유지 및 PC·모바일 실제 렌더링, CSS와 응답 오류 구분. 운영 Android 테스트 가능, iOS 실기기 미보유는 추후 검증으로 남김. SQL/환경변수 변경 금지. |
| 8-18 채팅방 메시지·읽음 캐시 | 채팅방 왕복 시 대화와 읽음 점 즉시 복원 | `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryClient.ts`, `src/lib/inquiryClient.test.ts`, `src/lib/inquiryListCache.ts`, `src/lib/auth.ts` 직접 정리 호출부, 신규 `src/lib/inquiryThreadCache.ts` 및 `src/lib/inquiryThreadCache.test.ts`, `package.json`: 현재 8-14는 채팅 목록만 캐시하고 방 페이지의 messages/readView는 진입마다 초기화됨. 동일 인증 계정·세대·방의 최근 성공 확정 메시지와 확인된 읽음 상태를 앱 메모리에만 제한 보관(최근 최대 5개 방, 방별 최신 최대 100개 확정 메시지, 마지막 접근 5분 경과 제거; local/sessionStorage·쿠키·Service Worker 영구 저장 금지). 재진입 즉시 캐시 메시지/이미 확인된 초록 점 표시, 서버 최신 페이지를 기존 진입 조회 1회로 백그라운드 확인해 권한·거래 종료/복구·만료·새 메시지 및 실제 커서를 다시 확정. 캐시 본문은 임시 표시이고 서버 최신 확인 전에는 전화번호 공개/발송 활성/30분 안내/새 읽음 저장을 최신처럼 확정하지 않음; 공개 전화번호는 캐시에 보존하지 않음. 과거 더 보기 커서는 서버가 확인한 경계만 사용, 제한 트리밍 때 임의 커서 만들지 않음·누락/중복 방지. 읽음 성공 기록(특히 초록)은 재진입 후 유지, 미확인/오류는 회색 확인 중 상태와 구분, 최신 첫 조회 후 기존 읽음 갱신 사이클에서 필요한 내 발신만 즉시 확인(이미 최근 확인했으면 중복 생략, 5초 주기 유지, 100개 순환 유지). 확정 메시지 저장/폴링/읽음 결과에서만 캐시 갱신, 임시 전송함/실패 초안은 캐시에 넣지 않음. 인증 세대·방/계정 전환·401/404·로그아웃·만료 때 캐시/이전 응답 정리, 화면 이탈 뒤 오래된 응답이 다른 세대 덮지 않게 함. 30일 기준으로 매 읽기/갱신 정리, 인앱 배지·15초 목록 캐시·300ms 통합·기존 5/15/30초 폴링·OS 푸시 유지. 테스트: 같은 방 캐시 즉시 표시, 확인된 초록 유지/새 읽음 갱신, 재진입/계정·방 변경·401/404·만료·상한·실패/복구, 페이지 커서/전송 중복 및 신규 알림 회귀; 격리 PC/320/430px에서 실제 왕복 표시와 조회 수 확인. SQL/환경변수 변경 금지. |
| 8-18 채팅방 캐시 보완 | 잠정 화면 조회 제한과 인증 세대 정합성 | `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryThreadCache.ts`, `src/lib/inquiryListCache.ts`, `src/lib/inquiryClient.ts`, 관련 `inquiryThreadCache.test.ts`/`inquiryClient.test.ts`: 재진입 잠정 표시 중 이전 메시지 더 보기가 활성인 것을 격리 UI에서 확인. 최신 페이지 확인 전에는 과거 조회 버튼과 함수, 읽음 상태 조회/저장 차단(입력 초안 작성은 유지); 확인 성공 뒤 정상 활성. 기존 5초 주기에서 중복 확인하지 않도록 최초 읽음 조회와 폴링 합류/최소 간격 유지. 실제 조회 시작 계정·인증 세대·방 기준을 최신/이후/과거/읽음 응답 및 캐시 저장에 일관 적용하고 세대 전환 시 busy/진행 상태 정리, 늦은 응답 무시; 현재 계정의 방 404가 목록 쪽에서 발생해도 해당 방 캐시 정리. 캐시 상한/전화 미보존/30일·5분 정리, 기존 정책·SQL 유지. 테스트: 잠정 상태 과거 조회 차단→확인 후 활성, 세대 변경·재진입·동시 폴링/읽음·404 제거. Codex 8-18 캐시 검사: 전체 1037건 통과, lint 오류 0/기존 경고 16, build 성공. 실제 채팅 페이지+빌드 CSS 격리 320/430에서 캐시 메시지·초록 즉시 표시, 전송 차단·전화 숨김·초안 보존·확인 후 전송 활성, 두 진입 최신 조회 2회/읽음 1회 확인; 과거 조회 버튼만 미제한. |
| 8-18 채팅방 캐시 마무리 | 방 전환 시 읽음 조회 잠금 초기화 | `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryThreadCache.test.ts`: 방/계정 전환 초기화 효과에서 readCheckBusy가 남지 않도록 정리하고, 기존 세대 응답은 새 세대 진행 상태에 영향 없이 무시. 실제 인증 세대 변경 시 최신 페이지 확인 전까지 동일 방의 이전 확정 상태를 새 확정으로 취급하지 않도록 현재 세대 확인 기준에 맞춰 제한 상태와 재확인 연결(초안은 같은 방/계정 내 보존). 5초 읽음 확인 최소 간격과 기존 캐시/서버 정책 유지. 새로운 대규모 리팩터링 금지. 관련 회귀 테스트. Codex 8-18 보완 검증: 전체 1040건 통과, lint 오류 0/기존 경고 16, build 성공. 실제 채팅 페이지 격리 320/430px에서 캐시 메시지·초록 즉시 표시, 확인 전 전송/과거 조회 비활성·전화 숨김, 이후 재활성, 초안 보존, 두 진입 최신 조회 2회/읽음 1회/과거 조회 0회 통과. SQL/환경변수 변경 없음. |
| 8-19 스마트폰 알림 아이콘 | Android/iOS PWA 알림용 아이콘 분리 | `public/icon.svg` 기존 현장동선 디자인 참고, 신규 `public/notification-badge.svg` 및 `public/notification-badge-96.png`(96×96 투명 배경, 흰색 단색의 단순한 현장동선 심볼, 작은 크기 가독성/알파 확인), `public/sw.js`, `src/lib/webNotifications.ts`, `src/lib/swNotificationClick.test.ts`: 현재 showNotification의 icon과 badge가 동일한 불투명 앱 PNG를 참조하여 Android 상단 단색 마스킹 시 흰 네모로 보일 수 있음. 컬러 icon은 기존 앱 아이콘, badge는 전용 투명 PNG로 구분하고 버전 캐시 갱신 검토. 브라우저 Notification에도 지원하는 옵션 적용, 지원하지 않는 iOS/Android 환경은 자연스러운 기본 아이콘 사용. 기존 홈 화면 앱 아이콘/manifest/이름/푸시 권한/구독 유지, 기존 알림 클릭 경로 및 SW 창 선택 유지. 테스트: PNG 투명 영역 및 작은 크기 확인, SW push 옵션·링크 회귀, Android 실제 상단 알림 확인, iOS 설치 PWA는 테스트 가능한 기기 확보 후 확인. SQL/환경변수/발송 주기 변경 금지. |
| 8-19 알림 아이콘 로고 보완 | 기존 현장동선 로딩 아이콘과 통일 | 사용자 확정: `public/icon-192.png`의 파란 배경·현장동선 2×2 글자 로고를 원본으로 사용. `public/notification-badge.svg`, `public/notification-badge-96.png`, `public/sw.js`, `src/lib/webNotifications.ts`, `src/lib/swNotificationClick.test.ts`: 기존 4점 심볼 대신 원본의 현장동선 글자 형태를 유지한 흰색 단색 알림 전용 마스크(96×96 RGBA, 파란 배경/외곽 배경/그림자 제거, 실제 투명 영역 확보). 16/24/48px 어두운 배경에서 글자 형태·가독성 검토, 가늘거나 복잡하면 획을 단순화하되 독립적인 4점 심볼로 바꾸지 않음. 컬러 앱 아이콘(`icon-192.png`), 로딩 이미지, manifest는 그대로 유지. badge 자산 버전 갱신 및 SW/페이지 알림 적용, 기존 클릭·tag·푸시 정책 유지. PNG/SVG 단색·투명·크기 및 시각 검증, Android 실제 상단 및 iOS는 기기 확보 후 확인. SQL/환경변수 변경 금지. |
| 8-17 공유중·비공유 두 목록 재구성 | 사용자 정정: 전체 통합 대신 두 탭과 공유 세부 필터 | `src/app/customers/page.tsx`, `src/app/properties/page.tsx`, `src/lib/networkShare.ts`, `src/lib/networkShare.test.ts`, `src/hooks/useShareTab.ts`, `src/components/ShareFilterControl.tsx`, 신규 `src/components/ShareCategoryTabs.tsx`, `src/components/ListScrollShareTarget.tsx`, `src/lib/duplicateEntity.ts`/ `src/lib/duplicateEntity.test.ts`, 두 신규 등록 페이지: 이전 8-17의 단일 전체 목록 UI 요구는 이 행으로 대체. 고객·매물 각각 상단 두 탭만 표시(공유중 / 비공유), 공유중은 진행 중 협업 ON 또는 팀 ON 항목을 한 원본 한 번만, 비공유는 두 공유 OFF 진행 건과 하단 계약완료 구역(기존 정렬/복구 유지). 공유중 탭에만 검색 오른쪽 세부 필터: 모두(해당 공유중 전체 기본), 둘 다 공유중(두 ON), 협업만 공유중(협업 ON/팀 OFF), 팀만 공유중(팀 ON/협업 OFF) — 세 세부 분류는 상호배타; 비공유 탭은 검색창 전폭. 기본 진입은 공유중의 모두(가정), 새 등록은 실제 저장 상태에 맞는 탭으로 이동. 탭/필터 건수는 원본 단위, 기존 팀만 공유 호실 묶음은 공유중 모두/팀만 필터에서 유지; 협업 ON 원본은 개별 표시. 표시된 카드의 두 공유 칩·소유권·권한·토글·스와이프·계약완료/복구/삭제 그대로, 서버 매칭 및 DB 분류(classifyShareTab 등) 변경 금지. URL 새 탭/세부필터를 일관 파싱/저장, 기존 shareTab=shared/team/private 및 shareFilter=all/shared/team/private/completed 링크 호환; 기존 완료 링크는 비공유 하단으로. 알림 scrollShare는 실제 대상의 공유 여부 탭 및 필요한 세부 모두로 이동, 필요 시 검색만 해제, 묶음 원본 포함 및 스크롤 한 번·카드 열기 전 읽음 처리 없음. 검색/필터는 로드 목록에서 계산, 추가 서버 조회 금지. 테스트: 4 공유 조합+완료, 탭/세부 상호배타·정렬/중복/묶음·등록/상태 변경/구 링크·검색+알림 도착, 320/430px. SQL·권한·캐시 TTL·매칭·푸시 변경 금지. 현재 진행 중인 8-19 로고 보완을 먼저 검증 후 이 작업을 실행, 이어서 8-19 배지 동기화. |
| 8-19 스마트폰 알림 배지 동기화 | 앱 확인 상태와 OS 알림센터·홈 화면 배지 일치 | `src/components/AlertUxHost.tsx`, `src/components/WebNotificationSync.tsx`, `src/lib/webNotifications.ts`, `src/lib/webPushSend.ts`, `public/sw.js`, `src/components/ServiceWorkerRegister.tsx`, `src/lib/teamAlerts.ts`/ `src/lib/alertCounts.ts`/ `src/lib/externalMatchAlerts.ts`/ `src/lib/inquiryUnread.ts` 읽음 스냅샷 호출부, 신규 `src/components/NativeNotificationBadgeSync.tsx`, `src/lib/notificationBadgeSync.ts` 및 `src/lib/notificationBadgeSync.test.ts`, `src/lib/swNotificationClick.test.ts`, `package.json` 테스트 등록: 현재 계정의 실제 확인/읽음 완료 상태를 기준으로 이미 확인한 OS 알림만 정리. 기존 서버 match/newMatch/share 태그와 페이지 Notification 태그 구조 확인, 발송/수신 경로에서 유형·대상·방향 및 안전한 계정 귀속 식별 정보 일관되게 연결(상대 원본/개인정보 추가 노출 금지); ServiceWorkerRegistration.getNotifications 및 Notification.close로 해당 알림만 닫고, 페이지 Notification 객체도 관리. 앱 내부 알림 카드 닫기/상단 스와이프/자동 숨김은 읽음이 아니므로 OS 알림·배지 제거 조건으로 쓰지 않음. 초기 미로드·조회 실패·다른 계정·정체 확인 불가한 레거시 알림은 잘못 삭제하지 않음, 여러 방향/대상과 새 수신 경계 유지. 확인 상태 변경/앱 복귀/Service Worker 준비 시 기존 스냅샷만 활용해 재계산(별도 서버 폴링 추가 금지). iOS 설치 PWA 등 Badging API 지원 환경에서는 기존 앱 미확인 집계(고객/매물/네비 및 채팅)로 setAppBadge, 확정 0일 때 clearAppBadge; Android는 지원 여부 확인, 미지원 런처는 해당 시스템 알림 정리로 배지 갱신을 유도하며 숫자/점 표시 OS 재량 명시. OS에서 알림을 직접 닫는 동작은 앱 읽음으로 자동 처리하지 않음. 로그아웃/계정 전환 시 이전 계정 배지/예약 정리 및 세대 차단. 현재 OS 푸시 발송 대상 자체는 확대하지 않음(현재 없는 채팅/외부 푸시 신규 발송은 별도 작업), 앱 내부 알림·기존 5/15/30초 주기·푸시 발송 기록·클릭 경로 유지. 검증: 일부 확인 시 해당 알림만 제거/남은 알림 유지, 전부 확인 시 배지 0, 조회 실패/첫 스냅샷/계정 전환/새 알림 경합, API 미지원/권한 미허용, 기존 클릭 회귀. Android 및 iOS 실기기 검증 목록 작성; iOS 기기 미보유인 현재는 모의 API로 검증하고 실제 기기 확인을 남김. SQL/환경변수 변경 금지. |
| 8-19 알림 배지 정합성 보완 | 배포 전 필수: 실제 확인과 알림 발생 건·계정 준비 상태를 구분 | `src/lib/notificationBadgeSync.ts`, `src/components/NativeNotificationBadgeSync.tsx`, `src/lib/teamAlerts.ts`, `src/lib/externalMatchAlerts.ts`, `src/lib/webNotifications.ts`, `src/components/WebNotificationSync.tsx`, 관련 테스트: 현재 observed 태그 Set은 확인 후에도 영구 보존되어 같은 태그의 후속 알림까지 닫을 수 있고, 공유 철회·매칭 조건 변경에 의한 unseen 삭제도 실제 읽음으로 오인한다. 실제 markShareSeen/markMatchSeen 확인 사건과 발생 건을 구분하여 현재 계정에서 확인된 해당 알림만 닫기(기존 태그 양방향은 양쪽 미확인 보존, 같은 태그 후속 수신은 보존, 필요 시 발송/수신에 발생 식별 정보 추가하되 기존 클릭·발송 기록 유지). getTeamAlertsOwner로 현재 계정 스냅샷 보장, 외부 baselineDone만으로 확정하지 말고 validatedFor 기반 성공 준비 상태 및 알림 구독 반영(검증 성공 후 내용 동일해도 준비 상태 변경 전달). 계정 A→B 직접 변경 및 인증 세대 변경 시 기존 배지 정리, 이미 시작된 비동기 badge 호출의 완료 순서로 이전 값이 복원되지 않도록 직렬화/최신 상태 재반영, 언마운트에서 늦은 결과 차단. 페이지 알림 객체 교체/계정 경합도 안전하게 처리. WebNotificationSync도 팀 상태 소유 계정 확인 및 전환 시 이전 기준 초기화. 테스트: 실제 확인 vs 공유 철회/매칭 소멸, 같은 태그 후속 알림, 양방향, 초기 외부 기준 저장값만 있고 아직 서버 확인 전인 경우, 동일 내용 첫 성공, 직접 계정 전환·늦은 badge 호출, 0 및 API 미지원, 클릭 회귀. 서버 폴링/발송 대상·주기/SQL/환경변수 변경 금지. |
| 8-19 배지 생명주기 마무리 | 실제 AuthGate 재마운트에서도 로그아웃 및 계정 전환 배지 정리 | `src/components/AppShell.tsx`, `src/components/AlertUxHost.tsx`, `src/components/NativeNotificationBadgeSync.tsx`, `src/lib/notificationBadgeSync.ts`, `src/lib/notificationBadgeSync.test.ts`: AuthGate는 세션 키가 바뀌면 자식 트리를 재마운트하므로 현재 NativeNotificationBadgeSync의 sessionRef/writer가 초기화되어 로그아웃 후 0 요청이 누락되고 이전 writer의 진행 중 호출과 새 writer가 경합할 수 있음. NativeNotificationBadgeSync만 AuthGate의 keyed subtree 밖의 안정적인 앱 전역 위치로 옮기거나 동등한 지속 생명주기 보장(다른 UI/인증 게이트 변경 금지). 동일 문서 내 배지 writer가 리마운트/StrictMode까지 순서 보장하고 이전 호출 완료 후 최신 상태 반영, 초기 비로그인 확정 상태의 잔여 배지 정리(인증 미확정 부팅은 0으로 오인하지 않음). 실제 계정 전환 및 로그아웃, 로그인·부팅, 재마운트 경합을 모의 API로 검증. 기존 실제 확인 사건/계정 및 시각 검증·미확정 집계·클릭·폴링·SQL/환경변수 유지. |
| 8-19 배지 인증확정 마무리 | 최초 비로그인과 인증 미확정을 정확히 구분 | `src/components/NativeNotificationBadgeSync.tsx`, `src/lib/auth.ts`, 필요 시 `src/components/AuthGate.tsx`의 기존 세션 확인 전달 경로, `src/lib/notificationBadgeSync.test.ts`: 실제 컴포넌트 격리 Chromium 검증에서 getCurrentUser가 null로 확정된 모의 비로그인에서도 clearAppBadge 호출 0회 재현. stale 비교의 optional chaining 결과 undefined와 cur.userId null 불일치가 원인. 단순 null 정규화만 하면 getCurrentUser가 2초 timeout·오류도 null로 반환하여 미확정 상태에서 배지를 지우게 됨. 기존 인증 확인 흐름에 확정 상태(확정 비로그인/로그인/미확정)를 명시적으로 구분해 전달하고, 조회 timeout·오류·늦은 응답은 미확정으로 유지, 배지 쪽 추가 중복 인증 요청을 제거 또는 기존 확인에 합류. 로그인·로그아웃·직접 계정 전환과 앱 전역 writer 유지. 테스트: 실제 컴포넌트/브라우저 모의 API에서 초기 확정 비로그인 clear 1회, timeout·오류 clear 0회, 늦은 인증 복원/계정 변경, 로그아웃 clear, 재마운트. 기존 인증 가드·세션 정책·알림 발송/폴링·SQL/환경변수 변경 금지. |
| 8-19 배지 인증 응답 오류 구분 | 정상 비로그인만 확정, 이전 조회는 무시 | `src/lib/auth.ts`, `src/lib/notificationBadgeSync.ts`, `src/components/NativeNotificationBadgeSync.tsx`, `src/lib/notificationBadgeSync.test.ts`: 격리 Chromium 실제 getCurrentUser/getAuthResolution에서 정상 session:null/error:null → signedOut 정상, 그러나 session:null/error 객체가 반환된 경우에도 signedOut 재현(예외 throw와 timeout은 unknown 정상). Supabase 응답 error를 반드시 판정에 포함하고 정상 완료만 확정. 시작 인증 세대 및 조회 순서가 달라진 늦은 응답은 확정 상태를 변경하거나 현재 계정 상태를 초기화하지 않게 차단. 명시적 로그아웃/계정 전환은 기존 전역 writer로 즉시 처리. 실제 auth 함수에 반환 error/throw/timeout/정상 null 및 늦은 응답 모의 테스트를 추가(순수 진리표 또는 소스 계약만으로 완료하지 않음). 배지 쪽 추가 인증 요청 없이 실제 컴포넌트 초기 확정 0 1회/미확정 0회/로그아웃 0 검증. 기존 인증 가드·세션 정책·발송/폴링·SQL/환경변수 유지. |
| 8-19 인증 성공 응답 세대 보호 | 현재 인증 세대의 성공 결과만 반영 | `src/lib/auth.ts`, `src/lib/notificationBadgeSync.test.ts`: 직전 보완은 비로그인·예외 결과의 isLateResponse만 적용했으며 세션/프로필 성공 처리 경로에는 동일한 보호가 누락됨. 성공·실패·fallback을 포함한 모든 비동기 인증 결과는 시작 세대 및 조회 순서가 현재와 일치할 때만 상태에 반영하도록 방어적으로 통일. 동기 저장 세션 사용 흐름도 신규 조회와 일관되게 보호하고, 현재 인증 상태 변경이 발생하면 기존 구독 경로에서 반영. 기존 로그인/로그아웃 및 프로필 복원 정책과 서버 요청·SQL·환경변수는 유지. 정상 세션 복원 및 모든 응답 경로의 세대 가드 회귀 검증, 배지 컴포넌트 검증 유지. |
| 8-20-1 | 채팅 목록·채팅방 캐시 첫 화면 표시 | 아래 8-20 세부 계획의 1단계만 구현. 동일 계정·인증 세대의 캐시가 있으면 최초 화면부터 표시하고 백그라운드 최신 조회, 캐시 미적중 시에만 로딩. 완료 검증 후 8-20-2. |
| 8-20-1 보완 | 최초 화면 캐시 소유 경계 및 만료 정합성 | 8-20-2 선행 필수. 아래 보완 범위만 구현하고 Codex 재검증 후 다음 단계 진행. |
| 8-20-1 인증 세대 마무리 | 동일 계정 인증 재확인과 초안 보존 | 8-20-2 선행 필수. 아래 범위만 구현 후 Codex 재검증. |
| 8-20-1 최종 검증 보완 | 남은 읽음·과거 조회·테스트 정합성 | 8-20-2 선행 필수. 이미 반영된 세대 키·초안 보존·조회 토큰은 다시 구현하지 않음. |
| 8-20-2 | 채팅방 페이지 사전 로딩 | 아래 8-20 세부 계획의 2단계만 구현. 목록 상위 소수의 경로 사전 로딩으로 화면 이동 비용 감소, 메시지 API 사전 조회 금지. 완료 검증 후 8-20-3. |
| 8-20-3 | 채팅 목록·메시지 API 조회 병렬화 | 아래 8-20 세부 계획의 3단계만 구현. 인증 및 참여 확인 이후 독립 조회만 병렬화, API 응답·권한·보관 정책 유지. 완료 검증 후 8-20-4. |
| 8-20-4 | 채팅 속도 통합 검증 | Codex 담당. 캐시 적중·미적중·화면 이동·API 응답 시간 및 요청 수 측정, 회귀 확인. 운영 실측 후 추가 최적화 여부 판단. |
| 8-21-1 | 주거용 매물 옵션 질문 | 아래 8-21 세부 계획 1단계만. 매매·전세·월세 직접/음성 등록의 옵션 누락 개선. |
| 8-21-1 보완 | 메시지·사진 옵션 응답 정합성 | 8-21-2 선행 필수. 아래 범위만 수정 후 Codex 재검증. |
| 8-21-1 옵션 표기 마무리 | 콜론이 있는 명시적 없음 인식 | 8-21-2 선행 필수. 공통 규칙·테스트의 작은 보완만. |
| 8-21-2 | 고객·매물 등록 미선택 흰색 | 아래 2단계만. 입력·선택 완료/오류 색상 유지. |
| 8-21-2 보완 | 남은 미선택 버튼·disabled 및 적용 범위 | 아래 보완만 진행하고 Codex 검증 후 8-21-3. |
| 8-21-2 최종 마무리 | disabled 실제 CSS 우선순위·일정 스코프 | 두 가지 남은 경계만 보완, 다음 단계 선행. |
| 8-21-3 | 임대희망일 기간 선택 정리 | 아래 3단계만. 단일·기간 선택 명확화 및 범위 UX 검증; 복수 독립 날짜/상태는 정책 확정 이후. |
| 8-21-4 | 계정 전화번호 단일화 | 아래 4단계만. 기존 번호 재입력 없이 동일 계정 전화번호 사용, 명시적 공개 동의/철회/변경 보호 유지. DB 변경은 검수 후 적용. |
| 8-21-5 | 팀공유 알림 수신 대상 정합성 | 아래 5단계만. 본인 공유 알림 제외, 다른 팀원 공유 및 신규 매칭 유지. |
| 8-21-6 | 알림 문구와 유형 명확화 | 아래 6단계만. 유형을 알아볼 수 있는 앱/OS 공통 문구, 개인정보 보호와 기존 링크·배지 유지. |
| 8-21-7 | 통합 검증 | Codex 담당. 단계별 검증 재사용, 사용자 실기기 검증 및 출시 정책 정합성 확인. |

### 8-20 세부 계획 — 채팅 목록 및 채팅방 체감 속도 (로컬 검증 완료 86eb665 · 운영 실측 미확인)

**작업 개요:** 이미 방문한 목록·채팅방은 기존 내용을 첫 화면부터 보여 주고 최신 정보만 뒤에서 확인한다. 최초 진입 및 라우트 이동·서버 조회 지연도 각각 줄인다.
사용자가 느린 목록과 방 진입을 보고함. 현재 소스에서 빈 초기 state 후 effect 복원, 목록 카드 router.push 이동, GET의 순차 조회를 확인했지만 운영 지연의 실제 비중은 미측정이다. 8-19 및 5135b54까지 완료된 기능은 재구현하지 않는다.

**8-20-1 — 최초 렌더 캐시 복원**
- 수정 대상: `src/app/chat/page.tsx`, `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryListCache.ts`, `src/lib/inquiryThreadCache.ts`, `src/lib/inquiryListCache.test.ts`, `src/lib/inquiryThreadCache.test.ts`. 직접 호출부 확인용: `src/hooks/useAuthUserId.ts`, `src/lib/auth.ts`, `src/lib/inquiryClient.ts` (동작 확인만; 변경 필요 시 범위 보고).
- 목록의 threads/nextCursor/status 및 방의 thread/messages/olderCursor/readView/status/unconfirmed를 같은 계정·getAuthEpoch()·방에 해당하는 하나의 일관된 초기 스냅샷에서 복원한다. 캐시 읽기 전용 스냅샷과 실제 접근 기록/만료 제거는 분리하여 렌더 중 공유 Map 변경이나 외부 상태 변경을 하지 않는다. SSR/hydration 불일치 없이 클라이언트 재진입 첫 화면에서 복원할 것. 유효한 빈 목록/빈 방도 적중으로 구분하고 실패·미확정 캐시와 혼동 금지.
- 기존 초기화 effect가 첫 화면의 값을 다시 비우거나 다른 방/계정의 이전 상태를 한 프레임이라도 노출하지 않도록 소유자·인증세대·방 키를 일치시킨다. 로그아웃·401/404·계정 전환·만료·숨김 및 늦은 응답 차단 유지. 읽음 초록 상태·실제 커서·겹침 병합·스크롤 하단 위치는 유지하되 캐시 복원만으로 읽음 처리 금지. 최신 확인 전 전송·전화 공개·과거 조회 제한과 안전한 재시도 유지. 목록의 기존 TTL 15초, 방 5개/100개/5분 정책 유지. 백그라운드 갱신에서 기존 내용 지우지 않음; 실제 캐시 없는 첫 진입은 기존 로딩 상태 유지.
- 테스트: 같은 계정 캐시 적중/미적중/빈 결과/만료, 다른 계정·인증 세대·방, 숨김/401/404, 스냅샷 순수성, 느린 최신 응답 동안 이전 내용 유지, 새 메시지 병합·읽음 점·커서. 320/430px에서 최초 렌더 및 뒤로 가기 확인, 모바일 입력창/안내/Enter 전송 유지.

**8-20-1 보완 — 최초 화면 캐시 소유 경계 및 만료 정합성**
- Codex 검수: 전체 단위 테스트 1106건 통과, lint 오류 0/기존 경고 16, build 성공. 샌드박스 tsx의 OS 사용자 조회 오류는 정상 환경에서 재실행해 해결. 다만 현재 추가 테스트는 헬퍼와 소스 문자열 확인이며 실제 렌더 전환을 검증하지 못했다. 브라우저 검증 미실행. 8-20-1 아직 완료 판정하지 않음.
- 대상: `src/app/chat/page.tsx`, `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryThreadCache.ts`, `src/lib/inquiryListCache.test.ts`, `src/lib/inquiryThreadCache.test.ts`. 인증 직접 호출부 `src/hooks/useAuthUserId.ts`, `src/lib/auth.ts`, `src/components/AuthGate.tsx`는 확인만.
- 최초 useState 초기값은 마운트에만 적용되고 현재 두 화면의 소유 경계 초기화는 useEffect에 의존한다. 렌더 상태를 현재 계정·인증 세대·방 키에 일치시키도록 페이지 내부의 키 지정 경계 또는 동등한 렌더 단계 보호를 적용한다. 이전 상태를 다음 소유 경계의 화면에서 표시하거나 조작하지 않도록 하고 리셋·정리·늦은 응답 차단을 함께 유지한다. 같은 계정의 동일 방 재진입은 기존 첫 렌더 캐시 복원 유지. 초기 마운트의 캐시 스냅샷 상태와 최신 조회 경계/refs도 일관되게 연결한다.
- 방 캐시의 읽기 전용 peek와 실제 get 모두 방 자체의 30일 보관 만료(lastMessageAt)를 확인해 만료된 방은 복원하지 않는다. 유효한 빈 방과 보관 기간 만료 방을 구별한다. 기존 메시지별 만료 필터, 5분 유휴 기간, 목록 TTL, 캐시 전화번호 제거 및 최신 확인 전 제한은 그대로 유지.
- 테스트: 계정·인증 세대·방 소유 경계 변경 시 최초 렌더 상태의 일치, 유효 빈 방 및 만료 방의 peek/get 동작, 캐시 적중 시 API 응답 전 표시, 느린 조회 동안 복원 상태 유지, 401/404·숨김·읽음/전송 제한 회귀. 소스 문자열 검사만으로 렌더 동작 완료 판정 금지. Codex가 격리 브라우저 320/430px 및 전체 테스트·lint·build로 확인 후 8-20-2 승인. 다른 기능이나 서버 API·SQL 변경 금지.

**8-20-1 인증 세대 마무리 — 동일 계정 재확인과 초안 보존**
- Codex 재검수: 계정·방 key 및 방 자체 만료 peek/get 보완 확인. 전체 1110건 통과(병렬 실행 중 기존 notificationBadgeSync.test.ts 타이밍 1건 실패, 동일 전체 테스트 단독 재실행 성공), lint 오류 0/기존 경고 16, build 성공. 동일 계정 인증 세대 key 제외 자체는 초안 보존 취지 수용하되 활성 재확인 경계가 필요하다. 현재 목록 및 방의 갱신 effect가 계정/방 변화에만 반응하며 기존 stateEpoch 재확인은 다음 refresh에서만 시작한다. 즉시 제한 및 재확인이 완료 조건이므로 다음 단계 전에 수정한다.
- 대상: `src/app/chat/page.tsx`, `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryListCache.test.ts`, `src/lib/inquiryThreadCache.test.ts`. `src/hooks/useAuthUserId.ts`, `src/lib/auth.ts`, `src/hooks/useVisiblePolling.ts` 확인만.
- 현재 인증 세대 값을 렌더 경계에 명시적으로 전달하고 목록은 계정+세대 키로 새 상태를 복원한다. 방은 계정+방 키 유지로 같은 계정 및 방의 초안을 보존한다. 인증 세대가 바뀌면 최신 확정 상태를 즉시 잠정 상태로 전환하고 현재 세대 조회를 지연 없이 예약한다. 최신 확인 전 기존 전송/읽음/전화/과거 조회 제한이 모든 관련 경로에 적용되어야 하며, 이전 세대의 비동기 작업이 새 상태를 덮지 않도록 한다. 같은 세대에서는 불필요한 재마운트·추가 요청 없음. 계정/방 변경은 기존 전체 정리 유지. 원인에 필요한 최소 수정만 하고 기존 캐시 적중 표시 및 만료 기준 유지.
- 승인 추가 조건: effect 실행 전 첫 렌더에서도 현재 epoch와 확정 stateEpoch의 불일치를 잠정으로 판정해 UI와 실제 조작 경로를 함께 제한한다. 이전 요청의 완료/finally가 새 요청의 inFlight·readCheckBusy 등 잠금을 해제하지 못하도록 요청 소유권(세대/토큰)을 확인한다. 진행 중 전송을 정리할 때는 초안 및 동일 요청 ID 재시도 가능성을 보존하며 영구 busy나 중복 전송이 생기지 않도록 한다.
- 테스트: 목록 인증 세대 경계, 동일 계정·방 인증 변경 즉시 잠정 전환과 확인 성공까지 제한, 초안 보존, 이전 응답 무시 및 새 확인 재개, 빈 방·만료 회귀. Codex는 보완 뒤 실제 페이지 렌더의 격리 320/430px 확인 및 test/lint/build. 단위 테스트가 통과하더라도 화면 검증 전 완료 판정하지 않는다. 다른 배지 테스트/서버 API/SQL 변경 금지.

**8-20-1 최종 검증 보완 — 남은 조회 경계와 테스트**
- Codex 검수: 목록 계정+세대 키, 방 계정+방 키, 즉시 잠정 렌더, reqSeq/readSeq/sendSeq 및 초안 보존 확인. 단위 테스트 1111건 중 1110 통과/1 실패로 재실행에서도 동일 실패 확인. `src/lib/inquiryThreadCache.test.ts`의 '방 페이지는 첫 렌더 스냅샷으로 방 상태 전체를 복원하고 빈 방도 적중으로 본다'가 이전 getAuthEpoch() 직접 호출을 요구하므로 실제 epoch props 계약에 맞게 검증을 갱신한다(빈 방·소유 경계 검증 유지).
- 수정 대상: `src/app/chat/[threadId]/page.tsx`, `src/lib/inquiryThreadCache.test.ts`. 필요 시 `src/lib/inquiryUnread.test.ts`로 기존 큐 정리 계약 테스트 보강, `src/lib/inquiryUnread.ts`는 호출부 확인만. 기존 계정 키/캐시 정책/서버 API/SQL 변경 금지.
- 읽음 확인(read-status)의 토큰과 별개인 기존 읽음 저장 큐(createReadQueue)는 인증 세대 경계에서도 기존 dispose/콜백 세대 보호를 적용하고 현재 세대의 큐/관찰기를 다시 연결한다. 최신 조회 확인 전에는 읽음 저장이 진행되지 않게 유지하며 새 확인 후 실제 보이는 메시지에 대한 읽음 저장 재개. 과거 메시지 요청도 세대 전환 시 busy를 정상 정리하고 이전 완료가 새로운 진행 상태를 건드리지 않도록 소유권을 확인. resend/dispatchAllowed도 실제 조작 시 현재 세대 확인을 사용. 기존 최신/과거 커서·읽음·재시도 정책 유지.
- 검증: 기존 1건 실패 해결, 읽음 큐의 세대 정리/재연결, 과거 조회 잠금 및 재시도 상태, 이전 응답 무시, 초안 보존과 최신 확인 전 조작 제한. 이미 통과한 캐시 스냅샷/만료/계정 키 구현 재작업 금지. Codex가 전체 test/lint/build 및 실제 화면의 캐시 표시 검증 후 다음 단계 승인.

- 8-20-1 Codex 최종 검증 완료: 전체 단위 테스트 1112건 통과, lint 오류 0/기존 경고 16, build 성공. 최종 보완의 읽음 큐·과거 조회·재전송 경계 및 테스트 확인. 320/430px 격리 Chromium에서 실제 채팅 목록/방 컴포넌트와 빌드 CSS, 모의 라우터/인증/API를 사용해 최신 API 1.5초 지연 중 목록 캐시 표시(뒤로가기 조작 포함 466/28ms), 방 캐시 말풍선 표시(모의 경로 변경 후 7/8ms), 로딩 문구 없음, 잠정 상태 전송 제한 및 최신 응답 후 전송 가능, 인증 세대 변경 시 초안 유지·재확인 확인. 실제 Next 라우트 이동 시간·OS 키보드·운영 응답 시간은 미측정. 8-20-2 진행 가능; SQL/환경변수 변경 없음.

**8-20-2 — 이동 비용 감소**
- 수정 대상: `src/app/chat/page.tsx`, 필요 시 `src/lib/inquiryListCache.ts`, `src/lib/inquiryListCache.test.ts`. 확인용 `src/components/SwipeRevealRow.tsx`, `src/components/BottomTabBar.tsx` (공통 동작 변경 금지).
- Next 16 로컬 문서 `node_modules/next/dist/docs/01-app/02-guides/prefetching.md`, `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/use-router.md` 확인. 기존 router.push 탭/키보드 이동을 유지하면서 정상 목록의 상위 최대 3개 방만 router.prefetch로 여유 시간에 준비한다. 화면 비가시·계정 미확정/변경·숨겨진 방에서는 예약을 취소하거나 건너뛰고, 반복 렌더/15초 폴링마다 같은 경로를 재요청하지 않도록 제한한다. 전역 prefetch 설정 및 페이지 전체 구조 변경 금지.
- 사전 로딩은 페이지 경로만 대상으로 하며 실제 메시지 API, 전화번호, 읽음 API를 미리 호출하지 않는다. 스와이프·숨기기 확인·키보드 Enter/Space/Delete·브라우저 뒤로 가기·링크 이동 유지. 실효성은 production build에서 확인하고 dev 환경만으로 결론 내리지 않는다.
- 테스트: 경로별 중복 방지/상한/계정 전환/폴링/숨김 여부, 목록 탭 및 키보드 이동, 모의 요청 수와 클릭→첫 화면 표시 시간. 사전 로딩이 최신 조회 회수를 늘리지 않는지 확인.

- 8-20-2 Codex 검증: 전체 단위 테스트 1117건 통과, lint 오류 0/기존 경고 16, production build 성공. 격리 Chromium 실제 목록/방 UI와 빌드 CSS, 모의 라우터/인증/API에서 320/430px 상위 3개 경로만 호출, hidden 상태 0회→visible 후 3회, requestIdleCallback 및 타이머 대체, 320px 15초 폴링 후 중복 0회, 방 메시지 사전 API 요청 0회, Enter 이동·뒤로가기 정상, 기존 캐시 재표시 정상. 임시 검증 파일 정리 후 lint 재통과. 실제 Next production 라우터의 RSC 사전 로딩 적중 및 클릭→첫 화면 개선 폭은 모의 라우터로 입증하지 못했으므로 8-20-4 통합 검증에서 별도로 확인한다. 구현·로컬 동작 검증 완료, 8-20-3 진행 가능. SQL/환경변수 변경 없음.

**8-20-3 — 서버 독립 조회 병렬화**
- 수정 대상: `src/app/api/property-inquiries/route.ts` GET, `src/app/api/property-inquiries/[threadId]/messages/route.ts` GET, `src/lib/propertyInquiry.test.ts`; 필요한 경우 기존 독립 조회 헬퍼만 `src/lib/propertyInquiry.ts`에 추가. 클라이언트 호출부 `src/lib/inquiryClient.ts` 확인(응답 계약 변경 금지).
- 목록: 인증 후 listThreadsPage 완료로 현재 페이지 방과 상대 계정이 확정된 뒤 loadCounterparts와 loadUnreadCounts를 Promise.all로 독립 실행한다. 방: 인증 및 loadParticipantThread 성공 후에만 loadCounterparts, loadThreadClosed, 기존 커서 조건에 따른 메시지 조회를 병렬 실행한다. 조회 준비는 공통화 가능하지만 before/after/default 정렬·limit+1·30일 cutoff·응답 커서 유지. 독립 호출 하나라도 실패하면 기존 오류 응답 유지(빈 값 성공으로 대체 금지). 조회 수를 늘리지 않으며, POST·read·read-status·unread·hide 및 RPC는 변경 금지.
- 테스트: 지연된 모의 조회에서 독립 호출의 실제 동시 시작과 결과 결합, 최신/이전/이후 커서 및 동일 시각, 빈 페이지, 오류, 인증 실패/참여 불가 시 후속 조회 없음, 공개 전화 동의·종료 상태·미읽음 유지. 응답 DTO/HTTP 상태/withApiErrorLog 유지.

- 8-20-3 Codex 검증 완료: 전체 단위 테스트 1121건 통과, lint 오류 0/기존 경고 16, build 성공. 실제 GET 핸들러와 propertyInquiry 헬퍼를 모의 인증·DB로 실행하고 HEAD의 순차 구현과 비교(각 DB 조회 60ms 지연). 목록 187→125ms/4회 동일, 최신 메시지 268→138ms/5회 동일, before 267→126ms/5회 동일, after 250→125ms/5회 동일. 같은 시각의 메시지·최신/이전/이후 커서 DTO 기존 응답과 동일, 빈 목록/방 및 DB 오류 500 확인. 인증·참여 확인 및 POST 등 기존 경로 유지 코드 확인. 실제 운영 DB 및 Next 라우터 이동 성능은 미측정이며 모의 측정은 운영 실측 아님. 8-20-4는 Codex 담당, Claude 추가 구현 없음. SQL/환경변수 변경 없음.

**8-20-4 — Codex 검증 및 완료 기준**

- 8-20-4 인수 보고 및 Codex 확인: 자동 검증 재실행 보고(1121건 통과·lint 오류 0/기존 경고 16·build 성공), 앞 단계 Codex 검증 결과와 일치. git diff 확인: PLAN.md 포함 수정 11개, 변경 코드/테스트 10개, diff --check 통과. 기존 격리 브라우저·모의 API 측정 결과는 재사용. 실제 Next production 라우터의 RSC 적중·클릭→표시 시간/요청 수 및 운영 PC·Android·iOS는 미검증으로 유지하고 배포 후 정상 로그인 계정으로 확인한다. 로컬 구현·자동 검증은 완료, main 커밋·푸시 준비(별도 승인); 운영 성능 최종 검증은 대기. .claudeignore 및 docs/MODU_STARTUP_APPLICATION.md는 범위 밖으로 이번 기능 커밋에서 제외. Claude 추가 구현 없음.
- 각 단계 구현 후 Claude는 변경 파일·재사용 함수·관련 테스트 작성 결과 및 남은 문제만 보고한다. Codex가 코드와 호출부를 검수하고 단계별 `npm run test:unit`, `npm run lint`, `npm run build`를 실행한다. 테스트 파일 추가 시 package.json의 명시적 test:unit 목록 등록 여부 확인.
- 통합 검증은 production build/격리 브라우저에서 목록→방→목록→같은 방, 미방문 방, 느린 API 모의 응답, 캐시 적중/미적중을 각각 측정한다. 클릭→페이지 표시와 최초 카드/말풍선 표시, 최신 API 응답 완료, 요청 수를 나눠 기록한다. 적중 시 API 응답 전에 첫 화면에 캐시 내용이 보이고 빈 로딩 화면이 나타나지 않는 것을 필수 조건으로 한다. 가능한 동일 조건의 전후 비교 및 실제 운영 PC/Android/iOS 확인은 별도 기록. 모의 결과를 실제 운영 속도로 단정하지 않는다.
- 유지/금지: 15초 목록·5초 미읽음·5초 열린 방 폴링, 알림/배지·30일 정책·권한·개인정보 보호·숨김/재등장·즉시 전송/재시도, 공유 필터/안내 UI 유지. SQL/환경변수/Service Worker/전역 인증·매칭 캐시 정책 변경, 채팅 본문 영구 저장, 모든 방 데이터 사전 조회 금지. 캐시 크기/수명 확대는 운영 적중률 측정 후 별도 합의. E2E 실행 시 기존 cleanup 명령 필수. 각 단계 검증 후 다음 단계만 승인하며 8-20-4 완료 후 세션 클리어 가능.
- 8-16 Codex 검증: 전체 단위 테스트 983건 통과, lint 오류 0/기존 경고 16, build 성공. 실제 주소·전화 입력 컴포넌트와 빌드 CSS를 사용한 격리 Chromium 320/430px 확인: 체크 3개 기본 OFF, 동·호 동일 폭 한 줄, 동 없음 선택 시 호 확장 및 검증 통과, 문자 키패드 전환/A동·지하101 입력, 전화 type/inputMode tel·16px 및 두 샘플 번호 전체 표시(320 세로/430 가로), 가로 넘침 없음. 실제 Android/iOS OS 키보드 및 전체 등록·인테이크/편집 화면 실사용은 배포 후 검증. SQL 변경 없음.
- 8-17 Codex 최종 검증: 전체 단위 테스트 1005건 통과, lint 오류 0/기존 경고 16, build 성공. 격리 Chromium 320/430px에서 실제 planScrollReveal 및 ListScrollShareTarget 사용 모의 목록의 검색·필터 동시 불일치 해제, 대상 렌더 후 스크롤 1회, 이후 수동 검색/필터 보존 확인. 실제 배포된 두 계정 알림 링크 및 전체 고객·매물 목록은 실사용 검증으로 남김. SQL/환경변수 변경 없음.
- 8-18 채팅 표시 및 안내 Codex 검증: 전체 단위 테스트 1019건 통과, lint 오류 0/기존 경고 16, build 성공. 격리 Chromium 실제 InquiryGuideNotice 및 빌드 CSS 320/430px에서 숨김 중 기록 없음→보일 때 표시, 5초 후 자동 제거, 24시간 내 재마운트 미표시, 수동 열기 6초 후 유지/기록 불변, 위 스와이프 실시간 재검증 통과, 긴 문자열 모의 요약 가로 넘침 없음. 실제 전체 채팅 목록/방 레이아웃·OS 키보드·스크롤 및 사용자 계정은 배포 후 확인. SQL/환경변수 변경 없음.
- 8-18 읽음 점 Codex 검증: 전체 단위 테스트 1024건 통과, lint 오류 0/기존 경고 16, build 성공. 격리 Chromium 실제 채팅방+빌드 CSS(320/430/1280px, 모의 read-status API)에서 checking→500 unknown→미읽음→읽음 전이, 네 상태 모두 10×10px 가시, 색/테두리 구분, 시간 간격 6px, reduced-motion에서 펄스 없음, 가로 넘침 없음. 운영 PC에서 발생한 기존 증상의 실제 서버 응답 원인은 미확정, 배포 후 실제 계정 읽음 왕복 검증. SQL/환경변수 변경 없음.
- 8-18 채팅방 캐시 최종 Codex 검증: 전체 단위 테스트 1042건 통과, lint 오류 0/기존 경고 16, build 성공. 실제 채팅 페이지 격리 Chromium 430px 모의 API에서 이전 방 읽음 조회 지연 중 새 방 전환 후 새 읽음 확인·이전 방 제거, 동일 방 인증 세대 갱신 후 최신 확인까지 전송 제한/전화 숨김 및 확인 후 활성/초안 보존 통과. 운영 계정·모바일 실사용은 배포 후 확인. SQL/환경변수 변경 없음.
- 8-19 스마트폰 알림 아이콘 Codex 검증: 전체 단위 테스트 1046건 통과, lint 오류 0/기존 경고 16, build 성공. SW 푸시 icon/badge 분리·클릭 경로 기존 테스트 통과, 96×96 투명 흰색 PNG 알파/단색 검사 및 격리 Chromium 어두운 배경 48/24/16px 시각 확인(둥근 윤곽·4점 구분 가능). 실제 Android/iOS OS 렌더링은 실기기 검증 대기. SQL/환경변수 변경 없음.
- 8-19 알림 아이콘 로고 보완 Codex 검증: 전체 단위 테스트 1046건 통과, lint 오류 0/기존 경고 16, build 성공. 원본 현장동선 2×2 글자 로고의 투명 단색 PNG를 격리 Chromium 어두운 배경 48/24/16px에서 확인: 48/24px 형태 식별, 16px는 작은 글자이므로 실기기 가독성 확인 필요. 기존 앱 아이콘/manifest/로딩 자산 유지 및 SW 옵션·클릭 테스트 통과. 다음 8-17 두 목록 재구성 후 8-19 배지 동기화. SQL/환경변수 변경 없음.
- 8-19 스마트폰 알림 배지 동기화 Codex 검수: 전체 단위 테스트 1064건 통과, lint 오류 0/기존 경고 16, build 성공. 코드 검수에서 실제 읽음과 목록 소멸 혼동, 같은 태그의 신규 발생 건 구분 부족, 현재 팀 상태 소유 계정 및 외부 서버 검증 준비 상태 확인 누락, 직접 계정 전환/배지 비동기 순서 문제 확인. 8-19 알림 배지 정합성 보완을 선행하고 모의 API 및 실기기 검증을 이어간다. 아직 완료 판정하지 않음.
- 8-19 알림 배지 정합성 보완 Codex 검수: 전체 단위 테스트 1072건 통과, lint 오류 0/기존 경고 16, build 성공. 실제 확인 사건, 외부 준비 상태와 단일 writer의 직렬화 보완 확인. 실제 AppShell/AuthGate 호출부에서 세션 키 변경 시 NativeNotificationBadgeSync도 재마운트되어 sessionRef/writer가 소실되는 문제 확인. 8-19 배지 생명주기 마무리를 선행한다. 실기기 확인은 계속 대기.
- 8-19 배지 생명주기 마무리 Codex 검수: 전체 1077건 통과, lint 오류 0/기존 경고 16, build 성공. AppShell에서 AuthGate 밖 마운트 및 문서 전역 writer 확인. 격리 Chromium 실제 NativeNotificationBadgeSync+StrictMode 모의 API: 초기 확정 비로그인 clear 0회(실패, undefined/null 비교), 로그인 배지 2, 로그아웃 0 정상. getCurrentUser timeout/오류도 null 반환하는 기존 인증 흐름 확인. 배지 인증확정 마무리 필요. 실기기 검증 대기.
- 8-19 배지 인증확정 마무리 Codex 검수: 전체 1082건 통과, lint 오류 0/기존 경고 16, build 성공. 격리 Chromium 실제 auth 함수의 정상 null→signedOut, 반환 error 객체→signedOut(실패), throw/timeout→unknown 확인. 배지 인증 응답 오류 구분 선행 필요.
- 8-19 배지 인증 응답 오류 구분 Codex 검수: 전체 1086건 통과, lint 오류 0/기존 경고 16, build 성공. 반환 error/throw/timeout 구분 단위 테스트 통과. 격리 Chromium 실제 배지 컴포넌트 StrictMode 모의 상태: 미확정 호출 없음, 확정 비로그인 clear 1회, 로그인 2, 로그아웃 0 정상. 코드 검수에서 성공 응답 처리에도 세대 보호가 필요함을 확인하여 인증 성공 응답 세대 보호 선행. 실기기 검증 대기.
- 8-19 최종 Codex 검증(2026-12-09): 인증 성공 응답 세대 보호 포함 전체 단위 테스트 1093건 통과, lint 오류 0/기존 경고 16, build 성공. 격리 Chromium 실제 NativeNotificationBadgeSync+StrictMode 모의 API: 미확정 배지 호출 없음, 확정 비로그인 clear 1회, 로그인 배지 2, 실제 확인 사건과 일치하는 이전 알림만 닫고 같은 태그 후속/다른 태그/레거시 보존, 로그아웃 0 확인. 8-16~8-19 구현 및 로컬 검증 완료, 커밋·푸시 준비. Android/iOS 실제 OS 알림·배지(런처별 차이), 두 계정 운영 실사용 및 출시 전 정책 확인은 별도 남음. 추가 SQL/환경변수 변경 없음.
- 2026-12-09 사용자 확정 UI 후속 수정(Codex 직접 구현): 8-17 공유중 필터는 모두/협업공유/팀공유 3개로 단순화(두 공유 ON은 협업·팀 각각 포함, 모두에서는 원본 한 번, 구 shareDetail=both는 모두로 호환; 비공유/완료/팀만 호실 묶음·권한 유지). 8-18 안내는 채팅방 헤더에서만 24시간 간격 5초 오버레이로 표시, 목록 안내 제거, 수동 안내/닫기 유지, 본문 공간 변경 없음. Enter 전송(Shift+Enter 줄바꿈, 한글 IME 조합·반복 입력 보호), 동일 전송 가능 조건 및 즉시 말풍선 유지. 전체 단위 테스트 1096건 통과, lint 오류 0/기존 경고 16, build 성공. 격리 Chromium 실제 헤더·안내·공유 필터 컴포넌트+빌드 CSS 320/430px에서 안내 자동 제거 전후 본문 y=57 동일, 메뉴 3개 확인. 실제 모바일 키보드 및 운영 채팅 전송은 실사용 확인 필요. SQL/환경변수 변경 없음.
- 8-17 공유중·비공유 재구성 Codex 검증: 전체 단위 테스트 1049건 통과, lint 오류 0/기존 경고 16, build 성공. 실제 ShareCategoryTabs/ShareFilterControl/ListScrollShareTarget 및 빌드 CSS 격리 Chromium 320/430px 모의 목록에서 두 탭·공유 3원본/세부 필터 각 1원본·비공유 진행+완료 2원본, 비공유 필터 숨김·검색 전폭, 메뉴/화면 넘침 없음, 알림 대상 비공유 탭 자동 이동 확인. 실제 운영 계정의 목록 및 알림 링크는 배포 후 확인. SQL/환경변수 변경 없음.
- 8-15 Codex 최종 검증(2026-12-09): 전체 단위 테스트 973건 통과, lint 오류 0/기존 경고 16, build 성공. 격리 Chromium 실제 채팅 페이지(320/430px, 모의 API)에서 계약종료 409 후 재전송 비활성·추가 전송 없음, 복구 재조회 후 활성·동일 요청 ID 전송·말풍선 1개 확정 확인. 실제 운영 계정/모바일 CSS 및 키보드·스크롤 확인은 배포 후 검증으로 남김. SQL/환경변수 변경 없음.

- 8-14 공통 완료 조건(사용자 확정): 캐시 최적화는 화면 재진입과 중복 목록 조회에만 적용한다. 기존 내부 매칭 `TeamAlertsSync`/`useMatchPool` 화면 활성 30초 및 변경 이벤트, 외부 매칭 `useExternalMatchAlerts` 15초 및 재포커스/변경 이벤트, 채팅 `InquiryUnreadSync` 5초, 열린 채팅방 5초, 채팅 목록 15초, OS Web Push·Service Worker 발송/이동 정책을 각각 그대로 유지한다. 새 데이터·읽음·저장/삭제/공유/숨김 이벤트는 필요한 캐시 무효화 및 후속 최신 조회로 이어지며 TTL 때문에 알림이 늦어지거나 사라지면 안 된다. 동일 요청 합류는 동일 계정·동일 데이터·동일 세대에만 적용하고 사용자 조작/권한 최신성 우선. 검증에서 실제 또는 격리 브라우저 요청 횟수(하단 탭 왕복), 최초 로딩/캐시 즉시 표시, 목록 표시 중 새 매칭·채팅 알림 반영, 다른 기기 변경, 읽음/숨김 이후 미확인 정합성과 오류 복구 확인. 운영 실측 전 절감 비율은 단정하지 않는다.
- 8-14 Codex 검증(2026-12-09): 전체 단위 테스트 954건 통과, lint 오류 0/기존 경고 16, build 성공. 격리 Chromium 320px에서 실제 캐시 모듈을 사용한 모의 목록 진입 3회(15초 이내)는 고객·매물·네비·채팅 각각 조회 1회, 채팅 TTL 만료 후 누적 2회/무효화 후 3회; 실제 ListLoadFailedNotice 렌더 및 버튼 콜백 1회 확인. 운영 DB·실제 로그인 페이지의 네트워크 요청 수, 두 계정 새 메시지/숨김/읽음/알림 및 모바일 탭 왕복은 배포 후 실사용 검증 필요. 모의 조회 수는 운영 실측이 아니다.

- 8-12 완료 상태(2026-12-09): 사용자 034 적용 완료 보고, Codex 전체 단위 테스트 886건·lint 오류 0/경고 16·build 통과, 격리 DB 및 320/430px 스와이프/모달 확인. 다음은 실제 운영 두 계정·Android/iOS 확인 및 출시 전 법적/보관 정책 확인이다. 추가 신규 구현은 실제 검증 후 정한다.

- 채팅 목록 수동 정리 정책(8-12 구현·코드 검증 완료): 최근 대화 시각 순서 유지, 스와이프 및 확인 모달로 내 목록에서만 숨김, 상대방 기록은 유지. 새 수신 메시지 또는 본인이 새 문의를 시작하면 목록에 다시 표시하는 정책을 추천한다. 숨긴 방의 읽음/알림 및 재등장 경계는 구현 전 확정하고, 실제 영구 삭제와 혼동하지 않도록 버튼 문구는 “내 목록에서 숨기기”로 검토한다. 30일 보관 및 법정 보존 정책은 그대로 적용한다.

- 2026-12-09 운영 상태: 사용자는 30일 삭제 기능 자체를 보류하려는 것이 아니라 전체 개발 완료 후 출시 전 법적 문구·이용약관·개인정보처리방침 및 보존 의무를 종합 검토할 의도라고 명확히 했다. 033 SQL 적용 및 INQUIRY_CLEANUP_ENABLED/NEXT_PUBLIC_INQUIRY_RETENTION_NOTICE=true 등록 완료를 보고했다. 032 적용 여부, 정책 확정, 실제 배포와 정리 실행 여부는 확인 필요. 운영 DB에는 Codex가 접속·변경하지 않았다. 사용자 확인 전 추가 배포나 삭제 작업 실행 금지.

- 채팅 보유·파기 운영 정책: `docs/CHAT_RETENTION_POLICY.md`에 30일 원칙, 법정 보존 예외, 백업 확인 및 운영 적용 체크리스트를 정리하고 `src/app/terms/page.tsx`에 채팅 이용·개인정보 안내를 추가했다. 30일 확정 안내는 기존 공개 플래그가 활성화된 경우만 표시한다. 운영자 확인 전 033 적용·자동 정리 활성화 금지.

- 8-10 운영 적용 전 확인: 일반 문의 메시지 작성일 기준 30일 삭제 정책과 법령상 별도 보존 의무가 있는 기록을 분리한다. `src/app/terms/page.tsx`의 기존 업무 데이터 소프트 삭제 및 개인정보처리방침과 충돌하지 않게 채팅 보관·파기 정책을 별도로 안내할 범위를 검토한다. 법정 보존 대상·분쟁 관련 별도 보존 필요 여부와 백업 보관기간은 운영자가 확인한 후 확정하며, 확인 전 운영 자동 삭제 활성화 금지. 채팅 안내는 “간단한 거래 문의는 채팅으로, 자세한 협의는 전화로 진행해 주세요. 대화 내용은 원칙적으로 작성일로부터 30일 후 삭제됩니다.”로 한다.

- 4-보완은 두 상세 페이지의 빈 매칭 결과에도 `GroupedMatches`의 `ownAll`과 `partnerAll`을 포함한다. 5-입력 검증 보완은 월세 매물의 전체 확인에서 입력된 보증금을 유지하고 누락된 월세만 `입력 필요`로 표시한다. 두 행 모두 같은 거래 슬라이드로 이동한다.
- 순서 1에서는 판정·정렬·테스트까지만 한다. 모달, 저장, 신규 표시, 제외, 알림 문구, 공유 UI는 해당 작업에서 진행한다. 합의되지 않은 필수 조건 미입력의 푸시 정책은 이 단계에서 새로 정하지 않는다.
- 각 작업이 끝나면 `완료 번호 / 변경 파일 / 다음에 재사용할 함수·컴포넌트 / 실행한 검증과 결과 / 실제로 남은 작업`을 짧게 출력한다. 작업과 검증이 끝난 상태에서 이 내용을 복사해 두면 세션을 비운 뒤에도 이어갈 수 있다. 수정 중이거나 실패 원인을 확인하는 중에는 현재 세션에서 해당 문제를 먼저 마무리한다.
- 2번의 출시 전 브라우저 검증에는 모바일 모달, 재로그인 복원, 실제 Supabase 연결에서 두 브라우저 간 저장·초기화와 오프라인 후 복구를 포함한다. 백오프 단위 테스트는 현재 실제 시간 구간에 의존하므로 반복 실행에서 간헐 실패가 확인되면 테스트 타이머를 제어하도록 보완한다.
- 새 세션의 첫 지시는 `PLAN.md의 Claude Code 작업 순서에서 N번만 진행해. 직전 인수인계는 아래와 같아. 완료된 내용은 관련 파일에서 확인하고, 그 범위를 다시 구현하지 마.`로 시작하고 인수인계를 붙인다. 앞 단계의 전체 대화와 긴 로그를 전달할 필요는 없다.

## 8-21 세부 계획 — 등록 UX·계정 연락처·알림 개선 (구현·자동 검증 완료 7163257 · 출시 점검 남음)

**작업 개요:** 주거용 매물의 옵션 질문을 거래 유형과 무관하게 제공하고 등록 화면의 미선택·날짜 UX를 명확하게 만든다. 기존 계정 번호를 협업 연락처로 단일화하고, 팀공유 알림의 수신 대상과 문구를 개선한다.
8-20은 main 86eb665까지 커밋·푸시 완료, 실제 운영 속도 검증은 별도 유지. 완료 코드 재구현 금지. 각 행의 범위만 작업하고 Claude 구현 후 Codex 검증을 진행한다.

### 8-21-1 — 매물 옵션 질문 누락 개선
- 대상: `src/lib/registrationReview.ts`, `src/lib/registrationFlow.ts`, `src/components/PropertyEditor.tsx`, `src/app/properties/new/page.tsx`, `src/lib/propertyValidation.ts`, `src/lib/registrationFlow.test.ts`, `src/lib/propertyValidation.test.ts`; 음성 `src/lib/intakeGuideHits.ts`, `src/lib/intakeSteps.ts`, `src/components/IntakeTalkModal.tsx`, `src/lib/intakeSteps.test.ts`, `src/lib/intakeGuideHits.test.ts`. 적용 호출부 `src/lib/intakeParse.ts`, `src/hooks/useIntakeApply.tsx`, `src/lib/blankIntakeForm.ts` 및 해당 기존 테스트 확인, 옵션 누락 시 최소 변경만.
- 현재 propertyConditions의 options는 주거용에서 적용되지만 optional로서 이전 필수 조건 뒤에만 노출된다. 음성 PROPERTY_GUIDE_BASE에는 옵션 질문이 없다. 원룸·투룸·3룸+·오피스텔·아파트 등 주거용의 매매/전세/월세 모두 옵션 있음/없음을 분명히 질문한다. 기존 대출·보험·주차·엘리베이터 생략 정책과 상가·사무실·오피스·토지·건물의 옵션 생략 유지. 있음이면 기존 PROPERTY_OPTIONS 복수 선택, 없음이면 빈 배열 및 이전 선택 정리. 명시적 없음과 아직 확인하지 않음은 신규 등록 초안에서 구분하고 다음/확인/저장 흐름에서 질문 누락 방지. 있음 선택 후 실제 옵션 선택 안내; 기존 값이 있는 수정·인테이크는 보존하며 기존 빈 배열을 임의로 없음 확정하지 않는다. 신규 입력/수정/메시지·사진 공통 확인/음성에서 일관성을 검토하고 옵션은 기존 배열 저장 형식 유지, 고객 옵션 요구사항이나 매칭 로직은 임의 변경 금지. 음성 질문은 규칙 기반이며 명시적 없음과 미인식을 구분, 문장에 있는 기존 옵션 인식 및 다음/이전/다시 말하기 유지, DeepSeek 연결 금지.
- 테스트: 주거 유형×거래 3종, 비주거 생략, 이전 필수 조건 해결 후 옵션 표시, 있음/없음/복수 칩·뒤로 돌아오기/초안/확인 행, 음성 긍정·부정·여러 옵션·미인식·등록 전 빈 응답, 기존 매물 수정 회귀. 320/430px 실제 입력·확인.

### 8-21-1 보완 — 메시지·사진 입력과 옵션 응답 정합성
- Codex 검수: 전체 단위 테스트 1133건 통과, lint 오류 0/기존 경고 16, build 성공. 직접 입력과 음성 질문/초안 상태·공통 확인 행 구현 확인. 실제 호출부인 `src/components/PropertyRegistrationFlow.tsx`는 초안 상태 소유가 필요한 합리적 범위로 기존 변경 수용. 추가 320/430px 화면 검증은 보완 후 진행. 사용자/Claude 보고의 lint 경고 1은 제한 범위 검사로 보고, 전체 결과는 16.
- Codex 직접 재현: `parseIntakeText("옵션 없음","property")`가 options=[]만 반환하고 optionsNone 미설정, `parseIntakeText("옵션: 에어컨 없음, 세탁기 있음","property")`는 두 옵션을 모두 넣는다. 반면 음성 옵션 칸은 부정 구별을 구현했다. 메시지·사진 공통 확인에서도 정확한 상태가 필요하므로 다음 단계 전에 수정한다. 또한 `preprocessPropertyBlankForm`의 options 값에 라벨을 제거하는 기존 동작은 '없음'의 대상 의미를 잃을 수 있다.
- 대상: `src/lib/intakeParse.ts`, `src/lib/intakeSteps.ts`, `src/lib/blankIntakeForm.ts`, `src/lib/intakeParse.test.ts`, `src/lib/intakeSteps.test.ts`, `src/lib/blankIntakeForm.test.ts`; 필요 시 `src/components/PropertyRegistrationFlow.tsx`, `src/components/PropertyEditor.tsx`, `src/lib/registrationFlow.test.ts`. 확인용 `src/lib/intakeAiClient.ts`, `src/lib/intakeAi.ts`, `src/hooks/useIntakeApply.tsx`(기존 규칙 결과를 보존하는 경로 유지). 공통 순수 옵션 인식 헬퍼가 필요하면 `src/lib/propertyOptions.ts` 및 대응 테스트 신설 허용, 순환 import 금지.
- 옵션 명시 없음, 명시 긍정 옵션 복수, 특정 옵션 부정, 미확인 상태를 메시지·사진 규칙에서도 구분한다. 옵션과 무관한 '없음'(주차/보증금/엘리베이터 등)을 옵션 없음으로 처리 금지. 명시적 전체 없음만 optionsNone=true; 부정된 특정 옵션을 추가하지 않으며 미확인은 기존값 자동 삭제하지 않음. 양식 옵션 라벨 의미 보존, 기존 파서 인식/고객 입력/메모 및 AI 경로 변경 최소화. 음성에는 AI 연결 금지. 직접 등록의 옵션 응답 변경·마지막 칩 해제·유형 변경 시 과거 없음 확정이 부당하게 유지되지 않는지 확인하고 필요한 경우 최소 보완.
- 테스트: 위 재현 두 문장, 명시적 긍정 여러 옵션, 무관한 부정 및 미입력, 양식 옵션 없음/선택, OCR/메시지 규칙 결과 보존, 기존 옵션 적용/명시적 없음 정리, 직접·음성 경로 회귀. Codex가 전체 검증과 320/430px 토글·칩·다음·확인 행 및 실제 규칙 음성 흐름 확인 후 8-21-2 승인. 이미 구현된 옵션 저장 배열 및 다른 조건 정책 재구현 금지.

### 8-21-1 옵션 표기 마무리
- Codex 재검증: 전체 단위 테스트 1146건 통과(Claude 보고 1145), lint 오류 0/기존 경고 16, build 성공. 기존 두 재현 문장, 무관한 부정 및 옵션 삭제 정책 개선 확인. 320/430px 격리 Chromium에서 실제 PropertyEditor+빌드 CSS+확인/검증 헬퍼, 모의 부모 상태로 없음 선택→확인값 없음/검증 통과, 편집 컴포넌트 재마운트 후 유지, 있음만 선택 시 필수, 두 칩 선택/모두 해제 시 미확인·필수 복귀 확인. 실제 전체 등록 화면·마이크 실기기는 별도 남음. intakeAi.ts 토큰 변경은 공통 규칙 결과 보존 목적이라 수용.
- 추가 재현 한 건: parseIntakeText("옵션: 없음","property") 및 "옵션 : 없음"이 optionsNone을 설정하지 않는다. 일반 메시지 표기에서도 명시 없음이므로 같은 공통 정규식에서 라벨 뒤 콜론(공백 포함, 전각 콜론 포함) 처리만 보완한다. 대상 `src/lib/propertyOptions.ts`, `src/lib/propertyOptions.test.ts`, 필요 시 `src/lib/intakeSteps.test.ts`(음성 경계 회귀). 기존 옵션 있음/없음/미확인, 특정 옵션 부정, 무관한 없음, 양식 적용 및 기존 통과한 UI는 재작업 금지. 헬퍼와 실제 parseIntakeText의 위 두 문장 및 전각 콜론 테스트 추가. unrelated 없음이 전체 없음으로 오인되지 않는 기존 검증 유지. Codex 검증 후 8-21-2.

- 8-21-1 Codex 최종 검증 완료: 전체 단위 테스트 1150건 통과, lint 오류 0/기존 경고 16, build 성공. 콜론 3종·특정 옵션 부정·무관한 없음 회귀 및 실제 파서 테스트 확인. 이전 320/430px 실제 PropertyEditor 격리 검증 재사용(UI 변경 없음). 실제 전체 등록·마이크 실기기 확인은 운영 확인으로 남김. 8-21-2 진행 가능.

### 8-21-2 — 등록 입력칸 미선택 흰색
- 대상: `src/components/ui/Input.tsx`, `src/components/OptionToggle.tsx`, `src/lib/uiInvalid.ts`, `src/components/PropertyEditor.tsx`, `src/components/CustomerFormFields.tsx`, `src/components/CustomerForm.tsx`, `src/components/DatePicker.tsx`, `src/components/DateRangePicker.tsx`, `src/components/RegistrationStepper.tsx`, 관련 `src/lib/registrationFlow.test.ts`.
- Input 기본 controlSurfaceClass의 회색·OptionToggle 비활성/미선택 및 idleControlClass 회색, PropertyEditor ChipToggle의 회색을 확인했다. 고객·매물 신규 및 기존 편집의 활성 미입력/미선택 칸만 흰색+연한 회색 테두리로 변경. 기존 선택·입력 완료 파랑, 이름·전화 완료 초록, 필수 누락 빨강, 포커스 파랑 및 실제 disabled 회색/비활성 표시 유지. 공통 컴포넌트는 등록 외 화면에서도 쓰이므로 등록 스코프 또는 기존 prop 확장으로 영향 제한, 배경·모달·카드 등 전역 회색 제거 금지, 달력의 날짜 상태 색은 별개. 텍스트 대비·터치 영역·모바일 키패드 유지.
- 테스트: 등록 빈 값/선택/포커스/오류/비활성 및 재선택, 320/430px 직접·음성 확인 버튼형 입력과 모달, 회원가입·계정·기존 상세의 공통 컴포넌트 부작용 확인.

### 8-21-2 보완 — 남은 미선택 버튼·실제 비활성 및 적용 범위
- Codex 검증: 단위 테스트 1153건 통과, lint 오류 0/기존 경고 16, build 성공. 320/430px 격리 Chromium에서 실제 Input/OptionToggle/DealTypeToggle과 빌드 CSS 계산색 확인: 등록 빈 일반 입력/옵션 버튼은 흰색+테두리, 외부 입력·옵션 기존 회색, 값 채운 파랑/identity 초록/오류 빨강 정상. 다만 등록의 거래종류 미선택은 아직 gray-100, disabled 값 있는 Input은 important 파랑이 이겨 회색이 아니며 disabled OptionToggle은 흰색 opacity-50. 다음 단계 전에 누락 부분 마무리.
- 대상: `src/components/DealTypeToggle.tsx`, `src/components/RoomBathCountFields.tsx`, `src/components/InlineChoice.tsx`, `src/components/ModalChoice.tsx`, `src/components/LandCategoryPicker.tsx`, `src/components/PreferredLocationPicker.tsx`, `src/components/SeoulAddressField.tsx`, `src/components/OptionToggle.tsx`, `src/components/ui/Input.tsx`, `src/lib/uiInvalid.ts`, `src/components/PropertyEditor.tsx`, `src/components/PropertyRegistrationFlow.tsx`, `src/app/properties/new/page.tsx`, `src/app/properties/[id]/page.tsx`, `src/lib/registrationFlow.test.ts`. 직접 호출부 `src/components/CustomerFormFields.tsx`, `src/components/CustomerForm.tsx`, `src/components/RegistrationStepper.tsx`, `src/app/schedules/new/page.tsx`, `src/app/schedules/[id]/page.tsx`, `src/components/ui/Modal.tsx` 확인용(필요 시 스코프 연결만).
- 거래종류·방/화장실 수·유형·건물/지목·선호 위치·주소 선택기의 활성 미선택 회색 버튼(실제 위 파일에 남은 미선택 분기)을 기존 idleChoiceClass 등의 등록 스코프 토큰으로 교체한다. 등록 외 기본 회색과 버튼 크기·활성 파랑, 필수 빨강 유지; 달력 날짜·시작/종료 탭/카드·목록 배경은 변경하지 않는다. 모달 내부 선택기도 등록 스코프를 상속하고 다른 화면에서는 기존 값 유지. 등록에서 실제 disabled Input/TextArea/Select 및 OptionToggle에 값이 있어도 비활성 회색·명확한 텍스트 대비가 채움/오류 색보다 우선하도록 등록 전용 분기 또는 scoped 토큰으로 처리. 기존 전역 폼 동작/포커스/입력값 변경 금지.
- PropertyEditor는 일정 신규/상세에서도 호출됨을 확인했다. 고객·매물 등록/편집 범위로 CSS 변수 적용을 명시적으로 제한하고 일정 화면의 기존 스타일 유지. 현재 정상 확인된 Input·OptionToggle 기본색 및 상태는 재작업 금지. 고객/매물 등록의 공통 선택기와 기존 수정 경로 확인.
- 테스트: 위 실제 계산색 재현, 거래유형·방수·유형·위치 선택 및 모달 미선택 흰색/테두리, 실제 disabled 값 유무 모두 회색, 활성 파랑·초록·오류 빨강 유지, 등록 외 회원가입·계정·일정 및 일반 상세 기존 회색 유지. 320/430px 실제 렌더 검증과 전체 test/lint/build는 Codex.

### 8-21-2 최종 마무리 — disabled 실제 CSS 우선순위·일정 스코프
- Codex 재검증: 전체 1157건 통과. 320/430px 실제 Input/TextArea/Select/OptionToggle/DealTypeToggle 격리 Chromium+빌드 CSS에서 거래종류·옵션 미선택 흰색, 활성 파랑·identity 초록·오류 빨강, 비선택 및 선택 disabled OptionToggle 회색과 opacity 1, 외부 회색/기존 채움 정상. 그러나 값 있는 disabled Input/TextArea/Select는 여전히 파랑/초록(중요: 실제 CSS 계산색, 소스 순서 검사로는 통과), disabled+invalid OptionToggle도 빨강. Tailwind 4 utility layer의 !important 채움이 unlayered globals.css 뒤쪽 선언보다 우선하는 문제를 해결해야 함. globals.css 변경 자체는 수용.
- 대상: `src/lib/uiInvalid.ts`, `src/components/ui/Input.tsx`, `src/components/OptionToggle.tsx`, `src/app/globals.css`, `src/components/PropertyEditor.tsx`, `src/components/PropertyRegistrationFlow.tsx`, `src/app/properties/new/page.tsx`, `src/app/properties/[id]/page.tsx`, `src/lib/registrationFlow.test.ts`. 확인용 `src/app/schedules/new/page.tsx`, `src/app/schedules/[id]/page.tsx`. 다른 선택기 수정 금지.
- 등록 스코프의 disabled + filled 스타일을 기존 important 유틸과 동일 계층에서 disabled 우선으로 실제 적용(예: filledInputClass/filledIdentityInputClass에 disabled important 토큰을 두고 기존 파랑/초록 기본 fallback 유지, 또는 기존 important 채움의 색 토큰 자체를 disabled 상태에서 계산). 전역 CSS 단순 순서 변경으로만 판단 금지. disabled+invalid OptionToggle도 등록 스코프에서는 회색 우선, 등록 밖 기존 오류/채움 색·opacity 유지. 포커스·일반 활성·오류·선택 파랑/초록 유지. 실제 렌더 계산색을 기준으로 검증.
- PropertyEditor의 registrationSurfaceClass는 현재 모든 호출에서 무조건 적용 중; 일정 등록/수정의 PropertyEditor에도 적용됨. 전용 prop을 명시해 고객·매물 등록/수정(기존 세 호출부: PropertyRegistrationFlow와 매물 new/[id])에만 스코프 적용(스테퍼의 기존 스코프 유지), 일정 호출은 기존 스타일. 일정 파일은 수정하지 않아도 되도록 기본값 유지. 해당 props 또는 동등한 명시 경계를 테스트한다.
- 검증: 320/430px 실제 disabled 값 없는/있는 일반·identity·textarea/select 및 invalid OptionToggle 회색, 활성 상태 유지, 외부 기본색, 일정 PropertyEditor와 매물 신규/편집 적용 경계. 이미 검증된 기타 미선택 버튼 토큰 유지. Codex 전체 test/lint/build 및 브라우저 재검증 후 8-21-3.

- 8-21-2 Codex 최종 검증: 전체 1160건 통과(단독 실행), lint 오류 0/기존 경고 16, build 성공. 320/430px 격리 Chromium 실제 Input/TextArea/Select/OptionToggle/DealTypeToggle 및 새 production CSS: 빈 입력·옵션/거래종류 흰색, 활성 파랑·identity 초록·오류 빨강, disabled+filled 일반/identity/textarea/select gray-200·진한 글자, disabled+invalid OptionToggle gray-100, 등록 외 기존 채움/회색/opacity 유지. 실제 PropertyEditor 명시 prop on/off의 흰색/회색 구분 및 매물 등록 3개 호출부·일정 미지정 확인. 현재 등록 호출부에서 사용하지 않는 synthetic disabled+invalid Input 조합은 여전히 오류색으로 표시되는 소규모 비차단 사항; 후속 통합 검증에서 실제 사용 여부 확인하고 필요 시 별도 보완(현재 진행 불필요). 8-21-3 진행 가능.

### 8-21-3 — 임대희망일 단일/기간 구분 및 기간 선택
- 대상: `src/components/PropertyEditor.tsx`, `src/components/CustomerFormFields.tsx`, `src/components/DateRangePicker.tsx`, `src/components/DatePicker.tsx`, `src/lib/date.ts`, `src/lib/date.test.ts`, `src/lib/registrationFlow.test.ts`, `src/lib/propertyValidation.ts` 및 해당 테스트. 확인 호출부 `src/lib/registrationReview.ts`, `src/lib/deadline.ts`, `src/lib/intakeSteps.ts`, `src/lib/matchCustomerProperty.ts` (정책 변경 금지).
- 현재 협의가능/단일/공실은 서로 배타적이고 기본 기간 피커는 시작일과 종료일을 순차 선택한다. 특히 종료일 없이 완료하면 같은 날짜로 저장되어 단일 전환될 수 있음. 사용자의 복수 선택 의도를 우선 기간 선택으로 가정: '단일'과 '기간'을 명확히 표시하고 기간에서는 시작·종료 선택 상태를 각각 명확히 보여주며 종료일 없이 완료하지 않게 한다(기존 optionalTo를 이용하는 다른 화면 의미는 유지). 날짜 순서/동일 날짜의 단일 처리 및 모달 닫기·다시 열기·기존 수정에 대한 UX 명확화, 입력 칸 흰색 정책 반영. 고객 희망입주일의 공통 DateRangePicker 회귀 검증.
- 복수 독립 날짜 또는 공실+협의가능 동시 체크를 뜻한 경우 정책 별도 확정 필요. 현재 저장은 moveInFrom/To/Single/Vacant/Negotiable 한 범위 모델이므로 임의로 여러 날짜 배열/여러 상태 허용하거나 매칭/기한 의미를 바꾸지 말 것. 단일·기간·협의가능·공실의 명확한 선택 및 기존 저장·파서·매칭 정책 유지.
- 테스트: 320/430px 기간 시작/종료, 여러 달, 동일 날짜, 종료 누락, 취소·재선택, 단일/공실/협의, 기존 데이터 및 날짜 기반 매칭·기한 회귀.

- 8-21-3 Codex 검증(2026-12-10): 전체 1165건 통과, lint 오류 0/기존 경고 16, build 성공. 320/430px 실제 DateRangePicker+production CSS 격리 Chromium에서 종료일 미선택 시 완료 비활성, 월 이동 후 2027-01-10~02-15 기간 선택, 같은 날 01-11 단일 확정 확인. 고객·매물 두 직접 호출부의 단일/기간 저장 변환·정책 확인. optionalTo=true의 시작일만 선택 결과는 이전 to=from에서 현재 to=""로 변경됐지만 실제 사용 호출부가 없어 현재 등록/다음 단계에는 영향 없음. 8-21-7 통합 시 기존 계약 유지 여부 검토(필요 시 최소 보완). 독립 날짜 복수 및 공실+협의가능 동시 체크는 미확정 유지. 8-21-4의 착수 범위 검토 진행 가능하며 DB 설계/적용은 기존 승인 조건 유지.

### 8-21-4 — 가입·계정 전화번호 하나로 사용

- 사용자 확정(2026-12-10): 현재 테스트 단계이며 기존 가입 고객의 레거시 업무 번호/동의 이전은 고려할 필요 없음. 신규 정책은 가입/계정에 등록한 profiles.phone 하나만 공개 연락처 후보로 사용한다. 기존 agency_public_contacts 번호·동의 데이터는 이전하지 않고 원본 테이블은 보존한다(새 정책에서 읽지 않음). 신규/기존 테스트 계정 모두 별도 번호 재입력 없이 명시적 공개 동의 후 사용; 동의 기본 OFF·철회 및 번호 변경 시 재동의 원칙은 유지한다. Claude 제안 신규 profile_public_contacts 테이블 및 035 신규 SQL 작성·트리거 기반 동의 무효화는 확정 범위에서 진행 가능하며 재승인 불필요. 실제 운영 DB 적용은 별도 승인. 테스트 계정이라고 해서 명시 동의 없이 등록 번호 전체를 자동 공개하지 않는다.
- 사용자 방향: 별도 업무 번호 입력란·번호 복사/업무용으로 사용 버튼은 불필요. 가입 시 등록한 계정 전화번호(`profiles.phone`)를 외부 협업 매칭과 채팅의 유일한 공개 연락처 후보로 사용한다. 번호가 선택인 현 가입 정책은 유지. 공개 여부는 개인정보 보호를 위해 가입 과정의 명확한 공개 동의 및 내정보수정의 간단한 공개/비공개 설정만 남긴다. 별도 번호 등록은 제거하되 동의는 제거하지 않는다. 기존 비공개/미동의 계정 자동 공개 금지.
- 대상: `src/app/signup/page.tsx`, `src/app/api/auth/register/route.ts`, `src/app/account/edit/page.tsx`, `src/app/api/auth/update-profile/route.ts`, `src/app/api/account/public-contact/route.ts`, `src/lib/publicContactClient.ts`, `src/lib/publicContact.ts`, `src/lib/publicContact.test.ts`, `src/lib/publicNetworkMatch.ts` 및 `src/lib/publicNetworkMatch.test.ts`, `src/lib/propertyInquiry.ts` 및 `src/lib/propertyInquiry.test.ts`, `src/app/terms/page.tsx`. 확인용 `src/lib/auth.ts`, `src/lib/inquiryClient.ts`, `src/app/chat/[threadId]/page.tsx`, `supabase/migrations/031_agency_public_contacts.sql`, `supabase/migrations/003_fix_signup.sql`, `supabase/migrations/019_security_hardening.sql`. DB 변경이 필요한 경우 아직 미사용 번호인 신규 `supabase/migrations/035_profile_public_contact.sql`로만 추가하고 운영 적용은 Codex 격리 검증 후 별도 승인.
- 회원가입에서 계정 번호 공개 용도와 상대 업체 범위를 안내하고 선택 동의를 받을 수 있도록 하며, 기존 사용자는 등록번호를 그대로 보여 주고 명시 동의/철회만 가능; 별도 업무 번호 재입력·복사 버튼 없음. 서버에서 현재 본인 프로필의 등록번호를 읽어 동의 기록과 결부, 유효하지 않거나 번호 없음/미동의/동의 번호 불일치/철회이면 공개 null. 기존 031 동의·버전·충돌 보호 보존, 동의한 번호와 가입 번호가 서로 다른 기존 행은 새 번호를 묵시적으로 공개하지 말고 재동의 대기(기존 별도 업무 번호도 신규 정책 전환 후 공개하지 않음). 프로필 전화번호 바뀌거나 삭제될 때 기존 동의 무효화; 원래 번호로 다시 바뀌어도 재동의 필요, 동시 변경/공개 동의 및 저장 실패에도 안전하도록 서버·DB 경계 설계. 기존 적용 SQL 원본 수정 금지. DB 설계의 실제 프로필 갱신 경로/트리거 검토와 착수 범위 제시는 완료 보고됨. 위 확정 범위 내 신규 SQL 작성은 바로 진행하고 운영 적용·정책 변경만 별도 승인.
- 공개 DTO/채팅은 기존 loadPublicPhones를 공통 경로로 유지, 서버가 확인한 동의에 따른 업체 번호만 반환하고 일반 이름·고객/임대인 전화·메모·상세 주소·계정 식별 정보는 공개 금지. 기존 계정 번호 무조건 노출/과거 payload/인증 메타데이터 fallback 금지. 캐시 번호 저장 금지 및 최신 상태 확인 전 전화 연결 차단 유지. 화면 안내 '상대가 전화번호를 공개하지 않았어요' / '연락처 확인 중' 구별. terms 문구와 가입 동의 동작 일치, 출시 전 개인정보 처리 정책 검토.
- 테스트: 신규/기존 번호·동의/비동의·철회·변경/삭제/원복·동시 저장·버전 충돌·실패·다른 번호 동의 이전 금지·외부 매칭/채팅 조회 일치/개인정보 차단, 320/430px. 신규 SQL은 격리 DB 검증 필수, 기존 데이터 자동 공개 금지.

- 8-21-4 Codex 검증(2026-12-10): 실제 변경 및 직접 호출부 검수. 전체 단위 테스트 1166건 통과(샌드박스 tsx OS 사용자 조회 오류 후 정상 환경 재실행), lint 0오류/기존 16경고, build 성공. 외부 요청 차단 production 가입 화면 320/430px 기본 OFF·가로 넘침 없음 확인. 다만 공개 동의 체크 후 번호를 바꾸어도 체크가 유지됨(두 폭 재현): 가입 전화번호 변경 시 동의 초기화 또는 동의 번호 결부가 필요하다. 가입 RPC 실패 여부를 반환하나 registerUser/가입 화면은 처리하지 않아 선택 동의 저장 실패를 이용자에게 알리지 못함. 실제 가입 성공과 동의 실패를 구별해 안내할 것. SQL과 TS 번호 정규화 기준도 일치시킬 것(SQL은 임의 비숫자 제거, TS는 숫자·하이픈·공백만 허용). 공개 조회의 동의·프로필 분리 조회는 일관된 최신 상태를 보장하는지 검토 필요.
- 격리 PostgreSQL 15(네트워크 차단, 임시 컨테이너, 최소 합성 스키마) 035 적용·자동 백필 없음·일부 기본 권한·ON/OFF·서식 변경 유지·번호 변경/원복 해제·삭제 cascade 통과. 최초 DB 준비 오류는 TCP 준비 확인 후 재실행 성공. 전체 기존 마이그레이션 결합, 동시성/충돌 및 모든 권한 테스트, 실제 인증 계정수정 320/430px 검증은 미완료. 운영 DB 적용·실제 가입·E2E 미실행. 소스 변경 없음. 8-21-4 완료 보류; 위 보완과 추가 격리 검증 후 재검토, 8-21-5 미착수.


- 8-21-4 Codex 보완 재검증(2026-12-10, 모바일 중계): 단위 테스트 1168/1168 통과(샌드박스 실행 실패 후 일반 권한 재실행 성공), lint 0오류/기존 16경고, build 성공(74페이지). 외부 통신 차단 production HTML/JS Chromium 320/430px 모두 가입 번호 변경·삭제 시 동의 해제, 빈 번호 체크 비활성, 가로 넘침 없음, 가입 완료 비공개 안내 표시 통과. 내정보수정은 합성 세션/API 응답으로 번호 수정 중 ON 차단, 기존 번호 복원 후 ON/OFF 및 가로 넘침 없음 통과. 실제 가입 API의 동의 저장 실패부터 리다이렉트까지의 전체 연동 및 실인증 계정 수정은 미검증(소스 전달 경로는 확인).
- 035 격리 PostgreSQL 15(네트워크 없음, 최소 합성 스키마, 임시 컨테이너 제거): 적용, 일반 숫자/하이픈/탭·8~11자리 경계·문자/+ 거부, 번호 변경/원복 후 OFF 및 버전 증가, 동의 저장 후 번호 변경 동시 실행에서 교착 없이 OFF, anon/authenticated SELECT/INSERT/UPDATE/DELETE/RPC 권한 없음 확인. 반대 동시 실행 순서 및 전체 기존 마이그레이션 결합 미검증.
- 남은 필수 보완: (1) SQL POSIX 공백과 TS JS 공백의 허용 집합이 동일하지 않음(NBSP: TS 허용, 격리 SQL null 확인). 정규화 허용 범위를 정확히 일치시키고 경계 회귀 검증. (2) 분리 조회 안전성을 설명한 주석은 단일 스냅샷을 보장하지 않으므로 경합 중 공개 상태의 일관성 판단 근거로 불충분하다. 번호 변경/원복 및 철회를 포함한 공개 조회를 DB의 일관된 스냅샷으로 판단하는 방식으로 보완하고 사전 동의 없는 공개 방지와 기존 PII 제한을 검증할 것. 실제 운영 DB 적용·실계정/E2E 미실행. 소스 수정·Claude 호출 없음. 8-21-4 완료 보류, 8-21-5 미진행.
- 8-21-4 필수 보완 최종 재검증(2026-12-10, 모바일 중계): 두 보완 모두 통과. 단위 1169/1169(샌드박스 실패 후 정상 권한 재실행 통과), lint 0오류/기존 16경고, build 성공. TS/035 ASCII 허용 문자 일치, 공개 조회는 public_agency_phones RPC로만 수행(100명 단위 단일 스냅샷, user_id/phone만 반환), 매칭·문의 직접 호출부 확인.
- 네트워크 차단 임시 PostgreSQL 15 최소 합성 스키마에서 035 적용, NBSP/전각공백 거부, 탭·개행·VT·FF·CR 허용, 7/8/11/12자리 경계, 미동의·철회·번호 변경·삭제·원복 후 비공개 및 재동의+일치 공개 확인. service_role 조회 성공, anon/authenticated 실행 거부 확인. 변경 트랜잭션 중 조회는 이전 커밋 스냅샷만 반환, 커밋 후 미공개; 번호 변경 선행 후 기존 번호 동의 요청은 PC001로 거부, 공개 없음. 임시 컨테이너 제거.
- 기존 가입 320/430 및 내정보수정 모의 API 결과 재사용. 이번 필수 보완 검증 완료. 전체 마이그레이션 결합, 실인증 계정·E2E, 운영 DB 적용은 미실행(기존 별도 승인 조건 유지). 소스 수정·Claude 재호출 없음. 8-21-5 미착수.
### 8-21-5 — 본인 등록 팀공유 알림 정합성 확인
- 대상: `src/components/TeamAlertsSync.tsx`, `src/lib/teamAlerts.ts`, `src/lib/serverAlertDispatch.ts`, `src/lib/serverWorkspaceEntities.ts`, `src/lib/serverShareAlertScan.ts`, `src/lib/teamAlerts.test.ts`, `src/lib/serverShareAlertScan.test.ts`, `src/lib/alertSyncGate.test.ts`, `src/app/api/alerts/dispatch/route.ts`. 확인용 `src/lib/storage.ts`, `src/lib/teamActionGuard.ts`, `src/app/customers/new/page.tsx`, `src/app/properties/new/page.tsx`, `e2e/alert-team-share-badge.spec.ts`, `e2e/alert-team-share-dismiss.spec.ts`.
- 사용자 보고: 등록 직후 '현장동선 · 팀공유' 알림이 오고 대상·내용 구분 어려움. 현재 TeamAlertsSync isForeignTeamItem과 서버 즉시 발송의 actor 제외 조건이 이미 있다. 본인 등록 자체 알림인지 다른 팀원/기존 사건/매칭 알림인지 운영 근거 확인 전 원인 단정 금지. 로컬 합성 두 계정으로 신규 고객/매물 팀공유 시 등록자 team share 0, 다른 팀원 1, 공유 OFF 0 검증하고 실제 저장의 소유자 및 서버 발송 대상 기준/계정별 미확인·재공유·중복 경로 확인. 확인된 원인만 최소 수정, 소유권/팀 접근 제한 유지. 본인 항목 때문에 발생한 신규 매칭은 별개이므로 유지, 기존 알림 읽음·표시 이력·배지·푸시 클릭 유지. 데모 알림을 실제 작업으로 오인하지 않도록 분리. 운영 실계정 증상은 별도 확인.
- 검증: 앱·OS 알림 수신 대상, 두 계정·다른 팀/팀 없는 계정, 미확인 중복·공유철회/재공유, 고객/매물/일정 및 신규 매칭 알림 구분, 계정 전환. 실제 문제 미재현이면 관찰 조건/증거 기록하고 기존 정상 경로 재작업 금지.

- 8-21-5 Codex 완료 검증(2026-12-10, 모바일 중계): 합성 DB로 실제 서버 조회·후보 계산 및 클라이언트 판정 6개 추가 테스트 통과. 전체 단위 1175/1175(샌드박스 OS 사용자 조회 오류 후 재실행 성공), lint 오류 0/기존 경고 16, 환경 파일을 제외한 격리 복사본에서 합성 설정으로 npm run build 성공(임시 junction 경로 오류 후 의존성 실복사로 해결). 직접 소스 검수에서 정상 신규 등록자의 자기 공유 알림 근거 없음. Git HEAD 대비 전체 작업 트리에는 선행 단계 변경도 존재하며, 이번 알림 관련 변경은 serverShareAlertScan.test.ts 추가 134줄; 매물 신규 페이지 차이는 기존 registrationSurface UI prop 한 줄뿐이다. 단계 직전 스냅샷 부재로 전체 변경 시점 귀속은 단정하지 않음.
- 데모 시드가 매물 팀공유 배지를 의도적으로 주입하는 경로 및 기존 회귀 테스트 확인. 실제 사용자 증상의 원인인지는 미확정. 8-21-6 문구 정리 시 체험과 실제 알림을 구분할 후속 항목으로 기록(이번 범위에서는 변경하지 않음). 즉시 발송의 actor 제외는 소스 계약 확인이며 실제 발송 테스트가 아니다. 앱/OS 실제 수신, 공유 철회·재공유, 계정 전환, 실계정 등록 및 운영 증상은 미검증. 정상 경로 회귀 검증 통과, 운영 원인 해결 완료로 간주하지 않음.
- 8-21-6 전 별도 승인 필요 후속 보안 보완: /api/alerts/dispatch의 서버 권한 검증 누락을 정적 검수로 확인. 서버의 인증 사용자·저장된 엔티티·팀 소속/접근 권한 및 공유 상태를 기준으로 권한과 발송 데이터를 검증하도록 보완하고, 기존 정상 공유/매칭과 개인정보 보호를 유지할 것. 실제 권한 위반 요청·외부 발송은 실행하지 않음. 우선순위 높음; 별도 승인 후 방어적 검수 필요. 이번 요청은 8-21-5 검증만 수행, 소스 수정·Claude 재호출·8-21-6 이후 실행·운영 DB 및 환경 파일 접근·커밋/푸시 없음.

- 8-21-5 후속 보안 보완 Codex 검증(2026-12-10, 모바일 중계): 관련 변경 4파일(serverWorkspaceEntities.ts, alerts/dispatch/route.ts, immediateAlertDispatch.ts, serverShareAlertScan.test.ts) 및 storage.ts 저장 후 호출 3곳 확인. 단위 1181/1181(샌드박스 uv_os_get_passwd ENOMEM 후 재실행 통과), lint 0오류/16기존 경고. 환경 파일 제외 임시 복사본 빌드는 상위 lockfile 경로 권한 오류(Turbopack 및 webpack) 후 복사본에만 root·tracing root 지정 및 합성 설정으로 성공(74페이지). 원본 소스 변경 없음.
- 정상 등록자 제외 및 다른 팀원 1명 후보, 팀 없는 본인 매칭 경로 유지(정적 검수), 타팀·없는 ID·삭제 행 거부 및 본문 부가 필드 미사용(합성 단위/소스 계약) 확인. 001에서 기본 컬럼, 005에서 workspace_id/created_by/created_by_name/deleted_at 세 테이블 모두 추가, 공유 컬럼은 005 일정·007 매물·010 고객·012 전체 보강 확인. 실 DB 적용 여부 미확인.
- 완료 보류: 비소유자 대상 권한 판정은 012의 공유 ON 조건과 동일하게 제한하고 신뢰 가능한 소유권 기준 사용을 검토할 것. 즉시 공유 수신자 제외 판정은 등록자/소유자 기준과 기존 스캔 기준을 일치시킬 것. 001 복합 기본키(user_id,id)와 대상 식별의 모호성도 검토할 것. 합성 테스트에 해당 권한 경계·수신자 판정 및 비정상 본문 형식의 400 처리 검증 추가 필요. 현재 이름/주소가 푸시 본문에 포함되는 기존 정책은 8-21-6 예정 사항이며 이번에는 임의 변경하지 않음. 실제 HTTP 연동·실제 푸시·운영 DB·E2E 미검증. 후속 보완 완료 전 8-21-6 진행 금지. Claude 호출·환경 파일 열람·운영 DB 접근·실제 푸시·커밋/푸시 없음.

- 8-21-5 후속 보안 보완 재검증(2026-12-10, 모바일 중계): 관련 변경 5파일 및 storage.ts 저장 호출 3곳 검수. 단위 1185/1185 통과(샌드박스 uv_os_get_passwd ENOMEM 후 재실행 성공), lint 오류 0/기존 경고 16, 환경 파일을 제외한 임시 복사본에서 합성 설정 및 복사본 빌드 root 지정으로 build 성공(74페이지).
- 요청된 공유 ON/팀 소속 조건, 소유자·등록자 제외 정보 및 라우트 전달, 단일 본인 행 우선·모호 행 거부는 합성 테스트/정적 검수에서 확인. 정상 두 팀원 기준 다른 팀원 1명 수신 후보 및 팀 없는 본인 매칭 호출 유지 확인(실발송 아님). 비정상 본문 400은 인증 및 VAPID 구성 후 분기에서만 확인되며 길이는 trim 이후 검사한다. 실제 HTTP 응답·실제 푸시·운영 DB·E2E 미검증.
- 보안 완료 보류: 012 SELECT의 본인 기준은 user_id이며 013 잠금도 user_id/workspace_id만 대상으로 한다. created_by는 스캔 수신 제외에는 사용 가능하나 현재 마이그레이션상 권한 판정의 신뢰 가능한 소유권 근거로 확인되지 않음. 권한 기준을 RLS와 일치시키거나 별도 신뢰성 보장 정책을 확정하고, 복합키 모호성 처리 및 본문 검증의 실행 테스트를 보강해야 한다. 소스 변경·Claude 호출·8-21-6 이후 진행·운영 DB 및 환경 파일 접근·실제 푸시·커밋/푸시 없음.

- 8-21-5 후속 보안 보완 최종 재검증(2026-12-10, 모바일 중계): **통과(마지막 created_by 신뢰성 보류 해소)**. 실제 Git 차이 및 라우트·발송 호출부 검수에서 접근 권한은 user_id 본인 또는 공유 ON+해당 워크스페이스 구성원으로만 판정하며 created_by는 ownerUserIds 수신 제외에만 사용함을 확인. 추가 합성 회귀 테스트와 기존 정상 공유·본인 접근·팀 없는 계정·모호 행 판정 유지 확인. 단위 1186/1186(샌드박스 uv_os_get_passwd ENOMEM 후 정상 권한 재실행 성공), lint 0오류/기존 16경고, 환경 파일 제외 임시 복사본·합성 설정·복사본 root 지정으로 build 성공(74페이지). 이전 검증의 HTTP 실응답·실계정/운영 DB·E2E·실제 푸시 미검증 조건은 유지하며 운영 증상 해결을 단정하지 않음. 이번 요청의 마지막 보류 사유 검증 완료. 소스 수정·Claude 재호출·8-21-6 이후 진행·운영 DB/환경 파일 접근·실제 푸시·커밋/푸시 없음.

### 8-21-6 — 알림 무엇인지 알아보기 쉬운 공통 문구
- 대상: `src/lib/alertMessaging.ts`, `src/lib/webPushSend.ts`, `src/lib/inAppAlerts.ts`, `src/lib/teamAlerts.ts`, `src/components/AlertBanner.tsx`, `src/lib/alertLabels.ts`, `src/lib/alertLabels.test.ts`, `src/lib/inAppAlerts.test.ts`, `src/lib/teamAlerts.test.ts`, `src/lib/serverShareAlertScan.test.ts`. 확인용 `src/lib/serverAlertDispatch.ts`, `src/lib/serverWorkspaceEntities.ts`, `src/lib/externalMatchAlerts.ts`, `src/components/InquiryUnreadSync.tsx`, `src/lib/notificationBadgeSync.ts`, `public/sw.js` (SW·배지 정책 수정 금지).
- 현재 OS share title은 '현장동선 · 팀공유', body는 이름/주소 등 label만 표시. 앱 내부는 '팀에서 공유한 고객이(가) 있어요' 형태. 사용자 요구: 무엇이 발생했는지 알림만 보고 이해할 수 있도록 알림 유형을 제목·본문에서 명확히 통일. 제안 기본: '현장동선 · 팀공유 고객' + '팀원이 고객을 공유했어요.', 매물/일정도 동일 문장, 신규 매칭/협업 매칭/채팅 메시지는 각 의미에 맞은 명칭(기존 구분 유지). 개인정보 보호를 위해 OS 잠금화면 및 앱 내부 카드에 고객명·전화·상세 주소·메시지 본문 노출하지 않음; 클릭하면 기존 정확한 대상 카드/상세에서 확인. 이름을 의미 없는 단독 body로 사용하지 말고 유형별 공통 formatter 재사용. 기존 태그·발생 건 ID·딥링크·읽음 처리·OS 배지·알림 큐 5초·스와이프·팀 공유 수신 조건/폴링 변경 금지. 기존 알림 종류 모두 의미/표현 일관성 확인, 이번 범위는 문구/표시 분류이며 새로운 알림 기능이나 알림함 추가 금지.
- 테스트: 고객·매물·일정별 title/body, 매칭/협업/채팅 구분, 개인정보 미노출, 링크·태그 동일, 앱/OS 문구 일관성 및 320/430px 글자 잘림·클릭 위치, 안드로이드 실제 알림 확인.

- 8-21-6 Codex 완료 검증(2026-12-10, 모바일 중계): 단위 1191/1191(초기 샌드박스 실패 후 정상 권한 재실행 통과), lint 오류 0/기존 경고 16, build 성공(환경 파일 제외 임시 복사본·합성 설정; 상위 lockfile 권한 오류 후 복사본 root 지정, 74페이지). Git 변경 및 webPushSend, WebNotificationSync/showMatchWebNotification, inAppAlerts/AlertBanner, 서버 발송·SW 직접 호출부 확인. 공유 고객/매물/일정 및 매칭/사이트내·협업·채팅 문구 구분, 제목/본문의 고객명·전화·주소·업체명·메시지 본문 미노출 확인(정적 계약·단위). 공유 태그·링크·account, 기존 큐/읽음/배지/SW/스와이프 변경 없음(HEAD 대비; 단계 직전 스냅샷 없음).
- 격리 Chromium에서 실제 빌드 CSS와 카드 DOM 구조를 재현하여 320/430px 각각 체험 공유·긴 채팅 건수·체험 매칭·협업 4문구 잘림 없음, 본문 링크와 닫기 클릭 영역 분리 확인. 실제 React 카드 마운트·라우팅/실계정 E2E·안드로이드 및 실제 푸시는 미검증.
- 완료 보류(체험 표시 일관성): 앱 카드는 demo_ 매칭/공유에 체험 접두를 붙이지만 WebNotificationSync는 데모 시드 매칭도 새 후보로 처리할 수 있으며 showMatchWebNotification의 OS 제목/본문에는 체험 표시 또는 데모 제외 조건이 없다. 실제 발송 없이 발견한 정적 경로이며 실기기 발생 여부는 미확인. 체험 OS 알림을 기존 발송 정책을 유지한 채 명확히 구분하도록 보완하고 모의 Notification 및 앱 후보에서 실제/체험 구분과 기존 태그·링크 보존 테스트를 추가할 것. 별도 구현 승인 필요. 8-21-7 미착수. 소스 수정·Claude 재호출·운영 DB/환경 파일 접근·실제 발송·커밋/푸시 없음.

- 8-21-6 체험 표시 보완 Codex 재검증(2026-12-10, 모바일 중계): **통과 — 위 체험 OS 표시 완료 보류 해소.** Git 차이 및 WebNotificationSync의 내 매칭/사이트내 매칭 직접 호출부 확인. pairKey에 demo_ 포함 시 제목·본문에만 체험 접두 적용, 실제 문구·권한·중복 방지·태그 ck·data.url·클릭 이동 불변. 앱 후보의 동일 분류 기준 확인(정적 검수). 단위 1192/1192(샌드박스 uv_os_get_passwd ENOMEM 후 정상 권한 재실행 통과), lint 0오류/기존 16경고, build 성공(환경 파일 제외 임시 복사본·합성 설정·복사본 root 지정; junction 제한 후 의존성 복사 재실행, 74페이지). 추가 단위 테스트의 모의 객체 생성 수 불일치 시 소스 계약으로 대체되는 약점은 Codex 독립 엄격 모의 검증으로 보완(내/사이트내 각각 고객만·매물만 체험 및 실제 6건의 반환값·정확한 제목/본문/태그/링크, 중복 및 권한 거부 확인). 실제 앱 후보 마운트·안드로이드 수신·실계정 E2E는 미검증. 이번 요청 범위의 보완 검증 완료, 8-21-7 미착수. 소스 수정·Claude 재호출·운영 DB/환경 파일 접근·실제 푸시·커밋/푸시 없음.

### 8-21-7 — Codex 통합 검증
- 각 단계에서 Claude는 CLAUDE.md의 중복 승인 금지 원칙에 따라 지시받은 확정 범위는 바로 구현·관련 테스트 작성하고, 범위 변경 또는 별도 승인 대상만 확인받는다. Codex가 변경 코드 및 직접 호출부 검수, `npm run test:unit`, `npm run lint`, `npm run build`와 해당 격리 브라우저 및 SQL 검증. 새 테스트 파일 생성 시 package.json test:unit 등록. E2E 실행 시 두 cleanup 명령 필수. 8-20의 캐시·사전 로딩·병렬화·보관·현재 알림/보안 성능 회귀 방지. 운영 DB 배포는 별도 승인. 출시 전 약관/개인정보·공개 동의 정책 정합성 확인. 완료 후 Claude 세션 클리어 및 다음 작업 판단.


- 8-21-7 Codex 통합 검증(2026-12-10, 모바일 중계): **로컬 코드 통합·자동 검증 및 격리 SQL 결합 통과, 출시 정책 일부 보류.** 전체 단위 1192/1192 통과(샌드박스 실패 후 정상 권한 npm.cmd 실행), lint 0오류/기존 16경고, build 성공(환경 파일 제외 임시 복사본·합성 설정·복사본 root 지정, 74페이지). HEAD 86eb665 기준 코드/Git diff --check 검수 통과, 등록 옵션·단일/기간·공개 동의·알림 호출부 충돌 징후 없음. 8-20 채팅 캐시/사전 로딩/병렬화/보관/배지 핵심 파일 변경 없음, 기존 회귀 테스트 포함 통과; 실제 성능 수치 비교는 운영 검증 대기.
- 001~035 번호 중복 없음, 네트워크 차단 임시 PostgreSQL 15 합성 auth 스키마에서 전체 순차 적용 성공, 035 동의 행 0건 확인, 컨테이너 제거. 기존 단계별 SQL 동의·권한·경합 및 격리 브라우저 검증 재사용. 공개 동의 문구와 가입/내정보수정/035 일치. 출시 전 기존 terms 탈퇴 아이디 영구 재사용 불가 문구와 023의 30일 후 재가입 정책 불일치 보완 필요(about 및 개인정보 처리 목적 포함). optionalTo=true의 미사용 반환 계약 변화는 현재 영향 없는 후속 검토 항목. 실기기 Android/iOS PWA, 실계정 가입/공개동의, 실제 DB·운영 성능·보관 검증 남음.
- 보고서: docs/WORK_REPORTS/2026-12-10-8-21-integrated.md. E2E 미실행(해당 cleanup 불필요), 운영 적용/환경 파일 접근/실제 발송/커밋·푸시/Claude 호출/원본 소스 수정 없음. Claude 세션 클리어 가능. 다음 구현 및 운영 적용은 별도 승인 후 진행.

## 8-22 — 매칭 즉시 원터치 전화 연결 정책 (명시 동의안 구현·로컬 검증 완료 86fd428 · 가입 화면은 8-28 반영)

### 8-22-0 — 작업 개요 및 정책 확정
- 외부 협업 매칭 카드와 문의 채팅에서 상대 업체의 등록 업무 전화번호로 즉시 원터치 전화 연결을 제공한다. 매칭 건마다 추가 동의를 받는 방식은 아니다.
- 사용자 최종 확정: 가입 전화번호를 한 번만 입력하고 협업 연락 목적·제공 대상을 명확히 안내하여 가입 시 선택 공개 동의를 받는다. 동의한 번호는 실제 매칭·문의 상대에게 즉시 전화 연결 가능하며 매칭별 추가 승인/별도 업무 번호/복사 버튼 불필요. 내정보수정에서 공개 중단·재개 가능. 기존 035 명시 동의·번호 변경 무효화·권한 경계 유지. 아래 8-22-2가 최종 실행 범위이며 (1)/(3)은 비교용. 기존 Q1~Q4 추가 질문은 이 확정으로 대체하고 운영 적용·커밋·푸시는 별도 승인.
- 실제 확인: `src/lib/publicContact.ts`의 normalizePublicPhone(ASCII 숫자/공백/하이픈, 숫자 8~11자리), publicPhoneOf, loadPublicPhones는 035의 public_agency_phones RPC 사용. `src/lib/publicNetworkMatch.ts`의 loadAgencies가 매칭 선정 업체에만 번호를 부착, `src/lib/propertyInquiry.ts`의 loadCounterparts가 문의 상대 번호를 조회하고 summaryWithoutPhone으로 저장 요약의 번호를 제거한다. `src/components/NetworkMatchSection.tsx`와 `src/app/chat/[threadId]/page.tsx`는 전화 가능 시 tel: 링크 표시. 즉 매칭별 재승인 기능이 아니라 계정 등록 번호에 대한 선행 동의 여부가 문제다.
- 가입 `src/app/signup/page.tsx`는 state 기본 false, 숫자 변경 시 false, 8자리 미만 체크 비활성, registerUser에 publicContactConsent 전달. `src/lib/signupDraft.ts`는 번호는 복원하지만 동의는 저장하지 않는다. `src/lib/auth.ts` → `src/app/api/auth/register/route.ts`는 명시 true에 한해 정규화 후 RPC 호출, 실패 시 가입 성공과 별도로 contact=off 안내. `src/app/account/edit/page.tsx` → `src/lib/publicContactClient.ts` → `src/app/api/account/public-contact/route.ts`는 현재 번호 및 버전으로 ON/OFF 저장, 전화번호 변경은 `src/app/api/auth/update-profile/route.ts`를 거치며 035 트리거가 동의를 무효화한다.
- `src/app/terms/page.tsx` 개인정보 항목은 기본 비공개·철회·변경 후 재동의를 명시하고 제3자 제공 항목은 협업 상대 제공을 별도로 더 명료화할 필요가 있다. 전화번호가 개인 휴대폰일 수 있으므로 업무 번호라는 명칭만으로 개인정보가 아닌 것으로 보지 않는다.

### 8-22-1 — (1) 가입 시 공개 선택 기본 권장 + 철회 유지 (비선택·비교용)
- 정확한 수정 대상: `src/app/signup/page.tsx`, `src/app/account/edit/page.tsx`, `src/app/terms/page.tsx`, `src/lib/auth.ts`(주석/계약 정합성), `src/lib/publicContact.test.ts`(회귀 및 가입 전달 계약). API 검토 대상 `src/app/api/auth/register/route.ts`, `src/lib/signupDraft.ts`, `src/lib/publicContactClient.ts`, `src/app/api/account/public-contact/route.ts`, `src/app/api/auth/update-profile/route.ts`; 기존 명시 동의·버전 계약으로 충족되면 수정하지 않는다.
- 가입 UI에서 유효 번호 입력 시 공개를 권장한다. 사용자가 명시적으로 공개/비공개를 선택하고 제출 전에 대상과 목적을 확인하도록 한다. 요청된 기본 ON 체크는 선택 동의의 적극적 의사표시가 약해지는 위험이 있으므로 법적 적합성 검토 및 사용자 확정 전 구현하지 않는다. 더 안전한 권장 UX는 공개 권장 문구와 공개/비공개 명시 선택(초기 미선택 또는 기존 OFF), 매칭 때마다 승인 없이 저장된 유효 동의로 즉시 전화 연결이다. 기본 ON이 적법하다고 확인된 경우에도 처음 유효 번호 입력 시에만 기본 선택 적용, 명시 OFF를 입력 편집/복원으로 덮어쓰지 않고 새 번호 교체 시 선택을 다시 확인, 가입 완료 전 공개 선택을 명확히 확인한다. 누락/false 요청은 서버에서 계속 비공개, 무효/빈 번호는 공개 불가, 저장 실패 안내 유지. TS/SQL 정규화 기준 일치 유지.
- 번호 변경 정책 권장: 자동 승계 금지. 새 번호 주체가 다를 수 있고 기존 동의 대상으로 볼 수 없어 현재 035의 무효화를 유지한다. 내정보수정에서 번호 저장 후 새 번호 공개 선택을 바로 안내해 재동의 마찰 감소(저장 성공 및 최신 버전 확인 후 별도 명시 동의, 실패 시 비공개 표시). 형식만 다른 변경은 유지, 삭제/원복은 재동의 필요. 기존 OFF/행 없음 계정은 자동 ON 및 백필 금지; 기존 회원에게 공개 선택 안내는 가능하나 자동 전환 금지.
- 매칭·채팅 서버와 카드 tel: 로직 및 035 SQL은 변경 불필요. 약관은 선택 방식, 대상(실제 매칭/문의 상대 업체), 제공 항목(등록 번호), 연락 목적, 제공 시점/기간, 거부·철회 방법 및 거부 시 전화만 제한되고 채팅 가능함을 실제 동작과 일치시킨다. 이미 상대가 확인한 번호의 회수는 보장할 수 없다는 점도 검토. 기본 ON 확정 시 기존 기본 비공개 문구를 실제 정책으로 조정하되 운영 고지/법적 검토 선행.

### 8-22-2 — 가입 시 한 번 동의, 실제 매칭·채팅에서 즉시 전화 연결 (사용자 확정)

- **확정 정책:** 신규 가입 시 등록 전화번호(`profiles.phone`) 하나만 사용. 유효 번호를 입력하면 협업 연락 목적·대상·공개 선택을 이해하기 쉽게 안내하고, 이용자가 직접 공개에 동의한 경우에만 저장된 번호를 사용한다. 초기 미선택/OFF 유지(자동 체크·묵시 동의 금지), 번호 미입력·비동의면 채팅 가능, 번호 있는 동의자는 실제 외부 매칭 카드와 기존 문의 채팅의 참여 상대 업체에만 즉시 전화 연결(매칭별 재동의 없음). 내정보수정에서 중단/재개 가능. 기존 테스트 계정은 명시 동의 상태 유지; 031 번호/동의 이전 또는 기존 비동의 자동 공개 금지. 번호 변경/삭제/원복 시 035 무효화·재동의 유지.
- **대상 및 확인:** `src/app/signup/page.tsx`, `src/app/account/edit/page.tsx`, `src/app/terms/page.tsx`, `src/lib/publicContact.test.ts`; 필요 시 기존 테스트 `src/lib/publicNetworkMatch.test.ts`, `src/lib/propertyInquiry.test.ts`. 실제 확인된 호출부 `src/lib/auth.ts`, `src/app/api/auth/register/route.ts`, `src/lib/signupDraft.ts`, `src/lib/publicContactClient.ts`, `src/app/api/account/public-contact/route.ts`, `src/app/api/auth/update-profile/route.ts`, `src/lib/publicContact.ts`, `supabase/migrations/035_profile_public_contact.sql`, `src/lib/publicNetworkMatch.ts`, `src/lib/propertyInquiry.ts`, `src/components/NetworkMatchSection.tsx`, `src/app/chat/[threadId]/page.tsx`는 기준 계약 확인용. 현재 가입/내정보/035 서버의 명시 동의 흐름이 이미 구현되어 있으므로 충족한 기능은 재구현하지 않으며, 필요 시 사용자 안내와 기존 테스트만 보완한다.
- **가입 화면:** 한 번 입력한 전화번호 바로 아래에 공개 선택을 배치하고, 공개하면 매칭·채팅 상대 업체가 즉시 전화할 수 있음을 명확하게 권장한다. 선택 항목임을 구별하고 유효 번호 없음일 때 체크 불가, 명시적 OFF 유지, 변경 시 현재 동의 무효화, 가입 요청 누락/false는 비공개, 저장 실패 시 기존 안내 유지. 별도 번호 입력/복사/매칭별 팝업을 추가하지 않는다. 전화번호 입력 및 가입 이벤트 게이트 유지.
- **내정보수정:** 현재 계정 번호와 공개/비공개 상태, 공개 목적·대상, 쉽게 중단/재개할 수 있는 기존 스위치 명확화. 저장 전 번호 미노출, 번호 변경 후 다시 선택·동의, 동시 변경·버전 충돌·오류 처리 유지. UI 문구만 필요한 경우 서버 변경 없음.
- **공개 범위·보호:** 실제 서버가 선정한 매칭 업체 또는 실제 참여 채팅 상대에게만 최신 유효 동의 번호를 반환. 비매칭·비참여·비인증·기존 접근 불가 대상, 고객/임대인/임차인/협력부동산 연락처, 상세 주소·메모·비밀번호·원본 ID 등 미공개 정보 신규 노출 금지. 기존 전화 버튼·채팅 캐시 번호 제거·공개 철회 후 최신 조회 효과 유지. 부재/무효/미동의/확인 실패 시 전화 버튼 없음. DB 035 원본 및 동의/RPC/트리거/권한 계약 변경 금지; **036 신규 SQL은 이번 선택에서 불필요**.
- **약관·고지:** 기존 terms의 계정 항목 및 제3자 제공·처리 절에 실제 협업 상대 업체 제공 목적, 항목(등록 번호), 대상, 제공 시점/보유·이용 기간, 거부/철회 방법, 거부 시 전화 연결만 제한되고 채팅 가능함을 실제 동작에 맞게 구체화한다. 이미 확인한 번호 회수는 보장할 수 없으므로 고지 범위 검토. 타 약관 조항은 이번 범위 밖. 출시 전 전문가 확인은 유지하며 합성 데이터에서 개발·검증, 운영 DB/실계정/배포는 별도 승인. 동의 없는 공개나 기본 공개/opt-out만으로 대체하지 않는다.
- **검증:** 8-22-4의 기존 035 및 동의/철회/번호 변경/번호 없음/저장 실패/양방향 매칭·참여 채팅/비매칭·비참여 차단·개인정보 비노출 회귀. 가입 및 계정 안내는 320/430px에서 명확하고 중복 입력·팝업 없음. 이미 구현·검증한 부분은 반복하지 말고 이번 변경이 필요한 곳만 구현·테스트 작성. Codex가 최종 검수한다.
- **실행:** 사용자 승인 확정 범위의 구현은 추가 승인 요청 없이 진행. Claude 8-22-2만 구현 후 Codex 8-22-4 검증. SQL/운영 적용/커밋·푸시는 별도 지시 유지.

### 8-22-3 — (3) 현행 유지 (비선택·비교용)
- 소스·SQL 변경 없음. 가입 기본 OFF, 명시 동의와 번호 일치 시 매칭 직후 전화, 미동의/철회/변경 전에는 채팅만. 요구사항 중 모든 번호 즉시 공개는 충족하지 못한다. 기존 검증 기록 재사용, 035 운영 적용은 별도 승인.

### 8-22-4 — 공통 검증 및 마이그레이션 결정
- 035는 이미 커밋·푸시됐으며 사용자 제공 운영 SQL Editor 조회 결과에서 028~035 대표 구조가 모두 존재함(035 profile_public_contacts 및 032 읽음 테이블 포함)을 확인했다. 전체 함수·트리거·권한·운영 동작까지 검증된 것은 아니므로 035 재적용하지 말고 필요한 정밀 조회만 수행한다. 기존 검증 기준과 공유 이력을 보존하기 위해 035 원본은 유지. (1) 또는 (3)은 DB 기본 false를 유지하고 신규 SQL 불필요. 정책상 DB 변경이 필요한 경우에만 신규 `supabase/migrations/036_*.sql`로 분리, 001~035 순차 적용 및 035 적용 상태에서의 업그레이드를 격리 합성 PostgreSQL로 검증. 운영 적용/커밋/푸시 별도 승인.
- 직접 호출부 회귀 검수: `src/lib/publicNetworkMatch.ts`, `src/lib/propertyInquiry.ts`, `src/components/NetworkMatchSection.tsx`, `src/app/chat/[threadId]/page.tsx`, `src/hooks/useNetworkMatches.ts`, `src/lib/inquiryThreadCache.ts`, `src/lib/inquiryListCache.ts`, `src/lib/networkMatchClient.ts`, `src/app/api/property-inquiries/route.ts`, `src/app/api/property-inquiries/[threadId]/messages/route.ts`. 채팅 캐시는 번호를 제거하고 최신 응답으로 복원하는 기존 경로 유지. 정책과 별개로 이미 열린 카드/채팅에는 다음 정상 갱신 전 이전 결과가 있을 수 있으므로 신규 조회 즉시 반영과 기존 화면 갱신 지연을 구분하여 검증하고, 실시간 철회 요구가 있으면 별도 범위 확정. 전화 버튼 최신 상태·거래 종료·읽기 전용 정책은 기존 권한 계약 유지.
- 합성 단위 테스트: `src/lib/publicContact.test.ts`, `src/lib/publicNetworkMatch.test.ts`, `src/lib/propertyInquiry.test.ts`, `src/lib/networkMatchClient.test.ts`, `src/lib/inquiryThreadCache.test.ts`, `src/lib/inquiryListCache.test.ts`. 승인 정책별 유효 번호/빈값/무효값/ON/OFF/기존 회원/철회/번호 교체·삭제·원복·서식 변경/동의 저장 실패/동시 변경·버전 충돌, 비매칭·비공개·비참여·비인증 응답에 번호 없음, 고객·임대인·협력부동산 번호 등 금지 PII 미노출, 요약/캐시/푸시로 번호 확산 없음. 공개 가능 매칭 카드 및 채팅 tel: 값 일치, 채팅 기능 유지. 필요 범위 테스트만 추가하고 신규 파일은 테스트 실행 목록 확인.
- 격리 320/430px 브라우저 합성 API 검증: 가입 번호 입력·수정·선택·복원·OFF 유지·동의 저장 실패 안내, 내정보수정 ON/OFF 및 번호 변경 재확인, 양방향 매칭과 참여 채팅의 최신 번호/전화 버튼 표시(메시지 전송 불필요), 비공개·철회·무효 번호에서 버튼 없음, 가로 넘침 없음. 실제 전화 발신 금지. Codex가 npm run test:unit, npm run lint, npm run build 및 필요한 격리 SQL/브라우저 검증 수행. 환경 파일 없는 격리 복사본·합성 설정 사용. 실제 운영/실계정/E2E는 별도 승인(승인된 격리 E2E 후 cleanup:e2e-users 및 cleanup:test-data 필수).
- 개인정보 검토 참고: 개인정보 보호법 제17조(제3자 제공 근거 및 고지 사항), 제22조(구분된 명확한 동의), 시행령 제17조. https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1033215015 및 https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1034515885 . 법적 적합성 확정 아님. 출시 전 전문가 확인 및 사용자 정책 승인 필요.
- 절대 금지: 환경 파일/운영 DB 접근, 001~035 원본 변경, 031 데이터 복사/자동 공개, service_role 클라이언트 노출, RLS/013/019/withApiErrorLog/applyMatchPoolRedaction 우회, 원본 PII/번호 로그 저장, 기존 기능 게이트 및 매칭/채팅 권한·보관정책 임의 변경. Next.js 16 구현 전 node_modules/next/dist/docs 관련 가이드 확인. 이번 모바일 중계는 PLAN.md만 작성, Claude 재호출·구현·테스트 실행 없음.
- 진행 순서: 사용자 명시 동의 기반 즉시 연결 정책 확정 → Claude 8-22-2의 필요한 사용자 안내/테스트만 구현 → Codex 8-22-4 검증 → 출시 전 법률 검토 결과 확인 및 별도 운영 승인. Q1~Q4 추가 확인 종료, 기존 8-21 검증 기록 재사용. 035 원본 유지, 036 불필요.

- 8-22-4 Codex 완료 검증(2026-12-10, 모바일 중계): **8-22-2 구현 및 로컬 검증 통과.** 실제 Git 변경은 가입·내정보수정·약관 안내 및 publicContact.test.ts 4개 파일과 PLAN.md로 한정, 035/서버/매칭·채팅 로직 변경 없음. diff --check 통과. 단위 1193/1193(샌드박스 uv_os_get_passwd ENOMEM 후 정상 권한 재실행), lint 오류 0/기존 경고 16, build 성공(환경 파일 제외 복사본·합성 설정, 74페이지).
- 격리 Chromium(실제 빌드 HTML/JS/CSS, 외부 요청 차단, 합성 API) 가입 및 내정보수정 320/430px 모두 통과: 문구 잘림·가로 넘침 없음, 가입 기본 미체크·8자리 미만 비활성·라벨 클릭 선택·번호 변경 해제, 계정 공개 ON/OFF 및 번호 수정 중 ON 차단. 초기 검증 도구의 한글 인코딩 및 안내 모달 클릭 가로막힘은 ASCII 선택자와 정상 모달 닫기 후 재검증 통과.
- 정합성: 명시 동의·즉시 전화·중단/재개·번호 교체 무효화·미동의 채팅 가능, 실제 매칭 선정/참여자 조회에만 동의 번호 제공 및 tel: 조건/캐시 번호 제거 기존 계약 유지, 관련 합성 단위 회귀 통과. 035/격리 SQL 기존 8-21 검증 재사용, 이번 SQL 변경·036 불필요. 신규 실제 매칭·채팅 브라우저 화면, 실인증 E2E·운영 DB·실기기, 이미 열린 화면의 철회 실시간 반영 및 출시 전 법률 검토는 미검증/별도 승인. 소스 수정·Claude 재호출·환경 파일 접근·실제 전화/푸시·커밋/푸시 없음. Claude 세션 클리어 가능; 다음은 출시 전 전문가 확인 및 별도 운영 승인.
## 8-24 — 체험 샘플 기능 폐지 (구현·격리 검증 완료 7044535 · 036·037 적용은 사용자 보고)

### 8-24-0 — 작업 개요·순서·결정
- 가입/로그인 이후 자동 생성하는 고객·매물·일정 및 가짜 매칭/공유 알림을 폐지하고, 실제 등록 데이터만 사용하는 서비스로 전환한다.
- 번호는 기존 8-23 보존을 위해 8-24로 부여하되 실행은 8-24-1 → 8-24-2 → 8-24-3 → Codex 8-24-4 → 8-23-1~3 → Codex 8-23-4 순이다. 기존 8-21~22 검증 이력은 보존한다. 운영 데이터 정리/배포는 별도 승인 및 아래 순서 필수.
- 읽기 전용 조사 결과: 신규 가입 자체에 직접 시드 호출은 없고 AuthGate 로그인/가입 경로 이동 및 일반 세션 부팅 두 호출이 seedDemoDataIfNeeded → POST /api/demo/seed → service_role upsert로 연결된다. 7일 만료는 숨김 및 soft delete이며 기존 DB 물리 삭제를 보장하지 않는다. 관리자 복구 및 독립 스크립트도 생성 가능하다.
- 기본 제안: 기존 샘플은 사용자 확인 후 정리(활성/soft-deleted 모두); 운영 DB에서 실제 수량/사용자 수정 여부는 조사하지 않았음. 사용자 변경이 섞인 샘플, 실제 일정이 샘플 고객을 참조하는 경우 등은 별도 보존/정리 정책 확인 전 삭제 금지. 삭제 승인 전에는 기존 행을 보통 데이터처럼 공개하거나 관리자 집계에 넣지 않도록 기존 차단 조건 유지. 완료 상태는 기존 잔존 샘플을 정리한 뒤 모든 상시 데모 전용 분기를 제거하는 것. 데이터 삭제 미승인 상태로 최종 코드 운영 배포 금지.
- OS 업체명은 8-23의 기존 숨김 기본값 유지. 사용자 기능 소개 모달, 일반 계약마감 알림, 입력 예시, 테스트 전용 합성 데이터, 인테이크/네비 학습 샘플과 E2E 계정은 체험 기능이 아니므로 유지.

### 8-24-1 — 생성원·관리자 복구·체험 안내 폐지 (Claude 구현)
- 삭제: `src/lib/seedDemo.ts`, `src/app/api/demo/seed/route.ts`, `src/lib/adminDemoRestore.ts`, `src/app/api/admin/restore-demo-seed/route.ts`, `scripts/restore-demo-seed.ts`, `scripts/seed-test-account.mjs`(체험 데이터 생성 전용, 실제 사용자 데이터 초기화 스크립트를 대체 생성하지 않는다). `package.json`의 restore:demo-seed 제거. 다른 참조가 있으면 해당 호출만 제거.
- 수정: `src/components/AuthGate.tsx`의 import/두 호출 제거(인증, redirect, pending notification, light 경로, ready 유지); `src/app/admin/page.tsx` 데이터 탭 복구 버튼·요청·상태/결과 UI 제거(일반 데이터 복구·E2E 정리·감사 기록 유지); `src/app/about/page.tsx` 체험 GuideItem 삭제. `src/app/terms/page.tsx`, `src/app/signup/page.tsx`, `src/app/login/page.tsx`, `src/app/api/auth/register/route.ts`, `src/app/api/auth/login/route.ts`는 조사상 직접 체험 문구/시드 참조 없음; 추가 발견 없으면 변경하지 않는다.
- `src/lib/demoSeedPayload.ts`에서 생성 전용 payload/actor/version/date 함수 제거, 아직 8-24-3에서 사용할 기존 행 보호 상수/TTL 함수만 일시 유지. `src/lib/auth.ts`와 `src/lib/types.ts`의 demoRestoredAt은 TTL 의존 제거 단계까지 유지. 기존 세션의 API 호출도 서버에서 더 이상 생성하지 못해야 한다(삭제된 경로 404/405). 관리자 감사 로그 과거 기록은 삭제하지 않는다.

### 8-24-2 — 기존 데이터 정리·DB 전환 설계 및 신규 SQL (Claude 구현, 운영 실행 금지)
- 현재 마지막 마이그레이션 035_profile_public_contact.sql 확인. 기존 001_init.sql의 profiles.demo_seed_version, recent_customer_ids(jsonb), 030/033/034의 create_property_inquiry demo 제외 중 최신 유효 정의는 034_property_inquiry_hide.sql. 신규 파일 후보 `supabase/migrations/036_retire_demo_data.sql`, `supabase/migrations/037_remove_demo_inquiry_guard.sql` (구현 시 번호 재확인); 운영 삭제 승인 전 데이터 삭제 SQL을 자동 마이그레이션으로 실행하지 않는다. 작성 범위 및 격리 검증만 승인받고, 실제 삭제·컬럼 삭제 시점은 별도 사용자 승인. 036에는 정리/컬럼 제거의 전환 조건 명시, 037은 034의 최신 함수 정의·권한/grant·잠금 및 나머지 검증을 그대로 보존하고 데모 전용 조건만 제거. 001~035 원본 수정 금지.
- 삭제 전 읽기 전용 집계/검토용 SQL(건수 중심, 개인정보 원문 출력 금지): customers/listed_properties/schedules의 실제 문자 접두어 demo_cust_, demo_prop_, demo_sch_ 및 기타 역사적 demo_ ID, 소유자별 복합키(user_id,id), payload.id 일치, 활성/삭제/공유 상태, 실제 사용자 수정 및 중복 식별. 현재 핵심 ID는 demo_cust_1/demo_prop_1/demo_sch_1, 일정의 내장 매물 demo_sch_prop_1a. LIKE의 _는 와일드카드이므로 기존 demo_%를 그대로 삭제 조건으로 사용하지 말 것. 식별 불확실한 행은 자동 삭제 금지. 실데이터와 동일한 이름/주소/전화로 판정하지 않는다.
- 실제 일정 payload.customerId 및 내장 매물 참조, profiles.recent_customer_ids, ui_prefs(읽음/숨김/공유·매칭 쌍/시각), auth.users.user_metadata.demo_restored_at, alert_push_log, navi_meeting_parse_samples, 문의 테이블(030~034), soft-deleted 및 삭제 계정 스냅샷 등 참조/보존 제약을 검토. 실제 일정/채팅/기타 실데이터는 통째로 지우지 않는다. 참조 충돌·편집된 샘플은 사용자 정책 결정 전 보류. 승인된 대상만 트랜잭션 정리, 백업/복구 절차 및 전후 수치/실데이터 불변 검증, 필요 시 샘플 일정→매물→고객 순 삭제. 일반 ui_prefs/최근 고객 목록/메타데이터의 다른 키는 보존. 감사/보관 의무 데이터는 정책 없이 삭제 금지.
- `demo_seed_version` 컬럼 제거는 모든 앱/관리자/스크립트 참조 및 구버전 서버 종료 확인 후 시행. auth metadata는 승인된 정리에서 해당 키만 제거하거나 무해한 역사적 값으로 남긴다. 출시 순서: 시드 생성 서버 먼저 차단 → 백업·대상 검토·사용자 삭제 승인 → 기존 샘플 행 및 관련 상태 정리/동시 재생성 방지 확인 → 최종 코드/DB 전환(구버전 탭 및 SW 캐시, old API/컬럼 참조 호환 확인) → 샘플 제외를 제거한 코드 공개. 운영 DB 조사/SQL 실행/배포는 지금 범위 아님. 운영 승인 전 격리 DB에서만 검증하고 실제 사용자 행 수는 미확인으로 보고.

### 8-24-3 — 잔여 분기·알림·테스트 정리 (Claude 구현, 운영 배포는 8-24-2 전환 의존)
- 삭제: `src/lib/demoSeedPayload.ts` 잔여 전체. `src/lib/auth.ts`, `src/lib/types.ts`: demoRestoredAt 매핑/타입 제거. `src/lib/storage.ts`: 생성자 관리자 강제/agency snapshot 예외, 만료/본인 데모 전용 조회·Realtime 필터, 공유 변경 데모 거부, 워크스페이스 강제 null, get/setDemoSeedVersion 제거. 일반 소유권/삭제/숨김/공유 검증·정상 snapshot 보존·캐시 갱신 유지.
- `src/lib/entityCache.ts`: 등록자 메타 갱신 제외 제거. `src/lib/networkShare.ts`: isDemo 인자 및 데모 자격 분기 제거, 본인/계약완료 자격 유지. UI `src/app/customers/page.tsx`, `src/app/customers/[id]/page.tsx`, `src/app/properties/page.tsx`, `src/app/properties/[id]/page.tsx`, `src/app/navi/page.tsx`, `src/app/schedules/[id]/page.tsx`: 예외 소유자 재지정, 칩/스와이프/공유 자격·데모 숨김 제거; 멤버 2명 이상·본인 소유·일반 공유 및 완료 조건 유지.
- 서버 `src/lib/workspaceServer.ts`: unlinkDemoFromWorkspace 및 두 호출, attach 필터 제거; `src/lib/serverWorkspaceEntities.ts`, `src/lib/publicNetworkMatch.ts`, `src/lib/serverShareAlertScan.ts`: 데모 후보 제외만 제거, 실제 소유자/멤버/공유/완료/삭제/발송·개인정보 차단 유지. 관리자 집계/목록 및 프로필 갱신 `src/app/api/admin/summary/route.ts`, `src/app/api/admin/accounts/[id]/route.ts`, `src/app/api/admin/accounts/[id]/entities/route.ts`, `src/app/api/admin/properties/route.ts`, `src/app/api/auth/update-profile/route.ts`: DEMO_ENTITY_ID_LIKE import 및 not 조건만 제거. 운영 정리 이전에 이 코드가 적용되지 않도록 한다.
- 알림 `src/lib/alertMessaging.ts`, `src/lib/inAppAlerts.ts`, `src/lib/webNotifications.ts`: markDemoAlertText와 체험 접두어 제거, 8-23 변경은 이 단계에서 하지 않는다. `src/lib/teamAlerts.ts`, `src/lib/serverUiPrefs.ts`, `src/lib/userUiPrefs.ts`: injectDemoTestAlerts, preserveDemoMatchAlerts/구 preserveDemoShareAlerts, stripDemoShareAlerts 및 샘플 쌍·공유 강제 유지 제거. 과거 로컬 저장 상태/remote ui_prefs에서 샘플 ID·쌍·alertSince·숨김/표시 이력을 정리하는 일회성 호환 정규화 필요(일반 읽음 상태와 다른 계정 보존). 구버전 PWA나 저장 상태가 샘플을 재주입하지 않는지 검증. 정리 전용 과거 ID 참조는 기능이 아닌 마이그레이션 예외로 명시하고 영구 필터/생성은 남기지 않는다. 무차별 localStorage.clear 금지. 기존 알림 태그·링크/중복 방지/배지/실제 발송 유지.
- 테스트 수정: `src/lib/alertLabels.test.ts`, `src/lib/inAppAlerts.test.ts`, `src/lib/notificationBadgeSync.test.ts`, `src/lib/networkShare.test.ts`, `src/lib/publicNetworkMatch.test.ts`, `src/lib/serverShareAlertScan.test.ts`, `src/lib/teamAlerts.test.ts`, `src/lib/userUiPrefs.test.ts`: obsolete demo assertions/flag fixtures 제거·일반 합성 ID로 대체, 보안/정상 알림/계정 격리 및 레거시 정규화 회귀 보강. `scripts/inspect-db.mjs` 조회 컬럼 및 demo 집계 제거, `scripts/cleanup-e2e-users.mjs`는 주석 정리만(E2E 데이터 정리 유지).
- E2E: 직접 demo ID/시드 호출을 의존하는 스펙 없음(정적 검색); `e2e/auth-signup-login.spec.ts`와 `e2e/helpers.ts`는 데모 계약마감 모달을 전제한 주석/대기 경로 존재. 일반 실데이터 계약마감 닫기 helper는 유지, 신규 빈 계정에 불필요한 데모 대기만 제거. 기존 E2E는 직접 등록/helper 합성 행 중심이며 암묵적 기본 건수/first 선택 여부 검토. 신규 가입→로그인→새로고침→재로그인 3테이블 0건, 신규 등록/일정/공유로 기능 수행하는 격리 테스트 추가. 홈 deadline 모달은 실제 마감 임박 고객이 있을 때만 검증.
- 빈 상태 조사: `src/app/page.tsx` due.length===0이면 deadline 표시 안 함, customers/properties/navi는 기존 빈 목록 문구 존재, `src/app/schedules/new/page.tsx` 검색 빈 상태/고객 없음 및 매물 직접 입력 확인. 기능 소개는 유지. 빈 상태에서 추가 CTA·등록·게스트 일정·검색·배지 0·비정상 상세 링크/알림 없음 검증; 문제 발견 시 해당 페이지 최소 수정.
- 문서: `docs/APP_BRIEF_FOR_AI.md`, `docs/ALERT_SHARE_PUSH_RULES.md`, `docs/FLYER_PAMPHLET_GUIDE.md` 현행 기능/안내를 실제 데이터 및 별도 합성 테스트 계정 기준으로 정리. PROJECT_STATUS.md는 구현 후 Codex가 별도 현황 갱신 지시 시 수정(120줄 이내); 기존 작업 보고서/마이그레이션 역사 기록은 보존. 이전 PLAN 실행 명세의 데모 제외는 본 단계로 대체됨(완료 이력은 수정하지 않음).

### 8-24-4 — Codex 검증 기준 (Claude 구현 대상 아님)
- 실제 변경/직접 호출부 및 전체 참조 검색: demo_, isDemo, demoSeed, demoRestoredAt, preserveDemo, markDemoAlertText, 체험/데모, restore:demo-seed. 허용 잔존은 역사적 SQL/문서·정리 전용 호환/회귀 테스트뿐. 일반 단어(tildeMoney, guide 등)와 별도 테스트·학습 샘플은 유지. 새 생성 경로/API/admin 버튼/가짜 알림 없음.
- npm run test:unit / npm run lint / npm run build; 추가 테스트 등록 확인. 격리 DB에서 신규 SQL 전후 샘플 활성·삭제 행, 같은 이름/주소의 정상 행, 복합키·실제 일정 참조·보관/감사·정상 ui_prefs, 두 계정의 기존 RLS/013/019/공유/채팅 RPC와 동시성 검증. 신규 SQL은 이미 삭제 승인되지 않은 운영 DB에 적용하지 않는다.
- 320/430px 격리 브라우저: 빈 계정 홈/고객/매물/내비/일정 등록, 일반 신규 등록·수정·매칭/공유·마감·알림/OS 모의 Notification 및 읽음/계정 전환. 과거 로컬/원격 데모 상태에서 일반 이벤트 이력 보존, 샘플 배지/흔적/알림/링크 삭제. 신규·재로그인에 시드 요청 없음. 실제 발생 건만 알림, PII 차단·권한·공유 조건 회귀. E2E는 승인된 격리 환경에서만 실행, 실행 후 npm run cleanup:e2e-users 및 npm run cleanup:test-data 필수(운영 대상 실행 금지).
- **절대 금지:** .env* 열람·변경, 비밀값 노출, 운영 DB 실행/외부 발송/커밋·푸시, 기존 001~035 SQL 변경, 보안/약관의 무관한 변경, withApiErrorLog/RLS/013/019/applyMatchPoolRedaction 및 기능 게이트 우회, auth/cache/Realtime 단일 경로 변경. 구현 전 node_modules/next/dist/docs 관련 가이드 참조. 실제 DB/실기기/운영 미검증은 보고. 8-24 검증 통과 후 세션 클리어 가능, 8-23 진행.
#### 8-24-4 Codex 완료 검증 (2026-12-10, Claude 모바일 중계)
- **부분 통과 / 완료 보류. 8-23 착수 금지.** 생성 API·관리자 복구·스크립트 삭제 및 빌드 라우트에서 두 API 제거 확인. 실행 코드의 체험 참조는 teamAlerts 호환 정규화에만 남음. 001~035 변경 없음.
- Codex 직접 실행: 단위 1192/1192 통과(샌드박스 uv_os_get_passwd ENOMEM 후 정상 권한 재실행), lint 오류 0/경고 16, build 성공(환경 파일 없는 임시 복사본·합성 설정, 72페이지; 초기 junction 오류 해결). 변경 단위 테스트 등록 확인. propertyPasswords.test.ts는 기존 npm 단위 목록 미등록. diff --check는 문서 2곳 Markdown 줄 끝 공백 지적(기능 차단 아님).
- SQL 037: 줄바꿈 정규화 후 034의 create_property_inquiry 본문에서 데모 LIKE 조건만 제거됨 확인, revoke/grant·SECURITY DEFINER·search_path·잠금·보관/숨김 로직 유지. SQL 036: 정확한 ID 비교, 참조 검사 LIKE의 밑줄 escape, service_role 전용 grant 확인. 단, 편집 행/역사적 ID/충돌 정책 미충족.
- 격리 Docker PostgreSQL 15(네트워크/포트 없음, 최소 합성 스키마, 종료 후 컨테이너 제거): 036 적용 및 false 미삭제, anon/authenticated 실행 불가/service_role 가능, 삭제 샘플 정리 및 다른 ID/참조 충돌 계정 보존, 최근 고객 정상 값/ui_prefs 보존, 반복 호출 0건 통과. **실패 재현:** 수정된 demo_cust_1(생성·수정 시각 다름)도 true 호출로 삭제됨. 037 함수 생성 성공, 실제 RPC 실행/전체 RLS·013/019·공유·동시성 검증은 미수행. 320/430px 신규 가입/재로그인 E2E 미수행(신규 빈 계정 회귀 스펙 미작성). 운영 E2E/cleanup 미실행.
- **필수 수정 목록(8-24 선행 보완; 소스 수정은 Claude 담당):**
  1. 036_retire_demo_data.sql: 편집된/식별 불확실한 샘플은 자동 삭제에서 제외하고 별도 건수 보고. exact ID만으로 사용자 수정 여부 확정 금지; payload.id/생성·수정 이력/공유·삭제 상태·역사적 접두어 및 다른 참조·보관 항목을 읽기 전용 검토에 포함. 실제 일정/문의 링크는 소유자 복합키와 구조화된 참조 기준으로 검사하고 정상 상대 계정 과잉 제외 및 공유 참조 누락을 검토. false/true 사이 신규 참조·편집 및 동시에 실행되는 정리의 경쟁 조건을 방지하고 실제 삭제 건수 보고. 충돌/보류 샘플이 남으면 037·최종 앱 공개 금지 또는 사용자 승인된 별도 전환 정책 필요. 036/037 주석의 시드 차단→승인된 정리→최종 분기 제거 공개 순서를 실제 배포 계획과 일치시킬 것. 001~035 원본 유지.
  2. teamAlerts.ts의 dropLegacyDemoAlertState는 매번 로컬 로드/원격 적용 시 접두어/부분문자열을 제거하므로 정상 ID(예: demo_cust_real) 또는 정상 ID에 포함된 문자열도 누락될 수 있음. 정확한 샘플 ID/쌍/키 파싱과 계정별 버전 있는 일회성 정규화·지속화, 구버전 상태 재주입 방지, teamShareHides/userUiPrefs의 hides 및 표시 이력 정리까지 구현·회귀 검증. 일반 읽음/이력/타 계정 보존. 로컬 로드·원격 반복/계정 전환·정상 유사 ID·숨김과 레거시 상태 테스트 추가.
  3. e2e/auth-signup-login.spec.ts 및 helpers.ts: 신규 가입→로그인→새로고침→재로그인 3테이블 0건, 시드 요청 없음·빈 화면·일반 등록/게스트 일정/공유·실제 마감 알림 회귀 추가; 일반 helper 유지, 빈 계정에서 불필요한 데모 모달 대기 제거. 수정 후 8-24-4 재검증(격리 DB 및 320/430px 브라우저 포함); 운영 적용/실기기 검증은 별도 승인.
- 소스 수정·Claude 재호출·환경 파일/운영 DB 접근·커밋/푸시 없음. 보완 작업 완료 후 Codex 재검증을 거쳐 Claude 세션 클리어. 8-23은 아직 시작하지 않음.

#### 8-24-4 Codex 재검증 (2026-12-10, Claude 모바일 중계)
- **부분 통과 / 완료 보류, 8-23 착수 금지.** 단위 1192/1192 통과(샌드박스 실패 후 승인 재실행), lint 오류 0/경고 16, 기본 Turbopack build 성공(환경 파일 없는 임시 복사본·합성 설정, 72/72페이지; junction 오류 복구). 별도 webpack 시도는 intakeSampleCollect의 node:crypto 오류로 실패했으나 기본 빌드 통과. 삭제 시드/복구 API 빌드 미노출, 기존 001~035 변경 없음.
- 격리 PostgreSQL 15 최소 합성 스키마(네트워크/포트 없음): 036 적용만으로 6행 유지, false 삭제예정 1/편집 보류 1/공유 보류 1/참조 보류 2 및 6행 유지, true 실제 1행 삭제, 정상 유사 ID와 보류 4행 유지, recent 정상 값 보존, 반복 삭제 0, anon/authenticated EXECUTE 불가/service_role 가능. 동시 호출 첫 고객·매물 각 1건 삭제, 두 번째 0건 직렬화 확인. 037 함수 생성·권한 설정 성공(실제 RPC 미실행). 임시 컨테이너 제거.
- **필수 수정 1 (036):** 공유되어 보류된 demo_sch_1이 같은 소유자의 demo_cust_1/demo_prop_1을 참조하는 합성 사례에서 일정만 보류되고 고객·매물은 각 1건 삭제됨(실패 재현). 보류 일정 참조 보호 및 공유 경계를 넘는 실제 참조/삭제·보관 이력/역사적 ID 검토 필요. _demo_rows는 잠금 전 판정이며 DELETE updated_at 비교는 동일 행끼리라 최신 편집·공유·참조를 재판정하지 않음(코드 검토). 정리끼리 직렬화는 통과했으나 일반 쓰기 경쟁은 미해결. 최신 판정·실제 건수 및 보류 샘플 recent 값 정책 확인과 회귀 검증 필요.
- **필수 수정 2 (알림/숨김):** 정확한 ID 및 유사 ID 보존 단위 테스트 통과. userUiPrefs의 applyMergedPrefs에서만 정규화하고 push 판단은 정규화 전 merged와 remote 비교이므로 원격 정리값의 저장이 보장되지 않음. 계정별 버전/지속화, 재주입 방지, inAppAlerts 표시 이력 정리 및 정상 이력·숨김·계정 전환 테스트 보완.
- **필수 수정 3 (E2E):** 신규 empty-account.spec.ts의 3테이블 0건 및 시드 요청 감시 확인. 두 번째 테스트는 main 표시와 특정 예시 문구 부재만 확인하므로 실제 빈 상태/알림 배지 부재의 직접 assert 필요. 320/430px, 홈·일정 등록 및 일반 등록/수정/매칭/공유/실제 알림·계정 전환 회귀 보완. 승인된 격리 Supabase Auth/API 환경 미확인으로 E2E 및 두 cleanup 명령 미실행(운영 대상 금지). 전체 RLS·013/019·공유/채팅 RPC, 일반 쓰기 동시성 및 실기기 미검증.
- 소스 수정/Claude 재호출/환경 파일 열람/운영 DB 접근/커밋·푸시 없음. 필수 수정 후 재검증. 8-23 미착수.



#### 8-24-4 Codex 두 번째 재검증 (2026-12-10, Claude 모바일 중계)
- **부분 통과 / 완료 보류, 8-23 미착수.** Codex 직접 실행: 단위 1193/1193 통과(샌드박스 uv_os_get_passwd ENOMEM 후 정상 권한 재실행), lint 오류 0/경고 16, 기본 Turbopack build 성공(환경 파일 제외 임시 복사본·합성 설정, 72/72 페이지; junction 오류는 의존성 실복사로 해결). 시드/복구 API 삭제 및 실행 코드의 레거시 참조 제한, 001~035 원본 변경 없음 확인.
- 격리 PostgreSQL 15(네트워크/포트 없음, 최소 합성 스키마, 원본 SQL 파일 직접 복사): 036 적용·false 무삭제(고객 7행), false 고객/매물/일정 각 2건 예정, 편집·공유 일정·실제 일정/문의 참조 사용자의 전체 샘플 보류. false 뒤 일반 쓰기 트랜잭션이 고객을 수정한 사례에서 true는 최신 변경을 반영하여 각 1건만 실제 삭제, 나머지 5계정 보류 및 최근 고객·정상 유사 ID·ui_prefs 보존. 반복 true 삭제 0, anon/authenticated 권한 없음/service_role 권한 있음. 037 함수 생성·grant/revoke 성공. 첫 SQL 파이프 인코딩 오류는 파일 복사로 해소. 컨테이너 제거 완료.
- **필수 수정 1 (036):** false의 would_clean_recent_customer_ids는 보류 사용자까지 포함해 6건(실제 삭제 가능 계정은 당시 2건), true는 최신 편집 반영 후 1건만 정리. false 집계도 true의 사용자 단위 보류·삭제 후 잔존 기준과 동일하게 맞추고 회귀 테스트 추가. 보류 건수가 겹치는 사실을 명시. 보류 샘플 존재 시 037 적용/최종 공개 금지 조건 유지.
- **필수 수정 2 (userUiPrefs):** pull 경로 병합 정규화는 반영됐지만 Realtime의 applyRemoteUiPrefs는 merged와 local이 같으면 즉시 반환하여 원격에 샘플 흔적만 다시 들어온 경우 정리값 push를 건너뜀. entityRealtime.ts의 호출부 확인. 로컬 반영 필요 여부와 원격 push 필요 여부를 분리하고 이미 정규화된 로컬 + 오염된 원격의 pull/Realtime, 일반 이력·계정 전환 보존 회귀를 userUiPrefs.test.ts에 추가.
- E2E 소스: empty-account.spec.ts의 세 목록 빈 문구는 실제 화면과 일치, 매칭/사이트내/팀공유 배지 부재 및 320/430px 넘침 검사 추가 확인. 격리 Supabase Auth/API 환경 미확인으로 E2E/cleanup 미실행; 이 자체는 실패 사유 아님. 홈·일정 등록·일반 등록/수정·공유/매칭·실제 알림·계정 전환, 실제 RPC 및 전체 RLS/013/019·실기기 검증은 별도 격리 환경 확인 필요. 최소 스키마 검증을 전체 DB 검증으로 간주하지 않음.
- 소스 수정·Claude 재호출·환경 파일 열람/수정·운영 DB 접근·커밋/푸시 없음. 필수 수정 2건 완료 후 재검증, 현재 세션 클리어 및 8-23 진행 보류.

#### 8-24-4 Codex 세 번째 재검증 (2026-12-10, Claude 모바일 중계)
- **지정된 기능 재검증 통과 / 8-24 코드·검증 단계 완료, 8-23은 사용자 구현 승인 후 진행 가능.** 단위 1193/1193 통과, lint 오류 0/기존 경고 16, 환경 파일 제외 임시 복사본·합성 설정 기본 Turbopack build 성공(72/72 페이지). 시드/복구 API 미노출, 기존 추적 마이그레이션 001~035 변경 없음 확인.
- 036 직접 검증: 네트워크·포트 없는 임시 PostgreSQL 15 최소 합성 스키마에서 7개 프로필(샘플 고객 6, 샘플 없이 최근 기록만 남은 1), 편집·공유 일정·실제 일정/문의 참조 보류를 구성. false 고객/매물/일정 각 2, 최근 고객 정리 예정 3(삭제 가능 2 + 잔존 샘플 없음 1), 실제 데이터 변경 없음. 이후 일반 편집 1건을 반영한 true 각 1건 삭제 및 최근 고객 2건 정리, 5계정 보류 유지, 정상 유사 ID·ui_prefs 보존, 반복 true 0건 통과. 037 함수 생성 및 grant/revoke 문 실행 성공(실제 문의 RPC 미실행). 컨테이너 제거 완료.
- userUiPrefs 직접 모의 클라이언트 검증: 정규화된 로컬과 샘플 흔적이 재주입된 원격의 Realtime 병합에서 로컬 변경 false 반환과 동시에 정리값 push 1회, pull에서도 push 1회, 정상 유사 ID 및 계정 전환 격리 유지 확인. 직전 필수 수정 2건의 기능 검증 통과. 이번 합성 회귀는 Codex 임시 실행으로 검증했으며 userUiPrefs.test.ts에 해당 시나리오가 영구 추가되지는 않았음(후속 회귀 테스트 보강 권장).
- **사용자 확인 필요(별도):** 승인된 격리 Supabase Auth/API 미확인으로 신규 빈 계정 320/430px E2E·cleanup 미실행. 전체 RLS/013/019 및 실제 문의 RPC, 실제 모바일 검증은 미수행. 운영 적용은 별도 승인 및 백업·정리 건수/보류 0 확인 후 순서대로 진행(보류가 있으면 037 적용/최종 공개 금지). 최소 스키마 검증은 전체 DB 검증이 아님.
- 소스 변경·Claude 재호출·환경 파일 접근·운영 DB 접근·커밋/푸시 없음. Claude 세션 클리어 가능. 8-23은 아직 착수하지 않음.

## 8-23 — 알림 제목·건수 문구 개선 및 앱 내부 상대 업체명 (구현·자동 검증 완료 7044535)

### 8-23-0 — 작업 개요·정책
- 8-21-6의 공통 문구를 개선하여 알림 종류를 제목에서, 실제 발생 건수를 본문에서 바로 파악하게 한다. 앱 안 협업매칭·채팅 알림에는 해당 상대 업체명만 추가한다.
- 기존 개별 알림/채팅 방별 증가 사건, 정확한 대상 이동 및 읽음·중복 방지 계약을 유지한다. 새 푸시 발송 기능이나 알림함은 만들지 않는다.
- 현재 확인: `InAppAlert`는 text만 있고 AlertBanner가 직접 표시하며, 외부 매칭 스냅샷과 미읽음 API에는 상호가 없다. 외부 협업/채팅은 현재 앱 내부 알림이고, 기존 OS 발송은 내부 매칭/팀공유 중심이다.
- 안전한 기본값(이번 구현 범위): 상호는 인증된 앱 내부 카드에서만 사용. 브라우저 Notification API도 OS 알림으로 취급하며 서버 푸시·잠금화면·SW payload/태그/URL에 업체명을 넣지 않는다. **사용자 결정 필요:** 향후에도 OS에서 업체명 숨김을 유지할지, 별도 명시적 선택 옵션을 설계할지. 답변 전 숨김 유지, 옵션·신규 발송은 별도 계획 및 승인. 개인 이름·전화·주소·메시지 본문·메모는 계속 금지.

### 8-23-1 — 공통 제목/본문 및 카드 표시 (Claude 구현)
- 수정: `src/lib/alertMessaging.ts`, `src/lib/inAppAlerts.ts`, `src/components/AlertBanner.tsx`, `src/lib/webNotifications.ts`, `src/lib/webPushSend.ts`; 테스트: `src/lib/alertLabels.test.ts`, `src/lib/inAppAlerts.test.ts`. 호출부 검토: `src/components/WebNotificationSync.tsx`, `src/lib/alertCounts.ts`, `src/lib/serverAlertDispatch.ts`, `src/lib/serverAlertScan.ts`, `public/sw.js`. 필요한 범위만 수정.
- 모든 일반 알림 제목에서 '현장동선 · ' 제거. 알림 제목/본문은 아래 공통 formatter로 구성한다. 기존 내부 사이트내(newMatch)와 외부 협업(external)은 혼동하지 않도록 내부 사이트내는 '내매칭 · 사이트내'로 구별한다(기존 매칭 배지 라벨 변경 없음).
  | 종류 | 제목 | 본문 예시 |
  |---|---|---|
  | 팀공유 고객 | 팀공유 고객 | 팀원이 고객 1건을 공유했어요. |
  | 팀공유 매물 | 팀공유 매물 | 팀원이 매물 1건을 공유했어요. |
  | 팀공유 일정 | 팀공유 일정 | 팀원이 일정 1건을 공유했어요. |
  | 내부 매칭 | 내매칭 | 새로운 매칭 1건이 있어요. |
  | 내부 사이트내 | 내매칭 · 사이트내 | 새로운 매칭 1건이 있어요. |
  | 외부 협업 | 협업매칭 · 업체명 | 새로운 매칭 1건이 있어요. |
  | 채팅 | 채팅 · 업체명 | 새 메시지 3건이 도착했어요. |
- 상호 누락/공백/조회 불가 시 제목은 '협업매칭' 또는 '채팅'만 표시(개인명·원본 ID 등으로 대체 금지). 개별 매칭·공유 카드는 1건, 기존 채팅 방별 묶음은 해당 이벤트 added 합계만 표기(전체 미읽음·전체 큐 건수 혼용 금지). 건수 기본값 1, 유효 양의 정수만 사용.
- InAppAlert에 title 추가하고 기존 text를 본문으로 유지, AlertBanner에서 제목/본문을 구분 표시. 큐 동일성 비교에 제목도 반영하되 ID, 순서, 표시 이력, 읽음, href, 5초 종료·스와이프/탭·닫기·계정별 상태는 유지. 긴 상호는 모바일에서 줄바꿈/말줄임 가능한 일반 텍스트(HTML 삽입 금지), 클릭/닫기 영역과 safe-area 유지. 상호 없는 상태로도 표시 가능.

### 8-23-2 — 앱 안 협업매칭 상대 업체명 (Claude 구현)
- 수정: `src/lib/publicNetworkMatch.ts`, `src/app/api/network-match-alerts/route.ts`, `src/lib/networkMatchClient.ts`, `src/lib/externalMatchAlerts.ts`, `src/hooks/useExternalMatchAlerts.ts`, `src/lib/inAppAlerts.ts`, 필요 시 `src/components/AlertBanner.tsx`; 테스트: `src/lib/publicNetworkMatch.test.ts`, `src/lib/networkMatchClient.test.ts`, `src/lib/externalMatchAlerts.test.ts`, `src/lib/inAppAlerts.test.ts`.
- loadNetworkAlertPairs/buildNetworkAlertPairs의 기존 적격 쌍 계산 결과에 한하여 상대 등록 업체의 기존 공개 상호를 서버에서 매칭한다. 기존 공개 업체명 조회 또는 propertyInquiry.ts의 loadShopNames 재사용 시 서버 모듈 의존 순환을 피한다. 중복 업체 일괄 조회, 쌍별 N+1 금지. 원본 상대 ID·전화·개인명·주소·본문/메모·새 권한을 응답에 추가하지 않는다. 응답에는 기존 baseKind/baseId/publicId 및 선택적 counterpartShopName만 허용. no-store/인증/withApiErrorLog, 기존 후보 상한·공유 상태/제외/소유권/매칭 조건 유지. 상호 결측은 일반 제목으로 처리하고 실제 매칭 조회 실패는 빈 성공으로 처리하지 않는다.
- fetchNetworkAlertPairs에서 선택적 상호 검증 후, 현재 계정·현재 성공 스냅샷에 귀속된 표시 전용 메모리 맵(기존 쌍 키 기준)으로 전달. 저장되는 ExternalAlertPrefs/unseen/known/read, localStorage 및 ui_prefs에는 상호 추가 금지. 현재 성공 결과에 없는 상호 제거, 계정 전환/로그아웃·지연 응답에서 상대 정보 재사용 금지. 스냅샷 갱신은 기존 useExternalMatchAlerts → applyExternalSnapshot 경로 사용; 상호 변경만으로 새 알림 생성/표시 이력 초기화 금지. 외부 카드별 정확한 업체명 표시, 이름이 없거나 잘못된 경우 종류만 표시.

### 8-23-3 — 앱 안 채팅 알림 상대 업체명 (Claude 구현)
- 수정: `src/lib/propertyInquiry.ts`, `src/app/api/property-inquiries/unread/route.ts`, `src/lib/inquiryUnread.ts`, `src/lib/inquiryClient.ts`, 필요 시 `src/components/InquiryUnreadSync.tsx`, `src/lib/inAppAlerts.ts`; 테스트: `src/lib/propertyInquiry.test.ts`, `src/lib/inquiryUnread.test.ts`, `src/lib/inquiryClient.test.ts`, `src/lib/inAppAlerts.test.ts`.
- 기존 loadUnreadCounts RPC 집계(total/threads) 유지. unread API에서 현재 인증 계정에 속하는 미읽음 방만 서버에서 재확인하고 counterpartId 및 loadShopNames로 상대 상호를 일괄 보강(조회 제한 준수, 방별 N+1 금지). 기존 loadUnreadCounts의 다른 호출부 계약을 깨지 않도록 API 전용 보강; 응답 방에는 threadId/unreadCount 및 선택적 counterpartShopName만 추가. 상대 계정 ID/전화/본문/주소 불포함. 기존 숨김/만료/접근 제한 유지. 상호 결측/부가 조회 실패 시 일반 제목, 집계 자체 실패 시 기존 실패 응답 유지. 별도 SQL 불필요.
- parseUnreadResponse는 기존 건수/중복/합계 검증을 그대로 유지하고 선택적 상호만 검증하여 계정별 메모리 상태 및 UnreadEvent/ChatEvent에 전달. 첫 성공은 배지만, 열린 방 증가 제외, 감소/동일 건수/상호 변경만으로 이벤트 없음, 여러 방 섞이지 않음, 새 증가 added 합계 보존. setThreadUnread/settleGoneThread/clearUnread/ensureUnreadOwner 및 stale epoch 응답 처리와 함께 메타데이터 제거/갱신 검증. 상호를 채팅 캐시/로컬 이력/푸시 payload로 확산하지 않는다.

### 8-23-4 — Codex 완료 검증 (Claude 구현 대상 아님)
- 8-23-1~3의 실제 Git 변경/직접 호출부를 검수하고 단위 테스트, lint, build 실행: npm run test:unit / npm run lint / npm run build. 위 테스트 파일에 정확한 제목/본문/1·복수 건수/상호 누락/계정 전환/동일 사건 중복 방지/다른 업체·방 구분 등을 추가. 테스트 등록 방식 확인.
- 합성 서버 및 모의 Notification/web-push로 실제 응답·직렬화 payload 검사: 인증·적격 상대에서만 상호, 비참여/비매칭/숨김/만료/타 계정 정보 없음, OS title/body/data/tag/url 전체에 업체명·금지 개인정보 없음, 기존 제목·본문·태그·계정 해시 및 딥링크 계약 유지(문구만 변경). 조회 제한/일괄 조회, 폴링 빈도, 실패 처리 및 기존 배지 회귀 확인.
- 이동 회귀: `src/lib/externalMatchAlerts.test.ts`, `src/lib/notificationNavigation.test.ts`, `src/lib/matchPoolFreshness.test.ts`, `src/lib/inAppAlerts.test.ts` 기존 계약 및 합성 320/430px 브라우저 실제 카드 클릭 검증. 고객/매물 양방향 외부 externalAlertHref의 extAlert=1&extTarget 및 내부 deepLinkForMatchPair의 scrollMatch=1&match가 정확한 해당 카드로 이동/스크롤하고, 기존 대상 소멸 안내와 팀공유 scrollShare 및 채팅 방 링크 유지. 기존 상세 페이지 및 NetworkMatchSection 스크롤 구현은 재구현·수정 금지. 제목/본문 가독성, 긴 상호, 가로 넘침·닫기·스와이프·일회 표시·5초·배지/읽음 불변 확인.
- 공통 금지: .env*·비밀값/운영 DB 접근, 기존 마이그레이션/신규 SQL(이번 불필요), RLS/013/019/withApiErrorLog/applyMatchPoolRedaction 우회, 보안 게이트·권한·발송 조건·보관 정책·푸시 수신/태그·폴링/캐시 정책 변경, 실제 외부 발송/커밋·푸시. 구현 전 Next.js 16 관련 node_modules/next/dist/docs 가이드 확인. 합성 데이터와 환경 파일 제외 격리 빌드 사용, 승인된 E2E 실행 시 두 cleanup 명령 필수. 실제 모바일/잠금화면 수신 및 운영 검증은 별도 승인 및 미검증으로 보고.
- 실행 순서: 8-24 전체 선행 완료 및 검증 → 사용자 승인 → Claude 8-23-1~3 순차 구현·관련 테스트 작성 및 보고 → Codex 8-23-4 전체 검증 → 통과 후 Claude 세션 클리어. 현재 계획만 작성, 코드 변경·테스트 실행 없음. OS 업체명 표시 여부는 기본 숨김으로 진행 가능하며 별도 확정 전 범위 확대 금지.

### 8-23-4 — Codex 검증 결과 (2026-12-10, **불합격 / 필수 보완 후 재검증**)
- Claude 8-23-1~3 구현 및 테스트 등록 확인. Codex 직접: 단위 1,210건 모두 통과(샌드박스의 uv_os_get_passwd ENOMEM은 승인된 재실행으로 해결), lint 오류 0·경고 16, 환경 파일 없는 프로젝트 내부 격리 Turbopack build 성공. 초기 외부 임시 복사본의 경로/링크 제한 및 webpack 대체 빌드의 기존 intakeSampleCollect node:crypto 오류는 최종 기본 빌드 성공으로 구분한다.
- OS 모의 실행: Notification 2건, 실제 발송 함수의 모의 web-push 직렬화 5건 모두 합성 업체명·고객명·주소·전화 표식 없음, 계정 해시·링크·중복 차단 확인. 서버 합성 단위 테스트에서 상대 상호 일괄 조회·비참여 배제·실패 시 이름 생략 통과. 숨김/만료는 기존 034 집계 SQL 조건 유지 확인(실제 DB 실행 아님). 외부 상태에는 식별 필드만 전달되고 ui_prefs/localStorage 저장 경로 및 채팅 집계/표시 이력에 상호 추가 없음(소스 검수 및 기존 단위 테스트).
- 기존 링크(extAlert/extTarget, scrollMatch/match, scrollShare, /chat/id), 배지·읽음·중복 방지 관련 기존 단위 테스트 통과. 격리 Chromium에서 실제 AlertCard 정적 렌더와 빌드 CSS로 320/430px 카드 폭 288/398px, 문서 가로 넘침 없음, 긴 제목 말줄임 및 닫기 44px, 합성 외부 링크 속성 확인. 실제 React 클릭/스크롤·스와이프·5초·화면 상태 연동은 미검증.
- **필수 수정 1 (확정 재현):** src/hooks/useExternalMatchAlerts.ts가 업체명 맵에 networkPairKey(제외용 고객::매물)를 쓰지만 src/lib/inAppAlerts.ts는 external unseen의 externalPairKey(기준종류:기준ID:공개ID)로 찾는다. 합성 양방향 실행 모두 이름 표시 실패. 표시용 이름 키만 기존 externalPairKey와 통일하고 제외 키는 그대로 유지한다. src/lib/inAppAlerts.test.ts의 임의 k1 대신 실제 양방향 키/스냅샷으로 이름 표시·누락·변경 시 중복 없음 및 저장값에 상호 없음 검증 추가.
- **필수 수정 2 (소스 계약 미충족):** src/lib/counterpartNames.ts, src/components/InquiryUnreadSync.tsx, src/lib/inquiryUnread.ts의 이름 수명주기를 연결한다. 현재 setThreadUnread(0)·settleGoneThread 시 이름은 다음 성공 폴링까지 메모리에 남고 clearUnread/ensureUnreadOwner와 이름 제거가 단일 경로가 아니다. 채팅 방 제거/인증·계정 변경 시 즉시 해당 메타데이터를 제거하고 stale 응답 재삽입을 차단한다. 같은 계정의 채팅 401에서 외부 이름까지 전체 clear하는 동작도 종류별 초기화로 분리한다. 기존 사건·배지·읽음 계약은 변경 금지. 실제 호출 경로의 방 제거·계정 전환·동일 사건·지연 응답 회귀 테스트 추가.
- **검증 보강 필수:** 기존 alertLabels.test.ts의 Notification 검증은 생성 0건이어도 통과하므로 실제 생성/반환값을 필수 assert하고, 모의 web-push 실제 직렬화 검증을 영구 테스트로 추가한다. 실제 카드 클릭·스크롤/스와이프/5초는 보완 후 가능하면 격리 검증한다.
- 격리 Supabase Auth/API E2E 및 실기기/잠금화면 수신은 별도 미검증(불합격 이유 아님). 운영 DB, 환경 파일, 소스 변경, 실제 발송, Claude 재호출, 커밋·푸시 없음.
- 다음 실행: Claude는 위 8-23-4 필수 수정 1~2 및 검증 보강만 구현·테스트 작성 → Codex 8-23-4 재검증. 현재 단계 완료 처리 및 클리어는 보류.
### 8-23-4 — Codex 재검증 (2026-12-10, **불합격 / 필수 보완 1건**)
- 직전 필수 수정의 협업 키 통일(양방향 실제 externalPairKey, 제외용 networkPairKey 유지), 상호 변경 시 동일 ID, 식별 필드만 저장, 채팅 방 삭제/0건/종류별 초기화는 통과. Notification 생성 1건 필수 assert 및 mock web-push 실제 직렬화 3건 영구 테스트 등록·통과.
- Codex 직접: 단위 1,218건 전부 통과(샌드박스 uv_os_get_passwd ENOMEM은 승인된 재실행으로 해결), lint 오류 0·기존 경고 16, 환경 파일 없는 합성 설정 격리 Turbopack build 성공. 서버 상호 조회/실패 처리, OS PII/태그·계정 키·링크, 로컬 저장 미포함, 배지·읽음·중복 및 이동 계약 단위 테스트 통과. 실제 DB 조건 실행은 미검증.
- 격리 Chromium에서 실제 AlertCard 함수와 빌드 CSS를 사용(Next router/Link만 모의): 320/430px 폭 288/398px, 가로 넘침 없음, 긴 제목 말줄임, 닫기 44px, 탭 링크 전달·위로 스와이프 종료·5초 자동 종료 모두 통과. 실제 상세 화면 스크롤/전체 앱 상태 연동은 미검증.
- **필수 수정:** `src/lib/inquiryUnread.ts`의 clearUnread(uid)는 세대를 올리지 않는다. `src/app/chat/[threadId]/page.tsx` 읽음 큐 401 → clearUnread 호출 후, 이전에 시작한 `src/components/InquiryUnreadSync.tsx` 성공 응답이 동일 uid/epoch로 도착하면 집계와 채팅 이름이 재삽입된다. 합성 호출 경로 재현 결과 epoch 0→0, 정리 후 total=1·이름 1개 복원. 현재 계정 인증 정리 시 진행 중인 unread 응답도 무효화하고 다른 계정 정리 호출은 영향 없도록 한다. 기존 채팅/협업 분리 및 읽음·배지 계약 유지. `src/lib/inquiryUnread.test.ts`에서 실제 epoch/apply 가드로 401 이전 응답 차단을 검증하고, 기존 계정 전환 테스트는 직접 setCounterpartNames로 이전 계정 이름을 다시 넣은 뒤 새 계정에서 안 보이는 것만 검사하므로 실제 적용 거부와 이전 이름 미재삽입을 확인하도록 보강한다. 관련 호출부의 401/404 정리와 지연 응답도 확인한다.
- 다음: Claude는 위 필수 보완만 구현·테스트 작성 → Codex 재검증. 8-23 완료/세션 클리어 보류. 격리 Supabase E2E·실기기/잠금화면 수신 및 실제 상세 스크롤은 별도 사용자 확인 필요. 소스 수정·환경 파일 열람·운영 DB 접근·실제 발송·Claude 재호출·커밋/푸시 없음.

### 8-23-4 — Codex 두 번째 재검증 (2026-12-10, Claude 모바일 중계)
- **기능 수정 및 단위/lint/build 통과, 완료 보류(필수 회귀 테스트 보강 미완료).** clearUnread는 현재 owner일 때만 unreadEpoch를 올리고, 빈 상태에서도 진행 중 응답을 무효화한다. InquiryUnreadSync는 응답 이후 epoch 비교에서 반환하여 집계 적용 및 업체명 교체 모두 막는 구조임을 직접 확인. 읽음 큐 401 호출부 및 기존 404 정리 경로 유지.
- Codex 직접: 전체 단위 1,219/1,219 통과(샌드박스 uv_os_get_passwd ENOMEM 후 승인 재실행), lint 오류 0·기존 경고 16, 환경 파일 제외 프로젝트 내부 격리 합성 설정 Turbopack build 성공(72/72 페이지). 이전 통과 항목의 단위 회귀 통과. 운영 DB·외부 발송·실제 E2E/실기기는 재실행하지 않음.
- **남은 필수 보완(테스트만):** src/lib/inquiryUnread.test.ts의 신규 테스트는 epoch 불일치 및 clear 직후 빈 상태만 검사하며 실제 지연 응답의 epoch/apply 가드를 실행하지 않는다. 직전 요구한 계정 전환 테스트도 직접 setCounterpartNames로 이전 이름을 재삽입하고 새 계정에서만 안 보이는지 검사하는 상태로 남아 있다. 401 이전 시작 응답이 집계/이벤트/업체명을 다시 넣지 못하는 조건과 계정 전환 시 적용 거부·이전 이름 미재삽입을 실제 응답 적용 경로 또는 동등한 모의 가드로 회귀 검증하고, 중복 getUnreadEvents import(19~20행)를 제거한다. 제품 로직 추가 변경은 현재 필요성이 확인되지 않음.
- 다음: 위 테스트 보완 후 Codex 재검증. 8-24 코드·검증 단계는 기존 완료 유지, 8-23 및 전체 코드 작업 완료/세션 클리어는 보류. 별도 사용자 확인: 운영 적용 승인 및 백업 → 구 버전 시드 생성 차단 → 036 적용·false 점검 → 승인된 true 정리 및 실제 건수/보류 0 확인 → 037 적용·최종 앱 공개(보류가 있으면 중단). 승인된 격리 Supabase Auth/API E2E(320/430px, 실제 상세 스크롤·전체 상태 연동) 및 안전한 cleanup, 전체 RLS/RPC와 실기기/잠금화면 수신 검증은 미수행. 소스 수정·Claude 재호출·환경 파일 열람·운영 DB 접근·커밋/푸시 없음.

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

### 8-23-4 — Codex 최종 재검증 (2026-12-10, Claude 모바일 중계)
- **통과 / 8-23 및 8-24 코드 구현·검증 단계 전체 완료. Claude 세션 클리어 가능.** `applyUnreadSnapshotAtEpoch`의 stale/ignored/applied 분기 및 `InquiryUnreadSync`의 조회 세대·계정 가드와 적용 성공 시에만 업체명 교체하는 호출부 확인. 인증 만료·방 정리·계정 전환 후 지연 집계 적용 거부 회귀 추가 및 중복 import 제거 확인. 필수 추가 수정 없음.
- Codex 직접 실행: 단위 1,220/1,220 통과(초기 PowerShell npm.ps1 제한은 npm.cmd 사용, 샌드박스 uv_os_get_passwd ENOMEM은 승인 재실행으로 해결), lint 오류 0·기존 경고 16, 환경 파일 제외 합성 설정 격리 기본 Turbopack build 성공(72/72 페이지). 이전 통과 항목의 단위 회귀(외부 양방향 키·상호 표시, 모의 Notification/web-push, 저장·배지·읽음·중복·링크 계약) 통과. 시드/복구 API 빌드 미노출, 기존 추적 SQL 001~035 변경 없음. 이전 320/430px 격리 카드 검증 결과 유지(이번 브라우저 재실행 안 함).
- 사용자 확인 필요(운영/통합 검증 미완료): 운영 적용 승인·백업 → 구버전 시드 생성 차단 → 036 적용·false 점검 → 승인된 true 정리·실제 건수 및 보류 0 확인(보류 있으면 중단) → 037 적용 → 최종 앱 공개. 승인된 격리 Supabase Auth/API E2E 및 두 cleanup, 전체 RLS/RPC, 320/430px 실제 상세 스크롤·앱 상태 연동, 실기기/잠금화면 수신은 별도 검증 필요.
- 소스 수정·환경 파일 열람·운영 DB 접근·실제 발송·Claude 재호출·커밋/푸시 없음. 격리 빌드 임시 복사본 제거 완료. 다음 Claude 구현 지시 없음.

- 2026-12-10 후속 인수 확인: 8-23/8-24 최종 Codex 검증 기록(1220건, lint 오류 0/기존 경고 16, 격리 72/72 build) 및 현재 미커밋 변경 확인. 사용자가 이전에 제출한 SQL Editor 결과 028~035 대표 구조 모두 true이므로 035를 미적용이라고 반복 안내하지 않음. 운영 036/037은 아직 미확인·미적용 상태로 취급, 백업 및 구버전 시드 생성 차단/공개 중단 → 036 적용 → false 결과 검토 → 실제 삭제 별도 승인 및 보류 0 확인 → 037 → 새 앱 공개 순서. main 푸시로 자동 배포되는 경우 위 운영 전환 준비 전 푸시 보류. 최종 보고서 docs/WORK_REPORTS/2026-12-10-8-23-8-24.md. 검증 재실행·소스 수정·운영 DB 접근 없음.

- 2026-12-10 운영 적용 사용자 보고: 테스트 계정만 존재하여 백업 생략 결정. 036 적용 성공, 수정된 체험 데이터 포함 미리보기 고객/매물/일정 각 7건 및 최근 고객 참조 7건, 공유/참조 보류 0건. 삭제 후 재조회 전 항목 0건, 037 적용 성공. 운영 배포 및 배포 후 재생성 여부 확인은 남음. Codex가 운영 DB에 직접 접속한 것은 아님.

### 8-25 — 회원가입 입력 초안 저장·복원 제거 (구현·자동 검증 완료 774903f)

**작업 개요:** 회원가입 화면을 벗어나거나 새로고침한 뒤 재진입하면 입력값과 동의·중복확인 상태를 초기화한다.
현재 탭의 가입 초안 저장을 전면 제거하고, 기존 버전이 남긴 초안도 안전하게 삭제한다. 같은 화면에서 입력 및 가입 실패 후 재시도는 유지한다.

**원인 및 정책 판단**
- `src/lib/signupDraft.ts`의 `writeSignupDraft`가 `sessionStorage`의 `direction.signupDraft` 키에 전체 초안을 JSON으로 저장한다. `src/app/signup/page.tsx`는 마운트 시 `readSignupDraft`로 복원하고 입력 변경 시 effect로 다시 저장한다. 현재 명시적 삭제는 가입 성공 시에만 수행된다.
- 저장 필드: 업장명(shopName), 이름(name), 아이디(username), **비밀번호(password), 비밀번호 확인(passwordConfirm), 비밀번호 힌트(passwordHint)**, 전화번호(phone), 이벤트 코드(eventCode), 이용약관/개인정보 동의(termsAgreed/privacyAgreed), 아이디 중복확인 결과(usernameCheck: 상태·아이디·메시지). 이벤트는 잠겨 있고 선택적 전화번호 공개 동의(publicContactConsent)는 저장되지 않는다.
- 가입 화면의 약관·광고·면책·개인정보 안내 링크는 `/terms?from=signup&tab=...`로 이동한다. 복원은 편의 기능일 뿐 가입 검증이나 약관 열람에 필수적이지 않으므로 사용자 요구대로 모든 초안 복원을 없앤다. 약관 페이지 이동 후 재입력·재동의가 필요하며, 같은 화면의 안내 펼침/접기는 초기화하지 않는다.

**수정/생성 파일 및 구현 범위**
1. `src/lib/signupDraft.ts`: 읽기·쓰기·파싱·초안 전용 타입/중복확인 변환을 제거한다. 기존 키만 삭제하는 `clearSignupDraft`를 유지하고 저장소 접근 불가 시 예외를 무시한다. 다른 키는 삭제하지 않는다.
2. `src/app/signup/page.tsx`: 초안 import를 삭제 함수만 남기고, draftHydrated ref와 저장·복원 effect를 제거한다. 진입 시 기존 키를 삭제하는 effect를 두고 초기 state(입력 공백, 동의 false, 중복확인 idle)를 유지한다. 기존 성공 시 삭제는 유지 가능하다. 브라우저 back/forward 및 BFCache 복귀에서도 입력이 남지 않는지 확인하고, 필요 시 복귀 이벤트에서 해당 화면 상태를 초기화하되 동일 화면 내 입력/검증/재시도는 유지한다. 선택 동의 주석을 새 정책과 일치시킨다.
3. 신규 `src/lib/signupDraft.test.ts`: 가짜 sessionStorage로 기존 키 삭제, 다른 키 보존, 저장소 접근 실패 시 예외 없음, 반복 삭제 안전성 테스트 작성.
4. 신규 `e2e/signup-no-draft.spec.ts`: 합성 입력만 사용하고 중복확인/가입 API는 필요 시 모킹한다. 입력 중 앱의 sessionStorage/localStorage에 초안 키가 생성되지 않음, 기존 키 주입 후 가입 진입 시 삭제 및 미복원, 약관 각 탭 이동 후 가입 반환(링크/뒤로가기), 앞으로가기·뒤로가기와 새로고침·다른 페이지 재진입 시 모든 입력 공백 및 동의 해제·중복확인 초기화 검증. 같은 화면 안내 펼침/접기 및 가입 실패 후 입력 유지, 중복확인·필수 검증·가입 성공 흐름 회귀 테스트 작성. 기존 `e2e/auth-signup-login.spec.ts`는 구현 단계에서 관련 기대값이 초안 복원에 의존하는 경우에만 수정한다.

**주의사항:** 앱 자체 초안 저장을 없애는 범위이며 브라우저/비밀번호 관리자의 독립적 자동완성까지 차단한다고 보장하지 않는다. 테스트는 자동완성 없는 격리 컨텍스트 사용. 다른 저장소 키, 약관 원문/동의 정책, 회원가입 API, 로그인, 이벤트 잠금, 환경 파일, DB/마이그레이션은 변경하지 않는다. Next.js 구현 전 관련 로컬 가이드 확인.

**완료 기준 및 검증:** 기존 초안이 재진입 시 삭제되고 새 초안 저장·복원 경로가 없어야 한다. 위 단위/E2E 테스트를 Claude가 작성하고 이번 구현 단계에서는 실행하지 않는다. Codex가 별도 완료 검증에서 `npm run test:unit`, `npm run lint`, `npm run build`, 대상 Playwright E2E를 실행한다. E2E 실행 시 프로젝트 지침의 테스트 데이터 정리 절차를 준수한다. 운영 DB 및 실기기 동작은 별도 승인/검증 전 완료로 표시하지 않는다.

**Claude 구현 명령(사용자 승인 후):** PLAN.md의 8-25번만 진행해 주세요. 구현 및 필요한 테스트 코드 작성만 승인하며 테스트·lint·build는 실행하지 마세요. 완료 검증은 Codex가 맡습니다.
**사용자 승인 질문:** 회원가입 초안 저장을 전면 제거하고 약관 등 다른 페이지에서 돌아오면 모든 입력·동의 상태를 초기화하는 8-25 계획을 진행할까요?

**Codex 완료 검증 (2026-12-10, 모바일 중계)**
- 실제 코드/호출부 검토: 저장·복원과 관련 타입 제거, 마운트 및 성공 시 기존 sessionStorage 키만 삭제, 초기 state와 가입 API/이벤트 잠금 유지. 신규 단위 테스트 등록 및 기존 publicContact 단언 확인. 선택 동의 주석은 여전히 초안 복원 문구로 남아 있다.
- `npm run test:unit` 1,223/1,223 통과(샌드박스 uv_os_get_passwd ENOMEM 후 승인 재실행), `npm run lint` 오류 0/기존 경고 16, 환경 파일 제외·루프백 합성 설정·의존성 실복사한 격리 기본 Turbopack `npm run build` 72/72 통과. 초기 외부 junction 빌드 권한 오류 및 webpack 대체 시 기존 intakeSampleCollect node:crypto 오류는 최종 기본 빌드 통과와 구분한다. 관련 소스 diff --check 통과.
- 격리 Chromium 대상 E2E: 개발 서버 및 최종 production build 서버 각각 1통과/1실패. `signup-no-draft.spec.ts:37`에서 `/signup` 입력 및 필수 이용약관 체크 → `/terms?from=signup&tab=privacy` 직접 이동 → goBack 후 여섯 텍스트 입력은 공백이나 이용약관 체크가 남음(20초 후에도 checked, :23). 기존 초안 키 삭제/미복원 및 신규 키 미생성 확인. 뒤 단계인 reload 및 login 재진입은 실패 때문에 미실행. Playwright 기본 Chromium에 `--disable-back-forward-cache`가 있으므로 이 실패를 BFCache 원인으로 단정할 수 없다.
- 격리 서버는 루프백 더미 Supabase 설정만 사용, 가입 API 호출/DB 데이터 생성 없음. 운영 DB 대상 cleanup:e2e-users/cleanup:test-data는 실행하지 않음(정리 대상 없음). 실제 운영·실기기 미검증. main HEAD 0694c6c, Codex는 환경 파일 열람, 소스 수정, Claude 재호출, 커밋/푸시 없음.

**8-25-1 — 필수 선행 수정 (8-25 승인 범위 내)**
- `src/app/signup/page.tsx`: 브라우저 history 폼 복원과 React state/DOM 불일치를 확인하고, 가입 재진입·새로고침·history 복귀(실제 BFCache 포함)에서 모든 입력과 세 동의/전체 동의, 중복확인·검증 상태가 초기화되도록 수정. 복귀 이벤트·폼 초기화 시점 및 진행 중 비동기 응답 영향을 검토하고 동일 화면 입력·안내 토글·실패 재시도는 유지. 선택 동의 주석 수정. 저장·복원 재도입 금지.
- `e2e/signup-no-draft.spec.ts`: 기존 실패를 유지하며 누락된 전화번호, 모든 동의, 중복확인 상태, 약관 4탭 실제 링크/반환 및 back/forward, 마운트/재로드/재진입, 동일 화면 안내 토글, 모킹 가입 실패·필수 검증·중복확인·성공 흐름을 독립 검증한다. BFCache 활성 Chromium 별도 케이스에서 실제 persisted 복귀 여부 확인(불가능하면 미검증 명시). 브라우저 자동완성 일반 차단은 범위 밖. `src/lib/signupDraft.test.ts` 필요한 경우만 보완.
- 완료 기준: 재현 실패 해결 및 전체 단위/lint/격리 기본 build/보강 E2E 통과. 구현 보고 후 Codex 재검증; 다른 단계 착수 금지.

**8-25-1 Codex 재검증 (2026-12-10, 모바일 중계): 기존 재현 해결 / 전체 완료 보류**
- 단위 1,223/1,223 통과(샌드박스 실패 후 승인 재실행), lint 오류 0/기존 경고 16, 환경 파일 제외 실복사·루프백 합성 설정 격리 기본 Turbopack build 72/72 통과(초기 상위 경로 권한 오류 후 재실행), production Chromium `signup-no-draft.spec.ts` 2/2 통과. diff --check 통과.
- 기존 필수 동의 잔존 재현은 해결됨. 단, E2E는 약관 URL 직접 이동만 수행하고 선택 공개 동의를 실제 체크하지 않은 채 false만 검증한다. 전화번호·전체 동의·중복확인·실제 링크/반환·동일 화면 토글·필수 검증·모킹 가입 실패/성공·실제 BFCache 복귀는 미검증.
- 코드 검토: persisted 초기화에서 loading, warnMessage 및 예약 warnTimer가 남고 이전 비동기 중복확인/가입 응답이 복귀 후 초기화 상태를 다시 변경할 수 있다. 8-25-1 범위 내에서 초기화 누락을 보완하고 이전 요청 결과를 세대 식별 등으로 무효화하되 동일 화면 정상 실패 재시도는 유지한다. 위 누락 E2E를 실제 입력/클릭/모킹으로 보강하고 BFCache 활성 Chromium 실제 persisted 여부를 기록한다(활성 불가능 시 명시). 기존 두 테스트 유지.
- 다음 Claude 지시: PLAN.md의 8-25-1 재검증 후속 보완만 진행. 완료 검증은 Codex가 맡음. 전체 완료·커밋 가능 판정 보류. 운영 DB 연결/가입 API 호출 없음, 정리 대상 없음; 실기기/운영 미검증. main 0694c6c, Codex 커밋/푸시·환경 파일 열람·Claude 재호출 없음.

**8-25-1 후속 보완 Codex 재검증 (2026-12-10, 모바일 중계): 원본 E2E 실행 오류로 완료 보류**
- 소스 검토: formGen 세대 증가 및 중복확인/가입 실패·예외 응답 무효화, loading/warnMessage/warnTimer 초기화, 선택 동의 주석 보완 확인. 가입 성공 이동 및 기존 게이트 유지.
- 직접 검증: 단위 1,223/1,223 통과(샌드박스 실패 후 승인 재실행), lint 오류 0/기존 경고 16, 환경 파일 제외 실복사·루프백 합성 설정 기본 Turbopack build 72/72 통과, diff --check 통과.
- 원본 격리 production E2E는 signup-no-draft.spec.ts:150의 describe 내부 test.use({ launchOptions })가 worker 재생성을 요구하여 Playwright 1.62.1 수집 단계에서 실패(0건 실행). 격리 사본에서만 해당 test.use를 파일 최상위로 이동한 진단 재실행은 6/6 통과(15.2초), 필수 확인 버튼 셀렉터 오류 없음. BFCache annotation은 persisted=false로 실제 BFCache 복귀 미검증. 개인정보 실제 링크 클릭은 통과했으나 나머지 약관 3탭은 URL 직접 이동만 검증됨.
- 다음 필수 수정: e2e/signup-no-draft.spec.ts의 worker 범위 launchOptions를 파일 최상위로 옮기거나 별도 BFCache spec으로 분리하고, 이용약관/광고/면책 실제 링크 및 약관 화면 반환 클릭 검증을 보완한다. 실제 persisted 미발생은 명시하고 원본 격리 E2E를 재실행한다. 소스 정책 변경 금지. Codex가 완료 검증 담당.
- 루프백 합성 설정 및 가입 API 모킹으로 DB 생성/정리 대상 없음. 운영/실기기 미검증. main 0694c6c, Codex 환경 파일 열람·커밋/푸시·Claude 재호출 없음.
**8-25-1 최종 Codex 재검증 (2026-12-10, 모바일 중계): 8-25 완료·커밋 가능(BFCache 미검증 명시)**
- 신규 signup-bfcache.spec.ts 파일 최상위 worker 옵션 분리 확인. 기존 격리 production build와 현재 src/public 전체 파일 해시 일치, 환경 파일 없는 격리 폴더에 두 원본 spec을 복사하고 해시 일치 확인 후 실행.
- 직접 검증: Playwright 1.62.1 Chromium signup-no-draft 5/5, signup-bfcache 1/1, 총 6/6(16.2초), 실패/스킵/플레이키 0. 수집 오류 해결, 변경 E2E 파일 lint 오류/경고 0, diff --check 통과. 소스 불변으로 이전 단위 1,223/1,223, 전체 lint 오류 0/기존 경고 16, 기본 Turbopack build 72/72 결과 재사용.
- BFCache annotation persisted=false: 실제 BFCache 복귀 미검증(일반 뒤로가기 초기화 통과). 이용약관/광고/면책 실제 링크 및 약관 화면 반환 버튼 클릭은 미검증(직접 URL 이동·back/forward 및 개인정보 실제 링크 검증 통과). 사용자 최종 판정 기준에 따라 완료 차단하지 않고 잔여 검증으로 기록.
- 루프백 합성 설정/가입 모킹으로 DB 생성·정리 대상 없음. 운영·실기기 미검증. HEAD 0694c6c, 커밋/푸시·배포·환경 파일 열람·Claude 재호출 없음. 이번 요청 범위 종료.

### 8-26 — 회원가입 동의 전용 페이지 분리 (구현·자동 검증 완료 b5a473e)

**① 작업 개요:** 기존 회원가입 진입 URL `/signup`을 동의 전용 화면으로 바꾸고, 필수 동의 후에만 별도 `/signup/input` 입력 화면으로 이동한다.
8-25의 가입 입력 초안 미저장·미복원 정책과 기존 법적 동의/전화번호 공개/API 계약을 유지하면서 약관 확인을 입력 전에 끝내도록 한다.

**② 대상 파일 (정확한 경로)**
- 수정: `src/app/signup/page.tsx`, `src/app/terms/page.tsx`(from=signup 복귀 동선만 필요한 경우), `src/components/AuthGate.tsx`, `src/lib/stickySavePath.ts`, `src/lib/stickySavePath.test.ts`, `src/lib/publicContact.test.ts`, `src/lib/signupDraft.test.ts`.
- 신규: `src/app/signup/input/page.tsx`, `src/lib/signupConsentFlow.ts`, `src/lib/signupConsentFlow.test.ts`, `e2e/signup-consent.spec.ts`.
- 수정 E2E: `e2e/helpers.ts`, `e2e/auth-signup-login.spec.ts`, `e2e/account-delete.spec.ts`, `e2e/signup-no-draft.spec.ts`, `e2e/signup-bfcache.spec.ts`.
- 확인만(기존 /signup 링크 유지): `src/app/page.tsx`, `src/app/login/page.tsx`, `src/app/about/page.tsx`, `src/components/RequireAuthModal.tsx`, `src/components/AccountSuspendedGate.tsx`, `src/lib/auth.ts`, `src/lib/inAppAlerts.ts`. 마지막 세 파일의 /signup 하위 경로 분기는 유지한다. `src/lib/signupValidation.ts`의 agreed 검증 계약 유지.

**③ 파일별 구현**
- `/signup`: 현재 서비스 이용 동의 Card를 분리한다. 전체 동의, 필수 이용약관·광고·면책 안내 동의, 필수 개인정보 수집 및 이용 동의, 선택 협업 상대에게 전화번호 공개(사전 선택), 각 보기/제3자 제공 안내 및 기존 설명 문구를 유지한다. 초기 모두 OFF. 전체 동의는 세 항목을 명시적으로 선택/해제하고 개별 해제 시 전체 체크도 해제한다. 필수 두 항목만 충족하면 다음 가능; 누락 시 기존 필수 동의 안내를 이 화면에서 제공한다. 선택 거부로 진행 제한 금지. 전화번호 자체는 여기서 입력하지 않는다. 다음 버튼은 중복 전환 방지, 필수 동의 재확인 후 클라이언트 router.push('/signup/input'). 기존 Card/Button/StickyActionBar 및 모바일 레이아웃 유지.
- `signupConsentFlow.ts`: 브라우저 현재 문서에서만 유효한 메모리 모듈 상태 머신을 택한다. 동의 세 boolean과 흐름 단계(약관 열람 왕복/입력 인계)만 저장, 입력 문자열·번호·비밀번호·중복확인·세션 식별자 금지. URL, history.state, session/localStorage, 쿠키, IndexedDB, 서버/DB 저장 없이 새로고침·새 탭에서 자연 소멸하는 최소 UI 전달 방식이다(서버 인증/법적 서명 증빙 기능이 아님). 다음 클릭 시 필수 동의가 확인된 1회 인계만 발급하고 입력 진입에서 소비; 입력을 떠나면 무효화한다. 검증·소비/폐기·약관 복귀 스냅샷을 명확히 분리하며 SSR에서는 빈 상태, 렌더 중 메모리 변경 금지, Strict Mode effect 재실행으로 유효 인계를 잃거나 재발급하지 않도록 동일 마운트에서만 멱등 처리한다.
- 약관: 현행 `/terms?from=signup&tab=service|ads|disclaimer|privacy` 링크 및 `termsBackHref("signup") === "/signup"` 유지. 보기 실제 클릭에서만 동의 boolean을 일시 보관하고 동일 문서의 해당 약관 방문 후 헤더 복귀/브라우저 back으로 돌아오면 복원하고 소비한다. 약관 탭 전환은 유지; 직접 약관 URL, 로그인/홈 등 다른 경로 이탈, 새로고침/새 탭, 외부 문서 또는 BFCache 복귀는 신규 동의 OFF. 일반 회원가입 링크로 시작하는 경우도 새 흐름(약관 하단 회원가입은 새 시작으로 명시, 헤더 복귀와 구분). URL에는 기존 from/tab만 허용하고 동의 값은 싣지 않는다.
- `AuthGate.tsx`: 실제 pathname 변경을 관찰해 위 상태 머신이 허용하는 /signup→/terms→/signup 또는 /signup→/signup/input 인계 이외에는 상태를 폐기한다; 약관 직접 진입 및 다른 화면을 경유한 재진입에서 이전 동의가 부활하지 않도록 한다. 입력 route 이탈 시 인계/활성 상태 폐기(뒤로/앞으로 포함); 동일 경로 effect 재실행은 전환으로 취급하지 않는다. pagehide/pageshow persisted에서 초기화 및 입력 가드 재검사, 캐시된 폼/동의 부활 금지. 기존 isAuthPath 및 로그인 사용자 리다이렉트 두 곳의 정확한 /signup 비교에 /signup/input 추가, 해당 경로의 비로그인 공개 경로 인정 및 기존 가입/로그인 UI 숨김 동작을 확인한다. 기존 인증 자체는 변경하지 않는다.
- `/signup/input`: 현재 SignupPage의 입력·중복확인·필수값·가입 요청을 옮긴다. 인계 확인 전에는 폼 미마운트, 유효하지 않으면 router.replace('/signup'); 직접 URL/새로고침/새 탭/뒤로·앞으로 재진입 및 BFCache 복귀 모두 다시 동의하도록 한다. 입력 단계에서 뒤로 가면 /signup 모두 OFF 및 입력 폐기(뒤로 온 동의 페이지는 약관 복귀 예외가 아니다). agreed는 유효 인계로만 산출하고 submit에서도 검증한다. 이전 동의 Card는 제거하고 필요 시 '동의 단계로 돌아가기' 제공(초안 폐기 안내). 8-25의 clearSignupDraft 잔존 키 삭제, formKey 재마운트, formGen 비동기 세대 무효화, 타이머/로딩 초기화, 동일 화면 가입 실패 재시도 유지. 성공 응답의 login 이동도 떠난 흐름이 아닌 현재 세대인지 확인한다.
- 선택 공개 순서: 1단계 선택은 공개 의향으로만 인계한다. 실제 번호는 2단계 기존 PhoneInput 하나만 사용하고 바로 아래에 기존 선택 공개 체크 및 핵심 안내를 둔다. 최초 실제 동의는 OFF, 번호가 기존 canSharePhone 기준을 충족하면 1단계 선택 여부를 안내하고 사용자가 해당 번호에 명시적으로 체크하도록 한다(1단계 선택 여부와 무관하게 변경 가능). 미선택/번호 공란이어도 가입 가능; 공개를 원하면 번호 입력 및 체크 필요. 체크한 번호의 숫자값 변경/삭제 시 해제, 동일 숫자 포맷 변경은 유지. 실제 체크 없이 절대 true 전송하지 않는다. 기존 공개 조건/채팅 사용 가능/중단·재개/번호 변경 시 재선택 안내와 저장 실패 contact=off 표시 유지. 2단계에서 외부 약관을 다시 확인하려면 동의 단계로 돌아가므로 입력 초안은 보존하지 않는다.
- `stickySavePath.ts` 및 테스트: /signup, /signup/input 모두 고정 CTA 여백 적용, 기타 경로 불변. `publicContact.test.ts`의 가입 파일 경로/동의 Card 위치 정규식 등 분리된 화면 구조에 맞게 이동하되 기본 OFF, 명시 동의, 번호 변경 해제, 실패 안내, 서버 계약/SQL/약관 검증은 유지. `signupDraft.test.ts`는 두 화면 및 신규 메모리 모듈까지 미저장·미복원 및 기존 키 삭제만 하는지 검증.
- `e2e/helpers.ts`: 신규 공통 helper(예: proceedSignupConsent)를 만들어 /signup에서 실제 필수 두 체크→다음→/signup/input 폼 확인. signupViaUi는 이를 호출한 뒤 fillSignupForm(동의 체크 제거)과 기존 가입/성공 검증을 수행한다. 실제 UI를 건너뛰는 우회 helper 금지. 직접 진입하는 auth-signup-login/account-delete는 목적에 맞게 helper 호출, 미동의 테스트는 1단계 차단·필수칸 테스트는 2단계로 분리; 전체/개별/전화 공개 테스트는 양 단계와 번호 변경을 검증한다. 두 기존 8-25 spec은 새 진입 절차로 수정하며 기존 검증 의미 유지.
- 간접 호출 영향(공통 helper 수정으로 처리, 각 spec 별도 변경 불필요): `e2e/alert-match-dismiss.spec.ts`, `e2e/alert-own-match-side.spec.ts`, `e2e/auth-login-fail.spec.ts`, `e2e/auth-logout-cache.spec.ts`, `e2e/customer-preferred-location.spec.ts`, `e2e/empty-account.spec.ts`, `e2e/intake-message-parser.spec.ts`, `e2e/intake-talk-wizard.spec.ts`, `e2e/property-save.spec.ts`, `e2e/register-choice-ui.spec.ts`, `e2e/schedule-create.spec.ts`, `e2e/schedule-navi.spec.ts`, `e2e/suspend-api.spec.ts`, `e2e/team-join-reject.spec.ts`, `e2e/teamHelpers.ts`(팀원 생성 호출부). fillSignupForm 직접 호출부도 구현 전 확인 후 필요한 경우에만 수정.

**④ 변경 금지**
- 8-25 전체 입력 초안 저장/복원 금지 및 이전 완료 기록 유지. 동의 메모리는 의도된 이동 및 약관 왕복에만 한정한다. 법적 약관 본문·필수/선택 분류·전화 공개 범위/기본 비공개 정책, registerUser 요청/응답 및 /api/auth/register, check-username, DB/마이그레이션, SITE, 이벤트 잠금 변경 금지. .env* 접근 금지. 별도 운영 DB·배포·커밋/푸시 승인 없음.
- Claude는 코드 작성 전 해당 설치 버전 Next.js 로컬 문서(Link/router, App Router client navigation 및 layout)를 확인하고 CLAUDE.md 준수. PROJECT_STATUS.md 변경 금지. 다른 완료 단계 재작업 금지.

**⑤ 완료 기준 및 Codex 검증**
- 신규 단위 `signupConsentFlow.test.ts`: 기본 OFF, 전체/개별 조합과 필수 조건, 유효 인계 1회만 소비(중복 및 무효 인계 차단), 동일 route 재실행, 약관 왕복만 보존/소비, 외부 경로·입력 이탈·문서 복귀 무효화, 재진입/성공 초기화; 실제 공개 여부가 사전 선택만으로 true가 되지 않는지 검증. 기존 signupValidation/publicContact/signupDraft/stickySavePath 회귀 유지.
- 신규 `e2e/signup-consent.spec.ts`(모킹 가입/중복확인, DB 불필요): 로그인/홈의 기존 가입 링크→첫 화면에 입력 필드 없음; 필수 미동의 차단과 선택 거부 가입 가능; 전체/개별 동의; 네 약관 탭 및 제3자 안내 실제 링크와 헤더 및 브라우저 복귀 시 체크 유지, 직접 약관/다른 경로/새로고침은 초기화; /signup/input 직접 진입·새 탭·새로고침·뒤로/앞으로 모두 초기 동의로 복귀 및 입력 미노출; 정상 인계/폼/중복확인/필수검증/동일 화면 실패 재시도/성공 이동; 번호 미입력·사전 선택만·실제 동의/번호 변경·공개 저장 실패의 요청 payload와 안내; 320/430px 가로 넘침·CTA 안전 영역 확인.
- 8-25 E2E 재검증: 이전 초안 키 삭제/새 키 없음, 입력 이탈 시 자격·입력·중복확인·오류·동의 초기화, 비동기 응답 무효화, BFCache spec 파일 최상위 worker 옵션 유지; 실제 persisted 발생 여부 기록(미발생 시 미검증 명시, 합성 이벤트를 실제 복귀라고 표시하지 않는다).
- Codex: 변경 파일 및 호출부 검수, npm run test:unit, npm run lint, npm run build, diff --check 및 위 신규/수정 E2E를 격리 production에서 실행. DB 의존 E2E는 승인된 격리 DB에서만 auth-signup-login/account-delete 및 helper 의존 대표 가입·팀 흐름, 가능하면 전체 E2E 검증 후 두 cleanup 실행; 합성/모킹에서 생성 데이터 없으면 명시. 환경 파일 직접 열람 금지, 운영 DB/실기기 미검증은 별도 기록. 필수 검증의 실패는 수정 및 재검증 후 완료 판정; 구현 담당은 필요한 테스트 코드 작성 및 결과 보고, 전체 완료 검증은 Codex가 담당한다.
- Claude 실행 명령: '승인합니다. PLAN.md의 8-26번만 진행해 주세요. 완료 검증은 Codex가 맡습니다.' 구현 결과와 변경 파일·관련 테스트·미검증을 보고한 뒤 Codex 검증을 받는다. 기존 사용자 승인 범위이므로 재승인 불필요.

**8-26 Codex 완료 검증 (2026-12-10, 모바일 중계): 커밋 보류**
- 단위 1,231/1,231 통과(샌드박스 `uv_os_get_passwd ENOMEM` 후 승인 재실행), lint 오류 0/기존 경고 16, 환경 파일 제외 실복사·루프백 합성 설정 기본 Turbopack build 73/73 통과, diff --check 통과. 두 가입 화면, 기존 링크·인증 경로·API 계약 및 이벤트 잠금 유지 확인.
- 격리 production Chromium 원본 E2E 19/20: 홈 비로그인 가입 안내 모달이 회원가입 링크 클릭을 막아 120초 타임아웃. Codex는 `e2e/signup-consent.spec.ts`에서 실제 '다시 보이지 않기' 버튼 클릭 한 줄만 추가. 변경 파일 lint 통과 및 전체 재실행 20/20(35.1초, 실패/스킵/플레이키 0; consent 15, no-draft 4, bfcache 1). BFCache annotation persisted=false로 실제 캐시 복귀 미검증.
- 격리 사본에서 별도 모킹 진단 2건 모두 실패: (1) 2단계 번호 없이 공개 체크 후 번호를 입력하면 체크 유지; 해당 번호를 입력한 뒤 명시 동의해야 한다는 확정 정책과 불일치. (2) 가입 응답을 지연시키고 '동의 단계로 돌아가기'로 이동한 뒤 성공 응답을 반환하면 이전 요청이 `/login?registered=1`로 이동시킴. 소스는 수정하지 않음.
- 1회 소비 대신 `peekSignupHandoff` 반복 읽기 방식인 점과 pagehide 초기화 누락, 실제 제3자 링크/새 탭/공개 저장 실패 안내 등의 미검증은 아래 필수 보완으로 반영. 승인된 격리 DB 미확인으로 auth-signup-login/account-delete 및 DB 의존 E2E 생략. 모킹/루프백으로 DB 생성·정리 대상 없음; 운영·실기기 미검증. main HEAD 774903f, 환경 파일 열람·Claude 재호출·커밋/푸시·배포 없음. 보고서 `docs/WORK_REPORTS/2026-12-10-8-26.md`.

**8-26-1 — 필수 선행 보완 (기존 8-26 승인 범위)**
- `src/app/signup/input/page.tsx`: 유효한 번호 입력 후에만 실제 공개 체크 가능하도록 하고, 숫자값 변경·삭제 시 해제(동일 숫자 포맷 변경 유지). 번호 없는 가입/공개 거부 가능 유지. 폼 이탈/언마운트 및 문서 이탈에서 `formGen` 등으로 이전 비동기 결과(중복확인, 가입 실패·성공·예외)를 무효화하고 이전 성공 응답이 현재 동의/다른 화면을 이동시키지 않게 한다. 정상 동일 화면 재시도·성공은 유지.
- `src/lib/signupConsentFlow.ts`, `src/components/AuthGate.tsx`, `src/app/signup/page.tsx`, `src/app/signup/input/page.tsx`: 기존 계획의 1회 인계 소비 및 동일 마운트 Strict Mode 멱등성, 명확한 입력 이탈 폐기·pagehide/pageshow 초기화 조건을 충족하도록 보완. 약관 왕복 예외와 기존 정책 유지. `src/lib/signupConsentFlow.test.ts`에 중복 소비/무효 인계 및 문서 초기화 검증 보강.
- `e2e/signup-consent.spec.ts`, `e2e/signup-no-draft.spec.ts`, `e2e/signup-bfcache.spec.ts`: 위 두 재현의 회귀(번호 입력 전 체크 차단 또는 숫자 입력 즉시 해제, 이전 성공 응답 후 현재 화면 유지), 제3자 안내 실제 링크/하단 회원가입 새 시작, 로그인 링크, 새 탭 직접 입력 접근, 공개 저장 실패 `contact=off` 안내, 입력 단계 320/430px CTA/가로 넘침 및 약관 탭 전환 유지 등 기존 완료 기준 누락을 보완한다. 실제 persisted 미발생은 명시. Codex가 수정 후 단위/lint/격리 production build 및 대상 E2E 재검증. 환경·API·DB·이벤트 정책 변경 금지. 다른 단계 착수 금지.
- Claude 명령: PLAN.md의 8-26-1번만 진행해 주세요. 완료 검증은 Codex가 맡습니다.

**8-26-1 Codex 재검증 (2026-12-10, 모바일 중계): 테스트 통과 / 필수 소스 조건 미충족으로 커밋 보류**
- 단위 1,234/1,234 통과(샌드박스 실패 후 승인 실행에서 기존 notificationBadgeSync 타이밍 1건 실패, 전체 재실행 통과). lint 오류 0/기존 경고 16, 갱신된 격리 소스 기본 Turbopack build 73/73, diff --check 통과.
- 격리 production Chromium 26/26 통과(44.5초, consent 17/no-draft 8/bfcache 1, 실패/스킵/플레이키 0). 번호 입력 전 체크 차단, 번호 변경, 늦은 성공 응답 무효화, 320/430px, contact=off, 약관·로그인·새 탭 검증 통과. BFCache persisted=false로 실제 복귀 미검증. 테스트 파일 수정 없음.
- 미완료: signupConsentFlow.ts의 peekSignupHandoff는 여전히 반복 읽기이며 신규 단위 테스트도 반복 조회를 기대한다. AuthGate.tsx와 input/page.tsx는 pageshow만 처리하고 pagehide에서 인계 폐기·비동기 세대 무효화를 하지 않는다. 8-26-1의 두 조건만 보완: 마운트 내 멱등 1회 소비, 문서 이탈 초기화, 단위 테스트 및 지연 응답 회귀 보강. 기존 약관 왕복·일반 가입 흐름 유지. 다른 단계 착수 금지.
- 승인된 격리 DB 미확인으로 auth-signup-login/account-delete 생략. 루프백 합성 설정/모킹으로 DB 생성 및 정리 대상 없음. 운영/실기기 미검증. HEAD 774903f, 환경 파일 열람·Claude 재호출·커밋/푸시 없음.

**8-26-1 후속 Codex 재검증 (2026-12-10, 모바일 중계): 8-26 완료·커밋 가능**
- 소스 확인: `consumeSignupHandoff(owner)`는 pending을 active(owner)로 1회 이전하고 pending=null, 동일 owner만 복사본 반환, 다른 owner는 null; peek 제거. 입력 화면 ownerId ref로 effect 재실행 멱등성 유지. AuthGate 경로 관찰로 입력 이탈 시 active 폐기.
- 입력 화면 pagehide에서 formGen 증가 및 흐름 reset, AuthGate pagehide에서도 reset; persisted pageshow에서 폼/동의 초기화·/signup 복귀. 중복확인 및 가입 결과는 세대 비교로 무효화. 단위 테스트의 동일/다른 owner, pending 소진, 경로 이탈, reset 검증 확인. 기존 번호 공개 동의·약관 왕복 유지.
- Codex 직접 재실행: 단위 1,234/1,234 통과(샌드박스 ENOMEM 후 승인 재실행), lint 오류 0/기존 경고 16, diff --check 통과, 환경 파일 제외 격리 사본 루프백 합성 설정 기본 Turbopack build 73/73 성공. 격리 production Chromium 26/26(44.4초, consent 17/no-draft 8/bfcache 1, 실패·스킵·플레이키 0). 지연 가입 성공 응답, 번호 공개 조건, 직접 진입/새 탭, 약관 복귀 등 회귀 통과. BFCache persisted=false라 실제 BFCache 복귀 미검증.
- 승인된 격리 DB 미확인으로 auth-signup-login/account-delete 및 DB 의존 전체 E2E 미실행; 모킹/루프백만 사용하여 DB 생성· cleanup 대상 없음. 운영·실기기 미검증. main HEAD 774903f; 코드 변경, 환경 파일 열람, Claude 재호출, 커밋/푸시/배포 없음. 새 필수 결함 없음. 보고서 docs/WORK_REPORTS/2026-12-10-8-26.md.

### 8-27 — 회원가입 동의 다음 버튼 및 비로그인 홈 안내 간소화 (구현·자동 검증 완료 a80ca4b)

**① 개요:** 회원가입 동의 화면의 다음 버튼을 매물등록 슬라이드처럼 동의 카드 직후에 배치한다. 비로그인 홈의 서비스 이용 안내는 확인 버튼 하나만 제공하고 확인한 브라우저 탭 세션에서는 반복하지 않는다.
8-26 구현·필수 보완은 `b5a473e`로 커밋·푸시 완료 확인. 완료된 가입 로직과 기존 기능은 반복 수정하지 않는다.

**② 대상 파일**
- `src/app/signup/page.tsx`, `src/lib/stickySavePath.ts`, `src/lib/stickySavePath.test.ts`
- `src/app/page.tsx`, `e2e/signup-consent.spec.ts`
- 확인만: `src/components/RegistrationStepper.tsx`, `src/components/StickyActionBar.tsx`, `src/components/AppShell.tsx`, `src/app/signup/input/page.tsx`, `src/lib/signupConsentFlow.ts`, `e2e/helpers.ts`.

**③ 구현 로직**
1. `/signup`의 `StickyActionBar` 및 미사용 import를 제거한다. `Card` 직후 `<div className="mt-3">` 안에 기존 `Button`(fullWidth, size=lg, disabled=navigating, onClick=goNext, 문구 `다음`)을 배치한다. 보기 펼침/접힘에 따라 버튼도 자연스럽게 아래/위로 이동한다. `needsStickySavePadding`에서 `/signup`만 제외하고 `/signup/input` 및 나머지 경로는 그대로 둔다.
2. 홈의 `freeNoticeOpen && !user` 모달에서 `다시 보이지 않기` 버튼 및 `hideFreeNoticeForever`를 제거하고 기존 `확인` 버튼을 전폭으로 배치한다. 문구·색상·노출 대상은 유지한다. 기존 영구 숨김 localStorage 키 `realty_home_free_notice_hide`는 더 이상 읽거나 쓰지 않는다(다른 저장값 삭제 없음). 새 세션 전용 `sessionStorage` 키 `realty_home_free_notice_seen`을 사용: 인증 확인 후 비로그인이고 해당 세션에서 확인하지 않은 경우에만 표시, `closeFreeNotice`에서 확인/기존 닫기 경로 모두 같은 키를 기록하고 닫는다. 같은 탭 세션에서 재방문·새로고침해도 반복 표시하지 않는다. 새 독립 브라우저 탭/세션에서 다시 표시 가능. 저장소 접근 실패에도 확인·닫기 동작은 정상이어야 한다. 로그인 시 안내는 표시하지 않는다.
3. `e2e/signup-consent.spec.ts`의 기존 홈 진입 테스트에서 폐지된 버튼 대신 안내 모달의 `확인`을 사용한다. 같은 세션 홈 재진입·새로고침 미표시, 별도 브라우저 컨텍스트 최초 방문 표시, 기존 영구 숨김 키 영향 없음, 단일 버튼, 동의 카드 아래 다음 버튼(고정 아님), 상세 펼침/접힘에 따른 버튼 위치 변화, 필수 미동의 차단과 정상 진행을 검증한다. `stickySavePath.test.ts`에 `/signup` false, `/signup/input` true 회귀 추가.

**④ 변경 금지:** 가입 동의 항목/선택 정책, 8-26 인계·입력 초기화·약관 복귀·전화번호 동의·늦은 응답 가드, 입력 단계의 고정 가입 버튼, 로그인 사용자 기능 소개 모달(일주일 숨김), `RequireAuthModal`, 공통 StickyActionBar/RegistrationStepper/AppShell, API·SQL·환경 파일은 변경하지 않는다. 구현 전에 Next 16 관련 로컬 문서 확인. 운영 DB·커밋·푸시는 별도 요청 전 금지.

**⑤ 완료 기준:** Codex가 전체 `npm run test:unit`, `npm run lint`, `npm run build`, 환경 파일 제외 격리 production E2E(`signup-consent`, `signup-no-draft`, `signup-bfcache`) 및 320/430px 화면의 버튼 위치·접힘/펼침·스크롤·단일 확인·세션 재방문·로그인 상태 미노출을 확인한다. 로그인 확인은 모킹/기존 격리 환경만 사용하며 운영 DB에는 접근하지 않는다. 실제 DB/BFCache/실기기 미검증은 명시한다. 통과 후 완료 보고 및 클리어 가능. Claude는 이 단계만 구현하고 필요한 관련 테스트 작성/실행 후 Codex 검증에 인계한다.

**8-27 Codex 완료 검증 (2026-12-10, 모바일 중계): 8-27 완료·커밋 가능**
- 코드 및 호출부 검수: 동의 카드 직후 비고정 다음 버튼, /signup만 sticky 여백 제외, 입력 CTA 유지. 홈 확인 전폭 단일 버튼, 세션 키 기록, 영구 키 미사용, 인증 확인 및 !user 표시 가드 확인. Codex 소스·테스트 수정 없음.
- 직접 검증: 단위 1,235/1,235 통과(샌드박스 ENOMEM 후 승인 재실행), lint 오류 0/기존 경고 16, diff --check 통과. 환경 파일 없는 격리 사본 src/public 해시 및 대상 spec/helper 해시 일치 확인 후 기본 Turbopack build 73/73 통과(상위 경로 권한 오류 후 승인 재실행).
- 격리 production Chromium 29/29(51.2초, consent 20/no-draft 8/bfcache 1, 실패/스킵/플레이키 0). Windows 예약 포트 EACCES 후 다른 포트 재실행 성공. 320/430px 위치·펼침/접힘·가로 넘침·진행, 홈 단일 확인·동일 세션 재방문/새로고침·독립 컨텍스트 재표시·영구 키 무영향 통과. 로그인 상태 미노출은 소스 가드 확인만 완료, 브라우저 미검증. 실제 BFCache persisted=false, 운영 DB/실기기 및 별도 스크롤 동작 미검증.
- 루프백 합성 환경/가입 API 모킹으로 DB 생성·정리 대상 없음. main HEAD b5a473e, Codex 환경 파일 열람·Claude 재호출·커밋/푸시/배포 없음. 보고서 docs/WORK_REPORTS/2026-12-10-8-27.md. 세션 클리어 가능.

### 8-28 — 회원가입 전화번호 공개 동의 1회로 통합 (구현·자동 검증 완료 6b7ecd1)

**① 개요:** 8-26의 전화번호 공개 의향→입력 단계 재체크 정책을 사용자 요청에 따라 명시적 1회 선택 동의로 변경한다. 회원가입 동의 화면에서만 선택하고, 가입 입력 화면에서는 전화번호만 입력한다. 8-27은 `a80ca4b` 커밋·푸시 완료로 재작업하지 않는다.

**② 대상 파일**
- `src/app/signup/page.tsx`, `src/app/signup/input/page.tsx`, `src/lib/signupConsentFlow.ts`, `src/lib/signupConsentFlow.test.ts`, `src/lib/publicContact.test.ts`.
- `e2e/signup-consent.spec.ts`, `e2e/signup-no-draft.spec.ts`, `e2e/auth-signup-login.spec.ts` (기존 두 번째 체크를 전제로 한 시나리오 갱신).
- 확인만: `src/app/api/auth/register/route.ts`, `src/lib/auth.ts`, `src/lib/publicContact.ts`, `src/lib/format.ts`, `src/components/PhoneInput.tsx`, `src/app/account/edit/page.tsx`, `src/app/terms/page.tsx`, `src/lib/signupDraft.test.ts`, `e2e/helpers.ts`, `e2e/signup-bfcache.spec.ts`.

**③ 구현 로직**
1. `/signup`의 선택 전화번호 공개 체크(기본 OFF, 전체 동의 포함, 필수 두 항목만으로 다음 가능)를 유지한다. 가입 시 최종 입력한 등록 전화번호에 적용하는 명시적 선택 동의임을 체크 옆 짧은 문구로 알리고, `보기`에 목적·제공 대상·항목·기간·거부 및 철회·미동의 시 전화 연결만 제한·이미 제공된 번호 회수 불가를 쉽게 확인할 수 있게 한다(현행 약관과 정합성 유지). 기존 '입력 화면에서 한 번 더 선택' 표현 제거. 전화번호 미등록 시 비공개이며 가입 가능함도 안내한다. 항상 공개·기본 체크 정책이 아니다.
2. `signupConsentFlow.ts`의 기존 `contactIntent` 필드를 1단계 명시 동의값으로 해석하도록 주석과 테스트를 갱신한다(불필요한 이름 변경 금지). 메모리 전용 1회 인계, owner 경계, 약관 왕복, 새로고침/직접 진입/새 탭/이탈/BFCache 리셋은 그대로 유지한다.
3. `/signup/input`의 중복 공개 동의 체크박스 및 관련 안내 블록·독립 상태/초기화/번호변경 시 해당 상태 해제·재체크 요구를 제거한다. 가입 입력란의 전화번호는 여전히 선택이다. 제출 시 유효한 인계의 `consent.contactIntent === true`와 최종 입력 번호 유효 조건(서버 `normalizePublicPhone`과 같은 8~11자리 숫자 기준, PhoneInput의 정규화 확인)이 모두 맞을 때만 `registerUser`에 `publicContactConsent: true`를 보낸다. 번호를 입력하지 않았거나 유효하지 않다면 공개 동의 false로 보내고 기존 일반 가입 검증에 따라 가입 가능하게 한다. 번호 수정은 가입 전까지 최종 제출 번호에 반영한다. 가입 후의 번호 변경/삭제 시 기존 DB 동의 무효화는 유지한다. true 요청의 서버 저장 실패 시 기존 `contact=off` 안내 유지. 인계 없는 진입/이탈 이후 응답은 기존 가드 유지.
4. 기존 소스 계약/동작 테스트 중 입장 후 재체크/비활성/번호 변경 시 입력 단계 체크 해제 조건만 새 정책으로 갱신한다. E2E 요청 body에서 1단계 선택+정상 번호 true, 미선택+번호 false, 선택+번호 없음/미달 false, 선택 후 번호 수정 시 최종 번호+true, 선택 후 번호 삭제 false, 저장 실패 안내, 입력 단계 선택 체크 0개, 필수 두 항목만 가입 가능, 새로고침/복귀 시 이전 동의 폐기 및 늦은 응답 회귀를 확인한다. 이미 통과한 무관 테스트 삭제 금지.

**④ 변경 금지:** API/RPC/SQL/환경 파일, 공개 대상 및 정보 범위·기본 비공개·가입 이후 번호 변경 시 재동의·철회, 이용약관 본문, 가입 입력 초안 미저장, 8-26 흐름 경계, 8-27 다음 버튼/홈 안내, 다른 기능은 유지한다. 새로운 법률 정책이나 실제 운영 DB 적용은 하지 않는다. Next 16 로컬 문서 확인 후 구현. 커밋·푸시는 별도 사용자 승인 전 금지.

**⑤ 완료 기준:** Codex 전체 단위 테스트/lint/build, 환경 파일 제외 격리 production Chromium(`signup-consent`, `signup-no-draft`, `signup-bfcache` 및 관련 모킹 테스트), 320/430px에서 동의 1회·상세 안내·가입 입력 화면 중복 체크 없음·요청 body 및 기존 가드 검증. 실제 운영 DB/실기기/BFCache 미검증은 명시. Claude는 이 단계만 구현하고 필요한 테스트 코드 작성 후 Codex에 검증 인계한다.

**Codex 완료 검증 (2026-12-10): 8-28 완료·커밋 가능.** 전체 단위 1,235/1,235, lint 오류 0·기존 경고 16, 격리 Turbopack build 73/73, production Chromium 34/34(45.6초; consent 21/no-draft 8/bfcache 1/auth 가입 UI 4) 통과. 제거된 체크박스를 조회하던 E2E 기대값 2곳만 Codex가 `toHaveCount(0)`으로 수정; 제품 코드 수정 없음. 실제 DB 연동 auth 2건 제외, BFCache persisted=false, 운영 DB·실기기 미검증. 합성 루프백 환경 및 API 모킹으로 DB 정리 대상 없음. main HEAD a80ca4b, 커밋·푸시·배포 없음. 세션 클리어 가능. 상세: `docs/WORK_REPORTS/2026-12-10-8-28.md`.

### 8-29 — 회원가입 입력칸 키보드 이동 및 가입 버튼 배치 개선 (구현·자동 검증 완료 cc3194b)

**① 개요:** `/signup/input`에서 PC Tab/Shift+Tab과 모바일 키보드 다음/완료로 입력칸을 자연스럽게 이동하고, 포커스된 입력칸이 가려지지 않게 한다. 가입 버튼을 매물등록과 같이 입력 폼 직후의 일반 흐름에 배치해 가용 화면 높이를 늘린다. 8-28은 `6b7ecd1` main 커밋·푸시 완료 확인, 재작업하지 않는다.

**② 대상 파일**
- `src/app/signup/input/page.tsx`, `src/components/PhoneInput.tsx`(선택적 `enterKeyHint` 전달이 필요한 경우만), `src/lib/stickySavePath.ts`, `src/lib/stickySavePath.test.ts`.
- `e2e/signup-no-draft.spec.ts` (키보드·버튼 배치 및 기존 가입 흐름 회귀 추가).
- 확인만: `src/components/ui/Input.tsx`(기존 HTML 입력 props 전달), `src/components/AppShell.tsx`, `src/components/RegistrationStepper.tsx`, `src/components/StickyActionBar.tsx`, `src/lib/signupConsentFlow.ts`, `src/lib/signupValidation.ts`, `e2e/signup-consent.spec.ts`, `e2e/signup-bfcache.spec.ts`, `e2e/auth-signup-login.spec.ts`, `e2e/helpers.ts`.

**③ 구현 로직**
1. 입력 순서: 아이디 → 비밀번호 → 비밀번호 확인 → 비밀번호 힌트 → 업장명 → 이름 → 전화번호. PC Tab/Shift+Tab은 DOM 기본 순서를 유지하고 중복확인 버튼도 정상적으로 키보드 접근 가능해야 한다. 강제 tabIndex 재배열이나 포커스 트랩 금지. 모바일 입력의 `enterKeyHint`는 다음 입력칸이 있으면 `next`, 마지막 전화번호는 `done`으로 설정한다. `PhoneInput`은 필요할 때 선택 prop만 추가·전달하며 다른 사용처 기본값/동작은 변경하지 않는다.
2. 가입 폼 내부 텍스트/비밀번호/전화 입력의 Enter는 다음 보이는 활성 입력칸으로 포커스를 이동시키고 마지막 입력칸에서는 키보드를 닫거나 포커스를 종료한다. 입력 중 Enter로 암묵적 가입 제출을 하지 않는다. 한글 IME 조합 중(composing/keyCode 229)에는 이동하거나 제출하지 않도록 보호한다. 아이디 중복확인 자동 실행/생략 금지: 기존 버튼을 통해 확인해야 하며 키보드로 버튼을 활성화할 수 있다. 실제 가입 버튼에서 Enter/Space 활성화는 유지하고 기타 버튼의 키보드 동작은 가로채지 않는다. 잠긴 이벤트 입력은 이동 대상이 아니다.
3. 폼 내 입력 포커스 이동 및 모바일 키보드에 의한 visualViewport 변화에서 현재 입력칸이 실제 가용 화면 밖이면 필요한 만큼만 스크롤한다. 무조건 center 정렬·과도한 반복 스크롤·포커스 변경 금지. 브라우저 기본 Tab 스크롤과 충돌하지 않고, 화면 이탈 시 리스너/예약 작업 정리한다. visualViewport 미지원 환경은 기본 브라우저 동작/안전한 fallback. 회원가입 포커스 처리만 바꾸며 공통 입력 동작은 수정하지 않는다.
4. 기존 `/signup/input`의 StickyActionBar와 미사용 import를 제거하고 `가입하고 시작하기` 버튼을 입력 Card/오류 안내 직후 form 내부 일반 흐름에 배치(전체 너비·size=lg·loading disabled·type=submit 유지). 카드 길이에 따라 버튼 위치 이동. `needsStickySavePadding`에서 `/signup/input`만 추가 제외, `/signup` 제외와 다른 경로 정책 유지. `form` id/submit 및 기존 유효성 메시지·중복 확인·가입 API 요청·로딩/이탈 가드 유지. 필수 누락 경고 모달의 스크롤 경로와 충돌하지 않게 한다.
5. 단위 테스트는 `/signup`, `/signup/input` 비고정 여백과 다른 기존 고정 경로 유지. E2E는 PC Tab/Shift+Tab 및 중복확인 접근성, Enter로 다음 입력칸/마지막 입력에서 가입 요청 0건, IME 보호, 키보드 힌트, 명시적 버튼으로 정상 가입 요청, 320/430px에서 버튼 위치(고정 아님)/가로 넘침/포커스 가시성/기존 필수 검증을 모킹하여 검증한다. 실제 모바일 키보드 동작과 viewport 변화는 별도로 확인 가능한 환경에서만 검증했다고 기록한다.

**④ 변경 금지:** 8-28 공개 동의 1회 및 요청 body 계약, 8-26 동의 인계/초안 미저장/이탈 및 늦은 응답 무효화, 8-27 동의 화면과 홈 안내, 약관·API·SQL·환경 파일·공통 UI의 다른 호출부·이벤트 게이트 변경 금지. Next 16 로컬 문서 확인 후 구현. 운영 DB·커밋/푸시 별도 사용자 승인 전 금지.

**⑤ 완료 기준:** Codex 전체 `npm run test:unit`, `npm run lint`, `npm run build`, 환경 파일 제외 격리 production E2E(`signup-consent`, `signup-no-draft`, `signup-bfcache`, 관련 auth UI 모킹), 320/430px 화면 및 키보드 흐름 확인. 실제 PC/Android/iOS 키보드·운영 DB·BFCache 복귀 등 미검증은 명시한다. Claude는 8-29 구현과 필요한 테스트 작성만 맡고 Codex 검증에 인계한다. 통과 후 완료 보고 및 세션 클리어 가능.
**Codex 완료 검증 (2026-12-10): 8-29 완료·세션 클리어 가능.** 직전 시간 초과 세션의 격리 검증 로그 및 결과 JSON을 복구 확인: 전체 단위 1,235/1,235, lint 오류 0·경고 16, Turbopack production build 73/73, production Chromium 38/38(52.2초; consent 21/no-draft 12/bfcache 1/auth UI 4), 실패·스킵·플레이키 0. 초기 단위 실행 ENOMEM 및 격리 사본 파일 누락 실패는 최종 재실행 통과로 해소. 변경 대상 코드·테스트 5개 파일의 SHA-256 일치 확인. 실제 PC/Android/iOS 키보드, 실제 BFCache persisted 복귀, 운영 DB·배포 및 DB 정리 여부는 미확인. main HEAD `6b7ecd1`, 이번 기록 세션은 새 테스트·Claude 재호출·커밋·푸시 없음. 상세: `docs/WORK_REPORTS/2026-12-10-8-29.md`.

## DESIGN-1 고객 목록 카드 — 승인 시안 적용 (구현 완료 525c9cc~e93a702 · 최신 카드는 DESIGN-7)

**① 작업 개요:** `docs/design-preview/customer-list-approved.html`의 실제 표시 세트 `.F.R`과 최종 사용자 확정값을 /customers 목록에만 적용한다. 정적 목업의 가짜 수치·클릭 스크립트는 이식하지 않고 기존 공유·검색·매칭 알림·스와이프·권한·등록/상세 이동을 보존한다. 기존 시안 및 승인 A~C를 확정하며, 범위 밖 정책은 별도 승인 전 구현하지 않는다.

**② 대상 파일 및 격리 (구현 시):**
- `src/app/customers/page.tsx`: 고객 전용 배경·검색·필터 배치, 카드 variant 전달. 기존 PageHeader/StickyActionBar/PrefetchHref/ListScrollShareTarget 및 목록 ID 유지.
- `src/components/CustomerListCard.tsx`: 명시적인 고객 목록 전용 variant(기본값 기존 UI) 추가. 일정 신규/상세 및 MatchListPanel에서도 직접 사용하므로 기본 분기와 matchPartnerContact(중개사 연락처) 경로 불변.
- `src/components/ListShareChips.tsx`: 고객 목록 전용 variant만 가로 이름표 스타일 적용. 매물 목록 기본 UI 불변. 기존 TeamShareChip의 잠금 안내를 유지하기 위해 필요한 경우에만 `src/components/SiteShareUi.tsx`의 TeamShareChip에 opt-in tone 추가(기본/quiet 기존 호출 불변).
- `src/app/customers/CustomerShareFilter.tsx` (신규): 고객 전용 단일 필터. ShareCategoryTabs/ShareFilterControl 소스 및 매물 목록 수정 금지. CustomerSearchInput은 기존 className으로 충분하면 수정하지 않는다.
- `src/lib/networkShare.ts`, `src/lib/networkShare.test.ts`, `src/hooks/useShareTab.ts`: ShareView all 추가와 고객 전용 URL/기본값/건수/분류 옵션 및 테스트. 기존 매물 타입·기본값·URL 동작 유지. `src/app/customers/new/page.tsx`: 등록 후 고객 전용 필터 URL로 복귀.
- `src/hooks/useCustomerMatchCounts.ts` (신규), `src/lib/customerMatchCounts.ts`, `src/lib/customerMatchCounts.test.ts` (신규): 목록 상위 집계와 순수 계산 테스트. `src/hooks/useMatchPool.ts`: 최신 조회 status 추가 노출(상세 기존 캐시/verify 유지). `src/hooks/useExternalMatches.ts`, `src/lib/networkMatchClient.ts`: 외부 상세와 동일한 조회 기준/제외 계산 재사용 및 목록 배치 조회 지원; 상세 신규/읽음 계약 유지.
- `src/app/api/customer-match-counts/route.ts` (신규), `src/lib/publicNetworkMatch.ts`, `src/lib/publicNetworkMatch.test.ts`: 외부 매칭 공개 ID 일괄 조회와 상세 판정 일치·권한 테스트. 기존 /api/network-matches 단건 및 /api/network-match-alerts 계약 유지. 현재 useExternalMatches는 고객별 단건 요청과 자체 useMatchExcludes/useMatchSeen을 쓰므로 목록에서 그대로 반복 호출하지 않는다.
- `src/app/customers/customer-list.module.css` (신규, 필요한 경우): 고객 전용 배치/스타일만 정의. globals.css, PhoneLink, ListEdgeChips, ListCardAlertBadges, SwipeRevealRow, AppShell 공유 기본 스타일 변경 금지. SwipeRevealRow의 overflow-hidden으로 걸친 라벨이 잘리지 않도록 카드 내부에 충분한 상단 공간과 그림자 여유를 확보한 뒤 내부 카드 윗선을 기준으로 배치(공통 스와이프 수정 없이).
- `e2e/customer-preferred-location.spec.ts`: 현재 article 내 전화번호 텍스트로 찾으므로 실제 fixture id 기반 `#list-customer-${id}`로 변경하고 선호지역 검증 유지. 추가 고객 목록 전용 회귀 테스트는 `e2e/customer-list-design.spec.ts` (신규)로 작성. 기존 다른 E2E 변경은 실제 깨진 셀렉터에 한정, 동작 기대값 약화 금지.

**③ 구현 상세 및 실제 소스 확인 결과**
1. 현재 회색 배경/좌측 거래색 막대/22px 거래유형과 방 유형 칩/금액+전화번호 행/입주+등록 메타 행을 고객 variant에서만 시안 형태로 재배치한다. 배경 linear-gradient(180deg,#E0F2FE 0%,#F8FAFC 360px), 흰 카드 14px, 은은한 그림자; 거래유형 18px bold(월세 #2F6F9F, 전세 #2D7A6E, 매매 #6458A8), 금액 21px bold 우측, 기존 getCustomerBudgetLabel/formatPreferredLocationLabel/getCustomerMoveInLabel 사용. 지역 15px bold, 입주 13px; 승인 C: 첫 줄 거래종류 오른쪽에 displayRoomType(c.roomType, c.buildingKind)를 12~13px로 표시. 거래종류는 shrink-0, 방 유형만 min-w-0/truncate 처리하여 긴 값에도 거래종류·금액·전화·공유칩이 잘리지 않게 한다. 다른 variant 불변. 이미 CustomerListCard는 고객명 자체를 렌더링하지 않는다. matchesQuery의 이름/전화/보증금/입주 검색 전부 유지. 계약완료는 회색/완료 표시 및 기존 하단 그룹·복원/수정·스와이프 권한 유지.
2. 걸친 줄: 카드 상단 -11px 기준, 높이 22px/11px 라벨, 좌측 알림·우측 협업공유/팀공유(켜짐 #0E7490+체크, 꺼짐 흰색/얇은 회색 실선). 기본 고객 카드의 애니메이션/색칠 대신 미확인 매칭에만 1px #EA580C 테두리 및 주황 NEW 라벨, 배경 흰색. 팀공유 미확인/계약마감 뱃지 등 기존 알림은 별도 보조 행에 유지(잘림·겹침 금지). 기존 badges의 종류/라벨을 보존하고 NEW 시각 표기만 추가한다.
3. 승인 B: 회색 '매칭 N'은 삭제/제외 후 전체 유효 매칭 수. 목록 상위 useCustomerMatchCounts에서 useMatchPoolEntities(userId,{poll:true})와 useMatchExcludes를 각각 한 번만 호출; readMatchFiltersFor/subscribeMatchFilters와 matchFilterKey('customer', id), isFilterActive로 상세와 동일한 고객별 저장 금액 조건(없으면 기본)을 읽는다. groupedMatchesForCustomer의 ownAll/partnerAll(10개 표시 제한 이전, 제외 이후) 유효 ID를 중복 없이 센다. 외부는 useExternalMatches의 동일한 공개 매칭 판정·저장 금액 범위·networkPairKey/splitExcluded를 재사용해 fresh+items에 해당하는 유효 publicId를 중복 없이 합산. 상세에서 조회 비대상(타 팀원 고객/계약완료)은 외부 미포함. 목록 일괄 API는 기존 상세의 isOwnedBase/buildNetworkMatches/후보 적격성/공개 ID 정책을 재사용하여 인증된 본인 진행 고객별 유효 공개 ID만 반환하고 공통 excluded Set으로 제외한다. 고객별 필터 검증, 제한된 배치와 후보 조회 재사용, withApiErrorLog 및 기존 개인정보/권한 경계 유지; 원본 상대 ID/PII 반환 금지. 카드별 API/훅 및 고객별 N+1 요청 금지. 고객 ID→count | undefined Map을 메모이제이션하여 카드 variant에 값만 전달; 내부 및 필수 외부 모두 현재 조건으로 성공 시만 숫자(정상 0 포함), 로딩/실패/auth/gone/미확정 시 숫자 미표시(캐시 부분합/가짜 0 금지). useMatchPool은 기존 실패 캐시 유지와 별개로 최신 조회 상태 추적. 삭제·완료·접근 철회·제외/undo·금액 변경·계정 전환에 갱신하고 이전 응답 반영 차단. 기존 useListCardAlertBadges/teamAlerts/useExternalUnseenCount의 NEW 및 미확인 표시 독립 유지; 상세 개별 markMatchSeen/external.markSeen, scrollMatch 및 공유 읽음 유지. 목록 집계는 reconcile/읽음/알림 상태를 변경하지 않는다.
4. 공유: page의 actions.toggleNetwork → setCustomerNetworkShared, actions.toggleTeam → upsertCustomer(workspaceShared), useListShareActions의 optimistic override/건수·busy·실패 rollback 유지. 현재 두 칩 모두 개별 토글 즉시 수행하며 토글 자체 확인 모달 없음. 비공유 전환/모든 공유 끄기 확인은 swipe-right → pending revoke → actions.clearAll, 계약완료 확인은 swipe-left → pending complete; 외국인 소유가 아닌 타 팀원 소유 항목은 TeamShareChip의 ForeignShareHintModal 잠금 안내. 상세 복원 NetworkShareConfirmModal 및 기존 TeamShareConfirmModal 등 다른 화면 변경 금지. page의 showTeamChip=Boolean(c.workspaceId), listShareRights/foreign/done/busy 및 ListShareChips의 showNetwork 조건 그대로 유지; 시안처럼 모든 카드에서 두 스위치를 강제 노출하거나 team/demo 조건을 완화하지 않는다. 현 목록에 신규 팀 공유 확인 모달 또는 개별 OFF 확인 추가는 별도 승인 필요. 버튼의 접근 가능한 이름과 aria-pressed 또는 동등한 스위치 상태 제공; 자식 버튼 클릭/전화 클릭이 카드 열기·스와이프로 전파되지 않도록 기존 차단 유지.
5. 날짜/등록자: Customer.createdByName 및 storage.ts의 row.created_by_name → payload.createdByName 매핑 존재; 기존 teamSharerLabel은 본인 이름 또는 '공유자 이름', 값 없으면 빈 문자열. 고객 variant에서 기존 권한으로 가져온 데이터만 이용하여 createdAt MM.DD 등록 · 등록자 이름(본인 확인 시 '나' 가능) 형태, 9px 옅은 회색 우측 한 줄/긴 이름 말줄임; 날짜나 이름 누락 시 해당 부분 생략, 가짜 이름/현재 사용자로 대체 금지. 전화 아이콘 전용 40px/12px radius/1.5px #2A93A9 테두리, translateY(-12px) 효과를 적용하되 예약 공간 확보; toTelHref와 formatPhone을 재사용하는 고객 variant 로컬 링크(aria-label='전화 걸기 [번호]', stopPropagation), 미입력은 기존 전화번호 미입력 표시. 시각 22/40px와 실제 hit area 최소 44px 분리, 겹치지 않는 hit area 및 focus-visible 보장.
6. 승인 A: 흰 검색 44px 이상, 10px radius/하늘색 테두리, 기존 검색 label/value 유지. 검색 아래 고객 단일 필터 전체(all)/협업공유(network)/팀공유(team)/비공유(private), 기본 전체. 기존 두 탭/드롭다운 제거. ShareView에 all 추가, matchesShareView(all)은 모든 항목 포함, countByShareView와 splitByShareView는 원본 ID 중복 제거(양쪽 공유는 전체 한번, 각각의 세부 필터에는 포함), 검색 전 건수. 진행 등록 최신순, 완료 완료일 최신순으로 전체·비공유 하단만 표시. actions.view 기반 optimistic/rollback 유지. useShareView/parseShareView/shareViewParams/shareViewHref에 명시적인 고객 모드: 쿼리 없음/미지원은 all, shareTab=all 인식, 구 network/team/private 링크 유지, 구 공유중·모두(shared/both 및 legacy all/shared)는 고객 전체로 호환, legacy completed는 private. 전체 선택 시 공유 쿼리 제거, 나머지는 기존 형식, scrollShare 등 무관 쿼리 보존. 기존 매물 기본 shared, label/order/URL 및 권한 동작 유지; ShareCategoryTabs/ShareFilterControl 파일 수정 금지(공통 헬퍼 타입 호환만 허용, 매물 all 선택지 미노출). 고객 등록 성공 후 저장 고객이 보이는 고객 필터 URL로 복귀. scrollShare 대상이 현재 필터에 포함되면 유지, 아니면 전체 전환, 검색에 가려지면 검색 해제 후 ListScrollShareTarget으로 대상 1회 스크롤; 미로드/접근 불가 대상은 이동하지 않는다. 공유 읽음은 기존 카드 열기 때만. 실제 필터 이동에 맞는 완료/공유끄기 안내, 기존 스와이프 권한/확인 유지.
7. 접근성: article과 customer-card-conditions/customer-card-preferred 및 list-customer-id 유지. 고객명은 이미 표시되지 않으며 화면·접근성 이름에 임의 삽입하지 않는다. 거래/금액/지역 등으로 상세 이동 링크를 식별할 수 있게 하고 기존 onTap과 같은 이동/공유 읽음 경로에서 키보드 Enter 접근 제공(중첩 interactive 금지, 전화/칩과 별도 hit area). 기존 전화 텍스트 기반 E2E는 ID 또는 tel href/접근 가능한 이름 기반으로 수정, 검색으로 이름/번호 선택 검증. 상세와 일정의 기존 전화번호/고객명 표시 및 테스트는 유지.

**④ 변경 금지 및 승인 경계:** 승인 A~C에 필요한 고객 필터·집계/조회 상태·외부 일괄 조회와 고객 variant 외에 API/storage/teamAlerts/매칭 판정/읽음 정책 변경 금지. 권한/RLS, 모든 마이그레이션, site.ts, match-pool redaction, withApiErrorLog, .env*, 모든 기능 게이트, 팀/demo 노출 조건, 채팅/매물/일정/상세/전역 CSS 및 공통 컴포넌트 기본 동작 유지. ShareCategoryTabs/ShareFilterControl 파일 수정 금지. 목업 샘플 수치·이름·JS 토글/읽음 복사 금지. 상단 헤더·등록 버튼·하단 네비 유지. 별도 승인 대상: 목록 카드 탭 일괄 읽음, 신규 토글 확인 모달, 방 유형 제거, 팀 칩 노출 정책/기존 권한·매칭 정의 변경, 운영 DB/배포/커밋·푸시. A~C 구현 자체는 승인 완료(재승인 불필요). 구현 전 Next.js 로컬 docs/01-app/01-getting-started/11-css.md 및 신규 Route Handler 관련 로컬 가이드 확인.

**⑤ 완료 기준 및 검증:** Claude는 승인된 DESIGN-1만 구현/필요 테스트 작성, Codex가 diff/호출부 검토 및 npm run test:unit, npm run lint, npm run build 검증. E2E는 customer-preferred-location, customer-list-design, alert-match-dismiss, alert-own-match-side, alert-cross-device-sync, alert-team-share-badge/dismiss, team-share-visible/toggle, empty-account, schedule-create 및 매물 목록 회귀를 관련 범위로 실행. 새 테스트: 이름/전화/보증금/입주 검색, 고객 4개 필터 기본 전체/URL 구 링크·건수·양쪽 공유 중복 제거·완료 하단 정렬·scrollShare 필터 전환/검색 해제, 매물 기존 탭/URL 불변; 유효 매칭 집계(10개 초과, 삭제/완료, 제외/undo, 내부+외부 중복 제거, 저장 금액 범위 상세 일치, 정상 0/로딩·실패 숫자 미표시, 계정/필터 전환과 오래된 응답 차단, 외부 권한 및 배치 요청 수/카드별 API 없음), 방 유형 12~13px 및 긴 유형만 말줄임, 실제 토글/실패 rollback/타인 잠금/스와이프 확인·취소/완료 복원, NEW 미확인→개별 매칭 확인 후 해제, 전화 링크/미입력 및 이벤트 격리, 등록자 유무, 320/430px(긴 가격/지역/이름·여러 알림/두 공유칩/완료 카드·44px hit area·가로 스크롤 없음·키보드 포커스·safe-area) 스크린샷과 시안 대조. 매물/일정/채팅 공통 UI 원래대로인지 비교. 실제 DB를 쓰는 E2E는 별도 허용된 격리 DB/테스트 계정으로만 수행하고 E2E 후 지정 cleanup:e2e-users 및 cleanup:test-data(대상 DB 확인 및 승인, .env* 직접 열람 금지); 격리 불가 시 mock 검증 후 실 DB 미검증 명시. 현재 PLAN 갱신만 완료; 구현/테스트 미실행. Codex 검증 완료 후 세션 클리어 가능.


## DESIGN-1 후속 — 고객 목록 E2E 정합성 점검 (선택자 수정·정적 점검 완료 a1e6e07 · 구 정책 E2E 확인 필요)
- 기준 HEAD e93a702 (525c9cc/e1cf01e/3329aef 포함). 고객 목록만 fixture ID + customer-card-new / customer-card-match-count, 전화 접근성 이름·tel href 기준으로 전환. 수정: e2e/helpers.ts, alert-match-dismiss.spec.ts, alert-own-match-side.spec.ts, alert-site-match.spec.ts, empty-account.spec.ts, customer-list-design.spec.ts, site-share-match-privacy.spec.ts. 매물 대상 alert-cross-device-sync, alert-team-share-badge/dismiss 및 기존 badge helper 동작은 그대로.
- 변경 E2E 대상 독립 TypeScript 검사와 ESLint 통과, git diff --check 통과. 전체 tsc --noEmit --incremental false는 미수정 src/lib/*.test.ts의 TS5097/TS2352 등으로 실패. 실제 E2E 및 cleanup 미실행: playwright.config.ts가 .env.local을 자동 로드하며 격리 DB 확인 불가. 격리 대상/테스트 계정 확인·사용자 승인 후 해당 E2E 실행 및 cleanup:e2e-users, cleanup:test-data 필수.
- 별도 정책 불일치(기존): src/lib/matchPools.ts의 splitPropertiesForMatching / splitCustomersForMatching은 타인 비공유를 제외하고 sitePool을 채우지 않는다. 따라서 alert-site-match의 비공유 팀원 매칭 발생 기대 및 site-share-match-privacy의 partner 섹션 기대는 현 구현과 불일치한다. 기존 기대를 약화하거나 비공유 접근을 되살리지 않았음. 실행 전 정책 확인 및 별도 승인된 테스트 정책 정리 필요; src 수정 없음.

## DESIGN-2 고객 상세 — 승인 시안 적용 (구현 완료 6c7ea76 · 이후 FIX 및 5B 반영)

**① 작업 개요:** docs/design-preview/customer-detail-draft.html의 1 타입 블록만 고객 상세(/customers/[id])에 적용: 연락처 우선, 조건 카드, 룸타입 우선 매칭 카드.
목록 DESIGN-1의 시각 톤과 통일하되 데이터·매칭 판정/권한/읽음/공유 및 상세 행동은 그대로 유지한다. 사용자 구현 승인 전 착수 금지.

**② 정확한 대상 파일 및 격리:**
- src/app/customers/[id]/page.tsx — CustomerDetailPage의 표시 전용 JSX, 상세 로컬 배경 및 variant 전달.
- src/components/CustomerBrief.tsx — CustomerBrief의 명시적 customer-detail variant만 추가; CustomerTouchPhoneBlock, 기본 및 matchPartnerPreview 분기는 불변.
- src/components/MatchListPanel.tsx — MatchingPropertiesSection의 표시 variant만 추가/전달. MatchingCustomersSection 및 미리보기/제외 컨트롤러 불변. src/components/PropertyListCard.tsx — customer-detail-match variant 또는 신규 전용 컴포넌트 src/components/CustomerDetailMatchCard.tsx로 내부 매물 렌더링 격리.
- src/components/NetworkMatchSection.tsx — NetworkMatchList의 customer-detail-match variant만(외부 공개 DTO 카드 표시); useNetworkCardController와 매물 상세 호출 기본값 불변. 필요 시 위 신규 전용 카드에서 공개 DTO와 내부 타입을 별도 분기로 렌더링.
- src/components/ListShareChips.tsx의 variant="label", src/components/SiteShareUi.tsx의 TeamShareChip tone="label" 및 src/components/PhoneLink.tsx의 PhoneLink 재사용(원본 기본 동작 수정 금지). 상세에서 네트워크 버튼 표시/비활성 정책을 독립적으로 유지하고, 기존 props가 충분하면 파일 수정 없이 호출만 변경.
- 검증/테스트: 신규 e2e/customer-detail-design.spec.ts, 기존 e2e/customer-preferred-location.spec.ts 및 e2e/alert-match-dismiss.spec.ts 등 직접 영향받는 테스트만 필요시 수정(기대 유지). 타입/표시 포맷 개선이 필요하면 전용 파일 src/lib/customerDetailFormat.ts 및 src/lib/customerDetailFormat.test.ts 추가, 기존 getCustomerBudgetLabel 등 공통 함수 변경 금지.
- 직접 호출부 확인: src/app/schedules/new/page.tsx, src/app/schedules/[id]/page.tsx 및 MatchListPanel.tsx의 CustomerBrief 기본 사용, src/app/properties/[id]/page.tsx의 NetworkMatchList 기본 사용, src/app/properties/page.tsx의 PropertyListCard 기본 사용. 해당 화면 수정 금지. src/lib/types.ts, publicNetworkMatch.ts, networkMatchClient.ts의 기존 타입/요약만 읽기.

**③ 구현 상세:**
1. 상세 main의 읽기 화면에만 하늘색 그라데이션(#E0F2FE→#F8FAFC), 흰 카드 radius 12~14px, 청록 #0E7490 포인트; PageHeader titlePlacement="below", 뒤로/수정/삭제와 편집 CustomerForm 및 복구 모달 유지. 고객명(상세에서만)과 번호를 카드 최상단에. 번호 텍스트 자체가 청록 테두리의 tel 링크(최소 44px, 별도 원터치 박스·아이콘·이름까지 링크 금지); formatPhone/toTelHref 또는 PhoneLink showIcon={false} children으로 구현, 미입력 비링크. 아래 거래종류(월세 #2F6F9F, 전세 #2D7A6E, 매매 #6458A8)·displayRoomType·금액·선호지역·해당 시 지목/방·화장실/입주희망·대출/보증보험/주차/엘리베이터 칩·메모. 기존 CustomerBrief의 preferredLocationRows, needsRoomBathCounts, 보험/유형별 조건, customer-brief-meta/amount/preferred/movein/land-category testid와 순서 유지. 금액 외 긴 값은 줄바꿈, 가짜 값 추가 금지. 조건 카드(customer-brief-amount)의 금액 값은 우측 정렬하며 기존 getCustomerBudgetLabel의 단일값·범위·단위·미입력 처리를 보존한다.
2. 공유 이름표는 기존 label 톤을 사용: 켜짐 체크+청록, 꺼짐 흰색, 신규 팀공유 파란 테두리(실제 isShareUnseen("customers", id) 상태일 때만; 읽음 정책 변경 금지). 상세 showTeamShare(!editing && hasTeammates && !contractCompleted) 및 shareRights.canToggleShare, isForeign, shareBusy, toggleTeamShare/toggleNetworkShare, 실패 rollback/재조회 유지. 팀원 소유 팀칩은 locked 및 ForeignShareHintModal 경고; 계약완료는 표시 전용/기존 상세 노출 제약 유지(숨겨지는 버튼을 강제로 노출하지 않음). demo 제외/멤버 조건 완화 금지. 공유 변경이 열기·수정·삭제를 유발하면 안 됨.
3. 매칭은 기존 알림 매칭(alertExtra), 신규(split.fresh 및 external.fresh), 내 매물(split.own), 외부 현장동선내 공유 매물(external.items) 섹션/상태 그대로. 썸네일 대신 왼쪽 큰 색 블록의 룸타입+거래종류, 오른쪽 금액·동/건물명·핵심 확인 정보 및 출처. 내부 ListedProperty: usableArea/landArea/buildingArea, roomCount/bathroomCount, getPropertyMoveInLabel, maintenanceFee(0 보존), parkingType, elevator, 상가 unitAddress의 기존 층 정보·loanAvailable, 토지 landCategory/landUse/landArea; 없는 값은 생략 또는 미입력(도로 접함 전용 필드는 없음, 메모 추론 금지). 외부 PublicNetworkProperty는 roomType/buildingKind/dealType/deposit/monthlyRent/region/areaBand/roomCount/bathroomCount/moveInLabel/maintenanceFee/parking/elevator/agency 등 이미 공개된 값만 사용. 공개 DTO에 층·대출·지목·용도·도로 접함·건물명 등 없으면 표시하지 않음. 내부 공유/권한 마스킹을 유지, 외부 비공개 원본 조회 금지. 출처는 실제 own/team/공개 agency 기준(내 매물이라는 허위 표시 금지). 새 매칭은 기존 개별 대기/미확인 상태 기준 주황 #C2410C / #EA580C 및 '새 매칭 N건' (실제 개수, 추정 금지); 회색 매칭 수와 혼동 금지. 시안 하단의 월세 원룸·매매 상가·매매 토지 선택 버튼은 목업 데이터 예시일 뿐이다. 실제 화면에는 이 버튼·선택 상태·샘플 데이터를 추가하지 않고 실제 고객의 dealType/roomType/buildingKind 및 매칭 매물 자체의 유형·거래종류와 존재하는 필드로 표시를 분기한다(세 예시 외 기존 지원 유형도 유지). 고객 상세 하단 조건/매칭 카드 등 읽기 화면의 금액 값(매매가·보증금·월세·관리비 등)은 카드의 우측 기준선에 맞춰 정렬한다. 내부 formatDepositRent 및 외부 공개 DTO의 금액 의미와 전체 숫자·범위·단위를 보존한다. 320/430px 모두 긴 금액 자체는 한 줄로 표시하며 줄바꿈·말줄임·잘림·가로 스크롤 금지. 금액에 우선 폭을 배정하고 다른 요소(타입 블록 주변 정보·출처·제외 버튼 등)를 재배치하거나 금액 행을 카드 전체 폭으로 확보하고 여백/글자 크기를 가독성 범위에서 조절한다. 금액을 줄이거나 숨기는 방식 금지. 기존 상세 전용 variant 안에서만 적용하며 필터 입력·미리보기 모달·다른 화면은 변경하지 않는다.
4. 로직 보존: groupedMatchesForCustomer, splitNewMatches, useMatchSeen/reconcile/markSeen, markMatchSeen(미리보기 열람에서만), useMatchExcludes/handleExclude/undoPair, useMatchAmountFilter/applyFilterAndEndDefault, useExternalMatches/useNetworkCardController, verifyCard, availableIds, scrollMatch/match/extAlert 및 match-property-/ext-match- 앵커, 신규→일반 이동, 접근 철회 안내, 모달 제목/버튼/제외·undo/채팅 문의 유지. SwipeRevealRow 기본 수정 없이 로컬 클리핑/터치 격리, 투명 여백 제거. StickyActionBar의 이 고객으로 방문 일정 만들기 링크와 safe-area 유지.

**④ 변경 금지 및 승인 경계:** 시안3의 ✓/△/✕ 판정, 시안4 탭/필터/섹션 재배치, 신규 데이터 필드/API/DB·도로 접함·DTO 공개 범위 확대, 공유/완료 노출 정책 변경, 기존 타인 비공유 매칭 정책 변경은 별도 사용자 승인 필요. 시안 목업의 가짜 이름/값/JS 상태 로직 복사 금지. 공통 PageHeader/SwipeRevealRow/ShareCategoryTabs/StickyActionBar/AppShell/전역 CSS/CustomerTouchPhoneBlock/공통 포맷터의 기존 동작 수정 금지. API·RLS/redaction/withApiErrorLog·마이그레이션·site.ts·기능 게이트·.env* 금지. 목록/매물/일정/채팅/미리보기 기본 UI 영향 금지. 코드 작성 전 Next 로컬 docs/01-app/01-getting-started/11-css.md 및 필요한 관련 가이드 확인.

**⑤ 완료·검증 기준:** Claude가 승인된 DESIGN-2 구현 및 필요한 테스트 작성, Codex가 직접 diff/호출부 검토, npm run test:unit, npm run lint, npm run build, E2E 검증. 320/430px에서 서로 다른 실제 데이터 구조의 테스트 fixture(월세 원룸·매매 상가·매매 토지 및 기존 기타 지원 유형)를 각각 상세 조회하여 유형별 조건·매칭 필드 분기와 값 미입력/0 보존, 샘플 선택 버튼·가짜 값 미노출 확인. 조건 카드와 모든 매칭 섹션(알림/신규/내부/외부)의 금액은 우측 정렬 및 긴 보증금·월세·매매가·범위·관리비(0 포함) 전체 문자열이 한 줄로 보이는지 검증: DOM 텍스트, 실제 렌더링 폭/높이·카드 경계, 우측 정렬 및 줄바꿈/말줄임/클리핑/겹침·가로 스크롤 없음 확인과 두 폭의 스크린샷 비교(공개 DTO에 없는 값은 생략). 긴 이름/지역, 빈 번호, 공유 on/off/foreign/완료, 신규/일반/내부/외부 카드, 가로 overflow 없음, 실제 번호 텍스트 tel href·44px·키보드 포커스/터치 시 다른 이벤트 없음 및 하단 safe-area 스크린샷 대조. 상세 신규 테스트 + customer-preferred-location, customer-list-design, alert-match-dismiss, alert-own-match-side, alert-site-match, site-share-match-privacy(기존 정책 불일치 별도 확인), alert-cross-device-sync, alert-team-share-badge/dismiss, team-share-visible/toggle, team-member-edit-hide, empty-account, schedule-create 및 schedule-navi. 실제 신규→열람 전 유지→열람 후 해제, 제외/undo, 필터 조정, scrollMatch/외부 확인, 수정/삭제/복구/공유 권한과 개인정보 마스킹 회귀 확인. 격리 DB/테스트 계정 확인 및 승인 전 실 DB E2E 금지; 실행 후 npm run cleanup:e2e-users 및 npm run cleanup:test-data 필수. 미검증 명시. Codex 완료 확인 후에만 사용자 승인에 따른 커밋/푸시.
## DESIGN-1-FIX — 고객 목록 입주희망 날짜 잘림 수정 (구현 완료 6c7ea76 · 날짜·전화 배치 020af3c)

**① 작업 개요:** /customers 목록 카드의 긴 입주희망 기간이 등록일·등록자 영역 때문에 말줄임되는 문제를 해결한다.
등록일·등록자를 독립된 하단 우측 줄로 옮기고 입주희망 날짜 전체를 표시한다. DESIGN-2와 독립된 후속 작업이며 현재 DESIGN-2 구현이 끝난 뒤 별도 승인 범위로 순차 진행한다.

**② 대상 파일:** src/components/CustomerListCard.tsx (variant="list" 분기만), e2e/customer-list-design.spec.ts (회귀 검증 추가), e2e/helpers.ts (insertCustomer에 기간 fixture 옵션이 필요한 경우만). 직접 호출부 src/app/customers/page.tsx는 variant="list" 및 right 공유 칩을 전달함을 확인했으며 수정하지 않는다. src/lib/format.ts의 getCustomerMoveInLabel/formatMoveInRange는 표시값 확인용으로만 읽는다.

**③ 변경 로직:** 현재 list 분기의 하단 flex에서 왼쪽 preferredLabel/moveInLabel과 오른쪽 shrink-0 전화·customer-card-meta 열이 폭을 경쟁하며 moveInLabel에 truncate가 적용되어 있다. 기존 선호지역과 전화 영역의 배치를 유지하되 moveInLabel은 그 아래 독립된 전체 폭 줄로 배치하고 truncate/nowrap/overflow-hidden 없이 필요한 경우 자연 줄바꿈을 허용한다. 이어서 showMeta 조건의 customer-card-meta를 article 하단 독립 줄에 우측 정렬한다. saved/listSharer, 구분점, 나/공유자 표시 조건 및 showSavedDate 동작 유지; 메타가 없으면 빈 줄을 만들지 않는다. 전화의 44px hit area, tel href, aria-label, stopPropagation 및 전화번호 미입력 표시, 상단 공유 칩과 매칭 배지 위치를 유지한다. 토지 등 moveInLabel 없는 경우 빈 날짜 줄을 만들지 않는다. 카드 높이는 콘텐츠에 맞추어 증가 가능. e2e/helpers.ts의 insertCustomer는 현재 단일 날짜를 고정하므로 필요한 경우 선택적 moveInFrom/moveInTo를 추가하고 기존 호출의 기본값은 그대로 보존하며 moveInSingle 및 moveInDate를 일관되게 설정한다.

**④ 금지:** DESIGN-2 구현/파일, CustomerListCard 기본 variant(일정 및 MatchListPanel 호출), 공통 CSS·공유 권한·알림/매칭·날짜 포맷·API/DB/마이그레이션·.env* 변경 금지. 기존 testid(customer-card-meta, customer-card-conditions, customer-card-preferred, customer-card-room-type, customer-card-budget, customer-card-new, customer-card-match-count), list-customer-${id}, 카드 클릭/Enter/스와이프 유지. 날짜 축약이나 글자 크기를 과도하게 줄여 해결하지 않는다. 구현 전 Next 로컬 docs/01-app/01-getting-started/11-css.md 확인.

**⑤ 완료 검증:** Claude는 해당 JSX 및 관련 테스트 코드만 수정하고 보고한다. Codex가 diff/호출부, npm run test:unit, npm run lint, npm run build 및 e2e/customer-list-design.spec.ts를 검증한다. 320/430px에서 2026-12-29~2026-12-31 등 긴 범위의 실제 포맷 결과가 끝까지 렌더링되고 메타가 날짜 아래 별도 행인지 DOM 텍스트뿐 아니라 bounding box/scrollWidth 및 스크린샷으로 확인한다. 본인(나)/팀원(긴 공유자 이름), 전화 있음/없음, 날짜 없음(토지), 단일 날짜, 완료 카드, 팀공유 칩 노출 케이스에서 겹침·가로 스크롤·잘림 없이 전화/공유 버튼 배치와 기존 testid·동작이 유지되는지 확인한다. 실제 DB E2E는 승인된 격리 DB/테스트 계정에서만 실행하며 실행 후 npm run cleanup:e2e-users 및 npm run cleanup:test-data 필수; 불가 시 mock/격리 렌더 검증과 실제 DB 미검증을 명시한다. 현재 구현·검증 미실행이며 DESIGN-2 완료 확인 후 실행 승인 필요. Claude 명령: 승인합니다. PLAN.md의 DESIGN-1-FIX만 진행해 주세요. 완료 검증은 Codex가 맡습니다.


## DESIGN-3-BADGE — 고객 목록·상세 미확인 뱃지 반짝임 (구현 완료 97048f3 · 간격 조정 ae02fd1)

**① 작업 개요:** DESIGN-2/DESIGN-1-FIX는 사용자 보고상 커밋 6c7ea76으로 푸시 완료(로컬 HEAD 일치). 재작업하지 않는다.
고객 목록의 '새 매칭 N건'과 '신규 팀공유' 이름표 및 고객 상세의 기존 '새 매칭'/신규 팀공유 표시만 실제 미확인 상태에서 은은하게 강조한다. 테두리·읽음 정책은 그대로 유지한다.

**② 정확한 대상 파일 및 확인한 호출부:**
- 수정: src/components/CustomerListCard.tsx (variant="list"의 customer-card-new만), src/components/SiteShareUi.tsx (TeamShareChip의 tone="label" 중 신규 상태만), src/components/CustomerDetailMatchCard.tsx (CardShell의 기존 isNew 표시만).
- 생성: src/components/CustomerUnseenBadge.module.css (위 세 컴포넌트만 import하는 로컬 애니메이션). globals.css 수정 없이 구현한다.
- 필요 시 수정: src/app/customers/[id]/page.tsx (팀공유 미확인 표시가 외부 상태 갱신에도 즉시 반영되도록 기존 subscribeTeamAlerts/getTeamAlertsSnapshot을 useSyncExternalStore로 구독하는 표시 갱신만 허용; 기존 구독으로 충분하면 수정하지 않는다).
- 확인 완료한 호출 경로(원칙상 읽기 전용): src/app/customers/page.tsx → CustomerListCard variant="list", ListShareChips variant="label" 및 teamNew=isShareUnseen("customers", c.id); src/app/customers/[id]/page.tsx → ListShareChips variant="label", MatchingPropertiesSection variant="customer-detail", NetworkMatchList variant="customer-detail". src/components/ListShareChips.tsx는 TeamShareChip에 tone="label", isNew=teamNew 전달(이 label 호출은 고객 목록/상세뿐). src/components/MatchListPanel.tsx는 실제 isMatchUnseen으로 계산한 matchNew를 상세 카드에 전달하고 기존 알림 상태를 구독한다. src/components/NetworkMatchSection.tsx는 external.fresh 그룹에서만 freshGroup → isNew 전달하며 src/hooks/useExternalMatches.ts의 fresh는 기존 일치 signature의 entry.unseen과 alertUnseen 합집합에서만 나온다.
- src/lib/teamAlerts.ts는 getListCardAlertBadges와 listCardFrameClass를 제공하고 src/hooks/useListCardAlertBadges.ts는 기존 미확인 내부/외부 매칭 뱃지를 구독한다. src/components/ListCardAlertBadges.tsx는 기본 카드 공통 뱃지이며 DESIGN-1 목록 variant와 DESIGN-2 상세 customCard는 해당 렌더를 쓰지 않으므로 수정 금지. src/components/PropertyListCard.tsx, NaviListCard.tsx의 기본 동작도 유지.
- 테스트: e2e/customer-list-design.spec.ts, e2e/customer-detail-design.spec.ts, e2e/alert-match-dismiss.spec.ts에 관련 검증 추가 또는 신규 e2e/customer-unseen-badge.spec.ts로 집중(기존 공유 회귀 e2e/alert-team-share-badge.spec.ts, e2e/alert-team-share-dismiss.spec.ts는 그대로 실행). 필요 시 e2e/helpers.ts의 fixture 옵션만 추가, 기본값 변경 금지.

**③ 구현 로직:**
1. CustomerListCard의 기존 hasNew = !done && newMatchTotal > 0 분기 안 customer-card-new span에만 로컬 효과 클래스 적용. newMatchTotal 계산, 실제 useListCardAlertBadges 상태 및 회색 customer-card-match-count 분기 보존. 현재 list variant는 listCardFrameClass가 아닌 자체 정적 주황 테두리(hasNew)를 쓰며 공유 이름표는 자체 파란 테두리를 쓴다. 기존 프레임을 새로 연결하거나 테두리 효과를 변경하지 않는다.
2. TeamShareChip tone="label"에서 기존 isNew && shared && !done 조건에서만 효과 적용. 완료 카드의 표시 전용 span, 일반 공유 on/off, 다른 tone 및 협업공유 버튼은 정적 유지. 기존 isNew 문구/분기, aria-pressed, locked 안내, disabled 및 이벤트 전파 차단 유지. 기존 고객 목록 openCustomer가 markShareSeen 후 상세 진입하므로 이 경로에서 상세 신규 공유 표시가 사라지는 것이 정상이며, 강제로 유지하지 않는다.
3. CustomerDetailMatchCard CardShell의 기존 isNew '새 매칭' 문구 자체만(필요 시 inline-block span으로 감싸되 행 높이/배치 유지) 효과 적용. 내부의 isMatchUnseen 및 외부 freshGroup에서 온 실제 상태만 사용; 일반 그룹 제목/카드 전체/회색 뱃지에는 적용하지 않는다. 매칭 확인은 기존 미리보기 열람 시점에서만 처리하며 효과는 상태가 해제되면 즉시 없어져야 한다.
4. 로컬 CSS Module의 keyframes로 뱃지 내부의 미세한 밝기 변화 또는 은은한 광택을 약 3~4초 주기로 반복(첫 2.5초 테두리 효과와 경쟁하지 않도록 지연 또는 완만한 구간 사용). 글자 대비 유지, 강한 점멸/투명화/크기 변경/레이아웃 이동/외부 큰 glow 금지; 두 뱃지가 동시에 표시되어도 과도하지 않게 한다. prefers-reduced-motion: reduce에서 animation: none으로 기존 정적 색상·테두리 유지. 가짜 상태, 신규 타이머/저장/알림 로직 불필요.

**④ 금지 및 승인 경계:** 이 단계는 고객 목록·상세 표시 전용이다. teamAlerts.ts, useListCardAlertBadges.ts, ListCardAlertBadges.tsx 기본 렌더, 기존 listCardFrameClass/alert stage/테두리 색·우선순위, globals.css, 매칭/읽음/외부 알림·공유 권한·정책·API/DB/환경/기능 게이트 변경 금지. 다른 화면/상세 모달 기본 variant 변경 금지. 전역 CSS 키프레임 추가는 이번 승인 범위에 포함하지 않으며 정말 필요하면 별도 승인받는다. 기존 testid/ID, 텍스트, 320/430px 배치, 버튼/전화/스와이프/잠금 안내 유지. 구현 전 Next 로컬 node_modules/next/dist/docs/01-app/01-getting-started/11-css.md 확인.

**⑤ 완료 검증:** Claude는 승인받은 DESIGN-3-BADGE 범위 구현 및 관련 테스트 작성 후 보고; Codex가 diff/호출부 검토, npm run test:unit, npm run lint, npm run build 및 대상 E2E를 수행한다. 320/430px에서 실제 fixture 기반 미확인 매칭 단독/신규 공유 단독/동시/일반·완료 카드와 상세 내부·외부 신규/확인된 매칭을 확인한다. 정상 motion에서 대상 요소에 animationName/실행 애니메이션이 있는지, reducedMotion="reduce"에서 animationName이 none이고 기존 정적 뱃지가 보이는지 확인; 일반 회색 매칭 수·기존 공유 on/off·협업공유·다른 화면에는 신규 효과가 없어야 한다. 목록 scrollShare만으로 공유 미확인이 해제되지 않고 카드 열기 후 해제되는 기존 동작, 상세 진입만으로 매칭 미확인이 해제되지 않고 실제 미리보기 열람 시 해제되는 기존 동작, 실제 알림 변경 시 효과 해제를 검증한다. 직접 상세 진입 시 실제 미확인 공유 표시가 존재하는 경우만 강조한다. 기존 testid, 카드 테두리 스타일, 긴 이름표/동시 뱃지 겹침·가로 overflow 없음 및 전화 hit area/스와이프/공유 잠금 안내를 DOM·bounding box·스크린샷으로 검증한다. 기존 alert-match-dismiss, alert-team-share-badge/dismiss, customer-list-design/customer-detail-design 회귀를 확인한다. 실제 DB E2E는 승인된 격리 DB/테스트 계정 확인 후만 실행, 실행 후 npm run cleanup:e2e-users 및 npm run cleanup:test-data 필수; 불가 시 격리 렌더/mock 결과와 실제 DB 미검증을 명시한다. 현재 PLAN 갱신만 완료, 구현·검증 미실행. 사용자 승인 후 Claude 명령: 승인합니다. PLAN.md의 DESIGN-3-BADGE만 진행해 주세요. 완료 검증은 Codex가 맡습니다.

## DESIGN-3-FIX — 고객 목록 전화 위치·미확인 뱃지 반짝임 간격 (구현·푸시 완료: ae02fd1, 배치 정정은 DESIGN-3-FIX3)

**① 작업 개요:** DESIGN-3-BADGE는 사용자 보고 기준 커밋 `97048f3` 푸시 완료. 기존 단계는 재작업하지 않는다.
고객 목록 전화 버튼을 카드 오른쪽 아래 등록일·등록자 바로 위로 이동하고, 미확인 뱃지 반짝임 주기를 3.6초에서 2.6초로 단축한다. 사용자는 이 소단계 구현 → Codex 재검증 → 통과 시 커밋·푸시까지 이미 승인했다.

**② 정확한 수정 대상:** `src/components/CustomerListCard.tsx` (variant="list"만), `src/components/CustomerUnseenBadge.module.css`, `e2e/customer-list-design.spec.ts` (기존 전화/메타 검증 강화), `e2e/alert-match-dismiss.spec.ts` (뱃지 주기·reduced-motion 검증 추가). 테스트 데이터 옵션이 필요한 경우에만 `e2e/helpers.ts`의 insertCustomer에 선택 옵션 추가(기존 기본값 유지). 확인만: `src/app/customers/page.tsx`의 variant="list" 및 renderCard → SwipeRevealRow, `src/components/SwipeRevealRow.tsx`의 isInteractiveTarget, `src/app/customers/[id]/page.tsx` → `src/components/CustomerBrief.tsx`의 variant="detail" (별도 전화 UI이므로 위치 변경하지 않음), `src/components/SiteShareUi.tsx` 및 `src/components/CustomerDetailMatchCard.tsx`의 CSS Module 사용부.

**③ 파일별 변경 로직:**
- CustomerListCard: 기존 선호지역 행 오른쪽 전화 래퍼를 제거하고, 선호지역·입주희망을 왼쪽 콘텐츠에, 전화 링크(또는 전화번호 미입력) 및 customer-card-meta를 오른쪽 하단 세로 열에 배치한다. 전화 요소 바로 아래 메타가 오도록 우측 정렬하고 중간에 다른 콘텐츠를 끼우지 않는다. 320px에서 오른쪽 열은 필요한 폭만 배정하고 긴 등록자명은 기존 truncate 유지, 입주희망 날짜는 줄임표·잘림 없이 자연스럽게 줄바꿈하도록 min-w-0 및 필요 시 break-words 등을 사용한다. 콘텐츠 높이는 자동 증가하게 하고 빈 선호지역·입주희망·메타 줄을 만들지 않는다. 기존 saved/listSharer/showMeta/showSavedDate, 완료 카드 스타일, 공유/매칭 칩, 포커스 링, 44×44px hit area(h-11 w-11), toTelHref, aria-label, stopPropagation, 실제 a 태그 및 미입력 표시 유지. SwipeRevealRow의 a/button 등 상호작용 대상 제외 동작과 카드 본문 tap/Enter를 보존한다.
- CustomerUnseenBadge.module.css: `.shine::after`의 `animation: unseen-sheen 3.6s ease-in-out 1.2s infinite;`를 `2.6s` 주기로만 조정한다. 초기 지연 1.2s, keyframes, 색·밝기, 적용 조건, pointer-events, prefers-reduced-motion의 animation:none 및 display:none 유지. 기존 목록과 상세의 실제 미확인 뱃지에만 동일 주기가 적용된다.
- 테스트: 고객 목록의 기존 메타가 전화보다 아래라는 검사만으로는 이전 배치도 통과하므로, 전화/메타의 바로 인접한 세로 배치·오른쪽 정렬·날짜 비잘림 및 44px를 320/430px에서 명시적으로 검증한다. 애니메이션은 실제 대상의 `::after` computed style을 검사(2.6s, delay 1.2s, reduced-motion에서 none/display:none)하고 확인 후 효과 소멸을 유지한다.

**④ 금지:** 상세 전화 UI, 기본 CustomerListCard variant(일정·매칭), SwipeRevealRow, 기존 testid/ID, 상단 칩·테두리·미확인 판정/해제 정책, 공통 CSS, API/DB/마이그레이션/권한/.env* 변경 금지. 이전 DESIGN-1-FIX의 날짜 전체 표시 조건 유지. 구현 전 Next 로컬 `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md` 확인. 현재 단계에서 다른 디자인 개선 금지.

**⑤ 완료 검증:** Claude는 지정 구현·필요 테스트 코드 작성 및 보고만 맡고 Codex가 diff/호출부, `npm run test:unit`, `npm run lint`, `npm run build`, 고객 목록/상세 디자인 및 alert-match-dismiss, alert-team-share-badge/dismiss 관련 회귀를 검증한다. 320/430px의 긴 입주희망 날짜 범위, 긴 팀 등록자명, 내 카드/팀 카드, 전화 유무, 입주희망/메타 없음, 완료 카드에서 bounding box·scrollWidth·스크린샷으로 전화 우측 정렬/메타 바로 위·44×44px·날짜 전체 표시·겹침/가로 overflow 없음 확인. 전화 클릭은 tel 동작만 수행하고 카드 열기/스와이프를 일으키지 않으며 카드 본문 tap/Enter 및 스와이프와 공유 칩은 기존대로 동작해야 한다(실제 외부 통화 발신 없이 검증). 일반/완료/확인된 뱃지는 정적이고 정상 motion의 미확인 뱃지는 2.6s, reduced-motion에서는 비활성인지 확인. DB E2E는 승인된 격리 DB/테스트 계정에서만 실행하고 실행 후 `npm run cleanup:e2e-users`, `npm run cleanup:test-data` 필수. 불가하면 격리 렌더링 검증 및 실제 DB/실기기 미검증 명시. 검증 통과 시 승인된 커밋·푸시 진행; 현재는 PLAN 갱신만 완료, 구현 및 검증 미실행.

**Claude 구현 명령:** 승인합니다. PLAN.md의 DESIGN-3-FIX만 진행해 주세요. 완료 검증은 Codex가 맡습니다.

## DESIGN-3-FIX2 — 고객 목록 하단 전체 폭 메타·입주희망 복원 (구현·푸시 완료: 75b2521, 사용자 보고; 전화 전용 행은 DESIGN-3-FIX3에서 폐기)

**① 작업 개요:** 사용자 보고 기준 DESIGN-3-FIX 커밋 `ae02fd1` 푸시 완료(로컬 HEAD 일치). 2.6초 뱃지 효과는 유지하고 전화 배치만 정정한다.
실제 list variant의 하단 `flex ... gap-2` 안에서 왼쪽 `flex-1` 선호지역/입주희망과 오른쪽 `shrink-0` 전화/메타 열이 경쟁하며, 메타의 `max-w-[9.5rem]` 폭까지 왼쪽에서 차감된다. 기존 테스트는 전화 아래 위치·우측 끝만 검사해 이 회귀를 놓쳤고, 320/430px fixture도 단일 날짜였다. DESIGN-1-FIX처럼 메타를 하단 독립 전체 폭 행으로 복원한다.

**② 정확한 파일:** `src/components/CustomerListCard.tsx` (variant="list"만), `e2e/customer-list-design.spec.ts`, `e2e/helpers.ts` (insertCustomer의 기간 fixture 선택 옵션 및 필요 시 등록자 fixture만). 읽기 전용 확인: `src/app/customers/page.tsx` (variant="list", right, renderCard), `src/components/AppShell.tsx` (430px 최대 폭), `src/lib/format.ts` (getCustomerMoveInLabel → formatMoveInRange → shortDate). 구현 전 `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md` 확인.

**③ 파일별 변경 로직:**
- CustomerListCard: 기존 조건/금액 행 아래 선호지역 및 입주희망을 전체 폭 `min-w-0 w-full` 콘텐츠로, 그 다음 전화 링크 또는 전화번호 미입력 표시를 독립 전체 폭 행의 오른쪽 끝으로, 마지막에 `showMeta` 조건부 `customer-card-meta`를 article의 직접 하위 전체 폭 `w-full min-w-0 flex justify-end` 행으로 둔다. 즉 `선호지역 | 입주희망(전체 폭) | [오른쪽 전화] | [오른쪽 등록일 · 등록자]` 순서의 세로 배치이며 전화 전용 행은 날짜 아래·메타 바로 위에 위치한다. 전화 행을 날짜와 공유하거나 절대 배치로 겹치지 않는다. 메타 `max-w-[9.5rem]` 제거, 등록일/구분자는 shrink-0, 등록자는 min-w-0 truncate로 전체 폭에서 최대한 표시한다. 일반 메타는 한 줄; 지나치게 긴 등록자명만 기존 말줄임 허용. 날짜는 기존 13px·원문 포맷 유지, nowrap/truncate/고정 높이/overflow-hidden 금지, 좁으면 자연 줄바꿈 허용. 320px에서는 좌우 페이지 16px 및 카드 12px+테두리씩 제외 시 약 262px, 430px에서는 약 372px 확보 예상(실측 필요). 430px의 지정 기간은 한 줄, 320px도 한 줄 우선이나 실제 글꼴 폭이 부족하면 잘림 없는 자연 줄바꿈을 허용한다. 입주희망을 한 줄로 강제하려고 글씨를 축소하거나 날짜를 축약하지 않는다. 빈 선호지역/입주희망/메타 행은 만들지 않고 기존 전화 미입력 표시는 유지한다.
- e2e/helpers.ts: insertCustomer에 선택적 moveInFrom/moveInTo를 추가하고 제공된 기간에 맞춰 moveInSingle/moveInDate를 일관되게 구성한다. 기존 호출 기본값(2026-12-01 단일 날짜)은 유지. 필요 시 팀 등록자 긴 이름 fixture 옵션을 추가하되 기존 기본값 및 권한 정책 유지.
- e2e/customer-list-design.spec.ts: 기존 같은 오른쪽 열이라는 주석/검사를 전체 폭 독립 메타 행 검사로 변경한다. 320/430px fixture를 `2026-12-29`~`2026-12-31`로 지정하여 `2026년 12월 29일 ~ 2026년 12월 31일` 전체 텍스트를 확인한다. 날짜에 기존 testid가 없으므로 정확한 텍스트 locator 또는 list variant에 전용 testid(`customer-card-move-in`) 추가 가능. 단순 우측 끝 비교로 끝내지 말고 article 콘텐츠 폭(좌우 border/padding 제외)과 메타 및 날짜의 bounding box를 비교(오차 1~2px), 메타가 직접 하위 마지막 행이고 날짜/전화/메타 순서로 수직 비겹침하며 전화와 메타 간격이 0~12px 미만인지 확인한다. computed style/Range.getClientRects의 줄 위치 및 scrollWidth/clientWidth, 각 텍스트의 실제 렌더 영역과 스크린샷으로 잘림·겹침 없음을 검증한다. 430px는 한 줄 필수, 320px는 한 줄이 가능한 경우 한 줄, 불가한 경우 글자 전체가 자연 줄바꿈되어 표시되는지 검사한다. 44×44px 전화 hit area 및 tel/aria-label 유지, 전화 미입력·토지(입주희망 없음)·짧은/긴 등록자·내 카드/팀 카드·완료 카드와 메타 없음은 가능한 격리 렌더 fixture 포함하여 검증한다.

**④ 금지:** 기존 DESIGN-3-FIX 뱃지 CSS/애니메이션, 기본 variant·상세 카드, 상단 매칭/공유 칩, saved/listSharer/showMeta/showSavedDate 조건, 전화 href/stopPropagation/접근성/포커스, SwipeRevealRow와 카드 tap/Enter, 기존 testid, 공통 레이아웃/CSS, 날짜 포맷, API/DB·마이그레이션·권한·.env* 변경 금지. 이번에는 다른 UI 개선 및 커밋/푸시 승인까지 포함하지 않는다.

**⑤ 완료 검증:** Claude는 승인 후 지정 파일 구현 및 관련 테스트 작성만 맡아 보고한다. Codex가 실제 diff와 호출부, `npm run test:unit`, `npm run lint`, `npm run build`, 고객 목록 관련 E2E 및 320/430px 화면을 검증한다. 카드/페이지 가로 overflow 0, 날짜/전화/메타 비겹침, 메타 전체 폭·한 줄·우측 정렬, 전화 바로 위 우측 정렬, 430px 지정 기간 한 줄 및 320px 무잘림(실제 줄 수 보고), 전화/본문 탭·Enter/스와이프 회귀 없음이 통과 기준. 실제 전화 발신 없이 검사. DB E2E는 승인된 격리 DB/테스트 계정만 사용하고 실행 후 `npm run cleanup:e2e-users`, `npm run cleanup:test-data` 필수. 불가 시 격리 렌더 검증 및 실제 DB/실기기 미검증 명시. 현재는 계획만 갱신, 구현 및 완료 검증 미실행.

**이전 단계 기록:** HEAD 75b2521 확인. 아래 DESIGN-3-FIX3가 배치 및 E2E 완료 기준, 승인 범위를 대체한다. FIX2 재실행 금지.

## DESIGN-3-FIX3 — 고객 목록 날짜·전화 같은 줄 (구현 완료 ad2788e·020af3c)

**① 작업 개요:** DESIGN-1-FIX 기준 배치(`6c7ea76`)를 복원하되 전화 버튼만 선호지역 오른쪽에서 입주희망 줄 오른쪽으로 내린다. 현재 HEAD `75b2521`의 전화 전용 별도 행은 폐기한다.
목표: `[선호지역 전체 폭 한 줄] / [입주희망 날짜 왼쪽 + 전화 오른쪽 같은 줄] / [등록일 · 등록자 전체 폭 우측 정렬]`. 기존 2.6초 미확인 뱃지 효과 및 나머지 디자인은 유지한다.

**② 수정 대상:** `src/components/CustomerListCard.tsx` (variant="list"만), `e2e/customer-list-design.spec.ts`. 읽기 전용 확인: `src/app/customers/page.tsx`의 list 호출 및 renderCard, `e2e/helpers.ts`의 insertCustomer(이미 moveInFrom/moveInTo 지원, 기존 fixture 재사용), `src/lib/format.ts`의 getCustomerMoveInLabel, `src/components/AppShell.tsx`의 max-w-[430px]. 구현 전 `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md` 확인.

**③ 파일별 변경:**
- CustomerListCard: 현재 `mt-1 w-full min-w-0` 안에 선호지역과 날짜가 세로 배치되고 그 다음 전화 전용 `flex w-full justify-end` 행이 존재함을 확인했다. 선호지역은 조건부 전체 폭 행으로 유지(기존 truncate/title/15px), 전화와 폭을 경쟁하지 않는다. 날짜와 기존 전화 링크 또는 미입력 문구를 같은 `flex w-full min-w-0 items-center gap-2` 행으로 묶는다(items-end도 허용). 날짜는 `min-w-0 flex-1 break-words`와 기존 13px 서식, 전화는 `shrink-0 ml-auto` 및 h-11 w-11 유지. 날짜 자체의 기존 mt-0.5는 필요 시 행으로 옮겨 정렬을 맞춘다. 전화 전용 행을 중복 생성하지 않는다. 날짜가 없는 경우 전화만 오른쪽에 두되 빈 날짜 행은 만들지 않는다. 메타는 article 직속 마지막 전체 폭 행으로 두고 기존 `w-full min-w-0 flex justify-end`, saved shrink-0, listSharer min-w-0 truncate 유지. 불필요한 세로 여백이나 고정 높이 추가 금지. 430px에서 지정 기간을 한 줄로 목표로 하되 불가하면 실제 폭/줄 수를 보고하며 무잘림 자연 줄바꿈, 320px도 무잘림을 보장한다. 폰트 축소·날짜 압축·nowrap·truncate로 한 줄 강제 금지.
- e2e/customer-list-design.spec.ts: 320/430px 기존 범위 fixture(`2026-12-29`~`2026-12-31`)와 전체 문구 `2026년 12월 29일 ~ 2026년 12월 31일` 유지. 기존 `moveInBox.y + moveInBox.height <= phone.y + 1` 검사와 날짜→전화→메타 세로 분리 주석을 폐기. 대신 선호지역은 article 콘텐츠 폭과 일치(좌우 padding/border 제외 ±2px), 선호지역 하단이 날짜·전화 행 상단 이하, 날짜 왼쪽/전화 오른쪽(날짜 box 오른쪽 <= 전화 box 왼쪽 + 1px), 같은 행에서 y축 영역이 겹치고 세로 중심 또는 하단이 2px 이내 정렬되는지 검증한다. 전화 오른쪽 끝은 콘텐츠 오른쪽 끝과 일치(±2px). 메타는 날짜와 전화 양쪽의 하단 이후에 위치하고 전화 아래 간격 0~12px(오차 1px), 전체 콘텐츠 폭·우측 정렬 검증. 날짜의 Range.getClientRects 줄 수와 scrollWidth/clientWidth, scrollHeight/clientHeight, 스크린샷으로 잘림/겹침 없음 확인. 430px 한 줄 목표(실측 불가 시 이유와 줄 수 보고, 자연 줄바꿈 허용), 320px 자연 줄바꿈 허용. 44×44px 이상 전화, tel/aria-label, 페이지 및 카드 가로 overflow 없음과 기존 메타·필터 검증 유지. 날짜 없음(토지), 전화 없음, 긴 선호지역/등록자, 완료 카드 등 가능한 격리 렌더 fixture로 보완 검증한다.

**④ 금지:** 다른 variant나 상세 화면, 상단 매칭/공유 칩, 미확인 뱃지 CSS/알림 로직, SwipeRevealRow, saved/listSharer/showMeta/showSavedDate 조건, 기존 testid/ID(현재 customer-card-move-in 포함), 날짜 포맷, 전화 href/stopPropagation/접근성, API/DB/마이그레이션/권한/.env* 및 공통 레이아웃 변경 금지. 이전 커밋 전체 revert 금지. 사용자 승인 범위는 이 단계 구현→Codex 검증→통과 시 커밋·푸시까지이며 재승인 요구하지 않는다.

**⑤ 완료 검증:** Claude는 지정 파일 구현 및 테스트 코드 수정 후 보고한다. Codex가 diff/호출부 검수, `npm run test:unit`, `npm run lint`, `npm run build`, 고객 목록 E2E 및 320/430px 실측/스크린샷 검증을 수행한다. 위 새 배치·무잘림·44px·메타 전체 폭·전화 클릭의 카드 열림/스와이프 전파 방지 및 본문 tap/Enter 회귀 없음이 완료 기준(실제 전화 발신 금지). DB E2E는 승인된 격리 DB/테스트 계정에서만 실행하고 실행 후 `npm run cleanup:e2e-users`, `npm run cleanup:test-data` 필수. 불가하면 격리 렌더 및 실제 DB/실기기 미검증을 명시한다. 검증 통과 후 승인된 커밋·푸시 진행. 현재 계획만 갱신, 구현·검증 미실시.

**Claude 구현 명령:** 승인합니다. PLAN.md의 DESIGN-3-FIX3만 진행해 주세요. 완료 검증은 Codex가 맡습니다. 검증 통과 시 커밋·푸시까지 승인되었습니다.

## DESIGN-2-FIX — 고객 상세 상단 승인 시안 1 복원 (구현 완료 5ab71cb)

**① 작업 개요:** 기준 HEAD 020af3c(푸시 완료는 사용자 보고). 6c7ea76에서 구현된 고객 상세 상단을 승인된 시안 1 및 첨부 화면과 일치시킨다.
시안 우선 원칙: docs/design-preview/customer-detail-draft.html의 render() vi===1, contact(c,"block"), fl(), hero() 및 해당 CSS를 실제 화면 기준으로 삼는다. 기존 추가 요구는 금액 우측 정렬뿐이며, 이전 DESIGN-2의 상단 연락처/아이콘 관련 상충 지시는 이 단계로 정정한다. 시안 2/3의 한 줄 연락처나 임의 재디자인 금지.

**② 정확한 대상 파일:** src/components/CustomerBrief.tsx (variant="detail" && !matchPartnerPreview 분기만, 필요 시 이름표용 ReactNode prop 추가), src/app/customers/[id]/page.tsx (읽기 화면의 이름표 배치 및 표시용 매칭 수), e2e/customer-detail-design.spec.ts (기존 검증 보강). 금액 표시 전용 함수가 필요하면 src/lib/customerDetailFormat.ts 및 src/lib/customerDetailFormat.test.ts 추가. 읽기 전용 기준/호출부: docs/design-preview/customer-detail-draft.html, src/components/PhoneLink.tsx(PhoneLink, PhoneHandsetIcon), src/components/ListShareChips.tsx(variant="label"), src/components/SiteShareUi.tsx, src/lib/format.ts(getCustomerBudgetLabel/getCustomerBudgetLinesCompact), src/components/CustomerListCard.tsx(이름표 참고), src/app/schedules/new/page.tsx, src/app/schedules/[id]/page.tsx, src/components/MatchListPanel.tsx(기본 CustomerBrief 사용), e2e/helpers.ts(insertCustomer). 구현 전 node_modules/next/dist/docs/01-app/01-getting-started/11-css.md 확인.

**③ 시안 대비 확인된 차이 및 복원 로직:**
- 고객명: 현재 justify-between flex-wrap으로 번호와 한 줄 배치, 고객 역할 뱃지 없음. 시안 1의 첫 흰 카드 안에 이름을 좌측 큰 글씨(20px bold 기준)로 단독 상단 행에 두고 바로 옆 흰색 작은 테두리 [고객] 뱃지(11px). 긴 이름은 자연 줄바꿈, 이름 미입력 fallback 유지.
- 전화: 현재 showIcon={false}, 작은 shrink-0 번호 링크와 안내 없음. 이름 행 아래 카드 안쪽 전체 폭(100%)의 청록 테두리·흰 배경·둥근 12px 링크, 중앙 정렬된 PhoneHandsetIcon(20px)+굵은 번호(19px 기준), 시안의 최소 48px 높이(절대 44px 미만 금지), .tel.block 스타일 복원. PhoneLink로 실제 tel href/stopPropagation 유지, 이름 및 카드 전체를 링크로 만들지 않는다. 번호 아래 중앙 12px 회색 안내 "번호를 누르면 바로 전화" 표시. 번호가 없으면 비링크 "전화번호 미입력" 및 안내 숨김.
- 이름표: 현재 page.tsx의 별도 mb-2 flex justify-end 공유 행만 존재하며 매칭 수가 없다. 첫 카드 윗선 중앙을 가로지르는 .straddle(좌우 12px, top -11px, 높이 22px 기준) 배치로 이동. 왼쪽 회색 테두리 "매칭 N", 오른쪽 기존 ListShareChips variant="label"(켜짐 체크+청록, 꺼짐 흰색) 전달. 기존 별도 공유 행 제거하고 카드 상단 여백 확보. 매칭 수는 현재 표시 가능한 실제 split.fresh/split.own 및 표시 허용된 external.fresh/external.items의 고유 ID 기준(내부/외부 구분, 신규 중복 및 제외 항목 중복 금지; alertExtra는 실제 별도 표시되는 경우만 포함), 조회 미완료/실패 시 임의 0/부분합 단정 금지. 새 매칭 읽음/반짝임 정책 및 기존 섹션은 변경하지 않는다. showTeamShare, shareRights.canToggleShare, isForeign, shareBusy, 완료/demo/팀원 2명 이상 조건, teamNew, 잠금 경고, 토글 핸들러와 rollback/재조회 모두 그대로 사용. 시안의 두 공유 이름표는 노출 자격이 있을 때만 표시.
- 거래종류/금액: 현재 동일 연락처 카드 내부의 진한 거래종류 단독 칩 + 별도 룸타입 텍스트 + 회색 "금액" 행. 시안 1처럼 연락처 카드와 간격 12px의 별도 흰 조건 카드 상단에 옅은 거래별 배경/글자색의 한 개 "월세 · 원룸" 칩(전세/매매 및 실제 displayRoomType 동일 원칙), 우측에 큰 굵은 금액(24px 기준, 예시 1000 / 70). "금액"이라는 별도 라벨/회색 금액 박스 제거. 월세는 보증금 / 월세, 전세·매매는 해당 금액만 시안처럼 표시하되 기존 실제 단위·범위·0·단일값·미입력·legacy budget 의미 보존(기존 포맷 결과와 대조, 공통 포맷 변경 금지). 긴 금액은 전체 폭 별도 행으로 확보해 우측 정렬 및 한 줄 전체 표시, 칩/폰트/여백 조절로 겹침 방지. 기존 customer-brief-meta 및 customer-brief-amount를 조건 카드 내에 유지하고 나머지 선호지역/지목/방/입주희망/조건 칩/메모의 값·순서·조건은 그대로 유지. 연락처 카드 및 조건 카드의 radius 14px, 흰 배경, 옅은 테두리/그림자와 기존 상세 배경 유지. 화면 캡처의 샘플 값을 하드코딩하지 않는다.

**④ 변경 금지:** CustomerBrief default/matchPartnerPreview, CustomerTouchPhoneBlock, 고객 목록/매물/일정/매칭 카드 자체, 기존 공유 권한·미확인·제외·필터·매칭 기준·PII 차단, 공통 CSS/컴포넌트·포맷터, API/DB/마이그레이션/.env* 변경 금지. 기존 customer-detail-name, customer-brief-meta/amount/preferred/movein/land-category 및 기존 모든 testid 유지(필요한 상세 전용 testid만 추가). PageHeader titlePlacement="below", 수정/삭제/복구 및 StickyActionBar 유지.

**⑤ 완료 검증:** Claude는 위 범위 구현 및 필요한 테스트 코드 작성 후 보고. Codex가 실제 diff/호출부 검수, npm run test:unit, npm run lint, npm run build 및 customer-detail-design, customer-preferred-location, alert-match-dismiss, alert-team-share-badge/dismiss, customer-list-design 관련 회귀 확인. 320/430px 실측 및 스크린샷을 반드시 시안 1과 직접 비교(이름/역할 같은 행, 전화 행 완전 아래·카드 내부 폭과 일치 ±2px, 아이콘·안내 포함, 이름표 윗선과 교차·좌우 정렬, 별도 조건 카드와 칩/우측 금액, 시안 2의 한 줄 연락처가 아닌지 확인). 기존 amount.locator("p").nth(1) 가정은 새 구조의 금액값 전용 locator로 강화, 기존 testid는 삭제 금지. 긴 이름/금액 및 범위, 월세 원룸/전세/매매 상가·토지, 번호 없음, 공유 on/off/미노출/잠금/신규, 매칭 수 0/실제 양수/로딩·실패에서 겹침·잘림·가로 overflow 없음, 숫자 전체 한 줄, tel href 및 44px 이상(목표 48px), 키보드 접근, 공유 타깃 독립 동작 검증. 실제 전화 발신 금지. DB E2E는 승인된 격리 DB/테스트 계정 확인 후 실행하고 npm run cleanup:e2e-users 및 npm run cleanup:test-data 필수. 불가 시 격리 렌더와 실제 DB/실기기 미검증 명시. 사용자 승인 범위는 DESIGN-2-FIX 구현 → Codex 검증 → 통과 시 커밋·푸시까지이며 재승인 불필요. 현재 계획 갱신만 완료, 구현·검증 미실행.

**Claude 구현 명령:** 승인합니다. PLAN.md의 DESIGN-2-FIX만 진행해 주세요. 완료 검증은 Codex가 맡습니다. 검증 통과 시 커밋·푸시까지 승인되었습니다.

## DESIGN-2-FIX2 — 고객 상세 조건 카드 금액 박스·밀도 개선 및 입주희망 한 줄 (구현 완료 766b23c·a946fd8 · 후속 정렬 변경)

**① 작업 개요:** 직전 DESIGN-2-FIX는 HEAD `5ab71cb` 확인(푸시 완료는 사용자 보고). 미구현 입주희망 개선과 금액 분리·조건 카드 밀도 개선을 이 단계 하나로 통합한다.
거래종류·유형 칩만 첫 줄에 남기고 바로 아래에 다른 하단 정보 행과 같은 금액 박스를 배치한다. 정보값·표시 조건은 보존하고 320/430px에서 잘림 없이 읽을 수 있게 한다. 이전 DESIGN-2-FIX의 금액 배치 요구와 충돌하는 부분은 이 단계가 우선한다.

**② 정확한 대상 파일:** `src/components/CustomerBrief.tsx`, `e2e/customer-detail-design.spec.ts`만 수정. 읽기 전용 확인: `src/app/customers/[id]/page.tsx`(variant="detail" 호출), `src/components/AppShell.tsx`, `src/components/CustomerPreferredLocationBlock.tsx`(공용 선호지역 내용), `src/lib/customerDetailFormat.ts`(detailBudgetText), `src/lib/format.ts`(getCustomerBudgetLinesCompact/getCustomerMoveInLabel), `e2e/helpers.ts`(insertCustomer는 월세 1000/50 고정, moveInFrom/moveInTo 지원). 구현 전 `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md` 확인.

**③ 파일별 변경:**
- CustomerBrief의 `variant === "detail" && !matchPartnerPreview` 조건 카드만 수정한다. customer-brief-meta 안의 칩 행에는 현재 dealTint 및 거래종류·displayRoomType 칩만 남긴다. 바로 아래 별도의 customer-brief-amount 행을 만들고 rowClass와 동일한 rounded-xl/bg-[#F8FAFC]/px-3/py-1.5를 사용한다. 월세는 왼쪽 [보증금 + 값], 오른쪽 [월세 + 값], 전세/매매는 동일 구조의 왼쪽 [보증금 또는 매매가 + 값]만 표시한다. 각 그룹은 작은 12px labelClass와 기존 큰 금액 text-[clamp(17px,5.6vw,24px)]/font-extrabold/leading-tight/tracking-tight/text-gray-900을 나란히 items-baseline 또는 items-end로 하단 정렬한다. 월세 그룹은 ml-auto 등으로 행 내부 오른쪽 끝에 붙이며 외부 행은 flex-wrap, min-w-0, max-w-full 및 충분한 줄바꿈을 허용한다. 긴 그룹은 필요 시 다음 줄로 이동하되 월세 오른쪽 정렬과 그룹 내 라벨/값 하단 정렬 유지; 금액 자체도 필요한 경우 자연 줄바꿈/긴 토큰 분리로 전체 표시한다. truncate/line-clamp/overflow-hidden/고정 폭·높이로 숨기지 않는다.
- 금액 데이터: detailBudgetText는 getCustomerBudgetLinesCompact의 각 행 접두 라벨을 제거하고 " / "로 결합하는 함수이므로 결합 문자열을 다시 분할하지 말고 getCustomerBudgetLinesCompact의 개별 행을 직접 활용한다(접두 라벨 제거 방식 동일). 거래종류로 라벨을 결정하되 기존 금액 단위·범위·단일값·명시적 0은 그대로 보존한다. 실제 monthlyRent가 null/undefined이면 compact가 기본 0을 생성하더라도 월세 그룹을 생략한다(명시적 0은 표시). deposit이 없으면 기존 legacy budget 원문 기반 fallback(기존 접두 라벨 제거 포함)을 한 값으로 보존하고 임의 분할/새 금액 생성 금지; fallback도 없으면 기존 "-" 의미를 라벨 없이 표시한다. 미입력 수치를 0으로 오인하지 않는다. 기존 포맷터 자체는 변경하지 않는다. 기존 detailBudgetText import가 불필요해지면 제거한다.
- 밀도: detail 조건 카드 p-4→p-3, space-y-3→space-y-1.5(12→6px), meta space-y-2→space-y-1.5(8→6px), detail rowClass 및 선호지역 감싸는 박스의 min-h-[44px] 제거(자동 높이, 필요 시 최소 36px), py-2→py-1.5(8→6px), gap-3→gap-2(12→8px); 메모 px-3.5/py-3→px-3/py-1.5, 메모 라벨과 값 간격 mt-1→mt-0.5. 조건 칩 래퍼 gap-1.5→gap-1, 필요한 경우 detail 전용 chip padding만 py-1.5로 줄인다(공용 StatusChip 기본 스타일 변경 금지). 글자 가독성·박스 배경·순서·표시 조건 유지. 44px 터치 높이는 정보 박스에 강제하지 않으며 전화 버튼의 기존 48px 및 연락처 카드/상단 이름표/카드 간격은 그대로 둔다.
- 입주희망: detail rowClass의 새 밀도 적용 후 375px 미만은 라벨 위/값 아래 전체 폭·12px, gap-1, 375px 이상은 라벨 좌/값 우·13px(실측으로 전환폭 조정 가능). 값 굵기/색상/우측 정렬, getCustomerMoveInLabel(customer) || "-" 및 토지 제외 유지. 중복/충돌 클래스 없이 320/430px에서 원문 날짜 자체 한 줄 필수. 극단적으로 좁은 폭에선 자연 줄바꿈 허용. nowrap/잘림으로 문제를 숨기지 않는다.
- customer-detail-design.spec.ts: 기존 320/430px 반복 테스트의 insertCustomer에 moveInFrom: "2026-12-29", moveInTo: "2026-12-31" 지정. 금액 행의 기존 amount.locator("p").first() 우측 정렬 가정 제거. 칩이 금액 박스 바깥 위에 존재하고 금액 박스에 보증금·월세 라벨 및 기존 fixture의 정확한 compact 값이 표시되는지 검증한다. 라벨/값 그룹을 안정된 locator(필요 시 상세 전용 testid 추가)로 찾아 보증금 그룹 왼쪽, 월세 그룹 오른쪽(박스 내부 padding 기준 ±2px), 그룹 안 라벨/값 하단 정렬, 같은 줄일 때 서로 겹치지 않음, 줄바꿈 때도 오른쪽 정렬 유지 및 텍스트 전체 노출 검사. 전화 버튼과 기존 페이지 overflow 검사 보존. customer-brief-movein 두 번째 p의 정확한 "2026년 12월 29일 ~ 2026년 12월 31일" 문구 확인 및 실제 텍스트 Range.getClientRects() 줄 위치 한 줄 검사(요소 폭만으로 판단 금지), 행/값/카드 경계 내 모든 텍스트 rect 포함, scrollWidth <= clientWidth, 라벨 겹침 없음, 320px 값 전체 폭/430px 좌우 배치 검증. 박스 간격·패딩·자동 높이는 computed style/실측 및 스크린샷으로 확인한다.

**④ 변경 금지:** default/matchPartnerPreview, CustomerTouchPhoneBlock, 연락처 카드 및 [고객] 뱃지 위치, 고객 목록/매물/일정/매칭 카드, 공용 StatusChip 기본값 및 CustomerPreferredLocationBlock, 공통 CSS/포맷터, 기존 모든 testid(customer-brief-meta/amount/preferred/movein/land-category 등), 기존 공유·매칭·권한·PII 차단, API/DB/마이그레이션/.env* 및 다른 DESIGN 단계 변경 금지. customer-brief-amount는 새 금액 박스에 유지한다. 실제 전화 발신 금지.

**⑤ 완료 검증:** Claude는 지정 파일 구현·테스트 코드 작성 후 보고하고 Codex가 diff/호출부 검수, npm run test:unit, npm run lint, npm run build, customer-detail-design 및 관련 customer-preferred-location/customer-list-design 회귀 확인을 담당한다. 320/430px 실측/스크린샷으로 칩 독립 행, 금액 박스 스타일·라벨 하단 정렬·월세 오른쪽 정렬·기존 크기, 6px 간격/6px 수직 패딩, 날짜 원문 한 줄, 기존 전화 버튼 높이, 페이지/박스 내 잘림·겹침·가로 overflow 0 확인. 추가 격리 렌더로 월세/전세/매매, 긴 범위, 명시적 0, 월세 미입력, legacy budget/전부 미입력, 단일 날짜/미입력/비입주/토지 제외, 극단 폭(예: 240px) 자연 줄바꿈 검증. 승인된 격리 DB/테스트 계정에서만 DB E2E 실행 후 npm run cleanup:e2e-users 및 npm run cleanup:test-data 필수; 불가 시 격리 렌더와 미검증 범위 명시. 사용자 승인 완료: DESIGN-2-FIX2 구현 → Codex 검증 → 검증 통과 시 커밋·푸시까지 재승인 불필요. 이 중계 요청에서는 계획만 갱신하며 구현·검증·커밋·푸시는 미실행.

**Claude 구현 명령:** 승인합니다. PLAN.md의 DESIGN-2-FIX2만 진행해 주세요. 완료 검증은 Codex가 맡습니다. 검증 통과 시 커밋·푸시까지 승인되었습니다.

## DESIGN-2-FIX3 — 고객 상세 날짜 가독성·금액 좌측 정렬·고객명 뱃지 (구현 완료 c638665 · 후속 조정 1830c7c~2d2f96d)
**① 개요 / ② 대상:** HEAD a946fd8 확인(푸시 완료는 사용자 보고). DESIGN-2-FIX2의 해당 표시 요구를 본 단계로 정정한다. 수정은 `src/components/CustomerBrief.tsx`의 `variant === "detail" && !matchPartnerPreview` 분기와 `e2e/customer-detail-design.spec.ts` 두 파일만. 읽기 전용 확인: `src/app/customers/[id]/page.tsx`(호출부), `src/components/AppShell.tsx`, `src/app/globals.css`, `src/lib/customerDetailFormat.ts`(그룹 순서), `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md`.
**③ 변경 / ④ 금지:** 입주희망 값은 기본 13px, min-[340px] 14px, 라벨 위/값 아래 기본 및 min-[414px] 좌우 배치로 조정한다. 실제 유효 폭은 min(viewport,430)−32(AppShell 및 상세 main의 순 패딩)−24(조건 카드)−24(행)=320/340/414/430에서 240/260/334/350px; 좌우 배치 시 라벨 약 48px+gap 8px를 빼면 414/430에서 278/294px. 최대 날짜 원문(29자: 한글 6, 숫자 16, 공백 6, 물결 1)은 한글 1em·숫자 0.6em·공백 0.3em·물결 0.7em 가정 시 약 18.1em=235.3px(13px)/253.4px(14px), tracking-tight 적용 전 추정치. 실제 로드된 폰트와 폴백 실측으로 여유 검증 후 필요 시 14px/좌우 전환 폭만 상향 조정(320px 13px, 430px 14px 목표), 원문 한 줄 및 전체 노출 우선. nowrap/잘림으로 숨기지 않으며 극소 폭 자연 줄바꿈 허용. 금액 박스 justify-center→justify-start, 기존 gap·flex-wrap·items-baseline·작은 라벨/큰 값 유지, 보증금 다음 월세 및 모든 줄 왼쪽 정렬. 선호지역은 사용자 추가 승인 범위로 상세 전용 렌더를 사용해 입주희망과 같은 톤의 [라벨 왼쪽 | 값 오른쪽] 박스로 변경한다. preferredLocationRows의 구별 행과 동 텍스트·구분자·표시 조건을 보존하고 각 값 행은 오른쪽 정렬, 긴 값은 자연 줄바꿈한다. 공용 CustomerPreferredLocationBlock은 수정하지 않고 customer-brief-preferred 및 amount→preferred→movein 상대 순서를 유지한다. 이름 앞 뱃지만 고객→고객명, 기존 flex-wrap 유지하며 320px 짧은 이름은 같은 줄, 긴 이름은 겹침 없이 자연 줄바꿈. default/CustomerTouchPhoneBlock/매칭·목록·일정·공통 CSS/포맷터/API/DB/.env*/기존 testid/전화 버튼 및 기존 권한·PII 정책·금액 내용 변경 금지.
**⑤ 검증:** 현재 미커밋 구현 확인: CustomerBrief.tsx의 상세 선호지역 전용 박스 및 e2e의 뱃지 앞 위치·computed font size·320/340/414/430px 반복 검사가 이미 구현되어 있다(테스트 통과를 의미하지 않음). 남은 검증 보완: 선호지역 박스의 라벨 왼쪽·값 오른쪽 정렬(박스 내부 좌우 패딩 기준 실측 및 text-align), 여러 구의 개별 행과 좁은 폭 긴 동 목록 자연 줄바꿈/비겹침/전체 노출, amount→preferred→movein 상대 순서, 기존 customer-preferred-location.spec.ts 상세·목록 호환을 확인한다. e2e 제목/주석 및 중앙 정렬 식을 좌측 정렬로 수정(박스 content 왼쪽 x±2px에 각 줄 첫 그룹, 같은 줄은 순서/간격·비겹침, 라벨/값 하단 정렬 유지; 긴 범위로 실제 랩 검증). 해당 getByText("고객", { exact: true })→고객명으로 정정하고 이름 영역에 한정해 뱃지 앞 위치, 320px 김민수 같은 줄 및 긴 이름 랩/경계 검증. 320/340/413/414/430px(전환 조정 시 경계 재검사) computed font size·라벨/값 배치, 정확한 날짜 원문 Range.getClientRects() 한 줄 및 모든 rect가 행/카드 안에 위치, 스크롤·겹침·잘림 없음 및 스크린샷 확인. 기존 전화/페이지 overflow 검증 유지(실제 발신 금지). Codex가 diff/호출부, npm run test:unit, npm run lint, npm run build, customer-detail-design 및 관련 회귀를 검증; 승인된 격리 DB/계정에서만 E2E 실행 후 npm run cleanup:e2e-users 및 npm run cleanup:test-data 필수, 불가 시 격리 렌더 및 미검증 명시. 구현·검증·통과 시 커밋까지 사용자 승인 완료(이번에는 계획 갱신만, 푸시 추가 승인으로 간주하지 않음).
**Claude 구현 명령:** 승인합니다. PLAN.md의 DESIGN-2-FIX3만 진행해 주세요. 미커밋 구현을 유지하고 사용자 승인된 선호지역 박스 및 남은 테스트 조건만 보완해 주세요. 완료 검증은 Codex가 맡습니다. 검증 통과 시 커밋까지 승인되었습니다(푸시는 별도 승인).

## DESIGN-4-FILTER — 리스트 거래종류 필터 (고객 목록 구현 완료 ccb1397 · 매물 확장은 선택 사항)

**① 작업 개요:** 고객 목록의 기존 공유 필터(전체/협업공유/팀공유/비공유) 앞에 매매·전세·월세 거래종류 선택을 추가하여 공유 상태 및 검색과 결합한다. 실제 소스상 정확히 '전체' 탭이 있는 화면은 /customers(CustomerShareFilter)이며 /properties는 공유중/비공유 탭(ShareCategoryTabs)과 검색 오른쪽 모두/협업공유/팀공유 메뉴(ShareFilterControl)로 다르다. 둘 다 dealType을 갖지만 기본안은 요청 표현에 맞는 고객 목록 우선, 매물 목록은 함께 적용할지 승인 후 확정. 선행 DESIGN-2-FIX3 검증·커밋 완료 후 착수.

**② 정확한 대상 파일(기본안):**
- 수정: `src/app/customers/page.tsx`, `e2e/helpers.ts`(insertCustomer에 선택적 dealType 인자, 기존 월세 기본값 유지).
- 생성: `src/components/DealTypeFilter.tsx`, `src/hooks/useDealTypeFilter.ts`, `src/lib/listDealFilter.ts`, `src/lib/listDealFilter.test.ts`, `e2e/list-deal-filter.spec.ts`.
- 매물 동시 적용 승인 시에만 `src/app/properties/page.tsx` 및 위 테스트/fixture 범위를 확장. 읽기 전용 호출부·기준: `src/app/customers/CustomerShareFilter.tsx`, `src/hooks/useShareTab.ts`, `src/lib/networkShare.ts`(countByCustomerShareView/countByShareView, splitByCustomerShareView/splitByShareView, planScrollReveal), `src/lib/types.ts`(DealType, Customer, ListedProperty), `src/components/ListScrollShareTarget.tsx`, `src/components/ShareCategoryTabs.tsx`, `src/components/ShareFilterControl.tsx`, `src/lib/duplicateEntity.ts`(buildPropertyListEntries), `e2e/customer-list-design.spec.ts`, `e2e/alert-team-share-dismiss.spec.ts`. 구현 전 Next 로컬 문서 `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/use-search-params.md`, `use-router.md`(동일 폴더), `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md` 확인.

**③ 변경 로직:**
- DealTypeFilter: '거래종류' 접근성 그룹 안에 전체 거래/매매/전세/월세 단일 선택 칩 또는 4분할 세그먼트 비교. 기본안은 기존 고객 공유 필터와 유사한 활성색·aria-pressed·건수 표시 칩, 320px에서 자연 랩 허용, 기존 '전체'와 구별되는 '전체 거래' 초기화 선택. 기본 위치는 고객 검색 바로 아래·기존 전체 공유 탭 바로 앞의 독립 행; 매물까지 승인되면 공유중/비공유 탭 바로 위에 같은 행. 한 행에 공유/거래 축을 섞지 않는다. 기존 공유 UI나 카드를 재설계하지 않는다.
- listDealFilter: 기존 DealType(매매/전세/월세) 정확 일치, URL 값은 dealType=sale|jeonse|monthly로 매핑(없음/잘못된 값은 전체 거래, 초기화 시 삭제), 미입력/legacy 값은 전체에서만 표시. 원본 ID 중복 제거 후 거래 종류별 건수 계산. useDealTypeFilter는 useShareTab.ts 패턴대로 URLSearchParams 복사 및 router.replace(scroll:false) 사용, shareTab/shareDetail/구 shareFilter/scrollShare 등 나머지 값 유지; 공유 변경 시에도 dealType 보존. URL 직접 진입/새로고침 시 복원. 기존 Suspense 유지.
- 고객 page: actions.view에서 거래종류를 먼저 거른 후 기존 countByCustomerShareView와 splitByCustomerShareView 적용, 검색은 기존 matchesQuery와 AND. 공유 카운트는 선택 거래종류 기준 검색 전 원본 건수, 거래 카운트는 선택 공유 상태 기준 검색 전 원본 건수(전체 거래 포함); 협업+팀 중복 허용 등 기존 공유 분류 유지. 계약완료의 기존 노출·정렬 유지, 계약완료 구역 건수는 실제 필터 결과. 거래종류 필터가 없는 기본 상태는 기존 결과와 동일. useCustomerMatchCounts 및 실제 액션은 기존 전체 view 유지. 헤더 등록 총건수 유지.
- 매물 동시 승인 시 동일 거래 필터를 countByShareView와 splitByShareView 앞에 적용하고 buildPropertyListEntries 호출 전에 거래종류 제한(묶음에 다른 거래종류 원본이 섞이지 않도록), 기존 그룹/공유 구분과 원본 기준 건수 유지. 고객/매물 각 URL 독립.
- 알림 scrollShare로 대상이 가려지면 해당 대상당 한 번만 거래종류 제한 해제(필요 시), 기존 공유 탭 이동/검색 해제와 함께 노출. URL 동시 replace로 쿼리를 덮어쓰지 않도록 동일 최신 파라미터에 필요한 변경을 합쳐 한 번 갱신; 대상이 없거나 이미 보이면 변경하지 않으며 이후 사용자 선택을 반복 초기화하지 않는다. 기존 ListScrollShareTarget의 스크롤/읽음 정책 유지(공용 컴포넌트 변경 없이 페이지와 신규 훅에서 조율).
- 빈 상태: 로딩/실패/실제 등록 없음/검색 결과 없음 기존 우선순위를 유지하며 등록 데이터는 있지만 거래+공유 필터 결과가 없으면 '선택한 조건에 해당하는 고객/매물이 없습니다.' 및 거래종류 초기화 선택으로 복귀 가능. 등록 없음 안내를 잘못 표시하지 않는다.

**④ 금지:** DESIGN-2-FIX3 미커밋 파일과 기타 작업 중 파일 변경 금지. 공유/계약완료/알림/권한·PII 정책, API/DB/마이그레이션/.env*, 매칭/일정/상세 및 공용 카드·공유 필터 구조, 기존 모든 testid·aria 라벨/카드 ID 변경 금지. 거래종류는 기존 로드된 데이터로 필터하며 추가 API 요청 금지. 승인되지 않은 화면은 수정하지 않는다.

**⑤ 검증:** 단위 테스트로 세 거래종류/전체/잘못된 URL/미입력, 중복 ID, 공유 조합·완료 포함 건수 검증. E2E fixture로 매매·전세·월세 및 공유/비공유·완료 데이터를 구성하여 각 거래 선택/초기화, 공유와 검색 AND, 카운트(검색 전), 빈 상태·로딩/오류 회귀, 새로고침/직접 URL 및 공유 쿼리 보존, scrollShare 대상 자동 노출과 이후 수동 필터 유지, 320/430px 칩 선택·포커스·겹침/overflow 없음 검증. 매물 승인 시 그룹 구성원·두 공유 탭/세부 메뉴 조합 추가. 기존 customer-list-design 및 alert-team-share-dismiss 관련 회귀 유지. Codex가 diff/호출부, npm run test:unit, npm run lint, npm run build, 관련 E2E 검증. 승인된 격리 DB/계정에서만 E2E 후 npm run cleanup:e2e-users 및 npm run cleanup:test-data 필수, 불가 시 격리 렌더 및 미검증 명시.
 
**착수 전 사용자 확인:** (1) 고객 목록만(기본안)/매물 목록만/둘 다? (2) 거래종류를 기존 공유 필터 바로 위 독립 행(기본안)으로 둘지, 동일 행 맨 왼쪽에 둘지? (3) 단일 선택+전체 거래 초기화(기본안) 또는 복수 선택(OR 조합)? 승인된 답에 따라 화면·위치·선택 로직 및 검증 범위를 확정한 뒤 DESIGN-4-FILTER만 구현 지시한다. 현재 미승인·미착수이며 커밋/푸시 추가 승인 없음.

## DESIGN-5-FOREIGN-EDIT — 고객 상세 팀원 수정 차단 및 재공유 시 재표시 (A안 구현 완료 b6f879f · 운영 038 미확인)

**① 개요:** 기준 HEAD 1d1864a 확인(푸시 완료는 사용자 보고). DESIGN-5B 디자인 그대로, 받은 고객의 수정/복구 진입만 차단하고 삭제 버튼·명칭·확인창·내 목록 숨김 동작을 유지한다. 소유자의 팀공유 OFF→ON 후에는 받은 사람의 숨김이 풀려 다시 표시되어야 한다(오프라인/빠른 토글 포함). 신규 숨기기/복원 UI 없음; 이전 질문 2·3 폐기. 구현→Codex 검증→통과 시 커밋·푸시 및 아래 신규 DB/서버 변경은 아직 승인 대기.

**② 대상 파일:** 상세 UI: `src/app/customers/[id]/page.tsx`. 재공유: `supabase/migrations/038_customer_team_share_generation.sql`(신규), `src/lib/storage.ts`, `src/lib/teamShareHides.ts`, `src/lib/userUiPrefs.ts`, `src/lib/serverUiPrefs.ts`, `src/lib/serverWorkspaceEntities.ts`, `src/lib/serverShareAlertScan.ts`, `src/lib/serverAlertDispatch.ts`, `src/app/api/alerts/dispatch/route.ts`(내부 메타 전달만, 요청/응답 계약 유지), `src/lib/userUiPrefs.test.ts`, `src/lib/serverShareAlertScan.test.ts`, 신규 `src/lib/teamShareHides.test.ts`. E2E: `e2e/helpers.ts`(insertCustomer shared 선택 인자, 기본 false), `e2e/team-member-edit-hide.spec.ts`(기존 매물 테스트 보존, 고객 시나리오 추가), `e2e/customer-detail-design.spec.ts`(필요한 회귀 보완). 읽기 전용 호출부: `src/app/customers/page.tsx`, `src/hooks/useShareTab.ts`, `src/lib/networkShare.ts`, `src/components/TeamAlertsSync.tsx`, `src/lib/teamAlerts.ts`, `src/components/EntityRealtimeSync.tsx`, `e2e/teamHelpers.ts`, `e2e/alert-team-share-badge.spec.ts`, `e2e/alert-team-share-dismiss.spec.ts`. 구현 전 관련 Next 로컬 가이드 확인.

**③ 현재 소스 조사 및 구현 로직:**
- deleteCustomer → hideForeignSharedRow: 타인 행이면 hideSharedEntity와 캐시 제거 후 return, 원본 soft delete/연결 일정 삭제 없음. teamShareHides의 HideState는 bucket별 ID 배열이며 realty_team_share_hides_v1:<uid> localStorage 및 profiles.ui_prefs.hides 동기화. ensureTeamShareHidesUser(null)는 메모리 초기화, 계정 변경은 해당 계정 저장소 load, 동일 계정은 유지(로그아웃이 영구 숨김 초기화는 아님). listActivePayloads는 성공한 본인/팀공유 조회 결과의 liveForeignIds로 pruneHiddenToLiveIds 실행, 숨김 ID 필터링. applyRealtimeEntityChange도 DELETE/삭제/접근 불가 시 unhideSharedEntity, 접근 가능한 행은 숨김 ID 검사; getCustomerById도 숨김 검사.
- 따라서 OFF 중 성공한 전체 조회 또는 접근 철회 이벤트를 실제로 관측하면 ON 후 다시 보일 수 있다. OFF를 관측하지 못한 오프라인/빠른 재ON은 같은 ID가 계속 숨김 상태라 안 보인다. 또한 userUiPrefs.mergeHides/mergeHideLists는 합집합이라 다른 기기/원격의 낡은 ID가 부활 가능. 서버 listForeignSharedRows는 같은 workspace_id, workspace_shared=true, deleted_at=null, 본인 제외(row.user_id 및 created_by)로 판단하며 숨김 세대 정보 없음. isShareUnseen은 unseenShare[tab]의 ID 포함 여부만 검사; TeamAlertsSync→syncShareIds는 보이는 foreign ID 기준 첫 seed는 알림 없음, 이후 새 ID 미확인, 사라진 ID 제거. 서버 computeSharePushCandidates도 shareSeeded/knownShare/숨김 ID 검사 및 기존 pairKey 발송 중복 방지. 일반 updated_at은 내용 수정에도 변하므로 재공유 판별용으로 사용 금지.
- 최소 확실한 해결: 고객 전용 서버 생성 공유 세대(예: workspace_share_generation bigint 또는 서버 생성 UUID)를 신규 038에서 마련. 기존 행은 기준 세대(예: 0)로 초기화하고 신규 공유 INSERT 및 최종 저장 상태 false→true 때만 세대 변경; 일반 내용 수정/ON→ON/협업공유 변경은 보존. 기존 완료/복구 guard 적용 후 확정된 상태 기준으로 동작, 기존 trigger/RPC와 충돌하지 않도록 격리 SQL 검증. 일반 클라이언트가 임의 세대 쓰지 못하게 서버에서 생성/보존. 접근권한 RLS 자체는 변경하지 않고 API 신설 불필요. 기존 행/ID만으로 과거에 놓친 OFF→ON을 소급 식별할 수 없으므로 기존 숨김은 기준 세대에 귀속, 배포 이후 재공유부터 보장.
- teamShareHides/userUiPrefs: 기존 고객 ID 배열 호환을 유지하되 고객별 숨긴 공유 세대를 JSON에 함께 저장(다음 세대에 숨김이 적용되지 않도록 비교). 동일 ID에 대해 이전 세대 숨김이 새 세대를 덮어쓰지 않도록 단조 증가 세대 기준 병합(정수 세대 권장), 오래된 ID 단독 값은 기준 세대 취급. 원격·로컬 합집합으로 옛 세대가 돌아와도 새 세대의 행을 숨기지 않도록 한다. 계정 격리/재시도/legacy 호환, 매물·일정 bucket 로직 보존. 실제 세대를 모르는 경우 숨김 시 저장된 authoritative 행을 확인하고 실패를 OFF/재공유로 오인하지 않는다. 서버 reader도 동일 판정 공유. PII 복제 금지.
- storage: RowMeta/baseSelectCols/asRealtimeRow에 고객 세대만 전달, hideForeignSharedRow에서 읽은 행의 세대로 숨김, listActivePayloads 및 상세(getCustomerById: 숨긴 캐시 때문에 새 세대 검증을 생략하지 않음), realtime의 고객 숨김 검사를 같은 세대 판정으로 통일. 접근권한/삭제 검사를 먼저 유지하고 실패 시 기존 캐시 유지; 매물/일정 숨김·매칭 풀 변경 금지. 저장 결과/캐시 전달에 필요한 경우 실제 고객 타입 정의/호출부 확인 후 메타만 추가, 매칭/PII 응답으로 무단 노출 금지.
- serverUiPrefs/serverWorkspaceEntities/serverShareAlertScan/serverAlertDispatch 및 기존 dispatch route: 저장된 고객 공유 세대를 목록 scan 및 즉시 dispatch 두 경로에 전달하고 세대 일치 숨김만 제외; 서버 검증된 행 사용, 외부 요청 값 신뢰 금지. 기존 첫 seed/최초 공유/known/unseen/읽음/Push pairKey 중복 방지 정책 유지. 재공유가 숨김으로 사라졌다가 보이는 경우 기존 syncShareIds 규칙대로 미확인 표시 가능; 재공유마다 OS Push 강제 발송은 요구 아님. 중복 알림/기존 첫 공유 알림 회귀 금지. 새 세대가 보이는 것과 알림은 별개이며 알림 dedup 때문에 목록 표시가 막혀서는 안 됨.
- 상세: isForeignTeamItem(customer.createdBy,myId)는 ID 미확인 시 false이므로 기존 useAuthUserId 기반 확인된 소유자만 수정/취소 표시, startEditing, ?restore=1, CustomerForm, onSubmit/confirmRestoreShare에 동일 소유권 가드. 소유자 확인 전 restoreStarted 소모 금지; 타인/권한 상실 시 편집·복구 초안/모달 정리, restore 쿼리 제거, 읽기 화면 유지. 본인 수정·취소/복구/삭제 및 공유 중 삭제 제한, foreign 기존 삭제 버튼과 confirmForeignTeamDelete/기존 확인 흐름 유지. 일반 고객 저장은 storage.upsertCustomer→planEntityWrite→writeEntityRow의 Supabase 직접 쓰기이며 저장소 012/013/028/029 정책상 일반 내용의 타인 편집을 완전히 차단하지 않음. 이번 UI 차단은 서버 편집 권한 강제 아님, RLS 변경은 별도 범위.
- 목록: useCustomerShareView/shareTab 및 countByCustomerShareView/splitByCustomerShareView는 보이는 캐시 기준. 필터 코드 수정 없이 재공유된 고객이 전체/팀 탭 및 해당 건수에 나타나고 비공유에는 나타나지 않는지 확인; 협업 탭은 기존 판정 유지. 기존 listShareRights 권한 및 매칭/일정/매물 유지.

**④ 금지/승인 경계:** A 확정은 구현 승인과 별개. 재공유 보장을 위한 신규 038 및 서버 알림/개인설정 JSON 변경은 별도 승인 필요(운영 DB 적용은 또 별도 승인). 기존 001~037 수정 금지, API 계약/권한/RLS 변경 금지, 비밀 파일 금지. DESIGN-5B 재작업, 숨기기/복원 UI, 타 엔티티 정책, 매칭풀/PII/공통 디자인 변경 금지. 구현·검증·커밋·푸시 승인 전 착수 금지.

**⑤ 완료 검증:** Codex diff/호출부, npm run test:unit/lint/build 및 승인된 격리 DB에서 038 검증(기존 행, 신규 공유, OFF→ON만 세대 증가, 일반 수정/ON→ON/완료/복구/원본 소유자·팀원 정책 회귀). E2E: createTeamPair로 소유자/수신자 분리, 고객 최초 공유 후 수신자 전체/팀 목록과 첫 공유 미확인 표시·읽음 확인, 상세 수정 버튼 0개/restore URL 차단, 기존 삭제 확인 취소 및 승인 후 내 목록만 사라짐·원본과 일정 유지, 소유자 일반 수정 후 여전히 숨김, OFF→ON 후 목록/상세 재표시 및 shareTab/건수·비공유 필터 확인, 빠른 OFF→ON 및 수신자 오프라인/새로고침/재로그인·다른 기기 오래된 숨김 병합에서도 재표시; 다시 삭제하면 현재 세대만 숨김. 기존 알림 seed/읽음/중복 Push 회귀, 320~430px 본인 수정/복구/삭제·헤더 및 기존 매물 수정·숨김 테스트 유지. 단위 테스트에 legacy ID, 오래된 세대 병합, 계정 분리, 조회 실패 및 서버 scan/즉시 경로 동일 판정 포함. 격리 DB E2E 후 cleanup:e2e-users 및 cleanup:test-data 필수; 불가 시 실제 미검증 명시(운영 DB 사용 금지).

**Claude 구현 명령(아래 범위 승인 후에만 실행):** 승인합니다. PLAN.md의 DESIGN-5-FOREIGN-EDIT만 진행해 주세요. A안과 재공유 세대 보완(신규 038 및 관련 서버/설정 동기화)을 적용하되 운영 DB 적용 및 RLS 변경은 하지 마세요. 완료 검증은 Codex가 맡습니다.
## DESIGN-5B — 고객 상세 금액 밀도·값 우측 정렬·헤더 디자인 (구현 완료 1d1864a)

**① 개요:** 고객 상세(/customers/[id]) 전용 금액 박스의 수직 여백을 줄이고 선호지역·방/화장실·지목·입주희망 값만 우측 정렬한다. 뒤로·고객 정보·수정·삭제를 한 줄에 배치하고 청록/하늘색/흰색 카드 계열의 가벼운 아웃라인 디자인으로 통일한다. 기준 HEAD 2d2f96d(푸시 완료는 사용자 보고). 구현→Codex 검증→통과 시 해당 변경의 커밋·푸시까지 사용자 승인 완료; DESIGN-5-FOREIGN-EDIT는 여전히 미구현·삭제 정책 결정 대기.

**② 수정할 정확한 파일:** `src/components/CustomerBrief.tsx`, `src/components/DetailHeaderButton.tsx`, `src/components/ui/PageHeader.tsx`, `src/app/customers/[id]/page.tsx`, `e2e/customer-detail-design.spec.ts`. 읽기 전용 회귀 확인: `e2e/customer-preferred-location.spec.ts`, `e2e/helpers.ts`(insertCustomer의 roomType/landCategory 활용), `src/app/properties/[id]/page.tsx`, `src/app/schedules/[id]/page.tsx`, `src/app/schedules/new/page.tsx`, `src/app/customers/new/page.tsx`, `src/app/properties/new/page.tsx`, `src/components/MatchListPanel.tsx`, `src/components/NetworkShareButton.tsx`, `src/components/SiteShareUi.tsx`, `src/lib/customerDetailFormat.ts`. 구현 전 Next 로컬 CSS 가이드 `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md` 확인.

**③ 파일별 구현:**
- CustomerBrief.tsx: variant === "detail" && !matchPartnerPreview 분기만 변경. customer-brief-amount의 py-1.5(6px씩) → py-1(4px씩), 큰 금액 leading-tight → leading-none(1.0), 라벨 leading-none도 적용하여 여백을 확실히 줄인다. text-[clamp(17px,5.6vw,24px)] 및 라벨 12px, 폰트 굵기, 내용, 단위, 그룹 gap-x-6/gap-y-0.5와 justify-start 유지. 보증금/월세 각 그룹은 왼쪽부터, 줄바꿈 시에도 왼쪽부터 시작. 한 줄 및 여러 줄에서 글자 잘림/겹침 없어야 한다.
- 선호지역은 현재 flex items-baseline justify-start, 값 div min-w-0 space-y-0.5 text-left. row를 justify-between으로, 값 div는 min-w-0 flex-1 space-y-0.5 text-right로 변경하여 각 구/동 행 끝을 내측 우측 패딩 12px에 맞춘다. 라벨은 기존 좌측 고정, 긴 동 목록 자연 줄바꿈/전체 표시. 방·화장실과 지목이 공유하는 rowClass의 justify-start → justify-between, valueClass text-left → text-right(필요하면 ml-auto 추가). 동일 구조인 지목도 우측 정렬 권장안으로 함께 적용. 조건별 박스 표시 여부/순서 및 글자 크기는 유지.
- 입주희망은 현재 flex-wrap justify-start 및 값 text-left. flex-wrap/기존 gap/라벨 유지, 값에 ml-auto min-w-0 max-w-full text-right를 적용하여 실제 폭이 충분하면 같은 행 오른쪽, 부족할 때만 다음 행 오른쪽. 필요 시 justify-between을 함께 적용하되 값에 강제 w-full 또는 flex-1을 주어 항상 줄바꿈/과도한 축소가 생기지 않도록 한다. 340/380/414px 기존 폰트 브레이크포인트와 날짜 전체 표시(긴 범위 날짜 한 줄), 포맷 유지.
- DetailHeaderButton.tsx: 현재 공통 min-h-[36px] rounded-xl border-2 bg-white px-2.5 text-[13px] font-bold, edit는 emerald-500/600, delete는 red-500/600. 선택적 variant="customerDetail"(기본 기존) 추가 권장; 클래스 충돌 방지를 위해 기본/전용 base·tone을 분기한다. 전용은 min-h-[36px] rounded-[12px] border bg-white px-2.5 text-[13px] font-semibold leading-none, 그림자는 없거나 아주 약하게. edit: border-[#0E7490] text-[#0E7490], hover/active bg-[#ECFEFF]; delete: border-red-300 text-red-600, hover/active bg-red-50; cancel: border-slate-300 text-slate-600, hover/active bg-slate-50. 기존 disabled/active/focus 접근성 및 문구 유지. 전용 버튼에 focus-visible 링과 offset 제공. 다른 tone 및 다른 화면 기본 스타일은 그대로.
- PageHeader.tsx: 현재 뒤로 Link/button은 문자 ←, h-11 w-11 rounded-xl bg-white text-lg text-gray-700 shadow-sm. 고객 전용 선택적 variant="customerDetail"(기본 기존) 추가, 두 backControl 분기에서만 동일한 전용 스타일과 aria-hidden SVG 좌측 화살표(20px, stroke currentColor, round cap/join)를 사용. 44×44px 터치 영역, rounded-[12px] border border-sky-200 bg-white text-[#0E7490], shadow-none 또는 shadow-sm, hover/active bg-[#E0F2FE], focus-visible 링. aria-label="뒤로"와 Link/onBack 동작 유지. 고객 전용 한 줄 헤더 배경은 기존 상세 본문 #E0F2FE→#F8FAFC와 어울리는 불투명 하늘/흰색 그라데이션, border-sky-100, 제목 기존 17px bold slate-900 또는 #0E7490, gap-2/액션 gap-1.5. 기존 공통 below는 fixed 뒤로/액션 행(44+12px 패딩 및 border)과 별도 제목 행, inline은 sticky 한 줄임을 확인. 고객 한정 titlePlacement="inline" 적용(이전 DESIGN-5의 한 줄 기본안), sticky 동작·data-alert-anchor·430px 폭·safe-area 유지; 전용 행은 44px+상하 6px+border 수준으로 유지하고 safe-area는 별도로 더하되 중복 여백 방지. 제목·버튼 줄바꿈/잘림 없이 편집 및 삭제 중 문구까지 320px에서 검증. 공간이 부족하면 전용 gap/padding만 소폭 조정, 뒤로 터치 크기 축소 금지.
- 고객 상세 page.tsx: 현재 titlePlacement="below", tone={editing ? "cancel" : "edit"} 및 !editing일 때 delete, backHref="/customers", CustomerBrief variant="detail" 사용. 이 호출부만 inline + customerDetail variant를 PageHeader 및 두 DetailHeaderButton에 전달. 매칭/공유 이름표(흰 배경·가벼운 테두리)와 색/톤 통일. 기존 클릭·삭제 확인·disabled·권한·편집/복구 로직 그대로. 이번 단계에서 팀원 수정/삭제 숨김은 구현하지 않는다.
- 공용 사용처 조사: 매물 상세/일정 상세는 PageHeader below 및 DetailHeaderButton edit/cancel/delete/share를 공유하며 고객/매물 신규 화면은 form, NetworkShareButton/SiteShareUi도 공용 버튼을 사용. PageHeader는 그 외 계정·관리자·네비·채팅·약관 등에서 사용. 선택적 variant 미지정 시 클래스/DOM/동작 기존과 동일해야 한다. CustomerBrief default는 일정 신규/상세, MatchListPanel에서 사용하므로 변경 금지.
- e2e/customer-detail-design.spec.ts: 320/340/379/380/413/414/430px 본 테스트의 선호지역 prefValues 반환 left → right(또는 둘 다), textAlign left/start → right/end, 라벨 바로 옆 8px 검사 → 값 우측 끝이 박스 우측 -12px(허용 3px) 검사. 실제 각 줄 Range.getClientRects()의 마지막 텍스트 끝도 우측 정렬 확인; 라벨 왼쪽 12px/라벨·값 비겹침/구별 행/긴 동 목록 및 박스 순서 검사 유지. 입주희망 좁은 폭의 아래 행 검사 및 넓은 폭의 같은 행 검사 유지, 넓은 폭 x 간격 <=16 검사를 제거하고 모든 폭에서 값의 오른쪽 끝 일치·textAlign right 및 날짜 rect 우측 끝 확인(경계 폭은 실제 가용 폭과 글자 폭에 따라 맞으면 같은 행, 아니면 다음 행). 320/390/430px 단일 날짜 테스트 제목·주석 '같은 줄 바로 옆'→'같은 줄 오른쪽', 마지막 <=16 검사도 우측 패딩 기준으로 변경. 날짜 줄 수/폰트 크기/overflow 검증 유지. 방·화장실은 기존 insertCustomer roomType="투룸"으로, 지목은 roomType="토지", landCategory="대"로 케이스 추가(공통 helper 수정 없이 가능); 각 라벨/값 우측 패딩 및 표시 조건 검증. 금액 computed padding 4px/line-height=font-size, 기존 clamp computed 크기와 그룹 정렬 회귀, 매매·전세·월세의 내용 보존 및 한/두 줄 케이스 확인(월세 E2E 외 거래는 격리 렌더로 보완 가능).
- 헤더 E2E: 기존 본 테스트 폭에서 뒤로·제목·수정·삭제 같은 줄(y 중심 차이 ≤2px), x 순서·비겹침·제목 잘림/페이지 overflow 없음, 뒤로 버튼 44×44px, 전용 border/색/radius 및 행 높이·safe-area 확인. 추가로 소유자 수정 화면/취소·삭제 중/뒤로 이동 동작과 sticky 스크롤/알림 anchor 회귀; 실제 삭제를 검증할 경우 테스트 fixture에서만 수행. 매물/일정 기본 클래스·below 배치는 diff와 격리 렌더 또는 관련 E2E로 확인.

**④ 금지 및 선행/묶음:** 금액 글자 크기·금액 포맷/그룹 좌측 정렬, 입주희망 폰트/날짜 내용, default/matchPartnerPreview/CustomerTouchPhoneBlock, 공용 CustomerPreferredLocationBlock, 매물·일정·목록·네비 및 공통 기본 디자인, 기존 testid/aria 라벨, 권한·공유·매칭·PII/API/storage/DB/마이그레이션/.env* 변경 금지. DESIGN-5-FOREIGN-EDIT 및 DESIGN-4-FILTER 착수 금지. 한 줄 헤더만 DESIGN-5B에 통합하여 먼저 끝내고, 삭제 여부가 정해지면 FOREIGN-EDIT에서 권한 차단만 구현(이미 적용된 한 줄 배치/스타일/검증을 재작업하지 않는다). 같은 page.tsx/e2e 파일이므로 병렬 구현 금지; 두 단계가 모두 승인된 상태라면 한 세션에서 순차 묶음 가능하나 현재는 삭제 결정으로 5B를 지연하지 않는 독립 실행 권장. 기존 FOREIGN-EDIT의 헤더 배치·버튼 색 유지·공용 파일 미수정 조건은 5B에서 승인된 전용 디자인 범위에 한해 이 항목으로 대체, 권한·삭제 관련 조건은 유지한다.

**⑤ 완료 검증:** Codex가 실제 diff/직접 호출부/위 기준 확인, npm run test:unit, npm run lint, npm run build, npx playwright test e2e/customer-detail-design.spec.ts e2e/customer-preferred-location.spec.ts 및 필요한 격리 렌더 회귀. 승인된 격리 DB/계정에서만 데이터 E2E를 실행하고 반드시 npm run cleanup:e2e-users 및 npm run cleanup:test-data; 실행 불가 시 미검증/대체 검증 명시. 통과 시 해당 변경만 커밋·푸시(기존 무관한 수정/미추적 파일 제외), 결과 기록. 승인된 구현 범위 재승인 불필요. 현재 단계는 계획만 갱신했으며 구현/검증/커밋/푸시 아직 실행하지 않음.

**Claude 구현 명령:** 승인합니다. PLAN.md의 DESIGN-5B만 진행해 주세요. DESIGN-5-FOREIGN-EDIT는 보류하고 완료 검증은 Codex가 맡습니다. 구현→검증→통과 시 커밋·푸시까지 승인되었습니다.

**남은 사용자 승인(FOREIGN-EDIT만 해당):** A안 확정, 재공유 보완용 신규 038/서버 변경 및 구현→Codex 검증→통과 시 커밋·푸시 승인 대기. DESIGN-5B는 1d1864a 푸시 완료(사용자 보고), 재작업 없음.

## DESIGN-6-PERMANENT-DELETE — 소유자 영구 삭제 및 삭제 경고 (구현 완료 d64dcc9·cca08ae · 039 동시성 검증 남음)

**① 개요:** 고객·매물·방문 일정의 소유자가 삭제를 명시적으로 확인하면 공유 해지 후 원본 행을 물리 삭제하고 앱/관리자 복구 대상에서는 제외하되 관리자 삭제 목록에는 최소 메타 기록을 남긴다. 타인 팀공유 항목은 DESIGN-5대로 내 목록 숨김만 수행한다.
'계약완료' 명칭, 자동 계약완료 및 완료된 활성 행의 명시적 계약 복구/수정은 그대로 유지한다. 계약완료와 삭제는 별개 상태다.

**② 정확한 대상 파일 및 현재 호출부 확인 결과**
- 구현: `src/lib/storage.ts`, `src/lib/networkShare.ts`(삭제 권한/계약복구 구분 필요한 부분만), `src/lib/teamActionGuard.ts`, 신규 `src/components/PermanentDeleteConfirmModal.tsx`(기존 `src/components/ui/Modal.tsx` 재사용), `src/app/customers/page.tsx`, `src/app/customers/[id]/page.tsx`, `src/app/properties/page.tsx`, `src/app/properties/[id]/page.tsx`, `src/app/navi/page.tsx`, `src/app/schedules/[id]/page.tsx`. `src/components/SwipeRevealRow.tsx`는 기존 동작으로 부족할 때만 수정; `src/app/navi/[scheduleId]/page.tsx`, `src/app/schedules/new/page.tsx`는 삭제 진입점/참조 영향 확인용(별도 /schedules 목록 없음).
- 동기화: `src/lib/entityRealtime.ts`, `src/components/EntityRealtimeSync.tsx`, `src/lib/entityCache.ts`, `src/lib/matchPoolFreshness.ts`, `src/lib/matchPoolCacheStore.ts`, `src/hooks/useMatchPool.ts`, `src/lib/teamShareHides.ts`, `src/lib/teamShareHideGens.ts`, `src/lib/userUiPrefs.ts`, `src/lib/teamAlerts.ts`, `src/components/TeamAlertsSync.tsx`, `src/lib/serverUiPrefs.ts`, `src/lib/serverShareAlertScan.ts`, `src/lib/serverAlertDispatch.ts` (실제 변경 필요 부분만).
- DB: 신규 `supabase/migrations/039_permanent_entity_delete.sql`만 추가. 기존 001, 005, 013, 028~030, 032~034, 038 및 이후 정의를 읽어 현재 제약/정책/트리거와 충돌 여부 확인. 001~038 수정 금지.
- 관리자 필수 수정: `src/app/admin/page.tsx`(DeletedRow 타입, loadDeleted, 삭제 목록/상세/복원 버튼 및 POST 호출), `src/app/api/admin/deleted/route.ts`(GET 목록 병합, POST 복원 차단). 호환성 검토(필요한 파일만 수정): `src/app/api/admin/deleted/seed-test/route.ts`, `src/app/api/admin/deleted-accounts/route.ts`, `src/app/api/admin/accounts/[id]/route.ts`, `src/app/api/admin/accounts/[id]/entities/route.ts`, `src/app/api/admin/accounts/[id]/entities/[entityId]/route.ts`, `src/app/api/admin/properties/route.ts`, `src/app/api/admin/summary/route.ts`, `src/app/api/admin/navi-meeting-samples/backfill/route.ts`, `src/app/api/auth/delete-account/route.ts`, `src/app/api/auth/check-username/route.ts`, `src/app/api/auth/register/route.ts`, `src/lib/withdrawnAccount.ts`, `src/lib/workspaceServer.ts`, `src/lib/serverWorkspaceEntities.ts`, `src/lib/publicNetworkMatch.ts`, `src/lib/matchPoolEligibility.ts`, `src/app/api/match-pool/route.ts`, `src/lib/propertyInquiry.ts`, `src/app/api/property-inquiries/route.ts`, `src/app/api/property-inquiries/[threadId]/messages/route.ts`, `src/app/api/cron/inquiry-cleanup/route.ts`, `src/lib/inquiryListCache.ts`, `src/lib/inquiryThreadCache.ts`, `src/lib/inquiryUnread.ts`, `src/app/chat/[threadId]/page.tsx`. deleted_at 검색 결과는 계정 탈퇴와 과거 soft-delete 정책까지 포함하므로 일괄 제거 금지.
- 테스트: 신규 `src/lib/permanentDelete.test.ts`, `e2e/permanent-delete.spec.ts`; 필요 시 기존 `src/lib/networkShare.test.ts`, `src/lib/entityCache.test.ts`, `src/lib/matchPoolFreshness.test.ts`, `src/lib/matchPoolCacheStore.test.ts`, `src/lib/teamShareHides.test.ts`, `src/lib/userUiPrefs.test.ts`, `src/lib/teamAlerts.test.ts`, `src/lib/serverShareAlertScan.test.ts`, `src/lib/propertyInquiry.test.ts`, `e2e/team-member-edit-hide.spec.ts`, `e2e/schedule-navi.spec.ts`, `e2e/account-delete.spec.ts`, `e2e/helpers.ts` 갱신. 신규 단위 테스트를 명시 목록 방식인 package.json의 test:unit에 등록.
- 격리 검증 지원(필요 시에만): `playwright.config.ts`, `e2e/helpers.ts`, `scripts/cleanup-e2e-users.mjs`, `scripts/cleanup-test-data.mjs`, `package.json`, `supabase/config.jsonc`는 로컬 전용 검증 모드/정리 명령 및 seed 호환성에 한정한다. 운영 기본 경로의 무단 변경 금지.

**③ 구현 로직 (확정 정책; 구현 승인 후 착수)**
- storage: softDeleteRow의 UPDATE deleted_at/deleted_by 경로를 소유자 물리 삭제 경로로 대체. 실제 매물 함수명은 deleteListedProperty. deleteCustomer/deleteListedProperty/deleteSchedule의 hideForeignSharedRow 분기를 먼저 유지하고, DB가 확인한 user_id 기준으로 소유자만 삭제; ID 단독 또는 접근 가능/createdBy 표시만으로 타인 원본 삭제 금지. 권한/공유 상태/연결 행을 실행 시 다시 확인하고 실패/미반영을 성공 처리하지 않는다. 고객·매물·일정 모두 공유 중 원본 삭제 금지 확정. 고객·매물의 assertNotSharedBeforeDelete/deleteBlockReason(팀/사이트 공유 모두 해제)을 유지하고 일정에도 workspace_shared 확인을 추가한다(028 network_shared는 고객·매물에만 존재). 기존 setScheduleWorkspaceShared로 일정 공유를 먼저 해제해야 하며 자동 공유 해제 후 삭제 금지. 고객 연쇄 삭제에 공유 중인 본인 일정이 하나라도 있으면 전체 차단한다. 성공 후 remove*FromCache, bumpEntityGen, recent_customer_ids 정리, emitMatchPoolEvent removed 및 invalidateMatchPoolCache 적용. 중복 요청·동시 수정·늦은 저장으로 삭제 행이 다시 INSERT되는 문제와 복구 URL 직접 진입 방지.
- bulk: saveCustomers/saveListedProperties/saveSchedules의 목록 차집합 softDeleteRow 호출(현재 src 내부 외부 호출부 없음)을 명시적으로 검토. 오래된/필터된 목록 또는 빈 배열이 무경고 영구 삭제를 일으키지 않게 기본 저장과 파괴적 일괄 삭제를 분리하거나 미사용 삭제 경로 제거; 실제 일괄 삭제가 필요한 경우 명시적 승인/대상 확인과 동일 소유자·공유·종속 정책 적용. clearAll은 현재 useListShareActions → clearCustomerAllSharing/clearListedPropertyAllSharing → 공유 해제 RPC이며 삭제 아님. 그대로 유지하고 이름 때문에 전체 삭제로 오인하지 않는다.
- UI: 상세 3개 handleDelete 및 목록 swipe 확정 단계에서 공통 모달을 사용. 현재 고객/매물 SwipeRevealRow는 왼쪽 계약완료 또는 복구/수정, 오른쪽 공유 해제이며 실제 삭제 swipe 없음. 오른쪽 밀기(onSwipeRight, 좌→우)는 비공유 본인=영구 삭제(빨강), 공유 중 본인=기존 공유 해제(회색), 타인 공유=내 목록 숨김(회색)으로 분기 확정. 왼쪽 밀기(onSwipeLeft, 우→좌)는 기존 계약완료/복구·수정 및 권한 조건 그대로 유지. navi 목록 pending delete 및 일정 상세도 공통 경고로 일치; 공유 중인 본인 일정은 삭제 액션 차단 및 공유 해제 안내, 공유 중인 연결 일정으로 고객 삭제가 차단될 때도 해제할 대상 안내; 타인 항목은 DESIGN-5 기존 confirmForeignTeamDelete/숨김 정책으로 분기, 영구 삭제 경고를 보여주지 않는다. 제목 '고객/매물/방문 일정을 영구 삭제할까요?', 본문 '삭제하면 복구할 수 없습니다.'; 본인 연결 일정이 함께 삭제될 때 '연결된 방문 일정도 함께 영구 삭제되며 복구할 수 없습니다.' 및 대상 수 표시. 버튼 '취소' / '영구 삭제'(위험 색상), 안전한 기본 초점, ESC/닫기=취소, 중복 실행 금지, 처리 중 잠금, 실패 시 기존 카드 유지 및 오류 안내. 삭제 버튼 클릭 및 삭제 스와이프 모두 동일한 경고 확인 모달을 반드시 거치며, 모달 확인 전 삭제 실행이나 낙관적 원본 제거 금지. 공유 해제·타인 숨김은 영구 삭제가 아니므로 기존 안내를 유지한다. 연결 일정 대상 수 확인 및 확정 후 대상이 변경되면 재확인한다.
- 039: 기존 005에 customers_delete_own/listed_properties_delete_own/schedules_delete_own (auth.uid()=user_id) 존재. 후속 정책·권한 검토 후 039에서만 소유자·공유 해제 제한·원자적 종속 처리 및 삭제 로그 기록을 DB 경계에서 강제한다. 기존 DELETE 권한을 완화하지 말고 직접 클라이언트 DELETE로 검증/로그를 우회할 수 없도록 신규 migration에서 필요한 경로를 제한하고 기존 관리자/정리 경로와의 호환성을 검증한다. 001의 엔티티 PK (user_id,id), schedules.payload JSONB 내 customerId/매물 관련 참조를 확인(원본 고객/매물 직접 FK는 현재 migration 정의에서 발견되지 않음); 신규 FK 필요성 및 데이터 호환성 평가. 고객 삭제는 현재 getSchedulesByCustomer 결과를 개별 softDeleteRow 처리하므로 타인 공유 일정 삭제 또는 부분 성공 위험. 확정 A: 고객과 연결된 본인 소유 활성 일정만 동일 트랜잭션에서 영구 삭제하고 타인 일정은 원본 행과 내용을 보호한다. 공유 중인 본인 연결 일정이 하나라도 있으면 고객과 모든 연결 일정의 삭제 및 로그 기록을 시작하지 않고 전체 차단한다. 연결 일정과 직접 삭제 대상의 공유 상태를 트랜잭션 내 다시 확인한다. 타인 일정 참조는 원본 행·기존 내용을 보존하고 미존재 안내로 처리하며 임의 수정하지 않는다. 매물 삭제로 일정 자체를 삭제하지 않는다. 일정 내부 복제 스냅샷/ID 참조는 기존 방문 일정 이용을 훼손하지 않도록 보존 및 미존재 참조 안전 처리부터 검토하고, 데이터 수정/추가 삭제가 필요하면 사용자에게 확인한다; 고객/매물/일정 삭제와 동시 일정 수정·문의 생성 간 정합성 검증. 실패 시 원본/연결 삭제와 삭제 로그 모두 롤백. 단순 FK CASCADE 또는 광범위 삭제 금지. 신규 SQL 적용/검증은 격리 환경에서만.
- Realtime: applyRealtimeEntityChange는 이미 DELETE oldRecord.id로 unhideSharedEntity/removeRealtimeId 및 매칭 제거를 수행. entityRealtime의 user_id/workspace_id 필터 구독에서 실제 DELETE 전달 및 oldRecord 복합 키 범위를 격리 DB에서 확인; 미수신/불완전 이벤트는 인증된 재조회·복귀/재연결 갱신으로 보완. 다른 소유자의 같은 ID에 잘못 적용하지 않고 PII 포함 old payload 방송 금지. entityCache 및 matchPoolStore의 세대/진행 중 응답 무효화, 상세/목록/건수/매칭/딥링크의 삭제 항목 재등장 차단; 일시 조회 실패는 삭제로 판정하지 않는다.
- 숨김/알림: pruneHiddenToLiveIds는 성공한 전체 liveForeignIds 기준으로만 정리, DELETE로 확정된 대상의 숨김·공유 세대 메타 정리; DESIGN-5/038 세대별 숨김 보존 및 원격 ui_prefs 병합으로 삭제 항목이 돌아오지 않게 확인. syncShareIds/known/unseen/share seen 및 match/newMatch pair/배지 갱신, 서버 scan/dispatch에서 삭제 원본 제외, 과거 OS Push 링크는 안전한 미존재 안내; 알림 dedup/초기 seed 유지. 타인 숨김은 상대방 원본/알림/매칭 공개 정책을 바꾸지 않는다.
- 039 삭제 로그: 신규 public.permanent_entity_delete_logs 테이블을 039 안에 생성한다. 로그 식별자, 제한된 엔티티 종류, 엔티티 id, 원본 소유자 user_id, DB 삭제 시각, 인증된 삭제 주체 ID만 기본 저장한다(필요 시 개수 또는 고정 비PII 종류 라벨). 자유 입력 라벨, 이름·전화·주소·메모·비밀번호·payload·원본 JSON/스냅샷 복사 금지. 원본 삭제 및 연쇄 삭제 대상마다 최소 메타 1건을 동일 DB 트랜잭션에서 기록하고 중복 요청은 중복 로그를 만들지 않는다. 로그 삽입 실패 시 삭제도 롤백; 삭제 실패/공유 차단/타인 숨김은 성공 로그를 남기지 않는다. 로그는 원본/소유자 삭제에 연쇄 제거되지 않도록 설계한다. RLS 활성화 및 anon/authenticated 직접 SELECT/INSERT/UPDATE/DELETE 권한 금지, service_role 서버 및 기존 관리자 세션 검증 경유 조회만 허용. 삭제 주체는 서버/DB 인증 정보에서 확정하고 클라이언트 임의 지정 금지. 로그의 PII 없는 복합 키를 이용한 재삽입 방지 검토. 로그 원문을 일반 사용자에게 반환하지 않는다.
- legacy/admin: GET /api/admin/deleted는 기존 soft-delete 행과 신규 삭제 로그를 종류별로 병합하고 삭제 시각 최신순/기존 검색·페이지 한도를 적용한다. 응답에 명시적 삭제 종류(soft/permanent), 복원 가능 여부 및 로그 식별자를 포함하여 복합 키 충돌을 방지한다. 영구삭제 행에는 최소 메타와 '영구삭제됨, 복원 불가' 표시만 사용하고 원본 상세/payload/PII 조회 및 복원 버튼·복원 모달을 비활성화한다. 기존 soft-delete의 상세·검색·PII 마스킹·super 복원 권한 유지. POST는 로그 행을 대상으로 하는 요청을 서버에서 거부하고 실제 해당 소유자/id/종류의 legacy soft-delete 행이 존재할 때만 기존 복원을 허용한다. 영구 삭제 로그를 조회하거나 이용해 원본을 생성·복원하지 않는다; 직접 API 요청도 거부되며 관리자 목록 조회/복원 핸들러의 withApiErrorLog 유지. 기존 deleted_at 행/회원 탈퇴·정지/30일 재가입 쿨다운·관리자 복구·데모/샘플을 혼동하지 않는다. 기존 soft-delete 행 일괄 영구 삭제는 별도 승인 전 금지; 확정 B: 이전 soft-delete 기록의 기존 보존 및 관리자 복원 정책 그대로 유지. match pool/서버 조회의 deleted_at IS NULL 조건은 legacy·탈퇴 경로 때문에 유지. restoreContract는 기존 완료 행(삭제되지 않은 소유자 행) 존재 조건 유지하며, 삭제된 행을 새 행으로 복구하거나 stale upsert로 되살리지 않도록 검증; 자동 완료 로직/명칭 변경 금지.
- PII/문의: 030 property_inquiry_thread_links는 엔티티 ID를 보존하나 원본 FK 없이 thread FK로만 연결, target_summary/last_message_body 및 메시지 별도 보관. 033~034 거래 종료·보존/숨김 정책과 충돌하지 않도록 원본 삭제 뒤 신규 문의/메시지 상태, 기존 채팅방/메시지/읽음/숨김·만료 정책을 검토. 확정 B: 기존 문의/채팅 보존·거래 종료·숨김·만료 정책 그대로 유지; 신규 문의의 삭제 원본 접근 방지, 기존 대화 전체 cascade 삭제 금지. 원본 payload(전화/주소/메모/비밀번호 등) 제거, 관련 일정 복제 데이터, 공개 요약·채팅·로그·샘플·백업·알림의 잔존 PII 범위와 보존 의무 확인; 앱 복구 불가와 백업/법정 보존까지 즉시 완전 삭제 보장은 구분하여 안내. 삭제 ID/최소 메타 이외 PII 삭제 로그 또는 복구용 원문 사본 생성 금지.

**④ 금지 및 승인 경계:** A~C 정책 확정, 구현 진행 승인 대기 — 이번 단계 및 039 작성/구현은 아직 승인되지 않음. DESIGN-5의 타인 숨김/재공유 정책과 기존 계약완료/자동완료 보존. 001~038, .env*, 비밀 파일, PII redaction, withApiErrorLog, 기존 권한/트리거 및 기능 게이트 무단 변경 금지. 운영 DB(.env.local은 운영), 기존 soft-delete 데이터 정리, 배포/커밋/푸시 별도 승인 전 금지. 구현 시작 전에 해당 Next.js 로컬 가이드 확인.
**정책 확정(A~C, 사용자 확정):** A 고객·매물·일정 모두 공유 해제 후에만 영구 삭제, 고객과 연결된 본인 일정만 원자적 영구 삭제(공유 중인 본인 일정 하나라도 있으면 전체 차단), 타인 일정 보호. B 과거 soft-delete/관리자 복구 및 문의·채팅 현 정책 유지, 새 삭제 원본 복구 불가, 최소 메타 삭제 로그는 관리자 목록에 보존. C 오른쪽 액션 분기(비공유 본인 삭제 / 공유 본인 공유 해제 / 타인 숨김), 왼쪽 계약완료/복구 유지. 계약완료 용어 변경 없음.
**남은 세부 질문:** 없음(공유 중 일정 삭제 제한 및 최소 메타 관리자 로그 보존 사용자 확정). 타인 일정의 삭제된 고객/매물 참조는 행·기존 내용을 보존하고 미존재 안내로 처리하며, 구현 중 참조 자체 변경/추가 삭제 등 확정 범위 변경이 필요한 경우만 별도 확인. 구현 진행 승인만 대기.

**⑤ 완료 검증(Codex 담당):** 관련 단위 테스트/전체 npm run test:unit, npm run lint, npm run build. 승인된 격리 DB에 001~039 적용 및 합성 2계정/팀 fixtures로 소유자·타인·공유 상태·동시성·종속 실패 롤백·삭제 후 SQL 실제 원본 행 부재·대상별 최소 메타 로그 정확성 및 중복 없음·로그 삽입 실패 시 전체 롤백·공유 중 일정 직접/연쇄 삭제 차단 및 로그 미생성·로그 PII/payload 미보존·anon/authenticated 로그 조회/변경 불가·관리자 인증 목록에서 영구삭제 표시 및 직접 복원 API 거부·legacy 목록/복원 보존·계약완료 및 기존 자동 완료/복구 회귀 검증. E2E permanent-delete: 상세 3개와 고객/매물/navi swipe 각각 경고, 취소 요청 없음, 확인 1회, 실패 보존, 고객·매물·일정 공유 차단 및 공유 해제 후 삭제, 공유 중 연결 일정으로 고객 전체 삭제 차단, 타인 숨김 원본 유지, 관리자 삭제 기록 표시 및 복원 액션 없음, 새로고침/다른 탭/기기/재연결/상세 링크/매칭·배지·숨김 세대 동기화, 일정 참조 및 문의 정책, 320~430px 및 키보드 접근성 확인. 격리 DB로 실제 검증하는 것을 완료 조건으로 한다. 아래 로컬 검증 절차가 차단되면 원인과 미검증 항목을 기록하고 완료라고 표시하지 않는다. 이번 계획 작성에서는 코드/DB/E2E/Claude 실행 없음.

**로컬 Supabase 격리 검증 절차(구현 승인 후 Codex 담당):**
- 사용자 보고 Docker 켜짐; docker.exe 존재 확인. `supabase/config.jsonc` 실제 존재(project_id direction, API 54321/DB 54322, PostgreSQL 17). Supabase CLI는 현재 PATH 및 node_modules/.bin에서 확인되지 않았으며 Docker 엔진/CLI 호환성/컨테이너 실행 및 DB 적용은 아직 확인하지 않았다. 승인 후 CLI 설치/실행 가능 여부 및 config.jsonc 지원, 로컬 포트 충돌, seed 설정(현재 ./seed.sql 지정, 파일 없음)을 점검한다. 필요 시 CLI가 지원하는 설정 형식/seed 생략은 별도 격리 복사본에만 적용; 기존 로컬 데이터가 있으면 파괴적인 reset 금지.
- 운영 .env* 파일을 열거나 복사하지 않는 명시적 소스 허용 목록 기반 격리 실행 디렉터리에서 Next/Playwright/build를 실행한다. CLI 시작 후 로컬 Supabase API/DB 호스트 및 테스트용 Auth/키만 프로세스 환경으로 주입(비밀값 출력 금지). 원격 프로젝트 link/push 금지; 새 격리 DB에 001~039 적용, migration 성공 및 실제 로컬 주소/테스트 계정 확인 후에만 destructive test 진행. 네트워크/설치/기존 DB 초기화 등 별도 권한 필요 시 확인.
- 현재 playwright.config.ts는 .env.local 자동 읽기 및 기존 서버 재사용, cleanup:test-data는 스크립트 자체에서 .env.local 읽기, package.json의 두 cleanup 명령은 --env-file=.env.local 사용함. 그대로 실행 금지. 명시 로컬 전용 모드에서 .env.local 로드 생략, 로컬 API URL/필수 로컬 키 검증 실패 시 즉시 중단, 별도 E2E 포트 및 reuseExistingServer=false, 테스트 자료만 사용하도록 필요한 검증 도구를 보완한다. 격리 실행 디렉터리에는 운영 환경 파일이 없어야 하며 외부 서비스 호출/운영 키 사용 금지.
- 신규 e2e/permanent-delete.spec.ts 및 관련 회귀 E2E 실행 후 성공/실패와 무관하게 두 cleanup 스크립트에 해당하는 로컬 전용 정리 명령을 실행하고 잔여 fixture 확인. 기존 npm cleanup 명령은 운영 .env.local을 읽으므로 그대로 사용 금지; 새 로컬 전용 npm 명령 또는 로컬 검증 모드 직접 실행만 허용. 운영 URL이거나 대상을 확정할 수 없으면 모든 DB/E2E/cleanup 실행 중단. 로컬 기동/039/E2E 통과 여부는 실제 결과로만 기록한다.

**Claude 구현 명령(사용자 진행 승인 후):** 승인합니다. PLAN.md의 DESIGN-6-PERMANENT-DELETE만 진행해 주세요. 확정된 A~C 정책을 반영하고 신규 039는 격리 환경 검증용으로만 작성하며 운영 DB 및 .env*에 접근하지 마세요. 완료 검증은 Codex가 맡습니다.

**⑤ Codex 검증 결과 (2026-12-12, 미완료):** Claude 구현 보고를 검토했다. 격리 복사본에서 단위 1,274건, lint(오류 0·경고 16), build 통과. Docker 엔진·Desktop context 접근이 거부됐고 샌드박스 외 Docker 조회 승인 요청 자체가 실패했다. Supabase CLI 및 전용 E2E spec도 확인되지 않아 039 적용·RPC 실제 실행·Realtime·관리자 API·브라우저 E2E는 미검증이다. 운영 환경 파일과 운영 DB에 접근하지 않았다. 상세 근거는 `docs/WORK_REPORTS/2026-12-12-permanent-delete-verification.md` 참조.

**다음 실행 작업 — DESIGN-6-PERMANENT-DELETE 보완:** `039_permanent_entity_delete.sql`, `src/lib/storage.ts`, 고객 두 화면, `src/app/navi/page.tsx`, `src/app/api/admin/deleted/route.ts` 및 해당 테스트에서 연결 일정 공유 전환·신규 연결·확정 대상 변경을 원자적으로 검증하고, 오래된 저장의 삭제 키 재삽입을 막는다. 타인 일정은 첫 확인부터 숨김으로 표시한다. 영구삭제 GET은 최소 메타만 반환하고 조회 오류를 처리하며, POST는 영구 로그 식별자 대상 복원을 거부한다. 누락된 `e2e/permanent-delete.spec.ts` 및 필요한 로컬 전용 실행·정리 지원을 추가한다. 보완 후 Docker 권한과 로컬 CLI를 확보한 세션에서 ⑤를 다시 검증한다.

**⑤ 보완 재검증 (2026-12-12, 미완료):** 단위 1,275건·lint 오류 0/경고 16·build 통과. 인메모리 PostgreSQL(PGlite, 합성 Auth/역할)에서 001~039 원본 적용과 RPC/RLS 일부 통과. 같은 건수의 교체 일정이 삭제되고 고객 삭제 후 신규 연결 삽입이 성공하는 결함을 SQL로 재현했다. Docker 접근 거부 후 권한 요청 실패. Playwright 테스트 2건 발견, 브라우저·Supabase 통합·다중 세션·Realtime 미검증. 임시 폴더 정리도 권한 요청 실패. 상세 범위는 `docs/WORK_REPORTS/2026-12-12-permanent-delete-reverification.md` 참조.

**다음 실행 작업 — DESIGN-6-PERMANENT-DELETE 추가 보완:** 미적용 039, storage와 고객 상세·목록에서 고객 삭제 시 확인된 일정 ID 집합을 필수로 검증하고, 고객 삭제와 새 일정 삽입·재연결을 같은 잠금 경로로 직렬화한다. 삭제와 동일 키 삽입도 직렬화해 중복 키 대기 뒤 삭제 키가 살아나는 경로를 막는다. 두 세션 검증에서 신규 연결·동일 건수 교체·공유 전환·삭제 키 재삽입의 기대 동작과 로그/원본 정합성을 확인한다. `e2e/permanent-delete.spec.ts`, `e2e/helpers.ts` 및 로컬 검증 절차에 ⑤의 누락 시나리오, 조회·정리 오류 검출, 격리 실행·잔여 fixture 검증을 보완한다. 구현 보완 후 ⑤를 다시 검증한다.

**⑥ Claude 로컬 격리 검증 결과 (2026-12-12, Codex 재확인 필요):** 로컬 Docker Supabase(127.0.0.1:54321/54322, 사용자 0명으로 시작)에서만 수행. 운영 .env.local·운영 DB 미사용: `.env*` 없는 격리 복사본(C:\dev\_e2e_iso, 검증 후 삭제)에서 로컬 키를 프로세스 환경으로만 주입, 별도 포트 3100 프로덕션 빌드.
- 039 적용 성공(038 → 039). 039 보완: 연결 일정 id 집합 비교(p_expected_linked_ids text[]), 삭제된 고객을 참조하는 일정 저장 차단 트리거(고객 행 FOR SHARE 로 삭제와 직렬화), 에러코드 DE003/DE004/DE005(기존 P0003/P0004 는 PL/pgSQL 내장 코드와 충돌).
- RPC 시나리오 10/10 통과: 타인 삭제 불가, 공유 고객·공유 일정 차단, 공유 연결 일정이면 전체 차단, 일정 집합 불일치(개수 같아도) 차단, 일치 시 고객+연결 일정 삭제(타인 소유 일정 보존), 매물 삭제, 중복 요청·비로그인 거부, 로그는 성공 건만 4건·실패 시 미생성, 삭제 키 재삽입 차단, 고아 일정 차단, authenticated 직접 DELETE 0행·로그 조회 불가.
- 두 세션 동시성: 고객 삭제 트랜잭션 보유 중 연결 일정 INSERT 는 약 2초 대기 후 DE005 로 거부, 고아 일정 0건.
- E2E(로컬 Supabase): permanent-delete 2/2, 회귀 team-member-edit-hide·schedule-navi·customer-list-design·account-delete 8/8 통과. 검증 후 로컬 DB 테스트 데이터 전부 정리(0건).
- 미검증: 매물·일정 상세/스와이프 삭제 E2E, 관리자 deleted 목록 UI/API 인증 경로, Realtime 다른 기기 동기화, 320~430px 키보드 접근성, 로컬 전용 npm 실행·cleanup 스크립트 지원(미추가, 운영 .env.local 을 읽는 기존 명령은 사용하지 않음). 완료로 표시하지 않는다.

**⑦ Codex ⑥ 독립 재검증 (2026-12-12, 적용 보류):** 단위 1,275건, 격리 lint 오류 0·경고 16, build 통과. PGlite에서 001~039 원본 적용과 DE003/DE004/DE005, 공유·RLS 차단, 연쇄 삭제, 로그 실패 롤백을 확인했다. 고객 RPC의 일정 ID 인자 NULL·생략으로 확인하지 않은 일정이 삭제되는 결함을 재현했다. Docker named pipe 접근 거부 및 자동 승인 요청 실패로 ⑥의 두 세션과 E2E는 독립 재실행하지 못했다. [상세 검증 보고서](docs/WORK_REPORTS/2026-12-12-permanent-delete-step6-independent-review.md).

**다음 실행 작업 — DESIGN-6-PERMANENT-DELETE ⑦ 보완**
1. 미적용 039와 storage.ts의 소유자 고객 삭제에서 확인한 일정 ID 집합을 필수로 강제한다. NULL·생략·동수 교체 시 원본과 로그에 변화가 없어야 한다. 같은 키 INSERT/UPSERT와 삭제도 직렬화하고, 새 일정 연결·기존 일정 재연결·공유 전환을 포함한 두 세션 테스트로 재삽입, 고아 참조, 잠금 교착 여부를 검증한다.
2. 고객 상세·목록의 소유권 및 DE004 재확인과 삭제 후 일정 캐시 범위를 정리한다. navi의 공유 일정 사전 차단, 타인 숨김 중복 확인, 삭제 모달 키보드 접근성을 보완한다. Realtime 삭제에서 소유자/ID 범위를 검증하거나 인증된 재조회로 누락을 보완한다.
3. 격리 Supabase에서 매물·일정 상세/스와이프, 관리자 인증 및 기존 복원, 두 브라우저 Realtime, 320/430px 키보드 테스트를 추가·실행한다. E2E 조회 실패 및 잔여 fixture를 검출하고 로컬 전용 실행·정리를 확인한다. 결과 확인 후 운영 적용 여부를 다시 판단한다.

**⑧ Claude 로컬 E2E 보강 결과 (2026-12-12, Codex 재확인 필요):** ⑦ 지적(확인 목록 없는 고객 삭제 RPC가 미확인 연결 일정을 삭제)을 수정: 039 는 `p_expected_linked_ids` 가 NULL 이면 DE004 로 거부, storage.deleteCustomer 는 목록이 없으면 현재 본인 연결 일정 id 로 채워 전달. 단위 정적 테스트 4/4, RPC 시나리오 11/11(확인 목록 없이 고객 삭제 거부 포함).
- 신규 `e2e/permanent-delete-more.spec.ts`(+helpers insertSharedProperty workspaceId null 허용). 로컬 Docker Supabase, `.env*` 없는 격리 복사본, 포트 3100 프로덕션 빌드에서 permanent-delete 2건 + 신규 6건 + 회귀 5건 = 13/13 통과: 매물 상세 삭제(취소 유지/확인 삭제/로그 1건), 일정 상세(비공유 삭제·공유 중 차단·공유 일정 보존), 고객 목록 스와이프 경고→취소→확인, **다른 기기(두 번째 브라우저 컨텍스트) 목록 새로고침 없이 삭제 반영(Realtime DELETE)**, 관리자 GET 영구삭제 행(kind=permanent, restorable=false, payload·이름·전화 미노출)·POST kind permanent 400·복원 시도 후 원본 없음, 경고 모달 320/430px 기본 초점=취소·Enter/ESC=취소·화면 안 표시.
- 남은 미검증: 타인 팀공유 항목의 목록 스와이프 숨김(기존 team-member-edit-hide 상세 흐름만 통과), 매물 목록 스와이프(고객과 동일 구현), 관리자 화면 UI 렌더(API만 검증), 로컬 전용 npm 실행·cleanup 스크립트 지원 미추가. 검증 후 로컬 DB 테스트 데이터 전부 정리, 격리 복사본·서버 종료. 운영 DB/배포/커밋/푸시 없음.

## DESIGN-7-LIST-CARD — 고객·매물 목록 카드 개편 (구현·Codex 검증 완료 c8f1d4b·9934684)

### ① 작업 개요

- 고객 목록과 매물 목록을 고객 상세 매칭 카드의 68px 거래유형 블록과 오른쪽 본문 구조로 개편한다.
- 고객 목록부터 적용하고, 고객 상세에는 선호지역의 ‘전체’ 표시만 추가한다. 이어서 매물 목록 전용 variant를 적용한다.

### ② 범위와 정확한 파일

- 7A 고객 카드와 표시 포맷 — `src/components/CustomerListCard.tsx`, `src/app/customers/page.tsx`, `src/lib/format.ts`, `src/lib/preferredLocation.ts`, `src/components/CustomerBrief.tsx`.
- 7B 매물 카드 — `src/components/PropertyListCard.tsx`, `src/app/properties/page.tsx`. 7A의 목록 포맷을 재사용한다.
- 총수 집계 — `src/hooks/useCustomerMatchCounts.ts`의 기존 경로를 기준으로 새 `src/hooks/usePropertyMatchCounts.ts`와 `src/lib/propertyMatchCounts.ts`를 추가한다. 외부 매칭 일괄 조회는 새 `src/app/api/property-match-counts/route.ts` 및 기존 `src/lib/publicNetworkMatch.ts`, `src/lib/networkMatchClient.ts`에 구현한다. 참조는 `src/app/api/customer-match-counts/route.ts`, `src/app/api/network-matches/route.ts`, `src/app/properties/[id]/page.tsx`, `src/lib/matchDisplay.ts`, `src/hooks/useMatchPool.ts`다. 집계 단위 검증은 새 `src/lib/propertyMatchCounts.test.ts`와 기존 `src/lib/publicNetworkMatch.test.ts`, `src/lib/networkMatchClient.test.ts`에 추가한다.
- 검증 파일 — `src/lib/formatManReadable.test.ts`, `src/lib/preferredLocation.test.ts`, `e2e/customer-list-design.spec.ts`, `e2e/customer-preferred-location.spec.ts`, 새 `e2e/property-list-design.spec.ts`.
- 참조 및 영향 점검 — `src/components/CustomerDetailMatchCard.tsx`, `src/lib/customerDetailFormat.ts`(색상·핵심정보), `src/lib/seoulRegions.ts`(서울 동 지도·주소), `src/components/SwipeRevealRow.tsx`, `src/components/ListShareChips.tsx`, `src/components/ListCardAlertBadges.tsx`, `src/components/CustomerPreferredLocationBlock.tsx`. 공유 컴포넌트와 서울 기준 데이터 수정은 범위 밖이다.

### ③ 파일별 변경과 실행 순서

**7A. 고객 목록과 고객 상세 선호지역**

- `CustomerListCard.tsx`의 기존 `variant="list"`에만 왼쪽 68px 고정 블록(월세 #2F6F9F, 전세 #2D7A6E, 매매 #6458A8, 기본 #64748B)과 오른쪽 `min-w-0` 본문을 적용한다. 거래유형과 방종류는 실제 텍스트로 읽을 수 있게 한다. 긴 방종류는 블록 내부에서 줄바꿈한다. 본문은 금액 → 선호지역 → 입주 → 메타 순이며, 선호지역과 입주는 12.5px/600이다. 전화는 본문 오른쪽 아래에 40px 외형과 44×44px 이상 링크 면적을 확보한다. 날짜·전화는 아래쪽 그리드에 공간을 배정하고 메타는 본문 하단 오른쪽에 둔다. 전화 없음 안내도 본문을 덮지 않도록 배치한다. 금액은 전화 열과 폭을 공유하지 않는다.
- 활성 카드에서 왼쪽 12px·위 -11px에 새 매칭과 독립적인 총수, 오른쪽 12px·위 -11px에 공유 칩을 배치한다. `customers/page.tsx`의 현재 `space-y-px`와 카드의 7px 상단 여유를 조정해 첫 카드, 연속 카드, 완료 구분선에 최소 11px의 돌출 공간과 별도 간격을 확보한다. 기존처럼 칩을 `renderCard` 바깥에 두어 스와이프의 `overflow-hidden`에 잘리지 않게 하고, 실제 공유 버튼만 포인터 이벤트를 받게 한다. 행 단위로 쌓임 순서를 제한하고 스와이프 중 고정된 칩과 이동하는 카드·노출 액션의 겹침을 확인한다. 공통 SwipeRevealRow의 클리핑, 탭·드래그 경계와 삭제/숨김/계약완료·복구 콜백을 유지한다.
- 완료 카드는 회색 유형 블록과 일반 계약완료 텍스트를 사용한다. 확정된 매칭 총수는 유지하고, 새 매칭 알림·공유 슬롯·전화·`EndedBadge`는 숨긴다. 상세 열기·스와이프 복구/삭제/숨김은 유지한다.
- `format.ts`에 목록 전용 구조화 금액 포맷을 추가한다. 보증금/매가 시작·끝은 `deposit`/`depositTo`, 월세는 `monthlyRent`/`monthlyRentTo`다. 명시적 단일 플래그 true는 시작을 우선하고, false 또는 플래그가 없는 기존 데이터는 양쪽이 유한한 유효 금액이며 끝이 양수이고 시작과 다를 때 범위로 본다. 역순 저장값은 표시할 때만 작은 값부터 정렬한다. 동일 끝값·0 끝값은 기존 단일 처리 관례를 유지한다. 한쪽만 있으면 있는 금액을 한 값으로 표시하고, 월세 또는 보증금 항목이 통째로 없으면 해당 라벨·슬래시를 생략한다. 명시적 0은 보존하며 빈 값에서 0을 생성하지 않는다. 구조화 값이 모두 없으면 기존 `budget` 요약을 표시 전용으로 사용하고 빈 값·대시는 숨긴다. 레거시 요약에서도 숫자 금액에 붙은 ‘원’만 제거한다.
- 금액 라벨은 숫자 크기의 약 62%(예 17px 금액에 10.5px), 동일한 검정 계열, 굵기 600으로 표시한다. 단일·범위 공통으로 `text-align: right`를 사용한다. `보증금 …`과 `/ 월 …`을 각각 줄바꿈 금지 블록으로 두고 블록 사이에만 줄바꿈 기회를 둔다. 두 블록이 들어가면 한 줄, 넘치면 `/ 월 …` 전체를 둘째 줄에 둔다. 라벨·숫자·범위 양끝은 블록 내부에서 분리하지 않는다. 항목 하나만 있으면 슬래시 없이 오른쪽 한 줄이며 전세·매매도 같은 규칙이다. JS 폭 측정은 사용하지 않는다.
- 320px에서 본문의 `min-width: 0`과 카드 내부 패딩을 확보하고, 금액은 별도 행, 전화는 오른쪽 아래의 독립 그리드 셀에 두어 겹침을 막는다. 금액 우측 끝과 공유 슬롯 우측 끝이 같은 카드 안쪽 기준선에 오도록 공통 인셋을 사용하되 공유 칩이 두 줄이면 그만큼 상단 공간을 확보한다. 한 블록 자체가 너무 긴 레거시 값은 카드 안에서만 가로 스크롤할 수 있도록 제한하고 전체 문자열과 숫자 연속성을 보존한다. 키보드·터치로 양끝에 접근 가능해야 하고 금액 스크롤과 카드 스와이프 충돌 및 페이지 가로 넘침을 검증한다.
- `format.ts`에 고객·매물 목록만 호출하는 연도 생략 옵션/함수를 추가한다. 기존 `shortDate`, `formatMoveInRange`, `getCustomerMoveInLabel` 기본 호출, `getPropertyMoveInLabel` 기본 호출의 출력 계약을 보존한다. 목록은 `입주 12월 20일 ~ 1월 10일`, 같은 날 `입주 12월 24일`, 시작만 `입주 12월 20일 ~`, 끝만 `입주 ~ 12월 31일`로 표시한다. 레거시 ISO 단일 날짜에도 적용하고, `비입주`·`공실`·`협의가능` 같은 상태값을 보존한다. 빈 값/대시는 숨기고 고객 토지 입주 줄 미표시를 유지한다. 한국어 날짜 문자열 중 형식이 확인되는 경우만 연도를 걷어내며 기타 기존 텍스트는 원문을 보존한다.
- `preferredLocation.ts`의 두 표시 함수에 옵트인 옵션을 추가한다. 구마다 인코딩된 유효 동을 중복 제거하고, `SEOUL_DONG_BY_GU`의 현재 비어 있지 않은 목록과 저장된 동 집합이 정확히 일치할 때만 `강동구 · 전체`를 출력한다. 구만 저장했거나 일부 동, 추가·삭제·개명으로 목록이 달라진 구, 서울 외 지역 및 알 수 없는 구는 현재의 개별 동 표시로 폴백한다. 구 이름만으로 서울임을 추론할 수 없는 데이터 구조이므로 알려진 구·동 집합과 정확히 일치하는 경우만 압축한다. 저장 배열, 매칭·필터와 기존 디코딩 순서는 유지한다. 고객 목록은 `선호지역: `를 표시하고, `CustomerBrief.tsx`는 정식 상세 `variant="detail"`에서만 같은 옵션과 기존 레이아웃을 사용한다. 일정·네비의 `CustomerPreferredLocationBlock`과 기본 고객 요약은 기존 출력 계약을 쓴다.

**7B. 매물 목록**

- `PropertyListCard.tsx`에 `variant="default" | "list"`를 추가하고 `properties/page.tsx`의 목록에서만 `list`를 넘긴다. 68px 블록과 상단 칩 배치를 맞추고 금액 → 주소·호실 → 핵심정보 → 메타 순으로 표시한다. 매물에는 전화 링크를 렌더링하지 않는다. 기본형의 `customCard`, `renderCard`, `inlineBadges`, 거래처·중개사 전화 및 `showSavedDate` 옵션 경로를 보존한다.
- `formatCardAddress`, `formatPropertyPlaceLine`, `dealBlockColor`, `propertyDetailFacts`의 기존 표시 규칙을 참고한다. 핵심정보는 기존 상세 매칭 카드에서 쓰는 값(면적·방/화장실·입주·관리비·주차·엘리베이터·유형별 토지/상가 정보)에서 실제 데이터가 있는 것만 표시한다. 상가 호실 중복을 피하고 입주 항목과 관리비의 금액 표기에 목록 규칙을 적용한다. 매물 타입에는 고객의 `depositTo`/`monthlyRentTo`가 없으므로 기존 단일값만 쓴다.
- 매물 상단 왼쪽에는 `useListCardAlertBadges`의 신규·팀공유·마감 표시를 유지하고 목록 상위 집계에서 전달한 총수를 별도 표시한다. 두 목록 모두 새 매칭 알림과 총수가 동시에 보이며 기존 고객 규칙대로 확정 0건은 `매칭 0`, 미확정·실패는 숫자를 숨긴다. 여러 표시가 동시에 있으면 왼쪽 슬롯에서 줄을 나누고 본문 공간을 확보한다. 오른쪽은 기존 권한과 콜백으로 가로형 공유 칩을 사용한다. 완료 카드에는 일반 완료 텍스트와 확정 총수를 남기고 알림 배지·공유 버튼은 제거한다. 기존 탭·키보드 열기를 확인한다.
- 매물 목록 상위에서 `useMatchPoolEntities`를 한 번 호출해 인증된 `/api/match-pool`의 고객 풀을 공유한다. `groupedMatchesForProperty`의 전체 결과(`ownAll`/`partnerAll`)를 기준으로 저장 금액 조건·`useMatchExcludes`의 쌍 제외·목록 개인 숨김을 적용해 중복 없이 집계한다. 고객도 기존 `useCustomerMatchCounts`에 같은 개인 숨김 기준을 확인·반영한다. 상세 표시 상한과 읽음 상태는 총수를 바꾸지 않는다. 팀 내 비공유 후보도 기존 풀에서 허용한 범위만 사용하며 redaction과 기존 공유 권한을 그대로 적용한다.
- 외부는 두 상세의 기존 적격 기준과 동일하게 본인 소유·활성 카드만 집계한다. 매물 일괄 API에서 기준 매물 소유권과 활성 상태, 외부 고객의 공개·공유 조건과 삭제 상태를 서버에서 재검증하고, 배치당 적격 후보를 한 번 읽어 목록별 저장 금액 조건을 적용한다. 결과는 기준 ID별 기존 공개 ID만 반환하고 클라이언트에서 외부 쌍 제외를 반영한다. 응답에 PII·원본 행을 추가하지 않는다. 요청 크기를 제한하고 상한 초과는 bounded batch로 처리해 정상 카드를 누락하지 않는다. 카드별 상세 GET/DB 조회·구독을 만들지 않고 목록 단위로 계산을 메모이즈한다.
- 삭제·숨김·제외/되돌리기·공유 변경에 따라 재계산한다. 수신 가능한 삭제는 기존 cache/pool 무효화 경로에서 즉시 제외하고 진행 중 응답 세대를 폐기한다. RLS로 수신하지 못하는 상대 이벤트와 외부 변경은 기존 가시 상태 제한 폴링 및 재진입 갱신으로 수렴시킨다. 계정·대상·필터가 바뀌면 이전 세대 응답을 버린다. 039 영구삭제 성공 후 원본 고객/매물이 양방향 총수에서 빠져야 한다. 삭제 로그·일정 스냅샷·낡은 캐시의 ID를 후보로 삼지 않으며 로컬/상대 삭제, 실패·롤백, 지연 응답을 구분해 확인한다.

### ④ 영향, 비범위와 결정 사항

- 일정 신규·상세 편집은 고객 카드 기본형을 직접 사용하며, 일정 상세 읽기 화면의 고객 카드는 별도 마크업이다. `MatchListPanel`은 두 기본형과 고객 상세의 별도 매칭 카드 경로를 사용한다. `MatchingPropertyPickModal`은 매물 기본형을 저장일 숨김 등과 함께 사용하고 `PropertyLoadPicker`도 기본형을 사용한다. 이 호출부에는 새 variant를 넘기지 않는다. 고객 상세 금액의 `detailBudgetGroups`가 `getCustomerBudgetLinesCompact`를 직접 사용하므로 새 목록 포맷을 분리한다. 상세 날짜·편집·접수, 상세 매칭 카드, 저장 타입·DB·039 변경은 범위 밖이다. API 변경은 매물 외부 총수 일괄 조회에 한정한다.
- 팀원 2명 이상과 `demo_*` 제외, 외부 소유 잠금, `listShareRights`, `SITE_SHARE_UI_ENABLED` 및 관련 비활성 게이트, 매칭 개인정보 마스킹을 유지한다. 원본 값이나 전화·작성자 정보를 새로운 슬롯이나 공개 카드로 전달하지 않는다. 공유 버튼의 접근 가능한 이름·pressed/disabled·포커스와 Enter 카드 열기를 보존한다. 금액 라벨은 10.5px 전후에서 대비와 200% 확대 가독성을 확인하고, 읽기 순서에서 보증금과 월세의 관계가 드러나게 한다.
- 확정 1 — 단일·범위 공통 오른쪽 정렬과 한 줄 우선, 너비가 부족할 때만 `/ 월 …` 앞에서 CSS 줄바꿈.
- 확정 2 — 고객·매물 모두 새 매칭 배지와 독립된 유효 총수 표시. 영구삭제 및 개인 숨김 항목은 제외하고 확정 0건은 기존 고객 규칙대로 표시.

### ⑤ 테스트 변경 및 완료 기준

- `formatManReadable.test.ts`에 단일·한쪽/양쪽 범위, 양끝 동일, 역순, 플래그 유무, 한쪽만 입력, 미입력/명시적 0, 레거시 요약, 전세·매매, 해 넘김·동일 날짜·열린 범위·레거시 ISO·상태값·상세의 연도 보존을 추가한다. `customerDetailFormat.test.ts`는 기존 회귀 검증으로 실행한다.
- `preferredLocation.test.ts`에 전체·부분·중복·구만 선택·구 목록 변경·알 수 없는 구·서울 외 구·복수 구와 기본 옵션 회귀를 추가한다. `customer-preferred-location.spec.ts`의 기존 성내동 부분 선택 검증을 유지하고, 강동구 전체 선택은 고객 목록과 상세 모두 ‘전체’이며 동 나열이 없음을 검증한다.
- `customer-list-design.spec.ts`의 연도 포함 텍스트, 날짜·전화 수직 중앙 정렬, 카드 전체 폭 메타 및 전화 아래 간격 고정 조건을 새 문구와 본문 기준 정렬·영역 비겹침으로 갱신한다. 기존 목록 앵커 `list-customer-${id}`, `list-property-${id}`와 `deal-filter-reset`, `customer-card-conditions`, `customer-card-room-type`, `customer-card-budget`, `customer-card-preferred`, `customer-card-move-in`, `customer-card-meta`, `customer-card-new`, `customer-card-match-count`, 상세 `customer-brief-{meta,amount,amount-group,preferred,movein}`, `detail-match-*`를 유지한다. 기존 전화 링크의 접근 가능한 이름과 `tel:` 검증도 유지한다.
- 신규 매물 E2E에서 유형 블록·주소/호실·핵심정보·단위·완료 상태·전화 링크 부재를 확인한다. 고객·매물 320/430px에서 긴 값/작성자, 첫 카드·연속 카드, 왼쪽 배지와 오른쪽 두 칩, 키보드 포커스와 44px 전화 타깃, 빈 값, 완료 구간을 검증한다. 가로 `scrollWidth`, 실제 영역 겹침 및 잘림과 터치 스와이프 좌우 액션을 확인하며 전화·공유 클릭이 카드 열기나 스와이프에 전파되지 않아야 한다. 일정 신규·수정, 매물 불러오기·매칭 선택, 고객/매물 상세 매칭 화면에서 기본형 회귀를 확인한다.
- 320/430px 및 200% 확대에서 단일·범위 각각 한 줄에 들어가는 경우와 월세 블록만 내려가는 경우, 전세·매매, 한 블록이 폭을 넘는 값을 확인한다. 금액 우측 끝이 공유 영역 기준선과 맞고 전화·공유 타깃과 겹치지 않으며 슬래시가 월세에 붙어 있어야 한다.
- 양쪽 목록에서 확정 0, 새 매칭과 총수 동시 표시, 읽음 후 총수 유지, 숨김/매칭 제외 및 복구, 공유 변경, 무권한·계정 전환·조회 실패, 상세 표시 상한 초과, 일괄 요청 및 DB 조회 횟수를 확인한다. 039가 적용된 격리 환경에서 고객/매물을 각각 영구삭제해 상대 목록의 내부·외부 총수에서 빠지는지, 다른 탭·재진입·폴링 및 지연 응답에서도 되살아나지 않는지 확인한다. 039 통합 검증이 막히면 해당 결과는 미검증으로 기록한다.
- Codex 완료 검증은 `npm run test:unit`, `npm run lint`, `npm run build`, 대상 3개 Playwright 스펙과 위 브라우저 회귀 확인이다. 격리 DB E2E 후 DESIGN-6의 로컬 전용 정리 절차를 사용한다. 실행 환경이 막히면 미검증 범위를 기록한다.

### DESIGN-7-LIST-CARD 후속 (숨김 반영 DESIGN-8 · 이벤트·접근성 보완 9934684 · 일부 검증 남음)

- 개인 숨김을 고객·매물 매칭 총수에 반영(두 집계 훅 공통, 숨긴 후보가 총수에 남는 과다 집계).
- 외부 집계의 즉시 무효화(현재는 60초 폴링·포커스 재진입으로 수렴).
- 카드 열기의 스크린리더 액션 의미, 200% 확대 시 긴 금액 잘림 확인.
- `property-match-counts` API·`fetchPropertyExternalMatchIds` 배치 단위 테스트(권한·부분 실패·응답 역순).

## DESIGN-8-HIDE-MATCH — 개인 숨김을 팀 매칭에 반영 (구현·푸시·Codex 검증 완료 a57a1ab·dbaaa26·6332a85·aac08a7)

### ① 작업 개요와 범위

- 내가 숨긴 팀원의 공유 고객·매물을 양쪽 상세의 내부 매칭, 양쪽 목록 카드의 내부 매칭 총수, 인앱 알림과 즉시·cron 푸시 후보에서 제외한다. 숨김 해제나 재공유로 다시 보이면 현재 조건과 쌍 제외 상태를 적용해 후보 자격을 회복한다.
- 내 소유 및 다른 사용자의 화면·알림은 기존 자격을 유지한다. 일정 자체의 숨김 정책, 외부 협업 매칭의 조회·외부 총수·알림, 매칭 조건·표시 상한, 권한·redaction은 기존 동작을 유지한다. 일정 신규의 매칭 선택 모달은 같은 매칭 후보 규칙을 적용한다.

### ② 구현 순서와 파일별 변경

1. **공통 판정과 데이터** — `src/lib/teamShareHideGens.ts`에 내부 풀 투영용 순수 필터를 둔다. 조회자 ID, 고객·매물 후보, 숨김 스냅샷을 받아 현재 조회자 기준 타인 소유이면서 팀 공유 중인 행만 기존 세대 규칙으로 제외한다. 실제 소유자는 행의 `user_id`를 기준으로 보장하고, 화면 작성자 표시는 소유권으로 재해석하지 않는다. 조회자 없는 경우, 소유권 불명 및 자체 항목, 레거시 숨김을 테스트한다. 판정은 기존 `isHiddenByState`와 공유하고 후보 버킷별 ID 조회를 한 번만 준비한다. 원본·순서를 보존하고 숨김 변화가 없는 배열은 재사용한다.
   - `src/lib/serverWorkspaceEntities.ts`의 매칭 고객 SELECT와 매핑에 DB `workspace_share_generation`을 연결한다. 현재 공유 알림 조회에는 세대가 있지만 매칭 조회에는 빠져 있다. `parseShareGeneration`을 사용해 문자열 bigint도 처리한다. 고객 행 세대가 숨긴 세대 이하이면 숨기고, 더 높으면 노출한다. 누락된 레거시 세대는 0이다. 풀 권한 범위에서 자신의 행이 동일 ID의 팀원 행보다 우선하는 규칙을 유지한다. 실제 소유자를 전달할 별도 필드가 필요하면 `src/lib/types.ts`와 `src/lib/storage.ts` 매핑에 기존 공개 범위 이내로 반영한다.
2. **계정별 숨김 상태와 무효화** — `src/lib/teamShareHides.ts`에 계정별 안정 스냅샷과 구독을 추가한다. hide/unhide/prune, 원격 반영, 계정 변경에서 실제 상태 변경만 발행한다. `src/lib/userUiPrefs.ts`의 현재 ID 합집합은 삭제를 전파하지 못하므로 고객·매물에 한해 기존 배열·세대 읽기 호환을 유지하면서 ID별 해제 기록을 도입한다. 숨김/해제 충돌은 고객의 공유 세대를 우선하고 같은 세대에서 최신 변경으로 수렴시키며 동률 우선순위를 고정한다. 이전 배열만 가진 클라이언트·늦은 echo가 최신 해제를 덮지 않는지 검증한다. 서버는 `src/lib/serverUiPrefs.ts`에서 같은 유효 숨김 상태로 해석한다. 일정의 병합 규칙은 유지한다.
   - `src/lib/entityRealtime.ts`의 본인 profile UPDATE·재연결 pull을 그대로 연결하고, 원격 병합 완료 후 구독자가 최신 숨김과 알림을 함께 읽도록 발행 순서를 맞춘다. `src/lib/storage.ts`의 목록 캐시는 숨김 상태 변경에 맞춰 기존 엔티티 갱신 경로로 무효화하고, 해제 시 성공한 원본 조회로 복원한다. 오래된 계정/조회 응답 및 실패·부분 조회에서 prune하거나 캐시를 되살리지 않는다.
   - DELETE는 기존 `removed` 이벤트의 원본 제거·요청 세대 무효화를 먼저 적용한 뒤 hide를 정리한다. 공유 철회·성공한 전체 목록의 prune도 원본 제거를 먼저 반영해 잠깐 다시 보이는 현상을 막는다. 매물은 현재 ID 기반이며 철회 이벤트 또는 철회 중 성공한 목록 조회로만 숨김이 풀린다. 오프라인 동안 매물 공유가 꺼졌다 바로 켜지면 최종 행만으로는 이를 판별할 수 없다. 이 경우까지 완료 조건에 포함한다면 매물에도 공유 세대가 필요하다. DB 범위에 대한 별도 승인 후 정확한 새 마이그레이션 경로와 적용·검증 기준을 PLAN에 추가한다.
3. **클라이언트 풀·호출부** — `src/hooks/useMatchPool.ts`에서 계정 확인을 마친 원본 풀과 최신 숨김 스냅샷을 메모화해 투영한다. 숨김 변경 자체는 재요청 없이 즉시 반영하고 해제 시 원본에서 복원한다. 공유 철회·삭제·재공유는 기존 캐시 무효화·이벤트·폴링 경로를 사용한다. `verify`의 비동기 응답과 완료 시점에도 최신 계정·숨김으로 판정한다. `src/lib/storage.ts`의 `loadMatchPool` TTL 캐시는 원본을 유지한다. 총수 훅 `src/hooks/useCustomerMatchCounts.ts`, `src/hooks/usePropertyMatchCounts.ts`와 인앱 `src/components/TeamAlertsSync.tsx`는 투영된 풀을 소비한다. `src/lib/customerMatchCounts.ts`, `src/lib/propertyMatchCounts.ts`, `src/lib/matchDisplay.ts`에는 숨김 필터를 추가하지 않는다. 이렇게 하면 기준 항목별 반복, 화면별 규칙 분기, 해제 후 TTL만큼 기다리는 경우를 피할 수 있다.
   - `src/app/customers/[id]/page.tsx`, `src/app/properties/[id]/page.tsx`의 풀 준비 전 목록 폴백에도 같은 투영을 적용한다. 직접 URL은 기존 단건 숨김 검사와 조회 불가 흐름을 사용한다. 열린 기준 상세는 원격 숨김에도 동일하게 처리하고, `storage.ts` 단건 캐시 재조회가 오래된 행을 다시 넣지 않도록 현재 숨김을 검사한다. `?match=`가 가리키는 숨김 후보는 매칭 대상 확인 불가 안내를 적용하고 고정 카드·자동 스크롤·열기에서 제외한다. 명시된 숨김 대상 대신 다른 카드를 자동으로 선택하거나 읽음 처리하지 않는다. 외부용 링크 흐름과 일시 조회 실패 처리는 유지한다.
   - `src/components/MatchListPanel.tsx`는 필터된 입력을 받는지, 펼친 카드 상태가 숨김 뒤 남지 않는지 확인한다. `src/components/MatchingPropertyPickModal.tsx`는 `src/app/schedules/new/page.tsx`에서 받은 목록에 같은 투영을 적용하고 열린 모달의 선택·확정에서 숨긴 후보를 제외한다. 기존 방문 일정에 저장된 매물은 유지한다.
4. **알림과 기록** — `src/lib/serverAlertScan.ts`에서 푸시 수신자마다 공통 필터를 내부 쌍 계산 전에 적용한다. `src/lib/serverAlertDispatch.ts`에서 cron이 이미 읽은 hides를 넘기고 즉시 dispatch도 수신자별 hides를 한 번 조회한다. `src/lib/serverUiPrefs.ts`에서 정상 빈 설정과 읽기 오류를 구별할 수 있게 하고, 숨김을 확인할 수 없는 수신자의 매칭 발송·로그 prune은 보류한다. `src/lib/serverShareAlertScan.ts`는 기존 공유 알림 판정과 세대 의미를 유지한다. 팀 공유는 현재 내부 own 쌍에 들어가므로 코드상 `match`도 대상으로 검증한다.
   - 권장 정책은 숨김 즉시 인앱 미확인·관련 표시 시각을 정리하고 이미 확인했거나 이미 발송한 쌍은 복귀만으로 다시 알리지 않는 것이다. `src/lib/teamAlerts.ts`와 `src/components/TeamAlertsSync.tsx`에서 공통 투영으로 빠진 행과 실제 삭제·매칭 해제를 구별한다. 기존 쌍의 known 기록은 일시 숨김 중 보존하고, 양쪽 unseen·쌍 시각 및 남은 쌍 기준 카드 시각을 정리한다. 숨김 시작 전 예약된 계산을 취소하고 늦은 원격 unseen 병합도 다시 억제한다. 정상 조회에서 자격을 잃은 쌍은 기존 정리 경로를 탄다. `alert_push_log`는 발송 이력으로 보존한다. cron의 active-key prune에서 숨김으로만 제외된 발송 키를 보호하며, 이력의 양 끝 행과 현재 자격을 확인해 실제로 무효한 키에 기존 정리 규칙을 적용한다. 기기에 이미 표시된 OS 푸시는 회수 보장 범위에서 제외한다.
   - `src/lib/matchNewMatch.ts` 및 상세의 seen 조정에서 숨김으로 사라진 기존 ID의 known/봄 기록을 보존하고 숨김 대상의 unseen을 정리한다. 쌍 제외 키(`customerId::propertyId`)와 저장 금액 조건을 유지한다. 숨김 중 처음 성립해 기록이 없는 쌍은 복귀 후 가시 후보로 처음 판정될 수 있다. 숨김 전에 미확인이던 쌍을 다시 미확인으로 올릴지는 아래 승인 사항을 따른다.

### ③ 보안·비범위와 위험

- `src/app/api/match-pool/route.ts`의 인증·`withApiErrorLog`·`applyMatchPoolRedaction`, 서버 팀 소속 확인, RLS, 공개 협업 매칭 데이터 흐름을 유지한다. 현 매칭 풀 자격은 본인 진행 건과 팀 공유 진행 건이며, redaction 함수는 타인 비공유 분기에 적용된다. 외부 상세·총수는 별도 협업 API와 공개 ID를 사용하고 외부 인앱 알림도 별도 상태이므로 내부 숨김 ID의 영향을 받지 않는다. 기존 비밀 파일, 적용 완료 SQL, 운영 DB와 환경 설정을 건드리지 않는다.
- 계정·스냅샷별 선형 필터와 기존 공유 캐시로 요청 증가를 제한한다. 즉시 푸시는 수신자당 설정 조회 비용이 추가되고 cron은 기존 조회를 재사용한다. 숨김 변경 직후 서버는 설정 저장 전까지 이전 상태를 볼 수 있다. 다른 기기는 profile 반영 후 즉시 갱신하고 백그라운드 기기는 재진입 시 수렴하도록 검증한다. 로그 보존 판정은 기존 발송 키만 확인하며 별도의 전체 쌍 스캔은 피한다.
- 사용자 결정 ① 숨김 전 미확인이던 쌍도 복귀 시 미확인 배지나 푸시를 다시 띄울지. 권장은 후보만 복귀시키고 기존 알림은 재발행하지 않는 것이다. 사용자 결정 ② 매물이 오프라인 사이 철회·재공유된 경우까지 보장하기 위해 매물 공유 세대 DB 변경을 승인할지. 직접 링크는 기존 조회 불가 안내, 명시적 매칭 링크는 대상 확인 불가 안내를 기본안으로 한다.

### ④ 테스트 파일 및 완료 기준

- `src/lib/teamShareHides.test.ts`, `src/lib/userUiPrefs.test.ts`에서 hide/unhide/prune, 다른 기기 병합, 레거시, 오래된 echo·계정 전환을 검증한다. 신규 `src/lib/teamHiddenMatchPool.test.ts`에서 고객·매물 양방향, 본인·타인·비공유·ID 충돌, 세대 없음/동일/낮음/높음, 원본 불변을 검증한다.
- `src/lib/customerMatchCounts.test.ts`, `src/lib/propertyMatchCounts.test.ts`, `src/lib/matchPools.test.ts`, `src/lib/matchPoolFreshness.test.ts`, `src/lib/matchNewMatch.test.ts`에서 같은 투영의 상세·총수·쌍 계산, 금액·제외·상한·공개 ID 유지, 지연 응답 및 숨김 전후의 본·미확인 이력을 확인한다. `src/lib/serverShareAlertScan.test.ts`, `src/lib/matchPoolRedaction.test.ts`는 회귀 실행하고 신규 `src/lib/serverAlertDispatch.test.ts`로 cron/즉시 전송, 수신자 간 독립성, 설정 실패, 로그 보존·정리를 확인한다.
- 신규 `e2e/team-hidden-match.spec.ts`에서 `e2e/team-share-visible.spec.ts`의 두 계정 팀 구성 방식을 재사용한다. 양쪽 유형에 매칭되는 팀원 공유 건과 본인 대조군을 만든 뒤 팀원 건 숨김 → 열린 상세·양쪽 목록 `매칭 N`·알림 감소 → 해제/재공유 → 복귀를 확인한다. 원본 소유자와 본인 소유는 영향을 받지 않아야 한다. 동일 사용자 두 번째 세션의 숨김/해제, 직접·알림 URL, DELETE prune·진행 중 응답, 이미 봄/제외한 쌍, 외부 매칭 총수·후보 유지도 확인한다. 격리 DB에서 수행하고 종료 후 해당 격리 환경의 테스트 사용자·데이터를 정리한다.
- 완료 기준은 상세와 카운트가 동일한 내부 적격 후보를 사용하고(상세 표시 상한은 기존대로), 인앱·서버 푸시 모두 숨김 후보를 무시하는 것이다. 두 계정의 실제 브라우저 전환과 푸시 후보 테스트, `npm run test:unit`, `npm run lint`, `npm run build`, 대상 E2E가 통과해야 한다. 구현 전 관련 Next.js 로컬 가이드를 읽고, Codex가 완료 검증을 수행한다.

## 10 — 신규 고객 등록 순서 변경 (2026-12-12 최종 재검증 · 10 통과)

상단 작업 순서표의 10-a~10-c 대기 문구보다 이 판정을 우선한다. 10-a 직접 입력과 10-b 대화 전환은 통과했고 10-c는 사용자 결정에 따라 로컬 검증으로 마쳤다. 전체 흐름 E2E와 실기기 음성은 이월한다.

### ① 작업 개요

신규 고객 직접 입력과 대화 입력을 연락처 → 거래종류 → 매물유형(방·화장실·평형 포함) → 금액 → 희망지역 → 입주일 → 조건 → 메모 순으로 맞춘다.
9번의 최대 7장·거래와 금액 통합 기준을 아래 기준으로 대체한다. 기존 단계의 미검증 기록은 유지한다.

### ② 공통 기준과 영향 범위

| 상태 | 두 방식의 카드 ID 순서 | 수 |
| --- | --- | --- |
| 일반 | `contact → deal → type → money → location → moveIn → conditions → memo` | 최대 8장 |
| 건물 | `contact → type → money → location → moveIn → conditions → memo` | 7장, 조건은 선택 엘리베이터만 |
| 토지 | `contact → type → money → location → memo` | 5장 |

유형을 아직 모르면 거래종류를 먼저 묻는다. 토지·건물이 확정되면 매매로 고정하고 이미 거친 거래 카드를 목록·뒤로가기·진행률에서 제외한다. 미리 유형이 정해진 경우 처음부터 생략한다. 금액은 항상 유형 뒤에서 입력한다.

수정 파일은 아래 단계별 목록으로 한정한다. 호출부 확인용 파일은 `src/app/customers/new/page.tsx`, `src/components/RegistrationStepper.tsx`(ID 기반 이동·카운터·확인 행 이동), `src/components/CustomerForm.tsx`, `src/lib/registrationFlow.ts`, `src/lib/customerValidation.ts`, `src/lib/customerFromDraft.ts`, `src/lib/dealTypeMoney.ts`, `src/lib/intakeParse.ts`다. 공통 Stepper의 순서 하드코딩 없이 고객 단계 정의로 처리한다.

### ③ 구현 순서와 파일별 변경

#### 10-a — 직접 입력 순서·정책

- `src/lib/registrationReview.ts`의 `customerSteps`에서 일반 거래 `deal`은 `dealType`만, `money`는 `deposit/depositTo/monthlyRent/monthlyRentTo`만 담당한다. 질문 제목도 분리한다. `customerReviewRows` 순서와 수정 대상 ID를 맞춘다. 고정 매매는 유형 행에 표시하고 사라진 거래 카드로 이동하는 행이나 재선택 표시가 남지 않게 한다. `CUSTOMER_DEPENDENCIES`와 필수 누락 이동을 확인한다.
- `src/components/CustomerRegistrationFlow.tsx`와 `src/components/CustomerFormFields.tsx`에서 기존 `part="money"`를 별도로 렌더링하고 `deal`의 금액 동시 노출을 제거한다. 거래 선택 확정 시 기존 `requestAdvance`로 한 번 이동한다. 유형별 추가 입력과 확인 화면 복귀를 유지한다. 일반 유형으로 돌아와 거래가 비면 금액 전에 거래를 다시 선택하도록 안내·이동한다. 일반 유형 간 변경은 유효한 거래를 유지한다.
- 2026-12-12 사용자 결정에 따라 신규 직접 입력은 `roomTypesForDeal` 필터를 유지한다. 월세·전세를 고르면 토지·건물은 목록에서 빠진다. 토지·건물은 거래 카드에서 매매를 먼저 고른 뒤 선택한다.
- `src/lib/customerFormDraft.ts`의 `applyCustomerRoomType` 옵션 `clearRentOnLandOrBuilding`은 대화의 강제 전환과 같은 정책을 적용하는 방어용 처리로 단위 테스트에서 검증한다. 임대 상태에서 토지·건물이 들어오면 매매로 고정하고 보증금·월세 범위와 무보증 플래그를 초기화해 매매가를 새로 받는다. 기존 매매 금액과 옵션 없는 수정 폼 동작은 유지한다. 실제 대화 기록 정리는 10-b에서 처리한다.
- 거래 카드에서 사용자가 직접 재선택할 때는 `applyCustomerDealType → applyDealTypeToMoney`를 그대로 쓴다. 월세·전세 → 매매는 보증금을 매매가로 유지하고 월세를 제거하며 매매 → 월세는 전액 초기화한다. 유형에 따른 강제 전환과 구분한다.
- `src/lib/registrationFlow.test.ts`, `src/lib/customerFormDraft.test.ts`의 관련 기대값과 정책 테스트를 함께 갱신한다. 10-b 전까지 공유 단계 변경으로 대화 카드 매핑이 미완성임을 기록하고 두 단계 사이에 배포하지 않는다.

#### 10-b — 대화 카드 정렬

- `src/lib/customerTalkCards.ts`의 `CustomerTalkCardId`에 `money`를 추가하고 `VOICE_KEY_CARD`에서 `dealType → deal`, `money → money`로 분리한다. `customerSteps`를 순서·누락 판정 기준으로 유지한다. `HOLD_CARDS`의 거래 대기를 금액으로 옮겨 거래 확정은 즉시, 금액은 기존 2초 대기 후 이동한다.
- `src/lib/intakeSteps.ts`의 `CUSTOMER_GUIDE_BASE`에서 거래 질문을 유형 앞으로 옮긴다. `talkGuideSteps`의 유형별 추가 질문·생략과 `priorStepsMerged`의 선행 문맥을 확인한다. `buildIntakeFromSteps`는 고객 토지·건물에서 거래 기록이 없어도 매매를 명시한다. 가이드에서 제외되는 원래 거래 기록과 금액 출처를 병합 전에 확인해 10-a와 같은 강제 전환 정리를 적용한다. 이후 새로 말한 매매가·범위는 유지한다.
- `src/components/IntakeTalkModal.tsx`의 고객 카드 확정 시 기존 보증금을 매매가로 다시 표기하는 분기를 고친다. 거래 덮어쓰기 전 이전 상태로 판정하고 기록·표시·참조·최종 반영과 수동 전환을 일치시킨다. 일반 유형 복귀 시 과거 임대 금액이나 자동 확정 거래가 되살아나지 않게 한다. 명시적 거래 변경은 기존 금액 유틸을 재사용한다. 가이드가 줄어도 현재 질문 ID를 유지하고 이전·재녹음·수동 이동 시 중복 이동을 막는다.
- `src/lib/customerTalkCards.test.ts`, `src/lib/intakeSteps.test.ts`의 순서·음성 키·필수 누락·대기·병합 기대값을 갱신한다. 기존 월세 제거 검사는 실제 초안 필드 `monthlyRent`와 `monthlyRentTo`를 검사한다.

#### 10-c — 테스트·검증

- 위 네 단위 테스트 파일에서 일반·토지·건물별 예상 ID 배열을 명시하고 양쪽 실제 결과와 비교한다. 유형 미선택 시 거래 필수, 거래만으로 통과, 금액 누락은 금액 카드에서 차단, 월세 무보증·상하한, 전세·월세 각각에서 토지·건물 각각으로 변경, 새 매매가 재입력, 일반 복귀, 명시적 거래 재선택, 확인 행 수정과 카운터를 검증한다.
- 9-d와 동일하게 격리 환경이 없어 `e2e/customer-talk-cards.spec.ts`는 미실행 상태로 보존한다. 직접 입력·대화 전체 흐름의 E2E 보강과 실행은 이월한다. 유형 하위 질문부터 금액·확인 화면까지, 진행률·뒤로가기·고정 매매·금액 재입력·거래 재선택, 분할 발화·AI 요청 0건·자동 저장 없음을 확인한다.

### ④ 위험과 금지 사항

카드만 재배열하면 실제 음성 질문 순서와 병합 문맥이 어긋난다. 사라진 거래 카드로 확인 행이 연결되거나 자동 이동이 유형을 건너뛰는 경우를 차단한다. 신규 고객 외 수정 폼·메시지·사진·매물 등록 순서와 정책, 공통 금액 유틸 정책, 저장 형식·API·DB·환경 파일은 변경하지 않는다. 마이크는 규칙 기반만 유지한다. 커밋·푸시·배포 제외.

### ⑤ 완료 기준과 실행

2026-12-12 Codex 최종 확인. `IntakeTalkModal`에서 재녹음·음성 취소로 유형을 지워도 `landSeenRef`와 `autoLandDealRef`가 유지된다. 일반 유형 복귀 시 자동 매매·금액이 삭제되고 거래 재선택이 필요하다. 전환 분기 메모리 검증 8건 통과. `npm run test:unit`은 샌드박스의 `os.userInfo` ENOMEM으로 기본 실행이 중단돼 해당 프로세스에서만 임시 사용자명을 적용해 1,355건 통과했다. `npm run lint` 오류 0건·경고 16건, `npm run build` 성공. 상세 기록은 `docs/WORK_REPORTS/2026-12-12-customer-order-10.md`에 있다.

이월 항목은 실기기 음성과 격리 환경에서의 `npm run test:e2e -- e2e/customer-talk-cards.spec.ts e2e/register-choice-ui.spec.ts e2e/intake-talk-wizard.spec.ts`다. 이번에는 E2E와 정리 명령 모두 미실행이다. 추후 E2E 종료 후 같은 격리 대상에서 `npm run cleanup:e2e-users`, `npm run cleanup:test-data`를 실행한다.

## 9 — 신규 고객 대화 입력을 직접 입력과 같은 최대 7장으로 통합 (이전 기준, 순서·장수는 10번 우선)

### ① 작업 개요

신규 고객의 대화 입력을 일반 주거 유형 기준 12장에서 직접 입력과 같은 최대 7장으로 묶고 유형별 생략과 필수 판정을 맞춘다.
필수값 확정 후 자동 이동하되 이어 말하기와 이전 수정 내용을 보존하고, 첫 화면에서 직접 입력 바로 뒤에 대화로 입력을 배치한다.

### ② 정확한 파일 경로

- 9-a 신규 `src/lib/customerTalkCards.ts`, `src/lib/customerTalkCards.test.ts`. 9-c에서도 이동 정책과 테스트를 이 두 파일에 추가한다.
- 9-b 수정 `src/lib/intakeSteps.ts`, `src/lib/intakeSteps.test.ts`, `src/components/IntakeTalkModal.tsx`. 9-c에서 같은 모달에 이동·보존을 연결한다.
- 9-d 수정 `src/hooks/useIntakeApply.tsx`, `src/components/IntakeSourceBar.tsx`. 신규 `e2e/customer-talk-cards.spec.ts`. 모의 인식 이벤트 확장이 필요할 때만 `e2e/helpers.ts`를 수정한다.
- 읽기 전용 호출부와 기준은 `src/app/customers/new/page.tsx` → `src/components/CustomerRegistrationFlow.tsx` → `src/components/RegistrationStepper.tsx` 및 위 훅, `src/components/CustomerFormFields.tsx`, `src/lib/customerFormDraft.ts`, `src/lib/customerValidation.ts`, `src/lib/registrationReview.ts`, `src/lib/registrationFlow.ts`, `src/lib/intakeParse.ts`, `src/lib/talkSession.ts`. 매물 대조는 `src/app/properties/new/page.tsx`, `src/components/PropertyRegistrationFlow.tsx`, `e2e/intake-talk-wizard.spec.ts`.

### ③ 파일별 변경 로직과 구현 순서

승인 후 9-a → 9-b → 9-c → 9-d 순으로 한 번에 한 단계만 구현한다. Claude는 해당 구현과 테스트 작성을 맡고 Codex 검증 통과 후 다음 승인 범위로 이동한다.

#### 9-a — 단계·필수 판정 통일

**2026-12-12 Codex 재검증 완료.** 조건 목록·표시 항목 제공과 회귀 테스트 3건 보완 확인. 180조합 직접 대조 일치, 관련 17/17 및 전체 1327/1327 통과, lint 오류 0·경고 16, build 성공. 9-b 시작 가능. 실행 환경 조치는 `docs/WORK_REPORTS/2026-12-12-customer-talk-9a.md` 참조.

- 신규 모듈에서 확정된 음성 레코드를 `buildIntakeFromSteps`로 합치고 `createCustomerFormDraft`와 `applyIntakeToCustomer`를 이용해 판정용 초안을 만든다. 유형 적용 때 자동으로 채운 방·화장실 기본값이 미인식 필수값을 대신하지 않도록 직접 입력의 초기화 및 명시 응답을 구분한다.
- `customerSteps`로 순서·제목·분모를 구하고 `customerMissingFields`, `stepFieldsOf`, `firstMissingInStep`으로 수동 다음과 자동 이동에 쓸 누락값을 계산한다. 표시할 선택 항목까지 필수 필드 목록으로 제한하지 않는다. `customerConditions`와 `visibleCustomerConditions`를 재사용한다.

| 직접 입력 ID | 한 장에 표시할 음성 키 | 판정과 생략 |
| --- | --- | --- |
| contact | name, phone | 고객명 선택, 연락처 필수. 전화번호만 말해도 진행 |
| type | roomType, roomBath, usableArea, buildingKind, landCategory | 유형별 방·화장실·평형 및 건물 종류 적용. 토지 지목은 선택 |
| deal | dealType, money | 토지·건물은 매매 고정으로 금액만 질문. 월세·무보증·단일·범위 검증 유지 |
| location | location | 희망지역 복수 선택 유지 |
| moveIn | dates | 토지 생략, 건물 유지. 단일일·기간 및 기존 선택지 유지 |
| conditions | flags, elevator | 상가·사무실 대출 생략, 보증보험은 거래·보증금 조건 적용. 엘리베이터 선택, 건물은 이 항목만, 토지는 카드 생략 |
| memo | notes | 메모 선택. 빈 값으로 확인 가능 |

- 단위 테스트에서 같은 입력의 직접·음성 단계 ID, 누락값, 분모를 대조한다. 일반 주거·상가·사무실·건물·토지, 유형 미정→확정, 일부 방/화장실, 보증보험 경계와 무보증을 포함한다.

#### 9-b — 음성 카드 통합

**2026-12-12 Codex 2차 재검증 완료.** 단위 1336/1336, lint 오류 0·경고 16, build 성공. 9-c 시작 가능. 상세는 `docs/WORK_REPORTS/2026-12-12-customer-talk-9b.md` 참조.

- 지목 생략, 번호 단독 정지, 이름만 입력 시 번호 청취, 신규 고객 전용 이름 생략 옵션 확인. 수동 이동과 다음/건너뛰기 표시 모두 9-a의 `customerTalkCardMissing` 사용.
- 카드 안 이동·이전·다음에서 목표 키를 즉시 기록하고 가이드 변경 시 같은 키 → 같은 카드 첫 키 순으로 복원한다. 위치 함수 3건 통과. 모달 코드 별도 실행으로 “아파트 방3 화장실2” 후 usableArea 유지와 “25평” 확정, “아파트” 후 roomBath, “토지” 후 landCategory 확인.

- 모달의 `kind === "customer" && waitForNext` 경로만 전환한다. 카드 ID와 카드 안에서 받을 음성 키를 분리한다. `talkGuideSteps`의 개별 키와 `parseIntakeStepChain`의 시작 인덱스는 파싱용으로 유지한다. 카드 번호를 파서 인덱스로 넘기지 않는다.
- `intakeSteps.ts`에서 고객 카드 안의 한 번 발화와 나눠 말한 결과를 키별로 병합한다. 이름 없이 번호, 이름+번호, 유형+방+화장실+평형, 거래+금액, 조건+엘리베이터를 처리한다. 선택 항목이나 이미 채운 첫 키가 다음 답을 가로채지 않게 한다. 다른 카드로 남은 문장을 임의 배정하지 않는다.
- 모달의 안내·예시·진행 표시·확정값·실시간 미리보기·이전/다음·마지막 확인을 카드 기준으로 바꾼다. `applySteps`가 개별 키 하나의 완료로 청취를 끝내지 않게 한다. 유형 변경 시 ID로 현재 위치를 유지한다. 이 단계는 수동 다음으로 검증하고 파서 단위 테스트를 추가한다.

#### 9-c — 자동 이동과 입력 보존

- 신규 모듈에서 정지·즉시 이동·대기 후 이동·확인 전환을 구분하고 모달에서 실행한다. 현재 카드에서 새 최종 인식이 들어오고 누락이 없을 때만 한 번 진행한다. 중간 인식, 단순 진입, 이전으로 돌아온 기존 값, 선택 항목만 있는 빈 카드로는 이동하지 않는다. 선택은 직접 다음/확인으로 생략 가능하다.
- 금액·희망지역·입주희망일·메모는 마지막 발화 후 기존 `TALK_FIELD_HOLD_MS`(2초)를 기본안으로 쓴다. 발화가 이어지면 예약을 취소하고 최종 결과 병합 후 다시 센다. 금액 상한·추가 동·종료일·메모 뒷문장을 보존한다. 필수 누락이나 미완성 범위는 대기 만료로 통과시키지 않는다. 메모 확정 후 `handleApply`로 기존 입력 내용 확인 화면까지만 이동한다.
- 기존 `waitForNext`의 대기 차단과 개별 항목 자동 정지를 고객 카드에서만 조정한다. 이전·수동 다음·정지·재녹음·오류·닫기·백그라운드 전환 시 예약을 취소하고 지난 인식 세션의 늦은 이벤트와 중복 이동을 막는다. 다음 카드 청취는 기존 권한·자동 시작 조건을 따른다.
- `settleTake`, `stepsRef`, 메모 초안과 최종 반영 경로를 일치시킨다. 이전 카드에서 수정할 하위 항목을 선택할 수 있게 하고 명시적 수정·삭제는 해당 값에만 적용한다. 유형·거래 변경으로 무효인 값은 제거하거나 직접 입력과 같은 재선택으로 처리한다. 다른 카드의 유효값은 유지한다. 미지원·권한 거부 시 `continueManually`로 확정값을 넘긴다. 단위 테스트로 이동 조건·취소·재진입을 검증한다.

#### 9-d — 선택 순서 변경과 회귀 검증

- `RegistrationStepper`가 이미 직접 입력을 먼저 렌더링한다. 훅에서 신규 고객 stack에만 순서를 지정하고 `IntakeSourceBar`에서 talk → message → photo 순으로 렌더링한다. 기존 버튼 문구·아이콘·동의·초안 초기화 확인·클릭 연결을 유지한다. 공통 배열은 변경하지 않는다.
- 신규 Playwright 테스트에서 `prepareIntakeE2ePage`, `emitTalkStep`을 재사용한다. 기존 매물 테스트는 구 버튼명과 시작 절차를 사용하므로 현재 화면을 대조하고 새 테스트에 매물 대조 사례를 포함한다. 기존 실패는 재현 근거와 함께 분리 기록한다.

### ④ 금지·범위와 사용자 결정

- 기본 승인 대상은 신규 고객만이다. 매물 등록에도 `waitForNext: true` 대화 카드가 있다. **매물도 매물 직접 입력 단계에 맞춰 통합·자동 이동·순서 변경할지는 사용자 별도 결정**으로 남긴다. 9번 전체 승인에도 매물 변경은 포함하지 않는다.
- 마이크는 Web Speech API와 규칙 파서만 사용한다. DeepSeek·인테이크 AI 호출, 음성 원문 로그·영속 저장, 직접 입력 정책·기타 grid·메시지·사진 처리·공유·중복 검사·저장 방식 변경 금지. 자동 등록 금지. 환경 파일·운영 DB·마이그레이션·커밋·푸시 제외.

### ⑤ 테스트와 완료 기준

- 구현 전 해당 Next.js 로컬 가이드를 확인한다. Codex가 9-a~c 각 단계의 관련 단위 테스트와 변경 경로를 검수하고 라이브러리 변경 시 및 최종 통합 시 `npm run test:unit`, `npm run lint`, `npm run build`를 확인한다.
- 9-d에서 격리 환경으로 `npm run test:e2e -- e2e/customer-talk-cards.spec.ts e2e/intake-talk-wizard.spec.ts`를 실행한다. 종료 후 같은 격리 대상에서 `npm run cleanup:e2e-users`, `npm run cleanup:test-data`를 실행한다. 격리 미확인·skip·실기기 미검증은 통과로 기록하지 않는다.
- 고객 화면 순서와 각 버튼 연결, 최대 7장 및 유형별 생략, 누락 차단, 연속·분할 발화, 대기 중 추가 입력, 이전 수정·정지·수동 다음과 타이머 경합, 권한 거부 시 값 보존, 메모 생략·확인 1회·자동 저장 없음, 마이크 AI 요청 0건, 매물 기존 순서·수동 이동 유지까지 확인한다. 실제 모바일 마이크 권한·청취 재시작은 모의 인식 결과와 별도 기록한다.

## PLAN 23 — 고객·매물·협업 매칭 공통 우측 액션 및 미읽음

승인 시안: 기존 68px 거래 색 블록, 상단 공유 라벨, 주소/희망지역·핵심정보·조건 뱃지·우측 금액 및 등록자 정렬 유지. 내/팀 매물은 우측 상단 네비→전화, 고객은 전화, 협업 매칭 고객/매물은 메시지→공개 동의 업무 전화. 버튼 아래 조건 뱃지는 전폭 사용.
- `CustomerListCard.tsx`, `PropertyListCard.tsx`, `PropertyListAddress.tsx`, `TeamPropertyGroupCard.tsx`, `PropertyListPhoneButton.tsx`: 액션 상단 정렬, 주소 자체 네비 유지, 별도 네비와 전화 선택 유지.
- `NetworkMatchSection.tsx`, 새 `NetworkMatchCompactCard.tsx`, 양 상세 페이지: 공개 DTO 전용 목록/미리보기, 기존 신선도 검증·스와이프·제외·문의 및 연락 동의 유지. 외부 주소는 동까지만, 네비 제거. 공개되지 않은 조건은 숨김.
- `propertyInquiry.ts`, 기존 unread API, `inquiryUnread.ts`, `InquiryUnreadSync.tsx`: 기존 미읽음 방을 참여자 자신의 기준 ID와 상대 불투명 공개 ID로 연결, 읽음·계정 전환·갱신에 기존 집계 재사용. 상대 원본 ID/계정/연락처/메시지 본문 추가 노출 금지. 0 숨김/99+.
- DB·운영 환경·비밀·공유/매칭 자격과 주소 공개 정책 변경 금지. 기존 E2E의 주소 내 아이콘 기준을 독립 버튼/44px 터치 기준으로 갱신, 신규 집계 단위 검증; lint/build/unit 및 가능한 격리 UI 320/430 검수. 실제 운영 DB E2E 미실행 시 명시. 검증 실패 시 커밋/푸시 보류.

## PLAN 24 — 첫 메시지 전송·채팅 본인 기록 미니 카드
- 상세 기획 및 완료 기준: [docs/PLAN_24.md](docs/PLAN_24.md).

## PLAN 25 — 채팅 실시간 수신 및 조회 비용 최적화
- [실행 계획 및 검수](docs/PLAN_25.md)
