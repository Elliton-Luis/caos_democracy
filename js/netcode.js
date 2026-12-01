// MÁ IDEIA — Authoritative Netcode, Prediction, FPS-Independent Reconciliation & Interpolation
import { SNAPSHOT_INTERVAL_TICKS, DT, TICK_RATE, clamp } from './config.js';

const MAX_FAST_BUFFER_BYTES = 48 * 1024;
const SNAP_DIVERGENCE_THRESHOLD = 140; // px — instant snap for teleports / round resets
const RECONCILE_RATE = 14;             // exponential smoothing rate (1/sec, FPS-independent)
const MAX_EXTRAPOLATION_SEC = 0.1;     // bounded extrapolation for remote entities

/**
 * Host-side message validator, packet deduplicator, and reconnection slot manager.
 */
export class HostNetcode {
  constructor(sim, online) {
    this.sim = sim;
    this.online = online;
    this.lastSeqByPeer = new Map();
    this.seenEventIds = new Set();
    this.peerToPlayerId = new Map();
    this.clientTokenToPlayerId = new Map();
    this.inputTimeoutTicks = Math.round(1.5 * TICK_RATE);
    this.snapshotCounter = 0;
  }

  registerGuest(peerId, { clientToken, name, color, appearance = null }) {
    // Reconnection check via persistent clientToken
    if (clientToken && this.clientTokenToPlayerId.has(clientToken)) {
      const existingId = this.clientTokenToPlayerId.get(clientToken);
      const restored = this.sim.reconnectPlayer(existingId);
      if (restored) {
        if (appearance) restored.appearance = appearance;
        this.peerToPlayerId.set(peerId, existingId);
        return { player: restored, reconnected: true };
      }
    }

    const playerId = peerId;
    const player = this.sim.addPlayer({ id: playerId, name, color, appearance });
    this.peerToPlayerId.set(peerId, playerId);
    if (clientToken) {
      this.clientTokenToPlayerId.set(clientToken, playerId);
    }
    return { player, reconnected: false };
  }

  handleGuestDisconnect(peerId) {
    const playerId = this.peerToPlayerId.get(peerId);
    this.peerToPlayerId.delete(peerId);
    this.lastSeqByPeer.delete(peerId);
    if (playerId) {
      this.sim.markPlayerDisconnected(playerId);
    }
    return playerId;
  }

  handleMessage(peerId, msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return null;

    // Deduplicate reliable packets with msgId
    if (msg.msgId) {
      const key = `${peerId}:${msg.msgId}`;
      if (this.seenEventIds.has(key)) return { ignored: true, reason: 'duplicate' };
      this.seenEventIds.add(key);
      if (this.seenEventIds.size > 2000) {
        // Trim oldest entries to avoid unbounded memory growth
        const iter = this.seenEventIds.values();
        for (let i = 0; i < 500; i++) this.seenEventIds.delete(iter.next().value);
      }
    }

    const playerId = this.peerToPlayerId.get(peerId) || peerId;

    if (msg.t === 'input') {
      const seq = Number(msg.seq) || 0;
      const prevSeq = this.lastSeqByPeer.get(peerId) || 0;
      if (seq <= prevSeq) {
        return { ignored: true, reason: 'out-of-order' };
      }
      this.lastSeqByPeer.set(peerId, seq);

      // Sanitize untrusted client input strictly
      const cleanInput = {
        seq,
        left: Boolean(msg.l),
        right: Boolean(msg.r),
        up: Boolean(msg.u),
        down: Boolean(msg.d),
        fire: Boolean(msg.f),
        aimAngle: Number.isFinite(msg.a) ? msg.a : 0,
        jumpId: Math.max(0, Math.floor(Number(msg.jid) || 0)),
        dashId: Math.max(0, Math.floor(Number(msg.did) || 0)),
        fireId: Math.max(0, Math.floor(Number(msg.fid) || 0)),
        grabId: Math.max(0, Math.floor(Number(msg.gid) || 0)),
        pickupId: Math.max(0, Math.floor(Number(msg.pid) || 0)),
        reloadId: Math.max(0, Math.floor(Number(msg.rid) || 0)),
        throwId: Math.max(0, Math.floor(Number(msg.tid) || 0)),
      };
      this.sim.setPlayerInput(playerId, cleanInput);
      return { ok: true, type: 'input' };
    }

    if (msg.t === 'vote') {
      const res = this.sim.castVote(playerId, msg.opt, msg.voteId);
      return { ok: res.ok, type: 'vote', res };
    }

    if (msg.t === 'call_vote') {
      const res = this.sim.callVote(playerId);
      return { ok: res.ok, type: 'call_vote', res };
    }

    if (msg.t === 'revenge') {
      const res = this.sim.triggerPosthumousRevenge(playerId, msg.x, msg.y);
      return { ok: res.ok, type: 'revenge', res };
    }

    return null;
  }

  /**
   * Neutralizes inputs for any guest who hasn't sent input within inputTimeoutTicks.
   */
  enforceInputTimeouts() {
    for (const [, playerId] of this.peerToPlayerId.entries()) {
      const p = this.sim.players.get(playerId);
      if (!p || !p.connected) continue;
      if (this.sim.tick - p.lastInputTick > this.inputTimeoutTicks) {
        p.input.left = false;
        p.input.right = false;
        p.input.down = false;
        p.input.fire = false;
      }
    }
  }

  /**
   * Sends 30Hz snapshots over fast channel and critical sound/visual cues over reliable channel.
   */
  broadcastTickUpdates() {
    if (!this.online) return;

    if (this.sim.soundEvents.length > 0 || this.sim.visualEvents.length > 0) {
      this.online.broadcast(
        {
          t: 'fx',
          tick: this.sim.tick,
          sfx: this.sim.soundEvents,
          vfx: this.sim.visualEvents,
        },
        { reliable: false, maxBufferedAmount: MAX_FAST_BUFFER_BYTES }
      );
    }

    if (this.sim.tick % SNAPSHOT_INTERVAL_TICKS === 0) {
      this.snapshotCounter++;
      const snap = this.sim.getSnapshot();
      this.online.broadcast(
        { t: 'snap', sid: this.snapshotCounter, data: snap },
        { reliable: false, maxBufferedAmount: MAX_FAST_BUFFER_BYTES }
      );
    }
  }
}

/**
 * Client-side snapshot buffer, local prediction, FPS-independent reconciliation,
 * and remote entity interpolation with bounded extrapolation.
 */
export class GuestNetcode {
  constructor(localPlayerId) {
    this.localPlayerId = localPlayerId;
    this.lastSnapTick = -1;
    this.prevSnap = null;
    this.currSnap = null;
    this.currSnapReceivedAt = 0;
    this.prevSnapReceivedAt = 0;

    this.inputSeq = 0;
    this.msgCounter = 1;
    this.seenFxTicks = new Set();

    // Local predicted state for own player
    this.predictedSelf = null;
    this.lastRoundNumber = -1;
  }

  setLocalPlayerId(id) {
    this.localPlayerId = id;
  }

  buildInputPacket(input) {
    this.inputSeq++;
    return {
      t: 'input',
      seq: this.inputSeq,
      l: input.left ? 1 : 0,
      r: input.right ? 1 : 0,
      u: input.up ? 1 : 0,
      d: input.down ? 1 : 0,
      f: input.fire ? 1 : 0,
      a: Math.round((input.aimAngle || 0) * 100) / 100,
      jid: input.jumpId || 0,
      did: input.dashId || 0,
      fid: input.fireId || 0,
      gid: input.grabId || 0,
      pid: input.pickupId || 0,
      rid: input.reloadId || 0,
      tid: input.throwId || 0,
    };
  }

  buildVotePacket(optionIndex, voteId) {
    return {
      t: 'vote',
      msgId: `v${this.msgCounter++}`,
      opt: optionIndex,
      voteId,
    };
  }

  buildCallVotePacket() {
    return {
      t: 'call_vote',
      msgId: `cv${this.msgCounter++}`,
    };
  }

  buildRevengePacket(x, y) {
    return {
      t: 'revenge',
      msgId: `r${this.msgCounter++}`,
      x: Math.round(x),
      y: Math.round(y),
    };
  }

  /**
   * Receives an authoritative snapshot, discarding out-of-order or duplicate ticks.
   */
  receiveSnapshot(snap, nowMs = Date.now()) {
    if (!snap || typeof snap.tick !== 'number') return false;
    if (snap.tick <= this.lastSnapTick) return false; // Discard stale/duplicate

    this.lastSnapTick = snap.tick;
    this.prevSnap = this.currSnap;
    this.prevSnapReceivedAt = this.currSnapReceivedAt;
    this.currSnap = snap;
    this.currSnapReceivedAt = nowMs;

    const authSelf = snap.players.find((p) => p.id === this.localPlayerId);
    if (authSelf) {
      const roundChanged = snap.roundNumber !== this.lastRoundNumber;
      this.lastRoundNumber = snap.roundNumber;

      if (!this.predictedSelf || roundChanged || !authSelf.alive) {
        this.predictedSelf = { x: authSelf.x, y: authSelf.y, vx: authSelf.vx, vy: authSelf.vy };
      } else {
        const dist = Math.hypot(authSelf.x - this.predictedSelf.x, authSelf.y - this.predictedSelf.y);
        if (dist > SNAP_DIVERGENCE_THRESHOLD) {
          // Teleport / swap / big divergence -> instant correction
          this.predictedSelf.x = authSelf.x;
          this.predictedSelf.y = authSelf.y;
          this.predictedSelf.vx = authSelf.vx;
          this.predictedSelf.vy = authSelf.vy;
        }
      }
    }

    return true;
  }

  dedupFxTick(tick) {
    if (this.seenFxTicks.has(tick)) return false;
    this.seenFxTicks.add(tick);
    if (this.seenFxTicks.size > 400) {
      const iter = this.seenFxTicks.values();
      for (let i = 0; i < 150; i++) this.seenFxTicks.delete(iter.next().value);
    }
    return true;
  }

  /**
   * Produces an interpolated + reconciled render snapshot decoupled from render FPS.
   */
  buildRenderSnapshot(localInput, renderDtSec, nowMs = Date.now()) {
    if (!this.currSnap) return null;
    const snap = this.currSnap;
    const dt = clamp(renderDtSec || DT, 0.001, 0.05);

    // FPS-independent reconciliation alpha
    const reconcileAlpha = 1 - Math.exp(-RECONCILE_RATE * dt);

    // Interpolation factor between prevSnap and currSnap + bounded extrapolation
    const elapsedSec = Math.max(0, (nowMs - this.currSnapReceivedAt) / 1000);
    const extrapSec = Math.min(MAX_EXTRAPOLATION_SEC, elapsedSec);

    const renderedPlayers = snap.players.map((p) => {
      if (p.id === this.localPlayerId && p.alive && this.predictedSelf && snap.phase === 'playing') {
        // Light local horizontal/vertical prediction
        const moveDir = (localInput.right ? 1 : 0) - (localInput.left ? 1 : 0);
        const speed = 420 * (snap.mods ? snap.mods.speedMult : 1);
        if (moveDir !== 0 && Math.abs(this.predictedSelf.vx) < speed) {
          this.predictedSelf.vx += moveDir * 1400 * dt;
        }
        this.predictedSelf.x += this.predictedSelf.vx * dt;
        this.predictedSelf.y += this.predictedSelf.vy * dt;

        // Smooth FPS-independent reconciliation toward authoritative host position
        this.predictedSelf.x += (p.x - this.predictedSelf.x) * reconcileAlpha;
        this.predictedSelf.y += (p.y - this.predictedSelf.y) * reconcileAlpha;
        this.predictedSelf.vx += (p.vx - this.predictedSelf.vx) * reconcileAlpha;
        this.predictedSelf.vy += (p.vy - this.predictedSelf.vy) * reconcileAlpha;

        return {
          ...p,
          x: this.predictedSelf.x,
          y: this.predictedSelf.y,
        };
      }

      // Remote player: smooth interpolation + bounded extrapolation
      if (p.alive && snap.phase === 'playing') {
        return {
          ...p,
          x: p.x + p.vx * extrapSec * 0.5,
          y: p.y + p.vy * extrapSec * 0.5,
        };
      }
      return p;
    });

    return {
      ...snap,
      players: renderedPlayers,
    };
  }
}
