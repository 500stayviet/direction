import { expect, test } from "@playwright/test";
import {
  getAppAuth,
  loginViaUi,
  prepareAppPage,
  requireE2eBackendEnv,
  purgeE2eUser,
  signupViaUi,
  uniqueUser,
} from "./helpers";

test("고객등록: 거래종류 접기·매물유형 모달·3룸+ 방/화장실 라벨", async ({
  page,
}) => {
  const user = uniqueUser("choice");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await prepareAppPage(page);
    await page.goto("/customers/new");
    await expect(page.getByRole("button", { name: "매물유형선택" })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("button", { name: "고객등록 양식" }).click();
    await expect(
      page.getByRole("heading", {
        name: "고객등록 양식 미리보기 (아파트 또는 주택, 원룸용)",
      })
    ).toBeVisible();
    await expect(
      page.getByText(/메시지로 입력으로 붙여넣기하여 고객등록 가능합니다/)
    ).toBeVisible();
    await expect(page.getByText(/고객명 \(예: 홍길동\)/)).toBeVisible();
    await expect(page.getByText(/매물 유형 \(예: 아파트/)).toBeVisible();
    await expect(page.getByText("-제공-")).toBeVisible();
    await page.getByRole("button", { name: "닫기", exact: true }).filter({ hasText: "닫기" }).click();
    await expect(
      page.getByRole("heading", {
        name: "고객등록 양식 미리보기 (아파트 또는 주택, 원룸용)",
      })
    ).toBeHidden();

    await expect(page.getByRole("button", { name: "매매", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "전세", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "월세", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "매매", exact: true }).click();
    await expect(
      page.getByText('거래종류 변경희망 시 "매매"를 다시 누르세요')
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "전세", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "월세", exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "매매", exact: true }).click();
    await expect(page.getByRole("button", { name: "전세", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "월세", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "매물유형선택" }).click();
    await expect(page.getByRole("heading", { name: "매물 유형 선택" })).toBeVisible();
    await page.getByRole("button", { name: "3룸+", exact: true }).click();
    await expect(page.getByRole("heading", { name: "매물 유형 선택" })).toBeVisible();
    await expect(
      page.getByTestId("room-count-options").getByRole("button", { name: "1개" })
    ).toHaveCount(0);
    await expect(
      page.getByTestId("room-count-options").getByRole("button", { name: "3개" })
    ).toBeVisible();
    await expect(
      page.getByTestId("room-count-options").getByRole("button", { name: "8개" })
    ).toBeVisible();
    await expect(
      page.getByTestId("bathroom-count-options").getByRole("button", { name: "8개" })
    ).toBeVisible();
    await page
      .getByTestId("room-count-options")
      .getByRole("button", { name: "4개" })
      .click();
    await page.getByRole("button", { name: "선택완료" }).click();
    await expect(
      page.getByText('매물유형 변경희망 시 "3룸+"을 다시 누르세요')
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "원룸", exact: true })).toHaveCount(0);
    await expect(
      page.getByTestId("room-count-options").getByRole("button", { name: "4개" })
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "4개", exact: true })).toBeVisible();
    await expect(page.getByText("선택구")).toHaveCount(0);
    await expect(page.getByText("선택동")).toHaveCount(0);

    await page.getByRole("button", { name: "3룸+", exact: true }).click();
    await expect(page.getByRole("heading", { name: "매물 유형 선택" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "매물 유형 선택" })).toBeHidden();
    await expect(page.getByRole("button", { name: "3룸+", exact: true })).toBeVisible();
  } finally {
    await purgeE2eUser(userId);
  }
});

test("매물등록: 거래종류 다시 누르면 세 개가 다시 보인다", async ({ page }) => {
  const user = uniqueUser("pchoice");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    const auth = await getAppAuth(page);
    userId = auth?.user?.id;

    await prepareAppPage(page);
    await page.goto("/properties/new");
    await expect(page.getByRole("heading", { name: "매물 등록" })).toBeVisible({
      timeout: 30_000,
    });

    await page.getByRole("button", { name: "매물등록 양식" }).click();
    await expect(
      page.getByRole("heading", { name: "매물등록 양식 미리보기" })
    ).toBeVisible();
    await expect(
      page.getByText(/메시지로 입력으로 붙여넣기하여 매물등록 가능합니다/)
    ).toBeVisible();
    await page.getByRole("button", { name: "닫기", exact: true }).filter({ hasText: "닫기" }).click();

    await page.getByRole("button", { name: "전세", exact: true }).click();
    await expect(
      page.getByText('거래종류 변경희망 시 "전세"를 다시 누르세요')
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "매매", exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "전세", exact: true }).click();
    await expect(page.getByRole("button", { name: "매매", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "월세", exact: true })).toBeVisible();

    await expect(page.getByTestId("property-address-select")).toHaveText(
      "매물주소선택"
    );
    await expect(page.getByText("도로명 주소 사용불가")).toBeVisible();
    await page.getByTestId("property-address-select").click();
    await expect(page.getByRole("heading", { name: "구 선택" })).toBeVisible();
    await page.getByRole("button", { name: "강동구", exact: true }).click();
    await expect(page.getByRole("heading", { name: /동 선택/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "선택완료" })).toHaveCount(0);
    await page.getByRole("button", { name: "성내동", exact: true }).click();
    await expect(page.getByRole("heading", { name: /동 선택/ })).toBeHidden();
    await expect(page.getByTestId("property-address-chip")).toHaveText(
      /강동구\s*·\s*성내동/
    );
    await expect(
      page.getByText('매물주소 변경희망 시 "강동구 · 성내동"을 다시 누르세요')
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "삭제" })).toHaveCount(0);

    await expect(
      page.getByText("구·동·지번이 정확하지 않으면 원터치네비 기능이 정상지원 되지 않습니다.")
    ).toBeVisible();
    const roomNo = page.getByPlaceholder("예) 힐스테이트 ooo동 ooo호");
    await expect(roomNo).toBeVisible();
    await roomNo.fill("1203");
    await roomNo.blur();
    await expect(roomNo).toHaveValue("1203호");

    await roomNo.fill("101-101");
    await roomNo.blur();
    await expect(roomNo).toHaveValue("101동 101호");

    await roomNo.fill("101/101");
    await roomNo.blur();
    await expect(roomNo).toHaveValue("101동 101호");

    await roomNo.fill("101 101호");
    await roomNo.blur();
    await expect(roomNo).toHaveValue("101동 101호");

    await roomNo.fill("101동 101");
    await roomNo.blur();
    await expect(roomNo).toHaveValue("101동 101호");

    await roomNo.fill("힐스테이트 101-101");
    await roomNo.blur();
    await expect(roomNo).toHaveValue("힐스테이트 101동 101호");

    await roomNo.fill("101호");
    await roomNo.blur();
    await expect(roomNo).toHaveValue("101호");

    await expect(page.getByLabel("관리비")).toHaveCount(0);
    await page.getByRole("button", { name: "전세", exact: true }).click();
    await expect(page.getByLabel("관리비")).toBeVisible();
    await expect(page.getByText("관리비 포함 항목")).toHaveCount(0);
    const fee = page.getByLabel("관리비");
    await fee.fill("0");
    await fee.blur();
    const feeZeroChip = page.locator("button").filter({ hasText: "0만원" });
    await expect(feeZeroChip).toBeVisible();
    await expect(page.getByText("관리비 포함 항목")).toHaveCount(0);
    await feeZeroChip.click();
    await fee.fill("10");
    await fee.blur();
    await expect(page.locator("button").filter({ hasText: "10만원" })).toBeVisible();
    await expect(page.getByText("관리비 포함 항목")).toBeVisible();
    await page.getByRole("button", { name: "전세", exact: true }).click();
    await page.getByRole("button", { name: "매매", exact: true }).click();
    await expect(page.getByLabel("관리비")).toHaveCount(0);
  } finally {
    await purgeE2eUser(userId);
  }
});

test("공통 확인 화면(12-c): 행 목록 상태 구분·눌러서 수정·복귀 시 원행 포커스", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("review");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    await prepareAppPage(page);
    await page.route("**/api/intake-ai**", (route) => route.abort());

    await page.goto("/customers/new");
    await page.getByRole("button", { name: /^메시지로 입력/ }).click();
    await page
      .getByLabel("메시지", { exact: true })
      .fill("010-5555-6666 원룸 월세 1000/50 강동구 성내동");
    await page.getByRole("button", { name: "반영하기" }).click();

    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible({ timeout: 20_000 });
    // 필수 누락은 ‘입력 필요’, 선택 미입력은 ‘미입력’으로 글자로 구분하고 조치 건수에 필수만 센다
    await expect(page.locator('[data-review-status="required"]').first()).toContainText("입력 필요");
    await expect(page.locator('[data-review-row="notes"]')).toContainText("미입력");
    await expect(page.getByTestId("review-action-count")).toContainText("건");

    // 행 탭 → 해당 단계 → 취소 → 확인 화면의 같은 행에 포커스
    const money = page.locator('[data-review-row="money"]');
    await money.click();
    await expect(page.getByRole("button", { name: "수정 완료" })).toBeVisible();
    await page.getByRole("button", { name: "취소", exact: true }).click();
    await expect(money).toBeFocused();

    // 키보드 Enter·Space로도 연다 → 수정 완료 후 원행 포커스
    const notes = page.locator('[data-review-row="notes"]');
    await notes.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "수정 완료" })).toBeVisible();
    await page.getByRole("button", { name: "수정 완료" }).click();
    await expect(notes).toBeFocused();
    await page.keyboard.press(" ");
    await expect(page.getByRole("button", { name: "수정 완료" })).toBeVisible();
    await page.getByRole("button", { name: "취소", exact: true }).click();
    await expect(notes).toBeFocused();

    // 390px 가로 넘침 없음
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
  } finally {
    await purgeE2eUser(userId);
  }
});

for (const [path, title, nextTitle] of [
  ["/customers/new", "어떤 거래를 찾으세요?", "어떤 매물을 찾으세요?"],
  ["/properties/new", "어떤 거래인가요?", "어떤 매물인가요?"],
] as const) {
  test(`${path}: 직접 입력 취소는 입력 방법 선택으로 돌아간다`, async ({ page }) => {
    requireE2eBackendEnv(test);
    const user = uniqueUser("regcancel");
    let userId: string | undefined;
    try {
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      userId = (await getAppAuth(page))?.user?.id;
      await prepareAppPage(page);
      await page.goto(path.replace("/new", ""));
      // 실제 Next 라우터를 이용해 목록부터 신규 등록으로 들어간다.
      await page.locator(`a[href="${path}"]`).first().click();
      const direct = page.getByRole("button", { name: "직접 입력", exact: true });
      await direct.click();
      await expect(page.getByRole("button", { name: "이전", exact: true })).toBeDisabled();
      await expect(page.locator("header").getByRole("button", { name: "뒤로" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "취소", exact: true })).toHaveCount(1);
      await page.getByTestId("registration-cancel").click();
      await expect(direct).toBeVisible();
      await expect(page).toHaveURL(new RegExp(path + "$"));
      await direct.click();
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      // 거래 버튼만 눌러도 매물·고객 모두 다음 질문이 한 번만 열린다.
      await page.getByRole("button", { name: "월세", exact: true }).click();
      await expect(page.getByRole("heading", { name: nextTitle })).toBeVisible();
      // 이전 질문은 접지 않고 위에 그대로 남으며 새 질문은 아래에 한 번만 열린다.
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await expect(page.getByRole("heading", { name: nextTitle })).toHaveCount(1);
      // 계속 입력하면 고른 거래와 현재 카드가 그대로 남는다.
      await page.getByTestId("registration-cancel").click();
      await page.getByRole("button", { name: "계속 입력", exact: true }).click();
      await expect(page.getByRole("heading", { name: nextTitle })).toBeVisible();
      await page.getByRole("button", { name: "이전", exact: true }).click();
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await expect(page.getByRole("button", { name: "월세", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "전세", exact: true })).toHaveCount(0);
      // 등록 취소 후 다시 들어오면 거래 선택이 초기화되어 첫 카드부터 시작한다.
      await page.getByTestId("registration-cancel").click();
      await page.getByRole("button", { name: "등록 취소", exact: true }).click();
      await expect(direct).toBeVisible();
      await direct.click();
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await expect(page.getByRole("button", { name: "전세", exact: true })).toBeVisible();
      await page.goBack();
      await expect(direct).toBeVisible();
      await expect(page).toHaveURL(new RegExp(path + "$"));
      await expect(page.getByRole("button", { name: "뒤로", exact: true })).toBeVisible();
      await direct.click();
      await expect(page.locator("header").getByRole("button", { name: "뒤로" })).toHaveCount(0);
      await page.getByTestId("registration-cancel").click();
      await expect(direct).toBeVisible();
      await expect(page).toHaveURL(new RegExp(path + "$"));
    } finally {
      await purgeE2eUser(userId);
    }
  });
}

for (const [path, title, nextTitle] of [
  ["/customers/new", "어떤 거래를 찾으세요?", "어떤 매물을 찾으세요?"],
  ["/properties/new", "어떤 거래인가요?", "어떤 매물인가요?"],
] as const) {
  test(`${path}: 직접 입력 첫 카드는 거래종류이고 연락처 입력칸은 뒤에 나온다`, async ({ page }) => {
    requireE2eBackendEnv(test);
    const user = uniqueUser("regfirst");
    let userId: string | undefined;
    try {
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      userId = (await getAppAuth(page))?.user?.id;
      await prepareAppPage(page);
      await page.goto(path);
      await page.getByRole("button", { name: "직접 입력", exact: true }).click();
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await expect(page.getByPlaceholder("예) 010-1234-5678")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "이전", exact: true })).toBeDisabled();

      await page.getByRole("button", { name: "월세", exact: true }).click();
      await expect(page.getByRole("heading", { name: nextTitle })).toBeVisible();
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      // 입력만으로는 다음 칸이 열리지 않고, 연락처·추가내용은 아직 없다.
      await expect(page.getByRole("heading", { name: /연락처를 알려주세요/ })).toHaveCount(0);
      await page.getByRole("button", { name: "이전", exact: true }).click();
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await expect(page.getByRole("heading", { name: nextTitle })).toBeVisible();
    } finally {
      await purgeE2eUser(userId);
    }
  });
}
for (const [path, title, nextTitle] of [
  ["/customers/new", "어떤 거래를 찾으세요?", "어떤 매물을 찾으세요?"],
  ["/properties/new", "어떤 거래인가요?", "어떤 매물인가요?"],
] as const) {
  test(`${path}: 거래를 다시 펼쳐도 확정값이 유지되고 월세→매매로 바꾸면 다음 질문은 한 번만 남는다`, async ({ page }) => {
    requireE2eBackendEnv(test);
    const user = uniqueUser("regdeal");
    let userId: string | undefined;
    try {
      await signupViaUi(page, user);
      await loginViaUi(page, user);
      userId = (await getAppAuth(page))?.user?.id;
      await prepareAppPage(page);
      await page.goto(path);
      await page.getByRole("button", { name: "직접 입력", exact: true }).click();
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await page.getByRole("button", { name: "월세", exact: true }).click();
      await expect(page.getByRole("heading", { name: nextTitle })).toHaveCount(1);
      // 같은 값을 다시 누르면 지우지 않고 선택지만 펼친다 → 다음 질문은 그대로.
      await page.getByRole("button", { name: "월세", exact: true }).click();
      await expect(page.getByRole("button", { name: "매매", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "전세", exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: nextTitle })).toHaveCount(1);
      // 다른 거래를 고르면 선택지가 다시 접히고 질문이 중복 생성되지 않는다.
      await page.getByRole("button", { name: "매매", exact: true }).click();
      await expect(page.getByRole("button", { name: "월세", exact: true })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: nextTitle })).toHaveCount(1);
    } finally {
      await purgeE2eUser(userId);
    }
  });
}

test("메시지 실패는 원문을 유지하고 충돌은 같은 확인 화면에서 수정한다", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("reviewcheck");
  let userId: string | undefined;
  try {
    await prepareAppPage(page);
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    await page.route("**/api/intake-ai**", (route) => route.abort());
    await page.goto("/customers/new");
    await page.getByRole("button", { name: /^메시지로 입력/ }).click();
    const message = page.getByLabel("메시지", { exact: true });
    await message.fill("??? ###");
    await page.getByRole("button", { name: "반영하기" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "인식하지 못했습니다" })).toBeVisible();
    await expect(message).toHaveValue("??? ###");
    await message.fill("010-5555-6666 아파트 매매 3억 전세 2억 강동구 성내동 대출 필요 대출 불필요");
    await page.getByRole("button", { name: "반영하기" }).click();
    await expect(page.getByRole("heading", { name: "입력 내용 확인" })).toBeVisible();
    await expect(page.locator('[data-review-row="dealType"]')).toHaveAttribute("data-review-status", "check");
    await expect(page.locator('[data-review-row="roomType"]')).toHaveAttribute("data-review-status", "required");
    await page.locator('[data-review-row="dealType"]').click();
    await page.getByRole("button", { name: "수정 완료" }).click();
    await expect(page.locator('[data-review-row="dealType"]')).toHaveAttribute("data-review-status", "filled");
    await expect(page.locator('[data-review-row="loan"]')).toHaveAttribute("data-review-status", "check");
  } finally {
    await purgeE2eUser(userId);
  }
});

test("고객 등록: 메시지·사진 반영 취소 후 반복 입력 시 새 확인 화면 표시", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("intakereentry");
  let userId: string | undefined;
  try {
    // OCR 엔진 외부 다운로드에 의존하지 않고 실제 파일 선택기와 OCR 후속 처리 경로를 검증한다.
    await page.addInitScript(() => {
      const NativeWorker = window.Worker;
      let ocrCount = 0;
      window.Worker = class extends NativeWorker {
        constructor(url: string | URL, options?: WorkerOptions) {
          if (!String(url).startsWith("blob:")) {
            super(url, options);
            return;
          }
          const script = URL.createObjectURL(new Blob([
            "self.onmessage = ({data: d}) => self.postMessage({workerId:d.workerId,jobId:d.jobId,action:d.action,status:'resolve',data:d.action==='recognize'?{text:" +
            JSON.stringify(`010-7777-000${++ocrCount} 원룸 월세 1000/50 강동구 성내동`) +
            ",confidence:95}:null});",
          ], { type: "application/javascript" }));
          super(script, options);
        }
      };
    });
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    await prepareAppPage(page);
    await page.route("**/api/intake-ai**", (route) => route.abort());
    await page.goto("/customers/new");
    await page.evaluate(() => localStorage.setItem("direction.deviceConsent.photos", String(Date.now())));

    const msg = page.getByRole("button", { name: /^메시지로 입력/ });
    const photo = page.getByRole("button", { name: /^사진으로 입력/ });
    const review = page.getByRole("heading", { name: "입력 내용 확인" });
    const phone = page.locator('[data-review-row="phone"]');
    const assertReview = async (number: string) => {
      await expect(review).toBeVisible();
      await expect(phone).toContainText(number);
      await expect.poll(() => page.evaluate(() => Boolean(history.state?.regStepper && !history.state?.__modalBack))).toBe(true);
    };
    const enterMessage = async (number: string) => {
      await msg.click();
      const text = page.getByLabel("메시지", { exact: true });
      await expect(text).toHaveValue("");
      await text.fill(`${number} 원룸 월세 1000/50 강동구 성내동`);
      await page.getByRole("button", { name: "반영하기" }).click();
      await assertReview(number);
    };
    const cancelReview = async () => {
      await page.getByTestId("registration-cancel").click();
      await page.getByRole("button", { name: "등록 취소", exact: true }).click();
      await expect(msg).toBeVisible();
      await expect.poll(() => page.evaluate(() => Boolean(history.state?.regStepper || history.state?.__modalBack))).toBe(false);
      await expect(page.getByRole("button", { name: "입력 내용 확인" })).toHaveCount(0);
      await expect(page).toHaveURL(/\/customers\/new$/);
    };
    const enterPhoto = async (number: string) => {
      const chooser = page.waitForEvent("filechooser");
      await photo.click();
      await (await chooser).setFiles({
        name: "intake.png",
        mimeType: "image/png",
        buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2l8AAAAASUVORK5CYII=", "base64"),
      });
      await assertReview(number);
    };

    await msg.click();
    await page.getByLabel("메시지", { exact: true }).fill("폐기할 메시지");
    await page.getByRole("button", { name: "취소", exact: true }).click();
    await expect.poll(() => page.evaluate(() => Boolean(history.state?.__modalBack))).toBe(false);
    await enterMessage("010-5555-0001");
    await cancelReview();
    await enterMessage("010-5555-0002");
    await page.goBack();
    await expect(msg).toBeVisible();
    await expect(page.getByRole("button", { name: "입력 내용 확인" })).toHaveCount(0);
    await enterPhoto("010-7777-0001");
    // 취소로 선택 화면이 다시 나타나도 파일 선택기가 자동으로 열리면 안 된다.
    let unexpectedChoosers = 0;
    const countChooser = () => { unexpectedChoosers++; };
    page.on("filechooser", countChooser);
    await cancelReview();
    await enterMessage("010-5555-0003");
    expect(unexpectedChoosers).toBe(0);
    page.off("filechooser", countChooser);
    await cancelReview();
    await enterPhoto("010-7777-0002");
    await cancelReview();
  } finally {
    await purgeE2eUser(userId);
  }
});

test("REG-FLOW 3: 매물 유형 카드 안에서 방→화장실→평형이 열리고 하단 조작부가 고정된다", async ({ page }) => {
  requireE2eBackendEnv(test);
  const user = uniqueUser("typeflow");
  let userId: string | undefined;
  try {
    await signupViaUi(page, user);
    await loginViaUi(page, user);
    userId = (await getAppAuth(page))?.user?.id;
    await prepareAppPage(page);
    await page.goto("/properties/new");
    await page.getByRole("button", { name: "직접 입력" }).click();

    const actions = page.getByTestId("registration-flow-actions");
    await expect(actions).toBeVisible();
    await page.getByRole("button", { name: "매매", exact: true }).click();
    const typeCard = page.locator('[data-flow-step="type"]');
    await expect(typeCard).toBeVisible();
    await page.getByRole("button", { name: "아파트", exact: true }).click();

    // 유형을 고른 직후에는 선택값과 방 수 질문만 보이고, 바깥 카드 번호는 그대로다.
    const counter = typeCard.locator("span.absolute");
    const counterText = await counter.textContent();
    await expect(typeCard.locator("[data-flow-child]")).toHaveCount(1);
    await expect(typeCard.getByText("화장실 수")).toHaveCount(0);

    // 방 수는 기본값으로 확정되지 않아 선택지가 그대로 보이고 3개도 고를 수 있다.
    await expect(typeCard.getByRole("button", { name: "3개", exact: true })).toBeVisible();
    await typeCard.getByRole("button", { name: "3개", exact: true }).click();
    await expect(typeCard.locator("[data-flow-child]")).toHaveCount(2);
    await expect(typeCard.getByText("화장실 수")).toBeVisible();
    await typeCard.getByRole("button", { name: "1개", exact: true }).click();
    await expect(typeCard.locator("[data-flow-child]")).toHaveCount(3);
    await expect(typeCard.getByText("평형")).toBeVisible();
    await expect(counter).toHaveText(counterText ?? "");

    // 하위 질문 사이 이동은 카드 안에서 먼저 일어난다: 이전 → 화장실 수가 현재 질문.
    await page.getByRole("button", { name: "이전", exact: true }).click();
    await expect(typeCard.locator('[data-flow-child][data-flow-current="true"]')).toHaveCount(1);

    // 조작부는 탭 바 위의 같은 자리에 머문다.
    const barBottom = async () => (await actions.boundingBox())?.y ?? 0;
    const before = await barBottom();
    await page.mouse.wheel(0, 400);
    expect(Math.abs((await barBottom()) - before)).toBeLessThan(1);
  } finally {
    await purgeE2eUser(userId);
  }
});
