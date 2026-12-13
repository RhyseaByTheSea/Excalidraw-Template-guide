const assert = require("node:assert/strict");
const meta = (e) => e.customData?.studyTemplate;
require("./harness.cjs")((p) =>
  require("./integrate.cjs")(p, async ({ tap, wait, scene, drag, hold }) => {
    await require("./hold.cjs")(p);
    const c = await p.context().newCDPSession(p);
    const finger = async (type, points) =>
      c.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const pen = async (type, x, y) =>
      c.send("Input.dispatchMouseEvent", {
        type,
        pointerType: "pen",
        x,
        y,
        buttons: type === "mouseReleased" ? 0 : 1,
        button: "left",
        force: 0.67,
      });
    const undo = async () => {
      await p.evaluate(() => api.history.undo());
      await wait();
    };
    const redo = async () => {
      await p.evaluate(() => api.history.redo());
      await wait();
    };
    const status = () =>
      p.evaluate(() => [
        s.space.engaged,
        s.space.drawing,
        window.notice,
        s.panelType,
        s.selected,
        api.getAppState().activeTool.type,
        document.querySelector(".stp-space-note").textContent,
      ]);
    const signature = (list) =>
      list.map((e) => [e.id, e.x, e.y, e.width, e.height, e.angle, e.points, e.pressures, meta(e)]);
    try {
      await p.evaluate(() => api.setActiveTool({ type: "freedraw" }));
      await wait();
      await tap("Study templates");
      await tap("Ruled paper");
      await drag(200, 160, 390, 330);
      await drag(270, 211, 70, 16);
      await drag(250, 336, 57, 22);
      await drag(710, 435, 69, 18);
      const original = await scene(),
        [box, a, b, loose] = original;
      assert.equal(original.length, 4);
      assert.deepEqual(meta(box).ids, [a.id, b.id]);
      assert.equal(meta(box).titleEnabled, true);
      assert.equal(meta(box).opacity, 16);
      await tap("Insert space");
      await p.mouse.move(350, 285);
      await p.mouse.down();
      await p.mouse.move(350, 356, { steps: 6 });
      await wait();
      assert.deepEqual(await scene(), original);
      assert.equal((await status())[1], true);
      assert.match((await status())[6], /71 units/);
      await p.keyboard.press("Escape");
      await p.mouse.up();
      await wait();
      assert.deepEqual(await scene(), original);
      assert.equal((await status())[0], false);
      await tap("Insert space");
      await drag(350, 285, 22, 71);
      const once = await scene();
      assert.deepEqual(once[1], a);
      assert.equal(once[0].height, 401);
      assert.equal(once[2].y, b.y + 71);
      assert.deepEqual(once[3], loose);
      assert.deepEqual(meta(once[0]).ids, [a.id, b.id]);
      assert.equal(meta(once[0]).expansionRegions[0].mode, "empty");
      for (const i of [1, 2, 3])
        for (const key of ["id", "x", "width", "height", "angle", "points", "pressures", "strokeWidth"])
          assert.deepEqual(once[i][key], original[i][key]);
      assert.equal((await status())[5], "freedraw");
      await undo();
      assert.deepEqual(signature(await scene()), signature(original));
      await redo();
      assert.deepEqual(signature(await scene()), signature(once));
      await tap("Space mode");
      await tap("Ruled space");
      await pen("mousePressed", 230, 242);
      await pen("mouseMoved", 238, 332);
      await wait();
      assert.match((await status())[6], /3 lines/);
      await pen("mouseReleased", 238, 332);
      await wait();
      const twice = await scene();
      assert.equal(twice.length, 4);
      assert.equal(twice[0].height, once[0].height + 96);
      assert.equal(twice[1].y, a.y);
      assert.equal(twice[2].y, b.y + 71 + 96);
      assert.deepEqual(
        meta(twice[0]).expansionRegions.map((r) => r.mode),
        ["ruled", "empty"],
      );
      const restored = await p.evaluate(() =>
        ExcalidrawLib.restoreElements(JSON.parse(JSON.stringify(api.getSceneElements())), null),
      );
      assert.deepEqual(meta(restored[0]), meta(twice[0]));
      await tap("Insert space");
      await drag(690, 260, 0, 80);
      assert.match((await status())[2], /inside a template/i);
      assert.deepEqual(signature(await scene()), signature(twice));
      await tap("Insert space");
      await finger("touchStart", [[490, 260]]);
      await finger("touchMove", [[490, 293]]);
      await wait();
      assert.match((await status())[6], /1 line/);
      await finger("touchEnd", []);
      await wait();
      assert.equal((await scene())[0].height, twice[0].height + 32);
      await undo();
      assert.deepEqual(signature(await scene()), signature(twice));
      await tap("Insert space");
      await drag(250, 290, 0, -45);
      assert.deepEqual(signature(await scene()), signature(twice));
      await tap("Insert space");
      await finger("touchStart", [[300, 340]]);
      await finger("touchMove", [[300, 410]]);
      await wait();
      await finger("touchCancel", []);
      await wait();
      assert.deepEqual(signature(await scene()), signature(twice));
      assert.equal((await status())[0], false);
      await hold(510, 245);
      await tap("Lock position");
      const locked = await scene();
      await tap("Insert space");
      await drag(240, 320, 0, 64);
      assert.deepEqual(await scene(), locked);
      assert.match((await status())[2], /unlock/i);
      await tap("Unlock position");
      await tap("Insert space");
      await p.mouse.move(250, 270);
      await p.mouse.down();
      await p.mouse.move(250, 370);
      await wait();
      await p.evaluate(() => {
        const e = api.getSceneElements();
        api.updateScene({
          elements: e.concat(
            ExcalidrawLib.convertToExcalidrawElements([
              { type: "ellipse", x: 799, y: 650, width: 44, height: 44 },
            ]),
          ),
          captureUpdate: "IMMEDIATELY",
        });
      });
      await wait();
      await p.mouse.up();
      await wait();
      assert.equal((await scene()).length, 5);
      assert.equal((await scene())[0].height, twice[0].height);
      assert.match((await status())[2], /drawing changed/i);
      await tap("Insert space");
      await p.mouse.move(490, 620);
      await p.mouse.down();
      await p.mouse.move(490, 785);
      await p.waitForTimeout(270);
      assert.ok(await p.evaluate(() => api.getAppState().scrollY < 0));
      await p.keyboard.press("Escape");
      await p.mouse.up();
      assert.equal((await scene())[0].height, twice[0].height);
      console.log(
        "Local preview, bare canvas, pen, touch, undo, locks, restore, cancellation and scrolling passed",
      );
    } catch (error) {
      console.log(
        await status(),
        (await scene()).map((e) => [e.type, e.x, e.y, e.height, meta(e)?.expansionRegions]),
      );
      throw error;
    }
  }),
);
