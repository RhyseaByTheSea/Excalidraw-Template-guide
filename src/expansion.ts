import { contains, local, world } from "./geometry";
import { topAt } from "./layers";
import { isBox, meta, own, patch } from "./scene";
import { insertRegion, nearbyRows, pitch, repeatPitch, titleY, writing } from "./patterns";
import { Point, axes, direction, dot, EPS, mul, surrounds } from "./spatial";
import { PushChain, Unit, Obstruction } from "./push";

type Mode = "empty" | "ruled";
type Paper = {
  box: any;
  down: Point;
  rows: Map<number | string, { top: number; bottom: number }>;
};
type Item = {
  e: any;
  paper?: Paper;
  top: number;
  bottom: number;
  left: number;
  right: number;
  baseline?: number;
};
const across = (n: Point) => ({ x: n.y, y: -n.x });

// Native paths rotate around the bounds midpoint, which may be anywhere
// relative to their first sample. Never rewrite or normalise the samples.
function measure(e: any, axis: Point, owner: Paper | undefined, at: Paper[]) {
  const [u, v] = axes(e);
  let x = (e.width || 0) / 2,
    y = (e.height || 0) / 2;
  if (e.points?.length) {
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      b = -Infinity;
    for (const [a, h] of e.points) {
      l = Math.min(l, a);
      r = Math.max(r, a);
      t = Math.min(t, h);
      b = Math.max(b, h);
    }
    x = (l + r) / 2;
    y = (t + b) / 2;
  }
  const pivot = { x: e.x + x, y: e.y + y };
  const bounds = (paper?: Paper) => {
    const n = paper?.down || axis,
      t = across(n);
    const center = paper ? local(paper.box, pivot) : { x: dot(t, pivot), y: dot(n, pivot) };
    let top = Infinity,
      bottom = -Infinity,
      left = Infinity,
      right = -Infinity;
    if (e.points?.length) {
      const ux = dot(t, u),
        vx = dot(t, v),
        uy = dot(n, u),
        vy = dot(n, v);
      for (const [a, h] of e.points) {
        const xx = center.x + ux * (a - x) + vx * (h - y),
          yy = center.y + uy * (a - x) + vy * (h - y);
        top = Math.min(top, yy);
        bottom = Math.max(bottom, yy);
        left = Math.min(left, xx);
        right = Math.max(right, xx);
      }
    } else {
      const extent = (target: Point) => {
        const a = Math.abs(x * dot(u, target)),
          b = Math.abs(y * dot(v, target));
        return e.type === "ellipse" ? Math.hypot(a, b) : e.type === "diamond" ? Math.max(a, b) : a + b;
      };
      const w = extent(t),
        h = extent(n);
      left = center.x - w;
      right = center.x + w;
      top = center.y - h;
      bottom = center.y + h;
    }
    const pad = e.type === "text" || e.type === "image" || isBox(e) ? 0 : (e.strokeWidth || 0) / 2;
    return { e, paper, left: left - pad, right: right + pad, top: top - pad, bottom: bottom + pad };
  };
  // Unlinked handwriting follows the frontmost enclosing paper during a local
  // insertion. This is geometric inclusion, never a change to its ownership.
  let item: Item;
  if (owner) item = bounds(owner);
  else {
    for (let i = at.length - 1; i >= 0; i--) {
      const { box } = at[i],
        p = local(box, pivot);
      if (p.x < 0 || p.x > box.width || p.y < 0 || p.y > box.height) continue;
      const b = bounds(at[i]);
      if (b.left >= -EPS && b.right <= box.width + EPS && b.top >= -EPS && b.bottom <= box.height + EPS)
        item = b;
      break;
    }
    item ??= bounds();
  }
  return item;
}

// Keep each group, frame, binding graph rigid.
class Components {
  private parents = new Map<string, string>();
  private groups = new Map<string, string>();
  root(id: string): string {
    let p = id;
    while (this.parents.has(p)) p = this.parents.get(p);
    if (p !== id) this.parents.set(id, p);
    return p;
  }
  connect(id: string, other?: string) {
    if (!other) return;
    const a = this.root(id),
      b = this.root(other);
    if (a !== b) this.parents.set(a, b);
  }
  record(e: any) {
    for (const g of e.groupIds || []) {
      this.connect(e.id, this.groups.get(g));
      this.groups.set(g, e.id);
    }
    for (const ref of e.boundElements || []) this.connect(e.id, ref.id);
    for (const ref of [e.frameId, e.containerId, e.startBinding?.elementId, e.endBinding?.elementId])
      this.connect(e.id, ref);
  }
}

// Associate short handwriting runs with nearby writing baselines in the
// paper's own coordinates. Existing inserted gaps are already in nearbyRows.
// A dot above an i or j should travel with its stem, even across a gap.
function associate(p: Paper, items: Item[], components: Components) {
  const g = meta(p.box);
  const step = pitch(g) || 32 * g.scale;
  const marks: Item[] = [],
    stems = new Map<number, Item[]>();
  const title = titleY(p.box);
  if (!writing(g) && title == null) return;
  for (const item of items) {
    const { top, bottom, left, right, e } = item;
    if (e.type !== "freedraw" && e.type !== "text") continue;
    const h = bottom - top;
    // A crossing diagram is moved intact, with no attempt at attaching it to one row.
    if (h > step * 1.55 && e.type === "freedraw") continue;
    const target = bottom - Math.min(h, step) * 0.18;
    const rows = nearbyRows(p.box, target);
    const baseline = rows
      .filter((y) => y > top - EPS && y <= bottom + step * 0.57)
      .sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
    // Labels can also be written just below the last line of a section.
    item.baseline = baseline ?? rows.find((y) => y < top && top - y <= step * 0.22);
    if (e.type === "freedraw" && h <= step * 0.29 && right - left < step * 0.4) marks.push(item);
    else if (item.baseline !== undefined && right - left < step * 3) {
      for (let k = Math.floor(left / step); k <= Math.floor(right / step); k++) {
        if (!stems.has(k)) stems.set(k, []);
        stems.get(k).push(item);
      }
    }
  }
  for (const mark of marks) {
    const x = (mark.left + mark.right) / 2,
      k = Math.floor(x / step);
    let best: Item,
      score = Infinity;
    for (let j = k - 1; j <= k + 1; j++)
      for (const stem of stems.get(j) || []) {
        const dx = Math.max(0, stem.left - x, x - stem.right),
          gap = stem.top - mark.bottom;
        if (dx > step * 0.14 || gap < -step * 0.2 || gap > step * 0.44) continue;
        const d = dx + Math.abs(gap);
        if (d < score) {
          best = stem;
          score = d;
        }
      }
    if (best) {
      mark.baseline = best.baseline;
      components.connect(mark.e.id, best.e.id);
    }
  }
  // Include the full extent of a rigid object sharing a row. For example,
  // a labelled diagram crossing the boundary moves with its bound text.
  const spans = new Map<string, { top: number; bottom: number }>();
  for (const i of items) {
    const id = components.root(i.e.id);
    const r = spans.get(id) ?? { top: i.top, bottom: i.bottom };
    r.top = Math.min(r.top, i.top);
    r.bottom = Math.max(r.bottom, i.bottom);
    spans.set(id, r);
  }
  for (const item of items) {
    const y = item.baseline;
    if (y === undefined) continue;
    const span = spans.get(components.root(item.e.id));
    const r = p.rows.get(y) ?? { top: y, bottom: y };
    r.top = Math.min(r.top, span.top);
    r.bottom = Math.max(r.bottom, span.bottom);
    p.rows.set(y, r);
  }
}

function protect(p: Paper, seam: number) {
  // Allow for adjacent letters, ascenders and descenders. If any part of
  // the row would move, include that row's original guide in the move.
  for (const row of Array.from(p.rows.values()).sort((a, b) => b.top - a.top)) {
    if (row.top < seam && row.bottom >= seam - EPS) seam = Math.max(0, row.top - EPS * 8);
  }
  return seam;
}

function lock(e: any): Obstruction | undefined {
  // Linked rectangles have a native edit guard. Only a user lock should stop
  // a plugin transform, including one arriving through a chain of collisions.
  const g = meta(e);
  if (isBox(e)) {
    if (g.positionLocked || (e.locked && !g.linked && !g.parent && !g.peers?.length))
      return { message: "Unlock this template before inserting more space.", element: e };
  } else if (e.locked) return { message: "Unlock this item before inserting more space.", element: e };
}
const conflict = (element: any): Obstruction => ({
  element,
  message: "This would separate connected artwork. Choose a different boundary.",
});
type Result = { distance: number; changes: any[]; limit?: Obstruction };

/** Resolve ownership and row associations once at pointer-down. Every frame
 * and the final commit reuse this scene, even after reversing a drag. */
export class Expansion {
  axis: Point = { x: 0, y: 1 };
  boundary: Point;
  target?: any;
  step = 0;
  seam = 0;
  issue?: Obstruction;
  private chain?: PushChain;
  private boxes = new Map<string, any>();

  constructor(
    all: any[],
    start: Point,
    private mode: Mode,
    selected?: string,
  ) {
    this.boundary = start;
    const live = all.filter((e) => !e.isDeleted && !e.customData?.studyBorder);
    const boxes = live.filter(isBox).map(own);
    for (const box of boxes) this.boxes.set(box.id, box);
    const picked = this.boxes.get(selected);
    const target = picked && contains(picked, start) ? picked : topAt(boxes, start);
    if (!target) return;
    this.target = target;
    const cut = local(target, start);
    this.seam = cut.y;
    this.axis = direction(target, "s");
    if (this.mode === "ruled") this.step = repeatPitch(meta(target));
    this.issue = lock(target);
    if (this.issue) return;

    const papers: Paper[] = boxes.map((box) => ({ box, down: direction(box, "s"), rows: new Map() }));
    const primary = papers.find((p) => p.box === target);
    const owners = new Map<string, Paper>();
    const ancestors = new Set<string>();
    const localBoxes = new Set<string>([target.id]);
    const children = new Map<string, string[]>();
    for (const p of papers) {
      const g = meta(p.box);
      if (g.linked) for (const id of g.ids) owners.set(id, p);
      if (surrounds(p.box, target)) ancestors.add(p.box.id);
      if (g.parent && meta(this.boxes.get(g.parent))?.linked) {
        if (!children.has(g.parent)) children.set(g.parent, []);
        children.get(g.parent).push(p.box.id);
      }
    }
    for (const id of localBoxes) for (const child of children.get(id) || []) localBoxes.add(child);

    const components = new Components();
    const inside: Item[] = [];
    const surfaces = new Set<string>();
    const foreign = new Set<string>();
    for (const e of live) components.record(e);
    // Nesting carries a subtree, while peer links are intentionally absent
    // from this graph. A neighbour only moves on contact.
    for (const b of boxes) {
      if (b === target || ancestors.has(b.id)) continue;
      const parent = this.boxes.get(meta(b).parent);
      if (!localBoxes.has(b.id)) foreign.add(b.id);
      if (parent && meta(parent).linked && !ancestors.has(parent.id) && parent !== target) {
        components.connect(b.id, parent.id);
        if (surrounds(parent, b)) continue;
      }
      surfaces.add(b.id);
      if (parent === target && localBoxes.has(b.id)) {
        const child = measure(b, this.axis, primary, []);
        // A nested worksheet is a rigid item. Keep its top edge above
        // the gap or move the entire child together with its contents.
        inside.push(child);
        primary.rows.set(b.id, { top: child.top, bottom: child.bottom });
      }
    }
    for (const e of live) {
      if (isBox(e)) continue;
      const item = measure(e, this.axis, owners.get(e.id), papers);
      const box = item.paper?.box;
      if (box === target) inside.push(item);
      else if (box && !ancestors.has(box.id)) components.connect(e.id, box.id);
      // A template's own surface shields its contents. Include protruding
      // ink separately, since it can make contact before the border does.
      if (
        !box ||
        ancestors.has(box.id) ||
        item.left < -EPS ||
        item.right > box.width + EPS ||
        item.top < -EPS ||
        item.bottom > box.height + EPS
      )
        surfaces.add(e.id);
    }

    associate(primary, inside, components);
    this.seam = protect(primary, cut.y);
    this.boundary = world(target, { x: cut.x, y: this.seam });
    const internal = new Set<string>(),
      moving = new Set<string>();
    for (const item of inside) {
      const root = components.root(item.e.id);
      internal.add(root);
      if (item.bottom > this.seam + EPS || item.baseline >= this.seam) moving.add(root);
    }

    const source: Unit = { records: [], surfaces: [target] };
    const others = new Map<string, Unit>();
    const selectedRoot = components.root(target.id);
    for (const record of live) {
      const e = this.boxes.get(record.id) || record;
      if (e === target) continue;
      const root = components.root(e.id);
      if (root === selectedRoot) {
        this.issue = conflict(e);
        return;
      }
      if (ancestors.has(e.id)) continue;
      if (internal.has(root)) {
        if (!moving.has(root)) continue;
        this.issue = lock(e) || (foreign.has(e.id) ? conflict(e) : undefined);
        if (this.issue) return;
        source.records.push(e);
        if (surfaces.has(e.id) && !localBoxes.has(e.id)) source.surfaces.push(e);
        continue;
      }
      let unit = others.get(root);
      if (!unit) {
        unit = { records: [], surfaces: [] };
        others.set(root, unit);
      }
      unit.records.push(e);
      if (surfaces.has(e.id)) unit.surfaces.push(e);
      unit.lock ??= lock(e);
    }
    this.chain = new PushChain(source, Array.from(others.values()), this.axis);
  }

  preview(rawDistance: number, visible?: (e: any, dx: number, dy: number) => boolean): Result {
    const raw = Number.isFinite(rawDistance) ? Math.max(0, rawDistance) : 0;
    const request = this.step ? Math.round(raw / this.step + 1e-10) * this.step : raw;
    if (!this.chain || request <= EPS) return { distance: 0, changes: [] };
    const { distance, limit, moving } = this.chain.resolve(request, this.step);
    if (distance <= EPS) return { distance: 0, changes: [], limit };
    const b = this.target,
      delta = mul(this.axis, distance);
    // Moving the centre by half the growth keeps the rotated top edge fixed.
    const grown = {
      ...b,
      x: b.x + delta.x / 2,
      y: b.y + (delta.y - distance) / 2,
      height: b.height + distance,
    };
    const changes = [patch(grown, insertRegion(b, this.seam, distance, this.step ? this.mode : "empty"))];
    const moved = new Map<string, any>([[b.id, changes[0]]]);
    for (const { unit, at } of moving) {
      if (distance <= at + EPS) break;
      const shift = mul(this.axis, distance - at);
      for (const e of unit.records) {
        if (visible && !isBox(e) && !visible(e, shift.x, shift.y)) continue;
        const next = { ...e, x: e.x + shift.x, y: e.y + shift.y };
        changes.push(next);
        if (isBox(e)) moved.set(e.id, next);
      }
    }
    // Only clear containment that this gesture broke. Never adopt unrelated
    // artwork or resize an ancestor merely because the boundary passed it.
    for (let i = 0; i < changes.length; i++) {
      const child = changes[i],
        g = meta(child);
      if (!g?.parent) continue;
      const parent = this.boxes.get(g.parent);
      if (
        parent &&
        surrounds(parent, this.boxes.get(child.id)) &&
        !surrounds(moved.get(parent.id) || parent, child)
      ) {
        changes[i] = patch(
          { ...child, locked: !!(g.linked || g.positionLocked || g.peers?.length) },
          { parent: null },
        );
      }
    }
    return { changes, distance, limit };
  }
}
