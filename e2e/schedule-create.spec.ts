import { expect, test } from "@playwright/test";
import {
  enableScheduleGuestMode,
  fillAgendaDateTime,
  fillMinimalResidentialProperty,
  fillVisitScheduleMeta,
} from "./formHelpers";
import {
  getAppAuth,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  signupViaUi,
  uniqueUser,
  futureYmd,
} from "./helpers";

test("방문 일정 만들기: 고객없음·매물 1개·팀공유 없음·생성 후 상세", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("sch");
  const guestName = "E2E게스트";
  let userId: string | undefined;

  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await prepareAppPage(page);
    await page.goto("/schedules/new?legacy=1");
    await expect(
      page.getByRole("heading", { name: "방문 일정 만들기" })
    ).toBeVisible({ timeout: 30_000 });

    await expect(page.getByRole("button", { name: "매물유형선택" })).toHaveCount(
      1
    );
    await expect(page.getByRole("button", { name: "팀 공유하기" })).toHaveCount(
      0
    );

    await enableScheduleGuestMode(page, guestName);
    await fillVisitScheduleMeta(page);
    await fillMinimalResidentialProperty(page);

    await page.getByRole("button", { name: "방문일정 생성하기" }).click();
    await expect(page).toHaveURL(/\/schedules\/[^/?#]+$/, { timeout: 30_000 });
    // 오늘 일정이면 알림창에도 이름이 떠서 상세 본문에서만 찾는다
    await expect(page.getByRole("main").getByText(guestName)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "네비게이션 시작" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /원터치 네비게이션/ })
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /임차인/ })).toHaveAttribute(
      "href",
      "tel:01011112222"
    );
  } finally {
    await purgeE2eUser(userId);
  }
});

test("기본 직접입력: 고객 연락처·공동중개 연락처는 선택이며 저장 후 수정에서 복원된다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("schph");
  let userId: string | undefined;

  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await prepareAppPage(page);
    await page.goto("/schedules/new");
    await page.getByRole("button", { name: "직접 입력" }).click();
    await page.getByRole("button", { name: "2. 계약서 작성" }).click();
    await fillAgendaDateTime(page, futureYmd(11), "15:00");
    await page.getByLabel("고객명", { exact: true }).fill("연락처 고객");
    await page.getByLabel("매물 주소", { exact: true }).fill("천호동 현대아파트");
    await expect(page.getByLabel("고객 연락처 (선택)", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("공동중개 연락처 (선택)")).toHaveCount(0);
    await page.getByLabel("고객 연락처 (선택)", { exact: true }).fill("010 5555 1212");
    await expect(page.getByLabel("고객 연락처 (선택)", { exact: true })).toHaveValue("01055551212");
    await page.getByLabel("공동중개 (선택)").check();
    await page.getByLabel("부동산 상호 (선택)").fill("천호공인중개사");
    await page.getByLabel("공동중개 연락처 (선택)").fill("02-123-4567");
    await page.getByRole("button", { name: "일정 저장" }).click();
    await expect(page).toHaveURL(/\/schedules$/);

    // 목록에는 전화번호를 넣지 않는다.
    const card = page.locator("[id^=list-navi-]").filter({ hasText: "연락처 고객" });
    await expect(card).not.toContainText("5555");
    await expect(card.getByText("계약", { exact: true })).toBeVisible();
    await card.getByText("연락처 고객", { exact: true }).click();
    await page.getByRole("button", { name: "수정" }).click();
    await expect(page.getByLabel("고객 연락처 (선택)", { exact: true })).toHaveValue("01055551212");
    await expect(page.getByLabel("공동중개 연락처 (선택)")).toHaveValue("02-123-4567");
    // 비워도 저장된다(선택 값).
    await page.getByLabel("고객 연락처 (선택)", { exact: true }).fill("");
    await page.getByLabel("공동중개 연락처 (선택)").fill("");
    // 수정 화면: 제목 "일정 수정", 저장 버튼 "수정 완료"
    await expect(page.getByRole("heading", { name: "일정 수정" })).toBeVisible();
    await expect(page.getByRole("button", { name: "일정 저장" })).toHaveCount(0);
    await page.getByRole("button", { name: "수정 완료" }).click();
    await page.getByRole("button", { name: "수정" }).click();
    await expect(page.getByLabel("고객 연락처 (선택)", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("공동중개 연락처 (선택)")).toHaveValue("");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("기본 직접입력: 임장·기타일정은 이름 칸 없이 연락처만 있다", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("schph2");
  let userId: string | undefined;

  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await prepareAppPage(page);
    await page.goto("/schedules/new");
    await page.getByRole("button", { name: "직접 입력" }).click();
    await page.getByRole("button", { name: "5. 임장일정" }).click();
    await expect(page.getByLabel("고객명", { exact: true })).toHaveCount(0);
    // 임장은 누구의 번호인지 고른 뒤에 연락처 칸이 열린다.
    await page.getByRole("group", { name: "누구의 번호인가요?" }).getByRole("button", { name: "임차인" }).click();
    await expect(page.getByLabel("연락처 (선택)", { exact: true })).toBeVisible();
    await page.goto("/schedules/new");
    await page.getByRole("button", { name: "직접 입력" }).click();
    await page.getByRole("button", { name: "6. 기타일정" }).click();
    await expect(page.getByLabel("고객명", { exact: true })).toHaveCount(0);
    await expect(page.getByLabel("연락처 (선택)", { exact: true })).toBeVisible();
    await page.getByLabel("일정명").fill("등기부등본 발급");
    await fillAgendaDateTime(page, futureYmd(12), "10:00");
    await page.getByLabel("연락처 (선택)", { exact: true }).fill("010-7777-0001");
    await page.getByRole("button", { name: "일정 저장" }).click();
    await expect(page).toHaveURL(/\/schedules$/);
    await page.locator("[id^=list-navi-]").filter({ hasText: "등기부등본 발급" }).click();
    await page.getByRole("button", { name: "수정" }).click();
    await expect(page.getByLabel("연락처 (선택)", { exact: true })).toHaveValue("010-7777-0001");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("방문 매물 직접 입력 시트: 시안 순서·상세 접힘·건물/호실 분리·매매 조건 숨김, 행 수정·삭제와 수정 완료", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("schvis");
  let userId: string | undefined;

  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;

    await prepareAppPage(page);
    await page.goto("/schedules/new");
    await page.getByRole("button", { name: "직접 입력" }).click();
    await page.getByRole("button", { name: /1\. 고객 방문일정/ }).click();
    // 하단 고정 저장 버튼은 입력 화면에서 항상 보인다.
    await expect(page.getByRole("button", { name: "일정 저장" })).toBeVisible();
    await page.getByLabel("고객명", { exact: true }).fill("시트 고객");
    await fillAgendaDateTime(page, futureYmd(8), "11:00");

    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 760 });
      await page.getByRole("button", { name: "＋ 직접 입력" }).click();
      const sheet = page.getByRole("heading", { name: "방문 매물 직접 입력" });
      await expect(sheet).toBeVisible();
      await page.getByRole("button", { name: "월세", exact: true }).last().click();
      const labels = ["방문 시간", "거래", "유형", "금액", "주소", "연락처", "상세 정보 입력"];
      const tops: number[] = [];
      for (const text of labels) {
        const box = await page.getByText(text, { exact: true }).first().boundingBox();
        expect(box, text).not.toBeNull();
        tops.push(box!.y);
      }
      expect([...tops].sort((a, b) => a - b)).toEqual(tops);
      // 상세 정보는 기본 접힘이고 옵션 "+" 칩이 없다.
      await expect(page.getByRole("button", { name: /상세 정보/ })).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByRole("group", { name: "거래 종류" }).last()).toBeVisible();
      await expect(page.getByText("옵션", { exact: true })).toHaveCount(0);
      // 가로 넘침·잘림 없음
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: "닫기", exact: true }).last().click();
    }

    await page.getByRole("button", { name: "＋ 직접 입력" }).click();
    await page.getByRole("button", { name: "신규매물", exact: true }).click();
    await page.getByLabel("임차인 연락처", { exact: true }).fill("010-9999-0000");
    await page.getByRole("button", { name: "전세", exact: true }).last().click();
    await page.getByLabel("보증금 (만원)").fill("19000");
    await page.getByLabel("매물 주소 (필수)").fill("서울 강동구 천호동 45-12");
    await page.getByLabel("건물명").fill("그린하우스");
    await page.getByLabel("호실").fill("201호");
    await expect(page.getByLabel("임대인 연락처")).toBeVisible();
    // 전세 조건: 보증보험·주차 보임 → 매매로 바꾸면 보증보험·주차 항목 자체가 숨겨진다.
    await page.getByRole("button", { name: /상세 정보/ }).click();
    await expect(page.getByRole("button", { name: "보증보험 가능" })).toBeVisible();
    await expect(page.getByRole("button", { name: "주차 가능" })).toBeVisible();
    await page.getByRole("button", { name: "매매", exact: true }).last().click();
    await expect(page.getByRole("button", { name: "보증보험 가능" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "주차 가능" })).toHaveCount(0);
    await page.getByRole("button", { name: "전세", exact: true }).last().click();
    await page.getByRole("button", { name: "방문 매물 추가" }).click();

    // 두 번째 매물(공동중개 기본)
    await page.getByRole("button", { name: "＋ 직접 입력" }).click();
    await page.getByLabel("매물 주소 (필수)").fill("서울 강동구 성내동 123-4");
    await page.getByRole("button", { name: "방문 매물 추가" }).click();

    const first = page.getByRole("button", { name: "1번 방문 매물 수정" });
    await expect(page.locator('[data-visit-slot="0"] h3')).toContainText("1번 매물");
    await expect(page.locator('[data-visit-slot="0"] [data-visit-time]')).toContainText("오전 11시");
    await expect(first).toContainText("천호동 45-12");
    await expect(first).toContainText("그린하우스");
    await expect(first).toContainText("201호");
    await expect(page.locator('[data-visit-slot="1"] [data-visit-time]')).toContainText("오전 11시30분");

    // 행을 눌러 수정하기: 값이 채워진 채 열리고 상세 정보는 다시 접힌 상태로 시작한다.
    await first.click();
    await expect(page.getByRole("heading", { name: "방문 매물 수정" })).toBeVisible();
    await expect(page.getByLabel("건물명")).toHaveValue("그린하우스");
    await expect(page.getByLabel("호실")).toHaveValue("201호");
    await expect(page.getByRole("button", { name: /상세 정보/ })).toHaveAttribute("aria-expanded", "false");
    await page.getByLabel("호실").fill("202호");
    await page.getByRole("button", { name: "변경 완료" }).click();
    await expect(page.getByRole("button", { name: "1번 방문 매물 수정" })).toContainText("202호");

    // 순서 변경(⠿ 손잡이, 키보드 화살표도 같은 동작): 아래로 → 위로
    await page.getByRole("button", { name: "1번 방문 순서 끌어서 변경" }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("button", { name: "1번 방문 매물 수정" })).toContainText("성내동 123-4");
    await expect(page.locator('[data-visit-slot="0"] [data-visit-time]')).toContainText("오전 11시");
    await page.getByRole("button", { name: "2번 방문 순서 끌어서 변경" }).focus();
    await page.keyboard.press("ArrowUp");
    await expect(page.getByRole("button", { name: "1번 방문 매물 수정" })).toContainText("202호");

    // 삭제
    await page.getByRole("button", { name: "방문 매물 삭제" }).last().click();
    await expect(page.getByRole("button", { name: "2번 방문 매물 수정" })).toHaveCount(0);
    await page.getByRole("button", { name: "일정 저장" }).click();
    await expect(page).toHaveURL(/\/schedules$/);

    // 수정 화면에서 값 복원, 수정 완료
    await page.locator("[id^=list-navi-]").filter({ hasText: "시트 고객" }).click();
    await expect(page.getByText("그린하우스").first()).toBeVisible();
    await page.getByRole("button", { name: "수정", exact: true }).click();
    await expect(page.getByRole("heading", { name: "일정 수정" })).toBeVisible();
    await expect(page.getByRole("button", { name: "1번 방문 매물 수정" })).toContainText("202호");
    await page.getByRole("button", { name: "수정 완료" }).click();
  } finally {
    await purgeE2eUser(userId);
  }
});

test("방문 일정 만들기: + 매물 추가로 두 번째 매물", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("sch2");
  let userId: string | undefined;

  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await prepareAppPage(page);
    await page.goto("/schedules/new?legacy=1");
    await expect(
      page.getByRole("button", { name: "매물유형선택" })
    ).toHaveCount(1);

    await page.getByRole("button", { name: "+ 매물 추가" }).click();
    await expect(page.getByRole("button", { name: "매물유형선택" })).toHaveCount(
      2
    );
  } finally {
    await purgeE2eUser(userId);
  }
});
