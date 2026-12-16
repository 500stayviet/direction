import { expect, test } from "@playwright/test";
import {
  allowDeviceConsentIfShown,
  emitTalkStep,
  getAppAuth,
  loginViaUi,
  prepareIntakeE2ePage,
  purgeE2eUser,
  requireE2eBackendEnv,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test("매물 대화 입력: 연락처로 시작해 다음·이전에서도 마이크는 말하기를 눌러야 켜진다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("talkdel");
  let userId: string | undefined;
  try {
    await prepareIntakeE2ePage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);

    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await page.goto("/properties/new");
    await page.getByRole("button", { name: "대화로 입력" }).click();
    await allowDeviceConsentIfShown(page);

    // 카드가 열려도 자동으로 듣지 않고, 말하기를 눌러야 시작한다
    const primary = page.getByTestId("intake-talk-primary");
    await expect(primary).toHaveText("말하기");
    await primary.click();
    await expect(primary).toHaveText("정지");

    await emitTalkStep(page, "임대인 010-3333-4444");
    await expect(page.getByTestId("intake-talk-row-landlordPhone")).toContainText(
      "010-3333-4444"
    );

    // 다음으로 거래종류 카드를 열어도 마이크는 꺼져 있다(말하기)
    await page.getByRole("button", { name: "다음" }).click();
    await expect(primary).toHaveText("말하기");

    // 이전으로 돌아오면 입력된 값이 남고 다시 말하기로 수정한다
    await page.getByRole("button", { name: "이전" }).click();
    await expect(page.getByTestId("intake-talk-row-landlordPhone")).toContainText(
      "010-3333-4444"
    );
    await expect(primary).toHaveText("다시 말하기");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물 대화 입력: 정지하면 값이 남고 다시 말하기로 같은 칸을 다시 받는다", async ({
  page,
}) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("talkstop");
  let userId: string | undefined;
  try {
    await prepareIntakeE2ePage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);

    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await page.goto("/properties/new");
    await page.getByRole("button", { name: "대화로 입력" }).click();
    await allowDeviceConsentIfShown(page);

    const primary = page.getByTestId("intake-talk-primary");
    const phoneRow = page.getByTestId("intake-talk-row-landlordPhone");

    // 첫 듣기에서 발화 없이 정지하면 '말하기'로 돌아간다
    await primary.click();
    await expect(primary).toHaveText("정지");
    await primary.click();
    await expect(primary).toHaveText("말하기");

    // 말하기 → 임대인 첫 번호: 인식되면 카드가 자동 정지되어 '다시 말하기'
    await primary.click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "임대인 010-3333-4444");
    await expect(phoneRow).toContainText("010-3333-4444");
    await expect(primary).toHaveText("다시 말하기");

    // 다시 말하기: 같은 칸을 새로 받는다
    await primary.click();
    await expect(primary).toHaveText("정지");
    await emitTalkStep(page, "임대인 010-5555-6666");
    await expect(phoneRow).toContainText("010-5555-6666");
    await expect(phoneRow).not.toContainText("010-3333-4444");
  } finally {
    await purgeE2eUser(userId);
  }
});
