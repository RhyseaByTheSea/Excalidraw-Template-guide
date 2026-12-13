import { Session } from "./session";
declare const require: any;
const { Plugin, Notice, PluginSettingTab, Setting } = require("obsidian");

class StudyTemplates extends Plugin {
  prefs: any;
  sessions = new Map<any, Session>();
  hidden = false;
  active = true;
  async onload() {
    this.prefs = {
      snap: true,
      sensitivity: 14,
      linkOnCreate: true,
      splitInk: true,
      holdDelay: 500,
      spaceMode: "empty",
      opacityLines: 16,
      opacityGraph: 20,
      opacityDots: 24,
      recent: [],
      favorites: [],
      presets: [],
      ...(await this.loadData()),
    };
    const prefs = this.prefs,
      save = this.save,
      resetToolbar = () => {
        delete prefs.toolbarPosition;
        for (const session of this.sessions.values()) session.refresh();
        save();
      };
    if (PluginSettingTab)
      this.addSettingTab(
        new (class extends PluginSettingTab {
          constructor(app: any, plugin: any) {
            super(app, plugin);
          }
          display() {
            const host = this.containerEl;
            host.replaceChildren();
            const toggle = (name: string, key: string) =>
              new Setting(host).setName(name).addToggle((t) =>
                t.setValue(prefs[key]).onChange((v) => {
                  prefs[key] = v;
                  save();
                }),
              );
            toggle("Link contents on creation", "linkOnCreate");
            toggle("Magnetic snapping", "snap");
            toggle("Split strokes at template edges", "splitInk");
            new Setting(host)
              .setName("Snap distance")
              .setDesc("Screen pixels at any zoom level")
              .addSlider((s) =>
                s
                  .setLimits(4, 36, 1)
                  .setValue(prefs.sensitivity)
                  .setDynamicTooltip()
                  .onChange((v) => {
                    prefs.sensitivity = v;
                    save();
                  }),
              );
            new Setting(host)
              .setName("Finger hold to select")
              .setDesc("Milliseconds. Keep this longer than Gesture Control’s maximum tap duration.")
              .addSlider((s) =>
                s
                  .setLimits(400, 1000, 50)
                  .setValue(prefs.holdDelay)
                  .setDynamicTooltip()
                  .onChange((v) => {
                    prefs.holdDelay = v;
                    save();
                  }),
              );
            for (const [name, key] of [
              ["Line and grid opacity", "opacityLines"],
              ["Graph paper opacity", "opacityGraph"],
              ["Dot opacity", "opacityDots"],
            ]) {
              new Setting(host)
                .setName(name)
                .setDesc("Default percentage for new templates. Saved presets keep their own opacity.")
                .addSlider((s) =>
                  s
                    .setLimits(0, 100, 1)
                    .setValue(prefs[key])
                    .setDynamicTooltip()
                    .onChange((v) => {
                      prefs[key] = v;
                      save();
                    }),
                );
            }
            new Setting(host)
              .setName("Reset toolbar position")
              .setDesc("Return the floating template toolbar to the lower right.")
              .addButton((b) => b.setButtonText("Reset").onClick(resetToolbar));
          }
        })(this.app, this),
      );
    this.addCommand({
      id: "pick",
      name: "Choose a study template",
      callback: () => {
        const s = this.current();
        if (s) s.pick();
        else new Notice("Open an editable Excalidraw drawing first.");
      },
    });
    this.addCommand({ id: "toggle", name: "Show or hide all guides", callback: () => this.toggle() });
    this.addCommand({
      id: "select",
      name: "Select template at pointer",
      callback: () => this.current()?.selectAtPointer(),
    });
    const ws = this.app.workspace;
    ws.onLayoutReady(() => {
      if (!this.active) return;
      this.sync();
      for (const type of ["layout-change", "file-open", "active-leaf-change"])
        this.registerEvent(ws.on(type, () => this.sync()));
      // Excalidraw can mount asynchronously after Obsidian reports the file open.
      this.registerInterval(window.setInterval(() => this.sync(), 1200));
    });
  }
  current() {
    return this.sessions.get(this.app.workspace.activeLeaf?.view);
  }
  toggle() {
    this.hidden = !this.hidden;
    for (const s of this.sessions.values()) s.visibility();
  }
  save = () => {
    this.saveData(this.prefs).catch(() => new Notice("Study Templates could not save preferences."));
  };
  sync() {
    const leaves = this.app.workspace.getLeavesOfType("excalidraw");
    for (const [view, s] of this.sessions) {
      if (
        !leaves.some((l) => l.view === view) ||
        view.excalidrawAPI !== s.api ||
        view.file !== s.file ||
        !s.root.isConnected ||
        s.ea.destroyed
      ) {
        s.destroy();
        this.sessions.delete(view);
      }
    }
    for (const { view } of leaves) {
      const api = view.excalidrawAPI;
      if (!api || api.isDestroyed || this.sessions.has(view) || api.getAppState()?.isLoading) continue;
      const content = view.contentEl || view.containerEl;
      const canvas =
        content?.querySelector("canvas.excalidraw__canvas.interactive") ||
        content?.querySelector("canvas.excalidraw__canvas");
      const root = canvas?.closest(".excalidraw");
      const factory =
        view.plugin?.ea ||
        content?.ownerDocument.defaultView.ExcalidrawAutomate ||
        (window as any).ExcalidrawAutomate;
      if (!root || !factory?.getAPI) continue;
      const ea = factory.getAPI(view);
      this.sessions.set(view, new Session(this, view, root, api, ea));
    }
  }
  onunload() {
    this.active = false;
    for (const s of this.sessions.values()) s.destroy();
    this.sessions.clear();
  }
}
export = StudyTemplates;
