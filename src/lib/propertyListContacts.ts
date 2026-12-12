import { toTelHref } from "@/lib/format";
import type { ListedProperty } from "@/lib/types";

export type PropertyListPhoneContact = { label: string; phone: string };

/** 목록 원터치 전화 대상. 협력 매물의 개인 연락처나 매매의 구 임차인 데이터는 사용하지 않는다. */
export function propertyListPhoneContacts(p: Pick<ListedProperty, "dealType" | "hasPartnerAgency" | "partnerAgency" | "landlordPhone" | "tenantPhone" | "contractCompleted">): PropertyListPhoneContact[] {
  if (p.contractCompleted) return [];
  const contact = (label: string, raw?: string | null): PropertyListPhoneContact[] => {
    const phone = raw?.trim() ?? "";
    return toTelHref(phone) !== "tel:" ? [{ label, phone }] : [];
  };
  if (p.hasPartnerAgency) return contact(p.partnerAgency?.name?.trim() || "협력부동산", p.partnerAgency?.phone);
  if (p.dealType === "매매") return contact("매도인", p.landlordPhone);
  return [...contact("임차인", p.tenantPhone), ...contact("임대인", p.landlordPhone)];
}


/** 받은 팀 공유 원본만, 목록에 전화가 없더라도 인증된 최신 원본을 다시 확인할 수 있다. */
export function canRecheckSharedPhone(p: ListedProperty, viewerId?: string | null): boolean {
  const owner = p.ownerUserId ?? p.createdBy;
  return Boolean(viewerId && owner && owner !== viewerId && p.workspaceShared === true && !p.contractCompleted);
}
