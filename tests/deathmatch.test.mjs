import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSimulation } from '../js/physics.js';
import { lineOfSight } from '../js/geometry.js';

function match() {
  const sim = new GameSimulation({ mapId: 'industrial', seed: 42, skipRuleVote: true, trainingMode: true });
  const a = sim.addPlayer({ id: 'a', name: 'A' });
  const b = sim.addPlayer({ id: 'b', name: 'B' });
  sim.startMatch();
  a.protectedUntilTick = b.protectedUntilTick = 0;
  return { sim, a, b };
}

test('deathmatch damage, scoring, two-second respawn and spawn protection', () => {
  const { sim, a, b } = match();
  a.x = 800; a.y = 650; a.aimAngle = 0;
  b.x = 900; b.y = 650;
  for (let i = 0; i < 4; i++) sim._fireWeapon(a, { ...({ id: 'pistola', ammo: 12, cooldownTicks: 0, recoil: 0, hitscan: true, range: 900, damage: 25, spread: 0 }) });
  assert.equal(b.health, 0);
  sim._checkEliminations();
  assert.equal(b.alive, false);
  assert.equal(a.wins, 1);
  for (let i = 0; i < 119; i++) sim.step();
  assert.equal(b.alive, false);
  sim.step();
  assert.equal(b.alive, true);
  assert.equal(b.health, 100);
  sim._damage(b, 100, a.id);
  assert.equal(b.health, 100);
  sim._fireWeapon(b, { id: 'pistola', cooldownTicks: 1, recoil: 0, hitscan: true, range: 900, damage: 25, spread: 0 });
  assert.equal(b.protectedUntilTick, 0);
});

test('cover blocks shots and sight', () => {
  const { sim, a, b } = match();
  a.x = 940; a.y = 660; a.aimAngle = 0;
  b.x = 1120; b.y = 660;
  assert.equal(lineOfSight(a.x, a.y, b.x, b.y, sim.platforms), false);
  sim._fireHitscan(a, { range: 900, spread: 0, damage: 100 });
  assert.equal(b.health, 100);
});

test('tunnels validate occupancy and do not immediately loop', () => {
  const { sim, a, b } = match();
  a.x = 110; a.y = 660; a.input.down = true;
  b.x = 2440; b.y = 650;
  sim._stepTunnels();
  assert.equal(a.x, 110);
  b.x = 1800;
  sim._stepTunnels();
  assert.equal(a.x, 2440);
  sim._stepTunnels();
  assert.equal(a.x, 2440);
});

test('deathmatch ends at 25 eliminations or after five minutes', () => {
  const first = match();
  first.a.wins = 25;
  first.sim.step();
  assert.equal(first.sim.phase, 'match_over');
  assert.equal(first.sim.matchWinnerId, first.a.id);
  const second = match();
  second.b.wins = 3;
  second.sim.roundElapsedTicks = 300 * 60 - 1;
  second.sim.step();
  assert.equal(second.sim.phase, 'match_over');
  assert.equal(second.sim.matchWinnerId, second.b.id);
});

test('democratic voting does not freeze the industrial match', () => {
  const { sim, a } = match();
  sim.voteCooldownUntilTick = 0;
  assert.equal(sim.callVote(a.id).ok, true);
  const before = sim.roundElapsedTicks;
  sim.step();
  assert.equal(sim.phase, 'playing');
  assert.equal(sim.roundElapsedTicks, before + 1);
});
