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
  }

  reset() {
    for (const p of this.particles) p.life = 0;
    for (const r of this.rings) {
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
