// Кадры пирса у пруда с четырёх ракурсов. Нужен dev-сервер (npm run dev).
// Запуск: powershell -NoProfile -ExecutionPolicy Bypass -File tools/cdp/run_cdp.ps1 pier
// Результат: tools/cdp/out/pier/{shore,side,top,close}.png
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, 'out', 'pier');

export default async function (ctx) {
  const ev = (code) => ctx.evaluate(code);
  const sleep = (ms) => ctx.sleep(ms);
  fs.mkdirSync(DIR, { recursive: true });
  await ctx.viewport(1280, 800);
  await ctx.navigate('http://127.0.0.1:5173/');
  for (let i = 0; i < 150; i++) { await sleep(200); if ((await ev("!!(window.__krokopata && window.__krokopata.game && window.__krokopata.game.mode === 'title')")) === true) break; }
  await sleep(600);
  const views = [
    ['shore', [4.6, 1.7, 4.4], [1.9, 0.35, -2.2]],
    ['side', [8.2, 1.5, -3.6], [2.0, 0.3, -2.0]],
    ['top', [1.8, 9.5, -0.6], [1.9, 0.2, -2.2]],
    ['close', [4.9, 1.1, 1.6], [2.0, 0.2, -1.4]],
  ];
  for (const [tag, pos, look] of views) {
    const url = await ev("(() => { const g = window.__krokopata.game; const c = g.camera; const fovWas = c.fov; c.fov = 55; c.updateProjectionMatrix(); c.position.set(" + pos.join(',') + "); c.lookAt(" + look.join(',') + "); c.updateMatrixWorld(true); g.renderer.render(g.scene, c); const u = g.renderer.domElement.toDataURL('image/png'); c.fov = fovWas; c.updateProjectionMatrix(); return u; })()");
    if (url) fs.writeFileSync(path.join(DIR, tag + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log('КАДРЫ ПИРСА:', DIR);
  if (ctx.errors.length) console.log('ОШИБКИ СТРАНИЦЫ:', JSON.stringify(ctx.errors));
  return true;
}
