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

test("계약·잔금 전용 스위치가 꺼지면 목록과 단일 선택 모두 차단하고, 켜지면 로그인 없이는 열리지 않는다", async () => {
  for (const kind of ["contract","balance"] as const) {
    for (const publicId of [undefined, "nm_test"]) {
      const path = buildNetworkMatchUrl("customer","c",null,{ kind, publicId });
      if (SCHEDULE_NETWORK_PICKER_ENABLED) {
        // 켜진 상태: 토큰이 없으면 데이터에 닿기 전에 401로 끝난다.
        const response = await GET(new Request("http://localhost" + path));
        assert.equal(response.status,401);
        assert.deepEqual(await response.json(), { ok:false });
        assert.match(response.headers.get("cache-control") ?? "", /no-store/);
        continue;
      }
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

test("팀원 비공유 표시는 계약·잔금 응답에도 남고, 주소·내부 값은 여전히 나가지 않는다", () => {
  const base = {publicId:"nm_t",region:"서울 강동구 성내동",roomType:"원룸",dealType:"월세",
    deposit:1000,monthlyRent:50,agency:{name:"팀원업체",phone:null}};
  const source = {...base, teamPrivate:true as const, address:"비공개 주소", roomNo:"502호", tenantPhone:"010-0000-0000",
    user_id:"원본", id:"내부", agency:{...base.agency, privatePhone:"비공개"}};
  const out = scheduleNetworkProperty(source);
  assert.deepEqual(out, {...base, teamPrivate:true});
  const text = JSON.stringify(out);
  for (const secret of ["비공개 주소","502호","010-0000-0000","원본","내부","비공개"]) assert.ok(!text.includes(secret), secret);
  // 팀원 비공유가 아닌 항목에는 표시를 만들지 않는다(false·undefined 모두)
  assert.ok(!("teamPrivate" in scheduleNetworkProperty(base)));
  assert.ok(!("teamPrivate" in scheduleNetworkProperty({...base, teamPrivate:false as unknown as true})));
  // 선택해 저장하는 값에는 표시도 지역 외 주소도 들어가지 않는다
  const picked = selectedNetworkProperty(out);
  assert.equal(picked.visitExternalId, "nm_t");
  assert.ok(!JSON.stringify(picked).includes("teamPrivate"));
});
