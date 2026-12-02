# Configure spoken narration

Use the narration controls to choose a voice and adjust its rate or pitch. Test the voice on a harmless status message.

## Try it

Check that spoken announcements defer to assistive technology when screen-reader support is detected. The written status remains usable when there is no voice.

## Limits and verification

Available voices depend on the host. Avoid testing narration with sensitive data or revealing system messages in a shared room.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/narrator.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/narration-accessibility.test.cjs)

## Related articles

- [Personalize the display](README.md)
- [Change the name shown in the app](app-display-name.md)
