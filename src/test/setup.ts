import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { resetAccounts } from './accounts';

// Pages load lazily. Under a busy machine a route chunk can take longer than the
// 1 second default to import, so `findBy` queries wait up to 3 seconds. A query
// still returns as soon as its element appears; this adds no fixed delay.
configure({ asyncUtilTimeout: 3000 });

beforeEach(() => {
  resetAccounts();
});

afterEach(() => {
  cleanup();
});
