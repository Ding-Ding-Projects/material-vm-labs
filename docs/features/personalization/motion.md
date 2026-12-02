# Adjust animation and reduce motion

Use the app's motion controls to tune transitions, or activate reduced motion if movement makes the interface harder to follow.

## Try it

Compare a panel open or tab transition before and after changing motion. An operating-system reduced-motion preference takes precedence.

## Limits and verification

Verify keyboard focus and visible status text with motion reduced. Do not rely on animation alone to identify completion.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/motion.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/motion-precedence.test.mjs)

## Related articles

- [Personalize the display](README.md)
- [Schedule preference changes](scheduled-settings.md)
