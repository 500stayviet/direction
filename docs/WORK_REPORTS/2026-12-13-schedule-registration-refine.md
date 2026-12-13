# 일정 등록 UX 간소화
- 사용자 승인 PLAN SCHEDULE-REGISTRATION-REFINE 1~5 구현. 첫 화면의 직접/대화 선택 분기 유지. 흰 카드, 직접 펜/대화 마이크 및 6종 컬러 아이콘, 대화는 즉시 채팅 내 번호 선택.
- 유형별 최소 입력: 방문 날짜/시간/고객/선택 매물 스케줄; 계약·잔금 날짜/시간/고객 또는 주소(공동중개 선택); 입주 날짜/시간/고객 또는 주소; 임장 날짜/시간/주소; 기타 날짜/시간/업무명/선택 내용. 고객/주소 직접 입력 및 목록 내 검색. 기존 일정 숨겨진 메모·종료시간·원본 동선 유지, 편집 취소는 상세로 복귀. 신규 optional jointBrokerage payload만 추가, DB 스키마 변경 없음.
- 채팅은 확정적 날짜/시간/짧은 이름·주소/공동중개/번호 등 자체 규칙, 복합 문장만 기존 일정 AI 한도 내 사용. 한도/실패 시 직접 입력으로 초안(메모 포함) 이전. 음성 인식 문자 자동 전송 유지, 말풍선 안 '읽기 중지', 전체 스피커 토글 유지, 중앙 오버레이 제거. 기존 일정 색 점 및 각 원본 화살표, 중복 경고에서 기존 일정 목록 유지. 월별 리스트/공휴일/팀공유/스와이프/전화 보존.
- 변경 파일: PLAN.md, src/components/{ScheduleAgendaComposer,ScheduleAgendaDetail,ScheduleIcons}.tsx, src/app/navi/page.tsx, src/app/api/schedule-ai/route.ts, src/lib/{scheduleAgenda,scheduleAgenda.test,types}.ts, e2e/schedule-agenda.spec.ts.
- 검증: Codex 직접 구현(Claude CLI 없음). 전체 unit 1546/1546, lint 오류 0(기존 경고 13), build 통과, diff check 통과. 별도 tsc 전수 실행은 기존 테스트 타입 오류가 있어 Next 빌드의 타입 검증 결과를 기준으로 함. 신규/기존 E2E 6개 목록 확인, 인증 DB 및 실제 브라우저 실행 불가로 테스트 본 실행·모바일 마이크/TTS·배포 검증 미실시. 운영 DB·비밀 설정 변경 없음, 실제 외부 AI 호출 없음. main 커밋·푸시 사용자 승인.
