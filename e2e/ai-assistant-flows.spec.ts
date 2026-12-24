import { expect, test, type Page } from "@playwright/test";
import {
  getAppAuth,
  insertCustomer,
  insertSchedule,
  loginViaUi,
  prepareAppPage,
  purgeE2eUser,
  requireE2eBackendEnv,
  serviceSupabase,
  signupViaUi,
  uniqueUser,
} from "./helpers";

// AI 비서 규칙 흐름(일정 이동·완료·복구·삭제, 고객 계약완료, 알림 읽기). AI 서비스는 부르지 않는 문장만 쓴다.
test.skip(process.env.NEXT_PUBLIC_AI_ASSISTANT_UI === "0", "AI 비서 UI 스위치가 꺼져 있습니다.");

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

async function setup(page: Page) {
  const user = uniqueUser("aiflow");
  await page.setViewportSize({ width: 390, height: 780 });
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    delete w.SpeechRecognition;
    delete w.webkitSpeechRecognition;
  });
  await signupViaUi(page, user);
  await loginViaUi(page, user);
  await prepareAppPage(page);
  await page.goto("/customers");
  await expect(page.getByRole("button", { name: "AI 비서", exact: true })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  return (await getAppAuth(page))?.user.id ?? null;
}

const seoulDay = (add: number) => new Date(Date.now() + 9 * 3_600_000 + add * 86_400_000).toISOString().slice(0, 10);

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

async function payloadOf(id: string) {
  const { data } = await serviceSupabase().from("schedules").select("payload").eq("id", id).maybeSingle();
  return data ? (data.payload as Record<string, unknown>) : null;
}

test("AI 비서 일정: 옮기기·완료·복구는 한 번 더 확인한 뒤에만 저장하고, 삭제는 '삭제하기'라고 해야만 지운다", async ({ page }) => {
  let userId: string | null = null;
  try {
    userId = await setup(page);
    const tomorrow = seoulDay(1);
    const s = await insertSchedule({ ownerUserId: userId!, guestName: "김철수", visitDate: tomorrow, visitTime: "09:00", scheduleKind: "visit" });
    const { dialog, say } = await openChat(page);

    // 옮기기: 확인 질문 → 아직 저장 안 됨 → 눌러야 저장
    await say("내일 9시 일정 오후 4시로 바꿔줘");
    await expect(dialog.getByText(/로 옮길까요\?/)).toBeVisible();
    expect((await payloadOf(s.id))?.visitTime).toBe("09:00");
    await dialog.getByRole("button", { name: "옮기기", exact: true }).click();
    await expect.poll(async () => (await payloadOf(s.id))?.visitTime, { timeout: 20_000 }).toBe("16:00");

    // 완료: 확인 후 그 일정만 완료 표시
    await say("내일 김철수 방문 일정 완료로 해줘");
    await expect(dialog.getByText(/완료로 바꿀까요\?/)).toBeVisible();
    expect((await payloadOf(s.id))?.visitCompleted).toBeFalsy();
    await dialog.getByRole("button", { name: "완료하기", exact: true }).click();
    await expect.poll(async () => (await payloadOf(s.id))?.visitCompleted, { timeout: 20_000 }).toBe(true);

    // 방문 일정은 완료를 되돌릴 수 없다고 안내하고 저장하지 않는다
    await say("내일 김철수 방문 일정 복구해줘");
    await expect(dialog.getByText("방문 일정은 완료를 되돌릴 수 없어요.")).toBeVisible();
    expect((await payloadOf(s.id))?.visitCompleted).toBe(true);

    // 복구: 방문이 아닌 일정(잔금)은 완료를 되돌릴 수 있다
    const b = await insertSchedule({
      ownerUserId: userId!, guestName: "이영희", visitDate: seoulDay(2), visitTime: "11:00", scheduleKind: "balance",
      payloadPatch: { visitCompleted: true },
    });
    await page.reload();
    const again = await openChat(page);
    await again.say("모레 이영희 잔금 일정 복구해줘");
    await expect(again.dialog.getByText(/완료를 되돌릴까요\?/)).toBeVisible();
    expect((await payloadOf(b.id))?.visitCompleted).toBe(true);
    await again.dialog.getByRole("button", { name: "되돌리기", exact: true }).click();
    await expect.poll(async () => (await payloadOf(b.id))?.visitCompleted, { timeout: 20_000 }).toBeFalsy();

    // 한꺼번에 지우기는 거절 — 아무것도 지우지 않는다
    await again.say("일정 전부 삭제해줘");
    await expect(again.dialog.getByText(/삭제할까요\?/)).toHaveCount(0);
    expect(await payloadOf(s.id)).not.toBeNull();

    // 삭제: "네"로는 지우지 않고, "삭제하기"라고 해야 지운다
    await again.say("내일 김철수 방문 일정 취소해줘");
    await expect(again.dialog.getByText(/삭제할까요\? 삭제하면 되돌릴 수 없어요/)).toBeVisible();
    await again.say("네");
    await expect(again.dialog.getByText(/삭제하려면 '삭제하기'/)).toBeVisible();
    expect(await payloadOf(s.id)).not.toBeNull();
    await again.dialog.getByRole("button", { name: "삭제하기", exact: true }).click();
    await expect.poll(async () => await payloadOf(s.id), { timeout: 20_000 }).toBeNull();

    // 지울 일정이 없으면 없다고 말한다
    await again.say("내일 일정 취소해줘");
    await expect(again.dialog.getByText(/찾지 못했어요|없어요/).last()).toBeVisible();
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 고객 계약완료·알림 읽기: 확인 뒤에만 저장하고, 알림은 읽기만 한다", async ({ page }) => {
  let userId: string | null = null;
  try {
    userId = await setup(page);
    const c = await insertCustomer({ ownerUserId: userId!, name: "박영희", phone: "01055556666" });
    const { dialog, say } = await openChat(page);

    await say("박영희 계약완료 해줘");
    await expect(dialog.getByText(/계약완료로 바꿀까요\?/)).toBeVisible();
    const done = async () => {
      const { data } = await serviceSupabase().from("customers").select("payload").eq("id", c.id).maybeSingle();
      return (data?.payload as Record<string, unknown> | undefined)?.contractCompleted;
    };
    expect(await done()).toBeFalsy();
    await dialog.getByRole("button", { name: "계약완료하기", exact: true }).click();
    await expect.poll(done, { timeout: 20_000 }).toBe(true);

    await say("새 알림 알려줘");
    await expect(dialog.getByText(/새 알림이 없어요|확인하지 않은 알림이/).first()).toBeVisible();
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 되묻기(AI 응답은 가짜로 대신함): 애매한 말은 AI가 되묻고, 버튼·짧은 답으로 이어 간다", async ({ page }) => {
  let userId: string | null = null;
  const calls: string[][] = [];
  try {
    userId = await setup(page);
    // 실제 AI 서비스는 부르지 않는다: /api/assistant-ai 의 작업 고르기만 가짜 응답으로 바꾼다
    await page.route("**/api/assistant-ai", async (route) => {
      const body = route.request().postDataJSON() as { mode?: string; text?: string; ctx?: string[] };
      if (body.mode !== "task") return route.fallback();
      calls.push(body.ctx ?? []);
      return route.fulfill({
        json: { ok: true, task: null, ask: { text: "일정을 옮기시려는 건가요, 완료로 바꾸시려는 건가요?", options: [{ type: "do", id: "edit" }, { type: "do", id: "done" }] } },
      });
    });
    await insertSchedule({ ownerUserId: userId!, guestName: "김철수", visitDate: seoulDay(1), visitTime: "09:00", scheduleKind: "visit" });
    const { dialog, say } = await openChat(page);

    // 규칙이 확실하게 알아듣는 말은 AI를 부르지 않는다
    await say("내일 일정 알려줘");
    await expect(dialog.getByText(/김철수/).first()).toBeVisible({ timeout: 20_000 });
    expect(calls.length).toBe(0);

    // 애매한 말은 AI가 되묻고 버튼을 준다
    await say("수정해줘");
    await expect(dialog.getByText("일정을 옮기시려는 건가요, 완료로 바꾸시려는 건가요?")).toBeVisible({ timeout: 20_000 });
    expect(calls.length).toBe(1);
    // 되묻는 질문에 짧게 답하면 화면 이동이 아니라 그 질문의 답으로 읽는다(AI에게 이어서 보낸다)
    await say("일정");
    await expect.poll(() => calls.length, { timeout: 20_000 }).toBe(2);
    expect(calls[1]!.join(" ")).toContain("수정해줘");
    await expect(page).toHaveURL(/\/customers/);

    // 버튼을 누르면 규칙이 바로 처리한다(AI를 또 부르지 않는다)
    await dialog.getByRole("button", { name: "일정 옮겨줘", exact: true }).last().click();
    await expect(dialog.getByText(/어떤 일정을|어느 일정|옮길|몇 시/).first()).toBeVisible({ timeout: 20_000 });
    expect(calls.length).toBe(2);
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 부정 말(AI 응답은 가짜로 대신함): '지우지 마'는 규칙이 삭제로 읽지 않고, 아무것도 바꾸지 않는다고 답한다", async ({ page }) => {
  let userId: string | null = null;
  const stats: unknown[] = [];
  try {
    userId = await setup(page);
    await page.route("**/api/assistant-ai", async (route) => {
      const body = route.request().postDataJSON() as { mode?: string; counts?: unknown };
      if (body.mode === "stat") {
        stats.push(body);
        return route.fulfill({ json: { ok: true } });
      }
      if (body.mode !== "task") return route.fallback();
      return route.fulfill({ json: { ok: true, task: { type: "do", id: "none" }, ask: null } });
    });
    const s = await insertSchedule({ ownerUserId: userId!, guestName: "김철수", visitDate: seoulDay(1), visitTime: "09:00", scheduleKind: "visit" });
    const { dialog, say } = await openChat(page);

    await say("내일 일정은 지우지 마");
    await expect(dialog.getByText("알겠어요. 아무것도 바꾸지 않았어요.")).toBeVisible({ timeout: 20_000 });
    // 일정은 그대로 있고, 삭제 확인 질문도 나오지 않는다
    await expect(dialog.getByText(/삭제하기/)).toHaveCount(0);
    const { data } = await serviceSupabase().from("schedules").select("id").eq("id", s.id).maybeSingle();
    expect(data?.id).toBe(s.id);

    // 사용 통계는 건수만 보내고 말한 내용은 담지 않는다(창을 닫으면 모은 건수를 보낸다)
    await dialog.getByRole("button", { name: /닫기/ }).first().click().catch(() => undefined);
    await page.waitForTimeout(1500);
    for (const st of stats) expect(JSON.stringify(st)).not.toContain("지우지");
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 명사만·취소·잡담(AI 응답은 가짜로 대신함): 명사만 말하면 이동하지 않고 묻고, 앞 질문 없는 취소는 무엇을 취소할지 묻고, 잡담은 AI가 짧게 답하며 4회가 넘으면 규칙 안내로 마무리한다", async ({ page }) => {
  let userId: string | null = null;
  let aiCalls = 0;
  const budgets: unknown[] = [];
  try {
    userId = await setup(page);
    await page.route("**/api/assistant-ai", async (route) => {
      const body = route.request().postDataJSON() as { mode?: string; budget?: unknown };
      if (body.mode === "stat") return route.fulfill({ json: { ok: true } });
      if (body.mode !== "task") return route.fallback();
      aiCalls++;
      budgets.push(body.budget);
      return route.fulfill({ json: { ok: true, task: null, ask: null, chat: { text: "많이 지치셨겠어요. 일정이 필요하면 말씀해 주세요." } } });
    });
    const { dialog, say } = await openChat(page);

    // 명사만 말하면 화면으로 이동하지 않고, 할 수 있는 일을 예시 버튼으로 묻는다(AI를 부르지 않는다)
    await say("채팅");
    await expect(dialog.getByText("채팅으로 무엇을 할까요?")).toBeVisible({ timeout: 20_000 });
    await expect(dialog.getByRole("button", { name: "채팅 읽어줘", exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/customers/);
    // 앞 질문 없는 취소는 무엇을 취소할지 묻는다
    await say("취소");
    await expect(dialog.getByText(/무엇을 취소할까요\?/)).toBeVisible();
    await say("그만");
    await expect(dialog.getByText(/아무것도 바꾸지 않았어요/).first()).toBeVisible();
    expect(aiCalls).toBe(0);

    // 일과 관계없는 말은 AI가 짧게 답한다. 한 흐름에서 AI 4회까지만 쓰고, 그다음은 AI 없이 규칙 안내로 마무리한다
    for (let i = 0; i < 4; i++) {
      await say(`오늘 너무 힘들다 ${i + 1}`);
      await expect.poll(() => aiCalls, { timeout: 20_000 }).toBe(i + 1);
    }
    expect((budgets[0] as { left?: number } | undefined)?.left).toBe(4);
    expect((budgets[3] as { left?: number } | undefined)?.left).toBe(1);
    await expect(dialog.getByText("많이 지치셨겠어요. 일정이 필요하면 말씀해 주세요.").first()).toBeVisible();
    await say("오늘 정말 너무 힘들다 5");
    await expect(dialog.getByText("여기까지 도와드렸어요.")).toBeVisible({ timeout: 20_000 });
    expect(aiCalls).toBe(4);
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 값 묻기(읽기만): 일정의 N번째 매물 값·공동중개 번호(전화 버튼)·임장 주소를 저장된 값 그대로 답하고, 아무것도 바꾸지 않는다", async ({ page }) => {
  let userId: string | null = null;
  try {
    userId = await setup(page);
    const tomorrow = seoulDay(1);
    const partner = await insertSchedule({
      ownerUserId: userId!,
      guestName: "김철수",
      visitDate: tomorrow,
      visitTime: "09:00",
      scheduleKind: "visit",
      propertyPatch: { hasPartnerAgency: true, partnerAgency: { name: "행복공인", dong: "성내동", phone: "01055556666" }, maintenanceFee: 6 },
    });
    const own = await insertSchedule({ ownerUserId: userId!, guestName: "박민수", visitDate: tomorrow, visitTime: "11:00", scheduleKind: "visit" });
    const { dialog, say } = await openChat(page);

    // 값을 말할 때는 어느 일정·몇 번째 매물인지 함께 말한다
    await say("내일 오전 9시 방문 일정 첫 번째 매물 관리비");
    await expect(dialog.getByText(/내일 오전 9시 방문 일정 첫 번째 매물\(/)).toBeVisible();
    await expect(dialog.getByText(/관리비는 6만원이에요/)).toBeVisible();

    // 공동중개 번호: 값이 있으면 알려 주고 전화 버튼을 준다(자동으로 걸지 않는다)
    await say("내일 오전 9시 방문 일정 첫 번째 매물 부동산 전화번호");
    await expect(dialog.getByText(/행복공인 전화번호는/)).toBeVisible();
    await expect(dialog.locator('a[href="tel:01055556666"]')).toBeVisible();

    // 공동중개가 아니면 사실만 말하고, 같은 질문을 되묻지 않고 다른 값을 제안한다. 전화 버튼은 없다
    await say("내일 오전 11시 방문 일정 첫 번째 매물 부동산 전화번호");
    await expect(dialog.getByText(/공동중개가 아니라 내 매물이에요/)).toBeVisible();
    await expect(dialog.locator('a[href^="tel:"]')).toHaveCount(1);
    await expect(dialog.getByRole("button", { name: /첫 번째 매물 주소/ })).toBeVisible();

    // 매물 수보다 큰 번호는 매물 개수를 알려 준다
    await say("내일 오전 9시 방문 일정 다섯 번째 매물 전세가");
    await expect(dialog.getByText(/매물은 1개예요/)).toBeVisible();

    // 임장 일정이 없으면 없다고만 말한다
    await say("오늘 임장할 곳 주소가 뭐야");
    await expect(dialog.getByText("오늘은 임장 일정이 없어요.")).toBeVisible();

    // 읽기만 했으니 저장된 값은 그대로다
    expect((await payloadOf(partner.id))?.visitTime).toBe("09:00");
    expect((await payloadOf(own.id))?.visitTime).toBe("11:00");
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 빈 값 채우기: 비어 있는 관리비는 말로 채우되 [저장하기]를 눌러야만 저장하고, 이미 있는 값은 덮어쓰지 않는다", async ({ page }) => {
  let userId: string | null = null;
  try {
    userId = await setup(page);
    const tomorrow = seoulDay(1);
    const s = await insertSchedule({
      ownerUserId: userId!,
      guestName: "김철수",
      visitDate: tomorrow,
      visitTime: "09:00",
      scheduleKind: "visit",
      propertyPatch: { maintenanceFee: undefined },
    });
    const maintenanceOf = async () => ((await payloadOf(s.id))?.properties as Array<{ maintenanceFee?: number }> | undefined)?.[0]?.maintenanceFee;
    const { dialog, say } = await openChat(page);

    // 비어 있으면 비었다고 말하고 채우기를 제안한다(아직 저장하지 않는다)
    await say("내일 오전 9시 방문 일정 첫 번째 매물 관리비");
    await expect(dialog.getByText(/관리비 값이 들어 있지 않아요/)).toBeVisible();
    await dialog.getByRole("button", { name: "채우기", exact: true }).click();
    await say("6만원");
    await expect(dialog.getByText(/6만원으로 이 일정에 저장할까요\?/)).toBeVisible();
    expect(await maintenanceOf()).toBeUndefined();

    // 채우는 중에도 입력 방법은 물어볼 수 있다(채우기는 그대로 이어진다)
    await say("관리비 어떻게 입력해?");
    await expect(dialog.getByText(/관리비 입력 방법:/).last()).toBeVisible();
    expect(await maintenanceOf()).toBeUndefined();

    // 채우는 중에 다른 말을 하면 새 작업을 시작하지 않고 채우는 중이라고 알려 준다
    await say("내일 일정 알려줘");
    await expect(dialog.getByText(/관리비 채우는 중\]/).last()).toBeVisible();

    // 확인 단계에서 취소하면 저장하지 않는다
    await dialog.getByRole("button", { name: "취소", exact: true }).click();
    await expect(dialog.getByText("알겠어요. 아무것도 저장하지 않았어요.")).toBeVisible();
    expect(await maintenanceOf()).toBeUndefined();

    // 다시 입력해서 [저장하기]를 눌러야만 저장한다
    await say("내일 오전 9시 방문 일정 첫 번째 매물 관리비");
    await dialog.getByRole("button", { name: "채우기", exact: true }).click();
    await say("6만원");
    await dialog.getByRole("button", { name: "저장하기", exact: true }).click();
    await expect.poll(maintenanceOf, { timeout: 20_000 }).toBe(6);

    // 이미 값이 있으면 채우자고 하지 않고 값을 말한다
    await say("내일 오전 9시 방문 일정 첫 번째 매물 관리비");
    await expect(dialog.getByText(/관리비는 6만원이에요/).last()).toBeVisible();
    await expect(dialog.getByRole("button", { name: "채우기", exact: true })).toHaveCount(0);
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 빈 값 채우기(유/무 칸): 엘리베이터가 비어 있으면 버튼으로 답하고 [저장하기]를 눌러야만 저장한다", async ({ page }) => {
  let userId: string | null = null;
  try {
    userId = await setup(page);
    const s = await insertSchedule({
      ownerUserId: userId!,
      guestName: "김철수",
      visitDate: seoulDay(1),
      visitTime: "09:00",
      scheduleKind: "visit",
      propertyPatch: { elevator: undefined, parkingType: undefined },
    });
    const elevatorOf = async () => ((await payloadOf(s.id))?.properties as Array<{ elevator?: boolean }> | undefined)?.[0]?.elevator;
    const { dialog, say } = await openChat(page);

    await say("내일 오전 9시 방문 일정 첫 번째 매물 엘리베이터");
    await expect(dialog.getByText(/엘리베이터 값이 들어 있지 않아요/)).toBeVisible();
    await dialog.getByRole("button", { name: "채우기", exact: true }).click();
    await dialog.getByRole("button", { name: "있어요", exact: true }).click();
    await expect(dialog.getByText(/있음으로 이 일정에 저장할까요\?/)).toBeVisible();
    expect(await elevatorOf()).toBeUndefined();
    await dialog.getByRole("button", { name: "저장하기", exact: true }).click();
    await expect.poll(elevatorOf, { timeout: 20_000 }).toBe(true);

    // 이미 값이 있으면 값을 말하고 채우자고 하지 않는다
    await say("내일 오전 9시 방문 일정 첫 번째 매물 엘리베이터");
    await expect(dialog.getByText(/엘리베이터가 있어요/).last()).toBeVisible();
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 빈 값 채우기(금액): 월세가 비어 있으면 '50만원'을 읽고 [저장하기]를 눌러야만 저장하며, 읽지 못한 말은 다시 묻는다", async ({ page }) => {
  let userId: string | null = null;
  try {
    userId = await setup(page);
    const s = await insertSchedule({
      ownerUserId: userId!,
      guestName: "김철수",
      visitDate: seoulDay(1),
      visitTime: "09:00",
      scheduleKind: "visit",
      propertyPatch: { dealType: "월세", deposit: 1000, monthlyRent: 0 },
    });
    const rentOf = async () => ((await payloadOf(s.id))?.properties as Array<{ monthlyRent?: number }> | undefined)?.[0]?.monthlyRent;
    const { dialog, say } = await openChat(page);

    await say("내일 오전 9시 방문 일정 첫 번째 매물 월세");
    await expect(dialog.getByText(/월세 값이 들어 있지 않아요/)).toBeVisible();
    await dialog.getByRole("button", { name: "채우기", exact: true }).click();
    await say("글쎄요");
    await expect(dialog.getByText(/값을 알아듣지 못했어요/)).toBeVisible();
    await say("50만원");
    await expect(dialog.getByText(/저장할까요\?/)).toBeVisible();
    expect(await rentOf()).toBe(0);
    await dialog.getByRole("button", { name: "저장하기", exact: true }).click();
    await expect.poll(rentOf, { timeout: 20_000 }).toBe(50);
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});

test("AI 비서 빈 값 채우기(메모): 비어 있는 메모에 비밀번호를 적고 [저장하기]를 눌러야만 저장하며, 이미 있으면 덮어쓰지 않는다", async ({ page }) => {
  let userId: string | null = null;
  try {
    userId = await setup(page);
    const s = await insertSchedule({
      ownerUserId: userId!,
      guestName: "김철수",
      visitDate: seoulDay(1),
      visitTime: "09:00",
      scheduleKind: "visit",
      propertyPatch: { notes: "" },
    });
    const notesOf = async () => ((await payloadOf(s.id))?.properties as Array<{ notes?: string }> | undefined)?.[0]?.notes;
    const { dialog, say } = await openChat(page);

    await say("내일 오전 9시 방문 일정 첫 번째 매물 메모");
    await expect(dialog.getByText(/메모 값이 들어 있지 않아요/)).toBeVisible();
    await dialog.getByRole("button", { name: "채우기", exact: true }).click();
    await say("공동현관 비밀번호 1234");
    await expect(dialog.getByText(/저장할까요\?/)).toBeVisible();
    expect(await notesOf()).toBeFalsy();
    await dialog.getByRole("button", { name: "저장하기", exact: true }).click();
    await expect.poll(notesOf, { timeout: 20_000 }).toBe("공동현관 비밀번호 1234");

    await say("내일 오전 9시 방문 일정 첫 번째 매물 메모");
    await expect(dialog.getByText(/메모: 공동현관 비밀번호 1234/).last()).toBeVisible();
  } finally {
    await purgeE2eUser(userId).catch(() => undefined);
  }
});
