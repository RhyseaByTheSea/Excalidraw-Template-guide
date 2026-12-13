# Study Templates for Obsidian Excalidraw

Draw a response box, write in it and extend it when you run out of room. Link a diagram to its grid to scale the whole thing together. The ink and border export normally. The guides appear only in the editor.

**[Download Study Templates 0.1.0](https://github.com/RhyseaByTheSea/Excalidraw-Template-guide/raw/refs/heads/main/study-templates.zip)** · [Installable files](study-templates) · [Source](src)

This is a preview build for Obsidian with the Excalidraw community plugin. It targets the editor bundled in Excalidraw 2.30.0. Hardware testing on an iPad is still needed. Try a new drawing first.

## Install

1. Install and enable **Excalidraw** in Obsidian. Use Obsidian 1.8 or later. Close Obsidian before copying plugin files.
2. Unzip the download. Copy the **study-templates** folder into your vault's **.obsidian/plugins** folder. If you use a custom configuration folder, substitute it for **.obsidian**.
3. Check that `.obsidian/plugins/study-templates/main.js`, `manifest.json` and `styles.css` sit together directly inside that plugin folder. Avoid a second nested study-templates folder.
4. Reopen Obsidian and enable **Study Templates** in **Settings → Community plugins**. Open an Excalidraw drawing in edit mode.

**For iPad** the easiest path is to install from a computer on the same synced vault. Ensure your sync method transfers the configuration folder and community plugins to the iPad, then enable both plugins there. If iPad Files hides the configuration folder, use a computer or a file manager that can access hidden folders. Syncing notes alone may omit plugins. The drawing stores the template definitions, so enable the companion on each device where you want guides.

## Your first worksheet

1. Choose your usual pen. Tap the coloured template button near the lower right, choose **Writing → Ruled paper**, and drag diagonally with your Pencil. Lift it and keep writing. The previous tool stays active.
2. Add **Diagrams → Isometric dots** beside it. Tap anywhere inside with a finger to reveal the handles. A mouse or supported hovering pen also reveals the action strip. Tap outside to finish.
3. Open **Guide settings** with the sliders icon. Adjust spacing, thickness, colour, opacity, margins and border. Clear **Equal spacing** for separate horizontal and vertical values where available. Tap **Save as preset** to reuse the settings.
4. Use the chain icon to link the diagram. Drag the four-arrow control to move it, a round corner to scale it or the upper rotation control to turn it. Drag a square side handle to add space without stretching the ink.

| Control | Result |
| --- | --- |
| Chain | Captures fully enclosed items and future completed strokes. Tap again to unlink in place. |
| Padlock | Protects the paper's position, size and rotation. You can still write. |
| Eye beside a box | Shows or hides that box's guides. |
| Eye beside the template button | Temporarily hides all guides across open drawings. Tap again to restore them. |
| Duplicate | Copies a box and its linked contents with independent IDs. |
| More | Finish editing, reset rotation or remove the paper while retaining the ink. |

The command palette also offers **Choose a study template**, **Show or hide all guides** and **Select template at pointer**. Escape cancels placement. Stars mark favourites. The **Saved** tab lists favourites, recent choices and named presets.

## Templates

| Writing | Diagrams | Study |
| --- | --- | --- |
| Ruled paper | Square grid | Cornell notes |
| Dotted lines | Isometric dots | Two columns |
| Exam response | Square dots | Checklist |
| Double-spaced | Graph paper | Question & answer |
| Blank box | Cartesian axes | Working & answer |

## How linking works

- New boxes are unlinked. Moving or resizing one leaves existing drawings alone. Guide spacing stays fixed.
- A linked corner scales the contents and guide spacing proportionally. Side handles maintain the grid phase. Ink outside a shrunken box remains visible and linked.
- A crossing stroke stays independent. Groups and bound objects join only when wholly eligible. Locked items, frames and their members, elbow connectors and other templates are excluded. An item belongs to only one paper. New objects inside overlapping linked papers go to the smallest eligible one.
- Use the companion's move handle and Duplicate control for linked boxes. A linked border uses Excalidraw's native lock to prevent moving the rectangle separately. Unlinking restores ordinary editing unless position lock is on. Contents can still be individually edited. Native copy/paste of a box creates an independent template without the original links.
- Guide marks never snap the pen. Native Excalidraw grid and snap settings remain independent. PNG, SVG and image clipboard exports use the scene. Screenshots capture visible overlays, so hide the guides first.
- Ordinary Excalidraw elements remain in the drawing if you disable the companion. Unlink and unlock first if you want the borders freely editable. Keep the original scene file for editing. An exported picture alone cannot reconstruct a template.

## Build and test

Use Node.js 22 or newer. Run `npm install`, then `npm test` from the repository root. The build compiles TypeScript, bundles the plugin and writes the three files to `study-templates/`. Recreate the install archive by zipping that folder with its name intact. The plugin requires no network service.

The optional browser checks use your own trusted local copy of Excalidraw 2.30.0. Install Playwright with `npm install --no-save playwright`. Set `EXCALIDRAW_PLUGIN_DIR` to the installed Excalidraw plugin folder containing its main.js and styles.css. Run `node checks/integrate.cjs` and `node checks/tablet.cjs` with Edge installed, or set `BROWSER_CHANNEL` to `chrome` for Chrome. They load the bundled React and editor code in an isolated browser, substitute the Obsidian workspace and rectangle factory and create temporary in-memory drawings. They never open vault notes. No third-party editor bundle is included here.

**Device checks still needed** on iPadOS include Pencil hover and palm rejection, two-finger pinch zoom, split-screen placement, reopening a synced drawing on another device, clipboard export and embedded note previews. Verify a linked diagram remains aligned after a rotation, a corner scale, an edge extension and undo. The browser checks exercise simulated touch and pen events, scene restoration, zoom state, SVG and PNG exports. They do not establish physical Pencil latency or full Obsidian behaviour.
