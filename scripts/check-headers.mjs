// Checks that a served dashboard sends the header policy in deploy/security-headers.json: on the
// page, on a hashed asset, and with the right Cache-Control on each. It also checks the page's own
// connect policy, the <meta> the build puts first in index.html: the dashboard may connect to its
// own origin and one API, VITE_API_ORIGIN, which it prints. Give that origin as well to require it.
// It only reads.
//   node scripts/check-headers.mjs http://localhost:4173                          (vite preview)
//   node scripts/check-headers.mjs https://app.example.com https://api.example.com (deployed)
import { readFile } from 'node:fs/promises';

const [base, expectedApi] = process.argv.slice(2);
if (!base) {
  console.error('Usage: node scripts/check-headers.mjs <dashboard origin> [API origin]');
  process.exit(2);
}
const policy = JSON.parse(
  await readFile(new URL('../deploy/security-headers.json', import.meta.url), 'utf8'),
);

const get = async (path) => {
  const response = await fetch(new URL(path, base), { redirect: 'manual' });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response;
};

const page = await get('/organizations');
const html = await page.text();
const script = /<script[^>]+src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
if (!script) throw new Error('The page loads no hashed script from /assets/.');
const asset = await get(script);

const problems = [];

// The first element in <head> must be the connect policy, before anything that could fetch.
const [, first = ''] = /<head>\s*(<[^>]+>)/i.exec(html) ?? [];
const [, content = ''] =
  /^<meta http-equiv="Content-Security-Policy" content="([^"]*)"\s*\/?>$/i.exec(first) ?? [];
const metaPolicy = content.replaceAll('&#39;', "'").replaceAll('&quot;', '"');
const [, api] = /^connect-src 'self' (https?:\/\/[^\s;'"]+)$/.exec(metaPolicy) ?? [];
if (!api) problems.push(`page: the first element in <head> is not the connect policy: ${first}`);
if (api && expectedApi && api !== expectedApi) {
  problems.push(`page: connects to ${api}, expected ${expectedApi}`);
}

// Deployed hosts allow HTTPS connections only; `vite preview` adds a local HTTP API (the tests').
const csp = policy.headers['Content-Security-Policy'];
const servedCsp = api?.startsWith('http:') ? csp.replace(/(connect-src [^;]*)/, `$1 ${api}`) : csp;
for (const [label, response, cache] of [
  ['page', page, policy.cache.default],
  ['asset', asset, policy.cache.immutable],
]) {
  const expected = {
    ...policy.headers,
    'Content-Security-Policy': servedCsp,
    'Cache-Control': cache,
  };
  for (const [name, value] of Object.entries(expected)) {
    const actual = response.headers.get(name);
    if (actual !== value) problems.push(`${label} ${name}: expected ${value}, got ${actual}`);
  }
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${base} sends the header policy on pages and assets, and connects only to ${api}.`);
