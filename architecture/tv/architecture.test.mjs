import test from 'node:test';
import assert from 'node:assert/strict';
import {TV_PROTOCOL, createPairingUrl, parsePairingUrl, normalizeManualCode} from './protocol.js';
import {createTvDisplay} from './display-view.js';
import {initializeRecord} from '../../server/game.js';

const ticket = {version: 1, pairingId: 'a'.repeat(32), pairingToken: 'b'.repeat(43)};
const now = 1800000000000;
function record() {
  const r = initializeRecord(now);
  r.tvControl = {status: 'active', version: 3, sessionId: 'c'.repeat(32),
    tvUid: 'anonymous-display', controllerHash: 'PRIVATE-controller-proof',
    expiresAt: now + 300000, hardExpiresAt: now + 600000};
  r.game.phase = 'STAGE_2'; r.game.hand = [1, 2, 3, 4, 5];
  r.game.deck = [40, 41, 42]; r.acks = {'PRIVATE-request-id': 9};
  r.audit = 'PRIVATE-audit'; r.dealControl = 'PRIVATE-server-policy';
  return r;
}

test('architecture remains disabled and isolates TV auth from player auth', () => {
  assert.equal(TV_PROTOCOL.enabled, false);
  assert.notEqual(TV_PROTOCOL.displayAppName, TV_PROTOCOL.playerAppName);
  assert.equal(TV_PROTOCOL.maxControllers, 1);
  assert.ok(TV_PROTOCOL.pairingTtlMs < TV_PROTOCOL.idleTtlMs);
});

test('QR contains only an ephemeral ticket in fragment, round-trips exactly', () => {
  const url = createPairingUrl(ticket);
  assert.deepEqual(parsePairingUrl(url), ticket);
  assert.equal(new URL(url).search, '');
  assert.equal(new URL(url).pathname, TV_PROTOCOL.controllerPath);
});

test('scanner rejects other origins, lookalike paths, credentials and arbitrary redirects', () => {
  const valid = createPairingUrl(ticket);
  for (const url of [
    valid.replace('https:', 'http:'),
    valid.replace('vincenttuan.github.io', 'attacker.example'),
    valid.replace('https://', 'https://user:pass@'),
    valid.replace('tv_control.html', 'tv_control.html/extra'),
    valid.replace('golden-poker-7pk', 'golden-poker-5pk'),
    valid.replace('#', '?redirect=https://attacker.example#'),
    valid + '&redirect=https://attacker.example',
    valid + '&key=' + ticket.pairingToken,
    valid.replace('#v=1', '#v=2'),
    'javascript:alert(1)', valid + ' ', 'x'.repeat(1025)
  ]) assert.throws(() => parsePairingUrl(url), url);
});

test('ticket shape rejects short guesses, forbidden keys and non-string values', () => {
  for (const input of [null, [], {...ticket, pairingToken: '123456'},
    {...ticket, pairingId: '../accounts'}, {...ticket, pairingToken: null},
    {...ticket, idToken: 'must-not-transfer'}, {...ticket, version: '1'}]) {
    assert.throws(() => createPairingUrl(input));
  }
});

test('manual code preserves leading zeros and rejects malformed input', () => {
  assert.equal(normalizeManualCode(' 001234 '), '001234');
  for (const input of [123456, '12345', '1234567', '12 3456', '１２３４５６', '12e345']) {
    assert.throws(() => normalizeManualCode(input));
  }
});

test('TV view hides second card during stages and never exports deck, receipts or authority', () => {
  const r = record(), before = structuredClone(r), view = createTvDisplay(r, now);
  assert.deepEqual(view.hand, [1, null, 3, 4, 5]);
  assert.equal(view.controlVersion, 3);
  assert.deepEqual(Object.keys(view).sort(), ['schemaVersion','game','verified','sessionId',
    'controlVersion','revision','updatedAt','expiresAt','phase','mode','credits','bet',
    'totalBet','win','rounds','doubles','hand','result','doubleCard','doubleOutcome'].sort());
  assert.ok(!JSON.stringify(view).includes('PRIVATE'));
  assert.deepEqual(r, before, 'projection must not mutate player state');
  view.hand[0] = 50; assert.equal(r.game.hand[0], 1);
});

test('TV reveals the second card only at showdown and copies result fields explicitly', () => {
  const r = record(); r.game.phase = 'SHOWDOWN'; r.game.hand = [1, 2, 3, 4, 5, 6, 7];
  r.game.result = {id: 'twoPair', name: '兩對', multiplier: 2, indices: [0,1,2,3,4], private: 'PRIVATE-result'};
  const view = createTvDisplay(r, now);
  assert.equal(view.hand[1], 2);
  assert.deepEqual(view.result, {id:'twoPair', name:'兩對', multiplier:2, indices:[0,1,2,3,4]});
  view.result.indices[0] = 6; assert.equal(r.game.result.indices[0], 0);
});

test('expired, revoked and missing leases produce no display; hard expiry wins', () => {
  const r = record();
  assert.equal(createTvDisplay(r, r.tvControl.expiresAt), null);
  r.tvControl.expiresAt = now + 900000;
  assert.equal(createTvDisplay(r, r.tvControl.hardExpiresAt), null);
  r.tvControl.status = 'revoked'; assert.equal(createTvDisplay(r, now), null);
  delete r.tvControl; assert.equal(createTvDisplay(r, now), null);
});

test('invalid server time and malformed active lease fail closed', () => {
  for (const time of [NaN, -1, '1800000000000']) assert.throws(() => createTvDisplay(record(), time));
  for (const patch of [{version:0}, {sessionId:'x'}, {expiresAt:Infinity}, {hardExpiresAt:undefined}]) {
    const r = record(); Object.assign(r.tvControl, patch);
    assert.throws(() => createTvDisplay(r, now));
  }
});
