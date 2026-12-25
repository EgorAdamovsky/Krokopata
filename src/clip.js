import { clamp } from './config.js';

// Запись ролика для TikTok: друг-оператор снимает игрока со стороны,
// кадр обрезается под вертикаль 9:16. Пишется ОДНО видео: чистый кадр
// без интерфейса эфира и без музыки, но со всеми звуками игры (удары,
// шаги, песок, крики крокодилов) и репликами оператора (они рисуются
// субтитрами, потому что speechSynthesis в MediaRecorder не попадает).
const CAPTURE_FPS = 24;
const CAPTURE_STEP = 1 / CAPTURE_FPS;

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
    // Текущая реплика оператора в кадре: { text, label, t, dur }
    this._line = null;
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
    this.fade = 0;
    this._line = null;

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

  /** Остановить запись и получить ролик: { url, blob, ext, duration, size, meta, ... }. */
  stop() {
    if (!this.recording || !this.recorder) return Promise.resolve(null);
    this.recording = false;
    this.duration = (performance.now() - this.startedAt) / 1000;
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
   * поэтому его слова показываются субтитром внизу кадра.
   */
  showLine(text, label = '') {
    const s = String(text || '').trim();
    if (!s) return;
    const dur = Math.min(4.6, Math.max(1.8, 0.9 + s.length * 0.075));
    this._line = { text: s, label: String(label || '').toUpperCase(), t: 0, dur };
  }

  /** Убрать субтитр с кадра (при сбросе записи). */
  clearLine() {
    this._line = null;
  }

  /** Отрисовать кадр с камеры друга в канвас ролика. Вызывать до основного рендера. */
  capture(dt = CAPTURE_STEP) {
    if (!this.recording) return;
    // Кадр ролика обновляем не каждый кадр игры, а 24 раза в секунду:
    // второй рендер сцены заметно дешевле, а на видео разницы не видно
    this._capAcc += dt;
    if (this._capAcc < CAPTURE_STEP) return;
    this._capAcc = Math.min(this._capAcc - CAPTURE_STEP, CAPTURE_STEP);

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
    try {
      ctx.drawImage(gl, 0, sy, rw, rh, 0, 0, w, h);
    } catch {
      return;
    }
    // Затемнение в конце записи при гибели героя
    const fade = clamp(this.fade || 0, 0, 1);
    if (fade > 0.004) {
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${fade})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    this._drawLine(ctx, w, h);
  }

  _drawLine(ctx, w, h) {
    const line = this._line;
    if (!line) return;
    line.t += CAPTURE_STEP;
    if (line.t >= line.dur) {
      this._line = null;
      return;
    }
    const k = w / 540;
    const S = (v) => v * k;
    const alpha = Math.min(clamp(line.t / 0.15, 0, 1), clamp((line.dur - line.t) / 0.3, 0, 1));
    const family = 'Rubik, "Segoe UI", Arial, sans-serif';
    const fontSize = S(30);
    const lineH = S(38);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${fontSize}px ${family}`;
    const lines = wrapLines(ctx, line.text, w - S(96));
    let textW = 0;
    for (const l of lines) textW = Math.max(textW, ctx.measureText(l).width);
    const padX = S(22);
    const padY = S(13);
    const tagH = line.label ? S(24) : 0;
    const boxW = Math.min(w - S(32), Math.max(textW, S(120)) + padX * 2);
    const boxH = lines.length * lineH + padY * 2 + tagH;
    const cx = w / 2;
    const by = h - S(150) - boxH;

    roundRect(ctx, cx - boxW / 2, by, boxW, boxH, S(16));
    ctx.fillStyle = 'rgba(8, 6, 10, 0.62)';
    ctx.fill();
    ctx.lineWidth = S(2);
    ctx.strokeStyle = 'rgba(0, 242, 234, 0.6)';
    ctx.stroke();

    if (line.label) {
      ctx.fillStyle = '#00f2ea';
      ctx.font = `800 ${S(14)}px ${family}`;
      ctx.fillText(line.label, cx, by + padY + tagH / 2 - S(2));
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${fontSize}px ${family}`;
    ctx.lineJoin = 'round';
    for (let i = 0; i < lines.length; i += 1) {
      const ty = by + padY + tagH + lineH * (i + 0.5) + S(4);
      ctx.lineWidth = S(6);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.strokeText(lines[i], cx, ty);
      ctx.fillText(lines[i], cx, ty);
    }
    ctx.restore();
  }
}
