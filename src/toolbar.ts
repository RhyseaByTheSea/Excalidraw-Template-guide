type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Rect = Point & Size;
type Insets = { left: number; top: number; right: number; bottom: number };
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));

// Normalise against the available travel, so right and bottom anchors survive
// rotation, a changed toolbar size and switching into a narrow split pane.
export function dockArea(pane: Size, dock: Size, ui: Partial<Insets>): Rect {
  const w = Math.max(0, pane.width - dock.width);
  const h = Math.max(0, pane.height - dock.height);
  const x = Math.min(w / 2, Math.max(8, ui.left || 0));
  const y = Math.min(h / 2, Math.max(8, ui.top || 0));
  return {
    x,
    y,
    width: Math.max(0, w - x - Math.max(8, ui.right || 0)),
    height: Math.max(0, h - y - Math.max(62, ui.bottom || 0)),
  };
}
export function dockPoint(area: Rect, saved?: Point): Point {
  const u = Number.isFinite(saved?.x) ? clamp(saved.x, 0, 1) : 1;
  const v = Number.isFinite(saved?.y) ? clamp(saved.y, 0, 1) : 1;
  return { x: area.x + area.width * u, y: area.y + area.height * v };
}
function relative(area: Rect, point: Point): Point {
  return {
    x: area.width ? clamp((point.x - area.x) / area.width, 0, 1) : 1,
    y: area.height ? clamp((point.y - area.y) / area.height, 0, 1) : 1,
  };
}

// Avoid covering the selected template's edit buttons. This adjustment is
// temporary and never overwrites the user's saved position.
export function avoidStrip(area: Rect, dock: Rect, strip: Rect): Point {
  const left = strip.x - dock.width - 6,
    right = strip.x + strip.width + 6;
  const up = strip.y - dock.height - 6,
    down = strip.y + strip.height + 6;
  const { x, y } = dock;
  if (x <= left || y <= up || x >= right || y >= down) return dock;
  const options = [
    { x: left, y },
    { x: right, y },
    { x, y: up },
    { x, y: down },
  ];
  const dist = (p: Point) => Math.abs(p.x - x) + Math.abs(p.y - y);
  return (
    options
      .filter(
        (p) => p.x >= area.x && p.y >= area.y && p.x <= area.x + area.width && p.y <= area.y + area.height,
      )
      .sort((a, b) => dist(a) - dist(b))[0] || dock
  );
}

type Drag = {
  id: number;
  button: HTMLElement;
  start: Point;
  origin: Point;
  area: Rect;
  moved: boolean;
};

export class Dock {
  private active?: Drag;
  private suppressClick = false;
  private dispose: (() => void)[] = [];
  private pane?: Size;
  private ui: Partial<Insets> = {};
  constructor(
    private session: any,
    grip: HTMLElement,
    create: HTMLElement,
    launcher: HTMLElement,
  ) {
    grip.classList.add("stp-dock-grip");
    create.classList.add("stp-dock-create");
    launcher.classList.add("stp-dock-launcher");
    const listen = (host: EventTarget, name: string, fn: EventListener) => {
      host.addEventListener(name, fn, { capture: true });
      this.dispose.push(() => host.removeEventListener(name, fn, { capture: true }));
    };
    for (const btn of [grip, create, launcher]) {
      listen(btn, "pointerdown", this.down);
      listen(btn, "lostpointercapture", this.cancel);
      listen(btn, "contextmenu", (e) => e.preventDefault());
      listen(btn, "click", (e: MouseEvent) => {
        if (this.suppressClick && e.detail !== 0) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      });
    }
    listen(session.win, "pointermove", this.move);
    listen(session.win, "pointerup", this.up);
    listen(session.win, "pointercancel", this.cancel);
    listen(session.win, "blur", this.cancel);
  }
  get collapsed() {
    return this.session.dock.classList.contains("stp-collapsed");
  }
  collapse() {
    const s = this.session;
    if (this.collapsed || this.active || s.armed || s.space.engaged) return;
    s.dock.classList.add("stp-collapsed");
    s.refresh();
  }
  expand() {
    if (!this.collapsed) return;
    this.session.dock.classList.remove("stp-collapsed");
    this.session.refresh();
  }
  private area(): Rect {
    const { dock, layer, api } = this.session;
    const width = layer.clientWidth,
      height = layer.clientHeight;
    if (this.pane?.width !== width || this.pane?.height !== height) {
      this.pane = { width, height };
      this.ui = api.getViewportOffsets?.({ padding: 12 }) || {};
    }
    return dockArea(this.pane, { width: dock.offsetWidth, height: dock.offsetHeight }, this.ui);
  }
  private place(point: Point) {
    const style = this.session.dock.style;
    style.left = Math.round(point.x) + "px";
    style.top = Math.round(point.y) + "px";
    style.right = style.bottom = "auto";
  }
  position() {
    const s = this.session;
    const { bar, dock } = s;
    if (zooms.has(s) && s.selected !== zooms.get(s).id) {
      zooms.delete(s);
      setZoomHint(s);
    }
    if (this.active || dock.hidden || !dock.offsetWidth) return;
    const area = this.area();
    let pt = dockPoint(area, s.plugin.prefs.toolbarPosition);
    if (!s.plugin.prefs.toolbarPosition) {
      pt.x = Math.max(area.x, Math.min(pt.x, s.layer.clientWidth - dock.offsetWidth - 14));
      pt.y = Math.max(area.y, Math.min(pt.y, s.layer.clientHeight - dock.offsetHeight - 84));
    }
    if (!bar.hidden && bar.offsetWidth) {
      pt = avoidStrip(
        area,
        { ...pt, width: dock.offsetWidth, height: dock.offsetHeight },
        {
          x: bar.offsetLeft,
          y: bar.offsetTop,
          width: bar.offsetWidth,
          height: bar.offsetHeight,
        },
      );
    }
    this.place(pt);
  }
  private down = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary || this.active) return;
    this.suppressClick = false;
    const button = e.currentTarget as HTMLElement;
    const dock = this.session.dock;
    this.active = {
      id: e.pointerId,
      button,
      start: { x: e.clientX, y: e.clientY },
      origin: { x: dock.offsetLeft, y: dock.offsetTop },
      area: this.area(),
      moved: false,
    };
    try {
      button.setPointerCapture(e.pointerId);
    } catch {}
  };
  private move = (e: PointerEvent) => {
    const d = this.active;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.start.x,
      dy = e.clientY - d.start.y;
    if (!d.moved && Math.hypot(dx, dy) < 8) return;
    d.moved = true;
    this.suppressClick = true;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.session.dock.classList.add("stp-dock-moving");
    const point = relative(d.area, { x: d.origin.x + dx, y: d.origin.y + dy });
    this.place(dockPoint(d.area, point));
    return point;
  };
  private up = (e: PointerEvent) => {
    if (this.active?.id !== e.pointerId) return;
    const point = this.move(e);
    this.finish();
    if (!point) return;
    const plugin = this.session.plugin;
    plugin.prefs.toolbarPosition = point;
    plugin.save();
    for (const other of plugin.sessions.values()) other.refresh();
  };
  private cancel = (e: Event) => {
    if (!this.active || ("pointerId" in e && e.pointerId !== this.active.id)) return;
    this.suppressClick = true;
    this.finish();
    this.position();
  };
  private finish() {
    const d = this.active;
    this.active = undefined;
    if (d?.button.hasPointerCapture?.(d.id)) d.button.releasePointerCapture(d.id);
    this.session.dock.classList.remove("stp-dock-moving");
  }
  destroy() {
    this.dispose.forEach((f) => f());
    this.finish();
    zooms.delete(this.session);
  }
}

// Use Excalidraw's native camera limits for both zoom modes. A viewport-sized
// slice at the top of a tall template produces width fit without locking scroll.
export function paperTarget(box: Rect & { angle: number }, available: Size, widthMode: boolean): Rect {
  const c = Math.abs(Math.cos(box.angle || 0)),
    s = Math.abs(Math.sin(box.angle || 0));
  const width = c * box.width + s * box.height,
    fullHeight = c * box.height + s * box.width;
  const height = widthMode ? Math.min(fullHeight, (width * available.height) / available.width) : fullHeight;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - fullHeight) / 2, width, height };
}
const zooms = new WeakMap<object, { id: string; width: boolean; tucked: boolean }>();
export function tucked(session: any) {
  const zoom = zooms.get(session);
  return !!zoom && zoom.id === session.selected && zoom.tucked;
}
export function showEditing(session: any) {
  const zoom = zooms.get(session);
  if (zoom) zoom.tucked = false;
  session.refresh();
}
export function zoomInsets(api: any): Insets {
  const ui = api.getViewportOffsets?.({ padding: 8 }) || {};
  return {
    left: Math.max(8, ui.left || 0),
    top: Math.max(8, ui.top || 0),
    right: Math.max(8, ui.right || 0),
    bottom: Math.max(8, ui.bottom || 0),
  };
}
function setZoomHint(session: any) {
  const zoom = zooms.get(session);
  session.tools.zoom.title = zoom && !zoom.width ? "Fit template width" : "Fit whole template";
}
export function zoomPaper(session: any, box: any) {
  const { api, layer } = session;
  if (!api || api.isDestroyed || !box || session.readOnly) return;
  const w = layer.clientWidth,
    h = layer.clientHeight;
  const offsets = zoomInsets(api);
  const width = w - offsets.left - offsets.right,
    height = h - offsets.top - offsets.bottom;
  if (width < 1 || height < 1) return;
  const last = zooms.get(session);
  const fullWidth = last?.id === box.id && !last.width;
  const target = paperTarget(box, { width, height }, fullWidth);
  if (!(target.width > 0 && target.height > 0)) return;
  if (api.setViewport) api.setViewport({ target, fit: "contain", offsets, animation: false });
  else {
    const z = clamp(Math.min(width / target.width, height / target.height), 0.1, 30);
    const scrollX = (offsets.left + width / 2) / z - target.x - target.width / 2;
    const scrollY = (offsets.top + height / 2) / z - target.y - target.height / 2;
    api.updateScene({ appState: { scrollX, scrollY, zoom: { value: z } }, captureUpdate: "NEVER" });
  }
  zooms.set(session, { id: box.id, width: fullWidth, tucked: true });
  setZoomHint(session);
  session.refresh();
}
