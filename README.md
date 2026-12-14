# 현장동선 — 부동산 현장 고객 & 동선 맞춤 매물 관리

토스 스타일 UI의 모바일 웹앱. 중개인이 고객 등록, 방문 일정 구성, 현장 브리핑·네비 연동을 한 흐름으로 처리합니다.

## 실행

```bash
npm install
npm run dev
```

브라우저에서 [http://localhost:3000](http://localhost:3000) 을 엽니다.  
스마트폰에서 전화/네비 원클릭을 쓰려면 같은 Wi-Fi의 기기 IP로 접속하거나 배포 URL을 사용하세요.

## 법령 수집 설정 (`LAW_API_OC`)

- 용도: 법제처 국가법령정보 공동활용의 시행일 법령 조회 인증값입니다. 서버 전용이며 `NEXT_PUBLIC_` 을 붙이지 않습니다.
- 이미 발급해 둔 인증값을 그대로 씁니다. 새로 신청할 필요는 없습니다.
- 값을 출력하지 않고 설정 여부만 확인: `node --env-file=.env.local -e "console.log(Boolean(process.env.LAW_API_OC))"`
- 수집 결과의 `legal.reasons` 원인 코드: `not-configured`(미설정), `auth`(401·403, 서버나 중간 장비의 거부 포함), `rate-limit`(429), `server`(5xx), `http`(그 외 상태), `network`(연결·DNS·TLS), `timeout`, `deadline`(전체 40초 초과), `size`, `format`(응답 형식 — 200 이어도 인증·등록 거부 안내일 수 있음), `page`(반복·누락 페이지), `store`(후보 저장), `checkpoint`(진척 기록), `unknown`.

## 핵심 기능

- **원클릭 전화** (`tel:`) — 고객·협력 부동산 번호
- **원클릭 네비** — 카카오내비 / Tmap / 네이버 지도 선택, 선호 앱은 LocalStorage에 기억
- **고객 / 일정 / 매물 수정** — 상세 화면 우측 상단 [수정]
- **가변형 매물 루트** — 추가·삭제, 구간 이동거리·시간 요약, 스마트 루트 알림
- **현장 리드 모드** — 1번 → 2번 → 3번 버튼 스텝 네비

데이터는 Supabase(PostgreSQL)에 저장됩니다. 로그인·팀 공유·Realtime을 지원합니다.

메시지·사진 「반영하기」는 규칙 파서로 칸을 채운 뒤, 필요할 때만 DeepSeek으로 빈 칸·메모를 보완합니다(마이크는 AI 없음).
