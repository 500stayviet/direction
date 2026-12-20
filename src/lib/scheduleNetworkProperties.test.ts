import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "@/app/api/schedules/network-properties/route";
import { buildNetworkMatchUrl, fetchScheduleNetworkProperties } from "./networkMatchClient";
import { SCHEDULE_NETWORK_PICKER_ENABLED } from "./scheduleNetworkGate";
import {
  isScheduleNetworkCustomer, networkScheduleKind, scheduleNetworkProperty, selectedNetworkProperty,
} from "./scheduleNetworkProperties";
import type { Customer } from "./types";
import { isDirectVisitProperty } from "./visitPropertyRegistration";
import { visitCanNavigate, visitAddressLabel } from "./visitScheduleProperties";

test("계약·잔금 전용 스위치가 꺼지면 목록과 단일 선택 모두 차단한다", async () => {
  assert.equal(SCHEDULE_NETWORK_PICKER_ENABLED, false);
  for (const kind of ["contract","balance"] as const) {
    for (const publicId of [undefined, "nm_test"]) {
      const path = buildNetworkMatchUrl("customer","c",null,{ kind, publicId });
      const response = await GET(new Request("http://localhost" + path, {
        headers: { authorization: "Bearer local-fixture" },
      }));
      assert.equal(response.status,404);
      assert.deepEqual(await response.json(), { ok:false });
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      assert.deepEqual(await fetchScheduleNetworkProperties(kind,"c",null,new AbortController().signal,publicId),
        { ok:false, reason:"gone" });
    }
  }
});

test("방문 조회와 분리하고 선택을 재확인할 때도 금액 범위와 공개 ID를 보낸다", () => {
  const filter = { deposit:{min:0,max:9999}, monthlyRent:{max:80} };
  const original = buildNetworkMatchUrl("customer","c",filter);
  assert.equal(original,"/api/network-matches?customerId=c&depositMin=0&depositMax=9999&rentMax=80");
  assert.equal(buildNetworkMatchUrl("customer","c",filter,{kind:"balance",publicId:"nm_a&b"}),
    "/api/schedules/network-properties?customerId=c&depositMin=0&depositMax=9999&rentMax=80&scheduleKind=balance&publicId=nm_a%26b");
});

test("본인 미완료 등록 고객의 계약서·잔금에만 허용한다", () => {
  const own = {id:"c",ownerUserId:"a"} as Customer;
  assert.deepEqual(["contract","balance","visit","outing","moveIn","other",undefined].filter(networkScheduleKind),
    ["contract","balance"]);
  assert.ok(isScheduleNetworkCustomer(own,"a"));
  assert.ok(isScheduleNetworkCustomer({id:"c",createdBy:"a"} as Customer,"a"));
  assert.equal(isScheduleNetworkCustomer(undefined,"a"),false);
  assert.equal(isScheduleNetworkCustomer(own,null),false);
  assert.equal(isScheduleNetworkCustomer({...own,createdBy:"b"},"b"),false);
  assert.equal(isScheduleNetworkCustomer({...own,id:""},"a"),false);
  assert.equal(isScheduleNetworkCustomer({...own,contractCompleted:true},"a"),false);
});

test("공개 항목만 전달하며 지역은 주소·지도·내 매물 등록에 쓰지 않는다", () => {
  const item = {publicId:"nm_x",region:"서울 강동구 성내동",roomType:"원룸",dealType:"전세",
    deposit:10000,monthlyRent:null,agency:{name:"공개업체",phone:null}};
  const source = {...item, address:"비공개", notes:"비공개", user_id:"원본", id:"내부",
    agency:{...item.agency, privatePhone:"비공개"}};
  assert.deepEqual(scheduleNetworkProperty(source), item);
  const p = selectedNetworkProperty(item);
  assert.equal(p.visitExternalId,"nm_x");
  assert.equal(p.roomType,"원룸");
  assert.equal(visitAddressLabel(p),item.region);
  assert.equal(p.address,"");
  assert.equal(visitCanNavigate(p),false);
  assert.equal(isDirectVisitProperty(p),false);
  assert.equal(selectedNetworkProperty({...item,roomType:"미등록"}).roomType,undefined);
});
