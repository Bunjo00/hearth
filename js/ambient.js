// Ambient soundscapes (generated live with Web Audio, no files needed)
// and gentle animated scenes drawn on a canvas behind the page.

export const SOUNDS = [
  { id: 'off', label: 'Silence' }, { id: 'rain', label: 'Rain' }, { id: 'fire', label: 'Fireplace' },
  { id: 'ocean', label: 'Ocean waves' }, { id: 'forest', label: 'Forest' }, { id: 'night', label: 'Summer night' },
  { id: 'brown', label: 'Brown noise' },
];
export const SCENES = [
  { id: 'none', label: 'None' }, { id: 'rain', label: 'Rain' }, { id: 'snow', label: 'Snow' },
  { id: 'fireflies', label: 'Fireflies' }, { id: 'dust', label: 'Sunlit dust' }, { id: 'leaves', label: 'Falling leaves' },
];

class Sound {
  constructor() { this.ctx = null; this.nodes = []; this.timers = []; this.current = 'off'; this.vol = 0.5; }
  _init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
    const mk = (fn) => { const n = this.ctx.sampleRate * 4; const b = this.ctx.createBuffer(2, n, this.ctx.sampleRate); for (let c = 0; c < 2; c++) fn(b.getChannelData(c)); return b; };
    this.white = mk((d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
    this.pink = mk((d) => { let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; } });
    this.brown = mk((d) => { let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } });
  }
  _noise(buf, ...chain) {
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    let n = s; for (const c of chain) { n.connect(c); n = c; } n.connect(this.master);
    s.start(); this.nodes.push(s, ...chain); return s;
  }
  _filter(type, f, q = 0.7) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  _gain(v) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  _lfo(param, rate, depth, base) {
    const o = this.ctx.createOscillator(); o.frequency.value = rate; const g = this._gain(depth);
    o.connect(g).connect(param); param.value = base; o.start(); this.nodes.push(o, g);
  }
  _every(minMs, maxMs, fn) {
    const loop = () => { fn(); this.timers.push(setTimeout(loop, minMs + Math.random() * (maxMs - minMs))); };
    this.timers.push(setTimeout(loop, minMs));
  }
  _blip(freq, q, dur, vol) {
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(); s.buffer = this.white;
    const f = this._filter('bandpass', freq, q), g = this._gain(0);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 3, dur + 0.05);
  }
  _chirp() {
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this._gain(0);
    const f0 = 2500 + Math.random() * 2500; const notes = 2 + Math.floor(Math.random() * 4);
    for (let k = 0; k < notes; k++) {
      const s = t + k * 0.13;
      o.frequency.setValueAtTime(f0, s); o.frequency.exponentialRampToValueAtTime(f0 * (1.2 + Math.random() * 0.5), s + 0.08);
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.035, s + 0.02); g.gain.linearRampToValueAtTime(0, s + 0.1);
    }
    o.connect(g).connect(this.master); o.start(t); o.stop(t + notes * 0.13 + 0.1);
  }
  stopAll() {
    this.timers.forEach(clearTimeout); this.timers = [];
    this.nodes.forEach((n) => { try { n.stop?.(); } catch {} try { n.disconnect(); } catch {} }); this.nodes = [];
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.2); }
  /** Switch soundscape, fading the old one out first so changes are gentle. */
  play(id) {
    if (id === this.current && (this.nodes.length || id === 'off')) return;
    this.current = id;
    if (!this.ctx) { if (id === 'off') return; this._init(); }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    clearTimeout(this._swap);
    const had = this.nodes.length > 0;
    if (had) { const t = this.ctx.currentTime, g = this.master.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + 1); }
    this._swap = setTimeout(() => this._start(id), had ? 1050 : 0);
  }
  _start(id) {
    this.stopAll();
    if (id === 'off') return;
    this.master.gain.setValueAtTime(0, this.ctx.currentTime); this.master.gain.linearRampToValueAtTime(this.vol, this.ctx.currentTime + 1.5);
    if (id === 'rain') {
      this._noise(this.pink, this._filter('highpass', 500), this._filter('lowpass', 7000), this._gain(0.55));
      this._noise(this.brown, this._filter('lowpass', 300), this._gain(0.25));
      this._every(30, 160, () => this._blip(2500 + Math.random() * 4000, 6, 0.04, 0.05 + Math.random() * 0.08));
    } else if (id === 'fire') {
      this._noise(this.brown, this._filter('lowpass', 420), this._gain(0.9));
      const g = this._gain(0.08); this._noise(this.pink, this._filter('bandpass', 900, 0.5), g); this._lfo(g.gain, 0.3, 0.04, 0.08);
      this._every(60, 600, () => this._blip(1800 + Math.random() * 3500, 3, 0.02 + Math.random() * 0.05, 0.15 + Math.random() * 0.35));
    } else if (id === 'ocean') {
      const g = this._gain(0.4); const f = this._filter('lowpass', 700);
      this._noise(this.pink, f, g); this._lfo(g.gain, 0.09, 0.35, 0.4); this._lfo(f.frequency, 0.09, 450, 800);
      this._noise(this.brown, this._filter('lowpass', 200), this._gain(0.3));
    } else if (id === 'forest') {
      const f = this._filter('bandpass', 500, 0.4); const g = this._gain(0.3);
      this._noise(this.pink, f, g); this._lfo(f.frequency, 0.05, 250, 500); this._lfo(g.gain, 0.07, 0.15, 0.3);
      this._every(1500, 6000, () => this._chirp());
    } else if (id === 'night') {
      this._noise(this.brown, this._filter('lowpass', 250), this._gain(0.35));
      const o = this.ctx.createOscillator(); o.frequency.value = 4400; const g = this._gain(0);
      const am = this.ctx.createOscillator(); am.frequency.value = 28; const amg = this._gain(0.012);
      am.connect(amg).connect(g.gain); o.connect(g).connect(this.master); o.start(); am.start(); this.nodes.push(o, g, am, amg);
      const env = this._gain(1); g.disconnect(); g.connect(env).connect(this.master); this.nodes.push(env);
      this._lfo(env.gain, 0.6, 1, 0.4);
      this._every(4000, 12000, () => this._chirp());
    } else if (id === 'brown') {
      this._noise(this.brown, this._filter('lowpass', 900), this._gain(0.9));
    }
  }
}
export const sound = new Sound();

// ---------------- visual scene ----------------
export class Scene {
  constructor(canvas) { this.c = canvas; this.ctx = canvas.getContext('2d'); this.kind = 'none'; this.parts = []; this._loop = this._loop.bind(this); }
  /** Change scene; with fade=true the old one dissolves into the new one. */
  set(kind, fade = false) {
    if (fade && kind !== this.kind) {
      clearTimeout(this._ft);
      this.c.style.transition = 'opacity .9s'; this.c.style.opacity = '0';
      this._ft = setTimeout(() => { this.set(kind); requestAnimationFrame(() => (this.c.style.opacity = '')); }, 900);
      return;
    }
    this.kind = kind; cancelAnimationFrame(this.raf); this.parts = [];
    this.c.style.display = kind === 'none' ? 'none' : 'block';
    if (kind === 'none') return;
    this._size();
    const N = { rain: 110, snow: 90, fireflies: 28, dust: 50, leaves: 16 }[kind] || 40;
    for (let i = 0; i < N; i++) this.parts.push(this._spawn(true));
    this.last = performance.now(); this.raf = requestAnimationFrame(this._loop);
  }
  _size() { const r = this.c.getBoundingClientRect(); const d = Math.min(devicePixelRatio, 2); this.c.width = r.width * d; this.c.height = r.height * d; this.ctx.setTransform(d, 0, 0, d, 0, 0); this.w = r.width; this.h = r.height; }
  _spawn(init) {
    const w = this.w, h = this.h, R = Math.random;
    switch (this.kind) {
      case 'rain': return { x: R() * w * 1.2, y: init ? R() * h : -20, v: 550 + R() * 400, l: 10 + R() * 18, a: 0.15 + R() * 0.25 };
      case 'snow': return { x: R() * w, y: init ? R() * h : -10, v: 18 + R() * 40, r: 1 + R() * 2.6, ph: R() * 6, a: 0.4 + R() * 0.5 };
      case 'fireflies': return { x: R() * w, y: R() * h, vx: (R() - 0.5) * 20, vy: (R() - 0.5) * 20, ph: R() * 6, r: 1.5 + R() * 2 };
      case 'dust': return { x: R() * w, y: R() * h, vx: (R() - 0.5) * 6, vy: -2 - R() * 6, r: 0.6 + R() * 1.6, ph: R() * 6 };
      case 'leaves': return { x: R() * w, y: init ? R() * h : -30, v: 25 + R() * 35, s: 6 + R() * 8, rot: R() * 6, vr: (R() - 0.5) * 2, ph: R() * 6, hue: 20 + R() * 30 };
    }
  }
  _loop(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t;
    if (this.c.clientWidth !== this.w) this._size();
    const g = this.ctx; g.clearRect(0, 0, this.w, this.h);
    const ink = getComputedStyle(this.c).color;
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      switch (this.kind) {
        case 'rain':
          p.y += p.v * dt; p.x -= p.v * dt * 0.12;
          g.strokeStyle = ink; g.globalAlpha = p.a; g.lineWidth = 1; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + p.l * 0.12, p.y - p.l); g.stroke();
          if (p.y > this.h + 20) this.parts[i] = this._spawn(false); break;
        case 'snow':
          p.y += p.v * dt; p.ph += dt; p.x += Math.sin(p.ph) * 12 * dt;
          g.fillStyle = ink; g.globalAlpha = p.a; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
          if (p.y > this.h + 10) this.parts[i] = this._spawn(false); break;
        case 'fireflies': {
          p.ph += dt * 1.3; p.vx += (Math.random() - 0.5) * 30 * dt; p.vy += (Math.random() - 0.5) * 30 * dt; p.vx *= 0.99; p.vy *= 0.99;
          p.x = (p.x + p.vx * dt + this.w) % this.w; p.y = (p.y + p.vy * dt + this.h) % this.h;
          const a = 0.25 + 0.75 * Math.max(0, Math.sin(p.ph));
          const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 6); grd.addColorStop(0, `rgba(255,226,140,${a})`); grd.addColorStop(1, 'rgba(255,226,140,0)');
          g.globalAlpha = 1; g.fillStyle = grd; g.beginPath(); g.arc(p.x, p.y, p.r * 6, 0, 7); g.fill(); break;
        }
        case 'dust':
          p.ph += dt; p.x += (p.vx + Math.sin(p.ph) * 3) * dt; p.y += p.vy * dt;
          if (p.y < -5) { p.y = this.h + 5; p.x = Math.random() * this.w; }
          g.fillStyle = 'rgba(255,236,190,1)'; g.globalAlpha = 0.25 + 0.3 * Math.abs(Math.sin(p.ph)); g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill(); break;
        case 'leaves':
          p.y += p.v * dt; p.ph += dt * 1.5; p.x += Math.sin(p.ph) * 30 * dt; p.rot += p.vr * dt;
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, Math.abs(Math.cos(p.ph)) * 0.7 + 0.3);
          g.globalAlpha = 0.55; g.fillStyle = `hsl(${p.hue},55%,48%)`; g.beginPath(); g.ellipse(0, 0, p.s, p.s * 0.5, 0, 0, 7); g.fill(); g.restore();
          if (p.y > this.h + 30) this.parts[i] = this._spawn(false); break;
      }
    }
    g.globalAlpha = 1;
    this.raf = document.hidden ? setTimeout(() => (this.raf = requestAnimationFrame(this._loop)), 500) : requestAnimationFrame(this._loop);
  }
  stop() { cancelAnimationFrame(this.raf); clearTimeout(this.raf); }
}
