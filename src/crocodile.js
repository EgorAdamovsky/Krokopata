import * as THREE from 'three';
import { ARENA, clamp, lerp, rand, wrapAngle } from './config.js';

const POOL = ARENA.pool;
const MODEL_SCALE = 0.8;

/** Коробка, суженная к переднему концу. Нужна для морды и нижней челюсти. */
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
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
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
    this.hooks = opts.hooks || {};
    this.color = opts.color ?? 0x537d3a;

    this.maxHp = opts.hp;
    this.hp = opts.hp;
    this.chaseSpeed = opts.chaseSpeed;
    this.fleeSpeed = opts.fleeSpeed;
    this.windupTime = opts.windupTime;
    this.recoverTime = opts.recoverTime ?? 0.8;
    this.biteDamage = opts.biteDamage;
    this.worldScale = MODEL_SCALE * (this.isBoss ? 1.22 : 1);

    this.x = opts.x;
    this.z = opts.z;
    this.y = 0;
    this.yaw = opts.yaw ?? 0;
    this.targetYaw = this.yaw;

    this.state = 'idle';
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

    this.mouthOpen = 0;
    this.mouthTarget = 0.03;
    this.baskOpen = Math.random() < 0.55;
    this.baskTimer = rand(0.7, 2.2);
    this.mouthOpen = this.baskOpen ? 0.5 : 0.02;
    this.mouthTarget = this.baskOpen ? 0.58 : 0.02;

    this.stunTime = 0.55;
    this.attackCooldown = rand(0.15, 0.5);
    this.lungeDur = 0.27;
    this.lungeSpeed = 11.5;
    this.biteResolved = false;

    this.swimAngle = 0;
    this.swimRadius = POOL.r - 2.2;
    this.swimDir = 1;
    this.swimAngular = rand(0.22, 0.36);

    this.root = new THREE.Group();
    this.root.name = `croc-${this.name}`;
    this.rig = new THREE.Group();
    this.root.add(this.rig);
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.yaw;
    this.root.scale.setScalar(this.worldScale);
    scene.add(this.root);

    this.buildModel();
    this.animate(0, 0);
    this.root.updateMatrixWorld(true);
  }

  buildModel() {
    const baseColor = new THREE.Color(this.isBoss ? 0x48612f : (this.color ?? 0x537d3a));
    const darkColor = baseColor.clone().multiplyScalar(0.62);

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
      mouth: new THREE.MeshStandardMaterial({ color: 0xb53a46, roughness: 0.62, flatShading: true }),
      tongue: new THREE.MeshStandardMaterial({ color: 0xd65a64, roughness: 0.65, flatShading: true }),
      tooth: new THREE.MeshStandardMaterial({ color: 0xfff3d6, roughness: 0.45, flatShading: true }),
      eye: new THREE.MeshStandardMaterial({ color: 0xffc233, emissive: 0x5a3200, emissiveIntensity: 0.55, roughness: 0.3, flatShading: true }),
      pupil: new THREE.MeshBasicMaterial({ color: 0x130c08 }),
      ringRim: new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
      ringFill: new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    };
    const M = this.mats;
    const rig = this.rig;

    // Тело
    addPart(rig, new THREE.SphereGeometry(1, 10, 7), M.body, [0, 0.64, -0.25], [0.8, 0.52, 1.42], true);
    addPart(rig, new THREE.SphereGeometry(1, 9, 6), M.belly, [0, 0.43, -0.27], [0.74, 0.34, 1.32], true);
    addPart(rig, new THREE.SphereGeometry(1, 8, 6), M.body, [0, 0.74, 0.9], [0.56, 0.43, 0.58], true);

    // Голова
    this.headBaseZ = 1.08;
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.9, this.headBaseZ);
    rig.add(this.headPivot);
    const hp = this.headPivot;

    addPart(hp, new THREE.SphereGeometry(1, 9, 6), M.body, [0, 0, 0.18], [0.48, 0.32, 0.48], true);
    addPart(hp, taperedBoxGeometry(0.74, 0.26, 0.44, 0.19, 0.95), M.body, [0, 0.045, 0.5], [1, 1, 1], true);
    addPart(hp, new THREE.BoxGeometry(0.5, 0.045, 0.9), M.mouth, [0, -0.108, 1.0], [1, 1, 1], false);

    // Глаза, брови, ноздри
    for (const side of [-1, 1]) {
      addPart(hp, new THREE.SphereGeometry(0.1, 8, 6), M.eye, [side * 0.31, 0.235, 0.45], [1, 0.95, 0.9], false);
      addPart(hp, new THREE.SphereGeometry(0.05, 6, 5), M.pupil, [side * 0.378, 0.248, 0.48], [0.45, 1, 0.72], false);
      const brow = addPart(hp, new THREE.BoxGeometry(0.27, 0.085, 0.3), M.dark, [side * 0.28, 0.335, 0.4], [1, 1, 1], false);
      brow.rotation.z = -side * 0.38;
      addPart(hp, new THREE.SphereGeometry(0.07, 6, 5), M.dark, [side * 0.13, 0.155, 1.37], [1, 0.65, 1.25], false);
    }

    // Верхние зубы
    const toothGeo = new THREE.ConeGeometry(0.058, 0.19, 5);
    const fangGeo = new THREE.ConeGeometry(0.072, 0.25, 5);
    const upperZ = [0.8, 0.99, 1.18, 1.34];
    for (const side of [-1, 1]) {
      for (const z of upperZ) {
        const widthAt = lerp(0.37, 0.22, clamp((z - 0.5) / 0.95, 0, 1));
        const isFang = z === 0.99;
        const tooth = addPart(hp, isFang ? fangGeo : toothGeo, M.tooth, [side * (widthAt - 0.04), isFang ? -0.105 : -0.078, z]);
        tooth.rotation.z = Math.PI;
      }
    }

    // Нижняя челюсть
    this.jawPivot = new THREE.Group();
    this.jawPivot.position.set(0, -0.15, 0.52);
    hp.add(this.jawPivot);
    addPart(this.jawPivot, taperedBoxGeometry(0.62, 0.16, 0.4, 0.13, 0.93), M.jaw, [0, -0.07, 0.465], [1, 1, 1], true);
    addPart(this.jawPivot, new THREE.BoxGeometry(0.34, 0.04, 0.68), M.tongue, [0, 0.02, 0.65]);

    const lowerToothGeo = new THREE.ConeGeometry(0.046, 0.15, 5);
    const lowerZ = [0.38, 0.56, 0.74, 0.9];
    for (const side of [-1, 1]) {
      for (const z of lowerZ) {
        const headZ = 0.52 + z;
        const widthAt = lerp(0.37, 0.22, clamp((headZ - 0.5) / 0.95, 0, 1));
        addPart(this.jawPivot, lowerToothGeo, M.tooth, [side * (widthAt - 0.055), 0.065, z]);
      }
    }

    // Якоря для прицеливания, частиц и подписи
    this.mouthAnchor = new THREE.Object3D();
    this.mouthAnchor.position.set(0, 0.12, 0.58);
    this.jawPivot.add(this.mouthAnchor);

    this.faceAnchor = new THREE.Object3D();
    this.faceAnchor.position.set(0, -0.02, 1.05);
    hp.add(this.faceAnchor);

    this.headAnchor = new THREE.Object3D();
    this.headAnchor.position.set(0, 0.12, 0.55);
    hp.add(this.headAnchor);

    this.coreAnchor = new THREE.Object3D();
    this.coreAnchor.position.set(0, 0.76, 0.35);
    rig.add(this.coreAnchor);

    // Гребень на спине
    const scuteGeo = new THREE.ConeGeometry(0.14, 0.24, 4);
    for (let i = 0; i < 9; i++) {
      const z = -1.4 + i * 0.26;
      const t = (z + 0.25) / 1.42;
      const y = 0.64 + 0.52 * Math.sqrt(Math.max(0, 1 - t * t)) + 0.02;
      for (const side of [-1, 1]) {
        const scute = addPart(rig, scuteGeo, M.dark, [side * 0.15, y + (side === 1 ? 0.025 : 0), z]);
        scute.rotation.y = Math.PI / 4;
        scute.scale.setScalar(0.8 + Math.random() * 0.3);
      }
    }

    // Хвост из четырёх сегментов
    this.tail = [];
    const tailRoot = new THREE.Group();
    tailRoot.position.set(0, 0.58, -1.45);
    rig.add(tailRoot);
    let parent = tailRoot;
    let w = 0.44;
    let h = 0.32;
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Group();
      seg.position.z = i === 0 ? 0 : -0.5;
      parent.add(seg);
      addPart(seg, new THREE.SphereGeometry(1, 7, 5), M.body, [0, 0, -0.25], [w, h, 0.62], true);
      const sc = addPart(seg, new THREE.ConeGeometry(0.1, h * 0.62, 4), M.dark, [0, h + 0.02, -0.25]);
      sc.rotation.y = Math.PI / 4;
      this.tail.push(seg);
      parent = seg;
      w *= 0.76;
      h *= 0.78;
    }

    // Лапы
    this.legs = [];
    const legDefs = [
      { x: 0.58, z: 0.52, phase: 0, side: 1 },
      { x: -0.58, z: 0.52, phase: Math.PI, side: -1 },
      { x: 0.64, z: -1.08, phase: Math.PI, side: 1 },
      { x: -0.64, z: -1.08, phase: 0, side: -1 },
    ];
    const thighGeo = new THREE.SphereGeometry(1, 7, 5);
    const footGeo = new THREE.SphereGeometry(1, 7, 4);
    for (const def of legDefs) {
      const group = new THREE.Group();
      group.position.set(def.x, 0.55, def.z);
      rig.add(group);
      addPart(group, thighGeo, M.body, [def.side * 0.05, -0.17, 0], [0.23, 0.33, 0.26], true);
      addPart(group, footGeo, M.body, [def.side * 0.11, -0.4, 0.08], [0.28, 0.1, 0.36], true);
      this.legs.push({ group, phase: def.phase, side: def.side, baseY: 0.55 });
    }

    // Красное кольцо-телеграф под крокодилом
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

  setState(state) {
    this.state = state;
    this.stateTime = 0;
    switch (state) {
      case 'chase':
        this.attackCooldown = Math.max(this.attackCooldown, 0.32);
        this.mouthTarget = 0.03;
        this.baskOpen = false;
        this.alertRing.visible = false;
        break;
      case 'windup':
        this.attackCooldown = 0;
        this.baskOpen = false;
        this.hooks.onWindup?.(this);
        break;
      case 'lunge':
        this.biteResolved = false;
        this.mouthTarget = 0.01;
        this.alertRing.visible = false;
        this.hooks.onSnap?.(this);
        break;
      case 'recover':
        this.mouthTarget = 0.03;
        break;
      case 'stunned':
        this.biteResolved = true;
        this.mouthTarget = 0.01;
        this.alertRing.visible = false;
        break;
      case 'flee':
        this.attackCooldown = 0;
        this.baskOpen = false;
        this.mouthTarget = 0.02;
        this.alertRing.visible = false;
        break;
      case 'swim':
        this.mouthTarget = 0.02;
        this.alertRing.visible = false;
        break;
    }
  }

  alert() {
    if (this.state !== 'idle' || this.inPool) return;
    this.attackCooldown = rand(0.45, 0.85);
    this.setState('chase');
    this.hooks.onAggro?.(this);
  }

  isMouthOpen() {
    return !this.inPool && (this.state === 'idle' || this.state === 'windup') && this.mouthOpen > 0.3;
  }

  isTargetable() {
    return !this.inPool && this.state !== 'flee';
  }

  startFlee() {
    if (this.inPool || this.state === 'flee') return;
    this.hp = 0;
    this.baskOpen = false;
    this.setState('flee');
  }

  takeShovelHit(dirX, dirZ) {
    this.flash = 1;
    this.squash = 1;
    const kb = this.isBoss ? 2.0 : 4.2;
    this.knockX += dirX * kb;
    this.knockZ += dirZ * kb;
    if (this.hp > 0) this.hp -= 1;
    if (this.hp <= 0) {
      this.startFlee();
      return { fled: true, hpLeft: 0 };
    }
    this.stunTime = 0.56;
    this.setState('stunned');
    return { fled: false, hpLeft: this.hp };
  }

  sandInMouth() {
    if (this.inPool || this.state === 'flee') return false;
    this.flash = 1.25;
    this.squash = 1;
    const kb = this.isBoss ? 2.4 : 4.6;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    this.knockX -= fx * kb;
    this.knockZ -= fz * kb;
    this.startFlee();
    return true;
  }

  sandFace(dirX = 0, dirZ = 0) {
    if (this.inPool || this.state === 'flee') return false;
    this.flash = 0.55;
    this.squash = 0.7;
    this.knockX += dirX * 2.2;
    this.knockZ += dirZ * 2.2;
    this.stunTime = 0.4;
    this.setState('stunned');
    return true;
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

  enterSwim(angleFromCenter) {
    this.inPool = true;
    this.hp = 0;
    this.baskOpen = false;
    this.swimAngle = angleFromCenter;
    this.swimRadius = clamp(POOL.r - rand(1.5, 2.4), 2.9, 4.3);
    this.swimDir = Math.random() < 0.5 ? 1 : -1;
    this.swimAngular = rand(0.22, 0.36);
    this.x = POOL.x + Math.sin(this.swimAngle) * this.swimRadius;
    this.z = POOL.z + Math.cos(this.swimAngle) * this.swimRadius;
    this.y = -0.3;
    this.setState('swim');
    this.yaw = this.swimAngle + this.swimDir * (Math.PI / 2);
  }

  update(dt, ctx = {}) {
    if (dt <= 0) return;
    const { playerPos = null, playerActive = true } = ctx;
    const px = playerPos ? playerPos.x : 999;
    const pz = playerPos ? playerPos.z : 999;
    const dx = px - this.x;
    const dz = pz - this.z;
    const dist = Math.hypot(dx, dz);
    const targetYaw = Math.atan2(dx, dz);

    this.stateTime += dt;
    this.moving = false;

    switch (this.state) {
      case 'idle': {
        this.baskTimer -= dt;
        if (this.baskTimer <= 0) {
          this.baskOpen = !this.baskOpen && Math.random() < 0.8;
          this.baskTimer = this.baskOpen ? rand(1.2, 2.8) : rand(0.8, 1.9);
        }
        this.mouthTarget = this.baskOpen ? 0.58 : 0.015;

        if (playerActive && dist < 10) {
          this.yaw = turnToward(this.yaw, targetYaw, 0.75 * dt);
        }
        if (playerActive && dist < 2.65 * this.worldScale && this.stateTime > 0.3) {
          this.attackCooldown = rand(0.2, 0.42);
          this.setState('chase');
          this.hooks.onAggro?.(this);
        }
        break;
      }

      case 'chase': {
        if (this.attackCooldown > 0) this.attackCooldown -= dt;
        this.mouthTarget = 0.025;
        this.baskOpen = false;
        this.yaw = turnToward(this.yaw, targetYaw, 3.4 * dt);

        if (playerActive) {
          const stopDist = 2.55 * this.worldScale;
          if (dist <= stopDist + 0.15) {
            if (this.attackCooldown <= 0) {
              this.setState('windup');
              break;
            }
          } else {
            let dirX = dx / dist;
            let dirZ = dz / dist;
            [dirX, dirZ] = this.avoidPool(dirX, dirZ);
            this.x += dirX * this.chaseSpeed * dt;
            this.z += dirZ * this.chaseSpeed * dt;
            this.walkPhase += dt * 8.0;
            this.moving = true;
          }
        }
        break;
      }

      case 'windup': {
        this.mouthTarget = 0.96;
        this.yaw = this.stateTime < this.windupTime * 0.62 ? turnToward(this.yaw, targetYaw, 2.6 * dt) : this.yaw;
        if (this.stateTime >= this.windupTime) {
          this.setState('lunge');
        }
        break;
      }

      case 'lunge': {
        const k = clamp(this.stateTime / this.lungeDur, 0, 1);
        const speed = this.lungeSpeed * (1 - 0.55 * k);
        this.x += Math.sin(this.yaw) * speed * dt;
        this.z += Math.cos(this.yaw) * speed * dt;
        this.mouthTarget = 0.008;
        this.mouthOpen *= Math.exp(-dt * 22);

        if (!this.biteResolved && playerActive) {
          const ddx = px - this.x;
          const ddz = pz - this.z;
          const d = Math.hypot(ddx, ddz);
          const facing = d > 0.001 ? (ddx * Math.sin(this.yaw) + ddz * Math.cos(this.yaw)) / d : 1;
          const reach = 2.35 * this.worldScale;
          if (d < reach && facing > 0.15) {
            this.biteResolved = true;
            this.hooks.onBite?.(this, this.biteDamage);
          }
        }

        if (this.stateTime >= this.lungeDur) {
          this.setState('recover');
        }
        break;
      }

      case 'recover': {
        this.mouthTarget = 0.025;
        this.yaw = turnToward(this.yaw, targetYaw, 1.7 * dt);
        if (this.stateTime >= this.recoverTime) {
          this.attackCooldown = 0.18;
          this.setState('chase');
        }
        break;
      }

      case 'stunned': {
        this.mouthTarget = 0.01;
        if (this.stateTime >= this.stunTime) {
          this.attackCooldown = 0.32;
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
        this.yaw = turnToward(this.yaw, Math.atan2(fdx, fdz), 6.2 * dt);
        this.x += (fdx / fd) * this.fleeSpeed * dt;
        this.z += (fdz / fd) * this.fleeSpeed * dt;
        this.walkPhase += dt * 11.4;
        this.moving = true;

        if (fd <= POOL.r + 0.5) {
          this.hooks.onDive?.(this);
          this.enterSwim(Math.atan2(this.x - POOL.x, this.z - POOL.z));
          break;
        }
        break;
      }

      case 'swim': {
        this.swimAngle += this.swimDir * this.swimAngular * dt;
        this.x = POOL.x + Math.sin(this.swimAngle) * this.swimRadius;
        this.z = POOL.z + Math.cos(this.swimAngle) * this.swimRadius;
        this.y = -0.3 + Math.sin(this.animTime * 2.1 + this.phase) * 0.035;
        this.yaw = this.swimAngle + this.swimDir * (Math.PI / 2);
        this.walkPhase += dt * 4.2;
        this.moving = true;
        break;
      }
    }

    if (this.state !== 'swim') {
      // Отдача от удара
      this.x += this.knockX * dt;
      this.z += this.knockZ * dt;
      const kd = Math.exp(-dt * 8);
      this.knockX *= kd;
      this.knockZ *= kd;
      if (Math.abs(this.knockX) < 0.01) this.knockX = 0;
      if (Math.abs(this.knockZ) < 0.01) this.knockZ = 0;
      this.clampLand(this.state === 'flee');
      this.y = 0;
    }

    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.yaw;
    this.animate(dt);
    this.root.updateMatrixWorld(true);
  }

  animate(dt) {
    this.animTime += dt;
    const isSwim = this.state === 'swim';
    const targetInt = this.moving ? 1 : 0;
    const lerpK = 1 - Math.exp(-dt * 10);
    this.walkInt += (targetInt - this.walkInt) * lerpK;

    this.flash = Math.max(0, this.flash - dt * 6.5);
    this.squash = Math.max(0, this.squash - dt * 5.2);
    const emissive = this.flash * 0.9;
    this.mats.body.emissiveIntensity = emissive;
    this.mats.dark.emissiveIntensity = emissive;
    this.mats.belly.emissiveIntensity = emissive;
    this.mats.jaw.emissiveIntensity = emissive;

    const mouthSpeed = this.state === 'lunge' ? 34 : 13;
    this.mouthOpen += (this.mouthTarget - this.mouthOpen) * (1 - Math.exp(-dt * mouthSpeed));
    this.jawPivot.rotation.x = this.mouthOpen;

    const rig = this.rig;
    const sq = this.squash;
    const bob = isSwim ? 0 : Math.abs(Math.sin(this.walkPhase)) * 0.065 * this.walkInt;
    rig.position.y = bob;
    rig.rotation.x = -sq * 0.2 + (isSwim ? 0.04 * Math.sin(this.animTime * 2.1) : 0);
    let roll = isSwim ? Math.sin(this.animTime * 2.4 + this.phase) * 0.09 : Math.sin(this.walkPhase) * 0.075 * this.walkInt;
    if (this.state === 'stunned') {
      const stunFade = Math.max(0, 1 - this.stateTime / Math.max(0.1, this.stunTime));
      roll += Math.sin(this.stateTime * 24) * 0.11 * stunFade;
    }
    rig.rotation.z = roll;
    rig.rotation.y = isSwim ? 0 : Math.sin(this.walkPhase) * 0.035 * this.walkInt;
    rig.scale.set(1 + sq * 0.12, 1 - sq * 0.17, 1 + sq * 0.1);

    // Голова
    const lungeK = this.state === 'lunge' ? clamp(this.stateTime / this.lungeDur, 0, 1) : 0;
    const windK = this.state === 'windup' ? clamp(this.stateTime / this.windupTime, 0, 1) : 0;
    this.headPivot.position.z = this.headBaseZ + (this.state === 'lunge' ? Math.sin(lungeK * Math.PI) * 0.22 : 0);
    this.headPivot.rotation.x =
      (this.state === 'windup' ? -0.17 * Math.sin(windK * Math.PI) : 0) +
      (isSwim ? 0.05 * Math.sin(this.animTime * 2.0) : 0.025 * Math.sin(this.animTime * 1.4));
    this.headPivot.rotation.y = isSwim ? 0 : 0.05 * Math.sin(this.animTime * 0.8 + this.phase);

    // Лапы
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      if (isSwim) {
        leg.group.rotation.x = 0.32 + Math.sin(this.animTime * 4.2 + i * 1.7) * 0.32;
        leg.group.rotation.z = leg.side * 0.22;
        leg.group.position.y = leg.baseY;
      } else {
        leg.group.rotation.x = Math.sin(this.walkPhase + leg.phase) * 0.52 * this.walkInt;
        leg.group.rotation.z = 0;
        leg.group.position.y = leg.baseY + Math.max(0, Math.cos(this.walkPhase + leg.phase)) * 0.06 * this.walkInt;
      }
    }

    // Хвост
    const tailSway = isSwim ? 0.34 : 0.1 + 0.18 * this.walkInt;
    for (let i = 0; i < this.tail.length; i++) {
      const seg = this.tail[i];
      seg.rotation.y = (i === 0 ? 0.08 : 0.045) + Math.sin(this.animTime * (isSwim ? 4.0 : 2.2) - i * 0.65 + this.phase) * tailSway;
      seg.rotation.x = isSwim ? Math.sin(this.animTime * 4.0 - i * 0.5) * 0.05 : 0;
    }

    // Кольцо-телеграф
    if (this.state === 'windup') {
      const k = clamp(this.stateTime / this.windupTime, 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(this.stateTime * 34);
      this.alertRing.visible = true;
      this.alertRing.position.set(
        this.x + Math.sin(this.yaw) * 1.1 * this.worldScale,
        0.055,
        this.z + Math.cos(this.yaw) * 1.1 * this.worldScale,
      );
      const s = (0.8 + k * 0.55) * (this.isBoss ? 1.25 : 1) * Math.max(0.7, this.worldScale);
      this.alertRing.scale.setScalar(s);
      this.mats.ringFill.opacity = 0.1 + 0.12 * pulse + 0.08 * k;
      this.mats.ringRim.opacity = 0.55 + 0.4 * pulse;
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
