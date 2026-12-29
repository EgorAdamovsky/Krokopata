import * as THREE from 'three';
import { ARENA, NIGHT, SHOVEL, clamp, lerp, rand, wrapAngle, easeOutCubic } from './config.js';
import { mergeRigid } from './batch.js';

const POOL = ARENA.pool;
const MODEL_SCALE = 0.84;
const HOP_DUR = 0.3;
const SWIM_Y = -0.52;

/** Коробка, суженная к переднему концу. Нужна для морды, пасти и нижней челюсти. */
function taperedBoxGeometry(backW, backH, frontW, frontH, length) {
  const bw = backW / 2;
  const bh = backH / 2;
  const fw = frontW / 2;
  const fh = frontH / 2;
  const vertices = [
    -bw, -bh, 0, // 0
    bw, -bh, 0, // 1
    bw, bh, 0, // 2
    -bw, bh, 0, // 3
    -fw, -fh, length, // 4
    fw, -fh, length, // 5
    fw, fh, length, // 6
    -fw, fh, length, // 7
  ];
  const indices = [
    0, 2, 1, 0, 3, 2, // задняя грань
    4, 5, 6, 4, 6, 7, // передняя грань
    0, 4, 7, 0, 7, 3, // левая
    1, 2, 6, 1, 6, 5, // правая
    3, 7, 6, 3, 6, 2, // верх
    0, 1, 5, 0, 5, 4, // низ
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function turnToward(current, target, maxStep) {
  const from = Number.isFinite(current) ? current : 0;
  const to = Number.isFinite(target) ? target : from;
  const diff = wrapAngle(to - from);
  if (Math.abs(diff) <= maxStep) return to;
  return from + Math.sign(diff) * maxStep;
}

function addPart(parent, geometry, material, pos = [0, 0, 0], scale = [1, 1, 1], castShadow = false) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}

export class Crocodile {
  constructor(scene, opts) {
    this.scene = scene;
    this.id = opts.id;
    this.name = opts.name;
    this.isBoss = !!opts.isBoss;
    this.isGuard = !!opts.isGuard;
    // Броня (Билли Гавиаллингтон): обычный бонк не проходит, только крит или говно
    this.armor = !!opts.armor;
    this.hooks = opts.hooks || {};
    this.color = opts.color ?? 0x537d3a;

    this.maxHp = opts.hp;
    this.hp = opts.hp;
    // Сфотографирован в селфи-режиме: больше никогда не просыпается
    this.photoPacified = false;
    this.chaseSpeed = opts.chaseSpeed;
    this.fleeSpeed = opts.fleeSpeed;
    this.turnSpeed = opts.turnSpeed ?? 1.9;
    this.windupTime = opts.windupTime;
    this.recoverTime = opts.recoverTime ?? 1.0;
    this.biteDamage = opts.biteDamage;
    this.aggroRadius = opts.aggroRadius ?? 8.2;
    this.lungeDur = opts.lungeDur ?? 0.3;
    this.lungeSpeed = opts.lungeSpeed ?? 13.2;
    this.sizeScale = opts.sizeScale ?? 1;
    this.worldScale = MODEL_SCALE * (this.isBoss ? 1.2 : 1) * this.sizeScale;
    this.hueShift = opts.hueShift ?? 0;
    this.hasHorns = opts.hasHorns ?? Math.random() < 0.4;
    this.scuteRows = opts.scuteRows ?? (Math.random() < 0.5 ? 1 : 2);
    this.fangScale = opts.fangScale ?? rand(0.8, 1.3);
    this.night = !!opts.night;
    this.sleepy = opts.sleepy !== undefined ? !!opts.sleepy : !!opts.night && !this.isBoss;
    this.stirTime = opts.stirTime ?? NIGHT.stirTime;
    // Режим яиц: крокодилы стерегут гнездо и не убегают в бассейн, даже получив по морде
    this.noFlee = !!opts.noFlee;
    // Патрульный крокодил селфи-режима: ходит по маршруту, смотрит конусом и копит внимание
    this.patrol = !!opts.patrol;
    this.patrolPts = opts.patrolPts || [];
    this.patrolIdx = 0;
    this.patrolWait = rand(0.4, 1.4);
    this.patrolSpeed = opts.patrolSpeed ?? 1.45;
    this.visionRange = opts.visionRange ?? 6.4;
    this.visionHalf = opts.visionHalf ?? 0.6;
    this.watch = 0;
    this.visionCone = null;

    this.x = opts.x;
    this.z = opts.z;
    this.y = 0;
    this.yaw = opts.yaw ?? 0;
    this.targetYaw = this.yaw;
    // База для осмотра на точке маршрута: обязательно после инициализации yaw
    this.patrolLook = this.yaw;

    this.state = this.patrol ? 'patrol' : 'idle';
    this.stateTime = 0;
    this.inPool = false;
    this.moving = false;
    this.walkInt = 0;
    this.walkPhase = Math.random() * 6;
    this.animTime = Math.random() * 10;
    this.phase = Math.random() * 10;

    this.knockX = 0;
    this.knockZ = 0;
    this.flash = 0;
    this.squash = 0;
    this.hitWhip = 0;
    this.hitSide = 1;
    this.hopTime = 0;
    this.hopAmp = 0;

    // Пасть: в покое крокодил иногда греется с приоткрытой пастью
    this.baskOpen = opts.openMouth ?? Math.random() < 0.5;
    this.baskTimer = this.baskOpen ? rand(1.6, 2.8) : rand(0.8, 1.7);
    this.mouthTarget = this.baskOpen ? 0.56 : 0.02;
    this.mouthOpen = this.mouthTarget;
    // Живость: в покое крокодил осматривается по сторонам и изредка бьёт хвостом
    this.lookTimer = rand(1.2, 3.4);
    this.lookTarget = 0;
    this.lookCur = 0;
    this.lookTilt = Math.random() < 0.5 ? 1 : -1;
    this.flickT = 0;

    this.stunTime = 0.36;
    this.stunOpen = false;
    this.stinkTime = 0;
    // Говно на шкуре: сколько секунд крокодил ходит перепачканным и трясёт головой
    this.poopT = 0;
    this._poopShown = false;
    this.poopSplats = [];
    this.poopMat = null;
    this.headShakeT = 0;
    this.attackCooldown = rand(0.35, 0.75);
    this.biteResolved = false;

    this.blinkTimer = rand(1.2, 4.0);
    this.blink = 0;
    this.lidCur = 0;
    this.eyeGlow = 0;
    // Текущее выражение морды: наклон и подъём бровей, ширина зрачка и глаза
    this.browTiltCur = 0.16;
    this.browLiftCur = 0;
    this.pupilCur = 1;
    this.eyeKCur = 1;
    // Эмоции: сколько секунд крокодил бесится после удара по морде и признал ли поражение
    this.rageT = 0;
    this.rageDur = 2.6;
    this.defeated = false;
    // Плавный переход к красным глазам и бровям разъярённого крокодила
    this.angerK = 0;
    // Вторая фаза босса: на половине здоровья звереет и ускоряется
    this.enraged = false;
    this.enrageAt = this.isBoss ? Math.max(1, Math.ceil(this.maxHp * 0.5)) : 0;

    this.swimAngle = 0;
    this.swimRadius = POOL.r - 2.2;
    this.swimDir = 1;
    this.swimAngular = rand(0.22, 0.36);

    this.diveAngle = 0;
    this.diveFromX = 0;
    this.diveFromZ = 0;
    this.diveToX = 0;
    this.diveToZ = 0;
    this.diveToR = POOL.r - 2.2;
    this.diveDur = 0.5;

    this.root = new THREE.Group();
    this.root.name = `croc-${this.name}`;
    this.rig = new THREE.Group();
    this.root.add(this.rig);
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.yaw;
    this.root.scale.setScalar(this.worldScale);
    scene.add(this.root);

    this.buildModel();
    this.buildVisionCone();
    this.animate(0);
    this.root.updateMatrixWorld(true);
  }

  /** Конус зрения патрульного: плоский сектор на песке перед мордой, виден только на патруле. */
  buildVisionCone() {
    const half = this.visionHalf;
    const geo = new THREE.CircleGeometry(1, 24, -Math.PI / 2 - half, half * 2);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const cone = new THREE.Mesh(geo, mat);
    const r = this.visionRange / this.worldScale;
    cone.scale.set(r, 1, r);
    cone.position.y = 0.05 / this.worldScale;
    cone.visible = this.patrol && this.state === 'patrol';
    cone.renderOrder = 2;
    this.root.add(cone);
    this.visionCone = cone;
  }

  _syncCone() {
    if (!this.visionCone) return;
    const on = this.patrol && this.state === 'patrol';
    this.visionCone.visible = on;
    if (!on) return;
    const m = this.visionCone.material;
    m.opacity = 0.13 + 0.34 * this.watch;
    m.color.setHex(this.watch > 0.62 ? 0xff5d47 : this.watch > 0.28 ? 0xff9a3d : 0xffe066);
  }

  // ============================================================
  //  МОДЕЛЬ
  // ============================================================

  buildModel() {
    const baseColor = new THREE.Color(this.isBoss ? 0x48612f : this.color);
    if (this.hueShift) baseColor.offsetHSL(this.hueShift, 0, 0);
    const darkColor = baseColor.clone().multiplyScalar(0.6);

    const std = (color, extra = {}) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.86,
        metalness: 0,
        flatShading: true,
        emissive: 0xffffff,
        emissiveIntensity: 0,
        ...extra,
      });

    this.mats = {
      body: std(baseColor),
      dark: std(darkColor),
      belly: std(0xdcc47a),
      jaw: std(0xc7ae64, { roughness: 0.82 }),
      mouth: new THREE.MeshStandardMaterial({ color: 0x8f2733, roughness: 0.7, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0 }),
      tongue: new THREE.MeshStandardMaterial({ color: 0xd95762, roughness: 0.68, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0 }),
      tooth: new THREE.MeshStandardMaterial({ color: 0xfff3d6, roughness: 0.45, flatShading: true }),
      // toneMapped: false — чтобы ярость давала чистый красный, а не оранжевый от ACES
      eye: new THREE.MeshStandardMaterial({ color: 0xffc233, emissive: 0x8a4a00, emissiveIntensity: 0.55, roughness: 0.3, flatShading: true, toneMapped: false }),
      brow: std(darkColor),
      pupil: new THREE.MeshBasicMaterial({ color: 0x130c08 }),
      nostril: new THREE.MeshBasicMaterial({ color: 0x1c110b }),
      ringRim: new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
      ringFill: new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    };
    const M = this.mats;
    // Цвета разъяренного крокодила: красным наливаются только глаза, брови не перекрашиваем
    this._eyeBase = M.eye.color.clone();
    this._eyeBaseEm = M.eye.emissive.clone();
    this._eyeAngry = new THREE.Color(0xff0000);
    this._eyeAngryEm = new THREE.Color(0xff0000);
    // Общая кожа с вершинными цветами (п.17): туловище, брюхо, челюсть, пасть,
    // язык, зубы и тёмные шипы сливаются в один меш на каждую жёсткую часть.
    // Свечение при ударе идёт через emissiveIntensity этой кожи.
    const skin = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0,
      flatShading: true,
      vertexColors: true,
      emissive: 0xffffff,
      emissiveIntensity: 0,
    });
    M.skin = skin;
    const rebind = new Map(
      [M.body, M.dark, M.belly, M.jaw, M.mouth, M.tongue, M.tooth].map((m) => [m, { material: skin, color: m.color }]),
    );
    // Глаза, зрачки и брови шевелятся отдельно, их не сливаем
    const keepHead = [];
    const rig = this.rig;

    // --- Туловище: цепочка из пяти сегментов от шеи к хвосту ---
    // Сегменты вложены друг в друга, поэтому поворот каждого уводит в сторону всё, что позади него:
    // так по телу бежит змеиная волна, а не крутится целиком одна бочка.
    const bodyDefs = [
      { z: 0.72, y: 0.7, w: 0.5, h: 0.38 },
      { z: 0.3, y: 0.64, w: 0.64, h: 0.44 },
      { z: -0.12, y: 0.62, w: 0.72, h: 0.47 },
      { z: -0.54, y: 0.61, w: 0.68, h: 0.44 },
      { z: -0.96, y: 0.6, w: 0.58, h: 0.39 },
    ];
    const BODY_STEP = 0.42;
    const BODY_ZR = 0.42;
    this.bodySegs = [];
    let bodyParent = rig;
    for (let i = 0; i < bodyDefs.length; i++) {
      const d = bodyDefs[i];
      const seg = new THREE.Group();
      seg.position.set(0, 0, i === 0 ? d.z : -BODY_STEP);
      bodyParent.add(seg);
      addPart(seg, new THREE.SphereGeometry(1, 10, 7), M.body, [0, d.y, 0], [d.w, d.h, BODY_ZR], true);
      addPart(seg, new THREE.SphereGeometry(1, 9, 6), M.belly, [0, d.y - d.h * 0.36, 0], [d.w * 0.9, d.h * 0.68, BODY_ZR * 0.93], true);
      this.bodySegs.push(seg);
      bodyParent = seg;
    }

    // --- Голова ---
    // Шея теперь первый сегмент тела, голова сидит на нём (1.02 от центра тела минус 0.72)
    this.headBaseZ = 0.3;
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.94, this.headBaseZ);
    this.bodySegs[0].add(this.headPivot);
    const hp = this.headPivot;

    // Череп и жевательные «щёки»
    addPart(hp, new THREE.SphereGeometry(1, 9, 6), M.body, [0, 0.0, 0.1], [0.43, 0.29, 0.4], true);
    for (const side of [-1, 1]) {
      addPart(hp, new THREE.SphereGeometry(1, 7, 5), M.body, [side * 0.28, -0.03, 0.2], [0.19, 0.19, 0.3], true);
    }

    // Верхняя часть морды
    addPart(hp, taperedBoxGeometry(0.64, 0.26, 0.34, 0.16, 0.88), M.body, [0, 0.02, 0.3], [1, 1, 1], true);
    addPart(hp, taperedBoxGeometry(0.34, 0.155, 0.22, 0.1, 0.13), M.body, [0, 0.02, 1.17], [1, 1, 1], true);

    // Нёбо (верхняя часть пасти), повторяет форму морды, не торчит по бокам
    addPart(hp, taperedBoxGeometry(0.56, 0.032, 0.28, 0.028, 0.86), M.mouth, [0, -0.085, 0.32]);
    // Горло за челюстным суставом, чтобы в открытой пасти не было пустоты
    addPart(hp, new THREE.SphereGeometry(1, 8, 5), M.mouth, [0, -0.1, 0.36], [0.25, 0.17, 0.24]);

    // Глаза, веки, брови и ноздри
    this.eyes = [];
    this.brows = [];
    for (const side of [-1, 1]) {
      const eye = addPart(hp, new THREE.SphereGeometry(0.095, 8, 6), M.eye, [side * 0.265, 0.225, 0.26], [1, 0.95, 0.9]);
      const pupil = addPart(hp, new THREE.SphereGeometry(0.04, 6, 5), M.pupil, [side * 0.32, 0.235, 0.305], [0.38, 1.05, 0.62]);
      this.eyes.push({ eye, pupil, baseZ: pupil.position.z });
      keepHead.push(eye, pupil);
      // Бровастая надбровная дуга: двигается отдельно, показывая злость, испуг или сон
      const brow = addPart(hp, new THREE.BoxGeometry(0.26, 0.085, 0.27), M.brow, [side * 0.25, 0.315, 0.23]);
      brow.rotation.z = -side * 0.16;
      brow.rotation.x = -0.12;
      keepHead.push(brow);
      this.brows.push({ mesh: brow, side, y: brow.position.y });
      addPart(hp, new THREE.SphereGeometry(0.055, 6, 5), M.dark, [side * 0.085, 0.115, 1.16], [1, 0.7, 1.2]);
      addPart(hp, new THREE.SphereGeometry(0.024, 5, 4), M.nostril, [side * 0.085, 0.153, 1.2], [1, 0.6, 1.2]);
    }

    // Рога (у некоторых особей)
    if (this.hasHorns) {
      for (const side of [-1, 1]) {
        const horn = addPart(hp, new THREE.ConeGeometry(0.06, 0.25, 6), M.dark, [side * 0.18, 0.32, 0.2], [1, 1, 1], true);
        horn.rotation.z = -side * 0.3;
        horn.rotation.x = -0.2;
      }
    }

    // Верхние зубы: растут вниз по краям морды
    const upperToothGeo = new THREE.ConeGeometry(0.055, 0.16, 5);
    const upperFangGeo = new THREE.ConeGeometry(0.072, 0.22, 5);
    const upperZ = [0.5, 0.66, 0.82, 0.97, 1.1];
    for (const side of [-1, 1]) {
      for (let i = 0; i < upperZ.length; i++) {
        const z = upperZ[i];
        const t = clamp((z - 0.3) / 0.88, 0, 1);
        const halfW = lerp(0.32, 0.17, t);
        const bottomY = lerp(-0.11, -0.06, t);
        const isFang = i === 2;
        const h = isFang ? 0.22 : 0.16;
        const tooth = addPart(hp, isFang ? upperFangGeo : upperToothGeo, M.tooth, [side * (halfW - 0.025), bottomY - h * 0.34, z]);
        tooth.rotation.z = Math.PI + side * 0.08;
      }
    }

    // Нижняя челюсть на шарнире
    this.jawPivot = new THREE.Group();
    this.jawPivot.position.set(0, -0.13, 0.34);
    hp.add(this.jawPivot);
    const jp = this.jawPivot;
    addPart(jp, taperedBoxGeometry(0.52, 0.12, 0.28, 0.09, 0.84), M.jaw, [0, -0.075, 0.03], [1, 1, 1], true);
    // Дно пасти и язык
    addPart(jp, taperedBoxGeometry(0.46, 0.02, 0.24, 0.018, 0.8), M.mouth, [0, -0.005, 0.05]);
    addPart(jp, new THREE.SphereGeometry(1, 8, 5), M.tongue, [0, 0.02, 0.5], [0.11, 0.03, 0.27]);
    addPart(jp, new THREE.SphereGeometry(1, 7, 5), M.mouth, [0, -0.02, 0.14], [0.2, 0.05, 0.12]);

    // Нижние зубы: растут вверх из челюсти
    const lowerToothGeo = new THREE.ConeGeometry(0.05, 0.15, 5);
    const lowerFangGeo = new THREE.ConeGeometry(0.066, 0.2, 5);
    const lowerZ = [0.06, 0.2, 0.34, 0.48, 0.62, 0.75];
    for (const side of [-1, 1]) {
      for (let i = 0; i < lowerZ.length; i++) {
        const z = lowerZ[i];
        const t = clamp(z / 0.84, 0, 1);
        const halfW = lerp(0.26, 0.14, t);
        const isFang = i === 2 || i === 5;
        const h = isFang ? 0.2 : 0.15;
        addPart(jp, isFang ? lowerFangGeo : lowerToothGeo, M.tooth, [side * (halfW - 0.012), -0.015 + h * 0.36, z]);
      }
    }

    // Якоря для прицеливания, частиц и подписи
    this.mouthAnchor = new THREE.Object3D();
    this.mouthAnchor.position.set(0, -0.2, 0.74);
    hp.add(this.mouthAnchor);

    this.faceAnchor = new THREE.Object3D();
    this.faceAnchor.position.set(0, -0.02, 1.22);
    hp.add(this.faceAnchor);

    this.headAnchor = new THREE.Object3D();
    this.headAnchor.position.set(0, 0.1, 0.62);
    hp.add(this.headAnchor);

    this.coreAnchor = new THREE.Object3D();
    this.coreAnchor.position.set(0, 0.72, 0.2);
    rig.add(this.coreAnchor);

    // --- Гребень на спине: шипы сидят на сегменте, который в этой точке выше всех, и гнутся вместе с телом ---
    const scuteGeo = new THREE.ConeGeometry(0.12, 0.22, 4);
    for (let i = 0; i < 10; i++) {
      const z = -1.26 + i * 0.225;
      let top = -Infinity;
      let host = 0;
      for (let k = 0; k < bodyDefs.length; k++) {
        const d = bodyDefs[k];
        const q = 1 - (0.13 / d.w) ** 2 - ((z - d.z) / BODY_ZR) ** 2;
        if (q <= 0) continue;
        const t = d.y + d.h * Math.sqrt(q);
        if (t > top) {
          top = t;
          host = k;
        }
      }
      if (!isFinite(top)) continue;
      const hostZ = bodyDefs[host].z;
      for (const side of [-1, 1]) {
        const scute = addPart(this.bodySegs[host], scuteGeo, M.dark, [side * 0.13, top - 0.02, z - hostZ]);
        scute.rotation.y = Math.PI / 4;
        scute.scale.setScalar(0.82 + ((i * 7 + (side + 1) * 3) % 5) * 0.05);
      }
      // Второй ряд шипов по центру (у некоторых особей)
      if (this.scuteRows === 2) {
        const cScute = addPart(this.bodySegs[host], scuteGeo, M.dark, [0, top - 0.06, z - hostZ]);
        cScute.rotation.y = Math.PI / 4;
        cScute.scale.setScalar(0.7);
      }
    }

    // --- Хвост из четырёх сегментов: растёт из последнего сегмента тела ---
    this.tail = [];
    const tailRoot = new THREE.Group();
    tailRoot.position.set(0, 0.58, -1.42 + 0.96);
    this.bodySegs[this.bodySegs.length - 1].add(tailRoot);
    let parent = tailRoot;
    let w = 0.43;
    let h = 0.31;
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Group();
      seg.position.z = i === 0 ? 0 : -0.47;
      parent.add(seg);
      addPart(seg, new THREE.SphereGeometry(1, 7, 5), M.body, [0, 0, -0.24], [w, h, 0.6], true);
      const sc = addPart(seg, new THREE.ConeGeometry(0.09, h * 0.65, 4), M.dark, [0, h + 0.015, -0.24]);
      sc.rotation.y = Math.PI / 4;
      this.tail.push(seg);
      parent = seg;
      w *= 0.76;
      h *= 0.78;
    }

    // --- Лапы: растут из сегментов тела, плечевой шар в теле закрывает стык, ---
    // --- ниже бедро, колено (shin) и ступня с тремя пальцами и когтями ---
    // Передние лапы висят на втором сегменте (z = 0.30), задние на последнем (z = -0.96):
    // так они едут вместе с волной тела, а не остаются на месте, когда туловище изгибается.
    this.legs = [];
    const segRestZ = [0.72, 0.3, -0.12, -0.54, -0.96];
    const legDefs = [
      { x: 0.46, z: 0.5, phase: 0, side: 1, seg: 1 },
      { x: -0.46, z: 0.5, phase: Math.PI, side: -1, seg: 1 },
      { x: 0.5, z: -1.04, phase: Math.PI, side: 1, seg: 4 },
      { x: -0.5, z: -1.04, phase: 0, side: -1, seg: 4 },
    ];
    const thighGeo = new THREE.SphereGeometry(1, 7, 5);
    const shinGeo = new THREE.SphereGeometry(1, 6, 5);
    const padGeo = new THREE.SphereGeometry(1, 7, 4);
    const toeGeo = new THREE.SphereGeometry(1, 5, 4);
    const clawGeo = new THREE.ConeGeometry(0.04, 0.13, 4);
    for (const def of legDefs) {
      const side = def.side;
      // Бедро качается в бедре (group), ниже колено (shin) и ступня (foot)
      const group = new THREE.Group();
      group.position.set(def.x, 0.55, def.z - segRestZ[def.seg]);
      this.bodySegs[def.seg].add(group);
      // Шар на оси вращения сидит в теле и при любом взмахе закрывает стык бедра с боком
      addPart(group, thighGeo, M.body, [side * 0.02, 0.02, 0], [0.21, 0.21, 0.26], true);
      // Само бедро начинается глубже в теле и выходит из-под бока, а не висит снаружи шаром
      addPart(group, thighGeo, M.body, [side * 0.08, -0.12, 0], [0.23, 0.28, 0.27], true);
      const shin = new THREE.Group();
      shin.position.set(side * 0.16, -0.24, 0.02);
      group.add(shin);
      addPart(shin, shinGeo, M.body, [0, -0.07, 0], [0.105, 0.17, 0.125], true);
      const foot = new THREE.Group();
      foot.position.set(0, -0.16, 0.01);
      shin.add(foot);
      addPart(foot, padGeo, M.body, [0, -0.02, 0.06], [0.14, 0.065, 0.19], true);
      // Три пальца веером вперёд и тёмный коготь на каждом
      for (const k of [-1, 0, 1]) {
        const a = k * 0.5;
        const sx = Math.sin(a);
        const cz = Math.cos(a);
        const toe = addPart(foot, toeGeo, M.body, [sx * 0.1, -0.025, 0.12 + cz * 0.1], [0.045, 0.042, 0.11], true);
        toe.rotation.y = a;
        const claw = addPart(foot, clawGeo, M.dark, [sx * 0.22, -0.03, 0.12 + cz * 0.22]);
        claw.rotation.order = 'YXZ';
        claw.rotation.y = a;
        claw.rotation.x = Math.PI / 2;
      }
      this.legs.push({ group, shin, foot, phase: def.phase, side, baseY: 0.55 });
    }

    // --- Сборка модели (п.17): каждая жёсткая часть — один меш кожи, ---
    // --- вместо десятков сфер и конусов. Глаза, зрачки и брови остаются отдельными. ---
    for (const seg of this.bodySegs) mergeRigid(seg, { rebind });
    mergeRigid(this.headPivot, { skip: keepHead, rebind });
    mergeRigid(this.jawPivot, { rebind });
    for (const seg of this.tail) mergeRigid(seg, { rebind });
    for (const leg of this.legs) {
      mergeRigid(leg.group, { rebind });
      mergeRigid(leg.shin, { rebind });
      mergeRigid(leg.foot, { rebind });
    }
    // Исходные материалы ушли в кожу: освобождаем их и убираем из списка
    for (const key of ['body', 'belly', 'jaw', 'mouth', 'tongue', 'tooth']) {
      M[key].dispose();
      delete this.mats[key];
    }

    // --- Говно на шкуре: блямбы на морде, челюсти, спине и боках ---
    // Появляются, когда в крокодила попали говном, и держатся, пока он не смоется в бассейне.
    this.poopMat = new THREE.MeshStandardMaterial({ color: 0x5c3d18, roughness: 0.96, metalness: 0, flatShading: true });
    this.poopSplats = [];
    const addSplat = (parent, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 7, 5), this.poopMat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.set(rx, ry, rz);
      m.visible = false;
      parent.add(m);
      this.poopSplats.push(m);
    };
    // Морда: большая лепёшка на носу, потёки на щеке, кончике морды и по бокам
    addSplat(this.headPivot, 0.02, 0.17, 0.6, 0.26, 0.065, 0.3);
    addSplat(this.headPivot, 0.2, 0.1, 0.86, 0.13, 0.05, 0.17, 0.2, 0, -0.3);
    addSplat(this.headPivot, -0.15, 0.06, 1.1, 0.1, 0.045, 0.12, 0, 0, 0.25);
    addSplat(this.headPivot, -0.31, 0.06, 0.34, 0.075, 0.17, 0.2, 0, 0, 0.2);
    addSplat(this.headPivot, 0.27, -0.03, 0.3, 0.1, 0.13, 0.17, 0, 0, -0.25);
    addSplat(this.headPivot, -0.06, 0.13, 0.34, 0.1, 0.045, 0.12);
    // Челюсть
    addSplat(this.jawPivot, 0.05, -0.02, 0.46, 0.14, 0.04, 0.2, 0.12, 0, 0.1);
    addSplat(this.jawPivot, -0.16, -0.03, 0.22, 0.09, 0.04, 0.14, 0, 0, 0.2);
    // Спина и бока
    addSplat(this.bodySegs[0], 0.12, 1.09, 0.0, 0.19, 0.055, 0.21, 0, 0.3, 0.12);
    addSplat(this.bodySegs[1], -0.2, 1.07, 0.0, 0.16, 0.055, 0.2, 0, 0, -0.3);
    addSplat(this.bodySegs[1], 0.0, 1.08, -0.18, 0.1, 0.045, 0.13);
    addSplat(this.bodySegs[2], 0.28, 1.02, 0.02, 0.14, 0.06, 0.19, 0, 0, 0.35);
    addSplat(this.bodySegs[2], -0.1, 1.09, 0.12, 0.1, 0.045, 0.12);
    addSplat(this.bodySegs[3], 0.18, 1.05, -0.04, 0.11, 0.05, 0.14, 0, 0, 0.2);

    // --- Красное кольцо-телеграф под крокодилом ---
    this.alertRing = new THREE.Group();
    const fill = new THREE.Mesh(new THREE.CircleGeometry(1.2, 26), M.ringFill);
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.06;
    fill.renderOrder = 11;
    const rim = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.42, 30), M.ringRim);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.066;
    rim.renderOrder = 12;
    this.alertRing.add(fill, rim);
    this.alertRing.visible = false;
    this.scene.add(this.alertRing);
  }

  // ============================================================
  //  СОСТОЯНИЯ
  // ============================================================

  setState(state) {
    this.state = state;
    this.stateTime = 0;
    switch (state) {
      case 'chase':
        this.attackCooldown = Math.max(this.attackCooldown, 0.3);
        this.mouthTarget = 0.025;
        this.baskOpen = false;
        this.alertRing.visible = false;
        break;
      case 'windup':
        this.attackCooldown = 0;
        this.baskOpen = false;
        this.stunOpen = false;
        this.hooks.onWindup?.(this);
        break;
      case 'lunge':
        this.biteResolved = false;
        this.mouthTarget = 0.01;
        this.alertRing.visible = false;
        this.hooks.onSnap?.(this);
        this.hooks.onLunge?.(this);
        break;
      case 'stir':
        this.baskOpen = false;
        this.mouthTarget = 0.02;
        this.alertRing.visible = false;
        this.hooks.onStir?.(this);
        break;
      case 'recover':
        this.mouthTarget = 0.52;
        this.alertRing.visible = false;
        // Окно крита открылось: звонкий тик и золотое кольцо подсказывают, что пора бить
        this.hooks.onRecover?.(this);
        break;
      case 'stunned':
        this.biteResolved = true;
        this.mouthTarget = this.stunOpen ? (this.stinkTime > 0 ? 0.5 : 0.42) : 0.015;
        this.alertRing.visible = false;
        break;
      case 'flee':
        this.attackCooldown = 0;
        this.baskOpen = false;
        this.stunOpen = false;
        this.mouthTarget = 0.02;
        this.alertRing.visible = false;
        break;
      case 'dive':
        this.mouthTarget = 0.01;
        this.alertRing.visible = false;
        break;
      case 'swim':
        this.mouthTarget = 0.02;
        this.alertRing.visible = false;
        break;
    }
    this._syncCone();
  }

  alert() {
    if (this.photoPacified || (this.state !== 'idle' && this.state !== 'patrol') || this.inPool) return;
    this.attackCooldown = rand(0.3, 0.6);
    this.setState('chase');
    this.hooks.onAggro?.(this);
  }

  /** Крокодил спит (ночная смена, ещё не заметил игрока). */
  isSleeping() {
    return this.sleepy && this.state === 'idle' && !this.inPool;
  }

  /** Разбудить шумом: сначала просыпается, потом бросается в погоню. */
  stir() {
    if (this.photoPacified || this.state !== 'idle' || this.inPool) return false;
    this.baskOpen = false;
    this.baskTimer = rand(0.8, 1.6);
    this.mouthTarget = 0.02;
    this.attackCooldown = rand(0.4, 0.75);
    this.setState('stir');
    return true;
  }

  /**
   * Снова укладывается спать: герой убежал далеко, погоня прекращается.
   * Нужно в режиме селфи, чтобы проснувшегося крокодила можно было сфотографировать позже.
   */
  calmDown() {
    if (this.photoPacified || this.inPool || this.state === 'flee' || this.state === 'dive' || this.state === 'swim') return false;
    this.hp = this.maxHp;
    this.defeated = false;
    this.rageT = 0;
    this.stinkTime = 0;
    this.stunTime = 0;
    this.stunOpen = false;
    this.biteResolved = false;
    this.attackCooldown = 0;
    this.baskTimer = rand(0.8, 1.6);
    this.setState('idle');
    this.stateTime = 0;
    return true;
  }

  /**
   * Кадр сделан: крокодил остаётся спать навсегда — его больше не разбудить
   * ни шагами, ни шумом, ни ударом. Нужно, чтобы селфи-режим не превращался
   * в погоню сразу после фотографии.
   */
  pacifyPhoto() {
    this.photoPacified = true;
    if (this.state === 'idle' && !this.inPool) return true;
    if (this.inPool || this.state === 'flee' || this.state === 'dive' || this.state === 'swim') return false;
    this.hp = this.maxHp;
    this.defeated = false;
    this.rageT = 0;
    this.stinkTime = 0;
    this.stunTime = 0;
    this.stunOpen = false;
    this.biteResolved = false;
    this.attackCooldown = 0;
    this.baskTimer = rand(0.8, 1.6);
    this.setState('idle');
    this.stateTime = 0;
    return true;
  }

  /** Критическое окно: крокодил замахнулся или промахнулся и тяжело дышит. */
  isVulnerable() {
    return this.state === 'windup' || this.state === 'recover';
  }

  isMouthOpen() {
    const openState = this.state === 'idle' || this.state === 'windup' || this.state === 'recover' || (this.state === 'stunned' && this.stunOpen);
    return !this.inPool && openState && this.mouthOpen > 0.3;
  }

  isTargetable() {
    // Убегающего крокодила тоже можно догнать и ударить, пока он не нырнул
    return !this.inPool && this.state !== 'dive';
  }

  startFlee() {
    if (this.inPool || this.state === 'flee' || this.state === 'dive') return false;
    if (this.noFlee) {
      // В режиме яиц убегать некуда: крокодил злится, встряхивается и остаётся на суше
      this.hp = Math.max(1, this.hp);
      this.baskOpen = false;
      this.stunOpen = false;
      this.defeated = false;
      this.rageT = this.rageDur;
      this.stunTime = 0.36;
      this.setState('stunned');
      return false;
    }
    this.hp = 0;
    this.baskOpen = false;
    this.stunOpen = false;
    // Трусливо признаёт поражение и рвётся к воде
    this.defeated = true;
    this.rageT = 0;
    this.setState('flee');
    return true;
  }

  /**
   * Достанет ли начатый выпад до точки (px, pz): считается по тем же правилам, что и
   * настоящий бросок (торможение у тела, дальность пасти, угол). Нужно, чтобы QTE
   * не запускалось, когда герой уже отошёл и крокодил кусает пустоту.
   */
  willLungeBite(px, pz) {
    let x = this.x;
    let z = this.z;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const contact = 1.92 * this.worldScale;
    const reach = 2.35 * this.worldScale;
    const steps = 20;
    const dt = this.lungeDur / steps;
    for (let i = 0; i < steps; i += 1) {
      // Как в update(): stateTime прибавляется до шага, поэтому берём правый конец отрезка
      const k = clamp(((i + 1) * dt) / this.lungeDur, 0, 1);
      const burst = 1 + 0.8 * Math.exp(-k * 8);
      let step = this.lungeSpeed * burst * (1 - 0.34 * k) * dt;
      const ddx = px - x;
      const ddz = pz - z;
      const d0 = Math.hypot(ddx, ddz) || 1;
      const facing = (ddx * fx + ddz * fz) / d0;
      if (facing > 0.05) step = clamp((d0 - contact) / facing, 0, step);
      x += fx * step;
      z += fz * step;
      const d = Math.hypot(px - x, pz - z);
      const f = d > 0.001 ? ((px - x) * fx + (pz - z) * fz) / d : 1;
      if (d < reach && f > 0.18) return true;
    }
    return false;
  }

  takeShovelHit(dirX, dirZ, opts = {}) {
    const crit = !!opts.crit;
    const stink = !!opts.stink;
    // noFlee: не даём крокодилу сбежать в бассейн (селфи — его ещё надо сфотографировать, яйца — он стережёт гнездо)
    const noFlee = !!opts.noFlee || this.noFlee;
    // Броня: обычный бонк отскакивает без урона, пробивают только криты и говно
    if (this.armor && !crit && !stink) {
      this.flash = 0.6;
      this.squash = 0.5;
      this.hitWhip = 0.4;
      this.hitSide = Math.random() < 0.5 ? 1 : -1;
      this.hopTime = HOP_DUR;
      this.hopAmp = -0.08;
      this.knockX += dirX * 1.2;
      this.knockZ += dirZ * 1.2;
      return { fled: false, chased: false, hpLeft: this.hp, dmg: 0, crit: false, stink: false, blocked: true };
    }
    this.flash = crit ? 1.5 : 1;
    // Лопата бьёт сверху вниз: крокодила вдавливает в песок, он расплющивается и отпружинивает
    this.squash = crit ? 2.1 : 1.5;
    this.hitWhip = crit ? 1.6 : 1.0;
    this.hitSide = Math.random() < 0.5 ? 1 : -1;
    this.hopTime = HOP_DUR;
    this.hopAmp = crit ? -0.34 : -0.18;

    // knock — сила отлёта: у контратаки в QTE она своя, заметно мощнее обычного крита
    const kb = (this.isBoss ? 0.72 : 1) * (crit ? opts.knock ?? 6.4 : 3.0);
    this.knockX += dirX * kb;
    this.knockZ += dirZ * kb;

    const dmg = opts.dmg ?? (crit ? 2 : 1);
    const wasFleeing = this.state === 'flee';
    this.hp = Math.max(noFlee ? 1 : 0, this.hp - dmg);
    if (this.isBoss && !wasFleeing && !this.enraged && this.hp > 0 && this.hp <= this.enrageAt) {
      // Вторая фаза: босс звереет, ускоряется и бьёт злее
      this.enraged = true;
      this.chaseSpeed *= 1.18;
      this.lungeSpeed *= 1.12;
      this.windupTime = Math.max(0.5, this.windupTime * 0.84);
      this.turnSpeed *= 1.1;
      this.hooks.onEnrage?.(this);
    }
    if (wasFleeing) {
      // Догнал убегающего: он спотыкается, замирает с открытой пастью, а потом снова рвётся к воде
      this.stunOpen = true;
      this.stunTime = opts.stunTime ?? (crit ? SHOVEL.chaseCritStun : SHOVEL.chaseStun);
      this.stinkTime = stink ? this.stunTime : 0;
      if (stink) {
        this.poopSplat(20);
        this.headShakeT = Math.max(this.headShakeT, this.stunTime + 0.5);
      }
      this.defeated = true;
      this.rageT = 0;
      this.setState('stunned');
      return { fled: false, chased: true, hpLeft: 0, dmg, crit, stink };
    }
    if (this.hp <= 0) {
      this.startFlee();
      return { fled: !noFlee, hpLeft: 0, dmg, crit };
    }

    // Живой, но получил по морде: бесится, потом кинется мстить
    this.defeated = false;
    this.rageT = this.rageDur;
    this.stunOpen = crit || stink;
    this.stunTime = opts.stunTime ?? (crit ? 0.95 : (stink ? 1.1 : 0.36));
    if (stink) {
      this.stinkTime = this.stunTime;
      this.poopSplat(20);
      this.headShakeT = Math.max(this.headShakeT, this.stunTime + 0.5);
    }
    this.setState('stunned');
    return { fled: false, hpLeft: this.hp, dmg, crit, stink };
  }

  sandInMouth(isPoop = false, opts = {}) {
    if (this.inPool || this.state === 'flee' || this.state === 'dive') return { fled: false, boss: false };
    this.flash = 1.35;
    this.squash = 1.15;
    this.hitWhip = 0.9;
    this.hopTime = HOP_DUR;
    this.hopAmp = 0.3;
    const kb = this.isBoss ? 0.5 : 1.0;
    this.knockX -= Math.sin(this.yaw) * 4.8 * kb;
    this.knockZ -= Math.cos(this.yaw) * 4.8 * kb;
    if (isPoop) {
      this.poopSplat(20);
      this.headShakeT = Math.max(this.headShakeT, 1.2);
    }
    if (this.isBoss) {
      // Босс не сдаётся от одного броска: песок или говно в пасть только злит,
      // ненадолго вырубает и заставляет трясти головой, а атака при этом сбивается
      this.defeated = false;
      this.rageT = this.rageDur;
      this.stunOpen = false;
      this.stunTime = opts.stun ?? (isPoop ? 0.6 : 0.42);
      this.stinkTime = isPoop ? this.stunTime : 0;
      this.headShakeT = Math.max(this.headShakeT, this.stunTime + 0.5);
      this.setState('stunned');
      return { fled: false, boss: true };
    }
    const fled = this.startFlee();
    return { fled, boss: false };
  }

  /**
   * Бросок в морду мимо пасти. Песок просто сбивает с толку, а говно бьёт по здоровью,
   * надолго вырубает с приоткрытой пастью и воняет. Возвращает { hit, fled, hpLeft }.
   */
  sandFace(dirX = 0, dirZ = 0, opts = {}) {
    if (this.inPool || this.state === 'flee' || this.state === 'dive') return { hit: false, fled: false, hpLeft: this.hp };
    const stink = !!opts.stink;
    const dmg = opts.dmg ?? 0;
    const bossKb = this.isBoss ? 0.45 : 1;
    this.flash = stink ? 1.25 : 0.55;
    this.squash = stink ? 1.25 : 0.7;
    this.hitWhip = stink ? 1.15 : 0.4;
    this.hitSide = Math.random() < 0.5 ? 1 : -1;
    this.hopTime = HOP_DUR;
    this.hopAmp = stink ? 0.24 : 0.1;
    // Босс не замирает с распахнутой пастью от одного броска
    this.stunOpen = stink && !this.isBoss;
    this.knockX += dirX * (stink ? 4.4 : 2.2) * bossKb;
    this.knockZ += dirZ * (stink ? 4.4 : 2.2) * bossKb;
    if (stink) {
      this.poopSplat(20);
      this.headShakeT = Math.max(this.headShakeT, 1.4);
    }

    this.hp = Math.max(this.noFlee ? 1 : 0, this.hp - dmg);
    if (this.hp <= 0) {
      const fled = this.startFlee();
      return { hit: true, fled, hpLeft: 0 };
    }

    // Получил по морде и остался жив: злится. Атака сбивается, а босс ещё и
    // выходит из оглушения заметно быстрее обычного крокодила
    this.rageT = this.rageDur;
    let stun = opts.stun ?? (stink ? 1.2 : 0.42);
    if (this.isBoss) stun = Math.max(0.3, stun * 0.45);
    this.stunTime = stun;
    this.stinkTime = stink ? this.stunTime : 0;
    this.setState('stunned');
    return { hit: true, fled: false, hpLeft: this.hp, boss: this.isBoss };
  }

  getMouthWorld(out) {
    return this.mouthAnchor.getWorldPosition(out);
  }

  getFaceWorld(out) {
    return this.faceAnchor.getWorldPosition(out);
  }

  getImpactWorld(out) {
    return this.headAnchor.getWorldPosition(out);
  }

  getCoreWorld(out) {
    return this.coreAnchor.getWorldPosition(out);
  }

  // ============================================================
  //  ДВИЖЕНИЕ
  // ============================================================

  avoidPool(dx, dz) {
    const lookX = this.x + dx * 1.7;
    const lookZ = this.z + dz * 1.7;
    const adx = lookX - POOL.x;
    const adz = lookZ - POOL.z;
    if (Math.hypot(adx, adz) >= POOL.r + 1.3) return [dx, dz];

    const rx = this.x - POOL.x;
    const rz = this.z - POOL.z;
    const rl = Math.hypot(rx, rz) || 1;
    const nx = rx / rl;
    const nz = rz / rl;
    let tx = -nz;
    let tz = nx;
    if (tx * dx + tz * dz < 0) {
      tx = -tx;
      tz = -tz;
    }
    const sx = nx * 1.0 + tx * 1.15;
    const sz = nz * 1.0 + tz * 1.15;
    const sl = Math.hypot(sx, sz) || 1;
    return [sx / sl, sz / sl];
  }

  clampLand(allowPoolApproach = false) {
    const minPool = POOL.r + (allowPoolApproach ? 0.05 : 0.8);
    const pdx = this.x - POOL.x;
    const pdz = this.z - POOL.z;
    const pd = Math.hypot(pdx, pdz) || 1;
    if (pd < minPool) {
      this.x = POOL.x + (pdx / pd) * minPool;
      this.z = POOL.z + (pdz / pd) * minPool;
    }
    const rr = Math.hypot(this.x, this.z);
    if (rr > ARENA.crocBound) {
      this.x *= ARENA.crocBound / rr;
      this.z *= ARENA.crocBound / rr;
    }
  }

  startDive() {
    this.baskOpen = false;
    this.stunOpen = false;
    this.knockX = 0;
    this.knockZ = 0;
    this.diveAngle = Math.atan2(this.x - POOL.x, this.z - POOL.z);
    this.diveFromX = this.x;
    this.diveFromZ = this.z;
    // Ныряем по радиусу от своего берега и сразу попадаем на круг плавания — без скачка в воде
    const landR = clamp(POOL.r - rand(1.6, 2.5), 2.9, 4.2);
    this.diveToR = landR;
    this.diveToX = POOL.x + Math.sin(this.diveAngle) * landR;
    this.diveToZ = POOL.z + Math.cos(this.diveAngle) * landR;
    this.setState('dive');
  }

  /** Показать или скрыть говно на шкуре. */
  _showPoop(show) {
    this._poopShown = show;
    if (!this.poopSplats) return;
    for (const m of this.poopSplats) m.visible = show;
  }

  /** Перепачкать крокодила говном: блямбы на шкуре видны несколько секунд. */
  poopSplat(dur = 18) {
    this.poopT = Math.max(this.poopT, dur);
    if (!this._poopShown) this._showPoop(true);
  }

  enterSwim(angleFromCenter, startRadius = null) {
    this.inPool = true;
    this.hp = 0;
    this.baskOpen = false;
    this.stunOpen = false;
    this.defeated = false;
    this.rageT = 0;
    // В воде говно смывается
    this.poopT = 0;
    this.headShakeT = 0;
    this._showPoop(false);
    this.knockX = 0;
    this.knockZ = 0;
    this.swimAngle = angleFromCenter;
    this.swimRadius = startRadius != null ? startRadius : clamp(POOL.r - rand(1.6, 2.5), 2.9, 4.2);
    this.swimDir = Math.random() < 0.5 ? 1 : -1;
    this.swimAngular = rand(0.2, 0.34);
    this.x = POOL.x + Math.sin(this.swimAngle) * this.swimRadius;
    this.z = POOL.z + Math.cos(this.swimAngle) * this.swimRadius;
    this.y = SWIM_Y;
    this.setState('swim');
    this.yaw = this.swimAngle + this.swimDir * (Math.PI / 2);
  }

  update(dt, ctx = {}) {
    if (dt <= 0) return;
    const { playerPos = null, playerActive = true, allowAggro = true } = ctx;
    const px = playerPos ? playerPos.x : 999;
    const pz = playerPos ? playerPos.z : 999;
    const dx = px - this.x;
    const dz = pz - this.z;
    const dist = Math.hypot(dx, dz);
    const targetYaw = Math.atan2(dx, dz);

    // QTE: пока открыта полоса уворота (или выпад ждёт своей очереди), крокодил замирает
    // на месте с распахнутой пастью. Иначе за супер-слоу-мо он успевал дотянуться и
    // укусить раньше, чем бегунок доходил до зоны, и QTE проваливалось мгновенно
    if (this.state === 'lunge' && ctx.holdLunge && ctx.holdLunge.has(this)) {
      this.mouthTarget = 0.94;
      this.moving = false;
      this.animate(dt);
      this.root.updateMatrixWorld(true);
      return;
    }

    this.stateTime += dt;
    if (this.flickT > 0) this.flickT = Math.max(0, this.flickT - dt);
    this.moving = false;
    if (this.hopTime > 0) this.hopTime = Math.max(0, this.hopTime - dt);
    if (this.stinkTime > 0) this.stinkTime = Math.max(0, this.stinkTime - dt);
    if (this.rageT > 0) this.rageT = Math.max(0, this.rageT - dt);
    if (this.headShakeT > 0) this.headShakeT = Math.max(0, this.headShakeT - dt);
    if (this.poopT > 0) {
      this.poopT = Math.max(0, this.poopT - dt);
      if (this.poopT === 0) this._showPoop(false);
    }

    switch (this.state) {
      case 'patrol': {
        // Селфи-режим: охранник цели ходит по маршруту и внимательно смотрит по сторонам.
        // Заметил героя в конусе - копит внимание (полоска над головой), потом бросается в погоню.
        this.baskOpen = false;
        this.mouthTarget = 0.035;
        if (this.photoPacified) {
          this.setState('idle');
          break;
        }
        // Шум или взгляд в упор уже переполнили внимание: сразу в погоню
        if (this.watch >= 1) {
          this.watch = 0;
          this.attackCooldown = rand(0.35, 0.6);
          this.setState('chase');
          this.hooks.onAggro?.(this);
          ctx.onPatrolSpot?.(this);
          break;
        }
        let seen = 0;
        // Поза селфи не прячет героя от патрульного: он видит его на полной дальности,
        // как на открытом месте, и копит внимание с обычной скоростью
        const sneaking = !!ctx.playerSneaking && !ctx.posing;
        if (playerActive && allowAggro) {
          const range = this.visionRange * (sneaking ? 0.66 : 1);
          const facing = Math.cos(wrapAngle(targetYaw - this.yaw));
          const cosHalf = Math.cos(this.visionHalf);
          if (dist < 1.3) seen = 1;
          else if (dist < range && facing > cosHalf) {
            seen = (0.3 + 0.7 * ((facing - cosHalf) / (1 - cosHalf))) * (1 - 0.45 * (dist / range));
          }
        }
        if (seen > 0) {
          // На свету и на бегу замечает быстро, крадущегося в тени (Shift) - медленно
          const gain = (sneaking ? 0.55 : 1.35) * seen;
          this.watch = clamp(this.watch + dt * gain, 0, 1);
          // Заметил движение: останавливается и медленно поворачивает морду к герою
          this.yaw = turnToward(this.yaw, targetYaw, 1.35 * dt);
          this.mouthTarget = 0.07;
          if (this.watch >= 1) {
            this.watch = 0;
            this.attackCooldown = rand(0.35, 0.6);
            this.setState('chase');
            this.hooks.onAggro?.(this);
            ctx.onPatrolSpot?.(this);
            break;
          }
          this._syncCone();
          break;
        }
        this.watch = Math.max(0, this.watch - dt * 0.65);
        if (this.patrolWait > 0) {
          // На точке маршрута осматривается: морда медленно ходит из стороны в сторону
          this.patrolWait -= dt;
          if (!Number.isFinite(this.patrolLook) || !Number.isFinite(this.yaw)) {
            this.patrolLook = Number.isFinite(this.yaw) ? this.yaw : 0;
            this.yaw = Number.isFinite(this.yaw) ? this.yaw : 0;
          }
          this.yaw = turnToward(this.yaw, this.patrolLook + Math.sin(this.stateTime * 1.15 + this.id * 1.7) * 0.8, 1.1 * dt);
          this._syncCone();
          break;
        }
        const pts = this.patrolPts;
        if (!pts || !pts.length) {
          this._syncCone();
          break;
        }
        const wp = pts[this.patrolIdx % pts.length];
        const wdx = wp.x - this.x;
        const wdz = wp.z - this.z;
        const wd = Math.hypot(wdx, wdz);
        if (wd < 0.4) {
          this.patrolIdx = (this.patrolIdx + 1) % pts.length;
          this.patrolWait = rand(1.0, 2.2);
          this.patrolLook = this.yaw;
          this._syncCone();
          break;
        }
        const wantYaw = Math.atan2(wdx, wdz);
        this.yaw = turnToward(this.yaw, wantYaw, this.turnSpeed * 0.9 * dt);
        if (Math.cos(wrapAngle(wantYaw - this.yaw)) > 0.15) {
          let dirX = wdx / wd;
          let dirZ = wdz / wd;
          [dirX, dirZ] = this.avoidPool(dirX, dirZ);
          this.x += dirX * this.patrolSpeed * dt;
          this.z += dirZ * this.patrolSpeed * dt;
          this.walkPhase += dt * 4.4;
          this.moving = true;
        }
        this._syncCone();
        break;
      }

      case 'idle': {
        if (this.sleepy) {
          // Ночь: спит, пасть закрыта, к игроку не поворачивается
          this.baskOpen = false;
          this.mouthTarget = 0.02;
          if (!this.photoPacified && playerActive && allowAggro && dist < this.aggroRadius && this.stateTime > 0.25) {
            const sneaking = !!ctx.playerSneaking;
            let wake = sneaking ? NIGHT.wakeSneak : NIGHT.wakeNormal;
            const facing = Math.cos(wrapAngle(targetYaw - this.yaw));
            if (facing < -0.15) wake *= NIGHT.behindFactor;
            wake *= Math.min(1.15, this.aggroRadius / 8.2);
            if (dist < wake) {
              // Селфи-режим: нарушил тишину рядом со спящим - мгновенно съеден, без погони
              if (!sneaking && typeof ctx.onLoudWake === 'function') {
                ctx.onLoudWake(this);
                break;
              }
              this.attackCooldown = rand(0.4, 0.7);
              this.setState('chase');
              this.hooks.onAggro?.(this);
            }
          }
          break;
        }
        this.baskTimer -= dt;
        if (this.baskTimer <= 0) {
          this.baskOpen = !this.baskOpen && Math.random() < 0.8;
          this.baskTimer = this.baskOpen ? rand(1.4, 2.6) : rand(0.9, 1.9);
        }
        this.mouthTarget = this.baskOpen ? 0.56 : 0.02;

        // Осматривается: раз в пару секунд голова медленно поворачивается в новую сторону,
        // иногда крокодил лениво хлопает хвостом по песку
        this.lookTimer -= dt;
        if (this.lookTimer <= 0) {
          this.lookTimer = rand(1.4, 3.8);
          const r = Math.random();
          this.lookTarget = r < 0.3 ? 0 : r < 0.65 ? -rand(0.5, 1.05) : rand(0.5, 1.05);
          this.lookTilt = this.lookTarget === 0 ? (Math.random() < 0.5 ? 1 : -1) : Math.sign(this.lookTarget);
          if (Math.random() < 0.4) this.flickT = 0.55;
        }

        if (playerActive && dist < 13) {
          this.yaw = turnToward(this.yaw, targetYaw, 0.5 * dt);
        }
        if (playerActive && allowAggro && dist < this.aggroRadius && this.stateTime > 0.25) {
          this.attackCooldown = rand(0.35, 0.7);
          this.setState('chase');
          this.hooks.onAggro?.(this);
        }
        break;
      }

      case 'stir': {
        // Просыпается: дёргает головой, затем бросается в погоню
        this.mouthTarget = 0.02;
        this.baskOpen = false;
        if (this.stateTime >= this.stirTime) {
          this.attackCooldown = rand(0.4, 0.75);
          this.setState('chase');
          this.hooks.onAggro?.(this);
        }
        break;
      }

      case 'chase': {
        if (this.attackCooldown > 0) this.attackCooldown -= dt;
        this.mouthTarget = 0.025;
        this.baskOpen = false;
        // Патрульный в селфи-режиме: герой убежал и спрятался - возвращается на маршрут
        if (this.patrol && ctx.selfie && dist > 9.5) {
          this.watch = 0;
          this.patrolWait = 0.6;
          this.patrolLook = this.yaw;
          this.setState('patrol');
          break;
        }
        // Тяжёлый разворот: крокодил не юлит, а сначала доворачивает корпус
        this.yaw = turnToward(this.yaw, targetYaw, this.turnSpeed * dt);

        if (playerActive) {
          const stopDist = 2.7 * this.worldScale;
          if (dist <= stopDist + 0.22) {
            if (this.attackCooldown <= 0) {
              this.setState('windup');
              break;
            }
          } else {
            const facing = Math.cos(wrapAngle(targetYaw - this.yaw));
            if (facing > 0.3) {
              let dirX = dx / dist;
              let dirZ = dz / dist;
              [dirX, dirZ] = this.avoidPool(dirX, dirZ);
              this.x += dirX * this.chaseSpeed * dt;
              this.z += dirZ * this.chaseSpeed * dt;
              this.walkPhase += dt * 5.6;
              this.moving = true;
            }
          }
        }
        break;
      }

      case 'windup': {
        this.mouthTarget = 0.94;
        this.yaw = this.stateTime < this.windupTime * 0.55 ? turnToward(this.yaw, targetYaw, this.turnSpeed * 0.85 * dt) : this.yaw;
        if (this.stateTime >= this.windupTime) {
          this.setState('lunge');
        }
        break;
      }

      case 'lunge': {
        const k = clamp(this.stateTime / this.lungeDur, 0, 1);
        // Проворный выпад: резкий старт, потом торможение
        const burst = 1 + 0.8 * Math.exp(-k * 8);
        const speed = this.lungeSpeed * burst * (1 - 0.34 * k);
        let step = speed * dt;
        // Не проваливаемся сквозь игрока: выпад тормозит у его тела на дистанции контакта
        const fx = Math.sin(this.yaw);
        const fz = Math.cos(this.yaw);
        if (playerActive) {
          const ddx = px - this.x;
          const ddz = pz - this.z;
          const d0 = Math.hypot(ddx, ddz) || 1;
          const facing = (ddx * fx + ddz * fz) / d0;
          const contact = 1.92 * this.worldScale;
          if (facing > 0.05) step = clamp((d0 - contact) / facing, 0, step);
        }
        this.x += fx * step;
        this.z += fz * step;
        this.mouthTarget = 0.008;
        this.mouthOpen *= Math.exp(-dt * 26);

        if (!this.biteResolved && playerActive) {
          const ddx = px - this.x;
          const ddz = pz - this.z;
          const d = Math.hypot(ddx, ddz);
          const facing = d > 0.001 ? (ddx * Math.sin(this.yaw) + ddz * Math.cos(this.yaw)) / d : 1;
          const reach = 2.35 * this.worldScale;
          if (d < reach && facing > 0.18) {
            this.biteResolved = true;
            this.hooks.onBite?.(this, this.biteDamage);
          }
        }

        if (this.stateTime >= this.lungeDur) {
          if (!this.biteResolved) this.hooks.onLungeMiss?.(this);
          this.setState('recover');
        }
        break;
      }

      case 'recover': {
        // Промах: крокодил тяжело дышит с открытой пастью, окно для наказания
        this.mouthTarget = 0.52;
        this.yaw = turnToward(this.yaw, targetYaw, this.turnSpeed * 0.75 * dt);
        if (this.stateTime >= this.recoverTime) {
          this.attackCooldown = 0.3;
          this.setState('chase');
        }
        break;
      }

      case 'stunned': {
        this.mouthTarget = this.stunOpen ? (this.stinkTime > 0 ? 0.5 : 0.42) : 0.015;
        if (this.stateTime >= this.stunTime) {
          this.stunOpen = false;
          this.stinkTime = 0;
          if (this.hp <= 0) {
            // Это был удар по убегающему: приходит в себя и снова удирает к бассейну
            this.startFlee();
            break;
          }
          this.attackCooldown = 0.22;
          this.setState('chase');
          this.hooks.onAggro?.(this);
        }
        break;
      }

      case 'flee': {
        this.mouthTarget = 0.012;
        this.baskOpen = false;
        const fdx = POOL.x - this.x;
        const fdz = POOL.z - this.z;
        const fd = Math.hypot(fdx, fdz) || 1;
        const baseX = fdx / fd;
        const baseZ = fdz / fd;
        let dirX = baseX;
        let dirZ = baseZ;

        // Обход препятствий на пути к бассейну: игрока и других крокодилов.
        // Смотрим вперёд по ходу бега и подруливаем в сторону, а не прём напролом.
        const avoid = (ox, oz, clear, weight) => {
          const od = Math.hypot(ox, oz);
          if (od > clear * 1.9 || od < 0.001) return;
          const along = ox * baseX + oz * baseZ;
          if (along < -clear * 0.4) return;
          const sideX = -baseZ;
          const sideZ = baseX;
          const lat = ox * sideX + oz * sideZ;
          // Если препятствие уже сбоку от курса, подруливать больше не нужно
          const latK = clamp(1 - Math.abs(lat) / (clear * 1.05), 0, 1);
          if (latK <= 0) return;
          let sign = lat > 0 ? -1 : 1;
          if (Math.abs(lat) < 0.05) sign = this.id % 2 === 0 ? 1 : -1;
          const near = clamp(1 - od / (clear * 1.9), 0, 1);
          const ahead = clamp(1 - along / (clear * 2.4), 0, 1);
          const push = (0.3 + 0.85 * near) * (0.35 + 0.65 * ahead) * latK * weight;
          dirX += sideX * sign * push;
          dirZ += sideZ * sign * push;
          // Совсем близко: ещё и слегка отойти от препятствия
          if (od < clear * 0.8) {
            const back = ((clear * 0.8 - od) / (clear * 0.8)) * weight;
            dirX -= (ox / od) * back * 0.6;
            dirZ -= (oz / od) * back * 0.6;
          }
        };

        if (playerPos) {
          avoid(px - this.x, pz - this.z, this.worldScale * 1.3 + 0.65, 1.05);
        }
        if (ctx.crocs) {
          for (const o of ctx.crocs) {
            if (o === this || o.inPool || o.state === 'dive' || o.state === 'swim') continue;
            const clear = ((this.worldScale + o.worldScale) / 2) * 2.15 + 1.05;
            avoid(o.x - this.x, o.z - this.z, clear, 1.0);
          }
        }

        const dl = Math.hypot(dirX, dirZ) || 1;
        dirX /= dl;
        dirZ /= dl;
        this.yaw = turnToward(this.yaw, Math.atan2(dirX, dirZ), 6.2 * dt);
        this.x += dirX * this.fleeSpeed * dt;
        this.z += dirZ * this.fleeSpeed * dt;
        this.walkPhase += dt * 9.6;
        this.moving = true;

        if (fd <= POOL.r + 1.05) {
          // У самой воды ставим крокодила на его же стороне пруда (наружу от центра),
          // чтобы он нырял с того берега, к которому подбежал
          const rx = this.x - POOL.x;
          const rz = this.z - POOL.z;
          const rl = Math.hypot(rx, rz) || 1;
          this.x = POOL.x + (rx / rl) * (POOL.r + 0.55);
          this.z = POOL.z + (rz / rl) * (POOL.r + 0.55);
          this.startDive();
          break;
        }
        break;
      }

      case 'dive': {
        const k = clamp(this.stateTime / this.diveDur, 0, 1);
        const s = k * k * (3 - 2 * k);
        this.x = lerp(this.diveFromX, this.diveToX, s);
        this.z = lerp(this.diveFromZ, this.diveToZ, s);
        this.y = Math.sin(k * Math.PI) * 1.6 - 0.52 * s;
        this.yaw = turnToward(this.yaw, Math.atan2(this.diveToX - this.diveFromX, this.diveToZ - this.diveFromZ), 7 * dt);
        this.mouthTarget = 0.01;
        if (k >= 1) {
          this.hooks.onDive?.(this);
          this.enterSwim(this.diveAngle, this.diveToR);
        }
        break;
      }

      case 'swim': {
        this.swimAngle += this.swimDir * this.swimAngular * dt;
        this.x = POOL.x + Math.sin(this.swimAngle) * this.swimRadius;
        this.z = POOL.z + Math.cos(this.swimAngle) * this.swimRadius;
        this.y = SWIM_Y + Math.sin(this.animTime * 2.1 + this.phase) * 0.04;
        this.yaw = this.swimAngle + this.swimDir * (Math.PI / 2);
        this.walkPhase += dt * 4.2;
        this.moving = true;
        break;
      }
    }

    if (this.state !== 'swim' && this.state !== 'dive') {
      // Отдача и подскок от удара
      this.x += this.knockX * dt;
      this.z += this.knockZ * dt;
      const kd = Math.exp(-dt * 7.5);
      this.knockX *= kd;
      this.knockZ *= kd;
      if (Math.abs(this.knockX) < 0.01) this.knockX = 0;
      if (Math.abs(this.knockZ) < 0.01) this.knockZ = 0;
      // Страховка от наложения на игрока: крокодил отходит сам, а не залезает в него
      if (playerActive) {
        const standoff = 0.95 * (this.worldScale / 0.8) + 0.16;
        let ox = this.x - px;
        let oz = this.z - pz;
        let od = Math.hypot(ox, oz);
        if (od < standoff) {
          if (od < 0.001) {
            ox = -Math.sin(this.yaw);
            oz = -Math.cos(this.yaw);
            od = 1;
          }
          const push = standoff - od;
          this.x += (ox / od) * push;
          this.z += (oz / od) * push;
        }
      }
      this.clampLand(this.state === 'flee');
      this.y = 0;
    }

    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.yaw;
    this.animate(dt);
    this.root.updateMatrixWorld(true);
  }

  // ============================================================
  //  АНИМАЦИЯ
  // ============================================================

  animate(dt) {
    this.animTime += dt;
    const state = this.state;
    const isSwim = state === 'swim';
    const isDive = state === 'dive';
    const targetInt = this.moving ? 1 : 0;
    const lerpK = 1 - Math.exp(-dt * 9);
    this.walkInt += (targetInt - this.walkInt) * lerpK;

    this.flash = Math.max(0, this.flash - dt * 6.5);
    this.squash = Math.max(0, this.squash - dt * 5.2);
    this.hitWhip = Math.max(0, this.hitWhip - dt * 6.0);

    // Мигание; спящий крокодил держит веки плотно закрытыми
    const sleeping = this.isSleeping();
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blink = 0.16;
      this.blinkTimer = rand(1.8, 4.6);
    }
    if (this.blink > 0) this.blink = Math.max(0, this.blink - dt);
    const lidBase = this.blink > 0 ? Math.sin(clamp(this.blink / 0.16, 0, 1) * Math.PI) : 0;
    // Ярость после удара по морде, вторая фаза босса и трусливое поражение (убегает или добит)
    const raging = (this.rageT > 0 || this.enraged) && !this.defeated && !sleeping;
    const coward = this.defeated && !sleeping;
    let lidTarget = lidBase;
    if (sleeping) lidTarget = 1;
    else if (state === 'stir') lidTarget = 0.4 + 0.2 * Math.sin(this.stateTime * 20);
    else if (state === 'windup' || state === 'lunge') lidTarget = this.hitWhip > 0 ? lidBase : Math.max(lidBase, 0.18);
    else if (raging) lidTarget = Math.max(lidBase, 0.16 + 0.05 * Math.sin(this.animTime * 24));
    else if (state === 'flee' || state === 'recover') lidTarget = lidBase;
    this.lidCur += (lidTarget - this.lidCur) * (1 - Math.exp(-dt * 10));
    if (sleeping && this.lidCur > 0.985) this.lidCur = 1;
    const lid = this.lidCur;

    // Эмоции: брови и глаза. browTilt больше нуля поднимает внутренние концы бровей (испуг, удивление),
    // меньше нуля опускает их к переносице (злость), browWobble кривит брови вразнобой (голова кругом)
    let browTilt = 0.16;
    let browLift = 0;
    let browWobble = 0;
    let pupilK = 1;
    let eyeK = 1;
    if (sleeping) {
      browTilt = 0.04;
      browLift = -0.012;
      pupilK = 1;
    } else if (state === 'stir') {
      browTilt = 0.1 + 0.14 * Math.sin(this.stateTime * 16);
      browLift = 0.02;
      pupilK = 0.85;
    } else if (state === 'windup') {
      const wk = clamp(this.stateTime / this.windupTime, 0, 1);
      browTilt = -0.3 - 0.16 * wk;
      browLift = -0.026 - 0.012 * wk;
      pupilK = 0.62;
      eyeK = 0.94;
    } else if (state === 'lunge') {
      browTilt = -0.5;
      browLift = -0.04;
      pupilK = 0.5;
      eyeK = 0.92;
    } else if (state === 'recover') {
      browTilt = 0.5;
      browLift = 0.05;
      browWobble = 0.06 * Math.sin(this.animTime * 12);
      pupilK = 1.3;
      eyeK = 1.08;
    } else if (state === 'chase') {
      browTilt = -0.34;
      browLift = -0.022;
      pupilK = 0.66;
    } else if (state === 'stunned') {
      if (this.stunOpen) {
        browTilt = 0.42;
        browLift = 0.045;
        browWobble = 0.2 * Math.sin(this.animTime * 9.5);
        pupilK = 1.32;
        eyeK = 1.08;
      } else {
        browTilt = -0.2;
        browLift = -0.02;
        browWobble = 0.1 * Math.sin(this.animTime * 8);
        pupilK = 0.8;
      }
    } else if (state === 'flee') {
      browTilt = 0.5;
      browLift = 0.05;
      pupilK = 1.34;
      eyeK = 1.1;
    } else if (state === 'idle') {
      browTilt = this.baskOpen ? 0.22 : 0.14;
      browLift = this.baskOpen ? 0.012 : 0;
    }
    if (raging) {
      // Бесится: брови к переносице, зрачки в точку, морда мелко дёргается от злости
      browTilt = -0.62 - 0.06 * Math.sin(this.animTime * 19);
      browLift = -0.056 + 0.012 * Math.sin(this.animTime * 27);
      browWobble = 0.026 * Math.sin(this.animTime * 23);
      pupilK = 0.42;
      eyeK = 1.05;
    } else if (coward && (state === 'flee' || state === 'stunned' || state === 'idle' || state === 'recover')) {
      // Трусливо признаёт поражение: брови домиком, зрачки во всё глазное яблоко, жалобная дрожь
      browTilt = 0.66 + 0.08 * Math.sin(this.animTime * 7.5);
      browLift = 0.062 + 0.008 * Math.sin(this.animTime * 13);
      browWobble = 0.17 * Math.sin(this.animTime * 11.5);
      pupilK = 1.42 + 0.05 * Math.sin(this.animTime * 9);
      eyeK = 1.15;
    }
    const exprK = 1 - Math.exp(-dt * 12);
    this.browTiltCur += (browTilt - this.browTiltCur) * exprK;
    this.browLiftCur += (browLift - this.browLiftCur) * exprK;
    this.pupilCur += (pupilK - this.pupilCur) * exprK;
    this.eyeKCur += (eyeK - this.eyeKCur) * exprK;
    for (const b of this.brows) {
      b.mesh.rotation.z = -b.side * this.browTiltCur + browWobble;
      b.mesh.position.y = b.y + this.browLiftCur;
    }
    const pK = this.pupilCur;
    const pupilLen = clamp(1 + (1 - pK) * 0.25, 0.9, 1.15);
    for (const e of this.eyes) {
      e.eye.scale.set(this.eyeKCur, Math.max(0.03, 0.95 * (1 - lid * 0.97)), 0.9 * (0.7 + 0.3 * this.eyeKCur));
      e.pupil.scale.set(
        0.38 * pK,
        Math.max(0.02, 1.05 * (1 - lid * 0.98) * pupilLen),
        0.62 * pK,
      );
      // Сжатый зрачок иначе утопает внутрь яблока — подвигаем его к поверхности глаза
      const eyeRx = 0.095 * this.eyeKCur;
      const eyeRz = 0.9 * (0.7 + 0.3 * this.eyeKCur) * 0.095;
      const dxRatio = 0.055 / eyeRx;
      const surfaceZ = 0.26 + eyeRz * Math.sqrt(Math.max(0, 1 - dxRatio * dxRatio));
      e.pupil.position.z = surfaceZ - 0.62 * pK * 0.04 + 0.004 * (1 - pK);
    }

    // Свечение материалов при ударе
    const emissive = this.flash * 0.9;
    this.mats.skin.emissiveIntensity = emissive;
    this.mats.brow.emissiveIntensity = emissive;
    const targetGlow = sleeping ? 0 : state === 'windup' ? 1 : state === 'lunge' ? 0.85 : raging ? 0.6 : state === 'chase' ? 0.3 : state === 'recover' ? 0.2 : 0;
    this.eyeGlow += (targetGlow - this.eyeGlow) * (1 - Math.exp(-dt * 8));
    const nightEye = this.night ? (sleeping ? 0.05 : state === 'idle' ? 0.55 : 1.15) : 0;
    // Красные глаза у яростного крокодила (обычный удар или вторая фаза босса)
    const angryNow = raging && !coward ? 1 : 0;
    this.angerK += (angryNow - this.angerK) * (1 - Math.exp(-dt * 9));
    if (Math.abs(this.angerK - angryNow) < 0.002) this.angerK = angryNow;
    const aK = clamp(this.angerK, 0, 1);
    this.mats.eye.color.copy(this._eyeBase).lerp(this._eyeAngry, aK);
    this.mats.eye.emissive.copy(this._eyeBaseEm).lerp(this._eyeAngryEm, aK);
    // При ярости приглушаем свечение: ACES иначе вымывает чистый красный в оранжевый
    const eyeEm = 0.55 + this.eyeGlow * 1.15 + nightEye;
    this.mats.eye.emissiveIntensity = eyeEm + (1.15 - eyeEm) * aK;

    // Пасть (селфи-режим может приоткрыть её для позы «голова в пасть»)
    if (typeof this.mouthOverride === 'number') this.mouthTarget = this.mouthOverride;
    const mouthSpeed = state === 'lunge' ? 38 : state === 'recover' ? 9 : 11;
    this.mouthOpen += (this.mouthTarget - this.mouthOpen) * (1 - Math.exp(-dt * mouthSpeed));
    let jawAngle = this.mouthOpen;
    if (state === 'recover') jawAngle += 0.05 * Math.sin(this.animTime * 11);
    if ((state === 'idle') && this.baskOpen) jawAngle += 0.02 * Math.sin(this.animTime * 3.1 + this.phase);
    if (state === 'windup') {
      // Пасть раскрывается всё шире, челюсти мелко трясутся перед броском
      const wk = clamp(this.stateTime / this.windupTime, 0, 1);
      jawAngle += 0.035 * Math.sin(this.animTime * 54) * wk;
      if (wk > 0.7) jawAngle = Math.min(1.04, jawAngle + (wk - 0.7) * 0.38);
    }
    if (state === 'stunned' && this.stinkTime > 0) {
      jawAngle += 0.055 * Math.sin(this.animTime * 15);
    }
    if (raging && state !== 'lunge' && state !== 'stunned') {
      // Скалит зубы и рычит
      jawAngle += 0.075 + 0.035 * Math.sin(this.animTime * 27);
    } else if (coward && state === 'flee') {
      // Жалобно скулит, зубы мелко стучат
      jawAngle += 0.04 + 0.028 * Math.sin(this.animTime * 21);
    }
    this.jawPivot.rotation.x = jawAngle;

    const windK = state === 'windup' ? clamp(this.stateTime / this.windupTime, 0, 1) : 0;
    const lungeK = state === 'lunge' ? clamp(this.stateTime / this.lungeDur, 0, 1) : 0;
    const recK = state === 'recover' ? clamp(this.stateTime / this.recoverTime, 0, 1) : 0;
    const stunK = state === 'stunned' ? clamp(this.stateTime / this.stunTime, 0, 1) : 0;
    const diveK = isDive ? clamp(this.stateTime / this.diveDur, 0, 1) : 0;
    const rear = easeOutCubic(windK);
    const lungeArc = Math.sin(lungeK * Math.PI);

    // Корпус
    const rig = this.rig;
    const sq = this.squash;
    const breathe = Math.sin(this.animTime * (sleeping ? 1.05 : 1.9) + this.phase) * (sleeping ? 0.024 : 0.012);
    let rigY = isSwim || isDive ? 0 : Math.abs(Math.sin(this.walkPhase)) * 0.05 * this.walkInt;
    let rigX = 0;
    let rotX = 0;
    let rotY = 0;
    let rotZ = 0;
    // В покое крокодил медленно переносит вес с боку на бок: поза не выглядит замороженной
    if (state === 'idle' && !sleeping) {
      rotZ += Math.sin(this.animTime * 0.62 + this.phase * 0.7) * 0.022;
      rigX += Math.sin(this.animTime * 0.45 + this.phase) * 0.015;
    }
    // Змеиная волна: основную работу теперь делает цепочка сегментов тела (см. ниже),
    // корпус только чуть доворачивает и сдвигается в такт
    const wavePhase = isSwim ? this.animTime * 3.2 : this.walkPhase;
    if (!isSwim && !isDive) {
      const w = this.walkInt;
      rotY += Math.sin(wavePhase) * 0.08 * w;
      rotZ += Math.sin(wavePhase * 2) * 0.04 * w;
      rigX += Math.sin(wavePhase - 0.75) * 0.06 * w;
    } else if (isSwim) {
      rigX += Math.sin(wavePhase - 0.75) * 0.04;
    } else if (isDive) {
      rotY += Math.sin(diveK * Math.PI) * 0.12 * this.hitSide;
    }
    let sclX = 1 + sq * 0.13;
    let sclY = 1 - sq * 0.17 + breathe;
    let sclZ = 1 + sq * 0.11;

    if (state === 'windup') {
      // Приседает и сжимается, как пружина, корпус отъезжает назад, трясётся от нетерпения
      rotX -= 0.27 * rear;
      rigY -= 0.065 * rear;
      sclY += -0.035 * rear;
      sclZ -= 0.075 * rear;
      rotZ += Math.sin(this.animTime * 44) * 0.022 * windK;
      rigY += Math.sin(this.animTime * 30) * 0.012 * windK;
    } else if (state === 'lunge') {
      // Рывок всем телом: корпус вытягивается и подпрыгивает вперёд
      rotX += 0.27 * lungeArc;
      sclZ += 0.18 * lungeArc;
      rigY += 0.1 * lungeArc;
      rotZ += Math.sin(lungeK * Math.PI * 2) * 0.05 * lungeArc;
    } else if (state === 'stir') {
      rotZ += 0.12 * Math.sin(this.stateTime * 26) * (1 - this.stateTime / this.stirTime);
      rigY += 0.03 * Math.abs(Math.sin(this.stateTime * 18));
      rotX += 0.06 * Math.sin(clamp(this.stateTime / this.stirTime, 0, 1) * Math.PI);
    } else if (state === 'recover') {
      // Тяжело дышит, оседает на брюхо и пошатывается
      const pant = Math.sin(this.animTime * 11);
      rigY -= 0.055 * (1 - recK * 0.3);
      sclY += -0.04 + 0.036 * pant;
      rotX += 0.035 * pant + 0.05 * (1 - recK * 0.4);
      rotZ += Math.sin(this.animTime * 3.4) * 0.055 * (1 - recK * 0.35);
    } else if (state === 'stunned') {
      const fade = Math.max(0, 1 - stunK);
      rotZ += Math.sin(this.stateTime * 26) * 0.16 * fade;
      rotX += Math.sin(this.stateTime * 21) * 0.05 * fade;
      rigY += Math.abs(Math.sin(this.stateTime * 14)) * 0.035 * fade;
      sclX += Math.sin(this.stateTime * 31) * 0.03 * fade;
      if (this.stinkTime > 0) {
        // Вонь: крокодил брезгливо мотает корпусом и пытается отпрянуть
        rigY -= 0.03 * fade;
        rotX -= 0.06 * fade + 0.035 * Math.sin(this.stateTime * 9);
        rotZ += Math.sin(this.stateTime * 12) * 0.07 * fade;
      }
    } else if (isDive) {
      rotX += -0.38 * Math.sin(diveK * Math.PI) + 0.52 * Math.pow(diveK, 2.2);
      sclZ += 0.08;
    }

    if (raging && state !== 'windup' && state !== 'lunge' && state !== 'stunned') {
      // Трясётся от злости, подаётся вперёд и вот-вот кинется
      rotX += 0.035;
      rotZ += Math.sin(this.animTime * 41) * 0.02;
      rigY += Math.abs(Math.sin(this.animTime * 23)) * 0.014;
      sclY += 0.014 * Math.sin(this.animTime * 31);
    } else if (coward && state === 'flee') {
      // Сжался, подрагивает на бегу, хвост поджат
      rotX += 0.05;
      rigY -= 0.02;
      rotZ += Math.sin(this.animTime * 34) * 0.026;
      sclY += -0.02 + 0.012 * Math.sin(this.animTime * 29);
    }

    if (isSwim) {
      rotX += 0.045 * Math.sin(this.animTime * 2.1);
      rotZ += Math.sin(this.animTime * 2.4 + this.phase) * 0.085;
      rotY += Math.sin(this.animTime * 2.8 + this.phase) * 0.06;
    } else if (!isDive) {
      rotZ += Math.sin(this.walkPhase) * 0.035 * this.walkInt;
    }

    if (this.hopTime > 0) {
      rigY += Math.sin((1 - this.hopTime / HOP_DUR) * Math.PI) * this.hopAmp;
    }

    rig.position.x = rigX;
    rig.position.y = rigY;
    rig.rotation.set(rotX, rotY, rotZ);
    rig.scale.set(sclX, sclY, sclZ);

    // Змеиная волна по сегментам тела: от шеи к хвосту, каждый следующий сегмент отстаёт по фазе.
    // В покое волна еле заметна, на бегу и в плавании широкая, в выпаде тело вытягивается в струну.
    const bodyBase = isSwim
      ? [0.13, 0.2, 0.25, 0.27, 0.28]
      : state === 'lunge'
        ? [0.04, 0.07, 0.1, 0.12, 0.14]
        : isDive
          ? [0.05, 0.07, 0.08, 0.08, 0.08]
          : [0.07, 0.11, 0.14, 0.15, 0.16];
    const bodyW = isSwim || isDive || state === 'lunge' ? 1 : Math.max(this.walkInt, 0.22);
    const bodyCount = this.bodySegs.length;
    for (let i = 0; i < bodyCount; i++) {
      let ang = Math.sin(wavePhase - i * 0.62) * bodyBase[i] * bodyW;
      if (state === 'windup') ang *= 0.45 - 0.1 * rear;
      // В выпаде тело чуть выгибается в сторону удара, хвост уходит в противоположную
      if (state === 'lunge') ang -= this.hitSide * 0.06 * lungeArc * (i / (bodyCount - 1));
      // В оглушении по телу пробегает мелкая дрожь
      if (state === 'stunned') ang += Math.sin(this.stateTime * 18 - i * 0.8) * 0.05 * Math.max(0, 1 - stunK);
      this.bodySegs[i].rotation.y = ang;
    }

    // Голова
    let hx = 0.022 * Math.sin(this.animTime * 1.4 + this.phase);
    if (isSwim) hx += 0.06 * Math.sin(this.animTime * 2.0);
    if (state === 'stir') hx += -0.16 * Math.sin(clamp(this.stateTime / this.stirTime, 0, 1) * Math.PI);
    if (sleeping) hx += -0.06;
    if (state === 'windup') hx -= 0.46 * rear;
    if (state === 'lunge') hx += 0.3 * lungeArc;
    if (state === 'recover') hx += -0.2 + 0.11 * Math.sin(this.animTime * 9.5) - 0.05 * recK;
    if (state === 'stunned') hx += -0.1 + 0.07 * Math.sin(this.animTime * 14 + 1) + (this.stinkTime > 0 ? 0.09 * Math.sin(this.stateTime * 23) : 0);
    if (isDive) hx += -0.14 * Math.sin(diveK * Math.PI) + 0.1 * diveK;
    if (raging && state !== 'stunned') {
      // Набычился: голова опущена, рога вперёд
      hx += 0.12 + 0.04 * Math.sin(this.animTime * 18);
    } else if (coward && state === 'flee') {
      // Голова опущена, испуганно оглядывается на преследователя
      hx += 0.1 + 0.03 * Math.sin(this.animTime * 19);
    } else if (state === 'stunned' && coward) {
      hx += -0.1 + 0.08 * Math.sin(this.animTime * 16);
    }

    this.headPivot.position.z =
      this.headBaseZ +
      (state === 'lunge' ? lungeArc * 0.44 : 0) -
      (state === 'windup' ? rear * 0.16 : 0) -
      (state === 'recover' ? recK * 0.04 : 0);
    this.headPivot.rotation.x = hx;

    let hy = 0.04 * Math.sin(this.animTime * 0.8 + this.phase);
    // Голова осматривается по сторонам: у каждого крокодила свой ритм и любимая сторона
    const lookT = state === 'idle' && !sleeping ? this.lookTarget : 0;
    this.lookCur += (lookT - this.lookCur) * (1 - Math.exp(-dt * 2.2));
    hy += this.lookCur * 0.42;
    // Голова сидит на первом сегменте тела, опаздывает за волной и сама чуть покачивается, по-крокодильи
    if (sleeping) hy = 0.015 * Math.sin(this.animTime * 0.7 + this.phase);
    else if (isSwim) hy = 0.18 * Math.sin(wavePhase - 1.15);
    else hy += Math.sin(wavePhase - 1.15) * 0.18 * this.walkInt + 0.07 * Math.sin(this.animTime * 1.2 + this.phase) * (1 - this.walkInt);
    if (state === 'recover') hy += Math.sin(this.animTime * 5.8) * 0.14 * (1 - recK * 0.35);
    if (state === 'stunned') {
      const fadeY = Math.max(0, 1 - stunK);
      hy += Math.sin(this.stateTime * 20) * 0.22 * fadeY;
      // Перепачканный говном мотает головой из стороны в сторону, как отбиваясь от вони
      if (this.stinkTime > 0) hy += Math.sin(this.stateTime * 42) * 0.42 * fadeY;
    }
    // Остаточная тряска головой после того, как очухался
    if (this.headShakeT > 0 && state !== 'stunned') {
      const hk = Math.min(1, this.headShakeT / 0.5);
      hy += Math.sin(this.animTime * 44) * 0.3 * hk;
    }
    if (state === 'windup') {
      hy = hy * 0.25 + Math.sin(this.animTime * 38) * 0.03 * windK;
    }
    if (raging && state !== 'stunned') hy += Math.sin(this.animTime * 26) * 0.09;
    else if (coward && state === 'flee') hy += Math.sin(this.animTime * 6.5) * 0.26;
    hy += this.hitWhip * this.hitSide * 0.32;
    this.headPivot.rotation.y = hy;

    let hz = 0;
    // Наклон головы к выбранной стороне: крокодил как будто разглядывает что-то вдалеке
    hz += this.lookCur * 0.07 * this.lookTilt;
    if (state === 'stunned') {
      const fadeZ = Math.max(0, 1 - stunK);
      hz += Math.sin(this.stateTime * 17) * 0.12 * fadeZ + Math.sin(this.stateTime * 23) * 0.06 * fadeZ;
      if (this.stinkTime > 0) hz += Math.sin(this.stateTime * 38) * 0.14 * fadeZ;
    }
    if (this.headShakeT > 0 && state !== 'stunned') {
      hz += Math.sin(this.animTime * 39) * 0.1 * Math.min(1, this.headShakeT / 0.5);
    }
    if (state === 'windup') hz += Math.sin(this.animTime * 40) * 0.03 * windK;
    if (state === 'lunge') hz += Math.sin(lungeK * Math.PI) * -0.13 * this.hitSide;
    this.headPivot.rotation.z = hz;

    // Лапы: бедро качает шаг, колено подгибает голень на выносе вперёд, ступня остаётся носком вперёд
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      const side = leg.side;
      if (isSwim) {
        // В воде лапы гребут, растопырены в стороны
        const paddle = Math.sin(this.animTime * 4.2 + i * 1.7);
        leg.group.rotation.x = 0.34 + paddle * 0.3;
        leg.group.rotation.z = side * 0.26;
        leg.group.position.y = leg.baseY;
        leg.shin.rotation.x = -0.5 - paddle * 0.22;
        leg.foot.rotation.x = 0.55 + paddle * 0.15;
      } else if (isDive) {
        // Нырок: лапы прижаты и вытянуты назад
        leg.group.rotation.x = -0.85 + Math.sin(this.animTime * 12 + i) * 0.08;
        leg.group.rotation.z = side * 0.32;
        leg.group.position.y = leg.baseY;
        leg.shin.rotation.x = 0.35;
        leg.foot.rotation.x = 0.55;
      } else {
        const stride = state === 'flee' ? 0.85 : state === 'lunge' ? 0.4 : 0.65;
        const swing = Math.sin(this.walkPhase + leg.phase) * this.walkInt;
        const rearK = state === 'windup' ? 0.2 * rear : 0;
        leg.group.rotation.x = swing * stride - rearK;
        leg.group.rotation.z = side * 0.16;
        leg.group.position.y = leg.baseY + Math.max(0, Math.cos(this.walkPhase + leg.phase)) * 0.045 * this.walkInt;
        // На выносе вперёд (swing < 0) колено сгибается, поднимая ступню над песком
        leg.shin.rotation.x = Math.max(0, -swing) * 0.6 + rearK * 0.5;
        leg.foot.rotation.x = -(leg.group.rotation.x + leg.shin.rotation.x) * 0.55;
      }
    }

    // Хвост: волна бежит по сегментам, к кончику амплитуда растёт, как у настоящего крокодила
    let tailSway = isSwim ? 0.44 : state === 'lunge' ? 0.34 : state === 'windup' ? 0.16 : state === 'stunned' ? 0.06 : 0.16 + 0.3 * this.walkInt;
    let tailPhase = isSwim ? this.animTime * 4.4 : state === 'lunge' ? this.animTime * 1.5 : this.walkPhase * 1.05 + this.animTime * 0.55;
    if (raging && !isSwim && !isDive && state !== 'stunned') {
      // Хлещет хвостом от злости
      tailSway += 0.13;
      tailPhase += this.animTime * 2.8;
    }
    for (let i = 0; i < this.tail.length; i++) {
      const seg = this.tail[i];
      const grow = 0.7 + i * 0.32;
      const wave = isDive ? 0.04 : Math.sin(tailPhase - i * 0.7 + this.phase * 0.2) * tailSway * grow;
      // Короткий ленивый хлопок хвостом: волна быстро пробегает от хвоста к кончику
      const flick =
        this.flickT > 0 && !sleeping && !isDive
          ? Math.sin((1 - this.flickT / 0.55) * Math.PI) * Math.sin(this.animTime * 24 - i * 1.0) * 0.2 * grow
          : 0;
      seg.rotation.y = (i === 0 ? 0.07 : 0.04) + wave + flick + (state === 'lunge' ? -this.hitSide * 0.09 * lungeArc : 0);
      let tailX = isSwim ? Math.sin(this.animTime * 4.0 - i * 0.5) * 0.055 : isDive ? -0.1 * diveK : 0;
      if (coward && !isSwim && !isDive) {
        // Поджал хвост между задними лапами
        tailX -= (0.055 + 0.022 * i) * (1 + 0.35 * Math.sin(this.animTime * 18 + i * 0.6));
      }
      seg.rotation.x = tailX;
    }

    // Кольцо-телеграф под крокодилом: красное на замахе, золотое в окне крита и у спящего
    const showRing = state === 'windup' || state === 'recover' || sleeping;
    if (showRing) {
      const ringPos = (off) => {
        this.alertRing.position.set(
          this.x + Math.sin(this.yaw) * off * this.worldScale,
          0.055,
          this.z + Math.cos(this.yaw) * off * this.worldScale,
        );
      };
      const bossK = this.isBoss ? 1.25 : 1;
      const baseScale = Math.max(0.75, this.worldScale);
      this.alertRing.visible = true;
      if (state === 'windup') {
        const k = clamp(this.stateTime / this.windupTime, 0, 1);
        const pulse = 0.5 + 0.5 * Math.sin(this.stateTime * (22 + 38 * k));
        ringPos(1.25);
        this.mats.ringRim.color.setHex(0xff3b2f);
        this.mats.ringFill.color.setHex(0xff3b2f);
        const s = (0.8 + k * 0.5) * bossK * baseScale;
        this.alertRing.scale.setScalar(s);
        this.mats.ringFill.opacity = 0.1 + 0.13 * pulse + 0.08 * k;
        this.mats.ringRim.opacity = 0.55 + 0.4 * pulse;
      } else if (state === 'recover') {
        // Окно крита: золотое кольцо сжимается к концу окна, чтобы было видно, сколько ещё бить
        const k = clamp(this.stateTime / this.recoverTime, 0, 1);
        const pulse = 0.5 + 0.5 * Math.sin(this.stateTime * 16);
        ringPos(1.25);
        this.mats.ringRim.color.setHex(0xffd84a);
        this.mats.ringFill.color.setHex(0xffd84a);
        const s = (1.32 - 0.34 * k) * bossK * baseScale;
        this.alertRing.scale.setScalar(s);
        this.mats.ringFill.opacity = 0.1 + 0.12 * pulse;
        this.mats.ringRim.opacity = 0.62 + 0.34 * pulse;
      } else {
        // Спящий: мягкое золотое кольцо, чтобы было видно, кого можно тихо критовать
        const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 2.4 + this.phase);
        ringPos(1.05);
        this.mats.ringRim.color.setHex(0xffe9a0);
        this.mats.ringFill.color.setHex(0xffe9a0);
        const s = (1.02 + 0.07 * pulse) * baseScale;
        this.alertRing.scale.setScalar(s);
        this.mats.ringFill.opacity = 0.03 + 0.04 * pulse;
        this.mats.ringRim.opacity = 0.3 + 0.22 * pulse;
      }
    } else {
      this.alertRing.visible = false;
    }
  }

  dispose() {
    this.scene.remove(this.root);
    this.scene.remove(this.alertRing);
    this.root.traverse((obj) => {
      if (obj.isMesh) obj.geometry.dispose();
    });
    this.alertRing.traverse((obj) => {
      if (obj.isMesh) obj.geometry.dispose();
    });
    for (const mat of Object.values(this.mats)) mat.dispose();
  }
}
