import * as THREE from 'three';
import './runStudio.css';
import { ARENA, SLOWMO, SHOVEL, SAND, clamp, wrapAngle, isNightWeather, ALL_WEATHERS, NIGHT_WEATHERS, NIGHT, BOSS_RULES, weatherForMode } from './config.js';
import { OP_MIN_DIST } from './friend.js';
import { createRunBot } from './runBot.js';
import { TEXTS } from './texts.js';
import { MIME_CANDIDATES, pickMime } from './clip.js';

const FIXED = 1 / 60;

function clearKeys(keys) {
  if (!keys) return;
  for (const k of Object.keys(keys)) keys[k] = false;
}

function ev(rs, kind, text) {
  if (!rs || !rs.events || rs.events.length >= 320) return;
  rs.events.push({ t: +(rs.t || 0).toFixed(2), kind, text });
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

function aimAt(g, x, z, y = 1.1) {
  const p = g.player;
  const dx = x - p.x;
  const dz = z - p.z;
  p.yaw = Math.atan2(-dx, -dz);
  p.pitch = clamp(Math.atan2(y - ARENA.eyeHeight, Math.hypot(dx, dz) || 0.01), -1.15, 0.9);
}

function aimCore(g, c) {
  // В закрытом прогоне рендера нет, поэтому мировую матрицу крокодила обновляем сами
  if (c.root) c.root.updateMatrixWorld(true);
  c.getCoreWorld(_v);
  aimAt(g, _v.x, _v.z, _v.y);
}

function aimMouth(g, c) {
  if (c.root) c.root.updateMatrixWorld(true);
  c.getMouthWorld(_v);
  aimAt(g, _v.x, _v.z, _v.y);
}

function resetCombat(g) {
  const p = g.player;
  if (!p) return;
  p.vx = 0; p.vz = 0;
  p.hp = p.maxHp;
  p.hitT = -1;
  p.invuln = 0;
  p.dead = false;
  p.speedFactor = 0;
  p.bites = 0;
  p.sandLoaded = false;
  p.sandCooldown = 0;
  p.digT = -1;
  p.poopDigT = -1;
  p.leanT = 0;
  p.pitch = -0.07;
  p.y = 0;
  clearKeys(g.keys);
  if (g.clearQte) g.clearQte();
  g.slowmoT = 0;
  g.slowmoCd = 0;
  g.superZoom = 0;
  g.hitStop = 0;
  g.hitSlow = 0;
  g.counterT = 0;
  g.qteDodgeT = -1;
  g.qteSlideT = -1;
  g.qteSwingT = -1;
  g.qteAimCur = 0;
  g.qteCamK = 0;
  g.qteCamPhaseK = 0;
  if (g.projectiles) g.projectiles.length = 0;
  if (g._qtePending) g._qtePending.length = 0;
  if (g._qteHold) g._qteHold.clear();
  g.attackHeld = false;
  g.pendingThrow = null;
  g.throwT = -1;
  g.swingT = -1;
  g.swingHitDone = true;
  g.trauma = 0;
  g.fovPunch = 0;
  g.hurtFlash = 0;
  g.selfieFlash = 0;
  g.crocGrace = 999;
  g.pooped = false;
  g.viewmodel.setPoopLoaded(false);
  try { g.endSelfiePose?.(false); } catch { /* нет активной позы */ }
  g.selfieActive = null;
  g.selfiePose = null;
}

function clearCroc(g, c) {
  if (!c) return;
  c.state = 'idle';
  c.stateTime = 0;
  c.moving = false;
  c.inPool = false;
  c.y = 0;
  c.sleepy = false;
  c.attackCooldown = 999;
  c.noFlee = true;
  c.mouthOverride = null;
  c.mouthTarget = 0.02;
  c.mouthOpen = 0.02;
  c.biteResolved = false;
  c.biteImmune = false;
  c.flash = 0;
  c.squash = 0;
  c.hitWhip = 0;
  c.hopTime = 0;
  c.hopAmp = 0;
  c.knockX = 0;
  c.knockZ = 0;
  c.rageT = 0;
  c.defeated = false;
  c.stunOpen = false;
  c.stinkTime = 0;
  c.stunTime = 0;
  c.hp = c.maxHp;
  c.selfieDone = false;
  c.photoPacified = false;
  c.poopT = 0;
  try { c._showPoop?.(false); } catch { /* нет метода */ }
  if (c.alertRing) c.alertRing.visible = false;
  if (c.root) {
    c.root.visible = true;
    c.root.position.set(c.x, 0, c.z);
  }
}

function spreadOthers(g, keep) {
  const list = g.crocs || [];
  for (const c of list) {
    if (c === keep) continue;
    clearCroc(g, c);
    c.x = 17.2;
    c.z = 17.2;
    if (c.root) {
      c.root.visible = false;
      c.root.position.set(c.x, 0, c.z);
    }
  }
}

function setupCrocAt(g, c, x, z, yaw, opts = {}) {
  clearCroc(g, c);
  c.x = x;
  c.z = z;
  c.yaw = yaw;
  if (opts.state) c.state = opts.state;
  if (opts.sleepy !== undefined) c.sleepy = opts.sleepy;
  if (opts.noFlee !== undefined) c.noFlee = opts.noFlee;
  if (opts.attackCooldown !== undefined) c.attackCooldown = opts.attackCooldown;
  if (opts.mouthOpen !== undefined) {
    c.mouthOpen = opts.mouthOpen;
    c.mouthTarget = opts.mouthOpen;
  }
  if (opts.mouthOverride !== undefined) c.mouthOverride = opts.mouthOverride;
  if (opts.stunOpen !== undefined) c.stunOpen = opts.stunOpen;
  if (opts.hp !== undefined) c.hp = opts.hp;
  if (opts.patrol !== undefined) c.patrol = opts.patrol;
  if (opts.isGuard !== undefined) c.isGuard = opts.isGuard;
  if (c.root) {
    c.root.visible = true;
    c.root.position.set(x, c.y || 0, z);
    c.root.rotation.y = yaw;
  }
}

function restartShift(g, n, opts = {}) {
  g.exitPointerLock();
  g.startShift(n, opts);
}

function setWeather(g, w) {
  g.weather = w;
  g.night = isNightWeather(w);
  if (g.world.setWeather) g.world.setWeather(w);
  else if (g.world.setNight) g.world.setNight(g.night);
  for (const c of g.crocs || []) c.night = g.night;
  if (typeof g.setTutorialContent === 'function') g.setTutorialContent(g.night);
}

function setupLunge(rs, S, croc, opts = {}) {
  const g = S.game;
  const {
    dist = 2.8, attYaw = 0, facing = 'toward', qte = true,
    hx = 0, hz = 8,
  } = opts;
  const c = croc || g.crocs[0];
  if (!c) return null;
  spreadOthers(g, c);
  resetCombat(g);
  const p = g.player;
  p.x = hx;
  p.z = hz;
  p.hp = p.maxHp;
  const faceOff = facing === 'away' ? Math.PI : facing === 'side' ? Math.PI / 2 : 0;
  p.yaw = wrapAngle(attYaw + faceOff);
  p.pitch = -0.07;
  const cx = hx - Math.sin(attYaw) * dist;
  const cz = hz - Math.cos(attYaw) * dist;
  // В записи ролика замедления нет, но QTE всё равно открывается только на выпаде:
  // крокодил сначала замахивается с красным кольцом, потом бросается — и стартует QTE.
  // Без записи (селфи) QTE открывается сразу с выпада, в слоу-мо
  const recNow = g.recLive ? g.recLive() : !!(g.recorder && g.recorder.recording);
  const windupFirst = !!(qte && recNow);
  setupCrocAt(g, c, cx, cz, attYaw, {
    state: windupFirst ? 'windup' : 'lunge',
    mouthOpen: 0.94,
    mouthTarget: 0.94,
    attackCooldown: 999,
    noFlee: true,
  });
  c.mouthOverride = null;
  rs.mainCroc = c;
  rs.qteCroc = c;
  rs.qte.initialYawErr = Math.abs(wrapAngle(attYaw - p.yaw));
  if (!windupFirst && qte && g.beginLungeQte) g.beginLungeQte(c);
  return c;
}

function setupSelfie(rs, S, opts = {}) {
  const g = S.game;
  const p = g.player;
  const c = opts.croc || g.selfieTarget || g.crocs[0];
  if (!c) return null;
  spreadOthers(g, c);
  resetCombat(g);
  setupCrocAt(g, c, 0, 8, 0, {
    state: 'idle',
    sleepy: true,
    noFlee: true,
    attackCooldown: 999,
    mouthOpen: 0.02,
    mouthTarget: 0.02,
    selfieDone: false,
  });
  p.x = 0;
  p.z = 11.2;
  p.yaw = 0;
  p.speedFactor = 0;
  p.hp = p.maxHp;
  g.selfieTarget = c;
  g.crocGrace = 999;
  if (opts.keepTask) {
    // поза задания уже выбрана игрой; можно зафиксировать нужную для стабильности
  }
  g.selfiePoseIdx = -1;
  g.setSelfiePose(g.selfieTask);
  rs.mainCroc = c;
  return c;
}

// ============================================================
//  Сценарии прогонов
// ============================================================

const lungeQteChecks = (rs, S) => {
  const g = S.game;
  const q = rs.qte, d = rs.dodge, c = rs.croc;
  return [
    chk('QTE показано и вторая фаза открылась', q.seen && q.phase2, `seen=${q.seen}, phase2=${q.phase2}`),
    chk('Уворот засчитан (фаза 2)', q.dodged === 'phase2', `dodged=${q.dodged}`),
    chk('Герой отлетел от пасти', d.dist >= 2.2, `отлёт ${d.dist.toFixed(2)} м (нужно ≥ 2.2)`),
    chk('Герой не получил укус', (rs.player.hpMin ?? 99) >= (rs.player.hpStart ?? 0), `HP ${rs.player.hpStart} → ${rs.player.hpLast}`),
    chk('Контратака попала', q.counterHit, `crits=${rs.stats.crits}`),
    chk('Крокодил получил урон', c.tracked && c.hpLast < c.hpStart, `HP ${c.hpStart} → ${c.hpLast}`),
    chk('QTE закрыто', !g.qte, g.qte ? `фаза ${g.qte.phase}, stage ${g.qte.stage}` : 'закрыто'),
  ];
};

const dodgeOnlyChecks = (rs, S) => {
  const g = S.game;
  const q = rs.qte, d = rs.dodge;
  return [
    chk('Уворот без контратаки засчитан', q.dodged === 'dodged', `dodged=${q.dodged}`),
    chk('Контратаки не было', !q.counterHit && rs.stats.crits === 0, `crits=${rs.stats.crits}`),
    chk('Герой отлетел от пасти', d.dist >= 2.2, `отлёт ${d.dist.toFixed(2)} м (нужно ≥ 2.2)`),
    chk('QTE закрыто', !g.qte, g.qte ? `фаза ${g.qte.phase}, stage ${g.qte.stage}` : 'закрыто'),
  ];
};


// Замер шва неба: смотрим камерой точно в направление шва азимута (atan(d.x,d.z) = ±π),
// солнце для замера уводим в сторону. Шум облаков непрерывен, но не симметричен,
// поэтому сравниваем скачок между соседними колонками прямо на шве с обычным
// скачком между соседними колонками по кадру: у шва он не должен выделяться.
function measureSkySeam(g) {
  const sky = g.world && g.world.sky;
  if (!sky || !sky.material || !sky.material.uniforms) return { error: 'нет неба' };
  const u = sky.material.uniforms;
  const prev = { sun: u.uSunDir.value.clone(), night: u.uNight.value, day: u.uDay.value, over: u.uOver.value, time: u.uTime.value };
  const parent = sky.parent;
  const W = 256, H = 96;
  let rt = null;
  let tmp = null;
  try {
    u.uSunDir.value.set(1, 0.45, 0).normalize();
    u.uNight.value = 0; u.uDay.value = 1; u.uOver.value = 0; u.uTime.value = 0;
    tmp = new THREE.Scene();
    if (parent) parent.remove(sky);
    tmp.add(sky);
    const cam = new THREE.PerspectiveCamera(60, W / H, 0.1, 400);
    cam.position.set(0, 0, 0);
    cam.lookAt(0, Math.sin(0.55), -Math.cos(0.55));
    rt = new THREE.WebGLRenderTarget(W, H);
    const renderer = g.renderer;
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(tmp, cam);
    const buf = new Uint8Array(W * H * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf);
    renderer.setRenderTarget(prevTarget);
    // Скачок между каждой парой соседних колонок
    const dCol = [];
    for (let x = 0; x < W - 1; x++) {
      let s = 0, n = 0;
      for (let y = 0; y < H; y++) {
        const i = (y * W + x) * 4;
        const j = (y * W + x + 1) * 4;
        for (let c = 0; c < 3; c++) {
          s += Math.abs(buf[i + c] - buf[j + c]);
          n++;
        }
      }
      dCol.push(s / n);
    }
    let lumMin = 255, lumMax = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x += 2) {
        const i = (y * W + x) * 4;
        const l = (buf[i] + buf[i + 1] + buf[i + 2]) / 3;
        if (l < lumMin) lumMin = l;
        if (l > lumMax) lumMax = l;
      }
    }
    // Пара колонок ровно на шве (между W/2-1 и W/2); соседей ±1 исключаем, чтобы не ловить край
    const seamIdx = W / 2 - 1;
    const seamDiff = dCol[seamIdx];
    const others = dCol.filter((_, i) => Math.abs(i - seamIdx) > 1).sort((a, b) => a - b);
    const med = others.length ? others[Math.floor(others.length / 2)] : 0;
    const p90 = others.length ? others[Math.floor(others.length * 0.9)] : 0;
    const mx = others.length ? others[others.length - 1] : 0;
    return { seamDiff, colMedian: med, colP90: p90, colMax: mx, contrast: lumMax - lumMin, w: W, h: H };
  } catch (err) {
    return { error: String(err && err.message ? err.message : err) };
  } finally {
    try { u.uSunDir.value.copy(prev.sun); u.uNight.value = prev.night; u.uDay.value = prev.day; u.uOver.value = prev.over; u.uTime.value = prev.time; } catch { /* небо уже не то */ }
    try { if (tmp && sky.parent === tmp) tmp.remove(sky); if (parent && !sky.parent) parent.add(sky); } catch { /* сцена уже собрана */ }
    try { if (rt) rt.dispose(); } catch { /* цель уже удалена */ }
  }
}

// Разбор геометрии мостика: доски настила, ступеньки, сваи, высоты и материалы.
// Детали находятся по метке pierPart, поэтому раздолбанные размеры и перекосы
// не мешают проверке; для старых сборок без метки остаётся разбор по габаритам.
function measurePier(g) {
  const pier = g.world && g.world.pier;
  if (!pier) return { error: 'world.pier не задан' };
  const pool = ARENA.pool;
  const pos = pier.position;
  const expZ = pool.z + pool.r + 1.9;
  const originOk = Math.abs(pos.x - pool.x) < 0.02 && Math.abs(pos.z - expZ) < 0.02 && Math.abs(pos.y - 0.34) < 0.02;
  const axX = Math.sin(pier.rotation.y);
  const axZ = Math.cos(pier.rotation.y);
  const toX = pool.x - pos.x;
  const toZ = pool.z - pos.z;
  const toLen = Math.hypot(toX, toZ) || 1;
  const axisDot = axX * (toX / toLen) + axZ * (toZ / toLen);
  const axisOk = axisDot > 0.9999;
  const wood = new Set([0x8a5a34, 0x5c3b22, 0x9b6b40, 0x6f5038]);
  const planks = [];
  const steps = [];
  const plankColors = new Set();
  const plankWidths = [];
  let plankTilted = 0;
  let plankWearMax = 0;
  let plankShort = 0;
  let plankXMax = 0;
  let wearPatches = 0;
  let endCrooked = false;
  let piles = 0;
  let pilesBelow = true;
  let beams = 0;
  let braces = 0;
  let maxTop = -99;
  let otherTypes = 0;
  let badMaterials = 0;
  let hasMap = false;
  let deckTop = null;
  for (const ch of pier.children) {
    if (!ch.isMesh) continue;
    const geo = ch.geometry || {};
    const prm = geo.parameters || {};
    const type = geo.type || '';
    const p = ch.position;
    const mat = ch.material || {};
    const part = (ch.userData && ch.userData.pierPart) || '';
    if (mat.map) hasMap = true;
    const col = mat.color ? mat.color.getHex() : -1;
    if (!wood.has(col)) badMaterials++;
    let top = p.y;
    if (type === 'BoxGeometry') {
      const w = prm.width || 0, h = prm.height || 0, d = prm.depth || 0;
      top = p.y + h / 2;
      const isPlank = part === 'plank' || (!part && Math.abs(h - 0.06) < 0.004 && Math.abs(w - 1.52) < 0.004);
      const isStep = part === 'step' || (!part && Math.abs(h - 0.06) < 0.004 && w > 1.25 && w < 1.42);
      const isWear = part === 'wear' || (!part && Math.abs(h - 0.004) < 0.0012);
      if (isPlank) {
        const pw = ch.userData && ch.userData.plankWidth != null ? ch.userData.plankWidth : w;
        planks.push({
          x: p.x, y: p.y, z: p.z, d, w: pw,
          idx: ch.userData && ch.userData.plankIndex != null ? ch.userData.plankIndex : planks.length,
        });
        plankColors.add(col);
        plankWidths.push(pw);
        if (pw < 1.48) plankShort++;
        if (Math.abs(p.x) > plankXMax) plankXMax = Math.abs(p.x);
        const tilt = Math.hypot(ch.rotation.y || 0, ch.rotation.z || 0);
        if (tilt > 0.004) plankTilted++;
        if (tilt > plankWearMax) plankWearMax = tilt;
        if (deckTop == null || top > deckTop) deckTop = top;
      } else if (isStep) {
        steps.push({ x: p.x, y: p.y, z: p.z, d, w, tilt: Math.hypot(ch.rotation.y || 0, ch.rotation.z || 0) });
      } else if (isWear) {
        // Потёртости, трещины, сколы и заплаты: тонкие деревянные накладки на досках
        // (вровень с наклонной поверхностью; за общим верхом следит maxTop)
        wearPatches++;
      } else if (part === 'beam') {
        beams++;
      } else if (part === 'brace') {
        braces++;
      } else if (part === 'end') {
        endCrooked = Math.hypot(ch.rotation.y || 0, ch.rotation.z || 0) > 0.02;
      } else {
        otherTypes++;
      }
    } else if (type === 'CylinderGeometry') {
      const h = prm.height || 0;
      top = p.y + h / 2;
      if (part === 'pile' || (!part && Math.abs(h - 1.9) < 0.02)) {
        piles++;
        if (p.y + h / 2 > 0) pilesBelow = false;
      } else {
        otherTypes++;
      }
    } else {
      otherTypes++;
    }
    if (top > maxTop) maxTop = top;
  }
  planks.sort((a, b) => a.z - b.z);
  let plankGapsMax = 0;
  let plankGapsMin = 99;
  let plankOverlap = false;
  for (let i = 1; i < planks.length; i++) {
    const gap = (planks[i].z - planks[i].d / 2) - (planks[i - 1].z + planks[i - 1].d / 2);
    if (gap > plankGapsMax) plankGapsMax = gap;
    if (gap < plankGapsMin) plankGapsMin = gap;
    if (gap < -0.002) plankOverlap = true;
  }
  const deckLen = planks.length ? (planks[planks.length - 1].z + planks[planks.length - 1].d / 2) - (planks[0].z - planks[0].d / 2) : 0;
  const plankYs = planks.map((pl) => pl.y);
  const plankYRange = plankYs.length ? Math.max(...plankYs) - Math.min(...plankYs) : 0;
  const deckPlankCount = new Set(planks.map((pl) => pl.idx)).size;
  const plankWidthMin = plankWidths.length ? Math.min(...plankWidths) : 0;
  const plankWidthMax = plankWidths.length ? Math.max(...plankWidths) : 0;
  steps.sort((a, b) => a.y - b.y);
  let stepGapsMax = 0;
  let stepEven = false;
  let stepRises = [];
  let stepTiltMax = 0;
  if (steps.length === 2 && planks.length) {
    const firstPlankZ0 = planks[0].z - planks[0].d / 2;
    const gDeck = firstPlankZ0 - (steps[1].z + steps[1].d / 2);
    const gSteps = (steps[1].z - steps[1].d / 2) - (steps[0].z + steps[0].d / 2);
    stepGapsMax = Math.max(gDeck, gSteps);
    // Подъём с песка (локальный y = -position.y) на настил через две ступеньки:
    // три шага по высоте должны быть близки между собой
    const t0 = steps[0].y + 0.03, t1 = steps[1].y + 0.03, tD = (deckTop == null ? 0.03 : deckTop);
    const ground = -pos.y;
    stepRises = [t0 - ground, t1 - t0, tD - t1];
    stepEven = stepRises.every((r) => r > 0.05) && Math.max(...stepRises) - Math.min(...stepRises) <= 0.04;
    stepTiltMax = Math.max(...steps.map((s) => s.tilt || 0));
  }
  return {
    originOk, axisDot, axisOk,
    planks: deckPlankCount, plankParts: planks.length, plankGapsMax, plankGapsMin, plankOverlap, deckLen,
    plankYRange, plankWidthMin, plankWidthMax, plankShort, plankXMax,
    plankTilted, plankWearMax, plankColors: plankColors.size, wearPatches,
    steps: steps.length, stepGapsMax, stepEven, stepRises, stepTiltMax,
    endCrooked, piles, pilesBelow, beams, braces, maxTop, otherTypes, badMaterials, hasMap,
  };
}


// Замер жизни стаи: смещения, «шаг на месте», налезания друг на друга и дёрганье.
// Общий для титула и игры, чтобы крокодилы вели себя живо и не толкались в обоих местах.
function crocTrackStart(g) {
  const track = (g.crocs || []).map((c) => ({
    c, x0: c.x, z0: c.z, px: c.x, pz: c.z, lyaw: c.yaw, pdyaw: 0, psl: 0, psx: 0, psz: 0,
    movingFrames: 0, fakeFrames: 0, path: 0, goalT: 0, maxGoalStill: 0, invalidGoalFrames: 0, reach: 0,
    hadGoal: false, gx: null, gz: null, arrived: false, yawFlips: 0, reversals: 0,
  }));
  return {
    track,
    sep: { pairs: 0, badFrames: 0, worstRatio: 1, worstD: Infinity },
    jit: { frames: 0, yawFlips: 0, reversals: 0 },
    statesSeen: [],
  };
}

function crocTrackTick(st, dt) {
  const pool = ARENA.pool;
  const bound = ARENA.crocBound != null ? ARENA.crocBound : 18.2;
  const alive = (c) => c && !c.inPool && c.state !== 'swim' && c.state !== 'dive' && !(c.root && c.root.visible === false);
  const tr = st.track || [];
  for (const t of tr) {
    const c = t.c;
    const stepX = c.x - t.px;
    const stepZ = c.z - t.pz;
    const step = Math.hypot(stepX, stepZ);
    t.px = c.x;
    t.pz = c.z;
    if (c.state && !st.statesSeen.includes(c.state)) st.statesSeen.push(c.state);
    // Путь за прогулку: крокодил мог уйти и вернуться на прежнее место —
    // это тоже «занят своим делом», поэтому считаем пройденный путь, а не только сдвиг
    t.path += step;
    if (c.moving) {
      t.movingFrames++;
      if (step < 0.0006) t.fakeFrames++;
    }
    // Дёрганье: метания направления движения и смены стороны поворота кадр от кадра
    const dyaw = wrapAngle(c.yaw - t.lyaw);
    const sig = Math.abs(dyaw) > 0.015;
    if (alive(c)) {
      if (sig && Math.abs(t.pdyaw) > 0.015 && Math.sign(dyaw) !== Math.sign(t.pdyaw)) {
        t.yawFlips++;
        st.jit.yawFlips++;
      }
      // Метание считаем только между соседними кадрами хода: пауза на отдыхе
      // и следующий маршрут в обратную сторону — это не дрожание
      if (step > 0.003) {
        if (t.psl > 0.003) {
          const dot = (stepX * t.psx + stepZ * t.psz) / (step * t.psl);
          if (dot < -0.35) {
            t.reversals++;
            st.jit.reversals++;
          }
        }
        t.psl = step;
        t.psx = stepX;
        t.psz = stepZ;
      } else {
        t.psl = 0;
      }
      st.jit.frames++;
    }
    t.pdyaw = sig ? dyaw : 0;
    t.lyaw = c.yaw;
    const hasGoal = c.roamX != null && c.roamZ != null;
    if (hasGoal) {
      t.hadGoal = true;
      if (c.roamX !== t.gx || c.roamZ !== t.gz) {
        t.gx = c.roamX;
        t.gz = c.roamZ;
        t.arrived = false;
        t.goalT = 0;
      }
      const inPool = Math.hypot(c.roamX - pool.x, c.roamZ - pool.z) < pool.r + 0.5;
      const outBound = Math.hypot(c.roamX, c.roamZ) > bound + 0.01;
      if (inPool || outBound) t.invalidGoalFrames++;
      // Залипание считаем только когда крокодил уже смотрит на цель:
      // разворот на месте — это не «топчется», а подготовка к ходу
      const want = Math.atan2(c.roamX - c.x, c.roamZ - c.z);
      const aligned = Math.cos(want - c.yaw) > 0.25;
      if (!c.moving && aligned) t.goalT += dt; else t.goalT = 0;
      if (t.goalT > t.maxGoalStill) t.maxGoalStill = t.goalT;
      // Дошёл до цели: игра бросает её при расстоянии меньше 0.3 м
      if (!t.arrived && Math.hypot(c.roamX - c.x, c.roamZ - c.z) < 0.36) {
        t.reach++;
        t.arrived = true;
      }
    } else {
      t.goalT = 0;
      t.gx = null;
      t.gz = null;
      t.arrived = false;
    }
  }
  // Налезания: попарные расстояния против минимальной дистанции расталкивания
  const act = tr.map((t) => t.c).filter(alive);
  for (let i = 0; i < act.length; i++) {
    for (let j = i + 1; j < act.length; j++) {
      const a = act[i];
      const b = act[j];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      const minD = 2.35 * ((a.worldScale + b.worldScale) / (2 * 0.8));
      const ratio = d / minD;
      st.sep.pairs++;
      if (d < st.sep.worstD) st.sep.worstD = d;
      if (ratio < st.sep.worstRatio) st.sep.worstRatio = ratio;
      if (ratio < 0.9) st.sep.badFrames++;
    }
  }
}

function crocSepChecks(cr) {
  const sep = (cr && cr.sep) || { pairs: 0, badFrames: 0, worstRatio: 1, worstD: Infinity };
  const jit = (cr && cr.jit) || { frames: 0, yawFlips: 0, reversals: 0 };
  const badShare = sep.pairs ? sep.badFrames / sep.pairs : 0;
  const sepOk = sep.pairs > 0 && sep.worstRatio >= 0.95 && badShare <= 0.001;
  const jitOk = jit.frames > 0 && jit.yawFlips <= 2 && jit.reversals <= 2;
  return [
    chk('Крокодилы не налезают друг на друга', sepOk, `проверок пар ${sep.pairs}, кадров сближения ${sep.badFrames} (${(badShare * 100).toFixed(2)}%), худшее расстояние ${Number.isFinite(sep.worstD) ? sep.worstD.toFixed(2) + ' м' : '—'} (${Number(sep.worstRatio).toFixed(2)} от нужного)`),
    chk('Крокодилы не дёргаются: без метаний и дрожи из стороны в сторону', jitOk, `метаний ${jit.reversals}, смен стороны поворота ${jit.yawFlips} на ${jit.frames} кадро-крокодилов`),
  ];
}

const SCENARIOS = [
  // ---------------- QTE ----------------
  {
    id: 'qte-record', group: 'QTE', mode: 'normal', title: 'QTE: уворот и контратака (в записи)',
    desc: 'Крокодил бросается, игрок уворачивается и бьёт лопатой. Запись ролика идёт: в кадре не должно быть слоу-мо, стоп-кадров, колец и побелевших крокодилов.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 4.2, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: 0, facing: 'toward', qte: true });
    },
    ended(rs, S) { return rs.qte.counterHit && !S.game.qte && rs.t > 1.8; },
    checks(rs, S) {
      const out = lungeQteChecks(rs, S);
      out.unshift(chk('Запись ролика шла', rs.rec.frames > 0 && rs.probe.captures > 0, `кадров записи ${rs.rec.frames}, захватов ${rs.probe.captures}`));
      out.push(chk('Кольца и маркеры QTE скрыты в кадре', rs.probe.ringsHidden > 0, `колец скрыто в ${rs.probe.ringsHidden} кадрах, маркеров в ${rs.probe.markersHidden}`));
      out.push(chk('Крокодил не белеет в кадре', rs.probe.captures > 0 && rs.probe.emissiveRestored >= rs.probe.emissiveLit, `emissive: зажжено ${rs.probe.emissiveLit}, погашено ${rs.probe.emissiveZeroed}, возвращено ${rs.probe.emissiveRestored}`));
      out.push(chk('В записи нет слоу-мо и стоп-кадров', rs.rec.slowFrames === 0 && rs.rec.freezeFrames === 0 && rs.rec.minRatio > 0.999, `слоу-кадров ${rs.rec.slowFrames}, стоп-кадров ${rs.rec.freezeFrames}, min ratio ${rs.rec.minRatio.toFixed(3)}, hitStop-кадров ${rs.rec.hitStopFrames}`));
      const st = rs.qte.recStates || [];
      const allSt = rs.croc.states || [];
      out.push(chk('До QTE крокодил замахнулся в красном кольце', (rs.croc.windupRingFrames || 0) >= 12 && rs.qte.openState === 'lunge', `кадров замаха с кольцом ${rs.croc.windupRingFrames || 0}, QTE открылось в состоянии ${rs.qte.openState || '—'}`));
      out.push(chk('QTE открылось на выпаде, крокодил прошёл выпад', rs.qte.openState === 'lunge' && st.includes('lunge') && (rs.qte.recCrocMove || 0) > 0.5, `состояния до QTE ${allSt.join(' → ') || '—'}, в QTE ${st.join(' → ') || '—'}, прошёл ${(rs.qte.recCrocMove || 0).toFixed(2)} м`));
      out.push(chk('В записи нет вспышки и глитча на QTE', (rs.probe.strongFrames || 0) === 0 && (rs.probe.flashMax || 0) < 0.2, `сильных ударов ${rs.probe.strongFrames || 0}, макс. засветка ${(rs.probe.flashMax || 0).toFixed(3)}`));
      out.push(chk('Камера при смене ракурса QTE не проходит сквозь героя', rs.qte.camHeroMin != null && rs.qte.camHeroMin > 1.2, rs.qte.camHeroMin == null ? 'замеров нет' : `мин. расстояние до головы ${rs.qte.camHeroMin.toFixed(2)} м`));
      return out;
    },
  },
  {
    id: 'qte-turned', group: 'QTE', mode: 'normal', title: 'QTE: игрок отвернулся',
    desc: 'В момент броска игрок смотрит в противоположную сторону. Герой должен сам развернуться к пасти и ударить по крокодилу, а не по воздуху.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 4.2, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: 0, facing: 'away', qte: true });
    },
    ended(rs, S) { return rs.qte.counterHit && !S.game.qte && rs.t > 1.8; },
    checks(rs, S) {
      const out = lungeQteChecks(rs, S);
      const q = rs.qte;
      out.unshift(chk('В момент броска игрок смотрел в сторону', q.initialYawErr > 2, `ошибка разворота ${q.initialYawErr.toFixed(2)} рад`));
      out.push(chk('Герой развернулся к пасти к контратаке', q.yawErrAtPhase2 != null && q.yawErrAtPhase2 < 0.08, `ошибка yaw на фазе 2: ${q.yawErrAtPhase2 == null ? '—' : q.yawErrAtPhase2.toFixed(3)} рад`));
      out.push(chk('Удар нанесён точно в крокодила', q.yawErrAtSwing != null && q.yawErrAtSwing < 0.08, `ошибка yaw на ударе: ${q.yawErrAtSwing == null ? '—' : q.yawErrAtSwing.toFixed(3)} рад`));
      out.push(chk('Мимо (по воздуху) не ударил', q.counterHit && rs.croc.hpLast < rs.croc.hpStart, `crits=${rs.stats.crits}, HP ${rs.croc.hpStart} → ${rs.croc.hpLast}`));
      return out;
    },
  },
  {
    id: 'qte-early-late', group: 'QTE', mode: 'normal', title: 'QTE: ранний клик и затем точный',
    desc: 'Игрок сначала жмёт слишком рано (короткий лок без провала), потом попадает в зону и проводит уворот с контратакой.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 4.4, qteMode: 'earlyLate', expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: 0, facing: 'toward', qte: true });
    },
    ended(rs, S) { return rs.qte.counterHit && !S.game.qte && rs.t > 1.8; },
    checks(rs, S) {
      const out = lungeQteChecks(rs, S);
      const q = rs.qte;
      out.unshift(
        chk('Ранний клик был', q.earlyTried, `earlyTried=${q.earlyTried}`),
        chk('Ранний клик дал лок, а не провал', q.earlyDone && !q.failed, `earlyDone=${q.earlyDone}, failed=${q.failed}`),
      );
      return out;
    },
  },
  {
    id: 'qte-late-counter', group: 'QTE', mode: 'normal', title: 'QTE: уворот без контратаки',
    desc: 'Игрок прошёл уворот, но не нажал вторую фазу: крокодил уходит без удара, герой не получает урон.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 3.8, qteMode: 'phase1only', expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: 0, facing: 'toward', qte: true });
    },
    ended(rs, S) { return rs.qte.miss && !S.game.qte && rs.t > 1.5; },
    checks(rs, S) {
      const q = rs.qte, d = rs.dodge;
      return [
        chk('Вторая фаза открылась', q.phase2, `phase2=${q.phase2}`),
        chk('Уворот засчитан', q.dodged === 'phase2', `dodged=${q.dodged}`),
        chk('Отлёт от пасти', d.dist >= 2.2, `отлёт ${d.dist.toFixed(2)} м`),
        chk('Вторая фаза промахнута', q.miss, `miss=${q.miss}`),
        chk('Контратаки не было', !q.counterHit && rs.stats.crits === 0, `crits=${rs.stats.crits}`),
        chk('Герой не пострадал', (rs.player.hpMin ?? 99) >= (rs.player.hpStart ?? 0), `HP ${rs.player.hpStart} → ${rs.player.hpLast}`),
        chk('QTE закрыто', !S.game.qte, S.game.qte ? 'ещё открыто' : 'закрыто'),
      ];
    },
  },
  {
    id: 'qte-edge-dodge', group: 'QTE', mode: 'normal', title: 'QTE: уворот у границы арены',
    desc: 'Герой стоит у самой границы, и боковой отлёт в одну сторону обрезался бы клампом: герой должен уйти в другую сторону и всё равно отлететь от пасти.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 4.2, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      // Линия атаки вдоль X, герой почти на краю арены (playerBound 18.9), замах вбок уходит в Z
      setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: Math.PI / 2, facing: 'toward', qte: true, hx: 0, hz: 18.3 });
      rs.data.edgeR0 = Math.hypot(g.player.x, g.player.z);
    },
    ended(rs, S) { return rs.qte.counterHit && !S.game.qte && rs.t > 1.8; },
    checks(rs, S) {
      const out = lungeQteChecks(rs, S);
      const p = S.game.player;
      const r = Math.hypot(p.x, p.z);
      out.push(chk('Уворот не обрезан границей арены', rs.dodge.dist >= 2.6, `отлёт ${(rs.dodge.dist || 0).toFixed(2)} м (нужно ≥ 2.6)`));
      out.push(chk('Герой остался в пределах арены', r <= 19.01, `радиус ${r.toFixed(2)} (старт ${(rs.data.edgeR0 || 0).toFixed(2)})`));
      return out;
    },
  },
  {
    id: 'qte-fail-dodge', group: 'QTE', mode: 'normal', title: 'QTE: провал уворота (укус)',
    desc: 'Игрок не нажал в первой фазе: крокодил доводит бросок и кусает героя.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 5.0, autoQte: false, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: 0, facing: 'toward', qte: true });
    },
    ended(rs, S) {
      const g = S.game;
      return rs.qte.failed && rs.stats.hitsTaken > 0 && g.player.hitT < 0 && !g.qte && rs.t > 1.5;
    },
    checks(rs, S) {
      const q = rs.qte;
      return [
        chk('Уворот провален', q.failed, `failed=${q.failed}`),
        chk('Крокодил укусил героя', rs.stats.hitsTaken > 0, `укусов ${rs.stats.hitsTaken}`),
        chk('Здоровье упало', rs.player.hpMin != null && rs.player.hpMin < rs.player.hpStart, `HP ${rs.player.hpStart} → ${rs.player.hpMin}`),
        chk('Контратаки не было', !q.counterHit && rs.stats.crits === 0, `crits=${rs.stats.crits}`),
        chk('QTE закрыто', !S.game.qte, S.game.qte ? 'ещё открыто' : 'закрыто'),
      ];
    },
  },
  {
    id: 'sand-dodge', group: 'QTE', mode: 'sand', title: 'QTE: уворот в режиме «только песок»',
    desc: 'В режиме песка контратаковать нельзя: после уворота QTE сразу закрывается.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 3.4, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: 0, facing: 'toward', qte: true });
    },
    ended(rs, S) { return rs.qte.dodged === 'dodged' && !S.game.qte && rs.t > 1.2; },
    checks(rs, S) { return dodgeOnlyChecks(rs, S); },
  },
  {
    id: 'poop-dodge', group: 'QTE', mode: 'poop', title: 'QTE: уворот в режиме «только говно»',
    desc: 'В режиме говна лопатой бить нельзя: уворот без контратаки.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 3.4, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: 0, facing: 'toward', qte: true });
    },
    ended(rs, S) { return rs.qte.dodged === 'dodged' && !S.game.qte && rs.t > 1.2; },
    checks(rs, S) { return dodgeOnlyChecks(rs, S); },
  },
  {
    id: 'selfie-dodge', group: 'QTE', mode: 'selfie', title: 'QTE: уворот в селфи (слоу-мо остаётся)',
    desc: 'В селфи-режиме ролик не пишется, поэтому замедление сохраняется, а контратаки нет.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 3.4,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: 0, facing: 'toward', qte: true });
    },
    ended(rs, S) { return rs.qte.dodged === 'dodged' && !S.game.qte && rs.t > 1.2; },
    checks(rs, S) {
      const out = dodgeOnlyChecks(rs, S);
      out.push(chk('Ролик в селфи не пишется', rs.rec.frames === 0, `кадров записи ${rs.rec.frames}`));
      out.push(chk('Слоу-мо сохранено', rs.slow.frames > 0, `кадров слоу-мо ${rs.slow.frames}, супер ${rs.slow.superFrames}, min ratio ${Number.isFinite(rs.slow.minRatio) ? rs.slow.minRatio.toFixed(3) : '—'}`));
      return out;
    },
  },
  {
    id: 'selfie-eaten', group: 'QTE', mode: 'selfie', title: 'Селфи: смертельный укус и слоу-мо гибели',
    desc: 'Без уворота крокодил в селфи-режиме съедает героя: экран гибели и замедленный отлёт.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 6, autoQte: false,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupLunge(rs, S, g.crocs[0], { dist: 2.4, attYaw: 0, facing: 'toward', qte: false });
    },
    ended(rs) { return rs.data.sawDying && rs.t - (rs.data.dyingAt || 0) >= 0.9; },
    checks(rs, S) {
      return [
        chk('Началась гибель', !!rs.data.sawDying, `режим ${S.game.mode}`),
        chk('Слоу-мо гибели сохранено', rs.dyingSlowFrames > 0, `кадров замедления ${rs.dyingSlowFrames}`),
        chk('Ролик в селфи не пишется', rs.rec.frames === 0, `кадров записи ${rs.rec.frames}`),
      ];
    },
  },
  {
    id: 'bite-record', group: 'QTE', mode: 'normal', title: 'Укус в записи ролика (без слоу-мо)',
    desc: 'Игрок не увернулся в обычном режиме: крокодил кусает, но запись с оператора идёт без замедлений и стоп-кадров.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 5.0, autoQte: false, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupLunge(rs, S, g.crocs[0], { dist: 2.4, attYaw: 0, facing: 'toward', qte: false });
    },
    tick(rs, dt, S) {
      const g = S.game;
      const c = rs.mainCroc;
      if (c) { c.attackCooldown = 999; c.noFlee = true; }
    },
    ended(rs, S) {
      const g = S.game;
      return rs.stats.hitsTaken > 0 && g.player.hitT < 0 && rs.t > 0.8;
    },
    checks(rs, S) {
      return [
        chk('Крокодил укусил', rs.stats.hitsTaken > 0, `укусов ${rs.stats.hitsTaken}`),
        chk('Здоровье упало', rs.player.hpMin != null && rs.player.hpMin < rs.player.hpStart, `HP ${rs.player.hpStart} → ${rs.player.hpMin}`),
        chk('Контратаки не было', !rs.qte.counterHit && rs.stats.crits === 0, `crits=${rs.stats.crits}`),
      ];
    },
  },

  // ---------------- Лопата, песок, говно, яйца, селфи ----------------
  {
    id: 'shovel-bonk', group: 'Инструменты', mode: 'normal', title: 'Лопата: крит по крокодилу в замахе',
    desc: 'Крокодил в уязвимом состоянии «recover», герой бьёт лопатой: крит, урон, отлёт.',
    view: 'orbit', cam: { yaw: 0.85, radius: 5.0, pitch: 0.28 }, dur: 3.2,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      const c = g.crocs[0];
      spreadOthers(g, c);
      resetCombat(g);
      setupCrocAt(g, c, 0, 4.6, 0, { state: 'recover', attackCooldown: 999, noFlee: true, sleepy: false });
      const p = g.player;
      p.x = 0; p.z = 8; p.yaw = 0; p.pitch = -0.07;
      aimCore(g, c);
      rs.mainCroc = c;
      if (g.poops) for (const pl of g.poops) pl.alive = false;
      g.startSwing();
    },
    tick(rs, dt, S) {
      const g = S.game;
      const c = rs.mainCroc;
      if (!c) return;
      if (g.poops) for (const pl of g.poops) pl.alive = false;
      if (!rs.data.hit) {
        c.state = 'recover';
        c.stateTime = 0;
        c.attackCooldown = 999;
        c.noFlee = true;
        c.sleepy = false;
        aimCore(g, c);
      }
      if (g.stats.bonks > 0 && rs.data.hitAt == null) rs.data.hitAt = rs.t;
    },
    ended(rs) { return rs.data.hitAt != null && rs.t - rs.data.hitAt >= 0.45; },
    checks(rs, S) {
      const c = rs.croc;
      return [
        chk('Удар засчитан', rs.stats.bonks > 0, `bonks=${rs.stats.bonks}, crits=${rs.stats.crits}`),
        chk('Крит по уязвимому крокодилу', rs.stats.crits > 0, `crits=${rs.stats.crits}`),
        chk('Крокодил получил урон', c.tracked && c.hpLast < c.hpStart, `HP ${c.hpStart} → ${c.hpLast}`),
      ];
    },
  },
  {
    id: 'sand-throw', group: 'Инструменты', mode: 'sand', title: 'Песок: бросок в открытую пасть',
    desc: 'Крокодил с распахнутой пастью, герой зачёрпывает песок и швыряет точно в морду.',
    view: 'orbit', cam: { yaw: 0.9, radius: 5.4, pitch: 0.3 }, dur: 3.2, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      const c = g.crocs[0];
      spreadOthers(g, c);
      resetCombat(g);
      setupCrocAt(g, c, 0, 4.2, 0, { state: 'recover', attackCooldown: 999, noFlee: true });
      const p = g.player;
      p.x = 0; p.z = 8; p.yaw = 0; p.pitch = -0.07;
      rs.mainCroc = c;
      aimMouth(g, c);
      g.startSandDig();
      g.throwSand();
    },
    tick(rs, dt, S) {
      const g = S.game;
      const c = rs.mainCroc;
      if (!c) return;
      if (rs.stats.sandHits === 0) {
        c.state = 'recover';
        c.stateTime = 0;
        c.mouthOpen = 0.9;
        c.mouthTarget = 0.9;
        c.mouthOverride = 0.9;
        c.attackCooldown = 999;
        c.sleepy = true;
        c.noFlee = true;
        aimMouth(g, c);
      } else {
        c.mouthOverride = null;
        const st = c.state || '';
        if (['stunned', 'flee', 'fled', 'dive', 'gone'].includes(st) || c.defeated) {
          rs.data.hitEffect = st || 'defeated';
          if (rs.data.hitAt == null) rs.data.hitAt = rs.t;
        }
      }
    },
    ended(rs, S) {
      if (rs.stats.sandHits === 0) return false;
      const c = rs.mainCroc;
      const gone = !c || !c.root || c.root.visible === false || ['flee', 'fled', 'dive', 'gone'].includes(c.state) || c.inPool || c.defeated;
      return (rs.data.hitAt != null && rs.t - rs.data.hitAt >= 0.8) || rs.t > 2.4;
    },
    checks(rs, S) {
      const c = rs.croc;
      return [
        chk('Песок попал в пасть', rs.stats.sandHits > 0, `sandHits=${rs.stats.sandHits}`),
        chk('Крокодил сбит с толку песком', !!rs.data.hitEffect, `эффект ${rs.data.hitEffect || '—'}, состояние ${c.state}`),
      ];
    },
  },
  {
    id: 'poop-throw', group: 'Инструменты', mode: 'poop', title: 'Говно: бросок в открытую пасть',
    desc: 'В режиме говна герой швыряет кучку в пасть крокодилу: вонючий стан.',
    view: 'orbit', cam: { yaw: 0.9, radius: 5.4, pitch: 0.3 }, dur: 3.2, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      const c = g.crocs[0];
      spreadOthers(g, c);
      resetCombat(g);
      setupCrocAt(g, c, 0, 4.2, 0, { state: 'recover', attackCooldown: 999, noFlee: true });
      const p = g.player;
      p.x = 0; p.z = 8; p.yaw = 0; p.pitch = -0.07;
      rs.mainCroc = c;
      g.pooped = true;
      g.viewmodel.setPoopLoaded(true);
      aimMouth(g, c);
      g.throwSand();
    },
    tick(rs, dt, S) {
      const g = S.game;
      const c = rs.mainCroc;
      if (!c) return;
      if (rs.stats.sandHits === 0) {
        c.state = 'recover';
        c.stateTime = 0;
        c.mouthOpen = 0.9;
        c.mouthTarget = 0.9;
        c.mouthOverride = 0.9;
        c.attackCooldown = 999;
        c.sleepy = true;
        c.noFlee = true;
        aimMouth(g, c);
      } else {
        c.mouthOverride = null;
        const st = c.state || '';
        if (['stunned', 'flee', 'fled', 'dive', 'gone'].includes(st) || c.defeated) {
          rs.data.hitEffect = st || 'defeated';
          if (rs.data.hitAt == null) rs.data.hitAt = rs.t;
        }
      }
    },
    ended(rs, S) {
      if (rs.stats.sandHits === 0) return false;
      const c = rs.mainCroc;
      const gone = !c || !c.root || c.root.visible === false || ['flee', 'fled', 'dive', 'gone'].includes(c.state) || c.inPool || c.defeated;
      return (rs.data.hitAt != null && rs.t - rs.data.hitAt >= 0.8) || rs.t > 2.6;
    },
    checks(rs, S) {
      const c = rs.croc;
      return [
        chk('Говно попало в пасть', rs.stats.sandHits > 0 && rs.stats.poops > 0, `sandHits=${rs.stats.sandHits}, poops=${rs.stats.poops}`),
        chk('Крокодил в стане после говна в пасть', !!rs.data.hitEffect, `эффект ${rs.data.hitEffect || '—'}, состояние ${c.state}`),
      ];
    },
  },
  {
    id: 'egg-carry-dodge', group: 'Яйца', mode: 'eggs', title: 'Яйцо на лопате: уворот без удара',
    desc: 'Пока яйцо на штыке, контратаковать нельзя (уронишь): QTE закрывается уворотом.',
    view: 'orbit', cam: { yaw: 0.85, radius: 5.6, pitch: 0.28 }, dur: 3.4, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      resetCombat(g);
      const e = (g.eggs || []).find((x) => g.eggState(x) === 'nest') || (g.eggs || [])[0];
      const picked = e ? g.pickupEgg(e) : false;
      rs.data.picked = !!(picked && g.carriedEgg);
      setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: 0, facing: 'toward', qte: true });
    },
    tick(rs, dt, S) {
      const g = S.game;
      const p = g.player;
      if (g.carriedEgg) { p.eggTilt = 0; p.eggTiltV = 0; p.eggMouseDX = 0; }
    },
    ended(rs, S) { return rs.qte.dodged === 'dodged' && !S.game.qte && rs.t > 1.2; },
    checks(rs, S) {
      const out = dodgeOnlyChecks(rs, S);
      out.unshift(
        chk('Яйцо подхвачено', !!rs.data.picked, `picked=${rs.data.picked}`),
        chk('На увороте яйцо ещё на лопате', rs.data.carriedAtDodge === true, `carriedAtDodge=${rs.data.carriedAtDodge}`),
      );
      return out;
    },
  },
  {
    id: 'egg-guard-counter', group: 'Яйца', mode: 'eggs', title: 'Страж гнезда: уворот и контратака',
    desc: 'Один из охранников гнезда бросается на героя: уворот и крит лопатой.',
    view: 'orbit', cam: { yaw: 0.85, radius: 5.6, pitch: 0.28 }, dur: 4.2, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      const c = g.crocs[0];
      resetCombat(g);
      c.isGuard = true;
      setupLunge(rs, S, c, { dist: 2.8, attYaw: 0, facing: 'toward', qte: true });
    },
    ended(rs, S) { return rs.qte.counterHit && !S.game.qte && rs.t > 1.8; },
    checks(rs, S) {
      const out = lungeQteChecks(rs, S);
      const c = rs.mainCroc;
      out.push(chk('Страж оглушён и не убегает', !!(c && c.noFlee && c.state === 'stunned'), `state=${c ? c.state : '—'}, stunned=${c ? c.state === 'stunned' : false}`));
      return out;
    },
  },
  {
    id: 'egg-throw', group: 'Яйца', mode: 'eggs', title: 'Яйцо: бросок в сумку оператора',
    desc: 'Герой берёт яйцо из гнезда и бросает его в мешок оператора.',
    view: 'orbit', cam: { yaw: 0.6, radius: 6.0, pitch: 0.3 }, dur: 3.5,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      resetCombat(g);
      spreadOthers(g, null);
      const e = (g.eggs || []).find((x) => g.eggState(x) === 'nest') || (g.eggs || [])[0];
      const picked = e ? g.pickupEgg(e) : false;
      rs.data.picked = !!(picked && g.carriedEgg);
      const sp = g.eggOperatorSpot();
      const p = g.player;
      p.x = sp.x;
      p.z = sp.z - 2.6;
      p.yaw = Math.PI;
      p.pitch = -0.07;
      g.clampPlayer();
    },
    tick(rs, dt, S) {
      const g = S.game;
      if (!rs.data.thrown) {
        g.eggBagTarget(_v);
        aimAt(g, _v.x, _v.z, _v.y);
        if (rs.t >= 0.25 && g.carriedEgg && g.eggThrowAim().ok) {
          if (g.throwEgg()) {
            rs.data.thrown = true;
            rs.data.thrownAt = rs.t;
            ev(rs, 'throw', 'Яйцо брошено в сумку оператора');
          }
        }
      }
    },
    ended(rs) { return rs.data.thrown && rs.stats.eggs > 0 && rs.t - (rs.data.thrownAt || 0) >= 0.6; },
    checks(rs, S) {
      const g = S.game;
      return [
        chk('Яйцо подхвачено', !!rs.data.picked, `picked=${rs.data.picked}`),
        chk('Бросок выполнен', !!rs.data.thrown, `thrown=${rs.data.thrown}`),
        chk('Яйцо долетело до сумки', rs.stats.eggs > 0 && !g.carriedEgg, `eggs=${rs.stats.eggs}, carried=${!!g.carriedEgg}`),
      ];
    },
  },
  {
    id: 'selfie-pose', group: 'Селфи', mode: 'selfie', title: 'Селфи: поза и снимок',
    desc: 'Герой подходит к спящему крокодилу со звездой, встаёт в нужную позу и делает снимок.',
    view: 'orbit', cam: { yaw: 0.5, radius: 5.2, pitch: 0.3 }, dur: 10,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupSelfie(rs, S);
    },
    tick(rs, dt, S) {
      const g = S.game;
      const sp = g.selfiePose;
      if (sp && sp.held >= 0.65 && !sp.done) {
        g.pressAction();
        if (g.stats.selfies > 0 && rs.data.selfieAt == null) rs.data.selfieAt = rs.t;
      }
    },
    ended(rs) { return rs.data.selfieAt != null && rs.t - rs.data.selfieAt >= 0.5; },
    checks(rs, S) {
      const g = S.game;
      return [
        chk('Снимок засчитан', rs.stats.selfies > 0, `selfies=${rs.stats.selfies}`),
        chk('Фото сделано', !!g.selfiePhoto, `selfiePhoto=${g.selfiePhoto ? 'есть' : 'нет'}`),
        chk('Ролик в селфи не пишется', rs.rec.frames === 0, `кадров записи ${rs.rec.frames}`),
      ];
    },
  },
  {
    id: 'selfie-patrol', group: 'Селфи', mode: 'selfie', title: 'Селфи: патрульные крокодилы',
    desc: 'Патрульные ходят по маршрутам вокруг спящей цели в селфи-режиме.',
    view: 'orbit', cam: { yaw: 0.4, radius: 13, pitch: 0.85 }, dur: 5.2,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      g.crocGrace = 999;
      rs.data.patrol = (g.crocs || []).filter((c) => c.patrol).map((c) => ({ c, x: c.x, z: c.z }));
      rs.data.maxPatrolDisp = 0;
    },
    tick(rs, dt, S) {
      const g = S.game;
      g.crocGrace = 999;
      let m = 0;
      for (const it of rs.data.patrol || []) {
        const d = Math.hypot(it.c.x - it.x, it.c.z - it.z);
        if (d > m) m = d;
      }
      rs.data.maxPatrolDisp = Math.max(rs.data.maxPatrolDisp || 0, m);
    },
    ended(rs) { return rs.t >= 5.0; },
    checks(rs, S) {
      const g = S.game;
      const list = rs.data.patrol || [];
      return [
        chk('Патрульные есть', list.length > 0, `патрульных ${list.length}`),
        chk('Патрульные двигаются', (rs.data.maxPatrolDisp || 0) > 0.6, `макс. смещение ${(rs.data.maxPatrolDisp || 0).toFixed(2)} м`),
        chk('Ролик в селфи не пишется', rs.rec.frames === 0, `кадров записи ${rs.rec.frames}`),
        chk('Игра в режиме селфи', g.gameMode === 'selfie', `gameMode=${g.gameMode}`),
      ];
    },
  },

  // ---------------- Смены, босс, ночь, вступление, титул, трейлер ----------------
  {
    id: 'boss-shift3', group: 'Смены', mode: 'normal', title: 'Босс 3-й смены: Гена, только уворот',
    desc: 'На третьей смене выходит Гена: снаружи его не взять, лопатой и контратакой не пробить. В QTE доступен только уворот, вторая фаза не открывается.',
    view: 'orbit', cam: { yaw: 0.8, radius: 6.2, pitch: 0.26 }, dur: 4.0, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 3);
      setupLunge(rs, S, g.crocs[0], { dist: 3.0, attYaw: 0, facing: 'toward', qte: true });
    },
    ended(rs, S) { return rs.qte.dodged === 'dodged' && !S.game.qte && rs.t > 1.2; },
    checks(rs, S) {
      const out = dodgeOnlyChecks(rs, S);
      const c = rs.mainCroc || (S.game.crocs && S.game.crocs[0]);
      out.unshift(chk('Это босс Гена (только песок в пасть)', !!(c && c.isBoss && c.sandMouthOnly && c.bossId === 'gena'), 'name=' + (c ? c.name : '—') + ', sandMouthOnly=' + (c ? !!c.sandMouthOnly : false)));
      out.push(chk('Герой не укушен', (rs.player.hpMin ?? 99) >= (rs.player.hpStart ?? 0), 'HP ' + rs.player.hpStart + ' → ' + rs.player.hpLast));
      return out;
    },
  },
  {
    id: 'boss-boris-counter', group: 'Смены', mode: 'normal', title: 'Босс 9-й смены: Борис, броня пробивается только контратакой',
    desc: 'На девятой смене выходит Борис в броне: лопата и песок его не берут. После уворота в QTE контратака пробивает броню на 2 HP.',
    view: 'orbit', cam: { yaw: 0.8, radius: 6.4, pitch: 0.26 }, dur: 4.9, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 9);
      const c = g.crocs.find((x) => x && x.isBoss) || g.crocs[0];
      setupLunge(rs, S, c, { dist: 3.1, attYaw: 0, facing: 'toward', qte: true });
    },
    ended(rs, S) { return rs.qte.counterHit && !S.game.qte && rs.t > 1.8; },
    checks(rs, S) {
      const out = lungeQteChecks(rs, S);
      const c = rs.mainCroc;
      const hpDrop = rs.croc.tracked ? rs.croc.hpStart - rs.croc.hpMin : 0;
      out.unshift(chk('Это босс Борис в броне', !!(c && c.isBoss && c.armor && c.bossId === 'boris'), 'name=' + (c ? c.name : '—') + ', armor=' + (c ? !!c.armor : false)));
      out.push(chk('Броня пробита контратакой на 2 HP', hpDrop === SLOWMO.counterArmorDamage, 'HP ' + rs.croc.hpStart + ' → ' + rs.croc.hpMin + ' (снято ' + hpDrop + ')'));
      return out;
    },
  },
  {
    id: 'boss-klavdia-brood', group: 'Смены', mode: 'normal', title: 'Босс 6-й смены: Клавдия и трое детишек',
    desc: 'Пока живы детишки, Клавдия не берётся ни лопатой, ни контратакой: удар по ней отскакивает без урона. Детишек бьём как обычных — когда последний убегает, мать сама бросается наутёк.',
    view: 'orbit', cam: { yaw: 0.8, radius: 6.4, pitch: 0.26 }, dur: 11,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 6);
      const mother = g.crocs.find((c) => c && c.broodGuard) || g.crocs[0];
      const kids = g.crocs.filter((c) => c && c.isKid && c.parentBoss === mother);
      spreadOthers(g, mother);
      resetCombat(g);
      if (g.poops) for (const pl of g.poops) pl.alive = false;
      const p = g.player;
      p.x = 0; p.z = 11.5; p.yaw = 0; p.pitch = -0.07;
      setupCrocAt(g, mother, 0, 8.1, Math.PI, { state: 'idle', attackCooldown: 999, noFlee: false, sleepy: false, mouthOpen: 0.02 });
      const spots = [[-4.0, 9.5], [4.0, 9.5], [-3.5, 5.2]];
      kids.forEach((k, i) => {
        const sp = spots[i % spots.length];
        setupCrocAt(g, k, sp[0], sp[1], Math.PI, { state: 'idle', attackCooldown: 999, noFlee: false, sleepy: false, mouthOpen: 0.02 });
      });
      rs.mainCroc = mother;
      rs.data.kids = kids;
      rs.data.hp0 = mother.hp;
      rs.data.stage = 0;
    },
    tick(rs, dt, S) {
      const g = S.game;
      const d = rs.data;
      const p = g.player;
      const mother = rs.mainCroc;
      const kids = d.kids || [];
      if (!mother) return;
      if (g.poops) for (const pl of g.poops) pl.alive = false;
      g.keys.w = false; g.keys.a = false; g.keys.s = false; g.keys.d = false;
      // Фаза 0: удар по матери при живых детишках — блок без урона
      if (d.stage === 0) {
        if (d.swung) {
          if (g.swingT >= 0) return;
          d.stage = 1;
          d.blockHp = mother.hp;
          d.blockBonks = g.stats.bonks;
          d.blockChat = (g.chatLines ? g.chatLines.length : 0) - (d.chatBefore || 0);
          return;
        }
        if (g.swingT >= 0) return;
        aimCore(g, mother);
        if (g.getAimedCroc('shovel') === mother && !g.pendingThrow) {
          d.chatBefore = g.chatLines ? g.chatLines.length : 0;
          const r = g.pressAction();
          d.blockPress = r;
          if (r === 'swing') d.swung = true;
        }
        return;
      }
      // Фаза 1: бьём детишек по очереди, пока все не убегут
      if (d.stage === 1) {
        const target = kids.find((k) => k && k.state !== 'flee' && k.state !== 'dive' && k.state !== 'swim' && !k.inPool);
        if (!target) { d.stage = 2; d.surviveAt = rs.t; return; }
        // Встаём снаружи от цели (дальше от центра арены) на 2.6 м
        const kr = Math.hypot(target.x, target.z) || 1;
        const tx = target.x + (target.x / kr) * 2.6;
        const tz = target.z + (target.z / kr) * 2.6;
        const dx = tx - p.x;
        const dz = tz - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.35 && g.swingT < 0) {
          p.yaw = Math.atan2(-dx, -dz);
          p.pitch = -0.07;
          g.keys.w = true;
          return;
        }
        if (g.swingT >= 0) return;
        aimCore(g, target);
        if (g.getAimedCroc('shovel') === target && !g.pendingThrow) {
          const r = g.pressAction();
          if (r === 'swing') d.kidSwings = (d.kidSwings || 0) + 1;
        }
        return;
      }
      // Фаза 2: ждём, пока мать начнёт убегать
      if (mother.state === 'flee' || mother.inPool || mother.defeated) {
        if (d.fleeAt == null) d.fleeAt = rs.t;
      }
    },
    ended(rs, S) {
      const d = rs.data;
      return d.stage === 2 && d.fleeAt != null && rs.t - d.fleeAt >= 0.4;
    },
    checks(rs, S) {
      const d = rs.data;
      const mother = rs.mainCroc;
      const kids = d.kids || [];
      const out = [];
      out.push(chk('Клавдия с детишками на поле', !!(mother && mother.broodGuard && kids.length === 3), 'детишек ' + kids.length + ', broodGuard=' + (mother ? !!mother.broodGuard : false)));
      out.push(chk('Удар по матери при живых детишках — блок', d.blockPress === 'swing' && d.blockChat > 0, 'действие=' + d.blockPress + ', строк чата +' + (d.blockChat || 0)));
      out.push(chk('HP матери не изменилось от удара', d.blockHp === d.hp0, 'HP ' + d.hp0 + ' → ' + d.blockHp));
      out.push(chk('Заблокированный удар не засчитан как бонк', d.blockBonks === 0, 'bonks=' + d.blockBonks));
      const fledAll = kids.length > 0 && kids.every((k) => k.state === 'flee' || k.state === 'dive' || k.state === 'swim' || k.inPool || k.defeated);
      out.push(chk('Детишки разбежались от ударов', fledAll && (d.kidSwings || 0) >= 6, 'ударов ' + (d.kidSwings || 0) + ', состояния: ' + kids.map((k) => k.state).join(', ')));
      out.push(chk('Мать бросилась наутёк без детишек', !!(mother && (mother.state === 'flee' || mother.defeated)), 'state=' + (mother ? mother.state : '—') + ', defeated=' + (mother ? mother.defeated : false)));
      return out;
    },
  },
  {
    id: 'boss-zina-sleep', group: 'Смены', mode: 'normal', title: 'Босс 12-й смены: Зина засыпает без героя',
    desc: 'Ночная смена: Зина гонится за героем, но если он далеко дольше пары секунд — останавливается и засыпает. Герой обходит её сзади по дуге и бьёт спящую: тихий крит на 2 HP.',
    view: 'orbit', cam: { yaw: 0.8, radius: 6.4, pitch: 0.26 }, dur: 18,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 12);
      const zina = g.crocs.find((c) => c && c.isBoss && c.dozesOff) || g.crocs[0];
      spreadOthers(g, zina);
      resetCombat(g);
      // Зина должна слышать шаги и просыпаться, а спрятанных соседей усыпляем насовсем
      g.crocGrace = 0;
      for (const c of g.crocs) {
        if (c === zina) continue;
        c.sleepy = true;
        c.photoPacified = true;
      }
      if (g.poops) for (const pl of g.poops) pl.alive = false;
      const p = g.player;
      p.x = 10; p.z = 12;
      p.yaw = Math.atan2(-(zina.x - p.x), -(zina.z - p.z));
      p.pitch = -0.07;
      g.clampPlayer();
      setupCrocAt(g, zina, -11, 4, Math.atan2(10 - (-11), 12 - 4), { state: 'chase', attackCooldown: 999, noFlee: true, sleepy: false, mouthOpen: 0.02 });
      zina.awayT = 0;
      rs.mainCroc = zina;
      rs.data.zina = zina;
      rs.data.stage = 0;
    },
    tick(rs, dt, S) {
      const g = S.game;
      const d = rs.data;
      const p = g.player;
      const z = d.zina;
      if (!z) return;
      if (g.poops) for (const pl of g.poops) pl.alive = false;
      g.keys.w = false; g.keys.a = false; g.keys.s = false; g.keys.d = false;
      // Фаза 0: стоим далеко и ждём, пока Зина заснёт
      if (d.stage === 0) {
        p.pitch = -0.07;
        if (!z.isSleeping()) return;
        d.sleepAt = rs.t;
        // Точка сзади (против взгляда Зины) и дуга обхода вокруг спящей
        const fx = Math.sin(z.yaw), fz = Math.cos(z.yaw);
        const rx = -fz, rz = fx;
        const pt = (fd, rd) => [z.x + fx * fd + rx * rd, z.z + fz * fd + rz * rd];
        d.path = [pt(2, 9), pt(-3, 8.5), pt(-8, 2), pt(-4.5, 0)];
        d.wp = 0;
        d.stage = 1;
        return;
      }
      // Фаза 1: обходим спящую по дуге и выходим ей за спину
      if (d.stage === 1) {
        if (d.woke) return;
        if (z.state !== 'idle' || !z.sleepy) { d.woke = true; return; }
        const wp = d.path && d.path[d.wp];
        if (!wp) { d.stage = 2; return; }
        const dx = wp[0] - p.x;
        const dz = wp[1] - p.z;
        if (Math.hypot(dx, dz) <= 0.3) {
          d.wp++;
          if (d.wp >= d.path.length) d.stage = 2;
          return;
        }
        if (g.swingT >= 0) return;
        p.yaw = Math.atan2(-dx, -dz);
        p.pitch = -0.07;
        g.keys.w = true;
        return;
      }
      // Фаза 2: удар лопатой по спящей сзади
      if (d.hitAt != null) return;
      if (g.stats.bonks > 0) {
        d.hitAt = rs.t;
        d.critsAtHit = g.stats.crits;
        d.distAtHit = Math.hypot(z.x - p.x, z.z - p.z);
        return;
      }
      if (g.swingT >= 0) return;
      aimCore(g, z);
      if (g.getAimedCroc('shovel') === z && !g.pendingThrow) {
        d.hitDist = Math.hypot(z.x - p.x, z.z - p.z);
        d.press = g.pressAction();
      }
    },
    ended(rs, S) {
      const d = rs.data;
      return d.hitAt != null && rs.t - d.hitAt >= 0.6;
    },
    checks(rs, S) {
      const d = rs.data;
      const c = rs.croc;
      const z = rs.mainCroc;
      const hpDrop = c.tracked ? c.hpStart - c.hpLast : 0;
      return [
        chk('Зина — ночной босс, засыпает без героя', !!(z && z.isBoss && z.dozesOff && z.bossId === 'zina'), 'name=' + (z ? z.name : '—') + ', dozesOff=' + (z ? !!z.dozesOff : false)),
        chk('Зина заснула, пока герой стоял далеко', d.sleepAt != null && !d.woke, 'сон на t=' + (d.sleepAt != null ? d.sleepAt.toFixed(2) : '—') + ' с, разбудили=' + !!d.woke),
        chk('Подход сзади не разбудил', d.hitAt != null && d.distAtHit >= 3.6, 'дистанция удара ' + (d.distAtHit != null ? d.distAtHit.toFixed(2) : '—') + ' м'),
        chk('Тихий крит по спящей засчитан', (d.critsAtHit || 0) > 0 && rs.stats.bonks > 0, 'bonks=' + rs.stats.bonks + ', crits=' + (d.critsAtHit || 0)),
        chk('Спящая получила 2 урона', hpDrop === 2, 'HP ' + c.hpStart + ' → ' + c.hpLast),
        chk('Зина жива, а не убежала', !!(z && z.hp > 0 && z.state !== 'flee' && !z.defeated), 'state=' + (z ? z.state : '—') + ', HP ' + (z ? z.hp : '—')),
        chk('Герой не ранен и без QTE', (rs.player.hpMin ?? 99) >= (rs.player.hpStart ?? 0) && !rs.qte.seen && !rs.qte.miss, 'HP ' + rs.player.hpStart + ' → ' + rs.player.hpLast + ', QTE=' + rs.qte.seen),
      ];
    },
  },
  {
    id: 'boss-cutscene', group: 'Смены', mode: 'normal', title: 'Катсцена перед боссом',
    desc: 'Третья смена начинается с катсцены босса; авто-листание доходит до игры.',
    view: 'game', dur: 12,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 3, { cutscene: 'boss' });
    },
    ended(rs) { return rs.data.playingAt != null && rs.t - rs.data.playingAt >= 0.5; },
    checks(rs, S) {
      const g = S.game;
      return [
        chk('Катсцена показана', !!rs.data.sawCutscene, `sawCutscene=${rs.data.sawCutscene}`),
        chk('Слайдов в катсцене', (rs.data.cutSlides || 0) >= 1, `слайдов ${rs.data.cutSlides || 0}, пройдено ${rs.data.cutIdxMax || 0}`),
        chk('Игра продолжилась', g.mode === 'playing' && !!rs.data.playingAt, `mode=${g.mode}`),
      ];
    },
  },
  {
    id: 'night-shift', group: 'Смены', mode: 'normal', title: 'Ночь: тихий удар по спящему',
    desc: 'Ночная погода, герой подходит к спящему крокодилу и бьёт его: тихий бонк ×2.',
    view: 'orbit', cam: { yaw: 0.85, radius: 5.0, pitch: 0.28 }, dur: 3.2,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setWeather(g, 'night');
      const c = g.crocs[0];
      spreadOthers(g, c);
      resetCombat(g);
      setupCrocAt(g, c, 0, 4.6, 0, { state: 'idle', attackCooldown: 999, noFlee: true, sleepy: true });
      const p = g.player;
      p.x = 0; p.z = 8; p.yaw = 0; p.pitch = -0.07;
      rs.mainCroc = c;
      aimCore(g, c);
      g.startSwing();
    },
    tick(rs, dt, S) {
      const g = S.game;
      const c = rs.mainCroc;
      if (!c) return;
      if (!rs.data.hit) {
        c.state = 'idle';
        c.stateTime = 0;
        c.attackCooldown = 999;
        c.noFlee = true;
        c.sleepy = true;
        aimCore(g, c);
      }
      if (g.stats.bonks > 0 && rs.data.hitAt == null) rs.data.hitAt = rs.t;
      if (rs.data.sawSleepAt == null && c.isSleeping()) rs.data.sawSleepAt = rs.t;
    },
    ended(rs) { return rs.data.hitAt != null && rs.t - rs.data.hitAt >= 0.45; },
    checks(rs, S) {
      const c = rs.croc;
      return [
        chk('Наступила ночь', S.game.night === true, `night=${S.game.night}, weather=${S.game.weather}`),
        chk('Крокодил спит', rs.data.sawSleepAt != null, `sleepy=${c.sleepy}, state=${c.state}`),
        chk('Удар засчитан', rs.stats.bonks > 0, `bonks=${rs.stats.bonks}, crits=${rs.stats.crits}`),
        chk('Крокодил получил урон', c.tracked && c.hpLast < c.hpStart, `HP ${c.hpStart} → ${c.hpLast}`),
      ];
    },
  },
  {
    id: 'climb-intro', group: 'Смены', mode: 'normal', title: 'Вступление: перелаз через забор',
    desc: 'Смена начинается с перелаза: катсцена забора переходит в игру, запись ролика уже идёт.',
    view: 'game', dur: 8, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1, { climb: true });
    },
    ended(rs) { return rs.data.playingAt != null && rs.t - rs.data.playingAt >= 0.5; },
    checks(rs, S) {
      const g = S.game;
      const nearD = rs.data.opNearClimb;
      const startD = rs.data.opDistAtStart;
      const opR = rs.data.opRadiusAtStart;
      return [
        chk('Перелаз показан', !!rs.data.sawClimb, `sawClimb=${rs.data.sawClimb}`),
        chk('Оператор перелезает через забор вместе с героем', !!rs.data.sawOpClimb && !!rs.data.opWithHeroAtLand, `лез=${!!rs.data.sawOpClimb}, вместе к приземлению героя=${!!rs.data.opWithHeroAtLand}`),
        chk('Оператор лезет рядом с героем, а не в стороне', nearD != null && nearD <= 3.0, `минимум ${nearD == null ? '—' : nearD.toFixed(2)} м (нужно ≤ 3.0)`),
        chk('Оператор внутри вольера к началу игры', opR != null && opR <= ARENA.fenceRadius, `радиус оператора ${opR == null ? '—' : opR.toFixed(2)} (забор ${ARENA.fenceRadius})`),
        chk('К началу игры оператор на дистанции OP_MIN_DIST', startD != null && startD >= OP_MIN_DIST - 0.01, `дистанция ${startD == null ? '—' : startD.toFixed(2)} м (нужно ≥ ${OP_MIN_DIST})`),
        chk('Игра началась после перелаза', g.mode === 'playing' && !!rs.data.playingAt, `mode=${g.mode}`),
        chk('Запись ролика идёт', rs.rec.frames > 0 && rs.probe.captures > 0, `кадров записи ${rs.rec.frames}, захватов ${rs.probe.captures}`),
      ];
    },
  },
  {
    id: 'title-chips', group: 'Титул и трейлер', mode: 'normal', ui: 'title', title: 'Титул: 5 чипов режимов без переноса',
    desc: 'После удаления кнопки босса пять чипов режимов должны поровну растянуться на всю ширину панели и остаться в одной строке.',
    view: 'game', dur: 1.6,
    ended(rs) { return rs.t >= 1.2; },
    checks(rs, S) {
      const g = S.game;
      const picker = g.dom && g.dom.modePicker;
      if (!picker) return [chk('Панель режимов найдена', false, 'нет #modePicker')];
      const chips = Array.from(picker.querySelectorAll('.mode-chip'));
      const pr = picker.getBoundingClientRect();
      const cs = getComputedStyle(picker);
      const padL = parseFloat(cs.paddingLeft) || 0;
      const padR = parseFloat(cs.paddingRight) || 0;
      const bL = picker.clientLeft || 0;
      const innerL = pr.left + bL + padL;
      const innerR = pr.left + bL + picker.clientWidth - padR;
      const innerW = innerR - innerL;
      const rects = chips.map((c) => c.getBoundingClientRect());
      const widths = rects.map((r) => r.width);
      const tops = chips.map((c) => c.offsetTop);
      const minW = widths.length ? Math.min(...widths) : 0;
      const maxW = widths.length ? Math.max(...widths) : 0;
      const spreadTop = tops.length ? Math.max(...tops) - Math.min(...tops) : 999;
      const left = rects.length ? Math.min(...rects.map((r) => r.left)) : 0;
      const right = rects.length ? Math.max(...rects.map((r) => r.right)) : 0;
      const gapL = left - innerL;
      const gapR = innerR - right;
      const oneRow = spreadTop <= 1.5;
      const equal = maxW - minW <= 1.5;
      const fullW = Math.abs(gapL) <= 1.5 && Math.abs(gapR) <= 1.5 && chips.length === 5;
      rs.data.chips = { count: chips.length, minW: +minW.toFixed(1), maxW: +maxW.toFixed(1), spreadTop: +spreadTop.toFixed(1), gapL: +gapL.toFixed(1), gapR: +gapR.toFixed(1), innerW: +innerW.toFixed(1), widths: widths.map((w) => +w.toFixed(1)) };
      return [
        chk('Ровно 5 чипов режимов', chips.length === 5, `чипов ${chips.length}`),
        chk('Все чипы в одной строке', oneRow, `разброс по вертикали ${spreadTop.toFixed(1)} px`),
        chk('Ширина чипов одинаковая', equal, `ширины ${minW.toFixed(1)}…${maxW.toFixed(1)} px (разброс ${(maxW - minW).toFixed(2)} px)`),
        chk('Чипы растянуты на всю ширину панели', fullW, `зазор слева ${gapL.toFixed(1)} px, справа ${gapR.toFixed(1)} px при ширине ${innerW.toFixed(1)} px`),
      ];
    },
  },
  {
    id: 'title-boom-trailer', group: 'Титул и трейлер', mode: 'normal', ui: 'none', title: 'Взрыв в меню → трейлер: кратеры исчезают',
    desc: 'Взрываем крокодилов на титуле (остаются кратеры), затем запускаем «ОБУЧЕНИЕ»: кратеров и обломков на карте быть не должно, крокодилы в трейлере целы.',
    view: 'game', dur: 6,
    setup(rs, S) {
      const g = S.game;
      const c0 = g.crocs && g.crocs[0];
      if (c0) g.explodeTitleCroc(c0, true);
      rs.data.cratersBefore = g.titleCraters ? g.titleCraters.children.length : 0;
      rs.data.crocCount = (g.crocs || []).filter((c) => c.root && c.root.visible).length;
    },
    tick(rs, dt, S) {
      const g = S.game;
      if (!rs.data.started) {
        if (rs.t >= 0.25 && !rs.data.second) {
          rs.data.second = true;
          const c1 = (g.crocs || []).find((c) => c !== g.crocs[0] && c.root && c.root.visible);
          if (c1) g.explodeTitleCroc(c1, false);
          rs.data.cratersAfterBoom = g.titleCraters ? g.titleCraters.children.length : 0;
        }
        if (rs.t >= 0.6) {
          rs.data.started = true;
          rs.data.startedAt = rs.t;
          g.startTrailer();
        }
      }
    },
    ended(rs) { return !!rs.data.started && rs.t - rs.data.startedAt >= 1.0; },
    checks(rs, S) {
      const g = S.game;
      const craters = g.titleCraters ? g.titleCraters.children.length : 0;
      const visibleCrocs = (g.crocs || []).filter((c) => c.root && c.root.visible).length;
      const acc = g.crocs || [];
      rs.data.cratersNow = craters;
      rs.data.visibleCrocs = visibleCrocs;
      return [
        chk('До трейлера кратеры были', (rs.data.cratersBefore || 0) > 0, `кратеров после взрыва ${rs.data.cratersBefore || 0}`),
        chk('После запуска трейлера кратеров нет', !!rs.data.started && craters === 0, `кратеров сейчас ${craters}, titleCraters=${g.titleCraters ? 'есть' : 'null'}`),
        chk('Трейлер активен', !!g.trailer && g.trailer.active && g.mode === 'trailer', `active=${!!(g.trailer && g.trailer.active)}, mode=${g.mode}`),
        chk('Крокодилы в трейлере видны', visibleCrocs >= 1 && acc.length > 0, `видимых крокодилов ${visibleCrocs} из ${acc.length}`),
      ];
    },
  },
  {
    id: 'trailer', group: 'Титул и трейлер', mode: 'normal', ui: 'trailer', view: 'game', title: 'ОБУЧЕНИЕ: полный трейлер с авто-листанием',
    desc: 'Трейлер-инструктаж с репликами и сценами: все шаги проходятся автоматически до финальной карточки.',
    dur: 75, autoNext: true,
    setup(rs, S) {
      const g = S.game;
      g.startTrailer();
      if (g.trailer && g.trailer.active) { rs.data.trailerActive = true; ev(rs, 'trailer', 'Трейлер запущен'); }
    },
    ended(rs, S) {
      const tr = S.game.trailer;
      return !!(tr && tr.ended);
    },
    checks(rs, S) {
      const g = S.game;
      const tr = g.trailer;
      const stepsTotal = (tr && tr.steps && tr.steps.length) || 0;
      return [
        chk('Трейлер запустился', !!rs.data.trailerActive, `trailerActive=${rs.data.trailerActive}`),
        chk('Трейлер дошёл до финала', !!(tr && tr.ended), `ended=${!!(tr && tr.ended)}, шаг ${tr ? tr.step + 1 : 0}/${stepsTotal}`),
        chk('Пройдено шагов не меньше 3', (rs.data.trailerStep || 0) >= 2, `макс. шаг ${(rs.data.trailerStep || 0) + 1}, всего ${stepsTotal}`),
        chk('Режим трейлера', g.mode === 'trailer' || (tr && tr.ended), `mode=${g.mode}`),
      ];
    },
  },
  // ---------------- Поток и логика ----------------
  {
    id: 'flow-result', group: 'Поток', mode: 'normal', title: 'Поток: результат смены → «Дальше» → перелаз 2-й смены',
    desc: 'Смена заканчивается экраном результата: очки, время, бонус заполнены, кнопка «Дальше» без подсказки Enter. Клик по ней запускает следующую смену с перелазом.',
    view: 'game', dur: 8,
    setup(rs, S) {
      const g = S.game;
      g.startNewGame();
      g.endClimb();
      g.score = 1240;
      g.shiftStartScore = 1000;
      g.stats.bonks = 3;
      g.stats.crits = 1;
      g.stats.hitsTaken = 0;
      g.stats.time = 42;
      g._bossCutsceneSeen = false;
      g.finishShift();
      rs.data.scoreBefore = g.score;
    },
    tick(rs, dt, S) {
      const g = S.game;
      const d = g.dom || {};
      const visible = (el) => !!(el && !el.classList.contains('hidden'));
      if (!rs.data.onResult && g.mode === 'result' && !g.ending && visible(d.screenResult)) {
        rs.data.onResult = true;
        rs.data.resultAt = rs.t;
        rs.data.res = {
          time: d.resTime ? d.resTime.textContent : '',
          score: d.resScore ? d.resScore.textContent : '',
          total: d.resTotal ? d.resTotal.textContent : '',
          bonus: d.resBonus ? d.resBonus.textContent : '',
          lead: d.resLead ? d.resLead.textContent : '',
          next: d.btnNext ? d.btnNext.textContent : '',
          nextHtml: d.btnNext ? d.btnNext.innerHTML : '',
          photoHidden: !!(d.resPhoto && d.resPhoto.classList.contains('hidden')),
          photoSrc: d.resPhotoImg ? (d.resPhotoImg.getAttribute('src') || '') : '',
          totalScore: g.score,
          shift: g.shift,
        };
      }
      if (rs.data.onResult && !rs.data.clicked && rs.t - rs.data.resultAt >= 0.4) {
        rs.data.clicked = true;
        rs.data.clickedAt = rs.t;
        if (d.btnNext) d.btnNext.click();
        rs.data.afterClick = { mode: g.mode, shift: g.shift, gameMode: g.gameMode };
      }
    },
    ended(rs) { return !!rs.data.clicked && rs.t - rs.data.clickedAt >= 0.4; },
    checks(rs, S) {
      const g = S.game;
      const R = rs.data.res || {};
      return [
        chk('Дошли до экрана результата', !!rs.data.onResult, 'result=' + !!rs.data.onResult + ', mode=' + g.mode),
        chk('Очки, время и бонус заполнены', !!R.score && !!R.total && !!R.time && !!R.bonus && (R.lead || '').length > 0, 'score=' + R.score + ', total=' + R.total + ', time=' + R.time + ', bonus=' + R.bonus),
        chk('Кнопка «Дальше» без подсказки Enter', !!R.next && !/Enter/i.test(R.nextHtml || ''), 'label=' + (R.next || '')),
        chk('В обычной смене фото селфи скрыто', R.photoHidden === true && !R.photoSrc, 'hidden=' + R.photoHidden + ', src=' + (R.photoSrc ? 'есть' : 'нет')),
        chk('Клик «Дальше» начинает следующую смену', rs.data.clicked === true && g.shift === 2 && (g.mode === 'climb' || g.mode === 'playing'), 'mode=' + g.mode + ', shift=' + g.shift),
        chk('Режим и очки перешли в новую смену', g.gameMode === 'normal' && g.score >= 1240, 'gameMode=' + g.gameMode + ', score=' + g.score),
      ];
    },
  },
  {
    id: 'flow-gameover', group: 'Поток', mode: 'normal', title: 'Поток: гибель → экран «Ролик сорван» → «Ещё дубль»',
    desc: 'Смертельный укус доводит до экрана гибели со статистикой; кнопка «Ещё дубль» начинает новый забег с 1-й смены, HP восстановлен, счёт обнулён, оператор снова на безопасной дистанции.',
    view: 'game', dur: 16,
    setup(rs, S) {
      const g = S.game;
      g.startNewGame();
      g.endClimb();
      g.score = 777;
      g.stats.time = 31;
      g.stats.bonks = 2;
      g.stats.hitsTaken = 1;
      g.startDeath();
    },
    tick(rs, dt, S) {
      const g = S.game;
      const d = g.dom || {};
      const visible = (el) => !!(el && !el.classList.contains('hidden'));
      if (!rs.data.onGameover && g.mode === 'gameover' && visible(d.screenGameover)) {
        rs.data.onGameover = true;
        rs.data.goAt = rs.t;
        rs.data.go = {
          sub: d.goSub ? d.goSub.textContent : '',
          shift: d.goShift ? d.goShift.textContent : '',
          score: d.goScore ? d.goScore.textContent : '',
          bonks: d.goBonks ? d.goBonks.textContent : '',
          retry: d.btnRetry ? d.btnRetry.textContent : '',
        };
      }
      if (rs.data.onGameover && !rs.data.retried && rs.t - rs.data.goAt >= 0.4) {
        rs.data.retried = true;
        rs.data.retryAt = rs.t;
        if (d.btnRetry) d.btnRetry.click();
        rs.data.afterRetry = { mode: g.mode, shift: g.shift, hp: g.player.hp, score: g.score };
      }
    },
    ended(rs) { return !!rs.data.retried && rs.t - rs.data.retryAt >= 0.5; },
    checks(rs, S) {
      const g = S.game;
      const G = rs.data.go || {};
      const fd = g.friend && g.player ? Math.hypot(g.friend.x - g.player.x, g.friend.z - g.player.z) : null;
      return [
        chk('Дошли до экрана гибели', rs.data.onGameover === true, 'mode=' + g.mode),
        chk('Статистика гибели заполнена', !!G.sub && !!G.shift && !!G.score && !!G.retry, 'shift=' + G.shift + ', score=' + G.score + ', retry=' + (G.retry || '')),
        chk('«Ещё дубль» начинает новый забег с 1-й смены', rs.data.retried === true && g.shift === 1 && (g.mode === 'climb' || g.mode === 'playing'), 'mode=' + g.mode + ', shift=' + g.shift),
        chk('HP, счёт и экран гибели сброшены', g.player.hp > 0 && g.score === 0 && g.dom.screenGameover.classList.contains('hidden'), 'hp=' + g.player.hp + ', score=' + g.score + ', hidden=' + g.dom.screenGameover.classList.contains('hidden')),
        // В постановочном перелазе (mode climb) оператор лезет рядом с героем, запрет дистанции
        // действует только в игре
        chk('Оператор не ближе OP_MIN_DIST', fd == null || g.mode === 'climb' || fd >= OP_MIN_DIST - 0.002, 'режим ' + g.mode + ', дистанция ' + (fd == null ? '—' : fd.toFixed(2)) + ' м'),
      ];
    },
  },
  {
    id: 'flow-pause', group: 'Поток', mode: 'normal', title: 'Поток: пауза, «Продолжить», «Заново», «В меню»',
    desc: 'Пауза останавливает время и показывает экран паузы; «Продолжить» возвращает в игру; «Заново» начинает забег с 1-й смены; «В меню» возвращает титул.',
    view: 'game', dur: 8,
    setup(rs, S) {
      const g = S.game;
      g.startNewGame();
      g.endClimb();
      rs.data.ph = 'run';
    },
    tick(rs, dt, S) {
      const g = S.game;
      const d = g.dom || {};
      const visible = (el) => !!(el && !el.classList.contains('hidden'));
      const st = rs.data;
      if (st.ph === 'run' && rs.t >= 0.3) {
        st.pauseTime0 = g.stats.time;
        g.pause();
        st.ph = 'paused';
        st.pausedAt = rs.t;
        st.escPaused = g.mode === 'paused' && visible(d.screenPause);
      } else if (st.ph === 'paused' && rs.t - st.pausedAt >= 0.6) {
        st.timeFrozen = Math.abs(g.stats.time - st.pauseTime0) < 0.05;
        if (d.btnResume) d.btnResume.click();
        st.resumedAt = rs.t;
        st.resumed = g.mode === 'playing' && !visible(d.screenPause);
        st.ph = 'resumed';
      } else if (st.ph === 'resumed' && rs.t - st.resumedAt >= 0.5) {
        st.timeRuns = g.stats.time > st.pauseTime0 + 0.2;
        g.pause();
        if (d.btnPauseRestart) d.btnPauseRestart.click();
        st.restartedAt = rs.t;
        st.restarted = (g.mode === 'climb' || g.mode === 'playing') && g.shift === 1 && g.score === 0;
        st.ph = 'restarted';
      } else if (st.ph === 'restarted' && rs.t - st.restartedAt >= 0.2) {
        if (g.mode === 'climb') g.endClimb();
        st.ph = 'afterRestart';
      } else if (st.ph === 'afterRestart' && rs.t - st.restartedAt >= 0.6) {
        g.pause();
        if (d.btnPauseMenu) d.btnPauseMenu.click();
        st.menuAt = rs.t;
        st.toTitle = g.mode === 'title' && visible(d.screenTitle);
        st.ph = 'menu';
      }
    },
    ended(rs) { return rs.data.ph === 'menu' && rs.t - (rs.data.menuAt || 0) >= 0.3; },
    checks(rs, S) {
      const g = S.game;
      const st = rs.data;
      const d = g.dom || {};
      return [
        chk('Пауза включается и показывает экран паузы', st.escPaused === true, 'paused=' + st.escPaused),
        chk('На паузе время не идёт', st.timeFrozen === true, 'сдвиг времени ' + (st.timeFrozen ? '0' : 'есть')),
        chk('«Продолжить» возвращает в игру', st.resumed === true && st.timeRuns === true, 'resumed=' + st.resumed + ', время идёт=' + st.timeRuns),
        chk('«Заново» начинает забег с 1-й смены', st.restarted === true, 'restarted=' + st.restarted),
        chk('«В меню» возвращает титул', st.toTitle === true && g.mode === 'title', 'mode=' + g.mode),
        chk('Экран паузы скрыт после выхода', d.screenPause.classList.contains('hidden'), 'hidden=' + d.screenPause.classList.contains('hidden')),
      ];
    },
  },
  {
    id: 'flow-guide', group: 'Титул и трейлер', mode: 'normal', ui: 'title', title: 'Титул: справка открывается и закрывается кнопкой и фоном',
    desc: 'На титуле справка «Как играть» открывается, прячет панель кнопок и звук, текст заполнен; закрывается крестиком (звук возвращается) и кликом по затемнению.',
    view: 'game', dur: 3,
    setup(rs, S) {
      const g = S.game;
      g.toMenu();
      g.closeGuide();
      rs.data.ph = 'open';
    },
    tick(rs, dt, S) {
      const g = S.game;
      const d = g.dom || {};
      const visible = (el) => !!(el && !el.classList.contains('hidden'));
      const st = rs.data;
      if (st.ph === 'open' && rs.t >= 0.2) {
        if (d.btnGuide) d.btnGuide.click();
        st.opened = visible(d.screenGuide);
        st.hideControls = !!(d.controlsPanel && d.controlsPanel.classList.contains('hidden'));
        st.hideAudio = !!(d.muteBtn && d.muteBtn.classList.contains('hidden')) && !!(d.musicBtn && d.musicBtn.classList.contains('hidden'));
        const modal = d.screenGuide ? d.screenGuide.querySelector('.modal') : null;
        st.textLen = modal ? (modal.textContent || '').trim().length : 0;
        st.cards = d.screenGuide ? d.screenGuide.querySelectorAll('.guide-card').length : 0;
        st.ph = 'closeBtn';
        st.t1 = rs.t;
      } else if (st.ph === 'closeBtn' && rs.t - st.t1 >= 0.25) {
        if (d.btnGuideClose) d.btnGuideClose.click();
        st.closedByBtn = !visible(d.screenGuide);
        st.audioBack = !!(d.muteBtn && !d.muteBtn.classList.contains('hidden')) && !!(d.musicBtn && !d.musicBtn.classList.contains('hidden'));
        if (d.btnGuide) d.btnGuide.click();
        st.reopened = visible(d.screenGuide);
        st.ph = 'closeBack';
        st.t2 = rs.t;
      } else if (st.ph === 'closeBack' && rs.t - st.t2 >= 0.25) {
        if (d.screenGuide) d.screenGuide.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        st.closedByBackdrop = !visible(d.screenGuide);
        st.audioBack2 = !!(d.muteBtn && !d.muteBtn.classList.contains('hidden'));
        st.ph = 'done';
      }
    },
    ended(rs) { return rs.data.ph === 'done' && rs.t >= 1.0; },
    checks(rs) {
      const st = rs.data;
      return [
        chk('Справка открылась', st.opened === true, 'opened=' + st.opened),
        chk('Панель кнопок и звук скрыты под справкой', st.hideControls === true && st.hideAudio === true, 'кнопки=' + st.hideControls + ', звук=' + st.hideAudio),
        chk('Текст и карточки справки заполнены', st.textLen > 200 && st.cards > 0, 'символов ' + st.textLen + ', карточек ' + st.cards),
        chk('Крестик закрывает справку и возвращает звук', st.closedByBtn === true && st.audioBack === true, 'закрыта=' + st.closedByBtn + ', звук=' + st.audioBack),
        chk('Клик по фону закрывает справку', st.reopened === true && st.closedByBackdrop === true && st.audioBack2 === true, 'открыта снова=' + st.reopened + ', закрыта фоном=' + st.closedByBackdrop),
      ];
    },
  },
  {
    id: 'flow-weather', group: 'Логика', mode: 'normal', title: 'Логика: погода, ночь, боссы и бесконечные смены',
    desc: 'Правила мира: погода не повторяется две смены подряд, селфи только ночью, у боссов своя погода, боссы циклично выходят каждую 3-ю смену только в обычном режиме, имена смен не кончаются.',
    view: 'game', dur: 0.8,
    setup(rs, S) {
      const g = S.game;
      const d = rs.data;
      const seq = [0, 0.01, 0.25, 0.5, 0.75, 0.99];
      d.selfieBad = [];
      let prev = '';
      for (const r of seq) {
        const w = weatherForMode('selfie', 4, '', prev, () => r);
        if (!NIGHT_WEATHERS.has(w)) d.selfieBad.push(w);
        prev = w;
      }
      d.selfieSeen = [];
      for (const r of [0, 0.2, 0.4, 0.6, 0.8, 0.99]) d.selfieSeen.push(weatherForMode('selfie', 4, '', '', () => r));
      d.anyRepeat = [];
      for (let k = 0; k < 30; k++) {
        const a = ALL_WEATHERS[k % ALL_WEATHERS.length];
        const w = weatherForMode('normal', 4, '', a, () => 0.5);
        if (w === a) d.anyRepeat.push(a + '>' + w);
      }
      d.bossWeatherOk = weatherForMode('normal', 6, 'storm', 'sunset', () => 0.4) === 'storm';
      const bosses = (TEXTS.bosses || []).map((b) => b.name);
      d.bossCycleBad = [];
      for (let n = 1; n <= 30; n++) {
        const b = g.bossForShift(n, 'normal');
        const exp = (n >= 3 && n % 3 === 0) ? bosses[Math.floor((n - 3) / 3) % bosses.length] : null;
        if ((b ? b.name : null) !== exp) d.bossCycleBad.push(n + ':' + (b ? b.name : 'null'));
      }
      d.bosses15 = g.bossForShift(15, 'normal') ? g.bossForShift(15, 'normal').name : null;
      d.bosses24 = g.bossForShift(24, 'normal') ? g.bossForShift(24, 'normal').name : null;
      d.bossOther = [];
      for (const m of ['eggs', 'selfie', 'sand', 'poop']) for (const n of [3, 6, 9, 12]) if (g.bossForShift(n, m)) d.bossOther.push(m + ':' + n);
      d.shiftNamesBad = [];
      const names = TEXTS.shifts || [];
      for (let n = 1; n <= 40; n++) { const s = names[(n - 1) % names.length]; if (!s) d.shiftNamesBad.push(String(n)); }
      const savedMode = g.gameMode;
      const savedWeather = g.weather;
      d.modes = [];
      for (const m of ['normal', 'eggs', 'selfie', 'sand', 'poop']) {
        g.gameMode = m;
        g._lastWeather = 'day';
        g.startShift(4, {});
        d.modes.push({ m, weather: g.weather, night: g.night, nightOk: g.night === isNightWeather(g.weather), weatherOk: ALL_WEATHERS.includes(g.weather), selfieNight: m !== 'selfie' || NIGHT_WEATHERS.has(g.weather), poopOk: g.poopsEnabled === (m !== 'selfie' && m !== 'sand'), lastOk: g._lastWeather === g.weather });
      }
      g.gameMode = savedMode;
      g.startShift(1, {});
      d.done = true;
    },
    ended(rs) { return rs.t >= 0.3; },
    checks(rs) {
      const d = rs.data;
      const modesBad = (d.modes || []).filter((x) => !(x.nightOk && x.weatherOk && x.selfieNight && x.poopOk && x.lastOk));
      const modeInfo = (d.modes || []).map((x) => x.m + ':' + x.weather + (x.night ? '/night' : '')).join(', ');
      return [
        chk('Селфи всегда ночью и без повтора погоды', (d.selfieBad || []).length === 0 && d.selfieSeen.includes('night') && d.selfieSeen.includes('storm') && d.selfieSeen.includes('fogNight'), 'погоды селфи ' + d.selfieSeen.join(', ')),
        chk('Погода не повторяется две смены подряд', (d.anyRepeat || []).length === 0, 'повторов ' + (d.anyRepeat || []).length),
        chk('Погода босса сохраняется', d.bossWeatherOk === true, 'bossWeatherOk=' + d.bossWeatherOk),
        chk('Боссы циклично выходят каждую 3-ю смену в обычном режиме', (d.bossCycleBad || []).length === 0 && d.bosses15 && d.bosses24, 'ошибки ' + JSON.stringify(d.bossCycleBad || []) + ', 15=' + d.bosses15 + ', 24=' + d.bosses24),
        chk('В других режимах боссов нет', (d.bossOther || []).length === 0, 'лишние ' + (d.bossOther || []).join(', ')),
        chk('Имена смен не кончаются до 40-й', (d.shiftNamesBad || []).length === 0, 'пустые ' + (d.shiftNamesBad || []).join(', ')),
        chk('Старт смены в каждом режиме ставит корректную погоду и ночь', modesBad.length === 0, modesBad.length ? 'ошибки: ' + modesBad.map((x) => x.m).join(', ') : modeInfo),
      ];
    },
  },
  {
    id: 'flow-endless', group: 'Поток', mode: 'normal', title: 'Поток: бесконечные смены 12 → 13 → 14 → 15 (босс и катсцена)',
    desc: 'После 12-й смены игра продолжается: результат → «Дальше» → перелаз → 13, 14, 15. На 15-й снова выходит первый босс (цикл), катсцена босса показывается один раз, очки растут, оператор держит дистанцию.',
    view: 'game', dur: 26,
    setup(rs, S) {
      const g = S.game;
      g.startShift(12, {});
      g._bossCutsceneSeen = false;
      g.score = 100;
      rs.data.done = [];
      rs.data.scores = [];
      rs.data.cutscenes = [];
      rs.data.ph = 'play';
      rs.data.playAt = 0;
      rs.data.minOp = null;
      rs.data.labels = [];
    },
    tick(rs, dt, S) {
      const g = S.game;
      const d = g.dom || {};
      const visible = (el) => !!(el && !el.classList.contains('hidden'));
      const st = rs.data;
      // В постановочном перелазе оператор лезет рядом с героем, дистанцию меряем в игре
      if (g.player && g.friend && g.mode !== 'climb') {
        const fd = Math.hypot(g.friend.x - g.player.x, g.friend.z - g.player.z);
        if (st.minOp == null || fd < st.minOp) st.minOp = fd;
      }
      if (g.mode === 'playing') {
        if (!st.playAt) st.playAt = rs.t + 0.08;
        if (rs.t >= st.playAt) {
          g.finishShift();
          st.playAt = 0;
          st.ph = 'ending';
        }
      } else if (g.mode === 'result' && !g.ending && visible(d.screenResult) && st.ph !== 'res') {
        st.ph = 'res';
        st.resShift = g.shift;
        st.done.push(g.shift);
        st.scores.push(Math.round(g.score));
        st.labels.push(d.btnNext ? d.btnNext.textContent : '');
        if (g.shift < 15) {
          if (d.btnNext) d.btnNext.click();
          st.ph = 'climb';
        } else {
          st.ph = 'final';
        }
      } else if (g.mode === 'climb' && st.ph === 'climb') {
        g.endClimb();
        st.ph = 'trans';
      } else if (g.mode === 'cutscene' && st.ph === 'trans') {
        st.cutscenes.push({ shift: g.shift, chapter: d.csChapter ? d.csChapter.textContent : '', title: d.csTitle ? d.csTitle.textContent : '', slides: g.cutscene && g.cutscene.slides ? g.cutscene.slides.length : 0, boss: g.bossForShift(g.shift, 'normal') ? g.bossForShift(g.shift, 'normal').name : null });
        g.endCutscene();
        st.ph = 'play';
      } else if (g.mode === 'playing' && st.ph === 'trans') {
        st.ph = 'play';
      }
    },
    ended(rs, S) { return rs.data.ph === 'final' && S.game.shift === 15 && rs.t > 2; },
    checks(rs, S) {
      const g = S.game;
      const d = rs.data;
      const boss15 = g.bossForShift(15, 'normal');
      const cs = d.cutscenes && d.cutscenes[0];
      const scores = d.scores || [];
      const mono = scores.every((v, i) => i === 0 || v >= scores[i - 1]);
      const resVisible = !!(g.dom.screenResult && !g.dom.screenResult.classList.contains('hidden'));
      return [
        chk('Пройдены смены 12, 13, 14, 15', JSON.stringify(d.done) === JSON.stringify([12, 13, 14, 15]), 'пройдено ' + JSON.stringify(d.done)),
        chk('Результат 15-й смены на экране', resVisible && g.mode === 'result' && g.shift === 15, 'mode=' + g.mode + ', shift=' + g.shift + ', visible=' + resVisible),
        chk('Катсцена босса на 15-й смене показана один раз', (d.cutscenes || []).length === 1 && cs && cs.shift === 15 && cs.slides >= 1 && /15/.test(cs.chapter || ''), 'катсцен ' + (d.cutscenes || []).length + ', глава=' + (cs ? cs.chapter : '—') + ', слайдов=' + (cs ? cs.slides : 0)),
        chk('На 15-й вышел босс по циклу (Гена)', !!boss15 && cs && cs.boss === boss15.name, 'босс=' + (cs ? cs.boss : '—') + ', ожидали ' + (boss15 ? boss15.name : '—')),
        chk('Очки растут от смены к смене', scores.length === 4 && mono && scores[3] > scores[0], 'очки ' + JSON.stringify(scores)),
        chk('Кнопка «Дальше» без Enter на всех сменах', (d.labels || []).every((s) => s && !/Enter/i.test(s)), 'подписи ' + JSON.stringify(d.labels)),
        chk('Оператор не ближе OP_MIN_DIST на всём пути', d.minOp == null || d.minOp >= OP_MIN_DIST - 0.002, 'минимум ' + (d.minOp == null ? '—' : d.minOp.toFixed(3)) + ' м'),
        chk('Погода и ночь согласованы', ALL_WEATHERS.includes(g.weather) && g.night === isNightWeather(g.weather), 'погода ' + g.weather + ', night=' + g.night),
      ];
    },
  },
  {
    id: 'selfie-result', group: 'Селфи', mode: 'selfie', title: 'Селфи: фото на экране результата',
    desc: 'После удачной селфи-смены на экране результата показывается финальный кадр (data URL), подпись к кадру и текст лида.',
    view: 'game', dur: 10,
    setup(rs, S) {
      const g = S.game;
      g.startShift(1, {});
      g.stats.selfies = 1;
      g.stats.hitsTaken = 0;
      const photo = g.takeSelfiePhoto();
      g.selfiePhoto = photo;
      rs.data.photoLen = typeof photo === 'string' ? photo.length : 0;
      g.finishShift();
    },
    tick(rs, dt, S) {
      const g = S.game;
      const d = g.dom || {};
      const visible = (el) => !!(el && !el.classList.contains('hidden'));
      if (!rs.data.onResult && g.mode === 'result' && !g.ending && visible(d.screenResult)) {
        rs.data.onResult = true;
        rs.data.photoHidden = !!(d.resPhoto && d.resPhoto.classList.contains('hidden'));
        rs.data.src = d.resPhotoImg ? (d.resPhotoImg.getAttribute('src') || '') : '';
        rs.data.alt = d.resPhotoImg ? (d.resPhotoImg.getAttribute('alt') || '') : '';
        rs.data.lead = d.resLead ? d.resLead.textContent : '';
      }
    },
    ended(rs) { return rs.data.onResult === true && rs.t > 1; },
    checks(rs) {
      const d = rs.data;
      return [
        chk('Смена дошла до результата', d.onResult === true, 'onResult=' + d.onResult),
        chk('Снимок сделан (data URL)', d.photoLen > 1000, 'длина ' + d.photoLen),
        chk('Фото показано на экране результата', d.photoHidden === false && String(d.src).startsWith('data:image'), 'hidden=' + d.photoHidden + ', src=' + String(d.src).slice(0, 30)),
        chk('У фото есть подпись, у результата есть лид', (d.alt || '').length > 0 && (d.lead || '').length > 0, 'alt=' + (d.alt || '') + ', lead=' + (d.lead || '').slice(0, 50)),
      ];
    },
  },
  {
    id: 'egg-break', group: 'Яйца', mode: 'eggs', title: 'Яйца: яйцо сорвалось и разбилось, можно взять следующее',
    desc: 'При падении яйцо разбивается: счётчик яиц уменьшается, яйцо исчезает с лопаты, можно подобрать другое из гнезда; оператор держит дистанцию.',
    view: 'orbit', cam: { yaw: 0.6, radius: 6.0, pitch: 0.3 }, dur: 3,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      resetCombat(g);
      spreadOthers(g, null);
      const e = (g.eggs || []).find((x) => g.eggState(x) === 'nest') || (g.eggs || [])[0];
      rs.data.egg = e;
      rs.data.picked = !!(e && g.pickupEgg(e) && g.carriedEgg);
      rs.data.before = g.eggsLeft ? g.eggsLeft() : -1;
      rs.data.total = g.eggsTotal || (g.eggs || []).length;
      g.breakEgg();
      rs.data.after = g.eggsLeft ? g.eggsLeft() : -1;
      rs.data.carriedAfterBreak = !!g.carriedEgg;
      rs.data.stateAfterBreak = e ? e.state : '';
      rs.data.ph = 'wait';
      rs.data.minOp = null;
    },
    tick(rs, dt, S) {
      const g = S.game;
      if (g.friend && g.player) {
        const f = g.friend;
        const fd = Math.hypot(f.x - g.player.x, f.z - g.player.z);
        if (rs.data.minOp == null || fd < rs.data.minOp) rs.data.minOp = fd;
      }
      if (rs.data.ph === 'wait' && rs.t >= 0.4) {
        const e2 = (g.eggs || []).find((x) => g.eggState(x) === 'nest');
        rs.data.picked2 = !!(e2 && g.pickupEgg(e2) && g.carriedEgg);
        rs.data.ph = 'done';
        rs.data.doneAt = rs.t;
      }
    },
    ended(rs) { return rs.data.ph === 'done' && rs.t - (rs.data.doneAt || 0) >= 0.3; },
    checks(rs, S) {
      const g = S.game;
      const d = rs.data;
      return [
        chk('Яйцо подхвачено из гнезда', d.picked === true, 'picked=' + d.picked),
        chk('Яйцо разбилось и пропало с лопаты', d.picked === true && d.carriedAfterBreak === false && d.stateAfterBreak === 'broken', 'carried=' + d.carriedAfterBreak + ', state=' + d.stateAfterBreak),
        chk('Счётчик яиц уменьшился на одно', d.before > 0 && d.after === d.before - 1, d.before + ' → ' + d.after + ' из ' + d.total),
        chk('Можно взять следующее яйцо', d.picked2 === true && !!g.carriedEgg && g.carriedEgg !== d.egg, 'picked2=' + d.picked2),
        chk('Оператор не ближе OP_MIN_DIST', d.minOp == null || d.minOp >= OP_MIN_DIST - 0.002, 'минимум ' + (d.minOp == null ? '—' : d.minOp.toFixed(3)) + ' м'),
      ];
    },
  },
  {
    id: 'boss-gena-mouth', group: 'Смены', mode: 'normal', title: 'Босс Гена: песок и говно только в открытую пасть',
    desc: 'Гена не берётся ни лопатой, ни брызгами мимо пасти, ни контратакой. Песок в пасть снимает 2 HP, говно — 3 HP; от одного броска босс не убегает.',
    view: 'orbit', cam: { yaw: 0.8, radius: 6.2, pitch: 0.26 }, dur: 0.6,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 3);
      const c = g.crocs.find((x) => x && x.bossId === 'gena') || g.crocs[0];
      spreadOthers(g, c);
      for (const x of g.crocs || []) if (x !== c) { x.sleepy = true; x.photoPacified = true; }
      resetCombat(g);
      setupCrocAt(g, c, 0, 6, 0, { state: 'idle', attackCooldown: 999, noFlee: true, sleepy: false });
      const p = g.player;
      p.x = 0; p.z = 12; p.yaw = 0; p.pitch = -0.07;
      rs.mainCroc = c;
      const d = rs.data;
      d.c = c;
      d.isGena = !!(c.isBoss && c.sandMouthOnly && c.bossId === 'gena');
      d.shovelReason = c.shovelBlockedReason ? c.shovelBlockedReason() : '';
      d.shovelImmune = !!(c.shovelImmune && c.shovelImmune());
      d.counterImmune = !!(c.counterImmune && c.counterImmune());
      d.sandFaceReason = c.sandFaceBlockedReason ? c.sandFaceBlockedReason() : '';
      d.hp0 = c.hp;
      const r1 = c.sandInMouth(false);
      d.r1 = { dmg: (r1 && r1.dmg) || 0, fled: !!(r1 && r1.fled), blocked: !!(r1 && r1.blocked) };
      d.hp1 = c.hp;
      const r2 = c.sandInMouth(true);
      d.r2 = { dmg: (r2 && r2.dmg) || 0, fled: !!(r2 && r2.fled), blocked: !!(r2 && r2.blocked) };
      d.hp2 = c.hp;
      const face = c.sandFace(0, 0, { dmg: 5 });
      d.faceBlocked = !!(face && face.blocked && face.blockReason === 'gena');
      d.hpFace = c.hp;
    },
    tick(rs, dt, S) {
      const g = S.game;
      const c = rs.data.c;
      if (c) { c.attackCooldown = 999; c.noFlee = true; }
      g.keys.w = false; g.keys.a = false; g.keys.s = false; g.keys.d = false;
    },
    ended(rs) { return rs.t >= 0.45; },
    checks(rs) {
      const d = rs.data;
      const G = BOSS_RULES.gena;
      return [
        chk('Это босс Гена (только пасть)', d.isGena === true, `bossId=${d.c ? d.c.bossId : '—'}, sandMouthOnly=${d.c ? !!d.c.sandMouthOnly : false}`),
        chk('Лопата и контратака не берут', d.shovelReason === 'gena' && d.shovelImmune === true && d.counterImmune === true, `лопата=${d.shovelReason || '—'}, immune=${d.shovelImmune}, counterImmune=${d.counterImmune}`),
        chk('Брызги мимо пасти отскакивают', d.sandFaceReason === 'gena' && d.faceBlocked === true && d.hpFace === d.hp2, `причина=${d.sandFaceReason || '—'}, blocked=${d.faceBlocked}, HP ${d.hp2} → ${d.hpFace}`),
        chk('Песок в пасть снимает 2 HP', d.r1.dmg === G.sandMouthDamage && d.hp0 - d.hp1 === G.sandMouthDamage && d.r1.fled === false, `урон ${d.r1.dmg}, HP ${d.hp0} → ${d.hp1}, сбежал=${d.r1.fled}`),
        chk('Говно в пасть снимает 3 HP', d.r2.dmg === G.poopMouthDamage && d.hp1 - d.hp2 === G.poopMouthDamage && d.r2.fled === false, `урон ${d.r2.dmg}, HP ${d.hp1} → ${d.hp2}, сбежал=${d.r2.fled}`),
        chk('Гена жив после двух бросков', d.hp2 > 0, `HP ${d.hp2}`),
      ];
    },
  },
  {
    id: 'night-noise', group: 'Смены', mode: 'normal', title: 'Ночь: шум будит спящего в радиусе шага, потом погоня',
    desc: 'Спящий крокодил не слышит шум дальше NIGHT.noiseStep: остаётся спать. Шум ближе радиуса поднимает его: сначала просыпается (stir), через stirTime бросается в погоню.',
    view: 'orbit', cam: { yaw: 0.85, radius: 6.0, pitch: 0.3 }, dur: 2.6,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setWeather(g, 'night');
      const c = g.crocs[0];
      spreadOthers(g, c);
      for (const x of g.crocs || []) if (x !== c) { x.sleepy = true; x.photoPacified = true; }
      resetCombat(g);
      setupCrocAt(g, c, 0, 8, 0, { state: 'idle', attackCooldown: 999, noFlee: true, sleepy: true });
      const p = g.player;
      p.x = 0; p.z = 15; p.yaw = 0; p.pitch = -0.07;
      g.crocGrace = 0;
      rs.mainCroc = c;
      Object.assign(rs.data, { c, farState: null, nearState: null, nearAt: null, chaseAt: null, chaseAfter: null, sawStir: false });
    },
    tick(rs, dt, S) {
      const g = S.game;
      const d = rs.data;
      const c = d.c;
      if (!c) return;
      g.crocGrace = 0;
      g.keys.w = false; g.keys.a = false; g.keys.s = false; g.keys.d = false;
      c.attackCooldown = 999;
      if (d.farAt == null && rs.t >= 0.15) {
        d.farAt = rs.t;
        // Точка шума в 4.0 м от крокодила: дальше радиуса шага 3.4 м — он не должен очнуться
        g.emitNoise(0, 4.0, NIGHT.noiseStep);
        d.farState = c.state;
      }
      if (d.farAt != null && d.nearAt == null && rs.t >= d.farAt + 0.15) {
        d.nearAt = rs.t;
        // Точка шума в 3.0 м: ближе радиуса шага — крокодил должен насторожиться
        g.emitNoise(0, 5.0, NIGHT.noiseStep);
        d.nearState = c.state;
      }
      if (c.state === 'stir') d.sawStir = true;
      if (c.state === 'chase' && d.chaseAt == null && d.nearAt != null) {
        d.chaseAt = rs.t;
        d.chaseAfter = rs.t - d.nearAt;
      }
    },
    ended(rs) { return rs.data.chaseAt != null && rs.t - rs.data.chaseAt >= 0.15; },
    checks(rs, S) {
      const g = S.game;
      const d = rs.data;
      const c = d.c;
      return [
        chk('Наступила ночь', g.night === true && g.weather === 'night', `night=${g.night}, weather=${g.weather}`),
        chk('Дальний шум не разбудил', d.farState === 'idle', `после шума в 4.0 м: state=${d.farState}`),
        chk('Шум ближе радиуса поднял крокодила', d.nearState === 'stir' && d.sawStir === true, `после шума в 3.0 м: state=${d.nearState}, stir=${d.sawStir}`),
        chk('Через stirTime крокодил бросился в погоню', d.chaseAt != null && d.chaseAfter >= NIGHT.stirTime * 0.8 && d.chaseAfter <= NIGHT.stirTime + 0.4, `погоня через ${d.chaseAfter == null ? '—' : d.chaseAfter.toFixed(2)} с (stirTime ${NIGHT.stirTime})`),
        chk('Герой не укушен', (rs.player.hpMin ?? 99) >= (rs.player.hpStart ?? 0) && (!c || c.state !== 'lunge'), `HP ${rs.player.hpStart} → ${rs.player.hpLast}, state=${c ? c.state : '—'}`),
      ];
    },
  },
  {
    id: 'selfie-silent-steps', group: 'Селфи', mode: 'selfie', title: 'Селфи: шаги героя бесшумны, спящий не просыпается',
    desc: 'Ночное селфи: герой обходит спящего крокодила по кругу в паре метров. Шаги в селфи не излучают шум, спящий не просыпается, QTE и укусов нет.',
    view: 'orbit', cam: { yaw: 0.9, radius: 5.6, pitch: 0.34 }, dur: 6,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setWeather(g, 'night');
      const c = setupSelfie(rs, S);
      if (!c) return;
      for (const x of g.crocs || []) if (x !== c) { x.sleepy = true; x.photoPacified = true; }
      g.crocGrace = 999;
      const p = g.player;
      // Герой на окружности вокруг спящего, лицом по касательной — как при обходе
      p.x = c.x + 2.65;
      p.z = c.z;
      p.yaw = Math.atan2(-(p.z - c.z), (p.x - c.x));
      if (!g.__noiseOrig) {
        g.__noiseOrig = g.emitNoise;
        g.emitNoise = function (x, z, radius, ...rest) {
          const pr = g.__noiseProbe;
          if (pr) {
            pr.all += 1;
            if (Math.abs(radius - NIGHT.noiseStep) < 0.05) pr.step += 1;
          }
          return g.__noiseOrig.call(g, x, z, radius, ...rest);
        };
      }
      g.__noiseProbe = { all: 0, step: 0 };
      Object.assign(rs.data, {
        c, wakeAt: null, wakeState: '', qteSeen: false, path: 0, px: null, pz: null,
        minR: 99, maxR: 0, walkUntil: 5.0, R: 2.9, look: 0.42,
      });
    },
    tick(rs, dt, S) {
      const g = S.game;
      const d = rs.data;
      const p = g.player;
      const c = d.c;
      if (!c || !p) return;
      g.crocGrace = 999;
      g.keys.a = false; g.keys.s = false; g.keys.d = false;
      if (!d.wakeAt && !c.isSleeping()) { d.wakeAt = rs.t; d.wakeState = c.state; }
      if (g.qte && !d.qteSeen) d.qteSeen = true;
      const r = Math.hypot(p.x - c.x, p.z - c.z);
      if (rs.t > 0.05 && rs.t <= d.walkUntil + 0.05) { d.minR = Math.min(d.minR, r); d.maxR = Math.max(d.maxR, r); }
      if (d.px != null) d.path += Math.hypot(p.x - d.px, p.z - d.pz);
      d.px = p.x; d.pz = p.z;
      if (rs.t <= d.walkUntil) {
        const ang = Math.atan2(p.x - c.x, p.z - c.z);
        const la = ang + d.look;
        const tx = c.x + Math.sin(la) * d.R;
        const tz = c.z + Math.cos(la) * d.R;
        p.yaw = Math.atan2(-(tx - p.x), -(tz - p.z));
        p.pitch = -0.07;
        g.keys.w = true;
      } else {
        g.keys.w = false;
      }
    },
    ended(rs) { return rs.t >= 5.1; },
    checks(rs, S) {
      const g = S.game;
      const d = rs.data;
      const c = d.c;
      const pr = g.__noiseProbe || { all: 0, step: 0 };
      return [
        chk('Режим селфи и ночь', g.gameMode === 'selfie' && g.night === true, `gameMode=${g.gameMode}, night=${g.night}`),
        chk('Спящий не проснулся от шагов рядом', d.wakeAt == null && !!c && c.isSleeping(), `wakeAt=${d.wakeAt == null ? '—' : d.wakeAt.toFixed(2) + ' с (' + d.wakeState + ')'}, state=${c ? c.state : '—'}, sleepy=${c ? c.sleepy : '—'}`),
        chk('Герой реально обошёл крокодила по кругу', d.path >= 15 && d.minR >= 2.2 && d.maxR <= 3.1, `путь ${d.path.toFixed(1)} м, радиус ${d.minR.toFixed(2)}–${d.maxR.toFixed(2)} м`),
        chk('Шаги в селфи не излучают шум', pr.step === 0, `вызовов шума шага: ${pr.step} (всего emitNoise: ${pr.all})`),
        chk('QTE и укусов нет', d.qteSeen === false && (rs.player.hpMin ?? 99) >= (rs.player.hpStart ?? 0), `QTE=${d.qteSeen}, HP ${rs.player.hpStart} → ${rs.player.hpLast}`),
      ];
    },
  },
  {
    id: 'cctv-raw', group: 'Ракурсы', mode: 'normal', clipCam: 'cctv', title: 'Камера наблюдения: вертикальный сырой кадр с артефактами CCTV',
    desc: 'Ролик пишется с камеры наблюдения: вертикальный чёрно-белый кадр 9:16 (ночью ИК-режим с лёгкой прозеленью) с мягкими артефактами CCTV — слабое зерно матрицы, тонкие строки развёртки, редкие блочные артефакты, лёгкое дрожание строк, редкие срывы и потери сигнала, виньетка, полоса синхронизации, слабое мерцание, мигающая метка REC, номер камеры и часы. Камера медленно доворачивается за героем только по горизонтали (PTZ), наклон зафиксирован, и осторожно наезжает, когда герой далеко. Снизу одна подпись на всю запись, выбранная при старте. Звук глухой, будто издалека, с тихим гулом линии. Монтажа нет: стикеров, конфетти, эмодзи, вспышек и субтитров оператора нет. Запись идёт в реальном времени.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 4.2,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      const c = setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: 0, facing: 'toward', qte: true });
      rs.data.c = c;
      rs.data.probed = false;
    },
    tick(rs, dt, S) {
      const g = S.game;
      const rec = g.recorder;
      const c = rs.data.c;
      if (c) { c.attackCooldown = 999; c.noFlee = true; }
      if (!rs.data.probed && rs.t >= 0.35 && rec && rec.recording) {
        rs.data.probed = true;
        // Пытаемся устроить монтаж и реплику: камера наблюдения должна всё это отбросить
        rec.pulse(1.1, '#ff2d55', 'crit');
        rec.pulse(0.9, '#ffe600', 'win');
        rec.showLine('Проверка субтитра оператора', '', 1.2);
        rs.data.lineNull = rec._line === null;
        // Одна подпись на всю запись: запоминаем её на старте и сверяем в конце
        rs.data.cap0 = rec._cctvCaption || '';
        // Звук записи в наблюдении должен идти по «глухому» тракту (lowpass/highpass + тихий гул)
        const cap = g.sound && g.sound.capture;
        rs.data.soundCctv = !!(cap && cap.cctv === true && cap.lp && cap.hp && cap.hiss);
      }
    },
    ended(rs, S) { return (rs.qte.counterHit && !S.game.qte && rs.t > 1.8) || rs.t >= 4.0; },
    checks(rs, S) {
      const g = S.game;
      const d = rs.data;
      const rec = g.recorder;
      return [
        chk('Ракурс — камера наблюдения', g.clipCam === 'cctv' && !!rec && rec.clipCam === 'cctv', `clipCam=${g.clipCam}, recorder=${rec ? rec.clipCam : '—'}`),
        chk('Сырые кадры идут в ролик в реальном времени', rs.probe.cctvFrames > 10 && rs.probe.captures > 10 && rs.rec.frames > 10, `кадров наблюдения ${rs.probe.cctvFrames}, захватов ${rs.probe.captures}, кадров записи ${rs.rec.frames}`),
        chk('Одна подпись на всю запись есть и не меняется', !!rs.probe.caption && rs.probe.caption === d.cap0 && !!rec && rec._cctvCaption === d.cap0, `подпись «${rs.probe.caption || '—'}», на старте «${d.cap0 || '—'}»`),
        chk('Авто-зум камеры осторожный: FOV в пределах и меняется плавно', rs.probe.cctvFovMin !== undefined && rs.probe.cctvFovMin >= 59.9 && rs.probe.cctvFovMax <= 88.1, `FOV ${Number(rs.probe.cctvFovMin || 0).toFixed(1)}…${Number(rs.probe.cctvFovMax || 0).toFixed(1)}°`),
        chk('PTZ-камера ходит только по горизонтали и в пределах лимита', rs.probe.cctvYawMin !== undefined && Math.abs(rs.probe.cctvYawMin) <= 0.44 && Math.abs(rs.probe.cctvYawMax) <= 0.44 && Math.abs(rs.probe.cctvPitchMin ?? 1) < 1e-6 && Math.abs(rs.probe.cctvPitchMax ?? 1) < 1e-6, `yaw ${Number(rs.probe.cctvYawMin || 0).toFixed(3)}…${Number(rs.probe.cctvYawMax || 0).toFixed(3)} рад, pitch ${Number(rs.probe.cctvPitchMin || 0).toFixed(3)}…${Number(rs.probe.cctvPitchMax || 0).toFixed(3)} рад`),
        chk('Звук записи глухой, как из камеры наблюдения', d.soundCctv === true, `глухой тракт=${d.soundCctv === true}`),
        chk('Субтитр оператора подавлен', d.probed === true && d.lineNull === true && !!rec && rec._line === null, `проверено=${d.probed}, lineNull=${d.lineNull}, _line=${rec && rec._line ? 'есть' : 'нет'}`),
        chk('Монтажа нет: ни стикеров, ни конфетти, ни эмодзи, ни вспышек', !!rec && rec._stamps.length === 0 && rec._confetti.length === 0 && (rec._emojiBursts || []).length === 0 && (rs.probe.flashMax || 0) === 0, `стикеров ${rec ? rec._stamps.length : '—'}, конфетти ${rec ? rec._confetti.length : '—'}, эмодзи ${rec ? (rec._emojiBursts || []).length : '—'}, вспышка ${rs.probe.flashMax || 0}`),
        chk('Кадр вертикальный 9:16', !!rec && rec.h > rec.w && Math.abs(rec.w / rec.h - 9 / 16) < 0.01, rec ? `${rec.w}×${rec.h}` : '—'),
        chk('Артефакты CCTV рисуются в каждом кадре', (rs.probe.cctvFx || 0) > 0 && rs.probe.cctvSize === `${rec.w}x${rec.h}`, `кадров с артефактами ${rs.probe.cctvFx || 0}, размер ${rs.probe.cctvSize || '—'}`),
        chk('Запись без слоу-мо и стоп-кадров', rs.rec.frames > 0 && rs.rec.slowFrames === 0 && rs.rec.freezeFrames === 0 && rs.rec.minRatio > 0.999, `слоу-кадров ${rs.rec.slowFrames}, стоп-кадров ${rs.rec.freezeFrames}, min ratio ${Number.isFinite(rs.rec.minRatio) ? rs.rec.minRatio.toFixed(3) : '—'}`),
      ];
    },
  },
  {
    id: 'cinema-cuts', group: 'Ракурсы', mode: 'normal', clipCam: 'cinema', title: 'Кинокамера: супер-ракурсы, слоу-мо и QTE как в жизни, без субтитров',
    desc: 'Ролик снимается кинокамерой: планы сменяются каждые ~2.4 с (низ, облёт, кран, морда, наезд, общий). Запись идёт, но игра работает как обычно: QTE со слоу-мо и контратакой, монтажные стикеры остаются. Друг-оператор и вид от первого лица в кадр не попадают, субтитры оператора подавлены.',
    view: 'orbit', cam: { yaw: 0.78, radius: 5.6, pitch: 0.26 }, dur: 6.6,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      const c = setupLunge(rs, S, g.crocs[0], { dist: 2.8, attYaw: 0, facing: 'toward', qte: true });
      rs.data.c = c;
      rs.data.probedLine = false;
      rs.data.pulseOk = false;
    },
    tick(rs, dt, S) {
      const g = S.game;
      const rec = g.recorder;
      const c = rs.data.c;
      if (c) { c.attackCooldown = 999; c.noFlee = true; }
      if (!rec || !rec.recording) return;
      if (!rs.data.probedLine && rs.t >= 0.3) {
        rs.data.probedLine = true;
        rec.showLine('Проверка субтитра оператора', '', 1.2);
        rs.data.lineNull = rec._line === null;
      }
      if (!rs.data.pulseOk && rs.t >= 0.45) {
        rs.data.pulseOk = true;
        const seq0 = rec._hitSeq || 0;
        const st0 = rec._stamps ? rec._stamps.length : 0;
        g.clipPulse(1.0, '#ffe600', 'crit');
        rs.data.stickerAdded = (rec._hitSeq || 0) > seq0 && (rec._stamps ? rec._stamps.length : 0) >= Math.min(1, st0 + 1);
      }
    },
    ended(rs, S) { return (rs.qte.counterHit && !S.game.qte && rs.t >= 5.3) || rs.t >= 6.5; },
    checks(rs, S) {
      const g = S.game;
      const d = rs.data;
      const rec = g.recorder;
      const out = lungeQteChecks(rs, S);
      const shots = rs.probe.cineShots || [];
      out.unshift(
        chk('Ракурс — кинокамера', g.clipCam === 'cinema' && !!rec && rec.clipCam === 'cinema', `clipCam=${g.clipCam}, recorder=${rec ? rec.clipCam : '—'}`),
        chk('Игра идёт как обычно: слоу-мо сохраняется', g.recLive() === false && rs.slow.frames > 0, `recLive=${g.recLive()}, кадров слоу-мо ${rs.slow.frames}, супер ${rs.slow.superFrames}`),
      );
      out.push(
        chk('Планы кинокамеры сменяются', rs.probe.cineFrames > 0 && shots.length >= 3 && new Set(shots).size > 1, `кадров ${rs.probe.cineFrames}, планы: ${shots.join(', ') || '—'}, последний ${rs.probe.cineShot || '—'}`),
        chk('Субтитры оператора подавлены', d.probedLine === true && d.lineNull === true && !!rec && rec._line === null, `проверено=${d.probedLine}, lineNull=${d.lineNull}, _line=${rec && rec._line ? 'есть' : 'нет'}`),
        chk('Монтажный импульс остался на месте', d.pulseOk === true && d.stickerAdded === true && (rs.probe.flashMax || 0) > 0, `pulse=${d.pulseOk}, стикер=${d.stickerAdded}, макс. засветка ${(rs.probe.flashMax || 0).toFixed(3)}`),
        chk('В кадре только герой без друга-оператора и вида от первого лица', rs.probe.friendHidden === true && rs.probe.avatarShown === true && rs.probe.viewmodelShown === false, `друг скрыт=${rs.probe.friendHidden}, герой виден=${rs.probe.avatarShown}, viewmodel=${rs.probe.viewmodelShown}`),
        chk('Кадры ролика захватываются без записи по законам игры', rs.probe.cineFrames > 0 && rs.probe.captures > 0 && rs.rec.frames === 0, `кадров кинокамеры ${rs.probe.cineFrames}, захватов ${rs.probe.captures}, кадров записи ${rs.rec.frames}`),
      );
      return out;
    },
  },
  // ---------------- Истина (TRUTH.md) ----------------
  {
    id: 'truth-photo-cam', group: 'TRUTH', mode: 'normal', ui: 'title',
    title: 'TRUTH п.2: в «Фото» выбор камеры недоступен',
    desc: 'В режиме «Фото» (селфи) запись не ведётся, поэтому все кнопки выбора того, кто держит съёмку, отключены и не переключают камеру. В обычном режиме выбор снова доступен.',
    view: 'game', dur: 1.4,
    setup(rs, S) {
      const g = S.game;
      g.toMenu();
      rs.data = { origCam: g.clipCam, origMode: g.gameMode, ph: 'selfie' };
      g.gameMode = 'selfie';
      g.renderModePicker();
    },
    tick(rs, dt, S) {
      const g = S.game;
      const st = rs.data;
      const box = g.dom && g.dom.clipCamPicker;
      const btns = box ? Array.from(box.querySelectorAll('.clip-cam-chip')) : [];
      if (st.ph === 'selfie' && rs.t >= 0.2) {
        st.chips = btns.length;
        st.allDisabled = btns.length > 0 && btns.every((b) => b.disabled === true && b.getAttribute('aria-disabled') === 'true' && b.classList.contains('is-disabled'));
        st.noneActive = btns.every((b) => !b.classList.contains('is-active') && b.getAttribute('aria-checked') === 'false');
        st.availInSelfie = ['operator', 'head', 'cctv', 'cinema'].filter((id) => g.isClipCamAvailable(id));
        const before = g.clipCam;
        const target = btns.find((b) => b.dataset.clipCam && b.dataset.clipCam !== before) || btns[0];
        if (target) target.click();
        st.camBeforeClick = before;
        st.camAfterClick = g.clipCam;
        st.clickTarget = target ? target.dataset.clipCam : '';
        g.gameMode = 'normal';
        g.renderModePicker();
        st.ph = 'normal';
      } else if (st.ph === 'normal' && rs.t >= 0.7) {
        const b2 = box ? Array.from(box.querySelectorAll('.clip-cam-chip')) : [];
        st.normalEnabled = b2.length > 0 && b2.every((b) => b.disabled === false && b.getAttribute('aria-disabled') === 'false');
        st.normalAvail = ['operator', 'head', 'cctv', 'cinema'].every((id) => g.isClipCamAvailable(id));
        g.gameMode = st.origMode || 'normal';
        g.renderModePicker();
        g.clipCam = st.origCam || 'operator';
        if (g.recorder && typeof g.recorder.setClipCam === 'function') { try { g.recorder.setClipCam(g.clipCam); } catch { /* нет рекордера */ } }
        if (typeof g.updateClipCamBtn === 'function') g.updateClipCamBtn();
        st.ph = 'done';
      }
    },
    ended(rs) { return rs.data.ph === 'done' && rs.t >= 1.0; },
    checks(rs) {
      const st = rs.data;
      return [
        chk('4 кнопки выбора камеры в «Фото» отключены', st.allDisabled === true && st.chips === 4, `кнопок ${st.chips}, disabled=${st.allDisabled}`),
        chk('В «Фото» ни одна камера не подсвечена', st.noneActive === true, `активных нет=${st.noneActive}`),
        chk('В «Фото» выбор камеры запрещён в логике', Array.isArray(st.availInSelfie) && st.availInSelfie.length === 0, `доступно: ${(st.availInSelfie || []).join(',') || 'ничего'}`),
        chk('Клик по кнопке камеры в «Фото» не переключает камеру', !!st.camBeforeClick && st.camAfterClick === st.camBeforeClick, `камера ${st.camBeforeClick} → ${st.camAfterClick} (клик по ${st.clickTarget})`),
        chk('В обычном режиме выбор камеры снова доступен', st.normalEnabled === true && st.normalAvail === true, `кнопки активны=${st.normalEnabled}, логика=${st.normalAvail}`),
      ];
    },
  },
  {
    id: 'truth-default-cam', group: 'TRUTH', mode: 'normal', ui: 'title',
    title: 'TRUTH п.3: по умолчанию снимает кореш',
    desc: 'Без сохранённого выбора камера ролика — «кореш» (operator): пустое или битое значение в localStorage даёт operator, сохранённый выбор уважается, на титуле подсвечен именно «кореш».',
    view: 'game', dur: 0.8,
    setup(rs, S) {
      const g = S.game;
      const key = 'krokopata.clipcam.v1';
      let saved = null;
      try { saved = localStorage.getItem(key); } catch { /* приватный режим */ }
      const st = rs.data = { saved, key, ph: 'done' };
      try { localStorage.removeItem(key); } catch {}
      st.loadEmpty = g.loadClipCam();
      try { localStorage.setItem(key, 'что-попало'); } catch {}
      st.loadGarbage = g.loadClipCam();
      try { localStorage.setItem(key, 'cctv'); } catch {}
      st.loadCctv = g.loadClipCam();
      try { localStorage.setItem(key, 'head'); } catch {}
      st.loadHead = g.loadClipCam();
      try { if (saved === null) localStorage.removeItem(key); else localStorage.setItem(key, saved); } catch {}
      st.origCam = g.clipCam;
      g.clipCam = 'operator';
      if (g.recorder && typeof g.recorder.setClipCam === 'function') { try { g.recorder.setClipCam('operator'); } catch { /* нет рекордера */ } }
      if (typeof g.updateClipCamBtn === 'function') g.updateClipCamBtn();
      const box = g.dom && g.dom.clipCamPicker;
      const btns = box ? Array.from(box.querySelectorAll('.clip-cam-chip')) : [];
      const active = btns.filter((b) => b.classList.contains('is-active'));
      const opBtn = btns.find((b) => b.dataset.clipCam === 'operator');
      st.activeCount = active.length;
      st.activeCam = active[0] ? active[0].dataset.clipCam : '';
      st.opLabel = opBtn ? opBtn.textContent.trim() : '';
      st.expectOpLabel = TEXTS.title.clipCamOperator;
      st.recCam = g.recorder ? g.recorder.clipCam : '';
    },
    ended(rs) { return rs.t >= 0.3; },
    checks(rs) {
      const st = rs.data;
      return [
        chk('Без сохранённого выбора камера — «кореш» (operator)', st.loadEmpty === 'operator', `loadClipCam() = ${st.loadEmpty}`),
        chk('Битое значение в localStorage не ломает выбор — «кореш»', st.loadGarbage === 'operator', `loadClipCam('что-попало') = ${st.loadGarbage}`),
        chk('Сохранённый выбор игрока не перетирается', st.loadCctv === 'cctv' && st.loadHead === 'head', `cctv → ${st.loadCctv}, head → ${st.loadHead}`),
        chk('На титуле подсвечен «кореш»', st.activeCount === 1 && st.activeCam === 'operator', `активных ${st.activeCount}, выбран ${st.activeCam || '—'}`),
        chk('Подпись активной камеры — «Кореш»', st.opLabel === st.expectOpLabel && /Кореш/.test(st.opLabel || ''), `кнопка: «${st.opLabel}», ожидалось «${st.expectOpLabel}»`),
        chk('Рекордер по умолчанию снимает с камеры кореша', st.recCam === 'operator', `recorder.clipCam = ${st.recCam}`),
      ];
    },
  },
  {
    id: 'truth-sky-seam', group: 'TRUTH', mode: 'normal', ui: 'title',
    title: 'TRUTH п.4: небо бесшовное (шов азимута)',
    desc: 'Небо — цельная сфера без текстур. Рендерим небо камерой точно в направлении шва азимута (atan(d.x, d.z) = ±π), солнце для замера уводим в сторону, и сравниваем скачок между соседними колонками прямо на шве с обычным скачком между колонками по кадру: шов не должен выделяться.',
    view: 'game', dur: 0.6,
    setup(rs, S) {
      const g = S.game;
      g.toMenu();
      const sky = g.world && g.world.sky;
      const geo = sky && sky.geometry;
      const mat = sky && sky.material;
      rs.data.skyGeo = geo ? geo.type : '';
      rs.data.hasMap = !!(mat && mat.map);
      rs.data.seam = measureSkySeam(g);
    },
    ended(rs) { return rs.t >= 0.3; },
    checks(rs) {
      const d = rs.data;
      const m = d.seam || {};
      const okM = m.error == null;
      return [
        chk('Небо — цельная сфера без текстурных швов', d.skyGeo === 'SphereGeometry' && d.hasMap === false, `геометрия ${d.skyGeo || '—'}, текстура=${d.hasMap ? 'есть' : 'нет'}`),
        chk('Небо отрисовалось для замера', okM && m.w === 256 && m.h === 96, okM ? `кадр ${m.w}×${m.h}` : `ошибка: ${m.error}`),
        chk('Колонки по обе стороны шва азимута сходятся без скачка', okM && m.seamDiff <= Math.max(m.colMax, 0.4) + 0.3, okM ? `скачок на шве ${m.seamDiff.toFixed(2)} из 255, типичный между колонками ${m.colMedian.toFixed(2)}, макс. ${m.colMax.toFixed(2)}` : '—'),
        chk('На небе есть облачный рисунок, а не ровная заливка', okM && m.contrast > 8, okM ? `контраст ${m.contrast.toFixed(0)} из 255` : '—'),
      ];
    },
  },
  {
    id: 'truth-crocs-roam', group: 'TRUTH', mode: 'normal', ui: 'title',
    title: 'TRUTH п.5: крокодилы заняты делом, не топчутся и не налезают друг на друга',
    desc: 'На титуле в вольере много крокодилов. За 14 секунд каждый реально переползает на новое место к достижимой цели (не в пруд и не за забор), нет кадров «шага на месте» и залипания дольше 0.8 с, цели иногда достигаются. Попарные расстояния не меньше дистанции расталкивания: крокодилы не влезают друг в друга и не дёргаются кадр от кадра.',
    view: 'game', dur: 14,
    setup(rs, S) {
      const g = S.game;
      g.toMenu();
      rs.data.cr = crocTrackStart(g);
    },
    tick(rs, dt, S) {
      const cr = rs.data.cr;
      if (!cr || !cr.track) return;
      crocTrackTick(cr, dt);
    },
    ended(rs, S) {
      return rs.t >= 14 || !S.game.crocs || S.game.crocs.length === 0;
    },
    checks(rs) {
      const cr = rs.data.cr || {};
      const tr = cr.track || [];
      const n = tr.length;
      const moved = tr.map((t) => Math.hypot(t.c.x - t.x0, t.c.z - t.z0));
      const minMoved = moved.length ? Math.min(...moved) : 0;
      const maxMoved = moved.length ? Math.max(...moved) : 0;
      const moved08 = moved.filter((m) => m > 0.8).length;
      const paths = tr.map((t) => t.path || 0);
      const minPath = paths.length ? Math.min(...paths) : 0;
      const maxPath = paths.length ? Math.max(...paths) : 0;
      const fake = tr.reduce((s, t) => s + t.fakeFrames, 0);
      const movingSum = tr.reduce((s, t) => s + t.movingFrames, 0);
      const maxStill = tr.length ? Math.max(...tr.map((t) => t.maxGoalStill)) : 0;
      const invalid = tr.reduce((s, t) => s + t.invalidGoalFrames, 0);
      const reaches = tr.reduce((s, t) => s + t.reach, 0);
      const goals = tr.filter((t) => t.hadGoal).length;
      return [
        chk('В вольере много крокодилов', n >= 9, `крокодилов ${n}`),
        chk('Каждый крокодил реально переполз на новое место', n > 0 && minPath > 0.6 && moved08 >= Math.min(n, 8), `пройдено ${minPath.toFixed(2)}…${maxPath.toFixed(2)} м, сдвиг ${minMoved.toFixed(2)}…${maxMoved.toFixed(2)} м, больше 0.8 м у ${moved08} из ${n}`),
        chk('Нет кадров «шага на месте»', movingSum > 0 && fake === 0, `кадров движения ${movingSum}, шагов без продвижения ${fake}`),
        chk('Крокодил не упирается в препятствие дольше 0.8 с', goals > 0 && maxStill <= 0.85, `цели были у ${goals} из ${n}, макс. упор ${maxStill.toFixed(2)} с`),
        chk('Все цели прогулок достижимы (не в пруду и не за забором)', invalid === 0, `недостижимых целей ${invalid}`),
        chk('Цели прогулок реально достигаются', reaches >= 1, `достигнуто целей: ${reaches}`),
        ...crocSepChecks(cr),
      ];
    },
  },
  {
    id: 'truth-crocs-game', group: 'TRUTH', mode: 'normal',
    title: 'TRUTH п.5: в игре крокодилы тоже заняты своими делами и не мешают друг другу',
    desc: 'Обычная дневная смена: герой стоит в дальнем углу вольера, агро выключено. Крокодилы живут своей жизнью — бродят, отдыхают, осматриваются; каждый находит достижимую цель, нет «шага на месте», налезаний и дёрганья, а состояния и прогулки реально сменяются.',
    view: 'orbit', cam: { yaw: 0.4, radius: 17, pitch: 0.95 }, dur: 10,
    setup(rs, S) {
      const g = S.game;
      g.gameMode = 'normal';
      // Смена с большим числом крокодилов, чтобы стая точно разбрелась по вольеру
      restartShift(g, 12);
      resetCombat(g);
      // Погода смены случайная: для проверки прогулок фиксируем день, иначе
      // в ночной смене крокодилы честно спят и проверка «жизни» была бы случайной
      setWeather(g, 'day');
      for (const c of g.crocs || []) c.sleepy = false;
      // Герой стоит в дальнем углу вольера: крокодилы вдалеке от него живут своей жизнью
      const p = g.player;
      let best = { x: 0, z: 10.5, far: -1 };
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const x = Math.sin(a) * 16.5;
        const z = Math.cos(a) * 16.5;
        if (Math.hypot(x - ARENA.pool.x, z - ARENA.pool.z) < ARENA.pool.r + 1.5) continue;
        let far = 0;
        for (const c of g.crocs || []) if (Math.hypot(c.x - x, c.z - z) > 13.5) far++;
        if (far > best.far) best = { x, z, far };
      }
      p.x = best.x;
      p.z = best.z;
      rs.data.cr = crocTrackStart(g);
    },
    tick(rs, dt, S) {
      const g = S.game;
      g.crocGrace = 999;
      if (rs.data.cr) crocTrackTick(rs.data.cr, dt);
    },
    ended(rs, S) { return rs.t >= 10 || !S.game.crocs || S.game.crocs.length === 0; },
    checks(rs, S) {
      const g = S.game;
      const cr = rs.data.cr || {};
      const tr = cr.track || [];
      const n = tr.length;
      const moved = tr.map((t) => Math.hypot(t.c.x - t.x0, t.c.z - t.z0));
      const maxMoved = moved.length ? Math.max(...moved) : 0;
      const moved05 = moved.filter((m) => m > 0.5).length;
      const fake = tr.reduce((s, t) => s + t.fakeFrames, 0);
      const movingSum = tr.reduce((s, t) => s + t.movingFrames, 0);
      const invalid = tr.reduce((s, t) => s + t.invalidGoalFrames, 0);
      const reaches = tr.reduce((s, t) => s + t.reach, 0);
      const states = cr.statesSeen || [];
      return [
        chk('В игре крокодилы есть и игра идёт', g.mode === 'playing' && n >= 6, `режим ${g.mode}, крокодилов ${n}`),
        chk('Крокодилы в игре переползают и живут своей жизнью', moved05 >= 2 && movingSum > 0, `сместились больше 0.5 м: ${moved05} из ${n} (макс. ${maxMoved.toFixed(2)} м), кадров движения ${movingSum}`),
        chk('Нет «шага на месте» и недостижимых целей', fake === 0 && invalid === 0, `шагов без продвижения ${fake}, недостижимых целей ${invalid}`),
        chk('Состояния крокодилов сменяются, в том числе прогулка', states.includes('idle') && (reaches >= 1 || movingSum > 0), `состояния: ${states.join(', ') || '—'}, достигнуто целей ${reaches}`),
        ...crocSepChecks(cr),
      ];
    },
  },
  {
    id: 'truth-pier', group: 'TRUTH', mode: 'normal', ui: 'title',
    title: 'TRUTH п.6: мостик раздолбанный, но проходимый, по оси, без перил и верёвок',
    desc: 'Проверяем мостик у пруда: по радиальной оси пруда, 14 досок разной длины, оттенка и высоты, заметные щели, перекосы, трещины, сколы и заплаты, пара досок короче и сбита в сторону; при этом щели не шире 9 см, доски не налезают друг на друга, две ступеньки на месте, сваи только под настилом, ничего не торчит выше настила (нет перил, стоек, верёвок), только дерево окружения.',
    view: 'game', dur: 0.6,
    setup(rs, S) {
      const g = S.game;
      g.toMenu();
      rs.data.pier = measurePier(g, THREE);
    },
    ended(rs) { return rs.t >= 0.3; },
    checks(rs) {
      const p = rs.data.pier || {};
      if (p.error) return [chk('Мостик найден в мире', false, p.error)];
      const ok = (b) => (b ? 'да' : 'НЕТ');
      return [
        chk('Мостик на месте и по оси пруда', p.axisOk === true && p.originOk === true, `ось радиальная=${ok(p.axisOk)} (косинус ${p.axisDot == null ? '—' : p.axisDot.toFixed(4)}), позиция=${ok(p.originOk)}`),
        chk('Настил из 14 досок со щелями, но без налезания и провалов', p.planks === 14 && p.plankParts === 14 && p.plankGapsMax >= 0.02 && p.plankGapsMax <= 0.09 && p.plankOverlap === false, `досок ${p.planks}, макс. щель ${Number(p.plankGapsMax || 0).toFixed(3)} м, мин. щель ${Number(p.plankGapsMin || 0).toFixed(3)} м, налезание=${ok(p.plankOverlap)}`),
        chk('Доски разной длины и высоты, сбиты со своих мест', (p.plankShort || 0) >= 2 && p.plankWidthMin <= 1.32 && p.plankWidthMax >= 1.5 && p.plankYRange >= 0.004 && p.plankXMax >= 0.05, `коротких ${p.plankShort || 0}, ширина ${Number(p.plankWidthMin || 0).toFixed(2)}..${Number(p.plankWidthMax || 0).toFixed(2)} м, перепад высот ${Number(p.plankYRange || 0).toFixed(4)} м, сдвиг ${Number(p.plankXMax || 0).toFixed(3)} м`),
        chk('Доски заметно перекошены и потёрты', (p.plankTilted || 0) >= 12 && (p.plankWearMax || 0) >= 0.04 && (p.plankWearMax || 0) <= 0.1, `перекошено ${p.plankTilted || 0} из ${p.planks}, макс. наклон ${Number(p.plankWearMax || 0).toFixed(4)} рад`),
        chk('Оттенки дерева разные, есть потёртости, трещины, сколы и заплаты', (p.plankColors || 0) >= 3 && (p.wearPatches || 0) >= 12 && p.hasMap === false, `оттенков ${p.plankColors || 0}, накладок износа ${p.wearPatches || 0}`),
        chk('Ступеньки на месте, чуть покосились, подъём разбит на три почти равных шага', p.steps === 2 && p.stepGapsMax <= 0.07 && p.stepEven === true && p.stepTiltMax >= 0.02, `ступенек ${p.steps}, макс. разрыв ${Number(p.stepGapsMax || 0).toFixed(3)} м, подъёмы ${(p.stepRises || []).map((r) => r.toFixed(3)).join(' / ')} м, наклон ${Number(p.stepTiltMax || 0).toFixed(3)} рад`),
        chk('Сваи только под настилом', p.piles === 8 && p.pilesBelow === true, `свай ${p.piles}, все ниже настила=${ok(p.pilesBelow)}`),
        chk('Ничего не торчит выше настила: нет перил, стоек и верёвок', p.maxTop <= 0.055 && p.otherTypes === 0, `макс. верх ${p.maxTop == null ? '—' : p.maxTop.toFixed(3)} м (доски ~0.03, перекос поднимает край до ~0.05), посторонних тел ${p.otherTypes}`),
        chk('Только дерево окружения, без лишних материалов', p.badMaterials === 0 && p.hasMap === false, `чужих материалов ${p.badMaterials}, текстур ${p.hasMap ? 'есть' : 'нет'}`),
      ];
    },
  },
  {
    id: 'truth-clip-format', group: 'TRUTH', mode: 'normal', ui: 'title',
    title: 'TRUTH п.7: MP4 основным, WebM запасным',
    desc: 'Проверяем выбор формата записи: в списке сначала все MP4 (H.264 + AAC), затем WebM (VP9/VP8 + Opus); если MP4 не поддерживается, выбирается WebM; если не поддерживается ничего — пусто; основной путь записи даёт MP4.',
    view: 'game', dur: 0.6,
    setup(rs, S) {
      const g = S.game;
      const st = rs.data = {};
      st.list = MIME_CANDIDATES.slice();
      const mr = typeof MediaRecorder !== 'undefined' ? MediaRecorder : null;
      st.hasMR = !!(mr && typeof mr.isTypeSupported === 'function');
      if (st.hasMR) {
        const orig = mr.isTypeSupported;
        try {
          mr.isTypeSupported = (m) => /^video\/mp4/i.test(String(m));
          st.onlyMp4 = pickMime();
          mr.isTypeSupported = (m) => /^video\/webm/i.test(String(m));
          st.onlyWebm = pickMime();
          mr.isTypeSupported = () => false;
          st.none = pickMime();
        } finally {
          mr.isTypeSupported = orig;
        }
        st.pickNow = pickMime();
      }
      st.rec = g.recorder || null;
      st.mimeRec = st.rec ? st.rec.mime : '';
      st.wcAvail = !!(st.rec && st.rec._wcAvailable);
      st.supported = !!(st.rec && st.rec.supported);
    },
    ended(rs) { return rs.t >= 0.3; },
    checks(rs) {
      const st = rs.data;
      const list = st.list || [];
      const firstWebm = list.findIndex((m) => /^video\/webm/i.test(m));
      const lastMp4 = list.map((m, i) => (/^video\/mp4/i.test(m) ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
      const mp4 = list.filter((m) => /^video\/mp4/i.test(m));
      const webm = list.filter((m) => /^video\/webm/i.test(m));
      const mp4First = list.length > 0 && /^video\/mp4/i.test(list[0]) && mp4.some((m) => /avc1/i.test(m) && /mp4a/i.test(m)) && firstWebm > lastMp4 && lastMp4 >= 0;
      const webmOk = webm.includes('video/webm;codecs=vp9,opus') && webm.includes('video/webm') && webm.some((m) => /opus/i.test(m));
      const mp4Primary = st.wcAvail || /^video\/mp4/i.test(st.mimeRec || '');
      return [
        chk('В списке форматов MP4 идёт первым, WebM — после него', mp4First, `MP4: ${mp4.length}, WebM: ${webm.length}, первый WebM на позиции ${firstWebm}, последний MP4 ${lastMp4}`),
        chk('MP4-кандидаты — H.264 + AAC, WebM-кандидаты — VP9/VP8 + Opus', mp4.some((m) => /avc1/i.test(m) && /mp4a/i.test(m)) && webmOk, `WebM: ${webm.join(' | ')}`),
        chk('Если MP4 недоступен, выбирается WebM', !st.hasMR || (st.onlyMp4 === list[0] && st.onlyWebm === list.find((m) => /^video\/webm/i.test(m)) && st.none === ''), st.hasMR ? `только MP4 → ${st.onlyMp4}; только WebM → ${st.onlyWebm}; ничего → «${st.none}»` : 'MediaRecorder недоступен'),
        chk('Рекордер выбирает тот же формат и поддерживает запись', !st.hasMR || (st.pickNow === st.mimeRec && st.supported === true), `pickMime=${st.pickNow}, recorder.mime=${st.mimeRec}, supported=${st.supported}`),
        chk('Основной путь записи — MP4 (WebCodecs/H.264+AAC или MediaRecorder MP4)', mp4Primary && st.supported === true, `WebCodecs=${st.wcAvail ? 'да' : 'нет'}, MediaRecorder MP4=${/^video\/mp4/i.test(st.mimeRec || '') ? 'да' : 'нет'}`),
      ];
    },
  },
  {
    id: 'truth-mountains', group: 'TRUTH', mode: 'normal', ui: 'title',
    title: 'TRUTH п.8: горы реалистичных пропорций и с изрезанными пиками',
    desc: 'Проверяем три горные гряды на фоне: высота каждой соразмерна расстоянию (не выше 0.27 радиуса), дальняя выше средней, средняя выше ближней, у средних и дальних есть снежные шапки, а пики сделаны из множества промежуточных вершин, а не из ровных конусов.',
    view: 'game', dur: 0.6,
    setup(rs, S) {
      const g = S.game;
      g.toMenu();
      const ridges = (g.world && g.world.ridges) || [];
      rs.data.ridges = ridges.map((r) => {
        const geo = r.mesh && r.mesh.geometry;
        const pos = geo ? geo.getAttribute('position') : null;
        const uni = r.mat && r.mat.uniforms ? r.mat.uniforms : null;
        return {
          radius: r.radius,
          minH: r.minH,
          maxH: r.maxH,
          topY: r.topY,
          snow: uni && uni.uSnow ? uni.uSnow.value : r.snow,
          snowLine: uni && uni.uSnowLine ? uni.uSnowLine.value : 0,
          verts: pos ? pos.count : 0,
        };
      });
    },
    ended(rs) { return rs.t >= 0.3; },
    checks(rs) {
      const list = rs.data.ridges || [];
      const low = list.filter((r) => r.topY / r.radius > 0.27);
      const tooHigh = list.filter((r) => r.topY > r.maxH + 0.2 || r.topY < r.minH);
      const snowOk = list.length === 3 && list[0].snow === 0 && list[1].snow > 0 && list[1].snowLine > 0 && list[2].snow > 0 && list[2].snowLine > 0;
      const shapeOk = list.length === 3 && list.every((r) => r.verts > 2000);
      const rising = list.length === 3 && list[0].topY < list[1].topY && list[1].topY < list[2].topY;
      return [
        chk('Три горные гряды на месте', list.length === 3, list.map((r) => `${r.radius} м: верх ${r.topY.toFixed(1)} м`).join('; ')),
        chk('Горы не нависают над ареной: высота не больше 0.27 радиуса', list.length === 3 && low.length === 0, list.map((r) => `${r.radius} м → ${(r.topY / r.radius).toFixed(2)}`).join('; ')),
        chk('Фактическая высота в пределах заданной', list.length === 3 && tooHigh.length === 0, list.map((r) => `верх ${r.topY.toFixed(2)} при макс. ${r.maxH}`).join('; ')),
        chk('Дальняя гряда выше средней, средняя выше ближней', rising, list.map((r) => r.topY.toFixed(1)).join(' < ')),
        chk('Пики изрезанные: много промежуточных вершин', shapeOk, list.map((r) => `${r.verts} верт.`).join('; ')),
        chk('Снег только на средней и дальней грядах', snowOk, list.map((r) => `снег ${r.snow}, линия ${r.snowLine}`).join('; ')),
      ];
    },
  },
  {
    id: 'truth-crocs-count', group: 'TRUTH', mode: 'normal', ui: 'title',
    title: 'TRUTH п.9 и 13: много крокодилов только в меню; в игре умеренно и равномерно',
    desc: 'На титуле 16 крокодилов. В игре их меньше и число зависит от режима и смены: обычный 5→11, яйца 3→7, селфи 8→12. На титуле и в селфи крокодилы расставлены равномерно по вольеру, а не толпой у одной точки.',
    view: 'game', dur: 0.6,
    setup(rs, S) {
      const g = S.game;
      const saved = { gm: g.gameMode, streak: g.streak || 0, nest: g.eggNestPos || null };
      g.toMenu();
      const spread = (pts) => {
        const n = pts.length;
        let minPair = Infinity;
        let sumNear = 0;
        const quad = [0, 0, 0, 0];
        const pool = ARENA.pool;
        let minPool = Infinity;
        let maxRad = 0;
        for (let i = 0; i < n; i++) {
          const a = pts[i];
          let near = Infinity;
          for (let j = 0; j < n; j++) {
            if (i === j) continue;
            const d = Math.hypot(a.x - pts[j].x, a.z - pts[j].z);
            if (d < near) near = d;
            if (j > i && d < minPair) minPair = d;
          }
          sumNear += near;
          quad[(a.x >= 0 ? 1 : 0) + (a.z >= 0 ? 2 : 0)]++;
          minPool = Math.min(minPool, Math.hypot(a.x - pool.x, a.z - pool.z) - pool.r);
          maxRad = Math.max(maxRad, Math.hypot(a.x, a.z));
        }
        return { n, minPair, meanNear: n ? sumNear / n : 0, maxQuad: n ? Math.max(...quad) / n : 1, minPool, maxRad };
      };
      const snap = () => {
        const all = g.crocs || [];
        const pts = all.filter((c) => !c.isKid).map((c) => ({ x: c.x, z: c.z }));
        return { count: pts.length, total: all.length, pts, sp: spread(pts) };
      };
      const data = rs.data;
      data.demo = snap();
      data.modes = {};
      for (const gm of ['normal', 'eggs', 'selfie']) {
        g.gameMode = gm;
        g.streak = 0;
        data.modes[gm] = {};
        for (const n of [1, 12]) {
          g.eggNestPos = null;
          g.populateShift(n, false);
          data.modes[gm][n] = snap();
        }
      }
      g.streak = saved.streak;
      g.eggNestPos = saved.nest;
      g.gameMode = saved.gm;
      g.toMenu();
      delete data.demo.pts;
      for (const gm of Object.keys(data.modes)) for (const n of Object.keys(data.modes[gm])) delete data.modes[gm][n].pts;
    },
    ended(rs) { return rs.t >= 0.3; },
    checks(rs) {
      const d = rs.data;
      const m = d.modes || {};
      const c = (gm, n) => (m[gm] && m[gm][n] ? m[gm][n].count : -1);
      const demo = d.demo ? d.demo.count : 0;
      const capsOk = c('normal', 1) === 5 && c('normal', 12) === 11 && c('eggs', 1) === 3 && c('eggs', 12) === 7 && c('selfie', 1) === 8 && c('selfie', 12) === 12;
      const lessThanDemo = [c('normal', 1), c('normal', 12), c('eggs', 1), c('eggs', 12), c('selfie', 1), c('selfie', 12)].every((v) => v > 0 && v < demo);
      const bound = (ARENA.crocBound != null ? ARENA.crocBound : 18.5) + 0.05;
      const spOk = (s) => !!s && s.minPair >= 1.8 && s.meanNear >= 2.3 && s.maxQuad <= 0.55 && s.minPool >= 0.8 && s.maxRad <= bound;
      const sDemo = d.demo && d.demo.sp;
      const sS1 = m.selfie && m.selfie[1] && m.selfie[1].sp;
      const sS12 = m.selfie && m.selfie[12] && m.selfie[12].sp;
      const fmt = (s) => (s ? `n=${s.n}, ближайшая пара ${s.minPair.toFixed(2)} м, среднее до соседа ${s.meanNear.toFixed(2)} м, доля квадранта ${(s.maxQuad * 100).toFixed(0)}%` : '—');
      return [
        chk('На титуле 16 крокодилов', demo === 16, `демо: ${demo}`),
        chk('В игре крокодилов меньше, чем на титуле', lessThanDemo, `normal 1/12: ${c('normal', 1)}/${c('normal', 12)}, eggs: ${c('eggs', 1)}/${c('eggs', 12)}, selfie: ${c('selfie', 1)}/${c('selfie', 12)}, демо ${demo}`),
        chk('Число крокодилов по режимам и сменам', capsOk, `normal 5→11, eggs 3→7, selfie 8→12; факт ${c('normal', 1)}/${c('normal', 12)}, ${c('eggs', 1)}/${c('eggs', 12)}, ${c('selfie', 1)}/${c('selfie', 12)}`),
        chk('На титуле крокодилы расставлены равномерно', spOk(sDemo), fmt(sDemo)),
        chk('В селфи крокодилы равномерно по вольеру, не толпой (1-я смена)', spOk(sS1), fmt(sS1)),
        chk('В селфи крокодилы равномерно по вольеру, не толпой (12-я смена)', spOk(sS12), fmt(sS12)),
      ];
    },
  },
  {
    id: 'truth-dig-anim', group: 'TRUTH', mode: 'normal', clipCam: 'operator',
    title: 'TRUTH п.10: вскапывание в кадре оператора — живая анимация героя',
    desc: 'С камеры оператора герой набирает песок и черпает кучку. Модель героя проигрывает цикл вскапывания: digT растёт и сбрасывается, лопата реально двигается, герой виден в кадре записи.',
    view: 'orbit', cam: { yaw: 0.8, radius: 5.0, pitch: 0.32 }, dur: 3.4, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      spreadOthers(g);
      for (const c of g.crocs || []) { c.attackCooldown = 999; c.noFlee = true; }
      resetCombat(g);
      const p = g.player;
      p.x = 0; p.z = 9; p.yaw = 0; p.pitch = -0.6;
      const st = rs.data;
      st.phase = 'wait';
      st.sandOk = false;
      st.poopOk = false;
      st.aimed = false;
      const rec = () => ({ maxT: 0, maxProg: 0, reset: false, samples: 0, posMax: 0, rotMax: 0, p0: null, q0: null });
      st.dig = { sand: rec(), poop: rec() };
    },
    tick(rs, dt, S) {
      const g = S.game;
      const p = g.player;
      const st = rs.data;
      const av = g.avatar && g.avatar.group;
      const shovel = av ? av.getObjectByName('avatarShovel') : null;
      const sampleMove = (rec) => {
        if (!shovel) return;
        if (!rec.p0) { rec.p0 = shovel.position.clone(); rec.q0 = shovel.quaternion.clone(); }
        const dp = shovel.position.distanceTo(rec.p0);
        const dot = Math.abs(shovel.quaternion.dot(rec.q0));
        const ang = 2 * Math.acos(Math.min(1, dot));
        if (dp > rec.posMax) rec.posMax = dp;
        if (ang > rec.rotMax) rec.rotMax = ang;
      };
      if (st.phase === 'wait') {
        if (rs.t >= 0.3) {
          p.sandCooldown = 0;
          p.sandLoaded = false;
          p.pitch = -0.6;
          st.sandOk = g.startSandDig();
          if (st.sandOk) st.phase = 'sand';
        }
        return;
      }
      if (st.phase === 'sand') {
        const rec = st.dig.sand;
        if (p.digT >= 0) {
          rec.samples++;
          if (p.digT > rec.maxT) rec.maxT = p.digT;
          if (p.digProgress > rec.maxProg) rec.maxProg = p.digProgress;
          sampleMove(rec);
        } else if (rec.samples > 0) {
          rec.reset = true;
          st.phase = 'toPoop';
        }
        return;
      }
      if (st.phase === 'toPoop') {
        const piles = (g.poops || []).filter((pl) => pl.alive);
        if (!piles.length) { st.phase = 'failed'; return; }
        const pile = piles[0];
        const len = Math.hypot(pile.x, pile.z) || 1;
        p.x = pile.x - (pile.x / len) * 1.35;
        p.z = pile.z - (pile.z / len) * 1.35;
        p.vx = 0; p.vz = 0;
        p.sandLoaded = false;
        p.sandCooldown = 0;
        p.pooped = false;
        aimAt(g, pile.x, pile.z, 0.3);
        st.aimed = !!g.getAimedPoop();
        st.poopOk = g.startPoopScoop();
        st.phase = st.poopOk ? 'poop' : 'failed';
        return;
      }
      if (st.phase === 'poop') {
        const rec = st.dig.poop;
        if (p.digT >= 0) {
          rec.samples++;
          if (p.digT > rec.maxT) rec.maxT = p.digT;
          if (p.digProgress > rec.maxProg) rec.maxProg = p.digProgress;
          sampleMove(rec);
        } else if (rec.samples > 0) {
          rec.reset = true;
          st.phase = 'done';
        }
      }
    },
    ended(rs) { return rs.data.phase === 'done' || rs.data.phase === 'failed' || rs.t >= 3.2; },
    checks(rs) {
      const d = rs.data;
      const s = (d.dig && d.dig.sand) || {};
      const q = (d.dig && d.dig.poop) || {};
      const one = (rec, name) => [
        chk(`${name}: вскапывание стартовало`, (rec.samples || 0) > 0, `сэмплов ${rec.samples || 0}`),
        chk(`${name}: цикл анимации прошёл до конца и сбросился`, (rec.maxT || 0) >= 0.34 && (rec.maxT || 0) <= 0.45 && (rec.maxProg || 0) >= 0.85 && rec.reset === true, `digT до ${Number(rec.maxT || 0).toFixed(2)} с, прогресс до ${Number(rec.maxProg || 0).toFixed(2)}, сброс=${rec.reset ? 'да' : 'нет'}`),
        chk(`${name}: лопата в руках героя реально двигается`, (rec.posMax || 0) > 0.03 || (rec.rotMax || 0) > 0.06, `смещение лопаты ${Number(rec.posMax || 0).toFixed(3)} м, поворот ${Number(rec.rotMax || 0).toFixed(3)} рад`),
      ];
      return [
        chk('Песок набран, кучка зачерпнута', d.sandOk === true && d.poopOk === true, `песок=${d.sandOk ? 'да' : 'нет'}, кучка=${d.poopOk ? 'да' : 'нет'} (прицел ${d.aimed ? 'есть' : 'нет'}, фаза ${d.phase})`),
        ...one(s, 'Песок'),
        ...one(q, 'Кучка'),
        chk('Запись с камеры оператора идёт, герой в кадре', rs.rec.frames > 0 && rs.probe.captures > 0 && rs.probe.avatarShown === true, `кадров записи ${rs.rec.frames}, захватов ${rs.probe.captures}, герой виден=${rs.probe.avatarShown}`),
      ];
    },
  },
  {
    id: 'truth-clip-overlay', group: 'TRUTH', mode: 'normal', clipCam: 'operator',
    title: 'TRUTH п.11: в ролике нет чёрных полос, надписи в верхней трети',
    desc: 'На сильном ударе в ролике раньше появлялись чёрные полосы сверху и снизу. Теперь их нет: яркость кромок кадра не проваливается относительно середины. Стикеры «бдыщь»/«бах» и эмодзи-акценты подняты в верхнюю треть и не закрывают игру.',
    view: 'orbit', cam: { yaw: 0.7, radius: 5.2, pitch: 0.3 }, dur: 1.4, expectRecord: true,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      spreadOthers(g);
      for (const c of g.crocs || []) { c.attackCooldown = 999; c.noFlee = true; }
      resetCombat(g);
      setWeather(g, 'day');
      const p = g.player;
      p.x = 0; p.z = 9; p.yaw = 0; p.pitch = -0.1;
      const st = rs.data;
      st.pulse1 = false;
      st.pulse2 = false;
      st.sampled = false;
      st.stampChecks = [];
      st.edge = null;
    },
    tick(rs, dt, S) {
      const g = S.game;
      const rec = g.recorder;
      const st = rs.data;
      if (!rec || !rec.recording) return;
      const readY = () => {
        const arr = rec._stamps || [];
        const em = rec._emojiBursts || [];
        const s = arr.length ? arr[arr.length - 1] : null;
        const e = em.length ? em[em.length - 1] : null;
        st.stampChecks.push({ stampY: s ? s.y : null, emojiY: e ? e.y : null, stampX: s ? s.x : null });
      };
      if (!st.pulse1 && rs.t >= 0.35) {
        st.pulse1 = true;
        g.clipPulse(1.0, '#ffe600', 'crit');
        readY();
        // Просим захват кадра с сильным ударом на этом же шаге
        rec._capAcc = rec.capInterval || 0.05;
      }
      if (st.pulse1 && !st.sampled && rec._hitT > 0.055 && rec._hitT < 0.16) {
        try {
          const c = rec.ctx;
          const w = rec.w, h = rec.h;
          const lum = (x0, y0, x1, y1) => {
            const iw = Math.max(1, x1 - x0), ih = Math.max(1, y1 - y0);
            const im = c.getImageData(x0, y0, iw, ih).data;
            let sum = 0;
            for (let i = 0; i < im.length; i += 4) sum += 0.299 * im[i] + 0.587 * im[i + 1] + 0.114 * im[i + 2];
            return sum / (im.length / 4 || 1);
          };
          const band = Math.max(1, Math.round(h * 0.025));
          const refT = lum(0, Math.round(h * 0.08), w, Math.round(h * 0.12));
          const refB = lum(0, Math.round(h * 0.88), w, Math.round(h * 0.92));
          const top = lum(0, 0, w, band);
          const bot = lum(0, h - band, w, h);
          st.edge = {
            hitT: rec._hitT,
            top: top / Math.max(1, refT),
            bot: bot / Math.max(1, refB),
            topLum: top, refT, botLum: bot, refB,
          };
        } catch (err) {
          st.edge = { error: String(err && err.message ? err.message : err) };
        }
        st.sampled = true;
      }
      if (st.pulse1 && !st.pulse2 && rs.t >= 0.35 + 0.32) {
        st.pulse2 = true;
        g.clipPulse(0.9, '#ff9f1c', 'ko');
        readY();
      }
    },
    ended(rs) { return rs.t >= 1.2; },
    checks(rs) {
      const d = rs.data;
      const e = d.edge || {};
      const st = d.stampChecks || [];
      const stampOk = st.length >= 2 && st.every((s) => s.stampY != null && s.stampY >= 0.08 && s.stampY <= 0.28);
      const emojiOk = st.length >= 2 && st.every((s) => s.emojiY != null && s.emojiY >= 0.22 && s.emojiY <= 0.43);
      const edgeOk = !e.error && e.top != null && e.top >= 0.55 && e.bot >= 0.55;
      return [
        chk('Импульсы и запись прошли', rs.rec.frames > 0 && d.pulse1 && d.pulse2, `кадров записи ${rs.rec.frames}, импульсов ${(d.pulse1 ? 1 : 0) + (d.pulse2 ? 1 : 0)}`),
        chk('Надписи «бдыщь»/«бах» подняты в верхнюю треть кадра', stampOk, st.map((s) => (s.stampY == null ? '—' : s.stampY.toFixed(2))).join(', ')),
        chk('Эмодзи-акценты тоже не закрывают центр кадра', emojiOk, st.map((s) => (s.emojiY == null ? '—' : s.emojiY.toFixed(2))).join(', ')),
        chk('На сильном ударе нет чёрных полос сверху и снизу', edgeOk, e.error ? `ошибка: ${e.error}` : `яркость кромки к середине: верх ${Number(e.top || 0).toFixed(2)}, низ ${Number(e.bot || 0).toFixed(2)} (hitT ${Number(e.hitT || 0).toFixed(3)} с)`),
      ];
    },
  },
  {
    id: 'truth-mode-stats', group: 'TRUTH', mode: 'normal', ui: 'title',
    title: 'TRUTH п.12: статистика по режимам осмысленная и без дублей',
    desc: 'Для каждого режима проверяем плитки на экране результата и гибели: обычный — заколочено; яйца — яиц украдено и заколочено; селфи — селфи сделано; песок — песочных попаданий; говно — говно-бонков и заколочено. В лиде результата нет повторов, а говно-бонки в подписи гибели — только в режиме говна.',
    view: 'game', dur: 0.6,
    setup(rs, S) {
      const g = S.game;
      const d = g.dom;
      const modes = ['normal', 'eggs', 'selfie', 'sand', 'poop'];
      const visibleStats = (screen) => Array.from(screen.querySelectorAll('[data-stat]'))
        .filter((el) => !el.classList.contains('hidden'))
        .map((el) => el.dataset.stat)
        .sort()
        .join(',');
      rs.data.expect = { normal: 'bonks', eggs: 'bonks,eggs', selfie: 'selfies', sand: 'sand', poop: 'bonks,poops' };
      const out = (rs.data.res = {});
      const go = (rs.data.go = {});
      g.ending = null;
      for (const m of modes) {
        g.gameMode = m;
        g.streak = 0;
        g.score = 0;
        g.startShift(1, {});
        g.resetClip();
        g.operatorShutUp?.();
        g.gameMode = m;
        g.mode = 'playing';
        g.stats = { time: 10, bonks: 3, crits: 2, sandHits: 5, sent: 1, hitsTaken: 1, maxCombo: 2, bonus: 0, score: 0, poops: 4, eggs: 2, selfies: 1 };
        g.score = 100;
        g.shiftStartScore = 0;
        g.shift = 3;
        g.finishShift();
        out[m] = {
          tiles: visibleStats(d.screenResult),
          bonks: d.resBonks.textContent,
          eggs: d.resEggs.textContent,
          selfies: d.resSelfies.textContent,
          poops: d.resPoops.textContent,
          sand: d.resSand.textContent,
          lead: d.resLead.textContent,
        };
        // Гибель: на экране «Эфир оборван» показываем накопленное за забег
        g.ending = null;
        g.operatorShutUp?.();
        g.gameMode = m;
        g.streak = 0;
        g.deathStreak = 0;
        Object.assign(g.run, { bonks: 12, eggs: 4, selfies: 5, poops: 7, sandHits: 6 });
        g.score = 4321;
        g.shift = 3;
        g.showGameOver();
        go[m] = {
          tiles: visibleStats(d.screenGameover),
          bonks: d.goBonks.textContent,
          eggs: d.goEggs.textContent,
          selfies: d.goSelfies.textContent,
          poops: d.goPoops.textContent,
          sand: d.goSand.textContent,
          sub: d.goSub.textContent,
        };
      }
      g.operatorShutUp?.();
      g.ending = null;
      g.toMenu();
    },
    ended(rs) { return rs.t >= 0.3; },
    checks(rs) {
      const res = rs.data.res || {};
      const go = rs.data.go || {};
      const ex = rs.data.expect || {};
      const modes = ['normal', 'eggs', 'selfie', 'sand', 'poop'];
      const names = { normal: 'Обычный', eggs: 'Яйца', selfie: 'Селфи', sand: 'Песок', poop: 'Говно' };
      const tilesOk = modes.every((m) => res[m] && res[m].tiles === ex[m] && go[m] && go[m].tiles === ex[m]);
      const valuesOk = modes.every((m) => res[m] && res[m].bonks === '3' && res[m].eggs === '2' && res[m].selfies === '1' && res[m].poops === '4' && res[m].sand === '5'
        && go[m] && go[m].bonks === '12' && go[m].eggs === '4' && go[m].selfies === '5' && go[m].poops === '7' && go[m].sand === '6');
      const dupWords = ['Яиц сдано', 'Селфи сделано', 'Говно-бонков'];
      const leadClean = modes.every((m) => res[m] && dupWords.every((w) => !res[m].lead.includes(w)));
      const subClean = modes.every((m) => go[m] && !go[m].sub.includes('Яиц сдано') && !go[m].sub.includes('Селфи сделано')
        && (m === 'poop' ? go[m].sub.includes('Говно-бонков: 7') : !go[m].sub.includes('Говно-бонков')));
      return [
        chk('Плитки статистики зависят от режима (результат и гибель)', tilesOk, modes.map((m) => `${names[m]}: результат [${res[m] ? res[m].tiles : '—'}], гибель [${go[m] ? go[m].tiles : '—'}]`).join('; ')),
        chk('Счётчики результата и гибели показывают реальные числа', valuesOk, modes.map((m) => `${names[m]}: ${res[m] ? `${res[m].bonks}/${res[m].eggs}/${res[m].selfies}/${res[m].poops}/${res[m].sand}` : '—'}`).join('; ')),
        chk('В лиде результата нет дублей статистики', leadClean, modes.map((m) => (res[m] ? res[m].lead.slice(0, 48) : '—')).join(' | ')),
        chk('В подписи гибели говно-бонки только в режиме говна', subClean, modes.map((m) => `${names[m]}: ${go[m] ? go[m].sub : '—'}`).join('; ')),
      ];
    },
  },
  {
    id: 'truth-selfie-live', group: 'TRUTH', mode: 'selfie',
    title: 'TRUTH п.13: в селфи живые руки и плавный выход из позы',
    desc: 'В позе селфи кисти героя не заморожены статуей, а живут; после выхода из позы камера не прыгает рывком в первый взгляд, а плавно доезжает за ~0.42 с, герой всё это время остаётся в кадре.',
    view: 'orbit', cam: { yaw: 0.5, radius: 5.2, pitch: 0.3 }, dur: 2.6,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      setupSelfie(rs, S);
      const st = rs.data;
      st.arm = { L: null, R: null, maxL: 0, maxR: 0, samples: 0, ref: {}, fingersFound: 0, maxFingerL: 0, maxFingerR: 0, maxThumbL: 0, maxThumbR: 0 };
      st.exit = { active: false, done: false, dur: 0, pts: [], path: 0, maxStep: 0, avatarHidden: 0, frames: 0 };
      st.triggered = false;
      st.heldAtTrigger = 0;
    },
    tick(rs, dt, S) {
      const g = S.game;
      const st = rs.data;
      const av = g.avatar && g.avatar.group;
      const sp = g.selfiePose;
      const qAngle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b))));
      const fingerNames = ['armLFinger0', 'armLFinger1', 'armLFinger2', 'armLFinger3', 'armLThumb', 'armRFinger0', 'armRFinger1', 'armRFinger2', 'armRFinger3', 'armRThumb'];
      const sampleFingers = (tag) => {
        if (!av) return;
        let found = 0;
        for (const nm of fingerNames) {
          const fg = av.getObjectByName(nm);
          if (!fg) continue;
          found++;
          if (!tag.ref[nm]) tag.ref[nm] = fg.quaternion.clone();
          const ang = qAngle(fg.quaternion, tag.ref[nm]);
          const side = nm.startsWith('armL') ? 'L' : 'R';
          if (ang > tag['maxFinger' + side]) tag['maxFinger' + side] = ang;
          if (nm.endsWith('Thumb') && ang > tag['maxThumb' + side]) tag['maxThumb' + side] = ang;
        }
        if (found > tag.fingersFound) tag.fingersFound = found;
      };
      const sampleArm = () => {
        if (!av) return;
        const wl = av.getObjectByName('armLWrist');
        const wr = av.getObjectByName('armRWrist');
        if (!wl || !wr) return;
        if (!st.arm.L) { st.arm.L = wl.quaternion.clone(); st.arm.R = wr.quaternion.clone(); }
        st.arm.samples++;
        const al = qAngle(wl.quaternion, st.arm.L);
        const ar = qAngle(wr.quaternion, st.arm.R);
        if (al > st.arm.maxL) st.arm.maxL = al;
        if (ar > st.arm.maxR) st.arm.maxR = ar;
        sampleFingers(st.arm);
      };
      if (!st.triggered) {
        if (sp && !sp.done && rs.t >= 0.25 && rs.t <= 1.05) sampleArm();
        if (sp && rs.t >= 1.1) {
          st.triggered = true;
          st.heldAtTrigger = sp.held || 0;
          // Выход из позы без кадра: должен быть плавным, не рывком
          g.endSelfiePose(false);
          st.exit.active = true;
          if (g.selfieExit) st.exit.dur = g.selfieExit.dur;
        }
        return;
      }
      if (st.exit.done) return;
      const ex = g.selfieExit;
      const cam = g.camera;
      if (!ex) { st.exit.done = true; return; }
      st.exit.frames++;
      if (!av || av.visible === false) st.exit.avatarHidden++;
      const p = { x: cam.position.x, y: cam.position.y, z: cam.position.z };
      const prev = st.exit.pts[st.exit.pts.length - 1];
      if (prev) {
        const step = Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
        st.exit.path += step;
        if (step > st.exit.maxStep) st.exit.maxStep = step;
      }
      st.exit.pts.push(p);
    },
    ended(rs) { return rs.data.exit.done || rs.t >= 2.5; },
    checks(rs) {
      const st = rs.data;
      const arm = st.arm || {};
      const ex = st.exit || {};
      const armOk = (arm.samples || 0) >= 20 && (arm.maxL || 0) > 0.02 && (arm.maxR || 0) > 0.02;
      const fingerOk = (arm.fingersFound || 0) >= 10 && (arm.maxFingerL || 0) > 0.08 && (arm.maxFingerR || 0) > 0.08 && (arm.maxThumbL || 0) > 0.05 && (arm.maxThumbR || 0) > 0.05;
      const stepsOk = (ex.frames || 0) >= 10 && (ex.path || 0) > 0.4 && (ex.maxStep || 0) / Math.max(0.001, ex.path || 1) <= 0.25;
      return [
        chk('Поза селфи включилась', st.triggered === true, `поза=${st.triggered ? 'да' : 'нет'}, удержание ${Number(st.heldAtTrigger || 0).toFixed(2)} с`),
        chk('Кисти рук в позе живут, а не заморожены', armOk, `сэмплов ${arm.samples || 0}, поворот левой ${Number(arm.maxL || 0).toFixed(3)} рад, правой ${Number(arm.maxR || 0).toFixed(3)} рад`),
        chk('Пальцы и большой палец шевелятся в позе, а не отлиты из камня', fingerOk, `найдено шарниров пальцев ${arm.fingersFound || 0} из 10, поворот пальцев левой ${Number(arm.maxFingerL || 0).toFixed(3)} / правой ${Number(arm.maxFingerR || 0).toFixed(3)} рад, большой палец ${Number(arm.maxThumbL || 0).toFixed(3)} / ${Number(arm.maxThumbR || 0).toFixed(3)} рад`),
        chk('Выход из позы плавный: много промежуточных кадров без рывка', stepsOk, `кадров ${ex.frames || 0}, путь ${Number(ex.path || 0).toFixed(2)} м, макс. шаг ${Number(ex.maxStep || 0).toFixed(3)} м (${(100 * (ex.maxStep || 0) / Math.max(0.001, ex.path || 1)).toFixed(0)}% пути)`),
        chk('Герой остаётся в кадре, пока камера уезжает из позы', (ex.frames || 0) > 0 && (ex.avatarHidden || 0) === 0, `кадров ${ex.frames || 0}, скрыт в ${ex.avatarHidden || 0}`),
        chk('Длительность перехода из позы — около 0.42 с', ex.dur >= 0.3 && ex.dur <= 0.7, `dur=${Number(ex.dur || 0).toFixed(2)} с`),
      ];
    },
  },
  {
    id: 'truth-selfie-climb', group: 'TRUTH', mode: 'selfie',
    title: 'TRUTH п.13: руки и пальцы живут при перелазе в «Фото»',
    desc: 'Смена в селфи-режиме начинается с перелаза. Лопаты в руках нет, поэтому левая рука ложится на верхнюю жердь забора, правая подтягивается и уходит в баланс. Проверяем по мировой позиции кистей и повороту шарниров: левая кисть доходит до жерди, правая рука, пальцы и большие пальцы обеих рук двигаются, а не висят безжизненно; модель героя всё время видна.',
    view: 'orbit', cam: { yaw: 0.7, radius: 6.2, pitch: 0.3 }, dur: 4.2,
    setup(rs, S) {
      const g = S.game;
      g.gameMode = 'selfie';
      g.selfieTask = 0;
      restartShift(g, 1, { climb: true });
      rs.data.climb = {
        sawClimb: false, climbFrames: 0, avatarHidden: 0, railFrames: 0, minRailL: Infinity,
        maxShoulderR: 0, maxWristR: 0, maxFingerL: 0, maxFingerR: 0, maxThumbL: 0, maxThumbR: 0,
        fingersFound: 0, ref: {}, last: {},
      };
    },
    tick(rs, dt, S) {
      const g = S.game;
      const st = rs.data.climb;
      if (g.mode !== 'climb' || !g.climb || g.climb.climb < 0) return;
      const av = g.avatar && g.avatar.group;
      if (!av) return;
      st.sawClimb = true;
      st.climbFrames++;
      if (av.visible === false) st.avatarHidden++;
      av.updateMatrixWorld(true);
      const qAngle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b))));
      const cu = g.climb.climb;
      const wl = av.getObjectByName('armLWrist');
      const wr = av.getObjectByName('armRWrist');
      const sl = av.getObjectByName('armL');
      const sr = av.getObjectByName('armR');
      if (!wl || !wr || !sl || !sr) return;
      // Левая кисть на жерди: расстояние от мировой позиции кисти до оси верхней жерди
      // (окружность радиуса забора на высоте 1.72). Кисть держится в ~0.115 м от оси ладонью.
      wl.getWorldPosition(_v);
      const R = ARENA.fenceRadius;
      const railD = Math.hypot(Math.hypot(_v.x, _v.z) - R, _v.y - 1.72);
      if (cu >= 0.1 && cu <= 0.24) {
        st.railFrames++;
        if (railD < st.minRailL) st.minRailL = railD;
      }
      if (!st.ref.shR) { st.ref.shR = sr.quaternion.clone(); st.ref.wR = wr.quaternion.clone(); }
      const aS = qAngle(sr.quaternion, st.ref.shR);
      const aW = qAngle(wr.quaternion, st.ref.wR);
      if (aS > st.maxShoulderR) st.maxShoulderR = aS;
      if (aW > st.maxWristR) st.maxWristR = aW;
      const fingerNames = ['armLFinger0', 'armLFinger1', 'armLFinger2', 'armLFinger3', 'armLThumb', 'armRFinger0', 'armRFinger1', 'armRFinger2', 'armRFinger3', 'armRThumb'];
      let found = 0;
      for (const nm of fingerNames) {
        const fg = av.getObjectByName(nm);
        if (!fg) continue;
        found++;
        if (!st.ref[nm]) st.ref[nm] = fg.quaternion.clone();
        const ang = qAngle(fg.quaternion, st.ref[nm]);
        const side = nm.startsWith('armL') ? 'L' : 'R';
        if (ang > st['maxFinger' + side]) st['maxFinger' + side] = ang;
        if (nm.endsWith('Thumb') && ang > st['maxThumb' + side]) st['maxThumb' + side] = ang;
      }
      if (found > st.fingersFound) st.fingersFound = found;
    },
    ended(rs, S) { return S.game.mode !== 'climb' || rs.t >= 4.1; },
    checks(rs) {
      const st = rs.data.climb || {};
      const ok = (b) => (b ? 'да' : 'НЕТ');
      return [
        chk('Перелаз в «Фото» идёт, модель героя видна', st.sawClimb === true && (st.climbFrames || 0) > 30 && (st.avatarHidden || 0) === 0, `кадров перелаза ${st.climbFrames || 0}, скрыта модель в ${st.avatarHidden || 0}`),
        chk('Левая рука ложится на верхнюю жердь забора', (st.railFrames || 0) >= 5 && (st.minRailL || 99) <= 0.35, `замеров ${st.railFrames || 0}, мин. расстояние кисти до жерди ${Number.isFinite(st.minRailL) ? st.minRailL.toFixed(3) + ' м' : '—'} (нужно ≤ 0.35)`),
        chk('Правая рука подтягивается и уходит в баланс, а не висит', (st.maxShoulderR || 0) > 0.4 && (st.maxWristR || 0) > 0.3, `поворот плеча ${Number(st.maxShoulderR || 0).toFixed(2)} рад, кисти ${Number(st.maxWristR || 0).toFixed(2)} рад`),
        chk('Пальцы и большие пальцы обеих рук двигаются при перелазе', (st.fingersFound || 0) >= 10 && (st.maxFingerL || 0) > 0.1 && (st.maxFingerR || 0) > 0.1 && (st.maxThumbL || 0) > 0.06 && (st.maxThumbR || 0) > 0.06, `шарниров ${st.fingersFound || 0} из 10, пальцы левой ${Number(st.maxFingerL || 0).toFixed(2)} / правой ${Number(st.maxFingerR || 0).toFixed(2)} рад, большие ${Number(st.maxThumbL || 0).toFixed(2)} / ${Number(st.maxThumbR || 0).toFixed(2)} рад`),
      ];
    },
  },
  {
    id: 'truth-qte-zone', group: 'TRUTH', mode: 'normal', ui: 'title',
    title: 'TRUTH п.14: окно уворота и контратаки гуляет по шкале случайно',
    desc: 'Окно успеха раньше стояло в конце шкалы. Теперь для уворота и контратаки оно каждый раз в новом месте: ширина прежняя, но окна разбросаны по всей рабочей части шкалы, и полоса QTE получает те же значения в CSS.',
    view: 'game', dur: 0.6,
    setup(rs, S) {
      const g = S.game;
      restartShift(g, 1);
      resetCombat(g);
      spreadOthers(g);
      const data = rs.data;
      const calc = (arr) => {
        const cs = arr.map(([a, b]) => (a + b) / 2);
        const mean = cs.reduce((s, v) => s + v, 0) / Math.max(1, cs.length);
        const std = Math.sqrt(cs.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, cs.length));
        return {
          n: arr.length,
          minC: Math.min(...cs),
          maxC: Math.max(...cs),
          std,
          low: cs.filter((c) => c < 0.45).length,
          high: cs.filter((c) => c > 0.55).length,
          minZ: Math.min(...arr.map(([a]) => a)),
          maxZ: Math.max(...arr.map(([, b]) => b)),
          widthMin: Math.min(...arr.map(([a, b]) => b - a)),
          widthMax: Math.max(...arr.map(([a, b]) => b - a)),
        };
      };
      g._qteZoneHist = [];
      const p1 = [];
      for (let i = 0; i < 80; i++) p1.push(g.rollQteZone(1));
      g._qteZoneHist = [];
      const p2 = [];
      for (let i = 0; i < 80; i++) p2.push(g.rollQteZone(2));
      data.phase1 = calc(p1);
      data.phase2 = calc(p2);
      data.expectW1 = SLOWMO.dodge.zone[1] - SLOWMO.dodge.zone[0];
      data.expectW2 = SLOWMO.counter.zone[1] - SLOWMO.counter.zone[0];
      // Настоящий запуск QTE: окно и CSS-переменные полосы должны совпадать
      const c = g.crocs[0];
      g.startQte(c);
      const q = g.qte;
      const ov = g.dom.qteOverlay;
      const css = (name) => parseFloat(ov.style.getPropertyValue(name));
      data.real1 = q ? { z0: q.z0, z1: q.z1, css0: css('--z0'), css1: css('--z1') } : null;
      if (q) {
        q.phase = 2;
        g.qteShowPhase();
        data.real2 = { z0: q.z0, z1: q.z1, css0: css('--z0'), css1: css('--z1') };
      }
      g.clearQte();
      g.toMenu();
    },
    ended(rs) { return rs.t >= 0.3; },
    checks(rs) {
      const d = rs.data;
      const one = (s, w, name) => {
        const okWidth = s && s.widthMin >= w - 1e-6 && s.widthMax <= w + 1e-6;
        const okBounds = s && s.minZ >= 0.16 - 1e-6 && s.maxZ <= 0.84 + 1e-6;
        const okSpread = s && s.maxC - s.minC > 0.25 && s.std > 0.07 && s.low >= 3 && s.high >= 3;
        return chk(`${name}: окно каждый раз в новом месте по всей шкале`, okWidth && okBounds && okSpread, s ? `центры ${s.minC.toFixed(2)}…${s.maxC.toFixed(2)} (разброс ${(s.maxC - s.minC).toFixed(2)}, σ ${s.std.toFixed(2)}), края окна ${s.minZ.toFixed(2)}…${s.maxZ.toFixed(2)}, ширина ${s.widthMin.toFixed(2)}…${s.widthMax.toFixed(2)}` : 'нет данных');
      };
      const r1 = d.real1 || {};
      const r2 = d.real2 || {};
      const realOk = r1.z0 >= 0.16 - 1e-6 && r1.z1 <= 0.84 + 1e-6 && Math.abs(r1.z0 - r1.css0) < 1e-4 && Math.abs(r1.z1 - r1.css1) < 1e-4
        && Math.abs((r1.z1 - r1.z0) - d.expectW1) < 1e-4
        && r2.z0 >= 0.16 - 1e-6 && r2.z1 <= 0.84 + 1e-6 && Math.abs(r2.z0 - r2.css0) < 1e-4 && Math.abs(r2.z1 - r2.css1) < 1e-4
        && Math.abs((r2.z1 - r2.z0) - d.expectW2) < 1e-4;
      return [
        one(d.phase1, d.expectW1, 'Уворот'),
        one(d.phase2, d.expectW2, 'Контратака'),
        chk('Полоса QTE берёт случайное окно из игры', realOk, `уворот ${Number(r1.z0 || 0).toFixed(2)}…${Number(r1.z1 || 0).toFixed(2)} (CSS ${Number(r1.css0 || 0).toFixed(2)}…${Number(r1.css1 || 0).toFixed(2)}), контратака ${Number(r2.z0 || 0).toFixed(2)}…${Number(r2.z1 || 0).toFixed(2)}`),
      ];
    },
  },
];

// ============================================================
//  Полные прогоны: бот играет смену от старта до экрана результата
// ============================================================

function fullShift(id, mode, shift, title, desc, opts = {}) {
  return {
    id, group: 'Полные смены', mode, title,
    desc: desc || 'Бот играет смену целиком: старт из меню/смены, бой, QTE, экран результата. Проверяются укусы, промахи QTE, режимные механики, дистанция оператора и аномалии.',
    fullRun: true, autoQte: false, autoCutscene: false, view: 'game', dur: opts.dur || 360,
    setup(rs, S) {
      const g = S.game;
      const bot = createRunBot();
      bot.attach(g);
      S._bot = bot;
      rs.full = { bot, endMode: '', bossSeen: false };
      if (shift <= 1) g.startNewGame();
      else g.startShift(shift, {});
    },
    tick(rs, dt, S) {
      if (!rs.full) return;
      const g = S.game;
      if (!rs.full.bossSeen && Array.isArray(g.crocs) && g.crocs.some((c) => c.isBoss)) rs.full.bossSeen = true;
      rs.full.bot.step(g, dt, (gg) => { if (typeof gg.advanceCutscene === 'function') gg.advanceCutscene(); });
    },
    ended(rs, S) {
      const g = S.game;
      const d = g.dom || {};
      if (g.mode === 'result' && !g.ending && d.screenResult && !d.screenResult.classList.contains('hidden')) { rs.full.endMode = 'result'; return true; }
      if (g.mode === 'gameover' && d.screenGameover && !d.screenGameover.classList.contains('hidden')) { rs.full.endMode = 'gameover'; return true; }
      return false;
    },
    checks(rs, S) {
      const g = S.game;
      const F = rs.full || {};
      const bot = F.bot;
      const c = (bot && bot.counters) || {};
      const st = g.stats || {};
      const out = [];
      out.push(chk('Смена пройдена до экрана результата', F.endMode === 'result', 'итог: ' + (F.endMode || g.mode) + ', время ' + rs.t.toFixed(1) + ' с'));
      out.push(chk('Герой не получил укусов', (c.bites || 0) === 0 && (st.hitsTaken || 0) === 0 && (c.deaths || 0) === 0, 'укусов ' + (c.bites || 0) + ', hitsTaken ' + (st.hitsTaken || 0) + ', смертей ' + (c.deaths || 0) + ', HP ' + rs.player.hpStart + ' → ' + rs.player.hpLast));
      out.push(chk('Промахов QTE нет', (c.qteMiss || 0) === 0, 'QTE ' + (c.qteSeen || 0) + ', уворотов ' + (c.dodgeOk || 0) + ', контратак ' + (c.counterOk || 0) + ', промахов ' + (c.qteMiss || 0)));
      out.push(chk('Начатые QTE учтены ботом', (c.qteSeen || 0) + (c.qteWinCleared || 0) === (c.qteStart || 0), 'QTE начато ' + (c.qteStart || 0) + ', увидено ' + (c.qteSeen || 0) + ', снято победой ' + (c.qteWinCleared || 0) + ', уворотов ' + (c.dodgeOk || 0) + ', контратак ' + (c.counterOk || 0)));
      if (mode === 'normal') out.push(chk('Бой с крокодилами был (бонки или броски)', (st.bonks || 0) + (st.sandHits || 0) > 0, 'bonks ' + (st.bonks || 0) + ', критов ' + (st.crits || 0) + ', попаданий броском ' + (st.sandHits || 0)));
      if (mode === 'eggs') out.push(chk('Яйца собраны и брошены, ни одно не разбито', (c.eggBreak || 0) === 0 && (c.eggPick || 0) > 0 && (c.eggThrow || 0) > 0, 'собрано ' + (c.eggPick || 0) + ', брошено ' + (c.eggThrow || 0) + ', разбито ' + (c.eggBreak || 0) + ', осталось ' + (g.eggsLeft ? g.eggsLeft() : '—')));
      if (mode === 'selfie') out.push(chk('Селфи-кадр снят, героя не съели', (c.selfieOk || 0) >= 1 && (c.selfieEaten || 0) === 0, 'кадров ' + (c.selfieOk || 0) + ', съеден ' + (c.selfieEaten || 0)));
      if (mode === 'sand') out.push(chk('Песок попадал в пасть', (c.sandHit || 0) >= 1, 'попаданий ' + (c.sandHit || 0) + ', промахов ' + (c.sandMiss || 0)));
      if (mode === 'poop') out.push(chk('Говно попадало в пасть', (c.poopHit || 0) >= 1, 'попаданий ' + (c.poopHit || 0) + ', промахов ' + (c.poopMiss || 0)));
      const d = g.dom || {};
      const txt = (el) => (el && el.textContent ? el.textContent.trim() : '');
      out.push(chk('Погода смены корректна', ALL_WEATHERS.includes(g.weather) && g.night === isNightWeather(g.weather) && (mode !== 'selfie' || NIGHT_WEATHERS.has(g.weather)), 'погода ' + g.weather + ', ночь=' + g.night));
      const bossDef = typeof g.bossForShift === 'function' ? g.bossForShift(shift, mode) : null;
      if (bossDef) out.push(chk('Босс смены вышел на поле', F.bossSeen === true, 'босс ' + bossDef.name + ', замечен=' + !!F.bossSeen));
      const nextHtml = d.btnNext ? d.btnNext.innerHTML : '';
      out.push(chk('Экран результата заполнен', !!txt(d.resScore) && !!txt(d.resTotal) && !!txt(d.resTime) && !!txt(d.resBonus) && !!txt(d.btnNext) && !/Enter/i.test(nextHtml), 'счёт ' + txt(d.resScore) + ', всего ' + txt(d.resTotal) + ', время ' + txt(d.resTime) + ', бонус ' + txt(d.resBonus) + ', кнопка ' + txt(d.btnNext)));
      if (mode === 'selfie' && (c.selfieOk || 0) > 0) out.push(chk('Фото селфи на экране результата', !!(d.resPhoto && !d.resPhoto.classList.contains('hidden') && d.resPhotoImg && String(d.resPhotoImg.getAttribute('src') || '').indexOf('data:image') === 0), 'фото ' + (d.resPhoto && !d.resPhoto.classList.contains('hidden') ? 'видно' : 'скрыто') + ', src ' + (d.resPhotoImg ? String(d.resPhotoImg.getAttribute('src') || '').slice(0, 22) : '—')));
      if (opts.extra) for (const x of opts.extra(c, st, rs, g)) out.push(x);
      const opMin = bot && Number.isFinite(bot.opMin) ? bot.opMin.toFixed(3) : '—';
      out.push(chk('Оператор не ближе OP_MIN_DIST', !!bot && bot.opMin >= OP_MIN_DIST - 0.002, 'мин. дистанция ' + opMin + ' м (нужно ≥ ' + OP_MIN_DIST + ')' + (bot && bot.opMinAt ? ', t=' + bot.opMinAt + ' с (' + bot.opMinMode + ')' : '')));
      out.push(chk('Аномалий бота нет', !!bot && bot.anomalies.length === 0 && !bot.decideErr, 'аномалий ' + (bot ? bot.anomalies.length : '—') + (bot && bot.anomalies.length ? ': ' + bot.anomalies.slice(0, 2).map((a) => a.type + ' ' + a.detail).join('; ') : '') + (bot && bot.decideErr ? ', decideErr' : '')));
      return out;
    },
  };
}

const FULL_SCENARIOS = [
  fullShift('full-normal-1', 'normal', 1, 'Полная смена: обычная 1 (старт из меню, перелаз)'),
  fullShift('full-normal-2', 'normal', 2, 'Полная смена: обычная 2'),
  fullShift('full-normal-3', 'normal', 3, 'Полная смена: обычная 3 (босс Гена)'),
  fullShift('full-normal-4', 'normal', 4, 'Полная смена: обычная 4'),
  fullShift('full-normal-5', 'normal', 5, 'Полная смена: обычная 5'),
  fullShift('full-normal-6', 'normal', 6, 'Полная смена: обычная 6 (босс Клавдия)'),
  fullShift('full-normal-7', 'normal', 7, 'Полная смена: обычная 7'),
  fullShift('full-normal-8', 'normal', 8, 'Полная смена: обычная 8'),
  fullShift('full-normal-9', 'normal', 9, 'Полная смена: обычная 9 (босс Борис, броня)'),
  fullShift('full-normal-10', 'normal', 10, 'Полная смена: обычная 10'),
  fullShift('full-normal-11', 'normal', 11, 'Полная смена: обычная 11'),
  fullShift('full-normal-12', 'normal', 12, 'Полная смена: обычная 12 (босс Зина, ночь)', undefined, { dur: 420 }),
  fullShift('full-normal-13', 'normal', 13, 'Полная смена: обычная 13'),
  fullShift('full-normal-15', 'normal', 15, 'Полная смена: обычная 15 (босс Гена, цикл)', undefined, { dur: 420 }),
  fullShift('full-normal-18', 'normal', 18, 'Полная смена: обычная 18 (босс Клавдия, цикл)', undefined, { dur: 420 }),
  fullShift('full-normal-24', 'normal', 24, 'Полная смена: обычная 24 (босс Зина, ночь, цикл)', undefined, { dur: 480 }),
  fullShift('full-eggs-1', 'eggs', 1, 'Полная смена: яйца 1'),
  fullShift('full-eggs-2', 'eggs', 2, 'Полная смена: яйца 2'),
  fullShift('full-eggs-3', 'eggs', 3, 'Полная смена: яйца 3'),
  fullShift('full-eggs-4', 'eggs', 4, 'Полная смена: яйца 4'),
  fullShift('full-eggs-5', 'eggs', 5, 'Полная смена: яйца 5'),
  fullShift('full-eggs-6', 'eggs', 6, 'Полная смена: яйца 6'),
  fullShift('full-eggs-9', 'eggs', 9, 'Полная смена: яйца 9', undefined, { dur: 420 }),
  fullShift('full-eggs-12', 'eggs', 12, 'Полная смена: яйца 12', undefined, { dur: 420 }),
  fullShift('full-selfie-1', 'selfie', 1, 'Полная смена: селфи 1'),
  fullShift('full-selfie-2', 'selfie', 2, 'Полная смена: селфи 2'),
  fullShift('full-selfie-3', 'selfie', 3, 'Полная смена: селфи 3'),
  fullShift('full-selfie-4', 'selfie', 4, 'Полная смена: селфи 4'),
  fullShift('full-selfie-5', 'selfie', 5, 'Полная смена: селфи 5'),
  fullShift('full-selfie-6', 'selfie', 6, 'Полная смена: селфи 6', undefined, { dur: 420 }),
  fullShift('full-selfie-8', 'selfie', 8, 'Полная смена: селфи 8', undefined, { dur: 420 }),
  fullShift('full-sand-1', 'sand', 1, 'Полная смена: только песок 1'),
  fullShift('full-sand-2', 'sand', 2, 'Полная смена: только песок 2'),
  fullShift('full-sand-3', 'sand', 3, 'Полная смена: только песок 3'),
  fullShift('full-sand-4', 'sand', 4, 'Полная смена: только песок 4'),
  fullShift('full-sand-9', 'sand', 9, 'Полная смена: только песок 9', undefined, { dur: 420 }),
  fullShift('full-poop-1', 'poop', 1, 'Полная смена: только говно 1'),
  fullShift('full-poop-2', 'poop', 2, 'Полная смена: только говно 2'),
  fullShift('full-poop-3', 'poop', 3, 'Полная смена: только говно 3'),
  fullShift('full-poop-4', 'poop', 4, 'Полная смена: только говно 4'),
  fullShift('full-poop-10', 'poop', 10, 'Полная смена: только говно 10', undefined, { dur: 420 }),
];

function chk(name, ok, detail = '') {
  return { name, ok: !!ok, detail: detail || '' };
}

// ============================================================
//  Студия прогонов
// ============================================================

export class RunStudio {
  constructor(game) {
    this.game = game;
    this.open = false;
    this.paused = false;
    this.speed = 1;
    this.loop = false;
    this.optAutoQte = true;
    this.optAutoCutscene = true;
    this.optAutoTrailer = true;
    this.view = 'orbit';
    // fx/fy/fz — точка обзора в мире; follow=true — точка привязана к действию и едет за ним
    this.orbit = { yaw: 0.6, pitch: 0.24, radius: 5.2, pan: 0, fx: 0, fy: 1, fz: 0, follow: true };
    this._ptrs = new Map();
    this._pinch = null;
    this.scenarios = SCENARIOS;
    this.fullScenarios = FULL_SCENARIOS;
    this.results = {};
    this.allReports = null;
    this.fullReports = null;
    this.fullProgress = null;
    this.fullMs = null;
    this._bot = null;
    this._fullRunning = false;
    this._fullToken = 0;
    this._fullSelect = false;
    this._fullMaxSteps = 0;
    this.current = null;
    this.currentId = '';
    this.rs = null;
    this.tab = 'summary';
    this._last = 0;
    this._acc = 0;
    this._hold = 0;
    this._analT = 0;
    this._drag = null;
    this._toastTimer = 0;
    this._saved = null;
    this._tgt = { x: 0, y: 1, z: 0 };
    this._sz = new THREE.Vector2();
    this.optCam = new THREE.PerspectiveCamera(45, 1, 0.04, 320);
    this.optCam.rotation.order = 'YXZ';

    this.#buildDom();
    this.#bindEvents();

    const q = new URLSearchParams(location.search);
    if (q.has('runs')) {
      const id = q.get('runs') || undefined;
      queueMicrotask(() => this.openStudio(id));
    }
  }

  #buildDom() {
    const root = document.createElement('div');
    root.id = 'runs';
    root.className = 'hidden';
    root.innerHTML = `
      <div class="runs-viewport"></div>
      <aside class="runs-panel">
        <div class="runs-brand">
          <div><b>СТУДИЯ ПРОГОНОВ</b><span>сценарии, запись, анализ</span></div>
          <button class="runs-close" type="button" title="Вернуться в игру (F3)">В игру</button>
        </div>
        <div class="runs-list"></div>
      </aside>
      <div class="runs-top">
        <div class="runs-titlebox"><b class="runs-title"></b><span class="runs-desc"></span></div>
        <div class="runs-topright">
          <div class="runs-clock"><span class="runs-tcur">0.00</span> / <span class="runs-tdur">0.00</span> с</div>
        </div>
      </div>
      <div class="runs-controls">
        <div class="runs-row">
          <button class="runs-btn is-play runs-play" type="button" title="Пробел">Пауза</button>
          <button class="runs-btn runs-prev" type="button" title="Предыдущий кадр (стрелка влево)">-1/60</button>
          <button class="runs-btn runs-next" type="button" title="Следующий кадр (стрелка вправо)">+1/60</button>
          <button class="runs-btn runs-restart" type="button" title="Заново (R)">Заново</button>
          <label class="runs-check"><input class="runs-loop" type="checkbox"> цикл</label>
          <label class="runs-speed">скорость
            <select>
              <option value="0.1">0.1x</option>
              <option value="0.25">0.25x</option>
              <option value="0.5">0.5x</option>
              <option value="1" selected>1x</option>
              <option value="2">2x</option>
            </select>
          </label>
          <button class="runs-btn is-runall runs-runall" type="button" title="Прогнать все сценарии разом">Прогнать все</button>
          <button class="runs-btn is-runall runs-runfull" type="button" title="Бот играет все полные смены от старта до экрана результата">Прогнать смены</button>
          <button class="runs-btn runs-anal-toggle" type="button">Анализ</button>
        </div>
        <input class="runs-progress" type="range" min="0" max="1000" value="0" step="1">
        <div class="runs-row">
          <label class="runs-check"><input class="runs-autoqte" type="checkbox" checked> авто-QTE</label>
          <label class="runs-check"><input class="runs-autocut" type="checkbox" checked> авто-катсцены</label>
          <label class="runs-check"><input class="runs-autotrailer" type="checkbox" checked> авто-трейлер</label>
          <span class="runs-views-label">Камера:</span>
          <button class="runs-btn runs-view" data-view="game" type="button" title="Штатная камера игры">Игра</button>
          <button class="runs-btn runs-view" data-view="operator" type="button" title="Камера оператора (в кадре ролика)">Оператор</button>
          <button class="runs-btn runs-view is-active" data-view="orbit" type="button" title="Свободная орбита">Свободная</button>
          <button class="runs-btn runs-cam" data-cam="front" type="button">спереди</button>
          <button class="runs-btn runs-cam" data-cam="three" type="button">3/4</button>
          <button class="runs-btn runs-cam" data-cam="side" type="button">сбоку</button>
          <button class="runs-btn runs-cam" data-cam="back" type="button">сзади</button>
          <button class="runs-btn runs-cam" data-cam="top" type="button">сверху</button>
          <button class="runs-btn runs-cam" data-cam="follow" type="button">следить</button>
          <button class="runs-btn runs-cam" data-cam="reset" type="button">сброс</button>
          <span class="runs-hint">мышь — вращать, ПКМ или средняя кнопка — двигать обзор, колесо — приблизить, двойной клик — вернуть слежение за действием; F3 — студия, H — скрыть панели, Space — пауза, стрелки — кадр</span>
        </div>
      </div>
      <aside class="runs-anal">
        <div class="runs-anal-head"><b>АНАЛИЗ</b><span class="runs-anal-sum">—</span></div>
        <div class="runs-tabs">
          <button class="runs-tab is-active" data-tab="summary" type="button">Сводка</button>
          <button class="runs-tab" data-tab="events" type="button">События</button>
          <button class="runs-tab" data-tab="checks" type="button">Проверки</button>
        </div>
        <div class="runs-anal-body"></div>
      </aside>
      <div class="runs-toast"></div>
    `;
    document.body.appendChild(root);
    this.root = root;
    this.viewportEl = root.querySelector('.runs-viewport');
    this.panelEl = root.querySelector('.runs-panel');
    this.listEl = root.querySelector('.runs-list');
    this.titleEl = root.querySelector('.runs-title');
    this.descEl = root.querySelector('.runs-desc');
    this.tcurEl = root.querySelector('.runs-tcur');
    this.tdurEl = root.querySelector('.runs-tdur');
    this.playBtn = root.querySelector('.runs-play');
    this.prevBtn = root.querySelector('.runs-prev');
    this.nextBtn = root.querySelector('.runs-next');
    this.restartBtn = root.querySelector('.runs-restart');
    this.loopEl = root.querySelector('.runs-loop');
    this.speedEl = root.querySelector('.runs-speed select');
    this.runAllBtn = root.querySelector('.runs-runall');
    this.runFullBtn = root.querySelector('.runs-runfull');
    this.analToggleBtn = root.querySelector('.runs-anal-toggle');
    this.progressEl = root.querySelector('.runs-progress');
    this.autoQteEl = root.querySelector('.runs-autoqte');
    this.autoCutEl = root.querySelector('.runs-autocut');
    this.autoTrailerEl = root.querySelector('.runs-autotrailer');
    this.analEl = root.querySelector('.runs-anal');
    this.analSumEl = root.querySelector('.runs-anal-sum');
    this.analBodyEl = root.querySelector('.runs-anal-body');
    this.toastEl = root.querySelector('.runs-toast');
    this.#buildList();
  }

  #buildList() {
    const groups = [];
    for (const sc of this.scenarios.concat(this.fullScenarios)) {
      let g = groups.find((x) => x.name === sc.group);
      if (!g) { g = { name: sc.group, items: [] }; groups.push(g); }
      g.items.push(sc);
    }
    this.listEl.replaceChildren();
    for (const grp of groups) {
      const wrap = document.createElement('div');
      const h = document.createElement('div');
      h.className = 'runs-group';
      h.textContent = grp.name;
      wrap.appendChild(h);
      for (const sc of grp.items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'runs-item';
        b.dataset.id = sc.id;
        const dot = document.createElement('span');
        dot.className = 'runs-dot';
        const name = document.createElement('span');
        name.className = 'runs-name';
        name.textContent = sc.title;
        b.append(dot, name);
        b.addEventListener('click', () => {
          this.paused = false;
          this.select(sc.id);
        });
        wrap.appendChild(b);
      }
      this.listEl.appendChild(wrap);
    }
  }

  #bindEvents() {
    this.root.querySelector('.runs-close').addEventListener('click', () => this.close());
    this.playBtn.addEventListener('click', () => { this.paused = !this.paused; this.#syncUi(); });
    this.prevBtn.addEventListener('click', () => this.#stepButton(-1));
    this.nextBtn.addEventListener('click', () => this.#stepButton(1));
    this.restartBtn.addEventListener('click', () => { this.paused = false; this.select(this.currentId); });
    this.loopEl.addEventListener('change', () => { this.loop = this.loopEl.checked; });
    this.speedEl.addEventListener('change', () => { this.speed = Number(this.speedEl.value) || 1; });
    this.runAllBtn.addEventListener('click', () => { this.runAll(); });
    if (this.runFullBtn) this.runFullBtn.addEventListener('click', () => { this.runFull(); });
    this.analToggleBtn.addEventListener('click', () => this.root.classList.toggle('runs-anal-open'));
    this.autoQteEl.addEventListener('change', () => { this.optAutoQte = this.autoQteEl.checked; });
    this.autoCutEl.addEventListener('change', () => { this.optAutoCutscene = this.autoCutEl.checked; });
    this.autoTrailerEl.addEventListener('change', () => { this.optAutoTrailer = this.autoTrailerEl.checked; });
    this.progressEl.addEventListener('change', () => {
      const sc = this.current;
      if (!sc) return;
      const target = (Number(this.progressEl.value) / 1000) * (sc.dur || 0);
      this.paused = true;
      this.select(this.currentId);
      this.#advanceTo(target);
      this.paused = true;
      this.#syncUi();
      this.#renderAnal();
    });
    for (const b of this.root.querySelectorAll('.runs-view')) {
      b.addEventListener('click', () => this.setView(b.dataset.view));
    }
    for (const b of this.root.querySelectorAll('.runs-cam')) {
      b.addEventListener('click', () => this.#camPreset(b.dataset.cam));
    }
    for (const b of this.root.querySelectorAll('.runs-tab')) {
      b.addEventListener('click', () => {
        this.tab = b.dataset.tab || 'summary';
        for (const t of this.root.querySelectorAll('.runs-tab')) t.classList.toggle('is-active', t.dataset.tab === this.tab);
        this.#renderAnal();
      });
    }

    // Свободная камера: ЛКМ — вращать вокруг точки обзора, ПКМ или средняя кнопка — двигать
    // точку обзора по миру в плоскости кадра, колесо — плавный зум, два пальца — зум и сдвиг
    this.viewportEl.addEventListener('contextmenu', (e) => e.preventDefault());
    const panBy = (dx, dy) => {
      const o = this.orbit;
      // Пока камера следит за действием, сдвиг сначала открепляет её от субъекта
      if (o.follow) this.#lockFocus();
      const h = Math.max(1, this.viewportEl.clientHeight || window.innerHeight);
      const k = (2 * Math.tan(THREE.MathUtils.degToRad(this.optCam.fov / 2)) * o.radius) / h;
      const cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);
      // Правый и верхний векторы камеры: обзор уезжает в плоскости кадра и не плывёт при вращении
      const rx = -Math.cos(o.yaw), rz = -Math.sin(o.yaw);
      const ux = -Math.sin(o.yaw) * sp, uy = cp, uz = Math.cos(o.yaw) * sp;
      o.fx = clamp(o.fx + (-rx * dx + ux * dy) * k, -80, 80);
      o.fy = clamp(o.fy + uy * dy * k, 0.1, 40);
      o.fz = clamp(o.fz + (-rz * dx + uz * dy) * k, -80, 80);
    };
    this.viewportEl.addEventListener('pointerdown', (e) => {
      if (this.view !== 'orbit') this.#adoptOrbit();
      this._ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { this.viewportEl.setPointerCapture(e.pointerId); } catch { /* нет захвата */ }
      if (this._ptrs.size === 1) {
        this._drag = { x: e.clientX, y: e.clientY, id: e.pointerId, pan: e.button === 2 || e.button === 1 };
        this._pinch = null;
      } else if (this._ptrs.size >= 2) {
        const pts = [...this._ptrs.values()];
        this._drag = null;
        this._pinch = {
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
          cx: (pts[0].x + pts[1].x) / 2,
          cy: (pts[0].y + pts[1].y) / 2,
        };
      }
    });
    this.viewportEl.addEventListener('pointermove', (e) => {
      if (!this._ptrs.has(e.pointerId)) return;
      this._ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this._pinch && this._ptrs.size >= 2) {
        const pts = [...this._ptrs.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        const cx = (pts[0].x + pts[1].x) / 2;
        const cy = (pts[0].y + pts[1].y) / 2;
        const p = this._pinch;
        this.orbit.radius = clamp(this.orbit.radius * (p.dist / dist), 1.8, 18);
        panBy(cx - p.cx, cy - p.cy);
        p.dist = dist; p.cx = cx; p.cy = cy;
        if (this.open) this.#draw();
        return;
      }
      if (!this._drag || this._drag.id !== e.pointerId) return;
      const dx = e.clientX - this._drag.x;
      const dy = e.clientY - this._drag.y;
      this._drag.x = e.clientX;
      this._drag.y = e.clientY;
      if (!dx && !dy) return;
      if (this._drag.pan) panBy(dx, dy);
      else {
        this.orbit.yaw -= dx * 0.008;
        this.orbit.pitch = clamp(this.orbit.pitch + dy * 0.006, -0.2, 1.35);
      }
      if (this.open) this.#draw();
    });
    const endDrag = (e) => {
      const id = e && e.pointerId;
      if (id != null) this._ptrs.delete(id); else this._ptrs.clear();
      if (this._ptrs.size === 1) {
        const [pid, p] = [...this._ptrs.entries()][0];
        this._drag = { x: p.x, y: p.y, id: pid, pan: false };
      } else {
        this._drag = null;
      }
      if (this._ptrs.size < 2) this._pinch = null;
    };
    this.viewportEl.addEventListener('pointerup', endDrag);
    this.viewportEl.addEventListener('pointercancel', endDrag);
    this.viewportEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.view !== 'orbit') this.#adoptOrbit();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const dy = clamp((e.deltaY || 0) * unit, -400, 400);
      this.orbit.radius = clamp(this.orbit.radius * Math.exp(dy * 0.0012), 1.8, 18);
      if (this.open) this.#draw();
    }, { passive: false });
    this.viewportEl.addEventListener('dblclick', (e) => {
      e.preventDefault();
      this.#camPreset('follow');
      this.#toast('Камера снова следит за действием');
    });

    window.addEventListener('resize', () => { if (this.open) this.#draw(); });

    this._onKey = (e) => {
      const code = e.code;
      if (code === 'F3' && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        if (this.open) this.close(); else this.openStudio();
        return;
      }
      if (!this.open) return;
      e.stopPropagation();
      if (code === 'Escape') { e.preventDefault(); this.close(); return; }
      // Пока фокус в поле ввода, списке или на чекбоксе, не мешаем родным клавишам:
      // Space не должен перехватываться как пауза, стрелки — как шаг кадра
      const tg = e.target;
      const tag = tg && tg.tagName;
      const ctl = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || (tg && tg.isContentEditable);
      if (ctl) return;
      if (code === 'KeyH' && !e.repeat) {
        e.preventDefault();
        this.root.classList.toggle('panels-hidden');
        this.#toast(this.root.classList.contains('panels-hidden') ? 'H — показать панели' : 'Панели показаны');
        return;
      }
      if (e.repeat) return;
      if (code === 'Space') { e.preventDefault(); this.paused = !this.paused; this.#syncUi(); }
      else if (code === 'ArrowRight') { e.preventDefault(); this.#stepButton(1); }
      else if (code === 'ArrowLeft') { e.preventDefault(); this.#stepButton(-1); }
      else if (code === 'KeyR') { e.preventDefault(); this.paused = false; this.select(this.currentId); }
    };
    window.addEventListener('keydown', this._onKey, true);
  }

  #toast(text) {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.classList.add('is-on');
    window.clearTimeout(this._toastTimer);
    this._toastTimer = window.setTimeout(() => this.toastEl.classList.remove('is-on'), 1500);
  }

  #stepButton(dir) {
    if (!this.rs || !this.current) return;
    if (dir > 0) {
      this.paused = true;
      this.#stepOnce(true);
      this.#syncUi();
      this.#renderAnal();
      return;
    }
    const target = Math.max(0, this.rs.t - FIXED);
    this.paused = true;
    this.select(this.currentId);
    this.#advanceTo(target);
    this.paused = true;
    this.#syncUi();
    this.#renderAnal();
  }

  #advanceTo(target) {
    const rs = this.rs;
    if (!rs) return;
    let guard = 0;
    while (!rs.ended && rs.t < target && guard < 60 * 120) {
      this.#stepOnce(false);
      guard++;
    }
    this.#draw();
  }

  // ---------- Камера ----------
  #orbitTarget() {
    const g = this.game;
    const t = this._tgt;
    if (g.mode === 'title') { t.x = 0; t.y = 0.9; t.z = 0; return t; }
    const tr = g.trailer;
    if (g.mode === 'trailer' && tr && tr.avatarState) {
      const st = tr.avatarState;
      t.x = st.x; t.y = 1.0 + (st.lift || 0); t.z = st.z;
      return t;
    }
    const p = g.player;
    if (!p) { t.x = 0; t.y = 1; t.z = 0; return t; }
    const c = this.rs && this.rs.mainCroc;
    if (c && c.root && c.root.visible !== false) {
      t.x = (p.x + c.x) / 2;
      t.z = (p.z + c.z) / 2;
    } else {
      t.x = p.x;
      t.z = p.z;
    }
    t.y = 1.0;
    return t;
  }

  /** Зафиксировать текущую точку действия как мировую и открепить камеру от слежения. */
  #lockFocus() {
    const t = this.#orbitTarget();
    this.orbit.fx = t.x;
    this.orbit.fy = t.y;
    this.orbit.fz = t.z;
    this.orbit.follow = false;
  }

  #applyOrbit() {
    const cam = this.optCam;
    const subj = this.#orbitTarget();
    const o = this.orbit;
    const yaw = o.yaw;
    const pitch = o.pitch;
    const r = o.radius;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const rx = -Math.cos(yaw);
    const rz = -Math.sin(yaw);
    let tx, ty, tz;
    if (o.follow || !Number.isFinite(o.fx) || !Number.isFinite(o.fz)) {
      tx = subj.x; ty = subj.y; tz = subj.z;
      o.fx = tx; o.fy = ty; o.fz = tz;
      o.pan = 0;
    } else {
      tx = o.fx; ty = o.fy; tz = o.fz;
      // Горизонтальный сдвиг обзора от субъекта — для сводки и тестов
      o.pan = clamp((tx - subj.x) * rx + (tz - subj.z) * rz, -40, 40);
    }
    cam.position.set(
      tx + Math.sin(yaw) * cp * r,
      Math.max(0.2, ty + sp * r),
      tz - Math.cos(yaw) * cp * r,
    );
    cam.lookAt(tx, ty, tz);
    // Кадр центрируем в свободной части окна между левой и правой панелями
    if (!this.root.classList.contains('panels-hidden')) {
      const leftW = this.panelEl && this.panelEl.offsetParent ? this.panelEl.offsetWidth : 0;
      const rightW = this.analEl && this.analEl.offsetParent ? this.analEl.offsetWidth : 0;
      const off = (leftW - rightW) / 2;
      const size = this.game.renderer.getSize(this._sz);
      const winW = Math.max(1, size.x || window.innerWidth);
      if (off && winW > 10) {
        const visibleW = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * r * (cam.aspect || 1);
        cam.translateX(-(off / winW) * visibleW);
      }
    }
  }

  /** Перейти в орбиту, унаследовав текущий ракурс активной камеры. */
  #adoptOrbit() {
    const g = this.game;
    const cam = this.view === 'operator' ? g.friend.camera : this.view === 'game' ? g.camera : null;
    this.view = 'orbit';
    if (!cam) return;
    const t = this.#orbitTarget();
    const dx = cam.position.x - t.x;
    const dy = cam.position.y - t.y;
    const dz = cam.position.z - t.z;
    const r = Math.max(0.5, Math.hypot(dx, dy, dz));
    this.orbit.yaw = Math.atan2(dx, -dz);
    this.orbit.pitch = clamp(Math.asin(clamp(dy / r, -1, 1)), -0.2, 1.35);
    this.orbit.radius = clamp(r, 1.8, 18);
    this.orbit.pan = 0;
    this.orbit.follow = true;
    this.orbit.fx = t.x; this.orbit.fy = t.y; this.orbit.fz = t.z;
    for (const b of this.root.querySelectorAll('.runs-view')) b.classList.toggle('is-active', b.dataset.view === 'orbit');
  }

  #camPreset(name) {
    const g = this.game;
    const p = g.player;
    const face = p ? p.yaw : 0;
    if (this.view !== 'orbit') this.#adoptOrbit();
    // Любой пресет возвращает камеру к слежению за действием и сбрасывает ручной сдвиг
    this.orbit.follow = true;
    this.orbit.pan = 0;
    if (name === 'front') this.orbit.yaw = -face;
    else if (name === 'three') this.orbit.yaw = -face + 0.6;
    else if (name === 'side') this.orbit.yaw = -face - Math.PI / 2;
    else if (name === 'back') this.orbit.yaw = -face + Math.PI;
    else if (name === 'top') this.orbit.pitch = 1.1;
    else if (name === 'follow') {
      // «Следить»: центрируем камеру на действии и сбрасываем ручной сдвиг
      this.orbit.pitch = clamp(this.orbit.pitch, 0.08, 0.9);
      if (this.view !== 'orbit') this.setView('orbit');
    }
    else if (name === 'reset') {
      this.orbit.yaw = -face + 0.6;
      this.orbit.pitch = 0.24;
      this.orbit.radius = 5.2;
      if (this.view !== 'orbit') this.setView('orbit');
    }
    this.#draw();
  }

  setView(v) {
    if (!['game', 'operator', 'orbit'].includes(v)) return;
    if (v !== 'orbit' && this.view === 'orbit') this.#adoptOrbit();
    this.view = v;
    for (const b of this.root.querySelectorAll('.runs-view')) b.classList.toggle('is-active', b.dataset.view === v);
    this.#draw();
  }

  // ---------- Рендер ----------
  #draw() {
    const g = this.game;
    if (!g || !g.renderer || !g.scene) return;
    const size = g.renderer.getSize(this._sz);
    const w = Math.max(1, size.x || window.innerWidth);
    const h = Math.max(1, size.y || window.innerHeight);
    const asp = w / h;
    let cam;
    if (this.view === 'game') cam = g.camera;
    else if (this.view === 'operator') cam = g.friend.camera;
    else { this.#applyOrbit(); cam = this.optCam; }
    // После записи вертикального кадра у камеры мог остаться чужой aspect: возвращаем текущий
    if (cam.aspect !== asp) cam.aspect = asp;
    cam.updateProjectionMatrix();
    // Штатная камера игры тоже должна иметь правильный aspect для логики прицела/эффектов
    if (g.camera && g.camera !== cam && g.camera.aspect !== asp) {
      g.camera.aspect = asp;
      g.camera.updateProjectionMatrix();
    }
    if (g.friend && g.friend.camera && g.friend.camera !== cam && g.friend.camera.aspect !== asp) {
      g.friend.camera.aspect = asp;
      g.friend.camera.updateProjectionMatrix();
    }
    g.renderer.render(g.scene, cam);
  }

  // ---------- Жизненный цикл ----------
  #makeRs(sc) {
    return {
      id: sc.id,
      t: 0,
      dur: sc.dur || 6,
      ended: false,
      endedHandled: false,
      data: {},
      _pre: { x: 0, z: 0 },
      cutTimer: 0,
      trailerWait: 0,
      _probePrev: 0,
      rec: { frames: 0, slowFrames: 0, freezeFrames: 0, hitStopFrames: 0, minRatio: Infinity, maxRatio: 0 },
      slow: { frames: 0, superFrames: 0, minRatio: Infinity },
      dyingSlowFrames: 0,
      probe: { captures: 0, rawFrames: 0, ringsHidden: 0, markersHidden: 0, emissiveZeroed: 0, emissiveLit: 0, emissiveRestored: 0, cctvFrames: 0, caption: '', cineFrames: 0, cineShot: '', cineShots: [], friendHidden: null, avatarShown: null, viewmodelShown: null },
      qte: {
        seen: false, phase2: false, dodged: null, failed: false, miss: false, counterHit: false,
        swing: false, hold: false, earlyTried: false, earlyDone: false,
        initialYawErr: 0, yawErrAtPhase2: null, yawErrLastBar: null, yawErrAtSwing: null,
        counterHpBefore: null, counterHpAfter: null, croc: null,
        camHeroMin: null,
      },
      dodge: { start: null, dist: 0, maxT: 0, distToCrocAfter: null, active: false, crocAtStart: null },
      player: { hpStart: null, hpMin: null, hpLast: null },
      croc: { tracked: false, name: '', isBoss: false, hpStart: null, hpMin: null, hpLast: null, x: 0, z: 0, state: '', visible: true },
      stats: { bonks: 0, crits: 0, sandHits: 0, poops: 0, eggs: 0, selfies: 0, hitsTaken: 0, sent: 0, prev: null },
      events: [],
      mainCroc: null,
      qteCroc: null,
      full: null,
    };
  }

  // Прервать полный прогон: следующий тик slice увидит новый токен и разрешит promise
  #cancelFull() {
    this._fullToken++;
    this._fullRunning = false;
    this.fullProgress = null;
    if (this._bot) { try { this._bot.detach(); } catch { /* уже снят */ } this._bot = null; }
  }

  select(id) {
    if (this._fullRunning && !this._fullSelect) this.#cancelFull();
    if (this._bot) { try { this._bot.detach(); } catch { /* уже снят */ } this._bot = null; }
    const all = this.scenarios.concat(this.fullScenarios);
    const sc = all.find((s) => s.id === id) || this.scenarios[0];
    if (!sc) return;
    const g = this.game;
    this.currentId = sc.id;
    this.current = sc;
    this._acc = 0;
    this._hold = 0;
    g.resetClip();
    g.toMenu();
    if (g.stats) for (const k of Object.keys(g.stats)) if (typeof g.stats[k] === 'number') g.stats[k] = 0;
    g.gameMode = sc.mode || 'normal';
    if (typeof g.renderModePicker === 'function') g.renderModePicker();
    // Камера ролика задаётся сценарием до setup: запись стартует уже с нужным ракурсом
    g.clipCam = sc.clipCam || 'operator';
    if (g.recorder && typeof g.recorder.setClipCam === 'function') g.recorder.setClipCam(g.clipCam);
    const rs = this.#makeRs(sc);
    this.rs = rs;
    this.paused = false;
    if (sc.setup) {
      try { sc.setup(rs, this); } catch (err) {
        ev(rs, 'err', 'setup: ' + (err && err.message ? err.message : err));
        console.error('[runs] setup', sc.id, err);
      }
    }
    // Начальные значения снимаем сразу после setup, до первого кадра симуляции:
    // укус может случиться уже на первом шаге, и тогда hpStart из #observe был бы уже после урона
    if (g.player) {
      rs.player.hpStart = g.player.hp;
      rs.player.hpMin = g.player.hp;
      rs.player.hpLast = g.player.hp;
    }
    if (rs.mainCroc) {
      const c0 = rs.mainCroc;
      rs.croc.tracked = true;
      rs.croc.name = c0.name || '';
      rs.croc.isBoss = !!c0.isBoss;
      rs.croc.hpStart = c0.hp;
      rs.croc.hpMin = c0.hp;
      rs.croc.hpLast = c0.hp;
    }
    rs._probePrev = (g.recorder && g.recorder._captureProbe && g.recorder._captureProbe.frames) || 0;
    rs.data.prevMode = g.mode;
    rs.data.prevGameMode = g.gameMode;
    rs._g = g;
    g.exitPointerLock();
    this.view = sc.view || 'orbit';
    const p = g.player;
    const face = p ? p.yaw : 0;
    this.orbit.yaw = -face + (sc.cam && sc.cam.yaw != null ? sc.cam.yaw : 0.6);
    this.orbit.pitch = sc.cam && sc.cam.pitch != null ? sc.cam.pitch : 0.24;
    this.orbit.radius = sc.cam && sc.cam.radius != null ? sc.cam.radius : 5.2;
    this.orbit.pan = 0;
    this.orbit.follow = true;
    this._drag = null;
    this._ptrs.clear();
    this._pinch = null;
    this.#syncUi();
    this.#renderAnal();
    this.#draw();
  }

  openStudio(id) {
    if (this.open) { if (id) this.select(id); return; }
    const g = this.game;
    if (typeof window !== 'undefined' && window.__krokopata && window.__krokopata.studio && window.__krokopata.studio.open) {
      try { window.__krokopata.studio.closeStudio(); } catch { /* студия анимаций уже закрыта */ }
    }
    this.open = true;
    this._saved = {
      gameMode: g.gameMode,
      muted: !!(g.sound && g.sound.muted),
      clipCam: g.clipCam,
    };
    try { g.sound.stopVoice(); } catch { /* голос не играет */ }
    if (g.sound) g.sound.muted = true;
    if (typeof g.syncAudioButtons === 'function') { try { g.syncAudioButtons(); } catch { /* нет кнопок */ } }
    g.clipCam = 'operator';
    if (g.recorder && typeof g.recorder.setClipCam === 'function') { try { g.recorder.setClipCam('operator'); } catch { /* нет рекордера */ } }
    if (typeof g.operatorShutUp === 'function') { try { g.operatorShutUp(); } catch { /* нет оператора */ } }
    document.body.classList.add('runs-open');
    this.root.classList.remove('hidden');
    g.exitPointerLock();
    this._last = performance.now();
    const want = id || this.currentId || (this.scenarios[0] && this.scenarios[0].id);
    this.select(want);
    if (this.root.querySelector('.runs-anal-toggle')) {
      // на узком экране анализ открывается кнопкой, по умолчанию закрыт
    }
  }

  close() {
    if (!this.open) return;
    if (this._fullRunning) this.#cancelFull(); else this._fullToken++;
    if (this._bot) { try { this._bot.detach(); } catch { /* уже снят */ } this._bot = null; }
    const g = this.game;
    this.open = false;
    this._drag = null;
    this.root.classList.add('hidden');
    this.root.classList.remove('runs-anal-open', 'panels-hidden');
    document.body.classList.remove('runs-open');
    const app = g.app || document.getElementById('app');
    if (app) app.classList.remove('runs-ui-title', 'runs-ui-trailer');
    try { g.resetClip(); } catch { /* уже сброшено */ }
    const saved = this._saved || {};
    if (saved.clipCam !== undefined) {
      g.clipCam = saved.clipCam;
      if (g.recorder && typeof g.recorder.setClipCam === 'function') {
        try { g.recorder.setClipCam(saved.clipCam); } catch { /* нет рекордера */ }
      }
    }
    if (saved.gameMode !== undefined) g.gameMode = saved.gameMode;
    if (g.sound) g.sound.muted = !!saved.muted;
    if (typeof g.syncAudioButtons === 'function') { try { g.syncAudioButtons(); } catch { /* нет кнопок */ } }
    const size = g.renderer ? g.renderer.getSize(this._sz) : null;
    const asp = size && size.y ? Math.max(1, size.x) / Math.max(1, size.y) : window.innerWidth / Math.max(1, window.innerHeight);
    if (g.friend && g.friend.camera) { g.friend.camera.aspect = asp; g.friend.camera.updateProjectionMatrix(); }
    if (g.camera) { g.camera.aspect = asp; g.camera.updateProjectionMatrix(); }
    try { g.toMenu(); } catch { /* меню уже показано */ }
    g.exitPointerLock();
    this.current = null;
    this.rs = null;
    this.currentId = '';
    this._saved = null;
    this.#syncUi();
  }

  // ---------- Шаг симуляции ----------
  #autoQte(rs, sc) {
    const g = this.game;
    if (sc.autoQte === false || !this.optAutoQte) return;
    if (g.mode !== 'playing') return;
    const q = g.qte;
    if (!q || q.failed || q.stage !== 'bar' || q.lock > 0) return;
    if (!(q.window > 0)) return;
    const p = (q.t - q.delay) / q.window;
    const mode = sc.qteMode || 'normal';
    const center = (q.z0 + q.z1) / 2;
    if (q.phase === 1) {
      // Ранний клик — в самом начале полосы, заведомо до минимально возможного окна
      // (z0 >= 0.16): лок 0.24 с успевает истечь внутри окна даже при самой ранней зоне
      if (mode === 'earlyLate' && !rs.qte.earlyTried && p >= 0.02) {
        rs.qte.earlyTried = true;
        g.tryQte();
        rs.qte.earlyDone = !!(g.qte && g.qte.lock > 0);
        ev(rs, 'qte', `Ранний клик (p=${p.toFixed(2)}): ${rs.qte.earlyDone ? 'лок' : 'промах'}`);
        return;
      }
      if (p >= center) g.tryQte();
    } else {
      if (mode === 'phase1only') return;
      if (p >= center) g.tryQte();
    }
  }

  #stepOnce(draw = false) {
    const S = this;
    const g = S.game;
    const sc = S.current;
    const rs = S.rs;
    if (!sc || !rs || rs.ended) return false;
    const p = g.player;
    rs._pre.x = p ? p.x : 0;
    rs._pre.z = p ? p.z : 0;

    if (g.mode === 'cutscene' && sc.autoCutscene !== false && S.optAutoCutscene) {
      rs.cutTimer += FIXED;
      if (rs.cutTimer >= 1.1) {
        rs.cutTimer = 0;
        if (typeof g.advanceCutscene === 'function') g.advanceCutscene();
      }
    } else rs.cutTimer = 0;

    if (g.mode === 'trailer' && sc.autoNext !== false && S.optAutoTrailer && g.trailer && !g.trailer.ended && g.trailer.waiting) {
      rs.trailerWait += FIXED;
      if (rs.trailerWait >= 0.35) {
        rs.trailerWait = 0;
        g.trailer.next();
      }
    } else rs.trailerWait = 0;

    if (sc.tick) {
      try { sc.tick(rs, FIXED, S); } catch (err) {
        if (!rs.data.tickErr) {
          rs.data.tickErr = String(err && err.message ? err.message : err);
          ev(rs, 'err', 'tick: ' + rs.data.tickErr);
        }
      }
    }
    S.#autoQte(rs, sc);
    g.frameInfo = null;
    g.frame(FIXED, rs.t);
    const rec = g.recorder;
    if (rec && rec.recording) {
      try { rec.capture(FIXED); } catch (err) {
        if (!rs.data.capErr) {
          rs.data.capErr = String(err && err.message ? err.message : err);
          ev(rs, 'err', 'capture: ' + rs.data.capErr);
        }
      }
    }
    try { S.#updateStats(rs, sc); } catch { /* телеметрия */ }
    try { S.#observe(rs, sc); } catch { /* телеметрия */ }
    rs.t += FIXED;
    const byDur = rs.t >= rs.dur;
    let byEnd = false;
    if (sc.ended) {
      try { byEnd = !!sc.ended(rs, S); } catch { byEnd = false; }
    }
    rs.ended = byDur || byEnd;
    if (rs.ended && !rs.endedHandled) {
      rs.endedHandled = true;
      ev(rs, 'end', 'Сценарий завершён');
      S.results[rs.id] = S.#runChecks(rs, sc);
    }
    if (draw) S.#draw();
    return rs.ended;
  }

  #updateStats(rs, sc) {
    const g = this.game;
    const st = g.stats || {};
    const cur = {
      bonks: st.bonks || 0,
      crits: st.crits || 0,
      sandHits: st.sandHits || 0,
      poops: st.poops || 0,
      eggs: st.eggs || 0,
      selfies: st.selfies || 0,
      hitsTaken: st.hitsTaken || 0,
      sent: st.sent || 0,
    };
    if (!rs.stats.prev) {
      rs.stats.prev = { bonks: 0, crits: 0, sandHits: 0, poops: 0, eggs: 0, selfies: 0, hitsTaken: 0, sent: 0 };
    }
    const prev = rs.stats.prev;
    for (const k of Object.keys(cur)) {
      if (cur[k] > prev[k]) ev(rs, 'stat', `${k}: ${prev[k]} → ${cur[k]}`);
      if (cur[k] > (rs.stats[k] || 0)) rs.stats[k] = cur[k];
    }
    if (rs.qte.swing && !rs.qte.counterHit && cur.crits > prev.crits) {
      rs.qte.counterHit = true;
      const c = rs.qte.croc || rs.mainCroc;
      rs.qte.counterHpAfter = c ? c.hp : null;
      ev(rs, 'qte', `Контратака попала: HP крокодила ${rs.qte.counterHpBefore} → ${rs.qte.counterHpAfter}`);
    }
    rs.stats.prev = cur;
  }

  #observe(rs, sc) {
    const g = this.game;
    const fi = g.frameInfo;
    const p = g.player;
    // Телеметрия записи и замедлений
    if (fi) {
      const ratio = fi.realDt > 0 ? fi.simDt / Math.max(1e-6, fi.realDt) : 1;
      if (fi.recNow) {
        rs.rec.frames++;
        rs.rec.minRatio = Math.min(rs.rec.minRatio, ratio);
        rs.rec.maxRatio = Math.max(rs.rec.maxRatio, ratio);
        if (fi.slowActive || fi.superActive) rs.rec.slowFrames++;
        if (ratio < 0.999) rs.rec.slowFrames++;
        if (ratio < 0.001) rs.rec.freezeFrames++;
        if ((fi.hitStop || 0) > 0.0001) rs.rec.hitStopFrames++;
      } else {
        if (fi.slowActive) rs.slow.frames++;
        if (fi.superActive) rs.slow.superFrames++;
        rs.slow.minRatio = Math.min(rs.slow.minRatio, ratio);
      }
      if (fi.dying && !fi.recNow && ratio < 0.999) rs.dyingSlowFrames++;
    }
    // Проба записи: кольца, маркеры и emissive скрыты из кадра ролика
    const probe = g.recorder && g.recorder._captureProbe;
    if (probe) {
      const prev = rs._probePrev || 0;
      const n = Math.max(0, (probe.frames || 0) - prev);
      if (n > 0) {
        rs.probe.captures += n;
        rs.probe.rawFrames += n;
        if (probe.ringsHidden > 0) rs.probe.ringsHidden += n;
        if (probe.markersHidden > 0) rs.probe.markersHidden += n;
        if (probe.emissiveZeroed > 0) rs.probe.emissiveZeroed += probe.emissiveZeroed;
        if (probe.emissiveLit > 0) rs.probe.emissiveLit += probe.emissiveLit;
        if (probe.emissiveRestored > 0) rs.probe.emissiveRestored += probe.emissiveRestored;
        rs._probePrev = probe.frames;
      }
      if (probe.flashMax) rs.probe.flashMax = Math.max(rs.probe.flashMax || 0, probe.flashMax);
      if (probe.cctvFrames) rs.probe.cctvFrames = Math.max(rs.probe.cctvFrames || 0, probe.cctvFrames);
      if (probe.cctvFx) rs.probe.cctvFx = Math.max(rs.probe.cctvFx || 0, probe.cctvFx);
      if (probe.cctvSize) rs.probe.cctvSize = probe.cctvSize;
      if (probe.cctvNight !== undefined) rs.probe.cctvNight = !!probe.cctvNight;
      // Одна подпись камеры наблюдения на весь ролик
      if (probe.caption) rs.probe.caption = probe.caption;
      // Осторожный авто-зум: крайние значения FOV за весь ролик
      if (probe.cctvFov !== undefined) {
        const fmin = probe.cctvFovMin !== undefined ? probe.cctvFovMin : probe.cctvFov;
        const fmax = probe.cctvFovMax !== undefined ? probe.cctvFovMax : probe.cctvFov;
        if (rs.probe.cctvFovMin === undefined || fmin < rs.probe.cctvFovMin) rs.probe.cctvFovMin = fmin;
        if (rs.probe.cctvFovMax === undefined || fmax > rs.probe.cctvFovMax) rs.probe.cctvFovMax = fmax;
      }
      // Доворот PTZ за весь ролик: минимум и максимум yaw/pitch
      if (probe.cctvYaw !== undefined) {
        const ymin = probe.cctvYawMin !== undefined ? probe.cctvYawMin : probe.cctvYaw;
        const ymax = probe.cctvYawMax !== undefined ? probe.cctvYawMax : probe.cctvYaw;
        if (rs.probe.cctvYawMin === undefined || ymin < rs.probe.cctvYawMin) rs.probe.cctvYawMin = ymin;
        if (rs.probe.cctvYawMax === undefined || ymax > rs.probe.cctvYawMax) rs.probe.cctvYawMax = ymax;
        if (rs.probe.cctvPitchMin === undefined || probe.cctvPitch < rs.probe.cctvPitchMin) rs.probe.cctvPitchMin = probe.cctvPitch;
        if (rs.probe.cctvPitchMax === undefined || probe.cctvPitch > rs.probe.cctvPitchMax) rs.probe.cctvPitchMax = probe.cctvPitch;
      }
      if (probe.cineFrames) rs.probe.cineFrames = Math.max(rs.probe.cineFrames || 0, probe.cineFrames);
      if (probe.cineShot) rs.probe.cineShot = probe.cineShot;
      if (Array.isArray(probe.cineShots)) {
        if (!Array.isArray(rs.probe.cineShots)) rs.probe.cineShots = [];
        for (const sh of probe.cineShots) if (!rs.probe.cineShots.includes(sh)) rs.probe.cineShots.push(sh);
      }
      if (probe.friendHidden !== undefined) rs.probe.friendHidden = probe.friendHidden;
      if (probe.avatarShown !== undefined) rs.probe.avatarShown = probe.avatarShown;
      if (probe.viewmodelShown !== undefined) rs.probe.viewmodelShown = probe.viewmodelShown;
      const strongNow = probe.strongFrames || 0;
      if (strongNow > (rs._strongPrev || 0)) rs.probe.strongFrames = (rs.probe.strongFrames || 0) + (strongNow - (rs._strongPrev || 0));
      rs._strongPrev = strongNow;
    }
    // Игрок
    if (p) {
      if (rs.player.hpStart == null) rs.player.hpStart = p.hp;
      rs.player.hpMin = rs.player.hpMin == null ? p.hp : Math.min(rs.player.hpMin, p.hp);
      rs.player.hpLast = p.hp;
    }
    // Отслеживаемый крокодил
    const c = rs.mainCroc;
    if (c) {
      if (!rs.croc.tracked) {
        rs.croc.tracked = true;
        rs.croc.name = c.name || '';
        rs.croc.isBoss = !!c.isBoss;
        rs.croc.hpStart = c.hp;
        rs.croc.hpMin = c.hp;
      }
      rs.croc.hpMin = Math.min(rs.croc.hpMin == null ? c.hp : rs.croc.hpMin, c.hp);
      rs.croc.hpLast = c.hp;
      rs.croc.x = c.x;
      rs.croc.z = c.z;
      rs.croc.state = c.state || '';
      rs.croc.visible = c.root ? c.root.visible !== false : true;
      rs.croc.states = rs.croc.states || [];
      if (c.state && !rs.croc.states.includes(c.state)) rs.croc.states.push(c.state);
      // Замах в красном кольце до открытия QTE: кольцо видно только в состоянии windup
      if (c.state === 'windup' && c.alertRing && c.alertRing.visible) {
        rs.croc.windupRingFrames = (rs.croc.windupRingFrames || 0) + 1;
      }
    }
    // QTE
    const q = g.qte;
    if (q) {
      if (!rs.qte.seen) {
        const cr0 = q.croc || rs.qteCroc || rs.mainCroc;
        rs.qte.openState = cr0 ? cr0.state : '';
      }
      rs.qte.seen = true;
      // Камера QTE при переходе из первой фазы во вторую (смена ракурса) не должна
      // проходить вплотную к голове героя и перекрывать кадр его моделью
      const avG = g.avatar && g.avatar.group;
      if (avG && avG.visible && g.qteCamPhaseK > 0.05 && g.qteCamPhaseK < 0.95) {
        const cp = g.camera.position;
        const dAv = Math.hypot(cp.x - avG.position.x, cp.y - (avG.position.y + 1.5), cp.z - avG.position.z);
        rs.qte.camHeroMin = Math.min(rs.qte.camHeroMin == null ? 99 : rs.qte.camHeroMin, dAv);
      }
      const cr = q.croc || rs.qteCroc || rs.mainCroc;
      if (cr) { rs.qte.croc = cr; rs.qteCroc = cr; }
      // Телеметрия QTE в записи: крокодил должен пройти замах и выпад в реальном времени
      if (q.rec && fi && fi.recNow && cr) {
        rs.qte.recFrames = (rs.qte.recFrames || 0) + 1;
        if (!rs.qte.recCrocStart) rs.qte.recCrocStart = { x: cr.x, z: cr.z };
        rs.qte.recCrocMove = Math.max(rs.qte.recCrocMove || 0, Math.hypot(cr.x - rs.qte.recCrocStart.x, cr.z - rs.qte.recCrocStart.z));
        rs.qte.recStates = rs.qte.recStates || [];
        if (cr.state && !rs.qte.recStates.includes(cr.state)) rs.qte.recStates.push(cr.state);
      }
      if (q.phase === 2 && !rs.qte.phase2) {
        rs.qte.phase2 = true;
        if (rs.qte.counterHpBefore == null && cr) rs.qte.counterHpBefore = cr.hp;
        ev(rs, 'qte', 'Фаза 2: окно контратаки');
      }
      if (q.stage === 'dodged' && !rs.qte.dodged) {
        rs.qte.dodged = 'dodged';
        rs.data.carriedAtDodge = !!g.carriedEgg;
        ev(rs, 'qte', 'Уворот (без контратаки)');
      } else if (q.phase === 2 && !rs.qte.dodged) {
        rs.qte.dodged = 'phase2';
        rs.data.carriedAtDodge = !!g.carriedEgg;
        ev(rs, 'qte', 'Уворот пройден, открыта контратака');
      }
      if (q.stage === 'swing' && !rs.qte.swing) {
        rs.qte.swing = true;
        if (rs.qte.counterHpBefore == null && cr) rs.qte.counterHpBefore = cr.hp;
        ev(rs, 'qte', 'Замах контратаки');
      }
      if (q.stage === 'hold' && !rs.qte.hold) {
        rs.qte.hold = true;
        ev(rs, 'qte', 'Удар контратаки');
      }
      if (q.failed && !rs.qte.failed) {
        rs.qte.failed = true;
        ev(rs, 'qte', 'Провал уворота');
      }
      if (q.stage === 'miss' && !rs.qte.miss) {
        rs.qte.miss = true;
        ev(rs, 'qte', 'Промах второй фазы');
      }
      if (cr && p) {
        const targetYaw = Math.atan2(-(cr.x - p.x), -(cr.z - p.z));
        const err = Math.abs(wrapAngle(targetYaw - p.yaw));
        if (q.stage === 'bar') {
          rs.qte.yawErrLastBar = err;
          if (q.phase === 2) rs.qte.yawErrAtPhase2 = rs.qte.yawErrAtPhase2 == null ? err : Math.min(rs.qte.yawErrAtPhase2, err);
        }
        if (q.stage === 'swing') rs.qte.yawErrAtSwing = rs.qte.yawErrAtSwing == null ? err : Math.min(rs.qte.yawErrAtSwing, err);
      }
    }
    // Отлёт героя при увороте
    if (fi && fi.qteDodgeT >= 0 && p) {
      if (!rs.dodge.start) {
        rs.dodge.start = { x: rs._pre.x, z: rs._pre.z };
        rs.dodge.crocAtStart = rs.qteCroc || rs.mainCroc || null;
      }
      const d = Math.hypot(p.x - rs.dodge.start.x, p.z - rs.dodge.start.z);
      rs.dodge.dist = Math.max(rs.dodge.dist, d);
      rs.dodge.maxT = Math.max(rs.dodge.maxT, fi.qteDodgeT);
      rs.dodge.active = true;
    } else if (rs.dodge.active && p) {
      rs.dodge.active = false;
      const cr = rs.dodge.crocAtStart || rs.qteCroc || rs.mainCroc;
      if (cr) rs.dodge.distToCrocAfter = Math.hypot(p.x - cr.x, p.z - cr.z);
    }

    // Общие события режимов
    if (g.mode !== rs.data.prevMode) {
      ev(rs, 'mode', `Режим: ${rs.data.prevMode || '—'} → ${g.mode}`);
      rs.data.prevMode = g.mode;
    }
    if (g.gameMode !== rs.data.prevGameMode) {
      ev(rs, 'gameMode', `Режим игры: ${rs.data.prevGameMode || '—'} → ${g.gameMode}`);
      rs.data.prevGameMode = g.gameMode;
    }
    if (g.mode === 'dying' && !rs.data.sawDying) {
      rs.data.sawDying = true;
      rs.data.dyingAt = rs.t;
    }
    if (g.mode === 'cutscene' && g.cutscene) {
      rs.data.sawCutscene = true;
      const total = (g.cutscene.slides && g.cutscene.slides.length) || 0;
      rs.data.cutSlides = Math.max(rs.data.cutSlides || 0, total);
      const idx = (g.cutscene.index || 0) + 1;
      if (idx > (rs.data.cutIdxMax || 0)) {
        rs.data.cutIdxMax = idx;
        ev(rs, 'cutscene', `Слайд ${idx}/${total}`);
      }
    }
    if (g.mode === 'climb') {
      if (!rs.data.sawClimb) {
        rs.data.sawClimb = true;
        ev(rs, 'mode', 'Перелаз через забор');
      }
      // Телеметрия перелаза оператора: он лезет следом за героем тем же пролётом,
      // то есть в паре метров от него, а не в стороне
      const c = g.climb;
      const f = g.friend;
      if (c && f) {
        const fd = Math.hypot(f.x - g.player.x, f.z - g.player.z);
        if (c.opClimb >= 0) {
          rs.data.sawOpClimb = true;
          rs.data.opNearClimb = Math.min(rs.data.opNearClimb == null ? Infinity : rs.data.opNearClimb, fd);
        }
        if (c.landed && (c.opClimb >= 0 || Math.hypot(f.x, f.z) <= ARENA.fenceRadius)) {
          rs.data.opWithHeroAtLand = true;
        }
      }
    }
    if (g.mode === 'playing') {
      if (rs.data.sawCutscene || rs.data.sawClimb || this.currentId === 'boss-cutscene' || this.currentId === 'climb-intro') {
        if (rs.data.playingAt == null) {
          rs.data.sawPlaying = true;
          rs.data.playingAt = rs.t;
          if (g.friend) {
            rs.data.opDistAtStart = Math.hypot(g.friend.x - g.player.x, g.friend.z - g.player.z);
            rs.data.opRadiusAtStart = Math.hypot(g.friend.x, g.friend.z);
          }
          ev(rs, 'mode', 'Игра началась');
        }
      }
    }
    const tr = g.trailer;
    if (tr) {
      if (tr.active) rs.data.trailerActive = true;
      if (tr.steps) rs.data.trailerSteps = Math.max(rs.data.trailerSteps || 0, tr.steps.length);
      if (typeof tr.step === 'number' && tr.step >= 0) {
        const prevStep = rs.data.trailerStep == null ? -1 : rs.data.trailerStep;
        if (tr.step > prevStep) {
          rs.data.trailerStep = tr.step;
          ev(rs, 'trailer', `Шаг ${tr.step + 1}/${tr.steps ? tr.steps.length : '?'}`);
        }
      }
    }
  }

  // ---------- Проверки и отчёты ----------
  #runChecks(rs, sc) {
    const g = this.game;
    const out = [];
    let own = [];
    if (sc.checks) {
      try { own = sc.checks(rs, this) || []; } catch (err) {
        own = [chk('Проверки сценария выполнились', false, String(err && err.message ? err.message : err))];
      }
    }
    for (const c of own) out.push({ name: c.name, ok: !!c.ok, detail: c.detail || '' });

    // Общие проверки записи/слоу-мо, если ролик писался
    const have = new Set(out.map((c) => c.name));
    const add = (c) => { if (!have.has(c.name)) { have.add(c.name); out.push(c); } };
    const recFrames = rs.rec.frames;
    if (sc.expectRecord && recFrames === 0) {
      add(chk('Ролик записывался', false, 'запись не стартовала ни на одном кадре'));
    }
    if (recFrames > 0) {
      const minRatio = Number.isFinite(rs.rec.minRatio) ? rs.rec.minRatio : 0;
      add(chk('В записи нет слоу-мо и стоп-кадров', rs.rec.slowFrames === 0 && rs.rec.freezeFrames === 0 && minRatio > 0.999, `слоу-кадров ${rs.rec.slowFrames}, стоп-кадров ${rs.rec.freezeFrames}, min ratio ${minRatio.toFixed(3)}`));
      add(chk('Кадры ролика захвачены', recFrames > 0 && rs.probe.captures > 0, `кадров записи ${recFrames}, захватов ${rs.probe.captures}`));
      add(chk('Кадр ролика без колец и маркеров', rs.probe.captures > 0, `колец скрыто в ${rs.probe.ringsHidden} кадрах, маркеров в ${rs.probe.markersHidden} (0 — в кадре не появлялись)`));
      add(chk('Вспышка на крокодилах в ролике погашена и возвращена', rs.probe.captures > 0 && rs.probe.emissiveRestored >= rs.probe.emissiveLit, `emissive: зажжено ${rs.probe.emissiveLit}, погашено ${rs.probe.emissiveZeroed}, возвращено ${rs.probe.emissiveRestored}`));
    }
    const passed = out.filter((c) => c.ok).length;
    return { checks: out, passed, total: out.length, failed: out.filter((c) => !c.ok).map((c) => c.name), at: Date.now() };
  }

  report() {
    const rs = this.rs;
    const sc = this.current;
    if (!rs || !sc) return null;
    const g = this.game;
    const liveChecks = rs.ended ? (this.results[rs.id] ? this.results[rs.id].checks : this.#runChecks(rs, sc).checks) : this.#runChecks(rs, sc).checks;
    const passed = liveChecks.filter((c) => c.ok).length;
    const r2 = (v, n = 2) => (v == null || !Number.isFinite(v) ? null : +v.toFixed(n));
    const minRec = Number.isFinite(rs.rec.minRatio) ? r2(rs.rec.minRatio, 3) : null;
    const minSlow = Number.isFinite(rs.slow.minRatio) ? r2(rs.slow.minRatio, 3) : null;
    return {
      scenario: { id: sc.id, title: sc.title, group: sc.group, mode: sc.mode || 'normal', ui: sc.ui || 'none', expectRecord: !!sc.expectRecord },
      running: !this.paused && !rs.ended,
      paused: this.paused,
      ended: rs.ended,
      time: r2(rs.t),
      dur: r2(rs.dur),
      progress: r2(rs.dur > 0 ? clamp(rs.t / rs.dur, 0, 1) : 0, 3),
      state: {
        mode: g.mode, gameMode: g.gameMode,
        recorder: !!(g.recorder && g.recorder.recording),
        clipCam: g.clipCam,
        qte: g.qte ? { phase: g.qte.phase, stage: g.qte.stage, failed: !!g.qte.failed, t: r2(g.qte.t) } : null,
      },
      rec: {
        frames: rs.rec.frames, slowFrames: rs.rec.slowFrames, freezeFrames: rs.rec.freezeFrames,
        hitStopFrames: rs.rec.hitStopFrames, minRatio: minRec, maxRatio: r2(rs.rec.maxRatio, 3),
      },
      slow: { frames: rs.slow.frames, superFrames: rs.slow.superFrames, minRatio: minSlow },
      dyingSlowFrames: rs.dyingSlowFrames,
      probe: { ...rs.probe },
      qte: {
        seen: rs.qte.seen, phase2: rs.qte.phase2, dodged: rs.qte.dodged, failed: rs.qte.failed, miss: rs.qte.miss,
        counterHit: rs.qte.counterHit, swing: rs.qte.swing, hold: rs.qte.hold,
        earlyTried: rs.qte.earlyTried, earlyDone: rs.qte.earlyDone,
        initialYawErr: r2(rs.qte.initialYawErr, 3),
        yawErrAtPhase2: r2(rs.qte.yawErrAtPhase2, 3),
        yawErrLastBar: r2(rs.qte.yawErrLastBar, 3),
        yawErrAtSwing: r2(rs.qte.yawErrAtSwing, 3),
        counterHpBefore: rs.qte.counterHpBefore, counterHpAfter: rs.qte.counterHpAfter,
      },
      dodge: {
        dist: r2(rs.dodge.dist), maxT: r2(rs.dodge.maxT, 3),
        distToCrocAfter: r2(rs.dodge.distToCrocAfter),
      },
      croc: {
        tracked: rs.croc.tracked, name: rs.croc.name, isBoss: rs.croc.isBoss,
        hpStart: rs.croc.hpStart, hpMin: rs.croc.hpMin, hpLast: rs.croc.hpLast,
        x: r2(rs.croc.x), z: r2(rs.croc.z),
      },
      player: { hpStart: rs.player.hpStart, hpMin: rs.player.hpMin, hpLast: rs.player.hpLast },
      stats: {
        bonks: rs.stats.bonks, crits: rs.stats.crits, sandHits: rs.stats.sandHits, poops: rs.stats.poops,
        eggs: rs.stats.eggs, selfies: rs.stats.selfies, hitsTaken: rs.stats.hitsTaken, sent: rs.stats.sent,
      },
      checks: liveChecks,
      summary: { passed, total: liveChecks.length, failed: liveChecks.filter((c) => !c.ok).map((c) => c.name) },
      events: rs.events.slice(-200),
    };
  }

  /** Прогнать все сценарии синхронно и вернуть отчёты. */
  runAll() {
    const wasOpen = this.open;
    const keep = this.currentId;
    if (this._fullRunning) this.#cancelFull();
    // Прогон из закрытой студии (например, через API) открывает её по-настоящему:
    // так сохраняются и восстанавливаются режим, камера ролика и звук, а игра возвращается в меню
    if (!wasOpen) this.openStudio(keep || undefined);
    if (wasOpen && !this.currentId && this.scenarios[0]) this.select(this.scenarios[0].id);
    const out = [];
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    for (const sc of this.scenarios) {
      this.open = true;
      this.select(sc.id);
      this.paused = false;
      let guard = 0;
      const maxSteps = 60 * (sc.dur || 6) + 120;
      while (this.rs && !this.rs.ended && guard < maxSteps) {
        this.#stepOnce(false);
        guard++;
      }
      const rep = this.report();
      out.push(rep);
      if (rep) this.results[sc.id] = { checks: rep.checks, passed: rep.summary.passed, total: rep.summary.total, failed: rep.summary.failed, at: Date.now() };
    }
    this.allReports = out;
    const ms = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
    this.allMs = ms;
    if (wasOpen) {
      this.open = true;
      const back = keep || (this.scenarios[0] && this.scenarios[0].id);
      if (back) this.select(back);
      this.tab = 'summary';
      for (const t of this.root.querySelectorAll('.runs-tab')) t.classList.toggle('is-active', t.dataset.tab === 'summary');
      this.#syncUi();
      this.#renderAnal();
    } else {
      this.close();
    }
    return out;
  }

  /** Прогнать все полные смены (бот играет каждую до экрана результата). */
  runFull() {
    if (this._fullRunning) return Promise.resolve(this.fullReports || []);
    const wasOpen = this.open;
    const keep = this.currentId;
    if (!wasOpen) this.openStudio(keep || undefined);
    const token = ++this._fullToken;
    this._fullRunning = true;
    this.paused = true;
    const out = [];
    this.fullReports = out;
    this.fullProgress = { done: 0, total: this.fullScenarios.length };
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const list = this.fullScenarios;
    let idx = -1;
    let curSc = null;
    let guard = 0;
    const store = (sc) => {
      const rep = this.report();
      if (!rep) return;
      out.push(rep);
      this.results[sc.id] = { checks: rep.checks, passed: rep.summary.passed, total: rep.summary.total, failed: rep.summary.failed, at: Date.now() };
      this.fullProgress.done = out.length;
    };
    return new Promise((resolve) => {
      const finish = () => {
        this.fullMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
        this._fullRunning = false;
        if (this._bot) { try { this._bot.detach(); } catch { /* уже снят */ } this._bot = null; }
        if (wasOpen) {
          this.open = true;
          const back = keep || (this.scenarios[0] && this.scenarios[0].id);
          if (back) this.select(back);
          this.tab = 'summary';
          for (const t of this.root.querySelectorAll('.runs-tab')) t.classList.toggle('is-active', t.dataset.tab === 'summary');
          this.#syncUi();
          this.#renderAnal();
        } else {
          this.close();
        }
        resolve(out);
      };
      const slice = () => {
        if (token !== this._fullToken || !this.open) { resolve(out); return; }
        const slice0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        for (;;) {
          if (!curSc || !this.rs || this.rs.ended) {
            if (curSc) store(curSc);
            idx++;
            if (idx >= list.length) { finish(); return; }
            curSc = list[idx];
            this.open = true;
            this._fullSelect = true;
            try { this.select(curSc.id); } finally { this._fullSelect = false; }
            this.paused = true;
            guard = 0;
            this._fullMaxSteps = Math.round(60 * (curSc.dur || 360)) + 240;
            continue;
          }
          if (guard >= this._fullMaxSteps) {
            // Смена не дошла до конца за отведённое время: отчёт сохраняем как есть, проверки покажут причину
            this.rs.ended = true;
            this.results[this.currentId] = this.#runChecks(this.rs, curSc);
            continue;
          }
          this.#stepOnce(false);
          guard++;
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          if (now - slice0 > 45) {
            this.#syncUi();
            // В фоновой вкладке requestAnimationFrame может не тикать: переходим на таймер
            if (typeof document != "undefined" && document.hidden) setTimeout(slice, 0);
            else requestAnimationFrame(slice);
            return;
          }
        }
      };
      slice();
    });
  }

  fullList() {
    return this.fullScenarios.map((s) => ({ id: s.id, title: s.title, group: s.group, mode: s.mode || 'normal', dur: s.dur || 360 }));
  }

  // ---------- Интерфейс ----------
  #syncUi() {
    if (!this.current) return;
    const sc = this.current;
    const rs = this.rs;
    this.titleEl.textContent = sc.title;
    this.descEl.textContent = sc.desc || '';
    this.tdurEl.textContent = (sc.dur || 0).toFixed(1);
    this.tcurEl.textContent = rs ? rs.t.toFixed(2) : '0.00';
    this.playBtn.textContent = this.paused ? 'Играть' : 'Пауза';
    if (rs) {
      this.progressEl.value = String(Math.round((rs.t / Math.max(0.01, sc.dur || 1)) * 1000));
    }
    this.loopEl.checked = this.loop;
    this.speedEl.value = String(this.speed);
    this.autoQteEl.checked = this.optAutoQte;
    this.autoCutEl.checked = this.optAutoCutscene;
    this.autoTrailerEl.checked = this.optAutoTrailer;
    for (const b of this.root.querySelectorAll('.runs-view')) b.classList.toggle('is-active', b.dataset.view === this.view);
    for (const b of this.root.querySelectorAll('.runs-item')) {
      const id = b.dataset.id;
      b.classList.toggle('is-active', id === this.currentId);
      const res = this.results[id];
      const pass = !!(res && res.total > 0 && res.passed === res.total);
      const fail = !!(res && res.passed !== res.total);
      b.classList.toggle('is-pass', pass);
      b.classList.toggle('is-fail', fail);
    }
    if (this.runFullBtn) {
      const fp = this.fullProgress;
      this.runFullBtn.disabled = !!this._fullRunning;
      this.runFullBtn.textContent = this._fullRunning && fp ? 'Смены ' + fp.done + '/' + fp.total : 'Прогнать смены';
    }
    const app = this.game.app || document.getElementById('app');
    if (app) {
      app.classList.toggle('runs-ui-title', sc.ui === 'title');
      app.classList.toggle('runs-ui-trailer', sc.ui === 'trailer');
    }
  }

  #renderAnal() {
    if (!this.open) return;
    const sc = this.current;
    const rs = this.rs;
    if (!sc || !rs) return;
    const rep = this.report();
    if (!rep) return;
    const sum = rep.summary;
    const okAll = sum.total > 0 && sum.passed === sum.total;
    this.analSumEl.textContent = `${sum.passed}/${sum.total}`;
    this.analSumEl.classList.toggle('is-ok', okAll);
    this.analSumEl.classList.toggle('is-bad', !okAll);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
    const kv = (pairs) => `<div class="runs-kv">${pairs.map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div>`;
    const fmt = (v, d = 2) => (v == null || !Number.isFinite(v) ? '—' : Number(v).toFixed(d));
    const body = this.analBodyEl;
    if (this.tab === 'events') {
      const list = rep.events.slice().reverse();
      body.innerHTML = `<div class="runs-sec"><h4>События (${rep.events.length})</h4>${
        list.length ? list.map((e) => `<div class="runs-ev"><b>${fmt(e.t)}</b>${esc(e.text)}</div>`).join('') : '<div class="runs-empty">Событий пока нет</div>'
      }</div>`;
      return;
    }
    if (this.tab === 'checks') {
      body.innerHTML = `<div class="runs-sec"><h4>Проверки сценария</h4>${
        rep.checks.map((c) => `<div class="runs-chk ${c.ok ? 'is-ok' : 'is-bad'}"><span class="runs-badge">${c.ok ? 'OK' : 'FAIL'}</span><div>${esc(c.name)}${c.detail ? `<small>${esc(c.detail)}</small>` : ''}</div></div>`).join('')
      }</div>`;
      return;
    }
    // Сводка
    const parts = [];
    parts.push(`<div class="runs-sec"><h4>Сценарий</h4>${kv([
      ['ID', sc.id],
      ['Группа', sc.group],
      ['Режим игры', sc.mode || 'normal'],
      ['Время', `${fmt(rep.time)} / ${fmt(rep.dur)} с`],
      ['Состояние', `${rep.state.mode}${rep.paused ? ' · пауза' : ''}${rep.ended ? ' · завершён' : ''}`],
      ['Камера', this.view === 'orbit' ? `свободная (${this.orbit.follow ? 'следит за действием' : 'ручной обзор'}, yaw ${fmt(this.orbit.yaw)}, pitch ${fmt(this.orbit.pitch)}, r ${fmt(this.orbit.radius)}${!this.orbit.follow ? `, сдвиг ${fmt(this.orbit.pan)}` : ''})` : this.view === 'operator' ? 'оператор' : 'игра'],
    ])}</div>`);
    parts.push(`<div class="runs-sec"><h4>Запись ролика</h4>${kv([
      ['Идёт запись', rep.state.recorder ? 'да' : 'нет'],
      ['Кадров записи', rep.rec.frames],
      ['Захвачено кадров', rep.probe.captures],
      ['Слоу-мо кадров', `${rep.rec.slowFrames} (min ratio ${rep.rec.minRatio == null ? '—' : rep.rec.minRatio})`],
      ['Стоп-кадров', rep.rec.freezeFrames],
      ['Hit-stop кадров', rep.rec.hitStopFrames],
      ['Кольца скрыты', `${rep.probe.ringsHidden} кадр.`],
      ['Маркеры скрыты', `${rep.probe.markersHidden} кадр.`],
      ['Emissive погашено / зажжено / возвращено', `${rep.probe.emissiveZeroed} / ${rep.probe.emissiveLit} / ${rep.probe.emissiveRestored}`],
      ['Слоу-мо без записи', `${rep.slow.frames} (супер ${rep.slow.superFrames}, min ${rep.slow.minRatio == null ? '—' : rep.slow.minRatio})`],
      ['Слоу-мо гибели', rep.dyingSlowFrames],
    ])}</div>`);
    parts.push(`<div class="runs-sec"><h4>QTE и уворот</h4>${kv([
      ['Увидено / фаза 2', `${rep.qte.seen ? 'да' : 'нет'} / ${rep.qte.phase2 ? 'да' : 'нет'}`],
      ['Уворот', rep.qte.dodged || '—'],
      ['Провал / промах', `${rep.qte.failed ? 'да' : 'нет'} / ${rep.qte.miss ? 'да' : 'нет'}`],
      ['Контратака', rep.qte.counterHit ? 'попала' : (rep.qte.swing ? 'замах без удара' : 'нет')],
      ['Ранний клик', `${rep.qte.earlyTried ? 'да' : 'нет'} (лок: ${rep.qte.earlyDone ? 'да' : 'нет'})`],
      ['Ошибка yaw изначально', `${fmt(rep.qte.initialYawErr, 3)} рад`],
      ['Ошибка yaw на фазе 2', rep.qte.yawErrAtPhase2 == null ? '—' : `${fmt(rep.qte.yawErrAtPhase2, 3)} рад`],
      ['Ошибка yaw на ударе', rep.qte.yawErrAtSwing == null ? '—' : `${fmt(rep.qte.yawErrAtSwing, 3)} рад`],
      ['Отлёт героя', `${fmt(rep.dodge.dist)} м (макс. T ${fmt(rep.dodge.maxT, 3)})`],
      ['HP крокодила до/после', `${rep.qte.counterHpBefore == null ? '—' : rep.qte.counterHpBefore} → ${rep.qte.counterHpAfter == null ? '—' : rep.qte.counterHpAfter}`],
    ])}</div>`);
    parts.push(`<div class="runs-sec"><h4>Игрок и крокодил</h4>${kv([
      ['HP игрока', `${rep.player.hpStart == null ? '—' : rep.player.hpStart} → ${rep.player.hpLast == null ? '—' : rep.player.hpLast} (min ${rep.player.hpMin == null ? '—' : rep.player.hpMin})`],
      ['Крокодил', rep.croc.tracked ? `${rep.croc.name}${rep.croc.isBoss ? ' (босс)' : ''}` : '—'],
      ['HP крокодила', rep.croc.tracked ? `${rep.croc.hpStart} → ${rep.croc.hpLast} (min ${rep.croc.hpMin})` : '—'],
      ['Позиция крокодила', rep.croc.tracked ? `${fmt(rep.croc.x)}, ${fmt(rep.croc.z)}` : '—'],
      ['Статистика', `bonks ${rep.stats.bonks}, crits ${rep.stats.crits}, sand ${rep.stats.sandHits}, poop ${rep.stats.poops}, eggs ${rep.stats.eggs}, selfies ${rep.stats.selfies}, hits ${rep.stats.hitsTaken}, sent ${rep.stats.sent}`],
    ])}</div>`);
    parts.push(`<div class="runs-sec"><h4>Проверки (${sum.passed}/${sum.total})</h4>${
      rep.checks.map((c) => `<div class="runs-chk ${c.ok ? 'is-ok' : 'is-bad'}"><span class="runs-badge">${c.ok ? 'OK' : 'FAIL'}</span><div>${esc(c.name)}${c.detail ? `<small>${esc(c.detail)}</small>` : ''}</div></div>`).join('')
    }</div>`);
    if (rs.data.chips) {
      const ch = rs.data.chips;
      parts.push(`<div class="runs-sec"><h4>Метрики чипов</h4>${kv([
        ['Чипов', ch.count],
        ['Ширина min…max', `${ch.minW}…${ch.maxW} px`],
        ['Ширины', (ch.widths || []).join(', ')],
        ['Разброс по вертикали', `${ch.spreadTop} px`],
        ['Зазоры слева/справа', `${ch.gapL} / ${ch.gapR} px`],
        ['Ширина панели', `${ch.innerW} px`],
      ])}</div>`);
    }
    if (this.allReports && this.allReports.length) {
      const total = this.allReports.length;
      const okN = this.allReports.filter((r) => r && r.summary.total > 0 && r.summary.passed === r.summary.total).length;
      parts.push(`<div class="runs-sec"><h4>Все сценарии: ${okN}/${total} пройдено${this.allMs != null ? ` · ${this.allMs} мс` : ''}</h4>${
        this.allReports.map((r) => `<div class="runs-all-row ${r && r.summary.passed === r.summary.total ? 'is-ok' : 'is-bad'}"><span>${esc(r ? r.scenario.id : '?')}</span><span>${r ? `${r.summary.passed}/${r.summary.total}` : '—'}</span></div>`).join('')
      }</div>`);
    }
    if (this.fullReports && this.fullReports.length) {
      const total = this.fullReports.length;
      const okN = this.fullReports.filter((r) => r && r.summary.total > 0 && r.summary.passed === r.summary.total).length;
      const fp = this.fullProgress;
      parts.push('<div class="runs-sec"><h4>Полные смены: ' + okN + '/' + total + ' пройдено' + (this.fullMs != null ? ' · ' + this.fullMs + ' мс' : '') + (fp ? ' · ' + fp.done + '/' + fp.total : '') + '</h4>' + this.fullReports.map((r) => '<div class="runs-all-row ' + (r && r.summary.passed === r.summary.total ? 'is-ok' : 'is-bad') + '"><span>' + esc(r ? r.scenario.id : '?') + '</span><span>' + (r ? r.summary.passed + '/' + r.summary.total : '—') + '</span></div>').join('') + '</div>');
    }
    body.innerHTML = parts.join('');
  }

  tick(dt) {
    if (!this.open) return;
    if (this._fullRunning) {
      this.#draw();
      this.#syncUi();
      return;
    }
    const rs = this.rs;
    const sc = this.current;
    if (rs && sc) {
      if (rs.ended) {
        if (this.loop) {
          this._hold += dt;
          if (this._hold >= 0.8) {
            this._hold = 0;
            this.select(this.currentId);
            return;
          }
        }
      } else if (!this.paused) {
        this._acc += dt * this.speed;
        let steps = 0;
        while (this._acc >= FIXED && steps < 24 && !rs.ended) {
          this.#stepOnce(false);
          this._acc -= FIXED;
          steps++;
        }
        if (steps >= 24) this._acc = 0;
      }
      this.#draw();
      this.#syncUi();
      this._analT += dt;
      if (this._analT >= 0.12) {
        this._analT = 0;
        this.#renderAnal();
      }
    } else {
      this.#draw();
    }
  }

  /** Синхронно прокрутить текущий сценарий до секунды seconds и вернуть отчёт. */
  advance(seconds, draw = false) {
    const rs = this.rs;
    if (!rs) return null;
    this.paused = true;
    if (seconds < rs.t) {
      this.select(this.currentId);
      this.paused = true;
    }
    const target = Math.min(seconds, rs.dur);
    let guard = 0;
    while (!rs.ended && rs.t < target && guard < 60 * 180) {
      this.#stepOnce(false);
      guard++;
    }
    if (draw) this.#draw();
    this.#syncUi();
    this.#renderAnal();
    return this.report();
  }

  list() {
    return this.scenarios.map((s) => ({ id: s.id, title: s.title, group: s.group, mode: s.mode || 'normal', dur: s.dur || 6 }));
  }

  pause() { this.paused = true; this.#syncUi(); }
  play() { this.paused = false; this.#syncUi(); }
  setSpeed(v) { this.speed = Number(v) || 1; this.#syncUi(); }
  setPanels(hidden) {
    this.root.classList.toggle('panels-hidden', !!hidden);
    this.#draw();
  }
  state() {
    return {
      open: this.open,
      currentId: this.currentId,
      paused: this.paused,
      speed: this.speed,
      loop: this.loop,
      view: this.view,
      orbit: { ...this.orbit },
      time: this.rs ? +this.rs.t.toFixed(3) : 0,
      ended: !!(this.rs && this.rs.ended),
      results: Object.fromEntries(Object.entries(this.results).map(([k, v]) => [k, { passed: v.passed, total: v.total, failed: v.failed }])),
      allReports: this.allReports ? this.allReports.map((r) => r && ({ id: r.scenario.id, passed: r.summary.passed, total: r.summary.total, failed: r.summary.failed })) : null,
      fullReports: this.fullReports ? this.fullReports.map((r) => r && ({ id: r.scenario.id, passed: r.summary.passed, total: r.summary.total, failed: r.summary.failed })) : null,
      fullRunning: !!this._fullRunning,
      fullProgress: this.fullProgress ? { ...this.fullProgress } : null,
    };
  }

  get api() {
    const self = this;
    return {
      get open() { return self.open; },
      openStudio: (id) => self.openStudio(id),
      close: () => self.close(),
      select: (id) => { self.paused = false; self.select(id); },
      list: () => self.list(),
      advance: (seconds, draw = false) => self.advance(seconds, draw),
      report: () => self.report(),
      runAll: () => self.runAll(),
      runFull: () => self.runFull(),
      fullList: () => self.fullList(),
      pause: () => self.pause(),
      play: () => self.play(),
      setSpeed: (v) => self.setSpeed(v),
      setView: (v) => self.setView(v),
      setPanels: (hidden) => self.setPanels(hidden),
      setCam: (name) => self.#camPreset(name),
      tick: (dt) => self.tick(dt),
      state: () => self.state(),
    };
  }
}
