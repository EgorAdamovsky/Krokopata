// Прогон всех сценариев встроенной студии (?studio) и выборочно полных смен.
// Нужен запущенный dev-сервер: npm run dev (порт 5173).
// Запуск: powershell -NoProfile -ExecutionPolicy Bypass -File tools/cdp/run_cdp.ps1 studio
// Результат: tools/cdp/out/studio.json и краткая сводка в консоли.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(HERE, 'out');
const OUT = path.join(OUT_DIR, 'studio.json');
const FULL_IDS = (process.env.CDP_FULL || 'full-normal-1,full-normal-3,full-eggs-1,full-eggs-6').split(',').map((s) => s.trim()).filter(Boolean);

export default async function (ctx) {
  const ev = (code) => ctx.evaluate(code);
  const sleep = (ms) => ctx.sleep(ms);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const res = { runs: [], failed: [], full: [], fullFailed: [] };
  const save = () => fs.writeFileSync(OUT, JSON.stringify(res, null, 1), 'utf8');
  await ctx.viewport(1280, 800);
  await ctx.navigate('http://127.0.0.1:5173/');
  for (let i = 0; i < 150; i++) { await sleep(200); if ((await ev("!!(window.__krokopata && window.__krokopata.game && window.__krokopata.game.mode === 'title')")) === true) break; }
  await sleep(700);
  const ids = await ev("window.__krokopata.runs.list().map((x) => x.id)");
  res.ids = ids;
  await ev("window.__krokopata.runs.openStudio()");
  for (const id of ids) {
    const r = await ev("(() => { const r = window.__krokopata.runs; r.select(" + JSON.stringify(id) + "); const rep = r.advance(700); return rep ? { id: rep.scenario && rep.scenario.id, summary: rep.summary, failed: (rep.checks || []).filter((c) => !c.ok), t: rep.time } : null; })()");
    if (r) {
      res.runs.push({ id: r.id, passed: r.summary.passed, total: r.summary.total, t: r.t });
      if (r.failed && r.failed.length) res.failed.push({ id: r.id, failed: r.failed });
    } else res.failed.push({ id, none: true });
    save();
  }
  for (const id of FULL_IDS) {
    const t0 = Date.now();
    const r = await ev("(() => { const r = window.__krokopata.runs; r.select(" + JSON.stringify(id) + "); const rep = r.advance(999); return rep ? { id: rep.scenario && rep.scenario.id, summary: rep.summary, failed: (rep.checks || []).filter((c) => !c.ok), t: rep.time, ended: rep.ended, checks: (rep.checks || []).map((c) => [c.name, c.ok, c.detail]) } : null; })()");
    if (r) {
      res.full.push({ id: r.id, passed: r.summary.passed, total: r.summary.total, t: r.t, ended: r.ended, ms: Date.now() - t0 });
      if (r.failed && r.failed.length) res.fullFailed.push({ id: r.id, failed: r.failed, checks: r.checks.filter((c) => !c[1]) });
    } else res.fullFailed.push({ id, none: true });
    save();
  }
  res.errors = await ev("(window.__errs || [])");
  res.cdpErrors = ctx.errors;
  save();
  console.log('СЦЕНАРИИ:', res.runs.length, 'упало:', res.failed.length);
  for (const f of res.failed) console.log('  FAIL', f.id, JSON.stringify(f.failed));
  console.log('ПОЛНЫЕ:', res.full.map((x) => x.id + '=' + x.passed + '/' + x.total + (x.ended ? '' : '(не доиграно)')).join(', '));
  for (const f of res.fullFailed) console.log('  FAIL', f.id, JSON.stringify(f.checks || f));
  if (res.cdpErrors.length) console.log('ОШИБКИ СТРАНИЦЫ:', JSON.stringify(res.cdpErrors));
  console.log('ОТЧЁТ:', OUT);
  return true;
}
