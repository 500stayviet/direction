import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { NaviAppModal } from "@/components/NaviAppModal";
import {
  NAVI_REMEMBER_ENABLED, NAVI_GEOCODE_TIMEOUT_MS, SELECTABLE_NAVI_APPS,
  buildNaviUrl, isSelectableNaviApp, openNavi, toNaviAddress,
} from "./navi";
import { lastNaviAppKey, readLastNaviApp, rememberLastNaviApp } from "./naviLastApp";

function memory() {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); } };
}
function fakeLocation(t: TestContext) {
  const old = Object.getOwnPropertyDescriptor(globalThis, "window");
  const location = { href: "" };
  Object.defineProperty(globalThis, "window", { configurable: true, value: { location } });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, "window", old);
    else Reflect.deleteProperty(globalThis, "window");
  });
  return location;
}
const ADDRESS = "서울 강동구 길동 123-4 101동 1203호";

describe("네비 마지막 앱 — 자동 실행과 분리", () => {
  it("기본 티맵, 지원 앱만 계정별 기억하고 다른 계정과 공유하지 않는다", () => {
    const store = memory();
    assert.equal(readLastNaviApp("u1", store), "tmap");
    rememberLastNaviApp("u1", "kakaomap", store);
    rememberLastNaviApp("u2", "navermap", store);
    assert.equal(readLastNaviApp("u1", store), "kakaomap");
    assert.equal(readLastNaviApp("u2", store), "navermap");
    assert.equal(readLastNaviApp(null, store), "tmap");
    assert.equal(NAVI_REMEMBER_ENABLED, false);
    assert.deepEqual(SELECTABLE_NAVI_APPS.map(a => a.id), ["tmap", "navermap", "kakaomap"]);
  });
  it("미지원·손상·공용 키는 기본값으로, 저장 실패는 무시", () => {
    const store = memory();
    store.setItem("realty_navi_preference", "navermap");
    assert.equal(readLastNaviApp("u", store), "tmap");
    for (const value of ["kakaonavi", "none", "", "null"]) {
      store.setItem(lastNaviAppKey("u"), value);
      assert.equal(readLastNaviApp("u", store), "tmap");
    }
    rememberLastNaviApp("u", "navermap", store);
    rememberLastNaviApp("u", "kakaonavi", store);
    assert.equal(readLastNaviApp("u", store), "navermap");
    const broken = { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } };
    assert.equal(readLastNaviApp("u", broken), "tmap");
    assert.doesNotThrow(() => rememberLastNaviApp("u", "kakaomap", broken));
    assert.equal(isSelectableNaviApp("kakaonavi"), false);
  });
});

describe("기존 네비 연결 경로·취소·시간 제한", () => {
  it("호실은 빼고 지번은 유지, 지원 앱의 기존 검색/길찾기 스킴을 보존", () => {
    const address = toNaviAddress(ADDRESS);
    assert.match(address, /길동 123-4$/);
    assert.doesNotMatch(address, /1203호/);
    const query = encodeURIComponent(address);
    assert.equal(buildNaviUrl("tmap", ADDRESS), `tmap://search?name=${query}`);
    assert.equal(buildNaviUrl("navermap", ADDRESS), `nmap://search?query=${query}&appname=direction-field`);
    assert.equal(buildNaviUrl("kakaomap", ADDRESS), `kakaomap://search?q=${query}`);
    assert.match(buildNaviUrl("navermap", ADDRESS,{lat:37.5,lng:127.1}), /^nmap:\/\/route\/car\?/);
    assert.match(buildNaviUrl("kakaomap", ADDRESS,{lat:37.5,lng:127.1}), /^kakaomap:\/\/route\?/);
  });
  it("티맵은 추가 서버 요청 없이 실행 시도, 비활성이나 빈 주소는 실행 안 함", async (t) => {
    const location = fakeLocation(t);
    const fetcher = t.mock.method(globalThis,"fetch", async () => { throw Error("not expected"); });
    assert.equal(await openNavi("tmap",ADDRESS),true);
    assert.match(location.href,/^tmap:\/\/search/);
    assert.equal(fetcher.mock.callCount(),0);
    location.href = "";
    assert.equal(await openNavi("kakaonavi",ADDRESS),false);
    assert.equal(await openNavi("tmap",""),false);
    assert.equal(location.href,"");
  });
  it("좌표 조회 실패 후에도 주소검색 스킴으로 실행", async (t) => {
    const location = fakeLocation(t);
    t.mock.method(globalThis,"fetch", async () => { throw Error("offline"); });
    assert.equal(await openNavi("kakaomap",ADDRESS),true);
    assert.match(location.href,/^kakaomap:\/\/search/);
  });
  it("사용자가 닫으면 늦은 좌표 응답이 와도 이전 앱 실행 금지", async (t) => {
    const location = fakeLocation(t);
    let done!: (res: Response) => void;
    t.mock.method(globalThis,"fetch", () => new Promise<Response>((resolve)=>{done=resolve;}));
    const controller = new AbortController();
    const attempt = openNavi("navermap",ADDRESS,controller.signal);
    controller.abort();
    done(new Response(JSON.stringify({lat:37.5,lng:127.1})));
    assert.equal(await attempt,false);
    assert.equal(location.href,"");
    assert.equal(await openNavi("tmap",ADDRESS),true);
    assert.match(location.href,/^tmap:/);
  });
  it("좌표 조회 5초 제한 뒤에도 기존 주소검색으로 시도", async (t) => {
    const location = fakeLocation(t);
    t.mock.timers.enable({apis:["setTimeout"]});
    t.mock.method(globalThis,"fetch", (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve,reject)=>init?.signal?.addEventListener("abort",()=>reject(Error("timeout")), {once:true})));
    const attempt = openNavi("navermap",ADDRESS);
    t.mock.timers.tick(NAVI_GEOCODE_TIMEOUT_MS);
    assert.equal(await attempt,true);
    assert.match(location.href,/^nmap:\/\/search/);
  });
});

describe("선택창 연결 및 SSR", () => {
  it("앱 아이콘 3개·앱명·주황 안내·선택·취소·연결, 항상 열기 옵션 없음", () => {
    const markup = renderToStaticMarkup(createElement(NaviAppModal, {open:true,address:ADDRESS,onClose:()=>{}}));
    for (const app of SELECTABLE_NAVI_APPS) {
      assert.ok(markup.includes(app.label));
      assert.ok(markup.includes(`navi-icon-${app.id}`));
      assert.ok(markup.includes(app.image));
    }
    assert.match(markup,/네비 앱 선택/);
    assert.match(markup,/미설치 앱은 다운로드 후 이용해 주세요/);
    assert.match(markup,/text-\[11px\]/);
    assert.match(markup,/gap-\[3px\]/);
    assert.match(markup,/취소/);
    assert.match(markup,/연결하기/);
    assert.doesNotMatch(markup,/항상 이 앱으로 열기|카카오내비/);
    assert.equal((markup.match(/aria-pressed="true"/g) ?? []).length,1);
  });
  it("네비 진입점은 항상 선택만 열고 서버 설정 저장이나 자동 실행에 의존하지 않는다", () => {
    for (const file of ["src/components/AddressLink.tsx","src/hooks/useNaviLaunch.ts","src/app/navi/[scheduleId]/page.tsx"]) {
      const src = readFileSync(file,"utf8");
      assert.doesNotMatch(src,/getNaviPreference|setNaviPreference|clearNaviPreference|openNavi\(|NAVI_REMEMBER_ENABLED/);
    }
    const modal = readFileSync("src/components/NaviAppModal.tsx","utf8");
    assert.doesNotMatch(modal,/getNaviPreference|setNaviPreference/);
    assert.match(modal,/readLastNaviApp\(userId\)/);
    assert.match(modal,/rememberLastNaviApp\(userId, selected\)/);
    assert.match(modal,/openNavi\(selected, address, controller.signal\)/);
  });
});
