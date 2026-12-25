const BASE = `${import.meta.env.BASE_URL}audio/`;

const SFX_DEFS = {
  swing: [{ file: 'swing-whoosh.mp3', vol: 0.5, rate: [0.9, 1.05] }],
  dodge: [{ file: 'swing-whoosh.mp3', vol: 0.55, rate: [1.32, 1.5] }],
  bonk: [
    { file: 'shovel-bonk-1.mp3', vol: 1.0, rate: [0.94, 1.07] },
    { file: 'shovel-bonk-2.mp3', vol: 0.95, rate: [0.92, 1.06] },
  ],
  grunt: [{ file: 'croc-grunt.mp3', vol: 0.8, rate: [0.92, 1.08] }],
  sandThrow: [{ file: 'sand-throw.mp3', vol: 0.85, rate: [0.94, 1.08] }],
  sandHit: [{ file: 'sand-in-mouth.mp3', vol: 0.95, rate: [0.94, 1.06] }],
  hiss: [{ file: 'croc-hiss.mp3', vol: 0.8, rate: [0.9, 1.08] }],
  snap: [{ file: 'croc-snap.mp3', vol: 0.95, rate: [0.92, 1.06] }],
  hurt: [{ file: 'player-hurt.mp3', vol: 1.0, rate: [0.94, 1.04] }],
  splash: [{ file: 'splash-dive.mp3', vol: 0.85, rate: [0.92, 1.08] }],
  win: [{ file: 'win-jingle.mp3', vol: 0.8, rate: [1, 1] }],
  gameover: [{ file: 'gameover.mp3', vol: 0.85, rate: [1, 1] }],
};

const LOOP_DEFS = {
  ambience: { file: 'ambience.mp3', vol: 0.19 },
  music: { file: 'music.mp3', vol: 0.12 },
};

export class AudioManager {
  constructor() {
    this.muted = false;
    this.unlocked = false;
    this.templates = {};
    this.lastPlayed = {};
    this.loops = {};
    this.duck = 1;

    for (const [name, entries] of Object.entries(SFX_DEFS)) {
      this.templates[name] = entries.map((def) => {
        const audio = new Audio(BASE + def.file);
        audio.preload = 'auto';
        return { ...def, audio };
      });
    }

    for (const [name, def] of Object.entries(LOOP_DEFS)) {
      const audio = new Audio(BASE + def.file);
      audio.preload = 'auto';
      audio.loop = true;
      audio.volume = 0;
      this.loops[name] = { audio, baseVol: def.vol };
    }
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    // WebAudio для живого слоя удара: создаём по первому жесту пользователя
    if (!this.ctx) this._makeCtx();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    for (const loop of Object.values(this.loops)) {
      loop.audio.volume = this.muted ? 0 : loop.baseVol * this.duck;
      const p = loop.audio.play();
      if (p && p.catch) p.catch(() => {});
    }
  }

  play(name, opts = {}) {
    if (this.muted || !this.unlocked) return;
    const entries = this.templates[name];
    if (!entries) return;

    const now = performance.now();
    const minGap = opts.minGap ?? 22;
    if (now - (this.lastPlayed[name] || 0) < minGap) return;
    this.lastPlayed[name] = now;

    const def = opts.variant != null ? entries[opts.variant % entries.length] : entries[Math.floor(Math.random() * entries.length)];
    const rate = opts.rate ?? def.rate[0] + Math.random() * (def.rate[1] - def.rate[0]);
    const vol = Math.max(0, Math.min(1, (opts.vol ?? 1) * def.vol));

    try {
      const node = def.audio.cloneNode();
      node.volume = vol;
      node.playbackRate = rate;
      const p = node.play();
      if (p && p.catch) p.catch(() => {});
    } catch {
      /* звук, не повод ронять игру */
    }
  }

  _makeCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      this.ctx = new AC();
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  /**
   * Сочный слой удара поверх сэмплов: низкий бум в грудь, деревянный тук черенка
   * и короткий металлический звон широкого штыка. Критический удар ниже и тяжелее.
   */
  synthBonk(opts = {}) {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ctx || this._makeCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const crit = !!opts.crit;
    const vol = Math.max(0, Math.min(1, opts.vol ?? 0.9));
    if (vol <= 0) return;

    // Низкий бум: частота падает, звук уходит в живот
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(crit ? 135 : 165, now);
    boom.frequency.exponentialRampToValueAtTime(crit ? 36 : 48, now + 0.17);
    boomGain.gain.setValueAtTime(0.0001, now);
    boomGain.gain.exponentialRampToValueAtTime(0.85 * vol, now + 0.007);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    boom.connect(boomGain).connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.28);

    // Деревянный «тук»: черенок отдаёт в ладони
    const knock = ctx.createOscillator();
    const knockGain = ctx.createGain();
    knock.type = 'triangle';
    knock.frequency.setValueAtTime(crit ? 360 : 420, now);
    knock.frequency.exponentialRampToValueAtTime(150, now + 0.06);
    knockGain.gain.setValueAtTime(0.0001, now);
    knockGain.gain.exponentialRampToValueAtTime(0.5 * vol, now + 0.004);
    knockGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    knock.connect(knockGain).connect(ctx.destination);
    knock.start(now);
    knock.stop(now + 0.12);

    // Звон штыка: две высокие нотки с быстрым затуханием
    for (const [freq, gain] of crit ? [[1480, 0.24], [2210, 0.16]] : [[1760, 0.2], [2640, 0.12]]) {
      const ring = ctx.createOscillator();
      const ringGain = ctx.createGain();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(freq, now);
      ring.frequency.exponentialRampToValueAtTime(freq * 0.86, now + 0.14);
      ringGain.gain.setValueAtTime(0.0001, now);
      ringGain.gain.exponentialRampToValueAtTime(gain * vol, now + 0.005);
      ringGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      ring.connect(ringGain).connect(ctx.destination);
      ring.start(now);
      ring.stop(now + 0.18);
    }
  }

  /**
   * Вход в супер-слоу-мо: низкий провал частоты и шумовой «вдох»,
   * как будто звук уходит под воду вместе со временем.
   */
  synthSlowIn(opts = {}) {
    if (this.muted || !this.unlocked) return;
    const ctx = this.ctx || this._makeCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const vol = Math.max(0, Math.min(1, opts.vol ?? 0.8));
    if (vol <= 0) return;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(150, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.42);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(0.42 * vol, now + 0.05);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    sub.connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.52);

    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.48);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.exponentialRampToValueAtTime(0.22 * vol, now + 0.03);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    noise.connect(lp).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.5);
  }

  setDuck(value) {
    this.duck = value;
    for (const loop of Object.values(this.loops)) {
      loop.audio.volume = this.muted ? 0 : loop.baseVol * this.duck;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    for (const loop of Object.values(this.loops)) {
      loop.audio.volume = this.muted ? 0 : loop.baseVol * this.duck;
    }
    return this.muted;
  }
}
