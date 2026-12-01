// MÁ IDEIA — Independent P2P Star-Topology Module (WebRTC + PeerJS)
// Zero dependencies on game simulation rules.
// Exposes ES module exports and window.maIdeiaOnline in the browser.

export const PREFIX = 'ma-ideia-v1-';
export const PEERJS_VERSION = '1.5.4';
export const PING_INTERVAL_MS = 1500;

const DEFAULT_PEERJS_URLS = [
  `https://unpkg.com/peerjs@${PEERJS_VERSION}/dist/peerjs.min.js`,
  `https://cdn.jsdelivr.net/npm/peerjs@${PEERJS_VERSION}/dist/peerjs.min.js`,
];

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 4) {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export function normalizeRoomCode(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function getInviteCodeFromUrl() {
  if (typeof window === 'undefined' || !window.location) return '';
  const params = new URLSearchParams(window.location.search);
  return normalizeRoomCode(params.get('sala') || '');
}

export function buildInviteLink(code) {
  if (typeof window === 'undefined' || !window.location) return `?sala=${code}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('sala', normalizeRoomCode(code));
  return url.toString();
}

let peerJsLoadPromise = null;

export function loadPeerJS(urls = DEFAULT_PEERJS_URLS) {
  if (typeof globalThis !== 'undefined' && globalThis.Peer) {
    return Promise.resolve(globalThis.Peer);
  }
  if (peerJsLoadPromise) return peerJsLoadPromise;
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('PeerJS requer navegador ou peerFactory injetado.'));
  }

  peerJsLoadPromise = new Promise((resolve, reject) => {
    let idx = 0;
    const tryNext = () => {
      if (idx >= urls.length) {
        peerJsLoadPromise = null;
        reject(new Error('Não foi possível carregar o PeerJS. Verifique sua conexão.'));
        return;
      }
      const url = urls[idx++];
      const script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = () => {
        if (globalThis.Peer) resolve(globalThis.Peer);
        else tryNext();
      };
      script.onerror = () => {
        script.remove();
        tryNext();
      };
      document.head.appendChild(script);
    };
    tryNext();
  });
  return peerJsLoadPromise;
}

function inspectDataChannel(conn) {
  const dc = conn && conn.dataChannel;
  if (!dc) {
    return { ordered: null, maxRetransmits: null, reliableConfig: !!(conn && conn.reliable) };
  }
  return {
    ordered: typeof dc.ordered === 'boolean' ? dc.ordered : null,
    maxRetransmits: typeof dc.maxRetransmits === 'number' ? dc.maxRetransmits : null,
    maxPacketLifeTime: typeof dc.maxPacketLifeTime === 'number' ? dc.maxPacketLifeTime : null,
    reliableConfig: !!(conn && conn.reliable),
  };
}

function classifyPeerError(err) {
  const type = err && err.type ? err.type : '';
  if (type === 'peer-unavailable') {
    return {
      code: 'room-not-found',
      message: 'Sala não encontrada. Confira o código ou se o anfitrião ainda está aberto.',
    };
  }
  if (type === 'unavailable-id') {
    return { code: 'id-collision', message: 'Código de sala já em uso.' };
  }
  if (type === 'network' || type === 'server-error' || type === 'socket-error') {
    return {
      code: 'signaling-error',
      message: 'Falha no servidor de sinalização PeerJS. Tente novamente em instantes.',
    };
  }
  if (type === 'webrtc' || type === 'ice-failed') {
    return {
      code: 'ice-failed',
      message: 'Conexão P2P bloqueada pela rede (NAT simétrico/firewall). Um servidor TURN pode ser necessário.',
    };
  }
  return {
    code: type || 'unknown',
    message: (err && err.message) || 'Erro inesperado na conexão P2P.',
  };
}

export class MaIdeiaOnline {
  constructor(options = {}) {
    this.prefix = options.prefix || PREFIX;
    this.iceServers = options.iceServers || DEFAULT_ICE_SERVERS;
    this.connectTimeoutMs = options.connectTimeoutMs || 12000;
    this.pingIntervalMs = options.pingIntervalMs || PING_INTERVAL_MS;
    this.maxPeers = options.maxPeers || 8;
    this.peerFactory = options.peerFactory || null;
    this.peerJsUrls = options.peerJsUrls || DEFAULT_PEERJS_URLS;

    this.role = null; // 'host' | 'guest' | null
    this.status = 'idle'; // 'idle' | 'connecting' | 'open' | 'error' | 'closed'
    this.roomCode = null;
    this.selfId = null;
    this.hostId = null;

    this.peer = null;
    this.peers = new Map();

    this._listeners = new Set();
    this._pingTimer = null;
    this._connectTimer = null;
    this._destroyed = false;
  }

  on(callbacks) {
    if (!callbacks || typeof callbacks !== 'object') return () => {};
    this._listeners.add(callbacks);
    return () => this._listeners.delete(callbacks);
  }

  _emit(hook, ...args) {
    for (const cb of this._listeners) {
      if (typeof cb[hook] === 'function') {
        try {
          cb[hook](...args);
        } catch (err) {
          console.error(`[online] ${hook} error:`, err);
        }
      }
    }
  }

  _setState(status, detail = {}) {
    this.status = status;
    this._emit('onStateChange', status, {
      role: this.role,
      roomCode: this.roomCode,
      selfId: this.selfId,
      ...detail,
    });
  }

  setMaxPeers(n) {
    this.maxPeers = Math.max(2, Math.min(12, Number(n) || 8));
  }

  getPeers() {
    const list = [];
    for (const entry of this.peers.values()) {
      list.push({
        peerId: entry.peerId,
        connected: entry.connected,
        ping: entry.ping,
        bufferedAmount: this.getBufferedAmount(entry.peerId),
        fastChannelInfo: entry.fastInfo,
        meta: entry.meta || {},
      });
    }
    return list;
  }

  getBufferedAmount(peerId) {
    const entry = this.peers.get(peerId);
    if (!entry) return 0;
    const fastBuf = entry.fast && entry.fast.dataChannel ? entry.fast.dataChannel.bufferedAmount || 0 : 0;
    const relBuf = entry.reliable && entry.reliable.dataChannel ? entry.reliable.dataChannel.bufferedAmount || 0 : 0;
    return Math.max(fastBuf, relBuf);
  }

  async _getPeerCtor() {
    if (this.peerFactory) return this.peerFactory;
    return await loadPeerJS(this.peerJsUrls);
  }

  async createRoom(options = {}) {
    this.disconnect('reinit');
    this._destroyed = false;
    this.role = 'host';
    if (options.maxPeers) this.setMaxPeers(options.maxPeers);
    this._setState('connecting', { message: 'Carregando PeerJS...' });

    let PeerCtor;
    try {
      PeerCtor = await this._getPeerCtor();
    } catch (err) {
      this._setState('error', { message: err.message });
      this._emit('onError', { code: 'peerjs-load', message: err.message });
      throw err;
    }

    const maxAttempts = 6;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const code = options.code && attempt === 0 ? normalizeRoomCode(options.code) : generateRoomCode(4);
      const fullId = `${this.prefix}${code}`;
      try {
        await this._openHostPeer(PeerCtor, fullId, code);
        return { roomCode: this.roomCode, peerId: this.selfId };
      } catch (err) {
        if (err && err.type === 'unavailable-id' && attempt < maxAttempts - 1) continue;
        const info = classifyPeerError(err);
        this._setState('error', info);
        this._emit('onError', info);
        throw err;
      }
    }
    throw new Error('Não foi possível reservar um código único de sala.');
  }

  _openHostPeer(PeerCtor, fullId, code) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const peer = new PeerCtor(fullId, {
        debug: 0,
        config: { iceServers: this.iceServers },
      });
      this.peer = peer;

      this._connectTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { peer.destroy(); } catch {}
          reject({ type: 'timeout', message: 'Tempo esgotado ao criar sala.' });
        }
      }, this.connectTimeoutMs);

      peer.on('open', (id) => {
        if (settled) return;
        settled = true;
        clearTimeout(this._connectTimer);
        this.selfId = id;
        this.hostId = id;
        this.roomCode = code;
        this._setState('open', { message: `Sala ${code} pronta.` });
        this._startPingLoop();
        resolve();
      });

      peer.on('connection', (conn) => this._handleIncomingHostConnection(conn));

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(this._connectTimer);
          try { peer.destroy(); } catch {}
          reject(err);
          return;
        }
        this._emit('onError', classifyPeerError(err));
      });

      peer.on('disconnected', () => {
        if (!this._destroyed && this.peer && !this.peer.destroyed) {
          try { this.peer.reconnect(); } catch {}
        }
      });

      peer.on('close', () => {
        if (!this._destroyed) {
          this._emit('onRoomClose', 'host-closed');
          this._setState('closed', { reason: 'host-closed' });
        }
      });
    });
  }

  _handleIncomingHostConnection(conn) {
    const peerId = conn.peer;
    const isFast = conn.label === 'fast' || conn.reliable === false;

    let entry = this.peers.get(peerId);
    if (!entry) {
      if (this.peers.size + 1 >= this.maxPeers) {
        conn.on('open', () => {
          try { conn.send({ __ctrl: 'full', maxPeers: this.maxPeers }); } catch {}
          setTimeout(() => { try { conn.close(); } catch {} }, 100);
        });
        return;
      }
      entry = {
        peerId,
        reliable: null,
        fast: null,
        connected: false,
        ping: 0,
        lastPongAt: Date.now(),
        meta: conn.metadata || {},
        fastInfo: null,
      };
      this.peers.set(peerId, entry);
    }

    if (isFast) entry.fast = conn;
    else entry.reliable = conn;

    const onOpen = () => {
      if (isFast) entry.fastInfo = inspectDataChannel(conn);
      if (!entry.connected && entry.reliable && entry.reliable.open) {
        entry.connected = true;
        this._emit('onPeerJoin', peerId, entry.meta);
      }
    };

    if (conn.open) onOpen();
    else conn.on('open', onOpen);

    conn.on('data', (data) => this._handleData(peerId, data, isFast ? 'fast' : 'reliable'));

    conn.on('close', () => {
      if (!isFast) this._removePeer(peerId, 'disconnected');
      else if (entry.fast === conn) entry.fast = null;
    });

    conn.on('error', (err) => {
      if (!isFast) this._emit('onError', classifyPeerError(err));
    });
  }

  async joinRoom(rawCode, options = {}) {
    const code = normalizeRoomCode(rawCode);
    if (!code) {
      const err = { code: 'invalid-code', message: 'Código de sala inválido.' };
      this._emit('onError', err);
      throw new Error(err.message);
    }

    this.disconnect('reinit');
    this._destroyed = false;
    this.role = 'guest';
    this.roomCode = code;
    this.hostId = `${this.prefix}${code}`;
    this._setState('connecting', { message: `Conectando à sala ${code}...` });

    let PeerCtor;
    try {
      PeerCtor = await this._getPeerCtor();
    } catch (err) {
      this._setState('error', { message: err.message });
      this._emit('onError', { code: 'peerjs-load', message: err.message });
      throw err;
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (errObj) => {
        if (settled) return;
        settled = true;
        clearTimeout(this._connectTimer);
        const info = errObj && errObj.code ? errObj : classifyPeerError(errObj);
        this._setState('error', info);
        this._emit('onError', info);
        this.disconnect('connect-failed');
        reject(new Error(info.message));
      };

      const peer = new PeerCtor(undefined, {
        debug: 0,
        config: { iceServers: this.iceServers },
      });
      this.peer = peer;

      this._connectTimer = setTimeout(() => {
        fail({
          code: 'ice-timeout',
          message: 'Tempo esgotado na conexão WebRTC. Em redes restritivas (NAT simétrico/firewall), um servidor TURN pode ser necessário.',
        });
      }, this.connectTimeoutMs);

      peer.on('open', (id) => {
        this.selfId = id;

        // Reliable channel for critical messages (lobby, votes, match results, sound cues)
        const relConn = peer.connect(this.hostId, {
          label: 'reliable',
          reliable: true,
          serialization: 'json',
          metadata: options.meta || {},
        });

        // Fast/unreliable channel for disposable 30Hz snapshots & 60Hz inputs.
        // We inspect actual dc.ordered/maxRetransmits at runtime instead of assuming reliable:false guarantees it.
        const fastConn = peer.connect(this.hostId, {
          label: 'fast',
          reliable: false,
          dcInit: { ordered: false, maxRetransmits: 0 },
          serialization: 'json',
          metadata: options.meta || {},
        });

        const entry = {
          peerId: this.hostId,
          reliable: relConn,
          fast: fastConn,
          connected: false,
          ping: 0,
          lastPongAt: Date.now(),
          meta: {},
          fastInfo: null,
        };
        this.peers.set(this.hostId, entry);

        const onRelOpen = () => {
          if (settled) return;
          settled = true;
          clearTimeout(this._connectTimer);
          entry.connected = true;
          this._setState('open', { message: `Conectado à sala ${code}.` });
          this._startPingLoop();
          this._emit('onPeerJoin', this.hostId, {});
          resolve({ roomCode: code, peerId: this.selfId, hostId: this.hostId });
        };

        if (relConn.open) onRelOpen();
        else relConn.on('open', onRelOpen);

        const onFastOpen = () => {
          entry.fastInfo = inspectDataChannel(fastConn);
        };
        if (fastConn.open) onFastOpen();
        else fastConn.on('open', onFastOpen);

        relConn.on('data', (data) => this._handleData(this.hostId, data, 'reliable'));
        fastConn.on('data', (data) => this._handleData(this.hostId, data, 'fast'));

        relConn.on('close', () => {
          if (!settled) {
            fail({ code: 'host-closed', message: 'Conexão encerrada pelo anfitrião.' });
            return;
          }
          if (!this._destroyed) {
            this._removePeer(this.hostId, 'host-disconnected');
            this._emit('onRoomClose', 'host-disconnected');
            this._setState('closed', { reason: 'host-disconnected' });
          }
        });

        relConn.on('error', (err) => {
          if (!settled) fail(err);
          else this._emit('onError', classifyPeerError(err));
        });
      });

      peer.on('error', (err) => {
        if (!settled) fail(err);
        else this._emit('onError', classifyPeerError(err));
      });
    });
  }

  _handleData(peerId, data, channelType) {
    if (!data || typeof data !== 'object') return;
    if (data.__ctrl === 'ping') {
      this._sendRaw(peerId, { __ctrl: 'pong', ts: data.ts }, true);
      return;
    }
    if (data.__ctrl === 'pong') {
      const entry = this.peers.get(peerId);
      if (entry && typeof data.ts === 'number') {
        const rtt = Math.max(0, Math.round(Date.now() - data.ts));
        entry.ping = entry.ping > 0 ? Math.round(entry.ping * 0.65 + rtt * 0.35) : rtt;
        entry.lastPongAt = Date.now();
        this._emit('onPing', peerId, entry.ping);
      }
      return;
    }
    if (data.__ctrl === 'full') {
      this._emit('onError', {
        code: 'room-full',
        message: `Sala cheia (limite de ${data.maxPeers || this.maxPeers} jogadores).`,
      });
      this.disconnect('room-full');
      return;
    }
    this._emit('onMessage', peerId, data, channelType);
  }

  _sendRaw(peerId, obj, reliable = false, maxBufferedAmount = 0) {
    const entry = this.peers.get(peerId);
    if (!entry || !entry.connected) return false;

    const conn = reliable
      ? entry.reliable
      : (entry.fast && entry.fast.open ? entry.fast : entry.reliable);

    if (!conn || !conn.open) return false;

    if (!reliable && maxBufferedAmount > 0 && conn.dataChannel) {
      if ((conn.dataChannel.bufferedAmount || 0) > maxBufferedAmount) {
        return false; // Drop stale disposable packet under congestion
      }
    }

    try {
      conn.send(obj);
      return true;
    } catch {
      return false;
    }
  }

  sendTo(peerId, obj, opts = {}) {
    return this._sendRaw(peerId, obj, Boolean(opts.reliable), opts.maxBufferedAmount || 0);
  }

  broadcast(obj, opts = {}) {
    const exclude = opts.excludePeerId || null;
    let sent = 0;
    for (const peerId of this.peers.keys()) {
      if (peerId === exclude) continue;
      if (this.sendTo(peerId, obj, opts)) sent++;
    }
    return sent;
  }

  send(obj, opts = {}) {
    if (this.role === 'guest' && this.hostId) {
      return this.sendTo(this.hostId, obj, opts);
    }
    if (this.role === 'host') {
      return this.broadcast(obj, opts) > 0;
    }
    return false;
  }

  _removePeer(peerId, reason) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.peers.delete(peerId);
    try { entry.fast && entry.fast.close(); } catch {}
    try { entry.reliable && entry.reliable.close(); } catch {}
    this._emit('onPeerLeave', peerId, reason);
  }

  _startPingLoop() {
    if (this._pingTimer) clearInterval(this._pingTimer);
    this._pingTimer = setInterval(() => {
      const now = Date.now();
      for (const [peerId, entry] of this.peers.entries()) {
        if (!entry.connected) continue;
        this._sendRaw(peerId, { __ctrl: 'ping', ts: now }, true);
      }
    }, this.pingIntervalMs);
  }

  disconnect(reason = 'manual') {
    this._destroyed = true;
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
    if (this._connectTimer) {
      clearTimeout(this._connectTimer);
      this._connectTimer = null;
    }
    for (const entry of this.peers.values()) {
      try { entry.fast && entry.fast.close(); } catch {}
      try { entry.reliable && entry.reliable.close(); } catch {}
    }
    this.peers.clear();
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
    const wasOpen = this.status === 'open';
    this.role = null;
    this.roomCode = null;
    this.selfId = null;
    this.hostId = null;
    if (reason !== 'reinit' && reason !== 'connect-failed') {
      this._setState('idle', { reason });
      if (wasOpen && reason === 'manual') {
        this._emit('onRoomClose', 'manual');
      }
    }
  }
}

export const maIdeiaOnline = new MaIdeiaOnline();

if (typeof window !== 'undefined') {
  window.maIdeiaOnline = maIdeiaOnline;
}
