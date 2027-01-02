import '@/lib/zod-config';
import '@fontsource-variable/inter';
import '@/styles/globals.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/App';
import { applyTheme, readStoredTheme } from '@/lib/theme';

// public/assets/theme.v1.js has done this before the first paint; here it covers a page whose
// script was blocked or failed to load.
applyTheme(readStoredTheme());

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
