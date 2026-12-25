import type { createAdminClient } from "@/lib/supabase/admin";
import {
  isMatchCandidate,
  loadTeammateIds,
  toPublicCustomer,
  toPublicProperty,
  type InquiryRowState,
  type InquiryTarget,
  type NetworkRow,
  type PublicNetworkCustomer,
  type PublicNetworkProperty,
} from "@/lib/publicNetworkMatch";
import { counterpartId, loadParticipantThread, loadShopNames, InquiryLoadError, type ThreadRow } from "@/lib/propertyInquiry";
import { ownInquiryCardOf, type OwnInquiryCard } from "@/lib/inquiryOwnCard";
import type { InquiryMatchCards, InquiryMatchSide, MatchKind, MatchOwner } from "@/lib/inquiryMatchCards";
import type { Customer, ListedProperty } from "@/lib/types";
import { formatParkingFeeText } from "@/lib/format";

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

// ---------------------------------------------------------------------------
// 양쪽 협업 카드 — 페이지 단위 일괄 보강(방별 쿼리 없음). 읽기 전용.
// ---------------------------------------------------------------------------

/** publicId 는 응답에 쓰지 않으므로 고정 더미 키로 계산한 뒤 비운다(환경 비밀에 의존하지 않는다) */
const UNUSED_SECRET = "inquiry-match-card-unused-key";
const ROW_COLS = "id, user_id, workspace_id, workspace_shared, network_shared, deleted_at, payload";
const CHUNK = 100;

export type ThreadMatchData = { ownRecord: OwnInquiryCard | null; matchCards: InquiryMatchCards };

function toRow<T>(raw: unknown): NetworkRow<T> {
  const r = raw as Record<string, unknown>;
  return {
    id: String(r.id), user_id: String(r.user_id), workspace_id: (r.workspace_id as string | null) ?? null,
    workspace_shared: r.workspace_shared === true, network_shared: r.network_shared === true,
    deleted_at: (r.deleted_at as string | null) ?? null, payload: (r.payload ?? {}) as T,
  };
}

/** 카드용 공개 형식 한 장 — 허용 항목만, 업체 전화·공개 ID 제거 */
export function matchSideOf(owner: MatchOwner, kind: MatchKind, row: NetworkRow<unknown>, agencyName: string): InquiryMatchSide {
  const agency = { name: agencyName || "등록 업체", phone: null };
  const item: PublicNetworkProperty | PublicNetworkCustomer = kind === "property"
    ? toPublicProperty(row as NetworkRow<ListedProperty>, agency, UNUSED_SECRET)
    : toPublicCustomer(row as NetworkRow<Customer>, agency, UNUSED_SECRET);
  const side: InquiryMatchSide = { owner, kind, item: { ...item, publicId: "", agency } as typeof item };
  if (kind === "property") {
    const parkingFeeText = formatParkingFeeText(row.payload as ListedProperty);
    if (parkingFeeText) side.parkingFeeText = parkingFeeText;
  }
  return side;
}

/**
 * 목록 전용 투영 — 표시·검색에 필요한 조건(유형·지역·평수·금액)만 남기고
 * 상세 전용 값(옵션·관리비·시설·입주·업체·등록일)은 같은 타입의 안전한 기본값으로 축소한다.
 */
export function listMatchSide(side: InquiryMatchSide | null): InquiryMatchSide | null {
  if (!side) return null;
  const agency = { name: "", phone: null };
  const base = {
    roomType: side.item.roomType, buildingKind: side.item.buildingKind, dealType: side.item.dealType,
    areaBand: side.item.areaBand, roomCount: null, bathroomCount: null, moveInLabel: null, registeredDate: null, publicId: "", agency,
  };
  if (side.kind === "property") {
    const p = side.item as PublicNetworkProperty;
    const item: PublicNetworkProperty = {
      ...base, deposit: p.deposit, monthlyRent: p.monthlyRent, maintenanceFee: null, region: p.region,
      options: [], maintenanceIncludes: [], parking: null, elevator: null, petAllowed: null, loan: null, insurance: null,
    };
    return { owner: side.owner, kind: side.kind, item };
  }
  const c = side.item as PublicNetworkCustomer;
  const item: PublicNetworkCustomer = {
    ...base, deposit: { ...c.deposit }, monthlyRent: { ...c.monthlyRent }, preferredRegions: [...c.preferredRegions],
    wantsParking: null, wantsElevator: null, hasPet: null, wantsLoan: null, wantsInsurance: null,
  };
  return { owner: side.owner, kind: side.kind, item };
}

export function listMatchData(data: ThreadMatchData): ThreadMatchData {
  return { ownRecord: data.ownRecord, matchCards: { mine: listMatchSide(data.matchCards.mine), other: listMatchSide(data.matchCards.other) } };
}

/** 문의 준비용 — 이미 resolveInquiryTarget 이 검증한 기준·대상 상태로 만든다 */
export function matchCardsFromTarget(target: InquiryTarget, viewerName: string, otherName: string): InquiryMatchCards {
  const otherKind: MatchKind = target.baseKind === "customer" ? "property" : "customer";
  const rowOf = (id: string, s: InquiryRowState): NetworkRow<unknown> => ({
    id, user_id: "", workspace_id: s.workspace_id, workspace_shared: s.workspace_shared,
    network_shared: s.network_shared, deleted_at: s.deleted_at, payload: s.payload,
  });
  return {
    mine: matchSideOf("mine", target.baseKind, rowOf(target.baseId, target.baseState), viewerName),
    other: matchSideOf("other", otherKind, rowOf(target.targetId, target.targetState), otherName),
  };
}

/** PK 는 (user_id, id) — 다른 업체가 같은 id 를 쓸 수 있으므로 소유자+ID 복합 키로만 저장·조회한다 */
export const ownerKey = (owner: string, id: string) => `${owner}:${id}`;

async function loadRowsById<T>(admin: Admin, table: "customers" | "listed_properties", keys: Map<string, { owner: string; id: string }>): Promise<Map<string, NetworkRow<T>>> {
  const out = new Map<string, NetworkRow<T>>();
  const entries = [...keys.values()];
  const owners = [...new Set(entries.map((e) => e.owner))];
  const ids = [...new Set(entries.map((e) => e.id))];
  for (let i = 0; i < ids.length; i += CHUNK) {
    // 소유자·ID 모두 요청 대상으로 제한한 뒤, 교차 조합은 복합 키로 한 번 더 걸러낸다
    const { data, error } = await admin.from(table).select(ROW_COLS).in("user_id", owners).in("id", ids.slice(i, i + CHUNK));
    if (error || !data) throw new InquiryLoadError();
    for (const raw of data as unknown[]) {
      const r = toRow<T>(raw);
      const k = ownerKey(r.user_id, r.id);
      if (keys.has(k)) out.set(k, r);
    }
  }
  return out;
}

/**
 * 방 목록(또는 한 방)의 내 카드·상대 공개 카드를 한꺼번에 검증해 만든다.
 * - 링크의 양쪽 소유자가 방의 소유자와 같고 viewer 가 정확히 한쪽일 때만.
 * - 내 기록: 내 소유·미삭제이면 본인에게 공개 형식으로(비공유여도).
 * - 상대 기록: 상대 소유이며 매칭 화면과 같은 자격(협업 공유 ON 또는 지금 같은 팀원의 비공유, 미삭제·미완료·팀 중복 제외)일 때만. 아니면 null.
 * 스냅샷(target_summary)은 사용하지 않는다. 실패는 예외 — 호출부가 보강만 생략한다.
 */
export async function loadThreadMatchData(admin: Admin, threads: ThreadRow[], viewer: string): Promise<Map<string, ThreadMatchData>> {
  const out = new Map<string, ThreadMatchData>();
  const mine = threads.filter((t) => t.customer_owner_id === viewer || t.property_owner_id === viewer);
  if (mine.length === 0) return out;
  const ids = mine.map((t) => t.id);
  const links = new Map<string, Link>();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await admin.from("property_inquiry_thread_links")
      .select("thread_id,customer_owner_id,property_owner_id,customer_id,property_id").in("thread_id", ids.slice(i, i + CHUNK));
    if (error || !data) throw new InquiryLoadError();
    for (const l of data as Link[]) links.set(l.thread_id, l);
  }
  type Plan = { thread: ThreadRow; own: { kind: MatchKind; id: string }; otherKind: MatchKind; otherId: string; otherOwner: string };
  const plans: Plan[] = [];
  const customerKeys = new Map<string, { owner: string; id: string }>();
  const propertyKeys = new Map<string, { owner: string; id: string }>();
  for (const thread of mine) {
    const link = links.get(thread.id);
    const own = link && link.customer_owner_id === thread.customer_owner_id && link.property_owner_id === thread.property_owner_id
      ? ownLinkForViewer(link, viewer) : null;
    if (!link || !own) { out.set(thread.id, { ownRecord: null, matchCards: { mine: null, other: null } }); continue; }
    const otherKind: MatchKind = own.kind === "customer" ? "property" : "customer";
    const otherId = otherKind === "customer" ? link.customer_id : link.property_id;
    plans.push({ thread, own, otherKind, otherId, otherOwner: counterpartId(thread, viewer) });
    (own.kind === "customer" ? customerKeys : propertyKeys).set(ownerKey(viewer, own.id), { owner: viewer, id: own.id });
    (otherKind === "customer" ? customerKeys : propertyKeys).set(ownerKey(plans[plans.length - 1].otherOwner, otherId), { owner: plans[plans.length - 1].otherOwner, id: otherId });
  }
  if (plans.length === 0) return out;
  const [customers, properties, names, workspaceId] = await Promise.all([
    customerKeys.size ? loadRowsById<Customer>(admin, "customers", customerKeys) : Promise.resolve(new Map<string, NetworkRow<Customer>>()),
    propertyKeys.size ? loadRowsById<ListedProperty>(admin, "listed_properties", propertyKeys) : Promise.resolve(new Map<string, NetworkRow<ListedProperty>>()),
    loadShopNames(admin, [viewer, ...plans.map((p) => p.otherOwner)]),
    admin.from("workspace_members").select("workspace_id").eq("user_id", viewer).maybeSingle().then(({ data, error }) => {
      if (error) throw new InquiryLoadError();
      return (data?.workspace_id as string | undefined) ?? null;
    }),
  ]);
  const rowOf = (kind: MatchKind, owner: string, id: string): NetworkRow<unknown> | undefined => (kind === "customer" ? customers : properties).get(ownerKey(owner, id));
  // 공유하지 않은 상대 기록이 있을 때만 지금 같은 팀인지 확인한다
  const unshared = plans.some((p) => {
    const r = rowOf(p.otherKind, p.otherOwner, p.otherId);
    return r && !r.network_shared && !r.workspace_shared;
  });
  const teammates = new Set(unshared ? await loadTeammateIds(admin, viewer, workspaceId) : []);
  for (const p of plans) {
    const ownRow = rowOf(p.own.kind, viewer, p.own.id);
    const validOwn = ownRow && ownRow.user_id === viewer && !ownRow.deleted_at ? ownRow : null;
    const found = rowOf(p.otherKind, p.otherOwner, p.otherId);
    const otherRow = found && !found.network_shared && !found.workspace_shared && teammates.has(found.user_id)
      ? { ...found, team_private: true as const } : found;
    const validOther = otherRow && otherRow.user_id === p.otherOwner && isMatchCandidate(otherRow as NetworkRow<{ contractCompleted?: boolean }>, viewer, workspaceId)
      ? otherRow : null;
    out.set(p.thread.id, {
      ownRecord: validOwn ? ownInquiryCardOf(p.own.kind, p.own.id, validOwn.payload) : null,
      matchCards: {
        mine: validOwn ? matchSideOf("mine", p.own.kind, validOwn, names.get(viewer) ?? "") : null,
        other: validOther ? matchSideOf("other", p.otherKind, validOther, names.get(p.otherOwner) ?? "") : null,
      },
    });
  }
  return out;
}
