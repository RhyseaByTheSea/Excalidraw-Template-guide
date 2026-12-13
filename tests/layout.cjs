const test = require("node:test"),
  assert = require("node:assert/strict");
const { Layout } = require("../build/layout.js");
const { meta, patch } = require("../build/scene.js");
const { defaults } = require("../build/patterns.js");
const {
  adjacent,
  blocked,
  center,
  intersects,
  findSnap,
  surrounds,
  touches,
  direction,
  mul,
} = require("../build/spatial.js");
const P = (x = 0, y = 0) => ({ x, y });
const paper = (id, x = 0, y = 0, width = 100, height = 100, g = {}, angle = 0) => ({
  id,
  x,
  y,
  width,
  height,
  angle,
  type: "rectangle",
  strokeWidth: 1,
  customData: { studyTemplate: { ...defaults("grid"), linked: true, owner: id, ...g } },
});
const ink = (id, x, y) => ({
  type: "freedraw",
  id,
  x,
  y,
  angle: 0,
  points: [
    [0, 0],
    [10, 10],
  ],
  width: 10,
  height: 10,
  strokeWidth: 1,
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + " ~= " + b);
const names = (l, id) =>
  l
    .family(id)
    .map((b) => b.id)
    .sort();
function snapshot(l) {
  return new Layout([...l.list, ...l.all.filter((e) => !meta(e)).map((e) => l.edits.get(e.id) || e)]);
}
function row() {
  const l = new Layout([
    paper("A"),
    paper("B", 100, 0, 100, 100, { ids: ["i"] }),
    paper("C", 200),
    ink("i", 130, 30),
  ]);
  l.connect("A", "B");
  l.connect("B", "C");
  return snapshot(l);
}
test("adjacent positions follow local axes and reject occupied slots", () => {
  for (const angle of [0, Math.PI / 3, -Math.PI / 2])
    for (const side of "ewns") {
      const a = paper("a", 40, 100, 240, 130, {}, angle),
        slot = adjacent(a, side);
      const b = { ...a, ...slot, id: "b" };
      assert.ok(touches(a, b, direction(a, side)));
      assert.equal(b.angle, angle);
      assert.equal(intersects(a, b), false);
      assert.equal(blocked(a, slot, [a, b]), true);
      assert.equal(blocked(a, slot, [a]), false);
    }
});
test("four worksheet cells keep different patterns, scale guides and preserve their shape", () => {
  const l = new Layout([]);
  for (const [id, x, y, pattern, target] of [
    ["A", 0, 0, "ruled"],
    ["B", 100, 0, "iso", "A"],
    ["C", 0, 100, "dots", "A"],
    ["D", 100, 100, "blank", "C"],
  ])
    l.insert(paper(id, x, y, 100, 100, { pattern }), target);
  const q = snapshot(l);
  q.transform("A", "se", P(), P(50, 50));
  assert.equal(q.changes.length, 4);
  assert.deepEqual(
    q.list.map((b) => meta(b).pattern),
    ["ruled", "iso", "dots", "blank"],
  );
  for (const b of q.list) {
    near(meta(b).scale, 1.5);
    near(b.width, 150);
  }
  near(q.get("D").x, 150);
  near(q.get("D").y, 150);
});
test("disconnected families merge in place then separate at the chosen vertex", () => {
  const l = row();
  l.insert(paper("X", 850));
  l.insert(paper("Y", 990), "X");
  l.connect("C", "X");
  assert.equal(names(l, "A").length, 5);
  assert.equal(l.get("X").x, 850);
  l.unlink("C");
  assert.deepEqual(names(l, "A"), ["A", "B"]);
  assert.deepEqual(names(l, "X"), ["X", "Y"]);
  l.unlink("X", true);
  assert.deepEqual(names(l, "Y"), ["Y"]);
});
test("unlinking the middle of a row breaks the chain and retains ink. Deletion also breaks it", () => {
  const l = row();
  l.unlink("B");
  for (const id of "ABC") assert.deepEqual(names(l, id), [id]);
  assert.deepEqual(meta(l.get("B")).ids, ["i"]);
  const q = row();
  q.remove("B");
  assert.deepEqual(names(q, "A"), ["A"]);
  assert.deepEqual(names(q, "C"), ["C"]);
});
test("a shared side moves the chain with its own contents in each direction", () => {
  for (const distance of [44, -35]) {
    const l = row();
    l.transform("A", "e", P(), P(distance, 12));
    near(l.get("A").width, 100 + distance);
    near(l.get("C").x, 200 + distance);
    near(l.get("B").width, 100);
    near(l.edits.get("i").x, 130 + distance);
    near(l.edits.get("i").width, 10);
  }
  const q = row();
  q.transform("C", "w", P(), P(-40));
  near(q.get("A").x, -40);
  near(q.get("C").x, 160);
});
test("a non-touching family member limits travel without moving", () => {
  const l = row();
  l.insert(paper("far", 400), "C");
  const m = snapshot(l);
  m.transform("A", "e", P(), P(500));
  near(m.get("far").x, 400);
  near(m.get("C").x, 300);
  near(m.get("A").width, 200);
});
test("rotated touching edges push along the rotated normal", () => {
  const a = paper("a", 0, 0, 80, 40, {}, Math.PI / 4),
    b = { ...paper("b"), ...adjacent(a, "e") };
  const l = new Layout([a, b]);
  l.connect("a", "b");
  const v = mul(direction(a, "e"), 20);
  l.transform("a", "e", P(), v);
  near(l.get("b").y, b.y + v.y);
  near(l.get("a").width, 100);
});
test("snapping uses screen distance, aligns edges, and excludes mere corner contact or skew", () => {
  for (const z of [0.5, 1, 4]) {
    const a = paper("a"),
      b = paper("b", 100 + 13 / z, 2, 80);
    const snap = findSnap([a], [b], 14 / z);
    near(snap.offset.x, 13 / z);
    near(snap.offset.y, 2);
    assert.equal(findSnap([a], [{ ...b, x: 100 + 15 / z }], 14 / z), null);
    assert.equal(findSnap([a], [{ ...b, y: 100 }], 14 / z), null);
    assert.equal(findSnap([a], [{ ...b, angle: 0.2 }], 14 / z), null);
  }
});
test("a moving family snaps as one, keeping linked stroke offsets", () => {
  const l = row();
  l.insert(paper("target", 360, 2));
  const q = snapshot(l);
  q.transform("A", "move", P(), P(53));
  const s = q.snap("A", 14);
  assert.equal(s.moving, "C");
  q.finishMove("A", 14, s);
  near(q.get("A").x, 60);
  near(q.edits.get("i").x, 190);
  near(q.get("C").y, 2);
  assert.equal(q.family("target").length, 4);
});
test("unlink suppression ends only after moving away", () => {
  const l = row();
  l.unlink("A");
  const q = snapshot(l);
  q.transform("A", "move", P(), P(-4));
  assert.equal(q.snap("A", 14), null);
  q.finishMove("A", 14);
  const r = snapshot(q);
  r.transform("A", "move", P(), P(-22));
  r.finishMove("A", 14);
  const v = snapshot(r);
  v.transform("A", "move", P(), P(25));
  assert.equal(v.snap("A", 14).target, "B");
});
test("a new linked border captures enclosed ink and transfers ownership to a smaller linked paper", () => {
  const l = new Layout([ink("i", 30, 30), ink("edge", 96, 80)]);
  l.insert(paper("outer"));
  assert.deepEqual(meta(l.get("outer")).ids, ["i"]);
  l.insert(paper("inner", 10, 10, 50, 50));
  assert.deepEqual(meta(l.get("inner")).ids, ["i"]);
  assert.deepEqual(meta(l.get("outer")).ids, []);
  assert.equal(meta(l.get("inner")).parent, "outer");
});
function nested() {
  const l = new Layout([ink("i", 35, 35)]);
  l.insert(paper("tiny", 30, 30, 30, 30));
  l.insert(paper("outer", 0, 0, 150, 150));
  l.insert(paper("middle", 15, 15, 100, 100));
  return snapshot(l);
}
test("multi-level nesting chooses nearest parent and transforms every element once", () => {
  const l = nested();
  assert.equal(meta(l.get("tiny")).parent, "middle");
  assert.equal(meta(l.get("middle")).parent, "outer");
  assert.equal(l.connect("tiny", "outer"), false);
  l.transform("outer", "se", P(), P(150, 150));
  assert.equal(l.changes.length, 4);
  near(l.edits.get("i").x, 70);
  const v = snapshot(l);
  v.transform("outer", "rotate", P(300, 150), P(150, 300));
  near(center(v.get("tiny")).x, 210);
  near(center(v.get("tiny")).y, 90);
  near(v.edits.get("i").angle, Math.PI / 2);
});
test("inner movement is independent, crossing the outer border detaches, re-entry attaches", () => {
  const l = nested();
  l.transform("middle", "move", P(), P(88, 0));
  l.finishMove("middle", 14);
  assert.equal(meta(l.get("middle")).parent, null);
  near(l.get("outer").x, 0);
  near(l.edits.get("i").x, 123);
  const v = snapshot(l);
  v.transform("middle", "move", P(), P(-88));
  v.finishMove("middle", 14);
  assert.equal(meta(v.get("middle")).parent, "outer");
});
test("unlinking parent releases only its children. Side extension leaves children in place", () => {
  const l = nested();
  l.transform("outer", "w", P(), P(-80));
  assert.equal(l.changes.length, 1);
  l.toggleContents("outer");
  assert.equal(meta(l.get("middle")).parent, null);
  assert.equal(meta(l.get("tiny")).parent, "middle");
  assert.deepEqual(meta(l.get("tiny")).ids, ["i"]);
});
test("a container must fit the entire child family and cycles are rejected", () => {
  const l = row();
  l.insert(paper("outer", -20, -20, 255, 150));
  assert.equal(meta(l.get("A")).parent ?? null, null);
  l.insert(paper("large", -50, -50, 450, 300));
  for (const id of "ABC") assert.equal(meta(l.get(id)).parent, "large");
  assert.equal(l.connect("B", "large"), false);
});
test("a locked member cancels all motion and a detached drawing stays stationary", () => {
  const l = row();
  l.set("C", { positionLocked: true });
  const v = snapshot(l);
  assert.equal(v.transform("A", "move", P(), P(40)).id, "C");
  assert.equal(v.changes.length, 0);
  assert.equal(v.transform("A", "e", P(), P(40)).id, "C");
  assert.equal(v.changes.length, 0);
  const q = row();
  q.toggleContents("B");
  const r = snapshot(q);
  r.transform("A", "se", P(), P(50, 50));
  assert.equal(r.edits.has("i"), false);
  near(r.get("C").x, 300);
});
test("duplication and JSON round trip preserve internal peers, parents and drawing IDs only", () => {
  const l = row();
  l.insert(paper("outer", -50, -50, 500, 300));
  const copies = l.duplicate("outer");
  const restored = new Layout(JSON.parse(JSON.stringify(copies)));
  const [o, a, b, c, i] = copies;
  assert.equal(restored.family(a.id).length, 3);
  assert.equal(meta(c).parent, o.id);
  assert.deepEqual(meta(b).ids, [i.id]);
  for (const e of copies) assert.ok(!l.all.some((x) => x.id === e.id));
});
test("old unlinked paper keeps fixed grid spacing and does not grab notes", () => {
  const l = new Layout([ink("i", 5, 5)]);
  l.insert(paper("old", 0, 0, 100, 100, { linked: false }));
  l.transform("old", "se", P(), P(25, 50));
  near(l.get("old").height, 150);
  near(meta(l.get("old")).scale, 1);
  assert.deepEqual(meta(l.get("old")).ids, []);
});
test("a second direct link keeps the outer boxes connected after detaching the middle", () => {
  const l = row();
  assert.equal(l.connect("A", "C"), true);
  l.unlink("B");
  assert.deepEqual(names(l, "A"), ["A", "C"]);
});
test("leaving and re-entering snap distance in the same gesture permits relinking", () => {
  const l = row();
  l.unlink("A");
  const released = new Set();
  const away = snapshot(l);
  away.transform("A", "move", P(), P(-40));
  away.checkSeparation("A", 14, released);
  const back = snapshot(l);
  back.transform("A", "move", P(), P(-4));
  const s = back.snap("A", 14, released);
  assert.equal(s.target, "B");
  back.finishMove("A", 14, s, released);
  assert.equal(back.family("A").length, 3);
});
test("a manual link cannot create a parent cycle and detached ink stays out of a family copy", () => {
  const l = nested();
  assert.equal(l.connect("middle", "outer"), false);
  l.toggleContents("tiny");
  assert.equal(l.duplicate("outer").length, 3);
});
test("enclosure wins over an outside snap target", () => {
  const l = new Layout([paper("frame", 0, 0, 200, 200), paper("near", 202, 30)]);
  const a = paper("inner", 95, 30);
  l.put(a);
  assert.equal(l.snap("inner", 14), null);
  l.reparent("inner");
  assert.equal(meta(l.get("inner")).parent, "frame");
});
