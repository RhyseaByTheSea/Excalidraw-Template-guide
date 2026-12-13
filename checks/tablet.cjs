const assert = require("node:assert/strict");
require("./harness.cjs")((p) =>
  require("./integrate.cjs")(p, async ({ tap, scene, wait, drag, hold }) => {
    const c = await p.context().newCDPSession(p);
    const finger = async (type, points) =>
      c.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const stroke = async (x, y, x2, y2) => {
      const pen = async (type, x, y) =>
        c.send("Input.dispatchMouseEvent", {
          type,
          x,
          y,
          pointerType: "pen",
          button: "left",
          buttons: type === "mouseReleased" ? 0 : 1,
          force: 0.6,
        });
      await pen("mousePressed", x, y);
      for (let i = 1; i <= 6; i++) {
        await pen("mouseMoved", x + ((x2 - x) * i) / 6, y + ((y2 - y) * i) / 6);
        await p.waitForTimeout(45);
      }
      await pen("mouseReleased", x2, y2);
      await wait();
    };
    const tdrag = async (x, y, x2, y2) => {
      await finger("touchStart", [[x, y]]);
      for (let i = 1; i <= 7; i++)
        await finger("touchMove", [[x + ((x2 - x) * i) / 7, y + ((y2 - y) * i) / 7]]);
      await finger("touchEnd", []);
      await wait();
    };
    await p.evaluate(() => api.setActiveTool({ type: "freedraw" }));
    await wait();
    await tap("Study templates");
    await tap("Ruled paper");
    await stroke(220, 180, 620, 520);
    console.log(
      "pen placement",
      (await scene()).map((e) => e.type),
      await p.evaluate(() => api.getAppState().penMode),
    );
    await p.touchscreen.tap(350, 350);
    await wait();
    console.log(
      "tap before pen stroke",
      (await scene()).map((e) => e.type),
      await p.evaluate(() => [s.selected, api.getAppState().penMode]),
    );
    assert.equal((await scene()).length, 1);
    assert.equal((await scene())[0].customData.studyTemplate.linked, true);
    await stroke(250, 350, 680, 330);
    await stroke(260, 300, 520, 420);
    console.log(
      "slow pen",
      (await scene()).map((e) => [e.type, e.customData?.studyTemplate.ids, e.id]),
      await p.evaluate(() => api.getAppState().penMode),
    );
    assert.deepEqual((await scene())[0].customData.studyTemplate.ids, [
      (await scene())[1].id,
      (await scene())[3].id,
    ]);
    await hold(370, 255);
    await wait();
    await tdrag(620, 520, 720, 605);
    assert.equal((await scene())[0].width, 500);
    assert.equal((await scene())[1].width, 462.5);
    assert.equal((await scene())[2].width, 60);
    console.log(
      "touch scale",
      (await scene()).map((e) => [e.type, e.width]),
    );
    await p.evaluate(() => api.history.undo());
    await wait();
    console.log(
      "undo corner",
      (await scene()).map((e) => [e.type, e.width, e.customData?.studyTemplate.ids]),
    );
    await p.evaluate(() => api.history.undo());
    await wait();
    assert.equal((await scene()).length, 3);
    console.log(
      "undo ink",
      (await scene()).map((e) => [e.type, e.width, e.customData?.studyTemplate.ids]),
    );
    await p.evaluate(() => api.history.redo());
    await wait();
    console.log(
      "redo ink",
      (await scene()).map((e) => [e.type, e.width, e.customData?.studyTemplate.ids]),
    );
    await finger("touchStart", [
      [330, 320],
      [490, 330],
    ]);
    for (let i = 1; i <= 9; i++)
      await finger("touchMove", [
        [330 - 10 * i, 320],
        [490 + 10 * i, 330],
      ]);
    await finger("touchEnd", []);
    await wait();
    console.log(
      "pinch",
      await p.evaluate(() => [
        api.getAppState().zoom.value,
        api.getSceneElements().length,
        api.getAppState().scrollX,
      ]),
    );
    assert.equal((await scene()).length, 4);
    await p.evaluate(() =>
      api.updateScene({
        appState: { theme: "dark", zoom: { value: 1.5 }, scrollX: 10, scrollY: -5 },
        captureUpdate: "NEVER",
      }),
    );
    await wait();
    const ink = () =>
      p.evaluate(() =>
        s.canvas
          .getContext("2d")
          .getImageData(360, 280, 300, 230)
          .data.some((x) => x !== 0),
      );
    assert.equal(await ink(), true);
    await tap("Hide all guides");
    assert.equal(await ink(), false);
    await tap("Show all guides");
    assert.equal(await ink(), true);
    await tap("Study templates");
    await tap("Blank box");
    await stroke(180, 140, 340, 210);
    assert.equal((await scene())[4].customData.studyTemplate.pattern, "blank");
  }),
);
