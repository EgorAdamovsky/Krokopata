import * as THREE from 'three';
import { clamp } from './config.js';
import { TEXTS } from './texts.js';

// Запись ролика для TikTok: друг-оператор снимает игрока со стороны,
// кадр обрезается под вертикаль 9:16. Пишется ОДНО видео: чистый кадр
// без интерфейса эфира и без музыки, но со всеми звуками игры (удары,
// шаги, песок, крики крокодилов) и репликами оператора (они рисуются
// субтитрами, потому что speechSynthesis в MediaRecorder не попадает).
const CAPTURE_FPS = 20;
const CAPTURE_STEP = 1 / CAPTURE_FPS;
// Нижний предел частоты кадров ролика: если второй рендер стал тяжёлым, запись замедляется, а не подвешивает игру
const CAPTURE_SLOW_STEP = 1 / 11;
// Палитра монтажных субтитров: основной цвет, акцент для ключевого слова и подсветка под ним
const LINE_STYLES = [
  { main: '#ffffff', accent: '#ffe600' },
  { main: '#ffffff', accent: '#00f2ea' },
  { main: '#ffe600', accent: '#ffffff' },
  { main: '#ffffff', accent: '#ff6a3d' },
];
// Тексты монтажа (стоп-слова субтитров, стикеры, мемные подписи) живут в TEXTS.clip:
// так они переводятся вместе с остальной игрой, а ролик выходит на выбранном языке.
const LINE_STOP = new Set(TEXTS.clip.stop || []);
const STAMPS = TEXTS.clip.stamps;
const MEME_LINES = TEXTS.clip.memes;
// Цвет заливки стикера по типу события (от текста не зависит и не переводится)
const STAMP_COLORS = {
  bonk: '#ffe600',
  crit: '#ff4d6d',
  ko: '#ff9f1c',
  sand: '#00f2ea',
  poop: '#d9a25c',
  egg: '#ffe066',
  selfie: '#ffffff',
  qte: '#00f2ea',
  dodge: '#7dff8a',
  hurt: '#ff4d6d',
  win: '#50fa7b',
  death: '#ff4d6d',
};

// Эмодзи-акценты к стикерам: крупный смайл влетает рядом с надписью и поднимается вверх
const STAMP_EMOJI = {
  bonk: '💥',
  crit: '🔥',
  ko: '🚀',
  sand: '🏖️',
  poop: '💩',
  egg: '🥚',
  selfie: '📸',
  qte: '⚠️',
  dodge: '💨',
  hurt: '🩸',
  win: '🏆',
  death: '💀',
};

const CONFETTI_COLORS = ['#ffe600', '#00f2ea', '#ff4d6d', '#50fa7b', '#ffffff', '#ff9f1c'];

// Рабочие векторы камеры-реакции: лицо оператора в углу ролика
const _facePos = new THREE.Vector3();
const _faceQ = new THREE.Quaternion();
const _faceFwd = new THREE.Vector3();
const _faceUp = new THREE.Vector3();
const _faceRight = new THREE.Vector3();
const _faceLook = new THREE.Vector3();
const _faceCamPos = new THREE.Vector3();

/** Малый детерминированный генератор: монтаж должен выглядеть одинаково при повторном просмотре кадров. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

// Сначала стандартный MP4 (H.264 + AAC): его понимают все площадки и телефоны.
// WebM оставляем запасным для браузеров, которые ещё не умеют писать MP4 через MediaRecorder.
const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.4D401F,mp4a.40.2',
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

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
  constructor({ renderer, scene, camera, friend, avatar, viewmodel, sound = null, fx = null }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.friend = friend;
    this.avatar = avatar;
    this.viewmodel = viewmodel;
    // Общий звук игры: его шина эффектов идёт в звуковую дорожку ролика
    this.sound = sound;
    // Эффекты игры: их кольца ударных волн не существуют в реальности, поэтому в кадр ролика не попадают
    this.fx = fx;
    // Хук игры: возвращает служебные объекты, которых нет в реальности (круги атаки,
    // кольца гнезда и яиц, яйцо на риге перед камерой). На время кадра ролика они скрываются
    this.markersOf = null;
    // Камера ролика: 'operator' - друг снимает героя со стороны, 'head' - камера на лбу героя (вид от первого лица)
    this.clipCam = 'operator';
    // Хук игры: идёт ли сейчас ночь (для налобного фонарика в режиме камеры на лбу)
    this.isNight = null;
    // Налобный фонарик: создаётся при первом ночном кадре в режиме 'head'
    this._headLamp = null;
    // Камера-реакция: окошко с лицом оператора в углу ролика (кадр, буфер и мягкая подсветка лица).
    // Само лицо перерисовываем реже ролика, ~10 раз в секунду: оно двигается медленно,
    // а второй рендер сцены на каждом кадре записи заметно дороже
    this._faceCam = null;
    this._faceLight = null;
    this._faceCv = null;
    this._faceT = 1;

    this.supported =
      typeof MediaRecorder !== 'undefined' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.captureStream === 'function';
    this.mime = pickMime();
    if (!this.mime) this.supported = false;

    this.w = 540;
    this.h = 960;
    // Единственный канвас ролика: чистый кадр без интерфейса
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.ctx = this.canvas.getContext('2d');

    this.recording = false;
    this.meta = null;
    this.clip = null;
    this.startedAt = 0;
    this.duration = 0;
    // Пауза игры не должна обрывать запись: рекордер встаёт на паузу, а время паузы
    // вычитается из длительности ролика, поэтому клип заканчивается там, где игрок реально играл
    this.paused = false;
    this._pausedAt = 0;
    this._pausedTotal = 0;
    // Затемнение кадра 0..1: игра ставит его в конце записи, когда гибнет герой
    this.fade = 0;
    // Единственный рекордер и его поток
    this.recorder = null;
    this.stream = null;
    this.audio = null;
    this._urls = [];
    this._stopFinish = null;
    this._stopTimer = 0;
    // Накопитель времени для троттлинга кадров ролика
    this._capAcc = 0;
    // Текущая реплика оператора в кадре: { text, words, keyIdx, t, dur, style }
    this._line = null;
    this._lineSeq = 0;
    // Текущий интервал между кадрами ролика: растёт, если рендер кадра стал тяжёлым
    this.capInterval = CAPTURE_STEP;
    // Монтажные эффекты: импульс от игровых событий (зум, вспышка, тряска) и время для анимаций
    this._resetEdit();
  }

  /** Сброс всего монтажного состояния: импульсы, стикеры, мемы, конфетти, глитч. */
  _resetEdit() {
    // Окошко лица оператора: сбрасываем буфер, чтобы новая запись не началась с кадра прошлой
    this._faceCv = null;
    this._faceT = 1;
    this._pulse = 0;
    this._pulseColor = '#ffe600';
    this._fxT = 0;
    this._frame = 0;
    // Последний импульс: давность, сила, цвет и тип события для стикеров и глитча
    this._hitT = 9;
    this._hitAmt = 0;
    this._hitColor = '#ffe600';
    this._hitKind = '';
    this._hitSeq = 0;
    // Комиксные стикеры и верхняя мемная подпись
    this._stamps = [];
    this._meme = null;
    this._memeSeq = 0;
    // Конфетти на победе
    this._confetti = [];
    // Эмодзи-акценты, вылетающие на событиях
    this._emojiBursts = [];
    // Буферы для RGB-расслоения и глитч-полос: создаются при первом использовании
    this._tmpA = null;
    this._tmpB = null;
    this._tmpS = null;
    // Зерно плёнки и сканлайны: тайл создаётся один раз
    this._grainTile = null;
    this._grainPat = null;
    // Вспышка затвора на селфи-кадре
    this._selfieFlash = 0;
  }

  /**
   * Импульс монтажа на важном событии. kind: bonk, crit, ko, sand, poop, egg, selfie,
   * qte, dodge, hurt, win, death. По нему выбираются стикер, подпись и сила глитча.
   */
  pulse(amount = 0.6, color = '#ffe600', kind = '') {
    if (!this.recording || this.paused) return;
    this._pulse = Math.min(1.35, (this._pulse || 0) + amount);
    this._pulseColor = color || '#ffe600';
    const fresh = this._hitT > 0.14;
    this._hitAmt = fresh ? amount : Math.max(this._hitAmt, amount);
    this._hitT = 0;
    this._hitColor = this._pulseColor;
    this._hitKind = kind || '';
    this._hitSeq += 1;
    // Селфи-кадр: короткая вспышка, как будто оператор щёлкнул затвором
    if (kind === 'selfie') this._selfieFlash = 1;
    this._onEdit(kind || '', amount, this._hitColor);
  }

  /** Отреагировать на игровое событие монтажом: стикер, мемная подпись, конфетти. */
  _onEdit(kind, amount, color) {
    const seq = this._hitSeq;
    const stamps = STAMPS[kind] || STAMPS.bonk;
    const side = seq % 2 ? 1 : -1;
    const jitter = ((seq * 53) % 17) / 17 - 0.5;
    const stamp = {
      text: stamps[seq % stamps.length],
      color: STAMP_COLORS[kind] || color || '#ffe600',
      t: 0,
      dur: kind === 'win' ? 1.7 : kind === 'death' ? 1.4 : 0.95,
      x: 0.5 + side * (0.04 + Math.abs(jitter) * 0.06),
      y: (seq % 2 ? 0.29 : 0.4) + jitter * 0.05,
      rot: side * (0.07 + Math.abs(jitter) * 0.1),
      big: kind === 'win' || kind === 'death' || kind === 'crit' || kind === 'ko' || amount >= 0.85,
      emoji: STAMP_EMOJI[kind] || '',
    };
    // Новый стикер быстро убирает старые: иначе при серии событий надписи налезают друг на друга
    for (const old of this._stamps) old.dur = Math.min(old.dur, old.t + 0.06);
    this._stamps.push(stamp);
    while (this._stamps.length > 3) this._stamps.shift();

    // Конфетти на победе
    if (kind === 'win') this._spawnConfetti(54, color || '#ffe600');

    // Эмодзи-акцент: смайл события влетает сбоку и улетает вверх, как в тикток-монтаже
    const em = STAMP_EMOJI[kind];
    if (em) {
      this._emojiBursts = this._emojiBursts || [];
      this._emojiBursts.push({
        emoji: em,
        x: 0.5 + side * (0.22 + Math.abs(jitter) * 0.12),
        y: 0.5 + jitter * 0.16,
        vx: side * 0.05,
        vy: -0.1,
        rot: side * 0.22,
        t: 0,
        dur: 0.85,
      });
      while (this._emojiBursts.length > 4) this._emojiBursts.shift();
    }

    // Мемная подпись сверху: только когда предыдущая уже почти ушла, чтобы не мелькали одна за другой
    if (!this._meme || this._meme.t > this._meme.dur * 0.8) {
      const memes = MEME_LINES[kind];
      if (memes && memes.length) {
        const prev = this._meme ? this._meme.text : '';
        let text = memes[this._memeSeq % memes.length];
        this._memeSeq += 1;
        if (text === prev) {
          text = memes[this._memeSeq % memes.length];
          this._memeSeq += 1;
        }
        this._meme = { text, t: 0, dur: 1.9 };
      }
    }
  }

  /** Старт записи ролика. Возвращает true, если запись пошла. */
  start(meta = {}) {
    if (!this.supported) return false;
    if (this.recording) this.cancel();
    this._revoke();
    const small = typeof window !== 'undefined' && window.innerWidth < 700;
    this.w = small ? 360 : 540;
    this.h = small ? 640 : 960;
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.meta = { ...meta };
    this.clip = null;
    this.startedAt = performance.now();
    this.duration = 0;
    this.paused = false;
    this._pausedAt = 0;
    this._pausedTotal = 0;
    this.fade = 0;
    this._line = null;
    this._lineSeq = 0;
    this.capInterval = CAPTURE_STEP;
    this._resetEdit();
    // Крючок в начале ролика: мемная подпись в духе коротких видео
    this._meme = { text: TEXTS.clip.povHook, t: 0, dur: 2.3 };

    let stream = null;
    try {
      stream = this.canvas.captureStream(CAPTURE_FPS);
    } catch {
      stream = null;
    }
    if (!stream) return false;
    this.stream = stream;

    // Одна звуковая дорожка: эффекты и синтезированные звуки игры, без музыки и эмбиента
    this._startAudio();
    const audioT = this.audio && this.audio.track ? this.audio.track : null;
    const video = stream.getVideoTracks()[0] || null;
    if (!video) {
      this._teardown();
      return false;
    }
    const tracks = audioT ? [video, audioT] : [video];
    let rec = null;
    let recStream = null;
    try {
      recStream = new MediaStream(tracks);
      const options = { mimeType: this.mime, videoBitsPerSecond: 2000000 };
      if (audioT) options.audioBitsPerSecond = 128000;
      try {
        rec = new MediaRecorder(recStream, options);
      } catch {
        rec = new MediaRecorder(recStream);
      }
    } catch {
      rec = null;
    }
    if (!rec) {
      this._teardown();
      return false;
    }
    const entry = { rec, stream: recStream, chunks: [], done: false, started: false, hasAudio: !!audioT };
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) entry.chunks.push(e.data);
    };
    rec.onstop = () => this._onStop(entry);
    rec.onerror = () => this._onStop(entry);
    try {
      entry.rec.start(500);
      entry.started = true;
    } catch {
      this._teardown();
      return false;
    }
    this.recorder = entry;
    this.recording = true;
    this._capAcc = CAPTURE_STEP; // первый кадр ролика пишем сразу
    return true;
  }

  /** Пауза игры: ставим на паузу и сам рекордер, чтобы в ролике не было мёртвого куска. */
  pause() {
    if (!this.recording || this.paused) return;
    this.paused = true;
    this._pausedAt = performance.now();
    try {
      if (this.recorder && this.recorder.rec && this.recorder.rec.state === 'recording') {
        this.recorder.rec.pause();
      }
    } catch {
      /* рекордер сам разберётся */
    }
  }

  /** Продолжение игры: возвращаем рекордер в запись, время паузы не идёт в длительность. */
  resume() {
    if (!this.paused) return;
    this._pausedTotal += performance.now() - this._pausedAt;
    this.paused = false;
    try {
      if (this.recorder && this.recorder.rec && this.recorder.rec.state === 'paused') {
        this.recorder.rec.resume();
      }
    } catch {
      /* рекордер сам разберётся */
    }
  }

  /** Чистое время записи без пауз, в секундах. */
  _elapsed(now = performance.now()) {
    const pausedNow = this.paused ? now - this._pausedAt : 0;
    return Math.max(0, (now - this.startedAt - this._pausedTotal - pausedNow) / 1000);
  }

  /** Остановить запись и получить ролик: { url, blob, ext, duration, size, meta, ... }. */
  stop() {
    if (!this.recording || !this.recorder) return Promise.resolve(null);
    // Если игрок остановил запись на паузе, сначала возвращаем рекордер в рабочее состояние
    if (this.paused) this.resume();
    this.recording = false;
    this.duration = this._elapsed();
    const entry = this.recorder;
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
      try {
        entry.rec.stop();
      } catch {
        this._onStop(entry);
      }
    });
  }

  /** Сбросить запись без сохранения (выход в меню, новая игра). */
  cancel() {
    const entry = this.recorder;
    if (entry) {
      entry.done = true;
      try {
        entry.rec.onstop = null;
        entry.rec.ondataavailable = null;
        entry.rec.onerror = null;
        if (entry.rec.state !== 'inactive') entry.rec.stop();
      } catch {
        /* уже остановлен */
      }
    }
    this.recorder = null;
    this.recording = false;
    this.paused = false;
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

  _onStop(entry) {
    if (entry.done) return;
    entry.done = true;
    if (this._stopFinish) this._stopFinish();
  }

  _assemble() {
    const entry = this.recorder;
    this.recorder = null;
    this._teardown();
    this._revoke();
    const duration = this.duration || Math.max(0, (performance.now() - this.startedAt) / 1000);
    const type = this.mime.split(';')[0] || 'video/webm';
    const ext = type.includes('mp4') ? 'mp4' : 'webm';
    if (!entry || !entry.chunks.length) return null;
    let blob = null;
    try {
      blob = new Blob(entry.chunks, { type });
    } catch {
      blob = null;
    }
    if (!blob || !blob.size) return null;
    let url = '';
    try {
      url = URL.createObjectURL(blob);
    } catch {
      url = '';
    }
    if (!url) return null;
    this._urls.push(url);
    const clip = {
      url,
      blob,
      mime: type,
      ext,
      duration,
      size: blob.size,
      w: this.w,
      h: this.h,
      audio: !!entry.hasAudio,
      meta: this.meta ? { ...this.meta } : {},
    };
    this.clip = clip;
    return clip;
  }

  _teardown() {
    if (this.stream) {
      try {
        for (const t of this.stream.getTracks()) t.stop();
      } catch {
        /* поток уже закрыт */
      }
      this.stream = null;
    }
    if (this.audio) {
      if (this.sound && typeof this.sound.endCapture === 'function') {
        try {
          this.sound.endCapture();
        } catch {
          /* шины уже отключены */
        }
      }
      this.audio = null;
    }
  }

  // ============================================================
  //  ЗВУК РОЛИКА: только эффекты и синтез, без музыки
  // ============================================================

  _startAudio() {
    this.audio = null;
    try {
      const sound = this.sound;
      if (!sound || typeof sound.beginCapture !== 'function') return;
      const capture = sound.beginCapture();
      const track = capture && capture.track ? capture.track : null;
      if (!capture || !track) {
        if (capture && typeof sound.endCapture === 'function') sound.endCapture();
        return;
      }
      // Если общий AudioContext ещё спит, будим его, чтобы звук попал в запись
      if (sound.ctx && sound.ctx.state === 'suspended' && sound.ctx.resume) {
        const p = sound.ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
      this.audio = { capture, track };
    } catch {
      if (this.sound && typeof this.sound.endCapture === 'function') {
        try {
          this.sound.endCapture();
        } catch {
          /* шины уже отключены */
        }
      }
      this.audio = null;
    }
  }

  // ============================================================
  //  КАДР РОЛИКА
  // ============================================================

  /**
   * Реплика оператора в кадре ролика. Голос из speechSynthesis в видео не пишется,
   * поэтому его слова всплывают на монтаже крупными субтитрами в нижней трети.
   * Подпись «оператор» не показывается: комментарий читается как голос за кадром.
   */
  showLine(text, label = '', durHint = 0) {
    void label;
    const s = String(text || '').trim();
    if (!s) return;
    const words = s.split(/\s+/).filter(Boolean);
    // Если известна длина озвученной реплики, субтитр живёт ровно столько же;
    // иначе короткие динамичные фразы в духе монтажа: 1.5-2.9 с на реплику
    const hint = Number(durHint);
    const dur =
      hint > 0
        ? Math.min(5.2, Math.max(0.9, hint))
        : Math.min(2.9, Math.max(1.5, 0.78 + words.length * 0.24));
    const style = LINE_STYLES[this._lineSeq % LINE_STYLES.length];
    this._lineSeq += 1;
    // Акцент: самое длинное значимое слово реплики
    let keyIdx = -1;
    let keyLen = 0;
    for (let i = 0; i < words.length; i += 1) {
      const clean = words[i].toLowerCase().replace(/[^a-zа-яё0-9]/gi, '');
      if (clean.length > keyLen && !LINE_STOP.has(clean)) {
        keyLen = clean.length;
        keyIdx = i;
      }
    }
    if (keyIdx < 0) keyIdx = 0;
    this._line = { text: s, words, keyIdx, t: 0, dur, style };
  }

  /** Убрать субтитр с кадра (при сбросе записи). */
  clearLine() {
    this._line = null;
  }

  /** Выбрать камеру ролика: 'operator' или 'head'. Действует сразу, в том числе во время записи. */
  setClipCam(mode) {
    this.clipCam = mode === 'head' ? 'head' : 'operator';
  }

  /** Налобный фонарик героя: горит ночью в игре и попадает в ролик с камеры на лбу. */
  setHeadLamp(on) {
    const lamp = this._ensureHeadLamp();
    if (lamp) lamp.visible = !!on;
    return lamp;
  }

  /** Налобный фонарик на камере героя: тёплый луч вперёд, без теней. */
  _ensureHeadLamp() {
    if (this._headLamp || typeof THREE === 'undefined' || !this.camera || typeof this.camera.add !== 'function') return this._headLamp;
    try {
      const lamp = new THREE.SpotLight(0xffe6b0, 48, 30, 0.5, 0.72, 1.6);
      lamp.name = 'clipHeadLamp';
      lamp.castShadow = false;
      lamp.visible = false;
      lamp.position.set(0.12, 0.14, 0.05);
      const target = new THREE.Object3D();
      target.position.set(0, -0.12, -6);
      lamp.target = target;
      // Фонарик висит на камере игрока: светит туда, куда смотрит герой
      this.camera.add(lamp);
      this.camera.add(target);
      this._headLamp = lamp;
    } catch {
      this._headLamp = null;
    }
    return this._headLamp;
  }

  /** Отрисовать кадр с камеры друга в канвас ролика. Вызывать до основного рендера. */
  capture(dt = CAPTURE_STEP) {
    if (!this.recording || this.paused) return;
    // Кадр ролика обновляем не каждый кадр игры, а примерно 20 раз в секунду:
    // второй рендер сцены заметно дешевле, а на видео разницы не видно
    this._capAcc += dt;
    const interval = this.capInterval || CAPTURE_STEP;
    if (this._capAcc < interval) return;
    const usedDt = Math.min(this._capAcc, interval * 2);
    this._capAcc = Math.min(this._capAcc - interval, interval);
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;

    const { renderer, scene, friend, avatar, viewmodel } = this;
    const gl = renderer.domElement;
    const sw = gl.width;
    const sh = gl.height;
    const w = this.w;
    const h = this.h;
    if (!sw || !sh) return;

    // Камера оператора: прячем лопату от первого лица и самого оператора, показываем игрока.
    // Камера на лбу героя: наоборот, вид от первого лица с лопатой, тело героя скрыто, друг виден.
    // Видимость возвращаем как была: в начале смены герой виден и так.
    const headMode = this.clipCam === 'head';
    const nightNow = typeof this.isNight === 'function' ? !!this.isNight() : !!(this.meta && this.meta.night);
    const vmWas = viewmodel.root.visible;
    const friendWas = friend.group.visible;
    const avWas = avatar.group.visible;
    viewmodel.root.visible = headMode;
    friend.group.visible = headMode;
    avatar.group.visible = !headMode;
    const shadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;

    // Кадр ролика рисуем не на весь экран, а в угол основного канваса размером
    // с вертикальный кадр (или меньше, если экран меньше 9:16). Второй WebGL-контекст
    // не нужен, а GPU тратит силы только на пиксели, которые попадут в видео.
    // Камера смотрит с aspect 9:16, поэтому кадр заполняет канвас без кропа.
    const pr = renderer.getPixelRatio() || 1;
    const scale = Math.min(1, sw / w, sh / h);
    const rw = Math.max(1, Math.floor(w * scale));
    const rh = Math.max(1, Math.floor(h * scale));
    const cam = headMode ? this.camera : friend.camera;
    const aspect = w / h;
    // В режиме камеры на лбу у основной камеры на время кадра ролика вертикальный aspect:
    // после рендера возвращаем экранный, чтобы основной вид не искажался
    const mainAspectWas = headMode ? cam.aspect : 0;
    if (Math.abs(cam.aspect - aspect) > 0.0001) {
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld(true);
    // Ночью в режиме камеры на лбу включаем налобный фонарик на время кадра ролика,
    // а после возвращаем прежнюю видимость: в игре он может гореть и так
    let headLamp = null;
    let headLampWas = false;
    if (headMode && nightNow) {
      headLamp = this._ensureHeadLamp();
      if (headLamp) {
        headLampWas = headLamp.visible;
        headLamp.visible = true;
        if (headLamp.target) headLamp.target.updateMatrixWorld(true);
      }
    }
    const scissorWas = renderer.getScissorTest();
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, rw / pr, rh / pr);
    renderer.setScissor(0, 0, rw / pr, rh / pr);
    // Тени пересчитываем под кадр ролика: в основном кадре от первого лица модель героя
    // скрыта, и закешированная карта теней была без неё — в записи герой оставался без тени.
    // Теперь в кадре оператора тень есть у всех видимых объектов, включая героя и лопату.
    renderer.shadowMap.needsUpdate = true;
    // Кольца ударных волн в реальности не существуют, поэтому на время кадра ролика прячем их,
    // а после рендера возвращаем видимость как была: в основном кадре игрок видит их как обычно
    const rings = this.fx && this.fx.rings ? this.fx.rings : null;
    const ringWas = rings ? rings.map((r) => r.mesh.visible) : null;
    if (rings) for (const r of rings) r.mesh.visible = false;
    // Игровые маркеры (круги атаки крокодилов, кольца гнезда и яиц, яйцо у камеры)
    // в ролик не попадают: на время кадра прячем их и возвращаем видимость как была
    const markerWas = [];
    const seenMarkers = new Set();
    if (typeof this.markersOf === 'function') {
      for (const m of this.markersOf() || []) {
        if (!m || seenMarkers.has(m)) continue;
        seenMarkers.add(m);
        markerWas.push([m, m.visible]);
        m.visible = false;
      }
    }
    renderer.render(scene, cam);
    if (headLamp) headLamp.visible = headLampWas;
    if (headMode) {
      cam.aspect = mainAspectWas;
      cam.updateProjectionMatrix();
    }
    if (rings) for (let i = 0; i < rings.length; i += 1) rings[i].mesh.visible = ringWas[i];
    for (const [m, was] of markerWas) m.visible = was;
    renderer.setScissorTest(scissorWas);
    renderer.setViewport(0, 0, sw / pr, sh / pr);

    renderer.shadowMap.autoUpdate = shadowAuto;
    avatar.group.visible = avWas;
    friend.group.visible = friendWas;
    viewmodel.root.visible = vmWas;

    // В буфере WebGL кадр лежит в левом нижнем углу, то есть внизу картинки
    const sy = sh - rh;

    const ctx = this.ctx;
    if (!ctx) return;

    // Монтажные акценты: реплика, импульс и последний удар дают зум-панч, наклон, тряску, глитч и вспышки
    this._fxT += usedDt;
    this._frame += 1;
    this._hitT += usedDt;
    const line = this._line;
    const entryK = line && line.t < 0.34 ? Math.exp(-line.t * 8.5) : 0;
    this._pulse = Math.max(0, (this._pulse || 0) * Math.exp(-usedDt * 6.2));
    const pulse = this._pulse || 0;
    this._selfieFlash = Math.max(0, (this._selfieFlash || 0) - usedDt * 3.8);
    const selfieFlash = this._selfieFlash || 0;
    const hitAge = this._hitT;
    const hitAmt = this._hitAmt;
    // Сильный удар: короткий глитч с RGB-расслоением и полосами плюс один инвертированный кадр
    const strongHit = hitAmt >= 0.7 && hitAge < 0.18;
    const glitchK = strongHit ? clamp(1 - hitAge / 0.18, 0, 1) : 0;
    // Средний удар: слабый RGB-сдвиг без полос, чтобы монтаж не был плоским
    const softHit = hitAmt >= 0.34 && hitAmt < 0.7 && hitAge < 0.09;
    const softK = softHit ? clamp(1 - hitAge / 0.09, 0, 1) : 0;
    const invertK = hitAmt >= 0.85 && hitAge < 0.06 ? 1 : 0;
    // Лёгкое дыхание кадра (медленный наезд), плюс резкие зумы на событиях, как в коротких видео
    const breath = 0.5 + 0.5 * Math.sin(this._fxT * 1.9);
    const zoom = 1.012 + 0.012 * breath + 0.055 * entryK + 0.075 * pulse + 0.035 * glitchK + 0.065 * selfieFlash;
    const shakeAmp = 0.006 * entryK + 0.02 * pulse + 0.014 * glitchK;
    const shx = Math.sin(this._fxT * 73) * shakeAmp * w + Math.sin(this._fxT * 0.6) * 0.005 * w;
    const shy = Math.cos(this._fxT * 61) * shakeAmp * h + Math.cos(this._fxT * 0.5) * 0.004 * h;
    // Наклон кадра на сильном ударе: камеру как будто дёрнули в сторону
    const tilt =
      (hitAmt >= 0.8 ? Math.sin(this._fxT * 47) * 0.035 * glitchK : 0) +
      (pulse > 0.2 ? Math.sin(this._fxT * 37) * 0.008 * pulse : 0);
    // Телефон оператора: зум, расфокус при перефокусировке, авто-баланс белого и авто-экспозиция.
    // В режиме камеры на лбу героя этих эффектов нет: там своя камера с налобным фонариком
    const phone = !headMode && friend ? friend : null;
    const refocusK = phone && typeof phone.refocusK === 'number' ? clamp(phone.refocusK, 0, 1) : 0;
    const wb = phone && typeof phone.wb === 'number' ? clamp(phone.wb, -1, 1) : 0;
    const ae = phone && typeof phone.ae === 'number' ? clamp(phone.ae, 0.8, 1.4) : 1;
    // Расфокус при перефокусировке (смена ступени зума или цели) и яркость авто-экспозиции:
    // объектив заметно уплывает на смене плана и плавно собирает резкость
    const blurPx = refocusK > 0.02 ? w * 0.028 * Math.pow(refocusK, 0.85) : 0;
    let frameFilter = '';
    if (blurPx > 0.05) frameFilter += `blur(${blurPx.toFixed(2)}px) `;
    if (Math.abs(ae - 1) > 0.004) frameFilter += `brightness(${ae.toFixed(3)})`;
    frameFilter = frameFilter.trim();
    try {
      if (frameFilter) ctx.filter = frameFilter;
      if (zoom > 1.001 || Math.abs(tilt) > 0.0005) {
        const dw = w * zoom;
        const dh = h * zoom;
        ctx.save();
        ctx.translate(w / 2 + shx, h / 2 + shy);
        if (tilt) ctx.rotate(tilt);
        ctx.drawImage(gl, 0, sy, rw, rh, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
      } else {
        ctx.drawImage(gl, 0, sy, rw, rh, 0, 0, w, h);
      }
      if (frameFilter) ctx.filter = 'none';
    } catch {
      if (frameFilter) ctx.filter = 'none';
      return;
    }

    // Глитч на сильном ударе: цветные каналы разъезжаются в стороны, часть полос кадра сдвинута
    if (strongHit) this._drawGlitch(ctx, gl, 0, sy, rw, rh, w, h, glitchK);
    else if (softHit) this._drawSoftGlitch(ctx, gl, 0, sy, rw, rh, w, h, softK);
    // Инвертированный кадр удара: один короткий кадр «негатив», как в эдитах
    if (invertK) {
      ctx.save();
      ctx.globalCompositeOperation = 'difference';
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Кинематографичные полосы на сильном ударе: кадр на миг сжимается, как при переходе
    if (glitchK > 0.01) {
      const bh = h * 0.055 * glitchK;
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.92)';
      ctx.fillRect(0, 0, w, bh);
      ctx.fillRect(0, h - bh, w, bh);
      ctx.restore();
    }

    // Авто-баланс белого телефона: холодную сцену (ночь, гроза) камера прогревает,
    // тёплый закат подстуживает. Сдвиг мягкий, через soft-light, как цветокор в камере
    if (phone && Math.abs(wb) > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = Math.min(0.5, Math.abs(wb) * 0.62);
      ctx.fillStyle = wb > 0 ? '#ff9a3d' : '#4c86ff';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Цветная засветка от импульса, вспышка входа реплики и линии скорости на сильном ударе.
    // На инвертированном кадре и в глитче засветку гасим, иначе картинка уходит в белое
    const flashPulse = invertK ? 0 : pulse * (1 - glitchK);
    const flashEntry = entryK * (1 - 0.7 * glitchK);
    if (flashPulse > 0.015 || flashEntry > 0.015 || glitchK > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (flashPulse > 0.015) {
        ctx.globalAlpha = Math.min(0.42, flashPulse * 0.34);
        ctx.fillStyle = this._pulseColor || '#ffe600';
        ctx.fillRect(0, 0, w, h);
      }
      if (flashEntry > 0.015) {
        ctx.globalAlpha = Math.min(0.3, flashEntry * 0.3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        this._drawEntryLines(ctx, w, h, line.style.accent, flashEntry);
      }
      if (glitchK > 0.05) this._drawEntryLines(ctx, w, h, this._hitColor || '#ffe600', glitchK * 0.9);
      ctx.restore();
    }

    // Вспышка затвора на селфи-кадре: короткая белая засветка, как от настоящей вспышки
    if (selfieFlash > 0.02) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.62, selfieFlash * selfieFlash * 0.62);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Ночью в кадре с камеры на лбу: тёплый блик налобного фонарика поверх картинки
    if (headMode && nightNow) this._drawHeadLamp(ctx, w, h);

    // Виньетка: на импульсе и ударе края кадра темнеют, взгляд держится в центре
    const vig = clamp(pulse * 0.55 + glitchK * 0.5 + 0.12, 0, 1);
    if (vig > 0.03) {
      const vg = ctx.createRadialGradient(w / 2, h * 0.46, Math.min(w, h) * 0.32, w / 2, h * 0.5, Math.max(w, h) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(0,0,0,${(0.42 * vig).toFixed(3)})`);
      ctx.save();
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Реакция оператора: в углу ролика маленькое окошко с его лицом, которое комментирует происходящее
    if (!headMode) this._drawFaceCam(ctx, w, h, usedDt, entryK);

    // Плёночное зерно и сканлайны поверх картинки: кадр выглядит как живая съёмка с камеры
    this._drawGrain(ctx, w, h);

    // Конфетти на победе, стикеры, верхняя мемная подпись и эмодзи-акценты
    this._drawConfetti(ctx, w, h, usedDt);
    this._drawStamps(ctx, w, h, usedDt);
    this._drawMeme(ctx, w, h, usedDt);
    this._drawEmojiBursts(ctx, w, h, usedDt);

    // Затемнение в конце записи при гибели героя
    const fade = clamp(this.fade || 0, 0, 1);
    if (fade > 0.004) {
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${fade})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    this._drawLine(ctx, w, h, usedDt);

    // Адаптивная частота: если кадр ролика с рендером и текстом занял слишком много, снижаем FPS записи
    const cost = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    if (cost > 13) {
      this.capInterval = Math.min(CAPTURE_SLOW_STEP, interval * 1.18);
    } else if (cost < 5) {
      this.capInterval = Math.max(CAPTURE_STEP, interval * 0.94);
    }
  }

  /**
   * Реакция оператора в углу ролика: второй мини-рендер сцены с камеры перед его лицом
   * и вклейка квадратного окошка в левый верхний угол кадра. Когда оператор говорит,
   * рамка окошка вспыхивает цветом акцента и чуть дёргается на входе реплики.
   */
  _drawFaceCam(ctx, w, h, dt, entryK) {
    const { renderer, scene, friend, avatar, viewmodel } = this;
    if (!renderer || !scene || !friend || !friend.group || !friend.head || !avatar || !viewmodel) return;
    const gl = renderer.domElement;
    const sw = gl.width;
    const sh = gl.height;
    if (!sw || !sh) return;
    // Лицо обновляем ~10 раз в секунду: между обновлениями показываем прошлый кадр,
    // а рамка и субтитры при этом продолжают жить с частотой ролика (метод зовётся каждый кадр)
    const needFace = !this._faceCv || !this._faceCam || (this._faceT += dt) >= 0.1;
    if (needFace) this._faceT = 0;
    // Окошко чуть меньше трети ширины кадра, как вставка-реакция в коротких видео
    const side = Math.max(48, Math.round(w * 0.3));
    if (needFace) {
    const scale = Math.min(1, sw / w, sh / h);
    const fs = Math.max(40, Math.round(side * scale));
    const pr = renderer.getPixelRatio() || 1;
    // Свободное место в GL-буфере: справа от основного кадра или над ним.
    // Если экран совсем маленький, рисуем поверх: основной кадр уже скопирован в 2D-канвас
    const rw = Math.max(1, Math.floor(w * scale));
    const rh = Math.max(1, Math.floor(h * scale));
    let gx = 0;
    let gy = 0;
    if (sw - rw >= fs) gx = sw - fs;
    else if (sh - rh >= fs) gy = rh;

    if (!this._faceCam) {
      this._faceCam = new THREE.PerspectiveCamera(34, 1, 0.05, 60);
      // Мягкая подсветка лица: в сумерках и ночью оператора иначе почти не видно
      this._faceLight = new THREE.PointLight(0xffe2c4, 1.7, 4.5, 2);
      this._faceLight.position.set(0.12, 0.16, 0.12);
      this._faceCam.add(this._faceLight);
      this._faceLight.visible = false;
    }
    const fc = this._faceCam;
    const faceLight = this._faceLight;

    // Камера ставится перед лицом по направлению головы оператора: куда он смотрит,
    // туда и снимает, поэтому в окошке всегда его лицо, а не затылок
    const head = friend.head;
    head.updateWorldMatrix(true, false);
    _facePos.setFromMatrixPosition(head.matrixWorld);
    _faceQ.setFromRotationMatrix(head.matrixWorld);
    _faceFwd.set(0, 0, -1).applyQuaternion(_faceQ).normalize();
    _faceUp.set(0, 1, 0).applyQuaternion(_faceQ).normalize();
    _faceRight.set(1, 0, 0).applyQuaternion(_faceQ).normalize();
    // Глаза и нос находятся чуть выше основания головы: смотрим на центр лица
    _faceLook.copy(_facePos).addScaledVector(_faceUp, 0.15).addScaledVector(_faceFwd, 0.04);
    _faceCamPos.copy(_facePos)
      .addScaledVector(_faceUp, 0.17)
      .addScaledVector(_faceFwd, 1.02)
      .addScaledVector(_faceRight, -0.05);
    fc.position.copy(_faceCamPos);
    fc.up.copy(_faceUp);
    fc.lookAt(_faceLook);
    fc.updateMatrixWorld(true);

    // На время мини-рендера: оператор и герой видны, лопата от первого лица скрыта.
    // Карта теней уже посчитана основным кадром, поэтому второй раз её не пересчитываем
    const vmWas = viewmodel.root.visible;
    const frWas = friend.group.visible;
    const avWas = avatar.group.visible;
    viewmodel.root.visible = false;
    friend.group.visible = true;
    avatar.group.visible = true;
    const scissorWas = renderer.getScissorTest();
    const shadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setScissorTest(true);
    renderer.setViewport(gx / pr, gy / pr, fs / pr, fs / pr);
    renderer.setScissor(gx / pr, gy / pr, fs / pr, fs / pr);
    faceLight.visible = true;
    renderer.render(scene, fc);
    faceLight.visible = false;
    renderer.setScissorTest(scissorWas);
    renderer.setViewport(0, 0, sw / pr, sh / pr);
    renderer.shadowMap.autoUpdate = shadowAuto;
    viewmodel.root.visible = vmWas;
    friend.group.visible = frWas;
    avatar.group.visible = avWas;

    // Кадр из GL-буфера копируем в маленький 2D-канвас, чтобы вклеить в ролик
    let fcv = this._faceCv;
    if (!fcv || fcv.width !== fs || fcv.height !== fs) {
      fcv = document.createElement('canvas');
      fcv.width = fs;
      fcv.height = fs;
      this._faceCv = fcv;
    }
    const fctx = fcv.getContext('2d');
    if (!fctx) return;
    fctx.globalCompositeOperation = 'copy';
    try {
      fctx.drawImage(gl, gx, sh - gy - fs, fs, fs, 0, 0, fs, fs);
    } catch {
      return;
    }
    }
    if (!this._faceCv) return;

    // Вклейка в левый верхний угол: скруглённая рамка, тень, вспышка рамки на реплике оператора
    const line = this._line;
    const speaking = !!line && line.t > 0.02 && line.t < line.dur - 0.06;
    const k = w / 540;
    const margin = Math.round(w * 0.03);
    const rad = side * 0.14;
    const pop = 1 + 0.05 * clamp(entryK, 0, 1);
    const ds = side * pop;
    const dx = margin + (side - ds) / 2;
    const dy = margin + (side - ds) / 2;
    const accent = line ? line.style.accent : '#00f2ea';
    ctx.save();
    // Мягкая тень под окошком, чтобы оно читалось на любом фоне
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 14 * k;
    ctx.shadowOffsetY = 4 * k;
    ctx.fillStyle = '#0b0b10';
    roundRect(ctx, dx, dy, ds, ds, rad * pop);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.save();
    roundRect(ctx, dx, dy, ds, ds, rad * pop);
    ctx.clip();
    ctx.drawImage(this._faceCv, dx, dy, ds, ds);
    ctx.restore();
    // Рамка: белая в покое, в цвет акцента и с лёгкой пульсацией, пока оператор говорит
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, side * (speaking ? 0.026 : 0.018));
    ctx.strokeStyle = speaking ? accent : 'rgba(255, 255, 255, 0.82)';
    if (speaking) ctx.globalAlpha = 0.82 + 0.18 * Math.sin((this._fxT || 0) * 9);
    roundRect(ctx, dx, dy, ds, ds, rad * pop);
    ctx.stroke();
    ctx.restore();
  }

  /** Тёплый блик налобного фонарика в ночном кадре с камеры на лбу героя. */
  _drawHeadLamp(ctx, w, h) {
    try {
      const ft = this._fxT || 0;
      // Едва заметное мерцание, как у настоящего светодиода в темноте
      const flick = 0.9 + 0.1 * Math.sin(ft * 21.7) * Math.sin(ft * 7.1 + 1.3);
      const cx = w * 0.5;
      const cy = h * 0.46;
      const g = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.02, cx, cy, Math.max(w, h) * 0.62);
      g.addColorStop(0, `rgba(255, 232, 176, ${(0.28 * flick).toFixed(3)})`);
      g.addColorStop(0.35, `rgba(255, 224, 160, ${(0.13 * flick).toFixed(3)})`);
      g.addColorStop(0.7, 'rgba(255, 214, 140, 0.035)');
      g.addColorStop(1, 'rgba(255, 210, 130, 0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // Мягкий конус луча от верхнего края кадра к центру: два вложенных луча без резких границ
      const cone = ctx.createLinearGradient(0, 0, 0, h * 0.86);
      cone.addColorStop(0, `rgba(255, 236, 190, ${(0.16 * flick).toFixed(3)})`);
      cone.addColorStop(0.55, `rgba(255, 236, 190, ${(0.05 * flick).toFixed(3)})`);
      cone.addColorStop(1, 'rgba(255, 236, 190, 0)');
      ctx.fillStyle = cone;
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.moveTo(w * 0.46, 0);
      ctx.lineTo(w * 0.54, 0);
      ctx.lineTo(w * 0.86, h * 0.86);
      ctx.lineTo(w * 0.14, h * 0.86);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.moveTo(w * 0.4, 0);
      ctx.lineTo(w * 0.6, 0);
      ctx.lineTo(w, h * 0.86);
      ctx.lineTo(0, h * 0.86);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } catch {
      /* блик не повод ронять кадр */
    }
  }

  /** Плёночное зерно и едва заметные сканлайны: картинка выглядит как живая съёмка с камеры. */
  _drawGrain(ctx, w, h) {
    if (typeof document === 'undefined') return;
    try {
      if (!this._grainTile) {
        const size = 128;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const g = c.getContext('2d');
        if (!g || typeof g.createImageData !== 'function') return;
        const im = g.createImageData(size, size);
        const rnd = seeded(9001);
        for (let i = 0; i < im.data.length; i += 4) {
          const v = rnd() < 0.5 ? 0 : 255;
          im.data[i] = v;
          im.data[i + 1] = v;
          im.data[i + 2] = v;
          im.data[i + 3] = Math.floor(rnd() * 46);
        }
        g.putImageData(im, 0, 0);
        this._grainTile = c;
        this._grainPat = typeof ctx.createPattern === 'function' ? ctx.createPattern(c, 'repeat') : null;
      }
      if (this._grainPat) {
        // Тайл зерна каждый кадр сдвигается, поэтому плёнка «шевелится»
        const ox = Math.floor((this._frame * 37) % 128);
        const oy = Math.floor((this._frame * 53) % 128);
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.translate(-ox, -oy);
        ctx.fillStyle = this._grainPat;
        ctx.fillRect(ox, oy, w, h);
        ctx.restore();
      }
    } catch {
      /* зерно не критично для ролика */
    }
    // Сканлайны: тонкие тёмные строки через каждые несколько пикселей
    try {
      const step = Math.max(3, Math.round(h / 240));
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.055)';
      for (let y = this._frame % step; y < h; y += step) ctx.fillRect(0, y, w, 1);
      ctx.restore();
    } catch {
      /* сканлайны не критичны */
    }
  }

  /** Слабый RGB-сдвиг на средних ударах: цветные кромки без полос и инверсии. */
  _drawSoftGlitch(ctx, gl, sx, sy, sw, sh, w, h, k) {
    if (typeof document === 'undefined') return;
    if (!this._tmpS || this._tmpS.width !== w || this._tmpS.height !== h) {
      this._tmpS = document.createElement('canvas');
      this._tmpS.width = w;
      this._tmpS.height = h;
    }
    if (!this._tmpB || this._tmpB.width !== w || this._tmpB.height !== h) {
      this._tmpB = document.createElement('canvas');
      this._tmpB.width = w;
      this._tmpB.height = h;
    }
    const a = this._tmpS.getContext('2d');
    const b = this._tmpB.getContext('2d');
    if (!a || !b) return;
    a.globalCompositeOperation = 'copy';
    try {
      a.drawImage(gl, sx, sy, sw, sh, 0, 0, w, h);
    } catch {
      return;
    }
    const shift = Math.round(w * (0.004 + 0.006 * k) * (Math.sin(this._fxT * 67) >= 0 ? 1 : -1));
    const ghost = (tint, dx) => {
      b.globalCompositeOperation = 'copy';
      b.drawImage(this._tmpS, 0, 0);
      b.globalCompositeOperation = 'multiply';
      b.fillStyle = tint;
      b.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.12 + 0.06 * k;
      ctx.drawImage(this._tmpB, dx, 0);
      ctx.restore();
    };
    ghost('#ff3a3a', shift);
    ghost('#33e0ff', -shift);
  }

  /** RGB-расслоение и сдвинутые глитч-полосы кадра на сильном ударе. */
  _drawGlitch(ctx, gl, sx, sy, sw, sh, w, h, k) {
    if (!this._tmpA || this._tmpA.width !== w || this._tmpA.height !== h) {
      this._tmpA = document.createElement('canvas');
      this._tmpA.width = w;
      this._tmpA.height = h;
      this._tmpB = document.createElement('canvas');
      this._tmpB.width = w;
      this._tmpB.height = h;
    }
    const a = this._tmpA.getContext('2d');
    const b = this._tmpB.getContext('2d');
    if (!a || !b) return;
    a.globalCompositeOperation = 'copy';
    try {
      a.drawImage(gl, sx, sy, sw, sh, 0, 0, w, h);
    } catch {
      return;
    }
    const shift = Math.round(w * (0.012 + 0.02 * k) * (Math.sin(this._fxT * 91) >= 0 ? 1 : -1));
    // Красный канал уезжает в одну сторону, голубой в другую: на контрасте появляются цветные кромки
    const ghost = (tint, dx) => {
      b.globalCompositeOperation = 'copy';
      b.drawImage(this._tmpA, 0, 0);
      b.globalCompositeOperation = 'multiply';
      b.fillStyle = tint;
      b.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.22;
      ctx.drawImage(this._tmpB, dx, 0);
      ctx.restore();
    };
    ghost('#ff2a2a', shift);
    ghost('#22e6ff', -shift);
    // Глитч-полосы: несколько горизонтальных кусков кадра сдвинуты вбок
    const rnd = seeded(this._hitSeq * 7919 + this._frame * 131);
    const slices = 2 + Math.floor(rnd() * 3);
    ctx.save();
    for (let i = 0; i < slices; i += 1) {
      const y = Math.floor(rnd() * h * 0.82);
      const bh = Math.max(2, Math.floor((0.018 + rnd() * 0.05) * h));
      const dx = Math.round((rnd() * 2 - 1) * w * 0.09 * (0.4 + k));
      ctx.drawImage(this._tmpA, 0, y, w, bh, dx, y, w, bh);
      ctx.fillStyle = i % 2 ? 'rgba(0,242,234,0.35)' : 'rgba(255,77,109,0.35)';
      ctx.fillRect(dx, y, w, Math.max(1, Math.round(h * 0.002)));
    }
    ctx.restore();
  }

  /** Конфетти на победе: бумажки летят сверху вниз и кувыркаются. */
  _spawnConfetti(n, color) {
    const rnd = seeded(4242 + this._hitSeq * 7919);
    for (let i = 0; i < n; i += 1) {
      this._confetti.push({
        x: rnd(),
        y: -0.08 - rnd() * 0.3,
        vx: (rnd() - 0.5) * 0.38,
        vy: 0.38 + rnd() * 0.42,
        rot: rnd() * Math.PI * 2,
        vr: (rnd() - 0.5) * 14,
        size: 0.016 + rnd() * 0.02,
        aspect: 0.45 + rnd() * 0.55,
        color: color && i % 5 === 0 ? color : CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        life: 1.15 + rnd() * 0.85,
        age: 0,
        shape: i % 3,
      });
    }
    // Ограничиваем запас бумажек, чтобы частые победы не копили мусор
    if (this._confetti.length > 160) this._confetti.splice(0, this._confetti.length - 160);
  }

  _drawConfetti(ctx, w, h, dt) {
    const list = this._confetti;
    if (!list || !list.length) return;
    ctx.save();
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      p.age += dt;
      if (p.age >= p.life) {
        list.splice(i, 1);
        continue;
      }
      p.vy += 0.5 * dt;
      p.x += (p.vx + Math.sin(p.age * 7 + p.rot) * 0.05) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const k = p.age / p.life;
      const alpha = k > 0.72 ? clamp((1 - k) / 0.28, 0, 1) : clamp(p.age / 0.05, 0, 1);
      const sz = p.size * w;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x * w, p.y * h);
      ctx.rotate(p.rot);
      if (p.shape === 0) {
        // Прямоугольник кувыркается: высота меняется, как у бумажки в полёте
        const flip = Math.abs(Math.cos(p.age * 11 + p.rot));
        ctx.fillRect(-sz, -sz * p.aspect * flip, sz * 2, sz * 2 * p.aspect * flip + 1);
      } else if (p.shape === 1) {
        ctx.beginPath();
        ctx.arc(0, 0, sz * 0.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.9, sz * 0.8);
        ctx.lineTo(-sz * 0.9, sz * 0.8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /** Комиксные стикеры поверх кадра: влетают с пружинкой, покачиваются и тают. */
  _drawStamps(ctx, w, h, dt) {
    const list = this._stamps;
    if (!list || !list.length) return;
    const family = 'Rubik, "Arial Black", "Segoe UI", Arial, sans-serif';
    const k = w / 540;
    const S = (v) => v * k;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const s = list[i];
      s.t += dt;
      if (s.t >= s.dur) {
        list.splice(i, 1);
        continue;
      }
      const t = s.t;
      const left = s.dur - t;
      const pop = clamp(t / 0.16, 0, 1);
      const out = clamp(left / 0.14, 0, 1);
      const alpha = clamp(t / 0.06, 0, 1) * out;
      if (alpha <= 0.01) continue;
      const sc = (s.big ? 1.12 : 0.96) * (0.35 + 0.65 * easeOutBack(pop)) * (0.94 + 0.06 * out);
      // После влёта стикер слегка покачивается и дрожит, как приклеенный поверх удара
      const wob = Math.sin(t * 26 + i * 1.7) * 0.035 * (1 - pop * 0.4);
      const shakeX = s.big ? Math.sin(t * 61) * S(2.2) * (1 - pop) : 0;
      let fs = S(s.big ? 62 : 52);
      const maxW = w * 0.84;
      ctx.font = 'italic 900 ' + fs + 'px ' + family;
      const tw = ctx.measureText(s.text).width;
      if (tw > maxW) {
        fs = Math.max(S(26), fs * (maxW / tw));
        ctx.font = 'italic 900 ' + fs + 'px ' + family;
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(s.x * w + shakeX, s.y * h);
      ctx.rotate(s.rot + wob);
      ctx.scale(sc, sc);
      ctx.font = 'italic 900 ' + fs + 'px ' + family;
      // Тень-подложка и толстая тёмная обводка держат стикер на любом фоне
      ctx.lineWidth = S(12);
      ctx.strokeStyle = 'rgba(10, 7, 12, 0.95)';
      ctx.strokeText(s.text, S(3), S(4));
      ctx.strokeText(s.text, 0, 0);
      // Заливка цветом события с бликом сверху
      const g = ctx.createLinearGradient(0, -fs * 0.5, 0, fs * 0.5);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.38, s.color);
      g.addColorStop(1, s.color);
      ctx.fillStyle = g;
      ctx.fillText(s.text, 0, 0);
      // Эмодзи-акцент рядом со стикером: влетает с пружинкой и слегка вращается
      if (s.emoji) {
        const ek = easeOutBack(clamp(t / 0.22, 0, 1));
        ctx.save();
        ctx.globalAlpha = alpha * out;
        ctx.translate(tw * 0.5 + S(26), -fs * 0.55 + Math.sin(t * 9) * S(4));
        ctx.rotate(wob * 2.2 + (1 - ek) * 0.3);
        ctx.scale(ek * (0.9 + 0.1 * Math.sin(t * 14)), ek * (0.9 + 0.1 * Math.sin(t * 14)));
        ctx.font = S(46) + 'px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.emoji, 0, 0);
        ctx.restore();
      }
      // Искры-штрихи вокруг крупного стикера: как вспышка в комиксе
      if (s.big) {
        const rot = t * 0.9;
        const rx = Math.max(tw * 0.62, fs * 2.2);
        ctx.strokeStyle = s.color;
        ctx.lineCap = 'round';
        ctx.lineWidth = S(5);
        for (let j = 0; j < 8; j += 1) {
          const a = (j / 8) * Math.PI * 2 + rot;
          const r0 = rx + S(10);
          const r1 = r0 + S(14 + (j % 2 ? 10 : 0)) * (0.5 + 0.5 * pop);
          ctx.globalAlpha = alpha * (0.85 - 0.5 * (1 - out));
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0 * 0.62);
          ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * 0.62);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /** Верхняя мемная подпись в духе POV-роликов: белый текст на тёмной плашке, «POV:» жёлтым. */
  _drawMeme(ctx, w, h, dt) {
    const m = this._meme;
    if (!m) return;
    m.t += dt;
    if (m.t >= m.dur) {
      this._meme = null;
      return;
    }
    const t = m.t;
    const left = m.dur - t;
    const k = w / 540;
    const S = (v) => v * k;
    const pop = clamp(t / 0.2, 0, 1);
    const out = clamp(left / 0.22, 0, 1);
    const alpha = clamp(t / 0.1, 0, 1) * out;
    if (alpha <= 0.01) return;
    const family = 'Rubik, "Segoe UI", Arial, sans-serif';
    const maxW = w * 0.86;
    let fs = S(30);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = '900 ' + fs + 'px ' + family;
    let tw = ctx.measureText(m.text).width;
    if (tw > maxW) {
      fs = Math.max(S(18), fs * (maxW / tw));
      ctx.font = '900 ' + fs + 'px ' + family;
      tw = ctx.measureText(m.text).width;
    }
    const pe = easeOutBack(pop);
    ctx.globalAlpha = alpha;
    ctx.translate(w / 2, h * 0.085 + (1 - pe) * S(-16));
    ctx.rotate(-0.022 + Math.sin(t * 2.4) * 0.006);
    ctx.scale(0.8 + 0.2 * pe, 0.8 + 0.2 * pe);
    ctx.font = '900 ' + fs + 'px ' + family;
    // Плашка-подложка, как у подписей в коротких видео
    const pw = tw + S(30);
    const ph = fs * 1.72;
    ctx.fillStyle = 'rgba(10, 7, 12, 0.72)';
    roundRect(ctx, -pw / 2, -ph / 2, pw, ph, S(10));
    ctx.fill();
    ctx.lineWidth = S(7);
    ctx.strokeStyle = 'rgba(10, 7, 12, 0.92)';
    const pov = /^(POV:)\s*(.+)$/i.exec(m.text);
    if (pov) {
      const w1 = ctx.measureText(pov[1]).width;
      const w2 = ctx.measureText(pov[2]).width;
      const sp = ctx.measureText(' ').width;
      const total = w1 + sp + w2;
      const x1 = -total / 2 + w1 / 2;
      const x2 = -total / 2 + w1 + sp + w2 / 2;
      ctx.strokeText(pov[1], x1, 0);
      ctx.fillStyle = '#ffe600';
      ctx.fillText(pov[1], x1, 0);
      ctx.strokeText(pov[2], x2, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(pov[2], x2, 0);
    } else {
      ctx.strokeText(m.text, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(m.text, 0, 0);
    }
    ctx.restore();
  }

  /** Эмодзи-акценты: смайлы событий влетают сбоку и улетают вверх, тая. */
  _drawEmojiBursts(ctx, w, h, dt) {
    const list = this._emojiBursts;
    if (!list || !list.length) return;
    const k = w / 540;
    const S = (v) => v * k;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = S(58) + 'px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const b = list[i];
      b.t += dt;
      if (b.t >= b.dur) {
        list.splice(i, 1);
        continue;
      }
      const u = b.t / b.dur;
      const alpha = clamp(b.t / 0.06, 0, 1) * clamp((1 - u) / 0.25, 0, 1);
      if (alpha <= 0.01) continue;
      const pop = easeOutBack(clamp(b.t / 0.18, 0, 1));
      const x = (b.x + b.vx * b.t) * w;
      const y = (b.y + b.vy * b.t) * h;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(b.rot * (0.4 + u * 1.4));
      ctx.scale(pop * (1.1 - 0.25 * u), pop * (1.1 - 0.25 * u));
      ctx.fillText(b.emoji, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  /** Линии скорости по краям кадра на входе реплики: центр остаётся чистым. */
  _drawEntryLines(ctx, w, h, color, k) {
    const n = 18;
    const cx = w * 0.5;
    const cy = h * 0.42;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + 0.19;
      const grow = (1 - k) * 0.12 + ((i * 37) % 11) * 0.006;
      const rx = w * 0.58 + grow * w;
      const ry = h * 0.58 + grow * h;
      const x0 = cx + Math.cos(a) * rx;
      const y0 = cy + Math.sin(a) * ry;
      const len = (0.08 + ((i * 13) % 7) * 0.018) * (0.5 + k);
      const x1 = x0 + Math.cos(a) * w * len;
      const y1 = y0 + Math.sin(a) * h * len;
      ctx.globalAlpha = Math.min(0.75, k * 0.8);
      ctx.lineWidth = Math.max(1.5, (i % 3 === 0 ? 5 : 3) * (w / 540));
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Автосубтитры в нижней трети кадра: слова влетают по одному по мере речи с пружинкой и наклоном,
   * звучащее сейчас слово подсвечено караоке-плашкой, ключевое выделено цветом и росчерком.
   * Без подписи «оператор»: голос за кадром читается сам по себе, как в коротких видео.
   */
  _drawLine(ctx, w, h, dt = CAPTURE_STEP) {
    const line = this._line;
    if (!line) return;
    line.t += dt;
    if (line.t >= line.dur) {
      this._line = null;
      return;
    }
    const t = line.t;
    const left = line.dur - t;
    const k = w / 540;
    const S = (v) => v * k;
    const family = 'Rubik, "Segoe UI", Arial, sans-serif';
    const words = line.words;
    const accent = line.style.accent;
    const fadeIn = clamp(t / 0.1, 0, 1);
    const fadeOut = clamp(left / 0.2, 0, 1);
    const scrim = fadeIn * fadeOut;

    // Мягкий скрим в нижней трети: текст читается на светлом песке, центр кадра остаётся чистым
    if (scrim > 0.01) {
      const g = ctx.createLinearGradient(0, h * 0.6, 0, h);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.6, `rgba(0,0,0,${(0.28 * scrim).toFixed(3)})`);
      g.addColorStop(1, `rgba(0,0,0,${(0.46 * scrim).toFixed(3)})`);
      ctx.save();
      ctx.fillStyle = g;
      ctx.fillRect(0, h * 0.6, w, h * 0.4);
      ctx.restore();
    }

    // Крупный жирный шрифт, как в современном монтаже: короткие фразы заметно больше длинных
    const maxW = w - S(64);
    let fontSize = S(words.length <= 2 ? 54 : words.length <= 4 ? 46 : 38);
    let lines = [];
    for (let pass = 0; pass < 8; pass += 1) {
      ctx.font = `900 ${fontSize}px ${family}`;
      lines = [];
      let cur = [];
      let curW = 0;
      // Между словами запас на пружинку и увеличение ключевого слова: иначе соседние слова наскакивают друг на друга
      const sp = ctx.measureText(' ').width * 1.18;
      for (let i = 0; i < words.length; i += 1) {
        const ww = ctx.measureText(words[i]).width;
        const slot = ww * (i === line.keyIdx ? 1.17 : 1.08);
        const gap = cur.length ? sp : 0;
        const add = gap + slot;
        if (cur.length && curW + add > maxW) {
          lines.push(cur);
          cur = [];
          curW = 0;
        }
        const x = curW + (cur.length ? sp : 0);
        cur.push({ i, w: ww, slot, x });
        curW = x + slot;
      }
      if (cur.length) lines.push(cur);
      const fits = lines.length <= 3 && lines.every((ln) => ln[ln.length - 1].x + ln[ln.length - 1].slot <= maxW);
      if (fits) break;
      fontSize *= 0.87;
    }

    const lineH = fontSize * 1.06;
    const blockH = lines.length * lineH;
    // Въезд снизу с пружинкой и плавный уход вверх в конце реплики
    const drop = (1 - easeOutBack(clamp(t / 0.2, 0, 1))) * S(22);
    const outLift = -(1 - fadeOut) * S(14);
    const by = h - S(112) - blockH + drop + outLift;
    // Автосубтитры в духе коротких видео: слова всплывают по мере речи, а то, что звучит сейчас,
    // подсвечивается цветом и лёгким подскоком. Темп реплики распределён на 80% её длины
    const nWords = Math.max(1, words.length);
    const slot = Math.max(0.16, (line.dur * 0.8) / nWords);
    const activeIdx = Math.min(nWords - 1, Math.floor(t / slot));

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (let li = 0; li < lines.length; li += 1) {
      const ln = lines[li];
      const lineW = ln[ln.length - 1].x + ln[ln.length - 1].slot;
      const startX = (w - lineW) / 2;
      const cy = by + lineH * (li + 0.5);
      for (const wd of ln) {
        const t0 = wd.i * slot;
        if (t < t0) continue;
        const local = (t - t0) / 0.17;
        const pop = clamp(local, 0, 1);
        const isKey = wd.i === line.keyIdx;
        const isActive = wd.i === activeIdx;
        const alpha = clamp(local * 1.9, 0, 1) * fadeOut;
        if (alpha <= 0.01) continue;
        // Ключевое слово после влёта ещё раз подпрыгивает, чтобы глаз зацепился за смысл фразы
        const keyBounce = isKey ? 1 + 0.08 * Math.sin(clamp((t - t0 - 0.12) / 0.42, 0, 1) * Math.PI) : 1;
        // Слово, которое звучит сейчас, слегка надувается и опускается к концу своего слота
        const activePop = isActive ? 1 + 0.1 * Math.sin(clamp((t - t0) / slot, 0, 1) * Math.PI) : 1;
        const sc = (0.52 + 0.48 * easeOutBack(pop) + (isKey ? 0.08 * pop : 0)) * keyBounce * activePop;
        // Короткий наклон при влёте и лёгкий наклон ключевого слова, как на монтаже
        const tilt = (1 - pop) * (wd.i % 2 ? -0.14 : 0.14) + (isKey ? -0.035 : 0);
        const cx = startX + wd.x + wd.w / 2;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.scale(sc, sc);
        ctx.font = `900 ${fontSize}px ${family}`;
        // Караоке-подсветка: под звучащим словом проезжает мягкая плашка цвета акцента
        if (isActive && !isKey) {
          ctx.fillStyle = accent;
          ctx.globalAlpha = alpha * 0.36;
          roundRect(ctx, -wd.w / 2 - S(10), -fontSize * 0.56, wd.w + S(20), fontSize * 1.12, S(12));
          ctx.fill();
          ctx.globalAlpha = alpha;
        }
        // Толстая тёмная обводка держит контраст на любом фоне
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.lineWidth = S(10);
        ctx.strokeStyle = 'rgba(8, 6, 12, 0.9)';
        ctx.strokeText(words[wd.i], 0, 0);
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = S(9);
        ctx.shadowOffsetY = S(5);
        // Пока слово звучит, оно окрашено в акцент, как в автосубтитрах
        ctx.fillStyle = isKey || isActive ? accent : line.style.main;
        ctx.fillText(words[wd.i], 0, 0);
        // Подсветка-росчерк под ключевым словом: выезжает слева направо после появления слова
        if (isKey) {
          const u = clamp((t - t0 - 0.05) / 0.22, 0, 1);
          if (u > 0.01) {
            const e = easeOutBack(u);
            const hw = wd.w * 0.94;
            const x0 = -hw / 2;
            const uh = S(8);
            const uy = fontSize * 0.52;
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
            ctx.fillStyle = accent;
            roundRect(ctx, x0, uy, Math.max(uh, hw * e), uh, uh / 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }
    ctx.restore();

  }
}
