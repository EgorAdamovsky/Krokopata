export const ARENA = {
  fenceRadius: 20.6,
  playerBound: 18.9,
  crocBound: 18.2,
  pool: { x: 0, z: -7, r: 5.8 },
  playerStart: { x: 0, z: 10.5 },
  eyeHeight: 1.68,
  baseFov: 74,
  titleFov: 60,
};

export const SHIFT_NAMES = [
  'Залаз в вольер',
  'Ночной стрим',
  'Босс на связи',
  'Сонный час',
  'Хайп в вольере',
  'Свет выключили',
  'Вольер в огне',
  'Последний дубль',
];

/** Чётные ролики, ночные: темно, крокодилы спят, работает стелс. */
export const isNightShift = (n) => n % 2 === 0;

export const CROC_NAMES = [
  'Гена', 'Клавдия', 'Борис', 'Люся', 'Аркадий', 'Зина', 'Толян', 'Марго',
  'Фёдор', 'Снежана', 'Кузя', 'Роза', 'Валера', 'Тоня', 'Гоша', 'Лариса',
  'Барсик', 'Мурка', 'Чебурашка', 'Шрек', 'Дракоша', 'Годзилла', 'Крок',
  'Патрик', 'Джордж', 'Матильда', 'Вася', 'Петя', 'Катя', 'Оля', 'Маша',
  'Серёга', 'Димон', 'Лёха', 'Света', 'Наташа', 'Игорь', 'Олег', 'Саша',
];

// Точки на суше: не в бассейне и не на старте игрока. Первые пять, стартовая смена.
export const SPAWN_POINTS = [
  { x: -4.2, z: 0.8 },
  { x: 4.4, z: 0.4 },
  { x: 0.0, z: 3.1 },
  { x: -8.2, z: 5.0 },
  { x: 8.3, z: 4.7 },
  { x: -11.4, z: 9.0 },
  { x: 11.6, z: 9.2 },
  { x: -6.6, z: 13.8 },
  { x: 6.8, z: 14.1 },
  { x: -12.4, z: 2.0 },
  { x: 12.1, z: 2.2 },
];

export const CROC_PALETTE = [
  0x537d3a, 0x4a7440, 0x5c8540, 0x486b36, 0x638843, 0x4f7a48,
  0x6b8f3e, 0x456b2e, 0x7a9a4a, 0x3f5e2a, 0x86a855, 0x5a7a33,
  0x6a5a3a, 0x5a4a2a, 0x7a6a4a, 0x4a3a1a,
];

// Удар лопатой плашмя сверху вниз, как молотом: замах 0.15 с, спуск 0.09 с до контакта, проводка 0.09 с, возврат
export const SHOVEL = {
  duration: 0.54,
  hitTime: 0.24,
  range: 4.4,
  yawTol: 0.46,
  pitchTol: 0.7,
  score: 100,
  critScore: 220,
  critDamage: 2,
  // Догнал убегающего крокодила и успел хлопнуть до того, как он нырнул
  chaseScore: 180,
  chaseStun: 0.72,
  chaseCritStun: 1.05,
};

export const SAND = {
  // Песок не восстанавливается сам: один клик ЛКМ по земле, песок на лопате, потом ПКМ швыряет.
  cooldown: 0.45,
  travel: 0.34,
  range: 18,
  yawTol: 0.17,
  pitchTol: 0.42,
  score: 400,
  digTime: 0.52,
  digPitch: -0.3,
  digNoise: 2.7,
  throwNoise: 1.6,
};

// Стелс: Shift, присесть и красться. Ночью тихий бонк спящего даёт двойной урон.
export const NIGHT = {
  sneakSpeed: 1.9,
  crouchEye: 0.54,
  crouchFov: 5,
  crouchLerp: 13,
  wakeSneak: 1.5,
  wakeNormal: 6.2,
  behindFactor: 0.5,
  stirTime: 0.7,
  noiseStep: 3.4,
  noiseSwing: 2.0,
  noiseBonk: 8.0,
  noiseSneakBonk: 1.6,
  noiseDive: 7.5,
  noiseSand: 1.8,
  sneakScore: 320,
};

// Кучки, которые крокодилы оставляют на песке. Говно работает так же, как песок:
// ЛКМ зачерпывает кучку лопатой, ПКМ бросает её в открытую пасть. Только эффективнее песка.
export const POOP = {
  range: 3.5,
  yawTol: 0.42,
  pitchTol: 0.62,
  scoopTime: 0.34,
  scoopScore: 120,
  cooldown: 0.46,
  hitScore: 260,
  hitDamage: 2,
  stun: 1.4,
  throwScore: 600,
  missScore: 180,
  missDamage: 1,
  missStun: 1.2,
  throwNoise: 1.8,
  countBase: 2,
  maxPiles: 5,
  spawnEvery: 9,
};

// Замедление в момент броска крокодила: время почти встаёт, на экране появляется
// компактный QTE на ЛКМ (на телефоне - кнопка лопаты). Камера не наезжает и не крутится,
// чтобы игрок видел, что происходит. Пока горит окно уворота, включается супер-слоу-мо:
// время идёт ещё медленнее (superScale), но картинка остаётся чёткой и спокойной.
// Отдельного рывка нет, уйти от броска можно только через это окно.
export const SLOWMO = {
  duration: 1.08,
  cooldown: 1.1,
  scale: 0.14,
  superScale: 0.05,
  triggerDist: 11,
  qteDelay: 0.06,
  qteWindow: 0.66,
  qteBonus: 520,
  counterDamage: 1,
  counterStun: 1.25,
  counterKnock: 7.4,
};

export const BONK_WORDS = ['ХЛОБЫСЬ!', 'БОНК!', 'ХРЯСЬ!', 'ШЛЁП!', 'БАМ!', 'БОНЬК!', 'ЧПОК!', 'ХЛОБ!'];
export const CRIT_WORDS = ['БОНК В ЧЕЛЮСТЬ!', 'КРИТ-БОНК!', 'БОНК-БОНК!', 'ХЛОБЫСЬ ПО ПАСТИ!'];
export const SAND_WORDS = ['ПЕСОК В ПАСТЬ!', 'ПЕСОЧНЫЙ ОБЕД!', 'ХРУМ-ХРУМ!', 'ПОЛНЫЙ РОТ!'];
export const MISS_WORDS = ['ПЫХ!', 'МИМО!', 'В ГЛАЗА!', 'ПЕСОЧНАЯ АТАКА!'];
export const WATER_WORDS = ['БУЛЬК!', 'В ВОДУ!', 'ПЛЮХ!'];
export const DODGE_WORDS = ['МИМО!', 'УВЕРНУЛСЯ!', 'НЕ СЕГОДНЯ!', 'ЗУБЫ В ВОЗДУХЕ!'];
export const CHASE_WORDS = ['ДОГНАЛ!', 'ПО ПЯТАМ!', 'НЕ УЙДЁШЬ!', 'БЕГИ, БЕГИ!'];
export const SNEAK_WORDS = ['ТИХИЙ БОНК!', 'ШЁПОТОМ ПО МОРДЕ!', 'СПЯЩИЙ НЕ ПОНЯЛ!'];
export const SCOOP_WORDS = ['ПОДДЕТО!', 'КУЧА НА ЛОПАТЕ!', 'ЧЕРПНУЛ!'];
export const POOP_WORDS = ['ГОВНО-БОНК!', 'ВОНЮЧИЙ ХЛОБЫСЬ!', 'ФУУУ! ОТБИРАЕТ!'];
export const COUNTER_WORDS = ['КОНТРАТАКА!', 'ОБРАТКА!', 'ПОЛУЧИ!', 'НА ЛОПАТЕ!'];
export const FLEE_WORDS = ['СДАЮСЬ!', 'ВСЁ, ПЛЫВУ!', 'НЕ БЕЙ, Я В ВОДУ!', 'ТРУБА, СДАЮСЬ!'];

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (min, max) => min + Math.random() * (max - min);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function formatScore(n) {
  return Math.round(n).toLocaleString('ru-RU');
}

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}
