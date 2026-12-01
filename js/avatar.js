// MÁ IDEIA — Polished Minimalist Character Design, Customization & Shared Canvas 2D Renderer
import { WEAPONS } from './weapons.js';

export const HAIR_STYLES = [
  { id: 'careca', name: 'Careca Lustroso' },
  { id: 'espetado', name: 'Espetado Caos' },
  { id: 'moicano', name: 'Moicano Punk' },
  { id: 'afro', name: 'Black Power' },
  { id: 'franja', name: 'Franja Emo' },
  { id: 'topete', name: 'Topete Estiloso' },
  { id: 'longo', name: 'Cabelo Longo' },
  { id: 'coque', name: 'Coque Samurai' },
  { id: 'baguncado', name: 'Acordei Agora' },
  { id: 'rabo', name: 'Rabo de Cavalo' },
];

export const ACCESSORY_STYLES = [
  { id: 'nenhum', name: 'Nenhum' },
  { id: 'oculos_escuros', name: 'Óculos Juliet' },
  { id: 'cartola', name: 'Cartola Fina' },
  { id: 'coroa', name: 'Coroa do Caos' },
  { id: 'bone', name: 'Boné Virado' },
  { id: 'chifres', name: 'Chifres' },
  { id: 'aureola', name: 'Auréola (Falsa)' },
  { id: 'faixa_ninja', name: 'Faixa Ninja' },
  { id: 'fone', name: 'Fone Gamer' },
  { id: 'chapeu_mago', name: 'Chapéu de Mago' },
  { id: 'bigode', name: 'Bigode de Respeito' },
  { id: 'mascara', name: 'Máscara Herói' },
];

export const OUTFIT_STYLES = [
  { id: 'basica', name: 'Camiseta Básica' },
  { id: 'moletom', name: 'Moletom Capuz' },
  { id: 'terno', name: 'Terno & Gravata' },
  { id: 'capa', name: 'Capa de Herói' },
  { id: 'listrada', name: 'Camisa de Time' },
  { id: 'colete', name: 'Colete Tático' },
  { id: 'regata', name: 'Regata Raiz' },
  { id: 'armadura', name: 'Armadura Papelão' },
];

export const FACE_STYLES = [
  { id: 'normal', name: 'Focado' },
  { id: 'feliz', name: 'Sorriso Caótico' },
  { id: 'bravo', name: 'Pistola' },
  { id: 'doido', name: 'Coringou' },
  { id: 'sono', name: 'Sem Dormir' },
  { id: 'surpreso', name: 'Em Choque' },
];

export const AVATAR_PALETTE = [
  '#ff3b5c', '#00e5ff', '#ffe600', '#39ff14', '#ff7b00', '#b84dff',
  '#ff4fd8', '#f4f7ff', '#14f195', '#3a86ff', '#ffd1a9', '#c68642',
  '#6b4226', '#222836', '#e63946', '#4cc9f0', '#f72585', '#7209b7',
];

export const DEFAULT_APPEARANCE = {
  skinColor: '#00e5ff',
  hair: 'espetado',
  hairColor: '#ffe600',
  outfit: 'moletom',
  outfitColor: '#ff3b5c',
  accessory: 'oculos_escuros',
  face: 'feliz',
};

const VALID_HAIRS = new Set(HAIR_STYLES.map((h) => h.id));
const VALID_ACC = new Set(ACCESSORY_STYLES.map((a) => a.id));
const VALID_OUTFITS = new Set(OUTFIT_STYLES.map((o) => o.id));
const VALID_FACES = new Set(FACE_STYLES.map((f) => f.id));

function safeHex(val, fallback) {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

export function sanitizeAppearance(raw, fallbackColor = '#00e5ff') {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    skinColor: safeHex(src.skinColor, safeHex(fallbackColor, DEFAULT_APPEARANCE.skinColor)),
    hair: VALID_HAIRS.has(src.hair) ? src.hair : DEFAULT_APPEARANCE.hair,
    hairColor: safeHex(src.hairColor, DEFAULT_APPEARANCE.hairColor),
    outfit: VALID_OUTFITS.has(src.outfit) ? src.outfit : DEFAULT_APPEARANCE.outfit,
    outfitColor: safeHex(src.outfitColor, DEFAULT_APPEARANCE.outfitColor),
    accessory: VALID_ACC.has(src.accessory) ? src.accessory : DEFAULT_APPEARANCE.accessory,
    face: VALID_FACES.has(src.face) ? src.face : DEFAULT_APPEARANCE.face,
  };
}

export function randomAppearance(rng = Math.random) {
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  return {
    skinColor: pick(AVATAR_PALETTE),
    hair: pick(HAIR_STYLES).id,
    hairColor: pick(AVATAR_PALETTE),
    outfit: pick(OUTFIT_STYLES).id,
    outfitColor: pick(AVATAR_PALETTE),
    accessory: pick(ACCESSORY_STYLES).id,
    face: pick(FACE_STYLES).id,
  };
}

function _roundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Draws a sleek, expressive minimalist character with subtle cel-shading,
 * dynamic lean, articulated shoes/hands, and crisp readability at any zoom.
 */
export function drawCharacter(ctx, p, opts = {}) {
  const isLocal = Boolean(opts.isLocal);
  const tick = opts.tick || 0;
  const showHud = opts.showHud !== false;
  const s = (p.scale || 1) * (opts.zoom || 1);
  const app = sanitizeAppearance(p.appearance, p.color);
  const hitFlash = (p.hitFlashTicks || 0) > 0;

  const skin = hitFlash ? '#ffffff' : app.skinColor;
  const outfitCol = hitFlash ? '#ffffff' : app.outfitColor;
  const hairCol = hitFlash ? '#ffffff' : app.hairColor;
  const facing = Math.cos(p.aimAngle || 0) >= 0 ? 1 : -1;
  const vx = p.vx || 0;
  const vy = p.vy || 0;

  // Dynamic subtle body lean & idle breathing
  const breathe = p.grounded && Math.abs(vx) < 20 ? Math.sin(tick * 0.1) * 0.9 * s : 0;
  const lean = Math.max(-0.18, Math.min(0.18, vx * 0.00035));
  const legSwing = p.grounded ? Math.sin(p.animPhase || 0) * 8.5 * s : 5.5 * s;
  const airLift = p.grounded ? 0 : Math.max(-3, Math.min(3, vy * 0.005)) * s;

  ctx.save();
  ctx.translate(p.x || 0, p.y || 0);
  if (p.isClone) ctx.globalAlpha = 0.78;

  // Soft ground contact shadow (grounds the character visually!)
  if (p.grounded) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, 23.5 * s, 13 * s, 3.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Public enemy / Magnet aura
  if (showHud && p.isPublicEnemy) {
    ctx.strokeStyle = '#ff2a55';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 35 * s, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (showHud && p.isMagnet) {
    ctx.strokeStyle = '#00e5ff';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 41 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Apply dynamic lean to body group
  ctx.save();
  ctx.rotate(lean);

  // Hero Cape (flowing behind body)
  if (app.outfit === 'capa') {
    const wave1 = Math.sin(tick * 0.2) * 4.5 * s;
    const wave2 = Math.cos(tick * 0.17) * 3.5 * s;
    ctx.fillStyle = outfitCol;
    ctx.strokeStyle = '#080b12';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.moveTo(-4 * facing * s, -5 * s + breathe);
    ctx.quadraticCurveTo((-14 * facing) * s + wave1, 7 * s, (-20 * facing) * s + wave2, 20 * s);
    ctx.lineTo((-6 * facing) * s + wave1 * 0.5, 21 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Back arm (subtle counterweight swing)
  ctx.lineCap = 'round';
  const backArmX = -facing * 9 * s - legSwing * 0.45;
  const backArmY = 7 * s + breathe;
  ctx.strokeStyle = '#080b12';
  ctx.lineWidth = 6 * s;
  ctx.beginPath();
  ctx.moveTo(-2 * facing * s, -1 * s + breathe);
  ctx.lineTo(backArmX, backArmY);
  ctx.stroke();
  ctx.strokeStyle = skin;
  ctx.lineWidth = 3.2 * s;
  ctx.beginPath();
  ctx.moveTo(-2 * facing * s, -1 * s + breathe);
  ctx.lineTo(backArmX, backArmY);
  ctx.stroke();

  // Legs + stylized sneakers
  const leftFootX = -3.5 * s - legSwing;
  const rightFootX = 3.5 * s + legSwing;
  const footY = 22.5 * s - airLift;

  for (const [hipX, fx] of [[-3.5 * s, leftFootX], [3.5 * s, rightFootX]]) {
    ctx.strokeStyle = '#080b12';
    ctx.lineWidth = 7.2 * s;
    ctx.beginPath();
    ctx.moveTo(hipX, 10 * s + breathe);
    ctx.lineTo(fx, footY);
    ctx.stroke();

    ctx.strokeStyle = '#202838';
    ctx.lineWidth = 4.2 * s;
    ctx.beginPath();
    ctx.moveTo(hipX, 10 * s + breathe);
    ctx.lineTo(fx, footY);
    ctx.stroke();

    // Little sneaker/shoe
    ctx.fillStyle = outfitCol;
    ctx.strokeStyle = '#080b12';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.ellipse(fx + 1.5 * facing * s, footY + 0.5 * s, 4.4 * s, 2.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Torso / Outfit with clean cel-shading highlight
  ctx.save();
  const torsoY = -6 * s + breathe;
  ctx.fillStyle = outfitCol;
  ctx.strokeStyle = '#080b12';
  ctx.lineWidth = 2.4 * s;
  _roundedRect(ctx, -9 * s, torsoY, 18 * s, 18 * s, 6 * s);
  ctx.fill();

  // Subtle cel-shading: top-left rim light + bottom shadow
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(-9 * s, torsoY, 7 * s, 18 * s);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.fillRect(-9 * s, torsoY + 13 * s, 18 * s, 6 * s);

  // Outfit details
  if (app.outfit === 'terno') {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-4.5 * s, torsoY);
    ctx.lineTo(4.5 * s, torsoY);
    ctx.lineTo(0, torsoY + 10 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff2a55';
    ctx.fillRect(-1.4 * s, torsoY + 2 * s, 2.8 * s, 11 * s);
    // Pocket square
    ctx.fillStyle = '#ffe600';
    ctx.fillRect(3.5 * s, torsoY + 5 * s, 3 * s, 1.8 * s);
  } else if (app.outfit === 'moletom') {
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(-2.5 * s, torsoY + 1 * s);
    ctx.lineTo(-2.5 * s, torsoY + 7 * s);
    ctx.moveTo(2.5 * s, torsoY + 1 * s);
    ctx.lineTo(2.5 * s, torsoY + 7 * s);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    _roundedRect(ctx, -5.5 * s, torsoY + 10 * s, 11 * s, 5.5 * s, 2 * s);
    ctx.fill();
  } else if (app.outfit === 'listrada') {
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillRect(-9 * s, torsoY + 4.5 * s, 18 * s, 3.2 * s);
    ctx.fillRect(-9 * s, torsoY + 11 * s, 18 * s, 3.2 * s);
  } else if (app.outfit === 'colete') {
    ctx.fillStyle = '#1e2636';
    ctx.fillRect(-8 * s, torsoY + 2 * s, 16 * s, 14 * s);
    ctx.fillStyle = '#9aa8bd';
    ctx.fillRect(-5.5 * s, torsoY + 5.5 * s, 4.2 * s, 4.5 * s);
    ctx.fillRect(1.3 * s, torsoY + 5.5 * s, 4.2 * s, 4.5 * s);
  } else if (app.outfit === 'regata') {
    ctx.fillStyle = skin;
    ctx.fillRect(-9 * s, torsoY, 3.5 * s, 7.5 * s);
    ctx.fillRect(5.5 * s, torsoY, 3.5 * s, 7.5 * s);
  } else if (app.outfit === 'armadura') {
    ctx.fillStyle = '#c89d66';
    ctx.fillRect(-9 * s, torsoY, 18 * s, 18 * s);
    ctx.strokeStyle = '#5c4020';
    ctx.lineWidth = 1.8 * s;
    ctx.strokeRect(-7 * s, torsoY + 2 * s, 14 * s, 13 * s);
    ctx.fillStyle = '#ffe600';
    ctx.fillRect(-2 * s, torsoY + 5 * s, 4 * s, 7 * s);
  }
  ctx.restore();

  // Crisp outer torso stroke
  _roundedRect(ctx, -9 * s, torsoY, 18 * s, 18 * s, 6 * s);
  ctx.stroke();
  ctx.restore();

  // Head (expressive rounded head with cel-highlight + crisp outline)
  const headY = -15.5 * s + breathe;
  const headR = 10 * s;

  // Back hair layer for long hair
  if (app.hair === 'longo') {
    ctx.fillStyle = hairCol;
    ctx.strokeStyle = '#080b12';
    ctx.lineWidth = 2.2 * s;
    _roundedRect(ctx, -11.5 * s, headY - 4 * s, 23 * s, 22 * s, 8 * s);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = skin;
  ctx.strokeStyle = '#080b12';
  ctx.lineWidth = 2.4 * s;
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();

  // Head subtle specular highlight + bottom rim shadow
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.arc(-3.5 * s, headY - 4 * s, 5.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.beginPath();
  ctx.arc(2 * s, headY + 7 * s, 9 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.stroke();

  // Face / Expressive Eyes
  const lookX = Math.cos(p.aimAngle || 0) * 2.5 * s;
  const lookY = Math.sin(p.aimAngle || 0) * 1.4 * s;
  _drawFace(ctx, app.face, headY, s, lookX, lookY);

  // Hair (front/top)
  _drawHair(ctx, app.hair, hairCol, headY, headR, s, facing);

  // Accessory (glasses, hats, horns, halo, mustache, etc.)
  _drawAccessory(ctx, app.accessory, headY, headR, s, facing, lookX, tick);

  ctx.restore(); // End lean group

  // Subtle aim direction indicator for local player in arena
  if (showHud && isLocal && !p.isClone) {
    const aimX = Math.cos(p.aimAngle || 0);
    const aimY = Math.sin(p.aimAngle || 0);
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 230, 0, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(aimX * 24 * s, -1 * s + aimY * 24 * s);
    ctx.lineTo(aimX * 64 * s, -1 * s + aimY * 64 * s);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffe600';
    ctx.beginPath();
    ctx.arc(aimX * 68 * s, -1 * s + aimY * 68 * s, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Aiming front arm + rounded hand + stylized weapon
  const ax = Math.cos(p.aimAngle || 0);
  const ay = Math.sin(p.aimAngle || 0);
  const punchExt = (p.pushAnimTicks || 0) > 0 ? 12 * s : 0;
  const handX = ax * (16.5 * s + punchExt);
  const handY = -1 * s + breathe + ay * (16.5 * s + punchExt);

  ctx.lineCap = 'round';
  ctx.strokeStyle = '#080b12';
  ctx.lineWidth = 6.5 * s;
  ctx.beginPath();
  ctx.moveTo(0, -1 * s + breathe);
  ctx.lineTo(handX, handY);
  ctx.stroke();

  ctx.strokeStyle = skin;
  ctx.lineWidth = 3.5 * s;
  ctx.beginPath();
  ctx.moveTo(0, -1 * s + breathe);
  ctx.lineTo(handX, handY);
  ctx.stroke();

  // Hand circle
  ctx.fillStyle = skin;
  ctx.strokeStyle = '#080b12';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.arc(handX, handY, 3.2 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (p.weaponId) {
    const def = WEAPONS[p.weaponId];
    ctx.save();
    ctx.translate(ax * 15 * s, -1 * s + breathe + ay * 15 * s);
    ctx.rotate(p.aimAngle || 0);
    ctx.fillStyle = def ? def.color : '#ffe600';
    ctx.strokeStyle = '#080b12';
    ctx.lineWidth = 1.8 * s;
    if (p.weaponId === 'martelo' || p.weaponId === 'martelo_escolhido') {
      ctx.fillStyle = '#9aa8bd';
      ctx.fillRect(0, -2.5 * s, 16 * s, 5 * s);
      ctx.strokeRect(0, -2.5 * s, 16 * s, 5 * s);
      ctx.fillStyle = def ? def.color : '#ffe600';
      _roundedRect(ctx, 13 * s, -11 * s, 10 * s, 22 * s, 3 * s);
      ctx.fill();
      ctx.stroke();
    } else {
      _roundedRect(ctx, -2 * s, -4.5 * s, 21 * s, 8.5 * s, 2.5 * s);
      ctx.fill();
      ctx.stroke();
      // Muzzle highlight
      ctx.fillStyle = '#141a26';
      ctx.fillRect(16 * s, -3 * s, 4 * s, 5.5 * s);
    }
    ctx.restore();
  }

  // Arena HUD tags (nickname pill, ALVO, bouncing local player arrow)
  if (showHud) {
    ctx.font = isLocal ? '900 12px sans-serif' : '700 11px sans-serif';
    ctx.textAlign = 'center';
    // Crisp dark halo behind nickname so it pops on every background
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(6, 8, 14, 0.85)';
    ctx.strokeText(p.name || '', 0, -36 * s);
    ctx.fillStyle = isLocal ? '#ffe600' : '#f0f5ff';
    ctx.fillText(p.name || '', 0, -36 * s);

    if (p.isPublicEnemy) {
      ctx.fillStyle = '#ff2a55';
      ctx.font = '900 10px sans-serif';
      ctx.fillText('ALVO', 0, -48 * s);
    }

    if (isLocal && !p.isClone) {
      const bob = Math.sin(tick * 0.16) * 4;
      const baseY = (p.isPublicEnemy ? -62 : -50) * s + bob;
      ctx.beginPath();
      ctx.moveTo(0, baseY);
      ctx.lineTo(-8, baseY - 12);
      ctx.lineTo(8, baseY - 12);
      ctx.closePath();
      ctx.fillStyle = '#ffe600';
      ctx.fill();
      ctx.strokeStyle = '#080a0f';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  ctx.restore();
}

function _drawFace(ctx, face, headY, s, lx, ly) {
  ctx.lineWidth = 1.6 * s;
  const ex1 = -3.4 * s + lx;
  const ex2 = 3.4 * s + lx;
  const ey = headY - 1 * s + ly;

  if (face === 'doido') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#080b12';
    ctx.beginPath();
    ctx.arc(ex1, ey, 3.6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ex2, ey, 2.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#080b12';
    ctx.beginPath();
    ctx.arc(ex1 + 0.7 * s, ey, 1.3 * s, 0, Math.PI * 2);
    ctx.arc(ex2 - 0.5 * s, ey, 1.1 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-4.2 * s + lx * 0.5, headY + 4.8 * s);
    ctx.lineTo(0 + lx * 0.5, headY + 6.6 * s);
    ctx.lineTo(4.2 * s + lx * 0.5, headY + 4.8 * s);
    ctx.stroke();
    return;
  }

  if (face === 'sono') {
    ctx.strokeStyle = '#080b12';
    ctx.beginPath();
    ctx.moveTo(ex1 - 2.3 * s, ey);
    ctx.lineTo(ex1 + 2.3 * s, ey);
    ctx.moveTo(ex2 - 2.3 * s, ey);
    ctx.lineTo(ex2 + 2.3 * s, ey);
    ctx.stroke();
  } else {
    // Expressive white eyes with dark pupils
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#080b12';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.arc(ex1, ey, 2.6 * s, 0, Math.PI * 2);
    ctx.arc(ex2, ey, 2.6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#080b12';
    ctx.beginPath();
    ctx.arc(ex1 + lx * 0.25, ey + ly * 0.25, 1.35 * s, 0, Math.PI * 2);
    ctx.arc(ex2 + lx * 0.25, ey + ly * 0.25, 1.35 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#080b12';
  ctx.lineWidth = 1.6 * s;
  if (face === 'bravo') {
    ctx.beginPath();
    ctx.moveTo(ex1 - 2.8 * s, ey - 3.6 * s);
    ctx.lineTo(ex1 + 2.4 * s, ey - 1.8 * s);
    ctx.moveTo(ex2 + 2.8 * s, ey - 3.6 * s);
    ctx.lineTo(ex2 - 2.4 * s, ey - 1.8 * s);
    ctx.stroke();
  } else if (face === 'feliz') {
    ctx.beginPath();
    ctx.arc(lx * 0.5, headY + 2.8 * s, 3.6 * s, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (face === 'surpreso') {
    ctx.beginPath();
    ctx.arc(lx * 0.5, headY + 4.4 * s, 2.3 * s, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function _drawHair(ctx, hair, color, headY, headR, s, facing) {
  if (hair === 'careca') return;
  ctx.fillStyle = color;
  ctx.strokeStyle = '#080b12';
  ctx.lineWidth = 1.9 * s;

  if (hair === 'espetado') {
    ctx.beginPath();
    ctx.moveTo(-9.5 * s, headY - 4 * s);
    ctx.lineTo(-11 * s, headY - 14.5 * s);
    ctx.lineTo(-4.5 * s, headY - 9.5 * s);
    ctx.lineTo(0, headY - 18 * s);
    ctx.lineTo(4.5 * s, headY - 9.5 * s);
    ctx.lineTo(11 * s, headY - 14.5 * s);
    ctx.lineTo(9.5 * s, headY - 4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (hair === 'moicano') {
    ctx.beginPath();
    ctx.moveTo(-3.2 * s, headY - 7 * s);
    ctx.lineTo(-4.5 * s, headY - 18.5 * s);
    ctx.lineTo(0, headY - 22 * s);
    ctx.lineTo(4.5 * s, headY - 18.5 * s);
    ctx.lineTo(3.2 * s, headY - 7 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (hair === 'afro') {
    ctx.beginPath();
    ctx.arc(0, headY - 6 * s, 14 * s, Math.PI * 0.88, Math.PI * 2.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (hair === 'franja') {
    ctx.beginPath();
    ctx.arc(0, headY - 2 * s, headR + 1.2 * s, Math.PI, Math.PI * 2);
    ctx.lineTo(9.5 * s, headY + 2 * s);
    ctx.lineTo(-1 * s, headY - 1.2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (hair === 'topete') {
    ctx.beginPath();
    ctx.ellipse(3.5 * facing * s, headY - 10.5 * s, 9.5 * s, 5.2 * s, -0.25 * facing, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (hair === 'coque') {
    ctx.beginPath();
    ctx.arc(0, headY - 2 * s, headR + 0.5 * s, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-2 * facing * s, headY - 13.5 * s, 5.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (hair === 'baguncado') {
    for (const [ox, oy, r] of [[-7.5, -8, 5], [0, -11.5, 5.8], [7.5, -8, 5], [-4, -12.5, 4.2], [5, -12.5, 4.2]]) {
      ctx.beginPath();
      ctx.arc(ox * s, headY + oy * s, r * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (hair === 'rabo') {
    ctx.beginPath();
    ctx.arc(0, headY - 2 * s, headR + 0.5 * s, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-11.5 * facing * s, headY - 2 * s, 4.2 * s, 8.5 * s, 0.35 * facing, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (hair === 'longo') {
    ctx.beginPath();
    ctx.arc(0, headY - 2 * s, headR + 1 * s, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function _drawAccessory(ctx, acc, headY, headR, s, facing, lx, tick) {
  if (!acc || acc === 'nenhum') return;
  ctx.strokeStyle = '#080b12';
  ctx.lineWidth = 1.6 * s;

  if (acc === 'oculos_escuros') {
    ctx.fillStyle = '#0b0e16';
    _roundedRect(ctx, -8 * s + lx * 0.5, headY - 3.8 * s, 6.8 * s, 4.8 * s, 1.5 * s);
    ctx.fill();
    _roundedRect(ctx, 1.2 * s + lx * 0.5, headY - 3.8 * s, 6.8 * s, 4.8 * s, 1.5 * s);
    ctx.fill();
    ctx.fillRect(-1.5 * s + lx * 0.5, headY - 2.3 * s, 3 * s, 1.5 * s);
    ctx.fillStyle = 'rgba(0, 229, 255, 0.55)';
    ctx.fillRect(-6.5 * s + lx * 0.5, headY - 3 * s, 2.2 * s, 1.5 * s);
    ctx.fillRect(2.6 * s + lx * 0.5, headY - 3 * s, 2.2 * s, 1.5 * s);
  } else if (acc === 'cartola') {
    ctx.fillStyle = '#1b202e';
    _roundedRect(ctx, -12.5 * s, headY - 11.5 * s, 25 * s, 3.4 * s, 1.5 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-7.5 * s, headY - 23.5 * s, 15 * s, 12 * s);
    ctx.strokeRect(-7.5 * s, headY - 23.5 * s, 15 * s, 12 * s);
    ctx.fillStyle = '#ff3b5c';
    ctx.fillRect(-7.5 * s, headY - 14.5 * s, 15 * s, 3 * s);
  } else if (acc === 'coroa') {
    ctx.fillStyle = '#ffe600';
    ctx.beginPath();
    ctx.moveTo(-8.5 * s, headY - 9 * s);
    ctx.lineTo(-9.5 * s, headY - 18.5 * s);
    ctx.lineTo(-3.2 * s, headY - 13.5 * s);
    ctx.lineTo(0, headY - 21 * s);
    ctx.lineTo(3.2 * s, headY - 13.5 * s);
    ctx.lineTo(9.5 * s, headY - 18.5 * s);
    ctx.lineTo(8.5 * s, headY - 9 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Ruby gem
    ctx.fillStyle = '#ff2a55';
    ctx.beginPath();
    ctx.arc(0, headY - 12 * s, 1.8 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (acc === 'bone') {
    ctx.fillStyle = '#ff3b5c';
    ctx.beginPath();
    ctx.arc(0, headY - 5 * s, 10 * s, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-13.5 * facing * s, headY - 7 * s, 10.5 * facing * s, 3.2 * s);
  } else if (acc === 'chifres') {
    ctx.fillStyle = '#ff2a55';
    ctx.beginPath();
    ctx.moveTo(-7.5 * s, headY - 7.5 * s);
    ctx.lineTo(-12.5 * s, headY - 19 * s);
    ctx.lineTo(-3 * s, headY - 9.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(7.5 * s, headY - 7.5 * s);
    ctx.lineTo(12.5 * s, headY - 19 * s);
    ctx.lineTo(3 * s, headY - 9.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (acc === 'aureola') {
    const hover = Math.sin(tick * 0.14) * 1.6 * s;
    ctx.strokeStyle = '#ffe600';
    ctx.lineWidth = 2.8 * s;
    ctx.beginPath();
    ctx.ellipse(0, headY - 17 * s + hover, 9.5 * s, 3.2 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (acc === 'faixa_ninja') {
    ctx.fillStyle = '#ff2a55';
    ctx.fillRect(-10 * s, headY - 7.5 * s, 20 * s, 3.8 * s);
    ctx.beginPath();
    ctx.moveTo(-9.5 * facing * s, headY - 5.5 * s);
    ctx.lineTo(-18 * facing * s, headY - 2 * s);
    ctx.lineTo(-15.5 * facing * s, headY - 7.5 * s);
    ctx.closePath();
    ctx.fill();
  } else if (acc === 'fone') {
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.arc(0, headY - 1 * s, headR + 2.2 * s, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.fillStyle = '#1b2233';
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 1.4 * s;
    _roundedRect(ctx, -13 * s, headY - 4.5 * s, 4.5 * s, 9 * s, 2 * s);
    ctx.fill();
    ctx.stroke();
    _roundedRect(ctx, 8.5 * s, headY - 4.5 * s, 4.5 * s, 9 * s, 2 * s);
    ctx.fill();
    ctx.stroke();
  } else if (acc === 'chapeu_mago') {
    ctx.fillStyle = '#7209b7';
    ctx.beginPath();
    ctx.moveTo(-13.5 * s, headY - 9 * s);
    ctx.lineTo(13.5 * s, headY - 9 * s);
    ctx.lineTo(2 * facing * s, headY - 27 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe600';
    ctx.fillRect(-7.5 * s, headY - 12.2 * s, 15 * s, 2.8 * s);
  } else if (acc === 'bigode') {
    ctx.fillStyle = '#3b2416';
    ctx.beginPath();
    ctx.ellipse(-3.4 * s + lx * 0.5, headY + 3.2 * s, 4.4 * s, 2.1 * s, -0.2, 0, Math.PI * 2);
    ctx.ellipse(3.4 * s + lx * 0.5, headY + 3.2 * s, 4.4 * s, 2.1 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (acc === 'mascara') {
    ctx.fillStyle = '#ff3b5c';
    ctx.fillRect(-9.5 * s, headY - 3.8 * s, 19 * s, 5 * s);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-5.8 * s + lx * 0.4, headY - 2.4 * s, 3.8 * s, 2.3 * s);
    ctx.fillRect(2 * s + lx * 0.4, headY - 2.4 * s, 3.8 * s, 2.3 * s);
  }
}
