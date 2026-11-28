import './index.css';
// Bundled by Vite into the SPA's own CSS — the standalone server must serve
// every asset itself (no CDN).
import '@xterm/xterm/css/xterm.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App.tsx';
import { readOfficeStyle, setOfficeStyle } from './officeStyle.js';
import { isBrowserRuntime } from './runtime';
import { readUiFontMode } from './uiFont.js';
import { applyUiFontMode } from './uiFontDom.js';

async function main() {
  // mptl fork (Q8 A): pick the text font before the first paint, so the page
  // never flashes the other one.
  applyUiFontMode(readUiFontMode());
  // mptl fork (Q11): the office drawing style this browser chose (pixel default).
  setOfficeStyle(readOfficeStyle());
  // browserMock is for Vite dev mode only (UI prototyping without a server).
  // In standalone server mode, assets are loaded server-side and sent over WebSocket.
  if (isBrowserRuntime && import.meta.env.DEV) {
    const { initBrowserMock } = await import('./browserMock.js');
    await initBrowserMock();
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

main().catch(console.error);
