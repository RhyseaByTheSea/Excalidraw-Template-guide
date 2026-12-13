import { add, direction, EPS, mul, normal, Point, span, touches } from "./spatial";

export type Border = {
  strokeWidth: number;
  strokeColor: string;
  strokeStyle: "solid" | "dashed" | "dotted";
};
export type BorderEdit = Partial<Border> & { visible?: boolean; showInternal?: boolean };
type Edge = { side: string; part: number; from: Point; to: Point };
const meta = (box: any) => box?.customData?.studyTemplate;
const liveBox = (e: any) => !e.isDeleted && e.type === "rectangle" && !!meta(e);
const isLine = (e: any) => e.type === "line" && !!e.customData?.studyBorder;
const standard = "#1b1b1f";

// Keep width on the rectangle, so proportional transforms continue to scale
// it. Only temporarily suppressed native strokes need a second colour.
export function logical(box: any): Border {
  const { strokeWidth, strokeStyle, strokeColor } = box;
  return {
    strokeWidth,
    strokeStyle,
    strokeColor: strokeColor === "transparent" ? meta(box)?.edgeInk || strokeColor : strokeColor,
  };
}

export const colourOf = (box: any) => {
  const { strokeColor } = logical(box);
  return strokeColor === "transparent" ? meta(box)?.borderInk || standard : strokeColor;
};

function withMeta(box: any, fields: any) {
  return { ...box, customData: { ...box.customData, studyTemplate: fields } };
}

/** Resolve edits against each paper separately. A colour edit on a hidden
 * paper changes its remembered colour without exposing it. */
export function styled(box: any, change: BorderEdit) {
  const before = logical(box),
    fields = { ...meta(box) };
  const visible = change.visible ?? before.strokeColor !== "transparent";
  const color = change.strokeColor ?? colourOf(box);
  if (change.showInternal !== undefined) fields.showInternal = change.showInternal;
  if (!visible) fields.borderInk = color;
  delete fields.edgeInk;
  return withMeta(
    {
      ...box,
      strokeColor: visible ? color : "transparent",
      strokeWidth: change.strokeWidth ?? before.strokeWidth,
      strokeStyle: change.strokeStyle ?? before.strokeStyle,
    },
    fields,
  );
}

/** Called before inserting a reciprocal peer link, while both components
 * can still be identified independently. */
export function inherit(layout: any, a: string, b: string, stationary: string): void {
  const left = layout.family(a),
    right = layout.family(b);
  if (!left.length || !right.length || left.some((e) => e.id === b) || (left.length > 1 && right.length > 1))
    return;
  const fromLeft = left.length > 1 || (right.length === 1 && stationary === a);
  const source = (fromLeft ? left : right).find((e) => e.id === (fromLeft ? a : b));
  const recipient = (fromLeft ? right : left)[0];
  const border = logical(source);
  layout.put(
    styled(recipient, {
      ...border,
      visible: border.strokeColor !== "transparent",
      strokeColor: colourOf(source),
      showInternal: meta(source).showInternal !== false,
    }),
  );
}

// Compute components once per scene. Physical contact can occur between
// indirectly linked members too. Parent and child links are deliberately
// excluded, as are stale, one-way references following native copy/paste.
function components(boxes: any[]) {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const result = new Map<string, any[]>();
  const peers = (b: any) => {
    const g = meta(b);
    return g && (!g.owner || g.owner === b.id) && Array.isArray(g.peers) ? g.peers : [];
  };
  for (const box of boxes) {
    if (result.has(box.id)) continue;
    const family = [box];
    result.set(box.id, family);
    for (const e of family)
      for (const k of peers(e)) {
        const other = byId.get(k);
        if (other && !result.has(k) && peers(other).includes(e.id)) {
          result.set(k, family);
          family.push(other);
        }
      }
  }
  return result;
}

/** Subtract the union of actual contacts in the local coordinate system
 * of each edge. Never use the magnetic snapping tolerance for this. */
function exposed(box: any, family: any[]): { edges: Edge[]; split: boolean } {
  const edges: Edge[] = [];
  let split = false;
  if (logical(box).strokeColor === "transparent") return { edges, split };
  const hide = meta(box).showInternal === false;
  for (const side of ["n", "e", "s", "w"]) {
    const n = direction(box, side),
      t = normal(n),
      face = span(box, n).hi,
      range = span(box, t);
    const point = (u: number) => add(mul(n, face), mul(t, u));
    const cuts: { lo: number; hi: number }[] = [];
    if (hide)
      for (const other of family) {
        if (other.id === box.id || meta(other).showInternal !== false || !touches(box, other, n)) continue;
        const q = span(other, t);
        cuts.push({ lo: Math.max(range.lo, q.lo), hi: Math.min(range.hi, q.hi) });
      }
    let cursor = range.lo,
      part = 0;
    const emit = (until: number) => {
      if (until > cursor + EPS) edges.push({ side, part: part++, from: point(cursor), to: point(until) });
    };
    for (const cut of cuts.sort((a, b) => a.lo - b.lo)) {
      split = true;
      emit(cut.lo);
      cursor = Math.max(cursor, cut.hi);
    }
    emit(range.hi);
  }
  return { edges, split };
}

export function segments(box: any, boxes: any[]): [Point, Point][] {
  const family = meta(box).showInternal === false ? components(boxes.filter(liveBox)).get(box.id) || [] : [];
  return exposed(box, family).edges.map(({ from, to }) => [from, to]);
}

// An unmoved neighbour can gain or lose a visible segment when the length
// of a shared edge changes. Repaint just those borders during insertion.
export function changedSeams(boxes: any[], drafts: Map<string, any>) {
  const result: any[] = [];
  if (![...drafts.values()].some((b) => meta(b).showInternal === false)) return result;
  const families = components(boxes);
  for (const b of boxes) {
    if (drafts.has(b.id) || meta(b).showInternal !== false) continue;
    const family = families.get(b.id);
    if (!family.some((peer) => drafts.has(peer.id))) continue;
    const old = exposed(b, family).edges;
    const next = exposed(
      b,
      family.map((peer) => drafts.get(peer.id) || peer),
    ).edges;
    if (
      old.length !== next.length ||
      old.some((e, i) => {
        const p = next[i];
        return (
          e.side !== p.side ||
          e.from.x !== p.from.x ||
          e.from.y !== p.from.y ||
          e.to.x !== p.to.x ||
          e.to.y !== p.to.y
        );
      })
    )
      result.push(b);
  }
  return result;
}

function changed(e: any) {
  return {
    ...e,
    version: (e.version || 0) + 1,
    versionNonce: Math.floor(Math.random() * 2147483647),
    updated: Date.now(),
  };
}

function nativeRectangle(box: any, split: boolean) {
  const fields = { ...meta(box) };
  const { strokeColor } = logical(box);
  if (split) {
    if (fields.edgeInk === strokeColor && box.strokeColor === "transparent") return box;
    fields.edgeInk = strokeColor;
  } else {
    if (!fields.edgeInk) return box;
    delete fields.edgeInk;
  }
  return changed(withMeta({ ...box, strokeColor: split ? "transparent" : strokeColor }, fields));
}

function nativeEdge(owner: any, edge: Edge, old: any, ea: any) {
  const { from, to, side, part } = edge;
  // JSON serialisation normalises negative zero. Match that representation.
  const dx = to.x - from.x || 0,
    dy = to.y - from.y || 0;
  const fields = {
    ...logical(owner),
    x: from.x || 0,
    y: from.y || 0,
    width: Math.abs(dx),
    height: Math.abs(dy),
    angle: 0,
    roughness: 0,
    roundness: null,
    backgroundColor: "transparent",
    locked: true,
    opacity: owner.opacity ?? 100,
    startArrowhead: null,
    endArrowhead: null,
    startBinding: null,
    endBinding: null,
    frameId: owner.frameId ?? null,
  };
  if (
    old &&
    Object.entries(fields).every(([key, value]) => old[key] === value) &&
    old.points?.length === 2 &&
    old.points[0][0] === 0 &&
    old.points[0][1] === 0 &&
    old.points[1][0] === dx &&
    old.points[1][1] === dy
  )
    return old;
  let line = old;
  if (!line) {
    const id = ea.addLine([
      [from.x, from.y],
      [to.x, to.y],
    ]);
    line = {
      ...ea.getElement(id),
      id,
      index: null,
      customData: { studyBorder: { owner: owner.id, side, part, id } },
    };
  }
  const next = {
    ...line,
    ...fields,
    points: [
      [0, 0],
      [dx, dy],
    ],
    groupIds: [],
    boundElements: null,
    lastCommittedPoint: null,
  };
  return old ? changed(next) : next;
}

/** Resolve derived geometry in the same scene update as its owner. Keep
 * matching IDs stable and leave ordinary elements and old tombstones alone. */
export function reconcile(elements: any[], ea: any): any[] {
  const boxes = elements.filter(liveBox);
  const current = new Map<string, any>();
  const key = (id: string, side: string, part: number) => JSON.stringify([id, side, part]);
  for (const e of elements) {
    if (!isLine(e) || e.isDeleted) continue;
    const ref = e.customData.studyBorder;
    if (e.id === ref.id) current.set(key(ref.owner, ref.side, ref.part), e);
  }
  if (
    !current.size &&
    !boxes.some((b) => meta(b).edgeInk || meta(b).showInternal === false) &&
    !elements.some((e) => isLine(e) && !e.isDeleted)
  )
    return elements;
  const families = components(boxes);
  const records = new Map<string, any>(),
    used = new Set<string>();
  const before = new Map<string, any[]>();
  let allocated = false;
  try {
    for (const box of boxes) {
      const { edges, split } = exposed(box, families.get(box.id));
      records.set(box.id, nativeRectangle(box, split));
      if (!split) continue;
      const parts = [];
      for (const edge of edges) {
        const prior = current.get(key(box.id, edge.side, edge.part));
        if (!prior) allocated = true;
        const line = nativeEdge(box, edge, prior, ea);
        parts.push(line);
        used.add(line.id);
      }
      before.set(box.id, parts);
    }
  } finally {
    if (allocated) ea.clear?.();
  }
  // Put segments next to their templates, capped at the first live ink
  // element when a new template was drawn around existing handwriting.
  const out: any[] = [];
  for (const e of elements) {
    if (e.isDeleted) {
      out.push(e);
      continue;
    }
    if (isLine(e)) {
      if (!used.has(e.id)) out.push(changed({ ...e, isDeleted: true }));
      continue;
    }
    if (!liveBox(e) && before.size) {
      for (const lines of before.values()) out.push(...lines);
      before.clear();
    } else if (before.has(e.id)) {
      out.push(...before.get(e.id));
      before.delete(e.id);
    }
    out.push(records.get(e.id) || e);
  }
  return out.length === elements.length && out.every((item, i) => item === elements[i]) ? elements : out;
}
