// The app's words in six languages (no Greek, by choice). The page's own <html lang> picks the language (each search page is
// written in one language); the plain app follows the browser's language.
import enBase from './en.js';
import { withParts } from './merge.js';

// English is always here (it is also the fallback for any missing word); the other languages are loaded only when used,
// so a visitor downloads one language and not all six
const en = withParts(enBase, import.meta.glob('./parts/*.en.js', { eager: true }));
export const LANGS = { en: 'English', es: 'Español', de: 'Deutsch', fr: 'Français', pt: 'Português', it: 'Italiano' };
const LOAD = {
  es: () => import('./words-es.js'), de: () => import('./words-de.js'), fr: () => import('./words-fr.js'),
  pt: () => import('./words-pt.js'), it: () => import('./words-it.js'),
};
const loaded = { en };
let current = en;

// fetch a language's words (once); resolves to the code that can be used ('en' if it could not be loaded)
export async function loadLang(code) {
  if (loaded[code]) return code;
  if (!LOAD[code]) return 'en';
  try { loaded[code] = (await LOAD[code]()).default; return code; } catch { return 'en'; }
}
export function setLang(code) { current = loaded[code] || en; return loaded[code] ? code : 'en'; }
export function pickLang() {
  const page = document.documentElement.lang?.slice(0, 2);
  if (page && LANGS[page] && document.documentElement.hasAttribute('data-fixed-lang')) return page; // a search page in one language
  try { const saved = localStorage.getItem('pw-lang'); if (LANGS[saved]) return saved; } catch { /* storage may be blocked */ }
  for (const l of navigator.languages || [navigator.language]) { const c = String(l).slice(0, 2).toLowerCase(); if (LANGS[c]) return c; }
  return 'en';
}
export function t(key, vars = {}) {
  const s = current[key] ?? en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}
// fill elements marked data-t="key" (text) and data-t-title / data-t-aria (attributes)
export function translatePage(root = document) {
  root.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.dataset.t); });
  root.querySelectorAll('[data-t-title]').forEach((e) => { e.title = t(e.dataset.tTitle); });
  root.querySelectorAll('[data-t-aria]').forEach((e) => { e.setAttribute('aria-label', t(e.dataset.tAria)); });
  root.querySelectorAll('[data-t-placeholder]').forEach((e) => { e.placeholder = t(e.dataset.tPlaceholder); });
}
