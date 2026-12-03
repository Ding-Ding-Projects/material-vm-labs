# Arrange your workspace

Choose **New tab** to find a destination, including closed tabs. The manager opens pages and machine details in its current project workspace. The documentation reader gives each bundled article a separate reading pane. The build companion keeps **Actions**, **Phases** and **Live output** connected to one build controller. Opening or moving the log does not start a build.

## Compare two views

Open the article or panel you want to move, then choose **Arrange tabs → Split right** or **Split below**. Activate the adjacent group to choose the other view. The group selector switches groups without dragging. The same menu includes controls to change the width or height, move to an adjacent group, name a tab group and pin or lock a tab. At narrow widths the tabs share one display group. The selector still reaches tabs from the wider arrangement.

![Two independently scrollable articles in the offline reader](../images/reader-docked-articles.png)

The reader shown here used the bundled document inventory. Across 48 combinations of two themes, three languages, four page zoom levels and widths of 360 and 1440 CSS pixels, its workspace toolbar stayed within the viewport with controls at least 48 CSS pixels high. It displayed one group on the narrow screen and restored two on the wider screen.

The tab strip marks the open tab with a filled pill. Its **Close** button is always shown; on other
tabs it appears when you point at the tab or reach it with the keyboard, and on touch screens it is
always shown. **Arrange tabs** and the group selector are menu buttons that open the system menu,
so the keyboard and screen readers work as before.

## Preserve a draft or reading position

Closing a tab keeps its existing view available in that window. Reopen it through **New tab**. Each article keeps its own scroll position. Before a bulk layout action affects edited text, review the listed destinations and choose **Cancel** or **Keep drafts and continue**. Use the destination's own save action to keep an edit after quitting. Layout files contain geometry, destination identifiers and tab preferences. They do not serialize form fields or build commands.

**Reset layout** rearranges the currently open tabs. **Export layout** downloads a JSON file. **Import layout** accepts a bounded layout file and restores the destinations available on this surface. A file with no matching destinations or a malformed file leaves the current layout in place. Saved project, reader and website layouts have separate identities. The published articles retain direct URLs, fragments and browser Back and Forward navigation.

## Source and verification

The offline JavaScript and stylesheet come from the MIT core and material layer of [dockview-material](https://github.com/Ding-Ding-Projects/dockview-material/tree/020974734536782fcd1b5cf2d4b1d5200360e303/packages/dockview-core). The bundled licence and SHA-256 provenance live in `companion/renderer/vendor/dockview/`. The exact compiler versions and offline verification command are documented by `scripts/vendor-dockview.mjs`. Reader, build and manager checks used isolated profiles. The manager test used inert machine responses. Build-log continuity was tested with controlled progress events.
