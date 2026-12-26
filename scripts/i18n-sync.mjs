#!/usr/bin/env node
// Синхронизация переводов с русскими текстами из src/texts.js.
//
// Что делает скрипт при каждом запуске (npm run i18n, а также перед dev и build):
// 1. Находит в русской основе все переводимые строки и функции.
// 2. Для новых строк дописывает в переводы заглушку (русский текст) и пишет в отчёт «нужен перевод».
// 3. Если русская строка изменилась, старый перевод сохраняется и помечается «устарел».
// 4. Если строку в массиве вставили, удалили или переставили, перевод едет за ней по совпадению
//    исходного русского текста (хэш), а не позиции.
// 5. Удалённые из русской основы строки убираются из переводов.
// 6. Перезаписывает src/locales/en.js, src/locales/be.js и src/locales/i18n-state.json.
//
// Флаги:
//   --check   только проверить, ничего не записывать; код выхода 1, если есть новые или устаревшие строки
//   --accept  отметить все текущие переводы как актуальные (после ручной правки переводов)
//   --quiet   печатать отчёт только когда есть что показать
//
// Новую строку перевода пишем в src/locales/<язык>.js вместо русского текста заглушки,
// поправили старый перевод при изменившемся русском тексте и запускаем npm run i18n:accept.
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

const args = new Set(process.argv.slice(2));
const ACCEPT = args.has('--accept');
const CHECK = args.has('--check');
const QUIET = args.has('--quiet');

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

  // Шаг 1: строки на месте и русский текст не менялся
  for (const leaf of ruLeaves) {
    const old = oldLeaves.get(leaf.id);
    if (old && !usedOld.has(leaf.id)) {
      if (ACCEPT || prev[leaf.id] === leaf.hash) {
        results.set(leaf.id, { action: 'ok', value: old.value, hash: leaf.hash });
        usedOld.add(leaf.id);
      }
    }
  }

  // Шаг 2: строка переехала внутри массива (вставка, удаление, перестановка)
  if (!ACCEPT) {
    for (const leaf of ruLeaves) {
      if (results.has(leaf.id)) continue;
      if (!leaf.segs.some((s) => typeof s === 'number')) continue;
      const fam = familyOf(leaf.segs);
      for (const [oldId, old] of oldLeaves) {
        if (usedOld.has(oldId) || oldId === leaf.id) continue;
        if (prev[oldId] !== leaf.hash) continue;
        if (familyOf(parseId(oldId)) !== fam) continue;
        results.set(leaf.id, { action: 'moved', value: old.value, hash: leaf.hash, from: oldId });
        usedOld.add(oldId);
        break;
      }
    }
  }

  // Шаг 3: перевод на месте, но русский текст изменился, либо заглушка, либо совсем новая строка
  for (const leaf of ruLeaves) {
    if (results.has(leaf.id)) continue;
    const old = oldLeaves.get(leaf.id);
    const prevState = prev[leaf.id];
    const available = old && !usedOld.has(leaf.id);
    if (available) {
      usedOld.add(leaf.id);
      const oldVal = old.value;
      const trHash = hash(old.kind === 'fn' ? 'fn:' + fnText(oldVal) : oldVal);
      if (prevState && prevState.startsWith('stale:')) {
        const [, ruHash, oldTrHash] = prevState.split(':');
        if (ruHash === leaf.hash && oldTrHash !== trHash) {
          // переводчик уже поправил перевод под новый русский текст
          results.set(leaf.id, { action: 'fixed', value: oldVal, hash: leaf.hash });
        } else {
          results.set(leaf.id, { action: 'stale', value: oldVal, hash: ruHash === leaf.hash ? prevState : 'stale:' + leaf.hash + ':' + trHash });
        }
      } else if (prevState === '?') {
        const translatedNow = old.kind === 'fn' || (typeof oldVal === 'string' && oldVal !== leaf.src);
        if (translatedNow) results.set(leaf.id, { action: 'fixed', value: oldVal, hash: leaf.hash });
        else results.set(leaf.id, { action: 'new', value: oldVal, hash: '?' });
      } else if (prevState === undefined) {
        // файл перевода написали руками или состояние потерялось
        const looksTranslated = old.kind === 'fn' || oldVal !== leaf.src;
        results.set(leaf.id, { action: looksTranslated ? 'fixed' : 'new', value: oldVal, hash: looksTranslated ? leaf.hash : '?' });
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
      st[leaf.id] = ACCEPT ? leaf.hash : r.hash;
    }
    nextState.langs[lang] = st;
  }

  // Отчёт
  const lists = { new: [], stale: [], moved: [], fixed: [], removed: [] };
  for (const leaf of ruLeaves) {
    const r = results.get(leaf.id);
    if (r.action === 'new') lists.new.push(leaf);
    else if (r.action === 'stale') lists.stale.push({ leaf, value: r.value });
    else if (r.action === 'moved') lists.moved.push({ leaf, from: r.from });
    else if (r.action === 'fixed') lists.fixed.push(leaf);
  }
  if (!ACCEPT) {
    for (const [oldId, old] of oldLeaves) {
      if (usedOld.has(oldId)) continue;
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

const lines = [];
for (const { lang, lists } of report) {
  const L = lang.toUpperCase();
  lines.push(
    L + ': новых ' + lists.new.length + ', устаревших ' + lists.stale.length + ', переехало ' + lists.moved.length +
      ', поправлено ' + lists.fixed.length + ', удалено ' + lists.removed.length,
  );
  for (const leaf of lists.new) {
    lines.push('  [новое] ' + leaf.id + ': ' + (leaf.kind === 'str' ? '«' + leaf.src + '»' : 'функция'));
  }
  for (const { leaf } of lists.stale) lines.push('  [устарело] ' + leaf.id + ': русский текст теперь «' + leaf.src + '»');
  for (const m of lists.moved) lines.push('  [переехало] ' + m.from + ' -> ' + m.leaf.id);
  for (const leaf of lists.fixed) lines.push('  [поправлено] ' + leaf.id);
  for (const id of lists.removed) lines.push('  [удалено] ' + id);
}

if (lines.length && (!QUIET || problems > 0 || dirtyFiles > 0)) console.log(lines.join('\n'));
if (problems > 0 && !ACCEPT) {
  console.log('Есть строки без перевода или с устаревшим переводом: поправь src/locales/*.js и запусти npm run i18n:accept.');
}
if (CHECK) {
  process.exit(problems > 0 ? 1 : 0);
}
