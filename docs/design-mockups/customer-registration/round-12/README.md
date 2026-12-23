# 고객 등록 · 2/8 평형(약)

[첫 화면 C](../round-1/C-home.png) → [거래종류 F1](../round-5/README.md) → [매물 유형 B](../round-6/README.md) → [방 수 C와 화장실 수 A](../round-11/README.md)까지 확정했다. 이 화면은 2/8 안에서 이어지는 평형 입력이다. A·B·C는 아직 선택 전이다.

[입력 전후 비교](compare.png) · [입력 중](edit.png) · [입력 완료](filled.png) · [전체 화면](full.png) · [직접 입력해 보기](index.html)

| 안 | 빈칸 | 입력 중 | 25평 입력 후 | 320px | 차이 |
| --- | --- | --- | --- | --- | --- |
| 현행 | [보기](current-empty.png) | [보기](current-edit.png) | [보기](current-filled.png) | — | 높이 36px |
| A | [보기](A-empty.png) | [보기](A-edit.png) | [보기](A-filled.png) | [보기](A-320.png) | 방 수·화장실 수와 칸 크기와 테두리를 맞춤 |
| B | [보기](B-empty.png) | [보기](B-edit.png) | [보기](B-filled.png) | [보기](B-320.png) | 하나의 테두리 안에 평과 ㎡를 놓고 입력 후 환산 화살표 표시 |
| C | [보기](C-empty.png) | [보기](C-edit.png) | [보기](C-filled.png) | [보기](C-320.png) | 자 아이콘과 밑줄, 오른쪽 빈칸에 ㎡ 단위 표시 |

**B 추천.** 두 칸 중 한쪽만 입력하면 되는 관계를 보여 준다. 가운데 화살표는 표시용이다. 원본의 ‘예) 10평’과 ‘예) 148.76’은 별개의 예시라서 빈칸일 때에는 구분선만 표시한다. 입력란 높이는 세 안 모두 46px다. A와 B는 완료값 16px, C는 18px이다.

## 이후 적용 시 참고

- CustomerRegistrationFlow와 CustomerFormFields의 기존 노출 조건 및 LandAreaDualFields → landArea.ts의 소수 입력·양방향 환산·반올림·재편집을 유지한다. 토지와 건물에는 이 질문이 나타나지 않는다. 입력 순서는 평 → ㎡이고 값이 있어도 다음으로 이동하려면 기존 ‘다음’을 누른다.
- 시안에서 shadcn/ui Input과 Button을 사용한다. 기존 예시와 입력 필요 표시 조건을 유지한다. [스타일](area.css) · [라이선스](../round-1/LICENSES.txt) · [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-registration-area.md)