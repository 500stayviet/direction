import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { isInquiryCleanupEnabled, runInquiryCleanup } from "@/lib/propertyInquiry";

/** 기존 cron 과 같은 방식 — Authorization: Bearer CRON_SECRET (푸시 설정과 무관) */
function authorizeCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${secret}`;
}

/**
 * 문의 채팅 보관 정리 — 만료된 방(마지막 대화 30일 경과)과 만료 메시지를 제한 배치로 삭제한다.
 * 기본 OFF(INQUIRY_CLEANUP_ENABLED=true 일 때만). 재실행해도 안전하고 동시 실행은 DB 가 하나만 허용한다. 응답·로그에는 삭제 건수만 담는다.
 */
async function __GET_handler(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  // 운영자 승인 전에는 실제 삭제를 하지 않는다 — 서버에 INQUIRY_CLEANUP_ENABLED=true 가 명시된 때만 실행한다.
  // (법정 보존 대상·백업 정책을 확인한 뒤에 켠다. 꺼져 있으면 DB 에 접근하지 않고 정상 응답만 돌려준다.)
  if (!isInquiryCleanupEnabled(process.env.INQUIRY_CLEANUP_ENABLED)) {
    return NextResponse.json({ ok: true, skipped: true, disabled: true });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ ok: false, message: "Admin client unavailable" }, { status: 503 });
  }

  try {
    const r = await runInquiryCleanup(admin);
    console.info(
      `[inquiry-cleanup] threads=${r.threadsDeleted} messages=${r.messagesDeleted} rounds=${r.rounds} skipped=${r.skipped} more=${r.more}`
    );
    return NextResponse.json({
      ok: true,
      skipped: r.skipped,
      threadsDeleted: r.threadsDeleted,
      messagesDeleted: r.messagesDeleted,
      rounds: r.rounds,
      more: r.more, // 라운드 상한에 걸려 남은 것이 있으면 다음 실행이 이어서 처리한다
    });
  } catch {
    return NextResponse.json({ ok: false, message: "정리에 실패했습니다." }, { status: 500 });
  }
}

export const GET = withApiErrorLog(__GET_handler);
