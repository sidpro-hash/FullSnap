/** A click this soon after the first is a double-click, not a request to cancel. */
export const DOUBLE_CLICK_MS = 1000;

export class CaptureCancelled extends Error {
  constructor() {
    super("Capture cancelled.");
  }
}

/** The one capture that may run at a time. */
export class CaptureSession {
  tabId: number | undefined;
  private cancelled = false;
  private percent = 0;

  constructor(private readonly startedAt: number) {}

  /** Handles a toolbar click or shortcut press while this capture is running. */
  click(now: number): void {
    if (now - this.startedAt >= DOUBLE_CLICK_MS) this.cancel();
  }

  cancel(): void {
    this.cancelled = true;
  }

  throwIfCancelled(): void {
    if (this.cancelled) throw new CaptureCancelled();
  }

  /** Percentage to show. Never moves backwards when the page grows, and leaves 100 for the finished result. */
  progress(captured: number, total: number): number {
    const next = Math.floor((captured / Math.max(1, total)) * 100);
    this.percent = Math.min(99, Math.max(this.percent, next));
    return this.percent;
  }
}
