# Minecraft whitelist self-approval

Visitors who are not on a Java server's whitelist get a one-time code when the server refuses them, and approve themselves on a page the server owner shares.

Status: **In progress**. Not available in the apps yet.

## What it does

The main-process module `companion/src/shared/minecraft-whitelist-approval.js` holds the whole
approval flow:

- **Per-server settings.** Self-approval is off until the operator turns it on for one server, with
  codes lasting 2 to 30 minutes (10 by default). Turning it off cancels every outstanding code.
- **A real refused join starts it.** The server's own log line for a refused join gives the exact
  player profile. Only a line with a verified profile id gets a code; a chat message cannot fake one.
- **One-time codes.** Eight characters without look-alike letters, made by the app, bound to that
  server and that profile, kept only as a keyed hash and never written to history or logs. One live
  code per player, at most one new code a minute per player and 60 an hour per server.
- **The disconnect message** shows the code and when it expires, and is refused if it would contain
  any link or address.
- **Redeeming.** The visitor types only the code; they cannot choose the server or the player.
  Guessing is limited to five tries per visitor in ten minutes, and a page that sees 50 wrong codes
  rests for ten minutes. A code is used up before anything else happens, so two requests with the
  same code cannot both succeed. Banned players, operators, reserved names and a name already
  listed under another profile are refused with the same plain answer as a wrong code.
- **Native whitelist.** Only that profile is written to `whitelist.json`, the running server is asked
  to reload it, and the file is read back before the visitor is told "approved".
- **The approval page** is a small bilingual form served only at `/join/<page id>`. It listens on
  127.0.0.1 unless the caller explicitly chooses to expose it, sends a strict Content Security
  Policy, and has no operator controls, console or player directory.

## Status and what is left

Showing the code to the visitor is the missing piece. Vanilla Java sends a fixed, translated
whitelist message, and Paper or Spigot allow only one static text, so a per-player code needs a
server plugin that this project does not ship yet. Until it does, the Players tab says that visitor
self-approval is not available and why, and operators add players by hand. Bedrock and servers with
`online-mode=false` are not offered self-approval, because their identities cannot be verified the
same way.

Not built yet: the operator controls in the app, wiring the server log to code issuing, the plugin,
and an optional tunnel. Verified only by unit tests against temporary folders (`node --test
tests/minecraft-whitelist-approval.test.mjs`): no real server, reconnect or restart has been tried.

## Suggested articles

- [Manage a Minecraft server from the desktop studio](minecraft-server-studio.md)
- [Remote access and networking](remote-access-and-networking.md)
- [All features and their status](README.md)
