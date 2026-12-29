import * as THREE from 'three';
import { clamp, lerp, easeInOut, easeOutCubic, SHOVEL, SAND } from './config.js';
import { mergeRigid } from './batch.js';

const SHOVEL_SCALE = 0.58;
const SAND_DUR = SAND.throwDur;

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Поза лопаты в пространстве камеры: куда смотрит черенок (к штыку) и куда смотрит лицо штыка.
 * Модель лопаты: +Y вдоль черенка к штыку, +Z лицевая сторона штыка, D-рукоять на y = -1.04.
 */
function makePose(px, py, pz, dx, dy, dz, nx, ny, nz) {
  const pos = new THREE.Vector3(px, py, pz);
  const y = new THREE.Vector3(dx, dy, dz).normalize();
  const z = new THREE.Vector3(nx, ny, nz);
  z.addScaledVector(y, -z.dot(y)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(m) };
}

// Ключевые позы. Подбирались так, чтобы штык не закрывал прицел и был виден сбоку-справа.
const POSE = {
  // Спокойная стойка: лопата справа по диагонали, штык выше и левее D-рукояти.
  idle: makePose(0.37, -0.47, -0.56, -0.24, 0.46, -0.85, 0.1, 0.56, 0.82),
  // На весу с грузом: штык поднят почти горизонтально, лицом вверх, песок и говно не сыпятся.
  carry: makePose(0.34, -0.5, -0.54, -0.14, 0.2, -0.97, 0.05, 0.96, 0.28),
  // Замах двуручный: обе перчатки внизу справа на черенке, лопата поднята над правым плечом,
  // широкий штык смотрит в камеру у верхнего правого края.
  windup: makePose(0.395, 0.217, -0.866, 0.16, 0.80, -0.58, 0.12, 0.567, 0.815),
  // Удар: руки с черенка уходят вниз-вперёд, штык дугой сверху через центр падает плашмя
  // перед игроком и немного вниз, оставаясь в кадре.
  strike: makePose(0.201, -0.683, -0.982, -0.20, -0.44, -0.875, -0.30, -0.72, 0.63),
  // Проводка после контакта: штык всей плоскостью вбивает цель в песок ещё ниже.
  strikeLow: makePose(0.173, -0.774, -0.932, -0.22, -0.56, -0.80, -0.30, -0.62, 0.72),
  // Копание: замах перед тычком в землю.
  digUp: makePose(0.34, -0.2, -0.5, -0.12, 0.3, -0.95, 0.1, 0.7, 0.7),
  // Тычок штыком в песок перед собой.
  digDown: makePose(0.22, -0.26, -0.55, -0.15, -0.5, -0.85, 0.1, 0.6, 0.8),
  // Бросок, замах: лопата отведена вправо-вниз, штык с грузом лицом вверх и к камере,
  // чтобы песок или говно были хорошо видны до самого выпуска.
  throwWind: makePose(0.5, -0.36, -0.44, 0.34, 0.34, -0.88, 0.06, 0.94, 0.34),
  // Бросок, хлёст влево-вперёд: штык дугой уходит через центр влево, лицо разворачивается к цели.
  throwFling: makePose(0.3, -0.28, -0.58, -0.74, 0.24, -0.62, 0.12, 0.86, 0.44),
  // Бросок, доводка: штык уже слева, лицо остаётся видно сверху-спереди, без серой тыльной стенки в кадре.
  throwSnap: makePose(0.18, -0.28, -0.56, -0.86, 0.04, -0.5, -0.1, 0.68, 0.55),
  // Бросок, проводка: лопата уходит влево-вниз, корпус развёрнут, затем плавный возврат.
  throwFollow: makePose(0.08, -0.34, -0.52, -0.86, -0.2, -0.46, -0.16, 0.58, 0.56),
};

// Точки хвата в локальных координатах лопаты: правая рука на D-рукояти, левая на черенке.
const GRIP_RIGHT = new THREE.Vector3(0, -1.03, 0.03);
// Левая рука на черенке ближе к штыку: на замахе обе перчатки видны на черенке,
// правая на D-рукояти внизу справа, левая выше, под самым штыком.
const GRIP_LEFT = new THREE.Vector3(0, -0.25, 0.03);

// Плечи в пространстве камеры, откуда тянутся рукава.
const SHOULDER_RIGHT = new THREE.Vector3(0.44, -0.58, 0.02);
const SHOULDER_LEFT = new THREE.Vector3(-0.42, -0.52, 0.0);

export function createViewmodel(camera) {
  const root = new THREE.Group();
  root.name = 'viewmodel';
  camera.add(root);

  // ================= МАТЕРИАЛЫ =================
  // Суровая хозяйственная лопата: тёмная кованая сталь без краски, вытертое дерево, ржавчина и грязь.
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7d5a36, roughness: 0.9, flatShading: true });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x5c4026, roughness: 0.86, flatShading: true });
  const gripDark = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.96, flatShading: true });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x8b9499,
    metalness: 0.58,
    roughness: 0.46,
    flatShading: true,
    emissive: 0x22272a,
    emissiveIntensity: 0.26,
  });
  const steelDark = new THREE.MeshStandardMaterial({
    color: 0x4b5459,
    metalness: 0.5,
    roughness: 0.58,
    flatShading: true,
    emissive: 0x14181a,
    emissiveIntensity: 0.24,
  });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x5f4027, roughness: 1, flatShading: true });
  // Ярче и контрастнее, чтобы говно на штыке читалось даже в сумерках
  const poopMat = new THREE.MeshStandardMaterial({ color: 0x8a5322, roughness: 0.95, flatShading: true, emissive: 0x301a08, emissiveIntensity: 0.45 });
  const poopDark = new THREE.MeshStandardMaterial({ color: 0x5a3415, roughness: 0.98, flatShading: true, emissive: 0x241306, emissiveIntensity: 0.4 });
  const poopLight = new THREE.MeshStandardMaterial({ color: 0xb0732f, roughness: 0.95, flatShading: true, emissive: 0x3a2110, emissiveIntensity: 0.45 });
  const dirtMat = new THREE.MeshStandardMaterial({ color: 0x9a7a4e, roughness: 1, flatShading: true });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf3b23a, roughness: 0.82, flatShading: true });
  const gloveDark = new THREE.MeshStandardMaterial({ color: 0xb97a22, roughness: 0.86, flatShading: true });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xf4c84b, roughness: 0.86, flatShading: true });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe9a87c, roughness: 0.88, flatShading: true });
  const sandLight = new THREE.MeshStandardMaterial({ color: 0xfff0bd, roughness: 1, flatShading: true, emissive: 0x5a4318, emissiveIntensity: 0.4 });
  const sandMid = new THREE.MeshStandardMaterial({ color: 0xf7c96f, roughness: 1, flatShading: true, emissive: 0x4d3712, emissiveIntensity: 0.38 });
  const sandDark = new THREE.MeshStandardMaterial({ color: 0xdea24c, roughness: 1, flatShading: true, emissive: 0x3c2a0e, emissiveIntensity: 0.3 });

  // ================= ЛОПАТА =================
  const shovel = new THREE.Group();
  shovel.scale.setScalar(SHOVEL_SCALE);
  root.add(shovel);

  // Черенок
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 1.5, 8), woodMat);
  shaft.position.y = -0.08;
  shovel.add(shaft);

  // Тёмная обмотка и кольца на черенке
  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.3, 8), gripDark);
  wrap.position.y = -0.2;
  shovel.add(wrap);
  for (const y of [-0.32, -0.2, -0.08]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.016, 8), gripMat);
    ring.position.y = y;
    shovel.add(ring);
  }

  // D-образная рукоять
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.19, 6), gripMat);
    arm.position.set(side * 0.07, -0.945, 0);
    arm.rotation.z = -side * 0.27;
    shovel.add(arm);
  }
  const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.24, 6), gripMat);
  crossbar.rotation.z = Math.PI / 2;
  crossbar.position.y = -1.038;
  shovel.add(crossbar);
  for (const x of [-0.07, 0.07]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.075, 6), gripDark);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(x, -1.038, 0);
    shovel.add(grip);
  }

  // Стакан и хомут
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.27, 8), steelDark);
  socket.position.y = 0.755;
  shovel.add(socket);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.06, 8), steelMat);
  collar.position.y = 0.635;
  shovel.add(collar);
  const collarRib = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.018, 8), steelDark);
  collarRib.position.y = 0.6;
  shovel.add(collarRib);

  // Плечики штыка (широкие, под большую совковую лопату)
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.07, 0.085), steelDark);
  step.position.set(0, 0.89, 0);
  shovel.add(step);

  // Большая совковая лопата: широкий штык с закруглённым носком, бьёт плашмя
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.25, 0);
  bladeShape.lineTo(0.25, 0);
  bladeShape.quadraticCurveTo(0.3, 0.06, 0.31, 0.18);
  bladeShape.quadraticCurveTo(0.33, 0.42, 0.21, 0.58);
  bladeShape.quadraticCurveTo(0.11, 0.7, 0, 0.78);
  bladeShape.quadraticCurveTo(-0.11, 0.7, -0.21, 0.58);
  bladeShape.quadraticCurveTo(-0.33, 0.42, -0.31, 0.18);
  bladeShape.quadraticCurveTo(-0.3, 0.06, -0.25, 0);
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.007,
    bevelSegments: 1,
    curveSegments: 10,
  });
  bladeGeo.translate(0, 0, -0.011);

  // Светлая заточенная кромка вокруг тёмного кованого штыка
  const rimGeo = bladeGeo.clone();
  rimGeo.scale(1.05, 1.026, 0.84);
  rimGeo.translate(0, -0.006, -0.004);
  const bladeRim = new THREE.Mesh(rimGeo, steelMat);
  bladeRim.position.y = 0.9;
  shovel.add(bladeRim);

  const blade = new THREE.Mesh(bladeGeo, steelDark);
  blade.position.y = 0.9;
  shovel.add(blade);

  // Потёртости, ржавые пятна и царапины
  const chipGeo = new THREE.CircleGeometry(1, 8);
  const chipDefs = [
    { x: 0.26, y: 1.08, s: [0.05, 0.078], r: 0.5, mat: rustMat },
    { x: -0.27, y: 1.2, s: [0.04, 0.07], r: -0.4, mat: steelMat },
    { x: 0.12, y: 1.5, s: [0.05, 0.055], r: 1.1, mat: rustMat },
    { x: -0.12, y: 1.07, s: [0.03, 0.052], r: 0.3, mat: steelMat },
    { x: -0.16, y: 1.46, s: [0.034, 0.04], r: 0.9, mat: steelMat },
    { x: 0.2, y: 1.32, s: [0.026, 0.065], r: -0.3, mat: rustMat },
  ];
  for (const def of chipDefs) {
    const chip = new THREE.Mesh(chipGeo, def.mat);
    chip.position.set(def.x, def.y, 0.02);
    chip.scale.set(def.s[0], def.s[1], 1);
    chip.rotation.z = def.r;
    shovel.add(chip);
  }

  // Ребро жёсткости и заклёпки
  const rib = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.3, 0.03), steelDark);
  rib.position.set(0, 1.05, 0.03);
  shovel.add(rib);
  for (const side of [-1, 1]) {
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), steelMat);
    rivet.position.set(side * 0.17, 0.985, 0.035);
    shovel.add(rivet);
    const rivet2 = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), steelMat);
    rivet2.position.set(side * 0.27, 1.1, 0.027);
    shovel.add(rivet2);
  }

  // Налипшая грязь
  const dirtGeo = new THREE.CircleGeometry(1, 9);
  const dirtDefs = [
    { x: 0.2, y: 1.02, s: [0.07, 0.09], r: 0.4 },
    { x: -0.26, y: 1.08, s: [0.04, 0.055], r: -0.5 },
    { x: -0.04, y: 1.56, s: [0.04, 0.045], r: 1.0 },
  ];
  for (const def of dirtDefs) {
    const dirt = new THREE.Mesh(dirtGeo, dirtMat);
    dirt.position.set(def.x, def.y, 0.026);
    dirt.scale.set(def.s[0], def.s[1], 1);
    dirt.rotation.z = def.r;
    shovel.add(dirt);
  }

  // Куча песка на штыке, растёт по мере копания
  const sandHeap = new THREE.Group();
  sandHeap.position.set(0.01, 1.1, 0.085);
  const heapParts = [
    { geo: new THREE.IcosahedronGeometry(0.125, 0), mat: sandMid, pos: [0, 0, 0.02], scale: [1.18, 0.78, 0.5], rot: [0.2, 0.3, 0.1] },
    { geo: new THREE.IcosahedronGeometry(0.08, 0), mat: sandLight, pos: [-0.075, 0.055, 0.035], scale: [1.1, 0.8, 0.55], rot: [0.5, 0.1, 0.6] },
    { geo: new THREE.IcosahedronGeometry(0.085, 0), mat: sandLight, pos: [0.08, 0.035, 0.03], scale: [1.15, 0.75, 0.55], rot: [0.1, 0.5, 0.2] },
    { geo: new THREE.IcosahedronGeometry(0.07, 0), mat: sandDark, pos: [0.015, -0.065, 0.03], scale: [1.2, 0.65, 0.5], rot: [0.3, 0.7, 0.3] },
    { geo: new THREE.IcosahedronGeometry(0.055, 0), mat: sandDark, pos: [-0.09, -0.03, 0.025], scale: [1.1, 0.7, 0.5], rot: [0.6, 0.2, 0.1] },
  ];
  for (const def of heapParts) {
    const part = new THREE.Mesh(def.geo, def.mat);
    part.position.set(def.pos[0], def.pos[1], def.pos[2]);
    part.scale.set(def.scale[0], def.scale[1], def.scale[2]);
    part.rotation.set(def.rot[0], def.rot[1], def.rot[2]);
    sandHeap.add(part);
  }
  shovel.add(sandHeap);

  // Куча говна на штыке (после зачерпывания кучки)
  const poopHeap = new THREE.Group();
  poopHeap.position.set(0.03, 1.02, 0.1);
  const poopParts = [
    { geo: new THREE.IcosahedronGeometry(0.11, 0), mat: poopMat, pos: [0, 0.01, 0.02], scale: [1.2, 0.72, 0.65], rot: [0.3, 0.4, 0.1] },
    { geo: new THREE.IcosahedronGeometry(0.08, 0), mat: poopLight, pos: [-0.085, -0.01, 0.035], scale: [1.1, 0.7, 0.6], rot: [0.5, 0.1, 0.5] },
    { geo: new THREE.IcosahedronGeometry(0.075, 0), mat: poopDark, pos: [0.08, -0.03, 0.03], scale: [1.15, 0.66, 0.6], rot: [0.2, 0.6, 0.2] },
    { geo: new THREE.IcosahedronGeometry(0.06, 0), mat: poopLight, pos: [0.0, 0.09, 0.02], scale: [1.0, 0.8, 0.6], rot: [0.1, 0.2, 0.7] },
    { geo: new THREE.IcosahedronGeometry(0.045, 0), mat: poopMat, pos: [-0.02, 0.16, 0.01], scale: [0.9, 0.85, 0.7], rot: [0.5, 0.3, 0.2] },
  ];
  for (const def of poopParts) {
    const part = new THREE.Mesh(def.geo, def.mat);
    part.position.set(def.pos[0], def.pos[1], def.pos[2]);
    part.scale.set(def.scale[0], def.scale[1], def.scale[2]);
    part.rotation.set(def.rot[0], def.rot[1], def.rot[2]);
    poopHeap.add(part);
  }
  poopHeap.visible = false;
  shovel.add(poopHeap);

  // Точка схода песка и говна с лопаты
  const sandTip = new THREE.Object3D();
  sandTip.position.set(0.015, 1.07, 0.14);
  shovel.add(sandTip);

  // ================= РУКИ =================
  // Рука: перчатка в начале координат, рукав уходит вниз по -Y к плечу. +Y смотрит от плеча к черенку.
  function makeArm(glove, gloveCuff, sleeve, cuffCol) {
    const g = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 6), glove);
    palm.scale.set(1.0, 1.12, 0.98);
    g.add(palm);
    // Пальцы обхватывают черенок спереди (по +Z от ладони)
    for (let i = 0; i < 3; i++) {
      const finger = new THREE.Mesh(new THREE.SphereGeometry(0.04, 7, 5), glove);
      finger.position.set(-0.044 + i * 0.044, 0.03, 0.055);
      finger.scale.set(0.95, 1.25, 0.8);
      g.add(finger);
    }
    const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 7, 5), glove);
    thumb.position.set(-0.075, -0.01, 0.015);
    thumb.scale.set(1.2, 0.72, 1);
    g.add(thumb);
    const cuffBand = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.092, 0.04, 8), gloveCuff);
    cuffBand.position.y = -0.078;
    g.add(cuffBand);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.098, 0.075, 8), sleeve);
    cuff.position.y = -0.12;
    g.add(cuff);
    // Длинный жёлтый рукав до плеча убран: в замахе и при укусе он вылезал в кадр
    // жёлтым цилиндром перед глазами. Короткая манжета у кисти остаётся.
    g.userData.cuffCol = cuffCol;
    return g;
  }

  const armRight = makeArm(gloveMat, gloveDark, sleeveMat, 0);
  const armLeft = makeArm(skinMat, gloveDark, sleeveMat, 1);
  root.add(armRight, armLeft);

  // Короткий след от взмаха: узкая дуга по пути штыка, не закрывает центр экрана
  const smearMat = new THREE.MeshBasicMaterial({
    color: 0xfff0c0,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  // Дуга следов от удара плашмя: от верхнего правого угла вниз к центру, вдоль пути штыка
  const smear = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 26, 1, -1.72, 2.35), smearMat);
  smear.position.set(0.05, -0.02, -0.95);
  smear.renderOrder = 6;
  smear.visible = false;
  root.add(smear);

  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.frustumCulled = false;
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });
  // Сборка лопаты и рук (п.17): детали, которые не двигаются друг относительно друга,
  // склеиваются по материалам в один меш на материал
  for (const g of [shovel, sandHeap, poopHeap, armRight, armLeft]) mergeRigid(g);

  // ================= СОСТОЯНИЕ АНИМАЦИЙ =================
  let swingT = -1;
  let sandT = -1;
  let impactT = -1;
  let impactDur = 0.13;
  let impactAmp = 1;
  let kickT = -1;
  let hurtT = -1;
  let introT = 1;
  let idleTime = 0;
  let heapScale = 0;
  let poopLoaded = false;
  let sneakCur = 0;
  let carryCur = 0;
  let counterT = -1;
  let stinkT = 0;
  let digAnimT = -1;
  let digDur = SAND.digTime;

  // Временные объекты, чтобы не мусорить в кадре
  const _pos = new THREE.Vector3();
  const _qa = new THREE.Quaternion();
  const _twist = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _hand = new THREE.Vector3();
  const _armDir = new THREE.Vector3();

  function blendPose(outPos, outQuat, a, b, k) {
    outPos.lerpVectors(a.pos, b.pos, k);
    outQuat.slerpQuaternions(a.quat, b.quat, k);
  }

  let smearK = -1;
  const _restPos = new THREE.Vector3();
  const _restQuat = new THREE.Quaternion();
  const REST = { pos: _restPos, quat: _restQuat };

  return {
    root,
    shovel,
    sandHeap,
    poopHeap,

    setVisible(v) {
      root.visible = v;
    },

    setPoopLoaded(v) {
      poopLoaded = !!v;
      poopHeap.visible = poopLoaded;
      if (poopLoaded) stinkT = 0;
    },

    reset() {
      swingT = -1;
      sandT = -1;
      impactT = -1;
      kickT = -1;
      hurtT = -1;
      introT = 0;
      idleTime = 0;
      heapScale = 0;
      digAnimT = -1;
      digDur = SAND.digTime;
      sneakCur = 0;
      carryCur = 0;
      counterT = -1;
      poopLoaded = false;
      poopHeap.visible = false;
      stinkT = 0;
      smear.visible = false;
      smearMat.opacity = 0;
      armRight.visible = true;
      armLeft.visible = true;
    },

    startSwing() {
      swingT = 0;
    },

    startSand() {
      sandT = 0;
    },

    startDig(duration = SAND.digTime) {
      digAnimT = 0;
      digDur = Math.max(0.2, duration);
    },

    onHit(crit = false) {
      impactT = 0;
      impactDur = crit ? 0.19 : 0.13;
      impactAmp = crit ? 1.65 : 1;
    },

    onDodge() {
      kickT = 0.24;
    },

    onHurt() {
      hurtT = 0.62;
    },

    getSandOrigin(out) {
      camera.updateMatrixWorld(true);
      root.updateMatrixWorld(true);
      return sandTip.getWorldPosition(out);
    },

    update(dt, state = {}) {
      if (!root.visible) return;
      const speedFactor = state.speedFactor ?? 0;
      const bobPhase = state.bobPhase ?? 0;
      const swayX = clamp(state.swayX ?? 0, -28, 28);
      const swayY = clamp(state.swayY ?? 0, -28, 28);
      const lowHealth = clamp(state.lowHealth ?? 0, 0, 1);
      const sandLoad = state.sandLoad !== undefined ? clamp(state.sandLoad, 0, 1) : 0;
      const sneakTarget = state.sneaking ? clamp(state.sneaking, 0, 1) : 0;
      sneakCur += (sneakTarget - sneakCur) * (1 - Math.exp(-dt * 10));
      if (poopLoaded) stinkT += dt;
      if (state.counter) counterT = 0.24;
      if (counterT >= 0) {
        counterT -= dt;
        if (counterT < -0.1) counterT = -1;
      }

      // Груз на штыке: лопата сама переходит в позу «на весу», чтобы песок и говно не сыпались
      // Пока идёт замах, груз ещё на штыке: не опускаем лопату до самого выпуска
      const holdCargo = sandT >= 0 && sandT < SAND.release;
      const carryTarget = sandLoad > 0.05 || poopLoaded || holdCargo ? 1 : 0;
      carryCur += (carryTarget - carryCur) * (1 - Math.exp(-dt * 11));
      if (Math.abs(carryCur - carryTarget) < 0.01) carryCur = carryTarget;
      blendPose(_restPos, _restQuat, POSE.idle, POSE.carry, carryCur);

      idleTime += dt;
      if (introT < 1) introT = Math.min(1, introT + dt / 0.42);
      if (swingT >= 0) {
        swingT += dt;
        if (swingT >= SHOVEL.duration) swingT = -1;
      }
      if (sandT >= 0) {
        sandT += dt;
        if (sandT >= SAND_DUR) sandT = -1;
      }
      if (digAnimT >= 0) {
        digAnimT += dt;
        if (digAnimT >= digDur) digAnimT = -1;
      }
      if (impactT >= 0) {
        impactT += dt;
        if (impactT >= impactDur) impactT = -1;
      }
      if (kickT >= 0) {
        kickT -= dt;
        if (kickT <= 0) kickT = -1;
      }
      if (hurtT >= 0) {
        hurtT -= dt;
        if (hurtT <= 0) hurtT = -1;
      }

      // --- Базовая поза и выбор ключевых поз под действие ---
      let poseA = REST;
      let poseB = REST;
      let blend = 0;
      smearK = -1;

      if (swingT >= 0) {
        const t = swingT;
        // Замах 0.15 с, рубящий спуск 0.09 с до hitTime, проводка 0.09 с, остаток на возврат
        const tWind = SHOVEL.hitTime - 0.09;
        const tHit = SHOVEL.hitTime;
        const tFollow = tHit + 0.09;
        if (t < tWind) {
          // Замах: лопата взлетает над головой, широкий штык развёрнут в камеру
          poseA = REST;
          poseB = POSE.windup;
          blend = easeOutCubic(clamp(t / tWind, 0, 1));
        } else if (t < tHit) {
          // Удар как молотом: широкий штык всей плоскостью падает сверху вниз перед лицом
          const k = clamp((t - tWind) / (tHit - tWind), 0, 1);
          poseA = POSE.windup;
          poseB = POSE.strike;
          blend = k * k;
          smearK = k;
        } else if (t < tFollow) {
          // Проводка после контакта: штык плашмя уходит ниже, вбивая цель в песок
          const k = easeOutCubic(clamp((t - tHit) / (tFollow - tHit), 0, 1));
          poseA = POSE.strike;
          poseB = POSE.strikeLow;
          blend = k;
          smearK = 1;
        } else {
          // Возврат в стойку
          const k = easeInOut(clamp((t - tFollow) / (SHOVEL.duration - tFollow), 0, 1));
          poseA = POSE.strikeLow;
          poseB = REST;
          blend = k;
        }
      } else if (sandT >= 0) {
        const t = sandT;
        if (t < SAND.release) {
          // Замах: лопата с грузом уходит вправо-вниз, штык остаётся виден
          poseA = REST;
          poseB = POSE.throwWind;
          blend = easeOutCubic(clamp(t / SAND.release, 0, 1));
        } else if (t < SAND.throwFling) {
          // Резкий хлёст через центр влево-вперёд: именно здесь сходит груз
          poseA = POSE.throwWind;
          poseB = POSE.throwFling;
          blend = easeOutCubic(clamp((t - SAND.release) / (SAND.throwFling - SAND.release), 0, 1));
        } else if (t < SAND.throwSnap) {
          // Кисть докручивает штык влево, сбрасывая остатки груза
          poseA = POSE.throwFling;
          poseB = POSE.throwSnap;
          blend = easeInOut(clamp((t - SAND.throwFling) / (SAND.throwSnap - SAND.throwFling), 0, 1));
        } else if (t < SAND.throwFollow) {
          // Проводка влево-вниз, чтобы движение читалось как бросок, а не рывок
          poseA = POSE.throwSnap;
          poseB = POSE.throwFollow;
          blend = easeOutCubic(clamp((t - SAND.throwSnap) / (SAND.throwFollow - SAND.throwSnap), 0, 1));
        } else {
          poseA = POSE.throwFollow;
          poseB = REST;
          blend = easeInOut(clamp((t - SAND.throwFollow) / (SAND_DUR - SAND.throwFollow), 0, 1));
        }
      } else if (digAnimT >= 0) {
        const d = clamp(digAnimT / digDur, 0, 1);
        if (d < 0.28) {
          poseA = REST;
          poseB = POSE.digUp;
          blend = easeInOut(d / 0.28);
        } else if (d < 0.62) {
          poseA = POSE.digUp;
          poseB = POSE.digDown;
          blend = easeInOut((d - 0.28) / 0.34);
        } else {
          poseA = POSE.digDown;
          poseB = REST;
          blend = easeInOut((d - 0.62) / 0.38);
        }
      }

      blendPose(_pos, _qa, poseA, poseB, blend);

      // --- Дыхание, шаг, покачивание от мыши ---
      const bobX = Math.cos(bobPhase * 0.5) * 0.012 * speedFactor + Math.sin(idleTime * 1.25) * 0.003;
      const bobY = Math.abs(Math.sin(bobPhase)) * 0.02 * speedFactor + Math.sin(idleTime * 1.7) * 0.004;
      const walkRoll = Math.sin(bobPhase) * 0.02 * speedFactor;
      const tremble = Math.sin(idleTime * 46) * 0.004 * lowHealth;

      _pos.x += -bobX - swayX * 0.0008 + tremble;
      _pos.y += bobY + swayY * 0.0006;
      _pos.z += swayY * 0.0002;

      _euler.set(
        swayY * 0.0003 + Math.sin(idleTime * 1.1) * 0.008 + tremble * 0.6,
        -swayX * 0.0007 + Math.sin(idleTime * 0.7) * 0.012,
        walkRoll + Math.sin(idleTime * 1.2) * 0.01 - swayX * 0.0007,
        'XYZ',
      );
      _twist.setFromEuler(_euler);
      _qa.multiply(_twist);

      // Выход из-за кадра в начале смены
      if (introT < 1) {
        const e = easeOutCubic(clamp(introT, 0, 1));
        _pos.y -= (1 - e) * 0.38;
        _pos.x += (1 - e) * 0.14;
        _euler.set((1 - e) * 0.2, 0, -(1 - e) * 0.3, 'XYZ');
        _twist.setFromEuler(_euler);
        _qa.multiply(_twist);
      }

      // Отдача от удара
      if (impactT >= 0) {
        const k = 1 - impactT / impactDur;
        _pos.y += Math.sin(impactT * 115) * 0.02 * k * impactAmp;
        _pos.z += Math.cos(impactT * 92) * 0.02 * k * impactAmp;
        _euler.set(-Math.sin(impactT * 84) * 0.06 * k * impactAmp, 0, Math.sin(impactT * 124) * 0.05 * k * impactAmp, 'XYZ');
        _twist.setFromEuler(_euler);
        _qa.multiply(_twist);
      }

      // QTE-уворот: лопата на миг оседает вниз и в сторону
      if (kickT >= 0) {
        const k = 1 - kickT / 0.24;
        const s = Math.sin(k * Math.PI);
        _pos.y -= 0.1 * s;
        _pos.x -= 0.07 * s;
        _euler.set(0.1 * s, 0, 0.15 * s, 'XYZ');
        _twist.setFromEuler(_euler);
        _qa.multiply(_twist);
      }

      // Укус: лопата резко проседает, выворачивается и долго дрожит в руках
      if (hurtT >= 0) {
        const k = 1 - hurtT / 0.62;
        const s = Math.sin(Math.min(1, k * 1.25) * Math.PI);
        const shake = Math.sin(hurtT * 78) * Math.exp(-k * 2.2);
        _pos.y -= 0.16 * s + shake * 0.025;
        _pos.x += 0.1 * s + shake * 0.05;
        _pos.z += 0.1 * s;
        _euler.set((0.42 * s + shake * 0.09) * 1, 0, (-0.38 * s + shake * 0.12), 'XYZ');
        _twist.setFromEuler(_euler);
        _qa.multiply(_twist);
      }

      // Стелс: лопата опускается ниже и прижимается к корпусу, силуэт становится ниже
      if (sneakCur > 0.001) {
        _pos.y -= 0.2 * sneakCur;
        _pos.x += 0.035 * sneakCur;
        _pos.z += 0.07 * sneakCur;
        _euler.set(0.12 * sneakCur, 0, 0.16 * sneakCur, 'XYZ');
        _twist.setFromEuler(_euler);
        _qa.multiply(_twist);
      }

      // Контратака: короткий доворот лопаты, будто только что влепил плашмя
      if (counterT >= 0) {
        const s = Math.sin(clamp(counterT / 0.24, 0, 1) * Math.PI);
        _euler.set(0, -0.2 * s, 0.16 * s, 'XYZ');
        _twist.setFromEuler(_euler);
        _qa.multiply(_twist);
      }

      // --- Применяем позу к лопате ---
      shovel.position.copy(_pos);
      shovel.quaternion.copy(_qa);

      // --- Руки следуют за точками хвата ---
      // Правая рука на D-рукояти
      _hand.copy(GRIP_RIGHT).multiplyScalar(SHOVEL_SCALE).applyQuaternion(_qa).add(_pos);
      _armDir.copy(_hand).sub(SHOULDER_RIGHT);
      if (_armDir.lengthSq() < 0.0001) _armDir.set(0.3, -0.4, -0.5);
      _armDir.normalize();
      armRight.position.copy(_hand).addScaledVector(_armDir, -0.035);
      armRight.quaternion.setFromUnitVectors(UP, _armDir);
      armRight.rotateZ(-0.35);

      // Левая рука на черенке
      _hand.copy(GRIP_LEFT).multiplyScalar(SHOVEL_SCALE).applyQuaternion(_qa).add(_pos);
      _armDir.copy(_hand).sub(SHOULDER_LEFT);
      if (_armDir.lengthSq() < 0.0001) _armDir.set(-0.1, 0.2, -0.8);
      _armDir.normalize();
      armLeft.position.copy(_hand).addScaledVector(_armDir, -0.035);
      armLeft.quaternion.setFromUnitVectors(UP, _armDir);
      armLeft.rotateZ(0.35);

      // Обе руки всё время на лопате: правая на D-рукояти, левая на черенке чуть выше.
      // На замахе и ударе видны оба рукава, это двуручный удар, а не одиночный взмах.
      armRight.visible = true;
      armLeft.visible = true;

      if (poopLoaded) {
        const bob = Math.sin(stinkT * 2.4) * 0.007;
        poopHeap.position.y = 1.03 + bob;
        poopHeap.rotation.z = 0.05 * Math.sin(stinkT * 1.8);
        poopHeap.scale.setScalar(2.42 + 0.07 * Math.sin(stinkT * 3.1));
      }

      // Световой след удара
      if (smearK >= 0) {
        const k = clamp(smearK, 0, 1);
        smear.visible = true;
        // Во время спуска дуга чуть разгорается, на проводке быстро гаснет и не заслоняет бой
        smearMat.opacity = smearK >= 1 ? 0.16 : Math.sin(k * Math.PI) * 0.34;
        smear.rotation.z = lerp(0.04, -0.02, k);
        const s = 0.92 + 0.12 * k;
        smear.scale.set(s, s, 1);
      } else if (smear.visible) {
        smear.visible = false;
        smearMat.opacity = 0;
      }

      // Наполнение штыка песком: куча держится на штыке весь замах и слетает в момент выпуска
      const postRelease = sandT >= SAND.release;
      const heapTarget = postRelease ? 0 : sandLoad;
      if (postRelease) heapScale = 0;
      else {
        heapScale += (heapTarget - heapScale) * (1 - Math.exp(-dt * 14));
        if (Math.abs(heapScale - heapTarget) < 0.01) heapScale = heapTarget;
      }
      sandHeap.visible = heapScale > 0.04;
      const hs = heapScale * 2.42;
      sandHeap.scale.set(hs, hs * (0.86 + 0.14 * heapScale), hs);
      sandHeap.position.y = 1.1 + Math.sin(idleTime * 2.2) * 0.004;
      sandHeap.rotation.z = 0.04 * Math.sin(idleTime * 1.4);
    },
  };
}
