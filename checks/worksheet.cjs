const assert = require("node:assert/strict");
const meta = (e) => e.customData?.studyTemplate;
require("./harness.cjs")((p) =>
  require("./integrate.cjs")(p, async ({ tap, drag, hold, wait, scene }) => {
    const boxes = async () => (await scene()).filter(meta);
    const undo = async () => {
      await p.evaluate(() => api.history.undo());
      await wait();
    };
    const typed = async (type) => (await scene()).filter((e) => e.type === type);
    await tap("Study templates");
    await tap("Ruled paper");
    await drag(180, 140, 245, 315);
    await hold(300, 235);
    await tap("Add adjacent box");
    await tap("Right");
    await tap("Diagrams");
    await tap("Square grid");
    await tap("Border style");
    await tap("Family");
    await tap("Show internal borders");
    await tap("Close");
    const dividers = async () => (await scene()).filter((e) => e.customData?.studyBorder);
    assert.equal((await dividers()).length, 6);
    await p.evaluate(() => {
      const els = ExcalidrawLib.convertToExcalidrawElements([
        { type: "text", x: 220, y: 362, text: "Keep with my row", fontSize: 17 },
        { type: "text", x: 90, y: 10000, text: "Off-screen section", fontSize: 19 },
        { type: "rectangle", x: 750, y: 262, width: 65, height: 104 },
      ]);
      api.updateScene({ elements: [...api.getSceneElements(), ...els], captureUpdate: "IMMEDIATELY" });
    });
    await wait();
    const [left, right] = await boxes();
    const original = await scene();
    const signature = (list) => list.map((e) => [e.id, e.x, e.y, e.width, e.height, meta(e)]);
    const before = await typed("text");
    assert.ok(meta(left).ids.includes(before[0].id));
    await tap("Space mode");
    await tap("Ruled space");
    await drag(230, 289, 8, 70);
    const [a, b] = await boxes();
    assert.equal(a.height, left.height + 64);
    assert.deepEqual(b, right);
    assert.deepEqual(meta(a).peers, [b.id]);
    assert.equal(meta(a).expansionRegions[0].mode, "ruled");
    // The extended part of the left box's right edge is now exposed.
    assert.equal((await dividers()).length, 7);
    const after = await typed("text");
    for (let i = 0; i < 2; i++) {
      assert.equal(after[i].y, before[i].y + (i === 0 ? 64 : 0));
      assert.equal(after[i].text, before[i].text);
      assert.equal(after[i].fontSize, before[i].fontSize);
    }
    assert.equal((await typed("rectangle")).find((e) => !meta(e)).y, 262);
    await undo();
    assert.deepEqual(signature(await scene()), signature(original));
    await p.evaluate(() => api.history.redo());
    await wait();
    await hold(245, 217);
    await tap("More actions");
    await tap("Duplicate family");
    const papers = await boxes();
    assert.equal(papers.length, 4);
    assert.deepEqual(meta(papers[2]).expansionRegions, meta(a).expansionRegions);
    assert.deepEqual(meta(papers[3]).expansionRegions, meta(b).expansionRegions);
    assert.notDeepEqual(meta(papers[2]).ids, meta(a).ids);
    await undo();
    await hold(245, 217);
    await tap("Guide settings");
    await tap("Save as preset");
    const input = p.locator(".stp-preset");
    await input.fill("Homework");
    await input.press("Enter");
    await wait();
    const g = await p.evaluate(() => plugin.prefs.presets[0].g);
    assert.equal(g.expansionRegions, undefined);
    assert.equal(g.titleEnabled, true);
    // The native renderer sees public scene geometry only. The overlay cannot
    // leak through the PNG or SVG rendering paths.
    const exported = await p.evaluate(async () => {
      const elements = api.getSceneElements();
      const appState = { ...api.getAppState(), exportEmbedScene: false };
      const opts = { elements, appState, files: {} };
      const svg = await ExcalidrawLib.exportToSvg(opts);
      const a = await ExcalidrawLib.exportToCanvas(opts);
      const b = await ExcalidrawLib.exportToCanvas({
        ...opts,
        elements: elements.map(({ customData, ...el }) => el),
      });
      return [
        a.toDataURL() === b.toDataURL(),
        /expansionRegions|titleEnabled|stp-space|studyTemplate/.test(svg.outerHTML),
      ];
    });
    assert.deepEqual(exported, [true, false]);
    console.log(
      "Hidden dividers, fixed grid, stationary offscreen notes, text, overlays, copies, presets and undo passed",
    );
  }),
);
