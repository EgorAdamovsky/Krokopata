import { VOICE, voiceMeta } from './voice.js';
import { getLang } from './i18n.js';

const BASE = `${import.meta.env.BASE_URL}audio/`;
// Настройки звука переживают перезагрузку страницы
const SOUND_PREFS_KEY = 'krokopata.sound.v1';

// Процессор-ответвитель для записи ролика: отдаёт сырые сэмплы моно в главный поток
// блоками по 2048 кадров вместе с временем аудиоконтекста начала блока. По этим
// временам ClipRecorder склеивает AAC ровно в такт с картинкой.
const PCM_TAP_CODE = `
class KrokPcmTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 2048;
    this.buf = new Float32Array(this.size);
    this.n = 0;
    this.tStart = 0;
    this.port.onmessage = (e) => {
      if (e.data && e.data.flush) this._flush();
    };
  }
  _flush() {
    if (this.n > 0) {
      const d = this.buf.slice(0, this.n);
      this.port.postMessage({ t: this.tStart, data: d }, [d.buffer]);
    }
    this.buf = new Float32Array(this.size);
    this.n = 0;
  }
  process(inputs) {
    const inp = inputs[0];
    const nCh = inp && inp.length ? inp.length : 0;
    if (this.n === 0) this.tStart = currentTime;
    for (let i = 0; i < 128; i++) {
      let s = 0;
      if (nCh) {
        for (let c = 0; c < nCh; c++) s += inp[c][i];
        if (nCh > 1) s /= nCh;
      }
      this.buf[this.n++] = s;
      if (this.n === this.size) {
        const d = this.buf;
        this.port.postMessage({ t: this.tStart, data: d }, [d.buffer]);
        this.buf = new Float32Array(this.size);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('krok-pcm-tap', KrokPcmTap);
`;

const SFX_DEFS = {
  // Свист лопаты: две настоящие записи палки/предмета в воздухе (CC0, freesound)
  swing: [
    { file: 'swing-whoosh.mp3', vol: 0.5, rate: [0.9, 1.05] },
    { file: 'swing-whoosh-2.mp3', vol: 0.5, rate: [0.9, 1.05] },
  ],
  dodge: [
    { file: 'swing-whoosh.mp3', vol: 0.55, rate: [1.32, 1.5] },
    { file: 'swing-whoosh-2.mp3', vol: 0.55, rate: [1.32, 1.5] },
  ],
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
  // Всё ниже: настоящие записи и их монтаж (CC0, freesound), без синтеза на лету
  dig: [
    { file: 'shovel-dig-1.mp3', vol: 0.85, rate: [0.94, 1.06] },
    { file: 'shovel-dig-2.mp3', vol: 0.85, rate: [0.94, 1.06] },
  ],
  squelch: [
    { file: 'mud-squelch-1.mp3', vol: 0.8, rate: [0.92, 1.05] },
    { file: 'mud-squelch-2.mp3', vol: 0.8, rate: [0.92, 1.05] },
  ],
  thud: [{ file: 'body-thud.mp3', vol: 0.95, rate: [0.88, 1.0] }],
  critCue: [{ file: 'bell-ting.mp3', vol: 0.62, rate: [0.97, 1.03] }],
  slowIn: [{ file: 'deep-whoosh.mp3', vol: 0.82, rate: [0.94, 1.02] }],
  counterBoom: [{ file: 'counter-boom.mp3', vol: 1.0, rate: [0.9, 0.98] }],
  uiClick: [{ file: 'ui-click.mp3', vol: 0.5, rate: [0.94, 1.04] }],
  uiClickBig: [{ file: 'ui-click.mp3', vol: 0.64, rate: [0.72, 0.78] }],
  fanfare: [{ file: 'trailer-fanfare.mp3', vol: 0.82, rate: [1, 1] }],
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
      /* приватный режим или битые данные: стартуем со звуком */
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
    // Активная камера для позиционного звука (в записи с оператора: его камера)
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
    // Заранее готовим PCM-ответвитель, чтобы первая же запись ролика началась без задержки
    if (ctx && ctx.audioWorklet) this.preparePcmTap().catch(() => {});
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
   * по её повороту (влево/вправо). Без pos или камеры возвращает null: звук как раньше.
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
    // Горизонтальные оси камеры: right это первый столбец, forward это минус третий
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
    // Позиционные звуки тише по дистанции и панорамируются по камере (в записи по оператору)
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
        // Мягкий/приглушённый звук: срезаем верх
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

  /** Петля сглаженного шума для тихого гула линии камеры наблюдения: генерируется один раз. */
  _cctvHissBuf(ctx) {
    try {
      const sr = ctx.sampleRate || 44100;
      if (this._cctvHiss && this._cctvHiss.sampleRate === sr) return this._cctvHiss;
      const len = Math.floor(sr * 1.6);
      const buf = ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i += 1) {
        // Сильно сглаженный шум: ровный тихий гул, без «шшш» и щелчков
        const w = Math.random() * 2 - 1;
        last = last * 0.82 + w * 0.18;
        d[i] = last;
      }
      this._cctvHiss = buf;
      return buf;
    } catch {
      return null;
    }
  }

  /**
   * Включить запись звука в ролик (п.16): в дорожку идут только эффекты,
   * шаги, удары, песок и прочие звуки с шины sfxBus. Фоновая музыка и эмбиент
   * (loopBus) в ролик не пишутся. Возвращает объект с дорожкой track.
   * opts.cctv — сразу включить «глухой» тракт камеры наблюдения: звук будто
   * издалека (полоса ~190–2300 Гц, тише) и с тихим низкочастотным гулом линии.
   */
  beginCapture(opts = {}) {
    const ctx = this._makeCtx();
    if (!ctx || !this.sfxBus) return null;
    if (this.capture) this.endCapture();
    try {
      const dest = ctx.createMediaStreamDestination();
      // Прямой тракт: чистая дорожка эффектов и голоса (оператор, налобная, кинокамера)
      const gain = ctx.createGain();
      gain.gain.value = 1;
      this.sfxBus.connect(gain);
      if (this.voiceBus) this.voiceBus.connect(gain);
      gain.connect(dest);
      // Тракт наблюдения: те же шины, но через полосу «телефонной линии» и тише
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2300;
      lp.Q.value = 0.6;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 190;
      hp.Q.value = 0.5;
      const cctvIn = ctx.createGain();
      cctvIn.gain.value = 0.5;
      const cctvOut = ctx.createGain();
      cctvOut.gain.value = 0;
      this.sfxBus.connect(lp);
      if (this.voiceBus) this.voiceBus.connect(lp);
      lp.connect(hp);
      hp.connect(cctvIn);
      cctvIn.connect(cctvOut);
      cctvOut.connect(dest);
      // Фон линии: тихий низкочастотный гул «дальней камеры», только в тракте наблюдения.
      // Раньше здесь было высокочастотное шипение 1700 Гц на слух как шум в ушах — срезаем верх.
      let hiss = null;
      const hissBuf = this._cctvHissBuf(ctx);
      if (hissBuf) {
        hiss = ctx.createBufferSource();
        hiss.buffer = hissBuf;
        hiss.loop = true;
        const hpf = ctx.createBiquadFilter();
        hpf.type = 'lowpass';
        hpf.frequency.value = 420;
        hpf.Q.value = 0.7;
        const hgain = ctx.createGain();
        hgain.gain.value = 0.004;
        hiss.connect(hpf);
        hpf.connect(hgain);
        hgain.connect(cctvOut);
        try {
          hiss.start();
        } catch {
          hiss = null;
        }
      }
      const track = dest.stream.getAudioTracks()[0] || null;
      if (!track) {
        this._dropCaptureNodes({ gain, lp, cctvIn, cctvOut, hiss });
        return null;
      }
      const capture = { dest, gain, track, lp, hp, cctvIn, cctvOut, hiss, cctv: false };
      this.capture = capture;
      if (opts && opts.cctv) this.setCaptureCctv(true);
      return this.capture;
    } catch {
      this.capture = null;
      return null;
    }
  }

  /**
   * Захват сырого PCM для WebCodecs-записи MP4 (AAC). Тот же тракт, что и в
   * beginCapture (эффекты и голос, тихий «глухой» тракт для камеры наблюдения),
   * но вместо MediaStreamDestination — AudioWorklet-ответвитель, который отдаёт
   * блоки сэмплов с временем аудиоконтекста. Возвращает capture с onBlock/flush.
   */
  beginPcmCapture(opts = {}, onBlock = null) {
    const ctx = this._makeCtx();
    if (!ctx || !this.sfxBus || !ctx.audioWorklet) return null;
    if (this.capture) this.endCapture();
    const token = (this._captureToken || 0) + 1;
    this._captureToken = token;
    try {
      // Граф захвата строим сразу, синхронно: тракт наблюдения и его гул готовы
      // с первой миллисекунды, а ворклет-ответвитель подключается чуть позже
      // (модуль AudioWorklet уже предзагружен в unlock, так что это почти мгновенно)
      const gain = ctx.createGain();
      gain.gain.value = 1;
      this.sfxBus.connect(gain);
      if (this.voiceBus) this.voiceBus.connect(gain);
      // Тракт наблюдения: полоса «телефонной линии» и тихий гул, как в beginCapture
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2300;
      lp.Q.value = 0.6;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 190;
      hp.Q.value = 0.5;
      const cctvIn = ctx.createGain();
      cctvIn.gain.value = 0.5;
      const cctvOut = ctx.createGain();
      cctvOut.gain.value = 0;
      this.sfxBus.connect(lp);
      if (this.voiceBus) this.voiceBus.connect(lp);
      lp.connect(hp);
      hp.connect(cctvIn);
      cctvIn.connect(cctvOut);
      let hiss = null;
      const hissBuf = this._cctvHissBuf(ctx);
      if (hissBuf) {
        hiss = ctx.createBufferSource();
        hiss.buffer = hissBuf;
        hiss.loop = true;
        const hpf = ctx.createBiquadFilter();
        hpf.type = 'lowpass';
        hpf.frequency.value = 420;
        hpf.Q.value = 0.7;
        const hgain = ctx.createGain();
        hgain.gain.value = 0.004;
        hiss.connect(hpf);
        hpf.connect(hgain);
        hgain.connect(cctvOut);
        try {
          hiss.start();
        } catch {
          hiss = null;
        }
      }
      const gate = ctx.createGain();
      gate.gain.value = 1;
      gain.connect(gate);
      cctvOut.connect(gate);
      const capture = {
        dest: null,
        gain,
        track: null,
        sampleRate: ctx.sampleRate,
        ctxTime0: ctx.currentTime,
        lp,
        hp,
        cctvIn,
        cctvOut,
        hiss,
        gate,
        tap: null,
        silent: null,
        cctv: false,
        onBlock,
        flush: () => {
          try {
            if (capture.tap) capture.tap.port.postMessage({ flush: true });
          } catch {
            /* узел уже отключён */
          }
        },
      };
      this.capture = capture;
      if (opts && opts.cctv) this.setCaptureCctv(true);
      const connectTap = () => {
        if (this.capture !== capture || this._captureToken !== token) return;
        // Не ждём resume(): если контекст ещё спит, ворклет начнёт слать сэмплы,
        // как только контекст разбудят (первый звук или жест игрока)
        if (ctx.state === 'suspended' && ctx.resume) {
          try {
            const p = ctx.resume();
            if (p && p.catch) p.catch(() => {});
          } catch {
            /* контекст разбудит первый звук */
          }
        }
        try {
          const tap = new AudioWorkletNode(ctx, 'krok-pcm-tap', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [1],
            channelCount: 2,
            channelCountMode: 'explicit',
            channelInterpretation: 'speakers',
          });
          // Тянуть граф должен выход к destination; он беззвучный, в колонки этот тракт не идёт
          const silent = ctx.createGain();
          silent.gain.value = 0;
          capture.gate.connect(tap);
          tap.connect(silent);
          silent.connect(ctx.destination);
          capture.tap = tap;
          capture.silent = silent;
          tap.port.onmessage = (e) => {
            if (this.capture !== capture) return;
            const d = e.data;
            if (d && d.data && capture.onBlock) capture.onBlock(d);
          };
        } catch {
          /* без ответвителя запишется только видео */
        }
      };
      // Модуль ворклета уже предзагружен при первом звуке — подключаем ответвитель синхронно,
      // иначе тяжёлый startShift (компиляция шейдеров) задержит микротаск и начало ролика
      // останется без звука. Если модуль ещё грузится, подключим его по готовности.
      if (ctx.__krokPcmTap) connectTap();
      else this.preparePcmTap().then((loaded) => { if (loaded) connectTap(); }).catch(() => {});
      return capture;
    } catch {
      this.capture = null;
      return null;
    }
  }

  /** Загрузить модуль AudioWorklet для записи PCM (один раз на аудиоконтекст). */
  async preparePcmTap() {
    const ctx = this.ctx || this._makeCtx();
    if (!ctx || !ctx.audioWorklet) return false;
    if (ctx.__krokPcmTap) return true;
    if (!ctx.__krokPcmTapLoad) {
      const url = URL.createObjectURL(new Blob([PCM_TAP_CODE], { type: 'application/javascript' }));
      ctx.__krokPcmTapLoad = ctx.audioWorklet
        .addModule(url)
        .then(() => {
          ctx.__krokPcmTap = true;
          return true;
        })
        .catch(() => false)
        .finally(() => {
          URL.revokeObjectURL(url);
        });
    }
    try {
      return await ctx.__krokPcmTapLoad;
    } catch {
      return false;
    }
  }

  /** Пауза записи: приглушить тракт захвата, чтобы на границе паузы не было щелчка. */
  setPcmGate(on) {
    const c = this.capture;
    if (!c || !c.gate) return;
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      const g = c.gate.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(on ? 1 : 0, now + 0.015);
    } catch {
      /* узел уже отключён */
    }
  }

  /** Переключить звук записи между прямым трактом и «глухим» трактом камеры наблюдения. */
  setCaptureCctv(on) {
    const c = this.capture;
    if (!c || !c.cctvOut) return;
    const want = !!on;
    if (c.cctv === want) return;
    c.cctv = want;
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      const ramp = 0.06;
      const direct = c.gain.gain;
      const cctv = c.cctvOut.gain;
      direct.cancelScheduledValues(now);
      cctv.cancelScheduledValues(now);
      direct.setValueAtTime(direct.value, now);
      cctv.setValueAtTime(cctv.value, now);
      direct.linearRampToValueAtTime(want ? 0 : 1, now + ramp);
      cctv.linearRampToValueAtTime(want ? 1 : 0, now + ramp);
    } catch {
      try {
        c.gain.gain.value = want ? 0 : 1;
        c.cctvOut.gain.value = want ? 1 : 0;
      } catch {
        /* уже отключено */
      }
    }
  }

  /** Отключить и остановить все узлы тракта записи. */
  _dropCaptureNodes(c) {
    const cut = (node, target) => {
      if (!node) return;
      try {
        if (target) node.disconnect(target);
        else node.disconnect();
      } catch {
        /* уже отключено */
      }
    };
    cut(this.sfxBus, c.gain);
    if (this.voiceBus) cut(this.voiceBus, c.gain);
    cut(c.gain);
    cut(this.sfxBus, c.lp);
    if (this.voiceBus) cut(this.voiceBus, c.lp);
    cut(c.lp);
    cut(c.hp);
    cut(c.cctvIn);
    cut(c.cctvOut);
    if (c.hiss) {
      try {
        c.hiss.stop();
      } catch {
        /* уже остановлен */
      }
      cut(c.hiss);
    }
    // Ответвитель PCM (WebCodecs-запись)
    if (c.tap) {
      try {
        c.tap.port.onmessage = null;
      } catch {
        /* порт уже закрыт */
      }
      cut(c.gate, c.tap);
      cut(c.tap, c.silent);
      cut(c.tap);
    }
    if (c.silent) cut(c.silent);
    cut(c.gate);
  }

  endCapture() {
    // Сбрасываем токен: незавершённый beginPcmCapture после await уже не подключится
    this._captureToken = (this._captureToken || 0) + 1;
    const c = this.capture;
    if (!c) return;
    this.capture = null;
    this._dropCaptureNodes(c);
  }

  /** Щелчок интерфейса: настоящий короткий клик кнопки (CC0), для крупных кнопок ниже тоном. */
  uiClick(opts = {}) {
    if (this.muted) return;
    if (!this.unlocked) this.unlock();
    const vol = Math.max(0, Math.min(1.5, opts.vol ?? 1));
    // В опциях uiClick vol задают как долю от 0.5: сохраняем прежнюю громкость меню
    this.play(opts.big ? 'uiClickBig' : 'uiClick', { vol: vol * 2, minGap: 0 });
  }

  /** Вход в супер-слоу-мо: настоящий низкий «вдох»-вууш (CC0). */
  synthSlowIn(opts = {}) {
    this.play('slowIn', { vol: opts.vol ?? 0.8, pos: opts.pos, minGap: 0 });
  }

  /** Импакт контратаки: записанный тяжёлый удар плюс металлический бонк штыка. */
  synthCounterBoom(opts = {}) {
    const vol = opts.vol ?? 1;
    this.play('counterBoom', { vol, pos: opts.pos, minGap: 0 });
    this.play('bonk', { vol: vol * 0.55, rate: 1.5, pos: opts.pos, minGap: 0 });
  }

  /** Взрыв из меню: настоящий записанный взрыв (CC0), если файл ещё не готов, play сам его догрузит. */
  synthExplosion(opts = {}) {
    this.play('explosion', { vol: opts.vol ?? 1, minGap: 0, pos: opts.pos });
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
   * Обиженный вой сдавшегося крокодила: низкое утробное «у-у-у-оу» с дрожью —
   * большой зверь расстроенно скулит и удирает. Не визг щенка: основа в низкой
   * середине (120–215 Гц) через дисторшн и глухой фильтр, с коротким всхлипом в конце.
   */
  synthYelp(opts = {}) {
    const baseVol = Math.max(0, Math.min(1, opts.vol ?? 0.7));
    const s = this._synthStart({ vol: baseVol, pos: opts.pos });
    if (!s) return;
    const { ctx, out, vol } = s;
    const now = ctx.currentTime;
    // «У-у-у» с подъёмом и спадом и второй короткий всхлип
    const moans = [
      { at: 0, dur: 0.56, f0: 118, f1: 208, f2: 92, gain: 1 },
      { at: 0.44, dur: 0.34, f0: 150, f1: 178, f2: 78, gain: 0.6 },
    ];
    try {
      for (const m of moans) {
        // Мягкий горловой вой: только синус и треугольник, без пилы и перегрузки —
        // раньше пила через tanh давала резкий гудок, который резал ухо
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(m.f0, now + m.at);
        osc.frequency.exponentialRampToValueAtTime(m.f1, now + m.at + m.dur * 0.32);
        osc.frequency.exponentialRampToValueAtTime(m.f2, now + m.at + m.dur);
        // Второй голос на квинту ниже и тише: вой звучит как глотка, а не как свисток
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(m.f0 * 0.5, now + m.at);
        sub.frequency.exponentialRampToValueAtTime(m.f1 * 0.5, now + m.at + m.dur * 0.32);
        sub.frequency.exponentialRampToValueAtTime(m.f2 * 0.5, now + m.at + m.dur);
        // Дрожь в голосе: вой срывается от обиды
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(6.2, now + m.at);
        lfoGain.gain.setValueAtTime(7, now + m.at);
        lfo.connect(lfoGain).connect(osc.frequency);
        lfo.connect(lfoGain).connect(sub.frequency);
        // Глухой фильтр: верх срезан почти полностью, пиков в спектре нет
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(760, now + m.at);
        lp.frequency.exponentialRampToValueAtTime(380, now + m.at + m.dur);
        lp.Q.value = 0.7;
        const g = ctx.createGain();
        // Тише прежнего втрое: вой слышно, но он не перекрывает бой
        const peak = Math.max(0.0002, vol * m.gain * 0.2);
        g.gain.setValueAtTime(0.0001, now + m.at);
        g.gain.exponentialRampToValueAtTime(peak, now + m.at + 0.09);
        g.gain.setValueAtTime(peak, now + m.at + m.dur * 0.35);
        g.gain.exponentialRampToValueAtTime(0.0001, now + m.at + m.dur);
        const subG = ctx.createGain();
        subG.gain.value = 0.55;
        osc.connect(lp).connect(g).connect(out);
        sub.connect(subG).connect(lp);
        osc.start(now + m.at);
        osc.stop(now + m.at + m.dur + 0.03);
        sub.start(now + m.at);
        sub.stop(now + m.at + m.dur + 0.03);
        lfo.start(now + m.at);
        lfo.stop(now + m.at + m.dur + 0.03);
      }
      // Тихий выдох-фырк после воя: сдался и отступил
      this._noiseBurst(ctx, out, { dur: 0.16, freq: 520, sweepTo: 180, q: 1.2, type: 'lowpass', vol: vol * 0.22, attack: 0.02, delay: 0.72, curve: 1.3 });
    } catch {
      /* вой не повод ронять игру */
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
   * Никакого синтеза; мягкий вариант тише и чуть глуше.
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
      // Мягкий срез верха, чтобы песок шуршал, а не резал уши; у мягкого шага ещё глуше
      lowpass: soft ? 1400 : 4200,
      minGap: 0,
      pos: opts.pos,
    });
  }

  /** Черпание песка лопатой: две настоящие записи штыка в песке и гравии (CC0). */
  synthDig(opts = {}) {
    this.play('dig', { vol: opts.vol ?? 0.85, rate: opts.rate, pos: opts.pos, minGap: 0 });
  }

  /** Чавкающий шлепок: настоящие записи слизи и мокрого удара (CC0). */
  synthSquelch(opts = {}) {
    this.play('squelch', { vol: opts.vol ?? 0.8, rate: opts.rate, pos: opts.pos, minGap: 0 });
  }

  /**
   * Сочный укус по герою: записанный щелчок пасти, вскрик и мокрый чавк, поверх —
   * низкий удар, мясистый хруст и костяной скрип. Слышно, что крокодил реально
   * вцепился зубами, а не просто «ойкнул» герой.
   */
  synthBiteHero(opts = {}) {
    const baseVol = Math.max(0, Math.min(1, opts.vol ?? 1));
    const r = opts.rate ?? 1;
    // Записанные слои: щелчок пасти, вскрик героя, мокрый чавк
    this.play('snap', { vol: baseVol * 1.15, rate: r * (0.86 + Math.random() * 0.08), pos: opts.pos, minGap: 0 });
    this.play('hurt', { vol: baseVol, rate: r * (0.9 + Math.random() * 0.08), pos: opts.pos, minGap: 0 });
    this.play('squelch', { vol: baseVol * 0.95, rate: r * (0.82 + Math.random() * 0.12), pos: opts.pos, minGap: 0 });
    const s = this._synthStart({ vol: baseVol, pos: opts.pos });
    if (!s) return;
    const { ctx, out, vol } = s;
    try {
      // Мясистый шлепок-прокус: низкий шумовой удар
      this._noiseBurst(ctx, out, { dur: 0.16, freq: 640 * r, sweepTo: 140 * r, q: 1.4, type: 'lowpass', vol: vol * 0.78, attack: 0.004, curve: 1.1 });
      // Мокрый разрыв: влажный чавк в середине
      this._noiseBurst(ctx, out, { dur: 0.2, freq: 900 * r, sweepTo: 230 * r, q: 2.6, type: 'bandpass', vol: vol * 0.58, attack: 0.008, delay: 0.035, curve: 1.3 });
      // Костяной хруст сверху: два коротких щелчка
      this._noiseBurst(ctx, out, { dur: 0.085, freq: 3200 * r, sweepTo: 1400 * r, q: 1.1, type: 'bandpass', vol: vol * 0.36, attack: 0.003, delay: 0.018, curve: 1.6 });
      this._noiseBurst(ctx, out, { dur: 0.07, freq: 2400 * r, sweepTo: 900 * r, q: 1.3, type: 'bandpass', vol: vol * 0.28, attack: 0.003, delay: 0.11, curve: 1.5 });
      // Низкий удар в грудь: от него и «сочность», и вес
      this._toneSweep(ctx, out, { from: 145 * r, to: 42 * r, dur: 0.24, vol: vol * 0.55, type: 'triangle' });
      this._distTone(ctx, out, { from: 90 * r, to: 38 * r, dur: 0.3, vol: vol * 0.34, drive: 5, cutoff: 360, attack: 0.006 });
    } catch {
      /* звук не повод ронять игру */
    }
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

  /** Удар телом о песок: настоящая запись тяжёлого падения (CC0), power 0..1 задаёт силу. */
  synthThud(opts = {}) {
    const power = Math.max(0, Math.min(1, opts.power ?? 1));
    this.play('thud', {
      vol: (opts.vol ?? 1) * (0.55 + 0.45 * power),
      rate: opts.rate,
      pos: opts.pos,
      minGap: 0,
    });
  }

  /** Короткий звонкий тик: крокодил промахнулся, открылось окно крита (запись колокольчика). */
  synthCritCue(opts = {}) {
    this.play('critCue', { vol: opts.vol ?? 0.6, rate: opts.rate, pos: opts.pos, minGap: 0 });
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
      /* память недоступна: просто не сохраняем */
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
