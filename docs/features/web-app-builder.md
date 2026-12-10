# Web app builder

Build a web app by dragging elements onto a page, edit every setting of every element, and
download a clean project with its own `Dockerfile` and Compose file. It is in Tools in all three
desktop apps and on the documentation site, and runs entirely in the window: no account, no
network.

Status: **In progress**. What is done and what is not is listed at the end.

## The studio

- **Elements.** More than 60 elements in groups: ready sections (hero, feature grid, call to
  action, FAQ, pricing table, testimonial, newsletter signup), layout (section, container, stack,
  row, grid, columns, spacer, divider), text (heading, text, rich text, pull quote, code block,
  badge, callout), media (image, video, audio, icon, gallery, map link), content (card, list, table,
  stat, progress bar, timeline, steps, bar, line and pie charts), interactive (button, link, tabs,
  accordion, carousel, countdown, copy box), navigation (navigation bar, breadcrumbs, footer, back
  to top), forms (form, text input, long text, choice list, checkbox, switch, radio group, slider,
  submit) and feature widgets visitors use (pattern search with `/regex/` support, theme switch,
  reduce-motion switch, language switch, live health status, toast button). Search the list with
  the regex builder.
- **Drag and drop.** Drag an element onto the canvas or the Layers tree. An insertion line or a
  dashed outline shows where it lands: before, after or inside a container. Drag elements on the
  canvas or in Layers to move them. Pressing an element adds it after the selected one.
- **Inspector.** Select an element to edit it in nine groups: Content, Layout, Style, States
  (hover, focus, pressed, disabled), Responsive, Data, Actions, Accessibility and Advanced (layer
  name, HTML id, classes, custom CSS declarations, data attributes, lock). Every value has a reset.
- **Breakpoints.** Pick Desktop, Tablet or Phone in the toolbar. The canvas takes that width, and
  Layout and Style changes are kept for that width only; the Responsive group lists every
  override and can hide an element per width.
- **Pages, theme and data.** Several pages with their own routes, titles and search descriptions.
  Theme tokens (accent, text and page colours, corner radius, fonts) restyle the whole site.
  Collections are JSON lists or a REST address; headings, text and lists bind to them.
- **Undo and redo** cover every change, with a History list. `Ctrl+Z`, `Ctrl+Y`, `Delete`,
  `Ctrl+D` and `Alt+Up`/`Alt+Down` work on the selection, and the right-click menu has duplicate,
  move, wrap, unwrap, convert, select parent or child, lock, hide per width, copy and paste style,
  reset style, copy as HTML or JSON, move to another page and delete.
- **Preview and source.** Preview each width in light or dark (without scripts; interactive parts
  run in the built app), and read every generated file.

## The generated project

**Download the project** saves a zip with `public/` (one `index.html` per page, `assets/site.css`,
`assets/app.js`, `assets/data.js`, `404.html`), a dependency-free `server.js` that serves the pages,
answers `/healthz` and stores form submissions as JSON lines in `data/`, `package.json`,
`Dockerfile`, `compose.yaml`, `README.md` and the project file itself. Run it with
`docker compose up --build` or `node server.js` and open http://localhost:8080.

**Save the project file** writes the `.mvlweb.json` project, which **Open a project file** reads in
any of the apps or on the site, so a project moves between them unchanged.

## Versions and projects

**Save a version** keeps a save point with what changed and an optional version name. In the
desktop apps each project is also its own Git repository in the app's data folder: every save
point is a commit with that message, version names are tags, and the working tree is the generated
project. **Versions** lists every save point and compares any two, or one with the unsaved working
copy: side-by-side live previews at the width you pick that scroll together, the element changes
(added, removed, moved, content, restyled, settings, theme, pages, collections) and a line diff of
every generated file that differs. **Restore this element** brings one element back, and
**Restore** brings a whole version back as a new save point, so nothing is ever rewritten or lost.

**All projects** shows every project with a live preview of its home page that updates as you edit,
search with the regex builder, sorting, pages, versions, whether there are changes since the last
version and the last deployment. Open, rename, duplicate, export, and delete after the two-key
confirmation.

## Deploy

**Deploy** lists every target. In the desktop apps, **Web app on this computer** works: it checks
Docker, writes the project for a new version, builds the image `mvl-web-<name>:<version>`, replaces
only the container it made for this app (label `mvl.webapp`), publishes it on `127.0.0.1` at the
port you pick, and says it is live only after `/healthz` answers. Each phase streams into the log
with its time. If the new version does not become healthy, the last healthy version is started
again by itself. **Versions** lists every deployment; **Run this version** rolls back to any of
them, and **Stop it** removes the container. Form submissions live in a named volume that survives
new versions. On the site, Deploy explains that a web page cannot run Docker and points to the
download. The hosting machine, the appliance image and the Amazon targets are listed as not built.

## Safety

Text is escaped, links and images accept only web, mail, phone and site addresses, rich text keeps
a short list of formatting tags, CSS values cannot end a rule or load anything, and code embeds run
in a sandboxed frame with no scripts. The generated server sends a content security policy and
serves only files inside `public/`.

## Done and not done

- Done: the studio, every element, the inspector, breakpoints, states, pages, theme, collections,
  actions, undo and redo, the right-click menu, preview, the generated project, project files, in all
  three desktop apps and on the site. Tested in a browser and by running the generated server.
- Done: versions with compare and restore, each project a Git repository in the desktop apps, and
  the project manager with live previews.
- Done: one-click deployment to Docker on this computer with versions, health check and rollback,
  tested with a stand-in for Docker that runs the generated server.
- Not done: deployment to a hosting machine, the appliance image and the Amazon forms; a remote for the Git repositories, HTML import, reusable blocks, find and replace across pages, a workflow
  editor and the infinite colour picker in the inspector (it uses the system colour picker for now).
  The image has not been built with a real Docker here, because this computer has no Docker.
