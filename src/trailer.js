import * as THREE from 'three';
import { ARENA, SHOVEL, SAND, clamp, lerp, easeOutCubic, wrapAngle } from './config.js';
import { QTE_DODGE_T } from './anim/knock.js';
import { TEXTS } from './texts.js';
import { getLang, speechLang } from './i18n.js';
import { voiceMeta } from './voice.js';

// Трейлер-инструктаж на движке: динамичный ролик с диктором и субтитрами.
// Все сцены разыгрываются на настоящем вольере: модель тиктокера, крокодилы,
// вода, лопата и звуки те же, что и в игре. Камера, свет и монтаж здесь свои.

const SAND_TRAVEL = SAND.travel;
const HIT_T = SHOVEL.hitTime;

const ease = (t) => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};
const smooth = (t, a, b) => ease((t - a) / (b - a));
// То же, но с явным отрезком [a, b]
const seg = (x, a, b) => ease(clamp((x - a) / (b - a), 0, 1));
// Модель героя смотрит вдоль (-sin, -cos), а крокодилы вдоль (sin, cos): углы считаются по-разному
const yawTo = (fx, fz, tx, tz) => Math.atan2(-(tx - fx), -(tz - fz));
const crocYaw = (fx, fz, tx, tz) => Math.atan2(tx - fx, tz - fz);

// Сценарий: времена в секундах от начала трейлера
const T = {
  cardIn: 0.08,
  walk: 1.5,
  sand: 6.0,
  dodge: 11.6,
  pool: 17.0,
  end: 21.8,
};
const CARD_FADE = 0.2;

// Точки на вольере
const WALK_FROM = { x: 2.4, z: 10.6 };
const WALK_TO = { x: -1.2, z: 4.4 };
const SAND_CROC = { x: -4.5, z: 1.1 };
// Второй крокодил в кадре с песком стоит в стороне, чтобы не заслонять цель
const SAND_SPARE = { x: 7.5, z: 3.2 };
const DUB_CROC = { x: 2.7, z: 1.5 };
const DUB_HERO = { x: 1.5, z: 4.9 };
const DUB_STEP = 0.85; // шаг в сторону от броска
const POOL_CROC = { x: -2.3, z: 0.5 };
const POOL_HERO = { x: 2.3, z: 5.2 };

// Внутренние тайминги сцены с броском (секунды от начала сцены).
// Реплика 5 «Рывок в сторону - промахнулся» успевает показать замах, бросок и уворот,
// реплика 6 «И хлопок по морде» начинается уже после уворота и показывает контратаку.
const DUB = {
  windupAt: 0.3,
  slow: 0.34,
  swingAt: 3.2,
};

// Тексты карточки, реплик диктора и субтитров живут в src/texts.js
const CARDS = { intro: TEXTS.trailer.card };
const CUES = TEXTS.trailer.cues || [];

const _camFrom = new THREE.Vector3();
const _camTo = new THREE.Vector3();
const _lookFrom = new THREE.Vector3();
const _lookTo = new THREE.Vector3();
const _look = new THREE.Vector3();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

export class Trailer {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.ended = false;
    this.t = 0;
    this.time = 0;

    const d = game.dom;
    this.root = d.screenTrailer;
    this.card = d.trailerCard;
    this.cardKicker = d.tCardKicker;
    this.cardTitle = d.tCardTitle;
    this.cardSub = d.tCardSub;
    this.cardFoot = d.tCardFoot;
    this.lower = d.trailerLower;
    this.lowerStep = d.trailerStep;
    this.lowerLine = d.trailerLine;
    this.endCard = d.trailerEnd;
    this.fadeEl = d.trailerFade;
    this.flashEl = d.trailerFlash;
    this.skipBtn = d.btnTrailerSkip;
    this.playBtn = d.btnTrailerPlay;
    this.menuBtn = d.btnTrailerMenu;
    this.nextBtn = d.btnTrailerNext;
    this.nextWrap = d.trailerNextWrap;
    this.nextLabel = d.trailerNextLabel;
    this.progressBar = d.trailerProgressBar;

    this.shovel = null;
    this.crocA = null;
    this.crocB = null;
    this.crocC = null;
    this.extra = [];

    this._scene = '';
    this._cardKey = '';
    this._lowerKey = '';
    this._cueKey = '';
    this._voice = null;
    this._cued = new Set();
    // Пошаговый показ: одна реплика диктора на шаг, следующая только по кнопке
    this.steps = [];
    this.step = -1;
    this._footIdx = null;
    this.stepScene = '';
    this.stepFrom = 0;
    this.stepTo = 0;
    this.stepT = 0;
    this.waiting = false;
    this._stepFx = 0;
    this._nextLabelKey = '';
    // Монтажные акценты склейки: наезд камеры, наклон кадра и врезки крупным планом
    this._zoomKick = 0;
    this._tilt = 0;
    this._insertActive = '';
    this._shotFov = 0;
    this.sandHitT = -1;
    this.poolSplashT = -1;
    // Тайминги укуса-броска считаются от параметров крокодила B в _enterScene('dodge')
    this.stepVoiceEnd = 0;
    this.dubLungeAt = 1.38;
    this.dubDodgeAt = 1.75;
    this.dubLungeDur = 0.82;
    this._digMark = -1;
    this._poolPhase = 0;
    this._resetScene();
    this._bind();
  }

  _bind() {
    if (!this.root) return;
    // Клик или тап в любом месте кадра (кроме кнопок) тоже листает к следующей реплике
    this.root.addEventListener('click', (e) => {
      if (this.ended) return;
      if (e.target && e.target.closest && e.target.closest('.trailer__skip, .trailer__next, .trailer-end')) return;
      this.next();
    });
    this.nextBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.next();
    });
    this.skipBtn?.addEventListener('click', () => this.skip());
    this.playBtn?.addEventListener('click', () => {
      if (!this.active) return;
      const g = this.game;
      g.closeTrailer();
      g.startNewGame({ intro: true });
    });
    this.menuBtn?.addEventListener('click', () => {
      if (!this.active) return;
      this.game.closeTrailer();
    });
  }

  _resetScene() {
    this.sandCrocHit = false;
    this.sandSplash = false;
    this.crocSlow = 1;
    this.dubSwung = false;
    this.dubBonked = false;
    this.dubDodged = false;
    this.dubSlowStarted = false;
    this.poolStarted = false;
    this.poolSplash = false;
    this.flash = 0;
    this.shake = 0;
    this._endT = 0;
    // 0 на широком экране и около 1 на вертикальном телефоне: там кадр уже, камеру отодвигаем
    this.wide = 0;
    this.avatarState = {
      x: WALK_FROM.x,
      z: WALK_FROM.z,
      yaw: yawTo(WALK_FROM.x, WALK_FROM.z, -0.4, -1.5),
      crouch: 0,
      speedFactor: 0,
      bobPhase: 0,
      swingT: -1,
      throwT: -1,
      sandLoaded: false,
      poopLoaded: false,
      digT: -1,
      dodgeT: 0,
      dodgeSide: 1,
      qteDodgeT: -1,
      qteDodgeDir: 1,
      qteCounter: false,
      qteAim: 0,
      lift: 0,
      climb: -1,
      dead: false,
      deathT: 0,
      deathSide: 1,
      ready: 0,
      cheer: 0,
    };
  }

  // ============================================================
  //  ЗАПУСК И ОСТАНОВКА
  // ============================================================

  start() {
    const g = this.game;
    if (!this.root || this.active) return;
    // Титул на телефоне мог прокрутить документ или оболочку: трейлеру нужен экран от самого верха
    window.scrollTo(0, 0);
    if (g.app) {
      g.app.scrollTop = 0;
      g.app.scrollLeft = 0;
    }

    this.shovel = g.avatar?.group.getObjectByName('avatarShovel') || null;
    this.crocs = g.crocs;
    if (!this.crocs || !this.crocs.length) return;

    this.active = true;
    this.ended = false;
    this.t = 0;
    this._scene = '';
    this._cardKey = '';
    this._lowerKey = '';
    this._cueKey = '';
    this._shutUp();
    this._cued.clear();
    this._resetScene();

    g.mode = 'trailer';
    g.exitPointerLock();
    g.showScreen(null);
    if (g.isGuideOpen && g.isGuideOpen()) g.closeGuide();
    g.setHudVisible(false);
    g.hideLabels();
    g.dom.crocLabels?.classList.add('hidden');
    g.dom.muteBtn?.classList.add('hidden');
    g.dom.musicBtn?.classList.add('hidden');
    if (g.app) g.app.classList.add('is-trailer');
    g.viewmodel.setVisible(false);
    // Друг-оператор в кадре трейлера не участвует
    if (g.friend) g.friend.group.visible = false;
    g.fx.reset();
    if (g.world.setNight) g.world.setNight(false);
    g.night = false;
    g.sound.unlock();
    g.sound.setDuck(0.22);

    // Модель героя и расстановка крокодилов под сценарий
    this.crocA = this.crocs[0];
    this.crocB = this.crocs[1];
    this.crocC = this.crocs[2];
    this.extra = this.crocs.slice(3);
    this._placeCrocs();
    g.avatar.reset();
    g.avatar.group.visible = true;
    g.avatar.group.position.set(WALK_FROM.x, 0, WALK_FROM.z);

    g.camera.fov = 50;
    g.camera.updateProjectionMatrix();

    this.root.classList.remove('hidden');
    this.root.classList.remove('is-ended');
    this.endCard?.classList.add('hidden');
    this.lower?.classList.add('hidden');
    this.card?.classList.add('hidden');
    this.skipBtn?.classList.remove('hidden');
    this.fadeEl.style.opacity = '1';
    this.flashEl.style.opacity = '0';
    this._setCard(null);
    this._setLower('', '');
    // Кадр 0: общий план вольера
    this._poseCard();
    this._drift = 0;
    this.sandHitT = -1;
    this.poolSplashT = -1;
    this._insertActive = '';
    this._zoomKick = 0;
    this._tilt = 0;
    this._shotFov = 0;
    this._digMark = -1;
    this._poolPhase = 0;
    this.sandCrocHit = false;
    this.sandSplash = false;
    this.poolSplash = false;
    this.stepVoiceEnd = 0;
    this._nextLabelKey = '';
    // Пошаговый показ: первый шаг запускается сам, остальные только по кнопке
    this._buildSteps();
    this.step = -1;
    this.waiting = false;
    if (this.steps.length) this._beginStep(0);
    else this._finish();
  }

  stop() {
    const g = this.game;
    if (!this.active) return;
    this.active = false;
    this.ended = false;
    this._shutUp();
    this.root?.classList.add('hidden');
    this.root?.classList.remove('is-ended');
    this.root?.classList.remove('is-ready');
    this.card?.classList.add('hidden');
    this.lower?.classList.add('hidden');
    this.endCard?.classList.add('hidden');
    this.nextWrap?.classList.add('hidden');
    if (g.app) g.app.classList.remove('is-trailer');
    if (g.avatar) g.avatar.group.visible = false;
    if (g.camera) {
      g.camera.fov = ARENA.titleFov;
      g.camera.updateProjectionMatrix();
    }
    this.fadeEl.style.opacity = '0';
    this.flashEl.style.opacity = '0';
  }

  _placeCrocs() {
    const set = (c, x, z, yaw) => {
      if (!c) return;
      c.x = x;
      c.z = z;
      c.y = 0;
      c.yaw = yaw;
      c.knockX = 0;
      c.knockZ = 0;
      c.inPool = false;
      c.flash = 0;
      c.squash = 0;
      c.hopTime = 0;
      c.stunOpen = false;
      c.stinkTime = 0;
      c.mouthOpen = 0.1;
      c.root.visible = true;
      c.setState('idle');
      c.hp = c.maxHp;
    };
    // A греется с открытой пастью, B ждёт героя для броска, C стоит у бассейна
    set(this.crocA, SAND_CROC.x, SAND_CROC.z, crocYaw(SAND_CROC.x, SAND_CROC.z, WALK_TO.x, WALK_TO.z));
    this.crocA.baskOpen = true;
    this.crocA.baskTimer = 999;
    this.crocA.mouthTarget = 0.56;
    this.crocA.mouthOpen = 0.56;
    set(this.crocB, SAND_SPARE.x, SAND_SPARE.z, crocYaw(SAND_SPARE.x, SAND_SPARE.z, WALK_TO.x, WALK_TO.z));
    set(this.crocC, POOL_CROC.x, POOL_CROC.z, crocYaw(POOL_CROC.x, POOL_CROC.z, POOL_HERO.x, POOL_HERO.z));
    const bg = [
      [-9.6, 6.6],
      [10.2, 6.2],
      [-8.8, 12.4],
      [9.4, 12.8],
    ];
    this.extra.forEach((c, i) => {
      const p = bg[i % bg.length];
      set(c, p[0], p[1], crocYaw(p[0], p[1], 0, 3));
      c.sizeScale = c.sizeScale || 1;
    });
  }

  // ============================================================
  //  КАРТОЧКИ И ПОДПИСИ
  // ============================================================

  _setCard(key) {
    if (this._cardKey === key) return;
    this._cardKey = key;
    if (!this.card) return;
    if (!key) {
      this.card.classList.add('hidden');
      return;
    }
    const c = CARDS[key];
    if (!c) {
      this.card.classList.add('hidden');
      return;
    }
    this.cardKicker.textContent = c.kicker;
    this.cardTitle.textContent = c.title;
    this.cardSub.textContent = c.sub;
    this.cardFoot.textContent = c.foot;
    this.card.classList.remove('hidden');
  }

  _setLower(step, line) {
    const key = step ? `${step}|${line}` : '';
    if (this._lowerKey === key) return;
    this._lowerKey = key;
    if (!this.lower) return;
    if (!key) {
      this.lower.classList.add('hidden');
      return;
    }
    this.lowerStep.textContent = step;
    this.lowerLine.textContent = line;
    // Перезапуск анимации появления подписи
    this.lower.classList.remove('hidden');
    this.lower.style.animation = 'none';
    void this.lower.offsetWidth;
    this.lower.style.animation = '';
  }

  _showEnd(silent = false) {
    if (this.ended) return;
    this.ended = true;
    this.root?.classList.add('is-ended');
    this.root?.classList.remove('is-ready');
    this.lower?.classList.add('hidden');
    this.card?.classList.add('hidden');
    this.skipBtn?.classList.add('hidden');
    this.nextWrap?.classList.add('hidden');
    this.endCard?.classList.remove('hidden');
    this.game.sound.play('win', { vol: 0.55 });
    if (silent) this._shutUp();
    else {
      this._fanfare();
      this._speak(TEXTS.trailer.end.voice || '', 'trailer-end');
    }
    this._lowerKey = '';
    this._cueKey = '';
  }

  /** Короткая «киношная» фанфара через WebAudio: труба, бас и тарелка. */
  _fanfare() {
    const snd = this.game.sound;
    if (!snd || snd.muted || !snd.unlocked) return;
    const ctx = snd.ctx || snd._makeCtx?.();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime + 0.03;
      const notes = [
        [0.0, 392.0, 0.16],
        [0.17, 523.25, 0.16],
        [0.34, 659.25, 0.16],
        [0.51, 783.99, 0.5],
      ];
      for (const [at, freq, dur] of notes) {
        for (const [mul, gain, type] of [
          [1, 0.16, 'sawtooth'],
          [0.5, 0.1, 'triangle'],
        ]) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq * mul, now + at);
          g.gain.setValueAtTime(0.0001, now + at);
          g.gain.exponentialRampToValueAtTime(gain, now + at + 0.025);
          g.gain.exponentialRampToValueAtTime(0.0001, now + at + dur + 0.12);
          osc.connect(g).connect(ctx.destination);
          osc.start(now + at);
          osc.stop(now + at + dur + 0.15);
        }
      }
      // Короткий шумовой акцент на финальном аккорде
      const len = Math.floor(ctx.sampleRate * 0.35);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1800, now + 0.5);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.05, now + 0.5);
      noise.connect(hp).connect(ng).connect(ctx.destination);
      noise.start(now + 0.5);
    } catch {
      /* фанфара не повод срывать показ */
    }
  }

  skip() {
    if (!this.active || this.ended) return;
    this.t = T.end;
    this._endT = 0;
    this._scene = 'pool';
    this.avatarState.x = POOL_HERO.x;
    this.avatarState.z = POOL_HERO.z;
    this.avatarState.yaw = yawTo(POOL_HERO.x, POOL_HERO.z, ARENA.pool.x, ARENA.pool.z) + 0.1;
    this.avatarState.swingT = -1;
    this.avatarState.dodgeT = 0;
    this.avatarState.dodgeSide = 1;
    this.avatarState.qteDodgeT = -1;
    this.avatarState.qteDodgeDir = 1;
    this.avatarState.qteCounter = false;
    this.avatarState.qteAim = 0;
    this.avatarState.throwT = -1;
    this.avatarState.sandLoaded = false;
    this.avatarState.digT = -1;
    this.avatarState.speedFactor = 0;
    this.avatarState.ready = 0;
    this.avatarState.cheer = 0;
    this._posePool(1);
    this._setCard(null);
    this._setLower('', '');
    this._showEnd(true);
    this._setFade(1);
  }

  // ============================================================
  //  ОБНОВЛЕНИЕ
  // ============================================================

  _buildSteps() {
    const sceneOf = (from) => {
      if (from < T.walk - 0.02) return 'card';
      if (from < T.sand - 0.02) return 'walk';
      if (from < T.dodge - 0.02) return 'sand';
      if (from < T.pool - 0.02) return 'dodge';
      return 'pool';
    };
    this.steps = CUES.map((cue, idx) => ({ cue, idx, scene: sceneOf(cue.from) }));
  }

  _setNextUi() {
    const total = this.steps.length || 1;
    const cur = Math.max(0, this.step);
    // Кнопка «Дальше» появляется только когда реплика доиграла: во время показа её нет
    const show = !!this.active && !this.ended && this.waiting;
    this.nextWrap?.classList.toggle('hidden', !show);
    if (this.progressBar) this.progressBar.style.width = `${Math.round(((cur + 1) / total) * 100)}%`;
    const last = cur >= total - 1;
    const key = last ? 'end' : 'next';
    if (this.nextLabel && this._nextLabelKey !== key) {
      this._nextLabelKey = key;
      this.nextLabel.textContent = last
        ? TEXTS.trailer.nextEnd || 'Финал'
        : TEXTS.trailer.next || 'Дальше';
    }
    this.root?.classList.toggle('is-ready', show);
  }

  /** Запуск одного шага-реплики: сцена прыгает на cue.from и играет окно from..to. */
  _beginStep(i) {
    const step = this.steps[i];
    if (!step) return;
    const g = this.game;
    const cue = step.cue;
    this.step = i;
    this.stepScene = step.scene;
    this.stepFrom = typeof cue.from === 'number' ? cue.from : 0;
    this.stepTo = typeof cue.to === 'number' ? Math.max(this.stepFrom + 0.3, cue.to) : this.stepFrom + 2;
    this.stepT = 0;
    this.waiting = false;
    this.t = this.stepFrom;
    this._stepFx = 0;
    this._footIdx = null;
    this._cueKey = `${cue.from}|${cue.line}`;
    const vKey = `trailer-${step.idx}`;
    const vMeta = voiceMeta(vKey, getLang());
    this.stepVoiceEnd = ((vMeta && vMeta.dur) || 0) / 1.03;
    if (this._scene !== step.scene) {
      this._enterScene(step.scene);
      this._scene = step.scene;
    }
    // Реплика про зубы: пасть крокодила раскрывается шире, крупный план идёт на неё
    if (step.scene === 'walk' && this.crocA) {
      this.crocA.baskOpen = true;
      this.crocA.baskTimer = 999;
      this.crocA.mouthTarget = i === 1 ? 0.8 : 0.56;
    }
    // Новая реплика звучит только после нажатия: прошлая озвучка обрывается
    this._shutUp();
    this._setLower(cue.tag || '', cue.line || '');
    this._speak(cue.line || '', vKey);
    // Каждая реплика это отдельная монтажная склейка: лёгкий наезд, наклон кадра, кик и вспышка
    this._zoomKick = 1;
    this._tilt = (i % 2 === 0 ? 1 : -1) * 0.032;
    if (i > 0) {
      this._kick(0.4);
      this.flash = Math.max(this.flash || 0, 0.3);
      g.sound.uiClick({ big: true, vol: 0.24 });
    } else {
      this._kick(0.14);
    }
    this._setNextUi();
  }

  /** Следующая реплика по кнопке (или клику). На последней открывает финальную карточку. */
  next() {
    if (!this.active || this.ended) return;
    // Пока реплика звучит и сцена идёт, листать нельзя: ждём конца фразы
    if (!this.waiting) return;
    if (!this.steps || !this.steps.length) {
      this._finish();
      return;
    }
    if (this.step + 1 >= this.steps.length) {
      this._finish();
      return;
    }
    this._beginStep(this.step + 1);
  }

  _finish() {
    if (this.ended) return;
    this.waiting = false;
    this.t = T.end;
    this._endT = 0;
    this._stepFx = 0;
    this._setCard(null);
    this._setLower('', '');
    this._setNextUi();
    this._showEnd();
    this._setFade(1);
  }

  /** Угол обзора: шире на вертикальном телефоне плюс зум-панч от вспышки и наезда склейки. */
  _applyFov(dt) {
    const cam = this.game.camera;
    if (this._zoomKick > 0) {
      this._zoomKick = Math.max(0, this._zoomKick - dt * 2.6);
      if (this._zoomKick < 0.002) this._zoomKick = 0;
    }
    const fov = 50 + 12 * this.wide + (this._shotFov || 0) + (this.flash || 0) * 7 - this._zoomKick * 5;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  /**
   * Режиссура по шагам: у каждой реплики свой кадр, ракурс, наезд и наклон.
   * Вызывается после сценовой камеры и полностью её заменяет.
   */
  _applyShot(t, dt) {
    const cam = this.game.camera;
    const st = this.avatarState;
    const w = this.wide;
    const step = this.step;
    const c = this.crocA;
    let fov = 0;
    let roll = 0;
    // Оси героя: forward (лицом к крокодилу) и right
    const fx = -Math.sin(st.yaw);
    const fz = -Math.cos(st.yaw);
    const rx = Math.cos(st.yaw);
    const rz = -Math.sin(st.yaw);

    if (step === 0) {
      // Зацеп: низкий кадр из-за плеча героя, впереди в лучах света распахнута пасть
      const k = seg(t, 0.08, 1.5);
      const back = lerp(2.8, 2.2, k);
      const side = lerp(0.95, 1.3, k);
      cam.position.set(st.x - fx * back + rx * side, lerp(0.62, 0.85, k), st.z - fz * back + rz * side);
      const mouth = c ? c.getMouthWorld(_v2) : _v2.set(st.x + fx * 6, 1.0, st.z + fz * 6);
      _look.lerpVectors(_v.set(st.x + fx * 1.2, 1.02, st.z + fz * 1.2), mouth, lerp(0.25, 0.4, k));
      fov = 2;
      roll = Math.sin(t * 0.9) * 0.012;
    } else if (step === 1) {
      // Реплика 1: герой топает к крокодилу, камера низко крадётся за плечом, вдали пасть
      const k = seg(t, 1.6, 3.7);
      const back = lerp(2.5, 2.15, k);
      const side = lerp(1.05, 1.35, k);
      const stepSway = Math.sin(t * 5.4);
      cam.position.set(st.x - fx * back + rx * side, 0.78 + stepSway * 0.025, st.z - fz * back + rz * side);
      // Взгляд уходит с героя на распахнутую пасть крокодила впереди
      if (c) {
        const mouth = c.getMouthWorld(_v2);
        _look.lerpVectors(_v.set(st.x + fx * 2.2, 1.02, st.z + fz * 2.2), mouth, lerp(0.3, 0.62, k));
        fov = lerp(-9, -13, k) + 8 * w;
      } else {
        _look.set(st.x + fx * 2.2, 1.02, st.z + fz * 2.2);
        fov = -9 + 8 * w;
      }
      roll = Math.sin(t * 2.7) * 0.016;
    } else if (step === 2) {
      // Реплика 2 «Он открыл пасть? Засыпь её чем-нибудь»: герой лихорадочно копает,
      // камера сбоку-сзади на уровне песка, за ним виднеется раскрытая пасть.
      // Ракурс ближе к профилю: руки, черенок и штык лопаты не прячутся за корпусом
      const k = seg(t, 6.1, 8.4);
      const back = lerp(0.35, 0.05, k);
      const side = lerp(2.55, 2.85, k);
      cam.position.set(
        st.x - fx * back + rx * side,
        lerp(0.68, 0.95, k),
        st.z - fz * back + rz * side,
      );
      _look.set(st.x + fx * lerp(1.25, 1.55, k), lerp(0.84, 0.96, k), st.z + fz * lerp(1.25, 1.55, k));
      fov = -2 + 6 * w;
      roll = Math.sin(t * 1.3) * 0.02;
    } else if (step === 3 && c) {
      // Реплика 3 «Пока трясёт башкой, готовь лопату»: бросок из-за плеча, затем камера
      // перелетает на обсыпанную песком морду и отъезжает на убегающего крокодила
      const local = t - T.sand;
      const hitAt = 2.75 + SAND_TRAVEL;
      const mouth = c.getMouthWorld(_v);
      // Направление от героя к крокодилу и боковая ось кадра (та же, что у кадра из-за плеча)
      const dl = Math.hypot(c.x - st.x, c.z - st.z) || 1;
      const ux = (c.x - st.x) / dl;
      const uz = (c.z - st.z) / dl;
      const sx = Math.cos(st.yaw);
      const sz = -Math.sin(st.yaw);
      const over = _v2.set(st.x - ux * 2.9 + sx * 1.15, 1.52 + 0.08 * w, st.z - uz * 2.9 + sz * 1.15);
      const snout = _camTo.set(mouth.x - ux * 2.45 + sx * 0.95, mouth.y + 0.5 + 0.08 * w, mouth.z - uz * 2.45 + sz * 0.95);
      const wideCam = _camFrom.set(st.x - ux * 2.3 + sx * 1.5, 1.85 + 0.15 * w, st.z - uz * 2.3 + sz * 1.5);
      const k1 = seg(local, 2.45, hitAt + 0.02);
      const k2 = seg(local, hitAt + 0.02, hitAt + 0.32);
      const k3 = seg(local, hitAt + 0.55, hitAt + 1.35);
      cam.position.lerpVectors(over, snout, k1 * 0.85);
      cam.position.lerp(snout, k2);
      cam.position.lerp(wideCam, k3);
      // Взгляд: из-за плеча на пасть, затем на морду, затем общий план с героем и беглецом
      const overLook = _lookTo.set(st.x + ux * 2.6, 1.0, st.z + uz * 2.6);
      _look.lerpVectors(overLook, mouth, k1);
      const fleeLook = _v.set(st.x + ux * 3.6, lerp(0.85, 0.6, k3), st.z + uz * 3.6);
      _look.lerp(fleeLook, k3);
      fov = lerp(-3, -9, k2) + lerp(0, 5, k3) + 7 * w;
      roll = Math.sin(k2 * Math.PI) * 0.05 + Math.sin(t * 1.1) * 0.012;
    } else if (step === 4 && this.crocB) {
      // Реплика 4 «Рывок в сторону - промахнулся»: низкий боковой план, крокодил бросается,
      // герой уходит в сторону, челюсти щёлкают впустую; всё в слоу-мо
      const local = t - T.dodge;
      const cB = this.crocB;
      const ax = DUB_CROC.x - DUB_HERO.x;
      const az = DUB_CROC.z - DUB_HERO.z;
      const al = Math.hypot(ax, az) || 1;
      const px = -az / al;
      const pz = ax / al;
      const midX = (st.x + cB.x) * 0.5;
      const midZ = (st.z + cB.z) * 0.5;
      const k = seg(local, 0.25, 2.3);
      const dist = lerp(4.9, 3.9, k) * (1 + 0.3 * w);
      const sideShift = lerp(0, 0.55, k) * (local < this.dubDodgeAt ? -1 : 1);
      cam.position.set(
        midX + px * dist + (ax / al) * sideShift,
        lerp(0.62, 0.95, k) + 0.1 * w,
        midZ + pz * dist + (az / al) * sideShift,
      );
      _look.set(midX - (ax / al) * 0.25, lerp(0.6, 0.75, k), midZ - (az / al) * 0.25);
      fov = -5 + 8 * w;
      roll = -0.04 * Math.sin(k * Math.PI);
    } else if (step === 5 && this.crocB) {
      // Реплика 5 «И хлопок по морде: лопата решает»: сначала крупно замах над плечом, удар в морду,
      // затем кадр отъезжает и показывает оглушённого крокодила и героя
      const local = t - T.dodge;
      const cB = this.crocB;
      const hitAt = DUB.swingAt + HIT_T;
      const ax = DUB_CROC.x - DUB_HERO.x;
      const az = DUB_CROC.z - DUB_HERO.z;
      const al = Math.hypot(ax, az) || 1;
      const nx = ax / al;
      const nz = az / al;
      const px = -nz;
      const pz = nx;
      const midX = (st.x + cB.x) * 0.5;
      const midZ = (st.z + cB.z) * 0.5;
      // Замах: камера за плечом героя, впереди морда крокодила; удар и развязка: боковой план
      // со стороны, куда герой уходил от броска, в кадре оба
      const shoulder = _v2.set(st.x - nx * 3.1 + px * 1.0, 1.82 + 0.08 * w, st.z - nz * 3.1 + pz * 1.0);
      const impactCam = _camFrom.set(midX + px * 4.9 * (1 + 0.22 * w) - nx * 0.8, 1.45 + 0.1 * w, midZ + pz * 4.9 * (1 + 0.22 * w) - nz * 0.8);
      const wideCam = _camTo.set(midX + px * 5.8 * (1 + 0.25 * w) - nx * 0.5, 2.1 + 0.14 * w, midZ + pz * 5.8 * (1 + 0.25 * w) - nz * 0.5);
      const k1 = seg(local, 2.35, DUB.swingAt + 0.06);
      const k2 = seg(local, DUB.swingAt + 0.06, hitAt + 0.04);
      const k3 = seg(local, hitAt + 0.45, hitAt + 1.3);
      cam.position.lerpVectors(shoulder, impactCam, k1);
      cam.position.lerp(impactCam, k2);
      cam.position.lerp(wideCam, k3);
      const heroLook = _lookFrom.set(st.x + nx * 1.3, 1.18, st.z + nz * 1.3);
      const pairLook = _lookTo.set(midX, 1.0, midZ);
      _look.lerpVectors(heroLook, pairLook, k1);
      _look.lerp(pairLook, k2);
      _look.lerp(_v.set(midX, 0.9, midZ), k3);
      fov = lerp(-7, 2, k3) + 8 * w;
      roll = Math.sin(k2 * Math.PI) * 0.06;
    } else if (step === 6) {
      // Реплика 6 «Гони его в бассейн»: камера низко за спиной героя, он наступает с лопатой,
      // впереди крокодил удирает к воде
      const k = seg(t, 17.1, 19.3);
      const back = lerp(2.9, 2.45, k);
      const side = lerp(0.75, 1.15, k);
      const cC = this.crocC;
      cam.position.set(st.x - fx * back + rx * side, lerp(1.15, 1.38, k), st.z - fz * back + rz * side);
      _look.set(
        st.x + fx * 2.6 + (cC ? (cC.x - st.x) * 0.14 : 0),
        lerp(0.85, 0.75, k),
        st.z + fz * 2.6 + (cC ? (cC.z - st.z) * 0.14 : 0),
      );
      fov = 2 + 7 * w;
      roll = Math.sin(t * 4.2) * 0.014;
    } else {
      // Реплика 7 «Крокодил в воде, ролик в топе»: герой на переднем плане вскидывает лопату,
      // позади него всплеск в бассейне, камера торжественно отъезжает
      const k = seg(t, 19.35, 21.7);
      const cC = this.crocC;
      const side = _v2.set(st.x + rx * lerp(2.2, 2.9, k) - fx * lerp(0.5, 0.2, k), lerp(1.05, 1.42, k), st.z + rz * lerp(2.2, 2.9, k) - fz * lerp(0.5, 0.2, k));
      cam.position.copy(side);
      const poolX = cC ? cC.x : ARENA.pool.x;
      const poolZ = cC ? cC.z : ARENA.pool.z;
      _look.lerpVectors(
        _v.set(st.x - fx * 0.2, 1.25, st.z - fz * 0.2),
        _lookTo.set(poolX * 0.28 + st.x * 0.72, 0.9, poolZ * 0.28 + st.z * 0.72),
        lerp(0.3, 0.5, k),
      );
      fov = 1 + 8 * w;
      roll = Math.sin(t * 0.8) * 0.012;
    }

    cam.lookAt(_look);
    cam.rotation.z += roll;
    this._shotFov = fov;
  }

  update(dt, time) {
    if (!this.active) return;
    const g = this.game;
    this.time = time;

    // Диктор: реплика из очереди стартует, когда отзвучала пауза после прошлой.
    // Проверяем и на финальной карточке: последняя реплика может ещё звучать в момент её показа
    if (!this._vBusy && this._vQueue && this._vQueue.length && (this.time || 0) >= (this._vNext || 0)) this._drainVoice();

    // Вертикальный телефон: расширяем угол обзора, чтобы в кадр помещалось больше вольера
    const aspect = g.camera.aspect || 1.6;
    this.wide = clamp((0.85 - aspect) / 0.4, 0, 1);

    if (this.ended) {
      // Финальная карточка: сцена под ней медленно живёт, камера чуть плывёт
      this._drift += dt;
      this._endT += dt;
      this._applyFov(dt);
      this._updateWorld(dt, time);
      this._updateCrocs(dt, null, false);
      this._updateAvatar(dt, time);
      this._posePool(1);
      g.camera.position.x += Math.sin(this._drift * 0.35) * 0.25;
      g.camera.position.y += Math.sin(this._drift * 0.5) * 0.04;
      g.camera.updateMatrixWorld(true);
      // Плёнка темнеет перед финальной карточкой и проявляется на ней
      this._setFade(1 - smooth(this._endT, 0.05, 0.6));
      this._setFlashFade(dt);
      return;
    }

    if (!this.steps || !this.steps.length) {
      this._finish();
      return;
    }
    if (this.step < 0) this._beginStep(0);
    const step = this.steps[this.step];
    if (!step) {
      this._finish();
      return;
    }
    const scene = step.scene;

    // Внутри шага сцена идёт от from до to и замирает на последнем кадре, пока диктор
    // договаривает реплику. Кнопка «Дальше» появляется только после конца фразы:
    // до этого нажатия и пробел игнорируются, а кадр держит концовку сцены.
    this._stepFx += dt;
    if (!this.waiting) {
      this.stepT += dt;
      const hold = Math.min(this.stepTo, Math.max(this.stepFrom, this.stepTo - 0.001));
      const sceneDone = this.stepFrom + this.stepT >= this.stepTo - 0.001;
      // Голос считается отзвучавшим по длительности файла; если плеер не отметил конец
      // (завис, нет звука), через 1.3 с после расчётного конца всё равно отпускаем дальше
      const voiceDone =
        g.sound.muted ||
        (this.stepT >= this.stepVoiceEnd + 0.12 && (!this._vBusy || this.stepT >= this.stepVoiceEnd + 1.3));
      this.t = Math.min(hold, this.stepFrom + this.stepT);
      if (sceneDone && voiceDone) {
        this.t = hold;
        this.waiting = true;
        this._setNextUi();
        g.sound.uiClick({ vol: 0.16 });
      }
    }
    const t = this.t;
    this._applyFov(dt);

    // Короткое затемнение в начале каждого шага, дальше кадр открыт
    const fade = this._stepFx < CARD_FADE ? 1 - smooth(this._stepFx, 0, CARD_FADE) : 0;

    // Карточка-заставка
    if (scene === 'card') {
      // Карточка появляется один раз и держится до конца шага: пока диктор договаривает
      // реплику, она не гаснет и не всплывает заново, а прячется только при переходе к шагу 1
      const inK = smooth(t, T.cardIn, T.cardIn + 0.35);
      this.card.style.opacity = String(inK);
      this._setCard('intro');
      if (inK > 0 && !this._cued.has('fanfare')) {
        this._cued.add('fanfare');
        this._fanfare();
      }
    } else {
      this.card.style.opacity = '0';
      this._setCard(null);
    }

    // Сценарий по сценам
    if (scene === 'card' || scene === 'walk') this._updateCardAndWalk(dt, t);
    else if (scene === 'sand') this._updateSand(dt, t);
    else if (scene === 'dodge') this._updateDodge(dt, t);
    else if (scene === 'pool') this._updatePool(dt, t);

    // Режиссёрский кадр текущей реплики поверх сценовой камеры
    this._applyShot(t, dt);

    // Зум-панч и наклон склейки: камера чуть наезжает вперёд в момент смены реплики
    const zk = this._zoomKick || 0;
    if (zk > 0.002) {
      _v.set(0, 0, -1).applyQuaternion(g.camera.quaternion);
      g.camera.position.addScaledVector(_v, 0.42 * zk);
      g.camera.rotation.z += this._tilt * zk;
    }

    // Тряска камеры после хлопка и всплеска
    if (this.shake > 0.001) {
      g.camera.rotateZ(-this.shake * 0.02 * Math.sin(this.time * 61));
      g.camera.position.y += this.shake * 0.05 * Math.sin(this.time * 47);
      this.shake *= Math.exp(-dt * 5.5);
    } else {
      this.shake = 0;
    }

    g.camera.updateMatrixWorld(true);
    this._setFade(fade);
    this._setFlashFade(dt);
    g.fx.update(dt);
  }

  _enterScene(scene) {
    const st = this.avatarState;
    this._footIdx = null;
    // Короткий щелчок на склейке: монтаж звучит собраннее. Плюс вспышка и кик камеры на переходе
    if (scene !== 'card') {
      this.game.sound.uiClick({ big: true, vol: 0.24 });
      this.flash = Math.max(this.flash || 0, 0.42);
      this._kick(0.38);
    }
    // Каждая сцена начинается с чистого состояния героя: никаких хвостов от прошлой
    st.speedFactor = 0;
    st.crouch = 0;
    st.digT = -1;
    st.sandLoaded = false;
    st.swingT = -1;
    st.throwT = -1;
    st.dodgeT = 0;
    st.dodgeSide = 1;
    st.qteDodgeT = -1;
    st.qteDodgeDir = 1;
    st.qteCounter = false;
    st.qteAim = 0;
    st.ready = 0;
    st.cheer = 0;
    this._digMark = -1;
    if (scene === 'sand') {
      st.x = WALK_TO.x;
      st.z = WALK_TO.z;
      st.yaw = yawTo(WALK_TO.x, WALK_TO.z, SAND_CROC.x, SAND_CROC.z);
      // Крокодил A уже нежится на солнце
      if (this.crocA) {
        this.crocA.yaw = crocYaw(this.crocA.x, this.crocA.z, st.x, st.z) + 0.16;
        this.crocA.baskOpen = true;
        this.crocA.baskTimer = 999;
        this.crocA.mouthTarget = 0.56;
      }
      // Крокодил B ждёт своего кадра в стороне
      if (this.crocB) {
        this.crocB.x = SAND_SPARE.x;
        this.crocB.z = SAND_SPARE.z;
        this.crocB.y = 0;
        this.crocB.yaw = crocYaw(SAND_SPARE.x, SAND_SPARE.z, st.x, st.z);
        this.crocB.root.visible = true;
        this.crocB.baskOpen = false;
        this.crocB.baskTimer = 999;
        this.crocB.mouthTarget = 0.02;
        this.crocB.setState('idle');
      }
    }
    if (scene === 'dodge') {
      st.x = DUB_HERO.x;
      st.z = DUB_HERO.z;
      st.yaw = yawTo(DUB_HERO.x, DUB_HERO.z, DUB_CROC.x, DUB_CROC.z);
      st.dodgeSide = 1;
      const c = this.crocB;
      if (c) {
        c.x = DUB_CROC.x;
        c.z = DUB_CROC.z;
        c.y = 0;
        c.knockX = 0;
        c.knockZ = 0;
        c.hp = c.maxHp;
        c.inPool = false;
        c.flash = 0;
        c.squash = 0;
        c.hopTime = 0;
        c.stunOpen = false;
        c.mouthOpen = 0.05;
        c.root.visible = true;
        c.yaw = crocYaw(DUB_CROC.x, DUB_CROC.z, DUB_HERO.x, DUB_HERO.z);
        c.setState('chase');
        c.attackCooldown = 0;
        // Рывок и уворот привязаны к параметрам крокодила: замах с 0.3 с, рывок в слоу-мо,
        // шаг в сторону приходится на середину рывка и попадает точно под реплику про уворот
        this.dubLungeAt = DUB.windupAt + (c.windupTime || 0.56);
        this.dubLungeDur = (c.lungeDur || 0.28) / DUB.slow;
        this.dubDodgeAt = this.dubLungeAt + this.dubLungeDur * 0.44;
      }
    }
    if (scene === 'pool') {
      st.x = POOL_HERO.x;
      st.z = POOL_HERO.z;
      st.yaw = yawTo(POOL_HERO.x, POOL_HERO.z, ARENA.pool.x, ARENA.pool.z);
      this._poolPhase = 0;
      // Оглушённый крокодил B в финальном кадре остаётся за кадром
      if (this.crocB) {
        this.crocB.root.visible = false;
        this.crocB.setState('idle');
      }
      // Крокодил C замечает героя и удирает в бассейн
      const c = this.crocC;
      if (c) {
        c.x = POOL_CROC.x;
        c.z = POOL_CROC.z;
        c.y = 0;
        c.knockX = 0;
        c.knockZ = 0;
        c.hp = c.maxHp;
        c.inPool = false;
        c.flash = 0;
        c.squash = 0;
        c.hopTime = 0;
        c.mouthOpen = 0.05;
        c.root.visible = true;
        c.yaw = crocYaw(POOL_CROC.x, POOL_CROC.z, POOL_HERO.x, POOL_HERO.z);
        c.setState('idle');
        c.baskOpen = false;
        c.startFlee();
      }
    }
  }

  _updateWorld(dt, time) {
    const g = this.game;
    g.world.update(dt, time);
  }

  _updateCrocs(dt, playerPos, active) {
    const ctx = { playerPos, playerActive: active };
    for (const c of this.crocs) {
      if (!c) continue;
      c.update(dt, ctx);
    }
  }

  _updateAvatar(dt, time) {
    const g = this.game;
    g.avatar.update(dt, time, this.avatarState);
  }

  // ---------- Кадр 0: заставка и общий план ----------

  _poseCard() {
    const g = this.game;
    const cam = g.camera;
    _camFrom.set(7.6, 3.0, 12.8);
    _camTo.set(6.6, 2.5, 10.4);
    _lookFrom.set(-0.6, 1.1, -4.0);
    _lookTo.set(-0.9, 1.0, -3.4);
    cam.position.copy(_camFrom);
    cam.lookAt(_lookFrom);
    cam.rotation.z = 0;
  }

  /** Шаг звучит ровно на границе фазы походки героя (та же bobPhase, что у анимации). */
  _footSound(phase, active) {
    const idx = Math.floor((phase - Math.PI / 2) / Math.PI);
    if (this._footIdx === null || this._footIdx === undefined) {
      this._footIdx = idx;
      return;
    }
    if (idx === this._footIdx) return;
    this._footIdx = idx;
    if (active) this.game.sound.synthStep({ vol: 0.72, rate: 0.96 + Math.random() * 0.06, pos: this.avatarState });
  }

  _updateCardAndWalk(dt, t) {
    const g = this.game;
    const st = this.avatarState;
    const cam = g.camera;

    if (t < T.walk) {
      st.x = WALK_FROM.x;
      st.z = WALK_FROM.z;
      st.yaw = yawTo(WALK_FROM.x, WALK_FROM.z, -0.4, -1.5);
      st.speedFactor = 0;
      st.bobPhase = 0;
      this._updateCrocs(dt, null, false);
      this._updateAvatar(dt, this.time);
      this._drift += dt;
      const k = ease(t / T.walk);
      cam.position.lerpVectors(_camFrom, _camTo, k);
      _look.lerpVectors(_lookFrom, _lookTo, k);
      cam.position.y += Math.sin(t * 0.9) * 0.02;
      cam.lookAt(_look);
      return;
    }

    // Кадр 1: герой идёт через вольер, камера ведёт его спереди-справа
    const dur = T.sand - T.walk;
    const k = clamp((t - T.walk) / dur, 0, 1);
    const wk = smooth(k, 0.02, 0.94);
    st.x = lerp(WALK_FROM.x, WALK_TO.x, wk);
    st.z = lerp(WALK_FROM.z, WALK_TO.z, wk);
    const fdx = WALK_TO.x - WALK_FROM.x;
    const fdz = WALK_TO.z - WALK_FROM.z;
    const flen = Math.hypot(fdx, fdz);
    const fx = fdx / flen;
    const fz = fdz / flen;
    st.yaw = yawTo(WALK_FROM.x, WALK_FROM.z, WALK_TO.x, WALK_TO.z);
    // Как в игре: фаза шага растёт от пройденного пути (bobPhase += moved * 2.15),
    // а speedFactor плавно следует за скоростью относительно беговой (4.6 м/с)
    const u = clamp((k - 0.02) / 0.92, 0, 1);
    const scriptSpeed = (flen * 6 * u * (1 - u)) / (dur * 0.92);
    st.speedFactor +=
      (clamp(scriptSpeed / 4.6, 0, 1) - st.speedFactor) * (1 - Math.exp(-dt * 10));
    st.bobPhase = 0.6 + wk * flen * 2.15;
    this._footSound(st.bobPhase, st.speedFactor > 0.12);
    st.sandLoaded = false;
    st.digT = -1;
    st.swingT = -1;
    st.qteCounter = false;
    st.qteDodgeT = -1;
    st.dodgeT = 0;
    st.ready = 0;
    st.cheer = 0;

    this._updateCrocs(dt, null, false);
    // Реплика про зубы: пасть крокодила A раскрыта шире обычного зевка
    if (this.crocA && this.step === 1) this.crocA.mouthTarget = 0.8;
    this._updateAvatar(dt, this.time);

    // Герой в центре, камера спереди-справа от него (rx, fz) и медленно опускается
    const rx = -fz;
    const rz = fx;
    const push = lerp(3.5, 3.9, k);
    const side = lerp(3.5, 3.0, k);
    cam.position.set(st.x + rx * side + fx * push, lerp(1.7, 1.45, ease(k)), st.z + rz * side + fz * push);
    _look.set(st.x - fx * 0.4, lerp(1.12, 1.02, k), st.z - fz * 0.4);
    cam.lookAt(_look);
    cam.rotation.z = Math.sin(t * 0.8) * 0.006;
  }

  // ---------- Кадр 2: песок в открытую пасть ----------

  _updateSand(dt, t) {
    const g = this.game;
    const st = this.avatarState;
    const c = this.crocA;
    const local = t - T.sand; // 0..5.6
    const digStart = 0.9;
    const digEnd = 2.5;
    const throwAt = 2.75;
    const hitAt = throwAt + SAND_TRAVEL;

    st.x = WALK_TO.x;
    st.z = WALK_TO.z;
    st.speedFactor = 0;
    st.bobPhase = 0;
    // До попадания герой смотрит в пасть, после - провожает убегающего крокодила
    const faceYaw = yawTo(WALK_TO.x, WALK_TO.z, SAND_CROC.x, SAND_CROC.z);
    if (this.sandCrocHit) {
      const look = yawTo(st.x, st.z, c.x, c.z);
      st.yaw += (look - st.yaw) * (1 - Math.exp(-dt * 3.2));
    } else {
      st.yaw = faceYaw;
    }
    // Присел копать, после броска распрямляется и берёт лопату наготове
    const digCrouch = 0.45 * smooth(local, 0.15, 0.9) * (1 - smooth(local, digEnd, digEnd + 0.25));
    const readyK = smooth(local, hitAt + 0.1, hitAt + 0.65);
    st.crouch = digCrouch + 0.16 * readyK;
    st.ready = readyK;
    st.cheer = 0;

    // Крокодил A нежится с раскрытой пастью, пока не получит песок
    if (!this.sandCrocHit) {
      c.baskOpen = true;
      c.baskTimer = 999;
      c.mouthTarget = 0.56;
      c.yaw = crocYaw(c.x, c.z, st.x, st.z) + 0.16;
    }

    // Герой копает, набирает песок и швыряет: замах и бросок отдельной анимацией throwT
    if (local >= digStart && local < digEnd) {
      st.digT = local - digStart;
      st.sandLoaded = false;
      if (!this._cued.has('digStart')) {
        this._cued.add('digStart');
        g.sound.play('swing', { vol: 0.35, rate: 0.72, minGap: 0 });
      }
    } else {
      st.digT = -1;
    }
    // Как в игре: бросок стартует за SAND.release до выпуска и идёт SAND.throwDur (0.60 с),
    // груз на штыке держится до момента выпуска
    st.sandLoaded = local >= digEnd && local < throwAt;
    const th = local - (throwAt - SAND.release);
    st.throwT = th >= 0 && th < SAND.throwDur ? th : -1;

    this._updateCrocs(dt, null, false);
    this._updateAvatar(dt, this.time);
    g.avatar.group.updateMatrixWorld(true);

    // Фонтаны песка из-под лопаты на каждом гребке: копает всерьёз, а не просто машет
    if (st.digT >= 0) {
      const mark = Math.floor((st.digT * 9.5) / Math.PI);
      if (mark !== this._digMark) {
        this._digMark = mark;
        if (mark % 2 === 0) {
          const tip = this._shovelTip();
          g.fx.sandBurst(new THREE.Vector3(tip.x, 0.06, tip.z), { count: 7, power: 1.7 });
          g.sound.play('swing', { vol: 0.22, rate: 0.88, minGap: 0 });
        }
      }
    }

    // Момент броска: струя песка от штыка в пасть
    if (local >= throwAt && !this._cued.has('throw')) {
      this._cued.add('throw');
      const from = this._shovelTip();
      const to = c.getMouthWorld(_v);
      g.fx.sandStream(from, to, SAND_TRAVEL, 30);
      g.sound.play('sandThrow', { vol: 0.9, rate: 1, minGap: 0, pos: from });
    }
    if (local >= hitAt && !this.sandCrocHit) {
      this.sandCrocHit = true;
      this.sandHitT = t;
      const mouth = c.getMouthWorld(_v);
      g.fx.sandBurst(mouth, { count: 26, power: 3.2 });
      g.fx.ring(mouth, 0xffe066, 1.5, 0.32);
      g.sound.play('sandHit', { vol: 1, rate: 1, minGap: 0, pos: mouth });
      g.sound.play('grunt', { vol: 0.7, rate: 1.15, minGap: 0, pos: mouth });
      c.sandInMouth();
    }

    // Всплеск, когда обсыпанный песком крокодил ныряет в бассейн
    if (this.sandCrocHit && !this.sandSplash && c.state === 'swim') {
      this.sandSplash = true;
      const pos = new THREE.Vector3(c.x, 0.06, c.z);
      g.fx.splash(pos, 46);
      g.fx.ring(new THREE.Vector3(c.x, 0.35, c.z), 0xbffcf4, 2.0, 0.4);
      g.sound.play('splash', { vol: 0.75, rate: 1.05, minGap: 0, pos });
      this._kick(0.35);
    }
  }

  _shovelTip() {
    if (!this.shovel) {
      const st = this.avatarState;
      return new THREE.Vector3(st.x, 1.2, st.z);
    }
    // Штык лопаты: локальная точка на конце черенка, масштабируется вместе с узлом
    return this.shovel.localToWorld(new THREE.Vector3(0, 1.15, 0.05));
  }

  // ---------- Кадр 3: бросок, уворот, хлопок (в замедлении) ----------

  _updateDodge(dt, t) {
    const g = this.game;
    const st = this.avatarState;
    const c = this.crocB;
    if (!c) return;
    const local = t - T.dodge;

    // Герой стоит лицом к крокодилу; в момент рывка уходит в сторону, потом бьёт
    const heroYaw = yawTo(DUB_HERO.x, DUB_HERO.z, DUB_CROC.x, DUB_CROC.z);
    st.yaw = heroYaw;
    st.speedFactor = 0;
    st.bobPhase = 0;
    st.sandLoaded = false;
    st.digT = -1;
    st.throwT = -1;
    st.cheer = 0;
    // «Готовь лопату»: пока крокодил трясёт башкой на замахе, герой вскидывает лопату,
    // к началу рывка стойка гаснет, чтобы не перекрывать уворот (в игре её нет)
    st.ready = smooth(local, 0.1, 0.55) * (1 - smooth(local, this.dubLungeAt - 0.3, this.dubLungeAt - 0.02));

    // Замах крокодила начинается на 0.3 с
    if (local >= DUB.windupAt && !this.dubSlowStarted) {
      this.dubSlowStarted = true;
      c.attackCooldown = 0;
      c.yaw = crocYaw(DUB_CROC.x, DUB_CROC.z, DUB_HERO.x, DUB_HERO.z);
      c.setState('windup');
      g.sound.play('hiss', { vol: 0.7, rate: 0.7, minGap: 0, pos: c });
    }

    // Слоу-мо только пока длится сам рывок: замах и промах идут в обычном темпе
    const slow = c.state === 'lunge' ? DUB.slow : 1;
    const cdt = dt * slow;

    // Крокодил живёт по своим правилам (бросок -> промах -> тяжёлое дыхание),
    // но после хлопка лопатой переходит в оглушение и почти замирает.
    // Игрок для его расчётов выключен: кусать в трейлере некого, цель всегда исходная точка героя.
    c.update(cdt * (this.dubBonked ? 0.12 : 1), { playerPos: DUB_HERO, playerActive: false });
    // Белая вспышка от хлопка должна погаснуть за доли секунды, а не тянуться вместе с замедлением
    if (this.dubBonked) c.flash = Math.max(0, c.flash - dt * 5.9);
    if (c.state === 'lunge' && !this._cued.has('lunge')) {
      this._cued.add('lunge');
      g.sound.play('snap', { vol: 0.8, rate: 0.62, minGap: 0, pos: c });
      g.sound.play('swing', { vol: 0.4, rate: 0.5, minGap: 0, pos: c });
    }

    // Шаг в сторону как в игре (QTE-уворот): модель за 0.22 с скользит в новую точку
    // по easeOutCubic, а кувырок-уворот играет qteDodgeT 0..QTE_DODGE_T (0.56 с)
    const dodgeAt = this.dubDodgeAt;
    const dtD = local - dodgeAt;
    const dodgeK = dtD <= 0 ? 0 : easeOutCubic(clamp(dtD / 0.22, 0, 1));
    if (local >= dodgeAt && !this.dubDodged) {
      this.dubDodged = true;
      g.sound.play('dodge', { vol: 0.5, rate: 0.62, minGap: 0, pos: st });
    }
    const rx = Math.cos(heroYaw);
    const rz = -Math.sin(heroYaw);
    const heroX = DUB_HERO.x + rx * DUB_STEP;
    const heroZ = DUB_HERO.z + rz * DUB_STEP;
    st.x = DUB_HERO.x + rx * DUB_STEP * dodgeK;
    st.z = DUB_HERO.z + rz * DUB_STEP * dodgeK;
    st.dodgeT = 0;
    st.dodgeSide = 1;
    st.qteDodgeDir = 1;
    st.qteDodgeT = dtD >= 0 && dtD < QTE_DODGE_T ? dtD : -1;
    // После уворота герой разворачивается к промахнувшемуся крокодилу
    if (this.dubDodged) {
      const look = yawTo(st.x, st.z, c.x, c.z);
      st.yaw += (look - st.yaw) * (1 - Math.exp(-dt * 4));
    }

    // Хлопок лопатой: замах на 3.2 с, контакт на 3.44 с.
    // Как в игре (qteCounter): доворот к пасти qteAim (замирает на контакте),
    // замах живёт и на удержании кадра, пока сцена не сменится
    const contactAt = DUB.swingAt + HIT_T;
    if (local >= dodgeAt && local < contactAt) {
      const aimTarget = clamp(
        wrapAngle(Math.atan2(-(c.x - heroX), -(c.z - heroZ)) - st.yaw),
        -0.85,
        0.85,
      );
      st.qteAim += (aimTarget - st.qteAim) * (1 - Math.exp(-dt * 16));
      if (Math.abs(st.qteAim - aimTarget) < 0.001) st.qteAim = aimTarget;
    }
    if (local >= DUB.swingAt && !this.dubSwung) {
      this.dubSwung = true;
      g.sound.play('swing', { vol: 0.6, rate: 0.6, minGap: 0, pos: st });
    }
    const sw = local - DUB.swingAt;
    st.swingT = this.dubSwung && sw >= 0 ? sw : -1;
    st.qteCounter = st.swingT >= 0;

    if (this.dubSwung && !this.dubBonked && local >= DUB.swingAt + HIT_T) {
      this.dubBonked = true;
      const core = c.getCoreWorld(_v);
      const dx = c.x - st.x;
      const dz = c.z - st.z;
      const dl = Math.hypot(dx, dz) || 1;
      c.takeShovelHit(dx / dl, dz / dl, { crit: true });
      g.fx.bonkBurst(core, g.camera.position);
      g.fx.ring(core, 0xffe066, 2.3, 0.34);
      g.fx.ring(core, 0xfff3b0, 1.4, 0.26);
      g.sound.play('bonk', { vol: 1, rate: 0.76, minGap: 0, pos: core });
      this._kick(0.9);
      this.flash = 0.36;
    }

    this._updateAvatar(dt, this.time);
    g.avatar.group.updateMatrixWorld(true);
  }

  // ---------- Кадр 4: крокодил уходит в бассейн ----------

  _updatePool(dt, t) {
    const g = this.game;
    const st = this.avatarState;
    const c = this.crocC;
    const local = t - T.pool; // 0..4.8
    const dx = ARENA.pool.x - POOL_HERO.x;
    const dz = ARENA.pool.z - POOL_HERO.z;
    const dl = Math.hypot(dx, dz) || 1;
    const fx = dx / dl;
    const fz = dz / dl;

    // Герой решительно наступает на крокодила с лопатой наготове, гонит его к воде
    const adv = smooth(local, 0.05, 2.15) * 2.3;
    st.x = POOL_HERO.x + fx * adv;
    st.z = POOL_HERO.z + fz * adv;
    st.crouch = 0;
    st.sandLoaded = false;
    st.swingT = -1;
    st.throwT = -1;
    st.digT = -1;
    st.dodgeT = 0;
    // Как в игре: фаза шага от пройденного пути, speedFactor следует за скоростью
    const u = clamp((local - 0.05) / 2.1, 0, 1);
    const scriptSpeed = (2.3 * 6 * u * (1 - u)) / 2.1;
    st.speedFactor +=
      (clamp(scriptSpeed / 4.6, 0, 1) - st.speedFactor) * (1 - Math.exp(-dt * 10));
    this._poolPhase = adv * 2.15;
    st.bobPhase = this._poolPhase;
    this._footSound(st.bobPhase, st.speedFactor > 0.12);
    st.ready = 0.55 * smooth(local, 0.05, 0.4) * (1 - smooth(local, 2.1, 2.5));
    // Крокодил уже в воде: герой вскидывает лопату и ликует, повернувшись к камере
    const cheerK = smooth(local, 2.6, 3.25);
    st.cheer = cheerK;

    const poolYaw = yawTo(st.x, st.z, ARENA.pool.x, ARENA.pool.z);
    const crocYawLook = yawTo(st.x, st.z, c ? c.x : ARENA.pool.x, c ? c.z : ARENA.pool.z);
    const baseYaw = poolYaw + (crocYawLook - poolYaw) * 0.35 * (1 - cheerK);
    // Поворот вправо (к камере) уменьшает yaw: герой идёт вперёд, а на победе разворачивается
    const targetYaw = baseYaw - 0.85 * cheerK;
    st.yaw += (targetYaw - st.yaw) * (1 - Math.exp(-dt * 5));

    this._updateCrocs(dt, null, false);
    this._updateAvatar(dt, this.time);
    g.avatar.group.updateMatrixWorld(true);

    if (c && c.state === 'swim' && !this.poolSplash) {
      this.poolSplash = true;
      this.poolSplashT = t;
      const pos = new THREE.Vector3(c.x, 0.06, c.z);
      g.fx.splash(pos, 70);
      g.fx.ring(new THREE.Vector3(c.x, 0.35, c.z), 0xbffcf4, 2.6, 0.5);
      g.fx.ring(new THREE.Vector3(c.x, 0.35, c.z), 0xffffff, 1.6, 0.38);
      g.sound.play('splash', { vol: 0.95, rate: 0.95, minGap: 0, pos });
      g.sound.play('grunt', { vol: 0.55, rate: 1.25, minGap: 0, pos });
      this._kick(0.5);
    }
  }

  // Камера финальной карточки: сцена под ней доживает победный кадр
  _posePool(k) {
    const cam = this.game.camera;
    const e = ease(k);
    const w = this.wide;
    _camFrom.set(POOL_HERO.x + 2.5 + 1.0 * w, 1.85 + 0.35 * w, POOL_HERO.z + 3.7 + 2.0 * w);
    _camTo.set(POOL_HERO.x + 0.5 + 0.6 * w, 3.0 + 0.4 * w, POOL_HERO.z + 2.5 + 2.2 * w);
    _lookFrom.set(-0.6, 0.55, -3.2);
    _lookTo.set(-0.2, 0.35, -5.6);
    cam.position.lerpVectors(_camFrom, _camTo, e);
    _look.lerpVectors(_lookFrom, _lookTo, e);
    cam.lookAt(_look);
    cam.rotation.z = Math.sin(this.time * 0.5) * 0.006;
  }

  // ---------- Диктор ----------

  /**
   * Озвучка реплики диктора. Реплики идут строго по очереди через заранее озвученные
   * файлы: новая строка не обрывает предыдущую, а встаёт в очередь и звучит после неё.
   * Если файла нет, работает браузерный синтезатор, тоже без наложения.
   */
  _speak(text, key = '') {
    if (!text) return;
    const snd = this.game.sound;
    if (snd && snd.muted) return;
    if (!this._vQueue) this._vQueue = [];
    this._vQueue.push({ text, key });
    // Если после прошлой реплики держится короткая пауза, очередь подхватит update()
    if ((this.time || 0) >= (this._vNext || 0)) this._drainVoice();
  }

  /** Реплика браузерным синтезатором: запасной вариант, если готового файла нет. */
  _speakSynth(item, done) {
    try {
      const synth = window.speechSynthesis;
      const Utter = window.SpeechSynthesisUtterance;
      if (!synth || !Utter) {
        done();
        return;
      }
      synth.cancel();
      const u = new Utter(item.text);
      const speech = speechLang();
      u.lang = speech;
      u.rate = 1.08;
      u.pitch = 0.82;
      u.volume = 1;
      u.onend = done;
      u.onerror = done;
      const voices = synth.getVoices ? synth.getVoices() : [];
      const pre = speech.slice(0, 2);
      const own = new RegExp('^' + pre, 'i');
      // Голос выбранного языка, по возможности мужской; для белорусского запасной русский
      const male = /dmitr|pavel|yuri|male|brian|guy|andrew|christopher|eric|roger|steffan|oliver/i;
      const pick = (list) => list.find((v) => male.test(v.name)) || list[0] || null;
      const ownVoices = voices.filter((v) => own.test(v.lang));
      const ru =
        pick(ownVoices.filter((v) => /google|yandex|dmitr|pavel/i.test(v.name))) ||
        pick(ownVoices) ||
        (pre === 'be' ? pick(voices.filter((v) => /^ru/i.test(v.lang))) : null);
      if (ru) u.voice = ru;
      this._voice = u;
      synth.speak(u);
    } catch {
      done();
    }
  }

  _drainVoice() {
    if (this._vBusy) return;
    const q = this._vQueue;
    if (!q || !q.length) return;
    const snd = this.game.sound;
    if (snd && snd.muted) {
      q.length = 0;
      return;
    }
    const item = q.shift();
    this._vBusy = true;
    this._vToken = (this._vToken || 0) + 1;
    const token = this._vToken;
    const done = () => {
      if (token !== this._vToken) return;
      this._vBusy = false;
      this._voice = null;
      // Следующая реплика стартует после короткой естественной паузы
      this._vNext = (this.time || 0) + 0.1;
    };
    const tryWebAudio = () => {
      if (token !== this._vToken) return 0;
      const s = this.game && this.game.sound;
      if (!s || s.muted) return -1;
      if (!item.key || typeof s.playVoice !== 'function') return 0;
      return s.playVoice(item.key, { vol: 1, rate: 1.03, onended: done });
    };
    let played = tryWebAudio();
    if (played > 0) return;
    if (played < 0) {
      done();
      return;
    }
    if (item.key && snd && typeof snd.voiceReady === 'function') {
      // Файл ещё декодируется: даём ему короткий шанс, чтобы не дублировать реплику синтезатором
      let settled = false;
      const fallback = () => {
        if (settled) return;
        settled = true;
        if (token !== this._vToken) return;
        this._speakSynth(item, done);
      };
      const timer = setTimeout(fallback, 1800);
      snd.voiceReady(item.key).then(
        () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (token !== this._vToken) return;
          const again = tryWebAudio();
          if (again > 0) return;
          if (again < 0) {
            done();
            return;
          }
          this._speakSynth(item, done);
        },
        () => {},
      );
      return;
    }
    this._speakSynth(item, done);
  }

  _shutUp() {
    this._vQueue = [];
    this._vToken = (this._vToken || 0) + 1;
    this._vBusy = false;
    this._vNext = 0;
    const snd = this.game && this.game.sound;
    if (snd && typeof snd.stopVoice === 'function') snd.stopVoice();
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch {
      /* синтезатор недоступен */
    }
    this._voice = null;
  }

  // ---------- Вспышки и тряска ----------

  _kick(amount) {
    this.shake = Math.max(this.shake || 0, amount);
  }

  _setFade(v) {
    if (this.fadeEl) this.fadeEl.style.opacity = String(clamp(v, 0, 1));
  }

  _setFlashFade(dt) {
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 4.5);
    }
    if (this.flashEl) this.flashEl.style.opacity = String(clamp(this.flash * 0.9, 0, 1));
  }
}
