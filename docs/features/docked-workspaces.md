# Arrange your workspace

Choose **New tab** to find a destination, including closed tabs. The manager opens pages and machine details in its current project workspace. The documentation reader gives each bundled article a separate reading pane. The build companion keeps **Actions**, **Phases** and **Live output** connected to one build controller. Opening or moving the log does not start a build.

## Compare two views

Open the article or panel you want to move, then choose **Arrange tabs** (the layout icon at the end of the tab strip) → **Split right** or **Split below**. Activate the adjacent group to choose the other view. The **Go to group** rows at the bottom of the same menu switch groups without dragging. The menu also changes a group's width or height, moves a tab to an adjacent group, names a tab group, pins or locks a tab, closes a group, restores closed tabs, and holds every tab and navigation command with its keyboard shortcut. At narrow widths the tabs share one display group; **Go to group** still reaches tabs from the wider arrangement.

![Two independently scrollable articles in the offline reader](../images/reader-docked-articles.png)

The reader shown here used the bundled document inventory. Across 48 combinations of two themes, three languages, four page zoom levels and widths of 360 and 1440 CSS pixels, its tab strip stayed within the viewport with controls at least 48 CSS pixels high. It displayed one group on the narrow screen and restored two on the wider screen.

## The tab strip

Tabs sit in one row, each as wide as its label, with the same icon as the navigation rail; a machine tab shows its system badge icon. The open tab is a raised pill with a coloured bar under its label (with motion turned off the bar simply appears). **New tab** (Ctrl+T) and **Arrange tabs** sit at the end of the strip. When more tabs are open than fit, the strip scrolls sideways (the mouse wheel scrolls it too), fades at the right edge, and keeps the open tab in view; it never wraps onto a second row.

Close is a small × icon. It shows on the open tab, and on another tab when you point at it or reach it with the keyboard; touch screens always show it. Screen readers hear it as "Close" and the tab's name. In a phone-width window the tabs are 44 pixels tall and the × moves into the **Arrange tabs** menu (⋮) and the long-press menu, where **Close** closes the open tab.

**Arrange tabs** is a menu button: Enter, Space or Down opens it on the first row and Up on the last, the arrow keys, Home and End move through it, a letter jumps to the next row that starts with it, and Escape closes it and returns to the button. Rows that do not apply right now stay in the menu, dimmed and marked unavailable. In bilingual mode each tab shows one label, with both languages in its tooltip.

## Preserve a draft or reading position

Closing a tab keeps its existing view available in that window. Reopen it through **New tab**. Each article keeps its own scroll position. Before a bulk layout action affects edited text, review the listed destinations and choose **Cancel** or **Keep drafts and continue**. Use the destination's own save action to keep an edit after quitting. Layout files contain geometry, destination identifiers and tab preferences. They do not serialize form fields or build commands.

**Reset layout** rearranges the currently open tabs. **Export layout** downloads a JSON file. **Import layout** accepts a bounded layout file and restores the destinations available on this surface. A file with no matching destinations or a malformed file leaves the current layout in place. Saved project, reader and website layouts have separate identities. The published articles retain direct URLs, fragments and browser Back and Forward navigation.

## Source and verification

The offline JavaScript and stylesheet come from the MIT core and material layer of [dockview-material](https://github.com/Ding-Ding-Projects/dockview-material/tree/020974734536782fcd1b5cf2d4b1d5200360e303/packages/dockview-core). The bundled licence and SHA-256 provenance live in `companion/renderer/vendor/dockview/`. The exact compiler versions and offline verification command are documented by `scripts/vendor-dockview.mjs`. Reader, build and manager checks used isolated profiles. The manager test used inert machine responses. Build-log continuity was tested with controlled progress events.
