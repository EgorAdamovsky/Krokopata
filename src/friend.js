import * as THREE from 'three';
import { ARENA, SHOVEL, clamp, wrapAngle } from './config.js';

// Друг-оператор и модель самого тиктокера. Оба низкополигональные, в стиле крокодилов.
// Друг бегает рядом с игроком и снимает его со стороны, а модель игрока видна
// только в кадре камеры друга: в первом лице она всегда спрятана.
const POOL = ARENA.pool;
// В бою и на бегу оператор держится сзади-справа, чтобы не лезть под руку,
// а в покое выбегает вперёд-справа и снимает игрока крупным планом.
const BEHIND_RIGHT = 2.2;
const BEHIND_BACK = 2.4;
const FRONT_DIST = 3.6;
const FRONT_ANGLE = 0.58;
// Куда смотрит камера друга относительно игрока: в бою вперёд по взгляду,
// чтобы в кадр попадали крокодилы, а в покое почти на самого игрока.
const BEHIND_LEAD = 0.75;
const FRONT_LEAD = 0.3;
const FRIEND_BOUND = ARENA.playerBound + 0.5;
const FRIEND_FOV = 56;

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.02, flatShading: true, ...opts });
}

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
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
  const hoodie = mat(0x3d5afe);
  const hoodieDark = mat(0x24308a);
  const pants = mat(0x2a2f3d);
  const shoe = mat(0xf4f4f4);
  const hair = mat(0x241a14);
  const dark = mat(0x14161c, { roughness: 0.35 });
  const stick = mat(0x3d424e, { metalness: 0.55, roughness: 0.35 });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xff3b47,
    emissive: 0xff1430,
    emissiveIntensity: 0.2,
    roughness: 0.4,
  });

  // Ноги на шарнирах в бедре
  const legL = new THREE.Group();
  legL.position.set(-0.13, 0.86, 0);
  legL.add(box(0.2, 0.8, 0.22, pants, 0, -0.4, 0));
  legL.add(box(0.22, 0.12, 0.34, shoe, 0, -0.8, -0.05));
  const legR = new THREE.Group();
  legR.position.set(0.13, 0.86, 0);
  legR.add(box(0.2, 0.8, 0.22, pants, 0, -0.4, 0));
  legR.add(box(0.22, 0.12, 0.34, shoe, 0, -0.8, -0.05));
  group.add(legL, legR);

  const upper = new THREE.Group();
  upper.position.set(0, 0.86, 0);
  upper.add(box(0.5, 0.64, 0.3, hoodie, 0, 0.32, 0));
  upper.add(box(0.3, 0.15, 0.3, hoodieDark, 0, 0.66, 0.08));
  upper.add(box(0.34, 0.1, 0.08, hoodieDark, 0, 0.2, -0.15));

  const head = new THREE.Group();
  head.position.set(0, 0.76, 0);
  head.add(box(0.3, 0.32, 0.3, skin, 0, 0.13, 0));
  head.add(box(0.33, 0.12, 0.33, hair, 0, 0.31, 0));
  // Козырёк кепки назад: он же смотрит на игрока, когда друг бежит рядом
  head.add(box(0.26, 0.04, 0.2, hair, 0, 0.27, 0.25));
  head.add(box(0.07, 0.035, 0.02, dark, -0.08, 0.16, -0.155));
  head.add(box(0.07, 0.035, 0.02, dark, 0.08, 0.16, -0.155));
  upper.add(head);

  // Левая рука качается при беге
  const armL = new THREE.Group();
  armL.position.set(-0.31, 0.58, 0);
  armL.add(box(0.15, 0.46, 0.17, hoodie, 0, -0.23, 0));
  armL.add(box(0.13, 0.13, 0.14, skin, 0, -0.51, 0));
  upper.add(armL);

  // Правая рука вытянута вперёд и держит селфи-палку с телефоном
  const armR = new THREE.Group();
  armR.position.set(0.31, 0.58, 0);
  armR.rotation.set(-1.15, 0, 0.18);
  armR.add(box(0.15, 0.46, 0.17, hoodie, 0, -0.23, 0));
  armR.add(box(0.13, 0.13, 0.14, skin, 0, -0.51, 0));
  upper.add(armR);

  // Селфи-палка и телефон перед другом
  upper.add(box(0.035, 0.56, 0.035, stick, 0.42, 0.68, -0.46));
  const phone = new THREE.Group();
  phone.position.set(0.42, 1.02, -0.46);
  phone.rotation.x = 0.16;
  phone.add(box(0.13, 0.24, 0.028, dark, 0, 0, 0));
  phone.add(box(0.105, 0.2, 0.01, mat(0x4fc3f7, { emissive: 0x2a7fb8, emissiveIntensity: 0.7, roughness: 0.3 }), 0, 0, -0.017));
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.015), ledMat);
  led.position.set(0.04, 0.1, 0.02);
  phone.add(led);
  upper.add(phone);

  group.add(upper);
  shadowed(group);
  scene.add(group);

  // Камера друга смотрит со стороны на игрока. Она в группе, поэтому едет вместе с ним.
  const camera = new THREE.PerspectiveCamera(FRIEND_FOV, 9 / 16, 0.08, 320);
  camera.position.set(0.42, 1.98, -0.52);
  group.add(camera);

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
    recording: false,
    _ready: false,

    // Поставить друга на место у игрока (старт ролика, возврат в меню)
    snapTo(px, pz, yaw, fk = 0, frontAngle = FRONT_ANGLE) {
      targetSpot(px, pz, yaw, this.side, fk, frontAngle, _spot);
      if (!spotValid(_spot.x, _spot.z)) {
        targetSpot(px, pz, yaw, -this.side, fk, frontAngle, _spot);
        if (spotValid(_spot.x, _spot.z)) this.side = -this.side;
        else clampToArena(_spot.x, _spot.z, _spot);
      }
      this.x = _spot.x;
      this.z = _spot.z;
      this.vx = 0;
      this.vz = 0;
      this.sideCooldown = 0;
      this.yaw = Math.atan2(-(px - this.x), -(pz - this.z));
      this.phase = 0;
      this.moveK = 0;
      this.frontK = fk;
      this._ready = true;
      group.position.set(this.x, 0, this.z);
      group.rotation.y = this.yaw;
    },

    update(dt, time, info) {
      // В меню и катсценах оператор не светится, играет только в дубле
      const visible = info.mode !== 'title' && info.mode !== 'cutscene';
      group.visible = visible;
      if (!visible) {
        this.recording = false;
        this._ready = false;
        return;
      }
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

      // Куда встать: сзади-справа или впереди-справа. У забора или бассейна меняем сторону,
      // а если некуда совсем, аккуратно прижимаемся к арене.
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

      if (moveDt > 0) {
        const dx = _spot.x - this.x;
        const dz = _spot.z - this.z;
        const dist = Math.hypot(dx, dz);
        const maxSpeed = dist > 7 ? 8.6 : 5.6;
        const want = clamp(dist * 3.3, 0, maxSpeed);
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
      const wantYaw = yawPlayer + wrapAngle(yawMove - yawPlayer) * runK * 0.45;
      this.yaw += wrapAngle(wantYaw - this.yaw) * (1 - Math.exp(-stepDt * 9));

      // Ноги, руки, лёгкое покачивание
      const moveTarget = clamp(speed / 4.2, 0, 1);
      this.moveK += (moveTarget - this.moveK) * (1 - Math.exp(-stepDt * 8));
      if (stepDt > 0) this.phase += stepDt * (3.0 + speed * 1.55);
      const swing = Math.sin(this.phase) * 0.62 * this.moveK;
      legL.rotation.x = swing;
      legR.rotation.x = -swing;
      armL.rotation.x = -swing * 0.75;
      upper.position.y = 0.86 + Math.abs(Math.sin(this.phase)) * 0.05 * this.moveK;
      upper.rotation.x = -0.06 - 0.1 * this.moveK;
      upper.rotation.z = Math.sin(this.phase) * 0.04 * this.moveK;
      phone.rotation.z = Math.sin(time * 1.3) * 0.05 + Math.sin(this.phase) * 0.03 * this.moveK;

      this.recording = !!p.recording;
      ledMat.emissiveIntensity = this.recording ? (Math.sin(time * 9) > -0.15 ? 2.8 : 0.3) : 0.12;

      group.position.set(this.x, 0, this.z);
      group.rotation.y = this.yaw;
      group.updateMatrixWorld(true);

      // Камера друга: на уровне поднятого телефона, с ручной тряской и лёгким наклоном.
      // В бою смотрит на игрока и вперёд по его взгляду, чтобы в кадр попадали крокодилы,
      // а в покое наводится почти на самого игрока.
      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      const cr = clamp(p.crouch || 0, 0, 1);
      const lead = info.dead ? 0.3 : BEHIND_LEAD + (FRONT_LEAD - BEHIND_LEAD) * fk;
      const lookX = p.x + fwdX * lead + Math.sin(time * 7.1) * 0.04 + Math.sin(time * 12.7 + 1.3) * 0.014 + clamp(this.vx, -6, 6) * 0.03;
      const lookY = 1.06 - cr * 0.38 + Math.sin(time * 8.3 + 0.7) * 0.032 + Math.sin(time * 15.1) * 0.011;
      const lookZ = p.z + fwdZ * lead + Math.sin(time * 6.1 + 2.1) * 0.04 + clamp(this.vz, -6, 6) * 0.03;
      camera.lookAt(lookX, lookY, lookZ);
      camera.rotateZ(Math.sin(time * 1.7) * 0.016 + Math.sin(this.phase) * 0.035 * this.moveK + clamp(speed / 8, 0, 1) * 0.02);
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
  const hoodie = mat(0xffc233);
  const hoodieDark = mat(0xd98a12);
  const pants = mat(0x2f4a7a);
  const shoe = mat(0xf5f5f5);
  const cap = mat(0xe63946);
  const hair = mat(0x2a1d15);
  const dark = mat(0x15171d);
  const steel = mat(0x8a9099, { metalness: 0.55, roughness: 0.42 });
  const wood = mat(0xa9743f);
  const sandMat = mat(0xe3c27a);
  const poopMat = mat(0x6b4a2b);

  // Ноги: бедро-шарнир, внутри колено-шарнир с голенью
  const makeLeg = (sideX) => {
    const hip = new THREE.Group();
    hip.position.set(sideX, 0.82, 0);
    const thigh = box(0.19, 0.42, 0.2, pants, 0, -0.21, 0);
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    knee.add(box(0.17, 0.38, 0.18, pants, 0, -0.19, 0));
    knee.add(box(0.2, 0.11, 0.32, shoe, 0, -0.38, -0.05));
    hip.add(knee);
    root.add(hip);
    return { hip, knee };
  };
  const legL = makeLeg(-0.12);
  const legR = makeLeg(0.12);

  // Корпус на шарнире в поясе
  const upper = new THREE.Group();
  upper.position.set(0, 0.82, 0);
  root.add(upper);

  upper.add(box(0.46, 0.56, 0.27, hoodie, 0, 0.28, 0));
  upper.add(box(0.34, 0.12, 0.3, hoodieDark, 0, 0.56, 0.05));
  upper.add(box(0.26, 0.14, 0.06, hoodieDark, 0, 0.12, -0.15));
  // Белые шнурки капюшона
  upper.add(box(0.03, 0.16, 0.02, shoe, -0.06, 0.42, -0.14));
  upper.add(box(0.03, 0.16, 0.02, shoe, 0.06, 0.42, -0.14));

  const head = new THREE.Group();
  head.position.set(0, 0.62, 0);
  head.add(box(0.28, 0.3, 0.28, skin, 0, 0.15, 0));
  // Кепка задом наперёд: козырёк смотрит назад
  head.add(box(0.31, 0.11, 0.31, cap, 0, 0.32, 0));
  head.add(box(0.24, 0.035, 0.2, cap, 0, 0.29, 0.24));
  head.add(box(0.29, 0.1, 0.08, hair, 0, 0.2, 0.13));
  // Глаза, сросшиеся брови и ухмылка (всё на передней грани головы)
  head.add(box(0.065, 0.045, 0.02, dark, -0.07, 0.185, -0.148));
  head.add(box(0.065, 0.045, 0.02, dark, 0.07, 0.185, -0.148));
  head.add(box(0.2, 0.035, 0.02, dark, 0, 0.235, -0.148));
  head.add(box(0.09, 0.025, 0.02, mat(0x8c2f2f), 0, 0.07, -0.148));
  upper.add(head);

  // Руки: плечо-шарнир с кистью на конце
  const makeArm = (sideX) => {
    const arm = new THREE.Group();
    arm.position.set(sideX, 0.5, 0);
    arm.add(box(0.14, 0.44, 0.16, hoodie, 0, -0.22, 0));
    arm.add(box(0.13, 0.13, 0.14, skin, 0, -0.5, 0));
    upper.add(arm);
    return arm;
  };
  const armL = makeArm(-0.3);
  const armR = makeArm(0.3);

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
  loadSand.add(box(0.42, 0.14, 0.12, sandMatHeaped, 0, 1.12, 0.1));
  loadSand.add(box(0.26, 0.11, 0.12, sandMatTop, -0.06, 1.21, 0.1));
  loadSand.add(box(0.2, 0.1, 0.11, sandMatTop, 0.1, 1.2, 0.095));
  const loadPoop = new THREE.Group();
  loadPoop.add(box(0.38, 0.15, 0.13, poopMatGloss, 0, 1.1, 0.1));
  loadPoop.add(box(0.24, 0.13, 0.13, poopMat, -0.03, 1.2, 0.1));
  loadPoop.add(box(0.14, 0.12, 0.12, poopMat, 0.05, 1.28, 0.1));
  loadSand.visible = false;
  loadPoop.visible = false;
  shovel.add(loadSand, loadPoop);
  upper.add(shovel);

  shadowed(root);
  scene.add(root);

  let crouchCur = 0;
  let moveK = 0;
  let swingCur = -1;
  let armScaleY = 1;
  let carryCurA = 0;
  let armLZ = -0.1;
  let armLX = 0;
  let tiltZ = 0;
  let deathSide = 1;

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
  const AV = {
    // Покой: держит за D-рукоять перед собой, черенок на правом плече, штык торчит вверх за головой.
    // Все позы подобраны по кропу 9:16 из-за спины-справа: штык целиком в кадре и не режется краем.
    rest: avPose(0.5, 0.62, 0.1, 0.5, 0.8, 0.33, 0.15, 0.3, -0.94),
    // Груз на штыке: лопата стоит рядом на весу, штык вверх лицом к камере, песок не сыплется
    carry: avPose(0.41, 0.725, -0.38, 0.08, 0.95, -0.28, 0.2, 0.2, -0.95),
    // Замах: лопата отведена вверх-вправо, как бита перед ударом, штык у верхнего края кадра
    windup: avPose(0.725, 0.932, 0.124, 0.75, 0.55, 0.36, 0.3, 0.55, -0.78),
    // Удар сверху вниз плашмя: штык летит по диагонали вниз-вправо, вбивая цель в песок
    strike: avPose(0.06, 0.02, -0.70, 0.25, -0.8, -0.55, 0, -0.6, 0.8),
    // Проводка: штык уходит ещё ниже по той же диагонали, до самой земли
    follow: avPose(0.03, -0.17, -0.70, 0.4, -0.78, -0.48, 0, -0.6, 0.8),
    // Копание: замах штыком вверх и тычок в песок
    digUp: avPose(0.30, 0.295, -0.81, 0.0, 0.25, -0.97, 0, 0.97, 0.25),
    digDown: avPose(0.205, -0.06, -0.77, -0.12, -0.55, -0.83, 0, -0.83, 0.55),
  };
  const AV_GRIP = new THREE.Vector3(0, -1.03, 0);
  const AV_SHOULDER_R = new THREE.Vector3(0.3, 0.5, 0);
  const AV_DOWN = new THREE.Vector3(0, -1, 0);
  const _avPos = new THREE.Vector3();
  const _avQuat = new THREE.Quaternion();
  const _avHand = new THREE.Vector3();
  const _avDir = new THREE.Vector3();
  const _avArmQ = new THREE.Quaternion();

  const avatar = {
    group: root,

    reset() {
      crouchCur = 0;
      moveK = 0;
      swingCur = -1;
      armScaleY = 1;
      carryCurA = 0;
      armLZ = -0.1;
      armLX = 0;
      tiltZ = 0;
      deathSide = 1;
      armR.quaternion.identity();
      armR.scale.set(1, 1, 1);
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);
    },

    update(dt, time, st) {
      // Модель всегда идёт в ногу с игроком, даже когда спрятана от первого лица
      const stepDt = clamp(dt, 0, 0.1);
      const crT = clamp(st.crouch || 0, 0, 1);
      crouchCur += (crT - crouchCur) * (1 - Math.exp(-stepDt * 12));
      if (Math.abs(crouchCur - crT) < 0.003) crouchCur = crT;

      const moveTarget = clamp(st.speedFactor || 0, 0, 1);
      moveK += (moveTarget - moveK) * (1 - Math.exp(-stepDt * 10));
      const phase = st.bobPhase || 0;
      const stride = Math.sin(phase) * 0.68 * moveK;

      // Присед: бёдра вперёд, колени назад, корпус ниже
      const hipBase = 0.95 * crouchCur;
      const kneeBase = -1.75 * crouchCur;
      const hipRSwing = st.swingT >= 0 && st.swingT < SHOVEL.hitTime ? 0.25 : stride;
      legL.hip.rotation.x = hipBase - stride;
      legR.hip.rotation.x = hipBase + hipRSwing;
      legL.knee.rotation.x = kneeBase + 0.35 * Math.max(0, -stride) * moveK + 0.5 * crouchCur;
      legR.knee.rotation.x = kneeBase + 0.35 * Math.max(0, hipRSwing) * moveK + 0.5 * crouchCur;

      // Корпус наклоняется вперёд на бегу и в приседе
      upper.rotation.x = -(0.08 * moveK + 0.3 * crouchCur);
      upper.rotation.z = Math.sin(phase) * 0.04 * moveK;
      head.rotation.x = 0.06 * crouchCur - 0.04 * moveK;
      head.rotation.y = Math.sin(time * 0.9) * 0.12;

      // Лопата: покой, груз на штыке, замах, рубящий удар сверху вниз и копание
      const carryT = st.sandLoad > 0.05 || st.poopLoaded ? 1 : 0;
      carryCurA += (carryT - carryCurA) * (1 - Math.exp(-stepDt * 10));
      let poseA = AV.rest;
      let poseB = AV.rest;
      let blend = 0;
      if (st.swingT >= 0) {
        const t = st.swingT;
        // Те же фазы, что и у лопаты от первого лица: замах, спуск, проводка, возврат
        const tWind = SHOVEL.hitTime - 0.09;
        const tHit = SHOVEL.hitTime;
        const tFollow = tHit + 0.09;
        if (t < tWind) {
          poseA = AV.rest;
          poseB = AV.windup;
          blend = easeOut(clamp(t / tWind, 0, 1));
        } else if (t < tHit) {
          const k = clamp((t - tWind) / (tHit - tWind), 0, 1);
          poseA = AV.windup;
          poseB = AV.strike;
          blend = k * k;
        } else if (t < tFollow) {
          poseA = AV.strike;
          poseB = AV.follow;
          blend = easeOut(clamp((t - tHit) / (tFollow - tHit), 0, 1));
        } else {
          poseA = AV.follow;
          poseB = AV.rest;
          blend = easeInOut(clamp((t - tFollow) / (SHOVEL.duration - tFollow), 0, 1));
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
      _avPos.lerpVectors(poseA.pos, poseB.pos, blend);
      _avQuat.slerpQuaternions(poseA.quat, poseB.quat, blend);
      shovel.position.copy(_avPos);
      shovel.quaternion.copy(_avQuat);

      // Правая рука держится за D-рукоять и тянется за лопатой
      _avHand.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(_avQuat).add(_avPos);
      _avDir.copy(_avHand).sub(AV_SHOULDER_R);
      const reach = _avDir.length() || 0.001;
      _avDir.multiplyScalar(1 / reach);
      _avArmQ.setFromUnitVectors(AV_DOWN, _avDir);
      const armK = 1 - Math.exp(-stepDt * (st.swingT >= 0 ? 30 : 14));
      armR.quaternion.slerp(_avArmQ, armK);
      armScaleY += (clamp(reach / 0.5, 0.5, 1.2) - armScaleY) * armK;
      armR.scale.set(1, armScaleY, 1);

      // Левая рука: мах на бегу, баланс при замахе и ударе
      let wantLX = stride * 0.55 - 0.04;
      let wantLZ = -0.1;
      if (st.swingT >= 0) {
        const k = clamp(st.swingT / SHOVEL.duration, 0, 1);
        const hitK = SHOVEL.hitTime / SHOVEL.duration;
        const w = k < hitK ? k / hitK : 1 - (k - hitK) / (1 - hitK);
        wantLX = -0.25 - 0.55 * w;
        wantLZ = -0.1 - 0.62 * w;
      } else if (st.digT >= 0) {
        wantLX = 0.35;
        wantLZ = -0.2;
      }
      armLX += (wantLX - armLX) * (1 - Math.exp(-stepDt * 14));
      armLZ += (wantLZ - armLZ) * (1 - Math.exp(-stepDt * 14));
      armL.rotation.set(armLX, 0, armLZ);

      loadSand.visible = !!st.sandLoaded && !st.poopLoaded;
      loadPoop.visible = !!st.poopLoaded;

      // QTE-уворот: корпус кренится в сторону шага (dodgeT здесь это p.leanT)
      const dodgeK = st.dodgeT > 0 ? clamp(st.dodgeT / 0.22, 0, 1) : 0;
      const wantTilt = (st.dodgeSide || 1) * 0.38 * dodgeK;
      tiltZ += (wantTilt - tiltZ) * (1 - Math.exp(-stepDt * 18));

      // Смерть: заваливается набок
      if (st.dead) {
        deathSide = st.deathSide || 1;
        const k = easeInOut(clamp((st.deathT || 0) / 0.85, 0, 1));
        root.position.set(st.x, -0.25 * k, st.z);
        root.rotation.set(0, st.yaw, deathSide * 1.42 * k);
      } else {
        const bob = Math.abs(Math.sin(phase)) * 0.045 * moveK;
        root.position.set(st.x, -0.34 * crouchCur + bob, st.z);
        root.rotation.set(0, st.yaw, tiltZ);
      }
    },
  };

  return avatar;
}
