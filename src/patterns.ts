import { ruling } from "./regions";
export { pitch, repeatPitch, writing, titleY, nearbyRows, insertRegion, ExpansionRegion } from "./regions";

// All lengths are scene units. A linked scale changes the paper and its
// ruling together, while ox/oy keep the phase fixed during edge edits.
export const catalog: { id: string; name: string; category: string }[] = [
  { id: "ruled", name: "Ruled paper", category: "Writing" },
  { id: "dotted", name: "Dotted lines", category: "Writing" },
  { id: "exam", name: "Exam response", category: "Writing" },
  { id: "double", name: "Double-spaced", category: "Writing" },
  { id: "blank", name: "Blank box", category: "Writing" },
  { id: "grid", name: "Square grid", category: "Diagrams" },
  { id: "iso", name: "Isometric dots", category: "Diagrams" },
  { id: "dots", name: "Square dots", category: "Diagrams" },
  { id: "graph", name: "Graph paper", category: "Diagrams" },
  { id: "axes", name: "Cartesian axes", category: "Diagrams" },
  { id: "cornell", name: "Cornell notes", category: "Study" },
  { id: "compare", name: "Two columns", category: "Study" },
  { id: "checklist", name: "Checklist", category: "Study" },
  { id: "qa", name: "Question & answer", category: "Study" },
  { id: "working", name: "Working & answer", category: "Study" },
];

export function defaults(id: string): any {
  const pattern = catalog.some((item) => item.id === id) ? id : "ruled";
  const dots = pattern === "dots" || pattern === "iso";
  const graph = pattern === "graph";
  const grid = dots || graph || pattern === "grid" || pattern === "axes";
  const sx = graph ? 12 : 24;
  return {
    pattern,
    sx,
    sy: grid ? sx : pattern === "double" ? 64 : 32,
    weight: graph ? 0.8 : 1,
    diameter: 3,
    opacity: dots ? 24 : graph ? 20 : 16,
    titleEnabled: true,
    expansionRegions: [],
    color: "auto",
    margin: grid ? 8 : 12,
    major: 5,
    majorWeight: 1.6,
    visible: true,
    scale: 1,
    ox: 0,
    oy: 0,
    linked: false,
    ids: [],
  };
}

type Bounds = { x: number; y: number; width: number; height: number };
const num = (n: number, fallback = 0) => (Number.isFinite(n) ? n : fallback);
// Skip every other mark at low zoom. Staying on the original lattice
// prevents drifting and bounds the cost of showing very large templates.
function stride(step: number, zoom: number, extent: number, minPixels = 2) {
  const ratio = Math.max(1, minPixels / zoom / step, extent / step / 4096);
  return 2 ** Math.ceil(Math.log2(ratio));
}
function repeat(
  lo: number,
  hi: number,
  origin: number,
  step: number,
  mark: (position: number, index: number) => void,
) {
  // Repeated scaling can leave a seam an ulp either side of a row.
  // Keep this tolerance smaller than the open end of each strip in ruling().
  const first = Math.ceil((lo - origin - 2.5e-8) / step);
  const count = Math.min(4098, Math.floor((hi - origin + 2.5e-8) / step) - first + 1);
  for (let i = 0; i < count; i++) mark(origin + (first + i) * step, first + i);
}

/** Caller supplies a canvas transformed into the box's local coordinates.
 * Optional clip is the visible viewport's bounding box in those coordinates. */
export function drawPattern(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  g: any,
  dark: boolean,
  zoom: number,
  clip?: Bounds,
) {
  if (
    !g ||
    g.visible === false ||
    (g.pattern === "blank" && !g.titleEnabled) ||
    g.opacity === 0 ||
    !(width > 0 && height > 0) ||
    !Number.isFinite(width + height)
  )
    return;
  const p = g.pattern;
  const s = Math.max(0.0001, num(g.scale, 1));
  const z = Math.max(0.0001, num(zoom, 1));
  const sx = Math.max(0.0001, num(g.sx, 24) * s);
  const sy = Math.max(0.0001, num(g.sy, 32) * s);
  const w = Math.max(0.0001, num(g.weight, 1) * s);
  const majorW = Math.max(0.0001, num(g.majorWeight, 1.6) * s);
  const r = Math.max(0.0001, (num(g.diameter, 3) * s) / 2);
  const margin = Math.max(0, num(g.margin)) * s;
  const ox = num(g.ox),
    oy = num(g.oy);
  const x0 = margin,
    x1 = width - margin,
    y0 = margin,
    y1 = height - margin;
  if (x1 <= x0 || y1 <= y0) return;

  // Include centres just outside the viewport so thick strokes and dots
  // don't blink off early. The canvas itself clips to the exact viewport.
  const headingWeight = Math.max(3 * w, 2 * majorW, 3 * s);
  const pad = Math.max(w, majorW, r, 1 / z, headingWeight);
  const l = clip ? Math.max(x0, clip.x - pad) : x0;
  const t = clip ? Math.max(y0, clip.y - pad) : y0;
  const h = clip ? Math.min(x1, clip.x + clip.width + pad) : x1;
  const b = clip ? Math.min(y1, clip.y + clip.height + pad) : y1;
  if (h < l || b < t) return;
  const sheet = ruling(g, height, width);
  const bands = sheet.visible.filter((band) => band.bottom >= t && band.top <= b);

  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    const ink = /^#[\da-f]{6}$/i.test(g.color) ? g.color : dark ? "#a7c6ea" : "#446789";
    ctx.strokeStyle = ctx.fillStyle = ink;
    const alpha = (ctx.globalAlpha * Math.max(0, Math.min(100, num(g.opacity, 36)))) / 100;
    ctx.globalAlpha = alpha;
    ctx.setLineDash([]);
    ctx.lineCap = "butt";
    ctx.lineJoin = "round";
    const line = (x: number, y: number, xx: number, yy: number) => {
      ctx.moveTo(x, y);
      ctx.lineTo(xx, yy);
    };
    const stroke = (weight: number, strength = 1) => {
      ctx.lineWidth = weight;
      ctx.globalAlpha = alpha * strength;
      ctx.stroke();
      ctx.beginPath();
    };
    ctx.beginPath();

    if (sheet.title !== null && sheet.title >= t && sheet.title <= b) {
      line(l, sheet.title, h, sheet.title);
      stroke(headingWeight);
    }
    if (p === "blank") return;
    const vertical = (x: number, from: number, to: number) => {
      for (const { top, bottom } of bands) {
        const a = Math.max(top, from),
          end = Math.min(bottom, to);
        if (end > a) line(x, a, x, end);
      }
    };
    // Original rows, inserted rows and alternating dots all use the same
    // projection. Empty strips are absent from bands, including vertical grids.
    const horizontal = (
      origin: number,
      spacing: number,
      mark: (y: number, i: number, added: boolean) => void,
    ) => {
      for (const { top, bottom, shift, added } of bands) {
        const begin = added ? top : Math.max(top, sheet.heading + shift + 1e-7);
        repeat(Math.max(t, begin), Math.min(b, bottom), origin + shift, spacing, (y, i) => mark(y, i, added));
      }
    };

    if (p === "dots" || p === "iso") {
      const pitch = p === "iso" ? (sx * Math.sqrt(3)) / 2 : sy;
      const cols = (h - l) / sx,
        rows = (b - t) / pitch;
      const factor = Math.max(
        stride(sx, z, h - l, 4),
        stride(pitch, z, b - t, 4),
        2 ** Math.ceil(Math.log2(Math.max(1, Math.sqrt((cols * rows) / 48000)))),
      );
      let dots = 0;
      horizontal(oy + y0, pitch * factor, (y, j) => {
        const shift = p === "iso" && j % 2 !== 0 ? (sx * factor) / 2 : 0;
        repeat(l, h, ox + x0 + shift, sx * factor, (x) => {
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, Math.PI * 2);
          if (++dots % 1024 === 0) {
            ctx.fill();
            ctx.beginPath();
          }
        });
      });
      ctx.fill();
      return;
    }

    const stepX = sx * stride(sx, z, h - l);
    const stepY = sy * stride(sy, z, b - t);
    if (p === "grid" || p === "graph" || p === "axes") {
      const ax = p === "axes" ? ox + (num(g.baseW, (width - ox) / s) * s) / 2 : ox + x0;
      const ay = p === "axes" ? oy + (num(g.baseH, (height - oy) / s) * s) / 2 : oy + y0;
      const every = Math.max(2, Math.round(num(g.major, 5)));
      repeat(l, h, ax, stepX, (x, i) => {
        if (p === "graph" && (stepX !== sx || i % every === 0)) return;
        if (p !== "axes" || i) vertical(x, t, b);
      });
      horizontal(ay, stepY, (y, i, added) => {
        if (p === "graph" && (stepY !== sy || i % every === 0)) return;
        if (p !== "axes" || i || added) line(l, y, h, y);
      });
      stroke(w, p === "graph" ? 0.48 : p === "axes" ? 0.38 : 1);
      if (p === "graph") {
        repeat(l, h, ax, sx * every * stride(sx * every, z, h - l), (x) => vertical(x, t, b));
        horizontal(ay, sy * every * stride(sy * every, z, b - t), (y) => line(l, y, h, y));
        stroke(majorW);
      } else if (p === "axes") {
        const k = Math.min(4 * s, sx / 5, sy / 5, (x1 - x0) / 6, (y1 - y0) / 6);
        const axisY = sheet.project(ay);
        if (ay > sheet.heading && axisY >= y0 && axisY <= y1) {
          line(l, axisY, h, axisY);
          line(x1 - 2 * k, axisY - k, x1, axisY);
          line(x1 - 2 * k, axisY + k, x1, axisY);
          repeat(l, h, ax, stepX, (x) => line(x, axisY - k, x, axisY + k));
        }
        if (ax >= x0 && ax <= x1) {
          vertical(ax, t, b);
          const tip = sheet.visible[0]?.top;
          if (tip !== undefined) {
            line(ax - k, tip + 2 * k, ax, tip);
            line(ax + k, tip + 2 * k, ax, tip);
          }
          horizontal(ay, stepY, (y) => line(ax - k, y, ax + k, y));
        }
        stroke(1.8 * w);
      }
      return;
    }

    // Writing and study paper share the same baseline phase. Lines are
    // cropped at margins even if a side handle moves past the first row.
    const space = Math.min(7 * s, (x1 - x0) / 12);
    const col = x0 + (x1 - x0) * (p === "cornell" ? 0.3 : p === "exam" ? 0.86 : 0.5);
    const { divider, split } = sheet;
    const dash = Math.max(3.5 * w, Math.min(6 * s, sy / 5));
    if (p === "dotted" && dash * z >= 1.5) {
      ctx.lineCap = "round";
      ctx.setLineDash([0, dash]);
      ctx.lineDashOffset = l - x0 - ox;
    }
    const range = (a: number, end: number, y: number) => {
      if (end > l && a < h) line(Math.max(l, a), y, Math.min(h, end), y);
    };
    for (const { top, bottom, origin } of sheet.rows) {
      if (top > b || bottom < t) continue;
      repeat(Math.max(t, top), Math.min(b, bottom), origin, stepY, (y) => {
        if (!sheet.usable(y)) return;
        if (p === "exam") {
          range(x0, col - space, y);
        } else if (p === "compare") {
          range(x0, col - space, y);
          range(col + space, x1, y);
        } else if (p === "cornell" && split && y < divider) {
          range(col + space, x1, y);
        } else if (p === "checklist") {
          const box = sheet.checkSize;
          ctx.rect(x0, y - box, box, box);
          range(x0 + box + space, x1, y);
        } else {
          range(x0, x1, y);
        }
      });
    }
    stroke(w, p === "dotted" || p === "checklist" ? 1 : 0.9);
    ctx.setLineDash([]);
    if (p === "exam" || p === "compare") vertical(col, y0, y1);
    if (split) {
      if (p === "cornell") vertical(col, y0, divider);
      if (
        ["cornell", "compare", "qa", "working"].includes(p) &&
        (sheet.title === null || divider > sheet.title)
      )
        line(x0, divider, x1, divider);
      if (p === "qa") vertical(x0, y0, divider);
      if (p === "working") vertical(x0, divider, y1);
    }
    stroke(1.8 * w);
  } finally {
    ctx.beginPath();
    ctx.restore();
  }
}
