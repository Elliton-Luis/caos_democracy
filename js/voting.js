// MÁ IDEIA — Authoritative Democratic Chaos Voting System (4 Choices, Pause-on-Vote & Caller Tracking)
import { TICK_RATE, MATCH_DEFAULTS } from './config.js';
import {
  EVENT_LIST,
  ROUND_RULE_LIST,
  getEventDef,
  getRoundRuleDef,
  areEventsCompatible,
} from './events.js';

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

  _collectEligibleIds(sim) {
    const eligibleIds = [];
    for (const p of sim.players.values()) {
      if (p.connected && !p.isBot) eligibleIds.push(p.id);
    }
    for (const p of sim.players.values()) {
      if (p.isBot && !eligibleIds.includes(p.id)) eligibleIds.push(p.id);
    }
    return eligibleIds;
  }

  /**
   * Picks 4 distinct Round Rules for the start-of-round rule vote.
   */
  pickRuleOptions(sim, count = MATCH_DEFAULTS.voteChoicesCount) {
    const copy = ROUND_RULE_LIST.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(sim.rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, count).map((r) => r.id);
  }

  /**
   * Starts a round-start Rule Vote (4 options).
   */
  startRuleVote(sim, durationSeconds = MATCH_DEFAULTS.ruleVoteSeconds) {
    const options = this.pickRuleOptions(sim, MATCH_DEFAULTS.voteChoicesCount);
    if (options.length === 0) return null;

    const startTick = sim.tick;
    const endTick = startTick + Math.round(durationSeconds * TICK_RATE);

    this.current = {
      voteId: this.nextVoteId++,
      kind: 'rule',
      callerId: null,
      callerName: null,
      options,
      startTick,
      endTick,
      activateTick: endTick,
      eligibleIds: this._collectEligibleIds(sim),
      votes: {},
      closed: false,
      winnerIndex: null,
      winnerEventId: null,
    };
    return this.current;
  }

  /**
   * Selects 4 diverse, mutually compatible catastrophe options from the full chaos catalog.
   */
  pickOptions(sim, count = MATCH_DEFAULTS.voteChoicesCount) {
    const activeIds = sim.activeEvents.map((e) => e.id);
    const disallowed = (sim.mapCfg && sim.mapCfg.disallowedEvents) || [];
    const ruleDef = sim.roundRuleId ? getRoundRuleDef(sim.roundRuleId) : null;
    const ruleDisallowed = (ruleDef && ruleDef.incompatibleEvents) || [];

    const pool = EVENT_LIST.filter((def) => {
      if (disallowed.includes(def.id)) return false;
      if (ruleDisallowed.includes(def.id)) return false;
      if (activeIds.includes(def.id)) return false;
      for (const actId of activeIds) {
        if (!areEventsCompatible(def.id, actId)) return false;
      }
      if (typeof def.canActivate === 'function' && !def.canActivate(sim)) return false;
      return true;
    });

    const copy = pool.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(sim.rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }

    // Prioritize 1 from each of the 4 categories (physics, environmental, social, absurd)
    const picked = [];
    const usedCategories = new Set();
    for (const def of copy) {
      if (picked.length >= count) break;
      if (!usedCategories.has(def.category)) {
        picked.push(def.id);
        usedCategories.add(def.category);
      }
    }
    for (const def of copy) {
      if (picked.length >= count) break;
      if (!picked.includes(def.id)) picked.push(def.id);
    }

    return picked;
  }

  /**
   * Starts a catastrophe vote (can be triggered by any player or automatically).
   */
  startVote(sim, durationSeconds = MATCH_DEFAULTS.voteDurationSeconds, telegraphSeconds = 0, caller = null) {
    const options = this.pickOptions(sim, MATCH_DEFAULTS.voteChoicesCount);
    if (options.length === 0) return null;

    const startTick = sim.tick;
    const endTick = startTick + Math.round(durationSeconds * TICK_RATE);
    const activateTick = endTick + Math.round(telegraphSeconds * TICK_RATE);

    this.current = {
      voteId: this.nextVoteId++,
      kind: 'catastrophe',
      callerId: caller ? caller.id : null,
      callerName: caller ? caller.name : null,
      options,
      startTick,
      endTick,
      activateTick,
      eligibleIds: this._collectEligibleIds(sim),
      votes: {},
      closed: false,
      winnerIndex: null,
      winnerEventId: null,
    };
    return this.current;
  }

  allEligibleVoted() {
    const v = this.current;
    if (!v || v.eligibleIds.length === 0) return false;
    for (const id of v.eligibleIds) {
      if (v.votes[id] == null) return false;
    }
    return true;
  }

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

    return {
      voteId: v.voteId,
      kind: v.kind,
      winnerIndex,
      winnerEventId: v.winnerEventId,
      counts,
      totalVotes,
      activateTick: v.activateTick,
    };
  }

  serialize() {
    const v = this.current;
    return {
      current: v
        ? {
            voteId: v.voteId,
            kind: v.kind,
            callerName: v.callerName,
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
      pending: null,
    };
  }
}

export function getOptionMeta(id) {
  const ruleDef = getRoundRuleDef(id);
  if (ruleDef) {
    return {
      id: ruleDef.id,
      name: ruleDef.name,
      desc: ruleDef.desc,
      category: 'rule',
      dangerous: false,
    };
  }
  const def = getEventDef(id);
  if (!def) return { id, name: id, desc: '', category: 'physics', dangerous: false };
  return {
    id: def.id,
    name: def.name,
    desc: def.desc,
    category: def.category,
    dangerous: !!def.dangerous,
  };
}
