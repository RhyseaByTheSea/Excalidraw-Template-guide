const assert = require("node:assert/strict");
const meta = (e) => e.customData?.studyTemplate;
require("./harness.cjs")((p) =>
  require("./integrate.cjs")(p, async ({ tap, wait, drag, scene, grip, hold }) => {
    const undo = async () => {
      await p.evaluate(() => api.history.undo());
      await wait();
    };
    const redo = async () => {
      await p.evaluate(() => api.history.redo());
      await wait();
    };
    const menu = async () => {
      await tap("More actions");
      await tap("Layers");
    };
    const boxes = async () => (await scene()).filter(meta);
    const ink = async () => (await scene()).filter((e) => e.type === "freedraw");
    try {
      await p.evaluate(() => api.setActiveTool({ type: "freedraw" }));
      await wait();
      await tap("Study templates");
      await tap("Ruled paper");
      await drag(240, 200, 230, 200);
      const small = (await boxes())[0].id;
      await drag(300, 260, 45, 70);
      const stroke = (await ink())[0].id;
      await tap("Study templates");
      await tap("Diagrams");
      await tap("Fit Square grid to screen");
      const [back, front] = await boxes();
      assert.equal(front.id, small);
      assert.deepEqual(meta(front).ids, [stroke]);
      assert.deepEqual(meta(back).ids, []);
      assert.equal((await scene())[0].id, back.id);
      assert.equal(meta(back).pattern, "grid");
      const view = await p.evaluate(() => [api.getViewportOffsets(), api.getAppState().zoom.value]);
      assert.equal(back.x, view[0].left + 12);
      assert.equal(back.y, view[0].top + 12);
      assert.equal(back.width, 1080 - view[0].left - view[0].right - 24);
      await hold(380, 300);
      assert.equal(await p.evaluate(() => s.selected), small);
      await menu();
      await tap("Send backward");
      const order = await boxes();
      assert.equal(order[0].id, small);
      assert.deepEqual(meta(order[0]).ids, []);
      assert.deepEqual(meta(order[1]).ids, [stroke]);
      await tap("Close");
      await undo();
      assert.equal((await boxes())[0].id, back.id);
      assert.deepEqual(meta((await boxes())[1]).ids, [stroke]);
      await redo();
      await hold(353, 270);
      assert.equal(await p.evaluate(() => s.selected), back.id);
      // Verify actual hit targets. Editor toolbars can obscure an otherwise visible handle.
      const blocked = await p.evaluate(() =>
        [...document.querySelectorAll(".stp-grip")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("button") !== el;
          })
          .map((el) => el.title),
      );
      assert.deepEqual(blocked, []);
      await menu();
      await tap("Send to back");
      await tap("Close");
      assert.equal((await boxes())[1].id, small);
      await drag(120, 350, 480, 0);
      const fragments = (await ink()).slice(1);
      assert.equal(fragments.length, 3);
      const [b, f] = await boxes();
      assert.deepEqual(meta(b).ids, [fragments[0].id, fragments[2].id]);
      assert.deepEqual(meta(f).ids, [stroke, fragments[1].id]);
      await undo();
      assert.equal((await ink()).length, 2);
      assert.equal((await ink())[1].width, 480);
      await undo();
      assert.equal((await ink()).length, 1);
      await redo();
      await redo();
      assert.equal((await ink()).length, 4);
      await hold(370, 265);
      await grip("e", -100, 0);
      assert.equal((await ink()).length, 5);
      assert.equal(meta((await boxes())[0]).ids.length, 3);
      await undo();
      assert.equal((await ink()).length, 4);
      await p.evaluate(() =>
        api.updateScene({
          appState: { zoom: { value: 2 }, scrollX: -55, scrollY: 13 },
          captureUpdate: "NEVER",
        }),
      );
      await wait();
      await tap("Study templates");
      await tap("Fit Square dots to screen");
      const zoomed = (await scene())[0];
      assert.equal(zoomed.width, back.width / 2);
      assert.equal(zoomed.x, back.x / 2 + 55);
      assert.equal(zoomed.y, back.y / 2 - 13);
      assert.equal(meta(zoomed).pattern, "dots");
      assert.deepEqual(meta(zoomed).ids, []);
      const restored = await p.evaluate(() =>
        ExcalidrawLib.restoreElements(JSON.parse(JSON.stringify(api.getSceneElements())), null),
      );
      const describe = (rows) => rows.filter(meta).map((e) => [e.id, meta(e).ids]);
      assert.deepEqual(describe(restored), describe(await scene()));
      console.log("Fit at two zoom levels, layer order, topmost ink, split history and recut passed");
    } catch (e) {
      console.log(
        await p.evaluate(() => [
          s.selected,
          s.panelType,
          api.getSceneElements().map((e) => [e.type, e.id, e.x, e.width, e.customData?.studyTemplate.ids]),
        ]),
      );
      throw e;
    }
  }),
);
