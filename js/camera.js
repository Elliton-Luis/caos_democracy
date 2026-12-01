// Local-only camera. The viewport has a fixed world size at every resolution.
import { ARENA_WIDTH, ARENA_HEIGHT, clamp } from './config.js';

export class Camera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.initialized = false;
    this.mapId = null;
    this.playerId = null;
  }

  update(map, player, dt) {
    const width = map.width || ARENA_WIDTH;
    const height = map.height || ARENA_HEIGHT;
    const maxX = Math.max(0, width - ARENA_WIDTH);
    const maxY = Math.max(0, height - ARENA_HEIGHT);
    if (!player) return;
    const angle = Number.isFinite(player.aimAngle) ? player.aimAngle : 0;
    const targetX = clamp(player.x + Math.cos(angle) * 70 - ARENA_WIDTH / 2, 0, maxX);
    const targetY = clamp(player.y + Math.sin(angle) * 40 - ARENA_HEIGHT / 2, 0, maxY);
    if (!this.initialized || this.mapId !== map.id || this.playerId !== player.id ||
        Math.hypot(targetX - this.x, targetY - this.y) > 600) {
      this.x = targetX;
      this.y = targetY;
      this.initialized = true;
    } else {
      const alpha = 1 - Math.exp(-10 * Math.max(0, dt));
      this.x += (targetX - this.x) * alpha;
      this.y += (targetY - this.y) * alpha;
    }
    this.mapId = map.id;
    this.playerId = player.id;
  }

  screenToWorld(clientX, clientY, rect) {
    const scale = Math.min(rect.width / ARENA_WIDTH, rect.height / ARENA_HEIGHT);
    if (!(scale > 0)) return null;
    return {
      x: (clientX - rect.left - (rect.width - ARENA_WIDTH * scale) / 2) / scale + this.x,
      y: (clientY - rect.top - (rect.height - ARENA_HEIGHT * scale) / 2) / scale + this.y,
    };
  }
}
