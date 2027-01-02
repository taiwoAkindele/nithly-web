/*
 * Applies a saved dark theme before the page is first painted, so it never flashes light. It is a
 * file of its own because the Content Security Policy allows no inline script, and it loads before
 * the styles, which wait for it. src/lib/theme.ts does the same when the theme is switched;
 * src/lib/theme.test.ts keeps the two together.
 *
 * Hosts cache /assets/ for a year, so a change needs a new file name (theme.v2.js).
 */
(function () {
  var theme;
  try {
    theme = window.localStorage.getItem('nithly.theme');
  } catch {
    // Storage can be unavailable (private mode, disabled): light is the default.
  }
  if (theme !== 'dark') return;
  document.documentElement.setAttribute('data-theme', 'dark');
  document.querySelector('meta[name="color-scheme"]').setAttribute('content', 'dark');
  document.querySelector('meta[name="theme-color"]').setAttribute('content', '#111427');
})();
