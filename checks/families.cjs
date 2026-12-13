const assert = require("node:assert/strict");
const meta = (b) => b.customData.studyTemplate;
require("./harness.cjs")((p) =>
  require("./integrate.cjs")(p, async ({ tap, wait, drag, grip, scene, hold }) => {
    const select = async (x, y) => {
      await hold(x, y);
      await wait();
    };
    const undo = async () => {
      await p.evaluate(() => api.history.undo());
      await wait();
    };
    const redo = async () => {
      await p.evaluate(() => api.history.redo());
      await wait();
    };
    const more = async (name) => {
      await tap("More actions");
      await tap(name);
    };
    const add = async (side, pattern) => {
      await tap("Guide settings");
      await tap("Add adjacent box");
      await tap(side);
      assert.equal(await p.evaluate(() => s.preview.length), 1);
      if (pattern === "Isometric dots") await tap("Diagrams");
      await tap(pattern);
    };
    try {
      await tap("Study templates");
      await tap("Ruled paper");
      await drag(140, 180, 220, 160);
      await select(200, 240);
      await add("Right", "Isometric dots");
      let [a, b] = await scene();
      assert.equal(b.x, 360);
      assert.equal(meta(b).pattern, "iso");
      assert.deepEqual(meta(a).peers, [b.id]);
      assert.deepEqual(meta(b).peers, [a.id]);
      await undo();
      assert.equal((await scene()).length, 1);
      assert.deepEqual(meta((await scene())[0]).peers, []);
      await redo();
      assert.equal((await scene()).length, 2);
      await select(420, 240);
      await more("Add adjacent box");
      assert.ok(await p.locator('[aria-label="Left blocked"]').isDisabled());
      await tap("Down");
      await tap("Square grid");
      await add("Left", "Square dots");
      assert.equal((await scene()).length, 4);
      await grip("move", 30, 25);
      assert.equal((await scene())[0].x, 170);
      await grip("nw", -55, -40);
      assert.equal((await scene())[0].width, 275);
      await undo();
      await undo();
      assert.equal((await scene())[0].x, 140);
      await select(220, 235);
      await grip("e", 40, 0);
      assert.equal((await scene())[1].x, 400);
      assert.equal((await scene())[2].x, 360);
      await undo();
      await more("Duplicate family");
      assert.equal((await scene()).length, 8);
      await undo();
      await select(225, 240);
      await more("Unlink entire family");
      for (const item of await scene()) assert.deepEqual(meta(item).peers, []);
      await tap("Link boxes");
      await p.touchscreen.tap(475, 250);
      await wait();
      assert.equal(meta((await scene())[0]).peers[0], b.id);
      // Some tablet browsers dispatch a click on whatever button has just
      // appeared under the finger. The original press began on the canvas.
      assert.equal(
        await p.evaluate(() => {
          s.tools.family.dispatchEvent(
            new PointerEvent("click", { bubbles: true, detail: 1, pointerType: "touch" }),
          );
          return s.linkFrom;
        }),
        "",
      );
      await select(230, 235);
      await more("Unlink box");
      assert.deepEqual(meta((await scene())[1]).peers, []);
      await tap("Study templates");
      await tap("Graph paper");
      await drag(590, 180, 170, 160);
      let items = await scene();
      assert.equal(items[4].x, 580);
      assert.deepEqual(meta(items[4]).peers, [b.id]);
      await undo();
      assert.deepEqual(meta((await scene())[1]).peers, []);
      await redo();
      await tap("Study templates");
      await tap("Writing");
      await tap("Blank box");
      await drag(95, 120, 730, 440);
      items = await scene();
      const outer = items[0];
      assert.equal(meta(items[5]).parent, outer.id);
      await select(670, 245);
      await tap("Select parent");
      assert.equal(await p.evaluate(() => s.selected), outer.id);
      await grip("move", 30, 20);
      items = await scene();
      assert.equal(items[1].x, 170);
      assert.equal(items[5].x, 610);
      await undo();
      await select(659, 230);
      await grip("move", 160, 0);
      items = await scene();
      assert.equal(meta(items[5]).parent, null);
      assert.equal(meta(items[2]).parent, null);
      await undo();
      await select(654, 265);
      await tap("Lock position");
      await select(120, 460);
      await grip("move", 40, 20);
      assert.equal((await scene())[0].x, 95);
      assert.equal(await p.evaluate(() => s.selected), items[5].id);
      const restored = await p.evaluate(async () => {
        const el = api.getSceneElements();
        const options = {
          elements: el,
          appState: { ...api.getAppState(), exportEmbedScene: false },
          files: {},
        };
        const svg = await ExcalidrawLib.exportToSvg(options);
        const png = await ExcalidrawLib.exportToBlob(options);
        const clean = await ExcalidrawLib.exportToBlob({
          ...options,
          elements: el.map((e) => ({ ...e, customData: undefined })),
        });
        const a = new Uint8Array(await png.arrayBuffer()),
          b = new Uint8Array(await clean.arrayBuffer());
        if (
          a.length !== b.length ||
          !a.every((x, i) => x === b[i]) ||
          svg.outerHTML.includes("studyTemplate")
        )
          throw Error("Unexpected export overlay");
        return ExcalidrawLib.restoreElements(JSON.parse(JSON.stringify(el)), null);
      });
      assert.equal(meta(restored[5]).parent, outer.id);
      assert.equal(meta(restored[5]).peers[0], b.id);
      console.log(
        "Family controls, adjacency, snapping, nesting, locks, undo, redo, scene restore and exports passed",
      );
    } catch (err) {
      console.log(
        await p.evaluate(() => [
          s.selected,
          s.panelType,
          s.linkFrom,
          window.notice,
          api.getSceneElements().map((e) => [e.x, e.y, e.id, e.customData?.studyTemplate.peers]),
        ]),
      );
      throw err;
    }
  }),
);
