# MuseHands Wizard — Stack

Current shipped: **v0.2.1** (GitHub release, PUBLIC repo eelzchaus/musehands-wizard) — NSIS installer + latest.yml built by GitHub Actions, in-app update staged.

Stack items are tracked as GitHub Issues labeled `stack`; this file mirrors them.
Ship only on Eli's explicit confirmation; on ship, close the issues with a version note and clear this stack.

## Stack

- #2 Portable zip only — no installer: zip is only/default download, remove NSIS from build/release/README, Actions zip-only, in-app update becomes download-new-zip (no electron-updater install). Eli Jan 2, 2027.
