// Chrome computation benchmarks for search and maintenance (Step 3D protocol).
//
// Starts the Vite dev server, opens headless Chrome over the DevTools protocol
// (no extra dependencies), loads the deterministic dataset from
// src/bench/dataset.ts into the page and times the app's own functions:
// 8 warm-up runs, then 50 measured runs each. Prints JSON to stdout.
//
// Usage: node bench/run.mjs
// Environment: CHROME_PATH (default: the usual Chrome location for this OS),
//              BENCH_PORT (default 5199), BENCH_DEBUG_PORT (default 9339).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.BENCH_PORT ?? 5199);
const debugPort = Number(process.env.BENCH_DEBUG_PORT ?? 9339);
const origin = `http://127.0.0.1:${port}`;

const defaultChrome = {
  win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  linux: '/usr/bin/google-chrome',
}[process.platform];
const chromePath = process.env.CHROME_PATH ?? defaultChrome;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const waitFor = async (check, what, attempts = 300) => {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const value = await check().catch(() => undefined);
    if (value) return value;
    await sleep(200);
  }
  throw new Error(`${what} did not start`);
};

/** A minimal DevTools protocol client over the built-in WebSocket. */
const connect = (url) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    ws.onmessage = ({ data }) => {
      const message = JSON.parse(data);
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
        close: () => ws.close(),
      });
  });

/** Runs in the page: imports the app's modules from the dev server and times them. */
const benchmark = `(async () => {
  const { benchDataset, BENCH_QUERIES } = await import('/src/bench/dataset.ts');
  const { recordCatalog, searchRecords } = await import('/src/records/model.ts');
  const { maintenanceView } = await import('/src/reminders/maintenance.ts');
  const { ALEX_ACCOUNT_ID } = await import('/src/accounts/directory.ts');
  const { workspaces } = await import('/src/accounts/workspaces.ts');
  const { createAttachmentService } = await import('/src/attachments/attachment-service.ts');
  const { demoAttachmentLimits } = await import('/src/attachments/model.ts');
  const { fitsStorage, storageQuota } = await import('/src/attachments/storage-quota.ts');
  const { createCommercialStore } = await import('/src/billing/commercial-store.ts');
  const data = benchDataset();
  const catalog = recordCatalog(data.vaults, data.items, data.records);

  const summarize = (values) => {
    values.sort((a, b) => a - b);
    const round = (value) => Number(value.toFixed(2));
    return {
      median: round((values[24] + values[25]) / 2),
      p95: round(values[Math.ceil(0.95 * values.length) - 1]),
      max: round(values.at(-1)),
    };
  };
  const time = (run) => {
    for (let i = 0; i < 8; i++) run(i);
    const values = [];
    for (let i = 0; i < 50; i++) {
      const start = performance.now();
      run(i);
      values.push(performance.now() - start);
    }
    return summarize(values);
  };
  const timeAsync = async (run) => {
    for (let i = 0; i < 8; i++) await run(i);
    const values = [];
    for (let i = 0; i < 50; i++) {
      const start = performance.now();
      await run(i);
      values.push(performance.now() - start);
    }
    return summarize(values);
  };

  let shown = 0;
  const search = time((i) => {
    shown = searchRecords(catalog, data.vaults, BENCH_QUERIES[i % BENCH_QUERIES.length], 50).shown;
  });
  let view;
  const maintenance = time(() => {
    view = maintenanceView(data.records, data.reminders, catalog, [], data.today, new Set());
  });

  const commercial = createCommercialStore();
  let allowance = 0;
  const entitlements = time(() => {
    for (let i = 0; i < 10_000; i += 1) allowance = commercial.resolve(ALEX_ACCOUNT_ID).storageBytes;
  });
  let admitted = false;
  const quota = time(() => {
    for (let i = 0; i < 10_000; i += 1) {
      const usage = storageQuota(i * 512, 8_192_000, 4_096_000, allowance);
      admitted = fitsStorage(usage.used, usage.reserved, 1_000_000, usage.limit, 0, false);
    }
  });

  const workspace = workspaces.of(ALEX_ACCOUNT_ID);
  const document = workspace.records.snapshot().records.find((record) => record.kind === 'document');
  let transferResults = [];
  let peakReserved = 0;
  const transfers = await timeAsync(async () => {
    const service = createAttachmentService(
      { records: workspace.records, vaults: workspace.vaults, matchesImpact: workspace.matchesImpact },
      { ...demoAttachmentLimits, workspaceBytes: 100, stepMs: 0 },
    );
    const controller = new AbortController();
    const scope = service.open(controller.signal);
    service.subscribe(() => { peakReserved = Math.max(peakReserved, scope.quota()?.reserved ?? 0); });
    try {
      transferResults = await Promise.all(Array.from({ length: 4 }, (_, index) => scope.transfer({
        id: String(index),
        file: { name: 'sample-' + index + '.pdf', size: 30, type: 'application/pdf', lastModified: 0 },
        target: { kind: 'attach', document },
      }, controller.signal, () => {})));
      if (scope.quota()?.used !== 90 || scope.quota()?.reserved !== 0) throw new Error('Unexpected quota after concurrent transfers');
    } finally {
      controller.abort();
      service.dispose();
    }
  });

  return {
    catalogSize: catalog.size,
    search: { ...search, cap: 50, lastShown: shown },
    maintenance: {
      ...maintenance,
      rows: view.overdue.length + view.today.length + view.upcoming.length + view.later.length,
      suggestions: view.suggestions.length,
    },
    entitlements: { ...entitlements, resolutionsPerRun: 10_000, lastAllowance: allowance },
    quota: { ...quota, evaluationsPerRun: 10_000, lastAdmitted: admitted },
    transfers: { ...transfers, requested: 4, completed: transferResults.filter((result) => result.ok).length, peakReserved },
  };
})()`;

const vite = spawn(
  process.execPath,
  [
    join(root, 'node_modules/vite/bin/vite.js'),
    '--port',
    String(port),
    '--strictPort',
    '--host',
    '127.0.0.1',
  ],
  { cwd: root, stdio: 'ignore' },
);
const profile = mkdtempSync(join(tmpdir(), 'nithly-bench-'));
let chrome;
let client;

try {
  await waitFor(() => fetch(`${origin}/`).then((response) => response.ok), 'Vite');

  chrome = spawn(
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
  client = await connect(version.webSocketDebuggerUrl);

  const { targetId } = await client.send('Target.createTarget', { url: `${origin}/signin` });
  const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
  await sleep(1_000);

  const result = await client.send(
    'Runtime.evaluate',
    { expression: benchmark, awaitPromise: true, returnByValue: true },
    sessionId,
  );
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  }
  console.log(JSON.stringify({ browser: version.Browser, ...result.result.value }, null, 2));
} finally {
  await client?.send('Browser.close').catch(() => undefined);
  client?.close();
  chrome?.kill();
  vite.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
