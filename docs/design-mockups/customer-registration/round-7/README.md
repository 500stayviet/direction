# 고객 등록 · 2/8 매물 유형 안의 방 수

[첫 화면 C](../round-1/C-home.png) → [거래종류 F1](../round-5/README.md) → [매물 유형 B](../round-6/README.md) → **[방 수 C · 방만 표시](C-apt.png)**까지 선택했다(2026-12-23). 방 수는 2/8 안에 둔다. 거실·주방·가구를 그리지 않고 방 수만큼 나눈 선 그림을 숫자 위에 표시한다. [선택 직후](C-picked.png)에는 그림을 접고 숫자를 남긴다.

[전세 아파트 비교](compare.png) · [전체 화면](full.png) · [3룸+ 비교](plus.png) · [직접 눌러보기](index.html)

| 안 | 아파트 | 320px | 3룸+ | 3개 선택 직후 | 390px에서의 배치 |
| --- | --- | --- | --- | --- | --- |
| 현행 | [보기](current-apt.png) | [보기](current-320.png) | [보기](current-plus.png) | [보기](current-picked.png) | 3×2, 높이 44px |
| A | [보기](A-apt.png) | [보기](A-320.png) | [보기](A-plus.png) | [보기](A-picked.png) | 옅은 파랑 3×2, 높이 54px |
| B | [보기](B-apt.png) | [보기](B-320.png) | [보기](B-plus.png) | [보기](B-picked.png) | 6열, 높이 49px. 화면 폭 350px 미만은 3×2 |
| C | [보기](C-apt.png) | [보기](C-320.png) | [보기](C-plus.png) | [보기](C-picked.png) | 3×2, 높이 71px. 방 개수만큼 칸을 그린 그림과 숫자 |

**C 선택.** 390px 기준 3열 2행, 버튼 높이 71px, 파란 선 그림 28×24px, 숫자 16px이다. 버튼 수와 초점 순서, 선택 후 자동 진행을 유지한다. [시안 직접 열기](form.html?v=C&count=C&section=count)

## 적용 시 참고

- CustomerRegistrationFlow의 typeChildren과 CustomerFormFields의 CustomerTypeInline을 따른다. 아파트·오피스텔은 1~6개, 3룸+는 3~8개다. 투룸은 방 2개로 고정한다. 기존 입력 필요 표시는 유지한다.
- 방 수를 고르면 한 칸으로 접히고 화장실 수가 열린다. 방 수를 다시 누르면 선택지를 펼친다. [화장실 수 A · 샤워기와 함께 확정](../round-11/README.md)했으며 접힌 상태에서는 절반 너비로 나란히 놓는다.
- shadcn/ui Card, Badge와 InlineChoice의 방 수에 연결한 Button으로 렌더링했다. [스타일](count.css) · [C안 그림](CountIcon.jsx.txt) · [라이선스](../round-1/LICENSES.txt) · [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-registration-room-count.md)
