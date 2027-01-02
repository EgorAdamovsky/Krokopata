# CDP-инструменты проверки

Локальные пробы игры в headless Chrome. Ничего не ставят: нужны установленный Chrome, Node.js (с флагом `--experimental-websocket`) и запущенный dev-сервер.

## Запуск

Сначала в отдельном терминале поднять игру (порт 5173):

```
npm run dev
```

Затем из корня репозитория:

```powershell
# Все сценарии студии + выборочно полные смены (отчёт в tools/cdp/out/studio.json)
powershell -NoProfile -ExecutionPolicy Bypass -File tools/cdp/run_cdp.ps1 studio

# Кадры пирса в tools/cdp/out/pier/
powershell -NoProfile -ExecutionPolicy Bypass -File tools/cdp/run_cdp.ps1 pier

# Проверка TRUTH.md: мобильное меню (п.1) и реальная запись MP4/WebM (п.7);
# отчёт и скриншоты в tools/cdp/out/truth/
powershell -NoProfile -ExecutionPolicy Bypass -File tools/cdp/run_cdp.ps1 truth
```

Проверки п.2–п.6 и формат п.7 живут в студийных сценариях группы `TRUTH` (`npm run check:studio`).

Свой сценарий — положить файл `tools/cdp/имя.mjs` с `export default async function (ctx) { ... }` и вызвать `run_cdp.ps1 имя`.
Профиль Chrome создаётся во временной папке `%TEMP%\krokopata_cdp_<имя>` и удаляется после прогона; результаты и логи — в `tools/cdp/out/` (папка в `.gitignore`).

## Что умеет ctx

- `ctx.evaluate(code)` — выполнить выражение на странице (оборачивается в скобки; возвращаемое значение должно быть сериализуемым);
- `ctx.sleep(ms)`, `ctx.viewport(w, h, { mobile, dpr })`, `ctx.navigate(url)`;
- `ctx.screenshot(file)` — снимок страницы через CDP;
- `ctx.key('KeyW')` — нажатие клавиши;
- `ctx.errors` — ошибки страницы.

Внутри игры доступны `window.__krokopata.game` (сцена, камера, рендерер) и `window.__krokopata.runs` (`list()`, `openStudio()`, `select(id)`, `advance(sec)` → `report()`).
