/**
 * 임장 일정 저장 뒤 "내 매물에도 등록할까요?"를 일정 화면에서 묻기 위한 임시 인계값.
 * 탭을 닫으면 사라지는 sessionStorage에만 두고, 읽는 즉시 지운다.
 */
export type OutingRegisterOffer = {
  address: string;
  phone: string;
  role?: "임차인" | "임대인" | "매도인";
};

const OFFER_KEY = "agenda-outing-register-offer";
const PREFILL_KEY = "agenda-outing-register-prefill";

function write(key: string, value: OutingRegisterOffer) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장 공간을 못 쓰면 안내만 건너뛴다 */
  }
}

function take(key: string): OutingRegisterOffer | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    window.sessionStorage.removeItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<OutingRegisterOffer>;
    const address = typeof v.address === "string" ? v.address.trim() : "";
    if (!address) return null;
    const role = v.role === "임차인" || v.role === "임대인" || v.role === "매도인" ? v.role : undefined;
    return { address, phone: typeof v.phone === "string" ? v.phone : "", role };
  } catch {
    return null;
  }
}

export const saveOutingRegisterOffer = (v: OutingRegisterOffer) => write(OFFER_KEY, v);
export const takeOutingRegisterOffer = () => take(OFFER_KEY);
export const saveOutingRegisterPrefill = (v: OutingRegisterOffer) => write(PREFILL_KEY, v);
export const takeOutingRegisterPrefill = () => take(PREFILL_KEY);

const compact = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** 일정에 적은 주소가 이미 내 매물 주소와 같은지(공백·대소문자 무시) */
export function isOwnPropertyAddress(address: string, owned: readonly { address?: string }[]): boolean {
  const key = compact(address);
  return !key || owned.some((p) => compact(p.address ?? "") === key);
}

/** 이어 등록할 매물 초안에 주소·전화번호를 넣는다. 번호는 역할에 맞는 칸으로 간다(매도인은 임대인 칸). */
export function applyOutingPrefill<T extends { address: string; tenantPhone?: string; landlordPhone?: string }>(
  base: T,
  v: OutingRegisterOffer
): T {
  const next = { ...base, address: v.address };
  if (v.phone) {
    if (v.role === "임대인" || v.role === "매도인") next.landlordPhone = v.phone;
    else next.tenantPhone = v.phone;
  }
  return next;
}
