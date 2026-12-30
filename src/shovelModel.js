import * as THREE from 'three';

// Общая модель хозяйственной лопаты с грузом на штыке: одна и та же геометрия и материалы
// для вида от первого лица (viewmodel.js) и для модели героя от третьего лица (friend.js).
// Локальные координаты: +Y вдоль черенка к штыку, +Z лицо штыка с грузом, D-рукоять на y = -1.04.

function makeMaterials() {
  // Суровая хозяйственная лопата: тёмная кованая сталь без краски, вытертое дерево, ржавчина и грязь.
  return {
    woodMat: new THREE.MeshStandardMaterial({ color: 0x7d5a36, roughness: 0.9, flatShading: true }),
    gripMat: new THREE.MeshStandardMaterial({ color: 0x5c4026, roughness: 0.86, flatShading: true }),
    gripDark: new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.96, flatShading: true }),
    steelMat: new THREE.MeshStandardMaterial({
      color: 0x8b9499,
      metalness: 0.58,
      roughness: 0.46,
      flatShading: true,
      emissive: 0x22272a,
      emissiveIntensity: 0.26,
    }),
    steelDark: new THREE.MeshStandardMaterial({
      color: 0x4b5459,
      metalness: 0.5,
      roughness: 0.58,
      flatShading: true,
      emissive: 0x14181a,
      emissiveIntensity: 0.24,
    }),
    rustMat: new THREE.MeshStandardMaterial({ color: 0x5f4027, roughness: 1, flatShading: true }),
    // Ярче и контрастнее, чтобы говно на штыке читалось даже в сумерках
    poopMat: new THREE.MeshStandardMaterial({ color: 0x8a5322, roughness: 0.95, flatShading: true, emissive: 0x301a08, emissiveIntensity: 0.45 }),
    poopDark: new THREE.MeshStandardMaterial({ color: 0x5a3415, roughness: 0.98, flatShading: true, emissive: 0x241306, emissiveIntensity: 0.4 }),
    poopLight: new THREE.MeshStandardMaterial({ color: 0xb0732f, roughness: 0.95, flatShading: true, emissive: 0x3a2110, emissiveIntensity: 0.45 }),
    dirtMat: new THREE.MeshStandardMaterial({ color: 0x9a7a4e, roughness: 1, flatShading: true }),
    sandLight: new THREE.MeshStandardMaterial({ color: 0xfff0bd, roughness: 1, flatShading: true, emissive: 0x5a4318, emissiveIntensity: 0.4 }),
    sandMid: new THREE.MeshStandardMaterial({ color: 0xf7c96f, roughness: 1, flatShading: true, emissive: 0x4d3712, emissiveIntensity: 0.38 }),
    sandDark: new THREE.MeshStandardMaterial({ color: 0xdea24c, roughness: 1, flatShading: true, emissive: 0x3c2a0e, emissiveIntensity: 0.3 }),
  };
}

/**
 * Собрать лопату с кучами песка и говна на штыке.
 * @param {{scale?: number}} opts масштаб модели (first-person 0.58, avatar 0.55).
 * @returns {{shovel: THREE.Group, sandHeap: THREE.Group, poopHeap: THREE.Group, sandTip: THREE.Object3D}}
 */
export function createShovelModel({ scale = 1 } = {}) {
  const {
    woodMat, gripMat, gripDark, steelMat, steelDark, rustMat,
    poopMat, poopDark, poopLight, dirtMat, sandLight, sandMid, sandDark,
  } = makeMaterials();

  const shovel = new THREE.Group();
  shovel.scale.setScalar(scale);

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
  sandHeap.name = 'sandHeap';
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
  poopHeap.name = 'poopHeap';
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

  return { shovel, sandHeap, poopHeap, sandTip };
}
