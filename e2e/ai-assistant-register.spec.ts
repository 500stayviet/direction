import { expect, test, type Page } from "@playwright/test";
import { pickPropertyAddress } from "./formHelpers";
import {
  getAppAuth,
  insertSharedProperty,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
} from "./helpers";

// AI 비서: 대상 없는 값 요청(찾아서 바꾸기)과 새 등록의 관리비 필수. AI 서비스는 부르지 않는 문장만 쓴다.
test.skip(process.env.NEXT_PUBLIC_AI_ASSISTANT_UI === "0", "AI 비서 UI 스위치가 꺼져 있습니다.");

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

async function setup(page: Page, path = "/customers") {
  const user = uniqueUser("airegi");
  await page.setViewportSize({ width: 390, height: 780 });
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    delete w.SpeechRecognition;
    delete w.webkitSpeechRecognition;
  });
  await signupViaUi(page, user);
  await loginViaUi(page, user);
  await prepareAppPage(page);
  await page.goto(path);
  await expect(page.getByRole("button", { name: "AI 비서", exact: true })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  return (await getAppAuth(page))?.user.id ?? null;
}

async function openChat(page: Page) {
  await page.reload();
  const btn = page.getByRole("button", { name: "AI 비서", exact: true });
  await expect(btn).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await btn.click();
  const dialog = page.getByRole("dialog", { name: "AI 비서 대화" });
  const input = dialog.getByRole("textbox", { name: "메시지 입력" });
  await expect(input).toBeVisible();
  const say = async (t: string) => {
    await input.fill(t);
    await input.press("Enter");
  };
  return { dialog, say };
}

/** 내 매물(공유 안 함)을 넣고 주소·호실·관리비를 시험용으로 맞춘다 */
async function insertOwnProperty(userId: string, patch: Record<string, unknown>) {
  const p = await insertSharedProperty({ ownerUserId: userId, workspaceId: null, marker: "e2e-ai", shared: false });
  const db = serviceSupabase();
  const { data } = await db.from("listed_properties").select("payload").eq("id", p.id).single();
  const payload = { ...(data!.payload as Record<string, unknown>), ...patch };
  const { error } = await db.from("listed_properties").update({ payload }).eq("id", p.id);
  if (error) throw new Error(error.message);
  const read = async () => {
    const { data: row } = await db.from("listed_properties").select("payload").eq("id", p.id).maybeSingle();
    return row ? (row.payload as Record<string, unknown>) : null;
  };
  return { id: p.id, read };
}

test("AI 비서 대상 없는 값 요청: 매물을 말하지 않고 '관리비 8만원으로 바꿔줘'라고 하면 기억나는 정보로 찾아 확인 뒤에만 저장한다", async ({ page }) => {
  let userId: string | null = null;
  try {
    userId = await setup(page);
    const mine = await insertOwnProperty(userId!, {
      address: "서울 강동구 성내동 123-4",
      roomNo: "502",
      dealType: "월세",
      deposit: 1000,
      monthlyRent: 50,
      maintenanceFee: undefined,
    });
    const { dialog, say } = await openChat(page);

    // 대상을 말하지 않으면 어느 매물인지 묻는다(아직 아무것도 바꾸지 않는다)
    await say("관리비 8만원으로 바꿔줘");
    await expect(dialog.getByText(/어느 매물이나 고객인가요\?/)).toBeVisible();
    expect((await mine.read())?.maintenanceFee).toBeUndefined();

    // 기억나는 정보(동·월세·금액·층)로 찾으면 그 매물 하나로 이어진다 — 층은 호실(502)에서 계산해 보여 준다
    await say("성내동 월세 50 5층");
    await expect(dialog.getByText(/성내동 123-4 502\(5층\) 매물/).last()).toBeVisible();

    // 처음 말한 8만원은 사라지지 않는다: 칸이 비어 있어도 채우기 질문 없이 바로 확인으로 간다
    await expect(dialog.getByText(/8만원으로/).last()).toBeVisible();
    expect((await mine.read())?.maintenanceFee).toBeUndefined();
    await dialog.getByRole("button", { name: "저장하기", exact: true }).click();
    await expect.poll(async () => (await mine.read())?.maintenanceFee, { timeout: 20_000 }).toBe(8);

    // 이미 값이 있으면 어떤 값으로 바꿀지 묻고, 같은 말에서 읽은 새 값은 바로 확인으로 간다. 취소하면 그대로다
    await say("성내동 월세 50 관리비 9만원으로 바꿔줘");
    await expect(dialog.getByText(/9만원/).last()).toBeVisible();
    await dialog.getByRole("button", { name: "취소", exact: true }).click();
    expect((await mine.read())?.maintenanceFee).toBe(8);

    // 찾지 못하면 더 말해 달라고 하고 아무것도 바꾸지 않는다
    await say("관리비 9만원으로 바꿔줘");
    await say("천호동 월세 50");
    await expect(dialog.getByText(/찾지 못했어요/).last()).toBeVisible();
    expect((await mine.read())?.maintenanceFee).toBe(8);
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 새 등록: 빠진 칸을 묶음으로 한꺼번에 알리고, 관리비는 건너뛸 수 없으며, 금액과 포함 내역을 함께 말하면 둘 다 저장된다", async ({ page }) => {
  let userId: string | null = null;
  try {
    userId = await setup(page);
    const { dialog, say } = await openChat(page);

    // 아는 정보를 한 번에 말하면 읽은 것은 넣고, 빠진 필수 칸을 묶음으로 한꺼번에 알린다(관리비 포함)
    await say("강동구 성내동 123-4 502호 월세 원룸 8평 보증금 1000 월세 50 매물 등록해줘");
    await expect(dialog.getByText(/아직 필요한 것: .*금액\(관리비\)/).last()).toBeVisible();
    await expect(dialog.getByText(/아직 필요한 것: .*입주·조건/).last()).toBeVisible();
    await expect(dialog.getByText(/예\) .*관리비 6만원/).last()).toBeVisible();
    // 관리비를 말하기 전에는 저장 확인으로 가지 않는다
    await expect(dialog.getByRole("button", { name: "저장하기", exact: true })).toHaveCount(0);

    // 남은 칸을 순서 없이 한 번에 말한다(관리비는 포함 내역과 함께)
    await say("관리비 6만원 인터넷 수도 포함, 협의 가능, 대출 가능, 엘리베이터 있음, 주차 가능, 보증보험 불가, 옵션 없음");
    // 칸이 하나(연락처)만 남으면 그 칸의 질문으로 바뀐다
    await expect(dialog.getByText(/임차인 번호인가요|공동중개 매물이면/).last()).toBeVisible();
    await say("임차인 010-1234-5678");
    await expect(dialog.getByText(/이대로 등록할까요\?/).last()).toBeVisible();
    await expect(dialog.getByText(/관리비/).last()).toBeVisible();

    // [저장하기]를 눌러야만 저장된다. 관리비와 포함 내역이 함께 저장된다
    const db = serviceSupabase();
    const read = async () => {
      const { data } = await db.from("listed_properties").select("payload").eq("user_id", userId!).maybeSingle();
      return data ? (data.payload as Record<string, unknown>) : null;
    };
    expect(await read()).toBeNull();
    await dialog.getByRole("button", { name: "저장하기", exact: true }).click();
    await expect.poll(async () => (await read())?.maintenanceFee, { timeout: 20_000 }).toBe(6);
    expect((await read())?.maintenanceIncludes).toEqual(expect.arrayContaining(["인터넷", "수도"]));
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("매물 새 등록 화면: 전세에서 관리비를 비워 두면 확인 단계에서 '입력 필요'로 막힌다", async ({ page }) => {
  let userId: string | null = null;
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  try {
    userId = await setup(page, "/properties");
    await page.goto("/properties/new");
    await button("직접 입력").click();
    await button("전세").click();
    await button("원룸").click();
    await button("1개").click();
    await page.getByLabel("평형 평", { exact: true }).fill("8");
    await button("다음").click();
    await page.getByPlaceholder(/1억/).fill("23000");
    // 관리비 칸은 필수 표시(*)가 붙는다
    await expect(page.getByRole("textbox", { name: /관리비\s*\*/ })).toBeVisible();
    await button("다음").click();
    await pickPropertyAddress(page, { main: "7803" });
    await page.locator("[data-registration-unit-address]").getByText("동 없음", { exact: true }).click();
    await button("다음").click();
    await page.getByText("협의가능", { exact: true }).click();
    for (const choice of ["불가", "불가", "불가", "무", "없음"]) await button(choice).last().click();
    await button("임차인").click();
    await page.getByPlaceholder("예) 010-1234-5678").first().fill("01000009876");
    await button("다음").click();
    await button("다음").click();
    await button("입력 내용 확인").click();

    // 관리비를 비웠으니 확인 단계에서 관리비를 채우라고 한다(매물등록하기로 넘어가지 못한다)
    await expect(page.getByRole("button", { name: "관리비, 입력 필요, 수정" })).toBeVisible();
    await button("매물등록하기").click();
    // 등록으로 넘어가지 않고 빈 관리비 칸으로 돌아간다
    await expect(page.getByRole("textbox", { name: /관리비\s*\*/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "공유 범위 선택" })).toHaveCount(0);
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});
