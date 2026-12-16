// Step 3H performance audit: transfer and rendered-interaction timings in Chrome.
//
// 1. Builds the shipping app and the deterministic stress build
//    (bench/build-step-3h.mjs) into temporary folders.
// 2. Serves each from a gzip loopback server with an SPA fallback.
// 3. Drives headless Chrome over the DevTools protocol (no extra packages),
//    signing in with the simulated passkey and unlocking through the real UI.
//
// Shipping build: compressed transfer and response counts with the cache
// disabled, through usable sign-in and through unlocked Home, with per-file
// attribution of the Home path.
// Stress build: unlock to rendered Home, unified search (8 warm-up and 50
// measured runs per query), grant revocation reaching open search results,
// and opening the heavy list pages. Synthetic upload delays are set to zero in
// the stress build, and no timed interaction includes a synthetic payment.
//
// Usage: node bench/step-3h-run.mjs
// Environment: CHROME_PATH, BENCH_PORT (default 5299), BENCH_DEBUG_PORT (9349).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildShipping,
  buildStress,
  log,
  openTab,
  origin,
  serve,
  signInAndUnlock,
  signInButton,
  sleep,
  startChrome,
  summarize,
} from './step-3h-lib.mjs';

/** A fixed constrained profile: Lighthouse-style slow 4G with a 4× slower CPU. */
export const constrained = {
  label: '150 ms RTT, 1.6 Mbps down, 750 kbps up, CPU 4× slower',
  network: { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 93_750 },
  cpu: 4,
};

/** Resource Timing entries that had finished when the sign-in button first rendered. */
const usableSnapshot = (tab) =>
  tab.evaluate(`(() => {
    const at = window.__signInUsableAt;
    const entries = [performance.getEntriesByType('navigation')[0], ...performance.getEntriesByType('resource')]
      .filter((entry) => entry.responseEnd <= at);
    return {
      atMs: Number(at.toFixed(1)),
      responses: entries.length,
      networkResponses: entries.filter((entry) => entry.transferSize > 0).length,
      kB: Number((entries.reduce((sum, entry) => sum + entry.transferSize, 0) / 1000).toFixed(2)),
      bodyKB: Number((entries.reduce((sum, entry) => sum + entry.encodedBodySize, 0) / 1000).toFixed(2)),
      files: entries.map((entry) => ({ path: new URL(entry.name).pathname, kB: Number((entry.encodedBodySize / 1000).toFixed(2)) })),
    };
  })()`);

/**
 * One visit: sign-in until usable, settled, then unlock to Home. Cold visits
 * disable the cache; a warm visit first primes it with a full visit.
 */
const shippingTransfer = async (client, { throttle, warm = false } = {}) => {
  const tab = await openTab(client, { cacheDisabled: !warm });
  if (throttle) {
    await tab.send('Network.emulateNetworkConditions', throttle.network);
    await tab.send('Emulation.setCPUThrottlingRate', { rate: throttle.cpu });
  }
  if (warm) {
    await tab.send('Page.navigate', { url: `${origin}/signin` });
    await signInAndUnlock(tab);
    await tab.settledTransfer();
    tab.resetTransfer();
  }
  await tab.send('Page.navigate', { url: `${origin}/signin` });
  await tab.until(`!!${signInButton}`, 'Sign-in page', 600);
  const usable = await usableSnapshot(tab);
  const signIn = await tab.settledTransfer();
  const unlockToHomeMs = await signInAndUnlock(tab);
  const home = await tab.settledTransfer();
  const pick = ({ responses, networkResponses, kB, bodyKB }) => ({
    responses,
    networkResponses,
    kB,
    bodyKB,
  });
  const result = {
    usableAtMs: usable.atMs,
    unlockToHomeMs: Number(unlockToHomeMs.toFixed(1)),
    signInUsable: pick(usable),
    signInUsableFiles: usable.files,
    signIn: pick(signIn),
    home: pick(home),
    homeFiles: home.files,
    errors: tab.errors,
  };
  await tab.close();
  return result;
};

const searchQueries = [
  // Owned record 0 plus received sources 1–20.
  { query: 'joint snapshot', note: 'owned and received matches' },
  // Every received source; the list is capped at 50.
  { query: 'audit received policy', note: '4,999 received matches, 50 shown' },
  { query: 'revocation beacon', note: 'a single received match' },
];

/** Heavy pages: each is ready when its own heading and a row of its content render. */
const pages = [
  {
    path: '/people/shared-with-me',
    heading: 'Shared with me',
    content: 'Audit received policy',
    note: '4,999 received records',
  },
  {
    path: '/people/shared-by-me',
    heading: 'Shared by me',
    content: 'Casey',
    note: '250 outgoing shares',
  },
  { path: '/people', heading: 'People', content: 'Audit contact', note: '1,000 contacts' },
  {
    path: '/reminders',
    heading: 'Reminders',
    content: ' document ',
    note: '2,000 reminders, 3,370 history entries',
  },
  {
    path: '/documents',
    heading: 'Documents',
    content: ' document ',
    note: 'Owned documents, 120 with files',
  },
  {
    path: '/overview',
    from: '/documents',
    heading: 'Life Overview',
    content: ' document ',
    note: 'Home: maintenance view, pins and recents over the full workspace',
  },
  {
    path: '/people/share',
    heading: 'Share information',
    note: 'Share composer: 1,001 contacts and 5,000 selectable records',
    ready: `location.pathname === '/people/share' &&
      !!__bench.byText('main h1', 'Share information') &&
      (document.querySelector('main select')?.options.length ?? 0) > 1`,
  },
].map(({ heading, content, ready, ...page }) => ({
  ...page,
  // The page's own heading, plus a row of its content below that heading.
  ready:
    ready ??
    `location.pathname === ${JSON.stringify(page.path)} &&
    !!__bench.byText('main h1', ${JSON.stringify(heading)}) &&
    [...document.querySelectorAll('main li, main tr, main a')].some((row) =>
      !row.closest('nav') && row.textContent.includes(${JSON.stringify(content)}))`,
}));

/** A real mouse click at the centre of the element the expression returns. */
const realClick = async (tab, element) => {
  const box = await tab.evaluate(`(() => {
    const target = ${element};
    target.scrollIntoView({ block: 'center' });
    const { x, y, width, height } = target.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  })()`);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
    await tab.send('Input.dispatchMouseEvent', { type, ...box, button: 'left', clickCount: 1 });
};

/**
 * Signs Alex out from the account menu and Casey in and unlocked, timing the
 * whole scripted switch, then checks nothing of Alex's remains on screen.
 */
const switchAccount = async (tab) => {
  const start = await tab.evaluate('performance.now()');
  await realClick(tab, `__bench.accountMenu()`);
  await tab.until(`!!__bench.byText('[role=menuitem]', 'Sign out')`, 'Account menu');
  await realClick(tab, `__bench.byText('[role=menuitem]', 'Sign out')`);
  await tab.until(`!!${signInButton}`, 'Sign-in page');
  await tab.evaluate(`${signInButton}.click()`);
  await tab.until(`!!__bench.byText('[role=dialog] button', 'Casey Rivera')`, 'Passkey prompt');
  await tab.evaluate(`__bench.byText('[role=dialog] button', 'Casey Rivera').click()`);
  await tab.until(`!!document.querySelector('input[type=password]')`, 'Unlock page');
  await tab.evaluate(
    `__bench.setValue(document.querySelector('input[type=password]'), 'sample casey river lantern')`,
  );
  await tab.evaluate(`__bench.byText('button[type=submit]', 'Unlock').click()`);
  await tab.until(
    `!!__bench.byText('h1', 'Life Overview') && /casey rivera/i.test((__bench.accountMenu()?.textContent ?? '') + (__bench.accountMenu()?.getAttribute('aria-label') ?? ''))`,
    'Casey’s Home',
  );
  const end = await tab.evaluate('performance.now()');
  await sleep(500);
  return {
    scriptedMs: Number((end - start).toFixed(1)),
    note: 'Sign-out, passkey choice and unlock, scripted without typing delays.',
    previousAccountVisible: await tab.evaluate(
      `document.body.innerText.includes('Alex Morgan') || / login \\d/.test(document.body.innerText)`,
    ),
  };
};

/** Opens the stress build, waits for the seed and unlocks. */
const openSeeded = async (client) => {
  const tab = await openTab(client);
  const loadStart = Date.now();
  await tab.send('Page.navigate', { url: `${origin}/signin` });
  await tab
    .until(`!!document.documentElement.dataset.step3hAudit`, 'Audit seed', 900)
    .catch((error) => {
      throw new Error(`${error.message}; page errors: ${tab.errors.join(' | ') || 'none'}`);
    });
  await tab.until(`!!${signInButton}`, 'Sign-in page');
  const seededSignInMs = Date.now() - loadStart;
  const fixture = JSON.parse(await tab.evaluate(`document.documentElement.dataset.step3hAudit`));
  const unlockToHome = await signInAndUnlock(tab);
  await sleep(500);
  return { tab, seededSignInMs, fixture, unlockToHome };
};

const stressTrials = async (client) => {
  const { tab, seededSignInMs, fixture, unlockToHome } = await openSeeded(client);

  // Unlock to rendered Home, repeated: lock from the account menu, then unlock.
  const unlocks = [];
  for (let run = 0; run < 10; run += 1) {
    await realClick(tab, '__bench.accountMenu()');
    await tab.until(`!!__bench.byText('[role=menuitem]', 'Lock')`, 'Account menu');
    await realClick(tab, `__bench.byText('[role=menuitem]', 'Lock')`);
    await tab.until(`!!document.querySelector('input[type=password]')`, 'Unlock page');
    await tab.evaluate(
      `__bench.setValue(document.querySelector('input[type=password]'), 'sample correct horse battery')`,
    );
    unlocks.push(
      await tab.evaluate(`__bench.measure(
        () => __bench.byText('button[type=submit]', 'Unlock').click(),
        () => !!__bench.byText('h1', 'Life Overview') && !!__bench.byText('h2', 'Upcoming'),
        60000)`),
    );
    await sleep(300);
  }

  // Unified search.
  await tab.evaluate(
    `dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`,
  );
  await tab.until(`!!document.querySelector('[role=dialog] input[role=combobox]')`, 'Search');
  const status = `document.querySelector('[role=dialog] [role=status]').textContent`;
  const input = `document.querySelector('[role=dialog] input[role=combobox]')`;
  const searchRuns = async ({ warmUp, measured }) => {
    const results = [];
    for (const { query, note } of searchQueries) {
      const times = await tab.evaluate(`(async () => {
        const times = [];
        for (let run = 0; run < ${warmUp + measured}; run += 1) {
          __bench.setValue(${input}, '');
          await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
          const time = await __bench.measure(
            () => __bench.setValue(${input}, ${JSON.stringify(query)}),
            () => ${status} !== '');
          if (run >= ${warmUp}) times.push(time);
        }
        return times;
      })()`);
      results.push({
        query,
        note,
        status: await tab.evaluate(status),
        shown: await tab.evaluate(
          `document.querySelectorAll('[role=dialog] [role=option]').length`,
        ),
        ...summarize(times),
      });
    }
    return results;
  };
  const search = await searchRuns({ warmUp: 8, measured: 50 });

  // The same queries under 4× CPU slowdown: a proxy for the mobile objective, not a device.
  await tab.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const searchCpu4 = await searchRuns({ warmUp: 4, measured: 30 });
  await tab.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  // Revocation reaching an open result list. The search still shows the beacon.
  const revocationMs = await tab.evaluate(`__bench.measure(
    () => dispatchEvent(new Event('nithly:step3h-revoke-fixture')),
    () => /^No (results|items found)$/.test(${status}))`);
  await tab.evaluate(
    `document.querySelector('[role=dialog]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
  );
  await tab.until(`!document.querySelector('[role=dialog]')`, 'Search to close');

  // Heavy pages, opened from Home by in-app navigation. First open includes lazy chunks.
  const pageTimes = [];
  for (const { path, ready, note, from = '/overview' } of pages) {
    const times = [];
    try {
      // One first open, then ten repeats: enough for a median, not for tail latency.
      for (let runIndex = 0; runIndex < 11; runIndex += 1) {
        await tab.evaluate(`__bench.navigate(${JSON.stringify(from)})`);
        await tab.until(
          `location.pathname === ${JSON.stringify(from)} && !!document.querySelector('main h1')`,
          'Starting page',
        );
        await sleep(150);
        times.push(
          await tab.evaluate(
            `__bench.measure(() => __bench.navigate(${JSON.stringify(path)}), () => ${ready}, 30000)`,
          ),
        );
      }
      pageTimes.push({
        path,
        note,
        firstOpen: Number(times[0].toFixed(1)),
        repeat: summarize(times.slice(1)),
      });
    } catch (error) {
      pageTimes.push({
        path,
        note,
        error: error.message,
        screen: await tab.evaluate(
          `location.pathname + ' :: ' + (document.querySelector('main')?.innerText ?? document.body.innerText).slice(0, 600)`,
        ),
      });
    }
  }

  const accountSwitch = await switchAccount(tab).catch((error) => ({ error: error.message }));

  const result = {
    accountSwitch,
    fixture,
    seededSignInMs,
    unlockToHome: Number(unlockToHome.toFixed(1)),
    unlockToHomeRepeated: summarize(unlocks),
    search,
    searchCpu4,
    revocationMs: Number(revocationMs.toFixed(1)),
    pages: pageTimes,
    errors: tab.errors,
  };
  await tab.close();
  return result;
};

/**
 * CPU profile of opening one heavy page from Home (three opens). Reports self
 * and inclusive time per function, for attribution, not as a timing result.
 */
const profilePage = async (client, path) => {
  const page = pages.find((candidate) => candidate.path === path);
  if (!page) throw new Error(`No heavy page at ${path}`);
  const { tab } = await openSeeded(client);
  await tab.send('Profiler.enable');
  await tab.send('Profiler.setSamplingInterval', { interval: 100 });
  const self = new Map();
  const inclusive = new Map();
  const opens = [];
  for (let run = 0; run < 3; run += 1) {
    await tab.evaluate(`__bench.navigate('/overview')`);
    await tab.until(`!!__bench.byText('h1', 'Life Overview')`, 'Home');
    await sleep(300);
    await tab.send('Profiler.start');
    opens.push(
      await tab.evaluate(
        `__bench.measure(() => __bench.navigate(${JSON.stringify(path)}), () => ${page.ready}, 30000)`,
      ),
    );
    const { profile: cpu } = await tab.send('Profiler.stop');
    const nodes = new Map(cpu.nodes.map((node) => [node.id, node]));
    const parents = new Map();
    for (const node of cpu.nodes)
      for (const child of node.children ?? []) parents.set(child, node.id);
    const keyOf = ({ callFrame: { functionName, url, lineNumber } }) =>
      `${functionName || '(anonymous)'} ${url.split('/').pop()}:${lineNumber + 1}`;
    cpu.samples.forEach((id, index) => {
      const delta = (cpu.timeDeltas[index] ?? 0) / 1000 / 3;
      const key = keyOf(nodes.get(id));
      self.set(key, (self.get(key) ?? 0) + delta);
      const seen = new Set();
      for (let current = id; current !== undefined; current = parents.get(current)) {
        const ancestor = keyOf(nodes.get(current));
        if (seen.has(ancestor)) continue;
        seen.add(ancestor);
        inclusive.set(ancestor, (inclusive.get(ancestor) ?? 0) + delta);
      }
    });
  }
  const top = (map) =>
    [...map]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
      .map(([name, ms]) => `${ms.toFixed(1).padStart(7)} ms  ${name}`);
  const dom = await tab.evaluate(`({
    mainElements: document.querySelectorAll('main *').length,
    listItems: document.querySelectorAll('main li').length,
    buttons: document.querySelectorAll('main button').length,
  })`);
  await tab.close();
  return {
    path,
    dom,
    note: 'Unminified build, averaged over three opens; for attribution only.',
    opens: opens.map((ms) => Number(ms.toFixed(1))),
    self: top(self),
    inclusive: top(inclusive),
  };
};

const profileTarget = process.argv.includes('--profile')
  ? process.argv[process.argv.indexOf('--profile') + 1]
  : undefined;
const profile = mkdtempSync(join(tmpdir(), 'nithly-step3h-chrome-'));
const folders = [];
let server;
let chrome;
let client;
try {
  if (profileTarget) {
    process.env.STEP3H_READABLE = '1';
    log(`Profiling ${profileTarget} in a readable stress build…`);
    const stress = await buildStress();
    folders.push(stress);
    const started = await startChrome(profile);
    ({ chrome, client } = started);
    server = await serve(stress);
    console.log(JSON.stringify(await profilePage(client, profileTarget), null, 2));
    process.exitCode = 0;
  } else {
    log('Building the shipping app and the stress build…');
    const [shipping, stress] = await Promise.all([buildShipping(), buildStress()]);
    folders.push(shipping, stress);
    const started = await startChrome(profile);
    ({ chrome, client } = started);

    log('Measuring shipping transfer…');
    server = await serve(shipping);
    const transfer = [];
    for (let index = 0; index < 3; index += 1) transfer.push(await shippingTransfer(client));
    const warm = [];
    for (let index = 0; index < 3; index += 1)
      warm.push(await shippingTransfer(client, { warm: true }));
    log('Measuring under the constrained profile…');
    const throttled = { profile: constrained.label, cold: [], warm: [] };
    for (let index = 0; index < 3; index += 1) {
      throttled.cold.push(await shippingTransfer(client, { throttle: constrained }));
      throttled.warm.push(await shippingTransfer(client, { throttle: constrained, warm: true }));
    }
    await new Promise((resolve) => server.close(resolve));

    log('Measuring the stress build…');
    server = await serve(stress);
    const stressResult = await stressTrials(client);

    console.log(
      JSON.stringify(
        {
          browser: started.version.Browser,
          viewport: '1440x900',
          transfer,
          warm,
          throttled,
          stress: stressResult,
        },
        null,
        2,
      ),
    );
  }
} finally {
  await client?.send('Browser.close').catch(() => undefined);
  client?.close();
  chrome?.kill();
  server?.closeAllConnections?.();
  server?.close();
  await sleep(500);
  for (const folder of [profile, ...folders]) {
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (error) {
      log(`Could not remove ${folder}: ${error.code}`);
    }
  }
}
