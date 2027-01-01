'use strict';
/* MuseHands Setup wizard — renderer. State lives in memory only;
   passwords/keys are never persisted by this app. */
const $ = (sel, el = document) => el.querySelector(sel);

const state = {
  step: 0,
  hardware: 'pi',          // 'pi' | 'pc'
  host: '',                // LAN IP or hostname of the box
  username: 'muse',
  password: '',
  keyPair: null,           // {privateKey, publicKey}
  keySavedPath: '',
  sshVerified: false,
  tailscaleIp: '',
  tailscaleName: '',
  log: '',
};

const STEPS = ['Welcome', 'Hardware', 'Flash OS', 'Find your box', 'SSH + key', 'Tailscale', 'Done'];
let sshSeq = 0;
const sshListeners = new Map();
window.wizard.onSshOutput(({ id, chunk }) => {
  const fn = sshListeners.get(id);
  if (fn) fn(chunk);
});

async function ssh({ command, stdin, timeoutMs, useKey, onChunk }) {
  const id = ++sshSeq;
  if (onChunk) sshListeners.set(id, onChunk);
  try {
    return await window.wizard.sshExec({
      id,
      host: state.host,
      username: state.username,
      password: useKey ? undefined : state.password,
      privateKey: useKey && state.keyPair ? state.keyPair.privateKey : undefined,
      command, stdin, timeoutMs,
    });
  } finally {
    sshListeners.delete(id);
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderSidebar() {
  $('#steps').innerHTML = STEPS.map((name, i) => {
    const cls = i === state.step ? 'active' : i < state.step ? 'done' : '';
    const mark = i < state.step ? '✓' : i + 1;
    return `<li class="${cls}"><span class="n">${mark}</span>${name}</li>`;
  }).join('');
}

function nav({ back = true, nextLabel = 'Continue ›', nextId = 'next', nextDisabled = false } = {}) {
  return `<div class="nav">
    ${back ? '<button class="btn-back" id="back">Back</button>' : '<span></span>'}
    <button class="btn-primary" id="${nextId}" ${nextDisabled ? 'disabled' : ''}>${nextLabel}</button>
  </div>`;
}

function bindNav(onNext) {
  const back = $('#back');
  if (back) back.onclick = () => { state.step--; render(); };
  const next = $('#next');
  if (next && onNext) next.onclick = onNext;
}

function term(id = 'term') { return `<div class="term" id="${id}"></div>`; }
function logTo(id, text) {
  const el = document.getElementById(id);
  if (el) { el.textContent += text; el.scrollTop = el.scrollHeight; }
}
function setStatus(id, msg, cls = '') {
  const el = document.getElementById(id);
  if (el) { el.textContent = msg; el.className = 'status ' + cls; }
}

/* ---------------- screens ---------------- */

function screenWelcome() {
  return `
    <h1>Give your Muse Hands</h1>
    <p class="sub welcome-sub">A little Linux box at home, reached privately over Tailscale. Muse gets hands in your network — you prompt, it builds.</p>
    <figure class="setupfig">
      <img class="setup-diagram" src="../assets/setup-diagram.png" alt="The basic setup: you prompt Muse in the cloud, Muse SSHes over Tailscale to a Linux box in your home, which reaches your home devices. No port forwarding.">
    </figure>
    <ul class="checks welcome-checks">
      <li>~20 minutes, mostly waiting</li>
      <li>A Pi or used thin client (~$60–140)</li>
      <li>No port forwarding</li>
    </ul>
    <div class="callout welcome-callout">You'll approve each step. Nothing installs on your box without you clicking it, and your password stays in this app's memory only — never saved, never sent anywhere except your own box.</div>
    ${nav({ back: false, nextLabel: "Let's go ›" })}`;
}

function screenHardware() {
  const card = (id, big, title, body) => `
    <div class="card ${state.hardware === id ? 'selected' : ''}" data-hw="${id}">
      <div class="big">${big}</div><h3>${title}</h3><p>${body}</p>
    </div>`;
  return `
    <h1>Choose your hardware</h1>
    <p class="sub">Either works. The Pi is smallest; a used thin client is often cheaper and faster.</p>
    <div class="cards">
      ${card('pi', 'Pi', 'Raspberry Pi 4 / 5', 'microSD card, USB-C power, Ethernet or Wi-Fi. The classic.')}
      ${card('pc', 'PC', 'Used thin client', 'HP EliteDesk Mini, t640, Wyse 5070… SSD inside, more grunt.')}
    </div>
    <p class="small">Shopping tip: 8 GB RAM + any SSD is plenty. Avoid models with no storage or a locked BIOS. Check the power adapter is included.</p>
    ${nav()}`;
}

function screenFlash() {
  const pi = state.hardware === 'pi';
  return `
    <h1>Flash the OS, then boot</h1>
    <p class="sub">${pi
      ? 'Raspberry Pi Imager writes the card and pre-sets hostname, user and SSH — no monitor needed on the Pi.'
      : 'Install Debian from a USB stick (netinst). Tick the SSH server task during install.'}</p>
    <ul class="checks">
      <li><a class="link" data-ext="${pi ? 'https://www.raspberrypi.com/software/' : 'https://www.debian.org/distrib/netinst'}">Download ${pi ? 'Raspberry Pi Imager' : 'Debian netinst'}</a></li>
      <li>Pick: ${pi ? 'Raspberry Pi OS Lite (64-bit)' : 'Debian, SSH server task ticked'}</li>
      <li>Set hostname: <b>musehands</b> · username: <b>muse</b> · enable SSH${pi ? ' (Imager → Edit settings → Services)' : ''}</li>
      <li class="todo">Write ${pi ? 'card' : 'USB stick'}, plug in Ethernet, power on, wait ~2 minutes</li>
    </ul>
    <div class="term">hostname:  musehands
user:      muse
ssh:       enabled</div>
    <p class="small">Remember the password you set — you'll type it once on the SSH step. Wired Ethernet beats Wi-Fi for an always-on box.</p>
    ${nav({ nextLabel: "It's booted ›" })}`;
}

function screenFind() {
  return `
    <h1>Find your box</h1>
    <p class="sub">Scanning your home network for SSH. This stays on your LAN — nothing leaves the house.</p>
    <button class="btn-action" id="scan">Scan my network</button>
    <div class="progresswrap" id="pwrap" style="display:none"><div class="progressbar" id="pbar"></div></div>
    <div id="hosts"></div>
    <label class="field" for="manual">Or type its address (IP or name, e.g. musehands.local)</label>
    <input type="text" id="manual" placeholder="192.168.1.42" value="${esc(state.host)}">
    <div class="status" id="find-status"></div>
    <p class="small">Can't find it? Check the Ethernet cable / Wi-Fi password, give it another minute, then rescan. Your router's connected-devices list also shows it.</p>
    ${nav({ nextLabel: 'Use this box ›', nextDisabled: !state.host })}`;
}

function screenSsh() {
  return `
    <h1>SSH test + key</h1>
    <p class="sub">We log in once with your password, make a key pair, copy the public half to your box, and prove key login works. Muse will use that key.</p>
    <label class="field">Box address</label>
    <input type="text" id="host" value="${esc(state.host)}">
    <label class="field">Username</label>
    <input type="text" id="username" value="${esc(state.username)}">
    <label class="field">Password (memory only, never saved)</label>
    <input type="password" id="password" value="">
    <div style="margin-top:16px">
      <button class="btn-action" id="test-login">1 · Test login</button>
      <button class="btn-action" id="make-key">2 · Generate + install key</button>
      <button class="btn-action" id="test-key">3 · Test key login</button>
      <button class="btn-action" id="save-key">Save private key…</button>
    </div>
    <div class="status" id="ssh-status"></div>
    ${term()}
    <p class="small">The private key is Muse's credential for your box. Save it somewhere safe; you'll give it to Muse in the last step. Revoke anytime by deleting the matching line from <code>~/.ssh/authorized_keys</code> on the box.</p>
    ${nav({ nextDisabled: !state.sshVerified })}`;
}

function screenTailscale() {
  return `
    <h1>Join your private mesh</h1>
    <p class="sub">Tailscale gives your box a private address Muse can reach from anywhere. Free for personal use. No ports opened on your router.</p>
    <ul class="checks">
      <li class="todo" id="ts-1">Install Tailscale on the box</li>
      <li class="todo" id="ts-2">Approve in your browser</li>
      <li class="todo" id="ts-3">Box appears in your tailnet</li>
    </ul>
    <button class="btn-action" id="ts-install">Install Tailscale on the box</button>
    <button class="btn-action" id="ts-up">Connect + get approval link</button>
    <button class="btn-action" id="ts-check">Check status</button>
    <div class="status" id="ts-status"></div>
    <div id="ts-link"></div>
    ${term()}
    <p class="small">Install runs the official <code>curl -fsSL https://tailscale.com/install.sh | sh</code> on your box over SSH. Approval signs you in with Google/GitHub in your browser — no password is shared with this app. Also install Tailscale on this PC / connect Muse to the same tailnet so Muse can reach the box.</p>
    ${nav({ nextLabel: 'Approved ›' })}`;
}

function screenDone() {
  const addr = state.tailscaleName || state.tailscaleIp || state.host;
  const prompt = `My MuseHands box is at ${addr}, SSH user ${state.username}. I'll give you the private key next. SSH in over Tailscale and tell me the hostname, uptime, and disk space. Remember: flag a better technical approach early, prefer cheap scripts on the box for monitoring, and don't claim something works until you've verified it.`;
  const first = [
    'Set up Home Assistant and find my lights',
    'Install Pi-hole and tell me what to change in my router',
    'Watch my energy use and graph it',
    'Build me a kitchen dashboard',
  ];
  return `
    <h1>Muse has hands!</h1>
    <p class="sub">Box: <b>${esc(addr)}</b> · user <b>${esc(state.username)}</b>${state.keySavedPath ? ` · key saved to <b>${esc(state.keySavedPath)}</b>` : ''}</p>
    <p class="sub">Copy this into Muse, then hand it the private key file when it asks:</p>
    <div class="term" id="handoff">${esc(prompt)}</div>
    <button class="btn-action" id="copy-handoff">Copy handoff prompt</button>
    <h3 style="margin:22px 0 12px">Try a first prompt:</h3>
    ${first.map((f) => `<button class="prompt" data-prompt="${esc(f)}">“${esc(f)}”</button>`).join('')}
    <div class="status" id="done-status"></div>
    ${nav({ nextLabel: 'Finish' })}`;
}

const SCREENS = [screenWelcome, screenHardware, screenFlash, screenFind, screenSsh, screenTailscale, screenDone];

function render() {
  renderSidebar();
  $('#panel').innerHTML = SCREENS[state.step]();
  bindScreen();
}

function bindScreen() {
  document.querySelectorAll('[data-ext]').forEach((a) => {
    a.onclick = () => window.wizard.openExternal(a.dataset.ext);
  });
  const go = () => { state.step = Math.min(state.step + 1, STEPS.length - 1); render(); };

  if (state.step === 0) bindNav(go);

  if (state.step === 1) {
    document.querySelectorAll('[data-hw]').forEach((c) => {
      c.onclick = () => { state.hardware = c.dataset.hw; render(); };
    });
    bindNav(go);
  }

  if (state.step === 2) bindNav(go);

  if (state.step === 3) {
    const manual = $('#manual');
    const syncNext = () => { $('#next').disabled = !state.host; };
    manual.oninput = () => { state.host = manual.value.trim(); syncNext(); };
    window.wizard.onScanProgress(({ done, total }) => {
      const bar = $('#pbar');
      if (bar) bar.style.width = Math.round((done / total) * 100) + '%';
    });
    $('#scan').onclick = async () => {
      $('#scan').disabled = true;
      $('#pwrap').style.display = 'block';
      setStatus('find-status', 'Scanning…');
      const r = await window.wizard.scanLan();
      $('#scan').disabled = false;
      const hosts = (r && r.hosts) || [];
      $('#hosts').innerHTML = hosts.length
        ? hosts.map((h) => `
          <div class="hostrow ${state.host === h.host ? 'selected' : ''}" data-host="${esc(h.host)}">
            <div><div class="h">${esc(h.hostname || h.host)}</div><div class="ip">${esc(h.host)}${h.banner ? ' · ' + esc(h.banner) : ''}</div></div>
            <div class="tag">${/musehands|raspberrypi/i.test(h.hostname) ? "That's it" : 'SSH'}</div>
          </div>`).join('')
        : '';
      document.querySelectorAll('[data-host]').forEach((row) => {
        row.onclick = () => {
          state.host = row.dataset.host;
          manual.value = state.host;
          document.querySelectorAll('.hostrow').forEach((x) => x.classList.toggle('selected', x === row));
          syncNext();
        };
      });
      setStatus('find-status',
        hosts.length ? `Found ${hosts.length} SSH device(s). Pick your box.` : 'No SSH devices found. Is it booted and on this network?',
        hosts.length ? 'ok' : 'err');
    };
    bindNav(go);
  }

  if (state.step === 4) {
    const read = () => {
      state.host = $('#host').value.trim();
      state.username = $('#username').value.trim() || 'muse';
      state.password = $('#password').value;
    };
    $('#test-login').onclick = async () => {
      read();
      setStatus('ssh-status', 'Logging in…');
      const r = await ssh({ command: 'whoami; hostname; uname -a', timeoutMs: 30000 });
      if (r.ok) {
        logTo('term', `$ ssh ${state.username}@${state.host}\n${r.stdout}\n`);
        setStatus('ssh-status', 'Login works.', 'ok');
      } else {
        setStatus('ssh-status', 'Login failed: ' + (r.error || r.stderr || 'check address, username, password'), 'err');
      }
    };
    $('#make-key').onclick = async () => {
      read();
      setStatus('ssh-status', 'Generating key + installing public half…');
      const k = await window.wizard.generateKey();
      if (!k.ok) return setStatus('ssh-status', 'Keygen failed: ' + k.error, 'err');
      state.keyPair = { privateKey: k.privateKey, publicKey: k.publicKey };
      const pub = k.publicKey.replace(/'/g, '');
      const cmd = `mkdir -p ~/.ssh && chmod 700 ~/.ssh && grep -qxF '${pub}' ~/.ssh/authorized_keys 2>/dev/null || echo '${pub}' >> ~/.ssh/authorized_keys; chmod 600 ~/.ssh/authorized_keys; echo KEY_INSTALLED`;
      const r = await ssh({ command: cmd, timeoutMs: 30000 });
      if (r.ok && r.stdout.includes('KEY_INSTALLED')) {
        logTo('term', `Public key installed for ${state.username}@${state.host}\n${pub}\n`);
        setStatus('ssh-status', 'Key installed. Now test key login.', 'ok');
      } else {
        setStatus('ssh-status', 'Install failed: ' + (r.error || r.stderr || ''), 'err');
      }
    };
    $('#test-key').onclick = async () => {
      read();
      if (!state.keyPair) return setStatus('ssh-status', 'Generate the key first (step 2).', 'err');
      setStatus('ssh-status', 'Testing key login…');
      const r = await ssh({ command: 'whoami; echo hello from home', useKey: true, timeoutMs: 30000 });
      if (r.ok) {
        state.sshVerified = true;
        logTo('term', `$ ssh -i musehands_key ${state.username}@${state.host} whoami\n${r.stdout}\n`);
        setStatus('ssh-status', 'Key login verified. Muse can get in.', 'ok');
        $('#next').disabled = false;
      } else {
        setStatus('ssh-status', 'Key login failed: ' + (r.error || r.stderr || ''), 'err');
      }
    };
    $('#save-key').onclick = async () => {
      if (!state.keyPair) return setStatus('ssh-status', 'Generate the key first (step 2).', 'err');
      const r = await window.wizard.saveTextFile('musehands_key', state.keyPair.privateKey);
      if (r.ok) {
        state.keySavedPath = r.filePath;
        setStatus('ssh-status', 'Private key saved to ' + r.filePath, 'ok');
      }
    };
    bindNav(go);
  }

  if (state.step === 5) {
    const mark = (id) => { const el = document.getElementById(id); if (el) el.classList.remove('todo'); };
    $('#ts-install').onclick = async () => {
      setStatus('ts-status', 'Installing Tailscale on the box (a minute or two)…');
      const r = await ssh({
        command: 'curl -fsSL https://tailscale.com/install.sh | sh && tailscale version',
        timeoutMs: 300000,
        onChunk: (c) => logTo('term', c),
      });
      if (r.ok) { mark('ts-1'); setStatus('ts-status', 'Installed. Now connect.', 'ok'); }
      else setStatus('ts-status', 'Install failed: ' + (r.error || 'see log'), 'err');
    };
    $('#ts-up').onclick = async () => {
      setStatus('ts-status', 'Starting Tailscale — watch for the approval link…');
      let buf = '';
      const r = await ssh({
        command: 'sudo -S tailscale up --hostname=musehands',
        stdin: state.password + '\n',
        timeoutMs: 300000,
        onChunk: (c) => {
          logTo('term', c);
          buf += c;
          const m = buf.match(/https:\/\/login\.tailscale\.com\/a\/[A-Za-z0-9_-]+/);
          if (m && !$('#ts-link').innerHTML) {
            mark('ts-2');
            $('#ts-link').innerHTML = `<div class="callout"><a class="link" id="ts-auth">${esc(m[0])}</a><br>Click to approve — sign in with Google/GitHub.</div>`;
            $('#ts-auth').onclick = () => window.wizard.openExternal(m[0]);
            setStatus('ts-status', 'Approve in your browser, then this finishes by itself…');
          }
        },
      });
      if (r.ok) { mark('ts-2'); mark('ts-3'); setStatus('ts-status', 'Connected. Check status to grab the address.', 'ok'); }
      else setStatus('ts-status', 'tailscale up failed: ' + (r.error || 'see log'), 'err');
    };
    $('#ts-check').onclick = async () => {
      const r = await ssh({
        command: 'tailscale ip -4; tailscale status --json 2>/dev/null | head -c 4000',
        timeoutMs: 30000,
      });
      logTo('term', r.stdout || r.stderr || '');
      const ip = (r.stdout || '').match(/100\.\d+\.\d+\.\d+/);
      const name = (r.stdout || '').match(/"DNSName":\s*"([^"]+)"/);
      if (ip) state.tailscaleIp = ip[0];
      if (name) state.tailscaleName = name[1].replace(/\.$/, '');
      if (ip || name) { mark('ts-3'); setStatus('ts-status', `In your tailnet: ${state.tailscaleName || state.tailscaleIp}`, 'ok'); }
      else setStatus('ts-status', 'Not connected yet — install + approve first.', 'err');
    };
    bindNav(go);
  }

  if (state.step === 6) {
    $('#copy-handoff').onclick = async () => {
      await navigator.clipboard.writeText($('#handoff').textContent);
      setStatus('done-status', 'Copied. Paste it into Muse.', 'ok');
    };
    document.querySelectorAll('[data-prompt]').forEach((b) => {
      b.onclick = async () => {
        await navigator.clipboard.writeText(b.dataset.prompt);
        setStatus('done-status', 'Copied: “' + b.dataset.prompt + '”', 'ok');
      };
    });
    bindNav(() => { state.step = 0; render(); });
    $('#next').textContent = 'Finish';
  }
}

render();

/* ---------------- in-app update ---------------- */
(function initUpdater() {
  const btn = $('#updbtn'), st = $('#updstatus'), ver = $('#appver');
  if (!btn || !window.wizard.checkUpdate) return;
  let mode = 'check';
  window.wizard.appVersion().then(({ version }) => { ver.textContent = 'v' + version; }).catch(() => {});
  window.wizard.onUpdateStatus(({ status, newVersion, percent, error }) => {
    if (status === 'checking') { st.textContent = 'Checking…'; btn.disabled = true; }
    else if (status === 'current') { st.textContent = 'Up to date'; btn.disabled = false; mode = 'check'; btn.textContent = 'Check for updates'; }
    else if (status === 'available') { st.textContent = 'Update v' + newVersion + ' available'; btn.disabled = false; mode = 'download'; btn.textContent = 'Download update'; }
    else if (status === 'downloading') { st.textContent = 'Downloading… ' + (percent || 0) + '%'; btn.disabled = true; }
    else if (status === 'downloaded') { st.textContent = 'v' + newVersion + ' ready'; btn.disabled = false; mode = 'install'; btn.textContent = 'Restart & update'; }
    else if (status === 'error') { st.textContent = 'Update check failed'; btn.disabled = false; mode = 'check'; btn.textContent = 'Check for updates'; }
  });
  btn.onclick = async () => {
    btn.disabled = true;
    const fn = mode === 'download' ? window.wizard.downloadUpdate
      : mode === 'install' ? window.wizard.installUpdate : window.wizard.checkUpdate;
    const r = await fn().catch((e) => ({ ok: false, error: String(e) }));
    if (r && !r.ok) { st.textContent = r.error || 'Update failed'; btn.disabled = false; }
  };
})();
