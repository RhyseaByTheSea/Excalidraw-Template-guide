import { eligible, duplicate } from "./geometry";
import { reconcile } from "./borders";
import { distribute, reorder, EditOptions } from "./layers";
import { catalog } from "./patterns";

export const meta = (e: any) => e?.customData?.studyTemplate;
export function isBox(e: any) {
  const g = meta(e);
  return (
    e.type === "rectangle" &&
    !e.isDeleted &&
    g &&
    Array.isArray(g.ids) &&
    catalog.some((t) => t.id === g.pattern) &&
    Number.isFinite(g.scale) &&
    g.scale > 0
  );
}
export function patch(e: any, fields: any) {
  return { ...e, customData: { ...e.customData, studyTemplate: { ...meta(e), ...fields } } };
}
// Native copy/paste can copy the metadata verbatim. A copy must never drive the original ink.
export function own(e: any) {
  const g = meta(e);
  return g.owner && g.owner !== e.id
    ? {
        ...patch(e, { owner: e.id, linked: false, ids: [], peers: [], parent: null, apart: [] }),
        locked: !!g.positionLocked,
      }
    : e;
}
function claimedByOthers(box: any, boxes: any[]) {
  const claimed = new Set<string>();
  for (const b of boxes) if (b.id !== box.id && meta(b).linked) for (const id of meta(b).ids) claimed.add(id);
  return claimed;
}
export function toggleLink(box: any, all: any[], boxes: any[]) {
  const g = meta(box);
  const ids = g.linked ? [] : eligible(box, all, claimedByOthers(box, boxes));
  return {
    ...patch(box, { ids, linked: !g.linked, owner: box.id }),
    locked: !!g.positionLocked || !g.linked,
  };
}
export function captureNew(all: any[], boxes: any[], fresh: Set<string>) {
  const changes = [];
  const newItems = all.filter((e) => fresh.has(e.id) && !e.isDeleted);
  const complex = newItems.some(
    (e) => e.groupIds?.length || e.boundElements?.length || e.startBinding || e.endBinding || e.containerId,
  );
  const claimed = new Set<string>();
  for (const b of boxes) if (meta(b).linked) for (const id of meta(b).ids) claimed.add(id);
  // Traverse the native drawing stack from front to back.
  for (const box of boxes.filter((b) => meta(b).linked).reverse()) {
    const g = meta(box);
    const candidates = complex ? all : newItems;
    const unavailable = new Set(claimed);
    if (complex)
      for (const e of all) {
        if (g.ids.includes(e.id)) unavailable.delete(e.id);
        else if (!fresh.has(e.id)) unavailable.add(e.id);
      }
    const ids = eligible(box, candidates, unavailable).filter((id) => fresh.has(id) && !claimed.has(id));
    if (ids.length) {
      changes.push(patch(box, { ids: [...g.ids, ...ids] }));
      ids.forEach((id) => claimed.add(id));
    }
  }
  return changes;
}
export function copyPaper(box: any, all: any[]) {
  const used = new Set(all.map((e) => e.id));
  const copies = duplicate(box, all, () => {
    let id = "";
    do {
      id = Array.from(
        crypto.getRandomValues(new Uint8Array(8)),
        (x) => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[x % 62],
      ).join("");
    } while (used.has(id));
    used.add(id);
    return id;
  });
  copies[0] = patch(copies[0], { owner: copies[0].id });
  return copies;
}

export class Scene {
  constructor(
    public view: any,
    public api: any,
    public ea: any,
  ) {}
  beforeUpdate?: (newIds: string[]) => void;
  all() {
    return this.api.getSceneElements();
  }
  boxes() {
    return this.all().filter(isBox).map(own);
  }
  get(id: string) {
    const e = this.all().find((e) => e.id === id);
    return e && isBox(e) ? own(e) : null;
  }
  create(preview: any) {
    this.add([this.make(preview)]);
  }
  make(preview: any) {
    this.ea.clear();
    const id = this.ea.addRect(preview.x, preview.y, preview.width, preview.height);
    const rectangle = {
      ...this.ea.getElement(id),
      ...preview,
      id,
      roughness: 0,
      roundness: null,
      backgroundColor: "transparent",
      locked: !!meta(preview).linked,
    };
    this.ea.clear();
    return patch(rectangle, { owner: id });
  }
  add(newItems: any[]) {
    this.commit([], "IMMEDIATELY", newItems);
  }
  commit(changes: any[], capture = "IMMEDIATELY", additions: any[] = [], options: EditOptions = {}) {
    const edits = new Map(changes.map((e) => [e.id, e]));
    if (!edits.size && !additions.length && !options.fresh?.size) return;
    const elements = this.api.getSceneElementsIncludingDeleted().map((e: any) => {
      if (e.isDeleted || !edits.has(e.id)) return e;
      return {
        ...edits.get(e.id),
        version: e.version + 1,
        versionNonce: Math.floor(Math.random() * 2147483647),
        updated: Date.now(),
      };
    });
    const used = new Set<string>(elements.map((e) => e.id));
    const reserved = new Set<string>([...used, ...additions.map((e) => e.id)]);
    const makeId = () => {
      let id: string;
      do {
        id = Array.from(
          crypto.getRandomValues(new Uint8Array(8)),
          (x) => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[x % 62],
        ).join("");
      } while (reserved.has(id));
      reserved.add(id);
      return id;
    };
    let next = reorder([...elements, ...additions], options.order);
    if (options.targets?.length || options.fresh?.size) {
      const result = distribute(next, next.filter(isBox).map(own), options, makeId);
      if (!result.modified && !result.split && !edits.size && !additions.length) return;
      next = result.elements;
      // A native stroke has already entered history by pointer-up. Make its
      // split reversible as one independent operation, never leave orphan pieces.
      if (result.split) capture = "IMMEDIATELY";
    }
    if (!options.fresh) next = reconcile(next, this.ea);
    this.beforeUpdate?.(next.filter((e) => !used.has(e.id)).map((e) => e.id));
    this.update(next, capture);
  }
  private update(elements: any[], captureUpdate: string) {
    if (this.api !== this.view.excalidrawAPI || this.api.getAppState().viewModeEnabled) return;
    this.api.updateScene({ elements, captureUpdate });
    this.view.setDirty?.();
  }
}
