// Searching the words of many files. Small and plain on purpose: the words of even a thousand files fit in
// memory, so every search simply looks through all of them.
//
// Letters are compared without case and without accents ("Café" finds "cafe"), one letter for one letter, so
// a place found in the plain copy is the same place in the real words and the snippet can be cut from those.
const one = new Map();
export function plain(s) {
  let out = '';
  for (const ch of s) {
    let p = one.get(ch);
    if (p === undefined) {
      p = ch.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
      p = p.length === ch.length ? p : (p.length > ch.length ? p.slice(0, ch.length) : p.padEnd(ch.length, ' '));
      if (/['’‘`´]/.test(p)) p = "'".repeat(ch.length);
      one.set(ch, p);
    }
    out += p;
  }
  return out;
}

// "bazaar 2014" -> ['bazaar', '2014'];  "spring fair" (in quotes) stays one phrase
export function terms(query) {
  const out = [];
  for (const m of plain(query).matchAll(/"([^"]+)"|(\S+)/g)) { const w = (m[1] || m[2]).trim(); if (w) out.push(w); }
  return [...new Set(out)];
}

// entry.plainPages: the plain words of each page. -> null, or { page, hits, score }
export function match(entry, words) {
  if (!words.length) return null;
  const pages = entry.plainPages || [];
  const name = plain(entry.name);
  const where = new Set();
  let best = -1, bestCount = -1, score = 0;
  pages.forEach((txt, i) => {
    let count = 0;
    for (const w of words) { const n = countOf(txt, w); if (n) { count++; where.add(w); score += Math.min(n, 5); } }
    if (count > bestCount) { bestCount = count; best = i; }
  });
  for (const w of words) if (name.includes(w)) { where.add(w); score += 8; }
  if (where.size < words.length) return null; // every word must be somewhere in the file (or its name)
  return { page: bestCount > 0 ? best : 0, inText: bestCount > 0, score };
}
function countOf(txt, w) { let n = 0, i = txt.indexOf(w); while (i !== -1 && n < 20) { n++; i = txt.indexOf(w, i + w.length); } return n; }

// a short piece of a page around the first word found, with the words marked: [{ text, mark }]
export function snippet(text, plainText, words, width = 150) {
  let at = -1;
  for (const w of words) { const i = plainText.indexOf(w); if (i !== -1 && (at === -1 || i < at)) at = i; }
  if (at === -1) return [{ text: text.slice(0, width).replace(/\s+/g, ' '), mark: false }];
  let a = Math.max(0, at - Math.round(width * 0.35)), b = Math.min(text.length, a + width);
  if (a > 0) { const sp = text.indexOf(' ', a); if (sp !== -1 && sp < at) a = sp + 1; }
  if (b < text.length) { const sp = text.lastIndexOf(' ', b); if (sp > at) b = sp; }
  // every place one of the words appears inside the piece
  const marks = [];
  for (const w of words) for (let i = plainText.indexOf(w, a); i !== -1 && i < b; i = plainText.indexOf(w, i + w.length)) marks.push([i, Math.min(b, i + w.length)]);
  marks.sort((x, y) => x[0] - y[0]);
  const out = []; let pos = a;
  if (a > 0) out.push({ text: '… ', mark: false });
  for (const [s, e] of marks) { if (e <= pos) continue; const s2 = Math.max(s, pos); if (s2 > pos) out.push({ text: text.slice(pos, s2), mark: false }); out.push({ text: text.slice(s2, e), mark: true }); pos = e; }
  if (pos < b) out.push({ text: text.slice(pos, b), mark: false });
  if (b < text.length) out.push({ text: ' …', mark: false });
  return out.map((p) => ({ ...p, text: p.text.replace(/\s+/g, ' ') }));
}
