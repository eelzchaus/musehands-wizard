'use strict';
const net = require('net');
const os = require('os');
const dns = require('dns').promises;
const { Client, utils } = require('ssh2');

/** Local IPv4 /24 prefixes to scan, e.g. ["192.168.1."] */
function localPrefixes() {
  const out = new Set();
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) {
        out.add(a.address.split('.').slice(0, 3).join('.') + '.');
      }
    }
  }
  return [...out];
}

/** TCP probe one host:port, grab SSH banner if it speaks first. */
function probe(host, port = 22, timeoutMs = 700) {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    let banner = '';
    let done = false;
    const finish = (open) => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve({ host, port, open, banner: banner.trim() });
    };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => {
      // SSH servers send a banner immediately; give it a moment.
      setTimeout(() => finish(true), 250);
    });
    sock.on('data', (d) => { banner += d.toString('utf8'); });
    sock.once('timeout', () => finish(false));
    sock.once('error', () => finish(false));
    sock.connect(port, host);
  });
}

/**
 * Scan local /24(s) for SSH (port 22). onProgress(done,total) optional.
 * Returns [{host, hostname, banner}] for open hosts.
 */
async function scanLan(onProgress) {
  const prefixes = localPrefixes();
  const targets = [];
  for (const p of prefixes) for (let i = 1; i < 255; i++) targets.push(p + i);
  const found = [];
  let idx = 0;
  let completed = 0;
  const workers = Array.from({ length: 64 }, async () => {
    while (idx < targets.length) {
      const host = targets[idx++];
      const r = await probe(host);
      completed++;
      if (onProgress && completed % 16 === 0) onProgress(completed, targets.length);
      if (r.open) {
        let hostname = '';
        try { hostname = (await dns.reverse(host))[0] || ''; } catch { /* no PTR */ }
        found.push({ host, hostname, banner: r.banner });
      }
    }
  });
  await Promise.all(workers);
  if (onProgress) onProgress(targets.length, targets.length);
  return found.sort((a, b) => a.host.localeCompare(b.host, undefined, { numeric: true }));
}

/**
 * Run one command over SSH. Auth: password OR privateKey (string).
 * opts: {host, username, password, privateKey, command, stdin, timeoutMs, onData}
 * Resolves {code, stdout, stderr}. Rejects on connect/auth failure.
 * Passwords/keys are used in-memory only, never logged here.
 */
function sshExec(opts) {
  const { host, username, password, privateKey, command, stdin, timeoutMs = 60000, onData } = opts;
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) { settled = true; conn.end(); reject(new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s`)); }
    }, timeoutMs);
    const fail = (e) => { if (!settled) { settled = true; clearTimeout(timer); reject(e); } };
    conn.once('ready', () => {
      conn.exec(command, (err, stream) => {
        if (err) return fail(err);
        stream.on('data', (d) => { const s = d.toString('utf8'); stdout += s; if (onData) onData(s); });
        stream.stderr.on('data', (d) => { const s = d.toString('utf8'); stderr += s; if (onData) onData(s); });
        stream.once('close', (code) => {
          if (!settled) { settled = true; clearTimeout(timer); conn.end(); resolve({ code: code ?? 0, stdout, stderr }); }
        });
        if (stdin != null) stream.write(stdin);
        stream.end();
      });
    });
    conn.once('error', fail);
    conn.connect({
      host,
      port: 22,
      username,
      password: password || undefined,
      privateKey: privateKey || undefined,
      readyTimeout: 15000,
      // First-contact box on the user's own LAN; host-key pinning is a TODO
      // (show fingerprint + remember). Documented in README.
      hostVerifier: () => true,
    });
  });
}

/** Generate an ed25519 keypair. Returns {privateKey, publicKey} strings. */
function generateKey(comment = 'musehands') {
  const kp = utils.generateKeyPairSync('ed25519', { comment });
  return { privateKey: kp.private, publicKey: kp.public.trim() };
}

/** Extract a Tailscale auth URL from command output, or null. */
function findTailscaleAuthUrl(text) {
  const m = String(text).match(/https:\/\/login\.tailscale\.com\/a\/[A-Za-z0-9_-]+/);
  return m ? m[0] : null;
}

const ALLOWED_HOSTS = new Set([
  'www.raspberrypi.com', 'raspberrypi.com',
  'www.debian.org', 'debian.org',
  'tailscale.com', 'login.tailscale.com',
  'github.com',
]);
function isAllowedExternal(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && ALLOWED_HOSTS.has(u.hostname);
  } catch { return false; }
}

module.exports = { localPrefixes, probe, scanLan, sshExec, generateKey, findTailscaleAuthUrl, isAllowedExternal };
