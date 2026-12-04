# The soft glass look

The manager, the build app and the documentation app share one look: translucent glass panels
floating over a slowly drifting colour field. This article describes that shared layer and the
settings that change it. The design boards are in `design/canvases/10-soft-glass`.

## What you see

- **Colour field.** Behind every window, five soft colour shapes in the theme's colours drift on
  cycles of 26 to 41 seconds. In light mode the field is pale; in dark mode it is navy-black and the
  shapes glow. The field never takes clicks or keyboard focus.
- **Glass.** The navigation rail, the tab strip and every workspace panel are translucent, with a
  background blur, a one-pixel light inner edge and a soft shadow.
- **Raised glass.** Menus, sheets, dialogs, the command palette, the notification centre, setup
  cards and input fields use a more opaque glass, so text on them keeps a contrast of at least
  4.5:1. Cards inside a panel are raised glass without a second blur, so they stay crisp.
- **Shapes.** Panels have 32 px corners, cards 24 px, fields 16 px, chips 12 px and buttons are
  full pills. A pressed button squares off to 12 px with a spring and springs back.
- **Components.** Two- and three-choice pickers are connected button groups; the chosen one turns
  into a filled pill with a check. Filter chips show a check when selected. Switches carry a check
  on the handle when on. Progress bars for active stages flow through three theme colours.
- **Tabs.** Every tab is open by default. The open tab is a tonal pill with its **Close** button;
  other tabs show **Close** when you point at them or reach them with the keyboard.

## Settings that change it

| Setting | Where | Effect |
| --- | --- | --- |
| Theme | Settings → Appearance, or the command palette | System, Light or Dark. Dark uses the navy-black field. |
| Seed colour | Settings → Appearance, or the command palette (`Seed colour: …`) | Recolours the glass tints, buttons and the colour field. The default is **Lagoon** (`#0B7DA3`). Violet, Blue, Teal, Green, Amber and Rose are still available, and a colour you chose earlier is kept. **Animated rainbow** turns the whole scheme with the one rainbow speed (it rests on one violet scheme with motion off), and **Custom colour** opens the [shared colour picker](colour-picker.md) for any colour, with the whole app following live. |
| Reduce motion | Settings → Appearance | Stops the drifting field and the flowing progress. Every still frame still reads. |
| Animation editor | Settings, in the animation editor card | Turning motion off stops the field, the flow and every other animation. |

The system's reduced-motion setting is respected too. With the system's high-contrast (forced
colours) mode on, the colour field and the blur are removed and the system draws the surfaces.

## How it is built

The look lives in `companion/renderer/shared/glass.css`, loaded last in all three apps, on top of
the Material 3 tokens in `m3-tokens.css`. The Lagoon light and dark schemes were generated from the
seed with `@material/material-color-utilities`, the same way as the other presets in `schemes.js`. Any
other seed is generated on the device by `seed-scheme.js` with the same engine, vendored under
`companion/renderer/vendor/material-color-utilities/`.
Everything is plain CSS: no images, no network and no change to how any control behaves.

## Icons, the Tools window, the command palette and the menu

- **Icons.** Every icon in the three apps and on the documentation site is a Material Symbols
  Rounded symbol: outlined at rest, filled when its control is selected, current, pressed or
  pointed at. Each system has a shape badge, never a vendor logo: Windows 11 a grid, a domain
  controller a server rack, Ubuntu a terminal, Ubuntu Desktop a desktop, Debian a package and a
  runner on duty a bolt. Icons are decoration only: screen readers hear the control's own name.
- **Text-only buttons.** Buttons that were only words get the symbol their label names, in front
  of the text: in connected groups such as the running operations panel's **Top**, **Bottom** and
  **Float** every choice has an icon and the chosen one is filled, and buttons such as **Reset**,
  **Export details** or **Cancel** carry theirs. A group whose choices have no fitting symbol (the
  language picker) stays as words rather than getting guessed icons.
- **Bundled, not fetched.** The apps and the site carry a 186-icon subset of the font (about
  38 KB) in `companion/renderer/shared/fonts`, with its Apache 2.0 licence. It comes from the
  `material-symbols` npm package version 0.49.0, pinned with its SHA-256 in `dependencies.json`;
  `scripts/vendor-icon-font.py` rebuilds the same file and `tests/icons.test.mjs` checks that every
  icon the source names is in it. Nothing is downloaded when an app or a page opens.
- **Tools window.** A glass window over the colour field: an icon tile, the title, "Everything here
  runs on this device", a search field with its regex builder and a Close button. A rail lists each
  group with its icon and count; the main area is a grid of tool tiles, each a filled icon in a
  coloured shape with its name and description. Groups and the search filter the grid, and a search
  with no match says so. Choosing a tile opens the tool in the main area with a back button to the
  grid. Escape closes the window, except inside a tool, where Escape belongs to the tool.
- **Command palette.** With an empty search it shows **Quick actions** (only the ones the app
  really has: Create machine, New tab, Take a tour, Export, Tools) and **Quick toggles**: Dark
  theme, Motion, Action sounds and English and Cantonese, each a switch that applies at once. Every
  result has its own icon in a tonal tile and its working keyboard shortcut. Each page is listed
  once, even when both the rail and the workspace tab strip can open it.
- **Right-click menu.** A row of icon quick buttons for the item's most common actions (full name
  and shortcut in their tooltip and accessible name), the filter field with its regex builder,
  icon rows with shortcuts, and switch rows for real on and off settings: on a workspace tab,
  **Pin this tab** and **Lock this tab**. A workspace tab now opens this one menu, with the
  workspace's own tab commands as rows. Arrow keys, Home, End, Escape and typing to filter work as
  before; Space flips a switch row.

## Manager screens

The manager's own pages follow the boards on the Machines, Runners, receipts, media and builds,
Settings and Phone pages of the canvas. Their layout is in `companion/renderer/shared/glass-screens.css`.

- **Machines.** Each card says its state in words (Running, Idle, Runner on duty, Creating, Failed)
  and tints its badge to match. A running machine's badge breathes a ring and its address strip
  carries a light sweep. A machine being created shows flowing three-colour progress; a failed one
  shows what happened. A card's main action and its **More options** button stay together at the
  end of the action bar. A domain controller sits beside its sub machines on connector lines.
- **Machine page.** A header with the state and the actions, a jump bar (Connect, Details, Live,
  Network, Fresh builds, Runners) that scrolls to each section, and the address beside the facts.
  **Live** says plainly that processor and memory use is not available, because the command line
  does not report guest load; no chart is drawn.
- **Create a machine** rises over a blur with two-column choices, a highlighted note for the chosen
  system, a close button and a footer that stays in view. The domain controller wizard shows its
  steps in a side column (Done, Now, Later) beside the current step.
- **Runners and Receipts** sit in glass cards: the runner steps beside the runners on duty, and
  each receipt with its verdict on the right. The GitHub sign-in is a chip that states one whole
  fact with an icon: **Checking GitHub sign-in**, **Signed in to GitHub as** the login gh returned
  (just **Signed in to GitHub** when gh returns none; a login is never guessed), **Not signed in to
  GitHub** with the command to run, or **GitHub sign-in could not be checked** with gh's own reason.
  **Check GitHub sign-in** is a tonal button with an icon. The runner steps (**Repository**,
  **Machine**, **Name and labels**, **Host it**) each have an icon; a finished step shows a filled
  check, the current one is a raised pill, and a thin bar under them shows how far along you are.
  In a phone-width window the other steps show just their icon. The domain controller wizard's
  steps get the same icons, checks and bar. The Receipts toolbar has a receipt icon, the real
  count (**2 receipts**, or **1 of 2 receipts** while a search narrows the list, **Reading
  receipts** before the first read), the folder the receipts are stored in, **Runs folder** and an
  icon **Refresh receipts** button.
- **Page search** on Runners and Receipts has no separate text toggle. An icon button at the end of
  the field (**Hide search**) hides it; hidden, a round search button in the page header brings it
  back, and a chip beside it says **Search on: "..."** while a search still narrows the list.
  Pressing **/** shows and focuses it. Whether it is shown is remembered.
- **Media** is a grid of cards, one per kind of media: Windows 11 evaluation, Windows Server 2025,
  the Configuration Manager, Exchange and test golden images, and the golden image builder. Each
  card has an icon tile, a status chip (Verified, Not downloaded, Building on GitHub, Last build
  succeeded and so on), the verified file with its SHA-256 when there is one, a progress bar only
  while this app is really working on it, and its actions. Build reports and report wording sit in
  a card below. Statuses come only from the media folder, the Server ISO inspection, `mvl golden
  status` and the operations running in this app; the app never claims a golden image is on this PC.
- **Settings** has a section index beside the cards. Each entry has an icon; the section you are
  reading is a tonal pill with a filled icon that follows the scroll position, and clicking an
  entry jumps to its card. Arrow keys, Home and End move between entries, and the current one is
  announced as current. A card with nothing in it (a part that is not loaded in this build) is not
  shown or listed. The seed colours are 40 px named buttons: each says its colour name in its label
  and tooltip, the chosen one shows a check and turns into a rounded square, and **Chosen: ...**
  names it under the row. **Name and unlock credential** in School mode is a tonal button with a
  key icon and a chevron that turns when it opens. Every other card stays on the page.
- **First-run welcome.** The welcome step of the manager, the build app and the documentation app
  shows three coloured icon tiles (for example **Build**, **Build and run** and **Installer** in the
  build app) instead of numbered tiles, and the setup card is only as tall as its content, so
  **Back** and **Next** sit right under it. Progress, **Save and finish later** and skipping
  optional steps work as before.
- **Running operations.** The panel header has an icon, a running and finished count, a connected
  **Top**, **Bottom** and **Float** group with icons, and icon buttons to reset and to collapse the
  panel (collapsing is remembered). Each operation is a card with its own icon tile, where it runs,
  the elapsed time, a status chip, **Cancel**, and its output tail beside it. When the command line
  announces steps ("Step 2 of 5: ...") the card shows a segmented bar and one row per step with the
  time each took; golden image builds list each GitHub step as it finishes. An operation that does
  not report steps says so and keeps a plain progress bar; no step, count or time is made up. A
  finished operation gives a short burst when it succeeds and a shake when it fails.
- **Machine lifecycle moments.** When a create, start, stop, reset to baseline or destroy really
  succeeds, the machine's card (and its open page header) plays one short moment: a new card
  assembles inside a sweeping three-colour ring; a started machine sends power ripples from its
  badge and lights its address; a stopped machine's colour drains away; a reset badge rewinds while
  a ring runs backwards; a destroyed machine, after the two-key confirmation, cracks into coloured
  shards that fall away and the other cards glide into the gap. Nothing plays on a click alone, and
  a failure keeps its shake. A snapshot shutter is designed but the app has no snapshot action yet.
- **Phones.** At 390 px the cards drop their facts and owner chips, Create machine is a floating
  button, the jump bar and the settings index scroll sideways, and sheets fill the screen.

Motion off, Reduce motion and the system's reduced-motion setting stop the ring, the sweep, the
burst, the shake, the rising sheets and the lifecycle moments; the card simply changes state.
Renders of each screen are in `design/canvases/10-soft-glass/frames/screen-*.png`, and frames of each
lifecycle moment in `frames/lifecycle-*.png`.

## Status

The shared layer (colour field, glass surfaces, shell, menus, palette, notifications and common
components) is built in the source, and so are the manager's screens. The build app and the
documentation app screens are not rebuilt to their boards yet, and the runner assist keeps its
step-by-step flow rather than the board's three columns side by side. Checks
so far were made in headless Chrome with stubbed app data at 1440 × 1000 and 390 × 844, in light
and dark; the look has not yet been checked in the packaged Windows apps. The icons, the Tools
window, the palette's quick sections and the menu's quick buttons were checked the same way in all
three apps at 1440 × 900 and 390 × 844, light and dark (`design/canvases/10-soft-glass/frames/icons-*.png`).

Status: **In progress**.
