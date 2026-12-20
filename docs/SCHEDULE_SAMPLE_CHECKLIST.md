# 일정·고객 샘플 확인표

[필드 사용표](SCHEDULE_FIELD_USAGE.md) · [SQL 생성 스크립트](../scripts/schedule-samples.mjs)

샘플 계정의 예정 일정에서 **2027년 1월 9일과 10일**을 보거나 일정 검색에 `[샘플]`을 입력한다. 검색해도 빈 날짜가 먼저 나오면 1월까지 아래로 이동한다. 각 행의 메모에는 ‘열면 이렇게 보여야 함’과 짧은 점검 문구가 있다. 매물은 일정 안의 사본이며 매물 목록에는 등록하지 않는다. 모두 공유하지 않는 가상 자료다. 전화·네비 앱을 실행하거나 공유할 필요가 없다.

## 일정 11건

| 코드·날짜·시간 | 열면 확인할 모습 | 주로 채운 필드 |
|---|---|---|
| V1 · 9일 09시 | C1 고객 조건, 내매물 전화 모달에 임차인·임대인 두 번호 | customerId, visitContactPhone, visitLandlordPhone, roomType, roomCount, bathroomCount, deposit, monthlyRent, maintenanceFee, maintenanceIncludes, parkingFee, elevator, loanAvailable, insuranceType, options |
| V2 · 9일 10시 | C2 이름 자리에 전화번호, 공동중개 상호와 번호 하나 | customerId, hasPartnerAgency, partnerAgency.name·phone·dong |
| V3 · 9일 11시 | C3 연결, 공개 지역, 정확한 주소 입력 안내, 개별 네비 버튼 비활성 | visitExternalId, visitPublicRegion, address 빈값, visitPriceKnown, dealType |
| V4 · 9일 12시 | 6곳과 5개 구간. 내매물·공동중개, 전세·매매, 구조화 호실, 건물 세부값을 함께 보유 | properties, arriveTime, visitManualTime, routeSummary, unitAddress, buildingKind, unitCounts, parkingSpaces, floorsAbove, landArea, buildingArea |
| V5 · 9일 16시 | C3 상담만, 방문 매물 0개, 장소 줄 한 번 | customerId, properties 빈 배열, notes 첫 줄에 장소, location 없음 |
| V6 · 9일 17시 | C4 긴 이름·금액, 긴 주소와 건물명·메모. 상세에서 끝까지 확인 | name, address, buildingName, roomNo, notes, properties[].notes |
| S1 · 10일 09시 | 계약서, 공동중개 상호·연락처, C3 | jointBrokerage, jointBrokerageName, jointBrokeragePhone, partnerAgency, customerId |
| S2 · 10일 10시 | 잔금, 공동중개 상호·연락처, C1 | S1과 같은 자동 입력 결과, 다른 고객과 시각 |
| S3 · 10일 11시 | 입주와 직접 입력한 고객명·전화, 건물·동·호 | guestName, contactPhone, location, unitAddress |
| S4 · 10일 12시 | 임장 주소, 매매 조건, 현장 연락처 | location, contactPhone, properties[].dealType·deposit |
| S5 · 10일 13시 | 기타 업무 제목과 장소, 연락처, 메모 분리 | title, location, contactPhone, notes |

V3의 공개 ID는 실제 외부 매물을 가리키지 않는 시험용 문자열이다. S1·S2에는 `agendaBrokeragePatch`에서 기대하는 사무소 상호와 번호를 매물과 일정에 동일하게 넣었다. DB 추가 자체가 자동 입력 UI를 실행하는 것은 아니다. 실제 선택 시 자동 입력은 `e2e/schedule-k2.spec.ts`의 ‘계약서·잔금의 공동중개 자동 입력 및 고객 카드 예외’에서 별도로 확인한다. V4는 호수와 함께 유형별 화장실·상가 면적·임대료 등 호환 점검용 값도 갖는다. 해당 값이 모두 카드에 표시되는 것은 아니다.

## 고객 6건

일정 등록의 ‘고객 불러오기 → 내 고객’에서 선택해 카드와 비교한다. 고객 목록은 지역·조건 위주이며 일정에 연결하는 카드와 표시 순서가 다르다.

| 코드 | 기대 모습 | 주로 채운 필드 |
|---|---|---|
| C1 | 이름, 번호, 아파트 방 4·화장실 2, 보증금과 월세 범위 | name, phone, roomType, roomCount, bathroomCount, dealType, deposit·To, monthlyRent·To |
| C2 | 이름 자리에 번호가 한 번만 표시됨 | name 빈 문자열, phone, roomType, roomCount, bathroomCount |
| C3 | 불러온 고객과 단일 전세 금액 | customerId 연결, depositSingle, deposit, roomType |
| C4 | 긴 이름과 큰 금액 범위, 번호와 변경 버튼이 가려지지 않음 | name, deposit, depositTo, monthlyRent, monthlyRentTo, preferredDongs |
| C5 | 건물 매수와 비입주·면적 조건 | buildingKind, nonOccupancy, usableArea, dealType |
| C6 | 토지 매수와 지목·희망 지역 | landCategory, preferredGus, preferredDongs, depositTo |

이름·제목·매물 표시명에는 `[샘플]`을 붙였다. C2는 번호 대체 표시를 검증하므로 이름을 비우고 메모와 연결한 V2에 표시했다. 주소 없는 V3 매물은 사무소 이름과 메모에 표시한다. 이름이 없는 고객과 검색되지 않는 메모도 정리할 수 있도록 삭제 대상은 텍스트 검색 대신 고정 ID와 저장값으로 검사한다.

## 실행 및 정리

Node.js로 저장소 루트에서 실행한다. **명령은 SQL을 출력만 한다.** 출력 전체를 올바른 프로젝트의 Supabase SQL Editor에서 한 번에 실행한다. 파일이나 대화에 비밀키를 넣지 않는다. 운영에서 새 쓰기 또는 정리 전에는 해당 범위의 승인이 필요하다.

1. 먼저 대상을 확인한다.

```sh
node scripts/schedule-samples.mjs check --test1
```

`targets`가 1이 아니면 중단한다. 신규는 `total=0`, 전체 추가 후는 `total=17`이다. 고객 6, 방문 6, 다른 일정 종류별 1개다. 사용자 UUID의 고정 지문과 이메일의 계정 이름을 모두 검사한다.

2. 추가가 승인된 경우 아래 출력으로 비어 있는 샘플만 넣는다. 이미 같은 자료가 있으면 건너뛴다.

```sh
node scripts/schedule-samples.mjs add --test1
```

3. **정리가 승인된 경우에만** 아래 출력으로 일정부터 삭제한 다음 고객을 지운다. 다시 check를 실행해 대상 1, 잔여 0을 확인한다.

```sh
node scripts/schedule-samples.mjs clean --test1
```

- 격리 시험에서는 `--test1`을 `--local <격리용 E2E 사용자 UUID>`로 교체하고 로컬 시험 DB에서만 실행한다. 운영 test1과 격리 계정은 서로 다른 검사를 한다.
- 명령마다 한 트랜잭션을 쓴다. ID 충돌, 다른 소유자, 바뀐 본문·공유 상태, 샘플 고객을 사용하는 별도 일정 등으로 정리가 거부되면 중단하고 변경 내역을 확인한다. 접두어 일괄 삭제나 강제 덮어쓰기를 하지 않는다.
- 사용자 데이터가 추가되면 일정 날짜 충돌과 개인 매칭 가능성을 다시 점검한다. 스크립트는 test1의 지정 지역에 등록 매물이 있으면 추가를 중단한다. 다른 계정, 기존 자료, 매물 목록, 알림 기록과 구독을 정리 대상으로 삼지 않는다.
