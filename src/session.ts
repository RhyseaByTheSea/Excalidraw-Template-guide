import { Dock, zoomPaper, tucked, showEditing, zoomInsets } from "./toolbar";
import { SpaceTool } from "./space";
import { Hold } from "./hold";
import { logical } from "./borders";
import { borderPanel } from "./border-panel";
import { fitBounds, topAt, layerMove } from "./layers";
import { Layout } from "./layout";
import { catalog } from "./patterns";
import { adjacent, blocked, center, surrounds } from "./spatial";
import { contains, local } from "./geometry";
import { Scene, meta, patch, isBox, own, captureNew } from "./scene";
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
  hold: Hold;
  toolbar: Dock;
  space: SpaceTool;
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
  masked = "";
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
    this.scene.beforeUpdate = (ids) => ids.forEach((id) => this.known.add(id));
    this.win = root.ownerDocument.defaultView;
    this.layer = div(root, "layer");
    this.hold = new Hold(
      root,
      api,
      () => this.plugin.prefs.holdDelay,
      (id) => {
        if (!this.readOnly && this.scene.get(id)) this.select(id);
      },
    );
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
    tool("zoom", "Zoom to template", "scan", (b) => zoomPaper(this, b));
    this.tools.zoom.classList.add("stp-zoom-toggle");
    tool("editPaper", "Show template controls", "square-pen", () => showEditing(this));
    this.tools.editPaper.classList.add("stp-zoom-edit");
    tool("adjacent", "Add adjacent box", "panel-right-open", (b) => this.directions(b));
    tool("title", "Title line", "heading-1", (b) =>
      this.scene.commit([patch(b, { titleEnabled: !meta(b).titleEnabled })]),
    );
    tool("link", "Link contents", "link-2", (b) => {
      const layout = new Layout(this.scene.all());
      layout.toggleContents(b.id);
      const next = layout.get(b.id);
      this.scene.commit(
        layout.changes,
        "IMMEDIATELY",
        [],
        meta(next).linked ? { targets: [b.id], split: this.plugin.prefs.splitInk } : {},
      );
      new Notice(
        meta(next).linked
          ? "Link contents is on. New strokes follow the front template."
          : "Contents unlinked",
        2000,
      );
    });
    tool("family", "Link boxes", "combine", (b) => this.startLink(b));
    tool("parent", "Select parent", "corner-left-up", (b) => this.select(meta(b).parent));
    tool("border", "Border style", "palette", (b) => this.borders(b));
    tool("settings", "Guide settings", "sliders-horizontal", (b) => this.edit(b));
    tool("eye", "Hide guides", "eye", (b) => this.scene.commit([patch(b, { visible: !meta(b).visible })]));
    tool("copy", "Duplicate template", "copy", (b) => {
      this.duplicateBox(b, false);
    });
    tool("lock", "Lock position", "lock-open", (b) => {
      const positionLocked = !meta(b).positionLocked;
      const l = new Layout(this.scene.all());
      l.set(b.id, { positionLocked });
      this.scene.commit(l.changes);
    });
    tool("more", "More actions", "ellipsis", (b) => this.more(b));
    this.tools.border.classList.add("stp-border-button");
    this.dock = div(this.layer, "dock");
    const launcher = button(this.dock, "Open template toolbar", "panels-top-left", () =>
      this.toolbar.expand(),
    );
    const grip = button(this.dock, "Drag toolbar", "grip-vertical", () => this.toolbar.collapse());
    grip.title = "Drag to move · Tap to collapse";
    const create = button(this.dock, "Study templates", "panels-top-left", () => this.pick());
    this.space = new SpaceTool(this);
    this.toolbar = new Dock(this, grip, create, launcher);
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
        if (
          e.key === "Escape" &&
          (this.selected || this.armed || this.panelType || this.drag || !this.toolbar.collapsed)
        ) {
          this.reset();
          e.stopPropagation();
        }
      },
      false,
    );
    listen(this.win, "keydown", (e: KeyboardEvent) => {
      if (e.key === "Escape" && this.space.engaged) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.reset();
      }
    });
    // WebKit/Chromium can retarget a synthetic touch click to the newly
    // revealed strip after a canvas tap. Require a fresh press on controls.
    let fromCanvas = false;
    listen(this.win, "pointerdown", (e: PointerEvent) => {
      fromCanvas =
        e.pointerType !== "mouse" &&
        (e.target === this.layer || !!(e.target as HTMLElement).closest?.(".excalidraw__canvas"));
      this.space.contact(e);
    });
    listen(this.layer, "click", (e: MouseEvent) => {
      if (fromCanvas && e.detail > 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    });
    listen(this.layer, "lostpointercapture", (e: PointerEvent) => this.space.cancelPointer(e));
    listen(this.win, "pagehide", () => {
      this.space.reset();
      this.toolbar.collapse();
      this.flush();
    });
    listen(this.root.ownerDocument, "visibilitychange", () => {
      if (this.root.ownerDocument.hidden) {
        this.space.reset();
        this.toolbar.collapse();
      }
      this.flush();
    });
    const observer = new (this.win as any).ResizeObserver(() => this.refresh());
    observer.observe(root);
    this.disposers.push(() => observer.disconnect());
    this.disposers.push(api.onChange(this.changed));
    if (api.onScrollChange) this.disposers.push(api.onScrollChange(() => this.refresh()));
    this.known = new Set(this.api.getSceneElementsIncludingDeleted().map((e) => e.id));
    this.changed(this.scene.all(), api.getAppState());
    this.visibility();
  }
  destroy() {
    this.space.destroy();
    this.toolbar.destroy();
    this.touches.clear();
    if (this.masked && !this.api.isDestroyed) this.api.setElementRenderOverrides?.(new Map());
    this.restoreTouch();
    this.disposers.forEach((f) => f?.());
    this.win.cancelAnimationFrame(this.frame);
    this.autoFrame = 0;
    this.win.clearTimeout(this.hoverTimer);
    this.hold.destroy();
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
      this.space.reset();
      this.layer.hidden = true;
      return;
    }
    this.space.changed(elements, s);
    if (s.isLoading) return;

    const boxes = elements.filter(isBox).map(own);
    const linking = boxes.some((b) => meta(b).linked);
    for (const e of elements)
      if (!e.isDeleted && !this.known.has(e.id)) {
        this.known.add(e.id);
        if (linking && !isBox(e) && !e.customData?.studyBorder) this.fresh.add(e.id);
      }
    if (!linking) this.fresh.clear();
    this.boxes = boxes;
    if (this.fresh.size && !s.newElement && !s.multiElement && !s.editingTextElement) this.scheduleCapture();
    const key =
      (this.selected ? elements.length + "#" : "") + boxes.map((b) => b.id + ":" + b.versionNonce).join(",");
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
    this.autoFrame = 1;
    // The editor appends the final pressure sample during pointer-up.
    // Flush after it completes but before the next input task.
    queueMicrotask(() => {
      if (this.autoFrame) {
        this.autoFrame = 0;
        this.flush();
      }
    });
  }
  flush() {
    if (!this.fresh.size || this.readOnly || this.api.isDestroyed || this.api !== this.view.excalidrawAPI)
      return;
    const s = this.state;
    if (s.newElement || s.multiElement || s.editingTextElement || s.isLoading) return;
    const fresh = this.fresh;
    this.fresh = new Set();
    const current = this.scene.all();
    const changes = captureNew(current, this.scene.boxes(), fresh);
    this.scene.commit(changes, "NEVER", [], { fresh, split: this.plugin.prefs.splitInk });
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
    this.dock.hidden = read || !!this.armed || !!this.linkFrom;
    this.space.frame();
    const id = read || this.space.engaged ? "" : this.selected || this.hover;
    const b = id && (this.preview.find((e) => e.id === id) || this.boxes.find((e) => e.id === id));
    const w = this.layer.clientWidth,
      h = this.layer.clientHeight;
    this.bar.hidden = !!this.linkFrom || !b || !!this.panelType || !!this.drag || !!this.armed;
    const compact = tucked(this);
    this.bar.classList.toggle("stp-zoomed", compact);
    this.handles.hidden =
      compact ||
      !!this.linkFrom ||
      !b ||
      !this.selected ||
      !!meta(b)?.positionLocked ||
      !!this.panelType ||
      !!this.armed;
    this.toolbar.position();
    this.space.position();
    const editing = this.panelType === "borders" || this.panelType === "edit";
    const mask = editing ? this.preview.map((e) => e.id).join(",") : "";
    if (mask !== this.masked && this.api.setElementRenderOverrides) {
      this.masked = mask;
      const affected = new Set(mask ? this.preview.map((e) => e.id) : []);
      const overrides = new Map();
      for (const e of this.scene.all())
        if (affected.has(e.id) || affected.has(e.customData?.studyBorder?.owner))
          overrides.set(e.id, { opacity: 0 });
      this.api.setElementRenderOverrides(overrides);
    }
    paint(
      this.canvas,
      s,
      this.boxes,
      compact ? "" : id,
      this.preview,
      this.plugin.hidden,
      this.drag?.snap?.line,
      this.space.drawing,
    );
    this.space.paint();
    if (this.panelType) {
      this.panel.style.maxHeight = Math.max(80, h - 24) + "px";
      const right = !b || projectCenter(this.panelType === "adjacent" ? this.preview[0] : b, s) < w / 2;
      at(this.panel, right ? Math.max(8, w - this.panel.offsetWidth - 12) : 12, 12);
    }
    if (!b) return;
    if (compact) {
      if (!this.bar.hidden) {
        // Overlay the controls in the usable corner. Neither the full edit
        // palette nor its collapsed form consumes any camera fitting space.
        const inset = zoomInsets(this.api);
        at(
          this.bar,
          clamp(w - inset.right - this.bar.offsetWidth, w - this.bar.offsetWidth),
          clamp(inset.top, h - this.bar.offsetHeight),
        );
        this.toolbar.position();
      }
      return;
    }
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
    this.tools.title.setAttribute("aria-pressed", String(!!g.titleEnabled));
    this.tools.title.title = g.titleEnabled ? "Hide title line" : "Show title line";
    this.tools.border.style.setProperty("--stp-border", logical(b).strokeColor);
    this.tools.parent.hidden = !g.parent || !this.boxes.some((e) => e.id === g.parent);
    this.tools.family.setAttribute("aria-pressed", String(!!g.peers?.length));
    const liveIds = new Set(this.scene.all().map((e) => e.id));
    const num = g.ids.filter((id) => liveIds.has(id)).length;
    const tag = [g.linked, g.visible, g.positionLocked, num].join("-");
    if (tag !== this.lastTool) {
      this.lastTool = tag;
      label(
        this.tools.link,
        g.linked ? "Unlink contents (" + num + ")" : "Link contents",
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
    this.bar.classList.toggle("stp-wide", h < 480);
    const bw = this.bar.offsetWidth,
      bh = this.bar.offsetHeight;
    let x = rect.x + rect.width + 21;
    if (x + bw > w - 8) x = rect.x - 21 - bw;
    if (x < 8) x = Math.min(w - bw - 12, rect.x + rect.width - bw - 28);
    at(this.bar, clamp(x, w - bw), clamp(rect.y + rect.height / 2 - bh / 2, h - bh));
    this.toolbar.position();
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
    if (this.panelType === "pick") this.toolbar.collapse();
    this.panelType = "";
    this.panel.hidden = true;
    this.panel.replaceChildren();
    this.preview = [];
    this.refresh();
  };
  select(id: string) {
    if (this.linkFrom) {
      this.linkFrom = "";
      this.hint.hidden = true;
      this.hint.replaceChildren();
    }
    this.close();
    this.hover = "";
    this.selected = id;
    this.win.clearTimeout(this.hoverTimer);
    this.refresh();
  }
  private clearMode(selected: string) {
    this.space.reset();
    this.hold?.cancel();
    this.disarm();
    this.drag = null;
    this.tap = null;
    this.touches.clear();
    this.restoreTouch();
    this.select(selected);
  }
  prepareInsertion() {
    this.clearMode(this.selected);
    this.toolbar.expand();
  }
  reset = () => {
    this.clearMode("");
    this.toolbar.collapse();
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
    if (opened) return this.reset();
    this.clearMode("");
    this.toolbar.expand();
    this.panel.hidden = false;
    this.panelType = "pick";
    picker(
      this.panel,
      this.plugin.prefs,
      (item) => {
        this.armed = item;
        this.close();
        if (!this.state.penMode) this.layer.classList.add("stp-placing");
        this.hint.hidden = false;
        this.hint.textContent = "Drag to draw · " + item.name;
        button(this.hint, "Cancel placement", "x", this.reset);
      },
      this.plugin.save,
      this.close,
      undefined,
      undefined,
      (item) => {
        const offsets = this.api.getViewportOffsets?.() || {};
        // The floating editor controls can overlap the bottom corners even
        // when the reported viewport has a smaller inset.
        const bounds = fitBounds(
          this.state,
          { ...offsets, bottom: Math.max(offsets.bottom || 0, 62) },
          this.layer.clientWidth,
          this.layer.clientHeight,
        );
        if (!bounds) {
          new Notice("Zoom out or expand the drawing pane first.");
          return;
        }
        this.close();
        this.addPaper(this.makeDraft(bounds, item), item.id, undefined, true);
      },
    );
    this.refresh();
  }
  borders(b: any) {
    this.panel.hidden = false;
    this.panelType = "borders";
    const family = new Layout(this.scene.all()).family(b.id);
    const apply = (boxes: any[], commit = false) => {
      const merged = boxes.map((e) => {
        const current = this.scene.get(e.id);
        if (!current) return null;
        const { strokeColor, strokeStyle, strokeWidth } = e;
        const { showInternal, borderInk, edgeInk } = meta(e);
        return patch(
          { ...current, strokeColor, strokeStyle, strokeWidth },
          { showInternal, borderInk, edgeInk },
        );
      });
      if (merged.some((e) => !e)) return this.close();
      this.preview = commit ? [] : merged;
      if (commit) this.scene.commit(merged);
      this.refresh();
    };
    borderPanel(
      this.panel,
      b,
      family,
      this.plugin.prefs,
      (x) => apply(x),
      (x) => apply(x, true),
      this.plugin.save,
      this.close,
    );
    this.refresh();
  }
  layers(b: any) {
    if (!b) return this.reset();
    this.select(b.id);
    this.panel.hidden = false;
    this.panelType = "layers";
    const menu = div(this.panel, "sheet"),
      title = div(menu, "heading");
    div(title, "title").textContent = "Template layers";
    button(title, "Close", "x", this.close);
    const controls = div(menu, "order");
    const all = this.scene.boxes();
    const commands: [number, string, string][] = [
      [Infinity, "Bring to front", "chevrons-up"],
      [1, "Bring forward", "chevron-up"],
      [-1, "Send backward", "chevron-down"],
      [-Infinity, "Send to back", "chevrons-down"],
    ];
    for (const [step, name, icon] of commands) {
      const control = button(controls, name, icon, () => {
        const order = layerMove(this.scene.boxes(), b.id, step);
        const current = this.scene.get(b.id);
        if (!order || !current) return this.close();
        this.scene.commit([current], "IMMEDIATELY", [], {
          order,
          targets: [b.id],
          split: this.plugin.prefs.splitInk,
        });
        this.layers(this.scene.get(b.id));
      });
      control.disabled = !layerMove(all, b.id, step);
      control.appendChild(control.ownerDocument.createTextNode(name));
    }
    const list = div(menu, "scroll");
    div(list, "subheading").textContent = "Front to back";
    for (const [index, e] of all.reverse().entries()) {
      const g = meta(e),
        pattern = catalog.find((t) => t.id === g.pattern);
      const name =
        index + 1 + " · " + pattern.name + " · " + Math.round(e.width) + " × " + Math.round(e.height);
      const row = button(list, name, "layers", () => this.layers(this.scene.get(e.id)));
      row.classList.add("stp-order-item");
      row.setAttribute("aria-pressed", String(e.id === b.id));
      row.appendChild(row.ownerDocument.createTextNode(name));
    }
    div(list, "hint").textContent = "The front template owns the ink. Reordering keeps handwriting in place.";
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
        {
          ...meta(next),
          edgeInk: undefined,
          ids: g.ids,
          owner: current.id,
          linked: g.linked,
          positionLocked: g.positionLocked,
        },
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
      { ...b, ...logical(b) },
      this.plugin.prefs,
      (n) => apply(n, false),
      (n) => apply(n, true),
      this.plugin.save,
      this.close,
      () => this.directions(this.scene.get(b.id)),
    );
    this.refresh();
  }
  get tolerance() {
    return this.plugin.prefs.sensitivity / this.state.zoom.value;
  }
  linkFrom = "";
  startLink(b: any) {
    this.close();
    this.linkFrom = b.id;
    this.hint.hidden = false;
    this.hint.textContent = "Tap another template to link";
    button(this.hint, "Cancel linking", "x", this.reset);
    this.refresh();
  }
  linkTo(target: string) {
    const source = this.linkFrom;
    const layout = new Layout(this.scene.all());
    if (!target || !layout.connect(source, target)) {
      new Notice("Choose another paper. Direct links and parent–child links cannot be repeated.", 2500);
      return;
    }
    this.scene.commit(layout.changes);
    this.select(source);
  }
  warnLock(b: any) {
    this.select(b.id);
    new Notice(
      "Position locked on " +
        catalog.find((c) => c.id === meta(b).pattern)?.name +
        ". Select the padlock to unlock it.",
    );
  }
  makeDraft(bounds: any, item: any) {
    const { width, height } = bounds;
    const g = {
      ...item.g,
      linked: this.plugin.prefs.linkOnCreate,
      ids: [],
      parent: null,
      peers: [],
      apart: [],
      owner: null,
      positionLocked: false,
      baseW: width / item.g.scale,
      baseH: height / item.g.scale,
    };
    delete g.edgeInk;
    g.expansionRegions = [];
    g.titleEnabled ??= true;
    return { ...bounds, ...item.border, type: "rectangle", customData: { studyTemplate: g } };
  }
  addPaper(preview: any, itemId: string, target?: string, back = false) {
    const layout = new Layout(this.scene.all());
    const b = this.scene.make(preview);
    // Keep existing nested children accessible when drawing an outer border.
    const enclosed = this.scene.boxes().find((e) => surrounds(b, e));
    const order = back ? { id: b.id, back: true } : enclosed ? { id: b.id, before: enclosed.id } : undefined;
    const next = layout.insert(b, target);
    this.scene.commit(
      layout.changes.filter((e) => e.id !== b.id),
      "IMMEDIATELY",
      [next],
      { order, targets: [b.id], split: this.plugin.prefs.splitInk },
    );
    this.plugin.prefs.recent = [itemId, ...this.plugin.prefs.recent.filter((i) => i !== itemId)].slice(0, 6);
    this.plugin.save();
    return b.id;
  }
  directions(b: any) {
    this.close();
    this.panel.hidden = false;
    this.panelType = "directions";
    const panel = div(this.panel, "sheet");
    const heading = div(panel, "heading");
    div(heading, "title").textContent = "Add adjacent box";
    button(heading, "Close", "x", this.close);
    const grid = div(panel, "compass");
    const center = div(grid, "middle");
    center.textContent = "Current";
    center.style.gridArea = "2 / 2";
    for (const [side, name, area] of [
      ["n", "Up", "1 / 2"],
      ["w", "Left", "2 / 1"],
      ["e", "Right", "2 / 3"],
      ["s", "Down", "3 / 2"],
    ]) {
      const slot = adjacent(b, side);
      const full = blocked(b, slot, this.boxes);
      const el = button(grid, full ? name + " blocked" : name, "arrow-" + name.toLowerCase(), () =>
        this.chooseAdjacent(b, side),
      );
      el.disabled = full;
      el.style.gridArea = area;
      el.appendChild(el.ownerDocument.createTextNode(full ? "Blocked" : name));
    }
    this.refresh();
  }
  chooseAdjacent(b: any, side: string) {
    const { strokeColor, strokeStyle, strokeWidth } = logical(b);
    const g = meta(b),
      slot = adjacent(b, side);
    const current = {
      name: "Match " + catalog.find((t) => t.id === g.pattern)?.name,
      id: g.pattern,
      g,
      border: { strokeColor, strokeWidth, strokeStyle },
    };
    const show = (item: any) => {
      this.preview = [this.makeDraft(slot, item)];
      this.refresh();
    };
    this.panelType = "adjacent";
    show(current);
    picker(
      this.panel,
      this.plugin.prefs,
      (item) => {
        const source = this.scene.get(b.id);
        if (!source || source.versionNonce !== b.versionNonce || blocked(source, slot, this.scene.boxes())) {
          new Notice("Placement changed or blocked. Choose the edge again.");
          this.close();
          return;
        }
        this.select(this.addPaper(this.makeDraft(slot, item), item.id, b.id));
      },
      this.plugin.save,
      this.close,
      current,
      show,
    );
  }
  duplicateBox(b: any, whole: boolean) {
    let selected = "";
    const copies = new Layout(this.scene.all()).duplicate(b.id, whole, (id) => (selected = id));
    this.scene.add(copies);
    this.select(selected);
  }
  more(b: any) {
    this.panel.hidden = false;
    this.panelType = "more";
    const menu = div(this.panel, "menu");
    const action = (name: string, icon: string, fn: () => void) => {
      const el = button(menu, name, icon, fn);
      el.appendChild(el.ownerDocument.createTextNode(name));
    };
    action("Layers", "layers", () => this.layers(b));
    action("Done", "check", () => this.select(""));
    action("Add adjacent box", "plus", () => this.directions(this.scene.get(b.id)));
    action("Link boxes", "combine", () => this.startLink(b));
    if (new Layout(this.boxes).family(b.id).length > 1) {
      for (const whole of [false, true])
        action(whole ? "Unlink entire family" : "Unlink box", "ungroup", () => {
          const layout = new Layout(this.scene.all());
          layout.unlink(b.id, whole, this.tolerance);
          this.scene.commit(layout.changes);
          this.select(b.id);
        });
      action("Duplicate family", "copy-plus", () => this.duplicateBox(b, true));
    }
    if (meta(b).parent) action("Select parent", "corner-left-up", () => this.select(meta(b).parent));
    if (!meta(b).positionLocked)
      action("Reset rotation", "rotate-ccw", () => {
        this.close();
        const current = this.scene.get(b.id);
        if (!current) return;
        const c = center(current);
        const layout = new Layout(this.scene.all());
        const locked = layout.transform(
          b.id,
          "rotate",
          { x: c.x + Math.cos(current.angle), y: c.y + Math.sin(current.angle) },
          { x: c.x + 1, y: c.y },
        );
        if (locked) return this.warnLock(locked);
        layout.reparent(b.id);
        this.scene.commit(layout.changes);
      });
    action("Remove box, keep contents", "trash-2", () => {
      const layout = new Layout(this.scene.all());
      if (!layout.get(b.id)) return this.reset();
      layout.remove(b.id);
      this.reset();
      this.scene.commit(layout.changes);
    });
    this.refresh();
  }

  pixel = (e: PointerEvent) => {
    const r = this.layer.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  hit(p: Point) {
    return topAt(this.boxes, p);
  }
  selectAtPointer() {
    if (this.last && !this.readOnly) this.select(this.hit(this.last)?.id || "");
  }
  down = (e: PointerEvent) => {
    if (e.pointerType === "pen" || this.touches.size) this.hold.cancel();
    if (this.readOnly || e.button !== 0) return;
    this.flush();
    const target = e.target as HTMLElement;
    if (this.space.down(e)) return;
    if (!this.dock.contains(target) && !this.panel.contains(target)) this.toolbar.collapse();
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
    if (this.linkFrom) {
      if (e.pointerType === "touch") this.protectTouch();
      else {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      this.tap = { pixel, id: e.pointerId, time: e.timeStamp, box: b?.id || "", link: true };
      return;
    }
    const handleBox = grip && this.scene.get(this.selected || this.hover);
    const selection = this.state.activeTool.type === "selection";
    const rel = b && local(b, start);
    const border = b && Math.min(rel.x, rel.y, b.width - rel.x, b.height - rel.y) * this.state.zoom.value < 9;
    const edge = e.pointerType === "mouse" && selection && !tucked(this) && border && !meta(b).positionLocked;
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
        // Pointer previews need only the papers and their linked drawings.
        records: this.dragRecords(box),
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
    if (e.pointerType === "touch") {
      if (b) {
        this.protectTouch();
        this.hold.start(e, b.id);
      } else this.select("");
      return;
    }
    this.tap = { pixel, id: e.pointerId, time: e.timeStamp, box: b?.id || "" };
    if (!b) this.select("");
  };
  move = (e: PointerEvent) => {
    if (this.space.move(e)) return;
    this.hold.move(e);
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
      e.pointerType !== "mouse" ||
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
  dragRecords(box: any) {
    const all = this.scene.all(),
      layout = new Layout(all);
    if (!box) return layout.list;
    const ink = layout.records(layout.family(box.id)).filter((e) => !isBox(e));
    return [...layout.list, ...ink];
  }
  dragTo(pixel: Point) {
    const d = this.drag,
      p = unproject(pixel, this.state);
    const layout = (d.layout = new Layout(d.records));
    d.snap = null;
    if (this.armed) {
      const width = Math.abs(d.start.x - p.x),
        height = Math.abs(d.start.y - p.y);
      const draft = this.makeDraft(
        { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), width, height, angle: 0 },
        this.armed,
      );
      layout.put(draft);
      if (width >= 16 && height >= 16 && this.plugin.prefs.snap)
        d.snap = layout.snap(draft.id, this.tolerance);
    } else if (d.box) {
      d.locked = layout.transform(d.box.id, d.handle, d.start, p);
      if (!d.locked && d.handle === "move" && this.plugin.prefs.snap) {
        d.released ??= new Set<string>();
        layout.checkSeparation(d.box.id, this.tolerance, d.released);
        d.snap = layout.snap(d.box.id, this.tolerance, d.released);
      }
    }
    this.preview = layout.changes;
    this.refresh();
  }
  up = (e: PointerEvent) => {
    if (this.space.up(e)) return;
    this.hold.up(e);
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
      const live = new Map(this.scene.all().map((e) => [e.id, e.versionNonce]));
      if (d.locked) return this.warnLock(d.locked);
      if (this.armed) {
        if (result[0]?.width >= 16 && result[0].height >= 16) {
          if (!d.snap || live.get(d.snap.target) === d.layout.get(d.snap.target)?.versionNonce)
            this.addPaper(result[0], this.armed.id, d.snap?.target);
          else new Notice("The snap target changed. Please place the box again.");
          this.disarm();
          this.toolbar.collapse();
        }
      } else if (distance(p, d.pixel) > 1) {
        const layout: Layout = d.layout;
        if (d.handle === "move") layout.finishMove(d.box.id, this.tolerance, d.snap, d.released);
        else layout.reparent(d.box.id);
        if (layout.changes.every((e) => live.get(e.id) === e.versionNonce))
          this.scene.commit(
            layout.changes,
            "IMMEDIATELY",
            [],
            d.handle.length === 1
              ? {
                  targets: [d.box.id],
                  edge: { before: d.box, side: d.handle },
                  split: this.plugin.prefs.splitInk,
                }
              : {},
          );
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
        if (t.link && this.linkFrom) this.linkTo(t.box);
        else this.select(t.box);
      }
    }
    if (this.fresh.size) this.scheduleCapture();
  };
  cancelPointer = (e: PointerEvent) => {
    this.space.cancelPointer(e);
    this.hold.cancel();
    this.touches.delete(e.pointerId);
    this.restoreTouch();
    if (this.tap?.id === e.pointerId) this.tap = null;
    if (this.drag?.id === e.pointerId) {
      this.drag = null;
      this.preview = [];
      if (this.armed) this.reset();
      this.refresh();
    }
  };
}
function projectCenter(b: any, s: any) {
  return (b.x + b.width / 2 + s.scrollX) * s.zoom.value;
}
