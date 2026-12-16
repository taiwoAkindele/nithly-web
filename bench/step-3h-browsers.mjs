// Step 3H cross-browser journey smoke and accessibility checks.
//
// Builds the shipping app, serves it from the gzip loopback server and runs
// the same in-page journey in each available engine:
// - Chrome and Edge over the DevTools protocol (no extra packages);
// - Firefox over WebDriver BiDi, its built-in automation protocol;
// - WebKit through Playwright, only when PLAYWRIGHT_CORE points at an
//   installed playwright-core whose WebKit build is available.
// Chrome also runs Axe (WCAG 2.0–2.2 A/AA tags) across app states, widths
// and both themes, plus deliberate hover and keyboard-focus contrast,
// keyboard focus order and visibility, dialog focus containment and return,
// 200% text, horizontal overflow and target sizes.
//
// These are automated engine checks on one Windows machine, not physical
// devices or assistive technology.
//
// Usage: node bench/step-3h-browsers.mjs
// Environment: CHROME_PATH, EDGE_PATH, FIREFOX_PATH, PLAYWRIGHT_CORE.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';

/** Windows can hold a browser profile briefly after exit; a leftover temp folder is not a failure. */
const removeFolder = (folder) => {
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    console.error(`Could not remove ${folder}: ${error.code}`);
  }
};
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildShipping,
  chromePath,
  connect,
  helpers,
  log,
  origin,
  root,
  serve,
  sleep,
  waitFor,
} from './step-3h-lib.mjs';

const edgePath =
  process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const firefoxPath = process.env.FIREFOX_PATH ?? 'C:/Program Files/Mozilla Firefox/firefox.exe';
const axeSource = readFileSync(join(root, 'node_modules/axe-core/axe.min.js'), 'utf8');

/** Runtime errors, captured in every engine the same way. */
const errorCapture = `
window.__errors = [];
addEventListener('error', (event) => window.__errors.push(String(event.message)));
addEventListener('unhandledrejection', (event) => window.__errors.push(String(event.reason)));`;
const init = `${helpers}\n${errorCapture}`;

/** Everything is evaluated as an expression that resolves to a JSON string. */
const wrap = (body) => `(async () => JSON.stringify(await (async () => { ${body} })()))()`;

const pageWait = `
const wait = async (check, what, ms = 20000) => {
  const start = performance.now();
  while (performance.now() - start < ms) {
    try { const value = check(); if (value) return value; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(what + ' was not reached');
};
const ready = (heading) => wait(() =>
  [...document.querySelectorAll('main h1')].some((h) => h.textContent.trim() === heading) &&
  !document.querySelector('main [role=status]')?.textContent.startsWith('Loading'), heading);`;

const signIn = `
await wait(() => __bench.byText('button', 'Sign in with a passkey'), 'Sign-in page');
__bench.byText('button', 'Sign in with a passkey').click();
await wait(() => __bench.byText('[role=dialog] button', 'Alex Morgan'), 'Passkey prompt');
__bench.byText('[role=dialog] button', 'Alex Morgan').click();
await wait(() => document.querySelector('input[type=password]'), 'Unlock page');
__bench.setValue(document.querySelector('input[type=password]'), 'sample correct horse battery');
__bench.byText('button[type=submit]', 'Unlock').click();
await ready('Life Overview');`;

const journeyPages = [
  ['/documents', 'Documents'],
  ['/assets', 'Assets'],
  ['/reminders', 'Reminders'],
  ['/preparation/instructions', 'Personal instructions'],
  ['/vaults', 'Vaults'],
  ['/passwords', 'Passwords'],
  ['/people', 'People'],
  ['/people/shared-with-me', 'Shared with me'],
  ['/people/share', 'Share information'],
  ['/account', 'Account'],
  ['/account/plan', 'Plan and subscription'],
  ['/overview', 'Life Overview'],
];

/** The same customer path in every engine, step by step. */
const journey = wrap(`${pageWait}
  const steps = [];
  const step = async (name, run) => {
    const start = performance.now();
    try {
      await run();
      steps.push({ name, ok: true, ms: Math.round(performance.now() - start) });
    } catch (error) {
      steps.push({ name, ok: false, error: String(error.message ?? error) });
    }
  };
  await step('Passkey sign-in and unlock to Home', async () => { ${signIn} });
  await step('Unified search finds and opens a record', async () => {
    // The shortcut is ignored while another dialog is present, such as the passkey prompt closing.
    const openDialogs = () => [...document.querySelectorAll('[role=dialog], [role=alertdialog]')]
      .map((element) => (element.getAttribute('aria-label') || element.textContent).trim().slice(0, 60));
    await wait(() => !openDialogs().length, 'No open dialog').catch(() => {
      throw new Error('A dialog stayed open: ' + JSON.stringify(openDialogs()));
    });
    dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    const input = await wait(() => document.querySelector('[role=dialog] input[role=combobox]'), 'Search');
    await wait(() => __bench.byText('[role=dialog] p', 'Search every vault'), 'Search ready');
    __bench.setValue(input, 'passport');
    await wait(() => /result/.test(document.querySelector('[role=dialog] [role=status]').textContent), 'Results');
    document.querySelector('[role=dialog] [role=option]').click();
    await wait(() => !document.querySelector('[role=dialog]') && location.pathname.startsWith('/documents/'), 'Record');
  });
  for (const [path, heading] of ${JSON.stringify(journeyPages)})
    await step('Open ' + heading, async () => { __bench.navigate(path); await ready(heading); });
  await step('Light theme applies', async () => {
    document.documentElement.dataset.theme = 'light';
    await wait(() => getComputedStyle(document.body).backgroundColor !== 'rgb(0, 0, 0)', 'Theme');
    delete document.documentElement.dataset.theme;
  });
  return {
    steps,
    overflow: document.documentElement.scrollWidth > innerWidth,
    errors: window.__errors,
  };`);

/** Axe over the whole page, or one element, with the WCAG A/AA tags. */
const axeRun = (context = 'document', rules) =>
  wrap(`
  if (!window.axe) { (0, eval)(${JSON.stringify(axeSource)}); }
  const result = await axe.run(${context}, {
    ${rules ? `runOnly: { type: 'rule', values: ${JSON.stringify(rules)} },` : `runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },`}
    resultTypes: ['violations', 'incomplete'],
  });
  const summary = (list) => list.map(({ id, impact, nodes }) => ({
    id, impact, count: nodes.length,
    targets: nodes.slice(0, 3).map((node) => node.target.join(' ')),
    detail: nodes.slice(0, 2).map((node) => node.any?.[0]?.message ?? node.failureSummary ?? ''),
  }));
  return { violations: summary(result.violations), incomplete: summary(result.incomplete) };`);

/** Page measurements that Axe does not cover. */
const layoutChecks = wrap(`
  const visible = (element) => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden';
  };
  const inline = (element) => element.tagName === 'A' && element.closest('p, li > span, td') && getComputedStyle(element).display === 'inline';
  const small = [...document.querySelectorAll('button, a[href], input, select, [role=button], [role=tab], [role=menuitem]')]
    .filter((element) => visible(element) && !inline(element) && !element.closest('[aria-hidden=true]'))
    .filter((element) => { const box = element.getBoundingClientRect(); return box.width < 24 || box.height < 24; })
    .map((element) => (element.getAttribute('aria-label') || element.textContent || element.tagName).trim().slice(0, 40));
  return {
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    smallTargets: small,
  };`);

// ---------------------------------------------------------------- engines

const startCdp = async (name, executable, debugPort) => {
  const profile = mkdtempSync(join(tmpdir(), `nithly-step3h-${name}-`));
  const process_ = spawn(
    executable,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const version = await waitFor(
    () => fetch(`http://127.0.0.1:${debugPort}/json/version`).then((response) => response.json()),
    name,
  );
  const client = await connect(version.webSocketDebuggerUrl);
  return {
    name,
    version: version.Browser,
    client,
    newPage: async (width, height) => {
      const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
      const send = (method, params) => client.send(method, params, sessionId);
      await send('Page.enable');
      await send('Runtime.enable');
      await send('Page.addScriptToEvaluateOnNewDocument', { source: init });
      const setViewport = (w, h) =>
        send('Emulation.setDeviceMetricsOverride', {
          width: w,
          height: h,
          deviceScaleFactor: 1,
          mobile: w < 768,
        });
      await setViewport(width, height);
      return {
        send,
        setViewport,
        goto: async (path) => {
          await send('Page.navigate', { url: origin + path });
          await sleep(300);
        },
        evaluate: async (expression) => {
          const result = await send('Runtime.evaluate', {
            expression,
            awaitPromise: true,
            returnByValue: true,
          });
          if (result.exceptionDetails)
            throw new Error(
              result.exceptionDetails.exception?.description ?? result.exceptionDetails.text,
            );
          return JSON.parse(result.result.value);
        },
        close: () => client.send('Target.closeTarget', { targetId }),
      };
    },
    close: async () => {
      await client.send('Browser.close').catch(() => undefined);
      client.close();
      process_.kill();
      await sleep(500);
      removeFolder(profile);
    },
  };
};

/** A minimal WebDriver BiDi client for an installed Firefox. */
const startFirefox = async () => {
  const debugPort = 9361;
  const profile = mkdtempSync(join(tmpdir(), 'nithly-step3h-firefox-'));
  const process_ = spawn(
    firefoxPath,
    ['--headless', `--remote-debugging-port=${debugPort}`, '--profile', profile, '--no-remote'],
    { stdio: 'ignore' },
  );
  const ws = await waitFor(
    () =>
      new Promise((resolve, reject) => {
        const socket = new WebSocket(`ws://127.0.0.1:${debugPort}/session`);
        socket.onopen = () => resolve(socket);
        socket.onerror = () => reject(new Error('not yet'));
      }),
    'Firefox BiDi',
  );
  let id = 0;
  const pending = new Map();
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const waiting = pending.get(message.id);
    if (!waiting) return;
    pending.delete(message.id);
    if (message.type === 'error') waiting.reject(new Error(`${message.error}: ${message.message}`));
    else waiting.resolve(message.result);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const messageId = ++id;
      pending.set(messageId, { resolve, reject });
      ws.send(JSON.stringify({ id: messageId, method, params }));
    });
  const session = await send('session.new', { capabilities: { alwaysMatch: {} } });
  await send('script.addPreloadScript', { functionDeclaration: `() => { ${init} }` });
  return {
    name: 'Firefox',
    version: `Firefox ${session.capabilities.browserVersion}`,
    newPage: async (width, height) => {
      const { context } = await send('browsingContext.create', { type: 'tab' });
      const setViewport = (w, h) =>
        send('browsingContext.setViewport', { context, viewport: { width: w, height: h } });
      await setViewport(width, height);
      return {
        setViewport,
        goto: (path) =>
          send('browsingContext.navigate', { context, url: origin + path, wait: 'complete' }),
        evaluate: async (expression) => {
          const result = await send('script.evaluate', {
            expression,
            target: { context },
            awaitPromise: true,
          });
          if (result.type === 'exception')
            throw new Error(result.exceptionDetails?.text ?? 'Page exception');
          return JSON.parse(result.result.value);
        },
        close: () => send('browsingContext.close', { context }),
      };
    },
    close: async () => {
      await send('session.end').catch(() => undefined);
      ws.close();
      process_.kill();
      await sleep(1000);
      try {
        removeFolder(profile);
      } catch (error) {
        log(`Could not remove ${profile}: ${error.code}`);
      }
    },
  };
};

const startWebKit = async () => {
  const require = createRequire(import.meta.url);
  const playwright = require(process.env.PLAYWRIGHT_CORE);
  const browser = await playwright.webkit.launch({ headless: true });
  return {
    name: 'WebKit',
    version: `WebKit ${browser.version()} (Playwright build)`,
    newPage: async (width, height) => {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.addInitScript(init);
      return {
        setViewport: (w, h) => page.setViewportSize({ width: w, height: h }),
        goto: (path) => page.goto(origin + path),
        evaluate: async (expression) => JSON.parse(await page.evaluate(expression)),
        close: () => page.close(),
      };
    },
    close: () => browser.close(),
  };
};

// ---------------------------------------------------------------- checks

/** Journey and a short Axe pass on sign-in and Home, at a phone and a desktop width. */
const engineSmoke = async (engine) => {
  const runs = [];
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ]) {
    const page = await engine.newPage(width, height);
    try {
      await page.goto('/signin');
      const signInAxe = await page.evaluate(axeRun());
      const result = await page.evaluate(journey);
      const homeAxe = await page.evaluate(axeRun());
      runs.push({ width, ...result, axe: { signIn: signInAxe, home: homeAxe } });
    } catch (error) {
      runs.push({ width, error: error.message });
    }
    await page.close();
  }
  return { engine: engine.name, version: engine.version, runs };
};

const states = [
  ['Home', '/overview', 'Life Overview'],
  ['Documents', '/documents', 'Documents'],
  ['Reminders', '/reminders', 'Reminders'],
  ['Instructions', '/preparation/instructions', 'Personal instructions'],
  ['Vaults', '/vaults', 'Vaults'],
  ['People', '/people', 'People'],
  ['Shared with me', '/people/shared-with-me', 'Shared with me'],
  ['Share composer', '/people/share', 'Share information'],
  ['Account', '/account', 'Account'],
  ['Plan', '/account/plan', 'Plan and subscription'],
];
const widths = [
  [320, 720],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1440, 900],
];

const key = async (page, keyName, modifiers = 0) => {
  const codes = {
    Tab: ['Tab', 9],
    Escape: ['Escape', 27],
    k: ['KeyK', 75],
    Enter: ['Enter', 13],
  };
  const [code, keyCode] = codes[keyName];
  const types = keyName === 'Enter' ? ['rawKeyDown', 'char', 'keyUp'] : ['rawKeyDown', 'keyUp'];
  for (const type of types)
    await page.send('Input.dispatchKeyEvent', {
      type,
      key: keyName,
      code,
      windowsVirtualKeyCode: keyCode,
      modifiers,
      ...(type === 'char' ? { text: '\r' } : {}),
    });
};

const focused = wrap(`
  const element = document.activeElement;
  const style = getComputedStyle(element);
  const indicator = (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none';
  return {
    label: (element.getAttribute('aria-label') || element.textContent || element.tagName).trim().slice(0, 50),
    tag: element.tagName,
    inDialog: !!element.closest('[role=dialog]'),
    indicator,
  };`);

/** Chrome: Axe matrix, interaction-state contrast, keyboard and reflow. */
const chromeAccessibility = async (engine) => {
  const page = await engine.newPage(1440, 900);
  const out = { matrix: [], hoverFocus: [], keyboard: {}, textResize: [] };

  // Before sign-in.
  for (const theme of ['dark', 'light'])
    for (const [width, height] of [
      [320, 720],
      [1440, 900],
    ]) {
      await page.setViewport(width, height);
      await page.goto('/signin');
      await page.evaluate(
        wrap(
          `${theme === 'light' ? "document.documentElement.dataset.theme = 'light';" : ''} return true;`,
        ),
      );
      out.matrix.push({
        state: 'Sign in',
        theme,
        width,
        ...(await page.evaluate(axeRun())),
        ...(await page.evaluate(layoutChecks)),
      });
    }

  await page.setViewport(1440, 900);
  await page.goto('/signin');
  await page.evaluate(wrap(`${pageWait}${signIn} return true;`));

  for (const theme of ['dark', 'light']) {
    await page.evaluate(
      wrap(
        theme === 'light'
          ? "document.documentElement.dataset.theme = 'light'; return true;"
          : 'delete document.documentElement.dataset.theme; return true;',
      ),
    );
    for (const [width, height] of widths) {
      await page.setViewport(width, height);
      for (const [state, path, heading] of states) {
        await page.evaluate(
          wrap(
            `${pageWait} __bench.navigate(${JSON.stringify(path)}); await ready(${JSON.stringify(heading)}); await new Promise((r) => setTimeout(r, 150)); return true;`,
          ),
        );
        out.matrix.push({
          state,
          theme,
          width,
          ...(await page.evaluate(axeRun())),
          ...(await page.evaluate(layoutChecks)),
        });
      }
      // The search palette with results.
      await page.evaluate(
        wrap(`${pageWait} __bench.navigate('/overview'); await ready('Life Overview');
          dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
          const input = await wait(() => document.querySelector('[role=dialog] input[role=combobox]'), 'Search');
          __bench.setValue(input, 'passport');
          await wait(() => document.querySelector('[role=dialog] [role=option]'), 'Results');
          return true;`),
      );
      out.matrix.push({
        state: 'Search with results',
        theme,
        width,
        ...(await page.evaluate(axeRun())),
      });
      await key(page, 'Escape');
      await sleep(200);
    }

    // Deliberate hover and keyboard focus over every Home row with secondary text.
    for (const [width, height] of [
      [390, 844],
      [1024, 768],
      [1440, 900],
    ]) {
      await page.setViewport(width, height);
      await page.evaluate(
        wrap(
          `${pageWait} __bench.navigate('/overview'); await ready('Life Overview'); return true;`,
        ),
      );
      const rows = await page.evaluate(
        wrap(`return [...document.querySelectorAll('main a.group, main button.group, main label.group')]
          .map((element, index) => { element.dataset.benchRow = String(index); return index; });`),
      );
      for (const index of rows) {
        const selector = `[data-bench-row="${index}"]`;
        const box = await page.evaluate(
          wrap(`const element = document.querySelector('${selector}');
            element.scrollIntoView({ block: 'center' });
            const { x, y, width, height } = element.getBoundingClientRect();
            return { x: x + Math.min(width / 2, 40), y: y + height / 2 };`),
        );
        await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...box });
        await sleep(60);
        const hover = await page.evaluate(
          axeRun(`document.querySelector('${selector}')`, ['color-contrast']),
        );
        await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
        await key(page, 'Tab');
        await page.evaluate(wrap(`document.querySelector('${selector}').focus(); return true;`));
        const focus = await page.evaluate(
          axeRun(`document.querySelector('${selector}')`, ['color-contrast']),
        );
        out.hoverFocus.push({
          theme,
          width,
          row: index,
          hoverViolations: hover.violations,
          focusViolations: focus.violations,
          incomplete: hover.incomplete.length + focus.incomplete.length,
        });
      }
    }
  }

  // Keyboard: focus order and visibility on Home, and dialog containment and return.
  await page.setViewport(1440, 900);
  await page.evaluate(
    wrap(
      `delete document.documentElement.dataset.theme; ${pageWait} __bench.navigate('/overview'); await ready('Life Overview'); document.activeElement?.blur(); return true;`,
    ),
  );
  const order = [];
  for (let index = 0; index < 30; index += 1) {
    await key(page, 'Tab');
    order.push(await page.evaluate(focused));
  }
  out.keyboard.homeOrder = order;
  out.keyboard.homeWithoutIndicator = order.filter(({ indicator }) => !indicator);

  for (const [name, open] of [
    ['Search', async () => key(page, 'k', 2)],
    [
      'Add document',
      async () => {
        // The Home tabbing above leaves keyboard modality on, so focus shows as it would.
        await page.evaluate(
          wrap(`__bench.byText('main button', 'Add document').focus(); return true;`),
        );
        await key(page, 'Enter');
      },
    ],
  ]) {
    const before = await page.evaluate(focused);
    await open();
    await sleep(400);
    const inside = [];
    for (let index = 0; index < 15; index += 1) {
      await key(page, 'Tab');
      inside.push(await page.evaluate(focused));
    }
    await key(page, 'Escape');
    await sleep(400);
    const after = await page.evaluate(focused);
    out.keyboard[name] = {
      opened: inside.some(({ inDialog }) => inDialog),
      stayedInside: inside.every(({ inDialog }) => inDialog),
      withoutIndicator: inside.filter(({ indicator }) => !indicator).map(({ label }) => label),
      focusBefore: before.label,
      focusAfter: after.label,
      returned: before.label === after.label,
    };
  }

  // 200% text size at desktop and phone widths: no horizontal scrolling.
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewport(width, height);
    for (const [state, path, heading] of states) {
      const result = await page.evaluate(
        wrap(`${pageWait} document.documentElement.style.fontSize = ''; __bench.navigate(${JSON.stringify(path)}); await ready(${JSON.stringify(heading)});
          document.documentElement.style.fontSize = '200%';
          await new Promise((r) => setTimeout(r, 150));
          const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth;
          document.documentElement.style.fontSize = '';
          return overflow;`),
      );
      out.textResize.push({ state, width, overflow: result });
    }
  }
  await page.close();
  return out;
};

// ---------------------------------------------------------------- main

const folders = [];
let server;
const report = { engines: [], unavailable: [] };
try {
  log('Building the shipping app…');
  const shipping = await buildShipping();
  folders.push(shipping);
  server = await serve(shipping);

  const engines = [
    ['Chrome', () => startCdp('Chrome', chromePath, 9371)],
    ['Edge', () => startCdp('Edge', edgePath, 9372)],
    ['Firefox', startFirefox],
    [
      'WebKit',
      () => {
        if (!process.env.PLAYWRIGHT_CORE) throw new Error('PLAYWRIGHT_CORE is not set');
        return startWebKit();
      },
    ],
  ];
  // BENCH_ENGINES=Firefox,Edge runs a subset.
  const only = process.env.BENCH_ENGINES?.split(',');
  for (const [name, start] of engines.filter(([name]) => !only || only.includes(name))) {
    log(`${name}…`);
    let engine;
    try {
      engine = await start();
    } catch (error) {
      report.unavailable.push({ engine: name, reason: error.message });
      continue;
    }
    try {
      const smoke = await engineSmoke(engine);
      if (name === 'Chrome') {
        log('Chrome accessibility matrix…');
        smoke.accessibility = await chromeAccessibility(engine);
      }
      report.engines.push(smoke);
    } catch (error) {
      report.engines.push({ engine: name, version: engine.version, error: error.message });
    } finally {
      await engine.close();
    }
  }
  console.log(JSON.stringify(report, null, 2));
} finally {
  server?.closeAllConnections?.();
  server?.close();
  for (const folder of folders)
    try {
      removeFolder(folder);
    } catch (error) {
      log(`Could not remove ${folder}: ${error.code}`);
    }
}
