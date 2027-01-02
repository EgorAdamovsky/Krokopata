import * as THREE from 'three';
import { ARENA, clamp, lerp, easeInOut, easeOutCubic, SHOVEL, SAND } from '../config.js';
import {
  QTE_DODGE_T, KNOCK, KNOCK_AIR, HIT_T, knockAt, RAG, GETUP_T0, GETUP_DUR, RAG_REST, RAG_LINKS,
} from './knock.js';
import { AV_SELFIE_POSES, SELFIE_POSES, mirrorSelfiePose } from './selfiePoses.js';

const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const bump = (x, a, b, c, d) => sstep(a, b, x) * (1 - sstep(c, d, x));

/**
 * Контроллер процедурной анимации модели героя: походка, присед, замах и удар лопатой,
 * бросок и копание, груз на штыке, перелаз, QTE-уворот и контратака, селфи-позы, гибель,
 * рэгдолл от укуса и подъём на ноги. Геометрия и материалы живут в friend.js (createAvatar).
 * rig - ссылки на узлы модели и вспомогательные функции (IK руки, точка жерди).
 */
export function createHeroAnimator(rig) {
  const {
    scene, root, upper, head, armL, armR, legL, legR, headLamp, lampLight, lampLensMat,
    dmg1, dmg2, faceDmg, avatarEgg, bloodPool, shovel, loadSand, loadPoop, AV_BASE, SHOVEL_K,
    solveArm, railPoint, worldToUpper,
  } = rig;
  const UP = new THREE.Vector3(0, 1, 0);
  const DOWN = new THREE.Vector3(0, -1, 0);
  const _ikRail = new THREE.Vector3();
  const _ikTmpQ = new THREE.Quaternion();

  let moveK = 0;
  let carryCurA = 0;
  let sandHeapCur = 0;
  let armLZ = -0.1;
  let armLE = 0.45;
  let tiltZ = 0;
  let deathSide = 1;
  let climbCur = 0;
  let idleCur = 0;
  let clutchCur = 0;
  // Боевая стойка «лопата наготове» и победный подъём лопаты (только для трейлера)
  let readyCur = 0;
  let cheerCur = 0;
  // Селфи-режим: плавный вход в позу у спящего крокодила
  let selfieCur = 0;
  // Свободные руки в селфи-беге (когда герой не в позе): лопаты в руках нет
  let selfieFreeCur = 0;
  // Смена селфи-позы на ходу тоже идёт переходом из прошлой позы, а не скачком
  const SELFIE_MIX_T = 0.26;
  let sfPoseKey = '';
  let sfFromKey = '';
  let sfMixT = 1;
  // Смешивание двух таблиц селфи-позы: массивы и числа переходят плавно
  const sfMixPose = (a, b, k) => {
    const vecA = (key) => (a[key] && a[key].length ? a[key] : [0, 0, 0]);
    const vecB = (key) => (b[key] && b[key].length ? b[key] : [0, 0, 0]);
    const mixArr = (va, vb) => {
      const n = Math.max(va.length, vb.length);
      const o = new Array(n);
      for (let i = 0; i < n; i++) {
        const x = i < va.length ? va[i] : vb[i];
        const y = i < vb.length ? vb[i] : va[i];
        o[i] = x + (y - x) * k;
      }
      return o;
    };
    const out = { ...b };
    for (const key of ['u', 'h', 'off']) out[key] = mixArr(vecA(key), vecB(key));
    for (const key of ['lh', 'rh', 'lp', 'rp', 'LL', 'LR']) {
      if (a[key] && b[key]) out[key] = mixArr(a[key], b[key]);
    }
    for (const key of ['yaw', 'pitch', 'roll', 'lookK']) {
      const va = a[key] || 0;
      const vb = b[key] || 0;
      if (va !== 0 || vb !== 0) out[key] = va + (vb - va) * k;
    }
    return out;
  };
  const _sfTarget = new THREE.Vector3();
  const _sfInv = new THREE.Quaternion();
  const _sfQuat = new THREE.Quaternion();
  const _sfHeadPos = new THREE.Vector3();
  const _sfHeadQ = new THREE.Quaternion();
  const _sfDir = new THREE.Vector3();
  const _sfZero = [0, 0, 0];
  // Веса ног на IK, копания и броска: плавный вход/выход без рывков
  let ikCur = 0;
  let digCur = 0;
  let throwCur = 0;
  // Поза левой руки «схватился за живот»: перебивает хват за черенок во время укуса
  const _bellyS = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.95, 0, 0.68, 'XYZ'));
  const _bellyE = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.7, 0, 0, 'XYZ'));

  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  // Позы лопаты в координатах корпуса: верх в +Y, лицо героя в -Z, право в +X.
  // Каждая поза задана точкой правого хвата (G — центр правой ладони на D-рукояти),
  // направлением черенка к штыку (D) и нормалью лица штыка (N). Так лопата ставится
  // точно в кисти: обе руки в пределах досягаемости, черенок и штык не проходят через
  // голову и грудь, а левая кисть держится за черенок в 0.1265 м выше правой.
  // Хват во всех позах вынесен вперёд за грудь (z <= -0.22): тогда запястье (оно
  // отводится от ладони к плечу на 0.115 м) не заходит внутрь корпуса, а черенок
  // обходит торс и голову сбоку/спереди. При правке поз проверять пересечения с телом
  // (торс y 0..0.58, полуширина 0.215..0.25, полуглубина 0.135..0.145; голова/кепка выше).
  const AV_GRIP = new THREE.Vector3(0, -1.03, 0);
  const AV_GRIP_L = new THREE.Vector3(0, -0.80, 0);
  const avPoseG = (gx, gy, gz, dx, dy, dz, nx, ny, nz) => {
    const d = new THREE.Vector3(dx, dy, dz).normalize();
    const pos = new THREE.Vector3(gx, gy, gz).addScaledVector(d, -AV_GRIP.y * SHOVEL_K);
    const z = new THREE.Vector3(nx, ny, nz);
    z.addScaledVector(d, -z.dot(d)).normalize();
    const x = new THREE.Vector3().crossVectors(d, z);
    return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, d, z)) };
  };
  const AV = {
    // Покой: лопата перед собой справа, штык торчит вверх перед правым плечом
    rest: avPoseG(0.11, 0.11, -0.32, -0.06, 0.95, -0.22, 0.15, 0.3, -0.94),
    // Груз на штыке: тяжёлая лопата наискось — черенок уходит вверх-влево-вперёд, штык с песком
    // или говном висит перед героем лицом к оператору, а не стоит палкой вертикально.
    // Корпус и ноги при этом проседают и отводят вес назад (см. carryK ниже)
    carry: avPoseG(0.06, 0.10, -0.27, -0.42, 0.64, -0.64, 0.55, 0.60, 0.57),
    // Замах: обе руки перед грудью, черенок занесён вверх-вправо-назад, штык над правым
    // плечом плашмя (лицо смотрит вперёд-вверх). Дальше штык идёт строго в плоскости удара:
    // нормаль считается из направления черенка (0, d.z, -d.y), без разворота по X.
    // Раньше хват стоял в груди (z -0.06) и черенок с кистями проходили сквозь корпус
    windup: avPoseG(0.07, 0.22, -0.33, 0.24, 0.87, 0.40, 0, 0.40, -0.87),
    // Верх дуги: штык над головой, черенок почти вертикально, лицо штыка смотрит вперёд
    over: avPoseG(0.12, 0.22, -0.24, 0.04, 0.93, -0.36, 0, -0.36, -0.93),
    // Контакт: черенок выброшен вперёд-вниз, штык падает сверху плашмя на цель перед героем
    // (как молот, а не тычок копьём): лицо штыка смотрит вниз-вперёд, плоскостью по морде
    strike: avPoseG(0.06, 0.26, -0.25, 0.04, -0.32, -0.946, 0, -0.946, 0.32),
    // Проводка: штык дожимает вниз-вперёд до песка, плоскость остаётся развёрнутой по ходу
    follow: avPoseG(0.05, 0.16, -0.23, 0.02, -0.42, -0.907, 0, -0.907, 0.42),
    // Копание: обе руки на черенке, корпус наклонён вперёд. Вверху штык с песком поднят
    // перед героем на уровне пояса лицом вверх, внизу черенок уходит вниз-вперёд и штык режет песок
    digUp: avPoseG(0.07, 0.31, -0.25, 0.02, 0.0, -1.0, 0, 1, 0),
    digDown: avPoseG(0.05, 0.26, -0.25, -0.03, -0.38, -0.92, 0, 0.92, -0.38),
    // Перелаз: лопата поднята в правой руке над плечом, штык выше головы и не цепляет забор
    climb: avPoseG(0.15, 0.34, -0.33, 0.02, 0.95, -0.25, 0.2, 0.2, -0.95),
    // Бросок груза, как совковый бросок песка снизу-сбоку: замах отводит лопату с грузом
    // вправо-вниз к правому бедру (штык перед героем справа, лицом вверх), разгон выбрасывает
    // её вперёд и ровно на 0.16 с (SAND.release) штык вытолкнут вперёд перед героем, груз
    // сходит вперёд; доводка поднимает штык вперёд-вверх, проводка опускает его и возвращает в стойку.
    // Замах: хват у правого бедра, черенок наискось вперёд-вправо, лицо штыка вверх-к оператору
    throwWind: avPoseG(0.24, 0.02, -0.26, 0.38, 0.10, -0.92, 0.35, 0.90, 0.25),
    // Выпуск на 0.16 с: руки вытолкнуты вперёд на уровне груди, черенок вперёд с наклоном вниз,
    // штык перед героем лицом вверх-вперёд — груз слетает вперёд с лица штыка
    throwFling: avPoseG(0.02, 0.44, -0.46, -0.14, -0.12, -0.983, 0, 0.98, -0.18),
    // Доводка: руки по инерции выносят черенок ещё выше вперёд-вправо, штык над линией глаз
    // перед героем, лицом вверх-к камере — лопата не заслоняет героя и не тычет горизонтально
    throwSnap: avPoseG(0.16, 0.34, -0.44, -0.05, 0.52, -0.85, 0.20, 0.85, 0.50),
    // Проводка: лопата опускается вперёд-вправо лицом вверх и плавно возвращается в стойку
    throwFollow: avPoseG(0.12, 0.10, -0.32, -0.14, 0.22, -0.96, 0.15, 0.90, 0.30),
    // Победа: лопата поднята высоко над головой, как кубок
    cheer: avPoseG(0.16, 0.48, -0.28, -0.05, 0.96, -0.27, 0.2, 0.2, -0.95),
    // Уворот вправо: герой уходит в бок и вскидывает лопату поперёк груди, штыком над левым плечом
    dodge: avPoseG(0.06, 0.2, -0.32, -0.42, 0.84, 0.3, 0.45, 0.35, -0.82),
    // Уворот влево: лопата остаётся справа и задирается вверх для противовеса
    dodgeL: avPoseG(0.10, 0.16, -0.30, 0.34, 0.88, 0.14, -0.5, 0.3, -0.8),
  };
  // Боевая стойка и рубящий удар идут по тем же позам: замах, верх дуги, контакт, проводка
  const AV_SW = { windup: AV.windup, over: AV.over, strike: AV.strike, follow: AV.follow };
  const _avGripA = new THREE.Vector3();
  const _avGripB = new THREE.Vector3();
  const _avGripM = new THREE.Vector3();
  const _avAxis = new THREE.Vector3();
  const _avPos = new THREE.Vector3();
  const _avQuat = new THREE.Quaternion();
  const _avPosB = new THREE.Vector3();
  const _avQuatB = new THREE.Quaternion();
  // Довести текущую позу лопаты до pose на долю tt по хвату: хват едет по прямой между
  // старым и новым положением правой ладони, кватернион доворачивается slerp-ом, а начало
  // черенка пересчитывается из хвата. При обычном lerp(pos) начало черенка (оно на 0.57 м
  // ниже хвата) описывает дугу и проезжает через корпус.
  const avGripTo = (pose, tt) => {
    _avGripA.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(_avQuat).add(_avPos);
    _avGripB.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(pose.quat).add(pose.pos);
    _avGripA.lerp(_avGripB, tt);
    _avQuat.slerp(pose.quat, tt);
    _avAxis.set(0, 1, 0).applyQuaternion(_avQuat);
    _avPos.copy(_avGripA).addScaledVector(_avAxis, -AV_GRIP.y * SHOVEL_K);
  };
  const _avHand = new THREE.Vector3();
  const _avHandL = new THREE.Vector3();
  const _avIkS = new THREE.Quaternion();
  const _avIkE = new THREE.Quaternion();
  const _avProcS = new THREE.Quaternion();
  const _avProcE = new THREE.Quaternion();
  const _avProcW = new THREE.Quaternion();
  const _avIkW = new THREE.Quaternion();
  const _avRootPos = new THREE.Vector3();
  const _avRootQ = new THREE.Quaternion();
  const _avRailAxis = new THREE.Vector3();
  const _avIdQ = new THREE.Quaternion();
  const _avEuler = new THREE.Euler();
  // Центр тяжести модели чуть выше таза: вокруг него крутим героя в полёте от укуса,
  // чтобы при кувырке он не уходил головой в песок
  const _avDeathOff = new THREE.Vector3();

  // ------------------------------------------------------------
  //  НОГИ НА IK: стопы стоят на песке, колени сгибаются сами
  // ------------------------------------------------------------
  // Бедро 0.38 и голень 0.32 (friend.js), щиколотка на высоте 0.115: подошва ровно на песке.
  // Двухзвенный решатель в локальных координатах root: таз опускается на py, ноги сами
  // подгибаются под него, а подошвы остаются на месте и не проваливаются и не скользят.
  const LEG_L1 = 0.38;
  const LEG_L2 = 0.32;
  const ANKLE_Y = 0.115;
  const _legHip = new THREE.Vector3();
  const _legDir = new THREE.Vector3();
  const _legPole = new THREE.Vector3();
  const _legKnee = new THREE.Vector3();
  const _legY = new THREE.Vector3();
  const _legZ = new THREE.Vector3();
  const _legX = new THREE.Vector3();
  const _legShin = new THREE.Vector3();
  const _legMat = new THREE.Matrix4();
  const _legQHip = new THREE.Quaternion();
  const _legQKnee = new THREE.Quaternion();
  const _legQDes = new THREE.Quaternion();
  const _legQTmp = new THREE.Quaternion();
  const _legQE = new THREE.Euler();
  const _legFootL = new THREE.Vector3();
  const _legFootR = new THREE.Vector3();
  const _legRootQ = new THREE.Quaternion();
  const _legRootInv = new THREE.Quaternion();
  const _legRootPos = new THREE.Vector3();
  // target - точка щиколотки в локальных координатах root, w - вес IK (0..1)
  const solveLegIK = (leg, sideSign, target, footYaw, w) => {
    const hip = leg.hip;
    _legHip.copy(hip.position);
    _legDir.copy(target).sub(_legHip);
    let d = _legDir.length();
    if (d < 0.0001) {
      _legDir.set(0, -1, 0);
      d = 0.0001;
    } else {
      _legDir.multiplyScalar(1 / d);
    }
    const maxD = LEG_L1 + LEG_L2 - 0.006;
    const minD = Math.abs(LEG_L1 - LEG_L2) + 0.04;
    d = clamp(d, minD, maxD);
    const a = (LEG_L1 * LEG_L1 - LEG_L2 * LEG_L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, LEG_L1 * LEG_L1 - a * a));
    // Полюс колена: вперёд (лицо героя -Z) и чуть наружу, чтобы колени не сходились в приседе
    _legPole.set(0.2 * sideSign, 0, -1);
    _legPole.addScaledVector(_legDir, -_legPole.dot(_legDir));
    if (_legPole.lengthSq() < 1e-6) _legPole.set(0, 0, -1);
    _legPole.normalize();
    _legKnee.copy(_legHip).addScaledVector(_legDir, a).addScaledVector(_legPole, h);
    // Голень: направление от колена к цели. Колено - шарнир вокруг локальной X, поэтому
    // базу бедра строим так, чтобы плоскость сгиба (таз - колено - цель) была её плоскостью YZ:
    // иначе цель сбоку от бедра недостижима и стопа промахивается мимо песка.
    _legShin.copy(target).sub(_legKnee);
    if (_legShin.lengthSq() < 1e-8) _legShin.set(0, -1, 0);
    else _legShin.normalize();
    _legY.copy(_legHip).sub(_legKnee).normalize();
    // Ось шарнира: перпендикуляр к плоскости сгиба (от таза к цели и от колена к цели).
    // Порядок векторов даёт +X (как у процедурного бедра): с прежним dir × shin фрейм
    // был развёрнут на 180° вокруг Y, и при смешивании IK с процедурной позой (ikCur
    // между 0 и 1) нога выкручивалась через бок, а стопа ныряла в песок.
    _legX.crossVectors(_legShin, _legDir);
    if (_legX.lengthSq() < 1e-8) _legX.crossVectors(_legPole, _legY);
    if (_legX.lengthSq() < 1e-8) _legX.set(1, 0, 0);
    _legX.normalize();
    _legZ.crossVectors(_legX, _legY).normalize();
    _legMat.makeBasis(_legX, _legY, _legZ);
    _legQHip.setFromRotationMatrix(_legMat);
    // Голень в системе бедра: угол сгиба колена вокруг локальной X
    _legQTmp.copy(_legQHip).invert();
    _legShin.applyQuaternion(_legQTmp);
    const kneeAngle = Math.atan2(-_legShin.z, -_legShin.y);
    _legQKnee.setFromEuler(_legQE.set(kneeAngle, 0, 0, 'XYZ'));
    // Стопа остаётся горизонтально на песке, с небольшим разворотом носка наружу
    _legQDes.setFromEuler(_legQE.set(0, footYaw, 0, 'XYZ'));
    _legQTmp.copy(_legQHip).multiply(_legQKnee).invert().multiply(_legQDes);
    if (w >= 0.999) {
      hip.quaternion.copy(_legQHip);
      leg.knee.quaternion.copy(_legQKnee);
      leg.foot.quaternion.copy(_legQTmp);
    } else {
      hip.quaternion.slerp(_legQHip, w);
      leg.knee.quaternion.slerp(_legQKnee, w);
      leg.foot.quaternion.slerp(_legQTmp, w);
    }
  };

  // Части тела, оторванные крокодилами: каждая становится самостоятельным объектом сцены
  // и по дуге летит в пасть тому, кто укусил, а затем уменьшается и исчезает в челюстях.
  const deathChunks = new Map();
  const AV_PART_NODE = {
    armL: () => armL.shoulder,
    armR: () => armR.shoulder,
    legL: () => legL.hip,
    legR: () => legR.hip,
    head: () => head,
    torso: () => root,
  };
  const _chunkP = new THREE.Vector3();
  const _chunkQ = new THREE.Quaternion();
  const _chunkE = new THREE.Euler();
  let chunkSeed = 0;

  const restoreChunks = () => {
    for (const [name, ch] of deathChunks) {
      const node = ch.node;
      if (ch.parent) {
        ch.parent.add(node);
        node.position.copy(AV_BASE[name]);
        node.rotation.set(0, 0, name === 'armL' ? -0.1 : 0);
      } else {
        node.position.set(0, 0, 0);
        node.rotation.set(0, 0, 0);
      }
      node.scale.copy(ch.startS);
      node.quaternion.setFromEuler(node.rotation);
      node.visible = true;
    }
    deathChunks.clear();
  };

  const updateChunks = (parts) => {
    const want = new Set();
    for (const part of parts || []) {
      const name = part.name;
      if (!AV_PART_NODE[name]) continue;
      want.add(name);
      let ch = deathChunks.get(name);
      if (!ch) {
        const node = AV_PART_NODE[name]();
        chunkSeed += 1.7;
        if (name === 'torso') {
          ch = { name, node, parent: null, start: node.position.clone(), startQ: node.quaternion.clone(), startS: node.scale.clone(), seed: chunkSeed };
        } else {
          root.updateMatrixWorld(true);
          node.getWorldPosition(_chunkP);
          node.getWorldQuaternion(_chunkQ);
          ch = { name, node, parent: node.parent, start: _chunkP.clone(), startQ: _chunkQ.clone(), startS: node.scale.clone(), seed: chunkSeed };
          scene.attach(node);
        }
        deathChunks.set(name, ch);
      }
      const node = ch.node;
      const age = Math.max(0, part.age || 0);
      const eat = clamp(part.eat || 0, 0, 1);
      if (eat >= 0.999) {
        node.visible = false;
        continue;
      }
      const flyT = clamp(age / 0.24, 0, 1);
      const f = flyT < 0.5 ? 2 * flyT * flyT : 1 - Math.pow(-2 * flyT + 2, 2) / 2;
      const mx = Number.isFinite(part.x) ? part.x : ch.start.x;
      const my = Number.isFinite(part.y) ? part.y : ch.start.y;
      const mz = Number.isFinite(part.z) ? part.z : ch.start.z;
      node.visible = true;
      if (flyT < 1) {
        // Полёт от места отрыва к пасти по дуге с кувырком
        const arc = Math.sin(Math.PI * flyT) * (name === 'torso' ? 0.25 : 0.42);
        node.position.set(
          ch.start.x + (mx - ch.start.x) * f,
          ch.start.y + (my - ch.start.y) * f + arc,
          ch.start.z + (mz - ch.start.z) * f
        );
        _chunkE.set(flyT * 5.2 * (Math.sin(ch.seed * 3.1) >= 0 ? 1 : -1), flyT * 2.4, flyT * 3.1);
        _chunkQ.setFromEuler(_chunkE);
        node.quaternion.copy(ch.startQ).multiply(_chunkQ);
        node.scale.copy(ch.startS).multiplyScalar(1 - 0.1 * eat);
      } else {
        // В пасти: болтается в челюстях и по мере проглатывания уходит в них, тая в размере
        const wob = 1 - eat;
        const s = age * 26 + ch.seed;
        node.position.set(
          mx + Math.sin(s) * 0.09 * wob,
          my + Math.sin(s * 1.3 + 1.1) * 0.07 * wob,
          mz + Math.cos(s * 0.9) * 0.09 * wob
        );
        _chunkE.set(
          Math.sin(s * 1.1) * 0.45 * wob,
          Math.sin(s * 0.8) * 0.4 * wob,
          Math.sin(s * 1.4 + 0.5) * 0.5 * wob + (name === 'torso' ? 0.4 * wob : 0)
        );
        _chunkQ.setFromEuler(_chunkE);
        node.quaternion.copy(ch.startQ).multiply(_chunkQ);
        node.scale.copy(ch.startS).multiplyScalar(Math.max(0.02, 1 - 0.93 * eat));
      }
    }
    // Если игра сбросила части без reset(), вернуть пропавшие на место
    if (deathChunks.size > want.size) {
      for (const [name, ch] of [...deathChunks]) {
        if (want.has(name)) continue;
        const node = ch.node;
        if (ch.parent) {
          ch.parent.add(node);
          node.position.copy(AV_BASE[name]);
          node.rotation.set(0, 0, name === 'armL' ? -0.1 : 0);
        } else {
          node.position.set(0, 0, 0);
          node.rotation.set(0, 0, 0);
        }
        node.scale.copy(ch.startS);
        node.quaternion.setFromEuler(node.rotation);
        node.visible = true;
        deathChunks.delete(name);
      }
    }
  };

  // ------------------------------------------------------------
  //  РЭГДОЛЛ ГЕРОЯ (см. RAG/RAG_REST/RAG_LINKS выше)
  // ------------------------------------------------------------
  const RAG_N = RAG_REST.length;
  const ragP = RAG_REST.map((r) => ({
    x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0,
    im: 1 / r[3], m: r[3], r: r[4], lx: r[0], ly: r[1], lz: r[2], ph: 0,
  }));
  let ragActive = false;
  let ragDeath = false;
  let ragBlend = 0;
  let ragPrevT = -1;
  let ragTime = 0;
  const _ragMat = new THREE.Matrix4();
  const _ragRootQ = new THREE.Quaternion();
  const _ragRootPos = new THREE.Vector3();
  const _ragInvQ = new THREE.Quaternion();
  const _ragIdQ = new THREE.Quaternion();
  const _ragQA = new THREE.Quaternion();
  const _ragQHead = new THREE.Quaternion();
  const _ragQShL = new THREE.Quaternion();
  const _ragQElL = new THREE.Quaternion();
  const _ragQShR = new THREE.Quaternion();
  const _ragQElR = new THREE.Quaternion();
  const _ragQHipL = new THREE.Quaternion();
  const _ragQKnL = new THREE.Quaternion();
  const _ragQHipR = new THREE.Quaternion();
  const _ragQKnR = new THREE.Quaternion();
  const _ragV1 = new THREE.Vector3();
  const _ragV2 = new THREE.Vector3();
  const _ragV3 = new THREE.Vector3();
  const _ragV4 = new THREE.Vector3();
  const _ragV5 = new THREE.Vector3();

  // Один подшаг: силы, интегрирование, связи PBD, песок. Скорости хранятся в м/с,
  // поэтому размер подшага может меняться (слоу-мо, стоп-кадры, пропуски кадров),
  // а тело не разгоняется от смены dt.
  const ragSubStep = (hs, flail) => {
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      // px/py/pz - позиция на начало подшага: по ней потом считается новая скорость
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
      p.vy -= RAG.g * hs;
      // В полёте конечности трепыхаются: по кистям и стопам бьёт знакопеременная сила,
      // поэтому руки и ноги реально дрыгаются, а не летит колода. На песке сила гаснет.
      if (flail > 0 && (i === 5 || i === 8 || i === 11 || i === 14)) {
        const air = p.y > p.r + 0.04 ? 1 : 0.12;
        const f = flail * air * hs;
        p.vx += Math.sin(ragTime * 11.3 + p.ph) * f;
        p.vy += Math.cos(ragTime * 8.7 + p.ph * 1.7) * f * 0.8;
        p.vz += Math.sin(ragTime * 13.1 + p.ph * 0.6) * f;
      }
      p.x += p.vx * hs;
      p.y += p.vy * hs;
      p.z += p.vz * hs;
    }
    for (let it = 0; it < RAG.iters; it++) {
      for (let k = 0; k < RAG_LINKS.length; k++) {
        const L = RAG_LINKS[k];
        const a = ragP[L[0]];
        const b = ragP[L[1]];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 1e-10) continue;
        const d = Math.sqrt(d2);
        let target;
        if (L[4] === undefined) {
          target = L[2];
        } else {
          // ограничитель сгиба сустава: конец конечности не ближе min и не дальше max
          if (d >= L[4] && d <= L[5]) continue;
          target = d < L[4] ? L[4] : L[5];
        }
        const diff = ((d - target) / d) * L[3];
        const wa = a.im;
        const wb = b.im;
        const ws = wa + wb;
        const ka = diff * (wa / ws);
        const kb = diff * (wb / ws);
        a.x += dx * ka; a.y += dy * ka; a.z += dz * ka;
        b.x -= dx * kb; b.y -= dy * kb; b.z -= dz * kb;
      }
      for (let i = 0; i < RAG_N; i++) {
        const p = ragP[i];
        if (p.y < p.r) p.y = p.r;
      }
    }
    // Новые скорости - по фактическому смещению за подшаг (с учётом связей).
    // Контакт с песком: отскок при жёстком ударе и трение по касательной.
    const keep = Math.exp(-RAG.fricK * hs);
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      const vx = (p.x - p.px) / hs;
      const vy = (p.y - p.py) / hs;
      const vz = (p.z - p.pz) / hs;
      if (p.y <= p.r + 0.03) {
        p.vy = vy < 0 ? (-vy > RAG.bounceMin ? -vy * RAG.rest : 0) : vy * keep;
        p.vx = vx * keep;
        p.vz = vz * keep;
      } else {
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
      }
    }
    ragTime += hs;
  };

  // Шаг рэгдолла на h секунд игрового времени (мелкими подшагами) и привязка
  // горизонтального центра масс к точке героя (st.x, st.z).
  const ragStep = (h, st, isDeath) => {
    if (!(h > 0)) return;
    const dtSim = Math.min(h, 0.05);
    const n = Math.max(1, Math.ceil(dtSim / RAG.sub));
    const hs = dtSim / n;
    for (let s = 0; s < n; s++) ragSubStep(hs, isDeath ? RAG.flailDeath : RAG.flailHit);
    let cmx = 0;
    let cmz = 0;
    let mw = 0;
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      cmx += p.x * p.m;
      cmz += p.z * p.m;
      mw += p.m;
    }
    const ox = st.x - cmx / mw;
    const oz = st.z - cmz / mw;
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      p.x += ox;
      p.z += oz;
    }
  };

  // Старт рэгдолла из стойки в точке удара: скорость центра масс, кувырок через спину
  // вокруг оси поперёк удара, закрутка на бок и рысканье, отдельный толчок конечностям.
  const ragInit = (st, isDeath) => {
    const yaw = st.yaw || 0;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    let dx = st.hitDirX || 0;
    let dz = st.hitDirZ || 0;
    const dl = Math.hypot(dx, dz);
    if (dl > 0.001) {
      dx /= dl;
      dz /= dl;
    } else {
      // без направления удара по умолчанию отбрасывает спиной назад
      dx = sy;
      dz = cy;
    }
    const side = st.hitSide || (Math.random() < 0.5 ? -1 : 1);
    const rollSide = isDeath ? st.deathSide || side : side;
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      p.x = st.x + p.lx * cy + p.lz * sy;
      p.y = p.ly;
      p.z = st.z - p.lx * sy + p.lz * cy;
      p.vx = 0; p.vy = 0; p.vz = 0;
      p.ph = Math.random() * Math.PI * 2;
    }
    let cmx = 0;
    let cmy = 0;
    let cmz = 0;
    let mw = 0;
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      cmx += p.x * p.m;
      cmy += p.y * p.m;
      cmz += p.z * p.m;
      mw += p.m;
    }
    cmx /= mw; cmy /= mw; cmz /= mw;
    const spin = (isDeath ? 12.0 : 11.0) + Math.random() * 3.0;
    const roll = rollSide * ((isDeath ? 1.5 : 1.1) + Math.random() * 1.8);
    const yawW = (Math.random() - 0.5) * (isDeath ? 3.2 : 2.4);
    // ось кувырка через спину: cross(UP, dir) = (dz, 0, -dx)
    const wx = dz * spin + dx * roll;
    const wy = yawW;
    const wz = -dx * spin + dz * roll;
    const v0x = dx * KNOCK.v0;
    const v0y = KNOCK.vy0;
    const v0z = dz * KNOCK.v0;
    // удар в спину: толчок по направлению удара для торса и разброс конечностей
    for (let i = 0; i < RAG_N; i++) {
      const p = ragP[i];
      const rx = p.x - cmx;
      const ry = p.y - cmy;
      const rz = p.z - cmz;
      p.vx = v0x + (wy * rz - wz * ry);
      p.vy = v0y + (wz * rx - wx * rz);
      p.vz = v0z + (wx * ry - wy * rx);
      const limb = i === 5 || i === 8 || i === 11 || i === 14;
      const mid = i === 4 || i === 7 || i === 10 || i === 13;
      if (limb || mid) {
        const amp = (limb ? 1 : 0.6) * (isDeath ? 4.0 : 2.9) * (0.5 + Math.random());
        p.vx += (Math.random() - 0.5) * 2 * amp + dx * amp * 0.4;
        p.vy += Math.random() * amp * 0.9 + 0.8;
        p.vz += (Math.random() - 0.5) * 2 * amp + dz * amp * 0.4;
      }
    }
    ragTime = 0;
    ragActive = true;
    ragDeath = isDeath;
    // Предролл в момент удара: к стоп-кадру тело уже дёрнулось и закрутилось,
    // а не замерло статуюй на месте укуса.
    const pre = RAG.preRoll;
    const n = Math.max(1, Math.ceil(pre / RAG.sub));
    const hs = pre / n;
    for (let s = 0; s < n; s++) ragSubStep(hs, isDeath ? RAG.flailDeath : RAG.flailHit);
  };

  // Перевод кости (частица from -> to) в локальный кватернион сустава: ось -Y группы
  // направляется вдоль кости; parentQ - локальный поворот родительского сустава.
  const ragLimbQ = (from, to, outQ, parentQ) => {
    const a = ragP[from];
    const b = ragP[to];
    _ragV4.set(b.x - a.x, b.y - a.y, b.z - a.z);
    if (_ragV4.lengthSq() < 1e-10) _ragV4.set(0, -1, 0);
    _ragV4.normalize().applyQuaternion(_ragInvQ);
    _ragQA.setFromUnitVectors(DOWN, _ragV4);
    outQ.copy(parentQ).invert().multiply(_ragQA);
  };

  // Расчёт позы рэгдолла в кватернионы суставов (без применения к скелету).
  const ragSolve = () => {
    const pel = ragP[0];
    const ch = ragP[1];
    const hd = ragP[2];
    // корпус: вверх от таза к груди, право от левого плеча к правому
    _ragV1.set(ragP[6].x - ragP[3].x, ragP[6].y - ragP[3].y, ragP[6].z - ragP[3].z);
    _ragV2.set(ch.x - pel.x, ch.y - pel.y, ch.z - pel.z);
    if (_ragV2.lengthSq() < 1e-10) _ragV2.set(0, 1, 0);
    _ragV2.normalize();
    _ragV1.addScaledVector(_ragV2, -_ragV1.dot(_ragV2));
    if (_ragV1.lengthSq() < 1e-10) _ragV1.set(1, 0, 0);
    _ragV1.normalize();
    _ragV3.crossVectors(_ragV1, _ragV2).normalize();
    _ragMat.makeBasis(_ragV1, _ragV2, _ragV3);
    _ragRootQ.setFromRotationMatrix(_ragMat);
    // начало координат root - на песке под тазом (в стойке таз на высоте 0.82)
    _ragRootPos.set(pel.x, pel.y, pel.z).addScaledVector(_ragV2, -0.82);
    _ragInvQ.copy(_ragRootQ).invert();

    // голова: +Y от шеи к макушке
    _ragV4.set(ch.x + _ragV2.x * 0.16, ch.y + _ragV2.y * 0.16, ch.z + _ragV2.z * 0.16);
    _ragV5.set(hd.x - _ragV4.x, hd.y - _ragV4.y, hd.z - _ragV4.z);
    if (_ragV5.lengthSq() < 1e-10) _ragV5.copy(_ragV2);
    _ragV5.normalize().applyQuaternion(_ragInvQ);
    _ragQHead.setFromUnitVectors(UP, _ragV5);

    // руки и ноги: плечо->локоть->кисть, бедро->колено->стопа
    ragLimbQ(3, 4, _ragQShL, _ragIdQ);
    ragLimbQ(4, 5, _ragQElL, _ragQShL);
    ragLimbQ(6, 7, _ragQShR, _ragIdQ);
    ragLimbQ(7, 8, _ragQElR, _ragQShR);
    ragLimbQ(9, 10, _ragQHipL, _ragIdQ);
    ragLimbQ(10, 11, _ragQKnL, _ragQHipL);
    ragLimbQ(12, 13, _ragQHipR, _ragIdQ);
    ragLimbQ(13, 14, _ragQKnR, _ragQHipR);
  };

  // Наложение позы рэгдолла на скелет. w < 1 - плавный переход от процедурной позы;
  // при смерти w = 1 и оторванные части не трогаем.
  const ragApply = (w, dead) => {
    ragSolve();
    if (dead) {
      // торс оторван и летит в пасть - весь root уже чужой, не перезаписываем
      if (deathChunks.has('torso')) return;
      root.position.copy(_ragRootPos);
      root.quaternion.copy(_ragRootQ);
      upper.quaternion.copy(_ragIdQ);
      if (!deathChunks.has('head')) head.quaternion.copy(_ragQHead);
      if (!deathChunks.has('armL')) {
        armL.shoulder.quaternion.copy(_ragQShL);
        armL.elbow.quaternion.copy(_ragQElL);
        armL.wrist.quaternion.copy(_ragIdQ);
      }
      if (!deathChunks.has('armR')) {
        armR.shoulder.quaternion.copy(_ragQShR);
        armR.elbow.quaternion.copy(_ragQElR);
        armR.wrist.quaternion.copy(_ragIdQ);
      }
      if (!deathChunks.has('legL')) {
        legL.hip.quaternion.copy(_ragQHipL);
        legL.knee.quaternion.copy(_ragQKnL);
        legL.foot.quaternion.copy(_ragIdQ);
      }
      if (!deathChunks.has('legR')) {
        legR.hip.quaternion.copy(_ragQHipR);
        legR.knee.quaternion.copy(_ragQKnR);
        legR.foot.quaternion.copy(_ragIdQ);
      }
      return;
    }
    const k = clamp(w, 0, 1);
    if (k >= 0.999) {
      root.position.copy(_ragRootPos);
      root.quaternion.copy(_ragRootQ);
      upper.quaternion.copy(_ragIdQ);
      head.quaternion.copy(_ragQHead);
      armL.shoulder.quaternion.copy(_ragQShL);
      armL.elbow.quaternion.copy(_ragQElL);
      armL.wrist.quaternion.copy(_ragIdQ);
      armR.shoulder.quaternion.copy(_ragQShR);
      armR.elbow.quaternion.copy(_ragQElR);
      armR.wrist.quaternion.copy(_ragIdQ);
      legL.hip.quaternion.copy(_ragQHipL);
      legL.knee.quaternion.copy(_ragQKnL);
      legL.foot.quaternion.copy(_ragIdQ);
      legR.hip.quaternion.copy(_ragQHipR);
      legR.knee.quaternion.copy(_ragQKnR);
      legR.foot.quaternion.copy(_ragIdQ);
    } else {
      // Подъём: плавно перетекаем из лежачей позы рэгдолла в процедурную стойку
      root.position.lerp(_ragRootPos, k);
      root.quaternion.slerp(_ragRootQ, k);
      upper.quaternion.slerp(_ragIdQ, k);
      head.quaternion.slerp(_ragQHead, k);
      armL.shoulder.quaternion.slerp(_ragQShL, k);
      armL.elbow.quaternion.slerp(_ragQElL, k);
      armL.wrist.quaternion.slerp(_ragIdQ, k);
      armR.shoulder.quaternion.slerp(_ragQShR, k);
      armR.elbow.quaternion.slerp(_ragQElR, k);
      armR.wrist.quaternion.slerp(_ragIdQ, k);
      legL.hip.quaternion.slerp(_ragQHipL, k);
      legL.knee.quaternion.slerp(_ragQKnL, k);
      legL.foot.quaternion.slerp(_ragIdQ, k);
      legR.hip.quaternion.slerp(_ragQHipR, k);
      legR.knee.quaternion.slerp(_ragQKnR, k);
      legR.foot.quaternion.slerp(_ragIdQ, k);
    }
  };

  // ------------------------------------------------------------
  //  ПОДЪЁМ НА НОГИ ПОСЛЕ ПИНКА
  // ------------------------------------------------------------
  // После последнего приземления рэгдолл замирает, его поза снимается в guSnap, и дальше
  // герой встаёт по ключевым кадрам: лежит -> упор на четвереньках -> глубокий присед
  // -> выпрямляется -> процедурная стойка с лопатой. Руки берутся за лопату к приседу.
  const _guE = new THREE.Euler();
  const guEulerQ = (out, x, y = 0, z = 0) => out.setFromEuler(_guE.set(x, y, z, 'XYZ'));
  const makeGuKey = (o) => ({
    off: o.off,
    rr: o.rr || [0, 0, 0],
    up: o.up, hd: o.hd,
    shL: o.shL, elL: o.elL || 0, shR: o.shR, elR: o.elR || 0,
    hipL: o.hipL, knL: o.knL, ftL: o.ftL || 0,
    hipR: o.hipR, knR: o.knR, ftR: o.ftR || 0,
  });
  // Упор на четвереньках: таз над песком, колени под собой, ладони впереди, голова поднята
  const GU_PRONE = makeGuKey({
    off: [0, -0.34, 0.06], rr: [-0.1, 0, 0],
    up: [-1.16, 0.08, 0], hd: [0.72, 0, 0],
    shL: [1.36, 0.28, -0.18], elL: 0.12, shR: [1.36, -0.28, 0.18], elR: 0.12,
    hipL: [0.12, -0.04, 0.03], knL: -1.72, ftL: 1.2,
    hipR: [0.12, 0.04, -0.03], knR: -1.72, ftR: 1.2,
  });
  // Глубокий присед на одном колене: левая голень на песке, правая стопа впереди
  const GU_CROUCH = makeGuKey({
    off: [0, -0.4, 0.02], rr: [-0.12, 0, 0],
    up: [-0.62, 0.12, 0.02], hd: [0.42, -0.05, 0],
    shL: [1.15, 0.2, -0.35], elL: 0.25, shR: [0.95, -0.25, 0.3], elR: 0.55,
    hipL: [0.35, -0.04, 0.04], knL: -1.85, ftL: 1.15,
    hipR: [1.28, 0.05, -0.03], knR: -1.62, ftR: 0.55,
  });
  // Выпрямляется: колени ещё согнуты, корпус подаётся вперёд
  const GU_RISE = makeGuKey({
    off: [0, -0.16, 0], rr: [-0.05, 0, 0],
    up: [-0.28, 0.06, 0], hd: [0.12, 0, 0],
    shL: [0.55, 0.22, -0.42], elL: 0.5, shR: [0.45, -0.22, 0.42], elR: 0.6,
    hipL: [0.55, -0.02, 0], knL: -0.95, ftL: 0.35,
    hipR: [0.65, 0.02, 0], knR: -1.05, ftR: 0.35,
  });
  const guNewPose = () => ({
    pos: new THREE.Vector3(), q: new THREE.Quaternion(),
    up: new THREE.Quaternion(), hd: new THREE.Quaternion(),
    shL: new THREE.Quaternion(), elL: new THREE.Quaternion(),
    shR: new THREE.Quaternion(), elR: new THREE.Quaternion(),
    hipL: new THREE.Quaternion(), knL: new THREE.Quaternion(), ftL: new THREE.Quaternion(),
    hipR: new THREE.Quaternion(), knR: new THREE.Quaternion(), ftR: new THREE.Quaternion(),
  });
  const guSnap = guNewPose();
  const _guK = guNewPose();
  const _guT = guNewPose();
  const _guP = guNewPose();
  const _guCurPos = new THREE.Vector3();
  const _guCurQ = new THREE.Quaternion();
  let guFrozen = false;
  const guEase = (x) => {
    const t = clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const guFillKey = (key, st, out) => {
    const cy = Math.cos(st.yaw);
    const sy = Math.sin(st.yaw);
    const o = key.off;
    out.pos.set(st.x + o[0] * cy + o[2] * sy, o[1], st.z - o[0] * sy + o[2] * cy);
    out.q.setFromEuler(_guE.set(key.rr[0], st.yaw + key.rr[1], key.rr[2], 'YXZ'));
    guEulerQ(out.up, key.up[0], key.up[1], key.up[2]);
    guEulerQ(out.hd, key.hd[0], key.hd[1], key.hd[2]);
    guEulerQ(out.shL, key.shL[0], key.shL[1], key.shL[2]);
    guEulerQ(out.elL, key.elL);
    guEulerQ(out.shR, key.shR[0], key.shR[1], key.shR[2]);
    guEulerQ(out.elR, key.elR);
    guEulerQ(out.hipL, key.hipL[0], key.hipL[1], key.hipL[2]);
    guEulerQ(out.knL, key.knL);
    guEulerQ(out.ftL, key.ftL);
    guEulerQ(out.hipR, key.hipR[0], key.hipR[1], key.hipR[2]);
    guEulerQ(out.knR, key.knR);
    guEulerQ(out.ftR, key.ftR);
    return out;
  };
  const guMix = (a, b, k, out) => {
    const w = clamp(k, 0, 1);
    out.pos.lerpVectors(a.pos, b.pos, w);
    out.q.slerpQuaternions(a.q, b.q, w);
    out.up.slerpQuaternions(a.up, b.up, w);
    out.hd.slerpQuaternions(a.hd, b.hd, w);
    out.shL.slerpQuaternions(a.shL, b.shL, w);
    out.elL.slerpQuaternions(a.elL, b.elL, w);
    out.shR.slerpQuaternions(a.shR, b.shR, w);
    out.elR.slerpQuaternions(a.elR, b.elR, w);
    out.hipL.slerpQuaternions(a.hipL, b.hipL, w);
    out.knL.slerpQuaternions(a.knL, b.knL, w);
    out.ftL.slerpQuaternions(a.ftL, b.ftL, w);
    out.hipR.slerpQuaternions(a.hipR, b.hipR, w);
    out.knR.slerpQuaternions(a.knR, b.knR, w);
    out.ftR.slerpQuaternions(a.ftR, b.ftR, w);
    return out;
  };
  // Замороженный рэгдолл -> ключевые позы -> процедурная стойка. u = 0..1 по GETUP_DUR.
  const getUpApply = (u, st) => {
    const kU = clamp(u, 0, 1);
    let bodyK = 0;
    if (kU < 0.34) {
      guFillKey(GU_PRONE, st, _guK);
      guMix(guSnap, _guK, guEase(kU / 0.34), _guP);
    } else if (kU < 0.68) {
      guFillKey(GU_PRONE, st, _guT);
      guFillKey(GU_CROUCH, st, _guK);
      guMix(_guT, _guK, guEase((kU - 0.34) / 0.34), _guP);
    } else {
      guFillKey(GU_CROUCH, st, _guT);
      guFillKey(GU_RISE, st, _guK);
      guMix(_guT, _guK, guEase((kU - 0.68) / 0.2), _guP);
      if (kU > 0.88) bodyK = guEase((kU - 0.88) / 0.12);
    }
    const armK = guEase((kU - 0.46) / 0.28);
    // Внимание: для кватернионов нужен именно _guCurQ (Quaternion), а не _guCurPos (Vector3):
    // slerp читает qb._x/_y/_z/_w, и вектор давал NaN на всей последней стадии подъёма
    _guCurPos.copy(root.position);
    root.position.lerpVectors(_guP.pos, _guCurPos, bodyK);
    _guCurQ.copy(root.quaternion);
    root.quaternion.slerpQuaternions(_guP.q, _guCurQ, bodyK);
    _guCurQ.copy(upper.quaternion);
    upper.quaternion.slerpQuaternions(_guP.up, _guCurQ, bodyK);
    _guCurQ.copy(head.quaternion);
    head.quaternion.slerpQuaternions(_guP.hd, _guCurQ, bodyK);
    _guCurQ.copy(legL.hip.quaternion);
    legL.hip.quaternion.slerpQuaternions(_guP.hipL, _guCurQ, bodyK);
    _guCurQ.copy(legL.knee.quaternion);
    legL.knee.quaternion.slerpQuaternions(_guP.knL, _guCurQ, bodyK);
    _guCurQ.copy(legL.foot.quaternion);
    legL.foot.quaternion.slerpQuaternions(_guP.ftL, _guCurQ, bodyK);
    _guCurQ.copy(legR.hip.quaternion);
    legR.hip.quaternion.slerpQuaternions(_guP.hipR, _guCurQ, bodyK);
    _guCurQ.copy(legR.knee.quaternion);
    legR.knee.quaternion.slerpQuaternions(_guP.knR, _guCurQ, bodyK);
    _guCurQ.copy(legR.foot.quaternion);
    legR.foot.quaternion.slerpQuaternions(_guP.ftR, _guCurQ, bodyK);
    _guCurQ.copy(armL.shoulder.quaternion);
    armL.shoulder.quaternion.slerpQuaternions(_guP.shL, _guCurQ, armK);
    _guCurQ.copy(armL.elbow.quaternion);
    armL.elbow.quaternion.slerpQuaternions(_guP.elL, _guCurQ, armK);
    _guCurQ.copy(armR.shoulder.quaternion);
    armR.shoulder.quaternion.slerpQuaternions(_guP.shR, _guCurQ, armK);
    _guCurQ.copy(armR.elbow.quaternion);
    armR.elbow.quaternion.slerpQuaternions(_guP.elR, _guCurQ, armK);
    armL.wrist.quaternion.slerp(_ragIdQ, armK);
    armR.wrist.quaternion.slerp(_ragIdQ, armK);
  };

  // Живые пальцы: сгибаются на curl, разводятся на spread и всё время слегка
  // перебирают фалангами, чтобы кисть не выглядела отлитым куском.
  const poseFingers = (arm, curl, spread, t, sign) => {
    const fs = arm.fingers;
    if (!fs || !fs.length) return;
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i];
      const wave = Math.sin(t * 3.4 + i * 0.85 + sign * 1.2);
      const wave2 = Math.sin(t * 5.1 + i * 1.7 - sign * 0.6);
      f.rotation.x = curl + 0.12 * wave * (0.4 + 0.6 * Math.abs(curl));
      f.rotation.z = spread * ((i - 1.5) * 0.11) + 0.04 * wave2;
      f.rotation.y = 0.06 * wave2 * (0.3 + spread);
    }
    if (arm.thumb) {
      const th = arm.thumb;
      const tw = Math.sin(t * 2.9 + sign * 0.9);
      th.rotation.x = 0.45 * curl + 0.22 * tw;
      th.rotation.z = sign * (0.35 + 0.5 * spread) + 0.12 * Math.sin(t * 4.1 + sign);
    }
  };

  const anim = {
    reset() {
      restoreChunks();
      // Сброс рэгдолла: новый забег или перелаз начинаются со стойки
      ragActive = false;
      ragDeath = false;
      ragBlend = 0;
      ragPrevT = -1;
      ragTime = 0;
      guFrozen = false;
      headLamp.visible = false;
      lampLight.visible = false;
      lampLight.intensity = 0;
      lampLensMat.emissiveIntensity = 0.05;
      root.visible = true;
      root.scale.setScalar(1);
      moveK = 0;
      carryCurA = 0;
      sandHeapCur = 0;
      armLZ = -0.1;
      armLE = 0.45;
      tiltZ = 0;
      deathSide = 1;
      climbCur = 0;
      idleCur = 0;
      clutchCur = 0;
      readyCur = 0;
      cheerCur = 0;
      selfieCur = 0;
      selfieFreeCur = 0;
      sfPoseKey = '';
      sfFromKey = '';
      sfMixT = 1;
      // Новый забег/клип начинается со стойки: ноги сразу на IK, без кадра с провалившимися в песок ступнями
      ikCur = 1;
      digCur = 0;
      throwCur = 0;
      // YXZ: сначала поворот по направлению героя, затем кувырок вокруг его поперечной оси
      root.rotation.order = 'YXZ';
      dmg1.visible = false;
      dmg2.visible = false;
      faceDmg.visible = false;
      armL.shoulder.rotation.set(0, 0, armLZ);
      armL.elbow.rotation.set(armLE, 0, 0);
      armL.wrist.quaternion.identity();
      armR.shoulder.quaternion.identity();
      armR.elbow.quaternion.identity();
      armR.wrist.quaternion.identity();
      legL.foot.rotation.set(0, 0, 0);
      legR.foot.rotation.set(0, 0, 0);
      legL.hip.rotation.set(0, 0, 0);
      legR.hip.rotation.set(0, 0, 0);
      legL.knee.rotation.set(0, 0, 0);
      legR.knee.rotation.set(0, 0, 0);
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);
      armL.shoulder.position.copy(AV_BASE.armL);
      armR.shoulder.position.copy(AV_BASE.armR);
      legL.hip.position.copy(AV_BASE.legL);
      legR.hip.position.copy(AV_BASE.legR);
      head.position.copy(AV_BASE.head);
      avatarEgg.visible = false;
      avatarEgg.position.set(0, 0.9, 0.25);
      avatarEgg.rotation.set(0, 0, 0);
      bloodPool.visible = false;
      bloodPool.scale.setScalar(1);
    },

    update(dt, time, st) {
      // Модель всегда идёт в ногу с игроком, даже когда спрятана от первого лица
      const stepDt = clamp(dt, 0, 0.1);
      // На смертельном укусе лопата выпадает из рук (см. ветку st.dead ниже).
      // В селфи-режиме герой ходит и позирует без лопаты, даже пока не встал в позу
      shovel.visible = !st.dead && !st.selfieMode;
      // Рэгдолл: на новом укусе или смерти стартует из стойки, дальше шагает по игровому
      // (sim) времени, чтобы слоу-мо и стоп-кадр не ломали физику. После несмертельного
      // укуса, когда p.hitT обнуляется, тело ещё RAG.getUp секунд плавно встаёт в стойку.
      const inHit = !st.dead && st.hitT >= 0;
      const gettingUp = inHit && st.hitT >= GETUP_T0;
      const gu = gettingUp ? clamp((st.hitT - GETUP_T0) / GETUP_DUR, 0, 1) : 0;
      // Налобный фонарь: ночью горит на модели и светит вперёд, пока герой жив
      const lampOn = !!st.night && !st.dead;
      headLamp.visible = lampOn;
      lampLight.visible = lampOn;
      lampLight.intensity = lampOn ? 26 : 0;
      lampLensMat.emissiveIntensity = lampOn ? 2.2 : 0.05;
      if (st.dead) {
        guFrozen = false;
        const dT0 = st.deathT || 0;
        if (!ragActive || !ragDeath || ragPrevT < 0 || dT0 < ragPrevT - 0.05) {
          ragInit(st, true);
          ragPrevT = dT0;
        } else {
          const dT = clamp(dT0 - ragPrevT, 0, 0.05);
          ragPrevT = dT0;
          if (dT > 0) ragStep(dT, st, true);
        }
        ragBlend = 1;
      } else if (inHit) {
        const restart = !ragActive || ragDeath || ragPrevT < 0 || st.hitT < ragPrevT - 0.05;
        if (st.hitT < GETUP_T0) {
          // Полёт и приземление: тело полностью ведёт рэгдолл
          guFrozen = false;
          if (restart) {
            ragInit(st, false);
            ragPrevT = st.hitT;
          } else {
            const dT = clamp(st.hitT - ragPrevT, 0, 0.05);
            ragPrevT = st.hitT;
            if (dT > 0) ragStep(dT, st, false);
          }
          ragBlend = 1;
        } else {
          // Тело досыпало: замораживаем позу рэгдолла и встаём по ключевым кадрам
          if (!guFrozen || restart) {
            if (restart) {
              ragInit(st, false);
              ragPrevT = st.hitT;
            } else {
              const dT = clamp(st.hitT - ragPrevT, 0, 0.05);
              if (dT > 0) ragStep(dT, st, false);
            }
            ragSolve();
            guSnap.pos.copy(_ragRootPos);
            guSnap.q.copy(_ragRootQ);
            guSnap.up.copy(_ragIdQ);
            guSnap.hd.copy(_ragQHead);
            guSnap.shL.copy(_ragQShL);
            guSnap.elL.copy(_ragQElL);
            guSnap.shR.copy(_ragQShR);
            guSnap.elR.copy(_ragQElR);
            guSnap.hipL.copy(_ragQHipL);
            guSnap.knL.copy(_ragQKnL);
            guSnap.hipR.copy(_ragQHipR);
            guSnap.knR.copy(_ragQKnR);
            guSnap.ftL.identity();
            guSnap.ftR.identity();
            guFrozen = true;
          }
          ragPrevT = st.hitT;
          ragBlend = 0;
        }
      } else if (ragActive && !ragDeath) {
        // Укус кончился раньше, чем герой встал (пропуск кадров): досыпаем и встаём разом
        ragPrevT = -1;
        guFrozen = false;
        ragBlend = Math.max(0, ragBlend - stepDt / RAG.getUp);
        ragStep(clamp(dt, 0, 0.05), st, false);
        if (ragBlend <= 0) ragActive = false;
      } else {
        ragPrevT = -1;
        guFrozen = false;
        if (ragDeath) {
          ragActive = false;
          ragDeath = false;
          ragBlend = 0;
        }
      }
      if (!st.dead && (ragBlend > 0.35 || (gettingUp && gu < 0.7))) shovel.visible = false;
      const crT = clamp(st.crouch || 0, 0, 1);
      const climbRaw = typeof st.climb === 'number' ? st.climb : -1;
      const climbing = climbRaw >= 0;
      // Перелаз по прогрессу u: левая рука ложится на верхнюю жердь забора и подтягивает
      // тело, ноги поджимаются и переносят его через жердь, затем выпрямляются на соскок,
      // а приземление пружинит на согнутых коленях. Все окна гаснут к u = 1, поэтому
      // переход в бег после перелаза проходит без рывка.
      const cu = climbing ? clamp(climbRaw, 0, 1) : -1;
      const cReach = climbing ? bump(cu, 0.0, 0.09, 0.2, 0.34) : 0;
      // Ноги: сначала отводятся назад (тело идёт вперёд, ноги отстают), затем голени
      // складываются вверх, и только когда таз уже над жердью — колени подтягиваются
      // вперёд. Так колени и стопы обходят верхнюю жердь, а не проходят сквозь неё.
      const cTrail = climbing ? bump(cu, 0.08, 0.22, 0.42, 0.54) : 0;
      const cFold = climbing ? bump(cu, 0.16, 0.30, 0.54, 0.72) : 0;
      const cTuck = climbing ? bump(cu, 0.36, 0.52, 0.62, 0.78) : 0;
      const cKnee = climbing ? bump(cu, 0.28, 0.42, 0.62, 0.8) : 0;
      const cOver = climbing ? bump(cu, 0.2, 0.4, 0.68, 0.86) : 0;
      const cDrop = climbing ? bump(cu, 0.62, 0.82, 0.9, 1.0) : 0;
      const cLand = climbing ? bump(cu, 0.84, 0.93, 0.95, 1.0) : 0;
      // Левая рука на жерди, затем свободна для баланса; пока ни то ни другое — держит черенок
      const railW = climbing ? sstep(0.0, 0.11, cu) * (1 - sstep(0.2, 0.32, cu)) : 0;
      const balW = climbing ? sstep(0.24, 0.44, cu) * (1 - sstep(0.83, 1.0, cu)) : 0;
      // Наклон корпуса над жердью, доворот плеч и крен на перевале; корпус ниже к приземлению
      const climbLean = -(
        0.16 * cReach + 0.24 * cTrail + 0.1 * cFold + 0.28 * cOver + 0.18 * cTuck + 0.08 * cDrop + 0.16 * cLand
      );
      const climbYawU = 0.2 * cOver - 0.06 * cReach;
      const climbRollU = 0.09 * cOver;
      const rootYawClimb = 0.16 * cOver;
      const rootRollClimb = 0.07 * cOver;
      const climbDropY = climbing ? -0.2 * cLand : 0;
      const pyClimb = climbing ? (st.lift || 0) + climbDropY : 0;

      // Уворот QTE: герой приседает и кренится в сторону шага, затем выпрямляется
      const hasQteDodge = typeof st.qteDodgeT === 'number' && st.qteDodgeT >= 0;
      const dodgeDir = st.qteDodgeDir || st.dodgeSide || 1;
      let dodgeK = 0;
      if (hasQteDodge) {
        const td = st.qteDodgeT;
        // Быстрый уход в сторону, короткая задержка в низком выпаде и плавный подъём
        const inK = sstep(0, 0.13, td);
        const outK = sstep(QTE_DODGE_T - 0.2, QTE_DODGE_T - 0.02, td);
        dodgeK = inK * (1 - outK);
      }
      // Боковой кувырок-«бочка»: полный оборот вокруг оси «вперёд» за время уворота,
      // с поджатыми ногами и подъёмом центра тяжести, чтобы тело не прошло сквозь песок
      const dodgeT = hasQteDodge ? clamp(st.qteDodgeT / QTE_DODGE_T, 0, 1) : 0;
      const dodgeRollK = hasQteDodge ? easeInOut(clamp((dodgeT - 0.02) / 0.86, 0, 1)) : 0;
      const dodgeRoll = -dodgeDir * Math.PI * 2 * dodgeRollK;
      const dodgeTuck = hasQteDodge ? Math.sin(Math.PI * dodgeT) : 0;
      // Контратака QTE: модель доворачивается к пасти и делает короткий шаг вперёд
      const qteAim = climbing ? 0 : st.qteAim || 0;
      const qteCounter = !climbing && !!st.qteCounter && st.swingT >= 0;
      const climbT = climbing ? Math.sin(Math.PI * cu) : 0;
      climbCur += (climbT - climbCur) * (1 - Math.exp(-stepDt * 24));
      if (Math.abs(climbCur - climbT) < 0.002) climbCur = climbT;
      const ck = climbCur;
      const crEff = climbing ? 0 : clamp(crT + 0.68 * dodgeK, 0, 1);
      // Копание и бросок: плавные веса входа и выхода, чтобы корпус, ноги и лопата
      // переходили в действие без рывка, а IK ног успевал подставить стопы
      const digOn = !climbing && !hasQteDodge && st.digT >= 0;
      const digT = digOn ? st.digT : 0;
      const digBlend = digOn ? 0.5 - 0.5 * Math.cos(digT * 9.5) : 0;
      digCur += ((digOn ? 1 : 0) - digCur) * (1 - Math.exp(-stepDt * 12));
      if (digCur < 0.002) digCur = 0;
      const throwing = !climbing && typeof st.throwT === 'number' && st.throwT >= 0;
      throwCur += ((throwing ? 1 : 0) - throwCur) * (1 - Math.exp(-stepDt * 16));
      if (throwCur < 0.002) throwCur = 0;
      // Несущая поза: пока на штыке груз (песок, говно, яйцо) или идёт замах перед броском,
      // герой ощутимо держит вес — проседает на ногах, отводит корпус назад-вправо и дрожит
      const holdingThrow = throwing && st.throwT < SAND.release;
      const carryT = st.sandLoaded || st.sandLoad > 0.05 || st.poopLoaded || st.carriedEgg || holdingThrow ? 1 : 0;
      carryCurA += (carryT - carryCurA) * (1 - Math.exp(-stepDt * 10));
      const carryK = carryCurA;

      // Шаг в броске: на разгоне левая нога выносится вперёд и возвращается при доводке
      let throwStep = 0;
      let throwLift = 0;
      if (throwing) {
        const go = sstep(SAND.release - 0.08, SAND.release + 0.05, st.throwT);
        const back = sstep(SAND.throwFollow, SAND.throwDur - 0.02, st.throwT);
        throwStep = 0.15 * (go - back);
        throwLift = 0.06 * (Math.sin(Math.PI * go) * (1 - back) + Math.sin(Math.PI * back));
      }

      const moveTarget = climbing ? 0 : clamp(st.speedFactor || 0, 0, 1);
      moveK += (moveTarget - moveK) * (1 - Math.exp(-stepDt * 10));
      const phase = st.bobPhase || 0;
      const stride = Math.sin(phase) * 0.68 * moveK;

      // Живой герой не замирает статуей: даже с лопатой и на бегу он дышит, переносит вес,
      // оглядывается по сторонам и переступает ногами. Сильнее всего это видно в покое.
      const aliveIdle = !climbing && !st.dead && !hasQteDodge && !(st.hitT >= 0);
      idleCur += ((aliveIdle ? 1 : 0) - idleCur) * (1 - Math.exp(-stepDt * 2.4));
      const idle = idleCur * (1 - 0.35 * moveK);
      // Отдельная фаза «нетерпения»: короткие подпрыгивания и оглядывания, чтобы ожидание не было монотонным
      const fidget = idle * (0.55 + 0.45 * Math.sin(time * 0.37 + 1.3));

      // Корпус наклоняется вперёд на бегу, в приседе и на перелазе.
      // На замахе герой откидывается чуть назад, на ударе плашмя подаётся вперёд всем телом.
      let swingLean = 0;
      let swingTwist = 0;
      // Сочность удара: шаг-выпад корпусом вперёд (м), присед на контакте (м) и вложение веса
      // в ноги (0..1). Замах чуть откатывает вес назад, спуск выстреливает героя вперёд,
      // проводка дожимает, возврат плавно ставит обратно.
      let swingStep = 0;
      let swingDip = 0;
      let swingPush = 0;
      let swingLunge = 0;
      const swingAmp = st.qteCounter ? 1.5 : 1;
      // На контратаке QTE герой и так делает свой выпад, поэтому шаг лопаты добавляем вполсилы
      const lungeAmp = st.qteCounter ? 0.45 : 1;
      if (!climbing && st.swingT >= 0) {
        const t = st.swingT;
        const tWind = SHOVEL.hitTime - 0.09;
        const tHit = SHOVEL.hitTime;
        const tFollow = tHit + 0.09;
        if (t < tWind) {
          const w = easeOut(t / tWind);
          swingLean = 0.12 * w;
          // Замах: корпус доворачивает правое плечо назад, под занесённую лопату
          swingTwist = -0.32 * w;
          swingStep = -0.04 * w;
          swingPush = -0.22 * w;
          swingDip = 0.03 * w;
        } else if (t < tHit) {
          const k = (t - tWind) / (tHit - tWind);
          swingLean = 0.12 - 0.50 * k * k;
          // Удар: плечи разворачиваются влево-вперёд, вкладывая вес корпуса в штык
          swingTwist = -0.32 + 0.52 * k * k;
          swingStep = -0.04 + 0.27 * k * k;
          swingPush = -0.22 + 1.22 * k * k;
          swingDip = 0.03 + 0.08 * k * k;
          swingLunge = k * k;
        } else if (t < tFollow) {
          const k = (t - tHit) / (tFollow - tHit);
          swingLean = -0.38 * (1 - 0.25 * k);
          swingTwist = 0.20 * (1 - 0.2 * k);
          swingStep = 0.23 - 0.02 * k;
          swingPush = 1 - 0.06 * k;
          swingDip = 0.11 - 0.01 * k;
          swingLunge = 1;
        } else {
          const w = easeInOut(clamp((t - tFollow) / (SHOVEL.duration - tFollow), 0, 1));
          swingLean = -0.285 * (1 - w);
          swingTwist = 0.16 * (1 - w);
          swingStep = 0.21 * (1 - w);
          swingPush = 0.94 * (1 - w);
          swingDip = 0.10 * (1 - w);
          swingLunge = 1 - w;
        }
        // Контратака бьёт шире и злее обычного взмаха: корпус вкладывается в удар всем весом
        swingLean *= swingAmp;
        swingTwist *= swingAmp;
      }

      // Укус: удар отбрасывает героя спиной вперёд кубарем. Сначала резкий толчок с
      // поджатыми от боли ногами, затем высокий полёт с двумя оборотами назад,
      // жёсткое приземление на корточки и подъём в стойку. Скаляры считаются до ног
      // и корня: от них зависят и подгиб ног, и поза root, и руки.
      let hitK = 0;
      let hitShake = 0;
      let painK = 0;
      let flyK = 0;
      let tuckK = 0;
      let hitSpin = 0;
      let hitArc = 0;
      let landK = 0;
      if (st.hitT >= 0 && st.hitT < GETUP_T0) {
        const t = st.hitT;
        const ka = knockAt(t);
        const h = clamp(t / HIT_T, 0, 1);
        hitK = Math.pow(1 - h, 1.1);
        hitShake = Math.sin(t * 62) * Math.max(0, 1 - t / 0.36);
        // Толчок: первые мгновения герой резко складывается от боли
        // Уже в нулевой момент (стоп-кадр удара) герой заметно сложился, пик — к 0.11 с
        painK = Math.sin(Math.PI * clamp((t + 0.06) / 0.34, 0, 1));
        // Полёт-мячик: тело кувыркается через голову, отскакивает от песка раз за разом,
        // а после последнего приземления группируется, гасит удар и встаёт в стойку
        flyK = clamp(t / KNOCK_AIR, 0, 1);
        const spinK = 1 - Math.pow(1 - flyK, 1.35);
        tuckK = 0.5 * Math.pow(Math.sin(Math.PI * flyK), 0.8) * (1 - ka.rec);
        hitSpin = Math.PI * 2 * spinK;
        hitArc = ka.y;
        landK = ka.air ? 0 : Math.sin(Math.PI * ka.rec);
      }

      // Крен корпуса: уворот QTE в сторону шага (сильный) или короткий наклон p.leanT
      let wantTilt;
      if (hasQteDodge) {
        wantTilt = -dodgeDir * 0.12 * dodgeK;
      } else {
        const oldDodge = st.dodgeT > 0 ? clamp(st.dodgeT / 0.22, 0, 1) : 0;
        wantTilt = (st.dodgeSide || 1) * 0.38 * oldDodge;
      }
      tiltZ += (wantTilt - tiltZ) * (1 - Math.exp(-stepDt * 26));

      // Вес IK ног: в наземных стойках (покой, присед, удар, копание, бросок, груз)
      // стопы держатся на песке, а таз опускается под позу. В ходьбе, беге, перелазе,
      // укусе и увороте ноги остаются процедурными.
      // Переключение по самой маленькой скорости: даже медленный шаг с грузом или
      // крадучись (speedFactor 0.3-0.4) — это полноценная походка, а не стойка на IK.
      // Раньше IK оставался включён частично до 0.5 и прижимал стопы к фиксированным
      // точкам, пока бёдра шагали — ноги "шаркали" и скользили на месте.
      const selfieActive = st.selfieK > 0.002;
      const ikTarget =
        !climbing && !hasQteDodge && !(st.hitT >= 0) && !st.dead && !selfieActive
          ? 1 - sstep(0.04, 0.18, moveK)
          : 0;
      ikCur += (ikTarget - ikCur) * (1 - Math.exp(-stepDt * 14));
      if (Math.abs(ikCur - ikTarget) < 0.002) ikCur = ikTarget;

      // Стойка наготове и победный жест плавно проявляются и гаснут
      const readyT = climbing ? 0 : clamp(st.ready || 0, 0, 1);
      readyCur += (readyT - readyCur) * (1 - Math.exp(-stepDt * 12));
      if (Math.abs(readyCur - readyT) < 0.002) readyCur = readyT;
      const cheerT = climbing ? 0 : clamp(st.cheer || 0, 0, 1);
      cheerCur += (cheerT - cheerCur) * (1 - Math.exp(-stepDt * 9));
      if (Math.abs(cheerCur - cheerT) < 0.002) cheerCur = cheerT;
      const rk = readyCur;
      const vk = cheerCur;

      // Корень тела: положение и повороты считаются до ног, чтобы IK мог поставить
      // стопы точно на песок в мировых координатах героя (st.x, st.z, st.yaw)
      let rootPx = st.x;
      let rootPy = 0;
      let rootPz = st.z;
      let rootYaw = st.yaw;
      let rootRoll = 0;
      let rootPitch = 0;
      // Смещение корпуса на шаге-выпаде контратаки (м): по нему же переставляются стопы на IK
      let ctrStepCur = 0;
      if (!st.dead) {
        armL.shoulder.position.copy(AV_BASE.armL);
        armR.shoulder.position.copy(AV_BASE.armR);
        legL.hip.position.copy(AV_BASE.legL);
        legR.hip.position.copy(AV_BASE.legR);
        head.position.copy(AV_BASE.head);
        const bob = Math.abs(Math.sin(phase)) * 0.045 * moveK;
        const lift = st.lift || 0;
        const bx = Math.sin(st.yaw);
        const bz = Math.cos(st.yaw);
        // Сочность удара: замах откатывает вес назад, спуск швыряет корпус вперёд на шаг-выпад
        rootPx -= bx * swingStep * lungeAmp;
        rootPz -= bz * swingStep * lungeAmp;
        // В боковом выпаде вес уходит в сторону уворота, а не только в крен
        rootPx += Math.cos(st.yaw) * dodgeDir * 0.12 * dodgeK;
        rootPz -= Math.sin(st.yaw) * dodgeDir * 0.12 * dodgeK;
        // Контратака: выпад к пасти на замахе. Обратно корпус не откатывается: на удержании
        // кадра герой стоит в боевой стойке на месте удара, а после QTE модель уже скрыта.
        if (qteCounter) {
          const inK = clamp(st.swingT / SHOVEL.hitTime, 0, 1);
          ctrStepCur = 0.62 * easeOut(inK);
          const fy = st.yaw + qteAim;
          rootPx -= Math.sin(fy) * ctrStepCur;
          rootPz -= Math.cos(fy) * ctrStepCur;
        }
        const hop = Math.abs(hitShake) * 0.08;
        // В боковом выпаде корпус заваливается, поэтому приподнимаем модель, чтобы нога не ушла в песок
        const rollLift = 0.11 * Math.abs(Math.sin(tiltZ));
        // Просадка стойки на IK укорачивает ноги квадратично углу сгиба: при
        // плавном входе/выходе веса IK берём ikCur^2, иначе таз опускается раньше,
        // чем колени успевают согнуться, и подошвы ныряют в песок.
        const ikW2 = ikCur * ikCur;
        // Крадущийся шаг (процедурные ноги, crEff=1): таз опускаем ровно настолько,
        // насколько согнутые бёдра (0.95) и колени (-1.25) укорачивают ноги —
        // прежняя жёсткая просадка 0.34 вгоняла стопы в песок на 17-20 см
        const crouchDrop =
          LEG_L1 + LEG_L2 - (LEG_L1 * Math.cos(0.95 * crEff) + LEG_L2 * Math.cos(0.30 * crEff));
        const crouchHit =
          crouchDrop + 0.34 * 0.28 * carryK * ikW2 + 0.24 * hitK * (1 - 0.5 * flyK) + 0.34 * landK + rollLift +
          swingDip * lungeAmp +
          // Дыхательное проседание — только для стойки: в шаге оно опускало таз
          // при прямых ногах и вгоняло подошвы в песок на 3-4 см
          0.05 * Math.max(0, Math.sin(time * 1.15 + 0.4)) * idle * ikW2;
        const pyProc = -crouchHit + bob + lift + hop + climbDropY;
        // IK: таз опускается ровно настолько, чтобы колени согнулись под позу,
        // а подошвы остаются на песке. Базовая просадка 0.012 даёт ногам чуть согнуться.
        // В выпаде контратаки таз дополнительно проседает, чтобы задняя нога-опора доставала песок.
        const pyIK = -(
          0.012 +
          0.30 * crEff +
          0.085 * carryK * ikW2 +
          swingDip * lungeAmp * 0.85 +
          0.09 * clamp(ctrStepCur / 0.62, 0, 1) +
          (0.055 + 0.055 * digBlend) * digCur +
          0.045 * throwCur +
          0.012 * idle * (0.5 + 0.5 * Math.sin(time * 1.05)) +
          0.03 * rk
        );
        rootPy = lerp(pyProc, pyIK, ikCur);
        rootYaw = st.yaw + rootYawClimb + qteAim + 0.18 * hitShake + dodgeDir * 0.42 * dodgeK;
        rootRoll = tiltZ + rootRollClimb + 0.2 * hitShake;
        rootPitch = hitSpin;
        if (st.hitT >= 0 && st.hitT < GETUP_T0) {
          // Отлёт от укуса: центр тяжести идёт за игроком (st.x/st.z), а модель
          // откидывается назад вокруг него по дуге, не уходя головой в песок.
          const centerY = 0.9 + rootPy + hitArc;
          root.rotation.set(rootPitch, rootYaw, rootRoll);
          _avDeathOff.set(0, 0.9, 0).applyEuler(_avEuler.set(rootPitch, rootYaw, rootRoll, 'YXZ'));
          root.position.set(rootPx - _avDeathOff.x, centerY - _avDeathOff.y, rootPz - _avDeathOff.z);
        } else if (dodgeTuck > 0.001 || dodgeRollK > 0.001) {
          // Кувырок в бок: вращение вокруг центра тяжести с подъёмом на середине оборота
          const rollD = rootRoll + dodgeRoll;
          const centerY = 0.9 + rootPy + 0.75 * dodgeTuck;
          root.rotation.set(0, rootYaw, rollD);
          _avDeathOff.set(0, 0.9, 0).applyEuler(_avEuler.set(0, rootYaw, rollD, 'YXZ'));
          root.position.set(rootPx - _avDeathOff.x, centerY - _avDeathOff.y, rootPz - _avDeathOff.z);
        } else {
          root.position.set(rootPx, rootPy, rootPz);
          root.rotation.set(rootPitch, rootYaw, rootRoll);
        }
      }
      // Присед: бёдра вперёд, колени назад, корпус ниже. Под грузом на штыке колени пружинят.
      // Несущий изгиб — поза для стойки на IK; при ходьбе (ikCur -> 0) он бы задирал
      // бедро передней ноги и подгибал заднюю, делая шаг перекошенным, поэтому гаснет
      // вместе с весом IK, а вес груза в движении передают наклон корпуса и шаг.
      const carrySag = crEff + 0.28 * carryK * ikCur;
      const hipBase = 0.95 * carrySag;
      const kneeBase = -1.75 * carrySag;
      // Правая нога на замахе и ударе держит вес сзади, но вес растёт и гаснет плавно:
      // иначе бедро дёргается в момент нажатия и на контакте
      const swLegW =
        st.swingT >= 0
          ? sstep(0, 0.1, st.swingT) * (1 - sstep(SHOVEL.duration - 0.14, SHOVEL.duration, st.swingT))
          : 0;
      const hipRSwing = stride + (0.25 - stride) * swLegW;
      // Перелаз: ноги поджимаются к груди над жердью (левая чуть выше), выпрямляются на соскок
      // и пружинят на песке. Руки при этом на жерди и на лопате, никаких махов в пустоту.
      const hipLClimb = -0.55 * cTrail + 1.9 * cTuck + 0.45 * cDrop + 0.55 * cLand;
      const hipRClimb = -0.55 * cTrail + 1.76 * cTuck + 0.55 * cDrop + 0.6 * cLand;
      // Процедурная поза задаёт ногам только часть осей, поэтому после рэгдолла
      // сбрасываем оставшиеся накрутки (рысканье бёдер, боковой выгиб колен и стоп):
      // иначе герой встаёт с вывернутыми ногами, пока их не перезапишет другая поза.
      legL.hip.rotation.y = 0;
      legR.hip.rotation.y = 0;
      legL.knee.rotation.y = 0;
      legL.knee.rotation.z = 0;
      legR.knee.rotation.y = 0;
      legR.knee.rotation.z = 0;
      legL.foot.rotation.y = 0;
      legR.foot.rotation.y = 0;
      legL.hip.rotation.x = hipBase - stride + hipLClimb;
      legR.hip.rotation.x = hipBase + hipRSwing + hipRClimb;
      const kneeClimbL = -0.3 * cTrail - 1.4 * cFold - 1.2 * cKnee - 0.6 * cDrop - 1.05 * cLand;
      const kneeClimbR = -0.3 * cTrail - 1.4 * cFold - 1.02 * cKnee - 0.85 * cDrop - 1.0 * cLand;
      // На бегу колено подгибается у ноги, которая уходит назад, а не у передней
      const runBendL = -0.58 * Math.max(0, stride / 0.68) * moveK;
      const runBendR = -0.58 * Math.max(0, -hipRSwing / 0.68) * moveK;
      legL.knee.rotation.x = kneeBase + 0.5 * crEff + kneeClimbL + runBendL;
      legR.knee.rotation.x = kneeBase + 0.5 * crEff + kneeClimbR + runBendR;
      // Уворот: широкий боковой выпад — ноги расставлены, нога со стороны ухода
      // подгибается под тело, противоположная выпрямляется и отталкивается.
      const dodgeLeadL = dodgeDir < 0;
      legL.hip.rotation.z = -0.14 * dodgeK;
      legR.hip.rotation.z = 0.14 * dodgeK;
      legL.knee.rotation.x += (dodgeLeadL ? -0.35 : 0.2) * dodgeK;
      legR.knee.rotation.x += (dodgeLeadL ? 0.2 : -0.35) * dodgeK;
      legL.hip.rotation.x += (dodgeLeadL ? 0.18 : -0.04) * dodgeK + 1.2 * dodgeTuck;
      legR.hip.rotation.x += (dodgeLeadL ? -0.04 : 0.18) * dodgeK + 1.2 * dodgeTuck;
      legL.knee.rotation.x -= 1.55 * dodgeTuck;
      legR.knee.rotation.x -= 1.55 * dodgeTuck;

      // Сочность удара: на спуске и проводке вес уходит в левую ногу-выпад (бедро вперёд,
      // колено пружинит), правая нога отъезжает назад и служит опорой. На замахе вес,
      // наоборот, откатывается на правую ногу, а левая чуть сгибается перед шагом.
      {
        const lungeLeg = swingPush * lungeAmp;
        const pushPos = Math.max(0, lungeLeg);
        const pushNeg = Math.max(0, -lungeLeg);
        legL.hip.rotation.x += 0.46 * lungeLeg;
        legL.knee.rotation.x -= 0.52 * pushPos + 0.14 * pushNeg;
        legR.hip.rotation.x -= 0.34 * lungeLeg;
        legR.knee.rotation.x -= 0.20 * pushPos + 0.22 * pushNeg;
      }


      // Колени в полёте подтягиваются к груди (чуть вразнобой), на приземлении глубокий сед
      const tuckHip = 1.28 * tuckK + 0.32 * painK + 0.95 * landK;
      const tuckKnee = -1.7 * tuckK - 0.6 * painK - 1.3 * landK;
      legL.hip.rotation.x += tuckHip;
      legR.hip.rotation.x += tuckHip * 0.82;
      legL.knee.rotation.x += tuckKnee;
      legR.knee.rotation.x += tuckKnee * 0.88;
      // Стопа гасит наклон голени: подошва остаётся ровной на песке, а в полёте и на
      // перелазе носок тянется вниз. Раньше стопа была намертво прибита к голени и
      // задиралась носком вверх на каждом шаге и в приседе.
      const airK = clamp(tuckK + cFold + 0.5 * cTuck + 0.5 * flyK, 0, 1);
      // На земле стопа гасит наклон голени и остаётся ровной, а в воздухе расслабляется
      // и тянется за голенью, иначе при поджатой голени носок задирается вниз к жерди.
      // В приседе голень задней ноги откидывается назад на 40+ градусов, и прежний
      // предел 0.42 задирал носок вниз — он зарывался в песок на 5-6 см. В приседе
      // стопа гасит наклон голени полностью и остаётся плашмя.
      const flatK = 0.85 + 0.15 * crEff;
      const flatMax = 0.42 + 0.42 * crEff;
      const flatL = clamp(-(legL.hip.rotation.x + legL.knee.rotation.x) * flatK, -0.65, flatMax);
      const flatR = clamp(-(legR.hip.rotation.x + legR.knee.rotation.x) * flatK, -0.65, flatMax);
      legL.foot.rotation.x = flatL * (1 - 0.9 * airK) - 0.22 * airK;
      legR.foot.rotation.x = flatR * (1 - 0.9 * airK) - 0.22 * airK;
      // В боковом выпаде стопы разворачиваются и остаются носками к противнику
      legL.foot.rotation.z = 0.15 * dodgeDir * dodgeK;
      legR.foot.rotation.z = 0.15 * dodgeDir * dodgeK;

      // Стоячие позы: стопы на IK держатся на песке и не скользят, колени пружинят,
      // а процедурные ноги остаются только в движении. Вес IK плавно входит и выходит.
      if (!st.dead && ikCur > 0.002) {
        _legRootQ.copy(root.quaternion);
        _legRootInv.copy(_legRootQ).invert();
        _legRootPos.copy(root.position);
        const swL = clamp(swingLunge * lungeAmp, 0, 1.2);
        // Цели стоп в координатах героя: x вправо, z назад (лицо смотрит в -Z)
        let flx = -0.135;
        let flz = -0.02;
        let frx = 0.135;
        let frz = 0.05;
        // Присед: стойка шире, стопы чуть разнесены вперёд-назад
        flx -= 0.025 * crEff;
        frx += 0.025 * crEff;
        flz -= 0.03 * crEff;
        frz += 0.02 * crEff;
        // Груз на штыке: опора шире, правая нога отставлена назад
        flx -= 0.02 * carryK;
        frx += 0.02 * carryK;
        frz += 0.03 * carryK;
        // Копание: левая нога впереди, правая сзади
        flx -= 0.015 * digCur;
        flz -= 0.08 * digCur;
        frx += 0.015 * digCur;
        frz += 0.05 * digCur;
        // Бросок: левая нога шагает вперёд на разгоне, правая отставлена назад для опоры
        flz -= 0.03 * throwCur + throwStep;
        flx -= 0.015 * clamp(throwStep / 0.15, 0, 1);
        frx += 0.02 * throwCur;
        frz += 0.06 * throwCur;
        // Удар: шаг-выпад левой ногой вперёд, правая остаётся опорой сзади
        flz -= 0.30 * swL;
        flx -= 0.015 * swL;
        frz += 0.05 * swL;
        // Передняя нога на шаге на миг приподнимается над песком (в броске — на переносе вперёд и назад)
        const liftStep = 0.06 * Math.sin(Math.PI * clamp(swL, 0, 1)) + throwLift;
        // Контратака: шаг-выпад вперёд вместе с корпусом. Передняя нога уходит на всю длину
        // выпада с подъёмом над песком, задняя подтягивается следом вполсилы и остаётся опорой.
        const ctrK = clamp(ctrStepCur / 0.62, 0, 1);
        const ctrLiftL = 0.11 * Math.sin(Math.PI * clamp(ctrK / 0.85, 0, 1));
        const ctrLiftR = 0.06 * Math.sin(Math.PI * clamp((ctrK - 0.06) / 0.8, 0, 1));
        // Стопы разворачиваются вместе с корпусом на доворот к пасти (qteAim)
        const fyF = st.yaw + qteAim;
        const cyF = Math.cos(fyF);
        const syF = Math.sin(fyF);
        // Смещение выпада в мировых координатах (лицо героя смотрит в -Z)
        const stepWx = -syF * ctrStepCur;
        const stepWz = -cyF * ctrStepCur;
        // Мировые точки щиколоток на высоте ANKLE_Y и перевод в локальные координаты root
        _legFootL
          .set(st.x + stepWx + cyF * flx + syF * flz, ANKLE_Y + liftStep + ctrLiftL, st.z + stepWz - syF * flx + cyF * flz)
          .sub(_legRootPos)
          .applyQuaternion(_legRootInv);
        _legFootR
          .set(st.x + 0.5 * stepWx + cyF * frx + syF * frz, ANKLE_Y + ctrLiftR, st.z + 0.5 * stepWz - syF * frx + cyF * frz)
          .sub(_legRootPos)
          .applyQuaternion(_legRootInv);
        solveLegIK(legL, -1, _legFootL, 0.12, ikCur);
        solveLegIK(legR, 1, _legFootR, -0.12, ikCur);
      }

      // Бросок груза: короткий замах с поворотом плеч, хлёст вперёд, доводка и возврат.
      // Корпус вкладывается в бросок: замах отводит правое плечо назад, хлёст разворачивает
      // плечи вперёд и подаёт корпус, проводка плавно выпрямляет.
      let throwTwist = 0;
      let throwLean = 0;
      if (!climbing && typeof st.throwT === 'number' && st.throwT >= 0) {
        const tt = st.throwT;
        const tW = SAND.release - 0.08;
        const tR = SAND.release;
        const tF = SAND.throwFling;
        const tFol = SAND.throwFollow;
        const tEnd = SAND.throwDur;
        if (tt < tW) {
          // Замах: плечи закручиваются вправо, корпус слегка отклоняется назад
          const w = easeOut(clamp(tt / tW, 0, 1));
          throwTwist = -0.50 * w;
          throwLean = 0.10 * w;
        } else if (tt < tR) {
          // Разгон к выпуску: плечи резко разворачиваются вперёд, корпус подаётся вперёд
          const k = clamp((tt - tW) / (tR - tW), 0, 1);
          const e = k * k;
          throwTwist = -0.50 + 0.68 * e;
          throwLean = 0.10 - 0.40 * e;
        } else if (tt < tF) {
          // Доводка: плечи доворачиваются за броском, корпус дожимает вперёд
          const w = easeOut(clamp((tt - tR) / (tF - tR), 0, 1));
          throwTwist = 0.18 + 0.12 * w;
          throwLean = -0.30 - 0.08 * w;
        } else if (tt < tFol) {
          // Проводка: корпус плавно выпрямляется, оставаясь вполоборота к цели
          const w = easeInOut(clamp((tt - tF) / (tFol - tF), 0, 1));
          throwTwist = 0.30 - 0.22 * w;
          throwLean = -0.38 + 0.20 * w;
        } else {
          // Возврат в стойку
          const w = easeInOut(clamp((tt - tFol) / (tEnd - tFol), 0, 1));
          throwTwist = 0.08 * (1 - w);
          throwLean = -0.18 * (1 - w);
        }
      }

      // Корпус: наклон на бегу и в приседе, перелаз по фазам, уворот, удар, бросок и отшатывание
      upper.rotation.x =
        -(0.08 * moveK + 0.3 * crEff) -
        (0.30 + 0.12 * digBlend) * digCur +
        swingLean +
        climbLean +
        throwLean +
        0.42 * dodgeK -
        0.6 * dodgeTuck -
        0.6 * painK -
        1.05 * tuckK +
        0.25 * hitK -
        0.45 * landK -
        0.12 * rk +
        0.11 * vk +
        0.045 * Math.sin(time * 5.4) * vk +
        0.035 * Math.sin(time * 1.05) * idle +
        0.022 * Math.sin(phase * 2) * moveK +
        0.11 * carryK + 0.02 * Math.sin(time * 2.3 + 0.3) * carryK;
      upper.rotation.y =
        swingTwist + throwTwist + climbYawU + dodgeDir * 0.3 * dodgeK +
        0.34 * rk +
        0.09 * Math.sin(time * 2.7) * vk +
        0.04 * Math.sin(time * 0.48) * idle -
        0.11 * Math.sin(phase) * moveK +
        0.05 * carryK;
      upper.rotation.z =
        Math.sin(phase) * 0.04 * moveK +
        climbRollU +
        Math.sin(time * 0.9) * 0.028 * idle + Math.sin(time * 1.7) * 0.012 * fidget -
        dodgeDir * 0.4 * dodgeK +
        hitShake * 0.3 -
        0.085 * carryK + 0.024 * Math.sin(time * 1.9 + 0.6) * carryK;
      head.rotation.x =
        0.06 * crEff - 0.04 * moveK + 0.3 * cTuck + 0.2 * cOver + 0.12 * cLand - 0.6 * swingLean -
        0.35 * throwLean +
        0.28 * digCur +
        0.1 * dodgeK + 0.4 * dodgeTuck + 0.38 * painK - 0.5 * tuckK - 0.12 * landK - 0.25 * hitK + 0.07 * rk - 0.28 * vk +
        0.05 * Math.sin(time * 3.1) * vk + 0.04 * Math.sin(time * 1.3) * idle;
      // В покое герой оглядывается: медленный обзор по сторонам плюс быстрый любопытный доворот
      head.rotation.y =
        Math.sin(time * 0.9) * 0.12 +
        Math.sin(time * 0.52) * 0.3 * idle +
        Math.sin(time * 1.37 + 0.6) * 0.16 * fidget -
        climbYawU * 0.5 -
        throwTwist * 0.55 -
        dodgeDir * 0.55 * dodgeK -
        0.2 * rk +
        0.12 * Math.sin(time * 2.2) * vk +
        0.07 * Math.sin(phase) * moveK;
      head.rotation.z =
        hitShake * 0.28 + dodgeDir * 0.42 * dodgeK +
        Math.sin(time * 0.6 + 1.1) * 0.06 * idle + 0.07 * Math.sin(time * 1.55) * fidget;

      // Лопата: покой, груз на штыке, замах, рубящий удар сверху вниз, копание и перелаз
      // Яйцо на штыке держим той же позой «груз на штыке»: лопата наклонена вперёд, штык с яйцом виден
      let poseA = AV.rest;
      let poseB = AV.rest;
      let blend = 0;
      // На замахе и ударе лопату ведём по хвату: считаем, где должны быть руки, и ставим
      // черенок в них. Иначе при повороте штыка через горизонталь хват уезжает за спину,
      // руки вытягиваются в пустоту и лопата «отрывается» от героя.
      let gripBlend = false;
      // Вход и выход из копания: 0..1, чтобы лопата не прыгала из позы в позу
      let digMix = 0;
      if (ck > 0.02) {
        poseA = AV.rest;
        poseB = AV.climb;
        blend = ck;
      } else if (hasQteDodge && dodgeK > 0.002) {
        // Уворот: лопата вскинута для защиты и готова пойти в контратаку
        poseA = AV.rest;
        poseB = dodgeDir < 0 ? AV.dodgeL : AV.dodge;
        blend = dodgeK;
      } else if (st.swingT >= 0) {
        const t = st.swingT;
        // Те же фазы, что и у лопаты от первого лица: замах, спуск, проводка, возврат
        const tWind = SHOVEL.hitTime - 0.09;
        const tHit = SHOVEL.hitTime;
        const tFollow = tHit + 0.09;
        gripBlend = true;
        if (t < tWind) {
          poseA = AV.rest;
          poseB = AV_SW.windup;
          blend = easeOut(clamp(t / tWind, 0, 1));
        } else if (t < tHit) {
          // Спуск дугой через верх: сначала штык уходит за плечо, затем падает вперёд
          const k = clamp((t - tWind) / (tHit - tWind), 0, 1);
          if (k < 0.34) {
            poseA = AV_SW.windup;
            poseB = AV_SW.over;
            blend = easeOut(k / 0.34);
          } else {
            poseA = AV_SW.over;
            poseB = AV_SW.strike;
            blend = Math.pow((k - 0.34) / 0.66, 1.6);
          }
        } else if (t < tFollow) {
          poseA = AV_SW.strike;
          poseB = AV_SW.follow;
          blend = easeOut(clamp((t - tHit) / (tFollow - tHit), 0, 1));
        } else {
          // Возврат: быстро выдёргиваем штык из песка и мягко доставляем в стойку,
          // чтобы горизонталь проходилась коротко и не читалась вторым тычком
          poseA = AV_SW.follow;
          poseB = AV.rest;
          blend = easeOut(clamp((t - tFollow) / (SHOVEL.duration - tFollow), 0, 1));
        }
      } else if (throwing) {
        // Бросок: замах с грузом за плечом, хлёст вперёд, доводка и возврат к покою
        gripBlend = true;
        const tt = st.throwT;
        const tW = SAND.release - 0.08;
        const tR = SAND.release;
        const tF = SAND.throwFling;
        const tFol = SAND.throwFollow;
        const tEnd = SAND.throwDur;
        if (tt < tW) {
          poseA = AV.carry;
          poseB = AV.throwWind;
          blend = easeOut(clamp(tt / tW, 0, 1));
        } else if (tt < tR) {
          // Разгон: к выпуску (SAND.release) поза ровно в throwFling
          poseA = AV.throwWind;
          poseB = AV.throwFling;
          const k = clamp((tt - tW) / (tR - tW), 0, 1);
          blend = k * k;
        } else if (tt < tF) {
          poseA = AV.throwFling;
          poseB = AV.throwSnap;
          blend = easeOut(clamp((tt - tR) / (tF - tR), 0, 1));
        } else if (tt < tFol) {
          poseA = AV.throwSnap;
          poseB = AV.throwFollow;
          blend = easeInOut(clamp((tt - tF) / (tFol - tF), 0, 1));
        } else {
          poseA = AV.throwFollow;
          poseB = AV.rest;
          blend = easeInOut(clamp((tt - tFol) / (tEnd - tFol), 0, 1));
        }
      } else if (digCur > 0.002) {
        // Копание: штык ритмично черпает песок перед собой
        gripBlend = true;
        digMix = digCur;
        poseA = AV.digUp;
        poseB = AV.digDown;
        blend = digBlend;
      } else {
        // Покой <-> груз на штыке: тоже по хвату, иначе начало черенка на наклоне
        // проходит через корпус, а руки съезжают с черенка
        gripBlend = true;
        poseA = AV.rest;
        poseB = AV.carry;
        blend = carryCurA;
      }
      if (gripBlend) {
        _avQuat.slerpQuaternions(poseA.quat, poseB.quat, blend);
        _avGripA.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(poseA.quat).add(poseA.pos);
        _avGripB.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(poseB.quat).add(poseB.pos);
        _avGripM.lerpVectors(_avGripA, _avGripB, blend);
        // Черенок от хвата вверх по оси лопаты: ставим начало лопаты так, чтобы хват был в руках
        _avAxis.set(0, 1, 0).applyQuaternion(_avQuat);
        _avPos.copy(_avGripM).addScaledVector(_avAxis, -AV_GRIP.y * SHOVEL_K);
      } else {
        _avPos.lerpVectors(poseA.pos, poseB.pos, blend);
        _avQuat.slerpQuaternions(poseA.quat, poseB.quat, blend);
      }
      if (digMix > 0) {
        // Вход и выход из копания: лопата плавно переходит от стойки/груза к черпанию
        // по хвату, чтобы на переходе черенок не проходил сквозь корпус
        _avGripA.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(_avQuat).add(_avPos);
        _avQuatB.slerpQuaternions(AV.rest.quat, AV.carry.quat, carryCurA);
        _avGripB.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(AV.rest.quat).add(AV.rest.pos);
        _avGripM.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(AV.carry.quat).add(AV.carry.pos);
        _avGripB.lerp(_avGripM, carryCurA);
        _avGripA.lerp(_avGripB, 1 - digMix);
        _avQuat.slerp(_avQuatB, 1 - digMix);
        _avAxis.set(0, 1, 0).applyQuaternion(_avQuat);
        _avPos.copy(_avGripA).addScaledVector(_avAxis, -AV_GRIP.y * SHOVEL_K);
      }
      // «Готовь лопату»: заносит её над плечом в боевую стойку. «Победа»: вскидывает над головой.
      // Обе доводки идут по хвату (см. avGripTo): при lerp(pos) черенок в готовности
      // на всё время стойки проходил сквозь грудь.
      if (rk > 0.002) avGripTo(AV_SW.windup, rk * 0.82);
      if (vk > 0.002) avGripTo(AV.cheer, vk);
      // Под грузом лопата проседает и подрагивает, как будто тяжело удерживать равновесие
      _avPos.y += -0.03 * carryK * (0.7 + 0.3 * Math.sin(time * 2.3));
      _avPos.x += -0.015 * carryK;
      // В покое и на бегу лопата чуть покачивается в такт дыханию и шагам
      _avPos.y += -0.05 * hitK + Math.sin(time * 2.1) * 0.018 * idle + 0.03 * Math.sin(time * 1.25) * fidget;
      // Победная лопата подпрыгивает в такт ликованию
      _avPos.y += Math.abs(Math.sin(time * 5.4)) * 0.075 * vk;
      // На бегу лопата подпрыгивает и покачивается в такт шагам
      _avPos.y += 0.016 * Math.sin(phase * 2 + 0.7) * moveK;
      _avPos.z -= 0.1 * hitK;
      _avPos.x -= 0.09 * hitK + 0.025 * Math.sin(time * 0.7) * idle + 0.012 * Math.sin(phase) * moveK;
      shovel.position.copy(_avPos);
      // Лопата тоже живая: слегка покачивается и подрагивает в такт ожиданию и укусу
      _avEuler.set(
        0.035 * Math.sin(time * 1.4) * idle + 0.12 * hitShake + 0.035 * Math.sin(phase) * moveK -
          0.35 * painK + 0.55 * tuckK,
        0.03 * Math.sin(time * 0.9 + 0.7) * idle + 0.03 * Math.sin(phase * 2 + 0.5) * moveK + 0.15 * hitShake,
        0.05 * Math.sin(time * 1.1 + 0.4) * idle + 0.16 * hitShake + 0.03 * Math.sin(phase * 2) * moveK +
          0.3 * tuckK,
        'XYZ'
      );
      // Вес тянет штык вперёд-вниз, руки мелко дрожат от натуги
      _avEuler.x +=
        -0.055 * carryK * (0.75 + 0.25 * Math.sin(time * 2.5)) -
        0.007 * Math.sin(time * 12.5) * carryK;
      _avProcS.setFromEuler(_avEuler);
      shovel.quaternion.copy(_avQuat).multiply(_avProcS);

      // Ось черенка и точки хвата — уже с учётом покачивания лопаты
      _avAxis.set(0, 1, 0).applyQuaternion(shovel.quaternion);
      // Правая рука держит D-рукоять: ладонь обхватывает черенок вдоль оси, локоть сам сгибается
      // Полюса локтей смотрят наружу-вперёд-вниз: с прежним z=+0.25 локти уводило
      // за спину и предплечья с локтями проходили сквозь торс
      _avHand.copy(AV_GRIP).multiplyScalar(SHOVEL_K).applyQuaternion(shovel.quaternion).add(_avPos);
      solveArm(armR, _avHand, 1.0, -0.5, -0.5, _avAxis);

      // Левая рука на земле тоже на черенке, выше правой: удар двуручный и в кадре друга
      _avHandL.copy(AV_GRIP_L).multiplyScalar(SHOVEL_K).applyQuaternion(shovel.quaternion).add(_avPos);
      solveArm(armL, _avHandL, -0.5, -0.3, -0.85, _avAxis);
      _avIkS.copy(armL.shoulder.quaternion);
      _avIkE.copy(armL.elbow.quaternion);
      _avIkW.copy(armL.wrist.quaternion);

      // Перелаз: левая рука ложится ладонью на верхнюю жердь забора (IK ведёт её точно на
      // ось жерди, кулак обхватывает её по касательной), а после отталкивания уходит в
      // сторону для баланса. Хват за черенок при этом плавно уступает место жерди.
      if (climbing && railW > 0.002) {
        railPoint(st.x - 0.2, _ikRail);
        _avRootPos.set(st.x, pyClimb, st.z);
        _avRootQ.setFromEuler(_avEuler.set(0, st.yaw + rootYawClimb, rootRollClimb, 'YXZ'));
        _avRailAxis.set(-_ikRail.z, 0, _ikRail.x).normalize();
        _avRailAxis.applyQuaternion(_ikTmpQ.copy(_avRootQ).invert());
        _avRailAxis.applyQuaternion(_ikTmpQ.copy(upper.quaternion).invert());
        worldToUpper(_ikRail.x, _ikRail.y, _ikRail.z, _avRootPos, _avRootQ, 0.82, upper.quaternion, _ikRail);
        solveArm(armL, _ikRail, -1.0, -0.6, 0.35, _avRailAxis);
        // Пока рука тянется к жерди, она ещё не отпустила черенок: плавный переход по railW
        armL.shoulder.quaternion.slerp(_avIkS, 1 - railW);
        armL.elbow.quaternion.slerp(_avIkE, 1 - railW);
        armL.wrist.quaternion.slerp(_avIkW, 1 - railW);
      }
      // Перелаз в «Фото»: лопаты в руках нет, поэтому правая рука не держит пустоту,
      // а тоже хватается за жердь правее левой и подтягивает тело, а затем уходит
      // в сторону для баланса. Обычно правая рука в это время держит черенок лопаты.
      if (climbing && st.selfieMode) {
        if (railW > 0.002) {
          _avIkS.copy(armR.shoulder.quaternion);
          _avIkE.copy(armR.elbow.quaternion);
          _avIkW.copy(armR.wrist.quaternion);
          railPoint(st.x + 0.2, _ikRail);
          _avRootPos.set(st.x, pyClimb, st.z);
          _avRootQ.setFromEuler(_avEuler.set(0, st.yaw + rootYawClimb, rootRollClimb, 'YXZ'));
          _avRailAxis.set(-_ikRail.z, 0, _ikRail.x).normalize();
          _avRailAxis.applyQuaternion(_ikTmpQ.copy(_avRootQ).invert());
          _avRailAxis.applyQuaternion(_ikTmpQ.copy(upper.quaternion).invert());
          worldToUpper(_ikRail.x, _ikRail.y, _ikRail.z, _avRootPos, _avRootQ, 0.82, upper.quaternion, _ikRail);
          solveArm(armR, _ikRail, 1.0, -0.6, 0.35, _avRailAxis);
          armR.shoulder.quaternion.slerp(_avIkS, 1 - railW);
          armR.elbow.quaternion.slerp(_avIkE, 1 - railW);
          armR.wrist.quaternion.slerp(_avIkW, 1 - railW);
        }
        if (balW > 0.002) {
          _avIkS.copy(armR.shoulder.quaternion);
          _avIkE.copy(armR.elbow.quaternion);
          _avIkW.copy(armR.wrist.quaternion);
          _avEuler.set(-0.28 + 0.12 * cTuck, 0, 0.6 + 0.42 * cOver - 0.16 * cLand);
          _avProcS.setFromEuler(_avEuler);
          _avEuler.set(0.58 + 0.3 * cOver, 0, 0);
          _avProcE.setFromEuler(_avEuler);
          armR.shoulder.quaternion.slerp(_avProcS, balW);
          armR.elbow.quaternion.slerp(_avProcE, balW);
          armR.wrist.quaternion.slerp(_avIdQ, balW);
        }
      }
      if (climbing && balW > 0.002) {
        // Свободная рука отведена в сторону-назад и чуть согнута в локте, как у бегуна на вираже
        _avEuler.set(-0.3 + 0.12 * cTuck, 0, -0.62 - 0.42 * cOver + 0.16 * cLand);
        _avProcS.setFromEuler(_avEuler);
        _avEuler.set(0.62 + 0.3 * cOver, 0, 0);
        _avProcE.setFromEuler(_avEuler);
        armL.shoulder.quaternion.slerp(_avProcS, balW);
        armL.elbow.quaternion.slerp(_avProcE, balW);
        armL.wrist.quaternion.slerp(_avIdQ, balW);
      }

      // Уворот: левая рука отпускает черенок и раскидывается в сторону для баланса
      if (dodgeK > 0.002) {
        if (dodgeDir > 0) {
          // Уход вправо: левая рука раскидывается влево-вверх для баланса
          _avEuler.set(-0.25, 0.12, -1.28 * dodgeK, 'XYZ');
          _avProcS.setFromEuler(_avEuler);
          _avEuler.set(0.22, 0, 0, 'XYZ');
        } else {
          // Уход влево: левая рука выбрасывается вперёд, прикрывая корпус
          _avEuler.set(0.95 * dodgeK, 0, -0.3 * dodgeK, 'XYZ');
          _avProcS.setFromEuler(_avEuler);
          _avEuler.set(0.55 * dodgeK, 0, 0, 'XYZ');
        }
        _avProcE.setFromEuler(_avEuler);
        armL.shoulder.quaternion.slerp(_avProcS, dodgeK);
        armL.elbow.quaternion.slerp(_avProcE, dodgeK);
        armL.wrist.quaternion.slerp(_avIdQ, dodgeK);
      }
      // Укус: левая рука бросает черенок и хватается за живот, пока герой сворачивается от боли
      const clutchT = !climbing && !hasQteDodge ? clamp(painK * 0.95 + tuckK * 0.75 + landK * 0.35, 0, 1) : 0;
      clutchCur += (clutchT - clutchCur) * (1 - Math.exp(-stepDt * 20));
      if (clutchCur > 0.002) {
        armL.shoulder.quaternion.slerp(_bellyS, clutchCur);
        armL.elbow.quaternion.slerp(_bellyE, clutchCur * 0.92);
      } else {
        clutchCur = 0;
      }

      // Груз на штыке — та же куча, что и у вида от первого лица (src/shovelModel.js):
      // масштаб 2.42 и лёгкое покачивание. На замахе песок ещё на штыке, после выпуска
      // (SAND.release) он осыпается, поэтому цель плавно падает до нуля.
      const sandBase = st.sandLoad !== undefined
        ? clamp(st.sandLoad, 0, 1)
        : (st.sandLoaded ? 1 : 0);
      const postRelease = throwing && !holdingThrow;
      const sandTarget = st.poopLoaded ? 0 : sandBase * (postRelease ? 0 : 1);
      if (postRelease) sandHeapCur = 0;
      else {
        sandHeapCur += (sandTarget - sandHeapCur) * (1 - Math.exp(-stepDt * 14));
        if (Math.abs(sandTarget - sandHeapCur) < 0.01) sandHeapCur = sandTarget;
      }
      loadSand.visible = sandHeapCur > 0.04;
      if (loadSand.visible) {
        const hs = sandHeapCur * 2.42;
        loadSand.scale.set(hs, hs * (0.86 + 0.14 * sandHeapCur), hs);
        loadSand.position.y = 1.1 + Math.sin(time * 2.2) * 0.004;
        loadSand.rotation.z = 0.04 * Math.sin(time * 1.4);
      }
      loadPoop.visible = !!st.poopLoaded;
      if (loadPoop.visible) {
        const bob = Math.sin(time * 2.4) * 0.007;
        loadPoop.position.y = 1.03 + bob;
        loadPoop.rotation.z = 0.05 * Math.sin(time * 1.8);
        loadPoop.scale.setScalar(2.42 + 0.07 * Math.sin(time * 3.1));
      }
      // Яйцо на штыке: едет по лезвию в сторону наклона, как на риге у камеры
      avatarEgg.visible = !!st.carriedEgg && !st.poopLoaded;
      if (avatarEgg.visible) {
        const eg = clamp(st.eggTilt || 0, -1.2, 1.2);
        avatarEgg.position.x = 0.2 * eg;
        avatarEgg.rotation.z = -0.55 * eg;
        avatarEgg.rotation.x = -0.1 * Math.abs(eg);
      }

      // Видимые повреждения: после первого укуса грязь, царапины и пластырь, после второго бинт и прореха
      const dmg = st.damage || 0;
      dmg1.visible = dmg >= 1;
      faceDmg.visible = dmg >= 1;
      dmg2.visible = dmg >= 2;

      // Селфи без позы: лопаты в руках нет, но руки всё ещё держали невидимый черенок —
      // со стороны это читалось как бег с лопатой. Даём рукам свободный беговой мах,
      // в противофазе ногам, с лёгким сгибом локтей; вес плавный (selfieFreeCur), а поза
      // селфи ниже (sk²) сама перекроет руки, когда герой встанет в кадр.
      // На перелазе в «Фото» свободный беговой мах не должен перебивать хват за жердь
      // и баланс: руки работают по-новому, поэтому вес маха там гасится до нуля
      const selfieFreeTgt = st.selfieMode && !climbing ? clamp(1 - (st.selfieK || 0), 0, 1) : 0;
      selfieFreeCur += (selfieFreeTgt - selfieFreeCur) * (1 - Math.exp(-stepDt * 9));
      if (Math.abs(selfieFreeCur - selfieFreeTgt) < 0.002) selfieFreeCur = selfieFreeTgt;
      if (selfieFreeCur > 0.002) {
        const fw = selfieFreeCur;
        const run = moveK;
        const idleArm = 1 - run;
        const breathe = Math.sin(time * 1.1);
        // Живой свободный мах без лопаты (как у бегуна): плечо идёт широко (~0.78 рад),
        // на переднем махе локоть сгибается сильнее, на заднем рука распрямляется,
        // локоть чуть отведён от корпуса, кисть запаздывает от плеча. Правая и левая
        // руки слегка асимметричны и сдвинуты по фазе, а на месте руки дышат.
        // sign: +1 — левая рука (вперёд при sw > 0), -1 — правая (вперёд при sw < 0);
        // stride = sin(phase) * 0.68 * moveK, поэтому руки идут в противофазе ногам.
        const swingFree = (arm, sign, ph, asym) => {
          const s = Math.sin(ph);
          const c = Math.cos(ph);
          // fwd = +1 в крайнем переднем махе, -1 в крайнем заднем
          const fwd = sign * s;
          const shoulderX = 0.78 * fwd * run + 0.035 * breathe * idleArm * sign;
          const shoulderZ = sign * (0.12 + 0.055 * run + 0.028 * Math.sin(ph * 2 + 0.4)) + 0.02 * Math.sin(time * 0.9 + sign * 0.6) * idleArm;
          _avEuler.set(shoulderX, sign * 0.07 * run, shoulderZ, 'XYZ');
          _avProcS.setFromEuler(_avEuler);
          // Локоть: в покое слегка согнут (0.34), на бегу базово ~0.95 и сгибается до ~1.37 на переднем махе
          const elbowX = idleArm * (0.34 + 0.03 * breathe * sign) + run * ((0.95 + 0.42 * fwd) * asym);
          _avEuler.set(elbowX, 0, 0, 'XYZ');
          _avProcE.setFromEuler(_avEuler);
          // Кисть запаздывает от плеча (косинус) и слегка подкручивается внутрь на замахе
          _avEuler.set(-0.22 * sign * c * run - 0.06 * fwd * run + 0.03 * breathe * idleArm, 0, sign * 0.06 * run, 'XYZ');
          _avProcW.setFromEuler(_avEuler);
          arm.shoulder.quaternion.slerp(_avProcS, fw);
          arm.elbow.quaternion.slerp(_avProcE, fw);
          arm.wrist.quaternion.slerp(_avProcW, fw);
        };
        swingFree(armR, -1, phase - 0.06, 1.0);
        swingFree(armL, 1, phase + 0.05, 0.92);
      }

      // Селфи-режим: герой позирует перед камерой у спящего крокодила.
      // Позы заданы таблицей SELFIE_POSES в координатах героя (x вправо, лицо в -Z):
      // корпус и голова - Euler, кисти - через IK рук (solveArm), ноги - Euler с бёдрами,
      // стопами и разносом коленей, всё тело может смещаться (сидя на крокодиле и т.п.).
      // Лопаты в руках нет: она спрятана на всё время селфи, а голова сама смотрит в объектив.
      const selfieTgt = st.selfieK ? clamp(st.selfieK, 0, 1) : 0;
      selfieCur += (selfieTgt - selfieCur) * (1 - Math.exp(-stepDt * 9));
      if (Math.abs(selfieCur - selfieTgt) < 0.002) selfieCur = selfieTgt;
      const sk = selfieCur;
      if (sk > 0.002) {
        const sp = (((st.selfiePose | 0) % AV_SELFIE_POSES) + AV_SELFIE_POSES) % AV_SELFIE_POSES;
        const look = 0.5 - 0.5 * Math.cos(time * 2.2);
        const sway = Math.sin(time * 2.1) * 0.05;
        const sfTime = st.selfieT !== undefined ? st.selfieT : time;
        const poseKey = sp + (st.selfieMirror ? 'm' : 'n');
        const evalPose = (key) => {
          const idx = parseInt(key, 10);
          let p = SELFIE_POSES[idx](look, sway, sfTime);
          if (key.endsWith('m')) p = mirrorSelfiePose(p);
          return p;
        };
        // Позу сменили на ходу: въезжаем в новую из прошлой, без прыжка через всю стойку
        if (poseKey !== sfPoseKey) {
          if (sfPoseKey && selfieCur > 0.5) {
            sfFromKey = sfPoseKey;
            sfMixT = 0;
          } else {
            sfMixT = 1;
          }
          sfPoseKey = poseKey;
        }
        let pd = evalPose(poseKey);
        if (sfMixT < 1) {
          sfMixT = Math.min(1, sfMixT + stepDt / SELFIE_MIX_T);
          const sfk = sfMixT * sfMixT * (3 - 2 * sfMixT);
          pd = sfMixPose(evalPose(sfFromKey), pd, sfk);
        }
        const lerpA = (a, b, k) => a + (b - a) * k;
        // Смещение всего тела: сидя на спине крокодила, лёжа/наклоняясь к его морде.
        // Высоту таза в позе задаём жёстко (off[1]), гася процедурное «дыхание» корня:
        // иначе герой в позе плавает вверх-вниз и отрывается от песка.
        const off = pd.off || _sfZero;
        root.position.x += (off[0] * Math.cos(st.yaw) + off[2] * Math.sin(st.yaw)) * sk;
        root.position.z += (-off[0] * Math.sin(st.yaw) + off[2] * Math.cos(st.yaw)) * sk;
        root.position.y += (off[1] - rootPy) * sk;
        // Разворот/наклон всего тела (спиной к камере, лёжа на крокодиле)
        if (pd.yaw || pd.pitch || pd.roll) {
          root.rotation.set((pd.pitch || 0) * sk, rootYaw + (pd.yaw || 0) * sk, rootRoll + (pd.roll || 0) * sk);
        }
        // Корпус входит в наклон чуть раньше рук (1-(1-sk)²): голова успевает занять место в позе,
        // пока руки ещё поднимаются, и локоть не проходит сквозь неё по пути к челюсти
        const skU = 1 - (1 - sk) * (1 - sk) * (1 - sk) * (1 - sk);
        upper.rotation.x = lerpA(upper.rotation.x, pd.u[0], skU);
        upper.rotation.y = lerpA(upper.rotation.y, pd.u[1], skU);
        upper.rotation.z = lerpA(upper.rotation.z, pd.u[2], skU);
        head.rotation.x = lerpA(head.rotation.x, pd.h[0], sk);
        head.rotation.y = lerpA(head.rotation.y, pd.h[1], sk);
        head.rotation.z = lerpA(head.rotation.z, pd.h[2], sk);
        // Ноги: [бедро x, бедро z, колено x, бёдро y?, стопа x?, стопа z?]
        const sfLeg = (leg, l, baseY) => {
          if (!l) return;
          leg.hip.position.y = baseY;
          leg.hip.rotation.x = lerpA(leg.hip.rotation.x, l[0], sk);
          leg.hip.rotation.z = lerpA(leg.hip.rotation.z, l[1], sk);
          leg.hip.rotation.y = lerpA(leg.hip.rotation.y, l[3] || 0, sk);
          leg.knee.rotation.x = lerpA(leg.knee.rotation.x, l[2], sk);
          const fx = l[4] !== undefined ? l[4] : clamp(-(l[0] + l[2]) * 0.85, -0.65, 0.42);
          leg.foot.rotation.x = lerpA(leg.foot.rotation.x, fx, sk);
          leg.foot.rotation.z = lerpA(leg.foot.rotation.z, l[5] || 0, sk);
        };
        sfLeg(legL, pd.LL, AV_BASE.legL.y);
        sfLeg(legR, pd.LR, AV_BASE.legR.y);
        // Руки: цель кисти в координатах героя переводим в систему корпуса и решаем IK.
        // Кулак приходит точно в цель, локоть уходит в сторону полюса, рукава не ломаются.
        _sfInv.copy(upper.quaternion).invert();
        const sfArm = (arm, target, pole, defPole, sign) => {
          if (!target) return;
          // Живые руки: кисть не застывает в позе, а чуть дышит и покачивается,
          // цель руки тоже едва заметно гуляет - силуэт не выглядит манекеном
          const gx = 0.038 * Math.sin(sfTime * 2.3 + sign * 1.3) + 0.014 * Math.sin(sfTime * 5.7 + sign);
          const gy = 0.032 * Math.sin(sfTime * 1.9 + sign * 0.6) + 0.009 * Math.sin(sfTime * 3.7 + sign * 1.1);
          const gz = 0.028 * Math.sin(sfTime * 2.7 + sign * 0.9) + 0.009 * Math.sin(sfTime * 4.3 + sign);
          _sfTarget.set(target[0] + gx, target[1] - 0.82 + gy, target[2] + gz).applyQuaternion(_sfInv);
          const p = pole || defPole;
          solveArm(arm, _sfTarget, p[0], p[1], p[2]);
          _avIkS.copy(arm.shoulder.quaternion);
          _avIkE.copy(arm.elbow.quaternion);
          _avIkW.copy(arm.wrist.quaternion);
          // Руки входят в позу чуть позже корпуса (sk²): голова уже на месте, когда кисти поднимаются
          const skA = sk * sk;
          arm.shoulder.quaternion.slerp(_avIkS, skA);
          arm.elbow.quaternion.slerp(_avIkE, skA);
          // Кисть живая: лёгкое покачивание и поворот ладони в такт позе, а не жёсткий кол
          _avEuler.set(
            0.3 * Math.sin(sfTime * 2.4 + sign * 0.8) + 0.1 * Math.sin(sfTime * 4.8 + sign * 1.9),
            0.34 * Math.sin(sfTime * 1.8 + sign * 0.5),
            sign * (0.16 + 0.22 * Math.sin(sfTime * 2.9 + sign * 0.3)),
            'XYZ'
          );
          _avProcW.setFromEuler(_avEuler);
          arm.wrist.quaternion.slerp(_avProcW, skA);
        };
        sfArm(armL, pd.lh, pd.lp, [-0.45, -0.55, 0.5], 1);
        sfArm(armR, pd.rh, pd.rp, [0.45, -0.55, 0.5], -1);
        // В селфи-режиме лопату убираем из рук: герой позирует без неё
        shovel.visible = false;
        // Герой смотрит в камеру: голова доворачивается в сторону объектива.
        // Направление считаем по фактическому положению головы в мире (корпус может быть
        // наклонён, а тело смещено), затем переводим в систему корпуса.
        if (st.lookAt) {
          const la = st.lookAt;
          root.updateMatrixWorld(true);
          upper.getWorldQuaternion(_sfQuat);
          head.getWorldPosition(_sfHeadPos);
          head.getWorldQuaternion(_sfHeadQ);
          _sfHeadPos.add(_sfDir.set(0, 0.16, 0).applyQuaternion(_sfHeadQ));
          _sfDir.set(la.x - _sfHeadPos.x, la.y - _sfHeadPos.y, la.z - _sfHeadPos.z);
          _sfDir.applyQuaternion(_sfQuat.invert());
          const yawTo = clamp(Math.atan2(-_sfDir.x, -_sfDir.z), -1.2, 1.2);
          const pitchTo = clamp(Math.atan2(_sfDir.y, Math.hypot(_sfDir.x, _sfDir.z) || 1), -0.6, 0.85);
          const lk = sk * (pd.lookK === undefined ? 1 : pd.lookK);
          head.rotation.y = lerpA(head.rotation.y, yawTo, lk);
          head.rotation.x = lerpA(head.rotation.x, pitchTo, lk);
        }
      } else {
        sfPoseKey = '';
        sfFromKey = '';
        sfMixT = 1;
      }

      // Смерть: смертельный укус отбрасывает героя кубарем, тело летит и падает на песок
      // по рэгдоллу (см. ragStep/ragApply выше), а здесь остаётся лужа крови и оторванные
      // крокодилами части. Полёт и приземление идут в темпе st.deathT (слоу-мо учтено).
      if (st.dead) {
        deathSide = st.deathSide || 1;
        const dt0 = st.deathT || 0;
        const airT = KNOCK_AIR;
        // Лужа крови: растекается после падения и растёт по мере того, как героя рвут на части
        const tear = clamp(st.tearK || 0, 0, 1);
        const poolK = easeOut(clamp((dt0 - airT) / 0.5, 0, 1));
        bloodPool.visible = dt0 > airT - 0.06;
        bloodPool.position.set(st.x, 0.028, st.z);
        bloodPool.scale.setScalar(0.35 + 0.85 * poolK + 0.75 * tear);
      } else {
        bloodPool.visible = false;
      }
      // Пальцы: в хвате сжаты (с лёгкой пульсацией), на балансе и в селфи-позе
      // раскрываются и шевелятся — кисти перестают выглядеть застывшими.
      let curlL, curlR, spreadL, spreadR;
      if (st.dead || ragBlend > 0.5) {
        curlL = curlR = 0.35;
        spreadL = spreadR = 0.45;
      } else if (climbing) {
        const openL = Math.max(0, 1 - railW - balW);
        curlL = 1.05 * railW + 0.12 * balW + 0.55 * openL;
        spreadL = 0.85 * balW + 0.25 * openL;
        if (st.selfieMode) {
          const openR = Math.max(0, 1 - railW - balW);
          curlR = 1.05 * railW + 0.12 * balW + 0.55 * openR;
          spreadR = 0.85 * balW + 0.25 * openR;
        } else {
          curlR = 1.0;
          spreadR = 0;
        }
      } else if (st.selfieMode) {
        const gestureL = 0.42 + 0.34 * Math.sin(time * 2.6 + 0.3);
        const gestureR = 0.42 + 0.34 * Math.sin(time * 3.0 + 1.7);
        curlL = 0.3 * (1 - sk) + gestureL * sk;
        curlR = 0.3 * (1 - sk) + gestureR * sk;
        spreadL = 0.35 + 0.5 * sk * (0.5 + 0.5 * Math.sin(time * 2.2));
        spreadR = 0.35 + 0.5 * sk * (0.5 + 0.5 * Math.sin(time * 2.5 + 1.1));
      } else {
        const squeeze = 0.06 * Math.sin(time * 6.2);
        curlL = 1.0 + squeeze;
        curlR = 1.0 - squeeze * 0.6;
        spreadL = 0;
        spreadR = 0;
      }
      poseFingers(armL, curlL, spreadL, time, 1);
      poseFingers(armR, curlR, spreadR, time, -1);

      // Рэгдолл рисуется поверх процедурной позы: в полёте и на песке он главный,
      // после несмертельного укуса плавно уступает место стойке за RAG.getUp секунд.
      if (ragBlend > 0) {
        if (st.dead) ragApply(1, true);
        else ragApply(ragBlend, false);
      } else if (gettingUp) {
        getUpApply(gu, st);
      }
      // Оторванные крокодилами части тела: полёт в пасть, болтанка в челюстях,
      // проглатывание. Идёт после рэгдолла: часть отрывается уже из его позы.
      if (st.dead) updateChunks(st.parts);
    },
  };

  return anim;
}
