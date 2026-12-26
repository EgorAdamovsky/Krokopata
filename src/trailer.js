import * as THREE from 'three';
import { ARENA, SHOVEL, SAND, clamp, lerp } from './config.js';
import { TEXTS } from './texts.js';

// Трейлер-инструктаж на движке: динамичный ролик с диктором и субтитрами.
// Все сцены разыгрываются на настоящем вольере: модель тиктокера, крокодилы,
// вода, лопата и звуки те же, что и в игре. Камера, свет и монтаж здесь свои.

const SAND_TRAVEL = SAND.travel;
const HIT_T = SHOVEL.hitTime;

const ease = (t) => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const smooth = (t, a, b) => ease((t - a) / (b - a));
// Модель героя смотрит вдоль (-sin, -cos), а крокодилы вдоль (sin, cos): углы считаются по-разному
const yawTo = (fx, fz, tx, tz) => Math.atan2(-(tx - fx), -(tz - fz));
const crocYaw = (fx, fz, tx, tz) => Math.atan2(tx - fx, tz - fz);

// Сценарий: времена в секундах от начала трейлера
const T = {
  cardIn: 0.08,
  cardOut: 1.12,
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

// Внутренние тайминги сцены с броском (секунды от начала сцены)
const DUB = {
  windupAt: 0.5,
  slow: 0.34,
  dodgeAt: 3.5,
  swingAt: 4.02,
  fadeIn: 5.6,
  fadeOut: 0.4,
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
    this.sandHitT = -1;
    this.poolSplashT = -1;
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
      sandLoaded: false,
      poopLoaded: false,
      digT: -1,
      dodgeT: 0,
      dodgeSide: 1,
      lift: 0,
      climb: -1,
      dead: false,
      deathT: 0,
      deathSide: 1,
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
    this.avatarState.sandLoaded = false;
    this.avatarState.digT = -1;
    this.avatarState.speedFactor = 0;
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
    this.nextWrap?.classList.toggle('hidden', !this.active || this.ended);
    if (this.progressBar) this.progressBar.style.width = `${Math.round(((cur + 1) / total) * 100)}%`;
    const last = cur >= total - 1;
    const key = last ? 'end' : 'next';
    if (this.nextLabel && this._nextLabelKey !== key) {
      this._nextLabelKey = key;
      this.nextLabel.textContent = last
        ? TEXTS.trailer.nextEnd || 'Финал'
        : TEXTS.trailer.next || 'Дальше';
    }
    this.root?.classList.toggle('is-ready', !!this.waiting && !this.ended);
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
    this._cueKey = `${cue.from}|${cue.line}`;
    if (this._scene !== step.scene) {
      this._enterScene(step.scene);
      this._scene = step.scene;
    }
    // Новая реплика звучит только после нажатия: прошлая озвучка обрывается
    this._shutUp();
    this._setLower(cue.tag || '', cue.line || '');
    this._speak(cue.line || '', `trailer-${step.idx}`);
    // Каждая реплика это отдельная монтажная склейка: наезд, наклон кадра, кик и вспышка
    this._zoomKick = 1;
    this._tilt = (i % 2 === 0 ? 1 : -1) * 0.055;
    if (i > 0) {
      this._kick(0.46);
      this.flash = Math.max(this.flash || 0, 0.32);
      g.sound.uiClick({ big: true, vol: 0.24 });
    } else {
      this._kick(0.16);
    }
    this._setNextUi();
  }

  /** Следующая реплика по кнопке (или клику). На последней открывает финальную карточку. */
  next() {
    if (!this.active || this.ended) return;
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
    this.t = T.end;
    this._endT = 0;
    this._stepFx = 0;
    this._setCard(null);
    this._setLower('', '');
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
    const fov = 50 + 12 * this.wide + (this.flash || 0) * 9 - this._zoomKick * 7;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  /**
   * Кинематографические врезки крупным планом: зубы, песок в пасти, хлопок по морде, всплеск.
   * Вызывается после сценовой камеры и перекрывает её на своём окне.
   */
  _applyInserts(t, dt) {
    let key = '';
    let at = -1;
    if (this.stepScene === 'walk' && t >= 4.2 && t < 5.9 && this.crocA) {
      key = 'teeth';
      at = smooth(t, 4.2, 4.45);
    } else if (this.stepScene === 'sand' && this.sandHitT >= 0 && t >= this.sandHitT && t < this.sandHitT + 0.8 && this.crocA) {
      key = 'sand';
      at = smooth(t, this.sandHitT, this.sandHitT + 0.18);
    } else if (this.stepScene === 'dodge' && t >= T.dodge + DUB.swingAt + HIT_T && t < T.dodge + DUB.swingAt + HIT_T + 0.85 && this.crocB) {
      key = 'bonk';
      at = smooth(t, T.dodge + DUB.swingAt + HIT_T, T.dodge + DUB.swingAt + HIT_T + 0.16);
    } else if (this.stepScene === 'pool' && this.poolSplashT >= 0 && t >= this.poolSplashT && t < this.poolSplashT + 0.9 && this.crocC) {
      key = 'splash';
      at = smooth(t, this.poolSplashT, this.poolSplashT + 0.16);
    }
    if (!key) {
      this._insertActive = '';
      return;
    }
    const cam = this.game.camera;
    if (this._insertActive !== key) {
      // Врезка входит отдельным ударом: щелчок, кик и короткая вспышка
      this._insertActive = key;
      this._kick(0.5);
      this.flash = Math.max(this.flash || 0, 0.2);
      this.game.sound.uiClick({ big: true, vol: 0.16 });
    }
    const w = this.wide;
    if (key === 'teeth') {
      // Раскрытая пасть крокодила A: тесный план со стороны героя
      const m = this.crocA.getMouthWorld(_v);
      const k = clamp((t - 4.2) / 1.7, 0, 1);
      _camFrom.set(m.x + 1.35 + 0.5 * w, m.y + 0.55, m.z + 1.9 + 0.5 * w);
      _camTo.set(m.x + 0.85 + 0.3 * w, m.y + 0.32, m.z + 1.45 + 0.4 * w);
      cam.position.lerpVectors(_camFrom, _camTo, ease(k));
      _look.set(m.x, m.y, m.z);
    } else if (key === 'sand') {
      // Песок в пасти: крупный план морды, осыпанной песком
      const c = this.crocA;
      const m = c.getMouthWorld(_v);
      const k = clamp((t - this.sandHitT) / 0.8, 0, 1);
      _camFrom.set(m.x + 1.15 + 0.4 * w, m.y + 0.5, m.z + 1.55 + 0.4 * w);
      _camTo.set(m.x + 2.3 + 0.7 * w, m.y + 0.95, m.z + 2.6 + 0.8 * w);
      cam.position.lerpVectors(_camFrom, _camTo, easeOut(k));
      _look.set(m.x, m.y - 0.05, m.z);
    } else if (key === 'bonk') {
      // Хлопок лопатой: врезка на оглушённую морду крокодила B
      const c = this.crocB;
      const core = c.getCoreWorld(_v);
      const ax = DUB_CROC.x - DUB_HERO.x;
      const az = DUB_CROC.z - DUB_HERO.z;
      const al = Math.hypot(ax, az) || 1;
      const fx = ax / al;
      const fz = az / al;
      const rx = -fz;
      const rz = fx;
      const k = clamp((t - (T.dodge + DUB.swingAt + HIT_T)) / 0.85, 0, 1);
      const dist = lerp(2.1, 2.9, easeOut(k)) + 0.5 * w;
      _camFrom.set(core.x + rx * dist - fx * 0.9, 1.28 + 0.15 * w, core.z + rz * dist - fz * 0.9);
      cam.position.copy(_camFrom);
      _look.set(core.x, core.y + 0.05, core.z);
    } else if (key === 'splash') {
      // Всплеск в бассейне: низкая точка у самой воды
      const c = this.crocC;
      const k = clamp((t - this.poolSplashT) / 0.9, 0, 1);
      _camFrom.set(c.x + 2.0 + 0.8 * w, 0.62, c.z + 2.6 + 0.8 * w);
      _camTo.set(c.x + 1.3 + 0.5 * w, 1.05 + 0.2 * w, c.z + 2.0 + 0.6 * w);
      cam.position.lerpVectors(_camFrom, _camTo, easeOut(k));
      _look.set(c.x, 0.3, c.z);
    }
    cam.lookAt(_look);
    if (at > 0) cam.rotation.z += 0.045 * (key === 'bonk' ? -1 : 1);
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

    // Внутри шага сцена идёт от from до to, затем замирает в живой паузе и ждёт кнопку.
    // Следующая реплика и следующая склейка не начнутся, пока зритель не нажмёт «Дальше»
    this._stepFx += dt;
    if (!this.waiting) {
      this.stepT += dt;
      this.t = Math.min(this.stepTo, this.stepFrom + this.stepT);
      if (this.t >= this.stepTo - 0.001) {
        this.t = Math.max(this.stepFrom, this.stepTo - 0.001);
        this.waiting = true;
        this.root?.classList.add('is-ready');
      }
    }
    const t = this.t;
    this._applyFov(dt);

    // Короткое затемнение в начале каждого шага, дальше кадр открыт
    const fade = this._stepFx < CARD_FADE ? 1 - smooth(this._stepFx, 0, CARD_FADE) : 0;

    // Карточка-заставка
    if (scene === 'card') {
      const inK = smooth(t, T.cardIn, T.cardIn + 0.35);
      const outK = 1 - smooth(t, T.cardOut, T.cardOut + 0.35);
      this.card.style.opacity = String(Math.min(inK, Math.max(outK, this.waiting ? 1 : 0)));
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

    // Врезки крупным планом поверх сценовой камеры
    this._applyInserts(t, dt);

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
    // Короткий щелчок на склейке: монтаж звучит собраннее. Плюс вспышка и кик камеры на переходе
    if (scene !== 'card') {
      this.game.sound.uiClick({ big: true, vol: 0.24 });
      this.flash = Math.max(this.flash || 0, 0.42);
      this._kick(0.38);
    }
    if (scene === 'sand') {
      st.x = WALK_TO.x;
      st.z = WALK_TO.z;
      st.yaw = yawTo(WALK_TO.x, WALK_TO.z, SAND_CROC.x, SAND_CROC.z);
      st.speedFactor = 0;
      st.digT = -1;
      st.sandLoaded = false;
      st.swingT = -1;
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
      st.speedFactor = 0;
      st.swingT = -1;
      st.sandLoaded = false;
      st.digT = -1;
      st.dodgeT = 0;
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
      }
    }
    if (scene === 'pool') {
      st.x = POOL_HERO.x;
      st.z = POOL_HERO.z;
      st.yaw = yawTo(POOL_HERO.x, POOL_HERO.z, ARENA.pool.x, ARENA.pool.z) + 0.1;
      st.speedFactor = 0;
      st.swingT = -1;
      st.sandLoaded = false;
      st.digT = -1;
      st.dodgeT = 0;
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
    // Скорость по расстоянию за кадр: к концу пути герой останавливается
    const moving = 1 - smooth(k, 0.84, 0.97);
    st.speedFactor = 0.86 * moving * (k < 0.03 ? smooth(k, 0, 0.03) : 1);
    st.bobPhase = 0.6 + wk * flen * 3.3 * Math.PI * 0.5;
    st.sandLoaded = false;
    st.digT = -1;
    st.swingT = -1;
    st.dodgeT = 0;

    this._updateCrocs(dt, null, false);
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
    const cam = g.camera;
    const c = this.crocA;
    const local = t - T.sand; // 0..5.6
    const digStart = 0.9;
    const digEnd = 2.5;
    const throwAt = 2.75;
    const hitAt = throwAt + SAND_TRAVEL;

    st.x = WALK_TO.x;
    st.z = WALK_TO.z;
    st.yaw = yawTo(WALK_TO.x, WALK_TO.z, SAND_CROC.x, SAND_CROC.z);
    st.speedFactor = 0;
    st.bobPhase = 0;

    // Крокодил A нежится с раскрытой пастью, пока не получит песок
    if (!this.sandCrocHit) {
      c.baskOpen = true;
      c.baskTimer = 999;
      c.mouthTarget = 0.56;
      c.yaw = crocYaw(c.x, c.z, st.x, st.z) + 0.16;
    }

    // Герой копает, набирает песок и швыряет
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
    if (local >= digEnd && local < throwAt) {
      st.sandLoaded = true;
    }
    if (local >= throwAt) {
      st.sandLoaded = false;
    }
    // Замах для броска: на середине дуги лопата оказывается впереди, и с неё срывается песок
    const swingStart = throwAt - 0.2;
    const sw = local - swingStart;
    st.swingT = sw >= 0 && sw < SHOVEL.duration ? sw : -1;

    this._updateCrocs(dt, null, false);
    this._updateAvatar(dt, this.time);
    g.avatar.group.updateMatrixWorld(true);

    // Момент броска: струя песка от штыка в пасть
    if (local >= throwAt && !this._cued.has('throw')) {
      this._cued.add('throw');
      const from = this._shovelTip();
      const to = c.getMouthWorld(_v);
      g.fx.sandStream(from, to, SAND_TRAVEL, 30);
      g.sound.play('sandThrow', { vol: 0.9, rate: 1, minGap: 0 });
    }
    if (local >= hitAt && !this.sandCrocHit) {
      this.sandCrocHit = true;
      this.sandHitT = t;
      const mouth = c.getMouthWorld(_v);
      g.fx.sandBurst(mouth, { count: 26, power: 3.2 });
      g.fx.ring(mouth, 0xffe066, 1.5, 0.32);
      g.sound.play('sandHit', { vol: 1, rate: 1, minGap: 0 });
      g.sound.play('grunt', { vol: 0.7, rate: 1.15, minGap: 0 });
      c.sandInMouth();
    }

    // Всплеск, когда обсыпанный песком крокодил ныряет в бассейн
    if (this.sandCrocHit && !this.sandSplash && c.state === 'swim') {
      this.sandSplash = true;
      const pos = new THREE.Vector3(c.x, 0.06, c.z);
      g.fx.splash(pos, 46);
      g.fx.ring(new THREE.Vector3(c.x, 0.35, c.z), 0xbffcf4, 2.0, 0.4);
      g.sound.play('splash', { vol: 0.75, rate: 1.05, minGap: 0 });
      this._kick(0.35);
    }

    // Камера: из-за плеча героя на пасть крокодила, затем медленно наезжает
    const pushIn = ease(local / 5.6);
    const toCrocX = SAND_CROC.x - WALK_TO.x;
    const toCrocZ = SAND_CROC.z - WALK_TO.z;
    const d = Math.hypot(toCrocX, toCrocZ);
    const fx = toCrocX / d;
    const fz = toCrocZ / d;
    const rx = -fz;
    const rz = fx;
    const w = this.wide;
    const back = lerp(2.7, 2.2, pushIn) * (1 + 0.22 * w);
    const side = lerp(1.7, 1.35, pushIn) * (1 + 0.18 * w);
    _camFrom.set(st.x - fx * back + rx * side, lerp(1.72, 1.5, pushIn) + 0.1 * w, st.z - fz * back + rz * side);
    _look.lerpVectors(
      _v.set(st.x + fx * 2.2, 0.9, st.z + fz * 2.2),
      _v2.set(SAND_CROC.x, 0.62, SAND_CROC.z),
      Math.min(1, 0.55 + 0.35 * pushIn + 0.12 * w),
    );
    // После попадания камера отъезжает вправо-вверх и провожает крокодила до бассейна
    const fleeK = smooth(local, hitAt + 0.1, hitAt + 0.95);
    if (fleeK > 0) {
      _camTo.set(st.x + 4.5 + 1.2 * w, 2.95 + 0.4 * w, st.z + 3.0 + 2.0 * w);
      _lookTo.set(c.x * 0.72 + ARENA.pool.x * 0.28, c.state === 'swim' ? 0.3 : 0.42, c.z * 0.72 + ARENA.pool.z * 0.28);
      _camFrom.lerp(_camTo, fleeK);
      _look.lerp(_lookTo, fleeK);
    }
    cam.position.copy(_camFrom);
    cam.lookAt(_look);
    cam.rotation.z = Math.sin(t * 0.7) * 0.007;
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
    const cam = g.camera;
    const c = this.crocB;
    if (!c) return;
    const local = t - T.dodge;

    // Герой стоит лицом к крокодилу, в момент броска делает шаг вправо и бьёт
    const heroYaw = yawTo(DUB_HERO.x, DUB_HERO.z, DUB_CROC.x, DUB_CROC.z);
    st.yaw = heroYaw;
    st.speedFactor = 0;
    st.bobPhase = 0;
    st.sandLoaded = false;
    st.digT = -1;

    // Замах крокодила начинается на 0.5 с; с этого момента всё идёт в слоу-мо
    if (local >= DUB.windupAt && !this.dubSlowStarted) {
      this.dubSlowStarted = true;
      c.attackCooldown = 0;
      c.yaw = crocYaw(DUB_CROC.x, DUB_CROC.z, DUB_HERO.x, DUB_HERO.z);
      c.setState('windup');
      g.sound.play('hiss', { vol: 0.7, rate: 0.7, minGap: 0 });
    }

    const slow = this.dubSlowStarted ? DUB.slow : 1;
    const cdt = dt * slow;

    // Крокодил живёт по своим правилам (бросок → промах → тяжёлое дыхание),
    // но после хлопка лопатой переходит в оглушение и почти замирает.
    // Игрок для его расчётов выключен: кусать в трейлере некого, цель всегда исходная точка героя.
    c.update(cdt * (this.dubBonked ? 0.12 : 1), { playerPos: DUB_HERO, playerActive: false });
    // Белая вспышка от хлопка должна погаснуть за доли секунды, а не тянуться вместе с замедлением
    if (this.dubBonked) c.flash = Math.max(0, c.flash - dt * 5.9);
    if (c.state === 'lunge' && !this._cued.has('lunge')) {
      this._cued.add('lunge');
      g.sound.play('snap', { vol: 0.8, rate: 0.62, minGap: 0 });
      g.sound.play('swing', { vol: 0.4, rate: 0.5, minGap: 0 });
    }

    // Шаг в сторону: с 3.5 с герой уходит с линии броска
    const dodgeK = smooth(local, DUB.dodgeAt, DUB.dodgeAt + 0.35);
    if (local >= DUB.dodgeAt && !this.dubDodged) {
      this.dubDodged = true;
      g.sound.play('dodge', { vol: 0.5, rate: 0.62, minGap: 0 });
    }
    const rx = Math.cos(heroYaw);
    const rz = -Math.sin(heroYaw);
    st.x = DUB_HERO.x + rx * DUB_STEP * dodgeK;
    st.z = DUB_HERO.z + rz * DUB_STEP * dodgeK;
    st.dodgeT = local >= DUB.dodgeAt && local < DUB.dodgeAt + 0.36 ? 0.22 * (1 - (local - DUB.dodgeAt) / 0.36) : 0;
    st.dodgeSide = 1;

    // Хлопок лопатой: замах на 4.02 с, контакт на 4.26 с
    if (local >= DUB.swingAt && !this.dubSwung) {
      this.dubSwung = true;
      g.sound.play('swing', { vol: 0.6, rate: 0.6, minGap: 0 });
    }
    const sw = local - DUB.swingAt;
    st.swingT = this.dubSwung && sw >= 0 && sw < SHOVEL.duration ? sw : -1;

    if (this.dubSwung && !this.dubBonked && local >= DUB.swingAt + HIT_T) {
      this.dubBonked = true;
      const core = c.getCoreWorld(_v);
      const dx = c.x - st.x;
      const dz = c.z - st.z;
      const dl = Math.hypot(dx, dz) || 1;
      c.takeShovelHit(dx / dl, dz / dl, { crit: true });
      g.fx.bonkBurst(core, cam.position);
      g.fx.ring(core, 0xffe066, 2.3, 0.34);
      g.fx.ring(core, 0xfff3b0, 1.4, 0.26);
      g.sound.play('bonk', { vol: 1, rate: 0.76, minGap: 0 });
      this._kick(0.9);
      this.flash = 0.55;
    }

    this._updateAvatar(dt, this.time);
    g.avatar.group.updateMatrixWorld(true);

    // Камера: боковой план со средней дистанцией, на слоу-мо плавно подъезжает ближе
    const midX = (DUB_HERO.x + rx * DUB_STEP * dodgeK + c.x) * 0.5;
    const midZ = (DUB_HERO.z + rz * DUB_STEP * dodgeK + c.z) * 0.5;
    const ax = DUB_CROC.x - DUB_HERO.x;
    const az = DUB_CROC.z - DUB_HERO.z;
    const al = Math.hypot(ax, az) || 1;
    const px = -az / al;
    const pz = ax / al;
    const sideK = local < DUB.windupAt ? 0 : smooth(local, DUB.windupAt, DUB.swingAt + 0.3);
    // Боковая точка, с которой крокодил и герой видны в профиль
    const dist = lerp(5.4, 4.35, sideK) * (1 + 0.3 * this.wide);
    const height = lerp(1.65, 1.42, sideK) + 0.12 * this.wide;
    const shift = lerp(0.0, 0.55, sideK);
    cam.position.set(midX + px * dist + (ax / al) * shift, height, midZ + pz * dist + (az / al) * shift);
    _look.set(midX - (ax / al) * lerp(0.1, 0.35, sideK), lerp(0.85, 0.78, sideK), midZ - (az / al) * lerp(0.1, 0.35, sideK));
    cam.lookAt(_look);
    cam.rotation.z = Math.sin(this.time * 0.6) * 0.008;
  }

  _heroXAt(local) {
    const heroYaw = yawTo(DUB_HERO.x, DUB_HERO.z, DUB_CROC.x, DUB_CROC.z);
    return DUB_HERO.x + Math.cos(heroYaw) * DUB_STEP * smooth(local, DUB.dodgeAt, DUB.dodgeAt + 0.35);
  }

  _heroZAt(local) {
    const heroYaw = yawTo(DUB_HERO.x, DUB_HERO.z, DUB_CROC.x, DUB_CROC.z);
    return DUB_HERO.z - Math.sin(heroYaw) * DUB_STEP * smooth(local, DUB.dodgeAt, DUB.dodgeAt + 0.35);
  }

  // ---------- Кадр 4: крокодил уходит в бассейн ----------

  _updatePool(dt, t) {
    const g = this.game;
    const st = this.avatarState;
    const cam = g.camera;
    const c = this.crocC;
    const local = t - T.pool;

    st.speedFactor = 0;
    st.swingT = -1;
    st.dodgeT = 0;
    st.bobPhase = 0;
    // Герой провожает крокодила взглядом
    const lookYaw = yawTo(POOL_HERO.x, POOL_HERO.z, c ? c.x : ARENA.pool.x, c ? c.z : ARENA.pool.z);
    st.yaw += (lookYaw - st.yaw) * (1 - Math.exp(-dt * 2.2));

    this._updateCrocs(dt, null, false);
    this._updateAvatar(dt, this.time);

    if (c && c.state === 'swim' && !this.poolSplash) {
      this.poolSplash = true;
      this.poolSplashT = t;
      const pos = new THREE.Vector3(c.x, 0.06, c.z);
      g.fx.splash(pos, 70);
      g.fx.ring(new THREE.Vector3(c.x, 0.35, c.z), 0xbffcf4, 2.6, 0.5);
      g.fx.ring(new THREE.Vector3(c.x, 0.35, c.z), 0xffffff, 1.6, 0.38);
      g.sound.play('splash', { vol: 0.95, rate: 0.95, minGap: 0 });
      g.sound.play('grunt', { vol: 0.55, rate: 1.25, minGap: 0 });
      this._kick(0.5);
    }

    const k = clamp(local / (T.end - T.pool), 0, 1);
    this._posePool(k);
  }

  _posePool(k) {
    const cam = this.game.camera;
    const st = this.avatarState;
    const e = ease(k);
    const w = this.wide;
    _camFrom.set(POOL_HERO.x + 2.5 + 1.0 * w, 1.85 + 0.35 * w, POOL_HERO.z + 3.7 + 2.0 * w);
    _camTo.set(POOL_HERO.x + 0.5 + 0.6 * w, 3.0 + 0.4 * w, POOL_HERO.z + 2.5 + 2.2 * w);
    _lookFrom.set(-0.6, 0.55, -3.2);
    _lookTo.set(-0.2, 0.35, -5.6);
    cam.position.lerpVectors(_camFrom, _camTo, e);
    _look.lerpVectors(_lookFrom, _lookTo, e);
    // Герой остаётся на переднем плане справа
    st.x = POOL_HERO.x;
    st.z = POOL_HERO.z;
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
      u.lang = 'ru-RU';
      u.rate = 1.08;
      u.pitch = 0.82;
      u.volume = 1;
      u.onend = done;
      u.onerror = done;
      const voices = synth.getVoices ? synth.getVoices() : [];
      const ru =
        voices.find((v) => /^ru/i.test(v.lang) && /google|yandex|milena|alena|dmitr|pavel/i.test(v.name)) ||
        voices.find((v) => /^ru/i.test(v.lang));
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
      const timer = setTimeout(fallback, 450);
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
