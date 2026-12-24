import * as THREE from 'three';
import { Crocodile } from './crocodile.js';
import {
  ARENA,
  SHIFT_NAMES,
  CROC_NAMES,
  SPAWN_POINTS,
  CROC_PALETTE,
  SHOVEL,
  SAND,
  DODGE,
  BONK_WORDS,
  CRIT_WORDS,
  SAND_WORDS,
  MISS_WORDS,
  WATER_WORDS,
  DODGE_WORDS,
  clamp,
  lerp,
  rand,
  pick,
  wrapAngle,
  easeInOut,
  formatScore,
  formatTime,
} from './config.js';

const EYE = ARENA.eyeHeight;
const POOL = ARENA.pool;
const BEST_KEY = 'krokopata.best.v1';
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

function clearKeys(keys) {
  keys.w = false;
  keys.a = false;
  keys.s = false;
  keys.d = false;
}

export class Game {
  constructor({ scene, camera, renderer, world, fx, viewmodel, sound }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.world = world;
    this.fx = fx;
    this.viewmodel = viewmodel;
    this.sound = sound;

    this.dom = {
      hud: document.getElementById('hud'),
      hudShift: document.getElementById('hudShift'),
      hudShiftName: document.getElementById('hudShiftName'),
      hudScore: document.getElementById('hudScore'),
      hudCombo: document.getElementById('hudCombo'),
      hudRemaining: document.getElementById('hudRemaining'),
      hudTotal: document.getElementById('hudTotal'),
      hudProgressFill: document.getElementById('hudProgressFill'),
      hpPanel: document.getElementById('hpPanel'),
      hpFill: document.getElementById('hpFill'),
      hpValue: document.getElementById('hpValue'),
      dodgePanel: document.getElementById('dodgePanel'),
      dodgeFill: document.getElementById('dodgeFill'),
      dodgeValue: document.getElementById('dodgeValue'),
      sandPanel: document.getElementById('sandPanel'),
      sandFill: document.getElementById('sandFill'),
      sandValue: document.getElementById('sandValue'),
      crosshair: document.getElementById('crosshair'),
      aimHint: document.getElementById('aimHint'),
      lockHint: document.getElementById('lockHint'),
      crocLabels: document.getElementById('crocLabels'),
      popups: document.getElementById('popups'),
      announcer: document.getElementById('announcer'),
      announcerTitle: document.getElementById('announcerTitle'),
      announcerSub: document.getElementById('announcerSub'),
      tutorial: document.getElementById('tutorial'),
      damageFlash: document.getElementById('damageFlash'),
      lowHealth: document.getElementById('lowHealth'),
      deathShade: document.getElementById('deathShade'),
      muteBtn: document.getElementById('muteBtn'),
      screenTitle: document.getElementById('screenTitle'),
      screenPause: document.getElementById('screenPause'),
      screenResult: document.getElementById('screenResult'),
      screenGameover: document.getElementById('screenGameover'),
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
      resSand: document.getElementById('resSand'),
      resCombo: document.getElementById('resCombo'),
      resBonus: document.getElementById('resBonus'),
      resTotal: document.getElementById('resTotal'),
      goSub: document.getElementById('goSub'),
      goShift: document.getElementById('goShift'),
      goScore: document.getElementById('goScore'),
      goBonks: document.getElementById('goBonks'),
      goSand: document.getElementById('goSand'),
      goSent: document.getElementById('goSent'),
      goCombo: document.getElementById('goCombo'),
    };

    this.mode = 'title';
    this.shift = 1;
    this.score = 0;
    this.shiftStartScore = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.run = { bonks: 0, crits: 0, sandHits: 0, sent: 0, hitsTaken: 0, bestCombo: 0, time: 0, shifts: 0 };
    this.runBest = false;
    this.stats = { time: 0, bonks: 0, crits: 0, sandHits: 0, sent: 0, hitsTaken: 0, maxCombo: 0, bonus: 0, score: 0 };
    this.best = this.loadBest();

    this.player = this.makePlayer();
    this.crocs = [];
    this.projectiles = [];
    this.keys = { w: false, a: false, s: false, d: false };

    this.attackHeld = false;
    this.sandHeld = false;
    this.swingT = -1;
    this.swingHitDone = true;
    this.swayX = 0;
    this.swayY = 0;
    this.trauma = 0;
    this.hitStop = 0;
    this.fovPunch = 0;
    this.hurtFlash = 0;
    this.endPending = false;
    this.endDelay = 0;
    this.deathT = 0;
    this.deathRollSign = 1;
    this.pendingGameoverSound = -1;
    this.everLocked = false;
    this.lockAcquiredAt = 0;
    this._hudCache = {};
    this._announceTimer = 0;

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
      dodgeT: 0,
      dodgeCooldown: 0,
      dodgeDirX: 0,
      dodgeDirZ: 0,
      sandCooldown: 0,
      bobPhase: 0,
      speedFactor: 0,
      stepAcc: 0,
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
      /* приватный режим — переживём */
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
    if (this.best.score > 0) {
      this.dom.titleBest.innerHTML = `Лучший результат: <strong>${formatScore(this.best.score)}</strong> · смена ${this.best.shift}`;
    } else {
      this.dom.titleBest.innerHTML = 'Лучший результат: <strong>пока никакого</strong>';
    }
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
    };
    for (const el of Object.values(map)) el.classList.add('hidden');
    if (name && map[name]) map[name].classList.remove('hidden');
  }

  setHudVisible(v) {
    this.dom.hud.classList.toggle('hidden', !v);
    this.dom.crosshair.classList.toggle('hidden', !v);
  }

  hideLabels() {
    this.dom.crocLabels.classList.add('hidden');
  }

  init() {
    this.mode = 'title';
    this.viewmodel.setVisible(false);
    this.setHudVisible(false);
    this.hideLabels();
    this.fx.reset();
    this.showScreen('title');
    this.updateBestUI();
    this.camera.fov = ARENA.titleFov;
    this.camera.updateProjectionMatrix();
    this.player = this.makePlayer();
    this.populateShift(1, true);
    this.updateTitleCamera(0);
  }

  clearCrocs() {
    for (const c of this.crocs) {
      c.dispose();
      if (c.labelEl) c.labelEl.remove();
    }
    this.crocs = [];
  }

  populateShift(n, demo = false) {
    this.clearCrocs();

    const count = Math.min(4 + n, 9);
    let points;
    if (demo || n === 1) {
      points = SPAWN_POINTS.slice(0, count);
    } else {
      points = shuffled(SPAWN_POINTS).slice(0, count);
    }

    const names = shuffled(CROC_NAMES);
    const baseHp = 3 + Math.floor((n - 1) / 2);
    const bossIndex = !demo && n >= 3 ? 0 : -1;

    const hooks = {
      onBite: (c, dmg) => this.handleBite(c, dmg),
      onDive: (c) => this.handleDive(c),
      onAggro: (c) => {
        if (this.mode === 'playing') this.sound.play('hiss', { vol: 0.4, rate: rand(1.04, 1.18), minGap: 180 });
      },
      onWindup: (c) => {
        if (this.mode === 'playing') this.sound.play('hiss', { vol: 0.92, rate: rand(0.9, 1.02), minGap: 0 });
      },
      onSnap: (c) => {
        if (this.mode === 'playing') this.sound.play('snap', { vol: 0.95, minGap: 0 });
      },
      onLungeMiss: (c) => this.handleLungeMiss(c),
    };

    for (let i = 0; i < count; i++) {
      const p = points[i];
      const isBoss = i === bossIndex;
      const hp = isBoss ? baseHp + 3 : baseHp;
      const name = isBoss ? 'Гена Геннадьевич' : names[i % names.length];
      const yaw = Math.atan2(ARENA.playerStart.x - p.x, ARENA.playerStart.z - p.z) + rand(-0.25, 0.25);

      const croc = new Crocodile(this.scene, {
        id: i,
        name,
        isBoss,
        hp,
        x: p.x,
        z: p.z,
        yaw,
        color: isBoss ? 0x4b652f : CROC_PALETTE[i % CROC_PALETTE.length],
        chaseSpeed: 2.05 + n * 0.09,
        fleeSpeed: 4.5 + n * 0.08,
        turnSpeed: 1.8 + n * 0.035,
        windupTime: Math.max(0.68, 1.04 - (n - 1) * 0.035),
        recoverTime: Math.max(0.78, 1.08 - (n - 1) * 0.03),
        lungeDur: 0.3,
        lungeSpeed: 12.1 + n * 0.16,
        biteDamage: Math.min(46, 30 + (n - 1) * 1.6),
        aggroRadius: Math.min(10.5, 8.2 + (n - 1) * 0.25),
        openMouth: i === 1 || isBoss ? false : i === 0 ? true : undefined,
        hooks,
      });

      this.crocs.push(croc);
      this.createCrocLabel(croc);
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

    const statusEl = document.createElement('div');
    statusEl.className = 'croc-label__status';

    el.append(nameEl, pipsEl, statusEl);
    this.dom.crocLabels.appendChild(el);

    croc.labelEl = el;
    croc.labelPips = pips;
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

  toggleMute() {
    const muted = this.sound.toggleMute();
    this.dom.muteBtn.textContent = muted ? 'ЗВУК: ВЫКЛ' : 'ЗВУК: ВКЛ';
    this.dom.muteBtn.classList.toggle('is-muted', muted);
  }

  bindUI() {
    const d = this.dom;

    d.btnStart.addEventListener('click', () => {
      this.sound.unlock();
      this.startNewGame();
    });
    d.btnResume.addEventListener('click', () => this.resume());
    d.btnPauseRestart.addEventListener('click', () => {
      this.sound.unlock();
      this.startNewGame();
    });
    d.btnPauseMenu.addEventListener('click', () => this.toMenu());
    d.btnNext.addEventListener('click', () => this.nextShift());
    d.btnRetry.addEventListener('click', () => {
      this.sound.unlock();
      this.startNewGame();
    });
    d.btnMenu.addEventListener('click', () => this.toMenu());
    d.btnGoMenu.addEventListener('click', () => this.toMenu());
    d.muteBtn.addEventListener('click', () => {
      this.sound.unlock();
      this.toggleMute();
    });

    document.addEventListener('pointerlockchange', () => {
      if (this.isLocked()) {
        this.everLocked = true;
        this.lockAcquiredAt = performance.now();
        d.lockHint.classList.add('hidden');
      } else if (
        this.mode === 'playing' &&
        this.everLocked &&
        performance.now() - this.lockAcquiredAt > 350
      ) {
        // Короткий сбой захвата мыши (встроенный предпросмотр, iframe) не должен ставить игру на паузу
        this.pause();
      }
    });
    document.addEventListener('pointerlockerror', () => {
      /* просто играем без захвата мыши */
    });

    document.addEventListener('mousemove', (e) => {
      if (this.mode !== 'playing') return;
      const mx = e.movementX || 0;
      const my = e.movementY || 0;
      if (mx === 0 && my === 0) return;
      if (!this.isLocked() && e.target && e.target.closest && e.target.closest('button')) return;
      const p = this.player;
      p.yaw -= mx * 0.0022;
      p.pitch = clamp(p.pitch - my * 0.0021, -1.15, 0.9);
      this.swayX = clamp(this.swayX + mx, -45, 45);
      this.swayY = clamp(this.swayY + my, -45, 45);
    });

    document.addEventListener('mousedown', (e) => {
      if (this.mode !== 'playing') return;
      if (e.target && e.target.closest && e.target.closest('button')) return;
      if (e.button === 0) {
        e.preventDefault();
        this.attackHeld = true;
        if (!this.isLocked()) this.lockPointer();
      } else if (e.button === 2) {
        e.preventDefault();
        this.sandHeld = true;
      }
    });

    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.attackHeld = false;
      if (e.button === 2) this.sandHeld = false;
    });

    document.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('keydown', (e) => {
      const code = e.code;
      const keyMap = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'w', ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd' };
      if (keyMap[code]) {
        if (this.mode === 'playing') {
          e.preventDefault();
          this.keys[keyMap[code]] = true;
        }
        return;
      }
      if (e.repeat) return;

      if (code === 'Space') {
        if (this.mode === 'playing') {
          e.preventDefault();
          this.attemptDodge();
        }
        return;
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

      if (code === 'Enter' || code === 'NumpadEnter') {
        if (this.mode === 'title') {
          e.preventDefault();
          this.sound.unlock();
          this.startNewGame();
        } else if (this.mode === 'result') {
          e.preventDefault();
          this.nextShift();
        } else if (this.mode === 'gameover') {
          e.preventDefault();
          this.sound.unlock();
          this.startNewGame();
        } else if (this.mode === 'paused') {
          e.preventDefault();
          this.resume();
        }
        return;
      }

      if (code === 'KeyM') this.toggleMute();
    });

    document.addEventListener('keyup', (e) => {
      const keyMap = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'w', ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd' };
      if (keyMap[e.code]) this.keys[keyMap[e.code]] = false;
    });

    window.addEventListener('blur', () => {
      clearKeys(this.keys);
      this.attackHeld = false;
      this.sandHeld = false;
    });
  }

  // ============================================================
  //  УПРАВЛЕНИЕ СОСТОЯНИЯМИ
  // ============================================================

  startNewGame() {
    this.run = { bonks: 0, crits: 0, sandHits: 0, sent: 0, hitsTaken: 0, bestCombo: 0, time: 0, shifts: 0 };
    this.score = 0;
    this.runBest = false;
    this.startShift(1);
  }

  startShift(n) {
    this.shift = n;
    this.mode = 'playing';
    this.attackHeld = false;
    this.sandHeld = false;
    clearKeys(this.keys);
    this.swingT = -1;
    this.swingHitDone = true;
    this.swayX = 0;
    this.swayY = 0;
    this.trauma = 0;
    this.hitStop = 0;
    this.fovPunch = 0;
    this.hurtFlash = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.projectiles = [];
    this.endPending = false;
    this.endDelay = 0;
    this.deathT = 0;
    this.pendingGameoverSound = -1;

    this.player = this.makePlayer();
    this.shiftStartScore = this.score;
    this.stats = { time: 0, bonks: 0, crits: 0, sandHits: 0, sent: 0, hitsTaken: 0, maxCombo: 0, bonus: 0, score: 0 };

    this.populateShift(n, false);

    this.fx.reset();
    this.viewmodel.reset();
    this.viewmodel.setVisible(true);

    this.dom.crocLabels.classList.remove('hidden');
    this.dom.damageFlash.style.opacity = '0';
    this.dom.lowHealth.style.opacity = '0';
    this.dom.deathShade.style.opacity = '0';
    this.dom.popups.replaceChildren();

    this.showScreen(null);
    this.setHudVisible(true);
    this.dom.tutorial?.classList.toggle('hidden', n !== 1);
    this.sound.setDuck(1);

    this.camera.fov = ARENA.baseFov;
    this.camera.updateProjectionMatrix();

    this._hudCache = {};
    this.updateHUD(true);
    this.announce(
      `СМЕНА ${String(n).padStart(2, '0')}`,
      `${SHIFT_NAMES[(n - 1) % SHIFT_NAMES.length]} · на суше ${this.crocs.length} крокодилов`,
    );

    this.lockPointer();
  }

  nextShift() {
    this.sound.unlock();
    this.startShift(this.shift + 1);
  }

  pause() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.attackHeld = false;
    this.sandHeld = false;
    clearKeys(this.keys);
    this.showScreen('pause');
    this.exitPointerLock();
    this.sound.setDuck(0.35);
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.sound.unlock();
    this.mode = 'playing';
    this.showScreen(null);
    this.sound.setDuck(1);
    this.lockPointer();
  }

  toMenu() {
    if (this._announceTimer) {
      clearTimeout(this._announceTimer);
      this._announceTimer = 0;
    }
    this.mode = 'title';
    this.attackHeld = false;
    this.sandHeld = false;
    clearKeys(this.keys);
    this.exitPointerLock();
    this.sound.setDuck(1);
    this.showScreen('title');
    this.setHudVisible(false);
    this.hideLabels();
    this.dom.crocLabels.classList.add('hidden');
    this.viewmodel.setVisible(false);
    this.fx.reset();
    this.dom.announcer.classList.remove('show');
    this.hideTutorial();
    this.dom.damageFlash.style.opacity = '0';
    this.dom.lowHealth.style.opacity = '0';
    this.dom.deathShade.style.opacity = '0';
    this.camera.fov = ARENA.titleFov;
    this.camera.updateProjectionMatrix();
    this.player = this.makePlayer();
    this.populateShift(1, true);
    this.updateBestUI();
    this.updateTitleCamera(0);
  }

  commitShiftStats(completed) {
    this.run.bonks += this.stats.bonks;
    this.run.crits += this.stats.crits;
    this.run.sandHits += this.stats.sandHits;
    this.run.sent += this.stats.sent;
    this.run.hitsTaken += this.stats.hitsTaken;
    this.run.bestCombo = Math.max(this.run.bestCombo, this.stats.maxCombo);
    this.run.time += this.stats.time;
    if (completed) this.run.shifts += 1;
  }

  finishShift() {
    if (this.mode !== 'playing') return;
    this.mode = 'result';
    this.attackHeld = false;
    this.sandHeld = false;
    clearKeys(this.keys);
    this.exitPointerLock();
    this.viewmodel.setVisible(false);
    this.dom.crocLabels.classList.add('hidden');
    this.setHudVisible(false);
    this.hideTutorial();

    const bonus = Math.round(this.player.hp) * 10;
    this.score += bonus;
    this.stats.bonus = bonus;
    this.stats.score = this.score - this.shiftStartScore;
    this.commitShiftStats(true);
    this.runBest = this.recordBest();

    this.sound.setDuck(0.5);
    this.sound.play('win', { vol: 0.85, minGap: 0 });

    const d = this.dom;
    d.resTime.textContent = formatTime(this.stats.time);
    d.resScore.textContent = formatScore(this.stats.score);
    d.resBonks.textContent = formatScore(this.stats.bonks);
    d.resSand.textContent = formatScore(this.stats.sandHits);
    d.resCombo.textContent = `×${Math.max(1, this.stats.maxCombo)}`;
    d.resBonus.textContent = `+${formatScore(bonus)}`;
    d.resTotal.textContent = formatScore(this.score);
    d.resStamp.textContent = this.runBest ? 'НОВЫЙ РЕКОРД!' : 'ПРЕМИЯ НАЧИСЛЕНА';
    d.resStamp.classList.toggle('is-record', this.runBest);

    let lead;
    if (this.stats.hitsTaken === 0) {
      lead = this.stats.crits > 0 ? 'Ни одного укуса! Чистая работа по открытой пасти — профсоюз в восторге.' : 'Ни одного укуса! Профсоюз в восторге, крокодилы в бассейне.';
    } else if (this.stats.crits >= 2) {
      lead = 'Криты по пасти решают: крокодилы плывут и не спорят.';
    } else if (this.stats.sandHits > 0 && this.stats.bonks > 0) {
      lead = 'Лопата и песок сработали как часы. Крокодилы плывут и не спорят.';
    } else if (this.stats.sandHits === 0) {
      lead = 'Лопата сделала всю грязную работу. Песок обиделся.';
    } else {
      lead = 'Только песок и дипломатия. Крокодилы уважают.';
    }
    if (this.stats.hitsTaken > 0 && this.stats.hitsTaken < 2) lead += ' Пара синяков — производственная травма.';
    d.resLead.textContent = lead;

    d.resBadge.classList.toggle('hidden', this.shift < 5);
    d.btnNext.innerHTML = `СМЕНА ${String(this.shift + 1).padStart(2, '0')} → <span class="btn__key">Enter</span>`;

    this.showScreen('result');
  }

  startDeath() {
    if (this.mode !== 'playing') return;
    this.mode = 'dying';
    this.player.dead = true;
    this.player.hp = 0;
    this.attackHeld = false;
    this.sandHeld = false;
    clearKeys(this.keys);
    this.deathT = 0;
    this.deathRollSign = Math.random() < 0.5 ? 1 : -1;
    this.pendingGameoverSound = 0.42;

    this.exitPointerLock();
    this.viewmodel.setVisible(false);
    this.setHudVisible(false);
    this.dom.crocLabels.classList.add('hidden');
    this.dom.deathShade.classList.remove('hidden');

    this.hideTutorial();
    this.commitShiftStats(false);
    this.runBest = this.recordBest();
    this.sound.setDuck(0.4);
    this.sound.play('hurt', { vol: 1, rate: 0.82, minGap: 0 });
  }

  showGameOver() {
    this.mode = 'gameover';
    this.showScreen('gameover');
    this.setHudVisible(false);
    this.dom.crocLabels.classList.add('hidden');
    this.dom.lowHealth.style.opacity = '0';

    const d = this.dom;
    d.goSub.textContent = `Смена ${this.shift} · «${SHIFT_NAMES[(this.shift - 1) % SHIFT_NAMES.length]}». Профсоюз уже подыскивает нового стажёра — лопата переходит по наследству.`;
    d.goShift.textContent = String(this.shift);
    d.goScore.textContent = formatScore(this.score);
    d.goBonks.textContent = formatScore(this.run.bonks);
    d.goSand.textContent = formatScore(this.run.sandHits);
    d.goSent.textContent = formatScore(this.run.sent);
    d.goCombo.textContent = `×${Math.max(1, this.run.bestCombo)}`;
  }

  // ============================================================
  //  БОЙ: ЛОПАТА И ПЕСОК
  // ============================================================

  hideTutorial() {
    if (this.dom.tutorial) this.dom.tutorial.classList.add('hidden');
  }

  punchScore() {
    const box = this.dom.hudScore.parentElement;
    if (!box) return;
    box.classList.remove('is-bump');
    void box.offsetWidth;
    box.classList.add('is-bump');
  }

  registerCombo() {
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
    this.comboTimer = 3.0;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo);
    return Math.min(this.combo, 9);
  }

  startSwing() {
    this.swingT = 0;
    this.swingHitDone = false;
    this.viewmodel.startSwing();
    this.sound.play('swing', { vol: 0.55, minGap: 0 });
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

      this.getAimPoint(c, mode, _v1);
      const dx = _v1.x - p.x;
      const dz = _v1.z - p.z;
      const dh = Math.max(0.05, Math.hypot(dx, dz));
      if (dh > spec.range + (mode === 'shovel' ? 0.7 : 1.8)) continue;

      const yawTo = Math.atan2(-dx, -dz);
      const dYaw = Math.abs(wrapAngle(yawTo - p.yaw));
      const pitchTo = Math.atan2(_v1.y - EYE, dh);
      const dPitch = Math.abs(pitchTo - p.pitch);
      if (dYaw > spec.yawTol || dPitch > spec.pitchTol) continue;

      const score = (dYaw / spec.yawTol) ** 2 + (dPitch / spec.pitchTol) ** 2 + dh * (mode === 'sand' ? 0.004 : 0.018);
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  popup(worldPos, main, type, sub = '') {
    this.fx.popup(worldPos, main, type, sub);
  }

  alertNearby(except, radius, chance) {
    const finalChance = chance + Math.min(0.15, this.shift * 0.015);
    for (const c of this.crocs) {
      if (c === except || c.state !== 'idle' || !c.isTargetable()) continue;
      if (Math.hypot(c.x - except.x, c.z - except.z) > radius) continue;
      if (Math.random() < finalChance) c.alert();
    }
  }

  resolveBonk() {
    if (this.mode !== 'playing') return;
    const target = this.getAimedCroc('shovel');
    if (!target) return;

    let dirX = target.x - this.player.x;
    let dirZ = target.z - this.player.z;
    const dl = Math.hypot(dirX, dirZ) || 1;
    dirX /= dl;
    dirZ /= dl;

    // Критическое окно: замах или промах с открытой пастью
    const crit = target.isVulnerable();
    const result = target.takeShovelHit(dirX, dirZ, { crit, dmg: crit ? SHOVEL.critDamage : 1 });
    const impact = target.getImpactWorld(new THREE.Vector3());

    const mult = this.registerCombo();
    const pts = (crit ? SHOVEL.critScore : SHOVEL.score) * mult;
    this.score += pts;
    this.stats.bonks += 1;
    if (crit) {
      this.stats.crits += 1;
      this.hideTutorial();
    }

    if (crit) this.fx.critBurst(impact, this.camera.position);
    else this.fx.bonkBurst(impact, this.camera.position);
    this.fx.ring(impact, crit ? 0xfff3b0 : 0xffe066, crit ? 1.65 : 1.1, crit ? 0.3 : 0.24);
    this.fx.sandPuff(new THREE.Vector3(target.x, 0.07, target.z), crit ? 10 : 5);

    let sub = `+${formatScore(pts)}${mult > 1 ? `  ×${mult}` : ''}`;
    if (crit) sub += '  КРИТ ×2';
    if (result.fled && target.isBoss) sub += '  БОСС УХОДИТ!';
    this.popup(impact, pick(crit ? CRIT_WORDS : BONK_WORDS), crit ? 'crit' : 'bonk', sub);

    this.viewmodel.onHit(crit);
    // Двойной слой: звонкий хлоп и низкий «бум» для веса
    this.sound.play('bonk', { vol: crit ? 1.0 : 0.95, rate: crit ? 0.86 : undefined, minGap: 0 });
    this.sound.play('bonk', { vol: crit ? 0.5 : 0.32, rate: crit ? 0.6 : 0.68, variant: 1, minGap: 0 });
    this.trauma = Math.min(1, this.trauma + (crit ? 0.62 : 0.46));
    this.fovPunch += crit ? 8.5 : 5.5;
    this.hitStop = Math.max(this.hitStop, crit ? 0.105 : 0.075);
    this.punchScore();

    if (crit) {
      this.sound.play('grunt', { vol: 1.0, rate: rand(1.08, 1.22), minGap: 0 });
    } else if (result.fled) {
      this.sound.play('grunt', { vol: 0.9, rate: rand(0.92, 1.04), minGap: 0 });
    } else if (result.hpLeft === 1) {
      this.sound.play('grunt', { vol: 0.42, rate: rand(1.08, 1.2), minGap: 0 });
    }

    if (result.fled) {
      this.alertNearby(target, crit ? 9 : 7.5, crit ? 0.45 : 0.36);
    } else if (crit) {
      this.alertNearby(target, 8, 0.32);
    }
  }

  throwSand() {
    if (this.mode !== 'playing') return;
    const p = this.player;
    if (p.sandCooldown > 0) return;

    p.sandCooldown = SAND.cooldown;
    this.viewmodel.startSand();
    this.sound.play('sandThrow', { vol: 0.85, minGap: 0 });

    const cp = Math.cos(p.pitch);
    const sp = Math.sin(p.pitch);
    const sy = Math.sin(p.yaw);
    const cy = Math.cos(p.yaw);
    const dirX = -sy * cp;
    const dirY = sp;
    const dirZ = -cy * cp;

    // Песок сходит прямо со штыка лопаты
    this.camera.updateMatrixWorld(true);
    const origin = this.viewmodel.getSandOrigin(new THREE.Vector3());
    this.fx.sandPuff(origin, 5);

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

    this.fx.sandStream(origin, end, SAND.travel, 46);
    this.projectiles.push({ t: SAND.travel, croc, point: end.clone(), aimedAtMouth });
    this.fovPunch += 1.2;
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
        this.fx.sandBurst(pr.point, { count: 11, power: 2.4 });
        continue;
      }

      if (c.isMouthOpen()) {
        this.resolveSandInMouth(c);
      } else {
        this.resolveSandMiss(c);
      }
    }
    this.projectiles = remaining;
  }

  resolveSandInMouth(c) {
    const mouth = c.getMouthWorld(new THREE.Vector3());
    c.sandInMouth();
    this.hideTutorial();

    const mult = this.registerCombo();
    const pts = SAND.score * mult;
    this.score += pts;
    this.stats.sandHits += 1;
    this.punchScore();

    this.fx.sandBurst(mouth, { count: 30, power: 4.4 });
    this.fx.ring(mouth, 0xffd166, 1.35, 0.28);

    let sub = `+${formatScore(pts)}${mult > 1 ? `  ×${mult}` : ''}`;
    if (c.isBoss) sub += '  БОСС ПОВЕРЖЕН ПЕСКОМ!';
    this.popup(mouth, pick(SAND_WORDS), 'sand', sub);

    this.sound.play('sandHit', { vol: 1.0, minGap: 0 });
    this.trauma = Math.min(1, this.trauma + 0.3);
    this.fovPunch += 3.2;
    this.hitStop = Math.max(this.hitStop, 0.06);
    this.alertNearby(c, 8, 0.3);
  }

  resolveSandMiss(c) {
    const face = c.getFaceWorld(new THREE.Vector3());
    let dirX = c.x - this.player.x;
    let dirZ = c.z - this.player.z;
    const dl = Math.hypot(dirX, dirZ) || 1;
    dirX /= dl;
    dirZ /= dl;
    const stunned = c.sandFace(dirX, dirZ);

    this.fx.sandBurst(face, { count: 16, power: 3.1 });
    this.fx.ring(face, 0xffffff, 0.75, 0.18);
    this.popup(face, pick(MISS_WORDS), 'miss', stunned ? 'нужна открытая пасть' : '');
    this.trauma = Math.min(1, this.trauma + 0.07);
    this.sound.play('sandThrow', { vol: 0.55, rate: 1.25, minGap: 0 });
  }

  handleDive(croc) {
    if (this.mode !== 'playing') return;
    const landing = new THREE.Vector3(croc.x, 0.08, croc.z);
    this.fx.splash(landing, 58);
    const ringPos = new THREE.Vector3(croc.x, 0.4, croc.z);
    this.fx.ring(ringPos, 0xbffcf4, 2.2, 0.42);
    this.sound.play('splash', { vol: 0.9, minGap: 60 });
    this.trauma = Math.min(1, this.trauma + 0.26);
    this.punchScore();

    const pts = 250;
    this.score += pts;
    this.stats.sent += 1;
    this.popup(new THREE.Vector3(croc.x, 1.25, croc.z), pick(WATER_WORDS), 'water', `+${pts}  в бассейн`);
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
    this.popup(this.frontPopupPos(2.2), pick(DODGE_WORDS), 'dodge', 'ПРОЗЕВАЛ — БЕЙ!');
    this.sound.play('dodge', { vol: 0.35, rate: 1.08, minGap: 120 });
  }

  handleBite(croc, damage) {
    if (this.mode !== 'playing') return;
    const p = this.player;
    const mouth = croc.getMouthWorld(new THREE.Vector3());

    if (p.invuln > 0) {
      this.fx.ring(mouth, 0x9cecff, 1.0, 0.2);
      this.popup(this.frontPopupPos(2.2), pick(DODGE_WORDS), 'dodge', '');
      this.trauma = Math.min(1, this.trauma + 0.08);
      return;
    }

    p.hp = Math.max(0, p.hp - damage);
    p.invuln = 0.95;
    this.hurtFlash = 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.stats.hitsTaken += 1;

    this.viewmodel.onHurt();
    this.trauma = Math.min(1, this.trauma + 0.85);
    this.fovPunch += 7;
    this.hitStop = Math.max(this.hitStop, 0.095);

    this.fx.ring(mouth, 0xff4b3b, 1.2, 0.26);
    this.fx.sandBurst(mouth, { count: 12, power: 3.6 });
    this.popup(this.frontPopupPos(2.2), 'КУСЬ!', 'hurt', `−${damage} здоровья`);
    this.sound.play('hurt', { vol: 1, minGap: 0 });

    let dx = p.x - croc.x;
    let dz = p.z - croc.z;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl;
    dz /= dl;
    p.x += dx * 1.25;
    p.z += dz * 1.25;
    p.vx = dx * 3;
    p.vz = dz * 3;
    p.dodgeT = 0;
    p.bobPhase += 1.2;
    this.clampPlayer();

    if (p.hp <= 0) this.startDeath();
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

  attemptDodge() {
    if (this.mode !== 'playing') return;
    const p = this.player;
    if (p.dodgeCooldown > 0 || p.dodgeT > 0) return;

    const ix = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
    const iz = (this.keys.w ? 1 : 0) - (this.keys.s ? 1 : 0);
    const sy = Math.sin(p.yaw);
    const cy = Math.cos(p.yaw);
    let dx = -sy * iz + cy * ix;
    let dz = -cy * iz - sy * ix;
    let len = Math.hypot(dx, dz);
    if (len < 0.01) {
      dx = sy;
      dz = cy;
      len = 1;
    }
    dx /= len;
    dz /= len;

    p.dodgeDirX = dx;
    p.dodgeDirZ = dz;
    p.dodgeT = DODGE.duration;
    p.dodgeCooldown = DODGE.cooldown;
    p.invuln = Math.max(p.invuln, DODGE.iframes);
    p.vx = 0;
    p.vz = 0;

    this.sound.play('dodge', { vol: 0.6, minGap: 0 });
    this.fovPunch += 7;
    this.fx.sandPuff(new THREE.Vector3(p.x, 0.07, p.z), 7);
    this.viewmodel.onDodge();
  }

  updatePlayer(dt) {
    const p = this.player;

    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.dodgeCooldown > 0) p.dodgeCooldown = Math.max(0, p.dodgeCooldown - dt);
    if (p.sandCooldown > 0) p.sandCooldown = Math.max(0, p.sandCooldown - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    const ix = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
    const iz = (this.keys.w ? 1 : 0) - (this.keys.s ? 1 : 0);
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

    if (p.dodgeT > 0) {
      p.dodgeT -= dt;
      const k = clamp(p.dodgeT / DODGE.duration, 0, 1);
      const speed = DODGE.speed * (0.5 + 0.5 * k);
      p.x += p.dodgeDirX * speed * dt;
      p.z += p.dodgeDirZ * speed * dt;
      if (p.dodgeT <= 0) {
        p.dodgeT = 0;
        p.vx = dirX * 4.0;
        p.vz = dirZ * 4.0;
      }
    } else {
      const accel = 1 - Math.exp(-13 * dt);
      p.vx += (dirX * 4.6 - p.vx) * accel;
      p.vz += (dirZ * 4.6 - p.vz) * accel;
      if (Math.abs(p.vx) < 0.008) p.vx = 0;
      if (Math.abs(p.vz) < 0.008) p.vz = 0;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
    }

    this.clampPlayer();

    const moved = Math.hypot(p.x - prevX, p.z - prevZ);
    if (moved > 0.0001) {
      p.bobPhase += moved * 2.15;
      p.stepAcc += moved;
      if (p.stepAcc > 0.58 && p.dodgeT <= 0) {
        p.stepAcc = 0;
        this.fx.sandPuff(new THREE.Vector3(p.x + rand(-0.15, 0.15), 0.06, p.z + rand(-0.15, 0.15)), 2);
      }
    }
    const curSpeed = dt > 0 ? moved / dt : 0;
    p.speedFactor += (clamp(curSpeed / 4.6, 0, 1) - p.speedFactor) * (1 - Math.exp(-dt * 10));

    // Замах и удар
    if (this.attackHeld && this.swingT < 0) this.startSwing();
    if (this.swingT >= 0) {
      this.swingT += dt;
      if (!this.swingHitDone && this.swingT >= SHOVEL.hitTime) {
        this.swingHitDone = true;
        this.resolveBonk();
      }
      if (this.swingT >= SHOVEL.duration) this.swingT = -1;
    }

    // Бросок песка
    if (this.sandHeld && p.sandCooldown <= 0) this.throwSand();
  }

  updateCrocs(dt, playerActive) {
    if (dt <= 0) return;
    const ctx = { playerPos: this.player, playerActive };
    for (const c of this.crocs) c.update(dt, ctx);
  }

  separatePlayerFromCrocs() {
    const p = this.player;
    for (const c of this.crocs) {
      if (c.inPool || c.state === 'dive') continue;
      let dx = p.x - c.x;
      let dz = p.z - c.z;
      let d = Math.hypot(dx, dz);
      const minD = 0.95 * (c.worldScale / 0.8) + 0.16;
      if (d < minD) {
        if (d < 0.001) {
          dx = 1;
          dz = 0;
          d = 1;
        }
        p.x = c.x + (dx / d) * minD;
        p.z = c.z + (dz / d) * minD;
      }
    }
    this.clampPlayer();
  }

  separateCrocs() {
    for (let i = 0; i < this.crocs.length; i++) {
      const a = this.crocs[i];
      if (a.inPool || a.state === 'flee' || a.state === 'swim' || a.state === 'dive') continue;
      for (let j = i + 1; j < this.crocs.length; j++) {
        const b = this.crocs[j];
        if (b.inPool || b.state === 'flee' || b.state === 'swim' || b.state === 'dive') continue;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let d = Math.hypot(dx, dz);
        const minD = 2.35 * ((a.worldScale + b.worldScale) / (2 * 0.8));
        if (d < minD) {
          if (d < 0.001) {
            dx = rand(-1, 1);
            dz = rand(-1, 1);
            d = Math.hypot(dx, dz) || 1;
          }
          const push = (minD - d) * 0.5;
          dx /= d;
          dz /= d;
          a.x -= dx * push;
          a.z -= dz * push;
          b.x += dx * push;
          b.z += dz * push;
        }
      }
    }
    for (const c of this.crocs) {
      if (c.inPool || c.state === 'swim' || c.state === 'dive') continue;
      c.clampLand(c.state === 'flee');
    }
  }

  updateCamera(realDt, time, dying = false) {
    const p = this.player;
    const cam = this.camera;
    cam.fov = ARENA.baseFov + this.fovPunch;
    cam.updateProjectionMatrix();

    let eye = EYE + Math.sin(p.bobPhase * 2) * 0.032 * p.speedFactor;
    let roll = Math.cos(p.bobPhase) * 0.006 * p.speedFactor;
    let yaw = p.yaw;
    let pitch = p.pitch;

    if (dying) {
      const k = easeInOut(clamp(this.deathT / 0.85, 0, 1));
      eye = lerp(EYE, 0.36, k);
      roll += k * 1.12 * this.deathRollSign;
      pitch = lerp(p.pitch, -0.22, k);
      yaw += Math.sin(k * 3.0) * 0.05 * (1 - k);
    }

    const s = this.trauma * this.trauma;
    const sx = (Math.sin(time * 83.0) * 0.055 + Math.sin(time * 47.3 + 1.7) * 0.03) * s;
    const sy = (Math.sin(time * 71.0 + 0.9) * 0.05 + Math.sin(time * 39.1) * 0.022) * s;

    cam.position.set(p.x + sx, eye + sy, p.z);
    cam.rotation.order = 'YXZ';
    cam.rotation.y = yaw + Math.sin(time * 67.0 + 2.0) * 0.02 * s;
    cam.rotation.x = pitch + Math.sin(time * 73.0 + 1.1) * 0.02 * s;
    cam.rotation.z = roll + Math.sin(time * 59.0 + 0.4) * 0.045 * s;
  }

  updateTitleCamera(time) {
    const t = time * 0.06;
    const x = 6.8 + Math.sin(t) * 0.9;
    const z = 11.6 + Math.cos(t * 0.8) * 0.35;
    const y = 2.9 + Math.sin(t * 0.6) * 0.15;
    this.camera.position.set(x, y, z);
    this.camera.lookAt(-0.6 + Math.sin(t * 0.5) * 0.35, 1.15, -5.2);
  }

  updateTitle(dt) {
    const far = { x: 0, z: 90 };
    for (const c of this.crocs) c.update(dt, { playerPos: far, playerActive: false });
  }

  // ============================================================
  //  ИНТЕРФЕЙС
  // ============================================================

  announce(title, sub, variant = '') {
    const d = this.dom;
    d.announcerTitle.textContent = title;
    d.announcerSub.textContent = sub || '';
    d.announcerSub.style.display = sub ? 'inline-block' : 'none';
    d.announcer.className = `announcer${variant === 'danger' ? ' announcer--danger' : ''}`;
    void d.announcer.offsetWidth;
    d.announcer.classList.add('show');
    if (this._announceTimer) clearTimeout(this._announceTimer);
    this._announceTimer = setTimeout(() => {
      d.announcer.classList.remove('show');
      this._announceTimer = 0;
    }, 2750);
  }

  landCount() {
    let n = 0;
    for (const c of this.crocs) if (!c.inPool) n += 1;
    return n;
  }

  updateAimUI() {
    const shovelT = this.getAimedCroc('shovel');
    const sandT = this.getAimedCroc('sand');
    const sandReady = this.player.sandCooldown <= 0;

    let state = 'idle';
    let hint = '';
    if (sandT && sandT.isMouthOpen()) {
      if (shovelT === sandT && sandT.isVulnerable()) {
        state = sandReady ? 'crit' : 'crit-wait';
        hint = sandReady ? 'ЛКМ — КРИТ-БОНК!  ПКМ — ПЕСОК!' : 'ЛКМ — КРИТ-БОНК В ПАСТЬ!';
      } else {
        state = sandReady ? 'mouth' : 'mouth-wait';
        hint = sandReady ? 'ПКМ — ПЕСОК С ЛОПАТЫ В ПАСТЬ!' : 'ПАСТЬ ОТКРЫТА · ПЕСОК ОСТЫВАЕТ';
      }
    } else if (shovelT) {
      state = 'hit';
      hint = this.swingT < 0 ? 'ЛКМ — ХЛОБЫСЬ!' : '';
    }

    if (this.dom.crosshair.dataset.state !== state) this.dom.crosshair.dataset.state = state;
    if (this.dom.aimHint.textContent !== hint) this.dom.aimHint.textContent = hint;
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

    set('shift', this.shift, (v) => {
      d.hudShift.textContent = `СМЕНА ${String(v).padStart(2, '0')}`;
      d.hudShiftName.textContent = SHIFT_NAMES[(v - 1) % SHIFT_NAMES.length];
    });
    set('score', this.score, (v) => {
      d.hudScore.textContent = formatScore(v);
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

    const remaining = this.landCount();
    const total = this.crocs.length;
    const prog = total ? Math.round(((total - remaining) / total) * 100) : 0;
    set('remaining', remaining, (v) => {
      d.hudRemaining.textContent = String(v);
    });
    set('total', total, (v) => {
      d.hudTotal.textContent = `/ ${v}`;
    });
    set('prog', prog, (v) => {
      d.hudProgressFill.style.width = `${v}%`;
    });

    set('hp', Math.ceil(p.hp), (v) => {
      d.hpFill.style.width = `${clamp(v, 0, 100)}%`;
      d.hpValue.textContent = String(v);
      d.hpPanel.classList.toggle('is-low', v <= 30 && v > 0);
    });

    const dodgeFrac = 1 - clamp(p.dodgeCooldown / DODGE.cooldown, 0, 1);
    const dodgeReady = p.dodgeCooldown <= 0;
    d.dodgeFill.style.width = `${Math.round(dodgeFrac * 100)}%`;
    set('dodgeText', dodgeReady ? 'ГОТОВ' : `${p.dodgeCooldown.toFixed(1)}с`, (v) => {
      d.dodgeValue.textContent = v;
    });
    set('dodgeReady', dodgeReady, (v) => {
      d.dodgePanel.classList.toggle('is-ready', v);
    });

    const sandFrac = 1 - clamp(p.sandCooldown / SAND.cooldown, 0, 1);
    const sandReady = p.sandCooldown <= 0;
    d.sandFill.style.width = `${Math.round(sandFrac * 100)}%`;
    set('sandText', sandReady ? 'ГОТОВ' : `${p.sandCooldown.toFixed(1)}с`, (v) => {
      d.sandValue.textContent = v;
    });
    set('sandReady', sandReady, (v) => {
      d.sandPanel.classList.toggle('is-ready', v);
    });

    d.lockHint.classList.toggle('hidden', this.mode !== 'playing' || this.isLocked());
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

      const open = c.isMouthOpen();
      let cls = 'croc-label';
      let status = '';
      if (c.isBoss) cls += ' is-boss';
      if (c.state === 'windup') {
        cls += ' is-danger';
        status = 'КУСЬ ЧЕРЕЗ МГНОВЕНИЕ';
      } else if (c.state === 'lunge') {
        cls += ' is-danger';
        status = 'КУСЬ!';
      } else if (c.state === 'recover') {
        cls += ' is-window';
        status = 'ПРОЗЕВАЛ — БЕЙ!';
      } else if (c.state === 'chase') {
        cls += ' is-chase';
        status = 'ЗЛИТСЯ';
      } else if (c.state === 'stunned') {
        cls += ' is-stunned';
        status = c.stunOpen && c.mouthOpen > 0.3 ? 'В АУТЕ · ПАСТЬ ОТКРЫТА' : 'В АУТЕ';
      } else if (c.state === 'flee') {
        cls += ' is-flee';
        status = 'УХОДИТ В ВОДУ';
      } else if (open) {
        cls += ' is-basking';
        status = 'ПАСТЬ ОТКРЫТА';
      }

      const sig = `${cls}|${status}|${c.hp}`;
      if (c.labelSig !== sig) {
        c.labelSig = sig;
        el.className = cls;
        c.labelStatus.textContent = status;
        for (let i = 0; i < c.labelPips.length; i++) {
          c.labelPips[i].classList.toggle('is-on', i < c.hp);
        }
      }
    }
  }

  updateOverlays() {
    const d = this.dom;
    d.damageFlash.style.opacity = String(clamp(this.hurtFlash * 0.86, 0, 1));
    const low = this.mode === 'playing' && this.player.hp <= 30 && this.player.hp > 0;
    if (low) {
      d.lowHealth.style.opacity = String(0.55 + 0.3 * Math.sin(performance.now() * 0.006));
    } else if (this.mode === 'playing') {
      d.lowHealth.style.opacity = '0';
    }
    if (this.mode === 'dying') {
      d.deathShade.style.opacity = String(clamp(this.deathT * 1.15, 0, 0.85));
    }
  }

  // ============================================================
  //  ГЛАВНЫЙ ЦИКЛ
  // ============================================================

  frame(realDt, time) {
    realDt = Math.min(realDt, 0.05);

    if (this.mode === 'title') {
      this.updateTitle(realDt);
      this.world.update(realDt, time);
      this.fx.update(realDt);
      this.updateTitleCamera(time);
      return;
    }

    if (this.mode === 'paused') {
      this.world.update(realDt, time);
      return;
    }

    if (this.mode === 'result' || this.mode === 'gameover') {
      this.world.update(realDt, time);
      this.fx.update(realDt);
      return;
    }

    if (this.mode === 'dying') {
      this.deathT += realDt;
      if (this.pendingGameoverSound > 0) {
        this.pendingGameoverSound -= realDt;
        if (this.pendingGameoverSound <= 0) {
          this.pendingGameoverSound = -1;
          this.sound.play('gameover', { vol: 0.85, minGap: 0 });
        }
      }
      this.world.update(realDt, time);
      this.fx.update(realDt);
      this.updateCrocs(realDt, false);
      this.updateCamera(realDt, time, true);
      this.camera.updateMatrixWorld(true);
      this.updateOverlays();
      if (this.deathT >= 1.0) this.showGameOver();
      return;
    }

    if (this.mode !== 'playing') return;

    // Визуальные таймеры идут в реальном времени, даже когда удар замораживает мир
    this.trauma = Math.max(0, this.trauma - realDt * 1.75);
    const swayDecay = Math.exp(-realDt * 10);
    this.swayX *= swayDecay;
    this.swayY *= swayDecay;
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - realDt * 2.6);
    this.fovPunch *= Math.exp(-realDt * 9);

    let simDt = realDt;
    if (this.hitStop > 0) {
      this.hitStop -= realDt;
      simDt = 0;
    }

    if (simDt > 0) {
      this.stats.time += simDt;
      this.updatePlayer(simDt);
      if (this.mode !== 'playing') return;

      this.updateCrocs(simDt, true);
      if (this.mode !== 'playing') return;

      this.separatePlayerFromCrocs();
      this.separateCrocs();
      this.updateProjectiles(simDt);
      if (this.mode !== 'playing') return;

      if (!this.endPending && this.landCount() === 0) {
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

    this.world.update(simDt, time);
    this.fx.update(realDt);
    this.updateCamera(realDt, time, false);

    this.viewmodel.update(simDt, {
      speedFactor: this.player.speedFactor,
      bobPhase: this.player.bobPhase,
      swayX: this.swayX,
      swayY: this.swayY,
      sandCooldown: this.player.sandCooldown,
      lowHealth: this.player.hp <= 30 && this.player.hp > 0 ? 1 : 0,
    });

    this.camera.updateMatrixWorld(true);
    this.updateAimUI();
    this.updateLabels();
    this.updateHUD();
    this.updateOverlays();
  }
}
