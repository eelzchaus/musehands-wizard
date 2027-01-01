# MuseHands Setup (Windows wizard)

A guided Windows app that walks you through [Give your Muse Hands](https://github.com/eelzchaus/musehands):
put an always-on Linux box (Raspberry Pi or used thin client) on your home
network, join it to Tailscale, and give Muse SSH access — no port forwarding.

![Muse with robotic muscle arms surfing a Raspberry Pi](assets/muse-surfing-pi.png)

![Wizard welcome screen](docs/screenshot.png)

## What the wizard does

1. **Welcome / Hardware** — Pi 4/5 vs used thin client, what to buy.
2. **Flash OS** — links Raspberry Pi Imager / Debian netinst, exact settings
   (hostname `musehands`, user `muse`, SSH enabled).
3. **Find your box** — scans your LAN for SSH (port 22), lists what it finds,
   or type an IP/hostname manually.
4. **SSH + key** — test password login, generate an ed25519 keypair, install
   the public half into `~/.ssh/authorized_keys`, prove key login, save the
   private key where you choose.
5. **Tailscale** — installs Tailscale on the box over SSH (official install
   script), runs `tailscale up`, surfaces the browser approval link, reads
   back the tailnet name/IP.
6. **Done** — copy-paste handoff prompt for Muse + first-prompt ideas.

You approve each step; nothing installs on the box without a click.
Passwords and keys live in app memory only — never written to disk by the
app except the private key file you explicitly save.

## Run it (dev)

Requires Node 20+.

```powershell
npm install
npm start
```

## Build the Windows app

On Windows:

```powershell
npm install
npm run dist:win
```

Produces `dist/` with an NSIS installer and a portable zip.

From Linux, `npm run dist:win:zip` cross-builds the portable zip
(`signAndEditExecutable` is off, so no Wine needed; the exe is unsigned —
Windows SmartScreen will warn on first run). The NSIS installer needs
Windows or Wine; use the GitHub Actions workflow in
`docs/github-actions-build-windows.yml` (copy it to
`.github/workflows/build-windows.yml` to enable — see the note in that file)
to build both on a `windows-latest` runner.

## Stack

Electron + vanilla JS renderer, `ssh2` for SSH, Node `net` for the LAN scan.
No build step for the UI; `src/lib.js` holds the testable logic
(`npm test`).

## Known limits / TODO

- **Host-key verification:** first-contact SSH accepts the box's host key
  without fingerprint confirmation (it's your own LAN, minutes after you
  flashed it). Pinning + fingerprint display is a TODO before public release.
- **Unsigned exe:** no code-signing certificate yet; SmartScreen warning is
  expected. Signing is a release-process step, not a code change.
- The wizard assumes the initial user has sudo (true for Pi OS / Debian
  first user) for `tailscale up`.
- LAN scan covers the local /24(s); boxes on another subnet/VLAN need the
  manual address field.
- Muse still needs the private key + tailnet access handed over in chat —
  the wizard prepares both, it can't inject them into Muse for you.

## Updates

Installed (NSIS) builds check GitHub Releases on launch and from the
**Check for updates** button in the sidebar; when a new version is
downloaded, **Restart & update** installs it. Portable zip builds cannot
self-update — install the NSIS build once to get in-app updates.

Releases are built by GitHub Actions (`windows-latest`,
`.github/workflows/build-windows.yml`) on `v*` tags, publishing the NSIS
installer, `latest.yml`, blockmap, and portable zip. The installer is
unsigned, so Windows SmartScreen will warn (More info → Run anyway).
