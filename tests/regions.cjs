const test = require("node:test");
const assert = require("node:assert/strict");
const {
  defaults,
  drawPattern,
  catalog,
  pitch,
  repeatPitch,
  insertRegion,
  titleY,
  nearbyRows,
} = require("../build/patterns.js");
const guide = (b) => b.customData.studyTemplate;
const sheet = (pattern = "ruled", extra = {}) => ({
  width: 300,
  height: 320,
  customData: { studyTemplate: { ...defaults(pattern), ...extra } },
});
const resize = (b, g, h) => ({ ...b, height: h, customData: { studyTemplate: g } });
const grow = (b, start, h, mode = "empty") => resize(b, insertRegion(b, start, h, mode), b.height + h);

// Inspect the final paths, independently of both the segment metadata and
// the row associations used by the expansion code.
function render(b, clip) {
  let p,
    style = [],
    path = [];
  const lines = [],
    dots = [];
  const ctx = {
    globalAlpha: 1,
    save() {},
    restore() {},
    fill() {},
    clip() {},
    rect() {},
    beginPath() {
      path = [];
    },
    moveTo(x, y) {
      p = { x, y };
    },
    lineTo(u, v) {
      path.push({ ...p, u, v });
    },
    arc(x, y) {
      dots.push({ x, y });
    },
    stroke() {
      for (const segment of path)
        lines.push({
          ...segment,
          weight: this.lineWidth,
          color: this.strokeStyle,
          dash: style,
          opacity: this.globalAlpha,
        });
    },
    setLineDash(dash) {
      style = dash;
    },
  };
  drawPattern(ctx, b.width, b.height, guide(b), false, 1, clip);
  return { lines, dots, rows: lines.filter((l) => l.u - l.x > 20 && l.y === l.v).sort((a, b) => a.y - b.y) };
}
const rows = (b) => render(b).rows.map((l) => l.y);
const near = (a, b) => Math.abs(a - b) < 1e-6;

test("dim defaults, bold solid titles and reversible legacy appearance across all patterns", () => {
  for (const { id } of catalog) {
    const b = sheet(id),
      g = guide(b);
    assert.equal(g.opacity, id === "iso" || id === "dots" ? 24 : id === "graph" ? 20 : 16);
    assert.equal(g.titleEnabled, true);
    const heading = render(b).rows.find((l) => l.y === titleY(b));
    assert.ok(heading.weight > g.weight * 2, id);
    assert.equal(heading.x, g.margin);
    assert.equal(heading.u, b.width - g.margin);
    assert.deepEqual(heading.dash, []);
    assert.ok(nearbyRows(b, heading.y).includes(heading.y));
    const old = sheet(id, { titleEnabled: undefined, opacity: 51 });
    const off = sheet(id, { titleEnabled: false, opacity: 51 });
    assert.deepEqual(render(old), render(off));
    assert.equal(titleY(old), null);
    if (id === "blank") assert.deepEqual(rows(old), []);
  }
});

test("empty insertion preserves upper rows and the exact nonintegral offset of every lower row", () => {
  const original = sheet(),
    before = structuredClone(original);
  const after = grow(original, 97, 46.5);
  assert.deepEqual(original, before);
  assert.deepEqual(
    rows(after),
    rows(original).map((y) => (y < 97 ? y : y + 46.5)),
  );
  assert.deepEqual(guide(after).expansionRegions, [{ start: 97, height: 46.5, mode: "empty" }]);
  assert.equal(insertRegion(original, 97, 0, "ruled"), guide(original));
  assert.deepEqual(rows(grow(original, 97, 46.5, "ruled")), rows(after));
});

test("ruled intervals repeat line alignment, dashes, colour, weight and opacity", () => {
  for (const id of ["ruled", "dotted", "double", "exam", "checklist"]) {
    const original = sheet(id, { weight: 2.4, color: "#584159", opacity: 31 });
    const step = pitch(guide(original));
    const start = 12 + step * 2.5;
    const more = render(grow(original, start, 3 * step, "ruled")).rows;
    const before = render(original).rows;
    assert.equal(more.length, before.length + 3, id);
    for (const [index, line] of more.entries()) {
      if (index > 0) assert.deepEqual(line, { ...before[1], y: line.y, v: line.y });
      assert.equal(line.y, 12 + step * (index + 1));
    }
  }
});

test("cuts inside earlier insertions, exactly on lines, above a title and after reloading remain stable", () => {
  let b = sheet();
  for (const [seam, h, mode] of [
    [95, 128, "ruled"],
    [127, 19, "empty"],
    [138, 64, "ruled"],
    [120, 32, "ruled"],
    [44, 50, "empty"],
    [0, 15, "empty"],
  ]) {
    const old = rows(b);
    b = JSON.parse(JSON.stringify(grow(b, seam, h, mode)));
    const now = rows(b);
    assert.equal(now.length, old.length + (mode === "ruled" ? h / 32 : 0));
    for (const y of old) assert.ok(now.includes(y < seam ? y : y + h));
    for (const y of now) assert.ok(nearbyRows(b, y).includes(y));
  }
  assert.equal(titleY(b), 109);
});

test("unscaled intervals follow linked scaling and a later north edge extension", () => {
  const a = grow(sheet(), 90, 53);
  const larger = resize(a, { ...guide(a), scale: 2 }, a.height * 2);
  assert.deepEqual(
    rows(larger),
    rows(a).map((y) => 2 * y),
  );
  const north = resize(larger, { ...guide(larger), oy: 51 }, larger.height + 51);
  assert.equal(titleY(north), 75);
  assert.deepEqual(
    rows(north).slice(1),
    rows(a).map((y) => 2 * y + 51),
  );
  const inserted = grow(north, 351, 128, "ruled");
  assert.equal(guide(inserted).expansionRegions.at(-1).start, 150);
  assert.equal(guide(inserted).expansionRegions.at(-1).height, 64);
});

test("north extensions reveal regular rows and keep the title near the new top", () => {
  const b = grow(sheet(), 90, 53);
  for (const dy of [46, 1024, -55, -165]) {
    const edited = resize(b, { ...guide(b), oy: dy }, b.height + dy);
    const title = titleY(edited);
    // At -55 the preserved blank interval occupies y=35..88. Do not draw
    // the title in that gap, use the first regular baseline following it.
    if (dy === -55) assert.equal(title, 106);
    else assert.ok(title >= 36 && title < 68, dy + " shifted heading to " + title);
    assert.equal(rows(edited)[0], title);
    const off = resize(edited, { ...guide(edited), titleEnabled: false }, edited.height);
    assert.ok(rows(off).includes(title));
    const body = rows(edited).slice(1);
    assert.deepEqual(
      body,
      rows(off).filter((y) => y > title),
    );
    for (const y of rows(b)) if (y + dy > title) assert.ok(body.includes(y + dy));
  }
});

test("study dividers and the Cartesian origin move exactly once without recentering", () => {
  for (const id of ["qa", "working", "compare", "cornell", "axes"]) {
    const b = { ...sheet(id), height: 640 },
      mark = render(b).rows.filter((l) => l.weight === 1.8);
    assert.equal(mark.length, 1, id);
    const expanded = grow(grow(b, 88, 64, "ruled"), 110, 39);
    const after = render(expanded).rows.filter((l) => l.weight === 1.8);
    assert.equal(after.length, 1, id);
    assert.equal(after[0].y, mark[0].y + 103);
  }
});

test("incompatible diagram spacing leaves the strip clear, including vertical lines", () => {
  for (const id of ["grid", "graph", "dots", "iso", "axes"]) {
    const b = sheet(id);
    const added = grow(b, 83, 40, "ruled");
    assert.equal(guide(added).expansionRegions[0].mode, "empty");
    const { lines, dots } = render(added);
    for (const { y, v } of lines) assert.ok(Math.max(y, v) <= 83 || Math.min(y, v) >= 123, id);
    assert.ok(dots.every((d) => d.y <= 83 || d.y >= 123));
    const distance = repeatPitch(guide(b)) * 2;
    const continued = grow(b, 83, distance, "ruled");
    assert.equal(guide(continued).expansionRegions[0].mode, "ruled");
    for (const item of render(b).dots) {
      assert.ok(
        render(continued).dots.some(
          (d) => near(d.x, item.x) && near(d.y, item.y + (item.y < 83 ? 0 : distance)),
        ),
        id,
      );
    }
  }
});

test("row lookup and viewport work stay bounded across very large blank sections", () => {
  const b = grow(sheet(), 130, 1e8);
  assert.deepEqual(nearbyRows(b, 50000000).slice(0, 5), [44, 76, 108, 100000140, 100000172]);
  assert.deepEqual(render(b, { x: 0, y: 50000000, width: 400, height: 500 }).lines, []);
  assert.deepEqual(
    render(b, { x: 0, y: 100000140, width: 400, height: 80 }).rows.map((l) => l.y),
    [100000140, 100000172, 100000204],
  );
});
