const test = require("node:test");
const assert = require("node:assert/strict");
const { Expansion } = require("../build/expansion.js");
const { world, local } = require("../build/geometry.js");
const { meta, Scene } = require("../build/scene.js");
const { defaults, nearbyRows } = require("../build/patterns.js");
const { direction } = require("../build/spatial.js");

const P = (x, y) => ({ x, y });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + " ≠ " + b);
const paper = (id, x = 0, y = 0, fields = {}, angle = 0, width = 210, height = 240) => ({
  id,
  x,
  y,
  width,
  height,
  angle,
  type: "rectangle",
  locked: true,
  version: 7,
  versionNonce: 5,
  strokeWidth: 1,
  customData: {
    studyTemplate: { ...defaults("ruled"), owner: id, linked: true, titleEnabled: false, ...fields },
  },
});
const note = (id, x, y, w = 12, h = 12) => ({
  type: "text",
  id,
  x,
  y,
  width: w,
  height: h,
  fontSize: 14,
  angle: 0,
  version: 3,
  versionNonce: 44,
});
const ink = (id, x, y, dx, dy, extra = {}) => ({
  ...note(id, x, y, Math.abs(dx), Math.abs(dy)),
  type: "freedraw",
  strokeWidth: 1,
  points: [
    [0, 0],
    [dx, dy],
  ],
  pressures: [0.1, 0.9],
  ...extra,
});
const get = (scene, id) => scene.find((e) => e.id === id);
const apply = (all, start, distance, mode = "empty") => {
  const plan = new Expansion(all, start, mode);
  const r = plan.preview(distance);
  assert.ifError(plan.issue);
  assert.equal(r.changes.length, new Set(r.changes.map((e) => e.id)).size);
  return all.map((e) => get(r.changes, e.id) || e);
};
const firstRow = (b, y) => nearbyRows(b, y).sort((a, c) => Math.abs(a - y) - Math.abs(c - y))[0];

test("insertion is an absolute snapshot preview, preserves original stroke geometry and moves the entire canvas", () => {
  const box = paper("p", 0, 0, { ids: ["A", "B"] });
  const upper = ink("A", 35, 21, 17, 20),
    lower = ink("B", 35, 65, 14, 10);
  const text = note("text", 12000, 36000),
    loose = note("top", 905, -20);
  const deleted = { ...lower, id: "discard", isDeleted: true, locked: true };
  const edge = {
    ...lower,
    id: "edge",
    locked: true,
    type: "line",
    customData: { studyBorder: { owner: box.id } },
  };
  const all = [box, upper, lower, text, loose, deleted, edge],
    old = JSON.stringify(all);
  const plan = new Expansion(all, P(80, 50), "empty");
  assert.equal(plan.step, 0);
  for (const d of [0, -42, NaN]) assert.deepEqual(plan.preview(d).changes, []);
  for (const d of [100, 14.5, 77.125]) {
    const { changes, distance } = plan.preview(d);
    assert.ifError(plan.issue);
    assert.equal(distance, d);
    assert.deepEqual(
      changes.map((e) => e.id),
      ["p", "B", "text"],
    );
    const b = get(changes, "p"),
      moved = get(changes, "B");
    assert.equal(b.height, 240 + d);
    assert.equal(b.y, 0);
    assert.equal(b.width, box.width);
    assert.deepEqual(meta(b).ids, ["A", "B"]);
    assert.equal(firstRow(b, 44), 44);
    assert.equal(firstRow(b, 76 + d), 76 + d);
    assert.deepEqual(moved, { ...lower, y: lower.y + d });
    assert.equal(moved.points, lower.points);
    assert.equal(moved.pressures, lower.pressures);
    assert.deepEqual(get(changes, "text"), { ...text, y: 36000 + d });
    assert.equal(JSON.stringify(all), old);
  }
});

test("bare canvas chooses nearest crossed writing pitch with free fallback and skips incompatible diagram pitches", () => {
  const plain = paper("left", 0, 0, { sy: 30 });
  const right = paper("right", 320, 0, { sy: 18 });
  const grid = paper("grid", 700, 0, { pattern: "grid", sy: 24 });
  const plan = new Expansion([plain, right, grid], P(310, 100), "ruled");
  assert.equal(plan.step, 18);
  assert.equal(plan.preview(8).distance, 0);
  const { changes, distance } = plan.preview(41);
  assert.equal(distance, 36);
  assert.deepEqual(
    changes.map((e) => meta(e).expansionRegions[0].mode),
    ["empty", "ruled", "empty"],
  );
  const free = new Expansion([grid, note("t", 0, 200)], P(10, 100), "ruled");
  assert.equal(free.step, 0);
  assert.equal(free.preview(13.25).distance, 13.25);
  const iso = paper("iso", 0, 0, { pattern: "iso", sx: 24 });
  near(new Expansion([iso], P(2, 91), "ruled").step, 24 * Math.sqrt(3));
});

test("descenders move their original row, detached dot and neighbouring letters, without disturbing the preceding row", () => {
  const all = [
    paper("p", 0, 0, { ids: ["prior", "stem", "dot", "y", "last"] }),
    ink("prior", 30, 27, 12, 16),
    ink("dot", 41, 53, 1, 1),
    ink("stem", 41, 61, 0, 14),
    ink("y", 52, 60, 10, 24),
    ink("last", 72, 61, 10, 14),
  ];
  const plan = new Expansion(all, P(151, 80), "ruled");
  assert.ok(plan.boundary.y > 44 && plan.boundary.y < 53);
  const { changes } = plan.preview(61);
  assert.equal(get(changes, "prior"), undefined);
  for (const i of all.slice(2)) assert.equal(get(changes, i.id).y, i.y + 64);
  assert.equal(firstRow(get(changes, "p"), 140), 140);
  const moved = all.map((i) => get(changes, i.id) || i);
  const again = apply(JSON.parse(JSON.stringify(moved)), P(150, 144), 20);
  for (const i of all.slice(2)) assert.equal(get(again, i.id).y, i.y + 84);
  assert.equal(firstRow(again[0], 160), 160);
});

test("insertions above, within and below older regions retain offsets after restoring the scene", () => {
  const original = [paper("p", 0, 0, { ids: ["i"] }), ink("i", 55, 125, -17, 13)];
  let state = apply(original, P(42, 84), 50);
  state = apply(state, P(42, 107), 32, "ruled");
  state = apply(state, P(42, 50), 26);
  state = apply(JSON.parse(JSON.stringify(state)), P(50, 266), 64, "ruled");
  assert.equal(state[0].height, 240 + 50 + 32 + 26 + 64);
  assert.equal(state[1].y, 125 + 50 + 32 + 26);
  assert.equal(firstRow(state[0], 248), 248);
  assert.equal(nearbyRows(state[0], 248).includes(248), true);
});

test("rotated cells expand in their own direction while canvas notes translate vertically", () => {
  const angle = Math.PI / 5;
  const a = paper("a", 0, 0, { ids: ["i"], peers: ["b"] }, angle),
    b = paper("b", 180, 120, { ids: ["j"], peers: ["a"] }, -angle);
  const ip = world(a, P(30, 190)),
    jp = world(b, P(50, 185));
  const i = { ...ink("i", ip.x, ip.y, 10, 0), type: "line" },
    j = { ...ink("j", jp.x, jp.y, 10, 0), type: "line" };
  const noteBelow = note("canvas", -50, 1250);
  const start = world(a, P(90, 120)),
    all = [a, b, i, j, noteBelow];
  const plan = new Expansion(all, start, "empty");
  near(plan.axis.x, -Math.sin(angle));
  near(plan.axis.y, Math.cos(angle));
  const moved = apply(all, start, 72);
  for (const [box, item] of [
    [a, i],
    [b, j],
  ]) {
    const out = get(moved, box.id),
      next = get(moved, item.id);
    assert.equal(out.height, box.height + 72);
    const top = world(box, P(0, 0)),
      topNext = world(out, P(0, 0));
    near(top.x, topNext.x);
    near(top.y, topNext.y);
    near(local(out, next).y, local(box, item).y + 72);
    near(local(out, next).x, local(box, item).x);
    assert.deepEqual(meta(out).peers, meta(box).peers);
    assert.equal(meta(out).expansionRegions.length, 1);
  }
  assert.deepEqual(moved[4], { ...noteBelow, y: 1322 });
});

test("nested and unlinked templates expand and translate once, retaining IDs and links", () => {
  const outer = paper("outer", -30, -30, { pattern: "blank" }, 0, 510, 550);
  const upper = paper("upper", 0, 0, { parent: "outer", linked: false, ids: [], peers: ["lower"] });
  const lower = paper("lower", 0, 240, { parent: "outer", ids: ["t"], peers: ["upper"] });
  const a = ink("loose", 10, 161, 15, 12),
    t = note("t", 40, 282);
  const changed = apply([outer, upper, lower, a, t], P(100, 120), 52);
  assert.equal(changed[0].height, 602);
  assert.equal(changed[1].height, 292);
  assert.equal(changed[2].height, 240);
  assert.equal(changed[2].y, 292);
  assert.equal(changed[3].y, 213);
  assert.equal(changed[4].y, 334);
  assert.deepEqual(meta(changed[1]).ids, []);
  assert.equal(meta(changed[2]).parent, "outer");
  assert.equal(meta(changed[1]).linked, false);
});

test("groups, native frames, labels, connectors and crossing paths move intact even when only part lies below", () => {
  const head = { ...note("head", 0, 10), groupIds: ["G"] };
  const label = { ...note("label", 50, 16), containerId: "head" };
  const group = { ...note("group", 100, 28), groupIds: ["G"] };
  const frame = { ...note("frame", 5, 35, 120, 80), type: "frame" };
  const arrow = {
    ...ink("arrow", 0, 10, 30, 40),
    type: "arrow",
    startBinding: { elementId: "group" },
    endBinding: { elementId: "frame" },
  };
  const member = { ...note("member", 20, 45), frameId: "frame" };
  const path = ink("cross", 200, 145, -24, -84),
    above = ink("above", 140, 60, 10, -19);
  const all = [head, label, group, frame, arrow, member, path, above],
    changed = apply(all, P(42, 98), 35);
  for (const e of all.slice(0, -1)) assert.deepEqual(get(changed, e.id), { ...e, y: e.y + 35 });
  assert.equal(changed.at(-1), above);
});

test("an already split stroke crossing onto the canvas cannot be torn apart by expansion", () => {
  const b = paper("b", 0, 0, { pattern: "blank", ids: ["inside"] });
  const inside = ink("inside", 180, 74, 30, 9, { seed: 13 }),
    outside = ink("outside", 210, 83, 25, 49, { seed: 13 });
  const out = apply([b, inside, outside], P(65, 100), 30);
  assert.equal(out[1].y, 104);
  assert.equal(out[2].y, 113);
  const tilted = paper("tilted", 0, 0, { pattern: "blank", ids: ["inside"] }, Math.PI / 5);
  const far = {
    ...outside,
    width: 125,
    points: [
      [0, 0],
      [125, 129],
    ],
  };
  const plan = new Expansion([tilted, inside, far], P(60, 10), "empty");
  assert.equal(plan.preview(52).changes.length, 0);
  assert.match(plan.issue.message, /connected artwork/);
});

test("locks block the entire update and identify the actual locked record", () => {
  const a = paper("a"),
    b = paper("b", 0, 285, { positionLocked: true });
  const t = { ...note("locked", 5000, 4000), locked: true };
  for (const lock of [b, t]) {
    const plan = new Expansion([a, lock], P(14, 100), "empty");
    assert.deepEqual(plan.preview(99).changes, []);
    assert.equal(plan.issue.element.id, lock.id);
    assert.match(plan.issue.message, /Unlock/);
  }
  assert.equal(apply([a, { ...t, y: -200 }], P(30, 80), 14)[0].height, 254);
});

test("a differently tilted child may expand until its parent would no longer contain it", () => {
  const outer = paper("outer", 0, 0, { pattern: "blank" }, 0, 320, 420);
  const inner = paper("inner", 70, 80, { parent: "outer" }, Math.PI / 6, 170, 165);
  const p = new Expansion([outer, inner], P(85, 130), "empty");
  assert.equal(p.preview(10).changes.length, 2);
  assert.deepEqual(p.preview(400).changes, []);
  assert.equal(p.issue.element.id, "inner");
  assert.equal(p.preview(10).changes.length, 2);
  assert.ifError(p.issue);
});

test("the expansion transaction commits exactly once and leaves element IDs and drawing order alone", () => {
  const b = paper("box", 0, 0, { ids: ["i"] }),
    e = ink("i", 10, 115, 16, 104);
  const events = [],
    all = [e, b];
  const api = {
    getSceneElementsIncludingDeleted: () => all,
    getAppState: () => ({}),
    updateScene: (change) => events.push(change),
  };
  const scene = new Scene({ excalidrawAPI: api }, api, {});
  const op = new Expansion(all, P(50, 150), "empty");
  op.preview(120);
  op.preview(30);
  assert.equal(events.length, 0);
  scene.commit(op.preview(40).changes);
  assert.equal(events.length, 1);
  assert.equal(events[0].captureUpdate, "IMMEDIATELY");
  assert.deepEqual(
    events[0].elements.map((e) => e.id),
    ["i", "box"],
  );
  assert.equal(events[0].elements[0].points, e.points);
  assert.deepEqual(meta(events[0].elements[1]).ids, ["i"]);
});

test("preview culling only skips drawing shifts and never affects the committed scene", () => {
  const a = paper("a"),
    b = paper("b", 2000, 760, { ids: ["i"] }, Math.PI / 3);
  const i = ink("i", 2040, 810, 8, 12),
    loose = note("outside", 700, 210);
  const plan = new Expansion([a, b, i, loose], P(30, 110), "empty");
  const full = plan.preview(41),
    calls = [];
  const filtered = plan.preview(41, (e, x, y) => {
    calls.push(e.id);
    const n = e === i ? direction(b, "s") : P(0, 1);
    near(x, n.x * 41);
    near(y, n.y * 41);
    return e === loose;
  });
  assert.deepEqual(calls, ["i", "outside"]);
  assert.deepEqual(
    filtered.changes,
    full.changes.filter((e) => e.id !== "i"),
  );
  assert.deepEqual(plan.preview(41), full);
  assert.equal(full.changes.length, 4);
});

test("guide under an attached label moves together with its crossing shape", () => {
  const paperA = paper("p", 0, 0, { ids: ["box", "label"] });
  const box = {
    ...note("box", 51, 53, 89, 92),
    type: "rectangle",
    boundElements: [{ type: "text", id: "label" }],
  };
  const label = { ...note("label", 62, 60, 51, 15), containerId: "box" };
  const all = [paperA, box, label];
  const after = apply(all, P(92, 114), 67);
  assert.equal(after[1].y, box.y + 67);
  assert.equal(after[2].y, label.y + 67);
  assert.equal(firstRow(after[0], 143), 143);
});
