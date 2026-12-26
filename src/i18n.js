// Языки игры: русский (основа), английский и белорусский.
// Русские тексты лежат в src/texts.js и являются источником правды.
// Переводы лежат в src/locales: scripts/i18n-sync.mjs сам следит за изменениями
// русских строк, переносит переводы вслед за массивами и дописывает заглушки
// для новых строк. Выбор языка хранится в localStorage и применяется при загрузке.
import en from './locales/en.js';
import be from './locales/be.js';

export const LANGS = [
  { id: 'ru', label: 'Рус', htmlLang: 'ru', speech: 'ru-RU' },
  { id: 'en', label: 'Eng', htmlLang: 'en', speech: 'en-US' },
  { id: 'be', label: 'Бел', htmlLang: 'be', speech: 'be-BY' },
];

const LOCALES = { ru: null, en, be };
const STORAGE_KEY = 'krokopata.lang';

function readSaved() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && Object.prototype.hasOwnProperty.call(LOCALES, saved)) return saved;
  } catch {
    /* приватный режим или запрет хранилища: играем на языке по умолчанию */
  }
  return '';
}

/** Язык по умолчанию: русский. Белорусский включаем сами, если браузер белорусский. */
export function detectLang() {
  const saved = readSaved();
  if (saved) return saved;
  try {
    const nav = String(navigator.language || '').toLowerCase();
    if (nav.startsWith('be')) return 'be';
  } catch {
    /* нет navigator: остаёмся на русском */
  }
  return 'ru';
}

let current = detectLang();

export function getLang() {
  return current;
}

export function langInfo(id = current) {
  return LANGS.find((l) => l.id === id) || LANGS[0];
}

/** Запоминает выбранный язык. Страница перезагружается, чтобы модули заново собрали тексты. */
export function setLang(id) {
  if (!LANGS.some((l) => l.id === id)) return false;
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    /* без хранилища выбор живёт до перезагрузки */
  }
  return true;
}

export function speechLang() {
  return langInfo().speech;
}

/**
 * Накладывает перевод на русскую основу: объекты сливаются по ключам, массивы
 * по индексам, отсутствующие строки и функции остаются русскими (запасной язык).
 */
export function localize(ru, loc = LOCALES[current]) {
  if (!loc) return ru;
  if (typeof ru === 'function') return typeof loc === 'function' ? loc : ru;
  if (Array.isArray(ru)) {
    if (!Array.isArray(loc)) return ru;
    return ru.map((v, i) => localize(v, loc[i]));
  }
  if (ru && typeof ru === 'object') {
    if (!loc || typeof loc !== 'object' || Array.isArray(loc)) return ru;
    const out = {};
    for (const k of Object.keys(ru)) out[k] = localize(ru[k], loc[k]);
    return out;
  }
  if (typeof loc === 'string' && loc.length > 0) return loc;
  return ru;
}

/** Ставит атрибут lang на html: от него зависят переносы, озвучка и поиск. */
export function applyLangDoc(doc = document) {
  const info = langInfo();
  try {
    if (doc && doc.documentElement) doc.documentElement.lang = info.htmlLang;
  } catch {
    /* без документа ничего не делаем */
  }
  return info;
}

/** Оживляет переключатель языка в главном меню: кнопки с data-lang. */
export function initLangSwitch(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const box = root.querySelector('#langSwitch');
  if (!box) return;
  for (const btn of box.querySelectorAll('[data-lang]')) {
    const id = btn.dataset.lang;
    const active = id === current;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
    btn.addEventListener('click', () => {
      if (btn.dataset.lang === current) return;
      setLang(btn.dataset.lang);
      // Перезагрузка нужна потому, что часть модулей запоминает тексты при импорте
      if (typeof location !== 'undefined' && typeof location.reload === 'function') location.reload();
    });
  }
}
