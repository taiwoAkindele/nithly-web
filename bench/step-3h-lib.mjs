// Shared helpers for the Step 3H browser runners: builds, a gzip loopback
// server, a minimal DevTools client and the synthetic sign-in through the UI.
import { spawn } from 'node:child_process';
import { createReadStream, mkdtempSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const port = Number(process.env.BENCH_PORT ?? 5299);
export const debugPort = Number(process.env.BENCH_DEBUG_PORT ?? 9349);
export const origin = `http://127.0.0.1:${port}`;
export const chromePath =
  process.env.CHROME_PATH ??
  {
    win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    linux: '/usr/bin/google-chrome',
  }[process.platform];

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const log = (message) => process.stderr.write(`${message}\n`);

export const waitFor = async (check, what, attempts = 300) => {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const value = await check().catch(() => undefined);
    if (value) return value;
    await sleep(200);
  }
  throw new Error(`${what} did not become ready`);
};

const run = (args) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('exit', (code) =>
      code === 0 ? resolve(output) : reject(new Error(`Build failed:\n${output}`)),
    );
  });

export const buildShipping = async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'nithly-step3h-shipping-'));
  await run([
    join(root, 'node_modules/vite/bin/vite.js'),
    'build',
    '--outDir',
    outDir,
    '--emptyOutDir',
  ]);
  return outDir;
};

export const buildStress = async () => {
  const output = await run([join(root, 'bench/build-step-3h.mjs')]);
  const match = /Benchmark-only output: (.+)/.exec(output);
  if (!match) throw new Error('Stress build did not report its output folder');
  return match[1].trim();
};

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};
const compressible = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest']);

/** Static server with gzip for text assets and an SPA fallback to index.html. */
export const serve = (folder) =>
  new Promise((resolve) => {
    const server = createServer((request, response) => {
      const path = decodeURIComponent(new URL(request.url, origin).pathname);
      let file = normalize(join(folder, path));
      if (!file.startsWith(folder)) {
        response.writeHead(403).end();
        return;
      }
      if (!statSync(file, { throwIfNoEntry: false })?.isFile()) file = join(folder, 'index.html');
      const extension = extname(file);
      const gzip =
        compressible.has(extension) && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
      response.writeHead(200, {
        'content-type': types[extension] ?? 'application/octet-stream',
        // Hashed build assets are immutable, as a production host would serve them.
        'cache-control': path.startsWith('/assets/')
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
        ...(gzip ? { 'content-encoding': 'gzip', vary: 'accept-encoding' } : {}),
      });
      const stream = createReadStream(file);
      (gzip ? stream.pipe(createGzip({ level: 9 })) : stream).pipe(response);
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });

/** A minimal DevTools protocol client over the built-in WebSocket. */
export const connect = (url) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    const listeners = new Set();
    ws.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.method) {
        for (const listener of listeners) listener(message);
        return;
      }
      const waiting = pending.get(message.id);
      if (!waiting) return;
      pending.delete(message.id);
      if (message.error) waiting.reject(new Error(message.error.message));
      else waiting.resolve(message.result);
    };
    ws.onerror = reject;
    ws.onopen = () =>
      resolve({
        send: (method, params = {}, sessionId) =>
          new Promise((done, failed) => {
            const messageId = ++id;
            pending.set(messageId, { resolve: done, reject: failed });
            ws.send(JSON.stringify({ id: messageId, method, params, sessionId }));
          }),
        on: (listener) => listeners.add(listener),
        off: (listener) => listeners.delete(listener),
        close: () => ws.close(),
      });
  });

/** Page helpers, installed before any app code runs. */
export const helpers = `
window.__bench = {
  byText(selector, text) {
    return [...document.querySelectorAll(selector)].find((element) =>
      element.textContent.replace(/\\s+/g, ' ').includes(text));
  },
  setValue(input, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  },
  // Runs the action, then resolves with the time until the condition holds and
  // the next frame has been produced.
  measure(action, condition, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      const start = performance.now();
      action();
      const check = () => {
        if (performance.now() - start > timeoutMs) {
          reject(new Error('Condition not met in time'));
          return;
        }
        if (condition()) {
          requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - start), 0));
          return;
        }
        requestAnimationFrame(check);
      };
      check();
    });
  },
  accountMenu() {
    return [...document.querySelectorAll('button')].find((button) =>
      /account menu/i.test(button.textContent + ' ' + (button.getAttribute('aria-label') ?? '')));
  },
  navigate(path) {
    history.pushState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  },
};
// Timestamps the first render of the sign-in button.
new MutationObserver((_, observer) => {
  if (window.__bench.byText('button', 'Sign in with a passkey')) {
    window.__signInUsableAt = performance.now();
    observer.disconnect();
  }
}).observe(document, { childList: true, subtree: true });`;

export const summarize = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const round = (value) => Number(value.toFixed(1));
  const middle = sorted.length / 2;
  const median =
    sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2;
  return {
    runs: sorted.length,
    median: round(median),
    p95: round(sorted[Math.ceil(0.95 * sorted.length) - 1]),
    max: round(sorted.at(-1)),
  };
};

export const startChrome = async (profile) => {
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const version = await waitFor(
    () => fetch(`http://127.0.0.1:${debugPort}/json/version`).then((response) => response.json()),
    'Chrome',
  );
  return { chrome, version, client: await connect(version.webSocketDebuggerUrl) };
};

/** A fresh tab with a 1,440 × 900 viewport, the cache disabled and network accounting. */
export const openTab = async (client, { cacheDisabled = true } = {}) => {
  const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => client.send(method, params, sessionId);
  const requests = new Map();
  const errors = [];
  client.on((message) => {
    if (message.sessionId !== sessionId) return;
    const { method, params } = message;
    if (method === 'Network.requestWillBeSent' && params.request.url.startsWith(origin)) {
      requests.set(params.requestId, { url: params.request.url, done: false });
    } else if (method === 'Network.responseReceived' && requests.has(params.requestId)) {
      requests.get(params.requestId).headerBytes = params.response.encodedDataLength;
    } else if (method === 'Network.loadingFinished' && requests.has(params.requestId)) {
      Object.assign(requests.get(params.requestId), {
        done: true,
        bytes: params.encodedDataLength,
      });
    } else if (method === 'Runtime.exceptionThrown') {
      errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    } else if (method === 'Log.entryAdded' && params.entry.level === 'error') {
      errors.push(params.entry.text);
    }
  });
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: helpers });

  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description ?? result.exceptionDetails.text,
      );
    return result.result.value;
  };
  const until = (expression, what, attempts) => waitFor(() => evaluate(expression), what, attempts);

  /**
   * Totals finished app responses. Unless `now` is set, first waits until no
   * app request has been in flight for 500 ms.
   */
  const settledTransfer = async (now = false) => {
    let quietSince = Date.now();
    while (!now && Date.now() - quietSince < 500) {
      if ([...requests.values()].some((request) => !request.done)) quietSince = Date.now();
      await sleep(50);
    }
    const finished = [...requests.values()].filter((request) => request.done);
    return {
      responses: finished.length,
      // Responses that crossed the network; cached ones finish with no bytes.
      networkResponses: finished.filter((request) => request.bytes > 0).length,
      kB: Number((finished.reduce((sum, request) => sum + request.bytes, 0) / 1000).toFixed(2)),
      bodyKB: Number(
        (
          finished.reduce((sum, request) => sum + request.bytes - (request.headerBytes ?? 0), 0) /
          1000
        ).toFixed(2),
      ),
      files: finished.map((request) => ({
        path: new URL(request.url).pathname,
        kB: Number(((request.bytes - (request.headerBytes ?? 0)) / 1000).toFixed(2)),
      })),
    };
  };

  return {
    send,
    evaluate,
    until,
    errors,
    settledTransfer,
    /** Starts transfer accounting again, for example before a warm reload. */
    resetTransfer: () => requests.clear(),
    close: () => client.send('Target.closeTarget', { targetId }),
  };
};

export const signInButton = `__bench.byText('button', 'Sign in with a passkey')`;

/** Passkey sign-in as Alex, then unlock. Returns the unlock-to-Home time. */
export const signInAndUnlock = async (tab) => {
  await tab.until(`!!${signInButton}`, 'Sign-in page');
  await tab.evaluate(`${signInButton}.click()`);
  await tab.until(`!!__bench.byText('[role=dialog] button', 'Alex Morgan')`, 'Passkey prompt');
  await tab.evaluate(`__bench.byText('[role=dialog] button', 'Alex Morgan').click()`);
  await tab.until(`!!document.querySelector('input[type=password]')`, 'Unlock page');
  await tab.evaluate(
    `__bench.setValue(document.querySelector('input[type=password]'), 'sample correct horse battery')`,
  );
  return tab.evaluate(`__bench.measure(
    () => __bench.byText('button[type=submit]', 'Unlock').click(),
    () => !!__bench.byText('h1', 'Life Overview') && !!__bench.byText('h2', 'Upcoming'),
    60000)`);
};
