import '@fontsource-variable/inter';
import '@/styles/globals.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/App';
import { applyTheme, readStoredTheme } from '@/lib/theme';
import { assertWebCryptoAvailable } from '@/crypto';

// Apply the saved theme before the first render (dark is the CSS default).
applyTheme(readStoredTheme());

// Fail closed: the vault needs a secure context with Web Crypto.
assertWebCryptoAvailable();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
