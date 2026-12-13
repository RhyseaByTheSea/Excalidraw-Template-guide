import { footprint, extent, gap } from "./contact";
import { EPS, Point } from "./spatial";

export type Obstruction = { element: any; message: string };
export type Unit = { records: any[]; surfaces: any[]; lock?: Obstruction };
type Part = ReturnType<typeof extent> & { shape: ReturnType<typeof footprint> };
type Body = { unit: Unit; parts: Part[]; at: number };

/**
 * All translations are parallel. If A first moves after a units of growth and
 * B is b units beyond A, reaching B costs a+b. The shortest such route to B
 * gives the largest required translation, even when several objects reach it.
 * Work in the original snapshot so dragging back reverses the exact same path.
 */
export class PushChain {
  private bodies: Body[];
  private moving: Body[] = [];
  private reach = 0;
  private stop?: Body;

  constructor(
    source: Unit,
    others: Unit[],
    private axis: Point,
  ) {
    this.bodies = [source, ...others].map((unit) => ({
      unit,
      at: Infinity,
      parts: unit.surfaces.map((e) => {
        const shape = footprint(e);
        return { shape, ...extent(shape, axis) };
      }),
    }));
  }

  // Only explore a little farther than the current drag. Reuse that solution
  // across frames, including reversals and fine adjustments near an obstacle.
  private solve(distance: number) {
    this.reach = Math.max(128, distance * 2);
    this.moving = [];
    this.stop = undefined;
    for (const b of this.bodies) b.at = Infinity;
    const source = this.bodies[0];
    source.at = 0;
    const pending = new Set([source]);
    while (pending.size) {
      let first: Body;
      for (const b of pending) if (!first || b.at < first.at) first = b;
      pending.delete(first);
      if (first.unit.lock) {
        this.stop = first;
        break;
      }
      this.moving.push(first);
      for (const other of this.bodies) {
        if (other.at <= first.at + EPS) continue;
        // Only actual pairs of shapes can transmit a push. A group's empty
        // interior and the white space between separate pen strokes are free.
        for (const a of first.parts)
          for (const b of other.parts) {
            if (
              b.left >= a.right - EPS ||
              b.right <= a.left + EPS ||
              b.bottom <= a.top + EPS ||
              b.top - a.bottom >= Math.min(other.at, this.reach) - first.at
            )
              continue;
            const at = first.at + gap(a.shape, b.shape, this.axis);
            if (at < this.reach && at < other.at) {
              other.at = at;
              pending.add(other);
            }
          }
      }
    }
  }

  resolve(request: number, step: number) {
    if (request > this.reach) this.solve(request);
    const hit = this.stop && request > this.stop.at + EPS ? this.stop : undefined;
    const distance = !hit ? request : step ? Math.floor((hit.at + EPS) / step) * step : hit.at;
    return { distance, limit: hit?.unit.lock, moving: this.moving };
  }
}
