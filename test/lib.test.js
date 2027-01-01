'use strict';
const assert = require('assert');
const lib = require('../src/lib');

// keygen produces usable ed25519 pair
const kp = lib.generateKey('test');
assert.match(kp.publicKey, /^ssh-ed25519 /);
assert.match(kp.privateKey, /BEGIN OPENSSH PRIVATE KEY/);

// tailscale URL extraction
assert.strictEqual(
  lib.findTailscaleAuthUrl('To authenticate, visit:\n https://login.tailscale.com/a/abc123_X-9 \n'),
  'https://login.tailscale.com/a/abc123_X-9');
assert.strictEqual(lib.findTailscaleAuthUrl('nothing here'), null);

// external link allowlist
assert.ok(lib.isAllowedExternal('https://www.raspberrypi.com/software/'));
assert.ok(lib.isAllowedExternal('https://login.tailscale.com/a/x'));
assert.ok(!lib.isAllowedExternal('https://evil.example.com/'));
assert.ok(!lib.isAllowedExternal('http://tailscale.com/'));
assert.ok(!lib.isAllowedExternal('not a url'));

// probe on a closed local port resolves open=false (no hang)
lib.probe('127.0.0.1', 9, 300).then((r) => {
  assert.strictEqual(r.open, false);
  console.log('lib tests passed');
});
