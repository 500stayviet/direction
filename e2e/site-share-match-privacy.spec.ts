import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  getAppAuth,
  insertSiteMatchPair,
  requireE2eBackendEnv,
} from "./helpers";
import { createTeamPair } from "./teamHelpers";

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

const SECRET = {
  customerName: "비공개고객갑",
  customerPhone: "010-7111-1001",
  tenantPhone: "010-7222-2002",
  landlordPhone: "010-7333-3003",
  partnerAgency: {
    name: "비공개협력공인",
    dong: "암사동",
    phone: "010-7444-4004",
  },
  ownerPhone: "010-7555-5005",
  memberPhone: "010-7666-6006",
  customerNotes: "메모속고객명비공개고객갑",
  propertyNotes: "메모속비밀",
  doorPassword: "9999",
};

function digits(phone: string) {
  return phone.replace(/\D/g, "");
}

async function expectNoSecrets(scope: Locator) {
  const forbidden = [
    SECRET.customerName,
    SECRET.customerPhone,
    SECRET.tenantPhone,
    SECRET.landlordPhone,
    SECRET.partnerAgency.name,
    SECRET.partnerAgency.phone,
    SECRET.partnerAgency.dong,
    SECRET.customerNotes,
    SECRET.propertyNotes,
    SECRET.doorPassword,
    "멤버개인이름",
    "오너개인이름",
    "공유자",
    "임차인",
    "임대인",
    "협력부동산",
  ];
  for (const text of forbidden) {
    await expect(scope.getByText(text, { exact: false })).toHaveCount(0);
  }
  const telForbidden = [
    digits(SECRET.customerPhone),
    digits(SECRET.tenantPhone),
    digits(SECRET.landlordPhone),
    digits(SECRET.partnerAgency.phone),
  ];
  for (const d of telForbidden) {
    await expect(scope.locator(`a[href="tel:${d}"]`)).toHaveCount(0);
  }
}

/** 팀원 비공유 건 — 상호와 동까지만 보이고 정확한 주소·업체 번호·전화·채팅은 없다 */
async function expectSummaryOnly(scope: Locator, shopName: string, phone: string, jibun: string) {
  await expect(scope.getByText(shopName, { exact: false }).first()).toBeVisible({ timeout: 30_000 });
  await expect(scope.getByText("천호동", { exact: false }).first()).toBeVisible();
  await expect(scope.getByText("팀원 비공유").first()).toBeVisible();
  await expect(scope.getByText(phone, { exact: false })).toHaveCount(0);
  await expect(scope.getByText(jibun, { exact: false })).toHaveCount(0);
  await expect(scope.locator('a[href^="tel:"]')).toHaveCount(0);
  await expect(scope.getByTestId("network-card-chat")).toHaveCount(0);
  await expectNoSecrets(scope);
}

async function fetchMatchPoolViaPage(page: Page): Promise<unknown> {
  return page.evaluate(async () => {
    const raw = localStorage.getItem("realty_app_auth_v1");
    if (!raw) throw new Error("no auth");
    const { access_token: token } = JSON.parse(raw) as {
      access_token?: string;
    };
    if (!token) throw new Error("no token");
    const res = await fetch("/api/match-pool", {
      headers: { Authorization: `Bearer ${token}` },
      credentials: "same-origin",
    });
    if (!res.ok) throw new Error(`match-pool ${res.status}`);
    return res.json();
  });
}

function isForeignSitePoolItem(
  entity: { createdBy?: string; workspaceShared?: boolean },
  viewerUserId: string
): boolean {
  return (
    Boolean(entity.createdBy) &&
    entity.createdBy !== viewerUserId &&
    !entity.workspaceShared
  );
}

function assertPoolResponseClean(
  body: {
    customers?: Array<{
      id?: string;
      createdBy?: string;
      workspaceShared?: boolean;
      name?: string;
      phone?: string;
      notes?: string;
      createdByName?: string;
    }>;
    properties?: Array<{
      id?: string;
      createdBy?: string;
      workspaceShared?: boolean;
      tenantPhone?: string;
      landlordPhone?: string;
      notes?: string;
      floorPassword?: string;
      roomPassword?: string;
      password?: string;
      createdByName?: string;
      partnerAgency?: { name?: string; phone?: string };
    }>;
  },
  viewerUserId: string
) {
  for (const c of body.customers ?? []) {
    if (!isForeignSitePoolItem(c, viewerUserId)) continue;
    expect(c.name?.trim() ?? "", "site customer name").toBe("");
    expect(c.phone?.trim() ?? "", "site customer phone").toBe("");
    expect(c.notes?.trim() ?? "", "site customer notes").toBe("");
    expect(c.createdByName?.trim() ?? "", "site customer createdByName").toBe(
      ""
    );
  }
  for (const p of body.properties ?? []) {
    if (!isForeignSitePoolItem(p, viewerUserId)) continue;
    expect(p.tenantPhone?.trim() ?? "", "site property tenantPhone").toBe("");
    expect(p.landlordPhone?.trim() ?? "", "site property landlordPhone").toBe(
      ""
    );
    expect(p.notes?.trim() ?? "", "site property notes").toBe("");
    expect(p.floorPassword?.trim() ?? "", "site property floorPassword").toBe(
      ""
    );
    expect(p.roomPassword?.trim() ?? "", "site property roomPassword").toBe(
      ""
    );
    expect(p.password?.trim() ?? "", "site property password").toBe("");
    expect(p.createdByName?.trim() ?? "", "site property createdByName").toBe(
      ""
    );
    expect(p.partnerAgency?.name?.trim() ?? "", "site partner name").toBe("");
    expect(p.partnerAgency?.phone?.trim() ?? "", "site partner phone").toBe("");
  }
}

test("팀원 비공유 매칭 — 상호·동만 (주소·전화·고객·당사자·협력 숨김)", async ({
  browser,
}) => {
  const pair = await createTeamPair(browser);
  const ownerAuth = await getAppAuth(pair.ownerPage);
  const memberAuth = await getAppAuth(pair.memberPage);
  if (!ownerAuth?.user?.id || !memberAuth?.user?.id) {
    throw new Error("auth missing");
  }

  const { customerId, propertyId, address } = await insertSiteMatchPair({
    memberUserId: memberAuth.user.id,
    ownerUserId: ownerAuth.user.id,
    workspaceId: pair.ws.workspaceId,
    privacy: {
      customerName: SECRET.customerName,
      customerPhone: SECRET.customerPhone,
      tenantPhone: SECRET.tenantPhone,
      landlordPhone: SECRET.landlordPhone,
      partnerAgency: SECRET.partnerAgency,
      ownerShopName: pair.owner.shopName,
      ownerPhone: SECRET.ownerPhone,
      memberShopName: pair.member.shopName,
      memberPhone: SECRET.memberPhone,
      customerNotes: SECRET.customerNotes,
      propertyNotes: SECRET.propertyNotes,
      doorPassword: SECRET.doorPassword,
    },
  });
  const jibun = address.split(" ").at(-1)!;

  // 멤버 고객 리스트 — 본인 고객 전화는 아이콘 링크로 확인
  await pair.memberPage.goto("/customers");
  const phoneLink = pair.memberPage.locator(`#list-customer-${customerId}`)
    .getByRole("link", { name: `전화 걸기 ${SECRET.customerPhone}` });
  await expect(phoneLink).toBeVisible({ timeout: 25_000 });
  await expect(phoneLink).toHaveAttribute("href", `tel:${digits(SECRET.customerPhone)}`);

  await pair.memberPage.goto(`/customers/${customerId}`);
  assertPoolResponseClean(
    (await fetchMatchPoolViaPage(pair.memberPage)) as Parameters<
      typeof assertPoolResponseClean
    >[0],
    memberAuth.user.id
  );

  const partnerProps = pair.memberPage.getByTestId("network-section-customer");
  await expectSummaryOnly(partnerProps, pair.owner.shopName, SECRET.ownerPhone, jibun);
  await partnerProps.getByTestId("network-compact-card").first().click();
  await expectSummaryOnly(pair.memberPage.getByTestId("network-match-detail"), pair.owner.shopName, SECRET.ownerPhone, jibun);
  await pair.memberPage.keyboard.press("Escape");

  await pair.ownerPage.goto(`/properties/${propertyId}`);
  assertPoolResponseClean(
    (await fetchMatchPoolViaPage(pair.ownerPage)) as Parameters<
      typeof assertPoolResponseClean
    >[0],
    ownerAuth.user.id
  );

  const partnerCustomers = pair.ownerPage.getByTestId("network-section-property");
  await expectSummaryOnly(partnerCustomers, pair.member.shopName, SECRET.memberPhone, jibun);
  await partnerCustomers.getByTestId("network-compact-card").first().click();
  await expectSummaryOnly(pair.ownerPage.getByTestId("network-match-detail"), pair.member.shopName, SECRET.memberPhone, jibun);

  await pair.ownerCtx.close();
  await pair.memberCtx.close();
});
