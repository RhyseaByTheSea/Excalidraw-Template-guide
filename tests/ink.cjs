const test = require("node:test");
const assert = require("node:assert/strict");
const { partition, intersectsInk } = require("../build/ink.js");
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " != " + b);
const box = (id = "a", x = 0, y = 0, width = 10, height = 10, linked = true, angle = 0) => ({
  id,
  x,
  y,
  width,
  height,
  angle,
  type: "rectangle",
  customData: { studyTemplate: { linked } },
});
const stroke = (points, overrides = {}) => ({
  id: "ink",
  index: "a1",
  type: "freedraw",
  x: 0,
  y: 0,
  angle: 0,
  points,
  pressures: [],
  simulatePressure: true,
  strokeOptions: { variability: "variable", streamline: 0.2 },
  strokeColor: "#4287fe",
  strokeWidth: 3,
  backgroundColor: "transparent",
  fillStyle: "solid",
  opacity: 78,
  customData: { strokeOptions: { highlighter: true } },
  ...overrides,
});
const split = (ink, papers = [box()]) => {
  let i = 0;
  return partition(ink, papers, () => "extra" + ++i);
};
const owners = (pieces) => pieces.map((p) => p.owner);
// Verify using scene-space endpoints independently of the clipping implementation.
function scene(e) {
  const middle = (v) => (Math.min(...v) + Math.max(...v)) / 2;
  const cx = middle(e.points.map((p) => p[0])),
    cy = middle(e.points.map((p) => p[1]));
  const c = Math.cos(e.angle),
    s = Math.sin(e.angle);
  return e.points.map(([x, y]) => [
    e.x + cx + c * (x - cx) - s * (y - cy),
    e.y + cy + s * (x - cx) + c * (y - cy),
  ]);
}
test("outside to outside through one paper interpolates real pressure and preserves style and order", () => {
  const ink = stroke(
    [
      [0, 0],
      [20, 0],
    ],
    { x: -5, y: 5, simulatePressure: false, pressures: [0.1, 0.9] },
  );
  const before = structuredClone(ink);
  const pieces = split(ink);
  assert.equal(intersectsInk(ink, box()), true);
  assert.deepEqual(owners(pieces), [null, "a", null]);
  assert.deepEqual(
    pieces.map((r) => r.element.id),
    ["ink", "extra1", "extra2"],
  );
  assert.deepEqual(
    pieces.map((r) => r.element.index),
    ["a1", null, null],
  );
  for (let i = 0; i < 3; i++) {
    const e = pieces[i].element;
    assert.deepEqual(e.points, [
      [0, 0],
      [[5, 10, 5][i], 0],
    ]);
    near(e.x, [-5, 0, 10][i]);
    near(e.y, 5);
    near(e.width, [5, 10, 5][i]);
    near(e.height, 0);
    near(e.pressures[0], [0.1, 0.3, 0.7][i]);
    near(e.pressures[1], [0.3, 0.7, 0.9][i]);
    for (const key of [
      "simulatePressure",
      "customData",
      "strokeOptions",
      "strokeWidth",
      "strokeColor",
      "opacity",
    ])
      assert.deepEqual(e[key], ink[key]);
    const again = split(e);
    assert.equal(again.length, 1);
    assert.equal(again[0].owner, pieces[i].owner);
    assert.equal(again[0].element, e);
  }
  assert.deepEqual(ink, before);
});
test("shared edges need exactly one cut even when the stroke samples the divider", () => {
  const ink = stroke(
    [
      [0, 0],
      [5, 0],
      [10, 0],
    ],
    { x: 5, y: 5, pressures: [0.3, 0.7, 0.4], simulatePressure: false },
  );
  const papers = [box(), box("b", 10)];
  const [one, two] = split(ink, papers);
  assert.deepEqual(owners([one, two]), ["a", "b"]);
  assert.deepEqual(one.element.pressures, [0.3, 0.7]);
  assert.deepEqual(two.element.pressures, [0.7, 0.4]);
  assert.deepEqual(scene(one.element)[1], scene(two.element)[0]);
});
test("a returning stroke produces independent contiguous runs with no bridges", () => {
  const ink = stroke(
    [
      [0, 0],
      [12, 0],
      [0, 0],
      [12, 0],
    ],
    { x: 5, y: 4 },
  );
  const pieces = split(ink);
  assert.deepEqual(owners(pieces), ["a", null, "a", null]);
  assert.deepEqual(
    pieces.map((p) => p.element.points.length),
    [2, 3, 3, 2],
  );
  for (const { element: e } of pieces) {
    assert.equal(e.simulatePressure, true);
    assert.deepEqual(e.pressures, []);
  }
});
test("last paper wins regardless of area, and unlinked paper masks lower linked paper", () => {
  const ink = stroke(
    [
      [0, 0],
      [12, 0],
    ],
    { x: 3, y: 5 },
  );
  const small = box("small", 5, 3, 3, 4),
    big = box("big", 0, 0, 20, 20),
    off = box("off", 5, 3, 3, 4, false);
  assert.deepEqual(owners(split(ink, [big, small])), ["big", "small", "big"]);
  const intact = split(ink, [small, big]);
  assert.deepEqual(owners(intact), ["big"]);
  assert.equal(intact[0].element, ink);
  assert.equal(intersectsInk(ink, off), true);
  assert.deepEqual(owners(split(ink, [big, off])), ["big", null, "big"]);
  assert.equal(split(ink, [off])[0].element, ink);
});
test("isolated contacts and tangencies neither split nor claim the stroke", () => {
  for (const pts of [
    [
      [0, 0],
      [1, 0],
    ],
    [
      [0, 0],
      [2, -2],
    ],
    [
      [0, 0],
      [1, -1],
      [0, -2],
    ],
    [
      [0, 0],
      [0, 0],
      [1, 0],
    ],
  ]) {
    const ink = stroke(pts, { x: -1, y: pts.length === 2 && pts[1][1] === 0 ? 0 : 1 });
    assert.equal(intersectsInk(ink, box()), false);
    const result = partition(ink, [box()], () => assert.fail("unexpected cut"));
    assert.deepEqual(owners(result), [null]);
    assert.equal(result[0].element, ink);
  }
  const touch = stroke(
    [
      [0, 0],
      [5, 0],
      [0, 1],
    ],
    { x: 5, y: 4 },
  );
  assert.equal(split(touch)[0].element, touch);
});
test("dot taps and coincident samples have a single owner even at the simulated endpoint", () => {
  for (const pts of [
    [[0, 0]],
    [
      [0, 0],
      [0, 0],
    ],
    [
      [0, 0],
      [0.0001, 0.0001],
    ],
  ]) {
    const dot = stroke(pts, { x: 10, y: 4 });
    const papers = [box(), box("top", 10)];
    assert.equal(intersectsInk(dot, box()), true);
    const result = split(dot, papers);
    assert.deepEqual(owners(result), ["top"]);
    assert.equal(result[0].element, dot);
    assert.equal(intersectsInk(dot, box("far", 1000)), false);
  }
});
test("rotating the paper and negative-point stroke preserves all world coordinates and pivots", () => {
  for (const angle of [0, Math.PI / 2, 1.873, -0.43]) {
    const ink = stroke(
      [
        [0, 0],
        [-7, 1],
        [-20, 0],
      ],
      { x: 15, y: 4.5, angle, pressures: [0.2, 0.3, 0.8], simulatePressure: false },
    );
    const paper = box("rotated", 0, 0, 10, 10, true, angle);
    const pieces = split(ink, [paper]);
    assert.deepEqual(owners(pieces), [null, "rotated", null]);
    const [a, b, c] = scene(ink);
    const between = (p, q, t) => p.map((v, i) => v + t * (q[i] - v));
    const left = between(a, b, 5 / 7),
      right = between(b, c, 8 / 13);
    const expected = [a, left, left, b, right, right, c];
    const points = pieces.flatMap((e) => scene(e.element));
    assert.equal(points.length, expected.length);
    points.forEach((p, i) => {
      near(p[0], expected[i][0]);
      near(p[1], expected[i][1]);
    });
    for (const piece of pieces) {
      assert.equal(piece.element.angle, angle);
      assert.equal(piece.element.pressures.length, piece.element.points.length);
    }
  }
});
test("a rotated paper clips a straight world-space stroke at exact intersections", () => {
  const ink = stroke(
    [
      [0, 0],
      [40, 0],
    ],
    { x: -15, y: 5 },
  );
  const pieces = split(ink, [box("r", 0, 0, 10, 10, true, Math.PI / 4)]);
  assert.deepEqual(owners(pieces), [null, "r", null]);
  near(pieces[1].element.x, 5 - 5 * Math.SQRT2);
  near(pieces[1].element.width, 10 * Math.SQRT2);
});
test("unsupported or protected objects are never split", () => {
  for (const override of [
    { isDeleted: true },
    { locked: true },
    { groupIds: ["g"] },
    { boundElements: [{ id: "b" }] },
    { startBinding: { elementId: "a" } },
    { containerId: "a" },
    { frameId: "f" },
    { type: "line" },
    { type: "image" },
    { backgroundColor: "#eeeeee" },
    { customData: { studyBorder: { owner: "x" } } },
    { points: [] },
    { points: [[NaN, 0]] },
  ]) {
    const e = stroke(
      [
        [0, 0],
        [20, 0],
      ],
      { x: -5, y: 5, ...override },
    );
    assert.equal(intersectsInk(e, box()), false);
    assert.deepEqual(
      partition(e, [box()], () => assert.fail("unexpected ID")),
      [],
    );
  }
});
