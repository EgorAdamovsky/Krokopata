// Встроенный бот для полноценных прогонов в студии прогонов (F3).
// Играет смену от начала до экрана результата: обычные смены, яйца, селфи, песок, говно.
// Тот же алгоритм, что проверялся внешним CDP-ботом, но без привязки к DOM:
// поза селфи выставляется через game.setSelfiePose/completeSelfie, QTE — через pressAction.
import { ARENA, clamp, SAND } from './config.js';
import { EGG_HAND_MIN, EGG_HAND_MAX, OP_MIN_DIST } from './friend.js';

const POOL = ARENA.pool;
const EYE = ARENA.eyeHeight;

export function createRunBot() {
  const B = {
    time: 0, counters: {}, anomalies: [], anomAgg: {}, errors: [], bites: [],
    csCool: 0.45, throwTarget: null, throwAim: 'mouth', lastThrowT: -99,
    decideErr: null, stallKey: '', stallSince: 0, qteTrace: [], lastQte: null, qteInfo: null,
    lastDodge: null, opMin: Infinity, opMinAt: 0, opMinMode: '',
    // Режим яиц: пока идёт передача яйца в сумку, оператор нарочно впереди героя
    opHandOn: false, opHandMin: Infinity, opHandMax: 0, opHandAt: 0,
    _detach: null,
  };

  function anom(type, detail) {
    const key = type + '|' + detail;
    B.anomAgg[key] = (B.anomAgg[key] || 0) + 1;
    if (B.anomAgg[key] <= 4) B.anomalies.push({ t: Math.round(B.time), type, detail });
  }

  const hyp = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);

  const wrapA = (a) => {
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  };

  B.attach = function (g) {
    if (B._detach) return;
    const saved = [];
    const wrap = (name, tag) => {
      const orig = g[name];
      if (typeof orig !== 'function') { B.counters['missing_' + name] = 1; return; }
      saved.push([name, orig]);
      g[name] = function (...a) {
        let pre = null;
        if (tag === 'bite') {
          const cr = a[0], q = g.qte;
          pre = {
            mode: g.mode, gm: g.gameMode, hp: +g.player.hp.toFixed(0), inv: +(g.player.invuln || 0).toFixed(2),
            hitT: +(g.player.hitT || 0).toFixed(2),
            qte: q ? (q.phase + '/' + q.stage + (q.failed ? '/F' : '') + ':same=' + (q.croc === cr) + ':cst=' + (q.croc ? q.croc.state : '?')) : null,
            slowmoCd: +(g.slowmoCd || 0).toFixed(2), slowmoT: +(g.slowmoT || 0).toFixed(2),
            croc: cr ? (cr.name + ':' + cr.state + ':t' + cr.stateTime.toFixed(2) + ':bi' + (cr.biteImmune ? 1 : 0)) : '?',
          };
        }
        const r = orig.apply(this, a);
        try { B.onCall(tag, a, r, g, pre); } catch (e) { B.errors.push('onCall ' + tag + ': ' + e.message); }
        return r;
      };
    };
    const hooks = [
      ['qteMiss', 'qteMiss'], ['qteDodgeSuccess', 'dodgeOk'], ['qteSuccess', 'counterOk'],
      ['completeSelfie', 'selfieTry'], ['pickupEgg', 'eggPick'], ['throwEgg', 'eggThrow'],
      ['breakEgg', 'eggBreak'], ['resolveSandInMouth', 'sandHit'], ['resolveSandMiss', 'sandMiss'],
      ['finishShift', 'shiftWin'], ['showGameOver', 'deaths'], ['selfieEaten', 'selfieEaten'],
      ['startQte', 'qteStart'], ['applyCounterImpact', 'counterImpact'], ['handleBite', 'bite'],
    ];
    for (const [n, t] of hooks) wrap(n, t);
    B._detach = () => {
      for (const [name, orig] of saved) g[name] = orig;
      saved.length = 0;
      B._detach = null;
    };
  };

  B.detach = function () { if (B._detach) B._detach(); };

  B.onCall = function (tag, a, r, g, pre) {
    const c = B.counters;
    switch (tag) {
      case 'qteMiss':
        c.qteMiss = (c.qteMiss || 0) + 1;
        anom('qteMiss', 'phase=' + (g.qte ? g.qte.phase : '?') + ' failed=' + (g.qte ? g.qte.failed : '?') + ' info=' + JSON.stringify(B.qteInfo) + ' trace=' + B.qteTrace.slice(-10).map((x) => x.s + '/' + x.t + ':' + x.r + ':' + x.st + ':' + x.cst).join(','));
        break;
      case 'dodgeOk': c.dodgeOk = (c.dodgeOk || 0) + 1; B.lastDodge = B.time; break;
      case 'bite': {
        if (!pre || pre.mode !== 'playing') break;
        // Укус при неуязвимости (после предыдущего укуса) урона не наносит — считаем только реальные
        const real = pre.inv <= 0.01 || pre.gm === 'selfie';
        if (real) {
          const rec = Object.assign({ t: Math.round(B.time), shift: g.shift, dmg: a[1], qinfo: B.qteInfo }, pre);
          B.bites.push(rec);
          if (B.bites.length > 40) B.bites.shift();
          anom('bite', JSON.stringify(rec));
          c.bites = (c.bites || 0) + 1;
        } else c.biteBlocked = (c.biteBlocked || 0) + 1;
        break;
      }
      case 'counterOk': c.counterOk = (c.counterOk || 0) + 1; break;
      case 'counterImpact': c.counterImpact = (c.counterImpact || 0) + 1; break;
      case 'qteStart': c.qteStart = (c.qteStart || 0) + 1; break;
      case 'selfieTry':
        if (r) c.selfieOk = (c.selfieOk || 0) + 1;
        else c.selfieNo = (c.selfieNo || 0) + 1;
        break;
      case 'eggPick': if (r) c.eggPick = (c.eggPick || 0) + 1; break;
      case 'eggThrow':
        if (r) c.eggThrow = (c.eggThrow || 0) + 1; else c.eggThrowNo = (c.eggThrowNo || 0) + 1;
        break;
      case 'eggBreak':
        c.eggBreak = (c.eggBreak || 0) + 1;
        anom('eggBreak', 'shift=' + g.shift + ' tilt=' + (g.eggTilt || 0).toFixed(2));
        break;
      case 'sandHit':
        c.sandHit = (c.sandHit || 0) + 1;
        if (a[1]) c.poopHit = (c.poopHit || 0) + 1;
        break;
      case 'sandMiss':
        c.sandMiss = (c.sandMiss || 0) + 1;
        if (a[1]) c.poopMiss = (c.poopMiss || 0) + 1;
        break;
      case 'shiftWin': c.shiftWin = (c.shiftWin || 0) + 1; break;
      case 'deaths':
        c.deaths = (c.deaths || 0) + 1;
        anom('death', 'gm=' + g.gameMode + ' shift=' + g.shift + ' hp=' + g.player.hp);
        break;
      case 'selfieEaten':
        if (r) {
          c.selfieEaten = (c.selfieEaten || 0) + 1;
          anom('selfieEaten', 'shift=' + g.shift + ' d=' + (g.selfiePose ? 'posing' : 'walk'));
        }
        break;
    }
  };

  function setKeys(g, w, s) {
    g.keys.w = !!w;
    g.keys.a = false;
    g.keys.d = false;
    g.keys.s = !!s;
  }

  // Идти к точке: yaw по направлению движения, обход бассейна по касательной
  function steerWalk(g, tx, tz, stopDist) {
    const p = g.player;
    const dx = tx - p.x;
    const dz = tz - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= stopDist) { setKeys(g, false, false); return dist; }
    let ux = dx / dist;
    let uz = dz / dist;
    const px = p.x - POOL.x;
    const pz = p.z - POOL.z;
    const t = -(px * ux + pz * uz);
    if (t > 0 && t < dist) {
      const rx = px + ux * t;
      const rz = pz + uz * t;
      const h = Math.hypot(rx, rz);
      if (h < POOL.r + 1.6) {
        const pl = Math.hypot(px, pz) || 1;
        const rx1 = px / pl;
        const rz1 = pz / pl;
        let tx1 = -rz1;
        let tz1 = rx1;
        if (tx1 * ux + tz1 * uz < 0) { tx1 = -tx1; tz1 = -tz1; }
        ux = tx1 * 0.92 + rx1 * 0.3;
        uz = tz1 * 0.92 + rz1 * 0.3;
        const ul = Math.hypot(ux, uz) || 1;
        ux /= ul;
        uz /= ul;
      }
    }
    p.yaw = Math.atan2(-ux, -uz);
    setKeys(g, true, false);
    return dist;
  }

  function aimPoint(g, x, y, z) {
    const p = g.player;
    const dx = x - p.x;
    const dz = z - p.z;
    const dh = Math.max(0.05, Math.hypot(dx, dz));
    p.yaw = Math.atan2(-dx, -dz);
    p.pitch = clamp(Math.atan2(y - EYE, dh), -1.15, 0.9);
  }
  const v3 = () => {
    const g = B._g;
    return new g.camera.position.constructor();
  };
  function worldOf(c) {
    if (c && c.root && c.root.updateMatrixWorld) c.root.updateMatrixWorld(true);
  }
  function aimMouth(g, c) {
    worldOf(c);
    const v = c.getMouthWorld(v3());
    aimPoint(g, v.x, v.y, v.z);
  }
  function aimCore(g, c) {
    worldOf(c);
    const v = c.getCoreWorld(v3());
    aimPoint(g, v.x, v.y, v.z);
  }
  function mouthXZ(c) {
    worldOf(c);
    const v = c.getMouthWorld(v3());
    return v;
  }

  function nearestCroc(g, pred) {
    const p = g.player;
    let best = null;
    let bd = 1e9;
    for (const c of g.crocs) {
      if (!pred(c)) continue;
      const d = hyp(p.x, p.z, c.x, c.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best ? { c: best, d: bd } : null;
  }

  function pickMouthTarget(g, maxDist) {
    const p = g.player;
    let best = null;
    let bs = 1e9;
    for (const c of g.crocs) {
      if (!c.isTargetable() || c.inPool) continue;
      if (c.state === 'flee' || c.state === 'windup' || c.state === 'lunge' || c.state === 'dive') continue;
      if (!c.isMouthOpen() || c.mouthOpen < 0.42) continue;
      const d = hyp(p.x, p.z, c.x, c.z);
      if (d > maxDist) continue;
      let pri = 0;
      if (c.state === 'recover') pri = -2;
      else if (c.state === 'stunned') pri = -1.5;
      else if (c.state !== 'idle') pri = 1.5;
      const s = pri + d * 0.05;
      if (s < bs) { bs = s; best = c; }
    }
    return best;
  }

  B.qte = function (g) {
    const q = g.qte;
    setKeys(g, false, false);
    if (!q || q.failed || q.stage !== 'bar') return;
    if (B.lastQte !== q) {
      B.lastQte = q;
      B.qteTrace = [];
      B.qteInfo = { croc: q.croc ? q.croc.name : '?', cst: q.croc ? q.croc.state : '?', rec: q.rec, ph: q.phase };
      B.counters.qteSeen = (B.counters.qteSeen || 0) + 1;
    }
    const r = (q.t - q.delay) / q.window;
    B.qteTrace.push({ t: +q.t.toFixed(3), r: +r.toFixed(3), st: q.stage, ph: q.phase, cst: q.croc ? q.croc.state : '?', s: +B.time.toFixed(2) });
    if (B.qteTrace.length > 30) B.qteTrace.shift();
    if (q.phase === 2 && typeof g.canCounterAttack === 'function' && !g.canCounterAttack(q.croc)) return;
    if (q.lock > 0) return;
    if (r >= q.z0 + 0.035 && r <= q.z1 - 0.035) {
      const res = g.pressAction();
      B.counters.pressQte = (B.counters.pressQte || 0) + 1;
      if (res !== 'qte') B.counters.pressQteOdd = (B.counters.pressQteOdd || 0) + 1;
    }
  };

  // ---------- Обычные смены и боссы (правила how_zahuyar) ----------
  // Гена: только песок или говно в открытую пасть; лопата и бросок мимо — блок.
  // Клавдия: пока живы детишки, мать неуязвима; детишек бьём как обычных.
  // Борис: лопата и песок не берут, пробивает только контратака в QTE.
  // Зина: обычный крокодил-босс; отбежала далеко — засыпает (тихий крит ×2).
  // Клавдия, Борис и Зина не требуют отдельного боя: meleeStep сам обходит
  // shovelImmune (мать с детишками, Борис) и бьёт детишек, Зину и обычных.
  function onLand(c) {
    return !!c && !c.inPool && c.state !== 'flee' && c.state !== 'dive' && c.state !== 'swim';
  }
  function findBoss(g, id) {
    for (const c of g.crocs) if (c && c.isBoss && c.bossId === id) return c;
    return null;
  }
  function isMeleeTarget(c) {
    if (!onLand(c) || !c.isTargetable()) return false;
    return !(typeof c.shovelImmune === 'function' && c.shovelImmune());
  }
  // Пасть открыта и гарантированно не закроется, пока груз летит со штыка (release 0.16 с) и попадает (travel 0.3 с)
  function mouthThrowable(c) {
    if (!onLand(c) || !c.isTargetable()) return false;
    const st = c.state;
    if (st !== 'idle' && st !== 'windup' && st !== 'recover' && st !== 'stunned') return false;
    if (typeof c.shovelBlockedReason === 'function') {
      const br = c.shovelBlockedReason();
      if (br === 'armor' || br === 'brood') return false;
    }
    if (!c.isMouthOpen()) return false;
    if (st === 'windup') return c.windupTime - c.stateTime >= SAND.release + 0.06 && c.mouthOpen > 0.36;
    if (st === 'recover') return c.recoverTime - c.stateTime >= SAND.release + 0.05 && c.mouthOpen > 0.36;
    if (st === 'stunned') return !!c.stunOpen && c.stunTime - c.stateTime >= SAND.release + 0.05 && c.mouthOpen > 0.34;
    // idle: пасть приоткрыта на солнце; спящие (ночь) не цель
    if (c.sleepy) return false;
    return c.mouthOpen > 0.42 && !!c.baskOpen && c.baskTimer >= SAND.release + 0.08;
  }
  function pickThrowable(g, maxDist) {
    const p = g.player;
    const list = [];
    for (const c of g.crocs) {
      if (!mouthThrowable(c)) continue;
      const d = hyp(p.x, p.z, c.x, c.z);
      if (d > maxDist) continue;
      list.push({ c, d, k: (c.isBoss ? 0 : 100) + d });
    }
    list.sort((a, b) => a.k - b.k);
    for (const it of list) {
      aimMouth(g, it.c);
      if (g.getAimedCroc('sand') === it.c) return it.c;
    }
    return null;
  }
  function handlePendingThrow(g) {
    setKeys(g, false, false);
    const t = B.throwTarget;
    if (t && !t.inPool && t.state !== 'dive') {
      if (B.throwAim === 'mouth') aimMouth(g, t);
      else if (B.throwAim === 'core') aimCore(g, t);
    }
  }
  // Сбросить заряд в песок подальше от крокодилов: пусть пропадает, а не мешает махать
  function dropCargo(g) {
    const p = g.player;
    if (g.pendingThrow) { handlePendingThrow(g); return false; }
    if (p.sandCooldown > 0) { setKeys(g, false, false); return false; }
    const oldYaw = p.yaw, oldPitch = p.pitch;
    p.pitch = -0.62;
    let bestYaw = null, bestGap = -1;
    for (let i = 0; i < 36; i++) {
      const y = (i / 36) * Math.PI * 2 - Math.PI;
      let gap = Math.PI;
      for (const c of g.crocs) {
        if (c.inPool || c.state === 'dive' || c.state === 'swim') continue;
        const d = hyp(p.x, p.z, c.x, c.z);
        if (d > 21) continue;
        const dy = Math.abs(wrapA(Math.atan2(-(c.x - p.x), -(c.z - p.z)) - y));
        if (dy < gap) gap = dy;
      }
      if (gap <= bestGap) continue;
      p.yaw = y;
      if (g.getAimedCroc('sand')) continue;
      bestGap = gap; bestYaw = y;
    }
    if (bestYaw == null) {
      p.yaw = oldYaw; p.pitch = oldPitch; setKeys(g, false, false);
      B.counters.dropNoYaw = (B.counters.dropNoYaw || 0) + 1;
      return false;
    }
    p.yaw = bestYaw;
    const r = g.pressAction();
    if (r !== 'throw') { p.yaw = oldYaw; p.pitch = oldPitch; return false; }
    B.throwTarget = null; B.throwAim = 'ground'; B.lastThrowT = B.time;
    B.counters.cargoDrop = (B.counters.cargoDrop || 0) + 1;
    return true;
  }
  // Вскоп песка: прицел в землю подальше от крокодилов и кучек, чтобы клик дал 'load'
  function tryDig(g) {
    const p = g.player;
    if (p.sandCooldown > 0 || p.sandLoaded || g.pooped || g.pendingThrow || g.swingT >= 0) return false;
    const oldYaw = p.yaw, oldPitch = p.pitch;
    const list = [];
    for (const c of g.crocs) {
      if (c.inPool || c.state === 'dive' || c.state === 'swim') continue;
      const d = hyp(p.x, p.z, c.x, c.z);
      if (d > 5.8) continue;
      list.push(Math.atan2(-(c.x - p.x), -(c.z - p.z)));
    }
    p.pitch = -0.62;
    let bestYaw = null, bestGap = -1;
    for (let i = 0; i < 36; i++) {
      const y = (i / 36) * Math.PI * 2 - Math.PI;
      let gap = Math.PI;
      for (const y2 of list) {
        const d = Math.abs(wrapA(y2 - y));
        if (d < gap) gap = d;
      }
      if (gap <= bestGap) continue;
      p.yaw = y;
      if (g.getAimedCroc('shovel')) continue;
      if (g.poopsEnabled && g.getAimedPoop()) continue;
      bestGap = gap; bestYaw = y;
    }
    if (bestYaw == null) {
      p.yaw = oldYaw; p.pitch = oldPitch;
      B.counters.digNoYaw = (B.counters.digNoYaw || 0) + 1;
      return false;
    }
    p.yaw = bestYaw;
    const r = g.pressAction();
    B.counters.loadTry = (B.counters.loadTry || 0) + 1;
    if (r !== 'load') {
      B.counters.loadOdd = (B.counters.loadOdd || 0) + 1;
      p.yaw = oldYaw; p.pitch = oldPitch;
      return false;
    }
    return true;
  }
  function meleeStep(g, dt, skip) {
    const p = g.player;
    const near = nearestCroc(g, (c) => isMeleeTarget(c) && !(skip && skip(c)));
    if (!near) { setKeys(g, false, false); return false; }
    const c = near.c;
    const wantDist = c.isKid ? 2.6 : 3.0;
    if (near.d > wantDist + 0.25) {
      if (c.state === 'windup' || c.state === 'lunge') setKeys(g, false, false);
      else steerWalk(g, c.x, c.z, wantDist);
    } else setKeys(g, false, false);
    aimCore(g, c);
    if (g.swingT >= 0 || g.pendingThrow) return false;
    if (near.d > 4.15) return false;
    if (c.state === 'lunge') return false;
    const aim = g.getAimedCroc('shovel');
    if (!aim || !onLand(aim) || (typeof aim.shovelImmune === 'function' && aim.shovelImmune())) return false;
    const r = g.pressAction();
    if (r === 'throw') {
      // meleeStep не зовут с зарядом, но если клик всё же ушёл в бросок — ведём его как обычно
      B.throwTarget = aim; B.throwAim = 'core'; B.lastThrowT = B.time;
      B.counters.meleeOddThrow = (B.counters.meleeOddThrow || 0) + 1;
    } else if (r === 'load') B.counters.meleeLoad = (B.counters.meleeLoad || 0) + 1;
    else if (r === 'swing') B.counters.swingTry = (B.counters.swingTry || 0) + 1;
    return true;
  }
  // Заряд на штыке (песок или говно), а Гены уже нет на суше: бросаем в подходящую пасть,
  // иначе по морде ближнего или просто в землю
  function throwCargo(g) {
    const p = g.player;
    if (g.pendingThrow) { handlePendingThrow(g); return; }
    if (p.sandCooldown > 0) { setKeys(g, false, false); return; }
    const tgt = pickThrowable(g, 17.6);
    if (tgt) {
      setKeys(g, false, false);
      if (g.getAimedCroc('sand') !== tgt) return;
      const r = g.pressAction();
      if (r === 'throw') {
        B.throwTarget = tgt; B.throwAim = 'mouth'; B.lastThrowT = B.time;
        B.counters.cargoThrow = (B.counters.cargoThrow || 0) + 1;
      }
      return;
    }
    const near = nearestCroc(g, (c) => isMeleeTarget(c));
    if (near && near.d <= 15) {
      setKeys(g, false, false);
      aimCore(g, near.c);
      if (g.getAimedCroc('sand') === near.c) {
        const r = g.pressAction();
        if (r === 'throw') {
          B.throwTarget = near.c; B.throwAim = 'core'; B.lastThrowT = B.time;
          B.counters.cargoThrow = (B.counters.cargoThrow || 0) + 1;
        }
      }
      return;
    }
    dropCargo(g);
  }
  function playMelee(g, dt, skip) {
    const p = g.player;
    if (g.pendingThrow) { handlePendingThrow(g); return; }
    if (p.sandLoaded || g.pooped) { throwCargo(g); return; }
    meleeStep(g, dt, skip);
  }
  function playGena(g, dt, gena) {
    const p = g.player;
    if (g.pendingThrow) { handlePendingThrow(g); return; }
    if (p.sandLoaded || g.pooped) {
      if (p.sandCooldown > 0) { setKeys(g, false, false); aimMouth(g, gena); return; }
      const tgt = pickThrowable(g, 17.6);
      if (tgt) {
        setKeys(g, false, false);
        if (g.getAimedCroc('sand') === tgt) {
          const r = g.pressAction();
          if (r === 'throw') {
            B.throwTarget = tgt; B.throwAim = 'mouth'; B.lastThrowT = B.time;
            B.counters.genaThrow = (B.counters.genaThrow || 0) + 1;
          }
        }
        return;
      }
      // Цели в пасть нет: держим Гену на прицеле и ждём окно (замах, промах, солнце).
      // Если Гена появился далеко на суше, подходим на дистанцию броска — иначе заряда
      // песка некуда деть и смена стоит на месте.
      const dG = hyp(p.x, p.z, gena.x, gena.z);
      if (onLand(gena) && dG > 14.5) steerWalk(g, gena.x, gena.z, 13.0);
      else setKeys(g, false, false);
      aimMouth(g, gena);
      return;
    }
    // Груза нет: копаем песок (мигом), если можно; иначе хлопаем обычных крокодилов
    if (p.sandCooldown <= 0 && g.swingT < 0) {
      if (tryDig(g)) return;
    }
    meleeStep(g, dt, (c) => c === gena);
  }
  B.playNormal = function (g, dt) {
    const gena = findBoss(g, 'gena');
    if (gena && onLand(gena)) { playGena(g, dt, gena); return; }
    playMelee(g, dt, null);
  };
  B.playSandPoop = function (g, dt, isPoop) {
    const p = g.player;
    const loaded = !!p.sandLoaded || !!g.pooped;
    if (loaded) {
      if (g.pendingThrow) {
        const t = B.throwTarget;
        if (t && t.isTargetable && t.isTargetable() && !t.inPool) {
          if (B.throwAim === 'mouth' && t.isMouthOpen()) aimMouth(g, t); else aimCore(g, t);
        }
        setKeys(g, false, false);
        return;
      }
      if (p.sandCooldown > 0) { setKeys(g, false, false); return; }
      const tgt = pickMouthTarget(g, 17.2);
      if (tgt) {
        setKeys(g, false, false);
        aimMouth(g, tgt);
        if (g.getAimedCroc('sand') === tgt && tgt.isMouthOpen()) {
          const r = g.pressAction();
          if (r === 'throw') { B.throwTarget = tgt; B.throwAim = 'mouth'; B.lastThrowT = B.time; }
        }
        return;
      }
      const near = nearestCroc(g, (c) => c.isTargetable() && c.state !== 'flee');
      if (!near) { setKeys(g, false, false); return; }
      const cN = near.c;
      if (cN.state === 'windup' || cN.state === 'lunge') setKeys(g, false, false);
      else if (near.d > 3.35) steerWalk(g, cN.x, cN.z, 3.2);
      else setKeys(g, false, false);
      aimCore(g, cN);
      if (isPoop && B.time - B.lastThrowT > 1.6 && near.d < 8.5 && cN.isTargetable() && g.getAimedCroc('sand') === cN) {
        const r = g.pressAction();
        if (r === 'throw') { B.throwTarget = cN; B.throwAim = 'core'; B.lastThrowT = B.time; }
      }
      return;
    }
    if (isPoop) {
      let pile = null;
      let pd = 1e9;
      for (const pl of g.poops) {
        if (!pl.alive) continue;
        const d = hyp(p.x, p.z, pl.x, pl.z);
        if (d < pd) { pd = d; pile = pl; }
      }
      if (!pile) { setKeys(g, false, false); return; }
      if (pd > 2.75) { steerWalk(g, pile.x, pile.z, 2.6); p.pitch = -0.3; return; }
      setKeys(g, false, false);
      aimPoint(g, pile.x, 0.3, pile.z);
      if (p.sandCooldown <= 0) {
        const r = g.pressAction();
        B.counters.loadTry = (B.counters.loadTry || 0) + 1;
        if (r !== 'load') B.counters.loadOdd = (B.counters.loadOdd || 0) + 1;
      }
      return;
    }
    setKeys(g, false, false);
    if (p.sandCooldown > 0) return;
    const near = nearestCroc(g, (c) => c.isTargetable() && c.state !== 'flee');
    if (near) p.yaw = Math.atan2(-(p.x - near.c.x), -(p.z - near.c.z));
    p.pitch = -0.62;
    if (!g.getAimedCroc('shovel')) {
      const r = g.pressAction();
      B.counters.loadTry = (B.counters.loadTry || 0) + 1;
      if (r !== 'load') B.counters.loadOdd = (B.counters.loadOdd || 0) + 1;
    }
  };

  B.playEggs = function (g, dt) {
    const p = g.player;
    if (p.hitT >= 0) { setKeys(g, false, false); return; }
    if (g.carriedEgg) {
      const KICK = 0.0018, RATE = 900;
      const tiltC = g.eggTilt || 0, tv = g.eggTiltV || 0;
      const kick = clamp(-(5.2 * tiltC + 3.4 * tv) * (dt / KICK), -135, 135);
      if (Math.abs(kick) > 1) {
        const need = RATE * dt + Math.abs(kick);
        g.eggMouseDX = (g.eggMouseDX || 0) + Math.sign(kick) * need;
        B.counters.eggStab = (B.counters.eggStab || 0) + 1;
      }
      const v = v3();
      g.eggBagTarget(v);
      const dist = hyp(p.x, p.z, v.x, v.z);
      const tilt = Math.abs(g.eggTilt || 0);
      if (tilt > 0.8) {
        setKeys(g, false, false);
        B.counters.eggHold = (B.counters.eggHold || 0) + 1;
      } else if (dist > EGG_HAND_MAX + 0.35) {
        // Оператор сам подбегает с сумкой впереди-справа: ждём его на месте, а не
        // бросаем яйцо с семи метров; идём навстречу только если он всё ещё далеко
        if (dist > 7.44) steerWalk(g, v.x, v.z, 0);
        else setKeys(g, false, false);
        p.pitch = -0.07;
      } else {
        setKeys(g, false, false);
      }
      p.yaw = Math.atan2(-(v.x - p.x), -(v.z - p.z));
      p.pitch = -0.07;
      // Бросаем только когда оператор с сумкой уже рядом (иначе яйцо летит впустую)
      if (!g.pendingThrow && dist <= EGG_HAND_MAX + 0.4) {
        const aim = g.eggThrowAim();
        if (aim.ok) {
          const r = g.pressAction();
          B.counters.eggThrowTry = (B.counters.eggThrowTry || 0) + 1;
          if (r !== 'throw') B.counters.eggThrowOdd = (B.counters.eggThrowOdd || 0) + 1;
        } else if (dist <= 7.5) B.counters.eggNoAim = (B.counters.eggNoAim || 0) + 1;
      }
      return;
    }
    let best = null;
    let bd = 1e9;
    for (const e of g.eggs) {
      if (g.eggState(e) !== 'nest') continue;
      const d = hyp(p.x, p.z, e.x, e.z);
      if (d < bd) { bd = d; best = e; }
    }
    if (!best) { setKeys(g, false, false); return; }
    if (bd > 2.55) {
      steerWalk(g, best.x, best.z, 2.45);
      p.pitch = -0.1;
      return;
    }
    setKeys(g, false, false);
    const dh = Math.max(0.3, bd);
    p.yaw = Math.atan2(-(best.x - p.x), -(best.z - p.z));
    p.pitch = clamp(Math.atan2(0.42 - EYE, dh), -1.15, 0.9);
    if (g.getAimedEgg() === best && p.sandCooldown <= 0) {
      const r = g.pressAction();
      B.counters.eggPickTry = (B.counters.eggPickTry || 0) + 1;
      if (r !== 'egg') B.counters.eggPickOdd = (B.counters.eggPickOdd || 0) + 1;
    }
  };

  B.playSelfie = function (g, dt) {
    const p = g.player;
    const tgt = g.selfieTarget;
    if (!tgt) { setKeys(g, false, false); return; }
    const sp = g.selfiePose;
    if (sp) {
      setKeys(g, false, false);
      if (!sp.done) {
        if (sp.pose !== g.selfieTask) g.setSelfiePose(g.selfieTask);
        if (sp.pose === g.selfieTask && (sp.held || 0) >= 0.62) g.completeSelfie(sp.croc);
      }
      return;
    }
    worldOf(tgt);
    const mw = mouthXZ(tgt);
    let fx = mw.x - tgt.x, fz = mw.z - tgt.z;
    const fl = Math.hypot(fx, fz) || 1;
    fx /= fl; fz /= fl;
    const dT = hyp(p.x, p.z, tgt.x, tgt.z);
    const sleeping = typeof tgt.isSleeping === 'function' ? tgt.isSleeping() : false;
    const aggressiveOf = (c) => c.state === 'chase' || c.state === 'windup' || c.state === 'lunge' || c.state === 'recover' || c.state === 'stunned';
    const sleepingOf = (c) => typeof c.isSleeping === 'function' && c.isSleeping();
    // Активный преследователь: уходим, пока не отстанет (бросает погоню за 9.5 м)
    let chaser = null, cd = 1e9;
    for (const c of g.crocs) {
      if (c.inPool) continue;
      if (c === tgt && !aggressiveOf(c)) continue;
      if (!aggressiveOf(c)) continue;
      const d = hyp(p.x, p.z, c.x, c.z);
      if (d < cd) { cd = d; chaser = c; }
    }
    // В кадре: цель спит, герой в зоне съёмки со стороны морды — встаём и целимся
    const vx0 = p.x - mw.x, vz0 = p.z - mw.z;
    const vl0 = Math.hypot(vx0, vz0) || 1;
    const frontK = (vx0 * fx + vz0 * fz) / vl0;
    if (sleeping && dT <= 3.58 && frontK >= -0.2 && (!chaser || cd > 7.5)) {
      setKeys(g, false, false);
      p.yaw = Math.atan2(-(tgt.x - p.x), -(tgt.z - p.z));
      p.pitch = -0.1;
      return;
    }
    const LIM = 18.45, POOL_MIN = POOL.r + 1.05;
    const spotOk = (x, z) => {
      if (Math.abs(x) > LIM || Math.abs(z) > LIM) return false;
      if (Math.hypot(x - POOL.x, z - POOL.z) < POOL_MIN) return false;
      const vx = x - mw.x, vz = z - mw.z;
      const vl = Math.hypot(vx, vz) || 1;
      if ((vx * fx + vz * fz) / vl < -0.2) return false;
      for (const c of g.crocs) {
        if (c === tgt || c.inPool || c.state === 'flee' || c.state === 'dive' || c.state === 'swim') continue;
        if (sleepingOf(c) && hyp(x, z, c.x, c.z) < 2.4) return false;
      }
      return true;
    };
    const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
    let gx = null, gz = null;
    if (chaser) {
      const lim = 18.45;
      let bestAng = null, bestScore = 1e9;
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2;
        const ux = Math.cos(ang), uz = Math.sin(ang);
        const qx = p.x + ux * 1.0, qz = p.z + uz * 1.0;
        if (Math.abs(qx) > lim || Math.abs(qz) > lim) continue;
        if (Math.hypot(qx - POOL.x, qz - POOL.z) < POOL.r + 1.0) continue;
        if (tgt !== chaser && dT > 1.8 && hyp(qx, qz, tgt.x, tgt.z) < 1.8) continue;
        let score = -hyp(qx, qz, chaser.x, chaser.z);
        for (const c of g.crocs) {
          if (c === tgt || c === chaser || c.inPool || c.state === 'flee' || c.state === 'dive' || c.state === 'swim') continue;
          const dq = hyp(qx, qz, c.x, c.z);
          if (aggressiveOf(c)) {
            if (dq < 7) score += (7 - dq) * 40;
            continue;
          }
          if (sleepingOf(c)) { if (dq < 2.4) score += (2.4 - dq) * 90; continue; }
          if (dq < 3.4) score += (3.4 - dq) * 45;
          const vr = (c.visionRange || 6.4) + 0.8;
          if (dq < 1.4) score += 250;
          else if (dq < vr) {
            const yawTo = Math.atan2(qx - c.x, qz - c.z);
            const facing = Math.cos(wrapA(yawTo - c.yaw));
            const cosHalf = Math.cos((c.visionHalf || 0.6) + 0.14);
            if (facing > cosHalf) {
              const edge = (facing - cosHalf) / (1 - cosHalf);
              score += (40 + 220 * (c.watch || 0) + 120 * edge) * (1 - 0.4 * dq / vr);
            }
          }
        }
        if (score < bestScore) { bestScore = score; bestAng = ang; }
      }
      if (bestAng == null) { setKeys(g, false, false); return; }
      p.yaw = Math.atan2(-Math.cos(bestAng), -Math.sin(bestAng));
      p.pitch = -0.07;
      setKeys(g, true, false);
      B.counters.selfieRetreat = (B.counters.selfieRetreat || 0) + 1;
      return;
    }
    let prev = B.selfieSpot;
    if (prev && (prev.tgt !== tgt || hyp(prev.x, prev.z, tgt.x, tgt.z) > 0.4 || !spotOk(prev.x, prev.z) || hyp(p.x, p.z, prev.x, prev.z) < 0.3)) prev = null;
    let bestSpot = 1e9;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const cx = tgt.x + Math.cos(a) * 3.42;
      const cz = tgt.z + Math.sin(a) * 3.42;
      if (!spotOk(cx, cz)) continue;
      let sc = hyp(p.x, p.z, cx, cz);
      if (prev) sc += hyp(prev.x, prev.z, cx, cz) * 2.0;
      for (const c of g.crocs) {
        if (c === tgt || c.inPool || c.state === 'flee' || c.state === 'dive' || c.state === 'swim') continue;
        const dq = hyp(cx, cz, c.x, c.z);
        if (aggressiveOf(c)) { if (dq < 7) sc += (7 - dq) * 30; continue; }
        if (sleepingOf(c)) { if (dq < 2.6) sc += (2.6 - dq) * 120; continue; }
        if (dq < 3.4) sc += (3.4 - dq) * 40;
        const vr = (c.visionRange || 6.4) + 0.8;
        if (dq < vr) {
          const yawTo = Math.atan2(cx - c.x, cz - c.z);
          const facing = Math.cos(wrapA(yawTo - c.yaw));
          const cosHalf = Math.cos((c.visionHalf || 0.6) + 0.14);
          if (facing > cosHalf) {
            const edge = (facing - cosHalf) / (1 - cosHalf);
            sc += (40 + 220 * (c.watch || 0) + 120 * edge) * (1 - 0.4 * dq / vr);
          }
        }
      }
      if (sc < bestSpot) { bestSpot = sc; gx = cx; gz = cz; }
    }
    if (gx == null) {
      gx = clamp(tgt.x + fx * 3.42, -LIM, LIM);
      gz = clamp(tgt.z + fz * 3.42, -LIM, LIM);
    }
    B.selfieSpot = { tgt: tgt, x: gx, z: gz };
    const dGoal = hyp(p.x, p.z, gx, gz);
    if (dGoal < 0.45) {
      setKeys(g, false, false);
      p.yaw = Math.atan2(-(tgt.x - p.x), -(tgt.z - p.z));
      p.pitch = -0.1;
      return;
    }
    let bestAng = null, bestScore = 1e9;
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const ux = Math.cos(ang), uz = Math.sin(ang);
      for (let si = 0; si < 3; si++) {
        const step = si === 0 ? 1.0 : si === 1 ? 0.55 : 0.3;
        const qx = p.x + ux * step, qz = p.z + uz * step;
        if (Math.abs(qx) > LIM || Math.abs(qz) > LIM) continue;
        if (Math.hypot(qx - POOL.x, qz - POOL.z) < POOL_MIN) continue;
        if (dT > 1.9 && hyp(qx, qz, tgt.x, tgt.z) < 1.9) continue;
        let score = hyp(qx, qz, gx, gz) + si * 0.04;
        for (const c of g.crocs) {
          if (c === tgt || c.inPool || c.state === 'flee' || c.state === 'dive' || c.state === 'swim') continue;
          const dq = hyp(qx, qz, c.x, c.z);
          if (aggressiveOf(c)) { if (dq < 7) score += (7 - dq) * 40; continue; }
          if (sleepingOf(c)) { if (dq < 2.5) score += (2.5 - dq) * 120; continue; }
          if (dq < 3.4) score += (3.4 - dq) * 45;
          const vr = (c.visionRange || 6.4) + 0.8;
          if (dq < 1.4) score += 250;
          else if (dq < vr) {
            const yawTo = Math.atan2(qx - c.x, qz - c.z);
            const facing = Math.cos(wrapA(yawTo - c.yaw));
            const cosHalf = Math.cos((c.visionHalf || 0.6) + 0.14);
            if (facing > cosHalf) {
              const edge = (facing - cosHalf) / (1 - cosHalf);
              score += (40 + 220 * (c.watch || 0) + 120 * edge) * (1 - 0.4 * dq / vr);
            }
          }
        }
        if (score < bestScore) { bestScore = score; bestAng = ang; }
      }
    }
    if (bestAng == null) { setKeys(g, false, false); return; }
    p.yaw = Math.atan2(-Math.cos(bestAng), -Math.sin(bestAng));
    p.pitch = -0.07;
    setKeys(g, true, false);
  };

  B.decide = function (g, dt) {
    if (g.mode !== 'playing') {
      if (g.mode !== 'cutscene') setKeys(g, false, false);
      return;
    }
    if (g.qte) { B.qte(g); return; }
    const gm = g.gameMode;
    if (gm === 'selfie') B.playSelfie(g, dt);
    else if (gm === 'eggs') B.playEggs(g, dt);
    else if (gm === 'sand') B.playSandPoop(g, dt, false);
    else if (gm === 'poop') B.playSandPoop(g, dt, true);
    else B.playNormal(g, dt);
  };

  B.check = function (g) {
    B._g = g;
    const p = g.player;
    if (!p) return;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z) || !Number.isFinite(p.yaw) || !Number.isFinite(p.pitch)) {
      anom('nanPlayer', 'x=' + p.x + ' z=' + p.z);
    }
    for (const c of g.crocs) {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.z)) { anom('nanCroc', c.name); break; }
    }
    const f = g.friend;
    if (f && Number.isFinite(f.x) && Number.isFinite(f.z)) {
      const d = Math.hypot(f.x - p.x, f.z - p.z);
      // Постановочный перелаз не считается: там оператор лезет вплотную за героем
      if (g.mode !== 'climb') {
        // Режим яиц: пока герой несёт яйцо (и пока оператор не вернулся за спину),
        // он нарочно подбегает впереди-справа с сумкой — это не нарушение дистанции
        if (g.mode === 'playing' && g.gameMode === 'eggs') {
          if (g.carriedEgg || (f.eggHandActive && d < OP_MIN_DIST + 0.5)) B.opHandOn = true;
          else if (d >= OP_MIN_DIST + 0.05) B.opHandOn = false;
        } else {
          B.opHandOn = false;
        }
        if (B.opHandOn) {
          if (d < B.opHandMin) { B.opHandMin = +d.toFixed(3); B.opHandAt = Math.round(B.time); }
          if (d > B.opHandMax) B.opHandMax = +d.toFixed(3);
          if (d < EGG_HAND_MIN - 0.15) anom('opHandClose', g.gameMode + '/' + g.mode + ' d=' + d.toFixed(2));
        } else {
          if (d < B.opMin) { B.opMin = +d.toFixed(3); B.opMinAt = Math.round(B.time); B.opMinMode = g.gameMode + '/' + g.mode; }
          if (d < 6.5) anom('opClose', g.gameMode + '/' + g.mode + ' d=' + d.toFixed(2));
        }
      }
    }
  };

  // Один кадр: проверить состояние и принять решение; саму симуляцию (game.frame) делает вызывающий
  B.step = function (g, dt, advanceCutscene) {
    if (g.mode === 'cutscene') {
      B.csCool -= dt;
      if (B.csCool <= 0) {
        if (advanceCutscene) advanceCutscene(g);
        B.csCool = 0.4;
        setKeys(g, false, false);
      }
    } else {
      B.csCool = 0.45;
    }
    B.check(g);
    try {
      B.decide(g, dt);
    } catch (e) {
      if (!B.decideErr) {
        B.decideErr = String((e && e.stack) || e);
        anom('decideErr', B.decideErr.split('\n').slice(0, 3).join(' | '));
      }
      setKeys(g, false, false);
    }
    if (g.mode === 'playing') {
      let key = g.shift + ':' + g.gameMode + ':land' + (g.landCount ? g.landCount() : -1) + ':egg' + (g.eggsLeft ? g.eggsLeft() : -1) + ':sc' + g.score + ':hp' + Math.round(g.player.hp) + ':c' + g.crocs.length;
      if (g.gameMode === 'selfie') { const st = g.selfieTarget; const dd = st ? Math.hypot(st.x - g.player.x, st.z - g.player.z) : -1; key += ':sf' + (g.stats && g.stats.selfies ? g.stats.selfies : 0) + ':d' + Math.round(dd * 2) + ':sp' + (g.selfiePose ? 1 : 0) + ':ts' + (st ? (st.state || '') + (st.sleepy ? 's' : 'a') : '-'); }
      if (key !== B.stallKey) { B.stallKey = key; B.stallSince = B.time; }
      else if (B.time - B.stallSince > 70) {
        anom('stall', g.gameMode + ' shift=' + g.shift + ' ' + key);
        B.stallSince = B.time;
      }
    }
    B.time += dt;
  };

  return B;
}
