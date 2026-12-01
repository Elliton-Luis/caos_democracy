// MÁ IDEIA — Authoritative Democratic Chaos Voting System (Round Rules + Curated Catastrophes)
import { TICK_RATE } from './config.js';
import {
  EVENT_LIST,
  CURATED_EVENT_IDS,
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
   * Picks 3 distinct Round Rules for the start-of-round rule vote.
   */
  pickRuleOptions(sim, count = 3) {
    const copy = ROUND_RULE_LIST.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(sim.rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, count).map((r) => r.id);
  }

  /**
   * Starts a round-start Rule Vote (e.g., "Gravidade = 1", "Só arma roubada", "Recuo = 300%").
   */
  startRuleVote(sim, durationSeconds = 5) {
    const options = this.pickRuleOptions(sim, 3);
    if (options.length === 0) return null;

    const startTick = sim.tick;
    const endTick = startTick + Math.round(durationSeconds * TICK_RATE);

    this.current = {
      voteId: this.nextVoteId++,
      kind: 'rule',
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
   * Selects 3 clearly distinct, mutually compatible curated catastrophe options.
   */
  pickOptions(sim, count = 3) {
    const activeIds = sim.activeEvents.map((e) => e.id);
    const disallowed = (sim.mapCfg && sim.mapCfg.disallowedEvents) || [];
    const ruleDef = sim.roundRuleId ? getRoundRuleDef(sim.roundRuleId) : null;
    const ruleDisallowed = (ruleDef && ruleDef.incompatibleEvents) || [];
    const phase = sim.getDifficultyPhase();

    // Use curated high-readability events in normal mode; allow expanded catalog in irresponsavel mode
    const sourcePool = sim.chaosIntensity === 'irresponsavel'
      ? EVENT_LIST
      : EVENT_LIST.filter((d) => CURATED_EVENT_IDS.includes(d.id));

    const filterPool = (respectPhase) =>
      sourcePool.filter((def) => {
        if (disallowed.includes(def.id)) return false;
        if (ruleDisallowed.includes(def.id)) return false;
        if (activeIds.includes(def.id)) return false;
        if (respectPhase && (def.minPhase || 0) > phase && sim.chaosIntensity !== 'irresponsavel') return false;
        for (const actId of activeIds) {
          if (!areEventsCompatible(def.id, actId)) return false;
        }
        if (typeof def.canActivate === 'function' && !def.canActivate(sim)) return false;
        return true;
      });

    let pool = filterPool(true);
    if (pool.length < count) pool = filterPool(false);

    const copy = pool.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(sim.rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }

    // Prioritize 3 clearly different categories (Physics, Environmental, Social/Sabotage)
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
   * Starts a mid-round catastrophe vote on the authoritative host.
   */
  startVote(sim, durationSeconds = 4, telegraphSeconds = 1.2) {
    const options = this.pickOptions(sim, 3);
    if (options.length === 0) return null;

    const startTick = sim.tick;
    const endTick = startTick + Math.round(durationSeconds * TICK_RATE);
    const activateTick = endTick + Math.round(telegraphSeconds * TICK_RATE);

    this.current = {
      voteId: this.nextVoteId++,
      kind: 'catastrophe',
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

  /**
   * Authoritatively registers or updates a player's vote.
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
   * Closes the active vote, resolving ties and zero-vote cases via host RNG.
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

    if (v.kind === 'catastrophe') {
      this.pendingActivation = {
        voteId: v.voteId,
        eventId: v.winnerEventId,
        activateTick: v.activateTick,
        announcedAtTick: v.endTick,
        votes: { ...v.votes },
      };
    }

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
    const p = this.pendingActivation;
    return {
      current: v
        ? {
            voteId: v.voteId,
            kind: v.kind,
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
