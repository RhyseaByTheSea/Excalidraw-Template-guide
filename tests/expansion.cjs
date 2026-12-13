const test = require("node:test");
const assert = require("node:assert/strict");
const { Expansion } = require("../build/expansion.js");
const { world, local } = require("../build/geometry.js");
const { meta, Scene } = require("../build/scene.js");
const { defaults, nearbyRows } = require("../build/patterns.js");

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

test("local previews use the original snapshot and preserve stroke geometry, pressure and ownership", () => {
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
    assert.deepEqual(changes.map((e) => e.id).sort(), ["B", "p"]);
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
    assert.equal(JSON.stringify(all), old);
  }
});

test("starting in the gap between papers never inserts space, even in ruled mode", () => {
  const plain = paper("left", 0, 0, { sy: 30 });
  const right = paper("right", 320, 0, { sy: 18 });
  const grid = paper("grid", 700, 0, { pattern: "grid", sy: 24 });
  const scene = [plain, right, grid, note("t", 310, 200)];
  for (const mode of ["ruled", "empty"]) {
    const bare = new Expansion(scene, P(310, 100), mode);
    assert.ok(!bare.target);
    assert.deepEqual(bare.preview(200).changes, []);
  }
});

test("ruled insertion uses only the selected paper's native pattern and spacing", () => {
  const plain = paper("left", 0, 0, { sy: 30 });
  const right = paper("right", 320, 0, { sy: 18, color: "#22aacc", weight: 3 });
  const grid = paper("grid", 700, 0, { pattern: "grid", sy: 24 });
  const plan = new Expansion([plain, right, grid], P(330, 100), "ruled");
  assert.equal(plan.step, 18);
  assert.equal(plan.preview(8).distance, 0);
  const { changes, distance } = plan.preview(41);
  assert.equal(distance, 36);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].id, "right");
  assert.deepEqual(meta(changes[0]), {
    ...meta(right),
    expansionRegions: [{ start: 100, height: 36, mode: "ruled" }],
  });
  const square = new Expansion([plain, right, grid], P(720, 100), "ruled");
  assert.equal(square.preview(45).distance, 48);
  const iso = paper("iso", 0, 0, { pattern: "iso", sx: 24 });
  near(new Expansion([iso], P(2, 91), "ruled").step, 24 * Math.sqrt(3));
});

test("expanding the right side of a worksheet leaves the adjoining grid and its drawing untouched", () => {
  const grid = paper("left", 0, 0, {
      pattern: "grid",
      sy: 24,
      peers: ["right"],
      ids: ["graph"],
      positionLocked: true,
    }),
    graph = ink("graph", 34, 117, 75, 63),
    right = paper("right", 210, 0, { peers: ["left"], ids: ["answer"] }),
    answer = ink("answer", 270, 128, 13, 10),
    below = note("below", 300, 270),
    other = note("other", 180, 270, 30);
  const all = [grid, graph, right, answer, below, other];
  for (const [mode, d] of [
    ["empty", 50],
    ["ruled", 64],
  ]) {
    const out = apply(all, P(290, 90), 50, mode);
    assert.equal(out[0], grid);
    assert.equal(out[1], graph);
    assert.equal(out[2].height, right.height + d);
    assert.equal(out[2].x, right.x);
    assert.deepEqual(meta(out[2]).peers, ["left"]);
    assert.deepEqual(out[3], { ...answer, y: 128 + d });
    assert.deepEqual(out[4], { ...below, y: 270 + d - 30 });
    assert.equal(out[5], other);
  }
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

test("a rotated target grows along its own axis and pushes only an intersecting object along that axis", () => {
  const angle = Math.PI / 5;
  const a = paper("a", 0, 0, { ids: ["i"], peers: ["b"] }, angle),
    b = paper("b", 400, 120, { ids: ["j"], peers: ["a"] }, -angle);
  const ip = world(a, P(30, 190)),
    jp = world(b, P(50, 185));
  const i = { ...ink("i", ip.x, ip.y, 10, 0), type: "line" },
    j = { ...ink("j", jp.x, jp.y, 10, 0), type: "line" };
  const center = world(a, P(35, 276));
  const obstacle = { ...note("canvas", center.x - 6, center.y - 6), angle };
  const start = world(a, P(90, 120)),
    all = [a, b, i, j, obstacle];
  const plan = new Expansion(all, start, "empty");
  near(plan.axis.x, -Math.sin(angle));
  near(plan.axis.y, Math.cos(angle));
  const moved = apply(all, start, 72);
  const [out, peer, next, peerInk, pushed] = moved;
  assert.equal(out.height, a.height + 72);
  const top = world(a, P(0, 0)),
    topNext = world(out, P(0, 0));
  near(top.x, topNext.x);
  near(top.y, topNext.y);
  near(local(out, next).y, local(a, i).y + 72);
  near(local(out, next).x, local(a, i).x);
  assert.deepEqual(meta(out).peers, meta(a).peers);
  assert.equal(meta(out).expansionRegions.length, 1);
  assert.equal(peer, b);
  assert.equal(peerInk, j);
  near(pushed.x, obstacle.x + plan.axis.x * 42);
  near(pushed.y, obstacle.y + plan.axis.y * 42);
});

test("nested templates exchange only the collision displacement and unlinked writing stays unlinked", () => {
  const outer = paper("outer", -30, -30, { pattern: "blank" }, 0, 510, 600);
  const upper = paper("upper", 0, 0, { parent: "outer", linked: false, ids: [], peers: ["lower"] });
  const lower = paper("lower", 0, 240, { parent: "outer", ids: ["t"], peers: ["upper"] });
  const a = ink("loose", 10, 161, 15, 12),
    t = note("t", 40, 282);
  const changed = apply([outer, upper, lower, a, t], P(100, 120), 52);
  assert.equal(changed[0], outer);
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
  const target = paper("p", -20, 0, { pattern: "blank" }, 0, 260);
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
  const all = [target, head, label, group, frame, arrow, member, path, above],
    changed = apply(all, P(42, 98), 35);
  for (const e of all.slice(1, -1)) assert.deepEqual(get(changed, e.id), { ...e, y: e.y + 35 });
  assert.equal(changed.at(-1), above);
});

test("the detached half of previously split handwriting remains outside the local insertion", () => {
  const b = paper("b", 0, 0, { pattern: "blank", ids: ["inside"] });
  const inside = ink("inside", 180, 74, 30, 9, { seed: 13 }),
    outside = ink("outside", 210, 83, 25, 49, { seed: 13 });
  const below = apply([b, inside, outside], P(65, 100), 30);
  assert.equal(below[1], inside);
  assert.equal(below[2], outside);
  const above = apply([b, inside, outside], P(65, 45), 30);
  assert.deepEqual(above[1], { ...inside, y: 104 });
  assert.equal(above[2], outside);
});

test("only a lock on the selected paper or its moving ink prevents any growth", () => {
  const a = paper("a"),
    b = paper("b", 0, 0, { positionLocked: true });
  const t = { ...note("locked", 50, 140), locked: true };
  for (const [all, lock] of [
    [[b], b],
    [[a, t], t],
  ]) {
    const plan = new Expansion(all, P(14, 100), "empty");
    assert.deepEqual(plan.preview(99).changes, []);
    assert.equal(plan.issue.element.id, lock.id);
  }
  for (const stationary of [
    { ...t, y: 12 },
    { ...t, x: 510, y: 245 },
  ])
    assert.equal(apply([a, stationary], P(30, 80), 14)[0].height, 254);
});

test("a tilted child detaches only beyond the parent border and a shorter drag restores the link", () => {
  const outer = paper("outer", 0, 0, { pattern: "blank" }, 0, 320, 420);
  const inner = paper("inner", 70, 80, { parent: "outer" }, Math.PI / 6, 170, 165);
  const p = new Expansion([outer, inner], world(inner, P(70, 80)), "empty");
  const before = p.preview(10);
  assert.equal(before.changes.length, 1);
  assert.equal(meta(before.changes[0]).parent, outer.id);
  const after = p.preview(400);
  assert.equal(after.changes.length, 1);
  assert.equal(after.changes[0].id, inner.id);
  assert.equal(after.changes[0].height, 565);
  assert.ok(!meta(after.changes[0]).parent);
  assert.deepEqual(p.preview(10), before);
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
    b = paper("b", 0, 256, { ids: ["i"] });
  const i = ink("i", 40, 310, 8, 12),
    loose = note("outside", 10, 502);
  const plan = new Expansion([a, b, i, loose], P(30, 110), "empty");
  const full = plan.preview(41),
    calls = [];
  const filtered = plan.preview(41, (e, x, y) => {
    calls.push(e.id);
    near(x, 0);
    near(y, e.id === "i" ? 25 : 19);
    return e.id === loose.id;
  });
  assert.deepEqual(calls.sort(), ["i", "outside"]);
  assert.deepEqual(
    filtered.changes,
    full.changes.filter((e) => e.id !== "i"),
  );
  assert.deepEqual(plan.preview(41), full);
  assert.equal(full.changes.length, 4);
});

test("the explicit selection overrides frontmost hit testing only within that template", () => {
  const outer = paper("outer", 0, 0, { pattern: "blank" }, 0, 360, 450),
    child = paper("child", 80, 100, { parent: "outer", ids: ["ink"] }),
    mark = ink("ink", 130, 230, 17, -15),
    all = [outer, child, mark];
  const start = P(140, 165);
  const front = new Expansion(all, start, "empty");
  assert.equal(front.target.id, child.id);
  const selected = new Expansion(all, start, "empty", outer.id);
  assert.equal(selected.target.id, outer.id);
  const { changes } = selected.preview(60);
  assert.equal(get(changes, outer.id).height, 510);
  assert.deepEqual(get(changes, child.id), { ...child, y: 160 });
  assert.deepEqual(get(changes, mark.id), { ...mark, y: 290 });
  assert.ok(!new Expansion(all, P(380, 165), "empty", outer.id).target);
});

test("each collision consumes its gap before the next object moves, including during drag reversal", () => {
  const a = paper("a"),
    first = note("first", 40, 270, 100, 40),
    second = note("second", 110, 322, 78, 12),
    third = note("third", 140, 344, 12, 12);
  const all = [a, third, second, first];
  const plan = new Expansion(all, P(84, 130), "empty");
  for (const d of [30, 50, 42, 41.5, 290, 7]) {
    const { changes } = plan.preview(d);
    assert.ifError(plan.issue);
    for (const [item, gap] of [
      [first, 30],
      [second, 42],
      [third, 52],
    ]) {
      const shifted = get(changes, item.id);
      if (d > gap) assert.deepEqual(shifted, { ...item, y: item.y + d - gap });
      else assert.equal(shifted, undefined);
    }
  }
});

test("converging collision chains translate a shared obstruction only once by the largest required shift", () => {
  const a = paper("a"),
    left = note("left", 30, 260, 55, 42),
    right = note("right", 120, 245, 55, 30),
    shelf = note("shelf", 40, 315, 110, 20);
  for (const all of [
    [a, left, right, shelf],
    [shelf, right, left, a],
  ]) {
    const out = apply(all, P(40, 90), 60);
    assert.equal(get(out, left.id).y, 300);
    assert.equal(get(out, right.id).y, 300);
    assert.equal(get(out, shelf.id).y, 342);
  }
});

test("a collision with a template moves its nested layout but leaves its family peer in place", () => {
  const a = paper("a"),
    b = paper("b", 50, 258, { ids: ["i"], peers: ["c"], pattern: "grid" }),
    c = paper("c", 260, 258, { peers: ["b"], positionLocked: true }),
    child = paper("child", 70, 345, { parent: "b", ids: ["label"] }, 0, 120, 75),
    label = note("label", 110, 355),
    i = ink("i", 60, 285, 18, 22),
    all = [a, b, c, child, label, i];
  const out = apply(all, P(30, 65), 52);
  assert.equal(out[2], c);
  for (const e of [b, child, label, i]) assert.deepEqual(get(out, e.id), { ...e, y: e.y + 34 });
});

test("contact with protruding linked artwork moves its owner even when the box itself is beside the target", () => {
  const a = paper("a"),
    b = paper("b", 240, 230, { ids: ["diagram", "caption"] }),
    diagram = note("diagram", 180, 260, 130, 30),
    caption = note("caption", 300, 315);
  const out = apply([a, b, diagram, caption], P(42, 99), 50);
  for (const e of [b, diagram, caption]) assert.deepEqual(get(out, e.id), { ...e, y: e.y + 30 });
});

test("the untouched half of an existing overlap never gets pushed apart during insertion", () => {
  const a = paper("a"),
    overlay = note("overlay", 190, 221, 70, 28),
    side = paper("side", 185, 5, { pattern: "blank" });
  const out = apply([a, overlay, side], P(42, 90), 50);
  assert.equal(out[0].height, 290);
  assert.equal(out[1], overlay);
  assert.equal(out[2], side);
});

test("pushing one member of a group moves its partner and reaches a second contact outside the box width", () => {
  const a = paper("a"),
    label = { ...note("label", 155, 259), groupIds: ["G"] },
    icon = { ...note("icon", 475, 260), groupIds: ["G"] },
    outside = note("outside", 475, 298),
    untouched = note("untouched", 250, 260);
  const out = apply([a, label, icon, outside, untouched], P(52, 119), 50);
  assert.deepEqual(out[1], { ...label, y: label.y + 31 });
  assert.deepEqual(out[2], { ...icon, y: icon.y + 31 });
  assert.deepEqual(out[3], { ...outside, y: outside.y + 5 });
  assert.equal(out[4], untouched);
});

test("a lock at the end of a collision chain caps the preview at the last safe distance or complete row", () => {
  const a = paper("a"),
    middle = note("m", 12, 270),
    lock = paper("l", 0, 297, { positionLocked: true });
  for (const [mode, safe] of [
    ["empty", 45],
    ["ruled", 32],
  ]) {
    const plan = new Expansion([a, middle, lock], P(80, 120), mode);
    const r = plan.preview(110);
    assert.ifError(plan.issue);
    assert.equal(r.limit.element.id, lock.id);
    assert.equal(r.distance, safe);
    assert.equal(get(r.changes, a.id).height, a.height + safe);
    assert.equal(get(r.changes, middle.id).y, 240 + safe);
    assert.equal(get(r.changes, lock.id), undefined);
    const short = plan.preview(32);
    assert.equal(short.distance, 32);
    assert.ok(!short.limit);
  }
  const blocked = new Expansion([a, { ...lock, y: 260 }], P(80, 120), "ruled").preview(64);
  assert.equal(blocked.distance, 0);
  assert.deepEqual(blocked.changes, []);
  assert.equal(blocked.limit.element.id, lock.id);
});

test("locked contents constrain an obstructing template as one intact unit", () => {
  const a = paper("a"),
    b = paper("b", 0, 287, { ids: ["locked"] }),
    locked = { ...note("locked", 100, 480), locked: true };
  const result = new Expansion([a, b, locked], P(23, 91), "empty").preview(99);
  assert.equal(result.distance, 47);
  assert.equal(result.limit.element.id, locked.id);
  assert.deepEqual(
    result.changes.map((e) => e.id),
    ["a"],
  );
});

test("collision tests use the ink itself and individual group elements rather than their empty bounds", () => {
  const a = paper("a"),
    slanted = ink("diagonal", 200, 380, 130, -150),
    left = { ...note("left", -80, 244), groupIds: ["g"] },
    right = { ...note("right", 300, 244), groupIds: ["g"] },
    tangent = note("edge", 210, 240),
    hit = ink("line", 50, 268, 60, 0, { strokeWidth: 4 });
  const all = [a, slanted, left, right, tangent, hit];
  const out = apply(all, P(59, 170), 60);
  for (const e of [slanted, left, right, tangent]) assert.equal(get(out, e.id), e);
  assert.deepEqual(get(out, hit.id), { ...hit, y: 302 });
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
