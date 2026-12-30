import * as THREE from 'three';
import './studio.css';
import { ARENA, SHOVEL, SAND, clamp, easeOutCubic } from './config.js';
import { createAvatar } from './friend.js';
import { Crocodile } from './crocodile.js';
import { createViewmodel } from './viewmodel.js';
import { KNOCK, KNOCK_AIR, HIT_T, QTE_DODGE_T } from './anim/knock.js';
import { AV_SELFIE_POSES } from './anim/selfiePoses.js';

const SELFIE_TITLES = [
  'Королева', 'Голова в пасть', 'Сёрфинг', 'Обнимашки', 'Шлёп!', 'На боку',
  'Кошечка', 'Сердечко', 'Козырёк', 'На шее', 'Цап за попу', 'У подножия',
  'Шпагат', 'Йога', 'Поклон', 'На коленях',
  'Твирк', 'Поцелуй', 'На морде', 'Щека к щеке', 'На спине',
  'Верхом на морде', 'Задом к камере', 'Танец у морды', 'На хвосте', 'На животике',
];

const SELFIE_DESC = {
  'Королева': 'Сидит верхом-боком на голове крокодила, ноги заброшены к морде и болтают крест-накрест, корпус откинут с опорой на руку, бёдра крутят.',
  'Голова в пасть': 'Сидит на корточках сбоку от морды, кладёт голову в раскрытую пасть и придерживает челюсти.',
  'Сёрфинг': 'Стоит на спине крокодила широко расставив ноги, глубоко пружинит в приседе, крутит тазом, руки балансируют.',
  'Обнимашки': 'Обнимает морду спящего, трётся щекой, пританцовывает и болтает ногой.',
  'Шлёп!': 'Спиной к крокодилу, прогнулась и звонко шлёпает его по спине ладонью, попа виляет и подпрыгивает в такт.',
  'На боку': 'Лежит на боку вдоль спины крокодила лицом к камере, голову подпирает ладонью, верхняя нога заброшена и покачивается.',
  'Кошечка': 'На четвереньках на спине крокодила, прогибает спину, отклячивает и виляет попой, оборачивается через плечо.',
  'Сердечко': 'Руки домиком, «сердце» толкают вперёд к камере, бёдра крутят восьмёрку.',
  'Козырёк': 'Чеканит приветствие у кепки, рука на поясе, бёдра отводятся, ногой притопывает.',
  'На шее': 'Сидит верхом на шее крокодила, ноги врозь обхватывают шею и болтают по бокам, руками опирается на голову и спину.',
  'Цап за попу': 'Наклонилась к камере, ладонями опирается на колени, а попой ритмично упирается в приоткрытую пасть крокодила и виляет.',
  'У подножия': 'Сидит на песке, откинувшись спиной на бок крокодила, колени подняты, руки за головой, бёдра качаются.',
  'Шпагат': 'Сидит на спине крокодила в широком поперечном шпагате, скользит руками по бёдрам, тянется корпусом.',
  'Йога': 'Поза дерева, ладони тянутся вверх, вторая нога пружинит.',
  'Поклон': 'Глубокий наклон попой к морде крокодила: попа покачивается перед носом, пятки пританцовывают.',
  'На коленях': 'Стоит на коленях на спине крокодила, прогибается назад, руки за головой, бёдра толкаются вперёд.',
  'Твирк': 'Вплотную к морде: таз отставлен к носу крокодила, руки на бёдрах, попа быстро и размашисто пружинит в такт.',
  'Поцелуй': 'Взасос чмокает крокодила в нос, обнимает морду, нога задирается назад в такт поцелуям.',
  'На морде': 'Опирается локтем на голову крокодила, гладит его по голове, ноги крест-накрест пританцовывают.',
  'Щека к щеке': 'На корточках у головы, трётся щекой о череп, рука на голове, «мир» качается в такт.',
  'На спине': 'Сидит верхом на спине спящего, «едет» бёдрами вперёд-назад, ноги болтают, машет в объектив.',
  'Верхом на морде': 'Оседлала морду спящего, откинулась на его череп и ритмично трётся об нос бёдрами.',
  'Задом к камере': 'Развернулась спиной, наклонилась попой к объективу, опираясь на морду, и быстро виляет.',
  'Танец у морды': 'Стоит вплотную к морде крокодила спиной к его носу, руки за головой, бёдра толкаются вперёд в такт.',
  'На хвосте': 'Сидит верхом на основании хвоста спиной к камере, опирается руками на спину, попа виляет.',
  'На животике': 'Лежит на животе вдоль спины крокодила, подбородок на ладонях, ноги болтают в воздухе.',
};

// Индивидуальные ракурсы студии для поз, где герой смещается к крокодилу или ложится на него
const SELFIE_VIEWS = {
  0: { r: 4.6, ty: 1.0, tx: 1.1, tz: -0.3, pitch: 0.22 },
  1: { r: 3.5, ty: 0.68, tx: 0.55, tz: -0.16, pitch: 0.22 },
  2: { r: 5.0, ty: 1.05, tx: 1.9, tz: -0.4, pitch: 0.28 },
  4: { r: 4.6, ty: 0.95, tx: 1.7, tz: -0.55, pitch: 0.28 },
  5: { r: 5.2, ty: 0.95, tx: 1.6, tz: -0.35, pitch: 0.38 },
  6: { r: 4.8, ty: 0.88, tx: 1.95, tz: -0.45, pitch: 0.34 },
  9: { r: 4.4, ty: 0.95, tx: 1.0, tz: -0.3, pitch: 0.26 },
  10: { r: 4.8, ty: 0.85, tx: 0.78, tz: -0.45, pitch: 0.26 },
  11: { r: 5.0, ty: 0.72, tx: 1.15, tz: -0.9, pitch: 0.28 },
  12: { r: 5.0, ty: 0.95, tx: 1.55, tz: -0.35, pitch: 0.3 },
  15: { r: 4.9, ty: 0.98, tx: 1.6, tz: -0.35, pitch: 0.26 },
  16: { tx: 0.5, ty: 0.8, tz: -0.14 },
  17: { tx: 0.58, ty: 0.76, tz: -0.16 },
  20: { r: 5.0, ty: 0.95, tx: 1.25, tz: -0.2 },
  21: { r: 4.2, ty: 0.82, tx: 0.68, tz: -0.2 },
  22: { tx: 0.45, ty: 0.85, tz: -0.1 },
  23: { r: 4.2, ty: 0.8, tx: 0.62, tz: -0.16 },
  24: { r: 5.2, ty: 0.92, tx: 2.15, tz: -0.4, pitch: 0.32 },
  25: { r: 5.2, ty: 0.92, tx: 1.5, tz: -0.3, pitch: 0.38 },
};

// Спящий крокодил на сцене селфи-поз: лежит справа от героя, мордой к камере.
// Позиция и разворот подобраны так, чтобы герой в нулевой точке стоял у пасти,
// как в игре при standOff = 0.74 (ось «центр крокодила -> морда» смотрит на героя).
const SELFIE_CROC = { x: 2.158, z: -0.512, yaw: -1.338 };
// Какие позы приоткрывают пасть спящего (голова в пасть / попа в пасть)
const SELFIE_MOUTH = { 1: 0.88, 10: 0.55 };

function selfieCroc(c, pose) {
  const o = c.croc;
  o.root.position.set(SELFIE_CROC.x, 0, SELFIE_CROC.z);
  o.root.rotation.set(0, SELFIE_CROC.yaw, 0);
  o.state = 'idle';
  o.stateTime = 0;
  o.moving = false;
  o.inPool = false;
  o.patrol = false;
  o.sleepy = true;
  o.baskOpen = false;
  if (SELFIE_MOUTH[pose] !== undefined) {
    o.mouthOverride = SELFIE_MOUTH[pose];
  } else {
    o.mouthOverride = undefined;
    o.mouthTarget = 0.02;
  }
}

/** Пройденный назад путь при отлёте от укуса (как в игре: сопротивление гасит скорость в воздухе). */
function knockBack(t) {
  const ta = Math.min(Math.max(t, 0), KNOCK_AIR);
  return (KNOCK.v0 / KNOCK.decel) * (1 - Math.exp(-KNOCK.decel * ta));
}

function heroBase(c) {
  return {
    x: 0, y: 0, z: 0, yaw: 0, bobPhase: 0, speedFactor: 0,
    night: c.night, damage: 0,
  };
}

function heroUpdate(c, dt, extra) {
  const st = Object.assign(heroBase(c), extra);
  c.avatar.update(dt, c.clock, st);
}

function fpClip(c, dt, state) {
  c.viewmodel.update(dt, state);
}

function crocIdleLook(c, speed = 0.7) {
  c.croc.lookTarget = Math.sin(c.clock * speed) * 0.55;
}

function resetCroc(c) {
  const o = c.croc;
  o.state = 'idle';
  o.stateTime = 0;
  o.moving = false;
  o.walkInt = 0;
  o.walkPhase = 0;
  o.animTime = 0;
  o.flash = 0;
  o.squash = 0;
  o.hitWhip = 0;
  o.hopTime = 0;
  o.rageT = 0;
  o.enraged = false;
  o.defeated = false;
  o.sleepy = false;
  o.inPool = false;
  o.night = c.night;
  o.stinkTime = 0;
  o.mouthOverride = undefined;
  o.mouthTarget = 0.02;
  o.mouthOpen = 0.02;
  o.baskOpen = false;
  o.stunOpen = false;
  o.angerK = 0;
  o.lidCur = 0;
  o.eyeGlow = 0;
  o.lookTarget = 0;
  o.lookCur = 0;
  o.rageT = 0;
  o.root.position.set(0, 0, 0);
  o.root.rotation.set(0, 0, 0);
}

/** Сцена-песочница для просмотра всех анимаций по одной. Открывается по F2 или ?studio. */
export class Studio {
  constructor(game) {
    this.game = game;
    this.open = false;
    this.paused = false;
    this.speed = 1;
    this.loop = true;
    this.night = false;
    this.time = 0;
    this.clock = 0;
    this.totalTime = 0;
    this.prev = -1;
    this.current = null;
    this.rafId = 0;
    this.last = 0;

    this.root = document.createElement('div');
    this.root.id = 'studio';
    this.root.className = 'studio hidden';
    this.root.innerHTML = `
      <canvas class="studio-canvas"></canvas>
      <aside class="studio-panel">
        <div class="studio-brand">
          <div><b>СТУДИЯ АНИМАЦИЙ</b><span>просмотр клипов по одному</span></div>
          <button class="studio-close" type="button" title="Вернуться в игру (F2)">В игру</button>
        </div>
        <div class="studio-list"></div>
      </aside>
      <div class="studio-top">
        <div class="studio-title"><b class="studio-clip-title"></b><span class="studio-clip-desc"></span></div>
        <div class="studio-time"><span class="studio-tcur">0.00</span> / <span class="studio-tdur">0.00</span> с</div>
      </div>
      <div class="studio-controls">
        <div class="studio-row">
          <button class="studio-btn studio-play" type="button" title="Пробел">Пауза</button>
          <button class="studio-btn studio-prev-frame" type="button" title="Предыдущий кадр (стрелка влево)">-1/30</button>
          <button class="studio-btn studio-next-frame" type="button" title="Следующий кадр (стрелка вправо)">+1/30</button>
          <label class="studio-check"><input class="studio-loop" type="checkbox" checked> цикл</label>
          <label class="studio-check"><input class="studio-night" type="checkbox"> ночь</label>
          <label class="studio-speed">скорость
            <select>
              <option value="0.1">0.1x</option>
              <option value="0.25">0.25x</option>
              <option value="0.5">0.5x</option>
              <option value="1" selected>1x</option>
              <option value="2">2x</option>
            </select>
          </label>
        </div>
        <input class="studio-progress" type="range" min="0" max="1000" value="0" step="1">
        <div class="studio-row">
          <span class="studio-views-label">Ракурс:</span>
          <button class="studio-btn studio-view" data-view="front" type="button">спереди</button>
          <button class="studio-btn studio-view" data-view="three" type="button">3/4</button>
          <button class="studio-btn studio-view" data-view="side" type="button">сбоку</button>
          <button class="studio-btn studio-view" data-view="back" type="button">сзади</button>
          <span class="studio-hint">мышь - вращать, колесо - приблизить; F2 или Esc - в игру</span>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this.canvas = this.root.querySelector('.studio-canvas');
    this.panelEl = this.root.querySelector('.studio-panel');
    this.listEl = this.root.querySelector('.studio-list');
    this.titleEl = this.root.querySelector('.studio-clip-title');
    this.descEl = this.root.querySelector('.studio-clip-desc');
    this.tcurEl = this.root.querySelector('.studio-tcur');
    this.tdurEl = this.root.querySelector('.studio-tdur');
    this.playBtn = this.root.querySelector('.studio-play');
    this.loopEl = this.root.querySelector('.studio-loop');
    this.nightEl = this.root.querySelector('.studio-night');
    this.speedEl = this.root.querySelector('.studio-speed select');
    this.progressEl = this.root.querySelector('.studio-progress');

    this.#initScene();
    this.clips = this.#buildClips();
    this.#buildList();
    this.#bindEvents();

    // Открываем на ?studio (или ?studio=1) сразу после загрузки игры
    if (new URLSearchParams(location.search).has('studio')) {
      queueMicrotask(() => this.openStudio());
    }
  }

  #initScene() {
    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1f2a);
    scene.fog = new THREE.Fog(0x1a1f2a, 16, 42);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.05, 120);
    camera.rotation.order = 'YXZ';
    scene.add(camera);
    this.camera = camera;

    // Свет: день и ночь переключаются одной галочкой
    const hemi = new THREE.HemisphereLight(0xfff4df, 0x5b4a36, 1.15);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff0d0, 2.5);
    sun.position.set(5, 9, -4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -8;
    sun.shadow.camera.right = 8;
    sun.shadow.camera.top = 8;
    sun.shadow.camera.bottom = -8;
    sun.shadow.camera.far = 30;
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0x9ecbff, 0.55);
    fill.position.set(-5, 4, 5);
    scene.add(fill);
    this.hemi = hemi;
    this.sun = sun;
    this.fill = fill;

    // Песчаный пол студии
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 90),
      new THREE.MeshStandardMaterial({ color: 0xd9b57c, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const grid = new THREE.GridHelper(90, 90, 0x8d7a58, 0x8d7a58);
    grid.position.y = 0.006;
    grid.material.transparent = true;
    grid.material.opacity = 0.22;
    scene.add(grid);
    this.ground = ground;
    this.grid = grid;

    // Нехитрые ориентиры перед камерой от первого лица, чтобы читались шаг и наклоны
    const props = new THREE.Group();
    const propCols = [0xe63946, 0x2a9d8f, 0xf4a261, 0x457b9d];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.55 + i * 0.2, 0.55),
        new THREE.MeshStandardMaterial({ color: propCols[i], roughness: 0.7 }),
      );
      m.position.set(-1.5 + i * 1.15, (0.55 + i * 0.2) / 2, -4.2 - (i % 2) * 0.8);
      m.castShadow = true;
      m.receiveShadow = true;
      props.add(m);
    }
    scene.add(props);
    this.fpsProps = props;

    // Вода для плавания и нырка крокодила
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 9),
      new THREE.MeshStandardMaterial({ color: 0x2d8fb8, roughness: 0.15, transparent: true, opacity: 0.58 }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.38;
    water.visible = false;
    scene.add(water);
    this.water = water;

    // Верхняя жердь забора для перелаза (та же высота и радиус, что в игре)
    const rail = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb07a45, roughness: 0.85 });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 7, 10), woodMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 1.72, ARENA.fenceRadius);
    bar.castShadow = true;
    rail.add(bar);
    for (const px of [-3.2, 3.2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.1, 10), woodMat);
      post.position.set(px, 1.0, ARENA.fenceRadius);
      post.castShadow = true;
      rail.add(post);
    }
    rail.visible = false;
    scene.add(rail);
    this.rail = rail;

    this.avatar = createAvatar(scene);
    this.viewmodel = createViewmodel(camera);
    this.viewmodel.setVisible(false);
    this.viewmodel.reset();

    this.croc = new Crocodile(scene, {
      id: 0, name: 'Студия', hp: 10, x: 0, z: 0, yaw: 0,
      color: 0x5f8f3e, sizeScale: 1, hasHorns: true, scuteRows: 2, fangScale: 1.05,
      hueShift: 0, chaseSpeed: 3.2, fleeSpeed: 4.0, windupTime: 0.8, recoverTime: 1.1,
      lungeDur: 0.28, lungeSpeed: 13, biteDamage: 10, sleepy: false, night: false,
    });
    this.croc.root.visible = false;
    this.crocState = resetCroc;

    this.orbit = { yaw: 0.55, pitch: 0.22, radius: 4.2, targetY: 0.95 };
    this.drag = null;
  }

  #buildList() {
    const groups = [];
    for (const c of this.clips) {
      let g = groups.find((x) => x.name === c.group);
      if (!g) { g = { name: c.group, items: [] }; groups.push(g); }
      g.items.push(c);
    }
    this.listEl.innerHTML = '';
    for (const g of groups) {
      const wrap = document.createElement('div');
      wrap.className = 'studio-group';
      const h = document.createElement('h3');
      h.textContent = g.name;
      wrap.appendChild(h);
      for (const c of g.items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'studio-clip';
        b.dataset.id = c.id;
        b.textContent = c.title;
        b.addEventListener('click', () => this.selectClip(c.id));
        wrap.appendChild(b);
      }
      this.listEl.appendChild(wrap);
    }
  }

  #bindEvents() {
    this.root.querySelector('.studio-close').addEventListener('click', () => this.closeStudio());
    this.playBtn.addEventListener('click', () => this.togglePause());
    this.root.querySelector('.studio-prev-frame').addEventListener('click', () => this.step(-1 / 30));
    this.root.querySelector('.studio-next-frame').addEventListener('click', () => this.step(1 / 30));
    this.loopEl.addEventListener('change', () => { this.loop = this.loopEl.checked; });
    this.nightEl.addEventListener('change', () => {
      this.night = this.nightEl.checked;
      this.#applyNight();
    });
    this.speedEl.addEventListener('change', () => { this.speed = Number(this.speedEl.value) || 1; });
    this.progressEl.addEventListener('input', () => {
      if (!this.current) return;
      this.time = (Number(this.progressEl.value) / 1000) * this.current.dur;
      this.prev = -1;
      this.#renderFrame(0);
    });
    for (const b of this.root.querySelectorAll('.studio-view')) {
      b.addEventListener('click', () => this.setView(b.dataset.view));
    }

    // Перетаскивание мышью вращает камеру вокруг персонажа, колесо меняет дистанцию
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.current && this.current.kind === 'fps') return;
      this.drag = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      this.orbit.yaw -= dx * 0.008;
      this.orbit.pitch = clamp(this.orbit.pitch + dy * 0.006, -0.15, 1.15);
    });
    const endDrag = () => { this.drag = null; };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
    this.canvas.addEventListener('wheel', (e) => {
      if (this.current && this.current.kind === 'fps') return;
      e.preventDefault();
      this.orbit.radius = clamp(this.orbit.radius * (1 + Math.sign(e.deltaY) * 0.08), 2.2, 10);
    }, { passive: false });

    window.addEventListener('resize', () => this.#resize());

    // Перехват клавиш в студии: игра не должна получать управление под оверлеем
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F2' && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        if (this.open) this.closeStudio(); else this.openStudio();
        return;
      }
      if (!this.open) return;
      e.stopPropagation();
      if (e.code === 'Escape') { e.preventDefault(); this.closeStudio(); return; }
      if (e.repeat) return;
      if (e.code === 'Space') { e.preventDefault(); this.togglePause(); }
      else if (e.code === 'ArrowLeft') { e.preventDefault(); this.step(-1 / 30); }
      else if (e.code === 'ArrowRight') { e.preventDefault(); this.step(1 / 30); }
    }, true);
  }

  #applyNight() {
    const n = this.night;
    this.scene.background.set(n ? 0x0a1020 : 0x1a1f2a);
    this.scene.fog.color.set(n ? 0x0a1020 : 0x1a1f2a);
    this.hemi.intensity = n ? 0.28 : 1.15;
    this.sun.intensity = n ? 0.5 : 2.5;
    this.fill.intensity = n ? 0.2 : 0.55;
    this.ground.material.color.set(n ? 0x5c4d3c : 0xd9b57c);
    if (this.croc) this.croc.night = n;
  }

  #resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  openStudio() {
    if (this.open) return;
    this.open = true;
    this.root.classList.remove('hidden');
    this.#resize();
    this.#applyNight();
    if (!this.current) this.selectClip(this.clips[0].id);
    else this.#renderFrame(0);
    this.last = performance.now();
  }

  closeStudio() {
    if (!this.open) return;
    this.open = false;
    this.drag = null;
    this.root.classList.add('hidden');
    this.avatar.group.visible = false;
    this.croc.root.visible = false;
    this.viewmodel.setVisible(false);
  }

  selectClip(id) {
    const clip = this.clips.find((c) => c.id === id) || this.clips[0];
    this.current = clip;
    this.time = 0;
    this.clock = 0;
    this.prev = -1;
    this.paused = false;
    this.loop = clip.loop !== false;
    this.loopEl.checked = this.loop;

    this.avatar.reset();
    this.viewmodel.reset();
    this.viewmodel.setPoopLoaded(false);
    resetCroc(this);
    this.water.visible = false;
    this.rail.visible = false;

    this.titleEl.textContent = clip.title;
    this.descEl.textContent = clip.desc;
    this.tdurEl.textContent = clip.dur.toFixed(2);
    for (const b of this.root.querySelectorAll('.studio-clip')) {
      b.classList.toggle('is-active', b.dataset.id === clip.id);
    }
    window.clearTimeout(this._flashTimer);
    this._flashTimer = window.setTimeout(() => {
      const active = this.root.querySelector('.studio-clip.is-active');
      if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
    }, 0);

    // Ракурс по умолчанию для клипа
    const front = clip.kind === 'croc' ? Math.PI : 0;
    const selfie = clip.kind === 'selfie';
    const viewName = clip.view || (clip.kind === 'croc' ? 'side' : selfie ? 'front' : 'three');
    const yaw = selfie ? -0.17 : this.#viewYaw(viewName, front);
    this.orbit.yaw = yaw + (clip.yawOffset || 0);
    this.orbit.pitch = clip.pitch !== undefined ? clip.pitch : selfie ? 0.24 : 0.22;
    this.orbit.radius = clip.radius !== undefined ? clip.radius : selfie ? 4.3 : clip.kind === 'croc' ? 5.2 : 4.2;
    this.orbit.targetY = clip.targetY !== undefined ? clip.targetY : selfie ? 0.82 : 0.95;
    this.frontAngle = front;
    if (selfie) selfieCroc(this, 0);

    // Сброс разового состояния клипа (первый вызов после выбора)
    if (clip.reset) clip.reset(this);
    this.#renderFrame(0);
    this.#updateHud();
  }

  #viewYaw(name, front) {
    if (name === 'front') return front;
    if (name === 'back') return front + Math.PI;
    if (name === 'side') return front - Math.PI / 2;
    return front + 0.52; // 3/4 спереди
  }

  setView(name) {
    if (!this.current) return;
    if (this.current.kind === 'fps') return;
    if (this.current.kind === 'selfie') {
      // Базовый ракурс селфи-сцены чуть слева от оси камеры: морда в профиль, герой рядом
      const base = -0.17;
      this.orbit.yaw = name === 'back' ? base + Math.PI : name === 'side' ? base - Math.PI / 2 : name === 'three' ? base + 0.52 : base;
      return;
    }
    const front = this.current.kind === 'croc' ? Math.PI : 0;
    this.orbit.yaw = this.#viewYaw(name, front);
  }

  togglePause() {
    this.paused = !this.paused;
    this.playBtn.textContent = this.paused ? 'Играть' : 'Пауза';
  }

  /** Покадровый шаг (в секундах клипа, с учётом скорости). */
  step(dt) {
    if (!this.current) return;
    this.paused = true;
    this.playBtn.textContent = 'Играть';
    const stepDt = dt * Math.max(0.25, this.speed);
    let next = this.time + stepDt;
    let looped = false;
    if (next >= this.current.dur) {
      if (this.loop) { next %= this.current.dur; looped = true; }
      else next = this.current.dur;
    }
    if (next < 0) next = this.loop ? ((next % this.current.dur) + this.current.dur) % this.current.dur : 0;
    this.prev = this.time;
    this.time = next;
    this.clock += Math.abs(stepDt);
    this.totalTime += Math.abs(stepDt);
    this.#renderFrame(Math.abs(stepDt), looped);
    this.#updateHud();
  }

  /** Один шаг студии в реальном времени. Вызывается из главного цикла игры, пока студия открыта. */
  tick(dt) {
    if (!this.open || !this.current) return;
    if (!this.paused) {
      const prev = this.time;
      let next = this.time + dt * this.speed;
      let looped = false;
      if (next >= this.current.dur) {
        if (this.loop) {
          next %= this.current.dur;
          looped = true;
          this.prev = prev;
        } else {
          next = this.current.dur;
          this.paused = true;
          this.playBtn.textContent = 'Играть';
          this.prev = prev;
        }
      }
      this.time = next;
      this.clock += dt * this.speed;
      this.totalTime += dt * this.speed;
      this.#renderFrame(dt * this.speed, looped);
    } else {
      this.#renderFrame(0, false);
    }
    this.#updateHud();
  }

  /** Ручной прогон для проб: n шагов по dt с отрисовкой каждого кадра. */
  advance(frames = 1, dt = 1 / 60) {
    for (let i = 0; i < frames; i++) {
      if (!this.paused) {
        const prev = this.time;
        let next = this.time + dt * this.speed;
        let looped = false;
        if (next >= this.current.dur) {
          if (this.loop) { next %= this.current.dur; looped = true; this.prev = prev; }
          else { next = this.current.dur; this.paused = true; this.prev = prev; }
        }
        this.time = next;
        this.clock += dt * this.speed;
        this.totalTime += dt * this.speed;
        this.#renderFrame(dt * this.speed, looped);
      } else {
        this.#renderFrame(0, false);
      }
    }
    this.#updateHud();
    return { time: this.time, clock: this.clock, paused: this.paused };
  }

  #updateHud() {
    if (!this.current) return;
    this.tcurEl.textContent = this.time.toFixed(2);
    this.tdurEl.textContent = this.current.dur.toFixed(2);
    this.playBtn.textContent = this.paused ? 'Играть' : 'Пауза';
    this.progressEl.value = String(Math.round((this.time / this.current.dur) * 1000));
  }

  #updateCamera() {
    const clip = this.current;
    const kind = clip ? clip.kind : 'hero';
    const isFps = kind === 'fps';
    this.fpsProps.visible = isFps || !!clip?.showProps;
    if (isFps) {
      // Вид от первого лица: камера на месте глаз героя, лопата приклеена к камере
      this.camera.position.set(0, ARENA.eyeHeight - 0.06, 0);
      this.camera.rotation.set(0, 0, 0, 'YXZ');
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
      return;
    }
    const wantFov = kind === 'selfie' ? 50 : 45;
    if (this.camera.fov !== wantFov) {
      this.camera.fov = wantFov;
      this.camera.updateProjectionMatrix();
    }
    let tx = 0, ty = this.orbit.targetY, tz = 0;
    if (kind === 'hero') {
      tx = this.avatar.group.position.x;
      tz = this.avatar.group.position.z;
      // Высоту героя ведём мягко: в полёте и в рэгдолле корпус не должен уплывать из кадра
      ty = this.orbit.targetY + clamp(this.avatar.group.position.y * 0.4, -0.25, 0.55);
    } else if (kind === 'selfie') {
      // Сцена селфи статична: герой и спящий крокодил. Камера смотрит на пару, а не на
      // смещённый корень героя (в позах сидя/лёжа на крокодиле он уезжает в сторону).
      tx = clip.targetX !== undefined ? clip.targetX : 0.58;
      tz = clip.targetZ !== undefined ? clip.targetZ : -0.15;
    } else if (kind === 'croc') {
      tx = this.croc.root.position.x;
      tz = this.croc.root.position.z;
      ty = this.orbit.targetY + this.croc.root.position.y;
    }
    const cp = Math.cos(this.orbit.pitch);
    const r = this.orbit.radius;
    this.camera.position.set(
      tx + Math.sin(this.orbit.yaw) * cp * r,
      Math.max(0.15, ty + Math.sin(this.orbit.pitch) * r),
      tz - Math.cos(this.orbit.yaw) * cp * r,
    );
    this.camera.lookAt(tx, ty, tz);
    // Персонажа центрируем в свободной части окна справа от панели со списком
    const panelW = this.panelEl ? this.panelEl.offsetWidth : 0;
    const winW = Math.max(1, window.innerWidth);
    if (panelW > 0) {
      const dist = Math.hypot(this.camera.position.x - tx, this.camera.position.y - ty, this.camera.position.z - tz);
      const visibleW = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * dist * this.camera.aspect;
      this.camera.translateX(-(panelW / 2 / winW) * visibleW);
    }
  }

  #renderFrame(dt, looped = false) {
    const clip = this.current;
    if (!clip) return;
    const kind = clip.kind;
    this.fpsProps.visible = kind === 'fps' || !!clip.showProps;
    this.avatar.group.visible = kind === 'hero' || kind === 'selfie';
    this.croc.root.visible = kind === 'croc' || kind === 'selfie';
    this.viewmodel.setVisible(kind === 'fps');
    this.water.visible = false;
    this.rail.visible = false;

    const prev = this.prev;
    this.prev = this.time;
    clip.apply(this, this.time, dt, prev, looped);

    this.#updateCamera();
    this.renderer.render(this.scene, this.camera);
  }

  #buildClips() {
    const list = [];
    const hero = (id, title, desc, dur, extra, look = {}) => list.push({
      id, group: 'Герой', kind: 'hero', title, desc, dur, ...look,
      apply(c, t, dt, prev, looped) {
        const e = typeof extra === 'function' ? extra(c, t, dt, prev, looped) : extra;
        heroUpdate(c, dt, e);
      },
    });
    const selfie = (i) => {
      const name = SELFIE_TITLES[i];
      // Позы на спине/лёжа кадрируем шире и с центром на крокодиле
      const view = SELFIE_VIEWS[i] || {};
      list.push({
        id: `selfie_${i}`, group: 'Селфи-позы', kind: 'selfie', title: `${i}. ${name}`,
        desc: SELFIE_DESC[name] || 'Селфи-поза.', dur: 3.2, pitch: view.pitch !== undefined ? view.pitch : 0.24,
        radius: view.r !== undefined ? view.r : 4.3,
        targetY: view.ty !== undefined ? view.ty : 0.82,
        targetX: view.tx !== undefined ? view.tx : 0.58,
        targetZ: view.tz !== undefined ? view.tz : -0.15,
        apply(c, t, dt) {
          // Спящий крокодил лежит рядом с героем, как в селфи-режиме игры
          selfieCroc(c, i);
          heroUpdate(c, dt, {
            selfieMode: true, selfieK: 1, selfiePose: i, selfieT: t, lookAt: c.camera.position,
          });
          c.croc.animate(dt);
          c.croc.root.updateMatrixWorld(true);
        },
      });
    };
    const fp = (id, title, desc, dur, apply, look = {}) => list.push({
      id, group: 'Первое лицо (лопата)', kind: 'fps', title, desc, dur, loop: true, ...look, apply,
    });
    const croc = (id, title, desc, dur, apply, look = {}) => list.push({
      id, group: 'Крокодил', kind: 'croc', title, desc, dur, ...look,
      apply(c, t, dt, prev, looped) {
        apply(c, t, dt, prev, looped);
        c.croc.animate(dt);
      },
    });

    // ---------------- ГЕРОЙ ----------------
    hero('hero_idle', 'Покой', 'Дыхание, лёгкий поворот головы и оглядки. Ноги твёрдо стоят на песке, стопы не скользят.', 4.5,
      (c) => ({ speedFactor: 0, bobPhase: 0 }));
    hero('hero_walk', 'Ходьба', 'Шаг с лопатой в руках: корпус чуть вперёд, лопата покачивается в такт шагам.', 2.4,
      (c) => ({ speedFactor: 0.45, bobPhase: c.clock * 6.4 }), { view: 'three' });
    hero('hero_run', 'Бег', 'Быстрый бег: шире шаг, сильнее наклон корпуса, лопата подпрыгивает.', 2.2,
      (c) => ({ speedFactor: 1, bobPhase: c.clock * 10.6 }), { view: 'side' });
    hero('hero_crouch', 'Присед', 'Крадущийся присед: корпус ниже, колени согнуты, стопы на песке, лопата перед собой.', 3,
      { crouch: 1 }, { view: 'side' });
    hero('hero_swing', 'Удар лопатой', 'Замах через правое плечо, рубящий спуск плашмя, проводка и возврат в стойку.', SHOVEL.duration,
      (c) => ({ swingT: c.time }), { view: 'three' });
    hero('hero_counter', 'Контратака QTE', 'Широкий злой удар с шагом-выпадом к пасти: амплитуда корпуса и лопаты в 1.5 раза больше.', SHOVEL.duration,
      (c) => ({ swingT: c.time, qteAim: 1, qteCounter: true }), { view: 'three' });
    hero('hero_dig', 'Копание', 'Лопата ритмично черпает песок перед собой: замах штыком вверх и тычок в песок, корпус наклоняется вперёд.', 1.2,
      (c) => ({ digT: c.time }), { view: 'three' });
    hero('hero_throw', 'Бросок груза', 'Замах с грузом у правого бедра, бросок вперёд на 0.16 с, доводка вверх и возврат к покою.', SAND.throwDur,
      (c) => ({ throwT: c.time, sandLoaded: c.time < SAND.release, sandLoad: c.time < SAND.release ? 1 : 0 }), { view: 'three' });
    hero('hero_carry_sand', 'Груз: песок', 'Герой несёт песок на штыке: проседает на ногах, отводит корпус назад-вправо, лопата дрожит.', 3.2,
      (c) => ({ sandLoaded: true, sandLoad: 1, speedFactor: 0.35, bobPhase: c.clock * 4.6 }), { view: 'three' });
    hero('hero_carry_poop', 'Груз: говно', 'Тот же несущий изгиб, но на штыке говно: вонючий груз на весу.', 3.2,
      (c) => ({ poopLoaded: true, speedFactor: 0.3, bobPhase: c.clock * 4.2 }), { view: 'three' });
    hero('hero_egg', 'Яйцо на штыке', 'Яйцо едет по лезвию в сторону наклона, герой балансирует.', 3.2,
      (c) => ({ carriedEgg: true, eggTilt: Math.sin(c.clock * 2.1) * 0.8, speedFactor: 0.4, bobPhase: c.clock * 4.8 }), { view: 'three' });
    hero('hero_climb', 'Перелаз через забор', 'Левая рука ложится на верхнюю жердь, ноги поджимаются и переносят тело через жердь, соскок с пружинкой.', 1.9,
      (c, t) => {
        const u = clamp(t / 1.9, 0, 1);
        const lift = 0.88 * Math.sin(Math.PI * clamp(u / 0.92, 0, 1));
        c.rail.visible = true;
        return { x: 0, z: ARENA.fenceRadius - 0.58, yaw: Math.PI, climb: u, lift, bobPhase: 0, speedFactor: 0 };
      }, { view: 'side', radius: 4.6, targetY: 1.15, pitch: 0.12 });
    hero('hero_dodge', 'Уворот QTE (кувырок вбок)', 'Боковой кувырок-бочка с поджатыми ногами и выпадом в сторону ухода.', 1.3,
      (c, t) => {
        const active = t < QTE_DODGE_T;
        return { qteDodgeT: active ? t : -1, qteDodgeDir: 1, speedFactor: 0 };
      }, { view: 'front', pitch: 0.12 });
    hero('hero_bite', 'Укус: отлёт и подъём', 'Полёт-мячик спиной вперёд, кувырок, приземление на песок, затем четвереньки, присед, выпрямление и стойка с лопатой.', HIT_T + 0.5,
      (c, t) => {
        const ht = t < HIT_T ? t : -1;
        return { hitT: ht, z: knockBack(Math.min(t, KNOCK_AIR)), speedFactor: 0 };
      }, { view: 'side', radius: 5.2, targetY: 0.9, pitch: 0.14 });
    hero('hero_death', 'Гибель (рэгдолл)', 'Смертельный укус: кувырок через голову, падение на песок, растекается лужа крови.', 4.4,
      (c, t) => ({ dead: true, deathT: t, deathSide: 1, z: knockBack(t), speedFactor: 0 }),
      { view: 'side', radius: 5.2, targetY: 0.55, pitch: 0.18, loop: false });
    hero('hero_damage', 'Повреждения', 'Первый укус: грязь, царапины и пластырь. Второй укус: бинт и прореха на худи.', 4,
      (c, t) => ({ speedFactor: 0, damage: t < 2 ? 1 : 2 }), { view: 'front', radius: 2.8, targetY: 1.35, pitch: 0.05 });
    hero('hero_ready', 'Стойка «лопата наготове»', 'Лопата занесена над плечом в боевую стойку, колени чуть согнуты.', 2.4,
      { ready: 1 }, { view: 'three' });
    hero('hero_cheer', 'Победа', 'Лопата вскинута над головой как кубок, герой подпрыгивает в такт ликованию.', 2.6,
      { cheer: 1 }, { view: 'front', radius: 5.4, targetY: 1.45, pitch: 0.1 });

    // ---------------- СЕЛФИ-ПОЗЫ ----------------
    for (let i = 0; i < AV_SELFIE_POSES; i++) selfie(i);

    // ---------------- ПЕРВОЕ ЛИЦО ----------------
    fp('fp_idle', 'Лопата в покое', 'Спокойная стойка от первого лица: лопата справа по диагонали, лёгкое дыхание.', 3,
      (c, t, dt) => fpClip(c, dt, { speedFactor: 0, bobPhase: c.clock * 1.5 }));
    fp('fp_walk', 'Лопата на ходу', 'Шаг от первого лица: лопата покачивается в такт шагам.', 2,
      (c, t, dt) => fpClip(c, dt, { speedFactor: 0.55, bobPhase: c.clock * 6.6 }));
    fp('fp_run', 'Лопата на бегу', 'Быстрый бег от первого лица: сильнее тряска и наклон лопаты.', 1.8,
      (c, t, dt) => fpClip(c, dt, { speedFactor: 1, bobPhase: c.clock * 11 }));
    fp('fp_swing', 'Удар', 'Двуручный замах над правым плечом, рубящий спуск, проводка и возврат.', SHOVEL.duration,
      (c, t, dt, prev, looped) => {
        if (looped || prev < 0) c.viewmodel.startSwing();
        fpClip(c, dt, {});
      });
    fp('fp_miss', 'Удар мимо (без отдачи)', 'Тот же замах, но без попадания: нет отдачи и светового следа на проводке.', SHOVEL.duration,
      (c, t, dt, prev, looped) => {
        if (looped || prev < 0) c.viewmodel.startSwing();
        // Промах: тот же замах, но без светового следа на проводке
        fpClip(c, dt, { noSmear: true });
      });
    fp('fp_hit', 'Попадание', 'Удар плашмя с отдачей в конце: лопата вздрагивает, по штыку идёт световой след.', SHOVEL.duration,
      (c, t, dt, prev, looped) => {
        if (looped || prev < 0) c.viewmodel.startSwing();
        if (prev >= 0 && prev < SHOVEL.hitTime && t >= SHOVEL.hitTime) c.viewmodel.onHit(false);
        fpClip(c, dt, {});
      });
    fp('fp_crit', 'Критическое попадание', 'Сильная отдача: амплитуда вздрагивания в 1.65 раза больше обычной.', SHOVEL.duration,
      (c, t, dt, prev, looped) => {
        if (looped || prev < 0) c.viewmodel.startSwing();
        if (prev >= 0 && prev < SHOVEL.hitTime && t >= SHOVEL.hitTime) c.viewmodel.onHit(true);
        fpClip(c, dt, {});
      });
    fp('fp_sand', 'Бросок песка', 'Замах с песком на штыке вправо-вниз, бросок вперёд на 0.16 с, доводка вперёд-вверх и возврат.', SAND.throwDur,
      (c, t, dt, prev, looped) => {
        if (looped || prev < 0) c.viewmodel.startSand();
        const loaded = t < SAND.release ? 1 : 0;
        fpClip(c, dt, { sandLoad: loaded, speedFactor: 0 });
      });
    fp('fp_poop', 'Говно на штыке', 'Куча говна на штыке в позе «на весу»: куча покачивается и воняет.', 2.6,
      (c, t, dt, prev, looped) => {
        if (looped || prev < 0) c.viewmodel.setPoopLoaded(true);
        fpClip(c, dt, { speedFactor: 0 });
      });
    fp('fp_dig', 'Копание', 'Лопата черпает песок: замах вверх, тычок в землю, возврат; на штыке растёт куча.', 1.15,
      (c, t, dt, prev, looped) => {
        if (looped || prev < 0) c.viewmodel.startDig(1.1);
        fpClip(c, dt, { sandLoad: 0.85, speedFactor: 0 });
      });
    fp('fp_dodge', 'Уворот', 'Лопата на миг оседает вниз и в сторону вместе с уклоном героя.', 0.9,
      (c, t, dt, prev, looped) => {
        if (looped || prev < 0) c.viewmodel.onDodge();
        fpClip(c, dt, { speedFactor: 0 });
      }, { loop: false });
    fp('fp_hurt', 'Укус', 'Лопата резко проседает, выворачивается и долго дрожит в руках.', 1.1,
      (c, t, dt, prev, looped) => {
        if (looped || prev < 0) c.viewmodel.onHurt();
        fpClip(c, dt, { speedFactor: 0 });
      }, { loop: false });
    fp('fp_sneak', 'Стелс', 'Лопата опущена ниже и прижата к корпусу, шаг крадущийся.', 2.8,
      (c, t, dt) => fpClip(c, dt, { sneaking: 1, speedFactor: 0.35, bobPhase: c.clock * 4.4 }));
    fp('fp_counter', 'Контратака', 'Короткий доворот лопаты после удара плашмя и удар в темпе QTE.', 0.95,
      (c, t, dt, prev, looped) => {
        if (looped || prev < 0) c.viewmodel.startSwing();
        const counter = t > SHOVEL.hitTime && t < SHOVEL.hitTime + 0.3;
        fpClip(c, dt, { speedFactor: 0, counter });
      });

    // ---------------- КРОКОДИЛ ----------------
    croc('croc_idle', 'Покой', 'Дышит, медленно переносит вес с боку на бок, осматривается по сторонам, мигает.', 4.5,
      (c) => {
        c.croc.state = 'idle';
        c.croc.moving = false;
        c.croc.mouthTarget = 0.08;
        c.croc.sleepy = false;
        crocIdleLook(c);
      });
    croc('croc_bask', 'Покой с открытой пастью', 'Греется с приоткрытой пастью, челюсть чуть покачивается.', 4.5,
      (c) => {
        c.croc.state = 'idle';
        c.croc.moving = false;
        c.croc.baskOpen = true;
        c.croc.sleepy = false;
        c.croc.mouthTarget = 0.56;
        crocIdleLook(c, 0.5);
      });
    croc('croc_walk', 'Ходьба', 'Неспешный шаг: змеиная волна по сегментам тела, голова покачивается в такт.', 3.4,
      (c) => {
        c.croc.state = 'idle';
        c.croc.moving = true;
        c.croc.walkPhase = c.clock * 7.2;
        c.croc.mouthTarget = 0.04;
        c.croc.sleepy = false;
        crocIdleLook(c);
      });
    croc('croc_chase', 'Погоня', 'Быстрый бег за героем: наклонённые брови, суженные зрачки, пасть приоткрыта.', 2.6,
      (c) => {
        c.croc.state = 'chase';
        c.croc.moving = true;
        c.croc.walkPhase = c.clock * 9.6;
        c.croc.mouthTarget = 0.75;
      }, { view: 'side' });
    croc('croc_windup', 'Замах', 'Приседает и сжимается как пружина, корпус отъезжает назад, пасть раскрывается всё шире, челюсти трясутся.', 1.2,
      (c, t) => {
        c.croc.state = 'windup';
        c.croc.moving = false;
        c.croc.stateTime = t;
        c.croc.windupTime = 0.85;
        c.croc.mouthTarget = 1;
      }, { view: 'three' });
    croc('croc_lunge', 'Выпад и укус', 'Рывок всем телом вперёд с раскрытой пастью, затем тяжёлое восстановление.', 1.25,
      (c, t) => {
        const o = c.croc;
        o.moving = false;
        if (t < 0.34) {
          o.state = 'lunge';
          o.stateTime = t;
          o.lungeDur = 0.28;
          o.mouthTarget = 1;
          o.root.position.z = 1.5 * easeOutCubic(clamp(t / 0.28, 0, 1));
        } else {
          o.state = 'recover';
          o.stateTime = t - 0.34;
          o.recoverTime = 0.95;
          o.mouthTarget = 0.45;
        }
      }, { view: 'side', radius: 5.8, loop: false, reset(c) { c.croc.root.position.set(0, 0, 0); } });
    croc('croc_recover', 'Восстановление после укуса', 'Тяжело дышит, оседает на брюхо и пошатывается, пасть приоткрыта.', 2.2,
      (c, t) => {
        const o = c.croc;
        o.state = 'recover';
        o.moving = false;
        o.stateTime = t % 1.3;
        o.recoverTime = 1.15;
        o.mouthTarget = 0.45;
      }, { view: 'three' });
    croc('croc_stunned', 'Оглушение', 'Мотает головой, корпус трясётся, брови домиком, глаза круглые.', 1.6,
      (c, t) => {
        const o = c.croc;
        o.state = 'stunned';
        o.moving = false;
        o.stunTime = 1.35;
        o.stateTime = t % 1.35;
        o.stunOpen = true;
        o.stinkTime = 0;
        o.mouthTarget = 0.55;
      }, { view: 'front' });
    croc('croc_stink', 'Оглушение и вонь', 'Перепачканный говном крокодил брезгливо мотает корпусом и головой, пытается отпрянуть.', 2,
      (c, t) => {
        const o = c.croc;
        o.state = 'stunned';
        o.moving = false;
        o.stunTime = 1.7;
        o.stateTime = t % 1.7;
        o.stunOpen = false;
        o.stinkTime = 5;
        o.mouthTarget = 0.2;
      }, { view: 'three' });
    croc('croc_rage', 'Ярость (вторая фаза)', 'Брови к переносице, зрачки в точку, красные глаза, морда мелко дёргается, скалит зубы.', 2.8,
      (c) => {
        const o = c.croc;
        o.state = 'idle';
        o.moving = false;
        o.enraged = true;
        o.sleepy = false;
        o.mouthTarget = 0.82;
        o.root.position.z = 0;
        crocIdleLook(c, 0.9);
      }, { view: 'three' });
    croc('croc_defeated', 'Поражение (трус)', 'Брови домиком, зрачки во всё глазное яблоко, жалобная дрожь и скулёж на бегу.', 2.6,
      (c) => {
        const o = c.croc;
        o.state = 'flee';
        o.moving = true;
        o.walkPhase = c.clock * 8.2;
        o.defeated = true;
        o.enraged = false;
        o.mouthTarget = 0.1;
      }, { view: 'three' });
    croc('croc_sleep', 'Сон', 'Веки плотно закрыты, медленное дыхание, голова чуть клонится вниз.', 6,
      (c) => {
        const o = c.croc;
        o.state = 'idle';
        o.sleepy = true;
        o.moving = false;
        o.mouthTarget = 0.02;
        o.lookTarget = 0;
      }, { view: 'three', reset(c) { c.croc.lidCur = 0; } });
    croc('croc_swim', 'Плавание', 'Плывёт в воде: широкие змеиные волны по телу, голова качается из стороны в сторону.', 4.2,
      (c) => {
        const o = c.croc;
        o.state = 'swim';
        o.inPool = true;
        o.moving = false;
        o.mouthTarget = 0.08;
        o.root.position.set(0, -0.52, 0);
        c.water.visible = true;
      }, { view: 'three', radius: 5.6, pitch: 0.4, targetY: 0.6 });
    croc('croc_dive', 'Нырок в воду', 'Подпрыгивает, изгибается и уходит под воду с всплеском наклона.', 1.1,
      (c, t) => {
        const o = c.croc;
        o.state = 'dive';
        o.inPool = true;
        o.moving = false;
        o.diveDur = 0.5;
        o.stateTime = t;
        o.mouthTarget = 0.3;
        o.root.position.set(0, -0.52 * clamp(t / 0.5, 0, 1), 0);
        c.water.visible = true;
      }, { view: 'side', radius: 5.6, loop: false, reset(c) { c.croc.root.position.set(0, 0, 0); } });

    // Разметить loop для героя/селочных клипов (по умолчанию цикл включён)
    for (const c of list) if (c.loop === undefined) c.loop = true;
    return list;
  }
}