/** Coordinates are always in scene units. This module never mutates editor records. */
type Point = { x: number; y: number };
const tau = 2 * Math.PI;
const angle = (a: number) => ((a % tau) + tau) % tau;
const plus = (a: Point, b: Point) => ({ x: a.x + b.x, y: a.y + b.y });
const minus = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });
const times = (p: Point, s: number) => ({ x: p.x * s, y: p.y * s });
function rotate(p: Point, radians: number): Point {
  const c = Math.cos(radians),
    s = Math.sin(radians);
  return { x: c * p.x - s * p.y, y: s * p.x + c * p.y };
}
const half = (e: any) => ({ x: e.width / 2, y: e.height / 2 });
const center = (box: any) => plus(box, half(box));

export function local(box: any, p: Point): Point {
  return plus(half(box), rotate(minus(p, center(box)), -(box.angle || 0)));
}
export function world(box: any, p: Point): Point {
  return plus(center(box), rotate(minus(p, half(box)), box.angle || 0));
}
function inside(box: any, p: Point, margin = 0): boolean {
  const inset = margin - 1e-7;
  return p.x >= inset && p.x <= box.width - inset && p.y >= inset && p.y <= box.height - inset;
}
export function contains(box: any, p: Point): boolean {
  return inside(box, local(box, p));
}

// Paths store their first point at (x,y), which may be anywhere in their bounds.
function pivot(e: any): Point {
  if (!e.points?.length) return half(e);
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const [x, y] of e.points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}
function enclosed(box: any, e: any): boolean {
  const pad = e.type === "image" || e.type === "text" ? 0 : (e.strokeWidth || 0) / 2;
  const axis = pivot(e);
  const c = local(box, plus(e, axis));
  const theta = (e.angle || 0) - (box.angle || 0);
  if (e.points?.length) {
    const cos = Math.cos(theta),
      sin = Math.sin(theta);
    return e.points.every(([x, y]: number[]) =>
      inside(
        box,
        {
          x: c.x + (x - axis.x) * cos - (y - axis.y) * sin,
          y: c.y + (x - axis.x) * sin + (y - axis.y) * cos,
        },
        pad,
      ),
    );
  }
  const u = rotate({ x: axis.x, y: 0 }, theta);
  const v = rotate({ x: 0, y: axis.y }, theta);
  // Project the shape onto the two axes of the box, even when both are rotated.
  const span = (a: number, b: number) => {
    if (e.type === "ellipse") return Math.hypot(a, b);
    if (e.type === "diamond") return Math.max(Math.abs(a), Math.abs(b));
    return Math.abs(a) + Math.abs(b);
  };
  const r = { x: span(u.x, v.x), y: span(u.y, v.y) };
  return inside(box, minus(c, r), pad) && inside(box, plus(c, r), pad);
}

const supported = new Set([
  "freedraw",
  "line",
  "arrow",
  "rectangle",
  "ellipse",
  "diamond",
  "text",
  "image",
  "stickynote",
]);

/** Group and binding components are indivisible, including partially enclosed groups. */
export function eligible(box: any, elements: any[], claimed: Set<string>): string[] {
  const live = elements.filter((e) => !e.isDeleted);
  const graph = new Map<string, Set<string>>();
  const blocked = new Set<string>();
  const owner = new Map<string, string>();
  const connect = (a: string, b: string) => {
    if (!b) return;
    if (!graph.has(a)) graph.set(a, new Set());
    if (!graph.has(b)) graph.set(b, new Set());
    graph.get(a)!.add(b);
    graph.get(b)!.add(a);
  };
  for (const e of live) {
    if (
      e.id === box.id ||
      !supported.has(e.type) ||
      e.elbowed ||
      e.frameId ||
      e.locked ||
      e.customData?.studyTemplate ||
      claimed.has(e.id) ||
      !enclosed(box, e)
    )
      blocked.add(e.id);
    for (const group of e.groupIds || []) {
      if (owner.has(group)) connect(e.id, owner.get(group)!);
      else owner.set(group, e.id);
    }
    for (const b of e.boundElements || []) connect(e.id, b.id);
    connect(e.id, e.containerId);
    connect(e.id, e.startBinding?.elementId);
    connect(e.id, e.endBinding?.elementId);
  }
  // Set iteration visits newly added neighbors as well, giving a linear flood fill.
  for (const id of blocked) for (const neighbor of graph.get(id) || []) blocked.add(neighbor);
  return live.filter((e) => !blocked.has(e.id)).map((e) => e.id);
}

function linked(box: any, elements: any[]): any[] {
  const meta = box.customData.studyTemplate;
  const ids = new Set<string>(meta.linked ? meta.ids : []);
  if (!ids.size) return [];
  return elements.filter(
    (e) => ids.has(e.id) && e.id !== box.id && !e.customData?.studyTemplate && !e.isDeleted,
  );
}

/** Apply a similarity transformation to the visual pivot and its local point data. */
export function transformed(e: any, map: (p: Point) => Point, delta: number, scale: number): any {
  const axis = pivot(e);
  const origin = minus(map(plus(e, axis)), times(axis, scale));
  const result = { ...e, ...origin, angle: delta ? angle((e.angle || 0) + delta) : e.angle };
  if (scale === 1) return result;
  for (const k of ["width", "height", "strokeWidth", "fontSize", "baseline", "baseHeight"]) {
    if (typeof e[k] === "number") result[k] = e[k] * scale;
  }
  if (e.roundness?.value != null) result.roundness = { ...e.roundness, value: e.roundness.value * scale };
  const stretch = ([x, y]: number[]) => [x * scale, y * scale];
  if (e.points) result.points = e.points.map(stretch);
  if (e.lastCommittedPoint) result.lastCommittedPoint = stretch(e.lastCommittedPoint);
  for (const key of ["startBinding", "endBinding"]) {
    if (typeof e[key]?.gap === "number") result[key] = { ...e[key], gap: e[key].gap * scale };
  }
  return result;
}

export function transform(box: any, handle: string, start: Point, end: Point, elements: any[]): any[] {
  const meta = box.customData.studyTemplate;
  const d = minus(end, start);
  if (handle === "move") {
    return [box, ...linked(box, elements)].map((e) => ({ ...e, ...plus(e, d) }));
  }
  if (handle === "rotate") {
    const c = center(box);
    const heading = (p: Point) => Math.atan2(p.y - c.y, p.x - c.x);
    const delta = heading(end) - heading(start);
    const map = (p: Point) => plus(c, rotate(minus(p, c), delta));
    return [box, ...linked(box, elements)].map((e) => transformed(e, map, delta, 1));
  }
  const west = handle.includes("w"),
    north = handle.includes("n");
  const dx = west ? -1 : handle.includes("e") ? 1 : 0;
  const dy = north ? -1 : handle.includes("s") ? 1 : 0;
  const delta = rotate(d, -(box.angle || 0));
  const { width: w, height: h } = box;
  const minimum = Math.min(16, w, h);
  const ox = meta.ox ?? 0,
    oy = meta.oy ?? 0;
  if (dx && dy && meta.linked && w > 0 && h > 0) {
    // Project onto the diagonal, fixing the opposite corner in world coordinates.
    const anchor = world(box, { x: west ? w : 0, y: north ? h : 0 });
    const factor = Math.max(
      minimum / Math.min(w, h),
      1 + (dx * delta.x * w + dy * delta.y * h) / (w * w + h * h),
    );
    const map = (p: Point) => plus(anchor, times(minus(p, anchor), factor));
    const result = [box, ...linked(box, elements)].map((e) => transformed(e, map, 0, factor));
    result[0].customData = {
      ...box.customData,
      studyTemplate: {
        ...meta,
        ox: ox * factor,
        oy: oy * factor,
        scale: (meta.scale ?? 1) * factor,
      },
    };
    return result;
  }
  const width = Math.max(minimum, w + dx * delta.x),
    height = Math.max(minimum, h + dy * delta.y);
  const offset = { x: west ? w - width : 0, y: north ? h - height : 0 };
  const newHalf = { x: width / 2, y: height / 2 };
  const origin = minus(world(box, plus(offset, newHalf)), newHalf);
  return [
    {
      ...box,
      ...origin,
      width,
      height,
      customData: {
        ...box.customData,
        studyTemplate: {
          ...meta,
          ox: ox - offset.x,
          oy: oy - offset.y,
        },
      },
    },
  ];
}

export function duplicate(box: any, elements: any[], makeId: () => string): any[] {
  return duplicateRecords([box, ...linked(box, elements)], makeId);
}
export function duplicateRecords(originals: any[], makeId: () => string) {
  const ids = new Map(originals.map((e) => [e.id, makeId()]));
  const groups = new Map<string, string>();
  const copies = originals.map((original) => {
    const copy = JSON.parse(JSON.stringify(original));
    copy.id = ids.get(original.id);
    copy.x += 28;
    copy.y += 28;
    copy.index = null;
    copy.created = copy.updated = Date.now();
    copy.version = 1;
    copy.versionNonce = Math.floor(Math.random() * 0x7fffffff);
    copy.groupIds = (original.groupIds || []).map((id: string) => {
      if (!groups.has(id)) groups.set(id, makeId());
      return groups.get(id);
    });
    for (const k of ["containerId", "frameId"]) if (copy[k]) copy[k] = ids.get(copy[k]) || null;
    if (copy.boundElements)
      copy.boundElements = copy.boundElements
        .filter((b: any) => ids.has(b.id))
        .map((b: any) => ({ ...b, id: ids.get(b.id) }));
    for (const k of ["startBinding", "endBinding"])
      if (copy[k]) {
        const id = ids.get(copy[k].elementId);
        copy[k] = id ? { ...copy[k], elementId: id } : null;
      }
    return copy;
  });
  for (const e of copies) {
    const g = e.customData?.studyTemplate;
    if (!g) continue;
    g.owner = e.id;
    g.ids = g.linked ? g.ids.map((id) => ids.get(id)).filter(Boolean) : [];
    g.peers = (g.peers || []).map((id) => ids.get(id)).filter(Boolean);
    g.parent = ids.get(g.parent) || null;
    g.apart = [];
    e.locked = !!(g.linked || g.positionLocked || g.parent || g.peers.length);
  }
  return copies;
}
