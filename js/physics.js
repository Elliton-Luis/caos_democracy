// MÁ IDEIA — Authoritative 60Hz Simulation Engine
import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  TICK_RATE,
  DT,
  MATCH_DEFAULTS,
  PHYSICS_BASE,
  clamp,
} from './config.js';
import { getMapConfig, createRuntimePlatforms } from './maps.js';
import {
  createPlayer,
  resetPlayerForRound,
  stepPlayerMovement,
  applyImpulse,
  getPlayerHalfSize,
  createEmptyInput,
} from './player.js';
import { WEAPONS, CORE_WEAPON_IDS, SPAWNABLE_WEAPON_IDS, createWeaponPickup } from './weapons.js';
import {
  EVENT_CATALOG,
  getRoundRuleDef,
  createBaseModifiers,
  computeActiveModifiers,
  areEventsCompatible,
} from './events.js';
import { VotingManager } from './voting.js';
import { pickNarratorLine, computeFunnyAwards } from './narrator.js';
import { segmentRect, lineOfSight } from './geometry.js';

function createSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export class GameSimulation {
  constructor(options = {}) {
    this.rng = options.seed != null ? createSeededRng(options.seed) : Math.random;
    this.roundsToWin = options.roundsToWin || MATCH_DEFAULTS.roundsToWin;
    this.chaosIntensity = options.chaosIntensity || MATCH_DEFAULTS.chaosIntensity;
    this.trainingMode = Boolean(options.trainingMode);
    this.skipRuleVote = Boolean(options.skipRuleVote);
    this.mapId = options.mapId || MATCH_DEFAULTS.mapId;
    this.mapCfg = getMapConfig(this.mapId);

    this.tick = 0;
    this.roundNumber = 0;
    this.roundStartTick = 0;
    this.roundElapsedTicks = 0;
    this.phase = 'lobby'; // 'lobby' | 'rule_vote' | 'countdown' | 'playing' | 'round_over' | 'match_over'
    this.phaseTimerTicks = 0;
    this.roundRuleId = null;

    this.players = new Map();
    this.platforms = [];
    this.pickups = [];
    this.projectiles = [];
    this.mines = [];
    this.ropes = [];
    this.clones = [];
    this.fallingHazards = [];
    this.revengeDrops = [];
    this.grapples = [];
    this.ragdolls = [];

    this.activeEvents = [];
    this.nextEventUid = 1;
    this.mods = createBaseModifiers();
    this.voting = new VotingManager();
    this.nextVoteTick = 0;
    this.voteCooldownUntilTick = 0;
    this.nextPickupTick = 0;

    this.hazards = {
      lava: null,
      blender: null,
      spikes: [],
      movingWall: null,
      blackHole: null,
      lasers: [],
      eventShrink: 0,
      suddenDeathActive: false,
      suddenDeathShrink: 0,
      pressStates: [],
      pendulumStates: [],
    };

    this.roundWinnerId = null;
    this.roundTie = false;
    this.matchWinnerId = null;
    this.firstDeathRecorded = false;
    this.narratorBanner = { text: '', tick: 0, ttl: 0 };
    this.lastNarratorTick = -999;

    this._entityCounter = 1;
    this.visualEvents = []; // drained by host/renderer each tick
    this.soundEvents = [];  // drained & broadcast for audio sync
  }

  nextEntityId() {
    return this._entityCounter++;
  }

  pushVisualEvent(ev) {
    this.visualEvents.push({ ...ev, tick: this.tick });
  }

  pushSoundEvent(type, extra = {}) {
    this.soundEvents.push({ type, tick: this.tick, ...extra });
  }

  announce(text, ttlTicks = 180, force = false) {
    if (!force && this.tick - this.lastNarratorTick < 240) {
      return; // Avoid narrator spam; let acid humor land at key moments
    }
    this.lastNarratorTick = this.tick;
    this.narratorBanner = { text, tick: this.tick, ttl: ttlTicks };
  }

  setMap(mapId) {
    this.mapId = mapId;
    this.mapCfg = getMapConfig(mapId);
  }

  addPlayer({ id, name, color, isBot = false, appearance = null }) {
    if (this.players.has(id)) {
      const existing = this.players.get(id);
      existing.connected = true;
      existing.disconnectedAtTick = null;
      if (name) existing.name = name;
      if (color) existing.color = color;
      if (appearance) existing.appearance = appearance;
      return existing;
    }
    const p = createPlayer({ id, name, color, isBot, appearance });
    this.players.set(id, p);
    if (this.mapCfg.deathmatch && this.phase === 'playing') {
      const spawn = this.mapCfg.spawns[(this.players.size - 1) % this.mapCfg.spawns.length];
      resetPlayerForRound(p, spawn);
      this._equipSpawn(p);
    }
    return p;
  }

  removePlayer(id) {
    this.players.delete(id);
  }

  markPlayerDisconnected(id) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = false;
    p.disconnectedAtTick = this.tick;
    // Neutralize inputs immediately; do NOT grant immunity or remove from arena
    p.input = createEmptyInput();
  }

  reconnectPlayer(id) {
    const p = this.players.get(id);
    if (!p) return null;
    p.connected = true;
    p.disconnectedAtTick = null;
    p.lastInputTick = this.tick;
    return p;
  }

  setPlayerInput(id, input) {
    const p = this.players.get(id);
    if (!p || !p.connected) return false;
    if (input.seq != null && input.seq < p.input.seq) {
      return false; // Drop out-of-order stale input
    }
    p.input = {
      ...p.input,
      ...input,
      // Keep max monotonic one-shot IDs so rapid presses aren't lost
      jumpId: Math.max(p.input.jumpId || 0, input.jumpId || 0),
      dashId: Math.max(p.input.dashId || 0, input.dashId || 0),
      fireId: Math.max(p.input.fireId || 0, input.fireId || 0),
      grabId: Math.max(p.input.grabId || 0, input.grabId || 0),
      pickupId: Math.max(p.input.pickupId || 0, input.pickupId || 0),
      reloadId: Math.max(p.input.reloadId || 0, input.reloadId || 0),
      throwId: Math.max(p.input.throwId || 0, input.throwId || 0),
    };
    p.lastInputTick = this.tick;
    return true;
  }

  getAlivePlayers() {
    const out = [];
    for (const p of this.players.values()) {
      if (p.alive) out.push(p);
    }
    return out;
  }

  _equipSpawn(p) {
    p.weaponId = 'pistola';
    p.ammo = WEAPONS.pistola.ammo;
    p.protectedUntilTick = this.tick + 90;
  }

  _stepTunnels() {
    for (const p of this.getAlivePlayers()) {
      if (!p.input.down || this.tick < p.tunnelCooldownUntil) continue;
      const entrance = (this.mapCfg.tunnels || []).find((t) => Math.hypot(t.x - p.x, t.y - p.y) < 48);
      if (!entrance) continue;
      const index = p.input.right ? entrance.exits.length - 1 : 0;
      const dest = entrance.exits[index];
      const { hw, hh } = getPlayerHalfSize(p);
      const blocked = this.platforms.some((s) => s.active && !s.passable &&
        dest.x + hw > s.x && dest.x - hw < s.x + s.w && dest.y + hh > s.y && dest.y - hh < s.y + s.h);
      const occupied = this.getAlivePlayers().some((other) => other !== p && Math.hypot(other.x - dest.x, other.y - dest.y) < 50);
      if (blocked || occupied) continue;
      this.pushSoundEvent('tunnel', { x: p.x, y: p.y });
      p.x = dest.x;
      p.y = dest.y;
      p.tunnelCooldownUntil = this.tick + 75;
      this.pushSoundEvent('tunnel', { x: p.x, y: p.y });
    }
  }

  _damage(target, amount, ownerId) {
    if (!target.alive || this.tick < target.protectedUntilTick) return;
    target.health = Math.max(0, target.health - amount);
    target.lastHitBy = ownerId;
    target.lastHitTick = this.tick;
    target.hitFlashTicks = 8;
    this.pushSoundEvent('impact', { x: target.x, y: target.y });
  }

  _fireHitscan(p, def) {
    const angle = p.aimAngle + (this.rng() - 0.5) * 2 * def.spread;
    const x2 = p.x + Math.cos(angle) * def.range;
    const y2 = p.y + Math.sin(angle) * def.range;
    let nearest = 1;
    for (const wall of this.platforms) {
      if (!wall.active || wall.passable) continue;
      const t = segmentRect(p.x, p.y, x2, y2, wall);
      if (t != null) nearest = Math.min(nearest, t);
    }
    let victim = null;
    for (const other of this.getAlivePlayers()) {
      if (other === p) continue;
      const { hw, hh } = getPlayerHalfSize(other);
      const t = segmentRect(p.x, p.y, x2, y2, { x: other.x - hw, y: other.y - hh, w: hw * 2, h: hh * 2 });
      if (t != null && t < nearest) { nearest = t; victim = other; }
    }
    if (victim) this._damage(victim, def.damage, p.id);
    this.pushSoundEvent('shotgun', { x: p.x, y: p.y });
  }

  getDifficultyPhase() {
    const sec = this.roundElapsedTicks / TICK_RATE;
    if (sec < 20) return 0;
    if (sec < 45) return 1;
    return 2;
  }

  getSafeBounds() {
    const shrink = (this.hazards.eventShrink || 0) + (this.hazards.suddenDeathShrink || 0);
    return {
      left: this.mapCfg.bounds.left + shrink,
      right: this.mapCfg.bounds.right - shrink,
      top: this.mapCfg.bounds.top + shrink * 0.45,
      bottom: this.mapCfg.bounds.bottom - shrink * 0.35,
    };
  }

  startMatch(options = {}) {
    if (options.mapId) this.setMap(options.mapId);
    if (options.roundsToWin) this.roundsToWin = options.roundsToWin;
    if (options.chaosIntensity) this.chaosIntensity = options.chaosIntensity;
    this.roundNumber = 0;
    this.matchWinnerId = null;
    for (const p of this.players.values()) {
      p.wins = 0;
      p.stats = {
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
    this.startRound();
  }

  rematch() {
    this.startMatch({
      mapId: this.mapId,
      roundsToWin: this.roundsToWin,
      chaosIntensity: this.chaosIntensity,
    });
  }

  startRound() {
    this.roundNumber++;
    this.roundWinnerId = null;
    this.roundTie = false;
    this.firstDeathRecorded = false;
    this.roundElapsedTicks = 0;

    // Full cleanup of previous round entities & events
    this.roundRuleId = null;
    this.endAllActiveEvents();
    this.voting.reset();
    this.platforms = createRuntimePlatforms(this.mapCfg);
    this.pickups = [];
    this.projectiles = [];
    this.mines = [];
    this.ropes = [];
    this.clones = [];
    this.fallingHazards = [];
    this.revengeDrops = [];
    this.grapples = [];
    this.ragdolls = [];

    this.hazards = {
      lava: null,
      blender: null,
      spikes: [],
      movingWall: null,
      blackHole: null,
      lasers: [],
      eventShrink: 0,
      suddenDeathActive: false,
      suddenDeathShrink: 0,
      pressStates: (this.mapCfg.presses || []).map((pr) => ({ ...pr, state: 'idle' })),
      pendulumStates: (this.mapCfg.pendulums || []).map((pe) => ({
        ...pe,
        angle: 0,
        bobX: pe.pivotX,
        bobY: pe.pivotY + pe.length,
        vx: 0,
        vy: 0,
      })),
    };

    this.mods = createBaseModifiers();

    // Place all players at spawns
    const spawns = this.mapCfg.spawns;
    let idx = 0;
    for (const p of this.players.values()) {
      const sp = spawns[idx % spawns.length];
      resetPlayerForRound(p, sp);
      if (this.mapCfg.deathmatch) this._equipSpawn(p);
      idx++;
    }

    // Spawn 2 starter equipments
    this.spawnRandomPickup();
    this.spawnRandomPickup();

    if (this.skipRuleVote) {
      this.phase = this.trainingMode ? 'playing' : 'countdown';
      this.phaseTimerTicks = this.trainingMode ? 0 : MATCH_DEFAULTS.countdownSeconds * TICK_RATE;
      this.roundStartTick = this.tick + this.phaseTimerTicks;
    } else {
      // First thing players decide at the start of every round is the Round Rules!
      this.phase = 'rule_vote';
      this.phaseTimerTicks = MATCH_DEFAULTS.ruleVoteSeconds * TICK_RATE;
      this.voting.startRuleVote(this, MATCH_DEFAULTS.ruleVoteSeconds);
      this.pushSoundEvent('vote_start');
      this.roundStartTick = this.tick + this.phaseTimerTicks + MATCH_DEFAULTS.countdownSeconds * TICK_RATE;
    }

    const graceTicks = MATCH_DEFAULTS.graceSeconds * TICK_RATE;
    this.nextVoteTick = this.roundStartTick + graceTicks;
    this.voteCooldownUntilTick = this.roundStartTick; // Ready as soon as gameplay begins!
    this.nextPickupTick = this.roundStartTick + 2 * TICK_RATE;
  }

  endAllActiveEvents() {
    for (const ev of this.activeEvents) {
      const def = EVENT_CATALOG[ev.id];
      if (def && typeof def.onEnd === 'function') {
        def.onEnd(ev, this);
      }
    }
    this.activeEvents = [];
    this.mods = createBaseModifiers();
    for (const p of this.players.values()) {
      p.scale = 1.0;
      p.mass = PHYSICS_BASE.playerMass;
      p.isPublicEnemy = false;
      p.isMagnet = false;
    }
  }

  activateEvent(eventId, durationOverrideTicks = null) {
    const def = EVENT_CATALOG[eventId];
    if (!def) return null;

    // Allow up to 4 simultaneous catastrophes for maximum hilarious chaos!
    const maxSimultaneous = 4;
    // Remove incompatible active events cleanly if forced (e.g. training mode)
    for (let i = this.activeEvents.length - 1; i >= 0; i--) {
      if (!areEventsCompatible(eventId, this.activeEvents[i].id) || this.activeEvents[i].id === eventId) {
        const old = this.activeEvents.splice(i, 1)[0];
        const oldDef = EVENT_CATALOG[old.id];
        if (oldDef && typeof oldDef.onEnd === 'function') oldDef.onEnd(old, this);
      }
    }
    // Enforce max simultaneous events by retiring oldest
    while (this.activeEvents.length >= maxSimultaneous) {
      const oldest = this.activeEvents.shift();
      const oldDef = EVENT_CATALOG[oldest.id];
      if (oldDef && typeof oldDef.onEnd === 'function') oldDef.onEnd(oldest, this);
    }

    const dur = durationOverrideTicks != null ? durationOverrideTicks : def.durationTicks;
    const ev = {
      uid: this.nextEventUid++,
      id: def.id,
      name: def.name,
      category: def.category,
      startTick: this.tick,
      endTick: this.tick + dur,
      state: {},
    };
    this.activeEvents.push(ev);

    if (typeof def.onStart === 'function') {
      def.onStart(ev, this);
    }

    this.recomputeModifiers();
    this.pushVisualEvent({ type: 'event_start', eventId: def.id, name: def.name });
    this.pushSoundEvent('event_start', { dangerous: !!def.dangerous });
    return ev;
  }

  setRoundRule(ruleId) {
    this.roundRuleId = getRoundRuleDef(ruleId) ? ruleId : null;
    this.recomputeModifiers();
  }

  recomputeModifiers() {
    this.mods = computeActiveModifiers(this.activeEvents, this, this.roundRuleId);
    for (const p of this.players.values()) {
      p.scale = this.mods.scaleMult;
      p.mass = PHYSICS_BASE.playerMass * this.mods.massMult;
    }
  }

  castVote(playerId, optionIndex, voteId = null) {
    const res = this.voting.castVote(playerId, optionIndex, voteId, this.tick);
    if (res.ok && res.changed) {
      this.pushSoundEvent('vote_cast');
    }
    return res;
  }

  /**
   * Any player (alive or spectator) can open a pause-all democratic vote at any time,
   * subject to a 10-second global cooldown after each vote finishes.
   */
  callVote(playerId) {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing' };
    if (this.voting.current) return { ok: false, reason: 'vote-active' };
    if (this.tick < this.voteCooldownUntilTick) {
      return { ok: false, reason: 'cooldown', remainingTicks: this.voteCooldownUntilTick - this.tick };
    }
    const caller = this.players.get(playerId) || null;
    if (!caller || !caller.connected) return { ok: false, reason: 'invalid-caller' };

    const started = this.voting.startVote(this, MATCH_DEFAULTS.voteDurationSeconds, 0, caller);
    if (!started) return { ok: false, reason: 'no-options' };

    if (!this.mapCfg.deathmatch) this.phase = 'vote_pause';
    this.announce(`${caller.name}: ${pickNarratorLine('voteCalled', this.rng)}`, 210, true);
    this.pushSoundEvent('vote_start');
    return { ok: true, voteId: started.voteId };
  }

  triggerPosthumousRevenge(playerId, targetX, targetY) {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing' };
    const p = this.players.get(playerId);
    if (!p || p.alive) return { ok: false, reason: 'must-be-dead' };
    if (p.revengeUsed) return { ok: false, reason: 'already-used' };
    if (p.revengeReadyTick == null || this.tick < p.revengeReadyTick) {
      return { ok: false, reason: 'cooldown' };
    }

    const x = clamp(Number(targetX) || ARENA_WIDTH * 0.5, 80, ARENA_WIDTH - 80);
    const y = clamp(Number(targetY) || ARENA_HEIGHT * 0.5, 80, ARENA_HEIGHT - 80);

    p.revengeUsed = true;
    this.revengeDrops.push({
      id: this.nextEntityId(),
      ownerId: p.id,
      color: p.color,
      x,
      y,
      warnTicks: PHYSICS_BASE.revengeTelegraphTicks,
      maxWarnTicks: PHYSICS_BASE.revengeTelegraphTicks,
      radius: PHYSICS_BASE.revengeRadius,
      force: PHYSICS_BASE.revengeForce,
    });

    this.announce(pickNarratorLine('revenge', this.rng), 180);
    this.pushSoundEvent('alert');
    return { ok: true };
  }

  spawnRandomPickup(forcedWeaponId = null) {
    if (this.pickups.length >= 10) return null;
    const ruleDef = this.roundRuleId ? getRoundRuleDef(this.roundRuleId) : null;
    const pool = (ruleDef && ruleDef.weaponPool)
      ? ruleDef.weaponPool
      : (this.chaosIntensity === 'irresponsavel' ? SPAWNABLE_WEAPON_IDS : CORE_WEAPON_IDS);
    const wid = forcedWeaponId || pool[Math.floor(this.rng() * pool.length)];
    const validPlats = this.platforms.filter((p) => !p.isWall && p.active && p.w >= 100);
    let x = ARENA_WIDTH * 0.5;
    let y = 160;
    if (validPlats.length > 0) {
      const plat = validPlats[Math.floor(this.rng() * validPlats.length)];
      x = plat.x + 28 + this.rng() * Math.max(10, plat.w - 56);
      y = plat.y - 26;
    }
    const pk = createWeaponPickup(this.nextEntityId(), wid, x, y);
    this.pickups.push(pk);
    return pk;
  }

  // ==================== MAIN 60Hz TICK ====================
  step() {
    this.tick++;
    this.visualEvents = [];
    this.soundEvents = [];

    if (this.narratorBanner.ttl > 0) {
      this.narratorBanner.ttl--;
    }

    if (this.phase === 'lobby' || this.phase === 'match_over') {
      return;
    }

    if (this.phase === 'rule_vote') {
      this.phaseTimerTicks--;
      this._stepPlatforms();
      for (const p of this.players.values()) {
        if (p.isBot && this.voting.current && this.voting.current.votes[p.id] == null && this.tick % 20 === 0) {
          this.castVote(p.id, Math.floor(this.rng() * this.voting.current.options.length), this.voting.current.voteId);
        }
      }
      if (this.phaseTimerTicks <= 0 || this.voting.allEligibleVoted()) {
        const res = this.voting.closeVote(this.rng);
        if (res && res.winnerEventId) {
          this.setRoundRule(res.winnerEventId);
          const ruleDef = getRoundRuleDef(res.winnerEventId);
          if (ruleDef) {
            this.announce(`REGRA DO ROUND: ${ruleDef.name} — ${ruleDef.desc}`, 210, true);
          }
          this.pushSoundEvent('vote_result');
        }
        this.voting.reset();
        this.phase = 'countdown';
        this.phaseTimerTicks = MATCH_DEFAULTS.countdownSeconds * TICK_RATE;
        this.roundStartTick = this.tick + this.phaseTimerTicks;
        this.voteCooldownUntilTick = this.roundStartTick;
        this.nextVoteTick = this.roundStartTick + MATCH_DEFAULTS.graceSeconds * TICK_RATE;
        this.nextPickupTick = this.roundStartTick + 2 * TICK_RATE;
      }
      return;
    }

    if (this.phase === 'vote_pause' || (this.mapCfg.deathmatch && this.phase === 'playing' && this.voting.current)) {
      // Everything in the arena freezes dramatically while everyone votes!
      const v = this.voting.current;
      if (!v) {
        this.phase = 'playing';
        return;
      }
      for (const p of this.players.values()) {
        if (p.isBot && v.votes[p.id] == null && this.tick % 22 === 0) {
          this.castVote(p.id, Math.floor(this.rng() * v.options.length), v.voteId);
        }
      }
      if (this.tick >= v.endTick || this.voting.allEligibleVoted()) {
        const res = this.voting.closeVote(this.rng);
        if (res && res.winnerEventId) {
          const winDef = EVENT_CATALOG[res.winnerEventId];
          if (winDef && winDef.dangerous) {
            for (const [pid, choiceIdx] of Object.entries(v.votes)) {
              if (choiceIdx === res.winnerIndex) {
                const pl = this.players.get(pid);
                if (pl) pl.stats.chaosVotes++;
              }
            }
            if (res.totalVotes > 0) {
              this.announce(`${winDef.name}! ${pickNarratorLine('dangerVote', this.rng)}`, 200, true);
            }
          } else if (winDef) {
            this.announce(`${winDef.name}! ${winDef.desc}`, 180, true);
          }
          this.voting.reset();
          this.activateEvent(res.winnerEventId);
          this.pushSoundEvent('vote_result');
        } else {
          this.voting.reset();
        }
        // Enforce 10-second cooldown before the next vote can be called
        this.voteCooldownUntilTick = this.tick + MATCH_DEFAULTS.voteCooldownSeconds * TICK_RATE;
        this.phase = 'playing';
      }
      if (!this.mapCfg.deathmatch) return;
    }

    if (this.phase === 'countdown') {
      this.phaseTimerTicks--;
      this._stepPlatforms();
      if (this.phaseTimerTicks <= 0) {
        this.phase = 'playing';
        if (this.mapCfg.deathmatch) for (const p of this.players.values()) p.protectedUntilTick = this.tick + 90;
        this.pushSoundEvent('round_start');
      }
      return;
    }

    if (this.phase === 'round_over') {
      this.phaseTimerTicks--;
      this._stepRagdolls();
      if (this.phaseTimerTicks <= 0) {
        if (this.matchWinnerId) {
          this.phase = 'match_over';
        } else {
          this.startRound();
        }
      }
      return;
    }

    // === PHASE === 'playing' ===
    this.roundElapsedTicks++;

    if (this.mapCfg.deathmatch) {
      for (const p of this.players.values()) {
        if (!p.alive && this.tick >= p.respawnTick && p.connected) {
          const living = this.getAlivePlayers();
          const spawn = this.mapCfg.spawns.reduce((best, sp) => {
            const distance = living.length ? Math.min(...living.map((other) => Math.hypot(sp.x - other.x, sp.y - other.y))) : Infinity;
            return distance > best.distance ? { sp, distance } : best;
          }, { sp: this.mapCfg.spawns[0], distance: -1 }).sp;
          resetPlayerForRound(p, spawn);
          this._equipSpawn(p);
        }
      }
      if (this.roundElapsedTicks >= 300 * TICK_RATE || [...this.players.values()].some((p) => p.wins >= 25)) {
        const ranked = [...this.players.values()].sort((a, b) => b.wins - a.wins);
        this.matchWinnerId = ranked.length && (ranked.length === 1 || ranked[0].wins > ranked[1].wins) ? ranked[0].id : null;
        this.phase = 'match_over';
        return;
      }
    }

    // 1. Neutralize stale inputs from timed-out/disconnected players (> 1.5s without input in online)
    for (const p of this.players.values()) {
      if (!p.connected) {
        p.input.left = false;
        p.input.right = false;
        p.input.down = false;
        p.input.fire = false;
      }
    }

    // 2. Step Bots (in local training mode)
    for (const p of this.players.values()) {
      if (p.isBot) this._stepBotAI(p);
    }

    // 3. Step Voting & Events lifecycle
    this._stepVotingAndEvents();

    // 4. Sudden Death after 90 seconds
    if (!this.mapCfg.deathmatch && !this.trainingMode && this.roundElapsedTicks >= MATCH_DEFAULTS.suddenDeathSeconds * TICK_RATE) {
      if (!this.hazards.suddenDeathActive) {
        this.hazards.suddenDeathActive = true;
        this.announce(pickNarratorLine('suddenDeath', this.rng), 240, true);
        this.pushSoundEvent('sudden_death');
      }
      this.hazards.suddenDeathShrink = Math.min(
        ARENA_WIDTH * 0.48,
        this.hazards.suddenDeathShrink + 34 * DT
      );
    }

    // 5. Periodic weapon spawns (faster as round escalates or under "Só arma roubada")
    if (this.tick >= this.nextPickupTick) {
      const phase = this.getDifficultyPhase();
      const ruleDef = this.roundRuleId ? getRoundRuleDef(this.roundRuleId) : null;
      const rateMult = (ruleDef && ruleDef.pickupRateMult) || 1.0;
      const intervalSec = (phase === 0 ? 7.0 : phase === 1 ? 5.2 : 4.2) / rateMult;
      this.nextPickupTick = this.tick + Math.round(intervalSec * TICK_RATE);
      this.spawnRandomPickup();
    }

    // 6. Step platforms, presses, pendulums
    this._stepPlatforms();
    this._stepPressesAndPendulums();

    // 7. Step player movement, actions (push, grab, weapons, pickup, throw)
    this.recomputeModifiers();
    for (const p of this.players.values()) {
      stepPlayerMovement(p, this.mods, this.platforms, this.tick, this.mods.invertedGravity);
      if (this.mapCfg.deathmatch && p.alive && p.grounded && Math.abs(p.vx) > 100 && this.tick % 22 === 0) {
        this.pushSoundEvent('footstep', { x: p.x, y: p.y });
      }
    }
    if (this.mapCfg.deathmatch) this._stepTunnels();
    this._stepGrabs();
    this._stepPlayerActions();
    this._stepRopes();
    this._stepPlayerCollisions();

    // 8. Step pickups, projectiles, mines, grapples, clones, falling hazards, revenge drops
    this._stepPickups();
    this._stepProjectiles();
    this._stepMines();
    this._stepGrapples();
    this._stepClones();
    this._stepFallingHazards();
    this._stepRevengeDrops();
    this._stepRagdolls();

    // 9. Check eliminations (all in the same tick so simultaneous deaths = tie!)
    this._checkEliminations();
  }

  _stepVotingAndEvents() {
    // Expire finished events & run active event ticks
    let eventsChanged = false;
    for (let i = this.activeEvents.length - 1; i >= 0; i--) {
      const ev = this.activeEvents[i];
      const def = EVENT_CATALOG[ev.id];
      if (this.tick >= ev.endTick) {
        this.activeEvents.splice(i, 1);
        if (def && typeof def.onEnd === 'function') def.onEnd(ev, this);
        eventsChanged = true;
      } else if (def && typeof def.onTick === 'function') {
        def.onTick(ev, this);
      }
    }
    if (eventsChanged) {
      this.recomputeModifiers();
    }
  }

  _stepPlatforms() {
    const t = this.tick * DT;
    for (const p of this.platforms) {
      const prevX = p.x;
      const prevY = p.y;
      if (p.move) {
        const offset = Math.sin(t * p.move.speed + p.move.phase) * p.move.amp;
        if (p.move.axis === 'x') p.x = p.baseX + offset;
        if (p.move.axis === 'y') p.y = p.baseY + offset;
      }
      p.vx = (p.x - prevX) / DT;
      p.vy = (p.y - prevY) / DT;

      // Collapsible/depressed platforms
      if (p.collapseState === 'warning') {
        p.collapseTimer--;
        if (p.collapseTimer <= 0) {
          p.collapseState = 'gone';
          p.active = false;
          p.respawnTimer = 210; // 3.5s gone
        }
      } else if (p.collapseState === 'gone') {
        p.respawnTimer--;
        if (p.respawnTimer <= 0) {
          p.collapseState = 'idle';
          p.active = true;
        }
      }
    }
  }

  _stepPressesAndPendulums() {
    for (const pr of this.hazards.pressStates) {
      const cycle = (this.tick + (pr.offsetTicks || 0)) % pr.periodTicks;
      if (cycle < pr.periodTicks - pr.warnTicks - pr.activeTicks) {
        pr.state = 'idle';
      } else if (cycle < pr.periodTicks - pr.activeTicks) {
        pr.state = 'warning';
      } else {
        pr.state = 'active';
      }
    }

    const t = this.tick * DT;
    for (const pe of this.hazards.pendulumStates) {
      const prevX = pe.bobX;
      const prevY = pe.bobY;
      pe.angle = Math.sin(t * pe.speed + pe.phase) * pe.maxAngle;
      pe.bobX = pe.pivotX + Math.sin(pe.angle) * pe.length;
      pe.bobY = pe.pivotY + Math.cos(pe.angle) * pe.length;
      pe.vx = (pe.bobX - prevX) / DT;
      pe.vy = (pe.bobY - prevY) / DT;

      // Pendulum applies strong knockback (non-lethal direct hit, sends you flying!)
      for (const p of this.getAlivePlayers()) {
        const dx = p.x - pe.bobX;
        const dy = p.y - pe.bobY;
        const d = Math.hypot(dx, dy) || 1;
        if (d < pe.radius + PHYSICS_BASE.playerRadius * p.scale) {
          applyImpulse(p, (dx / d) * 480 + pe.vx * 0.7, (dy / d) * 320 - 180, null, this.tick);
          this.pushSoundEvent('impact');
        }
      }
    }
  }

  _stepGrabs() {
    for (const p of this.players.values()) {
      if (!p.alive) {
        if (p.grabbingId) {
          const v = this.players.get(p.grabbingId);
          if (v) v.grabbedById = null;
          p.grabbingId = null;
        }
        continue;
      }

      if (p.grabbingId) {
        const victim = this.players.get(p.grabbingId);
        if (!victim || !victim.alive || victim.grabbedById !== p.id) {
          p.grabbingId = null;
          continue;
        }
        p.grabTimer++;
        // Hold victim slightly in front/above grabber
        victim.x = p.x + Math.cos(p.aimAngle) * 28;
        victim.y = p.y - 10 + Math.sin(p.aimAngle) * 14;
        victim.vx = p.vx;
        victim.vy = p.vy;

        // Release on timeout or victim escape mashing
        if (p.grabTimer >= PHYSICS_BASE.grabMaxTicks || victim.grabEscapeProgress >= PHYSICS_BASE.grabEscapePresses) {
          this._releaseGrab(p, victim, false);
        }
      }
    }
  }

  _releaseGrab(grabber, victim, throwVictim) {
    grabber.grabbingId = null;
    grabber.grabTimer = 0;
    grabber.grabCooldown = PHYSICS_BASE.grabCooldownTicks;

    victim.grabbedById = null;
    victim.grabEscapeProgress = 0;
    victim.grabImmunityTicks = PHYSICS_BASE.grabImmunityTicks;

    if (throwVictim) {
      const fx = Math.cos(grabber.aimAngle) * PHYSICS_BASE.grabThrowForce;
      const fy = Math.sin(grabber.aimAngle) * PHYSICS_BASE.grabThrowForce - 160;
      applyImpulse(victim, fx, fy, grabber.id, this.tick);
      grabber.stats.pushesLanded++;
      victim.stats.timesPushed++;
      this.pushSoundEvent('push');
      this.pushVisualEvent({ type: 'burst', x: victim.x, y: victim.y, color: grabber.color });
    } else {
      // Escaped: knock both slightly apart
      applyImpulse(victim, Math.cos(grabber.aimAngle) * 260, -220, null, this.tick);
      applyImpulse(grabber, -Math.cos(grabber.aimAngle) * 220, -140, null, this.tick);
    }
  }

  _stepPlayerActions() {
    for (const p of this.players.values()) {
      if (!p.alive || p.grabbedById) continue;
      const inp = p.input;

      // Pickup weapon (E)
      if (inp.pickupId > p.lastPickupId) {
        p.lastPickupId = inp.pickupId;
        this._tryPickupWeapon(p);
      }

      // Throw weapon (Q)
      if (inp.throwId > p.lastThrowId) {
        p.lastThrowId = inp.throwId;
        this._tryThrowWeapon(p);
      }

      // Grab or Throw grabbed victim (RMB)
      if (inp.grabId > p.lastGrabId) {
        p.lastGrabId = inp.grabId;
        if (p.grabbingId) {
          const victim = this.players.get(p.grabbingId);
          if (victim) this._releaseGrab(p, victim, true);
        } else if (p.grabCooldown <= 0) {
          this._tryGrab(p);
        }
      }

      // Attack / Push / Fire (LMB)
      const firePressed = inp.fireId > p.lastFireId;
      if (firePressed) p.lastFireId = inp.fireId;

      if (p.grabbingId && firePressed) {
        const victim = this.players.get(p.grabbingId);
        if (victim) this._releaseGrab(p, victim, true);
        continue;
      }

      const wDef = p.weaponId ? WEAPONS[p.weaponId] : null;
      if (this.mapCfg.deathmatch && wDef && inp.reloadId > p.lastReloadId) {
        p.lastReloadId = inp.reloadId;
        if (p.ammo < wDef.ammo && p.reloadTimer <= 0) p.reloadTimer = wDef.reloadTicks || 100;
      }
      if (this.mapCfg.deathmatch && wDef && (p.ammo <= 0 || p.reloadTimer > 0)) {
        if (p.reloadTimer <= 0) p.reloadTimer = wDef.reloadTicks || 100;
        if (--p.reloadTimer <= 0) p.ammo = wDef.ammo;
        continue;
      }
      if (wDef && p.ammo > 0) {
        const wantFire = wDef.continuous ? inp.fire : firePressed;
        if (wantFire && p.attackCooldown <= 0) {
          this._fireWeapon(p, wDef);
        }
      } else if (firePressed && p.pushCooldown <= 0) {
        this._doUnarmedPush(p);
      }
    }
  }

  _tryPickupWeapon(p) {
    let bestIdx = -1;
    let bestDist = 66;
    for (let i = 0; i < this.pickups.length; i++) {
      const pk = this.pickups[i];
      if (pk.throwTicks > 0 && pk.thrownBy === p.id) continue;
      const d = Math.hypot(pk.x - p.x, pk.y - p.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return;

    const pk = this.pickups.splice(bestIdx, 1)[0];
    // Drop previous weapon if holding one
    if (p.weaponId && p.ammo > 0) {
      this.pickups.push({
        id: this.nextEntityId(),
        weaponId: p.weaponId,
        ammo: p.ammo,
        x: p.x,
        y: p.y - 12,
        vx: -p.facing * 120,
        vy: -180,
        thrownBy: p.id,
        throwTicks: 15,
        radius: 16,
      });
    }
    p.weaponId = pk.weaponId;
    p.ammo = pk.ammo;
    p.reloadTimer = 0;
    this.pushSoundEvent('pickup');
  }

  _tryThrowWeapon(p) {
    if (!p.weaponId) return;
    const wid = p.weaponId;
    const ammo = p.ammo;
    p.weaponId = null;
    p.ammo = 0;
    this.pickups.push({
      id: this.nextEntityId(),
      weaponId: wid,
      ammo,
      x: p.x + Math.cos(p.aimAngle) * 26,
      y: p.y + Math.sin(p.aimAngle) * 26,
      vx: Math.cos(p.aimAngle) * 760,
      vy: Math.sin(p.aimAngle) * 760 - 90,
      thrownBy: p.id,
      throwTicks: 42,
      radius: 16,
    });
    this.pushSoundEvent('push');
  }

  _tryGrab(p) {
    let best = null;
    let bestDist = PHYSICS_BASE.grabRange * p.scale;
    for (const other of this.getAlivePlayers()) {
      if (other.id === p.id) continue;
      if (other.grabbedById || other.grabImmunityTicks > 0) continue;
      const d = Math.hypot(other.x - p.x, other.y - p.y);
      if (d < bestDist) {
        bestDist = d;
        best = other;
      }
    }
    if (!best) return;
    // Cancel victim's own grab if they were grabbing someone
    if (best.grabbingId) {
      const third = this.players.get(best.grabbingId);
      if (third) third.grabbedById = null;
      best.grabbingId = null;
    }
    p.grabbingId = best.id;
    p.grabTimer = 0;
    best.grabbedById = p.id;
    best.grabEscapeProgress = 0;
    p.stats.grabsLanded++;
    best.stats.timesGrabbed++;
    this.pushSoundEvent('grab');
  }

  _doUnarmedPush(p) {
    p.pushCooldown = Math.max(6, Math.round(PHYSICS_BASE.pushCooldownTicks * this.mods.pushCooldownMult));
    p.pushAnimTicks = 10;
    const ax = Math.cos(p.aimAngle);
    const ay = Math.sin(p.aimAngle);
    let hitAny = false;

    for (const other of this.getAlivePlayers()) {
      if (other.id === p.id) continue;
      const dx = other.x - p.x;
      const dy = other.y - p.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist <= PHYSICS_BASE.pushRange * p.scale + 18 * other.scale) {
        const dot = (dx * ax + dy * ay) / dist;
        if (dot > 0.15 || dist < 34) {
          applyImpulse(other, ax * PHYSICS_BASE.pushForce, ay * PHYSICS_BASE.pushForce - 150, p.id, this.tick);
          p.stats.pushesLanded++;
          other.stats.timesPushed++;
          hitAny = true;
          this.pushVisualEvent({ type: 'burst', x: other.x, y: other.y, color: p.color });
        }
      }
    }
    this.pushSoundEvent(hitAny ? 'impact' : 'push');
  }

  _fireWeapon(p, def) {
    p.attackCooldown = def.cooldownTicks;
    p.ammo = Math.max(0, p.ammo - 1);
    if (this.mapCfg.deathmatch) p.protectedUntilTick = 0;

    const ax = Math.cos(p.aimAngle);
    const ay = Math.sin(p.aimAngle);
    const recoil = (def.recoil || 0) * this.mods.recoilMult;
    if (recoil > 0) {
      applyImpulse(p, -ax * recoil, -ay * recoil, null, this.tick);
    }

    if (def.hitscan) {
      this._fireHitscan(p, def);
    } else if (def.id === 'escopeta') {
      for (const other of this.getAlivePlayers()) {
        if (other.id === p.id) continue;
        if (this.mapCfg.deathmatch && this.tick < other.protectedUntilTick) continue;
        const dx = other.x - p.x;
        const dy = other.y - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist <= def.range) {
          const angleDiff = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - p.aimAngle), Math.cos(Math.atan2(dy, dx) - p.aimAngle)));
          if (angleDiff <= def.coneRad && (!this.mapCfg.deathmatch || lineOfSight(p.x, p.y, other.x, other.y, this.platforms))) {
            const falloff = 1 - (dist / def.range) * 0.45;
            if (this.mapCfg.deathmatch) this._damage(other, Math.round(70 * falloff), p.id);
            applyImpulse(other, ax * def.knockback * falloff, ay * def.knockback * falloff - 140, p.id, this.tick);
            p.stats.pushesLanded++;
            other.stats.timesPushed++;
          }
        }
      }
      this.pushVisualEvent({ type: 'cone', x: p.x, y: p.y, angle: p.aimAngle, range: def.range, color: def.color });
      this.pushVisualEvent({ type: 'shake', intensity: 6 });
      this.pushSoundEvent('shotgun', { x: p.x, y: p.y });
    } else if (def.id === 'foguetes') {
      this.projectiles.push({
        id: this.nextEntityId(),
        kind: 'rocket',
        ownerId: p.id,
        x: p.x + ax * 26,
        y: p.y + ay * 26,
        vx: ax * def.projectileSpeed,
        vy: ay * def.projectileSpeed,
        radius: 8,
        ttl: 180,
        blastRadius: def.explosionRadius,
        blastForce: def.explosionForce,
        color: def.color,
      });
      this.pushSoundEvent('rocket', { x: p.x, y: p.y });
    } else if (def.id === 'martelo' || def.id === 'martelo_escolhido') {
      p.pushAnimTicks = 14;
      for (const other of this.getAlivePlayers()) {
        if (other.id === p.id) continue;
        const dx = other.x - p.x;
        const dy = other.y - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist <= def.range * p.scale) {
          applyImpulse(other, ax * def.knockback, ay * def.knockback - 240, p.id, this.tick);
          p.stats.pushesLanded++;
          other.stats.timesPushed++;
          this.pushVisualEvent({ type: 'burst', x: other.x, y: other.y, color: def.color });
          this.pushVisualEvent({ type: 'shake', intensity: 8 });
        }
      }
      this.pushSoundEvent('hammer');
    } else if (def.id === 'soprador') {
      for (const other of this.getAlivePlayers()) {
        if (other.id === p.id) continue;
        const dx = other.x - p.x;
        const dy = other.y - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist <= def.range) {
          const angleDiff = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - p.aimAngle), Math.cos(Math.atan2(dy, dx) - p.aimAngle)));
          if (angleDiff <= def.coneRad) {
            applyImpulse(other, ax * def.knockback, ay * def.knockback - 10, p.id, this.tick);
          }
        }
      }
      if (this.tick % 4 === 0) {
        this.pushVisualEvent({ type: 'wind_puff', x: p.x + ax * 24, y: p.y + ay * 24, angle: p.aimAngle, color: def.color });
      }
    } else if (def.id === 'gancho') {
      // Raycast along aimAngle for nearest player or platform surface
      let hitTarget = null;
      let bestDist = def.range;
      let hitX = p.x + ax * def.range;
      let hitY = p.y + ay * def.range;

      for (const other of this.getAlivePlayers()) {
        if (other.id === p.id) continue;
        const d = pointToSegmentDist(other.x, other.y, p.x, p.y, hitX, hitY);
        const distToP = Math.hypot(other.x - p.x, other.y - p.y);
        if (d < 28 * other.scale && distToP < bestDist) {
          bestDist = distToP;
          hitTarget = { type: 'player', player: other };
          hitX = other.x;
          hitY = other.y;
        }
      }

      if (!hitTarget) {
        // Sample along ray for platform hit
        for (let step = 28; step <= def.range; step += 14) {
          const rx = p.x + ax * step;
          const ry = p.y + ay * step;
          for (const plat of this.platforms) {
            if (!plat.active) continue;
            if (rx >= plat.x && rx <= plat.x + plat.w && ry >= plat.y && ry <= plat.y + plat.h) {
              hitTarget = { type: 'surface', x: rx, y: ry };
              hitX = rx;
              hitY = ry;
              break;
            }
          }
          if (hitTarget) break;
        }
      }

      if (hitTarget) {
        if (hitTarget.type === 'player') {
          const other = hitTarget.player;
          const dx = p.x - other.x;
          const dy = p.y - other.y;
          const d = Math.hypot(dx, dy) || 1;
          applyImpulse(other, (dx / d) * def.pullForce, (dy / d) * def.pullForce - 120, p.id, this.tick);
          p.stats.pushesLanded++;
          other.stats.timesPushed++;
        } else {
          const dx = hitX - p.x;
          const dy = hitY - p.y;
          const d = Math.hypot(dx, dy) || 1;
          applyImpulse(p, (dx / d) * def.pullForce, (dy / d) * def.pullForce - 110, null, this.tick);
        }
        this.grapples.push({ x1: p.x, y1: p.y, x2: hitX, y2: hitY, ttl: 12, color: def.color });
        this.pushSoundEvent('hook');
      }
    } else if (def.id === 'gravitacional') {
      const fx = p.x + ax * 140;
      const fy = p.y + ay * 140;
      for (const other of this.getAlivePlayers()) {
        if (other.id === p.id) continue;
        const dx = fx - other.x;
        const dy = fy - other.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < def.range) {
          applyImpulse(other, (dx / d) * def.pullForce, (dy / d) * def.pullForce, p.id, this.tick);
        }
      }
      for (const pk of this.pickups) {
        const dx = fx - pk.x;
        const dy = fy - pk.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < def.range) {
          pk.vx += (dx / d) * 45;
          pk.vy += (dy / d) * 45;
        }
      }
      if (this.tick % 4 === 0) {
        this.pushVisualEvent({ type: 'grav_ring', x: fx, y: fy, color: def.color });
      }
    } else if (def.id === 'troca') {
      this.projectiles.push({
        id: this.nextEntityId(),
        kind: 'swap',
        ownerId: p.id,
        x: p.x + ax * 24,
        y: p.y + ay * 24,
        vx: ax * def.projectileSpeed,
        vy: ay * def.projectileSpeed,
        radius: 9,
        ttl: 90,
        color: def.color,
      });
      this.pushSoundEvent('swap');
    } else if (def.id === 'mina') {
      this.mines.push({
        id: this.nextEntityId(),
        ownerId: p.id,
        x: p.x + ax * 28,
        y: p.y + 10,
        vx: ax * 160,
        vy: -80,
        armTicks: def.armTicks,
        triggerRadius: def.triggerRadius,
        blastRadius: def.blastRadius,
        blastForce: def.blastForce,
        grounded: false,
      });
      this.pushSoundEvent('pickup');
    }
  }

  _stepRopes() {
    for (const r of this.ropes) {
      const a = this.players.get(r.aId);
      const b = this.players.get(r.bId);
      if (!a || !b || !a.alive || !b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist > r.maxLen) {
        const excess = dist - r.maxLen;
        const nx = dx / dist;
        const ny = dy / dist;
        const pull = Math.min(480, excess * 8.5);
        applyImpulse(a, nx * pull * DT * 16, ny * pull * DT * 16, b.id, this.tick);
        applyImpulse(b, -nx * pull * DT * 16, -ny * pull * DT * 16, a.id, this.tick);
      }
    }
  }

  _stepPlayerCollisions() {
    const alive = this.getAlivePlayers();
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        if (a.grabbingId === b.id || b.grabbingId === a.id) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = (PHYSICS_BASE.playerRadius * a.scale) + (PHYSICS_BASE.playerRadius * b.scale);
        const dist = Math.hypot(dx, dy) || 0.01;
        if (dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          // Elastic bump (amplified by Fisica de Gelatina)
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const e = Math.max(0.35, this.mods.restitution);
            const jImp = -(1 + e) * velAlongNormal * 0.5;
            applyImpulse(a, -jImp * nx, -jImp * ny, b.id, this.tick);
            applyImpulse(b, jImp * nx, jImp * ny, a.id, this.tick);
          }
        }
      }
    }
  }

  _stepPickups() {
    const gSign = this.mods.invertedGravity ? -1 : 1;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      if (pk.throwTicks > 0) pk.throwTicks--;
      pk.vy += PHYSICS_BASE.gravity * 0.65 * this.mods.gravityMult * gSign * DT;
      pk.x += pk.vx * DT;
      pk.y += pk.vy * DT;
      pk.vx *= 0.985;

      // Collide with platforms
      for (const plat of this.platforms) {
        if (!plat.active) continue;
        if (
          pk.x + pk.radius > plat.x &&
          pk.x - pk.radius < plat.x + plat.w &&
          pk.y + pk.radius > plat.y &&
          pk.y - pk.radius < plat.y + plat.h
        ) {
          if (pk.vy > 0 && pk.y - pk.vy * DT <= plat.y + 8) {
            pk.y = plat.y - pk.radius;
            pk.vy = -pk.vy * 0.35;
            pk.vx *= 0.8;
          }
        }
      }

      // Thrown weapon knocks back opponents!
      if (pk.throwTicks > 0) {
        for (const p of this.getAlivePlayers()) {
          if (p.id === pk.thrownBy) continue;
          if (Math.hypot(p.x - pk.x, p.y - pk.y) < pk.radius + PHYSICS_BASE.playerRadius * p.scale) {
            applyImpulse(p, pk.vx * 0.72, pk.vy * 0.5 - 160, pk.thrownBy, this.tick);
            const thrower = this.players.get(pk.thrownBy);
            if (thrower) thrower.stats.pushesLanded++;
            p.stats.timesPushed++;
            pk.vx = -pk.vx * 0.35;
            pk.vy = -180;
            pk.throwTicks = 0;
            this.pushSoundEvent('impact');
            break;
          }
        }
      }

      // Remove if fallen out of arena
      if (pk.y > (this.mapCfg.height || ARENA_HEIGHT) + 120 || pk.y < -200) {
        this.pickups.splice(i, 1);
      }
    }
  }

  _stepProjectiles() {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.ttl--;
      const oldX = pr.x;
      const oldY = pr.y;
      pr.x += pr.vx * DT;
      pr.y += pr.vy * DT;

      let hit = pr.ttl <= 0 || pr.x < -50 || pr.x > (this.mapCfg.width || ARENA_WIDTH) + 50 || pr.y < -50 || pr.y > (this.mapCfg.height || ARENA_HEIGHT) + 50;
      let hitPlayer = null;

      if (!hit) {
        let nearest = 1;
        for (const plat of this.platforms) {
          if (!plat.active) continue;
          const collision = segmentRect(oldX, oldY, pr.x, pr.y, plat);
          if (collision != null && collision < nearest) { nearest = collision; hit = true; }
        }
        for (const p of this.getAlivePlayers()) {
          if (p.id === pr.ownerId && (pr.ttl > 170 || pr.kind === 'swap')) continue;
          const radius = pr.radius + PHYSICS_BASE.playerRadius * p.scale;
          const collision = segmentRect(oldX, oldY, pr.x, pr.y, { x: p.x - radius, y: p.y - radius, w: 2 * radius, h: 2 * radius });
          if (collision != null && collision < nearest) { nearest = collision; hit = true; hitPlayer = p; }
        }
        if (hit) {
          const safe = Math.max(0, nearest - 0.01);
          pr.x = oldX + (pr.x - oldX) * safe;
          pr.y = oldY + (pr.y - oldY) * safe;
        }
      }

      if (hit) {
        if (pr.kind === 'rocket') {
          this._radialBlast(pr.x, pr.y, pr.blastRadius, pr.blastForce, pr.ownerId, pr.color);
        } else if (pr.kind === 'swap' && hitPlayer) {
          const owner = this.players.get(pr.ownerId);
          if (owner && owner.alive) {
            const ox = owner.x;
            const oy = owner.y;
            owner.x = hitPlayer.x;
            owner.y = hitPlayer.y;
            hitPlayer.x = ox;
            hitPlayer.y = oy;
            owner.grabbingId = null;
            owner.grabbedById = null;
            hitPlayer.grabbingId = null;
            hitPlayer.grabbedById = null;
            hitPlayer.lastHitBy = owner.id;
            hitPlayer.lastHitTick = this.tick;
            this.pushVisualEvent({ type: 'burst', x: owner.x, y: owner.y, color: pr.color });
            this.pushVisualEvent({ type: 'burst', x: hitPlayer.x, y: hitPlayer.y, color: pr.color });
            this.pushSoundEvent('swap');
          }
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  _radialBlast(x, y, radius, force, sourceId, color = '#ff6b35') {
    for (const p of this.getAlivePlayers()) {
      const dx = p.x - x;
      const dy = p.y - y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist <= radius) {
        if (this.mapCfg.deathmatch && p.id !== sourceId &&
            (this.tick < p.protectedUntilTick || !lineOfSight(x, y, p.x, p.y, this.platforms))) continue;
        const factor = 1 - (dist / radius) * 0.55;
        if (this.mapCfg.deathmatch && p.id !== sourceId) this._damage(p, Math.round(85 * factor), sourceId);
        const mult = p.id === sourceId ? 0.92 : 1.0; // allows awesome rocket jumps!
        applyImpulse(p, (dx / dist) * force * factor * mult, (dy / dist) * force * factor * mult - 130, sourceId, this.tick);
        if (p.id !== sourceId) {
          const src = this.players.get(sourceId);
          if (src) src.stats.pushesLanded++;
          p.stats.timesPushed++;
        }
      }
    }
    this.pushVisualEvent({ type: 'explosion', x, y, radius, color });
    this.pushVisualEvent({ type: 'shake', intensity: 9 });
    this.pushSoundEvent('explosion', { x, y });
  }

  _stepMines() {
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      if (m.armTicks > 0) m.armTicks--;
      if (!m.grounded) {
        m.vy += PHYSICS_BASE.gravity * 0.7 * DT;
        m.x += m.vx * DT;
        m.y += m.vy * DT;
        for (const plat of this.platforms) {
          if (!plat.active) continue;
          if (m.x > plat.x && m.x < plat.x + plat.w && m.y + 8 >= plat.y && m.y - 8 <= plat.y + plat.h) {
            m.y = plat.y - 6;
            m.vx = 0;
            m.vy = 0;
            m.grounded = true;
            break;
          }
        }
      }
      if (m.armTicks <= 0) {
        let triggered = false;
        for (const p of this.getAlivePlayers()) {
          if (Math.hypot(p.x - m.x, p.y - m.y) <= m.triggerRadius) {
            triggered = true;
            break;
          }
        }
        if (triggered) {
          this._radialBlast(m.x, m.y, m.blastRadius, m.blastForce, m.ownerId, '#ff3b5c');
          this.mines.splice(i, 1);
          continue;
        }
      }
      if (m.y > ARENA_HEIGHT + 100) this.mines.splice(i, 1);
    }
  }

  _stepGrapples() {
    for (let i = this.grapples.length - 1; i >= 0; i--) {
      this.grapples[i].ttl--;
      if (this.grapples[i].ttl <= 0) this.grapples.splice(i, 1);
    }
  }

  _stepClones() {
    for (let i = this.clones.length - 1; i >= 0; i--) {
      const c = this.clones[i];
      c.vy += PHYSICS_BASE.gravity * this.mods.gravityMult * DT;
      c.vx = c.dir * 165;
      c.x += c.vx * DT;
      c.y += c.vy * DT;
      for (const plat of this.platforms) {
        if (!plat.active) continue;
        if (c.x > plat.x && c.x < plat.x + plat.w && c.y + 20 >= plat.y && c.y + 20 <= plat.y + 22 && c.vy >= 0) {
          c.y = plat.y - 20;
          c.vy = 0;
          if (c.x < plat.x + 14 || c.x > plat.x + plat.w - 14) c.dir *= -1;
        }
      }
      if (c.y > ARENA_HEIGHT + 100) this.clones.splice(i, 1);
    }
  }

  _stepFallingHazards() {
    for (let i = this.fallingHazards.length - 1; i >= 0; i--) {
      const fh = this.fallingHazards[i];
      if (fh.warnTicks > 0) {
        fh.warnTicks--;
      } else {
        fh.vy += 1150 * DT;
        fh.y += fh.vy * DT;
        if (fh.y > ARENA_HEIGHT + 120) {
          this.fallingHazards.splice(i, 1);
        }
      }
    }
  }

  _stepRevengeDrops() {
    for (let i = this.revengeDrops.length - 1; i >= 0; i--) {
      const rd = this.revengeDrops[i];
      rd.warnTicks--;
      if (rd.warnTicks <= 0) {
        this._radialBlast(rd.x, rd.y, rd.radius, rd.force, rd.ownerId, rd.color);
        this.revengeDrops.splice(i, 1);
      }
    }
  }

  _stepRagdolls() {
    for (let i = this.ragdolls.length - 1; i >= 0; i--) {
      const r = this.ragdolls[i];
      r.ttl--;
      r.vy += 1200 * DT;
      r.x += r.vx * DT;
      r.y += r.vy * DT;
      r.angle += r.vAngle * DT;
      if (r.ttl <= 0) this.ragdolls.splice(i, 1);
    }
  }

  _checkEliminations() {
    const bounds = this.getSafeBounds();
    const eliminatedThisTick = [];

    for (const p of this.getAlivePlayers()) {
      const { hw, hh } = getPlayerHalfSize(p);
      let cause = null;
      if (this.mapCfg.deathmatch && p.health <= 0) cause = 'damage';

      // 1. Out of safe bounds / fall
      if (p.y - hh > bounds.bottom || p.x + hw < bounds.left || p.x - hw > bounds.right || p.y + hh < bounds.top - 90) {
        cause = 'fall';
      }

      // 2. Map static hazards (e.g. Abyss void)
      if (!cause) {
        for (const h of this.mapCfg.hazards || []) {
          if (p.x + hw > h.x && p.x - hw < h.x + h.w && p.y + hh > h.y && p.y - hh < h.y + h.h) {
            cause = 'fall';
            break;
          }
        }
      }

      // 3. Factory active presses
      if (!cause) {
        for (const pr of this.hazards.pressStates) {
          if (pr.state === 'active' && p.x + hw > pr.x && p.x - hw < pr.x + pr.w && p.y + hh > pr.y && p.y - hh < pr.y + pr.h) {
            cause = 'hazard';
            break;
          }
        }
      }

      // 4. Lava (only lethal after telegraph finishes)
      if (!cause && this.hazards.lava && (!this.hazards.lava.warnTicks || this.hazards.lava.warnTicks <= 0) && p.y + hh >= this.hazards.lava.y) {
        cause = 'hazard';
      }

      // 5. Blender bar
      if (!cause && this.hazards.blender && this.hazards.blender.warnTicks <= 0) {
        const b = this.hazards.blender;
        const dx = Math.cos(b.angle) * b.length;
        const dy = Math.sin(b.angle) * b.length;
        const dist = pointToSegmentDist(p.x, p.y, b.cx - dx, b.cy - dy, b.cx + dx, b.cy + dy);
        if (dist < 14 + PHYSICS_BASE.playerRadius * p.scale) {
          cause = 'hazard';
        }
      }

      // 6. Democratic spikes
      if (!cause && this.hazards.spikes) {
        for (const s of this.hazards.spikes) {
          if (s.warnTicks > 0) continue;
          const plat = this.platforms.find((pl) => pl.id === s.platId);
          if (!plat || !plat.active) continue;
          const sx = plat.x + s.offsetX;
          const sy = plat.y - s.h;
          if (p.x + hw > sx && p.x - hw < sx + s.w && p.y + hh > sy && p.y - hh < plat.y) {
            cause = 'hazard';
            break;
          }
        }
      }

      // 7. Moving wall with safe gap
      if (!cause && this.hazards.movingWall) {
        const mw = this.hazards.movingWall;
        if (p.x + hw > mw.x && p.x - hw < mw.x + mw.w) {
          const inGap = p.y - hh >= mw.gapY && p.y + hh <= mw.gapY + mw.gapH;
          if (!inGap) cause = 'hazard';
        }
      }

      // 8. Black hole core
      if (!cause && this.hazards.blackHole && this.hazards.blackHole.warnTicks <= 0) {
        const bh = this.hazards.blackHole;
        if (Math.hypot(p.x - bh.x, p.y - bh.y) < bh.killRadius + PHYSICS_BASE.playerRadius * p.scale * 0.5) {
          cause = 'hazard';
        }
      }

      // 9. Lasers
      if (!cause && this.hazards.lasers) {
        for (const l of this.hazards.lasers) {
          if (l.warnTicks > 0) continue;
          if (l.horiz && Math.abs(p.y - l.pos) < l.thickness * 0.5 + hh * 0.7) {
            cause = 'hazard';
            break;
          }
          if (!l.horiz && Math.abs(p.x - l.pos) < l.thickness * 0.5 + hw * 0.7) {
            cause = 'hazard';
            break;
          }
        }
      }

      // 10. Falling hazards
      if (!cause) {
        for (const fh of this.fallingHazards) {
          if (fh.warnTicks > 0) continue;
          if (Math.hypot(p.x - fh.x, p.y - fh.y) < fh.radius + PHYSICS_BASE.playerRadius * p.scale * 0.75) {
            cause = 'hazard';
            break;
          }
        }
      }

      if (cause) {
        eliminatedThisTick.push({ player: p, cause });
      }
    }

    // Apply all eliminations atomically for this tick
    for (const { player: p, cause } of eliminatedThisTick) {
      this._eliminatePlayer(p, cause);
    }

    if (this.mapCfg.deathmatch) return;

    // In training mode, respawn eliminated players/bots after brief reset if alone, don't end match
    if (this.trainingMode) {
      if (eliminatedThisTick.length > 0) {
        for (const { player: p } of eliminatedThisTick) {
          const sp = this.mapCfg.spawns[Math.floor(this.rng() * this.mapCfg.spawns.length)];
          resetPlayerForRound(p, sp);
        }
      }
      return;
    }

    // Evaluate round end condition (only if match has >= 2 players)
    if (this.players.size >= 2) {
      const remaining = this.getAlivePlayers();
      if (remaining.length <= 1) {
        this.phase = 'round_over';
        this.phaseTimerTicks = 180; // 3 seconds before next round
        this.voting.reset();

        if (remaining.length === 1) {
          const winner = remaining[0];
          winner.wins++;
          winner.stats.roundsSurvived++;
          this.roundWinnerId = winner.id;
          this.roundTie = false;
          if (winner.wins >= this.roundsToWin) {
            this.matchWinnerId = winner.id;
          }
          this.announce(`${winner.name} — ${pickNarratorLine('win', this.rng)}`, 220, true);
          this.pushSoundEvent('victory');
        } else {
          // All died on the exact same tick -> Tie!
          this.roundWinnerId = null;
          this.roundTie = true;
          this.announce(pickNarratorLine('tie', this.rng), 220, true);
          this.pushSoundEvent('elim');
        }
      }
    }
  }

  _eliminatePlayer(p, cause) {
    p.alive = false;
    p.eliminatedTick = this.tick;
    if (this.mapCfg.deathmatch) p.respawnTick = this.tick + 2 * TICK_RATE;
    p.revengeReadyTick = this.tick + PHYSICS_BASE.revengeDelayTicks;
    p.stats.deaths++;

    // Release any grab
    if (p.grabbingId) {
      const v = this.players.get(p.grabbingId);
      if (v) v.grabbedById = null;
      p.grabbingId = null;
    }
    if (p.grabbedById) {
      const g = this.players.get(p.grabbedById);
      if (g) g.grabbingId = null;
      p.grabbedById = null;
    }

    const isFast = this.roundElapsedTicks < 10 * TICK_RATE;
    if (isFast) p.stats.fastDeaths++;
    if (!this.firstDeathRecorded) {
      this.firstDeathRecorded = true;
      p.stats.firstDeaths++;
    }

    // Credit indirect kill if hit by another player within last 4 seconds
    const hasKiller = p.lastHitBy && (this.tick - p.lastHitTick) <= 240;
    if (hasKiller) {
      const killer = this.players.get(p.lastHitBy);
      if (killer) {
        killer.stats.indirectKills++;
        if (this.mapCfg.deathmatch && killer !== p) killer.wins++;
      }
    }

    // Spawn ragdoll limb particles
    for (let k = 0; k < 6; k++) {
      this.ragdolls.push({
        x: p.x,
        y: p.y,
        vx: (this.rng() - 0.5) * 520 + p.vx * 0.35,
        vy: -220 - this.rng() * 280,
        angle: this.rng() * Math.PI * 2,
        vAngle: (this.rng() - 0.5) * 18,
        color: p.color,
        len: k === 0 ? 12 : 16,
        isHead: k === 0,
        ttl: 90,
      });
    }

    // Contextual sarcastic narrator line
    if (hasKiller) {
      this.announce(pickNarratorLine('indirectKill', this.rng), 180);
    } else if (isFast) {
      this.announce(`${p.name}: ${pickNarratorLine('fastDeath', this.rng)}`, 180);
    } else if (cause === 'fall') {
      this.announce(`${p.name}: ${pickNarratorLine('fall', this.rng)}`, 180);
    } else {
      this.announce(`${p.name}: ${pickNarratorLine('hazardKill', this.rng)}`, 180);
    }

    this.pushVisualEvent({ type: 'elim', x: p.x, y: p.y, color: p.color });
    this.pushVisualEvent({ type: 'shake', intensity: 8 });
    this.pushSoundEvent('elim');
  }

  // ==================== SIMPLE TRAINING BOTS ====================
  _stepBotAI(bot) {
    // Bots vote occasionally during open votes
    if (this.voting.current && !this.voting.current.closed && this.tick % 40 === 0) {
      if (this.voting.current.votes[bot.id] == null) {
        this.castVote(bot.id, Math.floor(this.rng() * this.voting.current.options.length), this.voting.current.voteId);
      }
    }
    if (!bot.alive) return;

    const inp = bot.input;
    inp.left = false;
    inp.right = false;
    inp.down = false;
    inp.fire = false;

    // Seek center if near edges or low
    const bounds = this.getSafeBounds();
    const safeCx = (bounds.left + bounds.right) * 0.5;

    let targetX = safeCx;
    let targetY = ARENA_HEIGHT * 0.45;

    // Find nearest alive opponent
    let nearestOpp = null;
    let nearestDist = Infinity;
    for (const other of this.getAlivePlayers()) {
      if (other.id === bot.id) continue;
      const d = Math.hypot(other.x - bot.x, other.y - bot.y);
      if (d < nearestDist) {
        nearestDist = d;
        nearestOpp = other;
      }
    }

    if (bot.x < bounds.left + 120 || bot.x > bounds.right - 120 || bot.y > ARENA_HEIGHT - 140) {
      targetX = safeCx;
      targetY = 300;
    } else if (!bot.weaponId && this.pickups.length > 0) {
      const pk = this.pickups[0];
      targetX = pk.x;
      targetY = pk.y;
      if (Math.hypot(pk.x - bot.x, pk.y - bot.y) < 55) {
        inp.pickupId = (inp.pickupId || 0) + 1;
      }
    } else if (nearestOpp) {
      targetX = nearestOpp.x;
      targetY = nearestOpp.y;
      inp.aimAngle = Math.atan2(nearestOpp.y - bot.y, nearestOpp.x - bot.x);
      if (nearestDist < (bot.weaponId ? 240 : 68) && this.tick % 18 === 0) {
        inp.fireId = (inp.fireId || 0) + 1;
        inp.fire = true;
      }
    }

    if (targetX < bot.x - 24) inp.left = true;
    else if (targetX > bot.x + 24) inp.right = true;

    if ((targetY < bot.y - 50 || bot.y > ARENA_HEIGHT - 160) && this.tick % 22 === 0) {
      inp.jumpId = (inp.jumpId || 0) + 1;
    }
  }

  getMatchSummary() {
    const list = Array.from(this.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      wins: p.wins,
      stats: { ...p.stats },
    }));
    const winner = this.matchWinnerId ? this.players.get(this.matchWinnerId) : null;
    return {
      winnerId: this.matchWinnerId,
      winnerName: winner ? winner.name : null,
      winnerColor: winner ? winner.color : null,
      players: list,
      awards: computeFunnyAwards(list),
    };
  }

  // ==================== COMPACT SNAPSHOT ====================
  getSnapshot() {
    const players = [];
    for (const p of this.players.values()) {
      players.push({
        id: p.id,
        name: p.name,
        color: p.color,
        appearance: p.appearance,
        isBot: p.isBot,
        connected: p.connected,
        wins: p.wins,
        alive: p.alive,
        health: p.health,
        respawnTick: p.respawnTick,
        protectedUntilTick: p.protectedUntilTick,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        facing: p.facing,
        aimAngle: Math.round(p.aimAngle * 100) / 100,
        scale: Math.round(p.scale * 100) / 100,
        grounded: p.grounded,
        dashTimer: p.dashTimer,
        weaponId: p.weaponId,
        ammo: p.ammo,
        pushAnimTicks: p.pushAnimTicks,
        grabbingId: p.grabbingId,
        grabbedById: p.grabbedById,
        revengeUsed: p.revengeUsed,
        revengeReadyTick: p.revengeReadyTick,
        isPublicEnemy: p.isPublicEnemy,
        isMagnet: p.isMagnet,
        hitFlashTicks: p.hitFlashTicks,
        animPhase: Math.round(p.animPhase * 10) / 10,
        lastSeq: p.input.seq || 0,
      });
    }

    const ruleDef = this.roundRuleId ? getRoundRuleDef(this.roundRuleId) : null;

    return {
      tick: this.tick,
      mapId: this.mapId,
      phase: this.phase,
      phaseTimerTicks: this.phaseTimerTicks,
      roundNumber: this.roundNumber,
      roundElapsedTicks: this.roundElapsedTicks,
      roundsToWin: this.roundsToWin,
      roundRuleId: this.roundRuleId,
      roundRuleName: ruleDef ? ruleDef.name : null,
      voteCooldownRemainingTicks: Math.max(0, this.voteCooldownUntilTick - this.tick),
      roundWinnerId: this.roundWinnerId,
      roundTie: this.roundTie,
      matchWinnerId: this.matchWinnerId,
      narrator: this.narratorBanner.ttl > 0 ? this.narratorBanner : null,
      players,
      platforms: this.platforms.map((pl) => ({
        id: pl.id,
        x: Math.round(pl.x),
        y: Math.round(pl.y),
        w: pl.w,
        h: pl.h,
        active: pl.active,
        collapseState: pl.collapseState,
        collapseTimer: pl.collapseTimer,
        quakeX: Math.round(pl.quakeX),
        quakeY: Math.round(pl.quakeY),
        passable: !!pl.passable,
        conveyor: pl.conveyor || 0,
        isWall: !!pl.isWall,
      })),
      pickups: this.pickups.map((pk) => ({
        id: pk.id,
        weaponId: pk.weaponId,
        ammo: pk.ammo,
        x: Math.round(pk.x),
        y: Math.round(pk.y),
      })),
      projectiles: this.projectiles.map((pr) => ({
        id: pr.id,
        kind: pr.kind,
        x: Math.round(pr.x),
        y: Math.round(pr.y),
        vx: Math.round(pr.vx),
        vy: Math.round(pr.vy),
        color: pr.color,
      })),
      mines: this.mines.map((m) => ({
        id: m.id,
        x: Math.round(m.x),
        y: Math.round(m.y),
        armed: m.armTicks <= 0,
      })),
      ropes: this.ropes,
      clones: this.clones.map((c) => ({
        id: c.id,
        color: c.color,
        name: c.name,
        appearance: c.appearance || null,
        x: Math.round(c.x),
        y: Math.round(c.y),
      })),
      fallingHazards: this.fallingHazards.map((f) => ({
        id: f.id,
        x: Math.round(f.x),
        y: Math.round(f.y),
        radius: f.radius,
        warnTicks: f.warnTicks,
        kind: f.kind,
      })),
      revengeDrops: this.revengeDrops.map((r) => ({
        id: r.id,
        x: Math.round(r.x),
        y: Math.round(r.y),
        radius: r.radius,
        warnTicks: r.warnTicks,
        maxWarnTicks: r.maxWarnTicks,
        color: r.color,
      })),
      grapples: this.grapples,
      activeEvents: this.activeEvents.map((e) => ({
        uid: e.uid,
        id: e.id,
        name: e.name,
        category: e.category,
        startTick: e.startTick,
        endTick: e.endTick,
      })),
      voting: this.voting.serialize(),
      hazards: {
        lava: this.hazards.lava,
        blender: this.hazards.blender,
        spikes: this.hazards.spikes,
        movingWall: this.hazards.movingWall,
        blackHole: this.hazards.blackHole,
        lasers: this.hazards.lasers,
        eventShrink: Math.round(this.hazards.eventShrink || 0),
        suddenDeathActive: this.hazards.suddenDeathActive,
        suddenDeathShrink: Math.round(this.hazards.suddenDeathShrink || 0),
        pressStates: this.hazards.pressStates,
        pendulumStates: this.hazards.pendulumStates.map((pe) => ({
          id: pe.id,
          pivotX: pe.pivotX,
          pivotY: pe.pivotY,
          bobX: Math.round(pe.bobX),
          bobY: Math.round(pe.bobY),
          radius: pe.radius,
        })),
      },
      mods: {
        gravityMult: this.mods.gravityMult,
        invertedGravity: this.mods.invertedGravity,
        frictionMult: this.mods.frictionMult,
        windForce: Math.round(this.mods.windForce),
        speedMult: this.mods.speedMult,
        jumpMult: this.mods.jumpMult,
        scaleMult: this.mods.scaleMult,
      },
    };
  }
}
