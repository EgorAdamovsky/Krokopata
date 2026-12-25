import * as THREE from 'three';
import { clamp, lerp, easeInOut, easeOutCubic, SHOVEL, SAND } from './config.js';

// Лопата держится справа, штык — на уровне лица, черенок уходит вниз к перчатке
const SHOVEL_POS = new THREE.Vector3(0.52, -0.56, -1.06);
const SHOVEL_ROT = new THREE.Euler(0.16, -0.34, -0.46, 'XYZ');
const SHOVEL_SCALE = 0.64;
const SAND_DUR = 0.44;

export function createViewmodel(camera) {
  const root = new THREE.Group();
  root.name = 'viewmodel';
  camera.add(root);

  // ================= МАТЕРИАЛЫ =================
  // Суровая хозяйственная лопата: тёмная кованая сталь без краски, вытертое дерево, ржавчина и грязь. Без красного и звёзд.
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7d5a36, roughness: 0.9, flatShading: true });
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x49311c, roughness: 0.9, flatShading: true });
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
  const poopMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.95, flatShading: true });
  const poopDark = new THREE.MeshStandardMaterial({ color: 0x4b2f18, roughness: 0.98, flatShading: true });
  const poopLight = new THREE.MeshStandardMaterial({ color: 0x83582d, roughness: 0.95, flatShading: true });
  const dirtMat = new THREE.MeshStandardMaterial({ color: 0x9a7a4e, roughness: 1, flatShading: true });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf3b23a, roughness: 0.82, flatShading: true });
  const gloveDark = new THREE.MeshStandardMaterial({ color: 0xb97a22, roughness: 0.86, flatShading: true });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xf4c84b, roughness: 0.86, flatShading: true });
  const sandLight = new THREE.MeshStandardMaterial({ color: 0xf6d391, roughness: 1, flatShading: true });
  const sandMid = new THREE.MeshStandardMaterial({ color: 0xe5b46a, roughness: 1, flatShading: true });
  const sandDark = new THREE.MeshStandardMaterial({ color: 0xcc9750, roughness: 1, flatShading: true });

  // ================= ЛОПАТА =================
  const shovel = new THREE.Group();
  shovel.scale.setScalar(SHOVEL_SCALE);
  root.add(shovel);

  // Черенок
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 1.5, 8), woodMat);
  shaft.position.y = -0.08;
  shovel.add(shaft);

  // Тёмная обмотка и оранжевые кольца на черенке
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
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.034, 0.27, 8), steelDark);
  socket.position.y = 0.755;
  shovel.add(socket);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.055, 8), steelMat);
  collar.position.y = 0.635;
  shovel.add(collar);
  const collarRib = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.016, 8), steelDark);
  collarRib.position.y = 0.605;
  shovel.add(collarRib);

  // Плечики штыка — площадка, куда входит стакан
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.055, 0.062), steelDark);
  step.position.set(0, 0.89, 0);
  shovel.add(step);

  // Обычная штыковая лопата: узкое длинное лезвие, закруглённый носок
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.11, 0);
  bladeShape.lineTo(0.11, 0);
  bladeShape.quadraticCurveTo(0.13, 0.06, 0.14, 0.18);
  bladeShape.quadraticCurveTo(0.145, 0.42, 0.09, 0.58);
  bladeShape.quadraticCurveTo(0.05, 0.7, 0, 0.76);
  bladeShape.quadraticCurveTo(-0.05, 0.7, -0.09, 0.58);
  bladeShape.quadraticCurveTo(-0.145, 0.42, -0.14, 0.18);
  bladeShape.quadraticCurveTo(-0.13, 0.06, -0.11, 0);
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

  // Потёртости, ржавые пятна и царапины на кованой стали
  const chipGeo = new THREE.CircleGeometry(1, 8);
  const chipDefs = [
    { x: 0.16, y: 1.08, s: [0.045, 0.075], r: 0.5, mat: rustMat },
    { x: -0.175, y: 1.2, s: [0.035, 0.065], r: -0.4, mat: steelMat },
    { x: 0.075, y: 1.5, s: [0.045, 0.05], r: 1.1, mat: rustMat },
    { x: -0.07, y: 1.07, s: [0.028, 0.05], r: 0.3, mat: steelMat },
    { x: -0.13, y: 1.45, s: [0.03, 0.035], r: 0.9, mat: steelMat },
    { x: 0.19, y: 1.3, s: [0.022, 0.06], r: -0.3, mat: rustMat },
  ];
  for (const def of chipDefs) {
    const chip = new THREE.Mesh(chipGeo, def.mat);
    chip.position.set(def.x, def.y, 0.02);
    chip.scale.set(def.s[0], def.s[1], 1);
    chip.rotation.z = def.r;
    shovel.add(chip);
  }

  // Продолжение стакана на штыке и заклёпки
  const rib = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.3, 0.03), steelDark);
  rib.position.set(0, 1.05, 0.03);
  shovel.add(rib);
  for (const side of [-1, 1]) {
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), steelMat);
    rivet.position.set(side * 0.105, 0.985, 0.035);
    shovel.add(rivet);
    const rivet2 = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), steelMat);
    rivet2.position.set(side * 0.15, 1.11, 0.027);
    shovel.add(rivet2);
  }

  // Налипшая грязь на штыке
  const dirtGeo = new THREE.CircleGeometry(1, 9);
  const dirtDefs = [
    { x: 0.11, y: 1.02, s: [0.06, 0.085], r: 0.4 },
    { x: -0.15, y: 1.08, s: [0.035, 0.05], r: -0.5 },
    { x: -0.03, y: 1.56, s: [0.035, 0.04], r: 1.0 },
  ];
  for (const def of dirtDefs) {
    const dirt = new THREE.Mesh(dirtGeo, dirtMat);
    dirt.position.set(def.x, def.y, 0.026);
    dirt.scale.set(def.s[0], def.s[1], 1);
    dirt.rotation.z = def.r;
    shovel.add(dirt);
  }

  // Куча песка на штыке — растёт по мере перезарядки
  const sandHeap = new THREE.Group();
  sandHeap.position.set(0.01, 1.07, 0.05);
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

  // Куча навоза на штыке после того, как поддел кучку лопатой
  const poopHeap = new THREE.Group();
  poopHeap.position.set(0.04, 1.0, 0.075);
  const poopParts = [
    { geo: new THREE.IcosahedronGeometry(0.1, 0), mat: poopMat, pos: [0, 0.01, 0.02], scale: [1.2, 0.72, 0.65], rot: [0.3, 0.4, 0.1] },
    { geo: new THREE.IcosahedronGeometry(0.075, 0), mat: poopLight, pos: [-0.085, -0.01, 0.035], scale: [1.1, 0.7, 0.6], rot: [0.5, 0.1, 0.5] },
    { geo: new THREE.IcosahedronGeometry(0.07, 0), mat: poopDark, pos: [0.08, -0.03, 0.03], scale: [1.15, 0.66, 0.6], rot: [0.2, 0.6, 0.2] },
    { geo: new THREE.IcosahedronGeometry(0.055, 0), mat: poopLight, pos: [0.0, 0.085, 0.02], scale: [1.0, 0.8, 0.6], rot: [0.1, 0.2, 0.7] },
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

  // Точка схода песка с лопаты
  const sandTip = new THREE.Object3D();
  sandTip.position.set(0.015, 1.07, 0.14);
  shovel.add(sandTip);

  // Перчатка на черенке
  const hand = new THREE.Group();
  {
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 6), gloveMat);
    palm.scale.set(1.04, 1.18, 0.98);
    hand.add(palm);
    for (let i = 0; i < 3; i++) {
      const finger = new THREE.Mesh(new THREE.SphereGeometry(0.052, 7, 5), gloveMat);
      finger.position.set(-0.062 + i * 0.062, 0.035, 0.075);
      finger.scale.set(0.92, 1.2, 0.75);
      hand.add(finger);
    }
    const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 5), gloveMat);
    thumb.position.set(-0.102, -0.005, 0.02);
    thumb.scale.set(1.2, 0.72, 1);
    hand.add(thumb);
    const cuffBand = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.128, 0.045, 8), gloveDark);
    cuffBand.position.y = -0.105;
    hand.add(cuffBand);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.14, 8), sleeveMat);
    cuff.position.y = -0.185;
    hand.add(cuff);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.5, 8), sleeveMat);
    sleeve.position.y = -0.49;
    hand.add(sleeve);
    hand.position.set(0.02, -0.06, 0.03);
    hand.rotation.z = 0.16;
    hand.scale.setScalar(1.18);
    shovel.add(hand);
  }

  // Световой след от взмаха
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
  const smear = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 24, 1, Math.PI * 0.05, Math.PI * 0.85), smearMat);
  smear.position.set(0.22, -0.28, -0.9);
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
  let stinkT = 0;
  let digAnimT = -1;

  function applyPose(group, basePos, baseRot, px, py, pz, rx, ry, rz) {
    group.position.set(basePos.x + px, basePos.y + py, basePos.z + pz);
    group.rotation.set(baseRot.x + rx, baseRot.y + ry, baseRot.z + rz);
  }

  applyPose(shovel, SHOVEL_POS, SHOVEL_ROT, 0, 0, 0, 0, 0, 0);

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
      sneakCur = 0;
      poopLoaded = false;
      poopHeap.visible = false;
      stinkT = 0;
      smear.visible = false;
      smearMat.opacity = 0;
    },

    startSwing() {
      swingT = 0;
    },

    startSand() {
      sandT = 0;
    },

    startDig() {
      digAnimT = 0;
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
      hurtT = 0.28;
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
        if (digAnimT >= SAND.digTime) digAnimT = -1;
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

      // Дыхание, шаг и покачивание
      const bobX = Math.cos(bobPhase * 0.5) * 0.015 * speedFactor + Math.sin(idleTime * 1.25) * 0.004;
      const bobY = Math.abs(Math.sin(bobPhase)) * 0.026 * speedFactor + Math.sin(idleTime * 1.7) * 0.0045;
      const walkRoll = Math.sin(bobPhase) * 0.024 * speedFactor;
      const tremble = Math.sin(idleTime * 46) * 0.005 * lowHealth;

      let px = -bobX - swayX * 0.0007 + Math.sin(idleTime * 0.9) * 0.004 + tremble;
      let py = bobY + swayY * 0.0006 + Math.sin(idleTime * 1.8) * 0.006;
      let pz = 0;
      let rx = swayY * 0.0002 + Math.sin(idleTime * 1.1) * 0.006 + tremble * 0.6;
      let ry = -swayX * 0.0006 + Math.sin(idleTime * 0.7) * 0.012;
      let rz = -swayX * 0.0007 + walkRoll + Math.sin(idleTime * 1.2) * 0.008;

      // Выход из-за кадра в начале смены
      if (introT < 1) {
        const e = easeOutCubic(clamp(introT, 0, 1));
        py -= (1 - e) * 0.42;
        rz -= (1 - e) * 0.26;
        px += (1 - e) * 0.08;
      }

      // --- Замах и хлыст лопатой ---
      let smearK = -1;
      if (swingT >= 0) {
        const t = swingT;
        if (t < 0.11) {
          const k = easeInOut(t / 0.11);
          // Замах: поднимаем лопату вверх-назад
          rz += -0.35 * k;
          rx += -0.75 * k;
          ry += 0.18 * k;
          px += 0.08 * k;
          py += 0.32 * k;
          pz += 0.08 * k;
        } else if (t < 0.255) {
          const k = easeInOut((t - 0.11) / 0.145);
          // Удар: резко вниз-вперёд
          rz += lerp(-0.35, 0.45, k);
          rx += lerp(-0.75, 1.15, k);
          ry += lerp(0.18, -0.12, k);
          px += lerp(0.08, -0.35, k);
          py += lerp(0.32, -0.55, k);
          pz += lerp(0.08, -0.25, k);
          smearK = clamp((t - 0.11) / 0.145, 0, 1);
        } else {
          const k = easeInOut(clamp((t - 0.255) / (SHOVEL.duration - 0.255), 0, 1));
          rz += lerp(0.45, -0.08, k);
          rx += lerp(1.15, 0, k);
          ry += lerp(-0.12, 0, k);
          px += lerp(-0.35, 0.03, k);
          py += lerp(-0.55, 0.02, k);
          pz += lerp(-0.25, 0, k);
          if (k > 0.55) {
            const back = Math.sin(((k - 0.55) / 0.45) * Math.PI);
            rz += -0.035 * back;
            px += 0.015 * back;
          }
        }
      } else if (sandT >= 0) {
        // Зачерпнуть и швырнуть песок со штыка
        const t = sandT;
        if (t < 0.1) {
          const k = easeInOut(t / 0.1);
          px += 0.1 * k;
          py -= 0.1 * k;
          rz += -0.16 * k;
          rx += -0.14 * k;
        } else if (t < 0.24) {
          const k = easeInOut((t - 0.1) / 0.14);
          px += lerp(0.1, -0.36, k);
          py += lerp(-0.1, 0.15, k);
          pz += lerp(0, -0.12, k);
          rz += lerp(-0.16, 0.62, k);
          rx += lerp(-0.14, 0.42, k);
          ry += lerp(0, -0.22, k);
        } else {
          const k = easeInOut(clamp((t - 0.24) / (SAND_DUR - 0.24), 0, 1));
          px += lerp(-0.36, 0, k);
          py += lerp(0.15, 0, k);
          pz += lerp(-0.12, 0, k);
          rz += lerp(0.62, 0, k);
          rx += lerp(0.42, 0, k);
          ry += lerp(-0.22, 0, k);
        }
      }

      // Копание песка: замах, тычок штыком в землю, подхват
      if (digAnimT >= 0 && swingT < 0 && sandT < 0) {
        const d = digAnimT / SAND.digTime;
        if (d < 0.28) {
          const k = easeInOut(d / 0.28);
          py += 0.18 * k;
          rx -= 0.3 * k;
          rz += 0.14 * k;
          px += 0.07 * k;
        } else if (d < 0.68) {
          const k = easeInOut((d - 0.28) / 0.4);
          py += lerp(0.18, -0.34, k);
          pz += lerp(0, -0.26, k);
          rx += lerp(-0.3, 0.58, k);
          rz += lerp(0.14, -0.2, k);
          px += lerp(0.07, -0.16, k);
        } else {
          const k = easeInOut((d - 0.68) / 0.32);
          py += lerp(-0.34, 0, k);
          pz += lerp(-0.26, 0, k);
          rx += lerp(0.58, 0, k);
          rz += lerp(-0.2, 0, k);
          px += lerp(-0.16, 0, k);
        }
      }

      // Отдача от удара
      if (impactT >= 0) {
        const k = 1 - impactT / impactDur;
        py += Math.sin(impactT * 115) * 0.022 * k * impactAmp;
        pz += Math.cos(impactT * 92) * 0.022 * k * impactAmp;
        rx += -Math.sin(impactT * 84) * 0.06 * k * impactAmp;
        rz += Math.sin(impactT * 124) * 0.05 * k * impactAmp;
      }

      // Рывок
      if (kickT >= 0) {
        const k = 1 - kickT / 0.24;
        const s = Math.sin(k * Math.PI);
        py -= 0.12 * s;
        px -= 0.08 * s;
        rz += 0.17 * s;
        rx += 0.1 * s;
      }

      // Укус
      if (hurtT >= 0) {
        const k = 1 - hurtT / 0.28;
        const s = Math.sin(k * Math.PI);
        py -= 0.085 * s;
        rx += 0.2 * s;
        rz -= 0.19 * s;
        px += Math.sin(hurtT * 90) * 0.02 * s;
      }

      // Стелс: лопата опускается и прижимается ближе к корпусу
      if (sneakCur > 0.001) {
        py -= 0.14 * sneakCur;
        px += 0.03 * sneakCur;
        pz += 0.04 * sneakCur;
        rz += 0.13 * sneakCur;
        rx += 0.09 * sneakCur;
      }

      applyPose(shovel, SHOVEL_POS, SHOVEL_ROT, px, py, pz, rx, ry, rz);

      if (poopLoaded) {
        const bob = Math.sin(stinkT * 2.4) * 0.006;
        poopHeap.position.y = 1.0 + bob;
        poopHeap.rotation.z = 0.05 * Math.sin(stinkT * 1.8);
        poopHeap.scale.setScalar(0.92 + 0.04 * Math.sin(stinkT * 3.1));
      }

      // Световой след
      if (smearK >= 0) {
        smear.visible = true;
        smearMat.opacity = Math.sin(smearK * Math.PI) * 0.32;
        smear.rotation.z = lerp(0.95, -0.75, smearK);
        const s = 0.92 + 0.14 * smearK;
        smear.scale.set(s, s, 1);
      } else if (smear.visible) {
        smear.visible = false;
        smearMat.opacity = 0;
      }

      // Песок на штыке: появляется, только когда игрок вскопал землю, и исчезает при броске
      const heapTarget = sandT >= 0 && sandT < 0.22 ? 0 : sandLoad;
      heapScale += (heapTarget - heapScale) * (1 - Math.exp(-dt * 14));
      if (Math.abs(heapScale - heapTarget) < 0.01) heapScale = heapTarget;
      sandHeap.visible = heapScale > 0.04;
      const hs = heapScale * 0.86;
      sandHeap.scale.set(hs, hs * (0.86 + 0.14 * heapScale), hs);
      sandHeap.position.y = 1.07 + Math.sin(idleTime * 2.2) * 0.004;
      sandHeap.rotation.z = 0.04 * Math.sin(idleTime * 1.4);
    },
  };
}
