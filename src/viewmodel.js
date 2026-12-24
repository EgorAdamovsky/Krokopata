import * as THREE from 'three';
import { clamp, lerp, easeInOut, SHOVEL } from './config.js';

const SHOVEL_POS = new THREE.Vector3(0.52, -0.55, -1.03);
const SHOVEL_ROT = new THREE.Euler(0.2, -0.24, -0.42, 'XYZ');
const SHOVEL_SCALE = 0.7;
const SAND_POS = new THREE.Vector3(-0.5, -0.62, -1.02);
const SAND_ROT = new THREE.Euler(0.1, 0.3, -0.36, 'XYZ');
const SAND_SCALE = 0.8;

export function createViewmodel(camera) {
  const root = new THREE.Group();
  root.name = 'viewmodel';
  camera.add(root);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0xa06b3d, roughness: 0.72, flatShading: true });
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x5c3620, roughness: 0.8, flatShading: true });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0xd95f2f, roughness: 0.6, flatShading: true });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xd3dde5, metalness: 0.45, roughness: 0.34, flatShading: true, emissive: 0x343b42, emissiveIntensity: 0.4 });
  const metalDark = new THREE.MeshStandardMaterial({ color: 0x8d9ca8, metalness: 0.5, roughness: 0.4, flatShading: true, emissive: 0x262c31, emissiveIntensity: 0.3 });
  const dirtMat = new THREE.MeshStandardMaterial({ color: 0xc9955c, roughness: 1, flatShading: true, side: THREE.DoubleSide });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf3b23a, roughness: 0.82, flatShading: true });
  const gloveDark = new THREE.MeshStandardMaterial({ color: 0xb97a22, roughness: 0.86, flatShading: true });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xf4c84b, roughness: 0.86, flatShading: true });
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xf2cd8c, roughness: 1, flatShading: true });

  // ================= ЛОПАТА =================
  const shovel = new THREE.Group();
  shovel.scale.setScalar(SHOVEL_SCALE);
  root.add(shovel);

  // Ручка
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 1.08, 8), woodMat);
  shovel.add(shaft);

  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.041, 0.22, 8), woodDark);
  wrap.position.y = -0.36;
  shovel.add(wrap);

  // D-образная рукоять
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.17, 6), gripMat);
    arm.position.set(side * 0.08, -0.61, 0);
    shovel.add(arm);
  }
  const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 6), gripMat);
  crossbar.rotation.z = Math.PI / 2;
  crossbar.position.y = -0.695;
  shovel.add(crossbar);

  // Стакан
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.044, 0.23, 8), metalDark);
  socket.position.y = 0.555;
  shovel.add(socket);

  // Штык лопаты
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.215, 0);
  bladeShape.lineTo(0.215, 0);
  bladeShape.quadraticCurveTo(0.305, -0.2, 0.13, -0.43);
  bladeShape.quadraticCurveTo(0.055, -0.52, 0, -0.55);
  bladeShape.quadraticCurveTo(-0.055, -0.52, -0.13, -0.43);
  bladeShape.quadraticCurveTo(-0.305, -0.2, -0.215, 0);
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.024, bevelEnabled: false, curveSegments: 7 });
  bladeGeo.translate(0, 0, -0.012);
  const blade = new THREE.Mesh(bladeGeo, metalMat);
  blade.position.y = 1.14;
  shovel.add(blade);

  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.055, 0.05), metalDark);
  ridge.position.set(0, 1.115, 0);
  shovel.add(ridge);

  for (const side of [-1, 1]) {
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.019, 6, 5), metalDark);
    rivet.position.set(side * 0.135, 1.1, -0.016);
    shovel.add(rivet);
  }

  // Налипший песок на штыке
  const dirtGeo = new THREE.CircleGeometry(1, 9);
  const dirt1 = new THREE.Mesh(dirtGeo, dirtMat);
  dirt1.position.set(0.005, 0.88, 0.018);
  dirt1.scale.set(0.095, 0.14, 1);
  dirt1.rotation.z = 0.3;
  shovel.add(dirt1);
  const dirt2 = new THREE.Mesh(dirtGeo, dirtMat);
  dirt2.position.set(-0.085, 0.99, 0.018);
  dirt2.scale.set(0.04, 0.055, 1);
  shovel.add(dirt2);

  // Перчатки на черенке
  function makeGlove(y, z = 0.025, tilt = 0) {
    const g = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), gloveMat);
    palm.scale.set(1.04, 1.18, 0.96);
    g.add(palm);
    const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.052, 7, 5), gloveMat);
    thumb.position.set(-0.088, 0.03, -0.035);
    thumb.scale.set(1.2, 0.72, 1);
    g.add(thumb);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.118, 0.11, 8), sleeveMat);
    cuff.position.y = -0.13;
    g.add(cuff);
    const cuffBand = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.118, 0.035, 8), gloveDark);
    cuffBand.position.y = -0.085;
    g.add(cuffBand);
    g.position.set(0.018, y, z);
    g.rotation.z = tilt;
    shovel.add(g);
    return g;
  }
  makeGlove(-0.25, 0.028, 0.22);
  makeGlove(0.2, 0.028, -0.18);

  // ================= ЛЕВАЯ РУКА С ПЕСКОМ =================
  const sandRig = new THREE.Group();
  sandRig.scale.setScalar(SAND_SCALE);
  root.add(sandRig);

  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.105, 0.56, 8), sleeveMat);
  sleeve.position.y = -0.34;
  sandRig.add(sleeve);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.112, 0.09, 8), gloveDark);
  cuff.position.y = -0.075;
  sandRig.add(cuff);
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), gloveMat);
  palm.scale.set(1.05, 0.95, 1.0);
  sandRig.add(palm);
  for (let i = 0; i < 3; i++) {
    const finger = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), gloveMat);
    finger.position.set(-0.06 + i * 0.06, 0.075, -0.045);
    finger.scale.set(0.9, 1.15, 1.1);
    sandRig.add(finger);
  }
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), gloveMat);
  thumb.position.set(0.095, 0.015, -0.02);
  thumb.scale.set(1.2, 0.78, 1);
  sandRig.add(thumb);

  const sandClump = new THREE.Group();
  sandClump.position.set(0, 0.135, -0.03);
  const clumpMain = new THREE.Mesh(new THREE.IcosahedronGeometry(0.115, 1), sandMat);
  clumpMain.scale.set(1.08, 0.86, 1);
  sandClump.add(clumpMain);
  const clumpA = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), sandMat);
  clumpA.position.set(-0.085, -0.03, 0.03);
  sandClump.add(clumpA);
  const clumpB = new THREE.Mesh(new THREE.IcosahedronGeometry(0.052, 0), sandMat);
  clumpB.position.set(0.075, 0.045, -0.04);
  sandClump.add(clumpB);
  sandRig.add(sandClump);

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
  let idleTime = 0;

  function applyPose(group, basePos, baseRot, px, py, pz, rx, ry, rz) {
    group.position.set(basePos.x + px, basePos.y + py, basePos.z + pz);
    group.rotation.set(baseRot.x + rx, baseRot.y + ry, baseRot.z + rz);
  }

  applyPose(shovel, SHOVEL_POS, SHOVEL_ROT, 0, 0, 0, 0, 0, 0);
  applyPose(sandRig, SAND_POS, SAND_ROT, 0, 0, 0, 0, 0, 0);

  return {
    root,
    shovel,
    sandRig,

    setVisible(v) {
      root.visible = v;
    },

    reset() {
      swingT = -1;
      sandT = -1;
      impactT = -1;
    },

    startSwing() {
      swingT = 0;
    },

    startSand() {
      sandT = 0;
    },

    onHit() {
      impactT = 0;
    },

    update(dt, state = {}) {
      if (!root.visible) return;
      const speedFactor = state.speedFactor ?? 0;
      const bobPhase = state.bobPhase ?? 0;
      const swayX = clamp(state.swayX ?? 0, -28, 28);
      const swayY = clamp(state.swayY ?? 0, -28, 28);
      const sandCooldown = state.sandCooldown ?? 0;

      idleTime += dt;
      if (swingT >= 0) {
        swingT += dt;
        if (swingT >= SHOVEL.duration) swingT = -1;
      }
      if (sandT >= 0) {
        sandT += dt;
        if (sandT >= 0.42) sandT = -1;
      }
      if (impactT >= 0) {
        impactT += dt;
        if (impactT >= 0.14) impactT = -1;
      }

      // Дыхание и шаг
      const bobX = Math.cos(bobPhase * 0.5) * 0.011 * speedFactor + Math.sin(idleTime * 1.3) * 0.0035;
      const bobY = Math.abs(Math.sin(bobPhase)) * 0.017 * speedFactor + Math.sin(idleTime * 1.8) * 0.0035;

      // --- Лопата ---
      let px = -bobX - swayX * 0.0007;
      let py = bobY + swayY * 0.0006 + Math.sin(idleTime * 1.8 + 0.5) * 0.004;
      let pz = 0;
      let rx = swayY * 0.0002;
      let ry = -swayX * 0.0006;
      let rz = -swayX * 0.0007;

      if (swingT >= 0) {
        const t = swingT;
        if (t < 0.15) {
          const k = easeInOut(t / 0.15);
          rz += -0.62 * k;
          px += 0.13 * k;
          py += 0.1 * k;
          pz += 0.03 * k;
          rx += -0.14 * k;
          ry += 0.24 * k;
        } else if (t < 0.31) {
          const k = easeInOut((t - 0.15) / 0.16);
          rz += lerp(-0.62, 1.08, k);
          px += lerp(0.13, -0.64, k);
          py += lerp(0.1, -0.33, k);
          pz += lerp(0.03, -0.25, k);
          rx += lerp(-0.14, 0.42, k);
          ry += lerp(0.24, -0.18, k);
        } else {
          const k = easeInOut(Math.min(1, (t - 0.31) / 0.19));
          rz += lerp(1.08, 0, k);
          px += lerp(-0.64, 0, k);
          py += lerp(-0.33, 0, k);
          pz += lerp(-0.25, 0, k);
          rx += lerp(0.42, 0, k);
          ry += lerp(-0.18, 0, k);
        }
      }

      if (impactT >= 0) {
        const k = 1 - impactT / 0.14;
        py += Math.sin(impactT * 85) * 0.014 * k;
        pz += Math.cos(impactT * 70) * 0.012 * k;
        rx += Math.sin(impactT * 60) * 0.03 * k;
      }

      applyPose(shovel, SHOVEL_POS, SHOVEL_ROT, px, py, pz, rx, ry, rz);

      // --- Рука с песком ---
      let spx = -bobX * 0.85 - swayX * 0.0006;
      let spy = bobY * 0.9 + swayY * 0.0005 + Math.sin(idleTime * 1.8 + 1.3) * 0.005;
      let spz = 0;
      let srx = 0;
      let sry = 0;
      let srz = 0;

      if (sandT >= 0) {
        if (sandT < 0.1) {
          const k = easeInOut(sandT / 0.1);
          spx += -0.035 * k;
          spy += 0.09 * k;
          spz += 0.03 * k;
          srz += 0.22 * k;
          srx += 0.15 * k;
        } else if (sandT < 0.27) {
          const k = easeInOut((sandT - 0.1) / 0.17);
          spx += lerp(-0.035, 0.42, k);
          spy += lerp(0.09, 0.25, k);
          spz += lerp(0.03, 0.12, k);
          srz += lerp(0.22, -0.75, k);
          srx += lerp(0.15, -0.55, k);
          sry += lerp(0, -0.3, k);
        } else {
          const k = easeInOut(Math.min(1, (sandT - 0.27) / 0.15));
          spx += lerp(0.42, 0, k);
          spy += lerp(0.25, 0, k);
          spz += lerp(0.12, 0, k);
          srz += lerp(-0.75, 0, k);
          srx += lerp(-0.55, 0, k);
          sry += lerp(-0.3, 0, k);
        }
      }

      applyPose(sandRig, SAND_POS, SAND_ROT, spx, spy, spz, srx, sry, srz);

      // Комок песка виден, когда «заряд» готовится или уже готов
      const throwing = sandT >= 0 && sandT < 0.4;
      sandClump.visible = !throwing && (sandT < 0 ? sandCooldown <= 0.54 : false);
    },
  };
}
