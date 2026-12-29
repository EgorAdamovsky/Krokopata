import * as THREE from 'three';
import { ARENA, SHOVEL, SAND, clamp, wrapAngle } from './config.js';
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
export const QTE_DODGE_T = 0.56;
// Отлёт от укуса «как мячик»: толчок, затем серия затухающих подскоков по песку.
// Горизонтальная скорость гасится сопротивлением только в воздухе, вертикальная -
// гравитацией и упругим отскоком (rest). KNOCK_HOPS - моменты касаний песка,
// KNOCK_AIR - сколько герой скачет до последнего приземления, HIT_T - полное время
// отлёта с подъёмом на ноги (HIT_LAND_AT - доля HIT_T до последнего приземления).
export const KNOCK = {
  v0: 19.0,         // горизонтальный толчок: злой разгон спиной вперёд, а не вверх
  decel: 2.4,
  g: 26,
  vy0: 5.0,         // ниже и площе: импульс уходит назад, а не в небо
  rest: 0.55,
  minVy: 0.95,
  recover: 1.05,    // после приземления герой реально встаёт на ноги (см. getUpApply)
  bounce: 0.62,
};
export const KNOCK_HOPS = [];
{
  let vy = KNOCK.vy0;
  let t = 0;
  while (vy > KNOCK.minVy && KNOCK_HOPS.length < 6) {
    const air = (2 * vy) / KNOCK.g;
    KNOCK_HOPS.push({ t0: t, t1: t + air, vy, apex: (vy * vy) / (2 * KNOCK.g) });
    t += air;
    vy *= KNOCK.rest;
  }
  KNOCK.air = t;
  KNOCK.end = t + KNOCK.recover;
}
export const KNOCK_AIR = KNOCK.air;
export const HIT_T = KNOCK.end;
export const HIT_LAND_AT = KNOCK_AIR / HIT_T;
export const KNOCK_V = KNOCK.v0;
export const KNOCK_DECEL = KNOCK.decel;

/** Состояние полёта-мячика в момент t (игровое время от укуса). */
export function knockAt(t) {
  const air = KNOCK.air;
  if (t < 0) {
    return { air: true, finished: false, y: 0, vy: KNOCK.vy0, hop: 0, sinceLand: 0, progress: 0, airProgress: 0, rec: 0 };
  }
  if (t >= air) {
    return {
      air: false,
      finished: t >= KNOCK.end,
      y: 0,
      vy: 0,
      hop: KNOCK_HOPS.length,
      sinceLand: t - air,
      progress: clamp(t / KNOCK.end, 0, 1),
      airProgress: 1,
      rec: clamp((t - air) / KNOCK.recover, 0, 1),
    };
  }
  let i = 0;
  while (i < KNOCK_HOPS.length - 1 && t >= KNOCK_HOPS[i].t1) i += 1;
  const h = KNOCK_HOPS[i];
  const lt = t - h.t0;
  const vy = h.vy - KNOCK.g * lt;
  const y = Math.max(0, h.vy * lt - 0.5 * KNOCK.g * lt * lt);
  return {
    air: true,
    finished: false,
    y,
    vy,
    hop: i,
    sinceLand: 0,
    progress: clamp(t / KNOCK.end, 0, 1),
    airProgress: clamp(t / air, 0, 1),
    rec: 0,
  };
}

// Рэгдолл героя: честный пинок от крокодила и тряпичный полёт. Точки-суставы живут в
// мировых координатах, скорости хранятся в м/с, связи постоянной длины решаются
// PBD-итерациями; есть гравитация, песок с трением и отскоком. Горизонтальный центр
// масс каждый кадр подтягивается к игровой траектории героя (p.x/p.z, там уже учтены
// борта бассейна и забор вольера), поэтому камера, крокодилы и таймеры игры не
// разъезжаются с моделью, а вертикаль, кувырки и дрыганье конечностей считает физика.
const RAG = {
  g: KNOCK.g,       // та же гравитация, что у игровой траектории полёта
  rest: 0.26,       // упругость песка при ударе телом
  bounceMin: 0.55,  // порог скорости удара, ниже которого тело просто ложится
  fricK: 8.0,       // трение о песок (1/с): гасит скольжение и кувырки
  iters: 8,         // итераций связей за подшаг
  sub: 1 / 80,      // максимальный шаг подшага, с
  flailHit: 11.5,   // рывки конечностей в полёте после укуса, м/с2
  flailDeath: 15,   // то же при смертельном укусе: дрыгается сильнее
  getUp: 0.44,      // запасной плавный переход из рэгдолла в стойку, если подъём не успел
  settle: 0.16,     // сколько тело ещё досыпает на песке после последнего приземления, с
  preRoll: 0.05,    // предролл в момент укуса: стоп-кадр уже показывает реакцию тела
};
// Подъём на ноги после несмертельного укуса: с момента последнего приземления тело
// ещё RAG.settle секунд досыпает в рэгдолле, затем замороженная поза по ключевым
// кадрам переходит в упор на четвереньках, глубокий присед, вставание и стойку.
const GETUP_T0 = KNOCK_AIR + RAG.settle;
const GETUP_DUR = Math.max(0.4, KNOCK.end - GETUP_T0);
// Стойка скелета в локальных координатах модели (лицо в -Z, рост 1.8 м):
// [x, y, z, масса, радиус столкновения с песком]
const RAG_REST = [
  [0, 0.82, 0, 1.4, 0.155],      // 0 таз
  [0, 1.29, 0, 1.7, 0.185],      // 1 грудь
  [0, 1.58, 0, 0.9, 0.155],      // 2 голова
  [-0.255, 1.32, 0, 0.5, 0.075], // 3 левое плечо
  [-0.255, 1.06, 0, 0.4, 0.065], // 4 левый локоть
  [-0.255, 0.82, 0, 0.35, 0.07], // 5 левая кисть
  [0.255, 1.32, 0, 0.5, 0.075],  // 6 правое плечо
  [0.255, 1.06, 0, 0.4, 0.065],  // 7 правый локоть
  [0.255, 0.82, 0, 0.35, 0.07],  // 8 правая кисть
  [-0.11, 0.82, 0, 0.9, 0.10],   // 9 левый тазобедренный
  [-0.11, 0.44, 0, 0.55, 0.075], // 10 левое колено
  [-0.11, 0.10, 0, 0.45, 0.10],  // 11 левая стопа
  [0.11, 0.82, 0, 0.9, 0.10],    // 12 правый тазобедренный
  [0.11, 0.44, 0, 0.55, 0.075],  // 13 правое колено
  [0.11, 0.10, 0, 0.45, 0.10],   // 14 правая стопа
];
// Связи: [a, b, длина, жёсткость, мин?, макс?]. Последние четыре - ограничители
// сгиба суставов (расстояние плечо-кисть и бедро-стопа), чтобы локти и колени не
// выгибались в струну и не складывались пополам.
const RAG_LINKS = [
  [0, 1, 0.47, 1],
  [0, 3, 0.5613, 1],
  [0, 6, 0.5613, 1],
  [0, 9, 0.11, 1],
  [0, 12, 0.11, 1],
  [1, 3, 0.2568, 1],
  [1, 6, 0.2568, 1],
  [3, 6, 0.51, 1],
  [1, 2, 0.29, 1],
  [3, 2, 0.3642, 0.85],
  [6, 2, 0.3642, 0.85],
  [9, 12, 0.22, 1],
  [3, 4, 0.26, 1],
  [4, 5, 0.24, 1],
  [6, 7, 0.26, 1],
  [7, 8, 0.24, 1],
  [9, 10, 0.38, 1],
  [10, 11, 0.34, 1],
  [12, 13, 0.38, 1],
  [13, 14, 0.34, 1],
  [3, 5, 0, 1, 0.15, 0.492],
  [6, 8, 0, 1, 0.15, 0.492],
  [9, 11, 0, 1, 0.2, 0.712],
  [12, 14, 0, 1, 0.2, 0.712],
];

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
//  МОДЕЛЬ ТИКТОКЕРА (видна только в кадре друга)
// ============================================================

// Селфи-позы героя. Каждая - функция от (look, sway): look 0..1 плавно меняется
// во времени, sway - лёгкое покачивание. Поля:
// u - наклон корпуса [x,y,z], h - голова [x,y,z],
// ls/le - левое плечо [x,y,z] и локоть, rs/re - правое плечо и локоть,
// ll/lr - ноги [бедро x, бедро z, колено x],
// keepR - правую руку не трогать (держит лопату), shovel - показывать лопату,
// lookK - сила взгляда в камеру (1 - смотрит прямо в объектив).
const AV_SELFIE_POSES = 16;
const SELFIE_POSES = [
  // 0. Сикс-севен: вес на одну ногу, руки-весы на разной высоте
  (look, sway) => ({
    u: [-0.06 + 0.07 * look, -0.28, 0.2 + sway],
    h: [0.08, 0.22, -0.14 - sway * 0.6],
    ls: [-1.05 + 0.12 * look, 0.1, -0.75], le: 1.35,
    rs: [-0.55 - 0.12 * look, -0.15, 0.5], re: 1.1,
    ll: [0.1, 0, 0], lr: [-0.06, 0.18, -0.62],
  }),
  // 1. Голова в пасть: наклон вперёд, руки за спиной
  (look, sway) => ({
    u: [-0.92, 0, sway * 0.35],
    h: [-0.28, 0, 0.06],
    ls: [0.85, 0.1, -0.32], le: 0.25,
    rs: [0.8, -0.1, 0.34], re: 0.25,
    ll: [0.22, 0, -0.34], lr: [0.16, 0, -0.3],
    lookK: 0.8,
  }),
  // 2. Мир: обе руки подняты знаком V, лёгкий крен (в селфи-режиме лопаты в руках нет)
  (look, sway) => ({
    u: [-0.04, 0.14, -0.12 + sway * 0.6],
    h: [-0.04, -0.12, 0.12 + sway * 0.5],
    ls: [-2.3, 0.25, -0.62], le: 1.2,
    rs: [-2.3, -0.25, 0.62], re: 1.2,
    ll: [0, -0.08, 0], lr: [0, 0.08, 0],
  }),
  // 3. Обнимашки: щекой к морде, обе руки обнимают
  (look, sway) => ({
    u: [-0.3 + 0.04 * look, 0.12, 0.14 + sway * 0.5],
    h: [0.12, 0.3, -0.2 - sway * 0.3],
    ls: [-1.15, 0.2, -0.42], le: 1.35,
    rs: [-1.15, -0.2, 0.42], re: 1.35,
    ll: [-0.08, 0, 0], lr: [0.14, 0, -0.28],
    lookK: 0.55,
  }),
  // 4. Двойной бицепс: грудь колесом, локти вверх, ноги пошире
  (look, sway) => ({
    u: [0.16 + 0.03 * look, 0, sway * 0.35],
    h: [-0.08, 0, 0],
    ls: [-2.05, 0.3, -0.95], le: 2.05,
    rs: [-2.05, -0.3, 0.95], re: 2.05,
    ll: [0, -0.14, 0], lr: [0, 0.14, 0],
  }),
  // 5. Сладкий сон: ладошки под щёку, голова набок, нога в отставку
  (look, sway) => ({
    u: [0.08 + 0.03 * look, -0.06, 0.12 + sway * 0.4],
    h: [0.18, 0.1, 0.42 + sway * 0.3],
    ls: [-1.22, -0.3, 0.42], le: 1.95,
    rs: [-1.22, 0.3, -0.42], re: 1.95,
    ll: [0.06, 0, 0], lr: [-0.1, 0.16, -0.4],
    lookK: 0.65,
  }),
  // 6. Пистолетики: оба указательных ствола в объектив, корпус чуть назад
  (look, sway) => ({
    u: [0.06, 0.1, -0.06 + sway * 0.4],
    h: [-0.02, 0.06, 0.05],
    ls: [-1.5 + 0.04 * look, 0.18, -0.16], le: 0.22,
    rs: [-1.5 - 0.04 * look, -0.18, 0.16], re: 0.22,
    ll: [0.08, 0, 0], lr: [-0.12, 0.12, -0.28],
  }),
  // 7. Сердечко: руки домиком над головой, одна нога поджата
  (look, sway) => ({
    u: [-0.05 + 0.02 * look, 0, sway * 0.3],
    h: [0.05, 0, -sway * 0.4],
    ls: [-2.7, 0.22, 0.62], le: 0.95,
    rs: [-2.7, -0.22, -0.62], re: 0.95,
    ll: [0.06, 0, 0], lr: [-0.06, 0.16, -0.5],
  }),
  // 8. Козырёк: правая рука у кепки, левая на поясе, спина прямая
  (look, sway) => ({
    u: [-0.07, 0.05, sway * 0.25],
    h: [0.04, 0.04, 0.04],
    ls: [0.18, 0.35, -0.78], le: 1.72,
    rs: [-1.7, -0.35, 1.02], re: 2.45,
    ll: [0.06, -0.04, 0], lr: [0, 0.08, 0],
  }),
  // 9. Супермен: руки в боки, грудь вперёд, ноги на ширине плеч
  (look, sway) => ({
    u: [0.14 + 0.02 * look, 0, sway * 0.3],
    h: [-0.06, 0, 0],
    ls: [0.16, 0.42, -0.86], le: 1.9,
    rs: [0.16, -0.42, 0.86], re: 1.9,
    ll: [0, -0.18, 0], lr: [0, 0.18, 0],
  }),
  // 10. Звезда: руки и ноги в стороны, как звезда на песке
  (look, sway) => ({
    u: [0.04, 0, sway * 0.3],
    h: [-0.04, 0, -sway * 0.3],
    ls: [0, 0.15, -1.58], le: 0.12,
    rs: [0, -0.15, 1.58], re: 0.12,
    ll: [0, -0.44, 0], lr: [0, 0.44, 0],
  }),
  // 11. Рок-звезда: козырные рожки вверх, корпус назад, нога вперёд
  (look, sway) => ({
    u: [-0.14 + 0.03 * look, 0.08, -0.08 + sway * 0.55],
    h: [0.12, 0.05, 0.08],
    ls: [-2.5, 0.2, -0.62], le: 1.6,
    rs: [-2.0, -0.2, 0.82], re: 1.85,
    ll: [0.12, 0, 0], lr: [-0.12, 0.16, -0.36],
  }),
  // 12. Лапки-царапки: наклон к камере, руки-когти у лица
  (look, sway) => ({
    u: [-0.28 + 0.03 * look, 0, 0.06 + sway * 0.35],
    h: [0.2, 0, -0.12 - sway * 0.4],
    ls: [-1.85, 0.36, -0.2], le: 2.15,
    rs: [-1.85, -0.36, 0.2], re: 2.15,
    ll: [0.2, -0.04, -0.42], lr: [0.12, 0.04, -0.36],
    lookK: 0.85,
  }),
  // 13. Йога: поза дерева, ладони вместе над головой
  (look, sway) => ({
    u: [-0.03, 0, sway * 0.35],
    h: [-0.04, 0, 0.06],
    ls: [-2.75, 0.2, 0.42], le: 0.85,
    rs: [-2.75, -0.2, -0.42], re: 0.85,
    ll: [0, 0, 0], lr: [-0.42, 0.46, -1.45],
  }),
  // 14. Поклон: глубокий наклон вперёд, левая рука отведена назад, правая у пояса
  (look, sway) => ({
    u: [-1.02, 0.1, sway * 0.25],
    h: [0.3, 0, 0.04],
    ls: [1.05, 0.3, -0.55], le: 0.3,
    rs: [-1.1, -0.5, 0.2], re: 1.5,
    ll: [0.1, 0, 0], lr: [0.28, 0, -0.55],
    lookK: 0.9,
  }),
  // 15. Самолётик: руки-крылья в стороны, корпус и голова с креном набок
  (look, sway) => ({
    u: [-0.04, 0, -0.3 + sway * 0.3],
    h: [0.04, 0.18, 0.3],
    ls: [0, 0.1, -1.55], le: 0.15,
    rs: [0, -0.1, 1.55], re: 0.15,
    ll: [0.05, -0.1, 0], lr: [0.3, 0.25, -0.3],
  }),
];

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

  let moveK = 0;
  let carryCurA = 0;
  let armLZ = -0.1;
  let armLE = 0.45;
  let tiltZ = 0;
  let deathSide = 1;
  let climbCur = 0;
  let idleCur = 0;
  let clutchCur = 0;
  // Боевая стойка «лопата наготове» и победный подъём лопаты (только для трейлера)
  let readyCur = 0;
  let cheerCur = 0;
  // Селфи-режим: плавный вход в позу у спящего крокодила
  let selfieCur = 0;
  // Поза левой руки «схватился за живот»: перебивает хват за черенок во время укуса
  const _bellyS = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.95, 0, 0.68, 'XYZ'));
  const _bellyE = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.7, 0, 0, 'XYZ'));

  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  // Позы лопаты в координатах корпуса: верх в +Y, лицо героя в -Z, право в +X.
  // Каждая поза задана точкой правого хвата (G — центр правой ладони на D-рукояти),
  // направлением черенка к штыку (D) и нормалью лица штыка (N). Так лопата ставится
  // точно в кисти: обе руки в пределах досягаемости, черенок и штык не проходят через
  // голову и грудь, а левая кисть держится за черенок в 0.1265 м выше правой.
  const AV_GRIP = new THREE.Vector3(0, -1.03, 0);
  const AV_GRIP_L = new THREE.Vector3(0, -0.80, 0);
  const avPoseG = (gx, gy, gz, dx, dy, dz, nx, ny, nz) => {
    const d = new THREE.Vector3(dx, dy, dz).normalize();
    const pos = new THREE.Vector3(gx, gy, gz).addScaledVector(d, -AV_GRIP.y * SHOVEL_K);
    const z = new THREE.Vector3(nx, ny, nz);
    z.addScaledVector(d, -z.dot(d)).normalize();
    const x = new THREE.Vector3().crossVectors(d, z);
    return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, d, z)) };
  };
  const AV = {
    // Покой: лопата перед собой справа, штык торчит вверх перед правым плечом
    rest: avPoseG(0.11, 0.11, -0.32, -0.06, 0.95, -0.22, 0.15, 0.3, -0.94),
    // Груз на штыке: тяжёлая лопата наискось — черенок уходит вверх-влево-вперёд, штык с песком
    // или говном висит перед героем лицом к оператору, а не стоит палкой вертикально.
    // Корпус и ноги при этом проседают и отводят вес назад (см. carryK ниже)
    carry: avPoseG(0.06, 0.10, -0.27, -0.42, 0.64, -0.64, 0.55, 0.60, 0.57),
    // Замах: черенок через правое плечо вверх-назад, штык над плечом
    windup: avPoseG(0.15, 0.18, -0.33, 0.34, 0.86, 0.38, 1, 0.2, -0.2),
    // Верх дуги: замах по диагонали, штык над головой, лицо штыка ещё смотрит на оператора
    over: avPoseG(-0.05, 0.05, -0.18, -0.24, 0.86, -0.45, 0.94, 0.10, -0.32),
    // Контакт: удар-пощёчина. Черенок идёт вперёд и чуть вниз, штык проносится слева
    // направо-вниз-вперёд, а лицо штыка (нормаль) смотрит влево-вниз-вперёд, по ходу
    // штыка: сталь бьёт по морде всей плоскостью, а не ребром. Оператор сзади-справа
    // видит развёрнутую плоскость (camDot 0.65-0.73) и штык у морды в кадре 9:16
    strike: avPoseG(-0.05, 0.00, -0.16, -0.02, 0.53, -0.85, -0.80, -0.52, -0.30),
    // Проводка: плоскость остаётся развёрнутой по ходу штыка и не проворачивается ребром
    follow: avPoseG(-0.05, 0.01, -0.20, -0.06, 0.44, -0.89, -0.73, -0.63, -0.26),
    // Копание: обе руки на черенке, замах штыком вверх и тычок в песок
    digUp: avPoseG(0.07, 0.26, -0.32, 0.0, 0.62, -0.78, 0.2, 0.8, 0.55),
    digDown: avPoseG(0.05, 0.32, -0.26, 0.0, -0.60, -0.80, 0.2, 0.7, 0.65),
    // Перелаз: лопата поднята в правой руке над плечом, штык выше головы и не цепляет забор
    climb: avPoseG(0.15, 0.34, -0.33, 0.02, 0.95, -0.25, 0.2, 0.2, -0.95),
    // Бросок груза: дуга целиком в кадре оператора. Замах: штык с грузом поднят над правым
    // плечом лицом к камере. Хлёст: штык проносится вперёд перед героем, лицо остаётся
    // видно. Проводка: штык опускается вниз-вперёд перед героем, без разворота спиной
    throwWind: avPoseG(0.12, 0.12, -0.29, 0.05, 0.96, 0.12, 0.85, 0.15, -0.50),
    throwFling: avPoseG(0.08, 0.28, -0.30, -0.45, 0.25, -0.85, 0.55, 0.40, -0.70),
    throwSnap: avPoseG(0.12, 0.22, -0.30, -0.20, -0.45, -0.87, 0.85, 0.25, -0.32),
    throwFollow: avPoseG(0.08, 0.14, -0.28, -0.25, -0.68, -0.68, 0.80, 0.10, -0.40),
    // Победа: лопата поднята высоко над головой, как кубок
    cheer: avPoseG(0.16, 0.48, -0.28, -0.05, 0.96, -0.27, 0.2, 0.2, -0.95),
    // Уворот вправо: герой уходит в бок и вскидывает лопату поперёк груди, штыком над левым плечом
    dodge: avPoseG(0.06, 0.2, -0.27, -0.42, 0.84, 0.3, 0.45, 0.35, -0.82),
    // Уворот влево: лопата остаётся справа и задирается вверх для противовеса
    dodgeL: avPoseG(0.15, 0.16, -0.28, 0.42, 0.86, 0.12, -0.5, 0.3, -0.8),
  };
  // Боевая стойка и рубящий удар идут по тем же позам: замах, верх дуги, контакт, проводка
  const AV_SW = { windup: AV.windup, over: AV.over, strike: AV.strike, follow: AV.follow };
  const _avGripA = new THREE.Vector3();
  const _avGripB = new THREE.Vector3();
  const _avGripM = new THREE.Vector3();
  const _avAxis = new THREE.Vector3();
  const _avPos = new THREE.Vector3();
  const _avQuat = new THREE.Quaternion();
  const _avHand = new THREE.Vector3();
  const _avHandL = new THREE.Vector3();
  const _avIkS = new THREE.Quaternion();
  const _avIkE = new THREE.Quaternion();
  const _avProcS = new THREE.Quaternion();
  const _avProcE = new THREE.Quaternion();
  const _avIkW = new THREE.Quaternion();
  const _avRootPos = new THREE.Vector3();
  const _avRootQ = new THREE.Quaternion();
  const _avRailAxis = new THREE.Vector3();
  const _avIdQ = new THREE.Quaternion();
  const _avEuler = new THREE.Euler();
  // Центр тяжести модели чуть выше таза: вокруг него крутим героя в полёте от укуса,
  // чтобы при кувырке он не уходил головой в песок
  const _avDeathOff = new THREE.Vector3();

  // Части тела, оторванные крокодилами: каждая становится самостоятельным объектом сцены
  // и по дуге летит в пасть тому, кто укусил, а затем уменьшается и исчезает в челюстях.
  const deathChunks = new Map();
  const AV_PART_NODE = {
    armL: () => armL.shoulder,
    armR: () => armR.shoulder,
    legL: () => legL.hip,
    legR: () => legR.hip,
    head: () => head,
    torso: () => root,
  };
  const _chunkP = new THREE.Vector3();
  const _chunkQ = new THREE.Quaternion();
  const _chunkE = new THREE.Euler();
  let chunkSeed = 0;

  const restoreChunks = () => {
    for (const [name, ch] of deathChunks) {
      const node = ch.node;
      if (ch.parent) {
        ch.parent.add(node);
        node.position.copy(AV_BASE[name]);
        node.rotation.set(0, 0, name === 'armL' ? -0.1 : 0);
      } else {
        node.position.set(0, 0, 0);
        node.rotation.set(0, 0, 0);
      }
      node.scale.copy(ch.startS);
      node.quaternion.setFromEuler(node.rotation);
      node.visible = true;
    }
    deathChunks.clear();
  };

  const updateChunks = (parts) => {
    const want = new Set();
    for (const part of parts || []) {
      const name = part.name;
      if (!AV_PART_NODE[name]) continue;
      want.add(name);
      let ch = deathChunks.get(name);
      if (!ch) {
        const node = AV_PART_NODE[name]();
        chunkSeed += 1.7;
        if (name === 'torso') {
          ch = { name, node, parent: null, start: node.position.clone(), startQ: node.quaternion.clone(), startS: node.scale.clone(), seed: chunkSeed };
        } else {
          root.updateMatrixWorld(true);
          node.getWorldPosition(_chunkP);
          node.getWorldQuaternion(_chunkQ);
          ch = { name, node, parent: node.parent, start: _chunkP.clone(), startQ: _chunkQ.clone(), startS: node.scale.clone(), seed: chunkSeed };
          scene.attach(node);
        }
        deathChunks.set(name, ch);
      }
      const node = ch.node;
      const age = Math.max(0, part.age || 0);
      const eat = clamp(part.eat || 0, 0, 1);
      if (eat >= 0.999) {
        node.visible = false;
        continue;
      }
      const flyT = clamp(age / 0.24, 0, 1);
      const f = flyT < 0.5 ? 2 * flyT * flyT : 1 - Math.pow(-2 * flyT + 2, 2) / 2;
      const mx = Number.isFinite(part.x) ? part.x : ch.start.x;
      const my = Number.isFinite(part.y) ? part.y : ch.start.y;
      const mz = Number.isFinite(part.z) ? part.z : ch.start.z;
      node.visible = true;
      if (flyT < 1) {
        // Полёт от места отрыва к пасти по дуге с кувырком
        const arc = Math.sin(Math.PI * flyT) * (name === 'torso' ? 0.25 : 0.42);
        node.position.set(
          ch.start.x + (mx - ch.start.x) * f,
          ch.start.y + (my - ch.start.y) * f + arc,
          ch.start.z + (mz - ch.start.z) * f
        );
        _chunkE.set(flyT * 5.2 * (Math.sin(ch.seed * 3.1) >= 0 ? 1 : -1), flyT * 2.4, flyT * 3.1);
        _chunkQ.setFromEuler(_chunkE);
        node.quaternion.copy(ch.startQ).multiply(_chunkQ);
        node.scale.copy(ch.startS).multiplyScalar(1 - 0.1 * eat);
      } else {
        // В пасти: болтается в челюстях и по мере проглатывания уходит в них, тая в размере
        const wob = 1 - eat;
        const s = age * 26 + ch.seed;
        node.position.set(
          mx + Math.sin(s) * 0.09 * wob,
          my + Math.sin(s * 1.3 + 1.1) * 0.07 * wob,
          mz + Math.cos(s * 0.9) * 0.09 * wob
        );
        _chunkE.set(
          Math.sin(s * 1.1) * 0.45 * wob,
          Math.sin(s * 0.8) * 0.4 * wob,
          Math.sin(s * 1.4 + 0.5) * 0.5 * wob + (name === 'torso' ? 0.4 * wob : 0)
        );
        _chunkQ.setFromEuler(_chunkE);
        node.quaternion.copy(ch.startQ).multiply(_chunkQ);
        node.scale.copy(ch.startS).multiplyScalar(Math.max(0.02, 1 - 0.93 * eat));
      }
    }
    // Если игра сбросила части без reset(), вернуть пропавшие на место
    if (deathChunks.size > want.size) {
      for (const [name, ch] of [...deathChunks]) {
        if (want.has(name)) continue;
        const node = ch.node;
        if (ch.parent) {
          ch.parent.add(node);
          node.position.copy(AV_BASE[name]);
          node.rotation.set(0, 0, name === 'armL' ? -0.1 : 0);
        } else {
          node.position.set(0, 0, 0);
          node.rotation.set(0, 0, 0);
        }
        node.scale.copy(ch.startS);
        node.quaternion.setFromEuler(node.rotation);
        node.visible = true;
        deathChunks.delete(name);
      }
    }
  };

  // ------------------------------------------------------------
  //  РЭГДОЛЛ ГЕРОЯ (см. RAG/RAG_REST/RAG_LINKS выше)
  // ------------------------------------------------------------
  const RAG_N = RAG_REST.length;
  const ragP = RAG_REST.map((r) => ({
    x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0,
    im: 1 / r[3], m: r[3], r: r[4], lx: r[0], ly: r[1], lz: r[2], ph: 0,
  }));
  let ragActive = false;
  let ragDeath = false;
  let ragBlend = 0;
  let ragPrevT = -1;
  let ragTime = 0;
  const _ragMat = new THREE.Matrix4();
  const _ragRootQ = new THREE.Quaternion();
  const _ragRootPos = new THREE.Vector3();
  const _ragInvQ = new THREE.Quaternion();
  const _ragIdQ = new THREE.Quaternion();
  const _ragQA = new THREE.Quaternion();
  const _ragQHead = new THREE.Quaternion();
  const _ragQShL = new THREE.Quaternion();
  const _ragQElL = new THREE.Quaternion();
  const _ragQShR = new THREE.Quaternion();
  const _ragQElR = new THREE.Quaternion();
  const _ragQHipL = new THREE.Quaternion();
  const _ragQKnL = new THREE.Quaternion();
  const _ragQHipR = new THREE.Quaternion();
  const _ragQKnR = new THREE.Quaternion();
  const _ragV1 = new THREE.Vector3();
  const _ragV2 = new THREE.Vector3();
  const _ragV3 = new THREE.Vector3();
  const _ragV4 = new THREE.Vector3();
  const _ragV5 = new THREE.Vector3();

  // Один подшаг: силы, интегрирование, связи PBD, песок. Скорости хранятся в м/с,
  // поэтому размер подшага может меняться (слоу-мо, стоп-кадры, пропуски кадров),
  // а тело не разгоняется от смены dt.
  const ragSubStep = (hs, flail) => {
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      // px/py/pz - позиция на начало подшага: по ней потом считается новая скорость
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
      p.vy -= RAG.g * hs;
      // В полёте конечности трепыхаются: по кистям и стопам бьёт знакопеременная сила,
      // поэтому руки и ноги реально дрыгаются, а не летит колода. На песке сила гаснет.
      if (flail > 0 && (i === 5 || i === 8 || i === 11 || i === 14)) {
        const air = p.y > p.r + 0.04 ? 1 : 0.12;
        const f = flail * air * hs;
        p.vx += Math.sin(ragTime * 11.3 + p.ph) * f;
        p.vy += Math.cos(ragTime * 8.7 + p.ph * 1.7) * f * 0.8;
        p.vz += Math.sin(ragTime * 13.1 + p.ph * 0.6) * f;
      }
      p.x += p.vx * hs;
      p.y += p.vy * hs;
      p.z += p.vz * hs;
    }
    for (let it = 0; it < RAG.iters; it++) {
      for (let k = 0; k < RAG_LINKS.length; k++) {
        const L = RAG_LINKS[k];
        const a = ragP[L[0]];
        const b = ragP[L[1]];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 1e-10) continue;
        const d = Math.sqrt(d2);
        let target;
        if (L[4] === undefined) {
          target = L[2];
        } else {
          // ограничитель сгиба сустава: конец конечности не ближе min и не дальше max
          if (d >= L[4] && d <= L[5]) continue;
          target = d < L[4] ? L[4] : L[5];
        }
        const diff = ((d - target) / d) * L[3];
        const wa = a.im;
        const wb = b.im;
        const ws = wa + wb;
        const ka = diff * (wa / ws);
        const kb = diff * (wb / ws);
        a.x += dx * ka; a.y += dy * ka; a.z += dz * ka;
        b.x -= dx * kb; b.y -= dy * kb; b.z -= dz * kb;
      }
      for (let i = 0; i < RAG_N; i++) {
        const p = ragP[i];
        if (p.y < p.r) p.y = p.r;
      }
    }
    // Новые скорости - по фактическому смещению за подшаг (с учётом связей).
    // Контакт с песком: отскок при жёстком ударе и трение по касательной.
    const keep = Math.exp(-RAG.fricK * hs);
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      const vx = (p.x - p.px) / hs;
      const vy = (p.y - p.py) / hs;
      const vz = (p.z - p.pz) / hs;
      if (p.y <= p.r + 0.03) {
        p.vy = vy < 0 ? (-vy > RAG.bounceMin ? -vy * RAG.rest : 0) : vy * keep;
        p.vx = vx * keep;
        p.vz = vz * keep;
      } else {
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
      }
    }
    ragTime += hs;
  };

  // Шаг рэгдолла на h секунд игрового времени (мелкими подшагами) и привязка
  // горизонтального центра масс к точке героя (st.x, st.z).
  const ragStep = (h, st, isDeath) => {
    if (!(h > 0)) return;
    const dtSim = Math.min(h, 0.05);
    const n = Math.max(1, Math.ceil(dtSim / RAG.sub));
    const hs = dtSim / n;
    for (let s = 0; s < n; s++) ragSubStep(hs, isDeath ? RAG.flailDeath : RAG.flailHit);
    let cmx = 0;
    let cmz = 0;
    let mw = 0;
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      cmx += p.x * p.m;
      cmz += p.z * p.m;
      mw += p.m;
    }
    const ox = st.x - cmx / mw;
    const oz = st.z - cmz / mw;
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      p.x += ox;
      p.z += oz;
    }
  };

  // Старт рэгдолла из стойки в точке удара: скорость центра масс, кувырок через спину
  // вокруг оси поперёк удара, закрутка на бок и рысканье, отдельный толчок конечностям.
  const ragInit = (st, isDeath) => {
    const yaw = st.yaw || 0;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    let dx = st.hitDirX || 0;
    let dz = st.hitDirZ || 0;
    const dl = Math.hypot(dx, dz);
    if (dl > 0.001) {
      dx /= dl;
      dz /= dl;
    } else {
      // без направления удара по умолчанию отбрасывает спиной назад
      dx = sy;
      dz = cy;
    }
    const side = st.hitSide || (Math.random() < 0.5 ? -1 : 1);
    const rollSide = isDeath ? st.deathSide || side : side;
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      p.x = st.x + p.lx * cy + p.lz * sy;
      p.y = p.ly;
      p.z = st.z - p.lx * sy + p.lz * cy;
      p.vx = 0; p.vy = 0; p.vz = 0;
      p.ph = Math.random() * Math.PI * 2;
    }
    let cmx = 0;
    let cmy = 0;
    let cmz = 0;
    let mw = 0;
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      cmx += p.x * p.m;
      cmy += p.y * p.m;
      cmz += p.z * p.m;
      mw += p.m;
    }
    cmx /= mw; cmy /= mw; cmz /= mw;
    const spin = (isDeath ? 12.0 : 11.0) + Math.random() * 3.0;
    const roll = rollSide * ((isDeath ? 1.5 : 1.1) + Math.random() * 1.8);
    const yawW = (Math.random() - 0.5) * (isDeath ? 3.2 : 2.4);
    // ось кувырка через спину: cross(UP, dir) = (dz, 0, -dx)
    const wx = dz * spin + dx * roll;
    const wy = yawW;
    const wz = -dx * spin + dz * roll;
    const v0x = dx * KNOCK.v0;
    const v0y = KNOCK.vy0;
    const v0z = dz * KNOCK.v0;
    // удар в спину: толчок по направлению удара для торса и разброс конечностей
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      const rx = p.x - cmx;
      const ry = p.y - cmy;
      const rz = p.z - cmz;
      p.vx = v0x + (wy * rz - wz * ry);
      p.vy = v0y + (wz * rx - wx * rz);
      p.vz = v0z + (wx * ry - wy * rx);
      const limb = i === 5 || i === 8 || i === 11 || i === 14;
      const mid = i === 4 || i === 7 || i === 10 || i === 13;
      if (limb || mid) {
        const amp = (limb ? 1 : 0.6) * (isDeath ? 4.0 : 2.9) * (0.5 + Math.random());
        p.vx += (Math.random() - 0.5) * 2 * amp + dx * amp * 0.4;
        p.vy += Math.random() * amp * 0.9 + 0.8;
        p.vz += (Math.random() - 0.5) * 2 * amp + dz * amp * 0.4;
      }
    }
    ragTime = 0;
    ragActive = true;
    ragDeath = isDeath;
    // Предролл в момент удара: к стоп-кадру тело уже дёрнулось и закрутилось,
    // а не замерло статуюй на месте укуса.
    const pre = RAG.preRoll;
    const n = Math.max(1, Math.ceil(pre / RAG.sub));
    const hs = pre / n;
    for (let s = 0; s < n; s++) ragSubStep(hs, isDeath ? RAG.flailDeath : RAG.flailHit);
  };

  // Перевод кости (частица from -> to) в локальный кватернион сустава: ось -Y группы
  // направляется вдоль кости; parentQ - локальный поворот родительского сустава.
  const ragLimbQ = (from, to, outQ, parentQ) => {
    const a = ragP[from];
    const b = ragP[to];
    _ragV4.set(b.x - a.x, b.y - a.y, b.z - a.z);
    if (_ragV4.lengthSq() < 1e-10) _ragV4.set(0, -1, 0);
    _ragV4.normalize().applyQuaternion(_ragInvQ);
    _ragQA.setFromUnitVectors(DOWN, _ragV4);
    outQ.copy(parentQ).invert().multiply(_ragQA);
  };

  // Расчёт позы рэгдолла в кватернионы суставов (без применения к скелету).
  const ragSolve = () => {
    const pel = ragP[0];
    const ch = ragP[1];
    const hd = ragP[2];
    // корпус: вверх от таза к груди, право от левого плеча к правому
    _ragV1.set(ragP[6].x - ragP[3].x, ragP[6].y - ragP[3].y, ragP[6].z - ragP[3].z);
    _ragV2.set(ch.x - pel.x, ch.y - pel.y, ch.z - pel.z);
    if (_ragV2.lengthSq() < 1e-10) _ragV2.set(0, 1, 0);
    _ragV2.normalize();
    _ragV1.addScaledVector(_ragV2, -_ragV1.dot(_ragV2));
    if (_ragV1.lengthSq() < 1e-10) _ragV1.set(1, 0, 0);
    _ragV1.normalize();
    _ragV3.crossVectors(_ragV1, _ragV2).normalize();
    _ragMat.makeBasis(_ragV1, _ragV2, _ragV3);
    _ragRootQ.setFromRotationMatrix(_ragMat);
    // начало координат root - на песке под тазом (в стойке таз на высоте 0.82)
    _ragRootPos.set(pel.x, pel.y, pel.z).addScaledVector(_ragV2, -0.82);
    _ragInvQ.copy(_ragRootQ).invert();

    // голова: +Y от шеи к макушке
    _ragV4.set(ch.x + _ragV2.x * 0.16, ch.y + _ragV2.y * 0.16, ch.z + _ragV2.z * 0.16);
    _ragV5.set(hd.x - _ragV4.x, hd.y - _ragV4.y, hd.z - _ragV4.z);
    if (_ragV5.lengthSq() < 1e-10) _ragV5.copy(_ragV2);
    _ragV5.normalize().applyQuaternion(_ragInvQ);
    _ragQHead.setFromUnitVectors(UP, _ragV5);

    // руки и ноги: плечо->локоть->кисть, бедро->колено->стопа
    ragLimbQ(3, 4, _ragQShL, _ragIdQ);
    ragLimbQ(4, 5, _ragQElL, _ragQShL);
    ragLimbQ(6, 7, _ragQShR, _ragIdQ);
    ragLimbQ(7, 8, _ragQElR, _ragQShR);
    ragLimbQ(9, 10, _ragQHipL, _ragIdQ);
    ragLimbQ(10, 11, _ragQKnL, _ragQHipL);
    ragLimbQ(12, 13, _ragQHipR, _ragIdQ);
    ragLimbQ(13, 14, _ragQKnR, _ragQHipR);
  };

  // Наложение позы рэгдолла на скелет. w < 1 - плавный переход от процедурной позы;
  // при смерти w = 1 и оторванные части не трогаем.
  const ragApply = (w, dead) => {
    ragSolve();
    if (dead) {
      // торс оторван и летит в пасть - весь root уже чужой, не перезаписываем
      if (deathChunks.has('torso')) return;
      root.position.copy(_ragRootPos);
      root.quaternion.copy(_ragRootQ);
      upper.quaternion.copy(_ragIdQ);
      if (!deathChunks.has('head')) head.quaternion.copy(_ragQHead);
      if (!deathChunks.has('armL')) {
        armL.shoulder.quaternion.copy(_ragQShL);
        armL.elbow.quaternion.copy(_ragQElL);
        armL.wrist.quaternion.copy(_ragIdQ);
      }
      if (!deathChunks.has('armR')) {
        armR.shoulder.quaternion.copy(_ragQShR);
        armR.elbow.quaternion.copy(_ragQElR);
        armR.wrist.quaternion.copy(_ragIdQ);
      }
      if (!deathChunks.has('legL')) {
        legL.hip.quaternion.copy(_ragQHipL);
        legL.knee.quaternion.copy(_ragQKnL);
        legL.foot.quaternion.copy(_ragIdQ);
      }
      if (!deathChunks.has('legR')) {
        legR.hip.quaternion.copy(_ragQHipR);
        legR.knee.quaternion.copy(_ragQKnR);
        legR.foot.quaternion.copy(_ragIdQ);
      }
      return;
    }
    const k = clamp(w, 0, 1);
    if (k >= 0.999) {
      root.position.copy(_ragRootPos);
      root.quaternion.copy(_ragRootQ);
      upper.quaternion.copy(_ragIdQ);
      head.quaternion.copy(_ragQHead);
      armL.shoulder.quaternion.copy(_ragQShL);
      armL.elbow.quaternion.copy(_ragQElL);
      armL.wrist.quaternion.copy(_ragIdQ);
      armR.shoulder.quaternion.copy(_ragQShR);
      armR.elbow.quaternion.copy(_ragQElR);
      armR.wrist.quaternion.copy(_ragIdQ);
      legL.hip.quaternion.copy(_ragQHipL);
      legL.knee.quaternion.copy(_ragQKnL);
      legL.foot.quaternion.copy(_ragIdQ);
      legR.hip.quaternion.copy(_ragQHipR);
      legR.knee.quaternion.copy(_ragQKnR);
      legR.foot.quaternion.copy(_ragIdQ);
    } else {
      // Подъём: плавно перетекаем из лежачей позы рэгдолла в процедурную стойку
      root.position.lerp(_ragRootPos, k);
      root.quaternion.slerp(_ragRootQ, k);
      upper.quaternion.slerp(_ragIdQ, k);
      head.quaternion.slerp(_ragQHead, k);
      armL.shoulder.quaternion.slerp(_ragQShL, k);
      armL.elbow.quaternion.slerp(_ragQElL, k);
      armL.wrist.quaternion.slerp(_ragIdQ, k);
      armR.shoulder.quaternion.slerp(_ragQShR, k);
      armR.elbow.quaternion.slerp(_ragQElR, k);
      armR.wrist.quaternion.slerp(_ragIdQ, k);
      legL.hip.quaternion.slerp(_ragQHipL, k);
      legL.knee.quaternion.slerp(_ragQKnL, k);
      legL.foot.quaternion.slerp(_ragIdQ, k);
      legR.hip.quaternion.slerp(_ragQHipR, k);
      legR.knee.quaternion.slerp(_ragQKnR, k);
      legR.foot.quaternion.slerp(_ragIdQ, k);
    }
  };

  // ------------------------------------------------------------
  //  ПОДЪЁМ НА НОГИ ПОСЛЕ ПИНКА
  // ------------------------------------------------------------
  // После последнего приземления рэгдолл замирает, его поза снимается в guSnap, и дальше
  // герой встаёт по ключевым кадрам: лежит -> упор на четвереньках -> глубокий присед
  // -> выпрямляется -> процедурная стойка с лопатой. Руки берутся за лопату к приседу.
  const _guE = new THREE.Euler();
  const guEulerQ = (out, x, y = 0, z = 0) => out.setFromEuler(_guE.set(x, y, z, 'XYZ'));
  const makeGuKey = (o) => ({
    off: o.off,
    rr: o.rr || [0, 0, 0],
    up: o.up, hd: o.hd,
    shL: o.shL, elL: o.elL || 0, shR: o.shR, elR: o.elR || 0,
    hipL: o.hipL, knL: o.knL, ftL: o.ftL || 0,
    hipR: o.hipR, knR: o.knR, ftR: o.ftR || 0,
  });
  // Упор на четвереньках: таз над песком, колени под собой, ладони впереди, голова поднята
  const GU_PRONE = makeGuKey({
    off: [0, -0.34, 0.06], rr: [-0.1, 0, 0],
    up: [-1.16, 0.08, 0], hd: [0.72, 0, 0],
    shL: [1.36, 0.28, -0.18], elL: 0.12, shR: [1.36, -0.28, 0.18], elR: 0.12,
    hipL: [0.12, -0.04, 0.03], knL: -1.72, ftL: 1.2,
    hipR: [0.12, 0.04, -0.03], knR: -1.72, ftR: 1.2,
  });
  // Глубокий присед на одном колене: левая голень на песке, правая стопа впереди
  const GU_CROUCH = makeGuKey({
    off: [0, -0.4, 0.02], rr: [-0.12, 0, 0],
    up: [-0.62, 0.12, 0.02], hd: [0.42, -0.05, 0],
    shL: [1.15, 0.2, -0.35], elL: 0.25, shR: [0.95, -0.25, 0.3], elR: 0.55,
    hipL: [0.35, -0.04, 0.04], knL: -1.85, ftL: 1.15,
    hipR: [1.28, 0.05, -0.03], knR: -1.62, ftR: 0.55,
  });
  // Выпрямляется: колени ещё согнуты, корпус подаётся вперёд
  const GU_RISE = makeGuKey({
    off: [0, -0.16, 0], rr: [-0.05, 0, 0],
    up: [-0.28, 0.06, 0], hd: [0.12, 0, 0],
    shL: [0.55, 0.22, -0.42], elL: 0.5, shR: [0.45, -0.22, 0.42], elR: 0.6,
    hipL: [0.55, -0.02, 0], knL: -0.95, ftL: 0.35,
    hipR: [0.65, 0.02, 0], knR: -1.05, ftR: 0.35,
  });
  const guNewPose = () => ({
    pos: new THREE.Vector3(), q: new THREE.Quaternion(),
    up: new THREE.Quaternion(), hd: new THREE.Quaternion(),
    shL: new THREE.Quaternion(), elL: new THREE.Quaternion(),
    shR: new THREE.Quaternion(), elR: new THREE.Quaternion(),
    hipL: new THREE.Quaternion(), knL: new THREE.Quaternion(), ftL: new THREE.Quaternion(),
    hipR: new THREE.Quaternion(), knR: new THREE.Quaternion(), ftR: new THREE.Quaternion(),
  });
  const guSnap = guNewPose();
  const _guK = guNewPose();
  const _guT = guNewPose();
  const _guP = guNewPose();
  const _guCurPos = new THREE.Vector3();
  const _guCurQ = new THREE.Quaternion();
  let guFrozen = false;
  const guEase = (x) => {
    const t = clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const guFillKey = (key, st, out) => {
    const cy = Math.cos(st.yaw);
    const sy = Math.sin(st.yaw);
    const o = key.off;
    out.pos.set(st.x + o[0] * cy + o[2] * sy, o[1], st.z - o[0] * sy + o[2] * cy);
    out.q.setFromEuler(_guE.set(key.rr[0], st.yaw + key.rr[1], key.rr[2], 'YXZ'));
    guEulerQ(out.up, key.up[0], key.up[1], key.up[2]);
    guEulerQ(out.hd, key.hd[0], key.hd[1], key.hd[2]);
    guEulerQ(out.shL, key.shL[0], key.shL[1], key.shL[2]);
    guEulerQ(out.elL, key.elL);
    guEulerQ(out.shR, key.shR[0], key.shR[1], key.shR[2]);
    guEulerQ(out.elR, key.elR);
    guEulerQ(out.hipL, key.hipL[0], key.hipL[1], key.hipL[2]);
    guEulerQ(out.knL, key.knL);
    guEulerQ(out.ftL, key.ftL);
    guEulerQ(out.hipR, key.hipR[0], key.hipR[1], key.hipR[2]);
    guEulerQ(out.knR, key.knR);
    guEulerQ(out.ftR, key.ftR);
    return out;
  };
  const guMix = (a, b, k, out) => {
    const w = clamp(k, 0, 1);
    out.pos.lerpVectors(a.pos, b.pos, w);
    out.q.slerpQuaternions(a.q, b.q, w);
    out.up.slerpQuaternions(a.up, b.up, w);
    out.hd.slerpQuaternions(a.hd, b.hd, w);
    out.shL.slerpQuaternions(a.shL, b.shL, w);
    out.elL.slerpQuaternions(a.elL, b.elL, w);
    out.shR.slerpQuaternions(a.shR, b.shR, w);
    out.elR.slerpQuaternions(a.elR, b.elR, w);
    out.hipL.slerpQuaternions(a.hipL, b.hipL, w);
    out.knL.slerpQuaternions(a.knL, b.knL, w);
    out.ftL.slerpQuaternions(a.ftL, b.ftL, w);
    out.hipR.slerpQuaternions(a.hipR, b.hipR, w);
    out.knR.slerpQuaternions(a.knR, b.knR, w);
    out.ftR.slerpQuaternions(a.ftR, b.ftR, w);
    return out;
  };
  // Замороженный рэгдолл -> ключевые позы -> процедурная стойка. u = 0..1 по GETUP_DUR.
  const getUpApply = (u, st) => {
    const kU = clamp(u, 0, 1);
    let bodyK = 0;
    if (kU < 0.34) {
      guFillKey(GU_PRONE, st, _guK);
      guMix(guSnap, _guK, guEase(kU / 0.34), _guP);
    } else if (kU < 0.68) {
      guFillKey(GU_PRONE, st, _guT);
      guFillKey(GU_CROUCH, st, _guK);
      guMix(_guT, _guK, guEase((kU - 0.34) / 0.34), _guP);
    } else {
      guFillKey(GU_CROUCH, st, _guT);
      guFillKey(GU_RISE, st, _guK);
      guMix(_guT, _guK, guEase((kU - 0.68) / 0.2), _guP);
      if (kU > 0.88) bodyK = guEase((kU - 0.88) / 0.12);
    }
    const armK = guEase((kU - 0.46) / 0.28);
    // Внимание: для кватернионов нужен именно _guCurQ (Quaternion), а не _guCurPos (Vector3):
    // slerp читает qb._x/_y/_z/_w, и вектор давал NaN на всей последней стадии подъёма
    _guCurPos.copy(root.position);
    root.position.lerpVectors(_guP.pos, _guCurPos, bodyK);
    _guCurQ.copy(root.quaternion);
    root.quaternion.slerpQuaternions(_guP.q, _guCurQ, bodyK);
    _guCurQ.copy(upper.quaternion);
    upper.quaternion.slerpQuaternions(_guP.up, _guCurQ, bodyK);
    _guCurQ.copy(head.quaternion);
    head.quaternion.slerpQuaternions(_guP.hd, _guCurQ, bodyK);
    _guCurQ.copy(legL.hip.quaternion);
    legL.hip.quaternion.slerpQuaternions(_guP.hipL, _guCurQ, bodyK);
    _guCurQ.copy(legL.knee.quaternion);
    legL.knee.quaternion.slerpQuaternions(_guP.knL, _guCurQ, bodyK);
    _guCurQ.copy(legL.foot.quaternion);
    legL.foot.quaternion.slerpQuaternions(_guP.ftL, _guCurQ, bodyK);
    _guCurQ.copy(legR.hip.quaternion);
    legR.hip.quaternion.slerpQuaternions(_guP.hipR, _guCurQ, bodyK);
    _guCurQ.copy(legR.knee.quaternion);
    legR.knee.quaternion.slerpQuaternions(_guP.knR, _guCurQ, bodyK);
    _guCurQ.copy(legR.foot.quaternion);
    legR.foot.quaternion.slerpQuaternions(_guP.ftR, _guCurQ, bodyK);
    _guCurQ.copy(armL.shoulder.quaternion);
    armL.shoulder.quaternion.slerpQuaternions(_guP.shL, _guCurQ, armK);
    _guCurQ.copy(armL.elbow.quaternion);
    armL.elbow.quaternion.slerpQuaternions(_guP.elL, _guCurQ, armK);
    _guCurQ.copy(armR.shoulder.quaternion);
    armR.shoulder.quaternion.slerpQuaternions(_guP.shR, _guCurQ, armK);
    _guCurQ.copy(armR.elbow.quaternion);
    armR.elbow.quaternion.slerpQuaternions(_guP.elR, _guCurQ, armK);
    armL.wrist.quaternion.slerp(_ragIdQ, armK);
    armR.wrist.quaternion.slerp(_ragIdQ, armK);
  };

  const avatar = {
    group: root,
    headLamp,
    headLampLight: lampLight,

    reset() {
      restoreChunks();
      // Сброс рэгдолла: новый забег или перелаз начинаются со стойки
      ragActive = false;
      ragDeath = false;
      ragBlend = 0;
      ragPrevT = -1;
      ragTime = 0;
      guFrozen = false;
      headLamp.visible = false;
      lampLight.visible = false;
      lampLight.intensity = 0;
      lampLensMat.emissiveIntensity = 0.05;
      root.visible = true;
      root.scale.setScalar(1);
      moveK = 0;
      carryCurA = 0;
      armLZ = -0.1;
      armLE = 0.45;
      tiltZ = 0;
      deathSide = 1;
      climbCur = 0;
      idleCur = 0;
      clutchCur = 0;
      readyCur = 0;
      cheerCur = 0;
      selfieCur = 0;
      // YXZ: сначала поворот по направлению героя, затем кувырок вокруг его поперечной оси
      root.rotation.order = 'YXZ';
      dmg1.visible = false;
      dmg2.visible = false;
      faceDmg.visible = false;
      armL.shoulder.rotation.set(0, 0, armLZ);
      armL.elbow.rotation.set(armLE, 0, 0);
      armL.wrist.quaternion.identity();
      armR.shoulder.quaternion.identity();
      armR.elbow.quaternion.identity();
      armR.wrist.quaternion.identity();
      legL.foot.rotation.set(0, 0, 0);
      legR.foot.rotation.set(0, 0, 0);
      legL.hip.rotation.set(0, 0, 0);
      legR.hip.rotation.set(0, 0, 0);
      legL.knee.rotation.set(0, 0, 0);
      legR.knee.rotation.set(0, 0, 0);
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);
      armL.shoulder.position.copy(AV_BASE.armL);
      armR.shoulder.position.copy(AV_BASE.armR);
      legL.hip.position.copy(AV_BASE.legL);
      legR.hip.position.copy(AV_BASE.legR);
      head.position.copy(AV_BASE.head);
      avatarEgg.visible = false;
      avatarEgg.position.set(0, 0.9, 0.25);
      avatarEgg.rotation.set(0, 0, 0);
      bloodPool.visible = false;
      bloodPool.scale.setScalar(1);
    },

    update(dt, time, st) {
      // Модель всегда идёт в ногу с игроком, даже когда спрятана от первого лица
      const stepDt = clamp(dt, 0, 0.1);
      // На смертельном укусе лопата выпадает из рук (см. ветку st.dead ниже).
      // В селфи-режиме герой ходит и позирует без лопаты, даже пока не встал в позу
      shovel.visible = !st.dead && !st.selfieMode;
      // Рэгдолл: на новом укусе или смерти стартует из стойки, дальше шагает по игровому
      // (sim) времени, чтобы слоу-мо и стоп-кадр не ломали физику. После несмертельного
      // укуса, когда p.hitT обнуляется, тело ещё RAG.getUp секунд плавно встаёт в стойку.
      const inHit = !st.dead && st.hitT >= 0;
      const gettingUp = inHit && st.hitT >= GETUP_T0;
      const gu = gettingUp ? clamp((st.hitT - GETUP_T0) / GETUP_DUR, 0, 1) : 0;
      // Налобный фонарь: ночью горит на модели и светит вперёд, пока герой жив
      const lampOn = !!st.night && !st.dead;
      headLamp.visible = lampOn;
      lampLight.visible = lampOn;
      lampLight.intensity = lampOn ? 26 : 0;
      lampLensMat.emissiveIntensity = lampOn ? 2.2 : 0.05;
      if (st.dead) {
        guFrozen = false;
        const dT0 = st.deathT || 0;
        if (!ragActive || !ragDeath || ragPrevT < 0 || dT0 < ragPrevT - 0.05) {
          ragInit(st, true);
          ragPrevT = dT0;
        } else {
          const dT = clamp(dT0 - ragPrevT, 0, 0.05);
          ragPrevT = dT0;
          if (dT > 0) ragStep(dT, st, true);
        }
        ragBlend = 1;
      } else if (inHit) {
        const restart = !ragActive || ragDeath || ragPrevT < 0 || st.hitT < ragPrevT - 0.05;
        if (st.hitT < GETUP_T0) {
          // Полёт и приземление: тело полностью ведёт рэгдолл
          guFrozen = false;
          if (restart) {
            ragInit(st, false);
            ragPrevT = st.hitT;
          } else {
            const dT = clamp(st.hitT - ragPrevT, 0, 0.05);
            ragPrevT = st.hitT;
            if (dT > 0) ragStep(dT, st, false);
          }
          ragBlend = 1;
        } else {
          // Тело досыпало: замораживаем позу рэгдолла и встаём по ключевым кадрам
          if (!guFrozen || restart) {
            if (restart) {
              ragInit(st, false);
              ragPrevT = st.hitT;
            } else {
              const dT = clamp(st.hitT - ragPrevT, 0, 0.05);
              if (dT > 0) ragStep(dT, st, false);
            }
            ragSolve();
            guSnap.pos.copy(_ragRootPos);
            guSnap.q.copy(_ragRootQ);
            guSnap.up.copy(_ragIdQ);
            guSnap.hd.copy(_ragQHead);
            guSnap.shL.copy(_ragQShL);
            guSnap.elL.copy(_ragQElL);
            guSnap.shR.copy(_ragQShR);
            guSnap.elR.copy(_ragQElR);
            guSnap.hipL.copy(_ragQHipL);
            guSnap.knL.copy(_ragQKnL);
            guSnap.hipR.copy(_ragQHipR);
            guSnap.knR.copy(_ragQKnR);
            guSnap.ftL.identity();
            guSnap.ftR.identity();
            guFrozen = true;
          }
          ragPrevT = st.hitT;
          ragBlend = 0;
        }
      } else if (ragActive && !ragDeath) {
        // Укус кончился раньше, чем герой встал (пропуск кадров): досыпаем и встаём разом
        ragPrevT = -1;
        guFrozen = false;
        ragBlend = Math.max(0, ragBlend - stepDt / RAG.getUp);
        ragStep(clamp(dt, 0, 0.05), st, false);
        if (ragBlend <= 0) ragActive = false;
      } else {
        ragPrevT = -1;
        guFrozen = false;
        if (ragDeath) {
          ragActive = false;
          ragDeath = false;
          ragBlend = 0;
        }
      }
      if (!st.dead && (ragBlend > 0.35 || (gettingUp && gu < 0.7))) shovel.visible = false;
      const crT = clamp(st.crouch || 0, 0, 1);
      const climbRaw = typeof st.climb === 'number' ? st.climb : -1;
      const climbing = climbRaw >= 0;
      // Перелаз по прогрессу u: левая рука ложится на верхнюю жердь забора и подтягивает
      // тело, ноги поджимаются и переносят его через жердь, затем выпрямляются на соскок,
      // а приземление пружинит на согнутых коленях. Все окна гаснут к u = 1, поэтому
      // переход в бег после перелаза проходит без рывка.
      const cu = climbing ? clamp(climbRaw, 0, 1) : -1;
      const cReach = climbing ? bump(cu, 0.0, 0.09, 0.2, 0.34) : 0;
      // Ноги: сначала отводятся назад (тело идёт вперёд, ноги отстают), затем голени
      // складываются вверх, и только когда таз уже над жердью — колени подтягиваются
      // вперёд. Так колени и стопы обходят верхнюю жердь, а не проходят сквозь неё.
      const cTrail = climbing ? bump(cu, 0.08, 0.22, 0.42, 0.54) : 0;
      const cFold = climbing ? bump(cu, 0.16, 0.30, 0.54, 0.72) : 0;
      const cTuck = climbing ? bump(cu, 0.36, 0.52, 0.62, 0.78) : 0;
      const cKnee = climbing ? bump(cu, 0.28, 0.42, 0.62, 0.8) : 0;
      const cOver = climbing ? bump(cu, 0.2, 0.4, 0.68, 0.86) : 0;
      const cDrop = climbing ? bump(cu, 0.62, 0.82, 0.9, 1.0) : 0;
      const cLand = climbing ? bump(cu, 0.84, 0.93, 0.95, 1.0) : 0;
      // Левая рука на жерди, затем свободна для баланса; пока ни то ни другое — держит черенок
      const railW = climbing ? sstep(0.0, 0.11, cu) * (1 - sstep(0.2, 0.32, cu)) : 0;
      const balW = climbing ? sstep(0.24, 0.44, cu) * (1 - sstep(0.83, 1.0, cu)) : 0;
      // Наклон корпуса над жердью, доворот плеч и крен на перевале; корпус ниже к приземлению
      const climbLean = -(
        0.16 * cReach + 0.24 * cTrail + 0.1 * cFold + 0.28 * cOver + 0.18 * cTuck + 0.08 * cDrop + 0.16 * cLand
      );
      const climbYawU = 0.2 * cOver - 0.06 * cReach;
      const climbRollU = 0.09 * cOver;
      const rootYawClimb = 0.16 * cOver;
      const rootRollClimb = 0.07 * cOver;
      const climbDropY = climbing ? -0.2 * cLand : 0;
      const pyClimb = climbing ? (st.lift || 0) + climbDropY : 0;

      // Уворот QTE: герой приседает и кренится в сторону шага, затем выпрямляется
      const hasQteDodge = typeof st.qteDodgeT === 'number' && st.qteDodgeT >= 0;
      const dodgeDir = st.qteDodgeDir || st.dodgeSide || 1;
      let dodgeK = 0;
      if (hasQteDodge) {
        const td = st.qteDodgeT;
        // Быстрый уход в сторону, короткая задержка в низком выпаде и плавный подъём
        const inK = sstep(0, 0.13, td);
        const outK = sstep(QTE_DODGE_T - 0.2, QTE_DODGE_T - 0.02, td);
        dodgeK = inK * (1 - outK);
      }
      // Боковой кувырок-«бочка»: полный оборот вокруг оси «вперёд» за время уворота,
      // с поджатыми ногами и подъёмом центра тяжести, чтобы тело не прошло сквозь песок
      const dodgeT = hasQteDodge ? clamp(st.qteDodgeT / QTE_DODGE_T, 0, 1) : 0;
      const dodgeRollK = hasQteDodge ? easeInOut(clamp((dodgeT - 0.02) / 0.86, 0, 1)) : 0;
      const dodgeRoll = -dodgeDir * Math.PI * 2 * dodgeRollK;
      const dodgeTuck = hasQteDodge ? Math.sin(Math.PI * dodgeT) : 0;
      // Контратака QTE: модель доворачивается к пасти и делает короткий шаг вперёд
      const qteAim = climbing ? 0 : st.qteAim || 0;
      const qteCounter = !climbing && !!st.qteCounter && st.swingT >= 0;
      const climbT = climbing ? Math.sin(Math.PI * cu) : 0;
      climbCur += (climbT - climbCur) * (1 - Math.exp(-stepDt * 24));
      if (Math.abs(climbCur - climbT) < 0.002) climbCur = climbT;
      const ck = climbCur;
      const crEff = climbing ? 0 : clamp(crT + 0.68 * dodgeK, 0, 1);
      // Несущая поза: пока на штыке груз (песок, говно, яйцо) или идёт замах перед броском,
      // герой ощутимо держит вес — проседает на ногах, отводит корпус назад-вправо и дрожит
      const holdingThrow = typeof st.throwT === 'number' && st.throwT >= 0 && st.throwT < SAND.release;
      const carryT = st.sandLoaded || st.sandLoad > 0.05 || st.poopLoaded || st.carriedEgg || holdingThrow ? 1 : 0;
      carryCurA += (carryT - carryCurA) * (1 - Math.exp(-stepDt * 10));
      const carryK = carryCurA;

      const moveTarget = climbing ? 0 : clamp(st.speedFactor || 0, 0, 1);
      moveK += (moveTarget - moveK) * (1 - Math.exp(-stepDt * 10));
      const phase = st.bobPhase || 0;
      const stride = Math.sin(phase) * 0.68 * moveK;

      // Живой герой не замирает статуей: даже с лопатой и на бегу он дышит, переносит вес,
      // оглядывается по сторонам и переступает ногами. Сильнее всего это видно в покое.
      const aliveIdle = !climbing && !st.dead && !hasQteDodge && !(st.hitT >= 0);
      idleCur += ((aliveIdle ? 1 : 0) - idleCur) * (1 - Math.exp(-stepDt * 2.4));
      const idle = idleCur * (1 - 0.35 * moveK);
      // Отдельная фаза «нетерпения»: короткие подпрыгивания и оглядывания, чтобы ожидание не было монотонным
      const fidget = idle * (0.55 + 0.45 * Math.sin(time * 0.37 + 1.3));

      // Корпус наклоняется вперёд на бегу, в приседе и на перелазе.
      // На замахе герой откидывается чуть назад, на ударе плашмя подаётся вперёд всем телом.
      let swingLean = 0;
      let swingTwist = 0;
      // Сочность удара: шаг-выпад корпусом вперёд (м), присед на контакте (м) и вложение веса
      // в ноги (0..1). Замах чуть откатывает вес назад, спуск выстреливает героя вперёд,
      // проводка дожимает, возврат плавно ставит обратно.
      let swingStep = 0;
      let swingDip = 0;
      let swingPush = 0;
      const swingAmp = st.qteCounter ? 1.5 : 1;
      // На контратаке QTE герой и так делает свой выпад, поэтому шаг лопаты добавляем вполсилы
      const lungeAmp = st.qteCounter ? 0.45 : 1;
      if (!climbing && st.swingT >= 0) {
        const t = st.swingT;
        const tWind = SHOVEL.hitTime - 0.09;
        const tHit = SHOVEL.hitTime;
        const tFollow = tHit + 0.09;
        if (t < tWind) {
          const w = easeOut(t / tWind);
          swingLean = 0.10 * w;
          // Замах: корпус доворачивает правое плечо назад, под занесённую лопату
          swingTwist = -0.28 * w;
          swingStep = -0.07 * w;
          swingPush = -0.25 * w;
          swingDip = 0.035 * w;
        } else if (t < tHit) {
          const k = (t - tWind) / (tHit - tWind);
          swingLean = 0.10 - 0.40 * k * k;
          // Удар: плечи разворачиваются влево-вперёд, вкладывая вес корпуса в штык
          swingTwist = -0.28 + 0.50 * k * k;
          swingStep = -0.07 + 0.42 * k * k;
          swingPush = -0.25 + 1.25 * k * k;
          swingDip = 0.035 + 0.065 * k * k;
        } else if (t < tFollow) {
          const k = (t - tHit) / (tFollow - tHit);
          swingLean = -0.30 * (1 - 0.3 * k);
          swingTwist = 0.22 * (1 - 0.25 * k);
          swingStep = 0.35 - 0.05 * k;
          swingPush = 1 - 0.08 * k;
          swingDip = 0.10 - 0.01 * k;
        } else {
          const w = easeInOut(clamp((t - tFollow) / (SHOVEL.duration - tFollow), 0, 1));
          swingLean = -0.21 * (1 - w);
          swingTwist = 0.165 * (1 - w);
          swingStep = 0.30 * (1 - w);
          swingPush = 0.92 * (1 - w);
          swingDip = 0.09 * (1 - w);
        }
        // Контратака бьёт шире и злее обычного взмаха: корпус вкладывается в удар всем весом
        swingLean *= swingAmp;
        swingTwist *= swingAmp;
      }
      // Присед: бёдра вперёд, колени назад, корпус ниже. Под грузом на штыке колени пружинят.
      const carrySag = crEff + 0.28 * carryK;
      const hipBase = 0.95 * carrySag;
      const kneeBase = -1.75 * carrySag;
      const hipRSwing = st.swingT >= 0 && st.swingT < SHOVEL.hitTime ? 0.25 : stride;
      // Перелаз: ноги поджимаются к груди над жердью (левая чуть выше), выпрямляются на соскок
      // и пружинят на песке. Руки при этом на жерди и на лопате, никаких махов в пустоту.
      const hipLClimb = -0.55 * cTrail + 1.9 * cTuck + 0.45 * cDrop + 0.55 * cLand;
      const hipRClimb = -0.55 * cTrail + 1.76 * cTuck + 0.55 * cDrop + 0.6 * cLand;
      // В покое герой мягко переносит вес с ноги на ногу: бёдра и колени живут в своём ритме
      const shiftL = 0.05 * Math.sin(time * 1.05 + 0.4) * idle + 0.02 * Math.sin(time * 2.1) * fidget;
      const shiftR = 0.05 * Math.sin(time * 1.05 + 0.4) * idle - 0.02 * Math.sin(time * 2.1) * fidget;
      // Процедурная поза задаёт ногам только часть осей, поэтому после рэгдолла
      // сбрасываем оставшиеся накрутки (рысканье бёдер, боковой выгиб колен и стоп):
      // иначе герой встаёт с вывернутыми ногами, пока их не перезапишет другая поза.
      legL.hip.rotation.y = 0;
      legR.hip.rotation.y = 0;
      legL.knee.rotation.y = 0;
      legL.knee.rotation.z = 0;
      legR.knee.rotation.y = 0;
      legR.knee.rotation.z = 0;
      legL.foot.rotation.y = 0;
      legR.foot.rotation.y = 0;
      legL.hip.rotation.x = hipBase - stride + hipLClimb + shiftL;
      legR.hip.rotation.x = hipBase + hipRSwing + hipRClimb + shiftR;
      const kneeClimbL = -0.3 * cTrail - 1.4 * cFold - 1.2 * cKnee - 0.6 * cDrop - 1.05 * cLand;
      const kneeClimbR = -0.3 * cTrail - 1.4 * cFold - 1.02 * cKnee - 0.85 * cDrop - 1.0 * cLand;
      // На бегу колено подгибается у ноги, которая уходит назад, а не у передней
      const runBendL = -0.58 * Math.max(0, stride / 0.68) * moveK;
      const runBendR = -0.58 * Math.max(0, -hipRSwing / 0.68) * moveK;
      // В покое герой еле заметно постукивает носком: поза живая, но не дёргается
      const tapL = 0.07 * Math.max(0, Math.sin(time * 1.9 + 0.5)) * fidget;
      const tapR = 0.07 * Math.max(0, Math.sin(time * 1.9 + 2.1)) * fidget;
      legL.knee.rotation.x = kneeBase + 0.5 * crEff + kneeClimbL + runBendL - tapL;
      legR.knee.rotation.x = kneeBase + 0.5 * crEff + kneeClimbR + runBendR - tapR;
      // Уворот: широкий боковой выпад — ноги расставлены, нога со стороны ухода
      // подгибается под тело, противоположная выпрямляется и отталкивается.
      const dodgeLeadL = dodgeDir < 0;
      legL.hip.rotation.z = -0.14 * dodgeK;
      legR.hip.rotation.z = 0.14 * dodgeK;
      legL.knee.rotation.x += (dodgeLeadL ? -0.35 : 0.2) * dodgeK;
      legR.knee.rotation.x += (dodgeLeadL ? 0.2 : -0.35) * dodgeK;
      legL.hip.rotation.x += (dodgeLeadL ? 0.18 : -0.04) * dodgeK + 1.2 * dodgeTuck;
      legR.hip.rotation.x += (dodgeLeadL ? -0.04 : 0.18) * dodgeK + 1.2 * dodgeTuck;
      legL.knee.rotation.x -= 1.55 * dodgeTuck;
      legR.knee.rotation.x -= 1.55 * dodgeTuck;

      // Сочность удара: на спуске и проводке вес уходит в левую ногу-выпад (бедро вперёд,
      // колено пружинит), правая нога отъезжает назад и служит опорой. На замахе вес,
      // наоборот, откатывается на правую ногу, а левая чуть сгибается перед шагом.
      {
        const lungeLeg = swingPush * lungeAmp;
        const pushPos = Math.max(0, lungeLeg);
        const pushNeg = Math.max(0, -lungeLeg);
        legL.hip.rotation.x += 0.46 * lungeLeg;
        legL.knee.rotation.x -= 0.52 * pushPos + 0.14 * pushNeg;
        legR.hip.rotation.x -= 0.34 * lungeLeg;
        legR.knee.rotation.x -= 0.20 * pushPos + 0.22 * pushNeg;
      }

      // Укус: удар отбрасывает героя спиной вперёд кубарем. Сначала резкий толчок с
      // поджатыми от боли ногами, затем высокий полёт с двумя оборотами назад,
      // жёсткое приземление на корточки и подъём в стойку.
      let hitK = 0;
      let hitShake = 0;
      let painK = 0;
      let flyK = 0;
      let tuckK = 0;
      let hitSpin = 0;
      let hitArc = 0;
      let landK = 0;
      if (st.hitT >= 0 && st.hitT < GETUP_T0) {
        const t = st.hitT;
        const ka = knockAt(t);
        const h = clamp(t / HIT_T, 0, 1);
        hitK = Math.pow(1 - h, 1.1);
        hitShake = Math.sin(t * 62) * Math.max(0, 1 - t / 0.36);
        // Толчок: первые мгновения герой резко складывается от боли
        // Уже в нулевой момент (стоп-кадр удара) герой заметно сложился, пик — к 0.11 с
        painK = Math.sin(Math.PI * clamp((t + 0.06) / 0.34, 0, 1));
        // Полёт-мячик: тело кувыркается через голову, отскакивает от песка раз за разом,
        // а после последнего приземления группируется, гасит удар и встаёт в стойку
        flyK = clamp(t / KNOCK_AIR, 0, 1);
        const spinK = 1 - Math.pow(1 - flyK, 1.35);
        tuckK = 0.5 * Math.pow(Math.sin(Math.PI * flyK), 0.8) * (1 - ka.rec);
        hitSpin = Math.PI * 2 * spinK;
        hitArc = ka.y;
        landK = ka.air ? 0 : Math.sin(Math.PI * ka.rec);
      }
      // Колени в полёте подтягиваются к груди (чуть вразнобой), на приземлении глубокий сед
      const tuckHip = 1.28 * tuckK + 0.32 * painK + 0.95 * landK;
      const tuckKnee = -1.7 * tuckK - 0.6 * painK - 1.3 * landK;
      legL.hip.rotation.x += tuckHip;
      legR.hip.rotation.x += tuckHip * 0.82;
      legL.knee.rotation.x += tuckKnee;
      legR.knee.rotation.x += tuckKnee * 0.88;
      // Стопа гасит наклон голени: подошва остаётся ровной на песке, а в полёте и на
      // перелазе носок тянется вниз. Раньше стопа была намертво прибита к голени и
      // задиралась носком вверх на каждом шаге и в приседе.
      const airK = clamp(tuckK + cFold + 0.5 * cTuck + 0.5 * flyK, 0, 1);
      // На земле стопа гасит наклон голени и остаётся ровной, а в воздухе расслабляется
      // и тянется за голенью, иначе при поджатой голени носок задирается вниз к жерди.
      const flatL = clamp(-(legL.hip.rotation.x + legL.knee.rotation.x) * 0.85, -0.65, 0.42);
      const flatR = clamp(-(legR.hip.rotation.x + legR.knee.rotation.x) * 0.85, -0.65, 0.42);
      legL.foot.rotation.x = flatL * (1 - 0.9 * airK) - 0.22 * airK;
      legR.foot.rotation.x = flatR * (1 - 0.9 * airK) - 0.22 * airK;
      // В боковом выпаде стопы разворачиваются и остаются носками к противнику
      legL.foot.rotation.z = 0.15 * dodgeDir * dodgeK;
      legR.foot.rotation.z = 0.15 * dodgeDir * dodgeK;

      // Бросок груза: короткий замах с поворотом плеч и хлёсткий выброс лопаты вперёд
      let throwTwist = 0;
      let throwLean = 0;
      if (!climbing && typeof st.throwT === 'number' && st.throwT >= 0) {
        const tt = st.throwT;
        const tW = SAND.release;
        const tF = SAND.throwFling;
        const tS = SAND.throwSnap;
        const tFol = SAND.throwFollow;
        const tEnd = SAND.throwDur;
        if (tt < tW) {
          // Замах: корпус отводит правое плечо назад, но не разворачивается спиной к оператору
          const w = easeOut(clamp(tt / tW, 0, 1));
          throwTwist = -0.35 * w;
          throwLean = 0.05 * w;
        } else if (tt < tF) {
          // Хлёст: плечи разворачиваются вперёд, корпус подаётся за броском
          const k = easeOut(clamp((tt - tW) / (tF - tW), 0, 1));
          throwTwist = -0.35 + 0.7 * k;
          throwLean = 0.05 - 0.27 * k;
        } else if (tt < tS) {
          // Доводка: корпус дожимает бросок и слегка наклоняется вперёд
          const w = easeOut(clamp((tt - tF) / (tS - tF), 0, 1));
          throwTwist = 0.35 - 0.05 * w;
          throwLean = -0.22 - 0.05 * w;
        } else if (tt < tFol) {
          // Проводка: корпус плавно выпрямляется, оставаясь вполоборота к цели
          const w = easeInOut(clamp((tt - tS) / (tFol - tS), 0, 1));
          throwTwist = 0.30 - 0.15 * w;
          throwLean = -0.27 + 0.09 * w;
        } else {
          const w = easeInOut(clamp((tt - tFol) / (tEnd - tFol), 0, 1));
          throwTwist = 0.15 * (1 - w);
          throwLean = -0.18 * (1 - w);
        }
      }

      // Стойка наготове и победный жест плавно проявляются и гаснут
      const readyT = climbing ? 0 : clamp(st.ready || 0, 0, 1);
      readyCur += (readyT - readyCur) * (1 - Math.exp(-stepDt * 12));
      if (Math.abs(readyCur - readyT) < 0.002) readyCur = readyT;
      const cheerT = climbing ? 0 : clamp(st.cheer || 0, 0, 1);
      cheerCur += (cheerT - cheerCur) * (1 - Math.exp(-stepDt * 9));
      if (Math.abs(cheerCur - cheerT) < 0.002) cheerCur = cheerT;
      const rk = readyCur;
      const vk = cheerCur;

      // Корпус: наклон на бегу и в приседе, перелаз по фазам, уворот, удар, бросок и отшатывание
      upper.rotation.x =
        -(0.08 * moveK + 0.3 * crEff) +
        swingLean +
        climbLean +
        throwLean +
        0.42 * dodgeK -
        0.6 * dodgeTuck -
        0.6 * painK -
        1.05 * tuckK +
        0.25 * hitK -
        0.45 * landK -
        0.12 * rk +
        0.11 * vk +
        0.045 * Math.sin(time * 5.4) * vk +
        0.035 * Math.sin(time * 1.05) * idle +
        0.022 * Math.sin(phase * 2) * moveK +
        0.11 * carryK + 0.02 * Math.sin(time * 2.3 + 0.3) * carryK;
      upper.rotation.y =
        swingTwist + throwTwist + climbYawU + dodgeDir * 0.3 * dodgeK +
        0.34 * rk +
        0.09 * Math.sin(time * 2.7) * vk +
        0.075 * Math.sin(time * 0.48) * idle -
        0.11 * Math.sin(phase) * moveK +
        0.05 * carryK;
      upper.rotation.z =
        Math.sin(phase) * 0.04 * moveK +
        climbRollU +
        Math.sin(time * 0.9) * 0.045 * idle + Math.sin(time * 1.7) * 0.014 * fidget -
        dodgeDir * 0.4 * dodgeK +
        hitShake * 0.3 -
        0.085 * carryK + 0.024 * Math.sin(time * 1.9 + 0.6) * carryK;
      head.rotation.x =
        0.06 * crEff - 0.04 * moveK + 0.3 * cTuck + 0.2 * cOver + 0.12 * cLand - 0.6 * swingLean +
        0.1 * dodgeK + 0.4 * dodgeTuck + 0.38 * painK - 0.5 * tuckK - 0.12 * landK - 0.25 * hitK + 0.07 * rk - 0.28 * vk +
        0.05 * Math.sin(time * 3.1) * vk + 0.04 * Math.sin(time * 1.3) * idle;
      // В покое герой оглядывается: медленный обзор по сторонам плюс быстрый любопытный доворот
      head.rotation.y =
        Math.sin(time * 0.9) * 0.12 +
        Math.sin(time * 0.52) * 0.3 * idle +
        Math.sin(time * 1.37 + 0.6) * 0.16 * fidget -
        climbYawU * 0.5 -
        dodgeDir * 0.55 * dodgeK -
        0.2 * rk +
        0.12 * Math.sin(time * 2.2) * vk +
        0.07 * Math.sin(phase) * moveK;
      head.rotation.z =
        hitShake * 0.28 + dodgeDir * 0.42 * dodgeK +
        Math.sin(time * 0.6 + 1.1) * 0.06 * idle + 0.07 * Math.sin(time * 1.55) * fidget;

      // Лопата: покой, груз на штыке, замах, рубящий удар сверху вниз, копание и перелаз
      // Яйцо на штыке держим той же позой «груз на штыке»: лопата наклонена вперёд, штык с яйцом виден
      let poseA = AV.rest;
      let poseB = AV.rest;
      let blend = 0;
      // На замахе и ударе лопату ведём по хвату: считаем, где должны быть руки, и ставим
      // черенок в них. Иначе при повороте штыка через горизонталь хват уезжает за спину,
      // руки вытягиваются в пустоту и лопата «отрывается» от героя.
      let gripBlend = false;
      if (ck > 0.02) {
        poseA = AV.rest;
        poseB = AV.climb;
        blend = ck;
      } else if (hasQteDodge && dodgeK > 0.002) {
        // Уворот: лопата вскинута для защиты и готова пойти в контратаку
        poseA = AV.rest;
        poseB = dodgeDir < 0 ? AV.dodgeL : AV.dodge;
        blend = dodgeK;
      } else if (st.swingT >= 0) {
        const t = st.swingT;
        // Те же фазы, что и у лопаты от первого лица: замах, спуск, проводка, возврат
        const tWind = SHOVEL.hitTime - 0.09;
        const tHit = SHOVEL.hitTime;
        const tFollow = tHit + 0.09;
        gripBlend = true;
        if (t < tWind) {
          poseA = AV.rest;
          poseB = AV_SW.windup;
          blend = easeOut(clamp(t / tWind, 0, 1));
        } else if (t < tHit) {
          // Спуск дугой через верх: сначала штык уходит за плечо, затем падает вперёд
          const k = clamp((t - tWind) / (tHit - tWind), 0, 1);
          if (k < 0.34) {
            poseA = AV_SW.windup;
            poseB = AV_SW.over;
            blend = easeOut(k / 0.34);
          } else {
            poseA = AV_SW.over;
            poseB = AV_SW.strike;
            blend = Math.pow((k - 0.34) / 0.66, 1.6);
          }
        } else if (t < tFollow) {
          poseA = AV_SW.strike;
          poseB = AV_SW.follow;
          blend = easeOut(clamp((t - tHit) / (tFollow - tHit), 0, 1));
        } else {
          poseA = AV_SW.follow;
          poseB = AV.rest;
          blend = easeInOut(clamp((t - tFollow) / (SHOVEL.duration - tFollow), 0, 1));
        }
      } else if (typeof st.throwT === 'number' && st.throwT >= 0) {
        // Бросок: замах с грузом у плеча, резкий смах влево-вперёд, доводка и возврат к покою
        const tt = st.throwT;
        const tW = SAND.release;
        const tF = SAND.throwFling;
        const tS = SAND.throwSnap;
        const tFol = SAND.throwFollow;
        const tEnd = SAND.throwDur;
        if (tt < tW) {
          poseA = AV.carry;
          poseB = AV.throwWind;
          blend = easeOut(clamp(tt / tW, 0, 1));
        } else if (tt < tF) {
          poseA = AV.throwWind;
          poseB = AV.throwFling;
          blend = easeOut(clamp((tt - tW) / (tF - tW), 0, 1));
        } else if (tt < tS) {
          poseA = AV.throwFling;
          poseB = AV.throwSnap;
          blend = easeOut(clamp((tt - tF) / (tS - tF), 0, 1));
        } else if (tt < tFol) {
          poseA = AV.throwSnap;
          poseB = AV.throwFollow;
          blend = easeInOut(clamp((tt - tS) / (tFol - tS), 0, 1));
        } else {
          poseA = AV.throwFollow;
          poseB = AV.rest;
          blend = easeInOut(clamp((tt - tFol) / (tEnd - tFol), 0, 1));
        }
      } else if (st.digT >= 0) {
        // Копание: штык ритмично черпает песок перед собой
        poseA = AV.digUp;
        poseB = AV.digDown;
        blend = 0.5 - 0.5 * Math.cos(st.digT * 9.5);
      } else {
        poseA = AV.rest;
        poseB = AV.carry;
        blend = carryCurA;
      }
      if (gripBlend) {
        _avQuat.slerpQuaternions(poseA.quat, poseB.quat, blend);
        _avGripA.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(poseA.quat).add(poseA.pos);
        _avGripB.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(poseB.quat).add(poseB.pos);
        _avGripM.lerpVectors(_avGripA, _avGripB, blend);
        // Черенок от хвата вверх по оси лопаты: ставим начало лопаты так, чтобы хват был в руках
        _avAxis.set(0, 1, 0).applyQuaternion(_avQuat);
        _avPos.copy(_avGripM).addScaledVector(_avAxis, -AV_GRIP.y * SHOVEL_K);
      } else {
        _avPos.lerpVectors(poseA.pos, poseB.pos, blend);
        _avQuat.slerpQuaternions(poseA.quat, poseB.quat, blend);
      }
      // «Готовь лопату»: заносит её над плечом в боевую стойку. «Победа»: вскидывает над головой.
      if (rk > 0.002) {
        _avPos.lerp(AV_SW.windup.pos, rk * 0.82);
        _avQuat.slerp(AV_SW.windup.quat, rk * 0.82);
      }
      if (vk > 0.002) {
        _avPos.lerp(AV.cheer.pos, vk);
        _avQuat.slerp(AV.cheer.quat, vk);
      }
      // Под грузом лопата проседает и подрагивает, как будто тяжело удерживать равновесие
      _avPos.y += -0.03 * carryK * (0.7 + 0.3 * Math.sin(time * 2.3));
      _avPos.x += -0.015 * carryK;
      // В покое и на бегу лопата чуть покачивается в такт дыханию и шагам
      _avPos.y += -0.05 * hitK + Math.sin(time * 2.1) * 0.018 * idle + 0.03 * Math.sin(time * 1.25) * fidget;
      // Победная лопата подпрыгивает в такт ликованию
      _avPos.y += Math.abs(Math.sin(time * 5.4)) * 0.075 * vk;
      // На бегу лопата подпрыгивает и покачивается в такт шагам
      _avPos.y += 0.016 * Math.sin(phase * 2 + 0.7) * moveK;
      _avPos.z -= 0.1 * hitK;
      _avPos.x -= 0.09 * hitK + 0.025 * Math.sin(time * 0.7) * idle + 0.012 * Math.sin(phase) * moveK;
      shovel.position.copy(_avPos);
      // Лопата тоже живая: слегка покачивается и подрагивает в такт ожиданию и укусу
      _avEuler.set(
        0.035 * Math.sin(time * 1.4) * idle + 0.12 * hitShake + 0.035 * Math.sin(phase) * moveK -
          0.35 * painK + 0.55 * tuckK,
        0.03 * Math.sin(time * 0.9 + 0.7) * idle + 0.03 * Math.sin(phase * 2 + 0.5) * moveK + 0.15 * hitShake,
        0.05 * Math.sin(time * 1.1 + 0.4) * idle + 0.16 * hitShake + 0.03 * Math.sin(phase * 2) * moveK +
          0.3 * tuckK,
        'XYZ'
      );
      // Вес тянет штык вперёд-вниз, руки мелко дрожат от натуги
      _avEuler.x +=
        -0.055 * carryK * (0.75 + 0.25 * Math.sin(time * 2.5)) -
        0.007 * Math.sin(time * 12.5) * carryK;
      _avProcS.setFromEuler(_avEuler);
      shovel.quaternion.copy(_avQuat).multiply(_avProcS);

      // Ось черенка и точки хвата — уже с учётом покачивания лопаты
      _avAxis.set(0, 1, 0).applyQuaternion(shovel.quaternion);
      // Правая рука держит D-рукоять: ладонь обхватывает черенок вдоль оси, локоть сам сгибается
      _avHand.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(shovel.quaternion).add(_avPos);
      solveArm(armR, _avHand, 1.0, -0.65, 0.25, _avAxis);

      // Левая рука на земле тоже на черенке, выше правой: удар двуручный и в кадре друга
      _avHandL.copy(AV_GRIP_L).multiplyScalar(SHOVEL_K).applyQuaternion(shovel.quaternion).add(_avPos);
      solveArm(armL, _avHandL, -1.0, -0.65, 0.25, _avAxis);
      _avIkS.copy(armL.shoulder.quaternion);
      _avIkE.copy(armL.elbow.quaternion);
      _avIkW.copy(armL.wrist.quaternion);

      // Перелаз: левая рука ложится ладонью на верхнюю жердь забора (IK ведёт её точно на
      // ось жерди, кулак обхватывает её по касательной), а после отталкивания уходит в
      // сторону для баланса. Хват за черенок при этом плавно уступает место жерди.
      if (climbing && railW > 0.002) {
        railPoint(st.x - 0.2, _ikRail);
        _avRootPos.set(st.x, pyClimb, st.z);
        _avRootQ.setFromEuler(_avEuler.set(0, st.yaw + rootYawClimb, rootRollClimb, 'YXZ'));
        _avRailAxis.set(-_ikRail.z, 0, _ikRail.x).normalize();
        _avRailAxis.applyQuaternion(_ikTmpQ.copy(_avRootQ).invert());
        _avRailAxis.applyQuaternion(_ikTmpQ.copy(upper.quaternion).invert());
        worldToUpper(_ikRail.x, _ikRail.y, _ikRail.z, _avRootPos, _avRootQ, 0.82, upper.quaternion, _ikRail);
        solveArm(armL, _ikRail, -1.0, -0.6, 0.35, _avRailAxis);
        // Пока рука тянется к жерди, она ещё не отпустила черенок: плавный переход по railW
        armL.shoulder.quaternion.slerp(_avIkS, 1 - railW);
        armL.elbow.quaternion.slerp(_avIkE, 1 - railW);
        armL.wrist.quaternion.slerp(_avIkW, 1 - railW);
      }
      if (climbing && balW > 0.002) {
        // Свободная рука отведена в сторону-назад и чуть согнута в локте, как у бегуна на вираже
        _avEuler.set(-0.3 + 0.12 * cTuck, 0, -0.62 - 0.42 * cOver + 0.16 * cLand);
        _avProcS.setFromEuler(_avEuler);
        _avEuler.set(0.62 + 0.3 * cOver, 0, 0);
        _avProcE.setFromEuler(_avEuler);
        armL.shoulder.quaternion.slerp(_avProcS, balW);
        armL.elbow.quaternion.slerp(_avProcE, balW);
        armL.wrist.quaternion.slerp(_avIdQ, balW);
      }

      // Уворот: левая рука отпускает черенок и раскидывается в сторону для баланса
      if (dodgeK > 0.002) {
        if (dodgeDir > 0) {
          // Уход вправо: левая рука раскидывается влево-вверх для баланса
          _avEuler.set(-0.25, 0.12, -1.28 * dodgeK, 'XYZ');
          _avProcS.setFromEuler(_avEuler);
          _avEuler.set(0.22, 0, 0, 'XYZ');
        } else {
          // Уход влево: левая рука выбрасывается вперёд, прикрывая корпус
          _avEuler.set(0.95 * dodgeK, 0, -0.3 * dodgeK, 'XYZ');
          _avProcS.setFromEuler(_avEuler);
          _avEuler.set(0.55 * dodgeK, 0, 0, 'XYZ');
        }
        _avProcE.setFromEuler(_avEuler);
        armL.shoulder.quaternion.slerp(_avProcS, dodgeK);
        armL.elbow.quaternion.slerp(_avProcE, dodgeK);
        armL.wrist.quaternion.slerp(_avIdQ, dodgeK);
      }
      // Укус: левая рука бросает черенок и хватается за живот, пока герой сворачивается от боли
      const clutchT = !climbing && !hasQteDodge ? clamp(painK * 0.95 + tuckK * 0.75 + landK * 0.35, 0, 1) : 0;
      clutchCur += (clutchT - clutchCur) * (1 - Math.exp(-stepDt * 20));
      if (clutchCur > 0.002) {
        armL.shoulder.quaternion.slerp(_bellyS, clutchCur);
        armL.elbow.quaternion.slerp(_bellyE, clutchCur * 0.92);
      } else {
        clutchCur = 0;
      }

      loadSand.visible = !!st.sandLoaded && !st.poopLoaded;
      loadPoop.visible = !!st.poopLoaded;
      // Яйцо на штыке: едет по лезвию в сторону наклона, как на риге у камеры
      avatarEgg.visible = !!st.carriedEgg && !st.poopLoaded;
      if (avatarEgg.visible) {
        const eg = clamp(st.eggTilt || 0, -1.2, 1.2);
        avatarEgg.position.x = 0.2 * eg;
        avatarEgg.rotation.z = -0.55 * eg;
        avatarEgg.rotation.x = -0.1 * Math.abs(eg);
      }

      // Видимые повреждения: после первого укуса грязь, царапины и пластырь, после второго бинт и прореха
      const dmg = st.damage || 0;
      dmg1.visible = dmg >= 1;
      faceDmg.visible = dmg >= 1;
      dmg2.visible = dmg >= 2;

      // Крен корпуса: уворот QTE в сторону шага (сильный) или короткий наклон p.leanT
      let wantTilt;
      if (hasQteDodge) {
        wantTilt = -dodgeDir * 0.12 * dodgeK;
      } else {
        const oldDodge = st.dodgeT > 0 ? clamp(st.dodgeT / 0.22, 0, 1) : 0;
        wantTilt = (st.dodgeSide || 1) * 0.38 * oldDodge;
      }
      tiltZ += (wantTilt - tiltZ) * (1 - Math.exp(-stepDt * 26));

      // Селфи-режим: герой позирует перед камерой у морды спящего крокодила.
      // Позы заданы таблицей SELFIE_POSES, лопаты в руках нет: она спрятана на всё время селфи,
      // а голова в каждой позе сама доворачивается в сторону объектива.
      const selfieTgt = st.selfieK ? clamp(st.selfieK, 0, 1) : 0;
      selfieCur += (selfieTgt - selfieCur) * (1 - Math.exp(-stepDt * 9));
      if (Math.abs(selfieCur - selfieTgt) < 0.002) selfieCur = selfieTgt;
      const sk = selfieCur;
      if (sk > 0.002) {
        const sp = (((st.selfiePose | 0) % AV_SELFIE_POSES) + AV_SELFIE_POSES) % AV_SELFIE_POSES;
        const look = 0.5 - 0.5 * Math.cos(time * 2.2);
        const sway = Math.sin(time * 2.1) * 0.05;
        const lerpA = (a, b, k) => a + (b - a) * k;
        const pd = SELFIE_POSES[sp](look, sway);
        upper.rotation.x = lerpA(upper.rotation.x, pd.u[0], sk);
        upper.rotation.y = lerpA(upper.rotation.y, pd.u[1], sk);
        upper.rotation.z = lerpA(upper.rotation.z, pd.u[2], sk);
        head.rotation.x = lerpA(head.rotation.x, pd.h[0], sk);
        head.rotation.y = lerpA(head.rotation.y, pd.h[1], sk);
        head.rotation.z = lerpA(head.rotation.z, pd.h[2], sk);
        legL.hip.rotation.x = lerpA(legL.hip.rotation.x, pd.ll[0], sk);
        legL.hip.rotation.z = lerpA(legL.hip.rotation.z, pd.ll[1], sk);
        legL.knee.rotation.x = lerpA(legL.knee.rotation.x, pd.ll[2], sk);
        legR.hip.rotation.x = lerpA(legR.hip.rotation.x, pd.lr[0], sk);
        legR.hip.rotation.z = lerpA(legR.hip.rotation.z, pd.lr[1], sk);
        legR.knee.rotation.x = lerpA(legR.knee.rotation.x, pd.lr[2], sk);
        _avEuler.set(pd.ls[0], pd.ls[1], pd.ls[2], 'XYZ');
        _avProcS.setFromEuler(_avEuler);
        _avEuler.set(pd.le, 0, 0, 'XYZ');
        _avProcE.setFromEuler(_avEuler);
        armL.shoulder.quaternion.slerp(_avProcS, sk);
        armL.elbow.quaternion.slerp(_avProcE, sk);
        armL.wrist.quaternion.slerp(_avIdQ, sk);
        if (!pd.keepR) {
          _avEuler.set(pd.rs[0], pd.rs[1], pd.rs[2], 'XYZ');
          _avProcS.setFromEuler(_avEuler);
          _avEuler.set(pd.re, 0, 0, 'XYZ');
          _avProcE.setFromEuler(_avEuler);
          armR.shoulder.quaternion.slerp(_avProcS, sk);
          armR.elbow.quaternion.slerp(_avProcE, sk);
          armR.wrist.quaternion.slerp(_avIdQ, sk);
        }
        // В селфи-режиме лопату убираем из рук: герой позирует без неё
        shovel.visible = false;
        // Герой смотрит в камеру: голова доворачивается в сторону объектива
        if (st.lookAt) {
          const la = st.lookAt;
          const dx = la.x - st.x;
          const dy = la.y - 1.45;
          const dz = la.z - st.z;
          const cy = Math.cos(st.yaw);
          const sy = Math.sin(st.yaw);
          const xl = dx * cy - dz * sy;
          const zl = dx * sy + dz * cy;
          const yawTo = clamp(Math.atan2(-xl, -zl), -1.2, 1.2);
          const pitchTo = clamp(Math.atan2(dy, Math.hypot(xl, zl) || 1), -0.6, 0.85);
          const lk = sk * (pd.lookK === undefined ? 1 : pd.lookK);
          head.rotation.y = lerpA(head.rotation.y, clamp(yawTo - upper.rotation.y, -1.15, 1.15), lk);
          head.rotation.x = lerpA(head.rotation.x, clamp(pitchTo - upper.rotation.x * 0.8, -0.65, 0.85), lk);
        }
      }

      // Смерть: смертельный укус отбрасывает героя кубарем, тело летит и падает на песок
      // по рэгдоллу (см. ragStep/ragApply выше), а здесь остаётся лужа крови и оторванные
      // крокодилами части. Полёт и приземление идут в темпе st.deathT (слоу-мо учтено).
      if (st.dead) {
        deathSide = st.deathSide || 1;
        const dt0 = st.deathT || 0;
        const airT = KNOCK_AIR;
        // Лужа крови: растекается после падения и растёт по мере того, как героя рвут на части
        const tear = clamp(st.tearK || 0, 0, 1);
        const poolK = easeOut(clamp((dt0 - airT) / 0.5, 0, 1));
        bloodPool.visible = dt0 > airT - 0.06;
        bloodPool.position.set(st.x, 0.028, st.z);
        bloodPool.scale.setScalar(0.35 + 0.85 * poolK + 0.75 * tear);
      } else {
        bloodPool.visible = false;
        armL.shoulder.position.copy(AV_BASE.armL);
        armR.shoulder.position.copy(AV_BASE.armR);
        legL.hip.position.copy(AV_BASE.legL);
        legR.hip.position.copy(AV_BASE.legR);
        head.position.copy(AV_BASE.head);
        const bob = Math.abs(Math.sin(phase)) * 0.045 * moveK;
        const lift = st.lift || 0;
        const bx = Math.sin(st.yaw);
        const bz = Math.cos(st.yaw);
        // Живое ожидание: перенос веса с ноги на ногу и маленькие шаги на месте
        const sideStep = Math.sin(time * 0.72 + 0.3) * 0.055 * idle + Math.sin(time * 1.9) * 0.018 * fidget;
        const fwdStep = Math.cos(time * 0.58) * 0.04 * idle;
        let px = st.x + Math.cos(st.yaw) * sideStep - bx * fwdStep;
        let pz = st.z - bx * sideStep - bz * fwdStep;
        // Сочность удара: замах откатывает вес назад, спуск швыряет корпус вперёд на шаг-выпад
        px -= bx * swingStep * lungeAmp;
        pz -= bz * swingStep * lungeAmp;
        // В боковом выпаде вес уходит в сторону уворота, а не только в крен
        px += Math.cos(st.yaw) * dodgeDir * 0.12 * dodgeK;
        pz -= Math.sin(st.yaw) * dodgeDir * 0.12 * dodgeK;
        // Контратака: короткий выпад к пасти на замахе и лёгкий дожим на проводке
        if (qteCounter) {
          const t = st.swingT;
          const inK = clamp(t / SHOVEL.hitTime, 0, 1);
          const outK = clamp((t - SHOVEL.hitTime) / Math.max(0.001, SHOVEL.duration - SHOVEL.hitTime), 0, 1);
          const ctrStep = 0.62 * easeOut(inK) * (1 - 0.45 * easeInOut(outK));
          const fy = st.yaw + qteAim;
          px -= Math.sin(fy) * ctrStep;
          pz -= Math.cos(fy) * ctrStep;
        }
        const hop = Math.abs(hitShake) * 0.08 + Math.max(0, Math.sin(time * 2.3)) * 0.025 * fidget;
        // В боковом выпаде корпус заваливается, поэтому приподнимаем модель, чтобы нога не ушла в песок
        const rollLift = 0.11 * Math.abs(Math.sin(tiltZ));
        const crouchHit =
          0.34 * crEff + 0.34 * 0.28 * carryK + 0.24 * hitK * (1 - 0.5 * flyK) + 0.34 * landK + rollLift +
          swingDip * lungeAmp +
          0.05 * Math.max(0, Math.sin(time * 1.15 + 0.4)) * idle;
        const pyBase = -crouchHit + bob + lift + hop + climbDropY;
        const yawR = st.yaw + rootYawClimb + qteAim + 0.18 * hitShake + dodgeDir * 0.42 * dodgeK;
        const rollR = tiltZ + rootRollClimb + 0.07 * Math.sin(time * 0.72 + 0.3) * idle + 0.2 * hitShake;
        if (st.hitT >= 0 && st.hitT < GETUP_T0) {
          // Отлёт от укуса: центр тяжести идёт за игроком (st.x/st.z), а модель
          // откидывается назад вокруг него по дуге, не уходя головой в песок.
          const centerY = 0.9 + pyBase + hitArc;
          root.rotation.set(hitSpin, yawR, rollR);
          _avDeathOff.set(0, 0.9, 0).applyEuler(_avEuler.set(hitSpin, yawR, rollR, 'YXZ'));
          root.position.set(px - _avDeathOff.x, centerY - _avDeathOff.y, pz - _avDeathOff.z);
        } else if (dodgeTuck > 0.001 || dodgeRollK > 0.001) {
          // Кувырок в бок: вращение вокруг центра тяжести с подъёмом на середине оборота
          const rollD = rollR + dodgeRoll;
          const centerY = 0.9 + pyBase + 0.42 * dodgeTuck;
          root.rotation.set(0, yawR, rollD);
          _avDeathOff.set(0, 0.9, 0).applyEuler(_avEuler.set(0, yawR, rollD, 'YXZ'));
          root.position.set(px - _avDeathOff.x, centerY - _avDeathOff.y, pz - _avDeathOff.z);
        } else {
          root.position.set(px, pyBase, pz);
          root.rotation.set(hitSpin, yawR, rollR);
        }
      }
      // Рэгдолл рисуется поверх процедурной позы: в полёте и на песке он главный,
      // после несмертельного укуса плавно уступает место стойке за RAG.getUp секунд.
      if (ragBlend > 0) {
        if (st.dead) ragApply(1, true);
        else ragApply(ragBlend, false);
      } else if (gettingUp) {
        getUpApply(gu, st);
      }
      // Оторванные крокодилами части тела: полёт в пасть, болтанка в челюстях,
      // проглатывание. Идёт после рэгдолла: часть отрывается уже из его позы.
      if (st.dead) updateChunks(st.parts);
    },
  };

  return avatar;
}
