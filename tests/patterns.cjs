const test = require("node:test");
const assert = require("node:assert/strict");
const { catalog, defaults, drawPattern } = require("../build/patterns.js");

// Record canvas paths in scene units without a DOM or native canvas package.
function trace(g, width = 280, height = 180, zoom = 1, clip, dark = false) {
  const lines = [],
    dots = [],
    strokes = [];
  let from,
    depth = 0;
  const ctx = {
    globalAlpha: 1,
    save() {
      depth++;
    },
    restore() {
      depth--;
    },
    beginPath() {},
    rect() {},
    clip() {},
    fill() {},
    setLineDash() {},
    moveTo(x, y) {
      from = [x, y];
    },
    lineTo(x, y) {
      lines.push([...from, x, y]);
      from = [x, y];
    },
    arc(x, y, r) {
      dots.push([x, y, r]);
    },
    stroke() {
      strokes.push([this.lineWidth, this.strokeStyle, this.globalAlpha]);
    },
  };
  drawPattern(ctx, width, height, g, dark, zoom, clip);
  assert.equal(depth, 0);
  assert.ok(lines.length < 20000 && dots.length < 60000, "bounded drawing cost");
  for (const mark of [...lines, ...dots]) assert.ok(mark.every(Number.isFinite));
  return { lines, dots, strokes };
}

test("all templates have fresh defaults, produce previews and honour visibility", () => {
  assert.equal(new Set(catalog.map((p) => p.id)).size, 15);
  for (const { id } of catalog) {
    const g = defaults(id);
    assert.equal(g.pattern, id);
    assert.equal(g.linked, false);
    assert.notEqual(g.ids, defaults(id).ids);
    // Original boxes have no title metadata. A new blank box can have a heading.
    const a = trace({ ...g, titleEnabled: undefined });
    assert.equal(a.lines.length + a.dots.length === 0, id === "blank", id);
    for (const hide of [{ visible: false }, { opacity: 0 }]) {
      assert.deepEqual(trace({ ...g, ...hide }), { lines: [], dots: [], strokes: [] });
    }
  }
});

test("tiny boxes and zoomed-out, billion-unit canvases have bounded rendering cost", () => {
  for (const { id } of catalog) {
    const g = defaults(id);
    assert.deepEqual(trace(g, 1, 1), { lines: [], dots: [], strokes: [] });
    trace(g, 1e9, 1e8, 0.001);
    const a = trace(g, 1e9, 1e8, 2, { x: 51000, y: 48000, width: 720, height: 360 });
    assert.ok(a.lines.length + a.dots.length < 1000, id);
  }
});

test("left and top edge extensions keep the original paper phase", () => {
  const g = { ...defaults("grid"), titleEnabled: false };
  const original = trace(g);
  const dx = 31,
    dy = 39;
  const extended = trace({ ...g, ox: dx, oy: dy }, 280 + dx, 180 + dy);
  function positions(paths, axis, offset) {
    return paths.lines
      .filter((line) => line[axis] === line[axis + 2])
      .map((line) => line[axis] - offset)
      .filter((x) => x >= g.margin);
  }
  for (const axis of [0, 1]) {
    assert.deepEqual(positions(extended, axis, axis ? dy : dx), positions(original, axis, 0));
  }
  const ruled = defaults("ruled");
  const baselines = trace({ ...ruled, oy: dy }, 280, 180 + dy).lines.map((l) => l[1] - dy);
  for (const line of trace(ruled).lines) assert.ok(baselines.includes(line[1]));
});

test("axes stay centred on the original coordinate origin when paper extends", () => {
  const g = { ...defaults("axes"), titleEnabled: false, baseW: 280, baseH: 180, ox: 17, oy: 23 };
  const { lines } = trace(g, 400, 260);
  assert.ok(lines.some(([x, y, u, v]) => x === 157 && u === x && v - y > 200));
  assert.ok(lines.some(([x, y, u, v]) => y === 113 && v === y && u - x > 300));
});

test("linked scaling doubles spacing, margins, dot size and line weight together", () => {
  for (const id of ["iso", "dots", "grid", "graph", "ruled"]) {
    const g = { ...defaults(id), ox: 7, oy: 11 };
    const a = trace(g);
    const b = trace({ ...g, scale: 2, ox: 14, oy: 22 }, 560, 360);
    for (const key of ["lines", "dots"]) {
      assert.deepEqual(
        b[key],
        a[key].map((mark) => mark.map((n) => n * 2)),
        id,
      );
    }
    assert.deepEqual(
      b.strokes.map((k) => k[0]),
      a.strokes.map((k) => k[0] * 2),
    );
  }
});

test("isometric rows form equilateral triangles", () => {
  const g = defaults("iso");
  const { dots } = trace(g);
  const [x0, y0] = dots[0];
  const [x1, y1] = dots.find(([, y]) => y > y0);
  assert.equal(Math.abs(x1 - x0), g.sx / 2);
  assert.ok(Math.abs(Math.hypot(x1 - x0, y1 - y0) - g.sx) < 1e-7);
});

test("automatic ink adapts to the theme and explicit ink respects opacity", () => {
  const g = { ...defaults("grid"), titleEnabled: false };
  const dark = trace(g, 280, 180, 1, undefined, true);
  assert.notEqual(dark.strokes[0][1], trace(g).strokes[0][1]);
  assert.deepEqual(trace({ ...g, color: "#c0ffee", opacity: 25, weight: 3 }).strokes[0], [
    3,
    "#c0ffee",
    0.25,
  ]);
});
