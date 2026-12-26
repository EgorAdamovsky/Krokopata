import * as THREE from 'three';
import { ARENA, SHOVEL, clamp, wrapAngle } from './config.js';
import { mergeRigid } from './batch.js';

// Друг-оператор и модель самого тиктокера. Оба собраны из округлых форм
// (капсулы, сферы, цилиндры) в том же стилизованном духе, что и крокодилы.
// Друг бегает рядом с игроком и снимает его со стороны, а модель игрока видна
// только в кадре камеры друга: в первом лице она всегда спрятана.
const POOL = ARENA.pool;
// В бою и на бегу оператор держится сзади-справа, чтобы не лезть под руку
// и не толкаться в кадре, а в покое выбегает вперёд-справа и снимает крупным планом.
const BEHIND_RIGHT = 2.8;
const BEHIND_BACK = 3.0;
const FRONT_DIST = 4.2;
const FRONT_ANGLE = 0.58;
// Куда смотрит камера друга относительно игрока: в бою вперёд по взгляду,
// чтобы в кадр попадали крокодилы, а в покое почти на самого игрока.
const BEHIND_LEAD = 0.75;
const FRONT_LEAD = 0.3;
// На вступительном перелазе герой лезет через пролёт левее центрального столба,
// а оператор бежит следом за ним и забирается в вольер тем же пролётом (см. beginClimb в game.js).
const FRIEND_BOUND = ARENA.playerBound + 0.5;
const FRIEND_FOV = 56;
// Гибель героя в записи: друг пятится, ругается по чату, бежит к забору, а если
// за ним погнался крокодил, оборачивается и получает укус. Телефон падает на песок.
export const DEATH = {
  shockT: 0.75,    // друг в шоке пятится и снимает упавшего героя
  runSpeed: 4.9,   // бежит к забору
  catchDist: 4.3,  // крокодил подобрался, друг замирает и оборачивается
  chaseSpeed: 7.4, // скорость крокодила, который погнался за оператором
  fallT: 0.55,     // телефон падает на песок
  fadeT: 0.6,      // затемнение в конце записи
  escapeEnd: 4.4,  // конец записи, если друг убежал
  eatenEnd: 7.0,   // конец записи, если друга съели (обычно обрывается раньше, после укуса)
};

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
const _fallCam = new THREE.Vector3();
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
  const L2 = 0.29;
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

// Двухзвенная IK: ставит кисть в target (координаты корпуса), локоть отводит в сторону полюса.
function solveArm(arm, target, poleX, poleY, poleZ) {
  const sx = arm.shoulder.position.x;
  const sy = arm.shoulder.position.y;
  const sz = arm.shoulder.position.z;
  _ikDir.set(target.x - sx, target.y - sy, target.z - sz);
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
  scene.add(group);

  // Камера друга смотрит со стороны на игрока. Она в группе, поэтому едет вместе с ним.
  const camera = new THREE.PerspectiveCamera(FRIEND_FOV, 9 / 16, 0.08, 320);
  camera.position.set(0.42, 1.98, -0.52);
  group.add(camera);
  // Рабочее положение телефона в руке: после падения камеры в гибели его возвращаем сюда
  const CAM_HOME = new THREE.Vector3(0.42, 1.98, -0.52);

  const _spot = { x: 0, z: 0 };

  const friend = {
    group,
    camera,
    ledMat,
    x: ARENA.playerStart.x + BEHIND_RIGHT,
    z: ARENA.playerStart.z + BEHIND_BACK,
    yaw: Math.PI / 2,
    vx: 0,
    vz: 0,
    side: 1,
    sideCooldown: 0,
    phase: 0,
    moveK: 0,
    frontK: 0,
    // Насколько оператор сейчас в режиме селфи, наведён на крокодила и напуган близкой пастью
    selfieK: 0,
    aimK: 0,
    fearK: 0,
    recording: false,
    _ready: false,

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
      this.yaw = Math.atan2(-(px - this.x), -(pz - this.z));
      this.phase = 0;
      this.moveK = 0;
      this.frontK = fk;
      this.selfieK = 0;
      this.aimK = 0;
      this.fearK = 0;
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
      solveArm(armR, STICK_GRIP, 1.0, -0.8, 0.3);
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
      }
      group.visible = info.mode !== 'cutscene';
      const p = info;
      const frontAngle = info.frontAngle || FRONT_ANGLE;
      if (!this._ready) this.snapTo(p.x, p.z, p.yaw, 0, frontAngle);

      const stepDt = clamp(dt, 0, 0.1);
      const moveDt = info.frozen ? 0 : stepDt;

      // В покое выбегает снимать лицо, при движении и опасности уходит за спину.
      // На паузе и в отчёте остаётся там, где его застали.
      if (!info.frozen) {
        const wantFront = info.front ? 1 : 0;
        const fkRate = wantFront > this.frontK ? 3.2 : 4.2;
        this.frontK += (wantFront - this.frontK) * (1 - Math.exp(-stepDt * fkRate));
        if (Math.abs(this.frontK - wantFront) < 0.004) this.frontK = wantFront;
      }
      const fk = this.frontK;
      // Скриптовое движение: оператор повторяет путь, заданный игрой (перелаз следом за героем,
      // финальное убегание). Тогда позицию, разворот и скорость берём как есть, без поиска точки.
      const follow = info.follow || null;

      // Куда встать: сзади-справа или впереди-справа. У забора или бассейна меняем сторону,
      // а если некуда совсем, аккуратно прижимаемся к арене.
      // От опасного крокодила рядом с героем или самим оператором он отбегает в сторону.
      const danger = !follow ? info.danger || null : null;
      let evading = false;
      if (!follow) {
        targetSpot(p.x, p.z, p.yaw, this.side, fk, frontAngle, _spot);
        if (this.sideCooldown > 0) this.sideCooldown = Math.max(0, this.sideCooldown - stepDt);
        if (!spotValid(_spot.x, _spot.z) && this.sideCooldown <= 0) {
          targetSpot(p.x, p.z, p.yaw, -this.side, fk, frontAngle, _spot);
          if (spotValid(_spot.x, _spot.z)) {
            this.side = -this.side;
            this.sideCooldown = 0.8;
          } else {
            targetSpot(p.x, p.z, p.yaw, this.side, fk, frontAngle, _spot);
            clampToArena(_spot.x, _spot.z, _spot);
          }
        }
        if (danger) {
          const tdx = _spot.x - danger.x;
          const tdz = _spot.z - danger.z;
          const td = Math.hypot(tdx, tdz) || 0.01;
          const safe = 4.0;
          if (td < safe) {
            _spot.x = danger.x + (tdx / td) * safe;
            _spot.z = danger.z + (tdz / td) * safe;
            clampToArena(_spot.x, _spot.z, _spot);
            evading = true;
          }
          const md = Math.hypot(this.x - danger.x, this.z - danger.z);
          if (md < 4.4) evading = true;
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
        const maxSpeed = evading ? 8.8 : dist > 7 ? 8.6 : 5.6;
        const want = clamp(dist * (evading ? 4.6 : 3.3), 0, maxSpeed);
        let dvx = 0;
        let dvz = 0;
        if (dist > 0.04 && want > 0.05) {
          dvx = (dx / dist) * want;
          dvz = (dz / dist) * want;
        }
        const accel = 1 - Math.exp(-moveDt * 7.5);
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

      // Смотрит на игрока, а на бегу чуть доворачивается по ходу движения
      const speed = Math.hypot(this.vx, this.vz);
      const yawPlayer = Math.atan2(-(p.x - this.x), -(p.z - this.z));
      const yawMove = Math.atan2(-this.vx, -this.vz);
      const runK = clamp((speed - 1.2) / 3.5, 0, 1);
      const wantYaw = follow && typeof follow.yaw === 'number'
        ? follow.yaw
        : yawPlayer + wrapAngle(yawMove - yawPlayer) * runK * 0.45;
      this.yaw += wrapAngle(wantYaw - this.yaw) * (1 - Math.exp(-stepDt * (follow ? 14 : 9)));

      // Перелаз оператора следом за героем: те же фазы, что у героя, но без лопаты
      const opClimbRaw = follow && typeof follow.climb === 'number' ? follow.climb : -1;
      const opClimbing = opClimbRaw >= 0;
      const oc = opClimbing ? clamp(opClimbRaw, 0, 1) : 0;
      const oGrab = opClimbing ? Math.sin(Math.PI * clamp(oc / 0.26, 0, 1)) : 0;
      const oPull = opClimbing ? Math.sin(Math.PI * clamp((oc - 0.14) / 0.42, 0, 1)) : 0;
      const oRoll = opClimbing ? Math.sin(Math.PI * clamp((oc - 0.44) / 0.42, 0, 1)) : 0;
      const oDrop = opClimbing ? Math.sin(Math.PI * clamp((oc - 0.8) / 0.2, 0, 1)) : 0;
      const oRollTwist = opClimbing ? Math.sin(Math.PI * clamp((oc - 0.44) / 0.42, 0, 1)) : 0;

      // Ноги, руки, лёгкое покачивание
      const moveTarget = clamp(speed / 4.2, 0, 1);
      this.moveK += (moveTarget - this.moveK) * (1 - Math.exp(-stepDt * 8));
      if (stepDt > 0) this.phase += stepDt * (3.0 + speed * 1.55);
      const swing = Math.sin(this.phase) * 0.62 * this.moveK;
      if (opClimbing) {
        const kick = Math.sin(oc * 36) * 0.16 * (oGrab + oPull * 0.6);
        legL.hip.rotation.x = 0.62 * oGrab + 1.5 * oPull + 1.15 * oRoll + 0.34 * oDrop + kick;
        legR.hip.rotation.x = 0.5 * oGrab + 0.22 * oPull + 1.42 * oRoll + 0.42 * oDrop - kick;
        legL.knee.rotation.x = -1.05 * oGrab - 1.85 * oPull - 1.2 * oRoll - 0.78 * oDrop;
        legR.knee.rotation.x = -1.15 * oGrab - 0.4 * oPull - 0.85 * oRoll - 0.62 * oDrop;
        // Левая рука цепляется за верх забора на подтягивании и отводится в сторону на перекате
        armL.shoulder.rotation.set(
          -1.25 * oGrab - 1.5 * oPull - 0.6 * oRoll + 0.3 * oDrop,
          0,
          -0.1 - 0.4 * oRoll,
        );
        armL.elbow.rotation.x = 0.38 + 0.55 * oGrab + 0.5 * oPull;
      } else {
        legL.hip.rotation.x = swing;
        legR.hip.rotation.x = -swing;
        legL.knee.rotation.x = -0.08 - 0.5 * Math.max(0, -swing / 0.62);
        legR.knee.rotation.x = -0.08 - 0.5 * Math.max(0, swing / 0.62);
        armL.shoulder.rotation.set(-swing * 0.75, 0, -0.1);
        armL.elbow.rotation.x = 0.38 + 0.25 * Math.abs(swing);
      }
      // Правая рука всё время держит рукоять палки: кисть приходит точно в STICK_GRIP
      solveArm(armR, STICK_GRIP, 1.0, -0.8, 0.3);
      upper.position.y = 0.86 + Math.abs(Math.sin(this.phase)) * 0.05 * this.moveK * (opClimbing ? 0.3 : 1);
      upper.rotation.x =
        -0.06 - 0.1 * this.moveK - 0.22 * oGrab - 0.18 * oPull - 0.88 * oRoll + 0.14 * oDrop;
      upper.rotation.y = 0.42 * oRollTwist;
      upper.rotation.z = Math.sin(this.phase) * 0.04 * this.moveK + 0.1 * oRollTwist;
      head.rotation.set(
        -0.32 * oGrab - 0.22 * oPull + 0.14 * oRoll,
        Math.sin(time * 0.8) * 0.08,
        0,
      );
      phone.rotation.z = Math.sin(time * 1.3) * 0.05 + Math.sin(this.phase) * 0.03 * this.moveK;

      this.recording = !!p.recording;
      ledMat.emissiveIntensity = this.recording ? (Math.sin(time * 9) > -0.15 ? 2.8 : 0.3) : 0.12;

      const bodyY = opClimbing && follow ? follow.lift || 0 : 0;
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
        this.selfieK += (selfieWant - this.selfieK) * (1 - Math.exp(-stepDt * 3.4));
        if (Math.abs(this.selfieK - selfieWant) < 0.003) this.selfieK = selfieWant;
      }
      const selfie = this.selfieK;
      // Цель-крокодил: на бросок и замах камера наводится резко и подъезжает ближе
      const aim = !follow ? info.aim || null : null;
      const aimK = aim ? clamp(aim.k || 0, 0, 1) : 0;
      const dangerNear = !follow && info.danger && !info.front ? 1 : 0;
      this.aimK += (aimK - this.aimK) * (1 - Math.exp(-stepDt * 6.5));
      this.fearK += (dangerNear - this.fearK) * (1 - Math.exp(-stepDt * 4.5));
      const ak = clamp(this.aimK, 0, 1);
      const fear = clamp(this.fearK, 0, 1);
      // Когда герой лезет наверх, оператор чуть поднимает телефон, чтобы видеть его поверх жерди
      const bounce = Math.abs(Math.sin(this.phase)) * 0.05 * this.moveK;
      camera.position.set(
        CAM_HOME.x + selfie * 0.12 + Math.sin(time * 2.3) * 0.012,
        CAM_HOME.y + clamp(lift * 0.26, 0, 0.45) + selfie * 0.24 + bounce + Math.sin(time * 1.9) * 0.008,
        CAM_HOME.z - selfie * 0.66,
      );
      const lead = info.dead ? 0.3 : climbing ? 0.02 : BEHIND_LEAD + (FRONT_LEAD - BEHIND_LEAD) * fk;
      // Рука дрожит: медленный дрейф, мелкая дрожь и быстрая тряска, когда рядом пасть
      const shake = 1 + ak * 0.9 + fear * 0.8;
      let lookX = p.x + fwdX * lead
        + Math.sin(time * 7.1) * 0.04 * shake + Math.sin(time * 12.7 + 1.3) * 0.014 * shake
        + Math.sin(time * 23.3 + 0.4) * 0.01 * ak
        + clamp(this.vx, -6, 6) * 0.03;
      let lookY = 1.06 - cr * 0.38 + lift * 1.02
        + Math.sin(time * 8.3 + 0.7) * 0.032 * shake + Math.sin(time * 15.1) * 0.011 * shake;
      let lookZ = p.z + fwdZ * lead
        + Math.sin(time * 6.1 + 2.1) * 0.04 * shake
        + Math.sin(time * 24.7 + 1.9) * 0.01 * ak
        + clamp(this.vz, -6, 6) * 0.03;
      if (aim && ak > 0.01) {
        lookX = mix(lookX, aim.x + Math.sin(time * 21.1) * 0.05 * ak, ak);
        lookY = mix(lookY, aim.y + Math.sin(time * 18.3 + 0.6) * 0.035 * ak, ak);
        lookZ = mix(lookZ, aim.z + Math.sin(time * 19.7 + 1.2) * 0.05 * ak, ak);
      }
      if (selfie > 0.01) {
        // Селфи: взгляд уходит между лицом оператора и героем, оба в кадре
        const faceX = this.x - Math.sin(this.yaw) * 0.02;
        const faceZ = this.z - Math.cos(this.yaw) * 0.02;
        const faceY = 1.56 + Math.sin(time * 1.6) * 0.02;
        lookX = mix(lookX, faceX, selfie * 0.42);
        lookY = mix(lookY, faceY, selfie * 0.4);
        lookZ = mix(lookZ, faceZ, selfie * 0.42);
      }
      camera.lookAt(lookX, lookY, lookZ);
      // Наклон от шагов и бега, на наведении и селфи чуть сильнее
      camera.rotateZ(
        Math.sin(time * 1.7) * 0.016 * (1 + ak) +
        Math.sin(this.phase) * 0.035 * this.moveK +
        clamp(speed / 8, 0, 1) * 0.02 +
        Math.sin(time * 13.1) * 0.008 * ak +
        selfie * Math.sin(time * 2.1) * 0.03,
      );
      // Зум: покой и селфи шире, на крокодиле и броске камера подъезжает ближе
      const wantFov = mix(FRIEND_FOV + selfie * 10 + fear * 6, 43, ak * 0.85);
      if (Math.abs(camera.fov - wantFov) > 0.02) {
        camera.fov += (wantFov - camera.fov) * (1 - Math.exp(-stepDt * 7));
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
  const gloveMat = mat(0xf3b23a);
  const gloveDark = mat(0xb97a22);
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
    knee.add(taper(0.145, 0.275, 0.16, 0.295, 0.095, shoe, 0, -0.36, -0.05));
    knee.add(box(0.17, 0.05, 0.32, sole, 0, -0.408, -0.055));
    knee.add(box(0.148, 0.022, 0.16, shoeAccent, 0, -0.335, -0.105));
    knee.add(box(0.052, 0.08, 0.035, pantsDark, 0, -0.292, 0.08));
    hip.add(knee);
    root.add(hip);
    return { hip, knee };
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

  // Руки: правая в жёлтой перчатке (как в виде от первого лица), левая открытая
  const armL = makeArm(-1, hoodie, hoodieDark, skin, hoodieDark);
  const armR = makeArm(1, hoodie, hoodieDark, gloveMat, gloveDark);
  upper.add(armL.shoulder, armR.shoulder);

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
  shovel.add(loadSand, loadPoop);
  upper.add(shovel);

  shadowed(root);
  mergeRigidTree(root);
  scene.add(root);

  let moveK = 0;
  let carryCurA = 0;
  let armLZ = -0.1;
  let armLX = 0;
  let armLE = 0.45;
  let tiltZ = 0;
  let deathSide = 1;
  let climbCur = 0;
  let idleCur = 0;
  let clutchCur = 0;
  // Боевая стойка «лопата наготове» и победный подъём лопаты (только для трейлера)
  let readyCur = 0;
  let cheerCur = 0;
  // Поза левой руки «схватился за живот»: перебивает хват за черенок во время укуса
  const _bellyS = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.95, 0, 0.68, 'XYZ'));
  const _bellyE = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.7, 0, 0, 'XYZ'));

  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  // Позы лопаты в координатах корпуса: верх в +Y, лицо героя в -Z, право в +X.
  const avPose = (px, py, pz, dx, dy, dz, nx, ny, nz) => {
    const pos = new THREE.Vector3(px, py, pz);
    const y = new THREE.Vector3(dx, dy, dz).normalize();
    const z = new THREE.Vector3(nx, ny, nz);
    z.addScaledVector(y, -z.dot(y)).normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    const m = new THREE.Matrix4().makeBasis(x, y, z);
    return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(m) };
  };
  // Высота в координатах корпуса: ступни на y = -0.82, плечи на y = 0.5
  // Позы подобраны так, чтобы обе руки физически доставали до черенка: правая всегда на
  // D-рукояти, левая на черенке на 0.62 ниже неё. Раньше герой махал одной рукой, а вторая
  // болталась для баланса, и удар выглядел одноручным.
  const AV = {
    // Покой: держит лопату перед собой двумя руками, штык торчит вверх перед лицом.
    rest: avPose(0.225, 0.649, -0.101, 0.22, 0.93, 0.28, 0.15, 0.3, -0.94),
    // Груз на штыке: лопата на весу перед собой, штык вверх лицом к камере, песок не сыплется.
    carry: avPose(0.077, 0.669, -0.592, 0.03, 0.72, -0.69, 0.1, 0.8, 0.6),
    // Замах: лопата занесена над правым плечом вверх-назад, штык целиком в кадре ролика.
    windup: avPose(0.185, 0.78, 0.316, 0.22, 0.60, 0.77, 0.263, 0.723, -0.639),
    // Верх замаха: лопата проходит над головой штыком вверх, руки на груди. Нужна как
    // промежуточная поза, чтобы замах переходил в удар дугой через верх, а не через спину.
    over: avPose(0.06, 1.25, 0.16, 0.02, 0.98, 0.18, 0.15, 0.2, -0.97),
    // Удар сверху вниз: штык всей плоскостью падает перед героем, руки идут за ним.
    strike: avPose(0.03, -0.086, -0.456, 0.0, -0.72, -0.69, 0, -0.69, 0.72),
    // Проводка: штык плашмя уходит ещё ниже и ближе к земле, вбивая цель в песок.
    follow: avPose(0.03, -0.135, -0.434, 0.0, -0.78, -0.63, 0, -0.63, 0.78),
    // Копание: обе руки на черенке, замах штыком вверх и тычок в песок.
    digUp: avPose(0.06, 0.494, -0.564, 0.03, 0.45, -0.89, 0, 0.89, 0.45),
    digDown: avPose(0.05, -0.089, -0.46, 0.0, -0.85, -0.53, 0, -0.53, 0.85),
    // Перелаз через забор: лопата поднята над плечом, чтобы не цеплялась за жерди.
    climb: avPose(0.42, 0.86, 0.02, 0.42, 0.86, 0.28, 0.2, 0.25, -0.95),
    // Бросок груза: замах с лопатой за правым плечом и хлёсткий выброс штыка вперёд-вверх.
    throwWind: avPose(0.36, 0.64, 0.12, 0.34, 0.62, 0.7, 0.42, 0.42, -0.8),
    throwFling: avPose(-0.06, 0.54, -0.56, 0.0, 0.42, -0.9, 0, 0.9, 0.42),
    // Победа: лопата поднята высоко над головой, как кубок
    cheer: avPose(0.2, 1.12, 0.02, 0.04, 1, 0.14, 0.25, 0.1, -0.96),
  };
  const AV_GRIP = new THREE.Vector3(0, -1.03, 0);
  const AV_GRIP_L = new THREE.Vector3(0, -0.62, 0);
  // Замах через верх и удар. Позы заданы через точку правого хвата (G) и направление
  // черенка (D): лопата ставится так, чтобы D-рукоять пришлась точно в кисть, а не
  // уехала за спину. Плоскость штыка лежит в плоскости удара (нормаль вправо, +X),
  // поэтому сбоку и в кадре оператора штык видно плашмя, а не ребром.
  const avPoseG = (gx, gy, gz, dx, dy, dz, nx, ny, nz) => {
    const d = new THREE.Vector3(dx, dy, dz).normalize();
    const pos = new THREE.Vector3(gx, gy, gz).addScaledVector(d, -AV_GRIP.y * SHOVEL_K);
    const z = new THREE.Vector3(nx, ny, nz);
    z.addScaledVector(d, -z.dot(d)).normalize();
    const x = new THREE.Vector3().crossVectors(d, z);
    return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, d, z)) };
  };
  const AV_SW = {
    // Замах: черенок через правое плечо вверх-назад-вправо, штык над плечом, обе кисти впереди
    windup: avPoseG(0.14, 0.40, -0.20, 0.45, 0.62, 0.64, 1, 0, 0),
    // Верх дуги: штык поднят перед героем чуть выше головы и наклонён вперёд
    over: avPoseG(0.04, 0.44, -0.20, 0.10, 0.52, -0.85, 1, 0, 0),
    // Контакт: штык всей плоскостью перед героем на уровне головы крокодила
    strike: avPoseG(0.04, 0.44, -0.20, 0, -0.30, -0.954, 1, 0, 0),
    // Проводка: штык уходит ниже и влево, вбивая цель в песок
    follow: avPoseG(0.0225, 0.4125, -0.2065, -0.10, -0.50, -0.86, 1, 0, 0),
  };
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
  const _avEuler = new THREE.Euler();

  const avatar = {
    group: root,

    reset() {
      moveK = 0;
      carryCurA = 0;
      armLZ = -0.1;
      armLX = 0;
      armLE = 0.45;
      tiltZ = 0;
      deathSide = 1;
      climbCur = 0;
      idleCur = 0;
      clutchCur = 0;
      readyCur = 0;
      cheerCur = 0;
      // YXZ: сначала поворот по направлению героя, затем кувырок вокруг его поперечной оси
      root.rotation.order = 'YXZ';
      dmg1.visible = false;
      dmg2.visible = false;
      faceDmg.visible = false;
      armL.shoulder.rotation.set(0, 0, armLZ);
      armL.elbow.rotation.set(armLE, 0, 0);
      armR.shoulder.quaternion.identity();
      armR.elbow.quaternion.identity();
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);
    },

    update(dt, time, st) {
      // Модель всегда идёт в ногу с игроком, даже когда спрятана от первого лица
      const stepDt = clamp(dt, 0, 0.1);
      const crT = clamp(st.crouch || 0, 0, 1);
      const climbRaw = typeof st.climb === 'number' ? st.climb : -1;
      const climbing = climbRaw >= 0;
      // Фазы перелаза по прогрессу u: хват, подтягивание, перекат через жердь, соскок
      const cu = climbing ? clamp(climbRaw, 0, 1) : -1;
      const grabK = climbing ? Math.sin(Math.PI * clamp(cu / 0.26, 0, 1)) : 0;
      const pullK = climbing ? Math.sin(Math.PI * clamp((cu - 0.14) / 0.42, 0, 1)) : 0;
      const rollK = climbing ? Math.sin(Math.PI * clamp((cu - 0.44) / 0.42, 0, 1)) : 0;
      const dropK = climbing ? Math.sin(Math.PI * clamp((cu - 0.8) / 0.2, 0, 1)) : 0;
      const rollPhase = climbing ? clamp((cu - 0.44) / 0.42, 0, 1) : 0;
      const rollTwist = Math.sin(Math.PI * rollPhase);

      // Уворот QTE: герой приседает и кренится в сторону шага, затем выпрямляется
      const hasQteDodge = typeof st.qteDodgeT === 'number' && st.qteDodgeT >= 0;
      const dodgeDir = st.qteDodgeDir || st.dodgeSide || 1;
      let dodgeK = 0;
      if (hasQteDodge) {
        const dk = clamp(st.qteDodgeT / 0.42, 0, 1);
        dodgeK = Math.sin(Math.PI * Math.min(1, dk * 1.08));
      }
      const climbT = climbing ? Math.sin(Math.PI * cu) : 0;
      climbCur += (climbT - climbCur) * (1 - Math.exp(-stepDt * 24));
      if (Math.abs(climbCur - climbT) < 0.002) climbCur = climbT;
      const ck = climbCur;
      const crEff = climbing ? 0 : clamp(crT + 0.44 * dodgeK, 0, 1);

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

      // Присед: бёдра вперёд, колени назад, корпус ниже.
      // Перелаз по фазам: хват с поджатыми ногами, левое колено на жердь, перекат, соскок с амортизацией.
      const hipBase = 0.95 * crEff;
      const kneeBase = -1.75 * crEff;
      const hipRSwing = st.swingT >= 0 && st.swingT < SHOVEL.hitTime ? 0.25 : stride;
      const kick = climbing ? Math.sin(cu * 38) * 0.16 * (grabK + pullK * 0.6) : 0;
      const hipLClimb = 0.62 * grabK + 1.5 * pullK + 1.15 * rollK + 0.34 * dropK + kick;
      const hipRClimb = 0.5 * grabK + 0.22 * pullK + 1.42 * rollK + 0.42 * dropK - kick;
      // В покое герой переминается с ноги на ногу: бёдра и колени живут в своём ритме
      const shiftL = 0.075 * Math.sin(time * 1.15 + 0.4) * idle + 0.035 * Math.sin(time * 2.3) * fidget;
      const shiftR = 0.075 * Math.sin(time * 1.15 + 0.4) * idle - 0.035 * Math.sin(time * 2.3) * fidget;
      legL.hip.rotation.x = hipBase - stride + hipLClimb + shiftL;
      legR.hip.rotation.x = hipBase + hipRSwing + hipRClimb + shiftR;
      const kneeClimbL = -1.05 * grabK - 1.85 * pullK - 1.2 * rollK - 0.78 * dropK;
      const kneeClimbR = -1.15 * grabK - 0.4 * pullK - 0.85 * rollK - 0.62 * dropK;
      // На бегу колено подгибается у ноги, которая уходит назад, а не у передней
      const runBendL = -0.58 * Math.max(0, stride / 0.68) * moveK;
      const runBendR = -0.58 * Math.max(0, -hipRSwing / 0.68) * moveK;
      // Топает носком и подгибает колени, когда стоит: поза не выглядит замороженной
      const tapL = 0.12 * Math.max(0, Math.sin(time * 2.6 + 0.5)) * fidget;
      const tapR = 0.12 * Math.max(0, Math.sin(time * 2.6 + 2.1)) * fidget;
      legL.knee.rotation.x = kneeBase + 0.5 * crEff + kneeClimbL + runBendL - tapL;
      legR.knee.rotation.x = kneeBase + 0.5 * crEff + kneeClimbR + runBendR - tapR;

      // Укус: герой сгибается от боли, поджимается в комок и отлетает назад кубарем.
      // Сначала рывок и сворачивание, затем полный оборот назад по дуге и приземление на корточки.
      let hitK = 0;
      let hitShake = 0;
      let painK = 0;
      let flyK = 0;
      let tuckK = 0;
      let hitSpin = 0;
      let hitArc = 0;
      let landK = 0;
      if (st.hitT >= 0) {
        const h = clamp(st.hitT / 0.5, 0, 1);
        const decay = Math.pow(1 - h, 1.2);
        hitK = decay;
        hitShake = Math.sin(st.hitT * 62) * decay;
        // Первые доли секунды: резко складывается пополам от боли
        painK = Math.sin(Math.PI * clamp(h / 0.62, 0, 1));
        // Полёт кубарем: полный оборот назад, дуга вверх и мягкое приземление
        flyK = clamp((h - 0.06) / 0.74, 0, 1);
        tuckK = Math.sin(Math.PI * flyK);
        hitSpin = Math.PI * 2 * easeInOut(flyK);
        hitArc = 0.72 * Math.sin(Math.PI * flyK);
        landK = h > 0.8 ? Math.sin(Math.PI * clamp((h - 0.8) / 0.2, 0, 1)) : 0;
      }
      // Колени в полёте подтягиваются к груди, на приземлении пружинят
      const tuckHip = 1.15 * tuckK + 0.28 * painK;
      const tuckKnee = -1.55 * tuckK - 0.5 * painK - 0.85 * landK;
      legL.hip.rotation.x += tuckHip;
      legR.hip.rotation.x += tuckHip * 0.86;
      legL.knee.rotation.x += tuckKnee;
      legR.knee.rotation.x += tuckKnee * 0.9;

      // Корпус наклоняется вперёд на бегу, в приседе и на перелазе.
      // На замахе герой откидывается чуть назад, на ударе плашмя подаётся вперёд всем телом.
      let swingLean = 0;
      let swingTwist = 0;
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
        } else if (t < tHit) {
          const k = (t - tWind) / (tHit - tWind);
          swingLean = 0.10 - 0.40 * k * k;
          // Удар: плечи разворачиваются влево-вперёд, вкладывая вес корпуса в штык
          swingTwist = -0.28 + 0.50 * k * k;
        } else if (t < tFollow) {
          const k = (t - tHit) / (tFollow - tHit);
          swingLean = -0.30 * (1 - 0.3 * k);
          swingTwist = 0.22 * (1 - 0.25 * k);
        } else {
          const w = easeInOut(clamp((t - tFollow) / (SHOVEL.duration - tFollow), 0, 1));
          swingLean = -0.21 * (1 - w);
          swingTwist = 0.165 * (1 - w);
        }
      }
      // Бросок груза: короткий замах с поворотом плеч и хлёсткий выброс лопаты вперёд
      let throwTwist = 0;
      let throwLean = 0;
      if (!climbing && typeof st.throwT === 'number' && st.throwT >= 0) {
        const tt = st.throwT;
        const tW = 0.13;
        const tF = 0.27;
        const tEnd = 0.5;
        if (tt < tW) {
          const w = easeOut(tt / tW);
          throwTwist = -0.42 * w;
          throwLean = 0.08 * w;
        } else if (tt < tF) {
          const k = (tt - tW) / (tF - tW);
          throwTwist = -0.42 + 0.95 * k * k;
          throwLean = 0.08 - 0.3 * k * k;
        } else {
          const w = easeInOut(clamp((tt - tF) / (tEnd - tF), 0, 1));
          throwTwist = 0.53 * (1 - w);
          throwLean = -0.22 * (1 - w);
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
      // Перелаз: хват с прогибом, рывок вверх, кувырок через жердь и пружинистый соскок
      const climbLean = -0.26 * grabK - 0.22 * pullK - 0.95 * rollK + 0.2 * dropK;
      const climbSwing = Math.sin(cu * Math.PI * 4) * 0.16 * (pullK + rollK);
      upper.rotation.x =
        -(0.08 * moveK + 0.3 * crEff + 0.34 * ck) +
        swingLean +
        climbLean +
        throwLean +
        0.24 * dodgeK -
        0.95 * painK -
        0.7 * tuckK +
        0.32 * hitK -
        0.3 * landK -
        0.12 * rk +
        0.11 * vk +
        0.045 * Math.sin(time * 5.4) * vk +
        0.035 * Math.sin(time * 1.05) * idle +
        0.022 * Math.sin(phase * 2) * moveK;
      upper.rotation.y =
        swingTwist + throwTwist + 0.42 * rollTwist + climbSwing - dodgeDir * 0.34 * dodgeK +
        0.34 * rk +
        0.09 * Math.sin(time * 2.7) * vk +
        0.075 * Math.sin(time * 0.48) * idle -
        0.11 * Math.sin(phase) * moveK;
      upper.rotation.z =
        Math.sin(phase) * 0.04 * moveK +
        0.1 * rollTwist +
        Math.sin(time * 0.9) * 0.055 * idle + Math.sin(time * 1.7) * 0.02 * fidget -
        dodgeDir * 0.32 * dodgeK +
        hitShake * 0.3;
      head.rotation.x =
        0.06 * crEff - 0.04 * moveK - 0.38 * grabK - 0.3 * pullK + 0.18 * rollK -
        0.36 * hitK - 0.45 * painK - 0.3 * tuckK + 0.07 * rk - 0.28 * vk +
        0.05 * Math.sin(time * 3.1) * vk + 0.04 * Math.sin(time * 1.3) * idle;
      // В покое герой оглядывается: медленный обзор по сторонам плюс быстрый любопытный доворот
      head.rotation.y =
        Math.sin(time * 0.9) * 0.12 +
        Math.sin(time * 0.52) * 0.3 * idle +
        Math.sin(time * 1.37 + 0.6) * 0.16 * fidget +
        climbSwing * 0.6 +
        dodgeDir * 0.38 * dodgeK -
        0.2 * rk +
        0.12 * Math.sin(time * 2.2) * vk +
        0.07 * Math.sin(phase) * moveK;
      head.rotation.z =
        hitShake * 0.28 + Math.sin(time * 0.6 + 1.1) * 0.06 * idle + 0.07 * Math.sin(time * 1.55) * fidget;

      // Лопата: покой, груз на штыке, замах, рубящий удар сверху вниз, копание и перелаз
      const carryT = st.sandLoad > 0.05 || st.poopLoaded ? 1 : 0;
      carryCurA += (carryT - carryCurA) * (1 - Math.exp(-stepDt * 10));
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
        // Бросок: замах за плечо, хлёсткий выброс вперёд-вверх и возврат к покою
        const tt = st.throwT;
        const tW = 0.13;
        const tF = 0.27;
        const tEnd = 0.5;
        if (tt < tW) {
          poseA = AV.rest;
          poseB = AV.throwWind;
          blend = easeOut(clamp(tt / tW, 0, 1));
        } else if (tt < tF) {
          poseA = AV.throwWind;
          poseB = AV.throwFling;
          blend = Math.pow(clamp((tt - tW) / (tF - tW), 0, 1), 0.8);
        } else {
          poseA = AV.throwFling;
          poseB = AV.rest;
          blend = easeInOut(clamp((tt - tF) / (tEnd - tF), 0, 1));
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
      // На перекате лопата уходит вперёд и вниз, на соскоке и в покое чуть покачивается
      _avPos.y += 0.09 * rollK + 0.04 * dropK - 0.05 * hitK + Math.sin(time * 2.1) * 0.018 * idle + 0.03 * Math.sin(time * 1.25) * fidget;
      // Победная лопата подпрыгивает в такт ликованию
      _avPos.y += Math.abs(Math.sin(time * 5.4)) * 0.075 * vk;
      // На бегу лопата подпрыгивает и покачивается в такт шагам
      _avPos.y += 0.016 * Math.sin(phase * 2 + 0.7) * moveK;
      _avPos.z -= 0.24 * rollK + 0.1 * hitK;
      _avPos.x -= 0.16 * rollK + 0.09 * hitK + 0.025 * Math.sin(time * 0.7) * idle + 0.012 * Math.sin(phase) * moveK;
      shovel.position.copy(_avPos);
      // Лопата тоже живая: слегка покачивается и подрагивает в такт ожиданию и укусу
      _avEuler.set(
        0.035 * Math.sin(time * 1.4) * idle + 0.12 * hitShake + 0.035 * Math.sin(phase) * moveK,
        0.03 * Math.sin(time * 0.9 + 0.7) * idle + 0.03 * Math.sin(phase * 2 + 0.5) * moveK,
        0.05 * Math.sin(time * 1.1 + 0.4) * idle + 0.16 * hitShake + 0.03 * Math.sin(phase * 2) * moveK,
        'XYZ'
      );
      _avProcS.setFromEuler(_avEuler);
      shovel.quaternion.copy(_avQuat).multiply(_avProcS);

      // Правая рука держится за D-рукоять: локоть сам сгибается, кисть приходит точно в хват
      _avHand.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(_avQuat).add(_avPos);
      solveArm(armR, _avHand, 1.0, -0.65, 0.25);

      // Левая рука тоже на черенке, выше правой: удар двуручный и в кадре друга.
      _avHandL.copy(AV_GRIP_L).multiplyScalar(SHOVEL_K).applyQuaternion(_avQuat).add(_avPos);
      solveArm(armL, _avHandL, -1.0, -0.65, 0.25);
      _avIkS.copy(armL.shoulder.quaternion);
      _avIkE.copy(armL.elbow.quaternion);

      // Процедурная левая рука нужна только для перелаза: хват забора и мах для баланса.
      // На земле обе руки на лопате, поэтому IK-хват плавно уступает ей место по мере перелаза.
      let wantLX = stride * 0.55 - 0.04;
      let wantLZ = -0.1;
      let wantLE = 0.42 + 0.25 * Math.abs(stride);
      if (ck > 0.02) {
        // Левая рука по фазам перелаза: тянется к жерди, подтягивает, отталкивает и балансирует
        const cw = grabK + pullK + rollK + dropK || 1;
        const gN = grabK / cw;
        const pN = pullK / cw;
        const rN = rollK / cw;
        const dN = dropK / cw;
        wantLX = -2.75 * gN - 2.05 * pN - 1.0 * rN - 0.55 * dN;
        wantLZ = -0.16 * gN - 0.2 * pN + 0.24 * rN - 0.28 * dN;
        wantLE = 0.32 * gN + 1.05 * pN + 0.55 * rN + 0.7 * dN;
      }
      const armLK = 1 - Math.exp(-stepDt * 14);
      armLX += (wantLX - armLX) * armLK;
      armLZ += (wantLZ - armLZ) * armLK;
      armLE += (wantLE - armLE) * armLK;
      if (ck > 0.001) {
        _avEuler.set(armLX, 0, armLZ);
        _avProcS.setFromEuler(_avEuler);
        armL.shoulder.quaternion.slerpQuaternions(_avIkS, _avProcS, ck);
        _avEuler.set(armLE, 0, 0);
        _avProcE.setFromEuler(_avEuler);
        armL.elbow.quaternion.slerpQuaternions(_avIkE, _avProcE, ck);
      }

      // Укус: левая рука бросает черенок и хватается за живот, пока герой сворачивается от боли
      const clutchT = !climbing ? clamp(painK * 0.95 + tuckK * 0.75 + landK * 0.35, 0, 1) : 0;
      clutchCur += (clutchT - clutchCur) * (1 - Math.exp(-stepDt * 20));
      if (clutchCur > 0.002) {
        armL.shoulder.quaternion.slerp(_bellyS, clutchCur);
        armL.elbow.quaternion.slerp(_bellyE, clutchCur * 0.92);
      } else {
        clutchCur = 0;
      }

      loadSand.visible = !!st.sandLoaded && !st.poopLoaded;
      loadPoop.visible = !!st.poopLoaded;

      // Видимые повреждения: после первого укуса грязь, царапины и пластырь, после второго бинт и прореха
      const dmg = st.damage || 0;
      dmg1.visible = dmg >= 1;
      faceDmg.visible = dmg >= 1;
      dmg2.visible = dmg >= 2;

      // Крен корпуса: уворот QTE в сторону шага (сильный) или короткий наклон p.leanT
      let wantTilt;
      if (hasQteDodge) {
        wantTilt = -dodgeDir * 0.48 * dodgeK;
      } else {
        const oldDodge = st.dodgeT > 0 ? clamp(st.dodgeT / 0.22, 0, 1) : 0;
        wantTilt = (st.dodgeSide || 1) * 0.38 * oldDodge;
      }
      tiltZ += (wantTilt - tiltZ) * (1 - Math.exp(-stepDt * 20));

      // Смерть: смертельный укус отбрасывает героя назад кубарем, он делает полтора оборота
      // и остаётся лежать на спине
      if (st.dead) {
        deathSide = st.deathSide || 1;
        const dt0 = st.deathT || 0;
        const k = clamp(dt0 / 0.95, 0, 1);
        const flyT = clamp(dt0 / 0.8, 0, 1);
        const fly = easeOut(flyT);
        // 2.5 оборота: полный кувырок назад и приземление плашмя на спину (угол 2.5π = лежит горизонтально)
        const spin = Math.PI * 2.5 * easeOut(flyT);
        const arc = 0.78 * Math.sin(Math.PI * flyT);
        const bx = Math.sin(st.yaw);
        const bz = Math.cos(st.yaw);
        const D = 1.9;
        root.position.set(st.x - bx * D * (1 - fly), 0.1 * easeInOut(k) + arc, st.z - bz * D * (1 - fly));
        root.rotation.set(spin, st.yaw, deathSide * 0.14 * Math.sin(k * Math.PI));
      } else {
        const bob = Math.abs(Math.sin(phase)) * 0.045 * moveK;
        const lift = st.lift || 0;
        const bx = Math.sin(st.yaw);
        const bz = Math.cos(st.yaw);
        // Живое ожидание: перенос веса с ноги на ногу и маленькие шаги на месте
        const sideStep = Math.sin(time * 0.72 + 0.3) * 0.055 * idle + Math.sin(time * 1.9) * 0.018 * fidget;
        const fwdStep = Math.cos(time * 0.58) * 0.04 * idle;
        let px = st.x + Math.cos(st.yaw) * sideStep - bx * fwdStep;
        let pz = st.z - bx * sideStep - bz * fwdStep;
        const hop = Math.abs(hitShake) * 0.09 + Math.max(0, Math.sin(time * 2.3)) * 0.025 * fidget;
        const crouchHit = 0.34 * crEff + 0.26 * hitK * (1 - 0.55 * flyK) + 0.3 * landK + 0.05 * Math.max(0, Math.sin(time * 1.15 + 0.4)) * idle;
        let py = -crouchHit + bob + lift + hop;
        // Отлёт от укуса: модель стартует с прежнего места и по дуге прилетает в новую точку игрока
        if (st.hitT >= 0) {
          const back = 1.55 * (1 - easeOut(flyK));
          px -= bx * back;
          pz -= bz * back;
          py += hitArc;
        }
        root.position.set(px, py, pz);
        root.rotation.set(
          hitSpin - 0.26 * rollTwist,
          st.yaw + 0.34 * rollTwist + 0.12 * Math.sin(cu * Math.PI * 2) * pullK + 0.18 * hitShake + dodgeDir * 0.38 * dodgeK,
          tiltZ + 0.2 * rollTwist + 0.12 * ck + 0.07 * Math.sin(time * 0.72 + 0.3) * idle + 0.2 * hitShake
        );
      }
    },
  };

  return avatar;
}
