# Benchmarks

Chrome timings for the two heaviest computations in the app, using the Step 3D
protocol: 8 warm-up runs, then 50 measured runs, reporting median, p95 and max
in milliseconds.

| Benchmark     | What it times                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------- |
| Search        | `searchRecords` over 5,000 records, 50-result cap, 15 queries                                      |
| Maintenance   | `maintenanceView` over the same records and 2,000 reminders                                        |
| Entitlements  | 10,000 account-specific allowance resolutions per run                                              |
| Storage quota | 10,000 quota snapshots and upload admission decisions per run                                      |
| Reservations  | Four concurrent requests with two transfer slots and a byte cap; includes simulated browser timers |

The dataset is deterministic and synthetic: [src/bench/dataset.ts](../src/bench/dataset.ts).
The app never imports it.

## Run

```sh
node bench/run.mjs
```

It starts the Vite dev server, opens headless Chrome over the DevTools protocol
and prints JSON. It needs Chrome installed and no extra packages.

| Variable           | Default                                   |
| ------------------ | ----------------------------------------- |
| `CHROME_PATH`      | The usual Chrome location for this system |
| `BENCH_PORT`       | `5199` (Vite)                             |
| `BENCH_DEBUG_PORT` | `9339` (Chrome DevTools)                  |

## Step 3H transfer and stress trials

```sh
node bench/step-3h-run.mjs
```

This runner builds the shipping app and a separate stress build
([build-step-3h.mjs](build-step-3h.mjs)) into temporary folders and serves each
from a gzip loopback server. Headless Chrome, with the cache disabled at 1,440 × 900,
signs in with the simulated passkey and unlocks through the real UI. It prints JSON.

- **Shipping build:** compressed transfer and response counts when the sign-in
  button first renders, once sign-in settles, and through unlocked Home, with
  per-file attribution. Three cold runs (cache disabled) and three warm runs
  (cache enabled, repeat visit).
- **Constrained profile:** the same cold and warm runs under 150 ms round trip,
  1.6 Mbps down, 750 kbps up and 4× CPU slowdown (DevTools network and CPU
  emulation, not a physical device).
- **Stress build:** seeds 5,000 owned and 5,000 received records, 2,000
  reminders, 1,000 contacts, 250 outgoing shares and 120 files through normal
  domain operations ([step-3h-seed.ts](step-3h-seed.ts)). It then times unlock
  to Home (10 lock-and-unlock trials), unified search (8 warm-up and 50 measured
  runs per query, at full speed and under 4× CPU slowdown), revocation reaching
  an open result, the first and ten repeat opens of each heavy page, and
  switching to another account.

The stress build differs from production in three ways, all applied as source
transforms to a temporary copy at build time: the seed runs before the app
renders, the synthetic upload delay is zero, and the demo's 200-item sharing
safeguard is raised to 2,000 so the seed fits. Nothing in `src` imports the seed
or reads a flag for it, so the shipping build cannot reach it. Defaults:
`BENCH_PORT` `5299` and `BENCH_DEBUG_PORT` `9349`.

Shared building, serving and browser helpers live in
[step-3h-lib.mjs](step-3h-lib.mjs).

### Profiling one page

```sh
MSYS_NO_PATHCONV=1 node bench/step-3h-run.mjs --profile /reminders
```

Builds an unminified stress build, opens the page three times under the
sampling profiler and prints the heaviest functions by self and inclusive time
with DOM counts. `MSYS_NO_PATHCONV` stops Git Bash rewriting the path.

### Accessibility and other browsers

```sh
PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node bench/step-3h-browsers.mjs
```

Runs the same sign-in, search and page journey in Chrome and Edge (DevTools
protocol), Firefox (WebDriver BiDi) and, when `PLAYWRIGHT_CORE` points at an
existing playwright-core install with WebKit downloaded, WebKit. Nithly does not
depend on playwright-core. Browsers that are not installed are reported as
unavailable. In Chrome it also runs Axe at 320, 390, 768, 1,024 and 1,440 px in
both themes, hover and focus contrast on Home rows, keyboard order, dialog focus
containment and return, and 200% text size. These are automated checks, not
proof of WCAG conformance, and emulated widths are not physical devices.

Timings vary by machine. Compare runs on the same machine, and treat them as a
guide, not a guarantee.
