const BASE = `${import.meta.env.BASE_URL}audio/`;

const SFX_DEFS = {
  swing: [{ file: 'swing-whoosh.mp3', vol: 0.5, rate: [0.9, 1.05] }],
  dodge: [{ file: 'swing-whoosh.mp3', vol: 0.55, rate: [1.32, 1.5] }],
  // Один чистый сэмпл, чуть ниже по тону: так удар звучит жирнее и смешнее
  bonk: [
    { file: 'shovel-bonk-1.mp3', vol: 1.0, rate: [0.84, 0.96] },
    { file: 'shovel-bonk-2.mp3', vol: 0.96, rate: [0.82, 0.94] },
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
  ambience: { file: 'ambience.mp3', vol: 0.14 },
};

/**
 * Реальная музыка для роликов и эфира: треки Kevin MacLeod с incompetech.com.
 * Лицензия Creative Commons Attribution 4.0: можно использовать и в TikTok,
 * если указать автора, название и ссылку на лицензию (подпись есть на титуле,
 * на экране ролика и в кадре записи). Файлы лежат в public/audio/.
 */
export const MUSIC_TRACKS = [
  {
    id: 'monkeys',
    file: 'music-monkeys.mp3',
    title: 'Monkeys Spinning Monkeys',
    author: 'Kevin MacLeod',
    source: 'incompetech.com',
    license: 'CC BY 4.0',
    vol: 0.42,
  },
  {
    id: 'sneaky',
    file: 'music-sneaky.mp3',
    title: 'Sneaky Snitch',
    author: 'Kevin MacLeod',
    source: 'incompetech.com',
    license: 'CC BY 4.0',
    vol: 0.42,
  },
  {
    id: 'duck',
    file: 'music-duck.mp3',
    title: 'Fluffing a Duck',
    author: 'Kevin MacLeod',
    source: 'incompetech.com',
    license: 'CC BY 4.0',
    vol: 0.44,
  },
];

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
    this.musicTracks = MUSIC_TRACKS;
    this.currentMusic = -1;

    this._makeCtx();
    for (const entries of Object.values(SFX_DEFS)) {
      for (const def of entries) this._load(def.file);
    }
    for (const [name, def] of Object.entries(LOOP_DEFS)) {
      this.loops[name] = { ...def, src: null, gain: null };
      this._load(def.file);
    }
    // Трек музыки подгружается по требованию в setMusic(), здесь только пустой слот
    this.loops.music = { file: null, vol: 0.34, src: null, gain: null };
  }

  /** Текущий музыкальный трек (или null, пока смена не начиналась). */
  get currentTrack() {
    const i = this.currentMusic;
    return i >= 0 && i < this.musicTracks.length ? this.musicTracks[i] : null;
  }

  /**
   * Включить трек по номеру смены (по кругу). Старый трек глушится и
   * освобождает буфер, новый декодируется и запускается циклом.
   */
  setMusic(index) {
    const list = this.musicTracks;
    if (!list || !list.length) return;
    const i = ((Math.floor(index) % list.length) + list.length) % list.length;
    if (this.currentMusic === i && this.loops.music.file === list[i].file) return;
    const prev = this.currentMusic;
    const prevFile = this.loops.music.file;
    this.currentMusic = i;
    const track = list[i];
    const loop = this.loops.music;
    this._stopLoop(loop);
    if (prev >= 0 && prevFile && prev !== i && list[prev].file === prevFile) {
      // Старый трек больше не нужен: не держим в памяти десятки мегабайт PCM
      if (this.buffers[prevFile]) delete this.buffers[prevFile];
      this.loading[prevFile] = null;
    }
    loop.file = track.file;
    loop.vol = track.vol;
    loop.src = null;
    loop.gain = null;
    if (!this.buffers[track.file] && this.loops.music === loop) {
      this._load(track.file).then((buf) => {
        if (buf && this.unlocked && this.currentMusic === i) {
          this._startLoop(loop);
          this._applyLoopVolumes();
        }
      });
    } else if (this.unlocked) {
      this._startLoop(loop);
      this._applyLoopVolumes();
    }
  }

  _stopLoop(loop) {
    if (loop.src) {
      try {
        loop.src.stop();
      } catch {
        /* уже остановлен */
      }
      try {
        loop.src.disconnect();
      } catch {
        /* уже отключён */
      }
      if (loop.gain) {
        try {
          loop.gain.disconnect();
        } catch {
          /* уже отключён */
        }
      }
    }
    loop.src = null;
    loop.gain = null;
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
        // Музыкальный трек, который успели сменить до конца загрузки, не держим
        const isMusic = this.musicTracks.some((t) => t.file === file);
        const cur = this.currentTrack;
        if (!isMusic || (cur && cur.file === file)) this.buffers[file] = buf;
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
      if (!loop.file) continue;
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
      if (name === 'bonk') {
        // Жирный мемный бонк: подъём низа, мягкий клип и лёгкий запас громкости
        const shelf = ctx.createBiquadFilter();
        shelf.type = 'lowshelf';
        shelf.frequency.value = 170;
        shelf.gain.value = 8;
        const shaper = ctx.createWaveShaper();
        const curve = new Float32Array(1024);
        for (let i = 0; i < 1024; i += 1) {
          const x = (i / 1023) * 2 - 1;
          curve[i] = Math.tanh(x * 1.7) / Math.tanh(1.7);
        }
        shaper.curve = curve;
        const post = ctx.createGain();
        post.gain.value = 1.35;
        src.connect(shelf).connect(shaper).connect(post).connect(gain).connect(this.sfxBus);
      } else {
        src.connect(gain).connect(this.sfxBus);
      }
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
   * Включить запись звука в ролик: один стерео-выход со всем звуком игры
   * (эффекты, петли и музыка). Возвращает объект с дорожкой track.
   */
  beginCapture() {
    const ctx = this._makeCtx();
    if (!ctx || !this.sfxBus || !this.loopBus) return null;
    if (this.capture) this.endCapture();
    try {
      const dest = ctx.createMediaStreamDestination();
      const gain = ctx.createGain();
      gain.gain.value = 1;
      this.sfxBus.connect(gain);
      this.loopBus.connect(gain);
      gain.connect(dest);
      const track = dest.stream.getAudioTracks()[0] || null;
      if (!track) {
        this.sfxBus.disconnect(gain);
        this.loopBus.disconnect(gain);
        gain.disconnect();
        return null;
      }
      this.capture = { dest, gain, track };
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
    for (const bus of [this.sfxBus, this.loopBus]) {
      try {
        bus.disconnect(c.gain);
      } catch {
        /* уже отключено */
      }
    }
    try {
      c.gain.disconnect();
    } catch {
      /* уже отключено */
    }
  }

  /**
   * Короткий щелчок интерфейса для кнопок меню: сочный «тук» с деревянным призвуком.
   * Работает сразу по клику, даже до полной разблокировки звука игры.
   */
  uiClick(opts = {}) {
    const ctx = this._makeCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (this.muted) return;
    const now = ctx.currentTime;
    const big = !!opts.big;
    const vol = Math.max(0, Math.min(1, opts.vol ?? 0.5)) * (big ? 1.15 : 1);
    const out = this.sfxBus || ctx.destination;
    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(big ? 430 : 560, now);
      osc.frequency.exponentialRampToValueAtTime(big ? 110 : 170, now + 0.05);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(vol, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 0.1);

      const blip = ctx.createOscillator();
      const bg = ctx.createGain();
      blip.type = 'square';
      blip.frequency.setValueAtTime(big ? 980 : 1240, now);
      blip.frequency.exponentialRampToValueAtTime(big ? 520 : 660, now + 0.025);
      bg.gain.setValueAtTime(0.0001, now);
      bg.gain.exponentialRampToValueAtTime(vol * 0.32, now + 0.003);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
      blip.connect(bg).connect(out);
      blip.start(now);
      blip.stop(now + 0.04);
    } catch {
      /* звук не повод ронять меню */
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
