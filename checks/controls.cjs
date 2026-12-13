const assert = require("node:assert/strict");
const g = (e) => e.customData.studyTemplate;
require("./harness.cjs")((p) =>
  require("./integrate.cjs")(p, async ({ tap, drag, wait, scene, hold }) => {
    const dock = p.locator(".stp-dock"),
      create = dock.locator(".stp-dock-create");
    const view = () =>
      p.evaluate(() => [api.getAppState().zoom.value, api.getAppState().scrollX, api.getAppState().scrollY]);
    const origin = await dock.boundingBox();
    const r = await create.boundingBox();
    await drag(r.x + 12, r.y + 15, -415, -292);
    const moved = await dock.boundingBox();
    assert.ok(Math.abs(moved.x - origin.x + 415) < 1);
    assert.ok(Math.abs(moved.y - origin.y + 292) < 1);
    assert.ok(await p.evaluate(() => plugin.prefs.toolbarPosition.x < 0.6 && s.panel.hidden));
    await tap("Study templates");
    await tap("Close");
    await p.setViewportSize({ width: 368, height: 741 });
    await wait();
    const narrow = await dock.boundingBox();
    assert.ok(
      narrow.x >= 0 && narrow.y > 0 && narrow.x + narrow.width <= 368 && narrow.y + narrow.height < 741,
    );
    await tap("Space mode");
    const dropdown = await p.locator(".stp-space-menu").boundingBox();
    assert.ok(
      dropdown.x >= 0 &&
        dropdown.x + dropdown.width <= 368 &&
        dropdown.y >= 0 &&
        dropdown.y + dropdown.height <= 741,
    );
    await tap("Empty space");
    await tap("Cancel insertion");
    await p.setViewportSize({ width: 1080, height: 800 });
    await wait();
    await p.evaluate(() => {
      const t = plugin.preferencesTab;
      t.display();
      t.containerEl.querySelector("button").click();
      const opacity = t.containerEl.querySelector('[aria-label="Line and grid opacity"]');
      opacity.value = 21;
      opacity.dispatchEvent(new Event("change"));
    });
    await wait();
    assert.deepEqual(await dock.boundingBox(), origin);
    await tap("Study templates");
    await tap("Ruled paper");
    await drag(270, 161, 152, 520);
    const first = (await scene())[0];
    assert.equal(g(first).opacity, 21);
    assert.equal(g(first).titleEnabled, true);
    const alpha = () =>
      p.evaluate(() => {
        const c = s.canvas,
          r = c.width / c.clientWidth,
          ctx = c.getContext("2d");
        return [205, 237].map((y) =>
          [...ctx.getImageData(300 * r, (y - 3) * r, 1, 6 * r).data]
            .filter((v, i) => i % 4 === 3)
            .reduce((sum, v) => sum + v, 0),
        );
      });
    const exportPNG = () =>
      p.evaluate(async () => {
        const canvas = await ExcalidrawLib.exportToCanvas({
          elements: api.getSceneElements(),
          appState: { ...api.getAppState(), exportEmbedScene: false },
          files: {},
        });
        return canvas.toDataURL();
      });
    const png = await exportPNG(),
      [title, regular] = await alpha();
    assert.ok(title > 2 * regular && regular > 0);
    await hold(320, 270);
    await tap("Title line");
    assert.equal(g((await scene())[0]).titleEnabled, false);
    const plain = await alpha();
    assert.equal(plain[0], plain[1]);
    assert.equal(await exportPNG(), png);
    await tap("Guide settings");
    await p.locator('.stp-sheet [aria-label="Title line"]').tap();
    await wait();
    assert.equal(g((await scene())[0]).titleEnabled, true);
    await tap("Close");
    await tap("Add adjacent box");
    assert.ok(await p.locator(".stp-compass").isVisible());
    await tap("Close");
    await tap("Zoom to template");
    const whole = await view();
    await tap("Zoom to template");
    const width = await view();
    assert.ok(width[0] > whole[0] * 2);
    await tap("Zoom to template");
    assert.deepEqual(await view(), whole);
    assert.equal((await scene())[0].height, 520);
    await p.evaluate(() => api.history.undo());
    await wait();
    assert.equal(g((await scene())[0]).titleEnabled, false);
    console.log(
      "Dock relocation, reset, small screen, opacity prefs, title, PNG, adjacency, zoom and history passed",
    );
  }),
);
