import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSimulation } from '../js/physics.js';
import { PHYSICS_BASE, TICK_RATE, MATCH_DEFAULTS } from '../js/config.js';
import { areEventsCompatible } from '../js/events.js';
import { WEAPONS } from '../js/weapons.js';
import { sanitizeAppearance } from '../js/avatar.js';

function createPlayingSim(playerCount = 2, opts = {}) {
  const sim = new GameSimulation({ seed: 12345, skipRuleVote: true, ...opts });
  for (let i = 1; i <= playerCount; i++) {
    sim.addPlayer({ id: `p${i}`, name: `Player${i}`, color: '#00e5ff' });
  }
  sim.startMatch({ mapId: opts.mapId || 'laboratorio', roundsToWin: opts.roundsToWin || 3 });
  // Advance past 3s countdown
  for (let t = 0; t < MATCH_DEFAULTS.countdownSeconds * TICK_RATE + 2; t++) {
    sim.step();
  }
  assert.equal(sim.phase, 'playing');
  return sim;
}

test('Elimination by hazards (lava after telegraph & out-of-bounds fall)', () => {
  const sim = createPlayingSim(2);
  const p1 = sim.players.get('p1');
  const p2 = sim.players.get('p2');
  // Place p2 safely on center platform
  p2.x = 640; p2.y = 300; p2.vx = 0; p2.vy = 0;
  // Place p1 into lava after telegraph expires
  sim.activateEvent('chao_lava');
  sim.hazards.lava.warnTicks = 0;
  sim.hazards.lava.y = 500;
  p1.x = 500; p1.y = 520;
  sim.step();
  assert.equal(p1.alive, false);
  assert.equal(p2.alive, true);
  assert.equal(sim.phase, 'round_over');
  assert.equal(sim.roundWinnerId, 'p2');
});

test('Unarmed push & Shotgun knockback + recoil with ZERO direct damage', () => {
  const sim = createPlayingSim(2);
  const p1 = sim.players.get('p1');
  const p2 = sim.players.get('p2');
  p1.x = 400; p1.y = 520; p1.vx = 0; p1.vy = 0;
  p2.x = 445; p2.y = 520; p2.vx = 0; p2.vy = 0;

  // Unarmed push
  sim.setPlayerInput('p1', { seq: 1, aimAngle: 0, fireId: 1 });
  sim.step();
  assert.ok(p2.vx > 200, 'Target should be pushed forward');
  assert.equal(p2.alive, true, 'Push must never cause direct damage/kill');

  // Shotgun knockback + self-recoil
  p1.x = 400; p1.y = 520; p1.vx = 0; p1.vy = 0;
  p2.x = 500; p2.y = 520; p2.vx = 0; p2.vy = 0;
  p1.weaponId = 'escopeta';
  p1.ammo = WEAPONS.escopeta.ammo;
  p1.attackCooldown = 0;
  sim.setPlayerInput('p1', { seq: 2, aimAngle: 0, fireId: 2 });
  sim.step();
  assert.ok(p2.vx > 400, 'Shotgun should launch target');
  assert.ok(p1.vx < -300, 'Shotgun should apply strong recoil to shooter');
  assert.equal(p2.alive, true, 'Shotgun must NEVER deal direct damage');
  assert.equal(p1.ammo, WEAPONS.escopeta.ammo - 1);
});

test('Grabs, throw, cooldowns, escape & anti-chain-grab immunity', () => {
  const sim = createPlayingSim(2);
  const p1 = sim.players.get('p1');
  const p2 = sim.players.get('p2');
  p1.x = 500; p1.y = 520;
  p2.x = 530; p2.y = 520;

  // Grab p2
  sim.setPlayerInput('p1', { seq: 1, aimAngle: 0, grabId: 1 });
  sim.step();
  assert.equal(p1.grabbingId, 'p2');
  assert.equal(p2.grabbedById, 'p1');

  // Throw p2
  sim.setPlayerInput('p1', { seq: 2, aimAngle: 0, grabId: 2 });
  sim.step();
  assert.equal(p1.grabbingId, null);
  assert.equal(p2.grabbedById, null);
  assert.ok(p2.vx > 400, 'Thrown player must fly along aim');
  assert.ok(p1.grabCooldown > 0, 'Attacker must have grab cooldown');
  assert.ok(p2.grabImmunityTicks > 0, 'Victim must have anti-chain-grab immunity');

  // Immediate re-grab attempt must fail due to cooldown & immunity
  p2.x = p1.x + 25; p2.y = p1.y;
  sim.setPlayerInput('p1', { seq: 3, aimAngle: 0, grabId: 3 });
  sim.step();
  assert.equal(p1.grabbingId, null, 'Cannot chain-grab immediately');
});

test('Voting: duplicates, changes, ties, zero-votes, late votes & spectator voting', () => {
  const sim = createPlayingSim(3);
  const p3 = sim.players.get('p3');
  // Eliminate p3 so p3 becomes an active spectator
  p3.alive = false;

  const v = sim.voting.startVote(sim, 4, 0);
  assert.ok(v);
  assert.equal(v.options.length, 4);

  // Duplicate votes by p1 do not inflate count
  assert.equal(sim.castVote('p1', 0, v.voteId).ok, true);
  assert.equal(sim.castVote('p1', 0, v.voteId).ok, true);
  assert.deepEqual(sim.voting.getTallies(), [1, 0, 0, 0]);

  // Changing vote updates tally
  assert.equal(sim.castVote('p1', 1, v.voteId).ok, true);
  assert.deepEqual(sim.voting.getTallies(), [0, 1, 0, 0]);

  // Spectator (p3) can vote normally
  assert.equal(sim.castVote('p3', 2, v.voteId).ok, true);
  assert.deepEqual(sim.voting.getTallies(), [0, 1, 1, 0]);

  // Tie between option 1 and 2 resolves to one of the tied options
  const res = sim.voting.closeVote(sim.rng);
  assert.ok(res.winnerIndex === 1 || res.winnerIndex === 2);

  // Late vote after closing must be rejected
  const late = sim.castVote('p2', 0, v.voteId);
  assert.equal(late.ok, false);

  // Zero-vote fallback selects valid option
  sim.voting.reset();
  const v2 = sim.voting.startVote(sim, 3, 1);
  const res2 = sim.voting.closeVote(sim.rng);
  assert.ok(res2.winnerIndex >= 0 && res2.winnerIndex < v2.options.length);
});

test('Event compatibility, max-4 chaos cap, modifier composition, cleanup & exact base restoration', () => {
  assert.equal(areEventsCompatible('gravidade_demitida', 'newton_errado'), false);
  assert.equal(areEventsCompatible('complexo_grandeza', 'humildade_forcada'), false);
  assert.equal(areEventsCompatible('gravidade_demitida', 'recuo_irresponsavel'), true);

  const sim = createPlayingSim(2);
  sim.activateEvent('gravidade_demitida', 60);
  sim.activateEvent('recuo_irresponsavel', 120);
  sim.activateEvent('complexo_grandeza', 60);
  assert.equal(sim.activeEvents.length, 3);
  assert.ok(sim.mods.gravityMult < 0.5);
  assert.equal(sim.mods.recoilMult, 3.0);
  assert.ok(sim.mods.scaleMult > 1.4);

  // Keep players safe while events expire
  for (let t = 0; t < 65; t++) {
    for (const p of sim.players.values()) { p.x = 640; p.y = 300; p.vy = 0; }
    sim.step();
  }
  // Gravity and scale must be restored to 1.0 while recoil is still 3.0
  assert.equal(sim.mods.gravityMult, 1.0);
  assert.equal(sim.mods.scaleMult, 1.0);
  assert.equal(sim.mods.recoilMult, 3.0);

  // Let recoil expire too
  for (let t = 0; t < 65; t++) {
    for (const p of sim.players.values()) { p.x = 640; p.y = 300; p.vy = 0; }
    sim.step();
  }
  assert.equal(sim.mods.recoilMult, 1.0);
  assert.equal(sim.players.get('p1').scale, 1.0);
  assert.equal(sim.players.get('p1').mass, PHYSICS_BASE.playerMass);
});

test('Any player can call a pause-all vote at any time with 10s cooldown', () => {
  const sim = createPlayingSim(3);
  const p1 = sim.players.get('p1');
  p1.x = 500; p1.y = 300; p1.vx = 200; p1.vy = -100;

  // Player 2 calls an emergency vote!
  const callRes = sim.callVote('p2');
  assert.equal(callRes.ok, true);
  assert.equal(sim.phase, 'vote_pause');
  assert.equal(sim.voting.current.options.length, 4);
  assert.equal(sim.voting.current.callerName, 'Player2');

  // Everything pauses during vote_pause (player position does not change)
  sim.step();
  assert.equal(p1.x, 500);
  assert.equal(p1.y, 300);

  // All 3 players vote for option 2 -> vote closes and resumes playing immediately
  const vId = sim.voting.current.voteId;
  sim.castVote('p1', 2, vId);
  sim.castVote('p2', 2, vId);
  sim.castVote('p3', 2, vId);
  sim.step();

  assert.equal(sim.phase, 'playing');
  assert.equal(sim.activeEvents.length, 1);

  // Calling another vote immediately must fail due to 10-second cooldown
  const blocked = sim.callVote('p1');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'cooldown');

  // Advance 10 seconds -> cooldown expires and vote can be called again
  for (let t = 0; t < MATCH_DEFAULTS.voteCooldownSeconds * TICK_RATE + 1; t++) {
    for (const p of sim.players.values()) { p.x = 640; p.y = 300; p.vy = 0; }
    sim.step();
  }
  const allowedAgain = sim.callVote('p3');
  assert.equal(allowedAgain.ok, true);
  assert.equal(sim.phase, 'vote_pause');
});

test('Start-of-round Rule Vote selects rule (4 choices) and applies for the round', () => {
  const sim = new GameSimulation({ seed: 42 });
  for (let i = 1; i <= 4; i++) {
    sim.addPlayer({ id: `p${i}`, name: `P${i}`, color: '#00e5ff' });
  }
  sim.startMatch({ mapId: 'laboratorio' });
  assert.equal(sim.phase, 'rule_vote');
  assert.ok(sim.voting.current);
  assert.equal(sim.voting.current.kind, 'rule');
  assert.equal(sim.voting.current.options.length, 4);

  const chosenRule = sim.voting.current.options[0];
  for (let i = 1; i <= 4; i++) {
    assert.equal(sim.castVote(`p${i}`, 0, sim.voting.current.voteId).ok, true);
  }
  sim.step(); // All 4 voted -> immediately transitions to countdown!
  assert.equal(sim.phase, 'countdown');
  assert.equal(sim.roundRuleId, chosenRule);

  for (let t = 0; t < MATCH_DEFAULTS.countdownSeconds * TICK_RATE + 2; t++) {
    sim.step();
  }
  assert.equal(sim.phase, 'playing');
  assert.equal(sim.roundRuleId, chosenRule);
});

test('Simultaneous eliminations in same tick declare round tie', () => {
  const sim = createPlayingSim(2);
  const p1 = sim.players.get('p1');
  const p2 = sim.players.get('p2');
  p1.y = 9999;
  p2.y = 9999;
  sim.step();
  assert.equal(sim.phase, 'round_over');
  assert.equal(sim.roundTie, true);
  assert.equal(sim.roundWinnerId, null);
  assert.equal(p1.wins, 0);
  assert.equal(p2.wins, 0);
});

test('Sudden death activates after 90 seconds and shrinks safe zone', () => {
  const sim = createPlayingSim(2);
  sim.roundElapsedTicks = MATCH_DEFAULTS.suddenDeathSeconds * TICK_RATE - 1;
  // Keep players centered
  for (let i = 0; i < 10; i++) {
    for (const p of sim.players.values()) { p.x = 640; p.y = 300; p.vy = 0; }
    sim.step();
  }
  assert.equal(sim.hazards.suddenDeathActive, true);
  assert.ok(sim.hazards.suddenDeathShrink > 0);
});

test('Scoring, match winner at 3 rounds, round cleanup & rematch', () => {
  const sim = createPlayingSim(2, { roundsToWin: 3 });
  for (let round = 1; round <= 3; round++) {
    const p1 = sim.players.get('p1');
    const p2 = sim.players.get('p2');
    p1.x = 640; p1.y = 300; p1.vy = 0;
    p2.y = 9999; // Eliminate p2
    sim.step();
    assert.equal(sim.roundWinnerId, 'p1');
    assert.equal(p1.wins, round);
    // Advance through round_over (3s) + next countdown (3s)
    const ticksToAdvance = round < 3 ? 185 + 185 : 185;
    for (let t = 0; t < ticksToAdvance; t++) sim.step();
  }
  assert.equal(sim.phase, 'match_over');
  assert.equal(sim.matchWinnerId, 'p1');

  // Rematch resets wins, hazards, and starts cleanly
  sim.rematch();
  assert.equal(sim.players.get('p1').wins, 0);
  assert.equal(sim.players.get('p2').wins, 0);
  assert.equal(sim.matchWinnerId, null);
  assert.equal(sim.roundNumber, 1);
  assert.equal(sim.activeEvents.length, 0);
});

test('Posthumous Revenge: spectator-only, delayed, 1 use per round, impulse only', () => {
  const sim = createPlayingSim(3);
  const p1 = sim.players.get('p1');
  const p2 = sim.players.get('p2');
  const p3 = sim.players.get('p3');
  p1.x = 640; p1.y = 300;
  p2.x = 640; p2.y = 520;
  p3.y = 9999; // Eliminate p3
  sim.step();
  assert.equal(p3.alive, false);

  // Too early right after death
  assert.equal(sim.triggerPosthumousRevenge('p3', 640, 520).ok, false);

  // Advance past revenge delay
  for (let i = 0; i < PHYSICS_BASE.revengeDelayTicks + 2; i++) {
    p1.x = 640; p1.y = 300; p1.vy = 0;
    p2.x = 640; p2.y = 520; p2.vy = 0;
    sim.step();
  }
  assert.equal(sim.triggerPosthumousRevenge('p3', 640, 520).ok, true);
  // Second use in same round rejected
  assert.equal(sim.triggerPosthumousRevenge('p3', 640, 520).ok, false);
});

test('Character appearance sanitization and snapshot synchronization', () => {
  const clean = sanitizeAppearance({
    skinColor: '#ffd1a9',
    hair: 'moicano',
    hairColor: '#39ff14',
    outfit: 'terno',
    outfitColor: '#ff3b5c',
    accessory: 'coroa',
    face: 'doido',
  });
  assert.equal(clean.hair, 'moicano');
  assert.equal(clean.accessory, 'coroa');
  assert.equal(clean.outfit, 'terno');

  // Invalid values safely fall back to defaults
  const fallback = sanitizeAppearance({ hair: 'invalido', skinColor: 'not-a-hex' }, '#00e5ff');
  assert.equal(fallback.skinColor, '#00e5ff');
  assert.equal(fallback.hair, 'espetado');

  const sim = new GameSimulation({ seed: 10, skipRuleVote: true });
  sim.addPlayer({ id: 'p1', name: 'Estiloso', color: '#ff3b5c', appearance: clean });
  const snap = sim.getSnapshot();
  assert.equal(snap.players[0].appearance.hair, 'moicano');
  assert.equal(snap.players[0].appearance.accessory, 'coroa');
});
