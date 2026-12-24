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
  'Утренняя уборка',
  'Санитарный час',
  'Плановая дезинфекция',
  'Инвентаризация',
  'Ночь длинных лопат',
  'Визит инспекции',
  'Корпоратив в вольере',
  'Сверхурочные',
];

export const CROC_NAMES = [
  'Гена',
  'Клавдия',
  'Борис',
  'Люся',
  'Аркадий',
  'Зина',
  'Толян',
  'Марго',
  'Фёдор',
  'Снежана',
  'Кузя',
  'Роза',
  'Валера',
  'Тоня',
  'Гоша',
  'Лариса',
];

// Точки на суше: не в бассейне и не на старте игрока. Первые пять — стартовая смена.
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

export const CROC_PALETTE = [0x537d3a, 0x4a7440, 0x5c8540, 0x486b36, 0x638843, 0x4f7a48];

export const SHOVEL = {
  duration: 0.4,
  hitTime: 0.175,
  range: 4.4,
  yawTol: 0.46,
  pitchTol: 0.7,
  score: 100,
  critScore: 220,
  critDamage: 2,
};

export const SAND = {
  cooldown: 1.35,
  travel: 0.34,
  range: 18,
  yawTol: 0.17,
  pitchTol: 0.42,
  score: 400,
};

export const DODGE = {
  duration: 0.22,
  cooldown: 1.15,
  speed: 18.5,
  iframes: 0.34,
};

export const BONK_WORDS = ['ХЛОБЫСЬ!', 'БОНК!', 'ХРЯСЬ!', 'ШЛЁП!', 'БАМ!', 'БОНЬК!', 'ЧПОК!', 'ХЛОБ!'];
export const CRIT_WORDS = ['БОНК В ЧЕЛЮСТЬ!', 'КРИТ-БОНК!', 'БОНК-БОНК!', 'ХЛОБЫСЬ ПО ПАСТИ!'];
export const SAND_WORDS = ['ПЕСОК В ПАСТЬ!', 'ПЕСОЧНЫЙ ОБЕД!', 'ХРУМ-ХРУМ!', 'ПОЛНЫЙ РОТ!'];
export const MISS_WORDS = ['ПЫХ!', 'МИМО!', 'В ГЛАЗА!', 'ПЕСОЧНАЯ АТАКА!'];
export const WATER_WORDS = ['БУЛЬК!', 'В ВОДУ!', 'ПЛЮХ!'];
export const DODGE_WORDS = ['МИМО!', 'УВЕРНУЛСЯ!', 'НЕ СЕГОДНЯ!', 'ЗУБЫ В ВОЗДУХЕ!'];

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
