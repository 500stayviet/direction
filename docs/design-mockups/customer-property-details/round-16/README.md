# 2번 상세 A38 · 내용 복사, 수정, 삭제

2026-12-23 · [상단 비교](headers.png) · [A38과 H2](old-new.png) · [안별 동작과 노출 조건](index.html)

**H2 추천, 사용자 선택 대기.** 가는 테두리로 각 버튼을 분리하고 아이콘과 글자를 나란히 둔다. 흰 바탕이라 A38 연락처의 연한 청회색과도 구분된다. 간결한 구성을 선호하면 H3에서 버튼 세 개를 한 줄로 묶어 볼 수 있다. H4는 수정을 강조하고 H5는 글자가 작아진다.

| 안 | 고객과 매물 | 내 항목 | 다른 팀원 등록 예시 |
| --- | --- | --- | --- |
| H0 기존 A38 | [두 화면](H0-full-pair.png) | [고객](H0-full-customers.png) · [매물](H0-full-properties.png) | [고객](H0-foreign-customers.png) · [매물](H0-foreign-properties.png) |
| H1 둥근 버튼 | [두 화면](H1-full-pair.png) | [고객](H1-full-customers.png) · [매물](H1-full-properties.png) | [고객](H1-foreign-customers.png) · [매물](H1-foreign-properties.png) |
| H2 아이콘과 글자 | [두 화면](H2-full-pair.png) | [고객](H2-full-customers.png) · [매물](H2-full-properties.png) | [고객](H2-foreign-customers.png) · [매물](H2-foreign-properties.png) |
| H3 한 줄 묶음 | [두 화면](H3-full-pair.png) | [고객](H3-full-customers.png) · [매물](H3-full-properties.png) | [고객](H3-foreign-customers.png) · [매물](H3-foreign-properties.png) |
| H4 수정 강조 | [두 화면](H4-full-pair.png) | [고객](H4-full-customers.png) · [매물](H4-full-properties.png) | [고객](H4-foreign-customers.png) · [매물](H4-foreign-properties.png) |
| H5 아이콘 아래 글자 | [두 화면](H5-full-pair.png) | [고객](H5-full-customers.png) · [매물](H5-full-properties.png) | [고객](H5-foreign-customers.png) · [매물](H5-foreign-properties.png) |

- H0는 직전 A38 분리형 시안이다. H1~H5는 상단 shadcn/ui Button의 모양과 터치 영역만 바꿨다. 고객은 수정·삭제, 매물은 내용 복사·수정·삭제 순서다. 팀원 등록 예시에서는 고객은 숨기기만, 매물은 내용 복사·수정·숨기기가 표시된다. 삭제 제한과 취소 흐름은 유지한다.
- 상단 작업 버튼의 터치 영역은 최소 44×44px다. 기존 H0의 높이는 38px였다. H2와 H4는 360px 미만에서 ‘숨기기’가 나올 때만 복사 아이콘을 생략하고 글자는 유지한다. A38 본문, 매칭과 고정 영역 위치는 유지한다.
- [H2 기본 입력](H2-short-pair.png) · [다른 팀원 등록](H2-foreign-pair.png) · [매칭 하단](H2-full-end-pair.png) · [320px 고객](H2-full-customers-320.png) · [320px 매물](H2-full-properties-320.png)

[변경 스타일과 아이콘](header.css) · [렌더링 파일](detail.html) · [A38 배경](../round-13/colors.css) · [배치](../round-7/layout.css) · [기본 스타일](../round-6/detail.css) · [라이선스](../round-6/LICENSES.txt) · [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-property-details-round-16.md). 가상 자료로 만든 오프라인 시안이다.
