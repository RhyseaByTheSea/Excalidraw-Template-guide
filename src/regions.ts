/** Each interval is in unscaled units relative to the paper's original oy.
 * phase is the offset of the source lattice for an inserted strip. It lets a
 * second insertion cut a strip without changing either of its remaining ends.
 */
export type ExpansionRegion = {
  start: number;
  height: number;
  mode: "empty" | "ruled";
  phase?: number;
};

export type ExpansionSettings = {
  titleEnabled: boolean;
  expansionRegions: ExpansionRegion[];
};

const EPS = 1e-7;
const finite = (n: number, otherwise = 0) => (Number.isFinite(n) ? n : otherwise);
const scale = (g: any) => Math.max(0.0001, finite(g.scale, 1));
const guide = (box: any) => box.customData.studyTemplate;

export function writing(g: any) {
  return ["ruled", "dotted", "exam", "double", "cornell", "compare", "checklist", "qa", "working"].includes(
    g.pattern,
  );
}

export function pitch(g: any) {
  if (g.pattern === "blank") return 0;
  const spacing = g.pattern === "iso" ? (finite(g.sx, 24) * Math.sqrt(3)) / 2 : finite(g.sy, 32);
  return Math.max(0.0001, spacing * scale(g));
}

// A single extra isometric row would reverse the stagger of every dot below it.
export function repeatPitch(g: any) {
  return pitch(g) * (g.pattern === "iso" ? 2 : 1);
}

function regions(g: any): Required<ExpansionRegion>[] {
  const result: Required<ExpansionRegion>[] = [];
  if (!Array.isArray(g.expansionRegions)) return result;
  let end = -Infinity,
    total = 0;
  for (const r of g.expansionRegions) {
    if (!r || !Number.isFinite(r.start + r.height) || r.start < end - EPS || !(r.height > 0)) continue;
    const start = Math.max(end, r.start);
    result.push({
      start,
      height: r.height,
      mode: r.mode === "ruled" ? "ruled" : "empty",
      phase: finite(r.phase, total),
    });
    end = start + r.height;
    total += r.height;
  }
  return result;
}

/** Return metadata for a box which is about to grow by distance scene units.
 * Do not mutate the original intervals. Every pointer move reuses the snapshot.
 */
export function insertRegion(box: any, seam: number, distance: number, mode: ExpansionRegion["mode"]): any {
  const g = guide(box);
  if (!Number.isFinite(seam + distance) || distance <= EPS) return g;
  const s = scale(g);
  const start = (Math.max(0, Math.min(box.height, seam)) - finite(g.oy)) / s;
  const height = distance / s;
  const step = repeatPitch(g);
  const units = step ? Math.round(distance / step) : 0;
  if (!units || Math.abs(step * units - distance) > EPS * Math.max(1, step)) mode = "empty";
  const before: ExpansionRegion[] = [],
    after: ExpansionRegion[] = [];
  let phase = 0;
  for (const r of regions(g)) {
    const end = r.start + r.height;
    if (end <= start + EPS) {
      before.push(r);
      phase += r.height;
    } else if (r.start >= start - EPS) {
      if (Math.abs(r.start - start) <= EPS) phase = r.phase;
      after.push({ ...r, start: r.start + height, phase: r.phase + height });
    } else {
      phase = r.phase;
      before.push({ ...r, height: start - r.start });
      after.push({ ...r, start: start + height, height: end - start, phase: r.phase + height });
    }
  }
  // Store an extra offset only when splitting an earlier strip changed its phase.
  let accumulated = 0;
  const expansionRegions = [...before, { start, height, mode, phase }, ...after].map((r) => {
    const { start, height, mode } = r;
    const item = Math.abs(r.phase - accumulated) < EPS ? { start, height, mode } : r;
    accumulated += height;
    return item;
  });
  const result = { ...g, expansionRegions };
  // An old axes box may have no recorded base height yet.
  if (g.pattern === "axes" && !Number.isFinite(g.baseH)) result.baseH = (box.height - finite(g.oy)) / s;
  return result;
}

type Band = { top: number; bottom: number; shift: number; added: boolean };

/** Convert authored intervals to current local scene coordinates. The original
 * sheet has a fixed height before insertion. Structural lines (such as Cornell's
 * divider) occur once on that sheet and are projected through the gaps once.
 */
export function ruling(g: any, height: number, width = Infinity) {
  const s = scale(g),
    oy = finite(g.oy),
    margin = Math.max(0, finite(g.margin)) * s;
  const sy = pitch(g) || Math.max(0.0001, finite(g.sy, 32) * s);
  const marks = regions(g);
  const bands: Band[] = [];
  let end = -Infinity,
    total = 0,
    cropped = 0;
  for (const r of marks) {
    const top = oy + r.start * s;
    if (top > end) bands.push({ top: end, bottom: top, shift: total, added: false });
    end = top + r.height * s;
    // A north handle may have cropped away intervals while retaining the
    // original metadata. Count only their portion above the current paper.
    if (top < 0) cropped += Math.min(-top, r.height * s);
    if (r.mode === "ruled") bands.push({ top, bottom: end, shift: r.phase * s, added: true });
    total += r.height * s;
  }
  bands.push({ top: end, bottom: Infinity, shift: total, added: false });
  const project = (source: number) => {
    let y = source;
    for (const r of marks) {
      if (y < oy + r.start * s - EPS) break;
      y += r.height * s;
    }
    return y;
  };
  const baseBottom = height - total - margin;
  const start = oy + margin;
  const fraction = g.pattern === "qa" ? 0.32 : g.pattern === "compare" ? 0.16 : 0.75;
  const section = margin + (baseBottom - margin) * fraction;
  const divider = project(start + Math.round((section - start) / sy) * sy);
  const split = divider > margin && divider < height - margin;
  // Keep the title at the first comfortable row below the *current* top
  // margin. The row lattice itself remains anchored to the original oy.
  const sourceTop = margin - cropped;
  const firstHeading = start + sy * Math.ceil((sourceTop + 24 * s - start) / sy - EPS);
  const heading = g.titleEnabled ? Math.min(baseBottom, firstHeading) : -Infinity;
  const title = heading > sourceTop + EPS ? project(heading) : null;
  const panelTitle = title !== null && title > margin && title <= height - margin + EPS ? title : null;
  const visible: Band[] = [];
  for (const band of bands) {
    const top = band.added
      ? Math.max(margin, band.top)
      : Math.max(margin, band.top, sourceTop + band.shift, heading + band.shift);
    const bottom = Math.min(height - margin, band.bottom);
    // Coincident endpoints belong to the lower band. The original line exactly
    // on a cut is translated, never drawn twice on both sides of a new gap.
    const hi = band.bottom <= height - margin + EPS ? bottom - EPS : bottom;
    if (hi >= top) visible.push({ ...band, top, bottom: hi });
  }
  const excludesDivider = split && ["working", "cornell", "qa", "compare"].includes(g.pattern);
  const first = sourceTop + Math.min(sy / 2, 6 * s);
  const checkSize = Math.min(0.5 * sy, 17 * s, (width - 2 * margin) / 4);
  const rows = visible.map((b) => {
    let top = b.top;
    if (!b.added) top = Math.max(top, first + b.shift, heading + b.shift + EPS);
    if (g.pattern === "working" && split && !b.added) top = Math.max(top, divider + EPS);
    if (g.pattern === "checklist") top = Math.max(top, margin + checkSize);
    return { ...b, top, origin: start + b.shift };
  });
  const usable = (y: number) => !excludesDivider || Math.abs(y - divider) > EPS;
  return { sy, start, visible, rows, title: panelTitle, heading, divider, split, project, usable, checkSize };
}

// One immutable paper snapshot can be queried by thousands of pen strokes.
// Keep contiguous ranges of row numbers, even for million-unit inserts.
function buildIndex(g: any, height: number, width: number) {
  const { rows, title, sy, usable } = ruling(g, height, width);
  const spans: { origin: number; lo: number; hi: number }[] = [];
  if (writing(g)) {
    for (const { top, bottom, origin } of rows) {
      const lo = Math.ceil((top - origin - EPS / 4) / sy),
        hi = Math.floor((bottom - origin + EPS / 4) / sy);
      if (lo <= hi) spans.push({ origin, lo, hi });
    }
  }
  return { g, height, width, spans, title, sy, usable };
}
const rowIndex = new WeakMap<object, ReturnType<typeof buildIndex>>();
function indexFor(box: any) {
  const g = guide(box);
  let cache = rowIndex.get(box);
  if (!cache || cache.g !== g || box.height !== cache.height || box.width !== cache.width) {
    cache = buildIndex(g, box.height, box.width);
    rowIndex.set(box, cache);
  }
  return cache;
}

export function titleY(box: any): number | null {
  const g = guide(box);
  return g.titleEnabled ? indexFor(box).title : null;
}

/** Enumerate only lines near the specified position, even on very long notes.
 * The renderer uses these exact phases and section exclusions too.
 */
export function nearbyRows(box: any, y: number): number[] {
  const g = guide(box);
  if (!writing(g) && !g.titleEnabled) return [];
  const { spans, title, sy, usable } = indexFor(box);
  const result: number[] = title !== null ? [title] : [];
  if (!spans.length) return result;
  let l = 0,
    r = spans.length;
  while (l < r) {
    const m = (l + r) >>> 1;
    const { origin, hi } = spans[m];
    if (origin + hi * sy < y) l = m + 1;
    else r = m;
  }
  // The first span ending below the sample either contains it or comes
  // immediately after a blank gap. Read a handful of rows to either side.
  for (const sign of [-1, 1]) {
    let count = 0;
    for (let k = Math.min(l, spans.length - 1); k >= 0 && k < spans.length && count < 5; k += sign) {
      const { origin, lo, hi } = spans[k];
      const cut = Math.ceil((y - origin) / sy);
      let i = sign > 0 ? Math.max(lo, cut) : Math.min(hi, cut - 1);
      while (i >= lo && i <= hi && count < 5) {
        const line = origin + i * sy;
        if (usable(line)) {
          result.push(line);
          count++;
        }
        i += sign;
      }
    }
  }
  result.sort((a, b) => a - b);
  const next = result.findIndex((r) => r >= y);
  const center = next === -1 ? result.length : next;
  return result.slice(Math.max(0, center - 4), center + 4);
}
