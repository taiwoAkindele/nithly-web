import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// Pages load lazily. Under a busy machine a route chunk can take longer than the
// 1 second default to import, so `findBy` queries wait up to 3 seconds. A query
// still returns as soon as its element appears; this adds no fixed delay.
configure({ asyncUtilTimeout: 3000 });

afterEach(() => {
  cleanup();
});

// jsdom lacks the pointer-capture and scrolling methods Radix Select calls while it opens.
// Node-environment tests (no DOM) skip this.
if (typeof Element !== 'undefined') {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
  // Radix Checkbox measures itself; jsdom has no layout, so nothing would be observed anyway.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
