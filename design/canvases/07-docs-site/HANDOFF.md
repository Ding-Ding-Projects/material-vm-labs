# documentation site canvas: documentation site redesign

Design canvas for the redesigned public documentation website (GitHub Pages) of Material VM Labs. The DomainLab, Roles, Catalog, Encryption, KeySafety, Downloads and Reliability boards are compiled into real site pages by `scripts/site-boards.mjs`, with each Tweak state as a switch on the page. The Home, HomeSections, Guides and phone boards are design only; the compiled pages have their own narrow layout.

## Pages and boards

### Front door (`home`)

#### Home: hero and what is new (`Home.dc.html`, 1440 x 2340)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `satellite` (boolean, default true).
- Dramatic motion: Drifting accent backdrop and fading grid, the manager window sliding in, tree connectors drawing, dc-1 status rolling Promoting, Self-checking, Ready, the verified card springing in and its checks ticking.
- Normal motion: Staggered entrance of copy, stats and tiles; tile lift on hover; button press morph; focus rings.
- Sticky note: Shows: the front door. Hero copy and download buttons on the left; the manager window bleeds off the right edge showing dc-1 (corp.lab.test) with two joined Windows 11 machines; a verified card straddles its edge (DNS, SYSVOL, NETLOGON, 20.5 minutes). Then four honest stats and six feature tiles, each with its proof badge. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. satellite hides the verified card. The chevron on dc-1 collapses the tree; the moon button switches theme. Stands for: the real site home page. Dramatic motion: drifting accent backdrop, the window sliding in, connector lines drawing, the status rolling Promoting, Self-checking, Ready, checks ticking. Not built yet: draft only; nothing here is on the live site.

#### Home: steps, command builder, FAQ and download (`HomeSections.dc.html`, 1440 x 3890)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `faqOpen` (boolean, default false).
- Dramatic motion: Step line filling and numbered discs popping in order; download band glow drifting.
- Normal motion: Command text swapping in place on each change; FAQ chevron rotation and answer rise; caret blink; hover and press states.
- Sticky note: Shows: the rest of the home page, modernized. Three steps with a progress line that fills, the command builder (now with a Domain controller option), the PC versus lab machine comparison, the FAQ (two new questions: the golden image key and Wi-Fi drops) and the download band. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. faqOpen opens every answer. Pick a system, user and network in the builder and watch the command change in place; open and close FAQ items. Stands for: the existing home sections. Not built yet: draft; the builder only shows example commands and runs nothing.

### Windows domain lab (`domain`)

#### Domain lab: wizard, tree and users (`DomainLab.dc.html`, 1440 x 1980)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `promoted` (boolean, default false).
- Dramatic motion: Domain name typing in, derived values rising after it, timeline rail filling, finished steps popping, the current step pulsing a ring.
- Normal motion: Tree connectors drawing in the promoted state; table row hover; entrance reveals.
- Sticky note: Shows: the domain lab page. Left: the Create a domain controller wizard with corp.lab.test typing in and the short name, computer name and address (198.51.100.10, a documentation address) worked out. Right: the six things the app does, with a rail that fills. Below: the machine tree and the users table, each with its proof badge. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. promoted swaps the wizard for the finished tree and ticks every step. Stands for: a domain controller proven 2026-11-30 in 20.5 minutes, sub machines joined in 13 minutes, users proven from the command line and listed in the app. Not built yet: draft page; the wizard picture is an illustration.

#### One-click roles (`Roles.dc.html`, 1440 x 1740)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `failure` (boolean, default false).
- Dramatic motion: Progress ring sweeping to 7 of 7; finished phases popping in order.
- Normal motion: Card entrances; failure box rising in the failure state.
- Sticky note: Shows: one-click roles. The Configuration Manager card has a progress ring (7 of 7) and its real phases. Exchange is marked Built, not yet run; the client on sub machines is marked Not yet proven. Four cards explain the temporary adapter, verified sources, nothing on this PC and Wi-Fi drops. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. failure shows how a failed step would look, clearly labelled as an example. Stands for: the site install that finished on 2026-12-01 through the app. Not built yet: the page itself; the role is not claimed done.

### Software Center catalog (`catalog`)

#### Software Center catalog (`Catalog.dc.html`, 1440 x 2270)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `mismatch` (boolean, default false), `many` (boolean, default false).
- Dramatic motion: Light pulses running along the five-step wire; nodes popping in order.
- Normal motion: App tiles staggering in; tile lift on hover.
- Sticky note: Shows: the Software Center catalog. A five-step flow (App Store catalog, latest release, SHA-256 must match, an application, Software Center) with light running along the wire, then a Software Center window bleeding off the right with app tiles. App names are deliberately placeholder bars, not invented products. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. mismatch marks one installer as not offered because its SHA-256 did not match; many shows twelve tiles instead of eight. Stands for: the one-click catalog role. Not built yet: the catalog is built but has not been run; uninstall from Software Center is not supported yet.

### Encrypted golden images (`images`)

#### Encrypted golden images: the flow (`Encryption.dc.html`, 1440 x 1620)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `tampered` (boolean, default false).
- Dramatic motion: Backdrop glow drifting; public key chip flying from the PC to the runner; image splitting into parts; locks snapping on; ciphertext landing in the registry.
- Normal motion: Command card entrances.
- Sticky note: Shows: how encrypted golden images work, in three zones: your PC (key pair, private key sealed with DPAPI), the GitHub runner (image split into 1 GiB parts, each locked with AES-256-GCM) and the Container Registry (ciphertext only), then the download coming back. The public key flies from the PC to the runner. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. tampered changes part 3 and shows the download being refused. Stands for: mvl golden setup, build and download. Proven: the encryption format and key by automated tests. Not built yet: a small test image was built, downloaded and opened; the full image is not built yet.

#### Golden images: what stays where (`KeySafety.dc.html`, 1440 x 1330)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `hashCheck` (boolean, default true).
- Dramatic motion: None beyond entrances; the content is reassurance, so motion stays quiet.
- Normal motion: Switch thumb spring; item entrances.
- Sticky note: Shows: what stays on your PC (private key, decrypted image) and what is on GitHub (the public key as a repository secret, ciphertext parts and logs), the Check download hashes switch, and what happens if you lose the PC. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. hashCheck sets the switch; you can also flip the switch on the board. Off skips the SHA-256 checks but authenticated decryption stays on. Stands for: the real setting, on by default. Not built yet: draft page; the switch here changes only the picture.

### Downloads and reliability (`downloads`)

#### Downloads that survive Wi-Fi drops (`Downloads.dc.html`, 1440 x 1240)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `offline` (boolean, default false), `error` (boolean, default false).
- Dramatic motion: Online: progress shimmer and a signal ring. Offline: the Wi-Fi icon pulsing while the kept bytes hold still. A highlight walks the five-step strip.
- Normal motion: Entrance reveals.
- Sticky note: Shows: a download card (labelled Illustration) and a five-step strip: downloading, connection lost, waiting with no time limit, back online, checked. A highlight walks along the strip. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. offline shows the waiting state with the kept bytes; error shows the one kind of stop, a SHA-256 that does not match. Stands for: every download (Windows media, Linux images, role installers, the catalog) waiting and resuming. No sizes or percentages are shown on purpose. Not built yet: draft page.

#### How a stall is detected (`Reliability.dc.html`, 1440 x 1500)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `stalled` (boolean, default true).
- Dramatic motion: Speed line drawing in against the 1 KB/s threshold; the stall band rising after it.
- Normal motion: Card entrances.
- Sticky note: Shows: why downloads are judged by speed, not by a clock. A speed chart (labelled illustration, not measured data) draws in against a 1 KB/s line; a highlighted band marks under 1 KB/s for two minutes. Three cards: waits, resumes, stops only on a real error. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. stalled off shows a slow download that never counts as a stall. Stands for: the stall rule in the download code. Not built yet: draft page.

### Guides (`guides`)

#### Guides: task-led reader (`Guides.dc.html`, 1440 x 1740)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `regex` (boolean, default false).
- Dramatic motion: None; a reader should be calm.
- Normal motion: Step completion pop and progress bar growth; regex builder rise; step hover nudge.
- Sticky note: Shows: the guides reader organized by task (Start here, Build a domain lab, Golden images, Reference), a search bar with its regex builder next to it, the Create a domain controller guide with clickable steps that track your progress, a callout, the commands and an on-this-page list. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. regex opens the regex builder (also the .* button). Type in the search; click steps to mark them done. Stands for: the docs reader, led by tasks instead of file names. Not built yet: progress is not saved; the builder chips are not wired.

### Phone (`phone`)

#### Home on a phone (`HomePhone.dc.html`, 390 x 3190)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false).
- Dramatic motion: Drifting backdrop; peek window rising; tree connectors drawing.
- Normal motion: Entrances; menu sheet rise.
- Sticky note: Shows: the home page at 390 px. Hero, stacked full-width buttons, a cropped manager window with the domain tree, stats in two columns, all six feature cards with their badges, and the download band. Nothing from the desktop page is dropped; the site menu opens as a sheet. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. Open the menu button in the top bar. Not built yet: draft.

#### Domain lab and roles on a phone (`DomainPhone.dc.html`, 390 x 2640)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `promoted` (boolean, default false).
- Dramatic motion: Domain name typing; steps popping; current step pulsing.
- Normal motion: Connectors drawing; entrances.
- Sticky note: Shows: the domain lab and roles at 390 px: the wizard field typing corp.lab.test, the six steps, the machine tree, and the three role cards with the same honest badges as the desktop. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. promoted ticks every step. Not built yet: draft.

#### Golden images and downloads on a phone (`ImagesPhone.dc.html`, 390 x 1660)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `tampered` (boolean, default false), `offline` (boolean, default false).
- Dramatic motion: Chain links pulsing; locked parts popping in; download shimmer or offline pulse.
- Normal motion: Entrances.
- Sticky note: Shows: the encryption flow as a vertical chain (PC, runner, registry, back to the PC) and the Wi-Fi download card at 390 px. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. tampered refuses a changed part; offline shows the waiting download. Not built yet: draft.

#### Guides on a phone (`GuidesPhone.dc.html`, 390 x 1720)

- Tweaks: `accent` (color, default #6750a4), `motion` (boolean, default true), `dark` (boolean, default false), `regex` (boolean, default false).
- Dramatic motion: None.
- Normal motion: Step pop, progress growth, contents and regex panels rising.
- Sticky note: Shows: the guides reader at 390 px: search with the regex builder button beside it, a contents button that opens the task list, and the steps with progress. Try: Tweaks on every board: accent (seed colour), motion (off stills every animation and transition) and dark. regex opens the builder. Tap Contents; tap steps. Not built yet: draft; progress is not saved.

## Shared rules applied

- Every page is declared in `canvas.json` and starts with its own `title1` note at y -260; every board and note carries its `page`.
- Every board shares the same lever names and defaults: `accent` (#6750A4), `motion` (true) and `dark` (false). The accent re-tints primary, containers and the backdrop through `color-mix`; `motion` off adds `.still`, which removes every animation and transition; `prefers-reduced-motion` does the same. Each resting frame is the finished state (status Ready, ring at 6 of 7, all checks ticked, parts in the registry), so the still frame reads on its own.
- Every board has its own teal sticky note 40 px to its right on the same page, clear of the next board (desktop boards step 1900 px, phone boards 820 px).
- Desktop boards are 1440 px wide, phone boards 390 px. Heights were measured in a local stand-in renderer (fallback fonts, every Tweak state including FAQ open, regex open, promoted and failure) with about 40 px of slack, and the footer grows to fill any remainder so no empty band appears mid-page.
- Proof states use one badge vocabulary: Proven (green), In progress / final checks (amber), Built, not yet run (neutral), Not yet proven (outline), and an Every download info badge for the download behaviour, which has no separate proof claim.
- Public text only: plain English, no personal names (accounts are user01, user02, helpdesk), no emails, the only address is the documentation address 198.51.100.10, no user paths. App names in the Software Center board are placeholder bars so no product names are invented; the download card shows no sizes or percentages; the speed chart is labelled as an illustration.
- Fonts load from the same `/_blob/` hashes as the existing canvases; tokens are copied byte for byte from `06-domain-lab`; no external scripts, stylesheets or images.

## Stageshow

- Gold example started from: `hero-demo` (corner bleed hero beside copy, one satellite straddling the window edge, a status that changes on its own pill) for the Home hero, with `static-card` restraint (real words only on the subject, bars elsewhere) for the Software Center window and phone peek. Framing rules used: one hero object and one satellite, crop only filler, satellite covers filler not content, real words kept inside the crop (the phone peek window was padded so its Ready pills are not cut).
- References read: `SKILL.md`, `references/craft.md`, `references/framing.md`.
- Rules that did not apply: the React kit (`Stage`, `Act`, `Window`, `Roll`) and `film.mjs` rehearsal gates, because the canvas boards are vanilla `.dc.html` with CSS motion and no build step; the cursor and story-beat choreography, because these are documentation pages, not product demos; "no real headings" in faux UI, because these boards are the real site and need a proper heading outline (the faux manager and Software Center windows use plain divs); the compact 358 px redesign rule is covered by the separate 390 px phone boards instead.

## Not done

- The boards were checked in a stand-in renderer, not in the real canvas tool, so the real Roboto Flex metrics may shift text slightly; a look in the canvas is still needed.
- Home, HomeSections and Guides are not on the site yet; on those boards there is no live search or saved progress and the regex builder chips are not functional.
