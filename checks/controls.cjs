const assert = require("node:assert/strict");
const g = (e) => e.customData.studyTemplate;
require("./harness.cjs")((p) =>
  require("./integrate.cjs")(p, async ({ tap, drag, wait, scene, hold }) => {
    const dock = p.locator(".stp-dock"),
      create = dock.locator(".stp-dock-create");
    const launcher = dock.locator(".stp-dock-launcher");
    const folded = async () => {
      assert.ok(await launcher.isVisible());
      assert.equal(await dock.locator("button:visible").count(), 1);
      assert.equal(await create.isVisible(), false);
    };
    const view = () =>
      p.evaluate(() => [api.getAppState().zoom.value, api.getAppState().scrollX, api.getAppState().scrollY]);
    const origin = await dock.boundingBox();
    await folded();
    const icon = await launcher.boundingBox();
    await drag(icon.x + 10, icon.y + 12, -165, -120);
    await folded();
    assert.ok(Math.abs((await dock.boundingBox()).x - origin.x + 165) < 1);
    const c = await p.context().newCDPSession(p);
    const touch = (type, pts) => c.send("Input.dispatchTouchEvent", { type, touchPoints: pts });
    const iconHere = await launcher.boundingBox();
    await touch("touchStart", [{ x: iconHere.x + 12, y: iconHere.y + 15 }]);
    await wait();
    await touch("touchMove", [{ x: iconHere.x - 32, y: iconHere.y + 55 }]);
    await wait();
    await touch("touchEnd", []);
    await wait();
    await folded();
    assert.ok(Math.abs((await dock.boundingBox()).x - origin.x + 209) < 1);
    await tap("Open template toolbar");
    const open = await dock.boundingBox();
    const r = await create.boundingBox();
    await drag(r.x + 12, r.y + 15, -415, -292);
    const moved = await dock.boundingBox();
    assert.ok(Math.abs(moved.x - open.x + 415) < 1);
    assert.ok(Math.abs(moved.y - open.y + 292) < 1);
    assert.ok(await create.isVisible());
    assert.ok(await p.evaluate(() => plugin.prefs.toolbarPosition.x < 0.6 && s.panel.hidden));
    await tap("Study templates");
    await tap("Close");
    await folded();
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
    assert.ok(await create.isVisible());
    await tap("Cancel insertion");
    await folded();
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
    await tap("Cancel placement");
    await folded();
    await tap("Study templates");
    await tap("Ruled paper");
    assert.equal(await p.evaluate(() => s.toolbar.collapsed), false);
    await drag(270, 161, 152, 520);
    await folded();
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
    await tap("Insert space");
    assert.equal(await p.evaluate(() => s.selected), first.id);
    await tap("Cancel insertion");
    await folded();
    await hold(320, 270);
    const fit = async (widthOnly) => {
      const d = await p.evaluate(() => {
        const ui = api.getViewportOffsets({ padding: 8 }),
          state = api.getAppState(),
          b = api.getSceneElements()[0];
        const z = state.zoom.value;
        const x = (b.x + state.scrollX) * z,
          y = (b.y + state.scrollY) * z;
        return {
          left: x - ui.left,
          right: state.width - ui.right - (x + b.width * z),
          top: y - ui.top,
          bottom: state.height - ui.bottom - (y + b.height * z),
          width: state.width,
          height: state.height,
          controls: [...s.bar.querySelectorAll("button")]
            .filter((b) => b.offsetWidth)
            .map((el) => el.getAttribute("aria-label")),
        };
      });
      assert.deepEqual(d.controls, ["Zoom to template", "Show template controls"]);
      assert.equal(await p.locator(".stp-grip:visible").count(), 0);
      assert.ok(Math.abs(d.left - d.right) < 1);
      assert.ok(d.left >= -1 && d.top >= -1);
      if (widthOnly) assert.ok(d.left < 1 && d.right < 1, JSON.stringify(d));
      else {
        assert.ok(d.bottom >= -1);
        assert.ok(Math.abs(d.top - d.bottom) < 1);
        assert.ok(Math.min(d.left, d.top) < 1, JSON.stringify(d));
      }
    };
    await tap("Zoom to template");
    await fit(false);
    const whole = await view();
    await tap("Zoom to template");
    await fit(true);
    const width = await view();
    assert.ok(width[0] > whole[0] * 2);
    await tap("Zoom to template");
    assert.deepEqual(await view(), whole);
    await p.setViewportSize({ width: 580, height: 880 });
    await wait();
    await tap("Zoom to template");
    await fit(true);
    await tap("Zoom to template");
    await fit(false);
    const beforeRestore = await view();
    await tap("Show template controls");
    assert.deepEqual(await view(), beforeRestore);
    assert.ok(await p.locator('.stp-strip [aria-label="Guide settings"]').isVisible());
    assert.ok(await p.locator('.stp-grip[aria-label="Rotate"]').isVisible());
    assert.equal((await scene())[0].height, 520);
    await p.evaluate(() => api.history.undo());
    await wait();
    assert.equal(g((await scene())[0]).titleEnabled, false);
    console.log(
      "Dock relocation, reset, small screen, opacity prefs, title, PNG, adjacency, zoom and history passed",
    );
  }),
);
