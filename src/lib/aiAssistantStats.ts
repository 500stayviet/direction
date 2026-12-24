import type { AssistantStatEvent } from "@/lib/aiAssistantAi";

/**
 * 비서 사용 통계 모음: 건수만 모았다가 한꺼번에 보낸다(말한 내용은 담지 않는다).
 * 보내기에 실패하면 그 건수는 버린다(통계 때문에 비서 동작이 막히면 안 된다).
 */
export class StatQueue {
  private counts: Partial<Record<AssistantStatEvent, number>> = {};
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly send: (counts: Partial<Record<AssistantStatEvent, number>>) => void | Promise<unknown>,
    private readonly delayMs = 20_000,
  ) {}

  add(event: AssistantStatEvent): void {
    this.counts[event] = (this.counts[event] ?? 0) + 1;
    if (!this.timer) this.timer = setTimeout(() => this.flush(), this.delayMs);
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const counts = this.counts;
    this.counts = {};
    if (Object.keys(counts).length === 0) return;
    try {
      void Promise.resolve(this.send(counts)).catch(() => undefined);
    } catch {
      /* 통계 실패는 무시 */
    }
  }
}
