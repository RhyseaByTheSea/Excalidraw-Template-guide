# Study Templates 0.2.0 for Obsidian Excalidraw

Turn one response box into a worksheet. Add a diagram beside it, join other boxes by snapping their edges together, or draw a border around the whole question. Resize a corner to scale the worksheet and drag a side to make room for another line.

**[Download Study Templates 0.2.0](https://github.com/RhyseaByTheSea/Excalidraw-Template-guide/raw/refs/heads/main/study-templates.zip)** · [Installable files](study-templates) · [Source](src)

This preview targets the editor bundled with the Excalidraw 2.30.0 community plugin. Start with a spare drawing. Physical iPad and Apple Pencil testing is still needed.

## Install or upgrade

1. Install and enable **Excalidraw** in Obsidian 1.8 or later. Close Obsidian before copying plugin files.
2. Unzip the download. Copy its **study-templates** folder into your vault’s **.obsidian/plugins** folder. Substitute your configuration folder if you use a custom one.
3. Check that `main.js`, `manifest.json` and `styles.css` are directly inside `.obsidian/plugins/study-templates/`. When upgrading, replace these three files only. Keep your existing `data.json` for presets, favourites and preferences.
4. Reopen Obsidian, enable **Study Templates** in **Settings → Community plugins** and open a drawing in edit mode. Check the version reads **0.2.0**.

**On iPad** you can install from a computer using the same synced vault. Make sure your sync method includes the configuration folder and community plugins, then enable both plugins on the iPad. If Files hides the configuration folder, use a computer or a file manager with hidden-folder access. Syncing only notes can omit the plugin.

Older boxes keep their content-link settings. Opening a v0.1 drawing does not convert its boxes or automatically join touching neighbours. Enable the new plugin on every device that edits your worksheets.

## Make a worksheet

1. Tap the coloured button near the lower right. Choose **Writing → Ruled paper**, then drag diagonally with your Pencil. Your previous tool stays active.
2. Tap inside the paper with a finger. Choose **Guide settings → Add adjacent box → Right → Diagrams → Isometric dots**. The new paper matches the first box's size and rotation and joins its family. A blocked direction means another paper occupies the slot.
3. The new box is selected. Repeat with **Down** and **Left** to complete the second row. Choose **Match** at the top of the picker to reuse the current guide and border settings. Adjacent boxes never copy the source handwriting.
4. Drag the four-arrow handle on any member to move the family. Drag its circular corner to scale everything about the opposite corner. The upper handle rotates the family around the selected box’s centre.
5. Drag a square side handle to extend a box. Touching neighbours along that direction slide with their handwriting. The selected box’s ink and guide spacing stay put. Shorten the box to pull its neighbours back. Distant links stay still and resizing stops at a stationary family member.

A finger tap selects the smallest box under it. Supported hover devices reveal the control strip. Tap outside to finish. Escape cancels a pending operation.

## Three independent controls

| Control | What it does |
| --- | --- |
| **Link contents** (chain) | New boxes capture eligible enclosed handwriting and future completed strokes by default. Unlink to release ink and enclosed templates in place. |
| **Link boxes** | Tap a second box anywhere on the canvas. Their families join without moving either box. The highlighted outlines show which papers belong together. |
| **Lock position** (padlock) | Prevents the box from moving, rotating or resizing. Writing stays available. If an operation would move a locked member, the plugin selects that member and cancels the operation. |

Use **More actions → Unlink box** to detach one paper. Detaching the middle of a three-box chain separates the outer boxes unless another connection still joins them. **Unlink entire family** removes all connections in that family. Both preserve each box’s own linked contents.

**Duplicate template** copies the selected paper and its enclosed content. **More actions → Duplicate family** copies all connected members and their contents with fresh links. **Remove box, keep contents** releases its contents and removes the border. Use these plugin controls for linked arrangements. Native copy and paste of a paper creates an independent template without the original links.

## Snapping and nesting

When drawing or moving, bring compatible parallel edges within **14 screen pixels**. A highlighted shared edge previews the join. Release to snap and connect, or pull away to cancel. Nearby corners and centres align automatically. After unlinking, separate the edges beyond the snap distance before bringing them back together.

Open **Settings → Study Templates** to turn off **Magnetic snapping**, change the distance from 4 to 36 screen pixels, or disable **Link contents on creation**. These choices leave existing drawings intact.

Draw **Writing → Blank box** around several papers to create an outer border. The smallest eligible enclosing parent takes precedence. A child family must fit completely. Move a child outside to detach it, or move it back inside to attach it. **Select parent** steps out one level. Unlinking the outer paper releases its immediate children and handwriting while preserving each child's own contents and family connections.

A crossing stroke stays independent. Indivisible groups and bound elements join only if wholly eligible. Other locked drawing objects, frame members and elbow connectors are excluded. Shrinking a paper past its linked handwriting leaves the ink visible and linked. A side resize of the outer border leaves child drawings in place.

## Guides and exports

| Writing | Diagrams | Study |
| --- | --- | --- |
| Ruled paper | Square grid | Cornell notes |
| Dotted lines | Isometric dots | Two columns |
| Exam response | Square dots | Checklist |
| Double-spaced | Graph paper | Question & answer |
| Blank box | Cartesian axes | Working & answer |

Guide settings apply to the selected paper. Adjust pattern, spacing, thickness, colour, opacity, margins and border. Clear **Equal spacing** for separate horizontal and vertical controls where available. Use **Save as preset** and the **Saved** picker tab for presets, recent choices and favourites.

The eye beside a box hides that paper's guides. The eye beside the template button hides all guides temporarily. PNG and SVG exports contain the ink and visible borders. The grid, handles, snap lines and family outlines live on an editor overlay. Screenshots capture visible controls, so deselect and hide guides first. Native Excalidraw grid settings remain independent.

The original scene holds the relationships. Keep it for editing. Unlink and unlock papers before disabling the companion if you want to edit their borders freely with the native tools.

## Build and verify

Use Node.js 22 or newer. Run `npm install` and `npm test` from the repository root. The build compiles TypeScript, bundles the plugin and writes the three installable files to `study-templates/`. Zip that folder with its name intact to recreate the download. No network service is needed at runtime.

The optional browser checks load a trusted local installation of Excalidraw 2.30.0. Install Playwright with `npm install --no-save playwright`. Set `EXCALIDRAW_PLUGIN_DIR` to the Excalidraw plugin directory containing its main.js and styles.css. Run the commands below with Edge installed, or set `BROWSER_CHANNEL` to `chrome` for Chrome.

```sh
node checks/integrate.cjs
node checks/tablet.cjs
node checks/families.cjs
node checks/preferences.cjs
```

These checks exercise the bundled React editor in an isolated browser. They substitute the Obsidian workspace, plugin settings and rectangle factory and use temporary in-memory drawings. The suite covers simulated touch and pen input, settings, linking, layout changes, undo and redo, serialisation, restoration and PNG and SVG exports. No third-party editor bundle is included.

**On-device checks still needed** include Pencil hover and palm rejection, two-finger pinch zoom, snap sensitivity, split-screen placement, native clipboard and note previews, and reopening a synced drawing on another device. Try resizing and rotating a linked worksheet, then undoing, before using it for important notes.
