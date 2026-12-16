import { expect, test } from "@playwright/test";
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

test.beforeEach(({ page: _page }, testInfo) => {
  requireE2eBackendEnv(testInfo);
});

for (const width of [320, 430]) {
  test(`매물 상세 ${width}px: 한 줄 헤더·버튼 색·공유 배지·조건 배지·공유/수정/삭제 흐름`, async ({ page }) => {
    const user = uniqueUser("pddesign");
    let userId: string | undefined;
    try {
      await page.setViewportSize({ width, height: 800 });
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      userId = (await getAppAuth(page))?.user?.id;
      if (!userId) throw new Error("no user id");
      const prop = await insertSharedProperty({
        ownerUserId: userId,
        workspaceId: null,
        marker: "pddesign",
        shared: false,
      });
      const admin = serviceSupabase();
      const { data, error } = await admin.from("listed_properties").select("payload").eq("id", prop.id).single();
      if (error || !data) throw new Error("fixture read failed");
      const { error: updateError } = await admin
        .from("listed_properties")
        .update({ payload: {
          ...data.payload, roomType: "투룸", usableArea: 16, loanAvailable: "유",
          elevator: null, options: ["에어컨"], landlordPhone: "01087654321",
        } })
        .eq("id", prop.id);
      if (updateError) throw new Error("fixture update failed");

      await prepareAppPage(page);
      await page.goto(`/properties/${prop.id}`);

      const back = page.getByRole("link", { name: "뒤로" });
      const title = page.getByRole("heading", { name: "매물 정보" });
      const share = page.getByTestId("property-detail-share");
      const edit = page.getByRole("button", { name: "수정", exact: true });
      const del = page.getByRole("button", { name: "삭제", exact: true });
      await expect(edit).toBeVisible({ timeout: 30_000 });
      // 헤더에는 더 이상 공유하기가 없고 뒤로·제목·수정·삭제가 한 줄에 있다
      await expect(page.getByRole("button", { name: "공유하기", exact: true })).toHaveCount(1);
      const boxes = await Promise.all([back, title, edit, del].map((l) => l.boundingBox()));
      const centers = boxes.map((b) => (b ? b.y + b.height / 2 : NaN));
      expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(3);
      // 320px에서도 제목이 잘리지 않는다
      expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
      await expect(edit).toHaveClass(/bg-white/);
      await expect(edit).toHaveClass(/border-gray-300/);
      await expect(edit).toHaveClass(/text-gray-800/);

      // 공유하기: 협업공유 배지와 한 줄, 약 26~30px 외형, 44px 이상 클릭 영역
      const network = page.getByRole("button", { name: "협업공유", exact: true });
      await expect(share).toHaveText("공유하기");
      const [copyBox, netBox] = await Promise.all([share.boundingBox(), network.boundingBox()]);
      if (!copyBox || !netBox) throw new Error("no copy/network box");
      // 바깥 실제 버튼은 44px, 안쪽 표시는 약 26~30px
      const faceBox = await share.getByTestId("property-detail-share-face").boundingBox();
      if (!faceBox) throw new Error("no copy face box");
      expect(copyBox.height).toBeGreaterThanOrEqual(44);
      expect(faceBox.height).toBeGreaterThanOrEqual(26);
      expect(faceBox.height).toBeLessThanOrEqual(30);
      expect(Math.abs(faceBox.y + faceBox.height / 2 - (netBox.y + netBox.height / 2))).toBeLessThanOrEqual(1);
      expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(width);
      expect(copyBox.x).toBeGreaterThanOrEqual(netBox.x + netBox.width);
      // 실제 좌표 hit: 버튼 위·아래 끝과 좌·우 끝
      const midY = copyBox.y + copyBox.height / 2;
      const points: Array<[number, number]> = [
        [copyBox.x + copyBox.width / 2, copyBox.y + 2],
        [copyBox.x + copyBox.width / 2, copyBox.y + copyBox.height - 2],
        [copyBox.x + 2, midY],
        [copyBox.x + copyBox.width - 2, midY],
      ];
      for (const [x, y] of points) {
        const hit = await page.evaluate(
          ([px, py]) => document.elementFromPoint(px!, py!)?.closest("[data-testid='property-detail-share']") !== null,
          [x, y]
        );
        expect(hit).toBeTruthy();
      }
      await expect(del).toHaveClass(/bg-red-50/);
      await expect(del).toHaveClass(/text-red-600/);
      const matching = page.getByTestId("detail-match-heading");
      await expect(matching.getByRole("heading", { name: "조건에 맞는 고객" })).toBeVisible();
      await expect(matching.getByTestId("property-detail-match-count")).toHaveText(/^총 매칭 \d+건$/, { timeout: 30_000 });

      // 팀이 없으면 협업공유 배지만 독립적으로 보인다
      await expect(page.getByRole("button", { name: "협업공유", exact: true })).toHaveAttribute("aria-pressed", "false");
      await expect(page.getByRole("button", { name: "팀공유", exact: true })).toHaveCount(0);
      await expect(page.getByText("대출 가능", { exact: true })).toHaveCSS("background-color", "rgb(232, 248, 241)");
      await expect(page.getByText("주차 불가", { exact: true })).toHaveCSS("color", "rgb(185, 28, 28)");
      await expect(page.getByText("엘리베이터 미입력", { exact: true })).toHaveClass(/bg-gray-100/);
      // 상태 문구는 읽기 보조용(sr-only)으로만 유지하고 화면에는 라벨만 보인다
      await expect(page.getByText("대출 가능", { exact: true }).locator(".sr-only")).toHaveText("가능");
      await expect(page.getByText("에어컨", { exact: true })).toHaveCSS("background-color", "rgb(232, 248, 241)");
      await expect(page.getByText("에어컨", { exact: true })).toHaveClass(/rounded-full/);
      const rows = await Promise.all(
        ["금액", "관리비", "평형 (약)", "방 · 화장실"].map(
          (name) => page.getByText(name, { exact: true }).locator("..").boundingBox()
        )
      );
      const [amountRow, maintenanceRow, areaRow, roomsRow] = rows;
      expect(amountRow && maintenanceRow && areaRow && roomsRow &&
        amountRow.y < maintenanceRow.y && maintenanceRow.y < areaRow.y && areaRow.y < roomsRow.y &&
        amountRow.width === maintenanceRow.width).toBeTruthy();
      for (const name of ["금액", "관리비"]) {
        const label = page.getByText(name, { exact: true });
        const labelBox = await label.boundingBox();
        const valueBox = await label.locator("..").locator("p").nth(1).boundingBox();
        expect(labelBox && valueBox && valueBox.y >= labelBox.y + labelBox.height &&
          Math.abs(valueBox.x - labelBox.x) <= 1).toBeTruthy();
      }

      // 압축 주소·전화: 큰 안내 제목 없이 번호마다 한 행, 44px 이상
      await expect(page.getByText("원터치 네비게이션")).toHaveCount(0);
      await expect(page.getByText("원터치 전화")).toHaveCount(0);
      const address = page.getByRole("button", { name: new RegExp(`주소.*${prop.jibun}`) });
      await expect(address.getByText("주소", { exact: true })).toBeVisible();
      await expect(address.getByText("네비", { exact: true })).toHaveCount(0);
      const addressValue = page.getByTestId("property-detail-address");
      const place = page.getByTestId("property-detail-place");
      // 정상 길이 지번은 잘림 없이 한 줄
      const expectOneLine = async () => {
        await expect(addressValue).toContainText(prop.jibun);
        expect(
          await addressValue.evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth &&
              el.getBoundingClientRect().height < parseFloat(getComputedStyle(el).lineHeight) * 1.5
          )
        ).toBeTruthy();
      };
      await expectOneLine();
      // 호실은 주소 아래 별도 줄
      await expect(place).toHaveText(/101/);
      const addressBox = await addressValue.boundingBox();
      const placeBox = await place.boundingBox();
      expect(addressBox && placeBox && placeBox.y >= addressBox.y + addressBox.height - 1).toBeTruthy();
      const tenant = page.getByRole("link", { name: /임차인/ });
      const landlord = page.getByRole("link", { name: /임대인/ });
      await expect(tenant).toHaveAttribute("href", "tel:01012345678");
      await expect(landlord).toHaveAttribute("href", "tel:01087654321");
      for (const target of [address, tenant, landlord]) {
        const box = await target.boundingBox();
        expect(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= width).toBeTruthy();
      }
      for (const [target, label] of [[address, "주소"], [tenant, "임차인"], [landlord, "임대인"]] as const) {
        const button = await target.boundingBox();
        const badge = await target.getByText(label, { exact: true }).boundingBox();
        expect(button && badge && badge.x > button.x && badge.x - button.x <= 12 &&
          Math.abs(badge.y + badge.height / 2 - button.y) <= 2).toBeTruthy();
      }
      await expect(address.locator("svg")).toHaveCount(0);
      await expect(addressValue).toHaveCSS("text-align", "center");
      // 상세 카드에는 왼쪽 거래색 띠가 없다
      await expect(page.locator('div[aria-hidden][class*="w-1.5 shrink-0"]')).toHaveCount(0);
      const fullAddress = (await addressValue.textContent())?.trim() ?? "";
      expect(fullAddress).toContain(prop.jibun);
      await address.click();
      await expect(page.getByTestId("navi-app-picker")).toBeVisible();
      // 선택창에서 전체 목적지 주소를 확인할 수 있다
      await expect(page.getByTestId("navi-app-address")).toHaveText(fullAddress);
      await page.getByTestId("navi-app-picker").getByRole("button", { name: "취소", exact: true }).click();
      await expect(page.getByTestId("navi-app-picker")).toBeHidden();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);

      // 거래 3종 배지 색·표기, 건물명+호실 / 건물명만 있는 주소 둘째 줄
      const deals = [
        { dealType: "전세", roomType: "원룸", buildingName: "이투이빌", roomNo: "101호", maintenanceFee: 10, maintenanceIncludes: ["주차"], parkingType: "유", parkingFeeType: "포함", bg: "rgb(223, 241, 238)", fg: "rgb(45, 122, 110)" },
        { dealType: "월세", roomType: "투룸", buildingName: "이투이빌", roomNo: "", bg: "rgb(227, 238, 247)", fg: "rgb(47, 111, 159)" },
        { dealType: "매매", roomType: "아파트", buildingName: "", roomNo: "", bg: "rgb(236, 233, 247)", fg: "rgb(100, 88, 168)" },
      ];
      for (const { bg, fg, ...patch } of deals) {
        const { error: dealError } = await admin
          .from("listed_properties")
          .update({ payload: { ...data.payload, ...patch } })
          .eq("id", prop.id);
        if (dealError) throw new Error("deal fixture update failed");
        await page.reload();
        const badge = page.getByTestId("detail-deal-badge");
        await expect(badge).toHaveText(`${patch.dealType} · ${patch.roomType}`);
        await expect(badge).toHaveCSS("background-color", bg);
        await expect(badge).toHaveCSS("color", fg);
        await expectOneLine();
        if (patch.maintenanceIncludes?.includes("주차")) {
          const parkingChip = page.locator("span.rounded-full", { hasText: "관리비 포함" });
          await expect(parkingChip).toBeVisible();
          // 읽기 보조(sr-only)와 보이는 비용 부분을 구분한다
          await expect(parkingChip.locator(".sr-only")).toHaveText("가능");
          await expect(parkingChip).toHaveText(/^주차\s*가능\s*·\s*관리비 포함$/);
        }
        if (patch.buildingName) {
          await expect(place).toContainText(patch.buildingName);
          if (patch.roomNo) await expect(place).toContainText(patch.roomNo);
        } else {
          await expect(place).toHaveCount(0);
        }
      }

      // 복사 미리보기: 기본값, 상태 토글, 복사 텍스트, 다시 열 때 초기화, 안내 문구 색
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await share.click();
      await expect(page.getByText("매물 공유 미리보기")).toBeVisible();
      const optionLabel = (name: string) => page.locator("label", { hasText: name });
      const checkbox = (name: string) => optionLabel(name).locator("input[type='checkbox']");
      await expect(optionLabel("지번 가리기")).toBeVisible();
      const order = await page.locator("label").evaluateAll((els) => els.map((el) => el.textContent?.trim()));
      expect(order.filter((t) => ["지번 가리기", "호실 제외", "추가내용 제외"].includes(t ?? ""))).toEqual([
        "지번 가리기",
        "호실 제외",
        "추가내용 제외",
      ]);
      await expect(checkbox("지번 가리기")).not.toBeChecked();
      await expect(checkbox("호실 제외")).toBeChecked();
      await expect(checkbox("추가내용 제외")).toBeChecked();
      const notice = page.getByTestId("share-modal-notice");
      await expect(notice).toHaveCSS("background-color", "rgb(255, 247, 237)");
      await expect(notice).toHaveCSS("color", "rgb(194, 65, 12)");
      const previewText = page.locator("pre");
      await expect(previewText).not.toContainText("번 매물");
      await expect(previewText).not.toContainText("추가내용:");
      await expect(previewText).not.toContainText("호실:");
      const addressLine = async () =>
        ((await previewText.innerText()).split("\n").find((l) => l.startsWith("주소:")) ?? "").trim();
      const fullShareAddress = await addressLine();
      await optionLabel("지번 가리기").click();
      await expect(checkbox("지번 가리기")).toBeChecked();
      const maskedAddress = await addressLine();
      expect(maskedAddress.length).toBeLessThanOrEqual(fullShareAddress.length);
      expect(maskedAddress).not.toMatch(/\d/);
      // 토글로 표시가 실제로 바뀐다 (지번이 있던 주소는 달라져야 함)
      if (/\d/.test(fullShareAddress)) expect(maskedAddress).not.toBe(fullShareAddress);
      const textBeforeExtra = await previewText.innerText();
      await optionLabel("추가내용 제외").click();
      await expect(checkbox("추가내용 제외")).not.toBeChecked();
      await expect(previewText).not.toHaveText(textBeforeExtra);
      // 짧은 높이 500px에서도 안내·옵션·하단 복사 버튼이 화면 안에 들어온다
      const originalSize = page.viewportSize();
      await page.setViewportSize({ width, height: 500 });
      for (const target of [
        notice,
        optionLabel("지번 가리기"),
        optionLabel("추가내용 제외"),
        page.getByRole("button", { name: "복사하기", exact: true }).last(),
      ]) {
        await target.scrollIntoViewIfNeeded();
        const box = await target.boundingBox();
        expect(box && box.y >= 0 && box.y + box.height <= 500).toBeTruthy();
      }
      if (originalSize) await page.setViewportSize(originalSize);
      await page.getByRole("button", { name: "복사하기", exact: true }).last().click();
      await expect(page.getByText("매물 내용이 복사되었습니다.")).toBeVisible();
      const clipboard = await page.evaluate(() => navigator.clipboard.readText());
      expect(clipboard.replace(/\r\n/g, "\n")).toBe(await previewText.innerText());
      expect(clipboard).toContain(maskedAddress);
      await page.getByRole("button", { name: "닫기", exact: true }).last().click();
      await expect(page.getByText("매물 공유 미리보기")).toBeHidden();
      await share.click();
      await expect(checkbox("지번 가리기")).not.toBeChecked();
      await expect(checkbox("추가내용 제외")).toBeChecked();
      expect(await addressLine()).toBe(fullShareAddress);
      await page.getByRole("button", { name: "닫기", exact: true }).last().click();
      await expect(page.getByText("매물 공유 미리보기")).toBeHidden();

      await edit.click();
      await expect(page.getByRole("heading", { name: "매물 정보 수정" })).toBeVisible();
      await page.getByRole("button", { name: "취소", exact: true }).first().click();
      await expect(title).toBeVisible();

      await del.click();
      await expect(page.getByText("삭제하면 복구할 수 없습니다.")).toBeVisible();
      await page.getByRole("button", { name: "취소", exact: true }).click();
      await expect(page.getByText("삭제하면 복구할 수 없습니다.")).toBeHidden();
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
