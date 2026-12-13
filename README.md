# Study Templates 0.4.1 for Obsidian Excalidraw

Insert space between handwritten lines, continue a grid or make room for another answer. Only the paper you work on grows. Nearby objects move just enough to clear its bottom edge.

**[Download the plugin ZIP](https://github.com/RhyseaByTheSea/Excalidraw-Template-guide/raw/refs/heads/main/study-templates.zip)** · [Installable files](study-templates) · [TypeScript source](src)

This version targets the editor bundled with Obsidian Excalidraw 2.30.0. Start on a copy of a drawing, especially when splitting existing handwriting. Physical iPad and Apple Pencil testing is still needed.

## Install or upgrade

1. Install and enable **Excalidraw** in Obsidian. The tested Excalidraw version requires Obsidian 1.8.7 or newer. Close Obsidian before copying files.
2. Unzip the download. For a first install, copy the **study-templates** folder into your vault’s **.obsidian/plugins** folder. Use your custom configuration folder if applicable.
3. For an upgrade, replace only `main.js`, `manifest.json` and `styles.css` inside `.obsidian/plugins/study-templates/`. **Keep your existing `data.json`** for presets, favourites and preferences.
4. Reopen Obsidian, enable **Study Templates** in **Settings → Community plugins** and open an Excalidraw drawing in edit mode. Check that the version reads **0.4.1**.

On iPad, you can install from a computer using the same synced vault. Check that your sync method includes the configuration folder and community plugins, then enable both plugins on the iPad. If Files hides this folder, use a computer or a file manager with hidden-folder access. Update every device that edits these drawings.

Existing v0.1–v0.3 boxes keep their saved content links and appearance, with the new title line off. Opening an older drawing leaves the ink intact. New installations enable **Link contents on creation**, **Split strokes at template edges** and **Magnetic snapping**. Settings you previously turned off stay off.

## Insert space inside one template

1. Tap the floating template icon to open the toolbar. Tap the vertical arrows for **Insert space** or use the small arrow to choose **Empty space** or **Ruled space**. The tool remembers your choice.
2. Start between two lines inside the box. An explicitly selected template takes priority if you start inside it. Otherwise the frontmost template under the pointer is used. Starting on bare canvas leaves the drawing unchanged.
3. Drag towards the bottom of that paper with a Pencil, finger or mouse. The dashed line marks the insertion point and the shaded strip shows the new space. The preview shows which items will move. Drag back to reduce the gap or hold near the screen edge to scroll.
4. Release to commit one undoable change and return to your drawing tool. Escape, **Cancel insertion** or an interruption cancels the preview.

**Empty space** gives you a continuous gap for sketches and working. **Ruled space** adds complete repeats in the selected template's own style. Isometric dots use pairs of rows to preserve the stagger. Blank paper uses free spacing. The top edge, width and orientation stay fixed. A rotated template expands perpendicular to its title edge.

### What moves

- Handwriting moves with its original guide. If a descender crosses the boundary, the preview can shift the insertion point above that row. The plugin infers rows from guide positions, stroke bounds and nearby marks. Check the preview for unusual writing or dense annotations.
- Fully enclosed unlinked writing moves with the paper for this operation and stays unlinked. Insertion preserves existing stroke samples and pressure. It never cuts strokes again. Already separate pieces across a template boundary remain independent.
- Neighbours, family members and off-screen notes stay put until there is an actual obstruction. For example, adding 50 units above a 30-unit gap pushes the object below by 20. Another 12-unit gap leaves only 8 units of movement for the next object. There is no snapping allowance.
- An obstructing template moves with its contents and descendants. Groups and bound objects move together. An inner box that outgrows its containing box detaches, keeping its contents. The parent stays the same size.
- A lock limits expansion to the remaining clearance. The highlighted limit shows what you can safely insert, rounded down to full intervals in Ruled mode. A lock on the selected paper or an item that must move immediately prevents insertion. Changes from another editor during a drag cancel it.
- **Undo once** to restore the paper, its contents, any displaced objects and parent links. You can insert again inside earlier gaps. Existing v0.4.0 insertions are retained. Upgrading does not undo earlier edits.

Collision checks use rotated object geometry and sampled pen paths with their nominal stroke widths. Pressure-dependent brush edges, smoothed curves and hand-drawn outlines can differ slightly from those bounds. Existing overlaps are preserved.

## Toolbar and template controls

- **Open the toolbar** by tapping its single icon. It folds away after a completed or cancelled action. Tap the grip to fold it manually.
- **Move the toolbar** by dragging the collapsed icon, grip or template button at least eight screen pixels. The position is saved relative to the available pane. Restore the original location under **Settings → Study Templates → Reset toolbar position**.
- **Zoom to template** by holding inside a box for half a second and tapping the scan icon. The first press fits the whole box. The next fills the available width starting at the top. Press again to return to whole-box view. The fit allows eight pixels around the usable editor area. A tall page in landscape can still leave space at the sides in whole-page view. The editing strip folds down to a zoom toggle and **Show template controls**. Zooming leaves the drawing and its undo history unchanged.
- **Title line** adds a bold guide across the first writing area of a new box. Toggle the heading icon or use **Guide settings → Title line**. Turning it off restores the ordinary pattern in that area. Any handwritten title stays where you put it and remains visible in exports.
- **Add adjacent box** is available directly in the selected box’s controls and in **Guide settings** and **More actions**.
- **Opacity** appears near the top of Guide settings. The defaults for new templates are 16% for writing and square grids, 20% for graph paper and 24% for dots. Adjust each category in **Settings → Study Templates**. Existing boxes and saved opacity values stay as they were.

## Put paper behind your work

1. Tap the floating icon near the lower right of the drawing and choose **Study templates**. Tap the **four-corner icon beside the favourite star** on any pattern or saved preset. This creates a box behind everything already on the canvas, including other templates.
2. The paper fits the visible drawing pane at your current pan and zoom, leaving room for the editor controls. It stays at those scene coordinates when you pan or zoom. To draw an arbitrary size, tap the pattern name instead and drag diagonally.
3. Hold one finger still inside a template for **half a second**. A ring shows progress. Moving, panning or adding another finger cancels selection. Pencil input continues to use the active drawing tool. With a mouse, hover for the strip or click with the selection tool.
4. Choose **More actions → Layers**. The list runs from front to back. Tap any row to reach a covered template, then choose **Bring forward**, **Send backward**, **Bring to front** or **Send to back**. These controls change the order among templates without moving the handwriting.

The front paper owns the handwriting in the overlap. It shows its guides even if a smaller paper is underneath. Reordering transfers affected freehand pieces to the new front paper. If that paper has **Link contents** off, ink there stays independent. A fitted background can still own handwriting in uncovered areas. Drawing a larger border around existing papers places it behind the papers it encloses.

Change **Settings → Study Templates → Finger hold to select** between 400 and 1,000 milliseconds. For Gesture Control, keep it longer than the maximum tap duration. Tap outside to finish editing. Escape cancels a pending operation.

## Write across a boundary

With stroke splitting enabled, a continuous Pencil stroke becomes separate native freehand pieces on lift. For example, a stroke that crosses two adjacent boxes and ends on the canvas produces three individually editable pieces. Each box owns its section. Scaling the family keeps the first two sections together while the canvas section stays put.

- Creating a box around existing notes or enabling **Link contents** also cuts eligible ink at the boundaries. Releasing a side handle rechecks the strip swept by the edge. Shortening a box releases the exposed pieces to the next visible paper or the canvas.
- Moving, rotating or corner-scaling a worksheet carries its linked ink along. Passing over other notes during these transforms leaves those notes in place.
- Only plain editable freehand strokes are split. Grouped, bound, locked, filled and framed strokes stay intact. Eligible groups and bound shapes can link as a whole when fully enclosed. Line and arrow objects are never cut. Disable **Split strokes at template edges** to keep crossing strokes whole and independent.
- Excalidraw stores the drawn stroke before the plugin can read its final points. For an automatically split new stroke, **undo once to rejoin it and twice to remove it**. Undoing a box creation, layer change or side resize also reverses the cuts made by that action.
- The cut follows the centreline and interpolates pressure at each boundary. Excalidraw renders each new piece separately, so some brushes can show a small seam or taper. Unlinking releases pieces where they are and leaves them separately editable.

## Style one box or a family

Hold a box and choose the **Border style** palette. Use **This box** or **Family** to change colour, thickness, line style or border visibility. A family edit changes only the property you adjust. Guide colours, spacing, dots and patterns stay individual.

To keep a worksheet’s outside outline, choose **Family** and switch off **Show internal borders**. Shared sections disappear in the editor and in whole-drawing exports. Exposed sections remain, including when two boxes share only part of an edge. The plugin uses locked native line segments for these outlines. Use the plugin’s controls to transform or duplicate them and include the whole arrangement when exporting a selection.

A new adjacent box or a single box joining a family inherits the border of the member it joins. For two single boxes, the stationary snap target or the first manually selected box supplies the style. Joining two existing multi-box families preserves both styles.

## Build a worksheet

1. Draw **Writing → Ruled paper**. Hold inside it, then choose **Add adjacent box → Right → Diagrams → Isometric dots**. The new paper touches the selected edge and matches the original size and rotation. A blocked direction means another paper occupies the slot.
2. Repeat with **Down** and **Left** to make a second row. Choose **Match** to reuse the current guide settings. Each new paper starts without a copy of the source handwriting.
3. Drag the four-arrow handle to move the family. Drag a circular corner to scale around the opposite corner. Use the rotation handle to turn the family around the selected box’s centre.
4. Drag a square side handle to make room for another line. Touching neighbours in that direction slide with their handwriting. Shortening pulls them back. Distant links stay still and a stationary family member stops an overlapping resize.

| Control | Behaviour |
| --- | --- |
| **Link contents** | Connects existing and future eligible marks and enclosed templates. Unlink to release them in place. |
| **Link boxes** | Tap a second template anywhere to join two families without moving them. |
| **Lock position** | Prevents transformations and allows writing. A locked member blocks a transform that would move it. |

**More actions → Unlink box** detaches one paper. Detaching the middle of a three-box chain separates the outer boxes unless another connection still joins them. **Unlink entire family** removes all connections within the family. Both preserve each paper’s own linked contents.

**Duplicate template** copies one paper and its enclosed content. **Duplicate family** copies the arrangement and its ink with independent links. **Remove box, keep contents** removes a box and releases its contents. Use the plugin controls for these actions. Native copy and paste of a rectangle creates an independent template without the original links.

### Snapping and nesting

Draw or move near a parallel edge to preview a join. Release to snap or pull away to cancel. After unlinking, separate the edges beyond the snap distance before bringing them back together. Adjust **Snap distance** from 4 to 36 screen pixels in settings. The default is 14 at any zoom.

Draw **Writing → Blank box** around other papers to make a question border. The smallest eligible enclosing parent takes the complete child family. A child can move independently. Move it outside to detach it, or move it back inside to attach it. **Select parent** steps out one level. The parent moves, rotates and scales its descendants together. Extending its side adds space. Unlinking the parent preserves each child’s own contents.

## Guides and exports

| Writing | Diagrams | Study |
| --- | --- | --- |
| Ruled paper | Square grid | Cornell notes |
| Dotted lines | Isometric dots | Two columns |
| Exam response | Square dots | Checklist |
| Double-spaced | Graph paper | Question & answer |
| Blank box | Cartesian axes | Working & answer |

**Guide settings** adjusts the selected pattern, spacing, marks, colour, opacity and margins. Clear **Equal spacing** for separate horizontal and vertical controls where available. Use **Save as preset** and the **Saved** picker tab for presets, recent choices and favourites.

The eye beside a box hides its guides. The eye beside the template button hides all guides temporarily. Guides, title lines, insertion previews, snap indicators, the hold ring and family outlines live on an editor overlay. PNG and SVG exports retain visible borders and your drawings. For screenshots, deselect and hide the guides first. The native Excalidraw grid is independent.

Keep the original drawing for editing. The scene stores the native rectangles, stacking order, stroke pieces and relationships. To edit borders freely with native tools after disabling the plugin, first show internal borders, unlink and unlock the papers.

## Build and verify

Use Node.js 22 or newer. Run `npm install` and `npm test` from the repository root. The build compiles TypeScript and writes the three installable files to `study-templates/`. Zip that folder with its name intact to recreate the download. The plugin requires no runtime network service.

For the optional browser checks, install Playwright with `npm install --no-save playwright` and set `EXCALIDRAW_PLUGIN_DIR` to a trusted local Excalidraw 2.30.0 plugin directory containing its main.js and styles.css. Use Edge or set `BROWSER_CHANNEL` to `chrome`. To include Gesture Control checks, set `GESTURE_PLUGIN_DIR` to that plugin’s local directory as well.

```sh
node checks/integrate.cjs
node checks/tablet.cjs
node checks/families.cjs
node checks/preferences.cjs
node checks/layers.cjs
node checks/borders.cjs
node checks/hold.cjs
node checks/controls.cjs
node checks/space.cjs
node checks/collisions.cjs
node checks/worksheet.cjs
```

The v0.4.1 tests cover local insertion, collision chains, drag reversal, rigid movement, stroke alignment, nested expansion, rotations, undo, partial lock limits, exports, saved regions, toolbar folding, measured zoom margins and touch and stylus input. Gesture checks also support Gesture Control 0.3.0 and 0.3.2. The checks run the bundled React editor in an isolated browser with in-memory drawings. They substitute the Obsidian workspace, settings and element factories. No third-party editor or gesture bundle is included.

**On-device checks still needed** include Pencil pressure and palm rejection, long-drag scrolling, the spacing preview on a dense worksheet, hold timing alongside Gesture Control, two-finger navigation, snap sensitivity, split-screen placement, native clipboard images, note previews and reopening a synced drawing on another device.
