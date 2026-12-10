# Path drop helper

Every box where you type or choose a folder or file path has a drop helper right beside it. Drag
one folder or file from File Explorer onto the helper and the box is filled with its path. Typing
and **Browse** still work; Browse is the keyboard and screen-reader route.

Status: **In progress**. What is done and what is not is listed at the end.

## What it takes

- A folder box takes exactly one folder. A file box takes exactly one file, with the extensions it
  expects (for example `.vhdx`, `.vhd`, `.vhds` and, where an ISO is allowed, `.iso`). A box that
  names a new file takes the folder it should go in and keeps the file name.
- Several items, the wrong kind, a path that no longer exists, a wrong extension or something with
  no path on this computer are refused with the exact reason, and the box keeps its old value.
- The app reads the real path of what you dropped, and its main process confirms the path exists
  and whether it is a folder before the box changes.

## What you see

The helper shows a dashed outline with what it takes ("Drop a folder" or "Drop a file"). While you
drag over it, it lifts in the accent colour. A good drop turns it green and says the new path; a
refused drop turns it red and says why. Screen readers hear the same words, and motion follows the
motion setting.

The window-wide drop for vocabulary files steps aside while you are over a helper, and a drop on
the helper never reaches it. A drop anywhere else never changes a path.

## Where

The state root in Settings and in first-run setup, every disk and ISO box in the virtual disk
manager, and folder questions in guided forms, in all three desktop apps. A test fails if a path
box with a Browse button is added without the helper.

## Done and not done

- Done: the helper, the main-process check, every current path box, the guard test and a browser
  test of refused and accepted drops.
- Not done: a real drag from File Explorer on a Windows host.
