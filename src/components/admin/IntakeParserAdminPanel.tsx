"use client";

import { useEffect, useState } from "react";
import { useAdminReport } from "./AdminListControls";
import { Button } from "@/components/ui/Button";
import { formatSeoulDateTime, todayISO, toISODate } from "@/lib/date";
import {
  downloadTextFile,
  type IntakeSampleRow,
  type IntakeSampleStats,
} from "@/lib/intakeSampleExport";

function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toISODate(d);
}

export function IntakeParserAdminPanel({
  token,
  clearSession,
  onNewCount,
}: {
  token: string;
  clearSession: () => void;
  onNewCount?: (count: number) => void;
}) {
  type AiStatus = {
    keyConfigured: boolean;
    keyEnv: string;
    keyLocalFile: string;
    keyDeploy: string;
    limits: { userPerMinute: number; userPerHour: number; userPerDay: number };
  };
  const report = useAdminReport<{
    total: number; offset: number; samples: IntakeSampleRow[]; stats: IntakeSampleStats; ai: AiStatus;
  }>("intake-samples", token, clearSession, { status: "all" });
  const { panel, data, pager, feedback, reload: load } = report;
  const samples = data?.samples ?? [];
  const stats = data?.stats;
  const aiStatus = data?.ai;
  useEffect(() => {
    if (stats) onNewCount?.(stats.newCount);
  }, [stats, onNewCount]);
  const [working, setBusy] = useState(false);
  const busy = working || report.loading;
  const [error, setError] = useState("");
  const [exportFrom, setExportFrom] = useState(daysAgoISO(7));
  const [exportTo, setExportTo] = useState(todayISO());
  const [exportStatus, setExportStatus] = useState<
    "all" | "new" | "exported" | "reviewed"
  >("new");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [cursorPrompt, setCursorPrompt] = useState("");

  const runExport = async (markExported: boolean, preview = false) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/intake-samples/export", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          fromDate: exportFrom,
          toDate: exportTo,
          status: exportStatus,
          markExported,
        }),
      });
      if (res.status === 401) return clearSession();
      const body = (await res.json()) as {
        ok?: boolean;
        period?: string;
        count?: number;
        json?: string;
        summary?: string;
        cursorPrompt?: string;
        message?: string;
      };
      if (!res.ok || !body.ok || !body.json || !body.summary || !body.cursorPrompt) {
        setError(body.message ?? "export 실패");
        return;
      }

      if (preview) {
        setCursorPrompt(body.cursorPrompt);
        return;
      }
      const stamp = todayISO();
      downloadTextFile(
        `intake-samples-${stamp}.json`,
        body.json,
        "application/json"
      );
      downloadTextFile(
        `intake-summary-${stamp}.md`,
        body.summary,
        "text/markdown"
      );
      setCursorPrompt(body.cursorPrompt);
      if (markExported) load();
    } catch {
      setError("export 실패");
    } finally {
      setBusy(false);
    }
  };

  const markReviewed = async (ids: string[]) => {
    if (ids.length === 0) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/intake-samples/mark-reviewed", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ids }),
      });
      if (res.status === 401) return clearSession();
      const body = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !body.ok) {
        setError(body.message ?? "상태 변경 실패");
        return;
      }
      load();
    } catch {
      setError("상태 변경 실패");
    } finally {
      setBusy(false);
    }
  };

  const previewBundle = () => void runExport(false, true);

  const clearAllSamples = async () => {
    if (
      !window.confirm("매물고객 파서 샘플을 전체 삭제할까요?")
    )
      return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/intake-samples/clear", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) return clearSession();
      const body = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !body.ok) {
        setError(body.message ?? "삭제 실패");
        return;
      }
      load();
      setCursorPrompt("");
    } catch {
      setError("삭제 실패");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 px-3.5 pb-4 [overflow-wrap:anywhere] lg:px-6">
      <div>
        <p className="text-[14px] font-bold">파서 · 매물고객 수집</p>
        <p className="mt-0.5 text-[11px] text-gray-500">
          메시지·사진 입력 시 원문과 파싱 결과를 모읍니다. 원하는 날 export 후
          Cursor에 붙여 파서 개선 작업 리스트를 받으세요.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="danger"
            size="md"
            disabled={busy}
            onClick={() => void clearAllSamples()}
          >
            이전 데이터 전체 삭제
          </Button>
        </div>
      </div>

      {aiStatus ? (
        <div
          className={[
            "rounded-xl border px-2.5 py-2.5",
            aiStatus.keyConfigured
              ? "border-emerald-100 bg-emerald-50/70"
              : "border-amber-100 bg-amber-50/80",
          ].join(" ")}
        >
          <p className="text-[12px] font-bold text-gray-800">
            DeepSeek API 키{" "}
            <span
              className={
                aiStatus.keyConfigured ? "text-emerald-700" : "text-amber-800"
              }
            >
              {aiStatus.keyConfigured ? "설정됨" : "없음 — 여기에 값을 넣으세요"}
            </span>
          </p>
          <p className="mt-1 text-[11px] leading-snug text-gray-600">
            변수 이름 <span className="font-mono">{aiStatus.keyEnv}</span>
            . 로컬은 <span className="font-mono">{aiStatus.keyLocalFile}</span>
            , 배포는 {aiStatus.keyDeploy}. 키 값은 화면에 보이지 않습니다.
          </p>
          <p className="mt-1 text-[11px] text-gray-500">
            회원 한 명당 분 {aiStatus.limits.userPerMinute}회 · 시{" "}
            {aiStatus.limits.userPerHour}회 · 일 {aiStatus.limits.userPerDay}회.
            DeepSeek 콘솔에서 월 지출 한도도 걸어 두세요.
          </p>
        </div>
      ) : null}

      <p className="text-[12px] text-[#657895]">전체 기간 통계 · 목록 상태 필터와 별도</p>
      {stats ? (
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <div className="rounded-lg border border-gray-100 bg-gray-50 px-2.5 py-2">
            <p className="text-[12px] text-gray-500">전체</p>
            <p className="text-[18px] font-extrabold tabular-nums">{stats.total}</p>
          </div>
          <div className="rounded-lg border border-[#D9E6F8] bg-[#F7FAFF] px-2.5 py-2">
            <p className="text-[12px] text-[#6B8AB8]">미처리</p>
            <p className="text-[18px] font-extrabold tabular-nums text-[#3182F6]">
              {stats.newCount}
            </p>
          </div>
          <div className="rounded-lg border border-gray-100 bg-gray-50 px-2.5 py-2">
            <p className="text-[12px] text-gray-500">최근 7일</p>
            <p className="text-[18px] font-extrabold tabular-nums">{stats.weekCount}</p>
          </div>
          <div className="rounded-lg border border-gray-100 bg-gray-50 px-2.5 py-2">
            <p className="text-[12px] text-gray-500">메시지 / 사진</p>
            <p className="text-[14px] font-bold tabular-nums">
              {stats.messageCount} / {stats.photoCount}
            </p>
          </div>
        </div>
      ) : null}

      <details className="overflow-hidden rounded-xl border border-gray-100">
        <summary className="min-h-11 cursor-pointer bg-[#f7f9fc] px-3 py-3 text-[13px] font-bold">
          Cursor export · 기간·상태 선택 (최대 500건)
        </summary>
        <div className="space-y-2 p-2.5">
          <div className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-2">
            <label className="block text-[11px] text-gray-500">
              시작
              <input
                type="date"
                value={exportFrom}
                onChange={(e) => setExportFrom(e.target.value)}
                className="mt-0.5 h-11 min-w-0 w-full rounded-lg border border-gray-200 px-2 text-[13px]"
              />
            </label>
            <label className="block text-[11px] text-gray-500">
              종료
              <input
                type="date"
                value={exportTo}
                onChange={(e) => setExportTo(e.target.value)}
                className="mt-0.5 h-11 min-w-0 w-full rounded-lg border border-gray-200 px-2 text-[13px]"
              />
            </label>
          </div>
          <label className="block text-[11px] text-gray-500">
            상태
            <select
              value={exportStatus}
              onChange={(e) =>
                setExportStatus(
                  e.target.value as "all" | "new" | "exported" | "reviewed"
                )
              }
              className="mt-0.5 h-11 min-w-0 w-full rounded-lg border border-gray-200 px-2 text-[13px]"
            >
              <option value="new">미처리만</option>
              <option value="exported">export됨</option>
              <option value="reviewed">검토완료</option>
              <option value="all">전체</option>
            </select>
          </label>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            <Button
              fullWidth
              className="!min-h-[40px] !text-[12px]"
              disabled={busy}
              onClick={() => void runExport(true)}
            >
              JSON·요약 다운 + export 표시
            </Button>
            <Button
              fullWidth
              variant="secondary"
              className="!min-h-[40px] !text-[12px]"
              disabled={busy}
              onClick={() => void runExport(false)}
            >
              다운로드만 (상태 유지)
            </Button>
          </div>
          <Button
            fullWidth
            variant="secondary"
            className="!min-h-[40px] !text-[12px]"
            disabled={busy}
            onClick={previewBundle}
          >
            Cursor 프롬프트 미리보기
          </Button>
          {cursorPrompt ? (
            <div className="space-y-1.5">
              <textarea
                readOnly
                value={cursorPrompt}
                className="min-h-[140px] w-full rounded-lg border border-gray-200 bg-white p-2 text-[11px] leading-relaxed text-gray-700"
              />
              <Button
                fullWidth
                variant="secondary"
                className="!min-h-[40px] !text-[12px]"
                onClick={() => {
                  void navigator.clipboard.writeText(cursorPrompt);
                }}
              >
                Cursor 프롬프트 복사
              </Button>
            </div>
          ) : null}
        </div>
      </details>

      <div ref={panel} className="flex scroll-mt-14 flex-wrap items-center gap-2">
        <select aria-label="목록 상태" value={report.filters.status} disabled={working}
          onChange={e => {
            setExpandedId(null);
            setError("");
            report.change({ status: e.target.value });
          }}
          className="h-11 rounded-lg border border-[#d4dff0] px-2 text-[13px]">
          <option value="all">전체 목록</option>
          <option value="new">미처리</option>
          <option value="exported">export됨</option>
          <option value="reviewed">검토완료</option>
        </select>
        <Button
          variant="secondary"
          className="!min-h-[40px] !px-3 !text-[12px]"
          disabled={busy}
          onClick={() => void load()}
        >
          새로고침
        </Button>
        <Button
          variant="secondary"
          className="!min-h-[40px] !px-3 !text-[12px]"
          disabled={busy || samples.length === 0}
          onClick={() =>
            void markReviewed(samples.filter((s) => s.status !== "reviewed").map((s) => s.id))
          }
        >
          현재 페이지 검토완료
        </Button>
      </div>

      {error ? (
        <p className="text-[12px] font-semibold text-red-500">{error}</p>
      ) : null}

      {data ? <p aria-live="polite" className="text-[13px] font-bold text-[#2464ca]">
        전체 {data.total.toLocaleString("ko-KR")}건
      </p> : null}
      {feedback ?? (samples.length === 0 ? (
        <p className="text-[12px] text-gray-400">수집된 샘플이 없습니다.</p>
      ) : (
        <div className="space-y-1.5">
          {samples.map((row) => (
            <div
              key={row.id}
              className="overflow-hidden rounded-lg border border-gray-100"
            >
              <button
                type="button"
                className="flex w-full items-start justify-between gap-2 px-2.5 py-2 text-left"
                onClick={() =>
                  setExpandedId((id) => (id === row.id ? null : row.id))
                }
              >
                <div className="min-w-0">
                  <p className="text-[12px] font-bold text-gray-800">
                    <span className="text-[#3182F6]">{row.source}</span>
                    <span className="text-gray-300"> · </span>
                    {row.kind}
                    <span className="ml-1.5 text-[12px] font-semibold text-gray-400">
                      {row.status}
                    </span>
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[13px] text-gray-500">
                    {row.rawText}
                  </p>
                  <p className="mt-0.5 text-[12px] text-gray-400">
                    {formatSeoulDateTime(row.createdAt)}
                    {row.missingFields.length > 0
                      ? ` · 비어 있음 ${row.missingFields.length}개`
                      : ""}
                  </p>
                </div>
                <span className="shrink-0 text-[11px] text-gray-400">
                  {expandedId === row.id ? "▲" : "▼"}
                </span>
              </button>
              {expandedId === row.id ? (
                <div className="space-y-2 border-t border-gray-100 px-2.5 pb-2.5 pt-2">
                  <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-lg bg-gray-50 p-2 text-[12px] text-gray-700">
                    {row.rawText}
                  </pre>
                  <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-[#F7FAFF] p-2 text-[12px] text-gray-700">
                    {JSON.stringify(row.parsed, null, 2)}
                  </pre>
                  {row.missingFields.length > 0 ? (
                    <p className="text-[12px] text-gray-500">
                      미파싱: {row.missingFields.join(", ")}
                    </p>
                  ) : null}
                  {row.status !== "reviewed" ? (
                    <Button
                      variant="secondary"
                      className="!min-h-[40px] !text-[12px]"
                      disabled={busy}
                      onClick={() => void markReviewed([row.id])}
                    >
                      검토완료
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ))}
      <div inert={working}>{pager}</div>
    </div>
  );
}
