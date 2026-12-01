// MÁ IDEIA — Authoritative Democratic Chaos Voting System
import { TICK_RATE } from './config.js';
import { EVENT_LIST, getEventDef, areEventsCompatible } from './events.js';

export class VotingManager {
  constructor() {
    this.nextVoteId = 1;
    this.current = null;
    this.pendingActivation = null;
  }

  reset() {
    this.current = null;
    this.pendingActivation = null;
  }

  /**
   * Selects 3 valid, mutually compatible catastrophe options given current phase, map, and active events.
   */
  pickOptions(sim, count = 3) {
    const activeIds = sim.activeEvents.map((e) => e.id);
    const disallowed = (sim.mapCfg && sim.mapCfg.disallowedEvents) || [];
    const phase = sim.getDifficultyPhase(); // 0: 0-20s, 1: 20-45s, 2: 45s+

    const eligible = EVENT_LIST.filter((def) => {
      if (disallowed.includes(def.id)) return false;
      if (activeIds.includes(def.id)) return false;
      if ((def.minPhase || 0) > phase && sim.chaosIntensity !== 'irresponsavel') return false;
      for (const actId of activeIds) {
        if (!areEventsCompatible(def.id, actId)) return false;
      }
      if (typeof def.canActivate === 'function' && !def.canActivate(sim)) return false;
      return true;
    });

    // Fallback: relax phase restriction if fewer than 3 options available
    let pool = eligible;
    if (pool.length < count) {
      pool = EVENT_LIST.filter((def) => {
        if (disallowed.includes(def.id)) return false;
        if (activeIds.includes(def.id)) return false;
        for (const actId of activeIds) {
          if (!areEventsCompatible(def.id, actId)) return false;
        }
        if (typeof def.canActivate === 'function' && !def.canActivate(sim)) return false;
        return true;
      });
    }

    // Shuffle copy using host RNG and pick up to `count` diverse options
    const copy = pool.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(sim.rng() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }

    const picked = [];
    const usedCategories = new Set();
    // First pass: prefer category variety
    for (const def of copy) {
      if (picked.length >= count) break;
      if (!usedCategories.has(def.category)) {
        picked.push(def.id);
        usedCategories.add(def.category);
      }
    }
    // Second pass: fill remaining slots
    for (const def of copy) {
      if (picked.length >= count) break;
      if (!picked.includes(def.id)) {
        picked.push(def.id);
      }
    }

    return picked;
  }

  /**
   * Starts a new voting session on the authoritative host.
   */
  startVote(sim, durationSeconds = 3, telegraphSeconds = 1) {
    const options = this.pickOptions(sim, 3);
    if (options.length === 0) return null;

    const eligibleIds = [];
    for (const p of sim.players.values()) {
      // Every connected player (alive OR spectator) gets exactly 1 vote
      if (p.connected && !p.isBot) {
        eligibleIds.push(p.id);
      }
    }
    // In local training with bots, bots can also vote if desired, or only humans;
    // let's allow bots to be eligible too so local training simulates multi-voter chaos!
    for (const p of sim.players.values()) {
      if (p.isBot && !eligibleIds.includes(p.id)) {
        eligibleIds.push(p.id);
      }
    }

    const startTick = sim.tick;
    const endTick = startTick + Math.round(durationSeconds * TICK_RATE);
    const activateTick = endTick + Math.round(telegraphSeconds * TICK_RATE);

    this.current = {
      voteId: this.nextVoteId++,
      options, // array of event IDs (length up to 3)
      startTick,
      endTick,
      activateTick,
      eligibleIds,
      votes: {}, // playerId -> optionIndex (0, 1, or 2)
      closed: false,
      winnerIndex: null,
      winnerEventId: null,
    };
    return this.current;
  }

  /**
   * Authoritatively registers or updates a player's vote.
   * Rejects ineligible players, invalid options, or out-of-window votes.
   * Duplicate votes for the same option do not inflate counts.
   */
  castVote(playerId, optionIndex, voteId, currentTick) {
    const v = this.current;
    if (!v || v.closed) return { ok: false, reason: 'closed' };
    if (voteId != null && voteId !== v.voteId) return { ok: false, reason: 'wrong-vote-id' };
    if (currentTick < v.startTick || currentTick > v.endTick) {
      return { ok: false, reason: 'out-of-window' };
    }
    if (!v.eligibleIds.includes(playerId)) return { ok: false, reason: 'not-eligible' };
    const idx = Number(optionIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= v.options.length) {
      return { ok: false, reason: 'invalid-option' };
    }
    const prev = v.votes[playerId];
    v.votes[playerId] = idx;
    return { ok: true, changed: prev !== idx, prev, next: idx };
  }

  getTallies() {
    const v = this.current;
    if (!v) return [];
    const counts = new Array(v.options.length).fill(0);
    for (const idx of Object.values(v.votes)) {
      if (idx >= 0 && idx < counts.length) counts[idx]++;
    }
    return counts;
  }

  /**
   * Closes the active vote at endTick, resolving ties and no-vote cases via host RNG.
   */
  closeVote(rng = Math.random) {
    const v = this.current;
    if (!v || v.closed) return null;
    v.closed = true;

    const counts = this.getTallies();
    const totalVotes = counts.reduce((a, b) => a + b, 0);

    let winnerIndex = 0;
    if (totalVotes === 0) {
      winnerIndex = Math.floor(rng() * v.options.length) % v.options.length;
    } else {
      const maxCount = Math.max(...counts);
      const tied = [];
      for (let i = 0; i < counts.length; i++) {
        if (counts[i] === maxCount) tied.push(i);
      }
      winnerIndex = tied[Math.floor(rng() * tied.length) % tied.length];
    }

    v.winnerIndex = winnerIndex;
    v.winnerEventId = v.options[winnerIndex];

    this.pendingActivation = {
      voteId: v.voteId,
      eventId: v.winnerEventId,
      activateTick: v.activateTick,
      announcedAtTick: v.endTick,
      votes: { ...v.votes },
    };

    return {
      voteId: v.voteId,
      winnerIndex,
      winnerEventId: v.winnerEventId,
      counts,
      totalVotes,
      activateTick: v.activateTick,
    };
  }

  serialize() {
    const v = this.current;
    const p = this.pendingActivation;
    return {
      current: v
        ? {
            voteId: v.voteId,
            options: v.options,
            startTick: v.startTick,
            endTick: v.endTick,
            activateTick: v.activateTick,
            tallies: this.getTallies(),
            votes: v.votes,
            closed: v.closed,
            winnerIndex: v.winnerIndex,
            winnerEventId: v.winnerEventId,
          }
        : null,
      pending: p
        ? {
            voteId: p.voteId,
            eventId: p.eventId,
            activateTick: p.activateTick,
          }
        : null,
    };
  }
}

export function getOptionMeta(eventId) {
  const def = getEventDef(eventId);
  if (!def) return { id: eventId, name: eventId, desc: '', category: 'physics', dangerous: false };
  return {
    id: def.id,
    name: def.name,
    desc: def.desc,
    category: def.category,
    dangerous: !!def.dangerous,
  };
}
