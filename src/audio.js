import { VOICE, voiceMeta } from './voice.js';
import { getLang } from './i18n.js';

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

// Старая своя музыка и эмбиент: оба цикла стартуют сразу после первого жеста
// (в том числе на титуле) и звучат всю игру, в том числе в записи ролика.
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
    this.musicMuted = false;
    // Музыка отдельно от эмбиента: пасхалка на титуле гасит именно музыку
    this.musicStopped = false;
    this.unlocked = false;
    this.duck = 1;
    // Приглушение фоновых циклов и эффектов, пока говорит оператор или диктор
    this.loopDuck = 1;
    this.voiceActive = false;
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.voiceBus = null;
    this.loopBus = null;
    this.buffers = {};
    this.loading = {};
    this.loops = {};
    this.lastPlayed = {};
    this.capture = null;
    this.voiceSrc = null;
    this.voiceGain = null;
    this._voicePreload = null;

    this._makeCtx();
    for (const entries of Object.values(SFX_DEFS)) {
      for (const def of entries) this._load(def.file);
    }
    for (const [name, def] of Object.entries(LOOP_DEFS)) {
      this.loops[name] = { ...def, name, src: null, gain: null };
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
    this.voiceBus = this.ctx.createGain();
    this.loopBus = this.ctx.createGain();
    this.sfxBus.connect(this.master);
    this.voiceBus.connect(this.master);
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
        // Записанные реплики тихие (особенно старые WAV): выравниваем пик, чтобы голос не тонул в игре
        if (file.startsWith('voice/')) AudioManager._normalizeBuffer(buf);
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

  /** Поднять тихие голосовые файлы до ровного уровня: пик к 0.92, форма не меняется. */
  static _normalizeBuffer(buf, target = 0.92) {
    if (!buf || !buf.numberOfChannels) return;
    let peak = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) {
        const v = d[i] < 0 ? -d[i] : d[i];
        if (v > peak) peak = v;
      }
    }
    if (peak < 0.02 || peak >= target * 0.98) return;
    const k = target / peak;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] *= k;
    }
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
      gain.gain.value = this._loopGain(loop);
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
    this.preloadVoices();
  }

  /** Фоновая загрузка заранее озвученных реплик: сначала диктор трейлера, потом оператор. */
  preloadVoices() {
    if (this._voicePreload) return;
    const lang = getLang();
    const metas = Object.keys(VOICE)
      .map((k) => voiceMeta(k, lang))
      .filter((m) => m && m.file);
    const order = metas.filter((m) => m.voice !== 'operator').concat(metas.filter((m) => m.voice === 'operator'));
    const queue = [];
    for (const m of order) {
      const file = `voice/${m.file}`;
      if (!this.buffers[file] && !queue.includes(file)) queue.push(file);
    }
    if (!queue.length) return;
    this._voicePreload = true;
    let active = 0;
    const next = () => {
      while (active < 4 && queue.length) {
        const file = queue.shift();
        if (this.buffers[file]) continue;
        active += 1;
        const p = this._load(file);
        const done = () => {
          active -= 1;
          next();
        };
        if (p && p.then) p.then(done, done);
        else done();
      }
      if (active === 0 && !queue.length) this._voicePreload = null;
    };
    next();
  }

  /** Есть ли для реплики записанный файл на текущем языке. */
  hasVoice(key) {
    return !!(key && voiceMeta(key, getLang()));
  }

  /**
   * Проиграть заранее озвученную реплику через шину эффектов: так голос оператора
   * и диктора слышен в игре и попадает в звуковую дорожку записываемого ролика.
   * Возвращает длительность в секундах или 0, если файл ещё не загружен.
   */
  playVoice(key, opts = {}) {
    const meta = key ? voiceMeta(key, getLang()) : null;
    if (!meta || this.muted) return 0;
    const file = `voice/${meta.file}`;
    let buffer = this.buffers[file];
    if (!buffer) {
      this._load(file);
      return 0;
    }
    if (!this.unlocked) this.unlock();
    const ctx = this._makeCtx();
    if (!ctx || !this.sfxBus) return 0;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const rate = Math.max(0.5, Math.min(2, opts.rate ?? 1));
    const vol = Math.max(0, Math.min(1.5, opts.vol ?? 1));
    if (vol <= 0) return 0;
    this.stopVoice();
    buffer = this.buffers[file];
    if (!buffer) return 0;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = vol;
      src.connect(gain).connect(this.voiceBus || this.sfxBus);
      src.onended = () => {
        if (this.voiceSrc !== src) return;
        this.voiceSrc = null;
        this.voiceGain = null;
        this._setVoiceMix(false);
        if (typeof opts.onended === 'function') opts.onended();
      };
      this.voiceSrc = src;
      this.voiceGain = gain;
      // Пока говорит реплика, музыка и эффекты приглушаются: голос слышно и в бою
      this._setVoiceMix(true);
      src.start(0);
      return buffer.duration / rate;
    } catch {
      this.voiceSrc = null;
      this.voiceGain = null;
      return 0;
    }
  }

  /** Догрузить конкретную реплику и сообщить, когда она готова к воспроизведению. */
  voiceReady(key) {
    const meta = key ? voiceMeta(key, getLang()) : null;
    if (!meta) return Promise.resolve(false);
    const file = `voice/${meta.file}`;
    if (this.buffers[file]) return Promise.resolve(true);
    if (this.muted) return Promise.resolve(false);
    const p = this._load(file);
    if (p && p.then) return p.then((buf) => !!buf, () => false);
    return Promise.resolve(false);
  }

  /** Приглушение музыки, эмбиента и эффектов на время голосовой реплики. */
  _setVoiceMix(on) {
    if (this.voiceActive === on) return;
    this.voiceActive = on;
    this.loopDuck = on ? 0.34 : 1;
    this._applyLoopVolumes(0.14);
    const ctx = this.ctx;
    const g = this.sfxBus && this.sfxBus.gain;
    if (!ctx || !g) return;
    const now = ctx.currentTime;
    const target = on ? 0.5 : 1;
    try {
      if (typeof g.cancelScheduledValues === 'function') g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      if (typeof g.linearRampToValueAtTime === 'function') g.linearRampToValueAtTime(target, now + 0.12);
      else g.value = target;
    } catch {
      g.value = target;
    }
  }

  /** Заглушить текущую голосовую реплику (пауза, выход в меню, тишина). */
  stopVoice() {
    const src = this.voiceSrc;
    this.voiceSrc = null;
    this.voiceGain = null;
    this._setVoiceMix(false);
    if (!src) return;
    try {
      src.onended = null;
      src.stop();
    } catch {
      /* уже отыграла */
    }
    try {
      src.disconnect();
    } catch {
      /* уже отключена */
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
      } else if (opts.lowpass > 0) {
        // Присед и тихий шаг: срезаем верх, шаг звучит глуше
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = Math.max(120, Math.min(16000, opts.lowpass));
        lp.Q.value = 0.7;
        src.connect(lp).connect(gain).connect(this.sfxBus);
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
   * Включить запись звука в ролик (п.16): в дорожку идут только эффекты,
   * шаги, удары, песок и прочие звуки с шины sfxBus. Фоновая музыка и эмбиент
   * (loopBus) в ролик не пишутся. Возвращает объект с дорожкой track.
   */
  beginCapture() {
    const ctx = this._makeCtx();
    if (!ctx || !this.sfxBus) return null;
    if (this.capture) this.endCapture();
    try {
      const dest = ctx.createMediaStreamDestination();
      const gain = ctx.createGain();
      gain.gain.value = 1;
      this.sfxBus.connect(gain);
      if (this.voiceBus) this.voiceBus.connect(gain);
      gain.connect(dest);
      const track = dest.stream.getAudioTracks()[0] || null;
      if (!track) {
        this.sfxBus.disconnect(gain);
        if (this.voiceBus) this.voiceBus.disconnect(gain);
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
    try {
      this.sfxBus.disconnect(c.gain);
    } catch {
      /* уже отключено */
    }
    if (this.voiceBus) {
      try {
        this.voiceBus.disconnect(c.gain);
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

  /**
   * Импакт контратаки: низкий подземный «бум» с падением высоты, хлёсткий треск
   * сверху и короткий звон, как в аниме-ударе. Вызывается в момент касания штыка.
   */
  synthCounterBoom(opts = {}) {
    const s = this._synthStart(opts);
    if (!s) return;
    const { ctx, out, vol } = s;
    // Саб-бум: низкий тон, уходящий вниз, с быстрой атакой и длинным хвостом
    this._toneSweep(ctx, out, { from: 150, to: 34, dur: 0.42, vol: vol * 0.75, delay: 0 });
    this._toneSweep(ctx, out, { from: 74, to: 28, dur: 0.55, vol: vol * 0.5, delay: 0.02 });
    // Хлёсткий треск по морде: широкий шумовой щелчок с падением частоты
    this._noiseBurst(ctx, out, { dur: 0.16, freq: 3400, sweepTo: 380, q: 0.7, vol: vol * 0.62, attack: 0.004, curve: 1.6 });
    // Звонкий призвук удара: короткий тон вверху с затуханием
    this._toneSweep(ctx, out, { from: 1320, to: 640, dur: 0.18, vol: vol * 0.16, type: 'triangle', delay: 0.01 });
  }

  /**
   * Взрыв из меню: плотный киношный «бум» из нескольких слоёв.
   * Сначала резкий фронт-треск, затем искажённый низкий удар с падением высоты,
   * сабовый раскат, грохот, треск разлетающихся обломков и оседающая пыль.
   * Синтезируется на лету, чтобы пасхалка звучала сразу по клику.
   */
  synthExplosion(opts = {}) {
    const s = this._synthStart(opts);
    if (!s) return;
    const { ctx, out, vol } = s;
    // Фронт: короткий хлёсткий щелчок по всему спектру, слышен первым
    this._noiseBurst(ctx, out, { dur: 0.055, freq: 6800, sweepTo: 1600, q: 0.35, vol: vol * 0.6, attack: 0.0015, curve: 2.2 });
    this._noiseBurst(ctx, out, { dur: 0.14, freq: 3600, sweepTo: 480, q: 0.5, vol: vol * 0.68, attack: 0.002, curve: 1.8 });
    // Искажённый низкий удар: рычащий тон, который быстро проваливается вниз
    this._distTone(ctx, out, { from: 135, to: 30, dur: 0.62, vol: vol * 0.5, type: 'sawtooth', drive: 9, cutoff: 520, delay: 0 });
    this._distTone(ctx, out, { from: 86, to: 22, dur: 0.95, vol: vol * 0.36, type: 'square', drive: 5, cutoff: 250, delay: 0.015 });
    // Сабовый удар и длинный раскат: сердце взрыва, от которого трясёт в груди
    this._toneSweep(ctx, out, { from: 165, to: 27, dur: 0.85, vol: vol * 0.95, delay: 0 });
    this._toneSweep(ctx, out, { from: 72, to: 19, dur: 1.45, vol: vol * 0.7, delay: 0.04 });
    // Основной грохот: широкий шум, уходящий из середины в низ
    this._noiseBurst(ctx, out, { dur: 0.9, freq: 1500, sweepTo: 120, q: 0.45, vol: vol * 0.8, attack: 0.003, curve: 1.15 });
    // Гулкий подземный рокот под всем взрывом
    this._noiseBurst(ctx, out, { dur: 1.7, freq: 230, sweepTo: 42, q: 0.7, type: 'lowpass', vol: vol * 0.42, attack: 0.05, delay: 0.08, curve: 0.65 });
    // Треск разлетающихся обломков: несколько коротких зёрнышек с разбросом
    for (let i = 0; i < 7; i += 1) {
      const d = 0.1 + Math.random() * 0.95;
      this._noiseBurst(ctx, out, {
        dur: 0.035 + Math.random() * 0.05,
        freq: 1100 + Math.random() * 2400,
        sweepTo: 450 + Math.random() * 600,
        q: 1.1,
        vol: vol * (0.1 + Math.random() * 0.11),
        attack: 0.002,
        delay: d,
        curve: 1.6,
      });
    }
    // Оседающая пыль и песок: шорох в хвосте, плавно проявляется и тает
    this._noiseBurst(ctx, out, { dur: 1.25, freq: 1900, sweepTo: 340, q: 0.7, vol: vol * 0.15, attack: 0.22, delay: 0.48, curve: 1.25 });
    this._noiseBurst(ctx, out, { dur: 1.6, freq: 700, sweepTo: 160, q: 0.6, type: 'bandpass', vol: vol * 0.12, attack: 0.35, delay: 0.7, curve: 1.1 });
  }

  /** Короткий шумовой всплеск с фильтром: основа шагов, песка и скрежета. */
  _noiseBurst(ctx, out, opts = {}) {
    const { dur = 0.1, freq = 900, q = 0.8, type = 'bandpass', vol = 0.3, sweepTo = 0, attack = 0.008, delay = 0, curve = 1 } = opts;
    const now = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      const k = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, curve);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(Math.max(30, freq), now);
    if (sweepTo > 0) filter.frequency.exponentialRampToValueAtTime(Math.max(30, sweepTo), now + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter).connect(g).connect(out);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  /** Короткий тон с падением высоты: низ для шагов, удара и перелаза. */
  _toneSweep(ctx, out, opts = {}) {
    const { from = 110, to = 50, dur = 0.1, vol = 0.25, type = 'sine', delay = 0 } = opts;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, from), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g).connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  /** Грязный тон через дисторшн и низкочастотный фильтр: рычащая основа взрыва. */
  _distTone(ctx, out, opts = {}) {
    const { from = 110, to = 34, dur = 0.6, vol = 0.5, type = 'sawtooth', drive = 8, cutoff = 420, delay = 0, attack = 0.004 } = opts;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, from), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + dur);
    const shaper = ctx.createWaveShaper();
    const n = 512;
    const curve = new Float32Array(n);
    const k = Math.max(1, drive);
    const norm = Math.tanh(k);
    for (let i = 0; i < n; i += 1) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * k) / norm;
    }
    shaper.curve = curve;
    shaper.oversample = '2x';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.max(40, cutoff), now);
    lp.frequency.exponentialRampToValueAtTime(Math.max(40, cutoff * 0.25), now + dur);
    lp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(shaper).connect(lp).connect(g).connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  _synthStart(opts = {}) {
    if (this.muted || !this.unlocked) return null;
    const ctx = this._makeCtx();
    const out = this.sfxBus || (ctx && ctx.destination);
    if (!ctx || !out) return null;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const vol = Math.max(0, Math.min(1, opts.vol ?? 1));
    if (vol <= 0) return null;
    return { ctx, out, vol };
  }

  /**
   * Шаг по песку: короткий шершавый шорох из шумовых зёрен, без жёсткого стука
   * каблука. Синтезируется сразу, поэтому не зависит от загрузки сэмплов и слышен
   * с первого шага. В приседе глуше и тише.
   */
  synthStep(opts = {}) {
    const soft = !!opts.soft;
    const baseVol = Math.max(0, Math.min(1, opts.vol ?? 0.62));
    const s = this._synthStart({ vol: baseVol * (soft ? 0.72 : 1) });
    if (!s) return;
    this.lastPlayed.step = performance.now();
    this.stepCount = (this.stepCount || 0) + 1;
    const { ctx, out, vol } = s;
    const rate = (opts.rate ?? 1) * (0.94 + Math.random() * 0.12) * (soft ? 0.88 : 1);
    // Основной мягкий «ш-ш»: полоса шума, уходящая вниз, как подошва утопает в песке
    this._noiseBurst(ctx, out, {
      dur: soft ? 0.16 : 0.12,
      freq: 1150 * rate,
      sweepTo: 480 * rate,
      q: 0.62,
      vol: vol * 0.72,
      attack: 0.014,
      curve: 1.5,
    });
    // Шорох песчинок чуть позже: сухой верхний слой без низкого удара
    this._noiseBurst(ctx, out, {
      dur: 0.085,
      freq: 2600 * rate,
      sweepTo: 1500 * rate,
      q: 1.05,
      vol: vol * (soft ? 0.22 : 0.36),
      attack: 0.007,
      delay: 0.016 + Math.random() * 0.022,
    });
    if (!soft) {
      this._noiseBurst(ctx, out, {
        dur: 0.065,
        freq: 3900 * rate,
        sweepTo: 2200 * rate,
        q: 1.3,
        vol: vol * 0.2,
        attack: 0.004,
        delay: 0.058 + Math.random() * 0.028,
      });
    }
  }

  /** Черпание песка лопатой: шорох втыка, глухой подхват и второй шорох на подъёме. */
  synthDig(opts = {}) {
    const s = this._synthStart(opts);
    if (!s) return;
    const { ctx, out, vol } = s;
    const rate = opts.rate ?? 1;
    this._noiseBurst(ctx, out, { dur: 0.22, freq: 1600 * rate, sweepTo: 420 * rate, q: 0.9, vol: vol * 0.55, attack: 0.012 });
    this._toneSweep(ctx, out, { from: 135 * rate, to: 58 * rate, dur: 0.13, vol: vol * 0.4 });
    this._noiseBurst(ctx, out, { dur: 0.16, freq: 520 * rate, sweepTo: 1300 * rate, q: 0.8, vol: vol * 0.4, attack: 0.02, delay: 0.13 });
  }

  /** Кучка говна на лопате: чавкающий шлепок с пузырящимся тоном. */
  synthSquelch(opts = {}) {
    const s = this._synthStart(opts);
    if (!s) return;
    const { ctx, out, vol } = s;
    const rate = opts.rate ?? 1;
    this._noiseBurst(ctx, out, { dur: 0.2, freq: 420 * rate, sweepTo: 110 * rate, q: 1.6, type: 'lowpass', vol: vol * 0.6, attack: 0.012 });
    this._noiseBurst(ctx, out, { dur: 0.12, freq: 260 * rate, sweepTo: 140 * rate, q: 5, vol: vol * 0.5, attack: 0.01, delay: 0.07 });
    this._toneSweep(ctx, out, { from: 190 * rate, to: 62 * rate, dur: 0.22, vol: vol * 0.42, type: 'triangle' });
  }

  /** Перелаз через забор: скрежет по железу и глухой удар, с приземлением тяжелее. */
  synthClimb(opts = {}) {
    const s = this._synthStart(opts);
    if (!s) return;
    const { ctx, out, vol } = s;
    const land = !!opts.land;
    this._noiseBurst(ctx, out, {
      dur: land ? 0.2 : 0.17,
      freq: (land ? 950 : 1900) * (opts.rate ?? 1),
      sweepTo: land ? 260 : 650,
      q: land ? 0.8 : 2.2,
      vol: vol * (land ? 0.5 : 0.42),
      attack: 0.008,
    });
    this._toneSweep(ctx, out, {
      from: land ? 120 : 170,
      to: land ? 44 : 78,
      dur: land ? 0.18 : 0.13,
      vol: vol * (land ? 0.6 : 0.38),
    });
  }

  /**
   * Сочный удар «баам»: низкий мягкий бум с падением высоты, глухой хлопок о песок
   * и шорох разлетающегося песка. power 0..1 задаёт силу удара.
   */
  synthThud(opts = {}) {
    const power = Math.max(0, Math.min(1, opts.power ?? 1));
    const s = this._synthStart({ vol: (opts.vol ?? 1) * (0.55 + 0.45 * power) });
    if (!s) return;
    const { ctx, out, vol } = s;
    const rate = opts.rate ?? 1;
    // Сабовый удар: «ба-а-ам»
    this._toneSweep(ctx, out, { from: 150 * rate, to: 42 * rate, dur: 0.26 + 0.1 * power, vol: vol * 0.9 });
    this._toneSweep(ctx, out, { from: 84 * rate, to: 30 * rate, dur: 0.34 + 0.1 * power, vol: vol * 0.55 * power, delay: 0.012 });
    // Глухой хлопок корпуса о песок
    this._noiseBurst(ctx, out, { dur: 0.12, freq: 1500, sweepTo: 260, q: 0.6, vol: vol * 0.7, attack: 0.002, curve: 2.4 });
    // Шорох песка в стороны
    this._noiseBurst(ctx, out, { dur: 0.28, freq: 2800, sweepTo: 700, q: 0.9, vol: vol * 0.3 * (0.5 + 0.5 * power), attack: 0.012, delay: 0.02, curve: 1.4 });
  }

  /** Короткий звонкий тик: крокодил промахнулся, открылось окно крита. */
  synthCritCue(opts = {}) {
    const s = this._synthStart(opts);
    if (!s) return;
    const { ctx, out, vol } = s;
    const rate = opts.rate ?? 1;
    this._toneSweep(ctx, out, { from: 1180 * rate, to: 1760 * rate, dur: 0.09, vol: vol * 0.34, type: 'triangle' });
    this._toneSweep(ctx, out, { from: 1760 * rate, to: 2340 * rate, dur: 0.11, vol: vol * 0.22, type: 'sine', delay: 0.055 });
  }

  /** Целевая громкость фонового цикла: глушилка, остановка музыки и приглушение. */
  _loopGain(loop) {
    if (this.musicMuted) return 0;
    if (loop.name === 'music' && this.musicStopped) return 0;
    return loop.vol * this.duck * this.loopDuck;
  }

  _applyLoopVolumes(fade = 0) {
    const ctx = this.ctx;
    const now = ctx ? ctx.currentTime : 0;
    for (const loop of Object.values(this.loops)) {
      if (!loop.gain) continue;
      const target = this._loopGain(loop);
      const param = loop.gain.gain;
      if (fade > 0 && ctx && typeof param.linearRampToValueAtTime === 'function') {
        try {
          param.cancelScheduledValues(now);
          param.setValueAtTime(param.value, now);
          param.linearRampToValueAtTime(target, now + fade);
          continue;
        } catch {
          /* ниже поставим громкость сразу */
        }
      }
      param.value = target;
    }
  }

  /** Остановить музыку (пасхалка на титуле): плавно уходит в тишину, эмбиент остаётся. */
  stopMusic(fade = 0.9) {
    this.musicStopped = true;
    this._applyLoopVolumes(fade);
  }

  /** Вернуть музыку после пасхалки или при выходе с пустого титула. */
  resumeMusic(fade = 0.35) {
    if (!this.musicStopped) return;
    this.musicStopped = false;
    this._applyLoopVolumes(fade);
  }

  setDuck(value) {
    this.duck = value;
    this._applyLoopVolumes();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.stopVoice();
    return this.muted;
  }

  /** Отдельная кнопка музыки: глушит только фоновые циклы (музыка и эмбиент), звуки остаются. */
  toggleMusic() {
    this.musicMuted = !this.musicMuted;
    // Ручное включение музыки после пасхалки тоже возвращает её
    if (!this.musicMuted && this.musicStopped) this.musicStopped = false;
    this._applyLoopVolumes();
    return this.musicMuted;
  }
}
