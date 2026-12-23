# 고객 등록 · 거래종류 아이콘 비교

## F1 중앙 정렬 · 사용자 선택 2026-12-23

사용자가 말한 ‘FE 정렬’은 F형 개별 카드와 E형 내부 중앙 정렬을 합친 F1이다. 첫 화면 C에서 직접 입력을 누르면 이 안을 사용한다. 매매 → 전세 → 월세 순서와 선택 후 한 줄 표시, 재선택, 자동 진행은 유지한다. 디자인만 결정했으며 서비스 적용은 전체 디자인 확정 후 진행한다.

[F1 미리보기](F1-focus.png) · [현행·E·F·F1 비교](F1-compare.png) · [전체 화면](F1-deal.png) · [320px](F1-320.png) · [전세 선택 후](F1-jeonse.png) · [눌러보기](index.html#F1)

F의 카드 색과 높이 97px, 진행 표시를 유지한다. E처럼 아이콘 31px와 거래명 16px를 위아래로 놓고 간격은 7px로 둔다. 오른쪽 위 화살표는 생략한다. 시안용 `form.html?v=C&dealView=F1&section=first`에서 재현할 수 있다.

## 기존 D·E·F 비교

[등록 첫 화면 C](../round-1/C-home.png)의 직접 입력을 누른 직후, 첫 질문만 비교한다. [이전 A·B·C](../round-4/README.md)와 D·E·F는 비교 기록으로 보존한다.

[현행과 세 시안](compare.png) · [전체 화면](full.png) · [전세 선택 후](selected.png) · [직접 눌러보기](index.html)

| 안 | 390px | 320px | 전세 선택 | 선택 영역 |
| --- | --- | --- | --- | --- |
| 현행 | [원본](current-deal.png) | [원본](current-320.png) | — | 글자 중심, 높이 36px |
| D 가로형 | [원본](D-deal.png) | [원본](D-320.png) | [보기](D-jeonse.png) | 아이콘과 이름 한 줄, 54px |
| E 분리형 | [원본](E-deal.png) | [원본](E-320.png) | [보기](E-jeonse.png) | 외곽선 하나와 구분선 두 개, 81px |
| F 카드형 | [원본](F-deal.png) | [원본](F-320.png) | [보기](F-jeonse.png) | 첫 화면 C처럼 색으로 구분한 카드, 97px |

E는 질문과 답을 옅은 청회색으로 구분하고 세 거래명을 같은 높이에 놓았다. 매매는 집과 교환 화살표, 전세는 목돈을 나타내는 원화 동전 묶음, 월세는 정기 납부를 나타내는 원화 달력이다. 거래명은 항상 함께 표시한다.

시안용 빌드에서 shadcn/ui New York v4의 Card로 질문을 감싸고 Badge로 단계를 표시했다. 각 거래는 Button의 outline 변형을 쓰고 aria-pressed로 상태를 전달한다. 기존 클릭 처리와 탭 순서를 유지했다. 선택 즉시 다음 질문이 열리고 선택값을 다시 누르면 세 거래가 다시 보인다. 미선택으로 다음을 누르면 입력 필요 안내가 보인다.

[아이콘 원본](DealIcon.jsx.txt) · [스타일](deal.css) · [라이선스](../round-1/LICENSES.txt) · [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-registration-deal-icons.md)
