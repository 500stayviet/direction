import assert from "node:assert/strict";
import test from "node:test";
import { applyOutingPrefill, isOwnPropertyAddress } from "./outingRegisterOffer";

test("같은 주소는 공백·대소문자를 무시하고 내 매물로 본다", () => {
  assert.equal(isOwnPropertyAddress("성내동 101-3", [{ address: "성내동101-3" }]), true);
  assert.equal(isOwnPropertyAddress("성내동 101-3", [{ address: "성내동 102" }]), false);
  assert.equal(isOwnPropertyAddress("  ", []), true);
});

test("번호는 역할에 맞는 칸으로 들어간다", () => {
  const base = { address: "", tenantPhone: "", landlordPhone: "" };
  assert.equal(applyOutingPrefill(base, { address: "A", phone: "01011112222", role: "임차인" }).tenantPhone, "01011112222");
  assert.equal(applyOutingPrefill(base, { address: "A", phone: "01011112222", role: "임대인" }).landlordPhone, "01011112222");
  assert.equal(applyOutingPrefill(base, { address: "A", phone: "01011112222", role: "매도인" }).landlordPhone, "01011112222");
  const none = applyOutingPrefill(base, { address: "A", phone: "" });
  assert.equal(none.address, "A");
  assert.equal(none.tenantPhone, "");
});
