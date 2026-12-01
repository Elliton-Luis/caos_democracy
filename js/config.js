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
  countdownSeconds: 3,
  graceSeconds: 5,
  voteIntervalSeconds: 8,
  voteDurationSeconds: 3,
  eventTelegraphSeconds: 1,
  suddenDeathSeconds: 90,
  chaosIntensity: 'normal', // 'normal' | 'irresponsavel'
  mapId: 'laboratorio',
};

export const PHYSICS_BASE = {
  gravity: 1750,
  maxFallSpeed: 1080,
  maxSpeed: 1350,
  moveAccel: 4200,
  airAccel: 2900,
  moveMaxSpeed: 420,
  groundFriction: 14,
  airDrag: 1.8,
  jumpSpeed: 640,
  doubleJumpSpeed: 590,
  coyoteTicks: 6,       // 100ms
  jumpBufferTicks: 7,   // ~116ms
  dashSpeed: 880,
  dashDurationTicks: 8,
  dashCooldownTicks: 54, // 0.9s
  playerRadius: 18,
  playerHeight: 46,
  playerWidth: 28,
  playerMass: 1.0,
  playerRestitution: 0.15,
  pushRange: 68,
  pushForce: 580,
  pushCooldownTicks: 24, // 0.4s
  grabRange: 54,
  grabMaxTicks: 75,      // 1.25s max hold
  grabEscapePresses: 4,
  grabThrowForce: 760,
  grabCooldownTicks: 66, // 1.1s
  grabImmunityTicks: 54, // 0.9s anti-chain-grab
  weaponRecoilMult: 1.0,
  revengeDelayTicks: 180, // 3s after death before Posthumous Revenge is ready
  revengeTelegraphTicks: 55,
  revengeForce: 680,
  revengeRadius: 115,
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
