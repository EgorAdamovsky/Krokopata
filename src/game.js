import * as THREE from 'three';
import { Crocodile } from './crocodile.js';
import { PoopPile } from './poop.js';
import { DEATH, HIT_T, QTE_DODGE_T, QTE_SLIDE_T, KNOCK, KNOCK_AIR, KNOCK_HOPS, knockAt, OP_MIN_DIST } from './friend.js';
import { Trailer } from './trailer.js';
import { TEXTS, SHOVEL_ICO } from './texts.js';
import { speechLang, getLang } from './i18n.js';
import { operatorLinePlan } from './opRecorded.js';
import {
  ARENA,
  SHIFT_NAMES,
  isNightWeather,
  weatherForMode,
  NIGHT,
  POOP,
  SLOWMO,
  BOSS_RULES,
  CROC_NAMES,
  SPAWN_POINTS,
  CROC_PALETTE,
  SHOVEL,
  SAND,
  BONK_WORDS,
  CRIT_WORDS,
  SAND_WORDS,
  MISS_WORDS,
  WATER_WORDS,
  DODGE_WORDS,
  CHASE_WORDS,
  SNEAK_WORDS,
  SCOOP_WORDS,
  POOP_WORDS,
  COUNTER_WORDS,
  FLEE_WORDS,
  clamp,
  lerp,
  rand,
  pick,
  wrapAngle,
  easeInOut,
  easeOutCubic,
  formatScore,
  formatTime,
} from './config.js';

const EYE = ARENA.eyeHeight;
const POOL = ARENA.pool;
// Сколько секунд после старта смены крокодилы не бросаются на игрока: время осмотреться
const CROC_GRACE = 4.0;
const BEST_KEY = 'krokopata.best.v1';
const MODE_KEY = 'krokopata.mode.v1';
// Выбор камеры ролика: оператор со стороны или камера на лбу героя
const CLIP_CAM_KEY = 'krokopata.clipcam.v1';
const GAME_MODES = ['normal', 'eggs', 'selfie', 'sand', 'poop'];

// Единица измерения рекорда (просмотры) в нужной форме для числа
function bestUnitText(n) {
  const f = TEXTS.title.bestUnit;
  if (!f) return '';
  if (getLang() === 'en') return n === 1 ? f.one : f.many;
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return f.one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return f.few;
  return f.many;
}
// Дистанция, с которой можно начать селфи-съёмку у спящего крокодила
const SELFIE_RANGE = 3.7;
// Дальше этой дистанции проснувшийся крокодил в селфи-режиме успокаивается и снова засыпает
const SELFIE_CALM_DIST = 13.5;
// Сколько держим вид со стороны и позу после кадра, чтобы игрок увидел вспышку, оператора и снимок
const SELFIE_SHOT_HOLD = 0.9;
// Сколько секунд у модели героя идёт анимация вскапывания после одного зачёрпа (лопата/корпус)
const AVATAR_DIG_TIME = 0.42;
// Сколько секунд держать нужную позу, прежде чем кадр засчитается: герой успевает в неё встать
const SELFIE_HOLD = 0.6;
// Передышка после удачного кадра: соседние спящие не просыпаются от шагов, пока герой не отойдёт
const SELFIE_GRACE = 3.0;
// Яркость вспышки: в живой сцене (затухает за полсекунды) и на самом снимке
const SELFIE_FLASH_I = 28;
const SELFIE_FLASH_PHOTO_I = 30;
const SELFIE_FLASH_PHOTO_EXP = 1.35;
// Вступление первого ролика: тиктокер перелазит через южный забор вольера.
// Точки по оси Z: снаружи, у забора, приземление внутри, старт игрока.
const CLIMB = {
  // Герой лезет через пролёт между столбами: столб стоит ровно на x = 0,
  // соседний слева на x = -2.81, середина пролёта примерно посередине
  laneX: -1.4,
  outZ: 26.4,
  // Герой подбегает вплотную к забору, чтобы с первого шага достать рукой до верхней жерди
  wallZ: ARENA.fenceRadius + 0.42,
  landZ: ARENA.fenceRadius - 1.25,
  approachT: 0.9,
  climbT: 1.1,
  runT: 1.9,
  lift: 1.55,
  // Оператор лезет следом за героем через соседний пролёт справа (2.8 м, за столбом x=0),
  // чтобы снимать его перелаз с телефона в паре метров, а не карабкаться где-то в стороне
  opDelay: 0.34,
  opSideDX: 2.8,
  opStartDZ: 1.05,
  opLandDX: 2.8,
};
// Тексты чата, оператора и зрителей лежат в src/texts.js
const DEATH_LINES = TEXTS.death.operatorLines;
// Режим яиц: общая пауза между атаками крокодилов после каждого QTE
const EGG_ATTACK_GAP = 2.0;
// Слоу-мо отлёта после укуса: пока герой летит кубарем (и в смертельном укусе тоже),
// мир идёт медленнее, чтобы полёт и приземление успели прочитаться
const BITE_SLOW_SCALE = 0.42;
const BITE_SLOW_TIME = KNOCK_AIR / BITE_SLOW_SCALE + 0.08;
// Части тела, которые крокодилы отрывают и съедают по очереди (торс - последним).
// Часть летит в пасть 0.24 с, держится в челюстях HOLD и проглатывается за SWALLOW.
const DEATH_PARTS = ['armL', 'armR', 'legL', 'legR', 'head', 'torso'];
const PART_HOLD = 0.45;
const PART_SWALLOW = 0.3;
// Ускоренный цикл укусов у крокодилов, которые рвут тело: выпад-укус-восстановление
const FEED_WINDUP = 0.36;
const FEED_RECOVER = 0.24;
const FEED_COOLDOWN = 0.05;
const TT_VIEWERS = TEXTS.viewerNames;
const TT_USER_COLORS = TEXTS.viewerColors;
const TT_AUTO_CHAT = TEXTS.autoChat;
const OPERATOR = TEXTS.operator;
const HERO = TEXTS.hero;
const icoText = (s) => String(s ?? '').replace(/⛏️?/g, SHOVEL_ICO);
const escapeHtml = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

function shuffled(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const _csFrom = new THREE.Vector3();
const _csTo = new THREE.Vector3();
const _csLookFrom = new THREE.Vector3();
const _csLookTo = new THREE.Vector3();
// Камера QTE от третьего лица: позиция, цель и вспомогательные объекты для смешивания поворотов
const _qteCamPos = new THREE.Vector3();
const _qteCamLook = new THREE.Vector3();
const _qteCamPos2 = new THREE.Vector3();
const _qteCamLook2 = new THREE.Vector3();
const _qteObjA = new THREE.Object3D();
const _qteObjB = new THREE.Object3D();
// Точка на крокодиле, на которую наводится камера оператора
const _opAim = new THREE.Vector3();
// Пасть спящего крокодила для позы в селфи-режиме
const _selfieMouth = new THREE.Vector3();
const _selfieSpot = { x: 0, z: 0 };
// Позы селфи: дистанция у морды, бонус очков и наклон камеры для каждой.
// Дистанция у всех одна (0.74): относительно неё выставлены позы у морды и на спине крокодила,
// которые опираются на его анатомию (морда, череп, спина).
const SELFIE_POSE_COUNT = 11;
const SELFIE_STAND = [0.74, 0.74, 0.74, 0.74, 0.74, 0.74, 0.74, 0.74, 0.74, 0.74, 0.74];
const SELFIE_POSE_BONUS = [170, 150, 185, 110, 175, 200, 180, 140, 170, 195, 175];
// Позы, которые приоткрывают пасть спящего крокодила (как SELFIE_MOUTH в студии):
// 1 - голова в пасти, 5 - попа в пасти
const SELFIE_MOUTH = { 1: 0.88, 5: 0.55 };
// Камера для каждой позы: дистанция, высота и FOV (широкие позы снимаем дальше).
// lx - сдвиг точки взгляда вправо по герою (когда поза уезжает на крокодила)
const SELFIE_CAM = [
  { d: 3.9, y: 1.95, fov: 48, lx: 0.65 },
  { d: 2.95, y: 1.7, fov: 44 },
  { d: 4.4, y: 2.0, fov: 50, lx: 1.5 },
  { d: 3.1, y: 1.82, fov: 48 },
  { d: 4.0, y: 1.9, fov: 48, lx: 1.15 },
  { d: 3.1, y: 1.72, fov: 46, lx: 0.25 },
  { d: 4.2, y: 1.75, fov: 48, lx: 1.2 },
  { d: 3.05, y: 1.8, fov: 46 },
  { d: 4.3, y: 1.98, fov: 50, lx: 1.15 },
  { d: 3.3, y: 1.86, fov: 48 },
  { d: 3.15, y: 1.8, fov: 46, lx: 0.25 },
];
// Режим яиц: наведение лопатой на яйцо в гнезде, бросок в сумку оператора и место яйца на штыке
const EGG_AIM = { range: 3.3, yawTol: 0.44, pitchTol: 0.56 };
const EGG_THROW_RANGE = 8.8;
const EGG_THROW_COS = 0.85;
const EGG_FLIGHT_MIN = 0.34;
const EGG_FLIGHT_MAX = 0.72;
const _eggTarget = new THREE.Vector3();
const _eggAnchorPos = new THREE.Vector3();
const _eggAnchorQuat = new THREE.Quaternion();
const EGG_CARRY_X = 0.223;
const EGG_CARRY_Y = -0.143;
const EGG_CARRY_Z = -1.055;
// Баланс яйца: до этого наклона оно мягко скатывается к центру, дальше пружина слабеет
const EGG_CENTER = 0.28;
const EGG_EDGE = 0.65;
const EGG_DANGER = 0.58;
// Мышь качает яйцо только резкими рывками (быстрее EGG_MOUSE_RATE px/с): обычное
// прицеливание не мешает нести яйцо, а дёрганье камерой раскачивает и роняет.
const EGG_MOUSE_RATE = 900;
const EGG_KICK = 0.0018;

// Плавный переход 0..1 (smoothstep) для наклона яйца
function eggSmooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function clearKeys(keys) {
  keys.w = false;
  keys.a = false;
  keys.s = false;
  keys.d = false;
}

export class Game {
  constructor({ scene, camera, renderer, world, fx, viewmodel, sound, friend = null, avatar = null, recorder = null }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    // Вспышка фотокамеры на селфи: точечный свет у объектива, затухает вместе с белым кадром
    this.flashLight = new THREE.PointLight(0xfff6e0, 0, 26, 1.7);
    this.flashLight.visible = false;
    this.scene.add(this.flashLight);
    this.world = world;
    this.fx = fx;
    this.viewmodel = viewmodel;
    this.sound = sound;
    this.friend = friend;
    this.avatar = avatar;
    this.recorder = recorder;
    // В кадр ролика не должны попадать игровые подсказки и риг от первого лица:
    // круги атаки крокодилов, кольца гнезда и яиц, яйцо перед камерой
    if (this.recorder) {
      // В кадре ролика крокодилы не должны белеть от вспышки удара
      this.recorder.crocsOf = () => this.crocs;
      this.recorder.markersOf = () => [
        // Риг яйца у камеры нужен только кадру с камеры на лбу: там это единственное яйцо на лопате.
        // В кадре оператора его прячем, чтобы яйцо не двоилось с яйцом на лопате модели героя
        this.clipCam === 'head' ? null : this.eggCarryRig,
        this.eggNest ? this.eggNest.ring : null,
        ...this.crocs.map((c) => c.alertRing),
        ...this.eggs.map((e) => e.ring),
      ];
    }
    // Камера ролика: 'operator' - оператор снимает со стороны, 'head' - камера на лбу героя
    this.clipCam = this.loadClipCam();
    if (this.recorder) {
      this.recorder.isNight = () => !!this.night;
      // Кадр записи с камеры на лбу в QTE и при гибели: поза глаз героя, чтобы запись
      // оставалась от первого лица, даже когда сам игрок видит происходящее со стороны
      this.recorder.headPose = () => this.headClipPose();
      if (typeof this.recorder.setClipCam === 'function') this.recorder.setClipCam(this.clipCam);
    }
    // Чат для оверлея ролика и готовый клип текущего дубля
    this.chatLines = [];
    this.clip = null;
    this.clipFrom = 'result';
    this.clipOpen = false;
    this.clipPending = false;

    this.dom = {
      app: document.getElementById('app'),
      stealthHud: document.getElementById('stealthHud'),
      stealthText: document.getElementById('stealthText'),
      tutorialTitle: document.getElementById('tutorialTitle'),
      tutorialSteps: document.getElementById('tutorialSteps'),
      btnHelp: document.getElementById('btnHelp'),
      controlsPanel: document.getElementById('controlsPanel'),
      btnGuide: document.getElementById('btnGuide'),
      screenGuide: document.getElementById('screenGuide'),
      btnGuideClose: document.getElementById('btnGuideClose'),
      btnTrailer: document.getElementById('btnTrailer'),
      screenTrailer: document.getElementById('screenTrailer'),
      trailerCard: document.getElementById('trailerCard'),
      tCardKicker: document.getElementById('tCardKicker'),
      tCardTitle: document.getElementById('tCardTitle'),
      tCardSub: document.getElementById('tCardSub'),
      tCardFoot: document.getElementById('tCardFoot'),
      trailerLower: document.getElementById('trailerLower'),
      trailerStep: document.getElementById('trailerStep'),
      trailerLine: document.getElementById('trailerLine'),
      trailerEnd: document.getElementById('trailerEnd'),
      trailerFade: document.getElementById('trailerFade'),
      trailerFlash: document.getElementById('trailerFlash'),
      btnTrailerSkip: document.getElementById('btnTrailerSkip'),
      btnTrailerPlay: document.getElementById('btnTrailerPlay'),
      btnTrailerMenu: document.getElementById('btnTrailerMenu'),
      btnTrailerNext: document.getElementById('btnTrailerNext'),
      trailerNextWrap: document.getElementById('trailerNextWrap'),
      trailerNextLabel: document.getElementById('trailerNextLabel'),
      trailerProgressBar: document.getElementById('trailerProgressBar'),
      screenCutscene: document.getElementById('screenCutscene'),
      csKicker: document.getElementById('csKicker'),
      csChapter: document.getElementById('csChapter'),
      csTitle: document.getElementById('csTitle'),
      csText: document.getElementById('csText'),
      csDots: document.getElementById('csDots'),
      csNext: document.getElementById('csNext'),
      csSkip: document.getElementById('csSkip'),
      hud: document.getElementById('hud'),
      hudCombo: document.getElementById('hudCombo'),
      hudRemaining: document.getElementById('hudRemaining'),
      hudTotal: document.getElementById('hudTotal'),
      hudProgressFill: document.getElementById('hudProgressFill'),
      hudObjectiveLabel: document.getElementById('hudObjectiveLabel'),
      hudObjectiveWord: document.getElementById('hudObjectiveWord'),
      hudMode: document.getElementById('hudMode'),
      modePicker: document.getElementById('modePicker'),
      modeDesc: document.getElementById('modeDesc'),
      clipCamPicker: document.getElementById('clipCamPicker'),
      hpPanel: document.getElementById('hpPanel'),
      hpFill: document.getElementById('hpFill'),
      hpValue: document.getElementById('hpValue'),
      sandPanel: document.getElementById('sandPanel'),
      sandValue: document.getElementById('sandValue'),
      crosshair: document.getElementById('crosshair'),
      aimHint: document.getElementById('aimHint'),
      qteOverlay: document.getElementById('qteOverlay'),
      selfieHud: document.getElementById('selfieHud'),
      selfieTitle: document.getElementById('selfieTitle'),
      selfiePoses: document.getElementById('selfiePoses'),
      selfieHint: document.getElementById('selfieHint'),
      resPhoto: document.getElementById('resPhoto'),
      resPhotoImg: document.getElementById('resPhotoImg'),
      eggHud: document.getElementById('eggHud'),
      eggHudTitle: document.getElementById('eggHudTitle'),
      eggHudBar: document.getElementById('eggHudBar'),
      eggHudMarker: document.getElementById('eggHudMarker'),
      eggHudHint: document.getElementById('eggHudHint'),
      qteRing: document.getElementById('qteRing'),
      qteKey: document.getElementById('qteKey'),
      qteLabel: document.getElementById('qteLabel'),
      qteSub: document.getElementById('qteSub'),
      qteBar: document.getElementById('qteBar'),
      qteZone: document.getElementById('qteZone'),
      qteMark: document.getElementById('qteMark'),
      impactFx: document.getElementById('impactFx'),
      crocLabels: document.getElementById('crocLabels'),
      popups: document.getElementById('popups'),
      tiktokOverlay: document.getElementById('tiktokOverlay'),
      ttViews: document.getElementById('ttViews'),
      ttLikes: document.getElementById('ttLikes'),
      ttComments: document.getElementById('ttComments'),
      ttFavCount: document.getElementById('ttFavCount'),
      ttShareCount: document.getElementById('ttShareCount'),
      ttHearts: document.getElementById('ttHearts'),
      ttLike: document.getElementById('ttLike'),
      ttComment: document.getElementById('ttComment'),
      ttFav: document.getElementById('ttFav'),
      ttShare: document.getElementById('ttShare'),
      ttMusic: document.getElementById('ttMusic'),
      ttAvatar: document.getElementById('ttAvatar'),
      tiktokChat: document.getElementById('tiktokChat'),
      mobileControls: document.getElementById('mobileControls'),
      joyBase: document.getElementById('joyBase'),
      joyKnob: document.getElementById('joyKnob'),
      btnSwing: document.getElementById('btnSwing'),
      btnPauseMobile: document.getElementById('btnPauseMobile'),
      tutorial: document.getElementById('tutorial'),
      damageFlash: document.getElementById('damageFlash'),
      selfieFlash: document.getElementById('selfieFlash'),
      selfieSnap: document.getElementById('selfieSnap'),
      lowHealth: document.getElementById('lowHealth'),
      deathShade: document.getElementById('deathShade'),
      muteBtn: document.getElementById('muteBtn'),
      musicBtn: document.getElementById('musicBtn'),
      screenTitle: document.getElementById('screenTitle'),
      screenPause: document.getElementById('screenPause'),
      screenResult: document.getElementById('screenResult'),
      screenGameover: document.getElementById('screenGameover'),
      screenClip: document.getElementById('screenClip'),
      btnWatchRes: document.getElementById('btnWatchRes'),
      btnWatchGo: document.getElementById('btnWatchGo'),
      btnClipDownload: document.getElementById('btnClipDownload'),
      btnClipClose: document.getElementById('btnClipClose'),
      clipVideo: document.getElementById('clipVideo'),
      clipMeta: document.getElementById('clipMeta'),
      titleBest: document.getElementById('titleBest'),
      btnStart: document.getElementById('btnStart'),
      btnResume: document.getElementById('btnResume'),
      btnPauseRestart: document.getElementById('btnPauseRestart'),
      btnPauseMenu: document.getElementById('btnPauseMenu'),
      btnNext: document.getElementById('btnNext'),
      btnRetry: document.getElementById('btnRetry'),
      btnMenu: document.getElementById('btnMenu'),
      btnGoMenu: document.getElementById('btnGoMenu'),
      resStamp: document.getElementById('resStamp'),
      resLead: document.getElementById('resLead'),
      resBadge: document.getElementById('resBadge'),
      resTime: document.getElementById('resTime'),
      resScore: document.getElementById('resScore'),
      resBonks: document.getElementById('resBonks'),
      resEggs: document.getElementById('resEggs'),
      resSelfies: document.getElementById('resSelfies'),
      resPoops: document.getElementById('resPoops'),
      resSand: document.getElementById('resSand'),
      resBonus: document.getElementById('resBonus'),
      resTotal: document.getElementById('resTotal'),
      goSub: document.getElementById('goSub'),
      goShift: document.getElementById('goShift'),
      goScore: document.getElementById('goScore'),
      goBonks: document.getElementById('goBonks'),
      goEggs: document.getElementById('goEggs'),
      goSelfies: document.getElementById('goSelfies'),
      goPoops: document.getElementById('goPoops'),
      goSand: document.getElementById('goSand'),
    };

    this.app = this.dom.app;
    this.mode = 'title';
    // Режим, выбранный игроком на титуле (не путать с this.mode, это состояние экрана)
    this.gameMode = this.loadMode();
    // Серия побед подряд без гибели: каждая следующая смена сложнее
    this.streak = 0;
    this.deathStreak = 0;
    this.bossDef = null;
    this.eggs = [];
    this.eggNest = null;
    this.eggNestPos = null;
    this.eggCollectCd = 0;
    this._eggWakeShown = false;
    // Яйцо на лопате: наклон надо балансировать мышью, а лопатой пока ничего не сделать
    this.eggsTotal = 0;
    this.carriedEgg = null;
    // Яйца в полёте: бросок из-под руки в сумку оператора по дуге
    this.eggFlights = [];
    this.eggTilt = 0;
    this.eggTiltV = 0;
    this.eggMouseDX = 0;
    this.eggCarryT = 0;
    this.eggDriftPh = 0;
    this.eggCarryRig = null;
    this.selfieFlash = 0;
    // Селфи-режим: одна финальная фотография за смену, герой встаёт в позу из задания
    this.selfiePose = null;
    this.selfieActive = null;
    // Плавный возврат камеры из селфи-позы к первому взгляду (без жёсткого обрыва кадра)
    this.selfieExit = null;
    this.selfiePoseIdx = 0;
    // Нужная поза этой смены (0..SELFIE_POSE_COUNT-1) и финальный снимок для экрана результата
    this.selfieTask = 0;
    this.selfiePhoto = null;
    this.shift = 1;
    this.score = 0;
    this.shiftStartScore = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.run = { bonks: 0, crits: 0, sandHits: 0, sent: 0, hitsTaken: 0, bestCombo: 0, time: 0, shifts: 0, poops: 0, eggs: 0, selfies: 0 };
    this.runBest = false;
    this.stats = { time: 0, bonks: 0, crits: 0, sandHits: 0, sent: 0, hitsTaken: 0, maxCombo: 0, bonus: 0, score: 0, poops: 0, eggs: 0, selfies: 0 };
    this.best = this.loadBest();

    this.player = this.makePlayer();
    this.crocs = [];
    this.projectiles = [];
    this.poops = [];
    this.poopTimer = 0;
    this.pooped = false;
    this.keys = { w: false, a: false, s: false, d: false };
    this.night = false;
    this.tutorialWanted = false;
    this.cutscene = null;
    this.slowmoT = 0;
    this.slowmoCd = 0;
    this.slowZoom = 0;
    this.superZoom = 0;
    // Вид от третьего лица включается только на время QTE: камера сбоку показывает героя и бросок крокодила
    this.qteCamK = 0;
    this.qteCamPhaseK = 0;
    this.qteCamSide = 1;
    this.qteSlideT = -1;
    this.qteSlideX = 0;
    this.qteSlideZ = 0;
    this.qteSwingT = -1;
    this.qteDodgeT = -1;
    this.qteDodgeDir = 1;
    // Доворот модели героя к пасти на время контратаки (радианы, плавно)
    this.qteAimCur = 0;
    this.noiseT = 0;
    this.qte = null;
    // Крокодилы, которые выпали, пока шло чужое QTE или держалась пауза: их выпад
    // замирает и ждёт очереди, чтобы игрок не получал укус без полосы
    this._qtePending = [];
    this._qteHold = new Set();
    this.counterT = 0;
    this._bossCutsceneSeen = false;
    this._nightCutsceneSeen = false;

    this.attackHeld = false;
    this.swingT = -1;
    this.swingHitDone = true;
    // Анимация броска груза в кадре со стороны: живёт по реальному времени
    this.throwT = -1;
    this.pendingThrow = null;
    this.swayX = 0;
    this.swayY = 0;
    this.trauma = 0;
    this.hitStop = 0;
    this.fovPunch = 0;
    this.hurtFlash = 0;
    // Укус: короткое замедление мира, отдача камеры от первого лица и её крен
    this.hitSlow = 0;
    this.hurtCamT = 0;
    this.hurtCamX = 0;
    this.hurtCamZ = 0;
    this.hurtCamSide = 1;
    this.endPending = false;
    this.endDelay = 0;
    // Финальный забег героя и оператора к забору после победы в смене
    this.ending = null;
    this.crocGrace = 0;
    // Режим яиц: пауза между атаками крокодилов после каждого QTE
    this._eggAtkGap = 0;
    this.deathT = 0;
    // Время анимации полёта тела в гибели: идёт вместе с физикой отлёта, с учётом слоу-мо
    this.deathAnimT = 0;
    this.deathRollSign = 1;
    this.pendingGameoverSound = -1;
    // Гибель в записи: друг ругается, убегает к забору, а может и сам попасть в пасть
    this.deathFriendEaten = false;
    this.deathBiteT = -1;
    this.deathEater = null;
    this.deathDur = DEATH.escapeEnd;
    this._deathChat = 0;
    this._eaterPrevState = '';
    this._eaterBit = false;
    this._prevFriendPhase = '';
    this._deathTarget = { x: 0, z: 0 };
    this.everLocked = false;
    this.mobile = typeof window !== 'undefined' && ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0);
    // На телефоне играем только в альбомной ориентации: в портрете показываем экран «поверни телефон»
    this.portrait = false;
    if (this.app) this.app.classList.toggle('is-mobile', this.mobile);
    this.lockAcquiredAt = 0;
    this._hudCache = {};
    // Друг-оператор: пауза между репликами и память последних фраз по типу события
    this._opLast = -1e9;
    this._opKindAt = {};
    this._opPick = {};
    this._opVoice = null;
    this._opVoiceSeq = 0;
    // Очередь озвучки: реплики не перебивают друг друга и не накладываются
    this._voiceQueue = [];
    this._voiceBusyUntil = 0;
    this._voiceLoading = false;
    this._voiceTimer = 0;
    // Герой от первого лица: свои паузы и память последних фраз по типу события
    this._heroLast = -1e9;
    this._heroKindAt = {};
    this._heroPick = {};
    this.tt = {
      likes: 0,
      comments: 0,
      fav: 0,
      share: 0,
      viewers: 0,
      chatT: 0,
      heartT: 0,
      lastSec: -1,
    };

    // Трейлер-«учебный фильм» на движке: отдельный режим, который живёт рядом с игрой
    this.trailer = new Trailer(this);
    this.bindUI();
    this.init();
  }

  makePlayer() {
    return {
      x: ARENA.playerStart.x,
      z: ARENA.playerStart.z,
      yaw: 0,
      pitch: -0.07,
      vx: 0,
      vz: 0,
      hp: 100,
      maxHp: 100,
      invuln: 0,
      // Короткий наклон после QTE-уворота: только для анимации героя, игрока не двигает
      leanT: 0,
      leanDirX: 0,
      leanDirZ: 0,
      // Укусы: число попаданий для видимых повреждений и таймер отшатывания
      bites: 0,
      hitT: -1,
      // Высота центра тяжести в полёте-мячике после укуса (0 на песке)
      hitY: 0,
      hitFromX: 0,
      hitFromZ: 0,
      // Направление пинка от крокодила к герою и его сторона: по ним стартует рэгдолл
      hitDirX: 0,
      hitDirZ: 0,
      hitSide: 1,
      sandCooldown: 0,
      sandLoaded: false,
      digT: -1,
      digProgress: 0,
      digPuff: 0,
      poopDigT: -1,
      poopProgress: 0,
      poopPuff: 0,
      bobPhase: 0,
      speedFactor: 0,
      stepAcc: 0,
      footAcc: 0,
      stepIdx: -1,
      dead: false,
    };
  }

  // ============================================================
  //  СОХРАНЕНИЕ РЕКОРДА
  // ============================================================

  loadBest() {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      if (!raw) return { score: 0, shift: 0 };
      const data = JSON.parse(raw);
      return { score: Number(data.score) || 0, shift: Number(data.shift) || 0 };
    } catch {
      return { score: 0, shift: 0 };
    }
  }

  saveBest() {
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(this.best));
    } catch {
      /* приватный режим, переживём */
    }
  }

  recordBest() {
    if (this.score > this.best.score) {
      this.best = { score: this.score, shift: this.shift };
      this.saveBest();
      this.updateBestUI();
      return true;
    }
    return false;
  }

  updateBestUI() {
    const score = this.best.score > 0 ? Math.max(0, Math.round(this.best.score)) : 0;
    const value = document.getElementById('titleBestValue');
    if (value) value.textContent = formatScore(score);
    const unit = document.getElementById('titleBestUnit');
    if (unit) unit.textContent = bestUnitText(score);
  }

  // ============================================================
  //  РЕЖИМЫ ИГРЫ
  // ============================================================

  loadMode() {
    try {
      const m = localStorage.getItem(MODE_KEY);
      return GAME_MODES.includes(m) ? m : 'normal';
    } catch {
      return 'normal';
    }
  }

  saveMode() {
    try {
      localStorage.setItem(MODE_KEY, this.gameMode);
    } catch {
      /* приватный режим, переживём */
    }
  }

  setGameMode(id) {
    if (!GAME_MODES.includes(id) || id === this.gameMode) return;
    this.gameMode = id;
    this.saveMode();
    this.renderModePicker();
  }

  /** Карточки выбора режима на титульном экране. Строятся один раз, дальше только подсветка. */
  renderModePicker() {
    const box = this.dom.modePicker;
    // В селфи-режиме лопаты нет нигде: ни в руках, ни в иконках интерфейса
    if (this.app) this.app.classList.toggle('is-selfie', this.gameMode === 'selfie');
    if (!box) return;
    const list = TEXTS.modes.list;
    if (box.children.length !== GAME_MODES.length) {
      box.replaceChildren();
      for (const id of GAME_MODES) {
        const info = list[id];
        if (!info) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mode-chip';
        btn.dataset.mode = id;
        btn.setAttribute('role', 'radio');
        btn.textContent = info.chip;
        btn.addEventListener('click', () => {
          this.sound.unlock();
          this.setGameMode(id);
        });
        box.appendChild(btn);
      }
    }
    for (const btn of box.children) {
      const on = btn.dataset.mode === this.gameMode;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    }
    const desc = this.dom.modeDesc;
    const info = list[this.gameMode] || list.normal;
    if (desc && info) desc.textContent = info.desc;
    const startBtn = document.getElementById('btnStart');
    if (startBtn) startBtn.setAttribute('aria-label', TEXTS.modes.button || TEXTS.title.start);
    // Камеру ролика не прячем: в селфи налобный вариант просто становится недоступным
    this.updateClipCamBtn();
  }

  /** Доступен ли вариант камеры ролика в текущем режиме: в режиме «Фото» запись не ведётся,
   *  поэтому выбор того, кто держит съёмку, недоступен целиком. */
  isClipCamAvailable(id) {
    if (this.gameMode === 'selfie') return false;
    return true;
  }

  modeInfo() {
    return TEXTS.modes.hud[this.gameMode] || TEXTS.modes.hud.normal;
  }

  /** Какой босс иногда выходит в обычном режиме: каждый третий ролик, начиная с третьего. */
  bossForShift(n, gm = this.gameMode) {
    const list = TEXTS.bosses || [];
    if (!list.length) return null;
    if (gm === 'normal' && n >= 3 && n % 3 === 0) return list[Math.floor((n - 3) / 3) % list.length];
    return null;
  }

  // ============================================================
  //  ЭКРАНЫ И ИНИЦИАЛИЗАЦИЯ
  // ============================================================

  showScreen(name) {
    const map = {
      title: this.dom.screenTitle,
      pause: this.dom.screenPause,
      result: this.dom.screenResult,
      gameover: this.dom.screenGameover,
      clip: this.dom.screenClip,
    };
    for (const el of Object.values(map)) el.classList.add('hidden');
    if (this.isGuideOpen()) this.closeGuide();
    if (name && map[name]) map[name].classList.remove('hidden');
  }

  isGuideOpen() {
    return !!(this.dom.screenGuide && !this.dom.screenGuide.classList.contains('hidden'));
  }

  openGuide() {
    const d = this.dom;
    if (!d.screenGuide || this.mode !== 'title') return;
    // Панель «КНОПКИ» под справкой не нужна
    d.controlsPanel.classList.add('hidden');
    d.btnHelp.setAttribute('aria-expanded', 'false');
    d.controlsPanel.closest('.screen')?.classList.remove('is-controls-open');
    // На узком экране кнопка звука оказалась бы поверх угла окна
    d.muteBtn.classList.add('hidden');
    d.musicBtn.classList.add('hidden');
    d.screenGuide.classList.remove('hidden');
    d.screenGuide.scrollTop = 0;
    const modal = d.screenGuide.querySelector('.modal');
    if (modal) modal.scrollTop = 0;
  }

  closeGuide() {
    const d = this.dom;
    if (!d.screenGuide) return;
    d.screenGuide.classList.add('hidden');
    d.screenGuide.scrollTop = 0;
    const modal = d.screenGuide.querySelector('.modal');
    if (modal) modal.scrollTop = 0;
    if (this.mode === 'title') {
      d.muteBtn.classList.remove('hidden');
      d.musicBtn.classList.remove('hidden');
    }
  }

  // ============================================================
  //  ТРЕЙЛЕР
  // ============================================================

  startTrailer() {
    if (this.mode !== 'title' || !this.trailer) return;
    const d = this.dom;
    // Панель «КНОПКИ» и справка под трейлером не нужны
    d.controlsPanel?.classList.add('hidden');
    d.btnHelp?.setAttribute('aria-expanded', 'false');
    d.controlsPanel?.closest('.screen')?.classList.remove('is-controls-open');
    if (this.isGuideOpen()) this.closeGuide();
    this.trailer.start();
  }

  closeTrailer() {
    if (this.trailer) this.trailer.stop();
    if (this.mode === 'trailer') this.toMenu();
  }

  setHudVisible(v) {
    this.dom.hud.classList.toggle('hidden', !v);
    this.dom.crosshair.classList.toggle('hidden', !v);
    if (this.dom.tiktokOverlay) this.dom.tiktokOverlay.classList.toggle('hidden', !v);
    if (this.dom.mobileControls) this.dom.mobileControls.classList.toggle('hidden', !v || !this.mobile);
    if (!v) this.dom.stealthHud.classList.add('hidden');
  }

  hideLabels() {
    this.dom.crocLabels.classList.add('hidden');
  }

  init() {
    this.mode = 'title';
    this.night = false;
    this.resetTitleBoomFx();
    if (this.trailer) this.trailer.stop();
    if (this.world.setNight) this.world.setNight(false);
    this.selfieFlash = 0;
    if (this.dom.selfieFlash) this.dom.selfieFlash.style.opacity = '0';
    if (this.flashLight) {
      this.flashLight.intensity = 0;
      this.flashLight.visible = false;
    }
    this.viewmodel.setVisible(false);
    this.setHudVisible(false);
    this.hideLabels();
    this.fx.reset();
    this.closeGuide();
    this.showScreen('title');
    this.renderModePicker();
    this.renderClipCamPicker();
    this.updateBestUI();
    this.camera.fov = ARENA.titleFov;
    this.camera.updateProjectionMatrix();
    this.player = this.makePlayer();
    this.populateShift(1, true);
    this.resetTikTok();
    this.updateFriend(0, 0);
    this.updateTitleCamera(0);
  }

  clearPoops() {
    for (const pile of this.poops) pile.dispose();
    this.poops = [];
  }

  randomPoopPoint(out) {
    for (let i = 0; i < 60; i++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0, 16.2);
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      if (Math.hypot(x - POOL.x, z - POOL.z) < POOL.r + 1.9) continue;
      if (Math.hypot(x - this.player.x, z - this.player.z) < 2.9) continue;
      let bad = false;
      for (const c of this.crocs) {
        if (!c.inPool && Math.hypot(c.x - x, c.z - z) < 1.5) { bad = true; break; }
      }
      if (bad) continue;
      for (const pile of this.poops) {
        if (pile.alive && Math.hypot(pile.x - x, pile.z - z) < 2.0) { bad = true; break; }
      }
      if (bad) continue;
      out.x = x;
      out.z = z;
      return true;
    }
    return false;
  }

  spawnPoops() {
    // В селфи и песочном режиме кучки не нужны, в режиме «только говно» их заметно больше
    this.poopEvery = POOP.spawnEvery * (this.gameMode === 'poop' ? 0.55 : 1);
    if (!this.poopsEnabled) {
      this.poopTimer = this.poopEvery;
      return;
    }
    const extra = this.gameMode === 'poop' ? 3 : 0;
    const count = Math.min(POOP.maxPiles, POOP.countBase + Math.floor(this.shift / 2) + extra);
    const pt = { x: 0, z: 0 };
    for (let i = 0; i < count; i++) {
      if (!this.randomPoopPoint(pt)) break;
      this.poops.push(new PoopPile(this.scene, pt.x, pt.z));
    }
    this.poopTimer = this.poopEvery * 0.75;
  }

  updatePoops(dt, time) {
    if (this.mode === 'playing' && this.poopsEnabled && !this.endPending && this.landCount() > 0) {
      this.poopTimer -= dt;
      if (this.poopTimer <= 0) {
        this.poopTimer = this.poopEvery || POOP.spawnEvery;
        if (this.poops.length < POOP.maxPiles) {
          const pt = { x: 0, z: 0 };
          if (this.randomPoopPoint(pt)) this.poops.push(new PoopPile(this.scene, pt.x, pt.z));
        }
      }
    }
    for (const pile of this.poops) pile.update(dt, time);
  }

  // ============================================================
  //  РЕЖИМ «КРАЖА ЯИЦ»: яйца на песке, которые герой собирает сам
  // ============================================================

  clearEggs() {
    const nest = this.eggNest;
    if (nest && nest.group) {
      if (nest.group.parent) nest.group.parent.remove(nest.group);
      nest.group.traverse((o) => {
        o.geometry?.dispose?.();
        if (Array.isArray(o.material)) for (const m of o.material) m.dispose?.();
        else o.material?.dispose?.();
      });
    }
    if (this.eggFlights && this.eggFlights.length) {
      for (const f of this.eggFlights) {
        if (f.group && f.group.parent) f.group.parent.remove(f.group);
      }
      this.eggFlights.length = 0;
    }
    if (this.carriedEgg && this.carriedEgg.group) {
      this.carriedEgg.group.parent?.remove(this.carriedEgg.group);
    }
    this.carriedEgg = null;
    this.eggTilt = 0;
    this.eggTiltV = 0;
    this.eggMouseDX = 0;
    this.eggCarryT = 0;
    if (this.eggCarryRig) this.eggCarryRig.visible = false;
    this.viewmodel?.setEggLoaded?.(false);
    if (this.dom?.eggHud) this.dom.eggHud.classList.add('hidden');
    this.eggNest = null;
    this.eggs = [];
    this.eggsTotal = 0;
    this.eggCollectCd = 0;
    this._eggWakeShown = false;
  }

  /** Место гнезда: на дальнем от входа краю вольера, каждый забег чуть в стороне. */
  pickEggNest() {
    const k = ((this.shift - 1 + (this.streak || 0)) % 4 + 4) % 4;
    const side = k % 2 === 0 ? 1 : -1;
    const a = side * (1.62 + 0.2 * Math.floor(k / 2));
    const R = 13.6 + (k % 2) * 0.6;
    return { x: Math.sin(a) * R, z: Math.cos(a) * R, a };
  }

  /** Точка охранника у гнезда: по бокам кладки (side 1/-1) или с внутренней стороны
   *  (side 0). Каждый забег стражи встают чуть иначе: радиус и угол с разбросом,
   *  но всегда на суше, не в бассейне и не за забором. */
  eggGuardPoint(nest, side, out) {
    const a = side === 0
      ? nest.a + Math.PI + rand(-0.35, 0.35)
      : nest.a + side * (Math.PI / 2) + rand(-0.3, 0.3);
    const r = side === 0 ? rand(2.4, 3.3) : rand(2.25, 2.95);
    out.x = nest.x + Math.sin(a) * r;
    out.z = nest.z + Math.cos(a) * r;
    // Не в бассейн
    const pdx = out.x - ARENA.pool.x;
    const pdz = out.z - ARENA.pool.z;
    const pd = Math.hypot(pdx, pdz) || 0.001;
    const pmin = ARENA.pool.r + 1.2;
    if (pd < pmin) {
      out.x = ARENA.pool.x + (pdx / pd) * pmin;
      out.z = ARENA.pool.z + (pdz / pd) * pmin;
    }
    // Не за забор
    const cr = Math.hypot(out.x, out.z) || 0.001;
    const cmax = ARENA.crocBound - 1.0;
    if (cr > cmax) {
      out.x *= cmax / cr;
      out.z *= cmax / cr;
    }
    return out;
  }

  spawnEggs() {
    this.clearEggs();
    if (this.gameMode !== 'eggs') return;
    const nestPos = this.eggNestPos || (this.eggNestPos = this.pickEggNest());
    const nx = nestPos.x;
    const nz = nestPos.z;
    // В режиме яиц всегда ровно три яйца в кладке: не больше и не меньше
    const count = 3;
    const group = new THREE.Group();
    group.position.set(nx, 0, nz);

    // Песчаный холмик и венок из веток вокруг кладки
    const moundMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3c, roughness: 0.95 });
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.52, 0.22, 14), moundMat);
    mound.position.y = 0.11;
    group.add(mound);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x6b4a26, roughness: 0.9 });
    const twigGeo = new THREE.CylinderGeometry(0.035, 0.05, 1.0, 5);
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const twig = new THREE.Mesh(twigGeo, rimMat);
      twig.position.set(Math.sin(ang) * 0.96, 0.24, Math.cos(ang) * 0.96);
      twig.rotation.set(Math.PI / 2 - 0.12, ang, 0);
      twig.scale.set(0.9, 1 + (i % 3) * 0.25, 0.9);
      group.add(twig);
    }
    // Золотое кольцо-метка вокруг гнезда, чтобы его было видно издалека
    const nestRing = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 1.68, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    nestRing.rotation.x = -Math.PI / 2;
    nestRing.position.y = 0.05;
    group.add(nestRing);

    const eggMat = new THREE.MeshStandardMaterial({
      color: 0xfff1d0,
      roughness: 0.55,
      metalness: 0.05,
      emissive: 0xffc24a,
      emissiveIntensity: 0.28,
    });
    const spotMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.8 });

    for (let i = 0; i < count; i++) {
      const ang = i * 2.39996 + 0.6;
      const rr = 0.2 + 0.54 * Math.sqrt((i + 0.35) / count);
      const lx = Math.sin(ang) * rr;
      const lz = Math.cos(ang) * rr;
      const eg = new THREE.Group();
      eg.position.set(lx, 0.2 + (i % 3 === 2 ? 0.06 : 0), lz);
      const egg = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), eggMat);
      egg.scale.set(0.82, 1.12, 0.82);
      egg.position.y = 0.22;
      eg.add(egg);
      // Пятнышки, чтобы яйцо читалось как яйцо, а не как шарик
      for (const [sx, sy, sz, sr] of [[0.12, 0.3, 0.13, 0.05], [-0.11, 0.23, 0.14, 0.04], [0.02, 0.36, -0.14, 0.035], [-0.12, 0.32, -0.09, 0.03]]) {
        const spot = new THREE.Mesh(new THREE.SphereGeometry(sr, 6, 5), spotMat);
        spot.position.set(sx, sy, sz);
        eg.add(spot);
      }
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.3, 0.4, 20),
        new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -0.13;
      eg.add(ring);
      group.add(eg);
      this.eggs.push({
        x: nx + lx,
        z: nz + lz,
        group: eg,
        egg,
        ring,
        alive: true,
        state: 'nest',
        t: rand(0, 6),
        ph: rand(0, Math.PI * 2),
      });
    }
    this.scene.add(group);
    this.eggNest = { x: nx, z: nz, r: 1.65, group, ring: nestRing };
    this.eggsTotal = this.eggs.length;
    this.eggCollectCd = 0;
    this._eggWakeShown = false;
  }

  eggState(e) {
    return e.state || (e.alive ? 'nest' : 'delivered');
  }

  /** Яйца в гнезде и на лопате: сданные и разбитые в счёт целей уже не входят. */
  eggsLeft() {
    let n = 0;
    for (const e of this.eggs) {
      const st = this.eggState(e);
      if (st !== 'delivered' && st !== 'broken') n += 1;
    }
    return n;
  }

  /** Опорная точка у входа в вольер (запасной ориентир, если модели оператора ещё нет). */
  eggOperatorSpot() {
    const x = clamp(CLIMB.laneX + 1.05, -ARENA.playerBound + 0.4, ARENA.playerBound - 0.4);
    const z = ARENA.fenceRadius - 1.3;
    const p = this.player;
    const yaw = Math.atan2(-(p.x - x), -(p.z - z));
    return { x, z, yaw };
  }

  /** Куда летит брошенное яйцо: горловина сумки оператора, а без модели - его руки у ворот. */
  eggBagTarget(out) {
    if (this.friend && typeof this.friend.getBagMouthWorld === 'function') {
      const v = this.friend.getBagMouthWorld(out);
      if (v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) return out;
    }
    const sp = this.eggOperatorSpot();
    return out.set(sp.x, 1.05, sp.z);
  }

  /** Можно ли добросить яйцо до сумки: не дальше дальности броска и взгляд на оператора. */
  eggThrowAim() {
    const p = this.player;
    this.eggBagTarget(_eggTarget);
    const dx = _eggTarget.x - p.x;
    const dz = _eggTarget.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > EGG_THROW_RANGE) return { ok: false, dist, tooFar: true };
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const dot = (dx * fx + dz * fz) / (dist || 1);
    if (dot < EGG_THROW_COS) return { ok: false, dist, tooFar: false };
    return { ok: true, dist };
  }

  /**
   * Бросок яйца с лопаты в сумку оператора: яйцо слетает со штыка и по дуге
   * летит к горловине мешка. Если оператор далеко или герой смотрит в сторону,
   * яйцо остаётся на лопате.
   */
  throwEgg() {
    const e = this.carriedEgg;
    if (!e) return false;
    const p = this.player;
    const P = TEXTS.modes.popups;
    const aim = this.eggThrowAim();
    if (!aim.ok) {
      const pos = new THREE.Vector3(p.x - Math.sin(p.yaw) * 1.0, 1.35, p.z - Math.cos(p.yaw) * 1.0);
      this.popup(pos, aim.tooFar ? P.eggTooFar : P.eggNoAim, 'fear', aim.tooFar ? P.eggTooFarSub : P.eggNoAimSub);
      this.sound.play('dodge', { vol: 0.22, rate: 0.65, minGap: 160 });
      return false;
    }
    this.eggBagTarget(_eggTarget);
    const x1 = _eggTarget.x;
    const y1 = _eggTarget.y + 0.08;
    const z1 = _eggTarget.z;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const x0 = p.x + fx * 0.62 + Math.cos(p.yaw) * 0.22;
    const y0 = 1.28;
    const z0 = p.z + fz * 0.62 - Math.sin(p.yaw) * 0.22;
    const dist = Math.hypot(x1 - x0, z1 - z0);
    const arc = 0.55 + dist * 0.07;
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    const cy = Math.max(y0, y1) + arc;
    const dur = clamp(0.34 + dist * 0.045, EGG_FLIGHT_MIN, EGG_FLIGHT_MAX);
    this.carriedEgg = null;
    this.eggTilt = 0;
    this.eggTiltV = 0;
    this.eggMouseDX = 0;
    this.eggCarryT = 0;
    if (this.eggCarryRig) this.eggCarryRig.visible = false;
    this.viewmodel?.setEggLoaded?.(false);
    e.state = 'flying';
    e.alive = true;
    const g = e.group;
    if (g) {
      g.parent?.remove(g);
      g.scale.setScalar(0.86);
      g.position.set(x0, y0, z0);
      g.rotation.set(rand(-0.4, 0.4), rand(0, Math.PI * 2), rand(-0.4, 0.4));
      this.scene?.add(g);
    }
    const flights = this.eggFlights || (this.eggFlights = []);
    flights.push({
      egg: e, t: 0, dur, group: g,
      x0, y0, z0, cx, cy, cz, x1, y1, z1,
      target: new THREE.Vector3(x1, y1, z1),
    });
    this.viewmodel?.startDig?.(0.16);
    this.sound.play('swing', { vol: 0.3, rate: 1.25, minGap: 0 });
    this.clipPulse(0.25, '#ffe066', 'throw');
    this.updateEggHud();
    return true;
  }

  /** Яйцо в гнезде, на которое сейчас наведена лопата. */
  getAimedEgg() {
    if (this.carriedEgg || this.gameMode !== 'eggs') return null;
    const p = this.player;
    let best = null;
    let bestScore = Infinity;
    for (const e of this.eggs) {
      if (this.eggState(e) !== 'nest') continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const dh = Math.hypot(dx, dz);
      if (dh > EGG_AIM.range + 0.5) continue;
      const yawTo = Math.atan2(-dx, -dz);
      const dYaw = Math.abs(wrapAngle(yawTo - p.yaw));
      const pitchTo = Math.atan2(0.42 - EYE, Math.max(0.3, dh));
      const dPitch = Math.abs(pitchTo - p.pitch);
      if (dYaw > EGG_AIM.yawTol || dPitch > EGG_AIM.pitchTol) continue;
      const score = (dYaw / EGG_AIM.yawTol) ** 2 + (dPitch / EGG_AIM.pitchTol) ** 2 + dh * 0.06;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  ensureEggCarryRig() {
    if (this.eggCarryRig) return this.eggCarryRig;
    const rig = new THREE.Group();
    rig.name = 'eggCarry';
    rig.position.set(EGG_CARRY_X, EGG_CARRY_Y, EGG_CARRY_Z);
    rig.scale.setScalar(0.72);
    rig.visible = false;
    this.camera.add(rig);
    this.eggCarryRig = rig;
    return rig;
  }

  updateEggs(dt, time) {
    if (!this.eggs.length && !this.carriedEgg && !(this.eggFlights && this.eggFlights.length)) return;
    const p = this.player;
    if (this.eggCollectCd > 0) this.eggCollectCd = Math.max(0, this.eggCollectCd - dt);
    const nest = this.eggNest;
    if (nest && nest.ring) {
      const np = 1 + Math.sin(time * 2.4) * 0.06;
      nest.ring.scale.set(np, np, 1);
      nest.ring.material.opacity = 0.34 + 0.2 * Math.sin(time * 2.4);
    }
    for (const e of this.eggs) {
      if (this.eggState(e) !== 'nest') continue;
      e.t += dt;
      e.egg.position.y = 0.22 + Math.sin(e.t * 2.6 + e.ph) * 0.05;
      e.egg.rotation.y += dt * 1.1;
      const pulse = 1 + Math.sin(e.t * 4.2 + e.ph) * 0.1;
      e.ring.scale.set(pulse, pulse, 1);
      e.ring.material.opacity = 0.42 + 0.25 * Math.sin(e.t * 4.2 + e.ph);
    }
    // Брошенные яйца долетают до сумки: полёт тикает до проверки режима
    this.tickEggFlights(dt);
    if (this.gameMode !== 'eggs' || this.mode !== 'playing') return;
    // Яйцо на лопате: балансируем наклоном мыши и несём к оператору, чтобы бросить в сумку
    if (this.carriedEgg) {
      this.updateEggBalance(dt, time);
    }
    this.updateEggHud();
  }

  /**
   * Мини-игра «не урони»: резкое движение мыши качает яйцо на штыке, шаги и дрейф
   * подталкивают наклон к краю. Пока яйцо близко к центру, пружина возвращает его
   * обратно, а у края становится опрокидывающей. Ведём мышь против наклона.
   * Без ввода и при плавном прицеливании яйцо устойчиво; роняют
   * его только резкие дёрганья (или бег с дёрганьем).
   */
  updateEggBalance(dt, time) {
    const p = this.player;
    // Мышь качает яйцо только рывками быстрее EGG_MOUSE_RATE px/с: плавное прицеливание
    // (и обычные повороты камеры) яйцо не трогает. На мобилке то же самое для свайпов.
    const over = Math.max(0, Math.abs(this.eggMouseDX) - EGG_MOUSE_RATE * Math.max(dt, 1e-4));
    const kick = clamp(Math.sign(this.eggMouseDX) * over, -140, 140);
    this.eggMouseDX = 0;
    this.eggCarryT += dt;
    // Первые полсекунды после подхвата яйцо спокойно: дай игроку освоиться
    const ramp = clamp((this.eggCarryT - 0.5) / 1.1, 0, 1);
    const speed = clamp(p.speedFactor || 0, 0, 1);
    // Медленный ветерок и быстрый шорох качают яйцо в разные стороны; бег раскачивает сильнее
    const drift = Math.sin(time * 0.9 + this.eggDriftPh) * 0.30 + Math.sin(time * 2.3 + 1.7) * 0.22;
    const walk = Math.sin((p.bobPhase || 0) * 2) * 0.30 * speed;
    const sway = (drift + walk) * ramp * (1 + 0.45 * speed);
    // Наклон ведёт себя как яйцо на ладони: пока оно близко к центру (EGG_CENTER),
    // пружина сама возвращает его обратно, а ближе к краю (EGG_EDGE) пружина слабеет
    // и становится опрокидывающей. Мышь двигает яйцо в сторону движения: веди её
    // против наклона, чтобы выровнять, и не дёргай резко у самого края.
    const edge = eggSmooth(EGG_CENTER, EGG_EDGE, Math.abs(this.eggTilt));
    this.eggTiltV += (-this.eggTilt * (0.8 * (1 - edge) - 0.45 * edge) + sway) * dt;
    this.eggTiltV *= Math.exp(-dt * 1.3);
    this.eggTilt += this.eggTiltV * dt + kick * EGG_KICK;
    if (Math.abs(this.eggTilt) >= 1) {
      this.eggTilt = clamp(this.eggTilt, -1, 1);
      this.breakEgg();
      return;
    }
    const rig = this.eggCarryRig;
    if (rig && rig.visible) {
      if (this.carriedEgg && this.carriedEgg.group) this.carriedEgg.group.rotation.y += dt * 0.25;
    }
  }

  /**
   * Яйцо едет на настоящем штыке лопаты: каждый кадр риг ставится в точку
   * на лице штыка (пространство камеры), поэтому яйцо качается вместе с
   * лопатой, а не висит в фиксированной точке перед глазами.
   */
  syncEggCarry() {
    const rig = this.eggCarryRig;
    if (!rig || !rig.visible || !this.carriedEgg) return;
    const vm = this.viewmodel;
    if (!vm || typeof vm.getEggAnchor !== 'function') return;
    vm.getEggAnchor(_eggAnchorPos, _eggAnchorQuat);
    const p = this.player;
    const bob = p.bobPhase || 0;
    const sf = p.speedFactor || 0;
    rig.position.copy(_eggAnchorPos);
    rig.quaternion.copy(_eggAnchorQuat);
    // Яйцо наклоняется относительно штыка: влево-вправо вокруг черенка и чуть
    // вперёд-назад от шага, как живое яйцо на ладони
    rig.rotateY(-this.eggTilt * 0.72);
    rig.rotateX(-0.1 + Math.cos(bob * 2) * 0.05 * sf);
  }

  updateEggHud() {
    const d = this.dom;
    if (!d || !d.eggHud) return;
    if (!this.carriedEgg) {
      if (!d.eggHud.classList.contains('hidden')) d.eggHud.classList.add('hidden');
      return;
    }
    if (d.eggHud.classList.contains('hidden')) d.eggHud.classList.remove('hidden');
    const H = TEXTS.modes.eggHud;
    if (d.eggHudTitle && d.eggHudTitle.textContent !== H.title) d.eggHudTitle.textContent = H.title;
    const t = clamp(this.eggTilt, -1, 1);
    const danger = Math.abs(t) > EGG_DANGER;
    if (d.eggHudHint) {
      const aim = this.eggThrowAim();
      // На краю подсказка важнее прицела: игрок должен успеть вернуть яйцо в центр
      let hint;
      if (danger) hint = this.mobile ? H.dangerMobile : H.danger;
      else hint = aim.ok ? (this.mobile ? H.readyMobile : H.ready) : this.mobile ? H.hintMobile : H.hint;
      if (d.eggHudHint.textContent !== hint) d.eggHudHint.textContent = hint;
      if (d.eggHudHint.classList) d.eggHudHint.classList.toggle('is-danger', danger);
    }
    if (d.eggHudMarker) d.eggHudMarker.style.left = `${(50 + t * 46).toFixed(1)}%`;
    if (d.eggHudBar) d.eggHudBar.classList.toggle('is-danger', danger);
  }

  /** Шум у гнезда: спящая охрана и соседние крокодилы просыпаются и идут в погоню. */
  eggNoise(pos, radius) {
    let woke = false;
    for (const c of this.crocs) {
      if (c.inPool || c.state !== 'idle' || !c.isTargetable()) continue;
      if (Math.hypot(c.x - pos.x, c.z - pos.z) > radius) continue;
      if (c.stir()) woke = true;
    }
    if (woke) {
      this.sound.play('hiss', { vol: 0.65, rate: rand(1.0, 1.15), minGap: 120, pos });
      if (!this._eggWakeShown) {
        this._eggWakeShown = true;
        const P = TEXTS.modes.popups;
        this.popup(new THREE.Vector3(pos.x, 1.7, pos.z), P.eggWake, 'fear', P.eggWakeSub);
        this.pushChat(P.eggWake, true);
      }
    }
    return woke;
  }

  /** Подхватить яйцо лопатой: оно ложится на штык, лопатой больше ничего не сделать. */
  pickupEgg(e) {
    if (!e || this.carriedEgg) return false;
    if (this.eggState(e) !== 'nest') return false;
    const pos = new THREE.Vector3(e.x, 0.52, e.z);
    e.state = 'carried';
    e.alive = true;
    this.carriedEgg = e;
    this.eggTilt = 0;
    this.eggTiltV = 0;
    this.eggMouseDX = 0;
    this.eggCarryT = 0;
    this.eggDriftPh = rand(0, Math.PI * 2);
    const rig = this.ensureEggCarryRig();
    e.group.parent?.remove(e.group);
    // Яйцо стоит на лице штыка: локальный +Y яйца (его длинная ось) смотрит
    // по нормали штыка (+Z рига), низом касаясь стали
    e.group.position.set(0, 0, 0.01);
    e.group.rotation.set(Math.PI / 2, 0, rand(0, Math.PI * 2));
    if (e.ring) e.ring.visible = false;
    rig.add(e.group);
    rig.visible = true;
    this.viewmodel.setEggLoaded(true);
    this.syncEggCarry();
    this.eggCollectCd = 0.35;
    this.viewmodel.startDig(0.22);
    this.sound.play('swing', { vol: 0.26, rate: 0.9, minGap: 0 });
    this.sound.play('dodge', { vol: 0.42, rate: 1.22, minGap: 0 });
    const P = TEXTS.modes.popups;
    this.popup(pos, P.eggPick, 'crit', P.eggPickSub);
    this.pushChat(P.eggPick, false);
    this.trauma = Math.min(1, this.trauma + 0.06);
    // Охрана гнезда слышит, как яйцо снимают со штыка: шум с каждым яйцом
    // расходится дальше, но не поднимает на уши весь вольер
    const taken = this.stats.eggs || 0;
    this.eggNoise(pos, Math.min(10, 4.6 + taken * 0.7 + 1.4));
    this.updateEggHud();
    return true;
  }

  /** Полёт брошенного яйца: квадратичная дуга Безье из-под руки в горловину сумки. */
  tickEggFlights(dt) {
    const flights = this.eggFlights;
    if (!flights || !flights.length) return;
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i];
      f.t += dt;
      const u = clamp(f.t / f.dur, 0, 1);
      const a = (1 - u) * (1 - u);
      const b = 2 * u * (1 - u);
      const c = u * u;
      if (f.group) {
        f.group.position.set(
          a * f.x0 + b * f.cx + c * f.x1,
          a * f.y0 + b * f.cy + c * f.y1,
          a * f.z0 + b * f.cz + c * f.z1
        );
        f.group.rotation.x += dt * 9;
        f.group.rotation.z += dt * 5;
      }
      if (u >= 1) {
        flights.splice(i, 1);
        this.landEgg(f);
      }
    }
  }

  /** Яйцо долетело до сумки оператора: очки, счёт, подскок мешка и шум. */
  landEgg(f) {
    const e = f.egg;
    if (e.group) e.group.parent?.remove(e.group);
    e.state = 'delivered';
    e.alive = false;
    const sp = this.eggOperatorSpot();
    const pos = f.target || new THREE.Vector3(sp.x, 1.75, sp.z);
    const taken = this.stats.eggs || 0;
    const pts = (150 + this.shift * 20) * Math.max(1, this.registerCombo());
    this.score += pts;
    this.stats.eggs = taken + 1;
    const P = TEXTS.modes.popups;
    this.popup(pos, P.eggDelivered, 'crit', P.eggSub(pts));
    this.fx.ring(pos, 0xffe066, 1.4, 0.32);
    this.fx.sandBurst(pos, { count: 8, power: 2.2 });
    this.sound.play('dodge', { vol: 0.6, rate: 1.5, minGap: 0 });
    this.trauma = Math.min(1, this.trauma + 0.08);
    this.clipPulse(0.4, '#ffe066', 'egg');
    this.pushChat(P.eggDelivered, true);
    this.operatorSay('loaded');
    if (this.friend && typeof this.friend.catchEgg === 'function') this.friend.catchEgg();
    // Яйцо уже в сумке: сдача не шумит и не поднимает новых крокодилов
    this.updateEggHud();
    return true;
  }

  /** Яйцо сорвалось с лопаты и разбилось: без очков и с шумом. */
  breakEgg() {
    const e = this.carriedEgg;
    if (!e) return;
    const p = this.player;
    const pos = new THREE.Vector3(p.x - Math.sin(p.yaw) * 1.0, 1.05, p.z - Math.cos(p.yaw) * 1.0);
    this.carriedEgg = null;
    e.state = 'broken';
    e.alive = false;
    e.group.parent?.remove(e.group);
    if (this.eggCarryRig) this.eggCarryRig.visible = false;
    this.viewmodel?.setEggLoaded?.(false);
    this.eggTilt = 0;
    this.eggTiltV = 0;
    this.eggMouseDX = 0;
    this.eggCarryT = 0;
    const P = TEXTS.modes.popups;
    this.popup(pos, P.eggDropped, 'fear', P.eggDroppedSub);
    this.fx.sandBurst(pos, { count: 10, power: 2.6 });
    this.fx.ring(pos, 0xffe066, 1.1, 0.28);
    this.sound.play('bonk', { vol: 0.5, rate: 1.55, minGap: 0, pos });
    this.sound.synthSquelch({ vol: 0.72, rate: 1.2 });
    this.trauma = Math.min(1, this.trauma + 0.24);
    this.clipPulse(0.5, '#ff5d47', 'hurt');
    this.pushChat(P.eggDropped, true);
    this.eggNoise(pos, 8.0);
    this.updateEggHud();
  }

  // ============================================================
  //  РЕЖИМ «СЕЛФИ С КРОКОДИЛОМ»: держи спящего в прицеле и не шуми
  // ============================================================

  /**
   * Селфи-режим: шум рядом с крокодилом нарушает тишину. Ближайший незапечатанный
   * крокодил в радиусе шума в один прыжок оказывается у героя и съедает его.
   * Возвращает true, если герой съеден.
   */
  selfieBreakSilence(x, z, radius, except = null) {
    if (this.mode !== 'playing' || this.gameMode !== 'selfie' || radius <= 0) return false;
    // Пока герой позирует, шум ему не страшен: поза сама замирает и выходит по S
    if (this.selfiePose) return false;
    let best = null;
    let bestD = Infinity;
    for (const c of this.crocs) {
      if (c === except || c.inPool || c.photoPacified || c.selfieDone) continue;
      if (c.state === 'dive' || c.state === 'swim' || c.state === 'flee') continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (c.isSleeping()) {
        // Шум рядом со спящей целью - мгновенно съеден, как и раньше
        if (d <= radius && d < bestD) {
          best = c;
          bestD = d;
        }
      } else if (c.patrol && c.state === 'patrol' && d <= radius + 2.4) {
        // Патрульный слышит шум: внимание резко подскакивает, но есть миг убежать
        c.watch = clamp((c.watch || 0) + 0.55, 0, 1);
      }
    }
    return best ? this.selfieEaten(best) : false;
  }

  selfieEaten(croc) {
    if (this.mode !== 'playing' || this.gameMode !== 'selfie' || !croc) return false;
    if (this.selfiePose) {
      if (this.selfiePose.done) return false;
      this.endSelfiePose(false);
    }
    const p = this.player;
    // Крокодил в один прыжок ставится вплотную к герою мордой к нему и кусает насмерть
    const dx = p.x - croc.x;
    const dz = p.z - croc.z;
    const d = Math.hypot(dx, dz) || 1;
    const contact = 1.55 * ((croc.worldScale || 0.8) / 0.8);
    croc.x = p.x - (dx / d) * contact;
    croc.z = p.z - (dz / d) * contact;
    if (croc.clampLand) croc.clampLand(false);
    croc.yaw = Math.atan2(p.x - croc.x, p.z - croc.z);
    croc.sleepy = false;
    croc.attackCooldown = 0.5;
    croc.mouthOverride = null;
    if (typeof croc.setState === 'function') croc.setState('lunge');
    p.invuln = 0;
    this.sound.play('hiss', { vol: 0.5, rate: 0.8, minGap: 0, pos: croc });
    this.handleBite(croc, 999);
    return this.mode === 'dying';
  }

  updateSelfie(dt, time) {
    if (this.gameMode !== 'selfie') {
      if (this.selfiePose) this.endSelfiePose();
      this.selfieActive = null;
      return;
    }
    const p = this.player;
    const clock = typeof time === 'number' ? time : 0;
    // Проснувшийся крокодил успокаивается, когда герой отошёл подальше: его снова можно сфотографировать
    // Патрульные сами возвращаются на маршрут в Crocodile.update, их не трогаем
    for (const c of this.crocs) {
      if (c.patrol) continue;
      if (c.selfieDone || c.inPool || c.isSleeping()) continue;
      if (this.selfiePose && this.selfiePose.croc === c) continue;
      if (Math.hypot(c.x - p.x, c.z - p.z) <= SELFIE_CALM_DIST) continue;
      if (c.calmDown && c.calmDown()) {
        const PS = TEXTS.modes.popups;
        this.popup(new THREE.Vector3(c.x, 2.25 * c.worldScale + 0.5, c.z), PS.selfieCalm, 'dodge', PS.selfieCalmSub);
      }
    }
    // Кого можно сфотографировать: спящий крокодил рядом и в поле зрения
    let near = null;
    let nearD = Infinity;
    for (const c of this.crocs) {
      // Фотографируем только цель со звездой; патрульные не спят и в кадр не годятся
      if (this.selfieTarget && c !== this.selfieTarget) continue;
      if (c.selfieDone || c.inPool || !c.isSleeping()) continue;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d > SELFIE_RANGE || d >= nearD) continue;
      if (!this.selfiePose) {
        const yawTo = Math.atan2(-(c.x - p.x), -(c.z - p.z));
        if (Math.abs(wrapAngle(yawTo - p.yaw)) > 0.62) continue;
        // Поза начинается только со стороны морды, а не из-за хвоста:
        // иначе герой автоходом проходил бы сквозь тело крокодила
        const mw = c.getMouthWorld(_selfieMouth);
        const fdx = mw.x - c.x;
        const fdz = mw.z - c.z;
        const fl = Math.hypot(fdx, fdz) || 1;
        const pdx = p.x - mw.x;
        const pdz = p.z - mw.z;
        if ((pdx * fdx + pdz * fdz) / ((Math.hypot(pdx, pdz) || 1) * fl) < -0.35) continue;
      }
      near = c;
      nearD = d;
    }
    // Вбежать в позу на полном ходу нельзя
    const calm =
      !this.qte &&
      !this.attackHeld &&
      this.swingT < 0 &&
      !(p.digT >= 0) &&
      !(p.poopDigT >= 0) &&
      p.hitT < 0 &&
      !this.keys.s &&
      (p.speedFactor || 0) < 0.5;
    if (!this.selfiePose) {
      if (!near || !calm) {
        this.selfieActive = null;
        return;
      }
      // Камера встанет сбоку от пары: выбираем сторону, где ей просторнее
      // (ближе к центру вольера и дальше от бассейна)
      const m0 = near.getMouthWorld(_selfieMouth);
      let ax = m0.x - near.x;
      let az = m0.z - near.z;
      const al = Math.hypot(ax, az) || 1;
      ax /= al;
      az /= al;
      const probe = (s) => {
        const px = near.x - ax * 0.55 - az * s * 4.0;
        const pz = near.z - az * 0.55 + ax * s * 4.0;
        const dp = Math.hypot(px - ARENA.pool.x, pz - ARENA.pool.z);
        const poolPen = Math.max(0, ARENA.pool.r + 1.4 - dp) * 4;
        return Math.hypot(px, pz) + poolPen;
      };
      const r1 = probe(1);
      const r2 = probe(-1);
      const side = Math.abs(r1 - r2) < 0.6 ? (Math.random() < 0.5 ? 1 : -1) : r1 < r2 ? 1 : -1;
      // Герой подошёл к спящему: начинается съёмка, он сам встаёт в позу перед камерой
      this.selfiePose = {
        croc: near,
        t: 0,
        pose: ((this.selfiePoseIdx % SELFIE_POSE_COUNT) + SELFIE_POSE_COUNT) % SELFIE_POSE_COUNT,
        held: 0,
        side,
      };
      if (this.dom.crosshair) this.dom.crosshair.classList.add('hidden');
      // Пока герой позирует, мышь свободна: игрок выбирает позу мышкой и жмёт «Снять кадр»
      this.exitPointerLock();
      this.buildSelfieHud();
      this.sound.play('dodge', { vol: 0.3, rate: 1.4, minGap: 120 });
      this.clipPulse(0.3, '#ffffff', 'selfiePose');
    }
    const sp = this.selfiePose;
    const c = sp.croc;
    // Кадр уже сделан: короткая пауза с видом со стороны - видно вспышку, оператора и самого героя,
    // потом плавно возвращаемся к виду от первого лица. Крокодил после кадра уже не проснётся.
    if (sp.done) {
      sp.t += dt;
      sp.hold -= dt;
      this.selfieActive = c;
      c.mouthOverride = SELFIE_MOUTH[sp.pose] ?? null;
      this.updateSelfieHud(sp, clock);
      if (sp.hold <= 0) this.endSelfiePose();
      return;
    }
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    // Поза держится, пока крокодил спит; S - отойти и выйти из позы (клавиши движения в позе не дёргают героя)
    if (c.selfieDone || !c.isSleeping() || d > SELFIE_RANGE + 0.9 || p.hitT >= 0 || this.qte || this.keys.s) {
      this.endSelfiePose();
      return;
    }
    this.selfieActive = c;
    sp.t += dt;
    // Герой сам подходит вплотную к морде: стоит между крокодилом и камерой оператора
    const mouth = c.getMouthWorld(_selfieMouth);
    let mdx = mouth.x - c.x;
    let mdz = mouth.z - c.z;
    const mdl = Math.hypot(mdx, mdz) || 1;
    mdx /= mdl;
    mdz /= mdl;
    const standOff = SELFIE_STAND[sp.pose] || 0.74;
    const ax = mouth.x + mdx * standOff;
    const az = mouth.z + mdz * standOff;
    // Шаг в позу не мгновенный: пока камера выезжает вперёд, видно, как герой подходит и встаёт
    const k = 1 - Math.exp(-dt * 4.4);
    p.x += (ax - p.x) * k;
    p.z += (az - p.z) * k;
    p.vx = 0;
    p.vz = 0;
    // Герой позирует лицом к камере оператора: она стоит перед ним на оси «пасть -> герой»
    const shot = this.selfieShot(sp, clock);
    const wantYaw = Math.atan2(-(shot.camX - p.x), -(shot.camZ - p.z));
    p.yaw += wrapAngle(wantYaw - p.yaw) * (1 - Math.exp(-dt * 6.5));
    p.speedFactor += (0 - (p.speedFactor || 0)) * k;
    // Пасть спящего приоткрывается, когда герой суёт в неё голову или попу
    c.mouthOverride = SELFIE_MOUTH[sp.pose] ?? null;
    // Позу можно менять, пока герой стоит у морды; после смены позы нужно снова замереть
    if (sp.pose !== this.selfiePoseIdx) {
      sp.pose = this.selfiePoseIdx;
      sp.held = 0;
    }
    // Короткое удержание позы: кадр засчитывается, когда герой успел в неё встать и замереть
    sp.held = (sp.held || 0) + dt;
    this.updateSelfieHud(sp, clock);
  }

  buildSelfieHud() {
    const d = this.dom;
    if (!d.selfiePoses || d.selfiePoses.children.length === SELFIE_POSE_COUNT) return;
    const P = TEXTS.modes.selfiePoses;
    d.selfiePoses.replaceChildren();
    for (let i = 0; i < SELFIE_POSE_COUNT; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'selfie-pose';
      btn.dataset.pose = String(i);
      btn.textContent = `${i + 1}. ${P.names[i]}`;
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.setSelfiePose(i);
      });
      // Клик по кнопке не должен уводить фокус с игры на Пробел
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      d.selfiePoses.appendChild(btn);
    }
    if (d.selfieSnap && !d.selfieSnap.dataset.bound) {
      d.selfieSnap.dataset.bound = '1';
      d.selfieSnap.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.selfiePose && !this.selfiePose.done) this.completeSelfie(this.selfiePose.croc);
      });
      // Клик по кнопке не должен уводить фокус с игры на Пробел
      d.selfieSnap.addEventListener('mousedown', (e) => e.preventDefault());
    }
    // Заголовок-задание - это кнопка: один клик ставит героя в нужную позу
    if (d.selfieTitle && !d.selfieTitle.dataset.bound) {
      d.selfieTitle.dataset.bound = '1';
      d.selfieTitle.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.setSelfiePose(this.selfieTask);
      });
      d.selfieTitle.addEventListener('mousedown', (e) => e.preventDefault());
    }
    if (d.selfieHint) d.selfieHint.textContent = P.hint;
    if (d.selfieSnap) {
      d.selfieSnap.textContent = P.snap;
      d.selfieSnap.disabled = false;
    }
  }

  updateSelfieHud(sp, time = 0) {
    const d = this.dom;
    if (d.selfieHud) d.selfieHud.classList.remove('hidden');
    const P = TEXTS.modes.selfiePoses;
    const taskName = P.names[this.selfieTask] || '';
    const title = `🤳 ${P.task}: ${taskName}`;
    if (d.selfieTitle) {
      if (d.selfieTitle.textContent !== title) d.selfieTitle.textContent = title;
      d.selfieTitle.classList.toggle('is-picked', sp.pose === this.selfieTask);
      d.selfieTitle.disabled = !!sp.done;
    }
    const ready = sp.pose === this.selfieTask && (sp.held || 0) >= SELFIE_HOLD;
    if (d.selfiePoses) {
      for (const btn of d.selfiePoses.children) {
        const idx = Number(btn.dataset.pose);
        btn.classList.toggle('is-active', idx === sp.pose);
        btn.classList.toggle('is-task', idx === this.selfieTask);
        btn.classList.toggle('is-ready', ready && idx === sp.pose);
      }
    }
    if (d.selfieSnap) {
      d.selfieSnap.disabled = !!sp.done;
      d.selfieSnap.classList.toggle('is-ready', ready && !sp.done);
    }
  }

  setSelfiePose(i) {
    const idx = ((i % SELFIE_POSE_COUNT) + SELFIE_POSE_COUNT) % SELFIE_POSE_COUNT;
    if (idx === this.selfiePoseIdx) return;
    this.selfiePoseIdx = idx;
    if (this.selfiePose) {
      this.selfiePose.pose = idx;
      // После смены позы отсчёт удержания начинается заново: нужно снова замереть
      this.selfiePose.held = 0;
      this.sound.play('dodge', { vol: 0.28, rate: 1.3 + idx * 0.1, minGap: 70 });
    }
  }

  cycleSelfiePose(dir) {
    this.setSelfiePose(this.selfiePoseIdx + Math.sign(dir || 1));
  }

  endSelfiePose(relock = true) {
    const sp = this.selfiePose;
    const shotDone = !!(sp && sp.done);
    if (sp && sp.croc) sp.croc.mouthOverride = null;
    const exiting = this.mode === 'playing' && this.gameMode === 'selfie' && !!sp && !!this.camera;
    // Возврат из позы не рывком: запоминаем кадр камеры и плавно уводим его в первый взгляд
    if (exiting) {
      const c = this.camera;
      this.selfieExit = {
        t: 0,
        dur: shotDone ? 0.55 : 0.42,
        pos: c.position.clone(),
        quat: c.quaternion.clone(),
        fov: c.fov || ARENA.baseFov,
      };
    }
    this.selfiePose = null;
    this.selfieActive = null;
    if (this.dom.selfieHud) this.dom.selfieHud.classList.add('hidden');
    this.dom.selfieSnap?.classList.remove('is-ready');
    if (this.mode === 'playing' && this.gameMode === 'selfie') {
      // После удачного кадра даём передышку: соседний спящий не съедает героя в ту же секунду.
      if (shotDone) this.crocGrace = Math.max(this.crocGrace, SELFIE_GRACE);
      if (this.dom.crosshair) this.dom.crosshair.classList.remove('hidden');
      // Модель героя и камера доезжают до первого взгляда плавно (см. updateCamera)
      if (!this.selfieExit) this.showFirstPersonView();
      // Возвращаем захват мыши, если герой жив; если браузер не дал без клика - мышь и так работает
      if (relock && !this.player.dead) this.lockPointer();
    }
  }

  /**
   * Кадр в селфи-режиме. Засчитывается только нужная поза из задания и только после
   * короткого удержания: иначе безопасный отказ без шума, вспышки и гибели.
   * Возвращает true, если кадр сделан.
   */
  completeSelfie(c) {
    const sp = this.selfiePose;
    if (!c || c.selfieDone || !sp || sp.croc !== c || sp.done) return false;
    const P = TEXTS.modes.popups;
    const PP = TEXTS.modes.selfiePoses;
    // Фотографируется только крокодил со звездой: чужие кадры не засчитываются
    if (this.selfieTarget && c !== this.selfieTarget) {
      this.popup(this.frontPopupPos(1.9), P.selfieNotTarget, 'miss', P.selfieNotTargetSub);
      this.sound.play('dodge', { vol: 0.24, rate: 0.8, minGap: 160 });
      return false;
    }
    // Сначала поза: не та поза - подсказка, какая нужна, и ничего больше
    if (sp.pose !== this.selfieTask) {
      const need = PP.names[this.selfieTask] || '';
      this.popup(this.frontPopupPos(1.9), P.selfieWrong, 'miss', P.selfieWrongSub(need));
      this.sound.play('dodge', { vol: 0.24, rate: 0.8, minGap: 160 });
      return false;
    }
    // Потом удержание: герой должен успеть встать в позу и замереть
    if ((sp.held || 0) < SELFIE_HOLD) {
      this.popup(this.frontPopupPos(1.9), P.selfieTooSoon, 'miss', P.selfieTooSoonSub);
      this.sound.play('dodge', { vol: 0.24, rate: 0.92, minGap: 160 });
      return false;
    }
    const poseIdx = sp.pose;
    c.selfieDone = true;
    // Сфотографированный крокодил больше никогда не просыпается - кадр не превращается в погоню
    if (typeof c.pacifyPhoto === 'function') c.pacifyPhoto();
    else c.photoPacified = true;
    const face = c.getFaceWorld(new THREE.Vector3());
    const poseName = PP.names[poseIdx] || '';
    // Опасные позы («голова в пасть», «обнимашки») дают больше хайпа
    const poseBonus = SELFIE_POSE_BONUS[poseIdx] || 40;
    const pts = 300 + this.shift * 30 + poseBonus;
    this.score += pts;
    this.stats.selfies = (this.stats.selfies || 0) + 1;
    // Финальный кадр делаем до вспышки и эффектов: на нём чистый герой в позе и спящий крокодил
    this.selfiePhoto = this.takeSelfiePhoto();
    this.popup(new THREE.Vector3(c.x, 2.25 * c.worldScale + 0.5, c.z), P.selfie, 'crit', `${poseName} +${pts}`);
    this.fx.ring(face, 0xffffff, 1.25, 0.26);
    this.fx.critBurst(face, this.camera.position);
    this.sound.play('snap', { vol: 0.95, rate: 1.25, minGap: 0, pos: face });
    this.sound.play('dodge', { vol: 0.7, rate: 1.75, minGap: 0, pos: face });
    this.trauma = Math.min(1, this.trauma + 0.08);
    // Вспышка бьёт от объектива в сторону героя и крокодила: на миг светлеет вся сцена
    this.camera.getWorldDirection(_selfieMouth);
    this.flashLight.position.copy(this.camera.position).addScaledVector(_selfieMouth, 0.22);
    this.flashLight.position.y += 0.28;
    this.flashLight.intensity = SELFIE_FLASH_I;
    this.flashLight.visible = true;
    this.selfieFlash = 1;
    this.clipPulse(0.55, '#ffffff', 'selfie');
    this.operatorSay('selfie');
    this.pushChat(`${P.selfie} ${poseName}`, true);
    // Держим позу и вид со стороны ещё немного: видно вспышку и оператора
    sp.done = true;
    sp.hold = SELFIE_SHOT_HOLD;
    sp.t = 0;
    return true;
  }

  /**
   * Спрятать на время снимка то, чего не должно быть в кадре: оператора, лопату от первого
   * лица, кольца ударных волн, круги атаки крокодилов и кольца гнезда с яйцами.
   * Возвращает список [объект, прежняя видимость] для восстановления.
   */
  _hideForPhoto() {
    const saved = [];
    const hide = (o) => {
      if (o && o.visible) {
        saved.push([o, o.visible]);
        o.visible = false;
      }
    };
    if (this.friend && this.friend.group) hide(this.friend.group);
    if (this.viewmodel && this.viewmodel.root) hide(this.viewmodel.root);
    if (this.eggCarryRig) hide(this.eggCarryRig);
    if (this.fx && this.fx.rings) for (const r of this.fx.rings) hide(r.mesh);
    for (const c of this.crocs) {
      hide(c.alertRing);
      hide(c.visionCone);
    }
    if (this.eggNest) hide(this.eggNest.ring);
    for (const eg of this.eggs) hide(eg.ring);
    return saved;
  }

  /** Финальный снимок селфи-режима: центральный кадр 9:16 с основной камеры, JPEG 720x1280. */
  takeSelfiePhoto() {
    if (typeof document === 'undefined') return null;
    const renderer = this.renderer;
    const cam = this.camera;
    if (!renderer || !renderer.domElement || !cam) return null;
    const saved = this._hideForPhoto();
    // Ночной кадр со вспышкой: на время рендера снимка поднимаем экспозицию и включаем
    // мощный импульс света у камеры, иначе на фото остаётся чёрный квадрат
    const savedExp = renderer.toneMappingExposure;
    const fl = this.flashLight;
    const flInt = fl.intensity;
    const flVis = fl.visible;
    const flPos = fl.position.clone();
    cam.getWorldDirection(_selfieMouth);
    fl.position.copy(cam.position).addScaledVector(_selfieMouth, 0.2);
    fl.position.y += 0.3;
    fl.intensity = SELFIE_FLASH_PHOTO_I;
    fl.visible = true;
    renderer.toneMappingExposure = Math.max(savedExp, 1.04) * SELFIE_FLASH_PHOTO_EXP;
    const gl = renderer.domElement;
    const sw = gl.width;
    const sh = gl.height;
    const pr = renderer.getPixelRatio() || 1;
    const savedAspect = cam.aspect;
    const scissorWas = renderer.getScissorTest();
    try {
      if (!sw || !sh) return null;
      const cw = Math.max(1, Math.round(Math.min(sw, (sh * 9) / 16)));
      const ch = Math.max(1, Math.round(Math.min(sh, (sw * 16) / 9)));
      // Рендерим сразу вертикальный кадр 9:16: камера получает вертикальный aspect,
      // а сцена рисуется в нижний левый угол буфера, откуда забираем готовый кадр
      cam.aspect = 9 / 16;
      cam.updateProjectionMatrix();
      renderer.setScissorTest(true);
      renderer.setViewport(0, 0, cw / pr, ch / pr);
      renderer.setScissor(0, 0, cw / pr, ch / pr);
      renderer.render(this.scene, cam);
      // Снимок крупнее прежнего (720x1280), чтобы на экране результата он выглядел чётко
      const out = document.createElement('canvas');
      out.width = 720;
      out.height = 1280;
      const cx = out.getContext('2d');
      if (!cx) return null;
      cx.imageSmoothingEnabled = true;
      cx.imageSmoothingQuality = 'high';
      // В WebGL-буфере кадр лежит внизу, поэтому берём полосу от sh - ch
      cx.drawImage(gl, 0, sh - ch, cw, ch, 0, 0, 720, 1280);
      return out.toDataURL('image/jpeg', 0.92);
    } catch {
      return null;
    } finally {
      for (const [o, v] of saved) o.visible = v;
      fl.position.copy(flPos);
      fl.intensity = flInt;
      fl.visible = flVis;
      renderer.toneMappingExposure = savedExp;
      cam.aspect = savedAspect;
      cam.updateProjectionMatrix();
      renderer.setScissorTest(scissorWas);
      if (sw && sh) renderer.setViewport(0, 0, sw / pr, sh / pr);
    }
  }

  /** Общее состояние цели для HUD и условия победы. */
  objectiveState() {
    if (this.gameMode === 'eggs') {
      const total = this.eggsTotal || 0;
      const rem = this.eggsLeft();
      return { remaining: rem, total, progress: total ? Math.round(((total - rem) / total) * 100) : 0 };
    }
    if (this.gameMode === 'selfie') {
      // Одна финальная фотография за смену: цель либо ждёт кадра, либо уже выполнена
      const done = !!(this.selfieTarget && this.selfieTarget.selfieDone);
      return { remaining: done ? 0 : 1, total: 1, progress: done ? 100 : 0 };
    }
    const remaining = this.landCount();
    const total = this.crocs.length;
    return { remaining, total, progress: total ? Math.round(((total - remaining) / total) * 100) : 0 };
  }

  objectiveDone() {
    if (this.gameMode === 'eggs') return !!this.eggsTotal && this.eggsLeft() === 0;
    if (this.gameMode === 'selfie') return !!(this.selfieTarget && this.selfieTarget.selfieDone);
    return this.landCount() === 0;
  }

  /** Короткий отказ, когда в выбранном режиме это действие не работает. */
  modeBlocked(which, pos = null) {
    const P = TEXTS.modes.popups;
    const word = which === 'onlySand' ? P.onlySand : which === 'onlyPoop' ? P.onlyPoop : which === 'eggHands' ? P.onlyEgg : P.onlySelfie;
    const sub = which === 'onlySand' ? P.onlySandSub : which === 'onlyPoop' ? P.onlyPoopSub : which === 'eggHands' ? P.onlyEggSub : P.onlySelfieSub;
    this.popup(pos || this.frontPopupPos(1.9), word, 'miss', sub);
    this.sound.play('swing', { vol: 0.32, rate: 1.42, minGap: 160 });
  }

  getAimedPoop() {
    if (this.pooped) return null;
    const p = this.player;
    let best = null;
    let bestScore = Infinity;
    for (const pile of this.poops) {
      if (!pile.alive) continue;
      const dx = pile.x - p.x;
      const dz = pile.z - p.z;
      const dh = Math.hypot(dx, dz);
      if (dh > POOP.range + 0.5) continue;
      const yawTo = Math.atan2(-dx, -dz);
      const dYaw = Math.abs(wrapAngle(yawTo - p.yaw));
      const pitchTo = Math.atan2(0.3 - EYE, Math.max(0.3, dh));
      const dPitch = Math.abs(pitchTo - p.pitch);
      if (dYaw > POOP.yawTol || dPitch > POOP.pitchTol) continue;
      const score = (dYaw / POOP.yawTol) ** 2 + (dPitch / POOP.pitchTol) ** 2 + dh * 0.06;
      if (score < bestScore) {
        bestScore = score;
        best = pile;
      }
    }
    return best;
  }

  clearCrocs() {
    for (const c of this.crocs) {
      c.dispose();
      if (c.labelEl) c.labelEl.remove();
    }
    this.crocs = [];
    this.selfieTarget = null;
  }

  /** Случайные точки на суше для крокодилов: каждый забег расстановка своя.
   *  Точки не в бассейне, не у забора и не на старте героя; между крокодилами
   *  держится зазор (сначала 3.4 м, в тесноте допустимо до 2.2 м). avoid — уже
   *  занятые точки (стражи гнезда), nest/nestR — круг вокруг гнезда, куда не лезем. */
  randomCrocPoints(count, opts = {}) {
    const { avoid = [], nest = null, nestR = 4.4, tries = 36, minGap = 3.4 } = opts;
    const landOk = (x, z) =>
      Math.hypot(x, z) <= ARENA.crocBound - 1.6 &&
      Math.hypot(x - ARENA.pool.x, z - ARENA.pool.z) >= ARENA.pool.r + 1.7 &&
      Math.hypot(x - ARENA.playerStart.x, z - ARENA.playerStart.z) >= 6.0 &&
      (!nest || Math.hypot(x - nest.x, z - nest.z) >= nestR);
    const pts = [];
    for (let k = 0; k < count; k++) {
      let best = null;
      let bestScore = -1;
      // Лучший из N случайных кандидатов: точки не сбиваются в кучу у бассейна
      for (let att = 0; att < tries; att++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * (ARENA.crocBound - 1.8);
        const x = Math.sin(a) * r;
        const z = Math.cos(a) * r;
        if (!landOk(x, z)) continue;
        let minD = 99;
        for (const o of avoid) minD = Math.min(minD, Math.hypot(x - o.x, z - o.z));
        for (const o of pts) minD = Math.min(minD, Math.hypot(x - o.x, z - o.z));
        if (minD > bestScore) {
          bestScore = minD;
          best = { x, z };
        }
        if (minD >= minGap) break;
      }
      if (!best) {
        // Совсем тесно (не должно случаться на арене): запасная точка с суши
        const fb = shuffled(SPAWN_POINTS).find((q) => landOk(q.x, q.z) &&
          pts.every((o) => Math.hypot(q.x - o.x, q.z - o.z) >= 1.8) &&
          avoid.every((o) => Math.hypot(q.x - o.x, q.z - o.z) >= 1.8));
        best = fb ? { x: fb.x, z: fb.z } : { x: rand(-8, 8), z: 5 };
      }
      pts.push(best);
    }
    return pts;
  }

  /** Маршрут патруля вокруг цели: три точки на суше в обход бассейна и забора. */
  buildPatrolRoute(targetPt, i = 0) {
    const pts = [];
    const ok = (x, z) => {
      if (Math.hypot(x, z) > ARENA.crocBound - 0.8) return false;
      if (Math.hypot(x - ARENA.pool.x, z - ARENA.pool.z) < ARENA.pool.r + 1.3) return false;
      if (Math.hypot(x - ARENA.playerStart.x, z - ARENA.playerStart.z) < 2.2) return false;
      for (const q of pts) if (Math.hypot(x - q.x, z - q.z) < 2.4) return false;
      return true;
    };
    const baseA = (i * 2.399) % (Math.PI * 2);
    const r0 = 4.8 + (i % 3) * 1.5;
    for (let k = 0; k < 3; k++) {
      let placed = false;
      for (let att = 0; att < 18 && !placed; att++) {
        const a = baseA + k * 2.094 + (Math.floor(att / 2) + 1) * 0.42 * (att % 2 ? 1 : -1) + rand(-0.18, 0.18);
        const rr = Math.max(2.6, r0 - Math.floor(att / 6) * 1.1);
        let x = targetPt.x + Math.sin(a) * rr;
        let z = targetPt.z + Math.cos(a) * rr;
        const pdx = x - ARENA.pool.x;
        const pdz = z - ARENA.pool.z;
        const pd = Math.hypot(pdx, pdz) || 0.001;
        const pmin = ARENA.pool.r + 1.5;
        if (pd < pmin) {
          x = ARENA.pool.x + (pdx / pd) * pmin;
          z = ARENA.pool.z + (pdz / pd) * pmin;
        }
        const cr = Math.hypot(x, z) || 0.001;
        const cmax = ARENA.crocBound - 1.0;
        if (cr > cmax) {
          x *= cmax / cr;
          z *= cmax / cr;
        }
        if (!ok(x, z)) continue;
        pts.push({ x, z });
        placed = true;
      }
    }
    if (pts.length >= 2) return pts;
    return shuffled(SPAWN_POINTS).filter((q) => Math.hypot(q.x - targetPt.x, q.z - targetPt.z) > 3.2).slice(0, 3);
  }

  populateShift(n, demo = false) {
    this.clearCrocs();

    const gm = demo ? 'normal' : this.gameMode;
    // Серия побед без гибели поднимает уровень сложности: больше крокодилов, быстрее и злее
    const streak = demo ? 0 : this.streak || 0;
    const lvl = n + streak;
    const bossDef = demo ? null : this.bossForShift(n, gm);
    this.bossDef = bossDef;
    // Режим яиц: крокодилов заметно меньше, иначе гнездо не обокрасть —
    // стражи окружают и заваливают QTE один за другим
    // Много крокодилов — только в титуле (демо); в игре число умеренное, как раньше.
    // В селфи-режиме крокодилов можно побольше, но расставляем их равномерно по вольеру.
    let count;
    let spread = null;
    if (demo) {
      count = 16;
      spread = { tries: 96, minGap: 3.0 };
    } else if (gm === 'eggs') {
      count = Math.min(3 + Math.floor((n - 1) / 2) + Math.floor(streak / 2), 7);
    } else if (gm === 'selfie') {
      count = Math.min(7 + n + Math.floor(streak / 2), 12);
      spread = { tries: 72, minGap: 3.2 };
    } else {
      count = Math.min(4 + n + Math.floor(streak / 2), 11);
    }
    // Режим яиц: первые два крокодила — охрана гнезда, они дремлют у кладки
    const guardNest = !demo && gm === 'eggs' ? this.eggNestPos || (this.eggNestPos = this.pickEggNest()) : null;
    let points;
    if (guardNest) {
      // Трое стражей у кладки (по бокам и с внутренней стороны гнезда), остальные — врассыпную
      const g1 = this.eggGuardPoint(guardNest, 1, {});
      const g2 = this.eggGuardPoint(guardNest, -1, {});
      const g3 = this.eggGuardPoint(guardNest, 0, {});
      const guards = [
        { x: g1.x, z: g1.z, guard: true },
        { x: g2.x, z: g2.z, guard: true },
        { x: g3.x, z: g3.z, guard: true },
      ];
      points = [
        ...guards,
        ...this.randomCrocPoints(Math.max(0, count - guards.length), { avoid: guards, nest: guardNest, nestR: 4.6 }),
      ].slice(0, count);
    } else {
      // Каждая смена — новая расстановка: крокодилы не стоят по одним и тем же точкам
      points = this.randomCrocPoints(count, spread || {});
    }

    const names = shuffled(CROC_NAMES);
    const baseHp = 3 + Math.floor((lvl - 1) / 2);
    const bossIndex = bossDef ? 0 : -1;
    // Селфи-режим: один крокодил со звездой - цель съёмки, он спит. Остальные - бодрствующие
    // патрульные с конусом зрения: к цели надо пробраться мимо них и не попасться на глаза
    const selfieMode = !demo && gm === 'selfie';
    const targetIdx = selfieMode ? Math.floor(Math.random() * count) : -1;
    const targetPt = targetIdx >= 0 ? points[targetIdx] : null;

    const hooks = {
      onBite: (c, dmg) => this.handleBite(c, dmg),
      onDive: (c) => this.handleDive(c),
      onAggro: (c) => {
        if (this.mode === 'playing') this.sound.play('hiss', { vol: 0.62, rate: rand(1.04, 1.18), minGap: 180, pos: c });
      },
      onWindup: (c) => {
        if (this.mode === 'playing') this.sound.play('hiss', { vol: 1.0, rate: rand(0.9, 1.02), minGap: 0, pos: c });
      },
      onSnap: (c) => {
        if (this.mode === 'playing') this.sound.play('snap', { vol: 1.0, minGap: 0, pos: c });
      },
      onRecover: (c) => {
        if (this.mode !== 'playing') return;
        // Тик только если промах рядом с игроком: далеко идущие крокодилы не спамят звуком
        const p = this.player;
        if (Math.hypot(c.x - p.x, c.z - p.z) > 8.5) return;
        const grp = c.isBoss ? 0.7 : 1;
        this.sound.synthCritCue({ vol: 0.62 * grp, rate: grp });
      },
      onLungeMiss: (c) => this.handleLungeMiss(c),
      onLunge: (c) => this.handleLunge(c),
      onStir: (c) => this.handleStir(c),
      onEnrage: (c) => {
        if (this.mode !== 'playing') return;
        const P = TEXTS.popups;
        const face = c.getFaceWorld(new THREE.Vector3());
        this.popup(face, P.bossRage, 'fear', P.bossRageSub);
        this.pushChat(P.bossRageToast, true);
        this.fx.ring(face, 0xff5d47, 2.4, 0.4);
        this.sound.play('hiss', { vol: 0.95, rate: 0.78, minGap: 0, pos: face });
        this.trauma = Math.min(1, this.trauma + 0.45);
        this.clipPulse(0.7, '#ff5d47', 'crit');
      },
      // Правила боссов: у Клавдии, пока жив хоть один детишка, не работает никакой урон
      kidsAlive: (parent) => {
        for (const c of this.crocs) {
          if (c === parent || !c.isKid || c.parentBoss !== parent) continue;
          if (!c.inPool && !c.defeated && c.state !== 'flee' && c.state !== 'dive' && c.state !== 'swim') return true;
        }
        return false;
      },
    };

    for (let i = 0; i < count; i++) {
      const p = points[i];
      const isBoss = i === bossIndex;
      const def = isBoss ? bossDef : null;
      const hp = isBoss
        ? baseHp + 2 + Math.ceil(((def && def.hpBonus) || 3) / 2) + Math.min(4, Math.floor(streak / 2))
        : baseHp;
      const name = isBoss && def ? def.name : names[i % names.length];
      const isGuard = !!p.guard;
      const isTarget = i === targetIdx;
      const isPatrol = selfieMode && !isTarget;
      // Стражи смотрят от гнезда в стороны, остальные лежат развёрнутыми как попало
      const yaw = isGuard && guardNest
        ? Math.atan2(p.x - guardNest.x, p.z - guardNest.z) + rand(-0.3, 0.3)
        : Math.random() * Math.PI * 2;
      const fast = !!(def && def.chase > 1.1);

      const croc = new Crocodile(this.scene, {
        id: i,
        name,
        isBoss,
        hp,
        x: p.x,
        z: p.z,
        yaw,
        color: isBoss ? (def && def.color) || 0x4b652f : CROC_PALETTE[i % CROC_PALETTE.length],
        sizeScale: isBoss ? (def && def.size) || 1.2 : rand(0.85, 1.15),
        hasHorns: isBoss ? (def && def.horns) ?? true : Math.random() < 0.4,
        scuteRows: isBoss ? (def && def.scutes) || 2 : Math.random() < 0.5 ? 1 : 2,
        hueShift: isBoss ? 0 : rand(-0.08, 0.08),
        // Режим яиц: стражи гнезда быстрее обычных крокодилов, но медленнее героя (4.6):
        // пока герой бежит с яйцом, от них можно оторваться, а не стоять в вечном QTE
        chaseSpeed:
          gm === 'eggs' && isGuard
            ? Math.min(3.9, 3.45 + lvl * 0.05)
            : (2.0 + lvl * 0.08) * (def ? def.chase || 1 : 1) * (gm === 'eggs' ? 1.22 : 1),
        // Убегает чуть медленнее игрока (4.6), чтобы его можно было догнать и хлопнуть ещё раз
        fleeSpeed: Math.min(4.3, 3.85 + lvl * 0.05),
        turnSpeed: gm === 'eggs' && isGuard ? 1.8 + lvl * 0.04 : (1.2 + lvl * 0.03) * (fast ? 1.15 : 1),
        // Замах не короче 0.72 с: крокодил сначала пугает и даёт время среагировать
        windupTime: Math.max(0.72, (1.08 - (lvl - 1) * 0.03) * (def ? def.windup || 1 : 1)),
        recoverTime: Math.max(0.62, 1.08 - (lvl - 1) * 0.03),
        lungeDur: 0.28,
        lungeSpeed: (12.6 + lvl * 0.16) * (def ? def.lunge || 1 : 1),
        biteDamage: Math.min(62, (30 + (lvl - 1) * 1.6) * (def ? def.bite || 1 : 1)),
        aggroRadius:
          gm === 'eggs' ? Math.min(9.5, 7.6 + (lvl - 1) * 0.16) : Math.min(11.5, 8.2 + (lvl - 1) * 0.25),
        night: this.night,
        isGuard,
        noFlee: gm === 'eggs',
        armor: !!(def && def.armor),
        bossId: def ? def.id : '',
        // Правила боссов (how_zahuyar)
        sandMouthOnly: !!(def && def.id === 'gena'),
        broodGuard: !!(def && def.id === 'klavdia'),
        dozesOff: !!(def && def.id === 'zina'),
        awayDist: BOSS_RULES.zina.awayDist,
        awayTime: BOSS_RULES.zina.awayTime,
        sleepy: isGuard ? true : isPatrol ? false : isTarget ? true : undefined,
        patrol: isPatrol,
        patrolPts: isPatrol ? this.buildPatrolRoute(targetPt, i) : null,
        // Стражи, патрульные и боссы с закрытой пастью, цель селфи — с разинутой;
        // остальные сами случайно то приоткроют пасть, то закроют (рандомит конструктор)
        openMouth: isGuard || isPatrol || this.night ? false : isTarget ? true : isBoss ? false : undefined,
        hooks,
      });

      if (isTarget) croc.selfieTarget = true;
      this.crocs.push(croc);
      this.createCrocLabel(croc);
      if (isTarget) {
        const nm = croc.labelEl && croc.labelEl.querySelector('.croc-label__name');
        if (nm) nm.textContent = `★ ${croc.name}`;
      }
    }
    // Клавдия выходит не одна: вокруг неё трое крокодилят. Пока они живы, мать не пробить
    const brood = this.crocs.find((c) => c.broodGuard);
    if (brood && bossDef && bossDef.id === 'klavdia') {
      const K = BOSS_RULES.klavdia;
      for (let k = 0; k < K.kids; k++) {
        const a = (k / K.kids) * Math.PI * 2 + rand(-0.25, 0.25);
        let kx = brood.x + Math.sin(a) * 2.5;
        let kz = brood.z + Math.cos(a) * 2.5;
        // Не в бассейн, не за забор и не на старт героя
        const pdx = kx - ARENA.pool.x;
        const pdz = kz - ARENA.pool.z;
        const pd = Math.hypot(pdx, pdz) || 0.001;
        const pmin = ARENA.pool.r + 1.4;
        if (pd < pmin) {
          kx = ARENA.pool.x + (pdx / pd) * pmin;
          kz = ARENA.pool.z + (pdz / pd) * pmin;
        }
        const cr = Math.hypot(kx, kz) || 0.001;
        const cmax = ARENA.crocBound - 1.2;
        if (cr > cmax) {
          kx *= cmax / cr;
          kz *= cmax / cr;
        }
        const sdx = kx - ARENA.playerStart.x;
        const sdz = kz - ARENA.playerStart.z;
        const sd = Math.hypot(sdx, sdz) || 0.001;
        if (sd < 3.0) {
          kx = ARENA.playerStart.x + (sdx / sd) * 3.0;
          kz = ARENA.playerStart.z + (sdz / sd) * 3.0;
        }
        const kid = new Crocodile(this.scene, {
          id: count + k,
          name: TEXTS.popups.kidName + ' ' + (k + 1),
          isKid: true,
          parentBoss: brood,
          hp: K.kidHp,
          x: kx,
          z: kz,
          yaw: Math.atan2(ARENA.playerStart.x - kx, ARENA.playerStart.z - kz) + rand(-0.3, 0.3),
          color: CROC_PALETTE[(count + k) % CROC_PALETTE.length],
          sizeScale: K.kidSize,
          hasHorns: false,
          scuteRows: 1,
          hueShift: rand(-0.05, 0.05),
          chaseSpeed: (2.0 + lvl * 0.08) * 0.92,
          fleeSpeed: Math.min(4.3, 3.85 + lvl * 0.05),
          turnSpeed: 1.2 + lvl * 0.03,
          windupTime: Math.max(0.72, 1.08 - (lvl - 1) * 0.03),
          recoverTime: Math.max(0.62, 1.08 - (lvl - 1) * 0.03),
          lungeDur: 0.28,
          lungeSpeed: 12.6 + lvl * 0.16,
          biteDamage: Math.min(62, (30 + (lvl - 1) * 1.6) * (bossDef.bite || 1) * K.kidBite),
          aggroRadius: K.kidAggro,
          night: this.night,
          hooks,
        });
        this.crocs.push(kid);
        this.createCrocLabel(kid);
      }
    }
    if (selfieMode && this.crocs[targetIdx]) {
      this.selfieTarget = this.crocs[targetIdx];
    }
  }

  createCrocLabel(croc) {
    const el = document.createElement('div');
    el.className = `croc-label${croc.isBoss ? ' is-boss' : ''}`;

    const nameEl = document.createElement('div');
    nameEl.className = 'croc-label__name';
    nameEl.textContent = `${croc.isBoss ? '★ ' : ''}${croc.name}`;

    const pipsEl = document.createElement('div');
    pipsEl.className = 'croc-label__pips';
    const pips = [];
    for (let i = 0; i < croc.maxHp; i++) {
      const pip = document.createElement('span');
      pip.className = 'croc-label__pip is-on';
      pipsEl.appendChild(pip);
      pips.push(pip);
    }

    const critEl = document.createElement('div');
    critEl.className = 'croc-label__crit';
    critEl.textContent = TEXTS.hud.labels.crit;

    const statusEl = document.createElement('div');
    statusEl.className = 'croc-label__status';

    el.append(nameEl, pipsEl, critEl, statusEl);
    this.dom.crocLabels.appendChild(el);

    croc.labelEl = el;
    croc.labelPips = pips;
    croc.labelCrit = critEl;
    croc.labelStatus = statusEl;
    croc.labelSig = '';
  }

  // ============================================================
  //  ВВОД
  // ============================================================

  isLocked() {
    return document.pointerLockElement === this.renderer.domElement;
  }

  lockPointer() {
    if (window.__krokopata?.runs?.open) return;
    if (this.isLocked()) return;
    try {
      const res = this.renderer.domElement.requestPointerLock();
      if (res && typeof res.catch === 'function') res.catch(() => {});
    } catch {
      /* мышь можно вести и без захвата */
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        /* ignore */
      }
    }
  }

  /** Телефон: игра уже развёрнута на весь экран? */
  isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  /**
   * Телефон: развернуть игру на весь экран по первому же касанию.
   * Браузер разрешает requestFullscreen только из жеста пользователя, поэтому метод
   * зовётся из обработчиков touchend и click. Если браузер фуллскрин не умеет
   * (например, Safari на iPhone), тихо остаёмся в окне: вёрстка уже подстроена под него.
   */
  enterFullscreen() {
    if (!this.mobile || this.isFullscreen()) return;
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    try {
      const res = req.call(el);
      if (res && typeof res.catch === 'function') res.catch(() => {});
    } catch {
      /* играем в окне */
    }
  }

  /** В полном экране просим альбомную ориентацию, чтобы телефон не пришлось крутить вручную. */
  lockLandscape() {
    try {
      const so = window.screen && window.screen.orientation;
      if (!so || typeof so.lock !== 'function') return;
      const res = so.lock('landscape');
      if (res && typeof res.catch === 'function') res.catch(() => {});
    } catch {
      /* систему не переспорить, оверлей «поверни телефон» подскажет */
    }
  }

  /** Привести кнопки звука в соответствие с сохранёнными/текущими настройками. */
  syncAudioButtons() {
    const d = this.dom;
    const muted = this.sound.muted;
    d.muteBtn.textContent = muted ? '🔇' : '🔊';
    d.muteBtn.setAttribute('aria-label', muted ? TEXTS.a11y.muteOn : TEXTS.a11y.muteOff);
    d.muteBtn.classList.toggle('is-muted', muted);
    const musicMuted = this.sound.musicMuted;
    d.musicBtn.textContent = musicMuted ? '🔇' : '🎵';
    d.musicBtn.setAttribute('aria-label', musicMuted ? TEXTS.a11y.musicOn : TEXTS.a11y.musicOff);
    d.musicBtn.classList.toggle('is-muted', musicMuted);
  }

  toggleMute() {
    const muted = this.sound.toggleMute();
    if (muted) {
      this.operatorShutUp();
      if (this.trailer && this.trailer.active) this.trailer._shutUp();
    }
    this.syncAudioButtons();
  }

  toggleMusic() {
    this.sound.toggleMusic();
    this.syncAudioButtons();
  }

  bindUI() {
    const d = this.dom;
    this.syncAudioButtons();

    // Музыка играет с самого начала (п.15): первый же жест на странице, даже на титуле
    // (тап, клик или клавиша), будит AudioContext, и цикл music.mp3 стартует сразу.
    const unlockOnGesture = () => this.sound.unlock();
    for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) {
      document.addEventListener(ev, unlockOnGesture, { capture: true, passive: true });
    }

    // Пасхалка на титуле: клик или тап по крокодилу на фоне меню взрывает его
    let titleDown = null;
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (window.__krokopata?.runs?.open) return;
        if (this.mode !== 'title' || this.isGuideOpen()) return;
        if (e.button != null && e.button !== 0) return;
        const t = e.target;
        if (t && t.closest && t.closest('button, a, input, select, textarea, label, .title-content, .controls-panel, .screen--modal, .trailer')) return;
        titleDown = { x: e.clientX, y: e.clientY, id: e.pointerId };
      },
      true
    );
    window.addEventListener(
      'pointerup',
      (e) => {
        const down = titleDown;
        titleDown = null;
        if (window.__krokopata?.runs?.open) return;
        if (!down || this.mode !== 'title' || this.isGuideOpen()) return;
        if (e.pointerId != null && down.id != null && e.pointerId !== down.id) return;
        if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 16) return;
        this.tryTitleCrocBoom(e.clientX, e.clientY);
      },
      true
    );
    window.addEventListener('pointercancel', () => { titleDown = null; }, true);

    d.btnStart.addEventListener('click', () => {
      this.sound.unlock();
      this.startNewGame({ intro: true });
    });
    // Кнопка запуска — всё название «КРОКОПАТА» с треугольником: клик по любой его части стартует игру
    const titleLogo = document.querySelector('.logo');
    titleLogo?.addEventListener('click', (e) => {
      if (e.target === d.btnStart || d.btnStart.contains(e.target)) return;
      d.btnStart.click();
    });
    d.btnHelp.addEventListener('click', () => {
      const open = d.controlsPanel.classList.toggle('hidden') === false;
      d.btnHelp.setAttribute('aria-expanded', open ? 'true' : 'false');
      d.controlsPanel.closest('.screen')?.classList.toggle('is-controls-open', open);
    });
    d.btnGuide?.addEventListener('click', () => this.openGuide());
    d.btnGuideClose?.addEventListener('click', () => this.closeGuide());
    d.btnTrailer?.addEventListener('click', () => {
      this.sound.unlock();
      this.startTrailer();
    });
    d.screenGuide?.addEventListener('click', (e) => {
      // Клик или тап по затемнению вокруг окна закрывает справку
      if (e.target === d.screenGuide) this.closeGuide();
    });
    d.csNext.addEventListener('click', () => this.advanceCutscene());
    d.csSkip.addEventListener('click', () => this.endCutscene(true));
    d.screenCutscene.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('button')) return;
      this.advanceCutscene();
    });
    d.btnResume.addEventListener('click', () => this.resume());
    // Пауза на телефоне: на компьютере для этого есть Esc и P
    d.btnPauseMobile?.addEventListener('click', () => this.pause());
    d.btnPauseRestart.addEventListener('click', () => {
      this.sound.unlock();
      this.startNewGame({ intro: true });
    });
    d.btnPauseMenu.addEventListener('click', () => this.toMenu());
    this.renderClipCamPicker();
    d.btnNext.addEventListener('click', () => this.nextShift());
    d.btnRetry.addEventListener('click', () => {
      this.sound.unlock();
      this.startNewGame({ intro: true });
    });
    d.btnMenu.addEventListener('click', () => this.toMenu());
    d.btnGoMenu.addEventListener('click', () => this.toMenu());
    d.btnWatchRes?.addEventListener('click', () => this.openClip('result'));
    d.btnWatchGo?.addEventListener('click', () => this.openClip('gameover'));
    d.btnClipClose?.addEventListener('click', () => this.closeClip());
    // QTE можно нажать и прямо по кольцу: кликом на компьютере или тапом на телефоне
    const pressQte = (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.sound.unlock();
      this.tryQte();
    };
    d.qteOverlay?.addEventListener('mousedown', pressQte);
    d.qteOverlay?.addEventListener('touchstart', pressQte, { passive: false });
    // Портрет на телефоне: оверлей с просьбой повернуть, игру ставим на паузу
    this.updateOrientation();
    window.addEventListener('resize', () => this.updateOrientation());
    window.addEventListener('orientationchange', () => this.updateOrientation());
    window.visualViewport?.addEventListener('resize', () => this.updateOrientation());
    if (window.matchMedia) {
      const mq = window.matchMedia('(orientation: portrait)');
      if (mq.addEventListener) mq.addEventListener('change', () => this.updateOrientation());
      else if (mq.addListener) mq.addListener(() => this.updateOrientation());
    }
    // Телефон: первое же касание разворачивает игру на весь экран (п.14).
    // Слушаем и touchend (кнопки с preventDefault на touchstart не дают click), и click.
    if (this.mobile) {
      const goFull = () => this.enterFullscreen();
      document.addEventListener('touchend', goFull, { capture: true, passive: true });
      document.addEventListener('click', goFull, true);
      const onFullscreen = () => {
        this.updateOrientation();
        if (this.isFullscreen()) this.lockLandscape();
        window.dispatchEvent(new Event('resize'));
      };
      document.addEventListener('fullscreenchange', onFullscreen);
      document.addEventListener('webkitfullscreenchange', onFullscreen);
    }
    d.muteBtn.addEventListener('click', () => {
      this.sound.unlock();
      this.toggleMute();
    });
    d.musicBtn.addEventListener('click', () => {
      this.sound.unlock();
      this.toggleMusic();
    });

    // Звук нажатия для всех кнопок меню и модалок: один общий слушатель в фазе захвата,
    // чтобы щелчок успел прозвучать до перехода на другой экран. Кнопки удара и песка
    // на телефоне не трогаем: у них свой звук действия.
    document.addEventListener(
      'click',
      (e) => {
        const target = e.target && e.target.closest ? e.target.closest('button, a.btn') : null;
        if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;
        if (target.matches('#btnSwing')) return;
        this.sound.uiClick({ big: target.classList.contains('btn--primary') });
      },
      true
    );

    document.addEventListener('pointerlockchange', () => {
      if (this.isLocked()) {
        this.everLocked = true;
        this.lockAcquiredAt = performance.now();
      } else if (
        this.mode === 'playing' &&
        this.everLocked &&
        performance.now() - this.lockAcquiredAt > 350 &&
        !(this.gameMode === 'selfie' && this.selfiePose)
      ) {
        // Короткий сбой захвата мыши (встроенный предпросмотр, iframe) не должен ставить игру на паузу
        this.pause();
      }
    });
    document.addEventListener('pointerlockerror', () => {
      /* просто играем без захвата мыши */
    });

    document.addEventListener('mousemove', (e) => {
      // Открыта студия прогонов: ввод идёт в неё, игра не должна крутить камеру
      if (window.__krokopata?.runs?.open) return;
      // Во время QTE камера кинематографичная, обзор мышью отключён
      if (this.mode !== 'playing' || this.qte) return;
      // Пока герой позирует, камерой командует оператор: мышью вид не сбиваем
      if (this.gameMode === 'selfie' && this.selfiePose) return;
      const mx = e.movementX || 0;
      const my = e.movementY || 0;
      if (mx === 0 && my === 0) return;
      if (!this.isLocked() && e.target && e.target.closest && e.target.closest('button')) return;
      const p = this.player;
      p.yaw -= mx * 0.0022;
      p.pitch = clamp(p.pitch - my * 0.0021, -1.15, 0.9);
      this.swayX = clamp(this.swayX + mx, -45, 45);
      this.swayY = clamp(this.swayY + my, -45, 45);
      // Резкое движение мыши качает яйцо на лопате (мини-игра «не урони»)
      if (this.carriedEgg) this.eggMouseDX += mx;
    });

    document.addEventListener('mousedown', (e) => {
      if (window.__krokopata?.runs?.open) return;
      if (this.mode !== 'playing') return;
      if (e.target && e.target.closest && e.target.closest('button')) return;
      // Во время QTE игрок ничего не контролирует: ЛКМ только отвечает на уворот
      if (this.qte) {
        e.preventDefault();
        if (e.button === 0) this.pressAction();
        return;
      }
      if (e.button !== 0) return;
      e.preventDefault();
      // В селфи-позе мышь свободна: выбирает позы и жмёт кнопку кадра, захват не возвращаем
      const posingSelfie = this.gameMode === 'selfie' && !!this.selfiePose;
      if (!this.isLocked() && !posingSelfie) this.lockPointer();
      // Одна кнопка на всё: удар, песок или бросок по ситуации. Зажатая ЛКМ продолжает махать
      if (this.pressAction() === 'swing') this.attackHeld = true;
      else this.attackHeld = false;
    });

    document.addEventListener('mouseup', (e) => {
      if (window.__krokopata?.runs?.open) return;
      if (e.button === 0) this.attackHeld = false;
    });

    document.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('keydown', (e) => {
      // Студия прогонов сама ловит клавиши в capture-фазе; сюда ввод не пропускаем
      if (window.__krokopata?.runs?.open) return;
      const code = e.code;
      const keyMap = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'w', ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd' };
      if (keyMap[code]) {
        if (this.mode === 'playing' && !this.qte) {
          e.preventDefault();
          this.keys[keyMap[code]] = true;
        }
        return;
      }
      if (e.repeat) return;

      // Открыт ролик для TikTok: Enter и Пробел не должны перелистывать дубль за спиной
      if (this.clipOpen) {
        if (code === 'Escape') {
          e.preventDefault();
          this.closeClip();
        }
        return;
      }

      // Открыта справка: Esc и Enter закрывают её, а не запускают эфир
      if (this.isGuideOpen()) {
        if (code === 'Escape' || code === 'Enter' || code === 'NumpadEnter') {
          e.preventDefault();
          this.closeGuide();
        }
        return;
      }

      // Идёт трейлер: Enter и Пробел листают по одной реплике, Esc выводит в меню
      if (this.mode === 'trailer') {
        if (code === 'Escape') {
          e.preventDefault();
          this.closeTrailer();
        } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
          e.preventDefault();
          if (this.trailer && this.trailer.ended) {
            this.closeTrailer();
            this.sound.unlock();
            this.startNewGame({ intro: true });
          } else if (this.trailer) {
            this.trailer.next();
          }
        } else if (code === 'KeyM') {
          this.toggleMute();
        }
        return;
      }

      if (this.mode === 'cutscene') {
        if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
          e.preventDefault();
          this.advanceCutscene();
        } else if (code === 'Escape') {
          e.preventDefault();
          this.endCutscene(true);
        } else if (code === 'KeyM') {
          this.toggleMute();
        }
        return;
      }

      if (code === 'Space') {
        // Свободного рывка нет, а QTE теперь только на ЛКМ: Пробел в игре ничего не делает,
        // кроме селфи-режима: там он мгновенно делает кадр
        if (this.mode === 'playing') {
          e.preventDefault();
          if (this.gameMode === 'selfie' && this.selfiePose && !this.selfiePose.done) this.completeSelfie(this.selfiePose.croc);
        }
        return;
      }

      // Селфи-режим: пока герой позирует, Q/E и 1-6 переключают позу (после кадра поза замирает)
      if (this.mode === 'playing' && this.gameMode === 'selfie' && this.selfiePose && !this.selfiePose.done) {
        if (code === 'KeyQ') {
          e.preventDefault();
          this.cycleSelfiePose(-1);
          return;
        }
        if (code === 'KeyE') {
          e.preventDefault();
          this.cycleSelfiePose(1);
          return;
        }
        if (/^Digit[1-9]$/.test(code)) {
          e.preventDefault();
          this.setSelfiePose(Number(code.slice(5)) - 1);
          return;
        }
      }

      if (code === 'Escape') {
        if (this.mode === 'playing') {
          e.preventDefault();
          this.pause();
        } else if (this.mode === 'paused') {
          e.preventDefault();
          this.resume();
        }
        return;
      }

      if (code === 'KeyP') {
        if (this.mode === 'playing') {
          e.preventDefault();
          this.pause();
        } else if (this.mode === 'paused') {
          e.preventDefault();
          this.resume();
        }
        return;
      }

      if (code === 'Enter' || code === 'NumpadEnter') {
        if (this.mode === 'title') {
          e.preventDefault();
          this.sound.unlock();
          this.startNewGame({ intro: true });
        } else if (this.mode === 'result') {
          e.preventDefault();
          this.nextShift();
        } else if (this.mode === 'gameover') {
          e.preventDefault();
          this.sound.unlock();
          this.startNewGame({ intro: true });
        } else if (this.mode === 'paused') {
          e.preventDefault();
          this.resume();
        }
        return;
      }

      if (code === 'KeyM') this.toggleMute();
    });

    document.addEventListener('keyup', (e) => {
      if (window.__krokopata?.runs?.open) return;
      const keyMap = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'w', ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd' };
      if (keyMap[e.code]) this.keys[keyMap[e.code]] = false;
    });

    window.addEventListener('blur', () => {
      clearKeys(this.keys);
      this.attackHeld = false;
    });

    // Мобильное управление
    if (this.mobile && d.joyBase) {
      const joyBase = d.joyBase;
      const joyKnob = d.joyKnob;
      const radius = 40;
      let joyTouch = null;
      let joyVec = { x: 0, y: 0 };

      const setJoy = (clientX, clientY) => {
        const rect = joyBase.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const len = Math.hypot(dx, dy);
        if (len > radius) {
          dx = (dx / len) * radius;
          dy = (dy / len) * radius;
        }
        joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        joyVec = { x: dx / radius, y: dy / radius };
        // Map to keys
        this.keys.w = joyVec.y < -0.35;
        this.keys.s = joyVec.y > 0.35;
        this.keys.a = joyVec.x < -0.35;
        this.keys.d = joyVec.x > 0.35;
      };

      const resetJoy = () => {
        joyKnob.style.transform = '';
        joyVec = { x: 0, y: 0 };
        // Движение сбрасываем
        this.keys.w = false;
        this.keys.a = false;
        this.keys.s = false;
        this.keys.d = false;
        joyTouch = null;
      };

      joyBase.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (joyTouch !== null) return;
        joyTouch = e.changedTouches[0].identifier;
        setJoy(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }, { passive: false });
      joyBase.addEventListener('touchmove', (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier === joyTouch) setJoy(t.clientX, t.clientY);
        }
      }, { passive: false });
      joyBase.addEventListener('touchend', (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === joyTouch) resetJoy();
        }
      });
      joyBase.addEventListener('touchcancel', resetJoy);

      // Обзор пальцем по полю: свайп крутит камеру, как мышь на компьютере
      const canvasEl = this.renderer.domElement;
      let lookId = null;
      let lookX = 0;
      let lookY = 0;
      canvasEl.addEventListener('touchstart', (e) => {
        if (this.mode !== 'playing' || this.qte) return;
        for (const t of e.changedTouches) {
          if (lookId === null) {
            lookId = t.identifier;
            lookX = t.clientX;
            lookY = t.clientY;
          }
        }
      }, { passive: true });
      canvasEl.addEventListener('touchmove', (e) => {
        if (this.mode !== 'playing' || this.qte || lookId === null) return;
        if (this.gameMode === 'selfie' && this.selfiePose) return;
        for (const t of e.changedTouches) {
          if (t.identifier !== lookId) continue;
          const mx = t.clientX - lookX;
          const my = t.clientY - lookY;
          lookX = t.clientX;
          lookY = t.clientY;
          const p = this.player;
          p.yaw -= mx * 0.0062;
          p.pitch = clamp(p.pitch - my * 0.0052, -1.15, 0.9);
          this.swayX = clamp(this.swayX + mx * 0.8, -45, 45);
          this.swayY = clamp(this.swayY + my * 0.8, -45, 45);
          if (this.carriedEgg) this.eggMouseDX += mx * 0.9;
        }
        e.preventDefault();
      }, { passive: false });
      const endLook = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === lookId) lookId = null;
        }
      };
      canvasEl.addEventListener('touchend', endLook);
      canvasEl.addEventListener('touchcancel', endLook);

      // Кнопка лопаты на телефоне: одна на всё, как ЛКМ на компьютере.
      // В QTE она же становится кнопкой уворота (pressAction сам вызывает tryQte) и остаётся на месте.
      if (d.btnSwing) d.btnSwing.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this.sound.unlock();
        if (this.mode !== 'playing') return;
        this.pressAction();
      }, { passive: false });
    }
  }

  // ============================================================
  //  УПРАВЛЕНИЕ СОСТОЯНИЯМИ
  // ============================================================

  startNewGame(opts = {}) {
    this.closeGuide();
    this.resetClip();
    this.run = { bonks: 0, crits: 0, sandHits: 0, sent: 0, hitsTaken: 0, bestCombo: 0, time: 0, shifts: 0, poops: 0, eggs: 0, selfies: 0 };
    this.score = 0;
    this.runBest = false;
    this.streak = 0;
    this.deathStreak = 0;
    this._bossCutsceneSeen = false;
    this._nightCutsceneSeen = false;
    this._lastWeather = '';
    this.clearEggs();
    // Каждый забег начинается не со слайдов, а с живой сцены: герой лезет через забор
    this.startShift(1, { climb: true });
  }

  setTutorialContent(night) {
    const d = this.dom;
    if (!d.tutorialTitle || !d.tutorialSteps) return;
    const t = night ? TEXTS.hud.tutorial.night : TEXTS.hud.tutorial.day;
    d.tutorialTitle.textContent = t.title;
    d.tutorialSteps.innerHTML = t.stepsHtml;
  }

  startShift(n, opts = {}) {
    this.shift = n;
    this.resetTitleBoomFx();
    const gm = this.gameMode;
    const bossDef = this.bossForShift(n, gm);
    // Любое время суток и любая погода в каждом режиме; селфи всегда ночью, у боссов своя погода
    this.weather = weatherForMode(gm, n, bossDef && bossDef.weather, this._lastWeather);
    this._lastWeather = this.weather;
    this.night = isNightWeather(this.weather);
    this.poopsEnabled = gm !== 'selfie' && gm !== 'sand';
    if (this.world.setWeather) this.world.setWeather(this.weather);
    else if (this.world.setNight) this.world.setNight(this.night);
    this.mode = 'playing';
    this.cutscene = null;
    this.dom.screenCutscene.classList.add('hidden');
    if (this.app) {
      this.app.classList.remove('is-slowmo');
      this.app.classList.remove('is-super');
    }
    this.slowmoT = 0;
    this.slowmoCd = 0;
    this.slowZoom = 0;
    this.superZoom = 0;
    this.noiseT = 0;
    this.counterT = 0;
    this.qteCamK = 0;
    this.qteCamPhaseK = 0;
    this.qteSlideT = -1;
    this.qteSwingT = -1;
    this.qteDodgeT = -1;
    this.qteAimCur = 0;
    this.clearQte();
    this.attackHeld = false;
    clearKeys(this.keys);
    this.swingT = -1;
    this.swingHitDone = true;
    this.throwT = -1;
    this.pendingThrow = null;
    this.swayX = 0;
    this.swayY = 0;
    this.trauma = 0;
    this.hitStop = 0;
    this.fovPunch = 0;
    this.hurtFlash = 0;
    this.hitSlow = 0;
    this.hurtCamT = 0;
    this.hurtCamX = 0;
    this.hurtCamZ = 0;
    this.hurtCamSide = 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.projectiles = [];
    this.endPending = false;
    this.endDelay = 0;
    this.ending = null;
    this.deathT = 0;
    this.deathAnimT = 0;
    this.pendingGameoverSound = -1;
    this.deathFriendEaten = false;
    this.deathBiteT = -1;
    this.deathEater = null;
    this.deathDur = DEATH.escapeEnd;
    this._deathChat = 0;
    this._eaterPrevState = '';
    this._eaterBit = false;
    this._prevFriendPhase = '';

    this.player = this.makePlayer();
    this.shiftStartScore = this.score;
    this.stats = { time: 0, bonks: 0, crits: 0, sandHits: 0, sent: 0, hitsTaken: 0, maxCombo: 0, bonus: 0, score: 0, poops: 0, eggs: 0, selfies: 0 };
    this.pooped = false;
    this.viewmodel.setPoopLoaded(false);
    this.clearPoops();
    this.clearEggs();
    this.eggNestPos = gm === 'eggs' ? this.pickEggNest() : null;
    if (this.selfiePose) this.endSelfiePose();
    this.selfieExit = null;
    this.selfieActive = null;
    this.selfieFlash = 0;
    if (this.flashLight) {
      this.flashLight.intensity = 0;
      this.flashLight.visible = false;
    }
    if (this.dom.selfieFlash) this.dom.selfieFlash.style.opacity = '0';
    // Селфи: на старте смены выбирается нужная поза, а прошлый снимок с экрана результата убирается
    this.selfieTask = Math.floor(Math.random() * SELFIE_POSE_COUNT);
    this.selfiePhoto = null;
    this.selfiePoseIdx = 0;
    this.dom.resPhoto?.classList.add('hidden');
    this.dom.resPhotoImg?.removeAttribute('src');
    this.resetTikTok();

    // Первые секунды смены крокодилы только принюхиваются и не бросаются в атаку
    this.crocGrace = CROC_GRACE;
    this.populateShift(n, false);
    this.spawnPoops();
    if (gm === 'eggs') this.spawnEggs();

    this.fx.reset();
    this.viewmodel.reset();
    this.showFirstPersonView();

    this.dom.crocLabels.classList.remove('hidden');
    this.dom.damageFlash.style.opacity = '0';
    this.dom.lowHealth.style.opacity = '0';
    this.dom.deathShade.style.opacity = '0';
    this.dom.popups.replaceChildren();

    this.showScreen(null);
    this.setHudVisible(true);
    this.setTutorialContent(this.night);
    // Плашка-подсказка в HUD убрана: она дублировала прицел и панель лопаты.
    // Обучение осталось отдельным роликом «ОБУЧЕНИЕ» в меню.
    this.tutorialWanted = false;
    this.dom.tutorial?.classList.add('hidden');
    this.sound.setDuck(1);

    this.camera.fov = ARENA.baseFov;
    this.camera.updateProjectionMatrix();

    this._hudCache = {};
    this.updateHUD(true);
    this.climbCutscene = opts.climb ? opts.cutscene || null : null;

    // Запись ролика стартует с самого начала смены, ещё до вступительной катсцены
    this.beginClip();
    if (opts.climb) {
      this.beginClimb();
      return;
    }
    if (opts.cutscene) {
      this.beginCutscene(opts.cutscene, n);
      return;
    }
    this.operatorSay(this.night ? 'night' : 'start');
    this.lockPointer();
  }

  nextShift() {
    this.sound.unlock();
    const n = this.shift + 1;
    const gm = this.gameMode;
    const bossDef = this.bossForShift(n, gm);
    let cut = null;
    if (bossDef && !this._bossCutsceneSeen) {
      cut = 'boss';
      this._bossCutsceneSeen = true;
    } else if (gm === 'selfie' && !this._nightCutsceneSeen) {
      cut = 'night';
      this._nightCutsceneSeen = true;
    }
    // Каждая смена тоже начинается с перелаза через забор; катсцена босса или ночи идёт после него
    this.startShift(n, { climb: true, cutscene: cut });
  }

  /** Основной вид в игре: от первого лица, модель героя скрыта, лопата в руках видна. */
  showFirstPersonView() {
    if (this.avatar) this.avatar.group.visible = false;
    // В селфи-режиме лопаты нет ни в руках, ни в кадре: вид от первого лица без неё
    this.viewmodel.setVisible(this.gameMode !== 'selfie');
  }

  /** Телефон в портрете: показать «поверни телефон» и поставить игру на паузу. */
  updateOrientation() {
    const portrait = this.mobile && window.innerHeight > window.innerWidth;
    if (portrait === this.portrait) {
      if (this.app) this.app.classList.toggle('is-portrait', portrait);
      return;
    }
    this.portrait = portrait;
    if (this.app) this.app.classList.toggle('is-portrait', portrait);
    if (portrait && this.mode === 'playing') {
      // Успеваем поставить на паузу до того, как игрок начнёт тыкать в экран
      this.pause();
    }
  }

  pause() {
    if (this.mode !== 'playing') return;
    this.operatorShutUp();
    // Рекордер тоже уходит на паузу: иначе после возврата в игру клип обрывался на моменте паузы
    if (this.recorder && typeof this.recorder.pause === 'function') this.recorder.pause();
    this.mode = 'paused';
    this.attackHeld = false;
    clearKeys(this.keys);
    if (this.app) {
      this.app.classList.remove('is-slowmo');
      this.app.classList.remove('is-super');
    }
    this.slowmoT = 0;
    this.slowZoom = 0;
    this.superZoom = 0;
    this.clearQte();
    this.dom.stealthHud.classList.add('hidden');
    this.showScreen('pause');
    this.exitPointerLock();
    this.sound.setDuck(0.35);
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.sound.unlock();
    this.mode = 'playing';
    if (this.recorder && typeof this.recorder.resume === 'function') this.recorder.resume();
    this.showScreen(null);
    this.sound.setDuck(1);
    this.lockPointer();
  }

  toMenu() {
    if (this.trailer) this.trailer.stop();
    this.operatorShutUp();
    this.resetTitleBoomFx();
    this.mode = 'title';
    this.cutscene = null;
    this.dom.screenCutscene.classList.add('hidden');
    this.dom.muteBtn.classList.remove('hidden');
    this.dom.musicBtn.classList.remove('hidden');
    this.resetClip();
    if (this.recorder && typeof this.recorder.setHeadLamp === 'function') this.recorder.setHeadLamp(false);
    if (this.app) {
      this.app.classList.remove('is-slowmo');
      this.app.classList.remove('is-super');
    }
    this.slowmoT = 0;
    this.slowmoCd = 0;
    this.slowZoom = 0;
    this.superZoom = 0;
    this.noiseT = 0;
    this.counterT = 0;
    this.clearQte();
    this.attackHeld = false;
    clearKeys(this.keys);
    this.exitPointerLock();
    this.sound.setDuck(1);
    this.night = false;
    this.weather = 'sunset';
    this.throwT = -1;
    this.pendingThrow = null;
    this.qteDodgeT = -1;
    this.ending = null;
    this.streak = 0;
    this.climbCutscene = null;
    this.clearEggs();
    if (this.selfiePose) this.endSelfiePose();
    this.selfieExit = null;
    this.selfieActive = null;
    if (this.world.setWeather) this.world.setWeather('sunset');
    else if (this.world.setNight) this.world.setNight(false);
    this.clearPoops();
    this.pooped = false;
    this.viewmodel.setPoopLoaded(false);
    this.dom.stealthHud.classList.add('hidden');
    this.showScreen('title');
    this.renderModePicker();
    this.renderClipCamPicker();
    this.setHudVisible(false);
    this.hideLabels();
    this.dom.crocLabels.classList.add('hidden');
    this.viewmodel.setVisible(false);
    this.fx.reset();
    this.hideTutorial();
    this.dom.damageFlash.style.opacity = '0';
    this.dom.lowHealth.style.opacity = '0';
    this.dom.deathShade.style.opacity = '0';
    this.camera.fov = ARENA.titleFov;
    this.camera.updateProjectionMatrix();
    this.player = this.makePlayer();
    this.populateShift(1, true);
    this.resetTikTok();
    this.updateBestUI();
    this.updateFriend(0, 0);
    this.updateTitleCamera(0);
  }

  /** Какие счётчики показывать на экранах результата и гибели для каждого режима. */
  modeStatsShown(mode) {
    switch (mode) {
      case 'eggs': return { eggs: true, bonks: true };
      case 'selfie': return { selfies: true };
      case 'sand': return { sand: true };
      case 'poop': return { poops: true, bonks: true };
      default: return { bonks: true };
    }
  }

  commitShiftStats(completed) {
    this.run.poops += this.stats.poops || 0;
    this.run.bonks += this.stats.bonks;
    this.run.crits += this.stats.crits;
    this.run.sandHits += this.stats.sandHits;
    this.run.sent += this.stats.sent;
    this.run.hitsTaken += this.stats.hitsTaken;
    this.run.bestCombo = Math.max(this.run.bestCombo, this.stats.maxCombo);
    this.run.time += this.stats.time;
    this.run.eggs += this.stats.eggs || 0;
    this.run.selfies += this.stats.selfies || 0;
    if (completed) this.run.shifts += 1;
  }

  finishShift() {
    if (this.mode !== 'playing') return;
    // Победа без гибели продлевает серию: следующая смена станет сложнее
    this.streak = (this.streak || 0) + 1;
    this.clearEggs();
    if (this.selfiePose) this.endSelfiePose();
    this.selfieExit = null;
    this.selfieActive = null;
    this.clipPulse(0.95, '#50fa7b', 'win');
    // Если в момент победы другая пасть была в прыжке, QTE снимаем: иначе полоса и слоу-мо остались бы поверх финала
    this.clearQte();
    this.qteCamK = 0;
    this.qteCamPhaseK = 0;
    // Победная реплика звучит обязательно: если оператор ещё договаривает прошлую, она встанет в очередь
    this.operatorSay('win', { force: true, queue: true });
    this.mode = 'result';
    this.attackHeld = false;
    clearKeys(this.keys);
    this.exitPointerLock();
    if (this.app) {
      this.app.classList.remove('is-slowmo');
      this.app.classList.remove('is-super');
    }
    this.slowmoT = 0;
    this.slowZoom = 0;
    this.superZoom = 0;
    this.clearPoops();
    this.pooped = false;
    this.player.poopDigT = -1;
    this.player.poopProgress = 0;
    this.player.digT = -1;
    this.player.digProgress = 0;
    this.viewmodel.setPoopLoaded(false);
    this.viewmodel.setVisible(false);
    this.dom.crocLabels.classList.add('hidden');
    this.setHudVisible(false);
    this.hideTutorial();

    // Бонус за здоровье плюс награда за серию побед подряд
    const streakBonus = this.streak > 1 ? (this.streak - 1) * 40 : 0;
    const bonus = Math.round(this.player.hp) * 10 + streakBonus;
    this.score += bonus;
    this.stats.bonus = bonus;
    this.stats.score = this.score - this.shiftStartScore;
    this.commitShiftStats(true);
    this.runBest = this.recordBest();

    this.sound.setDuck(0.5);
    this.sound.play('win', { vol: 0.85, minGap: 0 });

    const d = this.dom;
    // Статистика по режимам: всегда время, просмотры и бонус; остальное — только главное для режима
    d.resTime.textContent = formatTime(this.stats.time);
    d.resScore.textContent = formatScore(this.stats.score);
    d.resBonus.textContent = `+${formatScore(bonus)}`;
    d.resTotal.textContent = formatScore(this.score);
    d.resBonks.textContent = formatScore(this.stats.bonks);
    d.resEggs.textContent = formatScore(this.stats.eggs || 0);
    d.resSelfies.textContent = formatScore(this.stats.selfies || 0);
    d.resPoops.textContent = formatScore(this.stats.poops || 0);
    d.resSand.textContent = formatScore(this.stats.sandHits);
    const modeStats = this.modeStatsShown(this.gameMode);
    for (const k of ['bonks', 'eggs', 'selfies', 'poops', 'sand']) {
      const on = !!modeStats[k];
      d.screenResult?.querySelectorAll(`[data-stat="${k}"]`).forEach((el) => el.classList.toggle('hidden', !on));
    }
    const res = TEXTS.death.result;
    d.resStamp.textContent = this.runBest ? res.newBest : res.top;
    d.resStamp.classList.toggle('is-record', this.runBest);

    let lead;
    if (this.stats.hitsTaken === 0) {
      lead = this.stats.crits > 0 ? res.leads.clean : res.leads.flawless;
    } else if (this.stats.crits >= 2) {
      lead = res.leads.crits;
    } else if (this.stats.sandHits > 0 && this.stats.bonks > 0) {
      lead = res.leads.balanced;
    } else if (this.stats.sandHits === 0) {
      lead = res.leads.hard;
    } else {
      lead = res.leads.sand;
    }
    if (this.stats.hitsTaken === 1) lead += ` ${res.leads.oneBite}`;
    // Цифры режима уже в плитках выше — лид остаётся коротким, без повторов
    if (this.streak >= 2) lead += ` ${TEXTS.modes.streakLead(this.streak)}`;
    d.resLead.textContent = lead;

    // Селфи-режим: вместо кнопки ролика на экране результата показываем финальную фотографию
    const showPhoto = this.gameMode === 'selfie' && !!this.selfiePhoto;
    if (d.resPhoto) d.resPhoto.classList.toggle('hidden', !showPhoto);
    if (d.resPhotoImg) {
      if (showPhoto) {
        d.resPhotoImg.src = this.selfiePhoto;
        d.resPhotoImg.alt = TEXTS.modes.selfiePoses.photoAlt || '';
      } else {
        d.resPhotoImg.removeAttribute('src');
      }
    }

    d.resBadge.classList.toggle('hidden', this.shift < 5);
    d.btnNext.innerHTML = res.next(this.shift + 1);

    // Финал смены: герой и оператор убегают к пролёту в южном заборе. Отчёт и остановку
    // записи показываем только после забега, чтобы в ролик попал живой финал, а не статичный кадр.
    const hx = CLIMB.laneX - 0.55;
    const hz = ARENA.fenceRadius - 1.15;
    const dist = Math.hypot(hx - this.player.x, hz - this.player.z);
    const fx = this.friend ? this.friend.x : this.player.x + 2;
    const fz = this.friend ? this.friend.z : this.player.z + 3;
    this.ending = {
      t: 0,
      dur: clamp(dist / 6.2, 1.5, 2.8),
      hero: {
        sx: this.player.x, sz: this.player.z, x: this.player.x, z: this.player.z,
        yaw: this.player.yaw, speed: 0, bob: this.player.bobPhase || 0,
      },
      op: { sx: fx, sz: fz, x: fx, z: fz, yaw: 0, vx: 0, vz: 0, bx: 0, bz: 0 },
      cam: {
        x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z,
        qx: this.camera.quaternion.x, qy: this.camera.quaternion.y,
        qz: this.camera.quaternion.z, qw: this.camera.quaternion.w,
      },
    };
    // Модель героя снова в кадре: со стороны видно, как оба удирают, лопата от первого лица спрятана
    if (this.avatar) {
      this.avatar.reset();
      this.avatar.group.visible = true;
    }
    this.viewmodel.setVisible(false);
    this.camera.fov = ARENA.baseFov;
    this.camera.updateProjectionMatrix();
  }

  startDeath() {
    if (this.mode !== 'playing') return;
    // Гибель обнуляет серию побед: в следующий заход сложность снова начнётся с базовой
    this.deathStreak = this.streak || 0;
    this.streak = 0;
    this.clearEggs();
    if (this.selfiePose) this.endSelfiePose(false);
    this.selfieExit = null;
    this.selfieActive = null;
    this.clipPulse(1.0, '#ff4d6d', 'death');
    this.operatorShutUp();
    this.mode = 'dying';
    this.player.dead = true;
    this.player.hp = 0;
    this.attackHeld = false;
    clearKeys(this.keys);
    if (this.app) {
      this.app.classList.remove('is-slowmo');
      this.app.classList.remove('is-super');
    }
    this.slowmoT = 0;
    this.slowZoom = 0;
    this.superZoom = 0;
    this.clearPoops();
    this.pooped = false;
    this.player.poopDigT = -1;
    this.player.poopProgress = 0;
    this.viewmodel.setPoopLoaded(false);
    this.dom.stealthHud.classList.add('hidden');
    this.clearQte();
    this.qteCamK = 0;
    this.ending = null;
    this.deathT = 0;
    this.deathAnimT = 0;
    // Полёт после смертельного укуса идёт сразу, без стоп-кадра, но в том же слоу-мо, что и обычный отлёт
    this.hitStop = 0;
    this.hitSlow = this.player && this.player.hitT >= 0 ? BITE_SLOW_TIME : 0;
    this.deathRollSign = Math.random() < 0.5 ? 1 : -1;
    this.deathOrbitSide = Math.random() < 0.5 ? 1 : -1;
    // Степень разрывания тела (0..1), оторванные части и крокодилы, которые рвут героя
    this.deathTear = 0;
    this.deathParts = [];
    this._deathPartIdx = 0;
    this.deathFeeders = [];
    this.pendingGameoverSound = 0.42;
    // Ближайший крокодил в момент гибели: от него камера отъезжает по дуге, чтобы не лезть в текстуры
    let nearCroc = null;
    let nearD = Infinity;
    for (const c of this.crocs) {
      if (c.inPool) continue;
      const d = Math.hypot(c.x - this.player.x, c.z - this.player.z);
      if (d < nearD) {
        nearD = d;
        nearCroc = c;
      }
    }
    this.deathCamCroc = nearCroc;

    this.exitPointerLock();
    this.viewmodel.setVisible(false);
    // В момент гибели камера переходит в вид со стороны: модель героя снова видна
    if (this.avatar) this.avatar.group.visible = true;
    this.setHudVisible(false);
    this.dom.crocLabels.classList.add('hidden');
    this.dom.deathShade.classList.remove('hidden');
    // Финальный импакт: тёмные капли и облачко песка на месте укуса, без расчленёнки
    this.fx.bloodBurst(new THREE.Vector3(this.player.x, 1.0, this.player.z), new THREE.Vector3(0, 0.8, 0), 20);
    this.fx.sandPuff(new THREE.Vector3(this.player.x, 0.07, this.player.z), 8);

    this.hideTutorial();
    this.commitShiftStats(false);
    this.runBest = this.recordBest();
    this.sound.setDuck(0.4);
    // Звук смертельного укуса уже сыграл в handleBite (synthBiteHero); второй вскрик не нужен

    // Гибель пишется в ролик до конца: друг ругается, убегает, а если за ним
    // гонится крокодил, может и сам попасть в пасть.
    const f = this.friend;
    const land = [];
    for (const c of this.crocs) {
      if (c.inPool || c.state === 'dive' || c.state === 'swim') continue;
      land.push(c);
    }
    this.deathBiteT = -1;
    this.deathEater = null;
    // При гибели оператор скажет ровно одну (случайную) из заготовленных фраз, а не все
    this._deathLineIdx = Math.floor(Math.random() * DEATH_LINES.length);
    this._deathLineSaid = false;
    // Двое-трое ближайших сухопутных крокодилов (кроме того, что погнался за оператором)
    // остаются у тела и рвут героя на части после приземления
    if (land.length > 1) {
      const p = this.player;
      const cand = land
        .filter((c) => c !== this.deathEater)
        .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      const pick = cand.slice(0, Math.min(3, cand.length));
      for (const c of pick) {
        c._deathFeed = true;
        c._deathBit = false;
        // На время пира укусы быстрее: короче замах и восстановление, без долгой паузы
        if (typeof c._deathWindup !== 'number') {
          c._deathWindup = c.windupTime;
          c._deathRecover = c.recoverTime;
        }
        c.windupTime = Math.min(c.windupTime, FEED_WINDUP);
        c.recoverTime = Math.min(c.recoverTime, FEED_RECOVER);
        // Ночная соня тоже проснётся на запах крови
        c.sleepy = false;
        c.baskOpen = false;
        c.attackCooldown = rand(0.05, 0.25);
        if (c.state !== 'chase' && c.state !== 'windup' && c.state !== 'lunge' && c.state !== 'recover') {
          c.setState('chase');
        }
        this.deathFeeders.push(c);
      }
    }
    this._deathChat = 0;
    this._eaterBit = false;
    this._prevFriendPhase = '';
    this.deathFriendEaten = !!f && land.length > 0 && Math.random() < 0.6;
    let eater = null;
    if (this.deathFriendEaten) {
      let bestD = Infinity;
      for (const c of land) {
        const d = Math.hypot(c.x - f.x, c.z - f.z);
        if (d < bestD) {
          bestD = d;
          eater = c;
        }
      }
      if (eater) {
        // Крокодил бросает героя и гонится за оператором: на время гибели ему прибавляем прыти
        this.deathEater = eater;
        eater._deathChase = eater.chaseSpeed;
        eater._deathTurn = eater.turnSpeed;
        eater.chaseSpeed = Math.max(eater.chaseSpeed, DEATH.chaseSpeed);
        eater.turnSpeed = Math.max(eater.turnSpeed, 2.2);
        this._eaterPrevState = eater.state;
        if (eater.state !== 'chase' && eater.state !== 'windup' && eater.state !== 'lunge' && eater.state !== 'recover') {
          eater.attackCooldown = 0.35;
          eater.setState('chase');
        }
      } else {
        this.deathFriendEaten = false;
      }
    }
    this.deathDur = this.deathFriendEaten ? DEATH.eatenEnd : DEATH.escapeEnd;
  }

  /**
   * Отскок летящего от укуса героя от борта бассейна и забора вольера.
   * Возвращает скорость удара о преграду (0, если отскока не было).
   */
  bounceKnock(p) {
    let hit = 0;
    const pdx = p.x - POOL.x;
    const pdz = p.z - POOL.z;
    const pd = Math.hypot(pdx, pdz) || 1;
    const minPool = POOL.r + 0.95;
    if (pd < minPool) {
      const nx = pdx / pd;
      const nz = pdz / pd;
      p.x = POOL.x + nx * minPool;
      p.z = POOL.z + nz * minPool;
      const vn = p.vx * nx + p.vz * nz;
      if (vn < 0) {
        p.vx -= (1 + KNOCK.bounce) * vn * nx;
        p.vz -= (1 + KNOCK.bounce) * vn * nz;
        hit = -vn;
      }
    }
    const rr = Math.hypot(p.x, p.z) || 1;
    if (rr > ARENA.playerBound) {
      const nx = p.x / rr;
      const nz = p.z / rr;
      p.x = nx * ARENA.playerBound;
      p.z = nz * ARENA.playerBound;
      const vn = p.vx * nx + p.vz * nz;
      if (vn > 0) {
        p.vx -= (1 + KNOCK.bounce) * vn * nx;
        p.vz -= (1 + KNOCK.bounce) * vn * nz;
        hit = Math.max(hit, vn);
      }
    }
    if (hit === 0) this.clampPlayer();
    return hit;
  }

  /** Звучный отскок от преграды: песок, кольцо, тряска и низкое «бам». */
  knockWallFx(p, speed) {
    const power = clamp(speed / 8, 0.25, 1);
    this.fx.sandPuff(new THREE.Vector3(p.x, 0.08, p.z), 8 + Math.round(6 * power));
    this.fx.ring(new THREE.Vector3(p.x, 0.35, p.z), 0xffe2a8, 1.0 + 0.5 * power, 0.24);
    this.trauma = Math.min(1, this.trauma + 0.25 + 0.25 * power);
    this.sound.synthThud({ vol: 0.7 + 0.3 * power, power: power * 0.9, rate: 0.86 });
  }

  /**
   * Отлёт героя после смертельного укуса. Ветка dying не вызывает updatePlayer,
   * поэтому тот же полёт-мячик (отскоки от песка и преград) ведём здесь: герой
   * скачет через вольер, приземляется в песок и остаётся лежать.
   */
  updateDeathFlight(dt) {
    const p = this.player;
    if (dt <= 0 || p.hitT < 0) return;
    const prev = p.hitT;
    p.hitT += dt;
    if (prev < KNOCK_AIR) {
      // Пока герой скачет, скорость гасится только сопротивлением (как в updatePlayer)
      const decel = Math.exp(-KNOCK.decel * dt);
      p.vx *= decel;
      p.vz *= decel;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      const wallV = this.bounceKnock(p);
      if (wallV > 0.6) this.knockWallFx(p, wallV);
      if (p.hitT >= KNOCK_AIR) {
        p.vx = 0;
        p.vz = 0;
      }
    }
    // Каждое касание песка: облачко, кольцо, тряска и «баам» (слабее с каждым отскоком)
    for (const hop of KNOCK_HOPS) {
      if (prev < hop.t1 && p.hitT >= hop.t1) {
        const power = hop.vy / KNOCK.vy0;
        this.fx.sandPuff(new THREE.Vector3(p.x, 0.07, p.z), 8 + Math.round(8 * power));
        this.fx.ring(new THREE.Vector3(p.x, 0.22, p.z), 0xe8c98a, 0.95 + 0.6 * power, 0.22 + 0.08 * power);
        this.trauma = Math.min(1, this.trauma + 0.22 + 0.3 * power);
        this.sound.synthThud({ vol: 0.65 + 0.35 * power, power });
      }
    }
    p.hitY = knockAt(Math.min(p.hitT, KNOCK_AIR)).y;
    if (p.hitT > HIT_T) {
      p.hitT = -1;
      p.hitY = 0;
      p.vx = 0;
      p.vz = 0;
    }
  }

  /**
   * Очередной укус по телу отрывает следующую часть (руки, ноги, голова, в конце торс):
   * кровь, песок, кольцо, хруст и чавканье, тряска камеры. Часть летит в пасть укусившему.
   */
  tearDeathPart(croc) {
    if (this._deathPartIdx >= DEATH_PARTS.length) return;
    const p = this.player;
    const name = DEATH_PARTS[this._deathPartIdx];
    this._deathPartIdx += 1;
    const mouth = croc.getMouthWorld(new THREE.Vector3());
    const dx = p.x - croc.x;
    const dz = p.z - croc.z;
    const dl = Math.hypot(dx, dz) || 1;
    const part = { name, croc, age: 0, eat: 0, eaten: false, x: mouth.x, y: mouth.y, z: mouth.z };
    this.deathParts.push(part);
    this.deathTear = this._deathPartIdx / DEATH_PARTS.length;
    const torso = name === 'torso';
    this.fx.bloodBurst(mouth, new THREE.Vector3(dx / dl, 0.8, dz / dl), torso ? 26 : 17);
    this.fx.sandPuff(new THREE.Vector3(p.x, 0.07, p.z), torso ? 12 : 7);
    this.fx.ring(mouth, 0xff3b30, torso ? 1.5 : 1.05, 0.26);
    this.sound.play('snap', { vol: 0.95, rate: rand(0.8, 1.02), minGap: 90, pos: mouth });
    this.sound.synthSquelch({ vol: torso ? 1 : 0.7, rate: rand(0.85, 1.05) });
    this.trauma = Math.min(1, this.trauma + (torso ? 0.55 : 0.34));
  }

  /** Крокодилы во время гибели: один гонится за оператором, остальные подходят рвать тело. */
  updateDyingCrocs(dt) {
    if (dt <= 0) return;
    const f = this.friend;
    const e = this.deathFriendEaten ? this.deathEater : null;
    const chasing = !!e && this.deathBiteT < 0;
    const p = this.player;
    const feedOn = this.deathT > 0.2;
    if (!this._deathFeedTarget) this._deathFeedTarget = new THREE.Vector3();
    for (const c of this.crocs) {
      if (c === e) {
        // До укуса едак гонится за оператором, после укуса доедает и остаётся мордой к нему
        if (f) {
          this._deathTarget.x = f.x;
          this._deathTarget.z = f.z;
        }
        c.update(dt, { playerPos: this._deathTarget, playerActive: chasing, crocs: this.crocs });
        c.clampLand(false);
      } else if (c._deathFeed && feedOn) {
        // Бежит за телом (даже пока герой скачет), встаёт мордой и с выпадом вцепляется.
        // Укус засчитывается только после последнего приземления; каждому укусу - своя часть
        this._deathFeedTarget.x = p.x;
        this._deathFeedTarget.z = p.z;
        if (c.attackCooldown > FEED_COOLDOWN) c.attackCooldown = FEED_COOLDOWN;
        c.update(dt, { playerPos: this._deathFeedTarget, playerActive: true, crocs: this.crocs });
        c.clampLand(false);
        const bitNow = c.state === 'lunge' && c.biteResolved;
        if (bitNow && !c._deathBit && p.hitT < 0 && this.deathT > KNOCK_AIR + 0.04) this.tearDeathPart(c);
        c._deathBit = bitNow;
      } else {
        c.update(dt, { playerPos: p, playerActive: false, crocs: this.crocs });
      }
    }
    this.separateCrocs();
    // Части в пасти: держатся в челюстях, затем проглатываются (eat 0 -> 1)
    if (this.deathParts.length) {
      if (!this._deathMouth) this._deathMouth = new THREE.Vector3();
      for (const part of this.deathParts) {
        if (part.eaten) continue;
        part.age += dt;
        part.eat = clamp((part.age - PART_HOLD) / PART_SWALLOW, 0, 1);
        if (part.eat >= 1) {
          part.eat = 1;
          part.eaten = true;
        }
        if (part.croc) {
          const m = part.croc.getMouthWorld(this._deathMouth);
          part.x = m.x;
          part.y = m.y;
          part.z = m.z;
        }
      }
    }
    // Пока части не оторваны и не съедены, сцена гибели не обрывается (с потолком,
    // чтобы застрявший крокодил не оставил игрока навсегда на экране гибели)
    const feastLeft = this.deathParts.length < DEATH_PARTS.length || this.deathParts.some((part) => !part.eaten);
    if (feastLeft && this.deathT > KNOCK_AIR + 0.4) {
      this.deathDur = Math.max(this.deathDur, Math.min(this.deathT + 0.55, KNOCK_AIR + 9.0));
    }
    if (!chasing || !f) return;
    const was = this._eaterPrevState;
    if (e.state === 'windup' && was !== 'windup') {
      this.sound.play('hiss', { vol: 1.0, rate: 0.7, minGap: 0, pos: e });
    }
    // Укус засчитывается в середине выпада: biteResolved встаёт не на первом кадре
    const bitNow = e.state === 'lunge' && e.biteResolved;
    if (bitNow && !this._eaterBit) {
      // Крокодил добрался до оператора: тот же сочный укус, но ниже тоном
      this.deathBiteT = this.deathT;
      this.sound.synthBiteHero({ vol: 0.9, rate: 0.82, pos: e });
      this.pushChat(TEXTS.death.operatorEaten, true);
    }
    this._eaterBit = bitNow;
    this._eaterPrevState = e.state;
  }

  /** Вернуть крокодилу-едаку обычную скорость (после гибели). */
  restoreDeathEater() {
    const e = this.deathEater;
    if (e) {
      if (typeof e._deathChase === 'number') e.chaseSpeed = e._deathChase;
      if (typeof e._deathTurn === 'number') e.turnSpeed = e._deathTurn;
      delete e._deathChase;
      delete e._deathTurn;
    }
    this._eaterBit = false;
    this.deathEater = null;
    for (const c of this.deathFeeders || []) {
      c._deathFeed = false;
      c._deathBit = false;
      if (typeof c._deathWindup === 'number') {
        c.windupTime = c._deathWindup;
        c.recoverTime = c._deathRecover;
        delete c._deathWindup;
        delete c._deathRecover;
      }
      if (c.state === 'windup' || c.state === 'recover') c.setState('idle');
    }
    this.deathFeeders = [];
  }

  showGameOver() {
    this.mode = 'gameover';
    this.pushChat(TEXTS.death.gameoverTitle, true);
    this.showScreen('gameover');
    this.setHudVisible(false);
    this.dom.crocLabels.classList.add('hidden');
    this.dom.lowHealth.style.opacity = '0';
    if (this.recorder) this.recorder.fade = 0;
    this.restoreDeathEater();
    // Ролик обрывается на самом экране «ТЕБЯ СЪЕЛИ»: в нём вся гибель целиком
    this.endClip('gameover');

    const d = this.dom;
    let goLead = TEXTS.death.gameoverLead(this.shift, SHIFT_NAMES[(this.shift - 1) % SHIFT_NAMES.length], this.gameMode === 'poop' ? this.run.poops : 0);
    if (this.deathStreak > 0) goLead += ` ${TEXTS.death.result.streakSuffix(this.deathStreak)}`;
    d.goSub.textContent = goLead;
    d.goShift.textContent = String(this.shift);
    d.goScore.textContent = formatScore(this.score);
    d.goBonks.textContent = formatScore(this.run.bonks);
    d.goEggs.textContent = formatScore(this.run.eggs || 0);
    d.goSelfies.textContent = formatScore(this.run.selfies || 0);
    d.goPoops.textContent = formatScore(this.run.poops);
    d.goSand.textContent = formatScore(this.run.sandHits);
    const goStats = this.modeStatsShown(this.gameMode);
    for (const k of ['bonks', 'eggs', 'selfies', 'poops', 'sand']) {
      const on = !!goStats[k];
      d.screenGameover?.querySelectorAll(`[data-stat="${k}"]`).forEach((el) => el.classList.toggle('hidden', !on));
    }
    d.btnWatchGo?.classList.toggle('hidden', !(this.clip && this.clip.url));
  }

  // ============================================================
  //  ДРУГ-ОПЕРАТОР И РОЛИК ДЛЯ TIKTOK
  // ============================================================

  /** Идёт ли запись по законам игры: в кинокамере ролик пишется, но слоу-мо и QTE работают как в обычной игре. */
  recLive() {
    return !!(this.recorder && this.recorder.recording && this.recorder.clipCam !== 'cinema');
  }

  /** Передать в монтаж ролика импульс: вид события (kind) задаёт стикер, мем и силу глитча. */
  clipPulse(amount = 0.6, color = '#ffe600', kind = '') {
    if (this.recorder && this.recorder.recording && typeof this.recorder.pulse === 'function') {
      this.recorder.pulse(amount, color, kind);
    }
  }

  /** Сбросить запись и готовый ролик (выход в меню, новый дубль). */
  resetClip() {
    this.operatorShutUp();
    if (this.recorder) {
      this.recorder.cancel();
      this.recorder.clear();
      this.recorder.fade = 0;
    }
    this.restoreDeathEater();
    this.clip = null;
    this.clipOpen = false;
    this.clipPending = false;
    this.chatLines = [];
    const v = this.dom.clipVideo;
    if (v) {
      try {
        v.pause();
      } catch {
        /* ещё нет источника */
      }
      v.removeAttribute('src');
      if (typeof v.load === 'function') v.load();
    }
    this.dom.btnWatchRes?.classList.add('hidden');
    this.dom.btnWatchGo?.classList.add('hidden');
    this.dom.btnClipDownload?.classList.add('hidden');
  }

  /** Начать запись ролика, когда начинается играбельная часть дубля. */
  beginClip() {
    this.clip = null;
    this.clipOpen = false;
    this.clipPending = false;
    this.dom.btnWatchRes?.classList.add('hidden');
    this.dom.btnWatchGo?.classList.add('hidden');
    this.chatLines = [];
    const p = this.player;
    if (this.friend) this.friend.snapTo(p.x, p.z, p.yaw);
    if (this.avatar) this.avatar.reset();
    // reset() включает модель героя (для забега и селфи), а смена стартует от первого лица:
    // без этого тело героя и яйцо на его лопате попадали в кадр записи с камеры на лбу
    this.showFirstPersonView();
    if (this.recorder) {
      this.recorder.fade = 0;
      // Селфи-режим: одна финальная фотография за смену, ролик не записываем
      if (this.gameMode !== 'selfie') {
        this.recorder.start({
          shift: this.shift,
          name: SHIFT_NAMES[(this.shift - 1) % SHIFT_NAMES.length],
          night: this.night,
          mode: this.gameMode,
          weather: this.weather,
        });
      }
    }
    // Камера на лбу героя: первая реплика от лица героя, а не оператора
    // В селфи ролика нет и камера всегда операторская: реплики оператора, а не героя
    const headCam = this.clipCam === 'head' && this.gameMode !== 'selfie';
    const openLine = (headCam ? HERO.climbLines : TEXTS.tiktok.climbLines)[0];
    this.pushChat(openLine, false, headCam ? HERO.name : TEXTS.tiktok.operatorName);
    if (headCam) this._heroSpeak(openLine, 'climbLine', 0);
    else this._operatorSpeak(openLine, 'climbLine', 0);
  }

  /**
   * Сколько ещё звучит голос и держится субтитр ролика, с. Пока это больше нуля,
   * запись не останавливаем: иначе ролик обрывается посреди фразы.
   */
  voiceTail() {
    const now = performance.now();
    let left = 0;
    if (this._voiceLoading) left = Math.max(left, 0.7);
    left = Math.max(left, (this._voiceBusyUntil - now) / 1000);
    if (this._voiceQueue.length > 0) left = Math.max(left, 1.0);
    const rec = this.recorder;
    if (rec && rec.recording && rec._line) {
      const dur = rec._line.dur || 0;
      const t = rec._line.t || 0;
      if (t < dur) left = Math.max(left, dur - t);
    }
    return Math.max(0, left);
  }

  /** Остановить запись и показать кнопку видео, когда ролик будет готов. */
  endClip(where) {
    this.clipOpen = false;
    this.dom.btnWatchRes?.classList.add('hidden');
    this.dom.btnWatchGo?.classList.add('hidden');
    if (!this.recorder || !this.recorder.recording) {
      this.clipPending = false;
      return;
    }
    this.clipPending = true;
    this.recorder.stop().then((clip) => this.onClipReady(clip, where));
  }

  onClipReady(clip, where) {
    this.clipPending = false;
    if (!clip || !clip.url) return;
    this.clip = clip;
    if (where === 'result' && this.mode === 'result') {
      this.dom.btnWatchRes?.classList.remove('hidden');
    } else if (where === 'gameover' && this.mode === 'gameover') {
      this.dom.btnWatchGo?.classList.remove('hidden');
    }
    if (this.clipOpen && this.mode === 'clip') this.renderClipScreen();
  }

  openClip(from) {
    if (!this.clip && !this.clipPending) return;
    this.ending = null;
    this.clipFrom = from === 'gameover' ? 'gameover' : 'result';
    this.clipOpen = true;
    this.mode = 'clip';
    // Пока открыт ролик, музыка и атмосфера игры молчат, чтобы не мешать просмотру
    this.sound.setDuck(0);
    this.showScreen('clip');
    this.renderClipScreen();
  }

  closeClip() {
    this.clipOpen = false;
    const v = this.dom.clipVideo;
    if (v && !v.paused) {
      try {
        v.pause();
      } catch {
        /* уже на паузе */
      }
    }
    this.mode = this.clipFrom === 'gameover' ? 'gameover' : 'result';
    this.sound.setDuck(1);
    this.showScreen(this.mode);
    if (this.mode === 'result') this.dom.btnWatchRes?.classList.toggle('hidden', !(this.clip && this.clip.url));
    else this.dom.btnWatchGo?.classList.toggle('hidden', !(this.clip && this.clip.url));
  }

  renderClipScreen() {
    const d = this.dom;
    const clip = this.clip;
    const v = d.clipVideo;
    const meta = d.clipMeta;
    const link = d.btnClipDownload;
    if (!clip || !clip.url) {
      if (v) {
        try {
          v.pause();
        } catch {
          /* ещё нет источника */
        }
        v.removeAttribute('src');
        if (typeof v.load === 'function') v.load();
      }
      if (link) link.classList.add('hidden');
      if (meta) meta.textContent = this.clipPending ? TEXTS.clip.collecting : TEXTS.clip.error;
      return;
    }
    // Ролик один: чистый кадр без интерфейса и без музыки, ползунок стоит в начале
    const clipUrl = clip.url;
    if (v) {
      if (v.getAttribute('src') !== clipUrl) {
        v.setAttribute('src', clipUrl);
        if (typeof v.load === 'function') v.load();
      }
    }
    const clipMeta = clip.meta || {};
    if (meta) {
      const dur = clip.duration || 0;
      const w = clip.w;
      const h = clip.h;
      const fps = Math.max(1, Math.round(clip.fps || 20));
      meta.textContent = `${w}×${h} · ${fps} FPS · ${formatTime(dur)}`;
    }
    if (link) {
      const num = String(clipMeta.shift || this.shift).padStart(2, '0');
      link.setAttribute('href', clipUrl);
      link.setAttribute('download', `krokopata-rolik-${num}.${clip.ext || 'mp4'}`);
      link.classList.remove('hidden');
    }
  }

  // ============================================================
  //  ВСТУПЛЕНИЕ: ПЕРЕЛАЗ ЧЕРЕЗ ЗАБОР
  // ============================================================

  /** Живой старт первого ролика: герой лезет через южный забор, друг снимает его изнутри. */
  beginClimb() {
    const p = this.player;
    const d = this.dom;
    this.mode = 'climb';
    this.cutscene = null;
    // Оператор стартует снаружи за спиной героя, правее через пролёт, и лезет следом за ним
    // рядом. В перелазе запрет дистанции не действует: это постановочная сцена, где оператор
    // снимает героя с телефона в руках с пары метров.
    const opStart = { x: CLIMB.laneX + CLIMB.opSideDX, z: CLIMB.outZ + CLIMB.opStartDZ };
    this.climb = {
      t: 0, lift: 0, climb: -1, footAcc: 0, climbSnd: 0, landed: false,
      opX: opStart.x, opZ: opStart.z, opLift: 0, opClimb: -1, opYaw: 0, opVx: 0, opVz: 0,
      opClimbSnd: 0, opLanded: 0,
    };
    this.attackHeld = false;
    clearKeys(this.keys);
    this.exitPointerLock();
    this.clearQte();
    this.slowmoT = 0;
    this.slowmoCd = 0;
    this.slowZoom = 0;
    this.superZoom = 0;
    this.trauma = 0;
    this.fovPunch = 0;
    this.hitSlow = 0;
    this.hurtCamT = 0;
    if (this.app) {
      this.app.classList.remove('is-slowmo');
      this.app.classList.remove('is-super');
    }
    p.x = CLIMB.laneX;
    p.z = CLIMB.outZ;
    p.yaw = 0;
    p.pitch = -0.07;
    p.vx = 0;
    p.vz = 0;
    p.speedFactor = 0;
    p.bobPhase = 0;
    p.stepIdx = -1;
    p.leanT = 0;
    p.digT = -1;
    p.poopDigT = -1;
    p.sandLoaded = false;
    p.sandCooldown = 0;
    p.hp = p.maxHp;
    p.invuln = 0;
    p.dead = false;
    p.bites = 0;
    p.hitT = -1;
    p.hitY = 0;
    p.hitDirX = 0;
    p.hitDirZ = 0;
    p.hitSide = 1;
    this.throwT = -1;
    this.pendingThrow = null;
    this.viewmodel.setVisible(false);
    this.setHudVisible(false);
    d.crocLabels.classList.add('hidden');
    d.tutorial?.classList.add('hidden');
    d.muteBtn.classList.add('hidden');
    d.musicBtn.classList.add('hidden');
    this.showScreen(null);
    this.camera.fov = 54;
    this.camera.updateProjectionMatrix();
    // Друг стоит снаружи за спиной героя: бежит следом, лезет через тот же пролёт и снимает всё на ходу
    if (this.friend) {
      this.friend.snapTo(p.x, p.z, p.yaw, 0, undefined, opStart);
      this.friend.group.visible = true;
    }
    if (this.avatar) {
      this.avatar.reset();
      // В главном кадре перелаза герой виден со стороны, а не из глаз
      this.avatar.group.visible = true;
    }
    this.sound.setDuck(0.75);
    this.operatorSay('climb');
    this.updateClimb(0, 0);
  }

  updateClimb(dt, time) {
    const c = this.climb;
    if (!c) return;
    const p = this.player;
    const stepDt = clamp(dt, 0, 0.1);
    c.t += stepDt;
    const t = c.t;
    const tA = CLIMB.approachT;
    const tB = tA + CLIMB.climbT;
    const tC = tB + CLIMB.runT;
    if (t >= tC) {
      p.z = ARENA.playerStart.z;
      this.endClimb();
      return;
    }

    let x = CLIMB.laneX;
    let z = CLIMB.outZ;
    let yaw = 0;
    let lift = 0;
    let climb = -1;
    let moved = 0;
    if (t < tA) {
      // Разбег снаружи до забора
      const u = clamp(t / tA, 0, 1);
      z = lerp(CLIMB.outZ, CLIMB.wallZ, easeInOut(u) * 0.35 + u * 0.65);
      moved = Math.abs(z - p.z);
      p.speedFactor = lerp(p.speedFactor, 1, 1 - Math.exp(-stepDt * 10));
    } else if (t < tB) {
      // Перелаз: герой подтягивается, перекидывает тело через верх и спрыгивает внутрь
      const u = clamp((t - tA) / CLIMB.climbT, 0, 1);
      z = lerp(CLIMB.wallZ, CLIMB.landZ, easeInOut(u));
      lift = CLIMB.lift * Math.sin(Math.PI * u);
      climb = u;
      // Скрежет на подтягивании и тяжёлый удар при спрыге внутрь вольера
      if (!c.climbSnd && u >= 0.12) {
        c.climbSnd = 1;
        this.sound.synthClimb({ vol: 0.8 });
      }
      if (!c.landed && u >= 0.88) {
        c.landed = true;
        this.sound.synthClimb({ vol: 0.9, land: true });
        this.sound.synthStep({ vol: 0.75, rate: 0.9, pos: { x, z } });
      }
      p.speedFactor = lerp(p.speedFactor, 0, 1 - Math.exp(-stepDt * 16));
    } else {
      // Бег по вольеру до старта смены: по диагонали от пролёта в заборе к центру
      const u = clamp((t - tB) / CLIMB.runT, 0, 1);
      const k = easeInOut(u);
      x = lerp(CLIMB.laneX, ARENA.playerStart.x, k);
      z = lerp(CLIMB.landZ, ARENA.playerStart.z, u);
      // К концу забега герой доворачивается ровно вперёд, как на старте смены
      yaw = Math.atan2(-(ARENA.playerStart.x - CLIMB.laneX), -(ARENA.playerStart.z - CLIMB.landZ))
        * (1 - easeInOut(clamp((u - 0.55) / 0.45, 0, 1)));
      moved = Math.hypot(x - p.x, z - p.z);
      p.speedFactor = lerp(p.speedFactor, 1, 1 - Math.exp(-stepDt * 10));
    }
    p.x = x;
    p.z = z;
    p.yaw = yaw;
    p.pitch = -0.07;
    p.bobPhase += moved * 2.15;
    c.footAcc += moved;
    if (c.footAcc > 0.95) {
      c.footAcc = 0;
      this.sound.synthStep({ vol: 0.55, rate: rand(0.92, 1.08), pos: p });
    }
    c.lift = lift;
    c.climb = climb;

    // Оператор лезет следом за героем соседним пролётом справа: подбегает к жерди
    // и перелезает почти одновременно с ним, спрыгивает рядом и отходит в сторону.
    // В конце забега он встаёт на дистанции OP_MIN_DIST + 0.35 от старта героя, чтобы
    // переход в игру прошёл без рывка страховки запрета.
    const oT = t - CLIMB.opDelay;
    const oA = tA * 0.86;
    const oC = CLIMB.climbT * 0.96;
    const oStartX = CLIMB.laneX + CLIMB.opSideDX;
    const oStartZ = CLIMB.outZ + CLIMB.opStartDZ;
    const oLandX = CLIMB.laneX + CLIMB.opLandDX;
    const oLandZ = CLIMB.landZ - 0.2;
    const oEndX = ARENA.playerStart.x + 2.2;
    const oEndZ = ARENA.playerStart.z + OP_MIN_DIST + 0.35;
    let oX = oStartX;
    let oZ = oStartZ;
    let oLift = 0;
    let oClimb = -1;
    let oYaw = Math.atan2(-(p.x - oX), -(p.z - oZ));
    if (oT >= 0) {
      if (oT < oA) {
        // Подбегает к своему месту у жерди справа от героя
        const u = clamp(oT / oA, 0, 1);
        const k = easeInOut(u) * 0.35 + u * 0.65;
        oX = lerp(oStartX, oLandX, k);
        oZ = lerp(oStartZ, CLIMB.wallZ, k);
        oYaw = Math.atan2(-(oLandX - oX), -(CLIMB.wallZ - oZ));
      } else if (oT < oA + oC) {
        // Перелаз: те же фазы, что у героя, но чуть позже и правее
        const u = clamp((oT - oA) / oC, 0, 1);
        const k = easeInOut(u);
        oX = oLandX;
        oZ = lerp(CLIMB.wallZ, oLandZ, k);
        oLift = CLIMB.lift * 0.96 * Math.sin(Math.PI * u);
        oClimb = u;
        oYaw = u < 0.48 ? 0 : Math.atan2(-(p.x - oX), -(p.z - oZ));
        if (!c.opClimbSnd && u >= 0.14) {
          c.opClimbSnd = 1;
          this.sound.synthClimb({ vol: 0.6 });
        }
        if (!c.opLanded && u >= 0.9) {
          c.opLanded = 1;
          this.sound.synthStep({ vol: 0.6, rate: 0.95, pos: { x: oX, z: oZ } });
        }
      } else {
        // Соскочил и отходит вбок, продолжая снимать героя
        const u = clamp((oT - oA - oC) / Math.max(0.2, tC - CLIMB.opDelay - oA - oC), 0, 1);
        const k = easeInOut(u) * 0.3 + u * 0.7;
        oX = lerp(oLandX, oEndX, k);
        oZ = lerp(oLandZ, oEndZ, k);
        oYaw = Math.atan2(-(p.x - oX), -(p.z - oZ));
      }
    }
    const oIdt = stepDt > 0.0001 ? 1 / stepDt : 0;
    const oVk = 1 - Math.exp(-Math.max(stepDt, 0.016) * 12);
    c.opVx += (clamp((oX - c.opX) * oIdt, -8, 8) - c.opVx) * oVk;
    c.opVz += (clamp((oZ - c.opZ) * oIdt, -8, 8) - c.opVz) * oVk;
    c.opX = oX;
    c.opZ = oZ;
    c.opLift = oLift;
    c.opClimb = oClimb;
    c.opYaw = oYaw;

    // Скриптовая камера внутри вольера: видно и героя у забора, и оператора, который лезет следом.
    // В конце плавно въезжает в глаза игрока, чтобы переход в игру был без рывка.
    const cam = this.camera;
    let cx = -4.9;
    let cy = 2.8;
    let cz = 16.0;
    let tx = 0.55;
    let ty = 1.35;
    let tz = z - 0.5;
    if (t < tA) {
      // Разбег снимаем справа: слева героя закрывает столб арки, а из центра проёма видны и он, и площадь
      const k = easeInOut(clamp(t / tA, 0, 1));
      cx = 0.8 - 5.5 * k;
      cy = 2.85 + 0.05 * k;
      cz = 15.7 + 0.4 * k;
      tx = CLIMB.laneX + 0.35 + 0.2 * k;
      ty = 1.3;
      tz = z - 0.6;
    } else if (t < tB) {
      const k = easeInOut(clamp((t - tA) / CLIMB.climbT, 0, 1));
      cx = lerp(-4.7, -3.3, k);
      cy = lerp(2.9, 2.55, k);
      cz = lerp(16.1, 16.9, k);
      tx = CLIMB.laneX + 0.55 + 0.15 * k;
      ty = 1.25 + 1.05 * k + lift * 0.22;
      tz = lerp(z, ARENA.fenceRadius, 0.35 * Math.sin(Math.PI * k));
    } else {
      const u = clamp((t - tB) / CLIMB.runT, 0, 1);
      const k = easeInOut(u);
      cx = lerp(-3.3, -2.6, k);
      cy = lerp(2.55, 2.15, k);
      cz = lerp(16.9, 14.2, k);
      tx = CLIMB.laneX + 0.55 - 0.25 * k;
      ty = lerp(1.5, 1.2, k);
      tz = z - 0.35;
    }
    // Взгляд ведём между героем и оператором, пока оба у забора: он лезет через
    // забор справа от героя, и в кадре должны быть оба. После перелаза камера
    // плавно возвращается к герою, иначе оператор ушёл бы из кадра на забеге.
    const opMix = t < tC
      ? 0.28 * clamp((t - (tA - 0.35)) / 0.5, 0, 1) * (1 - easeInOut(clamp((t - tB) / 0.55, 0, 1)))
      : 0;
    if (opMix > 0) {
      tx = lerp(tx, oX, opMix);
      ty = lerp(ty, 1.0 + oLift * 0.95, opMix);
      tz = lerp(tz, oZ, opMix);
    }
    // Финальные полсекунды: камера становится видом от первого лица
    const fpK = clamp((t - (tC - 0.55)) / 0.55, 0, 1);
    if (fpK > 0) {
      const e = easeInOut(fpK);
      const fx = p.x - Math.sin(p.yaw) * 8;
      const fy = EYE + Math.tan(p.pitch) * 8;
      const fz = p.z - Math.cos(p.yaw) * 8;
      tx = lerp(tx, fx, e);
      ty = lerp(ty, fy, e);
      tz = lerp(tz, fz, e);
      cx = lerp(cx, p.x, e);
      cy = lerp(cy, EYE, e);
      cz = lerp(cz, p.z, e);
    }
    // Как только камера подходит вплотную к лицу, прячем модель героя: иначе она проезжает сквозь голову.
    // Вид от первого лица включается в endClimb, там же возвращается лопата.
    if (fpK > 0 && this.avatar && this.avatar.group.visible) {
      const eyeDist = Math.hypot(cx - p.x, cy - EYE, cz - p.z);
      if (eyeDist < 0.75) this.avatar.group.visible = false;
    }
    cam.position.set(cx, cy, cz);
    cam.up.set(0, 1, 0);
    cam.lookAt(tx, ty, tz);
    cam.rotation.order = 'YXZ';
    cam.rotateZ(Math.sin(time * 1.6) * 0.012 + Math.sin(time * 0.7) * 0.008);
  }

  endClimb() {
    if (this.mode !== 'climb') return;
    this.climb = null;
    const p = this.player;
    const d = this.dom;
    this.mode = 'playing';
    p.x = ARENA.playerStart.x;
    p.z = ARENA.playerStart.z;
    p.yaw = 0;
    p.pitch = -0.07;
    p.speedFactor = 0;
    p.bobPhase = 0;
    p.stepIdx = -1;
    // Вид из глаза или из-за спины героя: модель и лопата от первого лица зависят от режима
    this.viewmodel.reset();
    this.showFirstPersonView();
    this.setHudVisible(true);
    d.crocLabels.classList.remove('hidden');
    d.tutorial?.classList.toggle('hidden', !this.tutorialWanted);
    d.muteBtn.classList.remove('hidden');
    d.musicBtn.classList.remove('hidden');
    this.camera.fov = ARENA.baseFov;
    this.camera.updateProjectionMatrix();
    this.updateCamera(0.016, 0, false);
    this.sound.setDuck(1);
    this._hudCache = {};
    this.updateHUD(true);
    if (this.friend) {
      // Строгий запрет: после перелаза оператор и так сзади на ≈7.35 м. SnapTo — только
      // если дистанция вдруг оказалась меньше OP_MIN_DIST (нарушение недопустимо).
      // Режим яиц тоже без исключений: оператор с сумкой идёт следом на разрешённой дистанции.
      const fd = Math.hypot(this.friend.x - p.x, this.friend.z - p.z);
      if (fd < OP_MIN_DIST) this.friend.snapTo(p.x, p.z, p.yaw);
    }
    // Если на эту смену назначена катсцена (босс или ночь), показываем её после перелаза
    if (this.climbCutscene) {
      const cut = this.climbCutscene;
      this.climbCutscene = null;
      this.beginCutscene(cut, this.shift);
      return;
    }
    this.operatorSay(this.night ? 'night' : 'start');
    this.lockPointer();
  }

  /**
   * Финальный забег после победы в смене: герой удирает к пролёту в южном заборе,
   * оператор пятится туда же лицом к герою и снимает его бег. Идёт по реальному времени.
   */
  updateEnding(realDt, time) {
    const e = this.ending;
    if (!e) return;
    const step = clamp(realDt, 0, 0.1);
    e.t += step;
    const h = e.hero;
    const o = e.op;

    // Герой: к пролёту, по лёгкой дуге; в конце сбавляет и разворачивается лицом к вольеру
    const hx1 = CLIMB.laneX - 0.55;
    const hz1 = ARENA.fenceRadius - 1.15;
    const hdx = hx1 - h.sx;
    const hdz = hz1 - h.sz;
    const hd = Math.hypot(hdx, hdz) || 1;
    const perpX = -hdz / hd;
    const perpZ = hdx / hd;
    const hu = clamp(e.t / (e.dur * 0.86), 0, 1);
    const hk = 1 - Math.pow(1 - hu, 1.7);
    const arc = Math.sin(Math.PI * hu) * 0.7;
    const hx0 = h.x;
    const hz0 = h.z;
    h.x = h.sx + hdx * hk + perpX * arc;
    h.z = h.sz + hdz * hk + perpZ * arc;
    const hvx = h.x - hx0;
    const hvz = h.z - hz0;
    const hmv = Math.hypot(hvx, hvz);
    if (hmv > 0.0004) {
      const hy = Math.atan2(-hvx, -hvz);
      h.yaw += wrapAngle(hy - h.yaw) * (1 - Math.exp(-step * 12));
    }
    const hturn = clamp((hu - 0.84) / 0.16, 0, 1);
    if (hturn > 0) h.yaw += wrapAngle(0 - h.yaw) * hturn * (1 - Math.exp(-step * 10));
    h.speed = hu < 1 ? clamp((1 - hu) * 5, 0, 1) : 0;
    h.bob += hmv * 2.15;

    // СТРОГИЙ ЗАПРЕТ: в финальном забеге оператор тоже не приближается к герою.
    // Раньше оба сходились в один пролёт (в конце ~1.3 м) — теперь оператор бежит рядом
    // и заканчивает на той же дуге забора в 8 м от героя, а дистанция сохраняется весь забег:
    // вектор «герой -> оператор» плавно поворачивается и растягивается до 8 м.
    const oRim = ARENA.fenceRadius - 1.1;
    const hAng = Math.atan2(hz1, hx1);
    const oSide = Math.sign((o.sx - h.sx) * perpX + (o.sz - h.sz) * perpZ) || 1;
    // Хорда 8.0 м на кольце радиуса oRim -> угол между героем и оператором у забора
    const oDelta = 2 * Math.asin(Math.min(1, 8.0 / (2 * oRim)));
    const oEndAng = hAng + oSide * oDelta;
    const ox1 = Math.cos(oEndAng) * oRim;
    const oz1 = Math.sin(oEndAng) * oRim;
    const ou = clamp(e.t / (e.dur * 0.8), 0, 1);
    const ok = 1 - Math.pow(1 - ou, 2);
    const ox0 = o.x;
    const oz0 = o.z;
    const oV0x = o.sx - h.sx;
    const oV0z = o.sz - h.sz;
    const oV1x = ox1 - hx1;
    const oV1z = oz1 - hz1;
    const oR0 = Math.max(OP_MIN_DIST + 0.02, Math.hypot(oV0x, oV0z));
    const oR1 = Math.max(OP_MIN_DIST + 0.02, Math.hypot(oV1x, oV1z));
    const oA0 = Math.atan2(oV0z, oV0x);
    const oA1 = Math.atan2(oV1z, oV1x);
    const oAng = oA0 + wrapAngle(oA1 - oA0) * ok;
    const oRad = lerp(oR0, oR1, ok);
    o.x = h.x + Math.cos(oAng) * oRad;
    o.z = h.z + Math.sin(oAng) * oRad;
    const oid = step > 0.0001 ? 1 / step : 0;
    const ovk = 1 - Math.exp(-Math.max(step, 0.016) * 12);
    o.vx += (clamp((o.x - ox0) * oid, -9, 9) - o.vx) * ovk;
    o.vz += (clamp((o.z - oz0) * oid, -9, 9) - o.vz) * ovk;
    const face = Math.atan2(-(h.x - o.x), -(h.z - o.z));
    o.yaw += wrapAngle(face - o.yaw) * (1 - Math.exp(-step * 12));
    o.bx += Math.hypot(o.vx, o.vz) * step * 2.1;

    // Камера: со стороны вольера, сбоку от линии бега; в начале плавно отъезжает из первого лица.
    // Из двух сторон выбираем ту, что ближе к центру вольера, чтобы камера не ушла за забор.
    const mx = lerp(o.x, h.x, 0.58);
    const mz = lerp(o.z, h.z, 0.58);
    const mr = Math.hypot(mx, mz) || 1;
    const backX = -(mx / mr) * 3.8;
    const backZ = -(mz / mr) * 3.8;
    const caX = mx + perpX * 2.6 + backX;
    const caZ = mz + perpZ * 2.6 + backZ;
    const cbX = mx - perpX * 2.6 + backX;
    const cbZ = mz - perpZ * 2.6 + backZ;
    const useA = Math.hypot(caX, caZ) <= Math.hypot(cbX, cbZ);
    _qteCamPos.set(useA ? caX : cbX, 2.35, useA ? caZ : cbZ);
    _qteCamLook.set(mx, 1.0, mz);
    const k = easeInOut(clamp(e.t / 0.5, 0, 1));
    const cam = this.camera;
    cam.position.set(
      lerp(e.cam.x, _qteCamPos.x, k),
      lerp(e.cam.y, _qteCamPos.y, k),
      lerp(e.cam.z, _qteCamPos.z, k),
    );
    _qteObjA.quaternion.set(e.cam.qx, e.cam.qy, e.cam.qz, e.cam.qw);
    _qteObjB.position.copy(_qteCamPos);
    _qteObjB.up.set(0, 1, 0);
    _qteObjB.lookAt(
      _qteCamPos.x * 2 - _qteCamLook.x,
      _qteCamPos.y * 2 - _qteCamLook.y,
      _qteCamPos.z * 2 - _qteCamLook.z,
    );
    cam.quaternion.copy(_qteObjA.quaternion).slerp(_qteObjB.quaternion, k);
    cam.rotateZ(Math.sin(time * 2.1) * 0.018 + 0.025 * Math.sin(time * 1.3) * k);
    const wantFov = lerp(ARENA.baseFov, 60, k);
    if (Math.abs(cam.fov - wantFov) > 0.01) {
      cam.fov = wantFov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld(true);
  }

  updateFriend(dt, time) {
    const mode = this.mode;
    const p = this.player;
    const ending = mode === 'result' && this.ending ? this.ending : null;
    const climb = mode === 'climb' ? this.climb : null;
    // Режим яиц: оператор с сумкой идёт следом за героем на разрешённой дистанции,
    // а пока герой несёт яйцо на лопате — забегает вперёд и подставляет сумку
    const eggOps = mode === 'playing' && this.gameMode === 'eggs';
    if (this.friend) {
      // СТРОГИЙ ЗАПРЕТ: оператор никогда не выходит вперёд к герою (ни в покое, ни
      // в «селфи-цикле») — он всегда сзади на дистанции не меньше OP_MIN_DIST.
      // Живой оператор: от опасного крокодила рядом отбегает, камеру наводит на самую горячую цель
      // (бросок, замах, погоня), но сам остаётся сзади.
      let danger = null;
      let aim = null;
      if (mode === 'playing' && !eggOps && !(this.gameMode === 'selfie' && this.selfiePose)) {
        const fwdX = -Math.sin(p.yaw);
        const fwdZ = -Math.cos(p.yaw);
        // Что герой делает прямо сейчас: удар лопатой, копание/подбор кучи, бросок песка.
        // Камера должна снимать именно это действие, а не случайного «горячего» крокодила.
        const swinging = this.swingT >= 0 || this.attackHeld;
        const digging = p.digT >= 0 || p.poopDigT >= 0;
        const loaded = !!(p.sandLoaded || this.pooped);
        const throwing = this.throwT >= 0 || (loaded && p.sandCooldown <= 0);
        const canAim = this.crocs && this.crocs.length && typeof this.crocs[0].isTargetable === 'function';
        const aimedShovel = canAim && swinging ? this.getAimedCroc('shovel') : null;
        const aimedSand = canAim && (throwing || loaded) ? this.getAimedCroc('sand') : null;
        const aimedCroc = aimedShovel || aimedSand || null;
        let dangerDist = Infinity;
        let bestScore = 0;
        let bestCroc = null;
        let bestTier = 0.3;
        let bestMouth = true;
        for (const c of this.crocs) {
          if (c.inPool || (c.isSleeping && c.isSleeping())) continue;
          if (c.state === 'flee' || c.state === 'dive' || c.state === 'swim') continue;
          const dp = Math.hypot(c.x - p.x, c.z - p.z);
          const st = c.state;
          const isThreat = st === 'lunge' || st === 'windup';
          // Опасность для камеры считаем по близости к ГЕРОЮ, а не к оператору:
          // крокодил, который замахнулся рядом с оператором в 7 м от героя, — забота
          // оператора (он отходит), а не повод увести камеру с действия героя.
          const threat = isThreat || st === 'chase';
          const nearDanger = threat ? dp < (st === 'chase' ? 6.5 : 9.0) : dp < 3.6;
          if (nearDanger && dp < dangerDist) {
            dangerDist = dp;
            danger = { x: c.x, z: c.z };
          }
          // Интересный момент: чем горячее состояние и ближе к герою, тем выше приоритет.
          // Спокойные и спящие крокодилы вдали камеру не трогают.
          const stink = (c.stinkTime || 0) > 0 || !!c.stunOpen;
          let base = 5;
          let tier = 0.3;
          let mouth = false;
          if (st === 'lunge') { base = 44; tier = 1.0; mouth = true; }
          else if (st === 'windup') { base = 38; tier = 1.0; mouth = true; }
          else if (st === 'stunned') {
            if (stink || c.defeated) { base = 31; tier = 0.92; }
            else { base = 24; tier = 0.84; }
            mouth = true;
          }
          else if (st === 'recover') { base = 21; tier = 0.72; mouth = true; }
          else if (st === 'chase') { base = 17; tier = 0.62; }
          else if (st === 'stir') { base = 11; tier = 0.45; }
          else if (st === 'patrol') { base = 6; tier = 0.32; }
          else if (st === 'idle') { base = 4; tier = 0.28; }
          // Приоритет действию героя: крокодил, по которому бьют/бросают, всегда первый;
          // крокодил перед героем в пределах пары метров важнее дальнего «горячего».
          let bias = 0;
          let facing = 0;
          if (dp > 0.05) facing = ((c.x - p.x) * fwdX + (c.z - p.z) * fwdZ) / dp;
          if (c === aimedCroc) bias += 140;
          else if (swinging && facing > 0.3 && dp < 7.0) bias += 36 - dp * 2.0;
          else if ((throwing || loaded) && facing > 0.35 && dp < 11.0) bias += 28 - dp * 1.4;
          else if (facing > 0.15 && dp < 3.2 && st !== 'flee') bias += 14;
          // Крокодил за спиной героя не перетягивает камеру: он рядом с камерой/оператором
          // (позади неё) и в кадр героя всё равно не попадёт, а взгляд уведёт с действия.
          if (facing < -0.15 && !isThreat) bias -= st === 'chase' ? 30 : 24;
          // Даже замах/выпад далеко за спиной героя не разворачивает камеру: это не действие героя.
          else if (facing < -0.35 && isThreat && c !== aimedCroc && dp > 5.5) bias -= 30;
          const maxDp = st === 'chase' || st === 'stir' ? 10.5 : 12.5;
          const score = base - dp * (base >= 19 ? 1.05 : 1.45) + bias;
          if (dp < maxDp && score > bestScore) {
            bestScore = score;
            bestCroc = c;
            bestTier = tier;
            bestMouth = mouth;
          }
        }
        if (bestCroc) {
          const pt = bestMouth ? bestCroc.getMouthWorld(_opAim) : bestCroc.getCoreWorld(_opAim);
          aim = {
            x: pt.x,
            y: lerp(1.05, pt.y, bestTier >= 0.8 ? 0.7 : 0.55),
            z: pt.z,
            k: bestTier,
          };
          // Если крокодил уже летит на героя, камера считает это опасностью, даже если он не рядом с оператором
          if (bestTier >= 1 && !danger) {
            danger = { x: bestCroc.x, z: bestCroc.z };
          }
        }
        // Копание/подбор кучи без крокодила в прицеле: показываем землю перед героем,
        // чтобы в кадре было само действие, а не пустой крокодил на горизонте.
        if (digging && !aimedCroc) {
          aim = { x: p.x + fwdX * 0.95, y: 0.38, z: p.z + fwdZ * 0.95, k: 0.66 };
        }
        // Селфи-цикл (выход вперёд раз в 24 с) удалён строгим запретом
      }
      // Селфи-режим: пока герой позирует у спящего, оператор остаётся сзади на общем
      // запретном расстоянии и снимает оттуда — вперёд к паре он не бежит.
      const posingSelfie = mode === 'playing' && this.gameMode === 'selfie' && !!this.selfiePose;
      const selfieOpSpot = null;
      // Все крокодилы поблизости для ИИ оператора: в толпу он не лезет, опасных обходит стороной
      let dangers = null;
      if (mode === 'playing' && !posingSelfie) {
        const fx = this.friend.x;
        const fz = this.friend.z;
        for (const c of this.crocs) {
          if (c.inPool || c.state === 'flee' || c.state === 'dive') continue;
          const dp = Math.hypot(c.x - p.x, c.z - p.z);
          const df = Math.hypot(c.x - fx, c.z - fz);
          if (dp > 15 && df > 10) continue;
          if (!dangers) dangers = [];
          dangers.push({
            x: c.x,
            z: c.z,
            asleep: !!(c.isSleeping && c.isSleeping()),
            hot: c.state === 'lunge' || c.state === 'windup',
          });
        }
      }
      const cam = this.camera;
      const aspect = cam && cam.aspect ? cam.aspect : 1.6;
      const halfH = Math.atan(Math.tan((ARENA.baseFov * Math.PI) / 360) * aspect);
      const frontAngle = clamp(halfH * 0.66, 0.16, 0.64);
      // Перелаз следом за героем и финальное убегание: оператор идёт по пути, который задаёт игра
      let follow = null;
      if (climb) {
        follow = {
          x: climb.opX, z: climb.opZ, yaw: climb.opYaw, vx: climb.opVx, vz: climb.opVz,
          climb: climb.opClimb, lift: climb.opLift, lead: 0.05,
          // Постановочный перелаз: оператор лезет вплотную за героем, запрет дистанции не действует
          noMin: true,
        };
      } else if (ending) {
        follow = {
          x: ending.op.x, z: ending.op.z, yaw: ending.op.yaw, vx: ending.op.vx, vz: ending.op.vz,
          climb: -1, lift: 0,
        };
      }
      this.friend.update(dt, time, {
        mode,
        frozen: mode === 'paused' || (mode === 'result' && !ending) || mode === 'gameover' || mode === 'clip',
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        vx: p.vx || 0,
        vz: p.vz || 0,
        recording: ((mode === 'playing' || mode === 'climb' || !!ending) && !!this.recorder && this.recorder.recording) || posingSelfie,
        dead: mode === 'dying' || mode === 'gameover' || mode === 'clip',
        deathT: this.deathT,
        deathSide: this.deathRollSign,
        front: false,
        frontAngle,
        bag: !!eggOps,
        // Режим яиц: оператор стоит на месте у ворот, герой сам бросает яйца в сумку
        hold: eggOps ? this.eggOperatorSpot() : null,
        dangers: eggOps ? null : dangers,
        danger: posingSelfie ? null : danger,
        aim: posingSelfie ? null : aim,
        selfie: false,
        spot: selfieOpSpot,
        lift: climb ? climb.lift : 0,
        climb: climb ? climb.climb : -1,
        follow,
        // Погода смены: по ней телефон оператора подстраивает баланс белого и экспозицию
        night: !!this.night,
        weather: this.world && this.world.weather ? this.world.weather : '',
        eaten: mode === 'dying' && this.deathFriendEaten,
        biteT: mode === 'dying' ? this.deathBiteT : -1,
        threat:
          mode === 'dying' && this.deathFriendEaten && this.deathEater
            ? { x: this.deathEater.x, z: this.deathEater.z }
            : null,
      });
      // Селфи-режим: пока герой позирует, герой виден, лопата убрана, а камера - фотоаппарат
      if (mode === 'playing' && this.gameMode === 'selfie') {
        // Лопаты в руках нет весь селфи-режим: в позе герой виден без неё, вне позы камера-фотоаппарат
        this.viewmodel.setVisible(false);
        if (this.selfiePose) {
          if (this.avatar) this.avatar.group.visible = true;
          this.updateSelfieCamera(dt, time);
        } else if (this.selfieExit) {
          // Плавный выход из позы: герой ещё виден, пока камера доезжает до первого взгляда
          if (this.avatar) this.avatar.group.visible = true;
        } else if (this.avatar) {
          this.avatar.group.visible = false;
        }
      }
    }
    const posing = mode === 'playing' && this.gameMode === 'selfie' && !!this.selfiePose;
    if (this.avatar) {
      const rightDot = (p.leanDirX || 0) * Math.cos(p.yaw) - (p.leanDirZ || 0) * Math.sin(p.yaw);
      // QTE-уворот: модель героя догоняет новую точку за QTE_SLIDE_T, а на контратаке проигрывает замах и удар
      let avX = p.x;
      let avZ = p.z;
      if (this.qteSlideT >= 0) {
        const slide = 1 - easeOutCubic(clamp(this.qteSlideT / QTE_SLIDE_T, 0, 1));
        avX += this.qteSlideX * slide;
        avZ += this.qteSlideZ * slide;
      }
      const av = {
        x: avX,
        z: avZ,
        yaw: p.yaw,
        speedFactor: p.speedFactor || 0,
        bobPhase: p.bobPhase || 0,
        swingT: this.qteSwingT >= 0 ? this.qteSwingT : this.swingT,
        sandLoaded: !!p.sandLoaded,
        poopLoaded: !!this.pooped,
        carriedEgg: !!this.carriedEgg,
        eggTilt: this.eggTilt || 0,
        digT: p.digT,
        throwT: mode === 'playing' ? this.throwT : -1,
        dodgeT: p.leanT,
        dodgeSide: rightDot >= 0 ? 1 : -1,
        qteDodgeT: this.qteDodgeT,
        qteDodgeDir: this.qteDodgeDir,
        qteCounter: this.qteSwingT >= 0,
        qteAim: this.qteAimCur || 0,
        damage: p.bites || 0,
        hitT: p.hitT >= 0 ? p.hitT : -1,
        hitFromX: p.hitFromX,
        hitFromZ: p.hitFromZ,
        hitDirX: p.hitDirX || 0,
        hitDirZ: p.hitDirZ || 0,
        hitSide: p.hitSide || 1,
        night: !!this.night,
        lift: climb ? climb.lift : 0,
        climb: climb ? climb.climb : -1,
        dead: mode === 'dying' || mode === 'gameover' || mode === 'clip',
        // Полёт и приземление модели идут в темпе физики отлёта, включая слоу-мо после укуса
        deathT: mode === 'dying' ? this.deathAnimT || 0 : this.deathT,
        deathSide: this.deathRollSign,
        tearK: this.deathTear || 0,
        // Оторванные части тела (только в сцене гибели): имя, возраст, прогресс поедания, пасть
        parts: mode === 'dying' ? this.deathParts || [] : [],
        selfieMode: this.gameMode === 'selfie',
        selfieK: posing ? 1 : 0,
        selfiePose: posing ? this.selfiePose.pose : 0,
        selfieT: posing ? this.selfiePose.t : 0,
        // Позы сочинены для крокодила справа от героя; если он лежит слева - зеркалим позу
        selfieMirror: posing
          ? (() => {
              const m = this.selfiePose.croc.getMouthWorld(_selfieMouth);
              return (m.x - p.x) * Math.cos(p.yaw) - (m.z - p.z) * Math.sin(p.yaw) < 0;
            })()
          : false,
        // Точка, куда смотрит герой в позе: объектив камеры селфи-режима
        lookAt: posing ? (() => { const s = this.selfieShot(this.selfiePose, time); return { x: s.camX, y: s.camY, z: s.camZ }; })() : null,
      };
      if (ending) {
        // Финал смены: модель героя бежит к забору по своему пути, пока оператор снимает его отходя
        const h = ending.hero;
        av.x = h.x;
        av.z = h.z;
        av.yaw = h.yaw;
        av.speedFactor = h.speed;
        av.bobPhase = h.bob;
        av.swingT = -1;
        av.sandLoaded = false;
        av.poopLoaded = false;
        av.carriedEgg = false;
        av.eggTilt = 0;
        av.digT = -1;
        av.dodgeT = 0;
        av.qteDodgeT = -1;
        av.hitT = -1;
        av.hitDirX = 0;
        av.hitDirZ = 0;
        av.hitSide = 1;
        av.lift = 0;
        av.climb = -1;
        av.dead = false;
      }
      this.avatar.update(dt, time, av);
    }
  }

  // ============================================================
  //  БОЙ: ЛОПАТА И ПЕСОК
  // ============================================================

  hideTutorial() {
    this.tutorialWanted = false;
    if (this.dom.tutorial) this.dom.tutorial.classList.add('hidden');
  }

  /** Автоприцел для телефона: наводит камеру на ближайшего крокодила или кучку. */
  aimNearest(mode = 'croc') {
    const p = this.player;
    if (mode === 'pile') {
      let best = null;
      let bestD = Infinity;
      for (const pile of this.poops) {
        if (!pile.alive) continue;
        const dd = Math.hypot(pile.x - p.x, pile.z - p.z);
        if (dd <= POOP.range + 0.5 && dd < bestD) {
          bestD = dd;
          best = pile;
        }
      }
      if (!best) return false;
      const dx = best.x - p.x;
      const dz = best.z - p.z;
      p.yaw = Math.atan2(-dx, -dz);
      p.pitch = clamp(Math.atan2(0.3 - EYE, Math.max(0.3, bestD)), -1.15, 0.9);
      return true;
    }

    let best = null;
    let bestD = Infinity;
    for (const c of this.crocs) {
      if (!c.isTargetable()) continue;
      const dd = Math.hypot(c.x - p.x, c.z - p.z);
      if (dd < bestD) {
        bestD = dd;
        best = c;
      }
    }
    if (!best) return false;
    this.getAimPoint(best, mode === 'sand' ? 'sand' : 'shovel', _v1);
    const dx = _v1.x - p.x;
    const dz = _v1.z - p.z;
    const dh = Math.max(0.05, Math.hypot(dx, dz));
    p.yaw = Math.atan2(-dx, -dz);
    p.pitch = clamp(Math.atan2(_v1.y - EYE, dh), -1.15, 0.9);
    return true;
  }

  /** ЛКМ по песку: один клик, и песок сразу на лопате. Без зажатия и без полоски прогресса. */
  startSandDig() {
    if (this.mode !== 'playing') return false;
    if (this.carriedEgg) return false;
    const p = this.player;
    if (p.sandLoaded || this.pooped || p.sandCooldown > 0) return false;
    if (this.gameMode === 'poop') {
      this.modeBlocked('onlyPoop');
      return false;
    }
    if (this.gameMode === 'selfie') {
      this.modeBlocked('onlySelfie');
      return false;
    }
    // Модель героя в кадре оператора тоже копает: от третьего лица видно, как он орудует лопатой
    p.digT = 0;
    p.digProgress = 0;
    p.poopDigT = -1;
    p.poopProgress = 0;
    p.sandLoaded = true;
    this.viewmodel.setPoopLoaded(false);
    this.viewmodel.startDig(0.28);
    const dpos = new THREE.Vector3(p.x - Math.sin(p.yaw) * 1.15, 0.1, p.z - Math.cos(p.yaw) * 1.15);
    this.fx.digBurst(dpos);
    this.sound.play('sandThrow', { vol: 0.62, rate: 0.62, minGap: 0 });
    this.sound.synthDig({ vol: 0.85, rate: rand(0.94, 1.06) });
    this.operatorSay('loaded');
    this.popup(this.frontPopupPos(1.9), TEXTS.popups.sandLoaded, 'dig', this.mobile ? TEXTS.popups.sandLoadedSubMobile : TEXTS.popups.sandLoadedSubPc);
    this.fovPunch += 1.5;
    this.trauma = Math.min(1, this.trauma + 0.06);
    if (this.night) this.emitNoise(p.x, p.z, SAND.digNoise);
    return true;
  }

  /**
   * Одна кнопка действия и на компьютере (ЛКМ), и на телефоне (кнопка лопаты).
   * Сама решает по обстановке: уворот в QTE, бросок груза, черпание кучки,
   * вскоп песка или замах. Возвращает имя действия.
   */
  pressAction() {
    if (this.mode !== 'playing') return null;
    if (this.qte) {
      this.attackHeld = false;
      return this.tryQte() ? 'qte' : null;
    }
    // Груз уже в замахе: второй клик во время короткого замаха не должен запускать удар
    if (this.pendingThrow) {
      this.attackHeld = false;
      return null;
    }
    // Селфи-режим: ЛКМ и тап в позе пробуют сделать кадр, вне позы - только подсказка.
    // Лопата в селфи-режиме не машет, не шумит и не приводит к гибели
    if (this.gameMode === 'selfie') {
      this.attackHeld = false;
      if (this.selfiePose) {
        if (this.selfiePose.done) return null;
        return this.completeSelfie(this.selfiePose.croc) ? 'selfie' : 'blocked';
      }
      this.modeBlocked('onlySelfie');
      return 'blocked';
    }
    // Режим яиц: пока яйцо на лопате, кнопка действия бросает его в сумку оператора
    if (this.carriedEgg) {
      this.attackHeld = false;
      return this.throwEgg() ? 'throw' : 'blocked';
    }
    // Клик по яйцу в гнезде подхватывает его лопатой (только прицелом, не автоподбором)
    if (this.gameMode === 'eggs') {
      const egg = this.getAimedEgg();
      if (egg && this.pickupEgg(egg)) {
        this.attackHeld = false;
        return 'egg';
      }
    }
    const p = this.player;
    const loaded = p.sandLoaded || this.pooped;
    // С полным штыком кнопка сразу швыряет песок или говно
    if (loaded && p.sandCooldown <= 0) {
      if (this.mobile && !this.getAimedCroc('sand')) this.aimNearest('sand');
      this.throwSand();
      return 'throw';
    }
    if (this.mobile) {
      if (this.swingT >= 0 || p.poopDigT >= 0 || p.digT >= 0) return null;
      if (p.sandCooldown <= 0 && !loaded) {
        // На телефоне кнопка сама выбирает: крокодил в прицеле важнее песка
        if (this.getAimedPoop()) {
          this.startPoopScoop();
          return 'load';
        }
        if (!this.getAimedCroc('shovel')) this.aimNearest('croc');
        if (this.getAimedCroc('shovel')) {
          this.startSwing();
          return 'swing';
        }
        if (this.aimNearest('pile') && this.getAimedPoop()) {
          this.startPoopScoop();
          return 'load';
        }
        p.pitch = Math.min(p.pitch, SAND.digPitch - 0.06);
        if (this.startSandDig()) return 'load';
      }
      if (this.swingT < 0) {
        if (!this.getAimedCroc('shovel') && !this.getAimedPoop()) this.aimNearest('croc');
        this.startSwing();
        return 'swing';
      }
      return null;
    }
    if (this.tryLoadShovel()) return 'load';
    if (this.swingT < 0) this.startSwing();
    return 'swing';
  }

  /** ЛКМ по песку или кучке: один клик, и груз на лопате. Возвращает true, если клик ушёл на загрузку. */
  tryLoadShovel() {
    if (this.mode !== 'playing') return false;
    if (this.carriedEgg) return false;
    const p = this.player;
    if (this.swingT >= 0) return false;
    if (p.sandLoaded || this.pooped || p.sandCooldown > 0) return false;
    if (this.getAimedPoop()) return this.startPoopScoop();
    if (!this.getAimedCroc('shovel') && p.pitch < SAND.digPitch) return this.startSandDig();
    return false;
  }

  /** ЛКМ у кучки: зачерпываем её лопатой одним кликом. Следующий клик бросает. */
  startPoopScoop() {
    if (this.mode !== 'playing') return false;
    if (this.carriedEgg) return false;
    const p = this.player;
    if (this.pooped || p.sandLoaded || p.sandCooldown > 0) return false;
    if (this.gameMode === 'sand' || this.gameMode === 'selfie') {
      this.modeBlocked(this.gameMode === 'sand' ? 'onlySand' : 'onlySelfie');
      return false;
    }
    const pile = this.getAimedPoop();
    if (!pile) return false;
    // Зачёрпывание кучки тоже проигрывает у модели героя анимацию вскапывания
    p.digT = 0;
    p.digProgress = 0;
    p.poopDigT = -1;
    p.poopProgress = 0;
    p.poopPuff = 0;
    this.viewmodel.startDig(0.26);
    this.sound.play('swing', { vol: 0.36, rate: 0.92, minGap: 0 });
    this.sound.synthSquelch({ vol: 0.55, rate: 1.12 });
    return this.finishPoopScoop(pile);
  }

  finishPoopScoop(pile) {
    if (!pile || !pile.alive) return false;
    const p = this.player;
    const pos = new THREE.Vector3(pile.x, 0.32, pile.z);
    if (!pile.take()) return false;
    this.poops = this.poops.filter((pl) => pl !== pile);
    this.pooped = true;
    this.viewmodel.setPoopLoaded(true);
    this.fx.scoopBurst(pos);
    this.fx.stinkPuff(pos, 6);
    this.fx.ring(pos, 0xd9a25c, 0.95, 0.22);
    this.sound.play('sandThrow', { vol: 0.55, rate: 0.72, minGap: 0 });
    this.sound.synthSquelch({ vol: 0.85, rate: rand(0.92, 1.04) });
    this.operatorSay('poop');
    const pts = POOP.scoopScore;
    this.score += pts;
    this.stats.poops += 1;
    this.pushChat(TEXTS.popups.scoopToast);
    this.popup(pos, pick(SCOOP_WORDS), 'poop', TEXTS.popups.scoopSub(pts, this.mobile ? TEXTS.popups.scoopKeyMobile : TEXTS.popups.scoopKeyDesktop));
    this.viewmodel.onHit(false);
    this.trauma = Math.min(1, this.trauma + 0.12);
    if (this.night) this.emitNoise(p.x, p.z, POOP.throwNoise);
    return true;
  }

  registerCombo() {
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
    this.comboTimer = 3.0;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo);
    return Math.min(this.combo, 9);
  }

  startSwing() {
    if (this.carriedEgg) return;
    // Селфи: лопатой не машем - ни замаха, ни шума, ни риска быть съеденным
    if (this.gameMode === 'selfie') return;
    this.swingT = 0;
    this.swingHitDone = false;
    this.player.poopDigT = -1;
    this.player.poopProgress = 0;
    this.viewmodel.startSwing();
    this.sound.play('swing', { vol: 0.55, minGap: 0 });
    if (this.night) this.emitNoise(this.player.x, this.player.z, NIGHT.noiseSwing);
  }

  getAimPoint(croc, mode, out) {
    if (mode === 'sand') {
      return croc.isMouthOpen() ? croc.getMouthWorld(out) : croc.getFaceWorld(out);
    }
    return croc.getCoreWorld(out);
  }

  getAimedCroc(mode) {
    const p = this.player;
    const spec = mode === 'shovel' ? SHOVEL : SAND;
    let best = null;
    let bestScore = Infinity;

    for (const c of this.crocs) {
      if (!c.isTargetable()) continue;
      const hdRoot = Math.hypot(c.x - p.x, c.z - p.z);
      if (mode === 'shovel' ? hdRoot > SHOVEL.range + 1.3 : hdRoot > SAND.range + 2.5) continue;

      // Проверяем несколько точек силуэта: игрок целится в крокодила целиком,
      // а не в одну точку. Иначе при открытой пасти прицел требовал попасть ровно в неё,
      // и выстрел «в крокодила» мимо пасти считался промахом.
      let local = Infinity;
      const testPoint = (pt) => {
        const dx = pt.x - p.x;
        const dz = pt.z - p.z;
        const dh = Math.max(0.05, Math.hypot(dx, dz));
        if (dh > spec.range + (mode === 'shovel' ? 0.7 : 1.8)) return;
        const yawTo = Math.atan2(-dx, -dz);
        const dYaw = Math.abs(wrapAngle(yawTo - p.yaw));
        const pitchTo = Math.atan2(pt.y - EYE, dh);
        const dPitch = Math.abs(pitchTo - p.pitch);
        if (dYaw > spec.yawTol || dPitch > spec.pitchTol) return;
        const score = (dYaw / spec.yawTol) ** 2 + (dPitch / spec.pitchTol) ** 2 + dh * (mode === 'sand' ? 0.004 : 0.018);
        if (score < local) local = score;
      };
      testPoint(c.getCoreWorld(_v1));
      if (mode === 'sand') {
        testPoint(c.getFaceWorld(_v2));
        if (c.isMouthOpen()) testPoint(c.getMouthWorld(_v3));
      }
      if (local < bestScore) {
        bestScore = local;
        best = c;
      }
    }
    return best;
  }

  popup(worldPos, main, type, sub = '') {
    this.fx.popup(worldPos, main, type, sub);
  }

  alertNearby(except, radius, chance) {
    if (this.crocGrace > 0) return;
    const finalChance = chance + Math.min(0.15, this.shift * 0.015);
    for (const c of this.crocs) {
      if (c === except || c.state !== 'idle' || !c.isTargetable()) continue;
      if (Math.hypot(c.x - except.x, c.z - except.z) > radius) continue;
      if (Math.random() < finalChance) c.alert();
    }
  }

  emitNoise(x, z, radius, except = null, chance = 1) {
    if (radius <= 0 || this.mode !== 'playing' || this.crocGrace > 0) return;
    // Селфи: любой шум рядом с крокодилом - мгновенно съеден
    if (this.gameMode === 'selfie' && this.selfieBreakSilence(x, z, radius, except)) return;
    if (this.night) this.noiseT = Math.max(this.noiseT, 0.95);
    for (const c of this.crocs) {
      if (c === except || c.state !== 'idle' || !c.isTargetable()) continue;
      if (Math.hypot(c.x - x, c.z - z) > radius) continue;
      if (chance < 1 && Math.random() > chance) continue;
      if (this.night) {
        if (c.stir()) this.sound.play('hiss', { vol: 0.32, rate: rand(1.25, 1.4), minGap: 220, pos: c });
      } else {
        c.alert();
      }
    }
  }

  /** Единый отклик на заблокированный удар или бросок: правила боссов (how_zahuyar). */
  bossBlockFeedback(impact, reason, opts = {}) {
    const isPoop = !!opts.isPoop;
    const PB = TEXTS.popups;
    const info =
      reason === 'gena'
        ? { word: PB.genaBlock, sub: PB.genaBlockSub, toast: PB.genaBlockToast, ring: 0xffd166, pulse: '#ffd166' }
        : reason === 'brood'
          ? { word: PB.broodBlock, sub: PB.broodBlockSub, toast: PB.broodBlockToast, ring: 0x9be7ff, pulse: '#9be7ff' }
          : { word: PB.armorBlock, sub: PB.armorBlockSub, toast: PB.armorBlockToast, ring: 0xbfd4ff, pulse: '#bfd4ff' };
    if (isPoop) {
      this.fx.poopBurst(impact, this.camera.position);
      this.fx.stinkPuff(impact, 8);
    } else if (opts.sand) {
      this.fx.sandBurst(impact, { count: 14, power: 3.2 });
    } else {
      this.fx.bonkBurst(impact, this.camera.position);
    }
    this.fx.ring(impact, info.ring, 1.5, 0.3);
    if (opts.curtain) this.fx.throwCurtain(impact, isPoop);
    this.popup(impact, info.word, opts.kind || 'bonk', info.sub);
    this.clipPulse(0.35, info.pulse, opts.pulseKind || 'bonk');
    this.sound.play(opts.sound || 'bonk', { vol: 0.75, rate: opts.rate || 1.25, minGap: 0, pos: impact });
    this.trauma = Math.min(1, this.trauma + (opts.trauma ?? 0.3));
    this.pushChat(info.toast, false);
  }

  resolveBonk() {
    if (this.mode !== 'playing') return;
    if (this.carriedEgg) return;
    const p = this.player;

    // Сначала лопата поддевает кучку на песке (быстрый вариант, если штык свободен)
    const pile = this.poopsEnabled ? this.getAimedPoop() : null;
    if (pile && !p.sandLoaded && p.sandCooldown <= 0) {
      if (this.finishPoopScoop(pile)) return;
    }

    const target = this.getAimedCroc('shovel');
    if (!target) return;

    // В «только песок» и «только говно» лопата не бьёт, а в селфи её нет вовсе:
    // ни спящего, ни проснувшегося лопатой не ударить, только фотографировать и прятаться.
    if (this.gameMode === 'sand' || this.gameMode === 'poop' || this.gameMode === 'selfie') {
      const impact = target.getImpactWorld(new THREE.Vector3());
      const which = this.gameMode === 'sand' ? 'onlySand' : this.gameMode === 'poop' ? 'onlyPoop' : 'onlySelfie';
      this.modeBlocked(which, impact);
      this.viewmodel.onHit(false);
      this.trauma = Math.min(1, this.trauma + 0.16);
      return;
    }

    let dirX = target.x - p.x;
    let dirZ = target.z - p.z;
    const dl = Math.hypot(dirX, dirZ) || 1;
    dirX /= dl;
    dirZ /= dl;

    // Критическое окно: замах, промах или спящий крокодил. Навоз на штыке добавляет вонючий стан.
    const crit = target.isVulnerable();
    const sneak = target.isSleeping();
    const isCrit = crit || sneak;
    const stink = this.pooped;
    const dmg = isCrit ? SHOVEL.critDamage : stink ? POOP.hitDamage : 1;
    const result = target.takeShovelHit(dirX, dirZ, {
      crit: isCrit,
      dmg,
      stink,
      stunTime: stink ? POOP.stun : undefined,
      noFlee: this.gameMode === 'selfie' || this.gameMode === 'eggs',
    });
    const impact = target.getImpactWorld(new THREE.Vector3());

    if (result.blocked) {
      // Правила боссов: удар отскочил (Гена, живые детишки Клавдии, броня Бориса)
      this.bossBlockFeedback(impact, result.blockReason || 'armor', { trauma: 0.35 });
      this.viewmodel.onHit(false);
      return;
    }

    const mult = this.registerCombo();
    const base = result.chased ? SHOVEL.chaseScore : sneak ? NIGHT.sneakScore : crit ? SHOVEL.critScore : stink ? POOP.hitScore : SHOVEL.score;
    const pts = base * mult;
    this.score += pts;
    this.stats.bonks += 1;
    if (isCrit) {
      this.stats.crits += 1;
      this.hideTutorial();
    }

    if (stink) {
      this.pooped = false;
      this.viewmodel.setPoopLoaded(false);
      this.fx.poopBurst(impact, this.camera.position);
      if (sneak) this.fx.critBurst(impact, this.camera.position);
      this.fx.ring(impact, sneak ? 0xfff3b0 : 0xd9a25c, sneak ? 1.95 : 1.6, 0.32);
    } else if (isCrit || result.chased) {
      if (result.chased) this.fx.bonkBurst(impact, this.camera.position);
      this.fx.critBurst(impact, this.camera.position);
      this.fx.ring(impact, 0xfff3b0, 1.95, 0.34);
    } else {
      this.fx.bonkBurst(impact, this.camera.position);
      this.fx.ring(impact, 0xffe066, 1.35, 0.28);
    }
    this.fx.sandPuff(new THREE.Vector3(target.x, 0.07, target.z), isCrit ? 10 : 5);

    const pt = TEXTS.popups;
    let sub = `+${formatScore(pts)}${mult > 1 ? `  ×${mult}` : ''}`;
    if (sneak) sub += pt.sneakTag;
    else if (crit) sub += pt.critTag;
    if (result.chased) sub += pt.chaseTag;
    if (stink) sub += pt.poopBonkTag;
    if (result.fled && target.isBoss) sub += pt.bossFleeTag;
    if (result.hpLeft > 0 && target.rageT > 0) sub += pt.angryTag;

    let word;
    let type;
    if (result.fled) {
      word = pick(FLEE_WORDS);
      type = 'fear';
    } else if (result.chased) {
      word = pick(CHASE_WORDS);
      type = 'crit';
    } else if (sneak) {
      word = pick(SNEAK_WORDS);
      type = 'crit';
    } else if (stink && !crit) {
      word = pick(POOP_WORDS);
      type = 'poop';
    } else if (isCrit) {
      word = pick(CRIT_WORDS);
      type = 'crit';
    } else {
      word = pick(BONK_WORDS);
      type = 'bonk';
    }
    this.popup(impact, word, type, sub);
    const editKind = result.fled || result.chased ? 'ko' : sneak || isCrit ? 'crit' : stink ? 'poop' : 'bonk';
    this.clipPulse(result.fled ? 1.0 : isCrit || stink || result.chased ? 0.85 : 0.55, stink ? '#d9a25c' : '#ffe600', editKind);

    // Догнал убегающего или попал в крит: удар звучит и трясёт экран как самый тяжёлый
    const heavy = isCrit || stink || result.chased;
    this.viewmodel.onHit(heavy);
    // Один жирный сэмпл, без слоёв и синтеза: так удар звучит чище и смешнее
    this.sound.play('bonk', { vol: heavy ? 1.0 : 0.95, rate: heavy ? 0.78 : undefined, minGap: 0, pos: impact });
    this.trauma = Math.min(1, this.trauma + (heavy ? 0.92 : 0.7));
    this.fovPunch += heavy ? 14 : 10;
    this.hitStop = Math.max(this.hitStop, heavy ? 0.115 : 0.085);
    this.pushChat(result.chased ? pt.chaseToast : stink ? pt.poopBonkToast : isCrit ? pt.critToast : pt.bonkToast, heavy);
    if (mult >= 4) this.operatorSay('combo');
    else this.operatorSay(sneak ? 'sneak' : stink ? 'poop' : isCrit || result.chased ? 'crit' : 'bonk');

    if (sneak) {
      this.sound.play('grunt', { vol: 0.5, rate: rand(0.8, 0.9), minGap: 0, pos: impact });
    } else if (isCrit || stink) {
      this.sound.play('grunt', { vol: 1.0, rate: rand(1.08, 1.22), minGap: 0, pos: impact });
    } else if (result.chased) {
      this.sound.play('grunt', { vol: 0.95, rate: rand(1.0, 1.12), minGap: 0, pos: impact });
    } else if (result.fled) {
      // Обиженный вой: крокодил сдаётся и удирает
      this.sound.play('grunt', { vol: 0.85, rate: rand(0.92, 1.04), minGap: 0, pos: impact });
      this.sound.synthYelp({ vol: 0.72, pos: impact });
    } else if (result.hpLeft > 0) {
      // Злобное рычание: крокодил бесится от удара по морде
      this.sound.play('grunt', { vol: 0.72, rate: rand(0.72, 0.82), minGap: 0, pos: impact });
      this.sound.play('hiss', { vol: 0.62, rate: rand(0.86, 0.96), minGap: 120, pos: impact });
    }

    if (this.night) {
      // Тихий удар слышен только вблизи, громкий хлопок будит соседей.
      // В селфи-режиме удар по проснувшемуся не поднимает на уши остальных спящих
      if (this.gameMode !== 'selfie') this.emitNoise(target.x, target.z, sneak ? NIGHT.noiseSneakBonk : NIGHT.noiseBonk, target);
    } else if (result.fled || result.chased) {
      this.alertNearby(target, isCrit ? 9 : 7.5, isCrit ? 0.45 : 0.36);
    } else if (heavy) {
      this.alertNearby(target, 8, 0.32);
    }
  }

  throwSand() {
    if (this.mode !== 'playing') return;
    if (this.carriedEgg) return;
    if (this.pendingThrow) return;
    const p = this.player;
    const isPoop = this.pooped && !p.sandLoaded;
    if (!p.sandLoaded && !isPoop) return;
    if (!isPoop && this.gameMode === 'poop') {
      p.sandLoaded = false;
      p.digT = -1;
      p.digProgress = 0;
      this.viewmodel.setPoopLoaded(false);
      this.modeBlocked('onlyPoop');
      return;
    }
    if (this.gameMode === 'selfie') {
      p.sandLoaded = false;
      this.pooped = false;
      p.digT = -1;
      p.digProgress = 0;
      this.viewmodel.setPoopLoaded(false);
      this.modeBlocked('onlySelfie');
      return;
    }
    if (isPoop && this.gameMode === 'sand') {
      this.pooped = false;
      this.viewmodel.setPoopLoaded(false);
      this.modeBlocked('onlySand');
      return;
    }
    if (p.sandCooldown > 0) return;

    // Сначала только замах: груз остаётся на штыке, а частицы, звук броска и снаряд
    // появляются на выпуске (SAND.release), когда лопата уже разогнана вперёд.
    p.sandCooldown = isPoop ? POOP.cooldown : SAND.cooldown;
    p.digT = -1;
    p.digProgress = 0;
    p.poopDigT = -1;
    p.poopProgress = 0;
    this.pendingThrow = { isPoop };
    this.viewmodel.startSand();
    this.throwT = 0;
    this.sound.play('swing', { vol: isPoop ? 0.5 : 0.44, minGap: 0, rate: isPoop ? 0.78 : 1.08, pos: p });
  }

  /** Выпуск груза со штыка: вызывается из update, когда замах дошёл до SAND.release. */
  releaseSand() {
    const pending = this.pendingThrow;
    this.pendingThrow = null;
    if (!pending) return;
    if (this.mode !== 'playing') return;
    const p = this.player;
    const isPoop = !!pending.isPoop;
    p.sandLoaded = false;
    if (isPoop) {
      this.pooped = false;
      this.viewmodel.setPoopLoaded(false);
    }
    this.sound.play('sandThrow', { vol: isPoop ? 0.9 : 0.85, minGap: 0, rate: isPoop ? 0.62 : 1, pos: p });
    if (this.night) this.emitNoise(p.x, p.z, isPoop ? POOP.throwNoise : SAND.throwNoise);

    const cp = Math.cos(p.pitch);
    const sp = Math.sin(p.pitch);
    const sy = Math.sin(p.yaw);
    const cy = Math.cos(p.yaw);
    const dirX = -sy * cp;
    const dirY = sp;
    const dirZ = -cy * cp;
    // Направление веера частиц: вперёд и обязательно с подъёмом, чтобы сход груза читался дугой
    const flingDir = new THREE.Vector3(dirX, Math.max(dirY, 0) + 0.16, dirZ).normalize();

    // Песок и говно сходят прямо со штыка лопаты в её текущей позе
    this.camera.updateMatrixWorld(true);
    const origin = this.viewmodel.getSandOrigin(new THREE.Vector3());

    const target = this.getAimedCroc('sand');
    let end;
    let croc = null;
    let aimedAtMouth = false;

    if (target) {
      croc = target;
      aimedAtMouth = target.isMouthOpen();
      end = this.getAimPoint(target, 'sand', new THREE.Vector3()).clone();
    } else {
      const flatDist = 11.5;
      end = new THREE.Vector3(p.x + dirX * flatDist, EYE - 0.2 + dirY * flatDist, p.z + dirZ * flatDist);
      if (dirY < -0.02) {
        const t = (EYE - 0.2 - 0.08) / -dirY;
        const dist = clamp(t, 1.2, 16);
        end.set(p.x + dirX * dist, 0.08, p.z + dirZ * dist);
      }
      const rr = Math.hypot(end.x, end.z);
      if (rr > ARENA.crocBound) {
        end.x *= ARENA.crocBound / rr;
        end.z *= ARENA.crocBound / rr;
      }
    }

    if (isPoop) {
      this.fx.stinkPuff(origin, 12);
      this.fx.poopFling(origin, flingDir);
      this.fx.poopStream(origin, end, SAND.travel, 42);
    } else {
      this.fx.sandPuff(origin, 12);
      this.fx.sandFling(origin, flingDir);
      this.fx.sandStream(origin, end, SAND.travel, 56);
    }
    this.projectiles.push({ t: SAND.travel, croc, point: end.clone(), aimedAtMouth, poop: isPoop });
    this.fovPunch += isPoop ? 3.0 : 1.5;
    if (isPoop) this.trauma = Math.min(1, this.trauma + 0.1);
  }

  updateProjectiles(dt) {
    if (!this.projectiles.length) return;
    const remaining = [];
    for (const pr of this.projectiles) {
      pr.t -= dt;
      if (pr.t > 0) {
        remaining.push(pr);
        continue;
      }
      if (this.mode !== 'playing') continue;

      const c = pr.croc;
      if (!c || c.inPool || c.state === 'flee') {
        if (pr.poop) {
          this.fx.poopBurst(pr.point, this.camera.position);
          this.fx.stinkPuff(pr.point, 8);
        } else {
          this.fx.sandBurst(pr.point, { count: 11, power: 2.4 });
        }
        // Груз упал в песок (или цель уже нырнула): на месте падения тоже встаёт завеса
        this.fx.throwCurtain(pr.point, !!pr.poop);
        continue;
      }

      // Пасть была открыта в момент выпуска — засчитываем в пасть, даже если за время
      // полёта (SAND.travel) крокодил успел её прикрыть. Игрок видел открытую пасть, когда бросал.
      if (pr.aimedAtMouth || c.isMouthOpen()) {
        this.resolveSandInMouth(c, !!pr.poop);
      } else {
        this.resolveSandMiss(c, !!pr.poop);
      }
    }
    this.projectiles = remaining;
  }

  resolveSandInMouth(c, isPoop = false) {
    const mouth = c.getMouthWorld(new THREE.Vector3());
    // Босса один бросок в пасть не нейтрализует: только злит и ненадолго сбивает с толку
    const res = c.sandInMouth(isPoop, { stun: isPoop ? POOP.stun * 0.45 : 0.42 });
    if (res.blocked) {
      // Правила боссов: бросок в пасть не берёт (Борис в броне, у Клавдии живы детишки)
      this.bossBlockFeedback(mouth, res.blockReason || 'armor', {
        isPoop,
        sand: !isPoop,
        curtain: true,
        kind: isPoop ? 'poop' : 'sand',
        pulseKind: isPoop ? 'poop' : 'sand',
        sound: 'sandHit',
        rate: isPoop ? 0.7 : 1,
        trauma: 0.22,
      });
      return;
    }
    this.hideTutorial();

    const mult = this.registerCombo();
    const baseScore = isPoop ? POOP.throwScore : SAND.score;
    const pts = baseScore * mult;
    this.score += pts;
    this.stats.sandHits += 1;
    if (isPoop) this.stats.poops += 1;

    if (isPoop) {
      this.fx.poopBurst(mouth, this.camera.position);
      this.fx.stinkPuff(mouth, 8);
      this.fx.ring(mouth, 0x8a6b2f, 1.6, 0.32);
    } else {
      this.fx.sandBurst(mouth, { count: 18, power: 4.4 });
      this.fx.ring(mouth, 0xffd166, 1.35, 0.28);
    }
    // После попадания над крокодилом поднимается завеса песка или вони
    this.fx.throwCurtain(mouth, isPoop);

    let sub = `+${formatScore(pts)}${mult > 1 ? `  ×${mult}` : ''}`;
    if (isPoop) sub += TEXTS.popups.poopFaceTag;
    if (c.isBoss) sub += res.fled ? TEXTS.popups.bossDownTag : TEXTS.popups.bossResistTag;
    this.popup(mouth, isPoop ? pick(POOP_WORDS) : pick(SAND_WORDS), isPoop ? 'poop' : 'sand', sub);
    this.clipPulse(isPoop ? 0.9 : 0.72, isPoop ? '#d9a25c' : '#00f2ea', isPoop ? 'poop' : 'sand');

    this.sound.play('sandHit', { vol: 1.0, minGap: 0, rate: isPoop ? 0.7 : 1, pos: mouth });
    if (isPoop) {
      if (res.fled) {
        this.sound.play('grunt', { vol: 0.85, rate: rand(0.92, 1.04), minGap: 0, pos: mouth });
        this.sound.synthYelp({ vol: 0.72, pos: mouth });
      } else {
        // Говно в пасть: крокодил впадает в ярость — мокрое «бвэ», низкий рык, злое шипение и клац зубами
        this.sound.synthCrocYuck({ vol: 0.9, pos: mouth });
        this.sound.play('grunt', { vol: 1.0, rate: rand(0.6, 0.7), minGap: 0, pos: mouth });
        this.sound.play('hiss', { vol: 0.85, rate: rand(0.78, 0.9), minGap: 0, pos: mouth });
        this.sound.play('snap', { vol: 0.7, rate: rand(0.82, 0.92), minGap: 0, pos: mouth });
      }
    } else {
      // Песок в пасть: сухое отплёвывание «пф-кха» и лёгкое раздражённое рычание
      this.sound.synthCrocSpit({ vol: 0.9, pos: mouth });
      this.sound.play('grunt', { vol: 0.58, rate: rand(0.86, 0.98), minGap: 60, pos: mouth });
      this.sound.play('hiss', { vol: 0.4, rate: rand(0.95, 1.08), minGap: 60, pos: mouth });
    }
    this.trauma = Math.min(1, this.trauma + (isPoop ? 0.42 : 0.3));
    this.fovPunch += isPoop ? 4.4 : 3.2;
    this.pushChat(c.isBoss && !res.fled
      ? TEXTS.popups.bossResistToast
      : isPoop ? TEXTS.popups.poopFaceToast : TEXTS.popups.sandFaceToast, true);
    if (mult >= 4) this.operatorSay('combo');
    else this.operatorSay(isPoop ? 'poop' : 'sand');
    this.hitStop = Math.max(this.hitStop, isPoop ? 0.09 : 0.06);
    if (this.night) this.emitNoise(c.x, c.z, NIGHT.noiseDive * 0.75, c);
    else this.alertNearby(c, 8, 0.3);
  }

  resolveSandMiss(c, isPoop = false) {
    const face = c.getFaceWorld(new THREE.Vector3());
    let dirX = c.x - this.player.x;
    let dirZ = c.z - this.player.z;
    const dl = Math.hypot(dirX, dirZ) || 1;
    dirX /= dl;
    dirZ /= dl;

    if (isPoop) {
      // Говно и мимо пасти работает: бьёт по морде, надолго вырубает и оставляет пасть приоткрытой
      const res = c.sandFace(dirX, dirZ, { dmg: POOP.missDamage, stun: POOP.missStun, stink: true });
      if (res.blocked) {
        // Правила боссов: говно по морде мимо пасти не берёт Гену, Бориса и Клавдию с детишками
        this.bossBlockFeedback(face, res.blockReason || 'armor', {
          isPoop: true,
          curtain: true,
          kind: 'poop',
          pulseKind: 'poop',
          sound: 'sandHit',
          rate: 0.78,
          trauma: 0.2,
        });
        return;
      }
      const mult = this.registerCombo();
      const pts = (POOP.missScore + (res.fled ? 220 : 0)) * mult;
      this.score += pts;
      this.stats.poops += 1;
      this.fx.poopBurst(face, this.camera.position);
      this.fx.stinkPuff(face, 8);
      this.fx.ring(face, 0x8a6b2f, 1.3, 0.26);
      this.fx.throwCurtain(face, true);
      const pt = TEXTS.popups;
      let sub = `+${formatScore(pts)}${mult > 1 ? `  ×${mult}` : ''}${pt.faceTag}`;
      if (res.fled) sub += pt.stinkTag;
      if (c.isBoss && !res.fled) sub += pt.bossResistTag;
      this.popup(face, pick(POOP_WORDS), 'poop', sub);
      this.clipPulse(0.6, '#d9a25c', 'poop');
      this.trauma = Math.min(1, this.trauma + 0.26);
      this.fovPunch += 3.2;
      this.hitStop = Math.max(this.hitStop, 0.055);
      this.sound.play('sandHit', { vol: 0.9, rate: 0.78, minGap: 0, pos: face });
      if (res.fled) {
        this.sound.play('grunt', { vol: 0.85, rate: rand(0.92, 1.04), minGap: 0, pos: face });
        this.sound.synthYelp({ vol: 0.72, pos: face });
      } else {
        // Говно по морде: та же мокрая брезгливость и ярость, что и в пасть
        this.sound.synthCrocYuck({ vol: 0.9, pos: face });
        this.sound.play('grunt', { vol: 1.0, rate: rand(0.6, 0.7), minGap: 0, pos: face });
        this.sound.play('hiss', { vol: 0.85, rate: rand(0.78, 0.9), minGap: 0, pos: face });
        this.sound.play('snap', { vol: 0.7, rate: rand(0.82, 0.92), minGap: 0, pos: face });
      }
      this.pushChat(res.fled ? pt.stinkToast : c.isBoss ? pt.bossResistToast : pt.poopFaceToast2, true);
      this.operatorSay(mult >= 4 ? 'combo' : 'poop');
      if (res.fled) {
        if (!this.night) this.alertNearby(c, 7, 0.28);
      } else if (this.night) {
        this.emitNoise(c.x, c.z, POOP.throwNoise, c);
      }
      return;
    }

    const stunned = c.sandFace(dirX, dirZ);
    if (stunned.blocked) {
      // Правила боссов: песок мимо пасти бесполезен
      this.bossBlockFeedback(face, stunned.blockReason || 'gena', {
        sand: true,
        curtain: true,
        kind: 'miss',
        pulseKind: 'sand',
        sound: 'sandHit',
        rate: 1.1,
        trauma: 0.12,
      });
      return;
    }
    this.fx.sandBurst(face, { count: 10, power: 3.1 });
    this.fx.ring(face, 0xffffff, 0.75, 0.18);
    this.fx.throwCurtain(face, false);
    this.popup(face, pick(MISS_WORDS), 'miss', stunned && stunned.hit ? TEXTS.popups.needOpenMouth : '');
    this.trauma = Math.min(1, this.trauma + 0.07);
    this.sound.play('sandThrow', { vol: 0.55, rate: 1.25, minGap: 0, pos: face });
    // Песок попал по морде мимо пасти: короткое отплёвывание и недовольное рычание
    this.sound.synthCrocSpit({ vol: 0.78, pos: face });
    this.sound.play('grunt', { vol: 0.48, rate: rand(0.88, 1.0), minGap: 80, pos: face });
    if (this.night) this.emitNoise(c.x, c.z, 2.4, c);
  }

  handleDive(croc) {
    if (this.mode !== 'playing') return;
    if (this.night) this.emitNoise(croc.x, croc.z, NIGHT.noiseDive, croc);
    const landing = new THREE.Vector3(croc.x, 0.08, croc.z);
    this.fx.splash(landing, 36);
    const ringPos = new THREE.Vector3(croc.x, 0.4, croc.z);
    this.fx.ring(ringPos, 0xbffcf4, 2.2, 0.42);
    this.sound.play('splash', { vol: 0.9, minGap: 60, pos: landing });
    this.trauma = Math.min(1, this.trauma + 0.26);

    const pts = 250;
    this.score += pts;
    this.stats.sent += 1;
    this.popup(new THREE.Vector3(croc.x, 1.25, croc.z), pick(WATER_WORDS), 'water', TEXTS.popups.toPool(pts));
    this.pushChat(TEXTS.popups.crocDownToast, true);
  }

  frontPopupPos(dist = 2.2) {
    const p = this.player;
    const cp = Math.cos(p.pitch);
    return new THREE.Vector3(
      p.x - Math.sin(p.yaw) * cp * dist,
      EYE + Math.sin(p.pitch) * dist - 0.12,
      p.z - Math.cos(p.yaw) * cp * dist,
    );
  }

  handleLungeMiss(croc) {
    if (this.mode !== 'playing') return;
    this.popup(this.frontPopupPos(2.2), pick(DODGE_WORDS), 'dodge', TEXTS.popups.missWindow);
    this.sound.play('dodge', { vol: 0.35, rate: 1.08, minGap: 120, pos: croc });
  }

  handleStir(croc) {
    if (this.mode !== 'playing') return;
    this.sound.play('grunt', { vol: 0.48, rate: rand(0.72, 0.86), minGap: 160, pos: croc });
  }

  /** Достанет ли начатый выпад до героя и можно ли сейчас показывать полосу уворота.
   *  yawOverride — проверить выпад с другим разворотом (например, с текущим, если
   *  крокодил замер на замахе и уже не довернётся). */
  lungeThreatens(croc, yawOverride) {
    const p = this.player;
    const d = Math.hypot(croc.x - p.x, croc.z - p.z);
    if (d > SLOWMO.triggerDist + (croc.isBoss ? 2 : 0)) return false;
    // QTE только если выпад реально грозит герою: если он успел отойти в сторону или
    // отбежать, пока крокодил замахивался, крокодил просто кусает пустоту — без слоу-мо,
    // смены камеры и «уворота» от пасти, которая до героя не достаёт
    // В селфи неуязвимость от уворота не спасает от чужой пасти, поэтому выпад,
    // который реально дотянется, обязан открыть QTE (или встать в очередь) даже
    // во время чужих i-frames — иначе крокодил кусает без единого шанса увернуться
    const selfie = this.gameMode === 'selfie';
    if (p.hitT >= 0 || (p.invuln > 0 && !selfie)) return false;
    return croc.willLungeBite(p.x, p.z, yawOverride);
  }

  /** Запуск QTE на крокодиле: слоу-мо, камера, полоса. В записи замедления нет,
   *  но полоса уворота тоже открывается только в момент выпада: до него крокодил
   *  успевает показать замах с красным кольцом, как в обычной игре. */
  beginLungeQte(croc) {
    const recNow = this.recLive();
    if (recNow) {
      // В записи с оператора замедления и вспышек слоу-мо нет: только короткая пауза
      this.slowmoCd = 0.35;
    } else {
      this.slowmoT = SLOWMO.duration;
      this.slowmoCd = SLOWMO.cooldown;
      if (this.app) this.app.classList.add('is-slowmo');
    }
    // Импульс камеры, дрожь и вспышка фокуса
    this.fovPunch += 11;
    this.trauma = Math.min(1, this.trauma + 0.34);
    // Одно кольцо и немного брызг у морды: взгляд цепляется за крокодила без перегруза эффектами
    const face = croc.getFaceWorld(new THREE.Vector3());
    this.fx.ring(face, 0xfff3b0, 2.1, 0.5);
    this.fx.sandBurst(face, { count: 8, power: 1.8 });
    this.sound.play('hiss', { vol: 0.95, rate: 0.58, minGap: 0, pos: face });
    this.sound.play('swing', { vol: 0.5, rate: 0.5, minGap: 0, pos: face });
    this.startQte(croc);
  }

  /** Крокодил пошёл в выпад: время почти встаёт (в записи — без замедления), камера
   *  наезжает, полоса уворота открывается на старте выпада, а крокодил замирает с
   *  распахнутой пастью (holdLunge), пока игрок целится: укус не приходит раньше зоны.
   *  Замах с красным кольцом до этого проходит свободно, как в обычной игре. */
  handleLunge(croc) {
    if (this.mode !== 'playing') return;
    // QTE на этого крокодила уже открыто: второй раз не запускаем
    if (this.qte && this.qte.croc === croc) return;
    if (!this.lungeThreatens(croc)) return;
    if (this.qte || this.slowmoCd > 0) {
      // Крокодил замирает на старте выпада и ждёт своей очереди: укуса без шанса быть не должно
      if (!this._qtePending.includes(croc)) this._qtePending.push(croc);
      return;
    }
    this.beginLungeQte(croc);
  }

  /** Очередь выпадов: отцепляет тех, кто уже не опасен, и запускает QTE следующему. */
  updateQteQueue() {
    // `handleLunge` вызывается один раз на старте выпада, а крокодил доворачивает к
    // герою уже в полёте: если на старте проверка угрозы не прошла, выпад так и остался
    // бы без окна. Каждый кадр добираем таких, пока укус не засчитан.
    for (let i = 0; i < this.crocs.length; i++) {
      const c = this.crocs[i];
      if (c.state !== 'lunge' || c.biteResolved || c.inPool || c.defeated) continue;
      if (this.qte && this.qte.croc === c) continue;
      if (this._qtePending.includes(c)) continue;
      if (this.lungeThreatens(c)) this._qtePending.push(c);
    }
    if (!this._qtePending.length) return;
    for (let i = this._qtePending.length - 1; i >= 0; i--) {
      const c = this._qtePending[i];
      // Из очереди убираем только тех, кто вышел из выпада или выбыл вовсе. Пока
      // крокодил ещё в `lunge`, он доворачивает к герою и дотянется, а `handleLunge`
      // вызывается один раз на старте выпада: выкинуть его сейчас значит получить
      // укус без единого окна уворота (поймано ботом на режиме яиц, ~2 прогонов из 10).
      const gone = !c || c.inPool || c.defeated || !this.crocs.includes(c)
        || (c.state !== 'lunge' && c.state !== 'windup');
      if (gone) this._qtePending.splice(i, 1);
    }
    if (this.mode !== 'playing' || this.qte) return;
    const next = this._qtePending[0];
    if (!next) return;
    // Выпад ещё не достает (герой в неуязвимости или отошёл): ждём, не сжигая очередь.
    if (!this.lungeThreatens(next)) return;
    this._qtePending.shift();
    this.beginLungeQte(next);
  }

  /** Что показать в центре кольца QTE: на компьютере ЛКМ, на телефоне кнопку с лопатой. */
  qteKeyHtml() {
    if (!this.mobile) return `<span class="qte__kbd">${TEXTS.qte.mouseKey}</span>`;
    // В селфи лопаты нет: на телефоне в кольце палец, а не штык
    if (this.gameMode === 'selfie') return '<span class="qte__tap"><span class="qte__finger" aria-hidden="true">👆</span></span>';
    return '<span class="qte__tap"><span class="shovel-ico" aria-hidden="true"></span></span>';
  }

  /** Можно ли сейчас контратаковать лопатой во второй фазе QTE. */
  canCounterAttack(croc = this.qte && this.qte.croc) {
    // Селфи: лопаты нет вовсе. Песок и говно: бить лопатой запрещено правилами.
    // Яйца: пока яйцо на штыке, им не ударить - только уйти от пасти.
    if (this.gameMode === 'selfie' || this.gameMode === 'sand' || this.gameMode === 'poop') return false;
    if (this.gameMode === 'eggs' && this.carriedEgg) return false;
    // Правила боссов: Гену и Клавдию с живыми детишками контратакой не взять
    if (croc && typeof croc.counterImmune === 'function' && croc.counterImmune()) return false;
    return true;
  }

  /** Случайное положение окна успеха на шкале QTE: каждый раз новое и не рядом с прошлым. */
  rollQteZone(phase) {
    const cfg = phase === 2 ? SLOWMO.counter : SLOWMO.dodge;
    const width = Math.max(0.08, cfg.zone[1] - cfg.zone[0]);
    // Окно гуляет по всей рабочей части шкалы: от раннего участка до позднего
    const lo = 0.16;
    const hi = 0.84 - width;
    const hist = this._qteZoneHist || (this._qteZoneHist = []);
    let z0 = lo + Math.random() * (hi - lo);
    for (let k = 0; k < 10; k++) {
      const center = z0 + width / 2;
      if (hist.every((c) => Math.abs(center - c) > 0.14)) break;
      z0 = lo + Math.random() * (hi - lo);
    }
    hist.push(z0 + width / 2);
    if (hist.length > 6) hist.shift();
    return [z0, z0 + width];
  }

  /** Показать фазу QTE: 1 это уворот, 2 это контратака. */
  qteShowPhase() {
    const q = this.qte;
    const d = this.dom;
    if (!q || !d.qteOverlay) return;
    if (q.phase === 2 && !this.canCounterAttack(q.croc)) {
      this.clearQte();
      return;
    }
    const cfg = q.phase === 2 ? SLOWMO.counter : SLOWMO.dodge;
    q.delay = cfg.delay;
    q.window = cfg.window;
    // Окно уворота/контрудара каждый раз в случайном месте шкалы, а не в фиксированных 0.6..0.8
    const zone = this.rollQteZone(q.phase);
    q.z0 = zone[0];
    q.z1 = zone[1];
    // Полоса идёт по своим часам, а крокодил на время уворота замирает на выпаде
    // (holdLunge): укус не приходит раньше, чем бегунок дойдёт до зоны
    // Каждая фаза начинается с чистого таймера: иначе вторая полоса стартует уже за серединой
    q.t = 0;
    q.lock = 0;
    q.earlyT = 0;
    q.stage = 'bar';
    const el = d.qteOverlay;
    const phase2 = q.phase === 2;
    el.classList.remove('is-success', 'is-fail', 'is-urgent', 'is-early', 'is-locked', 'is-live');
    el.classList.toggle('is-phase2', phase2);
    el.style.setProperty('--p', '0');
    el.style.setProperty('--z0', String(q.z0));
    el.style.setProperty('--z1', String(q.z1));
    d.qteLabel.textContent = phase2 ? TEXTS.qte.counter : TEXTS.qte.dodge;
    d.qteKey.innerHTML = this.qteKeyHtml();
    d.qteSub.textContent = phase2
      ? this.mobile ? TEXTS.qte.pressCounterMobile : TEXTS.qte.pressCounterDesktop
      : this.mobile ? TEXTS.qte.pressMobile : TEXTS.qte.pressDesktop;
    void el.offsetWidth;
    el.classList.add('is-live');
  }

  /** QTE в супер-слоу-мо: две фазы подряд. Сначала полоса уворота, потом полоса контратаки. */
  startQte(croc) {
    const d = this.dom;
    if (!d.qteOverlay) return;
    const recNow = this.recLive();
    this.qte = {
      croc,
      // В записи QTE идёт в реальном времени, без слоу-мо: открывается на выпаде,
      // а крокодил замирает на нём, пока горит полоса уворота
      rec: recNow,
      phase: 1,
      t: 0,
      delay: SLOWMO.dodge.delay,
      window: SLOWMO.dodge.window,
      z0: SLOWMO.dodge.zone[0],
      z1: SLOWMO.dodge.zone[1],
      side: Math.random() < 0.5 ? -1 : 1,
      // Стадия: 'bar' — крутится полоса, 'swing' — герой заносит лопату, 'hold' — удар
      // уже нанесён и кадр держится, 'miss' — вторая фаза провалена, 'failed' — первая
      stage: 'bar',
      hitT: -1,
      finishing: 0,
      // Провал первой фазы: крокодил уже доводит бросок, а герой остаётся в кадре
      // и полностью проигрывает укус с кувырком, прежде чем вернётся первый взгляд
      failed: false,
      failedT: 0,
      bitten: false,
      lock: 0,
      earlyT: 0,
    };
    // Камера QTE всегда слева от героя: друг с телефоном снимает справа и не перекрывает кадр
    this.qteCamSide = -1;
    this.qteCamPhaseK = 0;
    this.qteOrbitT = 0;
    // На время QTE переходим в вид от третьего лица: герой и атака видны со стороны
    if (this.avatar) this.avatar.group.visible = true;
    this.viewmodel.setVisible(false);
    // В QTE игрок ничего не контролирует: гасим зажатые кнопки, удар и копание
    const p = this.player;
    this.attackHeld = false;
    this.swingT = -1;
    this.swingHitDone = true;
    p.vx = 0;
    p.vz = 0;
    p.digT = -1;
    p.digProgress = 0;
    p.poopDigT = -1;
    p.poopProgress = 0;
    d.qteOverlay.classList.remove('hidden');
    if (this.app) this.app.classList.add('is-qte');
    this.qteShowPhase();
    this.sound.play('swing', { vol: 0.5, rate: 0.42, minGap: 0, pos: p });
    if (!recNow) this.sound.synthSlowIn({ vol: 0.8 });
    this.clipPulse(0.8, '#00f2ea', 'qte');
    this.operatorSay('qte');
  }

  clearQte() {
    // Режим яиц: после любого QTE крокодилы берут паузу, чтобы следующий не начинал замах
    // в тот же миг и герой успевал перевести дух и унести яйцо
    if (this.mode === 'playing' && this.gameMode === 'eggs') {
      this._eggAtkGap = Math.max(this._eggAtkGap || 0, EGG_ATTACK_GAP);
    }
    this.qte = null;
    this.qteSlideT = -1;
    this.qteSwingT = -1;
    this.qteDodgeT = -1;
    this.qteAimCur = 0;
    if (this.dom && this.dom.impactFx) this.dom.impactFx.classList.remove('is-on');
    // После QTE обычное слоу-мо быстро отпускает, чтобы не затягивать паузу
    if (this.slowmoT > 0.2) this.slowmoT = 0.2;
    if (this.app) this.app.classList.remove('is-qte');
    // QTE закончилось: герой снова смотрит от первого лица, модель для кадра со стороны прячется
    if (this.avatar) this.avatar.group.visible = false;
    if ((this.mode === 'playing' || this.mode === 'paused') && this.gameMode !== 'selfie') this.viewmodel.setVisible(true);
    const o = this.dom.qteOverlay;
    if (!o) return;
    o.classList.add('hidden');
    o.classList.remove('is-live', 'is-success', 'is-fail', 'is-urgent', 'is-phase2', 'is-early', 'is-locked');
  }

  updateQte(realDt) {
    const q = this.qte;
    if (!q) return;
    const d = this.dom;
    const el = d.qteOverlay;
    if (q.failed) {
      // Первая фаза провалена: ждём, пока крокодил действительно куснёт, а герой
      // отлетит кубарем и приземлится; только после этого отпускаем QTE-камеру
      q.failedT += realDt;
      const p = this.player;
      if (p.hitT >= 0) q.bitten = true;
      const croc = q.croc;
      const lungeOver = !croc || croc.state !== 'lunge' || croc.inPool;
      if ((q.bitten && p.hitT < 0) || (!q.bitten && lungeOver) || q.failedT > 3.2) this.clearQte();
      return;
    }
    if (q.stage === 'swing') {
      // Герой заносит лопату; удар и весь импакт случаются ровно в момент касания штыка
      this.slowmoT = Math.max(this.slowmoT, 0.45);
      if (this.qteSwingT < 0 || this.qteSwingT >= SHOVEL.hitTime) {
        this.applyCounterImpact(q);
        q.stage = 'hold';
        q.hitT = 0;
        q.finishing = SLOWMO.counterHold;
      }
      return;
    }
    if (q.stage === 'hold') {
      // Кадр удара держится: крокодил отлетает в лёгком замедлении, камера догорает
      q.hitT += realDt;
      this.slowmoT = Math.max(this.slowmoT, 0.45);
      q.finishing -= realDt;
      if (q.finishing <= 0) this.clearQte();
      return;
    }
    if (q.stage === 'dodged') {
      // Контратака недоступна (селфи, песок, говно, яйцо на штыке): уворот засчитан,
      // коротко держим кадр уворота и закрываем QTE без удара
      this.slowmoT = Math.max(this.slowmoT, 0.3);
      q.finishing -= realDt;
      if (q.finishing <= 0) this.clearQte();
      return;
    }
    if (q.stage === 'miss') {
      // Вторая фаза упущена: короткая пауза с полосой и возврат в игру
      q.finishing -= realDt;
      if (q.finishing <= 0) this.clearQte();
      return;
    }
    const cst = q.croc ? q.croc.state : '';
    // Крокодил замер на замахе (полоса уворота) или доводит выпад/приходит в себя
    const crocOk = !!q.croc && !q.croc.inPool && (cst === 'lunge' || cst === 'windup' || cst === 'recover');
    if (!crocOk) {
      this.clearQte();
      return;
    }
    // Пока игрок думает над полосой, слоу-мо не должно истечь раньше времени
    this.slowmoT = Math.max(this.slowmoT, 0.3);
    if (q.lock > 0) q.lock = Math.max(0, q.lock - realDt);
    if (q.earlyT > 0) {
      q.earlyT -= realDt;
      if (q.earlyT <= 0) {
        el.classList.remove('is-early');
        d.qteLabel.textContent = q.phase === 2 ? TEXTS.qte.counter : TEXTS.qte.dodge;
      }
    }
    el.classList.toggle('is-locked', q.lock > 0);
    q.t += realDt;
    const p = clamp((q.t - q.delay) / q.window, 0, 1);
    el.style.setProperty('--p', p.toFixed(3));
    const urgent = p > q.z1 - 0.12;
    if (q.earlyT <= 0) el.classList.toggle('is-urgent', urgent);
    if (q.t >= q.delay + q.window) {
      // Не успел: в первой фазе крокодил доводит бросок, во второй просто уходим без контратаки
      this.qteMiss('timeout');
    }
  }

  /** Промах по полосе QTE: поздно, рано на всю полосу или окно закрылось. */
  qteMiss() {
    const q = this.qte;
    if (!q || q.finishing > 0 || q.failed) return;
    const d = this.dom;
    const el = d.qteOverlay;
    const isDodge = q.phase === 1;
    q.lock = 0;
    q.earlyT = 0;
    if (isDodge) {
      // Уворот сорван: не прячем героя, а даём крокодилу довести бросок и куснуть
      q.failed = true;
      q.failedT = 0;
      q.bitten = this.player.hitT >= 0;
    } else {
      q.stage = 'miss';
      q.finishing = SLOWMO.dodgeHold;
    }
    el.classList.remove('is-live', 'is-urgent', 'is-early', 'is-locked', 'is-success', 'is-phase2');
    el.classList.add('is-fail');
    d.qteLabel.textContent = isDodge ? TEXTS.qte.late : TEXTS.qte.noCounter;
    d.qteKey.innerHTML = isDodge ? '<span class="qte__boom">💥</span>' : this.qteKeyHtml();
    d.qteSub.textContent = isDodge ? TEXTS.qte.failed : '';
    this.popup(this.frontPopupPos(2.2), d.qteLabel.textContent, 'miss', '');
    this.sound.play('dodge', { vol: 0.3, rate: 0.7, minGap: 0 });
  }

  /** Первая фаза пройдена: герой уходит с линии укуса, полоса переключается на контратаку. */
  qteDodgeSuccess() {
    const q = this.qte;
    if (!q || q.stage !== 'bar' || q.failed || q.phase !== 1) return false;
    const croc = q.croc;
    const cst = croc ? croc.state : '';
    // Нажать можно и на замахе, пока крокодил замер за полосой, и на выпаде (селфи)
    const stateOk = cst === 'windup' || cst === 'lunge' || cst === 'recover';
    if (!croc || !stateOk || croc.inPool) {
      this.clearQte();
      return false;
    }
    // Укус уже не засчитается: крокодил проскакивает мимо, а герой готовит лопату.
    // biteImmune переживает setState('lunge'), который сбрасывает biteResolved
    croc.biteResolved = true;
    croc.biteImmune = true;
    // Уворот на замахе: крокодил больше не ждёт, а сразу доводит замах и бросается
    // мимо героя: выпад виден в кадре, а контратака приходится на его «recover»
    if (cst === 'windup') croc.stateTime = Math.max(croc.stateTime, croc.windupTime - 0.12);
    const p = this.player;
    // Линия атаки: от крокодила к герою. Уходим вбок именно от неё (в сторону q.side)
    // и чуть назад, чтобы пасть пронеслась мимо, а не по тому месту, где стоял герой.
    // Направление не зависит от того, куда был повёрнут игрок в момент броска
    const adx = p.x - croc.x;
    const adz = p.z - croc.z;
    const adl = Math.hypot(adx, adz) || 1;
    const ax = adx / adl;
    const az = adz / adl;
    let lx = az * q.side;
    let lz = -ax * q.side;
    const lat = SLOWMO.dodgeShift;
    const back = SLOWMO.dodgeBack || 0;
    const mx = lx * lat + ax * back;
    const mz = lz * lat + az * back;
    // У границы арены clampPlayer может обрезать отлёт: тогда пробуем уйти в другую
    // сторону от пасти, чтобы уворот всё равно был зрелищным, а не топтанием на месте
    const ox = p.x;
    const oz = p.z;
    const want = Math.hypot(mx, mz);
    p.x = ox + mx;
    p.z = oz + mz;
    this.clampPlayer();
    let got = Math.hypot(p.x - ox, p.z - oz);
    let useMx = mx;
    let useMz = mz;
    if (got < want * 0.85) {
      const mx2 = -lx * lat + ax * back;
      const mz2 = -lz * lat + az * back;
      p.x = ox + mx2;
      p.z = oz + mz2;
      this.clampPlayer();
      const got2 = Math.hypot(p.x - ox, p.z - oz);
      if (got2 > got + 0.15) {
        q.side = -q.side;
        lx = -lx;
        lz = -lz;
        useMx = mx2;
        useMz = mz2;
        got = got2;
      } else {
        p.x = ox + useMx;
        p.z = oz + useMz;
        this.clampPlayer();
      }
    }
    // Модель героя должна доехать ровно из старой точки в новую (с учётом клампа)
    this.qteSlideX = ox - p.x;
    this.qteSlideZ = oz - p.z;
    this.qteSlideT = 0;
    this.qteDodgeT = 0;
    this.qteDodgeDir = q.side;
    p.invuln = Math.max(p.invuln, SLOWMO.dodgeInvuln);
    // Наклон и присед уворота теперь целиком в анимации модели (qteDodgeT),
    // старый короткий leanT только складывался бы с ней вторым креном
    p.leanT = 0;
    p.leanDirX = lx;
    p.leanDirZ = lz;
    p.vx = 0;
    p.vz = 0;
    p.digT = -1;
    p.digProgress = 0;
    p.poopDigT = -1;
    p.poopProgress = 0;
    this.fx.sandPuff(new THREE.Vector3(p.x, 0.07, p.z), 6);
    this.fx.ring(new THREE.Vector3(p.x, 0.95, p.z), 0x9cecff, 1.25, 0.3);
    this.popup(this.frontPopupPos(2.0), TEXTS.qte.dodge, 'dodge', '');
    this.sound.play('dodge', { vol: 0.72, rate: 1.2, minGap: 0 });
    this.trauma = Math.min(1, this.trauma + 0.2);
    this.fovPunch += 5;
    this.clipPulse(0.7, '#00f2ea', 'dodge');
    this.operatorSay('dodge');
    this.slowmoT = Math.max(this.slowmoT, 1.45);
    // Контратаки нет: в селфи лопаты нет, в песке и говне бить нельзя, а с яйцом
    // на штыке удар его уронит. Уворот уже прошёл - закрываем QTE без второй фазы.
    if (!this.canCounterAttack(croc)) {
      q.stage = 'dodged';
      // В яйцах с яйцом на лопате контратаки нет: крокодил после промаха дольше
      // приходит в себя, чтобы герой успел убежать, а не ловил QTE подряд
      if (this.gameMode === 'eggs' && croc) croc.staggerExtra = Math.max(croc.staggerExtra || 0, 1.3);
      // Даём кувырку докрутиться целиком, чтобы уворот было видно в кадре
      q.finishing = Math.max(SLOWMO.dodgeHold, QTE_DODGE_T - 0.04);
      const el = this.dom.qteOverlay;
      if (el) {
        el.classList.add('is-success');
        el.classList.remove('is-live', 'is-urgent', 'is-locked', 'is-early', 'is-fail', 'is-phase2');
      }
      if (this.dom.qteLabel) this.dom.qteLabel.textContent = TEXTS.qte.dodge;
      if (this.dom.qteSub) this.dom.qteSub.textContent = '';
      return true;
    }
    q.phase = 2;
    this.qteCamPhaseK = 0;
    this.qteOrbitT = Math.min(this.qteOrbitT || 0, 0.9);
    this.qteShowPhase();
    return true;
  }

  /** Вторая фаза QTE пройдена: герой заносит лопату. Сам удар и весь импакт — в момент
   *  касания штыка (applyCounterImpact), поэтому вспышка и полёт не идут впереди замаха. */
  qteSuccess() {
    const q = this.qte;
    if (!q || q.stage !== 'bar' || q.failed) return false;
    if (!this.canCounterAttack(q.croc)) {
      this.clearQte();
      return false;
    }
    const croc = q.croc;
    // Вторая полоса горит, пока крокодил доводит замах, проносится мимо и тяжело
    // дышит в «recover»: бить можно в любую из этих стадий, пока он не ушёл в погоню
    const qst = croc ? croc.state : '';
    const stateOk = qst === 'lunge' || qst === 'recover' || qst === 'windup';
    if (!croc || !stateOk || croc.inPool) {
      this.clearQte();
      return false;
    }
    const d = this.dom;
    q.stage = 'swing';
    q.hitT = -1;
    d.qteOverlay.classList.add('is-success');
    d.qteOverlay.classList.remove('is-live', 'is-urgent', 'is-locked', 'is-early', 'is-fail');
    d.qteLabel.textContent = TEXTS.qte.counter;
    d.qteKey.innerHTML = this.qteKeyHtml();
    d.qteSub.textContent = TEXTS.qte.clean;

    const p = this.player;
    // Герой уже шагнул в сторону в первой фазе; теперь замах лопатой и короткая неуязвимость.
    // Разворот к пасти фиксируем жёстко: удар лопаты должен прийтись точно в крокодила,
    // даже если игрок был к нему спиной или боком в момент броска
    p.yaw = Math.atan2(-(croc.x - p.x), -(croc.z - p.z));
    this.qteAimCur = 0;
    this.qteSwingT = 0;
    this.qteDodgeT = -1;
    p.invuln = Math.max(p.invuln, 2.0);
    p.vx = 0;
    p.vz = 0;
    p.digT = -1;
    p.digProgress = 0;
    p.poopDigT = -1;
    p.poopProgress = 0;
    // Слоу-мо живёт до конца удара и удержания кадра
    this.slowmoT = Math.max(this.slowmoT, SLOWMO.counterHitStop + SLOWMO.counterHold + 0.25);
    this.sound.play('swing', { vol: 0.85, rate: 0.62, minGap: 0 });
    return true;
  }

  /** Вспышка удара в экранных координатах точки попадания: белый кадр, звезда и кольцо. */
  impactFlash(worldPos) {
    const el = this.dom && this.dom.impactFx;
    if (!el) return;
    const cam = this.camera;
    cam.updateMatrixWorld();
    _qteCamPos.copy(worldPos).project(cam);
    const x = clamp(_qteCamPos.x * 0.5 + 0.5, 0.08, 0.92);
    const y = clamp(-_qteCamPos.y * 0.5 + 0.5, 0.1, 0.9);
    el.style.setProperty('--x', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--y', `${(y * 100).toFixed(1)}%`);
    el.classList.remove('is-on');
    void el.offsetWidth;
    el.classList.add('is-on');
  }

  /** Момент удара контратаки: штык коснулся пасти. Стоп-кадр, вспышка, ударная волна,
   *  крокодил отлетает, камера наезжает и вздрагивает. */
  applyCounterImpact(q) {
    const croc = q && q.croc;
    const p = this.player;
    if (!croc || !this.canCounterAttack(croc)) return;
    const impact = croc.getImpactWorld(new THREE.Vector3());
    let dirX = croc.x - p.x;
    let dirZ = croc.z - p.z;
    const dl = Math.hypot(dirX, dirZ) || 1;
    dirX /= dl;
    dirZ /= dl;
    const result = croc.takeShovelHit(dirX, dirZ, {
      crit: true,
      // Флаг контратаки: только она пробивает броню Бориса
      counter: true,
      dmg: croc.armor ? SLOWMO.counterArmorDamage : SLOWMO.counterDamage,
      stunTime: SLOWMO.counterStun,
      knock: SLOWMO.counterKnock,
    });
    if (result.blocked) {
      this.bossBlockFeedback(impact, result.blockReason || 'armor', { trauma: 0.3 });
      return;
    }

    const mult = this.registerCombo();
    const pts = SLOWMO.qteBonus * mult;
    this.score += pts;
    this.stats.bonks += 1;
    this.stats.crits += 1;
    this.hideTutorial();

    // Импакт как в аниме: вспышка со звездой в точке касания, кольца, песок и искры
    this.fx.critBurst(impact, this.camera.position);
    this.fx.burst([0xffffff, 0xfff3b0, 0xffd166], impact, {
      count: 16,
      speed: 13.5,
      speedMin: 5.5,
      up: 5.5,
      upVar: 3.2,
      size: [0.035, 0.085],
      life: [0.3, 0.6],
      gravity: 5.0,
      drag: 1.1,
      bounce: false,
      spread: 0.5,
    });
    this.fx.ring(impact, 0xfff6c8, 3.6, 0.46);
    this.fx.ring(impact, 0xffd166, 2.1, 0.34);
    this.fx.ring(impact, 0xffffff, 1.3, 0.22);
    this.fx.sandBurst(impact, { count: 18, power: 5.4 });
    this.fx.sandPuff(new THREE.Vector3(croc.x, 0.07, croc.z), 12);
    this.impactFlash(impact);
    const sub = `+${formatScore(pts)}${mult > 1 ? `  ×${mult}` : ''}  ${TEXTS.qte.counterBonus}`;
    if (result.fled) this.popup(impact, pick(FLEE_WORDS), 'fear', sub);
    else this.popup(impact, pick(COUNTER_WORDS), 'crit', sub);

    this.viewmodel.onHit(true);
    this.viewmodel.onDodge();
    this.sound.play('bonk', { vol: 1.0, rate: 0.68, minGap: 0, pos: impact });
    this.sound.synthCounterBoom({ vol: 1 });
    if (result.fled) {
      this.sound.play('grunt', { vol: 0.9, rate: rand(0.92, 1.04), minGap: 0, pos: impact });
      this.sound.synthYelp({ vol: 0.72, pos: impact });
    } else this.sound.play('hiss', { vol: 0.62, rate: rand(0.86, 0.96), minGap: 120, pos: impact });
    this.trauma = 1;
    this.fovPunch += 22;
    this.hitStop = Math.max(this.hitStop, SLOWMO.counterHitStop);
    this.counterT = 0.6;
    this.pushChat(TEXTS.qte.counterToast, true);
    this.operatorSay('counter');

    if (this.night) {
      this.emitNoise(croc.x, croc.z, NIGHT.noiseBonk, croc);
    } else if (result.fled) {
      this.alertNearby(croc, 9.5, 0.45);
    } else {
      this.alertNearby(croc, 8, 0.3);
    }
  }

  handleBite(croc, damage) {
    if (this.mode !== 'playing') return;
    const p = this.player;
    const mouth = croc.getMouthWorld(new THREE.Vector3());

    // В селфи-режиме любой укус смертелен: неуязвимость от уворота не спасает,
    // если пасть всё-таки дотянулась (сам уворот в QTE закрывает укус через biteResolved)
    if (p.invuln > 0 && this.gameMode !== 'selfie') {
      this.fx.ring(mouth, 0x9cecff, 1.0, 0.2);
      this.popup(this.frontPopupPos(2.2), pick(DODGE_WORDS), 'dodge', '');
      this.trauma = Math.min(1, this.trauma + 0.08);
      return;
    }

    p.hp = Math.max(0, p.hp - damage);
    // Селфи: пасть дотянулась - исход один, и оператор реагирует как на съеденного
    if (this.gameMode === 'selfie') {
      p.hp = 0;
      this.pushChat(TEXTS.modes.popups.selfieEaten, false);
    }
    // Неуязвимость на весь полёт-мячик и короткую передышку после подъёма
    p.invuln = HIT_T + 0.25;
    p.bites = (p.bites || 0) + 1;
    this.clipPulse(1.0, '#ff4d6d', 'hurt');
    p.hitT = 0;
    p.hitY = 0;
    // Укус во время первой фазы QTE означает провал уворота: фиксируем его,
    // чтобы герой в кадре со стороны докрутил полёт, а не пропал вместе с QTE
    if (this.qte && this.qte.phase === 1 && this.qte.croc === croc) {
      this.qte.bitten = true;
      if (!this.qte.finishing && !this.qte.failed) this.qteMiss('bite');
    }
    this.hurtFlash = 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.stats.hitsTaken += 1;

    p.digT = -1;
    p.digProgress = 0;
    p.poopDigT = -1;
    p.poopProgress = 0;
    // Укус выбивает яйцо из равновесия на лопате: сильный толчок может его уронить
    if (this.carriedEgg) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.eggTiltV += side * 2.6;
      this.eggTilt += (Math.random() - 0.5) * 0.24;
    }
    this.viewmodel.onHurt();
    // Удар чувствуется всем телом: сильная тряска, рывок FOV, стоп-кадр и короткое
    // замедление, чтобы полёт кубарем успел прочитаться и в первом лице, и со стороны
    this.trauma = Math.min(1, this.trauma + 0.95);
    this.fovPunch += 11;
    this.hitStop = Math.max(this.hitStop, 0.11);
    this.hitSlow = BITE_SLOW_TIME;
    this.hurtCamT = 0.62;

    let dx = p.x - croc.x;
    let dz = p.z - croc.z;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl;
    dz /= dl;
    // Сочный, но без жести импакт: кровь летит из пасти в сторону героя, песок и кольцо
    this.fx.ring(mouth, 0xff4b3b, 1.35, 0.3);
    this.fx.sandBurst(mouth, { count: 10, power: 3.4 });
    this.fx.bloodBurst(mouth, new THREE.Vector3(dx, 0.65, dz), p.bites >= 3 ? 16 : 13);
    this.popup(this.frontPopupPos(2.2), TEXTS.popups.bite, 'hurt', TEXTS.popups.damage(damage));
    // Сочный укус: щелчок пасти, вскрик, мокрый чавк, хруст и низкий удар
    this.sound.synthBiteHero({ vol: 1, pos: mouth });
    // Отлёт: герой не переставляется рывком, а летит спиной назад с затухающей скоростью.
    // Модель со стороны стартует с места укуса и приземляется туда, куда отбросило игрока,
    // а камера от первого лица едет вместе с игроком — без телепорта в момент удара.
    p.hitFromX = p.x;
    p.hitFromZ = p.z;
    const rgtX = Math.cos(p.yaw);
    const rgtZ = -Math.sin(p.yaw);
    // Камеру от первого лица кренит в сторону, противоположную удару
    this.hurtCamX = dx;
    this.hurtCamZ = dz;
    this.hurtCamSide = dx * rgtX + dz * rgtZ >= 0 ? -1 : 1;
    // Рэгдолл: направление пинка и сторона закрутки для модели героя
    p.hitDirX = dx;
    p.hitDirZ = dz;
    p.hitSide = this.hurtCamSide;
    p.vx = dx * KNOCK.v0;
    p.vz = dz * KNOCK.v0;
    p.leanT = 0;
    p.bobPhase += 1.2;
    p.stepIdx = Math.floor((p.bobPhase - Math.PI / 2) / Math.PI);
    this.clampPlayer();

    if (p.hp <= 0) {
      this.startDeath();
      return;
    }
    this.operatorSay(p.hp <= 2 ? 'lowHp' : 'hurt');
  }

  // ============================================================
  //  ОБНОВЛЕНИЕ ИГРОКА, КРОКОДИЛОВ, КАМЕРЫ
  // ============================================================

  clampPlayer() {
    const p = this.player;
    const pdx = p.x - POOL.x;
    const pdz = p.z - POOL.z;
    const pd = Math.hypot(pdx, pdz) || 1;
    const minPool = POOL.r + 0.95;
    if (pd < minPool) {
      p.x = POOL.x + (pdx / pd) * minPool;
      p.z = POOL.z + (pdz / pd) * minPool;
    }
    const rr = Math.hypot(p.x, p.z);
    if (rr > ARENA.playerBound) {
      p.x *= ARENA.playerBound / rr;
      p.z *= ARENA.playerBound / rr;
    }
  }

  /**
   * Единственный уворот в игре: ответ на QTE во время броска крокодила.
   * Свободного рывка нет, без активного окна нажатие ничего не делает.
   */
  tryQte() {
    if (this.mode !== 'playing') return false;
    const q = this.qte;
    if (!q || q.stage !== 'bar' || q.failed) return false;
    if (q.lock > 0) return false;
    const p = (q.t - q.delay) / q.window;
    // Рано: бегунок ещё не дошёл до зоны. Короткий лок ввода, фаза не провалена
    if (p < q.z0) {
      q.lock = SLOWMO.earlyLock;
      q.earlyT = 0.16;
      const el = this.dom.qteOverlay;
      el.classList.add('is-early', 'is-locked');
      el.classList.remove('is-urgent');
      this.dom.qteLabel.textContent = TEXTS.qte.early;
      this.sound.play('dodge', { vol: 0.22, rate: 0.62, minGap: 70 });
      return false;
    }
    // Поздно: бегунок уже вышел из зоны
    if (p > q.z1) {
      this.qteMiss('late');
      return false;
    }
    if (q.phase === 1) return this.qteDodgeSuccess();
    return this.qteSuccess();
  }

  updatePlayer(dt) {
    const p = this.player;

    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.leanT > 0) p.leanT = Math.max(0, p.leanT - dt);
    if (p.hitT >= 0) {
      const prevHit = p.hitT;
      p.hitT += dt;
      // Отлёт-мячик: каждое касание песка - облачко, кольцо, тряска и «баам»;
      // сила удара падает с каждым следующим, более низким отскоком
      for (const hop of KNOCK_HOPS) {
        if (prevHit < hop.t1 && p.hitT >= hop.t1) {
          const power = hop.vy / KNOCK.vy0;
          this.fx.sandPuff(new THREE.Vector3(p.x, 0.07, p.z), 6 + Math.round(8 * power));
          this.fx.ring(new THREE.Vector3(p.x, 0.24, p.z), 0xe8c98a, 0.9 + 0.65 * power, 0.2 + 0.1 * power);
          this.trauma = Math.min(1, this.trauma + 0.18 + 0.3 * power);
          this.sound.synthThud({ vol: 0.55 + 0.4 * power, power });
        }
      }
      p.hitY = knockAt(Math.min(p.hitT, KNOCK_AIR)).y;
      if (p.hitT > HIT_T) {
        p.hitT = -1;
        p.hitY = 0;
      }
    }
    if (p.sandCooldown > 0) p.sandCooldown = Math.max(0, p.sandCooldown - dt);
    // Анимация вскапывания у модели героя: короткий цикл лопатой после зачёрпа
    if (p.digT >= 0) {
      p.digT += dt;
      p.digProgress = clamp(p.digT / AVATAR_DIG_TIME, 0, 1);
      if (p.digT >= AVATAR_DIG_TIME) {
        p.digT = -1;
        p.digProgress = 0;
      }
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // Во время QTE, полёта кубарем после укуса и селфи-позы игрок ничего не контролирует:
    // в позе герой стоит у морды сам, а выйти из неё можно клавишей S
    const posing = this.gameMode === 'selfie' && !!this.selfiePose;
    const locked = !!this.qte || (p.hitT >= 0 && p.hitT < HIT_T * 0.9) || posing;
    const ix = locked ? 0 : (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
    const iz = locked ? 0 : (this.keys.w ? 1 : 0) - (this.keys.s ? 1 : 0);
    const sy = Math.sin(p.yaw);
    const cy = Math.cos(p.yaw);
    let dirX = -sy * iz + cy * ix;
    let dirZ = -cy * iz - sy * ix;
    const len = Math.hypot(dirX, dirZ);
    if (len > 0) {
      dirX /= len;
      dirZ /= len;
    }

    const prevX = p.x;
    const prevZ = p.z;
    const moveSpeed = 4.6;

    // Ходьба одна: рывка нет, позицию двигает только шаг и QTE-шаг в сторону в qteSuccess.
    // В полёте-мячике от укуса скорость затухает медленнее и только пока герой в воздухе,
    // а от борта бассейна и забора он упруго отскакивает в сторону.
    const knockback = p.hitT >= 0 && p.hitT < KNOCK_AIR;
    const accel = 1 - Math.exp(-(knockback ? KNOCK.decel : 13) * dt);
    p.vx += (dirX * moveSpeed - p.vx) * accel;
    p.vz += (dirZ * moveSpeed - p.vz) * accel;
    if (Math.abs(p.vx) < 0.008) p.vx = 0;
    if (Math.abs(p.vz) < 0.008) p.vz = 0;
    p.x += p.vx * dt;
    p.z += p.vz * dt;

    if (knockback) {
      const wallV = this.bounceKnock(p);
      if (wallV > 0.6) this.knockWallFx(p, wallV);
    } else {
      this.clampPlayer();
    }

    const moved = Math.hypot(p.x - prevX, p.z - prevZ);
    if (moved > 0.0001) {
      p.bobPhase += moved * 2.15;
      // Шаг звучит ровно в такт покачиванию (камера/лопата): одна граница фазы — один шаг
      const stepIdx = Math.floor((p.bobPhase - Math.PI / 2) / Math.PI);
      if (stepIdx !== p.stepIdx) {
        p.stepIdx = stepIdx;
        this.sound.synthStep({ vol: 0.78, rate: rand(0.96, 1.06), pos: p });
      }
      p.stepAcc += moved;
      if (p.stepAcc > 0.58) {
        p.stepAcc = 0;
        this.fx.sandPuff(new THREE.Vector3(p.x + rand(-0.15, 0.15), 0.06, p.z + rand(-0.15, 0.15)), 2);
        // В селфи-режиме герой ступает тихо сам, чтобы можно было подойти к спящему
        if (this.night && this.gameMode !== 'selfie') this.emitNoise(p.x, p.z, NIGHT.noiseStep);
      }
    }
    const curSpeed = dt > 0 ? moved / dt : 0;
    p.speedFactor += (clamp(curSpeed / 4.6, 0, 1) - p.speedFactor) * (1 - Math.exp(-dt * 10));

    // Песок и говно набираются одним кликом сразу, в updateHUD только показываем готовый груз
    // Замах и удар
    if (!locked && this.attackHeld && this.swingT < 0) this.startSwing();
    if (this.swingT >= 0) {
      this.swingT += dt;
      if (!this.swingHitDone && this.swingT >= SHOVEL.hitTime) {
        this.swingHitDone = true;
        this.resolveBonk();
      }
      if (this.swingT >= SHOVEL.duration) this.swingT = -1;
    }

  }

  updateCrocs(dt, playerActive) {
    if (dt <= 0) return;
    // Стартовая пауза агрессии тикает только в самой игре, а не в меню, роликах и катсценах
    if (playerActive && this.crocGrace > 0) this.crocGrace = Math.max(0, this.crocGrace - dt);
    if (playerActive && this._eggAtkGap > 0) this._eggAtkGap = Math.max(0, this._eggAtkGap - dt);
    const selfieCtx = this.mode === 'playing' && this.gameMode === 'selfie';
    // QTE: крокодил замирает с распахнутой пастью, пока игрок целится в полосу уворота.
    // В очереди так же ждут те, кто выпал, пока шло чужое QTE
    const holdLunge = this._qteHold;
    holdLunge.clear();
    if (this.qte && !this.qte.failed && this.qte.croc) {
      const qst = this.qte.stage;
      // Крокодил замирает на старте выпада с распахнутой пастью, пока горит полоса
      // уворота: игрок успевает разглядеть пасть и нажать, а укус не приходит раньше
      // зоны. После уворота (вторая полоса) он свободно доводит выпад мимо и дышит
      const hold = this.qte.phase === 1 && qst === 'bar';
      if (hold) holdLunge.add(this.qte.croc);
    }
    // Очередь выпадов тоже ждёт замороженной, пока не освободится QTE
    for (const c of this._qtePending) holdLunge.add(c);
    const ctx = {
      playerPos: this.player,
      playerActive,
      holdLunge,
      // Атаки строго по одной: новый замах не начинается, пока идёт чужой QTE,
      // висит очередь выпадов, тикает кулдаун или кто-то уже замахивается/выпадает.
      // Иначе второй крокодил кусал во время чужого QTE без шанса увернуться.
      attackBusy: (self) => {
        if (this.qte || this._qtePending.length || this.slowmoCd > 0) return true;
        if (this._eggAtkGap > 0) return true;
        for (const c of this.crocs) {
          if (c === self || c.inPool) continue;
          if (c.state === 'windup' || c.state === 'lunge') return true;
        }
        return false;
      },
      allowAggro: this.crocGrace <= 0,
      // Режим яиц: стражи гнезда спят крепко и не просыпаются от близости героя
      eggs: this.mode === 'playing' && this.gameMode === 'eggs',
      crocs: this.crocs,
      // Селфи-режим: цель спит, а патрульные ходят вокруг и смотрят конусом
      selfie: selfieCtx,
      posing: selfieCtx && !!this.selfiePose,
      // Селфи-режим: подошёл к спящему вплотную - не погоня, а мгновенно съеден
      onLoudWake: selfieCtx ? (c) => this.selfieEaten(c) : undefined,
      onPatrolSpot: (c) => {
        if (!selfieCtx) return;
        const P = TEXTS.modes.popups;
        this.popup(new THREE.Vector3(c.x, 2.25 * c.worldScale + 0.5, c.z), P.selfieSpotted, 'fear', P.selfieSpottedSub);
        this.trauma = Math.min(1, this.trauma + 0.18);
      },
    };
    for (const c of this.crocs) c.update(dt, ctx);
    if (this.mode === 'playing') {
      for (const c of this.crocs) {
        if (!c.broodGuard || c.inPool) continue;
        if (c.state === 'flee' || c.state === 'dive' || c.state === 'swim') continue;
        if (c.broodAlive()) continue;
        // Детишки повержены: Клавдия признаёт поражение и уходит в бассейн
        c.startFlee();
      }
    }
    // Расталкиваем крокодилов во всех режимах (титул, ролик, перелаз, игра),
    // а не только в игре: иначе на фоне меню и в катсценах они налезают друг на друга
    this.separateCrocs();
  }

  separatePlayerFromCrocs() {
    const p = this.player;
    for (const c of this.crocs) {
      if (c.inPool || c.state === 'dive') continue;
      // Центр отталкивания у морды: в выпаде голова впереди корпуса
      const fx = Math.sin(c.yaw);
      const fz = Math.cos(c.yaw);
      const fwd = c.state === 'lunge' ? 0.55 * c.worldScale : c.state === 'windup' || c.state === 'recover' ? 0.28 * c.worldScale : 0;
      const cx = c.x + fx * fwd;
      const cz = c.z + fz * fwd;
      let dx = p.x - cx;
      let dz = p.z - cz;
      let d = Math.hypot(dx, dz);
      const minD = (c.state === 'lunge' ? 1.12 : 0.98) * (c.worldScale / 0.8) + 0.18;
      if (d < minD) {
        if (d < 0.001) {
          dx = 1;
          dz = 0;
          d = 1;
        }
        dx /= d;
        dz /= d;
        const overlap = minD - d;
        // В выпаде и когда герой не двигается отталкиваем в основном крокодила, иначе делим сдвиг
        const crocShare = c.state === 'lunge' ? 0.85 : c.state === 'flee' ? 0 : 0.5;
        p.x += dx * overlap * (1 - crocShare);
        p.z += dz * overlap * (1 - crocShare);
        c.x -= dx * overlap * crocShare;
        c.z -= dz * overlap * crocShare;
      }
    }
    this.clampPlayer();
  }

  separateCrocs() {
    // Несколько проходов: за один проход пары сдвигаются навстречу друг другу
    // и могут снова сблизиться с третьим, поэтому доводим до полного разноса.
    // Направление при полном совпадении центров детерминированное (от номеров пары),
    // а не случайное каждый кадр — иначе крокодилы дрожали бы на месте.
    const alive = (c) => !c.inPool && c.state !== 'swim' && c.state !== 'dive' && !(c.root && c.root.visible === false);
    const passes = 4;
    for (let pass = 0; pass < passes; pass++) {
      let moved = false;
      for (let i = 0; i < this.crocs.length; i++) {
        const a = this.crocs[i];
        if (!alive(a)) continue;
        for (let j = i + 1; j < this.crocs.length; j++) {
          const b = this.crocs[j];
          if (!alive(b)) continue;
          let dx = b.x - a.x;
          let dz = b.z - a.z;
          let d = Math.hypot(dx, dz);
          const minD = 2.35 * ((a.worldScale + b.worldScale) / (2 * 0.8));
          if (d >= minD - 1e-4) continue;
          if (d < 0.001) {
            const ang = ((i + 1) * 2.399963 + (j + 1) * 1.618034) % (Math.PI * 2);
            dx = Math.cos(ang);
            dz = Math.sin(ang);
            d = 1;
          }
          const push = (minD - d) * 0.5;
          dx /= d;
          dz /= d;
          a.x -= dx * push;
          a.z -= dz * push;
          b.x += dx * push;
          b.z += dz * push;
          moved = true;
        }
      }
      for (const c of this.crocs) {
        if (!alive(c)) continue;
        c.clampLand(c.state === 'flee');
      }
      if (!moved) break;
    }
  }

  /**
   * Ракурс селфи-режима: камера с оператором стоят впереди героя на оси «пасть -> герой»
   * с небольшим боковым сдвигом, поэтому крокодил остаётся за спиной героя, а герой
   * смотрит прямо в камеру. Оператор с поднятым телефоном виден на переднем плане
   * у края кадра, спящий крокодил - за героем. Медленный облёт и дыхание камеры
   * дают живой кадр. Возвращает позицию камеры, точку взгляда, FOV и точку оператора.
   */
  selfieShot(sp, time = 0) {
    const p = this.player;
    const c = sp.croc;
    const pose = sp.pose | 0;
    const mouth = c.getMouthWorld(_selfieMouth);
    // Ось крокодила «центр -> морда»: камера встаёт сбоку от пары, чуть ближе к герою,
    // поэтому в кадре морда спящего в профиль и герой рядом с ней, а не за спиной крокодила
    let fx = mouth.x - c.x;
    let fz = mouth.z - c.z;
    let fl = Math.hypot(fx, fz);
    if (fl < 0.05) {
      fx = Math.sin(c.yaw);
      fz = Math.cos(c.yaw);
      fl = 1;
    }
    fx /= fl;
    fz /= fl;
    const CS = SELFIE_CAM[pose] || SELFIE_CAM[0];
    // Точка между мордой и героем: ближе к герою, чтобы оба попали в вертикальный кадр
    const midX = mouth.x * 0.42 + p.x * 0.58;
    const midZ = mouth.z * 0.42 + p.z * 0.58;
    const dist = CS.d + 0.8 + Math.sin(time * 0.42 + 0.7) * 0.1;
    // Лёгкий уход камеры назад к хвосту: морда остаётся в профиль, а тело уходит вглубь кадра
    const back = 0.55 + Math.sin(time * 0.27 + 0.4) * 0.08;
    const limR = ARENA.fenceRadius - 0.9;
    const poolMin = ARENA.pool.r + 0.9;
    const fit = (s) => {
      let x = midX - fx * back - fz * s * dist;
      let z = midZ - fz * back + fx * s * dist;
      // Не уходим за забор и не встаём в бассейн, даже если крокодил лежит у края
      const r = Math.hypot(x, z);
      if (r > limR) {
        x *= limR / r;
        z *= limR / r;
      }
      const pdx = x - ARENA.pool.x;
      const pdz = z - ARENA.pool.z;
      const pd = Math.hypot(pdx, pdz) || 0.001;
      if (pd < poolMin) {
        x = ARENA.pool.x + (pdx / pd) * poolMin;
        z = ARENA.pool.z + (pdz / pd) * poolMin;
      }
      const camR = Math.hypot(x, z);
      const poolD = Math.hypot(x - ARENA.pool.x, z - ARENA.pool.z);
      // Сторона, где камере просторнее: ближе к центру вольера и дальше от бассейна
      return { x, z, score: camR + Math.max(0, poolMin + 0.7 - poolD) * 4 };
    };
    // Взгляд ближе к морде, чем к герою: голова спящего в центре кадра, герой рядом слева.
    // Для позы на спине крокодила (CS.lx) точка взгляда уезжает вправо по герою, к его спине.
    const hrx = Math.cos(p.yaw);
    const hrz = -Math.sin(p.yaw);
    // Если крокодил слева от героя, поза зеркалится (герой уезжает влево) - точка взгляда тоже
    const selfieMir = (mouth.x - p.x) * Math.cos(p.yaw) - (mouth.z - p.z) * Math.sin(p.yaw) < 0;
    const lxShift = (CS.lx || 0) * (selfieMir ? -1 : 1);
    const lookX = mouth.x * 0.82 + p.x * 0.18 + hrx * lxShift;
    const lookZ = mouth.z * 0.82 + p.z * 0.18 + hrz * lxShift;
    const lookY = (pose === 1 ? 0.76 : 0.81) + Math.sin(time * 0.5 + 0.3) * 0.02;
    const fov = CS.fov + 4;
    // Оператор: на переднем плане у самого правого края кадра, чтобы не заслонять пару
    const near = 1.35;
    const rightOff = 1.12;
    const opLim = ARENA.fenceRadius - 0.8;
    const opPoolMin = ARENA.pool.r + 0.6;
    const build = (s) => {
      const f = fit(s);
      let ux = lookX - f.x;
      let uz = lookZ - f.z;
      const ul = Math.hypot(ux, uz) || 1;
      ux /= ul;
      uz /= ul;
      const rx = -uz;
      const rz = ux;
      let opX = f.x + ux * near + rx * rightOff;
      let opZ = f.z + uz * near + rz * rightOff;
      // Оператор тоже не встаёт в бассейн и не уходит за забор: иначе его прижимает к камере
      const or = Math.hypot(opX, opZ);
      if (or > opLim) {
        opX *= opLim / or;
        opZ *= opLim / or;
      }
      const odx = opX - ARENA.pool.x;
      const odz = opZ - ARENA.pool.z;
      const od = Math.hypot(odx, odz) || 0.001;
      if (od < opPoolMin) {
        opX = ARENA.pool.x + (odx / od) * opPoolMin;
        opZ = ARENA.pool.z + (odz / od) * opPoolMin;
      }
      const sep = Math.hypot(opX - f.x, opZ - f.z);
      // Сторона, где и камере, и оператору просторнее (оператор не сливается с камерой)
      const score = f.score + (sep < 1.15 ? (1.15 - sep) * 8 : 0) + (sep < 0.8 ? 10 : 0);
      return { x: f.x, z: f.z, opX, opZ, score };
    };
    const s0 = sp.side || 1;
    const a = build(s0);
    const b = build(-s0);
    const useB = b.score + 0.35 < a.score;
    const pick = useB ? b : a;
    const side = useB ? -s0 : s0;
    const camX = pick.x;
    const camZ = pick.z;
    const camY = CS.y + 0.18 + Math.sin(time * 0.55) * 0.035;
    return {
      camX,
      camY,
      camZ,
      lookX,
      lookY,
      lookZ,
      fov,
      side,
      opX: pick.opX,
      opZ: pick.opZ,
    };
  }

  /**
   * Камера селфи-режима: взгляд оператора впереди героя. При старте камера мягко
   * выезжает от первого лица к точке съёмки, поэтому переход читается как начало
   * кадра, а после снимка видно оператора, вспышку и героя в позе.
   */
  updateSelfieCamera(dt, time) {
    const sp = this.selfiePose;
    if (!sp) return;
    const cam = this.camera;
    const p = this.player;
    const step = dt || 0.016;
    const t = typeof time === 'number' ? time : 0;
    const shot = this.selfieShot(sp, t);
    // Плавное сглаживание: храним текущее положение камеры на самой позе
    const q = sp.cam || (sp.cam = {
      x: cam.position.x,
      y: cam.position.y,
      z: cam.position.z,
      lx: p.x - Math.sin(p.yaw) * 2.2,
      ly: 1.1,
      lz: p.z - Math.cos(p.yaw) * 2.2,
      fov: cam.fov || ARENA.baseFov,
      roll: 0,
    });
    const k = 1 - Math.exp(-step * 4.4);
    q.x += (shot.camX - q.x) * k;
    q.y += (shot.camY - q.y) * k;
    q.z += (shot.camZ - q.z) * k;
    q.lx += (shot.lookX - q.lx) * k;
    q.ly += (shot.lookY - q.ly) * k;
    q.lz += (shot.lookZ - q.lz) * k;
    q.fov += (shot.fov - q.fov) * k;
    q.roll += (shot.side * 0.02 - q.roll) * k;
    cam.position.set(q.x, q.y, q.z);
    cam.rotation.order = 'YXZ';
    cam.lookAt(q.lx, q.ly, q.lz);
    cam.rotateZ(q.roll + Math.sin(t * 0.6) * 0.006);
    cam.fov = q.fov;
    cam.updateProjectionMatrix();
  }

  /**
   * Поза глаз героя для кадра записи с камеры на лбу. Возвращает null, пока главная
   * камера и так от первого лица; в QTE и при гибели игра уходит в вид со стороны,
   * а запись обязана остаться от первого лица — тогда отдаём позу глаз героя.
   */
  headClipPose() {
    // Запись с камеры на лбу всегда идёт от первого лица. В перелазе, финальном забеге,
    // QTE и при гибели главная камера смотрит со стороны, поэтому отдаём позу глаз героя.
    const kin = this.mode === 'climb' || (this.mode === 'result' && !!this.ending);
    const third = this.mode === 'dying' || this.qteCamK > 0.02 || kin;
    if (!third) return null;
    const p = this.player;
    const time = this._camTime || 0;
    const s = this.trauma * this.trauma;
    const sx = (Math.sin(time * 83.0) * 0.055 + Math.sin(time * 47.3 + 1.7) * 0.03) * s;
    const sy = (Math.sin(time * 71.0 + 0.9) * 0.05 + Math.sin(time * 39.1) * 0.022) * s;
    const airY = p.hitT >= 0 ? p.hitY || 0 : 0;
    // Перелаз: герой подтягивается вверх вместе с подъёмом через забор
    const climbY = kin && this.climb ? this.climb.lift || 0 : 0;
    // Финальный забег: герой бежит по своей дуге, а не стоит на месте
    const hero = kin && this.ending ? this.ending.hero : null;
    const baseX = hero ? hero.x : p.x;
    const baseZ = hero ? hero.z : p.z;
    const baseYaw = hero ? hero.yaw : p.yaw;
    const bob = hero ? hero.bob || 0 : p.bobPhase;
    const speedK = hero ? hero.speed || 0 : p.speedFactor;
    const eyeH = EYE + Math.sin(bob * 2) * 0.032 * speedK;
    const roll = Math.cos(bob) * 0.006 * speedK;
    let x = baseX + sx;
    let y = eyeH + airY + climbY + sy;
    let z = baseZ;
    let yaw = baseYaw + Math.sin(time * 67.0 + 2.0) * 0.02 * s;
    let pitch = p.pitch + Math.sin(time * 73.0 + 1.1) * 0.02 * s;
    let r = roll + Math.sin(time * 59.0 + 0.4) * 0.045 * s + (p.hitT >= 0 ? Math.sin(p.hitT * 9.5) * 0.055 : 0);
    // Отбрасывание камеры от укуса — как в обычном виде от первого лица
    if (this.hurtCamT > 0) {
      const hk = clamp(this.hurtCamT / 0.62, 0, 1);
      const hkk = hk * hk;
      x += this.hurtCamX * 0.5 * hkk;
      z += this.hurtCamZ * 0.5 * hkk;
      y -= 0.36 * hkk;
      pitch += 0.28 * hkk;
      yaw += this.hurtCamSide * 0.12 * hkk;
      r += this.hurtCamSide * 0.34 * hkk;
    }
    return { x, y, z, yaw, pitch, roll: r, fov: ARENA.baseFov + this.fovPunch };
  }

  updateCamera(realDt, time, dying = false) {
    const p = this.player;
    const cam = this.camera;
    this._camTime = time;
    // Слоу-мо не трогает FOV и не двигает камеру: картинка остаётся чёткой, без зума и каши
    cam.fov = ARENA.baseFov + this.fovPunch;
    cam.updateProjectionMatrix();

    let eye = EYE + Math.sin(p.bobPhase * 2) * 0.032 * p.speedFactor;
    let roll = Math.cos(p.bobPhase) * 0.006 * p.speedFactor;
    let yaw = p.yaw;
    let pitch = p.pitch;

    if (dying) {
      // Гибель: камера сразу переходит в вид со стороны (чуть выше и позади героя, со стороны,
      // противоположной крокодилу) и плавно отъезжает по дуге краном. Стартовая точка вынесена
      // за пределы модели героя, чтобы в первые кадры камера не проходила сквозь него.
      const k = easeInOut(clamp(this.deathT / 1.15, 0, 1));
      if (this.qteCamK > 0) {
        this.qteCamK += (0 - this.qteCamK) * (1 - Math.exp(-realDt * 13));
        if (this.qteCamK < 0.002) this.qteCamK = 0;
      }

      const cr = this.deathCamCroc;
      let awayA;
      if (cr) awayA = Math.atan2(p.x - cr.x, p.z - cr.z);
      else awayA = p.yaw + Math.PI;
      const side = this.deathOrbitSide || 1;
      const orbitA = awayA + side * (0.42 + k * 0.85);
      const radius = 3.55 + Math.sin(k * Math.PI * 0.5) * 0.85;
      const orbitY = 2.3 + 0.5 * k + Math.sin(time * 0.8) * 0.08;
      // Герой скачет по вольеру после укуса: камера поднимается за ним и провожает взглядом
      const hitY = p.hitT >= 0 ? p.hitY || 0 : 0;
      _qteCamPos.set(
        p.x + Math.sin(orbitA) * radius,
        Math.max(2.35, orbitY + hitY * 0.35),
        p.z + Math.cos(orbitA) * radius
      );
      // Смотрим на героя и чуть-чуть в сторону крокодила, чтобы в кадре были оба
      const lookX = cr ? lerp(p.x, cr.x, 0.24) : p.x;
      const lookZ = cr ? lerp(p.z, cr.z, 0.24) : p.z;
      // К концу герой лежит на песке — взгляд опускается ниже
      _qteCamLook.set(lookX, lerp(0.72, 0.5, k) + hitY * 0.8, lookZ);
      // Стартовая точка: за спиной героя и над головой
      _qteCamPos2.set(p.x + Math.sin(awayA) * 1.95, 2.06, p.z + Math.cos(awayA) * 1.95);
      _qteObjA.position.copy(_qteCamPos2);
      _qteObjA.up.set(0, 1, 0);
      _qteObjA.lookAt(
        _qteCamPos2.x * 2 - _qteCamLook.x,
        _qteCamPos2.y * 2 - _qteCamLook.y,
        _qteCamPos2.z * 2 - _qteCamLook.z
      );
      _qteObjB.position.copy(_qteCamPos);
      _qteObjB.up.set(0, 1, 0);
      _qteObjB.lookAt(
        _qteCamPos.x * 2 - _qteCamLook.x,
        _qteCamPos.y * 2 - _qteCamLook.y,
        _qteCamPos.z * 2 - _qteCamLook.z
      );
      cam.position.copy(_qteCamPos2).lerp(_qteCamPos, k);
      cam.quaternion.copy(_qteObjA.quaternion).slerp(_qteObjB.quaternion, k);
      const wantFov = lerp(64, 52, k);
      if (Math.abs(cam.fov - wantFov) > 0.01) {
        cam.fov = wantFov;
        cam.updateProjectionMatrix();
      }
      return;
    }

    const s = this.trauma * this.trauma;
    const sx = (Math.sin(time * 83.0) * 0.055 + Math.sin(time * 47.3 + 1.7) * 0.03) * s;
    const sy = (Math.sin(time * 71.0 + 0.9) * 0.05 + Math.sin(time * 39.1) * 0.022) * s;

    // Полёт-мячик от укуса: камера от первого лица скачет вместе с героем
    const airY = p.hitT >= 0 ? p.hitY || 0 : 0;
    cam.position.set(p.x + sx, eye + airY + sy, p.z);
    cam.rotation.order = 'YXZ';
    cam.rotation.y = yaw + Math.sin(time * 67.0 + 2.0) * 0.02 * s;
    cam.rotation.x = pitch + Math.sin(time * 73.0 + 1.1) * 0.02 * s;
    cam.rotation.z = roll + Math.sin(time * 59.0 + 0.4) * 0.045 * s + (p.hitT >= 0 ? Math.sin(p.hitT * 9.5) * 0.055 : 0);

    // Укус: камеру от первого лица отбрасывает назад по линии удара, приседает и вскидывает
    // голову, потом пружинисто возвращает на место — удар читается и без вида со стороны
    if (this.hurtCamT > 0) {
      const hk = clamp(this.hurtCamT / 0.62, 0, 1);
      const hkk = hk * hk;
      cam.position.x += this.hurtCamX * 0.5 * hkk;
      cam.position.z += this.hurtCamZ * 0.5 * hkk;
      cam.position.y -= 0.36 * hkk;
      cam.rotation.x += 0.28 * hkk;
      cam.rotation.y += this.hurtCamSide * 0.12 * hkk;
      cam.rotation.z += this.hurtCamSide * 0.34 * hkk;
    }

    // Вид от третьего лица включается ТОЛЬКО на QTE: камера встаёт сбоку от линии атаки,
    // чтобы было видно героя, замах лопаты и то, откуда летит пасть. Потом плавно возвращается.
    const q = !dying ? this.qte : null;
    const qOn = !!(q && q.croc);
    const qPhase2 = !!(qOn && q.phase === 2);
    this.qteCamK += ((qOn ? 1 : 0) - this.qteCamK) * (1 - Math.exp(-realDt * 13));
    if (this.qteCamK < 0.002) this.qteCamK = 0;
    // Вторая фаза QTE переставляет камеру на другой ракурс: переход плавный, но быстрый
    this.qteCamPhaseK += ((qPhase2 ? 1 : 0) - this.qteCamPhaseK) * (1 - Math.exp(-realDt * 7.5));
    if (this.qteCamPhaseK < 0.002) this.qteCamPhaseK = 0;
    let rollTarget = 0;
    if (qOn) {
      // Камера QTE медленно облетает пару «герой и крокодил» по дуге: в первой фазе
      // широкий боковой ракурс, во второй - ближе из-за плеча, с доворотом на удар
      this.qteOrbitT = (this.qteOrbitT || 0) + realDt;
      const ot = this.qteOrbitT;
      const croc = q.croc;
      // Камера следит за видимой моделью героя (она догоняет новую точку после уворота),
      // а не за мгновенно переставленной точкой игрока: иначе кадр дёргался бы на отлёте
      let pvx = p.x;
      let pvz = p.z;
      if (this.qteSlideT >= 0) {
        const slide = 1 - easeOutCubic(clamp(this.qteSlideT / QTE_SLIDE_T, 0, 1));
        pvx += this.qteSlideX * slide;
        pvz += this.qteSlideZ * slide;
      }
      // Единичный вектор от героя к крокодилу: без нормировки точка взгляда улетала далеко за крокодила
      // и герой выпадал из кадра
      const dist = Math.hypot(croc.x - pvx, croc.z - pvz) || 1;
      const dx = (croc.x - pvx) / dist;
      const dz = (croc.z - pvz) / dist;
      const midX = (pvx + croc.x) * 0.5;
      const midZ = (pvz + croc.z) * 0.5;
      // Базовый угол: от крокодила к герою (то есть «за спиной» героя)
      const baseA = Math.atan2(pvx - croc.x, pvz - croc.z);
      const side = q.side || this.qteCamSide || -1;
      const orbit1 = baseA + side * (Math.PI * 0.5 - 0.22) + Math.sin(ot * 1.35) * 0.3 + ot * 0.1 * side;
      const r1 = clamp(dist * 0.72 + 2.0, 3.3, 6.6);
      _qteCamPos.set(
        midX + Math.sin(orbit1) * r1,
        1.82 + 0.22 * Math.sin(ot * 1.1) + clamp(dist * 0.04, 0, 0.25),
        midZ + Math.cos(orbit1) * r1
      );
      // Смотрим в точку между героем и крокодилом, чуть ближе к крокодилу: в кадре оба
      const ahead = dist * 0.56;
      _qteCamLook.set(pvx + dx * ahead, 0.95 + 0.05 * Math.sin(ot * 1.7), pvz + dz * ahead);
      rollTarget = 0.045 * side + Math.sin(ot * 1.6) * 0.02;
      if (qPhase2) {
        // Вторая фаза: камера перелетает на противоположную сторону, встаёт за плечом героя
        // и доворачивает на удар; радиус чуть больше, чтобы в кадр попали и герой, и пасть.
        // На добивающем ударе камера подъезжает к пасти и доворачивается на точку попадания.
        const finK = q.stage === 'swing' ? easeOutCubic(clamp(this.qteSwingT / SHOVEL.hitTime, 0, 1)) : q.stage === 'hold' ? 1 : 0;
        const orbit2 = baseA - side * (0.76 + Math.sin(ot * 1.9) * 0.24);
        const r2 = (4.15 + Math.sin(ot * 1.5) * 0.24) * (1 - 0.24 * finK);
        _qteCamPos2.set(
          midX + Math.sin(orbit2) * r2,
          1.56 + 0.1 * Math.sin(ot * 2.2) - 0.12 * finK,
          midZ + Math.cos(orbit2) * r2
        );
        const lookD = Math.min(dist * 0.42, 1.95);
        const lookFin = lookD + (dist * 0.66 - lookD) * finK;
        _qteCamLook2.set(
          pvx + dx * lookFin,
          1.0 + 0.05 * Math.sin(ot * 2.5) - 0.08 * finK,
          pvz + dz * lookFin
        );
        const kp = easeInOut(clamp(this.qteCamPhaseK, 0, 1));
        // Переход ведём по дуге вокруг пары, а не по прямой: прямая от бокового ракурса
        // к ракурсу из-за плеча проходила вплотную к голове героя и на миг закрывала кадр
        const y1 = _qteCamPos.y;
        let da = orbit2 - orbit1;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const aM = orbit1 + da * kp;
        const rM = r1 + (r2 - r1) * kp;
        _qteCamPos.set(
          midX + Math.sin(aM) * rM,
          lerp(y1, _qteCamPos2.y, kp),
          midZ + Math.cos(aM) * rM
        );
        _qteCamLook.lerp(_qteCamLook2, kp);
        rollTarget = lerp(rollTarget, side * (0.07 + 0.06 * finK) + Math.sin(ot * 2.1) * 0.025, kp);
      }
    }
    if (this.qteCamK > 0 && !dying) {
      const k = easeInOut(clamp(this.qteCamK, 0, 1));
      _qteObjA.position.copy(cam.position);
      _qteObjA.quaternion.copy(cam.quaternion);
      cam.position.lerp(_qteCamPos, k);
      _qteObjB.position.copy(_qteCamPos);
      _qteObjB.up.set(0, 1, 0);
      // Обычный Object3D направляет к цели ось +Z, а камера смотрит вдоль -Z:
      // поэтому целимся в зеркальную точку за камерой, и тогда -Z смотрит ровно в _qteCamLook
      _qteObjB.lookAt(
        _qteCamPos.x * 2 - _qteCamLook.x,
        _qteCamPos.y * 2 - _qteCamLook.y,
        _qteCamPos.z * 2 - _qteCamLook.z
      );
      cam.quaternion.copy(_qteObjA.quaternion).slerp(_qteObjB.quaternion, k);
      // Голландский наклон меняет знак во второй фазе, поле зрения сужается на замахе
      // и резко прыгает на ударе, как будто камера ловит импакт в упор
      const kp = easeInOut(clamp(this.qteCamPhaseK, 0, 1));
      cam.rotateZ(rollTarget * k);
      let wantBase = lerp(55, 52, kp);
      if (q) {
        const finK = q.stage === 'swing' ? easeOutCubic(clamp(this.qteSwingT / SHOVEL.hitTime, 0, 1)) : q.stage === 'hold' ? 1 : 0;
        if (finK > 0) wantBase = lerp(wantBase, 43, kp * finK);
        if (q.hitT >= 0) {
          const punch = clamp(q.hitT / 0.04, 0, 1) * (1 - easeInOut(clamp((q.hitT - 0.1) / 0.42, 0, 1)));
          wantBase -= 6 * kp * punch;
        }
      }
      const wantFov = lerp(cam.fov, wantBase, k);
      if (Math.abs(cam.fov - wantFov) > 0.01) {
        cam.fov = wantFov;
        cam.updateProjectionMatrix();
      }
      // Удар: камеру встряхивает и доворачивает, как от толчка в кадре
      if (q && q.hitT >= 0) {
        const ht = q.hitT;
        const kick = clamp(ht / 0.04, 0, 1) * (1 - easeInOut(clamp((ht - 0.08) / 0.4, 0, 1)));
        if (kick > 0.001) {
          cam.position.x += Math.sin(time * 97.0) * 0.12 * kick;
          cam.position.y += Math.sin(time * 81.0 + 1.1) * 0.09 * kick;
          cam.rotateZ(Math.sin(time * 103.0) * 0.055 * kick * (q.side || 1));
          cam.rotateX(Math.sin(time * 71.0 + 0.4) * 0.03 * kick);
        }
      }
    }
    // Плавный возврат из селфи-позы к первому взгляду: кадр не обрывается рывком
    if (this.selfieExit && !dying) {
      const e = this.selfieExit;
      e.t += realDt;
      const k = easeInOut(clamp(e.t / e.dur, 0, 1));
      _qteCamPos2.copy(cam.position);
      cam.position.lerpVectors(e.pos, _qteCamPos2, k);
      _qteObjB.quaternion.copy(cam.quaternion);
      cam.quaternion.copy(e.quat).slerp(_qteObjB.quaternion, k);
      cam.fov = lerp(e.fov, cam.fov, k);
      cam.updateProjectionMatrix();
      if (k >= 1) {
        this.selfieExit = null;
        this.showFirstPersonView();
      }
    } else if (this.selfieExit && dying) {
      this.selfieExit = null;
    }
  }

  updateTitleCamera(time) {
    const t = time * 0.06;
    // Пасхалка: взрыв в меню трясёт камеру и на миг расширяет кадр
    const b = this.titleBoom;
    const sh = b ? b.shake : 0;
    const s = sh * sh;
    const x = 6.8 + Math.sin(t) * 0.9 + Math.sin(time * 83.0) * 0.5 * s;
    const z = 11.6 + Math.cos(t * 0.8) * 0.35 + Math.sin(time * 71.0 + 0.9) * 0.36 * s;
    const y = 2.9 + Math.sin(t * 0.6) * 0.15 + Math.sin(time * 67.0 + 2.0) * 0.32 * s;
    this.camera.position.set(x, y, z);
    this.camera.lookAt(
      -0.6 + Math.sin(t * 0.5) * 0.35 + Math.sin(time * 77.0) * 0.46 * s,
      1.15 + Math.sin(time * 73.0) * 0.38 * s,
      -5.2
    );
    this.camera.rotateZ(Math.sin(time * 91.0) * 0.085 * s);
    const wantFov = ARENA.titleFov - 10 * s;
    if (Math.abs(this.camera.fov - wantFov) > 0.02) {
      this.camera.fov = wantFov;
      this.camera.updateProjectionMatrix();
    }
  }

  updateTitle(dt) {
    // Те же правила жизни стаи, что и в игре, но без агро: крокодилы бродят,
    // обходят друг друга и не налезают один на другого
    this.updateCrocs(dt, false);
    // Пасхалка: цепочка взрывов крокодилов. После неё на песке остаются кратеры,
    // крокодилы не возвращаются, а музыка не играет до выхода с титула
    const b = this.titleBoom;
    if (!b) return;
    b.t += dt;
    b.shake = Math.max(0, b.shake - dt * 1.05);
    if (b.queue.length && b.t >= b.nextAt) {
      const c = b.queue.shift();
      // Пауза между взрывами длиннее: огненные шары и дым успевают развернуться
      b.nextAt = b.t + 0.42 + Math.random() * 0.16;
      this.explodeTitleCroc(c, false);
      b.shake = Math.max(b.shake, 0.88);
    }
    if (!b.queue.length && !b.endAt) {
      b.endAt = b.t + 2.9;
    }
    if (b.endAt && b.t >= b.endAt) {
      // Крокодилы остаются взорванными, кратеры и пустой титул на месте
      this.titleBoom = null;
      if (this.dom && this.dom.popups && this.dom.popups.classList) this.dom.popups.classList.remove('is-title-boom');
    }
  }

  /** Сбрасывает цепочку взрывов и кратеры на титуле (при входе в меню и старте игры). */
  resetTitleBoomFx() {
    this.titleBoom = null;
    this.clearTitleCraters();
    if (this.dom && this.dom.popups && this.dom.popups.classList) this.dom.popups.classList.remove('is-title-boom');
    // Возврат на титул или старт смены включает музыку обратно
    if (this.sound && this.sound.resumeMusic) this.sound.resumeMusic();
  }

  /** Удаляет кратеры от взрывов на титуле (при старте игры и возврате в меню). */
  clearTitleCraters() {
    const g = this.titleCraters;
    if (g) {
      if (g.parent) g.parent.remove(g);
      g.traverse((o) => {
        if (o.geometry && typeof o.geometry.dispose === 'function') o.geometry.dispose();
        if (o.material) {
          const list = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of list) if (m && typeof m.dispose === 'function') m.dispose();
        }
      });
      this.titleCraters = null;
    }
    if (this._titleCraterTex) {
      if (typeof this._titleCraterTex.dispose === 'function') this._titleCraterTex.dispose();
      this._titleCraterTex = null;
    }
  }

  /** Пасхалка в меню: клик или тап по крокодилу на фоне титула взрывает его. */
  tryTitleCrocBoom(clientX, clientY) {
    if (this.mode !== 'title' || (this.titleBoom && this.titleBoom.active) || this.isGuideOpen()) return false;
    const crocs = this.crocs.filter((c) => c.root && c.root.visible && !c.inPool);
    if (!crocs.length) return false;
    const gl = this.renderer && this.renderer.domElement;
    const rect = gl && gl.getBoundingClientRect ? gl.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const w = rect.width || window.innerWidth;
    const h = rect.height || window.innerHeight;
    if (!w || !h) return false;
    const nx = ((clientX - rect.left) / w) * 2 - 1;
    const ny = -(((clientY - rect.top) / h) * 2 - 1);
    if (nx < -1 || nx > 1 || ny < -1 || ny > 1) return false;
    this.camera.updateMatrixWorld();
    if (!this._titleRay) this._titleRay = new THREE.Raycaster();
    const ray = this._titleRay;
    ray.setFromCamera({ x: nx, y: ny }, this.camera);
    let hit = null;
    let hitDist = Infinity;
    for (const c of crocs) {
      const list = ray.intersectObject(c.root, true);
      if (list.length && list[0].distance < hitDist) {
        hitDist = list[0].distance;
        hit = c;
      }
    }
    // Промахнуться по мелкому крокодилу вдалеке легко: засчитываем и клик рядом с его силуэтом
    if (!hit) {
      const v = this._titleBoomVec || (this._titleBoomVec = new THREE.Vector3());
      const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
      const slack = touch ? 1.3 : 1;
      let bestPx = Infinity;
      for (const c of crocs) {
        c.getCoreWorld(v);
        v.y += 0.2;
        v.project(this.camera);
        if (v.z < -1 || v.z > 1) continue;
        const px = (v.x * 0.5 + 0.5) * w;
        const py = (-v.y * 0.5 + 0.5) * h;
        const dist = Math.hypot(c.x - this.camera.position.x, c.z - this.camera.position.z) || 1;
        const rad = Math.min(120, Math.max(44, 760 / dist)) * slack;
        const d = Math.hypot(px - clientX, py - clientY);
        if (d <= rad && d < bestPx) {
          bestPx = d;
          hit = c;
        }
      }
    }
    if (!hit) return false;
    this.startTitleBoom(hit, clientX, clientY);
    return true;
  }

  /** Запускает пасхалку: первый крокодил взрывается сразу, остальные по цепочке. */
  startTitleBoom(croc, clientX, clientY) {
    const rest = this.crocs
      .filter((c) => c !== croc && c.root && c.root.visible)
      .sort((a, b) => Math.hypot(a.x - croc.x, a.z - croc.z) - Math.hypot(b.x - croc.x, b.z - croc.z));
    this.titleBoom = {
      active: true,
      t: 0,
      nextAt: 0.42,
      queue: rest,
      shake: 1,
      endAt: 0,
      x: clientX,
      y: clientY,
    };
    this.sound.unlock();
    // «БУМ!» должен быть поверх взрывного слоя, а не под ним
    if (this.dom && this.dom.popups && this.dom.popups.classList) this.dom.popups.classList.add('is-title-boom');
    // Музыка смолкает под гром первого взрыва и не возвращается, пока титул пуст
    if (this.sound.stopMusic) this.sound.stopMusic();
    this.explodeTitleCroc(croc, true);
  }

  /** Один взрыв крокодила: огонь, дым, кусочки, искры, ударные волны, звук, «БУМ!» и кратер. */
  explodeTitleCroc(croc, first = false) {
    if (!croc || !croc.root || croc.root.visible === false) return;
    const pos = this._titleBoomVec || (this._titleBoomVec = new THREE.Vector3());
    croc.getCoreWorld(pos);
    const sc = Math.max(0.65, croc.worldScale || 0.65);
    const gx = pos.x;
    const gz = pos.z;
    pos.y = Math.max(0.6, pos.y + 0.15);
    croc.root.visible = false;
    // На песке остаётся выжженный кратер с валиком и обломками
    this.addTitleCrater(gx, gz, sc);
    const fx = this.fx;
    if (!fx) return;
    // Полноценный 3D-взрыв: вспышка, клубы пламени и дыма, обломки, ударные кольца и свет
    fx.explosion(pos, { scale: sc * 1.5, groundY: 0.05 });
    // Сверху добавка из общего пула частиц: раскалённые угольки, которые долго кружатся в дыму
    fx.burst([0xffffff, 0xffe066, 0xffb347, 0xff7a2a], pos, {
      count: 14, speed: 14, speedMin: 3.5, up: 6.4, upVar: 3, size: [0.03 * sc, 0.07 * sc],
      life: [0.55, 1.15], gravity: 3.5, drag: 0.7, bounce: false, spread: 0.25,
    });
    // Сначала настоящий сэмпл взрыва; синтез только как запасной, если звук ещё не готов
    const boomVol = first ? 1 : 0.78;
    const played = this.sound && this.sound.play ? this.sound.play('explosion', { vol: boomVol, minGap: 0 }) : false;
    if (!played && this.sound && this.sound.synthExplosion) this.sound.synthExplosion({ vol: boomVol });
    if (first) fx.popup(pos, TEXTS.title.boom || 'БУМ!', 'crit');
  }

  /** Неровный выжженный след для кратера: одна общая текстура на все взрывы. */
  _craterTexture() {
    if (this._titleCraterTex) return this._titleCraterTex;
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext && c.getContext('2d');
    if (!ctx) return null;
    const cx = 128;
    const cy = 128;
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 122);
    grad.addColorStop(0, 'rgba(10,8,6,0.98)');
    grad.addColorStop(0.3, 'rgba(24,17,12,0.96)');
    grad.addColorStop(0.52, 'rgba(48,32,21,0.86)');
    grad.addColorStop(0.68, 'rgba(88,58,34,0.58)');
    grad.addColorStop(0.84, 'rgba(146,98,54,0.26)');
    grad.addColorStop(1, 'rgba(146,98,54,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    const n = 22;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const rr = 106 + Math.sin(a * 3.1 + 0.7) * 7 + Math.sin(a * 5.3) * 4 + Math.random() * 6;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    // Копоть и разлёты от центра
    ctx.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 26; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const r0 = 14 + Math.random() * 26;
      const r1 = 60 + Math.random() * 72;
      ctx.strokeStyle = `rgba(${10 + Math.floor(Math.random() * 16)},${8 + Math.floor(Math.random() * 12)},6,${0.18 + Math.random() * 0.3})`;
      ctx.lineWidth = 1.5 + Math.random() * 5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
    // Тёмные подпалины
    for (let i = 0; i < 16; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const r = 30 + Math.random() * 68;
      ctx.fillStyle = `rgba(14,10,7,${0.25 + Math.random() * 0.35})`;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3 + Math.random() * 10, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this._titleCraterTex = tex;
    return tex;
  }

  /** Оставляет на песке кратер от взрыва: выжженный диск, валик и обломки. */
  addTitleCrater(x, z, sc) {
    if (!this.scene) return;
    let g = this.titleCraters;
    if (!g) {
      g = new THREE.Group();
      g.name = 'titleCraters';
      this.titleCraters = g;
      this.scene.add(g);
    }
    const R = Math.max(1.7, 2.75 * sc);
    const crater = new THREE.Group();
    crater.position.set(x, 0, z);
    crater.rotation.y = Math.random() * Math.PI * 2;
    const tex = this._craterTexture();
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(R * 2, R * 2),
      new THREE.MeshBasicMaterial({
        map: tex || null,
        color: tex ? 0xffffff : 0x1a120c,
        transparent: true,
        opacity: tex ? 1 : 0.9,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    decal.rotation.x = -Math.PI / 2;
    decal.position.y = 0.028;
    decal.renderOrder = 1;
    crater.add(decal);
    // Приподнятый песчаный валик по краю воронки
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(R * 0.62, R * 0.1, 7, 30),
      new THREE.MeshBasicMaterial({ color: 0xa06c3a, transparent: true, opacity: 0.72, depthWrite: false }),
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.03;
    rim.scale.z = 0.45;
    rim.renderOrder = 2;
    crater.add(rim);
    // Спекшиеся комья и обломки вокруг воронки
    const chunkGeo = new THREE.DodecahedronGeometry(1, 0);
    const chunkMats = [
      new THREE.MeshStandardMaterial({ color: 0x1c1511, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x2c3a20, roughness: 1 }),
    ];
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2 + Math.random() * 0.8;
      const rr = R * (0.55 + Math.random() * 0.5);
      const s = 0.07 + Math.random() * 0.11;
      const m = new THREE.Mesh(chunkGeo, chunkMats[i % chunkMats.length]);
      m.position.set(Math.cos(a) * rr, s * 0.45, Math.sin(a) * rr);
      m.scale.set(s * (0.8 + Math.random() * 0.7), s * (0.55 + Math.random() * 0.35), s * (0.8 + Math.random() * 0.7));
      m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      crater.add(m);
    }
    g.add(crater);
  }

  // ============================================================
  //  ИНТЕРФЕЙС
  // ============================================================

  landCount() {
    let n = 0;
    for (const c of this.crocs) if (!c.inPool) n += 1;
    return n;
  }

  updateAimUI() {
    const p = this.player;
    const pile = this.getAimedPoop();
    const shovelT = this.getAimedCroc('shovel');
    const sandT = this.getAimedCroc('sand');
    const sandLoaded = p.sandLoaded;
    const poopLoaded = this.pooped && !sandLoaded;
    const sandReady = sandLoaded && p.sandCooldown <= 0;
    const poopReady = poopLoaded && p.sandCooldown <= 0;
    const throwReady = sandReady || poopReady;
    const aim = TEXTS.hud.aim;
    const throwWord = poopReady ? aim.poop : aim.sand;
    const scooping = p.poopDigT >= 0;
    const digging = p.digT >= 0;
    // На телефоне своя короткая подсказка: кнопка лопаты делает всё
    const digHint = this.mobile ? aim.digMobile : aim.dig;

    // Подсказка у прицела всегда объясняет, что даст удар: окно крита подсвечивается,
    // пустой пузырёк не показывается (скрыт в CSS через :empty)
    const canHit = this.swingT < 0;
    const carryingEgg = !!this.carriedEgg;
    const aimedEgg = carryingEgg || this.gameMode !== 'eggs' || !this.getAimedEgg ? null : this.getAimedEgg();
    let state = 'idle';
    let hint = '';
    if (carryingEgg) {
      state = 'egg';
      hint = this.mobile ? aim.eggCarryMobile : aim.eggCarry;
    } else if (aimedEgg) {
      state = 'egg';
      hint = canHit ? (this.mobile ? aim.eggPickMobile : aim.eggPick) : '';
    } else if (scooping) {
      state = 'poop';
    } else if (pile) {
      state = 'poop';
      hint = canHit ? aim.scoop : '';
    } else if (shovelT && shovelT.isSleeping()) {
      state = 'crit';
      hint = canHit ? aim.sneak : '';
    } else if (shovelT && shovelT.isVulnerable()) {
      state = 'crit';
      if (canHit) {
        if (throwReady && shovelT.isMouthOpen()) hint = aim.crit(throwWord);
        else if (poopLoaded) hint = aim.crit(aim.poop);
        else hint = aim.critStrike;
      }
    } else if (sandT && sandT.isMouthOpen()) {
      state = throwReady ? 'mouth' : 'mouth-wait';
      hint = throwReady ? throwWord : digging ? '' : digHint;
    } else if (shovelT) {
      state = 'hit';
    } else if (digging) {
      state = 'dig';
    } else if (!sandLoaded && !poopLoaded && !scooping && p.pitch < SAND.digPitch) {
      state = 'dig';
      hint = digHint;
    }

    if (this.dom.crosshair.dataset.state !== state) this.dom.crosshair.dataset.state = state;
    if (this.dom.aimHint.textContent !== hint) this.dom.aimHint.textContent = hint;

  }

  // ============================================================
  //  TIKTOK UI: живой оверлей прямого эфира
  // ============================================================

  resetTikTok() {
    const t = this.tt;
    this.chatLines = [];
    t.likes = 0;
    t.comments = 0;
    t.fav = 0;
    t.share = 0;
    t.viewers = 0;
    t.chatT = 1.0;
    t.heartT = 0.35;
    t.shown = { likes: 0, comments: 0, fav: 0, share: 0, viewers: 0 };
    const d = this.dom;
    if (d.tiktokChat) d.tiktokChat.replaceChildren();
    if (d.ttHearts) d.ttHearts.replaceChildren();
    if (d.ttViews) d.ttViews.textContent = '0';
    if (d.ttLikes) d.ttLikes.textContent = '0';
    if (d.ttComments) d.ttComments.textContent = '0';
    if (d.ttFavCount) d.ttFavCount.textContent = '0';
    if (d.ttShareCount) d.ttShareCount.textContent = '0';
  }

  ttBump(el) {
    if (!el) return;
    el.classList.remove('is-bump');
    void el.offsetWidth;
    el.classList.add('is-bump');
  }

  spawnHeart() {
    const box = this.dom.ttHearts;
    if (!box) return;
    if (box.children.length > 14) box.firstChild.remove();
    const el = document.createElement('span');
    el.className = 'tt-heart';
    const colors = ['#ff2d55', '#ff5d8f', '#ff8a3d', '#ffe066', '#00f2ea'];
    el.style.setProperty('--x', `${rand(-14, 14).toFixed(0)}px`);
    el.style.setProperty('--drift', `${rand(-26, 26).toFixed(0)}px`);
    el.style.setProperty('--rot', `${rand(-28, 28).toFixed(0)}deg`);
    el.style.setProperty('--s', rand(0.75, 1.25).toFixed(2));
    el.style.color = pick(colors);
    const roll = Math.random();
    el.textContent = roll < 0.2 ? '💩' : roll < 0.3 ? '🔥' : '❤';
    el.addEventListener('animationend', () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 1700);
    box.appendChild(el);
  }

  updateTikTok(dt, time) {
    const t = this.tt;
    const d = this.dom;
    if (!d.tiktokOverlay || d.tiktokOverlay.classList.contains('hidden')) return;
    if (!t.shown) t.shown = { likes: 0, comments: 0, fav: 0, share: 0, viewers: 0 };

    const score = Math.max(0, this.score);
    const combo = this.comboTimer > 0 ? Math.max(0, this.combo - 1) : 0;
    const comboK = 1 + Math.min(combo, 8) * 0.14;

    const targets = {
      likes: Math.floor(score * 0.58 * comboK + this.stats.bonks * 14 + this.stats.poops * 30),
      comments: Math.floor(score * 0.05 * comboK + this.stats.bonks * 1.6 + this.stats.poops * 5 + this.stats.sandHits * 6),
      fav: Math.floor(score * 0.095 * comboK + this.stats.crits * 9 + this.stats.poops * 8),
      share: Math.floor(score * 0.032 * comboK + this.stats.sandHits * 5 + this.stats.poops * 4),
      viewers: Math.floor(37 + score * 0.0045 * comboK + this.stats.bonks * 0.6 + this.stats.poops * 1.2),
    };
    const k = 1 - Math.exp(-dt * 4.2);
    const pairs = [
      ['likes', d.ttLikes, d.ttLike],
      ['comments', d.ttComments, d.ttComment],
      ['fav', d.ttFavCount, d.ttFav],
      ['share', d.ttShareCount, d.ttShare],
      ['viewers', d.ttViews, null],
    ];
    for (const [key, el, bumpEl] of pairs) {
      t[key] += (targets[key] - t[key]) * k;
      if (Math.abs(targets[key] - t[key]) < 0.5) t[key] = targets[key];
      const shown = Math.floor(t[key]);
      if (shown !== t.shown[key]) {
        const bigJump = shown - t.shown[key] >= (key === 'viewers' ? 4 : 24);
        t.shown[key] = shown;
        if (el) el.textContent = formatScore(shown);
        if (bigJump && bumpEl) this.ttBump(bumpEl);
      }
    }

    // Сердечки летят вверх от колонки действий, в комбо чаще
    t.heartT -= dt;
    if (t.heartT <= 0) {
      t.heartT = rand(0.16, 0.44) / (1 + Math.min(combo, 6) * 0.22);
      this.spawnHeart();
    }

    // Живой чат: зрители пишут сами, даже когда игрок просто идёт
    t.chatT -= dt;
    if (t.chatT <= 0) {
      t.chatT = rand(1.0, 2.3) / (1 + Math.min(combo, 6) * 0.12);
      this.pushChat(pick(TT_AUTO_CHAT));
    }
  }

  /** Выбор камеры ролика из localStorage: 'operator', 'head', 'cctv' или 'cinema'. */
  loadClipCam() {
    try {
      const v = localStorage.getItem(CLIP_CAM_KEY);
      return v === 'head' || v === 'cctv' || v === 'cinema' ? v : 'operator';
    } catch {
      return 'operator';
    }
  }

  saveClipCam() {
    try {
      localStorage.setItem(CLIP_CAM_KEY, this.clipCam);
    } catch {
      /* приватный режим, переживём */
    }
  }

  /** Переключить камеру ролика: 'operator', 'head', 'cctv' или 'cinema'. */
  setClipCam(mode) {
    this.clipCam = mode === 'head' || mode === 'cctv' || mode === 'cinema' ? mode : 'operator';
    this.saveClipCam();
    if (this.recorder && typeof this.recorder.setClipCam === 'function') this.recorder.setClipCam(this.clipCam);
    this.updateClipCamBtn();
  }

  toggleClipCam() {
    // Цикл по доступным ракурсам: в селфи налобная камера пропускается
    const order = ['operator', 'head', 'cctv', 'cinema'];
    const avail = order.filter((id) => this.isClipCamAvailable(id));
    const cur = avail.indexOf(this.clipCam);
    this.setClipCam(avail[(cur + 1) % avail.length] || 'operator');
    return this.clipCam;
  }

  /** Выбор камеры ролика на титуле: карточки ракурсов, как у режимов, выбор запоминается. */
  renderClipCamPicker() {
    const box = this.dom && this.dom.clipCamPicker;
    if (!box) return;
    const opts = [
      { id: 'operator', label: TEXTS.title.clipCamOperator },
      { id: 'head', label: TEXTS.title.clipCamHead },
      { id: 'cctv', label: TEXTS.title.clipCamCctv },
      { id: 'cinema', label: TEXTS.title.clipCamCinema },
    ];
    if (box.children.length !== opts.length) {
      box.replaceChildren();
      for (const o of opts) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'clip-cam-chip';
        btn.dataset.clipCam = o.id;
        btn.setAttribute('role', 'radio');
        btn.textContent = o.label;
        btn.addEventListener('click', () => {
          if (!this.isClipCamAvailable(o.id)) return;
          this.sound.unlock();
          this.setClipCam(o.id);
        });
        box.appendChild(btn);
      }
    }
    this.updateClipCamBtn();
  }

  updateClipCamBtn() {
    const box = this.dom && this.dom.clipCamPicker;
    if (!box) return;
    for (const btn of box.children) {
      const id = btn.dataset.clipCam;
      const available = this.isClipCamAvailable(id);
      const on = id === this.clipCam && available;
      btn.disabled = !available;
      btn.classList.toggle('is-disabled', !available);
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-disabled', available ? 'false' : 'true');
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    }
  }

  /** Личный комментарий героя (камера ролика на лбу): чат, субтитр ролика и озвучка браузером. */
  heroSay(kind, opts = {}) {
    const lines = HERO.lines[kind];
    if (!lines || !lines.length) return false;
    if (this.mode === 'title' || this.mode === 'trailer' || this.mode === 'paused' || this.mode === 'cutscene') return false;
    const now = performance.now();
    // Пока звучит или грузится предыдущая реплика, новую не начинаем: не обрываем и не накладываем.
    // Важные финальные реплики (opts.queue) встают в очередь и договариваются до конца
    const busy = now < this._voiceBusyUntil || this._voiceLoading;
    if (busy && !opts.queue) return false;
    const base = (HERO.cooldown || 3) * 1000;
    const combat = kind === 'crit' || kind === 'counter' || kind === 'hurt' || kind === 'combo' || kind === 'win';
    const cd = base * (combat ? 0.5 : 0.62);
    if (!opts.force) {
      const since = now - this._heroLast;
      const sinceKind = now - (this._heroKindAt[kind] ?? -1e9);
      if (combat) {
        if (since < cd * 0.45 || sinceKind < cd * 1.2) return false;
      } else if (since < cd || sinceKind < cd * 1.4) {
        return false;
      }
    }
    let idx = Math.floor(Math.random() * lines.length);
    if (lines.length > 1 && this._heroPick[kind] === idx) idx = (idx + 1) % lines.length;
    this._heroPick[kind] = idx;
    const line = lines[idx];
    this._heroLast = now;
    this._heroKindAt[kind] = now;
    this.pushChat(line, false, HERO.name);
    this._heroSpeak(line, kind, idx);
    return true;
  }

  /**
   * Озвучка героя. Записанные реплики (public/audio/voice/{lang}/hero-*.mp3) играют через
   * WebAudio и попадают в звуковую дорожку ролика, как у оператора. Синтезатор браузера
   * остаётся запасным вариантом для фраз, файла которых нет.
   */
  _heroSpeak(text, kind = '', lineIndex = -1) {
    return this._voiceSay('hero', text, kind, lineIndex, true);
  }

  /** Реплика друга-оператора: строка в чат (и в оверлей ролика) плюс озвучка браузером. */
  operatorSay(kind, opts = {}) {
    // Камера ролика на лбу героя: вместо реплик оператора звучат личные комментарии героя.
    // В селфи-режиме ролика нет, там всегда снимает оператор
    if (this.clipCam === 'head' && this.gameMode !== 'selfie') return this.heroSay(kind, opts);
    const lines = OPERATOR.lines[kind];
    if (!lines || !lines.length) return false;
    if (this.mode === 'title' || this.mode === 'trailer' || this.mode === 'paused' || this.mode === 'cutscene') return false;
    const now = performance.now();
    // Пока звучит или грузится предыдущая реплика, новую не начинаем: не обрываем и не накладываем.
    // Важные финальные реплики (opts.queue) встают в очередь и договариваются до конца
    const busy = now < this._voiceBusyUntil || this._voiceLoading;
    if (busy && !opts.queue) return false;
    // Оператор тараторит бодрее: пауза между репликами короче, а боевые реплики
    // (крит, контратака, укус, комбо, победа) проскакивают вперёд бытовых
    const base = (OPERATOR.cooldown || 3) * 1000;
    const combat = kind === 'crit' || kind === 'counter' || kind === 'hurt' || kind === 'combo' || kind === 'win';
    const cd = base * (combat ? 0.5 : 0.62);
    if (!opts.force) {
      const since = now - this._opLast;
      const sinceKind = now - (this._opKindAt[kind] ?? -1e9);
      if (combat) {
        if (since < cd * 0.45 || sinceKind < cd * 1.2) return false;
      } else if (since < cd || sinceKind < cd * 1.4) {
        return false;
      }
    }
    // Текст и озвучка подбираются парой: записанные файлы могли отстать от текущего
    // списка реплик, поэтому operatorLinePlan даёт строку и номер файла, где она реально звучит
    const plan = operatorLinePlan(kind, lines, getLang());
    let idx = Math.floor(Math.random() * plan.length);
    if (plan.length > 1 && this._opPick[kind] === idx) idx = (idx + 1) % plan.length;
    this._opPick[kind] = idx;
    const pick = plan[idx];
    const line = pick.text;
    this._opLast = now;
    this._opKindAt[kind] = now;
    this.pushChat(line, false, TEXTS.tiktok.operatorName);
    this._operatorSpeak(line, kind, pick.idx);
    return true;
  }

  /**
   * Озвучка реплики оператора. Если для фразы есть записанный файл, он играет через WebAudio
   * и попадает в звуковую дорожку ролика. Когда файл ещё грузится, ждём его, а не подменяем
   * браузерным синтезатором (он в запись не попадает). Синтезатор остаётся только для фраз,
   * которых нет в записи.
   */
  _operatorSpeak(text, kind = '', lineIndex = -1, queueItem = true) {
    return this._voiceSay('op', text, kind, lineIndex, queueItem);
  }

  /**
   * Поставить реплику в голосовую очередь. Звучащая строка не обрывается: следующая
   * ждёт своей очереди (гибель, перелаз, старт дубля). Событийные реплики во время
   * уже звучащей пропускаются, чтобы голос не тараторил поверх и не резался.
   */
  _voiceSay(who, text, kind = '', lineIndex = -1, queueItem = true) {
    if (!text || this.sound.muted) return false;
    const now = performance.now();
    if (now < this._voiceBusyUntil || this._voiceLoading) {
      if (!queueItem) return false;
      if (this._voiceQueue.length >= 8) return false;
      this._voiceQueue.push({ who, text, kind, lineIndex });
      return true;
    }
    this._startVoice({ who, text, kind, lineIndex });
    return true;
  }

  /** Запуск одной реплики: записанный файл через WebAudio, иначе запасной синтезатор. */
  _startVoice(item) {
    const { who, text, kind, lineIndex } = item;
    const seq = this._opVoiceSeq;
    const prefix = who === 'hero' ? 'hero' : 'op';
    const key = lineIndex >= 0 && kind ? `${prefix}-${kind}-${lineIndex}` : '';
    const hasFile = !!key && typeof this.sound.hasVoice === 'function' && this.sound.hasVoice(key);
    this._voiceLoading = true;
    const synth = () => {
      if (seq !== this._opVoiceSeq) return;
      this._voiceLoading = false;
      const words = String(text).trim().split(/\s+/).filter(Boolean).length;
      const dur = Math.min(4.6, Math.max(1.2, 0.5 + words * 0.34));
      this._operatorSpeakSynth(text, kind, who === 'hero' ? HERO : OPERATOR);
      this._voiceStarted(text, dur, seq);
    };
    if (hasFile && typeof this.sound.playVoice === 'function') {
      const dur = this.sound.playVoice(key, { vol: 0.95, rate: 1 });
      if (dur > 0) {
        this._voiceStarted(text, dur, seq);
        return;
      }
      if (typeof this.sound.voiceReady === 'function') {
        this.sound.voiceReady(key).then(
          (ok) => {
            if (seq !== this._opVoiceSeq) return;
            if (ok) {
              const again = this.sound.playVoice(key, { vol: 0.95, rate: 1 });
              if (again > 0) {
                this._voiceStarted(text, again, seq);
                return;
              }
            }
            synth();
          },
          () => synth(),
        );
        return;
      }
    }
    synth();
  }

  /** Голос пошёл: субтитр ролика живёт ровно длительность реплики, затем очередь идёт дальше. */
  _voiceStarted(text, dur, seq) {
    if (seq !== this._opVoiceSeq) return;
    this._voiceLoading = false;
    const d = Math.max(0.6, dur);
    if (this.recorder && this.recorder.recording && typeof this.recorder.showLine === 'function') {
      this.recorder.showLine(text, '', d + 0.06);
    }
    if (this._voiceTimer) {
      clearTimeout(this._voiceTimer);
      this._voiceTimer = 0;
    }
    this._voiceBusyUntil = performance.now() + (d + 0.14) * 1000;
    this._voiceTimer = setTimeout(() => {
      this._voiceTimer = 0;
      this._voicePump();
    }, (d + 0.2) * 1000);
  }

  /** Реплика доиграла: запускаем следующую из очереди. */
  _voicePump() {
    if (this._voiceTimer) {
      clearTimeout(this._voiceTimer);
      this._voiceTimer = 0;
    }
    if (this._voiceLoading || performance.now() < this._voiceBusyUntil) {
      // Таймер сработал раньше, чем освободился голос: попробуем ещё раз чуть позже
      if (this._voiceQueue.length) {
        this._voiceTimer = setTimeout(() => {
          this._voiceTimer = 0;
          this._voicePump();
        }, 120);
      }
      return;
    }
    const next = this._voiceQueue.shift();
    if (!next) return;
    this._startVoice(next);
  }

  /** Запасной браузерный синтезатор для реплик оператора (и героя), которых нет в записанных файлах. */
  _operatorSpeakSynth(text, kind = '', cfg = OPERATOR) {
    try {
      const synth = window.speechSynthesis;
      const Utter = window.SpeechSynthesisUtterance;
      if (!synth || !Utter) return;
      synth.cancel();
      const u = new Utter(text);
      const speech = speechLang();
      u.lang = speech;
      // Живая эмоциональная подача: громкость на максимуме, темп и тон гуляют от реплики к реплике,
      // а горячие моменты (бросок, укус, контратака, победа) звучат выше и быстрее
      const hot =
        kind === 'crit' || kind === 'hurt' || kind === 'lowHp' || kind === 'counter' ||
        kind === 'combo' || kind === 'win' || kind === 'start' || kind === 'climb';
      const ex = (text.match(/!/g) || []).length;
      u.rate = clamp(
        (cfg.rate || 1.15) * (hot ? 1.09 : 1) + rand(-0.05, 0.07) + Math.min(ex, 3) * 0.02,
        0.85,
        1.5,
      );
      u.pitch = clamp((cfg.pitch || 1.05) + (hot ? 0.1 : 0.02) + rand(-0.05, 0.08), 0.6, 1.6);
      u.volume = 1;
      const voices = synth.getVoices ? synth.getVoices() : [];
      const pre = speech.slice(0, 2);
      const own = new RegExp('^' + pre, 'i');
      // Свой голос выбранного языка, по возможности мужской; для белорусского запасной русский
      const male = /dmitr|pavel|yuri|male|brian|guy|andrew|christopher|eric|roger|steffan|oliver/i;
      const pick = (list) => list.find((v) => male.test(v.name)) || list[0] || null;
      const ownVoices = voices.filter((v) => own.test(v.lang));
      const ru =
        pick(ownVoices.filter((v) => /google|yandex|dmitr|pavel/i.test(v.name))) ||
        pick(ownVoices) ||
        (pre === 'be' ? pick(voices.filter((v) => /^ru/i.test(v.lang))) : null);
      if (ru) u.voice = ru;
      this._opVoice = u;
      synth.speak(u);
    } catch {
      /* голос не повод ронять игру */
    }
  }

  operatorShutUp() {
    this._opVoiceSeq = (this._opVoiceSeq || 0) + 1;
    this._voiceQueue.length = 0;
    this._voiceLoading = false;
    this._voiceBusyUntil = 0;
    if (this._voiceTimer) {
      clearTimeout(this._voiceTimer);
      this._voiceTimer = 0;
    }
    if (this.sound && typeof this.sound.stopVoice === 'function') this.sound.stopVoice();
    try {
      if (window.speechSynthesis && this._opVoice) window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
    this._opVoice = null;
    // Реплика оборвана паузой, меню или новым дублем: убираем и её субтитр из ролика
    if (this.recorder && typeof this.recorder.clearLine === 'function') this.recorder.clearLine();
  }

  pushChat(text, big = false, overrideNick = null) {
    const nick = overrideNick || (big ? 'krokopata_live' : pick(TT_VIEWERS));
    const color = overrideNick ? '#00f2ea' : big ? '#ffe066' : pick(TT_USER_COLORS);
    // Копия строки для оверлея ролика: DOM к моменту записи может уже очиститься
    this.chatLines.push({ nick, color, text, big: !!big });
    while (this.chatLines.length > 8) this.chatLines.shift();
    // Монтажный субтитр ролика показывает _voiceStarted в момент старта озвучки,
    // чтобы текст не появлялся раньше голоса и не обрывался следующим субтитром.
    const chat = this.dom.tiktokChat;
    if (!chat) return;
    const msg = document.createElement('div');
    msg.className = `tt-msg${big ? ' tt-msg--big' : ''}`;
    const user = document.createElement('span');
    user.className = 'tt-msg__user';
    user.textContent = nick;
    user.style.color = color;
    const body = document.createElement('span');
    body.className = 'tt-msg__text';
    if (/⛏/.test(text)) body.innerHTML = icoText(escapeHtml(text));
    else body.textContent = text;
    msg.append(user, document.createTextNode(' '), body);
    chat.appendChild(msg);
    while (chat.children.length > 5) chat.removeChild(chat.firstChild);
  }

  updateHUD(force = false) {
    const d = this.dom;
    const c = this._hudCache;
    const p = this.player;
    const set = (key, value, apply) => {
      if (force || c[key] !== value) {
        c[key] = value;
        apply(value);
      }
    };

    const gm = this.gameMode;
    const info = this.modeInfo();
    set('objLabel', info.label, (v) => {
      if (d.hudObjectiveLabel) d.hudObjectiveLabel.textContent = v;
    });
    set('objWord', info.word, (v) => {
      if (d.hudObjectiveWord) d.hudObjectiveWord.textContent = v;
    });

    const comboOn = this.combo >= 2 && this.comboTimer > 0;
    set('combo', comboOn ? this.combo : 0, (v) => {
      d.hudCombo.classList.toggle('is-visible', v > 0);
      if (v > 0) {
        d.hudCombo.textContent = `×${v}`;
        d.hudCombo.style.animation = 'none';
        void d.hudCombo.offsetWidth;
        d.hudCombo.style.animation = '';
      }
    });

    const obj = this.objectiveState();
    set('remaining', obj.remaining, (v) => {
      d.hudRemaining.textContent = String(v);
    });
    set('total', obj.total, (v) => {
      d.hudTotal.textContent = `/ ${v}`;
    });
    set('prog', obj.progress, (v) => {
      d.hudProgressFill.style.width = `${v}%`;
    });

    // Строка режима: подсказка по механике, имя босса, прогресс селфи или серия побед
    const P = TEXTS.modes.popups;
    let modeText = info.rule || '';
    if (gm === 'eggs' && this.carriedEgg) {
      this.eggBagTarget(_eggTarget);
      const dist = Math.hypot(this.player.x - _eggTarget.x, this.player.z - _eggTarget.z);
      modeText = `🥚 ${P.eggCarry} ${dist.toFixed(0)} м`;
    } else if (gm === 'selfie') {
      const SP = TEXTS.modes.selfiePoses;
      const taskName = SP.names[this.selfieTask] || '';
      const sp = this.selfiePose;
      const poseName = sp ? SP.names[sp.pose] || '' : '';
      const tgt = this.selfieTarget;
      const tgtTag = tgt ? `★ ${tgt.name} · ` : '';
      if (sp && sp.done) modeText = `📸 ${poseName}`;
      else if (sp && sp.pose !== this.selfieTask) modeText = `${tgtTag}🤳 ${SP.task}: ${taskName} · ${poseName}`;
      else modeText = `${tgtTag}🤳 ${SP.task}: ${taskName}`;
    }
    const streakOn = this.streak > 0;
    if (streakOn) modeText = modeText ? `${TEXTS.modes.streak(this.streak)} · ${modeText}` : TEXTS.modes.streak(this.streak);
    set('modeText', modeText, (v) => {
      if (!d.hudMode) return;
      d.hudMode.textContent = v;
      d.hudMode.classList.toggle('hidden', !v);
      d.hudMode.classList.toggle('is-streak', !!v && streakOn && !info.rule && gm !== 'selfie' && gm !== 'eggs');
    });

    set('hp', Math.ceil(p.hp), (v) => {
      d.hpFill.style.width = `${clamp(v, 0, 100)}%`;
      d.hpValue.textContent = String(v);
      d.hpPanel.classList.toggle('is-low', v <= 30 && v > 0);
    });

    const sandLoaded = p.sandLoaded;
    const pooped = this.pooped && !sandLoaded;
    const sandReady = (sandLoaded || pooped) && p.sandCooldown <= 0;
    const sandWords = TEXTS.hud.sand;
    const cooldownText = sandWords.cooldown(p.sandCooldown.toFixed(1));
    let sandText;
    if (pooped) sandText = sandWords.poop;
    else if (sandLoaded && p.sandCooldown > 0) sandText = cooldownText;
    else if (sandLoaded) sandText = sandWords.sand;
    else if (p.sandCooldown > 0) sandText = cooldownText;
    else sandText = sandWords.empty;
    set('sandText', sandText, (v) => {
      d.sandValue.textContent = v;
    });
    set('sandReady', sandReady, (v) => {
      d.sandPanel.classList.toggle('is-ready', v);
    });
    set('sandPoop', pooped, (v) => {
      d.sandPanel.classList.toggle('is-poop', v);
    });

    const noise = this.noiseT > 0;
    // Пилюля появляется только когда нашумел
    const stealthWord = noise ? TEXTS.hud.stealth.noise : '';
    const showStealth = this.mode === 'playing' && noise;
    const stealthKey = showStealth ? stealthWord : '';
    set('stealth', stealthKey, (v) => {
      d.stealthHud.classList.toggle('hidden', !v);
      if (!v) return;
      d.stealthText.textContent = stealthWord;
      d.stealthHud.classList.toggle('is-noise', noise);
    });

  }

  updateLabels() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const c of this.crocs) {
      const el = c.labelEl;
      if (!el) continue;
      if (c.inPool || c.state === 'dive') {
        if (el.style.display !== 'none') el.style.display = 'none';
        continue;
      }

      // Статус только по делу: замах, окно после промаха, стан, побег, пробуждение и сон.
      // Спокойный целый крокодил не показывает ничего, у раненого остаются только полоски HP.
      const label = TEXTS.hud.labels;
      let cls = 'croc-label';
      let status = '';
      if (c.isBoss) cls += ' is-boss';
      if (c.state === 'windup') {
        cls += ' is-danger';
        status = label.windup;
      } else if (c.state === 'lunge') {
        cls += ' is-danger';
        status = label.lunge;
      } else if (c.state === 'recover') {
        cls += ' is-window';
        status = label.recover;
      } else if (c.state === 'stir') {
        cls += ' is-stir';
        status = label.stir;
      } else if (c.state === 'stunned') {
        cls += ' is-stunned';
        status = c.stunOpen && c.mouthOpen > 0.3 ? label.stunnedOpen : label.stunned;
      } else if (c.state === 'flee') {
        cls += ' is-flee';
        status = label.flee;
      } else if (c.patrol && c.state === 'patrol' && (c.watch || 0) > 0.08) {
        // Патрульный присматривается: точки показывают, сколько осталось до погони
        cls += ' is-stir';
        status = `${label.watch} ${'•'.repeat(Math.max(1, Math.min(3, Math.ceil(c.watch * 3))))}`;
      } else if (c.isSleeping()) {
        cls += ' is-sleep';
        status = label.sleep;
      }
      // Золотая плашка «КРИТ!»: явно показывает, что по этому крокодилу удар сейчас критический
      const critNow = c.isVulnerable() || c.isSleeping();
      if (critNow) cls += ' is-crit';
      const quiet = !c.isBoss && !status && !critNow;
      const hurt = c.hp < c.maxHp;
      if (quiet) cls += hurt ? ' is-quiet is-hurt' : ' is-quiet';
      if (quiet && !hurt) {
        if (el.style.display !== 'none') el.style.display = 'none';
        continue;
      }

      const y = 2.55 * c.worldScale + (c.isBoss ? 0.08 : 0);
      _v2.set(c.x, y, c.z).project(this.camera);
      if (_v2.z > 1 || _v2.z < -1 || Math.abs(_v2.x) > 1.08 || Math.abs(_v2.y) > 1.12) {
        if (el.style.display !== 'none') el.style.display = 'none';
        continue;
      }

      const sx = (_v2.x * 0.5 + 0.5) * w;
      const sy = (-_v2.y * 0.5 + 0.5) * h;
      if (el.style.display !== 'flex') el.style.display = 'flex';
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;

      const sig = `${cls}|${status}|${c.hp}`;
      if (c.labelSig !== sig) {
        c.labelSig = sig;
        el.className = cls;
        if (c.labelCrit) c.labelCrit.textContent = TEXTS.hud.labels.crit;
        c.labelStatus.textContent = status;
        for (let i = 0; i < c.labelPips.length; i++) {
          c.labelPips[i].classList.toggle('is-on', i < c.hp);
        }
      }
    }
  }

  /** Налобный фонарик: ночью горит в виде от первого лица героя (и в кадре ролика с камеры на лбу). */
  updateHeadLamp() {
    const rec = this.recorder;
    if (!rec || typeof rec.setHeadLamp !== 'function') return;
    // Фонарь на камере нужен только от первого лица, когда тела героя в кадре нет.
    // В QTE, перелазе и селфи герой виден со стороны: светит его собственный налобник,
    // а второй прожектор на камере давал двойной свет и рывки яркости.
    const firstPerson =
      this.mode === 'playing' &&
      this.night &&
      !(this.gameMode === 'selfie' && this.selfiePose) &&
      !this.qte &&
      !this.climbCutscene &&
      !(this.avatar && this.avatar.group.visible);
    rec.setHeadLamp(firstPerson);
  }

  updateOverlays() {
    const d = this.dom;
    d.damageFlash.style.opacity = String(clamp(this.hurtFlash * 0.86, 0, 1));
    // Вспышка селфи: белая пелена поверх мира и точечный свет у объектива
    const sf = this.selfieFlash || 0;
    if (d.selfieFlash) d.selfieFlash.style.opacity = String(clamp(Math.pow(sf, 1.5) * 0.62, 0, 1));
    if (this.flashLight) {
      const li = sf * sf * SELFIE_FLASH_I;
      this.flashLight.intensity = li;
      this.flashLight.visible = li > 0.02;
    }
    this.updateHeadLamp();
    const low = this.mode === 'playing' && this.player.hp <= 30 && this.player.hp > 0;
    if (low) {
      d.lowHealth.style.opacity = String(0.55 + 0.3 * Math.sin(performance.now() * 0.006));
    } else if (this.mode === 'playing') {
      d.lowHealth.style.opacity = '0';
    }
    if (this.mode === 'dying') {
      // Затемнение только после полёта и приземления, чтобы падение было видно целиком
      d.deathShade.style.opacity = String(clamp((this.deathT - 1.25) * 0.85, 0, 0.85));
    }
  }

  // ============================================================
  //  СЮЖЕТНЫЕ КАТСЦЕНЫ
  // ============================================================

  getCutsceneSlides(type, n = this.shift) {
    // Тексты заставок живут в TEXTS.cutscenes: intro, boss, night.
    // Заставка босса собирается по тому, какой именно босс вышел в этой смене.
    if (type === 'boss') {
      const b = this.bossForShift(n, this.gameMode) || (TEXTS.bosses && TEXTS.bosses[0]);
      if (b) {
        return [
          {
            shot: 'boss1',
            kicker: `${TEXTS.announce.topCroc}${b.trait ? ' · ' + b.trait.toUpperCase() : ''}`,
            chapter: TEXTS.announce.shift(n),
            title: b.name.toUpperCase(),
            text: b.text,
          },
        ];
      }
    }
    return TEXTS.cutscenes[type] || TEXTS.cutscenes.night;
  }

  cutsceneShot(shot, k) {
    const set = (f, t, lf, lt) => {
      _csFrom.set(f[0], f[1], f[2]);
      _csTo.set(t[0], t[1], t[2]);
      _csLookFrom.set(lf[0], lf[1], lf[2]);
      _csLookTo.set(lt[0], lt[1], lt[2]);
    };
    switch (shot) {
      case 'intro1':
        // Влетаем сверху сзади и опускаемся за плечо к вольеру
        set([3.8, 3.5, 14.6], [1.2, 1.72, 10.4], [-0.8, 1.5, 1.2], [-0.2, 1.0, 0.0]);
        break;
      case 'intro2':
        // Проезд вдоль вольера на крокодилов, низкая камера
        set([9.6, 2.5, 9.2], [5.2, 1.25, 4.6], [1.8, 1.0, 0.4], [0.6, 0.8, 0.1]);
        break;
      case 'night1':
        // Медленный наезд из темноты
        set([7.6, 2.2, 12.6], [4.0, 1.1, 8.0], [-1.8, 0.95, 0.4], [-0.9, 0.72, 0.4]);
        break;
      case 'boss1': {
        // Крупный план босса: камера поднимается и подъезжает к морде
        const b = this.crocs[0] || { x: 0, z: 0 };
        set([b.x + 4.8, 2.0, b.z + 5.8], [b.x + 2.0, 0.98, b.z + 2.9], [b.x, 1.0, b.z], [b.x, 1.02, b.z]);
        break;
      }
      default:
        set([3, 2.4, 12], [2, 2, 10], [0, 1, 0], [0, 1, 0]);
    }
  }

  beginCutscene(type, n) {
    const slides = this.getCutsceneSlides(type, n);
    this.cutscene = { type, slides, index: 0, t: 0, n };
    this.mode = 'cutscene';
    this.attackHeld = false;
    clearKeys(this.keys);
    this.exitPointerLock();
    if (this.app) {
      this.app.classList.remove('is-slowmo');
      this.app.classList.remove('is-super');
    }
    this.slowmoT = 0;
    this.slowmoCd = 0;
    this.slowZoom = 0;
    this.superZoom = 0;
    this.clearQte();
    this.viewmodel.setVisible(false);
    this.setHudVisible(false);
    this.dom.crocLabels.classList.add('hidden');
    this.dom.tutorial.classList.add('hidden');
    this.dom.muteBtn.classList.add('hidden');
    this.dom.musicBtn.classList.add('hidden');
    this.showScreen(null);
    this.dom.screenCutscene.classList.remove('hidden');
    this.sound.setDuck(0.45);
    this.camera.fov = 56;
    this.camera.updateProjectionMatrix();
    this.renderCutsceneSlide();
    this.updateCutscene(0, 0);
  }

  renderCutsceneSlide() {
    const c = this.cutscene;
    if (!c) return;
    const s = c.slides[c.index];
    const d = this.dom;
    d.csChapter.textContent = s.chapter || TEXTS.announce.shift(c.n);
    d.csKicker.textContent = s.kicker || TEXTS.tiktok.live;
    d.csTitle.textContent = s.title;
    if (/⛏/.test(s.text)) d.csText.innerHTML = icoText(escapeHtml(s.text));
    else d.csText.textContent = s.text;
    d.csDots.replaceChildren();
    for (let i = 0; i < c.slides.length; i++) {
      const dot = document.createElement('i');
      dot.className = i === c.index ? 'is-on' : i < c.index ? 'is-done' : '';
      d.csDots.appendChild(dot);
    }
    d.csNext.textContent = c.index === c.slides.length - 1 ? TEXTS.cutscenes.go : TEXTS.cutscenes.next;
    d.screenCutscene.classList.remove('is-entering');
    void d.screenCutscene.offsetWidth;
    d.screenCutscene.classList.add('is-entering');
    c.t = 0;
  }

  advanceCutscene() {
    const c = this.cutscene;
    if (!c || this.mode !== 'cutscene') return;
    c.index += 1;
    if (c.index >= c.slides.length) {
      this.endCutscene(false);
      return;
    }
    this.sound.unlock();
    this.sound.play('swing', { vol: 0.16, rate: 1.55, minGap: 0 });
    this.renderCutsceneSlide();
  }

  endCutscene() {
    if (!this.cutscene) return;
    const d = this.dom;
    this.cutscene = null;
    d.screenCutscene.classList.add('hidden');
    d.muteBtn.classList.remove('hidden');
    d.musicBtn.classList.remove('hidden');
    this.mode = 'playing';
    this.viewmodel.reset();
    this.showFirstPersonView();
    this.setHudVisible(true);
    d.crocLabels.classList.remove('hidden');
    d.tutorial.classList.toggle('hidden', !this.tutorialWanted);
    this.camera.fov = ARENA.baseFov;
    this.camera.updateProjectionMatrix();
    this.sound.setDuck(1);
    this._hudCache = {};
    this.updateHUD(true);
    // Запись ролика уже идёт с самого начала смены, здесь её не перезапускаем
    this.operatorSay(this.night ? 'night' : 'start');
    this.lockPointer();
  }

  updateCutscene(dt, time) {
    const c = this.cutscene;
    if (!c) return;
    c.t += dt;
    const slide = c.slides[c.index];
    // Первые полсекунды слайда камера резко стартует, потом плавно доезжает до точки
    const raw = clamp(c.t / 6.2, 0, 1);
    const k = easeInOut(raw);
    this.cutsceneShot(slide.shot, k);
    this.camera.position.lerpVectors(_csFrom, _csTo, k);
    // Облёт и покачивание: камера живёт, а не висит на штативе
    const orbit = 0.3 * Math.sin(c.t * 0.62) + 0.12 * Math.sin(c.t * 1.7);
    const sideX = Math.cos(c.t * 0.62);
    const sideZ = Math.sin(c.t * 0.62);
    this.camera.position.x += sideX * orbit * 0.55;
    this.camera.position.z += sideZ * orbit * 0.55;
    this.camera.position.y += Math.sin(time * 0.7 + c.t * 1.3) * 0.07 + Math.sin(c.t * 9) * 0.012;
    _csLookFrom.lerp(_csLookTo, k);
    // Цель чуть плавает, чтобы кадр дышал
    _csLookFrom.x += Math.sin(c.t * 1.1) * 0.05;
    _csLookFrom.y += Math.sin(c.t * 1.6 + 1) * 0.035;
    this.camera.lookAt(_csLookFrom);
    // Лёгкий голландский наклон и наезд фокусом к концу слайда
    this.camera.rotateZ(Math.sin(c.t * 0.8) * 0.018 + (raw > 0.72 ? (raw - 0.72) * 0.16 : 0));
    const wantFov = 57 - 7 * easeInOut(clamp(raw * 1.15, 0, 1));
    if (Math.abs(this.camera.fov - wantFov) > 0.01) {
      this.camera.fov = wantFov;
      this.camera.updateProjectionMatrix();
    }
  }

  // ============================================================
  //  ГЛАВНЫЙ ЦИКЛ
  // ============================================================

  frame(realDt, time) {
    realDt = Math.min(realDt, 0.05);

    // Трейлер сам двигает камеру, героя и крокодилов по сценарию
    if (this.mode === 'trailer') {
      if (this.trailer) this.trailer.update(realDt, time);
      return;
    }

    if (this.mode === 'title') {
      this.updateTitle(realDt);
      this.world.update(realDt, time);
      this.fx.update(realDt);
      this.updateTitleCamera(time);
      this.updateFriend(realDt, time);
      return;
    }

    if (this.mode === 'cutscene') {
      this.updateCutscene(realDt, time);
      this.updateCrocs(realDt, false);
      this.updatePoops(realDt, time);
      this.world.update(realDt, time);
      this.fx.update(realDt);
      this.camera.updateMatrixWorld(true);
      this.updateFriend(realDt, time);
      return;
    }

    if (this.mode === 'climb') {
      this.updateClimb(realDt, time);
      this.world.update(realDt, time);
      this.fx.update(realDt);
      this.updateCrocs(realDt, false);
      this.camera.updateMatrixWorld(true);
      this.updateFriend(realDt, time);
      this.updateOverlays();
      return;
    }

    if (this.mode === 'paused') {
      this.world.update(realDt, time);
      this.updateFriend(realDt, time);
      return;
    }

    if (this.mode === 'result' && this.ending) {
      // Победа в смене: сначала короткий финальный забег героя и оператора к забору, потом отчёт
      this.updateEnding(realDt, time);
      this.world.update(realDt, time);
      this.fx.update(realDt);
      this.updateFriend(realDt, time);
      // Победная реплика и субтитр ролика должны дозвучать до конца: держим финальный
      // кадр у забора, пока голос не смолкнет (с потолком ожидания)
      const tailWin = this.ending && this.ending.t >= this.ending.dur ? this.voiceTail() : 0;
      const holdWin = tailWin > 0.08 && this.ending.t < this.ending.dur + 8;
      if (this.ending && this.ending.t >= this.ending.dur && !holdWin) {
        this.ending = null;
        if (this.avatar) this.avatar.group.visible = false;
        this.showScreen('result');
        this.endClip('result');
      }
      return;
    }

    if (this.mode === 'result' || this.mode === 'gameover' || this.mode === 'clip') {
      this.world.update(realDt, time);
      this.fx.update(realDt);
      this.updateFriend(realDt, time);
      return;
    }

    if (this.mode === 'dying') {
      this.deathT += realDt;
      // Запись с оператора идёт в реальном времени: в ней нет даже слоу-мо смертельного отлёта
      const recDie = this.recLive();
      // Слоу-мо отлёта: полёт и крокодилы рядом идут в замедленном темпе, пока герой в воздухе
      if (this.hitSlow > 0) this.hitSlow = Math.max(0, this.hitSlow - realDt);
      const deathSimDt = realDt * (!recDie && this.hitSlow > 0 ? BITE_SLOW_SCALE : 1);
      this.frameInfo = {
        realDt, simDt: deathSimDt, worldScale: 1, slowActive: false, superActive: false,
        recNow: recDie, hitStop: 0, dying: true,
      };
      this.deathAnimT = (this.deathAnimT || 0) + deathSimDt;
      if (this.pendingGameoverSound > 0) {
        this.pendingGameoverSound -= realDt;
        if (this.pendingGameoverSound <= 0) {
          this.pendingGameoverSound = -1;
          this.sound.play('gameover', { vol: 0.85, minGap: 0 });
        }
      }
      // Друг ругается в чат по ходу гибели; с камерой на лбу герой говорит сам
      // Селфи: ролика нет, реакция всегда операторская
      const dieHead = this.clipCam === 'head' && this.gameMode !== 'selfie';
      const dieLines = dieHead ? HERO.deathLines : DEATH_LINES;
      // Одна случайная реплика гибели, а не весь заготовленный список подряд
      if (!this._deathLineSaid && dieLines.length && this.deathT >= dieLines[0][0]) {
        this._deathLineSaid = true;
        const idx = clamp(this._deathLineIdx | 0, 0, dieLines.length - 1);
        const dieText = (dieLines[idx] || dieLines[0])[1];
        this.pushChat(dieText, false, dieHead ? HERO.name : TEXTS.death.operatorName);
        if (dieHead) this._heroSpeak(dieText, 'deathLine', idx);
        else this._operatorSpeak(dieText, 'deathLine', idx);
      }
      this.updateDeathFlight(deathSimDt);
      this.world.update(realDt, time);
      this.fx.update(realDt);
      this.updateDyingCrocs(deathSimDt);
      this.updateCamera(realDt, time, true);
      this.camera.updateMatrixWorld(true);
      this.updateFriend(realDt, time);
      // Смена фаз друга: при гибели оператор не выдаёт реплики перелаза
      // («я на заборе, снимаю!») — в записи гибели звучит только его реплика гибели
      const fp = this.friend ? this.friend._deathPhase : '';
      if (fp !== this._prevFriendPhase) this._prevFriendPhase = fp;
      // После укуса другу хватает пары секунд на песке, дольше ждать нечего
      // Только пока смерть ещё не дотянулась до этого потолка: иначе deathDur = deathT + fadeT
      // каждый кадр обгоняет deathT и экран «ТЕБЯ СЪЕЛИ» никогда не наступает
      const biteCap = this.deathBiteT + DEATH.fallT + 2.4;
      if (this.deathBiteT >= 0 && this.deathT < biteCap && this.deathDur > biteCap) {
        this.deathDur = Math.max(biteCap, this.deathT + DEATH.fadeT);
      }
      // Запись не обрываем посреди фразы: пока звучит или ждёт очереди реплика либо висит
      // субтитр ролика, затемнение не начинается и финал откладывается. Потолок по времени
      // нужен, чтобы зависший голос не оставил игрока на экране гибели навсегда
      if (this.deathT < 24) {
        const tail = this.voiceTail();
        if (this.deathT >= this.deathDur - DEATH.fadeT && tail > 0.08) {
          this.deathDur = Math.max(this.deathDur, this.deathT + DEATH.fadeT + tail + 0.18);
        }
      }
      // Затемнение в конце записи и обрыв на экране «ТЕБЯ СЪЕЛИ»
      if (this.recorder) {
        const left = this.deathDur - this.deathT;
        this.recorder.fade = left < DEATH.fadeT ? clamp(1 - left / DEATH.fadeT, 0, 1) : 0;
      }
      this.updateOverlays();
      if (this.deathT >= this.deathDur) {
        if (this.recorder) this.recorder.fade = 0;
        this.showGameOver();
      }
      return;
    }

    if (this.mode !== 'playing') return;

    // Визуальные таймеры идут в реальном времени, даже когда удар замораживает мир
    this.trauma = Math.max(0, this.trauma - realDt * 1.75);
    const swayDecay = Math.exp(-realDt * 10);
    this.swayX *= swayDecay;
    this.swayY *= swayDecay;
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - realDt * 2.6);
    if (this.hitSlow > 0) this.hitSlow = Math.max(0, this.hitSlow - realDt);
    if (this.hurtCamT > 0) this.hurtCamT = Math.max(0, this.hurtCamT - realDt);
    this.fovPunch *= Math.exp(-realDt * 9);
    if (this.noiseT > 0) this.noiseT = Math.max(0, this.noiseT - realDt);
    if (this.slowmoCd > 0) this.slowmoCd = Math.max(0, this.slowmoCd - realDt);

    // Запись ролика с оператора идёт в реальном времени: ни слоу-мо, ни стоп-кадров,
    // ни прочих нереальных замедлений в ней быть не должно (в селфи записи нет,
    // поэтому там замедление остаётся)
    const recNow = this.recLive();
    // Замедление в момент броска крокодила
    let slowActive = false;
    if (recNow) {
      if (this.slowmoT > 0) this.slowmoT = 0;
      if (this.app) {
        this.app.classList.remove('is-slowmo');
        this.app.classList.remove('is-super');
      }
    } else if (this.slowmoT > 0) {
      this.slowmoT -= realDt;
      if (this.slowmoT > 0) {
        slowActive = true;
      } else {
        this.slowmoT = 0;
        if (this.app) {
          this.app.classList.remove('is-slowmo');
          this.app.classList.remove('is-super');
        }
      }
    }
    this.slowZoom += ((slowActive ? 1 : 0) - this.slowZoom) * (1 - Math.exp(-realDt * 14));
    if (this.counterT > 0) this.counterT = Math.max(0, this.counterT - realDt);
    // Анимация QTE в виде со стороны идёт по реальному времени, даже пока мир в слоу-мо
    if (this.qteSlideT >= 0) {
      this.qteSlideT += realDt;
      if (this.qteSlideT >= QTE_SLIDE_T) this.qteSlideT = -1;
    }
    if (this.qteDodgeT >= 0) {
      this.qteDodgeT += realDt;
      if (this.qteDodgeT >= QTE_DODGE_T) this.qteDodgeT = -1;
    }
    if (this.qteSwingT >= 0) {
      this.qteSwingT += realDt;
      // На добивающем ударе таймер не гасим, пока держится кадр: иначе модель
      // в середине удержания срывалась бы из выпада обратно в стойку
      const qHold = !!(this.qte && (this.qte.stage === 'swing' || this.qte.stage === 'hold'));
      if (this.qteSwingT >= SHOVEL.duration && !qHold) this.qteSwingT = -1;
    }
    this.updateQte(realDt);
    // Выпады, ждавшие в очереди за чужим QTE, получают свою полосу, как только прошлая закрылась
    this.updateQteQueue();
    // QTE: если игрок стоял спиной или боком к крокодилу в момент броска, герой
    // плавно разворачивается к пасти, чтобы контратака не пришлась по воздуху.
    // На удержании кадра и промахе доворот не нужен: крокодил уже отлетает
    const qCrocState = this.qte && this.qte.croc ? this.qte.croc.state : '';
    const qCrocLookOk = qCrocState === 'lunge' || qCrocState === 'windup' || qCrocState === 'recover';
    const qTurn = !!(this.qte && !this.qte.failed && this.qte.croc && qCrocLookOk && !this.qte.croc.inPool &&
      (this.qte.stage === 'bar' || this.qte.stage === 'swing' || this.qte.stage === 'dodged'));
    if (qTurn) {
      const cf = this.qte.croc;
      const wantYaw = Math.atan2(-(cf.x - this.player.x), -(cf.z - this.player.z));
      const dyaw = wrapAngle(wantYaw - this.player.yaw);
      if (Math.abs(dyaw) < 0.0015) this.player.yaw = wantYaw;
      else this.player.yaw = wrapAngle(this.player.yaw + dyaw * (1 - Math.exp(-realDt * 15)));
    }
    // Контратака: пока герой бьёт, модель разворачивается к пасти, чтобы удар пришёлся в неё
    // На удержании кадра доворот заморожен: крокодил уже отлетает, а герой остаётся
    // в боевой стойке на месте удара, не разворачиваясь вслед за ним
    const holdAim = !!(this.qte && this.qte.stage === 'hold');
    let aimTarget = 0;
    if (!holdAim && this.qte && !this.qte.failed && this.qte.phase === 2 && this.qte.croc && qCrocLookOk && !this.qte.croc.inPool) {
      const cp = this.qte.croc;
      aimTarget = clamp(wrapAngle(Math.atan2(-(cp.x - this.player.x), -(cp.z - this.player.z)) - this.player.yaw), -0.85, 0.85);
    }
    if (!holdAim) {
      this.qteAimCur += (aimTarget - this.qteAimCur) * (1 - Math.exp(-realDt * 16));
      if (Math.abs(this.qteAimCur - aimTarget) < 0.001) this.qteAimCur = aimTarget;
    }
    // Супер-слоу-мо: пока открыто окно уворота, мир почти замирает, камера подъезжает ближе
    const qFailed = !!(this.qte && this.qte.failed);
    const qFinisher = !!(this.qte && (this.qte.stage === 'swing' || this.qte.stage === 'hold'));
    const superActive = slowActive && !qFailed && !!this.qte && !qFinisher && this.qte.stage !== 'dodged' && !!this.qte.croc && this.qte.croc.state === 'lunge';
    this.superZoom += ((superActive ? 1 : 0) - this.superZoom) * (1 - Math.exp(-realDt * 20));
    if (this.app) this.app.classList.toggle('is-super', superActive);

    // После провала уворота мир идёт в обычном темпе: крокодил успевает куснуть,
    // а кувырок героя в кадре QTE проигрывается целиком, без растянутого слоу-мо.
    // На добивающем ударе мир в лёгком замедлении: крокодил красиво отлетает в кадре.
    let worldScale = 1;
    if (slowActive) worldScale = superActive ? SLOWMO.superScale : SLOWMO.scale;
    if (qFinisher) worldScale = slowActive ? SLOWMO.finishScale : 1;
    let simDt = realDt * (recNow || qFailed ? 1 : worldScale);
    // Замедление на весь полёт кубарем после укуса: отлёт читается целиком и в первом лице, и со стороны
    if (this.hitSlow > 0 && !recNow) simDt *= BITE_SLOW_SCALE;
    // В записи с оператора стоп-кадр не нужен: мир идёт без замираний, а таймер
    // стоп-кадра не копится, иначе телеметрия записи показывала бы несуществующие стоп-кадры
    if (recNow) this.hitStop = 0;
    if (this.hitStop > 0) {
      this.hitStop -= realDt;
      simDt = 0;
    }
    // Телеметрия кадра для студии прогонов: что реально пришло в симуляцию
    this.frameInfo = {
      realDt,
      simDt,
      worldScale,
      slowActive,
      superActive,
      recNow,
      hitStop: this.hitStop > 0 ? this.hitStop : 0,
      qtePhase: this.qte ? this.qte.phase : 0,
      qteStage: this.qte ? this.qte.stage : '',
      qteT: this.qte ? this.qte.t : -1,
      qteFailed: !!(this.qte && this.qte.failed),
      qteSlideT: this.qteSlideT,
      qteDodgeT: this.qteDodgeT,
      mode: this.mode,
    };

    if (simDt > 0) {
      this.stats.time += simDt;
      this.updatePlayer(simDt);
      if (this.mode !== 'playing') return;

      // Бросок идёт в мировом времени вместе с анимацией лопаты: на выпуске груз сходит со штыка
      if (this.throwT >= 0) {
        this.throwT += simDt;
        if (this.throwT >= SAND.throwDur) this.throwT = -1;
      }
      if (this.pendingThrow && this.throwT >= SAND.release) this.releaseSand();

      this.updateCrocs(simDt, true);
      if (this.mode !== 'playing') return;

      this.separatePlayerFromCrocs();
      this.separateCrocs();
      this.updateProjectiles(simDt);
      this.updatePoops(simDt, time);
      this.updateEggs(simDt, time);
      this.updateSelfie(simDt, time);
      if (this.mode !== 'playing') return;

      // Условие победы зависит от режима: бассейн, все яйца или все селфи.
      // Последний кадр сначала досматриваем в позе, а уже потом показываем итоги смены
      if (!this.endPending && !this.selfiePose && this.objectiveDone()) {
        this.endPending = true;
        this.endDelay = 0.85;
      }
      if (this.endPending) {
        this.endDelay -= simDt;
        if (this.endDelay <= 0) {
          this.finishShift();
          return;
        }
      }
    }

    const fxDt = slowActive && simDt > 0 ? simDt : realDt;
    // Вспышка фотокамеры гаснет за ~0.4 с; свет и белый кадр живут по одному таймеру
    if (this.selfieFlash > 0) this.selfieFlash = Math.max(0, this.selfieFlash - realDt * 2.6);
    this.world.update(simDt, time);
    this.fx.update(fxDt);
    this.updateCamera(realDt, time, false);

    this.viewmodel.update(simDt, {
      speedFactor: this.player.speedFactor,
      bobPhase: this.player.bobPhase,
      swayX: this.swayX,
      swayY: this.swayY,
      sandLoad: this.player.sandLoaded ? 1 : 0,
      lowHealth: this.player.hp <= 30 && this.player.hp > 0 ? 1 : 0,
      counter: this.counterT > 0 ? 1 : 0,
    });
    // Яйцо на штыке: после шага анимации лопаты переставляем риг яйца на штык
    if (this.eggCarryRig && this.eggCarryRig.visible) this.syncEggCarry();

    this.camera.updateMatrixWorld(true);
    this.updateFriend(realDt, time);
    this.updateAimUI();
    this.updateLabels();
    this.updateHUD();
    this.updateTikTok(realDt, time);
    this.updateOverlays();
  }
}
