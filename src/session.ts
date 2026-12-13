import { contains, transform, local } from "./geometry";
import { Scene, meta, patch, isBox, own, captureNew, copyPaper, toggleLink } from "./scene";
import { paint, coords, bounds, unproject } from "./render";
import { picker, settings } from "./panels";
declare const require: any;
const { setIcon, Notice } = require("obsidian");
type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number, max: number) => Math.max(8, Math.min(max - 8, v));
function at(el: HTMLElement, x: number, y: number) {
  el.style.left = x + "px";
  el.style.top = y + "px";
}
function label(el: HTMLElement, title: string, icon: string) {
  el.title = title;
  el.setAttribute("aria-label", title);
  if (icon) setIcon(el, icon);
}
function div(parent: HTMLElement, name: string) {
  const el = parent.ownerDocument.createElement("div");
  el.className = "stp-" + name;
  parent.appendChild(el);
  return el;
}
function button(parent: HTMLElement, title: string, icon: string, run: () => void) {
  const b = parent.ownerDocument.createElement("button");
  b.type = "button";
  b.className = "stp-tool";
  label(b, title, icon);
  b.onclick = (ev) => {
    ev.stopPropagation();
    run();
  };
  parent.appendChild(b);
  return b;
}

export class Session {
  file: any;
  scene: Scene;
  win: Window;
  layer: HTMLElement;
  canvas: HTMLCanvasElement;
  bar: HTMLElement;
  panel: HTMLElement;
  dock: HTMLElement;
  hint: HTMLElement;
  handles: HTMLElement;
  eye: HTMLElement;
  tools: Record<string, HTMLElement> = {};
  points: Record<string, HTMLElement> = {};
  boxes: any[] = [];
  selected = "";
  hover = "";
  hoverTimer = 0;
  preview: any[] = [];
  drag: any;
  armed: any;
  tap: any;
  last: Point;
  touches = new Set<number>();
  editVersion: number;
  panelType = "";
  lastTool = "";
  lastPaint = "";
  boxKey = "";
  frame = 0;
  autoFrame = 0;
  temporaryPen = false;
  // While a finger is choosing paper, let Excalidraw handle the gesture as pan/zoom.
  // This also avoids a stray dot before the first stylus contact of the session.
  protectTouch() {
    if (!this.state.penMode) {
      this.temporaryPen = true;
      this.api.updateScene({ appState: { penMode: true }, forceFlushSync: true, captureUpdate: "NEVER" });
    }
  }
  restoreTouch() {
    if (!this.temporaryPen || this.touches.size) return;
    this.temporaryPen = false;
    if (this.api === this.view.excalidrawAPI && !this.api.isDestroyed)
      this.api.updateScene({ appState: { penMode: false }, forceFlushSync: true, captureUpdate: "NEVER" });
  }
  known = new Set<string>();
  fresh = new Set<string>();
  disposers: (() => void)[] = [];
  constructor(
    public plugin: any,
    public view: any,
    public root: HTMLElement,
    public api: any,
    public ea: any,
  ) {
    this.file = view.file;
    this.scene = new Scene(view, api, ea);
    this.win = root.ownerDocument.defaultView;
    this.layer = div(root, "layer");
    this.canvas = root.ownerDocument.createElement("canvas");
    this.canvas.className = "stp-paper";
    this.layer.appendChild(this.canvas);
    this.handles = div(this.layer, "handles");
    for (const key of ["nw", "ne", "se", "sw", "n", "e", "s", "w", "rotate"]) {
      const h = button(
        this.handles,
        key === "rotate" ? "Rotate" : (key.length === 1 ? "Extend " : "Resize ") + key.toUpperCase(),
        key === "rotate" ? "rotate-cw" : "",
        () => {},
      );
      h.className = "stp-grip stp-" + (key === "rotate" ? "turn" : key.length === 1 ? "side" : "corner");
      h.dataset.grip = key;
      h.style.cursor = key === "rotate" ? "grab" : key + "-resize";
      this.points[key] = h;
    }
    this.bar = div(this.layer, "strip");
    const tool = (id: string, title: string, icon: string, fn: (b: any) => void) => {
      this.tools[id] = button(this.bar, title, icon, () => {
        const b = this.scene.get(this.selected || this.hover);
        if (!b) return;
        this.select(b.id);
        fn(b);
      });
    };
    tool("move", "Drag to move", "move", () => {});
    this.tools.move.dataset.grip = "move";
    tool("link", "Link contents", "link-2", (b) => {
      const next = toggleLink(b, this.scene.all(), this.boxes);
      this.scene.commit([next]);
      new Notice(
        meta(next).linked
          ? "Linked " + meta(next).ids.length + " items. New enclosed strokes will join automatically."
          : "Contents unlinked",
        2000,
      );
    });
    tool("settings", "Guide settings", "sliders-horizontal", (b) => this.edit(b));
    tool("eye", "Hide guides", "eye", (b) => this.scene.commit([patch(b, { visible: !meta(b).visible })]));
    tool("copy", "Duplicate template", "copy", (b) => {
      const copies = copyPaper(b, this.scene.all());
      this.scene.add(copies);
      this.select(copies[0].id);
    });
    tool("lock", "Lock position", "lock-open", (b) => {
      const positionLocked = !meta(b).positionLocked;
      this.scene.commit([{ ...patch(b, { positionLocked }), locked: positionLocked || meta(b).linked }]);
    });
    tool("more", "More actions", "ellipsis", (b) => this.more(b));
    this.dock = div(this.layer, "dock");
    button(this.dock, "Study templates", "panels-top-left", () => this.pick());
    this.eye = button(this.dock, "Hide all guides", "eye", () => this.plugin.toggle());
    this.hint = div(this.layer, "hintbar");
    this.hint.hidden = true;
    this.panel = div(this.layer, "popup");
    this.panel.hidden = true;
    this.bar.hidden = this.handles.hidden = true;
    const listen = (target: EventTarget, type: string, fn: any, capture = true) => {
      target.addEventListener(type, fn, capture);
      this.disposers.push(() => target.removeEventListener(type, fn, capture));
    };
    for (const type of [
      "pointerdown",
      "mousedown",
      "touchstart",
      "dblclick",
      "wheel",
      "click",
      "contextmenu",
    ]) {
      listen(this.layer, type, (e: Event) => e.stopPropagation(), false);
    }
    listen(root, "pointerdown", this.down);
    listen(this.win, "pointermove", this.move);
    listen(this.win, "pointerup", this.up);
    listen(this.win, "pointercancel", this.cancelPointer);
    listen(this.win, "blur", this.reset, false);
    listen(
      root,
      "keydown",
      (e: KeyboardEvent) => {
        if (e.key === "Escape" && (this.selected || this.armed || this.panelType || this.drag)) {
          this.reset();
          e.stopPropagation();
        }
      },
      false,
    );
    const observer = new (this.win as any).ResizeObserver(() => this.refresh());
    observer.observe(root);
    this.disposers.push(() => observer.disconnect());
    this.disposers.push(api.onChange(this.changed));
    if (api.onScrollChange) this.disposers.push(api.onScrollChange(() => this.refresh()));
    this.known = new Set(this.scene.all().map((e) => e.id));
    this.changed(this.scene.all(), api.getAppState());
    this.visibility();
  }
  destroy() {
    this.touches.clear();
    this.restoreTouch();
    this.disposers.forEach((f) => f?.());
    this.win.cancelAnimationFrame(this.frame);
    this.win.cancelAnimationFrame(this.autoFrame);
    this.win.clearTimeout(this.hoverTimer);
    this.ea.destroy();
    this.layer.remove();
  }
  get state() {
    return this.api.getAppState();
  }
  get readOnly() {
    return this.state.viewModeEnabled || this.view.file !== this.file;
  }
  changed = (elements: any[], s: any) => {
    if (this.view.file !== this.file) {
      this.layer.hidden = true;
      return;
    }
    if (s.isLoading) return;

    const boxes = elements.filter(isBox).map(own);
    const linking = boxes.some((b) => meta(b).linked);
    let newIds = false;
    if (linking) {
      for (const e of elements)
        if (!e.isDeleted && !this.known.has(e.id)) {
          newIds = true;
          if (!isBox(e)) this.fresh.add(e.id);
        }
    } else this.fresh.clear();
    if (elements.length !== this.known.size || newIds || linking !== this.boxes.some((b) => meta(b).linked))
      this.known = new Set(elements.map((e) => e.id));
    this.boxes = boxes;
    if (this.fresh.size && !s.newElement && !s.multiElement && !s.editingTextElement) this.scheduleCapture();
    const key = boxes.map((b) => b.id + ":" + b.versionNonce).join(",");
    const viewport = [s.scrollX, s.scrollY, s.zoom.value, s.theme, s.viewModeEnabled, s.width, s.height].join(
      "/",
    );
    if (s.viewModeEnabled && (this.selected || this.armed || this.panelType)) this.reset();
    else if (this.selected && !boxes.some((b) => b.id === this.selected)) this.select("");
    if (this.panelType === "edit" && this.editVersion !== this.scene.get(this.selected)?.versionNonce)
      this.close();
    if (key !== this.boxKey || viewport !== this.lastPaint) {
      this.boxKey = key;
      this.lastPaint = viewport;
      this.refresh();
    }
  };
  scheduleCapture() {
    if (this.autoFrame) return;
    this.autoFrame = this.win.requestAnimationFrame(() => {
      this.autoFrame = 0;
      const s = this.state;
      if (
        !this.fresh.size ||
        s.newElement ||
        s.multiElement ||
        s.editingTextElement ||
        s.isLoading ||
        this.readOnly
      )
        return;
      const changes = captureNew(this.scene.all(), this.scene.boxes(), this.fresh);
      this.fresh.clear();
      // Metadata follows the native stroke, without adding a second user undo step.
      this.scene.commit(changes, "NEVER");
    });
  }
  refresh = () => {
    if (!this.frame)
      this.frame = this.win.requestAnimationFrame(() => {
        this.frame = 0;
        this.render();
      });
  };
  render() {
    const s = this.state;
    const read = this.readOnly;
    this.dock.hidden = read || !!this.armed;
    const id = read ? "" : this.selected || this.hover;
    const b = id && (this.preview.find((e) => e.id === id) || this.boxes.find((e) => e.id === id));
    const w = this.layer.clientWidth,
      h = this.layer.clientHeight;
    this.bar.hidden = !b || !!this.panelType || !!this.drag || !!this.armed;
    this.handles.hidden =
      !b || !this.selected || !!meta(b)?.positionLocked || !!this.panelType || !!this.armed;
    paint(this.canvas, s, this.boxes, id, this.preview, this.plugin.hidden);
    if (this.panelType) {
      this.panel.style.maxHeight = Math.max(80, h - 24) + "px";
      const right = !b || projectCenter(b, s) < w / 2;
      at(this.panel, right ? Math.max(8, w - this.panel.offsetWidth - 12) : 12, 12);
    }
    if (!b) return;
    const points = coords(b, s),
      g = meta(b);
    const rect = bounds([points.nw, points.ne, points.sw, points.se]);
    if (!this.handles.hidden)
      for (const [k, el] of Object.entries(this.points)) {
        at(el, points[k].x, points[k].y);
        el.hidden = k.length === 1 && (k === "n" || k === "s" ? b.width : b.height) * s.zoom.value < 80;
      }
    if (this.bar.hidden) return;
    this.tools.move.hidden = !!g.positionLocked;
    const tag = [g.linked, g.visible, g.positionLocked, g.ids.length].join("-");
    if (tag !== this.lastTool) {
      this.lastTool = tag;
      label(
        this.tools.link,
        g.linked ? "Unlink contents (" + g.ids.length + ")" : "Link contents",
        g.linked ? "link-2" : "unlink-2",
      );
      this.tools.link.setAttribute("aria-pressed", String(g.linked));
      label(this.tools.eye, g.visible ? "Hide guides" : "Show guides", g.visible ? "eye" : "eye-off");
      label(
        this.tools.lock,
        g.positionLocked ? "Unlock position" : "Lock position",
        g.positionLocked ? "lock" : "lock-open",
      );
      this.tools.lock.setAttribute("aria-pressed", String(!!g.positionLocked));
    }
    this.bar.classList.toggle("stp-wide", h < 350);
    const bw = this.bar.offsetWidth,
      bh = this.bar.offsetHeight;
    let x = rect.x + rect.width + 21;
    if (x + bw > w - 8) x = rect.x - 21 - bw;
    if (x < 8) x = w - bw - 12;
    at(this.bar, clamp(x, w - bw), clamp(rect.y + rect.height / 2 - bh / 2, h - bh));
  }
  visibility() {
    label(
      this.eye,
      this.plugin.hidden ? "Show all guides" : "Hide all guides",
      this.plugin.hidden ? "eye-off" : "eye",
    );
    this.reset();
  }
  close = () => {
    this.panelType = "";
    this.panel.hidden = true;
    this.panel.replaceChildren();
    this.preview = [];
    this.refresh();
  };
  select(id: string) {
    this.close();
    this.hover = "";
    this.selected = id;
    this.win.clearTimeout(this.hoverTimer);
    this.refresh();
  }
  reset = () => {
    this.disarm();
    this.drag = null;
    this.tap = null;
    this.touches.clear();
    this.restoreTouch();
    this.select("");
  };
  disarm() {
    this.armed = null;
    this.hint.hidden = true;
    this.hint.replaceChildren();
    this.layer.classList.remove("stp-placing");
  }
  pick() {
    if (this.readOnly) return;
    const opened = this.panelType === "pick";
    this.reset();
    if (opened) return;
    this.panel.hidden = false;
    this.panelType = "pick";
    picker(
      this.panel,
      this.plugin.prefs,
      (item) => {
        this.close();
        this.armed = item;
        if (!this.state.penMode) this.layer.classList.add("stp-placing");
        this.hint.hidden = false;
        this.hint.textContent = "Drag to draw · " + item.name;
        button(this.hint, "Cancel placement", "x", this.reset);
      },
      this.plugin.save,
      this.close,
    );
    this.refresh();
  }
  edit(b: any) {
    this.panel.hidden = false;
    this.panelType = "edit";
    this.editVersion = b.versionNonce;
    const apply = (next: any, commit: boolean) => {
      const current = this.scene.get(b.id);
      if (!current) return this.close();
      const { strokeWidth, strokeColor, strokeStyle } = next;
      const g = meta(current);
      const result = patch(
        { ...current, strokeWidth, strokeColor, strokeStyle },
        { ...meta(next), ids: g.ids, owner: current.id, linked: g.linked, positionLocked: g.positionLocked },
      );
      this.preview = commit ? [] : [result];
      if (commit) {
        this.scene.commit([result]);
        this.editVersion = this.scene.get(b.id)?.versionNonce;
      }
      this.refresh();
    };
    settings(
      this.panel,
      b,
      this.plugin.prefs,
      (n) => apply(n, false),
      (n) => apply(n, true),
      this.plugin.save,
      this.close,
    );
    this.refresh();
  }
  more(b: any) {
    this.panel.hidden = false;
    this.panelType = "more";
    const menu = div(this.panel, "menu");
    const action = (name: string, icon: string, fn: () => void) => {
      const el = button(menu, name, icon, fn);
      el.appendChild(el.ownerDocument.createTextNode(name));
    };
    action("Done", "check", () => this.select(""));
    action("Reset rotation", "rotate-ccw", () => {
      this.close();
      const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      this.scene.commit(
        transform(
          b,
          "rotate",
          { x: c.x + Math.cos(b.angle), y: c.y + Math.sin(b.angle) },
          { x: c.x + 1, y: c.y },
          this.scene.all(),
        ),
      );
    });
    if (meta(b).positionLocked) menu.lastElementChild.remove();
    action("Remove box, keep contents", "trash-2", () => {
      this.reset();
      this.scene.commit([{ ...b, isDeleted: true }]);
    });
    this.refresh();
  }

  pixel = (e: PointerEvent) => {
    const r = this.layer.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  hit(p: Point) {
    return this.boxes
      .filter((b) => contains(b, p))
      .sort((a, b) => a.width * a.height - b.width * b.height)[0];
  }
  selectAtPointer() {
    if (this.last && !this.readOnly) this.select(this.hit(this.last)?.id || "");
  }
  down = (e: PointerEvent) => {
    if (this.readOnly || e.button !== 0) return;
    const target = e.target as HTMLElement;
    const grip = target.closest<HTMLElement>("[data-grip]")?.dataset.grip;
    if (!grip && this.layer.contains(target) && !target.classList.contains("stp-placing")) return;
    if (!grip && !target.closest(".excalidraw__canvas") && target !== this.layer) return;
    if (e.pointerType === "touch") {
      if (this.drag?.pen) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      this.touches.add(e.pointerId);
      if (this.touches.size > 1 || !e.isPrimary) {
        this.tap = null;
        if (this.drag && !this.drag.pen) {
          this.drag = null;
          this.preview = [];
          this.refresh();
        }
        return;
      }
    }
    if (this.drag) return;
    const pixel = this.pixel(e),
      start = unproject(pixel, this.state);
    const b = this.hit(start);
    const handleBox = grip && this.scene.get(this.selected || this.hover);
    const selection = this.state.activeTool.type === "selection";
    const rel = b && local(b, start);
    const border = b && Math.min(rel.x, rel.y, b.width - rel.x, b.height - rel.y) * this.state.zoom.value < 9;
    const edge = e.pointerType === "mouse" && selection && border && !meta(b).positionLocked;
    const box = grip ? handleBox : edge ? b : null;
    if (this.armed && e.pointerType === "touch" && this.state.penMode) return;
    if (this.armed || (box && !meta(box).positionLocked)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.select(box?.id || "");
      this.drag = {
        id: e.pointerId,
        pen: e.pointerType === "pen",
        start,
        box,
        handle: grip || "move",
        all: this.scene.all(),
        pixel,
      };
      try {
        this.layer.setPointerCapture(e.pointerId);
      } catch {}
      return;
    }
    if (this.panelType) this.close();
    if (e.pointerType === "pen" || (e.pointerType === "mouse" && !selection)) {
      this.select("");
      return;
    }
    if (b && e.pointerType === "touch") this.protectTouch();
    this.tap = { pixel, id: e.pointerId, time: e.timeStamp, box: b?.id || "" };
    if (!b) this.select("");
  };
  move = (e: PointerEvent) => {
    if (this.drag && e.pointerId === this.drag.id) {
      e.stopImmediatePropagation();
      e.preventDefault();
      this.dragTo(this.pixel(e));
      return;
    }
    if (this.tap?.id === e.pointerId && distance(this.tap.pixel, this.pixel(e)) > 7) this.tap = null;
    if (
      this.drag ||
      this.armed ||
      this.panelType ||
      e.buttons ||
      e.pointerType === "touch" ||
      this.readOnly ||
      !this.boxes.length
    )
      return;
    const target = e.target as HTMLElement;
    if (!this.root.contains(target) || !target.closest?.(".excalidraw__canvas")) {
      if (this.hover && this.bar.contains(target)) this.win.clearTimeout(this.hoverTimer);
      return;
    }
    this.last = unproject(this.pixel(e), this.state);
    if (this.selected) return;
    const id = this.hit(this.last)?.id || "";
    if (id) {
      this.win.clearTimeout(this.hoverTimer);
      if (this.hover !== id) {
        this.hover = id;
        this.refresh();
      }
    } else if (this.hover) {
      this.win.clearTimeout(this.hoverTimer);
      this.hoverTimer = this.win.setTimeout(() => {
        this.hover = "";
        this.refresh();
      }, 380);
    }
  };
  dragTo(pixel: Point) {
    const d = this.drag;
    const p = unproject(pixel, this.state);
    if (this.armed) {
      const width = Math.abs(d.start.x - p.x),
        height = Math.abs(d.start.y - p.y);
      const g = {
        ...this.armed.g,
        linked: false,
        ids: [],
        positionLocked: false,
        baseW: width / this.armed.g.scale,
        baseH: height / this.armed.g.scale,
      };
      this.preview = [
        {
          x: Math.min(d.start.x, p.x),
          y: Math.min(d.start.y, p.y),
          width,
          height,
          angle: 0,
          ...this.armed.border,
          customData: { studyTemplate: g },
        },
      ];
    } else if (d.box) this.preview = transform(d.box, d.handle, d.start, p, d.all);
    this.refresh();
  }
  up = (e: PointerEvent) => {
    this.touches.delete(e.pointerId);
    if (this.drag?.id === e.pointerId) {
      e.stopImmediatePropagation();
      e.preventDefault();
      const d = this.drag,
        p = this.pixel(e);
      this.dragTo(p);
      const result = this.preview;
      this.preview = [];
      this.drag = null;
      if (this.armed) {
        if (result[0].width >= 16 && result[0].height >= 16) {
          const id = this.armed.id;
          this.scene.create(result[0]);
          this.plugin.prefs.recent = [id, ...this.plugin.prefs.recent.filter((i) => i !== id)].slice(0, 6);
          this.plugin.save();
          this.disarm();
        }
      } else if (distance(p, d.pixel) > 1) {
        const live = new Map(this.scene.all().map((e) => [e.id, e.versionNonce]));
        if (result.every((e) => live.get(e.id) === e.versionNonce)) this.scene.commit(result);
        else new Notice("The drawing changed during the gesture. Please try again.");
      }
      this.refresh();
      return;
    }
    if (this.temporaryPen) this.win.requestAnimationFrame(() => this.restoreTouch());
    if (this.tap?.id === e.pointerId) {
      const t = this.tap;
      this.tap = null;
      if (e.timeStamp - t.time < 500 && distance(t.pixel, this.pixel(e)) <= 7 && !this.touches.size) {
        this.select(t.box);
      }
    }
    if (this.fresh.size) this.scheduleCapture();
  };
  cancelPointer = (e: PointerEvent) => {
    this.touches.delete(e.pointerId);
    this.restoreTouch();
    if (this.tap?.id === e.pointerId) this.tap = null;
    if (this.drag?.id === e.pointerId) {
      this.drag = null;
      this.preview = [];
      this.refresh();
    }
  };
}
function projectCenter(b: any, s: any) {
  return (b.x + b.width / 2 + s.scrollX) * s.zoom.value;
}
