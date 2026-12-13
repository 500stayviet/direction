# 일정 날짜→시간 한 입력칸 통합
- PLAN SCHEDULE-DATE-TIME: 사용자 승인 범위 구현. 신규 일정 6종 직접 등록/수정 및 레거시 고객 방문 동선 등록·수정에 ScheduleDateTimePicker 적용.
- 기존 고객등록 DatePicker 단일 달력 및 TimePicker 바퀴 재사용. 일정 opt-in 외부 제어 모드로 날짜 탭 즉시 시간창, 시간 확정 시만 ISO 날짜+시간 원자적 draft 반영, 뒤로 달력/취소 기존 값 유지. 현재 연도 달력 제목은 월만, 연도 경계는 년월, 입력 표기는 월일 요일 오전/오후 시:분. 일정 신규는 오늘 이후, 기존 과거일 수정 가능. 1년을 인위적으로 제한하지 않음.
- 일반 일정 00:00~23:59 및 1분 단위, 기존 레거시 방문 동선은 기존 8~23시, 정오 제외, 10분 단위와 도착시간 자동 산정 유지. 기존 고객/매물 등록의 달력 확인 버튼·기간 선택·시간 선택 기본 동작 유지. 추가 옵션의 종료시간/기존 데이터, 채팅/AI/공휴일/중복/공유 동작 변경 없음.
- 파일: src/components/{DatePicker,TimePicker,ScheduleDateTimePicker,ScheduleAgendaComposer}.tsx, src/app/schedules/{new,[id]}/page.tsx, src/lib/{scheduleAgenda,scheduleAgenda.test}.ts, e2e/{formHelpers,schedule-agenda.spec}.ts, PLAN.md.
- Codex 직접 구현, 단위 1548/1548, lint 오류 0(기존 경고 13), 프로덕션 build 및 git diff check 통과. E2E 관련 6개 테스트 목록 확인만 수행. 격리 인증 DB/실행 가능한 브라우저 부재로 실제 모바일 달력·시간 휠/로그인 E2E 검증 미실시. 운영 DB/환경변수 변경 없음. main 커밋·푸시 승인 완료.
