import { direction, center, mul, add } from "./spatial";
import { contains } from "./geometry";
import { intersectsInk, partition } from "./ink";

type Order = { id: string; before?: string; after?: string; back?: boolean };
export type EditOptions = {
  order?: Order;
  targets?: string[];
  edge?: { before: any; side: string };
  fresh?: Set<string>;
  split?: boolean;
};
const guide = (e: any) => e?.customData?.studyTemplate;
const bounds = (n: number, v: number) => Math.max(0, Math.min(n / 3, Number.isFinite(v) ? v : 0));

// Fit inside the usable viewport, in scene units, without changing the camera.
export function fitBounds(s: any, padding: any, width: number, height: number) {
  const z = s.zoom.value;
  const left = bounds(width, padding?.left) + 12,
    top = bounds(height, padding?.top) + 12;
  const w = (width - left - bounds(width, padding?.right) - 12) / z;
  const h = (height - top - bounds(height, padding?.bottom) - 12) / z;
  return w >= 16 && h >= 16
    ? { x: left / z - s.scrollX, y: top / z - s.scrollY, width: w, height: h, angle: 0 }
    : null;
}
export function topAt(boxes: any[], p: { x: number; y: number }) {
  for (let i = boxes.length - 1; i >= 0; i--) if (contains(boxes[i], p)) return boxes[i];
}
export function layerMove(boxes: any[], id: string, step: number): Order | null {
  const index = boxes.findIndex((e) => e.id === id);
  const next = Math.min(boxes.length - 1, Math.max(0, index + step));
  if (index < 0 || index === next) return null;
  return step < 0 ? { id, before: boxes[next].id } : { id, after: boxes[next].id };
}
export function reorder(records: any[], order?: Order) {
  if (!order) return records;
  const b = records.find((e) => e.id === order.id && !e.isDeleted);
  if (!b) return records;
  const others = records.filter((e) => e !== b);
  const i = order.back ? 0 : others.findIndex((e) => e.id === (order.before || order.after) && !e.isDeleted);
  if (i < 0) return records;
  // Excalidraw assigns the fractional index between the two destination neighbours.
  others.splice(i + (order.after ? 1 : 0), 0, { ...b, index: null });
  return others;
}
export const revised = (e: any) => ({
  ...e,
  version: (e.version || 0) + 1,
  versionNonce: Math.floor(Math.random() * 2147483647),
  updated: Date.now(),
});

// A side edit sweeps only the strip between the starting and final edge.
export function swept(before: any, after: any, side: string) {
  const horizontal = side === "w" || side === "e";
  const size = horizontal ? "width" : "height",
    length = Math.abs(before[size] - after[size]);
  const origin = add(center(before), mul(direction(before, side), after[size] / 2));
  const width = horizontal ? length : before.width,
    height = horizontal ? before.height : length;
  return { x: origin.x - width / 2, y: origin.y - height / 2, width, height, angle: before.angle };
}
// Only reclassify ink touched by this operation. A translation never collects
// unrelated notes merely because a template passes over them.
export function distribute(elements: any[], boxes: any[], options: EditOptions, makeId: () => string) {
  const scope = new Set(options.targets || []);
  const region = boxes
    .filter((b) => scope.has(b.id))
    .map((b) => (options.edge ? swept(options.edge.before, b, options.edge.side) : b));
  const memberships = new Map<string, Set<string>>();
  const prior = new Set<string>();
  for (const b of boxes) {
    const g = guide(b);
    const ids = new Set<string>(g.ids);
    memberships.set(b.id, ids);
    if (!options.edge && scope.has(b.id)) for (const id of ids) prior.add(id);
  }
  let split = false,
    modified = false;
  const ordered: any[] = [];
  for (const e of elements) {
    if (
      e.type !== "freedraw" ||
      e.isDeleted ||
      (!options.fresh?.has(e.id) && !prior.has(e.id) && !region.some((b) => intersectsInk(e, b)))
    ) {
      ordered.push(e);
      continue;
    }
    const parts = partition(e, boxes, makeId);
    if (!parts.length) {
      ordered.push(e);
      continue;
    }
    for (const ids of memberships.values()) ids.delete(e.id);
    if (parts.length > 1 && options.split === false) {
      ordered.push(e);
      continue;
    }
    if (parts.length > 1) split = true;
    for (const p of parts) {
      if (p.owner) memberships.get(p.owner)?.add(p.element.id);
      ordered.push(p.element === e ? e : revised(p.element));
    }
  }
  const adjusted = ordered.map((e) => {
    if (!memberships.has(e.id) || e.isDeleted) return e;
    const g = guide(e),
      next = memberships.get(e.id);
    if (next.size === g.ids.length && g.ids.every((id) => next.has(id))) return e;
    modified = true;
    return revised({ ...e, customData: { ...e.customData, studyTemplate: { ...g, ids: [...next] } } });
  });
  return { elements: adjusted, split, modified };
}
