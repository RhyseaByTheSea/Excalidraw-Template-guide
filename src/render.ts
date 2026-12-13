import { local, world } from "./geometry";
import { Layout } from "./layout";
import { meta } from "./scene";
import { drawPattern } from "./patterns";

export function project(p: any, state: any) {
  const z = state.zoom.value;
  return { x: (p.x + state.scrollX) * z, y: (p.y + state.scrollY) * z };
}
export function unproject(p: any, state: any) {
  const z = state.zoom.value;
  return { x: p.x / z - state.scrollX, y: p.y / z - state.scrollY };
}
export function bounds(points: any[]) {
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
export function coords(box: any, state: any) {
  const { width: w, height: h } = box;
  const points: any = {};
  for (const [name, u, v] of [
    ["nw", 0, 0],
    ["n", 0.5, 0],
    ["ne", 1, 0],
    ["e", 1, 0.5],
    ["se", 1, 1],
    ["s", 0.5, 1],
    ["sw", 0, 1],
    ["w", 0, 0.5],
  ] as [string, number, number][]) {
    points[name] = project(world(box, { x: w * u, y: h * v }), state);
  }
  points.rotate = { x: points.n.x + Math.sin(box.angle) * 42, y: points.n.y - Math.cos(box.angle) * 42 };
  return points;
}

export function paint(
  canvas: HTMLCanvasElement,
  state: any,
  boxes: any[],
  selected: string,
  preview: any[],
  hidden: boolean,
  snapLine?: any[],
) {
  if (!boxes.length && !preview.length) {
    if (canvas.width) canvas.width = 0;
    return;
  }
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  const ratio = Math.min(
    2,
    canvas.ownerDocument.defaultView.devicePixelRatio || 1,
    Math.sqrt(14000000 / (width * height || 1)),
  );
  const w = Math.round(width * ratio),
    h = Math.round(height * ratio);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx || !w || !h) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const z = state.zoom.value,
    dark = state.theme === "dark";
  const viewport = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: 0, y: height },
    { x: width, y: height },
  ].map((p) => unproject(p, state));
  const family = new Set(selected ? new Layout(boxes).family(selected).map((b) => b.id) : []);
  const draw = (box: any, draft: boolean) => {
    const g = meta(box);
    const active = box.id === selected || draft || family.has(box.id);
    if (!active && (hidden || !g.visible)) return;
    const origin = project(world(box, { x: 0, y: 0 }), state);
    const clip = bounds(viewport.map((p) => local(box, p)));
    if (clip.x > box.width || clip.y > box.height || clip.x + clip.width < 0 || clip.y + clip.height < 0)
      return;
    ctx.save();
    ctx.translate(origin.x, origin.y);
    ctx.rotate(box.angle);
    ctx.scale(z, z);
    if (draft) {
      ctx.fillStyle = dark ? "#779bff21" : "#436ae912";
      ctx.fillRect(0, 0, box.width, box.height);
      ctx.globalAlpha = 0.8;
    }
    if (!hidden) drawPattern(ctx, box.width, box.height, g, dark, z, clip);
    if (draft && box.strokeColor !== "transparent") {
      ctx.strokeStyle = dark && box.strokeColor === "#1b1b1f" ? "#eee" : box.strokeColor;
      ctx.lineWidth = box.strokeWidth;
      ctx.setLineDash(box.strokeStyle === "dotted" ? [1, 4] : box.strokeStyle === "dashed" ? [8, 5] : []);
      ctx.strokeRect(0, 0, box.width, box.height);
    }
    if (active) {
      ctx.strokeStyle = dark ? "#90baff" : "#4269dd";
      if (box.id !== selected && selected) ctx.globalAlpha = 0.52;
      ctx.lineWidth = (box.id === selected ? 2 : 1.3) / z;
      ctx.setLineDash([5 / z, 4 / z]);
      ctx.strokeRect(-3 / z, -3 / z, box.width + 6 / z, box.height + 6 / z);
      if (!g.positionLocked && selected === box.id) {
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(box.width / 2, 0);
        ctx.lineTo(box.width / 2, -42 / z);
        ctx.stroke();
      }
    }
    ctx.restore();
  };
  const drafts = new Map(preview.filter((e) => meta(e)).map((e) => [e.id, e]));
  for (const box of boxes) if (!drafts.has(box.id)) draw(box, false);
  for (const box of drafts.values()) draw(box, true);
  if (snapLine) {
    const [a, b] = snapLine.map((p) => project(p, state));
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = dark ? "#62f3cf" : "#028573";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.restore();
  }
  // Show transformed outlines without committing interim geometry to the editor's history.
  for (const e of preview) {
    if (meta(e)) continue;
    ctx.save();
    ctx.scale(z, z);
    ctx.translate(state.scrollX, state.scrollY);
    ctx.strokeStyle = dark ? "#a4c5ff" : "#406be4";
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = Math.max(1 / z, e.strokeWidth || 1);
    if (e.points?.length) {
      const b = bounds(e.points.map(([x, y]) => ({ x, y })));
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      ctx.translate(e.x + x, e.y + y);
      ctx.rotate(e.angle);
      ctx.translate(-x, -y);
      ctx.beginPath();
      for (const [u, v] of e.points) ctx.lineTo(u, v);
      ctx.stroke();
    } else {
      ctx.translate(e.x + e.width / 2, e.y + e.height / 2);
      ctx.rotate(e.angle);
      ctx.strokeRect(-e.width / 2, -e.height / 2, e.width, e.height);
    }
    ctx.restore();
  }
}
