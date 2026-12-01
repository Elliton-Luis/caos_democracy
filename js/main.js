// MÁ IDEIA — Main Application Controller (Menu, Lobby, Online P2P, Local Training & Game Loop)
import {
  DT,
  PLAYER_COLORS,
  DEFAULT_KEYBINDS,
  loadSettings,
  saveSettings,
  formatKeyCode,
} from './config.js';
import { MAP_LIST } from './maps.js';
import { WEAPONS, SPAWNABLE_WEAPON_IDS } from './weapons.js';
import { EVENT_LIST } from './events.js';
import { getOptionMeta } from './voting.js';
import { GameSimulation } from './physics.js';
import { maIdeiaOnline, getInviteCodeFromUrl, buildInviteLink, normalizeRoomCode } from './online.js';
import { HostNetcode, GuestNetcode } from './netcode.js';
import { SoundEngine } from './audio.js';
import { InputManager } from './input.js';
import { ArenaRenderer } from './renderer.js';
import { pickNarratorLine } from './narrator.js';
import {
  HAIR_STYLES,
  ACCESSORY_STYLES,
  OUTFIT_STYLES,
  FACE_STYLES,
  sanitizeAppearance,
  randomAppearance,
  drawCharacter,
} from './avatar.js';

const $ = (id) => document.getElementById(id);

let settings = loadSettings();
const sound = new SoundEngine();
sound.setVolume(settings.volume);
sound.setMuted(settings.muted);

const canvas = $('game-canvas');
const renderer = new ArenaRenderer(canvas, settings);
const input = new InputManager(canvas, settings.keybinds);
input.camera = renderer.camera;
input.attach();

// Persistent client token for reconnection slot restoration
let clientToken = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('ma_ideia_token') : null;
if (!clientToken) {
  clientToken = 'tk_' + Math.random().toString(36).slice(2, 10);
  try { sessionStorage.setItem('ma_ideia_token', clientToken); } catch {}
}

// App State
let mode = 'menu'; // 'menu' | 'lobby' | 'playing' | 'result'
let role = 'local'; // 'local' | 'host' | 'guest'
let localPlayerId = 'local-1';
let sim = null;
let hostNet = null;
let guestNet = null;
let lobbyPlayers = []; // [{ id, name, color, ping, isHost }]
let lobbyConfig = { mapId: 'industrial', roundsToWin: 3, chaosIntensity: 'normal' };
let lastVoteRenderKey = '';
let localSelectedVote = null;
let lastRenderedSummary = null;
let trainingBotCount = 0;

// Decoupled simulation/render loop
let rafId = null;
let lastFrameMs = performance.now();
let accumulator = 0;

function showScreen(name) {
  mode = name;
  $('screen-menu').classList.toggle('active', name === 'menu');
  $('screen-lobby').classList.toggle('active', name === 'lobby');
  $('screen-game').classList.toggle('active', name === 'playing');
  $('screen-result').classList.toggle('active', name === 'result');
  input.setEnabled(name === 'playing');
}

function getNickname() {
  const raw = ($('input-nick').value || '').trim();
  const nick = raw || `Caotico_${Math.floor(10 + Math.random() * 89)}`;
  settings.nickname = nick;
  saveSettings(settings);
  return nick;
}

function getSelectedColorHex() {
  return (settings.appearance && settings.appearance.outfitColor) || PLAYER_COLORS[settings.colorIndex % PLAYER_COLORS.length].hex;
}

function getLocalAppearance() {
  settings.appearance = sanitizeAppearance(settings.appearance, getSelectedColorHex());
  return { ...settings.appearance };
}

let previewTick = 0;
function renderAvatarPreviews() {
  previewTick++;
  const app = getLocalAppearance();
  const samplePlayer = {
    x: 0,
    y: 0,
    color: app.outfitColor,
    appearance: app,
    scale: 1,
    aimAngle: Math.sin(previewTick * 0.04) * 0.35,
    animPhase: previewTick * 0.1,
    grounded: true,
    weaponId: 'escopeta',
  };

  const menuCanvas = $('menu-avatar-canvas');
  if (menuCanvas && mode === 'menu') {
    const ctx = menuCanvas.getContext('2d');
    ctx.clearRect(0, 0, menuCanvas.width, menuCanvas.height);
    drawCharacter(ctx, { ...samplePlayer, x: menuCanvas.width * 0.5, y: menuCanvas.height * 0.62 }, {
      isLocal: false,
      tick: previewTick,
      showHud: false,
      zoom: 1.55,
    });
  }

  const modalEl = $('modal-avatar');
  const bigCanvas = $('avatar-preview-canvas');
  if (modalEl && !modalEl.classList.contains('hidden') && bigCanvas) {
    const ctx = bigCanvas.getContext('2d');
    ctx.clearRect(0, 0, bigCanvas.width, bigCanvas.height);
    ctx.fillStyle = '#0c1018';
    ctx.fillRect(0, 0, bigCanvas.width, bigCanvas.height);
    // Floor platform preview
    ctx.fillStyle = '#28364f';
    ctx.fillRect(24, 184, 152, 14);
    ctx.fillStyle = '#56d8ff';
    ctx.fillRect(24, 184, 152, 3);
    drawCharacter(ctx, { ...samplePlayer, x: bigCanvas.width * 0.5, y: 122 }, {
      isLocal: false,
      tick: previewTick,
      showHud: false,
      zoom: 2.65,
    });
  }
  requestAnimationFrame(renderAvatarPreviews);
}

function syncAppearanceChange() {
  saveSettings(settings);
  const app = getLocalAppearance();
  if (role === 'host') {
    const me = lobbyPlayers.find((p) => p.id === localPlayerId);
    if (me) {
      me.color = app.outfitColor;
      me.appearance = app;
    }
    broadcastLobbyState();
    renderLobby();
  } else if (role === 'guest') {
    maIdeiaOnline.send(
      { t: 'hello', clientToken, name: getNickname(), color: app.outfitColor, appearance: app },
      { reliable: true }
    );
  }
}

// ==================== POPULATE UI SELECTS ====================
function initStaticUI() {
  $('input-nick').value = settings.nickname || '';

  // Map selects
  for (const selId of ['lobby-map', 'tr-map']) {
    const sel = $(selId);
    sel.innerHTML = '';
    for (const m of MAP_LIST) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.name;
      sel.appendChild(opt);
    }
  }

  // Training weapons
  const trWep = $('tr-weapon');
  for (const wid of SPAWNABLE_WEAPON_IDS) {
    const opt = document.createElement('option');
    opt.value = wid;
    opt.textContent = WEAPONS[wid].name;
    trWep.appendChild(opt);
  }

  // Training events
  const trEv = $('tr-event');
  for (const ev of EVENT_LIST) {
    const opt = document.createElement('option');
    opt.value = ev.id;
    opt.textContent = ev.name;
    trEv.appendChild(opt);
  }

  // Color swatches (quick outfit color change in lobby)
  const cp = $('lobby-colors');
  cp.innerHTML = '';
  PLAYER_COLORS.forEach((c, idx) => {
    const btn = document.createElement('button');
    btn.className = 'color-swatch' + (idx === settings.colorIndex ? ' selected' : '');
    btn.style.background = c.hex;
    btn.title = c.name;
    btn.onclick = () => {
      settings.colorIndex = idx;
      settings.appearance.outfitColor = c.hex;
      $('av-outfit-color').value = c.hex;
      cp.querySelectorAll('.color-swatch').forEach((el, i) => el.classList.toggle('selected', i === idx));
      syncAppearanceChange();
    };
    cp.appendChild(btn);
  });

  // Character Creator selects & pickers
  const fillSelect = (id, list) => {
    const sel = $(id);
    sel.innerHTML = '';
    for (const item of list) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.name;
      sel.appendChild(opt);
    }
  };
  fillSelect('av-hair', HAIR_STYLES);
  fillSelect('av-acc', ACCESSORY_STYLES);
  fillSelect('av-outfit', OUTFIT_STYLES);
  fillSelect('av-face', FACE_STYLES);

  const syncAvatarInputsFromSettings = () => {
    const app = getLocalAppearance();
    $('av-hair').value = app.hair;
    $('av-hair-color').value = app.hairColor;
    $('av-acc').value = app.accessory;
    $('av-outfit').value = app.outfit;
    $('av-outfit-color').value = app.outfitColor;
    $('av-face').value = app.face;
    $('av-skin-color').value = app.skinColor;
  };
  syncAvatarInputsFromSettings();

  $('av-hair').onchange = (e) => { settings.appearance.hair = e.target.value; syncAppearanceChange(); };
  $('av-hair-color').oninput = $('av-hair-color').onchange = (e) => { settings.appearance.hairColor = e.target.value; syncAppearanceChange(); };
  $('av-acc').onchange = (e) => { settings.appearance.accessory = e.target.value; syncAppearanceChange(); };
  $('av-outfit').onchange = (e) => { settings.appearance.outfit = e.target.value; syncAppearanceChange(); };
  $('av-outfit-color').oninput = $('av-outfit-color').onchange = (e) => { settings.appearance.outfitColor = e.target.value; syncAppearanceChange(); };
  $('av-face').onchange = (e) => { settings.appearance.face = e.target.value; syncAppearanceChange(); };
  $('av-skin-color').oninput = $('av-skin-color').onchange = (e) => { settings.appearance.skinColor = e.target.value; syncAppearanceChange(); };

  $('btn-open-avatar').onclick = () => { syncAvatarInputsFromSettings(); $('modal-avatar').classList.remove('hidden'); };
  $('btn-lobby-avatar').onclick = () => { syncAvatarInputsFromSettings(); $('modal-avatar').classList.remove('hidden'); };
  $('btn-avatar-random').onclick = () => {
    settings.appearance = randomAppearance();
    syncAvatarInputsFromSettings();
    syncAppearanceChange();
  };

  renderAvatarPreviews();

  // Settings controls
  $('set-volume').value = Math.round(settings.volume * 100);
  $('set-volume-val').textContent = `${Math.round(settings.volume * 100)}%`;
  $('set-muted').checked = settings.muted;
  $('set-particles').checked = settings.reduceParticles;
  $('set-shake').checked = settings.reduceShake;
  $('set-flashes').checked = settings.reduceFlashes;
  renderKeybindsUI();
}

const KEYBIND_LABELS = {
  left: 'Esquerda',
  right: 'Direita',
  jump: 'Pular',
  down: 'Descer',
  dash: 'Dash',
  pickup: 'Pegar arma',
  reload: 'Recarregar',
  throwItem: 'Arremessar',
  callVote: 'Chamar votação',
  vote1: 'Voto 1',
  vote2: 'Voto 2',
  vote3: 'Voto 3',
  vote4: 'Voto 4',
};

function renderKeybindsUI() {
  const container = $('keybind-list');
  container.innerHTML = '';
  for (const [action, label] of Object.entries(KEYBIND_LABELS)) {
    const row = document.createElement('div');
    row.className = 'keybind-item';
    const span = document.createElement('span');
    span.textContent = label;
    const btn = document.createElement('button');
    btn.className = 'btn ghost small-btn';
    btn.textContent = formatKeyCode(settings.keybinds[action]);
    btn.onclick = () => {
      btn.textContent = 'APERTE...';
      const handler = (e) => {
        e.preventDefault();
        window.removeEventListener('keydown', handler, true);
        settings.keybinds[action] = e.code;
        saveSettings(settings);
        input.setKeybinds(settings.keybinds);
        renderKeybindsUI();
      };
      window.addEventListener('keydown', handler, true);
    };
    row.appendChild(span);
    row.appendChild(btn);
    container.appendChild(row);
  }
}

// ==================== LOBBY HELPERS ====================
function renderLobby() {
  $('lobby-code').textContent = maIdeiaOnline.roomCode || '----';
  $('lobby-player-count').textContent = String(lobbyPlayers.length);
  $('host-tab-warning').classList.toggle('hidden', role !== 'host');

  const isHost = role === 'host';
  $('lobby-map').disabled = !isHost;
  $('lobby-rounds').disabled = !isHost;
  $('lobby-rounds').parentElement.classList.toggle('hidden', lobbyConfig.mapId === 'industrial');
  $('lobby-chaos').disabled = !isHost;
  $('btn-start-match').classList.toggle('hidden', !isHost);
  $('lobby-map').value = lobbyConfig.mapId;
  $('lobby-rounds').value = String(lobbyConfig.roundsToWin);
  $('lobby-chaos').value = lobbyConfig.chaosIntensity;

  const ul = $('lobby-players');
  ul.innerHTML = '';
  for (const p of lobbyPlayers) {
    const li = document.createElement('li');
    const left = document.createElement('span');
    const dot = document.createElement('span');
    dot.className = 'player-dot';
    dot.style.background = p.color;
    left.appendChild(dot);
    left.appendChild(document.createTextNode(p.name + (p.isHost ? ' (HOST)' : '')));
    const right = document.createElement('span');
    right.className = 'ping-tag';
    right.textContent = p.isHost ? '0 ms' : `${p.ping || 0} ms`;
    li.appendChild(left);
    li.appendChild(right);
    ul.appendChild(li);
  }
}

function broadcastLobbyState() {
  if (role !== 'host') return;
  maIdeiaOnline.broadcast(
    { t: 'lobby', players: lobbyPlayers, config: lobbyConfig },
    { reliable: true }
  );
}

// ==================== ONLINE P2P EVENTS ====================
maIdeiaOnline.on({
  onStateChange: (status, detail) => {
    if (mode === 'menu' && detail && detail.message) {
      $('menu-status').textContent = detail.message;
    }
  },
  onError: (err) => {
    const msg = (err && err.message) || 'Erro de conexão.';
    $('menu-status').textContent = msg;
    $('lobby-status').textContent = msg;
  },
  onPeerJoin: (peerId) => {
    if (role === 'guest') {
      // Introduce ourselves to host with full custom appearance
      maIdeiaOnline.send(
        { t: 'hello', clientToken, name: getNickname(), color: getSelectedColorHex(), appearance: getLocalAppearance() },
        { reliable: true }
      );
    } else if (role === 'host') {
      broadcastLobbyState();
    }
    void peerId;
  },
  onPeerLeave: (peerId) => {
    if (role === 'host') {
      lobbyPlayers = lobbyPlayers.filter((p) => p.id !== peerId);
      if (hostNet) hostNet.handleGuestDisconnect(peerId);
      broadcastLobbyState();
      renderLobby();
    }
  },
  onPing: (peerId, ping) => {
    if (role === 'host') {
      const entry = lobbyPlayers.find((p) => p.id === peerId);
      if (entry) {
        entry.ping = ping;
        if (mode === 'lobby') {
          renderLobby();
          broadcastLobbyState();
        }
      }
    }
  },
  onRoomClose: (reason) => {
    if (role === 'guest') {
      stopLoop();
      showScreen('menu');
      $('menu-status').textContent = reason === 'host-disconnected'
        ? 'O anfitrião desconectou. A sala foi encerrada.'
        : 'Desconectado da sala.';
    }
  },
  onMessage: (peerId, msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (role === 'host') {
      handleHostMessage(peerId, msg);
    } else if (role === 'guest') {
      handleGuestMessage(msg);
    }
  },
});

function handleHostMessage(peerId, msg) {
  if (msg.t === 'hello') {
    const name = String(msg.name || 'Convidado').slice(0, 16);
    const appearance = sanitizeAppearance(msg.appearance, msg.color || PLAYER_COLORS[1].hex);
    const color = appearance.outfitColor;

    // Update or add in lobby
    let existing = lobbyPlayers.find((p) => p.id === peerId);
    if (!existing) {
      lobbyPlayers.push({ id: peerId, name, color, appearance, ping: 0, isHost: false, clientToken: msg.clientToken });
    } else {
      existing.name = name;
      existing.color = color;
      existing.appearance = appearance;
    }

    // If match is already running, support reconnection!
    if (mode === 'playing' && hostNet && sim) {
      const reg = hostNet.registerGuest(peerId, { clientToken: msg.clientToken, name, color, appearance });
      maIdeiaOnline.sendTo(peerId, { t: 'start', playerId: reg.player.id, config: lobbyConfig }, { reliable: true });
    } else {
      broadcastLobbyState();
      renderLobby();
    }
    return;
  }

  if (hostNet && mode === 'playing') {
    hostNet.handleMessage(peerId, msg);
  }
}

function handleGuestMessage(msg) {
  if (msg.t === 'lobby') {
    lobbyPlayers = msg.players || [];
    if (msg.config) lobbyConfig = { ...lobbyConfig, ...msg.config };
    if (mode === 'lobby') renderLobby();
    return;
  }
  if (msg.t === 'start') {
    localPlayerId = msg.playerId || maIdeiaOnline.selfId;
    guestNet = new GuestNetcode(localPlayerId);
    lastRenderedSummary = null;
    $('training-bar').classList.add('hidden');
    showScreen('playing');
    startLoop();
    return;
  }
  if (msg.t === 'snap' && guestNet) {
    guestNet.receiveSnapshot(msg.data, performance.now());
    return;
  }
  if (msg.t === 'fx' && guestNet) {
    if (guestNet.dedupFxTick(msg.tick)) {
      if (msg.vfx) renderer.ingestVisualEvents(msg.vfx);
      if (msg.sfx) {
        const listener = guestNet.currSnap && guestNet.currSnap.players.find((p) => p.id === localPlayerId);
        for (const s of msg.sfx) sound.play(s.type, s, listener);
      }
    }
    return;
  }
  if (msg.t === 'match_over') {
    showMatchResult(msg.summary);
  }
}

// ==================== START ONLINE / TRAINING ====================
async function createOnlineRoom() {
  const nick = getNickname();
  $('menu-status').textContent = 'Criando sala...';
  try {
    await maIdeiaOnline.createRoom({ maxPeers: 8 });
    role = 'host';
    localPlayerId = maIdeiaOnline.selfId;
    lobbyPlayers = [{ id: localPlayerId, name: nick, color: getSelectedColorHex(), appearance: getLocalAppearance(), ping: 0, isHost: true }];
    showScreen('lobby');
    renderLobby();
    $('lobby-status').textContent = 'Compartilhe o link com seus amigos.';
  } catch (err) {
    $('menu-status').textContent = (err && err.message) || 'Erro ao criar sala.';
  }
}

async function joinOnlineRoom(codeRaw) {
  const code = normalizeRoomCode(codeRaw);
  if (!code) {
    $('menu-status').textContent = 'Digite um código de sala válido.';
    return;
  }
  getNickname();
  $('menu-status').textContent = `Entrando na sala ${code}...`;
  try {
    await maIdeiaOnline.joinRoom(code);
    role = 'guest';
    localPlayerId = maIdeiaOnline.selfId;
    showScreen('lobby');
    renderLobby();
    $('lobby-status').textContent = 'Aguardando o anfitrião iniciar a partida...';
  } catch (err) {
    $('menu-status').textContent = (err && err.message) || 'Não foi possível entrar na sala.';
  }
}

function startOnlineMatchAsHost() {
  if (role !== 'host') return;
  if (lobbyPlayers.length < 2) {
    $('lobby-status').textContent = 'Precisa de pelo menos 2 jogadores! (Use Treinamento Local para jogar sozinho.)';
    return;
  }
  sim = new GameSimulation({
    mapId: lobbyConfig.mapId,
    roundsToWin: lobbyConfig.roundsToWin,
    chaosIntensity: lobbyConfig.chaosIntensity,
    trainingMode: false,
  });
  hostNet = new HostNetcode(sim, maIdeiaOnline);

  for (const lp of lobbyPlayers) {
    if (lp.isHost) {
      sim.addPlayer({ id: lp.id, name: lp.name, color: lp.color, appearance: lp.appearance || getLocalAppearance() });
    } else {
      hostNet.registerGuest(lp.id, { clientToken: lp.clientToken, name: lp.name, color: lp.color, appearance: lp.appearance });
    }
  }

  sim.startMatch(lobbyConfig);
  lastRenderedSummary = null;

  for (const lp of lobbyPlayers) {
    if (!lp.isHost) {
      maIdeiaOnline.sendTo(lp.id, { t: 'start', playerId: lp.id, config: lobbyConfig }, { reliable: true });
    }
  }

  $('training-bar').classList.add('hidden');
  showScreen('playing');
  startLoop();
}

function startLocalTraining() {
  role = 'local';
  localPlayerId = 'local-1';
  trainingBotCount = 1;
  sim = new GameSimulation({
    mapId: $('tr-map').value || 'laboratorio',
    trainingMode: true,
    chaosIntensity: 'normal',
  });
  sim.addPlayer({ id: localPlayerId, name: getNickname(), color: getSelectedColorHex(), appearance: getLocalAppearance() });
  sim.addPlayer({ id: 'bot-1', name: 'Bot_1', color: PLAYER_COLORS[1].hex, appearance: randomAppearance(), isBot: true });
  sim.startMatch({ mapId: sim.mapId });
  $('tr-add-bot').textContent = `+ BOT (${trainingBotCount}/3)`;
  $('training-bar').classList.remove('hidden');
  showScreen('playing');
  startLoop();
}

// ==================== VOTE & SPECTATOR CALLBACKS ====================
function triggerCallVote() {
  if (mode !== 'playing') return;
  if (role === 'local' || role === 'host') {
    if (sim) sim.callVote(localPlayerId);
  } else if (role === 'guest' && guestNet) {
    maIdeiaOnline.send(guestNet.buildCallVotePacket(), { reliable: true });
  }
}

input.onCallVoteKey = triggerCallVote;
$('btn-call-vote').onclick = triggerCallVote;

input.onVoteKey = (optIdx) => {
  if (mode !== 'playing') return;
  localSelectedVote = optIdx;
  if (role === 'local' || role === 'host') {
    if (sim && sim.voting.current && !sim.voting.current.closed) {
      sim.castVote(localPlayerId, optIdx, sim.voting.current.voteId);
    }
  } else if (role === 'guest' && guestNet && guestNet.currSnap) {
    const v = guestNet.currSnap.voting && guestNet.currSnap.voting.current;
    if (v && !v.closed) {
      maIdeiaOnline.send(guestNet.buildVotePacket(optIdx, v.voteId), { reliable: true });
    }
  }
};

input.onSpectatorClick = (arenaX, arenaY) => {
  if (mode !== 'playing') return;
  const snap = role === 'guest' ? (guestNet && guestNet.currSnap) : (sim && sim.getSnapshot());
  if (!snap || snap.phase !== 'playing') return;
  const me = snap.players.find((p) => p.id === localPlayerId);
  if (!me || me.alive || me.revengeUsed) return;
  if (me.revengeReadyTick == null || snap.tick < me.revengeReadyTick) return;

  if (role === 'local' || role === 'host') {
    sim.triggerPosthumousRevenge(localPlayerId, arenaX, arenaY);
  } else if (role === 'guest' && guestNet) {
    maIdeiaOnline.send(guestNet.buildRevengePacket(arenaX, arenaY), { reliable: true });
  }
};

// ==================== GAME LOOP ====================
function startLoop() {
  stopLoop();
  lastFrameMs = performance.now();
  accumulator = 0;
  rafId = requestAnimationFrame(loop);
}

function stopLoop() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function loop(nowMs) {
  rafId = requestAnimationFrame(loop);
  const frameDt = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
  lastFrameMs = nowMs;

  if (role === 'local' || role === 'host') {
    accumulator += frameDt;
    const me = sim.players.get(localPlayerId);
    const sampled = input.sample(me ? me.x : 640, me ? me.y : 360);
    sim.setPlayerInput(localPlayerId, sampled);

    let steps = 0;
    while (accumulator >= DT && steps < 4) {
      if (role === 'host' && hostNet) hostNet.enforceInputTimeouts();
      sim.step();
      renderer.ingestVisualEvents(sim.visualEvents);
      for (const s of sim.soundEvents) sound.play(s.type, s, sim.players.get(localPlayerId));
      if (role === 'host' && hostNet) hostNet.broadcastTickUpdates();

      if (sim.phase === 'match_over' && !lastRenderedSummary) {
        const summary = sim.getMatchSummary();
        lastRenderedSummary = summary;
        if (role === 'host') {
          maIdeiaOnline.broadcast({ t: 'match_over', summary }, { reliable: true });
        }
        showMatchResult(summary);
        return;
      }

      accumulator -= DT;
      steps++;
    }

    const snap = sim.getSnapshot();
    renderer.render(snap, frameDt, localPlayerId, sim.ragdolls);
    updateHUD(snap);
  } else if (role === 'guest' && guestNet) {
    const authMe = guestNet.currSnap && guestNet.currSnap.players.find((p) => p.id === localPlayerId);
    const sampled = input.sample(authMe ? authMe.x : 640, authMe ? authMe.y : 360);
    // Send inputs at up to 60Hz over fast channel
    accumulator += frameDt;
    if (accumulator >= DT) {
      accumulator %= DT;
      maIdeiaOnline.send(guestNet.buildInputPacket(sampled), { reliable: false, maxBufferedAmount: 32768 });
    }
    const renderSnap = guestNet.buildRenderSnapshot(sampled, frameDt, nowMs);
    if (renderSnap) {
      renderer.render(renderSnap, frameDt, localPlayerId);
      updateHUD(renderSnap);
    }
  }
}

// ==================== HUD UPDATES ====================
function updateHUD(snap) {
  const deathmatch = snap.mapId === 'industrial';
  $('hud-round').textContent = snap.hazards && snap.hazards.suddenDeathActive
    ? 'MORTE SÚBITA!'
    : deathmatch ? `TEMPO ${Math.floor(Math.max(0, 300 - snap.roundElapsedTicks / 60) / 60)}:${String(Math.floor(Math.max(0, 300 - snap.roundElapsedTicks / 60) % 60)).padStart(2, '0')}` : `RODADA ${snap.roundNumber}`;

  // Scores
  const scoresEl = $('hud-scores');
  scoresEl.innerHTML = '';
  for (const p of snap.players) {
    const chip = document.createElement('div');
    chip.className = 'score-chip' + (p.alive ? '' : ' dead');
    chip.style.borderLeftColor = p.color;
    chip.textContent = `${p.name} [${p.wins}/${deathmatch ? 25 : snap.roundsToWin}]`;
    scoresEl.appendChild(chip);
  }

  // Active round rule + active events (max 2)
  const evEl = $('hud-events');
  evEl.innerHTML = '';
  if (snap.roundRuleName) {
    const ruleChip = document.createElement('div');
    ruleChip.className = 'event-chip rule-chip';
    ruleChip.textContent = `REGRA: ${snap.roundRuleName}`;
    evEl.appendChild(ruleChip);
  }
  for (const ev of snap.activeEvents || []) {
    const rem = Math.max(0, (ev.endTick - snap.tick) / 60).toFixed(1);
    const chip = document.createElement('div');
    chip.className = 'event-chip';
    chip.textContent = `${ev.name} (${rem}s)`;
    evEl.appendChild(chip);
  }

  // Narrator
  const narEl = $('hud-narrator');
  if (snap.narrator && snap.narrator.text) {
    narEl.textContent = snap.narrator.text;
    narEl.classList.remove('hidden');
  } else {
    narEl.classList.add('hidden');
  }

  // Local player weapon & spectator status
  const me = snap.players.find((p) => p.id === localPlayerId);
  if (me) {
    const wDef = me.weaponId ? WEAPONS[me.weaponId] : null;
    $('hud-weapon-name').textContent = (deathmatch ? `VIDA ${me.health} · ` : '') + (wDef ? wDef.name.toUpperCase() : 'MÃOS LIMPAS (EMPURRÃO)');
    $('hud-weapon-ammo').textContent = wDef ? String(me.ammo) : '∞';

    const specEl = $('hud-spectator');
    if (!me.alive && snap.phase === 'playing') {
      specEl.classList.remove('hidden');
      if (deathmatch) {
        specEl.textContent = `RENASCIMENTO EM ${Math.max(0, Math.ceil((me.respawnTick - snap.tick) / 60))}s`;
      } else if (me.revengeUsed) {
        specEl.textContent = 'ESPECTADOR — Você ainda pode votar (1/2/3)!';
      } else if (me.revengeReadyTick != null && snap.tick >= me.revengeReadyTick) {
        specEl.textContent = 'VINGANÇA PÓSTUMA PRONTA — Clique em qualquer lugar da arena!';
      } else {
        const wait = Math.max(1, Math.ceil(((me.revengeReadyTick || snap.tick) - snap.tick) / 60));
        specEl.textContent = `ESPECTADOR — Vingança Póstuma em ${wait}s (você pode votar!)`;
      }
    } else {
      specEl.classList.add('hidden');
    }
  }

  // Call Vote button live cooldown display
  const callBtn = $('btn-call-vote');
  const cdTicks = snap.voteCooldownRemainingTicks || 0;
  if (snap.phase === 'playing' && cdTicks <= 0) {
    callBtn.disabled = false;
    callBtn.textContent = 'CHAMAR VOTAÇÃO [V]';
  } else if (snap.phase === 'vote_pause' || snap.phase === 'rule_vote') {
    callBtn.disabled = true;
    callBtn.textContent = 'VOTAÇÃO EM ANDAMENTO...';
  } else {
    callBtn.disabled = true;
    const sec = Math.max(1, Math.ceil(cdTicks / 60));
    callBtn.textContent = `VOTAÇÃO EM ${sec}s`;
  }

  // Voting UI (handles both Round-Start Rule Vote and Emergency Pause Vote with 4 options)
  const voteEl = $('hud-vote');
  const v = snap.voting && snap.voting.current;
  if (v) {
    voteEl.classList.remove('hidden');
    const isRuleVote = v.kind === 'rule';
    $('vote-title').textContent = isRuleVote ? 'REGRA DO ROUND (1 / 2 / 3 / 4)' : 'VOTAÇÃO DEMOCRÁTICA (1-4)';
    const callerEl = $('vote-caller');
    if (v.callerName) {
      callerEl.textContent = `${v.callerName} abriu a votação!`;
      callerEl.classList.remove('hidden');
    } else {
      callerEl.classList.add('hidden');
    }
    const remSec = Math.max(0, (v.endTick - snap.tick) / 60).toFixed(1) + 's';
    $('vote-timer').textContent = remSec;

    const myVote = v.votes && v.votes[localPlayerId] != null ? v.votes[localPlayerId] : localSelectedVote;
    const key = `${v.voteId}:${v.kind}:${v.closed}:${v.winnerIndex}:${(v.tallies || []).join(',')}:${myVote}`;
    if (key !== lastVoteRenderKey) {
      lastVoteRenderKey = key;
      const optsEl = $('vote-options');
      optsEl.innerHTML = '';
      v.options.forEach((evId, idx) => {
        const meta = getOptionMeta(evId);
        const btn = document.createElement('button');
        btn.className = 'vote-opt'
          + (myVote === idx ? ' selected' : '')
          + (v.closed && v.winnerIndex === idx ? ' winner' : '');
        btn.innerHTML = `<span><span class="vote-key">${idx + 1}</span>${meta.name}<span class="vote-desc">${meta.desc}</span></span><span class="vote-count">${(v.tallies && v.tallies[idx]) || 0}</span>`;
        btn.onclick = () => input.onVoteKey(idx);
        optsEl.appendChild(btn);
      });
    }
  } else {
    voteEl.classList.add('hidden');
    localSelectedVote = null;
    lastVoteRenderKey = '';
  }
}

// ==================== RESULT SCREEN ====================
function showMatchResult(summary) {
  stopLoop();
  showScreen('result');
  $('result-winner').textContent = summary.winnerName ? `${summary.winnerName} VENCEU!` : 'EMPATE GERAL!';
  $('result-winner').style.color = summary.winnerColor || '#ffe600';
  $('result-quip').textContent = pickNarratorLine('win');

  const awardsEl = $('result-awards');
  awardsEl.innerHTML = '';
  for (const a of summary.awards || []) {
    const card = document.createElement('div');
    card.className = 'award-card';
    card.style.borderLeftColor = a.color || '#ff3b5c';
    card.innerHTML = `
      <div class="award-title">${a.title}</div>
      <div class="award-player" style="color:${a.color}">${a.playerName}</div>
      <div class="award-detail">${a.detail}</div>
    `;
    awardsEl.appendChild(card);
  }

  $('btn-rematch').classList.toggle('hidden', role === 'guest');
}

// ==================== EVENT BINDINGS ====================
$('btn-create-room').onclick = createOnlineRoom;
$('btn-join-room').onclick = () => joinOnlineRoom($('input-room-code').value);
$('btn-training').onclick = startLocalTraining;
$('btn-howto').onclick = () => $('modal-howto').classList.remove('hidden');
$('btn-settings').onclick = () => $('modal-settings').classList.remove('hidden');

document.querySelectorAll('.modal-close').forEach((btn) => {
  btn.onclick = () => $(btn.dataset.close).classList.add('hidden');
});

$('btn-copy-link').onclick = async () => {
  const link = buildInviteLink(maIdeiaOnline.roomCode || '');
  try {
    await navigator.clipboard.writeText(link);
    $('lobby-status').textContent = `Link copiado: ${link}`;
  } catch {
    $('lobby-status').textContent = link;
  }
};

$('btn-leave-lobby').onclick = () => {
  maIdeiaOnline.disconnect('manual');
  showScreen('menu');
};

$('lobby-map').onchange = (e) => {
  lobbyConfig.mapId = e.target.value;
  renderLobby();
  broadcastLobbyState();
};
$('lobby-rounds').onchange = (e) => {
  lobbyConfig.roundsToWin = Number(e.target.value) || 3;
  broadcastLobbyState();
};
$('lobby-chaos').onchange = (e) => {
  lobbyConfig.chaosIntensity = e.target.value;
  broadcastLobbyState();
};
$('btn-start-match').onclick = startOnlineMatchAsHost;

$('btn-mute-hud').onclick = () => {
  settings.muted = !settings.muted;
  sound.setMuted(settings.muted);
  $('set-muted').checked = settings.muted;
  $('btn-mute-hud').textContent = settings.muted ? 'MUDO' : 'SOM';
  saveSettings(settings);
};

$('btn-exit-game').onclick = () => {
  stopLoop();
  maIdeiaOnline.disconnect('manual');
  sim = null;
  hostNet = null;
  guestNet = null;
  showScreen('menu');
};

$('btn-rematch').onclick = () => {
  if (role === 'host' && sim) {
    lastRenderedSummary = null;
    sim.rematch();
    for (const lp of lobbyPlayers) {
      if (!lp.isHost) {
        maIdeiaOnline.sendTo(lp.id, { t: 'start', playerId: lp.id, config: lobbyConfig }, { reliable: true });
      }
    }
    showScreen('playing');
    startLoop();
  } else if (role === 'local' && sim) {
    lastRenderedSummary = null;
    sim.rematch();
    showScreen('playing');
    startLoop();
  }
};

$('btn-result-menu').onclick = () => {
  stopLoop();
  maIdeiaOnline.disconnect('manual');
  showScreen('menu');
};

// Training toolbar actions
$('tr-map').onchange = (e) => {
  if (sim && role === 'local') {
    sim.setMap(e.target.value);
    sim.startRound();
  }
};
$('tr-spawn-weapon').onclick = () => {
  if (sim && role === 'local') sim.spawnRandomPickup($('tr-weapon').value);
};
$('tr-trigger-event').onclick = () => {
  if (sim && role === 'local') sim.activateEvent($('tr-event').value);
};
$('tr-start-vote').onclick = () => {
  if (sim && role === 'local') {
    sim.voteCooldownUntilTick = 0;
    sim.callVote(localPlayerId);
  }
};
$('tr-add-bot').onclick = () => {
  if (!sim || role !== 'local') return;
  if (trainingBotCount >= 3) {
    // Cycle back to 0 bots
    for (let i = 1; i <= 3; i++) sim.removePlayer(`bot-${i}`);
    trainingBotCount = 0;
  } else {
    trainingBotCount++;
    const col = PLAYER_COLORS[(trainingBotCount + 1) % PLAYER_COLORS.length].hex;
    sim.addPlayer({ id: `bot-${trainingBotCount}`, name: `Bot_${trainingBotCount}`, color: col, appearance: randomAppearance(), isBot: true });
    sim.startRound();
  }
  $('tr-add-bot').textContent = `+ BOT (${trainingBotCount}/3)`;
};
$('tr-reset').onclick = () => {
  if (sim && role === 'local') sim.startRound();
};

// Settings bindings
$('set-volume').oninput = (e) => {
  settings.volume = Number(e.target.value) / 100;
  $('set-volume-val').textContent = `${e.target.value}%`;
  sound.setVolume(settings.volume);
  saveSettings(settings);
};
$('set-muted').onchange = (e) => {
  settings.muted = e.target.checked;
  sound.setMuted(settings.muted);
  $('btn-mute-hud').textContent = settings.muted ? 'MUDO' : 'SOM';
  saveSettings(settings);
};
$('set-particles').onchange = (e) => {
  settings.reduceParticles = e.target.checked;
  renderer.updateSettings(settings);
  saveSettings(settings);
};
$('set-shake').onchange = (e) => {
  settings.reduceShake = e.target.checked;
  renderer.updateSettings(settings);
  saveSettings(settings);
};
$('set-flashes').onchange = (e) => {
  settings.reduceFlashes = e.target.checked;
  renderer.updateSettings(settings);
  saveSettings(settings);
};
$('btn-reset-keys').onclick = () => {
  settings.keybinds = { ...DEFAULT_KEYBINDS };
  saveSettings(settings);
  input.setKeybinds(settings.keybinds);
  renderKeybindsUI();
};

// Init + Auto-join via ?sala=ABCD
initStaticUI();
const inviteCode = getInviteCodeFromUrl();
if (inviteCode) {
  $('input-room-code').value = inviteCode;
  if (settings.nickname) {
    joinOnlineRoom(inviteCode);
  } else {
    $('menu-status').textContent = `Convite para sala ${inviteCode} detectado! Digite seu apelido e clique em ENTRAR.`;
  }
}
