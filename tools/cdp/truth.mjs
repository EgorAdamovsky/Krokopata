// Постоянная проверка TRUTH.md: мобильное меню (п.1) и запись ролика (п.7).
// Нужен dev-сервер (npm run dev, порт 5173).
// Запуск: powershell -NoProfile -ExecutionPolicy Bypass -File tools/cdp/run_cdp.ps1 truth
// Результат: tools/cdp/out/truth/report.json и скриншоты рядом.
// Что проверяется в студии (npm run check:studio, группа TRUTH): п.2, п.3, п.4, п.5, п.6, формат п.7, п.8–14.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, 'out', 'truth');
const URL_APP = 'http://127.0.0.1:5173/';

const TITLE_JS = `(() => {
  const app = document.getElementById('app');
  const q = (s) => document.querySelector(s);
  const pick = (s) => Array.from(document.querySelectorAll(s));
  const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const content = q('#screenTitle .title-content');
  if (!content) return { error: 'нет title-content' };
  const logo = q('#screenTitle .logo');
  const top = q('#screenTitle .logo__line--top');
  const bottom = q('#screenTitle .logo__bottom');
  const bottomLine = q('#screenTitle .logo__line--bottom');
  const play = q('#btnStart .title-start__play');
  const chips = pick('#modePicker .mode-chip');
  const camChips = pick('#clipCamPicker .clip-cam-chip');
  const help = pick('#screenTitle .title-help-btn');
  const lang = pick('#langSwitch .lang-btn');
  const screen = q('#screenTitle');
  const st = getComputedStyle(screen);
  const visible = (el) => {
    if (!el) return false;
    const s = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && b.width > 20 && b.height > 10;
  };
  const hit = (el) => {
    if (!el) return false;
    const b = el.getBoundingClientRect();
    const got = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return !!got && (got === el || el.contains(got) || got.contains(el));
  };
  const order = Array.from(content.children).map((el) => {
    if (el.classList.contains('title-kicker')) return 'kicker';
    if (el.classList.contains('logo')) return 'logo';
    if (el.classList.contains('mode-panel')) return 'modes';
    if (el.classList.contains('clip-cam-row')) return 'cam';
    if (el.classList.contains('title-actions')) return 'actions';
    if (el.classList.contains('title-meta-row')) return 'meta';
    return el.id || el.className;
  }).filter((s) => !/controls[-_]?panel/i.test(String(s)));
  const o = q('.rotate-overlay');
  const rot = o ? (() => { const s = getComputedStyle(o); const b = o.getBoundingClientRect(); return { display: s.display, visibility: s.visibility, opacity: Number(s.opacity), w: Math.round(b.width), h: Math.round(b.height) }; })() : null;
  return {
    appClass: app.className,
    vw: innerWidth, vh: innerHeight,
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
    titleVisible: st.display !== 'none' && st.visibility !== 'hidden' && !screen.classList.contains('hidden'),
    content: rect(content), logo: rect(logo), top: rect(top), bottom: rect(bottom), bottomLine: rect(bottomLine), play: rect(play),
    kicker: rect(q('#screenTitle .title-kicker')), modePanel: rect(q('#screenTitle .mode-panel')),
    camRow: rect(q('#screenTitle .clip-cam-row')), actions: rect(q('#screenTitle .title-actions')),
    metaRow: rect(q('#screenTitle .title-meta-row')), modeDesc: rect(q('#screenTitle .mode-desc')),
    logoFont: parseFloat(getComputedStyle(top).fontSize),
    order,
    nChips: chips.length, nCam: camChips.length, nHelp: help.length, nLang: lang.length,
    chip0: rect(chips[0]), cam0: rect(camChips[0]), help0: rect(help[0]), lang0: rect(lang[0]),
    chipFont: chips[0] ? parseFloat(getComputedStyle(chips[0]).fontSize) : 0,
    camFont: camChips[0] ? parseFloat(getComputedStyle(camChips[0]).fontSize) : 0,
    helpFont: help[0] ? parseFloat(getComputedStyle(help[0]).fontSize) : 0,
    langFont: lang[0] ? parseFloat(getComputedStyle(lang[0]).fontSize) : 0,
    allVisible: [chips[0], camChips[0], help[0], lang[0], logo, play].every(visible),
    hits: {
      logoTop: hit(top), logoBottom: hit(bottomLine),
      chipFirst: chips.length ? hit(chips[0]) : false, chipLast: chips.length ? hit(chips[chips.length - 1]) : false,
      camFirst: camChips.length ? hit(camChips[0]) : false, camLast: camChips.length ? hit(camChips[camChips.length - 1]) : false,
      helpFirst: help.length ? hit(help[0]) : false, helpLast: help.length ? hit(help[help.length - 1]) : false,
      langFirst: lang.length ? hit(lang[0]) : false, langLast: lang.length ? hit(lang[lang.length - 1]) : false,
      play: hit(play),
    },
    rotate: rot,
    portrait: app.classList.contains('is-portrait'),
    mobile: app.classList.contains('is-mobile'),
  };
})()`;

const MP4_PARSE_JS = `(async () => {
  const g = window.__krokopata.game;
  const c = g.clip;
  if (!c || !c.url) return { error: 'нет ролика' };
  const ab = await (await fetch(c.url)).arrayBuffer();
  const bytes = new Uint8Array(ab);
  const dv = new DataView(ab);
  const str = (o, n) => { let s = ''; for (let i = 0; i < n && o + i < bytes.length; i++) s += String.fromCharCode(bytes[o + i]); return s; };
  const walk = (start, end, visit) => {
    let o = start;
    let guard = 0;
    while (o + 8 <= end && guard++ < 4000) {
      let size = dv.getUint32(o);
      const type = str(o + 4, 4);
      let hdr = 8;
      if (size === 1) { size = Number(dv.getBigUint64(o + 8)); hdr = 16; }
      else if (size === 0) size = end - o;
      if (size < hdr || o + size > end) break;
      visit(type, o + hdr, o + size);
      o += size;
    }
  };
  const out = { size: bytes.length, ftyp: '', brands: '', traks: [], globalAvc1: false, globalMp4a: false };
  const find = (f) => {
    const a = f.charCodeAt(0), b = f.charCodeAt(1), c2 = f.charCodeAt(2), d = f.charCodeAt(3);
    for (let i = 0; i + 4 <= bytes.length; i++) {
      if (bytes[i] === a && bytes[i + 1] === b && bytes[i + 2] === c2 && bytes[i + 3] === d) return true;
    }
    return false;
  };
  walk(0, bytes.length, (type, p0, p1) => {
    if (type === 'ftyp') { out.ftyp = str(p0, 4); out.brands = str(p0 + 8, Math.max(0, Math.min(24, p1 - p0 - 8))); }
    if (type === 'moov') {
      walk(p0, p1, (t2, q0, q1) => {
        if (t2 !== 'trak') return;
        const tr = { handler: '', timescale: 0, duration: 0, format: '', durSec: 0, delayMs: 0 };
        walk(q0, q1, (t3, r0, r1) => {
          if (t3 === 'edts') {
            walk(r0, r1, (t4, s0, s1) => {
              if (t4 !== 'elst') return;
              const n = dv.getUint32(s0 + 4);
              let o = s0 + 8;
              for (let i = 0; i < n && o + 12 <= s1; i++) {
                const seg = dv.getUint32(o);
                const mt = dv.getInt32(o + 4);
                if (mt < 0) tr.delayMs += seg;
                o += 12;
              }
            });
          } else if (t3 === 'mdia') {
            walk(r0, r1, (t4, s0, s1) => {
              if (t4 === 'mdhd') {
                const ver = bytes[s0];
                if (ver === 1) { tr.timescale = dv.getUint32(s0 + 20); tr.duration = Number(dv.getBigUint64(s0 + 24)); }
                else { tr.timescale = dv.getUint32(s0 + 12); tr.duration = dv.getUint32(s0 + 16); }
              } else if (t4 === 'hdlr') {
                tr.handler = str(s0 + 8, 4);
              } else if (t4 === 'minf') {
                walk(s0, s1, (t5, u0, u1) => {
                  if (t5 === 'stbl') walk(u0, u1, (t6, v0, v1) => {
                    if (t6 === 'stsd') tr.format = str(v0 + 12, 4);
                  });
                });
              }
            });
          }
        });
        if (tr.timescale > 0) tr.durSec = tr.duration / tr.timescale;
        out.traks.push(tr);
      });
    }
  });
  out.globalAvc1 = find('avc1');
  out.globalMp4a = find('mp4a');
  return out;
})()`;

const VIDEO_READ_JS = `(async () => {
  const c = window.__krokopata.game.clip;
  if (!c || !c.url) return { ok: false, err: 'нет ролика' };
  const v = document.createElement('video');
  v.muted = true;
  v.preload = 'metadata';
  v.style.position = 'fixed';
  v.style.left = '-9999px';
  const res = await new Promise((resolve) => {
    let done = false;
    const fin = (o) => { if (!done) { done = true; resolve(o); } };
    v.onloadedmetadata = () => fin({ ok: true, w: v.videoWidth, h: v.videoHeight, dur: Number.isFinite(v.duration) ? +v.duration.toFixed(3) : String(v.duration) });
    v.onerror = () => fin({ ok: false, err: 'error ' + (v.error ? v.error.code : '') });
    setTimeout(() => fin({ ok: false, err: 'timeout' }), 7000);
    v.src = c.url;
    document.body.appendChild(v);
  });
  try { v.removeAttribute('src'); v.load(); v.remove(); } catch {}
  return res;
})()`;

export default async function (ctx) {
  const ev = (code) => ctx.evaluate(code);
  const sleep = (ms) => ctx.sleep(ms);
  fs.mkdirSync(DIR, { recursive: true });
  const checks = [];
  const chk = (name, ok, detail) => {
    checks.push({ name, ok: !!ok, detail: detail || '' });
    console.log((ok ? 'OK   ' : 'FAIL ') + name + ' | ' + (detail || ''));
  };
  const report = { checks, desktop: null, mobile844: null, mobile667: null, portrait: null, mp4: null, webm: null };

  const waitTitle = async () => {
    for (let i = 0; i < 180; i++) {
      await sleep(150);
      const ok = await ev("!!(window.__krokopata && window.__krokopata.game && window.__krokopata.game.mode === 'title' && document.fonts && document.fonts.status === 'loaded')");
      if (ok) break;
    }
    await sleep(700);
  };
  const shot = async (name) => {
    try { await ctx.screenshot(path.join(DIR, name + '.png').replace(/\\/g, '/')); } catch (e) { console.log('СКРИНШОТ НЕ СНЯТ', name, e && e.message); }
  };
  const ratio = (a, b) => (b ? a / b : 0);
  const near = (a, b, tol) => Math.abs(a - b) <= tol;

  // ============================================================
  //  1. Десктопное меню — эталон композиции
  // ============================================================
  await ctx.viewport(1280, 800);
  await ctx.navigate(URL_APP);
  await waitTitle();
  const D = await ev(TITLE_JS);
  report.desktop = D;
  await shot('title_desktop');
  {
    const colW = D.content.w;
    chk('Десктоп: титульное меню видно и колонка целиком в экране', D.titleVisible && D.content.y >= -0.5 && D.content.bottom <= D.vh + 0.5 && D.content.x >= 0 && D.content.right <= D.vw + 0.5, 'колонка ' + D.content.w.toFixed(1) + '×' + D.content.h.toFixed(1) + ', экран ' + D.vw + '×' + D.vh);
    chk('Десктоп: строка «КРОКО» ровно по ширине колонки (шрифт = ширина / 3.55)', near(ratio(colW, D.logoFont), 3.55, 0.08), 'ширина ' + colW.toFixed(1) + ' px / шрифт ' + D.logoFont.toFixed(2) + ' px = ' + ratio(colW, D.logoFont).toFixed(3));
    chk('Десктоп: «ПАТА» и плеер прижаты к правому краю колонки', near(D.bottom.right, D.content.right, 1.5) && near(D.play.right, D.content.right, 5), 'правый край колонки ' + D.content.right.toFixed(1) + ', «ПАТА» ' + D.bottom.right.toFixed(1) + ', плеер ' + D.play.right.toFixed(1));
    chk('Десктоп: порядок строк меню', D.order.join(',') === 'kicker,logo,modes,cam,actions,meta', D.order.join(' → '));
  }

  // ============================================================
  //  2. Запись ролика: MP4 (H.264 + AAC) с подвисанием главного потока
  // ============================================================
  {
    await ev("(() => { const g = window.__krokopata.game; if (g.sound && g.sound.unlock) g.sound.unlock(); return true; })()");
    for (let i = 0; i < 100; i++) {
      await sleep(30);
      const running = await ev("!!(window.__krokopata.game.sound && window.__krokopata.game.sound.ctx && window.__krokopata.game.sound.ctx.state === 'running')");
      if (running) break;
    }
    const start = await ev(`(() => {
      const g = window.__krokopata.game;
      g.startShift(1, {});
      g.crocGrace = 999;
      const r = g.recorder;
      return { mode: g.mode, recording: !!(r && r.recording), wcMode: !!(r && r._wcMode), wcAvail: !!(r && r._wcAvailable), mime: r ? r.mime : '', supported: !!(r && r.supported), w: r ? r.w : 0, h: r ? r.h : 0, cam: r ? r.clipCam : '' };
    })()`);
    await sleep(650);
    // Имитируем подвисание главного потока на 400 мс посреди записи
    const stallMs = await ev("(() => { const t0 = performance.now(); while (performance.now() - t0 < 400) {} return performance.now() - t0; })()");
    await sleep(1250);
    const endInfo = await ev(`(() => {
      const g = window.__krokopata.game;
      const r = g.recorder;
      const live = r ? r._elapsed() : 0;
      g.endClip('result');
      return { wall: live, pending: !!g.clipPending };
    })()`);
    let clip = null;
    for (let i = 0; i < 100; i++) {
      await sleep(100);
      clip = await ev("(() => { const g = window.__krokopata.game; const c = g.clip; const r = g.recorder; return { ready: !!(c && c.url), pending: !!g.clipPending, rec: !!(r && r.recording), clip: c ? { mime: c.mime, ext: c.ext, duration: c.duration, fps: c.fps, size: c.size, w: c.w, h: c.h, audio: !!c.audio, hasBlob: !!c.blob } : null }; })()");
      if (clip && clip.ready) break;
      if (clip && !clip.pending && !clip.rec) break;
    }
    const parsed = clip && clip.ready ? await ev(MP4_PARSE_JS) : { error: 'нет ролика' };
    const vid = clip && clip.ready ? await ev(VIDEO_READ_JS) : { ok: false, err: 'нет ролика' };
    const vTrak = (parsed.traks || []).find((t) => t.handler === 'vide' || t.format === 'avc1') || null;
    const aTrak = (parsed.traks || []).find((t) => t.handler === 'soun' || t.format === 'mp4a') || null;
    const vDur = vTrak ? vTrak.durSec : NaN;
    const aDur = aTrak ? aTrak.durSec : NaN;
    const vStart = vTrak ? (vTrak.delayMs || 0) / 1000 : NaN;
    const aStart = aTrak ? (aTrak.delayMs || 0) / 1000 : NaN;
    const vEnd = vStart + vDur;
    const aEnd = aStart + aDur;
    report.mp4 = { start, stallMs, endInfo, clip, parsed, vid, vDur, aDur, vStart, aStart, vEnd, aEnd };
    await shot('clip_mp4_state');
    chk('Запись стартовала основным путём (WebCodecs MP4)', start.recording && start.wcMode && start.supported && /^video\/mp4/.test(start.mime || ''), 'recording=' + start.recording + ', WebCodecs=' + start.wcMode + ', mime=' + start.mime);
    chk('Ролик готов после остановки', !!(clip && clip.ready && clip.clip), clip && clip.clip ? ('mime=' + clip.clip.mime + ', ext=' + clip.clip.ext + ', ' + clip.clip.w + '×' + clip.clip.h + ', ' + Math.round(clip.clip.size / 1024) + ' КБ, ' + clip.clip.duration.toFixed(2) + ' с') : JSON.stringify(clip));
    chk('Формат ролика — MP4 (video/mp4, .mp4)', !!(clip && clip.clip && clip.clip.mime === 'video/mp4' && clip.clip.ext === 'mp4'), clip && clip.clip ? ('mime=' + clip.clip.mime + ', ext=' + clip.clip.ext) : '—');
    chk('В MP4 есть дорожки H.264 (avc1) и AAC (mp4a)', !parsed.error && !!vTrak && !!aTrak && (vTrak.format === 'avc1' || parsed.globalAvc1) && (aTrak.format === 'mp4a' || parsed.globalMp4a) && parsed.ftyp === 'isom', parsed.error || ('ftyp=' + parsed.ftyp + ', видео ' + (vTrak ? vTrak.format + ' ' + vTrak.durSec.toFixed(2) + ' с' : 'нет') + ', звук ' + (aTrak ? aTrak.format + ' ' + aTrak.durSec.toFixed(2) + ' с' : 'нет')));
    chk('Звук в ролике есть и идёт в ногу с видео даже при подвисании (конец дорожек ±0.25 с, старт звука ≤0.35 с)', !!(clip && clip.clip && clip.clip.audio) && Number.isFinite(vDur) && Number.isFinite(aDur) && aStart <= 0.35 && Math.abs(vEnd - aEnd) <= 0.25, 'видео ' + vStart.toFixed(3) + '→' + vEnd.toFixed(3) + ' с, звук ' + aStart.toFixed(3) + '→' + aEnd.toFixed(3) + ' с (длительность ' + aDur.toFixed(3) + ' с), разница концов ' + Math.abs(vEnd - aEnd).toFixed(3) + ' с; подвисание ' + Math.round(stallMs) + ' мс');
    chk('Ролик MP4 читается браузером (video loadedmetadata)', vid.ok === true && vid.w === start.w && vid.h === start.h, JSON.stringify(vid));
  }

  // ============================================================
  //  3. Запись ролика: запасной путь WebM (принудительно без WebCodecs)
  // ============================================================
  {
    const start = await ev(`(() => {
      const g = window.__krokopata.game;
      g.resetClip();
      const r = g.recorder;
      window.__truthRestore = { wc: r._wcAvailable, mime: r.mime, its: MediaRecorder.isTypeSupported };
      r._wcAvailable = false;
      r.mime = 'video/webm;codecs=vp9,opus';
      MediaRecorder.isTypeSupported = function (m) { return /^video\\/webm/i.test(String(m)); };
      if (g.sound && g.sound.unlock) g.sound.unlock();
      g.showFirstPersonView();
      if (g.friend) g.friend.snapTo(g.player.x, g.player.z, g.player.yaw);
      if (g.avatar) g.avatar.reset();
      g.beginClip();
      g.crocGrace = 999;
      return { mode: g.mode, recording: !!(r && r.recording), wcMode: !!(r && r._wcMode), hasRec: !!(r && r.recorder), recMime: r && r.recorder && r.recorder.rec ? r.recorder.rec.mimeType : '', hasAudio: !!(r && r.recorder && r.recorder.hasAudio), w: r ? r.w : 0, h: r ? r.h : 0 };
    })()`);
    await sleep(1900);
    await ev("(() => { window.__krokopata.game.endClip('result'); return true; })()");
    let clip = null;
    for (let i = 0; i < 100; i++) {
      await sleep(100);
      clip = await ev("(() => { const g = window.__krokopata.game; const c = g.clip; const r = g.recorder; return { ready: !!(c && c.url), pending: !!g.clipPending, rec: !!(r && r.recording), clip: c ? { mime: c.mime, ext: c.ext, duration: c.duration, fps: c.fps, size: c.size, w: c.w, h: c.h, audio: !!c.audio, hasBlob: !!c.blob } : null }; })()");
      if (clip && clip.ready) break;
      if (clip && !clip.pending && !clip.rec) break;
    }
    const vid = clip && clip.ready ? await ev(VIDEO_READ_JS) : { ok: false, err: 'нет ролика' };
    await ev("(() => { const t = window.__truthRestore; if (t) { const r = window.__krokopata.game.recorder; if (r) { r._wcAvailable = t.wc; r.mime = t.mime; } MediaRecorder.isTypeSupported = t.its; } const g = window.__krokopata.game; g.resetClip(); return true; })()");
    report.webm = { start, clip, vid };
    chk('Запасной путь: MediaRecorder получает WebM с аудиодорожкой', start.recording && !start.wcMode && start.hasRec && start.hasAudio && /^video\/webm/i.test(start.recMime || ''), 'recording=' + start.recording + ', WebCodecs=' + start.wcMode + ', mime=' + start.recMime + ', звук=' + start.hasAudio);
    chk('WebM-ролик готов (video/webm, .webm, со звуком)', !!(clip && clip.clip && clip.clip.mime === 'video/webm' && clip.clip.ext === 'webm' && clip.clip.audio && clip.clip.size > 0), clip && clip.clip ? ('mime=' + clip.clip.mime + ', ext=' + clip.clip.ext + ', size=' + clip.clip.size + ', audio=' + clip.clip.audio) : JSON.stringify(clip));
    chk('WebM-ролик читается браузером (размер кадра как у записи)', vid.ok === true && vid.w === start.w && vid.h === start.h, JSON.stringify(vid));
  }

  // ============================================================
  //  4. Мобильное меню: альбомный телефон 844×390 (то же меню, та же композиция)
  // ============================================================
  const mobileCheck = (tag, M, D2, vw, vh) => {
    const colW = M.content.w;
    chk(tag + ': мобильный режим включён, колонка целиком в экране без прокрутки', M.mobile && M.titleVisible && M.content.y >= -0.5 && M.content.bottom <= vh + 0.5 && M.content.x >= 0 && M.content.right <= vw + 0.5 && M.scrollH <= vh + 1 && M.scrollW <= vw + 1, 'колонка ' + M.content.w.toFixed(1) + '×' + M.content.h.toFixed(1) + ' при ' + M.content.x.toFixed(1) + ',' + M.content.y.toFixed(1) + '; экран ' + vw + '×' + vh + '; прокрутка ' + M.scrollW + '×' + M.scrollH);
    chk(tag + ': колонка по вертикали по центру и с отступом 5vw слева', near(M.content.y + M.content.h / 2, vh / 2, 2) && near(M.content.x, vw * 0.05, 1.5), 'центр колонки по вертикали ' + (M.content.y + M.content.h / 2).toFixed(1) + ' vs ' + (vh / 2).toFixed(1) + '; левый край ' + M.content.x.toFixed(1) + ' vs ' + (vw * 0.05).toFixed(1));
    chk(tag + ': «КРОКО» ровно по ширине колонки (шрифт = ширина / 3.55, как на десктопе)', near(ratio(colW, M.logoFont), 3.55, 0.06) && near(M.logo.w, colW, 1) && near(M.logo.x, M.content.x, 1), 'ширина ' + colW.toFixed(1) + ' / шрифт ' + M.logoFont.toFixed(2) + ' = ' + ratio(colW, M.logoFont).toFixed(3) + ' (десктоп ' + ratio(D2.content.w, D2.logoFont).toFixed(3) + ')');
    chk(tag + ': «КРОКО» и «ПАТА» тянутся до правой линии колонки', near(M.top.right, M.content.right, colW * 0.03) && near(M.bottom.right, M.content.right, 1.5) && near(M.bottom.x, M.content.x, 1.5), 'правый край колонки ' + M.content.right.toFixed(1) + ', «КРОКО» ' + M.top.right.toFixed(1) + ', «ПАТА» ' + M.bottom.right.toFixed(1));
    const playL = M.play.x;
    chk(tag + ': плеер прижат к правому краю и вплотную к «ПАТА»', near(M.play.right, M.content.right, 5) && M.bottomLine.right <= playL + 1 && (playL - M.bottomLine.right) <= M.logoFont * 0.25 && near(M.play.w, M.logoFont * 0.7, M.logoFont * 0.05), 'плеер ' + M.play.w.toFixed(1) + ' px, справа ' + M.play.right.toFixed(1) + ' vs ' + M.content.right.toFixed(1) + ', зазор до «ПАТА» ' + (playL - M.bottomLine.right).toFixed(1) + ' px');
    chk(tag + ': состав и порядок строк меню как на десктопе', M.order.join(',') === D2.order.join(',') && M.nChips === D2.nChips && M.nCam === D2.nCam && M.nHelp === D2.nHelp && M.nLang === D2.nLang && M.allVisible, 'строки: ' + M.order.join(' → ') + '; режимов ' + M.nChips + ', камер ' + M.nCam + ', кнопок ' + M.nHelp + ', языков ' + M.nLang + '; всё видно=' + M.allVisible);
    const hitKeys = Object.keys(M.hits);
    const hitFail = hitKeys.filter((k) => !M.hits[k]);
    chk(tag + ': по всем кнопкам и строкам логотипа можно попасть пальцем', hitFail.length === 0, hitFail.length ? ('не попали: ' + hitFail.join(', ')) : ('проверено точек: ' + hitKeys.length));
    // Кнопки лишь чуть крупнее десктопных относительно ширины колонки
    const rel = (m) => ({
      chip: [ratio(m.chipFont, m.content.w), ratio(m.chip0.h, m.content.w)],
      cam: [ratio(m.camFont, m.content.w), ratio(m.cam0.h, m.content.w)],
      help: [ratio(m.helpFont, m.content.w), ratio(m.help0.h, m.content.w)],
      lang: [ratio(m.langFont, m.content.w), ratio(m.lang0.h, m.content.w)],
    });
    const rM = rel(M), rD = rel(D2);
    const parts = [];
    let bigOk = true, smallOk = true;
    for (const k of ['chip', 'cam', 'help', 'lang']) {
      for (let i = 0; i < 2; i++) {
        const f = rD[k][i] > 0 ? rM[k][i] / rD[k][i] : 0;
        parts.push(k + (i ? '.h' : '.font') + ' ×' + f.toFixed(2));
        if (f > 1.5) bigOk = false;
        if (f < 0.95) smallOk = false;
      }
    }
    chk(tag + ': кнопки лишь чуть крупнее десктопных относительно колонки (0.95–1.5×)', bigOk && smallOk, parts.join(', '));
    chk(tag + ': элементы меню не вылезают за колонку', M.chip0.right <= M.content.right + 1 && M.cam0.right <= M.content.right + 1 && M.help0.right <= M.content.right + 1 && M.lang0.right <= M.content.right + 1 && M.metaRow.right <= M.content.right + 1 && M.modeDesc.h > 5, 'правые края: чип ' + M.chip0.right.toFixed(1) + ', камера ' + M.cam0.right.toFixed(1) + ', кнопка ' + M.help0.right.toFixed(1) + ', язык ' + M.lang0.right.toFixed(1) + ', подвал ' + M.metaRow.right.toFixed(1) + ' при колонке ' + M.content.right.toFixed(1));
  };

  await ctx.viewport(844, 390, { mobile: true, dpr: 2 });
  await ctx.navigate(URL_APP);
  await waitTitle();
  const M844 = await ev(TITLE_JS);
  report.mobile844 = M844;
  await shot('title_mobile_landscape');
  mobileCheck('Телефон 844×390', M844, D, 844, 390);

  // ============================================================
  //  5. Мобильное меню: 667×375 — те же пропорции cqw
  // ============================================================
  await ctx.viewport(667, 375, { mobile: true, dpr: 2 });
  await ctx.navigate(URL_APP);
  await waitTitle();
  const M667 = await ev(TITLE_JS);
  report.mobile667 = M667;
  await shot('title_mobile_667');
  mobileCheck('Телефон 667×375', M667, D, 667, 375);
  {
    const kM = (m) => ({
      h: ratio(m.content.h, m.content.w), logo: ratio(m.logoFont, m.content.w), chipFont: ratio(m.chipFont, m.content.w), chipH: ratio(m.chip0.h, m.content.w),
      camFont: ratio(m.camFont, m.content.w), camH: ratio(m.cam0.h, m.content.w), helpFont: ratio(m.helpFont, m.content.w), helpH: ratio(m.help0.h, m.content.w),
      langFont: ratio(m.langFont, m.content.w), langH: ratio(m.lang0.h, m.content.w), play: ratio(m.play.w, m.content.w),
    });
    const a = kM(M844), b = kM(M667);
    const keys = Object.keys(a);
    const diffs = keys.map((k) => Math.abs(b[k] - a[k]) / (a[k] || 1));
    const worst = Math.max.apply(null, diffs);
    chk('Меню на 844×390 и 667×375 масштабируется одинаково (разница пропорций ≤ 2%)', worst <= 0.02, keys.map((k, i) => k + ' ' + (a[k] * 100).toFixed(2) + '%/' + (b[k] * 100).toFixed(2) + '%').join(', ') + '; макс. расхождение ' + (worst * 100).toFixed(2) + '%');
  }

  // ============================================================
  //  6. Телефон в портрете: просит повернуть, игра только в альбомной
  // ============================================================
  await ctx.viewport(390, 844, { mobile: true, dpr: 2 });
  await ctx.navigate(URL_APP);
  await waitTitle();
  const P = await ev(TITLE_JS);
  report.portrait = P;
  await shot('title_mobile_portrait');
  {
    const rot = P.rotate || {};
    chk('Портрет 390×844: показана плашка «поверни телефон»', P.mobile && P.portrait && rot.display !== 'none' && rot.visibility !== 'hidden' && rot.opacity > 0.5 && rot.w >= 388 && rot.h >= 840, 'is-mobile=' + P.mobile + ', is-portrait=' + P.portrait + ', плашка ' + JSON.stringify(rot));
  }

  // ============================================================
  //  Итог
  // ============================================================
  const failed = checks.filter((c) => !c.ok);
  const pageErrors = await ev('(window.__errs || []).slice(0, 10)');
  report.errors = pageErrors;
  report.cdpErrors = ctx.errors.slice(0, 10);
  report.failed = failed.length;
  fs.writeFileSync(path.join(DIR, 'report.json'), JSON.stringify(report, null, 1), 'utf8');
  console.log('ИТОГ: проверено ' + checks.length + ', провалено ' + failed.length);
  for (const f of failed) console.log('  ПРОВАЛ:', f.name, '|', f.detail);
  console.log('ОШИБКИ СТРАНИЦЫ:', JSON.stringify(pageErrors));
  console.log('ОТЧЁТ:', path.join(DIR, 'report.json'));
  return true;
}
