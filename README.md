# Study Templates 0.4.0 for Obsidian Excalidraw

Open a gap between handwritten lines, continue a grid or make room for another answer. Study Templates brings writing guides, linked worksheets and a canvas-wide Insert Space tool to Obsidian Excalidraw.

**[Download the plugin ZIP](https://github.com/RhyseaByTheSea/Excalidraw-Template-guide/raw/refs/heads/main/study-templates.zip)** · [Installable files](study-templates) · [TypeScript source](src)

This version targets the editor bundled with Obsidian Excalidraw 2.30.0. Start on a copy of a drawing, especially when splitting existing handwriting. Physical iPad and Apple Pencil testing is still needed.

## Install or upgrade

1. Install and enable **Excalidraw** in Obsidian. The tested Excalidraw version requires Obsidian 1.8.7 or newer. Close Obsidian before copying files.
2. Unzip the download. For a first install, copy the **study-templates** folder into your vault’s **.obsidian/plugins** folder. Use your custom configuration folder if applicable.
3. For an upgrade, replace only `main.js`, `manifest.json` and `styles.css` inside `.obsidian/plugins/study-templates/`. **Keep your existing `data.json`** for presets, favourites and preferences.
4. Reopen Obsidian, enable **Study Templates** in **Settings → Community plugins** and open an Excalidraw drawing in edit mode. Check that the version reads **0.4.0**.

On iPad, you can install from a computer using the same synced vault. Check that your sync method includes the configuration folder and community plugins, then enable both plugins on the iPad. If Files hides this folder, use a computer or a file manager with hidden-folder access. Update every device that edits these drawings.

Existing v0.1–v0.3 boxes keep their saved content links and appearance, with the new title line off. Opening an older drawing leaves the ink intact. New installations enable **Link contents on creation**, **Split strokes at template edges** and **Magnetic snapping**. Settings you previously turned off stay off.

## Insert space anywhere

Tap the **vertical arrows** beside **Study templates**. Drag down from the gap between two lines with a Pencil, finger or mouse. The dashed line shows where the gap starts. The moving line and blue preview show the proposed result. Drag back to reduce the gap or hold near the screen edge to scroll. Release to insert and return to your drawing tool. Press Escape or use **Cancel insertion** to disarm the tool.

The small arrow beside **Insert space** opens the mode picker. Choosing a mode arms the next drag. The main button remembers the last choice.

| Mode | What happens |
| --- | --- |
| **Empty space** (initial setting) | Drag any distance to open a clear strip for diagrams or working. |
| **Ruled space** | Drag in whole rows to continue the paper’s pattern. The measurement shows how many intervals will be added. |

A drag beginning on bare canvas uses the nearest writing paper crossed by the boundary for ruled spacing. With no writing reference, the gap is continuous. A crossed box continues its own pattern if the inserted distance fits a whole number of repeats. For instance, three 32-unit lines fit four 24-unit squares. Two 32-unit lines leave an empty strip in that grid to keep the existing squares aligned. Isometric dots use two rows per repeat.

**This affects the entire Excalidraw drawing**, including off-screen notes and unrelated sections. It leaves Markdown outside the drawing alone. Each crossed box grows automatically. Its top edge stays put, and its bottom moves down. Lower boxes carry their ink with them. Each paper uses its own downward direction, so differently rotated family members can separate while staying linked. Loose canvas notes move vertically. A crossing shape or group moves as a whole.

### Keep handwriting with its line

The plugin uses writing guides, stroke bounds and neighbouring marks to identify handwriting rows. If a descending letter crosses the boundary, the preview can move the boundary above its row. Check the dashed line and the blue preview before releasing, especially with unusual lettering, dense annotations or diagrams that resemble handwriting. Older drawings have no explicit word or baseline labels, so these associations are inferred.

- Insertion moves native objects without scaling, splitting or relinking them. Unlinked notes move as part of the canvas-wide operation and remain unlinked.
- If a lock or a conflicting connection prevents a safe move, the insertion stops and highlights the affected object. Unlock it or choose another boundary. A drawing change during the drag cancels the preview.
- **Undo once** to reverse the entire insertion, including changes to all boxes and ink. Redo restores it. You can insert again above, below or inside earlier gaps.
- The drawing stores the inserted regions. Duplicating a worksheet preserves them. Saving a style preset omits the gaps. Use v0.4.0 or later on every device to render expanded paper correctly.

## Toolbar and template controls

- **Move the toolbar** by dragging the grip or the template button at least eight screen pixels. The position is saved relative to the available pane. Restore the original location under **Settings → Study Templates → Reset toolbar position**.
- **Zoom to template** by holding inside a box for half a second and tapping the scan icon. The first press fits the whole box. The next fills the available width starting at the top. Press again to return to whole-box view. Zooming leaves the drawing and its undo history unchanged.
- **Title line** adds a bold guide across the first writing area of a new box. Toggle the heading icon or use **Guide settings → Title line**. Turning it off restores the ordinary pattern in that area. Any handwritten title stays where you put it and remains visible in exports.
- **Add adjacent box** is available directly in the selected box’s controls and in **Guide settings** and **More actions**.
- **Opacity** appears near the top of Guide settings. The defaults for new templates are 16% for writing and square grids, 20% for graph paper and 24% for dots. Adjust each category in **Settings → Study Templates**. Existing boxes and saved opacity values stay as they were.

## Put paper behind your work

1. Open **Study templates** near the lower right of the drawing. Tap the **four-corner icon beside the favourite star** on any pattern or saved preset. This creates a box behind everything already on the canvas, including other templates.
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
node checks/worksheet.cjs
```

The v0.4.0 tests cover stroke and guide alignment, repeated and nested expansion, rotations, undo, locks, exports, saved regions, viewport changes and touch and stylus input. Gesture checks use Gesture Control 0.3.0 when supplied. The checks run the bundled React editor in an isolated browser with in-memory drawings. They substitute the Obsidian workspace, settings and element factories. No third-party editor or gesture bundle is included.

**On-device checks still needed** include Pencil pressure and palm rejection, long-drag scrolling, the spacing preview on a dense worksheet, hold timing alongside Gesture Control, two-finger navigation, snap sensitivity, split-screen placement, native clipboard images, note previews and reopening a synced drawing on another device.
