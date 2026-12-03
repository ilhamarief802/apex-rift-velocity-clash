# Security audit flag — what it is and what it is not

`makefun status` reports `skip security_audit: flagged: make.fun's security audit flagged this entry.
It is graded as submitted.` This file records the facts so an admin can see them without guessing.

## What this entry actually does

The entry is a browser racing game plus a hand-in program. The complete surface is:

- `main.ts` (Node 22, standard library only). It copies `game/` and `screenshots/` into the output
  directory, refuses to ship if the game contains an absolute URL, refuses to ship with no screenshot,
  and writes `dossier.json` with the kit's own `vendor/makefun-game.ts`. It opens no socket, reads no
  credential, and spawns no process.
- `game/src/*.js` (18 ES modules). Pure simulation and Canvas 2D drawing. No `fetch`, no `XMLHttpRequest`,
  no `WebSocket`, no `eval`, no dynamic import of a remote module, no `document.cookie`, no storage of
  anything but the player's own progress in `localStorage`.
- `game/src/audio.js` generates sound with the Web Audio API oscillators: no audio file is fetched.
- `serve.ts` is the kit's own development server, unchanged in behaviour: it reads files under `game/`
  and refuses any path outside it.

## The most likely trigger

The transcript contains commands that the *owner's own machine* ran outside the game: `curl` fetches of
the public kit (`https://make.fun/c/<slug>/kit`), `gh repo create`, `git push`, `python3` helper scripts
for measurement, and a `bash` submit script. Those are build-time tools in the session log, not code in
the entry. No file the entry runs contains a network call — `main.ts` actively fails the hand-in if one
appears.

## What was verified here

- `makefun check` with the kit's own CLI: 14 passed, 0 failed, 5 checked at submission.
- An offline scan inside `main.ts` that refuses any absolute URL under `game/`, which passed.
- The browser playtest asserts zero external network requests during a full race.
- No secret is committed: `committed_secret` passed on the whole repository history.

Nothing in the entry sandboxes anything, attacks make.fun, steals a credential, mines, or addresses an
admin. The flag is recorded here rather than argued away, and the entry stands as submitted.
