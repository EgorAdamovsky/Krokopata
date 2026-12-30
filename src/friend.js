import * as THREE from 'three';
import { ARENA, SHOVEL, SAND, clamp, wrapAngle } from './config.js';
import { createHeroAnimator } from './anim/heroAnim.js';
import { QTE_DODGE_T, KNOCK, KNOCK_HOPS, KNOCK_AIR, HIT_T, HIT_LAND_AT, KNOCK_V, KNOCK_DECEL, knockAt } from './anim/knock.js';

export { QTE_DODGE_T, KNOCK, KNOCK_HOPS, KNOCK_AIR, HIT_T, HIT_LAND_AT, KNOCK_V, KNOCK_DECEL, knockAt } from './anim/knock.js';
import { mergeRigid } from './batch.js';

// Друг-оператор и модель самого тиктокера. Оба собраны из округлых форм
// (капсулы, сферы, цилиндры) в том же стилизованном духе, что и крокодилы.
// Друг бегает рядом с игроком и снимает его со стороны, а модель игрока видна
// только в кадре камеры друга: в первом лице она всегда спрятана.
const POOL = ARENA.pool;
// В бою и на бегу оператор держится сзади-справа на почтительном расстоянии, чтобы не лезть
// под руку и не толкаться в кадре, а в покое изредка выходит вперёд-справа и снимает крупным планом.
const BEHIND_RIGHT = 4.1;
const BEHIND_BACK = 4.6;
const FRONT_DIST = 4.9;
const FRONT_ANGLE = 0.58;
// Куда смотрит камера друга относительно игрока: чуть вперёд по взгляду,
// но не настолько, чтобы герой уезжал к краю узкого кадра 9:16.
const BEHIND_LEAD = 0.24;
const FRONT_LEAD = 0.1;
// Оператор не перебегает сквозь героя: обходит его на таком расстоянии.
const OP_PLAYER_CLEAR = 2.0;
// Запас в кадре: взгляд не уводится от героя дальше, чем на половину кадра минус
// половина его силуэта (плечи с лопатой и рост), поэтому герой целиком остаётся в кадре.
const HERO_HALF_W = 0.42;
const HERO_HALF_H = 0.82;
const HERO_FRAME_K = 0.84;
// Плавное время смены стороны (слева/справа от героя), секунд.
const SIDE_SWITCH_T = 2.6;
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
const FRIEND_ZOOM_HOLD = 4.2;
// Новая ступень должна продержаться столько секунд, прежде чем телефон её примет:
// короткие всплески прицела и опасности не дёргают зум
const FRIEND_ZOOM_DELAY = 1.1;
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
const ZOOM_SPRING_K = 110;
const ZOOM_SPRING_C = 21.0;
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

// fk = 0: сзади-справа, fk = 1: впереди-справа под углом frontAngle.
// Между ними друг обходит игрока по дуге сбоку.
function targetSpot(px, pz, yaw, side, fk, frontAngle, out) {
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);
  const rgtX = Math.cos(yaw);
  const rgtZ = -Math.sin(yaw);
  const fr = FRONT_DIST * Math.sin(frontAngle);
  const ff = FRONT_DIST * Math.cos(frontAngle);
  const right = BEHIND_RIGHT * (1 - fk) + fr * fk;
  const fwd = -BEHIND_BACK * (1 - fk) + ff * fk;
  out.x = px + rgtX * right * side + fwdX * fwd;
  out.z = pz + rgtZ * right * side + fwdZ * fwd;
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

// Безопасные дистанции оператора до крокодилов: бодрствующий опаснее спящего
const OP_AWAKE_NEAR = 4.2;
const OP_ASLEEP_NEAR = 2.4;
const OP_TOUCH = 1.5;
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
      if (dh > 7.5) cost += (dh - 7.5) * 0.9;
      if (dh < 3.2) cost += (3.2 - dh) * 1.6;
      // Сильная привязка к прошлой точке: оператор не перебегает с места на место
      // из-за каждого шевеления крокодила, а камера не дёргается
      if (prevX !== null) cost += Math.hypot(cx0 - prevX, cz0 - prevZ) * 0.55;
      cost += Math.hypot(cx0 - curX, cz0 - curZ) * 0.14;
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

    // Поставить друга на место у игрока (старт ролика, возврат в меню)
    snapTo(px, pz, yaw, fk = 0, frontAngle = FRONT_ANGLE, at = null) {
      if (at) {
        // Явная точка: например, место оператора на вступительном перелазе
        this.x = at.x;
        this.z = at.z;
      } else {
        targetSpot(px, pz, yaw, this.side, fk, frontAngle, _spot);
        if (!spotValid(_spot.x, _spot.z)) {
          targetSpot(px, pz, yaw, -this.side, fk, frontAngle, _spot);
          if (spotValid(_spot.x, _spot.z)) this.side = -this.side;
          else {
            // Обе стороны вне арены: прижимаем к арене ту, что за спиной-справа изначально
            targetSpot(px, pz, yaw, this.side, fk, frontAngle, _spot);
            clampToArena(_spot.x, _spot.z, _spot);
          }
        }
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
      this.frontK = fk;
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
        // Точка у забора, куда друг бежит от крокодилов: по радиусу от центра арены
        const rr = Math.hypot(this.x, this.z) || 1;
        const exitR = FRIEND_BOUND - 0.35;
        this._deathExit = { x: (this.x / rr) * exitR, z: (this.z / rr) * exitR };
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
          this.yaw = Math.atan2(-toX, -toZ);
        } else if (this._deathPhase === 'flee') {
          // Бежит к ближайшему забору; если крокодил подобрался, замирает и оборачивается
          this.yaw = Math.atan2(-eX, -eZ);
          if (eD > 0.12) {
            const sp = Math.min(DEATH.runSpeed, eD / Math.max(stepDt, 0.001));
            this.x += (eX / eD) * sp * stepDt;
            this.z += (eZ / eD) * sp * stepDt;
          }
          clampToArena(this.x, this.z, _spot);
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

      // В покое выбегает снимать лицо, при движении и опасности уходит за спину.
      // На паузе и в отчёте остаётся там, где его застали.
      if (!info.frozen) {
        const wantFront = info.front ? 1 : 0;
        const fkRate = wantFront > this.frontK ? 1.6 : 1.9;
        this.frontK += (wantFront - this.frontK) * (1 - Math.exp(-stepDt * fkRate));
        if (Math.abs(this.frontK - wantFront) < 0.004) this.frontK = wantFront;
      }
      const fk = this.frontK;
      // Скриптовое движение: оператор повторяет путь, заданный игрой (перелаз следом за героем,
      // финальное убегание). Тогда позицию, разворот и скорость берём как есть, без поиска точки.
      const follow = info.follow || null;
      // Точка, выбранная игрой (оператор сам выбирает ракурс у спящего крокодила):
      // идёт туда обычным шагом, глядя на героя, без обхода сбоку и отбегания.
      const spotInfo = !follow ? info.spot || null : null;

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
      if (!follow) {
        if (spotInfo) {
          _spot.x = spotInfo.x;
          _spot.z = spotInfo.z;
          if (!spotValid(_spot.x, _spot.z)) clampToArena(_spot.x, _spot.z, _spot);
        } else {
          // В толпе (двое и больше рядом с героем) не выбегаем вперёд снимать лицо
          const fkUse = crowdNear >= 2 ? 0 : fk;
          if (this.sideCooldown > 0) this.sideCooldown = Math.max(0, this.sideCooldown - stepDt);
          // Сторона меняется плавно: оператор обходит героя по дуге, а не прыгает сквозь него
          const sideStep = stepDt / SIDE_SWITCH_T;
          this.sideK += clamp(this.side - this.sideK, -sideStep, sideStep);
          targetSpot(p.x, p.z, p.yaw, this.sideK, fkUse, frontAngle, _spot);
          if (!spotValid(_spot.x, _spot.z)) {
            // На этой стороне места нет (забор или бассейн): разворачиваемся на другую
            if (this.sideCooldown <= 0) {
              targetSpot(p.x, p.z, p.yaw, -this.side, fkUse, frontAngle, _spotTry);
              if (spotValid(_spotTry.x, _spotTry.z)) {
                this.side = -this.side;
                this.sideCooldown = 1.6;
              }
            }
            targetSpot(p.x, p.z, p.yaw, this.sideK, fkUse, frontAngle, _spot);
            if (!spotValid(_spot.x, _spot.z)) clampToArena(_spot.x, _spot.z, _spot);
          }
          if (dangers) {
            const bx = _spot.x;
            const bz = _spot.z;
            pickSafeSpot(bx, bz, p.x, p.z, dangers, this.x, this.z, this.prevSafeX, this.prevSafeZ, crowdNear, _spot);
            if (Math.hypot(_spot.x - bx, _spot.z - bz) > 1.0) evading = true;
            this.prevSafeX = _spot.x;
            this.prevSafeZ = _spot.z;
            for (let i = 0; i < dangers.length; i++) {
              const d = dangers[i];
              const need = d.asleep ? OP_ASLEEP_NEAR : OP_AWAKE_NEAR;
              if (Math.hypot(this.x - d.x, this.z - d.z) < need + 0.4) evading = true;
              if (Math.hypot(_spot.x - d.x, _spot.z - d.z) < need + 0.2) evading = true;
            }
          } else {
            this.prevSafeX = null;
            this.prevSafeZ = null;
          }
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
        const dx = _spot.x - this.x;
        const dz = _spot.z - this.z;
        const dist = Math.hypot(dx, dz);
        const maxSpeed = evading ? 6.2 : dist > 7.0 ? 6.4 : 4.0;
        const want = clamp(dist * (evading ? 3.0 : 2.2), 0, maxSpeed);
        let dvx = 0;
        let dvz = 0;
        if (dist > 0.04 && want > 0.05) {
          dvx = (dx / dist) * want;
          dvz = (dz / dist) * want;
        }
        // Отталкивание от крокодилов: даже по пути к цели оператор обходит их стороной
        if (dangers) {
          let pushed = 0;
          for (let i = 0; i < dangers.length; i++) {
            const d = dangers[i];
            const need = (d.asleep ? 2.1 : 3.1) + (crowdNear >= 2 && !d.asleep ? 0.5 : 0);
            const ox = this.x - d.x;
            const oz = this.z - d.z;
            const pd = Math.hypot(ox, oz) || 0.01;
            if (pd < need) {
              const push = ((need - pd) / need) * (evading ? 5.4 : 3.6);
              dvx += (ox / pd) * push;
              dvz += (oz / pd) * push;
              pushed = Math.max(pushed, push);
            }
          }
          if (pushed > 0.5) evading = true;
        }
        // Герой: оператор обходит его стороной, а не перебегает сквозь
        {
          const ox = this.x - p.x;
          const oz = this.z - p.z;
          const pd = Math.hypot(ox, oz) || 0.01;
          const soft = OP_PLAYER_CLEAR + 0.55;
          if (pd < soft) {
            const push = ((soft - pd) / soft) * 4.6;
            dvx += (ox / pd) * push;
            dvz += (oz / pd) * push;
          }
        }
        const dmag = Math.hypot(dvx, dvz);
        if (dmag > maxSpeed) {
          dvx *= maxSpeed / dmag;
          dvz *= maxSpeed / dmag;
        }
        const accel = 1 - Math.exp(-moveDt * 4.6);
        this.vx += (dvx - this.vx) * accel;
        this.vz += (dvz - this.vz) * accel;
        if (Math.abs(this.vx) < 0.01) this.vx = 0;
        if (Math.abs(this.vz) < 0.01) this.vz = 0;
        this.x += this.vx * moveDt;
        this.z += this.vz * moveDt;
        clampToArena(this.x, this.z, _spot);
        this.x = _spot.x;
        this.z = _spot.z;
        // Жёсткий зазор от героя: сквозь него оператор не проходит даже на рывке
        {
          const ox = this.x - p.x;
          const oz = this.z - p.z;
          const pd = Math.hypot(ox, oz);
          if (pd < OP_PLAYER_CLEAR) {
            const k = OP_PLAYER_CLEAR / (pd || 0.001);
            this.x = p.x + ox * k;
            this.z = p.z + oz * k;
            clampToArena(this.x, this.z, _spot);
            this.x = _spot.x;
            this.z = _spot.z;
          }
        }
      } else {
        this.vx = 0;
        this.vz = 0;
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
      this.yaw += wrapAngle(wantYaw - this.yaw) * (1 - Math.exp(-stepDt * (follow ? 14 : 9)));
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
        (p.crouch || 0) * 0.12 + Math.sin(time * 1.3) * 0.03 * (1 - this.moveK) + this.moveK * 0.04,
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
      const cr = clamp(p.crouch || 0, 0, 1);
      const lift = p.lift || 0;
      // На вступлении (разбег, перелаз и забег в вольер) камера смотрит прямо на героя:
      // в узком кадре 9:16 даже небольшой запас вперёд по взгляду уводит его к краю.
      const climbing = !follow && (info.mode === 'climb' || (typeof p.climb === 'number' ? p.climb >= 0 : lift > 0.02));
      // Селфи: в покое оператор время от времени вытягивает палку подальше и берёт в кадр себя
      const selfieWant = !follow && info.selfie ? 1 : 0;
      if (!info.frozen) {
        this.selfieK += (selfieWant - this.selfieK) * (1 - Math.exp(-stepDt * 2.6));
        if (Math.abs(this.selfieK - selfieWant) < 0.003) this.selfieK = selfieWant;
      }
      const selfie = this.selfieK;
      // Цель-крокодил: на бросок и замах камера наводится резко и подъезжает ближе
      const aim = !follow ? info.aim || null : null;
      const aimK = aim ? clamp(aim.k || 0, 0, 1) : 0;
      const dangerNear = !follow && info.danger && !info.front ? 1 : 0;
      this.aimK += (aimK - this.aimK) * (1 - Math.exp(-stepDt * 4.2));
      this.fearK += (dangerNear - this.fearK) * (1 - Math.exp(-stepDt * 3.2));
      const ak = clamp(this.aimK, 0, 1);
      const fear = clamp(this.fearK, 0, 1);
      // Съёмка без внезапных ошибок: камера не теряет фокус, не перепановывает и не ныряет.
      // В спокойной сцене она лишь мягко покачивается в руках оператора.
      const canCalm =
        !follow && !spotInfo && !info.frozen && !info.dead && !climbing &&
        info.mode === 'playing' && selfie < 0.05 && ak < 0.3 && aimK < 0.3 && !dangerNear && fear < 0.4;
      const calmWant = canCalm ? 1 : 0;
      this.orbitK += (calmWant - this.orbitK) * (1 - Math.exp(-stepDt * 0.8));
      const orbit = clamp(this.orbitK, 0, 1);
      const swayX = Math.sin(time * 0.23) * 0.03 * orbit;
      const swayZ = (Math.sin(time * 0.31 + 0.8) * 0.02 - 0.02) * orbit;
      // Дыхание зумом убрано: ступени зума на телефоне стоят на месте, пока оператор сам не переключит

      // Когда герой лезет наверх, оператор чуть поднимает телефон, чтобы видеть его поверх жерди
      const bounce = Math.abs(Math.sin(this.phase)) * 0.012 * this.moveK;
      camera.position.set(
        CAM_HOME.x + selfie * 0.12 + Math.sin(time * 0.9) * 0.004 + swayX,
        CAM_HOME.y + clamp(lift * 0.26, 0, 0.45) + selfie * 0.24 + bounce + Math.sin(time * 1.4) * 0.002,
        CAM_HOME.z - selfie * 0.66 + swayZ,
      );
      const lead = info.dead
        ? 0.3
        : follow && typeof follow.lead === 'number'
          ? follow.lead
          : climbing ? 0.02 : BEHIND_LEAD + (FRONT_LEAD - BEHIND_LEAD) * fk;
      // Камера стабильнее: лёгкий дрейф в покое, дрожь усиливается только у пасти
      const shake = 0.18 + ak * 0.45 + fear * 0.4;
      let lookX = p.x + fwdX * lead
        + Math.sin(time * 1.1) * 0.007 + Math.sin(time * 2.7 + 1.3) * 0.003 * (0.4 + ak)
        + Math.sin(time * 7.1) * 0.004 * shake + Math.sin(time * 12.7 + 1.3) * 0.0018 * shake
        + Math.sin(time * 23.3 + 0.4) * 0.003 * ak
        + clamp(this.vx, -6, 6) * 0.004;
      let lookY = 1.06 - cr * 0.38 + lift * 1.02
        + Math.sin(time * 1.3 + 0.7) * 0.006 + Math.sin(time * 8.3 + 0.7) * 0.004 * shake + Math.sin(time * 15.1) * 0.0015 * shake;
      let lookZ = p.z + fwdZ * lead
        + Math.sin(time * 1.4 + 2.1) * 0.007 + Math.sin(time * 2.9 + 2.1) * 0.003 * (0.4 + ak)
        + Math.sin(time * 6.1 + 2.1) * 0.004 * shake + Math.sin(time * 24.7 + 1.9) * 0.003 * ak
        + clamp(this.vz, -6, 6) * 0.004;
      if (aim && ak > 0.01) {
        // Наводится на крокодила, но не больше чем наполовину: герой остаётся в кадре
        const aimMix = ak * 0.6;
        lookX = mix(lookX, aim.x + Math.sin(time * 21.1) * 0.018 * ak, aimMix);
        lookY = mix(lookY, aim.y + Math.sin(time * 18.3 + 0.6) * 0.012 * ak, aimMix);
        lookZ = mix(lookZ, aim.z + Math.sin(time * 19.7 + 1.2) * 0.018 * ak, aimMix);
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
      const anchorY = 1.06 - cr * 0.38 + lift * 1.02;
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
        const followK = 1 - Math.exp(-stepDt * (4.8 + ak * 1.2 + selfie * 0.8));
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
      // Наклон мягкий, сглаженный: без дрожи от каждого шага
      const wantRoll =
        Math.sin(time * 1.1) * 0.004 * (1 + ak) +
        Math.sin(this.phase) * 0.007 * this.moveK +
        clamp(speed / 8, 0, 1) * 0.004 +
        Math.sin(time * 13.1) * 0.002 * ak +
        selfie * Math.sin(time * 1.6) * 0.014;
      this.camRoll += (wantRoll - this.camRoll) * (1 - Math.exp(-stepDt * 3.0));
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
      } else if (aim && ak > 0.8) {
        wantIdx = 2;
      } else if (selfie > 0.5 || fear > 0.75) {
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
      if (refocusHit) this.refocusK = 1;
      else {
        this.refocusK *= Math.exp(-stepDt * 2.8);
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
  const steel = mat(0x8a9099, { metalness: 0.55, roughness: 0.42 });
  const wood = mat(0xa9743f);
  const poopMat = mat(0x6b4a2b);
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

  // Лопата героя: та же широкая сапёрная, что и у игрока от первого лица.
  // Отдельный узел в корпусе: начало координат на середине черенка, штык смотрит в +Y,
  // лицо штыка в +Z, D-рукоять на y = -1.04. Так её видно целиком и хватка не пляшет.
  const SHOVEL_K = 0.55;
  const shovel = new THREE.Group();
  shovel.name = 'avatarShovel';
  shovel.scale.setScalar(SHOVEL_K);
  // Черенок, тёмная обмотка и D-рукоять внизу
  shovel.add(box(0.055, 1.5, 0.055, wood, 0, -0.08, 0));
  shovel.add(box(0.078, 0.3, 0.078, dark, 0, -0.2, 0));
  shovel.add(box(0.2, 0.055, 0.065, dark, 0, -0.94, 0));
  shovel.add(box(0.06, 0.16, 0.06, dark, -0.075, -0.86, 0));
  shovel.add(box(0.06, 0.16, 0.06, dark, 0.075, -0.86, 0));
  // Стакан и широкие плечики
  shovel.add(box(0.09, 0.24, 0.09, dark, 0, 0.74, 0));
  shovel.add(box(0.72, 0.07, 0.095, steel, 0, 0.89, 0));
  // Широкий штык с закруглённым носком: плоская стальная пластина
  const avBlade = new THREE.Shape();
  avBlade.moveTo(-0.25, 0);
  avBlade.lineTo(0.25, 0);
  avBlade.quadraticCurveTo(0.3, 0.06, 0.31, 0.18);
  avBlade.quadraticCurveTo(0.33, 0.42, 0.21, 0.58);
  avBlade.quadraticCurveTo(0.11, 0.7, 0, 0.78);
  avBlade.quadraticCurveTo(-0.11, 0.7, -0.21, 0.58);
  avBlade.quadraticCurveTo(-0.33, 0.42, -0.31, 0.18);
  avBlade.quadraticCurveTo(-0.3, 0.06, -0.25, 0);
  const avBladeGeo = new THREE.ExtrudeGeometry(avBlade, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.008,
    bevelSegments: 1,
    curveSegments: 8,
  });
  avBladeGeo.translate(0, 0.9, -0.015);
  const avBladeRimGeo = avBladeGeo.clone();
  avBladeRimGeo.translate(0, -1.29, 0);
  avBladeRimGeo.scale(1.05, 1.03, 0.8);
  avBladeRimGeo.translate(0, 1.29, -0.005);
  // Тёмный штык, светлая кромка и заклёпки спереди
  shovel.add(new THREE.Mesh(avBladeGeo, steel));
  shovel.add(new THREE.Mesh(avBladeRimGeo, mat(0xd4d9e0, { metalness: 0.5, roughness: 0.32 })));
  shovel.add(box(0.05, 0.28, 0.03, dark, 0, 1.04, 0.03));
  for (const side of [-1, 1]) {
    shovel.add(box(0.04, 0.04, 0.03, dark, side * 0.2, 0.99, 0.035));
    shovel.add(box(0.035, 0.035, 0.03, dark, side * 0.25, 1.14, 0.035));
  }
  // Груз на штыке: песок или говно лежат на лице штыка
  const sandMatHeaped = mat(0xf6d58f, { emissive: 0x3a2a0c, emissiveIntensity: 0.35 });
  const sandMatTop = mat(0xfff0bd, { emissive: 0x45320f, emissiveIntensity: 0.35 });
  const poopMatGloss = mat(0x7d4a1f, { emissive: 0x2a1608, emissiveIntensity: 0.4 });
  const loadSand = new THREE.Group();
  loadSand.add(box(0.68, 0.24, 0.24, sandMatHeaped, 0, 1.12, 0.16));
  loadSand.add(box(0.54, 0.22, 0.24, sandMatTop, -0.07, 1.28, 0.16));
  loadSand.add(box(0.42, 0.2, 0.22, sandMatTop, 0.1, 1.36, 0.155));
  loadSand.add(box(0.28, 0.18, 0.2, sandMatTop, 0.01, 1.5, 0.15));
  loadSand.add(box(0.16, 0.14, 0.16, sandMatTop, -0.05, 1.62, 0.14));
  const loadPoop = new THREE.Group();
  loadPoop.add(box(0.6, 0.24, 0.24, poopMatGloss, 0, 1.11, 0.16));
  loadPoop.add(box(0.46, 0.22, 0.24, poopMat, -0.04, 1.27, 0.16));
  loadPoop.add(box(0.34, 0.2, 0.22, poopMat, 0.04, 1.4, 0.155));
  loadPoop.add(box(0.22, 0.18, 0.2, poopMat, 0.0, 1.54, 0.15));
  loadPoop.add(box(0.14, 0.14, 0.16, poopMatGloss, 0.0, 1.66, 0.14));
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
  shovel.add(loadSand, loadPoop);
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
