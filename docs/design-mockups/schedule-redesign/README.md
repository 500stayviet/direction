# 일정 등록·불러오기·상세 개편 — 승인 시안 (2026-12-18)

구현 기준은 `docs/SCHEDULE_REDESIGN_SPEC.md`와 `PLAN.md`의 [K]이다. 시안과 명세가 다르면 명세를 따른다.

| 파일 | 내용 | 적용 단계 |
|---|---|---|
| s1-input-visit-contract-balance.png | 입력 화면: 방문·계약·잔금 (연락처 칸, 불러온 카드, 공동중개 상호·연락처) | K-1, K-4 |
| s2-input-movein-outing-other.png | 입력 화면: 입주·임장·기타 (임장·기타는 이름 칸 없이 연락처만) | K-1, K-4 |
| s3-load-sheet-match-tabs.png | 불러오기 하단 시트: 매칭 / 내 것 / 팀(최근) 탭 | K-2 |
| s4-list-address-line.png | 저장 후 목록: 계약·잔금·입주도 금액 아래 주소 한 줄 | K-3 |
| s5-detail-contract.png | 저장 후 상세(방문 외): 고객·매물·공동중개 묶음, 각각 전화/네비 | K-3 |
| s6-detail-visit-final.png | 방문일정 상세 최종: 원룸·투룸·아파트, "매물 정보" 기본 접힘 | K-3 |
| s7-visit-register-edit.png | 방문일정 등록(①)·수정(③). 가운데 ②는 s8로 대체됨 | K-4 |
| s8-visit-property-direct-input.png | 방문 매물 직접 입력 최종: 시간 → 공동중개 → 거래·금액 → 주소, 상세 기본 접힘 | K-4 |

- 시안 속 이름·전화·주소는 모두 가짜 예시다.
- 옵션 칩에는 "+" 추가 칩을 두지 않는다 (s8 반영).
- 폐기된 중간 시안(상세에 비밀번호·연락처·주소를 넣은 안, 주소 칸에 호실을 함께 넣은 안)은 저장하지 않았다.
