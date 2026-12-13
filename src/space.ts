import type { Session } from "./session";
import { Expansion } from "./expansion";
import { isBox } from "./scene";
import { world } from "./geometry";
import { project, unproject } from "./render";
import { dot, add, mul, normal, Point } from "./spatial";
declare const require: any;
const { setIcon, Notice } = require("obsidian");
type Mode = "empty" | "ruled";
const name = (mode: Mode) => (mode === "ruled" ? "Ruled space" : "Empty space");
const limit = (n: number, hi: number) => Math.max(8, Math.min(n, hi - 8));
const consume = (e: PointerEvent) => {
  e.preventDefault();
  e.stopImmediatePropagation();
};
type Run = {
  id: number;
  pointer: string;
  start: Point;
  pixel: Point;
  plan: Expansion;
  records: any[];
  edges: any[];
  byId: Map<string, any>;
  versions: number[];
  zoom: number;
  dirty: boolean;
  distance: number;
  changes: any[];
  lastTime: number;
};

// Keep display offsets separate from document geometry. Never submit a partial
// edit during a drag. An unrelated editor update invalidates the snapshot.
export class SpaceTool {
  private trigger: HTMLButtonElement;
  private arrow: HTMLButtonElement;
  private menu: HTMLElement;
  private note: HTMLElement;
  private choices = new Map<Mode, HTMLButtonElement>();
  private active = false;
  private run?: Run;
  private blocker?: any;
  private timeout = 0;
  private overridden = false;
  private disposed = false;

  constructor(private s: Session) {
    const doc = s.root.ownerDocument;
    const key = (parent: HTMLElement, title: string, icon: string, fn: () => void) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.title = title;
      b.setAttribute("aria-label", title);
      b.className = "stp-tool";
      setIcon(b, icon);
      b.onclick = (e) => {
        e.stopPropagation();
        fn();
      };
      parent.append(b);
      return b;
    };
    this.trigger = key(s.dock, "Insert space", "unfold-vertical", () =>
      this.active ? s.reset() : this.arm(this.mode),
    );
    this.trigger.classList.add("stp-insert");
    this.arrow = key(s.dock, "Space mode", "chevron-down", () => {
      const open = this.menu.hidden;
      s.reset();
      if (open) {
        this.menu.hidden = false;
        this.sync();
        this.position();
        s.refresh();
      }
    });
    this.arrow.classList.add("stp-mode-arrow");
    this.arrow.setAttribute("aria-haspopup", "menu");
    this.menu = doc.createElement("div");
    this.menu.className = "stp-space-menu";
    this.menu.hidden = true;
    this.menu.setAttribute("role", "menu");
    this.menu.setAttribute("aria-label", "Insert space mode");
    s.dock.append(this.menu);
    for (const mode of ["empty", "ruled"] as const) {
      const b = key(this.menu, name(mode), mode === "empty" ? "square-dashed" : "align-justify", () =>
        this.arm(mode),
      );
      b.setAttribute("role", "menuitemradio");
      const text = doc.createElement("span");
      text.textContent = name(mode);
      const detail = doc.createElement("small");
      detail.textContent = mode === "empty" ? "Drag freely" : "Continue the pattern";
      text.append(detail);
      b.append(text);
      this.choices.set(mode, b);
    }
    this.note = doc.createElement("div");
    this.note.className = "stp-space-note";
    this.note.hidden = true;
    this.note.setAttribute("role", "status");
    s.layer.append(this.note);
    this.sync();
  }
  get engaged() {
    return this.active || !this.menu.hidden;
  }
  get drawing() {
    return !!this.run || !!this.blocker;
  }
  private get mode(): Mode {
    return this.s.plugin.prefs.spaceMode === "ruled" ? "ruled" : "empty";
  }
  private sync() {
    this.trigger.title = this.active ? "Cancel insertion" : "Insert space · " + name(this.mode);
    this.trigger.setAttribute("aria-pressed", String(this.active));
    this.trigger.dataset.mode = this.mode;
    this.arrow.setAttribute("aria-expanded", String(!this.menu.hidden));
    for (const [mode, b] of this.choices) b.setAttribute("aria-checked", String(mode === this.mode));
  }
  private arm(mode: Mode) {
    const s = this.s;
    if (s.readOnly) return;
    s.reset();
    s.flush();
    if (this.mode !== mode) {
      s.plugin.prefs.spaceMode = mode;
      s.plugin.save();
    }
    this.active = true;
    s.layer.classList.add("stp-space-armed");
    s.hint.replaceChildren();
    s.hint.textContent = name(mode) + " · Drag down";
    const close = s.hint.ownerDocument.createElement("button");
    close.type = "button";
    close.className = "stp-tool";
    close.title = "Cancel insertion";
    close.setAttribute("aria-label", "Cancel insertion");
    setIcon(close, "x");
    close.onclick = s.reset;
    s.hint.append(close);
    s.hint.hidden = false;
    this.sync();
    s.refresh();
  }
  position() {
    if (this.menu.hidden) return;
    const dock = this.s.dock,
      host = this.s.layer;
    const left = limit(
      dock.offsetLeft + dock.offsetWidth - this.menu.offsetWidth,
      host.clientWidth - this.menu.offsetWidth,
    );
    const y =
      dock.offsetTop >= this.menu.offsetHeight + 16
        ? dock.offsetTop - this.menu.offsetHeight - 8
        : dock.offsetTop + dock.offsetHeight + 8;
    this.menu.style.left = left - dock.offsetLeft + "px";
    this.menu.style.top = limit(y, host.clientHeight - this.menu.offsetHeight) - dock.offsetTop + "px";
  }
  private clearOverrides() {
    if (!this.overridden) return;
    this.overridden = false;
    if (!this.s.api.isDestroyed) this.s.api.setElementRenderOverrides?.(new Map());
  }
  reset() {
    const s = this.s,
      d = this.run;
    this.run = undefined;
    if (d && s.layer.hasPointerCapture?.(d.id)) s.layer.releasePointerCapture(d.id);
    if (this.active) {
      this.active = false;
      s.layer.classList.remove("stp-space-armed");
      s.hint.hidden = true;
      s.hint.replaceChildren();
      s.preview = [];
      this.note.hidden = true;
    }
    this.menu.hidden = true;
    this.blocker = undefined;
    s.win.clearTimeout(this.timeout);
    this.sync();
    this.clearOverrides();
  }
  destroy() {
    this.disposed = true;
    this.reset();
  }
  cancelPointer(e: PointerEvent) {
    if (e.pointerId === this.run?.id) this.s.reset();
  }
  contact(e: PointerEvent) {
    if (!this.menu.hidden && !this.s.dock.contains(e.target as Node)) {
      this.menu.hidden = true;
      this.sync();
      this.s.refresh();
    }
    if (!this.run || e.pointerId === this.run.id) return;
    if (e.pointerType === "touch" && this.run.pointer === "pen") {
      consume(e);
      return;
    }
    // A second contact or a new stylus action interrupts the transient gesture.
    this.s.reset();
  }
  private matches(d: Run, live: any[]) {
    return (
      live.length === d.records.length &&
      live.every((e, i) => e.id === d.records[i].id && e.versionNonce === d.versions[i] && !e.isDeleted)
    );
  }
  changed(elements: any[], state: any) {
    if (this.disposed || !this.engaged) return;
    if (state.viewModeEnabled || state.isLoading) {
      this.s.reset();
      return;
    }
    const d = this.run;
    if (d && (state.zoom.value !== d.zoom || !this.matches(d, elements))) {
      this.s.reset();
      new Notice("The drawing changed. Insert space again.");
    }
  }
  down(e: PointerEvent) {
    const s = this.s;
    if (!this.active) return false;
    if (e.target !== s.layer && !(e.target as HTMLElement).closest(".excalidraw__canvas")) return false;
    consume(e);
    if (this.run || !e.isPrimary) return true;
    if (s.state.newElement || s.state.multiElement || s.state.editingTextElement || s.state.isLoading) {
      s.reset();
      new Notice("Finish editing before inserting space.");
      return true;
    }
    s.hint.hidden = true;
    const pixel = s.pixel(e),
      start = unproject(pixel, s.state);
    const records = s.scene.all().slice();
    try {
      const plan = new Expansion(records, start, this.mode);
      this.run = {
        id: e.pointerId,
        pointer: e.pointerType,
        start,
        pixel,
        plan,
        records,
        edges: records.filter((e) => e.customData?.studyBorder),
        byId: new Map(records.map((el) => [el.id, el])),
        versions: records.map((el) => el.versionNonce),
        zoom: s.state.zoom.value,
        dirty: true,
        distance: 0,
        changes: [],
        lastTime: 0,
      };
      s.layer.setPointerCapture(e.pointerId);
      s.refresh();
    } catch (err) {
      s.reset();
      console.warn("Study Templates could not prepare insertion", err);
      new Notice("Unable to insert space here. The drawing is unchanged.");
    }
    return true;
  }
  move(e: PointerEvent) {
    if (!this.active) return false;
    const d = this.run;
    if (d?.id === e.pointerId) {
      consume(e);
      d.pixel = this.s.pixel(e);
      d.dirty = true;
      this.s.refresh();
    }
    return true;
  }
  private distance(d: Run) {
    const q = unproject(d.pixel, this.s.state);
    return Math.max(0, dot(d.plan.axis, { x: q.x - d.start.x, y: q.y - d.start.y }));
  }
  private compute(d: Run, preview = false) {
    const raw = this.distance(d);
    const { scrollX, scrollY, width, height } = this.s.state;
    const w = width / d.zoom,
      h = height / d.zoom;
    // Include items entering or leaving the viewport, including paths with
    // negative point coordinates and off-centre rotation pivots.
    const visible = (e: any, dx: number, dy: number) => {
      const x = e.x + scrollX,
        y = e.y + scrollY,
        r = (e.width + e.height) * 2 + 16;
      return (
        (x >= -r && x <= w + r && y >= -r && y <= h + r) ||
        (x + dx >= -r && x + dx <= w + r && y + dy >= -r && y + dy <= h + r)
      );
    };
    const r = d.plan.preview(raw * d.zoom < 2 ? 0 : raw, preview ? visible : undefined);
    d.distance = r.distance;
    d.changes = r.changes;
    d.dirty = false;
  }
  up(e: PointerEvent) {
    const d = this.run,
      s = this.s;
    if (!d || d.id !== e.pointerId) return false;
    consume(e);
    d.pixel = s.pixel(e);
    if (
      s.readOnly ||
      s.api.isDestroyed ||
      s.api !== s.view.excalidrawAPI ||
      !this.matches(d, s.scene.all())
    ) {
      s.reset();
      new Notice("The drawing changed. Insert space again.");
      return true;
    }
    try {
      this.compute(d);
      const problem = d.plan.issue;
      s.reset();
      if (d.distance <= 0) return true;
      if (problem) {
        const el = problem.element;
        new Notice(problem.message, 4200);
        if (el) {
          if (isBox(el)) s.select(el.id);
          this.blocker = el;
          const r = project({ x: el.x + el.width / 2, y: el.y + el.height / 2 }, s.state);
          if (r.x < 0 || r.x > s.layer.clientWidth || r.y < 0 || r.y > s.layer.clientHeight) {
            s.api.setViewport?.({
              target: el.id,
              fit: "scale-down",
              animation: false,
              offsets: { ui: true },
            });
          }
          this.timeout = s.win.setTimeout(() => {
            this.blocker = undefined;
            s.refresh();
          }, 3500);
          s.refresh();
        }
        return true;
      }
      // Omit side-resize/capture options. This operation never repartitions ink.
      if (d.changes.length) s.scene.commit(d.changes, "IMMEDIATELY");
    } catch (err) {
      s.reset();
      console.warn("Study Templates insertion failed", err);
      new Notice("Could not complete insertion. Please check the drawing.");
    }
    return true;
  }
  private autoScroll(d: Run) {
    if (d.plan.issue || this.distance(d) * d.zoom < 6) return false;
    const s = this.s,
      r = d.pixel;
    const speed = (p: number, extent: number) =>
      Math.max(-1, Math.min(0, (p - 48) / 48)) + Math.max(0, Math.min(1, (p - extent + 48) / 48));
    // Follow the insertion axis. Starting a vertical drag near the left or
    // right edge of the drawing should not scroll it sideways.
    const axis = d.plan.axis;
    const velocity = speed(r.x, s.layer.clientWidth) * axis.x + speed(r.y, s.layer.clientHeight) * axis.y;
    const dx = axis.x * velocity,
      dy = axis.y * velocity;
    if (dx === 0 && dy === 0) {
      d.lastTime = 0;
      return false;
    }
    const now = s.win.performance.now(),
      multiplier = (Math.min(40, d.lastTime ? now - d.lastTime : 16) * 0.58) / d.zoom;
    d.lastTime = now;
    s.api.updateScene({
      appState: { scrollX: s.state.scrollX - dx * multiplier, scrollY: s.state.scrollY - dy * multiplier },
      captureUpdate: "NEVER",
      forceFlushSync: true,
    });
    s.refresh();
    return true;
  }
  frame() {
    const d = this.run,
      s = this.s;
    if (!d) return;
    try {
      const scrolled = this.autoScroll(d);
      if (!scrolled && !d.dirty) return;
      this.compute(d, true);
      if (!d.changes.length || d.plan.issue) {
        s.preview = [];
        this.clearOverrides();
        return;
      }
      const overrides = new Map(),
        boxes = new Set<string>(),
        preview = [];
      const z = d.zoom,
        state = s.state;
      for (const e of d.changes) {
        if (isBox(e)) {
          boxes.add(e.id);
          overrides.set(e.id, { opacity: 0 });
          preview.push(e);
          continue;
        }
        const orig = d.byId.get(e.id);
        if (!orig) continue;
        overrides.set(e.id, {
          offset: { x: e.x - orig.x, y: e.y - orig.y },
          ...(e.type === "freedraw" ? { opacity: (e.opacity ?? 100) * 0.48 } : {}),
        });
        // Only paint a blue accent on visible objects. Native render offsets
        // preserve real text, pressure, images and arrows during the drag.
        const x = (e.x + state.scrollX) * z,
          y = (e.y + state.scrollY) * z,
          r = (e.width + e.height + 8) * z;
        if (x + r >= 0 && y + r >= 0 && x - r <= state.width && y - r <= state.height) preview.push(e);
      }
      for (const e of d.edges)
        if (boxes.has(e.customData?.studyBorder?.owner)) overrides.set(e.id, { opacity: 0 });
      s.preview = preview;
      this.overridden = true;
      s.api.setElementRenderOverrides?.(overrides);
    } catch (err) {
      s.reset();
      console.warn("Study Templates preview failed", err);
      new Notice("Space preview cancelled. The drawing is unchanged.");
    }
  }
  paint() {
    const d = this.run,
      s = this.s;
    if (!d && !this.blocker) return;
    const ctx = s.canvas.getContext("2d"),
      w = s.canvas.clientWidth,
      h = s.canvas.clientHeight,
      z = s.state.zoom.value;
    if (!ctx || !w || !h) return;
    ctx.save();
    const danger = d?.plan.issue?.element || this.blocker;
    if (d) {
      const a = project(d.plan.boundary, s.state),
        b = add(a, mul(d.plan.axis, d.distance * z)),
        t = mul(normal(d.plan.axis), Math.hypot(w, h) * 3);
      const line = (u: Point, v: Point) => {
        ctx.moveTo(u.x, u.y);
        ctx.lineTo(v.x, v.y);
      };
      const ink = danger ? "#ee7544" : s.state.theme === "dark" ? "#87baff" : "#356adb";
      const strip = (u: Point, v: Point, x: Point, y: Point) => {
        ctx.fillStyle = ink + "20";
        ctx.beginPath();
        for (const p of [u, v, y, x]) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        line(u, v);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        line(x, y);
        ctx.stroke();
      };
      const localCuts = [];
      if (!danger)
        for (const paper of s.preview) {
          const cut = d.plan.cuts.get(paper.id);
          if (cut === undefined) continue;
          const at = (x: number, y: number) => project(world(paper, { x, y }), s.state);
          const u = at(0, cut),
            v = at(paper.width, cut);
          if (
            [u, v].every((point) => Math.abs(dot(d.plan.axis, add(point, mul(a, -1)))) < 0.1) &&
            Math.cos(paper.angle) * d.plan.axis.y - Math.sin(paper.angle) * d.plan.axis.x > 0
          )
            continue;
          localCuts.push({ paper, u, v, x: at(0, cut + d.distance), y: at(paper.width, cut + d.distance) });
        }
      ctx.save();
      for (const { paper } of localCuts) {
        const start = project(world(paper, { x: 0, y: 0 }), s.state);
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.translate(start.x, start.y);
        ctx.rotate(paper.angle);
        ctx.rect(0, 0, paper.width * z, paper.height * z);
        ctx.rotate(-paper.angle);
        ctx.translate(-start.x, -start.y);
        ctx.clip("evenodd");
      }
      strip(add(a, t), add(a, mul(t, -1)), add(b, t), add(b, mul(t, -1)));
      ctx.restore();
      for (const { u, v, x, y } of localCuts) strip(u, v, x, y);
      const count = d.plan.step ? Math.round(d.distance / d.plan.step) : 0;
      const value = d.plan.step
        ? count + (count === 1 ? " line" : " lines")
        : Math.round(d.distance * 10) / 10 + " units";
      const adjusted = Math.abs(dot(d.plan.axis, add(d.plan.boundary, mul(d.start, -1)))) * z > 1;
      const note = this.note;
      note.textContent = d.plan.issue?.message || (adjusted ? "Row protected · " : "") + "+ " + value;
      note.classList.toggle("stp-warning", !!d.plan.issue);
      note.hidden = false;
      note.style.left = limit(d.pixel.x + 22, w - note.offsetWidth) + "px";
      note.style.top = limit(d.pixel.y - note.offsetHeight - 32, h - note.offsetHeight) + "px";
    }
    if (danger) {
      const p = project(danger, s.state);
      const pts = danger.points || [],
        x0 = pts.reduce((v, q) => Math.min(v, q[0]), 0),
        y0 = pts.reduce((v, q) => Math.min(v, q[1]), 0);
      const width = danger.width * z,
        height = danger.height * z;
      ctx.translate(p.x + x0 * z + width / 2, p.y + y0 * z + height / 2);
      ctx.rotate(danger.angle || 0);
      ctx.strokeStyle = "#f07843";
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(-width / 2 - 6, -height / 2 - 6, width + 12, height + 12);
    }
    ctx.restore();
  }
}
