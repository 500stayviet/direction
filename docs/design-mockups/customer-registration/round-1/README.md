# 5번 중 고객 등록 · 첫 번째 비교

2026-12-23 · [직접 비교](index.html) · [입력 방식](methods.png) · [조건](choices.png) · [B 입력 흐름](B-flow.png) · [작업 순서](../../../DESIGN_WORKFLOW.md)

사용자가 고객 등록을 먼저 요청했다. 이번 대상은 `/customers/new`의 현재 단계형 등록이다. 3번 일정은 준비 중 중단했다. **첫 화면은 [상단 C안](C-home.png)으로 선택했다.** [직접 입력 첫 질문](../round-4/README.md)부터는 화면별로 따로 결정한다. 전체 디자인을 확정한 뒤 서비스에 반영한다.

## 비교 결과

390×844에서 같은 가상 전세·투룸 고객으로 비교했다. 첫 화면은 고객 등록, 뒤로, 고객등록 양식, 안내, 직접 입력 → 대화로 입력 → 메시지로 입력 → 사진으로 입력을 유지한다. 초안이 있으면 기존처럼 입력 내용 확인이 추가된다. 첫 질문은 거래종류다. 네 안 모두 입력 방식을 한 번 눌러 시작한다.

| 안 | 방식 선택과 입력 | 조건 묶음 높이 | 확인 화면 |
| --- | --- | --- | --- |
| 현행 | 가운데 정렬 버튼 4개. 입력값과 다음 버튼은 파란 바탕 | 약 506px | 390px에서 금액 끝 단위가 줄 바꿈 |
| A | 세로 카드와 왼쪽 아이콘. 각 조건 아래에 필요·무관 | 약 477px | 구분선으로 행 구별 |
| B | 네 방식을 한 목록으로 묶고 질문 제목은 청회색 띠. 항목명과 필요·무관을 한 줄에 정렬 | 약 367px | 항목명 열에 연한 청회색을 적용. 예시 금액은 한 줄 |
| C | 가로 두 칸으로 방식과 조건을 구분하고 희망 옵션은 한 행 전체를 사용 | 약 338px | 한 행씩 번갈아 배경 적용 |

B는 조건 선택 열이 고정돼 항목별 비교가 쉽고 해당 단계에 바로 앞 입주일도 보인다. C는 가장 짧지만 각 선택칸이 좁다. A는 기존 질문별 읽는 방식에 익숙할 때 유리하다. 세 안에서 화면 제목을 17px에서 18px로 키웠고 질문은 20px를 유지했다. 320px에서는 긴 질문이 두 줄로 떨어지는 경우를 줄이기 위해 19px를 사용한다. 입력 방식 17px와 조건 선택 15px는 유지한다. 버튼과 행의 시각적 위치만 바꾸며 새로운 확인 단계를 추가하지 않는다.

## 화면별 원본

| 상태 | 현행 | A | B | C |
| --- | --- | --- | --- | --- |
| [입력 방식](compare-home.png) | [현행](current-home.png) | [A](A-home.png) | [B](B-home.png) | [C](C-home.png) |
| [직접 입력](compare-first.png) | [현행](current-first.png) | [A](A-first.png) | [B](B-first.png) | [C](C-first.png) |
| [거래 미선택](compare-missing.png) | [현행](current-missing.png) | [A](A-missing.png) | [B](B-missing.png) | [C](C-missing.png) |
| [유형과 금액](compare-money.png) | [현행](current-money.png) | [A](A-money.png) | [B](B-money.png) | [C](C-money.png) |
| [지역과 입주](compare-date.png) | [현행](current-date.png) | [A](A-date.png) | [B](B-date.png) | [C](C-date.png) |
| 조건 모두 필요 | [현행](current-conditions.png) | [A](A-conditions.png) | [B](B-conditions.png) | [C](C-conditions.png) |
| [주차 무관](compare-any.png) | [현행](current-any.png) | [A](A-any.png) | [B](B-any.png) | [C](C-any.png) |
| [연락처와 추가내용](compare-contact.png) | [현행](current-contact.png) | [A](A-contact.png) | [B](B-contact.png) | [C](C-contact.png) |
| [입력 내용 확인](compare-review.png) | [현행](current-review.png) | [A](A-review.png) | [B](B-review.png) | [C](C-review.png) |
| 확인 하단 | [현행](current-end.png) | [A](A-end.png) | [B](B-end.png) | [C](C-end.png) |
| [공유 범위](compare-share.png) | [현행](current-share.png) | [A](A-share.png) | [B](B-share.png) | [C](C-share.png) |
| 가상 등록 완료 | [현행](current-saved.png) | [A](A-saved.png) | [B](B-saved.png) | [C](C-saved.png) |
| [고객등록 양식](compare-blank.png) | [현행](current-blank.png) | [A](A-blank.png) | [B](B-blank.png) | [C](C-blank.png) |
| [메시지로 입력](compare-message.png) | [현행](current-message.png) | [A](A-message.png) | [B](B-message.png) | [C](C-message.png) |
| 마이크 안내 | [현행](current-mic.png) | [A](A-mic.png) | [B](B-mic.png) | [C](C-mic.png) |
| [대화 첫 질문](compare-talk.png) | [현행](current-talk.png) | [A](A-talk.png) | [B](B-talk.png) | [C](C-talk.png) |
| 사진 안내 | [현행](current-photo.png) | [A](A-photo.png) | [B](B-photo.png) | [C](C-photo.png) |

[320px 현행](current-conditions-320.png) · [320px B](B-conditions-320.png) · [320px C](C-conditions-320.png)

## 유지할 동작과 표시 조건

- 예시의 질문은 거래종류, 유형과 방·화장실 수 및 평형, 금액, 지역, 입주, 조건, 연락처, 추가내용 순서다. 실제 거래·유형별 생략과 질문 수는 `src/lib/registrationReview.ts`의 `customerSteps`를 따른다. 토지·건물은 매매로 고정하며 거래종류 질문을 생략한다.
- 입력 화면은 대출 → 전세보증보험 → 주차 → 엘리베이터 → 희망 옵션이라는 예시의 필드명과 필수 표시를 유지한다. 선택한 필요는 초록 체크, 무관은 파란 가로선, 선택하지 않은 칸은 중립색이다. 누락은 등록 화면의 원래 안내를 유지한다. 옵션 선택지가 열리면 미선택 항목도 조작할 수 있다.
- 질문은 기존 자동 진행과 이전·다음·취소 동작을 따른다. 확인은 원래 행 순서로 열며 행을 눌러 수정할 수 있다. 중복 전화번호 검사, 공유 선택과 등록 완료 순서를 유지한다. 팀 유무는 미리보기에서 가정한 값이다.
- 등록 화면에서 하단 조작부와 탭을 유지한다. 고객 상세의 스크롤 접기는 여기에 적용하지 않았다. 새 안은 비서의 초기 위치를 오른쪽으로 설정하고 입력 중 고정 바 위에 띄운다. 작은 화면에서는 본문과 겹칠 수 있어 스크롤하거나 비서를 옮긴다.
- 현행은 서비스의 페이지와 구성 요소를 로컬에서 렌더링했다. 사용자·팀·라우팅·저장 등은 가상 처리한다. 대화 입력은 권한 안내와 첫 질문, 사진 입력은 권한 안내까지다. 실제 음성·카메라·OCR·분석·복사·저장 동작은 제공하지 않는다. 실제 개인정보는 입력하지 않는다.

## 디자인을 다시 열 때

[비교 화면](index.html)에서 단계와 너비를 고른다. [공통 렌더링](form.html)에는 가상 자료와 shadcn/ui new-york-v4 Card·Button·Input을 넣었다. 현행은 기존 요소를 사용한다. 디자인은 [style.css](style.css)에서 안별로 수정한다. [preview.js](preview.js)는 form.html 안의 preview 스크립트 원본으로 변경 시 두 파일을 함께 맞춘다. [라이선스](LICENSES.txt) · [검증 기록](../../../WORK_REPORTS/2026-12-23-customer-registration-round-1.md)

향후 적용은 `src/app/customers/new/page.tsx`, `src/components/CustomerRegistrationFlow.tsx`, `RegistrationStepper.tsx`, `CustomerFormFields.tsx`, `CustomerOptionsField.tsx`, `IntakeSourceBar.tsx`와 `src/hooks/useIntakeApply.tsx`의 실제 분기를 먼저 대조한다. 공용 부품을 변경할 때 매물·일정에 미칠 영향을 별도로 확인한다. 미리보기의 가상 저장과 기기 접근 제한을 서비스에 복사하지 않는다.