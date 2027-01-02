import * as THREE from 'three';
import { ARENA, clamp } from './config.js';
import { TEXTS } from './texts.js';
import { muxMp4 } from './mp4mux.js';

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
// Тексты монтажа (стоп-слова субтитров, стикеры) живут в TEXTS.clip:
// так они переводятся вместе с остальной игрой, а ролик выходит на выбранном языке.
const LINE_STOP = new Set(TEXTS.clip.stop || []);
const STAMPS = TEXTS.clip.stamps;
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

// Кинокамера: супер-ракурсы без оглядки на правдоподобность, каждый план раскрывается за ~2.4 с
const CINE_SHOTS = ['low', 'orbit', 'crane', 'croc', 'push', 'wide'];
const CINE_SHOT_DUR = 2.4;
// Базовый угол и запас от забора: камера не проваливается в песок и за ограду
const CINE_FOV = 50;
const CINE_FENCE_MARGIN = 1.8;
// Камера наблюдения: статичный ракурс с высоты забора, смотрит в центр вольера
const CCTV_ANGLE = -0.72;
// Камера висит внутри забора: снаружи в объектив упирались кроны деревьев
const CCTV_RADIUS = 18.4;
const CCTV_Y = 4.6;
// Вертикальный кадр 9:16 при том же расстоянии: шире вертикальный угол, чтобы в кадр попадал вольер,
// а не узкая полоса; это даёт характерный широкоугольный «глазок» наблюдения
const CCTV_FOV = 88;
// Осторожный авто-зум камеры наблюдения: когда герой далеко от камеры, кадр медленно сужается,
// но не сильнее нижнего предела и не быстрее нескольких градусов в секунду, чтобы не было рывков
const CCTV_MIN_FOV = 60;
const CCTV_ZOOM_RATE = 5.5;
// PTZ камеры наблюдения: она не стоит колом, а медленно доворачивается за героем.
// Поворот только по горизонтали (в пределах ±0.42 рад), наклон зафиксирован,
// скорость — не быстрее 0.22 рад/с, иначе на записи камера дёргалась бы за каждым рывком игрока.
const CCTV_MAX_YAW = 0.42;
const CCTV_TURN_SPEED = 0.22;
const CCTV_SETTLE = 1.05;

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

// Ролик — MP4 (H.264 + AAC) основным форматом; WebM остаётся запасным, если
// MP4 в браузере недоступен (TRUTH.md, п.7).
// Основной путь — WebCodecs: сами кодируем кадры и звук и собираем MP4 своим
// муксером (mp4mux.js). Метки кадров и сэмплов звука берутся из собственных
// часов записи (реальное время без пауз), поэтому подвисание игры не сдвигает
// звук относительно картинки: кадр просто дольше висит на экране.
// Запасной путь для браузеров без WebCodecs — MediaRecorder: сначала пробуем MP4,
// если он недоступен — WebM (VP9/VP8 + Opus). Кадры в него отдаёт канвас-«насос»
// (_startPump) ровно 20 раз в секунду.
export const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.4D401F,mp4a.40.2',
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
  // Запасной формат, если MP4 в браузере не пишется
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

// Есть ли в браузере WebCodecs для H.264 + AAC
function hasWebCodecs() {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof AudioData !== 'undefined' &&
    (typeof window === 'undefined' || window.isSecureContext !== false)
  );
}

export function pickMime() {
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

/** Копия ArrayBuffer/ArrayBufferView в собственный Uint8Array (description кодеков). */
function copyBytes(src) {
  if (!src) return null;
  try {
    if (src instanceof ArrayBuffer) return new Uint8Array(src.slice(0));
    if (ArrayBuffer.isView(src)) {
      const out = new Uint8Array(src.byteLength);
      out.set(new Uint8Array(src.buffer, src.byteOffset, src.byteLength));
      return out;
    }
  } catch {
    /* пусть будет null */
  }
  return null;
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
    // Камера ролика: 'operator' - друг снимает героя со стороны, 'head' - камера на лбу героя (вид от первого лица),
    // 'cctv' - камера наблюдения (медленный PTZ за героем), 'cinema' - кинокамера с супер-ракурсами
    this.clipCam = 'operator';
    // Камеры новых ракурсов: создаются лениво под размер канваса ролика
    this._cctvCam = null;
    this._cctvCaption = '';
    this._cctvFov = CCTV_FOV;
    this._cineCam = null;
    this._cineShot = '';
    this._cineShotSeq = 0;
    this._cineIdx = -1;
    this._cineShotsSeen = [];
    // Хук игры: идёт ли сейчас ночь (для налобного фонарика в режиме камеры на лбу)
    this.isNight = null;
    // Налобный фонарик: создаётся при первом ночном кадре в режиме 'head'
    this._headLamp = null;

    // WebCodecs-путь: родной H.264/AAC и собственный муксер MP4
    this._wcAvailable = hasWebCodecs();
    this._wcMode = false;
    this._wc = null;
    this._wcTimer = 0;
    this.supported =
      this._wcAvailable ||
      (typeof MediaRecorder !== 'undefined' &&
        typeof HTMLCanvasElement !== 'undefined' &&
        typeof HTMLCanvasElement.prototype.captureStream === 'function');
    this.mime = pickMime();
    if (!this._wcAvailable && !this.mime) this.supported = false;

    this.w = 540;
    this.h = 960;
    // Единственный канвас ролика: чистый кадр без интерфейса
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.ctx = this.canvas.getContext('2d');
    // Канвас-«насос» для рекордера: тот же кадр ролика, но отдаваемый ровно 20 раз в секунду
    this.pump = document.createElement('canvas');
    this.pump.width = this.w;
    this.pump.height = this.h;
    this.pumpCtx = this.pump.getContext('2d');
    this._pumpTimer = 0;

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

  /** Сброс всего монтажного состояния: импульсы, стикеры, конфетти, глитч. */
  _resetEdit() {
    // Проба кадров начинается заново с каждого нового ролика
    this._captureProbe = null;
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
    // Комиксные стикеры
    this._stamps = [];
    // Конфетти на победе
    this._confetti = [];
    // Эмодзи-акценты, вылетающие на событиях
    this._emojiBursts = [];
    // Буферы для RGB-расслоения и глитч-полос: создаются при первом использовании
    this._tmpA = null;
    this._tmpB = null;
    this._tmpS = null;
    // Зерно плёнки и сканлайны: тайл и готовая картинка полос создаются один раз
    this._grainTile = null;
    this._grainPat = null;
    this._scanCv = null;
    // Вспышка затвора на селфи-кадре
    this._selfieFlash = 0;
    // Камера наблюдения: подпись ролика, доворот PTZ и время срыва строк
    this._cctvCaption = '';
    this._cctvYaw = 0;
    this._cctvPitch = 0;
    this._cctvTearAt = -99;
    this._cctvTearNext = null;
    // Дрожание строк и потери сигнала камеры наблюдения
    this._cctvJitAt = -99;
    this._cctvJitNext = null;
    this._cctvJitDur = 0;
    this._cctvJitBands = null;
    this._cctvDropAt = -99;
    this._cctvDropNext = null;
    this._cctvDropDur = 0;
    this._cctvDropY = 0;
    this._cctvDropH = 0.25;
    // Кинокамера: текущий план
    this._cineShot = '';
    this._cineShotSeq = 0;
    this._cineIdx = -1;
    this._cineShotsSeen = [];
  }

  /**
   * Импульс монтажа на важном событии. kind: bonk, crit, ko, sand, poop, egg, selfie,
   * qte, dodge, hurt, win, death. По нему выбираются стикер и сила глитча.
   */
  pulse(amount = 0.6, color = '#ffe600', kind = '') {
    if (!this.recording || this.paused) return;
    // Камера наблюдения — сырой архив: никаких стикеров, конфетти, эмодзи и вспышек
    if (this.clipCam === 'cctv') return;
    // QTE и уворот в ролике не дают вспышки, глитча, зума и тряски: только стикер с эмодзи,
    // чтобы начало полосы не «портило» кадр резкой засветкой
    if (kind === 'qte' || kind === 'dodge') {
      this._hitSeq += 1;
      this._onEdit(kind, amount, color || '#ffe600');
      return;
    }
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

  /** Отреагировать на игровое событие монтажом: стикер, конфетти. */
  _onEdit(kind, amount, color) {
    if (this.clipCam === 'cctv') return;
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
  }

  // ============================================================
  //  WEBCODECS + СВОЙ MP4: РОВНАЯ ЗАПИСЬ СО ЗВУКОМ В ТАКТ
  // ============================================================

  /** Запуск WebCodecs-конвейера: H.264-видео, AAC-звук, муксер MP4. */
  _startWc() {
    const w = this.w;
    const h = this.h;
    let ve = null;
    try {
      ve = new VideoEncoder({
        output: (chunk, meta) => this._onWcVideo(chunk, meta),
        error: (e) => {
          if (this._wc) this._wc.vErr = e || 'video encoder error';
        },
      });
      ve.configure({
        codec: 'avc1.42001f',
        width: w,
        height: h,
        bitrate: w <= 360 ? 1500000 : 2000000,
        framerate: CAPTURE_FPS,
        avc: { format: 'avc' },
        latencyMode: 'realtime',
      });
    } catch {
      try {
        if (ve && ve.state !== 'closed') ve.close();
      } catch {
        /* уже закрыт */
      }
      return false;
    }
    if (ve.state !== 'configured') {
      try {
        ve.close();
      } catch {
        /* уже закрыт */
      }
      return false;
    }
    this._wc = {
      ve,
      ae: null,
      wc: null,
      video: [],
      audio: [],
      avcC: null,
      asc: null,
      vErr: null,
      aErr: null,
      sampleRate: 48000,
      audioSamples: 0,
      pcmRest: null,
      rawBlocks: [],
      pauseIntervals: [],
      frames: 0,
      lastTs: -1,
    };
    this._wcMode = true;
    this.recorder = null;
    this.recording = true;
    this._capAcc = CAPTURE_STEP;
    // Первый кадр — чёрный, чтобы в начале ролика не мелькала прозрачность
    try {
      this.ctx.fillStyle = '#000000';
      this.ctx.fillRect(0, 0, w, h);
    } catch {
      /* канвас нарисует следующий кадр */
    }
    this._startWcPump();
    // Звук запускаем асинхронно: модуль AudioWorklet грузится один раз на контекст
    this._startWcAudio();
    return true;
  }

  /** Включить PCM-ответвитель звука и AAC-энкодер под частоту аудиоконтекста. */
  async _startWcAudio() {
    const wc = this._wc;
    const sound = this.sound;
    if (!wc || !sound || typeof sound.beginPcmCapture !== 'function') return;
    try {
      // Захват включаем сразу, без ожиданий: startShift может надолго занять поток
      const startCtx = sound.ctx ? sound.ctx.currentTime : 0;
      const startWall = this._elapsed();
      const capture = await sound.beginPcmCapture({ cctv: this.clipCam === 'cctv' }, (block) => this._onWcPcm(block));
      if (this._wc !== wc || !this._wcMode) {
        // Запись уже отменили, пока грузился модуль
        if (capture && typeof sound.endCapture === 'function') {
          try {
            sound.endCapture();
          } catch {
            /* уже отключено */
          }
        }
        return;
      }
      if (!capture) return;
      wc.sampleRate = capture.sampleRate || 48000;
      wc.audioCtx0 = startCtx || (typeof capture.ctxTime0 === 'number' ? capture.ctxTime0 : 0);
      wc.audioWall0 = startWall;
      wc.audioBaseUs = null;
      this._wcAudioCapture = capture;
      let ae = null;
      try {
        ae = new AudioEncoder({
          output: (chunk, meta) => this._onWcAudio(chunk, meta),
          error: (e) => {
            if (this._wc) this._wc.aErr = e || 'audio encoder error';
          },
        });
        ae.configure({
          codec: 'mp4a.40.2',
          sampleRate: wc.sampleRate,
          numberOfChannels: 1,
          bitrate: 128000,
        });
      } catch {
        try {
          if (ae && ae.state !== 'closed') ae.close();
        } catch {
          /* уже закрыт */
        }
        ae = null;
      }
      if (!ae || ae.state !== 'configured') {
        // Звук не закодировать — пишем хотя бы видео
        try {
          sound.endCapture();
        } catch {
          /* уже отключено */
        }
        this._wcAudioCapture = null;
        wc.rawBlocks.length = 0;
        return;
      }
      wc.ae = ae;
      // Блоки, пришедшие до готовности энкодера, досылаем сейчас
      const pending = wc.rawBlocks.splice(0);
      for (const b of pending) this._onWcPcm(b);
    } catch {
      /* без звука ролик всё равно соберётся */
    }
  }

  /** Блок PCM из AudioWorklet: выкидываем сэмплы пауз и копим ровный поток под AAC. */
  _onWcPcm(block) {
    const wc = this._wc;
    if (!wc || !this._wcMode) return;
    const data = block && block.data;
    if (!data || !data.length) return;
    if (!wc.ae) {
      // Энкодер ещё не готов: держим только последние блоки, чтобы не копить мусор
      if (wc.rawBlocks.length < 8) wc.rawBlocks.push({ t: block.t, data: data.slice(0) });
      return;
    }
    const rate = wc.sampleRate;
    const t0 = block.t || 0;
    const intervals = wc.pauseIntervals;
    // Привязка звука к часам записи. Часы контекста могут стоять, пока он просыпается
    // после первого жеста, поэтому момент рождения блока ищем через пару «сейчас»:
    // время контекста и время записи. Ответвитель шлёт блоки с задержкой в очередь,
    // но она одинакова для обоих часов, а подвисание потока сдвигает их вместе.
    if (wc.audioBaseUs == null) {
      let pausedBefore = 0;
      for (const p of intervals) {
        if (t0 > p.a) pausedBefore += Math.max(0, Math.min(t0, p.b) - p.a);
      }
      const ctxNow = this.sound && this.sound.ctx ? this.sound.ctx.currentTime : wc.audioCtx0 || 0;
      const wallNow = typeof this._elapsed === 'function' ? this._elapsed() : wc.audioWall0 || 0;
      const wallAtBlock = wallNow + (t0 - ctxNow);
      const base = (wallAtBlock - pausedBefore) * 1e6;
      wc.audioBaseUs = Math.max(0, Math.round(base));
    }
    let samples = data;
    if (intervals.length) {
      const kept = new Float32Array(data.length);
      let k = 0;
      for (let i = 0; i < data.length; i += 1) {
        const ct = t0 + i / rate;
        let inPause = false;
        for (const p of intervals) {
          if (ct >= p.a && ct < p.b) {
            inPause = true;
            break;
          }
        }
        if (!inPause) kept[k++] = data[i];
      }
      if (k === 0) return;
      samples = k === data.length ? data : kept.subarray(0, k);
    }
    let all;
    if (wc.pcmRest && wc.pcmRest.length) {
      all = new Float32Array(wc.pcmRest.length + samples.length);
      all.set(wc.pcmRest, 0);
      all.set(samples, wc.pcmRest.length);
    } else {
      all = samples;
    }
    const FRAME = 1024;
    let off = 0;
    while (all.length - off >= FRAME) {
      this._wcEncodePcm(all.subarray(off, off + FRAME));
      off += FRAME;
    }
    wc.pcmRest = off < all.length ? all.slice(off) : null;
  }

  /** Отдать 1024 моно-сэмпла в AAC-энкодер; метка — по счёту сэмплов (ровный поток без пауз). */
  _wcEncodePcm(frame) {
    const wc = this._wc;
    if (!wc || !wc.ae || wc.ae.state !== 'configured') return;
    const tsUs = (wc.audioBaseUs || 0) + Math.round((wc.audioSamples / wc.sampleRate) * 1e6);
    try {
      const ad = new AudioData({
        format: 'f32-planar',
        sampleRate: wc.sampleRate,
        numberOfFrames: frame.length,
        numberOfChannels: 1,
        timestamp: tsUs,
        data: frame,
      });
      wc.ae.encode(ad);
      ad.close();
      wc.audioSamples += frame.length;
    } catch {
      /* пропуск одного пакета не повод ронять запись */
    }
  }

  _onWcVideo(chunk, meta) {
    const wc = this._wc;
    if (!wc) return;
    if (meta && meta.decoderConfig && meta.decoderConfig.description && !wc.avcC) {
      wc.avcC = copyBytes(meta.decoderConfig.description);
    }
    const buf = new Uint8Array(chunk.byteLength);
    try {
      chunk.copyTo(buf);
    } catch {
      return;
    }
    wc.video.push({ data: buf, timestampUs: chunk.timestamp, key: chunk.type === 'key' });
  }

  _onWcAudio(chunk, meta) {
    const wc = this._wc;
    if (!wc) return;
    if (meta && meta.decoderConfig && meta.decoderConfig.description && !wc.asc) {
      wc.asc = copyBytes(meta.decoderConfig.description);
    }
    const buf = new Uint8Array(chunk.byteLength);
    try {
      chunk.copyTo(buf);
    } catch {
      return;
    }
    wc.audio.push({
      data: buf,
      timestampUs: chunk.timestamp,
      durationUs: chunk.duration || Math.round((1024 / wc.sampleRate) * 1e6),
    });
  }

  /**
   * Ровная подача кадров в H.264-энкодер: каждые 50 мс берём текущий кадр ролика.
   * Метка кадра — реальное время записи (без пауз), а не номер тика, поэтому
   * при подвисании игры метка следующего кадра честно прыгает на длину подвисания
   * и совпадает с метками звука: синхрон не разъезжается.
   */
  _startWcPump() {
    this._stopWcPump();
    const tick = () => {
      const wc = this._wc;
      if (!wc || !this._wcMode || !this.recording || this.paused) return;
      const ve = wc.ve;
      if (!ve || ve.state !== 'configured') return;
      // Энкодер не успевает — пропускаем кадр, чтобы не копить очередь
      if (typeof ve.encodeQueueSize === 'number' && ve.encodeQueueSize > 10) return;
      let tsUs = Math.round(this._elapsed() * 1e6);
      if (tsUs <= wc.lastTs) tsUs = wc.lastTs + 1000;
      try {
        const frame = new VideoFrame(this.canvas, { timestamp: tsUs, duration: Math.round(CAPTURE_STEP * 1e6) });
        const keyFrame = wc.frames % CAPTURE_FPS === 0;
        ve.encode(frame, { keyFrame });
        frame.close();
        wc.frames += 1;
        wc.lastTs = tsUs;
      } catch {
        /* кадр не готов — следующий тик повторит */
      }
    };
    tick();
    this._wcTimer = setInterval(tick, Math.round(CAPTURE_STEP * 1000));
  }

  _stopWcPump() {
    if (this._wcTimer) {
      clearInterval(this._wcTimer);
      this._wcTimer = 0;
    }
  }

  /** Завершить WebCodecs-запись, дожать энкодеры и собрать MP4 своим муксером. */
  async _stopWc() {
    this._stopWcPump();
    const wc = this._wc;
    if (!wc) return null;
    // Хвост PCM из ворклета: просим слить недобранный блок и даём ему дойти
    const capture = this._wcAudioCapture;
    if (capture && typeof capture.flush === 'function') {
      try {
        capture.flush();
      } catch {
        /* уже отключён */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
    if (this._wcAudioCapture && this.sound && typeof this.sound.endCapture === 'function') {
      try {
        this.sound.endCapture();
      } catch {
        /* уже отключено */
      }
    }
    this._wcAudioCapture = null;
    if (wc.ae && wc.ae.state === 'configured') {
      try {
        await wc.ae.flush();
      } catch {
        /* энкодер уже упал */
      }
    }
    if (wc.ve && wc.ve.state === 'configured') {
      try {
        await wc.ve.flush();
      } catch {
        /* энкодер уже упал */
      }
    }
    try {
      if (wc.ae && wc.ae.state !== 'closed') wc.ae.close();
    } catch {
      /* уже закрыт */
    }
    try {
      if (wc.ve && wc.ve.state !== 'closed') wc.ve.close();
    } catch {
      /* уже закрыт */
    }
    this._wcMode = false;
    this._wc = null;
    return this._assembleWc(wc);
  }

  /** Сборка готового ролика из WebCodecs-чанков (MP4 своим муксером). */
  _assembleWc(wc) {
    this._teardown();
    this._revoke();
    const duration = this.duration || Math.max(0, this._elapsed());
    const useAudio = !!(wc && wc.asc && wc.audio.length && !wc.aErr);
    if (!wc || !wc.video.length || !wc.avcC) return null;
    let bytes = null;
    try {
      bytes = muxMp4({
        video: {
          width: this.w,
          height: this.h,
          avcC: wc.avcC,
          samples: wc.video,
        },
        audio: useAudio
          ? {
              sampleRate: wc.sampleRate,
              channels: 1,
              asc: wc.asc,
              samples: wc.audio,
            }
          : null,
        fps: CAPTURE_FPS,
      });
    } catch {
      bytes = null;
    }
    if (!bytes || !bytes.length) return null;
    let blob = null;
    try {
      blob = new Blob([bytes], { type: 'video/mp4' });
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
    const frames = Math.max(0, this._frame || 0);
    const fps = frames > 0 && duration > 0.5 ? Math.max(1, Math.min(CAPTURE_FPS, Math.round(frames / duration))) : CAPTURE_FPS;
    const clip = {
      url,
      blob,
      mime: 'video/mp4',
      ext: 'mp4',
      duration,
      fps,
      size: blob.size,
      w: this.w,
      h: this.h,
      audio: useAudio,
      meta: this.meta ? { ...this.meta } : {},
    };
    this.clip = clip;
    return clip;
  }

  /** Отмена/сброс WebCodecs-записи без сохранения. */
  _cancelWc() {
    this._stopWcPump();
    this._teardownWc();
  }

  /** Закрыть энкодеры и звуковой ответвитель WebCodecs-пути. */
  _teardownWc() {
    this._stopWcPump();
    const wc = this._wc;
    this._wc = null;
    this._wcMode = false;
    if (this._wcAudioCapture) {
      if (this.sound && typeof this.sound.endCapture === 'function') {
        try {
          this.sound.endCapture();
        } catch {
          /* уже отключено */
        }
      }
      this._wcAudioCapture = null;
    }
    if (wc) {
      try {
        if (wc.ae && wc.ae.state !== 'closed') wc.ae.close();
      } catch {
        /* уже закрыт */
      }
      try {
        if (wc.ve && wc.ve.state !== 'closed') wc.ve.close();
      } catch {
        /* уже закрыт */
      }
    }
  }

  /** Старт записи ролика. Возвращает true, если запись пошла. */
  start(meta = {}) {
    if (!this.supported) return false;
    if (this.recording) this.cancel();
    this._revoke();
    const small = typeof window !== 'undefined' && window.innerWidth < 700;
    // Все ракурсы — вертикаль 9:16: камера наблюдения тоже пишет вертикальное видео
    const cctv = this.clipCam === 'cctv';
    this.w = small ? 360 : 540;
    this.h = small ? 640 : 960;
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.pump.width = this.w;
    this.pump.height = this.h;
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
    // Подпись камеры наблюдения выбирается один раз на весь ролик и не меняется
    this._cctvCaption = cctv ? this._pickCctvCaption(this.meta) : '';
    // Камера наблюдения в начале записи смотрит в базовое положение и плавно идёт за героем
    this._cctvFov = CCTV_FOV;
    this._cctvYaw = 0;
    this._cctvPitch = 0;
    this._cctvTearAt = -99;
    this._cctvTearNext = null;
    // Камеры новых ракурсов создаём сразу: пространственный звук должен идти из правильной камеры
    if (cctv) this._ensureCctvCam();
    if (this.clipCam === 'cinema') this._ensureCineCam();
    for (const cam of [this._cctvCam, this._cineCam]) {
      if (!cam) continue;
      cam.aspect = this.w / this.h;
      cam.updateProjectionMatrix();
    }

    // Основной путь — WebCodecs + свой MP4-муксер
    if (this._wcAvailable) {
      if (this._startWc()) return true;
      this._teardownWc();
    }

    // Запасной путь: MediaRecorder (только MP4) и канвас-«насос»
    // Первый кадр «насоса» — чёрный, чтобы в ролике не мелькала прозрачность
    try {
      this.pumpCtx.fillStyle = '#000000';
      this.pumpCtx.fillRect(0, 0, this.pump.width, this.pump.height);
      this.pumpCtx.drawImage(this.canvas, 0, 0, this.pump.width, this.pump.height);
    } catch {
      /* насос всё равно нарисует следующий кадр */
    }
    let stream = null;
    try {
      stream = this.pump.captureStream(CAPTURE_FPS);
    } catch {
      stream = null;
    }
    if (!stream) return false;
    this.stream = stream;
    this._startPump();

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

  /**
   * Ровная подача кадров ролика рекордеру: каждые 50 мс копируем текущий кадр
   * в канвас-«насос». Даже если игра рисует реже, в MP4 приходит стабильный
   * поток 20 к/с, и метки видео не разъезжаются со звуком.
   */
  _startPump() {
    this._stopPump();
    const copy = () => {
      try {
        this.pumpCtx.drawImage(this.canvas, 0, 0, this.pump.width, this.pump.height);
      } catch {
        /* кадр ещё не готов */
      }
    };
    copy();
    this._pumpTimer = setInterval(copy, Math.round(CAPTURE_STEP * 1000));
  }

  _stopPump() {
    if (this._pumpTimer) {
      clearInterval(this._pumpTimer);
      this._pumpTimer = 0;
    }
  }

  /** Пауза игры: ставим на паузу и сам рекордер, чтобы в ролике не было мёртвого куска. */
  pause() {
    if (!this.recording || this.paused) return;
    this.paused = true;
    this._pausedAt = performance.now();
    if (this._wcMode) {
      // WebCodecs-путь: отмечаем паузу в часах аудиоконтекста, чтобы вырезать её сэмплы,
      // и приглушаем тракт захвата, чтобы на границе не щёлкнуло
      const wc = this._wc;
      const sound = this.sound;
      const ct = sound && sound.ctx ? sound.ctx.currentTime : 0;
      if (wc) wc.pauseIntervals.push({ a: ct, b: Infinity });
      if (this._wcAudioCapture && sound && typeof sound.setPcmGate === 'function') {
        try {
          sound.setPcmGate(false);
        } catch {
          /* узел уже отключён */
        }
      }
      return;
    }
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
    if (this._wcMode) {
      const wc = this._wc;
      const sound = this.sound;
      if (wc) {
        const iv = wc.pauseIntervals.find((p) => p.b === Infinity);
        if (iv) iv.b = sound && sound.ctx ? sound.ctx.currentTime : iv.a;
      }
      if (this._wcAudioCapture && sound && typeof sound.setPcmGate === 'function') {
        try {
          sound.setPcmGate(true);
        } catch {
          /* узел уже отключён */
        }
      }
      return;
    }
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
    if (!this.recording || (!this.recorder && !this._wcMode)) return Promise.resolve(null);
    // Если игрок остановил запись на паузе, сначала возвращаем рекордер в рабочее состояние
    if (this.paused) this.resume();
    this.recording = false;
    this.duration = this._elapsed();
    // WebCodecs: дожимаем энкодеры и собираем MP4 своим муксером
    if (this._wcMode) return this._stopWc();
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
    if (this._wcMode) {
      this.recording = false;
      this.paused = false;
      if (this._stopTimer) {
        clearTimeout(this._stopTimer);
        this._stopTimer = 0;
      }
      const finishWc = this._stopFinish;
      this._stopFinish = null;
      this._cancelWc();
      if (finishWc) finishWc(false);
      return;
    }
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
    // Формат по факту: браузер мог записать MP4 (основной) или WebM (запасной)
    let type = 'video/mp4';
    try {
      const raw = String((entry && entry.rec && entry.rec.mimeType) || this.mime || '').toLowerCase();
      if (raw.includes('webm')) type = 'video/webm';
      else if (raw.startsWith('video/')) type = raw.split(';')[0];
    } catch {
      /* остаётся MP4 */
    }
    const ext = type === 'video/webm' ? 'webm' : 'mp4';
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
    // Средняя кадровая частота: столько кадров ролика реально нарисовано за его длительность
    const frames = Math.max(0, this._frame || 0);
    const fps = frames > 0 && duration > 0.5 ? Math.max(1, Math.min(CAPTURE_FPS, Math.round(frames / duration))) : CAPTURE_FPS;
    const clip = {
      url,
      blob,
      mime: type,
      ext,
      duration,
      fps,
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
    if (this._wcMode || this._wc) this._teardownWc();
    this._stopPump();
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
      // Камера наблюдения пишет звук «издалека»: глухо и с тихим гулом линии
      const capture = sound.beginCapture({ cctv: this.clipCam === 'cctv' });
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
    // В наблюдении и кинокамере субтитров оператора нет: у первой только OSD камеры, у второй немой монтаж
    if (this.clipCam === 'cctv' || this.clipCam === 'cinema') return;
    void label;
    const s = String(text || '').trim();
    if (!s) return;
    const words = s.split(/\s+/).filter(Boolean);
    // Если известна длина озвученной реплики, субтитр живёт ровно столько же;
    // иначе короткие динамичные фразы в духе монтажа: 1.5-2.9 с на реплику
    const hint = Number(durHint);
    const dur =
      hint > 0
        ? Math.max(0.9, hint)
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
    // Моменты появления слов: по слогам и с паузой на знаках препинания, а не поровну.
    // Так подсветка «звучащего» слова ближе к живой речи, темп которой зависит от длины слов.
    const units = words.map((word) => {
      const vowels = word.toLowerCase().match(/[аеёиоуыэюяіўaeiouy]+/g);
      const syl = Math.max(1, vowels ? vowels.length : 1);
      const tail = /[.!?…]$/.test(word) ? 2.2 : /[,;:—–-]$/.test(word) ? 1.3 : 0;
      return 1.1 + syl * 0.62 + Math.min(4, word.length) * 0.07 + tail;
    });
    const total = units.reduce((a, b) => a + b, 0) || 1;
    const span = dur * 0.9;
    const at = [];
    let acc = 0;
    for (const u of units) {
      at.push((acc / total) * span);
      acc += u;
    }
    // Время субтитра идёт по стенным часам, как и звук в WebAudio: кадры записи могут
    // запаздывать, а речь нет, поэтому привязанный к кадрам таймер уплывал от голоса.
    this._line = { text: s, words, keyIdx, t: 0, t0: performance.now(), dur, style, at, lay: null };
  }

  /** Сколько секунд прошло с показа текущего субтитра (по стенным часам). */
  _lineTime(line = this._line) {
    if (!line) return 0;
    return Math.max(0, (performance.now() - line.t0) / 1000);
  }

  /** Сколько ещё держится текущий субтитр ролика, с (для voiceTail и дожидания конца записи). */
  lineLeft() {
    const line = this._line;
    if (!line) return 0;
    return Math.max(0, line.dur - this._lineTime(line));
  }

  /** Убрать субтитр с кадра (при сбросе записи). */
  clearLine() {
    this._line = null;
  }

  /** Выбрать камеру ролика: 'operator', 'head', 'cctv' или 'cinema'. Действует сразу, в том числе во время записи. */
  setClipCam(mode) {
    this.clipCam = mode === 'head' || mode === 'cctv' || mode === 'cinema' ? mode : 'operator';
    // Ракурс могли переключить уже во время записи: камера наблюдения сразу
    // смотрит в базовое положение, а звук переключается на «глухой» тракт и обратно
    if (this.clipCam === 'cctv') {
      // Подпись наблюдения выбирается один раз на ролик; при уходе с ракурса сбрасывается
      if (this.recording && !this._cctvCaption) this._cctvCaption = this._pickCctvCaption(this.meta || {});
      this._cctvFov = CCTV_FOV;
      this._cctvYaw = 0;
      this._cctvPitch = 0;
      this._cctvTearAt = -99;
      this._cctvTearNext = null;
      this._ensureCctvCam();
    } else {
      this._cctvCaption = '';
    }
    if (this.clipCam === 'cinema') this._ensureCineCam();
    if (this.recording && this.sound && typeof this.sound.setCaptureCctv === 'function') {
      try {
        this.sound.setCaptureCctv(this.clipCam === 'cctv');
      } catch {
        /* звук не повод ронять запись */
      }
    }
  }

  /** Камера, из которой идёт пространственный звук текущего кадра ролика. */
  listenerCamera() {
    if (!this.recording) return this.camera;
    const fallback = this.friend && this.friend.camera ? this.friend.camera : this.camera;
    if (this.clipCam === 'head') return this.camera;
    if (this.clipCam === 'cctv') return this._cctvCam || fallback;
    if (this.clipCam === 'cinema') return this._cineCam || fallback;
    return fallback;
  }

  /** Налобный фонарик героя: горит ночью в игре и попадает в ролик с камеры на лбу. */
  setHeadLamp(on) {
    const lamp = this._ensureHeadLamp();
    if (lamp) {
      lamp.visible = !!on;
      // Фонарь живёт в сцене, а не на камере, поэтому в живой игре (не только в записи)
      // его надо каждый кадр ставить в камеру героя и направлять туда, куда она смотрит
      if (on && this.camera) {
        this.camera.updateMatrixWorld(true);
        this._placeCamSpot(lamp, this.camera);
      }
    }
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
      lamp.target = target;
      // Фонарик живёт в сцене, а позицию и направление ему каждый кадр ставит камера:
      // свет, прикреплённый к камере вне сцены, рендер вообще не видит
      if (this.scene) {
        this.scene.add(lamp);
        this.scene.add(target);
      } else {
        this.camera.add(lamp);
        this.camera.add(target);
      }
      this._headLamp = lamp;
    } catch {
      this._headLamp = null;
    }
    return this._headLamp;
  }

  /** Прожектор на камере ролика: светит туда, куда смотрит камера. Нужен ночью, когда у героя нет налобника. */
  _attachCamSpot(cam, { name, color, intensity, distance, angle, penumbra, decay }) {
    if (!cam || typeof THREE === 'undefined' || typeof cam.add !== 'function') return null;
    try {
      const lamp = new THREE.SpotLight(color, intensity, distance, angle, penumbra, decay);
      lamp.name = name;
      lamp.castShadow = false;
      lamp.visible = false;
      const target = new THREE.Object3D();
      lamp.target = target;
      lamp.userData.clipCam = cam;
      // В сцену, а не на камеру: камеры ролика не входят в граф сцены,
      // и свет, прикреплённый к ним, оставался невидимым для рендера
      if (this.scene) {
        this.scene.add(lamp);
        this.scene.add(target);
      } else {
        cam.add(lamp);
        cam.add(target);
      }
      return lamp;
    } catch {
      return null;
    }
  }

  /** Базовый ракурс камеры наблюдения (в центр вольера) в углах YXZ: yaw и pitch. */
  _cctvBase() {
    const px = Math.sin(CCTV_ANGLE) * CCTV_RADIUS;
    const pz = Math.cos(CCTV_ANGLE) * CCTV_RADIUS;
    const dx = 0 - px;
    const dy = 1 - CCTV_Y;
    const dz = -0.5 - pz;
    const len = Math.hypot(dx, dy, dz) || 1;
    return { yaw: Math.atan2(-dx, -dz), pitch: Math.asin(clamp(dy / len, -1, 1)) };
  }

  /** Медленный PTZ камеры наблюдения: доворачивается за героем ТОЛЬКО по горизонтали
   *  в пределах лимита и с ограниченной скоростью. Наклон камеры зафиксирован. */
  _updateCctvCam(dt = 0) {
    const cam = this._ensureCctvCam();
    if (!cam) return;
    const base = this._cctvBaseCache || (this._cctvBaseCache = this._cctvBase());
    const hp = this.avatar && this.avatar.group ? this.avatar.group.position : null;
    const px = Math.sin(CCTV_ANGLE) * CCTV_RADIUS;
    const pz = Math.cos(CCTV_ANGLE) * CCTV_RADIUS;
    let wantYaw = 0;
    if (hp) {
      const dx = hp.x - px;
      const dz = hp.z - pz;
      const yawAbs = Math.atan2(-dx, -dz);
      wantYaw = clamp(yawAbs - base.yaw, -CCTV_MAX_YAW, CCTV_MAX_YAW);
    }
    const step = Math.max(0, Math.min(dt, 0.25));
    const k = 1 - Math.exp(-step * CCTV_SETTLE);
    const rate = CCTV_TURN_SPEED * step;
    this._cctvYaw += clamp((wantYaw - this._cctvYaw) * k, -rate, rate);
    // Осторожный авто-зум: чем дальше герой от камеры, тем уже кадр. Скорость смены FOV ограничена,
    // поэтому камера плавно наезжает и отъезжает, а не дёргает трансфокатор туда-сюда
    let wantFov = CCTV_FOV;
    if (hp) {
      const dHero = Math.hypot(hp.x - px, hp.z - pz);
      wantFov = clamp(CCTV_FOV - Math.max(0, dHero - 11) * 1.5, CCTV_MIN_FOV, CCTV_FOV);
    }
    const fovRate = CCTV_ZOOM_RATE * step;
    this._cctvFov += clamp(wantFov - this._cctvFov, -fovRate, fovRate);
    if (Math.abs(cam.fov - this._cctvFov) > 0.01) {
      cam.fov = this._cctvFov;
      cam.updateProjectionMatrix();
    }
    this._cctvPitch = 0;
    const now = typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000;
    const driftY = Math.sin(now * 0.23) * 0.010 + Math.sin(now * 0.61 + 1.1) * 0.004;
    cam.rotation.order = 'YXZ';
    cam.rotation.y = base.yaw + this._cctvYaw + driftY;
    // Наклон не меняется никогда: только горизонтальный доворот
    cam.rotation.x = base.pitch;
    cam.rotation.z = 0;
  }

  /** Камера наблюдения: висит с высоты забора, смотрит в центр вольера и медленно
   *  поворачивается за героем (PTZ). */
  _ensureCctvCam() {
    if (this._cctvCam || typeof THREE === 'undefined') return this._cctvCam;
    try {
      const cam = new THREE.PerspectiveCamera(CCTV_FOV, this.w / this.h, 0.1, 320);
      cam.name = 'clipCctvCam';
      cam.position.set(Math.sin(CCTV_ANGLE) * CCTV_RADIUS, CCTV_Y, Math.cos(CCTV_ANGLE) * CCTV_RADIUS);
      cam.rotation.order = 'YXZ';
      const base = this._cctvBase();
      cam.rotation.set(base.pitch, base.yaw, 0, 'YXZ');
      // ИК-прожектор камеры наблюдения: ночью освещает вольер холодным белым светом
      this._cctvLamp = this._attachCamSpot(cam, {
        name: 'clipCctvLamp', color: 0xdfe9ff, intensity: 130, distance: 70, angle: 0.95, penumbra: 0.9, decay: 1.4,
      });
      cam.updateMatrixWorld(true);
      this._cctvCam = cam;
    } catch {
      this._cctvCam = null;
    }
    return this._cctvCam;
  }

  /** Кинокамера: своя камера для супер-ракурсов, каждый план ставится заново. */
  _ensureCineCam() {
    if (this._cineCam || typeof THREE === 'undefined') return this._cineCam;
    try {
      const cam = new THREE.PerspectiveCamera(52, this.w / this.h, 0.08, 320);
      cam.name = 'clipCineCam';
      // Киношный заполняющий свет: мягко подсвечивает героя и крокодилов ночью
      this._cineLamp = this._attachCamSpot(cam, {
        name: 'clipCineLamp', color: 0xfff1dc, intensity: 26, distance: 45, angle: 0.72, penumbra: 0.95, decay: 1.45,
      });
      this._cineCam = cam;
    } catch {
      this._cineCam = null;
    }
    return this._cineCam;
  }

  /** Очередной супер-ракурс кинокамеры: план меняется каждые ~2.4 с, без оглядки на правдоподобность. */
  _updateCineCam(dt = 0) {
    const cam = this._ensureCineCam();
    if (!cam) return;
    const now = Math.max(0, (this._fxT || 0) + dt);
    const n = CINE_SHOTS.length;
    const idx = Math.floor(now / CINE_SHOT_DUR) % n;
    if (idx !== this._cineIdx) {
      this._cineIdx = idx;
      this._cineShot = CINE_SHOTS[idx];
      this._cineShotSeq += 1;
      if (!this._cineShotsSeen.includes(this._cineShot)) this._cineShotsSeen.push(this._cineShot);
    }
    const t = clamp((now - Math.floor(now / CINE_SHOT_DUR) * CINE_SHOT_DUR) / CINE_SHOT_DUR, 0, 1);
    // Плавный разгон и торможение вместо линейного хода: камера не рвётся на старте плана
    const e = t * t * (3 - 2 * t);
    const hp = this.avatar && this.avatar.group ? this.avatar.group.position : null;
    const hx = hp ? hp.x : 0;
    const hz = hp ? hp.z : 0;
    // Ближайший крокодил — партнёр по кадру; ось «герой → крокодил» задаёт композицию всех планов
    let cx = hx;
    let cz = hz - 3.0;
    let nearCroc = null;
    let best = Infinity;
    if (typeof this.crocsOf === 'function') {
      for (const c of this.crocsOf() || []) {
        if (!c) continue;
        const d = Math.hypot(c.x - hx, c.z - hz);
        if (d < best) { best = d; cx = c.x; cz = c.z; nearCroc = c; }
      }
    }
    // Ось пары: ax/az — от героя к крокодилу, sx/sz — вбок от неё
    let ax = cx - hx;
    let az = cz - hz;
    const al = Math.hypot(ax, az) || 1;
    ax /= al;
    az /= al;
    const sx = az;
    const sz = -ax;
    const midx = (hx + cx) / 2;
    const midz = (hz + cz) / 2;
    let px = hx;
    let py = 1.4;
    let pz = hz;
    let lx = hx;
    let ly = 1.05;
    let lz = hz;
    let fov = CINE_FOV;
    if (this._cineShot === 'low') {
      // Нижний ракурс: камера у песка перед героем, смотрит снизу вверх и медленно приближается
      const ahead = 2.1 - e * 0.45;
      const side = 0.7 - e * 0.45;
      px = hx + ax * ahead + sx * side;
      pz = hz + az * ahead + sz * side;
      py = 0.3;
      lx = hx; ly = 1.25; lz = hz;
      fov = 50 - e * 4;
    } else if (this._cineShot === 'orbit') {
      // Облёт пары по дуге сбоку: взгляд всё время держит середину между героем и крокодилом
      const ang = -0.8 + e * 1.6;
      const r = 4.2 + e * 0.5;
      px = midx + (ax * Math.cos(ang) + sx * Math.sin(ang)) * r;
      pz = midz + (az * Math.cos(ang) + sz * Math.sin(ang)) * r;
      py = 1.5;
      lx = midx; ly = 1.0; lz = midz;
      fov = 48;
    } else if (this._cineShot === 'crane') {
      // Кран: плавный спуск сверху из-за спины героя, кадр сужается к паре
      const back = 5.6 - e * 1.2;
      const side = 1.5 + e * 0.4;
      px = hx - ax * back + sx * side;
      pz = hz - az * back + sz * side;
      py = 6.4 - e * 2.8;
      lx = hx; ly = 0.95; lz = hz;
      fov = 46;
    } else if (this._cineShot === 'croc') {
      // Крупный план морды: спереди-сбоку от пасти, медленный наезд.
      // Центр крокодила не годится: камера в паре метров от него оказывается внутри тела.
      let fx = cx;
      let fy = 1.0;
      let fz = cz;
      // Направление морды: от крокодила к герою, а если есть модель — от тела к пасти
      let fdx = -ax;
      let fdz = -az;
      if (nearCroc && typeof nearCroc.getFaceWorld === 'function' && nearCroc.root) {
        const tmp = this._cineTmp || (this._cineTmp = nearCroc.root.position.clone());
        const v = nearCroc.getFaceWorld(tmp);
        fx = v.x; fy = v.y; fz = v.z;
        fdx = fx - nearCroc.root.position.x;
        fdz = fz - nearCroc.root.position.z;
        const fl = Math.hypot(fdx, fdz);
        if (fl > 0.01) { fdx /= fl; fdz /= fl; }
        else { fdx = -ax; fdz = -az; }
      }
      const rx = fdz;
      const rz = -fdx;
      const ang = 0.6 - e * 0.15;
      const r = 2.8 - e * 0.6;
      px = fx + (fdx * Math.cos(ang) + rx * Math.sin(ang)) * r;
      pz = fz + (fdz * Math.cos(ang) + rz * Math.sin(ang)) * r;
      py = fy + 0.18;
      lx = fx; ly = fy + 0.06; lz = fz;
      fov = 44 - e * 3;
    } else if (this._cineShot === 'push') {
      // Наезд на крокодила: камера со стороны героя, сбоку от оси, накатывается на пасть
      const ang = 0.9 - e * 0.2;
      const r = 5.4 - e * 2.5;
      px = cx + (-ax * Math.cos(ang) + sx * Math.sin(ang)) * r;
      pz = cz + (-az * Math.cos(ang) + sz * Math.sin(ang)) * r;
      py = 1.3 + e * 0.1;
      lx = cx; ly = 0.95; lz = cz;
      fov = 48 - e * 4;
    } else {
      // Общий план вольера: герой и крокодил в одном кадре, медленный облёт
      const ang = 0.55 + e * 0.35;
      const r = 13.5 - e * 1.2;
      px = hx - ax * Math.cos(ang) * r + sx * Math.sin(ang) * r;
      pz = hz - az * Math.cos(ang) * r + sz * Math.sin(ang) * r;
      py = 5.8 - e * 0.6;
      lx = midx; ly = 0.8; lz = midz;
      fov = 44;
    }
    // Камера остаётся внутри вольера, не уходит под песок и не влезает в крокодила
    py = Math.max(0.26, py);
    const maxR = ARENA.fenceRadius - CINE_FENCE_MARGIN;
    const rr = Math.hypot(px, pz);
    if (rr > maxR) {
      px *= maxR / rr;
      pz *= maxR / rr;
    }
    if (nearCroc) {
      const dcx = px - nearCroc.x;
      const dcz = pz - nearCroc.z;
      const dc = Math.hypot(dcx, dcz);
      const minD = 1.5;
      if (dc < minD && dc > 0.001) {
        px = nearCroc.x + (dcx / dc) * minD;
        pz = nearCroc.z + (dcz / dc) * minD;
      }
    }
    cam.position.set(px, py, pz);
    cam.lookAt(lx, ly, lz);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld(true);
  }

  /** Поставить прожектор в камеру: позиция и направление берутся из её мировой матрицы. */
  _placeCamSpot(lamp, cam) {
    if (!lamp || !cam || !cam.matrixWorld) return;
    const v = this._camSpotDir || (this._camSpotDir = new THREE.Vector3());
    const e = cam.matrixWorld.elements;
    lamp.position.set(e[12], e[13], e[14]);
    // Камера смотрит вдоль -Z: третий столбец матрицы с минусом
    v.set(-e[8], -e[9], -e[10]).normalize();
    if (lamp.target) {
      lamp.target.position.set(e[12], e[13], e[14]).addScaledVector(v, 12);
      lamp.target.updateMatrixWorld(true);
    }
    lamp.updateMatrixWorld(true);
  }

  /** Готовит один раз тайлы зерна, строки развёртки и полосу синхронизации:
   *  в кадре ролика ничего тяжёлого не считается, только рисуется. */
  _ensureCctvAssets() {
    if (this._cctvTiles || typeof document === 'undefined') return;
    try {
      // 4 тайла зерна 180x320: мягкое блочное зерно с мелкой крупой поверх,
      // растягивается на кадр с билинейным сглаживанием — без «пиксельной» сетки
      const tiles = [];
      for (let ti = 0; ti < 4; ti += 1) {
        const cv = document.createElement('canvas');
        cv.width = 180;
        cv.height = 320;
        const c = cv.getContext('2d');
        const img = c.createImageData(cv.width, cv.height);
        const d = img.data;
        const gw = 30;
        const gh = 53;
        let seed = (0x9e3779b9 ^ Math.imul(ti + 1, 2654435761)) >>> 0;
        const rnd = () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        const grid = new Float32Array(gw * gh);
        for (let i = 0; i < grid.length; i += 1) grid[i] = rnd();
        for (let y = 0; y < cv.height; y += 1) {
          const gy = (y / cv.height) * gh;
          const y0 = Math.floor(gy);
          const y1 = Math.min(gh - 1, y0 + 1);
          const fy = gy - y0;
          for (let x = 0; x < cv.width; x += 1) {
            const gx = (x / cv.width) * gw;
            const x0 = Math.floor(gx);
            const x1 = Math.min(gw - 1, x0 + 1);
            const fx = gx - x0;
            const ia = grid[y0 * gw + x0] * (1 - fx) + grid[y0 * gw + x1] * fx;
            const ib = grid[y1 * gw + x0] * (1 - fx) + grid[y1 * gw + x1] * fx;
            const soft = ia * (1 - fy) + ib * fy;
            // Мягкое пятно вокруг 128 плюс мелкая крупа
            const n = 0.5 + (soft - 0.5) * 0.85 + (rnd() - 0.5) * 0.34;
            const v = Math.max(0, Math.min(255, Math.round(n * 255)));
            const o = (y * cv.width + x) * 4;
            d[o] = v;
            d[o + 1] = v;
            d[o + 2] = v;
            d[o + 3] = 255;
          }
        }
        c.putImageData(img, 0, 0);
        tiles.push(cv);
      }
      this._cctvTiles = tiles;
      this._cctvTileIdx = 0;
      this._cctvTileFrame = -99;
      // Тонкие строки развёртки: период 4 px, тёмная линия 1 px
      const sc = document.createElement('canvas');
      sc.width = 1;
      sc.height = 4;
      const sctx = sc.getContext('2d');
      sctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      sctx.fillRect(0, 0, 1, 1);
      this._cctvScan = sc;
      // Мягкая полоса синхронизации: узкий яркий центр с плавными краями и тёмной каймой
      const bc = document.createElement('canvas');
      bc.width = 4;
      bc.height = 64;
      const bctx = bc.getContext('2d');
      const bg = bctx.createLinearGradient(0, 0, 0, 64);
      bg.addColorStop(0, 'rgba(255, 255, 255, 0)');
      bg.addColorStop(0.36, 'rgba(255, 255, 255, 0.07)');
      bg.addColorStop(0.5, 'rgba(255, 255, 255, 0.19)');
      bg.addColorStop(0.64, 'rgba(255, 255, 255, 0.07)');
      bg.addColorStop(0.88, 'rgba(255, 255, 255, 0)');
      bg.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
      bctx.fillStyle = bg;
      bctx.fillRect(0, 0, 4, 64);
      this._cctvBand = bc;
      // Блочный «снег» сжатия: крупные кубики 6 px для рассыпающихся полос и потери сигнала
      const kv = document.createElement('canvas');
      kv.width = 90;
      kv.height = 160;
      const kctx = kv.getContext('2d');
      const kimg = kctx.createImageData(kv.width, kv.height);
      const kd = kimg.data;
      let kseed = 0x51ed270b;
      const krnd = () => {
        kseed = (Math.imul(kseed, 1664525) + 1013904223) >>> 0;
        return kseed / 4294967296;
      };
      for (let by = 0; by < 160; by += 6) {
        for (let bx = 0; bx < 90; bx += 6) {
          const base = 40 + Math.floor(krnd() * 170);
          for (let y = by; y < by + 6; y += 1) {
            for (let x = bx; x < bx + 6; x += 1) {
              const v = Math.max(0, Math.min(255, base + Math.floor((krnd() - 0.5) * 46)));
              const o = (y * 90 + x) * 4;
              kd[o] = v;
              kd[o + 1] = v;
              kd[o + 2] = v;
              kd[o + 3] = 255;
            }
          }
        }
      }
      kctx.putImageData(kimg, 0, 0);
      this._cctvBlocks = kv;
    } catch {
      this._cctvTiles = [];
    }
  }

  /** Детерминированная подпись камеры наблюдения: погода, смена и режим дают одну и ту же фразу. */
  _pickCctvCaption(meta = {}) {
    const C = TEXTS.clip && TEXTS.clip.cctv;
    if (!C) return '';
    const weather = String(meta.weather || '');
    const shift = Math.max(1, Math.floor(Number(meta.shift) || 1));
    const pool = [];
    if (Array.isArray(C.neutral)) pool.push(...C.neutral);
    const wl = C.weather && C.weather[weather];
    if (Array.isArray(wl)) pool.push(...wl);
    if (typeof C.shift === 'function') pool.push(C.shift(shift));
    if (!pool.length) return '';
    const key = `${meta.mode || ''}|${shift}|${weather}`;
    let h = 2166136261;
    for (let i = 0; i < key.length; i += 1) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return String(pool[h % pool.length] || '');
  }

  /** Подпись камеры наблюдения: одна на весь ролик, тёмная плашка снизу по центру, светлый моноширинный текст. */
  _drawCctvCaption(ctx, w, h) {
    const text = this._cctvCaption;
    if (!text) return;
    try {
      const k = Math.min(w, h) / 540;
      const padX = 18 * k;
      const padY = 10 * k;
      const maxW = w - 48 * k;
      const family = 'ui-monospace, "Consolas", "Courier New", monospace';
      let fontSize = 22 * k;
      let lines = [];
      for (let pass = 0; pass < 6; pass += 1) {
        ctx.font = `600 ${fontSize}px ${family}`;
        lines = [];
        let cur = '';
        for (const word of String(text).split(/\s+/).filter(Boolean)) {
          const next = cur ? cur + ' ' + word : word;
          if (cur && ctx.measureText(next).width > maxW) {
            lines.push(cur);
            cur = word;
          } else {
            cur = next;
          }
        }
        if (cur) lines.push(cur);
        if (lines.length <= 2) break;
        fontSize *= 0.9;
      }
      if (!lines.length) return;
      const lineH = fontSize * 1.25;
      const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const plateW = Math.min(w - 24 * k, textW + padX * 2);
      const plateH = lines.length * lineH + padY * 2 - (lineH - fontSize) * 0.5;
      const x = (w - plateW) / 2;
      const y = h - plateH - 20 * k;
      ctx.save();
      ctx.fillStyle = 'rgba(8, 10, 14, 0.62)';
      roundRect(ctx, x, y, plateW, plateH, 6 * k);
      ctx.fill();
      ctx.fillStyle = 'rgba(235, 240, 245, 0.94)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${fontSize}px ${family}`;
      for (let i = 0; i < lines.length; i += 1) {
        ctx.fillText(lines[i], w / 2, y + padY + lineH * (i + 0.5));
      }
      ctx.restore();
    } catch {
      /* подпись не повод ронять кадр */
    }
  }

  /** Артефакты камеры наблюдения поверх сырого кадра: мягкое зерно матрицы, тонкие строки
   *  развёртки, виньетка, «плывущая» полоса синхронизации, редкие срывы строк, лёгкое
   *  мерцание экспозиции, метка записи с мигающей точкой и часы. */
  _drawCctvFx(ctx, w, h, night) {
    try {
      this._ensureCctvAssets();
      const k = Math.min(w, h) / 540;
      const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const frame = (this._cctvFxFrame = (this._cctvFxFrame || 0) + 1);
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      // Кадр чёрно-белый, как у настоящей камеры наблюдения; только ночью ИК-подсветка даёт
      // лёгкий прозеленевый оттенок
      if (night) {
        ctx.fillStyle = 'rgba(90, 200, 140, 0.06)';
        ctx.fillRect(0, 0, w, h);
      }
      // Блочные артефакты сжатия: редко и едва заметно, только намёк на дешёвый кодек
      const blocks = this._cctvBlocks;
      if (blocks) {
        const hsh = ((frame * 1103515245 + 12345) >>> 0) % 1000;
        if (hsh < 110) {
          ctx.globalCompositeOperation = 'source-over';
          const nB = 1 + (hsh % 2);
          for (let i = 0; i < nB; i += 1) {
            const by = (((hsh * (i + 7) * 37) % 1000) / 1000) * (h - 24 * k);
            const bh = (10 + ((hsh >> (i + 2)) % 22)) * k;
            const bw = w * (0.35 + 0.5 * (((hsh * (i + 3)) % 97) / 97));
            const bx = (((hsh * (i + 5)) % 100) / 100) * (w - bw);
            const sh = Math.max(1, Math.round((bh / h) * blocks.height));
            ctx.globalAlpha = 0.16;
            ctx.drawImage(blocks, 0, 0, blocks.width, sh, bx, by, bw, bh);
          }
        }
      }
      // Зерно матрицы: готовые тайлы меняются через кадр и растягиваются со сглаживанием
      const tiles = this._cctvTiles;
      if (tiles && tiles.length) {
        if (frame - this._cctvTileFrame >= 2) {
          this._cctvTileFrame = frame;
          this._cctvTileIdx = (this._cctvTileIdx + 1 + ((frame >>> 1) % 2)) % tiles.length;
        }
        const tile = tiles[this._cctvTileIdx % tiles.length];
        ctx.globalCompositeOperation = 'overlay';
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = night ? 0.11 : 0.085;
        ctx.drawImage(tile, 0, 0, tile.width, tile.height, 0, 0, w, h);
        // Второй проход тем же тайлом крупнее и со сдвигом: зерно не читается как «обои»
        ctx.globalAlpha = night ? 0.05 : 0.035;
        ctx.drawImage(tile, 0, 0, tile.width, tile.height, -w * 0.19, -h * 0.12, w * 1.38, h * 1.24);
      }
      // Строки развёртки: тонкая тёмная линия через каждые 4 px (паттерн кэшируется)
      if (this._cctvScan && !this._cctvScanPat) this._cctvScanPat = ctx.createPattern(this._cctvScan, 'repeat');
      if (this._cctvScanPat) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = night ? 0.11 : 0.09;
        ctx.fillStyle = this._cctvScanPat;
        ctx.fillRect(0, 0, w, h);
      }
      // Дрожание строк: раз в пару секунд на несколько кадров отдельные полосы съезжают вбок
      if (this._cctvJitNext == null) this._cctvJitNext = t + 2400 + Math.random() * 2600;
      if (t >= this._cctvJitNext) {
        this._cctvJitAt = t;
        this._cctvJitDur = 50 + Math.random() * 50;
        this._cctvJitNext = t + 2800 + Math.random() * 3400;
        this._cctvJitBands = [];
        const nb = 1 + Math.floor(Math.random() * 2);
        for (let i = 0; i < nb; i += 1) {
          this._cctvJitBands.push({
            y: 0.05 + Math.random() * 0.85,
            h: 4 + Math.random() * 10,
            dx: (Math.random() < 0.5 ? -1 : 1) * (1 + Math.random() * 2),
          });
        }
      }
      if (this._cctvJitAt > 0 && t - this._cctvJitAt < this._cctvJitDur && this._cctvJitBands) {
        for (const bnd of this._cctvJitBands) {
          const by = bnd.y * Math.max(1, h - bnd.h * k);
          const bh = bnd.h * k;
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
          ctx.drawImage(ctx.canvas, 0, by, w, bh, bnd.dx * k, by, w, bh);
        }
      }
      // «Плывущая» полоса синхронизации: мягкий градиент медленно ползёт сверху вниз
      if (this._cctvBand) {
        const bandH = 58 * k;
        const bandY = ((t * 0.05) % (h + bandH * 3)) - bandH * 2;
        ctx.globalAlpha = 1;
        ctx.drawImage(this._cctvBand, 0, bandY, w, bandH);
      }
      // Редкий срыв строк: раз в 6–8 с на 80–100 мс полоса ленты дёргается в сторону
      if (this._cctvTearNext == null) this._cctvTearNext = t + 10000 + Math.random() * 6000;
      if (t >= this._cctvTearNext) {
        this._cctvTearAt = t;
        this._cctvTearDur = 60 + Math.random() * 20;
        this._cctvTearY = 0.08 + Math.random() * 0.78;
        this._cctvTearH = 8 + Math.random() * 12;
        this._cctvTearShift = (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 3);
        this._cctvTearNext = t + 12000 + Math.random() * 5000;
      }
      if (this._cctvTearAt > 0 && t - this._cctvTearAt < this._cctvTearDur) {
        const by = this._cctvTearY * Math.max(1, h - this._cctvTearH * k - 4);
        const bh = this._cctvTearH * k;
        const dx = this._cctvTearShift * k;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.drawImage(ctx.canvas, 0, by, w, bh, dx, by, w, bh);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
        ctx.fillRect(dx, by, w, bh);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
        ctx.fillRect(0, by + bh, w, 1.5 * k);
      }
      // Редкая потеря сигнала: раз в 15–25 с узкая полоса на миг «снежит», без белых вспышек
      if (this._cctvDropNext == null) this._cctvDropNext = t + 12000 + Math.random() * 8000;
      if (t >= this._cctvDropNext) {
        this._cctvDropAt = t;
        this._cctvDropDur = 70 + Math.random() * 60;
        this._cctvDropY = 0.1 + Math.random() * 0.55;
        this._cctvDropH = 0.08 + Math.random() * 0.1;
        this._cctvDropNext = t + 15000 + Math.random() * 10000;
      }
      if (this._cctvDropAt > 0 && t - this._cctvDropAt < this._cctvDropDur && tiles && tiles.length) {
        const dyD = this._cctvDropY * h;
        const dhD = this._cctvDropH * h;
        const dropTile = tiles[(frame + 1) % tiles.length];
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.45;
        ctx.drawImage(dropTile, 0, 0, dropTile.width, dropTile.height, frame % 2 ? -4 * k : 4 * k, dyD, w, dhD);
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, dyD + dhD - 1.5 * k, w, 1.5 * k);
        ctx.globalAlpha = 1;
      }
      // Лёгкое мерцание экспозиции матрицы: медленная волна плюс мелкое покадровое дрожание
      const flick = Math.sin(t * 0.017) * 0.006 + Math.sin(t * 0.043 + 1.7) * 0.004 +
        ((((frame * 2654435761) >>> 0) % 1000) / 1000 - 0.5) * 0.005;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = flick >= 0 ? `rgba(255, 255, 255, ${flick.toFixed(3)})` : `rgba(0, 0, 0, ${(-flick).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
      // Виньетка объектива: мягко затемняет углы
      const vkey = w + 'x' + h;
      if (this._cctvVigKey !== vkey) {
        const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.hypot(w, h) * 0.56);
        g.addColorStop(0, 'rgba(0, 0, 0, 0)');
        g.addColorStop(0.66, 'rgba(0, 0, 0, 0.05)');
        g.addColorStop(0.86, 'rgba(0, 0, 0, 0.16)');
        g.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
        this._cctvVig = g;
        this._cctvVigKey = vkey;
      }
      if (this._cctvVig) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = this._cctvVig;
        ctx.fillRect(0, 0, w, h);
      }
      // Наложение камеры: слева сверху мигающая метка записи и номер камеры, справа сверху дата и время
      const family = 'ui-monospace, "Consolas", "Courier New", monospace';
      const fs = Math.round(17 * k);
      ctx.globalCompositeOperation = 'source-over';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${fs}px ${family}`;
      const pad = 16 * k;
      // Тень под текстом, чтобы читался и на песке, и на небе
      const label = (txt, x, y, align) => {
        ctx.textAlign = align;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
        ctx.fillText(txt, x + 1.5 * k, y + 1.5 * k);
        ctx.fillStyle = 'rgba(240, 244, 248, 0.92)';
        ctx.fillText(txt, x, y);
      };
      const recOn = (t % 1000) < 640;
      const dotR = 5 * k;
      ctx.beginPath();
      ctx.arc(pad + dotR, pad + fs * 0.52, dotR, 0, Math.PI * 2);
      ctx.fillStyle = recOn ? 'rgba(255, 56, 48, 0.95)' : 'rgba(255, 56, 48, 0.28)';
      ctx.fill();
      label('REC', pad + dotR * 2 + 7 * k, pad, 'left');
      // Номер камеры под меткой записи
      label('CAM 04', pad, pad + fs + 5 * k, 'left');
      // Часы камеры: дата и время с секундами
      const now = new Date();
      const p2 = (n) => String(n).padStart(2, '0');
      const clock = `${p2(now.getDate())}.${p2(now.getMonth() + 1)}.${now.getFullYear()} ${p2(now.getHours())}:${p2(now.getMinutes())}:${p2(now.getSeconds())}`;
      label(clock, w - pad, pad, 'right');
      label(night ? 'IR ON' : 'AWB AUTO', w - pad, pad + fs + 5 * k, 'right');
      ctx.restore();
    } catch {
      /* артефакты не повод ронять кадр */
    }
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
    const cctvMode = this.clipCam === 'cctv';
    const cineMode = this.clipCam === 'cinema';
    // Камера кадра: оператор, налобная, статичная наблюдения или кинокамера с супер-ракурсами
    const cam = headMode
      ? this.camera
      : cctvMode
        ? this._ensureCctvCam()
        : cineMode
          ? this._ensureCineCam()
          : friend.camera;
    if (!cam) return;
    const nightNow = typeof this.isNight === 'function' ? !!this.isNight() : !!(this.meta && this.meta.night);
    const vmWas = viewmodel.root.visible;
    const friendWas = friend.group.visible;
    const avWas = avatar.group.visible;
    // Камера на лбу всегда снимает от первого лица, даже когда игра в QTE и при
    // гибели переходит в вид со стороны: позу глаз героя подменим ниже.
    if (!headMode) {
      viewmodel.root.visible = false;
      // В наблюдении в кадре и герой, и оператор; в кинокамере — только герой
      friend.group.visible = cctvMode;
      avatar.group.visible = true;
    } else {
      // Камера на лбу всегда снимает от первого лица: тело героя и яйцо на его лопате
      // не должны попадать в кадр даже в начале смены
      avatar.group.visible = false;
    }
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
    const aspect = w / h;
    // В режиме камеры на лбу у основной камеры на время кадра ролика вертикальный aspect:
    // после рендера возвращаем экранный, чтобы основной вид не искажался
    const mainAspectWas = headMode ? cam.aspect : 0;
    if (Math.abs(cam.aspect - aspect) > 0.0001) {
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
    }
    // Камера на лбу в QTE и при гибели: игра уходит в вид от третьего лица, но запись
    // остаётся от первого лица. Игра даёт позу глаз героя — ставим её на время кадра,
    // прячем тело героя и показываем лопату, после рендера возвращаем камеру как была.
    let headPose = null;
    if (headMode && typeof this.headPose === 'function') {
      try {
        headPose = this.headPose();
      } catch {
        headPose = null;
      }
    }
    let hcamPos = null;
    let hcamQuat = null;
    let hcamFov = 0;
    if (headPose) {
      hcamPos = cam.position.clone();
      hcamQuat = cam.quaternion.clone();
      hcamFov = cam.fov;
      cam.position.set(headPose.x, headPose.y, headPose.z);
      cam.rotation.order = 'YXZ';
      cam.rotation.set(headPose.pitch, headPose.yaw, headPose.roll);
      cam.fov = headPose.fov;
      cam.updateProjectionMatrix();
      viewmodel.root.visible = true;
      avatar.group.visible = false;
      friend.group.visible = true;
    }
    // Кинокамера ставит очередной супер-ракурс прямо перед рендером кадра,
    // а камера наблюдения медленно доворачивается за героем (PTZ)
    if (cineMode) this._updateCineCam(usedDt);
    if (cctvMode) this._updateCctvCam(usedDt);
    cam.updateMatrixWorld(true);
    // Ночью в режиме камеры на лбу включаем налобный фонарик на время кадра ролика,
    // а после возвращаем прежнюю видимость: в игре он может гореть и так.
    // Камерам наблюдения и кинокамере ночью включаем собственный прожектор: иначе кадр чёрный
    let headLamp = null;
    let headLampWas = false;
    let camLamp = null;
    let camLampWas = false;
    if (headMode && nightNow) {
      headLamp = this._ensureHeadLamp();
    } else if (!headMode && nightNow && (cctvMode || cineMode)) {
      camLamp = cctvMode ? this._cctvLamp : this._cineLamp;
    }
    if (headLamp) {
      headLampWas = headLamp.visible;
      headLamp.visible = true;
      this._placeCamSpot(headLamp, cam);
    }
    if (camLamp) {
      camLampWas = camLamp.visible;
      camLamp.visible = true;
      this._placeCamSpot(camLamp, cam);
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
    // Крокодилы не должны белеть от вспышки удара в кадре ролика: гасим emissive
    // на время кадра и возвращаем как было, в основном виде вспышка остаётся
    const emissiveWas = [];
    let emissiveLit = 0;
    if (typeof this.crocsOf === 'function') {
      for (const c of this.crocsOf() || []) {
        const mt = c && c.mats;
        if (!mt) continue;
        for (const key of ['skin', 'brow', 'mouth', 'tongue']) {
          const m = mt[key];
          if (m && typeof m.emissiveIntensity === 'number') {
            if (m.emissiveIntensity > 0.001) emissiveLit += 1;
            emissiveWas.push([m, m.emissiveIntensity]);
            m.emissiveIntensity = 0;
          }
        }
      }
    }
    // Проба для студии прогонов и CDP: сколько «нереальных» элементов реально скрыто в кадре
    const probePrev = this._captureProbe;
    const probe = {
      frames: (probePrev && probePrev.frames ? probePrev.frames : 0) + 1,
      ringsHidden: ringWas ? ringWas.filter((v) => v !== false).length : 0,
      markersHidden: markerWas.filter((p) => p[1]).length,
      emissiveZeroed: emissiveWas.length,
      emissiveLit,
      emissiveRestored: 0,
      // Кто реально попал в кадр: в кинокамере нет друга-оператора, в наблюдении виден и он
      friendHidden: friend.group.visible === false,
      avatarShown: avatar.group.visible === true,
      viewmodelShown: viewmodel.root.visible === true,
      // Запись с камеры на лбу принудительно оставлена от первого лица в QTE/гибели
      headForce: !!headPose,
      at: typeof performance !== 'undefined' ? performance.now() : 0,
    };
    this._captureProbe = probe;
    renderer.render(scene, cam);
    if (headLamp) headLamp.visible = headLampWas;
    if (camLamp) camLamp.visible = camLampWas;
    if (headMode) {
      cam.aspect = mainAspectWas;
      if (hcamPos) {
        cam.position.copy(hcamPos);
        cam.quaternion.copy(hcamQuat);
        cam.fov = hcamFov;
      }
      cam.updateProjectionMatrix();
    }
    if (rings) for (let i = 0; i < rings.length; i += 1) rings[i].mesh.visible = ringWas[i];
    for (const [m, was] of markerWas) m.visible = was;
    let emissiveRestored = 0;
    for (const [m, was] of emissiveWas) {
      m.emissiveIntensity = was;
      if (was > 0.001 && Math.abs(m.emissiveIntensity - was) < 1e-4) emissiveRestored += 1;
    }
    // Вспышка после кадра ролика должна вернуться как была: иначе крокодилы останутся «погасшими»
    probe.emissiveRestored = emissiveRestored;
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

    if (cctvMode) {
      // Камера наблюдения: сырой кадр без монтажа и фейда, только артефакты CCTV и OSD камеры
      try {
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.filter = 'none';
        // Кадр ролика отрисован в левом нижнем углу WebGL-канваса, в 2D это полоса [sy, sh]
        // Камера наблюдения пишет чёрно-белый кадр: днём обычный монохром, ночью ИК-режим чуть светлее
        ctx.filter = nightNow ? 'grayscale(1) brightness(1.16) contrast(1.1)' : 'grayscale(1) brightness(1.04) contrast(1.08)';
        ctx.drawImage(gl, 0, sy, rw, rh, 0, 0, w, h);
        ctx.filter = 'none';
        this._drawCctvFx(ctx, w, h, nightNow);
        // Одна подпись на всю запись — поверх артефактов и OSD
        this._drawCctvCaption(ctx, w, h);
      } catch {
        /* кадр не повод ронять запись */
      }
      probe.cctvFrames = (probePrev && probePrev.cctvFrames ? probePrev.cctvFrames : 0) + 1;
      probe.caption = this._cctvCaption || '';
      probe.cctvFov = +this._cctvFov.toFixed(2);
      if (probePrev) {
        probe.cctvFovMin = Math.min(probePrev.cctvFovMin ?? this._cctvFov, this._cctvFov);
        probe.cctvFovMax = Math.max(probePrev.cctvFovMax ?? this._cctvFov, this._cctvFov);
      } else {
        probe.cctvFovMin = this._cctvFov;
        probe.cctvFovMax = this._cctvFov;
      }
      probe.cctvFx = (probePrev && probePrev.cctvFx ? probePrev.cctvFx : 0) + 1;
      probe.cctvSize = `${w}x${h}`;
      probe.cctvNight = !!nightNow;
      // Текущий доворот PTZ: по нему студия и CDP проверяют, что камера идёт за героем
      probe.cctvYaw = +this._cctvYaw.toFixed(4);
      probe.cctvPitch = +this._cctvPitch.toFixed(4);
      if (probePrev) {
        probe.cctvYawMin = Math.min(probePrev.cctvYawMin ?? this._cctvYaw, this._cctvYaw);
        probe.cctvYawMax = Math.max(probePrev.cctvYawMax ?? this._cctvYaw, this._cctvYaw);
        probe.cctvPitchMin = Math.min(probePrev.cctvPitchMin ?? this._cctvPitch, this._cctvPitch);
        probe.cctvPitchMax = Math.max(probePrev.cctvPitchMax ?? this._cctvPitch, this._cctvPitch);
      } else {
        probe.cctvYawMin = this._cctvYaw;
        probe.cctvYawMax = this._cctvYaw;
        probe.cctvPitchMin = this._cctvPitch;
        probe.cctvPitchMax = this._cctvPitch;
      }
      const costCctv = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
      if (costCctv > 13) this.capInterval = Math.min(CAPTURE_SLOW_STEP, interval * 1.18);
      else if (costCctv < 5) this.capInterval = Math.max(CAPTURE_STEP, interval * 0.94);
      return;
    }

    // Монтажные акценты: реплика, импульс и последний удар дают зум-панч, наклон, тряску, глитч и вспышки
    this._fxT += usedDt;
    // Проба кинокамеры: сколько кадров снято и какие планы уже были
    if (cineMode) {
      probe.cineFrames = (probePrev && probePrev.cineFrames ? probePrev.cineFrames : 0) + 1;
      probe.cineShot = this._cineShot;
      probe.cineShots = this._cineShotsSeen ? this._cineShotsSeen.slice() : [];
    }
    this._frame += 1;
    this._hitT += usedDt;
    const line = this._line;
    // Субтитр живёт по стенным часам: обновляем его время перед расчётом входных эффектов
    if (line) line.t = this._lineTime(line);
    const entryK = line && line.t < 0.34 ? Math.exp(-line.t * 8.5) : 0;
    this._pulse = Math.max(0, (this._pulse || 0) * Math.exp(-usedDt * 6.2));
    const pulse = this._pulse || 0;
    this._selfieFlash = Math.max(0, (this._selfieFlash || 0) - usedDt * 3.8);
    const selfieFlash = this._selfieFlash || 0;
    const hitAge = this._hitT;
    const hitAmt = this._hitAmt;
    // Сильный удар: короткий глитч с RGB-расслоением и полосами плюс один инвертированный кадр
    const strongHit = hitAmt >= 0.7 && hitAge < 0.18;
    if (strongHit) probe.strongFrames = (probe.strongFrames || 0) + 1;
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
    const phone = !headMode && !cineMode && friend ? friend : null;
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
    probe.flashMax = Math.max(probe.flashMax || 0, flashPulse);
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

    // Плёночное зерно и сканлайны поверх картинки: кадр выглядит как живая съёмка с камеры
    this._drawGrain(ctx, w, h);

    // Конфетти на победе, стикеры и эмодзи-акценты
    this._drawConfetti(ctx, w, h, usedDt);
    this._drawStamps(ctx, w, h, usedDt);
    this._drawEmojiBursts(ctx, w, h, usedDt);

    // Затемнение в конце записи при гибели героя
    const fade = clamp(this.fade || 0, 0, 1);
    if (fade > 0.004) {
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${fade})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    this._drawLine(ctx, w, h);

    // Адаптивная частота: если кадр ролика с рендером и текстом занял слишком много, снижаем FPS записи
    const cost = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    if (cost > 13) {
      this.capInterval = Math.min(CAPTURE_SLOW_STEP, interval * 1.18);
    } else if (cost < 5) {
      this.capInterval = Math.max(CAPTURE_STEP, interval * 0.94);
    }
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
  _drawLine(ctx, w, h) {
    // В наблюдении и кинокамере субтитры оператора не рисуются
    if (this.clipCam === 'cctv' || this.clipCam === 'cinema') return;
    const line = this._line;
    if (!line) return;
    // Время субтитра идёт по стенным часам, как и звук в WebAudio: даже если кадры записи
    // запаздывают или идут реже 20 раз в секунду, слова не отстают от голоса.
    line.t = this._lineTime(line);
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

    // Раскладка строк считается один раз на реплику и ширину кадра: measureText и перебор
    // шрифтов каждый кадр записи заметно нагружали процессор
    let lay = line.lay;
    if (!lay || lay.w !== w) {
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
      lay = line.lay = { w, fontSize, lines, lineH: fontSize * 1.06 };
    }
    const fontSize = lay.fontSize;
    const lines = lay.lines;
    const lineH = lay.lineH;
    const blockH = lines.length * lineH;
    // Въезд снизу с пружинкой и плавный уход вверх в конце реплики
    const drop = (1 - easeOutBack(clamp(t / 0.2, 0, 1))) * S(22);
    const outLift = -(1 - fadeOut) * S(14);
    const by = h - S(112) - blockH + drop + outLift;
    // Автосубтитры в духе коротких видео: слова всплывают по мере речи, а то, что звучит сейчас,
    // подсвечивается цветом и лёгким подскоком. Моменты слов заданы по слогам реплики.
    const nWords = Math.max(1, words.length);
    const at = line.at && line.at.length === nWords ? line.at : null;
    const wordAt = (i) => (at ? at[i] : (i * line.dur * 0.9) / nWords);
    const wordEnd = (i) => (i + 1 < nWords ? wordAt(i + 1) : line.dur);
    let activeIdx = 0;
    for (let i = 0; i < nWords; i += 1) {
      if (t >= wordAt(i)) activeIdx = i;
    }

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
        const t0 = wordAt(wd.i);
        if (t < t0) continue;
        const local = (t - t0) / 0.17;
        const pop = clamp(local, 0, 1);
        const isKey = wd.i === line.keyIdx;
        const isActive = wd.i === activeIdx;
        const alpha = clamp(local * 1.9, 0, 1) * fadeOut;
        if (alpha <= 0.01) continue;
        // Ключевое слово после влёта ещё раз подпрыгивает, чтобы глаз зацепился за смысл фразы
        const keyBounce = isKey ? 1 + 0.08 * Math.sin(clamp((t - t0 - 0.12) / 0.42, 0, 1) * Math.PI) : 1;
        // Слово, которое звучит сейчас, слегка надувается и опускается к концу своего слога
        const activeSpan = Math.max(0.08, wordEnd(wd.i) - t0);
        const activePop = isActive ? 1 + 0.1 * Math.sin(clamp((t - t0) / activeSpan, 0, 1) * Math.PI) : 1;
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
