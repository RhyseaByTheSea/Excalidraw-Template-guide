/** Split the centreline of a native Excalidraw freehand into contiguous owner runs.
 * Coordinates stay in the stroke's original (unrotated) point space until emission.
 */
type Point = [number, number];
type Owner = string | null;
type Piece = { element: any; owner: Owner };
type Run = { start: number; end: number; owner: Owner };
type Frame = { x: number; y: number; cos: number; sin: number; w: number; h: number; owner: Owner };
const EPS = 1e-7;

function bounds(points: Point[]) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (const [x, y] of points) {
    l = Math.min(l, x);
    r = Math.max(r, x);
    t = Math.min(t, y);
    b = Math.max(b, y);
  }
  return { x: (l + r) / 2, y: (t + b) / 2, w: (r - l) / 2, h: (b - t) / 2 };
}
type Bounds = ReturnType<typeof bounds>;

function eligible(e: any) {
  if (
    !e ||
    e.type !== "freedraw" ||
    e.isDeleted ||
    e.locked ||
    e.frameId ||
    e.containerId ||
    e.groupIds?.length ||
    e.boundElements?.length ||
    e.startBinding ||
    e.endBinding ||
    e.customData?.studyTemplate ||
    e.customData?.studyBorder
  )
    return false;
  // Never turn a filled contour into a series of closed polygons.
  if (e.backgroundColor && !/^(transparent|#[\da-f]{6}00|#[\da-f]{3}0)$/i.test(e.backgroundColor))
    return false;
  return (
    Number.isFinite(e.x) &&
    Number.isFinite(e.y) &&
    Number.isFinite(e.angle ?? 0) &&
    Array.isArray(e.points) &&
    e.points.length &&
    e.points.every((p: any) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
  );
}

// Transform the stroke's *bounds midpoint*, not its first point, into paper space.
// Project the half-extents first to reject distant papers without clipping each sample.
function frame(e: any, b: Bounds, box: any): Frame | null {
  if (!box || box.isDeleted || !(box.width > 0 && box.height > 0)) return null;
  const w = box.width / 2,
    h = box.height / 2;
  const angle = box.angle || 0,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const dx = e.x + b.x - box.x - w,
    dy = e.y + b.y - box.y - h;
  const x = dx * c + dy * s,
    y = dy * c - dx * s;
  const relative = (e.angle || 0) - angle;
  const cos = Math.cos(relative),
    sin = Math.sin(relative);
  if (
    Math.abs(x) > w + b.w * Math.abs(cos) + b.h * Math.abs(sin) + EPS ||
    Math.abs(y) > h + b.h * Math.abs(cos) + b.w * Math.abs(sin) + EPS
  )
    return null;
  return { x, y, cos, sin, w, h, owner: box.customData?.studyTemplate?.linked ? box.id : null };
}

function project(f: Frame, b: Bounds, point: Point): Point {
  const x = point[0] - b.x,
    y = point[1] - b.y;
  return [f.x + f.cos * x - f.sin * y, f.y + f.sin * x + f.cos * y];
}

// Clip to both slabs. A zero-length contact (e.g. a tangent at a corner) owns no run.
function clip(f: Frame, b: Bounds, p: Point, q: Point, epsilon: number): Run | null {
  const a = project(f, b, p),
    end = project(f, b, q);
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 2; i++) {
    const radius = i === 0 ? f.w : f.h;
    const d = end[i] - a[i];
    if (Math.abs(d) <= EPS) {
      if (Math.abs(a[i]) > radius + EPS) return null;
      continue;
    }
    const t0 = (-radius - a[i]) / d,
      t1 = (radius - a[i]) / d;
    lo = Math.max(lo, Math.min(t0, t1));
    hi = Math.min(hi, Math.max(t0, t1));
    if (hi - lo <= epsilon) return null;
  }
  return { start: lo < epsilon ? 0 : lo, end: 1 - hi < epsilon ? 1 : hi, owner: f.owner };
}

// Excalidraw gives a stationary pen tap a synthetic second sample at (+.0001,+.0001).
function dot(points: Point[], b: Bounds) {
  return (
    Math.max(b.w, b.h) <= EPS ||
    (points.length === 2 &&
      Math.abs(points[1][0] - points[0][0] - 0.0001) <= EPS &&
      Math.abs(points[1][1] - points[0][1] - 0.0001) <= EPS)
  );
}
function dotInside(f: Frame, b: Bounds, p: Point) {
  const [x, y] = project(f, b, p);
  return Math.abs(x) <= f.w + EPS && Math.abs(y) <= f.h + EPS;
}

/** Geometry-only overlap, independent of a paper's content-link toggle. */
export function intersectsInk(stroke: any, box: any): boolean {
  if (!eligible(stroke)) return false;
  const pts: Point[] = stroke.points,
    b = bounds(pts),
    f = frame(stroke, b, box);
  if (!f) return false;
  if (dot(pts, b)) return dotInside(f, b, pts[0]);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1],
      q = pts[i],
      length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (length > EPS && clip(f, b, p, q, EPS / length)) return true;
  }
  return false;
}

// A fractional sample index lets us keep the original samples and pressures exactly
// and interpolate only at actual cuts. Both pieces receive the same shared sample.
function fragment(e: any, b: Bounds, run: Run): any {
  const pts: Point[] = [],
    pressures: number[] = [];
  const pressure = (i: number) => (Number.isFinite(e.pressures?.[i]) ? e.pressures[i] : 0.5);
  function sample(pos: number) {
    const i = Math.floor(pos),
      t = pos - i,
      a = e.points[i],
      z = e.points[Math.ceil(pos)];
    pts.push([a[0] + (z[0] - a[0]) * t, a[1] + (z[1] - a[1]) * t]);
    if (!e.simulatePressure) pressures.push(pressure(i) + (pressure(Math.ceil(pos)) - pressure(i)) * t);
  }
  sample(run.start);
  for (let i = Math.floor(run.start) + 1; i < run.end; i++) sample(i);
  sample(run.end);
  const a = bounds(pts),
    c = Math.cos(e.angle || 0),
    s = Math.sin(e.angle || 0);
  const dx = a.x - b.x,
    dy = a.y - b.y;
  const [x0, y0] = pts[0];
  const points = pts.map(([x, y]) => [x - x0, y - y0]);
  // Rotate the new pivot about the old one before rebasing to [0,0].
  const out = {
    ...e,
    x: e.x + x0 + c * dx - s * dy - dx,
    y: e.y + y0 + s * dx + c * dy - dy,
    width: 2 * a.w,
    height: 2 * a.h,
    points,
    pressures,
  };
  if (e.lastCommittedPoint) out.lastCommittedPoint = points[points.length - 1];
  return out;
}

/** Papers are supplied in scene order. Unlinked papers mask lower owners.
 * The first piece inherits the original ID and index. The caller owns insertion,
 * versioning, metadata changes and committing all replacements in one transaction.
 */
export function partition(stroke: any, boxes: any[], makeId: () => string): Piece[] {
  if (!eligible(stroke)) return [];
  const pts: Point[] = stroke.points,
    b = bounds(pts);
  const unchanged = (owner: Owner): Piece[] => [{ element: stroke, owner }];
  const frames: Frame[] = [];
  for (let i = boxes.length - 1; i >= 0; i--) {
    const f = frame(stroke, b, boxes[i]);
    if (f) frames.push(f);
  }
  if (!frames.length) return unchanged(null);
  if (dot(pts, b)) return unchanged(frames.find((f) => dotInside(f, b, pts[0]))?.owner ?? null);
  const runs: Run[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i],
      q = pts[i + 1],
      length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (length <= EPS) continue;
    const epsilon = EPS / length,
      spans: Run[] = [],
      cuts = [0, 1];
    for (const f of frames) {
      const span = clip(f, b, p, q, epsilon);
      if (!span) continue;
      spans.push(span);
      if (span.start === 0 && span.end === 1) break;
      cuts.push(span.start, span.end);
    }
    cuts.sort((x, y) => x - y);
    let start = 0;
    for (const end of cuts) {
      if (end - start <= epsilon) continue;
      const mid = (start + end) / 2;
      const owner = spans.find((r) => r.start <= mid && mid <= r.end)?.owner ?? null;
      const last = runs[runs.length - 1];
      if (!last || last.owner !== owner) {
        if (last) last.end = i + start;
        runs.push({ start: last ? i + start : 0, end: pts.length - 1, owner });
      }
      start = end;
    }
  }
  if (runs.length <= 1) return unchanged(runs[0]?.owner ?? null);
  return runs.map((run, i) => {
    const element = fragment(stroke, b, run);
    if (i) {
      element.id = makeId();
      element.index = null;
    }
    return { element, owner: run.owner };
  });
}
