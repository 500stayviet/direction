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
    await expect(page.getByText(guestName)).toBeVisible();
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
    await page.getByRole("button", { name: "일정 저장" }).click();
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
