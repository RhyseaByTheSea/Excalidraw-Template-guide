const test = require("node:test");
const assert = require("node:assert/strict");
const { footprint, extent, gap } = require("../build/contact.js");
const { intersects, travel } = require("../build/spatial.js");
const down = { x: 0, y: 1 },
  up = { x: 0, y: -1 },
  right = { x: 1, y: 0 };
const rect = (x, y, width, height, angle = 0, type = "rectangle") => ({ x, y, width, height, angle, type });
const ink = (x, y, points, strokeWidth = 2, angle = 0) => ({
  type: "freedraw",
  x,
  y,
  points,
  strokeWidth,
  angle,
});
const box = footprint({ ...rect(0, 0, 100, 100), strokeWidth: 8, customData: { studyTemplate: {} } });
const distance = (b, axis = down) => gap(box, footprint(b), axis);
const near = (n, m) => assert.ok(Math.abs(n - m) < 1e-6, n + " differs from " + m);

test("contact uses exact template edges, rejects side tangency, existing overlap and movement away", () => {
  assert.deepEqual(extent(box, down), { left: 0, top: 0, right: 100, bottom: 100 });
  assert.equal(distance(rect(20, 145, 12, 10)), 45);
  assert.equal(distance(rect(20, 100, 12, 10)), 0);
  assert.equal(distance(rect(100, 100, 12, 10)), Infinity);
  assert.equal(distance(rect(100, 165, 50, 50)), Infinity);
  assert.equal(distance(rect(-10, 85, 35, 30)), Infinity);
  assert.equal(distance(rect(-10, -10, 180, 180)), Infinity);
  assert.equal(distance(rect(40, -50, 20, 50)), Infinity);
  assert.equal(distance(rect(40, -50, 20, 50), up), 0);
  assert.equal(distance(rect(128, 24, 34, 35), right), 28);
  assert.equal(distance({ ...rect(20, 145, 12, 10), strokeWidth: 2 }), 44);
});

test("open handwriting leaves genuine gaps, even when sparse samples have overlapping bounds", () => {
  const arch = ink(
    -20,
    100,
    [
      [0, 0],
      [0, 126],
      [155, 126],
      [155, 0],
    ],
    6,
  );
  near(distance(arch), 123);
  const diagonal = ink(
    80,
    145,
    [
      [0, 0],
      [50, -50],
    ],
    4,
  );
  // The nearest point is on the middle of the thick diagonal, not a vertex.
  for (const type of ["freedraw", "line", "arrow"])
    near(distance({ ...diagonal, type }), 25 - 2 * Math.SQRT2);
  const grazing = ink(
    102,
    115,
    [
      [0, 0],
      [0, 100],
    ],
    4,
  );
  assert.equal(distance(grazing), Infinity);
  const alreadyCrossing = ink(10, 160, [
    [0, 0],
    [100, 0],
    [0, -110],
  ]);
  assert.equal(distance(alreadyCrossing), Infinity);
});

test("one-point paths, repeated samples and rounded ends use circular contact", () => {
  for (const points of [
    [[0, 0]],
    [
      [0, 0],
      [0, 0],
    ],
    [
      [0, 0],
      [65, 0],
    ],
  ]) {
    near(distance(ink(103, 117, points, 10)), 13);
    assert.equal(distance(ink(105, 117, points, 10)), Infinity);
  }
  const a = footprint(ink(0, 0, [[0, 0]], 4));
  const b = footprint(ink(3, 10, [[0, 0]], 6));
  near(gap(a, b, down), 6);
  near(gap(b, a, up), 6);
});

test("broad phase uses projected sample extrema even for a long rotated backtracking pen path", () => {
  const path = ink(
    10,
    44,
    Array.from({ length: 840 }, (_, i) => [43 * Math.sin(i * 0.37), 8 * Math.cos(i * 0.065) - i / 8]),
    3,
    0.71,
  );
  const n = { x: 0.6, y: 0.8 };
  const shape = footprint(path);
  const broad = extent(shape, n);
  const xs = path.points.map(([x]) => x),
    ys = path.points.map(([, y]) => y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const c = Math.cos(path.angle),
    s = Math.sin(path.angle);
  const coords = path.points.map(([x, y]) => {
    const a = path.x + cx + c * (x - cx) - s * (y - cy);
    const b = path.y + cy + s * (x - cx) + c * (y - cy);
    return [a * n.y - b * n.x, a * n.x + b * n.y];
  });
  const tx = coords.map(([x]) => x),
    ty = coords.map(([, y]) => y);
  near(broad.left, Math.min(...tx) - 1.5);
  near(broad.right, Math.max(...tx) + 1.5);
  near(broad.top, Math.min(...ty) - 1.5);
  near(broad.bottom, Math.max(...ty) + 1.5);
  const target = footprint(rect(190, 190, 70, 70));
  assert.ok(Number.isFinite(gap(shape, target, n)));
  const precise = extent(shape, n);
  for (const k of Object.keys(precise)) near(precise[k], broad[k]);
});

test("terminal decorations on straight arrows can make first contact", () => {
  const line = {
    ...ink(
      10,
      130,
      [
        [0, 0],
        [70, 0],
      ],
      2,
    ),
    type: "arrow",
  };
  near(distance(line), 29);
  near(distance({ ...line, endArrowhead: "arrow" }), 29 - 25 * Math.sin((20 * Math.PI) / 180));
  near(distance({ ...line, startArrowhead: "bar" }), 14);
  near(distance({ ...line, endArrowhead: "circle" }), 22.5);
});

test("negative path samples rotate around their native pivot, projecting onto either drag axis", () => {
  const stroke = ink(
    150,
    157,
    [
      [0, 0],
      [-140, 0],
      [-70, 0],
    ],
    4,
    Math.PI / 2,
  );
  const before = JSON.stringify(stroke);
  const a = footprint(stroke),
    v = extent(a, down);
  near(v.left, 78);
  near(v.right, 82);
  near(v.top, 85);
  near(v.bottom, 229);
  const h = extent(a, right);
  near(h.left, -229);
  near(h.right, -85);
  near(h.top, 78);
  near(h.bottom, 82);
  assert.equal(gap(box, a, down), Infinity);
  near(distance({ ...stroke, y: 217 }), 45);
  assert.equal(JSON.stringify(stroke), before);
});

test("the actual diamond and ellipse only touch after the empty corner of their bounds", () => {
  near(distance(rect(99, 110, 20, 20, 0, "diamond")), 19);
  near(distance(rect(99, 110, 20, 20, 0, "ellipse")), 20 - Math.sqrt(19));
  near(distance(rect(99, 110, 20, 20)), 10);
  const rot = Math.PI / 6,
    ellipse = footprint(rect(85, 175, 80, 20, rot, "ellipse"));
  const src = footprint(rect(30, 0, 64, 100));
  const xx = 40 ** 2 * Math.cos(rot) ** 2 + 10 ** 2 * Math.sin(rot) ** 2;
  const xy = (40 ** 2 - 10 ** 2) * Math.cos(rot) * Math.sin(rot),
    dx = 94 - 125;
  near(gap(src, ellipse, down), 85 + (xy * dx) / xx - 400 * Math.sqrt((1 - (dx * dx) / xx) / xx));
  near(gap(ellipse, src, up), gap(src, ellipse, down));
  const circle = footprint(rect(0, 0, 10, 10, 0, "ellipse"));
  near(gap(circle, footprint(rect(6, 18, 10, 10, 0, "ellipse")), down), 10);
  assert.equal(gap(circle, footprint(rect(10, 20, 10, 10, 0, "ellipse")), down), Infinity);
});

test("a closed fill contains existing artwork while retaining a concave notch", () => {
  const contour = ink(0, 0, [
    [0, 0],
    [120, 0],
    [120, 150],
    [80, 150],
    [80, 50],
    [40, 50],
    [40, 150],
    [0, 150],
    [0, 0],
  ]);
  const solid = footprint({ ...contour, backgroundColor: "#facade" });
  const inside = footprint(rect(10, 20, 10, 10));
  assert.equal(gap(inside, solid, down), Infinity);
  near(gap(inside, footprint({ ...contour, backgroundColor: "transparent" }), down), 119);
  near(gap(footprint(rect(45, 100, 15, 30)), solid, up), 49);
});

test("arbitrary rotated contact distances agree with swept rectangle separation", () => {
  let seed = 418;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const sample = () =>
    rect(rand() * 200, rand() * 200, 1 + rand() * 80, 1 + rand() * 60, rand() * Math.PI * 2);
  for (let i = 0; i < 1200; i++) {
    const a = sample(),
      b = sample(),
      theta = rand() * Math.PI * 2,
      n = { x: Math.cos(theta), y: Math.sin(theta) };
    const t = intersects(a, b) ? 800 : travel(a, b, n, 800);
    const g = gap(footprint(a), footprint(b), n);
    if (t === 800) assert.equal(g, Infinity);
    else near(g, t);
  }
});
