const assert = require("node:assert/strict");
const g = (e) => e.customData?.studyTemplate;
require("./harness.cjs")((p) =>
  require("./integrate.cjs")(p, async ({ tap, wait, scene, drag }) => {
    const preferences = async (values) =>
      p.evaluate((values) => {
        const tab = plugin.preferencesTab;
        tab.display();
        const fields = Array.from(tab.containerEl.querySelectorAll("input"));
        for (const [i, v] of values.entries()) {
          if (fields[i].type === "range") fields[i].value = v;
          else fields[i].checked = v;
          fields[i].dispatchEvent(new Event("change"));
        }
        return fields.map((f) => (f.type === "range" ? f.valueAsNumber : f.checked));
      }, values);
    assert.deepEqual(await preferences([]), [true, true, true, 14, 500, 16, 20, 24]);
    await p.evaluate(() => api.setActiveTool({ type: "freedraw" }));
    await wait();
    await drag(220, 240, 75, 43);
    const id = (await scene())[0].id;
    const draw = async (x, y, w, h) => {
      await tap("Study templates");
      await tap("Blank box");
      await drag(x, y, w, h);
    };
    await draw(180, 180, 180, 160);
    assert.deepEqual(g((await scene())[1]).ids, [id]);
    await p.evaluate(() => api.history.undo());
    await wait();
    assert.equal((await scene()).length, 1);
    await p.evaluate(() => api.history.redo());
    await wait();
    assert.deepEqual(g((await scene())[1]).ids, [id]);
    await preferences([false, false, true, 5]);
    await draw(364, 180, 150, 160);
    let b = (await scene())[2];
    assert.equal(b.x, 364);
    assert.equal(g(b).linked, false);
    assert.deepEqual(g(b).peers, []);
    await preferences([true, true, true, 5]);
    await draw(521, 180, 150, 160);
    assert.equal((await scene())[3].x, 521);
    await draw(675, 180, 150, 160);
    assert.equal((await scene())[4].x, 671);
    assert.deepEqual(g((await scene())[4]).peers, [(await scene())[3].id]);
    console.log("Content capture, setting defaults, opt-out, snap threshold, undo and redo passed");
  }),
);
