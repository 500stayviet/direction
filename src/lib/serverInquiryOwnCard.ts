import type { createAdminClient } from "@/lib/supabase/admin";
import type { InquiryTarget } from "@/lib/publicNetworkMatch";
import { loadParticipantThread, type ThreadRow } from "@/lib/propertyInquiry";
import { ownInquiryCardOf, type OwnInquiryCard } from "@/lib/inquiryOwnCard";

type Admin = ReturnType<typeof createAdminClient>;
type Link = { thread_id: string; customer_owner_id: string; property_owner_id: string; customer_id: string; property_id: string };

/** Own ID only, after exact owner + participant check. */
export function ownLinkForViewer(link: Link, viewer: string): { kind: OwnInquiryCard["kind"]; id: string } | null {
  if (link.customer_owner_id === viewer && link.property_owner_id !== viewer) return { kind: "customer", id: link.customer_id };
  if (link.property_owner_id === viewer && link.customer_owner_id !== viewer) return { kind: "property", id: link.property_id };
  return null;
}

export async function loadThreadOwnCard(admin: Admin, thread: ThreadRow, viewer: string): Promise<OwnInquiryCard | null> {
  if (thread.customer_owner_id !== viewer && thread.property_owner_id !== viewer) return null;
  const { data, error } = await admin.from("property_inquiry_thread_links")
    .select("thread_id,customer_owner_id,property_owner_id,customer_id,property_id").eq("thread_id", thread.id).maybeSingle();
  if (error) throw new Error("own link load failed");
  if (!data || data.customer_owner_id !== thread.customer_owner_id || data.property_owner_id !== thread.property_owner_id) return null;
  const own = ownLinkForViewer(data as Link, viewer);
  if (!own) return null;
  const row = await admin.from(own.kind === "customer" ? "customers" : "listed_properties")
    .select("id,payload").eq("id", own.id).eq("user_id", viewer).is("deleted_at", null).maybeSingle();
  if (row.error) throw new Error("own record load failed");
  return row.data ? ownInquiryCardOf(own.kind, own.id, row.data.payload) : null;
}

/** 읽기 전용 준비. 기존 동일 쌍의 유효한 실제 메시지 방만 반환한다. */
export async function existingInquiryForTarget(admin: Admin, viewer: string, target: InquiryTarget): Promise<string | null> {
  const { data, error } = await admin.from("property_inquiry_thread_links").select("thread_id")
    .eq("customer_owner_id", target.baseKind === "customer" ? viewer : target.ownerId)
    .eq("property_owner_id", target.baseKind === "property" ? viewer : target.ownerId)
    .eq("customer_id", target.baseKind === "customer" ? target.baseId : target.targetId)
    .eq("property_id", target.baseKind === "property" ? target.baseId : target.targetId).maybeSingle();
  if (error) throw new Error("existing inquiry load failed");
  if (!data) return null;
  const thread = await loadParticipantThread(admin, data.thread_id, viewer);
  return thread?.last_message_id ? thread.id : null;
}
