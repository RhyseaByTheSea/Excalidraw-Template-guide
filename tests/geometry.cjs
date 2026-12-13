const test = require("node:test");
const assert = require("node:assert/strict");
const { local, world, contains, transform, eligible, duplicate } = require("../build/geometry.js");
const p = (x, y) => ({ x, y });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " differs from " + b);
const near = (a, b) => {
  close(a.x, b.x);
  close(a.y, b.y);
};
const rect = (id, fields = {}) => ({
  id,
  type: "rectangle",
  width: 10,
  height: 12,
  x: 20,
  y: 20,
  angle: 0,
  strokeWidth: 1,
  ...fields,
});
const paper = (m = {}, extra = {}) =>
  rect("box", {
    width: 160,
    height: 90,
    x: 0,
    y: 0,
    customData: { flags: "ok", studyTemplate: { ids: ["ink"], linked: true, scale: 1, ox: 0, oy: 0, ...m } },
    ...extra,
  });
const ink = rect("ink", {
  type: "freedraw",
  x: 40,
  y: 30,
  width: 20,
  height: 10,
  points: [
    [0, 0],
    [-20, 10],
  ],
  pressures: [0.35, 0.8],
});
const text = rect("txt", { type: "text", fontSize: 16, baseline: 13 });

test("rotated scene points round-trip and hit test in local coordinates", () => {
  for (const angle of [0, 0.1, 1.2, -2, Math.PI]) {
    const b = paper({}, { angle, x: 11, y: -77 });
    for (const point of [p(0, 0), p(160, 90), p(22, 77)]) {
      const a = world(b, point);
      near(local(b, a), point);
      assert.equal(contains(b, a), true);
    }
    assert.equal(contains(b, world(b, p(160.1, 88))), false);
  }
});

test("linking excludes incomplete groups, externally bound arrows, claims, locks and crossing strokes", () => {
  const scene = [
    paper(),
    ink,
    text,
    rect("owner", { groupIds: ["inside"] }),
    rect("other", { groupIds: ["inside", "split"] }),
    rect("unrelated", { groupIds: ["split"], x: -1 }),
    rect("locked", { locked: true }),
    rect("taken"),
    rect("a", {
      type: "arrow",
      points: [
        [0, 0],
        [30, 0],
      ],
      endBinding: { elementId: "other" },
    }),
    { ...ink, id: "crossing", x: 18 },
    rect("frame", { type: "frame" }),
    rect("image", { type: "image" }),
    rect("hidden", { isDeleted: true }),
    rect("sticky", { type: "stickynote" }),
  ];
  assert.deepEqual(eligible(scene[0], scene, new Set(["taken"])), ["ink", "txt", "image", "sticky"]);
});

test("linking checks stroke and box rotation", () => {
  const b = paper({}, { angle: Math.PI / 2 });
  assert.deepEqual(eligible(b, [ink, { ...ink, id: "inside", x: 70, angle: Math.PI / 2 }], new Set()), [
    "inside",
  ]);
  assert.deepEqual(eligible(paper(), [{ ...ink, y: 0, angle: Math.PI / 2 }], new Set()), []);
});

test("move handles only linked IDs, including after shrinking the box past ink", () => {
  const b = paper();
  const [small] = transform(b, "e", p(160, 0), p(15, 0), [ink, text]);
  assert.deepEqual(small.customData.studyTemplate.ids, ["ink"]);
  const moved = transform(small, "move", p(50, 30), p(58, 11), [ink, text]);
  assert.equal(moved.length, 2);
  near(moved[0], p(8, -19));
  near(moved[1], p(48, 11));
  assert.equal(transform(paper({ linked: false }), "move", p(0, 0), p(4, 4), [ink]).length, 1);
  near(ink, p(40, 30));
});

test("resizing each side keeps world grid origin and item positions fixed", () => {
  for (const handle of ["n", "e", "s", "w"]) {
    const b = paper({ ox: 15, oy: 22 }, { angle: 0.8 });
    const updated = transform(b, handle, p(10, 10), p(40, 37), [ink]);
    assert.equal(updated.length, 1);
    const m = updated[0].customData.studyTemplate;
    near(world(updated[0], p(m.ox, m.oy)), world(b, p(15, 22)));
    assert.equal(m.scale, 1);
  }
});

test("linked corner projects proportionally around opposite corner and scales marks", () => {
  for (const handle of ["nw", "ne", "se", "sw"]) {
    const b = paper({ ids: ["ink", "txt"], ox: 2, oy: 7 }, { angle: 1.3 });
    const fixed = p(handle.includes("w") ? 160 : 0, handle.includes("n") ? 90 : 0);
    const from = world(b, p(160 - fixed.x, 90 - fixed.y));
    const anchor = world(b, fixed);
    const to = p(2 * from.x - anchor.x, 2 * from.y - anchor.y);
    const [box, draw, txt] = transform(b, handle, from, to, [ink, text]);
    near(world(box, p(2 * fixed.x, 2 * fixed.y)), anchor);
    close(box.width, 320);
    close(box.height, 180);
    close(box.customData.studyTemplate.ox, 4);
    close(box.customData.studyTemplate.oy, 14);
    close(box.customData.studyTemplate.scale, 2);
    close(draw.strokeWidth, 2);
    close(draw.points[1][0], -40);
    near(draw, p(2 * ink.x - anchor.x, 2 * ink.y - anchor.y));
    close(txt.fontSize, 32);
    close(txt.baseline, 26);
    assert.equal(box.customData.flags, "ok");
  }
  assert.equal(ink.points[1][0], -20);
});

test("unlinked corner resizes freely and keeps spacing fixed", () => {
  const b = paper({ linked: false, scale: 1.6 });
  const [out, ...rest] = transform(b, "se", p(160, 90), p(290, 100), [ink]);
  assert.equal(rest.length, 0);
  close(out.width, 290);
  close(out.height, 100);
  close(out.customData.studyTemplate.scale, 1.6);
});

test("rotate uses path bounds, including negative point coordinates", () => {
  const [box, draw] = transform(paper(), "rotate", p(80, 0), p(125, 45), [ink]);
  close(box.angle, Math.PI / 2);
  close(draw.angle, Math.PI / 2);
  // Stroke midpoint (30,35) becomes (90,-5) around (80,45).
  near(draw, p(100, -10));
  near(box, p(0, 0));
});

test("duplicate makes a self-contained linked copy and remaps groups and bindings", () => {
  const box = paper({ ids: ["r", "lbl", "arr", "stale"] });
  const shape = rect("r", {
    groupIds: ["same"],
    boundElements: [
      { id: "lbl", type: "text" },
      { id: "arr", type: "arrow" },
    ],
  });
  const label = rect("lbl", { type: "text", containerId: "r", groupIds: ["same"] });
  const arrow = rect("arr", {
    type: "arrow",
    startBinding: { elementId: "r" },
    endBinding: { elementId: "external" },
  });
  let i = 0;
  const [copy, r, l, a] = duplicate(box, [shape, label, arrow, ink], () => "new" + ++i);
  assert.deepEqual(copy.customData.studyTemplate.ids, [r.id, l.id, a.id]);
  assert.deepEqual(r.groupIds, l.groupIds);
  assert.notDeepEqual(r.groupIds, shape.groupIds);
  assert.equal(l.containerId, r.id);
  assert.equal(a.startBinding.elementId, r.id);
  assert.equal(a.endBinding, null);
  assert.deepEqual(
    r.boundElements.map((v) => v.id),
    [l.id, a.id],
  );
  assert.equal(arrow.endBinding.elementId, "external");
  assert.equal(duplicate(paper({ linked: false }), [ink], () => "new").length, 1);
});
