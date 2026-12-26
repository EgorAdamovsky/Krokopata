import { clamp } from './config.js';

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
// Служебные слова: ключевым для акцента выбираем самое длинное значимое слово реплики
const LINE_STOP = new Set([
  'и', 'а', 'но', 'в', 'во', 'на', 'не', 'ни', 'с', 'со', 'к', 'о', 'об', 'от', 'до', 'по', 'за', 'из', 'у',
  'же', 'бы', 'ли', 'то', 'это', 'этот', 'эта', 'эти', 'как', 'что', 'чтобы', 'ты', 'я', 'он', 'она', 'они',
  'мы', 'вы', 'мне', 'тебя', 'его', 'её', 'их', 'так', 'там', 'тут', 'вот', 'уже', 'ещё', 'еще', 'или', 'да',
  'нет', 'оу', 'ой', 'ах', 'вау', 'ну', 'всё', 'все', 'мой', 'моя', 'твой', 'свой', 'сам', 'меня', 'тебе',
]);

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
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

/** Разбить длинную реплику на строки по ширине кадра. */
function wrapLines(ctx, text, maxW) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let cur = '';
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (!cur || ctx.measureText(next).width <= maxW) cur = next;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export class ClipRecorder {
  constructor({ renderer, scene, camera, friend, avatar, viewmodel, sound = null }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.friend = friend;
    this.avatar = avatar;
    this.viewmodel = viewmodel;
    // Общий звук игры: его шина эффектов идёт в звуковую дорожку ролика
    this.sound = sound;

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
    this._pulse = 0;
    this._pulseColor = '#ffe600';
    this._fxT = 0;
  }

  /** Импульс монтажа на важном событии: удар, бросок в пасть, укус, победа. */
  pulse(amount = 0.6, color = '#ffe600') {
    if (!this.recording || this.paused) return;
    this._pulse = Math.min(1.35, (this._pulse || 0) + amount);
    this._pulseColor = color || '#ffe600';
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
    this._pulse = 0;
    this._pulseColor = '#ffe600';
    this._fxT = 0;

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
  showLine(text, label = '') {
    void label;
    const s = String(text || '').trim();
    if (!s) return;
    const words = s.split(/\s+/).filter(Boolean);
    // Короткие динамичные фразы в духе современного монтажа: 1.5-2.9 с на реплику
    const dur = Math.min(2.9, Math.max(1.5, 0.78 + words.length * 0.24));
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

    // Кадр ролика рисуем не на весь экран, а в угол основного канваса размером
    // с вертикальный кадр (или меньше, если экран меньше 9:16). Второй WebGL-контекст
    // не нужен, а GPU тратит силы только на пиксели, которые попадут в видео.
    // Камера смотрит с aspect 9:16, поэтому кадр заполняет канвас без кропа.
    const pr = renderer.getPixelRatio() || 1;
    const scale = Math.min(1, sw / w, sh / h);
    const rw = Math.max(1, Math.floor(w * scale));
    const rh = Math.max(1, Math.floor(h * scale));
    const cam = friend.camera;
    const aspect = w / h;
    if (Math.abs(cam.aspect - aspect) > 0.0001) {
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld(true);
    const scissorWas = renderer.getScissorTest();
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, rw / pr, rh / pr);
    renderer.setScissor(0, 0, rw / pr, rh / pr);
    renderer.render(scene, cam);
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

    // Монтажные акценты: новая реплика и игровой импульс дают короткий зум-панч, тряску и вспышку
    this._fxT += usedDt;
    const line = this._line;
    const entryK = line && line.t < 0.34 ? Math.exp(-line.t * 8.5) : 0;
    this._pulse = Math.max(0, (this._pulse || 0) * Math.exp(-usedDt * 6.2));
    const pulse = this._pulse || 0;
    const zoom = 1 + 0.055 * entryK + 0.075 * pulse;
    const shakeAmp = 0.006 * entryK + 0.02 * pulse;
    const shx = Math.sin(this._fxT * 73) * shakeAmp * w;
    const shy = Math.cos(this._fxT * 61) * shakeAmp * h;
    try {
      if (zoom > 1.001) {
        const dw = w * zoom;
        const dh = h * zoom;
        ctx.drawImage(gl, 0, sy, rw, rh, (w - dw) / 2 + shx, (h - dh) / 2 + shy, dw, dh);
      } else {
        ctx.drawImage(gl, 0, sy, rw, rh, 0, 0, w, h);
      }
    } catch {
      return;
    }

    // Цветная засветка от импульса и белая вспышка на входе реплики: кадр звучит как монтаж
    if (pulse > 0.015 || entryK > 0.015) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (pulse > 0.015) {
        ctx.globalAlpha = Math.min(0.42, pulse * 0.34);
        ctx.fillStyle = this._pulseColor || '#ffe600';
        ctx.fillRect(0, 0, w, h);
      }
      if (entryK > 0.015) {
        ctx.globalAlpha = Math.min(0.3, entryK * 0.3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        this._drawEntryLines(ctx, w, h, line.style.accent, entryK);
      }
      ctx.restore();
    }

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
   * Монтажный субтитр в нижней трети кадра: слова влетают по одному с пружинкой и лёгким наклоном,
   * ключевое слово выделено цветом и подсветкой-росчерком. Сверху у блока появляется наклонный
   * стикер «оператор», как в отредактированном ролике.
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
    const stagger = Math.min(0.075, 0.5 / Math.max(1, words.length - 1));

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
        const t0 = 0.04 + wd.i * stagger;
        if (t < t0) continue;
        const local = (t - t0) / 0.17;
        const pop = clamp(local, 0, 1);
        const isKey = wd.i === line.keyIdx;
        const alpha = clamp(local * 1.9, 0, 1) * fadeOut;
        if (alpha <= 0.01) continue;
        // Ключевое слово после влёта ещё раз подпрыгивает, чтобы глаз зацепился за смысл фразы
        const keyBounce = isKey ? 1 + 0.08 * Math.sin(clamp((t - t0 - 0.12) / 0.42, 0, 1) * Math.PI) : 1;
        const sc = (0.52 + 0.48 * easeOutBack(pop) + (isKey ? 0.08 * pop : 0)) * keyBounce;
        // Короткий наклон при влёте и лёгкий наклон ключевого слова, как на монтаже
        const tilt = (1 - pop) * (wd.i % 2 ? -0.14 : 0.14) + (isKey ? -0.035 : 0);
        const cx = startX + wd.x + wd.w / 2;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.scale(sc, sc);
        ctx.font = `900 ${fontSize}px ${family}`;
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
        ctx.fillStyle = isKey ? accent : line.style.main;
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

    // Наклонный стикер «ОПЕРАТОР» над субтитром: влетает с пружинкой и держит реплику как часть монтажа
    if (fadeIn > 0.01) {
      const sk = easeOutBack(clamp(t / 0.24, 0, 1));
      const fs = S(16);
      const label = 'ОПЕРАТОР';
      ctx.save();
      ctx.translate(w / 2 - S(4), by - S(18) + (1 - sk) * S(14) + outLift * 0.6);
      ctx.rotate(-0.055);
      ctx.scale(0.72 + 0.28 * sk, 0.72 + 0.28 * sk);
      ctx.globalAlpha = fadeIn * fadeOut;
      ctx.font = `900 ${fs}px ${family}`;
      const tw = ctx.measureText(label).width;
      const pw = tw + fs * 2.2;
      const ph = fs * 1.85;
      // Тёмная обводка и цветная плашка в цвет акцента реплики
      roundRect(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
      ctx.fillStyle = accent;
      ctx.strokeStyle = 'rgba(8, 6, 12, 0.92)';
      ctx.lineWidth = S(4);
      ctx.stroke();
      ctx.fill();
      // Маленький микрофон слева от надписи
      const tcx = fs * 0.36;
      const mx = tcx - tw / 2 - fs * 0.66;
      ctx.fillStyle = '#140b07';
      roundRect(ctx, mx - fs * 0.19, -fs * 0.46, fs * 0.38, fs * 0.62, fs * 0.19);
      ctx.fill();
      ctx.strokeStyle = '#140b07';
      ctx.lineWidth = Math.max(1.2, fs * 0.12);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(mx, -fs * 0.14, fs * 0.33, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mx, fs * 0.19);
      ctx.lineTo(mx, fs * 0.38);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, tcx, fs * 0.04);
      ctx.restore();
    }
  }
}
