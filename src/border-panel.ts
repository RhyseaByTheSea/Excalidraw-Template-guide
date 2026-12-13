import { BorderEdit, colourOf, logical, styled } from "./borders";

const palette = [
  ["Charcoal", "#1b1b1f"],
  ["Slate", "#667085"],
  ["Blue", "#2864dc"],
  ["Teal", "#0b847a"],
  ["Green", "#27873c"],
  ["Orange", "#d87314"],
  ["Red", "#d23b48"],
  ["Purple", "#8147ba"],
  ["Pink", "#cd468f"],
  ["White", "#ffffff"],
];
const customColour = (value: any) => typeof value === "string" && /^#[\da-f]{6}$/i.test(value);

export function borderPanel(
  host: HTMLElement,
  box: any,
  family: any[],
  prefs: any,
  preview: (boxes: any[]) => void,
  commit: (boxes: any[]) => void,
  save: () => void,
  close: () => void,
) {
  const doc = host.ownerDocument;
  function el<K extends keyof HTMLElementTagNameMap>(
    parent: HTMLElement,
    tag: K,
    cls: string,
    text?: string,
  ) {
    const node = doc.createElement(tag);
    node.className = "stp-" + cls;
    if (text !== undefined) node.textContent = text;
    parent.appendChild(node);
    return node;
  }
  function button(parent: HTMLElement, cls: string, name: string, text: string, onClick: () => void) {
    const b = el(parent, "button", cls, text);
    b.type = "button";
    b.title = name;
    b.setAttribute("aria-label", name);
    b.addEventListener("click", onClick);
    return b;
  }
  host.replaceChildren();
  const panel = el(host, "div", "sheet");
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-label", "Border style");
  panel.addEventListener("keydown", (ev) => {
    ev.stopPropagation();
    if (ev.key === "Escape") close();
  });
  const head = el(panel, "div", "heading");
  el(head, "div", "title", "Border style");
  button(head, "icon", "Close", "×", close);
  const tabs = el(panel, "div", "tabs");
  let group = false;
  let members = [box, ...family.filter((e) => e.id !== box.id)];
  const single = button(tabs, "tab", "This box", "This box", () => scope(false));
  const all = button(tabs, "tab", "Family", "Family", () => scope(true));
  all.disabled = members.length < 2;
  const body = el(panel, "div", "scroll");
  function scope(next: boolean) {
    if (next === group) return;
    group = next;
    preview([]);
    body.scrollTop = 0;
    draw();
  }
  function draw() {
    const y = body.scrollTop;
    body.replaceChildren();
    single.setAttribute("aria-pressed", String(!group));
    all.setAttribute("aria-pressed", String(group));
    const boxes = group ? members : [members[0]];
    const mixed = (read: (e: any) => any) => boxes.some((e) => read(e) !== read(boxes[0]));
    const flag = (parent: HTMLElement) => el(parent, "span", "border-mixed", "Mixed");
    const apply = (edit: BorderEdit, final = true) => {
      const updated = boxes.map((b) => styled(b, edit));
      if (!final) return preview(updated);
      members = group ? updated : [updated[0], ...members.slice(1)];
      commit(updated);
      if (panel.isConnected) draw();
    };
    function toggle(name: string, read: (b: any) => boolean, change: (v: boolean) => BorderEdit) {
      const row = el(body, "label", "field");
      el(row, "span", "label", name);
      const varied = mixed(read);
      if (varied) flag(row);
      const control = el(row, "input", "check");
      control.type = "checkbox";
      control.setAttribute("aria-label", name);
      control.checked = !varied && read(boxes[0]);
      control.indeterminate = varied;
      control.addEventListener("change", () => apply(change(control.checked)));
    }
    toggle(
      "Show border",
      (b) => logical(b).strokeColor !== "transparent",
      (visible) => ({ visible }),
    );
    if (group) {
      toggle(
        "Show internal borders",
        (b) => b.customData.studyTemplate.showInternal !== false,
        (showInternal) => ({ showInternal }),
      );
      el(body, "div", "hint", "Only touching edges between these " + boxes.length + " boxes are affected.");
    }
    const width = el(body, "label", "range");
    el(width, "span", "label", "Border thickness");
    const value = el(width, "span", "readout");
    const slider = el(width, "input", "slider");
    slider.type = "range";
    slider.min = "0.5";
    slider.max = "10";
    slider.step = "0.5";
    slider.setAttribute("aria-label", "Border thickness");
    const first = logical(boxes[0]);
    slider.value = String(first.strokeWidth);
    function widthLabel(label: string) {
      value.textContent = label;
      slider.setAttribute("aria-valuetext", label);
    }
    widthLabel(mixed((b) => logical(b).strokeWidth) ? "Mixed" : Number(first.strokeWidth.toFixed(2)) + " px");
    slider.addEventListener("input", () => {
      widthLabel(slider.value + " px");
      apply({ strokeWidth: slider.valueAsNumber }, false);
    });
    slider.addEventListener("change", () => apply({ strokeWidth: slider.valueAsNumber }));
    function heading(label: string, varied: boolean) {
      const row = el(body, "div", "subheading", label);
      if (varied) flag(row);
    }
    const styleMixed = mixed((b) => logical(b).strokeStyle);
    heading("Line style", styleMixed);
    const choices = el(body, "div", "border-styles");
    for (const strokeStyle of ["solid", "dashed", "dotted"] as const) {
      const name = strokeStyle[0].toUpperCase() + strokeStyle.slice(1);
      const b = button(choices, "border-style", name, name, () => apply({ strokeStyle }));
      b.style.setProperty("--sample", strokeStyle);
      b.setAttribute("aria-pressed", String(!styleMixed && first.strokeStyle === strokeStyle));
    }
    const colourMixed = mixed(colourOf);
    const ink = colourOf(boxes[0]).toLowerCase();
    heading("Border colour", colourMixed);
    function choose(color: string) {
      const strokeColor = color.toLowerCase();
      prefs.recentBorderColors = [strokeColor, ...recent.filter((c) => c !== strokeColor)].slice(0, 5);
      save();
      apply({ strokeColor });
    }
    function swatches(list: string[][]) {
      const row = el(body, "div", "border-palette");
      for (const [name, color] of list) {
        const b = button(row, "border-swatch", name, "", () => choose(color));
        b.style.setProperty("--swatch", color);
        b.setAttribute("aria-pressed", String(!colourMixed && ink === color));
      }
    }
    const recent: string[] = Array.isArray(prefs.recentBorderColors)
      ? prefs.recentBorderColors.filter(customColour).slice(0, 5)
      : [];
    swatches(palette);
    if (recent.length) {
      heading("Recent", false);
      swatches(recent.map((c) => ["Recent " + c, c]));
    }
    const row = el(body, "label", "colour");
    el(row, "span", "label", "Custom colour");
    const code = el(row, "span", "readout", colourMixed ? "Mixed" : ink.toUpperCase());
    const input = el(row, "input", "ink");
    input.type = "color";
    input.value = customColour(ink) ? ink : palette[0][1];
    input.setAttribute("aria-label", "Custom border colour");
    input.addEventListener("input", () => {
      code.textContent = input.value.toUpperCase();
      apply({ strokeColor: input.value }, false);
    });
    input.addEventListener("change", () => choose(input.value));
    body.scrollTop = y;
  }
  draw();
}
