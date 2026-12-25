import './style.css';
import * as THREE from 'three';
import { ARENA, clamp } from './config.js';
import { buildWorld } from './world.js';
import { createViewmodel } from './viewmodel.js';
import { createFriend, createAvatar } from './friend.js';
import { ClipRecorder } from './clip.js';
import { FX } from './fx.js';
import { AudioManager } from './audio.js';
import { Game } from './game.js';
import { applyTexts } from './texts.js';

async function boot() {
  applyTexts(document);
  // Ждём шрифты, чтобы надписи на 3D-табличках рисовались правильным шрифтом
  try {
    await Promise.all([
      document.fonts.load('900 96px "Russo One"', 'КРОКОПАРК ЗУБАСТИК'),
      document.fonts.load('800 32px "Rubik"', 'Правила уборки'),
    ]);
  } catch {
    /* если шрифты не загрузились, нарисуем системными */
  }

  const canvas = document.getElementById('game');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  // Потолок плотности пикселей 1.5 вместо 1.75: на телефонах картинка почти та же,
  // а видеокарта рисует заметно меньше пикселей
  const pixelRatioCap = () => Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pixelRatioCap());
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(ARENA.titleFov, window.innerWidth / window.innerHeight, 0.04, 320);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  // Мягкая подсветка рук и лопаты, чтобы они не тонули в закатной тени
  const viewLight = new THREE.PointLight(0xffe2c4, 1.8, 3.6, 2);
  viewLight.position.set(0.25, 0.35, 0.25);
  camera.add(viewLight);

  const world = buildWorld(scene, renderer);
  // На телефонах и планшетах тени считаем в половинном разрешении: глазу почти не видно, а FPS выше
  const coarse = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints || 0) > 0;
  if (coarse && world.sunLight && world.sunLight.shadow) {
    world.sunLight.shadow.mapSize.set(1024, 1024);
  }
  const fx = new FX(scene, camera, document.getElementById('popups'));
  const viewmodel = createViewmodel(camera);
  const sound = new AudioManager();
  // Друг-оператор снимает игрока со стороны, а модель игрока нужна только в его кадре
  const friend = createFriend(scene);
  const avatar = createAvatar(scene);
  const recorder = new ClipRecorder({ renderer, scene, camera, friend, avatar, viewmodel, sound });
  const game = new Game({ scene, camera, renderer, world, fx, viewmodel, sound, friend, avatar, recorder });

  // Размер берём у самой сцены (#app прибит к видимому окну через 100dvh),
  // чтобы на телефоне кадр не уезжал под адресную строку и не обрезался
  const appEl = document.getElementById('app');
  const applyResize = () => {
    const w = Math.max(1, (appEl && appEl.clientWidth) || window.innerWidth);
    const h = Math.max(1, (appEl && appEl.clientHeight) || window.innerHeight);
    renderer.setPixelRatio(pixelRatioCap());
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', applyResize);
  window.addEventListener('orientationchange', applyResize);
  window.visualViewport?.addEventListener('resize', applyResize);
  document.addEventListener('fullscreenchange', applyResize);
  document.addEventListener('webkitfullscreenchange', applyResize);
  applyResize();

  let last = performance.now();
  let elapsed = 0;

  // Небольшой отладочный интерфейс: пригождается для проверки механик и скриншотов
  window.__krokopata = {
    game,
    // Прокрутить симуляцию вручную (например, в фоновой вкладке, где requestAnimationFrame спит)
    recorder,
    friend,
    avatar,
    advance(frames = 1, dt = 1 / 60) {
      for (let i = 0; i < frames; i++) {
        elapsed += dt;
        game.frame(dt, elapsed);
      }
      // Кадр ролика рисуется до основного вида, иначе в записи оказался бы вид от первого лица
      recorder.capture(dt * frames);
      renderer.render(scene, camera);
      return { elapsed: +elapsed.toFixed(2), mode: game.mode };
    },
    snapshot() {
      const g = game;
      const p = g.player;
      return {
        mode: g.mode,
        shift: g.shift,
        score: g.score,
        hp: p.hp,
        x: +p.x.toFixed(2),
        z: +p.z.toFixed(2),
        yaw: +p.yaw.toFixed(3),
        pitch: +p.pitch.toFixed(3),
        combo: g.combo,
        night: g.night,
        sneaking: !!g.keys.sneak,
        slowmo: +g.slowmoT.toFixed(2),
        pooped: g.pooped,
        poops: g.poops.length,
        tutorial: !g.dom.tutorial.classList.contains('hidden'),
        cutscene: g.cutscene ? `${g.cutscene.type}:${g.cutscene.index + 1}/${g.cutscene.slides.length}` : null,
        swingT: +g.swingT.toFixed(3),
        sandCooldown: +p.sandCooldown.toFixed(2),
        sandLoaded: !!p.sandLoaded,
        digT: +p.digT.toFixed(2),
        remaining: g.landCount(),
        crocs: g.crocs.map((c) => ({
          name: c.name,
          hp: c.hp,
          maxHp: c.maxHp,
          state: c.state,
          sleeping: c.isSleeping(),
          inPool: c.inPool,
          mouthOpen: +c.mouthOpen.toFixed(2),
          dist: +Math.hypot(c.x - p.x, c.z - p.z).toFixed(2),
          x: +c.x.toFixed(1),
          z: +c.z.toFixed(1),
        })),
      };
    },
    teleport(x, z) {
      if (game.mode !== 'playing') return false;
      game.player.x = x;
      game.player.z = z;
      game.clampPlayer();
      return true;
    },
    aimAt(index, mouth = false) {
      const c = game.crocs[index];
      if (!c) return false;
      const pt = mouth ? c.getMouthWorld(new THREE.Vector3()) : c.getCoreWorld(new THREE.Vector3());
      const p = game.player;
      const dx = pt.x - p.x;
      const dz = pt.z - p.z;
      p.yaw = Math.atan2(-dx, -dz);
      p.pitch = clamp(Math.atan2(pt.y - ARENA.eyeHeight, Math.hypot(dx, dz)), -1.15, 0.9);
      return true;
    },
    aimAtPile(index = 0) {
      const pile = game.poops[index];
      if (!pile) return false;
      const p = game.player;
      const dx = pile.x - p.x;
      const dz = pile.z - p.z;
      p.yaw = Math.atan2(-dx, -dz);
      p.pitch = clamp(Math.atan2(0.3 - ARENA.eyeHeight, Math.hypot(dx, dz)), -1.15, 0.9);
      return true;
    },
  };

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    elapsed += dt;
    game.frame(dt, elapsed);
    recorder.capture(dt);
    renderer.render(scene, camera);
  }

  requestAnimationFrame((now) => {
    last = now;
    requestAnimationFrame(frame);
  });
}

boot().catch((error) => {
  console.error('Не удалось запустить КРОКОПАТУ:', error);
  const pre = document.createElement('pre');
  pre.style.cssText =
    'position:fixed;inset:0;z-index:999;margin:0;padding:24px;background:#1b110d;color:#ffd166;font:14px/1.5 monospace;white-space:pre-wrap;overflow:auto';
  pre.textContent = `Не удалось запустить игру.\n\n${error && error.stack ? error.stack : error}`;
  document.body.appendChild(pre);
});
