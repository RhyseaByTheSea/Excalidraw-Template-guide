import { local, world } from "./geometry";
import { topAt } from "./layers";
import { isBox, meta, own, patch } from "./scene";
import { insertRegion, nearbyRows, pitch, repeatPitch, titleY, writing } from "./patterns";
import { Point, add, axes, direction, dot, EPS, mul, span, surrounds } from "./spatial";

type Mode = "empty" | "ruled";
type Problem = { message: string; element: any };
type Paper = {
  box: any;
  down: Point;
  rows: Map<number, { top: number; bottom: number }>;
  seam?: number;
  move?: boolean;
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
type Action = { e: any; axis: Point; seam?: number };
const south = { x: 0, y: 1 };
const same = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < EPS;
const across = (n: Point) => ({ x: n.y, y: -n.x });

// A line crossing a tilted rectangle has a finite segment inside the box.
// Use its midpoint, rather than a corner or the axis-aligned bounding box.
function intersection(box: any, axis: Point, start: Point) {
  const p = local(box, start);
  const [u, v] = axes(box),
    tangent = across(axis);
  const dx = dot(tangent, u),
    dy = dot(tangent, v);
  let lo = -Infinity,
    hi = Infinity;
  for (const [at, dir, size] of [
    [p.x, dx, box.width],
    [p.y, dy, box.height],
  ]) {
    if (Math.abs(dir) < EPS) {
      if (at < -EPS || at > size + EPS) return null;
    } else {
      const a = -at / dir,
        b = (size - at) / dir;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
    }
  }
  if (hi - lo < EPS) return null;
  return {
    seam: Math.max(0, Math.min(box.height, p.y + (dy * (lo + hi)) / 2)),
    distance: Math.max(lo, 0, -hi),
  };
}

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
  const endpoint = ([a, h]: number[]) => add(pivot, add(mul(u, a - x), mul(v, h - y)));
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
    return { e, paper, left, right, top, bottom };
  };
  // Unlinked handwriting still follows the paper under it during a canvas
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
  const pad = e.type === "text" || e.type === "image" ? 0 : (e.strokeWidth || 0) / 2;
  item.top -= pad;
  item.bottom += pad;
  return { item, endpoint };
}

// Keep each group, frame, binding graph and continuous split stroke rigid.
class Components {
  private parents = new Map<string, string>();
  private groups = new Map<string, string>();
  private tips = new Map<string, string>();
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
  touch(e: any, pt: Point) {
    // The splitter preserves the native seed and the exact shared sample.
    const key = [e.seed, Math.round(pt.x * 1e5), Math.round(pt.y * 1e5)].join("/");
    this.connect(e.id, this.tips.get(key));
    this.tips.set(key, e.id);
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

/** An immutable drag snapshot. Only preview() runs on pointer movement.
 * Scene.commit consumes the returned changes with no capture/split targets. */
export class Expansion {
  axis: Point;
  boundary: Point;
  step = 0;
  // Expose local cuts to draw a truthful preview when several different
  // paper orientations or protected rows intersect the same gesture.
  readonly cuts = new Map<string, number>();
  issue?: Problem;
  private actions: Action[] = [];
  private nesting: [any, any][] = [];
  private blocker?: Problem;

  constructor(
    all: any[],
    start: Point,
    private mode: Mode,
  ) {
    const live = all.filter((e) => !e.isDeleted && !e.customData?.studyBorder);
    const boxes = live.filter(isBox).map(own);
    const primary = topAt(boxes, start);
    this.axis = primary ? direction(primary, "s") : south;
    this.boundary = start;
    const papers: Paper[] = boxes.map((box) => ({ box, down: direction(box, "s"), rows: new Map() }));
    const paperById = new Map(papers.map((p) => [p.box.id, p]));
    const owners = new Map<string, Paper>();
    const buckets = new Map<Paper, Item[]>();
    for (const p of papers) {
      const g = meta(p.box);
      buckets.set(p, []);
      if (g.linked) for (const id of g.ids) owners.set(id, p);
      const parent = paperById.get(g.parent);
      if (parent && !same(parent.down, p.down) && surrounds(parent.box, p.box))
        this.nesting.push([parent.box, p.box]);
    }
    const components = new Components(),
      items: Item[] = [];
    for (const e of live) {
      components.record(e);
      if (isBox(e)) continue;
      const { item, endpoint } = measure(e, this.axis, owners.get(e.id), papers);
      if (e.type === "freedraw" && e.points?.length) {
        components.touch(e, endpoint(e.points[0]));
        components.touch(e, endpoint(e.points[e.points.length - 1]));
      }
      if (item.paper) buckets.get(item.paper).push(item);
      items.push(item);
    }
    let reference = paperById.get(primary?.id);
    if (!reference) {
      let best = Infinity;
      for (const p of papers) {
        if (!writing(meta(p.box))) continue;
        const cross = intersection(p.box, this.axis, start);
        if (cross && cross.distance <= best) {
          best = cross.distance;
          reference = p;
        }
      }
    }
    if (this.mode === "ruled" && reference) this.step = repeatPitch(meta(reference.box));
    if (reference && same(this.axis, reference.down)) {
      associate(reference, buckets.get(reference), components);
      const cut = local(reference.box, start);
      this.boundary = world(reference.box, { ...cut, y: protect(reference, cut.y) });
    }
    const line = dot(this.axis, this.boundary);
    for (const p of papers) {
      const range = span(p.box, this.axis);
      if (p.box !== primary && range.lo >= line - EPS) {
        p.move = true;
        continue;
      }
      if (p.box !== primary && range.hi <= line + EPS) continue;
      const cut = intersection(p.box, this.axis, this.boundary);
      if (!cut) continue;
      if (p !== reference || !same(this.axis, p.down)) associate(p, buckets.get(p), components);
      p.seam = protect(p, cut.seam);
      this.cuts.set(p.box.id, p.seam);
    }
    this.plan(items, papers, components, line);
    this.issue = this.blocker;
  }

  private plan(items: Item[], papers: Paper[], components: Components, line: number) {
    const groups = new Map<string, Item[]>();
    for (const item of items) {
      const k = components.root(item.e.id);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(item);
    }
    const incompatible = (element: any) => {
      this.blocker = {
        message: "This would separate connected artwork. Choose a different boundary.",
        element,
      };
    };
    const rigidPapers = new Map<string, Paper[]>();
    for (const p of papers) {
      const k = components.root(p.box.id);
      if (!rigidPapers.has(k)) rigidPapers.set(k, []);
      rigidPapers.get(k).push(p);
      const b = p.box,
        g = meta(b);
      if (!p.move && p.seam === undefined) continue;
      if (g.positionLocked || (b.locked && !g.linked && !g.parent && !g.peers?.length)) {
        this.blocker = { message: "Unlock this template before inserting space.", element: b };
        return;
      }
      this.actions.push({ e: b, axis: p.down, seam: p.seam });
    }
    for (const [k, boxes] of rigidPapers) {
      if (boxes.length < 2 && !groups.has(k)) continue;
      const first = boxes[0];
      if (
        boxes.some(
          (p) => p.seam !== undefined || p.move !== first.move || (p.move && !same(p.down, first.down)),
        )
      ) {
        incompatible(first.box);
        return;
      }
    }
    const moves = (i: Item) =>
      !i.paper
        ? i.bottom > line + EPS
        : i.paper.move ||
          (i.paper.seam !== undefined && (i.bottom > i.paper.seam + EPS || i.baseline >= i.paper.seam));
    for (const [k, members] of groups) {
      const rigid = rigidPapers.get(k)?.[0];
      if (!rigid?.move && !members.some(moves)) continue;
      const axis = rigid?.down || members[0].paper?.down || south;
      for (const i of members) {
        const { e, paper } = i;
        if (e.locked) {
          this.blocker = { message: "Unlock this item before inserting space.", element: e };
          return;
        }
        if (
          !same(axis, paper?.down || south) ||
          (rigid && !rigid.move) ||
          (paper && !moves(i) && (i.baseline !== undefined || paper.seam === undefined))
        ) {
          incompatible(e);
          return;
        }
        this.actions.push({ e, axis });
      }
    }
  }

  preview(
    rawDistance: number,
    visible?: (e: any, dx: number, dy: number) => boolean,
  ): { changes: any[]; distance: number } {
    this.issue = this.blocker;
    const raw = Number.isFinite(rawDistance) ? Math.max(0, rawDistance) : 0;
    const distance = this.step ? Math.round(raw / this.step + 1e-10) * this.step : raw;
    if (distance <= EPS || this.issue) return { changes: [], distance };
    const changes: any[] = [];
    for (const { e, axis, seam } of this.actions) {
      const dx = axis.x * distance,
        dy = axis.y * distance;
      if (seam === undefined) {
        // Visibility is a preview optimisation only. Validation always covers
        // the full drawing, and the final, unfiltered pass includes every item.
        if (!visible || isBox(e) || visible(e, dx, dy)) changes.push({ ...e, x: e.x + dx, y: e.y + dy });
        continue;
      }
      // Native coordinates are the unrotated rectangle's top-left. Moving
      // its centre by half the growth preserves its actual rotated top edge.
      const grown = { ...e, x: e.x + dx / 2, y: e.y + (dy - distance) / 2, height: e.height + distance };
      changes.push(patch(grown, insertRegion(e, seam, distance, this.step ? this.mode : "empty")));
    }
    if (this.nesting.length) {
      const next = new Map(changes.filter(isBox).map((e) => [e.id, e]));
      for (const [parent, child] of this.nesting) {
        if (!surrounds(next.get(parent.id) || parent, next.get(child.id) || child)) {
          this.issue = {
            message: "This would push a rotated template out of its parent. Insert less space.",
            element: child,
          };
          return { changes: [], distance };
        }
      }
    }
    return { changes, distance };
  }
}
