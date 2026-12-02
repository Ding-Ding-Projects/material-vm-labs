# Material VM Labs design system

Manager, Studio, Build and the documentation reader share the [renderer styles](../../companion/renderer/shared/mvl.css). The documentation website ships the same [color, type, shape, elevation and interaction roles](../../companion/renderer/shared/m3-tokens.css) with its own reading layout. The desktop [Setup resource dictionary](../../guest-setup/App.xaml) implements the native equivalent.

## Actions and navigation

Use a filled primary action for the current task, tonal buttons for related operations and outlined buttons for secondary choices. Reserve error colors for destructive actions. Pair each container color with its matching foreground role so custom seed colors and dark mode remain legible. Use Roboto Flex for interface labels and Roboto Mono for commands and machine identifiers, with platform fallback for unsupported glyphs.

At narrow widths, translated command labels wrap and companion dialog actions flow to another line. Common native action buttons have a 48-unit minimum height and can grow with their content. In forced colors, browser-based text and icon buttons have a system-colored outline. Selected tabs and the current page receive an underline that survives removal of author colors and shadows.

## Screen references

The [screen canvases](../canvases/) document the expected composition. Check the installed Manager, Build, reader and Setup screens separately from the generated website. Inspect the selected destination, keyboard focus, translated commands, long labels and action groups at narrow widths. Record the actual theme, scale, language and motion preference with each visual comparison.
