import { inherit } from "./borders";
import { eligible, duplicateRecords, transform, transformed, world } from "./geometry";
import { isBox, own, patch, meta } from "./scene";
import {
  Point,
  EPS,
  center,
  mul,
  add,
  shift,
  direction,
  touches,
  travel,
  intersects,
  surrounds,
  findSnap,
  candidates,
  Snap,
} from "./spatial";
const peers = (b: any): string[] => (Array.isArray(meta(b)?.peers) ? meta(b).peers : []);
const nativeLock = (b: any) =>
  !!(meta(b).linked || meta(b).positionLocked || meta(b).parent || peers(b).length);
const area = (b: any) => b.width * b.height;
const ids = (boxes: any[]) => new Set<string>(boxes.map((b) => b.id));

/** A transaction on an immutable snapshot. Direct edges are reciprocal.
 * Parent links point from every member of a nested component to its container.
 * Only explicit edits are written back. Opening an old drawing never rewrites it. */
export class Layout {
  boxes = new Map<string, any>();
  edits = new Map<string, any>();
  constructor(public all: any[]) {
    for (const e of all) if (isBox(e)) this.boxes.set(e.id, own(e));
  }
  get list() {
    return Array.from(this.boxes.values());
  }
  get changes() {
    return Array.from(this.edits.values());
  }
  get(id: string) {
    return this.boxes.get(id);
  }
  put(e: any) {
    if (isBox(e)) {
      e = { ...e, locked: nativeLock(e) };
      this.boxes.set(e.id, e);
    }
    this.edits.set(e.id, e);
  }
  set(id: string, fields: any) {
    this.put(patch(this.get(id), fields));
  }
  family(id: string) {
    const found = new Set<string>([id]);
    for (const k of found)
      for (const n of peers(this.get(k)))
        if (this.boxes.has(n) && peers(this.get(n)).includes(k)) found.add(n);
    return Array.from(found, (k) => this.get(k)).filter(Boolean);
  }
  // Follow child edges only in the downward direction. Use a visited set so
  // malformed references and cycles cannot transform the same object twice.
  subtree(roots: any[]) {
    const found = ids(roots);
    const children = new Map<string, string[]>();
    for (const e of this.boxes.values()) {
      const p = meta(e).parent;
      if (!p) continue;
      if (!children.has(p)) children.set(p, []);
      children.get(p).push(e.id);
    }
    for (const id of found)
      if (meta(this.get(id))?.linked) for (const child of children.get(id) || []) found.add(child);
    return Array.from(found, (id) => this.get(id));
  }
  records(roots: any[]) {
    const boxes = this.subtree(roots),
      ink = new Set<string>();
    for (const b of boxes) if (meta(b).linked) for (const id of meta(b).ids) ink.add(id);
    return [...boxes, ...this.all.filter((e) => !e.isDeleted && !isBox(e) && ink.has(e.id))];
  }
  duplicate(id: string, whole = true, onCopy?: (selectedId: string) => void) {
    const used = ids(this.all);
    const makeId = () => {
      let key = "";
      do {
        key = Array.from(
          crypto.getRandomValues(new Uint8Array(8)),
          (v) => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[v % 62],
        ).join("");
      } while (used.has(key));
      used.add(key);
      return key;
    };
    // Graph traversal starts at the selected paper, which may be any layer.
    // Preserve scene order so the copy has the same foreground paper and ink.
    const stack = new Map(this.all.map((e, i) => [e.id, i]));
    const originals = this.records(whole ? this.family(id) : [this.get(id)]);
    originals.sort((a, b) => (stack.get(a.id) ?? -1) - (stack.get(b.id) ?? -1));
    const copies = duplicateRecords(originals, makeId);
    const selected = copies[originals.findIndex((e) => e.id === id)];
    if (selected) onCopy?.(selected.id);
    return copies;
  }
  parentOf(group: any[]) {
    const excluded = ids(this.subtree(group));
    return (
      this.list
        .filter((b) => meta(b).linked && !excluded.has(b.id) && group.every((c) => surrounds(b, c)))
        .sort((a, b) => area(a) - area(b))[0]?.id || null
    );
  }
  reparent(id: string) {
    const group = this.family(id),
      parent = this.parentOf(group);
    for (const b of group) if ((meta(b).parent || null) !== parent) this.set(b.id, { parent });
  }
  connect(a: string, b: string, stationary = a) {
    if (a === b || !this.get(a) || !this.get(b)) return false;
    const left = this.family(a),
      right = this.family(b);
    if (peers(this.get(a)).includes(b)) return false;
    if (
      !left.some((e) => e.id === b) &&
      (this.subtree(left).some((e) => e.id === b) || this.subtree(right).some((e) => e.id === a))
    )
      return false;
    inherit(this, a, b, stationary);
    for (const [id, other] of [
      [a, b],
      [b, a],
    ]) {
      const box = this.get(id);
      this.set(id, {
        peers: [...peers(box), other],
        apart: (meta(box).apart || []).filter((k) => k !== other),
      });
    }
    this.reparent(a);
    return true;
  }
  unlink(id: string, whole = false, tol = 14) {
    const group = this.family(id);
    for (const box of group) {
      const remain = whole || box.id === id ? [] : peers(box).filter((n) => n !== id);
      this.set(box.id, { peers: remain });
    }
    // Keep coincident neighbours apart until the user actually separates them.
    for (const box of group) {
      const still = ids(this.family(box.id));
      const apart = new Set<string>(meta(box).apart || []);
      for (const other of group)
        if (!still.has(other.id) && candidates(box, other, tol).length) apart.add(other.id);
      this.set(box.id, { apart: [...apart] });
    }
  }
  release(id: string) {
    for (const box of this.list) if (meta(box).parent === id) this.set(box.id, { parent: null });
  }
  remove(id: string) {
    this.unlink(id);
    this.release(id);
    for (const b of this.list)
      if (meta(b).apart?.includes(id)) this.set(b.id, { apart: meta(b).apart.filter((k) => k !== id) });
    this.put({ ...this.get(id), isDeleted: true });
    this.boxes.delete(id);
  }
  toggleContents(id: string) {
    if (meta(this.get(id)).linked) {
      this.set(id, { linked: false, ids: [] });
      this.release(id);
    } else {
      this.set(id, { linked: true });
      this.capture(id);
    }
  }
  capture(id: string) {
    const box = this.get(id);
    if (!meta(box).linked) return;
    const seen = ids(this.family(id));
    for (const candidate of this.list) {
      if (seen.has(candidate.id) || !surrounds(box, candidate)) continue;
      const group = this.family(candidate.id);
      group.forEach((e) => seen.add(e.id));
      if (this.parentOf(group) === id) this.reparent(candidate.id);
    }
    // A new inner paper can take ownership from its enclosing ancestors,
    // never from an unrelated or smaller paper.
    const ancestors = new Set<string>();
    let parent = meta(box).parent;
    while (parent && this.get(parent) && !ancestors.has(parent)) {
      ancestors.add(parent);
      parent = meta(this.get(parent)).parent;
    }
    const unavailable = new Set<string>();
    for (const b of this.list)
      if (b.id !== id && !ancestors.has(b.id) && meta(b).linked)
        for (const k of meta(b).ids) unavailable.add(k);
    const ink = eligible(box, this.all, unavailable),
      claimed = new Set(ink);
    this.set(id, { ids: ink });
    for (const k of ancestors) {
      const old = meta(this.get(k)).ids,
        remaining = old.filter((n) => !claimed.has(n));
      if (old.length !== remaining.length) this.set(k, { ids: remaining });
    }
  }
  insert(b: any, target?: string) {
    this.put(b);
    if (!target || !this.connect(b.id, target, target)) this.reparent(b.id);
    this.capture(b.id);
    return this.get(b.id);
  }
  checkSeparation(id: string, tol: number, released: Set<string>) {
    for (const b of this.family(id))
      for (const k of meta(b).apart || []) {
        if (!this.get(k) || !candidates(b, this.get(k), tol).length) released.add(JSON.stringify([b.id, k]));
      }
  }
  snap(id: string, tol: number, released?: Set<string>) {
    const family = this.family(id),
      skip = ids(this.subtree(family));
    const existing = this.list.filter((b) => !skip.has(b.id));
    // A new container around an existing paper takes precedence over a snap.
    if (family.some((m) => existing.some((b) => surrounds(m, b)))) return null;
    const parent = this.parentOf(family);
    const others = existing.filter(
      (b) => !family.some((m) => surrounds(b, m)) && (!parent || surrounds(this.get(parent), b)),
    );
    const snap = findSnap(family, others, tol, released);
    if (!snap) return null;
    if (parent && family.some((b) => !surrounds(this.get(parent), shift(b, snap.offset)))) return null;
    const active = ids(this.records(family));
    for (const e of this.changes) if (active.has(e.id)) this.put(shift(e, snap.offset));
    return snap;
  }
  finishMove(id: string, tol: number, snap?: Snap, released?: Set<string>) {
    const family = this.family(id);
    for (const b of family)
      for (const k of meta(b).apart || []) {
        const other = this.get(k);
        if (other && !released?.has(JSON.stringify([b.id, k])) && candidates(b, other, tol).length) continue;
        for (const [x, y] of [
          [b.id, k],
          [k, b.id],
        ])
          if (this.get(x)) this.set(x, { apart: (meta(this.get(x)).apart || []).filter((n) => n !== y) });
      }
    if (!snap || !this.connect(snap.moving, snap.target, snap.target)) this.reparent(id);
  }
  // Return the blocking template, if any. No partial edits are allowed.
  transform(id: string, handle: string, start: Point, end: Point) {
    const root = this.get(id),
      family = this.family(id);
    if (handle.length === 1) return this.side(root, family, handle, start, end);
    const items = this.records(family);
    const blocked = items.find((e) => meta(e)?.positionLocked);
    if (blocked) return blocked;
    if (handle === "move") {
      const offset = add(end, mul(start, -1));
      for (const e of items) this.put(shift(e, offset));
    } else if (handle === "rotate") {
      const c = center(root),
        theta = (p: Point) => Math.atan2(p.y - c.y, p.x - c.x);
      const delta = theta(end) - theta(start),
        cos = Math.cos(delta),
        sin = Math.sin(delta);
      const map = (p: Point) => ({
        x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin,
        y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos,
      });
      for (const e of items) this.put(transformed(e, map, delta, 1));
    } else if (!meta(root).linked && family.length === 1) {
      this.put(transform(root, handle, start, end, [])[0]);
    } else {
      const next = transform(patch(root, { linked: true }), handle, start, end, [])[0];
      const anchor = world(root, {
        x: handle.includes("w") ? root.width : 0,
        y: handle.includes("n") ? root.height : 0,
      });
      const scale = Math.max(
        next.width / root.width,
        ...items.filter(isBox).map((b) => Math.min(1, 16 / Math.min(b.width, b.height))),
      );
      const map = (p: Point) => add(anchor, mul(add(p, mul(anchor, -1)), scale));
      for (const e of items) {
        const out = transformed(e, map, 0, scale),
          g = meta(e);
        this.put(
          g ? patch(out, { ox: (g.ox || 0) * scale, oy: (g.oy || 0) * scale, scale: g.scale * scale }) : out,
        );
      }
    }
    return null;
  }
  private side(root: any, family: any[], side: string, start: Point, end: Point) {
    if (meta(root).positionLocked) return root;
    const n = direction(root, side),
      axis = ["w", "e"].includes(side) ? "width" : "height";
    const next = transform(root, side, start, end, [])[0];
    const delta = next[axis] - root[axis];
    const moving = new Set<string>([root.id]);
    for (const k of moving)
      for (const b of family) if (!moving.has(b.id) && touches(this.get(k), b, n)) moving.add(b.id);
    const pushed = family.filter((b) => b.id !== root.id && moving.has(b.id));
    const records = this.records(pushed);
    const locked = records.find((e) => meta(e)?.positionLocked);
    if (locked) return locked;
    let limit = Math.abs(delta);
    const velocity = mul(n, Math.sign(delta));
    for (const obstacle of family.filter((b) => !moving.has(b.id))) {
      if (delta > 0 && !intersects(root, obstacle) && intersects(next, obstacle)) {
        let lo = 0,
          hi = limit;
        for (let i = 0; i < 35; i++) {
          const mid = (lo + hi) / 2;
          const test = transform(root, side, start, add(start, mul(n, mid)), [])[0];
          if (intersects(test, obstacle)) hi = mid;
          else lo = mid;
        }
        limit = lo;
      }
      for (const b of pushed)
        if (!intersects(b, obstacle)) limit = Math.min(limit, travel(b, obstacle, velocity, limit));
    }
    const offset = mul(velocity, limit);
    this.put(transform(root, side, start, add(start, offset), [])[0]);
    for (const e of records) this.put(shift(e, offset));
    return null;
  }
}
