const test = require("node:test");
const assert = require("node:assert/strict");
const { Scene, captureNew, copyPaper, isBox, meta, own, patch, toggleLink } = require("../build/scene.js");
const { defaults } = require("../build/patterns.js");
const { transform } = require("../build/geometry.js");

const rect = (id, extra = {}) => ({
  id,
  type: "rectangle",
  x: 10,
  y: 10,
  width: 16,
  height: 12,
  angle: 0,
  strokeWidth: 1,
  version: 7,
  versionNonce: 4,
  updated: 1,
  isDeleted: false,
  locked: false,
  ...extra,
});
const paper = (id = "paper", config = {}, extra = {}) =>
  rect(id, {
    x: 0,
    y: 0,
    width: 200,
    height: 100,
    locked: !!(config.linked || config.positionLocked),
    customData: { other: "keep", studyTemplate: { ...defaults("grid"), owner: id, ...config } },
    ...extra,
  });
const ink = rect("ink", {
  type: "freedraw",
  points: [
    [0, 0],
    [8, 12],
    [16, 4],
  ],
});

// The mock supplies live references, the way an editor does. Any mutation of
// the input record without updateScene would evade undo/version tracking.
function harness(records) {
  const calls = [];
  let readOnly = false;
  const api = {
    getSceneElements: () => records.filter((e) => !e.isDeleted),
    getSceneElementsIncludingDeleted: () => records,
    getAppState: () => ({ viewModeEnabled: readOnly }),
    updateScene(change) {
      calls.push(change);
      records = change.elements;
    },
  };
  const view = {
    excalidrawAPI: api,
    dirty: 0,
    setDirty() {
      this.dirty++;
    },
  };
  const ea = {
    cache: [],
    clear() {
      this.cache = [];
    },
    addRect(x, y, width, height) {
      this.cache.push(rect("allocated", { x, y, width, height, roughness: 2, backgroundColor: "#fff" }));
      return "allocated";
    },
    getElement(id) {
      return this.cache.find((e) => e.id === id);
    },
  };
  return {
    scene: new Scene(view, api, ea),
    view,
    calls,
    ea,
    setReadOnly(v) {
      readOnly = v;
    },
  };
}

test("scene recognises supported template rectangles and preserves foreign metadata", () => {
  const good = paper();
  const changed = patch(good, { opacity: 50 });
  assert.equal(isBox(changed), true);
  assert.equal(meta(changed).opacity, 50);
  assert.equal(meta(good).opacity, 16);
  assert.equal(changed.customData.other, "keep");
  const invalid = [
    ink,
    rect("normal"),
    paper("negative", { scale: -1 }),
    paper("broken", { ids: 1 }),
    paper("future", { pattern: "not-present" }),
    { ...good, isDeleted: true },
    { ...good, type: "ellipse" },
  ];
  for (const e of invalid) assert.ok(!isBox(e));
  const { scene } = harness([...invalid, changed]);
  assert.deepEqual(scene.boxes(), [changed]);
  assert.equal(scene.get("broken"), null);
  assert.equal(scene.get("missing"), null);
});

test("link captures enclosed unclaimed items and unlink leaves drawings untouched", () => {
  const a = paper();
  const b = paper("other", { linked: true, ids: ["taken"] });
  const all = [a, b, ink, rect("taken"), rect("outside", { x: 198 })];
  const before = structuredClone(all);
  const linked = toggleLink(a, all, [a, b]);
  assert.equal(meta(linked).linked, true);
  assert.deepEqual(meta(linked).ids, ["ink"]);
  assert.equal(linked.locked, true); // native movement must not bypass linked transforms
  const detached = toggleLink(linked, all, [linked, b]);
  assert.equal(meta(detached).linked, false);
  assert.deepEqual(meta(detached).ids, []);
  assert.equal(detached.locked, false);
  const fixed = toggleLink(patch(linked, { positionLocked: true }), all, [linked, b]);
  assert.equal(fixed.locked, true);
  assert.deepEqual(all, before);
});

test("new strokes go to the smallest linked box only and auto-capture is idempotent", () => {
  const a = paper("large", { linked: true, ids: ["past"] });
  const b = paper("small", { linked: true }, { width: 50, height: 40 });
  const c = paper("unlinked", {}, { width: 35, height: 30 });
  const items = [
    ink,
    rect("crossSmall", { x: 45 }),
    rect("existing"),
    rect("past"),
    rect("deleted", { isDeleted: true }),
    rect("crossBoth", { x: 190 }),
  ];
  const ids = new Set(items.map((e) => e.id).filter((id) => id !== "existing"));
  const boxes = [a, b, c];
  const updates = captureNew([...boxes, ...items], boxes, ids);
  assert.equal(updates.length, 2);
  const large = updates.find((e) => e.id === "large"),
    small = updates.find((e) => e.id === "small");
  assert.deepEqual(meta(small).ids, ["ink"]);
  assert.deepEqual(meta(large).ids, ["past", "crossSmall"]);
  assert.deepEqual(captureNew([...updates, ...items], updates, ids), []);
  assert.deepEqual(meta(a).ids, ["past"]);
  assert.deepEqual(meta(b).ids, []);
});

test("capture keeps fresh groups and bindings together without absorbing an unrelated existing group", () => {
  const b = paper("b", { linked: true, ids: ["bound"] });
  const group = (id, groupId, x = 10) => rect(id, { groupIds: [groupId], x });
  const live = [
    b,
    group("old", "partial"),
    group("new", "partial"),
    group("inside", "fail"),
    group("outside", "fail", 205),
    group("ok1", "ok"),
    group("ok2", "ok"),
    rect("bound", { boundElements: [{ type: "text", id: "label" }] }),
    rect("label", { type: "text", containerId: "bound" }),
    rect("foreign"),
    rect("skip", { containerId: "foreign" }),
  ];
  const fresh = new Set(["new", "inside", "outside", "ok1", "ok2", "label", "skip"]);
  const [out] = captureNew(live, [b], fresh);
  assert.deepEqual(meta(out).ids, ["bound", "ok1", "ok2", "label"]);
});

test("native duplicate guard prevents the pasted template from driving original content", () => {
  const b = paper("source", { linked: true, ids: ["ink"] });
  const pasted = { ...b, id: "native" };
  const { scene } = harness([b, pasted, ink]);
  const copy = scene.get("native");
  assert.deepEqual(meta(copy).ids, []);
  assert.equal(meta(copy).owner, "native");
  assert.equal(meta(copy).linked, false);
  assert.equal(own(b), b);
  assert.deepEqual(meta(b).ids, ["ink"]);
  assert.equal(transform(copy, "move", { x: 0, y: 0 }, { x: 8, y: 4 }, scene.all()).length, 1);
  assert.deepEqual(scene.boxes(), [b, copy]);
});

test("template duplication generates fresh owner and independent linked records", () => {
  const b = paper("source", { linked: true, ids: ["ink"] });
  const [copy, draw] = copyPaper(b, [b, ink]);
  assert.notEqual(copy.id, draw.id);
  assert.notEqual(draw.id, ink.id);
  assert.notEqual(copy.id, b.id);
  assert.equal(meta(copy).owner, copy.id);
  assert.deepEqual(meta(copy).ids, [draw.id]);
  assert.equal(own(copy), copy);
  draw.points[0][0] = 55;
  assert.equal(ink.points[0][0], 0);
});

test("commit replaces only changed records and keeps deleted records, order, and a single history entry", () => {
  const b = paper("source", { linked: true, ids: ["ink"] });
  const deleted = rect("tombstone", { isDeleted: true }),
    same = rect("same");
  const { scene, view, calls } = harness([b, deleted, ink, same]);
  const changes = transform(b, "move", { x: 0, y: 0 }, { x: 8, y: 4 }, scene.all());
  scene.commit([...changes, { ...deleted, isDeleted: false }, rect("unknown")]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].captureUpdate, "IMMEDIATELY");
  assert.equal(view.dirty, 1);
  const records = calls[0].elements;
  assert.deepEqual(
    records.map((e) => e.id),
    ["source", "tombstone", "ink", "same"],
  );
  assert.equal(records[1], deleted);
  assert.equal(records[3], same);
  for (const e of [records[0], records[2]]) {
    assert.equal(e.version, 8);
    assert.ok(e.updated > 1);
    assert.ok(Number.isInteger(e.versionNonce));
  }
  assert.equal(records[0].x, 8);
  assert.equal(records[2].x, 18);
  assert.equal(ink.x, 10);
  scene.commit([patch(records[0], { visible: false })], "NEVER");
  assert.equal(calls[1].captureUpdate, "NEVER");
  assert.equal(calls[1].elements[0].version, 9);
  scene.commit([]);
  assert.equal(calls.length, 2);
});

test("template creation uses the editor rectangle ID and appends to the complete scene", () => {
  const deleted = rect("dead", { isDeleted: true });
  const { scene, calls, ea } = harness([deleted, ink]);
  scene.create(paper("preview"));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].captureUpdate, "IMMEDIATELY");
  assert.deepEqual(calls[0].elements.slice(0, 2), [deleted, ink]);
  const box = scene.get("allocated");
  assert.equal(meta(box).owner, "allocated");
  assert.equal(box.locked, false);
  assert.equal(box.roughness, 0);
  assert.equal(box.backgroundColor, "transparent");
  assert.equal(ea.cache.length, 0);
});

test("read-only views and stale editor instances reject pending writes", () => {
  const b = paper();
  const { scene, view, calls, setReadOnly } = harness([b]);
  setReadOnly(true);
  scene.commit([patch(b, { opacity: 85 })]);
  scene.add([ink]);
  setReadOnly(false);
  view.excalidrawAPI = {};
  scene.commit([patch(b, { opacity: 85 })]);
  scene.add([ink]);
  assert.equal(calls.length, 0);
  assert.equal(view.dirty, 0);
});
