const assert = require("node:assert/strict");
require("./harness.cjs")((p) =>
  require("./integrate.cjs")(p, async ({ tap, wait, drag, scene, hold, grip }) => {
    const papers = async () => (await scene()).filter((e) => e.customData?.studyTemplate);
    const edges = async () => (await scene()).filter((e) => e.customData?.studyBorder);
    const undo = async () => {
      await p.evaluate(() => api.history.undo());
      await wait();
    };
    await tap("Study templates");
    await tap("Ruled paper");
    await drag(180, 200, 240, 220);
    await hold(280, 240);
    await tap("Border style");
    await tap("Blue");
    await tap("Close");
    assert.equal((await papers())[0].strokeColor, "#2864dc");
    await tap("More actions");
    await tap("Add adjacent box");
    await tap("Right");
    await tap("Blank box");
    assert.equal((await papers())[1].strokeColor, "#2864dc");
    await tap("Border style");
    await tap("Family");
    await tap("Show internal borders");
    assert.equal((await edges()).length, 6);
    await tap("Dashed");
    await tap("Red");
    const slider = p.locator('.stp-sheet [aria-label="Border thickness"]');
    await slider.evaluate((e) => {
      e.value = 3;
      e.dispatchEvent(new Event("input"));
    });
    await wait();
    await slider.evaluate((e) => e.dispatchEvent(new Event("change")));
    await wait();
    for (const e of await edges()) {
      assert.equal(e.strokeColor, "#d23b48");
      assert.equal(e.strokeStyle, "dashed");
      assert.equal(e.strokeWidth, 3);
      assert.ok(e.locked);
      assert.ok(e.points[1][0] !== 0 || e.x !== 420);
    }
    await tap("Close");
    await undo();
    assert.equal((await edges())[0].strokeWidth, 1);
    const result = await p.evaluate(async () => {
      const options = {
        elements: api.getSceneElements(),
        appState: { ...api.getAppState(), exportBackground: false, exportEmbedScene: false },
        files: {},
        exportPadding: 0,
      };
      const canvas = await ExcalidrawLib.exportToCanvas(options);
      const context = canvas.getContext("2d");
      const ink = (x, y, w, h) => context.getImageData(x, y, w, h).data.some((v, i) => i % 4 === 3 && v > 0);
      const svg = await ExcalidrawLib.exportToSvg(options);
      return [
        ink(0, 0, canvas.width, 8),
        ink(Math.floor(canvas.width / 2) - 3, 10, 6, canvas.height - 20),
        svg.outerHTML.includes("studyBorder"),
      ];
    });
    assert.deepEqual(result, [true, false, false]);
    await tap("More actions");
    await tap("Unlink box");
    assert.equal((await edges()).length, 0);
    for (const b of await papers()) assert.equal(b.strokeColor, "#d23b48");
    await undo();
    assert.equal((await edges()).length, 6);
    // A single pen path crosses a hidden divider, then leaves the worksheet.
    await p.evaluate(() => api.setActiveTool({ type: "freedraw" }));
    await wait();
    await drag(250, 310, 520, 0);
    const strokes = async () => (await scene()).filter((e) => e.type === "freedraw");
    const [a, b] = await papers(),
      [left, right, loose] = await strokes();
    assert.deepEqual(a.customData.studyTemplate.ids, [left.id]);
    assert.deepEqual(b.customData.studyTemplate.ids, [right.id]);
    assert.equal(left.x + left.width, right.x);
    assert.equal(right.x + right.width, loose.x);
    await hold(280, 240);
    await grip("se", 60, 55);
    const [L, R, canvas] = await strokes();
    assert.equal(L.width, left.width * 1.25);
    assert.equal(L.x + L.width, R.x);
    assert.equal(R.width, right.width * 1.25);
    assert.equal(canvas.x, loose.x);
    assert.equal(canvas.width, loose.width);
    assert.equal((await edges()).length, 6);
    await undo();
    assert.equal((await strokes())[0].width, left.width);
    console.log("Border edits, inheritance, shared edges, undo, unlink, export and cross-family ink passed");
  }),
);
