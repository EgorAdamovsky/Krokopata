#!/usr/bin/env node
// Синхронизация переводов с русскими текстами из src/texts.js.
//
// Что делает скрипт при каждом запуске (npm run i18n, а также перед dev и build):
// 1. Находит в русской основе все переводимые строки и функции.
// 2. Память переводов: если такой же русский текст уже где-то переведён, готовый перевод
//    подставляется сам (в том числе когда строку переставили или скопировали в другое место).
// 3. Для новых строк дописывает в переводы заглушку (русский текст) и пишет в отчёт «нужен перевод».
// 4. Если русская строка изменилась, старый перевод сохраняется и помечается «устарел».
// 5. Если строку в массиве вставили, удалили или переставили, перевод едет за ней по совпадению
//    исходного русского текста (хэш), а не позиции.
// 6. Удалённые из русской основы строки убираются из переводов.
// 7. Перезаписывает src/locales/en.js, src/locales/be.js и src/locales/i18n-state.json.
//
// Флаги:
//   --check          только проверить, ничего не записывать; код выхода 1, если есть новые или устаревшие строки
//   --accept         отметить все текущие переводы как актуальные (после ручной правки переводов)
//   --quiet          печатать отчёт только когда есть что показать
//   --export [файл]  выгрузить строки без перевода в JSON для переводчика (по умолчанию src/locales/i18n-todo.json)
//   --import <файл>  забрать заполненный JSON обратно в переводы и сразу пересобрать словари
//
// Обычный порядок при правке фраз:
//   1. Правим русский текст в src/texts.js.
//   2. npm run i18n:check (или npm run i18n) показывает новые и устаревшие строки по языкам.
//   3. Правим src/locales/en.js и src/locales/be.js (или выгружаем npm run i18n:export, заполняем
//      в JSON поле tr и возвращаем npm run i18n:import -- src/locales/i18n-todo.json).
//   4. npm run i18n:accept закрепляет переводы, npm run i18n:check должен пройти без замечаний.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES_DIR = path.join(ROOT, 'src', 'locales');
const STATE_FILE = path.join(LOCALES_DIR, 'i18n-state.json');
const LANGS = {
  en: 'Английский перевод. Файл поддерживает scripts/i18n-sync.mjs: правь тексты здесь и запускай npm run i18n:accept.',
  be: 'Белорусский перевод. Файл поддерживает scripts/i18n-sync.mjs: правь тексты здесь и запускай npm run i18n:accept.',
};

const argv = process.argv.slice(2);
const args = new Set(argv);
const ACCEPT = args.has('--accept');
const CHECK = args.has('--check');
const QUIET = args.has('--quiet');

// Значение флага: следующий аргумент, если он не похож на другой флаг
function optValue(flag, fallback) {
  const i = argv.indexOf(flag);
  if (i < 0) return null;
  const next = argv[i + 1];
  return next && !next.startsWith('--') ? next : fallback;
}

const EXPORT_FILE = args.has('--export') ? optValue('--export', path.join(LOCALES_DIR, 'i18n-todo.json')) : null;
const IMPORT_FILE = args.has('--import') ? optValue('--import', null) : null;
if (args.has('--import') && !IMPORT_FILE) {
  console.error('Укажи файл: npm run i18n:import -- src/locales/i18n-todo.json');
  process.exit(2);
}
let importData = null;
if (IMPORT_FILE) {
  try {
    importData = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), IMPORT_FILE), 'utf8'));
  } catch (e) {
    console.error('Не смог прочитать файл импорта ' + IMPORT_FILE + ': ' + e.message);
    process.exit(2);
  }
  if (!importData || !importData.items || typeof importData.items !== 'object') {
    console.error('В файле импорта нет поля items: ожидается формат из npm run i18n:export');
    process.exit(2);
  }
}

// Что не переводим: идентификаторы, картинки, служебные поля.
const SKIP_KEYS = new Set(['id', 'shot', 'art', 'ico', 'weather', 'viewerNames', 'viewerColors']);
// Ник аккаунта и ник оператора не переводятся (это имена собственные).
const SKIP_PATHS = new Set(['title.handle', 'tiktok.operatorName', 'death.operatorName']);

function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function segsId(segs) {
  let out = '';
  for (const s of segs) out += typeof s === 'number' ? '[' + s + ']' : out ? '.' + s : s;
  return out;
}

function parseId(id) {
  const segs = [];
  const re = /[^.[\]]+|\[(\d+)\]/g;
  let m;
  while ((m = re.exec(id))) segs.push(m[1] !== undefined ? Number(m[1]) : m[0]);
  return segs;
}

// Семейство пути: все индексы массивов заменены на #, по нему узнаём «переехавшую» строку
function familyOf(segs) {
  return segsId(segs.map((s) => (typeof s === 'number' ? '#' : s)));
}

function skip(segs) {
  if (segs.some((s) => typeof s === 'string' && SKIP_KEYS.has(s))) return true;
  return SKIP_PATHS.has(segsId(segs));
}

function fnText(fn) {
  return String(fn.toString()).replace(/\s+/g, ' ').trim();
}

function sourceKey(leaf) {
  return leaf.kind === 'fn' ? 'fn:' + fnText(leaf.value) : leaf.src;
}

// Собирает переводимые листья: строки и функции. Числа, служебные поля и пустые строки пропускает.
function collect(node, segs, out) {
  if (typeof node === 'function') {
    if (!skip(segs)) out.push({ segs, kind: 'fn', value: node });
    return;
  }
  if (typeof node === 'string') {
    if (node.length > 0 && !skip(segs)) out.push({ segs, kind: 'str', src: node, value: node });
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((v, i) => {
      if (v !== undefined && v !== null) collect(v, [...segs, i], out);
    });
    return;
  }
  if (node && typeof node === 'object') {
    for (const k of Object.keys(node)) collect(node[k], [...segs, k], out);
  }
}

async function importFresh(file) {
  if (!fs.existsSync(file)) return {};
  const url = pathToFileURL(file).href + '?t=' + Date.now() + Math.random();
  const mod = await import(url);
  return mod.default && typeof mod.default === 'object' ? mod.default : {};
}

function readState() {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (raw && raw.langs && typeof raw.langs === 'object') return raw;
  } catch {
    /* первый запуск или файл состояния потерян: переводы примем как есть */
  }
  return { version: 1, langs: {} };
}

const pad = (n) => '  '.repeat(n);
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function quote(s) {
  if (!s.includes("'")) return "'" + s.replace(/\\/g, '\\\\').replace(/\r/g, '\\r').replace(/\n/g, '\\n') + "'";
  return JSON.stringify(s);
}

function ser(val, ind = 0) {
  if (typeof val === 'string') return quote(val);
  if (typeof val === 'function') return fnText(val);
  if (val === null) return 'null';
  if (Array.isArray(val)) {
    if (val.length === 0) return '[]';
    const simple = val.every((v) => typeof v === 'string' || typeof v === 'number' || v === null);
    if (simple) {
      const inline = '[' + val.map((v) => ser(v)).join(', ') + ']';
      if (inline.length <= 78) return inline;
    }
    return '[\n' + val.map((v) => pad(ind + 1) + ser(v, ind + 1) + ',').join('\n') + '\n' + pad(ind) + ']';
  }
  if (val && typeof val === 'object') {
    const keys = Object.keys(val);
    if (keys.length === 0) return '{}';
    return (
      '{\n' +
      keys.map((k) => pad(ind + 1) + (IDENT.test(k) ? k : quote(k)) + ': ' + ser(val[k], ind + 1) + ',').join('\n') +
      '\n' +
      pad(ind) +
      '}'
    );
  }
  return JSON.stringify(val);
}

function writeIfChanged(file, content) {
  const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (prev === content) return false;
  fs.writeFileSync(file, content, 'utf8');
  return true;
}

const ruMod = await import(pathToFileURL(path.join(ROOT, 'src', 'texts.js')).href);
const RU = ruMod.RU;
if (!RU || typeof RU !== 'object') {
  console.error('Не нашёл русскую основу RU в src/texts.js');
  process.exit(2);
}

const ruLeaves = [];
collect(RU, [], ruLeaves);
for (const leaf of ruLeaves) {
  leaf.id = segsId(leaf.segs);
  leaf.hash = hash(sourceKey(leaf));
}

const state = readState();
const nextState = { version: 1, langs: {} };
let dirtyFiles = 0;
let problems = 0;
const report = [];
const todo = { version: 1, items: {} };

const ruById = new Map(ruLeaves.map((leaf) => [leaf.id, leaf]));
const isCleanHash = (s) => typeof s === 'string' && /^[0-9a-f]{8}$/.test(s);

// Перевод строки считается настоящим, если он не пустой и не совпадает с русским текстом
function translated(leaf, value) {
  return typeof value === 'string' && value.length > 0 && value !== leaf.src;
}

function importedValue(lang, leaf) {
  if (!importData || !importData.items || !importData.items[lang]) return undefined;
  const raw = importData.items[lang][leaf.id];
  const val = typeof raw === 'string' ? raw : raw && typeof raw.tr === 'string' ? raw.tr : undefined;
  return typeof val === 'string' && val.trim().length > 0 ? val : undefined;
}

for (const lang of Object.keys(LANGS)) {
  const file = path.join(LOCALES_DIR, lang + '.js');
  const oldTree = await importFresh(file);
  const oldLeaves = new Map();
  const oldList = [];
  collect(oldTree, [], oldList);
  for (const leaf of oldList) oldLeaves.set(segsId(leaf.segs), leaf);

  const prev = state.langs[lang] || {};
  const results = new Map();
  const usedOld = new Set();

  // Память переводов: хэш русского текста -> готовые переводы из любого места словаря.
  // Заглушки (русский текст вместо перевода) в память не попадают.
  const tm = new Map();
  const addTm = (h, value, fromId) => {
    if (value === undefined) return;
    const list = tm.get(h) || [];
    if (!list.some((c) => c.fromId === fromId)) list.push({ value, fromId });
    tm.set(h, list);
  };
  for (const [oldId, old] of oldLeaves) {
    const h = prev[oldId];
    if (!isCleanHash(h) || old.value === undefined) continue;
    if (old.kind === 'str') {
      const cur = ruById.get(oldId);
      const placeholder = cur && cur.kind === 'str' && cur.hash === h && old.value === cur.src;
      if (placeholder || !old.value) continue;
    }
    addTm(h, old.value, oldId);
  }
  const remember = (leaf, value) => {
    if (value === undefined || !translated(leaf, value)) return;
    addTm(leaf.hash, value, leaf.id);
  };

  // Шаг 1: строки на месте и русский текст не менялся
  for (const leaf of ruLeaves) {
    const old = oldLeaves.get(leaf.id);
    if (!old || usedOld.has(leaf.id) || old.kind !== leaf.kind) continue;
    const acceptedBefore = prev[leaf.id] === leaf.hash;
    // Совпадение перевода с русским текстом законно (LIVE, Enter, эмодзи), если строка уже была закреплена.
    // Заглушка со статусом «?» за перевод не считается.
    const realEnough = old.kind === 'fn' || translated(leaf, old.value) || acceptedBefore;
    if (realEnough && (ACCEPT || acceptedBefore)) {
      results.set(leaf.id, { action: 'ok', value: old.value, hash: leaf.hash });
      usedOld.add(leaf.id);
      remember(leaf, old.value);
    }
  }

  // Шаг 2: тот же русский текст уже переведён (строка переехала, сдвинулась в массиве или скопирована)
  if (!ACCEPT) {
    for (const leaf of ruLeaves) {
      if (results.has(leaf.id)) continue;
      if (leaf.kind !== 'str') continue;
      const cands = tm.get(leaf.hash);
      if (!cands || !cands.length) continue;
      const fam = familyOf(leaf.segs);
      const top = leaf.segs[0];
      // Сначала ищем перевод из того же массива или того же раздела словаря, потом любой
      const sameFam = cands.find((c) => c.fromId !== leaf.id && familyOf(parseId(c.fromId)) === fam);
      const sameTop = cands.find((c) => c.fromId !== leaf.id && parseId(c.fromId)[0] === top);
      const any = cands.find((c) => c.fromId !== leaf.id);
      const hit = sameFam || sameTop || any;
      if (!hit) continue;
      results.set(leaf.id, { action: sameFam ? 'moved' : 'tm', value: hit.value, hash: leaf.hash, from: hit.fromId });
    }
  }

  // Шаг 3: импорт из JSON, изменившийся русский текст, заглушка или совсем новая строка
  for (const leaf of ruLeaves) {
    if (results.has(leaf.id)) continue;

    // 3a. Готовая строка из файла импорта (npm run i18n:import)
    if (!ACCEPT && leaf.kind === 'str') {
      const imp = importedValue(lang, leaf);
      if (imp !== undefined && translated(leaf, imp)) {
        results.set(leaf.id, { action: 'imported', value: imp, hash: leaf.hash });
        remember(leaf, imp);
        continue;
      }
    }

    const old = oldLeaves.get(leaf.id);
    const prevState = prev[leaf.id];
    const available = old && !usedOld.has(leaf.id);
    if (available) {
      usedOld.add(leaf.id);
      const oldVal = old.value;
      const isFn = old.kind === 'fn';
      const trHash = hash(isFn ? 'fn:' + fnText(oldVal) : oldVal);
      const translatedNow = isFn || translated(leaf, oldVal);
      if (prevState && prevState.startsWith('stale:')) {
        const [, ruHash, oldTrHash] = prevState.split(':');
        if (ruHash === leaf.hash && oldTrHash !== trHash) {
          // переводчик уже поправил перевод под новый русский текст
          results.set(leaf.id, { action: 'fixed', value: oldVal, hash: leaf.hash });
          remember(leaf, oldVal);
        } else {
          const nextStale = 'stale:' + leaf.hash + ':' + trHash;
          results.set(leaf.id, { action: 'stale', value: oldVal, hash: ruHash === leaf.hash && oldTrHash === trHash ? prevState : nextStale });
        }
      } else if (prevState === '?' || prevState === undefined) {
        // заглушка из прошлой пересборки, ручная правка файла или потерянное состояние
        if (translatedNow) {
          results.set(leaf.id, { action: 'fixed', value: oldVal, hash: leaf.hash });
          remember(leaf, oldVal);
        } else {
          results.set(leaf.id, { action: 'new', value: oldVal, hash: '?' });
        }
      } else if (isFn) {
        // функции перевода сами читают TEXTS в рантайме, их код не устаревает
        results.set(leaf.id, { action: 'ok', value: oldVal, hash: leaf.hash });
        remember(leaf, oldVal);
      } else if (!translatedNow) {
        // был закреплён русский текст вместо перевода
        results.set(leaf.id, { action: 'new', value: oldVal, hash: '?' });
      } else {
        // русский текст изменился, старый перевод сохраняем и просим проверить
        results.set(leaf.id, { action: 'stale', value: oldVal, hash: 'stale:' + leaf.hash + ':' + trHash });
      }
    } else {
      // перевода нет: для строк ставим русскую заглушку, функции остаются русскими
      const placeholder = leaf.kind === 'str' ? leaf.src : undefined;
      results.set(leaf.id, { action: 'new', value: placeholder, hash: '?' });
    }
  }

  // Сборка нового дерева перевода по русской структуре
  function build(node, segs) {
    if (typeof node === 'function' || typeof node === 'string') {
      if (skip(segs) || (typeof node === 'string' && !node.length)) return [false];
      const r = results.get(segsId(segs));
      if (!r || r.value === undefined) return [false];
      return [true, r.value];
    }
    if (Array.isArray(node)) {
      const arr = [];
      let last = -1;
      node.forEach((v, i) => {
        if (v === undefined || v === null) {
          arr.push(null);
          return;
        }
        const [ok, val] = build(v, [...segs, i]);
        arr.push(ok ? val : null);
        if (ok) last = i;
      });
      return last < 0 ? [false] : [true, arr.slice(0, last + 1)];
    }
    if (node && typeof node === 'object') {
      const obj = {};
      let any = false;
      for (const k of Object.keys(node)) {
        const [ok, val] = build(node[k], [...segs, k]);
        if (ok) {
          obj[k] = val;
          any = true;
        }
      }
      return any ? [true, obj] : [false];
    }
    return [false];
  }

  const [hasTree, tree] = build(RU, []);
  const body = hasTree ? tree : {};
  const content = '// ' + LANGS[lang] + '\nexport default ' + ser(body) + ';\n';
  if (!CHECK) {
    if (writeIfChanged(file, content)) dirtyFiles += 1;
    const st = {};
    for (const leaf of ruLeaves) {
      const r = results.get(leaf.id);
      // --accept закрепляет только настоящие переводы: русская заглушка остаётся «нужен перевод»
      st[leaf.id] = ACCEPT ? (r.action === 'new' ? '?' : leaf.hash) : r.hash;
    }
    nextState.langs[lang] = st;
  }

  // Отчёт и очередь на перевод для выгрузки
  const lists = { new: [], stale: [], moved: [], tm: [], fixed: [], imported: [], removed: [] };
  const queue = {};
  for (const leaf of ruLeaves) {
    const r = results.get(leaf.id);
    if (r.action === 'new') lists.new.push(leaf);
    else if (r.action === 'stale') lists.stale.push({ leaf, value: r.value });
    else if (r.action === 'moved') lists.moved.push({ leaf, from: r.from });
    else if (r.action === 'tm') lists.tm.push({ leaf, from: r.from });
    else if (r.action === 'fixed') lists.fixed.push(leaf);
    else if (r.action === 'imported') lists.imported.push(leaf);
    if (leaf.kind === 'str' && (r.action === 'new' || r.action === 'stale')) {
      const entry = { ru: leaf.src, tr: '' };
      if (r.action === 'stale' && typeof r.value === 'string') entry.old = r.value;
      queue[leaf.id] = entry;
    }
  }
  if (Object.keys(queue).length) todo.items[lang] = queue;
  if (!ACCEPT) {
    // Удалённой считаем только строку, чьего пути больше нет в русской основе и чей перевод
    // не переехал в другое место: сдвиги внутри массивов и правки на месте удалением не считаются.
    const referenced = new Set();
    for (const leaf of ruLeaves) {
      const r = results.get(leaf.id);
      if (r && r.from) referenced.add(r.from);
    }
    for (const [oldId, old] of oldLeaves) {
      if (usedOld.has(oldId) || referenced.has(oldId) || ruById.has(oldId)) continue;
      // удалённые строки, у которых был перевод
      if (prev[oldId] || old.value !== undefined) lists.removed.push(oldId);
    }
  }
  report.push({ lang, lists });
  problems += lists.new.length + lists.stale.length;
}

if (!CHECK) {
  writeIfChanged(STATE_FILE, JSON.stringify(nextState, null, 1) + '\n');
}

if (EXPORT_FILE && !CHECK) {
  const outFile = path.resolve(process.cwd(), EXPORT_FILE);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const count = Object.values(todo.items).reduce((n, obj) => n + Object.keys(obj).length, 0);
  fs.writeFileSync(outFile, JSON.stringify(todo, null, 2) + '\n', 'utf8');
  console.log('Выгружено строк на перевод: ' + count + ' -> ' + path.relative(ROOT, outFile));
}

const lines = [];
for (const { lang, lists } of report) {
  const L = lang.toUpperCase();
  lines.push(
    L + ': новых ' + lists.new.length + ', устаревших ' + lists.stale.length + ', переехало ' + lists.moved.length +
      ', из памяти ' + lists.tm.length + ', из импорта ' + lists.imported.length + ', поправлено ' + lists.fixed.length +
      ', удалено ' + lists.removed.length,
  );
  for (const leaf of lists.new) {
    lines.push('  [новое] ' + leaf.id + ': ' + (leaf.kind === 'str' ? '«' + leaf.src + '»' : 'функция'));
  }
  for (const { leaf, value } of lists.stale) {
    const oldTr = typeof value === 'string' && value !== leaf.src ? ' (старый перевод: «' + value + '»)' : '';
    lines.push('  [устарело] ' + leaf.id + ': русский текст теперь «' + leaf.src + '»' + oldTr);
  }
  for (const m of lists.moved) lines.push('  [переехало] ' + m.from + ' -> ' + m.leaf.id);
  for (const m of lists.tm) lines.push('  [из памяти] ' + m.from + ' -> ' + m.leaf.id);
  for (const leaf of lists.imported) lines.push('  [из импорта] ' + leaf.id);
  for (const leaf of lists.fixed) lines.push('  [поправлено] ' + leaf.id);
  for (const id of lists.removed) lines.push('  [удалено] ' + id);
}

if (lines.length && (!QUIET || problems > 0 || dirtyFiles > 0)) console.log(lines.join('\n'));
if (problems > 0 && !ACCEPT) {
  console.log(
    'Есть строки без перевода или с устаревшим переводом: поправь src/locales/*.js и запусти npm run i18n:accept ' +
      'или выгрузи очередь npm run i18n:export, заполни tr в JSON и верни её npm run i18n:import -- <файл>.',
  );
}
if (CHECK) {
  process.exit(problems > 0 ? 1 : 0);
}
