/**
 * mptl fork (Q8, option A): the DOM half of the readable-text switch (see
 * uiFont.ts). Sets `<html data-ui-font>`, which index.css reads.
 */
import { saveUiFontMode, setUiFontMode, type UiFontMode } from './uiFont.js';

/** Switch the page's text font now and remember the choice. */
export function applyUiFontMode(mode: UiFontMode): void {
  setUiFontMode(mode);
  document.documentElement.dataset.uiFont = mode;
  saveUiFontMode(mode);
}
