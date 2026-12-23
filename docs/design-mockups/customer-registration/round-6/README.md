# 직접 입력 · 2/8 어떤 매물을 찾으세요?

[첫 화면 C](../round-1/C-home.png) → [거래종류 F1 · FE 정렬](../round-5/README.md) → **매물 유형 B안**으로 사용자 선택 완료(2026-12-23). [전세·월세 4+3](B-rent.png)과 [매매 3×3](B-sale.png)이 적용 기준이다. 서비스 적용은 모든 디자인 확정 후에 진행한다.

[전세 비교](compare.png) · [매매 비교](sale.png) · [전체 화면 비교](full.png) · [직접 눌러보기](index.html)

| 안 | 전세 390px | 매매 390px | 320px | 전세 카드 높이와 차이 |
| --- | --- | --- | --- | --- |
| 현행 | [보기](current-rent.png) | [보기](current-sale.png) | [전세](current-rent-320.png) · [매매](current-sale-320.png) | 250px, 텍스트 3열 |
| A | [보기](A-rent.png) | [보기](A-sale.png) | [전세](A-rent-320.png) · [매매](A-sale-320.png) | 338px, 3열 고정. 마지막 줄에 사무실만 남음 |
| B | [보기](B-rent.png) | [보기](B-sale.png) | [전세](B-rent-320.png) · [매매](B-sale-320.png) | 268px, 7개는 4+3, 9개는 3×3 |
| C | [보기](C-rent.png) | [보기](C-sale.png) | [전세](C-rent-320.png) · [매매](C-sale-320.png) | 272px, 그림과 글자 가로 배치. 7개면 사무실을 한 줄로 표시 |

**B 선택.** F1의 중앙 정렬을 유지하면서 전세와 월세에서 한 줄을 줄였다. 매매에서는 A와 B가 같다. 390px에서 매물 유형 이름은 현행 14px에서 15px로, 7개일 때 B의 버튼 높이는 44px에서 80px로 키웠다. 선택을 위한 추가 조작은 없다. 원룸·투룸·3룸+는 평면도, 상가는 차양, 사무실은 책상과 모니터로 나타낸다.

## 나중에 적용할 때

- 원본의 CustomerRegistrationFlow → CustomerFormFields의 CustomerTypeInline → InlineChoice 경로를 따른다. roomTypesForDeal의 배열과 순서를 그대로 사용한다. 매매에만 토지·건물이 추가된다. 선택한 유형을 한 줄로 접고 다시 눌러 목록을 여는 기존 로직과 입력 필요 안내를 유지한다. 진행 수치는 기존 계산값을 사용한다.
- [시안](form.html?v=C&room=B&section=room&deal=전세)은 shadcn/ui Card·Badge·Button을 사용한다. 시안 빌드에서 매물 유형 버튼만 Button의 outline 변형으로 교체했고 선택 처리와 키보드 이동 순서는 그대로다. [아이콘 원본](RoomIcon.jsx.txt) · [스타일](room.css) · [라이선스](../round-1/LICENSES.txt)
- [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-registration-room-type.md)
