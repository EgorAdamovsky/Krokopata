import { VOICE, voiceMeta } from './voice.js';
import { getLang } from './i18n.js';

const BASE = `${import.meta.env.BASE_URL}audio/`;
// Настройки звука переживают перезагрузку страницы
const SOUND_PREFS_KEY = 'krokopata.sound.v1';

const SFX_DEFS = {
  swing: [{ file: 'swing-whoosh.mp3', vol: 0.5, rate: [0.9, 1.05] }],
  dodge: [{ file: 'swing-whoosh.mp3', vol: 0.55, rate: [1.32, 1.5] }],
  // Один чистый сэмпл, чуть ниже по тону: так удар звучит жирнее и смешнее
  bonk: [
    { file: 'shovel-bonk-1.mp3', vol: 1.0, rate: [0.84, 0.96] },
    { file: 'shovel-bonk-2.mp3', vol: 0.96, rate: [0.82, 0.94] },
  ],
  grunt: [{ file: 'croc-grunt.mp3', vol: 1.05, rate: [0.92, 1.08] }],
  sandThrow: [{ file: 'sand-throw.mp3', vol: 0.85, rate: [0.94, 1.08] }],
  sandHit: [{ file: 'sand-in-mouth.mp3', vol: 0.95, rate: [0.94, 1.06] }],
  hiss: [{ file: 'croc-hiss.mp3', vol: 1.0, rate: [0.9, 1.08] }],
  snap: [{ file: 'croc-snap.mp3', vol: 1.1, rate: [0.92, 1.06] }],
  hurt: [{ file: 'player-hurt.mp3', vol: 1.0, rate: [0.94, 1.04] }],
  splash: [{ file: 'splash-dive.mp3', vol: 0.85, rate: [0.92, 1.08] }],
  // Шаги по песку: одиночные сэмплы Fantozzi's Footsteps (CC0), 6 вариантов, без синтеза.
  step: [
    { file: 'step-sand-0.ogg', vol: 0.62, rate: [0.94, 1.06] },
    { file: 'step-sand-1.ogg', vol: 0.62, rate: [0.94, 1.06] },
    { file: 'step-sand-2.ogg', vol: 0.62, rate: [0.94, 1.06] },
    { file: 'step-sand-3.ogg', vol: 0.62, rate: [0.94, 1.06] },
    { file: 'step-sand-4.ogg', vol: 0.62, rate: [0.94, 1.06] },
    { file: 'step-sand-5.ogg', vol: 0.62, rate: [0.94, 1.06] },
  ],
  win: [{ file: 'win-jingle.mp3', vol: 0.8, rate: [1, 1] }],
  gameover: [{ file: 'gameover.mp3', vol: 0.85, rate: [1, 1] }],
  // Взрыв крокодила на титуле: настоящий записанный сэмпл (CC0, SpritePilot),
  // а не синтез; если файл ещё не загружен, explodeTitleCroc подстрахует синтезом
  explosion: [{ file: 'explosion.mp3', vol: 1.0, rate: [0.97, 1.03] }],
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
    try {
      const saved = JSON.parse(localStorage.getItem(SOUND_PREFS_KEY) || 'null');
      if (saved) {
        this.muted = !!saved.muted;
        this.musicMuted = !!saved.musicMuted;
      }
    } catch {
      /* приватный режим или битые данные — стартуем со звуком */
    }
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
    // Активная камера для позиционного звука (в записи с оператора — его камера)
    this._listenerSource = null;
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

  /**
   * Фоновая загрузка заранее озвученных реплик. Первыми грузятся короткие реплики
   * старта перелаза и гибели (они звучат в самом начале и в финале ролика), потом
   * остальные реплики оператора, потом герой и диктор трейлера.
   */
  preloadVoices() {
    if (this._voicePreload) return;
    const lang = getLang();
    const entries = Object.keys(VOICE)
      .map((k) => ({ k, m: voiceMeta(k, lang) }))
      .filter((e) => e.m && e.m.file);
    const urgent = (k) => /-(climbLine|deathLine)-\d+$/.test(k);
    const order = entries.filter((e) => urgent(e.k) && e.m.voice !== 'operator')
      .concat(entries.filter((e) => urgent(e.k) && e.m.voice === 'operator'))
      .concat(entries.filter((e) => !urgent(e.k) && e.m.voice === 'operator'))
      .concat(entries.filter((e) => !urgent(e.k) && e.m.voice !== 'operator'));
    const queue = [];
    for (const { m } of order) {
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
    // Музыка/эмбиент уходят в фон, а эффекты лишь слегка приседают: голос оператора
    // не должен глушить бой и крокодилов, иначе теряется весь импакт
    this.loopDuck = on ? 0.58 : 1;
    this._applyLoopVolumes(0.14);
    const ctx = this.ctx;
    const g = this.sfxBus && this.sfxBus.gain;
    if (!ctx || !g) return;
    const now = ctx.currentTime;
    const target = on ? 0.86 : 1;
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

  /** Привязать источник камеры-слушателя: функция возвращает активную камеру рендера. */
  setListenerSource(fn) {
    this._listenerSource = typeof fn === 'function' ? fn : null;
  }

  /**
   * Позиционный звук: затухание по расстоянию до активной камеры и панорама
   * по её повороту (влево/вправо). Без pos или камеры возвращает null — звук как раньше.
   */
  _spatial(pos) {
    if (!pos || !this._listenerSource) return null;
    let cam = null;
    try {
      cam = this._listenerSource();
    } catch {
      cam = null;
    }
    if (!cam || !cam.matrixWorld) return null;
    const px = Number(pos.x);
    const pz = Number(pos.z);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
    const py = Number.isFinite(Number(pos.y)) ? Number(pos.y) : 0;
    try {
      if (typeof cam.updateWorldMatrix === 'function') cam.updateWorldMatrix(true, false);
      else cam.updateMatrixWorld();
    } catch {
      return null;
    }
    const e = cam.matrixWorld.elements;
    const dx = px - e[12];
    const dy = py - e[13];
    const dz = pz - e[14];
    const dist = Math.hypot(dx, dy, dz);
    // Горизонтальные оси камеры: right — первый столбец, forward — минус третий
    let rx = e[0];
    let rz = e[2];
    let fx = -e[8];
    let fz = -e[10];
    const rl = Math.hypot(rx, rz);
    if (rl > 1e-4) {
      rx /= rl;
      rz /= rl;
    } else {
      rx = 1;
      rz = 0;
    }
    const fl = Math.hypot(fx, fz);
    if (fl > 1e-4) {
      fx /= fl;
      fz /= fl;
    } else {
      fx = 0;
      fz = -1;
    }
    const hd = Math.hypot(dx, dz);
    const nx = hd > 1e-4 ? dx / hd : 0;
    const nz = hd > 1e-4 ? dz / hd : 0;
    const rightK = nx * rx + nz * rz;
    const fwdK = nx * fx + nz * fz;
    // Затухание: вплотную 1.0, дальше плавно вниз; сзади чуть глуше.
    // Пол не слишком низкий, чтобы крокодилы вдалеке не пропадали из микса
    let gain = 1 / (1 + Math.max(0, dist - 3.0) / 10);
    if (fwdK < 0) gain *= 1 - 0.26 * Math.min(1, -fwdK);
    gain = Math.max(0.18, Math.min(1, gain));
    // Панорама: справа +, слева -, вплотную почти без сдвига
    const nearPan = Math.min(1, hd / 2.5);
    const pan = Math.max(-1, Math.min(1, rightK * 0.82 * nearPan));
    return { gain, pan };
  }

  play(name, opts = {}) {
    // Возвращает true, если сэмпл реально запущен (нужно шагам: иначе звучит синтез)
    if (this.muted || !this.unlocked) return false;
    const entries = this.templatesLookup(name);
    if (!entries) return false;
    const now = performance.now();
    const minGap = opts.minGap ?? 22;
    if (now - (this.lastPlayed[name] || 0) < minGap) return false;
    this.lastPlayed[name] = now;

    const def = opts.variant != null ? entries[opts.variant % entries.length] : entries[Math.floor(Math.random() * entries.length)];
    const buffer = this.buffers[def.file];
    if (!buffer) {
      this._load(def.file);
      return false;
    }
    const ctx = this._makeCtx();
    if (!ctx || !this.sfxBus) return false;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const rate = opts.rate ?? def.rate[0] + Math.random() * (def.rate[1] - def.rate[0]);
    let vol = Math.max(0, Math.min(1, (opts.vol ?? 1) * def.vol));
    if (vol <= 0) return false;
    // Позиционные звуки тише по дистанции и панорамируются по камере (в записи — по оператору)
    const spatial = this._spatial(opts.pos);
    if (spatial) vol *= spatial.gain;
    if (vol <= 0.0005) return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = vol;
      let out = this.sfxBus;
      if (spatial && Math.abs(spatial.pan) > 0.02 && typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.value = spatial.pan;
        panner.connect(this.sfxBus);
        out = panner;
      }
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
        src.connect(shelf).connect(shaper).connect(post).connect(gain).connect(out);
      } else if (opts.lowpass > 0) {
        // Присед и тихий шаг: срезаем верх, шаг звучит глуше
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = Math.max(120, Math.min(16000, opts.lowpass));
        lp.Q.value = 0.7;
        src.connect(lp).connect(gain).connect(out);
      } else {
        src.connect(gain).connect(out);
      }
      src.start(0);
      return true;
    } catch {
      /* звук не повод ронять игру */
      return false;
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
   * Взрыв из меню: один плотный низкий «бум» без звона и пластмассового треска.
   * Фронт-щелчок, шипящий рёв с уходом фильтра от 2400 до 60 Гц, сабовый подхват,
   * среднечастотный удар, треск комьев и пыльный хвост. Все слои идут через
   * компрессор, чтобы пик не резал уши, а хвост не терялся за фронтом.
   * Синтезируется на лету, чтобы пасхалка звучала сразу по клику.
   */
  synthExplosion(opts = {}) {
    const s = this._synthStart(opts);
    if (!s) return;
    const { ctx, out, vol } = s;
    // Шина взрыва с компрессором: плотный лимитированный удар
    let bus = out;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 14;
      comp.ratio.value = 9;
      comp.attack.value = 0.002;
      comp.release.value = 0.3;
      comp.connect(out);
      bus = comp;
    }
    // Резкий фронт: короткий щелчок по верхам, слышен первым
    this._noiseBurst(ctx, bus, { dur: 0.05, freq: 5200, sweepTo: 1200, q: 0.4, type: 'lowpass', vol: vol * 0.6, attack: 0.001, curve: 2.4 });
    // Главный рёв: шум падает по частоте с 2400 до 58 Гц и держится телом
    this._boomNoise(ctx, bus, { dur: 1.7, freq: 2400, sweepTo: 58, q: 0.55, type: 'lowpass', vol: vol * 1.0, attack: 0.012, body: 0.2, bodyK: 0.34 });
    // Средний удар: короткий хлёсткий «бах» без металлического призвука
    this._boomNoise(ctx, bus, { dur: 0.42, freq: 880, sweepTo: 120, q: 1.05, type: 'lowpass', vol: vol * 0.62, attack: 0.004, body: 0.38, bodyK: 0.3 });
    // Сабовый толчок и длинный подземный раскат
    this._toneSweep(ctx, bus, { from: 112, to: 27, dur: 1.05, vol: vol * 0.85, delay: 0 });
    this._toneSweep(ctx, bus, { from: 58, to: 20, dur: 1.9, vol: vol * 0.5, delay: 0.04 });
    // Треск разлетающихся комьев: короткие зёрна средних частот
    for (let i = 0; i < 9; i += 1) {
      const d = 0.09 + Math.random() * 1.05;
      this._noiseBurst(ctx, bus, {
        dur: 0.03 + Math.random() * 0.045,
        freq: 900 + Math.random() * 1900,
        sweepTo: 320 + Math.random() * 420,
        q: 1.4,
        vol: vol * (0.08 + Math.random() * 0.1),
        attack: 0.002,
        delay: d,
        curve: 1.7,
      });
    }
    // Пыльный хвост: широкий шорох песка после вспышки
    this._boomNoise(ctx, bus, { dur: 1.9, freq: 1500, sweepTo: 220, q: 0.65, type: 'bandpass', vol: vol * 0.16, attack: 0.32, delay: 0.36, body: 0.5, bodyK: 0.45 });
  }

  /**
   * Шумовой слой взрыва из одного общего буфера белого шума: фильтр с уходом по
   * частоте и огибающая с быстрой атакой, телом и хвостом. Буфер создаётся один раз
   * на контекст, поэтому серия взрывов на титуле не плодит мусор.
   */
  _boomNoise(ctx, out, opts = {}) {
    const {
      dur = 0.6, freq = 1600, sweepTo = 80, q = 0.6, type = 'lowpass',
      vol = 0.5, attack = 0.008, delay = 0, body = 0.3, bodyK = 0.35,
    } = opts;
    const now = ctx.currentTime + delay;
    if (!this._boomBuf || this._boomBuf.sampleRate !== ctx.sampleRate) {
      const len = Math.max(1, Math.floor(ctx.sampleRate * 2.4));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      this._boomBuf = buf;
      this._boomBufRate = ctx.sampleRate;
    }
    const src = ctx.createBufferSource();
    src.buffer = this._boomBuf;
    src.loop = true;
    const offset = Math.random() * 1.2;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(30, freq), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, sweepTo), now + dur * 0.85);
    const g = ctx.createGain();
    const tA = Math.min(dur * 0.6, attack);
    const tB = tA + Math.max(0.01, (dur - tA) * body);
    const peak = Math.max(0.0003, vol);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + tA);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * bodyK), now + tB);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter).connect(g).connect(out);
    src.start(now, offset);
    src.stop(now + dur + 0.03);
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
    let out = this.sfxBus || (ctx && ctx.destination);
    if (!ctx || !out) return null;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    let vol = Math.max(0, Math.min(1, opts.vol ?? 1));
    if (vol <= 0) return null;
    // Синтез тоже умеет позиционно: тише по дистанции и панорама по камере
    const sp = this._spatial(opts.pos);
    if (sp) {
      vol *= sp.gain;
      if (vol <= 0.0005) return null;
      if (Math.abs(sp.pan) > 0.02 && typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.value = sp.pan;
        panner.connect(out);
        out = panner;
      }
    }
    return { ctx, out, vol };
  }

  /**
   * Трусливый визг сдавшегося крокодила: три коротких высоких «и-и-у» с дрожью,
   * как у перепуганного щенка — слышно, что он окончательно сдался и удирает.
   */
  synthYelp(opts = {}) {
    const baseVol = Math.max(0, Math.min(1, opts.vol ?? 0.7));
    const s = this._synthStart({ vol: baseVol, pos: opts.pos });
    if (!s) return;
    const { ctx, out, vol } = s;
    const now = ctx.currentTime;
    const yelps = [
      { at: 0, dur: 0.34, f0: 560, f1: 1180, f2: 300, gain: 1 },
      { at: 0.26, dur: 0.26, f0: 700, f1: 1320, f2: 430, gain: 0.72 },
      { at: 0.47, dur: 0.2, f0: 660, f1: 1040, f2: 360, gain: 0.45 },
    ];
    try {
      for (const y of yelps) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(y.f0, now + y.at);
        osc.frequency.exponentialRampToValueAtTime(y.f1, now + y.at + 0.06);
        osc.frequency.exponentialRampToValueAtTime(y.f2, now + y.at + y.dur);
        // Дрожь в голосе: визг срывается, как у перепуганного зверька
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(13, now + y.at);
        lfoGain.gain.setValueAtTime(38, now + y.at);
        lfo.connect(lfoGain).connect(osc.frequency);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now + y.at);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * y.gain * 0.62), now + y.at + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, now + y.at + y.dur);
        osc.connect(g).connect(out);
        osc.start(now + y.at);
        osc.stop(now + y.at + y.dur + 0.03);
        lfo.start(now + y.at);
        lfo.stop(now + y.at + y.dur + 0.03);
      }
    } catch {
      /* визг не повод ронять игру */
    }
  }

  /**
   * Песок в пасть/на морду: сухое недовольное отплёвывание «пф-кха» —
   * два резких шумовых выдоха и короткое кряхтение. Отличается от мокрого «бвэ» на говно.
   */
  synthCrocSpit(opts = {}) {
    const s = this._synthStart(opts);
    if (!s) return;
    const { ctx, out, vol } = s;
    const rate = opts.rate ?? 1;
    try {
      // Первый фырк: песок вылетает из пасти
      this._noiseBurst(ctx, out, { dur: 0.13, freq: 2400 * rate, sweepTo: 700 * rate, q: 1.1, type: 'bandpass', vol: vol * 0.55, attack: 0.006, curve: 1.2 });
      this._noiseBurst(ctx, out, { dur: 0.1, freq: 1400 * rate, sweepTo: 420 * rate, q: 0.9, type: 'bandpass', vol: vol * 0.34, attack: 0.006, delay: 0.03, curve: 1.3 });
      // Второй короткий «кха» — откашливается
      this._noiseBurst(ctx, out, { dur: 0.11, freq: 1700 * rate, sweepTo: 500 * rate, q: 1.3, type: 'bandpass', vol: vol * 0.4, attack: 0.008, delay: 0.15, curve: 1.4 });
      // Недовольное кряхтение внизу
      this._toneSweep(ctx, out, { from: 165 * rate, to: 78 * rate, dur: 0.16, vol: vol * 0.3, type: 'triangle', delay: 0.02 });
      this._toneSweep(ctx, out, { from: 140 * rate, to: 70 * rate, dur: 0.12, vol: vol * 0.22, type: 'triangle', delay: 0.16 });
    } catch {
      /* звук не повод ронять игру */
    }
  }

  /**
   * Говно в пасть или по морде: мокрое брезгливое «бвэ» с чавком и злой
   * утробный рык сквозь зубы. Совсем не похоже на сухой песочный фырк.
   */
  synthCrocYuck(opts = {}) {
    const s = this._synthStart(opts);
    if (!s) return;
    const { ctx, out, vol } = s;
    const rate = opts.rate ?? 1;
    try {
      // Мокрый чавк-шлепок
      this._noiseBurst(ctx, out, { dur: 0.24, freq: 520 * rate, sweepTo: 130 * rate, q: 1.8, type: 'lowpass', vol: vol * 0.62, attack: 0.01, curve: 1.1 });
      this._noiseBurst(ctx, out, { dur: 0.15, freq: 300 * rate, sweepTo: 90 * rate, q: 4.5, type: 'bandpass', vol: vol * 0.44, attack: 0.012, delay: 0.09 });
      this._toneSweep(ctx, out, { from: 210 * rate, to: 55 * rate, dur: 0.26, vol: vol * 0.4, type: 'triangle' });
      // Злой утробный рык
      this._distTone(ctx, out, { from: 105 * rate, to: 44 * rate, dur: 0.55, vol: vol * 0.55, drive: 7, cutoff: 520, attack: 0.02 });
      this._noiseBurst(ctx, out, { dur: 0.34, freq: 900 * rate, sweepTo: 260 * rate, q: 1.2, type: 'bandpass', vol: vol * 0.24, attack: 0.04, delay: 0.08, curve: 1.3 });
    } catch {
      /* звук не повод ронять игру */
    }
  }

  /**
   * Шаг по песку: только живые сэмплы Fantozzi's Footsteps (CC0, 6 вариантов).
   * Никакого синтеза; в приседе тише и чуть глуше, чтобы не выдавать игрока.
   */
  synthStep(opts = {}) {
    const soft = !!opts.soft;
    const baseVol = Math.max(0, Math.min(1, opts.vol ?? 0.62));
    this.lastPlayed.step = performance.now();
    this.stepCount = (this.stepCount || 0) + 1;
    const rate = (opts.rate ?? 1) * (soft ? 0.94 : 0.97 + Math.random() * 0.07);
    this.play('step', {
      vol: baseVol * (soft ? 0.68 : 1),
      rate,
      // Мягкий срез верха, чтобы песок шуршал, а не резал уши; в приседе ещё глуше
      lowpass: soft ? 1400 : 4200,
      minGap: 0,
      pos: opts.pos,
    });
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

  _saveSoundPrefs() {
    try {
      localStorage.setItem(SOUND_PREFS_KEY, JSON.stringify({ muted: this.muted, musicMuted: this.musicMuted }));
    } catch {
      /* память недоступна — просто не сохраняем */
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.stopVoice();
    this._saveSoundPrefs();
    return this.muted;
  }

  /** Отдельная кнопка музыки: глушит только фоновые циклы (музыка и эмбиент), звуки остаются. */
  toggleMusic() {
    this.musicMuted = !this.musicMuted;
    // Ручное включение музыки после пасхалки тоже возвращает её
    if (!this.musicMuted && this.musicStopped) this.musicStopped = false;
    this._applyLoopVolumes();
    this._saveSoundPrefs();
    return this.musicMuted;
  }
}
