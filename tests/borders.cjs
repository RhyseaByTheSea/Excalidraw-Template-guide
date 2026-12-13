const test = require("node:test");
const assert = require("node:assert/strict");
const {
  styled,
  logical,
  colourOf,
  reconcile,
  inherit,
  segments,
  changedSeams,
} = require("../build/borders.js");
const { Layout } = require("../build/layout.js");
const { meta } = require("../build/scene.js");
const { adjacent } = require("../build/spatial.js");
const box = (id, x, peers = [], more = {}) => ({
  id,
  x,
  y: 0,
  width: 100,
  height: 100,
  angle: 0,
  version: 1,
  type: "rectangle",
  strokeWidth: 2,
  strokeColor: "#114477",
  strokeStyle: "solid",
  customData: {
    studyTemplate: {
      owner: id,
      pattern: "ruled",
      ids: [],
      linked: true,
      scale: 1,
      peers,
      showInternal: false,
    },
  },
  ...more,
});
const pair = () => [box("a", 0, ["b"]), box("b", 100, ["a"])];
test("insertion repaints only stationary neighbours whose exposed border actually changes", () => {
  const [a, b] = pair();
  const grown = new Map([[a.id, { ...a, height: 160 }]]);
  assert.deepEqual(changedSeams([a, b], grown), []);
  const taller = { ...b, height: 230 };
  assert.deepEqual(changedSeams([a, taller], grown), [taller]);
  assert.deepEqual(changedSeams([a, taller, box("free", -100, [], { height: 230 })], grown), [taller]);
  assert.equal(taller.height, 230);
});
const lines = (scene) => scene.filter((e) => e.customData?.studyBorder && !e.isDeleted);
const get = (scene, id) => scene.find((e) => e.id === id);
function factory() {
  let n = 0;
  return {
    addLine: () => "line" + ++n,
    getElement: (id) => ({ type: "line", id, version: 1 }),
    clear: () => {},
  };
}
const length = (edges) => edges.reduce((sum, [a, b]) => sum + Math.hypot(a.x - b.x, a.y - b.y), 0);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + " != " + b);

test("per-property edits preserve other border properties, guide settings, ink and visibility", () => {
  const a = box("a", 0),
    b = box("b", 100, [], { strokeStyle: "dotted", strokeWidth: 6 });
  const hidden = styled(b, { visible: false });
  const [x, y] = [a, hidden].map((e) => styled(e, { strokeColor: "#ee4433" }));
  assert.equal(x.strokeWidth, 2);
  assert.deepEqual(logical(y), { strokeStyle: "dotted", strokeWidth: 6, strokeColor: "transparent" });
  assert.equal(colourOf(y), "#ee4433");
  assert.equal(logical(styled(y, { visible: true })).strokeColor, "#ee4433");
  assert.deepEqual(meta(x), meta(a));
  assert.equal(meta(y).pattern, "ruled");
  assert.equal(b.strokeColor, "#114477");
});
test("mixed families keep their common edge unless both sides opt out", () => {
  const [a, b] = pair(),
    c = styled(b, { showInternal: true });
  assert.equal(segments(a, [a, c]).length, 4);
  assert.equal(segments(c, [a, c]).length, 4);
  assert.equal(segments(b, [a, b]).length, 3);
  const separated = { ...b, x: 100.1 };
  assert.equal(segments(a, [a, separated]).length, 4);
  assert.equal(segments(a, [a, { ...b, y: 100 }]).length, 4);
  assert.equal(segments(a, [a, box("b", 100)]).length, 4);
});
test("partial, overlapping intervals subtract once, preserving exposed runs", () => {
  const a = box("a", 0, ["b", "c", "d"]);
  const b = box("b", 100, ["a"], { y: 15, height: 30 });
  const c = box("c", 100, ["a"], { y: 35, height: 20 });
  const d = box("d", 100, ["a"], { y: 80, height: 20 });
  const edges = segments(a, [b, d, a, c]).filter(([s, t]) => s.x === 100 && t.x === 100);
  assert.deepEqual(
    edges.map(([s, t]) => [s.y, t.y]),
    [
      [0, 15],
      [55, 80],
    ],
  );
});
test("a rotated worksheet removes every internal seam, including indirect neighbours", () => {
  const a = box("a", 0, ["b"], { angle: Math.PI / 5 });
  const b = box("b", 0, ["a", "c"], adjacent(a, "e"));
  const c = box("c", 0, ["b", "d"], adjacent(b, "s"));
  const d = box("d", 0, ["c"], adjacent(c, "w"));
  const all = [a, b, c, d];
  for (const e of all) near(length(segments(e, all)), 200);
  const l = [a, b, c];
  near(
    l.reduce((n, e) => n + length(segments(e, l)), 0),
    800,
  );
});
test("enclosed and touching unrelated papers retain their own outline", () => {
  const parent = box("a", 0),
    inner = box("b", 10, [], { width: 40, height: 40, y: 10 });
  meta(inner).parent = parent.id;
  const other = box("c", 50, [], { width: 40, height: 40, y: 10 });
  meta(other).parent = parent.id;
  const scene = [parent, inner, other];
  assert.equal(reconcile(scene, factory()), scene);
  near(length(segments(inner, scene)), 160);
});
test("line reconciliation preserves a stable native scene, locked segments and old tombstones", () => {
  const ea = factory(),
    ink = { id: "note", type: "freedraw" },
    old = { id: "old", isDeleted: true, type: "line" };
  const original = [ink, old, ...pair()],
    before = structuredClone(original);
  const scene = reconcile(original, ea);
  assert.deepEqual(original, before);
  assert.equal(lines(scene).length, 6);
  assert.deepEqual(
    scene.filter((e) => !e.customData?.studyBorder).map((e) => e.id),
    ["note", "old", "a", "b"],
  );
  assert.equal(scene[6], ink);
  assert.equal(scene[7], old);
  for (const e of lines(scene)) {
    assert.equal(e.locked, true);
    assert.equal(e.roughness, 0);
    assert.equal(e.strokeWidth, 2);
  }
  assert.equal(get(scene, "a").strokeColor, "transparent");
  assert.equal(logical(get(scene, "a")).strokeColor, "#114477");
  assert.equal(reconcile(scene, ea), scene);
  assert.deepEqual(reconcile(JSON.parse(JSON.stringify(scene)), ea), scene);
});
test("native lines follow transform and style changes, disappear on unlink or deletion and keep IDs", () => {
  const ea = factory(),
    scene = reconcile(pair(), ea);
  const moved = reconcile(
    scene.map((e) => (e.type === "rectangle" ? styled({ ...e, x: e.x + 17 }, { strokeWidth: 4 }) : e)),
    ea,
  );
  assert.deepEqual(
    lines(moved).map((e) => e.id),
    lines(scene).map((e) => e.id),
  );
  assert.equal(lines(moved)[0].x, 17);
  assert.equal(lines(moved)[0].strokeWidth, 4);
  const l = new Layout(moved);
  l.unlink("b");
  const unlink = reconcile(
    moved.map((e) => l.get(e.id) || e),
    ea,
  );
  assert.equal(lines(unlink).length, 0);
  assert.equal(get(unlink, "a").strokeColor, "#114477");
  assert.equal(get(unlink, "b").strokeColor, "#114477");
  const deleted = reconcile(
    moved.map((e) => (e.id === "a" ? { ...e, isDeleted: true } : e)),
    ea,
  );
  assert.equal(lines(deleted).length, 0);
  assert.equal(get(deleted, "b").strokeColor, "#114477");
  assert.equal(reconcile(scene, ea), scene);
});
test("family and single copies retain logical strokes and never share generated records", () => {
  const ea = factory(),
    scene = reconcile(pair(), ea),
    l = new Layout(scene);
  const copies = l.duplicate("a"),
    standalone = l.duplicate("a", false);
  const result = reconcile([...scene, ...copies, ...standalone], ea);
  assert.equal(lines(result).length, 12);
  assert.equal(new Set(lines(result).map((e) => e.id)).size, 12);
  assert.equal(get(result, standalone[0].id).strokeColor, "#114477");
  assert.equal(lines(result).filter((e) => e.customData.studyBorder.owner === copies[0].id).length, 3);
  const stale = { ...lines(result)[0], id: "nativeCopy" };
  assert.equal(get(reconcile([...result, stale], ea), stale.id).isDeleted, true);
});
test("whole box hiding survives divider toggles and can restore the remembered colour", () => {
  const ea = factory(),
    scene = reconcile(pair(), ea);
  const hidden = reconcile(
    scene.map((e) => (e.id === "a" ? styled(e, { visible: false }) : e)),
    ea,
  );
  assert.equal(lines(hidden).length, 3);
  assert.equal(logical(get(hidden, "a")).strokeColor, "transparent");
  const shown = reconcile(
    hidden.map((e) => (e.id === "a" ? styled(e, { visible: true }) : e)),
    ea,
  );
  assert.equal(lines(shown).length, 6);
  assert.equal(logical(get(shown, "a")).strokeColor, "#114477");
});
test("new members inherit the receiving paper's border without changing the pattern", () => {
  const ea = factory(),
    family = reconcile(pair(), ea),
    target = box("c", 400, [], { strokeColor: "#000000" });
  meta(target).pattern = "blank";
  const l = new Layout([...family, target]);
  inherit(l, "b", "c", "c");
  assert.deepEqual(logical(l.get("c")), logical(l.get("b")));
  assert.equal(meta(l.get("c")).showInternal, false);
  assert.equal(meta(l.get("c")).pattern, "blank");
  const singles = new Layout([box("q", 0), target]);
  inherit(singles, "q", "c", "c");
  assert.equal(logical(singles.get("q")).strokeColor, "#000000");
  const both = new Layout([...family, box("c", 400, ["d"]), box("d", 500, ["c"])]);
  inherit(both, "b", "c", "c");
  assert.deepEqual(both.changes, []);
});
