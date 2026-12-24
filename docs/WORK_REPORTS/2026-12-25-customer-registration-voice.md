# 고객 등록 대화 입력 디자인 결정 기록

2026-12-25 · 제출 브랜치 `design/customer-registration-8` · 기준 `main`의 `66e95d3`

## 확정 범위

- [인수인계 문서](../DESIGN_APP_HANDOFF.md)와 [진행표](../DESIGN_WORKFLOW.md)에 등록 완료 K안, 등록 취소 B안, 마이크 사용 확인 B안 및 매매 아파트의 대화 입력 1/8부터 6/8까지 선택한 시안을 기록했다. [공통 모달 지침](../UI_GUIDELINES.md#저장취소-등-공통-확인-모달)은 다른 모달마다 시안을 다시 검토하도록 한다.
- [희망 옵션 필요 여부 C안](../design-mockups/customer-registration/confirmed/talk-options-need-C.png)과 [옵션 선택 C안](../design-mockups/customer-registration/confirmed/talk-options-C.png)을 두 질문으로 분리했다. 필요할 때만 가전 5개를 보여 주고 [한 개](../design-mockups/customer-registration/confirmed/talk-options-C-one.png) 또는 [여러 개](../design-mockups/customer-registration/confirmed/talk-options-C-multi.png)를 음성과 터치로 고친다. 무관과 건너뛰기를 구분한다.
- 제출 대상은 확정 화면 PNG 27개와 이 보고서를 포함한 문서 4개다. 서비스, 운영 DB, 배포 설정은 변경하지 않는다.

## 검증

- Codex가 로컬 시안으로 320·360·390·430px에서 선택 전후의 배치와 16px 파형 간격을 확인했다. 모의 인식 뒤 터치로 항목을 추가·해제하고, 이전으로 필요 여부 질문에 돌아가는 동작과 다음으로 7/8에 진입하는 동작을 확인했다.
- 기준 커밋의 소스로 별도 검증했다. 단위 테스트 2,680개 통과, lint 오류 0개와 경고 18개, 빌드 통과. 별도 TypeScript 검사에서는 기존 오류 199건이 남아 있고 증가분은 없다.
- 등록 서비스 적용, 실제 마이크 인식, 실기기, 서비스 E2E 및 운영 배포 검증은 이번 범위에서 진행하지 않았다.
- 다음 검토는 매매 아파트 기준 대화 입력 7/8 고객 연락처다. 전세보증보험과 주차 등 다른 거래 유형에만 나오는 질문은 별도로 결정한다.
