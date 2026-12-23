# 고객 등록 · 2/8 화장실 수

[첫 화면 C](../round-1/C-home.png) → [거래종류 F1](../round-5/README.md) → [매물 유형 B](../round-6/README.md) → [방 수 C · 방만 표시](../round-7/README.md) → **화장실 수 A · 샤워기**를 유지한다. [방 수 C와 화장실 수 A 나란히 보기](../round-11/room-shower-apt.png)

[아파트 비교](compare.png) · [전체 화면](full.png) · [투룸](two.png) · [3룸+](plus.png) · [선택 직후](picked.png) · [직접 눌러보기](index.html)

| 안 | 전세 아파트 | 320px | 3룸+ | 투룸 | 화장실 2개 선택 직후 |
| --- | --- | --- | --- | --- | --- |
| 현행 | [원본](current-apt.png) | — | [보기](current-plus.png) | [보기](current-two.png) | [보기](current-picked.png) |
| A · 샤워기와 숫자 | [원본](A-apt.png) | [보기](A-320.png) | [보기](A-plus.png) | [보기](A-two.png) | [보기](A-picked.png) |
| B · 욕조와 숫자 | [원본](B-apt.png) | [보기](B-320.png) | [보기](B-plus.png) | [보기](B-two.png) | [보기](B-picked.png) |
| C · 숫자만 | [원본](C-apt.png) | [보기](C-320.png) | [보기](C-plus.png) | [보기](C-two.png) | [보기](C-picked.png) |

**A 배치 선택.** 390px에서 A는 앞서 선택한 방 수 C와 같은 높이 71px에 그림과 숫자를 세로로 둔다. B는 욕조와 숫자를 나란히 놓아 49px로 줄인다. C는 47px 높이로 한 줄에 넣고 330px 미만에서는 3열로 전환한다. 숫자는 현행 14px에서 16px로 키웠다. 아이콘은 화장실을 뜻하며 욕조·샤워기 설치 여부를 입력받지 않는다.

아파트·오피스텔·투룸은 1~6개, 3룸+는 1~8개다. 8개는 세 안 모두 4×2다. 투룸은 방 2개 고정이다. 화장실 수를 선택하면 방 수와 같은 너비로 나란히 접히고 기존 평형 입력이 이어진다. 선택값을 다시 누르면 목록이 펼쳐진다.

시안용 빌드에서 CustomerFormFields → InlineChoice의 화장실 수에 shadcn/ui Button을 연결했다. 기존 Card·Badge, 방 수 C, 조건·문구·순서·선택 처리를 유지했다. [아이콘](BathIcon.jsx.txt) · [스타일](bath.css) · [라이선스](../round-1/LICENSES.txt) · [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-registration-bathroom-count.md)
