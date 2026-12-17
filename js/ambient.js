// Ambient soundscapes (generated live with Web Audio, no files needed)
// and gentle animated scenes drawn on a canvas behind the page.

export const SOUNDS = [
  { id: 'off', label: 'Silence', group: 'Nature' },
  { id: 'rain', label: '🌧 Rain', group: 'Nature' }, { id: 'storm', label: '⛈ Thunderstorm', group: 'Nature' },
  { id: 'wind', label: '🌬 Howling wind', group: 'Nature' }, { id: 'fire', label: '🔥 Fireplace', group: 'Nature' },
  { id: 'ocean', label: '🌊 Ocean waves', group: 'Nature' }, { id: 'forest', label: '🌲 Forest birds', group: 'Nature' },
  { id: 'night', label: '🌙 Summer night', group: 'Nature' }, { id: 'cave', label: '💧 Dripping cave', group: 'Nature' },
  { id: 'cheerful', label: '☀️ Cheerful', group: 'Moods' }, { id: 'melancholy', label: '🥀 Melancholy', group: 'Moods' },
  { id: 'eerie', label: '👻 Eerie', group: 'Moods' }, { id: 'suspense', label: '💓 Suspense', group: 'Moods' },
  { id: 'romance', label: '💗 Romance', group: 'Moods' }, { id: 'magic', label: '✨ Magic', group: 'Moods' },
  { id: 'adventure', label: '⚔️ Adventure', group: 'Moods' },
  { id: 'cafe', label: '☕ Busy café', group: 'Places' }, { id: 'library', label: '🕰 Quiet library', group: 'Places' },
  { id: 'train', label: '🚂 Train journey', group: 'Places' }, { id: 'noir', label: '🎷 Noir city night', group: 'Places' },
  { id: 'tavern', label: '🍺 Tavern', group: 'Places' }, { id: 'palace', label: '👑 Palace ballroom', group: 'Places' },
  { id: 'zen', label: '🪷 Temple calm', group: 'Places' },
  { id: 'brown', label: 'Brown noise', group: 'Places' },
  { id: 'desert', label: '🏜 Desert wind', group: 'Nature' }, { id: 'river', label: '🏞 River', group: 'Nature' },
  { id: 'underwater', label: '🫧 Underwater', group: 'Nature' }, { id: 'jungle', label: '🦜 Jungle', group: 'Nature' },
  { id: 'mystery', label: '🔍 Mystery', group: 'Moods' }, { id: 'whimsy', label: '🧸 Whimsical', group: 'Moods' },
  { id: 'space', label: '🚀 Deep space', group: 'Worlds' }, { id: 'cyber', label: '🌆 Cyberpunk', group: 'Worlds' },
  { id: 'dystopia', label: '🏚 Wasteland', group: 'Worlds' }, { id: 'western', label: '🤠 Wild West', group: 'Worlds' },
];
export const SCENES = [
  { id: 'none', label: 'None' }, { id: 'rain', label: 'Rain' }, { id: 'snow', label: 'Snow' },
  { id: 'fireflies', label: 'Fireflies' }, { id: 'dust', label: 'Sunlit dust' }, { id: 'leaves', label: 'Falling leaves' },
  { id: 'fog', label: 'Drifting fog' }, { id: 'sparkles', label: 'Sparkles' }, { id: 'petals', label: 'Petals' }, { id: 'embers', label: 'Rising embers' },
  { id: 'stars', label: 'Starfield' }, { id: 'bubbles', label: 'Bubbles' }, { id: 'sand', label: 'Blowing sand' }, { id: 'code', label: 'Digital rain' }, { id: 'ash', label: 'Falling ash' },
];

// loudness balance so every soundscape sits at a similar, gentle level
const LEVEL = { desert: 4.2, western: 5, river: 1.15, underwater: 0.65, jungle: 3.6, space: 0.5, cyber: 1.1, dystopia: 1.3, train: 0.6, noir: 2.8, tavern: 1, palace: 2.5, zen: 1.8, mystery: 1.8, whimsy: 4, cheerful: 2.6, melancholy: 2.8, eerie: 2.3, romance: 1.9, magic: 1.9, wind: 1.4, forest: 1.5, night: 1.25, cave: 1.2, adventure: 0.6, suspense: 0.65, fire: 0.75, brown: 0.7, storm: 0.85 };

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
    // a soft hall reverb shared by the musical moods
    const len = Math.floor(this.ctx.sampleRate * 3.4), ir = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8); }
    this.verb = this.ctx.createConvolver(); this.verb.buffer = ir; this.verb.connect(this.master);
  }
  // ---- instruments (all synthesized) ----
  /** One note. partials = [[ratio, amp], ...] lets the same helper make bells, plucks and piano-ish tones. */
  _note(freq, { t = 0, dur = 1.6, type = 'sine', gain = 0.07, attack = 0.008, wet = 0.45, partials = [[1, 1]], bend = 0 } = {}) {
    const c = this.ctx, t0 = c.currentTime + t;
    const g = c.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const dry = c.createGain(); dry.gain.value = 1 - wet * 0.5; const w = c.createGain(); w.gain.value = wet;
    g.connect(dry).connect(this.master); g.connect(w).connect(this.verb);
    for (const [m, a] of partials) {
      const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq * m, t0);
      if (bend) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * m * bend), t0 + dur);
      const og = c.createGain(); og.gain.value = a; o.connect(og).connect(g); o.start(t0); o.stop(t0 + dur + 0.05);
    }
  }
  _bell(f, o = {}) { this._note(f, { dur: 4, wet: 0.7, partials: [[1, 1], [2.76, 0.45], [5.4, 0.22], [8.93, 0.1]], ...o }); }
  _piano(f, o = {}) { this._note(f, { dur: 3.2, attack: 0.004, wet: 0.5, partials: [[1, 1], [2, 0.38], [3, 0.16], [4, 0.08], [5, 0.04]], ...o }); }
  _musicBox(f, o = {}) { this._note(f, { dur: 1.4, attack: 0.002, wet: 0.45, gain: 0.05, partials: [[1, 1], [4, 0.25], [6.2, 0.08]], ...o }); }
  _thump(t = 0, f0 = 90, f1 = 42, dur = 0.35, gain = 0.5) {
    const c = this.ctx, t0 = c.currentTime + t, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  /** Long sustained chord that can glide from chord to chord. */
  _pad(chords, { every = 8000, gain = 0.03, type = 'triangle', cutoff = 1400, wet = 0.5 } = {}) {
    const c = this.ctx, g = this._gain(0), f = this._filter('lowpass', cutoff), w = this._gain(wet);
    f.connect(g); g.connect(this.master); g.connect(w); w.connect(this.verb);
    g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(gain, c.currentTime + 4);
    const voices = chords[0].map((fr) => [-7, 7].map((det) => { const o = c.createOscillator(); o.type = type; o.frequency.value = fr; o.detune.value = det; o.connect(f); o.start(); this.nodes.push(o); return o; }));
    this.nodes.push(g, f, w); this._lfo(f.frequency, 0.05, cutoff * 0.3, cutoff);
    let k = 0;
    if (chords.length > 1) this._every(every, every, () => { k = (k + 1) % chords.length; chords[k].forEach((fr, i) => voices[i]?.forEach((o) => o.frequency.setTargetAtTime(fr, c.currentTime, 1.2))); });
  }
  _wind(strength = 1) {
    const f = this._filter('bandpass', 500, 4), g = this._gain(0.25 * strength);
    this._noise(this.pink, f, g); this._lfo(f.frequency, 0.07, 320, 560); this._lfo(g.gain, 0.11, 0.18 * strength, 0.25 * strength);
    const f2 = this._filter('bandpass', 900, 9), g2 = this._gain(0.06 * strength);
    this._noise(this.white, f2, g2); this._lfo(f2.frequency, 0.045, 500, 950);
  }
  _thunder() {
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(); s.buffer = this.brown;
    const f = this._filter('lowpass', 160 + Math.random() * 120), g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9 + Math.random() * 0.6, t + 0.15 + Math.random() * 0.4); g.gain.exponentialRampToValueAtTime(0.001, t + 3.5 + Math.random() * 2);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 2, 6);
  }
  _creak() {
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), f = this._filter('bandpass', 700, 6), g = c.createGain();
    o.type = 'sawtooth'; const f0 = 90 + Math.random() * 80;
    o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (1.3 + Math.random() * 0.6), t + 0.9); o.frequency.linearRampToValueAtTime(f0 * 0.9, t + 1.6);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.2); g.gain.linearRampToValueAtTime(0.03, t + 1.1); g.gain.linearRampToValueAtTime(0, t + 1.7);
    const w = this._gain(0.6); o.connect(f).connect(g); g.connect(this.master); g.connect(w).connect(this.verb); o.start(t); o.stop(t + 1.8);
  }
  _pluck(f, o = {}) { this._note(f, { dur: 1.2, attack: 0.003, wet: 0.4, gain: 0.045, partials: [[1, 1], [2, 0.5], [3, 0.3], [4, 0.15], [6, 0.06]], ...o }); }
  _chatter(n = 4, vol = 0.12) {
    for (let v = 0; v < n; v++) { const f = this._filter('bandpass', 350 + v * 220, 2.5), g = this._gain(vol); this._noise(this.pink, f, g); this._lfo(g.gain, 0.3 + Math.random() * 0.9, vol * 0.8, vol); this._lfo(f.frequency, 0.4 + Math.random(), 80, 350 + v * 220); }
  }
  _drone(freqs, { type = 'sawtooth', cutoff = 300, gain = 0.05 } = {}) {
    const g = this._gain(0), f = this._filter('lowpass', cutoff);
    freqs.forEach((fr) => { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = fr; o.detune.value = (Math.random() - 0.5) * 12; o.connect(f); o.start(); this.nodes.push(o); });
    f.connect(g); g.connect(this.master); this.nodes.push(f, g); g.gain.linearRampToValueAtTime(gain, this.ctx.currentTime + 4);
    this._lfo(f.frequency, 0.03, cutoff * 0.4, cutoff); return g;
  }
  _walk(scale, state, lo = 0) { state.i = Math.max(lo, Math.min(scale.length - 1, state.i + [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)])); return scale[state.i]; }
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
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v * (LEVEL[this.current] || 1), this.ctx.currentTime, 0.2); }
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
    this.master.gain.setValueAtTime(0, this.ctx.currentTime); this.master.gain.linearRampToValueAtTime(this.vol * (LEVEL[id] || 1), this.ctx.currentTime + 1.5);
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
    } else if (id === 'storm') {
      this._noise(this.pink, this._filter('highpass', 400), this._filter('lowpass', 6000), this._gain(0.7));
      this._noise(this.brown, this._filter('lowpass', 220), this._gain(0.45));
      this._wind(0.8);
      this._every(40, 120, () => this._blip(2500 + Math.random() * 4000, 6, 0.04, 0.06 + Math.random() * 0.08));
      setTimeout(() => this.current === 'storm' && this._thunder(), 2500);
      this._every(12000, 32000, () => this._thunder());
    } else if (id === 'wind') {
      this._wind(1.2);
      this._noise(this.brown, this._filter('lowpass', 180), this._gain(0.3));
    } else if (id === 'cave') {
      this._noise(this.brown, this._filter('lowpass', 140), this._gain(0.4));
      this._wind(0.35);
      this._every(500, 2600, () => this._note(900 + Math.random() * 1600, { dur: 0.5, gain: 0.05 + Math.random() * 0.05, wet: 0.95, bend: 0.55, attack: 0.002 }));
    } else if (id === 'cheerful') {
      // a music box wandering a major pentatonic tune, warm chords, the odd bird
      const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98], st = { i: 3 };
      this._pad([[261.63, 329.63, 392], [220, 261.63, 329.63], [174.61, 220, 261.63], [196, 246.94, 293.66]], { gain: 0.022, every: 6000, cutoff: 1500 });
      this._every(260, 620, () => { if (Math.random() < 0.85) this._musicBox(this._walk(scale, st)); });
      this._every(5000, 12000, () => this._chirp());
    } else if (id === 'melancholy') {
      // slow, unhurried minor piano under soft rain
      const chords = [[220, 261.63, 329.63, 440], [174.61, 220, 261.63, 349.23], [261.63, 329.63, 392, 523.25], [196, 246.94, 293.66, 392]];
      let k = 0;
      this._noise(this.pink, this._filter('highpass', 600), this._filter('lowpass', 4000), this._gain(0.12));
      const play = () => { const ch = chords[k++ % chords.length]; this._piano(ch[0] / 2, { gain: 0.05 }); [1, 2, 3].forEach((n, j) => this._piano(ch[n], { t: 0.7 + j * (0.55 + Math.random() * 0.4), gain: 0.04 })); };
      play(); this._every(4200, 5600, play);
    } else if (id === 'eerie') {
      // dissonant drone, a howling draught, distant bells and creaking boards
      const g = this._gain(0.0), f = this._filter('lowpass', 320);
      [55, 58.27, 82.41].forEach((fr) => { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start(); this.nodes.push(o); });
      f.connect(g); g.connect(this.master); this.nodes.push(f, g); g.gain.linearRampToValueAtTime(0.06, this.ctx.currentTime + 4);
      this._lfo(f.frequency, 0.04, 160, 320);
      this._wind(0.6);
      this._every(6000, 14000, () => { const b = [311.13, 329.63, 466.16, 493.88][Math.floor(Math.random() * 4)]; this._bell(b, { gain: 0.035, dur: 6 }); if (Math.random() < 0.5) this._bell(b * 1.414, { t: 0.08, gain: 0.02, dur: 6 }); });
      this._every(8000, 20000, () => this._creak());
    } else if (id === 'suspense') {
      // a heartbeat, a low rumble, a clock, and a slowly rising tone
      this._noise(this.brown, this._filter('lowpass', 110), this._gain(0.55));
      this._every(950, 950, () => { this._thump(0, 70, 38, 0.22, 0.55); this._thump(0.24, 62, 36, 0.2, 0.35); });
      this._every(1000, 1000, () => this._blip(this._tick = this._tick === 3200 ? 2600 : 3200, 12, 0.025, 0.06));
      this._every(14000, 22000, () => this._note(196, { dur: 7, attack: 6, gain: 0.03, type: 'sawtooth', wet: 0.6, bend: 1.5, partials: [[1, 0.4], [1.5, 0.25]] }));
    } else if (id === 'romance') {
      const chords = [[261.63, 329.63, 392, 493.88], [220, 261.63, 329.63, 392], [174.61, 220, 261.63, 329.63], [196, 246.94, 293.66, 349.23]];
      this._pad(chords, { gain: 0.03, every: 7000, cutoff: 1300 });
      let k = 0; this._every(1800, 3200, () => { const ch = chords[Math.floor(k++ / 3) % chords.length]; this._piano(ch[Math.floor(Math.random() * 4)] * 2, { gain: 0.03 }); });
    } else if (id === 'magic') {
      const scale = [587.33, 659.25, 739.99, 880, 987.77, 1174.66, 1318.51, 1479.98, 1760, 1975.53];
      this._pad([[146.83, 220, 293.66, 329.63], [130.81, 196, 293.66, 329.63], [164.81, 246.94, 293.66, 369.99]], { gain: 0.028, every: 9000, type: 'sine', cutoff: 2000 });
      this._every(200, 900, () => { const f = scale[Math.floor(Math.random() * scale.length)]; this._bell(f, { gain: 0.025 + Math.random() * 0.02, dur: 3.5 }); });
      this._every(3000, 7000, () => { for (let i = 0; i < 6; i++) this._bell(scale[scale.length - 1 - i], { t: i * 0.07, gain: 0.012, dur: 2.5 }); });
    } else if (id === 'adventure') {
      // taiko-like drums, a low drone in fifths and a distant horn
      this._pad([[73.42, 110, 146.83]], { gain: 0.04, type: 'sawtooth', cutoff: 500 });
      const pat = [1, 0, 0.5, 0, 1, 0.6, 0, 0.4]; let step = 0;
      this._every(300, 300, () => { const v = pat[step++ % pat.length]; if (v) this._thump(0, 110, 48, 0.5, 0.5 * v); });
      this._every(9000, 16000, () => { [146.83, 220].forEach((f, i) => this._note(f, { t: i * 1.6, dur: 3, attack: 0.6, gain: 0.025, type: 'sawtooth', wet: 0.7, partials: [[1, 1], [2, 0.3]] })); });
    } else if (id === 'cafe') {
      // many murmuring voices, cups and spoons, a soft room
      this._noise(this.brown, this._filter('lowpass', 400), this._gain(0.35));
      for (let v = 0; v < 4; v++) { const f = this._filter('bandpass', 350 + v * 220, 2.5), g = this._gain(0.12); this._noise(this.pink, f, g); this._lfo(g.gain, 0.3 + Math.random() * 0.9, 0.1, 0.1); this._lfo(f.frequency, 0.4 + Math.random(), 80, 350 + v * 220); }
      this._every(1500, 5000, () => { const f = 2200 + Math.random() * 2400; this._note(f, { dur: 0.35, gain: 0.025, partials: [[1, 1], [2.7, 0.4]], wet: 0.3 }); if (Math.random() < 0.4) this._note(f * 1.1, { t: 0.09, dur: 0.3, gain: 0.018, wet: 0.3 }); });
    } else if (id === 'desert') {
      this._wind(1);
      const f = this._filter('bandpass', 3500, 1.2), g = this._gain(0.06); this._noise(this.white, f, g); this._lfo(g.gain, 0.09, 0.05, 0.06);
    } else if (id === 'western') {
      this._wind(0.55);
      const sc = [164.81, 196, 220, 246.94, 293.66, 329.63, 392], st = { i: 3 };
      this._every(2600, 5200, () => { let t = 0; for (let k = 0, n = 2 + Math.floor(Math.random() * 4); k < n; k++) { this._pluck(this._walk(sc, st), { t, bend: 0.995, wet: 0.6 }); t += 0.28 + Math.random() * 0.3; } });
      this._every(9000, 15000, () => this._pluck(82.41, { dur: 2.5, gain: 0.06 }));
    } else if (id === 'river') {
      const f = this._filter('bandpass', 1100, 0.5), g = this._gain(0.4); this._noise(this.pink, f, g); this._lfo(f.frequency, 0.13, 300, 1100);
      this._noise(this.brown, this._filter('lowpass', 260), this._gain(0.3));
      this._every(40, 180, () => this._note(500 + Math.random() * 900, { dur: 0.08, attack: 0.004, gain: 0.02 + Math.random() * 0.03, wet: 0.2, bend: 1.6 }));
      this._every(4000, 10000, () => this._chirp());
    } else if (id === 'underwater') {
      const g = this._gain(0.6), f = this._filter('lowpass', 180); this._noise(this.brown, f, g); this._lfo(g.gain, 0.08, 0.25, 0.6);
      this._every(700, 3000, () => { for (let k = 0, n = 1 + Math.floor(Math.random() * 5); k < n; k++) this._note(300 + Math.random() * 500, { t: k * 0.09, dur: 0.12, attack: 0.005, gain: 0.03, wet: 0.5, bend: 2.2 }); });
      this._every(15000, 30000, () => this._note(260 + Math.random() * 120, { dur: 4.5, attack: 1.2, gain: 0.03, wet: 0.95, bend: 0.6, partials: [[1, 1], [2, 0.2]] }));
    } else if (id === 'jungle') {
      this._noise(this.pink, this._filter('bandpass', 600, 0.5), this._gain(0.2));
      const o = this.ctx.createOscillator(); o.frequency.value = 5200; const g = this._gain(0); const am = this.ctx.createOscillator(); am.frequency.value = 45; const amg = this._gain(0.01);
      am.connect(amg).connect(g.gain); o.connect(g).connect(this.master); o.start(); am.start(); this.nodes.push(o, g, am, amg);
      this._every(600, 2200, () => this._chirp());
      this._every(1500, 4000, () => { const f0 = 90 + Math.random() * 60; for (let k = 0; k < 2; k++) this._note(f0, { t: k * 0.18, dur: 0.14, type: 'sawtooth', gain: 0.03, wet: 0.3, partials: [[1, 1]], attack: 0.01 }); });
    } else if (id === 'space') {
      this._drone([55, 82.41, 110.5], { type: 'sine', cutoff: 400, gain: 0.08 });
      this._noise(this.brown, this._filter('lowpass', 120), this._gain(0.35));
      this._pad([[220, 329.63, 493.88], [196, 293.66, 440], [207.65, 311.13, 466.16]], { gain: 0.018, every: 11000, type: 'sine', cutoff: 1200, wet: 0.8 });
      this._every(5000, 11000, () => { const f = 1200 + Math.random() * 1800; for (let k = 0; k < 3; k++) this._note(f * (1 + k * 0.25), { t: k * 0.09, dur: 0.25, gain: 0.012, wet: 0.9 }); });
    } else if (id === 'cyber') {
      this._noise(this.brown, this._filter('lowpass', 200), this._gain(0.3));
      this._pad([[110, 130.81, 164.81], [98, 116.54, 146.83], [87.31, 110, 130.81], [98, 123.47, 146.83]], { gain: 0.025, every: 4800, type: 'sawtooth', cutoff: 700 });
      const arp = [[220, 261.63, 329.63, 440], [196, 233.08, 293.66, 392], [174.61, 220, 261.63, 349.23], [196, 246.94, 293.66, 392]]; let s = 0;
      this._every(150, 150, () => { const ch = arp[Math.floor(s / 32) % 4]; const f = ch[[0, 2, 1, 3, 2, 1, 3, 2][s++ % 8]] * 2; this._note(f, { dur: 0.18, type: 'square', gain: 0.012, wet: 0.35, attack: 0.002 }); });
      this._every(8000, 16000, () => this._creak());
    } else if (id === 'dystopia') {
      this._wind(0.9);
      this._drone([41.2, 43.65, 61.74], { cutoff: 220, gain: 0.05 });
      this._every(9000, 20000, () => this._bell(98 + Math.random() * 40, { gain: 0.035, dur: 7, partials: [[1, 1], [2.31, 0.6], [3.97, 0.3]] }));
      this._every(3000, 9000, () => { for (let k = 0, n = Math.floor(Math.random() * 4); k < n; k++) setTimeout(() => this._blip(4000, 2, 0.01, 0.08), Math.random() * 600); });
    } else if (id === 'train') {
      this._noise(this.brown, this._filter('lowpass', 160), this._gain(0.7));
      this._noise(this.pink, this._filter('bandpass', 800, 0.8), this._gain(0.06));
      this._every(1150, 1150, () => { [0, 0.16, 0.58, 0.74].forEach((t, k) => { this._thump(t, 140, 60, 0.12, k % 2 ? 0.3 : 0.4); setTimeout(() => this._blip(1800, 3, 0.05, 0.08), t * 1000); }); });
      this._every(25000, 50000, () => [440, 554.37].forEach((f) => this._note(f, { dur: 2.2, attack: 0.15, type: 'sawtooth', gain: 0.012, wet: 0.7, partials: [[1, 1], [1.5, 0.5]] })));
    } else if (id === 'noir') {
      this._noise(this.pink, this._filter('highpass', 600), this._filter('lowpass', 5000), this._gain(0.18));
      const chords = [[146.83, 174.61, 220, 261.63], [196, 246.94, 293.66, 349.23], [130.81, 164.81, 196, 246.94], [220, 261.63, 329.63, 392]];
      const bass = [73.42, 82.41, 87.31, 98, 110, 98, 87.31, 82.41]; let k = 0, b = 0;
      this._every(4800, 4800, () => { const ch = chords[k++ % 4]; ch.forEach((f, j) => this._piano(f, { t: j * 0.03, gain: 0.03 })); });
      this._every(1200, 1200, () => this._note(bass[b++ % bass.length], { dur: 1.1, type: 'triangle', gain: 0.07, wet: 0.2, attack: 0.01 }));
      this._every(2400, 2400, () => this._blip(6000, 0.8, 0.12, 0.025));
    } else if (id === 'tavern') {
      this._noise(this.brown, this._filter('lowpass', 380), this._gain(0.4));
      this._chatter(4, 0.1);
      this._every(80, 700, () => this._blip(1800 + Math.random() * 3500, 3, 0.02 + Math.random() * 0.04, 0.08 + Math.random() * 0.15));
      const sc = [293.66, 329.63, 349.23, 392, 440, 493.88, 523.25, 587.33], st = { i: 4 };
      this._every(320, 320, () => { if (Math.random() < 0.7) this._pluck(this._walk(sc, st), { gain: 0.03 }); });
    } else if (id === 'palace') {
      this._chatter(3, 0.05);
      const prog = [[293.66, 369.99, 440], [220, 277.18, 329.63], [246.94, 293.66, 369.99], [196, 246.94, 293.66]]; let s = 0;
      this._every(190, 190, () => { const ch = prog[Math.floor(s / 16) % 4]; const f = ch[[0, 1, 2, 1][s % 4]] * (s % 8 < 4 ? 1 : 2); s++; this._note(f, { dur: 0.9, attack: 0.002, gain: 0.022, wet: 0.55, type: 'sawtooth', partials: [[1, 1]], bend: 1 }); });
      this._pad(prog.map((c) => c.map((f) => f / 2)), { gain: 0.015, every: 3040, cutoff: 900 });
    } else if (id === 'zen') {
      this._wind(0.25);
      this._pad([[130.81, 196, 293.66]], { gain: 0.015, type: 'sine', cutoff: 800, wet: 0.8 });
      const bowl = () => { const f = [196, 220, 261.63, 293.66][Math.floor(Math.random() * 4)]; this._note(f, { dur: 11, attack: 0.02, gain: 0.05, wet: 0.7, partials: [[1, 1], [2.71, 0.5], [5.15, 0.2]] }); };
      setTimeout(() => this.current === 'zen' && bowl(), 800); this._every(9000, 16000, bowl);
      this._every(3000, 8000, () => this._note(1200 + Math.random() * 900, { dur: 0.4, gain: 0.02, wet: 0.9, bend: 0.6, attack: 0.002 }));
    } else if (id === 'mystery') {
      this._pad([[110, 130.81, 155.56], [103.83, 123.47, 146.83], [98, 116.54, 138.59]], { gain: 0.022, every: 9000, cutoff: 700 });
      const sc = [220, 246.94, 261.63, 293.66, 329.63, 349.23, 415.3, 440], st = { i: 3 };
      this._every(380, 380, () => { if (Math.random() < 0.55) this._note(this._walk(sc, st), { dur: 0.35, attack: 0.002, gain: 0.045, wet: 0.4, type: 'triangle', partials: [[1, 1], [2, 0.3]] }); });
      this._every(1000, 1000, () => this._blip(this._tick = this._tick === 2400 ? 1900 : 2400, 14, 0.02, 0.03));
    } else if (id === 'whimsy') {
      const sc = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77, 1046.5], st = { i: 3 }; let s = 0;
      this._every(230, 230, () => { s++; if (s % 8 === 7) return; this._note(this._walk(sc, st), { dur: 0.25, attack: 0.002, gain: 0.04, wet: 0.3, type: 'triangle', partials: [[1, 1], [3, 0.2]] }); if (s % 4 === 1) this._note([130.81, 196, 174.61, 196][Math.floor(s / 8) % 4], { dur: 0.3, type: 'triangle', gain: 0.06, wet: 0.2 }); });
      this._every(2500, 6000, () => this._musicBox(sc[sc.length - 1] * 1.5));
      this._every(6000, 12000, () => this._chirp());
    } else if (id === 'library') {
      // the hush of a big room and a slow clock
      this._noise(this.brown, this._filter('lowpass', 300), this._gain(0.4));
      this._every(1000, 1000, () => this._blip(this._tick = this._tick === 2400 ? 1900 : 2400, 14, 0.03, 0.08));
      this._every(20000, 45000, () => this._blip(1200, 1, 0.4, 0.05));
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
    const N = { rain: 110, snow: 90, fireflies: 28, dust: 50, leaves: 16, fog: 9, sparkles: 45, petals: 22, embers: 55, stars: 120, bubbles: 30, sand: 90, code: 0, ash: 60 }[kind] ?? 40;
    if (kind === 'code') { const cols = Math.ceil(this.w / 18); for (let i = 0; i < cols; i++) if (Math.random() < 0.45) this.parts.push({ x: i * 18 + 4, y: Math.random() * this.h, v: 40 + Math.random() * 90, tr: Array.from({ length: 8 + Math.floor(Math.random() * 10) }, () => this._glyph()) }); }
    for (let i = 0; i < N; i++) this.parts.push(this._spawn(true));
    this.last = performance.now(); this.raf = requestAnimationFrame(this._loop);
  }
  _glyph() { return String.fromCharCode(Math.random() < 0.5 ? 0x30a0 + Math.floor(Math.random() * 96) : 48 + Math.floor(Math.random() * 10)); }
  _size() { const r = this.c.getBoundingClientRect(); const d = Math.min(devicePixelRatio, 2); this.c.width = r.width * d; this.c.height = r.height * d; this.ctx.setTransform(d, 0, 0, d, 0, 0); this.w = r.width; this.h = r.height; }
  _spawn(init) {
    const w = this.w, h = this.h, R = Math.random;
    switch (this.kind) {
      case 'rain': return { x: R() * w * 1.2, y: init ? R() * h : -20, v: 550 + R() * 400, l: 10 + R() * 18, a: 0.15 + R() * 0.25 };
      case 'snow': return { x: R() * w, y: init ? R() * h : -10, v: 18 + R() * 40, r: 1 + R() * 2.6, ph: R() * 6, a: 0.4 + R() * 0.5 };
      case 'fireflies': return { x: R() * w, y: R() * h, vx: (R() - 0.5) * 20, vy: (R() - 0.5) * 20, ph: R() * 6, r: 1.5 + R() * 2 };
      case 'dust': return { x: R() * w, y: R() * h, vx: (R() - 0.5) * 6, vy: -2 - R() * 6, r: 0.6 + R() * 1.6, ph: R() * 6 };
      case 'leaves': return { x: R() * w, y: init ? R() * h : -30, v: 25 + R() * 35, s: 6 + R() * 8, rot: R() * 6, vr: (R() - 0.5) * 2, ph: R() * 6, hue: 20 + R() * 30 };
      case 'fog': return { x: init ? R() * w : -300, y: R() * h, vx: 6 + R() * 12, r: 160 + R() * 220, ph: R() * 6 };
      case 'sparkles': return { x: R() * w, y: R() * h, ph: R() * 6, sp: 0.8 + R() * 2, r: 1.5 + R() * 3, hue: [45, 280, 190, 330][Math.floor(R() * 4)] };
      case 'petals': return { x: R() * w, y: init ? R() * h : -20, v: 20 + R() * 30, s: 4 + R() * 5, rot: R() * 6, vr: (R() - 0.5) * 3, ph: R() * 6, hue: 330 + R() * 25 };
      case 'stars': return { x: R() * w, y: R() * h, r: 0.4 + R() * 1.3, ph: R() * 6, sp: 0.5 + R() * 2 };
      case 'bubbles': return { x: R() * w, y: init ? R() * h : h + 20, v: 20 + R() * 45, r: 2 + R() * 7, ph: R() * 6 };
      case 'sand': return { x: init ? R() * w : -40, y: R() * h, v: 180 + R() * 260, l: 6 + R() * 22, a: 0.12 + R() * 0.25 };
      case 'ash': return { x: R() * w, y: init ? R() * h : -10, v: 10 + R() * 25, s: 1 + R() * 2.5, ph: R() * 6, rot: R() * 6, a: 0.25 + R() * 0.35 };
      case 'embers': return { x: R() * w, y: init ? R() * h : h + 10, v: 25 + R() * 50, r: 0.8 + R() * 1.8, ph: R() * 6, life: 0.6 + R() * 0.4 };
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
        case 'fog': {
          p.x += p.vx * dt; p.ph += dt * 0.3;
          const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r); const a = 0.10 + 0.05 * Math.sin(p.ph);
          const rgb = (ink.match(/\d+/g) || [128, 128, 128]).slice(0, 3).join(','); // fog tinted by the theme's ink so it shows on light and dark pages
          grd.addColorStop(0, `rgba(${rgb},${a * 0.9})`); grd.addColorStop(1, `rgba(${rgb},0)`);
          g.globalAlpha = 1; g.fillStyle = grd; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
          if (p.x - p.r > this.w) this.parts[i] = this._spawn(false); break;
        }
        case 'sparkles': {
          p.ph += dt * p.sp; const a = Math.max(0, Math.sin(p.ph)); if (p.ph > Math.PI * 2) { Object.assign(p, this._spawn(true)); p.ph = 0; }
          g.globalAlpha = a; g.strokeStyle = `hsl(${p.hue},90%,75%)`; g.lineWidth = 1.2; const r = p.r * (0.6 + a);
          g.beginPath(); g.moveTo(p.x - r * 2, p.y); g.lineTo(p.x + r * 2, p.y); g.moveTo(p.x, p.y - r * 2); g.lineTo(p.x, p.y + r * 2); g.stroke();
          g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x, p.y, r * 0.5, 0, 7); g.fill(); break;
        }
        case 'petals':
          p.y += p.v * dt; p.ph += dt * 1.8; p.x += Math.sin(p.ph) * 40 * dt; p.rot += p.vr * dt;
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, Math.abs(Math.cos(p.ph)) * 0.6 + 0.4);
          g.globalAlpha = 0.6; g.fillStyle = `hsl(${p.hue},70%,80%)`; g.beginPath(); g.ellipse(0, 0, p.s, p.s * 0.6, 0, 0, 7); g.fill(); g.restore();
          if (p.y > this.h + 20) this.parts[i] = this._spawn(false); break;
        case 'embers': {
          p.y -= p.v * dt; p.ph += dt * 3; p.x += Math.sin(p.ph) * 15 * dt; p.life -= dt * 0.12;
          const a = Math.max(0, p.life) * (0.6 + 0.4 * Math.sin(p.ph * 2));
          g.globalAlpha = a; g.fillStyle = `hsl(${25 + Math.sin(p.ph) * 10},100%,60%)`; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
          if (p.y < -10 || p.life <= 0) this.parts[i] = this._spawn(false); break;
        }
        case 'stars': {
          p.ph += dt * p.sp; g.globalAlpha = 0.25 + 0.6 * Math.abs(Math.sin(p.ph)); g.fillStyle = ink; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
          if (i === 0) {
            if (!this.shoot && Math.random() < dt * 0.12) this.shoot = { x: Math.random() * this.w, y: Math.random() * this.h * 0.4, t: 0 };
            const s = this.shoot; if (s) { s.t += dt; const x = s.x + s.t * 500, y = s.y + s.t * 220; const gr = g.createLinearGradient(x - 90, y - 40, x, y); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,.8)'); g.globalAlpha = Math.max(0, 1 - s.t * 1.4); g.strokeStyle = gr; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 90, y - 40); g.lineTo(x, y); g.stroke(); if (s.t > 0.8) this.shoot = null; }
          }
          break;
        }
        case 'bubbles':
          p.y -= p.v * dt; p.ph += dt * 2; p.x += Math.sin(p.ph) * 14 * dt;
          g.globalAlpha = 0.35; g.strokeStyle = ink; g.lineWidth = 1; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.stroke();
          g.globalAlpha = 0.5; g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.22, 0, 7); g.fill();
          if (p.y < -20) this.parts[i] = this._spawn(false); break;
        case 'sand':
          p.x += p.v * dt; p.y += Math.sin((p.x + i) * 0.01) * 10 * dt;
          g.globalAlpha = p.a; g.strokeStyle = 'hsl(36,55%,62%)'; g.lineWidth = 1; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.l, p.y - p.l * 0.05); g.stroke();
          if (p.x - p.l > this.w) this.parts[i] = this._spawn(false); break;
        case 'code': {
          p.y += p.v * dt; if (Math.random() < dt * 4) p.tr[Math.floor(Math.random() * p.tr.length)] = this._glyph();
          g.font = '14px monospace';
          for (let k = 0; k < p.tr.length; k++) { const y = p.y - k * 16; if (y < -16 || y > this.h + 16) continue; g.globalAlpha = k === 0 ? 0.55 : 0.32 * (1 - k / p.tr.length); g.fillStyle = k === 0 ? '#d8ffe8' : 'hsl(145,70%,50%)'; g.fillText(p.tr[k], p.x, y); }
          if (p.y - p.tr.length * 16 > this.h) { p.y = -10; p.v = 40 + Math.random() * 90; }
          break;
        }
        case 'ash':
          p.y += p.v * dt; p.ph += dt; p.x += Math.sin(p.ph) * 18 * dt + 6 * dt; p.rot += dt;
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = p.a; g.fillStyle = 'hsl(30,4%,55%)'; g.fillRect(-p.s, -p.s * 0.6, p.s * 2, p.s * 1.2); g.restore();
          if (p.y > this.h + 10) this.parts[i] = this._spawn(false); break;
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
