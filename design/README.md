# Design sources

The editable boards and their reference images live in this directory. Start with the collection for the workflow being changed.

| Workflow | Design source |
| --- | --- |
| Original manager, command line, guest setup and documentation | [Original canvas](canvases/01-material-vm-labs/canvas.json) |
| Expressive manager and companion workflows | [Expressive canvas](canvases/02-material-vm-labs-expressive/canvas.json) and [handoff](canvases/02-material-vm-labs-expressive/HANDOFF.md) |
| Individual tools | [Tool collections](canvases/03-tools/) |
| Calm manager and machine cards | [Manager canvas](canvases/04-manager-calm/canvas.json) and [handoff](canvases/04-manager-calm/HANDOFF.md) |
| Domain controller setup | [Setup canvas](canvases/05-domain-controller/canvas.json) and [handoff](canvases/05-domain-controller/HANDOFF.md) |
| Domain tree, users, roles and progress | [Domain lab canvas](canvases/06-domain-lab/canvas.json) |

The source snapshot at `f82c09787201c1207cf848c3938f57f4e756b8db` contains 96 HTML boards, eight canvas indexes, six tool fragments and 98 PNG files. Use the history of an individual file to trace its revisions. A board describes intended behavior. Runtime verification requires separate evidence from the built product.

Run `node --test tests/design-sources.test.mjs` after moving or adding a board. Each board belongs to exactly one canvas or fragment. Full indexes resolve board paths from their own directory. Tool fragments resolve paths from the canvases directory.
