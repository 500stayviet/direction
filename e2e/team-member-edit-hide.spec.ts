import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  insertCustomer,
  insertSharedProperty,
  listCardAddress,
  serviceSupabase,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";

test("2자가 공유 매물 수정·목록 숨김", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  const auth = await getAppAuth(pair.ownerPage);
  if (!auth?.user?.id) throw new Error("owner auth missing");

  const marker = `E2E2자-${Date.now()}`;
  const prop = await insertSharedProperty({
    ownerUserId: auth.user.id,
    workspaceId: pair.ws.workspaceId,
    marker,
    shared: true,
    notes: marker,
  });

  await pair.memberPage.goto("/properties");
  await expect(pair.memberPage.getByText(listCardAddress(prop.address))).toBeVisible({
    timeout: 25_000,
  });

  const received = pair.memberPage.locator(`#list-property-${prop.id}`);
  await expect(received.getByTestId("property-card-phone")).toHaveAttribute("href", "tel:01012345678");
  await received.getByTestId("property-card-budget").click();
  await expect(pair.memberPage.getByText("매물 정보")).toBeVisible({
    timeout: 15_000,
  });
  pair.memberPage.once("dialog", (d) => d.accept());
  await pair.memberPage.getByRole("button", { name: "수정" }).click();
  await expect(pair.memberPage.getByText("매물 정보 수정")).toBeVisible();
  const note = `2자수정-${Date.now()}`;
  await pair.memberPage.getByLabel("추가내용").fill(note);
  await pair.memberPage.getByRole("button", { name: "변경사항 저장" }).click();
  await expect(
    pair.memberPage.getByText("변경사항이 저장되었습니다")
  ).toBeVisible({ timeout: 20_000 });
  await expect(pair.memberPage.getByText(note)).toBeVisible({
    timeout: 20_000,
  });

  await pair.ownerPage.goto(`/properties/${prop.id}`);
  await pair.ownerPage.reload();
  await expect(pair.ownerPage.getByText(note)).toBeVisible({
    timeout: 25_000,
  });

  await pair.memberPage.goto(`/properties/${prop.id}`);
  pair.memberPage.on("dialog", (d) => void d.accept());
  await pair.memberPage.getByRole("button", { name: "내 목록에서 숨기기" }).click();
  await expect(pair.memberPage).toHaveURL(/\/properties\/?$/, {
    timeout: 20_000,
  });
  await expect(pair.memberPage.getByText(listCardAddress(prop.address))).toHaveCount(0);

  await pair.ownerPage.goto("/properties");
  await expect(pair.ownerPage.getByText(listCardAddress(prop.address))).toBeVisible({
    timeout: 20_000,
  });

  await pair.ownerCtx.close();
  await pair.memberCtx.close();
});

test("2자 공유 고객: 수정 불가·삭제는 내 목록만·재공유 시 다시 표시", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  const auth = await getAppAuth(pair.ownerPage);
  if (!auth?.user?.id) throw new Error("owner auth missing");

  const name = `E2E공유고객-${Date.now()}`;
  const cust = await insertCustomer({
    ownerUserId: auth.user.id,
    workspaceId: pair.ws.workspaceId,
    name,
    shared: true,
  });

  // 수신자: 목록에 보이고 상세에 수정 버튼이 없다
  await pair.memberPage.goto(`/customers/${cust.id}`);
  await expect(pair.memberPage.getByTestId("customer-detail-name")).toBeVisible({
    timeout: 25_000,
  });
  await expect(pair.memberPage.getByRole("button", { name: "수정" })).toHaveCount(0);
  await expect(pair.memberPage.getByRole("button", { name: "내 목록에서 숨기기" })).toBeVisible();

  // 복구 경로로도 편집에 들어갈 수 없다
  await pair.memberPage.goto(`/customers/${cust.id}?restore=1`);
  await expect(pair.memberPage.getByTestId("customer-detail-name")).toBeVisible({
    timeout: 25_000,
  });
  await expect(pair.memberPage.getByText("고객 정보 수정")).toHaveCount(0);

  // 숨기기 = 내 목록에서만 숨김
  pair.memberPage.on("dialog", (d) => void d.accept());
  await pair.memberPage.getByRole("button", { name: "내 목록에서 숨기기" }).click();
  await expect(pair.memberPage).toHaveURL(/\/customers\/?$/, { timeout: 20_000 });
  await expect(pair.memberPage.locator(`#list-customer-${cust.id}`)).toHaveCount(0);

  await pair.ownerPage.goto("/customers");
  await expect(pair.ownerPage.locator(`#list-customer-${cust.id}`)).toBeVisible({ timeout: 20_000 });

  // 소유자가 공유 OFF → ON (서버가 세대를 올린다)
  const admin = serviceSupabase();
  for (const next of [false, true]) {
    const { error } = await admin
      .from("customers")
      .update({ workspace_shared: next })
      .eq("id", cust.id);
    if (error) throw new Error(`toggle share: ${error.message}`);
  }

  await pair.memberPage.goto("/customers");
  await expect(pair.memberPage.locator(`#list-customer-${cust.id}`)).toBeVisible({ timeout: 25_000 });

  await pair.ownerCtx.close();
  await pair.memberCtx.close();
});


test("받은 팀공유 매물 묶음에서 원본별 전화 선택", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  try {
    const auth = await getAppAuth(pair.ownerPage);
    if (!auth?.user?.id) throw new Error("owner auth missing");
    const base = { ownerUserId: auth.user.id, workspaceId: pair.ws.workspaceId, shared: true };
    const first = await insertSharedProperty({ ...base, marker: "묶음전화A", landlordPhone: "01098765432" });
    const second = await insertSharedProperty({ ...base, marker: "묶음전화B" });
    const admin = serviceSupabase();
    for (const id of [first.id, second.id]) {
      const { data, error } = await admin.from("listed_properties").select("payload").eq("id", id).single();
      if (error || !data) throw new Error("fixture read failed");
      const { error: updateError } = await admin.from("listed_properties").update({
        payload: { ...data.payload, address: first.address, unitAddress: { dongMode: "single", floorKind: "above", ho: "101" } },
      }).eq("id", id);
      if (updateError) throw new Error("fixture update failed");
    }
    await pair.memberPage.goto("/properties");
    const groupPhone = pair.memberPage.getByRole("button", { name: "전화할 등록건 선택", exact: true });
    const group = pair.memberPage.locator(`#list-property-${first.id}, #list-property-${second.id}`).filter({ has: groupPhone });
    const addressIcon = group.getByTestId("property-card-navi");
    await expect(addressIcon).toBeVisible();
    await expect(group.getByTestId("property-address-navi-icon")).toHaveCount(0);
    await addressIcon.click();
    await expect(pair.memberPage.getByText("네비 앱 선택")).toBeVisible();
    await pair.memberPage.getByRole("button", {name:"취소",exact:true}).click();
    await groupPhone.click();
    await expect(pair.memberPage.getByRole("heading", { name: "전화할 등록건 선택" })).toBeVisible();
    await expect(pair.memberPage.getByRole("link", { name: /^전화 걸기/ })).toHaveAttribute("href", "tel:01012345678");
    await pair.memberPage.getByRole("button", { name: "전화할 대상 선택" }).click();
    const choices = pair.memberPage.getByTestId("property-phone-choices");
    await expect(choices).toBeVisible();
    await expect(choices.getByRole("link", {name:"010-1234-5678"})).toHaveAttribute("href", "tel:01012345678");
    await expect(choices.getByRole("link", {name:"010-9876-5432"})).toHaveAttribute("href", "tel:01098765432");
    await expect(pair.memberPage.getByRole("heading", { name: "전화할 등록건 선택" })).toHaveCount(0);
  } finally {
    await pair.ownerCtx.close();
    await pair.memberCtx.close();
  }
});

test("받은 팀공유 원본에 연락처가 없으면 전화 아이콘으로 재확인하고 안내한다", async ({ browser }) => {
  const pair = await createTeamPair(browser);
  try {
    const auth = await getAppAuth(pair.ownerPage);
    if (!auth?.user?.id) throw new Error("owner auth missing");
    const item = await insertSharedProperty({ ownerUserId: auth.user.id, workspaceId: pair.ws.workspaceId, marker: "전화미등록", shared: true });
    const admin = serviceSupabase();
    const { data, error } = await admin.from("listed_properties").select("payload").eq("id", item.id).single();
    if (error || !data) throw new Error("fixture read failed");
    const { error: updateError } = await admin.from("listed_properties").update({
      payload: { ...data.payload, tenantPhone: "", landlordPhone: "" },
    }).eq("id", item.id);
    if (updateError) throw new Error("fixture update failed");
    await pair.memberPage.goto("/properties");
    const row = pair.memberPage.locator(`#list-property-${item.id}`);
    await expect(row.getByRole("button", { name: "공유 연락처 확인" })).toBeVisible();
    await row.getByRole("button", { name: "공유 연락처 확인" }).click();
    await expect(pair.memberPage.getByText("공유된 매물에 등록된 전화번호가 없습니다.")).toBeVisible();
    await expect(pair.memberPage.getByTestId("property-phone-choices").getByRole("link")).toHaveCount(0);
    await pair.memberPage.getByTestId("property-phone-choices").getByRole("button", {name:"취소"}).click();
  } finally {
    await pair.ownerCtx.close();
    await pair.memberCtx.close();
  }
});
