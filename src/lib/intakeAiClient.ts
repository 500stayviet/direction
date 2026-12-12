import {
  INTAKE_AI_MIN_WAIT_MS,
  buildFilledFieldsSummary,
  intakeAiLeftover,
  leftoverForMemoAppend,
  listEmptyIntakeAiFields,
  mergeIntakeAi,
  shouldCallIntakeAi,
  type IntakeAiPatch,
  type IntakeAiSource,
} from "@/lib/intakeAi";
import {
  appendIntakeMemo,
  detectIntakeReviewConflicts,
  parseIntakeText,
  scrubCorruptIntakeText,
  type IntakeKind,
  type IntakeParseResult,
} from "@/lib/intakeParse";
import {
  preprocessCustomerBlankForm,
  preprocessPropertyBlankForm,
} from "@/lib/blankIntakeForm";
import { preprocessPropertyShareText } from "@/lib/shareIntakePreprocess";

import { aiReviewKeys, hasRecognizedRegistrationIntake, type RegistrationIntakeResult } from "@/lib/registrationIntake";

export { INTAKE_AI_MIN_WAIT_MS };

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

export async function requestIntakeAi(opts: {
  leftover: string;
  kind: IntakeKind;
  source: IntakeAiSource;
  parsed: IntakeParseResult;
  accessToken?: string | null;
  signal?: AbortSignal;
}): Promise<IntakeAiPatch | null> {
  if (typeof window === "undefined") return null;
  if (opts.signal?.aborted) return null;
  const leftover = scrubCorruptIntakeText(opts.leftover).trim();
  if (!leftover) return null;
  const token = opts.accessToken?.trim();
  if (!token) return null;

  const headers: HeadersInit = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  try {
    const res = await fetch("/api/intake-ai", {
      method: "POST",
      headers,
      signal: opts.signal,
      body: JSON.stringify({
        leftover,
        kind: opts.kind,
        source: opts.source,
        emptyFields: listEmptyIntakeAiFields(opts.parsed),
        filledFields: buildFilledFieldsSummary(opts.parsed),
      }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { ok?: boolean; patch?: unknown };
    if (!body?.ok || !body.patch || typeof body.patch !== "object") {
      return null;
    }
    return body.patch as IntakeAiPatch;
  } catch (err) {
    if (isAbortError(err)) return null;
    return null;
  }
}

export async function resolveIntakeWithAi(opts: {
  raw: string;
  kind: IntakeKind;
  source: IntakeAiSource;
  accessToken?: string | null;
  signal?: AbortSignal;
  /** OCR 엔진이 실제 반환한 전체 문서 신뢰도. 미제공이면 추정하지 않는다. */
  ocrConfidence?: number;
  explicitCountsOnly?: boolean;
}): Promise<RegistrationIntakeResult> {
  const preprocessed =
    opts.kind === "customer"
      ? preprocessCustomerBlankForm(opts.raw)
      : opts.kind === "property"
        ? (preprocessPropertyBlankForm(opts.raw) ??
          preprocessPropertyShareText(opts.raw))
        : null;
  const rawForParse = preprocessed !== null ? preprocessed : opts.raw;
  const parsed = parseIntakeText(rawForParse, opts.kind, new Date(), "text", { explicitCountsOnly: opts.explicitCountsOnly });
  const conflicts = detectIntakeReviewConflicts(rawForParse, opts.kind);
  const review = (result: IntakeParseResult, ai = false): RegistrationIntakeResult => ({
    parsed: result,
    recognized: hasRecognizedRegistrationIntake(result, rawForParse),
    reviewKeys: [...new Set([
      ...conflicts,
      ...(ai ? aiReviewKeys(parsed, result, opts.kind) : []),
      ...(opts.source === "photo" && Number.isFinite(opts.ocrConfidence) && opts.ocrConfidence! >= 0 && opts.ocrConfidence! < 70
        ? aiReviewKeys({ options: [], notes: "" }, result, opts.kind)
        : []),
    ])],
  });
  const leftover = scrubCorruptIntakeText(
    intakeAiLeftover(rawForParse, parsed, opts.source)
  );
  if (!leftover) return review(parsed);
  if (!shouldCallIntakeAi(leftover, parsed, opts.source)) {
    const memo = leftoverForMemoAppend(leftover, parsed, opts.source);
    return review({
      ...parsed,
      options: [...parsed.options],
      notes: memo ? appendIntakeMemo(parsed.notes, memo) : parsed.notes,
    });
  }
  if (opts.signal?.aborted) return review(parsed);
  const patch = await requestIntakeAi({
    leftover,
    kind: opts.kind,
    source: opts.source,
    parsed,
    accessToken: opts.accessToken,
    signal: opts.signal,
  });
  if (!patch) {
    const memo = leftoverForMemoAppend(leftover, parsed, opts.source);
    return review(memo
      ? {
          ...parsed,
          options: [...parsed.options],
          notes: appendIntakeMemo(parsed.notes, memo),
        }
      : parsed);
  }
  return review(mergeIntakeAi(parsed, patch, leftover), true);
}
