// MÁ IDEIA — Equipment Catalog (Zero Direct Damage, 100% Physics & Sabotage)

export const WEAPONS = {
  escopeta: {
    id: 'escopeta',
    name: 'Escopeta',
    short: 'ESCOPETA',
    color: '#ff9500',
    ammo: 4,
    cooldownTicks: 30,
    recoil: 520,
    range: 240,
    coneRad: 0.42,
    knockback: 920,
    continuous: false,
    desc: 'Empurrão absurdo de perto + recuo que te joga pra trás.',
  },
  foguetes: {
    id: 'foguetes',
    name: 'Lança-foguetes',
    short: 'FOGUETE',
    color: '#ff3b5c',
    ammo: 3,
    cooldownTicks: 42,
    recoil: 260,
    projectileSpeed: 760,
    explosionRadius: 145,
    explosionForce: 960,
    continuous: false,
    desc: 'Explosão radial sem dano direto. Perfeito para rocket jump.',
  },
  martelo: {
    id: 'martelo',
    name: 'Martelo',
    short: 'MARTELO',
    color: '#ffe600',
    ammo: 5,
    cooldownTicks: 48,
    recoil: 120,
    range: 92,
    knockback: 1180,
    continuous: false,
    desc: 'Arremessa adversários para fora do CEP.',
  },
  martelo_escolhido: {
    id: 'martelo_escolhido',
    name: 'Martelo do Escolhido',
    short: 'ESCOLHIDO',
    color: '#fff066',
    ammo: 99,
    cooldownTicks: 34,
    recoil: 140,
    range: 110,
    knockback: 1420,
    continuous: false,
    spawnable: false,
    desc: 'Poder desproporcional concedido pelo caos.',
  },
  soprador: {
    id: 'soprador',
    name: 'Soprador Industrial',
    short: 'SOPRADOR',
    color: '#00e5ff',
    ammo: 90, // fuel ticks
    cooldownTicks: 2,
    recoil: 36, // per tick counter-thrust
    range: 280,
    coneRad: 0.35,
    knockback: 68, // per tick push
    continuous: true,
    desc: 'Empurra continuamente e te impulsiona para o lado oposto.',
  },
  gancho: {
    id: 'gancho',
    name: 'Gancho',
    short: 'GANCHO',
    color: '#39ff14',
    ammo: 4,
    cooldownTicks: 26,
    recoil: 0,
    range: 460,
    pullForce: 880,
    continuous: false,
    desc: 'Puxa jogadores para o perigo ou te salva de uma queda.',
  },
  gravitacional: {
    id: 'gravitacional',
    name: 'Arma Gravitacional',
    short: 'GRAV-GUN',
    color: '#b84dff',
    ammo: 75, // fuel ticks
    cooldownTicks: 2,
    recoil: 0,
    range: 310,
    pullForce: 62, // per tick attraction
    continuous: true,
    desc: 'Atrai jogadores e objetos próximos. Adeus rota de fuga.',
  },
  troca: {
    id: 'troca',
    name: 'Pistola de Troca',
    short: 'TROCA',
    color: '#ff4fd8',
    ammo: 1,
    cooldownTicks: 25,
    recoil: 80,
    projectileSpeed: 980,
    continuous: false,
    desc: '1 carga. Troca você de lugar com quem acertar.',
  },
  mina: {
    id: 'mina',
    name: 'Mina de Impulso',
    short: 'MINA',
    color: '#ff6b6b',
    ammo: 2,
    cooldownTicks: 32,
    recoil: 0,
    triggerRadius: 56,
    blastRadius: 150,
    blastForce: 1050,
    armTicks: 35,
    continuous: false,
    desc: 'Arremessa qualquer um que pisar perto — inclusive você.',
  },
};

export const SPAWNABLE_WEAPON_IDS = Object.values(WEAPONS)
  .filter((w) => w.spawnable !== false)
  .map((w) => w.id);

export function getWeaponDef(id) {
  return WEAPONS[id] || null;
}

export function createWeaponPickup(id, weaponId, x, y) {
  const def = WEAPONS[weaponId] || WEAPONS.escopeta;
  return {
    id,
    weaponId: def.id,
    ammo: def.ammo,
    x,
    y,
    vx: 0,
    vy: 0,
    thrownBy: null,
    throwTicks: 0,
    radius: 16,
  };
}
