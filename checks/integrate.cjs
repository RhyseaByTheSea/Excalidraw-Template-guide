// The Obsidian workspace, notices, icons and rectangle factory are stubs.
const assert = require("node:assert/strict");
module.exports = async (p, run) => {
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addStyleTag({ path: "study-templates/styles.css" });
  await p.evaluate(() => {
    window.module = { exports: {} };
    window.require = () => ({
      Plugin: class {
        constructor() {
          this.app = {
            workspace: {
              activeLeaf: { view },
              getLeavesOfType: () => [{ view }],
              onLayoutReady: (f) => f(),
              on: () => {},
            },
          };
        }
        async loadData() {
          return {};
        }
        async saveData() {}
        addCommand() {}
        addSettingTab(tab) {
          this.preferencesTab = tab;
        }
        registerEvent() {}
        registerInterval() {}
      },
      PluginSettingTab: class {
        containerEl = document.createElement("div");
      },
      Setting: class {
        constructor(host) {
          this.host = host;
        }
        setName(name) {
          this.name = name;
          return this;
        }
        setDesc() {
          return this;
        }
        addButton(create) {
          const button = this.host.ownerDocument.createElement("button");
          this.host.append(button);
          const api = {
            setButtonText(t) {
              button.textContent = t;
              return api;
            },
            onClick(f) {
              button.onclick = f;
              return api;
            },
          };
          create(api);
          return this;
        }
        addToggle(create) {
          this.add("checkbox", create);
        }
        addSlider(create) {
          this.add("range", create);
        }
        add(type, create) {
          const input = this.host.ownerDocument.createElement("input");
          input.type = type;
          input.setAttribute("aria-label", this.name);
          this.host.append(input);
          create({
            setValue(v) {
              if (type === "checkbox") input.checked = v;
              else input.value = v;
              return this;
            },
            setLimits(min, max, step) {
              Object.assign(input, { min, max, step });
              return this;
            },
            setDynamicTooltip() {
              return this;
            },
            onChange(fn) {
              input.onchange = () => fn(type === "checkbox" ? input.checked : input.valueAsNumber);
            },
          });
        }
      },
      setIcon: (el, name) => (el.textContent = (name || "").slice(0, 3)),
      Notice: class {
        constructor(msg) {
          window.notice = msg;
        }
      },
    });
    window.view = {
      excalidrawAPI: api,
      contentEl: document.getElementById("root"),
      file: {},
      setDirty() {},
      plugin: {
        ea: {
          getAPI: () => ({
            clear() {},
            destroy() {},
            addLine([[x, y], [u, v]]) {
              this.e = ExcalidrawLib.convertToExcalidrawElements([
                {
                  type: "line",
                  x,
                  y,
                  points: [
                    [0, 0],
                    [u - x, v - y],
                  ],
                },
              ])[0];
              return this.e.id;
            },
            addRect(x, y, width, height) {
              this.e = ExcalidrawLib.convertToExcalidrawElements([
                { type: "rectangle", x, y, width, height },
              ])[0];
              return this.e.id;
            },
            getElement() {
              return this.e;
            },
          }),
        },
      },
    };
  });
  await p.addScriptTag({ path: "study-templates/main.js" });
  await p.evaluate(async () => {
    window.plugin = new module.exports();
    await plugin.onload();
    window.s = plugin.current();
  });
  const wait = () => p.waitForTimeout(130);
  const scene = () => p.evaluate(() => api.getSceneElements());
  const tap = async (name) => {
    if (
      [
        "Study templates",
        "Hide all guides",
        "Show all guides",
        "Space mode",
        "Insert space",
        "Drag toolbar",
      ].includes(name) &&
      (await p.locator(".stp-dock-launcher").isVisible())
    ) {
      await tap("Open template toolbar");
    }
    await p
      .locator('[aria-label="' + name + '"]')
      .last()
      .tap({ timeout: 2300 });
    await wait();
  };
  const drag = async (x, y, dx, dy) => {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 8 });
    await p.mouse.up();
    await wait();
  };
  const grip = async (name, dx, dy) => {
    const r = await p.locator('[data-grip="' + name + '"]').boundingBox();
    assert(r, "grip " + name + " visible");
    await drag(r.x + r.width / 2, r.y + r.height / 2, dx, dy);
  };
  await wait();
  const c = await p.context().newCDPSession(p);
  const hold = async (x, y) => {
    await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await p.waitForTimeout(570);
    await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await wait();
  };
  await run({ tap, drag, grip, scene, wait, hold });
  assert.deepEqual(errors, []);
};
if (require.main === module)
  require("./harness.cjs")(async (p) =>
    module.exports(p, async ({ tap, drag, grip, scene, wait, hold }) => {
      try {
        await p.evaluate(() => api.setActiveTool({ type: "freedraw" }));
        await tap("Study templates");
        await tap("Diagrams");
        await tap("Square grid");
        await drag(220, 180, 400, 340);
        assert.equal((await scene())[0].customData.studyTemplate.pattern, "grid");
        assert.equal((await scene()).length, 1);
        assert.equal(await p.evaluate(() => api.getAppState().activeTool.type), "freedraw");
        await drag(320, 260, 70, 45);
        await p.evaluate(() =>
          api.updateScene({ appState: { penMode: true, penDetected: true }, captureUpdate: "NEVER" }),
        );
        await wait();
        await hold(360, 355);
        await wait();
        console.log(
          "tap",
          await p.evaluate(() => [
            s.selected,
            api.getAppState().penMode,
            api.getSceneElements().map((e) => e.type),
          ]),
        );
        await tap("Unlink contents (1)");
        await tap("Link contents");
        await drag(310, 325, 70, 55);
        await drag(610, 390, 120, 10);
        console.log(
          "linked",
          (await scene()).map((e) => [e.id, e.type, e.customData?.studyTemplate.ids, e.locked, e.x, e.y]),
        );
        assert.equal((await scene())[0].customData.studyTemplate.ids.length, 3);
        await hold(350, 440);
        await wait();
        await grip("se", 100, 85);
        console.log(
          "scale",
          (await scene()).map((e) => [e.id, e.type, e.width, e.x, e.y, e.customData?.studyTemplate.scale]),
        );
        assert.equal((await scene())[0].width, 500);
        await grip("w", -50, 0);
        assert.equal((await scene())[0].width, 550);
        await grip("move", 40, 15);
        assert.equal((await scene())[0].x, 210);
        await grip("rotate", 80, 25);
        assert.ok((await scene())[0].angle > 0);
        await p.evaluate(() => api.history.undo());
        await wait();
        assert.equal((await scene())[0].angle, 0);
        await tap("Guide settings");
        const square = p.locator('[aria-label="Square size"]');
        await square.evaluate((e) => {
          e.value = 42;
          e.dispatchEvent(new Event("input"));
          e.dispatchEvent(new Event("change"));
        });
        await wait();
        assert.equal((await scene())[0].customData.studyTemplate.sx, 42 / 1.25);
        assert.equal(await p.locator(".stp-sheet").count(), 1);
        await tap("Close");
        await p.evaluate(() => api.history.undo());
        await wait();
        assert.equal((await scene())[0].customData.studyTemplate.sx, 24);
        await p.evaluate(() => api.history.redo());
        await wait();
        assert.equal((await scene())[0].customData.studyTemplate.sx, 42 / 1.25);
        await tap("Duplicate template");
        assert.equal((await scene()).length, 9);
        await tap("Lock position");
        await p.evaluate(() => api.history.undo());
        await wait();
        console.log(
          "post undo",
          (await scene()).map((e) => [e.id, e.type, e.customData?.studyTemplate.positionLocked]),
        );
        const exportInfo = await p.evaluate(async () => {
          const options = {
            elements: api.getSceneElements(),
            appState: { ...api.getAppState(), exportEmbedScene: false },
            files: {},
          };
          const svg = await ExcalidrawLib.exportToSvg(options);
          const blob = await ExcalidrawLib.exportToBlob(options);
          const clean = await ExcalidrawLib.exportToBlob({
            ...options,
            elements: options.elements.map((e) => ({ ...e, customData: undefined })),
          });
          const a = new Uint8Array(await blob.arrayBuffer()),
            b = new Uint8Array(await clean.arrayBuffer());
          if (a.length !== b.length || !a.every((x, i) => x === b[i]))
            throw Error("Guides affected PNG export");
          const restored = ExcalidrawLib.restoreElements(JSON.parse(JSON.stringify(options.elements)), null);
          if (restored[0].customData.studyTemplate.ids.length !== 3)
            throw Error("Missing links after restore");
          return [
            svg.outerHTML.length,
            svg.outerHTML.includes("studyTemplate"),
            svg.querySelectorAll("path").length,
            blob.size,
          ];
        });
        console.log("SVG/PNG", exportInfo);
        assert.equal(exportInfo[1], false);
        assert.ok(exportInfo[3] > 500);
        await p.evaluate(() => plugin.onunload());
        assert.equal(await p.locator(".stp-layer").count(), 0);
      } catch (e) {
        console.log(
          "failure state",
          await p.evaluate(() => [
            s.selected,
            s.hover,
            s.panelType,
            s.drag?.id,
            s.armed?.id,
            api.getAppState().activeTool.type,
            api.getSceneElements().length,
          ]),
        );
        throw e;
      }
    }),
  );
