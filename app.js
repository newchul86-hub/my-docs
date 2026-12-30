const $ = id => document.getElementById(id), page = $('page');
// [한글 프로그램에 기록되는 이름, 이 앱에서 보여 줄 글꼴]
const FONTS = [
  ['함초롬바탕', '"함초롬바탕","Nanum Myeongjo",AppleMyungjo,serif'],
  ['함초롬돋움', '"함초롬돋움","Apple SD Gothic Neo",sans-serif'],
  ['나눔고딕', '"나눔고딕","Nanum Gothic",sans-serif'],
  ['나눔명조', '"나눔명조","Nanum Myeongjo",serif'],
  ['고운바탕', '"고운바탕","Gowun Batang",serif'],
  ['고운돋움', '"고운돋움","Gowun Dodum",sans-serif'],
  ['나눔손글씨 펜', '"나눔손글씨 펜","Nanum Pen Script",cursive'],
  ['검은고딕', '"검은고딕","Black Han Sans",sans-serif'],
];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 60, 72];
const ZW = /\u200b/g;
const stack = f => (FONTS.find(x => x[0] === f) || [0, `"${f.replace(/["\\;]/g, '')}",${/고딕|돋움|굴림|gothic|sans/i.test(f) ? '"Apple SD Gothic Neo",sans-serif' : '"Nanum Myeongjo",serif'}`])[1];
FONTS.forEach(([n, s]) => { const o = new Option(n, n); o.style.fontFamily = s; $('font').add(o); });
SIZES.forEach(s => $('size').add(new Option(s + 'pt', s, s === 10, s === 10)));

// ---------- 알림 ----------
function ask(text, cancel = true) {
  $('msg').textContent = text; $('mno').hidden = !cancel; $('mdlg').showModal();
  return new Promise(res => {
    const end = v => { $('mok').onclick = $('mno').onclick = $('mdlg').oncancel = null; $('mdlg').close(); res(v); };
    $('mok').onclick = () => end(true); $('mno').onclick = () => end(false); $('mdlg').oncancel = e => { e.preventDefault(); end(false); };
  });
}
const tell = t => ask(t, false);

// ---------- 문서 보관 (이 기기 안) ----------
const KEY = 'mydocs:';
let cur = null, timer, composing = false;
const load = id => JSON.parse(localStorage.getItem(KEY + id));
const listDocs = () => Object.keys(localStorage).filter(k => k.startsWith(KEY) && k !== KEY + 'last').map(k => JSON.parse(localStorage.getItem(k))).sort((a, b) => b.time - a.time);
function store() {
  clearTimeout(timer); if (!cur) return true;
  cur.title = $('title').value.trim() || '제목 없음'; cur.html = page.innerHTML; cur.time = Date.now();
  try { localStorage.setItem(KEY + cur.id, JSON.stringify(cur)); localStorage.setItem(KEY + 'last', cur.id); $('state').textContent = '자동 저장됨'; return true; }
  catch { $('state').textContent = '저장 실패'; tell('이 기기의 저장 공간이 가득 차 자동 저장을 못 했습니다.\nHWPX로 저장한 뒤 필요 없는 문서를 지워 주세요.'); return false; }
}
function changed() { $('state').textContent = '저장 중…'; clearTimeout(timer); timer = setTimeout(() => { if (!composing) snap(); store(); }, 500); count(); }
function count() { const t = page.innerText.replace(ZW, ''); $('count').textContent = `공백 포함 ${[...t.replace(/\n/g, '')].length.toLocaleString()}자 · 공백 제외 ${[...t.replace(/\s/g, '')].length.toLocaleString()}자`; }
function show(d) {
  cur = d; $('title').value = d.title; page.innerHTML = d.html || '<p><br></p>'; range = null; hist = [{ h: page.innerHTML }]; at = 0; $('cellbar').hidden = true; count(); store();
}
const blank = (title = '새 문서', html = '') => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title, html, time: Date.now() });

// ---------- 되돌리기 ----------
let hist = [], at = 0;
const pathOf = n => { const p = []; while (n !== page) { p.unshift([...n.parentNode.childNodes].indexOf(n)); n = n.parentNode; } return p; };
const nodeAt = p => p.reduce((n, i) => n?.childNodes[i], page);
function snap() {
  if (hist[at]?.h === page.innerHTML) return;
  const r = live(); hist = hist.slice(Math.max(0, at - 99), at + 1); hist.push({ h: page.innerHTML, s: r && [pathOf(r.endContainer), r.endOffset] }); at = hist.length - 1;
}
function travel(d) {
  snap(); if (!hist[at + d]) return; at += d; page.innerHTML = hist[at].h;
  const s = hist[at].s, n = s && nodeAt(s[0]); if (n) try { caret(n, s[1]); } catch { }
  store(); count();
}

// ---------- 선택 영역 ----------
let range = null;
function live() { const s = getSelection(); if (!s.rangeCount) return null; const r = s.getRangeAt(0); return page.contains(r.commonAncestorContainer) ? r : null; }
function caret(n, o = 0) { const r = document.createRange(); r.setStart(n, o); r.collapse(true); page.focus({ preventScroll: true }); const s = getSelection(); s.removeAllRanges(); s.addRange(r); range = r.cloneRange(); }
function restore() {
  if (live() && document.activeElement === page) return;
  const r = range && page.contains(range.commonAncestorContainer) ? range : null;
  page.focus({ preventScroll: true });
  const s = getSelection();
  if (r) { s.removeAllRanges(); s.addRange(r); } else { const e = document.createRange(); e.selectNodeContents(page.lastElementChild || page); e.collapse(false); s.removeAllRanges(); s.addRange(e); }
}
const elOf = n => n.nodeType === 1 ? n : n.parentElement;
const cell = () => { const r = live() || range; const c = r && elOf(r.startContainer)?.closest('td'); return c && page.contains(c) ? c : null; };
const firstFont = e => getComputedStyle(e).fontFamily.split(',')[0].replace(/["']/g, '').trim();
const ptOf = e => Math.round(parseFloat(getComputedStyle(e).fontSize) * 7.5) / 10;
const hex = c => { const m = c.match(/[\d.]+/g); return !m || (m.length > 3 && +m[3] === 0) ? '' : '#' + m.slice(0, 3).map(x => (+x).toString(16).padStart(2, '0')).join(''); };
function pick(sel, v, label) { if (![...sel.options].some(o => o.value === String(v))) sel.add(new Option(label, v)); sel.value = v; }
document.addEventListener('selectionchange', () => {
  const r = live(); if (!r) return; range = r.cloneRange();
  let n = r.startContainer; if (n.nodeType === 3 && r.startOffset === n.length && !r.collapsed) { const w = document.createTreeWalker(r.commonAncestorContainer, 4); w.currentNode = n; n = w.nextNode() || n; }
  const e = elOf(n), f = firstFont(e), p = ptOf(e);
  pick($('font'), f, f); pick($('size'), p, p + 'pt'); $('color').value = hex(getComputedStyle(e).color) || '#000000';
  document.querySelectorAll('[data-cmd]').forEach(b => { let on = false; try { on = document.queryCommandState(b.dataset.cmd); } catch { } b.classList.toggle('on', on); });
  const c = cell(); $('cellbar').hidden = !c; if (c) $('cellbg').value = hex(getComputedStyle(c).backgroundColor) || '#ffffff';
});

// ---------- 글자 모양 ----------
// 선택한 글자 조각마다 모양을 입힌다. 선택이 없으면 다음에 칠 글자에 적용한다
function styleRuns(prop, value) {
  restore(); snap(); const r = live(); if (!r) return;
  if (r.collapsed) { const s = document.createElement('span'); s.style[prop] = value; s.textContent = '\u200b'; r.insertNode(s); caret(s.firstChild, 1); return changed(); }
  const w = document.createTreeWalker(page, 4), hit = [];
  while (w.nextNode()) if (r.intersectsNode(w.currentNode) && elOf(w.currentNode).closest('p,div,td,li')) hit.push(w.currentNode);
  const { startContainer: a, startOffset: ao, endContainer: b, endOffset: bo } = r, made = [];
  for (let n of hit) {
    let s = n === a ? ao : 0, e = n === b ? bo : n.length; if (s >= e) continue;
    if (e < n.length) n.splitText(e); if (s) n = n.splitText(s);
    const p = n.parentElement;
    if (p.tagName === 'SPAN' && p.childNodes.length === 1) { p.style[prop] = value; made.push(p); }
    else { const x = document.createElement('span'); x.style[prop] = value; n.replaceWith(x); x.append(n); made.push(x); }
  }
  if (made.length) { const n = document.createRange(); n.setStart(made[0].firstChild, 0); const l = made.at(-1).lastChild; n.setEnd(l, l.length); const s = getSelection(); s.removeAllRanges(); s.addRange(n); }
  snap(); changed();
}
$('font').onchange = e => styleRuns('fontFamily', stack(e.target.value));
$('size').onchange = e => styleRuns('fontSize', e.target.value + 'pt');
$('color').onchange = e => styleRuns('color', e.target.value);
document.querySelectorAll('#bar button').forEach(b => b.addEventListener('pointerdown', e => e.preventDefault()));
document.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => { restore(); snap(); document.execCommand('styleWithCSS', false, true); document.execCommand(b.dataset.cmd); snap(); changed(); });
$('undo').onclick = () => travel(-1); $('redo').onclick = () => travel(1);

// ---------- 표 ----------
const newCell = () => { const d = document.createElement('td'); d.innerHTML = '<p><br></p>'; return d; };
function grid(t) {
  const g = [...t.rows].map(() => []);
  [...t.rows].forEach((tr, r) => { let c = 0; for (const d of tr.cells) { while (g[r][c]) c++; for (let y = 0; y < d.rowSpan; y++) for (let x = 0; x < d.colSpan; x++) if (g[r + y]) g[r + y][c + x] = { d, r, c }; c += d.colSpan; } });
  return g;
}
const colsOf = t => [...t.querySelectorAll(':scope > colgroup > col')];
function setWidths(t, w) { colsOf(t).forEach((c, i) => c.style.width = w[i] + 'px'); t.style.width = w.reduce((a, b) => a + b, 0) + 'px'; }
const widths = t => colsOf(t).map(c => parseFloat(c.style.width));
const FULL = 642; // A4 본문 너비(170mm)
$('table').onclick = () => $('tdlg').showModal();
$('tdlg').onclose = () => {
  if ($('tdlg').returnValue !== 'ok') return; $('tdlg').returnValue = '';
  const lim = (v, m) => Math.min(m, Math.max(1, parseInt(v) || 1)), R = lim($('trows').value, 100), C = lim($('tcols').value, 20);
  restore(); snap();
  const t = document.createElement('table'), g = document.createElement('colgroup'), b = document.createElement('tbody');
  for (let i = 0; i < C; i++) g.append(document.createElement('col'));
  for (let r = 0; r < R; r++) { const tr = document.createElement('tr'); for (let c = 0; c < C; c++) tr.append(newCell()); b.append(tr); }
  t.append(g, b); setWidths(t, Array(C).fill(FULL / C));
  let n = live()?.startContainer || page.lastChild; while (n && n.parentNode !== page && n !== page) n = n.parentNode;
  if (!n || n === page) n = page.lastChild;
  if (n) n.after(t); else page.append(t);
  if (!t.nextElementSibling || t.nextElementSibling.tagName === 'TABLE') t.insertAdjacentHTML('afterend', '<p><br></p>');
  if (n?.tagName === 'P' && !n.textContent.replace(ZW, '')) n.remove();
  caret(t.rows[0].cells[0].firstChild); t.scrollIntoView({ block: 'nearest' }); snap(); changed();
};
const ops = {
  rowAdd(t, g, p) {
    const r = p.r + p.d.rowSpan - 1, tr = document.createElement('tr'), seen = new Set();
    g[r].forEach((x) => { if (x.r + x.d.rowSpan - 1 > r) { if (!seen.has(x.d)) { seen.add(x.d); x.d.rowSpan++; } } else { const n = newCell(); n.style.backgroundColor = x.d.style.backgroundColor; tr.append(n); } });
    t.rows[r].after(tr); return tr.cells[0];
  },
  colAdd(t, g, p) {
    const c = p.c + p.d.colSpan - 1, seen = new Set(); let first;
    g.forEach((row, r) => { const x = row[c]; if (!x) return; if (x.c + x.d.colSpan - 1 > c) { if (!seen.has(x.d)) { seen.add(x.d); x.d.colSpan++; } } else { const n = newCell(); let k = c; while (k >= 0 && row[k].r !== r) k--; k < 0 ? t.rows[r].prepend(n) : row[k].d.after(n); if (r === p.r) first = n; } });
    const w = widths(t), sum = w.reduce((a, b) => a + b, 0); w.splice(c + 1, 0, w[c]); const all = w.reduce((a, b) => a + b, 0), k = Math.min(1, Math.max(sum, FULL) / all);
    colsOf(t)[c].after(document.createElement('col')); setWidths(t, w.map(x => x * k)); return first;
  },
  rowDel(t, g, p) {
    if (g.length === 1) return ops.tableDel(t); const r = p.r, seen = new Set();
    g[r].forEach((x, c) => { if (seen.has(x.d)) return; seen.add(x.d); if (x.d.rowSpan > 1) { x.d.rowSpan--; if (x.r === r) { let k = c - 1; const row = g[r + 1]; while (k >= 0 && row[k].r !== r + 1) k--; k < 0 ? t.rows[r + 1].prepend(x.d) : row[k].d.after(x.d); } } });
    t.rows[r].remove(); return t.rows[Math.min(r, t.rows.length - 1)].cells[0];
  },
  colDel(t, g, p) {
    if (g[0].length === 1) return ops.tableDel(t); const c = p.c, seen = new Set();
    g.forEach(row => { const x = row[c]; if (!x || seen.has(x.d)) return; seen.add(x.d); x.d.colSpan > 1 ? x.d.colSpan-- : x.d.remove(); });
    const w = widths(t); w.splice(c, 1); colsOf(t)[c].remove(); setWidths(t, w); return t.querySelector('td');
  },
  wider(t, g, p) { ops.resize(t, p, 15); }, narrower(t, g, p) { ops.resize(t, p, -15); },
  resize(t, p, d) { const w = widths(t), c = p.c; w[c] = Math.max(24, w[c] + d); const s = w.reduce((a, b) => a + b, 0); if (s > FULL) { const o = w[c + 1] !== undefined ? c + 1 : c - 1; if (o < 0 || w[o] - (s - FULL) < 24) return; w[o] -= s - FULL; } setWidths(t, w); },
  tableDel(t) { const p = document.createElement('p'); p.innerHTML = '<br>'; t.replaceWith(p); caret(p); $('cellbar').hidden = true; }
};
document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
  restore(); const d = cell(); if (!d) return; snap(); const t = d.closest('table'), g = grid(t), p = g.flat().find(x => x.d === d);
  const n = ops[b.dataset.t](t, g, p); if (n) caret(n.firstChild || n); snap(); changed();
});
$('cellbg').onchange = e => { const c = cell(); if (c) { snap(); c.style.backgroundColor = e.target.value === '#ffffff' ? '' : e.target.value; snap(); changed(); } };

// ---------- 입력 ----------
document.execCommand('defaultParagraphSeparator', false, 'p');
page.addEventListener('compositionstart', () => composing = true);
page.addEventListener('compositionend', () => { composing = false; changed(); });
page.addEventListener('input', () => { if (!page.firstElementChild) { page.innerHTML = '<p><br></p>'; caret(page.firstChild); } changed(); });
page.addEventListener('keydown', e => {
  if (composing || e.isComposing) return;
  const k = e.key.toLowerCase(), m = e.metaKey || e.ctrlKey;
  if (m && k === 'z') { e.preventDefault(); travel(e.shiftKey ? 1 : -1); }
  else if (m && k === 'p') { e.preventDefault(); $('pdf').click(); }
  else if (k === 'tab') {
    e.preventDefault(); const c = cell(); if (!c) return document.execCommand('insertText', false, '\t');
    const all = [...c.closest('table').querySelectorAll('td')], i = all.indexOf(c) + (e.shiftKey ? -1 : 1);
    if (all[i]) caret(all[i].firstChild || all[i]); else if (i > 0) document.querySelector('[data-t=rowAdd]').click();
  }
});
page.addEventListener('paste', e => {
  e.preventDefault(); const t = e.clipboardData.getData('text/plain').replace(/\r/g, ''); if (!t) return; snap();
  if (!t.includes('\n')) document.execCommand('insertText', false, t);
  else { const d = document.createElement('div'); d.innerHTML = t.split('\n').map(() => '<p></p>').join(''); t.split('\n').forEach((l, i) => l ? d.children[i].textContent = l : d.children[i].innerHTML = '<br>'); document.execCommand('insertHTML', false, d.innerHTML); }
  snap(); changed();
});
page.addEventListener('drop', e => e.preventDefault());
$('title').oninput = changed;

// ---------- 화면 <-> 문서 모델 ----------
const ALIGN = { left: 'LEFT', start: 'LEFT', center: 'CENTER', right: 'RIGHT', end: 'RIGHT', justify: 'JUSTIFY' };
function look(e, stop) {
  const c = getComputedStyle(e), o = { font: firstFont(e), size: ptOf(e), color: hex(c.color) || '#000000', b: +c.fontWeight >= 600, i: c.fontStyle === 'italic', u: false, s: false, bg: '' };
  for (let x = e; x && x !== stop; x = x.parentElement) { const s = getComputedStyle(x), d = s.textDecorationLine; if (d.includes('underline')) o.u = true; if (d.includes('line-through')) o.s = true; if (!o.bg && s.display === 'inline') o.bg = hex(s.backgroundColor); }
  return o;
}
function toModel(root) {
  const out = []; let p = null;
  const open = e => p = { type: 'p', align: ALIGN[getComputedStyle(e).textAlign] || 'JUSTIFY', runs: [], empty: look(e, root) };
  const close = () => { if (p) { const l = p.runs.at(-1); if (l?.text.endsWith('\n')) { l.text = l.text.slice(0, -1); if (!l.text) p.runs.pop(); } out.push(p); } p = null; };
  const add = (e, text) => { if (!p) open(e); const s = look(e, root), l = p.runs.at(-1); if (l && Object.keys(s).every(k => l[k] === s[k])) l.text += text; else p.runs.push({ ...s, text }); };
  (function walk(n) {
    for (const x of n.childNodes) {
      if (x.nodeType === 3) { const t = x.data.replace(ZW, ''); if (t) add(elOf(x), t); }
      else if (x.nodeType !== 1) continue;
      else if (x.tagName === 'BR') add(elOf(x.parentNode), '\n');
      else if (x.tagName === 'TABLE') { close(); out.push(tableModel(x)); }
      else if (/^(P|DIV|LI|UL|OL|H\d)$/.test(x.tagName)) { close(); if (!x.querySelector('p,div,li,table')) open(x); walk(x); close(); }
      else walk(x);
    }
  })(root); close(); return out;
}
function tableModel(t) {
  const k = widths(t);
  return { type: 'table', cols: k, rows: [...grid(t)].map((row, r) => [...new Set(row.filter(x => x.r === r).map(x => x.d))].map(d => { const x = row.find(y => y.d === d); return { r, c: x.c, rs: d.rowSpan, cs: d.colSpan, bg: hex(getComputedStyle(d).backgroundColor), h: d.offsetHeight, blocks: toModel(d) }; })) };
}
function toDom(blocks, into) {
  for (const b of blocks) {
    if (b.type === 'table') {
      const t = document.createElement('table'), g = document.createElement('colgroup'), y = document.createElement('tbody');
      b.cols.forEach(() => g.append(document.createElement('col'))); t.append(g, y);
      const s = b.cols.reduce((a, c) => a + c, 0), k = Math.min(1, FULL / s); setWidths(t, b.cols.map(c => c * k));
      for (const row of b.rows) { const tr = document.createElement('tr'); for (const c of row) { const d = document.createElement('td'); d.rowSpan = c.rs; d.colSpan = c.cs; if (c.bg) d.style.backgroundColor = c.bg; if (c.rs === 1) d.style.height = c.h + 'px'; toDom(c.blocks, d); tr.append(d); } y.append(tr); }
      into.append(t); continue;
    }
    const p = document.createElement('p'); if (b.align && b.align !== 'JUSTIFY') p.style.textAlign = { LEFT: 'left', CENTER: 'center', RIGHT: 'right' }[b.align] || '';
    const css = (e, r) => { if (r.font) e.style.fontFamily = stack(r.font); if (r.size) e.style.fontSize = r.size + 'pt'; if (r.color && r.color !== '#000000') e.style.color = r.color; if (r.bg) e.style.backgroundColor = r.bg; if (r.b) e.style.fontWeight = 'bold'; if (r.i) e.style.fontStyle = 'italic'; const d = [r.u && 'underline', r.s && 'line-through'].filter(Boolean).join(' '); if (d) e.style.textDecoration = d; };
    if (!b.runs.length) { if (b.empty) css(p, { font: b.empty.font, size: b.empty.size }); p.innerHTML = '<br>'; }
    for (const r of b.runs) { const s = document.createElement('span'); css(s, r); r.text.split('\n').forEach((l, i) => { if (i) s.append(document.createElement('br')); s.append(l); }); p.append(s); }
    into.append(p);
  }
}

// ---------- 파일 ----------
const safe = s => s.replace(/[\/\\:*?"<>|]/g, '_');
$('save').onclick = async () => {
  store(); const name = safe(cur.title) + '.hwpx', blob = HWPX.build(toModel(page), cur.title), f = new File([blob], name, { type: 'application/hwp+zip' });
  if (navigator.maxTouchPoints > 1 && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('open').onclick = () => $('file').click();
$('file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await openFile(f); };
async function openFile(f) {
  try {
    const { blocks, lost } = await HWPX.parse(await f.arrayBuffer());
    // 문서에서 읽은 내용은 글자와 정해진 모양으로만 화면에 옮긴다
    const d = document.createElement('div'); toDom(blocks, d);
    store(); show(blank(f.name.normalize('NFC').replace(/\.hwpx$/i, '') + ' (사본)', d.innerHTML));
    if (lost.length) await tell(`이 문서의 ${lost.join(', ')}은(는) 이 앱에서 지원하지 않아 빠졌습니다.\n원본 파일은 그대로 있으니, 저장할 때 원본에 덮어쓰지 마세요.`);
  } catch (err) { await tell('파일을 열지 못했습니다.\n' + (/[가-힣]/.test(err.message) ? err.message : '손상되었거나 지원하지 않는 형식입니다.')); }
}
$('pdf').onclick = () => { store(); const t = document.title; document.title = safe(cur.title); addEventListener('afterprint', () => document.title = t, { once: true }); print(); };

// ---------- 문서 목록 ----------
function drawList() {
  $('list').replaceChildren(...listDocs().map(d => {
    const li = document.createElement('li'), go = document.createElement('button'), del = document.createElement('button'), sm = document.createElement('small');
    go.className = 'go'; go.textContent = d.title; sm.textContent = new Date(d.time).toLocaleString('ko-KR'); go.append(sm);
    go.onclick = () => { $('ddlg').close(); if (d.id !== cur.id) { store(); show(load(d.id)); } };
    del.textContent = '지우기'; del.onclick = async () => { if (!await ask(`"${d.title}" 문서를 지울까요?\n되돌릴 수 없습니다.`)) return; localStorage.removeItem(KEY + d.id); if (d.id === cur.id) { cur = null; const n = listDocs()[0]; show(n || blank()); } drawList(); };
    li.append(go, del); return li;
  }));
}
$('docs').onclick = () => { store(); drawList(); $('ddlg').showModal(); };
$('dclose').onclick = () => $('ddlg').close();
$('new').onclick = () => { $('ddlg').close(); store(); show(blank()); caret(page.firstChild); };
addEventListener('pagehide', store); document.addEventListener('visibilitychange', () => document.hidden && store());

const last = localStorage.getItem(KEY + 'last'); show((last && load(last)) || listDocs()[0] || blank());
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js');
navigator.storage?.persist?.();
