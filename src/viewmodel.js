import * as THREE from 'three';
import { clamp, lerp, easeInOut, easeOutCubic, SHOVEL, SAND } from './config.js';
import { mergeRigid } from './batch.js';
import { createShovelModel } from './shovelModel.js';
import { createViewmodelAnimator } from './anim/viewmodelAnim.js';

const SHOVEL_SCALE = 0.58;
const SAND_DUR = SAND.throwDur;
// Точка на лице штыка (в локальных координатах модели лопаты, до масштаба),
// где стоит яйцо: центр широкой части штыка, чуть выше настила. Штык смотрит +Z.
const EGG_ANCHOR_LOCAL = new THREE.Vector3(0, 1.27, 0.05);

const UP = new THREE.Vector3(0, 1, 0);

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

  // ================= ЛОПАТА =================
  // Модель лопаты и куч песка/говна общая с героем от третьего лица (src/shovelModel.js).
  const { shovel, sandHeap, poopHeap, sandTip } = createShovelModel({ scale: SHOVEL_SCALE });
  root.add(shovel);

  // ================= МАТЕРИАЛЫ РУК =================
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf3b23a, roughness: 0.82, flatShading: true });
  const gloveDark = new THREE.MeshStandardMaterial({ color: 0xb97a22, roughness: 0.86, flatShading: true });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xf4c84b, roughness: 0.86, flatShading: true });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe9a87c, roughness: 0.88, flatShading: true });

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

  // ================= АНИМАЦИЯ =================
  // Таймлайн поз и таймеров вынесен в src/anim/viewmodelAnim.js; здесь поза применяется
  // к лопате, по ней выставляются руки, световой след и кучи песка/говна на штыке.
  const anim = createViewmodelAnimator();

  // Временные объекты, чтобы не мусорить в кадре
  const _hand = new THREE.Vector3();
  const _armDir = new THREE.Vector3();

  return {
    root,
    shovel,
    sandHeap,
    poopHeap,
    anim,

    setVisible(v) {
      root.visible = v;
    },

    setPoopLoaded(v) {
      anim.setPoopLoaded(v);
      poopHeap.visible = anim.poopLoaded;
    },

    setEggLoaded(v) {
      anim.setEggLoaded(v);
    },

    reset() {
      anim.reset();
      poopHeap.visible = false;
      smear.visible = false;
      smearMat.opacity = 0;
      armRight.visible = true;
      armLeft.visible = true;
    },

    startSwing() {
      anim.startSwing();
    },

    startSand() {
      anim.startSand();
    },

    startDig(duration = SAND.digTime) {
      anim.startDig(duration);
    },

    onHit(crit = false) {
      anim.onHit(crit);
    },

    onDodge() {
      anim.onDodge();
    },

    onHurt() {
      anim.onHurt();
    },

    getSandOrigin(out) {
      camera.updateMatrixWorld(true);
      root.updateMatrixWorld(true);
      return sandTip.getWorldPosition(out);
    },

    // Точка на штыке для яйца в пространстве камеры: яйцо должно лежать ровно на лопате
    // и ехать вместе с ней при покачивании, замахе и копании.
    getEggAnchor(outPos, outQuat) {
      outPos.copy(EGG_ANCHOR_LOCAL).multiplyScalar(SHOVEL_SCALE).applyQuaternion(shovel.quaternion).add(shovel.position);
      if (outQuat) outQuat.copy(shovel.quaternion);
      return outPos;
    },

    update(dt, state = {}) {
      if (!root.visible) return;
      const r = anim.update(dt, state);
      const _pos = r.pos;
      const _qa = r.quat;
      const smearK = r.smearK;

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

      poopHeap.visible = r.poopLoaded;
      if (r.poopLoaded) {
        const bob = Math.sin(r.stinkT * 2.4) * 0.007;
        poopHeap.position.y = 1.03 + bob;
        poopHeap.rotation.z = 0.05 * Math.sin(r.stinkT * 1.8);
        poopHeap.scale.setScalar(2.42 + 0.07 * Math.sin(r.stinkT * 3.1));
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

      // Куча песка на штыке: наполнение и удержание считает аниматор, здесь только размер
      const heapScale = r.heapScale;
      sandHeap.visible = heapScale > 0.04;
      const hs = heapScale * 2.42;
      sandHeap.scale.set(hs, hs * (0.86 + 0.14 * heapScale), hs);
      sandHeap.position.y = 1.1 + Math.sin(r.idleTime * 2.2) * 0.004;
      sandHeap.rotation.z = 0.04 * Math.sin(r.idleTime * 1.4);
    },
  };
}
