// Asking for a coffee on Ko-fi, kindly, at the moment Pubwork has just helped:
// 1. askBeforeDownload: when a file is ready, the "Your PDF is ready" window: Download first, then a short personal
//    note from the maker with a coffee button. Download and "Already supported" give the file; the coffee button only
//    opens Ko-fi (the window stays, with Download); ✕, Esc and a click outside just close the window without saving.
// 2. the "Welcome back" card on the start page: only for people who have already made 3 or more files with Pubwork,
//    at most once a week, and never while someone is working on a document.
// Neither shows when the site has no Ko-fi page, inside a claude.ai artifact, or for automated test runs; and for
// a day after someone clicked the coffee button or "Maybe later", and 3 months after "Already supported Pubwork?".
import { t } from './i18n/index.js';
import { track } from './track.js';

const KOFI = document.querySelector('meta[name="pubwork-kofi"]')?.content?.trim() || '';
const MAKER = document.querySelector('meta[name="pubwork-maker"]')?.content?.trim() || '';
const URL_KOFI = KOFI ? `https://ko-fi.com/${encodeURIComponent(KOFI)}` : '';
const OFF = !KOFI || !!window.claude?.use || navigator.webdriver && !/[?&]tips\b/.test(location.search);
const DAY = 864e5;
const SUPPORTED_FOR = 90 * DAY; // "Already supported Pubwork?"
const CLICKED_FOR = 1 * DAY; // clicked the coffee button (a click isn't a coffee: only "Already supported" hides it for long)
const LATER_FOR = 1 * DAY; // "Maybe later" on the start-page card
const BACK_FROM = 3; // files made before the card says "Welcome back"
const MILESTONES = new Set([5, 10, 25, 50, 100, 250, 500, 1000]);

const get = (k) => { try { return Number(localStorage.getItem(k)) || 0; } catch { return 0; } };
const set = (k, v) => { try { localStorage.setItem(k, String(v)); } catch { /* fine without */ } };
const quiet = () => Date.now() - get('pw-tip-already') < SUPPORTED_FOR || Date.now() - get('pw-tip-clicked') < CLICKED_FOR;
const el = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const CUP = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 8h1a4 4 0 0 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/><path d="M7 2v2M11 2v2M15 2v2"/></svg>';
const openKofi = (where) => { set('pw-tip-clicked', Date.now()); track('tip-coffee', { where }); window.open(URL_KOFI, '_blank', 'noopener'); };

// the maker's note: photo, "Hi, I'm …", why Pubwork is free, how many files this person has made, the coffee button
const note = (n, tag = 'h3') => `<div class="tipme">
    <div class="tiphead"><img src="/maker.png" alt="" width="64" height="64"><${tag} class="tiphi">${esc(MAKER ? t('tip.hi', { name: MAKER }) : t('tip.cardTitle'))}</${tag}></div>
    <p class="tipstory">${esc(t('tip.story'))}</p>
    ${n >= 2 ? `<p class="tipmade">${esc(t('tip.made', { n }))}</p>` : ''}
    <p class="tipask">${esc(t('tip.ask'))}</p>
    <button class="btn tipcoffee" type="button">${CUP}<span>${esc(t('tip.coffee'))}</span></button>
  </div>`;

// -> resolves once the person has chosen; give(file) is then called while the click is still "fresh",
// so the browser lets the download start
export function askBeforeDownload({ format, give }) {
  const n = get('pw-made') + 1; set('pw-made', n); // files made with Pubwork in this browser
  if (OFF || quiet()) return give();
  track('tip-shown', { where: 'save', n: n > 25 ? '25+' : n > 5 ? '6-25' : String(n) });
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const box = el(`<div class="tipwrap" role="presentation"><div class="tipbox" role="dialog" aria-modal="true" aria-labelledby="tipTitle">
      <button class="tipx" type="button" aria-label="${esc(t('tip.close'))}">✕</button>
      <div class="tipok" aria-hidden="true">✓</div>
      <h2 id="tipTitle">${esc(t('tip.ready', { format }))}</h2>
      ${MILESTONES.has(n) ? `<p class="tipmile">${esc(t('tip.milestone', { n }))}</p>` : ''}
      <button class="btn tipgo" type="button"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M6 11l6 6 6-6M4 21h16"/></svg>${esc(t('tip.download', { format }))}</button>
      ${note(n)}
      <button class="tiplink" type="button">${esc(t('tip.already'))}</button>
    </div></div>`);
    let done = false;
    const finish = async (how) => {
      if (done) return; done = true;
      if (how === 'already') { set('pw-tip-already', Date.now()); track('tip-already'); }
      // ✕, Esc and a click outside only close the window: nothing is saved (and the file isn't counted)
      const result = how === 'close' ? (set('pw-made', n - 1), track('tip-closed'), 'closed') : give(); // give() first, while the click still counts
      box.remove(); document.removeEventListener('keydown', onKey, true);
      try { prev?.focus?.({ preventScroll: true }); } catch { /* gone */ }
      resolve(await result);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish('close'); }
      else if (e.key === 'Tab') { // keep the keyboard inside the window
        const f = [...box.querySelectorAll('button')], i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    };
    box.querySelector('.tipgo').onclick = () => finish('download');
    box.querySelector('.tipcoffee').onclick = (e) => { // only Ko-fi: the file isn't saved, the window stays for Download
      openKofi('save');
      const b = e.currentTarget; b.classList.add('tipthanks'); b.querySelector('span').textContent = t('tip.thanks');
      box.querySelector('.tipgo').focus({ preventScroll: true });
    };
    box.querySelector('.tipx').onclick = () => finish('close');
    box.querySelector('.tiplink').onclick = () => finish('already');
    box.addEventListener('click', (e) => { if (e.target === box) finish('close'); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(box);
    box.querySelector('.tipgo').focus({ preventScroll: true });
  });
}

// the card on the start page: the maker's note for everyone, "Welcome back" for people who have made a few files.
// "Maybe later" hides it for a day.
export function setupFloating({ busyWithDocument }) {
  if (OFF || quiet() || Date.now() - get('pw-tip-later') < LATER_FOR) return;
  const n = get('pw-made'), back = n >= BACK_FROM;
  const words = () => back
    ? { title: t('tip.back'), made: t('tip.made', { n }), text: t('tip.backText') }
    : { title: MAKER ? t('tip.hi', { name: MAKER }) : t('tip.cardTitle'), made: '', text: `${t('tip.story')} ${t('tip.ask')}` };
  const w = words();
  const card = el(`<div class="tipcard" id="tipCard" hidden role="dialog" aria-labelledby="tipCardTitle">
      <div class="tiphead"><img src="/maker.png" alt="" width="64" height="64"><h2 id="tipCardTitle">${esc(w.title)}</h2></div>
      <p class="tipmade"${w.made ? '' : ' hidden'}>${esc(w.made)}</p>
      <p class="tipstory">${esc(w.text)}</p>
      <a class="btn tipcoffee" href="${URL_KOFI}" target="_blank" rel="noopener">${CUP}<span>${esc(t('tip.coffee'))}</span></a>
      <button class="btn tiplater" type="button">${esc(t('tip.later'))}</button>
      <button class="tiplink" type="button">${esc(t('tip.already'))}</button>
    </div>`);
  const close = () => { card.remove(); watch.disconnect(); };
  card.querySelector('.tiplater').onclick = () => { set('pw-tip-later', Date.now()); close(); };
  card.querySelector('.tiplink').onclick = () => { set('pw-tip-already', Date.now()); track('tip-already', { where: 'card' }); close(); };
  card.querySelector('a').onclick = () => { set('pw-tip-clicked', Date.now()); track('tip-coffee', { where: 'card' }); close(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && card.isConnected && !card.hidden && !document.querySelector('.tipwrap')) close(); });
  // a document was opened: the card has done its job on the start page
  const watch = new MutationObserver(() => { if (busyWithDocument() && card.isConnected) close(); });
  watch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  document.body.appendChild(card);
  setTimeout(() => { if (card.isConnected && !busyWithDocument()) { card.hidden = false; track('tip-shown', { where: back ? 'open-back' : 'open' }); } }, 1200);
  return { refresh: () => { // after the language changes
    const w = words();
    card.querySelector('h2').textContent = w.title;
    card.querySelector('.tipmade').textContent = w.made;
    card.querySelector('.tipstory').textContent = w.text;
    card.querySelector('a span').textContent = t('tip.coffee');
    card.querySelector('.tiplater').textContent = t('tip.later');
    card.querySelector('.tiplink').textContent = t('tip.already');
  } };
}
