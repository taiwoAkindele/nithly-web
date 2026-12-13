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

Timings vary by machine. Compare runs on the same machine, and treat them as a
guide, not a guarantee.
