import { Point, EPS, axes, add, mul, dot } from "./spatial";

// Each convex piece is the sum of symmetric line segments and a round
// stroke, or a true ellipse and its stroke. Keeping pen segments separate
// preserves open space inside an arch, a check mark or a handwritten word.
type Piece = { c: Point; vectors: Point[]; radius: number; ellipse?: boolean };
export type Shape = { pieces: Piece[]; fill?: Point[] };
type Extent = { left: number; right: number; top: number; bottom: number };
type Part = Piece & Extent;
type Projection = { axis: Point; bounds: Extent; parts: Part[] };
const cache = new WeakMap<Shape, Projection>();
// During a drag most pen paths never approach a moving object. Retain
// packed world coordinates and defer per-segment geometry until needed.
const paths = new WeakMap<Shape, { samples: Float64Array; radius: number }>();
const sub = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });

function capsule(a: Point, b: Point, radius: number): Piece {
  const half = mul(sub(b, a), 0.5);
  return { c: add(a, half), vectors: [half], radius };
}

function penPath(samples: Float64Array, radius: number, filled: boolean): Shape {
  const path = { samples, radius };
  const shape: Shape = {
    get pieces() {
      const pieces: Piece[] = [];
      const contour: Point[] = filled ? [] : undefined;
      const first = { x: samples[0], y: samples[1] };
      let a = first;
      contour?.push(a);
      for (let i = 2; i < samples.length; i += 2) {
        const b = { x: samples[i], y: samples[i + 1] };
        pieces.push(capsule(a, b, radius));
        contour?.push(b);
        a = b;
      }
      if (filled || samples.length === 2) pieces.push(capsule(a, first, radius));
      Object.defineProperty(shape, "pieces", { value: pieces });
      if (filled) shape.fill = contour;
      paths.delete(shape);
      return pieces;
    },
  };
  paths.set(shape, path);
  return shape;
}

export function footprint(e: any): Shape {
  const [u, v] = axes(e);
  const radius =
    e.customData?.studyTemplate || e.type === "text" || e.type === "image"
      ? 0
      : Math.max(0, (e.strokeWidth ?? 0) / 2);
  if (e.points?.length) {
    let l = Infinity,
      t = Infinity,
      r = -Infinity,
      b = -Infinity;
    for (const [x, y] of e.points) {
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
    }
    // Negative and backtracking samples are common. Excalidraw's pivot is
    // the centre of their bounds, not half the width from the first sample.
    const x = (l + r) / 2,
      y = (b + t) / 2,
      c = { x: e.x + x, y: e.y + y };
    const fill =
      e.points.length >= 3 &&
      e.type !== "arrow" &&
      e.backgroundColor &&
      !/^(transparent|#[\da-f]{6}00|#[\da-f]{3}0)$/i.test(e.backgroundColor);
    if (!e.startArrowhead && !e.endArrowhead) {
      const samples = new Float64Array(e.points.length * 2);
      let i = 0;
      for (const [a, h] of e.points) {
        samples[i++] = c.x + u.x * (a - x) + v.x * (h - y);
        samples[i++] = c.y + u.y * (a - x) + v.y * (h - y);
      }
      return penPath(samples, radius, !!fill);
    }
    const points: Point[] = e.points.map(([a, h]) => add(c, add(mul(u, a - x), mul(v, h - y))));
    const pieces: Piece[] = [];
    const segment = (a: Point, b: Point) => {
      pieces.push(capsule(a, b, radius));
    };
    if (points.length === 1) segment(points[0], points[0]);
    for (let i = 1; i < points.length; i++) segment(points[i - 1], points[i]);
    // Standard straight arrowheads. Use the terminal segment direction in
    // scene coordinates. An arrow's decoration often extends beyond the shaft.
    const tip = (kind: string, a: Point, b: Point) => {
      if (!kind || !b) return;
      const d = sub(b, a),
        length = Math.hypot(d.x, d.y);
      if (!length) return;
      const diamond = kind.startsWith("diamond");
      const size = Math.min(kind === "arrow" ? 25 : diamond ? 12 : 15, length / (diamond ? 4 : 2));
      if (kind === "dot" || kind.startsWith("circle")) {
        pieces.push({ c: a, vectors: [{ x: 0, y: 0 }], radius: Math.max(radius, size / 2 + radius - 1) });
        return;
      }
      if (!diamond && !kind.startsWith("triangle") && kind !== "bar" && kind !== "arrow") return;
      const angle =
        ((kind === "bar" ? 90 : kind === "arrow" ? 20 + Math.min(10, ((25 - size) * 2) / 3) : 25) * Math.PI) /
        180;
      const back = mul(d, size / length),
        base = add(a, mul(back, Math.cos(angle)));
      const wing = mul({ x: -back.y, y: back.x }, Math.sin(angle));
      const l = add(base, wing),
        r = sub(base, wing);
      segment(a, l);
      segment(a, r);
      if (diamond) {
        const rear = add(a, mul(back, 2));
        segment(l, rear);
        segment(r, rear);
      } else if (kind.startsWith("triangle")) segment(l, r);
    };
    if (e.type === "arrow" || e.type === "line") {
      tip(e.startArrowhead, points[0], points[1]);
      tip(e.endArrowhead, points[points.length - 1], points[points.length - 2]);
    }
    if (fill) segment(points[points.length - 1], points[0]);
    return { pieces, fill: fill ? points : undefined };
  }
  const w = (e.width || 0) / 2,
    h = (e.height || 0) / 2;
  const c = { x: e.x + w, y: e.y + h },
    a = mul(u, w),
    b = mul(v, h);
  const vectors = e.type === "diamond" ? [mul(add(a, b), 0.5), mul(sub(a, b), 0.5)] : [a, b];
  return { pieces: [{ c, vectors, radius, ellipse: e.type === "ellipse" && w !== 0 && h !== 0 }] };
}

// Reuse one projected copy for the entire gesture. x is across the drag
// and y runs parallel to its unit axis, regardless of paper orientation.
function project(shape: Shape, n: Point): Projection {
  const hit = cache.get(shape);
  if (hit?.parts && hit.axis.x === n.x && hit.axis.y === n.y) return hit;
  const t = { x: n.y, y: -n.x };
  const xy = (p: Point) => ({ x: dot(p, t), y: dot(p, n) });
  const bounds: Extent = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  const parts = shape.pieces.map((piece) => {
    const { radius, ellipse } = piece;
    const c = xy(piece.c),
      vectors = piece.vectors.map((v) => {
        const p = xy(v);
        return p.x < 0 ? mul(p, -1) : p;
      });
    const [u, v] = vectors;
    const w = radius + (ellipse ? Math.hypot(u.x, v.x) : u.x + (v?.x ?? 0));
    const h = radius + (ellipse ? Math.hypot(u.y, v.y) : Math.abs(u.y) + Math.abs(v?.y ?? 0));
    const part = {
      c,
      vectors,
      radius,
      ellipse,
      left: c.x - w,
      right: c.x + w,
      top: c.y - h,
      bottom: c.y + h,
    };
    bounds.left = Math.min(bounds.left, part.left);
    bounds.right = Math.max(bounds.right, part.right);
    bounds.top = Math.min(bounds.top, part.top);
    bounds.bottom = Math.max(bounds.bottom, part.bottom);
    return part;
  });
  const result = { axis: { ...n }, bounds, parts };
  cache.set(shape, result);
  return result;
}

export function extent(shape: Shape, axis: Point): Extent {
  const hit = cache.get(shape);
  if (hit && hit.axis.x === axis.x && hit.axis.y === axis.y) return hit.bounds;
  const path = paths.get(shape);
  if (!path) return project(shape, axis).bounds;
  // The extrema of a stroked polyline are its projected sample extrema
  // expanded by the round cap radius, even on a diagonal axis.
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  const { samples, radius } = path;
  for (let i = 0; i < samples.length; i += 2) {
    const x = samples[i] * axis.y - samples[i + 1] * axis.x;
    const y = samples[i] * axis.x + samples[i + 1] * axis.y;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const bounds = { left: left - radius, right: right + radius, top: top - radius, bottom: bottom + radius };
  cache.set(shape, { axis: { ...axis }, bounds, parts: null });
  return bounds;
}

// A translated by distance d meets B when (0,d) is inside B minus A.
// For polygonal pieces this difference has a lower hull of at most four
// edges plus a disk. Minimise y - sqrt(radius^2 - x^2) along each edge.
// Mirroring y gives the exit distance, used to detect existing overlaps.
function polygonEntry(a: Part, b: Part, sign: number) {
  const vectors = a.vectors.concat(b.vectors);
  vectors.sort((u, v) => sign * (u.y * v.x - v.y * u.x));
  const radius = a.radius + b.radius;
  let x = b.c.x - a.c.x,
    y = sign * (b.c.y - a.c.y);
  for (const v of vectors) {
    x -= v.x;
    y -= v.x > 0 ? sign * v.y : Math.abs(v.y);
  }
  let best = Infinity;
  for (const v of vectors) {
    if (!v.x) continue;
    const next = x + 2 * v.x;
    if (next >= -radius && x <= radius) {
      const slopeY = sign * v.y;
      const target = radius === 0 ? 0 : (-radius * slopeY) / Math.hypot(v.x, slopeY);
      const at = Math.max(x, Math.min(next, target));
      const entry = y + ((at - x) / v.x) * slopeY - Math.sqrt(Math.max(0, radius * radius - at * at));
      best = Math.min(best, entry);
    }
    y += 2 * sign * v.y;
    x = next;
  }
  // Parallel vertical segments and stationary pen taps have no sloping edge.
  return best === Infinity ? y - Math.sqrt(Math.max(0, radius * radius - x * x)) : best;
}

// For a true ellipse, bisect the normal of the lower supporting line until
// the support point reaches x=0. Every candidate is a lower bound on first
// contact, including when the opposing shape has a flat face or a corner.
function ellipseEntry(a: Part, b: Part, sign: number) {
  const dx = b.c.x - a.c.x,
    dy = sign * (b.c.y - a.c.y),
    radius = a.radius + b.radius;
  let lo = -Math.PI / 2,
    hi = Math.PI / 2,
    best = -Infinity;
  for (let i = 0; i < 50; i++) {
    const angle = (lo + hi) / 2,
      s = Math.sin(angle),
      c = Math.cos(angle);
    let x = dx - radius * s,
      d = dx * s - radius;
    for (const piece of [a, b]) {
      if (piece.ellipse) {
        const [u, v] = piece.vectors;
        const p = s * u.x + c * sign * u.y,
          q = s * v.x + c * sign * v.y,
          r = Math.hypot(p, q);
        x -= (p * u.x + q * v.x) / r;
        d -= r;
      } else {
        for (const v of piece.vectors) {
          const p = s * v.x + c * sign * v.y;
          x -= Math.sign(p) * v.x;
          d -= Math.abs(p);
        }
      }
    }
    best = Math.max(best, dy + d / c);
    if (Math.abs(x) < 1e-12) break;
    if (x > 0) lo = angle;
    else hi = angle;
  }
  return best;
}

// Boundary intersections are already covered by capsule pairs. A filled
// contour can also entirely contain another element without touching it.
function contains(path: Point[], p: Point) {
  let inside = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const a = path[i],
      b = path[j];
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)) inside = !inside;
  }
  return inside;
}
function possible(a: Extent, b: Extent) {
  return a.right > b.left + EPS && b.right > a.left + EPS && b.bottom > a.top + EPS;
}

/** Forward scene distance before a positive contact. A pair already
 * overlapping at drag start is excluded, even for a multi-segment path. */
export function gap(a: Shape, b: Shape, axis: Point): number {
  if (!possible(extent(a, axis), extent(b, axis))) return Infinity;
  const u = project(a, axis),
    v = project(b, axis);
  if ((a.fill && contains(a.fill, b.pieces[0].c)) || (b.fill && contains(b.fill, a.pieces[0].c)))
    return Infinity;
  let best = Infinity;
  for (const p of u.parts) {
    if (!possible(p, v.bounds) || v.bounds.top - p.bottom >= best) continue;
    for (const q of v.parts) {
      if (!possible(p, q) || q.top - p.bottom >= best) continue;
      const entry = p.ellipse || q.ellipse ? ellipseEntry : polygonEntry;
      const first = entry(p, q, 1);
      if (first < -EPS) {
        if (entry(p, q, -1) < -EPS) return Infinity;
        continue;
      }
      best = Math.min(best, first <= EPS ? 0 : first);
    }
  }
  return best;
}
