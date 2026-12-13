import { catalog, defaults, drawPattern } from "./patterns";

type Item = { id: string; name: string; g: any; border: any };
type Preferences = {
  opacityLines?: number;
  opacityGraph?: number;
  opacityDots?: number;
  favorites: string[];
  recent: string[];
  presets: Item[];
  pickerTab?: string;
};
type Save = () => void;

const standard = { strokeColor: "#1b1b1f", strokeWidth: 1, strokeStyle: "solid" };

function el<T extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: T,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[T] {
  const node = parent.ownerDocument.createElement(tag);
  node.className = "stp-" + cls;
  if (text !== undefined) node.textContent = text;
  parent.appendChild(node);
  return node;
}

function button(parent: HTMLElement, cls: string, title: string, text: string, action: Save) {
  const b = el(parent, "button", cls, text);
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.addEventListener("click", action);
  return b;
}

function glyph(parent: HTMLElement, path: string) {
  const doc = parent.ownerDocument;
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const stroke = doc.createElementNS(svg.namespaceURI, "path");
  stroke.setAttribute("d", path);
  svg.appendChild(stroke);
  parent.appendChild(svg);
}

function sheet(host: HTMLElement, title: string, close: Save) {
  host.replaceChildren();
  const panel = el(host, "div", "sheet");
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-label", title);
  // Let native form controls use the keyboard without triggering drawing shortcuts.
  panel.addEventListener("keydown", (ev) => {
    ev.stopPropagation();
    if (ev.key === "Escape") close();
  });
  const head = el(panel, "div", "heading");
  el(head, "div", "title", title);
  glyph(button(head, "icon", "Close", "", close), "M6 6l12 12M6 18L18 6");
  return panel;
}

function thumbnail(parent: HTMLElement, item: Item) {
  const c = el(parent, "canvas", "thumb");
  c.width = 260;
  c.height = 156;
  c.setAttribute("aria-hidden", "true");
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const dark = !!c.closest(".theme-dark");
  const g = item.g;
  const scale = g.scale || 1;
  // Keep fine lines legible in small previews.
  ctx.save();
  drawPattern(
    ctx,
    c.width,
    c.height,
    {
      ...g,
      visible: true,
      opacity: 76,
      weight: Math.max(2.4 / scale, g.weight),
      majorWeight: Math.max(4 / scale, g.majorWeight),
      diameter: Math.max(4.8 / scale, g.diameter),
    },
    dark,
    0.3,
  );
  ctx.restore();
  if (item.border.strokeColor !== "transparent") {
    ctx.lineWidth = 4;
    ctx.strokeStyle = dark ? "#929aab" : "#9da6b4";
    ctx.setLineDash(
      item.border.strokeStyle === "dashed" ? [12, 8] : item.border.strokeStyle === "dotted" ? [3, 7] : [],
    );
    ctx.strokeRect(2, 2, c.width - 4, c.height - 4);
  }
}

export function picker(
  host: HTMLElement,
  prefs: Preferences,
  choose: (item: Item) => void,
  save: Save,
  close: Save,
  current?: Item,
  show?: (item: Item) => void,
  fit?: (item: Item) => void,
) {
  const panel = sheet(host, current ? "Choose adjacent paper" : "Study templates", close);
  const nav = el(panel, "div", "tabs");
  const list = el(panel, "div", "scroll");
  const categories = ["Writing", "Diagrams", "Study", "Saved"];
  let category = categories.find((c) => c === prefs.pickerTab) || categories[0];
  const builtins = catalog.map((t) => {
    const g = defaults(t.id);
    const value =
      t.id === "dots" || t.id === "iso"
        ? prefs.opacityDots
        : t.id === "graph"
          ? prefs.opacityGraph
          : prefs.opacityLines;
    if (Number.isFinite(value)) g.opacity = value;
    return { ...t, g, border: { ...standard } };
  });
  const tabs = categories.map((c) =>
    button(nav, "tab", c, c, () => {
      category = c;
      prefs.pickerTab = c;
      save();
      render();
    }),
  );
  function row(item: Item, removable = false) {
    const r = el(list, "div", "item");
    const select = button(r, "choice", item.name, "", () =>
      choose({
        id: item.id,
        name: item.name,
        g: { ...item.g, ids: [] },
        border: { ...item.border },
      }),
    );
    if (show) select.addEventListener("pointerenter", () => show(item));
    thumbnail(select, item);
    el(select, "span", "label", item.name);
    const fav = prefs.favorites.includes(item.id);
    const star = button(r, "icon", (fav ? "Unfavourite " : "Favourite ") + item.name, "", () => {
      prefs.favorites = fav ? prefs.favorites.filter((id) => id !== item.id) : [item.id, ...prefs.favorites];
      save();
      render(true);
    });
    glyph(star, "M12 2l3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1Z");
    star.setAttribute("aria-pressed", String(fav));
    if (fit) {
      const expand = button(r, "icon", "Fit " + item.name + " to screen", "", () =>
        fit({ ...item, g: { ...item.g }, border: { ...item.border } }),
      );
      glyph(expand, "M3 9V4h5M16 4h5v5M21 15v5h-5M8 20H3v-5M8 9h8v6H8z");
    }
    if (removable) {
      const remove = button(r, "icon", "Delete preset " + item.name, "", () => {
        r.replaceChildren();
        el(r, "span", "label", "Delete “" + item.name + "”?");
        button(r, "small", "Cancel", "Cancel", () => render(true));
        button(r, "small", "Delete", "Delete", () => {
          prefs.presets = prefs.presets.filter((i) => i.id !== item.id);
          prefs.favorites = prefs.favorites.filter((id) => id !== item.id);
          prefs.recent = prefs.recent.filter((id) => id !== item.id);
          save();
          render(true);
        });
      });
      glyph(remove, "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7");
    }
  }
  function render(keepScroll = false) {
    const y = keepScroll ? list.scrollTop : 0;
    tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", String(categories[i] === category)));
    list.replaceChildren();
    if (current) {
      row(current);
      el(list, "div", "subheading", category);
    }
    if (category === "Saved") {
      const all = [...builtins, ...prefs.presets];
      const group = (label: string, ids: string[]) => {
        const items = ids.map((id) => all.find((t) => t.id === id)).filter(Boolean);
        if (!items.length) return;
        el(list, "div", "subheading", label);
        items.forEach((t) => row(t));
      };
      group("Favourites", prefs.favorites);
      group("Recently used", prefs.recent);
      el(list, "div", "subheading", "My presets");
      prefs.presets.forEach((p) => row(p, true));
      if (!prefs.presets.length) el(list, "div", "hint", "Save a preset from the guide settings of any box.");
    } else {
      builtins.filter((t) => t.category === category).forEach((t) => row(t));
    }
    list.scrollTop = y;
  }
  render();
}

function field(parent: HTMLElement, label: string) {
  const row = el(parent, "label", "field");
  el(row, "span", "label", label);
  return row;
}

function select(
  parent: HTMLElement,
  label: string,
  values: { id: string; name: string; category?: string }[],
  value: string,
  change: (v: string) => void,
) {
  const control = el(field(parent, label), "select", "select");
  control.setAttribute("aria-label", label);
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const option of values) {
    let group: HTMLElement = control;
    if (option.category) {
      if (!groups.has(option.category)) {
        const g = el(control, "optgroup", "group");
        g.label = option.category;
        groups.set(g.label, g);
      }
      group = groups.get(option.category)!;
    }
    el(group, "option", "option", option.name).value = option.id;
  }
  control.value = value;
  control.addEventListener("change", () => change(control.value));
}

// These controls update the view continuously. Only the final change is committed to history.
function range(
  parent: HTMLElement,
  label: string,
  initial: number,
  min: number,
  max: number,
  step: number,
  apply: (v: number, final: boolean) => void,
  suffix = " px",
) {
  const row = el(parent, "label", "range");
  el(row, "span", "label", label);
  const readout = el(row, "span", "readout");
  const control = el(row, "input", "slider");
  control.type = "range";
  control.setAttribute("aria-label", label);
  control.min = String(Math.min(min, initial));
  control.max = String(Math.max(max, initial));
  control.step = String(step);
  control.value = String(initial);
  const show = (value: number) => {
    readout.textContent = String(+value.toFixed(2)) + suffix;
    control.setAttribute("aria-valuetext", readout.textContent);
  };
  show(initial);
  control.addEventListener("input", () => {
    show(control.valueAsNumber);
    apply(control.valueAsNumber, false);
  });
  control.addEventListener("change", () => apply(control.valueAsNumber, true));
}

function colour(
  parent: HTMLElement,
  label: string,
  initial: string,
  auto: boolean,
  apply: (v: string, final: boolean) => void,
) {
  const row = el(parent, "div", "colour");
  el(row, "span", "label", label);
  const input = el(row, "input", "ink");
  input.type = "color";
  input.title = "Custom " + label.toLowerCase();
  input.setAttribute("aria-label", input.title);
  input.value = /^#[0-9a-f]{6}$/i.test(initial) ? initial : "#63718d";
  const reset = button(row, "small", "Reset " + label.toLowerCase(), auto ? "Auto" : "Reset", () => {
    const value = auto ? "auto" : standard.strokeColor;
    input.value = auto ? "#63718d" : value;
    reset.setAttribute("aria-pressed", "true");
    apply(value, true);
  });
  reset.setAttribute("aria-pressed", String(initial === (auto ? "auto" : standard.strokeColor)));
  input.addEventListener("input", () => {
    reset.setAttribute("aria-pressed", "false");
    apply(input.value, false);
  });
  input.addEventListener("change", () => apply(input.value, true));
}

export function settings(
  host: HTMLElement,
  box: any,
  prefs: Preferences,
  preview: (box: any) => void,
  commit: (box: any) => void,
  save: Save,
  close: Save,
  adjacent?: Save,
) {
  const panel = sheet(host, "Guide settings", close);
  if (adjacent) button(panel, "adjacent", "Add adjacent box", "＋  Add adjacent box", adjacent);
  const body = el(panel, "div", "scroll");
  const foot = el(panel, "div", "footer");
  let current = box;
  let square = current.customData.studyTemplate.sx === current.customData.studyTemplate.sy;
  function update(guide: any, border: any, final: boolean, redraw = false) {
    const data = current.customData;
    const next = {
      ...current,
      ...border,
      customData: { ...data, studyTemplate: { ...data.studyTemplate, ...guide } },
    };
    if (final) {
      current = next;
      commit(next);
      if (redraw) render();
    } else preview(next);
  }
  function render() {
    const y = body.scrollTop;
    body.replaceChildren();
    const g = current.customData.studyTemplate;
    const { pattern, scale = 1 } = g;
    select(body, "Pattern", catalog, pattern, (id) => {
      const d = defaults(id);
      square = d.sx === d.sy;
      update({ pattern: id, sx: d.sx, sy: d.sy }, {}, true, true);
    });
    const title = el(field(body, "Title line"), "input", "check");
    title.type = "checkbox";
    title.setAttribute("aria-label", "Title line");
    title.checked = !!g.titleEnabled;
    title.addEventListener("change", () => update({ titleEnabled: title.checked }, {}, true, true));
    if (pattern !== "blank" || g.titleEnabled)
      range(body, "Opacity", g.opacity, 0, 100, 1, (opacity, final) => update({ opacity }, {}, final), "%");
    function size(label: string, key: string, min: number, max: number, step: number, linkedKey?: string) {
      range(body, label, g[key] * scale, min, max, step, (n, final) => {
        const patch = { [key]: n / scale };
        if (linkedKey) patch[linkedKey] = n / scale;
        update(patch, {}, final);
      });
    }
    if (pattern !== "blank") {
      if (["grid", "graph", "axes", "dots"].includes(pattern)) {
        const check = el(field(body, "Equal spacing"), "input", "check");
        check.type = "checkbox";
        check.checked = square;
        check.addEventListener("change", () => {
          square = check.checked;
          if (square) update({ sy: g.sx }, {}, true, true);
          else render();
        });
        if (square) size(pattern === "dots" ? "Dot spacing" : "Square size", "sx", 4, 120, 1, "sy");
        else {
          size("Horizontal spacing", "sx", 4, 120, 1);
          size("Vertical spacing", "sy", 4, 120, 1);
        }
      } else if (pattern === "iso") size("Dot spacing", "sx", 4, 120, 1);
      else size("Line spacing", "sy", 4, 120, 1);
      if (["iso", "dots"].includes(pattern)) size("Dot diameter", "diameter", 0.5, 12, 0.25);
      else size("Line thickness", "weight", 0.1, 6, 0.1);
      if (pattern === "graph") {
        range(
          body,
          "Major line every",
          g.major,
          2,
          12,
          1,
          (major, final) => update({ major }, {}, final),
          " cells",
        );
        size("Major thickness", "majorWeight", 0.1, 10, 0.1);
      }
      size("Margin", "margin", 0, 100, 1);
      colour(body, "Guide colour", g.color, true, (color, final) => update({ color }, {}, final));
    }
    el(body, "div", "subheading", "Border");
    const hidden = current.strokeColor === "transparent";
    select(
      body,
      "Style",
      ["solid", "dashed", "dotted", "hidden"].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) })),
      hidden ? "hidden" : current.strokeStyle,
      (style) => {
        if (style === "hidden")
          update({ borderInk: current.strokeColor }, { strokeColor: "transparent" }, true, true);
        else
          update(
            {},
            {
              strokeStyle: style,
              strokeColor: hidden ? g.borderInk || standard.strokeColor : current.strokeColor,
            },
            true,
            true,
          );
      },
    );
    if (!hidden) {
      range(body, "Border thickness", current.strokeWidth, 0.5, 10, 0.5, (strokeWidth, final) =>
        update({}, { strokeWidth }, final),
      );
      colour(body, "Border colour", current.strokeColor, false, (strokeColor, final) =>
        update({}, { strokeColor }, final),
      );
    }
    body.scrollTop = y;
  }
  function footer(saved = false) {
    foot.replaceChildren();
    if (saved) el(foot, "span", "saved", "Saved");
    button(foot, "primary", "Save as preset", "Save as preset", () => {
      foot.replaceChildren();
      const input = el(foot, "input", "preset");
      input.type = "text";
      input.maxLength = 48;
      input.placeholder = "Preset name";
      input.setAttribute("aria-label", "Preset name");
      const store = () => {
        const name = input.value.trim();
        if (!name) {
          input.focus();
          return;
        }
        const { strokeColor, strokeStyle, strokeWidth } = current;
        const g = {
          ...current.customData.studyTemplate,
          ox: 0,
          oy: 0,
          linked: false,
          ids: [],
          visible: true,
        };
        delete g.baseW;
        delete g.baseH;
        delete g.owner;
        delete g.edgeInk;
        delete g.expansionRegions;
        delete g.parent;
        delete g.peers;
        delete g.apart;
        delete g.positionLocked;
        prefs.presets.unshift({
          id: "custom-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
          name,
          g,
          border: { strokeColor, strokeStyle, strokeWidth },
        });
        save();
        footer(true);
      };
      input.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && !ev.isComposing) store();
        if (ev.key === "Escape") {
          ev.stopPropagation();
          footer();
        }
      });
      const submit = button(foot, "primary", "Save preset", "Save", store);
      submit.disabled = true;
      input.addEventListener("input", () => {
        submit.disabled = !input.value.trim();
      });
      glyph(
        button(foot, "icon", "Cancel", "", () => footer()),
        "M6 6l12 12M6 18L18 6",
      );
      input.focus();
    });
  }
  render();
  footer();
}
