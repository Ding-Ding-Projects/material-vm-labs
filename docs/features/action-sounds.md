# Action sounds

Short sounds for meaningful actions and their real outcomes, with a Settings switch that turns them
off. Sound is always extra: every result is also shown on screen and announced to screen readers.

Status: **In progress**. Not yet heard in a packaged build on Windows.

## Settings

**Settings → Notifications and sounds** in each of the three desktop apps has:

- **Action sounds**: on or off. It applies at once and is kept after a restart.
- **Sound volume**: 0 to 100. At 0 nothing plays.
- **Try the sounds**: plays each cue once, so you can set the volume.

The command palette (`Ctrl+Shift+F`) also has the Action sounds switch. While the low-stimulation
focus mode is on, no cue plays.

## Which action makes which sound

| Cue | When | Sound |
| --- | --- | --- |
| success | A notification of a finished task; a web app deployment is live | three rising notes |
| error | A notification of a failed task; a web app deployment did not go live | two falling notes |
| info | Any other notification | one note |
| confirm | Both keys turned and the slider finished; a path dropped into a path box | a quick rising pair |
| refused | A dropped item was refused by a path box | one low note |
| copy | Copy from a right-click menu | one short high note |
| save | A web app builder version saved | a short rising pair |
| undo | Undo in the web app builder | a short falling pair |

Every cue is synthesized on the device with the Web Audio API (sine and triangle tones, under a
third of a second); no audio files are bundled or downloaded. Success plays only after the action
has really succeeded.

## Behaviour

- One shared playback path (`MVLNotify.cue`) serves every cue, so the switch, the volume and focus
  mode apply to all of them.
- The same cue repeated within 120 ms plays once, so quick repeats never pile up.
- When there is no audio device or the platform refuses to play, nothing is heard and the action
  carries on unchanged.
- Host audio settings are never changed.

## How it was checked

`tests/action-sounds.test.mjs` runs the page script in a browser with a recording stand-in for Web
Audio: the cue map, playing, an immediate repeat, volume 0 and 100, the switch applying at once and
after a reload, focus mode and an unavailable device; it also checks that confirm, copy, refused
drops, save, undo and deploy results call the shared path. Not checked by ear in a packaged build.
