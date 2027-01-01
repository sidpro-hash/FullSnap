import type { InnerRect } from "../shared/types";

const MIN_SIZE = 8;

interface Point {
  x: number;
  y: number;
}

/** The dragged box, kept inside the visible page. Null when it is too small to be intended. */
export function selectionRect(from: Point, to: Point, viewWidth: number, viewHeight: number): InnerRect | null {
  const clampX = (value: number) => Math.min(viewWidth, Math.max(0, value));
  const clampY = (value: number) => Math.min(viewHeight, Math.max(0, value));
  const x = clampX(Math.min(from.x, to.x));
  const y = clampY(Math.min(from.y, to.y));
  const width = clampX(Math.max(from.x, to.x)) - x;
  const height = clampY(Math.max(from.y, to.y)) - y;
  return width < MIN_SIZE || height < MIN_SIZE ? null : { x, y, width, height };
}

let closeOpenSelection: (() => void) | null = null;

export function cancelSelection(): void {
  closeOpenSelection?.();
}

function styled(css: string): HTMLDivElement {
  const el = document.createElement("div");
  el.style.cssText = css;
  return el;
}

/** Lets the user drag a box over the page. Calls back once the overlay is no longer on screen. */
export function selectArea(onSelected: (rect: InnerRect) => void): void {
  cancelSelection();

  const host = styled("all:initial;position:fixed;inset:0;z-index:2147483647;cursor:crosshair;touch-action:none;outline:none");
  host.id = "fullsnap-select";
  host.tabIndex = -1;
  const root = host.attachShadow({ mode: "closed" });
  const shade = styled("position:absolute;inset:0;background:rgba(16,36,34,.35)");
  const box = styled("position:absolute;display:none;outline:2px solid #14b8a6;box-shadow:0 0 0 200vmax rgba(16,36,34,.45)");
  const hint = styled(
    "position:absolute;top:16px;left:50%;transform:translateX(-50%);padding:8px 14px;border-radius:8px;" +
      "background:#102422;color:#ecfdf5;font:14px 'Segoe UI',sans-serif;white-space:nowrap;pointer-events:none",
  );
  hint.textContent = "Drag to select an area. Press Esc to cancel.";
  const clip = styled("position:absolute;inset:0;overflow:hidden");
  clip.append(shade, box, hint);
  root.append(clip);

  let start: Point | null = null;
  const pointOf = (event: PointerEvent): Point => ({ x: event.clientX, y: event.clientY });
  const rectTo = (event: PointerEvent) =>
    start && selectionRect(start, pointOf(event), document.documentElement.clientWidth || window.innerWidth, window.innerHeight);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  };
  const close = () => {
    window.removeEventListener("keydown", onKeyDown, { capture: true });
    host.remove();
    closeOpenSelection = null;
  };

  host.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    start = pointOf(event);
    host.setPointerCapture(event.pointerId);
  });
  host.addEventListener("pointermove", (event) => {
    const rect = rectTo(event);
    shade.style.display = rect ? "none" : "block";
    box.style.display = rect ? "block" : "none";
    if (!rect) return;
    box.style.left = `${rect.x}px`;
    box.style.top = `${rect.y}px`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;
    hint.textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)}`;
  });
  host.addEventListener("pointerup", (event) => {
    const rect = rectTo(event);
    start = null;
    if (!rect) return;
    close();
    // Two frames, so the screen is redrawn without the overlay before it is captured.
    requestAnimationFrame(() => requestAnimationFrame(() => onSelected(rect)));
  });

  window.addEventListener("keydown", onKeyDown, { capture: true });
  closeOpenSelection = close;
  document.documentElement.append(host);
  host.focus({ preventScroll: true });
}
