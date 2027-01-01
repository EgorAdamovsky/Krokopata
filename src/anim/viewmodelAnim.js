import * as THREE from 'three';
import { clamp, lerp, easeInOut, easeOutCubic, SHOVEL, SAND } from '../config.js';

const SAND_DUR = SAND.throwDur;

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Поза лопаты в пространстве камеры: куда смотрит черенок (к штыку) и куда смотрит лицо штыка.
 * Модель лопаты: +Y вдоль черенка к штыку, +Z лицевая сторона штыка, D-рукоять на y = -1.04.
 */
function makePose(px, py, pz, dx, dy, dz, nx, ny, nz) {
  const pos = new THREE.Vector3(px, py, pz);
  const y = new THREE.Vector3(dx, dy, dz).normalize();
  const z = new THREE.Vector3(nx, ny, nz);
  z.addScaledVector(y, -z.dot(y)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(m) };
}

// Ключевые позы. Подбирались так, чтобы штык не закрывал прицел и был виден сбоку-справа.
const POSE = {
  // Спокойная стойка: лопата справа по диагонали, штык выше и левее D-рукояти.
  idle: makePose(0.37, -0.47, -0.56, -0.24, 0.46, -0.85, 0.1, 0.56, 0.82),
  // На весу с грузом: штык поднят почти горизонтально, лицом вверх, песок и говно не сыпятся.
  carry: makePose(0.34, -0.5, -0.54, -0.14, 0.2, -0.97, 0.05, 0.96, 0.28),
  // Замах двуручный: обе перчатки на черенке, лопата поднята над правым плечом, широкий штык
  // смотрит в камеру у верхнего правого края. Замах, удар и проводка лежат в одной
  // вертикальной плоскости (x у направления и нормали = 0, ось ширины штыка строго
  // горизонтальна). Тогда спуск — чистый доворот вокруг оси X без крена и скоса: раньше
  // из-за x-составляющих (0.16/0.12 в замахе, -0.20/-0.30 в ударе) штык в полёте
  // заваливался набок почти на 80°, а в момент попадания шёл боком под 23°.
  windup: makePose(0.44, -0.04, -0.85, 0, 0.7809, -0.6247, 0, 0.6247, 0.7809),
  // Удар: черенок почти горизонтально выбрасывает штык вперёд-чуть вниз, штык лежит
  // плашмя (ширина горизонтальна, лицо смотрит вверх-вперёд) и бьёт всей плоскостью.
  strike: makePose(0.36, -0.619, -1.006, 0, -0.17, -0.985, 0, 0.985, -0.17),
  // Проводка после контакта: руки дожимают черенок вниз, штык плашмя уходит ещё ниже.
  strikeLow: makePose(0.35, -0.648, -1.009, 0, -0.22, -0.9755, 0, 0.9755, -0.22),
  // Копание: замах перед тычком в землю.
  digUp: makePose(0.34, -0.2, -0.5, -0.12, 0.3, -0.95, 0.1, 0.7, 0.7),
  // Тычок штыком в песок перед собой.
  digDown: makePose(0.22, -0.26, -0.55, -0.15, -0.5, -0.85, 0.1, 0.6, 0.8),
  // Бросок, замах: лопата отведена вправо-вниз к бедру, штык с грузом лицом вверх и к камере,
  // чтобы песок или говно были хорошо видны до самого выпуска.
  throwWind: makePose(0.46, -0.50, -0.30, -0.16, 0.36, -0.92, 0.06, 0.95, 0.30),
  // Бросок, выпуск (SAND.release): штык вытолкнут вперёд-вверх в центр-право, лицом всё ещё вверх,
  // но уже с наклоном к цели — груз сходит вперёд, а лопата не разворачивается плашмя в экран.
  throwFling: makePose(0.38, -0.36, -0.50, -0.10, 0.30, -0.95, 0.06, 0.95, 0.30),
  // Бросок, доводка: после схода груза штык по инерции уходит ещё дальше вперёд-вверх-вправо,
  // оставаясь справа от центра и лицом вверх — никаких разворотов плашмя через весь экран.
  throwSnap: makePose(0.46, -0.30, -0.62, -0.02, 0.46, -0.89, 0.0, 0.89, 0.46),
  // Бросок, проводка: лопата опускается вправо-вниз лицом вверх и плавно возвращается в стойку.
  throwFollow: makePose(0.44, -0.52, -0.46, -0.16, 0.22, -0.96, 0.05, 0.94, 0.33),
};



/**
 * Таймлайн анимаций лопаты от первого лица: покой и дыхание, шаг/бег, покачивание от мыши,
 * замах и рубящий удар, бросок песка/говна, копание, отдача от попадания, уворот,
 * контузия от укуса, стелс и контратака. Не знает о Three-сцене: возвращает готовую позу
 * (pos/quat) и параметры для рук, светового следа и куч на штыке.
 */
export function createViewmodelAnimator() {
  // ================= СОСТОЯНИЕ АНИМАЦИЙ =================
  let swingT = -1;
  let sandT = -1;
  let impactT = -1;
  let impactDur = 0.13;
  let impactAmp = 1;
  let kickT = -1;
  let hurtT = -1;
  let introT = 1;
  let idleTime = 0;
  let heapScale = 0;
  let poopLoaded = false;
  let eggLoaded = false;
  let carryCur = 0;
  let counterT = -1;
  let stinkT = 0;
  let digAnimT = -1;
  let digDur = SAND.digTime;
  // Плавный вход в новое действие из текущей позы (если предыдущее не доиграло)
  let blendT = 1;
  const BLEND_IN = 0.07;
  const _lastPos = POSE.idle.pos.clone();
  const _lastQuat = POSE.idle.quat.clone();
  const _fromPos = POSE.idle.pos.clone();
  const _fromQuat = POSE.idle.quat.clone();
  const _tgtPos = new THREE.Vector3();
  const _tgtQuat = new THREE.Quaternion();
  const beginAction = () => {
    _fromPos.copy(_lastPos);
    _fromQuat.copy(_lastQuat);
    blendT = 0;
  };

  // Временные объекты, чтобы не мусорить в кадре
  const _pos = new THREE.Vector3();
  const _qa = new THREE.Quaternion();
  const _twist = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _hand = new THREE.Vector3();
  const _armDir = new THREE.Vector3();

  function blendPose(outPos, outQuat, a, b, k) {
    outPos.lerpVectors(a.pos, b.pos, k);
    outQuat.slerpQuaternions(a.quat, b.quat, k);
  }

  let smearK = -1;
  const _restPos = new THREE.Vector3();
  const _restQuat = new THREE.Quaternion();
  const REST = { pos: _restPos, quat: _restQuat };

  return {
    reset() {
      swingT = -1;
      sandT = -1;
      impactT = -1;
      kickT = -1;
      hurtT = -1;
      introT = 0;
      idleTime = 0;
      heapScale = 0;
      digAnimT = -1;
      digDur = SAND.digTime;
      carryCur = 0;
      counterT = -1;
      poopLoaded = false;
      eggLoaded = false;
      stinkT = 0;
      blendT = 1;
      _lastPos.copy(POSE.idle.pos);
      _lastQuat.copy(POSE.idle.quat);
      _fromPos.copy(POSE.idle.pos);
      _fromQuat.copy(POSE.idle.quat);
    },

    get poopLoaded() { return poopLoaded; },
    get smearK() { return smearK; },

    setPoopLoaded(v) {
      poopLoaded = !!v;
      if (poopLoaded) stinkT = 0;
    },

    // Яйцо на штыке: как и говно с песком, лопата поднимает штык «на весу»,
    // чтобы яйцо стояло на лице штыка, а не висело перед камерой.
    setEggLoaded(v) {
      eggLoaded = !!v;
    },

    startSwing() { beginAction(); swingT = 0; },
    startSand() { beginAction(); sandT = 0; },

    startDig(duration = SAND.digTime) {
      beginAction();
      digAnimT = 0;
      digDur = Math.max(0.2, duration);
    },

    onHit(crit = false) {
      impactT = 0;
      impactDur = crit ? 0.19 : 0.13;
      impactAmp = crit ? 1.65 : 1;
    },

    onDodge() { kickT = 0.24; },
    onHurt() { hurtT = 0.62; },

    /** Шаг таймлайна. Возвращает позу и параметры для отрисовки; объект переиспользуется. */
    update(dt, state = {}) {
      const speedFactor = state.speedFactor ?? 0;
      const bobPhase = state.bobPhase ?? 0;
      const swayX = clamp(state.swayX ?? 0, -28, 28);
      const swayY = clamp(state.swayY ?? 0, -28, 28);
      const lowHealth = clamp(state.lowHealth ?? 0, 0, 1);
      const sandLoad = state.sandLoad !== undefined ? clamp(state.sandLoad, 0, 1) : 0;
      if (poopLoaded) stinkT += dt;
      if (state.counter) counterT = 0.24;
      if (counterT >= 0) {
        counterT -= dt;
        if (counterT < -0.1) counterT = -1;
      }

      // Груз на штыке: лопата сама переходит в позу «на весу», чтобы песок и говно не сыпались
      // Пока идёт замах, груз ещё на штыке: не опускаем лопату до самого выпуска
      const holdCargo = sandT >= 0 && sandT < SAND.release;
      const carryTarget = sandLoad > 0.05 || poopLoaded || eggLoaded || holdCargo ? 1 : 0;
      carryCur += (carryTarget - carryCur) * (1 - Math.exp(-dt * 11));
      if (Math.abs(carryCur - carryTarget) < 0.01) carryCur = carryTarget;
      blendPose(_restPos, _restQuat, POSE.idle, POSE.carry, carryCur);

      idleTime += dt;
      if (introT < 1) introT = Math.min(1, introT + dt / 0.42);
      if (swingT >= 0) {
        swingT += dt;
        if (swingT >= SHOVEL.duration) swingT = -1;
      }
      if (sandT >= 0) {
        sandT += dt;
        if (sandT >= SAND_DUR) sandT = -1;
      }
      if (digAnimT >= 0) {
        digAnimT += dt;
        if (digAnimT >= digDur) digAnimT = -1;
      }
      if (impactT >= 0) {
        impactT += dt;
        if (impactT >= impactDur) impactT = -1;
      }
      if (kickT >= 0) {
        kickT -= dt;
        if (kickT <= 0) kickT = -1;
      }
      if (hurtT >= 0) {
        hurtT -= dt;
        if (hurtT <= 0) hurtT = -1;
      }

      // --- Базовая поза и выбор ключевых поз под действие ---
      let poseA = REST;
      let poseB = REST;
      let blend = 0;
      smearK = -1;

      if (swingT >= 0) {
        const t = swingT;
        // Замах 0.15 с, рубящий спуск 0.09 с до hitTime, проводка 0.09 с, остаток на возврат
        const tWind = SHOVEL.hitTime - 0.09;
        const tHit = SHOVEL.hitTime;
        const tFollow = tHit + 0.09;
        if (t < tWind) {
          // Замах: лопата взлетает над головой, широкий штык развёрнут в камеру
          poseA = REST;
          poseB = POSE.windup;
          blend = easeOutCubic(clamp(t / tWind, 0, 1));
        } else if (t < tHit) {
          // Удар как молотом: широкий штык всей плоскостью падает сверху вниз перед лицом
          const k = clamp((t - tWind) / (tHit - tWind), 0, 1);
          poseA = POSE.windup;
          poseB = POSE.strike;
          blend = k * k;
          smearK = k;
        } else if (t < tFollow) {
          // Проводка после контакта: штык плашмя уходит ниже, вбивая цель в песок
          const k = easeOutCubic(clamp((t - tHit) / (tFollow - tHit), 0, 1));
          poseA = POSE.strike;
          poseB = POSE.strikeLow;
          blend = k;
          smearK = 1;
        } else {
          // Возврат в стойку
          const k = easeInOut(clamp((t - tFollow) / (SHOVEL.duration - tFollow), 0, 1));
          poseA = POSE.strikeLow;
          poseB = REST;
          blend = k;
        }
      } else if (sandT >= 0) {
        const t = sandT;
        // Замах занимает первые 0.08 с; последние 0.08 с до выпуска — разгон вперёд,
        // и ровно на SAND.release (0.16 с) поза приходит в throwFling, откуда сходит груз.
        // Раньше на 0.16 с лопата ещё стояла в замахе, а хлёст шёл уже после выпуска.
        const tWind = SAND.release - 0.08;
        if (t < tWind) {
          // Замах: лопата с грузом уходит вправо-вниз, штык остаётся виден
          poseA = REST;
          poseB = POSE.throwWind;
          blend = easeOutCubic(clamp(t / tWind, 0, 1));
        } else if (t < SAND.release) {
          // Разгон: плавно начинаем и резко разгоняем штык вперёд к моменту выпуска
          poseA = POSE.throwWind;
          poseB = POSE.throwFling;
          const k = clamp((t - tWind) / (SAND.release - tWind), 0, 1);
          blend = k * k;
        } else if (t < SAND.throwFling) {
          // Выпуск и доводка: штык продолжает вперёд-влево-вверх, кисть прокручивает его ребром
          poseA = POSE.throwFling;
          poseB = POSE.throwSnap;
          blend = easeOutCubic(clamp((t - SAND.release) / (SAND.throwFling - SAND.release), 0, 1));
        } else if (t < SAND.throwFollow) {
          // Проводка влево-вниз, чтобы движение читалось как бросок, а не рывок
          poseA = POSE.throwSnap;
          poseB = POSE.throwFollow;
          blend = easeInOut(clamp((t - SAND.throwFling) / (SAND.throwFollow - SAND.throwFling), 0, 1));
        } else {
          poseA = POSE.throwFollow;
          poseB = REST;
          blend = easeInOut(clamp((t - SAND.throwFollow) / (SAND_DUR - SAND.throwFollow), 0, 1));
        }
      } else if (digAnimT >= 0) {
        const d = clamp(digAnimT / digDur, 0, 1);
        if (d < 0.28) {
          poseA = REST;
          poseB = POSE.digUp;
          blend = easeInOut(d / 0.28);
        } else if (d < 0.62) {
          poseA = POSE.digUp;
          poseB = POSE.digDown;
          blend = easeInOut((d - 0.28) / 0.34);
        } else {
          poseA = POSE.digDown;
          poseB = REST;
          blend = easeInOut((d - 0.62) / 0.38);
        }
      }

      blendPose(_pos, _qa, poseA, poseB, blend);

      // --- Дыхание, шаг, покачивание от мыши ---
      const bobX = Math.cos(bobPhase * 0.5) * 0.012 * speedFactor + Math.sin(idleTime * 1.25) * 0.003;
      const bobY = Math.abs(Math.sin(bobPhase)) * 0.02 * speedFactor + Math.sin(idleTime * 1.7) * 0.004;
      const walkRoll = Math.sin(bobPhase) * 0.02 * speedFactor;
      const tremble = Math.sin(idleTime * 46) * 0.004 * lowHealth;

      _pos.x += -bobX - swayX * 0.0008 + tremble;
      _pos.y += bobY + swayY * 0.0006;
      _pos.z += swayY * 0.0002;

      _euler.set(
        swayY * 0.0003 + Math.sin(idleTime * 1.1) * 0.008 + tremble * 0.6,
        -swayX * 0.0007 + Math.sin(idleTime * 0.7) * 0.012,
        walkRoll + Math.sin(idleTime * 1.2) * 0.01 - swayX * 0.0007,
        'XYZ',
      );
      _twist.setFromEuler(_euler);
      _qa.multiply(_twist);

      // Выход из-за кадра в начале смены
      if (introT < 1) {
        const e = easeOutCubic(clamp(introT, 0, 1));
        _pos.y -= (1 - e) * 0.38;
        _pos.x += (1 - e) * 0.14;
        _euler.set((1 - e) * 0.2, 0, -(1 - e) * 0.3, 'XYZ');
        _twist.setFromEuler(_euler);
        _qa.multiply(_twist);
      }

      // Отдача от удара
      if (impactT >= 0) {
        const k = 1 - impactT / impactDur;
        _pos.y += Math.sin(impactT * 115) * 0.02 * k * impactAmp;
        _pos.z += Math.cos(impactT * 92) * 0.02 * k * impactAmp;
        _euler.set(-Math.sin(impactT * 84) * 0.06 * k * impactAmp, 0, Math.sin(impactT * 124) * 0.05 * k * impactAmp, 'XYZ');
        _twist.setFromEuler(_euler);
        _qa.multiply(_twist);
      }

      // QTE-уворот: лопата на миг оседает вниз и в сторону
      if (kickT >= 0) {
        const k = 1 - kickT / 0.24;
        const s = Math.sin(k * Math.PI);
        _pos.y -= 0.1 * s;
        _pos.x -= 0.07 * s;
        _euler.set(0.1 * s, 0, 0.15 * s, 'XYZ');
        _twist.setFromEuler(_euler);
        _qa.multiply(_twist);
      }

      // Укус: лопата резко проседает, выворачивается и долго дрожит в руках
      if (hurtT >= 0) {
        const k = 1 - hurtT / 0.62;
        const s = Math.sin(Math.min(1, k * 1.25) * Math.PI);
        // Дрожь входит с нуля за первые ~0.1 с, иначе лопата дёргается в самом кадре укуса
        const shake = Math.sin(hurtT * 78) * Math.exp(-k * 2.2) * Math.min(1, k * 6);
        _pos.y -= 0.16 * s + shake * 0.025;
        _pos.x += 0.1 * s + shake * 0.05;
        _pos.z += 0.1 * s;
        _euler.set((0.42 * s + shake * 0.09) * 1, 0, (-0.38 * s + shake * 0.12), 'XYZ');
        _twist.setFromEuler(_euler);
        _qa.multiply(_twist);
      }

      // Контратака: короткий доворот лопаты, будто только что влепил плашмя
      if (counterT >= 0) {
        const s = Math.sin(clamp(counterT / 0.24, 0, 1) * Math.PI);
        _euler.set(0, -0.2 * s, 0.16 * s, 'XYZ');
        _twist.setFromEuler(_euler);
        _qa.multiply(_twist);
      }


      // Наполнение штыка песком: куча держится на штыке весь замах и слетает в момент выпуска
      const postRelease = sandT >= SAND.release;
      const heapTarget = postRelease ? 0 : sandLoad;
      if (postRelease) heapScale = 0;
      else {
        heapScale += (heapTarget - heapScale) * (1 - Math.exp(-dt * 14));
        if (Math.abs(heapScale - heapTarget) < 0.01) heapScale = heapTarget;
      }

      // Вход в действие из прошлой позы: коротко гасим скачок, если действие прервало другое
      if (blendT < 1) {
        if (dt > 0) blendT = Math.min(1, blendT + dt / BLEND_IN);
        else blendT = 0;
        const e = blendT * blendT * (3 - 2 * blendT);
        _tgtPos.copy(_pos);
        _pos.lerpVectors(_fromPos, _tgtPos, e);
        _tgtQuat.copy(_qa);
        _qa.slerpQuaternions(_fromQuat, _tgtQuat, e);
      }
      _lastPos.copy(_pos);
      _lastQuat.copy(_qa);

      if (state.noSmear) smearK = -1;
      return {
        pos: _pos,
        quat: _qa,
        smearK,
        heapScale,
        poopLoaded,
        stinkT,
        idleTime,
      };
    },
  };
}