// The library: choose a folder full of Publisher files and Pubwork reads every one of them once, keeping the
// words of each page and a small picture of the first page in this browser (store.js). Then the whole folder can
// be looked through as pictures and searched word by word, and any file opens at the page where the words are.
// Nothing is uploaded: the files are read on this computer and what is kept stays in this browser.
import { t } from '../i18n/index.js';
import { track } from '../track.js';
import { loadEmbeddedFonts } from '../fonts.js';
import { drawOffscreen } from '../batch/offscreen.js';
import { stagePages } from '../export/stage.js';
import { pageCanvas } from '../export/images.js';
import { openDialog } from '../editor/dialog.js';
import { allFiles, putFile, dropFiles, getMeta, setMeta, forgetAll } from './store.js';
import { plain, terms, match, snippet } from './search.js';
import './library.css';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const keyOf = (path, f) => `${path}|${f.size}|${f.lastModified || 0}`;
const isPub = (name) => /\.pub$/i.test(name) && !name.startsWith('~$') && !name.startsWith('._');
const PAGE_TEXT_MAX = 20000; // words kept for one page (a page with more is a very unusual page)
const SHOW = 240; // cards drawn at once; "Show more" draws the next ones
const THUMB = { long: 440 }; // the first-page picture: 440 px on its longest side, sharp on a phone too
const FOLDER_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
const SEARCH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'timeout' })), ms))]);

export class Library {
  constructor(app) {
    this.app = app;
    this.entries = new Map(); // key -> entry (as kept, plus plainPages for searching)
    this.files = new Map(); // path -> File, for files chosen in this visit
    this.handle = null; // the folder, where the browser lets Pubwork keep it (Chrome, Edge)
    this.folderName = '';
    this.query = ''; this.year = ''; this.sort = 'new'; this.limit = SHOW;
    this.selected = new Set();
    this.urls = new Map(); // key -> object URL of the picture on show
    this.scanning = false; this.stopping = false;
    this.build();
  }

  build() {
    const el = document.createElement('div');
    el.id = 'library'; el.className = 'library'; el.hidden = true;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'libTitle'); el.tabIndex = -1;
    el.innerHTML = `
      <div class="lib-head">
        <h2 id="libTitle">${esc(t('lib.title'))}</h2>
        <span class="lib-folder" id="libFolder"></span>
        <div class="lib-search">${SEARCH_ICON}<input id="libSearch" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(t('lib.search'))}" aria-label="${esc(t('lib.search'))}"></div>
        <button class="btn" id="libClose">${esc(t('check.close'))}</button>
      </div>
      <div class="lib-tools" id="libTools">
        <label class="lib-lab" for="libYear">${esc(t('lib.year'))}</label><select id="libYear"></select>
        <label class="lib-lab" for="libSort">${esc(t('lib.sort'))}</label><select id="libSort">
          <option value="new">${esc(t('lib.sortNew'))}</option><option value="old">${esc(t('lib.sortOld'))}</option><option value="name">${esc(t('lib.sortName'))}</option>
        </select>
        <span class="lib-count" id="libCount" aria-live="polite"></span>
        <span class="lib-spacer"></span>
        <button class="btn" id="libUpdate">${esc(t('lib.update'))}</button>
        <button class="btn" id="libOther">${FOLDER_ICON}<span>${esc(t('lib.other'))}</span></button>
        <button class="lib-link" id="libForget">${esc(t('lib.forget'))}</button>
      </div>
      <div class="lib-note" id="libNote" hidden></div>
      <div class="lib-progress" id="libProgress" hidden>
        <div><p id="libProgText"></p><progress id="libProgBar" max="1" value="0"></progress><p class="hint">${esc(t('lib.progressHint'))}</p></div>
        <button class="btn" id="libStop">${esc(t('batch.stop'))}</button>
      </div>
      <div class="lib-sel" id="libSel" hidden>
        <span id="libSelText"></span>
        <button class="btn primary" id="libConvert">${esc(t('lib.convert'))}</button>
        <button class="btn" id="libSelClear">${esc(t('lib.selClear'))}</button>
      </div>
      <div class="lib-body" id="libBody"></div>`;
    document.body.appendChild(el);
    this.el = el;
    $('libClose').onclick = () => this.close();
    $('libSearch').addEventListener('input', (e) => { clearTimeout(this._q); this._q = setTimeout(() => { this.query = e.target.value; this.limit = SHOW; this.render(); }, 140); });
    $('libYear').onchange = (e) => { this.year = e.target.value; this.limit = SHOW; this.render(); };
    $('libSort').onchange = (e) => { this.sort = e.target.value; this.render(); };
    $('libUpdate').onclick = () => this.update();
    $('libOther').onclick = () => this.chooseFolder();
    $('libForget').onclick = () => this.forget();
    $('libStop').onclick = () => { this.stopping = true; $('libStop').disabled = true; };
    $('libConvert').onclick = () => this.convertSelected();
    $('libSelClear').onclick = () => { this.selected.clear(); this.render(); };
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); } });
    // a folder dropped on the library is read into it (and not opened behind it)
    el.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('over'); });
    el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('over'); });
    el.addEventListener('drop', async (e) => {
      e.preventDefault(); e.stopPropagation(); el.classList.remove('over');
      const files = await this.app.filesFromDrop(e.dataTransfer);
      this.fromFileList(files);
    });
    this.io = new IntersectionObserver((list) => { for (const en of list) if (en.isIntersecting) { this.io.unobserve(en.target); this.showThumb(en.target); } }, { root: $('libBody'), rootMargin: '400px' });
  }

  async open() {
    this.el.hidden = false; document.body.classList.add('library-open');
    track('library-open');
    if (!this.loaded) {
      this.loaded = true;
      const kept = await allFiles();
      for (const e of kept) this.entries.set(e.key, withPlain(e));
      const meta = await getMeta('folder');
      this.folderName = meta?.name || '';
      this.handle = (await getMeta('handle')) || null;
    }
    this.render();
    // focus inside the library, so Escape and Tab work there (the search box is hidden while it is empty)
    const search = $('libSearch');
    (search.offsetParent ? search : $('libChoose') || this.el).focus({ preventScroll: true });
    // the browser still lets Pubwork into the folder (Chrome, Edge): look for new and changed files quietly
    if (this.handle && !this.scanning && (await this.handle.queryPermission?.({ mode: 'read' }).catch(() => 'denied')) === 'granted') this.scanHandle(this.handle, { quiet: true });
  }
  close() {
    this.el.hidden = true; document.body.classList.remove('library-open');
    for (const u of this.urls.values()) URL.revokeObjectURL(u);
    this.urls.clear();
    $('libBody').querySelectorAll('img[data-key]').forEach((img) => img.removeAttribute('src'));
  }

  // ---------------------------------------------------------------- choosing and reading the folder
  async chooseFolder() {
    if (this.scanning) return;
    if ('showDirectoryPicker' in window && !window.claude?.use) {
      let handle;
      try { handle = await window.showDirectoryPicker({ id: 'pw-library', mode: 'read' }); } catch (err) {
        if (err?.name === 'AbortError') return; // the person closed the window
        handle = null; // not allowed here: the browser's own folder chooser instead
      }
      if (handle) {
        this.handle = handle; await setMeta('handle', handle).catch(() => {});
        return this.scanHandle(handle);
      }
    }
    const inp = document.createElement('input');
    inp.type = 'file'; inp.multiple = true; inp.webkitdirectory = true; inp.hidden = true;
    inp.onchange = () => { const fs = [...inp.files]; inp.remove(); this.fromFileList(fs); };
    document.body.appendChild(inp); inp.click();
  }
  // "Update": read the same folder again for new and changed files
  async update() {
    if (this.scanning) return;
    if (this.handle) {
      let perm = await this.handle.queryPermission?.({ mode: 'read' }).catch(() => 'denied');
      if (perm !== 'granted') perm = await this.handle.requestPermission?.({ mode: 'read' }).catch(() => 'denied');
      if (perm === 'granted') return this.scanHandle(this.handle);
    }
    this.chooseFolder();
  }
  async scanHandle(handle, { quiet = false } = {}) {
    if (this.scanning) return;
    this.setProgress(t('lib.looking'), 0);
    const list = [];
    const walk = async (dir, prefix) => {
      for await (const [name, h] of dir.entries()) {
        if (name.startsWith('.') || name.startsWith('$')) continue;
        if (h.kind === 'file' && isPub(name)) { try { list.push({ path: `${prefix}/${name}`, file: await h.getFile() }); } catch { /* gone or locked: left out */ } }
        else if (h.kind === 'directory') await walk(h, `${prefix}/${name}`);
      }
    };
    try { await walk(handle, handle.name); } catch (err) { console.error(err); this.setProgress(null); if (!quiet) this.note(t('lib.cantRead')); return; }
    this.scan(list, handle.name, { quiet });
  }
  fromFileList(files) {
    const list = files.filter((f) => isPub(f.name)).map((f) => ({ path: (f.webkitRelativePath || f.name).replace(/^\/+/, ''), file: f }));
    if (!list.length) { this.note(t('lib.noPub')); return; }
    const folder = list[0].path.includes('/') ? list[0].path.split('/')[0] : t('lib.yourFiles');
    // files chosen this way can't be opened again in a later visit, so a kept folder no longer applies
    if (this.handle) { this.handle = null; setMeta('handle', null).catch(() => {}); }
    this.scan(list, folder);
  }

  // read every file that isn't in the library yet (or has changed), and leave out the ones that are gone
  async scan(list, folderName, { quiet = false } = {}) {
    if (this.scanning) return;
    this.scanning = true; this.stopping = false; $('libStop').disabled = false;
    this.note(null);
    const sameFolder = folderName === this.folderName;
    this.folderName = folderName;
    for (const { path, file } of list) this.files.set(path, file);
    const keys = new Set(list.map(({ path, file }) => keyOf(path, file)));
    const gone = [...this.entries.keys()].filter((k) => !keys.has(k));
    if (gone.length) { for (const k of gone) { this.entries.delete(k); this.selected.delete(k); } await dropFiles(gone).catch(() => {}); }
    const todo = list.filter(({ path, file }) => !this.entries.has(keyOf(path, file)));
    await setMeta('folder', { name: folderName, count: list.length, at: Date.now() }).catch(() => {});
    if (!sameFolder) { this.query = ''; $('libSearch').value = ''; this.year = ''; this.limit = SHOW; }
    this.render();
    if (!todo.length) { this.scanning = false; this.setProgress(null); return; }
    if (!quiet) navigator.storage?.persist?.().catch(() => {}); // ask the browser to keep the library when space runs low
    track('library-scan', { files: list.length, fresh: todo.length });
    let done = 0, lastDraw = 0;
    const read = (x) => this.app.readPub(x.file, { quiet: true }).then((doc) => ({ doc }), (err) => ({ err }));
    let ahead = read(todo[0]);
    for (let i = 0; i < todo.length && !this.stopping; i++) {
      const x = todo[i];
      this.setProgress(t('lib.reading', { i: i + 1, n: todo.length }), i / todo.length);
      const got = await ahead;
      ahead = i + 1 < todo.length ? read(todo[i + 1]) : null; // the next file is read while this one is looked at
      const entry = { key: keyOf(x.path, x.file), path: x.path, name: x.file.name.replace(/\.pub$/i, ''), size: x.file.size, lastModified: x.file.lastModified || 0 };
      try {
        if (got.err) throw got.err;
        Object.assign(entry, await withTimeout(this.look(got.doc), 90000));
      } catch (err) {
        console.error(x.path, err);
        entry.error = err?.code || 'error'; entry.pages = []; entry.pageCount = 0;
      }
      await putFile(entry).catch(() => {});
      this.entries.set(entry.key, withPlain(entry));
      done++;
      if (Date.now() - lastDraw > 1200) { lastDraw = Date.now(); this.render({ keepScroll: true }); }
    }
    if (ahead) await ahead.catch?.(() => {});
    if (this.app.doc) this.app.embedded = loadEmbeddedFonts(this.app.doc); // the open document's own fonts again
    this.scanning = false; this.setProgress(null);
    this.render({ keepScroll: true });
    if (this.stopping) this.note(t('lib.stopped', { n: done }));
    this.stopping = false;
  }
  // one file, drawn out of sight: the words of each page and a picture of the first page
  async look(doc) {
    const drawn = await drawOffscreen(doc);
    try {
      const pages = drawn.pageEls.map((el) => [...el.querySelectorAll('p.para')].map((p) => p.textContent).join('\n')
        .replace(/[​­﻿]/g, '').replace(/ /g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, PAGE_TEXT_MAX));
      const first = doc.pages[0] || {};
      let thumb = null;
      try {
        const stage = await stagePages([drawn.pageEls[0]]);
        try {
          const canvas = await pageCanvas(stage.pages[0], THUMB);
          thumb = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.8));
          canvas.width = canvas.height = 0;
        } finally { stage.done(); }
      } catch (err) { console.error(err); }
      return { pages, pageCount: doc.pages.length, w: first.w || 612, h: first.h || 792, thumb };
    } finally { drawn.remove(); }
  }

  // ---------------------------------------------------------------- showing
  setProgress(text, part = 0) {
    $('libProgress').hidden = text == null;
    if (text == null) return;
    $('libProgText').textContent = text;
    $('libProgBar').value = part;
  }
  note(text, action = null) {
    const n = $('libNote'); n.hidden = !text; n.textContent = '';
    if (!text) return;
    const p = document.createElement('span'); p.textContent = text; n.appendChild(p);
    if (action) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = action.label; b.onclick = action.fn; n.appendChild(b); }
  }
  list() {
    const words = terms(this.query);
    let out = [];
    for (const e of this.entries.values()) {
      if (this.year && String(yearOf(e)) !== this.year) continue;
      if (!words.length) { out.push({ e, m: null }); continue; }
      if (e.error) continue;
      const m = match(e, words);
      if (m) out.push({ e, m });
    }
    const byName = (a, b) => a.e.name.localeCompare(b.e.name, undefined, { numeric: true, sensitivity: 'base' });
    const byDate = (a, b) => b.e.lastModified - a.e.lastModified;
    if (words.length) out.sort((a, b) => b.m.score - a.m.score || byDate(a, b));
    else if (this.sort === 'name') out.sort(byName);
    else if (this.sort === 'old') out.sort((a, b) => -byDate(a, b) || byName(a, b));
    else out.sort((a, b) => byDate(a, b) || byName(a, b));
    return { out, words };
  }
  render({ keepScroll = false } = {}) {
    if (this.el.hidden) return;
    const body = $('libBody'), scroll = body.scrollTop;
    const has = this.entries.size > 0;
    $('libFolder').innerHTML = has || this.folderName ? `${FOLDER_ICON}<span>${esc(this.folderName)}</span>` : '';
    $('libTools').hidden = !has;
    $('libSearch').disabled = !has; $('libSearch').parentElement.hidden = !has;
    this.renderYears();
    this.io.disconnect();
    for (const u of this.urls.values()) URL.revokeObjectURL(u);
    this.urls.clear();
    if (!has) { body.innerHTML = this.scanning ? '' : this.emptyHtml(); const b = $('libChoose'); if (b) b.onclick = () => this.chooseFolder(); this.renderSel(); return; }
    const { out, words } = this.list();
    const total = [...this.entries.values()].length;
    $('libCount').textContent = words.length ? t(out.length === 1 ? 'lib.foundOne' : 'lib.found', { n: out.length }) : t('lib.count', { n: out.length, all: total });
    $('libSort').disabled = !!words.length;
    const fmt = new Intl.DateTimeFormat(this.app.lang, { day: 'numeric', month: 'short', year: 'numeric' });
    const shown = out.slice(0, this.limit);
    body.innerHTML = out.length ? `<div class="lcards">${shown.map(({ e, m }) => this.cardHtml(e, m, words, fmt)).join('')}</div>${out.length > shown.length ? `<p class="lib-more"><button class="btn" id="libMore">${esc(t('lib.more', { n: out.length - shown.length }))}</button></p>` : ''}`
      : `<div class="lib-none"><p>${esc(t(words.length ? 'lib.nothing' : 'lib.nothingYear'))}</p></div>`;
    body.querySelectorAll('.lcard').forEach((card) => {
      const key = card.dataset.key;
      card.querySelector('.lopen').onclick = () => this.openEntry(key, +card.dataset.page || 0);
      const box = card.querySelector('input[type=checkbox]');
      if (box) box.onchange = () => { if (box.checked) this.selected.add(key); else this.selected.delete(key); card.classList.toggle('on', box.checked); this.renderSel(); };
      const img = card.querySelector('img[data-key]'); if (img) this.io.observe(img);
    });
    const more = $('libMore'); if (more) more.onclick = () => { this.limit += SHOW; this.render({ keepScroll: true }); };
    if (keepScroll) body.scrollTop = scroll; else body.scrollTop = 0;
    this.renderSel();
  }
  renderYears() {
    const years = [...new Set([...this.entries.values()].map(yearOf).filter(Boolean))].sort((a, b) => b - a);
    if (this.year && !years.includes(+this.year)) this.year = '';
    const html = `<option value="">${esc(t('lib.allYears'))}</option>` + years.map((y) => `<option value="${y}"${String(y) === this.year ? ' selected' : ''}>${y}</option>`).join('');
    if ($('libYear').innerHTML !== html) $('libYear').innerHTML = html;
  }
  cardHtml(e, m, words, fmt) {
    const sub = e.path.includes('/') ? e.path.split('/').slice(1, -1).join(' / ') : '';
    const facts = [sub, e.lastModified ? fmt.format(e.lastModified) : '', e.error ? '' : t(e.pageCount === 1 ? 'lib.onePage' : 'lib.pages', { n: e.pageCount })].filter(Boolean).join(' · ');
    const ratio = e.w && e.h ? `${e.w} / ${e.h}` : '3 / 4';
    let snip = '', page = 0;
    if (m && m.inText) {
      page = m.page;
      const parts = snippet(e.pages[page] || '', e.plainPages[page] || '', words);
      snip = `<span class="lsnip">${parts.map((p) => (p.mark ? `<mark>${esc(p.text)}</mark>` : esc(p.text))).join('')}</span><span class="lpage">${esc(t('thumb.page', { n: page + 1 }))}</span>`;
    }
    const on = this.selected.has(e.key);
    const pic = e.thumb ? `<img alt="" data-key="${esc(e.key)}">` : `<span class="lnopic">${e.error ? '!' : ''}</span>`;
    return `<div class="lcard${e.error ? ' bad' : ''}${on ? ' on' : ''}" data-key="${esc(e.key)}" data-page="${page}">
      ${e.error ? '' : `<label class="lpick" title="${esc(t('lib.select', { name: e.name }))}"><input type="checkbox"${on ? ' checked' : ''} aria-label="${esc(t('lib.select', { name: e.name }))}"></label>`}
      <button class="lopen"${e.error ? ' disabled' : ''}>
        <span class="lthumb" style="aspect-ratio:${ratio}">${pic}</span>
        <span class="lname">${esc(e.name)}</span>
        <small class="lfacts">${esc(e.error ? t('lib.unreadable') : facts)}</small>
        ${snip}
      </button>
    </div>`;
  }
  showThumb(img) {
    const e = this.entries.get(img.dataset.key); if (!e?.thumb) return;
    let u = this.urls.get(e.key); if (!u) { u = URL.createObjectURL(e.thumb); this.urls.set(e.key, u); }
    img.src = u;
  }
  renderSel() {
    const n = this.selected.size;
    $('libSel').hidden = !n;
    if (n) $('libSelText').textContent = t(n === 1 ? 'lib.selOne' : 'lib.selMany', { n });
  }
  emptyHtml() {
    return `<div class="lib-empty">
      <div class="lib-empty-ico">${SEARCH_ICON}</div>
      <h3>${esc(t('lib.emptyTitle'))}</h3>
      <p>${esc(t('lib.emptyText'))}</p>
      <button class="btn primary big" id="libChoose">${FOLDER_ICON}<span>${esc(t('lib.choose'))}</span></button>
      <p class="hint">${esc(t('lib.emptyDrop'))}</p>
      <p class="lib-private">${esc(t('lib.private'))}</p>
    </div>`;
  }

  // ---------------------------------------------------------------- using the files
  // the real file behind an entry: from this visit, or through the kept folder (asking the browser first)
  async fileOf(e) {
    const f = this.files.get(e.path); if (f) return f;
    const h = this.handle; if (!h) return null;
    try {
      let perm = await h.queryPermission?.({ mode: 'read' });
      if (perm !== 'granted') perm = await h.requestPermission?.({ mode: 'read' });
      if (perm !== 'granted') return null;
      let dir = h; const parts = e.path.split('/').slice(1);
      for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
      const file = await (await dir.getFileHandle(parts[parts.length - 1])).getFile();
      this.files.set(e.path, file);
      return file;
    } catch (err) { console.error(err); return null; }
  }
  needFolder() {
    this.note(t('lib.again', { name: this.folderName }), { label: t('lib.chooseAgain'), fn: () => this.chooseFolder() });
    $('libNote').querySelector('button')?.focus();
  }
  async openEntry(key, page) {
    const e = this.entries.get(key); if (!e || e.error) return;
    const file = await this.fileOf(e);
    if (!file) { this.needFolder(); return; }
    track('library-open-file', { searched: this.query ? 1 : 0 });
    this.close();
    await this.app.openFile(file, { page });
  }
  async convertSelected() {
    const list = [...this.selected].map((k) => this.entries.get(k)).filter(Boolean);
    const files = [];
    for (const e of list) { const f = await this.fileOf(e); if (!f) { this.needFolder(); return; } files.push(f); }
    if (!files.length) return;
    track('library-convert', { files: files.length });
    this.selected.clear();
    this.close();
    this.app.convertMany(files);
  }
  forget() {
    if (this.scanning) return;
    openDialog({ title: t('lib.forget'), body: `<p>${esc(t('lib.forgetAsk'))}</p>`, okLabel: t('lib.forgetGo'), onOk: () => { this.forgetNow(); } });
  }
  async forgetNow() {
    await forgetAll().catch(() => {});
    this.entries.clear(); this.files.clear(); this.selected.clear();
    this.handle = null; this.folderName = ''; this.query = ''; $('libSearch').value = ''; this.year = '';
    this.note(null); this.render();
  }
}

// the plain copy of the words (search.js) is made once, when an entry comes in
function withPlain(e) { e.plainPages = (e.pages || []).map(plain); return e; }
function yearOf(e) { return e.lastModified ? new Date(e.lastModified).getFullYear() : 0; }
