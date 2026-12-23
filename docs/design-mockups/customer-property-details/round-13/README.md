# 2번 상세 A · 주소와 전화번호 칸 분리

2026-12-23 · [이전과 비교](old-new.png) · [전화 한 개와 두 개](A25-inputs.png) · [화면 크기와 색상 전환](index.html)

**A25 하늘색 예시, 선택 대기.** 고객명과 고객 전화, 매물 주소와 각 전화번호를 독립된 칸으로 분리했다. 배경색은 같은 색이다. 전화가 두 개면 임차인과 임대인을 한 행에 나란히 놓고 각각의 칸 전체를 해당 번호에 연결한다. 전화가 한 개면 한 행 전체를 쓴다.

390px에서 주소와 단일 연락처는 너비 354px, 두 번호는 각각 174px다. 가로·세로 간격은 6px다. 연락처 칸이 165px 이하라면 아이콘을 역할명 옆으로 옮겨 번호를 한 줄로 유지한다. 390px 전체 입력에서 매칭 시작점은 고객 606px, 매물 625px로 직전 예시보다 각각 5px 내려간다.

| 안 | 공통 배경 | 전체 입력 | 기본 입력 | 개별 원본 |
| --- | --- | --- | --- | --- |
| A24 아이스 블루 | `#EEF6FF` | [두 전화](A24-full-pair.png) | [한 전화](A24-short-pair.png) | [고객](A24-full-customers.png) · [매물](A24-full-properties.png) |
| A25 하늘색 | `#D8EBFF` | [두 전화](A25-full-pair.png) | [한 전화](A25-short-pair.png) | [고객](A25-full-customers.png) · [매물](A25-full-properties.png) |
| A26 파우더 블루 | `#BDDDFB` | [두 전화](A26-full-pair.png) | [한 전화](A26-short-pair.png) | [고객](A26-full-customers.png) · [매물](A26-full-properties.png) |
| A27 소프트 블루 | `#9AC5F4` | [두 전화](A27-full-pair.png) | [한 전화](A27-short-pair.png) | [고객](A27-full-customers.png) · [매물](A27-full-properties.png) |
| A28 물빛 | `#D1F2FA` | [두 전화](A28-full-pair.png) | [한 전화](A28-short-pair.png) | [고객](A28-full-customers.png) · [매물](A28-full-properties.png) |
| A29 민트 | `#CCF1E6` | [두 전화](A29-full-pair.png) | [한 전화](A29-short-pair.png) | [고객](A29-full-customers.png) · [매물](A29-full-properties.png) |
| A30 연보라 | `#E2E3FF` | [두 전화](A30-full-pair.png) | [한 전화](A30-short-pair.png) | [고객](A30-full-customers.png) · [매물](A30-full-properties.png) |
| A31 크림 | `#FFF1D7` | [두 전화](A31-full-pair.png) | [한 전화](A31-short-pair.png) | [고객](A31-full-customers.png) · [매물](A31-full-properties.png) |

[파랑 비교](single.png) · [다른 밝은 색](more.png) · [매칭 하단](A25-full-end-pair.png) · [320px 고객](A25-full-customers-320.png) · [320px 매물](A25-full-properties-320.png)

[스타일](colors.css)과 [화면 파일](detail.html)은 [round-7 배치](../round-7/layout.css), [round-6 기본 스타일](../round-6/detail.css), [라이선스](../round-6/LICENSES.txt)를 함께 유지한다. 가상 자료를 사용하는 로컬 시안이다. [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-property-details-round-13.md).
