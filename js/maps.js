// MÁ IDEIA — Arena Configurations (5 compact, distinct maps)
import { ARENA_WIDTH, ARENA_HEIGHT } from './config.js';

export const MAPS = {
  industrial: {
    id: 'industrial', name: 'Complexo Industrial',
    desc: 'Depósitos, passarela, oficina e corredor subterrâneo.',
    width: 2560, height: 960, deathmatch: true,
    theme: { bg: '#141820', grid: '#202935', plat: '#39434c', platTop: '#f1a83b', passable: '#52616a' },
    bounds: { left: 0, right: 2560, top: 0, bottom: 960 },
    hasWalls: true, hasCeiling: true,
    spawns: [
      { x: 180, y: 650 }, { x: 2380, y: 650 }, { x: 800, y: 650 },
      { x: 1760, y: 650 }, { x: 1120, y: 420 }, { x: 1440, y: 420 },
      { x: 470, y: 800 }, { x: 2090, y: 800 },
    ],
    platforms: [
      { id: 'ground', x: 0, y: 920, w: 2560, h: 40, solid: true },
      { id: 'ceiling', x: 0, y: 0, w: 2560, h: 24, solid: true },
      { id: 'left_wall', x: 0, y: 0, w: 24, h: 960, solid: true, isWall: true },
      { id: 'right_wall', x: 2536, y: 0, w: 24, h: 960, solid: true, isWall: true },
      // Broken main floor creates entrances to the underground corridor.
      { id: 'floor_l', x: 24, y: 700, w: 550, h: 30, solid: true },
      { id: 'floor_mid', x: 720, y: 700, w: 1120, h: 30, solid: true },
      { id: 'floor_r', x: 1986, y: 700, w: 550, h: 30, solid: true },
      { id: 'crate_l', x: 370, y: 620, w: 80, h: 80, solid: true },
      { id: 'crate_c1', x: 1000, y: 630, w: 70, h: 70, solid: true },
      { id: 'crate_c2', x: 1490, y: 630, w: 70, h: 70, solid: true },
      { id: 'crate_r', x: 2110, y: 620, w: 80, h: 80, solid: true },
      { id: 'shelf_l', x: 250, y: 500, w: 250, h: 18, passable: true },
      { id: 'shelf_r', x: 2060, y: 500, w: 250, h: 18, passable: true },
      { id: 'workshop', x: 560, y: 500, w: 230, h: 18, passable: true },
      { id: 'control', x: 1770, y: 500, w: 230, h: 18, passable: true },
      { id: 'catwalk', x: 940, y: 450, w: 680, h: 20, passable: true },
      { id: 'lift_l', x: 790, y: 550, w: 140, h: 18, passable: true, move: { axis: 'y', amp: 90, speed: 1, phase: 0 } },
      { id: 'lift_r', x: 1630, y: 550, w: 140, h: 18, passable: true, move: { axis: 'y', amp: 90, speed: 1, phase: Math.PI } },
      { id: 'vent_l', x: 650, y: 300, w: 250, h: 18, passable: true },
      { id: 'vent_r', x: 1660, y: 300, w: 250, h: 18, passable: true },
    ],
    tunnels: [
      { x: 110, y: 660, exits: [{ x: 2440, y: 650 }] },
      { x: 2450, y: 660, exits: [{ x: 120, y: 650 }] },
      { x: 1200, y: 660, exits: [{ x: 1200, y: 400 }, { x: 1360, y: 400 }] },
      { x: 1200, y: 400, exits: [{ x: 1200, y: 650 }] },
      { x: 1360, y: 400, exits: [{ x: 1360, y: 650 }] },
    ],
    hazards: [], presses: [], disallowedEvents: [],
  },
  laboratorio: {
    id: 'laboratorio',
    name: 'O Laboratório',
    desc: 'Arena limpa com rotas verticais, bordas letais e espaço para emboscadas.',
    theme: { bg: '#0c1018', grid: '#141c2b', plat: '#28364f', platTop: '#56d8ff', passable: '#364663' },
    bounds: { left: 20, right: ARENA_WIDTH - 20, top: 20, bottom: ARENA_HEIGHT + 70 },
    hasWalls: false,
    hasCeiling: true,
    spawns: [
      { x: 300, y: 510 }, { x: 980, y: 510 },
      { x: 460, y: 360 }, { x: 820, y: 360 },
      { x: 640, y: 200 }, { x: 260, y: 360 },
      { x: 1020, y: 360 }, { x: 640, y: 510 },
      { x: 360, y: 200 }, { x: 920, y: 200 },
      { x: 520, y: 510 }, { x: 760, y: 510 },
    ],
    platforms: [
      // Main lower deck with generous lethal drop pits on both flanks for deliberate ledge plays
      { id: 'floor_main', x: 220, y: 580, w: 840, h: 28, solid: true },
      // Mid flank ledges (great for chase/escape & vertical climbs)
      { id: 'mid_l', x: 130, y: 430, w: 230, h: 18, passable: true },
      { id: 'mid_r', x: 920, y: 430, w: 230, h: 18, passable: true },
      // Center contested bridge (prime weapon & ambush spot)
      { id: 'center', x: 480, y: 350, w: 320, h: 20, passable: true },
      // High-ground perches (escape lava & control center)
      { id: 'top_l', x: 250, y: 235, w: 200, h: 16, passable: true },
      { id: 'top_r', x: 830, y: 235, w: 200, h: 16, passable: true },
    ],
    hazards: [],
    presses: [],
    disallowedEvents: [],
  },

  fabrica: {
    id: 'fabrica',
    name: 'A Fábrica de Acidentes',
    desc: 'Esteiras, plataformas móveis e prensas com aviso prévio.',
    theme: { bg: '#120e0c', grid: '#241b16', plat: '#3e2d25', platTop: '#ff9500', passable: '#543c2f' },
    bounds: { left: 20, right: ARENA_WIDTH - 20, top: 20, bottom: ARENA_HEIGHT + 70 },
    hasWalls: true,
    hasCeiling: true,
    spawns: [
      { x: 230, y: 500 }, { x: 1050, y: 500 },
      { x: 480, y: 460 }, { x: 800, y: 460 },
      { x: 640, y: 270 }, { x: 300, y: 270 },
      { x: 980, y: 270 }, { x: 640, y: 500 },
      { x: 180, y: 360 }, { x: 1100, y: 360 },
      { x: 410, y: 270 }, { x: 870, y: 270 },
    ],
    platforms: [
      // Conveyor belts on bottom
      { id: 'conv_l', x: 130, y: 585, w: 380, h: 26, solid: true, conveyor: 220 },
      { id: 'conv_r', x: 770, y: 585, w: 380, h: 26, solid: true, conveyor: -220 },
      // Central anvil platform
      { id: 'mid_core', x: 520, y: 555, w: 240, h: 28, solid: true },
      // Moving shuttle platforms
      { id: 'move_l', x: 160, y: 400, w: 200, h: 18, passable: true, move: { axis: 'x', amp: 110, speed: 1.5, phase: 0 } },
      { id: 'move_r', x: 920, y: 400, w: 200, h: 18, passable: true, move: { axis: 'x', amp: 110, speed: 1.5, phase: Math.PI } },
      // Upper catwalk
      { id: 'catwalk', x: 380, y: 250, w: 520, h: 18, passable: true },
      // Side bumpers
      { id: 'wall_l', x: 20, y: 150, w: 24, h: 380, solid: true, isWall: true },
      { id: 'wall_r', x: ARENA_WIDTH - 44, y: 150, w: 24, h: 380, solid: true, isWall: true },
    ],
    hazards: [],
    presses: [
      { id: 'press_c', x: 560, y: 445, w: 160, h: 110, periodTicks: 300, warnTicks: 75, activeTicks: 32, offsetTicks: 120 },
    ],
    disallowedEvents: [],
  },

  abismo: {
    id: 'abismo',
    name: 'O Abismo',
    desc: 'Ilhas pequenas sobre o vazio letal. Um empurrão resolve.',
    theme: { bg: '#090714', grid: '#17122e', plat: '#2b204d', platTop: '#c77dff', passable: '#3f2e6e' },
    bounds: { left: 10, right: ARENA_WIDTH - 10, top: 20, bottom: ARENA_HEIGHT - 10 },
    hasWalls: false,
    hasCeiling: false,
    spawns: [
      { x: 260, y: 430 }, { x: 1020, y: 430 },
      { x: 640, y: 450 }, { x: 450, y: 290 },
      { x: 830, y: 290 }, { x: 640, y: 190 },
      { x: 210, y: 250 }, { x: 1070, y: 250 },
      { x: 320, y: 430 }, { x: 960, y: 430 },
      { x: 580, y: 450 }, { x: 700, y: 450 },
    ],
    platforms: [
      { id: 'isl_l', x: 170, y: 500, w: 200, h: 24, solid: true },
      { id: 'isl_c', x: 530, y: 520, w: 220, h: 24, solid: true },
      { id: 'isl_r', x: 910, y: 500, w: 200, h: 24, solid: true },
      { id: 'mid_l', x: 350, y: 365, w: 190, h: 18, passable: true },
      { id: 'mid_r', x: 740, y: 365, w: 190, h: 18, passable: true },
      { id: 'high_l', x: 140, y: 250, w: 150, h: 16, passable: true },
      { id: 'high_c', x: 550, y: 220, w: 180, h: 16, passable: true },
      { id: 'high_r', x: 990, y: 250, w: 150, h: 16, passable: true },
    ],
    hazards: [
      { id: 'abyss_void', x: 0, y: ARENA_HEIGHT - 28, w: ARENA_WIDTH, h: 60, type: 'void' },
    ],
    presses: [],
    disallowedEvents: [],
  },

  elevador: {
    id: 'elevador',
    name: 'O Elevador',
    desc: 'Plataformas sobem e descem sem parar. Boa sorte planejando.',
    theme: { bg: '#081214', grid: '#11272b', plat: '#1c3e45', platTop: '#00f5d4', passable: '#275761' },
    bounds: { left: 20, right: ARENA_WIDTH - 20, top: 20, bottom: ARENA_HEIGHT + 70 },
    hasWalls: true,
    hasCeiling: true,
    spawns: [
      { x: 250, y: 390 }, { x: 1030, y: 390 },
      { x: 640, y: 420 }, { x: 460, y: 310 },
      { x: 820, y: 310 }, { x: 640, y: 210 },
      { x: 250, y: 230 }, { x: 1030, y: 230 },
      { x: 580, y: 420 }, { x: 700, y: 420 },
      { x: 300, y: 390 }, { x: 980, y: 390 },
    ],
    platforms: [
      { id: 'base_c', x: 490, y: 590, w: 300, h: 24, solid: true },
      { id: 'elev_l', x: 150, y: 410, w: 220, h: 20, passable: true, move: { axis: 'y', amp: 150, speed: 1.35, phase: 0 } },
      { id: 'elev_r', x: 910, y: 410, w: 220, h: 20, passable: true, move: { axis: 'y', amp: 150, speed: 1.35, phase: Math.PI } },
      { id: 'elev_ml', x: 390, y: 340, w: 170, h: 18, passable: true, move: { axis: 'y', amp: 110, speed: 1.8, phase: 1.5 } },
      { id: 'elev_mr', x: 720, y: 340, w: 170, h: 18, passable: true, move: { axis: 'y', amp: 110, speed: 1.8, phase: 4.6 } },
      { id: 'top_c', x: 540, y: 200, w: 200, h: 18, passable: true },
      { id: 'wall_l', x: 20, y: 100, w: 24, h: 500, solid: true, isWall: true },
      { id: 'wall_r', x: ARENA_WIDTH - 44, y: 100, w: 24, h: 500, solid: true, isWall: true },
    ],
    hazards: [],
    presses: [],
    disallowedEvents: [],
  },

  gambiarra: {
    id: 'gambiarra',
    name: 'A Gambiarra',
    desc: 'Estruturas instáveis, plataformas que cedem e pesos pendurados.',
    theme: { bg: '#141108', grid: '#262111', plat: '#453b1c', platTop: '#ffe600', passable: '#5c4e24' },
    bounds: { left: 20, right: ARENA_WIDTH - 20, top: 20, bottom: ARENA_HEIGHT + 70 },
    hasWalls: false,
    hasCeiling: true,
    spawns: [
      { x: 260, y: 490 }, { x: 1020, y: 490 },
      { x: 640, y: 490 }, { x: 430, y: 340 },
      { x: 850, y: 340 }, { x: 640, y: 210 },
      { x: 240, y: 250 }, { x: 1040, y: 250 },
      { x: 570, y: 490 }, { x: 710, y: 490 },
      { x: 350, y: 340 }, { x: 930, y: 340 },
    ],
    platforms: [
      // Stable small anchors
      { id: 'anchor_l', x: 180, y: 565, w: 180, h: 24, solid: true },
      { id: 'anchor_c', x: 550, y: 565, w: 180, h: 24, solid: true },
      { id: 'anchor_r', x: 920, y: 565, w: 180, h: 24, solid: true },
      // Collapsible/unstable bridges between anchors
      { id: 'fragile_l', x: 375, y: 565, w: 160, h: 16, passable: true, unstable: true },
      { id: 'fragile_r', x: 745, y: 565, w: 160, h: 16, passable: true, unstable: true },
      // Articulated swinging/bobbing platforms
      { id: 'artic_l', x: 300, y: 390, w: 220, h: 18, passable: true, move: { axis: 'x', amp: 65, speed: 2.1, phase: 0.4 }, unstable: true },
      { id: 'artic_r', x: 760, y: 390, w: 220, h: 18, passable: true, move: { axis: 'x', amp: 65, speed: 2.1, phase: 3.5 }, unstable: true },
      // Top beam
      { id: 'top_l', x: 170, y: 255, w: 170, h: 16, passable: true },
      { id: 'top_c', x: 530, y: 235, w: 220, h: 16, passable: true, unstable: true },
      { id: 'top_r', x: 940, y: 255, w: 170, h: 16, passable: true },
    ],
    hazards: [],
    presses: [],
    pendulums: [
      { id: 'pend_1', pivotX: 640, pivotY: 40, length: 280, radius: 26, maxAngle: 0.95, speed: 1.6, phase: 0 },
    ],
    disallowedEvents: [],
  },
};

export const MAP_LIST = Object.values(MAPS);

export function getMapConfig(mapId) {
  return MAPS[mapId] || MAPS.laboratorio;
}

export function createRuntimePlatforms(mapCfg) {
  return mapCfg.platforms.map((p) => ({
    ...p,
    baseX: p.x,
    baseY: p.y,
    vx: 0,
    vy: 0,
    active: true,
    // For unstable/disappearing platforms
    collapseState: 'idle', // 'idle' | 'warning' | 'gone'
    collapseTimer: 0,
    respawnTimer: 0,
    // For earthquake offset
    quakeX: 0,
    quakeY: 0,
  }));
}
