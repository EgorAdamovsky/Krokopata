import * as THREE from 'three';
import { rand } from './config.js';

const TAU = Math.PI * 2;
const FLY_GEO = new THREE.SphereGeometry(0.022, 4, 3);
const FLY_MAT = new THREE.MeshBasicMaterial({ color: 0x1d1410, toneMapped: false });

const matBase = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.96, flatShading: true });
const matDark = new THREE.MeshStandardMaterial({ color: 0x4a2e17, roughness: 0.98, flatShading: true });
const matLight = new THREE.MeshStandardMaterial({ color: 0x82562c, roughness: 0.95, flatShading: true });
const matSand = new THREE.MeshStandardMaterial({ color: 0xc99a5a, roughness: 1, flatShading: true });

/** Кучка, оставленная крокодилом. Поддевается лопатой (ЛКМ), пока целишься в неё. */
export class PoopPile {
  constructor(scene, x, z) {
    this.scene = scene;
    this.x = x;
    this.z = z;
    this.alive = true;
    this.dropT = 0;
    this.dropDur = 0.35;
    this.phase = rand(0, TAU);

    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);
    const yaw = rand(0, TAU);
    this.group.rotation.y = yaw;

    // Песчаный холмик, из которого торчит кучка
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.32, 7, 4, 0, TAU, 0, Math.PI / 2), matSand);
    mound.scale.set(1.15, 0.28, 1.0);
    mound.receiveShadow = true;
    this.group.add(mound);

    const defs = [
      { g: new THREE.IcosahedronGeometry(0.17, 0), m: matBase, p: [0, 0.12, 0], s: [1.1, 0.8, 1.0], r: [0.2, 0.4, 0.1] },
      { g: new THREE.IcosahedronGeometry(0.125, 0), m: matDark, p: [-0.13, 0.11, 0.09], s: [1.0, 0.8, 0.9], r: [0.5, 0.2, 0.4] },
      { g: new THREE.IcosahedronGeometry(0.12, 0), m: matLight, p: [0.12, 0.1, 0.1], s: [1.0, 0.78, 0.95], r: [0.1, 0.7, 0.2] },
      { g: new THREE.IcosahedronGeometry(0.1, 0), m: matBase, p: [0.02, 0.26, 0.0], s: [1.0, 0.85, 0.95], r: [0.4, 0.1, 0.6] },
      { g: new THREE.IcosahedronGeometry(0.075, 0), m: matLight, p: [-0.03, 0.36, 0.01], s: [0.95, 0.9, 0.9], r: [0.2, 0.5, 0.1] },
      { g: new THREE.IcosahedronGeometry(0.055, 0), m: matBase, p: [0.04, 0.44, 0.0], s: [0.9, 0.95, 0.9], r: [0.6, 0.3, 0.2] },
    ];
    for (const d of defs) {
      const m = new THREE.Mesh(d.g, d.m);
      m.position.set(d.p[0], d.p[1], d.p[2]);
      m.scale.set(d.s[0], d.s[1], d.s[2]);
      m.rotation.set(d.r[0], d.r[1], d.r[2]);
      m.castShadow = true;
      this.group.add(m);
    }

    // Зелёные мушки-вонючки кружат над кучкой
    this.flies = [];
    for (let i = 0; i < 3; i++) {
      const fly = new THREE.Mesh(FLY_GEO, FLY_MAT);
      this.group.add(fly);
      this.flies.push({ mesh: fly, r: rand(0.16, 0.32), h: rand(0.55, 0.85), speed: rand(2.6, 4.2) * (Math.random() < 0.5 ? 1 : -1), phase: rand(0, TAU) });
    }

    this.group.scale.setScalar(0.01);
    this.rotBase = yaw;
    scene.add(this.group);
  }

  update(dt, time) {
    if (!this.alive) return;
    if (this.dropT < 1) {
      this.dropT = Math.min(1, this.dropT + dt / this.dropDur);
      const k = this.dropT;
      const pop = 1 + 0.18 * Math.sin(k * Math.PI);
      const s = k < 0.7 ? (k / 0.7) * 1.12 : (1.12 - ((k - 0.7) / 0.3) * 0.12);
      this.group.scale.set(s * pop, s, s * pop);
    }
    for (const f of this.flies) {
      const a = time * f.speed + f.phase;
      f.mesh.position.set(Math.cos(a) * f.r, f.h + Math.sin(time * 5.2 + f.phase) * 0.1, Math.sin(a) * f.r * 0.8);
    }
  }

  /** Поддели лопатой: кучка исчезает. */
  take() {
    if (!this.alive) return false;
    this.alive = false;
    this.scene.remove(this.group);
    return true;
  }

  dispose() {
    if (this.alive) this.scene.remove(this.group);
    this.alive = false;
  }
}
