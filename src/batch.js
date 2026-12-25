import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Сборка статичных мешей в один (п.17). Сцена собиралась из сотен мелких
// коробок и сфер, и каждый меш стоил отдельного draw call в основном проходе
// и в теневом. Здесь геометрии, которые не двигаются друг относительно друга,
// склеиваются по материалам в один меш. Оригиналы убираются из сцены.

const _invRoot = new THREE.Matrix4();
const _rel = new THREE.Matrix4();

/** Привести геометрию к общему виду: без индекса, только position/normal/uv(/color). */
function prepare(mesh, matrix, color) {
  const src = mesh.geometry;
  if (!src || !src.getAttribute || !src.getAttribute('position')) return null;
  let g;
  try {
    g = src.index ? src.toNonIndexed() : src.clone();
  } catch {
    return null;
  }
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
  }
  if (matrix) g.applyMatrix4(matrix);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const count = g.getAttribute('position').count;
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (color) {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = color.r;
      arr[i * 3 + 1] = color.g;
      arr[i * 3 + 2] = color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  g.clearGroups();
  g.morphAttributes = {};
  return g;
}

/**
 * Склеить список мешей в один на каждый материал (и флаги теней).
 * Геометрия переносится в систему координат root.
 * rebind: Map<старый материал, { material, color }> — материалы с цветом
 * сливаются в один материал с вершинными цветами (color = null — без цвета).
 */
function mergeList(root, list, rebind) {
  const buckets = new Map();
  for (const mesh of list) {
    if (!mesh || !mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh) continue;
    if (!mesh.parent || Array.isArray(mesh.material) || !mesh.material) continue;
    let mat = mesh.material;
    let color = null;
    if (rebind && rebind.has(mat)) {
      const r = rebind.get(mat);
      mat = r.material;
      color = r.color || null;
    }
    const key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}|${mesh.frustumCulled ? 1 : 0}`;
    let b = buckets.get(key);
    if (!b) {
      b = { mat, castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow, renderOrder: mesh.renderOrder, frustumCulled: mesh.frustumCulled, list: [], anyColor: false };
      buckets.set(key, b);
    }
    if (color) b.anyColor = true;
    b.list.push({ mesh, color });
  }
  root.updateWorldMatrix(true, true);
  _invRoot.copy(root.matrixWorld).invert();
  let merged = 0;
  let removed = 0;
  for (const b of buckets.values()) {
    if (b.list.length < 2 && !b.anyColor) continue;
    const geos = [];
    let ok = true;
    for (const e of b.list) {
      const rel = _rel.multiplyMatrices(_invRoot, e.mesh.matrixWorld);
      const g = prepare(e.mesh, rel, e.color);
      if (!g) {
        ok = false;
        break;
      }
      geos.push(g);
    }
    if (!ok || !geos.length) continue;
    let geo = null;
    try {
      geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    } catch {
      geo = null;
    }
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    mesh.renderOrder = b.renderOrder;
    mesh.frustumCulled = b.frustumCulled;
    for (const e of b.list) {
      if (e.mesh.parent) {
        e.mesh.parent.remove(e.mesh);
        removed++;
      }
    }
    root.add(mesh);
    merged++;
  }
  return { merged, removed };
}

/** Склеить прямых детей-меши одной жёсткой группы (то, что двигается вместе). */
export function mergeRigid(group, { skip = [], rebind = null } = {}) {
  const skipSet = new Set(skip);
  group.updateWorldMatrix(true, true);
  const list = [];
  for (const c of group.children) {
    if ((c.isMesh || c.isInstancedMesh) && !skipSet.has(c)) list.push(c);
  }
  return mergeList(group, list, rebind);
}

/** Склеить все статичные меши поддерева в root; skip — объекты, которые двигаются или мигают. */
export function batchStatic(root, { skip = [] } = {}) {
  const skipSet = new Set(skip);
  root.updateWorldMatrix(true, true);
  const list = [];
  const visit = (o) => {
    if (skipSet.has(o)) return;
    if (o.isMesh) {
      if (o.children.length === 0) list.push(o);
      return;
    }
    for (const c of o.children) visit(c);
  };
  for (const c of root.children) visit(c);
  return mergeList(root, list, null);
}
