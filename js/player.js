// MÁ IDEIA — Player State, Movement, Push & Grab Mechanics
import { PHYSICS_BASE, DT, clamp } from './config.js';
import { getWeaponDef } from './weapons.js';
import { sanitizeAppearance } from './avatar.js';

export function createEmptyInput() {
  return {
    seq: 0,
    left: false,
    right: false,
    up: false,
    down: false,
    fire: false,
    aimX: 640,
    aimY: 360,
    aimAngle: 0,
    // One-shot action IDs (monotonically increasing integers)
    jumpId: 0,
    dashId: 0,
    fireId: 0,
    grabId: 0,
    pickupId: 0,
    reloadId: 0,
    throwId: 0,
  };
}

export function createPlayerStats() {
  return {
    deaths: 0,
    fastDeaths: 0,
    firstDeaths: 0,
    indirectKills: 0,
    pushesLanded: 0,
    timesPushed: 0,
    grabsLanded: 0,
    timesGrabbed: 0,
    airTicks: 0,
    chaosVotes: 0,
    roundsSurvived: 0,
  };
}

export function createPlayer({ id, name, color, isBot = false, appearance = null }) {
  const cleanApp = sanitizeAppearance(appearance, color || '#00e5ff');
  return {
    id,
    name: name || 'Jogador',
    color: cleanApp.outfitColor || color || '#00e5ff',
    appearance: cleanApp,
    isBot,
    connected: true,
    disconnectedAtTick: null,
    wins: 0,
    stats: createPlayerStats(),

    // Round state
    alive: true,
    health: 100,
    respawnTick: 0,
    protectedUntilTick: 0,
    tunnelCooldownUntil: 0,
    reloadTimer: 0,
    eliminatedTick: null,
    x: 640,
    y: 300,
    vx: 0,
    vy: 0,
    facing: 1,
    aimAngle: 0,
    scale: 1.0,
    mass: PHYSICS_BASE.playerMass,

    // Movement helpers
    grounded: false,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    jumpsLeft: 2,
    dropThroughTicks: 0,
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 1,
    dashDirY: 0,

    // Combat / Sabotage (zero direct damage)
    weaponId: null,
    ammo: 0,
    attackCooldown: 0,
    pushCooldown: 0,
    pushAnimTicks: 0,

    // Grab state
    grabbingId: null,
    grabbedById: null,
    grabTimer: 0,
    grabCooldown: 0,
    grabImmunityTicks: 0,
    grabEscapeProgress: 0,

    // Last saboteur tracking (for indirect kill credit)
    lastHitBy: null,
    lastHitTick: -999,

    // Posthumous Revenge (1 use per round after delay)
    revengeUsed: false,
    revengeReadyTick: null,

    // Public enemy / Magnet flags (driven by active events)
    isPublicEnemy: false,
    isMagnet: false,

    // Input dedup state
    input: createEmptyInput(),
    lastInputTick: 0,
    lastJumpId: 0,
    lastDashId: 0,
    lastFireId: 0,
    lastGrabId: 0,
    lastPickupId: 0,
    lastReloadId: 0,
    lastThrowId: 0,

    // Visual animation state
    animPhase: 0,
    hitFlashTicks: 0,
  };
}

export function resetPlayerForRound(player, spawn) {
  player.alive = true;
  player.health = 100;
  player.respawnTick = 0;
  player.protectedUntilTick = 0;
  player.tunnelCooldownUntil = 0;
  player.reloadTimer = 0;
  player.eliminatedTick = null;
  player.x = spawn.x;
  player.y = spawn.y;
  player.vx = 0;
  player.vy = 0;
  player.facing = spawn.x > 640 ? -1 : 1;
  player.aimAngle = player.facing > 0 ? 0 : Math.PI;
  player.scale = 1.0;
  player.mass = PHYSICS_BASE.playerMass;
  player.grounded = false;
  player.coyoteTimer = 0;
  player.jumpBufferTimer = 0;
  player.jumpsLeft = 2;
  player.dropThroughTicks = 0;
  player.dashTimer = 0;
  player.dashCooldown = 0;
  player.weaponId = null;
  player.ammo = 0;
  player.attackCooldown = 0;
  player.pushCooldown = 0;
  player.pushAnimTicks = 0;
  player.grabbingId = null;
  player.grabbedById = null;
  player.grabTimer = 0;
  player.grabCooldown = 0;
  player.grabImmunityTicks = 0;
  player.grabEscapeProgress = 0;
  player.lastHitBy = null;
  player.lastHitTick = -999;
  player.revengeUsed = false;
  player.revengeReadyTick = null;
  player.isPublicEnemy = false;
  player.isMagnet = false;
  player.hitFlashTicks = 0;
}

export function getPlayerHalfSize(player) {
  const s = player.scale || 1;
  return {
    hw: (PHYSICS_BASE.playerWidth * 0.5) * s,
    hh: (PHYSICS_BASE.playerHeight * 0.5) * s,
  };
}

export function applyImpulse(player, ix, iy, sourceId = null, tick = 0) {
  const invMass = 1 / Math.max(0.25, player.mass || 1);
  player.vx = clamp(player.vx + ix * invMass, -PHYSICS_BASE.maxSpeed, PHYSICS_BASE.maxSpeed);
  player.vy = clamp(player.vy + iy * invMass, -PHYSICS_BASE.maxSpeed, PHYSICS_BASE.maxSpeed);
  if (sourceId && sourceId !== player.id) {
    player.lastHitBy = sourceId;
    player.lastHitTick = tick;
    player.hitFlashTicks = 8;
  }
}

export function stepPlayerMovement(player, mods, platforms, tick, invertedGravity) {
  if (!player.alive) return;

  const inp = player.input;
  const gSign = invertedGravity ? -1 : 1;

  // Update aim angle
  if (Number.isFinite(inp.aimAngle)) {
    player.aimAngle = inp.aimAngle;
    player.facing = Math.cos(inp.aimAngle) >= 0 ? 1 : -1;
  } else if (inp.left && !inp.right) {
    player.facing = -1;
    player.aimAngle = Math.PI;
  } else if (inp.right && !inp.left) {
    player.facing = 1;
    player.aimAngle = 0;
  }

  // Decrement timers
  if (player.coyoteTimer > 0) player.coyoteTimer--;
  if (player.jumpBufferTimer > 0) player.jumpBufferTimer--;
  if (player.dropThroughTicks > 0) player.dropThroughTicks--;
  if (player.dashCooldown > 0) player.dashCooldown--;
  if (player.attackCooldown > 0) player.attackCooldown--;
  if (player.pushCooldown > 0) player.pushCooldown--;
  if (player.pushAnimTicks > 0) player.pushAnimTicks--;
  if (player.grabCooldown > 0) player.grabCooldown--;
  if (player.grabImmunityTicks > 0) player.grabImmunityTicks--;
  if (player.hitFlashTicks > 0) player.hitFlashTicks--;

  // One-shot jump buffer
  if (inp.jumpId > player.lastJumpId) {
    player.lastJumpId = inp.jumpId;
    player.jumpBufferTimer = PHYSICS_BASE.jumpBufferTicks;
    // Escape grab by mashing jump
    if (player.grabbedById) {
      player.grabEscapeProgress++;
    }
  }

  // If currently grabbed by another player, position is controlled by grabber
  if (player.grabbedById) {
    if (inp.dashId > player.lastDashId) {
      player.lastDashId = inp.dashId;
      player.grabEscapeProgress += 2;
    }
    return;
  }

  // Drop through passable platforms
  if (inp.down && player.grounded) {
    player.dropThroughTicks = 11;
  }

  // Dash (short cooldown, no invulnerability)
  if (inp.dashId > player.lastDashId) {
    player.lastDashId = inp.dashId;
    if (player.dashCooldown <= 0 && !player.grabbingId) {
      let dx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      let dy = (inp.down ? 0.5 : 0) - (inp.up ? 0.5 : 0);
      if (dx === 0 && dy === 0) {
        dx = Math.cos(player.aimAngle);
        dy = Math.sin(player.aimAngle) * 0.45;
      }
      const len = Math.hypot(dx, dy) || 1;
      player.dashDirX = dx / len;
      player.dashDirY = dy / len;
      player.dashTimer = PHYSICS_BASE.dashDurationTicks;
      player.dashCooldown = PHYSICS_BASE.dashCooldownTicks;
      const dashSpd = PHYSICS_BASE.dashSpeed * mods.speedMult;
      player.vx = player.dashDirX * dashSpd;
      player.vy = player.dashDirY * dashSpd * 0.72;
    }
  }

  const grabSlow = player.grabbingId ? 0.72 : 1.0;
  const enemyPenalty = player.isPublicEnemy ? 0.88 : 1.0;
  const maxSpd = PHYSICS_BASE.moveMaxSpeed * mods.speedMult * grabSlow * enemyPenalty;
  const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);

  if (player.dashTimer > 0) {
    player.dashTimer--;
    // Snappy exit from dash so player regains tight platforming control immediately
    if (player.dashTimer === 0) {
      player.vx *= PHYSICS_BASE.dashEndRetention;
      player.vy *= PHYSICS_BASE.dashEndRetention;
    }
  } else {
    // Variable jump height: releasing jump early gives tight, controllable short hops
    if (!inp.up && (invertedGravity ? player.vy > 220 : player.vy < -220)) {
      player.vy *= 0.82;
    }

    // Horizontal acceleration, snappy turnaround & knockback recovery
    const accel = (player.grounded ? PHYSICS_BASE.moveAccel : PHYSICS_BASE.airAccel) * mods.speedMult;
    if (moveDir !== 0) {
      const targetVx = moveDir * maxSpd;
      const reversing = (moveDir > 0 && player.vx < 0) || (moveDir < 0 && player.vx > 0);
      const turnBoost = reversing ? 1.55 : 1.0;

      if (moveDir > 0 && player.vx < targetVx) {
        player.vx = Math.min(targetVx, player.vx + accel * turnBoost * DT);
      } else if (moveDir < 0 && player.vx > targetVx) {
        player.vx = Math.max(targetVx, player.vx - accel * turnBoost * DT);
      } else {
        // Above max speed in same direction (e.g. knockback/recoil): smoothly recover control
        const recov = (player.grounded ? PHYSICS_BASE.groundFriction * mods.frictionMult : PHYSICS_BASE.airDrag * 2.1) * DT;
        player.vx += (targetVx - player.vx) * Math.min(1, recov * 0.55);
      }
    } else {
      const drag = (player.grounded ? PHYSICS_BASE.groundFriction * mods.frictionMult : PHYSICS_BASE.airDrag * 1.45) * DT;
      player.vx *= Math.max(0, 1 - drag);
      if (Math.abs(player.vx) < 8) player.vx = 0;
    }

    // Wind force (capped so player can always fight against it)
    if (mods.windForce !== 0) {
      player.vx += (mods.windForce / Math.max(0.5, player.mass)) * DT;
    }

    // Gravity
    const grav = PHYSICS_BASE.gravity * mods.gravityMult * gSign;
    player.vy += grav * DT;
    player.vy = clamp(player.vy, -PHYSICS_BASE.maxFallSpeed, PHYSICS_BASE.maxFallSpeed);
  }

  // Execute buffered jump (ground/coyote or double jump)
  if (player.jumpBufferTimer > 0) {
    const canGroundJump = player.grounded || player.coyoteTimer > 0;
    if (canGroundJump) {
      player.vy = -PHYSICS_BASE.jumpSpeed * mods.jumpMult * gSign;
      player.grounded = false;
      player.coyoteTimer = 0;
      player.jumpBufferTimer = 0;
      player.jumpsLeft = 1;
    } else if (player.jumpsLeft > 0) {
      player.vy = -PHYSICS_BASE.doubleJumpSpeed * mods.jumpMult * gSign;
      player.jumpBufferTimer = 0;
      player.jumpsLeft--;
    }
  }

  // Clamp total velocity
  player.vx = clamp(player.vx, -PHYSICS_BASE.maxSpeed, PHYSICS_BASE.maxSpeed);
  player.vy = clamp(player.vy, -PHYSICS_BASE.maxSpeed, PHYSICS_BASE.maxSpeed);

  // Integrate & resolve platform collisions
  const { hw, hh } = getPlayerHalfSize(player);
  const prevX = player.x;
  const prevY = player.y;

  player.x += player.vx * DT;
  player.y += player.vy * DT;

  const wasGrounded = player.grounded;
  player.grounded = false;
  const restitution = mods.restitution;

  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (!p.active) continue;
    const px = p.x + p.quakeX;
    const py = p.y + p.quakeY;

    // AABB overlap check
    const overlapX = player.x + hw > px && player.x - hw < px + p.w;
    const overlapY = player.y + hh > py && player.y - hh < py + p.h;
    if (!overlapX || !overlapY) continue;

    if (p.passable) {
      if (player.dropThroughTicks > 0) continue;
      if (!invertedGravity) {
        const prevBottom = prevY + hh;
        if (player.vy >= 0 && prevBottom <= py + 12) {
          player.y = py - hh;
          if (restitution > 0.35 && player.vy > 180) {
            player.vy = -player.vy * restitution;
          } else {
            player.vy = 0;
            player.grounded = true;
            player.jumpsLeft = 2;
            player.x += p.vx * DT;
          }
          if (p.unstable && p.collapseState === 'idle') {
            p.collapseState = 'warning';
            p.collapseTimer = 42;
          }
        }
      } else {
        const prevTop = prevY - hh;
        if (player.vy <= 0 && prevTop >= py + p.h - 12) {
          player.y = py + p.h + hh;
          if (restitution > 0.35 && player.vy < -180) {
            player.vy = -player.vy * restitution;
          } else {
            player.vy = 0;
            player.grounded = true;
            player.jumpsLeft = 2;
            player.x += p.vx * DT;
          }
        }
      }
      continue;
    }

    // Solid platform resolution (minimum penetration axis)
    const penLeft = (player.x + hw) - px;
    const penRight = (px + p.w) - (player.x - hw);
    const penTop = (player.y + hh) - py;
    const penBottom = (py + p.h) - (player.y - hh);
    const minPen = Math.min(penLeft, penRight, penTop, penBottom);

    if (minPen === penTop && player.vy >= 0) {
      player.y = py - hh;
      if (restitution > 0.35 && player.vy > 180) {
        player.vy = -player.vy * restitution;
      } else {
        player.vy = 0;
        if (!invertedGravity) {
          player.grounded = true;
          player.jumpsLeft = 2;
          player.x += p.vx * DT;
          if (p.conveyor) {
            player.vx += p.conveyor * DT * 6;
          }
        }
      }
    } else if (minPen === penBottom && player.vy <= 0) {
      player.y = py + p.h + hh;
      if (restitution > 0.35 && player.vy < -180) {
        player.vy = -player.vy * restitution;
      } else {
        player.vy = 0;
        if (invertedGravity) {
          player.grounded = true;
          player.jumpsLeft = 2;
          player.x += p.vx * DT;
        }
      }
    } else if (minPen === penLeft) {
      player.x = px - hw;
      player.vx = -Math.abs(player.vx) * Math.max(0.2, restitution);
    } else if (minPen === penRight) {
      player.x = px + p.w + hw;
      player.vx = Math.abs(player.vx) * Math.max(0.2, restitution);
    }
  }

  // Temporary ceiling surface during inverted gravity so players don't instantly die
  if (invertedGravity && player.y - hh < 28) {
    player.y = 28 + hh;
    player.vy = 0;
    player.grounded = true;
    player.jumpsLeft = 2;
  }

  // Coyote time when walking off ledge
  if (wasGrounded && !player.grounded && (invertedGravity ? player.vy >= 0 : player.vy <= 0) === false) {
    player.coyoteTimer = PHYSICS_BASE.coyoteTicks;
  }

  // Track air time stat
  if (!player.grounded) {
    player.stats.airTicks++;
  }

  // Procedural walk animation phase
  if (player.grounded && Math.abs(player.vx) > 25) {
    player.animPhase += Math.abs(player.vx) * DT * 0.06;
  } else {
    player.animPhase += DT * 2;
  }

  // Suppress unused variable warning for prevX
  void prevX;
  void tick;
  void getWeaponDef;
}
