const test = require("node:test");
const assert = require("node:assert/strict");
const { fitBounds, layerMove, reorder, topAt, distribute, swept } = require("../build/layers.js");
const { Layout } = require("../build/layout.js");
const { meta, isBox } = require("../build/scene.js");
const { defaults } = require("../build/patterns.js");

const paper = (id, x, width, fields = {}) => ({
  id,
  type: "rectangle",
  x,
  y: 0,
  width,
  height: 100,
  angle: 0,
  strokeWidth: 1,
  customData: { studyTemplate: { ...defaults("grid"), linked: true, ids: [], owner: id, ...fields } },
});
const stroke = (id, x, width) => ({
  id,
  type: "freedraw",
  x,
  y: 35,
  width,
  height: 0,
  angle: 0,
  points: [
    [0, 0],
    [width, 0],
  ],
  simulatePressure: true,
  pressures: [],
});
function assign(scene, opts) {
  let count = 0;
  return distribute(scene, scene.filter(isBox), opts, () => "cut" + ++count).elements;
}

test("fit follows pan, zoom and usable viewport offsets without moving the camera", () => {
  const camera = { scrollX: -37, scrollY: 22, zoom: { value: 2 } };
  const bounds = fitBounds(camera, { left: 28, right: 8, top: 48, bottom: 18 }, 1024, 768);
  assert.deepEqual(bounds, { x: 57, y: 8, width: 482, height: 339, angle: 0 });
  assert.equal(fitBounds(camera, undefined, 34, 680), null);
  assert.equal(fitBounds({ ...camera, zoom: { value: 0.5 } }, null, 1024, 768).width, 2000);
});

test("back insertion precedes all ink, preserves the scene beneath subsequent layer moves", () => {
  const original = [
    stroke("i", 1, 10),
    paper("a", 0, 80),
    { id: "tomb", isDeleted: true },
    paper("b", 0, 120),
    paper("c", 0, 150),
  ];
  const stack = reorder(original, { id: "c", back: true });
  assert.deepEqual(
    stack.map((e) => e.id),
    ["c", "i", "a", "tomb", "b"],
  );
  const move = (items, step) => reorder(items, layerMove(items.filter(isBox), "a", step));
  assert.deepEqual(
    move(stack, 1).map((e) => e.id),
    ["c", "i", "tomb", "b", "a"],
  );
  assert.deepEqual(
    move(stack, -Infinity).map((e) => e.id),
    ["a", "c", "i", "tomb", "b"],
  );
  assert.equal(layerMove(stack.filter(isBox), "b", 1), null);
  assert.equal(layerMove(stack.filter(isBox), "missing", -1), null);
  assert.equal(original[0].id, "i");
});

test("frontmost paper wins even over a smaller box, and an unlinked foreground blocks capture", () => {
  const smaller = paper("small", 20, 30),
    larger = paper("big", 0, 100);
  const scene = [smaller, larger, stroke("ink", 21, 19)];
  assert.equal(topAt([smaller, larger], { x: 24, y: 35 }).id, "big");
  const fresh = { fresh: new Set(["ink"]) };
  const result = assign(scene, fresh);
  assert.deepEqual(meta(result[0]).ids, []);
  assert.deepEqual(meta(result[1]).ids, ["ink"]);
  const reordered = assign(reorder(result, { id: "big", before: "small" }), { targets: ["big"] });
  assert.deepEqual(meta(reordered[0]).ids, []);
  assert.deepEqual(meta(reordered[1]).ids, ["ink"]);
  assert.deepEqual(
    meta(assign([smaller, paper("off", 0, 100, { linked: false }), scene[2]], fresh)[0]).ids,
    [],
  );
});

test("existing handwriting is cut on capture, each foreground interval has one owner", () => {
  const scene = [
    paper("background", 0, 160, { ids: ["line"] }),
    stroke("line", 10, 140),
    paper("front", 50, 60),
  ];
  const result = assign(scene, { targets: ["front"] });
  assert.deepEqual(
    result.filter((e) => e.type === "freedraw").map((e) => [e.x, e.width]),
    [
      [10, 40],
      [50, 60],
      [110, 40],
    ],
  );
  assert.deepEqual(meta(result[0]).ids, ["line", "cut2"]);
  assert.deepEqual(meta(result.at(-1)).ids, ["cut1"]);
  assert.deepEqual(assign(result, { targets: ["front"] }), result);
  const disabled = assign(scene, { targets: ["front"], split: false });
  assert.equal(disabled.length, 3);
  assert.deepEqual(meta(disabled[0]).ids, []);
  assert.deepEqual(meta(disabled[2]).ids, []);
});

test("a west-side recut releases only swept ink and preserves independent far-edge strokes", () => {
  const before = paper("A", 10, 100, { ids: ["owned"] });
  const after = { ...before, x: 40, width: 70 };
  const result = assign([after, stroke("owned", 20, 40), stroke("outside", 100, 30)], {
    targets: ["A"],
    edge: { before, side: "w" },
  });
  assert.deepEqual(meta(result[0]).ids, ["cut1"]);
  assert.deepEqual(
    result.slice(1).map((e) => [e.x, e.width]),
    [
      [20, 20],
      [40, 20],
      [100, 30],
    ],
  );
  const region = swept({ ...before, angle: Math.PI / 2 }, after, "w");
  assert.equal(region.x, 45);
  assert.equal(region.y, -35);
});

test("duplicates keep native stacking when selected from the front of a family", () => {
  const a = paper("A", 0, 100, { peers: ["B"] }),
    b = paper("B", 15, 110, { ids: ["i"], peers: ["A"] });
  let selected;
  const copies = new Layout([a, b, stroke("i", 20, 10)]).duplicate("B", true, (id) => (selected = id));
  assert.equal(selected, copies[1].id);
  assert.deepEqual(meta(copies[1]).ids, [copies[2].id]);
  assert.deepEqual(meta(copies[0]).peers, [selected]);
  assert.equal(topAt(copies.filter(isBox), { x: 60, y: 50 }).id, selected);
});
test("expanding an unlinked foreground masks ink and shrinking it restores the lower owner", () => {
  const back = paper("B", 0, 160, { ids: ["i"] });
  const narrow = paper("front", 0, 35, { linked: false }),
    wide = { ...narrow, width: 85 };
  const resize = (scene, before) => assign(scene, { targets: ["front"], edge: { side: "e", before } });
  const masked = resize([back, wide, stroke("i", 55, 50)], narrow);
  assert.deepEqual(meta(masked[0]).ids, ["cut1"]);
  assert.deepEqual(meta(masked[1]).ids, []);
  const shown = resize([masked[0], narrow, ...masked.slice(2)], wide);
  assert.deepEqual(new Set(meta(shown[0]).ids), new Set(["i", "cut1"]));
  assert.equal(shown.length, 4);
});
