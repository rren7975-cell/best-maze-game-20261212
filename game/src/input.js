// Keyboard and mouse input. Translates raw events into game intentions:
// movement axes for the simulation, discrete actions via callback, hover
// tiles for path preview, clicks for auto-walk and overlay buttons.

export class Input {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks; // { onAction(name), onHover(tile), onClick(x, y, tile) }
    this.keys = new Set();
    this.mouse = { x: -1, y: -1, inside: false };
    this.tileFromPoint = hooks.tileFromPoint;

    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - rect.left;
      this.mouse.y = e.clientY - rect.top;
      this.mouse.inside = true;
      this.hooks.onHover(this.tileFromPoint(this.mouse.x, this.mouse.y));
    });
    canvas.addEventListener('mouseleave', () => {
      this.mouse.inside = false;
      this.hooks.onHover(null);
    });
    canvas.addEventListener('mousedown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      this.hooks.onClick(x, y, this.tileFromPoint(x, y));
    });
    // Touch: tap = click-to-walk (desktop-first, but harmless to support).
    canvas.addEventListener('touchstart', (e) => {
      const touch = e.changedTouches[0];
      const rect = canvas.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;
      this.hooks.onClick(x, y, this.tileFromPoint(x, y));
      e.preventDefault();
    }, { passive: false });
  }

  keyDown(e) {
    const movement = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
    if (movement.includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);
    const action = {
      KeyH: 'hint',
      KeyP: 'pause',
      Escape: 'pause',
      KeyR: 'restart',
      KeyN: 'new-seed',
      KeyM: 'mute',
      Enter: 'confirm',
      Space: 'confirm',
    }[e.code];
    if (action) this.hooks.onAction(action);
    if (e.key === '?' || e.code === 'Slash') this.hooks.onAction('help');
  }

  // Current movement intention, polled each frame by the game loop.
  axes() {
    const k = this.keys;
    const x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0)
      - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const y = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0)
      - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    return {
      axisX: x,
      axisY: y,
      sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
    };
  }
}
