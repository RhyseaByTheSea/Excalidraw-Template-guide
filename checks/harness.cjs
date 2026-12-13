// Run against locally installed Excalidraw 2.30.0 editor code; do not redistribute that code.
const fs = require("node:fs"),
  zlib = require("node:zlib"),
  path = require("node:path");
const dir = process.env.EXCALIDRAW_PLUGIN_DIR;
if (!dir) throw Error("Set EXCALIDRAW_PLUGIN_DIR to a trusted local obsidian-excalidraw-plugin folder");
const source = fs.readFileSync(path.join(dir, "main.js"), "utf8");
const unpack = (marker) => {
  const encoded = source.split(marker + 'unpackBase64Deflate("')[1]?.split('"')[0];
  if (!encoded) throw Error("Unsupported editor bundle");
  return zlib.inflateSync(Buffer.from(encoded, "base64")).toString("utf8");
};
const { chromium } = require("playwright");
module.exports = async (run) => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge", headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1080, height: 800 }, hasTouch: true });
    p.on("pageerror", (e) => console.error(e.stack?.slice(0, 600)));
    p.on("console", (m) => {
      if (m.type() === "error") console.log("browser:", m.text().slice(0, 250));
    });
    await p.route("**/*", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<html><head></head><body class="theme-light" style="margin:0"><div class="excalidraw-wrapper" id="root" style="width:100vw;height:100vh"></div></body></html>',
      }),
    );
    await p.goto("http://localhost/");
    await p.addStyleTag({ path: path.join(dir, "styles.css") });
    await p.addScriptTag({ content: unpack("REACT_PACKAGES = ") });
    await p.addScriptTag({ content: unpack("unpackExcalidraw = () => ") });
    await p.evaluate(() => {
      const Lib = window.ExcalidrawLib;
      ReactDOM.createRoot(document.querySelector("#root")).render(
        React.createElement(Lib.Excalidraw, {
          onExcalidrawAPI: (api) => (window.api = api),
          initialData: { elements: [], appState: { viewBackgroundColor: "#ffffff" } },
        }),
      );
    });
    await p.waitForFunction(() => window.api && !api.getAppState().isLoading);
    await run(p);
  } finally {
    await browser.close();
  }
};
if (require.main === module)
  module.exports(async (p) => {
    console.log(
      await p.evaluate(() => [
        typeof window.api,
        document.body.innerHTML.slice(0, 350),
        [...document.querySelectorAll("canvas")].map((c) => [
          c.className,
          c.getBoundingClientRect().toJSON(),
        ]),
        Object.keys(window.ExcalidrawLib).filter((x) => /lement|xport/.test(x)),
      ]),
    );
  });
