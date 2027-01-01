import * as THREE from 'three';
import { ARENA, SHOVEL, SAND, clamp, wrapAngle } from './config.js';
import { createHeroAnimator } from './anim/heroAnim.js';
import { QTE_DODGE_T, QTE_SLIDE_T, KNOCK, KNOCK_HOPS, KNOCK_AIR, HIT_T, HIT_LAND_AT, KNOCK_V, KNOCK_DECEL, knockAt } from './anim/knock.js';

export { QTE_DODGE_T, QTE_SLIDE_T, KNOCK, KNOCK_HOPS, KNOCK_AIR, HIT_T, HIT_LAND_AT, KNOCK_V, KNOCK_DECEL, knockAt } from './anim/knock.js';
import { mergeRigid } from './batch.js';
import { createShovelModel } from './shovelModel.js';

// Друг-оператор и модель самого тиктокера. Оба собраны из округлых форм
// (капсулы, сферы, цилиндры) в том же стилизованном духе, что и крокодилы.
// Друг бегает рядом с игроком и снимает его со стороны, а модель игрока видна
// только в кадре камеры друга: в первом лице она всегда спрятана.
const POOL = ARENA.pool;
// СТРОГИЙ ЗАПРЕТ: оператор никогда не приближается к герою ближе OP_MIN_DIST.
// Он всегда держится сзади-справа на окружности радиуса BEHIND_RADIUS (≈7.5 м),
// смена стороны идёт по дуге этой окружности, а если герой сам идёт на оператора —
// оператор отступает. Ни в перелазе, ни в селфи, ни в финале дистанция не сокращается.
export const OP_MIN_DIST = 7.0;
// Небольшой запас, чтобы зазор не проседал на округлениях.
const OP_SAFE_GAP = OP_MIN_DIST + 0.04;
// Режим яиц: пока герой несёт яйцо на лопате, оператор подбегает впереди-справа
// и подставляет сумку. С такой дистанции яйцо долетает до горловины броском,
// поэтому в этом случае запрет «не ближе OP_MIN_DIST» не действует.
export const EGG_HAND_MIN = 2.3;
export const EGG_HAND_MAX = 3.0;
const BEHIND_RIGHT = 5.0;
const BEHIND_BACK = 5.6;
// Радиус окружности вокруг героя, на которой стоит оператор (hypot(5.0, 5.6) ≈ 7.508 м).
const BEHIND_RADIUS = Math.hypot(BEHIND_RIGHT, BEHIND_BACK);
// Мёртвая зона «ленивого следа»: в этих пределах оператор просто повторяет движение
// героя на текущем пеленге и не перебегает с места на место без нужды.
const OP_HOLD_MIN = OP_MIN_DIST + 0.42;
const OP_HOLD_MAX = OP_MIN_DIST + 1.25;
// Угол сзади-справа от направления «за спину» (≈0.73 рад).
const BEHIND_ANGLE = Math.atan2(BEHIND_RIGHT, BEHIND_BACK);
// Оставлено для совместимости сигнатур (вперёд оператор больше не выходит).
const FRONT_ANGLE = 0.58;
// Куда смотрит камера друга относительно игрока: чуть вперёд по взгляду,
// но не настолько, чтобы герой уезжал к краю узкого кадра 9:16.
const BEHIND_LEAD = 0.28;
const FRONT_LEAD = 0.1;
// Запас в кадре: взгляд не уводится от героя дальше, чем на половину кадра минус
// половина его силуэта (плечи с лопатой и рост), поэтому герой целиком остаётся в кадре.
const HERO_HALF_W = 0.42;
const HERO_HALF_H = 0.82;
const HERO_FRAME_K = 0.9;
// Плавное время смены стороны (слева/справа от героя), секунд.
const SIDE_SWITCH_T = 4.0;
// На вступительном перелазе герой лезет через пролёт левее центрального столба,
// а оператор бежит следом за ним и забирается в вольер тем же пролётом (см. beginClimb в game.js).
const FRIEND_BOUND = ARENA.playerBound + 0.5;
const FRIEND_FOV = 52;
// Дискретные ступени зума телефона оператора: ширина кадра (FOV).
// 0.8x - широкий угол для селфи и испуга, 1x - основной кадр, 1.5x - крокодил рядом, 2x - крупный план яйца
const FRIEND_ZOOM = [
  { fov: 62.7 },
  { fov: 52.0 },
  { fov: 36.0 },
  { fov: 27.4 },
];
const FRIEND_ZOOM_BASE = 1;
const FRIEND_ZOOM_HYST = 1.0;
// Минимальная пауза между переключениями ступеней: камера не дёргается на границе
const FRIEND_ZOOM_HOLD = 3.2;
// Новая ступень должна продержаться столько секунд, прежде чем телефон её примет:
// короткие всплески прицела и опасности не дёргают зум
const FRIEND_ZOOM_DELAY = 0.9;
// В режиме яиц ступени идут за героем у сумки: переключение чуть быстрее и пауза короче
const FRIEND_BAG_ZOOM_DELAY = 0.45;
const FRIEND_BAG_ZOOM_HOLD = 0.8;
// Ближайшая ступень зума с гистерезисом: на границе ступень не дребезжит туда-сюда
function zoomStepFor(cur, fov) {
  let i = cur;
  while (i < FRIEND_ZOOM.length - 1) {
    const mid = (FRIEND_ZOOM[i].fov + FRIEND_ZOOM[i + 1].fov) / 2;
    if (fov < mid - FRIEND_ZOOM_HYST) i += 1;
    else break;
  }
  while (i > 0) {
    const mid = (FRIEND_ZOOM[i - 1].fov + FRIEND_ZOOM[i].fov) / 2;
    if (fov > mid + FRIEND_ZOOM_HYST) i -= 1;
    else break;
  }
  return i;
}
// Авто-баланс белого и авто-экспозиция телефона по погоде смены:
// [тёплый сдвиг -1..+1 (камера греет холодную сцену), множитель яркости]
const FRIEND_AWB_AE = {
  sunset: [-0.35, 1.0],
  dawn: [-0.3, 1.03],
  day: [0.06, 0.97],
  overcast: [0.22, 1.06],
  night: [0.6, 1.22],
  fogNight: [0.52, 1.2],
  storm: [0.66, 1.24],
};
// Пружина зуму: телефон плавно доводит ступень за ~0.4 с почти без перелёта
const ZOOM_SPRING_K = 78;
const ZOOM_SPRING_C = 18.5;
// Гибель героя в записи: друг пятится, ругается по чату, бежит к забору, а если
// за ним погнался крокодил, оборачивается и получает укус. Телефон падает на песок.
export const DEATH = {
  shockT: 0.75,    // друг в шоке пятится и снимает упавшего героя
  runSpeed: 4.9,   // бежит к забору
  catchDist: 4.3,  // крокодил подобрался, друг замирает и оборачивается
  chaseSpeed: 7.4, // скорость крокодила, который погнался за оператором
  fallT: 0.55,     // телефон падает на песок
  fadeT: 0.85,     // затемнение в конце записи
  escapeEnd: 5.6,  // конец записи, если друг убежал: успевает показать, как героя рвут
  eatenEnd: 8.2,   // конец записи, если друга съели (обычно обрывается раньше, после укуса)
};
// Уворот в QTE (реальное время): резкий уход в бок, короткая задержка в низком выпаде
// и подъём. Общая с game.js длительность, чтобы сброс совпадал с анимацией.

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const _ikDir = new THREE.Vector3();
const _ikPerp = new THREE.Vector3();
const _ikElbow = new THREE.Vector3();
const _ikTarget = new THREE.Vector3();
const _ikUp = new THREE.Vector3();
const _ikFore = new THREE.Vector3();
const _ikQ = new THREE.Quaternion();
const _ikInv = new THREE.Quaternion();
const _ikWrist = new THREE.Vector3();
const _ikAway = new THREE.Vector3();
const _ikShaft = new THREE.Vector3();
const _ikHandX = new THREE.Vector3();
const _ikHandZ = new THREE.Vector3();
const _ikHandM = new THREE.Matrix4();
const _ikHandQ = new THREE.Quaternion();
const _ikTmpQ = new THREE.Quaternion();
const _ikRootPos = new THREE.Vector3();
const _ikRootQ = new THREE.Quaternion();
const _ikRail = new THREE.Vector3();
// От оси запястья до центра ладони, которой держат черенок: кулак обхватывает ось
const PALM_GRIP = 0.115;
// Плавный переход 0..1 на отрезке [a, b]
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Окно фазы: плавно нарастает на [a, b], держится и гаснет на [c, d]
const bump = (x, a, b, c, d) => sstep(a, b, x) * (1 - sstep(c, d, x));
// Точка мира в координатах корпуса: группа персонажа в rootPos с поворотом rootQuat,
// корпус поднят на upperY и наклонён upperQuat. Так кисть ложится точно на жердь забора.
function worldToUpper(wx, wy, wz, rootPos, rootQuat, upperY, upperQuat, out) {
  out.set(wx - rootPos.x, wy - rootPos.y - upperY, wz - rootPos.z);
  _ikTmpQ.copy(rootQuat).invert();
  out.applyQuaternion(_ikTmpQ);
  _ikTmpQ.copy(upperQuat).invert();
  return out.applyQuaternion(_ikTmpQ);
}
// Точка на верхней жерди забора (ось жерди на высоте 1.72, радиус 0.085) и касательная к ней
const RAIL_Y = 1.72;
function railPoint(x, out) {
  const R = ARENA.fenceRadius;
  const xx = clamp(x, -R + 1, R - 1);
  const z = Math.sqrt(R * R - xx * xx);
  out.set(xx, RAIL_Y, z);
  return out;
}
const _opRootPos = new THREE.Vector3();
const _opRootQ = new THREE.Quaternion();
const _opRailAxis = new THREE.Vector3();
const _opIkS = new THREE.Quaternion();
const _opIkE = new THREE.Quaternion();
const _opIkW = new THREE.Quaternion();
const _opProcS = new THREE.Quaternion();
const _opProcE = new THREE.Quaternion();
const _opEuler = new THREE.Euler();
const _opIdQ = new THREE.Quaternion();
const _fallCam = new THREE.Vector3();
const _lookC = { x: 0, y: 0, z: 0 };
const _fallAim = new THREE.Vector3();
const mix = (a, b, t) => a + (b - a) * t;

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.02, flatShading: true, ...opts });
}

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
}

// Угловатая призма: верх и низ можно сделать разной ширины и глубины.
// Из таких деталей собраны торс, конечности, кепки и обувь, чтобы силуэт оставался низкополигональным.
function taper(wTop, dTop, wBot, dBot, h, material, x = 0, y = 0, z = 0) {
  const hwT = wTop / 2;
  const hdT = dTop / 2;
  const hwB = wBot / 2;
  const hdB = dBot / 2;
  const hh = h / 2;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -hwB, -hh, -hdB, hwB, -hh, -hdB, hwB, -hh, hdB, -hwB, -hh, hdB,
        -hwT, hh, -hdT, hwT, hh, -hdT, hwT, hh, hdT, -hwT, hh, hdT,
      ],
      3
    )
  );
  geo.setIndex([
    0, 1, 2, 0, 2, 3,
    4, 6, 5, 4, 7, 6,
    0, 4, 5, 0, 5, 1,
    1, 5, 6, 1, 6, 2,
    2, 6, 7, 2, 7, 3,
    3, 7, 4, 3, 4, 0,
  ]);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  return mesh;
}

// Гранёный шар: голова, плечи, колени и кисти выглядят как низкополигональные.
function ico(radius, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, detail = 0) {
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, detail), material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}

function lowCyl(rTop, rBottom, h, material, x = 0, y = 0, z = 0, seg = 8) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1), material);
  mesh.position.set(x, y, z);
  return mesh;
}

// Стержень между двумя точками: селфи-палка, ручка, перекладины.
function rod(ax, ay, az, bx, by, bz, r, material, seg = 6) {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const len = a.distanceTo(b);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg, 1), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, new THREE.Vector3().subVectors(b, a).normalize());
  return mesh;
}

// Рука из двух сегментов: плечо, локоть и кисть. Плечо висит в корпусе, локоть сгибается,
// поэтому рука тянется к рукояти лопаты или селфи-палки без растягивания рукава.
function makeArm(side, sleeve, cuff, hand, gloveCuff) {
  const L1 = 0.26;
  const L2 = 0.24;
  const tag = side < 0 ? 'armL' : 'armR';
  const shoulder = new THREE.Group();
  shoulder.name = tag;
  shoulder.position.set(side * 0.255, 0.5, 0);
  shoulder.add(ico(0.093, sleeve, 0, 0, 0, 1.05, 0.9, 0.98, 0));
  shoulder.add(taper(0.165, 0.165, 0.14, 0.145, 0.26, sleeve, 0, -0.13, 0));
  const elbow = new THREE.Group();
  elbow.name = tag + 'Elbow';
  elbow.position.set(0, -L1, 0);
  elbow.add(ico(0.072, sleeve, 0, 0, 0, 1, 0.9, 0.95, 0));
  elbow.add(taper(0.14, 0.145, 0.115, 0.12, 0.23, sleeve, 0, -0.115, 0));
  elbow.add(box(0.132, 0.055, 0.14, gloveCuff, 0, -0.232, 0));
  const wrist = new THREE.Group();
  wrist.name = tag + 'Wrist';
  wrist.position.set(0, -0.24, 0);
  wrist.add(taper(0.105, 0.095, 0.09, 0.085, 0.105, hand, 0, -0.05, 0));
  // Четыре пальца и большой палец отдельными блоками: кисть читается как сжатая ладонь
  for (let i = 0; i < 4; i++) {
    const x = -0.033 + i * 0.022;
    wrist.add(box(0.019, 0.07, 0.09, hand, x, -0.132, -0.004));
  }
  wrist.add(box(0.034, 0.062, 0.05, hand, -side * 0.062, -0.06, -0.025));
  elbow.add(wrist);
  shoulder.add(elbow);
  return { shoulder, elbow, wrist, hand: wrist, L1, L2 };
}

// Двухзвенная IK: ставит ладонь в target (координаты корпуса), локоть отводит в сторону полюса.
// Если задана ось axis (черенок лопаты, рукоять палки или жердь забора), кулак
// разворачивается поперёк оси и обхватывает её, а запястье отводится от точки хвата
// к плечу. Раньше запястье приходило в цель, а кулак смотрел вдоль предплечья наугад:
// кисть проваливалась сквозь черенок и не держала его.
function solveArm(arm, target, poleX, poleY, poleZ, axis) {
  const sx = arm.shoulder.position.x;
  const sy = arm.shoulder.position.y;
  const sz = arm.shoulder.position.z;
  _ikWrist.copy(target);
  const gripping = !!axis;
  if (gripping) {
    _ikAway.set(sx - target.x, sy - target.y, sz - target.z);
    if (_ikAway.lengthSq() < 1e-6) _ikAway.set(0, 1, 0);
    _ikAway.normalize();
    _ikWrist.addScaledVector(_ikAway, PALM_GRIP);
  }
  _ikDir.set(_ikWrist.x - sx, _ikWrist.y - sy, _ikWrist.z - sz);
  let dist = _ikDir.length();
  if (dist < 0.001) {
    _ikDir.set(0, -1, 0);
    dist = 0.001;
  } else {
    _ikDir.multiplyScalar(1 / dist);
  }
  const maxReach = arm.L1 + arm.L2 - 0.006;
  const minReach = Math.abs(arm.L1 - arm.L2) + 0.012;
  dist = clamp(dist, minReach, maxReach);
  _ikTarget.copy(_ikDir).multiplyScalar(dist);
  const a = (arm.L1 * arm.L1 - arm.L2 * arm.L2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, arm.L1 * arm.L1 - a * a));
  _ikPerp.set(poleX, poleY, poleZ);
  _ikPerp.addScaledVector(_ikDir, -_ikPerp.dot(_ikDir));
  if (_ikPerp.lengthSq() < 0.000001) _ikPerp.set(0.6, -1, 0);
  _ikPerp.normalize();
  _ikElbow.copy(_ikDir).multiplyScalar(a).addScaledVector(_ikPerp, h);
  _ikUp.copy(_ikElbow).normalize();
  _ikQ.setFromUnitVectors(DOWN, _ikUp);
  arm.shoulder.quaternion.copy(_ikQ);
  _ikFore.copy(_ikTarget).sub(_ikElbow).normalize();
  _ikInv.copy(_ikQ).invert();
  _ikFore.applyQuaternion(_ikInv);
  arm.elbow.quaternion.setFromUnitVectors(DOWN, _ikFore);
  if (!gripping) {
    arm.wrist.quaternion.identity();
    return;
  }
  // Ось X кисти идёт вдоль черенка (по касательной к жерди), ось Y — от ладони к запястью.
  // От оси черенка берём составляющую, перпендикулярную Y: так кулак обхватывает ось.
  _ikHandX.copy(axis).addScaledVector(_ikAway, -_ikShaft.copy(axis).dot(_ikAway));
  if (_ikHandX.lengthSq() < 1e-4) {
    _ikHandX.crossVectors(_ikAway, UP);
    if (_ikHandX.lengthSq() < 1e-4) _ikHandX.set(1, 0, 0);
  }
  _ikHandX.normalize();
  _ikHandZ.crossVectors(_ikHandX, _ikAway).normalize();
  _ikHandM.makeBasis(_ikHandX, _ikAway, _ikHandZ);
  _ikHandQ.setFromRotationMatrix(_ikHandM);
  // Кисть — дочерняя к локтю, поэтому её ориентацию переводим в локальные координаты
  _ikInv.copy(_ikQ).multiply(arm.elbow.quaternion).invert();
  arm.wrist.quaternion.copy(_ikInv).multiply(_ikHandQ);
}

function shadowed(group) {
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
    }
  });
  return group;
}

/** Склеить меши внутри каждой жёсткой группы персонажа (п.17): elbows, knees, голова, телефон, лопата. */
function mergeRigidTree(root) {
  const groups = [];
  root.traverse((o) => {
    if (o.isGroup) groups.push(o);
  });
  // Снизу вверх: сначала дети, потом родители
  for (let i = groups.length - 1; i >= 0; i--) mergeRigid(groups[i]);
}

// Оператор всегда на окружности BEHIND_RADIUS вокруг героя: side = 1 — сзади-справа,
// side = -1 — сзади-слева, промежуточные значения — дуга смены стороны. Радиус постоянный,
// поэтому ни смена стороны, ни любое другое движение не сокращают дистанцию до героя.
function targetSpot(px, pz, yaw, side, out) {
  const s = clamp(side, -1, 1);
  const th = s * BEHIND_ANGLE;
  const right = BEHIND_RADIUS * Math.sin(th);
  const back = BEHIND_RADIUS * Math.cos(th);
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);
  const rgtX = Math.cos(yaw);
  const rgtZ = -Math.sin(yaw);
  out.x = px + rgtX * right - fwdX * back;
  out.z = pz + rgtZ * right - fwdZ * back;
  return out;
}

function spotValid(x, z) {
  if (Math.hypot(x, z) > FRIEND_BOUND) return false;
  if (Math.hypot(x - POOL.x, z - POOL.z) < POOL.r + 1.4) return false;
  return true;
}

function clampToArena(x, z, out) {
  let rr = Math.hypot(x, z);
  if (rr > FRIEND_BOUND) {
    x *= FRIEND_BOUND / rr;
    z *= FRIEND_BOUND / rr;
  }
  const dx = x - POOL.x;
  const dz = z - POOL.z;
  const dr = Math.hypot(dx, dz);
  const minR = POOL.r + 1.4;
  if (dr < minR) {
    const k = minR / (dr || 0.001);
    x = POOL.x + dx * k;
    z = POOL.z + dz * k;
    rr = Math.hypot(x, z);
    if (rr > FRIEND_BOUND) {
      x *= FRIEND_BOUND / rr;
      z *= FRIEND_BOUND / rr;
    }
  }
  out.x = x;
  out.z = z;
  return out;
}

// Ближайшая к желаемой точка, где оператор не в бассейне и не за забором:
// если желаемая занята водой или за оградой, отжимаем внутрь вольера, а не отбрасываем
// вариант целиком — иначе у бассейна и забора не остаётся ни одного места с сумкой.
function pushInsideArena(x, z, out) {
  let cx = x;
  let cz = z;
  const bound = FRIEND_BOUND - 0.15;
  const rr = Math.hypot(cx, cz);
  if (rr > bound) {
    cx *= bound / rr;
    cz *= bound / rr;
  }
  const dx = cx - POOL.x;
  const dz = cz - POOL.z;
  const dr = Math.hypot(dx, dz) || 0.001;
  const minR = POOL.r + 1.45;
  if (dr < minR) {
    cx = POOL.x + (dx / dr) * minR;
    cz = POOL.z + (dz / dr) * minR;
    const r2 = Math.hypot(cx, cz);
    if (r2 > bound) {
      cx *= bound / r2;
      cz *= bound / r2;
    }
  }
  out.x = cx;
  out.z = cz;
  return out;
}

// Допустима ли точка для оператора с учётом запрета приближаться к герою.
function spotFreeForOp(x, z, px, pz, minDist = OP_MIN_DIST) {
  if (!spotValid(x, z)) return false;
  return Math.hypot(x - px, z - pz) >= minDist;
}

// Страховка строгого запрета: если оператор по любой причине оказался ближе OP_MIN_DIST
// к герою, отодвигаем его на ближайшую допустимую точку окружности вокруг героя
// (в пределах арены и вне бассейна). Сначала пробуем текущее направление от героя,
// затем соседние — выбираем ближайшую по радиусу.
function keepAwayFromPlayer(px, pz, x, z, out, minDist = OP_MIN_DIST, safeGap = OP_SAFE_GAP) {
  const dx = x - px;
  const dz = z - pz;
  const rr = Math.hypot(dx, dz);
  // Строго: любое значение меньше minDist уже нарушение и отодвигается на safeGap
  if (rr >= minDist) {
    out.x = x;
    out.z = z;
    return out;
  }
  const base = rr > 1e-4 ? Math.atan2(dz, dx) : Math.PI * 0.5;
  // Вне вольера (вступительный перелаз через забор): отодвигаем просто по лучу от героя,
  // ограничение арены здесь не действует — забор ещё впереди.
  if (Math.hypot(x, z) > FRIEND_BOUND + 1e-3) {
    out.x = px + Math.cos(base) * safeGap;
    out.z = pz + Math.sin(base) * safeGap;
    return out;
  }
  let bestX = null;
  let bestZ = null;
  let bestCost = Infinity;
  // Шаг сканирования 1 градус: при упоре в забор страховка не переставляет оператора
  // на соседний «луч» рывком в метр, а сдвигает его плавно (не больше ~0.15 м).
  for (let i = 0; i < 360; i++) {
    const k = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
    const ang = base + k * (Math.PI / 180);
    for (let ring = 0; ring < 8; ring++) {
      const r = safeGap + ring * 0.35;
      const cx = px + Math.cos(ang) * r;
      const cz = pz + Math.sin(ang) * r;
      if (!spotValid(cx, cz)) continue;
      const cost = r + Math.abs(k) * 0.02;
      if (cost < bestCost) {
        bestCost = cost;
        bestX = cx;
        bestZ = cz;
      }
      break;
    }
  }
  if (bestX !== null) {
    out.x = bestX;
    out.z = bestZ;
    return out;
  }
  clampToArena(px + Math.cos(base) * safeGap, pz + Math.sin(base) * safeGap, out);
  return out;
}

// Безопасные дистанции оператора до крокодилов: бодрствующий опаснее спящего
const OP_AWAKE_NEAR = 4.8;
const OP_ASLEEP_NEAR = 3.0;
const OP_TOUCH = 2.2;
const SAFE_RINGS = [1.6, 2.6, 3.5];
const SAFE_DIRS = 8;

// Выбор безопасной точки для оператора: базовая точка сзади-справа плюс кольца
// обхода вокруг неё. Вариант штрафуется за близость к крокодилам (бодрствующий
// опаснее спящего), уход далеко от героя и резкую смену стороны.
function pickSafeSpot(bx, bz, px, pz, dangers, curX, curZ, prevX, prevZ, crowd, out) {
  let bestCost = Infinity;
  let bestX = bx;
  let bestZ = bz;
  const awakeExtra = crowd >= 2 ? 0.9 : 0;
  for (let ring = -1; ring < SAFE_RINGS.length; ring++) {
    const radius = ring < 0 ? 0 : SAFE_RINGS[ring];
    const count = ring < 0 ? 1 : SAFE_DIRS;
    for (let i = 0; i < count; i++) {
      const ang = ring < 0 ? 0 : (i / count) * Math.PI * 2 + 0.35 * ring;
      const cx0 = bx + Math.cos(ang) * radius;
      const cz0 = bz + Math.sin(ang) * radius;
      if (!spotValid(cx0, cz0)) continue;
      let cost = radius * 0.55;
      const dh = Math.hypot(cx0 - px, cz0 - pz);
      // Строгий запрет: кандидат ближе OP_MIN_DIST к герою не рассматривается вовсе
      if (dh < OP_MIN_DIST + 0.02) continue;
      if (dh > 9.0) cost += (dh - 9.0) * 0.9;
      // Сильная привязка к прошлой точке: оператор не перебегает с места на место
      // из-за каждого шевеления крокодила, а камера не дёргается
      if (prevX !== null) cost += Math.hypot(cx0 - prevX, cz0 - prevZ) * 1.0;
      cost += Math.hypot(cx0 - curX, cz0 - curZ) * 0.06;
      for (let j = 0; j < dangers.length; j++) {
        const d = dangers[j];
        const need = (d.asleep ? OP_ASLEEP_NEAR : OP_AWAKE_NEAR) + awakeExtra + (d.hot ? 0.6 : 0);
        const dd = Math.hypot(cx0 - d.x, cz0 - d.z);
        if (dd < need) cost += (need - dd) * (d.asleep ? 2.2 : 4.4);
        if (dd < OP_TOUCH + 0.4) cost += 30;
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestX = cx0;
        bestZ = cz0;
      }
    }
  }
  out.x = bestX;
  out.z = bestZ;
  return out;
}

// ============================================================
//  ДРУГ-ОПЕРАТОР
// ============================================================

export function createFriend(scene) {
  const group = new THREE.Group();
  group.name = 'friend';

  const skin = mat(0xe9b48c);
  const skinDark = mat(0xd39a74);
  const hoodie = mat(0x3d5afe);
  const hoodieDark = mat(0x24308a);
  const pants = mat(0x2a2f3d);
  const pantsDark = mat(0x1c202b);
  const shoe = mat(0xf4f4f4);
  const sole = mat(0xcfd4dd);
  const shoeAccent = mat(0x3d5afe);
  const hair = mat(0x241a14);
  const dark = mat(0x14161c, { roughness: 0.35 });
  const white = mat(0xf7f4ef, { roughness: 0.35 });
  const mouthMat = mat(0x7c3a34);
  const stick = mat(0x3d424e, { metalness: 0.55, roughness: 0.35 });
  const stickGrip = mat(0x1c1e24, { roughness: 0.9 });
  const screenMat = mat(0x4fc3f7, { emissive: 0x2a7fb8, emissiveIntensity: 0.7, roughness: 0.3 });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xff3b47,
    emissive: 0xff1430,
    emissiveIntensity: 0.2,
    roughness: 0.4,
    flatShading: true,
  });

  // Нога на шарнирах: бедро, колено, голень, манжета и угловатый кроссовок.
  // Ступня стоит ровно на песке (низ подошвы на y = 0), колено сгибается отдельно.
  const makeLeg = (sideX) => {
    const hip = new THREE.Group();
    hip.position.set(sideX, 0.86, 0);
    hip.add(ico(0.09, pants, 0, 0, 0, 1, 0.85, 0.95, 0));
    hip.add(taper(0.185, 0.2, 0.155, 0.175, 0.38, pants, 0, -0.21, 0));
    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    knee.add(ico(0.075, pantsDark, 0, 0, -0.005, 0.95, 0.85, 0.95, 0));
    knee.add(taper(0.155, 0.175, 0.125, 0.145, 0.3, pants, 0, -0.17, 0.004));
    knee.add(box(0.15, 0.065, 0.175, hoodieDark, 0, -0.325, 0.004));
    knee.add(taper(0.15, 0.28, 0.165, 0.3, 0.095, shoe, 0, -0.39, -0.05));
    knee.add(box(0.175, 0.05, 0.325, sole, 0, -0.4375, -0.055));
    knee.add(box(0.152, 0.022, 0.16, shoeAccent, 0, -0.365, -0.105));
    knee.add(box(0.055, 0.085, 0.035, pantsDark, 0, -0.32, 0.08));
    hip.add(knee);
    return { hip, knee };
  };
  const legL = makeLeg(-0.115);
  const legR = makeLeg(0.115);
  group.add(legL.hip, legR.hip);

  const upper = new THREE.Group();
  upper.position.set(0, 0.86, 0);

  // Худи: угловатый торс, резинка, капюшон, карман-кенгуру и белые шнурки
  upper.add(taper(0.5, 0.29, 0.43, 0.27, 0.56, hoodie, 0, 0.3, 0));
  upper.add(box(0.445, 0.075, 0.278, hoodieDark, 0, 0.04, 0));
  upper.add(taper(0.36, 0.18, 0.27, 0.15, 0.13, hoodieDark, 0, 0.6, 0.075));
  upper.add(taper(0.31, 0.035, 0.24, 0.035, 0.125, hoodieDark, 0, 0.155, -0.143));
  upper.add(box(0.016, 0.135, 0.014, white, 0.052, 0.47, -0.151));
  upper.add(box(0.016, 0.135, 0.014, white, -0.052, 0.47, -0.151));
  upper.add(box(0.026, 0.026, 0.02, white, 0.052, 0.396, -0.153));
  upper.add(box(0.026, 0.026, 0.02, white, -0.052, 0.396, -0.153));

  // Голова: шея, гранёный череп, уши, нос, глаза, брови, рот и кепка задом наперёд
  const head = new THREE.Group();
  head.position.set(0, 0.66, 0);
  head.add(lowCyl(0.05, 0.058, 0.13, skin, 0, 0, 0, 6));
  head.add(ico(0.15, skin, 0, 0.155, 0, 0.93, 1.08, 0.95, 1));
  head.add(taper(0.17, 0.15, 0.12, 0.13, 0.085, skin, 0, 0.075, -0.018));
  head.add(ico(0.031, skinDark, -0.146, 0.15, 0.006, 0.65, 1, 0.85, 0));
  head.add(ico(0.031, skinDark, 0.146, 0.15, 0.006, 0.65, 1, 0.85, 0));
  head.add(taper(0.038, 0.045, 0.052, 0.06, 0.065, skin, 0, 0.132, -0.15));
  for (const sx of [-1, 1]) {
    head.add(box(0.062, 0.038, 0.014, white, sx * 0.055, 0.182, -0.139));
    head.add(box(0.024, 0.027, 0.012, dark, sx * 0.055, 0.18, -0.149));
    head.add(box(0.008, 0.009, 0.008, white, sx * 0.055 - 0.006, 0.19, -0.155));
    const brow = box(0.075, 0.019, 0.02, hair, sx * 0.058, 0.222, -0.138);
    brow.rotation.z = -sx * 0.12;
    head.add(brow);
  }
  const mouth = box(0.082, 0.021, 0.02, mouthMat, 0.004, 0.088, -0.143);
  mouth.rotation.z = -0.08;
  head.add(mouth);
  // Волосы из-под кепки, сама кепка с ремешком, козырьком назад и пуговкой
  head.add(box(0.29, 0.09, 0.06, hair, 0, 0.2, 0.105));
  head.add(box(0.026, 0.07, 0.07, hair, -0.136, 0.212, 0.012));
  head.add(box(0.026, 0.07, 0.07, hair, 0.136, 0.212, 0.012));
  head.add(lowCyl(0.145, 0.17, 0.105, dark, 0, 0.292, 0.006, 8));
  head.add(lowCyl(0.17, 0.172, 0.035, dark, 0, 0.24, 0.006, 8));
  const brim = box(0.275, 0.026, 0.19, dark, 0, 0.228, 0.215);
  brim.rotation.x = 0.1;
  head.add(brim);
  head.add(lowCyl(0.026, 0.026, 0.026, dark, 0, 0.356, 0.006, 6));
  head.add(box(0.07, 0.035, 0.012, white, 0, 0.285, -0.158));
  upper.add(head);

  // Левая рука качается при беге, правая держит селфи-палку перед собой
  const armL = makeArm(-1, hoodie, hoodieDark, skin, hoodieDark);
  const armR = makeArm(1, hoodie, hoodieDark, skin, hoodieDark);
  upper.add(armL.shoulder, armR.shoulder);

  // Селфи-палка: рукоять в правой ладони справа от лица, шарнир и зажим у телефона.
  // Объектив и красный светодиод смотрят в сторону игрока, экран повёрнут к оператору.
  const STICK_GRIP = new THREE.Vector3(0.375, 0.49, -0.375);
  // Ось рукояти палки: кулак правой руки обхватывает её вдоль оси
  const STICK_AXIS = new THREE.Vector3(0.402 - 0.362, 0.87 - 0.39, -0.632 + 0.345).normalize();
  upper.add(rod(0.362, 0.39, -0.345, 0.402, 0.87, -0.632, 0.019, stick, 6));
  upper.add(rod(0.362, 0.39, -0.345, 0.373, 0.55, -0.403, 0.027, stickGrip, 6));
  upper.add(ico(0.032, stick, 0.403, 0.875, -0.636, 1, 1, 1, 0));
  upper.add(box(0.12, 0.035, 0.045, stick, 0.402, 0.905, -0.652));
  const phone = new THREE.Group();
  phone.position.set(0.402, 1.035, -0.664);
  phone.rotation.set(0.08, Math.PI, 0);
  phone.add(box(0.145, 0.26, 0.032, dark, 0, 0, 0));
  phone.add(box(0.085, 0.16, 0.04, mat(0x232733, { roughness: 0.55 }), -0.022, -0.025, 0.006));
  phone.add(box(0.115, 0.21, 0.01, screenMat, 0, 0, -0.02));
  phone.add(box(0.036, 0.036, 0.018, mat(0x10131a, { roughness: 0.25 }), 0.04, 0.1, 0.019));
  phone.add(box(0.022, 0.022, 0.008, mat(0x335577, { roughness: 0.2 }), 0.04, 0.1, 0.03));
  phone.add(box(0.012, 0.05, 0.022, stickGrip, 0.076, 0.04, 0));
  const led = box(0.036, 0.036, 0.016, ledMat, -0.04, 0.1, 0.021);
  phone.add(led);
  phone.add(box(0.02, 0.09, 0.012, screenMat, 0.012, -0.152, -0.021));
  upper.add(phone);

  group.add(upper);
  shadowed(group);
  mergeRigidTree(group);

  // Сумка для яиц (режим кражи яиц): брезентовый мешок с открытым верхом на левом боку.
  // Добавлена после склейки, чтобы тёмное нутро, ободок и ручки остались отдельными деталями.
  const canvasMat = mat(0xa98a5b, { roughness: 0.96, side: THREE.DoubleSide });
  const canvasDark = mat(0x7a6039, { roughness: 0.96 });
  const bagInner = mat(0x2a2118, { roughness: 1, side: THREE.BackSide });
  const bagRope = mat(0x5b4426, { roughness: 0.9 });
  const bagGroup = new THREE.Group();
  bagGroup.name = 'bag';
  bagGroup.position.set(-0.4, -0.16, -0.03);
  bagGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.21, 0.54, 10, 1, true), canvasMat));
  bagGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.19, 0.5, 10, 1, true), bagInner));
  const bagBottom = new THREE.Mesh(new THREE.CircleGeometry(0.2, 10), mat(0x241c14, { roughness: 1 }));
  bagBottom.rotation.x = -Math.PI / 2;
  bagBottom.position.y = -0.18;
  bagGroup.add(bagBottom);
  const bagRim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.04, 5, 10), canvasDark);
  bagRim.rotation.x = Math.PI / 2;
  bagRim.position.y = 0.27;
  bagGroup.add(bagRim);
  // Заплатки на боку мешка
  bagGroup.add(box(0.13, 0.14, 0.02, canvasDark, 0.05, -0.05, -0.245));
  bagGroup.add(box(0.1, 0.1, 0.02, canvasDark, -0.245, 0.02, 0.06));
  // Передняя ручка-петля: за неё оператор держит мешок левой рукой
  bagGroup.add(rod(-0.14, 0.255, -0.2, -0.04, 0.44, -0.24, 0.022, bagRope));
  bagGroup.add(rod(-0.04, 0.44, -0.24, 0.06, 0.255, -0.2, 0.022, bagRope));
  // Вторая ручка сбоку, для правдоподобия
  bagGroup.add(rod(-0.25, 0.25, 0.08, -0.33, 0.4, 0.04, 0.022, bagRope));
  bagGroup.add(rod(-0.33, 0.4, 0.04, -0.2, 0.25, -0.12, 0.022, bagRope));
  const bagMouth = new THREE.Object3D();
  bagMouth.position.set(0, 0.2, 0);
  bagGroup.add(bagMouth);
  bagGroup.visible = false;
  bagGroup.scale.setScalar(0.01);
  upper.add(bagGroup);
  // Точка хвата передней ручки и ось, вдоль которой кулак обхватывает петлю
  const BAG_HAND = new THREE.Vector3(-0.44, 0.17, -0.24);
  const BAG_AXIS = new THREE.Vector3(1, 0.15, 0.1).normalize();

  scene.add(group);

  // Камера друга смотрит со стороны на игрока. Она в группе, поэтому едет вместе с ним.
  const camera = new THREE.PerspectiveCamera(FRIEND_FOV, 9 / 16, 0.08, 320);
  camera.position.set(0.42, 1.98, -0.52);
  group.add(camera);
  // Рабочее положение телефона в руке: после падения камеры в гибели его возвращаем сюда
  const CAM_HOME = new THREE.Vector3(0.42, 1.98, -0.52);

  const _spot = { x: 0, z: 0 };
  const _spotTry = { x: 0, z: 0 };
  const _spotFree = { x: 0, z: 0 };

  const friend = {
    group,
    camera,
    // Голова оператора: по ней в ролике ставится камера-реакция, которая смотрит ему в лицо
    head,
    ledMat,
    x: ARENA.playerStart.x + BEHIND_RIGHT,
    z: ARENA.playerStart.z + BEHIND_BACK,
    yaw: Math.PI / 2,
    vx: 0,
    vz: 0,
    side: 1,
    // Текущая сторона 1..-1: меняется плавно, чтобы оператор обходил героя по дуге, а не прыгал
    sideK: 1,
    sideCooldown: 0,
    phase: 0,
    moveK: 0,
    frontK: 0,
    // Насколько оператор сейчас в режиме селфи, наведён на крокодила и напуган близкой пастью
    selfieK: 0,
    aimK: 0,
    fearK: 0,
    // Телефонный зум оператора: активная ступень, пружина довода и пауза до следующего переключения
    zoomIdx: FRIEND_ZOOM_BASE,
    zoomFov: FRIEND_FOV,
    zoomVel: 0,
    zoomHold: 0,
    zoomChanged: 0,
    // Выбранная по сцене ступень и сколько секунд она стабильно держится (дебаунс зума)
    zoomWantIdx: FRIEND_ZOOM_BASE,
    zoomWantT: 0,
    // Расфокус при перефокусировке: 1 сразу после смены ступени зума, гаснет за ~0.7 с
    refocusK: 0,
    // Авто-баланс белого (wb: минус - холоднее, плюс - теплее) и авто-экспозиция (ae: множитель яркости):
    // текущее значение догоняет цель с задержкой, как у настоящей камеры телефона
    wb: 0,
    wbT: 0,
    ae: 1,
    aeT: 1,
    // Спокойное покачивание камеры в мирной сцене
    orbitK: 0,
    // Сумка для яиц: плавно появляется в режиме кражи яиц, dip - подскок после пойманного яйца
    bagK: 0,
    bagDip: 0,
    bag: bagGroup,
    // Естественные движения: плавный поворот головы, наклон в поворотах, уклонение от крокодилов
    headYaw: 0,
    headPitch: 0,
    dodgeK: 0,
    prevSafeX: null,
    prevSafeZ: null,
    recording: false,
    _ready: false,

    // Поймал яйцо в сумку: мешок на миг проседает
    catchEgg() {
      this.bagDip = 0.42;
    },

    // Мировая точка горловины мешка: туда целится бросок яйца
    getBagMouthWorld(out) {
      group.updateMatrixWorld(true);
      return bagMouth.getWorldPosition(out);
    },

    // Поставить друга на место у игрока (старт ролика, возврат в меню).
    // Вперёд оператор не выходит никогда: fk/frontAngle оставлены в сигнатуре только
    // для старых вызовов и игнорируются, позиция всегда сзади на окружности BEHIND_RADIUS.
    snapTo(px, pz, yaw, fk = 0, frontAngle = FRONT_ANGLE, at = null) {
      if (at) {
        // Явная точка: например, место оператора на вступительном перелазе
        this.x = at.x;
        this.z = at.z;
      } else {
        targetSpot(px, pz, yaw, this.side, _spot);
        if (!spotValid(_spot.x, _spot.z)) {
          targetSpot(px, pz, yaw, -this.side, _spot);
          if (spotValid(_spot.x, _spot.z)) this.side = -this.side;
          else {
            // Обе стороны вне арены: прижимаем к арене ту, что за спиной-справа изначально
            targetSpot(px, pz, yaw, this.side, _spot);
            clampToArena(_spot.x, _spot.z, _spot);
          }
        }
        this.x = _spot.x;
        this.z = _spot.z;
      }
      // Строгий запрет: явная точка (постановочный перелаз) задаётся игрой и не проверяется.
      if (!at) {
        keepAwayFromPlayer(px, pz, this.x, this.z, _spot);
        this.x = _spot.x;
        this.z = _spot.z;
      }
      this.vx = 0;
      this.vz = 0;
      this.sideCooldown = 0;
      this.sideK = this.side;
      this.yaw = Math.atan2(-(px - this.x), -(pz - this.z));
      this.phase = 0;
      this.moveK = 0;
      this.frontK = 0;
      this.selfieK = 0;
      this.aimK = 0;
      this.fearK = 0;
      // Зум и авто-настройки телефона возвращаем к исходным: к началу смены камера ещё настраивается
      this.zoomIdx = FRIEND_ZOOM_BASE;
      this.zoomFov = FRIEND_FOV;
      this.zoomVel = 0;
      this.zoomHold = 0;
      this.zoomChanged = 0;
      this.zoomWantIdx = FRIEND_ZOOM_BASE;
      this.zoomWantT = 0;
      this.refocusK = 0;
      this.wb = 0;
      this.wbT = 0;
      this.ae = 1;
      this.aeT = 1;
      // Сглаженная точка взгляда и крен камеры: без рывков на поворотах
      this.camX = null;
      this.camY = null;
      this.camZ = null;
      this.camOX = null;
      this.camOY = null;
      this.camOZ = null;
      this.camRoll = 0;
      // После гибели телефон мог остаться лежать на песке: возвращаем его в руку
      this._deathInit = false;
      this._fallSet = false;
      this._deathPhase = '';
      this._deathPhaseT = 0;
      camera.position.copy(CAM_HOME);
      if (camera.fov !== FRIEND_FOV) {
        camera.fov = FRIEND_FOV;
        camera.updateProjectionMatrix();
      }
      this._ready = true;
      group.position.set(this.x, 0, this.z);
      group.rotation.y = this.yaw;
    },

    // Гибель героя: друг снимает падение, пятится, убегает к забору, а если за ним
    // гонится крокодил (info.eaten), оборачивается к нему и получает укус (info.biteT).
    // После укуса телефон падает на песок и камера заваливается набок, как в хоррор-находке.
    _dying(dt, time, info) {
      const stepDt = clamp(dt, 0, 0.1);
      const t = Math.max(0, info.deathT || 0);
      const threat = info.threat || null;
      const eaten = !!info.eaten;
      const biteT = typeof info.biteT === 'number' ? info.biteT : -1;
      const bitten = biteT >= 0;
      const p = info;

      if (!this._deathInit) {
        this._deathInit = true;
        this._fallSet = false;
        this._deathPhase = 'shock';
        this._deathPhaseT = 0;
        // Точка у забора, куда друг бежит от крокодилов. Не просто по радиусу от центра:
        // если герой упал рядом с забором, радиальная точка может оказаться ближе OP_MIN_DIST
        // к нему, и друг упрётся в запрет. Перебираем точки по всему периметру и берём
        // ближайшую, от которой до героя не меньше OP_MIN_DIST + запас, а путь не идёт сквозь него
        const rr = Math.hypot(this.x, this.z) || 1;
        const exitR = FRIEND_BOUND - 0.12;
        let bestExit = null;
        let bestCost = Infinity;
        for (let i = 0; i < 72; i++) {
          const a = (i / 72) * Math.PI * 2;
          const cx = Math.cos(a) * exitR;
          const cz = Math.sin(a) * exitR;
          if (!spotValid(cx, cz)) continue;
          const dp = Math.hypot(cx - p.x, cz - p.z);
          if (dp < OP_MIN_DIST + 0.6) continue;
          const dSelf = Math.hypot(cx - this.x, cz - this.z);
          // Если прямой путь к точке проходит вплотную к герою, слегка штрафуем такую точку
          const stepDist = 1.8;
          let pathPenalty = 0;
          for (let k = 1; k <= 6; k++) {
            const u = k / 6;
            const qx = this.x + (cx - this.x) * u;
            const qz = this.z + (cz - this.z) * u;
            if (Math.hypot(qx - p.x, qz - p.z) < OP_MIN_DIST + 0.45) pathPenalty += stepDist;
          }
          const cost = dSelf + pathPenalty + (dp < OP_MIN_DIST + 2 ? 2.5 : 0);
          if (cost < bestCost) {
            bestCost = cost;
            bestExit = { x: cx, z: cz };
          }
        }
        this._deathExit = bestExit || { x: (this.x / rr) * exitR, z: (this.z / rr) * exitR };
        this.vx = 0;
        this.vz = 0;
        this.phase = 0;
      }

      const setPhase = (ph) => {
        if (this._deathPhase === ph) return;
        this._deathPhase = ph;
        this._deathPhaseT = 0;
      };
      const toX = p.x - this.x;
      const toZ = p.z - this.z;
      const toD = Math.hypot(toX, toZ) || 1;
      const ex = this._deathExit.x;
      const ez = this._deathExit.z;
      const eX = ex - this.x;
      const eZ = ez - this.z;
      const eD = Math.hypot(eX, eZ);
      const thrD = threat ? Math.hypot(threat.x - this.x, threat.z - this.z) : Infinity;

      if (!bitten) {
        if (this._deathPhase === 'shock' && t >= DEATH.shockT) setPhase('flee');
        if (this._deathPhase === 'shock') {
          // Пятится от упавшего героя, держит его в кадре
          this.x -= (toX / toD) * 1.1 * stepDt;
          this.z -= (toZ / toD) * 1.1 * stepDt;
          clampToArena(this.x, this.z, _spot);
          this.x = _spot.x;
          this.z = _spot.z;
          // Строгий запрет: пятится, но не приближается к упавшему герою
          keepAwayFromPlayer(p.x, p.z, this.x, this.z, _spot);
          this.x = _spot.x;
          this.z = _spot.z;
          this.yaw = Math.atan2(-toX, -toZ);
        } else if (this._deathPhase === 'flee') {
          // Бежит к ближайшему забору; если крокодил подобрался, замирает и оборачивается
          this.yaw = Math.atan2(-eX, -eZ);
          if (eD > 0.12) {
            const sp = Math.min(DEATH.runSpeed, eD / Math.max(stepDt, 0.001));
            let dirX = eX / eD;
            let dirZ = eZ / eD;
            // Строгий запрет не должен останавливать бег: если шаг к забору упирается
            // в круговую зону вокруг упавшего героя, обегаем её по касательной
            const nx = this.x + dirX * sp * stepDt;
            const nz = this.z + dirZ * sp * stepDt;
            if (Math.hypot(nx - p.x, nz - p.z) < OP_MIN_DIST + 0.12) {
              const rx = this.x - p.x;
              const rz = this.z - p.z;
              const rl = Math.hypot(rx, rz) || 1;
              let tx = -rz / rl;
              let tz = rx / rl;
              if (tx * eX + tz * eZ < 0) { tx = -tx; tz = -tz; }
              dirX = tx + (rx / rl) * 0.22;
              dirZ = tz + (rz / rl) * 0.22;
              const dl = Math.hypot(dirX, dirZ) || 1;
              dirX /= dl;
              dirZ /= dl;
              this.yaw = Math.atan2(-dirX, -dirZ);
            }
            this.x += dirX * sp * stepDt;
            this.z += dirZ * sp * stepDt;
          }
          clampToArena(this.x, this.z, _spot);
          this.x = _spot.x;
          this.z = _spot.z;
          // Страховка строгого запрета (после обхода по касательной уже не срабатывает)
          keepAwayFromPlayer(p.x, p.z, this.x, this.z, _spot);
          this.x = _spot.x;
          this.z = _spot.z;
          if (eaten && thrD < DEATH.catchDist) setPhase('turn');
          else if (eD <= 0.14) setPhase('turn');
        } else {
          // У забора: если его сейчас съедят, смотрит на крокодила, иначе снимает вольер
          const tx = eaten && threat ? threat.x : p.x;
          const tz = eaten && threat ? threat.z : p.z;
          const wantYaw = Math.atan2(-(tx - this.x), -(tz - this.z));
          this.yaw += wrapAngle(wantYaw - this.yaw) * (1 - Math.exp(-stepDt * 8));
        }
      }

      // Ноги и руки: в шоке пятится, в беге машет, в стойке поднимает руки
      const phase = this._deathPhase;
      const running = !bitten && phase === 'flee';
      if (running) this.phase += stepDt * 11.5;
      else if (!bitten) this.phase += stepDt * 4.5;
      const swing = Math.sin(this.phase) * 0.66 * (running ? 1 : 0);
      legL.hip.rotation.x = running ? swing : 0.08;
      legR.hip.rotation.x = running ? -swing : -0.08;
      legL.knee.rotation.x = running ? -0.12 - 0.55 * Math.max(0, -swing / 0.66) : -0.04;
      legR.knee.rotation.x = running ? -0.12 - 0.55 * Math.max(0, swing / 0.66) : -0.04;
      // Левая рука в панике задирается и машет, правая продолжает держать селфи-палку
      armL.shoulder.rotation.set(running ? -1.45 + swing * 0.45 : -2.35, 0, running ? -0.2 : -0.42);
      armL.elbow.rotation.x = running ? 0.85 : 0.55;
      solveArm(armR, STICK_GRIP, 1.0, -0.8, 0.3, STICK_AXIS);
      upper.position.y = 0.86 + Math.abs(Math.sin(this.phase)) * 0.05 * (running ? 1 : 0);
      upper.rotation.x = running ? -0.2 : 0.06;
      upper.rotation.z = running ? Math.sin(this.phase) * 0.05 : 0;
      head.rotation.set(0, 0, 0);

      this.recording = true;
      ledMat.emissiveIntensity = Math.sin(time * 9) > -0.15 ? 2.8 : 0.3;

      group.position.set(this.x, 0, this.z);
      group.rotation.y = this.yaw;
      group.updateMatrixWorld(true);

      camera.position.copy(CAM_HOME);
      let fov = FRIEND_FOV;
      const side = info.deathSide || 1;
      if (bitten) {
        // Укус: телефон выбивает из рук. Он отлетает назад-вбок от крокодила (тот
        // стоит перед другом), падает на песок и заваливается набок. Взгляд уходит
        // вбок вдоль забора и вверх, на небо и окружение, а не в пасть: в кадре
        // видно, где всё случилось, и только затухающая тряска напоминает об укусе.
        const since = t - biteT;
        const u = clamp(since / DEATH.fallT, 0, 1);
        if (!this._fallSet) {
          this._fallSet = true;
          const land = new THREE.Vector3(CAM_HOME.x + side * 0.9, 0.3, CAM_HOME.z + 1.3);
          group.localToWorld(land);
          // Не за забор и не в бассейн
          const maxR = FRIEND_BOUND + 0.22;
          const rr = Math.hypot(land.x, land.z) || 0.001;
          if (rr > maxR) {
            land.x *= maxR / rr;
            land.z *= maxR / rr;
          }
          const pdx = land.x - POOL.x;
          const pdz = land.z - POOL.z;
          const pdr = Math.hypot(pdx, pdz) || 0.001;
          const minPool = POOL.r + 0.5;
          if (pdr < minPool) {
            land.x = POOL.x + (pdx / pdr) * minPool;
            land.z = POOL.z + (pdz / pdr) * minPool;
          }
          this._fallWorld = land.clone();
          this._fallLocal = group.worldToLocal(land.clone());
          // Куда смотрит лежащий телефон: вбок вдоль забора, вверх, на забор и небо
          const ax = side * 0.74;
          const ay = 0.46;
          const az = 0.42;
          const cos = Math.cos(this.yaw);
          const sin = Math.sin(this.yaw);
          this._fallDir = new THREE.Vector3(ax * cos + az * sin, ay, -ax * sin + az * cos).normalize();
          // Точка перед другом, куда камера смотрела в момент укуса
          this._fallNear = new THREE.Vector3(
            this.x - Math.sin(this.yaw) * 1.0,
            0.85,
            this.z - Math.cos(this.yaw) * 1.0,
          );
        }
        const k = 1 - Math.pow(1 - u, 2.2);
        const ky = Math.pow(u, 1.8);
        const ub = Math.max(0, since - DEATH.fallT);
        // Небольшой отскок после приземления
        const bounce = u >= 1 ? Math.abs(Math.sin(ub * 17)) * 0.075 * Math.exp(-ub * 7) : 0;
        const fl = this._fallLocal;
        camera.position.set(
          mix(CAM_HOME.x, fl.x, k),
          Math.max(fl.y, mix(CAM_HOME.y, fl.y, ky) + 0.34 * Math.sin(Math.PI * u)) + bounce,
          mix(CAM_HOME.z, fl.z, k),
        );
        // В воздухе взгляд ещё цепляется за друга и крокодила, на песке уходит в окружение
        _fallCam.copy(camera.position);
        group.localToWorld(_fallCam);
        _fallAim.copy(this._fallNear).sub(_fallCam).normalize().lerp(this._fallDir, k).normalize();
        // На песке телефон медленно доворачивается, обводя взглядом забор и небо
        _fallAim.applyAxisAngle(UP, Math.sin(time * 0.8 + 0.6) * 0.2 * k);
        const settle = clamp(ub / 0.7, 0, 1);
        const sh = 0.35 + 0.65 * (1 - settle);
        camera.lookAt(
          _fallCam.x + _fallAim.x * 8 + (Math.sin(time * 9.3) * 0.07 + Math.sin(time * 21.7) * 0.025) * sh,
          _fallCam.y + _fallAim.y * 8 + Math.sin(time * 11.1 + 0.6) * 0.05 * sh,
          _fallCam.z + _fallAim.z * 8 + (Math.sin(time * 7.7 + 1.9) * 0.07 + Math.sin(time * 13.3) * 0.025) * sh,
        );
        // Кувырок в воздухе, на песке телефон заваливается набок и мелко дрожит
        const tumble = 2.6 * Math.sin(Math.PI * u) * (1 - 0.35 * u);
        const roll =
          side * (k * 1.12 + tumble) +
          Math.sin(time * 5.3) * 0.05 * (1 - settle) +
          Math.sin(time * 1.7) * 0.05 +
          (u >= 1 ? Math.sin(ub * 11) * 0.045 * Math.exp(-ub * 3) : 0);
        camera.rotateZ(roll);
        fov = FRIEND_FOV + 7 * (1 - settle);
      } else if (phase === 'shock') {
        // Шок: камера дрожит и смотрит на упавшего героя
        const fk = clamp(t / 0.85, 0, 1);
        const sh = 0.5 + 0.5 * (1 - clamp(t / DEATH.shockT, 0, 1));
        camera.lookAt(
          p.x + (Math.sin(time * 22.3) * 0.05 + Math.sin(time * 37.1) * 0.018) * sh,
          1.06 - 0.62 * fk + Math.sin(time * 19.7 + 0.4) * 0.045 * sh,
          p.z + (Math.sin(time * 18.1 + 1.1) * 0.05 + Math.sin(time * 31.3) * 0.018) * sh,
        );
        camera.rotateZ(Math.sin(time * 16.7) * 0.05 * sh + Math.sin(time * 2.1) * 0.03);
        fov = FRIEND_FOV - 3 * sh;
      } else if (phase === 'flee') {
        // Бег: телефон смотрит вперёд, кадр скачет на каждом шаге
        const fx = -Math.sin(this.yaw);
        const fz = -Math.cos(this.yaw);
        const step = Math.abs(Math.sin(this.phase));
        camera.position.set(CAM_HOME.x + Math.cos(this.phase) * 0.03, CAM_HOME.y + step * 0.07, CAM_HOME.z);
        // Смотрит вперёд поверх песка на забор, к которому бежит, кадр скачет на каждом шаге
        camera.lookAt(
          this.x + fx * 2.2 + Math.sin(time * 17.3) * 0.12 + Math.cos(this.phase) * 0.1,
          1.3 + step * 0.1 + Math.sin(time * 23.1 + 0.5) * 0.07,
          this.z + fz * 2.2 + Math.sin(time * 15.1 + 1.7) * 0.12,
        );
        camera.rotateZ(Math.sin(time * 14.3) * 0.05 + Math.cos(this.phase) * 0.06 + 0.04);
        fov = FRIEND_FOV - 4;
      } else {
        // Стоит у забора: смотрит на крокодила (или на вольер) и дрожит
        const tx = eaten && threat ? threat.x : p.x;
        const tz = eaten && threat ? threat.z : p.z;
        const ty = eaten && threat ? 0.95 : 0.5;
        camera.lookAt(
          tx + Math.sin(time * 24.1) * 0.06 + Math.sin(time * 39.3) * 0.02,
          ty + Math.sin(time * 20.7 + 0.8) * 0.05,
          tz + Math.sin(time * 19.3 + 1.4) * 0.06 + Math.sin(time * 33.7) * 0.02,
        );
        camera.rotateZ(Math.sin(time * 15.7) * 0.06 + Math.sin(time * 28.3) * 0.025 + Math.sin(time * 1.7) * 0.03);
        fov = FRIEND_FOV - (eaten ? 9 : 2);
      }
      if (Math.abs(camera.fov - fov) > 0.02) {
        camera.fov += (fov - camera.fov) * (1 - Math.exp(-stepDt * 10));
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld(true);
    },

    update(dt, time, info) {
      // В меню оператор не светится. В катсцене он продолжает снимать для ролика,
      // но в главном кадре его прячут слайды, поэтому группа скрыта.
      if (info.mode === 'title') {
        group.visible = false;
        this.recording = false;
        this._ready = false;
        return;
      }
      if (info.mode === 'dying') {
        this._dying(dt, time, info);
        return;
      }
      if (this._deathInit) {
        // Гибель закончилась экраном «ТЕБЯ СЪЕЛИ»: возвращаем телефон в руку
        this._deathInit = false;
        this._deathPhase = '';
        this._deathPhaseT = 0;
        camera.position.copy(CAM_HOME);
        if (camera.fov !== FRIEND_FOV) {
          camera.fov = FRIEND_FOV;
          camera.updateProjectionMatrix();
        }
        this.zoomIdx = FRIEND_ZOOM_BASE;
        this.zoomFov = FRIEND_FOV;
        this.zoomVel = 0;
        this.zoomHold = 0;
        this.zoomWantIdx = FRIEND_ZOOM_BASE;
        this.zoomWantT = 0;
        this.refocusK = 0;
      }
      group.visible = info.mode !== 'cutscene';
      const p = info;
      const frontAngle = info.frontAngle || FRONT_ANGLE;
      if (!this._ready) this.snapTo(p.x, p.z, p.yaw, 0, frontAngle);

      const stepDt = clamp(dt, 0, 0.1);
      const moveDt = info.frozen ? 0 : stepDt;
      // Авто-баланс белого и авто-экспозиция: телефон подстраивается под погоду смены
      // не мгновенно, а за полсекунды-секунду, как настоящая камера (в кадре ролика это видно)
      const wKey = info.weather || (info.night ? 'night' : 'sunset');
      const wbw = FRIEND_AWB_AE[wKey] || FRIEND_AWB_AE.sunset;
      this.wbT = wbw[0];
      this.aeT = wbw[1];
      this.wb += (this.wbT - this.wb) * (1 - Math.exp(-stepDt * 1.9));
      this.ae += (this.aeT - this.ae) * (1 - Math.exp(-stepDt * 2.6));
      if (Math.abs(this.wb - this.wbT) < 0.002) this.wb = this.wbT;
      if (Math.abs(this.ae - this.aeT) < 0.002) this.ae = this.aeT;

      // Строгий запрет: вперёд к герою оператор не выходит никогда, даже в покое.
      this.frontK = 0;
      const fk = 0;
      // Скриптовое движение: оператор повторяет путь, заданный игрой (перелаз следом за героем,
      // финальное убегание). Тогда позицию, разворот и скорость берём как есть, без поиска точки.
      const follow = info.follow || null;
      // Точка, выбранная игрой (оператор сам выбирает ракурс у спящего крокодила):
      // идёт туда обычным шагом, глядя на героя, без обхода сбоку и отбегания.
      const spotInfo = !follow ? info.spot || null : null;
      // Режим яиц: у героя на штыке яйцо — оператор бежит впереди-справа с сумкой
      const eggHand = !!info.eggHand && !follow && !spotInfo;
      this.eggHandActive = eggHand;

      // Куда встать: сзади-справа или впереди-справа. У забора или бассейна меняем сторону,
      // а если некуда совсем, аккуратно прижимаемся к арене.
      // От опасного крокодила рядом с героем или самим оператором он отбегает в сторону.
      const dangers = !follow && !spotInfo && Array.isArray(info.dangers) && info.dangers.length ? info.dangers : null;
      let evading = false;
      // Толпа бодрствующих крокодилов рядом с героем: в неё оператор не лезет
      let crowdNear = 0;
      if (dangers) {
        for (let i = 0; i < dangers.length; i++) {
          const d = dangers[i];
          if (!d.asleep && Math.hypot(d.x - p.x, d.z - p.z) < 5.5) crowdNear++;
        }
      }
      // ЛЕНИВЫЙ СЛЕД: оператор держится на текущем пеленге от героя в «мёртвой зоне»
      // дистанции [OP_HOLD_MIN, OP_HOLD_MAX] и повторяет движение героя, а не бегает
      // за точкой «сзади-справа» при каждом повороте. У забора или бассейна он
      // скользит вдоль границы, а не упирается в неё и не дёргается рывками.
      const oxP = this.x - p.x;
      const ozP = this.z - p.z;
      const distP = Math.hypot(oxP, ozP) || 0.01;
      const uxP = oxP / distP;
      const uzP = ozP / distP;
      const hvx = typeof info.vx === 'number' ? info.vx : 0;
      const hvz = typeof info.vz === 'number' ? info.vz : 0;
      if (!follow) {
        if (this.sideCooldown > 0) this.sideCooldown = Math.max(0, this.sideCooldown - stepDt);
        if (dangers) {
          // Близость крокодилов: оператор по-прежнему держится от них подальше
          for (let i = 0; i < dangers.length; i++) {
            const d = dangers[i];
            const need = d.asleep ? OP_ASLEEP_NEAR : OP_AWAKE_NEAR;
            if (Math.hypot(this.x - d.x, this.z - d.z) < need + 0.4) evading = true;
          }
          this.prevSafeX = this.x;
          this.prevSafeZ = this.z;
        } else {
          this.prevSafeX = null;
          this.prevSafeZ = null;
        }
      }

      if (follow) {
        // Путь известен: идём по нему точно, скорость нужна только для анимации бега
        this.vx = follow.vx || 0;
        this.vz = follow.vz || 0;
        if (moveDt > 0) {
          this.x = follow.x;
          this.z = follow.z;
        }
      } else if (moveDt > 0) {
        let dvx = 0;
        let dvz = 0;
        let corr = 0;
        const maxSpeed = evading ? 5.2 : 5.5;
        if (spotInfo) {
          // Явная точка от игры (сейчас не используется, оставлено на будущее)
          keepAwayFromPlayer(p.x, p.z, spotInfo.x, spotInfo.z, _spot);
          if (!spotValid(_spot.x, _spot.z)) clampToArena(_spot.x, _spot.z, _spot);
          const dx = _spot.x - this.x;
          const dz = _spot.z - this.z;
          const dist = Math.hypot(dx, dz);
          const want = clamp(dist * 2.4, 0, maxSpeed);
          if (dist > 0.04 && want > 0.05) {
            dvx = (dx / dist) * want;
            dvz = (dz / dist) * want;
          }
        } else {
          // Радиальная поправка к дистанции: отходим, если герой подошёл ближе
          // OP_HOLD_MIN, и подтягиваемся, если отстали дальше OP_HOLD_MAX. В самой
          // мёртвой зоне поправка нулевая — оператор просто идёт вместе с героем.
          if (distP < OP_HOLD_MIN) {
            corr = Math.min(4.8, (OP_HOLD_MIN - distP) * 3.4 + 0.3);
            if (distP < OP_MIN_DIST + 0.1) corr = 4.8;
          } else if (distP > OP_HOLD_MAX) {
            corr = -Math.min(4.6, (distP - OP_HOLD_MAX) * 2.2 + 0.35);
          }
          // Желаемая скорость = скорость героя + поправка вдоль пеленга. Вектор
          // раскладываем на радиальную и касательную части, чтобы при ограничении
          // скорости приоритет была у радиальной (безопасность дистанции).
          const hr = hvx * uxP + hvz * uzP;
          const txP = -uzP;
          const tzP = uxP;
          const ht = hvx * txP + hvz * tzP;
          let vr = hr + corr;
          let vt = ht;
          // СТРОГИЙ ЗАПРЕТ: относительную скорость сближения ограничиваем так, чтобы
          // за этот кадр не пересечь OP_MIN_DIST + 0.05 (учитываем и скорость героя).
          const room = Math.max(0, distP - (OP_MIN_DIST + 0.05));
          const maxIn = room / moveDt;
          if (vr - hr < -maxIn) vr = hr - maxIn;
          if (vr > maxSpeed) vr = maxSpeed;
          let mag = Math.hypot(vr, vt);
          if (mag > maxSpeed) {
            const maxT = Math.sqrt(Math.max(0, maxSpeed * maxSpeed - vr * vr));
            vt = Math.sign(vt) * Math.min(Math.abs(vt), maxT);
            mag = Math.hypot(vr, vt);
            if (mag > maxSpeed) {
              const k = maxSpeed / mag;
              vr *= k;
              vt *= k;
            }
          }
          dvx = uxP * vr + txP * vt;
          dvz = uzP * vr + tzP * vt;
        }
        if (eggHand) {
          // Герой несёт яйцо на лопате: оператор подбегает впереди-справа и подставляет
          // сумку, чтобы яйцо долетело броском. Из нескольких мест спереди выбираем
          // то, что дальше от крокодилов (у бассейна и забора места отсеиваются).
          const fx = -Math.sin(p.yaw);
          const fz = -Math.cos(p.yaw);
          const rx = Math.cos(p.yaw);
          const rz = -Math.sin(p.yaw);
          pushInsideArena(p.x + fx * 2.55 + rx * 0.55, p.z + fz * 2.55 + rz * 0.55, _spotFree);
          let bestX = _spotFree.x;
          let bestZ = _spotFree.z;
          let bestScore = -Infinity;
          const cand = [[2.55, 0.55], [2.5, -0.6], [2.45, 0.0], [2.25, 0.35], [2.9, 0.4], [2.9, -0.5], [2.2, -0.3]];
          for (let ci = 0; ci < cand.length; ci++) {
            // Точка у бассейна или забора отжимается внутрь вольера, а не выбрасывается:
            // иначе у воды с сумкой встать некуда и герой не может отдать яйцо
            pushInsideArena(p.x + fx * cand[ci][0] + rx * cand[ci][1], p.z + fz * cand[ci][0] + rz * cand[ci][1], _spotFree);
            const cx = _spotFree.x;
            const cz = _spotFree.z;
            const dHero = Math.hypot(cx - p.x, cz - p.z);
            if (dHero < EGG_HAND_MIN - 0.2 || dHero > EGG_HAND_MAX + 0.9) continue;
            let score = -ci * 0.12;
            if (dangers) {
              for (let j = 0; j < dangers.length; j++) {
                const dd = Math.hypot(cx - dangers[j].x, cz - dangers[j].z);
                score += Math.min(dd, dangers[j].asleep ? 3.2 : 4.4);
              }
            }
            if (score > bestScore) {
              bestScore = score;
              bestX = cx;
              bestZ = cz;
            }
          }
          const dxT = bestX - this.x;
          const dzT = bestZ - this.z;
          const dT = Math.hypot(dxT, dzT);
          if (dT > 0.06) {
            const want = Math.min(maxSpeed, dT * 3.4);
            dvx = (dxT / dT) * want;
            dvz = (dzT / dT) * want;
          } else {
            // Уже на месте с сумкой: держимся рядом с героем, не откатываясь назад
            dvx = hvx;
            dvz = hvz;
          }
        }
        // Отталкивание от крокодилов: даже по пути оператор обходит их стороной
        if (dangers) {
          let pushed = 0;
          for (let i = 0; i < dangers.length; i++) {
            const d = dangers[i];
            const need = (d.asleep ? 2.7 : 3.7) + (crowdNear >= 2 && !d.asleep ? 0.5 : 0);
            const ox = this.x - d.x;
            const oz = this.z - d.z;
            const pd = Math.hypot(ox, oz) || 0.01;
            if (pd < need) {
              const push = ((need - pd) / need) * (evading ? 4.4 : 2.8);
              dvx += (ox / pd) * push;
              dvz += (oz / pd) * push;
              pushed = Math.max(pushed, push);
            }
          }
          if (pushed > 0.5) evading = true;
        }
        // Граница арены/бассейна: если желаемое движение ведёт наружу, снимаем
        // нормальную составляющую и скользим по касательной (без упора и рывков),
        // подбирая скорость скольжения, чтобы герой не сократил дистанцию.
        if (!spotInfo) {
          const probe = 0.09;
          const px0 = this.x + dvx * probe;
          const pz0 = this.z + dvz * probe;
          let nx = 0;
          let nz = 0;
          let hitB = false;
          const rr0 = Math.hypot(px0, pz0);
          if (rr0 > FRIEND_BOUND) {
            nx += px0 / rr0;
            nz += pz0 / rr0;
            hitB = true;
          }
          const pdx = px0 - POOL.x;
          const pdz = pz0 - POOL.z;
          const pdr = Math.hypot(pdx, pdz) || 0.001;
          if (pdr < POOL.r + 1.4) {
            nx -= pdx / pdr;
            nz -= pdz / pdr;
            hitB = true;
          }
          if (hitB) {
            const nl = Math.hypot(nx, nz) || 1;
            nx /= nl;
            nz /= nl;
            const vn = dvx * nx + dvz * nz;
            if (vn > 0) {
              dvx -= nx * vn;
              dvz -= nz * vn;
            }
            const needR = hvx * uxP + hvz * uzP + Math.max(0, corr);
            const curR = dvx * uxP + dvz * uzP;
            const def = needR - curR;
            if (def > 0.05 && !eggHand) {
              const txB = -nz;
              const tzB = nx;
              const tu = txB * uxP + tzB * uzP;
              let dir = 0;
              if (Math.abs(tu) > 0.06) dir = Math.sign(tu);
              else {
                const hvt = hvx * txB + hvz * tzB;
                if (Math.abs(hvt) > 0.3) dir = Math.sign(hvt);
                else dir = this.side >= 0 ? 1 : -1;
              }
              if (dir !== 0) {
                const mag0 = Math.hypot(dvx, dvz);
                const add = Math.min(Math.max(0, maxSpeed - mag0), Math.abs(tu) > 0.06 ? def / Math.abs(tu) : Math.max(def, 2.2));
                if (add > 0) {
                  dvx += txB * dir * add;
                  dvz += tzB * dir * add;
                }
              }
            }
          }
        }
        // После скольжения по границе и обхода крокодилов ещё раз проверяем, что
        // оператор не сближается с героем быстрее допустимого (страховка от рывков).
        if (!spotInfo) {
          // С яйцом в руках героя оператор смеет подходить ближе OP_MIN_DIST, но не ближе EGG_HAND_MIN
          const minD2 = eggHand ? EGG_HAND_MIN : OP_MIN_DIST;
          const room2 = Math.max(0, distP - (minD2 + 0.05));
          const maxIn2 = room2 / moveDt;
          const relR = (dvx - hvx) * uxP + (dvz - hvz) * uzP;
          if (relR < -maxIn2) {
            const addR = -maxIn2 - relR;
            dvx += uxP * addR;
            dvz += uzP * addR;
          }
        }
        const dmag = Math.hypot(dvx, dvz);
        if (dmag > maxSpeed) {
          dvx *= maxSpeed / dmag;
          dvz *= maxSpeed / dmag;
        }
        const accel = 1 - Math.exp(-moveDt * 8.0);
        this.vx += (dvx - this.vx) * accel;
        this.vz += (dvz - this.vz) * accel;
        if (Math.abs(this.vx) < 0.01) this.vx = 0;
        if (Math.abs(this.vz) < 0.01) this.vz = 0;
        this.x += this.vx * moveDt;
        this.z += this.vz * moveDt;
        clampToArena(this.x, this.z, _spot);
        this.x = _spot.x;
        this.z = _spot.z;
      } else {
        this.vx = 0;
        this.vz = 0;
      }
      // СТРОГИЙ ЗАПРЕТ (итоговая страховка для любого режима движения, включая
      // финальный забег и режим яиц): оператор не ближе OP_MIN_DIST к герою.
      // Исключение одно: постановочный перелаз, где оператор лезет за героем вплотную.
      if (!(follow && follow.noMin)) {
        const minD = eggHand ? EGG_HAND_MIN : OP_MIN_DIST;
        keepAwayFromPlayer(p.x, p.z, this.x, this.z, _spot, minD, minD + 0.04);
        this.x = _spot.x;
        this.z = _spot.z;
      }

      // Смотрит на игрока, а на бегу чуть доворачивается по ходу движения
      const speed = Math.hypot(this.vx, this.vz);
      const yawPlayer = Math.atan2(-(p.x - this.x), -(p.z - this.z));
      const yawMove = Math.atan2(-this.vx, -this.vz);
      const runK = clamp((speed - 1.2) / 3.5, 0, 1);
      const wantYaw = follow && typeof follow.yaw === 'number'
        ? follow.yaw
        : yawPlayer + wrapAngle(yawMove - yawPlayer) * runK * 0.45;
      const prevYaw = this.yaw;
      this.yaw += wrapAngle(wantYaw - this.yaw) * (1 - Math.exp(-stepDt * (follow ? 14 : 6.5)));
      const turnRate = stepDt > 0 ? wrapAngle(this.yaw - prevYaw) / stepDt : 0;

      // Перелаз оператора следом за героем: те же фазы, что у героя, но без лопаты
      const opClimbRaw = follow && typeof follow.climb === 'number' ? follow.climb : -1;
      const opClimbing = opClimbRaw >= 0;
      const oc = opClimbing ? clamp(opClimbRaw, 0, 1) : 0;
      const oReach = opClimbing ? bump(oc, 0.0, 0.08, 0.2, 0.34) : 0;
      // Как и у героя: ноги отстают, голени складываются вверх, колени идут вперёд уже над жердью
      const oTrail = opClimbing ? bump(oc, 0.08, 0.22, 0.44, 0.56) : 0;
      const oFold = opClimbing ? bump(oc, 0.16, 0.30, 0.52, 0.70) : 0;
      const oTuck = opClimbing ? bump(oc, 0.40, 0.54, 0.64, 0.82) : 0;
      const oKnee = opClimbing ? bump(oc, 0.32, 0.46, 0.64, 0.82) : 0;
      const oOver = opClimbing ? bump(oc, 0.2, 0.4, 0.68, 0.86) : 0;
      const oDrop = opClimbing ? bump(oc, 0.62, 0.82, 0.9, 1.0) : 0;
      const oLand = opClimbing ? bump(oc, 0.84, 0.93, 0.95, 1.0) : 0;
      const oHand = opClimbing ? sstep(0.0, 0.1, oc) * (1 - sstep(0.2, 0.32, oc)) : 0;

      // Сумка с яйцами: появляется в режиме кражи яиц, покачивается на ходу и подпрыгивает, поймав яйцо
      const bagWant = info.bag ? 1 : 0;
      if (!info.frozen) {
        this.bagK += (bagWant - this.bagK) * (1 - Math.exp(-stepDt * 6));
        if (Math.abs(this.bagK - bagWant) < 0.004) this.bagK = bagWant;
        if (this.bagDip > 0) this.bagDip = Math.max(0, this.bagDip - stepDt);
      }
      const bagK = this.bagK;
      bagGroup.visible = bagK > 0.02;
      bagGroup.scale.setScalar(bagK > 0.02 ? clamp(0.55 + 0.45 * bagK, 0.01, 1) : 0.01);
      const bagDipT = this.bagDip > 0 ? 1 - this.bagDip / 0.42 : 1;
      const bagDipK = this.bagDip > 0 ? Math.sin(bagDipT * Math.PI) : 0;
      bagGroup.position.y = -0.16 - bagDipK * 0.07;
      bagGroup.rotation.x = bagDipK * 0.18;
      bagGroup.rotation.z = Math.sin(this.phase) * 0.06 * this.moveK + Math.sin(time * 1.1) * 0.02;

      // Ноги, руки, лёгкое покачивание
      const moveTarget = clamp(speed / 4.2, 0, 1);
      this.moveK += (moveTarget - this.moveK) * (1 - Math.exp(-stepDt * 8));
      if (stepDt > 0) this.phase += stepDt * (3.0 + speed * 1.55);
      const swing = Math.sin(this.phase) * 0.62 * this.moveK;
      // Уклонение: когда оператор уходит от крокодилов, он приседает и наклоняется в сторону движения
      const dodgeWant = evading && dangers && !follow && !opClimbing ? 1 : 0;
      this.dodgeK += (dodgeWant - this.dodgeK) * (1 - Math.exp(-stepDt * (dodgeWant > this.dodgeK ? 8 : 4)));
      if (this.dodgeK < 0.002) this.dodgeK = 0;
      const dodgeK = clamp(this.dodgeK, 0, 1);
      let dodgeRaw = clamp((this.vx * Math.cos(this.yaw) - this.vz * Math.sin(this.yaw)) / 4, -1, 1);
      if (dangers && speed < 1.5) {
        // Почти стоим: наклоняемся от ближайшего крокодила
        let nearD = null;
        let nearDist = 1e9;
        for (let i = 0; i < dangers.length; i++) {
          const dd = Math.hypot(dangers[i].x - this.x, dangers[i].z - this.z);
          if (dd < nearDist) {
            nearDist = dd;
            nearD = dangers[i];
          }
        }
        if (nearD && nearDist < 6) {
          const rx = Math.cos(this.yaw);
          const rz = -Math.sin(this.yaw);
          dodgeRaw = clamp((((this.x - nearD.x) * rx + (this.z - nearD.z) * rz) / (nearDist || 0.01)) * 1.3, -1, 1);
        }
      }
      const dodgeSide = dodgeRaw * dodgeK;
      // Плавный поворот головы: смотрит на героя, плавно переводит взгляд, в покое чуть покачивает
      const headYawWant =
        clamp(wrapAngle(yawPlayer - this.yaw) * 0.45, -0.8, 0.8) * (follow ? 0.25 : 1) +
        Math.sin(time * 0.7) * 0.06 * (1 - this.moveK);
      const headPitchWant = clamp(
        Math.sin(time * 1.3) * 0.03 * (1 - this.moveK) + this.moveK * 0.04,
        -0.5,
        0.5,
      );
      const headK = 1 - Math.exp(-stepDt * 6.5);
      this.headYaw += (headYawWant - this.headYaw) * headK;
      this.headPitch += (headPitchWant - this.headPitch) * headK;
      const headYaw = clamp(this.headYaw, -0.85, 0.85);
      const headPitch = clamp(this.headPitch, -0.5, 0.5);
      const bodyY = opClimbing && follow ? follow.lift || 0 : 0;
      // Корпус: в покое и на бегу чуть вперёд, на перелазе наклоняется над жердью
      const idleK = opClimbing ? 0 : 1 - this.moveK;
      const breath = Math.sin(time * 1.6) * 0.008 * idleK;
      upper.position.y = 0.86 + breath + Math.abs(Math.sin(this.phase)) * 0.05 * this.moveK * (opClimbing ? 0.3 : 1);
      upper.rotation.x = opClimbing
        ? -0.05 - 0.2 * oReach - 0.18 * oTrail - 0.08 * oFold - 0.28 * oOver - 0.16 * oTuck - 0.06 * oDrop - 0.16 * oLand
        : -0.06 - 0.1 * this.moveK - 0.05 * dodgeK;
      upper.rotation.y =
        0.22 * oOver + Math.sin(this.phase) * 0.05 * this.moveK * (opClimbing ? 0 : 1) + Math.sin(time * 0.55) * 0.05 * idleK;
      // Наклон корпуса в поворотах и в сторону уклонения, покачивание в покое
      const leanTurn = clamp(turnRate * 0.045, -0.16, 0.16) * (opClimbing ? 0 : 1);
      upper.rotation.z =
        Math.sin(this.phase) * 0.04 * this.moveK * (opClimbing ? 0.3 : 1) +
        0.09 * oOver -
        dodgeSide * 0.14 +
        leanTurn +
        Math.sin(time * 0.9) * 0.012 * idleK;
      head.rotation.set(headPitch + 0.28 * oTuck + 0.2 * oOver + 0.12 * oLand, headYaw, -dodgeSide * 0.1 + leanTurn * 0.4);
      if (opClimbing) {
        // Ноги поджимаются к груди над жердью, затем выпрямляются на соскок и пружинят на песке
        legL.hip.rotation.x = -0.55 * oTrail + 1.85 * oTuck + 0.45 * oDrop + 0.55 * oLand;
        legR.hip.rotation.x = -0.55 * oTrail + 1.72 * oTuck + 0.55 * oDrop + 0.62 * oLand;
        legL.knee.rotation.x = -0.3 * oTrail - 1.4 * oFold - 1.1 * oKnee - 0.6 * oDrop - 1.05 * oLand;
        legR.knee.rotation.x = -0.3 * oTrail - 1.4 * oFold - 0.92 * oKnee - 0.85 * oDrop - 1.0 * oLand;
      } else {
        legL.hip.rotation.x = swing;
        legR.hip.rotation.x = -swing;
        legL.knee.rotation.x = -0.08 - 0.5 * Math.max(0, -swing / 0.62);
        legR.knee.rotation.x = -0.08 - 0.5 * Math.max(0, swing / 0.62);
      }
      // Правая рука всё время держит рукоять палки: кулак обхватывает её вдоль оси
      solveArm(armR, STICK_GRIP, 1.0, -0.8, 0.3, STICK_AXIS);
      // Левая рука: на перелазе ложится на верхнюю жердь забора, иначе машет в такт бегу
      let oHandK = 0;
      if (opClimbing && oHand > 0.002 && follow) {
        oHandK = oHand;
        // Точка хвата на верхней жерди напротив левого плеча и касательная к жерди
        const hwx = this.x + Math.cos(this.yaw) * -0.2;
        const hwz = this.z - Math.sin(this.yaw) * -0.2;
        railPoint(hwx, _ikRail);
        _opRootPos.set(this.x, bodyY, this.z);
        _opRootQ.setFromAxisAngle(UP, this.yaw);
        _opRailAxis.set(-_ikRail.z, 0, _ikRail.x).normalize();
        _opRailAxis.applyQuaternion(_ikTmpQ.copy(_opRootQ).invert());
        _opRailAxis.applyQuaternion(_ikTmpQ.copy(upper.quaternion).invert());
        worldToUpper(_ikRail.x, _ikRail.y, _ikRail.z, _opRootPos, _opRootQ, 0.86, upper.quaternion, _ikRail);
        solveArm(armL, _ikRail, -1.0, -0.65, 0.35, _opRailAxis);
        _opIkS.copy(armL.shoulder.quaternion);
        _opIkE.copy(armL.elbow.quaternion);
        _opIkW.copy(armL.wrist.quaternion);
      } else if (bagK > 0.002) {
        // В режиме яиц левая рука держит переднюю ручку мешка
        oHandK = bagK;
        solveArm(armL, BAG_HAND, -1.0, -0.65, 0.35, BAG_AXIS);
        _opIkS.copy(armL.shoulder.quaternion);
        _opIkE.copy(armL.elbow.quaternion);
        _opIkW.copy(armL.wrist.quaternion);
      }
      // Свободная левая рука: мах в противофазе левой ноге, на перекате отводится в сторону
      _opEuler.set(
        -swing * 0.85 + 0.06 - 0.32 * dodgeK,
        0,
        -0.1 - 0.32 * oOver - 0.12 * oTuck + 0.18 * dodgeK,
      );
      _opProcS.setFromEuler(_opEuler);
      _opEuler.set(0.38 + 0.25 * Math.abs(swing) + 0.3 * oTuck + 0.3 * dodgeK, 0, 0);
      _opProcE.setFromEuler(_opEuler);
      if (oHandK > 0.002) {
        armL.shoulder.quaternion.slerpQuaternions(_opProcS, _opIkS, oHandK);
        armL.elbow.quaternion.slerpQuaternions(_opProcE, _opIkE, oHandK);
        armL.wrist.quaternion.slerpQuaternions(_opIdQ, _opIkW, oHandK);
      } else {
        armL.shoulder.quaternion.copy(_opProcS);
        armL.elbow.quaternion.copy(_opProcE);
        armL.wrist.quaternion.identity();
      }
      phone.rotation.z = Math.sin(time * 1.3) * 0.05 + Math.sin(this.phase) * 0.03 * this.moveK;

      this.recording = !!p.recording;
      ledMat.emissiveIntensity = this.recording ? (Math.sin(time * 9) > -0.15 ? 2.8 : 0.3) : 0.12;

      group.position.set(this.x, bodyY, this.z);
      group.rotation.y = this.yaw;
      group.updateMatrixWorld(true);

      // Камера друга: на уровне поднятого телефона, с живой ручной тряской и лёгким наклоном.
      // В бою смотрит вперёд по взгляду героя, наводится на самого горячего крокодила и подзумивает,
      // в покое снимает героя крупным планом, а иногда отъезжает на селфи-палке и берёт в кадр обоих.
      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      const lift = p.lift || 0;
      // На вступлении (разбег, перелаз и забег в вольер) камера смотрит прямо на героя:
      // в узком кадре 9:16 даже небольшой запас вперёд по взгляду уводит его к краю.
      const climbing = !follow && (info.mode === 'climb' || (typeof p.climb === 'number' ? p.climb >= 0 : lift > 0.02));
      // Строгий запрет: оператор не вытягивает палку вперёд и не берёт себя в кадр
      this.selfieK = 0;
      const selfie = 0;
      // Цель-крокодил: на бросок и замах камера наводится резко и подъезжает ближе
      const aim = !follow ? info.aim || null : null;
      const aimK = aim ? clamp(aim.k || 0, 0, 1) : 0;
      const dangerNear = !follow && info.danger && !info.front ? 1 : 0;
      this.aimK += (aimK - this.aimK) * (1 - Math.exp(-stepDt * 3.2));
      this.fearK += (dangerNear - this.fearK) * (1 - Math.exp(-stepDt * 2.4));
      const ak = clamp(this.aimK, 0, 1);
      const fear = clamp(this.fearK, 0, 1);
      // Съёмка без внезапных ошибок: камера не теряет фокус, не перепановывает и не ныряет.
      // В спокойной сцене она лишь мягко покачивается в руках оператора.
      const canCalm =
        !follow && !spotInfo && !info.frozen && !info.dead && !climbing &&
        info.mode === 'playing' && selfie < 0.05 && ak < 0.3 && aimK < 0.3 && !dangerNear && fear < 0.4;
      const calmWant = canCalm ? 1 : 0;
      this.orbitK += (calmWant - this.orbitK) * (1 - Math.exp(-stepDt * 0.6));
      const orbit = clamp(this.orbitK, 0, 1);
      const swayX = Math.sin(time * 0.23) * 0.018 * orbit;
      const swayZ = (Math.sin(time * 0.31 + 0.8) * 0.012 - 0.012) * orbit;
      // Дыхание зумом убрано: ступени зума на телефоне стоят на месте, пока оператор сам не переключит

      // Телефон в руке покачивается в такт шагам и чуть подпрыгивает на бегу
      const bounce = Math.abs(Math.sin(this.phase)) * 0.032 * this.moveK;
      const stepX = Math.sin(this.phase) * 0.02 * this.moveK;
      camera.position.set(
        CAM_HOME.x + selfie * 0.12 + Math.sin(time * 0.9) * 0.008 + swayX + stepX,
        CAM_HOME.y + clamp(lift * 0.26, 0, 0.45) + selfie * 0.24 + bounce + Math.sin(time * 1.4) * 0.006,
        CAM_HOME.z - selfie * 0.66 + swayZ + Math.sin(this.phase * 0.5 + 0.7) * 0.014 * this.moveK,
      );
      const lead = info.dead
        ? 0.3
        : follow && typeof follow.lead === 'number'
          ? follow.lead
          : climbing ? 0.05 : BEHIND_LEAD + (FRONT_LEAD - BEHIND_LEAD) * fk;
      // Ручная съёмка: дрейф, мелкая дрожь кисти и быстрая тряска, когда рядом пасть
      const shake = 0.5 + ak * 0.6 + fear * 0.45;
      let lookX = p.x + fwdX * lead
        + Math.sin(time * 1.1) * 0.008 + Math.sin(time * 2.7 + 1.3) * 0.004 * (0.4 + ak)
        + Math.sin(time * 7.1) * 0.020 * shake + Math.sin(time * 12.7 + 1.3) * 0.007 * shake
        + Math.sin(time * 23.3 + 0.4) * 0.006 * ak
        + clamp(this.vx, -6, 6) * 0.012;
      let lookY = 1.06 + lift * 1.02
        + Math.sin(time * 1.3 + 0.7) * 0.006 + Math.sin(time * 8.3 + 0.7) * 0.016 * shake + Math.sin(time * 15.1) * 0.005 * shake;
      let lookZ = p.z + fwdZ * lead
        + Math.sin(time * 1.4 + 2.1) * 0.008 + Math.sin(time * 2.9 + 2.1) * 0.004 * (0.4 + ak)
        + Math.sin(time * 6.1 + 2.1) * 0.020 * shake + Math.sin(time * 24.7 + 1.9) * 0.006 * ak
        + clamp(this.vz, -6, 6) * 0.012;
      if (aim && ak > 0.01) {
        // Наводится на крокодила, но не больше чем наполовину: герой остаётся в кадре
        const aimMix = ak * 0.62;
        lookX = mix(lookX, aim.x + Math.sin(time * 21.1) * 0.010 * ak, aimMix);
        lookY = mix(lookY, aim.y + Math.sin(time * 18.3 + 0.6) * 0.007 * ak, aimMix);
        lookZ = mix(lookZ, aim.z + Math.sin(time * 19.7 + 1.2) * 0.010 * ak, aimMix);
      }
      if (selfie > 0.01) {
        // Селфи: взгляд уходит между лицом оператора и героем, оба в кадре
        const faceX = this.x - Math.sin(this.yaw) * 0.02;
        const faceZ = this.z - Math.cos(this.yaw) * 0.02;
        const faceY = 1.56 + Math.sin(time * 1.6) * 0.02;
        lookX = mix(lookX, faceX, selfie * 0.36);
        lookY = mix(lookY, faceY, selfie * 0.34);
        lookZ = mix(lookZ, faceZ, selfie * 0.36);
      }
      // Герой всегда в кадре: если крокодил или лицо оператора увели взгляд в сторону,
      // ограничиваем смещение точки взгляда от направления на героя. В узком кадре 9:16
      // запас считается по фактической ширине кадра, поэтому герой не уезжает за край.
      const camC = Math.cos(this.yaw);
      const camS = Math.sin(this.yaw);
      const cpx = camera.position.x;
      const cpz = camera.position.z;
      const camWX = this.x + cpx * camC + cpz * camS;
      const camWZ = this.z - cpx * camS + cpz * camC;
      const hx0 = p.x - camWX;
      const hz0 = p.z - camWZ;
      const hd0 = Math.hypot(hx0, hz0) || 0.01;
      const ux0 = hx0 / hd0;
      const uz0 = hz0 / hd0;
      const halfV = Math.tan((this.zoomFov * Math.PI) / 360);
      const asp = clamp(camera.aspect || 9 / 16, 0.3, 3);
      const anchorY = 1.06 + lift * 1.02;
      const clampLook = (lx, ly, lz, out) => {
        const ox = lx - p.x;
        const oz = lz - p.z;
        // Вперёд по направлению на героя взгляд уводится не дальше 0.7 dist:
        // иначе прицел на дальнего крокодила дёргал бы камеру вдоль оси
        const along = clamp(ox * ux0 + oz * uz0, -0.15 * hd0, 0.7 * hd0);
        const latX = ox - ux0 * along;
        const latZ = oz - uz0 * along;
        const maxLat = Math.max(0, hd0 * halfV * asp * HERO_FRAME_K - HERO_HALF_W);
        const latD = Math.hypot(latX, latZ);
        const k = latD > maxLat ? maxLat / latD : 1;
        out.x = p.x + ux0 * along + latX * k;
        out.z = p.z + uz0 * along + latZ * k;
        const maxY = Math.max(0, hd0 * halfV * HERO_FRAME_K - HERO_HALF_H);
        out.y = clamp(ly, anchorY - maxY, anchorY + maxY);
      };
      clampLook(lookX, lookY, lookZ, _lookC);
      // Плавное слежение в системе координат героя: камера не отстаёт от бегущего героя,
      // а смещение взгляда (прицел, селфи, наклон) меняется без рывков
      if (this.camOX === null) {
        this.camOX = _lookC.x - p.x;
        this.camOY = _lookC.y - anchorY;
        this.camOZ = _lookC.z - p.z;
      } else {
        const followK = 1 - Math.exp(-stepDt * (4.2 + ak * 1.0 + selfie * 0.6));
        this.camOX += (_lookC.x - p.x - this.camOX) * followK;
        this.camOY += (_lookC.y - anchorY - this.camOY) * followK;
        this.camOZ += (_lookC.z - p.z - this.camOZ) * followK;
      }
      // Сглаженную точку ещё раз прижимаем к кадру героя: на резком развороте она не выскакивает
      clampLook(p.x + this.camOX, anchorY + this.camOY, p.z + this.camOZ, _lookC);
      this.camX = _lookC.x;
      this.camY = _lookC.y;
      this.camZ = _lookC.z;
      camera.lookAt(this.camX, this.camY, this.camZ);
      // Живая ручная съёмка: телефон в руках покачивается и подрагивает в такт шагам,
      // поэтому кадр чуть «дышит», как у человека с телефоном, а не едет на штативе
      const handK = 1 + ak * 0.7 + fear * 0.5;
      camera.rotateY(
        (Math.sin(time * 1.9 + 0.4) * 0.014 + Math.sin(time * 5.3 + 1.1) * 0.006 + Math.sin(time * 9.1) * 0.003 * (0.5 + ak)) * handK +
          Math.sin(this.phase * 0.5) * 0.012 * this.moveK
      );
      camera.rotateX(
        (Math.sin(time * 2.3 + 1.7) * 0.010 + Math.sin(time * 6.1 + 0.3) * 0.005 + Math.sin(time * 10.7 + 1.9) * 0.003 * (0.5 + ak)) * handK +
          Math.abs(Math.sin(this.phase)) * 0.008 * this.moveK
      );
      // Наклон от шагов и бега, на наведении и селфи чуть сильнее
      const wantRoll =
        Math.sin(time * 1.1) * 0.009 * (1 + ak) +
        Math.cos(time * 4.7 + 0.8) * 0.006 * (0.5 + ak) +
        Math.sin(this.phase) * 0.018 * this.moveK +
        clamp(speed / 8, 0, 1) * 0.009 +
        Math.sin(time * 13.1) * 0.004 * ak +
        selfie * Math.sin(time * 1.6) * 0.008;
      this.camRoll += (wantRoll - this.camRoll) * (1 - Math.exp(-stepDt * 5.5));
      camera.rotateZ(this.camRoll);
      // Зум как на телефоне: оператор сам выбирает ступень по сцене, но переключает её,
      // только когда новая цель продержалась ~0.75 с, и держит ступень паузой после смены.
      // Покой - 1x; широкий угол 0.8x только для селфи или близкой опасности; 1.5x - когда
      // крокодил реально замахивается или атакует (ak > 0.8; спокойный сосед рядом и мягкий
      // прицел на бегущего не приближают). В режиме яиц оператор ждёт у сумки и снимает героя:
      // у сумки 1x, дальше 1.5x, у гнезда 2x - чем дальше герой, тем крупнее план.
      let wantIdx = FRIEND_ZOOM_BASE;
      if (bagK > 0.5) {
        const bagDist = Math.hypot(p.x - this.x, p.z - this.z);
        const eggFov = clamp(52 - Math.max(0, bagDist - 3) * 1.55, 27.4, 52);
        wantIdx = zoomStepFor(this.zoomIdx, eggFov);
      } else if (selfie > 0.5 || fear > 0.8) {
        // 1.5x вне режима яиц убран: с 7.5 м он вырезает из кадра половину действия.
        // В бою держим 1x (герой и крокодил влезают), а при испуге берём 0.8x.
        wantIdx = 0;
      }
      // Дебаунс: ступень меняется только после того, как выбранная цель стабильна
      if (wantIdx !== this.zoomWantIdx) {
        this.zoomWantIdx = wantIdx;
        this.zoomWantT = 0;
      } else if (!info.frozen) {
        this.zoomWantT += stepDt;
      }
      const bagZoom = bagK > 0.5;
      const zoomDelay = bagZoom ? FRIEND_BAG_ZOOM_DELAY : FRIEND_ZOOM_DELAY;
      this.zoomHold = Math.max(0, this.zoomHold - stepDt);
      // Перефокусировка только на смене ступени зума: смена цели при том же зуме камеру не расфокусирует
      let refocusHit = false;
      if (this.zoomWantIdx !== this.zoomIdx && this.zoomWantT >= zoomDelay && this.zoomHold <= 0) {
        this.zoomIdx = this.zoomWantIdx;
        this.zoomHold = bagZoom ? FRIEND_BAG_ZOOM_HOLD : FRIEND_ZOOM_HOLD;
        this.zoomChanged += 1;
        refocusHit = true;
      }
      // Перефокус после смены ступени зуму: короткая «дымка» объектива (пик мягче,
      // собирает резкость за ~0.4 с), иначе зум на замах/выпад приходит на весь удар размытым
      if (refocusHit) this.refocusK = 0.45;
      else {
        this.refocusK *= Math.exp(-stepDt * 6.5);
        if (this.refocusK < 0.008) this.refocusK = 0;
      }
      // Пружина зуму: быстрый довод до ступени с лёгким перелётом, как у объектива телефона.
      // Шаг интегрирования дробим, чтобы пружина не разошлась на редких кадрах
      const stepFov = FRIEND_ZOOM[this.zoomIdx].fov;
      const sub = Math.max(1, Math.ceil(stepDt / 0.02));
      const subDt = stepDt / sub;
      for (let i = 0; i < sub; i++) {
        this.zoomVel += ((stepFov - this.zoomFov) * ZOOM_SPRING_K - this.zoomVel * ZOOM_SPRING_C) * subDt;
        this.zoomFov += this.zoomVel * subDt;
      }
      const finalFov = this.zoomFov;
      if (Math.abs(camera.fov - finalFov) > 0.004) {
        camera.fov = finalFov;
        camera.updateProjectionMatrix();
      }
    },
  };

  friend.snapTo(ARENA.playerStart.x, ARENA.playerStart.z, 0);
  return friend;
}

// ============================================================
//  МОДЕЛЬ ГЕРОЯ
// ============================================================

export function createAvatar(scene) {
  const root = new THREE.Group();
  root.name = 'avatar';
  root.visible = false;

  const skin = mat(0xf0bd96);
  const skinDark = mat(0xd99c74);
  const hoodie = mat(0xffc233);
  const hoodieDark = mat(0xd98a12);
  const pants = mat(0x2f4a7a);
  const pantsDark = mat(0x22375c);
  const shoe = mat(0xf5f5f5);
  const sole = mat(0xd2d7e0);
  const shoeAccent = mat(0xe63946);
  const cap = mat(0xe63946);
  const capDark = mat(0xb62a36);
  const hair = mat(0x2a1d15);
  const dark = mat(0x15171d);
  const white = mat(0xf7f4ef, { roughness: 0.35 });
  const mouthMat = mat(0x8c2f2f);
  // Повреждения после укусов: грязь, царапины, пластырь и бинт. Без жести
  const bloodMat = mat(0x9e1b16, { roughness: 0.55 });
  const mudMat = mat(0x5a4630, { roughness: 0.95 });
  const plasterMat = mat(0xf0e3c8, { roughness: 0.8 });
  const bandageMat = mat(0xeee7d8, { roughness: 0.9 });

  // Ноги: угловатые бёдра и голени на шарнирах, колено сгибается, подошва ровно на песке
  const makeLeg = (sideX) => {
    const hip = new THREE.Group();
    hip.position.set(sideX, 0.82, 0);
    hip.add(ico(0.086, pants, 0, 0, 0, 1, 0.85, 0.95, 0));
    hip.add(taper(0.175, 0.19, 0.145, 0.165, 0.36, pants, 0, -0.19, 0));
    const knee = new THREE.Group();
    knee.position.set(0, -0.38, 0);
    knee.add(ico(0.071, pantsDark, 0, 0, -0.005, 0.95, 0.85, 0.95, 0));
    knee.add(taper(0.145, 0.165, 0.12, 0.14, 0.28, pants, 0, -0.15, 0.004));
    knee.add(box(0.142, 0.06, 0.168, pantsDark, 0, -0.295, 0.004));
    // Стопа на шарнире в районе щиколотки: подошва может оставаться ровной, пока голень наклонена
    const foot = new THREE.Group();
    foot.position.set(0, -0.32, 0);
    foot.add(taper(0.145, 0.275, 0.16, 0.295, 0.095, shoe, 0, -0.04, -0.05));
    foot.add(box(0.17, 0.05, 0.32, sole, 0, -0.088, -0.055));
    foot.add(box(0.148, 0.022, 0.16, shoeAccent, 0, -0.015, -0.105));
    knee.add(foot);
    knee.add(box(0.052, 0.08, 0.035, pantsDark, 0, -0.292, 0.08));
    hip.add(knee);
    root.add(hip);
    return { hip, knee, foot };
  };
  const legL = makeLeg(-0.11);
  const legR = makeLeg(0.11);

  // Корпус на шарнире в поясе
  const upper = new THREE.Group();
  upper.position.set(0, 0.82, 0);
  root.add(upper);

  // Худи: угловатый торс, резинка, капюшон, карман-кенгуру и белые шнурки
  upper.add(taper(0.48, 0.28, 0.41, 0.26, 0.54, hoodie, 0, 0.29, 0));
  upper.add(box(0.425, 0.072, 0.268, hoodieDark, 0, 0.035, 0));
  upper.add(taper(0.35, 0.175, 0.26, 0.145, 0.125, hoodieDark, 0, 0.575, 0.073));
  upper.add(taper(0.3, 0.035, 0.23, 0.035, 0.12, hoodieDark, 0, 0.145, -0.138));
  upper.add(box(0.016, 0.13, 0.014, white, 0.05, 0.45, -0.146));
  upper.add(box(0.016, 0.13, 0.014, white, -0.05, 0.45, -0.146));
  upper.add(box(0.026, 0.026, 0.02, white, 0.05, 0.38, -0.148));
  upper.add(box(0.026, 0.026, 0.02, white, -0.05, 0.38, -0.148));

  // Голова: шея, гранёный череп, уши, нос, глаза, нахмуренные брови, ухмылка и красная кепка
  const head = new THREE.Group();
  head.name = 'avatarHead';
  head.position.set(0, 0.63, 0);
  head.add(lowCyl(0.048, 0.056, 0.12, skin, 0, 0, 0, 6));
  head.add(ico(0.145, skin, 0, 0.155, 0, 0.93, 1.08, 0.95, 1));
  head.add(taper(0.165, 0.145, 0.115, 0.125, 0.082, skin, 0, 0.076, -0.018));
  head.add(ico(0.03, skinDark, -0.141, 0.15, 0.006, 0.65, 1, 0.85, 0));
  head.add(ico(0.03, skinDark, 0.141, 0.15, 0.006, 0.65, 1, 0.85, 0));
  head.add(taper(0.036, 0.043, 0.05, 0.058, 0.062, skin, 0, 0.132, -0.146));
  for (const sx of [-1, 1]) {
    head.add(box(0.06, 0.036, 0.014, white, sx * 0.053, 0.184, -0.136));
    head.add(box(0.023, 0.026, 0.012, dark, sx * 0.053, 0.182, -0.146));
    head.add(box(0.008, 0.009, 0.008, white, sx * 0.053 - 0.006, 0.192, -0.152));
    // Нахмуренные брови домиком к переносице
    const brow = box(0.072, 0.02, 0.02, hair, sx * 0.053, 0.223, -0.136);
    brow.rotation.z = sx * 0.2;
    head.add(brow);
  }
  const smirk = box(0.085, 0.022, 0.02, mouthMat, 0.01, 0.086, -0.141);
  smirk.rotation.z = -0.16;
  head.add(smirk);
  // Волосы, красная кепка с козырьком назад, тёмным ремешком и белой нашивкой
  head.add(box(0.28, 0.085, 0.06, hair, 0, 0.2, 0.102));
  head.add(box(0.026, 0.068, 0.07, hair, -0.132, 0.212, 0.012));
  head.add(box(0.026, 0.068, 0.07, hair, 0.132, 0.212, 0.012));
  head.add(lowCyl(0.14, 0.165, 0.1, cap, 0, 0.292, 0.006, 8));
  head.add(lowCyl(0.166, 0.168, 0.034, capDark, 0, 0.242, 0.006, 8));
  const brim = box(0.265, 0.026, 0.185, cap, 0, 0.23, 0.21);
  brim.rotation.x = 0.1;
  head.add(brim);
  head.add(box(0.245, 0.018, 0.16, capDark, 0, 0.217, 0.21));
  head.add(lowCyl(0.025, 0.025, 0.026, capDark, 0, 0.354, 0.006, 6));
  head.add(box(0.072, 0.036, 0.012, white, 0, 0.288, -0.154));

  // Налобный фонарь на кепке: тёмный ремень вокруг тульи, корпус на лбу и светящаяся
  // линза. Днём спрятан, ночью горит и на модели (её снимает оператор), и на камере
  // на лбу. Луч света идёт вперёд (лицо смотрит в -Z), без теней.
  const lampShell = mat(0x24282e, { roughness: 0.45, metalness: 0.35 });
  const lampLensMat = mat(0xfff3c8, { roughness: 0.25, emissive: 0xffdf8a, emissiveIntensity: 0.05 });
  const headLamp = new THREE.Group();
  headLamp.name = 'avatarHeadLamp';
  headLamp.visible = false;
  headLamp.add(lowCyl(0.154, 0.162, 0.036, lampShell, 0, 0.3, 0.006, 8));
  headLamp.add(box(0.1, 0.062, 0.038, lampShell, 0, 0.302, -0.158));
  headLamp.add(lowCyl(0.036, 0.041, 0.026, lampShell, 0, 0.302, -0.184, 8));
  const lampLens = lowCyl(0.034, 0.034, 0.01, lampLensMat, 0, 0.302, -0.2, 8);
  lampLens.rotation.x = Math.PI / 2;
  headLamp.add(lampLens);
  const lampLight = new THREE.SpotLight(0xffe6b0, 0, 20, 0.6, 0.7, 1.6);
  lampLight.name = 'avatarHeadLampLight';
  lampLight.castShadow = false;
  lampLight.visible = false;
  lampLight.position.set(0, 0.302, -0.2);
  const lampTarget = new THREE.Object3D();
  lampTarget.position.set(0, -0.05, -6);
  lampLight.target = lampTarget;
  headLamp.add(lampLight);
  headLamp.add(lampTarget);
  head.add(headLamp);
  upper.add(head);

  // Группы повреждений: отдельные узлы, чтобы их можно было включать по числу укусов
  const dmg1 = new THREE.Group();
  dmg1.name = 'avatarDamage1';
  dmg1.visible = false;
  dmg1.add(ico(0.078, mudMat, -0.11, 0.3, -0.142, 1.15, 0.82, 0.2, 0));
  dmg1.add(ico(0.062, mudMat, 0.135, 0.17, -0.138, 0.95, 1.1, 0.2, 0));
  const avScratch1 = box(0.02, 0.15, 0.012, bloodMat, 0.055, 0.355, -0.152);
  avScratch1.rotation.z = 0.46;
  dmg1.add(avScratch1);
  const avScratch2 = box(0.016, 0.1, 0.012, bloodMat, 0.1, 0.3, -0.151);
  avScratch2.rotation.z = -0.28;
  dmg1.add(avScratch2);
  upper.add(dmg1);

  const dmg2 = new THREE.Group();
  dmg2.name = 'avatarDamage2';
  dmg2.visible = false;
  dmg2.add(box(0.2, 0.07, 0.2, bandageMat, 0.295, 0.43, 0));
  dmg2.add(box(0.195, 0.055, 0.195, bandageMat, 0.3, 0.36, 0));
  dmg2.add(ico(0.075, mudMat, 0.025, 0.2, -0.146, 0.85, 1.15, 0.2, 0));
  const avTear = box(0.085, 0.11, 0.02, mudMat, -0.16, 0.2, -0.142);
  avTear.rotation.z = -0.3;
  dmg2.add(avTear);
  const avDrip = box(0.034, 0.15, 0.014, bloodMat, -0.005, 0.45, -0.153);
  dmg2.add(avDrip);
  upper.add(dmg2);

  const faceDmg = new THREE.Group();
  faceDmg.name = 'avatarFaceDamage';
  faceDmg.visible = false;
  const plaster1 = box(0.082, 0.03, 0.016, plasterMat, 0.093, 0.105, -0.142);
  plaster1.rotation.z = 0.28;
  faceDmg.add(plaster1);
  const plaster2 = box(0.03, 0.082, 0.016, plasterMat, 0.093, 0.105, -0.142);
  plaster2.rotation.z = 0.28;
  faceDmg.add(plaster2);
  const faceScratch = box(0.014, 0.085, 0.014, bloodMat, -0.085, 0.1, -0.142);
  faceScratch.rotation.z = -0.4;
  faceDmg.add(faceScratch);
  head.add(faceDmg);

  // Руки: обе с открытой кистью, как у модели, а не в жёлтой перчатке
  const armL = makeArm(-1, hoodie, hoodieDark, skin, hoodieDark);
  const armR = makeArm(1, hoodie, hoodieDark, skin, hoodieDark);
  upper.add(armL.shoulder, armR.shoulder);
  // Исходные места крепления конечностей: при разрывании тела они отъезжают в стороны
  const AV_BASE = {
    armL: armL.shoulder.position.clone(),
    armR: armR.shoulder.position.clone(),
    legL: legL.hip.position.clone(),
    legR: legR.hip.position.clone(),
    head: head.position.clone(),
  };

  // Лопата героя: та же модель и материалы, что и у игрока от первого лица (src/shovelModel.js).
  // Отдельный узел в корпусе: начало координат на середине черенка, штык смотрит в +Y,
  // лицо штыка в +Z, D-рукоять на y = -1.04. Так её видно целиком и хватка не пляшет.
  const SHOVEL_K = 0.55;
  const { shovel, sandHeap: loadSand, poopHeap: loadPoop } = createShovelModel({ scale: SHOVEL_K });
  shovel.name = 'avatarShovel';
  loadSand.visible = false;
  loadPoop.visible = false;
  // Яйцо на штыке: в режиме яиц герой несёт его перед собой, а в кадре записи
  // (там риг у камеры скрыт) яйцо должно лежать на штыке модели. Отдельная группа
  // с собственным материалом, чтобы склейка мешей её не тронула и можно было
  // включать/выключать её целиком.
  const avatarEgg = new THREE.Group();
  avatarEgg.name = 'avatarEgg';
  const avEggMat = new THREE.MeshStandardMaterial({
    color: 0xfff1d0,
    roughness: 0.55,
    metalness: 0.02,
    emissive: 0xffc24a,
    emissiveIntensity: 0.28,
  });
  const avEggSpotMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.8 });
  const avEgg = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), avEggMat);
  avEgg.scale.set(0.82, 1.12, 0.82);
  avEgg.position.y = 0.22;
  avatarEgg.add(avEgg);
  for (const [sx, sy, sz, sr] of [[0.12, 0.3, 0.13, 0.05], [-0.11, 0.23, 0.14, 0.04], [0.02, 0.36, -0.14, 0.035], [-0.12, 0.32, -0.09, 0.03]]) {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(sr, 6, 5), avEggSpotMat);
    spot.position.set(sx, sy, sz);
    avatarEgg.add(spot);
  }
  // Штык в модели уменьшен в 0.55, поэтому яйцо крупнее в локальных единицах,
  // чтобы в кадре оно было того же размера, что и яйцо у камеры (масштаб 0.72)
  avatarEgg.scale.setScalar(1.3);
  avatarEgg.position.set(0, 0.9, 0.25);
  avatarEgg.visible = false;
  shovel.add(avatarEgg);
  upper.add(shovel);

  shadowed(root);
  mergeRigidTree(root);
  scene.add(root);

  // Лужа крови под телом: появляется после падения и растёт, пока крокодилы рвут героя
  const bloodPool = new THREE.Mesh(
    new THREE.CircleGeometry(0.6, 20),
    new THREE.MeshBasicMaterial({ color: 0x6a0c0a, transparent: true, opacity: 0.82, depthWrite: false })
  );
  bloodPool.rotation.x = -Math.PI / 2;
  bloodPool.position.y = 0.028;
  bloodPool.visible = false;
  scene.add(bloodPool);


  // Анимационная часть вынесена в src/anim/heroAnim.js: здесь только геометрия и материалы.
  const anim = createHeroAnimator({
    scene, root, upper, head, armL, armR, legL, legR, headLamp, lampLight, lampLensMat,
    dmg1, dmg2, faceDmg, avatarEgg, bloodPool, shovel, loadSand, loadPoop, AV_BASE, SHOVEL_K,
    solveArm, railPoint, worldToUpper,
  });

  return {
    group: root,
    headLamp,
    headLampLight: lampLight,
    reset: () => anim.reset(),
    update: (dt, time, st) => anim.update(dt, time, st),
  };
}
