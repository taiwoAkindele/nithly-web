// Checks that a served dashboard sends the header policy in deploy/security-headers.json: on the
// page, on a hashed asset, and with the right Cache-Control on each. It only reads.
//   node scripts/check-headers.mjs http://localhost:4173      (a `vite preview` of the build)
//   node scripts/check-headers.mjs https://app.example.com    (a deployed dashboard)
import { readFile } from 'node:fs/promises';

const base = process.argv[2];
if (!base) {
  console.error('Usage: node scripts/check-headers.mjs <dashboard origin>');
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
const script = /<script[^>]+src="(\/assets\/[^"]+\.js)"/.exec(await page.text())?.[1];
if (!script) throw new Error('The page loads no hashed script from /assets/.');
const asset = await get(script);

const problems = [];
for (const [label, response, cache] of [
  ['page', page, policy.cache.default],
  ['asset', asset, policy.cache.immutable],
]) {
  const expected = { ...policy.headers, 'Cache-Control': cache };
  for (const [name, value] of Object.entries(expected)) {
    const actual = response.headers.get(name);
    if (actual !== value) problems.push(`${label} ${name}: expected ${value}, got ${actual}`);
  }
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${base} sends the header policy on pages and assets.`);
