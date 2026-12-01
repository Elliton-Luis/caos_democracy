// MÁ IDEIA — Modular Catastrophe Catalog (33 Events, Base-Value Modifier Recomputation)
import { ARENA_WIDTH, ARENA_HEIGHT, PHYSICS_BASE, TICK_RATE } from './config.js';
import { SPAWNABLE_WEAPON_IDS, WEAPONS, createWeaponPickup } from './weapons.js';
import { applyImpulse } from './player.js';

const S = (sec) => Math.round(sec * TICK_RATE);

export const EVENT_CATEGORIES = {
  rule: 'Regra do Round',
  physics: 'Física',
  environmental: 'Perigo',
  social: 'Sabotagem',
  absurd: 'Absurdo',
};

// Start-of-round rule modifiers voted by players before each round begins
export const ROUND_RULES = {
  regra_gravidade_1: {
    id: 'regra_gravidade_1',
    name: 'Gravidade = 1 (Lua)',
    desc: 'Todo mundo flutuando em câmera lenta no espaço.',
    category: 'rule',
    incompatibleEvents: ['gravidade_demitida'],
    getModifiers: () => ({ gravityMult: 0.22 }),
  },
  regra_so_arma_roubada: {
    id: 'regra_so_arma_roubada',
    name: 'Só arma roubada',
    desc: 'Chuva de Escopeta, Lança-foguetes e Martelo.',
    category: 'rule',
    weaponPool: ['escopeta', 'foguetes', 'martelo'],
    pickupRateMult: 2.2,
    incompatibleEvents: [],
    getModifiers: () => ({}),
  },
  regra_recuo_absurdo: {
    id: 'regra_recuo_absurdo',
    name: 'Recuo = 300%',
    desc: 'Atirou? Virou foguete. Boa sorte pousando.',
    category: 'rule',
    incompatibleEvents: ['recuo_irresponsavel'],
    getModifiers: () => ({ recoilMult: 3.0 }),
  },
  regra_gelatina: {
    id: 'regra_gelatina',
    name: 'Tudo é gelatina',
    desc: 'Todo mundo quica igual bolinha de ping-pong.',
    category: 'rule',
    incompatibleEvents: ['fisica_gelatina'],
    getModifiers: () => ({ restitution: 0.92 }),
  },
  regra_gigantes: {
    id: 'regra_gigantes',
    name: 'Todo mundo gigante',
    desc: 'Bonecos enormes batendo cabeça pela arena.',
    category: 'rule',
    incompatibleEvents: ['complexo_grandeza', 'humildade_forcada'],
    getModifiers: () => ({ scaleMult: 1.5, massMult: 1.25 }),
  },
  regra_piso_encerado: {
    id: 'regra_piso_encerado',
    name: 'Piso de sabão',
    desc: 'Zero freio, velocidade absurda. Só fé.',
    category: 'rule',
    incompatibleEvents: ['patins'],
    getModifiers: () => ({ frictionMult: 0.08, speedMult: 1.4 }),
  },
  regra_briga_bar: {
    id: 'regra_briga_bar',
    name: 'Briga de bar',
    desc: 'Empurrão e agarrão sem descanso. Caos corporal.',
    category: 'rule',
    incompatibleEvents: ['vale_tudo'],
    getModifiers: () => ({ pushCooldownMult: 0.35 }),
  },
  regra_miniaturas: {
    id: 'regra_miniaturas',
    name: 'Formigueiro caótico',
    desc: 'Todo mundo minúsculo e voando longe nos empurrões.',
    category: 'rule',
    incompatibleEvents: ['complexo_grandeza', 'humildade_forcada'],
    getModifiers: () => ({ scaleMult: 0.62, massMult: 0.65, jumpMult: 1.2 }),
  },
};

export const ROUND_RULE_LIST = Object.values(ROUND_RULES);

export function getRoundRuleDef(id) {
  return ROUND_RULES[id] || null;
}

// Curated high-readability, high-agency mid-round catastrophes
export const CURATED_EVENT_IDS = [
  'chao_lava',
  'newton_errado',
  'plataformas_depressao',
  'ventania',
  'lasers_incompetentes',
  'buraco_negro',
  'chuva_armas',
  'amizade_toxica',
];

export function createBaseModifiers() {
  return {
    gravityMult: 1.0,
    invertedGravity: false,
    frictionMult: 1.0,
    windForce: 0,
    recoilMult: 1.0,
    speedMult: 1.0,
    jumpMult: 1.0,
    massMult: 1.0,
    scaleMult: 1.0,
    pushCooldownMult: 1.0,
    restitution: PHYSICS_BASE.playerRestitution,
  };
}

export const EVENT_CATALOG = {
  // ================= PHYSICS (9) =================
  gravidade_demitida: {
    id: 'gravidade_demitida',
    name: 'A gravidade foi demitida',
    desc: 'Gravidade quase zero. Tudo vira órbita.',
    category: 'physics',
    durationTicks: S(14),
    minPhase: 0,
    dangerous: false,
    incompatible: ['newton_errado'],
    params: { gravityMult: 0.24 },
    getModifiers: () => ({ gravityMult: 0.24 }),
  },
  newton_errado: {
    id: 'newton_errado',
    name: 'Newton estava errado',
    desc: 'Gravidade invertida! O teto virou chão.',
    category: 'physics',
    durationTicks: S(12),
    minPhase: 0,
    dangerous: true,
    incompatible: ['gravidade_demitida', 'teto_desistiu'],
    params: { invertedGravity: true },
    getModifiers: () => ({ invertedGravity: true }),
    onStart: (ev, sim) => {
      for (const p of sim.getAlivePlayers()) {
        p.vy = Math.min(p.vy, -120);
        p.grounded = false;
      }
    },
  },
  patins: {
    id: 'patins',
    name: 'Todo mundo de patins',
    desc: 'Atrito quase zero. Frear agora é sugestão.',
    category: 'physics',
    durationTicks: S(15),
    minPhase: 0,
    dangerous: false,
    incompatible: [],
    params: { frictionMult: 0.09 },
    getModifiers: () => ({ frictionMult: 0.09 }),
  },
  ventania: {
    id: 'ventania',
    name: 'Ventania lateral',
    desc: 'Vento forte e constante empurra todos para um lado.',
    category: 'physics',
    durationTicks: S(13),
    minPhase: 0,
    dangerous: true,
    incompatible: [],
    params: { maxWind: 460 },
    onStart: (ev, sim) => {
      ev.state.dir = sim.rng() < 0.5 ? -1 : 1;
    },
    getModifiers: (ev, sim) => {
      const progress = Math.min(1, (sim.tick - ev.startTick) / Math.max(1, ev.endTick - ev.startTick));
      return { windForce: (ev.state.dir || 1) * (180 + progress * 280) };
    },
  },
  terremoto: {
    id: 'terremoto',
    name: 'Terremoto',
    desc: 'Plataformas tremem e tudo recebe sacudidas.',
    category: 'physics',
    durationTicks: S(12),
    minPhase: 1,
    dangerous: true,
    incompatible: [],
    params: { amp: 9 },
    onTick: (ev, sim) => {
      const t = sim.tick;
      for (const plat of sim.platforms) {
        if (!plat.isWall) {
          plat.quakeX = Math.sin(t * 0.9 + plat.baseX) * 7;
          plat.quakeY = Math.cos(t * 1.1 + plat.baseY) * 5;
        }
      }
      if ((t - ev.startTick) % 45 === 0) {
        for (const p of sim.getAlivePlayers()) {
          if (p.grounded) {
            applyImpulse(p, (sim.rng() - 0.5) * 320, -240, null, t);
          }
        }
        sim.pushVisualEvent({ type: 'shake', intensity: 7 });
      }
    },
    onEnd: (ev, sim) => {
      for (const plat of sim.platforms) {
        plat.quakeX = 0;
        plat.quakeY = 0;
      }
    },
  },
  recuo_irresponsavel: {
    id: 'recuo_irresponsavel',
    name: 'Recuo irresponsável',
    desc: 'Recuo das armas triplicado. Atire por sua conta e risco.',
    category: 'physics',
    durationTicks: S(16),
    minPhase: 0,
    dangerous: false,
    incompatible: [],
    params: { recoilMult: 3.0 },
    getModifiers: () => ({ recoilMult: 3.0 }),
  },
  hipervelocidade: {
    id: 'hipervelocidade',
    name: 'Hipervelocidade',
    desc: 'Todo mundo tomou café demais.',
    category: 'physics',
    durationTicks: S(14),
    minPhase: 0,
    dangerous: false,
    incompatible: [],
    params: { speedMult: 1.75 },
    getModifiers: () => ({ speedMult: 1.75 }),
  },
  pula_desgraca: {
    id: 'pula_desgraca',
    name: 'Pula, desgraça',
    desc: 'Força dos saltos multiplicada.',
    category: 'physics',
    durationTicks: S(14),
    minPhase: 0,
    dangerous: false,
    incompatible: [],
    params: { jumpMult: 1.55 },
    getModifiers: () => ({ jumpMult: 1.55 }),
  },
  densidade_duvidosa: {
    id: 'densidade_duvidosa',
    name: 'Densidade duvidosa',
    desc: 'Massa alterada: ou você pesa uma pluma ou uma geladeira.',
    category: 'physics',
    durationTicks: S(14),
    minPhase: 1,
    dangerous: false,
    incompatible: [],
    params: {},
    onStart: (ev, sim) => {
      ev.state.massMult = sim.rng() < 0.55 ? 0.45 : 2.1;
    },
    getModifiers: (ev) => ({ massMult: ev.state.massMult || 0.5 }),
  },

  // ================= ENVIRONMENTAL (10) =================
  chao_lava: {
    id: 'chao_lava',
    name: 'O chão agora é lava',
    desc: 'Lava letal sobe pela base da arena após aviso.',
    category: 'environmental',
    durationTicks: S(15),
    minPhase: 0,
    dangerous: true,
    incompatible: [],
    params: { startY: ARENA_HEIGHT + 10, maxHeight: 205 },
    onStart: (ev, sim) => {
      const height = sim.mapCfg.height || ARENA_HEIGHT;
      sim.hazards.lava = { active: true, y: height + 10, targetY: height - 205, riseSpeed: 24, warnTicks: 65 };
    },
    onTick: (ev, sim) => {
      if (sim.hazards.lava) {
        if (sim.hazards.lava.warnTicks > 0) {
          sim.hazards.lava.warnTicks--;
        } else {
          sim.hazards.lava.y = Math.max(sim.hazards.lava.targetY, sim.hazards.lava.y - sim.hazards.lava.riseSpeed / TICK_RATE);
        }
      }
    },
    onEnd: (ev, sim) => {
      sim.hazards.lava = null;
    },
  },
  chuva_desgraca: {
    id: 'chuva_desgraca',
    name: 'Chuva de desgraça',
    desc: 'Objetos letais caem do céu após aviso visual.',
    category: 'environmental',
    durationTicks: S(14),
    minPhase: 1,
    dangerous: true,
    incompatible: [],
    params: { spawnEveryTicks: 38 },
    onTick: (ev, sim) => {
      if ((sim.tick - ev.startTick) % 38 === 0) {
        const x = 110 + sim.rng() * ((sim.mapCfg.width || ARENA_WIDTH) - 220);
        sim.fallingHazards.push({
          id: sim.nextEntityId(),
          x,
          y: -25,
          vy: 0,
          radius: 20,
          warnTicks: 42,
          lethal: true,
          kind: 'meteor',
        });
      }
    },
  },
  plataformas_depressao: {
    id: 'plataformas_depressao',
    name: 'Plataformas com depressão',
    desc: 'Plataformas piscam e somem temporariamente.',
    category: 'environmental',
    durationTicks: S(15),
    minPhase: 0,
    dangerous: true,
    incompatible: [],
    params: {},
    onTick: (ev, sim) => {
      if ((sim.tick - ev.startTick) % 75 === 0) {
        const candidates = sim.platforms.filter((p) => !p.isWall && p.active && p.collapseState === 'idle');
        if (candidates.length > 1) {
          const pick = candidates[Math.floor(sim.rng() * candidates.length)];
          pick.collapseState = 'warning';
          pick.collapseTimer = 55;
        }
      }
    },
  },
  liquidificador: {
    id: 'liquidificador',
    name: 'Liquidificador',
    desc: 'Uma barra letal giratória varre o centro da arena.',
    category: 'environmental',
    durationTicks: S(14),
    minPhase: 1,
    dangerous: true,
    incompatible: ['buraco_negro'],
    params: { length: 240, speed: 1.55 },
    onStart: (ev, sim) => {
      sim.hazards.blender = {
        cx: (sim.mapCfg.width || ARENA_WIDTH) * 0.5,
        cy: (sim.mapCfg.height || ARENA_HEIGHT) * 0.52,
        length: 235,
        angle: sim.rng() * Math.PI * 2,
        speed: (sim.rng() < 0.5 ? 1 : -1) * 1.45,
        warnTicks: 45,
      };
    },
    onTick: (ev, sim) => {
      const b = sim.hazards.blender;
      if (!b) return;
      if (b.warnTicks > 0) {
        b.warnTicks--;
      } else {
        b.angle += b.speed / TICK_RATE;
      }
    },
    onEnd: (ev, sim) => {
      sim.hazards.blender = null;
    },
  },
  espetos_democraticos: {
    id: 'espetos_democraticos',
    name: 'Espetos democráticos',
    desc: 'Espinhos brotam em plataformas aleatórias com aviso.',
    category: 'environmental',
    durationTicks: S(14),
    minPhase: 1,
    dangerous: true,
    incompatible: [],
    params: {},
    onStart: (ev, sim) => {
      const cands = sim.platforms.filter((p) => !p.isWall && p.active && p.w >= 140);
      const count = Math.min(3, cands.length);
      sim.hazards.spikes = [];
      for (let i = 0; i < count; i++) {
        const p = cands[Math.floor(sim.rng() * cands.length)];
        const w = Math.min(95, p.w * 0.45);
        const offsetX = sim.rng() * Math.max(0, p.w - w);
        sim.hazards.spikes.push({
          platId: p.id,
          offsetX,
          w,
          h: 20,
          warnTicks: 55,
        });
      }
    },
    onTick: (ev, sim) => {
      if (!sim.hazards.spikes) return;
      for (const s of sim.hazards.spikes) {
        if (s.warnTicks > 0) s.warnTicks--;
      }
    },
    onEnd: (ev, sim) => {
      sim.hazards.spikes = [];
    },
  },
  parede_chegando: {
    id: 'parede_chegando',
    name: 'A parede está chegando',
    desc: 'Parede letal com brecha de fuga atravessa a arena.',
    category: 'environmental',
    durationTicks: S(12),
    minPhase: 1,
    dangerous: true,
    incompatible: [],
    params: {},
    onStart: (ev, sim) => {
      const fromLeft = sim.rng() < 0.5;
      sim.hazards.movingWall = {
        x: fromLeft ? -30 : (sim.mapCfg.width || ARENA_WIDTH) + 30,
        vx: fromLeft ? 125 : -125,
        w: 28,
        gapY: 220 + sim.rng() * 240,
        gapH: 155,
      };
    },
    onTick: (ev, sim) => {
      const mw = sim.hazards.movingWall;
      if (!mw) return;
      mw.x += mw.vx / TICK_RATE;
    },
    onEnd: (ev, sim) => {
      sim.hazards.movingWall = null;
    },
  },
  buraco_negro: {
    id: 'buraco_negro',
    name: 'Poço gravitacional',
    desc: 'Centro da arena atrai todos após aviso. Empurre rivais nele.',
    category: 'environmental',
    durationTicks: S(13),
    minPhase: 1,
    dangerous: true,
    incompatible: ['liquidificador'],
    params: {},
    onStart: (ev, sim) => {
      sim.hazards.blackHole = {
        x: (sim.mapCfg.width || ARENA_WIDTH) * 0.5,
        y: (sim.mapCfg.height || ARENA_HEIGHT) * 0.48,
        pullRadius: 360,
        killRadius: 30,
        strength: 640,
        warnTicks: 75,
      };
    },
    onTick: (ev, sim) => {
      const bh = sim.hazards.blackHole;
      if (!bh) return;
      if (bh.warnTicks > 0) {
        bh.warnTicks--;
        return;
      }
      for (const p of sim.getAlivePlayers()) {
        const dx = bh.x - p.x;
        const dy = bh.y - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < bh.pullRadius) {
          const factor = (1 - dist / bh.pullRadius) * bh.strength / TICK_RATE;
          applyImpulse(p, (dx / dist) * factor, (dy / dist) * factor, null, sim.tick);
        }
      }
    },
    onEnd: (ev, sim) => {
      sim.hazards.blackHole = null;
    },
  },
  teto_desistiu: {
    id: 'teto_desistiu',
    name: 'O teto desistiu',
    desc: 'Blocos gigantes do teto desabam após aviso.',
    category: 'environmental',
    durationTicks: S(12),
    minPhase: 1,
    dangerous: true,
    incompatible: ['newton_errado'],
    params: {},
    onTick: (ev, sim) => {
      if ((sim.tick - ev.startTick) % 90 === 0) {
        const x = 160 + sim.rng() * (ARENA_WIDTH - 320);
        sim.fallingHazards.push({
          id: sim.nextEntityId(),
          x,
          y: -40,
          vy: 0,
          radius: 42,
          warnTicks: 55,
          lethal: true,
          kind: 'ceiling_slab',
        });
      }
    },
  },
  inflacao_imobiliaria: {
    id: 'inflacao_imobiliaria',
    name: 'Inflação imobiliária',
    desc: 'A área segura da arena começa a encolher.',
    category: 'environmental',
    durationTicks: S(16),
    minPhase: 1,
    dangerous: true,
    incompatible: [],
    params: {},
    onStart: (ev, sim) => {
      sim.hazards.eventShrink = 0;
    },
    onTick: (ev, sim) => {
      sim.hazards.eventShrink = Math.min(260, (sim.hazards.eventShrink || 0) + 22 / TICK_RATE);
    },
    onEnd: (ev, sim) => {
      sim.hazards.eventShrink = 0;
    },
  },
  lasers_incompetentes: {
    id: 'lasers_incompetentes',
    name: 'Varredura de laser',
    desc: 'Feixe letal lento percorre trajetória sinalizada.',
    category: 'environmental',
    durationTicks: S(13),
    minPhase: 1,
    dangerous: true,
    incompatible: [],
    params: {},
    onStart: (ev, sim) => {
      const horiz = sim.rng() < 0.5;
      sim.hazards.lasers = [
        {
          horiz,
          pos: horiz ? 200 + sim.rng() * 260 : 320 + sim.rng() * 640,
          vel: (sim.rng() < 0.5 ? 1 : -1) * (horiz ? 58 : 88),
          warnTicks: 75,
          thickness: 14,
        },
      ];
    },
    onTick: (ev, sim) => {
      if (!sim.hazards.lasers) return;
      for (const l of sim.hazards.lasers) {
        if (l.warnTicks > 0) {
          l.warnTicks--;
        } else {
          l.pos += l.vel / TICK_RATE;
          if (l.horiz && (l.pos < 100 || l.pos > ARENA_HEIGHT - 120)) l.vel *= -1;
          if (!l.horiz && (l.pos < 120 || l.pos > ARENA_WIDTH - 120)) l.vel *= -1;
        }
      }
    },
    onEnd: (ev, sim) => {
      sim.hazards.lasers = [];
    },
  },

  // ================= SOCIAL & SABOTAGE (8) =================
  amizade_toxica: {
    id: 'amizade_toxica',
    name: 'Amizade tóxica',
    desc: 'Dois jogadores ficam amarrados por uma corda física.',
    category: 'social',
    durationTicks: S(15),
    minPhase: 0,
    dangerous: true,
    incompatible: [],
    canActivate: (sim) => sim.getAlivePlayers().length >= 2,
    onStart: (ev, sim) => {
      const alive = sim.getAlivePlayers();
      if (alive.length < 2) return;
      const i1 = Math.floor(sim.rng() * alive.length);
      let i2 = Math.floor(sim.rng() * (alive.length - 1));
      if (i2 >= i1) i2++;
      sim.ropes.push({
        id: ev.uid,
        aId: alive[i1].id,
        bId: alive[i2].id,
        maxLen: 185,
      });
    },
    onEnd: (ev, sim) => {
      sim.ropes = sim.ropes.filter((r) => r.id !== ev.uid);
    },
  },
  troca_problemas: {
    id: 'troca_problemas',
    name: 'Troca de problemas',
    desc: 'Todos trocam de posição aleatoriamente!',
    category: 'social',
    durationTicks: S(2),
    minPhase: 0,
    dangerous: false,
    incompatible: [],
    canActivate: (sim) => sim.getAlivePlayers().length >= 2,
    onStart: (ev, sim) => {
      const alive = sim.getAlivePlayers();
      if (alive.length < 2) return;
      const positions = alive.map((p) => ({ x: p.x, y: p.y }));
      // Rotate positions by at least 1 so everyone actually moves
      const shift = 1 + Math.floor(sim.rng() * (alive.length - 1));
      for (let i = 0; i < alive.length; i++) {
        const target = positions[(i + shift) % alive.length];
        alive[i].x = target.x;
        alive[i].y = target.y;
        alive[i].vx *= 0.3;
        alive[i].vy *= 0.3;
        alive[i].grabbingId = null;
        alive[i].grabbedById = null;
      }
      sim.pushVisualEvent({ type: 'flash', color: '#ff4fd8' });
    },
  },
  todo_mundo_armado: {
    id: 'todo_mundo_armado',
    name: 'Todo mundo armado',
    desc: 'Todos recebem um equipamento aleatório agora.',
    category: 'social',
    durationTicks: S(2),
    minPhase: 0,
    dangerous: false,
    incompatible: [],
    onStart: (ev, sim) => {
      const chosenId = SPAWNABLE_WEAPON_IDS[Math.floor(sim.rng() * SPAWNABLE_WEAPON_IDS.length)];
      const def = WEAPONS[chosenId];
      for (const p of sim.getAlivePlayers()) {
        p.weaponId = def.id;
        p.ammo = def.ammo;
      }
    },
  },
  chuva_armas: {
    id: 'chuva_armas',
    name: 'Chuva de armas',
    desc: 'Equipamentos despencam pela arena.',
    category: 'social',
    durationTicks: S(12),
    minPhase: 0,
    dangerous: false,
    incompatible: [],
    onTick: (ev, sim) => {
      if ((sim.tick - ev.startTick) % 55 === 0 && sim.pickups.length < 14) {
        const wid = SPAWNABLE_WEAPON_IDS[Math.floor(sim.rng() * SPAWNABLE_WEAPON_IDS.length)];
        const x = 160 + sim.rng() * (ARENA_WIDTH - 320);
        sim.pickups.push(createWeaponPickup(sim.nextEntityId(), wid, x, 60));
      }
    },
  },
  o_escolhido: {
    id: 'o_escolhido',
    name: 'O Escolhido',
    desc: 'Um sobrevivente recebe o Martelo do Escolhido.',
    category: 'social',
    durationTicks: S(12),
    minPhase: 1,
    dangerous: true,
    incompatible: [],
    canActivate: (sim) => sim.getAlivePlayers().length >= 2,
    onStart: (ev, sim) => {
      const alive = sim.getAlivePlayers();
      if (alive.length === 0) return;
      const lucky = alive[Math.floor(sim.rng() * alive.length)];
      ev.state.targetId = lucky.id;
      lucky.weaponId = 'martelo_escolhido';
      lucky.ammo = WEAPONS.martelo_escolhido.ammo;
    },
    onEnd: (ev, sim) => {
      const p = sim.players.get(ev.state.targetId);
      if (p && p.weaponId === 'martelo_escolhido') {
        p.weaponId = null;
        p.ammo = 0;
      }
    },
  },
  ima_problemas: {
    id: 'ima_problemas',
    name: 'Ímã de problemas',
    desc: 'Um jogador passa a atrair objetos e armas ao redor.',
    category: 'social',
    durationTicks: S(14),
    minPhase: 1,
    dangerous: true,
    incompatible: [],
    canActivate: (sim) => sim.getAlivePlayers().length >= 1,
    onStart: (ev, sim) => {
      const alive = sim.getAlivePlayers();
      if (alive.length === 0) return;
      const target = alive[Math.floor(sim.rng() * alive.length)];
      ev.state.targetId = target.id;
      target.isMagnet = true;
    },
    onTick: (ev, sim) => {
      const target = sim.players.get(ev.state.targetId);
      if (!target || !target.alive) return;
      for (const pk of sim.pickups) {
        const dx = target.x - pk.x;
        const dy = target.y - pk.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 360) {
          pk.vx += (dx / d) * 18;
          pk.vy += (dy / d) * 18;
        }
      }
      for (const proj of sim.projectiles) {
        const dx = target.x - proj.x;
        const dy = target.y - proj.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 320) {
          proj.vx += (dx / d) * 20;
          proj.vy += (dy / d) * 20;
        }
      }
    },
    onEnd: (ev, sim) => {
      const target = sim.players.get(ev.state.targetId);
      if (target) target.isMagnet = false;
    },
  },
  vale_tudo: {
    id: 'vale_tudo',
    name: 'Vale tudo',
    desc: 'Cooldown dos empurrões drasticamente reduzido.',
    category: 'social',
    durationTicks: S(14),
    minPhase: 0,
    dangerous: false,
    incompatible: [],
    getModifiers: () => ({ pushCooldownMult: 0.35 }),
  },
  inimigo_publico: {
    id: 'inimigo_publico',
    name: 'Inimigo público',
    desc: 'O líder em vitórias fica marcado e mais lento.',
    category: 'social',
    durationTicks: S(14),
    minPhase: 1,
    dangerous: false,
    incompatible: [],
    canActivate: (sim) => sim.getAlivePlayers().length >= 2,
    onStart: (ev, sim) => {
      const alive = sim.getAlivePlayers();
      if (alive.length === 0) return;
      alive.sort((a, b) => b.wins - a.wins);
      const leader = alive[0];
      ev.state.targetId = leader.id;
      leader.isPublicEnemy = true;
    },
    onEnd: (ev, sim) => {
      const p = sim.players.get(ev.state.targetId);
      if (p) p.isPublicEnemy = false;
    },
  },

  // ================= ABSURD (6) =================
  complexo_grandeza: {
    id: 'complexo_grandeza',
    name: 'Complexo de grandeza',
    desc: 'Todos ficam gigantes e difíceis de esconder.',
    category: 'absurd',
    durationTicks: S(14),
    minPhase: 0,
    dangerous: false,
    incompatible: ['humildade_forcada'],
    getModifiers: () => ({ scaleMult: 1.55, massMult: 1.3 }),
  },
  humildade_forcada: {
    id: 'humildade_forcada',
    name: 'Humildade forçada',
    desc: 'Todos encolhem para tamanho miniatura.',
    category: 'absurd',
    durationTicks: S(14),
    minPhase: 0,
    dangerous: false,
    incompatible: ['complexo_grandeza'],
    getModifiers: () => ({ scaleMult: 0.62, massMult: 0.72 }),
  },
  fotocopiadora: {
    id: 'fotocopiadora',
    name: 'Fotocopiadora quebrada',
    desc: 'Clones físicos inofensivos invadem a arena.',
    category: 'absurd',
    durationTicks: S(15),
    minPhase: 1,
    dangerous: false,
    incompatible: [],
    onStart: (ev, sim) => {
      const alive = sim.getAlivePlayers();
      for (const p of alive) {
        if (sim.clones.length >= 16) break;
        for (let k = 0; k < 2; k++) {
          sim.clones.push({
            id: sim.nextEntityId(),
            ownerId: p.id,
            color: p.color,
            name: p.name,
            appearance: p.appearance || null,
            x: p.x + (k === 0 ? -34 : 34),
            y: p.y - 12,
            vx: (sim.rng() - 0.5) * 260,
            vy: -180,
            dir: sim.rng() < 0.5 ? -1 : 1,
          });
        }
      }
    },
    onEnd: (ev, sim) => {
      sim.clones = [];
    },
  },
  pipoca_humana: {
    id: 'pipoca_humana',
    name: 'Pipoca humana',
    desc: 'Impulsos verticais aleatórios fazem todos pularem sem querer.',
    category: 'absurd',
    durationTicks: S(13),
    minPhase: 0,
    dangerous: true,
    incompatible: [],
    onTick: (ev, sim) => {
      if ((sim.tick - ev.startTick) % 52 === 0) {
        for (const p of sim.getAlivePlayers()) {
          applyImpulse(p, (sim.rng() - 0.5) * 140, -460, null, sim.tick);
        }
      }
    },
  },
  fisica_gelatina: {
    id: 'fisica_gelatina',
    name: 'Física de gelatina',
    desc: 'Elasticidade absurda. Tudo quica igual bola de borracha.',
    category: 'absurd',
    durationTicks: S(15),
    minPhase: 0,
    dangerous: false,
    incompatible: [],
    getModifiers: () => ({ restitution: 0.88 }),
  },
  obrigado_por_nada: {
    id: 'obrigado_por_nada',
    name: 'Obrigado por nada',
    desc: 'Um bloco colossal cai em uma área sinalizada.',
    category: 'absurd',
    durationTicks: S(6),
    minPhase: 1,
    dangerous: true,
    incompatible: [],
    onStart: (ev, sim) => {
      const alive = sim.getAlivePlayers();
      const targetX = alive.length > 0
        ? alive[Math.floor(sim.rng() * alive.length)].x
        : ARENA_WIDTH * 0.5;
      sim.fallingHazards.push({
        id: sim.nextEntityId(),
        x: Math.max(160, Math.min(ARENA_WIDTH - 160, targetX)),
        y: -80,
        vy: 0,
        radius: 78,
        warnTicks: 75,
        lethal: true,
        kind: 'giant_anvil',
      });
    },
  },
};

export const EVENT_LIST = Object.values(EVENT_CATALOG);

export function getEventDef(id) {
  return EVENT_CATALOG[id] || null;
}

export function areEventsCompatible(idA, idB) {
  if (idA === idB) return false;
  const a = EVENT_CATALOG[idA];
  const b = EVENT_CATALOG[idB];
  if (!a || !b) return false;
  if (a.incompatible && a.incompatible.includes(idB)) return false;
  if (b.incompatible && b.incompatible.includes(idA)) return false;
  return true;
}

/**
 * Recomputes all simulation modifiers cleanly from base values, active round rule, and active events.
 * Prevents any cumulative multiplication drift when events start/end.
 */
export function computeActiveModifiers(activeEvents, sim, roundRuleId = null) {
  const mods = createBaseModifiers();

  const applyModObj = (m) => {
    if (!m) return;
    if (typeof m.gravityMult === 'number') mods.gravityMult *= m.gravityMult;
    if (m.invertedGravity) mods.invertedGravity = true;
    if (typeof m.frictionMult === 'number') mods.frictionMult *= m.frictionMult;
    if (typeof m.windForce === 'number') mods.windForce += m.windForce;
    if (typeof m.recoilMult === 'number') mods.recoilMult *= m.recoilMult;
    if (typeof m.speedMult === 'number') mods.speedMult *= m.speedMult;
    if (typeof m.jumpMult === 'number') mods.jumpMult *= m.jumpMult;
    if (typeof m.massMult === 'number') mods.massMult *= m.massMult;
    if (typeof m.scaleMult === 'number') mods.scaleMult *= m.scaleMult;
    if (typeof m.pushCooldownMult === 'number') mods.pushCooldownMult *= m.pushCooldownMult;
    if (typeof m.restitution === 'number') mods.restitution = Math.max(mods.restitution, m.restitution);
  };

  if (roundRuleId && ROUND_RULES[roundRuleId] && typeof ROUND_RULES[roundRuleId].getModifiers === 'function') {
    applyModObj(ROUND_RULES[roundRuleId].getModifiers(sim));
  }

  for (const ev of activeEvents) {
    const def = EVENT_CATALOG[ev.id];
    if (!def || typeof def.getModifiers !== 'function') continue;
    applyModObj(def.getModifiers(ev, sim));
  }
  return mods;
}
