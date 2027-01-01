# MuseHands Wizard — Stack

Current shipped: **v0.2.0** (GitHub release, PUBLIC repo eelzchaus/musehands-wizard) — updater code + portable zip shipped; NSIS installer/latest.yml staged pending Actions workflow activation (see #1).

Stack items are tracked as GitHub Issues labeled `stack`; this file mirrors them.
Ship only on Eli's explicit confirmation; on ship, close the issues with a version note and clear this stack.

## Stack

1. [#1 In-app update: restart-and-update button syncing to newest GitHub release](https://github.com/eelzchaus/musehands-wizard/issues/1)
   - electron-updater + GitHub releases; check on launch / manual button, download, restart into new version.
   - Caveats: private repo needs auth for update feed (decide: go public / public feed / token), unsigned build → SmartScreen on update, needs NSIS installer target instead of portable zip, releases must publish latest.yml + exe + blockmap.
   - Stacked Jan 1, 2027 (Eli).
