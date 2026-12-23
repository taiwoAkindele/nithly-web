import { z } from 'zod';

// Zod probes for `new Function` to compile faster parsers. The dashboard's Content Security
// Policy forbids eval, and browsers report the probe as a violation even though Zod catches it,
// so parsers stay interpreted. Imported first by main.tsx, before any schema is used.
z.config({ jitless: true });
