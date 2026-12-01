// MÁ IDEIA — Keyboard & Mouse Input Capture with Remappable Keybinds
import { DEFAULT_KEYBINDS, ARENA_WIDTH, ARENA_HEIGHT } from './config.js';
import { createEmptyInput } from './player.js';

export class InputManager {
  constructor(canvas, keybinds = DEFAULT_KEYBINDS) {
    this.canvas = canvas;
    this.keybinds = { ...DEFAULT_KEYBINDS, ...keybinds };
    this.keys = new Set();
    this.mouseDownLeft = false;
    this.mouseArenaX = ARENA_WIDTH * 0.5;
    this.mouseArenaY = ARENA_HEIGHT * 0.5;
    this.camera = null;
    this.mouseClient = null;
    this.enabled = false;

    this.state = createEmptyInput();
    this.onVoteKey = null;
    this.onCallVoteKey = null;
    this.onSpectatorClick = null;

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onMouseMove = this._handleMouseMove.bind(this);
    this._onMouseDown = this._handleMouseDown.bind(this);
    this._onMouseUp = this._handleMouseUp.bind(this);
    this._onContextMenu = (e) => { if (this.enabled) e.preventDefault(); };
    this._onBlur = () => {
      this.keys.clear();
      this.mouseDownLeft = false;
    };
  }

  attach() {
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    if (this.canvas) {
      this.canvas.addEventListener('mousemove', this._onMouseMove);
      this.canvas.addEventListener('mousedown', this._onMouseDown);
      window.addEventListener('mouseup', this._onMouseUp);
      this.canvas.addEventListener('contextmenu', this._onContextMenu);
    }
  }

  detach() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    if (this.canvas) {
      this.canvas.removeEventListener('mousemove', this._onMouseMove);
      this.canvas.removeEventListener('mousedown', this._onMouseDown);
      window.removeEventListener('mouseup', this._onMouseUp);
      this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    }
  }

  setKeybinds(kb) {
    this.keybinds = { ...DEFAULT_KEYBINDS, ...kb };
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (!this.enabled) {
      this.keys.clear();
      this.mouseDownLeft = false;
    }
  }

  _isTypingInInput(e) {
    const tag = e.target && e.target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  _handleKeyDown(e) {
    if (!this.enabled || this._isTypingInInput(e)) return;
    const code = e.code;
    const wasDown = this.keys.has(code);
    this.keys.add(code);

    if (code === this.keybinds.dash || code === this.keybinds.jump || code === this.keybinds.down) {
      e.preventDefault();
    }

    if (!wasDown) {
      if (code === this.keybinds.jump) this.state.jumpId++;
      if (code === this.keybinds.dash) this.state.dashId++;
      if (code === this.keybinds.pickup) this.state.pickupId++;
      if (code === this.keybinds.reload) this.state.reloadId++;
      if (code === this.keybinds.throwItem) this.state.throwId++;
      if (code === this.keybinds.callVote && this.onCallVoteKey) this.onCallVoteKey();
      if (code === this.keybinds.vote1 && this.onVoteKey) this.onVoteKey(0);
      if (code === this.keybinds.vote2 && this.onVoteKey) this.onVoteKey(1);
      if (code === this.keybinds.vote3 && this.onVoteKey) this.onVoteKey(2);
      if (code === this.keybinds.vote4 && this.onVoteKey) this.onVoteKey(3);
    }
  }

  _handleKeyUp(e) {
    this.keys.delete(e.code);
  }

  _updateMouseArenaPos(clientX, clientY) {
    if (!this.canvas) return;
    this.mouseClient = { x: clientX, y: clientY };
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    if (this.camera) {
      const world = this.camera.screenToWorld(clientX, clientY, rect);
      if (world) {
        this.mouseArenaX = world.x;
        this.mouseArenaY = world.y;
      }
      return;
    }
    // Account for aspect-preserving fit inside canvas
    const scale = Math.min(rect.width / ARENA_WIDTH, rect.height / ARENA_HEIGHT);
    const drawW = ARENA_WIDTH * scale;
    const drawH = ARENA_HEIGHT * scale;
    const offsetX = (rect.width - drawW) * 0.5;
    const offsetY = (rect.height - drawH) * 0.5;

    this.mouseArenaX = (clientX - rect.left - offsetX) / scale;
    this.mouseArenaY = (clientY - rect.top - offsetY) / scale;
  }

  _handleMouseMove(e) {
    this._updateMouseArenaPos(e.clientX, e.clientY);
  }

  _handleMouseDown(e) {
    if (!this.enabled) return;
    this._updateMouseArenaPos(e.clientX, e.clientY);
    if (e.button === 0) {
      this.mouseDownLeft = true;
      this.state.fireId++;
      if (this.onSpectatorClick) {
        this.onSpectatorClick(this.mouseArenaX, this.mouseArenaY);
      }
    } else if (e.button === 2) {
      this.state.grabId++;
    }
  }

  _handleMouseUp(e) {
    if (e.button === 0) {
      this.mouseDownLeft = false;
    }
  }

  sample(playerX, playerY) {
    // The world point under a stationary cursor changes when the camera moves.
    if (this.mouseClient) this._updateMouseArenaPos(this.mouseClient.x, this.mouseClient.y);
    const kb = this.keybinds;
    this.state.left = this.keys.has(kb.left);
    this.state.right = this.keys.has(kb.right);
    this.state.up = this.keys.has(kb.jump);
    this.state.down = this.keys.has(kb.down);
    this.state.fire = this.mouseDownLeft;
    this.state.aimX = this.mouseArenaX;
    this.state.aimY = this.mouseArenaY;
    if (Number.isFinite(playerX) && Number.isFinite(playerY)) {
      this.state.aimAngle = Math.atan2(this.mouseArenaY - playerY, this.mouseArenaX - playerX);
    }
    return { ...this.state };
  }
}
