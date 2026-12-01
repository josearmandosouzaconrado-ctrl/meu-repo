// Teclado + mouse (pointer lock ou arrastar) + controles de toque (joystick virtual).
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();      // teclas apertadas neste frame
    this.look = { x: 0, y: 0 };
    this.wheel = 0;
    this.joy = { x: 0, y: 0, active: false };
    this.touchRun = false; this.touchJump = false;
    this.lastLook = 0;
    this.isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.dragging = false;

    addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousedown', (e) => {
      if (this.isTouch) return;
      if (document.pointerLockElement !== canvas) {
        try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_) { /* iframe sem permissão */ }
      }
      this.dragging = true;
    });
    addEventListener('mouseup', () => { this.dragging = false; });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas || this.dragging) {
        this.look.x += e.movementX; this.look.y += e.movementY; this.lastLook = performance.now();
      }
    });
    canvas.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });

    this.setupTouch();
  }

  setupTouch() {
    const joy = document.getElementById('joy'), knob = document.getElementById('joyKnob');
    let joyId = null, lookId = null, lx = 0, ly = 0;
    const joyMove = (t) => {
      const r = joy.getBoundingClientRect();
      let dx = (t.clientX - (r.left + r.width / 2)) / (r.width / 2), dy = (t.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
      this.joy.x = dx; this.joy.y = -dy;
      knob.style.transform = `translate(${dx * 39}px, ${dy * 39}px)`;
    };
    const btn = (id, down, up) => {
      const el = document.getElementById(id);
      el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('on'); down(); }, { passive: false });
      el.addEventListener('touchend', (e) => { e.preventDefault(); el.classList.remove('on'); up && up(); }, { passive: false });
    };
    btn('bJump', () => { this.touchJump = true; this.pressed.add('Space'); }, () => { this.touchJump = false; });
    btn('bRun', () => { this.touchRun = true; }, () => { this.touchRun = false; });
    btn('bCar', () => this.pressed.add('KeyE'));
    btn('bTime', () => this.pressed.add('KeyT'));

    const touchLayer = document.getElementById('touch');
    touchLayer.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        const jr = joy.getBoundingClientRect();
        const nearJoy = t.clientX < innerWidth * 0.45 && t.clientY > innerHeight * 0.4;
        if (joyId === null && (nearJoy || (t.clientX >= jr.left && t.clientX <= jr.right && t.clientY >= jr.top && t.clientY <= jr.bottom))) {
          joyId = t.identifier; this.joy.active = true; joyMove(t);
        } else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    touchLayer.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) joyMove(t);
        else if (t.identifier === lookId) {
          this.look.x += (t.clientX - lx) * 1.6; this.look.y += (t.clientY - ly) * 1.6; lx = t.clientX; ly = t.clientY;
          this.lastLook = performance.now();
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) { joyId = null; this.joy.x = this.joy.y = 0; this.joy.active = false; knob.style.transform = ''; }
        if (t.identifier === lookId) lookId = null;
      }
    };
    touchLayer.addEventListener('touchend', end); touchLayer.addEventListener('touchcancel', end);
  }

  axis() {
    const k = this.keys;
    let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    if (this.joy.active) { x = this.joy.x; y = this.joy.y; }
    return { x, y };
  }
  get run() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchRun || (this.joy.active && Math.hypot(this.joy.x, this.joy.y) > 0.92); }
  get jumpHeld() { return this.keys.has('Space') || this.touchJump; }
  consume(code) { const h = this.pressed.has(code); this.pressed.delete(code); return h; }
  endFrame() { this.pressed.clear(); this.look.x = this.look.y = 0; this.wheel = 0; }
}
