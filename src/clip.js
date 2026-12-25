import { clamp, formatScore } from './config.js';

// Запись ролика для TikTok: друг-оператор снимает игрока со стороны, кадр
// обрезается под вертикаль 9:16, поверх дорисовывается интерфейс эфира,
// а на выходе получается готовый видеофайл со звуком (простой бит).
// Пишутся сразу четыре варианта: с интерфейсом и без, с музыкой и без неё.
const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
];

// Порядок важен: первый готовый вариант становится главным (с HUD и музыкой)
const VARIANT_IDS = ['hudMusic', 'hud', 'cleanMusic', 'clean'];

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  if (typeof MediaRecorder.isTypeSupported !== 'function') return '';
  for (const m of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* проверяем следующий */
    }
  }
  return '';
}

function compact(n) {
  const v = Math.max(0, Math.round(n || 0));
  if (v >= 1000000) return `${(v / 1000000).toFixed(1).replace('.', ',')}M`;
  if (v >= 10000) return `${(v / 1000).toFixed(0)}K`;
  return formatScore(v);
}

function fitText(ctx, text, maxW) {
  let s = String(text || '');
  if (ctx.measureText(s).width <= maxW) return s;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

// Векторная лопата для оверлея ролика: эмодзи лопаты есть не во всех шрифтах
function drawShovelIcon(ctx, cx, cy, size, color) {
  const u = size / 64;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(u, u);
  ctx.translate(-32, -34);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(22, 6);
  ctx.lineTo(42, 6);
  ctx.quadraticCurveTo(46, 6, 46, 10);
  ctx.lineTo(46, 16);
  ctx.quadraticCurveTo(46, 20, 42, 20);
  ctx.lineTo(36, 20);
  ctx.lineTo(36, 24);
  ctx.lineTo(28, 24);
  ctx.lineTo(28, 20);
  ctx.lineTo(22, 20);
  ctx.quadraticCurveTo(18, 20, 18, 16);
  ctx.lineTo(18, 10);
  ctx.quadraticCurveTo(18, 6, 22, 6);
  ctx.closePath();
  ctx.rect(26, 10, 12, 5);
  ctx.moveTo(29, 24);
  ctx.lineTo(35, 24);
  ctx.lineTo(35, 40);
  ctx.lineTo(29, 40);
  ctx.closePath();
  ctx.moveTo(21, 39);
  ctx.lineTo(43, 39);
  ctx.quadraticCurveTo(47.5, 39, 45.8, 43.2);
  ctx.lineTo(39.2, 56.4);
  ctx.quadraticCurveTo(37.4, 60.5, 32, 61.5);
  ctx.quadraticCurveTo(26.6, 60.5, 24.8, 56.4);
  ctx.lineTo(18.2, 43.2);
  ctx.quadraticCurveTo(16.5, 39, 21, 39);
  ctx.closePath();
  ctx.fill('evenodd');
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export class ClipRecorder {
  constructor({ renderer, scene, camera, friend, avatar, viewmodel, sound = null }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.friend = friend;
    this.avatar = avatar;
    this.viewmodel = viewmodel;
    // Общий звук игры: его шины (эффекты и эффекты с битом) идут в дорожки ролика
    this.sound = sound;

    this.supported =
      typeof MediaRecorder !== 'undefined' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.captureStream === 'function';
    this.mime = pickMime();
    if (!this.mime) this.supported = false;

    this.w = 540;
    this.h = 960;
    // Основной канвас идёт в ролик с интерфейсом эфира (HUD)
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.ctx = this.canvas.getContext('2d');
    // Второй канвас: тот же кадр, но без интерфейса
    this.cleanCanvas = document.createElement('canvas');
    this.cleanCanvas.width = this.w;
    this.cleanCanvas.height = this.h;
    this.cleanCtx = this.cleanCanvas.getContext('2d');

    this.recording = false;
    this.meta = null;
    this.clip = null;
    this.startedAt = 0;
    this.duration = 0;
    // Затемнение кадра 0..1: игра ставит его в конце записи, когда гибнет герой
    this.fade = 0;
    // Активные рекордеры по вариантам: hudMusic, hud, cleanMusic, clean
    this.recorders = null;
    this.streams = [];
    this.audio = null;
    this._urls = [];
    this._stopFinish = null;
    this._stopTimer = 0;
    this._beatAt = 0;
    this._beatIndex = 0;

    // Игра подменяет это, чтобы отдать цифры и чат для оверлея
    this.getUI = null;
  }

  /** Старт записи ролика. Возвращает true, если запись пошла. */
  start(meta = {}) {
    if (!this.supported) return false;
    if (this.recording) this.cancel();
    this._revoke();
    const small = typeof window !== 'undefined' && window.innerWidth < 700;
    this.w = small ? 360 : 540;
    this.h = small ? 640 : 960;
    for (const c of [this.canvas, this.cleanCanvas]) {
      c.width = this.w;
      c.height = this.h;
    }
    this.meta = { ...meta };
    this.clip = null;
    this.startedAt = performance.now();
    this.duration = 0;
    this.fade = 0;

    let hudStream = null;
    let cleanStream = null;
    try {
      hudStream = this.canvas.captureStream(30);
    } catch {
      hudStream = null;
    }
    try {
      cleanStream = this.cleanCanvas.captureStream(30);
    } catch {
      cleanStream = null;
    }
    if (!hudStream && !cleanStream) return false;
    if (!hudStream) hudStream = cleanStream;
    if (!cleanStream) cleanStream = hudStream;
    this.streams = [hudStream, cleanStream];

    this._startAudio();
    const hudV = hudStream.getVideoTracks()[0] || null;
    const cleanV = cleanStream.getVideoTracks()[0] || null;
    const aInfo = this.audio;
    // Дорожка эффектов: звук игры целиком (удары, лопата, лягушки, крокодилы)
    // Дорожка музыки: то же самое плюс бит ролика
    const sfxT = aInfo && aInfo.trackSfx ? aInfo.trackSfx : aInfo && aInfo.trackMusic ? aInfo.trackMusic : null;
    const musicT = aInfo && aInfo.trackMusic ? aInfo.trackMusic : sfxT;

    const defs = [
      ['hudMusic', hudV, musicT, true],
      ['hud', hudV, sfxT, false],
      ['cleanMusic', cleanV, musicT, true],
      ['clean', cleanV, sfxT, false],
    ];
    this.recorders = {};
    let started = 0;
    for (const [id, v, a, isMusic] of defs) {
      if (!v) continue;
      if (isMusic && !a) continue;
      const tracks = a ? [v, a] : [v];
      let rec = null;
      let stream = null;
      try {
        stream = new MediaStream(tracks);
        const options = { mimeType: this.mime, videoBitsPerSecond: 2300000 };
        if (a) options.audioBitsPerSecond = 128000;
        try {
          rec = new MediaRecorder(stream, options);
        } catch {
          rec = new MediaRecorder(stream);
        }
      } catch {
        rec = null;
      }
      if (!rec) continue;
      const entry = { id, rec, stream, chunks: [], done: false, started: false, hasAudio: !!a, hasMusic: isMusic && !!a };
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) entry.chunks.push(e.data);
      };
      rec.onstop = () => this._onVariantStop(entry);
      rec.onerror = () => this._onVariantStop(entry);
      this.recorders[id] = entry;
    }
    for (const entry of Object.values(this.recorders)) {
      try {
        entry.rec.start(250);
        entry.started = true;
        started += 1;
      } catch {
        entry.done = true;
        delete this.recorders[entry.id];
      }
    }
    if (!started) {
      this.recorders = null;
      this._teardown();
      return false;
    }

    this.recording = true;
    this._beatAt = 0;
    this._beatIndex = 0;
    return true;
  }

  /** Остановить запись и получить ролик: { url, blob, variants, ... }. */
  stop() {
    if (!this.recording || !this.recorders) {
      return Promise.resolve(null);
    }
    this.recording = false;
    this.duration = (performance.now() - this.startedAt) / 1000;
    const entries = Object.values(this.recorders);
    return new Promise((resolve) => {
      let settled = false;
      const finish = (assemble = true) => {
        if (settled) return;
        settled = true;
        if (this._stopTimer) {
          clearTimeout(this._stopTimer);
          this._stopTimer = 0;
        }
        this._stopFinish = null;
        resolve(assemble ? this._assemble() : null);
      };
      this._stopFinish = finish;
      // Страховка: если onstop почему-то не придёт, не держим экран в ожидании
      this._stopTimer = setTimeout(() => finish(), 2500);
      let any = false;
      for (const e of entries) {
        if (!e.started || e.done) continue;
        any = true;
        try {
          e.rec.stop();
        } catch {
          this._onVariantStop(e);
        }
      }
      if (!any || entries.every((e) => !e.started || e.done)) finish();
    });
  }

  /** Сбросить запись без сохранения (выход в меню, новая игра). */
  cancel() {
    if (this.recorders) {
      for (const e of Object.values(this.recorders)) {
        e.done = true;
        try {
          e.rec.onstop = null;
          e.rec.ondataavailable = null;
          e.rec.onerror = null;
          if (e.rec.state !== 'inactive') e.rec.stop();
        } catch {
          /* уже остановлен */
        }
      }
    }
    this.recorders = null;
    this.recording = false;
    if (this._stopTimer) {
      clearTimeout(this._stopTimer);
      this._stopTimer = 0;
    }
    const finish = this._stopFinish;
    this._stopFinish = null;
    this._teardown();
    if (finish) finish(false);
  }

  /** Убрать готовый ролик и освободить ссылки. */
  clear() {
    this._revoke();
    this.clip = null;
  }

  _revoke() {
    for (const url of this._urls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* нечего освобождать */
      }
    }
    this._urls = [];
  }

  _onVariantStop(entry) {
    if (entry.done) return;
    entry.done = true;
    if (!this._stopFinish) return;
    const all = !this.recorders || Object.values(this.recorders).every((e) => !e.started || e.done);
    if (all) this._stopFinish();
  }

  _assemble() {
    const recs = this.recorders || {};
    this.recorders = null;
    this._teardown();
    this._revoke();
    const duration = this.duration || Math.max(0, (performance.now() - this.startedAt) / 1000);
    const type = this.mime.split(';')[0] || 'video/webm';
    const ext = type.includes('mp4') ? 'mp4' : 'webm';
    const variants = {};
    let main = null;
    for (const id of VARIANT_IDS) {
      const e = recs[id];
      if (!e || !e.chunks.length) continue;
      let blob = null;
      try {
        blob = new Blob(e.chunks, { type });
      } catch {
        blob = null;
      }
      if (!blob || !blob.size) continue;
      let url = '';
      try {
        url = URL.createObjectURL(blob);
      } catch {
        url = '';
      }
      if (!url) continue;
      this._urls.push(url);
      const v = {
        url,
        blob,
        mime: type,
        ext,
        duration,
        size: blob.size,
        w: this.w,
        h: this.h,
        hud: id.startsWith('hud'),
        audio: !!e.hasAudio,
        music: !!e.hasMusic,
      };
      variants[id] = v;
      if (!main) main = v;
    }
    if (!main) return null;
    const clip = {
      ...main,
      meta: this.meta ? { ...this.meta } : {},
      variants,
    };
    this.clip = clip;
    return clip;
  }

  _teardown() {
    for (const stream of this.streams) {
      try {
        for (const t of stream.getTracks()) t.stop();
      } catch {
        /* поток уже закрыт */
      }
    }
    this.streams = [];
    if (this.audio) {
      if (this.audio.capture && this.sound && typeof this.sound.endCapture === 'function') {
        try {
          this.sound.endCapture();
        } catch {
          /* шины уже отключены */
        }
      }
      try {
        if (this.audio.master) this.audio.master.disconnect();
      } catch {
        /* уже отключён */
      }
      if (this.audio.ownCtx) {
        try {
          if (this.audio.ctx.state !== 'closed') this.audio.ctx.close();
        } catch {
          /* контекст уже закрыт */
        }
      }
      this.audio = null;
    }
  }

  // ============================================================
  //  ЗВУК РОЛИКА: звук игры через общие шины и простой бит поверх
  // ============================================================

  _startAudio() {
    this.audio = null;
    try {
      const sound = this.sound;
      let ctx = null;
      let capture = null;
      let ownCtx = false;
      let dest = null;
      if (sound && sound.ctx) {
        ctx = sound.ctx;
        if (ctx.state === 'suspended') {
          const p = ctx.resume();
          if (p && p.catch) p.catch(() => {});
        }
        if (typeof sound.beginCapture === 'function') capture = sound.beginCapture();
      }
      let trackSfx = capture ? capture.trackSfx : null;
      let trackMusic = capture ? capture.trackMusic : null;
      if (!ctx || !capture || (!trackSfx && !trackMusic)) {
        // Резерв: свой контекст только с битом, если общего звука ещё нет
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        ownCtx = true;
        capture = null;
        dest = ctx.createMediaStreamDestination();
        const tracks = dest.stream.getAudioTracks();
        if (!tracks.length) {
          ctx.close();
          return;
        }
        trackSfx = null;
        trackMusic = tracks[0];
      }
      if (ctx.state === 'suspended') {
        const p = ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }

      const master = ctx.createGain();
      master.gain.value = 0.5;
      if (dest) master.connect(dest);
      else if (capture) master.connect(capture.destMusic);

      const len = Math.floor(ctx.sampleRate * 0.14);
      const noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      this.audio = { ctx, ownCtx, capture, master, noise, trackSfx, trackMusic };
    } catch {
      if (this.sound && this.sound.capture && typeof this.sound.endCapture === 'function') {
        try {
          this.sound.endCapture();
        } catch {
          /* шины уже отключены */
        }
      }
      this.audio = null;
    }
  }

  _scheduleBeat() {
    const a = this.audio;
    if (!a) return;
    try {
      const ctx = a.ctx;
      const elapsed = (performance.now() - this.startedAt) / 1000;
      const step = 60 / 124 / 2; // восьмые при 124 BPM
      let guard = 0;
      while (this._beatAt < elapsed + 0.28 && guard < 8) {
        const when = ctx.currentTime + Math.max(0, this._beatAt - elapsed);
        const i = this._beatIndex;
        if (i % 4 === 0) this._kick(a, when);
        if (i % 2 === 1) this._hat(a, when, 0.05);
        else this._hat(a, when, 0.022);
        if (i % 8 === 4) this._clap(a, when);
        if (i % 4 === 0) this._bass(a, when, (i / 4) % 4 === 3 ? 73.42 : 55);
        this._beatAt += step;
        this._beatIndex += 1;
        guard += 1;
      }
    } catch {
      this.audio = null;
    }
  }

  _kick(a, t) {
    const ctx = a.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(g).connect(a.master);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  _hat(a, t, vol) {
    const ctx = a.ctx;
    const src = ctx.createBufferSource();
    src.buffer = a.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    src.connect(hp).connect(g).connect(a.master);
    src.start(t);
    src.stop(t + 0.06);
  }

  _clap(a, t) {
    const ctx = a.ctx;
    const src = ctx.createBufferSource();
    src.buffer = a.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1700;
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    src.connect(bp).connect(g).connect(a.master);
    src.start(t);
    src.stop(t + 0.12);
  }

  _bass(a, t, freq) {
    const ctx = a.ctx;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(260, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    osc.connect(lp).connect(g).connect(a.master);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  // ============================================================
  //  КАДР РОЛИКА
  // ============================================================

  /** Отрисовать кадр с камеры друга в вертикальные канвасы ролика. Вызывать до основного рендера. */
  capture(dt) {
    if (!this.recording) return;
    const { renderer, scene, friend, avatar, viewmodel } = this;
    const gl = renderer.domElement;
    if (!gl.width || !gl.height) return;

    // Кадр со стороны: прячем лопату от первого лица и самого оператора, показываем игрока.
    // Видимость модели игрока возвращаем как была: в начале смены он виден и так.
    const vmWas = viewmodel.root.visible;
    const friendWas = friend.group.visible;
    const avWas = avatar.group.visible;
    viewmodel.root.visible = false;
    friend.group.visible = false;
    avatar.group.visible = true;
    const shadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    // Кадр сначала рисуется в широкий канвас, а в ролик попадает его центральная
    // вертикальная полоса. Камере нужен aspect канваса, иначе картинка сплющивается
    // и кроп 9:16 вырезает только узкий кусок по центру.
    const aspect = gl.width / gl.height;
    if (Math.abs(friend.camera.aspect - aspect) > 0.0001) {
      friend.camera.aspect = aspect;
      friend.camera.updateProjectionMatrix();
    }
    friend.camera.updateMatrixWorld(true);
    renderer.render(scene, friend.camera);
    renderer.shadowMap.autoUpdate = shadowAuto;
    avatar.group.visible = avWas;
    friend.group.visible = friendWas;
    viewmodel.root.visible = vmWas;

    const w = this.w;
    const h = this.h;
    const sw = gl.width;
    const sh = gl.height;
    const target = w / h;
    let cw = sw;
    let ch = sh;
    let sx = 0;
    let sy = 0;
    if (sw / sh > target) {
      cw = sh * target;
      sx = (sw - cw) / 2;
    } else {
      ch = sw / target;
      sy = (sh - ch) / 2;
    }

    // Чистый кадр без интерфейса: лицо штыка и персонажи как есть
    const cctx = this.cleanCtx;
    if (cctx) {
      try {
        cctx.drawImage(gl, sx, sy, cw, ch, 0, 0, w, h);
      } catch {
        /* кадр не готов */
      }
    }
    // Кадр с интерфейсом эфира
    const ctx = this.ctx;
    ctx.drawImage(gl, sx, sy, cw, ch, 0, 0, w, h);
    // Затемнение (конец записи при гибели): гаснет и чистый кадр, и кадр с эфиром,
    // а интерфейс эфира поверх остаётся, как будто стрим оборвался
    const fade = clamp(this.fade || 0, 0, 1);
    if (fade > 0.004) {
      const fill = `rgba(0, 0, 0, ${fade})`;
      if (cctx) {
        try {
          cctx.save();
          cctx.fillStyle = fill;
          cctx.fillRect(0, 0, w, h);
          cctx.restore();
        } catch {
          /* кадр не готов */
        }
      }
      ctx.save();
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    this._drawOverlay(ctx, w, h);
    this._scheduleBeat();
  }

  _drawOverlay(ctx, w, h) {
    const ui = this.getUI ? this.getUI() : null;
    const k = w / 540;
    const S = (v) => v * k;
    const family = 'Rubik, "Segoe UI", Arial, sans-serif';
    const display = '"Russo One", Impact, Arial, sans-serif';

    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
    ctx.shadowBlur = S(6);
    ctx.shadowOffsetY = S(1.5);

    // Лёгкая виньетка сверху и снизу, чтобы белый текст читался на любом фоне
    const top = ctx.createLinearGradient(0, 0, 0, S(170));
    top.addColorStop(0, 'rgba(0, 0, 0, 0.48)');
    top.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, w, S(170));
    const bot = ctx.createLinearGradient(0, h - S(330), 0, h);
    bot.addColorStop(0, 'rgba(0, 0, 0, 0)');
    bot.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
    bot.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
    ctx.fillStyle = bot;
    ctx.fillRect(0, h - S(330), w, S(330));

    ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
    ctx.shadowBlur = S(6);
    ctx.shadowOffsetY = S(1.5);

    // Шапка: аватар, ник, LIVE, зрители
    const ax = S(44);
    const ay = S(54);
    const ar = S(23);
    const grad = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
    grad.addColorStop(0, '#ff0050');
    grad.addColorStop(0.55, '#ff8a3d');
    grad.addColorStop(1, '#00f2ea');
    ctx.beginPath();
    ctx.arc(ax, ay, ar + S(2.5), 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ax, ay, ar, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    drawShovelIcon(ctx, ax, ay - S(1), S(30), '#ffffff');
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${S(21)}px ${family}`;
    ctx.fillText('@krokopata_live', S(80), S(44));

    ctx.font = `800 ${S(12.5)}px ${family}`;
    const liveW = S(46);
    roundRect(ctx, S(80), S(60), liveW, S(20), S(5));
    ctx.fillStyle = '#ff2d55';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText('LIVE', S(80) + liveW / 2, S(70.5));
    ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
    ctx.textAlign = 'left';
    const views = ui ? ui.views : 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.font = `500 ${S(14)}px ${family}`;
    ctx.fillText(`${formatScore(views)} зрителей`, S(134), S(70.5));

    // Правая колонка действий
    const rx = w - S(44);
    const actions = [
      ['❤', compact(ui ? ui.likes : 0), '#ff3b5c', S(534)],
      ['💬', compact(ui ? ui.comments : 0), '#ffffff', S(636)],
      ['★', compact(ui ? ui.fav : 0), '#ffd23f', S(738)],
      ['↗', compact(ui ? ui.share : 0), '#ffffff', S(840)],
    ];
    ctx.textAlign = 'center';
    for (const [icon, count, color, y] of actions) {
      ctx.shadowBlur = S(8);
      ctx.fillStyle = color;
      ctx.font = `700 ${icon === '★' || icon === '↗' ? S(46) : S(40)}px ${family}`;
      ctx.fillText(icon, rx, y);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${S(16)}px ${family}`;
      ctx.fillText(count, rx, y + S(34));
    }
    // Диск со звуком
    const dy = S(916);
    ctx.shadowBlur = S(6);
    ctx.beginPath();
    ctx.arc(rx, dy, S(19), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 20, 24, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = S(1.5);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `${S(20)}px ${family}`;
    ctx.fillText('♪', rx, dy + S(1));

    // Чат: последние строки над нижним блоком (нижняя строка всегда выше ника)
    const chat = (ui && ui.chat) ? ui.chat.slice(-3) : [];
    let cy = S(836) - S(30) * Math.max(0, chat.length - 1);
    ctx.textAlign = 'left';
    for (let i = 0; i < chat.length; i++) {
      const m = chat[i];
      ctx.font = `${m.big ? 800 : 600} ${S(m.big ? 16 : 15)}px ${family}`;
      const nick = `${m.nick}: `;
      const nickW = ctx.measureText(nick).width;
      const maxW = S(340);
      // Лопату-эмодзи и видеокамеру (её нет в шрифте канваса) из строки убираем
      const body = fitText(ctx, String(m.text || '').replace(/⛏️?|📹/g, '').replace(/\s+$/, ''), Math.max(S(60), maxW - nickW));
      const tw = nickW + ctx.measureText(body).width;
      ctx.shadowColor = 'transparent';
      roundRect(ctx, S(18), cy - S(15), tw + S(20), S(27), S(9));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.fill();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
      ctx.shadowBlur = S(5);
      ctx.fillStyle = m.big ? '#ffe066' : (m.color || '#8be9fd');
      ctx.fillText(nick, S(28), cy);
      ctx.fillStyle = m.big ? '#fff3c4' : '#ffffff';
      ctx.fillText(body, S(28) + nickW, cy);
      cy += S(30);
    }

    // Низ: ник, описание, звук
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${S(21)}px ${family}`;
    ctx.fillText('@krokopata_live', S(22), S(866));
    ctx.font = `500 ${S(15.5)}px ${family}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    const desc = fitText(ctx, 'залез в вольер ради хайпа 🐊 #крокопата #эфир', S(450));
    ctx.fillText(desc, S(22), S(894));
    ctx.font = `500 ${S(14)}px ${family}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    const m = this.meta || {};
    const sound = `♪ ${ui && ui.sound ? ui.sound : 'оригинальный звук'}`;
    ctx.fillText(fitText(ctx, sound, S(450)), S(22), S(918));

    // Полоска ролика и название дубля
    const barW = w - S(44);
    ctx.shadowColor = 'transparent';
    roundRect(ctx, S(22), h - S(22), barW, S(4), S(2));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fill();
    const dur = Math.max(1, this.duration || (performance.now() - this.startedAt) / 1000);
    const t = clamp(((performance.now() - this.startedAt) / 1000) / dur, 0, 1);
    roundRect(ctx, S(22), h - S(22), Math.max(S(6), barW * t), S(4), S(2));
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    if (m.shift) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.font = `${S(15)}px ${display}`;
      ctx.textAlign = 'right';
      const label = `РОЛИК ${String(m.shift).padStart(2, '0')}`;
      ctx.fillText(label, w - S(44), S(70.5));
    }

    ctx.restore();
  }
}
