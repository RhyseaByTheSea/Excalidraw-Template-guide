const assert = require("node:assert/strict");
const guide = (e) => e.customData?.studyTemplate;
require("./harness.cjs")((p) =>
  require("./integrate.cjs")(p, async ({ tap, drag, scene, wait }) => {
    await require("./hold.cjs")(p);
    await p.evaluate(() => api.setActiveTool({ type: "freedraw" }));
    await wait();
    await tap("Study templates");
    await tap("Diagrams");
    await tap("Square grid");
    await drag(110, 145, 260, 240);
    await drag(150, 292, 60, 30);
    await tap("Study templates");
    await tap("Writing");
    await tap("Ruled paper");
    await drag(420, 145, 300, 240);
    await drag(470, 293, 50, 20);
    await tap("Study templates");
    await tap("Blank box");
    await drag(450, 415, 200, 100);
    await drag(480, 452, 35, 20);
    // 30 units to the lower box, 12 to a label, then 15 to the locked item.
    await p.evaluate(() => {
      const [text, lock] = ExcalidrawLib.convertToExcalidrawElements([
        { type: "text", x: 495, y: 527, text: "Label", fontSize: 20 },
        { type: "text", x: 495, y: 575, text: "Locked", fontSize: 20 },
      ]);
      lock.y = text.y + text.height + 15;
      lock.locked = true;
      api.updateScene({ elements: api.getSceneElements().concat(text, lock), captureUpdate: "IMMEDIATELY" });
    });
    await wait();
    const original = await scene();
    const [grid, paper, below] = original.filter(guide);
    const [gridInk, ink, lowerInk] = original.filter((e) => e.type === "freedraw");
    const [text, lock] = original.filter((e) => e.type === "text");
    assert.deepEqual(guide(below).ids, [lowerInk.id]);
    assert.deepEqual(guide(paper).ids, [ink.id]);
    const changes = (list) =>
      list.map((e) => [e.id, e.x, e.y, e.width, e.height, guide(e), e.points, e.pressures]);
    const expected = (d) => [
      [paper, 0, d],
      [ink, d, 0],
      ...(d > 30
        ? [
            [below, d - 30, 0],
            [lowerInk, d - 30, 0],
          ]
        : []),
      ...(d > 42 ? [[text, d - 42, 0]] : []),
    ];
    const verify = (list, d, preview) => {
      if (preview) assert.equal(list.length, expected(d).length);
      for (const [e, dy, dh] of expected(d)) {
        const next = list.find((a) => a.id === e.id);
        assert.ok(next, e.id + " missing from result");
        assert.deepEqual([next.x, next.y, next.width, next.height], [e.x, e.y + dy, e.width, e.height + dh]);
        assert.deepEqual(next.points, e.points);
        assert.deepEqual(next.pressures, e.pressures);
      }
    };
    const start = async () => {
      await p.mouse.move(540, 240);
      await p.mouse.down();
    };
    const preview = async (raw, d) => {
      await p.mouse.move(540, 240 + raw, { steps: 3 });
      await wait();
      assert.deepEqual(await scene(), original);
      verify(await p.evaluate(() => s.preview), d, true);
      const message = await p.locator(".stp-space-note").textContent();
      assert.equal(message.includes("Lock limit"), raw > 57);
    };
    await tap("Insert space");
    await start();
    for (const [raw, d] of [
      [30, 30],
      [50, 50],
      [90, 57],
      [20, 20],
      [100, 57],
    ])
      await preview(raw, d);
    await p.mouse.up();
    await wait();
    const result = await scene();
    verify(result, 57, false);
    for (const e of [grid, gridInk, lock])
      assert.deepEqual(
        result.find((a) => a.id === e.id),
        e,
      );
    assert.ok(await p.locator(".stp-dock-launcher").isVisible());
    const history = async (method, records) => {
      await p.evaluate((method) => api.history[method](), method);
      await wait();
      assert.deepEqual(changes(await scene()), changes(records));
    };
    await history("undo", original);
    await history("redo", result);
    await history("undo", original);
    await tap("Space mode");
    await tap("Ruled space");
    await start();
    await p.mouse.move(540, 340);
    await wait();
    verify(await p.evaluate(() => s.preview), 32, true);
    assert.match(await p.locator(".stp-space-note").textContent(), /Lock limit.*1 line/);
    await p.mouse.up();
    await wait();
    verify(await scene(), 32, false);
    await history("undo", original);
    console.log("Local ink, stationary grid, collision preview, reversal, lock limits, undo and redo passed");
  }),
);
