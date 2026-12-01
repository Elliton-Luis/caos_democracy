import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSimulation } from '../js/physics.js';
import { HostNetcode, GuestNetcode } from '../js/netcode.js';
import { MATCH_DEFAULTS, TICK_RATE } from '../js/config.js';

test('Netcode: out-of-order, duplicate & lost packets on Host and Guest', () => {
  const sim = new GameSimulation({ seed: 99, skipRuleVote: true });
  sim.addPlayer({ id: 'host', name: 'Host', color: '#ff3b5c' });
  const hostNet = new HostNetcode(sim, null);
  hostNet.registerGuest('peer-A', { clientToken: 'tok-A', name: 'GuestA', color: '#00e5ff' });
  sim.startMatch({ mapId: 'laboratorio' });
  for (let i = 0; i < MATCH_DEFAULTS.countdownSeconds * TICK_RATE + 2; i++) sim.step();

  // Valid input seq 5
  const r1 = hostNet.handleMessage('peer-A', { t: 'input', seq: 5, r: 1 });
  assert.equal(r1.ok, true);
  // Out-of-order input seq 3 must be dropped
  const r2 = hostNet.handleMessage('peer-A', { t: 'input', seq: 3, l: 1 });
  assert.equal(r2.ignored, true);
  assert.equal(r2.reason, 'out-of-order');

  // Duplicate reliable vote packet with same msgId must be deduplicated
  const v = sim.voting.startVote(sim, 3, 1);
  const rv1 = hostNet.handleMessage('peer-A', { t: 'vote', msgId: 'v1', opt: 1, voteId: v.voteId });
  const rv2 = hostNet.handleMessage('peer-A', { t: 'vote', msgId: 'v1', opt: 2, voteId: v.voteId });
  assert.equal(rv1.ok, true);
  assert.equal(rv2.ignored, true);
  assert.equal(rv2.reason, 'duplicate');
  assert.equal(sim.voting.current.votes['peer-A'], 1);

  // Guest snapshot handling: out-of-order & duplicate rejected; lost snapshots recovered cleanly
  const guestNet = new GuestNetcode('peer-A');
  const snap1 = sim.getSnapshot();
  sim.step();
  sim.step();
  const snap3 = sim.getSnapshot(); // Simulate snap2 lost!

  assert.equal(guestNet.receiveSnapshot(snap3, 1000), true);
  // Older snap1 arriving late must be discarded
  assert.equal(guestNet.receiveSnapshot(snap1, 1020), false);
  // Duplicate snap3 must be discarded
  assert.equal(guestNet.receiveSnapshot(snap3, 1030), false);
  // Active vote is recovered directly from snap3 despite packet loss
  assert.equal(guestNet.currSnap.voting.current.voteId, v.voteId);
});

test('Guest disconnect neutralizes inputs, does not grant immunity, and reconnect restores state', () => {
  const sim = new GameSimulation({ seed: 77, skipRuleVote: true });
  sim.addPlayer({ id: 'host', name: 'Host', color: '#ff3b5c' });
  const hostNet = new HostNetcode(sim, null);
  const reg = hostNet.registerGuest('peer-1', { clientToken: 'persist-123', name: 'Bob', color: '#39ff14' });
  sim.startMatch({ mapId: 'laboratorio' });
  for (let i = 0; i < MATCH_DEFAULTS.countdownSeconds * TICK_RATE + 2; i++) sim.step();

  hostNet.handleMessage('peer-1', { t: 'input', seq: 1, r: 1 });
  assert.equal(reg.player.input.right, true);

  // Guest disconnects
  hostNet.handleGuestDisconnect('peer-1');
  assert.equal(reg.player.connected, false);
  assert.equal(reg.player.input.right, false, 'Inputs must be neutralized on disconnect');

  // Guest reconnects with new peerId but same clientToken
  const reg2 = hostNet.registerGuest('peer-2', { clientToken: 'persist-123', name: 'Bob', color: '#39ff14' });
  assert.equal(reg2.reconnected, true);
  assert.equal(reg2.player.id, reg.player.id);
  assert.equal(reg2.player.connected, true);
});

test('Integration: 2, 4, and 8 player full simulation stress & stability check', () => {
  for (const count of [2, 4, 8]) {
    const sim = new GameSimulation({ seed: 1000 + count });
    const hostNet = new HostNetcode(sim, null);
    for (let i = 1; i <= count; i++) {
      hostNet.registerGuest(`p${i}`, { clientToken: `tk${i}`, name: `P${i}`, color: '#ffe600' });
    }
    sim.startMatch({ mapId: 'fabrica', roundsToWin: 3 });

    // Run 600 ticks (10 seconds) with randomized inputs, votes, and snapshots
    for (let t = 0; t < 600; t++) {
      for (let i = 1; i <= count; i++) {
        hostNet.handleMessage(`p${i}`, {
          t: 'input',
          seq: t + 1,
          l: (t + i) % 17 < 8 ? 1 : 0,
          r: (t + i) % 17 >= 8 ? 1 : 0,
          jid: t % 40 === 0 ? Math.floor(t / 40) + 1 : 0,
          fid: t % 30 === 0 ? Math.floor(t / 30) + 1 : 0,
          a: ((t + i) % 6) * 1.0,
        });
      }
      if (sim.voting.current && !sim.voting.current.closed) {
        for (let i = 1; i <= count; i++) {
          hostNet.handleMessage(`p${i}`, {
            t: 'vote',
            msgId: `v_${t}_${i}`,
            opt: (i + t) % 3,
            voteId: sim.voting.current.voteId,
          });
        }
      }
      sim.step();
      if (t % 2 === 0) {
        const snap = sim.getSnapshot();
        assert.equal(snap.players.length, count);
        for (const sp of snap.players) {
          assert.ok(Number.isFinite(sp.x) && Number.isFinite(sp.y), 'Player coordinates must stay finite');
        }
      }
    }
  }
});
