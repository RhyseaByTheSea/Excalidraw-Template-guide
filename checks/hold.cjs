const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");

// Optional. Load a trusted local Gesture Control bundle into the same throwaway
// editor with its normal canvas listener and in-memory settings.
async function installGestures(p) {
  const dir = process.env.GESTURE_PLUGIN_DIR;
  if (!dir) return;
  const code = fs.readFileSync(path.join(dir, "main.js"), "utf8");
  await p.addScriptTag({
    content:
      "(()=>{const module={exports:{}};\n" + code + "\nwindow.gestures = new module.exports.default();})();",
  });
  await p.evaluate(async () => {
    view.getViewType = () => "excalidraw";
    view.containerEl = view.contentEl;
    gestures.register = () => {};
    gestures.loadData = async () => ({
      schemaVersion: 3,
      enabled: true,
      duration: 320,
      interval: 500,
      one: "eraser",
      two: "colour",
      three: "undo",
      palette: ["#1e1e1e", "#012f7b", "#e03131"],
    });
    await gestures.onload();
  });
}

module.exports = installGestures;
if (require.main === module)
  require("./harness.cjs")((p) =>
    require("./integrate.cjs")(p, async ({ drag, tap, wait, scene }) => {
      const c = await p.context().newCDPSession(p);
      const finger = (type, points) =>
        c.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
      const start = (points = [[330, 320]]) => finger("touchStart", points);
      const lift = () => finger("touchEnd", []);
      const selected = () => p.evaluate(() => s.selected);
      const ring = () => p.locator(".stp-hold").count();
      const noMenu = async () => assert.equal(await p.evaluate(() => !!api.getAppState().contextMenu), false);
      const reset = async () => {
        await p.evaluate(() => {
          s.reset();
          api.updateScene({
            appState: { scrollX: 0, scrollY: 0, zoom: { value: 1 }, contextMenu: null },
            captureUpdate: "NEVER",
          });
        });
        await wait();
      };
      await tap("Study templates");
      await tap("Ruled paper");
      await drag(220, 180, 400, 340);
      const id = (await scene()).find((e) => e.customData?.studyTemplate).id;
      await p.evaluate(() => {
        api.updateScene({ appState: { penMode: true, penDetected: true }, captureUpdate: "NEVER" });
        api.setActiveTool({ type: "selection" });
      });
      await wait();
      await p.touchscreen.tap(490, 275);
      await p.waitForTimeout(480);
      await wait();
      assert.equal(await selected(), "");
      await start();
      await p.waitForTimeout(290);
      assert.equal(await selected(), "");
      assert.equal(await ring(), 1);
      await p.waitForTimeout(340);
      assert.equal(await selected(), id);
      assert.equal(await ring(), 0);
      await noMenu();
      await lift();
      await wait();
      assert.equal(await selected(), id);
      await reset();
      await start();
      await finger("touchMove", [[368, 320]]);
      await p.waitForTimeout(570);
      assert.equal(await selected(), "");
      assert.equal(await ring(), 0);
      await lift();
      await reset();
      await start([
        [330, 320],
        [420, 320],
      ]);
      await p.waitForTimeout(570);
      assert.equal(await selected(), "");
      assert.equal(await ring(), 0);
      await lift();
      await reset();
      await start();
      await p.evaluate(() => api.updateScene({ appState: { scrollX: 30 }, captureUpdate: "NEVER" }));
      await p.waitForTimeout(570);
      assert.equal(await selected(), "");
      assert.equal(await ring(), 0);
      await lift();
      await reset();
      await p.evaluate(() => (plugin.prefs.holdDelay = 900));
      await start([[500, 400]]);
      await p.waitForTimeout(610);
      assert.equal(await selected(), "");
      await noMenu();
      await p.waitForTimeout(400);
      assert.equal(await selected(), id);
      await lift();
      await reset();
      // The original menu still works on the bare canvas.
      await start([[750, 375]]);
      await p.waitForTimeout(640);
      assert.equal(await p.evaluate(() => !!api.getAppState().contextMenu), true);
      await lift();
      await reset();
      await p.evaluate(() => {
        plugin.prefs.holdDelay = 500;
        api.setActiveTool({ type: "freedraw" });
      });
      await wait();
      await installGestures(p);
      await p.waitForTimeout(400);
      const twice = async (points) => {
        for (let i = 0; i < 2; i++) {
          await start(points);
          await p.waitForTimeout(38);
          await lift();
          await wait();
        }
        assert.equal(await selected(), "");
      };
      await twice([[330, 320]]);
      if (process.env.GESTURE_PLUGIN_DIR) {
        assert.equal(await p.evaluate(() => api.getAppState().activeTool.type), "eraser");
        const before = await p.evaluate(() => api.getAppState().currentItemStrokeColor);
        await twice([
          [330, 320],
          [400, 320],
        ]);
        assert.notEqual(await p.evaluate(() => api.getAppState().currentItemStrokeColor), before);
        await twice([
          [330, 320],
          [400, 320],
          [475, 320],
        ]);
        assert.equal((await scene()).length, 0);
        console.log("Gesture Control one-, two- and three-finger double-taps passed");
      }
      console.log(
        "Hold selection, configurable delay, movement, viewport, multitouch and native menu isolation passed",
      );
    }),
  );
