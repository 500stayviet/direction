# PLAN 16 — 공통 입력 결과 확인 및 인식 검증

사용자 승인: 직접·대화·메시지·사진 결과 화면은 기존 RegistrationStepper 확인 페이지 사용. 고객·매물 각각 기존 디자인·질문 순서·저장 검증 유지.

1. 메시지·사진 실패(인식된 업무 항목 없음 또는 분석 예외)는 빈 결과로 이동하지 않고 재입력 안내. 메시지 원문 유지. 기존 규칙→AI 보완 경로·권한·샘플 정책 유지.
2. AI가 보완한 값, OCR 엔진이 실제 반환한 전체 신뢰도가 70 미만인 사진의 인식값, 명시적인 서로 다른 거래종류/유형/금액/연락처/조건 후보는 확인 필요 표시. 필수 누락은 입력 필요 우선, 선택 누락은 미입력. 실제 적용되는 행만 표시. 별도 결과창·신뢰도 수치·자동 등록 금지.
3. 신규 등록 적용 시 미인식 방·화장실 기본값을 임의 확정하지 않고 누락으로 남긴다(투룸 방 2 고정 및 기존 정책 유지). 미인식 옵션은 없음 확정 금지. 추가내용과 기존 입력 호환, AI 보완 내용은 검토 필요.
4. 공통 행의 수정→수정 완료 시 해당 단계 확인 표시 해제, 다른 행 보존. 필수·확인·재선택 누락 시 등록 차단.
5. 대상: src/lib/intakeParse.ts, intakeAiClient.ts, registrationIntake.ts(신규), registrationFlow.ts 및 테스트; src/hooks/useIntakeApply.tsx, IntakeMessageModal, IntakePhotoPicker, 양쪽 RegistrationFlow, RegistrationStepper. e2e/register-choice-ui.spec.ts 공통 결과 회귀. 단위/lint/build/가능한 격리 검증. DB·비밀·운영 정책 변경 없음.

검증 결과: 단위 1,465건 전체 통과, lint 오류 0(기존 경고 16), build 성공, 격리 공통 확인·메시지 실패/충돌 및 저신뢰 OCR 텍스트 확인 흐름 통과. 실제 사진 OCR·인증 E2E·실기기 미검증. 상세: docs/WORK_REPORTS/2026-12-12-plan16-shared-review.md.
