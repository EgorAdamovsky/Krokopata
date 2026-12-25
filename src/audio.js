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

/**
 * Звук на WebAudio: все сэмплы заранее скачиваются и декодируются в буферы,
 * поэтому первый удар после перезахода звучит сразу, а не пачкой с задержкой.
 * Бусы sfxBus и loopBus можно подключить к MediaStreamDestination и писать в ролик.
 */
export class AudioManager {
  constructor() {
    this.muted = false;
    this.unlocked = false;
    this.duck = 1;
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.loopBus = null;
    this.buffers = {};
    this.loading = {};
    this.loops = {};
    this.lastPlayed = {};
    this.capture = null;

    this._makeCtx();
    for (const entries of Object.values(SFX_DEFS)) {
      for (const def of entries) this._load(def.file);
    }
    for (const [name, def] of Object.entries(LOOP_DEFS)) {
      this.loops[name] = { ...def, src: null, gain: null };
      this._load(def.file);
    }
  }

  _makeCtx() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      this.ctx = new AC();
    } catch {
      this.ctx = null;
      return null;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = 1;
    this.master.connect(this.ctx.destination);
    this.sfxBus = this.ctx.createGain();
    this.loopBus = this.ctx.createGain();
    this.sfxBus.connect(this.master);
    this.loopBus.connect(this.master);
    return this.ctx;
  }

  _load(file) {
    if (!file) return Promise.resolve(null);
    if (this.buffers[file]) return Promise.resolve(this.buffers[file]);
    if (this.loading[file]) return this.loading[file];
    const ctx = this._makeCtx();
    if (!ctx || typeof fetch !== 'function') return Promise.resolve(null);
    const p = fetch(BASE + file)
      .then((r) => {
        if (!r.ok) throw new Error(`audio ${r.status}`);
        return r.arrayBuffer();
      })
      .then((ab) => new Promise((resolve, reject) => {
        try {
          const ret = ctx.decodeAudioData(ab, resolve, reject);
          if (ret && ret.then) ret.then(resolve, reject);
        } catch (err) {
          reject(err);
        }
      }))
      .then((buf) => {
        this.buffers[file] = buf;
        // Если цикл ждал загрузки, запускаем его сразу после декодирования
        for (const loop of Object.values(this.loops)) {
          if (loop.file === file && this.unlocked && !loop.src) this._startLoop(loop);
        }
        return buf;
      })
      .catch(() => null);
    this.loading[file] = p;
    return p;
  }

  _startLoop(loop) {
    const ctx = this.ctx;
    const buf = this.buffers[loop.file];
    if (!ctx || !buf || !this.loopBus || loop.src) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = this.muted ? 0 : loop.vol * this.duck;
      src.connect(gain).connect(this.loopBus);
      src.start(0);
      loop.src = src;
      loop.gain = gain;
    } catch {
      loop.src = null;
      loop.gain = null;
    }
  }

  unlock() {
    const ctx = this._makeCtx();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (this.unlocked) return;
    this.unlocked = true;
    for (const loop of Object.values(this.loops)) {
      if (this.buffers[loop.file]) this._startLoop(loop);
      else this._load(loop.file);
    }
  }

  play(name, opts = {}) {
    if (this.muted || !this.unlocked) return;
    const entries = this.templatesLookup(name);
    if (!entries) return;
    const now = performance.now();
    const minGap = opts.minGap ?? 22;
    if (now - (this.lastPlayed[name] || 0) < minGap) return;
    this.lastPlayed[name] = now;

    const def = opts.variant != null ? entries[opts.variant % entries.length] : entries[Math.floor(Math.random() * entries.length)];
    const buffer = this.buffers[def.file];
    if (!buffer) {
      this._load(def.file);
      return;
    }
    const ctx = this._makeCtx();
    if (!ctx || !this.sfxBus) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const rate = opts.rate ?? def.rate[0] + Math.random() * (def.rate[1] - def.rate[0]);
    const vol = Math.max(0, Math.min(1, (opts.vol ?? 1) * def.vol));
    if (vol <= 0) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = vol;
      src.connect(gain).connect(this.sfxBus);
      src.start(0);
    } catch {
      /* звук не повод ронять игру */
    }
  }

  templatesLookup(name) {
    const defs = SFX_DEFS[name];
    return defs || null;
  }

  /**
   * Включить запись звука в ролик: два стерео-выхода, только эффекты и эффекты с битом.
   * Возвращает объект с дорожками trackSfx и trackMusic.
   */
  beginCapture() {
    const ctx = this._makeCtx();
    if (!ctx || !this.sfxBus || !this.loopBus) return null;
    if (this.capture) this.endCapture();
    try {
      const destSfx = ctx.createMediaStreamDestination();
      const destMusic = ctx.createMediaStreamDestination();
      const gainSfx = ctx.createGain();
      const gainMusic = ctx.createGain();
      gainSfx.gain.value = 1;
      gainMusic.gain.value = 1;
      this.sfxBus.connect(gainSfx);
      this.loopBus.connect(gainSfx);
      gainSfx.connect(destSfx);
      this.sfxBus.connect(gainMusic);
      this.loopBus.connect(gainMusic);
      gainMusic.connect(destMusic);
      this.capture = {
        destSfx,
        destMusic,
        gainSfx,
        gainMusic,
        trackSfx: destSfx.stream.getAudioTracks()[0] || null,
        trackMusic: destMusic.stream.getAudioTracks()[0] || null,
      };
      return this.capture;
    } catch {
      this.capture = null;
      return null;
    }
  }

  endCapture() {
    const c = this.capture;
    if (!c) return;
    this.capture = null;
    for (const [bus, gain] of [[this.sfxBus, c.gainSfx], [this.loopBus, c.gainSfx], [this.sfxBus, c.gainMusic], [this.loopBus, c.gainMusic]]) {
      try {
        bus.disconnect(gain);
      } catch {
        /* уже отключено */
      }
    }
    for (const gain of [c.gainSfx, c.gainMusic]) {
      try {
        gain.disconnect();
      } catch {
        /* уже отключено */
      }
    }
  }

  /**
   * Сочный слой удара поверх сэмплов: низкий бум в грудь, деревянный тук черенка
   * и короткий металлический звон широкого штыка. Критический удар ниже и тяжелее.
   */
  synthBonk(opts = {}) {
    if (this.muted || !this.unlocked) return;
    const ctx = this._makeCtx();
    const out = this.sfxBus || (ctx && ctx.destination);
    if (!ctx || !out) return;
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
    boom.connect(boomGain).connect(out);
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
    knock.connect(knockGain).connect(out);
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
      ring.connect(ringGain).connect(out);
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
    const ctx = this._makeCtx();
    const out = this.sfxBus || (ctx && ctx.destination);
    if (!ctx || !out) return;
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
    sub.connect(subGain).connect(out);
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
    noise.connect(lp).connect(nGain).connect(out);
    noise.start(now);
    noise.stop(now + 0.5);
  }

  _applyLoopVolumes() {
    for (const loop of Object.values(this.loops)) {
      if (!loop.gain) continue;
      loop.gain.gain.value = this.muted ? 0 : loop.vol * this.duck;
    }
  }

  setDuck(value) {
    this.duck = value;
    this._applyLoopVolumes();
  }

  toggleMute() {
    this.muted = !this.muted;
    this._applyLoopVolumes();
    return this.muted;
  }
}
