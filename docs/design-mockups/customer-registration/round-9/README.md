# 고객 등록 · 2/8 방 수 간소화 시안

[앞선 평면도](../round-8/README.md)에서 가구와 여러 배경색을 덜어낸 비교 기록이다. 방 수는 [원래 C안 · 방만 표시](../round-7/README.md)로 선택했다.

[현행과 세 안](compare.png) · [전체 화면](full.png) · [3룸+](plus.png) · [직접 눌러보기](index.html)

| 안 | 아파트 | 3룸+ | 320px | 390px의 버튼 크기 |
| --- | --- | --- | --- | --- |
| D1 | [보기](D1-apt.png) | [보기](D1-plus.png) | [보기](D1-320.png) | 107×72px, 그림 아래에 숫자 |
| D2 | [보기](D2-apt.png) | [보기](D2-plus.png) | [보기](D2-320.png) | 107×49px, 숫자 옆에 작은 그림 |
| D3 | [보기](D3-apt.png) | [보기](D3-plus.png) | [보기](D3-320.png) | 56×47px, 숫자만 한 줄에 배치. 폭 330px 미만은 두 줄 |

**D2 추천.** 파란 칸으로 방 수를 나타내고 거실과 주방은 여백과 ㄱ자 선으로 표시한다. 기존 C2의 버튼 높이 100px에서 49px로 줄였다. 숫자는 세 안 모두 16px이다. [3개 선택 후](D2-picked.png)에는 기존처럼 그림이 사라지고 선택값만 남는다. 화장실 수가 이어지며 다시 누르면 선택지가 펼쳐진다.

시안의 shadcn/ui Button에만 [그림](CountIcon.jsx.txt)과 [스타일](plan.css)을 적용했다. 유형별 방 수와 안내 문구, 순서, 입력값 및 선택 동작은 유지한다. [라이선스](../round-1/LICENSES.txt) · [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-registration-count-simple.md)
