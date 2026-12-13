const test = require("node:test");
const assert = require("node:assert/strict");
const {
  Dock,
  dockArea,
  dockPoint,
  avoidStrip,
  paperTarget,
  zoomPaper,
  tucked,
  showEditing,
} = require("../build/toolbar.js");

test("toolbar stays in the usable area in landscape and narrow split panes", () => {
  for (const pane of [
    { width: 1180, height: 820 },
    { width: 400, height: 906 },
    { width: 305, height: 216 },
  ]) {
    const size = { width: 220, height: 54 };
    const area = dockArea(pane, size, { left: 12, top: 68, right: 22, bottom: 72 });
    const top = dockPoint(area, { x: -2, y: 0 });
    const bottom = dockPoint(area, { x: 1, y: 4 });
    assert.equal(top.x, 12);
    assert.equal(top.y, 68);
    assert.equal(bottom.x + size.width, pane.width - 22);
    assert.equal(bottom.y + size.height, pane.height - 72);
    assert.deepEqual(dockPoint(area, { x: 0.3, y: 0.4 }), {
      x: 12 + area.width * 0.3,
      y: 68 + area.height * 0.4,
    });
  }
});

test("toolbar moves temporarily out of the way of the selected paper controls", () => {
  const area = { x: 10, y: 10, width: 800, height: 650 };
  const strip = { x: 890, y: 300, width: 100, height: 350 };
  const dock = { x: 806, y: 590, width: 200, height: 50 };
  const point = avoidStrip(area, dock, strip);
  assert.ok(point.x + dock.width <= strip.x || point.y >= strip.y + strip.height);
  assert.ok(point.x >= area.x && point.y <= area.y + area.height);
  assert.equal(dock.x, 806);
});

test("toolbar drag threshold, saved relative position, cancellation and cleanup", () => {
  const win = new EventTarget();
  const button = () =>
    Object.assign(new EventTarget(), { classList: { add() {}, remove() {} }, setPointerCapture() {} });
  const classes = new Set();
  const create = button(),
    grip = button(),
    launcher = button();
  let saves = 0,
    clicks = 0;
  const s = {
    plugin: {
      prefs: {},
      sessions: new Map(),
      save() {
        saves++;
      },
    },
    dock: {
      ...button(),
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
      offsetLeft: 340,
      offsetTop: 190,
      offsetWidth: 200,
      offsetHeight: 50,
      style: {},
    },
    bar: { hidden: true },
    api: {},
    refresh() {},
    space: { engaged: false },
    win,
    layer: { clientWidth: 800, clientHeight: 700 },
  };
  const dock = new Dock(s, grip, create, launcher);
  create.addEventListener("click", () => clicks++);
  const send = (el, type, x, y) =>
    el.dispatchEvent(
      Object.assign(new Event(type, { cancelable: true }), {
        pointerId: 1,
        button: 0,
        clientX: x,
        clientY: y,
        isPrimary: true,
        detail: 1,
      }),
    );
  send(create, "pointerdown", 0, 0);
  send(win, "pointerup", 7, 0);
  send(create, "click", 7, 0);
  assert.equal(clicks, 1);
  assert.equal(saves, 0);
  send(create, "pointerdown", 0, 0);
  send(win, "pointerup", 8, 0);
  send(create, "click", 8, 0);
  assert.equal(s.dock.style.left, "348px");
  assert.equal(clicks, 1);
  assert.equal(saves, 1);
  const saved = s.plugin.prefs.toolbarPosition;
  assert.equal(saved.x, (348 - 8) / (800 - 16 - 200));
  send(grip, "pointerdown", 0, 0);
  send(win, "pointermove", 500, 0);
  send(win, "pointercancel", 500, 0);
  assert.equal(s.dock.style.left, "348px");
  assert.equal(saves, 1);
  s.space.engaged = true;
  dock.collapse();
  assert.equal(dock.collapsed, false);
  s.space.engaged = false;
  s.armed = {};
  dock.collapse();
  assert.equal(dock.collapsed, false);
  s.armed = null;
  dock.collapse();
  assert.equal(dock.collapsed, true);
  dock.expand();
  send(grip, "pointerdown", 0, 0);
  dock.collapse();
  assert.equal(dock.collapsed, false);
  send(win, "pointerup", 0, 0);
  dock.collapse();
  send(launcher, "pointerdown", 0, 0);
  send(win, "pointerup", 20, 0);
  assert.equal(dock.collapsed, true);
  assert.equal(saves, 2);
  dock.destroy();
  send(grip, "pointerdown", 0, 0);
  send(win, "pointerup", 12, 10);
  assert.equal(saves, 2);
});

test("fit-width uses the top of a long page and accounts for rotated extents", () => {
  const box = { x: -10, y: 42, width: 330, height: 1200, angle: 0 };
  const viewport = { width: 640, height: 560 };
  const whole = paperTarget(box, viewport, false),
    slice = paperTarget(box, viewport, true);
  assert.equal(whole.height, 1200);
  assert.equal(slice.height, (330 * 560) / 640);
  assert.equal(slice.y, 42);
  const rotated = paperTarget({ ...box, angle: Math.PI / 2 }, viewport, false);
  assert.equal(rotated.width, 1200);
  assert.ok(Math.abs(rotated.height - 330) < 1e-8);
  assert.equal(rotated.x + rotated.width / 2, box.x + box.width / 2);
  assert.equal(rotated.y + rotated.height / 2, box.y + box.height / 2);
});

test("zoom toggles the camera only and starts fresh when the paper changes", () => {
  const b = Object.freeze({ id: "large", x: 20, y: 50, width: 250, height: 1800, angle: 0 });
  const calls = [];
  const s = {
    selected: b.id,
    refresh() {},
    api: {
      setViewport: (e) => calls.push(e),
      getViewportOffsets: ({ padding }) => {
        assert.equal(padding, 8);
        return { top: 78 };
      },
    },
    bar: { offsetWidth: 102 },
    layer: { clientWidth: 1100, clientHeight: 820 },
    tools: { zoom: {} },
  };
  zoomPaper(s, b);
  assert.ok(tucked(s));
  zoomPaper(s, b);
  showEditing(s);
  assert.equal(tucked(s), false);
  zoomPaper(s, b);
  assert.ok(tucked(s));
  zoomPaper(s, { ...b, id: "different" });
  assert.equal(calls[0].target.height, b.height);
  assert.ok(calls[1].target.height < b.height);
  assert.deepEqual(calls[0], calls[2]);
  assert.deepEqual(calls[0], calls[3]);
  assert.equal(calls[0].offsets.top, 78);
  assert.deepEqual(calls[0].offsets, { top: 78, left: 8, right: 8, bottom: 8 });
  assert.equal(calls[0].fit, "contain");
  assert.equal(calls[0].lock, undefined);
});
