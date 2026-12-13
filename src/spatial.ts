import { contains, world } from "./geometry";
import { meta } from "./scene";
export type Point = { x: number; y: number };
export const EPS = 1e-6;
export const add = (a: Point, b: Point) => ({ x: a.x + b.x, y: a.y + b.y });
export const mul = (a: Point, k: number) => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
export const center = (a: any) => ({ x: a.x + a.width / 2, y: a.y + a.height / 2 });
export const normal = (a: Point) => ({ x: -a.y, y: a.x });
export const shift = (box: any, p: Point) => ({ ...box, ...add(box, p) });
export function axes(b: any) {
  const u = { x: Math.cos(b.angle || 0), y: Math.sin(b.angle || 0) };
  return [u, normal(u)];
}
export function direction(b: any, side: string) {
  const [x, y] = axes(b);
  return { e: x, s: y, w: mul(x, -1), n: mul(y, -1) }[side] as Point;
}
export function span(b: any, n: Point) {
  const [x, y] = axes(b),
    c = dot(center(b), n);
  const r = (Math.abs(dot(x, n)) * b.width + Math.abs(dot(y, n)) * b.height) / 2;
  return { lo: c - r, hi: c + r, c };
}
const overlap = (a: any, b: any) => Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo);
export function intersects(a: any, b: any) {
  return [...axes(a), ...axes(b)].every((n) => overlap(span(a, n), span(b, n)) > EPS);
}
export function surrounds(a: any, b: any) {
  return (
    a.width * a.height > b.width * b.height + EPS &&
    [0, b.width].every((x) => [0, b.height].every((y) => contains(a, world(b, { x, y }))))
  );
}
export function adjacent(b: any, side: string) {
  const offset = mul(direction(b, side), side === "w" || side === "e" ? b.width : b.height);
  const { width, height, angle } = b;
  return { ...add(b, offset), width, height, angle };
}
export function blocked(b: any, slot: any, boxes: any[]) {
  return boxes.some((o) => o.id !== b.id && !surrounds(o, b) && intersects(o, slot));
}
function parallel(a: any, n: Point) {
  return axes(a).some((v) => Math.abs(dot(v, n)) < EPS);
}
export function touches(a: any, b: any, n: Point) {
  const t = normal(n);
  return (
    parallel(b, n) && Math.abs(span(a, n).hi - span(b, n).lo) < EPS && overlap(span(a, t), span(b, t)) > EPS
  );
}
// Swept separating-axis test. Find the first collision even if a fast drag
// skips entirely over an obstacle between two sampled pointer positions.
export function travel(a: any, b: any, n: Point, distance: number) {
  let start = 0,
    end = distance;
  for (const axis of [...axes(a), ...axes(b)]) {
    const p = span(a, axis),
      q = span(b, axis),
      v = dot(n, axis);
    if (Math.abs(v) < EPS) {
      if (overlap(p, q) <= EPS) return distance;
      continue;
    }
    const s = (q.lo - p.hi) / v,
      e = (q.hi - p.lo) / v;
    start = Math.max(start, Math.min(s, e));
    end = Math.min(end, Math.max(s, e));
    if (end - start <= EPS) return distance;
  }
  return start;
}
export type Snap = { moving: string; target: string; offset: Point; line: Point[]; cost: number };
export function candidates(a: any, b: any, tol: number): Snap[] {
  if (surrounds(a, b) || surrounds(b, a)) return [];
  const result: Snap[] = [];
  for (const side of ["e", "s", "w", "n"]) {
    const n = direction(a, side);
    if (!parallel(b, n)) continue;
    const face = span(b, n).lo,
      gap = face - span(a, n).hi;
    if (Math.abs(gap) > tol + EPS || dot(center(b), n) <= dot(center(a), n)) continue;
    const t = normal(n),
      p = span(a, t),
      q = span(b, t);
    if (overlap(p, q) <= EPS) continue;
    const offsets = [q.lo - p.lo, q.hi - p.hi, q.c - p.c].sort((a, b) => Math.abs(a) - Math.abs(b));
    const along = Math.abs(offsets[0]) <= tol ? offsets[0] : 0;
    const point = (v: number) => add(mul(n, face), mul(t, v));
    const line = [point(Math.max(p.lo + along, q.lo)), point(Math.min(p.hi + along, q.hi))];
    result.push({
      moving: a.id,
      target: b.id,
      line,
      offset: add(mul(n, gap), mul(t, along)),
      cost: Math.abs(gap) + 0.1 * Math.abs(along),
    });
  }
  return result;
}
export function findSnap(movers: any[], others: any[], tol: number, released?: Set<string>): Snap | null {
  const options: Snap[] = [];
  for (const a of movers)
    for (const b of others) {
      if (
        !released?.has(JSON.stringify([a.id, b.id])) &&
        (meta(a)?.apart?.includes(b.id) || meta(b)?.apart?.includes(a.id))
      )
        continue;
      options.push(...candidates(a, b, tol));
    }
  for (const s of options.sort((a, b) => a.cost - b.cost)) {
    // Do not force another member through the target or an unrelated neighbour.
    if (
      !movers.some((a) =>
        others.some(
          (b) =>
            !surrounds(b, a) && !surrounds(a, b) && intersects(shift(a, s.offset), b) && !intersects(a, b),
        ),
      )
    )
      return s;
  }
  return null;
}
