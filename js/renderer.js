// MÁ IDEIA — Crisp Minimalist Canvas 2D Renderer
import { ARENA_WIDTH, ARENA_HEIGHT, PHYSICS_BASE } from './config.js';
import { getMapConfig } from './maps.js';
import { WEAPONS } from './weapons.js';
import { drawCharacter } from './avatar.js';
import { Camera } from './camera.js';
import { lineOfSight } from './geometry.js';

const MAX_PARTICLES = 90;

export class ArenaRenderer {
  constructor(canvas, settings = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.settings = settings;
    this.particles = [];
    this.trails = new Map(); // playerId -> array of {x, y}
    this.shake = 0;
    this.flashAlpha = 0;
    this.flashColor = '#ffffff';
    this.coneEffects = [];
    this.ringEffects = [];
    this.camera = new Camera();
  }

  updateSettings(settings) {
    this.settings = settings;
  }

  ingestVisualEvents(events) {
    if (!events || events.length === 0) return;
    for (const ev of events) {
      if (ev.type === 'shake' && !this.settings.reduceShake) {
        this.shake = Math.min(2, Math.max(this.shake, (ev.intensity || 4) * 0.2));
      } else if (ev.type === 'flash' && !this.settings.reduceFlashes) {
        this.flashAlpha = 0.12;
        this.flashColor = ev.color || '#ffffff';
      } else if (ev.type === 'explosion') {
        this.ringEffects.push({ x: ev.x, y: ev.y, r: 10, maxR: ev.radius || 135, color: ev.color || '#ff6b35', alpha: 0.85 });
        this._spawnBurst(ev.x, ev.y, ev.color || '#ff9500', this.settings.reduceParticles ? 4 : 12, 340);
      } else if (ev.type === 'burst' || ev.type === 'elim') {
        const count = ev.type === 'elim' ? (this.settings.reduceParticles ? 5 : 14) : (this.settings.reduceParticles ? 3 : 7);
        this._spawnBurst(ev.x, ev.y, ev.color || '#ffffff', count, ev.type === 'elim' ? 380 : 220);
      } else if (ev.type === 'cone') {
        this.coneEffects.push({ x: ev.x, y: ev.y, angle: ev.angle, range: ev.range, color: ev.color, ttl: 7 });
      } else if (ev.type === 'wind_puff') {
        this._spawnBurst(ev.x, ev.y, ev.color || '#00e5ff', this.settings.reduceParticles ? 1 : 3, 140);
      } else if (ev.type === 'grav_ring') {
        this.ringEffects.push({ x: ev.x, y: ev.y, r: 90, maxR: 12, color: ev.color || '#b84dff', alpha: 0.7 });
      }
    }
  }

  _spawnBurst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) {
        this.particles.shift();
      }
      const a = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.7) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.5 + Math.random() * 4,
        color,
        life: 0.25 + Math.random() * 0.35,
        maxLife: 0.6,
      });
    }
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
    }
  }

  render(snap, dtSec, localPlayerId, ragdolls = []) {
    if (!snap) return;
    this.resize();
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const mapCfg = getMapConfig(snap.mapId);
    const theme = mapCfg.theme;
    const viewer = snap.players.find((p) => p.id === localPlayerId);
    const visible = (x, y) => !mapCfg.deathmatch || !viewer || lineOfSight(viewer.x, viewer.y, x, y, snap.platforms);
    this.camera.update(mapCfg, viewer, dtSec);

    // Step particles & effects
    this.shake = Math.max(0, this.shake - dtSec * 36);
    this.flashAlpha = Math.max(0, this.flashAlpha - dtSec * 1.4);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dtSec;
      pt.x += pt.vx * dtSec;
      pt.y += pt.vy * dtSec;
      pt.vy += 420 * dtSec;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.coneEffects.length - 1; i >= 0; i--) {
      this.coneEffects[i].ttl--;
      if (this.coneEffects[i].ttl <= 0) this.coneEffects.splice(i, 1);
    }
    for (let i = this.ringEffects.length - 1; i >= 0; i--) {
      const rg = this.ringEffects[i];
      rg.r += (rg.maxR - rg.r) * Math.min(1, dtSec * 14);
      rg.alpha -= dtSec * 2.8;
      if (rg.alpha <= 0) this.ringEffects.splice(i, 1);
    }

    // Clear full viewport
    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, cw, ch);

    // Fit 1280x720 arena inside canvas
    const scale = Math.min(cw / ARENA_WIDTH, ch / ARENA_HEIGHT);
    const offsetX = (cw - ARENA_WIDTH * scale) * 0.5;
    const offsetY = (ch - ARENA_HEIGHT * scale) * 0.5;
    const sx = this.shake > 0.2 ? (Math.random() - 0.5) * this.shake * 2 : 0;
    const sy = this.shake > 0.2 ? (Math.random() - 0.5) * this.shake * 2 : 0;

    ctx.save();
    ctx.beginPath();
    ctx.rect(offsetX, offsetY, ARENA_WIDTH * scale, ARENA_HEIGHT * scale);
    ctx.clip();
    ctx.translate(offsetX + sx * scale, offsetY + sy * scale);
    ctx.scale(scale, scale);
    ctx.translate(-this.camera.x, -this.camera.y);

    // Arena background + subtle grid
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, mapCfg.width || ARENA_WIDTH, mapCfg.height || ARENA_HEIGHT);
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= (mapCfg.width || ARENA_WIDTH); x += 64) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, mapCfg.height || ARENA_HEIGHT);
    }
    for (let y = 0; y <= (mapCfg.height || ARENA_HEIGHT); y += 64) {
      ctx.moveTo(0, y);
      ctx.lineTo(mapCfg.width || ARENA_WIDTH, y);
    }
    ctx.stroke();

    // Wind lines indicator
    if (snap.mods && Math.abs(snap.mods.windForce) > 30) {
      const dir = Math.sign(snap.mods.windForce);
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.22)';
      ctx.lineWidth = 2;
      const shift = (snap.tick * 12 * dir) % ARENA_WIDTH;
      for (let i = 0; i < 14; i++) {
        const y = 60 + i * 48;
        const x = ((i * 193 + shift) % ARENA_WIDTH + ARENA_WIDTH) % ARENA_WIDTH;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + dir * 95, y);
        ctx.stroke();
      }
    }

    // Inverted gravity ceiling indicator
    if (snap.mods && snap.mods.invertedGravity) {
      ctx.fillStyle = 'rgba(184, 77, 255, 0.25)';
      ctx.fillRect(0, 0, ARENA_WIDTH, 28);
      ctx.strokeStyle = '#b84dff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 28);
      ctx.lineTo(ARENA_WIDTH, 28);
      ctx.stroke();
    }

    // Map static hazards (e.g. Abyss void)
    for (const h of mapCfg.hazards || []) {
      ctx.fillStyle = 'rgba(255, 30, 70, 0.35)';
      ctx.fillRect(h.x, h.y, h.w, h.h);
      this._drawHazardStripes(ctx, h.x, h.y, h.w, 12, '#ff2a55');
    }

    // Platforms
    for (const p of snap.platforms) {
      if (!p.active) continue;
      const px = p.x + (p.quakeX || 0);
      const py = p.y + (p.quakeY || 0);

      let alpha = 1;
      if (p.collapseState === 'warning') {
        alpha = (snap.tick % 8 < 4) ? 0.45 : 0.95;
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.passable ? theme.passable : theme.plat;
      ctx.fillRect(px, py, p.w, p.h);

      // Top highlight bar
      ctx.fillStyle = p.collapseState === 'warning' ? '#ff3b5c' : (p.conveyor ? '#ffe600' : theme.platTop);
      ctx.fillRect(px, py, p.w, 4);

      // Conveyor arrows
      if (p.conveyor) {
        const dir = Math.sign(p.conveyor);
        ctx.fillStyle = '#0b0d12';
        for (let cx = px + 20; cx < px + p.w - 20; cx += 40) {
          const shift = ((snap.tick * 2 * dir) % 40 + 40) % 40;
          const ax = px + ((cx - px + shift) % (p.w - 20)) + 10;
          ctx.beginPath();
          ctx.moveTo(ax, py + 8);
          ctx.lineTo(ax + dir * 8, py + 14);
          ctx.lineTo(ax, py + 20);
          ctx.fill();
        }
      }

      // Passable dashed bottom line
      if (p.passable) {
        ctx.strokeStyle = 'rgba(255,255,255,0.2)';
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(px, py + p.h);
        ctx.lineTo(px + p.w, py + p.h);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    for (const tunnel of mapCfg.tunnels || []) {
      ctx.strokeStyle = '#51d9cb';
      ctx.lineWidth = 4;
      ctx.strokeRect(tunnel.x - 24, tunnel.y - 32, 48, 64);
      ctx.fillStyle = '#bdf9ee';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('S + ←/→', tunnel.x, tunnel.y - 40);
    }

    // Factory presses
    for (const pr of (snap.hazards && snap.hazards.pressStates) || []) {
      if (pr.state === 'warning') {
        ctx.fillStyle = 'rgba(255, 190, 0, 0.22)';
        ctx.fillRect(pr.x, pr.y, pr.w, pr.h);
        ctx.strokeStyle = '#ffe600';
        ctx.lineWidth = 3;
        ctx.strokeRect(pr.x, pr.y, pr.w, pr.h);
        ctx.fillStyle = '#ffe600';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('! PRENSA !', pr.x + pr.w * 0.5, pr.y + pr.h * 0.5 + 7);
      } else if (pr.state === 'active') {
        ctx.fillStyle = '#ff2a55';
        ctx.fillRect(pr.x, pr.y, pr.w, pr.h);
        this._drawHazardStripes(ctx, pr.x, pr.y + pr.h - 14, pr.w, 14, '#111');
      }
    }

    // Gambiarra pendulums
    for (const pe of (snap.hazards && snap.hazards.pendulumStates) || []) {
      ctx.strokeStyle = '#9aa5b8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(pe.pivotX, pe.pivotY);
      ctx.lineTo(pe.bobX, pe.bobY);
      ctx.stroke();

      ctx.fillStyle = '#ff9500';
      ctx.beginPath();
      ctx.arc(pe.bobX, pe.bobY, pe.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Hazards: Black Hole
    if (snap.hazards && snap.hazards.blackHole) {
      const bh = snap.hazards.blackHole;
      ctx.save();
      ctx.beginPath();
      ctx.arc(bh.x, bh.y, bh.pullRadius * 0.55, 0, Math.PI * 2);
      ctx.strokeStyle = bh.warnTicks > 0 ? 'rgba(255, 230, 0, 0.5)' : 'rgba(184, 77, 255, 0.45)';
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(bh.x, bh.y, bh.warnTicks > 0 ? 18 : bh.killRadius, 0, Math.PI * 2);
      ctx.fillStyle = bh.warnTicks > 0 ? 'rgba(184, 77, 255, 0.4)' : '#05000a';
      ctx.fill();
      ctx.strokeStyle = '#d980ff';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }

    // Hazards: Blender bar
    if (snap.hazards && snap.hazards.blender) {
      const b = snap.hazards.blender;
      const dx = Math.cos(b.angle) * b.length;
      const dy = Math.sin(b.angle) * b.length;
      ctx.save();
      ctx.strokeStyle = b.warnTicks > 0 ? 'rgba(255, 230, 0, 0.6)' : '#ff2a55';
      ctx.lineWidth = b.warnTicks > 0 ? 6 : 16;
      if (b.warnTicks > 0) ctx.setLineDash([10, 10]);
      ctx.beginPath();
      ctx.moveTo(b.cx - dx, b.cy - dy);
      ctx.lineTo(b.cx + dx, b.cy + dy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffe600';
      ctx.beginPath();
      ctx.arc(b.cx, b.cy, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Hazards: Democratic spikes
    for (const s of (snap.hazards && snap.hazards.spikes) || []) {
      const plat = snap.platforms.find((pl) => pl.id === s.platId);
      if (!plat || !plat.active) continue;
      const sx = plat.x + s.offsetX;
      const sy = plat.y;
      if (s.warnTicks > 0) {
        ctx.fillStyle = 'rgba(255, 230, 0, 0.35)';
        ctx.fillRect(sx, sy - s.h, s.w, s.h);
        ctx.strokeStyle = '#ffe600';
        ctx.lineWidth = 2;
        ctx.strokeRect(sx, sy - s.h, s.w, s.h);
      } else {
        ctx.fillStyle = '#ff2a55';
        const teeth = Math.max(3, Math.floor(s.w / 14));
        const tw = s.w / teeth;
        ctx.beginPath();
        for (let i = 0; i < teeth; i++) {
          ctx.moveTo(sx + i * tw, sy);
          ctx.lineTo(sx + (i + 0.5) * tw, sy - s.h);
          ctx.lineTo(sx + (i + 1) * tw, sy);
        }
        ctx.fill();
      }
    }

    // Hazards: Lasers
    for (const l of (snap.hazards && snap.hazards.lasers) || []) {
      ctx.save();
      ctx.strokeStyle = l.warnTicks > 0 ? 'rgba(255, 230, 0, 0.7)' : '#ff2a55';
      ctx.lineWidth = l.warnTicks > 0 ? 3 : l.thickness;
      if (l.warnTicks > 0) ctx.setLineDash([12, 10]);
      ctx.beginPath();
      if (l.horiz) {
        ctx.moveTo(0, l.pos);
        ctx.lineTo(ARENA_WIDTH, l.pos);
      } else {
        ctx.moveTo(l.pos, 0);
        ctx.lineTo(l.pos, ARENA_HEIGHT);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Hazards: Moving Wall with safe gap
    if (snap.hazards && snap.hazards.movingWall) {
      const mw = snap.hazards.movingWall;
      ctx.fillStyle = '#ff2a55';
      ctx.fillRect(mw.x, 0, mw.w, mw.gapY);
      ctx.fillRect(mw.x, mw.gapY + mw.gapH, mw.w, ARENA_HEIGHT - (mw.gapY + mw.gapH));
      this._drawHazardStripes(ctx, mw.x, 0, mw.w, mw.gapY, '#14050a');
      this._drawHazardStripes(ctx, mw.x, mw.gapY + mw.gapH, mw.w, ARENA_HEIGHT - (mw.gapY + mw.gapH), '#14050a');
    }

    // Falling Hazards (with clear vertical warning beam)
    for (const fh of snap.fallingHazards || []) {
      if (fh.warnTicks > 0) {
        ctx.fillStyle = 'rgba(255, 59, 92, 0.14)';
        ctx.fillRect(fh.x - fh.radius, 0, fh.radius * 2, ARENA_HEIGHT);
        ctx.strokeStyle = '#ffe600';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(fh.x, 0);
        ctx.lineTo(fh.x, ARENA_HEIGHT);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ffe600';
        ctx.font = '900 22px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('!', fh.x, 42);
      } else {
        ctx.fillStyle = fh.kind === 'giant_anvil' ? '#ff3b5c' : '#ff7b00';
        if (fh.kind === 'meteor') {
          ctx.beginPath();
          ctx.arc(fh.x, fh.y, fh.radius, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(fh.x - fh.radius, fh.y - fh.radius * 0.7, fh.radius * 2, fh.radius * 1.4);
          this._drawHazardStripes(ctx, fh.x - fh.radius, fh.y - fh.radius * 0.7, fh.radius * 2, 12, '#111');
        }
      }
    }

    // Posthumous Revenge telegraphed impulse drops
    for (const rd of snap.revengeDrops || []) {
      const pct = 1 - rd.warnTicks / Math.max(1, rd.maxWarnTicks);
      ctx.save();
      ctx.beginPath();
      ctx.arc(rd.x, rd.y, rd.radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      ctx.strokeStyle = rd.color || '#ffe600';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(rd.x, rd.y, rd.radius * pct, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('IMPULSO PÓSTUMO', rd.x, rd.y + 4);
      ctx.restore();
    }

    // Ropes (Amizade Tóxica)
    for (const r of snap.ropes || []) {
      const a = snap.players.find((p) => p.id === r.aId);
      const b = snap.players.find((p) => p.id === r.bId);
      if (a && b && a.alive && b.alive && visible(a.x, a.y) && visible(b.x, b.y)) {
        ctx.strokeStyle = '#ff4fd8';
        ctx.lineWidth = 4;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Grapple lines
    for (const g of snap.grapples || []) {
      if (!visible(g.x1, g.y1) || !visible(g.x2, g.y2)) continue;
      ctx.strokeStyle = g.color || '#39ff14';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(g.x1, g.y1);
      ctx.lineTo(g.x2, g.y2);
      ctx.stroke();
    }

    // Mines
    for (const m of snap.mines || []) {
      if (!visible(m.x, m.y)) continue;
      ctx.fillStyle = m.armed ? '#ff2a55' : '#8892a8';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 9, Math.PI, 0);
      ctx.fill();
      if (m.armed && snap.tick % 16 < 8) {
        ctx.strokeStyle = 'rgba(255, 42, 85, 0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 26, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Pickups
    for (const pk of snap.pickups || []) {
      const def = WEAPONS[pk.weaponId];
      const col = def ? def.color : '#ffe600';
      const bob = Math.sin(snap.tick * 0.1 + pk.id) * 3;
      ctx.save();
      ctx.translate(pk.x, pk.y + bob);
      ctx.fillStyle = '#141a26';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.fillRect(-18, -12, 36, 24);
      ctx.strokeRect(-18, -12, 36, 24);
      ctx.fillStyle = col;
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(def ? def.short.slice(0, 6) : 'ARMA', 0, 3);
      ctx.restore();
    }

    // Clones (Fotocopiadora quebrada)
    for (const c of snap.clones || []) {
      if (!visible(c.x, c.y)) continue;
      drawCharacter(ctx, {
        x: c.x,
        y: c.y,
        color: c.color,
        name: c.name,
        appearance: c.appearance,
        scale: 1,
        aimAngle: 0,
        animPhase: snap.tick * 0.15,
        grounded: true,
        isClone: true,
      }, { isLocal: false, tick: snap.tick, showHud: true });
    }

    // Ragdoll debris
    for (const rg of ragdolls || []) {
      if (!visible(rg.x, rg.y)) continue;
      ctx.save();
      ctx.translate(rg.x, rg.y);
      ctx.rotate(rg.angle);
      ctx.strokeStyle = rg.color;
      ctx.fillStyle = rg.color;
      ctx.lineWidth = 4;
      if (rg.isHead) {
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(-rg.len * 0.5, 0);
        ctx.lineTo(rg.len * 0.5, 0);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Players + motion trails
    for (const p of snap.players || []) {
      if (!p.alive) {
        this.trails.delete(p.id);
        continue;
      }
      if (p.id !== localPlayerId && !visible(p.x, p.y)) {
        this.trails.delete(p.id);
        continue;
      }
      if (!this.settings.reduceParticles) {
        let tr = this.trails.get(p.id);
        if (!tr) { tr = []; this.trails.set(p.id, tr); }
        tr.push({ x: p.x, y: p.y });
        if (tr.length > 7) tr.shift();
        for (let i = 0; i < tr.length - 1; i++) {
          const a = (i / tr.length) * (p.dashTimer > 0 ? 0.55 : 0.22);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = a;
          ctx.beginPath();
          ctx.arc(tr[i].x, tr[i].y, 6 * p.scale, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      drawCharacter(ctx, p, { isLocal: p.id === localPlayerId, tick: snap.tick, showHud: true });
    }

    // Projectiles
    for (const pr of snap.projectiles || []) {
      if (!visible(pr.x, pr.y)) continue;
      ctx.fillStyle = pr.color || '#ff3b5c';
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.kind === 'rocket' ? 7 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Shotgun cone flashes
    for (const ce of this.coneEffects) {
      if (!visible(ce.x, ce.y)) continue;
      ctx.save();
      ctx.translate(ce.x, ce.y);
      ctx.rotate(ce.angle);
      ctx.fillStyle = ce.color || '#ff9500';
      ctx.globalAlpha = (ce.ttl / 8) * 0.35;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, ce.range, -0.38, 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Explosion / gravity rings
    for (const rg of this.ringEffects) {
      if (!visible(rg.x, rg.y)) continue;
      ctx.save();
      ctx.strokeStyle = rg.color;
      ctx.globalAlpha = Math.max(0, rg.alpha);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, Math.max(1, rg.r), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const pt of this.particles) {
      if (!visible(pt.x, pt.y)) continue;
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Lava overlay (with clear telegraph before rising)
    if (snap.hazards && snap.hazards.lava) {
      const lava = snap.hazards.lava;
      if (lava.warnTicks && lava.warnTicks > 0) {
        const pulse = (snap.tick % 12 < 6) ? 0.45 : 0.22;
        ctx.fillStyle = `rgba(255, 70, 20, ${pulse})`;
        ctx.fillRect(0, (mapCfg.height || ARENA_HEIGHT) - 36, mapCfg.width || ARENA_WIDTH, 36);
        ctx.fillStyle = '#ffe600';
        ctx.font = '900 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('▲ LAVA SUBINDO — SUBA NAS PLATAFORMAS! ▲', this.camera.x + ARENA_WIDTH * 0.5, (mapCfg.height || ARENA_HEIGHT) - 12);
      } else {
        const ly = lava.y;
        ctx.fillStyle = 'rgba(255, 52, 18, 0.88)';
        ctx.fillRect(0, ly, mapCfg.width || ARENA_WIDTH, (mapCfg.height || ARENA_HEIGHT) - ly + 40);
        ctx.fillStyle = '#ffe600';
        ctx.fillRect(0, ly, mapCfg.width || ARENA_WIDTH, 5);
      }
    }

    // Safe Zone Shrink (Inflação Imobiliária + Morte Súbita)
    const shrink = ((snap.hazards && snap.hazards.eventShrink) || 0) + ((snap.hazards && snap.hazards.suddenDeathShrink) || 0);
    if (shrink > 1) {
      const left = mapCfg.bounds.left + shrink;
      const right = mapCfg.bounds.right - shrink;
      const top = mapCfg.bounds.top + shrink * 0.45;
      const bottom = mapCfg.bounds.bottom - shrink * 0.35;
      ctx.fillStyle = 'rgba(255, 20, 60, 0.28)';
      ctx.fillRect(0, 0, left, ARENA_HEIGHT);
      ctx.fillRect(right, 0, ARENA_WIDTH - right, ARENA_HEIGHT);
      ctx.fillRect(left, 0, right - left, top);
      ctx.fillRect(left, bottom, right - left, ARENA_HEIGHT - bottom);

      ctx.strokeStyle = '#ff2a55';
      ctx.lineWidth = 4;
      ctx.strokeRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
    }

    // Freeze-frame dim during Round-Start Rule Vote or Emergency Pause Vote
    if (snap.phase === 'rule_vote' || snap.phase === 'vote_pause') {
      ctx.fillStyle = 'rgba(5, 7, 11, 0.56)';
      ctx.fillRect(this.camera.x, this.camera.y, ARENA_WIDTH, ARENA_HEIGHT);
    }

    // Countdown overlay (non-blocking center text)
    if (snap.phase === 'countdown') {
      const sec = Math.ceil((snap.phaseTimerTicks || 1) / 60);
      ctx.fillStyle = 'rgba(5, 7, 11, 0.38)';
      ctx.fillRect(this.camera.x, this.camera.y, ARENA_WIDTH, ARENA_HEIGHT);
      ctx.fillStyle = '#ffe600';
      ctx.font = '900 112px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(sec), this.camera.x + ARENA_WIDTH * 0.5, this.camera.y + ARENA_HEIGHT * 0.5 + 36);
      if (snap.roundRuleName) {
        ctx.fillStyle = '#00e5ff';
        ctx.font = '900 26px sans-serif';
        ctx.fillText(`REGRA: ${snap.roundRuleName.toUpperCase()}`, this.camera.x + ARENA_WIDTH * 0.5, this.camera.y + ARENA_HEIGHT * 0.5 + 88);
      }
    }

    // Screen flash
    if (this.flashAlpha > 0.01) {
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillRect(this.camera.x, this.camera.y, ARENA_WIDTH, ARENA_HEIGHT);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  _drawStickman(ctx, p, isLocal, tick = 0) {
    const s = p.scale || 1;
    const color = p.hitFlashTicks > 0 ? '#ffffff' : p.color;

    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.isClone) ctx.globalAlpha = 0.78;

    // Public enemy / Magnet aura
    if (p.isPublicEnemy) {
      ctx.strokeStyle = '#ff2a55';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 32 * s, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.isMagnet) {
      ctx.strokeStyle = '#00e5ff';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 38 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3.5 * s;
    ctx.lineCap = 'round';

    const legSwing = p.grounded ? Math.sin(p.animPhase || 0) * 9 * s : 5 * s;

    // Head
    ctx.beginPath();
    ctx.arc(0, -14 * s, 8 * s, 0, Math.PI * 2);
    ctx.fill();

    // Torso
    ctx.beginPath();
    ctx.moveTo(0, -6 * s);
    ctx.lineTo(0, 10 * s);
    ctx.stroke();

    // Legs
    ctx.beginPath();
    ctx.moveTo(0, 10 * s);
    ctx.lineTo(-legSwing, 23 * s);
    ctx.moveTo(0, 10 * s);
    ctx.lineTo(legSwing, 23 * s);
    ctx.stroke();

    // Subtle aim direction indicator for local player so shots & pushes are 100% intentional
    if (isLocal && !p.isClone) {
      const aimX = Math.cos(p.aimAngle || 0);
      const aimY = Math.sin(p.aimAngle || 0);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 230, 0, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(aimX * 24 * s, -2 * s + aimY * 24 * s);
      ctx.lineTo(aimX * 64 * s, -2 * s + aimY * 64 * s);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffe600';
      ctx.beginPath();
      ctx.arc(aimX * 68 * s, -2 * s + aimY * 68 * s, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Arms pointing toward aimAngle
    const ax = Math.cos(p.aimAngle || 0);
    const ay = Math.sin(p.aimAngle || 0);
    const punchExt = p.pushAnimTicks > 0 ? 12 * s : 0;
    ctx.beginPath();
    ctx.moveTo(0, -2 * s);
    ctx.lineTo(ax * (16 * s + punchExt), -2 * s + ay * (16 * s + punchExt));
    ctx.stroke();

    // Weapon silhouette
    if (p.weaponId) {
      const def = WEAPONS[p.weaponId];
      ctx.save();
      ctx.translate(ax * 14 * s, -2 * s + ay * 14 * s);
      ctx.rotate(p.aimAngle || 0);
      ctx.fillStyle = def ? def.color : '#ffe600';
      if (p.weaponId === 'martelo' || p.weaponId === 'martelo_escolhido') {
        ctx.fillRect(0, -3 * s, 18 * s, 6 * s);
        ctx.fillRect(14 * s, -10 * s, 9 * s, 20 * s);
      } else {
        ctx.fillRect(0, -4 * s, 18 * s, 8 * s);
      }
      ctx.restore();
    }

    // Nickname tag
    ctx.font = isLocal ? '900 12px sans-serif' : '700 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isLocal ? '#ffe600' : '#e6edf7';
    ctx.fillText(p.name || '', 0, -28 * s);

    if (p.isPublicEnemy) {
      ctx.fillStyle = '#ff2a55';
      ctx.font = '900 10px sans-serif';
      ctx.fillText('ALVO', 0, -40 * s);
    }

    // Bouncing indicator arrow above the local player
    if (isLocal && !p.isClone) {
      const bob = Math.sin(tick * 0.16) * 4;
      const baseY = (p.isPublicEnemy ? -54 : -42) * s + bob;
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

    ctx.restore();
  }

  _drawHazardStripes(ctx, x, y, w, h, stripeColor) {
    if (w <= 0 || h <= 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.strokeStyle = stripeColor;
    ctx.lineWidth = 6;
    for (let sx = x - h; sx < x + w + h; sx += 18) {
      ctx.beginPath();
      ctx.moveTo(sx, y);
      ctx.lineTo(sx + h, y + h);
      ctx.stroke();
    }
    ctx.restore();
  }
}
