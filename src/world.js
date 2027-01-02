import * as THREE from 'three';
import { ARENA, rand } from './config.js';
import { mergeRigid, batchStatic } from './batch.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEXTS } from './texts.js';

const POOL = ARENA.pool;
const FENCE_R = ARENA.fenceRadius;
const TAU = Math.PI * 2;

function polar(angle, radius) {
  return { x: Math.sin(angle) * radius, z: Math.cos(angle) * radius };
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function makeSandTexture(renderer) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#e2b06b';
  ctx.fillRect(0, 0, 512, 512);

  // Мягкие пятна
  for (let i = 0; i < 26; i++) {
    const x = rand(0, 512);
    const y = rand(0, 512);
    const r = rand(40, 130);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const warm = Math.random() < 0.5 ? '164, 104, 52' : '255, 228, 170';
    g.addColorStop(0, `rgba(${warm}, 0.11)`);
    g.addColorStop(1, `rgba(${warm}, 0)`);
    ctx.fillStyle = g;
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        ctx.restore();
      }
    }
  }

  // Песчинки
  for (let i = 0; i < 8500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = rand(0.8, 2.6);
    const dark = Math.random() < 0.58;
    ctx.fillStyle = dark ? `rgba(112, 70, 32, ${rand(0.06, 0.24)})` : `rgba(255, 238, 196, ${rand(0.08, 0.3)})`;
    ctx.fillRect(x, y, s, s);
  }

  // Волнистые следы граблей
  for (let row = 0; row < 10; row++) {
    const baseY = 26 + row * 51;
    const amp = rand(4, 9);
    const phase = rand(0, TAU);
    const freq = rand(0.022, 0.036);
    ctx.strokeStyle = `rgba(128, 80, 38, ${rand(0.08, 0.16)})`;
    ctx.lineWidth = rand(2, 4.5);
    ctx.lineCap = 'round';
    for (const shift of [-512, 0, 512]) {
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 16) {
        const y = baseY + shift + Math.sin(x * freq + phase + row) * amp + Math.sin(x * freq * 2.3 + phase) * 2;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // Камешки и мелкие ракушки
  for (let i = 0; i < 190; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const rx = rand(1.2, 3.6);
    const ry = rx * rand(0.55, 0.9);
    const rot = rand(0, TAU);
    const light = Math.random() < 0.4;
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        ctx.save();
        ctx.translate(x + ox, y + oy);
        ctx.rotate(rot);
        ctx.fillStyle = light ? `rgba(255, 232, 190, ${rand(0.25, 0.5)})` : `rgba(92, 58, 32, ${rand(0.25, 0.5)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(40, 24, 12, 0.25)';
        ctx.beginPath();
        ctx.ellipse(rx * 0.15, ry * 0.45, rx * 0.9, ry * 0.45, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const texture = new THREE.CanvasTexture(c);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 6);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function makeDotTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.3, 'rgba(255, 255, 255, 0.75)');
  g.addColorStop(0.65, 'rgba(255, 255, 255, 0.18)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeHaloTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255, 248, 220, 1)');
  g.addColorStop(0.1, 'rgba(255, 232, 172, 0.8)');
  g.addColorStop(0.24, 'rgba(255, 200, 122, 0.48)');
  g.addColorStop(0.48, 'rgba(255, 152, 94, 0.17)');
  g.addColorStop(0.75, 'rgba(255, 130, 90, 0.05)');
  g.addColorStop(1, 'rgba(255, 130, 80, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // Лучи
  ctx.save();
  ctx.translate(128, 128);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    ctx.rotate(TAU / 12 + rand(-0.08, 0.08));
    const ray = ctx.createLinearGradient(0, 0, 124, 0);
    ray.addColorStop(0, 'rgba(255, 220, 160, 0.14)');
    ray.addColorStop(1, 'rgba(255, 160, 100, 0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(28, -rand(2, 5));
    ctx.lineTo(124, 0);
    ctx.lineTo(28, rand(2, 5));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeSignTexture({ width = 1024, height = 320, bg = '#5c3a23', fg = '#ffe9bf', border = '#2e1a10', planks = true, lines = [] }) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  if (planks) {
    const rows = Math.max(2, Math.round(height / 86));
    const rowH = height / rows;
    for (let i = 0; i < rows; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(0,0,0,0.08)' : 'rgba(255,225,180,0.045)';
      ctx.fillRect(0, i * rowH, width, rowH);
      ctx.fillStyle = 'rgba(25, 12, 6, 0.28)';
      ctx.fillRect(0, i * rowH, width, 4);
    }
    // Древесные волокна
    for (let i = 0; i < 46; i++) {
      const y = rand(0, height);
      ctx.strokeStyle = `rgba(30, 14, 6, ${rand(0.05, 0.14)})`;
      ctx.lineWidth = rand(1, 2.4);
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= width; x += 48) {
        ctx.lineTo(x, y + Math.sin(x * 0.012 + i) * 4);
      }
      ctx.stroke();
    }
  } else {
    // Трещинки и пятна на «бумажном» щите
    for (let i = 0; i < 14; i++) {
      ctx.strokeStyle = `rgba(90, 55, 30, ${rand(0.05, 0.12)})`;
      ctx.lineWidth = rand(1, 2);
      ctx.beginPath();
      let x = rand(0, width);
      let y = rand(0, height);
      ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += rand(-26, 26);
        y += rand(-18, 18);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // Рамка
  ctx.strokeStyle = border;
  ctx.lineWidth = Math.round(height * 0.075);
  ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, width - ctx.lineWidth, height - ctx.lineWidth);
  ctx.strokeStyle = 'rgba(255, 228, 178, 0.22)';
  ctx.lineWidth = 3;
  ctx.strokeRect(height * 0.065, height * 0.065, width - height * 0.13, height - height * 0.13);

  // Гвозди
  for (const [nx, ny] of [
    [height * 0.075, height * 0.075],
    [width - height * 0.075, height * 0.075],
    [height * 0.075, height - height * 0.075],
    [width - height * 0.075, height - height * 0.075],
  ]) {
    ctx.fillStyle = 'rgba(25, 12, 7, 0.6)';
    ctx.beginPath();
    ctx.arc(nx + 2, ny + 2, 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(190, 160, 120, 0.75)';
    ctx.beginPath();
    ctx.arc(nx, ny, 5, 0, TAU);
    ctx.fill();
  }

  // Текст подгоняется под ширину щита, иначе длинная строка обрезается по краям канваса
  const maxTextWidth = width - Math.max(70, height * 0.2);
  for (const line of lines) {
    const family = line.family || '"Russo One", "Arial Black", sans-serif';
    const weight = line.weight || 900;
    let size = line.size;
    ctx.font = `${weight} ${size}px ${family}`;
    while (size > 14 && ctx.measureText(line.text).width > maxTextWidth) {
      size -= 2;
      ctx.font = `${weight} ${size}px ${family}`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (line.shadow !== false) {
      ctx.fillStyle = 'rgba(20, 9, 5, 0.42)';
      ctx.fillText(line.text, width / 2 + 3, line.y + 5);
    }
    ctx.fillStyle = line.color || fg;
    ctx.fillText(line.text, width / 2, line.y);
  }

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function createSign({ angle, radius, y, width, height, texture, postHeight = 5.6 }) {
  const group = new THREE.Group();
  const p = polar(angle, radius);
  group.position.set(p.x, y, p.z);
  group.rotation.y = angle + Math.PI;

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x4a2c19, roughness: 0.92, flatShading: true });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, height + 0.26, 0.16), frameMat);
  frame.position.z = -0.02;
  frame.castShadow = true;
  group.add(frame);

  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.82, metalness: 0 }),
  );
  face.position.z = 0.075;
  group.add(face);

  // Стойки идут от земли до верха щита
  const postTop = height / 2 + 0.22;
  const postH = y + postTop;
  const postGeo = new THREE.BoxGeometry(0.22, postH, 0.22);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, frameMat);
    post.position.set(side * (width / 2 - 0.55), (-y + postTop) / 2, -0.14);
    post.castShadow = true;
    group.add(post);
  }
  return group;
}

// Угол между направлениями в пределах (-PI, PI], нужен для расчистки кустов у новых вывесок
function angleDelta(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function angleNear(a, center, half) {
  return Math.abs(angleDelta(a, center)) < half;
}

function finishTexture(c) {
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function paintBoardFrame(ctx, width, height, bg, border, trim = 'rgba(255,228,178,0.22)') {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 18; i++) {
    const y = rand(0, height);
    ctx.strokeStyle = `rgba(40, 22, 10, ${rand(0.04, 0.1)})`;
    ctx.lineWidth = rand(1, 2.4);
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= width; x += 56) ctx.lineTo(x, y + Math.sin(x * 0.013 + i * 1.7) * 3);
    ctx.stroke();
  }
  const lw = Math.max(8, Math.round(height * 0.05));
  ctx.strokeStyle = border;
  ctx.lineWidth = lw;
  ctx.strokeRect(lw / 2, lw / 2, width - lw, height - lw);
  const inset = Math.max(16, height * 0.085);
  ctx.strokeStyle = trim;
  ctx.lineWidth = 3;
  ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  for (const [nx, ny] of [
    [inset, inset],
    [width - inset, inset],
    [inset, height - inset],
    [width - inset, height - inset],
  ]) {
    ctx.fillStyle = 'rgba(25, 12, 7, 0.55)';
    ctx.beginPath();
    ctx.arc(nx + 2, ny + 2, 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(206, 174, 130, 0.8)';
    ctx.beginPath();
    ctx.arc(nx, ny, 5, 0, TAU);
    ctx.fill();
  }
}

function drawFittedText(ctx, text, x, y, maxWidth, size, color, opts = {}) {
  const weight = opts.weight || 900;
  const family = opts.family || '"Russo One", "Arial Black", sans-serif';
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > 12 && ctx.measureText(text).width > maxWidth) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  ctx.textAlign = opts.align || 'center';
  ctx.textBaseline = 'middle';
  if (opts.shadow !== false) {
    ctx.fillStyle = 'rgba(20, 9, 5, 0.35)';
    ctx.fillText(text, x + 2, y + 3);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

// Силуэт крокодила в профиль для информационного щита
function drawCrocSilhouette(ctx, x, y, s, color, eyeColor) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = color;
  // Хвост
  ctx.beginPath();
  ctx.moveTo(-38, -6);
  ctx.quadraticCurveTo(-110, -18, -182, -2);
  ctx.quadraticCurveTo(-112, 8, -42, 19);
  ctx.closePath();
  ctx.fill();
  // Туловище
  ctx.beginPath();
  ctx.ellipse(0, 0, 78, 30, 0, 0, TAU);
  ctx.fill();
  // Шея
  ctx.beginPath();
  ctx.ellipse(68, -8, 34, 22, -0.08, 0, TAU);
  ctx.fill();
  // Верхняя челюсть
  ctx.beginPath();
  ctx.moveTo(82, -26);
  ctx.quadraticCurveTo(140, -23, 178, -8);
  ctx.quadraticCurveTo(187, -2, 176, 4);
  ctx.quadraticCurveTo(130, 8, 86, 10);
  ctx.closePath();
  ctx.fill();
  // Приоткрытая нижняя челюсть
  ctx.beginPath();
  ctx.moveTo(92, 12);
  ctx.quadraticCurveTo(134, 12, 158, 10);
  ctx.lineTo(90, 24);
  ctx.closePath();
  ctx.fill();
  // Лапы с пальцами
  for (const [lx, lw] of [[-46, 20], [34, 22]]) {
    roundedRect(ctx, lx - lw / 2, 18, lw, 28, 6);
    ctx.fill();
    roundedRect(ctx, lx - 17, 43, 34, 10, 4);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(lx - 13, 51);
    ctx.lineTo(lx - 10, 59);
    ctx.lineTo(lx - 5, 51);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(lx + 1, 51);
    ctx.lineTo(lx + 4, 59);
    ctx.lineTo(lx + 9, 51);
    ctx.closePath();
    ctx.fill();
  }
  // Гребень на спине
  for (let i = 0; i < 7; i++) {
    const sx = -64 + i * 17;
    const sy = -20 - Math.sin((i / 6) * Math.PI) * 7;
    ctx.beginPath();
    ctx.moveTo(sx - 6, sy + 8);
    ctx.lineTo(sx, sy - 8);
    ctx.lineTo(sx + 7, sy + 9);
    ctx.closePath();
    ctx.fill();
  }
  // Глаз
  ctx.fillStyle = eyeColor;
  ctx.beginPath();
  ctx.arc(98, -14, 3.8, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function makeArrowBoardTexture({ text, bg, fg, dir = 1 }) {
  const W = 768;
  const H = 136;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(0, (i * H) / 5, W, H / 5);
  }
  ctx.strokeStyle = 'rgba(30, 16, 10, 0.8)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, W - 10, H - 10);

  // Наконечник стрелки рисуем сами, чтобы не зависеть от шрифтовых значков
  const ax = dir < 0 ? 26 : W - 26;
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(ax, H / 2);
  ctx.lineTo(ax - dir * 76, 28);
  ctx.lineTo(ax - dir * 76, 108);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 16, 10, 0.55)';
  ctx.lineWidth = 5;
  ctx.stroke();

  const region = W - 150;
  const tx = dir < 0 ? 104 + region / 2 : 46 + region / 2;
  drawFittedText(ctx, text, tx, H / 2 + 3, region - 26, 62, fg);

  const bx = dir < 0 ? W - 36 : 36;
  for (const by of [28, H - 28]) {
    ctx.fillStyle = 'rgba(25, 12, 7, 0.55)';
    ctx.beginPath();
    ctx.arc(bx + 2, by + 2, 6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(214, 184, 140, 0.85)';
    ctx.beginPath();
    ctx.arc(bx, by, 5, 0, TAU);
    ctx.fill();
  }
  return finishTexture(c);
}

function makeFenceSignTexture({ title, sub, bg = '#f4e6c8', titleColor = '#a33122', borderColor = '#3b2417', bandColor = '#a33122' }) {
  const W = 1024;
  const H = 350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  paintBoardFrame(ctx, W, H, bg, borderColor, 'rgba(255, 235, 200, 0.35)');
  ctx.fillStyle = bandColor;
  ctx.fillRect(36, 36, W - 72, 26);
  ctx.fillRect(36, H - 62, W - 72, 26);
  drawFittedText(ctx, title, W / 2, 142, W - 150, 92, titleColor);
  drawFittedText(ctx, sub, W / 2, 246, W - 160, 42, '#3d2818', {
    family: '"Rubik", sans-serif',
    weight: 800,
    shadow: false,
  });
  return finishTexture(c);
}

function makeInfoBoardTexture() {
  const W = 920;
  const H = 700;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const bg = '#f0debc';
  paintBoardFrame(ctx, W, H, bg, '#4b2d1b', 'rgba(255, 240, 205, 0.45)');

  // Шапка щита
  ctx.fillStyle = '#2f6a50';
  ctx.fillRect(38, 38, W - 76, 104);
  ctx.strokeStyle = '#f2b544';
  ctx.lineWidth = 5;
  ctx.strokeRect(38, 38, W - 76, 104);
  drawFittedText(ctx, TEXTS.world.info.title, W / 2, 92, W - 140, 58, '#ffe9bf');

  // Светлое поле с силуэтом
  ctx.fillStyle = '#e2cda3';
  roundedRect(ctx, 64, 162, W - 128, 250, 22);
  ctx.fill();
  ctx.strokeStyle = '#b79a6f';
  ctx.lineWidth = 3;
  ctx.stroke();
  drawCrocSilhouette(ctx, W / 2 + 6, 282, 1.62, '#3f2a1b', '#e2cda3');
  // Пунктирная линия «воды» под крокодилом
  ctx.strokeStyle = 'rgba(47, 106, 80, 0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let x = 120; x <= W - 120; x += 12) {
    const y = 388 + Math.sin(x * 0.06) * 4;
    if (x === 120) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  drawFittedText(ctx, TEXTS.world.info.line1, W / 2, 458, W - 140, 54, '#8a321d');
  drawFittedText(ctx, TEXTS.world.info.line2, W / 2, 520, W - 150, 40, '#3d2818', { shadow: false });
  drawFittedText(ctx, TEXTS.world.info.line3, W / 2, 578, W - 130, 36, '#3d2818', { shadow: false });
  drawFittedText(ctx, TEXTS.world.info.line4, W / 2, 634, W - 150, 29, '#7c5336', {
    family: '"Rubik", sans-serif',
    weight: 800,
    shadow: false,
  });
  return finishTexture(c);
}

function makeArchTexture() {
  const W = 1536;
  const H = 384;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  paintBoardFrame(ctx, W, H, '#1f5642', '#e8b04a', 'rgba(255, 220, 140, 0.55)');

  drawFittedText(ctx, TEXTS.world.arch.kicker, W / 2, 92, W - 300, 86, '#ffe9bf');
  drawFittedText(ctx, TEXTS.world.arch.name, W / 2, 216, W - 380, 152, '#ffd166');
  drawFittedText(ctx, TEXTS.world.arch.sub, W / 2, 332, W - 220, 34, '#fff0d2', {
    family: '"Rubik", sans-serif',
    weight: 800,
    shadow: false,
  });

  // Маленькие лапы-отпечатки по бокам от названия, с запасом от кавычек
  ctx.fillStyle = 'rgba(255, 209, 102, 0.75)';
  for (const side of [-1, 1]) {
    const px = W / 2 + side * 652;
    for (const [dx, dy, r] of [[0, 22, 16], [-23, -6, 10], [23, -6, 10], [-10, -25, 9], [10, -25, 9]]) {
      ctx.beginPath();
      ctx.arc(px + dx, 208 + dy, r, 0, TAU);
      ctx.fill();
    }
  }
  return finishTexture(c);
}

function makeTicketSignTexture() {
  const W = 960;
  const H = 270;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  paintBoardFrame(ctx, W, H, '#a83628', '#2c170d', 'rgba(255, 220, 150, 0.5)');
  drawFittedText(ctx, TEXTS.world.ticket.title, W / 2, 104, W - 220, 122, '#ffd166');
  drawFittedText(ctx, TEXTS.world.ticket.sub, W / 2, 204, W - 150, 40, '#fff0d2', {
    family: '"Rubik", sans-serif',
    weight: 800,
    shadow: false,
  });
  return finishTexture(c);
}

function createSignpost(angle, radius) {
  const group = new THREE.Group();
  const p = polar(angle, radius);
  group.position.set(p.x, 0, p.z);
  group.rotation.y = angle + Math.PI;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4f2f1b, roughness: 0.92, flatShading: true });
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.25, 0.22), woodMat);
  post.position.y = 2.125;
  post.castShadow = true;
  group.add(post);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.36, 4), woodMat);
  cap.position.y = 4.43;
  cap.rotation.y = Math.PI / 4;
  cap.castShadow = true;
  group.add(cap);

  const boards = [
    { text: TEXTS.world.signpost.pool, dir: -1, y: 3.75, bg: '#2f6f73', fg: '#fff0cf' },
    { text: TEXTS.world.signpost.ticket, dir: 1, y: 3.2, bg: '#d9a03a', fg: '#3a2412' },
    { text: TEXTS.world.signpost.exit, dir: 1, y: 2.65, bg: '#b54c38', fg: '#fff0cf' },
  ];
  const bw = 2.6;
  const bh = 0.5;
  for (const b of boards) {
    const tex = makeArrowBoardTexture({ text: b.text, bg: b.bg, fg: b.fg, dir: b.dir });
    const board = new THREE.Group();
    board.position.set(b.dir * (bw / 2 - 0.08), b.y, 0.03);
    board.rotation.z = b.dir * 0.025;
    const box = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.06), woodMat);
    box.castShadow = true;
    board.add(box);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.04, bh - 0.04), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    face.position.z = 0.034;
    board.add(face);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.04, bh - 0.04), face.material);
    back.position.z = -0.034;
    back.rotation.y = Math.PI;
    board.add(back);
    group.add(board);
  }
  return group;
}

function createFenceSign({ angle, y = 1.98, width = 2.7, height = 0.92, texture }) {
  const group = new THREE.Group();
  // Плакат висит на кронштейнах перед жердями, чтобы столбы и жерди не резали текст
  const p = polar(angle, FENCE_R - 0.38);
  group.position.set(p.x, y, p.z);
  group.rotation.y = angle + Math.PI;

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3d2314, roughness: 0.9, flatShading: true });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, height + 0.16, 0.1), frameMat);
  frame.castShadow = true;
  group.add(frame);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 }));
  face.position.z = 0.056;
  group.add(face);
  // Кронштейны уходят за забор к жердям
  const armGeo = new THREE.BoxGeometry(0.12, 0.12, 0.34);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const arm = new THREE.Mesh(armGeo, frameMat);
      arm.position.set(sx * (width / 2 - 0.45), sy * (height / 2 - 0.14), -0.2);
      group.add(arm);
    }
  }
  return group;
}

function createTicketBooth() {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x7d4b2c, roughness: 0.92, flatShading: true });
  const wallDark = new THREE.MeshStandardMaterial({ color: 0x5a3320, roughness: 0.94, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xa83628, roughness: 0.86, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b2316, roughness: 0.9, flatShading: true });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x2f6f73, roughness: 0.8, flatShading: true });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffd991, emissive: 0xffa63e, emissiveIntensity: 1.05, roughness: 0.5, flatShading: true });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4e6c8, roughness: 0.85, flatShading: true });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xb9483b, roughness: 0.85, flatShading: true });

  // Основание и будка
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.22, 2.5), trimMat);
  plinth.position.y = 0.11;
  g.add(plinth);
  const walls = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.5, 2.2), wallMat);
  walls.position.y = 1.47;
  walls.castShadow = true;
  walls.receiveShadow = true;
  g.add(walls);
  for (let i = 0; i < 3; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(3.03, 0.08, 0.07), wallDark);
    plank.position.set(0, 0.62 + i * 0.6, 1.11);
    g.add(plank);
  }

  // Крыша
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.16, 2.75), roofMat);
  roof.position.y = 2.8;
  roof.castShadow = true;
  g.add(roof);
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.14, 0.12), trimMat);
  parapet.position.set(0, 2.92, 1.3);
  g.add(parapet);

  // Дверь слева
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.85, 0.07), doorMat);
  door.position.set(-0.95, 1.17, 1.13);
  g.add(door);
  const doorWindow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.05), glowMat);
  doorWindow.position.set(-0.95, 1.72, 1.18);
  g.add(doorWindow);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.35, metalness: 0.5 }));
  knob.position.set(-0.7, 1.08, 1.2);
  g.add(knob);

  // Окно кассы
  const windowPane = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.85, 0.06), glowMat);
  windowPane.position.set(0.52, 1.62, 1.13);
  g.add(windowPane);
  for (const [w, h, x, y] of [
    [1.55, 0.1, 0.52, 2.1],
    [1.55, 0.1, 0.52, 1.14],
    [0.1, 1.1, -0.26, 1.62],
    [0.1, 1.1, 1.3, 1.62],
  ]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.09), trimMat);
    bar.position.set(x, y, 1.14);
    g.add(bar);
  }
  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.36), creamMat);
  counter.position.set(0.52, 1.08, 1.32);
  counter.castShadow = true;
  g.add(counter);
  // Колокольчик и стопка билетов на стойке
  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.3, metalness: 0.6 }));
  bell.position.set(0.08, 1.19, 1.34);
  g.add(bell);
  const tickets = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.18), creamMat);
  tickets.position.set(0.95, 1.15, 1.34);
  tickets.rotation.y = 0.3;
  g.add(tickets);

  // Полосатый навес из чередующихся панелей
  const panelCount = 7;
  const panelW = 3.04 / panelCount;
  for (let i = 0; i < panelCount; i++) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(panelW, 0.05, 0.95), i % 2 ? redMat : creamMat);
    panel.position.set(-1.52 + panelW * (i + 0.5), 2.24, 1.52);
    panel.rotation.x = 0.4;
    panel.castShadow = true;
    g.add(panel);
  }

  // Вывеска на крыше
  const signTex = makeTicketSignTexture();
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.8, 0.1), trimMat);
  signFrame.position.set(0, 3.3, 1.08);
  signFrame.castShadow = true;
  g.add(signFrame);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.62, 0.7), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.8 }));
  sign.position.set(0, 3.3, 1.135);
  g.add(sign);
  // Опоры вывески
  for (const sx of [-1.05, 1.05]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.1), trimMat);
    leg.position.set(sx, 2.98, 1.13);
    g.add(leg);
  }

  const light = new THREE.PointLight(0xffb45c, 8, 9, 2);
  light.position.set(0.4, 1.9, 2.0);
  g.add(light);
  g.userData.glowMats = [glowMat];
  g.userData.light = light;
  return g;
}

function createArch() {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9a7b5c, roughness: 0.93, flatShading: true });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x745c47, roughness: 0.95, flatShading: true });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x3d2416, roughness: 0.9, flatShading: true });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.4, metalness: 0.55, flatShading: true });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffa63e, emissiveIntensity: 1.1, roughness: 0.4, flatShading: true });

  const pillarX = 3.25;
  for (const side of [-1, 1]) {
    const x = side * pillarX;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.5, 1.15), stoneDark);
    base.position.set(x, 0.25, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.84, 3.75, 0.84), stoneMat);
    shaft.position.set(x, 2.37, 0);
    shaft.castShadow = true;
    g.add(shaft);
    for (const yy of [0.95, 2.4, 3.85]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.14, 0.94), stoneDark);
      band.position.set(x, yy, 0);
      g.add(band);
    }
    const capital = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.3, 1.12), stoneDark);
    capital.position.set(x, 4.38, 0);
    capital.castShadow = true;
    g.add(capital);

    // Фонарь на столбе
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.22, 6), brassMat);
    lampBase.position.set(x, 4.65, 0);
    g.add(lampBase);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), lampMat);
    lamp.position.set(x, 4.95, 0);
    g.add(lamp);
    const lampCap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.26, 6), brassMat);
    lampCap.position.set(x, 5.3, 0);
    g.add(lampCap);
  }

  // Перекладины и щит
  const beamTop = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.28, 0.5), woodMat);
  beamTop.position.set(0, 5.72, 0);
  beamTop.castShadow = true;
  g.add(beamTop);

  const plaqueFrame = new THREE.Mesh(new THREE.BoxGeometry(5.9, 1.52, 0.22), woodMat);
  plaqueFrame.position.set(0, 4.95, 0);
  plaqueFrame.castShadow = true;
  g.add(plaqueFrame);
  const archTex = makeArchTexture();
  const faceMat = new THREE.MeshStandardMaterial({ map: archTex, roughness: 0.78 });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(5.66, 1.34), faceMat);
  face.position.set(0, 4.95, 0.118);
  g.add(face);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(5.66, 1.34), faceMat);
  back.position.set(0, 4.95, -0.118);
  back.rotation.y = Math.PI;
  g.add(back);

  const light = new THREE.PointLight(0xffb45c, 12, 13, 2);
  light.position.set(0, 4.7, 1.1);
  g.add(light);
  g.userData.glowMats = [lampMat];
  g.userData.light = light;
  return g;
}

function createFlowerBed(x, z, count = 7) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9a8878, roughness: 0.95, flatShading: true });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x4f3524, roughness: 1, flatShading: true });
  const border = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.085, 5, 12), stoneMat);
  border.rotation.x = Math.PI / 2;
  border.position.y = 0.01;
  g.add(border);
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.7, 12), soilMat);
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = -0.02;
  g.add(soil);

  const stemGeo = new THREE.CylinderGeometry(0.018, 0.026, 1, 5);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3f7a44, roughness: 0.9, flatShading: true });
  const leafGeo = new THREE.SphereGeometry(1, 5, 4);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4a8a4c, roughness: 0.9, flatShading: true });
  const headGeo = new THREE.SphereGeometry(0.12, 6, 4);
  const coreGeo = new THREE.SphereGeometry(0.05, 5, 4);
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.7, flatShading: true });
  const colors = [0xff6b5e, 0xffb347, 0xff8fb3, 0xf4e6c8, 0xb78cff, 0xff7a45];
  const mats = colors.map((col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.8, flatShading: true }));
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + rand(-0.35, 0.35);
    const r = i === 0 ? 0 : rand(0.24, 0.52);
    const fx = Math.sin(a) * r;
    const fz = Math.cos(a) * r;
    const h = rand(0.34, 0.62);
    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.scale.y = h;
    stem.position.set(fx, h / 2 - 0.02, fz);
    stem.rotation.z = rand(-0.12, 0.12);
    g.add(stem);
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.scale.set(0.11, 0.025, 0.055);
    leaf.position.set(fx + 0.08, h * 0.45, fz);
    leaf.rotation.z = -0.5;
    g.add(leaf);
    const head = new THREE.Mesh(headGeo, mats[i % mats.length]);
    head.scale.set(1, 0.55, 1);
    head.position.set(fx + stem.rotation.z * -h * 0.5, h + 0.02, fz);
    g.add(head);
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.set(head.position.x, h + 0.085, fz);
    g.add(core);
  }
  return g;
}

function createBunting(scene, { fromPost, toPost, postCount = 46, ropeMat, flagGeo, flagMats }) {
  const step = TAU / postCount;
  const dir = toPost > fromPost ? 1 : -1;
  const spans = Math.abs(toPost - fromPost);
  const topY = 2.66;
  const sag = 0.16;
  const R = FENCE_R - 0.02;
  const ropeGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 4);
  const up = new THREE.Vector3(0, 1, 0);
  let flagIndex = 0;

  const ropePoint = (a, t) => {
    const p = polar(a, R);
    return new THREE.Vector3(p.x, topY - sag * Math.sin(Math.PI * t), p.z);
  };

  for (let s = 0; s < spans; s++) {
    const a0 = (fromPost + dir * s) * step;
    const a1 = (fromPost + dir * (s + 1)) * step;
    // Веревка провисает между соседними столбами
    const segs = 4;
    let prev = ropePoint(a0, 0);
    for (let k = 1; k <= segs; k++) {
      const t = k / segs;
      const next = ropePoint(a0 + (a1 - a0) * t, t);
      const v = next.clone().sub(prev);
      const rope = new THREE.Mesh(ropeGeo, ropeMat);
      rope.position.copy(prev).addScaledVector(v, 0.5);
      rope.scale.y = v.length();
      rope.quaternion.setFromUnitVectors(up, v.clone().normalize());
      scene.add(rope);
      prev = next;
    }
    // Два флажка на пролет
    for (const t of [0.33, 0.67]) {
      const a = a0 + (a1 - a0) * t;
      const pt = ropePoint(a, t);
      const flag = new THREE.Mesh(flagGeo, flagMats[flagIndex % flagMats.length]);
      flagIndex++;
      flag.position.copy(pt);
      flag.rotation.y = a;
      flag.rotation.z = rand(-0.08, 0.08);
      scene.add(flag);
    }
  }
  return flagIndex;
}

function createFrondGeometry(length) {
  const segs = 5;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const halfW = Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) * 0.4 + 0.03;
    const z = t * length;
    const y = 0.24 * Math.sin(t * Math.PI * 0.9) - t * t * length * 0.46;
    pos.push(-halfW, y, z, halfW, y, z);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function createPalm({ x, z, height, lean, phase }) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.z = -lean;
  group.rotation.x = rand(-0.04, 0.04);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7b5233, roughness: 0.95, flatShading: true });
  const trunkMat2 = new THREE.MeshStandardMaterial({ color: 0x684329, roughness: 0.95, flatShading: true });
  const leafMats = [
    new THREE.MeshStandardMaterial({ color: 0x2f7a4c, roughness: 0.86, flatShading: true, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x3f9155, roughness: 0.86, flatShading: true, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x286a46, roughness: 0.86, flatShading: true, side: THREE.DoubleSide }),
  ];

  const segCount = 4;
  const segH = height / segCount;
  let xOff = 0;
  for (let i = 0; i < segCount; i++) {
    xOff += lean * (i * 0.16);
    const rBottom = 0.36 - i * 0.045;
    const rTop = 0.33 - i * 0.05;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, segH * 1.06, 6, 1), i % 2 ? trunkMat2 : trunkMat);
    seg.position.set(xOff, segH * (i + 0.5), 0);
    seg.castShadow = true;
    group.add(seg);
  }

  const top = new THREE.Group();
  top.position.set(xOff, height, 0);
  group.add(top);

  const frondGeo = createFrondGeometry(rand(2.8, 3.7));
  const frondCount = 8;
  for (let i = 0; i < frondCount; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = (i / frondCount) * TAU + rand(-0.22, 0.22);
    holder.rotation.z = rand(-0.2, 0.2);
    holder.rotation.x = rand(-0.12, 0.14);
    const leaf = new THREE.Mesh(frondGeo, leafMats[i % leafMats.length]);
    leaf.scale.set(rand(0.88, 1.1), 1, rand(0.86, 1.1));
    leaf.castShadow = true;
    holder.add(leaf);
    top.add(holder);
  }

  const coconutMat = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9, flatShading: true });
  for (let i = 0; i < 3; i++) {
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.17, 6, 5), coconutMat);
    nut.position.set(Math.cos(i * 2.1) * 0.24, -0.2 - i * 0.04, Math.sin(i * 2.1) * 0.24);
    top.add(nut);
  }

  return { group, top, phase };
}

function createRoundTree({ x, z, height = 5, phase = 0, color = 0 }) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 0.95, flatShading: true });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.36, height * 0.55, 6), trunkMat);
  trunk.position.y = height * 0.27;
  g.add(trunk);
  const top = new THREE.Group();
  top.position.y = height * 0.5;
  g.add(top);
  const canopyGeo = new THREE.IcosahedronGeometry(1, 1);
  const palette = [0x24533e, 0x2c6146, 0x1f4a3a, 0x356b4a, 0x295842];
  const mat = new THREE.MeshStandardMaterial({ color: palette[color % palette.length], roughness: 0.95, flatShading: true });
  const blobs = [
    [0, 1.0, 0, 1.35],
    [0.95, 0.5, 0.25, 0.95],
    [-0.9, 0.6, -0.2, 1.0],
    [0.15, 0.4, 0.95, 0.85],
    [-0.3, 1.75, -0.3, 0.85],
  ];
  for (const b of blobs) {
    const m = new THREE.Mesh(canopyGeo, mat);
    m.position.set(b[0] * height * 0.36, b[1] * height * 0.55, b[2] * height * 0.36);
    m.scale.setScalar(b[3] * height * 0.34);
    m.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    top.add(m);
  }
  return { group: g, top, phase };
}

// Детерминированный генератор для гор: силуэт не меняется между загрузками
function ridgeRandom(seed) {
  let a = (Math.floor(seed * 100003) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createRidge({
  radius, minH, maxH, color, night = color,
  seed = 0, baseY = -3, segs = 260, levels = 8,
  peaks = 9, pull = 0.34, snow = 0, snowLine = 0, minorH = true,
}) {
  const rng = ridgeRandom(seed + 1.7);
  // Вершины: у каждой свой угол, высота, ширина и крутизна вогнутых склонов
  const tops = [];
  for (let i = 0; i < peaks; i++) {
    tops.push({
      a: ((i + rng() * 0.86) / peaks) * TAU,
      h: 0.42 + rng() * 0.58,
      w: (TAU / peaks) * (0.52 + rng() * 0.55),
      p: 1.25 + rng() * 0.55,
    });
  }
  // Дополнительные мелкие вершины между основными: гряда выглядит изрезанной, а не гребёнкой
  for (let i = 0; i < peaks * 2; i++) {
    tops.push({
      a: ((i + 0.15 + rng() * 0.7) / (peaks * 2)) * TAU,
      h: minorH ? 0.24 + rng() * 0.36 : 0,
      w: (TAU / peaks) * (0.2 + rng() * 0.34),
      p: 1.1 + rng() * 0.5,
      minor: true,
    });
  }
  const prof = (a) => {
    let t = 0;
    for (const pk of tops) {
      if (pk.minor && pk.h <= 0) continue;
      let d = Math.abs(a - pk.a);
      if (d > Math.PI) d = TAU - d;
      if (d < pk.w) {
        const k = 1 - d / pk.w;
        const v = pk.h * Math.pow(k, pk.p);
        if (v > t) t = v;
      }
    }
    // Мелкие складки на склонах
    t *= 1 + 0.055 * Math.sin(a * 19 + seed * 7.3) + 0.035 * Math.sin(a * 31 + seed * 3.1);
    // Волнистая подошва, чтобы между пиками не было дыр до горизонта
    const foot = 0.16 + 0.07 * Math.sin(a * 2 + seed) + 0.04 * Math.sin(a * 5 + seed * 2.2);
    t = Math.max(t, foot);
    return minH + (maxH - minH) * Math.min(1, t);
  };

  const cols = levels + 1;
  const pos = new Float32Array((segs + 1) * cols * 3);
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * TAU;
    const H = prof(a);
    const sa = Math.sin(a), ca = Math.cos(a);
    for (let j = 0; j < cols; j++) {
      const v = j / levels;
      const y = baseY + (H - baseY) * v;
      // Вершины чуть завалены к центру: у склонов появляется объём и светотень
      const r = radius - (H - baseY) * pull * Math.pow(v, 1.6);
      const o = (i * cols + j) * 3;
      pos[o] = sa * r;
      pos[o + 1] = y;
      pos[o + 2] = ca * r;
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < levels; j++) {
      const a0 = i * cols + j;
      const a1 = a0 + cols;
      idx.push(a0, a1, a0 + 1, a0 + 1, a1, a1 + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    fog: true,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uBase: { value: new THREE.Color(color) },
        uSnowDay: { value: new THREE.Color(0xffe0c4) },
        uSnowNight: { value: new THREE.Color(0x9db4e0) },
        uLightDir: { value: new THREE.Vector3(-0.48, 0.27, -0.83).normalize() },
        uSnow: { value: snow },
        uSnowLine: { value: snowLine },
        uNight: { value: 0 },
        uOver: { value: 0 },
        uSeed: { value: seed },
        uBaseY: { value: baseY },
        uMaxH: { value: maxH },
      },
    ]),
    vertexShader: /* glsl */ `
      uniform float uBaseY;
      uniform float uMaxH;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vAngle;
      varying float vHeight;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vAngle = atan(position.x, position.z);
        vHeight = clamp((position.y - uBaseY) / max(0.001, uMaxH - uBaseY), 0.0, 1.0);
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBase;
      uniform vec3 uSnowDay;
      uniform vec3 uSnowNight;
      uniform vec3 uLightDir;
      uniform float uSnow;
      uniform float uSnowLine;
      uniform float uNight;
      uniform float uOver;
      uniform float uSeed;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vAngle;
      varying float vHeight;
      #include <fog_pars_fragment>
      void main() {
        vec3 N = normalize(vNormalW);
        vec3 toCam = normalize(cameraPosition - vWorldPos);
        if (dot(N, toCam) < 0.0) N = -N;
        vec3 L = normalize(uLightDir);
        float lit = dot(N, L);

        // Свет на склоне к солнцу, прохладная тень на обратном; мелкая фактура породы
        float grain = sin(vAngle * 37.0 + uSeed * 3.0) * sin(vWorldPos.y * 1.7 + vAngle * 9.0);
        float shade = clamp(0.80 + 0.36 * lit, 0.5, 1.14) * (0.96 + 0.07 * grain);
        vec3 col = uBase * shade;

        // Дымка у подножия: низ растворяется в цвете тумана
        #ifdef USE_FOG
          float haze = (1.0 - smoothstep(0.0, 0.45, vHeight)) * 0.62;
          col = mix(col, fogColor, haze);
        #endif

        // Снежные шапки с неровной границей
        float wobble = sin(vAngle * 11.0 + uSeed) * 1.5 + sin(vAngle * 27.0 + uSeed * 2.3) * 0.8;
        float snowK = uSnow * smoothstep(uSnowLine, uSnowLine + 6.5, vWorldPos.y + wobble);
        vec3 snowCol = mix(uSnowDay, uSnowNight, uNight);
        snowCol = mix(snowCol, vec3(dot(snowCol, vec3(0.333))) * vec3(0.94, 0.97, 1.0), uOver * 0.7);
        snowCol *= 0.84 + 0.28 * clamp(lit * 0.5 + 0.5, 0.0, 1.0);
        col = mix(col, snowCol, snowK);

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  mat.userData.dayColor = color;
  mat.userData.nightColor = night;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, mat };
}

function createGrass(scene) {
  // Кустик травы из нескольких треугольных листьев
  const pos = [];
  const bladeCount = 7;
  for (let i = 0; i < bladeCount; i++) {
    const a = (i / bladeCount) * TAU + rand(-0.3, 0.3);
    const r = rand(0.02, 0.16);
    const ox = Math.cos(a) * r;
    const oz = Math.sin(a) * r;
    const lean = rand(0.12, 0.34);
    const yaw = a + Math.PI / 2 + rand(-0.5, 0.5);
    const px = Math.cos(yaw) * 0.045;
    const pz = Math.sin(yaw) * 0.045;
    const h = rand(0.32, 0.62);
    const tipX = ox + Math.cos(a) * lean;
    const tipZ = oz + Math.sin(a) * lean;
    pos.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, tipX, h, tipZ);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide, flatShading: true });
  const count = 560;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  const green = new THREE.Color(0x5d8a45);
  const dry = new THREE.Color(0xa39055);
  for (let i = 0; i < count; i++) {
    const inside = i % 6 === 0;
    let p = { x: 0, z: 0 };
    for (let tries = 0; tries < 12; tries++) {
      const a = rand(0, TAU);
      const R = inside ? rand(18.9, 20.2) : rand(21.2, 32);
      p = polar(a, R);
      if (inside) break;
      // На площади перед аркой (эллипс вокруг 1.8; 25.3) травы нет, там плитка
      const ex = (p.x - 1.8) / 6.7;
      const ez = (p.z - 25.3) / 3.8;
      if (ex * ex + ez * ez > 1) break;
    }
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(0, rand(0, TAU), 0);
    const s = rand(0.7, 1.55);
    dummy.scale.set(s, s * (inside ? 0.8 : 1), s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    c.copy(green).lerp(dry, rand(0, inside ? 0.7 : 0.55));
    c.multiplyScalar(rand(0.8, 1.12));
    mesh.setColorAt(i, c);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

function createWater() {
  const size = (POOL.r + 0.12) * 2;
  const geo = new THREE.PlaneGeometry(size, size, 40, 40);
  const uniforms = {
    uTime: { value: 0 },
    // Небо и свет: вода меняет цвет вместе с погодой (день, закат, ночь, пасмурность)
    uNight: { value: 0 },
    uDay: { value: 0 },
    uOver: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.48, 0.27, -0.83).normalize() },
    // Палитра погоды (день/ночь/шторм/туман) — шейдер смешивает её по uDay/uNight/uOver
    uDeep: { value: new THREE.Color(0x0f5a70) },
    uShallow: { value: new THREE.Color(0x38bdb4) },
    uFoam: { value: new THREE.Color(0xfff3da) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      // Спокойные волны: три пологих направления, без резких гребней
      float waveH(vec2 p) {
        return sin(p.x * 1.15 + p.y * 0.35 + uTime * 1.05) * 0.028
             + sin(p.y * 1.55 - p.x * 0.45 - uTime * 0.85) * 0.022
             + sin((p.x + p.y) * 2.35 + uTime * 1.45) * 0.009;
      }
      void main() {
        vUv = uv;
        vec3 p = position;
        float h = waveH(p.xy);
        // Производные по локальным осям: наклон поверхности для нормали
        float e = 0.08;
        float hx = (waveH(p.xy + vec2(e, 0.0)) - h) / e;
        float hy = (waveH(p.xy + vec2(0.0, e)) - h) / e;
        p.z += h;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        // Плоскость повёрнута на -90° вокруг X: локальный z смотрит вверх, локальный y — в -мировой z
        vNormalW = normalize(vec3(-hx, 1.0, hy));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNight;
      uniform float uDay;
      uniform float uOver;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vec2 q = vUv - 0.5;
        float r = length(q) * 2.0;
        if (r > 0.997) discard;
        // Палитра меняется с погодой: закат тёплый и тёмный, полдень яркий бирюзовый, ночь приглушённая
        vec3 deepC = mix(vec3(0.05, 0.105, 0.19), vec3(0.012, 0.22, 0.35), uDay);
        vec3 shalC = mix(vec3(0.21, 0.25, 0.28), vec3(0.16, 0.52, 0.55), uDay);
        deepC = mix(deepC, vec3(0.012, 0.024, 0.055), uNight);
        shalC = mix(shalC, vec3(0.03, 0.06, 0.11), uNight);
        deepC = mix(deepC, vec3(0.09, 0.12, 0.14), uOver * 0.75);
        shalC = mix(shalC, vec3(0.15, 0.19, 0.2), uOver * 0.75);
        vec3 col = mix(shalC, deepC, smoothstep(0.08, 0.92, r));
        // Нормаль: волны из вершин плюс мелкая рябь
        vec3 N = normalize(vNormalW);
        vec2 wp = vWorldPos.xz;
        N.x += 0.075 * sin(wp.x * 3.4 + wp.y * 1.1 + uTime * 1.9) + 0.04 * sin(wp.x * 6.3 - wp.y * 2.2 - uTime * 2.3);
        N.z += 0.075 * cos(wp.y * 3.0 - wp.x * 0.9 - uTime * 1.6) + 0.04 * cos(wp.y * 5.7 + wp.x * 2.4 + uTime * 2.1);
        N = normalize(N);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        // Френель: у скользящего взгляда вода отражает небо
        float fres = pow(1.0 - ndv, 4.0);
        vec3 skyRef = mix(vec3(0.6, 0.36, 0.44), vec3(0.32, 0.58, 0.92), uDay);
        skyRef = mix(skyRef, vec3(0.03, 0.05, 0.12), uNight);
        skyRef = mix(skyRef, vec3(0.55, 0.58, 0.62), uOver);
        col = mix(col, skyRef, fres * mix(0.5, 0.68, uDay));
        // Тёплый отсвет заката на воде
        float warm = (1.0 - uDay) * (1.0 - uNight);
        col += vec3(1.0, 0.5, 0.32) * warm * 0.07 * (0.35 + fres);
        // Солнечная (и лунная) дорожка: широкий блик и острые искры на ряби
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);
        float ndh = max(dot(N, H), 0.0);
        float spec = pow(ndh, 140.0) * 1.6 + pow(ndh, 18.0) * 0.22;
        float sunK = (1.0 - uNight) * (1.0 - 0.82 * uOver);
        col += vec3(1.0, 0.86, 0.64) * spec * sunK;
        col += vec3(0.6, 0.72, 1.0) * spec * uNight;
        // Мягкие пятна-блики, бегущие по воде: без грубых полос
        float sp1 = sin(wp.x * 2.1 + wp.y * 0.7 + uTime * 0.9 + sin(wp.y * 1.6 - uTime * 0.6) * 1.8);
        float sp2 = sin(wp.y * 2.7 - wp.x * 0.5 - uTime * 1.05 + sin(wp.x * 1.4 + uTime * 0.7) * 1.7);
        float sparkle = smoothstep(0.72, 0.98, sp1 * sp2);
        col += vec3(1.0, 0.95, 0.85) * sparkle * 0.09 * sunK * smoothstep(0.12, 0.55, r);
        col += vec3(0.55, 0.68, 1.0) * sparkle * 0.045 * uNight * smoothstep(0.12, 0.55, r);
        // Пенная кайма у берега: мягкие языки, а не ровное кольцо
        float ang = atan(q.y, q.x);
        float foamEdge = 0.922 + sin(ang * 7.0 + uTime * 0.65) * 0.009 + sin(ang * 13.0 - uTime * 0.45) * 0.005;
        float foamNoise = 0.5 + 0.5 * sin(wp.x * 6.5 + uTime * 1.1 + sin(wp.y * 4.2 - uTime * 0.8) * 1.6);
        float foam = smoothstep(foamEdge, foamEdge + 0.04, r) * (0.5 + 0.5 * foamNoise);
        vec3 foamC = mix(vec3(0.96, 0.93, 0.85), vec3(0.28, 0.34, 0.48), uNight * 0.85);
        col = mix(col, foamC, foam * 0.72);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(POOL.x, 0.065, POOL.z);
  mesh.renderOrder = 2;
  return { mesh, uniforms };
}
function createSky(sunDir) {
  const geo = new THREE.SphereGeometry(180, 32, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uNight: { value: 0 },
      // Полдень (голубое небо) и пасмурность (серое небо без яркого солнца)
      uDay: { value: 0 },
      uOver: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uNight;
      uniform float uDay;
      uniform float uOver;
      uniform float uTime;
      varying vec3 vDir;
      float hash13(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash12(i);
        float b = hash12(i + vec2(1.0, 0.0));
        float c = hash12(i + vec2(0.0, 1.0));
        float d = hash12(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm4(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = p * 2.03 + vec2(13.7, 7.1);
          a *= 0.5;
        }
        return v;
      }
      // Шум, замкнутый по горизонтали: ячейки по x идут по кругу с целой длиной периода,
      // поэтому облака на небе сходятся без шва на стыке азимута
      float vnoiseP(vec2 p, float period) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float x0 = mod(i.x, period);
        float x1 = mod(i.x + 1.0, period);
        float a = hash12(vec2(x0, i.y));
        float b = hash12(vec2(x1, i.y));
        float c = hash12(vec2(x0, i.y + 1.0));
        float d = hash12(vec2(x1, i.y + 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm4P(vec2 p, float period) {
        float v = 0.0;
        float a = 0.5;
        float per = period;
        for (int i = 0; i < 4; i++) {
          v += a * vnoiseP(p, per);
          p = p * 2.0 + vec2(14.0, 7.0);
          per *= 2.0;
          a *= 0.5;
        }
        return v;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 sunD = normalize(uSunDir);
        float sd = max(dot(d, sunD), 0.0);
        float az = dot(normalize(vec3(d.x, 0.001, d.z)), normalize(vec3(sunD.x, 0.001, sunD.z))) * 0.5 + 0.5;

        // День: глубокий индиго сверху, кораллово-золотой горизонт, тёплый сектор у солнца
        vec3 zenD = vec3(0.065, 0.10, 0.31);
        vec3 midD = vec3(0.43, 0.21, 0.44);
        vec3 horCool = vec3(0.66, 0.30, 0.44);
        vec3 horWarm = vec3(1.0, 0.64, 0.34);
        vec3 horD = mix(horCool, horWarm, smoothstep(0.1, 0.92, az));
        vec3 col = mix(horD, midD, smoothstep(0.0, 0.2, h));
        col = mix(col, zenD, smoothstep(0.1, 0.7, h));

        // Ночь: почти чёрный зенит, синева у горизонта
        vec3 colN = mix(vec3(0.045, 0.065, 0.17), vec3(0.016, 0.028, 0.09), smoothstep(0.0, 0.2, h));
        colN = mix(colN, vec3(0.006, 0.012, 0.045), smoothstep(0.1, 0.7, h));
        col = mix(col, colN, uNight);

        // Полдень: голубое небо с белой дымкой у горизонта
        vec3 horDay = mix(vec3(0.58, 0.78, 0.95), vec3(0.84, 0.92, 0.98), az);
        vec3 colDay = mix(horDay, vec3(0.28, 0.55, 0.9), smoothstep(0.0, 0.22, h));
        colDay = mix(colDay, vec3(0.08, 0.32, 0.74), smoothstep(0.12, 0.72, h));
        col = mix(col, colDay, uDay * (1.0 - uNight));

        // Солнце днём (в пасмурность и дождь почти скрыто тучами)
        float sunK = (1.0 - uNight) * (1.0 - 0.82 * uOver);
        col += vec3(1.0, 0.42, 0.16) * pow(sd, 5.0) * 0.36 * sunK * (1.0 - 0.55 * uDay);
        col += vec3(1.0, 0.72, 0.38) * pow(sd, 32.0) * 0.36 * sunK * (1.0 - 0.7 * uDay);
        col += vec3(1.0, 0.9, 0.66) * pow(sd, 260.0) * 0.95 * sunK;
        col += vec3(1.0, 0.97, 0.9) * pow(sd, 70.0) * 0.3 * uDay * sunK;
        // Луна ночью
        col += vec3(0.4, 0.55, 0.95) * pow(sd, 14.0) * 0.22 * uNight;
        col += vec3(0.78, 0.86, 1.0) * pow(sd, 160.0) * 0.6 * uNight;

        // Звёзды: редкие точки на сетке направлений + слабая звёздная дымка
        if (uNight > 0.01 && h > 0.015) {
          vec3 g = floor(d * 210.0);
          float rnd = hash13(g);
          float star = smoothstep(0.9945, 1.0, rnd);
          vec3 g2 = floor(d * 130.0);
          float rnd2 = hash13(g2 + 17.0);
          float star2 = smoothstep(0.9965, 1.0, rnd2);
          float tw = 0.7 + 0.3 * sin(uTime * 2.4 + rnd * 80.0);
          float mask = smoothstep(0.015, 0.22, h);
          col += vec3(0.82, 0.88, 1.0) * star * tw * 1.25 * uNight * mask;
          col += vec3(1.0, 0.92, 0.8) * star2 * tw * 1.5 * uNight * mask;
          float band = smoothstep(0.45, 0.75, fbm4(d.xz * 3.0 + d.y * 2.0)) * 0.035;
          col += vec3(0.5, 0.6, 0.9) * band * uNight * mask;
        }

        // Верхняя дымка: мягкие горизонтальные полосы высоких облаков.
        // Считаем по азимуту и высоте, чтобы у горизонта не растягивалось в диагональные мазки.
        if (h > 0.004) {
          float phi = atan(d.x, d.z);
          float t = uTime * 0.004;
          // 10 ячеек на полный оборот по азимуту — целое число, чтобы слой облаков замыкался без шва
          float CELLS = 10.0;
          vec2 cp = vec2(phi * (CELLS / 6.28318530718) + t, h * 4.6 + t * 0.35);
          float n = fbm4P(cp, CELLS);
          float n2 = fbm4P(cp * 2.0 + vec2(5.0, 5.0), CELLS * 2.0);
          float cover = smoothstep(mix(0.56, 0.3, uOver), mix(0.86, 0.7, uOver), n + n2 * 0.12);
          float fade = smoothstep(0.004, 0.1, h) * (1.0 - smoothstep(0.32, 0.78, h) * 0.92);
          float cmask = cover * fade;
          vec3 clD = mix(vec3(0.52, 0.32, 0.46), vec3(1.0, 0.68, 0.42), smoothstep(0.1, 0.9, az) * 0.85 + pow(sd, 4.0) * 0.45);
          clD = mix(clD, vec3(1.0, 0.82, 0.64), smoothstep(0.58, 0.86, n) * (0.2 + 0.45 * pow(sd, 3.0)));
          vec3 clN = mix(vec3(0.035, 0.05, 0.11), vec3(0.14, 0.18, 0.32), smoothstep(0.5, 0.82, n));
          vec3 cl = mix(clD, clN, uNight);
          cl = mix(cl, vec3(0.9, 0.94, 0.98), uDay * (1.0 - uNight) * 0.7);
          cl = mix(cl, vec3(0.44, 0.47, 0.52), uOver * 0.9);
          col = mix(col, cl, cmask * mix(0.36, 0.26, uNight));

          // Пасмурное, дождливое или туманное небо: ровный серый тон без яркого солнца
          vec3 colO = mix(vec3(0.5, 0.53, 0.58), vec3(0.24, 0.27, 0.34), smoothstep(0.0, 0.55, h));
          col = mix(col, colO, uOver * 0.86);
        }

        // Дымка у горизонта и тёмная земля ниже него
        vec3 hazeCol = mix(vec3(1.0, 0.68, 0.44), vec3(0.82, 0.9, 0.96), uDay);
        hazeCol = mix(hazeCol, vec3(0.56, 0.58, 0.62), uOver);
        col = mix(col, mix(hazeCol, vec3(0.06, 0.085, 0.19), uNight), smoothstep(0.075, 0.0, h) * 0.55);
        vec3 groundCol = mix(vec3(0.33, 0.22, 0.2), vec3(0.24, 0.28, 0.3), uOver);
        groundCol = mix(groundCol, vec3(0.3, 0.38, 0.3), uDay * (1.0 - uOver));
        col = mix(col, mix(groundCol, vec3(0.012, 0.016, 0.04), uNight), smoothstep(0.0, -0.08, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

function createShack() {
  const g = new THREE.Group();

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a5735, roughness: 0.92, flatShading: true });
  const wallDark = new THREE.MeshStandardMaterial({ color: 0x6f4428, roughness: 0.94, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xb9483b, roughness: 0.86, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x4a2c1a, roughness: 0.9, flatShading: true });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x34627a, roughness: 0.8, flatShading: true });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffd991, emissive: 0xffa63e, emissiveIntensity: 1.05, roughness: 0.5, flatShading: true });

  const walls = new THREE.Mesh(new THREE.BoxGeometry(5, 3.1, 4), wallMat);
  walls.position.set(0, 1.55, 0);
  walls.castShadow = true;
  walls.receiveShadow = true;
  g.add(walls);

  // Горизонтальные доски на фасаде
  for (let i = 0; i < 4; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(5.02, 0.09, 0.08), wallDark);
    plank.position.set(0, 0.62 + i * 0.72, 2.02);
    g.add(plank);
  }

  // Крыша
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.2, 4.9), roofMat);
    slab.position.set(side * 1.28, 3.74, 0);
    slab.rotation.z = -side * 0.6;
    slab.castShadow = true;
    g.add(slab);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 5.0), trimMat);
  ridge.position.set(0, 4.58, 0);
  g.add(ridge);

  // Фронтоны
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-2.5, 3.08);
  gableShape.lineTo(2.5, 3.08);
  gableShape.lineTo(0, 4.52);
  gableShape.closePath();
  const gableGeo = new THREE.ShapeGeometry(gableShape);
  const gableFront = new THREE.Mesh(gableGeo, wallMat);
  gableFront.position.z = 2.005;
  g.add(gableFront);
  const gableBack = new THREE.Mesh(gableGeo, wallMat);
  gableBack.position.z = -2.005;
  gableBack.rotation.y = Math.PI;
  g.add(gableBack);

  // Дверь
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.35, 0.12), doorMat);
  door.position.set(-1.25, 1.18, 2.04);
  g.add(door);
  const doorWindow = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.42, 0.06), glowMat);
  doorWindow.position.set(-1.25, 1.9, 2.11);
  g.add(doorWindow);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.35, metalness: 0.5 }));
  knob.position.set(-0.72, 1.1, 2.12);
  g.add(knob);
  for (const [w, h, x, y] of [
    [1.66, 0.14, -1.25, 2.42],
    [0.14, 2.5, -2.0, 1.25],
    [0.14, 2.5, -0.5, 1.25],
  ]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), trimMat);
    frame.position.set(x, y, 2.03);
    g.add(frame);
  }

  // Окно
  const windowPane = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.0, 0.12), glowMat);
  windowPane.position.set(1.05, 1.78, 2.04);
  g.add(windowPane);
  for (const [w, h, x, y] of [
    [1.85, 0.13, 1.05, 2.35],
    [1.85, 0.13, 1.05, 1.21],
    [0.13, 1.24, 0.2, 1.78],
    [0.13, 1.24, 1.9, 1.78],
    [0.08, 1.08, 1.05, 1.78],
    [1.63, 0.08, 1.05, 1.78],
  ]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.15), trimMat);
    bar.position.set(x, y, 2.04);
    g.add(bar);
  }

  // Навес над окном
  const awning = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.09, 1.1), new THREE.MeshStandardMaterial({ color: 0xeab445, roughness: 0.85, flatShading: true }));
  awning.position.set(1.05, 2.6, 2.45);
  awning.rotation.x = 0.34;
  awning.castShadow = true;
  g.add(awning);

  // Крыльцо
  const step = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.25, 0.95), wallDark);
  step.position.set(-1.1, 0.125, 2.42);
  step.receiveShadow = true;
  g.add(step);

  // Табличка «ИНВЕНТАРЬ»
  const signTex = makeSignTexture({
    width: 720,
    height: 170,
    bg: '#4d2f1b',
    border: '#2a170d',
    planks: false,
    lines: [
      { text: TEXTS.world.inventory.title, size: 88, y: 78, color: '#ffd166' },
      { text: TEXTS.world.inventory.sub, size: 28, y: 136, color: '#ffe9bf', family: '"Rubik", sans-serif', weight: 800 },
    ],
  });
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.68, 0.08), trimMat);
  signFrame.position.set(-1.15, 2.83, 2.07);
  g.add(signFrame);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.48, 0.58), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.8 }));
  sign.position.set(-1.15, 2.83, 2.115);
  g.add(sign);

  // Приставленная лопата
  const fakeShovel = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.7, 6), new THREE.MeshStandardMaterial({ color: 0xa9764a, roughness: 0.85, flatShading: true }));
  handle.position.y = 0.85;
  fakeShovel.add(handle);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.03), new THREE.MeshStandardMaterial({ color: 0xaebac4, roughness: 0.4, metalness: 0.55, flatShading: true }));
  blade.position.y = -0.02;
  fakeShovel.add(blade);
  fakeShovel.position.set(2.05, 0.95, 2.3);
  fakeShovel.rotation.z = 0.22;
  fakeShovel.rotation.x = -0.12;
  g.add(fakeShovel);

  // Тёплый свет из окна
  const light = new THREE.PointLight(0xffb45c, 9, 8, 2);
  light.position.set(1.05, 1.9, 2.9);
  g.add(light);
  g.userData.glowMats = [glowMat];
  g.userData.light = light;

  return g;
}

// ============================================================
//  ПЛОЩАДЬ ПЕРЕД АРКОЙ: ПЛИТКА, ОГРАЖДЕНИЕ ОЧЕРЕДИ, ЛАВОЧКА,
//  УРНА, ФОНАРЬ, АФИША И СКАМЕЙКА. Видна в стартовом перелазе.
// ============================================================

function makePlazaTexture() {
  const W = 512;
  const H = 320;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8a7359';
  ctx.fillRect(0, 0, W, H);
  const rows = 8;
  const cols = 6;
  const th = H / rows;
  const tw = W / cols;
  for (let r = 0; r < rows; r++) {
    for (let k = -1; k <= cols; k++) {
      const x = k * tw + (r % 2 ? tw / 2 : 0);
      const y = r * th;
      const tone = 194 + Math.round(rand(-18, 14));
      ctx.fillStyle = `rgb(${tone + 18}, ${tone - 2}, ${tone - 34})`;
      roundedRect(ctx, x + 3, y + 3, tw - 6, th - 6, 8);
      ctx.fill();
      if (Math.random() < 0.32) {
        ctx.fillStyle = `rgba(96, 66, 38, ${rand(0.06, 0.16)})`;
        roundedRect(ctx, x + 3, y + 3, tw - 6, th - 6, 8);
        ctx.fill();
      }
    }
  }
  // Песчинки и потёртости, чтобы плитка не выглядела стерильной
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(70, 48, 28, 0.16)' : 'rgba(255, 240, 210, 0.14)';
    const s = rand(1, 3);
    ctx.fillRect(rand(0, W), rand(0, H), s, s);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function makeProgramTexture() {
  return makeSignTexture({
    width: 1120,
    height: 500,
    bg: '#2f4b43',
    border: '#3b2417',
    planks: true,
    lines: [
      { text: TEXTS.world.program.title, size: 86, y: 92, color: '#ffd166' },
      { text: TEXTS.world.program.feed, size: 50, y: 200, color: '#ffeccf', family: '"Rubik", sans-serif', weight: 800 },
      { text: TEXTS.world.program.swim, size: 50, y: 282, color: '#ffeccf', family: '"Rubik", sans-serif', weight: 800 },
      { text: TEXTS.world.program.escape, size: 44, y: 372, color: '#ffb347', family: '"Rubik", sans-serif', weight: 800 },
      { text: TEXTS.world.program.note, size: 34, y: 446, color: '#cfe3d6', family: '"Rubik", sans-serif', weight: 700, shadow: false },
    ],
  });
}

/** Доска объявлений на двух стойках, повёрнутая лицом в заданную сторону (ry, как rotation.y). */
function createStandBoard({ x, z, ry, width, height, y = 2.15, texture }) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x4a2c19, roughness: 0.92, flatShading: true });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.28, height + 0.24, 0.14), frameMat);
  frame.position.y = y;
  frame.castShadow = true;
  g.add(frame);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.82 }));
  face.position.set(0, y, 0.075);
  g.add(face);
  // Крыша-козырёк, чтобы щит читался как уличный стенд
  const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.7, 0.09, 0.5), frameMat);
  roof.position.set(0, y + height / 2 + 0.24, 0.06);
  roof.rotation.x = 0.16;
  roof.castShadow = true;
  g.add(roof);
  const postGeo = new THREE.BoxGeometry(0.18, y + height / 2 + 0.2, 0.18);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, frameMat);
    post.position.set(side * (width / 2 - 0.35), (y + height / 2 + 0.2) / 2, -0.1);
    post.castShadow = true;
    g.add(post);
  }
  return g;
}

function createBench(x, z, ry) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a552e, roughness: 0.9, flatShading: true });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2e2a28, roughness: 0.6, metalness: 0.45, flatShading: true });
  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.07, 0.16), wood);
    slat.position.set(0, 0.5, -0.2 + i * 0.2);
    slat.castShadow = true;
    g.add(slat);
  }
  for (let i = 0; i < 2; i++) {
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.17, 0.06), wood);
    back.position.set(0, 0.84 + i * 0.22, -0.36 - i * 0.045);
    back.castShadow = true;
    g.add(back);
  }
  for (const sx of [-0.8, 0.8]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.52), iron);
    leg.position.set(sx, 0.25, 0.0);
    leg.castShadow = true;
    g.add(leg);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, 0.07), iron);
    brace.position.set(sx, 0.72, -0.44);
    brace.rotation.x = -0.16;
    g.add(brace);
  }
  return g;
}

function createLitterBin(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3d6a62, roughness: 0.8, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x2c2724, roughness: 0.6, metalness: 0.4, flatShading: true });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.82, 10), bodyMat);
  body.position.y = 0.45;
  body.castShadow = true;
  g.add(body);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.045, 5, 12), trimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.86;
  g.add(rim);
  const lid = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.2, 10), trimMat);
  lid.position.y = 0.98;
  g.add(lid);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.1, 10), trimMat);
  foot.position.y = 0.05;
  g.add(foot);
  return g;
}

/** Фонарь на столбе: светится в сумерках и ночью через world.zooGlow / world.zooLights. */
function createLampPost(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const iron = new THREE.MeshStandardMaterial({ color: 0x2b2624, roughness: 0.62, metalness: 0.45, flatShading: true });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffa63e, emissiveIntensity: 1.05, roughness: 0.4, flatShading: true });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.42, 8), iron);
  base.position.y = 0.21;
  base.castShadow = true;
  g.add(base);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 3.7, 7), iron);
  pole.position.y = 2.25;
  pole.castShadow = true;
  g.add(pole);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.16, 8), iron);
  collar.position.y = 4.08;
  g.add(collar);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.42, 8), glowMat);
  glass.position.y = 4.36;
  g.add(glass);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.26, 8), iron);
  cap.position.y = 4.7;
  cap.castShadow = true;
  g.add(cap);
  const light = new THREE.PointLight(0xffb45c, 9, 11, 2);
  light.position.set(0, 4.3, 0);
  g.add(light);
  g.userData.glowMats = [glowMat];
  g.userData.light = light;
  return g;
}

/** Верёвочное ограждение очереди: столбики с провисающими канатами между ними. */
function createRopeLine(points) {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3620, roughness: 0.92, flatShading: true });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.42, metalness: 0.55, flatShading: true });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xb5483a, roughness: 0.9, flatShading: true });
  const postGeo = new THREE.CylinderGeometry(0.075, 0.095, 0.92, 7);
  const capGeo = new THREE.SphereGeometry(0.11, 8, 6);
  for (const [x, z] of points) {
    const post = new THREE.Mesh(postGeo, woodMat);
    post.position.set(x, 0.46, z);
    post.castShadow = true;
    g.add(post);
    const cap = new THREE.Mesh(capGeo, brassMat);
    cap.position.set(x, 0.98, z);
    g.add(cap);
  }
  // Канат между соседними столбиками: три коротких отрезка с провисанием посередине
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const segs = 4;
    for (let s = 0; s < segs; s++) {
      const u0 = s / segs;
      const u1 = (s + 1) / segs;
      const y0 = 0.86 - Math.sin(Math.PI * u0) * 0.2;
      const y1 = 0.86 - Math.sin(Math.PI * u1) * 0.2;
      const p0 = new THREE.Vector3(lerpNum(ax, bx, u0), y0, lerpNum(az, bz, u0));
      const p1 = new THREE.Vector3(lerpNum(ax, bx, u1), y1, lerpNum(az, bz, u1));
      const len = p0.distanceTo(p1);
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, len, 5), ropeMat);
      seg.position.copy(p0).add(p1).multiplyScalar(0.5);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
      g.add(seg);
    }
  }
  return g;
}

function lerpNum(a, b, t) {
  return a + (b - a) * t;
}

export function buildWorld(scene, renderer) {
  const world = {
    torches: [],
    palms: [],
    clouds: [],
    lilyPads: [],
    uniforms: null,
    night: false,
    cloudMats: [],
    mountainMats: [],
    ridges: [],
  };

  const sunDir = new THREE.Vector3(-0.48, 0.27, -0.83).normalize();
  const nightDir = new THREE.Vector3(0.42, 0.5, -0.76).normalize();
  const daySunPos = new THREE.Vector3(-20, 25, 17);

  // Небо, солнце, свет
  scene.background = new THREE.Color(0xf29b62);
  scene.fog = new THREE.Fog(0xf2a06c, 38, 155);

  const sky = createSky(sunDir);
  scene.add(sky);
  world.sky = sky;

  const sunDiscPos = sunDir.clone().multiplyScalar(150);
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(5.6, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff0b8, fog: false, toneMapped: false }),
  );
  sunDisc.position.copy(sunDiscPos);
  scene.add(sunDisc);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeHaloTexture(),
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    }),
  );
  halo.position.copy(sunDir.clone().multiplyScalar(146));
  halo.scale.set(62, 62, 1);
  scene.add(halo);
  world.sunDisc = sunDisc;
  world.halo = halo;

  const hemi = new THREE.HemisphereLight(0xffd6b2, 0x4b3f62, 1.2);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffd0a0, 2.55);
  sun.position.set(-20, 25, 17);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -27;
  sun.shadow.camera.right = 27;
  sun.shadow.camera.top = 27;
  sun.shadow.camera.bottom = -27;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0x7d9cff, 0.55);
  rim.position.set(22, 13, -20);
  scene.add(rim);
  world.hemi = hemi;
  world.sunLight = sun;
  world.rimLight = rim;

  // Земля за вольером
  const outside = new THREE.Mesh(
    new THREE.CircleGeometry(170, 48),
    new THREE.MeshStandardMaterial({ color: 0x2e5c48, roughness: 1 }),
  );
  outside.rotation.x = -Math.PI / 2;
  outside.position.y = -0.08;
  scene.add(outside);
  world.outsideMat = outside.material;

  // Песок вольера
  const sandTex = makeSandTexture(renderer);
  const sandMat = new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1, metalness: 0 });
  const sand = new THREE.Mesh(new THREE.CircleGeometry(FENCE_R + 1.0, 96), sandMat);
  sand.rotation.x = -Math.PI / 2;
  sand.receiveShadow = true;
  scene.add(sand);
  world.sandMat = sandMat;

  const wetSand = new THREE.Mesh(
    new THREE.RingGeometry(POOL.r + 0.3, POOL.r + 2.15, 56),
    new THREE.MeshStandardMaterial({ color: 0x99693e, roughness: 1, transparent: true, opacity: 0.34, depthWrite: false }),
  );
  wetSand.rotation.x = -Math.PI / 2;
  wetSand.position.set(POOL.x, 0.012, POOL.z);
  scene.add(wetSand);

  // Вода и берег
  const water = createWater();
  scene.add(water.mesh);
  world.uniforms = water.uniforms;
  world.water = water.mesh;

  const bank = new THREE.Mesh(
    new THREE.TorusGeometry(POOL.r + 0.4, 0.38, 6, 60),
    new THREE.MeshStandardMaterial({ color: 0x9a7448, roughness: 1, flatShading: true }),
  );
  bank.rotation.x = -Math.PI / 2;
  bank.scale.z = 0.55;
  bank.position.set(POOL.x, 0.075, POOL.z);
  bank.receiveShadow = true;
  scene.add(bank);

  // Камни вокруг бассейна
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMats = [
    new THREE.MeshStandardMaterial({ color: 0x8c7866, roughness: 0.95, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0xaa8866, roughness: 0.95, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x76685e, roughness: 0.95, flatShading: true }),
  ];
  for (let i = 0; i < 22; i++) {
    const angle = (i / 22) * TAU + rand(-0.08, 0.08);
    if (Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) < 0.32) continue; // оставляем подход к воде
    const r = POOL.r + rand(0.7, 1.7);
    const rock = new THREE.Mesh(rockGeo, rockMats[i % rockMats.length]);
    const s = rand(0.22, 0.66);
    rock.position.set(POOL.x + Math.sin(angle) * r, s * 0.32, POOL.z + Math.cos(angle) * r);
    rock.scale.set(s * rand(0.8, 1.3), s * rand(0.6, 0.9), s * rand(0.8, 1.25));
    rock.rotation.set(rand(-0.4, 0.4), rand(0, TAU), rand(-0.3, 0.3));
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
  }

  // Кувшинки
  const padMat = new THREE.MeshStandardMaterial({ color: 0x4c9a58, roughness: 0.85, flatShading: true, side: THREE.DoubleSide });
  const lotusMat = new THREE.MeshStandardMaterial({ color: 0xffa7bd, roughness: 0.7, flatShading: true });
  const padGeo = new THREE.CircleGeometry(0.42, 9, 0.35, 5.6);
  const lotusGeo = new THREE.ConeGeometry(0.11, 0.18, 5);
  for (let i = 0; i < 7; i++) {
    const angle = 2.25 + i * 0.31 + rand(-0.1, 0.1);
    const r = rand(2.4, 4.2);
    const pad = new THREE.Mesh(padGeo, padMat);
    const px = POOL.x + Math.sin(angle) * r;
    const pz = POOL.z + Math.cos(angle) * r;
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = rand(0, TAU);
    pad.position.set(px, 0.11, pz);
    scene.add(pad);
    world.lilyPads.push({ mesh: pad, baseY: 0.11, phase: rand(0, TAU) });
    if (i % 2 === 0) {
      const lotus = new THREE.Mesh(lotusGeo, lotusMat);
      lotus.position.set(px + 0.08, 0.22, pz - 0.05);
      lotus.rotation.z = 0.25;
      scene.add(lotus);
    }
  }

  // Камыши
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5d8e48, roughness: 0.9, flatShading: true });
  const headMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.95, flatShading: true });
  const stemGeo = new THREE.CylinderGeometry(0.022, 0.03, 1, 5);
  const headGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.3, 6);
  const reedClusters = [
    { a: 1.9, n: 7 }, { a: 2.45, n: 9 }, { a: 3.0, n: 10 }, { a: 3.6, n: 9 }, { a: 4.15, n: 7 },
    { a: 0.95, n: 5 }, { a: -0.95, n: 5 }, { a: 5.35, n: 5 },
  ];
  const reedGroup = new THREE.Group();
  for (const cluster of reedClusters) {
    for (let i = 0; i < cluster.n; i++) {
      const r = POOL.r + rand(1.45, 2.4);
      const a = cluster.a + rand(-0.16, 0.16);
      const h = rand(1.25, 2.35);
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.scale.y = h;
      stem.position.set(POOL.x + Math.sin(a) * r, h / 2, POOL.z + Math.cos(a) * r);
      stem.rotation.z = rand(-0.12, 0.12);
      stem.rotation.x = rand(-0.08, 0.08);
      reedGroup.add(stem);
      if (Math.random() < 0.55) {
        const head = new THREE.Mesh(headGeo, headMat);
        head.position.set(stem.position.x + stem.rotation.z * -h * 0.6, h + 0.02, stem.position.z + stem.rotation.x * h * 0.6);
        head.rotation.z = stem.rotation.z;
        reedGroup.add(head);
      }
    }
  }
  scene.add(reedGroup);

  // Забор
  const fenceWood = new THREE.MeshStandardMaterial({ color: 0x74462a, roughness: 0.93, flatShading: true });
  const fenceWoodDark = new THREE.MeshStandardMaterial({ color: 0x5c3620, roughness: 0.95, flatShading: true });
  const postGeo = new THREE.CylinderGeometry(0.16, 0.2, 2.65, 6);
  const capGeo = new THREE.ConeGeometry(0.23, 0.32, 6);
  const postCount = 46;
  for (let i = 0; i < postCount; i++) {
    const a = (i / postCount) * TAU;
    const p = polar(a, FENCE_R + rand(-0.04, 0.04));
    const h = 2.55 + rand(-0.06, 0.1);
    const post = new THREE.Mesh(postGeo, i % 2 ? fenceWood : fenceWoodDark);
    post.position.set(p.x, h / 2, p.z);
    post.rotation.y = rand(0, TAU);
    post.scale.y = h / 2.65;
    post.castShadow = true;
    scene.add(post);
    const cap = new THREE.Mesh(capGeo, fenceWoodDark);
    cap.position.set(p.x, h + 0.12, p.z);
    cap.rotation.y = a;
    scene.add(cap);
  }
  for (const y of [0.92, 1.72]) {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(FENCE_R, 0.085, 6, 128), fenceWoodDark);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = y;
    rail.castShadow = true;
    scene.add(rail);
  }

  // Таблички
  const backSignTex = makeSignTexture({
    width: 1536,
    height: 300,
    bg: '#5a3821',
    border: '#2c180e',
    planks: true,
    lines: [
      { text: TEXTS.world.backSign.title, size: 122, y: 112, color: '#ffd166' },
      { text: TEXTS.world.backSign.sub, size: 40, y: 222, color: '#ffeccf' },
    ],
  });
  // Все щиты стоят вплотную к забору с внутренней стороны, чтобы столбы и жерди не резали надписи
  const SIGN_R = FENCE_R - 0.45;
  scene.add(createSign({ angle: Math.PI, radius: SIGN_R, y: 3.45, width: 9.0, height: 1.76, texture: backSignTex, postHeight: 5.6 }));

  const rulesTex = makeSignTexture({
    width: 760,
    height: 560,
    bg: '#f0debc',
    border: '#5a3520',
    planks: false,
    lines: [
      { text: TEXTS.world.rules.title, size: 64, y: 88, color: '#8a321d' },
      { text: TEXTS.world.rules.r1, size: 35, y: 176, color: '#3d2818', shadow: false },
      { text: TEXTS.world.rules.r2, size: 35, y: 240, color: '#3d2818', shadow: false },
      { text: TEXTS.world.rules.r3, size: 31, y: 304, color: '#3d2818', shadow: false },
      { text: TEXTS.world.rules.r4, size: 32, y: 374, color: '#8a321d', shadow: false },
      { text: TEXTS.world.rules.joke, size: 27, y: 440, color: '#7c5336', shadow: false, family: '"Rubik", sans-serif', weight: 800 },
    ],
  });
  scene.add(createSign({ angle: 1.12, radius: SIGN_R, y: 3.15, width: 4.1, height: 3.02, texture: rulesTex, postHeight: 5.2 }));

  const cautionTex = makeSignTexture({
    width: 960,
    height: 320,
    bg: '#5a3821',
    border: '#2c180e',
    planks: true,
    lines: [
      { text: TEXTS.world.caution.title, size: 76, y: 120, color: '#ffd166' },
      { text: TEXTS.world.caution.sub, size: 35, y: 220, color: '#ffeccf' },
    ],
  });
  scene.add(createSign({ angle: 3.86, radius: SIGN_R, y: 3.05, width: 4.9, height: 1.63, texture: cautionTex, postHeight: 5.2 }));

  // Входная арка, касса, указатель, памятка и плакаты на заборе (п.1)
  const arch = createArch();
  const archP = polar(0, 21.75);
  arch.position.set(archP.x, 0, archP.z);
  arch.rotation.y = Math.PI;
  scene.add(arch);

  const kiosk = createTicketBooth();
  const kioskAngle = -0.48;
  const kioskP = polar(kioskAngle, 24.7);
  kiosk.position.set(kioskP.x, 0, kioskP.z);
  kiosk.rotation.y = kioskAngle + Math.PI;
  scene.add(kiosk);

  const signpost = createSignpost(0.78, 22.4);
  scene.add(signpost);

  // Памятка стоит вплотную к забору с внутренней стороны: столбы и жерди остаются позади щита
  const infoSign = createSign({
    angle: -0.72,
    radius: SIGN_R,
    y: 3.1,
    width: 3.6,
    height: 2.74,
    texture: makeInfoBoardTexture(),
    postHeight: 4.6,
  });
  scene.add(infoSign);

  const feedSign = createFenceSign({
    angle: 0.36,
    y: 1.98,
    texture: makeFenceSignTexture({
      title: TEXTS.world.feed.title,
      sub: TEXTS.world.feed.sub,
      bandColor: '#a33122',
    }),
  });
  scene.add(feedSign);
  const swimSign = createFenceSign({
    angle: -0.3,
    y: 1.98,
    texture: makeFenceSignTexture({
      title: TEXTS.world.swim.title,
      sub: TEXTS.world.swim.sub,
      bandColor: '#2f6f73',
    }),
  });
  scene.add(swimSign);

  const flowerBeds = [];
  for (const fa of [0.245, -0.245]) {
    const fp = polar(fa, 22.45);
    const bed = createFlowerBed(fp.x, fp.z, 7);
    scene.add(bed);
    flowerBeds.push(bed);
  }

  // ============================================================
  //  ПЛОЩАДЬ ПЕРЕД АРКОЙ И СЛУЖЕБНЫЙ ПРОХОД У МЕСТА ПЕРЕЛАЗА
  //  Герой в стартовом ролике бежит по этой площади к закрытым воротам
  //  под аркой и лезет через забор рядом с плакатом. Камера из вольера
  //  смотрит наружу, поэтому площадь должна выглядеть обжитой.
  // ============================================================
  const PLAZA = { x: 1.8, z: 25.3, rx: 6.3, rz: 3.4 };
  const plazaRim = new THREE.Mesh(
    new THREE.CircleGeometry(1, 48),
    new THREE.MeshStandardMaterial({ color: 0x7b6650, roughness: 1 }),
  );
  plazaRim.rotation.x = -Math.PI / 2;
  plazaRim.scale.set(PLAZA.rx + 0.32, PLAZA.rz + 0.32, 1);
  plazaRim.position.set(PLAZA.x, -0.056, PLAZA.z);
  plazaRim.receiveShadow = true;
  scene.add(plazaRim);
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(1, 48),
    new THREE.MeshStandardMaterial({ map: makePlazaTexture(), roughness: 0.95 }),
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.scale.set(PLAZA.rx, PLAZA.rz, 1);
  plaza.position.set(PLAZA.x, -0.045, PLAZA.z);
  plaza.receiveShadow = true;
  scene.add(plaza);

  // Афиша «Сегодня в крокопарке» на заднем краю площади, лицом к воротам и к камере
  const boardX = 5.1;
  const boardZ = 28.7;
  const boardRy = Math.atan2(-5.0 - boardX, 15.7 - boardZ);
  const programBoard = createStandBoard({ x: boardX, z: boardZ, ry: boardRy, width: 4.0, height: 1.8, texture: makeProgramTexture() });
  scene.add(programBoard);

  // Лавочка, урна и фонарь справа на площади
  const bench = createBench(7.5, 27.4, Math.atan2(PLAZA.x - 7.5, PLAZA.z - 27.4));
  scene.add(bench);
  scene.add(createLitterBin(9.1, 26.7));
  const forecourtLamp = createLampPost(9.2, 28.9);
  scene.add(forecourtLamp);

  // Очередь к кассе: столбики с красным канатом вдоль правого края площади
  scene.add(
    createRopeLine([
      [3.9, 22.9],
      [5.3, 23.3],
      [6.6, 23.9],
      [7.7, 24.8],
      [8.4, 25.9],
    ]),
  );

  // Клумбы по краям площади
  for (const [fx, fz] of [[-3.4, 27.5], [8.8, 24.2]]) {
    scene.add(createFlowerBed(fx, fz, 7));
  }

  // Плакат на заборе: в пролёте правее пролёта оператора (x≈4.2, между столбами x≈2.8 и 5.6),
  // чтобы ничего не висело на пути перелаза ни героя (x=-1.4), ни оператора (x=1.4)
  const serviceSign = createFenceSign({
    angle: 0.21,
    y: 1.98,
    width: 2.0,
    height: 0.88,
    texture: makeFenceSignTexture({
      title: TEXTS.world.service.title,
      sub: TEXTS.world.service.sub,
      bandColor: '#a33122',
    }),
  });
  scene.add(serviceSign);

  // Свои пальмы и деревья обрамляют площадь справа и сзади, кусты сюда не сажаем
  if (!world.trees) world.trees = [];
  for (const d of [
    { x: 12.3, z: 29.3, h: 9.8, lean: 0.09 },
    { x: 9.4, z: 32.4, h: 10.6, lean: 0.08 },
    { x: 3.4, z: 33.2, h: 9.2, lean: 0.1 },
  ]) {
    const palm = createPalm({ x: d.x, z: d.z, height: d.h, lean: d.lean, phase: d.x * 0.7 });
    scene.add(palm.group);
    world.palms.push(palm);
  }
  for (const d of [
    { x: 11.2, z: 26.2, h: 7.4, c: 2 },
    { x: 7.0, z: 32.6, h: 8.4, c: 4 },
    { x: -7.8, z: 30.8, h: 7.6, c: 1 },
  ]) {
    const tree = createRoundTree({ x: d.x, z: d.z, height: d.h, phase: d.x, color: d.c });
    scene.add(tree.group);
    world.trees.push(tree);
  }

  // Гирлянды флажков на свободных пролетах забора, подальше от табличек
  // Материалы и геометрия флажков общие на все гирлянды, чтобы они слились в один меш (п.17)
  const buntingColors = [0xff6b5e, 0xffd166, 0x2f8f8a, 0xf4e6c8, 0xb78cff, 0xff9a4a];
  const buntingRopeMat = new THREE.MeshStandardMaterial({ color: 0xd6c199, roughness: 1 });
  const buntingFlagGeo = new THREE.BufferGeometry();
  buntingFlagGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.14, 0, 0, 0.14, 0, 0, 0, -0.38, 0], 3));
  buntingFlagGeo.setIndex([0, 1, 2]);
  buntingFlagGeo.computeVertexNormals();
  const buntingFlagMats = buntingColors.map(
    (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.85, side: THREE.DoubleSide, flatShading: true }),
  );
  const buntingOpts = { ropeMat: buntingRopeMat, flagGeo: buntingFlagGeo, flagMats: buntingFlagMats };
  let buntingFlags = 0;
  buntingFlags += createBunting(scene, { fromPost: 19, toPost: 21, ...buntingOpts });
  buntingFlags += createBunting(scene, { fromPost: 31, toPost: 33, ...buntingOpts });
  buntingFlags += createBunting(scene, { fromPost: 38, toPost: 40, ...buntingOpts });
  buntingFlags += createBunting(scene, { fromPost: 5, toPost: 3, ...buntingOpts });

  world.zooGlow = [...arch.userData.glowMats, ...kiosk.userData.glowMats, ...forecourtLamp.userData.glowMats];
  world.zooLights = [arch.userData.light, kiosk.userData.light, forecourtLamp.userData.light];
  for (const l of world.zooLights) l.userData.dayIntensity = l.intensity;
  world.zoo = { arch, kiosk, signpost, infoSign, feedSign, swimSign, serviceSign, flowerBeds, buntingFlags, programBoard };

  // Будка инвентаря
  const shack = createShack();
  const shackPolar = polar(2.45, 24.5);
  shack.position.set(shackPolar.x, 0, shackPolar.z);
  shack.rotation.y = 2.45 + Math.PI;
  scene.add(shack);
  world.shackGlow = shack.userData.glowMats;
  world.shackLight = shack.userData.light;

  // Пальмы
  const palmDefs = [
    { a: 2.95, R: 28.5, h: 8.6, lean: 0.1 },
    { a: 2.58, R: 31.5, h: 9.6, lean: 0.11 },
    { a: 2.18, R: 27.0, h: 7.9, lean: 0.08 },
    { a: 3.42, R: 27.5, h: 8.3, lean: 0.1 },
    { a: 1.58, R: 27.5, h: 8.9, lean: 0.1 },
    { a: 4.75, R: 27.5, h: 8.1, lean: 0.1 },
    { a: 1.02, R: 29.5, h: 9.0, lean: 0.09 },
    { a: 5.35, R: 29.5, h: 8.7, lean: 0.11 },
    { a: 0.3, R: 36.0, h: 11.2, lean: 0.07 },
    { a: 0.85, R: 40.0, h: 12.6, lean: 0.08 },
    { a: 1.45, R: 35.5, h: 10.6, lean: 0.08 },
    { a: 3.35, R: 38.0, h: 12.0, lean: 0.08 },
    { a: 4.5, R: 37.0, h: 11.4, lean: 0.09 },
    { a: 5.65, R: 39.0, h: 12.4, lean: 0.08 },
  ];
  for (let i = 0; i < palmDefs.length; i++) {
    const d = palmDefs[i];
    const p = polar(d.a, d.R);
    const palm = createPalm({ x: p.x, z: p.z, height: d.h, lean: d.lean, phase: i * 1.37 });
    scene.add(palm.group);
    world.palms.push(palm);
  }

  // Кусты за забором
  const bushGeo = new THREE.IcosahedronGeometry(1, 1);
  const bushMats = [
    new THREE.MeshStandardMaterial({ color: 0x2e6a48, roughness: 0.95, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x3a7a50, roughness: 0.95, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x255b43, roughness: 0.95, flatShading: true }),
  ];
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * TAU + rand(-0.08, 0.08);
    // Не сажаем кусты перед аркой, кассой, указателем и на площади со служебным проходом
    if (angleNear(a, 0, 0.28) || angleNear(a, 0.09, 0.38) || angleNear(a, -0.48, 0.16) || angleNear(a, 0.78, 0.09)) continue;
    const R = rand(23.2, 26.2);
    const p = polar(a, R);
    const s = rand(0.65, 1.5);
    const bush = new THREE.Mesh(bushGeo, bushMats[i % bushMats.length]);
    bush.position.set(p.x, s * 0.55, p.z);
    bush.scale.set(s * rand(0.9, 1.4), s * rand(0.65, 1.0), s * rand(0.9, 1.3));
    bush.rotation.y = rand(0, TAU);
    scene.add(bush);
  }
  // Второй, более высокий ярус кустов, закрывает пустую полосу за забором
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU + rand(-0.1, 0.1);
    if (angleNear(a, 0, 0.3) || angleNear(a, 0.09, 0.4) || angleNear(a, -0.48, 0.18)) continue;
    const R = rand(27.5, 33.5);
    const p = polar(a, R);
    const s = rand(1.4, 2.7);
    const bush = new THREE.Mesh(bushGeo, bushMats[(i + 1) % bushMats.length]);
    bush.position.set(p.x, s * 0.55, p.z);
    bush.scale.set(s * rand(1.0, 1.5), s * rand(0.7, 1.05), s * rand(1.0, 1.4));
    bush.rotation.y = rand(0, TAU);
    scene.add(bush);
  }

  // Лиственные деревья джунглей (свои деревья площади уже могли добавиться в world.trees раньше)
  if (!world.trees) world.trees = [];
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU + rand(-0.1, 0.1);
    if (a > 2.25 && a < 2.65) continue; // не загораживаем будку
    if (angleNear(a, 0, 0.24) || angleNear(a, 0.09, 0.42) || angleNear(a, -0.48, 0.17)) continue; // вход с кассой и площадь
    const R = rand(26.5, 45);
    const p = polar(a, R);
    const tree = createRoundTree({
      x: p.x,
      z: p.z,
      height: rand(4.6, 9.2),
      phase: i * 1.3,
      color: i,
    });
    scene.add(tree.group);
    world.trees.push(tree);
  }

  // Слоистые горные гряды: ближние зелёные холмы, средние и дальние — с пиками и снегом.
  // Высота соразмерна расстоянию (не выше ~0.25 радиуса), чтобы горы не нависали до неба:
  // ближняя гряда — пологие холмы, дальние — изрезанные пики со снежными шапками.
  world.ridgeMats = [];
  world.ridges = [];
  const ridges = [
    { radius: 58, minH: 2.2, maxH: 8.2, color: 0x2a5348, night: 0x0a1424, seed: 1.3, peaks: 13, pull: 0.34, snow: 0 },
    { radius: 80, minH: 3.4, maxH: 16.5, color: 0x5f4a72, night: 0x101c36, seed: 4.1, peaks: 12, pull: 0.38, snow: 0.9, snowLine: 10.4 },
    { radius: 106, minH: 4.8, maxH: 26.5, color: 0x946a84, night: 0x17264a, seed: 7.7, peaks: 11, pull: 0.36, snow: 1, snowLine: 18.2 },
  ];
  for (const r of ridges) {
    const { mesh, mat } = createRidge({
      radius: r.radius, minH: r.minH, maxH: r.maxH, color: r.color, night: r.night,
      seed: r.seed, peaks: r.peaks, pull: r.pull, snow: r.snow, snowLine: r.snowLine || 0,
    });
    world.ridgeMats.push(mat);
    scene.add(mesh);
    // Фактическая высота меша пригодится тестам: гряда не должна быть абсурдно высокой
    const pos = mesh.geometry.getAttribute('position');
    let topY = -Infinity;
    for (let i = 1; i < pos.array.length; i += 3) topY = Math.max(topY, pos.array[i]);
    world.ridges.push({ radius: r.radius, minH: r.minH, maxH: r.maxH, topY, snow: r.snow, mesh, mat });
  }

  // Облака: пухлые кучевые из округлых клубов, по одному мешу на облако.
  // Светотень зашита в цвета вершин: верх клубов светлее, низ темнее и холоднее,
  // поэтому облака читаются объёмными, а не плоскими блинами.
  const cloudMats = [
    new THREE.MeshBasicMaterial({ color: 0xffd9b8, transparent: true, opacity: 0.92, fog: false, vertexColors: true }),
    new THREE.MeshBasicMaterial({ color: 0xffb48f, transparent: true, opacity: 0.88, fog: false, vertexColors: true }),
    new THREE.MeshBasicMaterial({ color: 0xffe7cf, transparent: true, opacity: 0.84, fog: false, vertexColors: true }),
    new THREE.MeshBasicMaterial({ color: 0xc99fb8, transparent: true, opacity: 0.78, fog: false, vertexColors: true }),
  ];
  world.cloudMats = cloudMats;
  const cloudPuffGeo = new THREE.SphereGeometry(1, 12, 9);
  // Силуэт облака: широкое плоское основание и несколько куполов сверху
  // [x, y, z, ширина, высота, глубина] в долях размера облака
  const cloudShape = [
    [-4.4, -0.4, 0.4, 4.2, 2.1, 3.0],
    [0.0, -0.7, 0.0, 5.4, 2.4, 3.5],
    [4.6, -0.5, -0.3, 4.3, 2.1, 3.0],
    [-2.1, 1.7, 0.2, 3.4, 2.9, 2.8],
    [1.3, 2.4, -0.1, 4.0, 3.4, 3.1],
    [4.2, 1.2, 0.3, 2.7, 2.3, 2.3],
    [-4.9, 1.0, -0.2, 2.4, 2.0, 2.1],
    [0.4, 0.5, 1.5, 2.9, 2.2, 1.9],
  ];
  const cloudDefs = [
    { x: -52, y: 36, z: -108, s: 1.35, mat: 0 },
    { x: 30, y: 29, z: -118, s: 0.95, mat: 1 },
    { x: 74, y: 40, z: -104, s: 1.2, mat: 2 },
    { x: -10, y: 47, z: -124, s: 1.5, mat: 3 },
    { x: -88, y: 27, z: -94, s: 0.9, mat: 1 },
    { x: 108, y: 31, z: -78, s: 1.0, mat: 0 },
    { x: -124, y: 38, z: -52, s: 1.05, mat: 2 },
    { x: 130, y: 42, z: -22, s: 1.15, mat: 3 },
    { x: -30, y: 54, z: -96, s: 0.8, mat: 2 },
    { x: 46, y: 51, z: -90, s: 0.75, mat: 1 },
    { x: 6, y: 28, z: -128, s: 0.7, mat: 0 },
    { x: -98, y: 46, z: -70, s: 0.85, mat: 3 },
    { x: -152, y: 35, z: -14, s: 0.95, mat: 1 },
    { x: 150, y: 30, z: -62, s: 0.88, mat: 2 },
    { x: -22, y: 33, z: -86, s: 0.72, mat: 0 },
    { x: 92, y: 60, z: -114, s: 0.8, mat: 1 },
    { x: -70, y: 63, z: -120, s: 0.75, mat: 2 },
    { x: 58, y: 66, z: -130, s: 0.7, mat: 3 },
  ];
  const cloudMat4 = new THREE.Matrix4();
  const cloudQuat = new THREE.Quaternion();
  const cloudPos = new THREE.Vector3();
  const cloudScl = new THREE.Vector3();
  for (let i = 0; i < cloudDefs.length; i++) {
    const d = cloudDefs[i];
    const geos = [];
    for (const [cx, cy, cz, sx, sy, sz] of cloudShape) {
      const g = cloudPuffGeo.toNonIndexed();
      // Цвета считаем по нормалям исходной сферы: верх клуба светлее, низ в тени
      const nrm = g.attributes.normal;
      const colors = new Float32Array(nrm.count * 3);
      for (let v = 0; v < nrm.count; v++) {
        const t = Math.min(1, Math.max(0, (nrm.getY(v) + 0.55) / 1.5));
        const k = 0.62 + 0.38 * t * t * (3 - 2 * t);
        colors[v * 3] = k;
        colors[v * 3 + 1] = k;
        colors[v * 3 + 2] = Math.min(1, k * 1.07 + 0.01);
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      cloudPos.set((cx + rand(-0.35, 0.35)) * d.s, (cy + rand(-0.2, 0.25)) * d.s, (cz + rand(-0.6, 0.6)) * d.s);
      cloudScl.set(sx * d.s * rand(0.92, 1.08), sy * d.s * rand(0.92, 1.08), sz * d.s * rand(0.92, 1.08));
      cloudMat4.compose(cloudPos, cloudQuat, cloudScl);
      g.applyMatrix4(cloudMat4);
      geos.push(g);
    }
    const geo = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    const mesh = new THREE.Mesh(geo, cloudMats[d.mat % cloudMats.length]);
    const g = new THREE.Group();
    g.add(mesh);
    g.position.set(d.x, d.y + 2.2, d.z);
    g.rotation.y = rand(-0.45, 0.45);
    scene.add(g);
    world.clouds.push({ group: g, baseX: d.x, phase: i * 1.9 });
  }

  // Факелы у забора
  const torchDefs = [
    { a: 0.56, R: 18.9 }, { a: -0.56, R: 18.9 }, { a: 2.22, R: 18.9 }, { a: -2.22, R: 18.9 },
  ];
  const torchWoodMat = new THREE.MeshStandardMaterial({ color: 0x4f2e1a, roughness: 0.92, flatShading: true });
  const bowlMat = new THREE.MeshStandardMaterial({ color: 0x372318, roughness: 0.7, flatShading: true });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa63a, toneMapped: false, fog: false });
  const flameCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe58a, toneMapped: false, fog: false });
  for (const def of torchDefs) {
    const p = polar(def.a, def.R);
    const tg = new THREE.Group();
    tg.position.set(p.x, 0, p.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 2.2, 6), torchWoodMat);
    pole.position.y = 1.1;
    pole.castShadow = true;
    tg.add(pole);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.12, 0.26, 7), bowlMat);
    bowl.position.y = 2.26;
    tg.add(bowl);
    const flame = new THREE.Group();
    flame.position.y = 2.45;
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.58, 6), flameMat);
    outer.position.y = 0.2;
    flame.add(outer);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.36, 5), flameCoreMat);
    inner.position.y = 0.14;
    flame.add(inner);
    tg.add(flame);
    const light = new THREE.PointLight(0xff9a4a, 16, 11, 2);
    light.position.y = 2.55;
    tg.add(light);
    scene.add(tg);
    world.torches.push({ flame, light, phase: rand(0, TAU), baseIntensity: 16 });
  }

  // Пылинки в воздухе
  const dustCount = 90;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const a = rand(0, TAU);
    const r = Math.sqrt(Math.random()) * 21;
    dustPositions[i * 3] = Math.sin(a) * r;
    dustPositions[i * 3 + 1] = rand(0.4, 7.5);
    dustPositions[i * 3 + 2] = Math.cos(a) * r;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: 0xffd9a0,
      map: makeDotTexture(),
      size: 0.12,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      fog: false,
      toneMapped: false,
    }),
  );
  scene.add(dust);
  world.dust = dust;

  // Трава
  world.grass = createGrass(scene);

  // Камни за забором и мелкие камешки у забора.
  // Полосу у южного пролёта, где герой и оператор лезут через забор, оставляем пустой:
  // никаких валунов перед героем на разбеге и в перелазе.
  let rocksPlaced = 0;
  for (let tries = 0; rocksPlaced < 20 && tries < 200; tries++) {
    const a = rand(0, TAU);
    const R = rand(22.5, 42);
    const p = polar(a, R);
    if (p.x > -6.0 && p.x < 5.5 && p.z > 19.0) continue;
    const s = rand(0.4, 1.5);
    const rock = new THREE.Mesh(rockGeo, rockMats[rocksPlaced % rockMats.length]);
    rock.position.set(p.x, s * 0.28, p.z);
    rock.scale.set(s * rand(0.8, 1.5), s * rand(0.55, 0.9), s * rand(0.8, 1.4));
    rock.rotation.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
    scene.add(rock);
    rocksPlaced += 1;
  }

  // Опоры забора: нижняя жердь и диагональные подкосы у каждого 4-го столба
  const pWood = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.92, flatShading: true });
  const pWoodDark = new THREE.MeshStandardMaterial({ color: 0x5c3b22, roughness: 0.95, flatShading: true });
  // Оттенки выцветшего/потёртого дерева для слегка изношенного мостика (та же древесина, другой тон)
  const pWoodWorn = new THREE.MeshStandardMaterial({ color: 0x9b6b40, roughness: 0.88, flatShading: true });
  const pWoodGrey = new THREE.MeshStandardMaterial({ color: 0x6f5038, roughness: 0.96, flatShading: true });
  const pMetal = new THREE.MeshStandardMaterial({ color: 0x4c5658, roughness: 0.6, metalness: 0.35, flatShading: true });
  const pMetalDark = new THREE.MeshStandardMaterial({ color: 0x343d40, roughness: 0.7, metalness: 0.3, flatShading: true });
  const pOrange = new THREE.MeshStandardMaterial({ color: 0xf07a34, roughness: 0.6 });
  const pCream = new THREE.MeshStandardMaterial({ color: 0xf4e6c8, roughness: 0.7 });
  const lowRail = new THREE.Mesh(new THREE.TorusGeometry(FENCE_R - 0.05, 0.045, 5, 128), pWoodDark);
  lowRail.rotation.x = Math.PI / 2;
  lowRail.position.y = 0.38;
  scene.add(lowRail);
  const up = new THREE.Vector3(0, 1, 0);
  const braceGeo = new THREE.CylinderGeometry(0.055, 0.07, 1, 5);
  for (let i = 0; i < 12; i++) {
    const a = ((i * 4 + 2) / 46) * TAU;
    // У перелаза через южный пролёт подкосы не ставим: они торчат поперёк забора
    // и выглядят как ветки, на которые лезут герой и оператор
    if (angleNear(a, 0, 0.32)) continue;
    const pOut = polar(a, FENCE_R - 0.1);
    const pIn = polar(a, FENCE_R - 1.35);
    const a1 = new THREE.Vector3(pOut.x, 0.35, pOut.z);
    const a2 = new THREE.Vector3(pIn.x, 1.55, pIn.z);
    const dir = a2.clone().sub(a1);
    const brace = new THREE.Mesh(braceGeo, pWoodDark);
    brace.position.copy(a1).addScaledVector(dir, 0.5);
    brace.scale.y = dir.length();
    brace.quaternion.setFromUnitVectors(up, dir.clone().normalize());
    brace.castShadow = true;
    scene.add(brace);
  }

  // Хозяйственный угол у будки: бочки, ящики, ведро, тачка
  const makeBarrel = (x, z, s = 1) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 1.0, 10), pWood);
    body.position.y = 0.5;
    body.castShadow = true;
    g.add(body);
    for (const y of [0.16, 0.5, 0.84]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.405, 0.03, 5, 14), pMetalDark);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = y;
      g.add(hoop);
    }
    g.scale.setScalar(s);
    g.rotation.y = rand(0, TAU);
    scene.add(g);
  };
  const makeCrate = (x, z, s = 1, rot = 0) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.78, 0.9), pWood);
    box.position.y = 0.39;
    box.castShadow = true;
    g.add(box);
    for (const yy of [0.08, 0.7]) {
      for (const [sx, sz] of [[0, 0.46], [0, -0.46], [0.46, 0], [-0.46, 0]]) {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(sz === 0 ? 0.08 : 0.96, 0.1, sz === 0 ? 0.96 : 0.08), pWoodDark);
        edge.position.set(sx, yy, sz);
        g.add(edge);
      }
    }
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.07, 1.0), pWoodDark);
    lid.position.y = 0.8;
    g.add(lid);
    g.scale.setScalar(s);
    scene.add(g);
  };
  const makeBucket = (x, z, s = 1) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.18, 0.38, 9), pMetal);
    body.position.y = 0.19;
    body.castShadow = true;
    g.add(body);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.025, 5, 12), pMetalDark);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.38;
    g.add(rim);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.016, 4, 10, Math.PI), pMetalDark);
    handle.position.y = 0.4;
    handle.rotation.z = rand(-0.4, 0.4);
    g.add(handle);
    g.scale.setScalar(s);
    g.rotation.y = rand(0, TAU);
    scene.add(g);
  };
  const shackProps = [
    { a: 2.02, R: 22.4, kind: 'barrel', s: 1.05 },
    { a: 1.88, R: 23.3, kind: 'barrel', s: 0.85 },
    { a: 2.86, R: 22.6, kind: 'barrel', s: 0.95 },
    { a: 1.78, R: 22.0, kind: 'crate', s: 1.0 },
    { a: 2.98, R: 23.6, kind: 'crate', s: 0.85 },
    { a: 2.08, R: 21.3, kind: 'crate', s: 0.65 },
    { a: 2.75, R: 21.6, kind: 'bucket', s: 1.0 },
    { a: -1.4, R: 19.0, kind: 'crate', s: 0.8 },
    { a: -1.28, R: 18.7, kind: 'bucket', s: 0.9 },
  ];
  for (const pr of shackProps) {
    const p = polar(pr.a, pr.R);
    if (pr.kind === 'barrel') makeBarrel(p.x, p.z, pr.s);
    else if (pr.kind === 'crate') makeCrate(p.x, p.z, pr.s, pr.a + rand(-0.4, 0.4));
    else makeBucket(p.x, p.z, pr.s);
  }
  // Тачка
  {
    const p = polar(1.9, 22.7);
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = 1.9 + 0.7;
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.46, 0.36, 4, 1), pMetal);
    tray.rotation.y = Math.PI / 4;
    tray.position.set(0, 0.62, 0);
    tray.scale.set(1.0, 1, 1.35);
    tray.castShadow = true;
    g.add(tray);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 12), pMetalDark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(0, 0.3, 0.78);
    g.add(wheel);
    for (const sx of [-0.28, 0.28]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.5, 0.07), pWoodDark);
      leg.position.set(sx, 0.25, -0.52);
      g.add(leg);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.15, 5), pWoodDark);
      handle.rotation.x = Math.PI / 2 - 0.22;
      handle.position.set(sx, 0.56, -0.92);
      g.add(handle);
    }
    scene.add(g);
  }

  // Мостик к пруду: неаккуратный, давно не чиненный дощатый настил на сваях прямо
  // по оси пруда — от берега в воду. Только доски, сваи и ступеньки, без перил и верёвок.
  {
    // Ось мостика строго радиальная (0 — от вольера к центру пруда), в створе прохода
    // между камнями: раньше мостик стоял под углом 0.36 рад и выглядел косым
    const jettyA = 0;
    const g = new THREE.Group();
    // Начало на песке у кромки берега; настил идёт к центру пруда и заходит в воду
    const outR = POOL.r + 1.9;
    const start = polar(jettyA, outR);
    g.position.set(POOL.x + start.x, 0.34, POOL.z + start.z);
    // Локальная ось +z смотрит от берега к центру пруда
    g.rotation.y = jettyA + Math.PI;
    // Детерминированный «шум» по номеру доски: мостик выглядит одинаково при каждом запуске
    const wearHash = (i, k) => {
      const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    // Каждая деталь помечена pierPart: по этой метке автотесты TRUTH разбирают мостик,
    // не завися от того, насколько неровными стали размеры досок и ступенек
    const addBox = (w, h, d, x, y, z, mat, opts = {}) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (opts.rx) m.rotation.x = opts.rx;
      if (opts.ry) m.rotation.y = opts.ry;
      if (opts.rz) m.rotation.z = opts.rz;
      m.castShadow = true;
      if (opts.part) m.userData.pierPart = opts.part;
      if (opts.plankIndex != null) m.userData.plankIndex = opts.plankIndex;
      if (opts.plankWidth != null) m.userData.plankWidth = opts.plankWidth;
      g.add(m);
      return m;
    };
    const deckLen = 4.3;
    const deckW = 1.52;
    // Сваи с поперечными балками: под настилом, местами чуть перекошены и разъехались,
    // но все ниже досок и не выше настила
    const pileZ = [0.35, 1.75, 3.15, 4.15];
    for (let pi = 0; pi < pileZ.length; pi++) {
      const z = pileZ[pi] + (wearHash(pi, 7) - 0.5) * 0.05;
      addBox(1.46, 0.09, 0.12, (wearHash(pi, 8) - 0.5) * 0.04, -0.075, z, pWoodDark, {
        part: 'beam', rz: (wearHash(pi, 9) - 0.5) * 0.035,
      });
      for (let si = 0; si < 2; si++) {
        const sx = si ? 0.6 : -0.6;
        const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 1.9, 7), pWoodDark);
        pile.position.set(sx + (wearHash(pi, 10 + si) - 0.5) * 0.05, -1.05, z + (wearHash(pi, 12 + si) - 0.5) * 0.03);
        // Одна из свай заметно подгнила и накренилась
        pile.rotation.z = (pi === 2 && si === 1) ? 0.08 : (wearHash(pi, 14 + si) - 0.5) * 0.03;
        pile.rotation.x = (wearHash(pi, 16 + si) - 0.5) * 0.02;
        pile.castShadow = true;
        pile.userData.pierPart = 'pile';
        g.add(pile);
      }
    }
    // Два продольных лежня под настилом: чуть разной высоты и с небольшим перекосом
    for (let bi = 0; bi < 2; bi++) {
      const sx = bi ? 0.56 : -0.56;
      addBox(0.11, 0.15, deckLen, sx, -0.152 + (wearHash(bi, 21) - 0.5) * 0.012, deckLen / 2, pWoodDark, {
        part: 'beam', ry: (wearHash(bi, 22) - 0.5) * 0.012,
      });
    }
    // Настил: 14 досок поперёк. Мостик раздолбанный: доски разной длины, оттенка и высоты,
    // сбиты со своих мест, заметно перекошены, между ними гуляют щели; пара досок короче
    // и съехала в сторону — край настила рваный. При этом щели не шире ладони, а настил
    // остаётся непрерывным по оси прохода (без провалов и дыр на пути).
    const planks = 14;
    const plankD = 0.295;
    const firstZ = plankD / 2 + 0.01;
    const pitch = (deckLen - 0.02 - plankD) / (planks - 1);
    const plankSlots = [];
    // Особые доски: короче и сдвинуты в сторону (край рваный), плюс пара сбитых
    const shortBoards = { 3: { w: 1.36, x: 0.09 }, 5: { w: 1.28, x: -0.12 }, 8: { w: 1.44, x: 0.05 }, 11: { w: 1.38, x: -0.08 } };
    for (let i = 0; i < planks; i++) {
      const w = wearHash(i, 4);
      const mat = w < 0.28 ? pWoodWorn : w < 0.52 ? pWoodGrey : i % 2 ? pWood : pWoodDark;
      // Выработка/щель: от узкой до широкой, но настил проходим
      const cut = 0.008 + 0.054 * Math.pow(wearHash(i, 1), 1.25);
      const z = firstZ + i * pitch + (wearHash(i, 5) - 0.5) * 0.012;
      const sb = shortBoards[i];
      const pw = sb ? sb.w : deckW;
      const px = sb ? sb.x : (wearHash(i, 6) - 0.5) * 0.05;
      const py = (wearHash(i, 7) - 0.5) * 0.012;
      const ry = (wearHash(i, 2) - 0.5) * 0.11;
      const rz = (wearHash(i, 3) - 0.5) * 0.085;
      const m = addBox(pw, 0.06, plankD - cut, px, py, z, mat, {
        part: 'plank', plankIndex: i, plankWidth: pw, ry, rz,
      });
      plankSlots.push({ x: px, y: py, z, w: pw, rotY: ry, rotZ: rz, halfW: pw / 2, mat, index: i });
    }
    // Точка на поверхности доски по локальным (вдоль доски, вдоль настила) координатам.
    // Учитываем перекос доски вокруг z: накладки ложатся вровень с наклонной поверхностью,
    // а не висят в воздухе над приподнятым краем и не тонут в опущенном.
    const onPlank = (s, lx, lz, yOff) => {
      const cos = Math.cos(s.rotY), sin = Math.sin(s.rotY);
      return {
        x: s.x + lx * cos + lz * sin,
        y: s.y + 0.03 * Math.cos(s.rotZ) + lx * Math.sin(s.rotZ) + yOff,
        z: s.z - lx * sin + lz * cos,
      };
    };
    // Потёртости, трещины, сколы и заплаты: тонкие накладки вровень с настилом, не выше досок
    // (тонкие выцветшие полосы — потёртости)
    const wearPatches = [
      [2, -0.32, 0.44, 0.075, pWoodWorn],
      [4, 0.26, 0.52, 0.065, pWoodGrey],
      [6, -0.16, 0.5, 0.07, pWoodWorn],
      [7, -0.42, 0.34, 0.07, pWoodGrey],
      [9, 0.34, 0.48, 0.08, pWoodWorn],
      [10, -0.05, 0.36, 0.06, pWoodGrey],
      [12, 0.4, 0.3, 0.07, pWoodWorn],
    ];
    for (const [slot, lx, lw, ld, pm] of wearPatches) {
      const s = plankSlots[slot];
      const pos = onPlank(s, lx, (wearHash(slot, 30) - 0.5) * 0.08, 0.001);
      addBox(lw, 0.004, ld, pos.x, pos.y, pos.z, pm, { part: 'wear', ry: s.rotY });
    }
    // Трещины вдоль досок: узкие тёмные полосы
    const cracks = [
      [1, 0.18, 0.022, 0.34], [4, -0.34, 0.028, 0.28], [8, 0.1, 0.024, 0.36], [12, -0.22, 0.03, 0.3],
    ];
    for (const [slot, lx, lw, ld] of cracks) {
      const s = plankSlots[slot];
      const pos = onPlank(s, lx, 0, 0.001);
      addBox(lw, 0.004, ld, pos.x, pos.y, pos.z, pWoodDark, { part: 'wear', ry: s.rotY });
    }
    // Сколы на краях досок: тёмные выщерблины, местами сдвинуты от края
    for (const [slot, side, lx] of [[3, 1, 0.56], [6, -1, -0.66], [10, 1, 0.66], [13, -1, -0.58]]) {
      const s = plankSlots[slot];
      const pos = onPlank(s, side * lx, 0.05 * side, 0.001);
      addBox(0.14, 0.004, 0.08, pos.x, pos.y, pos.z, pWoodDark, { part: 'wear', ry: s.rotY });
    }
    // Две грубые заплаты поверх старых досок: широкие дощечки другого оттенка
    for (const [slot, lx, lz, lw, ld, pm] of [[5, 0.22, 0.03, 0.24, 0.19, pWoodWorn], [11, -0.3, -0.02, 0.3, 0.17, pWoodDark]]) {
      const s = plankSlots[slot];
      const pos = onPlank(s, lx, lz, 0.0015);
      addBox(lw, 0.004, ld, pos.x, pos.y, pos.z, pm, { part: 'wear', ry: s.rotY });
    }
    // Две ступеньки с песка на настил: слегка разъехались и покосились, по высоте делят
    // подъём на три почти равных шага; верхняя выцвела, нижняя потемнела
    addBox(1.3, 0.06, 0.3, 0.025, -0.143, -0.16, pWoodWorn, { part: 'step', ry: 0.028, rz: -0.014 });
    addBox(1.36, 0.06, 0.3, -0.02, -0.257, -0.47, pWoodDark, { part: 'step', ry: -0.022, rz: 0.012 });
    // Опорные бруски под ступеньками, чтобы они не висели в воздухе
    for (const sx of [-0.52, 0.52]) {
      addBox(0.09, 0.3, 0.09, sx, -0.34, -0.16, pWoodDark, { part: 'brace' });
      addBox(0.09, 0.19, 0.09, sx, -0.4, -0.47, pWoodDark, { part: 'brace' });
    }
    // Торцевая планка у воды: сбита и перекошена, торцы досок выступают из-под неё
    addBox(deckW - 0.1, 0.05, 0.07, 0.03, -0.012, deckLen + 0.03, pWoodDark, { part: 'end', ry: 0.04, rz: -0.025 });
    scene.add(g);
    world.pier = g;
  }
  // Спасательный круг на стойке у бассейна
  {
    const lb = new THREE.Group();
    lb.position.set(POOL.x + 6.9, 0, POOL.z + 5.2);
    lb.rotation.y = -0.45;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.7, 0.11), pWoodDark);
    post.position.y = 0.85;
    post.castShadow = true;
    lb.add(post);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.095, 7, 20), pOrange);
    ring.position.set(0, 1.32, 0.1);
    lb.add(ring);
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.21, 0.21), pCream);
      band.position.set(Math.cos(i * Math.PI / 2 + 0.4) * 0.33, 1.32 + Math.sin(i * Math.PI / 2 + 0.4) * 0.33, 0.1);
      band.rotation.z = i * Math.PI / 2 + 0.4;
      lb.add(band);
    }
    scene.add(lb);
  }

  // Птицы в небе
  world.birds = [];
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x3a2a35, side: THREE.DoubleSide, fog: true });
  const wingGeo = new THREE.BoxGeometry(0.95, 0.035, 0.24);
  wingGeo.translate(0.47, 0, 0);
  const birdGeo = new THREE.SphereGeometry(1, 6, 5);
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(birdGeo, birdMat);
    body.scale.set(0.16, 0.09, 0.42);
    g.add(body);
    const wl = new THREE.Mesh(wingGeo, birdMat);
    const wr = new THREE.Mesh(wingGeo, birdMat);
    wr.scale.x = -1;
    g.add(wl, wr);
    scene.add(g);
    world.birds.push({
      group: g, wl, wr,
      phase: rand(0, TAU),
      radius: rand(24, 46),
      height: rand(13, 24),
      speed: rand(0.07, 0.13) * (Math.random() < 0.5 ? 1 : -1),
      cx: rand(-14, 14),
      cz: rand(-30, -6),
    });
  }

  // Светлячки ночью
  const ffCount = 70;
  const ffPos = new Float32Array(ffCount * 3);
  for (let i = 0; i < ffCount; i++) {
    const a = rand(0, TAU);
    const R = rand(7, 22);
    ffPos[i * 3] = Math.sin(a) * R;
    ffPos[i * 3 + 1] = rand(0.35, 3.0);
    ffPos[i * 3 + 2] = Math.cos(a) * R;
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const fireflies = new THREE.Points(
    ffGeo,
    new THREE.PointsMaterial({
      color: 0xd9ff8e,
      map: makeDotTexture(),
      size: 0.13,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      fog: false,
      toneMapped: false,
    }),
  );
  fireflies.visible = false;
  scene.add(fireflies);
  world.fireflies = fireflies;

  // Дождь: короткие штрихи-капли в объёме над вольером, включаются только в грозу
  const rainCount = 300;
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = rand(-20, 20);
    rainPos[i * 3 + 1] = rand(0, 16);
    rainPos[i * 3 + 2] = rand(-20, 20);
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainFx = new THREE.Points(
    rainGeo,
    new THREE.PointsMaterial({
      color: 0xb9caea,
      map: makeDotTexture(),
      size: 0.1,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false,
      toneMapped: false,
    }),
  );
  rainFx.visible = false;
  rainFx.frustumCulled = false;
  scene.add(rainFx);
  world.rainFx = rainFx;
  world.rain = 0;

  // Гряды гор: базовый цвет дня/ночи, ночной тон снега и общая пасмурность
  const setRidges = (night, snowDay = null, over = 0) => {
    const snowHex = snowDay != null ? snowDay : night ? 0x9db4e0 : 0xffe0c4;
    for (const mat of world.ridgeMats) {
      const u = mat.uniforms;
      u.uBase.value.setHex(night ? mat.userData.nightColor : mat.userData.dayColor);
      u.uNight.value = night ? 1 : 0;
      u.uSnowDay.value.setHex(snowHex);
      u.uOver.value = over;
    }
  };

  // День / ночь: переключаем небо, свет, туман и воду
  const applyTime = (on) => {
    world.night = on;
    sky.material.uniforms.uNight.value = on ? 1 : 0;
    scene.background.setHex(on ? 0x0a1024 : 0xf29b62);
    scene.fog.color.setHex(on ? 0x0b1330 : 0xf2a06c);
    scene.fog.near = on ? 24 : 38;
    scene.fog.far = on ? 115 : 155;
    hemi.color.setHex(on ? 0x2e4278 : 0xffd6b2);
    hemi.groundColor.setHex(on ? 0x0b1024 : 0x4b3f62);
    hemi.intensity = on ? 0.62 : 1.2;
    sun.color.setHex(on ? 0x93adff : 0xffd0a0);
    sun.intensity = on ? 0.95 : 2.55;
    if (on) sun.position.copy(nightDir).multiplyScalar(42);
    else sun.position.copy(daySunPos);
    rim.color.setHex(on ? 0x3a4f9c : 0x7d9cff);
    rim.intensity = on ? 0.5 : 0.55;
    sunDisc.material.color.setHex(on ? 0xdde8ff : 0xfff0b8);
    sunDisc.position.copy(on ? nightDir : sunDir).multiplyScalar(150);
    sunDisc.scale.setScalar(on ? 0.68 : 1);
    halo.material.color.setHex(on ? 0xa9c2ff : 0xffffff);
    halo.material.opacity = on ? 0.5 : 0.9;
    halo.position.copy(on ? nightDir : sunDir).multiplyScalar(146);
    halo.scale.set(on ? 32 : 62, on ? 32 : 62, 1);
    const cloudDay = [0xffd9b8, 0xffb48f, 0xffe7cf, 0xc99fb8];
    const cloudDayOp = [0.92, 0.88, 0.84, 0.78];
    const cloudNight = [0x2c3858, 0x263250, 0x354268, 0x2a3654];
    for (let i = 0; i < cloudMats.length; i++) {
      cloudMats[i].color.setHex(on ? cloudNight[i] : cloudDay[i]);
      cloudMats[i].opacity = on ? 0.62 : cloudDayOp[i];
    }
    setRidges(on);
    world.fireflies.visible = on;
    if (world.birds) for (const bird of world.birds) bird.group.visible = !on;
    world.outsideMat.color.setHex(on ? 0x0d1a2c : 0x2e5c48);
    sandMat.color.setHex(on ? 0x8c9bc4 : 0xffffff);
    world.uniforms.uDeep.value.setHex(on ? 0x061a3c : 0x0f5a70);
    world.uniforms.uShallow.value.setHex(on ? 0x1a4d78 : 0x38bdb4);
    world.uniforms.uFoam.value.setHex(on ? 0xb7d0ff : 0xfff3da);
    dust.material.color.setHex(on ? 0x93ace4 : 0xffd9a0);
    dust.material.opacity = on ? 0.32 : 0.55;
    for (const torch of world.torches) torch.baseIntensity = on ? 28 : 16;
    if (world.shackGlow) {
      for (const mat of world.shackGlow) mat.emissiveIntensity = on ? 2.6 : 1.05;
      world.shackLight.intensity = on ? 16 : 9;
    }
    if (world.zooGlow) {
      for (const mat of world.zooGlow) mat.emissiveIntensity = on ? 2.6 : 1.1;
    }
    if (world.zooLights) {
      for (const l of world.zooLights) l.intensity = on ? l.userData.dayIntensity * 1.7 : l.userData.dayIntensity;
    }
    renderer.toneMappingExposure = on ? 1.04 : 1.12;
  };

  // ----- Погода и время суток -----
  // Вечер и ночь базы уже выставлены в applyTime; здесь только отличия конкретной погоды:
  // полдень, рассвет, пасмурность, ночная гроза с дождём и ночной туман.
  const dayDir = new THREE.Vector3(-0.3, 0.72, -0.6).normalize();
  const dawnDir = new THREE.Vector3(0.62, 0.16, 0.77).normalize();
  // Какая погода считается ночной: от этого зависит база света и ночная механика игры
  const WEATHERS = {
    sunset: { night: false },
    night: { night: true },
    day: { night: false },
    storm: { night: true },
    dawn: { night: false },
    fogNight: { night: true },
    overcast: { night: false },
  };
  const setClouds = (cols, ops) => {
    for (let i = 0; i < cloudMats.length; i += 1) {
      cloudMats[i].color.setHex(cols[i % cols.length]);
      cloudMats[i].opacity = ops[i % ops.length];
    }
  };
  const applyWeather = (id) => {
    const u = sky.material.uniforms;
    // Сброс небесных примесей: вечер по умолчанию
    u.uDay.value = 0;
    u.uOver.value = 0;
    rainFx.visible = false;
    world.rain = 0;
    world.weather = id;
    setRidges(!!WEATHERS[id].night);
    if (id === 'night') return;

    if (id === 'day') {
      // Яркий полдень: голубое небо, белые облака, лёгкая дымка у горизонта
      u.uDay.value = 1;
      scene.background.setHex(0x8fc7ef);
      scene.fog.color.setHex(0xc4def0);
      scene.fog.near = 48;
      scene.fog.far = 200;
      hemi.color.setHex(0xdcebff);
      hemi.groundColor.setHex(0x6b7a55);
      hemi.intensity = 1.5;
      sun.color.setHex(0xfff4de);
      sun.intensity = 3.0;
      sun.position.set(-14, 36, 14);
      rim.color.setHex(0xbcd6ff);
      rim.intensity = 0.7;
      sunDisc.material.color.setHex(0xfff8e0);
      sunDisc.position.copy(dayDir).multiplyScalar(150);
      sunDisc.scale.setScalar(0.86);
      halo.material.color.setHex(0xfff6e0);
      halo.material.opacity = 0.75;
      halo.position.copy(dayDir).multiplyScalar(146);
      halo.scale.set(48, 48, 1);
      setClouds([0xffffff, 0xf2f7ff, 0xe4efff, 0xd3e2f6], [0.95, 0.9, 0.86, 0.8]);
      setRidges(false, 0xffffff, 0);
      world.outsideMat.color.setHex(0x3d7852);
      sandMat.color.setHex(0xfffaf0);
      world.uniforms.uDeep.value.setHex(0x0f6f95);
      world.uniforms.uShallow.value.setHex(0x46cfc8);
      world.uniforms.uFoam.value.setHex(0xfffbe9);
      dust.material.color.setHex(0xfff1cc);
      dust.material.opacity = 0.34;
      for (const torch of world.torches) torch.baseIntensity = 7;
      if (world.shackGlow) {
        for (const mat of world.shackGlow) mat.emissiveIntensity = 0.7;
        world.shackLight.intensity = 5;
      }
      if (world.zooGlow) for (const mat of world.zooGlow) mat.emissiveIntensity = 0.7;
      if (world.zooLights) for (const l of world.zooLights) l.intensity = l.userData.dayIntensity * 0.8;
      renderer.toneMappingExposure = 1.06;
      return;
    }

    if (id === 'dawn') {
      // Рассвет: розово-сиреневое небо, низкое солнце с востока, длинные тени
      u.uDay.value = 0.22;
      u.uOver.value = 0.1;
      scene.background.setHex(0xc98aa6);
      scene.fog.color.setHex(0xd7a0b4);
      scene.fog.near = 34;
      scene.fog.far = 140;
      hemi.color.setHex(0xffcfe0);
      hemi.groundColor.setHex(0x51456a);
      hemi.intensity = 1.12;
      sun.color.setHex(0xffc2b0);
      sun.intensity = 2.25;
      sun.position.set(18, 16, 20);
      rim.color.setHex(0x9fb4ff);
      rim.intensity = 0.62;
      sunDisc.material.color.setHex(0xffd9c8);
      sunDisc.position.copy(dawnDir).multiplyScalar(150);
      sunDisc.scale.setScalar(1.05);
      halo.material.color.setHex(0xffd0d8);
      halo.material.opacity = 0.8;
      halo.position.copy(dawnDir).multiplyScalar(146);
      halo.scale.set(60, 60, 1);
      setClouds([0xffd6e4, 0xf7b8cc, 0xffe6ee, 0xc9a6d6], [0.9, 0.86, 0.82, 0.76]);
      setRidges(false, 0xffe4ec, 0.08);
      world.outsideMat.color.setHex(0x2f5f4c);
      sandMat.color.setHex(0xf6e8ee);
      world.uniforms.uDeep.value.setHex(0x1a4a7a);
      world.uniforms.uShallow.value.setHex(0x4fb6c4);
      world.uniforms.uFoam.value.setHex(0xfff0f2);
      dust.material.color.setHex(0xffcfe0);
      dust.material.opacity = 0.42;
      for (const torch of world.torches) torch.baseIntensity = 12;
      if (world.shackGlow) {
        for (const mat of world.shackGlow) mat.emissiveIntensity = 1.2;
        world.shackLight.intensity = 10;
      }
      if (world.zooGlow) for (const mat of world.zooGlow) mat.emissiveIntensity = 1.2;
      if (world.zooLights) for (const l of world.zooLights) l.intensity = l.userData.dayIntensity;
      renderer.toneMappingExposure = 1.1;
      return;
    }

    if (id === 'overcast') {
      // Пасмурный день: серое небо, тяжёлые серые облака, мягкий рассеянный свет
      u.uDay.value = 0.35;
      u.uOver.value = 1;
      scene.background.setHex(0x9aa3ad);
      scene.fog.color.setHex(0xa9b1ba);
      scene.fog.near = 30;
      scene.fog.far = 135;
      hemi.color.setHex(0xcfd6df);
      hemi.groundColor.setHex(0x555a60);
      hemi.intensity = 1.15;
      sun.color.setHex(0xdfe6ee);
      sun.intensity = 1.5;
      sun.position.set(-12, 30, 14);
      rim.color.setHex(0x9fb0c8);
      rim.intensity = 0.4;
      sunDisc.material.color.setHex(0xdfe4ea);
      sunDisc.position.copy(dayDir).multiplyScalar(150);
      sunDisc.scale.setScalar(0.7);
      halo.material.color.setHex(0xcfd6de);
      halo.material.opacity = 0.28;
      halo.position.copy(dayDir).multiplyScalar(146);
      halo.scale.set(50, 50, 1);
      setClouds([0xb7bec7, 0xa4acb6, 0xc8ced6, 0x98a1ab], [0.96, 0.94, 0.9, 0.9]);
      setRidges(false, 0xe2e6ec, 1);
      world.outsideMat.color.setHex(0x2e5a4a);
      sandMat.color.setHex(0xe9e4df);
      world.uniforms.uDeep.value.setHex(0x1d5c72);
      world.uniforms.uShallow.value.setHex(0x4aa7ac);
      world.uniforms.uFoam.value.setHex(0xf2f4f2);
      dust.material.color.setHex(0xd7dde3);
      dust.material.opacity = 0.28;
      for (const torch of world.torches) torch.baseIntensity = 14;
      if (world.shackGlow) {
        for (const mat of world.shackGlow) mat.emissiveIntensity = 1.6;
        world.shackLight.intensity = 10;
      }
      if (world.zooGlow) for (const mat of world.zooGlow) mat.emissiveIntensity = 1.5;
      if (world.zooLights) for (const l of world.zooLights) l.intensity = l.userData.dayIntensity;
      renderer.toneMappingExposure = 1.06;
      return;
    }

    if (id === 'storm') {
      // Ночная гроза: тяжёлое небо, плотный туман, дождь, огни фонарей ярче
      u.uOver.value = 0.85;
      scene.background.setHex(0x0b1220);
      scene.fog.color.setHex(0x0d1626);
      scene.fog.near = 18;
      scene.fog.far = 96;
      hemi.color.setHex(0x3a4d7a);
      hemi.groundColor.setHex(0x0a1020);
      hemi.intensity = 0.58;
      sun.color.setHex(0x8aa2e0);
      sun.intensity = 0.6;
      rim.color.setHex(0x2c3c78);
      rim.intensity = 0.4;
      halo.material.opacity = 0.12;
      setClouds([0x46536f, 0x3c4864, 0x53607f, 0x404c69], [0.88, 0.84, 0.84, 0.8]);
      world.fireflies.visible = false;
      for (const torch of world.torches) torch.baseIntensity = 30;
      if (world.shackGlow) {
        for (const mat of world.shackGlow) mat.emissiveIntensity = 2.8;
        world.shackLight.intensity = 17;
      }
      if (world.zooGlow) for (const mat of world.zooGlow) mat.emissiveIntensity = 2.8;
      if (world.zooLights) for (const l of world.zooLights) l.intensity = l.userData.dayIntensity * 1.7;
      renderer.toneMappingExposure = 1.0;
      rainFx.visible = true;
      world.rain = 1;
      return;
    }

    if (id === 'fogNight') {
      // Ночной туман: молочная пелена у земли, приглушённые тени и мягкий свет фонарей
      u.uOver.value = 0.55;
      scene.background.setHex(0x18233a);
      scene.fog.color.setHex(0x26344f);
      scene.fog.near = 8;
      scene.fog.far = 58;
      hemi.color.setHex(0x4a5f8e);
      hemi.groundColor.setHex(0x1a2238);
      hemi.intensity = 0.8;
      sun.color.setHex(0x9db4ee);
      sun.intensity = 0.75;
      rim.color.setHex(0x3a4f9c);
      rim.intensity = 0.45;
      halo.material.opacity = 0.2;
      halo.scale.set(40, 40, 1);
      setClouds([0x42506d, 0x394661, 0x4d5b7a, 0x3d4a66], [0.66, 0.62, 0.6, 0.58]);
      world.fireflies.visible = false;
      for (const torch of world.torches) torch.baseIntensity = 26;
      if (world.shackGlow) {
        for (const mat of world.shackGlow) mat.emissiveIntensity = 2.4;
        world.shackLight.intensity = 15;
      }
      if (world.zooGlow) for (const mat of world.zooGlow) mat.emissiveIntensity = 2.2;
      renderer.toneMappingExposure = 1.04;
      return;
    }
  };

  // Совместимость: setNight(on) это просто вечер или ночь
  world.setNight = (on) => {
    applyTime(!!on);
    applyWeather(on ? 'night' : 'sunset');
  };
  // Погода смены: sunset, night, day, storm, dawn, fogNight, overcast
  world.setWeather = (id) => {
    const w = WEATHERS[id] || WEATHERS.sunset;
    applyTime(!!w.night);
    applyWeather(WEATHERS[id] ? id : 'sunset');
  };
  world.weather = 'sunset';

  world.sun = sun;
  world.sunDir = sunDir;

  world.update = (dt, time) => {
    world.uniforms.uTime.value = time;
    sky.material.uniforms.uTime.value = time;
    // Вода берёт у неба время суток и погоду, а у солнца/луны — направление для блика
    world.uniforms.uNight.value = sky.material.uniforms.uNight.value;
    world.uniforms.uDay.value = sky.material.uniforms.uDay.value;
    world.uniforms.uOver.value = sky.material.uniforms.uOver.value;
    world.uniforms.uSunDir.value.copy(sun.position).normalize();
    // Свет на склонах гор идёт от текущего солнца/луны
    for (const mat of world.ridgeMats) mat.uniforms.uLightDir.value.copy(sun.position).normalize();

    for (const palm of world.palms) {
      palm.top.rotation.z = Math.sin(time * 0.8 + palm.phase) * 0.035;
      palm.top.rotation.x = Math.cos(time * 0.63 + palm.phase * 1.3) * 0.025;
    }

    for (const tree of world.trees) {
      tree.top.rotation.z = Math.sin(time * 0.6 + tree.phase) * 0.022;
      tree.top.rotation.x = Math.cos(time * 0.5 + tree.phase * 1.4) * 0.016;
    }

    for (const cloud of world.clouds) {
      cloud.group.position.x = cloud.baseX + Math.sin(time * 0.018 + cloud.phase) * 3.5;
    }

    for (const bird of world.birds) {
      const a = time * bird.speed + bird.phase;
      bird.group.position.set(
        bird.cx + Math.sin(a) * bird.radius,
        bird.height + Math.sin(time * 0.7 + bird.phase) * 1.2,
        bird.cz + Math.cos(a) * bird.radius * 0.55,
      );
      bird.group.rotation.y = -a;
      const flap = 0.15 + Math.sin(time * 6.5 + bird.phase * 2) * 0.5;
      bird.wl.rotation.z = flap;
      bird.wr.rotation.z = -flap;
    }

    if (world.fireflies.visible) {
      world.fireflies.rotation.y = time * 0.025;
      world.fireflies.position.y = Math.sin(time * 0.4) * 0.25;
      world.fireflies.material.opacity = 0.62 + 0.32 * Math.sin(time * 2.1);
    }

    for (let i = 0; i < world.lilyPads.length; i++) {
      const pad = world.lilyPads[i];
      pad.mesh.position.y = pad.baseY + Math.sin(time * 1.5 + pad.phase) * 0.014;
      pad.mesh.rotation.z += dt * 0.03;
    }

    for (const torch of world.torches) {
      const flicker = 0.82 + 0.18 * Math.sin(time * 11 + torch.phase) + 0.08 * Math.sin(time * 23 + torch.phase * 2.1);
      torch.flame.scale.set(1 + Math.sin(time * 13 + torch.phase) * 0.08, 0.9 + flicker * 0.28, 1);
      torch.flame.rotation.y = time * 1.3 + torch.phase;
      torch.light.intensity = torch.baseIntensity * flicker;
    }

    dust.rotation.y = time * 0.012;
    dust.position.y = Math.sin(time * 0.25) * 0.35;

    // Дождь: капли падают вниз и сносятся ветром, у земли возвращаются наверх
    if (rainFx.visible) {
      const arr = rainFx.geometry.attributes.position.array;
      const fall = dt * 18;
      for (let i = 1; i < arr.length; i += 3) {
        arr[i] -= fall;
        arr[i - 1] += dt * 2.4;
        if (arr[i] < 0) {
          arr[i] = 15 + ((i * 7) % 9) * 0.14;
          arr[i - 1] = -20 + ((i * 37) % 400) * 0.1;
        }
      }
      rainFx.geometry.attributes.position.needsUpdate = true;
    }
  };

  // Сборка мира (п.17): статичные меши склеиваются по материалам, чтобы не
  // тратить сотни draw call на столбы, камни, кусты, таблички и флажки.
  // Динамику (небо, пальмы, деревья, облака, птиц, кувшинки, пламя, воду)
  // не трогаем; в облаках, пальмах и деревьях склеиваем только жёсткие части.
  for (const palm of world.palms) {
    mergeRigid(palm.group);
    batchStatic(palm.top);
  }
  for (const tree of world.trees) batchStatic(tree.top);
  for (const cloud of world.clouds) mergeRigid(cloud.group);
  const moving = [sky, sunDisc, halo, dust, fireflies, water.mesh, world.grass, rainFx];
  // Мостик не склеиваем: он из дерева окружения и должен остаться разборным по деталям
  // (доски, ступеньки, сваи) — так его геометрию проверяют автотесты TRUTH
  if (world.pier) moving.push(world.pier);
  for (const palm of world.palms) moving.push(palm.group);
  for (const tree of world.trees) moving.push(tree.group);
  for (const cloud of world.clouds) moving.push(cloud.group);
  for (const bird of world.birds) moving.push(bird.group);
  for (const pad of world.lilyPads) moving.push(pad.mesh);
  for (const torch of world.torches) moving.push(torch.flame);
  batchStatic(scene, { skip: moving });

  return world;
}
