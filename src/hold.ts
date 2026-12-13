/** A passive canvas observer. Only a stationary single finger can select a paper.
 * Pointer events must keep reaching both the editor and Gesture Control.
 */
type PendingHold = {
  id: string;
  pointer: number;
  x: number;
  y: number;
  viewport: string;
  timer: number;
  ring: SVGSVGElement;
  selected: boolean;
};

const viewport = (s: any) =>
  [s.scrollX, s.scrollY, s.zoom.value, s.offsetLeft, s.offsetTop, s.width, s.height].join("/");

export class Hold {
  private pending?: PendingHold;
  private pens = new Set<number>();
  private win: Window;
  private unsubscribe: () => void;
  constructor(
    private root: HTMLElement,
    private api: any,
    private delay: () => number,
    private onSelect: (id: string) => void,
  ) {
    this.win = root.ownerDocument.defaultView;
    this.win.addEventListener("pointerdown", this.contact, true);
    this.win.addEventListener("pointerup", this.releasePen, true);
    this.win.addEventListener("pointercancel", this.releasePen, true);
    this.win.addEventListener("blur", this.blur);
    this.root.addEventListener("contextmenu", this.context, true);
    this.unsubscribe = api.onChange(this.changed);
  }

  // Also observe contacts starting outside the canvas, e.g. a second finger on a toolbar.
  private contact = (e: PointerEvent) => {
    if (e.pointerType === "pen") this.pens.add(e.pointerId);
    this.cancel();
  };
  private releasePen = (e: PointerEvent) => {
    this.pens.delete(e.pointerId);
  };
  private blur = () => {
    this.pens.clear();
    this.cancel();
  };
  private context = (e: MouseEvent) => {
    const p = this.pending;
    if (!p || ("pointerType" in e && e.pointerType && e.pointerType !== "touch")) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  private changed = (_: any[], s: any) => {
    const p = this.pending;
    if (!p) return;
    if (s.viewModeEnabled || s.isLoading || p.viewport !== viewport(s)) return this.cancel();
    // 2.30.0 can open its own menu via a 500 ms timer with no DOM event.
    // Dismiss only that menu. Never toggle the persisted disableContextMenu flag.
    if (s.contextMenu) {
      const rect = this.root.getBoundingClientRect();
      const menu = s.contextMenu;
      if (Math.hypot(menu.left + rect.left - p.x, menu.top + rect.top - p.y) > 8) return this.cancel();
      queueMicrotask(() => {
        if (this.pending === p && !this.api.isDestroyed && this.api.getAppState().contextMenu === menu)
          this.api.updateScene({ appState: { contextMenu: null }, captureUpdate: "NEVER" });
      });
    }
  };

  start(e: PointerEvent, id: string) {
    this.cancel();
    if (!id || e.pointerType !== "touch" || !e.isPrimary || this.pens.size || this.api.isDestroyed) return;
    const s = this.api.getAppState();
    if (s.viewModeEnabled || s.isLoading || s.newElement || s.editingTextElement || s.contextMenu) return;
    const ms = Math.min(1000, Math.max(400, Number(this.delay()) || 500));
    const doc = this.root.ownerDocument;
    const rect = this.root.getBoundingClientRect();
    const ns = "http://www.w3.org/2000/svg";
    const ring = doc.createElementNS(ns, "svg");
    ring.setAttribute("aria-hidden", "true");
    ring.setAttribute("viewBox", "0 0 48 48");
    ring.classList.add("stp-hold");
    ring.style.left = e.clientX - rect.left + "px";
    ring.style.top = e.clientY - rect.top + "px";
    for (const cls of ["track", "fill"]) {
      const c = doc.createElementNS(ns, "circle");
      c.setAttribute("cx", "24");
      c.setAttribute("cy", "24");
      c.setAttribute("r", "20");
      c.setAttribute("pathLength", "100");
      c.classList.add("stp-hold-" + cls);
      if (cls === "fill") c.style.animationDuration = ms + "ms";
      ring.appendChild(c);
    }
    this.root.appendChild(ring);
    const p: PendingHold = {
      id,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      viewport: viewport(s),
      timer: 0,
      ring,
      selected: false,
    };
    this.pending = p;
    p.timer = this.win.setTimeout(() => {
      if (this.pending !== p) return;
      if (
        this.pens.size ||
        !this.root.isConnected ||
        this.api.isDestroyed ||
        p.viewport !== viewport(this.api.getAppState()) ||
        !this.api.getSceneElements().some((el) => el.id === id)
      )
        return this.cancel();
      p.selected = true;
      p.ring.remove();
      this.onSelect(id);
    }, ms);
  }
  move(e: PointerEvent) {
    const p = this.pending;
    if (p && e.pointerId === p.pointer && !p.selected) {
      const outside = (sample: PointerEvent) => Math.hypot(sample.clientX - p.x, sample.clientY - p.y) > 8;
      if (outside(e) || e.getCoalescedEvents?.().some(outside)) this.cancel();
    }
  }
  up(e: PointerEvent) {
    if (this.pending?.pointer === e.pointerId) this.cancel();
  }
  cancel() {
    if (!this.pending) return;
    this.win.clearTimeout(this.pending.timer);
    this.pending.ring.remove();
    this.pending = undefined;
  }
  destroy() {
    this.blur();
    this.win.removeEventListener("pointerdown", this.contact, true);
    this.win.removeEventListener("pointerup", this.releasePen, true);
    this.win.removeEventListener("pointercancel", this.releasePen, true);
    this.win.removeEventListener("blur", this.blur);
    this.root.removeEventListener("contextmenu", this.context, true);
    this.unsubscribe?.();
  }
}
