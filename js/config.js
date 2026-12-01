// MÁ IDEIA — Core Configuration & Constants

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const SNAPSHOT_RATE = 30;
export const SNAPSHOT_INTERVAL_TICKS = Math.max(1, Math.round(TICK_RATE / SNAPSHOT_RATE));
export const PING_INTERVAL_MS = 1500;

export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 720;

export const MATCH_DEFAULTS = {
  roundsToWin: 3,
  maxPlayers: 8,
  experimentalMaxPlayers: 12,
  ruleVoteSeconds: 5,
  countdownSeconds: 3,
  graceSeconds: 5,
  voteIntervalSeconds: 12,
  voteDurationSeconds: 4,
  eventTelegraphSeconds: 1.2,
  suddenDeathSeconds: 90,
  chaosIntensity: 'normal', // 'normal' | 'irresponsavel'
  mapId: 'laboratorio',
};

export const PHYSICS_BASE = {
  gravity: 1850,
  maxFallSpeed: 960,
  maxSpeed: 980,
  moveAccel: 5400,
  airAccel: 3800,
  moveMaxSpeed: 435,
  groundFriction: 22,
  airDrag: 2.6,
  jumpSpeed: 660,
  doubleJumpSpeed: 610,
  jumpCutMult: 0.55,    // releasing jump early cuts upward velocity for precise platforming
  coyoteTicks: 7,       // ~116ms
  jumpBufferTicks: 8,   // ~133ms
  dashSpeed: 790,
  dashDurationTicks: 7,
  dashEndRetention: 0.52, // snappy transition back to normal speed after dash
  dashCooldownTicks: 48,  // 0.8s
  playerRadius: 18,
  playerHeight: 46,
  playerWidth: 28,
  playerMass: 1.0,
  playerRestitution: 0.12,
  pushRange: 72,
  pushForce: 510,
  pushCooldownTicks: 22, // ~0.37s
  grabRange: 56,
  grabMaxTicks: 70,      // ~1.16s max hold
  grabEscapePresses: 4,
  grabThrowForce: 660,
  grabCooldownTicks: 60, // 1.0s
  grabImmunityTicks: 54, // 0.9s anti-chain-grab
  weaponRecoilMult: 1.0,
  revengeDelayTicks: 180, // 3s after death before Posthumous Revenge is ready
  revengeTelegraphTicks: 55,
  revengeForce: 560,
  revengeRadius: 110,
};

export const PLAYER_COLORS = [
  { id: 'c0', name: 'Vermelho Caos', hex: '#ff3b5c' },
  { id: 'c1', name: 'Ciano Elétrico', hex: '#00e5ff' },
  { id: 'c2', name: 'Amarelo Tóxico', hex: '#ffe600' },
  { id: 'c3', name: 'Verde Ácido', hex: '#39ff14' },
  { id: 'c4', name: 'Laranja Pânico', hex: '#ff7b00' },
  { id: 'c5', name: 'Roxo Surto', hex: '#b84dff' },
  { id: 'c6', name: 'Rosa Desgraça', hex: '#ff4fd8' },
  { id: 'c7', name: 'Branco Osso', hex: '#f4f7ff' },
  { id: 'c8', name: 'Turquesa Abismo', hex: '#14f195' },
  { id: 'c9', name: 'Coral Incêndio', hex: '#ff6b6b' },
  { id: 'c10', name: 'Azul Choque', hex: '#3a86ff' },
  { id: 'c11', name: 'Lima Radioativo', hex: '#ccff00' },
];

export const DEFAULT_KEYBINDS = {
  left: 'KeyA',
  right: 'KeyD',
  jump: 'KeyW',
  down: 'KeyS',
  dash: 'Space',
  pickup: 'KeyE',
  throwItem: 'KeyQ',
  vote1: 'Digit1',
  vote2: 'Digit2',
  vote3: 'Digit3',
};

export const DEFAULT_SETTINGS = {
  nickname: '',
  colorIndex: 0,
  volume: 0.7,
  muted: false,
  reduceParticles: false,
  reduceShake: false,
  reduceFlashes: false,
  keybinds: { ...DEFAULT_KEYBINDS },
};

const STORAGE_KEY = 'ma_ideia_settings_v1';

export function loadSettings() {
  if (typeof localStorage === 'undefined') {
    return { ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      keybinds: { ...DEFAULT_KEYBINDS, ...(parsed.keybinds || {}) },
    };
  } catch {
    return { ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } };
  }
}

export function saveSettings(settings) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function formatKeyCode(code) {
  if (!code) return '?';
  if (code === 'Space') return 'ESPAÇO';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  return code.toUpperCase();
}
