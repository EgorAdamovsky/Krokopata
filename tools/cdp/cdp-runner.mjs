// Мини-раннер CDP: гоняет сценарий-модуль в headless Chrome.
// Запуск: node --experimental-websocket tools/cdp/cdp-runner.mjs <сценарий.mjs>
// Порт отладочного Chrome берётся из CDP_PORT (по умолчанию 9333).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PORT = process.env.CDP_PORT || 9333;
const BASE = 'http://127.0.0.1:' + PORT;

async function getJson(p) {
  const r = await fetch(BASE + p);
  return r.json();
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', (e) => rej(new Error('ws error: ' + (e.message || 'unknown'))));
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message + ' ' + (msg.error.data || '')));
        else res(msg.result);
      } else if (msg.method) {
        const hs = this.events.get(msg.method);
        if (hs) for (const h of hs) h(msg.params);
      }
    });
  }
  on(method, h) {
    if (!this.events.has(method)) this.events.set(method, []);
    this.events.get(method).push(h);
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function main() {
  const scenarioPath = process.argv[2];
  if (!scenarioPath) {
    console.error('Укажите путь к сценарию: node tools/cdp/cdp-runner.mjs <сценарий.mjs>');
    process.exit(1);
  }
  const targets = await getJson('/json/list');
  let target = targets.find((t) => t.type === 'page');
  if (!target) target = await getJson('/json/new?about:blank');
  const cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.ready;
  const errors = [];
  cdp.on('Runtime.exceptionThrown', (p) => {
    const d = p.exceptionDetails || {};
    errors.push('EXC ' + (d.exception && d.exception.description ? d.exception.description : d.text || 'unknown'));
  });
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') errors.push('CONSOLE ' + (p.args || []).map((a) => a.value || a.description || '').join(' '));
  });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  const ctx = {
    cdp,
    errors,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    async viewport(width, height, opts = {}) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: opts.dpr || 1, mobile: !!opts.mobile,
        screenWidth: width, screenHeight: height,
      });
      if (opts.mobile) {
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      }
    },
    async navigate(url) {
      await cdp.send('Page.navigate', { url });
      await new Promise((r) => setTimeout(r, 300));
    },
    async evaluate(expression) {
      const r = await cdp.send('Runtime.evaluate', { expression: '(' + expression + ')', returnByValue: true, awaitPromise: true, userGesture: true });
      if (r.exceptionDetails) {
        const d = r.exceptionDetails;
        throw new Error('evaluate failed: ' + (d.exception && d.exception.description ? d.exception.description : d.text));
      }
      return r.result ? r.result.value : undefined;
    },
    async screenshot(file) {
      const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    },
    async key(code) {
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: code.replace('Key', ''), windowsVirtualKeyCode: code === 'Escape' ? 27 : code.charCodeAt(code.length - 1) });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: code.replace('Key', ''), windowsVirtualKeyCode: code === 'Escape' ? 27 : code.charCodeAt(code.length - 1) });
    },
  };

  try {
    const mod = await import(pathToFileURL(path.resolve(scenarioPath)).href);
    await mod.default(ctx);
  } catch (e) {
    console.error('SCENARIO FAILED', e && e.stack ? e.stack : e);
    errors.push('SCENARIO ' + (e && e.message ? e.message : e));
  }
  console.log('ERRORS', JSON.stringify(errors));
  cdp.close();
  process.exit(0);
}

main();
