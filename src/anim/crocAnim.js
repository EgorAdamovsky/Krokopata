import { clamp, rand, easeOutCubic } from '../config.js';

// Крокодил подпрыгивает при броске/выходе из воды на 0.3 с (амплитуда this.hopAmp).
const HOP_DUR = 0.3;
// Время плавного перехода позы при смене состояния крокодила (сек)
const STATE_BLEND = 0.16;

// Кости и оси, по которым идёт переход: поза тела, голова, челюсть, лапы и хвост.
// Мимика (веки, брови, зрачки) уже сглажена своими множителями и сюда не входит.
const poseChannels = (c) => {
  if (c._poseCh) return c._poseCh;
  const ch = [];
  const add = (vec, comp) => ch.push([vec, comp]);
  for (const comp of ['x', 'y', 'z']) {
    add(c.rig.position, comp);
    add(c.rig.rotation, comp);
    add(c.rig.scale, comp);
  }
  add(c.jawPivot.rotation, 'x');
  add(c.headPivot.position, 'z');
  for (const comp of ['x', 'y', 'z']) add(c.headPivot.rotation, comp);
  for (const leg of c.legs) {
    add(leg.group.rotation, 'x');
    add(leg.group.rotation, 'z');
    add(leg.group.position, 'y');
    add(leg.shin.rotation, 'x');
    add(leg.foot.rotation, 'x');
  }
  for (const seg of c.tail) {
    add(seg.rotation, 'x');
    add(seg.rotation, 'y');
  }
  c._poseCh = ch;
  return ch;
};

/**
 * Анимация крокодила: веки и эмоции (брови, зрачки, свечение глаз), пасть, корпус,
 * змеиная волна по сегментам, голова, лапы, хвост, прыжок и плавание.
 * Вызывается как animateCrocodile.call(this, dt) из Crocodile.animate (src/crocodile.js):
 * весь ИИ и физика состояний остаются в классе, здесь только движение и мимика.
 */
export function animateCrocodile(dt) {
    this.animTime += dt;
    const state = this.state;
    // При смене состояния поза не должна прыгать: снимаем прошлую и плавно приходим в новую
    if (this._poseState !== state) {
      if (this._poseLast && dt > 0) {
        this._poseFrom = this._poseLast.slice();
        this._poseBlend = 0;
      }
      this._poseState = state;
    }
    const isSwim = state === 'swim';
    const isDive = state === 'dive';
    const targetInt = this.moving ? 1 : 0;
    const lerpK = 1 - Math.exp(-dt * 9);
    this.walkInt += (targetInt - this.walkInt) * lerpK;

    this.flash = Math.max(0, this.flash - dt * 6.5);
    this.squash = Math.max(0, this.squash - dt * 5.2);
    this.hitWhip = Math.max(0, this.hitWhip - dt * 6.0);

    // Мигание; спящий крокодил держит веки плотно закрытыми
    const sleeping = this.isSleeping();
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blink = 0.16;
      this.blinkTimer = rand(1.8, 4.6);
    }
    if (this.blink > 0) this.blink = Math.max(0, this.blink - dt);
    const lidBase = this.blink > 0 ? Math.sin(clamp(this.blink / 0.16, 0, 1) * Math.PI) : 0;
    // Ярость после удара по морде, вторая фаза босса и трусливое поражение (убегает или добит)
    const raging = (this.rageT > 0 || this.enraged) && !this.defeated && !sleeping;
    const coward = this.defeated && !sleeping;
    let lidTarget = lidBase;
    if (sleeping) lidTarget = 1;
    else if (state === 'stir') lidTarget = 0.4 + 0.2 * Math.sin(this.stateTime * 20);
    else if (state === 'windup' || state === 'lunge') lidTarget = this.hitWhip > 0 ? lidBase : Math.max(lidBase, 0.18);
    else if (raging) lidTarget = Math.max(lidBase, 0.16 + 0.05 * Math.sin(this.animTime * 24));
    else if (state === 'flee' || state === 'recover') lidTarget = lidBase;
    this.lidCur += (lidTarget - this.lidCur) * (1 - Math.exp(-dt * 10));
    if (sleeping && this.lidCur > 0.985) this.lidCur = 1;
    const lid = this.lidCur;

    // Эмоции: брови и глаза. browTilt больше нуля поднимает внутренние концы бровей (испуг, удивление),
    // меньше нуля опускает их к переносице (злость), browWobble кривит брови вразнобой (голова кругом)
    let browTilt = 0.16;
    let browLift = 0;
    let browWobble = 0;
    let pupilK = 1;
    let eyeK = 1;
    if (sleeping) {
      browTilt = 0.04;
      browLift = -0.012;
      pupilK = 1;
    } else if (state === 'stir') {
      browTilt = 0.1 + 0.14 * Math.sin(this.stateTime * 16);
      browLift = 0.02;
      pupilK = 0.85;
    } else if (state === 'windup') {
      const wk = clamp(this.stateTime / this.windupTime, 0, 1);
      browTilt = -0.3 - 0.16 * wk;
      browLift = -0.026 - 0.012 * wk;
      pupilK = 0.62;
      eyeK = 0.94;
    } else if (state === 'lunge') {
      browTilt = -0.5;
      browLift = -0.04;
      pupilK = 0.5;
      eyeK = 0.92;
    } else if (state === 'recover') {
      browTilt = 0.5;
      browLift = 0.05;
      browWobble = 0.06 * Math.sin(this.animTime * 12);
      pupilK = 1.3;
      eyeK = 1.08;
    } else if (state === 'chase') {
      browTilt = -0.34;
      browLift = -0.022;
      pupilK = 0.66;
    } else if (state === 'stunned') {
      if (this.stunOpen) {
        browTilt = 0.42;
        browLift = 0.045;
        browWobble = 0.2 * Math.sin(this.animTime * 9.5);
        pupilK = 1.32;
        eyeK = 1.08;
      } else {
        browTilt = -0.2;
        browLift = -0.02;
        browWobble = 0.1 * Math.sin(this.animTime * 8);
        pupilK = 0.8;
      }
    } else if (state === 'flee') {
      browTilt = 0.5;
      browLift = 0.05;
      pupilK = 1.34;
      eyeK = 1.1;
    } else if (state === 'idle') {
      browTilt = this.baskOpen ? 0.22 : 0.14;
      browLift = this.baskOpen ? 0.012 : 0;
    }
    if (raging) {
      // Бесится: брови к переносице, зрачки в точку, морда мелко дёргается от злости
      browTilt = -0.62 - 0.06 * Math.sin(this.animTime * 19);
      browLift = -0.056 + 0.012 * Math.sin(this.animTime * 27);
      browWobble = 0.026 * Math.sin(this.animTime * 23);
      pupilK = 0.42;
      eyeK = 1.05;
    } else if (coward && (state === 'flee' || state === 'stunned' || state === 'idle' || state === 'recover')) {
      // Трусливо признаёт поражение: брови домиком, зрачки во всё глазное яблоко, жалобная дрожь
      browTilt = 0.66 + 0.08 * Math.sin(this.animTime * 7.5);
      browLift = 0.062 + 0.008 * Math.sin(this.animTime * 13);
      browWobble = 0.17 * Math.sin(this.animTime * 11.5);
      pupilK = 1.42 + 0.05 * Math.sin(this.animTime * 9);
      eyeK = 1.15;
    }
    const exprK = 1 - Math.exp(-dt * 12);
    this.browTiltCur += (browTilt - this.browTiltCur) * exprK;
    this.browLiftCur += (browLift - this.browLiftCur) * exprK;
    this.pupilCur += (pupilK - this.pupilCur) * exprK;
    this.eyeKCur += (eyeK - this.eyeKCur) * exprK;
    for (const b of this.brows) {
      b.mesh.rotation.z = -b.side * this.browTiltCur + browWobble;
      b.mesh.position.y = b.y + this.browLiftCur;
    }
    const pK = this.pupilCur;
    const pupilLen = clamp(1 + (1 - pK) * 0.25, 0.9, 1.15);
    for (const e of this.eyes) {
      e.eye.scale.set(this.eyeKCur, Math.max(0.03, 0.95 * (1 - lid * 0.97)), 0.9 * (0.7 + 0.3 * this.eyeKCur));
      e.pupil.scale.set(
        0.38 * pK,
        Math.max(0.02, 1.05 * (1 - lid * 0.98) * pupilLen),
        0.62 * pK,
      );
      // Сжатый зрачок иначе утопает внутрь яблока — подвигаем его к поверхности глаза
      const eyeRx = 0.095 * this.eyeKCur;
      const eyeRz = 0.9 * (0.7 + 0.3 * this.eyeKCur) * 0.095;
      const dxRatio = 0.055 / eyeRx;
      const surfaceZ = 0.26 + eyeRz * Math.sqrt(Math.max(0, 1 - dxRatio * dxRatio));
      e.pupil.position.z = surfaceZ - 0.62 * pK * 0.04 + 0.004 * (1 - pK);
    }

    // Свечение материалов при ударе
    const emissive = this.flash * 0.9;
    this.mats.skin.emissiveIntensity = emissive;
    this.mats.brow.emissiveIntensity = emissive;
    const targetGlow = sleeping ? 0 : state === 'windup' ? 1 : state === 'lunge' ? 0.85 : raging ? 0.6 : state === 'chase' ? 0.3 : state === 'recover' ? 0.2 : 0;
    this.eyeGlow += (targetGlow - this.eyeGlow) * (1 - Math.exp(-dt * 8));
    const nightEye = this.night ? (sleeping ? 0.05 : state === 'idle' ? 0.55 : 1.15) : 0;
    // Красные глаза у яростного крокодила (обычный удар или вторая фаза босса)
    const angryNow = raging && !coward ? 1 : 0;
    this.angerK += (angryNow - this.angerK) * (1 - Math.exp(-dt * 9));
    if (Math.abs(this.angerK - angryNow) < 0.002) this.angerK = angryNow;
    const aK = clamp(this.angerK, 0, 1);
    this.mats.eye.color.copy(this._eyeBase).lerp(this._eyeAngry, aK);
    this.mats.eye.emissive.copy(this._eyeBaseEm).lerp(this._eyeAngryEm, aK);
    // При ярости приглушаем свечение: ACES иначе вымывает чистый красный в оранжевый
    const eyeEm = 0.55 + this.eyeGlow * 1.15 + nightEye;
    this.mats.eye.emissiveIntensity = eyeEm + (1.15 - eyeEm) * aK;

    // Пасть (селфи-режим может приоткрыть её для позы «голова в пасть»)
    if (typeof this.mouthOverride === 'number') this.mouthTarget = this.mouthOverride;
    const mouthSpeed = state === 'lunge' ? 38 : state === 'recover' ? 9 : 11;
    this.mouthOpen += (this.mouthTarget - this.mouthOpen) * (1 - Math.exp(-dt * mouthSpeed));
    let jawAngle = this.mouthOpen;
    if (state === 'recover') jawAngle += 0.05 * Math.sin(this.animTime * 11);
    if ((state === 'idle') && this.baskOpen) jawAngle += 0.02 * Math.sin(this.animTime * 3.1 + this.phase);
    if (state === 'windup') {
      // Пасть раскрывается всё шире, челюсти мелко трясутся перед броском
      const wk = clamp(this.stateTime / this.windupTime, 0, 1);
      jawAngle += 0.035 * Math.sin(this.animTime * 54) * wk;
      if (wk > 0.7) jawAngle = Math.min(1.04, jawAngle + (wk - 0.7) * 0.38);
    }
    if (state === 'stunned' && this.stinkTime > 0) {
      jawAngle += 0.055 * Math.sin(this.animTime * 15);
    }
    if (raging && state !== 'lunge' && state !== 'stunned') {
      // Скалит зубы и рычит
      jawAngle += 0.075 + 0.035 * Math.sin(this.animTime * 27);
    } else if (coward && state === 'flee') {
      // Жалобно скулит, зубы мелко стучат
      jawAngle += 0.04 + 0.028 * Math.sin(this.animTime * 21);
    }
    this.jawPivot.rotation.x = jawAngle;

    const windK = state === 'windup' ? clamp(this.stateTime / this.windupTime, 0, 1) : 0;
    const lungeK = state === 'lunge' ? clamp(this.stateTime / this.lungeDur, 0, 1) : 0;
    const recK = state === 'recover' ? clamp(this.stateTime / this.recoverTime, 0, 1) : 0;
    const stunK = state === 'stunned' ? clamp(this.stateTime / this.stunTime, 0, 1) : 0;
    const diveK = isDive ? clamp(this.stateTime / this.diveDur, 0, 1) : 0;
    const rear = easeOutCubic(windK);
    const lungeArc = Math.sin(lungeK * Math.PI);

    // Корпус
    const rig = this.rig;
    const sq = this.squash;
    const breathe = Math.sin(this.animTime * (sleeping ? 1.05 : 1.9) + this.phase) * (sleeping ? 0.024 : 0.012);
    let rigY = isSwim || isDive ? 0 : Math.abs(Math.sin(this.walkPhase)) * 0.07 * this.walkInt;
    let rigX = 0;
    let rotX = 0;
    let rotY = 0;
    let rotZ = 0;
    // В покое крокодил медленно переносит вес с боку на бок: поза не выглядит замороженной
    if (state === 'idle' && !sleeping) {
      rotZ += Math.sin(this.animTime * 0.62 + this.phase * 0.7) * 0.03;
      rigX += Math.sin(this.animTime * 0.45 + this.phase) * 0.02;
    }
    // Змеиная волна: основную работу теперь делает цепочка сегментов тела (см. ниже),
    // корпус только чуть доворачивает и сдвигается в такт
    const wavePhase = isSwim ? this.animTime * 3.2 : this.walkPhase;
    if (!isSwim && !isDive) {
      const w = this.walkInt;
      rotY += Math.sin(wavePhase) * 0.12 * w;
      rotZ += Math.sin(wavePhase * 2) * 0.06 * w;
      rigX += Math.sin(wavePhase - 0.75) * 0.09 * w;
    } else if (isSwim) {
      rigX += Math.sin(wavePhase - 0.75) * 0.04;
    } else if (isDive) {
      rotY += Math.sin(diveK * Math.PI) * 0.12 * this.hitSide;
    }
    let sclX = 1 + sq * 0.13;
    let sclY = 1 - sq * 0.17 + breathe;
    let sclZ = 1 + sq * 0.11;

    if (state === 'windup') {
      // Приседает и сжимается, как пружина, корпус отъезжает назад, трясётся от нетерпения
      rotX -= 0.20 * rear;
      rigY -= 0.04 * rear;
      sclY += -0.06 * rear;
      sclZ -= 0.12 * rear;
      rotZ += Math.sin(this.animTime * 44) * 0.03 * windK;
      rigY += Math.sin(this.animTime * 30) * 0.014 * windK;
    } else if (state === 'lunge') {
      // Рывок всем телом: корпус вытягивается и подпрыгивает вперёд
      rotX += 0.16 * lungeArc;
      sclZ += 0.25 * lungeArc;
      rigY += 0.16 * lungeArc;
      rotZ += Math.sin(lungeK * Math.PI * 2) * 0.07 * lungeArc;
    } else if (state === 'stir') {
      rotZ += 0.12 * Math.sin(this.stateTime * 26) * (1 - this.stateTime / this.stirTime);
      rigY += 0.03 * Math.abs(Math.sin(this.stateTime * 18));
      rotX += 0.06 * Math.sin(clamp(this.stateTime / this.stirTime, 0, 1) * Math.PI);
    } else if (state === 'recover') {
      // Тяжело дышит, оседает на брюхо и пошатывается
      const pant = Math.sin(this.animTime * 11);
      rigY -= 0.07 * (1 - recK * 0.3);
      sclY += -0.06 + 0.045 * pant;
      rotX += 0.06 * pant + 0.06 * (1 - recK * 0.4);
      rotZ += Math.sin(this.animTime * 3.4) * 0.055 * (1 - recK * 0.35);
    } else if (state === 'stunned') {
      const fade = Math.max(0, 1 - stunK);
      rotZ += Math.sin(this.stateTime * 26) * 0.2 * fade;
      rotX += Math.sin(this.stateTime * 21) * 0.06 * fade;
      rigY += Math.abs(Math.sin(this.stateTime * 14)) * 0.05 * fade;
      sclX += Math.sin(this.stateTime * 31) * 0.03 * fade;
      if (this.stinkTime > 0) {
        // Вонь: крокодил брезгливо мотает корпусом и пытается отпрянуть
        rigY -= 0.03 * fade;
        rotX -= 0.06 * fade + 0.035 * Math.sin(this.stateTime * 9);
        rotZ += Math.sin(this.stateTime * 12) * 0.07 * fade;
      }
    } else if (isDive) {
      rotX += -0.38 * Math.sin(diveK * Math.PI) + 0.52 * Math.pow(diveK, 2.2);
      sclZ += 0.08;
    }

    if (raging && state !== 'windup' && state !== 'lunge' && state !== 'stunned') {
      // Трясётся от злости, подаётся вперёд и вот-вот кинется
      rotX += 0.035;
      rotZ += Math.sin(this.animTime * 41) * 0.03;
      rigY += Math.abs(Math.sin(this.animTime * 23)) * 0.02;
      sclY += 0.014 * Math.sin(this.animTime * 31);
    } else if (coward && state === 'flee') {
      // Сжался, подрагивает на бегу, хвост поджат
      rotX += 0.05;
      rigY -= 0.02;
      rotZ += Math.sin(this.animTime * 34) * 0.026;
      sclY += -0.02 + 0.012 * Math.sin(this.animTime * 29);
    }

    if (isSwim) {
      rotX += 0.045 * Math.sin(this.animTime * 2.1);
      rotZ += Math.sin(this.animTime * 2.4 + this.phase) * 0.085;
      rotY += Math.sin(this.animTime * 2.8 + this.phase) * 0.06;
    } else if (!isDive) {
      rotZ += Math.sin(this.walkPhase) * 0.05 * this.walkInt;
    }

    if (this.hopTime > 0) {
      rigY += Math.sin((1 - this.hopTime / HOP_DUR) * Math.PI) * this.hopAmp;
    }

    rig.position.x = rigX;
    rig.position.y = rigY;
    rig.rotation.set(rotX, rotY, rotZ);
    rig.scale.set(sclX, sclY, sclZ);

    // Змеиная волна по сегментам тела: от шеи к хвосту, каждый следующий сегмент отстаёт по фазе.
    // В покое волна еле заметна, на бегу и в плавании широкая, в выпаде тело вытягивается в струну.
    const bodyBase = isSwim
      ? [0.13, 0.2, 0.25, 0.27, 0.28]
      : state === 'lunge'
        ? [0.04, 0.07, 0.1, 0.12, 0.14]
        : isDive
          ? [0.05, 0.07, 0.08, 0.08, 0.08]
          : [0.10, 0.15, 0.19, 0.21, 0.23];
    const bodyW = isSwim || isDive || state === 'lunge' ? 1 : Math.max(this.walkInt, 0.28);
    const bodyCount = this.bodySegs.length;
    for (let i = 0; i < bodyCount; i++) {
      let ang = Math.sin(wavePhase - i * 0.62) * bodyBase[i] * bodyW;
      if (state === 'windup') ang *= 0.45 - 0.1 * rear;
      // В выпаде тело чуть выгибается в сторону удара, хвост уходит в противоположную
      if (state === 'lunge') ang -= this.hitSide * 0.06 * lungeArc * (i / (bodyCount - 1));
      // В оглушении по телу пробегает мелкая дрожь
      if (state === 'stunned') ang += Math.sin(this.stateTime * 18 - i * 0.8) * 0.05 * Math.max(0, 1 - stunK);
      this.bodySegs[i].rotation.y = ang;
    }

    // Голова
    let hx = 0.022 * Math.sin(this.animTime * 1.4 + this.phase);
    if (isSwim) hx += 0.06 * Math.sin(this.animTime * 2.0);
    if (state === 'stir') hx += -0.16 * Math.sin(clamp(this.stateTime / this.stirTime, 0, 1) * Math.PI);
    if (sleeping) hx += -0.06;
    if (state === 'windup') hx -= 0.5 * rear;
    if (state === 'lunge') hx += 0.22 * lungeArc;
    if (state === 'recover') hx += -0.2 + 0.11 * Math.sin(this.animTime * 9.5) - 0.05 * recK;
    if (state === 'stunned') hx += -0.1 + 0.07 * Math.sin(this.animTime * 14 + 1) + (this.stinkTime > 0 ? 0.09 * Math.sin(this.stateTime * 23) : 0);
    if (isDive) hx += -0.14 * Math.sin(diveK * Math.PI) + 0.1 * diveK;
    if (raging && state !== 'stunned') {
      // Набычился: голова опущена, рога вперёд
      hx += 0.12 + 0.04 * Math.sin(this.animTime * 18);
    } else if (coward && state === 'flee') {
      // Голова опущена, испуганно оглядывается на преследователя
      hx += 0.1 + 0.03 * Math.sin(this.animTime * 19);
    } else if (state === 'stunned' && coward) {
      hx += -0.1 + 0.08 * Math.sin(this.animTime * 16);
    }

    this.headPivot.position.z =
      this.headBaseZ +
      (state === 'lunge' ? lungeArc * 0.55 : 0) -
      (state === 'windup' ? rear * 0.16 : 0) -
      (state === 'recover' ? recK * 0.04 : 0);
    this.headPivot.rotation.x = hx;

    let hy = 0.04 * Math.sin(this.animTime * 0.8 + this.phase);
    // Голова осматривается по сторонам: у каждого крокодила свой ритм и любимая сторона
    const lookT = state === 'idle' && !sleeping ? this.lookTarget : 0;
    this.lookCur += (lookT - this.lookCur) * (1 - Math.exp(-dt * 2.2));
    hy += this.lookCur * 0.42;
    // Голова сидит на первом сегменте тела, опаздывает за волной и сама чуть покачивается, по-крокодильи
    if (sleeping) hy = 0.015 * Math.sin(this.animTime * 0.7 + this.phase);
    else if (isSwim) hy = 0.18 * Math.sin(wavePhase - 1.15);
    else hy += Math.sin(wavePhase - 1.15) * 0.24 * this.walkInt + 0.07 * Math.sin(this.animTime * 1.2 + this.phase) * (1 - this.walkInt);
    if (state === 'recover') hy += Math.sin(this.animTime * 5.8) * 0.14 * (1 - recK * 0.35);
    if (state === 'stunned') {
      const fadeY = Math.max(0, 1 - stunK);
      hy += Math.sin(this.stateTime * 20) * 0.22 * fadeY;
      // Перепачканный говном мотает головой из стороны в сторону, как отбиваясь от вони
      if (this.stinkTime > 0) hy += Math.sin(this.stateTime * 42) * 0.42 * fadeY;
    }
    // Остаточная тряска головой после того, как очухался
    if (this.headShakeT > 0 && state !== 'stunned') {
      const hk = Math.min(1, this.headShakeT / 0.5);
      hy += Math.sin(this.animTime * 44) * 0.3 * hk;
    }
    if (state === 'windup') {
      hy = hy * 0.25 + Math.sin(this.animTime * 38) * 0.03 * windK;
    }
    if (raging && state !== 'stunned') hy += Math.sin(this.animTime * 26) * 0.09;
    else if (coward && state === 'flee') hy += Math.sin(this.animTime * 6.5) * 0.26;
    hy += this.hitWhip * this.hitSide * 0.32;
    this.headPivot.rotation.y = hy;

    let hz = 0;
    // Наклон головы к выбранной стороне: крокодил как будто разглядывает что-то вдалеке
    hz += this.lookCur * 0.07 * this.lookTilt;
    if (state === 'stunned') {
      const fadeZ = Math.max(0, 1 - stunK);
      hz += Math.sin(this.stateTime * 17) * 0.12 * fadeZ + Math.sin(this.stateTime * 23) * 0.06 * fadeZ;
      if (this.stinkTime > 0) hz += Math.sin(this.stateTime * 38) * 0.14 * fadeZ;
    }
    if (this.headShakeT > 0 && state !== 'stunned') {
      hz += Math.sin(this.animTime * 39) * 0.1 * Math.min(1, this.headShakeT / 0.5);
    }
    if (state === 'windup') hz += Math.sin(this.animTime * 40) * 0.03 * windK;
    if (state === 'lunge') hz += Math.sin(lungeK * Math.PI) * -0.13 * this.hitSide;
    this.headPivot.rotation.z = hz;

    // Лапы: бедро качает шаг, колено подгибает голень на выносе вперёд, ступня остаётся носком вперёд
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      const side = leg.side;
      if (isSwim) {
        // В воде лапы гребут, растопырены в стороны
        const paddle = Math.sin(this.animTime * 4.2 + i * 1.7);
        leg.group.rotation.x = 0.34 + paddle * 0.3;
        leg.group.rotation.z = side * 0.26;
        leg.group.position.y = leg.baseY;
        leg.shin.rotation.x = -0.5 - paddle * 0.22;
        leg.foot.rotation.x = 0.55 + paddle * 0.15;
      } else if (isDive) {
        // Нырок: лапы прижаты и вытянуты назад
        leg.group.rotation.x = -0.85 + Math.sin(this.animTime * 12 + i) * 0.08;
        leg.group.rotation.z = side * 0.32;
        leg.group.position.y = leg.baseY;
        leg.shin.rotation.x = 0.35;
        leg.foot.rotation.x = 0.55;
      } else {
        const stride = state === 'flee' ? 1.0 : state === 'chase' ? 0.95 : state === 'lunge' ? 0.4 : 0.78;
        const swing = Math.sin(this.walkPhase + leg.phase) * this.walkInt;
        const rearK = state === 'windup' ? 0.2 * rear : 0;
        leg.group.rotation.x = swing * stride - rearK;
        leg.group.rotation.z = side * 0.16;
        leg.group.position.y = leg.baseY + Math.max(0, Math.cos(this.walkPhase + leg.phase)) * 0.07 * this.walkInt;
        // На выносе вперёд (swing < 0) колено сгибается, поднимая ступню над песком
        leg.shin.rotation.x = Math.max(0, -swing) * 0.6 + rearK * 0.5;
        leg.foot.rotation.x = -(leg.group.rotation.x + leg.shin.rotation.x) * 0.55;
      }
    }

    // Хвост: волна бежит по сегментам, к кончику амплитуда растёт, как у настоящего крокодила
    let tailSway = isSwim ? 0.44 : state === 'lunge' ? 0.34 : state === 'windup' ? 0.16 : state === 'stunned' ? 0.06 : 0.2 + 0.42 * this.walkInt;
    let tailPhase = isSwim ? this.animTime * 4.4 : state === 'lunge' ? this.animTime * 1.5 : this.walkPhase * 1.05 + this.animTime * 0.55;
    if (raging && !isSwim && !isDive && state !== 'stunned') {
      // Хлещет хвостом от злости
      tailSway += 0.13;
      tailPhase += this.animTime * 2.8;
    }
    for (let i = 0; i < this.tail.length; i++) {
      const seg = this.tail[i];
      const grow = 0.7 + i * 0.32;
      const wave = isDive ? 0.04 : Math.sin(tailPhase - i * 0.7 + this.phase * 0.2) * tailSway * grow;
      // Короткий ленивый хлопок хвостом: волна быстро пробегает от хвоста к кончику
      const flick =
        this.flickT > 0 && !sleeping && !isDive
          ? Math.sin((1 - this.flickT / 0.55) * Math.PI) * Math.sin(this.animTime * 24 - i * 1.0) * 0.2 * grow
          : 0;
      seg.rotation.y = (i === 0 ? 0.07 : 0.04) + wave + flick + (state === 'lunge' ? -this.hitSide * 0.09 * lungeArc : 0);
      let tailX = isSwim ? Math.sin(this.animTime * 4.0 - i * 0.5) * 0.055 : isDive ? -0.1 * diveK : 0;
      if (state === 'windup') tailX += (i === 0 ? 0.2 : i === 1 ? 0.06 : 0) * rear;
      if (coward && !isSwim && !isDive) {
        // Поджал хвост между задними лапами
        tailX -= (0.055 + 0.022 * i) * (1 + 0.35 * Math.sin(this.animTime * 18 + i * 0.6));
      }
      seg.rotation.x = tailX;
    }

    // Плавный переход позы после смены состояния: новая поза подмешивается к снятой прошлой
    const poseCh = poseChannels(this);
    const nCh = poseCh.length;
    if (!this._poseLast || this._poseLast.length !== nCh) this._poseLast = new Float64Array(nCh);
    let blendK = 1;
    if (this._poseFrom && this._poseBlend < 1) {
      if (dt > 0) {
        this._poseBlend = Math.min(1, this._poseBlend + dt / STATE_BLEND);
        const t = this._poseBlend;
        blendK = 1 - (1 - t) * (1 - t) * (1 - t);
      } else {
        blendK = 0;
      }
    }
    for (let i = 0; i < nCh; i++) {
      const [vec, comp] = poseCh[i];
      let v = vec[comp];
      if (blendK < 1) {
        v = this._poseFrom[i] + (v - this._poseFrom[i]) * blendK;
        vec[comp] = v;
      }
      this._poseLast[i] = v;
    }
    if (blendK >= 1) this._poseFrom = null;

    // Компенсация земли: после расстановки всех частей проверяем самую низкую вершину тела
    // и приподнимаем риг, чтобы морда, хвост или лапы не уходили ниже песка. В воде и нырке не трогаем.
    if (!isSwim && !isDive) {
      if (!this._groundMeshes) {
        this._groundMeshes = [];
        this.rig.traverse((o) => {
          if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) this._groundMeshes.push(o);
        });
      }
      this.rig.updateWorldMatrix(true, true);
      let minY = Infinity;
      const meshes = this._groundMeshes;
      for (let mi = 0; mi < meshes.length; mi++) {
        const pos = meshes[mi].geometry.attributes.position;
        const arr = pos.array;
        const stride = pos.itemSize;
        const e = meshes[mi].matrixWorld.elements;
        for (let k = 0; k + 2 < arr.length; k += stride) {
          const wy = e[1] * arr[k] + e[5] * arr[k + 1] + e[9] * arr[k + 2] + e[13];
          if (wy < minY) minY = wy;
        }
      }
      const groundY = 0.045;
      if (minY < groundY && minY > -10) {
        this.rig.position.y += (groundY - minY) / (this.root.scale.y || 1);
      }
    }

    // Кольцо-телеграф под крокодилом: красное на замахе, золотое в окне крита и у спящего
    const showRing = state === 'windup' || state === 'recover' || sleeping;
    if (showRing) {
      const ringPos = (off) => {
        this.alertRing.position.set(
          this.x + Math.sin(this.yaw) * off * this.worldScale,
          0.055,
          this.z + Math.cos(this.yaw) * off * this.worldScale,
        );
      };
      const bossK = this.isBoss ? 1.25 : 1;
      const baseScale = Math.max(0.75, this.worldScale);
      this.alertRing.visible = true;
      if (state === 'windup') {
        const k = clamp(this.stateTime / this.windupTime, 0, 1);
        const pulse = 0.5 + 0.5 * Math.sin(this.stateTime * (22 + 38 * k));
        ringPos(1.25);
        this.mats.ringRim.color.setHex(0xff3b2f);
        this.mats.ringFill.color.setHex(0xff3b2f);
        const s = (0.8 + k * 0.5) * bossK * baseScale;
        this.alertRing.scale.setScalar(s);
        this.mats.ringFill.opacity = 0.1 + 0.13 * pulse + 0.08 * k;
        this.mats.ringRim.opacity = 0.55 + 0.4 * pulse;
      } else if (state === 'recover') {
        // Окно крита: золотое кольцо сжимается к концу окна, чтобы было видно, сколько ещё бить
        const k = clamp(this.stateTime / this.recoverTime, 0, 1);
        const pulse = 0.5 + 0.5 * Math.sin(this.stateTime * 16);
        ringPos(1.25);
        this.mats.ringRim.color.setHex(0xffd84a);
        this.mats.ringFill.color.setHex(0xffd84a);
        const s = (1.32 - 0.34 * k) * bossK * baseScale;
        this.alertRing.scale.setScalar(s);
        this.mats.ringFill.opacity = 0.1 + 0.12 * pulse;
        this.mats.ringRim.opacity = 0.62 + 0.34 * pulse;
      } else {
        // Спящий: мягкое золотое кольцо, чтобы было видно, кого можно тихо критовать
        const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 2.4 + this.phase);
        ringPos(1.05);
        this.mats.ringRim.color.setHex(0xffe9a0);
        this.mats.ringFill.color.setHex(0xffe9a0);
        const s = (1.02 + 0.07 * pulse) * baseScale;
        this.alertRing.scale.setScalar(s);
        this.mats.ringFill.opacity = 0.03 + 0.04 * pulse;
        this.mats.ringRim.opacity = 0.3 + 0.22 * pulse;
      }
    } else {
      this.alertRing.visible = false;
    }
}
