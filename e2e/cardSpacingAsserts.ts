import { expect, type Locator } from "@playwright/test";

/**
 * 목록형·협업 카드(ListCardInfo) 입주일 배치
 * - beside: 글 묶음이 버튼보다 짧고 입주일 전체가 버튼 왼쪽 남는 폭에 들어가 직전 정보 아래 1px에 붙음
 * - after-text: 글 묶음이 이미 버튼 이상으로 길어 그 바로 아래 1px에 붙음(전체 폭)
 * - below: 버튼 옆에 다 들어가지 않아 버튼 아래 전체 폭으로 내려감
 */
export type MoveInPlacement = "beside" | "after-text" | "below";

type Rect = { left: number; right: number; top: number; bottom: number; width: number; height: number };

/**
 * 카드 한 장의 상단 정보 영역을 실제 렌더링 좌표로 검사하고 입주일 배치를 돌려준다(입주일이 없으면 null).
 * 허용 오차는 반올림 수준(≤0.6px)만 둔다.
 */
export async function expectCardInfoLayout(card: Locator): Promise<MoveInPlacement | null> {
  const info = card.getByTestId("list-card-info");
  await expect(info).toHaveCount(1);
  const m = await info.evaluate((el) => {
    const box = (node: Element | null): Rect | null => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const actionsEl = el.querySelector(":scope > [data-testid=list-card-actions]");
    const actions = actionsEl && getComputedStyle(actionsEl).display !== "none" ? box(actionsEl) : null;
    // 각 동작 버튼의 실제 터치 사각형(중첩된 내부 요소는 제외)
    const buttons = actionsEl
      ? [...actionsEl.querySelectorAll("a, button")].filter((b) => !b.parentElement?.closest("a, button")).map((b) => box(b)!)
      : [];
    const textEl = el.querySelector(":scope > [data-testid=list-card-text]")!;
    const rows = el.closest("article")?.querySelectorAll("[data-testid=card-move-in-row]") ?? [];
    const rowEl = el.querySelector(":scope > [data-testid=card-move-in-row]");
    let natural = 0;
    let rowFont = "";
    let countdownFont = "";
    if (rowEl instanceof HTMLElement) {
      const prev = rowEl.style.maxWidth;
      rowEl.style.maxWidth = "none";
      natural = rowEl.getBoundingClientRect().width;
      rowEl.style.maxWidth = prev;
      rowFont = getComputedStyle(rowEl).fontSize;
      const cd = rowEl.querySelector("[data-testid=card-move-in-countdown]");
      countdownFont = cd ? getComputedStyle(cd).fontSize : "";
    }
    // 정보 영역 바로 다음 요소(배지 또는 금액)와의 간격
    const next = el.nextElementSibling;
    return {
      info: box(el)!, actions, buttons, text: box(textEl)!, row: box(rowEl), rowCount: rows.length,
      natural, rowFont, countdownFont, next: box(next), nextIsBadges: next?.getAttribute("data-testid") === "list-condition-badges",
    };
  });

  // 입주일 DOM은 카드 안에 한 번만 있다
  expect(m.rowCount).toBeLessThanOrEqual(1);
  if (m.row) expect(m.rowCount).toBe(1);

  if (m.actions) {
    // 버튼은 정보 영역 우측 상단, 각 버튼 44×44 이상, 글 묶음과 겹치지 않는다(간격 4px)
    expect(Math.abs(m.actions.top - m.info.top)).toBeLessThanOrEqual(0.6);
    expect(Math.abs(m.actions.right - m.info.right)).toBeLessThanOrEqual(0.6);
    for (const b of m.buttons) {
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    expect(m.text.right).toBeLessThanOrEqual(m.actions.left - 3.5);
    expect(Math.abs(m.text.top - m.actions.top)).toBeLessThanOrEqual(0.6);
  } else {
    // 버튼이 없으면 빈 열 없이 전체 폭을 쓴다
    expect(Math.abs(m.text.right - m.info.right)).toBeLessThanOrEqual(0.6);
  }

  let placement: MoveInPlacement | null = null;
  if (m.row) {
    expect(m.rowFont).toBe("12px");
    if (m.countdownFont) expect(m.countdownFont).toBe("11px");
    // 본문 시작선이 같다
    expect(Math.abs(m.row.left - m.text.left)).toBeLessThanOrEqual(0.6);
    expect(m.row.right).toBeLessThanOrEqual(m.info.right + 0.6);
    const besideWidth = m.actions ? m.actions.left - 4 - m.text.left : Infinity;
    if (!m.actions || m.text.bottom + 1 >= m.actions.bottom - 0.5) {
      placement = "after-text";
      expect(Math.abs(m.row.top - m.text.bottom - 1)).toBeLessThanOrEqual(0.6);
      if (m.actions) expect(m.row.top).toBeGreaterThanOrEqual(m.actions.bottom - 1.5);
    } else if (m.natural <= besideWidth + 0.5) {
      placement = "beside";
      // 직전 정보 바로 아래 1px, 버튼 왼쪽 남는 폭 안, 한 줄 그대로
      expect(Math.abs(m.row.top - m.text.bottom - 1)).toBeLessThanOrEqual(0.6);
      expect(m.row.right).toBeLessThanOrEqual(m.actions!.left - 3.5);
      expect(Math.abs(m.row.width - m.natural)).toBeLessThanOrEqual(0.6);
      expect(m.row.top).toBeLessThan(m.actions!.bottom);
    } else {
      placement = "below";
      // 버튼 옆에 통째로 들어가지 않으면 버튼 바로 아래 전체 폭에서 시작한다(쪼개 넣지 않음)
      expect(m.row.top).toBeGreaterThanOrEqual(m.actions!.bottom - 0.6);
      expect(m.row.top).toBeLessThanOrEqual(m.actions!.bottom + 1.6);
    }
  }

  // 다음 정보(배지)는 정보 영역 아래 2px — 버튼·입주일과 겹치지 않는다
  if (m.next) {
    const above = Math.max(m.text.bottom, m.actions?.bottom ?? 0, m.row?.bottom ?? 0);
    expect(m.next.top).toBeGreaterThanOrEqual(above - 0.6);
    if (m.nextIsBadges) expect(m.next.top - above).toBeLessThanOrEqual(2.6);
  }
  return placement;
}

/** 하단 매칭 제외 버튼(32px 터치 영역)이 카드 테두리 안에 잘리지 않고 들어 있다 */
export async function expectExcludeButtonInside(card: Locator) {
  const r = await card.evaluate((el) => {
    const article = el.matches("article") ? el : el.querySelector("article");
    const button = article?.querySelector("[data-testid=match-exclude-button]");
    if (!article || !button) return null;
    const a = article.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    const border = parseFloat(getComputedStyle(article).borderBottomWidth) || 0;
    return { innerBottom: a.bottom - border, bottom: b.bottom, width: b.width, height: b.height };
  });
  expect(r).not.toBeNull();
  expect(r!.width).toBeGreaterThanOrEqual(32);
  expect(r!.height).toBeGreaterThanOrEqual(32);
  expect(r!.bottom).toBeLessThanOrEqual(r!.innerBottom + 0.6);
}
