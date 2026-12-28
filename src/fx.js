import * as THREE from 'three';
import { rand, clamp, pick } from './config.js';

const PARTICLE_COLORS = {
  sand: [0xe8b567, 0xd59b4f, 0xf2c983, 0xc98e45],
  gold: [0xffe066, 0xfff3b0, 0xffc233, 0xffffff],
  water: [0x7be8e0, 0x4bc8d0, 0xd9fffb, 0x2fa9bd],
  red: [0xff6b4a, 0xffd0a0, 0xfff3d6],
  poop: [0x6b4423, 0x7d512b, 0x54351b, 0x8a6b2f, 0x4b2f18],
  stink: [0x9bb85a, 0x7ea24a, 0xb6c96e],
};

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _color = new THREE.Color();
const _v = new THREE.Vector3();

// Мягкое световое пятно для спрайтов взрыва: белый центр, прозрачные края.
// Цвет задаётся материалом, поэтому одна текстура годится и для вспышки, и для пламени.
function makeGlowTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext && c.getContext('2d');
  if (!g) return null;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.42)');
  grad.addColorStop(0.78, 'rgba(255,255,255,0.1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Клуб пламени: рваные языки с плотной серединой и дырявыми краями.
// Текстура серая (белая с альфой), цвет ей задаёт материал спрайта: так один
// рисунок годится и для белой вспышки, и для жёлто-багровых клубов.
function makeFlameTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext && c.getContext('2d');
  if (!g) return null;
  const lobes = [
    [64, 70, 46, 0.95],
    [44, 58, 30, 0.85],
    [84, 56, 32, 0.85],
    [56, 40, 26, 0.8],
    [78, 40, 22, 0.75],
    [66, 88, 30, 0.8],
    [36, 78, 20, 0.7],
    [92, 76, 20, 0.7],
  ];
  for (const [x, y, r, a] of lobes) {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${a})`);
    grad.addColorStop(0.5, `rgba(255,255,255,${a * 0.72})`);
    grad.addColorStop(0.82, `rgba(255,255,255,${a * 0.22})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // Прорехи по краям: языки пламени распадаются на отдельные клочья
  g.globalCompositeOperation = 'destination-out';
  const holes = [
    [24, 44, 15, 0.95],
    [104, 46, 16, 0.95],
    [50, 20, 13, 0.9],
    [86, 18, 12, 0.9],
    [20, 92, 16, 0.95],
    [108, 96, 15, 0.95],
    [64, 112, 14, 0.9],
  ];
  for (const [x, y, r, a] of holes) {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(0,0,0,${a})`);
    grad.addColorStop(0.6, `rgba(0,0,0,${a * 0.6})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Клуб дыма: несколько перекрывающихся мягких пятен с рваными краями.
function makeSmokeTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext && c.getContext('2d');
  if (!g) return null;
  const lobes = [
    [64, 64, 60, 0.95],
    [46, 54, 34, 0.7],
    [82, 56, 36, 0.72],
    [58, 82, 34, 0.65],
    [80, 80, 28, 0.55],
  ];
  for (const [x, y, r, a] of lobes) {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${a})`);
    grad.addColorStop(0.55, `rgba(255,255,255,${a * 0.55})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Пламя: от жёлто-оранжевого к тёмно-багровому и бурому, без белого пересвета
const FLAME_COLORS_START = [0xffd24a, 0xffb238, 0xff8c1e, 0xffa53a, 0xffc95a];
const FLAME_COLORS_END = [0x9a2a0e, 0x6e1c0a, 0x3d1209, 0x2a120c];
const SMOKE_COLORS_START = [0x1e1512, 0x2a1d17, 0x241a16, 0x33241c];
const SMOKE_COLORS = [0x241f1e, 0x2f2927, 0x3b3432, 0x463e3b];
const DUST_COLORS = [0xd9a45c, 0xc48f4c, 0xe8b567, 0xa87a45];

export class FX {
  constructor(scene, camera, popupLayer) {
    this.scene = scene;
    this.camera = camera;
    this.popupLayer = popupLayer;

    // --- Пул частиц на InstancedMesh ---
    this.maxParticles = 360;
    this.cursor = 0;
    this.particles = [];
    this.colorDirty = false;

    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.maxParticles);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;

    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        life: 0,
        maxLife: 1,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 9,
        drag: 0.2,
        size: 0.1,
        rx: 0,
        ry: 0,
        spin: 0,
        bounce: false,
        colorHex: 0xffffff,
      });
      _matrix.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, _matrix);
      this.mesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);

    // --- Пул ударных волн (колец) ---
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.7, 1.0, 30);
    for (let i = 0; i < 6; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(ringGeo, material);
      mesh.visible = false;
      mesh.renderOrder = 25;
      scene.add(mesh);
      this.rings.push({ mesh, t: 0, dur: 0.25, maxScale: 1.5, active: false });
    }

    // --- 3D-взрыв: пул спрайтов пламени и дыма (оба обычного смешивания, чтобы
    // пламя было плотными клубами, а не светящимся пятном), обломки, ударные кольца
    // по земле и вспышка точечного света. Всё создаётся заранее и переиспользуется,
    // чтобы цепочка взрывов на титуле не аллоцировала мусор.
    this._glowTex = makeGlowTexture();
    this._flameTex = makeFlameTexture();
    this._smokeTex = makeSmokeTexture();
    this.flameSprites = [];
    for (let i = 0; i < 104; i++) this.flameSprites.push(this._makeSprite(this._flameTex, THREE.NormalBlending, 31));
    this.smokeSprites = [];
    for (let i = 0; i < 72; i++) this.smokeSprites.push(this._makeSprite(this._smokeTex, THREE.NormalBlending, 29));

    this.debris = [];
    const debGeo = new THREE.DodecahedronGeometry(1, 0);
    const debMats = [0x4f7a36, 0x3f622c, 0x6b9445, 0x2f4a24, 0x8a6b45, 0x6d5236, 0x1c1511, 0x3a2a1e].map(
      (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.95, flatShading: true }),
    );
    this._debMats = debMats;
    for (let i = 0; i < 80; i++) {
      const mesh = new THREE.Mesh(debGeo, debMats[i % debMats.length]);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.debris.push({
        mesh, active: false, t: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, size: 0.1, rest: false,
      });
    }

    this.boomLights = [];
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffb040, 0, 30, 2);
      scene.add(light);
      this.boomLights.push({ light, active: false, t: 0, dur: 0.5, peak: 0 });
    }

    this.boomRings = [];
    const shockGeo = new THREE.RingGeometry(0.86, 1.0, 56);
    for (let i = 0; i < 8; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xfff0c0,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(shockGeo, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 24;
      scene.add(mesh);
      this.boomRings.push({ mesh, active: false, t: 0, dur: 0.6, r0: 0.3, r1: 4, alpha: 0.9 });
    }
  }

  _makeSprite(map, blending, renderOrder) {
    const mat = new THREE.SpriteMaterial({
      map: map || null,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.frustumCulled = false;
    sprite.renderOrder = renderOrder;
    this.scene.add(sprite);
    return {
      sprite, mat, active: false, t: 0, dur: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      s0: 0.5, s1: 2, a: 1, drag: 1, grav: 0, inT: 0.04, alphaPow: 1.6, ease: 2,
      rot: 0, spin: 0, c0: new THREE.Color(0xffffff), c1: new THREE.Color(0xffffff),
    };
  }

  reset() {
    for (const p of this.particles) p.life = 0;
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const s of this.flameSprites) {
      s.active = false;
      s.sprite.visible = false;
    }
    for (const s of this.smokeSprites) {
      s.active = false;
      s.sprite.visible = false;
    }
    for (const d of this.debris) {
      d.active = false;
      d.mesh.visible = false;
    }
    for (const l of this.boomLights) {
      l.active = false;
      l.light.intensity = 0;
    }
    for (const r of this.boomRings) {
      r.active = false;
      r.mesh.visible = false;
    }
    this.popupLayer.replaceChildren();
  }

  // Частицы из фиксированного пула
  spawn(x, y, z, vx, vy, vz, opts = {}) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxParticles;
    const p = this.particles[i];
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.gravity = opts.gravity ?? 9;
    p.drag = opts.drag ?? 0.35;
    p.maxLife = opts.life ?? 0.8;
    p.life = p.maxLife;
    p.size = opts.size ?? 0.1;
    p.rx = Math.random() * Math.PI * 2;
    p.ry = Math.random() * Math.PI * 2;
    p.spin = (Math.random() - 0.5) * 16;
    p.bounce = !!opts.bounce;
    p.colorHex = opts.color ?? 0xffffff;
    this.mesh.setColorAt(i, _color.setHex(p.colorHex));
    this.colorDirty = true;
  }

  burst(colors, pos, { count = 16, speed = 4, speedMin = 1, up = 3, upVar = 2, size = [0.045, 0.1], life = [0.5, 0.95], gravity = 9, dir = null, spread = 0.7, bounce = true, drag = 0.35 } = {}) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const s = rand(speedMin, speed);
      const upS = rand(up - upVar * 0.3, up + upVar);
      let vx = Math.cos(ang) * s;
      let vz = Math.sin(ang) * s;
      let vy = upS;
      if (dir) {
        vx += dir.x * speed * 0.55 * Math.random();
        vy += dir.y * speed * 0.35 * Math.random();
        vz += dir.z * speed * 0.55 * Math.random();
      }
      this.spawn(
        pos.x + rand(-0.12, 0.12) * spread,
        pos.y + rand(-0.1, 0.12),
        pos.z + rand(-0.12, 0.12) * spread,
        vx,
        vy,
        vz,
        {
          color: pick(colors),
          gravity,
          drag,
          life: rand(life[0], life[1]),
          size: rand(size[0], size[1]),
          bounce,
        },
      );
    }
  }

  bonkBurst(pos, towardCam) {
    const dir = _v.copy(towardCam).sub(pos).normalize();
    dir.y = Math.abs(dir.y) * 0.4 + 0.35;
    dir.normalize();
    this.burst(PARTICLE_COLORS.sand, pos, { count: 14, speed: 6.2, speedMin: 1.6, up: 3.4, upVar: 2.8, size: [0.05, 0.12], life: [0.55, 1.0], dir, bounce: true });
    this.burst(PARTICLE_COLORS.gold, pos, { count: 9, speed: 8.4, speedMin: 3.2, up: 4.0, upVar: 3.0, size: [0.035, 0.08], life: [0.3, 0.65], gravity: 7.5, dir, bounce: false, drag: 0.9 });
  }

  critBurst(pos, towardCam) {
    const dir = _v.copy(towardCam).sub(pos).normalize();
    dir.y = Math.abs(dir.y) * 0.4 + 0.35;
    dir.normalize();
    this.burst(PARTICLE_COLORS.sand, pos, { count: 18, speed: 7.6, speedMin: 2.0, up: 3.8, upVar: 3.0, size: [0.055, 0.14], life: [0.6, 1.1], dir, bounce: true });
    this.burst(PARTICLE_COLORS.gold, pos, { count: 14, speed: 9.8, speedMin: 3.5, up: 4.8, upVar: 3.2, size: [0.04, 0.095], life: [0.35, 0.7], gravity: 7.5, dir, bounce: false, drag: 0.9 });
    this.burst([0xffffff, 0xfff3d6, 0xffd166], pos, { count: 8, speed: 11.5, speedMin: 5.0, up: 5.2, upVar: 2.6, size: [0.03, 0.065], life: [0.25, 0.5], gravity: 5.5, dir, bounce: false, drag: 1.2, spread: 0.4 });
  }

  // Кровь при укусе: стилизованные тёмно-красные капли, без расчленёнки
  bloodBurst(pos, dir = null, count = 14) {
    const d = dir ? _v.copy(dir).normalize() : null;
    this.burst([0xb32018, 0xd93a2a, 0x8e1812, 0x7a1510], pos, {
      count,
      speed: 5.2,
      speedMin: 1.4,
      up: 2.8,
      upVar: 2.2,
      size: [0.035, 0.085],
      life: [0.45, 0.9],
      gravity: 12,
      dir: d,
      bounce: true,
      drag: 0.5,
      spread: 0.55,
    });
  }

  sandBurst(pos, { count = 22, power = 3.8, dir = null } = {}) {
    const d = dir ? _v.copy(dir).normalize() : null;
    this.burst(PARTICLE_COLORS.sand, pos, { count, speed: power * 1.3, speedMin: 0.5, up: 1.6 + power * 0.25, upVar: power, size: [0.045, 0.12], life: [0.5, 1.05], dir: d, bounce: true });
    this.burst(PARTICLE_COLORS.gold, pos, { count: Math.round(count * 0.35), speed: power * 1.2, speedMin: 1.0, up: 2.0, upVar: 1.8, size: [0.025, 0.055], life: [0.3, 0.6], gravity: 6.5, dir: d, bounce: false, drag: 0.8 });
  }

  sandPuff(pos, count = 8) {
    this.burst(PARTICLE_COLORS.sand, pos, { count, speed: 1.6, speedMin: 0.2, up: 1.2, upVar: 0.9, size: [0.03, 0.065], life: [0.35, 0.65], gravity: 5.5, bounce: false, drag: 1.6, spread: 0.7 });
  }

  digBurst(pos) {
    this.burst(PARTICLE_COLORS.sand, pos, { count: 18, speed: 3.4, speedMin: 0.8, up: 3.8, upVar: 1.2, size: [0.04, 0.1], life: [0.5, 0.95], gravity: 11, bounce: true, spread: 0.75 });
    this.burst([0x8a6b45, 0x6d5236, 0x9a7b50], pos, { count: 7, speed: 2.4, speedMin: 0.5, up: 2.8, upVar: 0.8, size: [0.045, 0.095], life: [0.45, 0.8], gravity: 12, bounce: true, spread: 0.6 });
  }

  scoopBurst(pos) {
    this.burst(PARTICLE_COLORS.poop, pos, { count: 14, speed: 3.2, speedMin: 1.2, up: 3.4, upVar: 1.2, size: [0.045, 0.11], life: [0.45, 0.8], gravity: 10, bounce: true, spread: 0.8 });
  }

  poopBurst(pos, towardCam) {
    const dir = _v.copy(towardCam).sub(pos).normalize();
    dir.y = Math.abs(dir.y) * 0.4 + 0.35;
    dir.normalize();
    this.burst(PARTICLE_COLORS.poop, pos, { count: 18, speed: 7.4, speedMin: 2.2, up: 4.2, upVar: 2.8, size: [0.06, 0.16], life: [0.6, 1.1], dir, bounce: true });
    this.burst(PARTICLE_COLORS.stink, pos, { count: 10, speed: 3.0, speedMin: 0.8, up: 3.8, upVar: 1.6, size: [0.06, 0.14], life: [0.7, 1.3], gravity: -0.8, dir, bounce: false, drag: 1.5 });
    this.burst(PARTICLE_COLORS.gold, pos, { count: 6, speed: 9.0, speedMin: 3.2, up: 4.6, upVar: 2.6, size: [0.03, 0.07], life: [0.3, 0.55], gravity: 7, dir, bounce: false, drag: 0.9 });
  }

  stinkPuff(pos, count = 7) {
    this.burst(PARTICLE_COLORS.stink, pos, { count, speed: 0.7, speedMin: 0.1, up: 1.6, upVar: 0.6, size: [0.06, 0.13], life: [0.8, 1.4], gravity: -0.7, bounce: false, drag: 1.4, spread: 0.6 });
  }

  splash(pos, count = 22) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const s = rand(0.8, 3.8);
      this.spawn(pos.x + rand(-0.4, 0.4), pos.y + rand(0, 0.15), pos.z + rand(-0.4, 0.4), Math.cos(ang) * s, rand(4.2, 8.2), Math.sin(ang) * s, {
        color: pick(PARTICLE_COLORS.water),
        gravity: 13,
        drag: 0.25,
        life: rand(0.65, 1.1),
        size: rand(0.055, 0.15),
        bounce: false,
      });
    }
  }

  sandStream(start, end, duration, count = 22) {
    const gravity = 7;
    for (let i = 0; i < count; i++) {
      const delay = rand(0, duration * 0.32);
      const travel = Math.max(0.08, duration - delay);
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const dz = end.z - start.z;
      const vx = dx / travel + rand(-0.38, 0.38);
      const vy = dy / travel + 0.5 * gravity * travel + rand(-0.22, 0.4);
      const vz = dz / travel + rand(-0.38, 0.38);
      this.spawn(start.x + rand(-0.06, 0.06), start.y + rand(-0.06, 0.06), start.z + rand(-0.06, 0.06), vx, vy, vz, {
        color: pick(PARTICLE_COLORS.sand),
        gravity,
        drag: 0,
        life: travel + 0.03,
        size: rand(0.028, 0.062),
        bounce: false,
      });
    }
  }

  // Говно летит с лопаты плотной дугой: крупнее и тяжелее песка, с вонючим шлейфом
  poopStream(start, end, duration, count = 26) {
    const gravity = 8.5;
    for (let i = 0; i < count; i++) {
      const delay = rand(0, duration * 0.28);
      const travel = Math.max(0.08, duration - delay);
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const dz = end.z - start.z;
      const vx = dx / travel + rand(-0.3, 0.3);
      const vy = dy / travel + 0.5 * gravity * travel + rand(-0.14, 0.34);
      const vz = dz / travel + rand(-0.3, 0.3);
      const stink = i % 4 === 0;
      this.spawn(start.x + rand(-0.07, 0.07), start.y + rand(-0.07, 0.07), start.z + rand(-0.07, 0.07), vx, vy, vz, {
        color: pick(stink ? PARTICLE_COLORS.stink : PARTICLE_COLORS.poop),
        gravity: stink ? 4.5 : gravity,
        drag: stink ? 0.6 : 0,
        life: travel + 0.03,
        size: stink ? rand(0.04, 0.075) : rand(0.038, 0.082),
        bounce: false,
      });
    }
  }

  ring(pos, color = 0xffe066, maxScale = 1.6, duration = 0.28) {
    const item = this.rings.find((r) => !r.active) || this.rings[0];
    item.active = true;
    item.t = 0;
    item.dur = duration;
    item.maxScale = maxScale;
    item.mesh.visible = true;
    item.mesh.position.copy(pos);
    item.mesh.quaternion.copy(this.camera.quaternion);
    item.mesh.material.color.setHex(color);
    item.mesh.material.opacity = 0.95;
    item.mesh.scale.setScalar(0.2);
  }

  popup(worldPos, main, type = 'bonk', sub = '') {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const v = _v.copy(worldPos).project(cam);
    if (v.z > 1 || v.z < -1) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const x = (v.x * 0.5 + 0.5) * w + rand(-26, 26);
    const y = (-v.y * 0.5 + 0.5) * h + rand(-10, 10);
    const tilt = rand(-7, 7);

    const el = document.createElement('div');
    el.className = `popup popup--${type}`;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.setProperty('--tilt', `${tilt}deg`);

    const mainEl = document.createElement('span');
    mainEl.className = 'popup__main';
    mainEl.textContent = main;
    el.appendChild(mainEl);

    if (sub) {
      const subEl = document.createElement('span');
      subEl.className = 'popup__sub';
      subEl.textContent = sub;
      el.appendChild(subEl);
    }

    this.popupLayer.appendChild(el);
    const cleanup = () => el.remove();
    el.addEventListener('animationend', cleanup, { once: true });
    setTimeout(cleanup, 1500);
  }

  // ---------- 3D-взрыв ----------
  _takeSprite(pool) {
    for (const s of pool) if (!s.active) return s;
    let best = pool[0];
    for (const s of pool) {
      if (s.t / s.dur > best.t / best.dur) best = s;
    }
    return best;
  }

  _spawnSprite(pool, o) {
    const s = this._takeSprite(pool);
    s.active = true;
    s.t = -(o.delay || 0);
    s.dur = Math.max(0.05, o.dur || 0.5);
    s.x = o.x;
    s.y = o.y;
    s.z = o.z;
    s.vx = o.vx || 0;
    s.vy = o.vy || 0;
    s.vz = o.vz || 0;
    s.s0 = o.s0 == null ? 0.4 : o.s0;
    s.s1 = o.s1 == null ? 1.4 : o.s1;
    s.a = o.a == null ? 1 : o.a;
    s.drag = o.drag == null ? 1.5 : o.drag;
    s.grav = o.grav || 0;
    s.inT = o.inT == null ? 0.04 : o.inT;
    s.alphaPow = o.alphaPow || 1.6;
    s.ease = o.ease || 2;
    s.rot = o.rot == null ? rand(-Math.PI, Math.PI) : o.rot;
    s.spin = o.spin || 0;
    s.c0.setHex(o.c0 == null ? 0xffffff : o.c0);
    s.c1.setHex(o.c1 == null ? 0xffffff : o.c1);
    s.sprite.visible = false;
    s.sprite.position.set(s.x, s.y, s.z);
    s.sprite.scale.set(s.s0, s.s0, 1);
    s.mat.rotation = s.rot;
    s.mat.color.copy(s.c0);
    s.mat.opacity = 0;
    return s;
  }

  _stepSprite(s, dt) {
    s.t += dt;
    if (s.t < 0) {
      s.sprite.visible = false;
      return;
    }
    const k = clamp(s.t / s.dur, 0, 1);
    if (k >= 1) {
      s.active = false;
      s.sprite.visible = false;
      return;
    }
    s.sprite.visible = true;
    const dragK = Math.exp(-s.drag * dt);
    s.vx *= dragK;
    s.vz *= dragK;
    s.vy = s.vy * dragK - s.grav * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    const ek = 1 - Math.pow(1 - k, s.ease);
    const size = s.s0 + (s.s1 - s.s0) * ek;
    const inK = s.inT > 0 ? clamp(s.t / s.inT, 0, 1) : 1;
    const alpha = s.a * Math.pow(1 - k, s.alphaPow) * inK;
    s.mat.opacity = alpha;
    s.mat.color.copy(s.c0).lerp(s.c1, k);
    s.rot += s.spin * dt;
    s.mat.rotation = s.rot;
    s.sprite.position.set(s.x, s.y, s.z);
    s.sprite.scale.set(size, size, 1);
  }

  _spawnDebris(x, y, z, vx, vy, vz, size, life) {
    let d = this.debris.find((it) => !it.active);
    if (!d) {
      d = this.debris[0];
      for (const it of this.debris) if (it.t / it.life > d.t / d.life) d = it;
    }
    d.active = true;
    d.rest = false;
    d.t = 0;
    d.life = life;
    d.x = x;
    d.y = y;
    d.z = z;
    d.vx = vx;
    d.vy = vy;
    d.vz = vz;
    d.rx = rand(0, Math.PI * 2);
    d.ry = rand(0, Math.PI * 2);
    d.rz = rand(0, Math.PI * 2);
    d.wx = rand(-9, 9);
    d.wy = rand(-9, 9);
    d.wz = rand(-9, 9);
    d.size = size;
    d.mesh.position.set(x, y, z);
    d.mesh.rotation.set(d.rx, d.ry, d.rz);
    d.mesh.scale.setScalar(size);
    d.mesh.visible = true;
    return d;
  }

  groundRing(pos, opts = {}) {
    const r = this.boomRings.find((it) => !it.active) || this.boomRings[0];
    r.active = true;
    r.t = -(opts.delay || 0);
    r.dur = opts.dur || 0.6;
    r.r0 = opts.r0 == null ? 0.4 : opts.r0;
    r.r1 = opts.r1 == null ? 6 : opts.r1;
    r.alpha = opts.alpha == null ? 0.9 : opts.alpha;
    r.mesh.visible = false;
    r.mesh.position.set(pos.x, opts.y == null ? 0.05 : opts.y, pos.z);
    r.mesh.material.color.setHex(opts.color == null ? 0xfff0c0 : opts.color);
    r.mesh.material.opacity = 0;
    r.mesh.scale.setScalar(r.r0);
    return r;
  }

  /**
   * Сочный 3D-взрыв: вспышка, рваные клубы пламени, дым, обломки, ударные кольца
   * по земле, частицы искр и грязи и короткая вспышка света.
   * opts: { scale, groundY }
   */
  explosion(pos, opts = {}) {
    const sc = clamp(opts.scale == null ? 1 : opts.scale, 0.4, 2.5);
    const px = pos.x;
    const py = pos.y;
    const pz = pos.z;
    const gy = opts.groundY == null ? 0.05 : opts.groundY;

    // Свет: тёплая оранжевая вспышка, короче прежней, чтобы не выбеливать сцену
    const l = this.boomLights.find((it) => !it.active) || this.boomLights[0];
    l.active = true;
    l.t = 0;
    l.dur = 0.44;
    l.peak = 44 * sc;
    l.light.color.setHex(0xff9c3c);
    l.light.position.set(px, py + 1.3 * sc, pz);
    l.light.distance = 22 * sc;
    l.light.intensity = 0;

    // Белая вспышка в первые кадры: короткий пересвет, который сразу теплеет
    for (let i = 0; i < 2; i++) {
      this._spawnSprite(this.flameSprites, {
        x: px + rand(-0.2, 0.2) * sc, y: py + 0.25 * sc, z: pz + rand(-0.2, 0.2) * sc,
        s0: 0.6 * sc, s1: rand(3.2, 4.4) * sc, dur: rand(0.06, 0.1), delay: i * 0.01,
        a: 0.92, inT: 0.006, alphaPow: 1.3, ease: 2.4,
        c0: 0xfff3d6, c1: 0xffa53a, rot: rand(-0.4, 0.4), spin: rand(-1.4, 1.4),
      });
    }
    // Языки пламени наружу: плотные, медленнее вспышки, остывают до багрового
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + rand(-0.3, 0.3);
      const sp = rand(2.4, 4.2) * sc;
      this._spawnSprite(this.flameSprites, {
        x: px + Math.cos(ang) * 0.3 * sc, y: py + 0.2 * sc + rand(0, 0.3) * sc, z: pz + Math.sin(ang) * 0.3 * sc,
        vx: Math.cos(ang) * sp, vy: rand(1.6, 3.4) * sc, vz: Math.sin(ang) * sp * 0.8,
        s0: 1.1 * sc, s1: rand(3.4, 4.8) * sc, dur: rand(0.34, 0.52), delay: rand(0.01, 0.05),
        a: rand(0.82, 0.95), inT: 0.025, alphaPow: 1.7, ease: 2.5, drag: 3.4, grav: -1.8,
        c0: pick([0xffc24a, 0xffa838, 0xff8f22]), c1: pick([0x8a240c, 0x5e1a09, 0x43120a]), spin: rand(-1.8, 1.8),
      });
    }

    // Клубы пламени: рваные облака разлетаются в стороны, поднимаются и буреют
    const nFlame = Math.round(16 * sc) + 6;
    for (let i = 0; i < nFlame; i++) {
      const ang = (i / nFlame) * Math.PI * 2 + rand(-0.4, 0.4);
      const r = rand(0.2, 0.8) * sc;
      const out = rand(1.8, 6.4) * sc;
      this._spawnSprite(this.flameSprites, {
        x: px + Math.cos(ang) * r,
        y: py + rand(0.1, 0.8) * sc,
        z: pz + Math.sin(ang) * r * 0.7,
        vx: Math.cos(ang) * out,
        vy: rand(1.2, 5.8) * sc,
        vz: Math.sin(ang) * out * 0.8,
        s0: rand(1.0, 1.7) * sc,
        s1: rand(3.4, 5.6) * sc,
        dur: rand(0.55, 1.05),
        delay: rand(0.01, 0.1),
        a: rand(0.78, 0.96),
        inT: 0.04, alphaPow: 1.6, ease: 2.6, drag: 2.7, grav: -2.0,
        c0: pick(FLAME_COLORS_START), c1: pick(FLAME_COLORS_END), spin: rand(-2.2, 2.2),
      });
    }

    // Тёмный дым, пробивающийся сквозь пламя уже в первые десятые доли секунды
    const nEarly = Math.round(4 * sc) + 2;
    for (let i = 0; i < nEarly; i++) {
      const ang = rand(0, Math.PI * 2);
      this._spawnSprite(this.smokeSprites, {
        x: px + Math.cos(ang) * rand(0.2, 0.7) * sc,
        y: py + rand(0.5, 1.2) * sc,
        z: pz + Math.sin(ang) * rand(0.2, 0.7) * sc,
        vx: Math.cos(ang) * rand(0.5, 1.8) * sc,
        vy: rand(1.8, 3.6) * sc,
        vz: Math.sin(ang) * rand(0.5, 1.8) * sc,
        s0: rand(1.0, 1.6) * sc,
        s1: rand(3.8, 5.8) * sc,
        dur: rand(1.2, 2.0),
        delay: rand(0.06, 0.2),
        a: rand(0.5, 0.72),
        inT: 0.12, alphaPow: 1.5, ease: 2.5, drag: 1.6, grav: -0.9,
        c0: pick(SMOKE_COLORS_START), c1: pick(SMOKE_COLORS), spin: rand(-0.7, 0.7),
      });
    }

    // Дым: поднимается долгим плотным тёмным облаком и оседает бурым
    const nSmoke = Math.round(14 * sc) + 5;
    for (let i = 0; i < nSmoke; i++) {
      const ang = rand(0, Math.PI * 2);
      const out = rand(0.6, 3.2) * sc;
      const r = rand(0.2, 1.0) * sc;
      this._spawnSprite(this.smokeSprites, {
        x: px + Math.cos(ang) * r,
        y: py + rand(0.3, 1.4) * sc,
        z: pz + Math.sin(ang) * r,
        vx: Math.cos(ang) * out + rand(-0.6, 0.6),
        vy: rand(1.0, 3.2) * sc,
        vz: Math.sin(ang) * out * 0.8 + rand(-0.6, 0.6),
        s0: rand(1.4, 2.3) * sc,
        s1: rand(4.8, 7.8) * sc,
        dur: rand(1.4, 2.6),
        delay: rand(0.14, 0.46),
        a: rand(0.72, 0.95),
        inT: 0.16, alphaPow: 1.35, ease: 2.7, drag: 1.3, grav: -0.8,
        c0: pick(SMOKE_COLORS_START), c1: pick(SMOKE_COLORS), spin: rand(-0.8, 0.8),
      });
    }

    // Обломки: мелкие тёмные куски шкуры и земли летят по дуге, скачут и замирают
    const nDeb = Math.round(14 * sc) + 4;
    for (let i = 0; i < nDeb; i++) {
      const ang = rand(0, Math.PI * 2);
      const out = rand(2.2, 10.5) * sc;
      const size = rand(0.04, 0.12) * sc;
      this._spawnDebris(
        px + Math.cos(ang) * rand(0.1, 0.6),
        py + rand(0.1, 0.9),
        pz + Math.sin(ang) * rand(0.1, 0.6),
        Math.cos(ang) * out,
        rand(4.2, 12.5) * sc,
        Math.sin(ang) * out * 0.85,
        size,
        rand(1.5, 2.7),
      );
    }

    // Ударные кольца по земле: теплее и незаметнее, чем раньше
    this.groundRing(pos, { y: gy, r0: 0.5 * sc, r1: 7.6 * sc, dur: 0.42, alpha: 0.62, color: 0xffdca0 });
    this.groundRing(pos, { y: gy + 0.01, r0: 0.7 * sc, r1: 10.8 * sc, dur: 0.72, alpha: 0.38, color: 0xf0a050, delay: 0.035 });
    this.groundRing(pos, { y: gy + 0.02, r0: 0.9 * sc, r1: 14.5 * sc, dur: 1.05, alpha: 0.2, color: 0xc97a3c, delay: 0.08 });

    // Искры и грязь из общего пула частиц
    this.burst([0xffe066, 0xffb040, 0xff8a2a, 0xe8661e], pos, {
      count: Math.round(22 * sc) + 6,
      speed: 17 * sc, speedMin: 5 * sc, up: 7.5 * sc, upVar: 4.5 * sc,
      size: [0.04, 0.11], life: [0.35, 0.85], gravity: 8.5, drag: 0.9, bounce: false, spread: 1.4,
    });
    this.burst([0xd9a45c, 0xc48f4c, 0xa87a45, 0x6d5236, 0x3f622c, 0x2f4a24], pos, {
      count: Math.round(18 * sc) + 4,
      speed: 10.5 * sc, speedMin: 2.5 * sc, up: 9.5 * sc, upVar: 4.5 * sc,
      size: [0.05, 0.14], life: [0.85, 1.7], gravity: 18, drag: 0.4, bounce: true, spread: 1.6,
    });
  }

  _updateBoom(dt) {
    for (const s of this.flameSprites) if (s.active) this._stepSprite(s, dt);
    for (const s of this.smokeSprites) if (s.active) this._stepSprite(s, dt);

    for (const d of this.debris) {
      if (!d.active) continue;
      d.t += dt;
      const k = d.t / d.life;
      if (k >= 1) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      if (!d.rest) {
        d.vy -= 17 * dt;
        const dragK = Math.exp(-0.35 * dt);
        d.vx *= dragK;
        d.vz *= dragK;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        d.rx += d.wx * dt;
        d.ry += d.wy * dt;
        d.rz += d.wz * dt;
        const floor = d.size * 0.42;
        if (d.y <= floor) {
          d.y = floor;
          if (d.vy < -1.4) {
            d.vy = -d.vy * 0.34;
            d.vx *= 0.58;
            d.vz *= 0.58;
            d.wx *= 0.5;
            d.wy *= 0.5;
            d.wz *= 0.5;
          } else {
            d.vy = 0;
            d.vx = 0;
            d.vz = 0;
            d.rest = true;
          }
        }
        d.mesh.position.set(d.x, d.y, d.z);
        d.mesh.rotation.set(d.rx, d.ry, d.rz);
      }
      const outK = k > 0.8 ? clamp(1 - (k - 0.8) / 0.2, 0, 1) : 1;
      d.mesh.scale.setScalar(Math.max(0.001, d.size * outK));
    }

    for (const l of this.boomLights) {
      if (!l.active) continue;
      l.t += dt;
      const k = clamp(l.t / l.dur, 0, 1);
      const hk = k < 0.1 ? k / 0.1 : Math.pow(1 - (k - 0.1) / 0.9, 2.3);
      l.light.intensity = l.peak * hk;
      if (k >= 1) {
        l.active = false;
        l.light.intensity = 0;
      }
    }

    for (const r of this.boomRings) {
      if (!r.active) continue;
      r.t += dt;
      if (r.t < 0) continue;
      const k = clamp(r.t / r.dur, 0, 1);
      r.mesh.visible = true;
      const eased = 1 - Math.pow(1 - k, 2.4);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * eased);
      r.mesh.material.opacity = r.alpha * Math.pow(1 - k, 1.8);
      if (k >= 1) {
        r.active = false;
        r.mesh.visible = false;
        r.mesh.material.opacity = 0;
      }
    }
  }

  update(dt) {
    // Частицы
    const mesh = this.mesh;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (p.life <= 0) {
        _matrix.makeScale(0, 0, 0);
        mesh.setMatrixAt(i, _matrix);
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        _matrix.makeScale(0, 0, 0);
        mesh.setMatrixAt(i, _matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.bounce && p.y < 0.05) {
        p.y = 0.05;
        p.vy = Math.abs(p.vy) * 0.32;
        p.vx *= 0.62;
        p.vz *= 0.62;
        if (p.vy < 0.4) p.vy = 0;
      }

      const k = clamp(p.life / p.maxLife, 0, 1);
      const appear = Math.min(1, (1 - k) * 12 + 0.25);
      const s = p.size * (0.35 + 0.65 * k) * appear;
      p.rx += p.spin * dt;
      p.ry += p.spin * 0.63 * dt;
      _euler.set(p.rx, p.ry, p.rx * 0.4);
      _quat.setFromEuler(_euler);
      _position.set(p.x, p.y, p.z);
      _scale.set(s, s, s);
      _matrix.compose(_position, _quat, _scale);
      mesh.setMatrixAt(i, _matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (this.colorDirty && mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
      this.colorDirty = false;
    }

    this._updateBoom(dt);

    // Кольца
    for (const r of this.rings) {
      if (!r.active) continue;
      r.t += dt;
      const k = clamp(r.t / r.dur, 0, 1);
      const eased = 1 - Math.pow(1 - k, 3);
      r.mesh.scale.setScalar(0.2 + r.maxScale * eased);
      r.mesh.material.opacity = (1 - k) * 0.55;
      if (k >= 1) {
        r.active = false;
        r.mesh.visible = false;
      }
    }
  }
}
