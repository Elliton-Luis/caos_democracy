import test from 'node:test';
import assert from 'node:assert/strict';
import { Camera } from '../js/camera.js';
import { InputManager } from '../js/input.js';

test('camera follows locally, respects map limits and snaps after a teleport', () => {
  const camera = new Camera();
  const map = { id: 'large', width: 3000, height: 1200 };
  const player = { id: 'p', x: 100, y: 100, aimAngle: 0 };
  camera.update(map, player, 1 / 60);
  assert.equal(camera.x, 0);
  assert.equal(camera.y, 0);
  player.x = 2900;
  player.y = 1100;
  camera.update(map, player, 1 / 60);
  assert.equal(camera.x, 1720);
  assert.equal(camera.y, 480);
});

test('mouse world coordinates account for letterboxing and a moving camera', () => {
  const camera = new Camera();
  camera.x = 500;
  camera.y = 200;
  const rect = { left: 10, top: 20, width: 1600, height: 720 };
  assert.deepEqual(camera.screenToWorld(810, 380, rect), { x: 1140, y: 560 });
  const input = new InputManager({ getBoundingClientRect: () => rect });
  input.camera = camera;
  input._updateMouseArenaPos(810, 380);
  camera.x += 100;
  const sampled = input.sample(1000, 560);
  assert.equal(sampled.aimX, 1240);
  assert.equal(sampled.aimAngle, 0);
});
