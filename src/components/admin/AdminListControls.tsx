"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ADMIN_PAGE_SIZE, adminListUrl, adminPages } from "@/lib/adminPagination";

type Query = { q: string; offset: number };
type Result<T> = Query & { rows: T[]; total: number; loading: boolean; failure: string };

export function useAdminList<T>(
  path: "accounts" | "properties" | "teams",
  clearSession: () => void
) {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<Result<T>>({
    q: "", offset: 0, rows: [], total: 0, loading: true, failure: "",
  });
  const current = useRef<AbortController | null>(null);
  const cancel = useCallback(() => {
    current.current?.abort();
    current.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);
  const load = useCallback(async function load(token: string, query = "", offset = 0): Promise<void> {
    cancel();
    const request = new AbortController();
    current.current = request;
    const q = query.trim();
    // 같은 세션의 같은 페이지로 돌아올 때만 직전 행을 유지해 목록 높이가 접히지 않게 한다.
    setResult(prev => prev.q === q && prev.offset === offset && prev.rows.length
      ? { ...prev, loading: true }
      : { q, offset, rows: [], total: 0, loading: true, failure: "" });
    try {
      const res = await fetch(adminListUrl(path, q, offset), {
        headers: { Authorization: "Bearer " + token }, signal: request.signal,
      });
      if (request.signal.aborted) return;
      if (res.status === 401) return clearSession();
      const body = await res.json();
      if (request.signal.aborted) return;
      if (!res.ok || !body.ok || !Array.isArray(body[path]) ||
          !Number.isSafeInteger(body.total) || body.total < 0) throw new Error();
      // 멤버 조치로 검색 결과의 마지막 팀이 빠진 경우에만 유효한 페이지를 다시 읽는다.
      if (path === "teams" && offset > 0 && offset >= body.total && !body[path].length) {
        const last = Math.max(0, Math.ceil(body.total / ADMIN_PAGE_SIZE) - 1) * ADMIN_PAGE_SIZE;
        return load(token, q, last);
      }
      setResult({ q, offset, rows: body[path], total: body.total, loading: false, failure: "" });
    } catch {
      if (!request.signal.aborted) {
        setResult({ q, offset, rows: [], total: 0, loading: false, failure: "목록을 불러오지 못했어요." });
      }
    }
  }, [cancel, clearSession, path]);
  return { ...result, input, setInput, load, cancel };
}

export function Chevron({ back = false }: { back?: boolean }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
    className={back ? "rotate-180" : ""} stroke="currentColor" strokeWidth="1.7">
    <path d="m9 5 7 7-7 7" />
  </svg>;
}

export function AdminListControls<T>({ list, token, title, label, placeholder, children }: {
  list: ReturnType<typeof useAdminList<T>>;
  token: string;
  title: string;
  label: string;
  placeholder: string;
  children: ReactNode;
}) {
  const { input, setInput, q, offset, total, rows, loading, failure, load } = list;
  const { page, count } = adminPages(total, offset);
  const panel = useRef<HTMLElement>(null);
  const submit = (query: string, start = 0) => {
    if (panel.current && panel.current.getBoundingClientRect().top < 0) {
      panel.current.scrollIntoView({ block: "start" });
    }
    void load(token, query, start);
  };
  const go = (next: number) => {
    if (next === page || next < 1 || next > count) return;
    setInput(q);
    submit(q, (next - 1) * ADMIN_PAGE_SIZE);
  };
  const number = total.toLocaleString("ko-KR");
  return (
    <section ref={panel} aria-busy={loading} aria-label={label + " 목록"}
      className="scroll-mt-12 bg-white lg:scroll-mt-0 lg:rounded-2xl lg:border lg:border-[#dee6f3]">
      <div className="sticky top-[calc(48px+env(safe-area-inset-top))] z-10 flex flex-col gap-3.5 bg-white px-3.5 pt-3.5 pb-3 [@media(max-height:560px)]:static lg:top-0 lg:flex-row-reverse lg:items-center lg:justify-between lg:rounded-t-2xl lg:px-6 lg:py-5">
        <form className="flex min-w-0 gap-2 lg:w-[460px]" role="search"
          onSubmit={event => { event.preventDefault(); submit(input); }}>
          <div className="flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-[10px] border border-[#d4dff0] px-2.5 focus-within:border-[#246df5]">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0" fill="none" stroke="#6981a4" strokeWidth="1.8"><circle cx="10" cy="10" r="8"/><path d="m16 16 6 6"/></svg>
            <input type="text" aria-label={label + " 검색"} enterKeyHint="search"
              className="min-w-0 flex-1 outline-none placeholder:text-[13px] placeholder:text-[#7487a5] max-[350px]:placeholder:text-[12px]"
              placeholder={placeholder} value={input} onChange={event => setInput(event.target.value)} />
            {input || q ? <button type="button" className="h-11 w-8 shrink-0 text-xl text-slate-500"
              aria-label="검색 초기화" onClick={() => { setInput(""); if (q || offset) submit(""); }}>×</button> : null}
          </div>
          <button className="h-11 shrink-0 rounded-[10px] bg-[#246df5] px-3.5 text-sm font-bold text-white lg:px-[23px]" type="submit">검색</button>
        </form>
        <div className="flex min-w-0 items-center justify-between gap-2.5">
          <h2 className="text-[16px] font-bold lg:text-[20px]">{q ? label + " 검색 결과" : title}</h2>
          {loading && rows.length > 0 ? <span className="text-[13px] text-slate-500" role="status">갱신 중…</span> : null}
          {!loading && !failure ? <span aria-live="polite" className="shrink-0 text-[13px] text-[#2464ca] lg:rounded-lg lg:bg-[#edf4ff] lg:px-2 lg:py-1 lg:font-bold">전체 {number}건</span> : null}
        </div>
      </div>
      {loading && !rows.length ? <p role="status" className="p-6 text-center text-sm">불러오는 중…</p>
        : failure ? <div className="p-6 text-center text-sm" role="alert">
          {failure} <button type="button" className="min-h-11 px-2 font-bold text-blue-600"
            onClick={() => submit(q, offset)}>다시 시도</button>
        </div> : <>
          {rows.length ? <div inert={loading}>{children}</div> : <p className="p-6 text-center text-sm">
            {total ? "이 페이지에 항목이 없습니다." : q ? "검색 결과가 없습니다." : "등록된 항목이 없습니다."}
          </p>}
          <AdminPager total={total} offset={offset} size={rows.length} loading={loading} go={go} />
        </>}
    </section>
  );
}

export function AdminPager({ total, offset, size, loading, go }: {
  total: number; offset: number; size: number; loading: boolean; go: (page: number) => void;
}) {
  if (total === 0) return null;
  const { page, count, pages } = adminPages(total, offset);
  const number = total.toLocaleString("ko-KR");
  const arrow = "flex size-10 items-center justify-center text-[#657895] disabled:opacity-35";
  return (
    <footer inert={loading} className="flex min-h-[68px] items-center justify-center gap-1 border-t border-[#e4ebf5] px-1 lg:min-h-[62px] lg:justify-between lg:px-6">
      <span className="hidden text-[13px] text-[#7487a5] lg:block">{size ? (offset + 1).toLocaleString("ko-KR") + "–" + (offset + size).toLocaleString("ko-KR") + " / " : ""}{number}건</span>
      <nav className="flex flex-wrap items-center justify-center gap-1 text-[13px]" aria-label="페이지 이동">
        <button type="button" disabled={page <= 1} aria-label="이전 페이지" className={arrow} onClick={() => go(page - 1)}><Chevron back /></button>
        {pages.map(n => <button key={n} type="button" aria-label={n + "페이지"}
          aria-current={page === n ? "page" : undefined}
          className="h-11 min-w-10 rounded-[10px] px-1 text-[#566984] aria-[current=page]:bg-[#e9f2ff] aria-[current=page]:font-bold aria-[current=page]:text-[#246df5] lg:h-10"
          onClick={() => go(n)}>{n}</button>)}
        <button type="button" disabled={page >= count} aria-label="다음 페이지" className={arrow} onClick={() => go(page + 1)}><Chevron /></button>
      </nav>
    </footer>
  );
}

type ReportPage = { total: number; offset: number };
type Filters = Record<string, string>;

/** 메뉴 선택 순간에 요청을 시작해 첫 화면을 그리는 동안에도 응답을 기다릴 수 있다. */
export function requestAdminPage(path: string, token: string, filters: Filters, offset = 0) {
  const controller = new AbortController();
  const params = new URLSearchParams(filters);
  params.set("offset", String(offset));
  params.set("limit", String(ADMIN_PAGE_SIZE));
  const response = fetch(`/api/admin/${path}?${params}`, {
    headers: { Authorization: "Bearer " + token }, signal: controller.signal,
  }).catch(() => null);
  return { controller, response };
}

/** 조회에 적용된 조건과 작성 중인 입력을 분리한다. 비활성 패널의 응답은 반영하지 않는다. */
export function useAdminReport<T extends ReportPage>(
  path: string, token: string, clearSession: () => void, initial: Filters,
  first?: ReturnType<typeof requestAdminPage>
) {
  const [request, setRequest] = useState({ filters: initial, offset: 0, first });
  const [result, setResult] = useState<{ data?: T; failure?: string }>({});
  const panel = useRef<HTMLDivElement>(null);
  const change = (filters: Filters, offset = 0) => {
    setResult({});
    setRequest({ filters, offset, first: undefined });
    const target = panel.current;
    if (target && target.getBoundingClientRect().top < 0) target.scrollIntoView();
  };
  useLayoutEffect(() => {
    const { controller, response } = request.first && !request.first.controller.signal.aborted
      ? request.first
      : requestAdminPage(path, token, request.filters, request.offset);
    void (async () => {
      try {
        const res = await response;
        if (controller.signal.aborted) return;
        if (!res) throw new Error();
        if (res.status === 401) return clearSession();
        const body = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok || !body.ok || !Number.isSafeInteger(body.total) || body.total < 0 ||
            !Array.isArray(body.rows ?? body.samples ?? body.accounts ?? body.staff ?? body.codes)) {
          setResult({ failure: body.message || "목록을 불러오지 못했어요." });
          return;
        }
        if (request.offset > 0 && request.offset >= body.total) {
          setRequest({ filters: request.filters, first: undefined, offset: Math.max(0,
            Math.ceil(body.total / ADMIN_PAGE_SIZE) - 1) * ADMIN_PAGE_SIZE });
          return;
        }
        setResult({ data: body });
      } catch {
        if (!controller.signal.aborted) setResult({ failure: "목록을 불러오지 못했어요." });
      }
    })();
    return () => controller.abort();
  }, [token, path, clearSession, request]);

  const reload = () => change(request.filters, request.offset);
  const { data, failure } = result;
  const feedback = failure ? <p role="alert" className="py-4 text-sm text-red-500">
    {failure} <button type="button" className="min-h-11 px-2 font-bold text-blue-600" onClick={reload}>다시 시도</button>
  </p> : !data ? <p role="status" className="py-4 text-center text-sm">불러오는 중…</p> : null;
  const pager = data && data.total > 0 ? (
    <AdminPager total={data.total} offset={request.offset} loading={false}
      size={Math.min(ADMIN_PAGE_SIZE, data.total - request.offset)}
      go={page => change(request.filters, (page - 1) * ADMIN_PAGE_SIZE)} />
  ) : null;
  return {
    ...request, panel, data, change, reload, feedback, pager,
    loading: !data && !failure,
  };
}
