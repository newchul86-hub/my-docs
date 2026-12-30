// HWPX(한글 문서) 읽기·쓰기. 문서 모델:
// 문단 {type:'p', align, runs:[{text,font,size,b,i,u,s,color,bg}]}
// 표   {type:'table', cols:[px], rows:[[{r,c,rs,cs,bg,h,blocks}]]}
const HWPX = (() => {
  const U = 75; // 1px(96dpi) = 75 HWPUNIT
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>';
  const H = 'http://www.hancom.co.kr/hwpml/2011/';
  const NS = `xmlns:ha="${H}app" xmlns:hp="${H}paragraph" xmlns:hs="${H}section" xmlns:hc="${H}core" xmlns:hh="${H}head" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:opf="http://www.idpf.org/2007/opf/"`;

  // ---------- ZIP ----------
  const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
  const crc = b => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), out = [], dir = []; let off = 0;
    for (const [name, text] of files) {
      const n = enc.encode(name), d = enc.encode(text), c = crc(d);
      const common = v => { v.setUint16(2, 0x800, true); v.setUint16(6, 0, true); v.setUint16(8, 0x5021, true); v.setUint32(10, c, true); v.setUint32(14, d.length, true); v.setUint32(18, d.length, true); v.setUint16(22, n.length, true); };
      const l = new Uint8Array(30), lv = new DataView(l.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); common(new DataView(l.buffer, 4));
      const e = new Uint8Array(46), ev = new DataView(e.buffer);
      ev.setUint32(0, 0x02014b50, true); ev.setUint16(4, 20, true); ev.setUint16(6, 20, true); common(new DataView(e.buffer, 6)); ev.setUint32(42, off, true);
      out.push(l, n, d); dir.push(e, n); off += 30 + n.length + d.length;
    }
    const size = dir.reduce((a, b) => a + b.length, 0), end = new Uint8Array(22), v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, off, true);
    return new Blob([...out, ...dir, end], { type: 'application/hwp+zip' });
  }
  async function unzip(buf) {
    const v = new DataView(buf), res = {}; let p = buf.byteLength - 22;
    while (p >= 0 && v.getUint32(p, true) !== 0x06054b50) p--;
    if (p < 0) throw new Error('HWPX 파일이 아니거나 손상된 파일입니다.');
    let q = v.getUint32(p + 16, true);
    for (let i = v.getUint16(p + 10, true); i--;) {
      const m = v.getUint16(q + 10, true), cs = v.getUint32(q + 20, true), nl = v.getUint16(q + 28, true), lo = v.getUint32(q + 42, true);
      const name = new TextDecoder().decode(new Uint8Array(buf, q + 46, nl));
      const s = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true);
      if (/^Contents\/(header|section\d+)\.xml$/.test(name)) {
        const raw = new Blob([new Uint8Array(buf, s, cs)]);
        res[name] = m ? await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : await raw.text();
      } else res[name] = null;
      q += 46 + nl + v.getUint16(q + 30, true) + v.getUint16(q + 32, true);
    }
    return res;
  }

  // ---------- 저장 ----------
  function build(blocks, title) {
    const pool = () => { const m = new Map(); return { id(x) { const k = JSON.stringify(x); if (!m.has(k)) m.set(k, m.size); return m.get(k); }, all: () => [...m.keys()].map(k => JSON.parse(k)) }; };
    const fonts = pool(), chars = pool(), paras = pool(), fills = pool();
    const base = { font: '함초롬바탕', size: 10, color: '#000000' };
    const cid = r => chars.id([fonts.id(r.font || base.font), Math.round((r.size || 10) * 100), r.color || '#000000', r.bg || 'none', !!r.b, !!r.i, !!r.u, !!r.s]);
    cid(base); paras.id('JUSTIFY');
    let pid = 1, tid = 1000, plain = '';
    const run = r => `<hp:run charPrIDRef="${cid(r)}"><hp:t>${esc(r.text).replace(/\n/g, '<hp:lineBreak/>').replace(/\t/g, '<hp:tab width="4000" leader="0" type="1"/>')}</hp:t></hp:run>`;
    const para = (inner, align) => `<hp:p id="${pid++}" paraPrIDRef="${paras.id(align || 'JUSTIFY')}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">${inner}</hp:p>`;
    function table(t) {
      const w = t.cols.map(x => Math.round(x * U)), sum = a => a.reduce((x, y) => x + y, 0);
      const hs = t.rows.map(r => Math.round(Math.max(20, ...r.filter(c => c.rs === 1).map(c => c.h || 0)) * U));
      const rows = t.rows.map(row => '<hp:tr>' + row.map(c => `<hp:tc name="" header="0" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="${fills.id(c.bg || '') + 3}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${body(c.blocks)}</hp:subList><hp:cellAddr colAddr="${c.c}" rowAddr="${c.r}"/><hp:cellSpan colSpan="${c.cs}" rowSpan="${c.rs}"/><hp:cellSz width="${sum(w.slice(c.c, c.c + c.cs))}" height="${sum(hs.slice(c.r, c.r + c.rs))}"/><hp:cellMargin left="510" right="510" top="141" bottom="141"/></hp:tc>`).join('') + '</hp:tr>').join('');
      return `<hp:run charPrIDRef="0"><hp:tbl id="${tid++}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${t.rows.length}" colCnt="${w.length}" cellSpacing="0" borderFillIDRef="${fills.id('') + 3}" noAdjust="0"><hp:sz width="${sum(w)}" widthRelTo="ABSOLUTE" height="${sum(hs)}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="510" right="510" top="141" bottom="141"/>${rows}</hp:tbl><hp:t/></hp:run>`;
    }
    function body(bs) {
      const s = (bs || []).map(b => {
        if (b.type === 'table') return para(table(b), 'LEFT');
        plain += b.runs.map(r => r.text).join('') + '\r\n';
        return para(b.runs.length ? b.runs.map(run).join('') : `<hp:run charPrIDRef="${cid(b.empty || base)}"><hp:t/></hp:run>`, b.align);
      }).join('');
      return s || para('<hp:run charPrIDRef="0"><hp:t/></hp:run>');
    }
    const note = (tag, len, place, gap) => `<hp:${tag}><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="${len}" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="${gap}" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="${place}" beneathText="0"/></hp:${tag}>`;
    const sec = `<hp:run charPrIDRef="0"><hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/><hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/><hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/><hp:pagePr landscape="WIDELY" width="59528" height="84186" gutterType="LEFT_ONLY"><hp:margin header="0" footer="0" gutter="0" left="5669" right="5669" top="5669" bottom="5669"/></hp:pagePr>${note('footNotePr', -1, 'EACH_COLUMN', 283)}${note('endNotePr', 14692344, 'END_OF_DOCUMENT', 0)}${['BOTH', 'EVEN', 'ODD'].map(t => `<hp:pageBorderFill type="${t}" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>`).join('')}</hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl></hp:run>`;
    const section = `${XML}<hs:sec ${NS}>${body(blocks).replace(/(<hp:p [^>]*>)/, (m) => m + sec)}</hs:sec>`;

    const L = ['hangul', 'latin', 'hanja', 'japanese', 'other', 'symbol', 'user'], seven = n => L.map(l => `${l}="${n}"`).join(' ');
    const fl = fonts.all(), cl = chars.all(), pl = paras.all(), bl = fills.all();
    const edge = (t) => ['left', 'right', 'top', 'bottom'].map(s => `<hh:${s}Border type="${t}" width="0.12 mm" color="#000000"/>`).join('');
    const bf = (id, t, bg) => `<hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>${edge(t)}<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>${bg ? `<hc:fillBrush><hc:winBrush faceColor="${bg}" hatchColor="#999999" alpha="0"/></hc:fillBrush>` : ''}</hh:borderFill>`;
    const unit = '<hh:margin>' + ['intent', 'left', 'right', 'prev', 'next'].map(k => `<hc:${k} value="0" unit="HWPUNIT"/>`).join('') + '</hh:margin><hh:lineSpacing type="PERCENT" value="160" unit="HWPUNIT"/>';
    const header = `${XML}<hh:head ${NS} version="1.5" secCnt="1"><hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/><hh:refList><hh:fontfaces itemCnt="7">${L.map(l => `<hh:fontface lang="${l.toUpperCase()}" fontCnt="${fl.length}">${fl.map((f, i) => `<hh:font id="${i}" face="${esc(f)}" type="TTF" isEmbedded="0"/>`).join('')}</hh:fontface>`).join('')}</hh:fontfaces><hh:borderFills itemCnt="${bl.length + 2}">${bf(1, 'NONE')}${bf(2, 'NONE', 'none')}${bl.map((b, i) => bf(i + 3, 'SOLID', b)).join('')}</hh:borderFills><hh:charProperties itemCnt="${cl.length}">${cl.map(([f, sz, col, bg, b, i, u, s], n) => `<hh:charPr id="${n}" height="${sz}" textColor="${col}" shadeColor="${bg}" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="2"><hh:fontRef ${seven(f)}/><hh:ratio ${seven(100)}/><hh:spacing ${seven(0)}/><hh:relSz ${seven(100)}/><hh:offset ${seven(0)}/>${i ? '<hh:italic/>' : ''}${b ? '<hh:bold/>' : ''}<hh:underline type="${u ? 'BOTTOM' : 'NONE'}" shape="SOLID" color="${col}"/><hh:strikeout shape="${s ? 'SOLID' : 'NONE'}" color="${col}"/><hh:outline type="NONE"/><hh:shadow type="NONE" color="#C0C0C0" offsetX="10" offsetY="10"/></hh:charPr>`).join('')}</hh:charProperties><hh:tabProperties itemCnt="1"><hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/></hh:tabProperties><hh:numberings itemCnt="1"><hh:numbering id="1" start="0">${[1, 2, 3, 4, 5, 6, 7].map(l => `<hh:paraHead start="1" level="${l}" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0">^${l}.</hh:paraHead>`).join('')}</hh:numbering></hh:numberings><hh:paraProperties itemCnt="${pl.length}">${pl.map((a, i) => `<hh:paraPr id="${i}" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0"><hh:align horizontal="${a}" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/><hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="KEEP_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/><hh:autoSpacing eAsianEng="0" eAsianNum="0"/>${unit}<hh:border borderFillIDRef="2" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>`).join('')}</hh:paraProperties><hh:styles itemCnt="1"><hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/></hh:styles></hh:refList><hh:compatibleDocument targetProgram="HWP201X"><hh:layoutCompatibility/></hh:compatibleDocument><hh:docOption><hh:linkinfo path="" pageInherit="0" footnoteInherit="0"/></hh:docOption></hh:head>`;
    const ocf = 'urn:oasis:names:tc:opendocument:xmlns:';
    return zip([
      ['mimetype', 'application/hwp+zip'],
      ['version.xml', `${XML}<hv:HCFVersion xmlns:hv="${H}version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="1" buildNumber="0" os="10" xmlVersion="1.5" application="My Docs" appVersion="1.0"/>`],
      ['Contents/header.xml', header],
      ['Contents/section0.xml', section],
      ['Preview/PrvText.txt', plain.slice(0, 1000)],
      ['settings.xml', `${XML}<ha:HWPApplicationSetting xmlns:ha="${H}app"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>`],
      ['Contents/content.hpf', `${XML}<opf:package ${NS} version="" unique-identifier="" id=""><opf:metadata><opf:title>${esc(title)}</opf:title><opf:language>ko</opf:language></opf:metadata><opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/><opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/><opf:item id="settings" href="settings.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>`],
      ['META-INF/container.xml', `${XML}<ocf:container xmlns:ocf="${ocf}container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/><ocf:rootfile full-path="Preview/PrvText.txt" media-type="text/plain"/></ocf:rootfiles></ocf:container>`],
      ['META-INF/manifest.xml', `${XML}<odf:manifest xmlns:odf="${ocf}manifest:1.0"/>`],
    ]);
  }

  // ---------- 열기 ----------
  const NAMES = { pic: '그림', equation: '수식', footNote: '각주', endNote: '미주', header: '머리말', footer: '꼬리말', rect: '도형', ellipse: '도형', line: '도형', polygon: '도형', curve: '도형', container: '묶은 개체', ole: '개체', chart: '차트', video: '동영상', textart: '글맵시', hiddenComment: '숨은 설명' };
  async function parse(buf) {
    const files = await unzip(buf), lost = new Set();
    if (!files['Contents/header.xml']) throw new Error('HWPX 파일이 아닙니다. HWP 파일은 맥 한글에서 HWPX로 저장한 뒤 열어 주세요.');
    const dom = s => new DOMParser().parseFromString(s, 'application/xml');
    const kids = (e, n) => e ? [...e.children].filter(x => !n || x.localName === n) : [];
    const kid = (e, n) => kids(e, n)[0], at = (e, n) => e ? e.getAttribute(n) : null;
    const hd = dom(files['Contents/header.xml']), all = n => [...hd.getElementsByTagNameNS('*', n)];
    const map = (n, f) => Object.fromEntries(all(n).map(e => [at(e, 'id'), f(e)]));
    const face = Object.fromEntries(kids(all('fontface').find(e => at(e, 'lang') === 'HANGUL'), 'font').map(f => [at(f, 'id'), at(f, 'face')]));
    const color = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '';
    const chars = map('charPr', e => ({
      font: face[at(kid(e, 'fontRef'), 'hangul')], size: at(e, 'height') / 100, color: color(at(e, 'textColor')), bg: color(at(e, 'shadeColor')),
      b: !!kid(e, 'bold'), i: !!kid(e, 'italic'), u: at(kid(e, 'underline'), 'type') === 'BOTTOM', s: !['NONE', '3D', null].includes(at(kid(e, 'strikeout'), 'shape'))
    }));
    const paras = map('paraPr', e => at(kid(e, 'align'), 'horizontal'));
    const fills = map('borderFill', e => color(at(e.getElementsByTagNameNS('*', 'winBrush')[0], 'faceColor')));
    const text = t => [...t.childNodes].map(n => n.nodeType === 3 ? n.data : { lineBreak: '\n', tab: '\t', nbSpace: '\u00a0', fwSpace: '\u3000', hyphen: '-' }[n.localName] ?? n.textContent).join('');
    function table(t) {
      const rows = kids(t, 'tr').map(tr => kids(tr, 'tc').map(c => {
        const a = kid(c, 'cellAddr'), s = kid(c, 'cellSpan'), z = kid(c, 'cellSz');
        return { r: +at(a, 'rowAddr'), c: +at(a, 'colAddr'), rs: +at(s, 'rowSpan') || 1, cs: +at(s, 'colSpan') || 1, w: at(z, 'width') / U, h: at(z, 'height') / U, bg: fills[at(c, 'borderFillIDRef')], blocks: body(kid(c, 'subList')) };
      }));
      const n = +at(t, 'colCnt'), cols = Array(n).fill(0);
      for (const c of rows.flat().sort((a, b) => a.cs - b.cs)) {
        const zero = []; let known = 0;
        for (let i = c.c; i < c.c + c.cs; i++) cols[i] ? known += cols[i] : zero.push(i);
        zero.forEach(i => cols[i] = Math.max(12, (c.w - known) / zero.length));
      }
      return { type: 'table', cols, rows };
    }
    function body(root) {
      const out = [];
      for (const p of kids(root, 'p')) {
        const align = paras[at(p, 'paraPrIDRef')]; let cur = { type: 'p', align, runs: [] }, tables = 0;
        for (const r of kids(p, 'run')) {
          const cp = chars[at(r, 'charPrIDRef')] || {}; cur.empty = cur.empty || cp;
          for (const x of kids(r)) {
            if (x.localName === 't') { const s = text(x); if (s) cur.runs.push({ ...cp, text: s }); }
            else if (x.localName === 'tbl') { if (cur.runs.length) out.push(cur); out.push(table(x)); tables++; cur = { type: 'p', align, runs: [] }; }
            else if (x.localName === 'ctrl') kids(x).forEach(c => NAMES[c.localName] && lost.add(NAMES[c.localName]));
            else if (NAMES[x.localName]) lost.add(NAMES[x.localName]);
          }
        }
        if (cur.runs.length || !tables) out.push(cur);
      }
      return out;
    }
    const names = Object.keys(files).filter(n => /section\d+\.xml$/.test(n)).sort((a, b) => a.match(/\d+/) - b.match(/\d+/));
    return { blocks: names.flatMap(n => body(dom(files[n]).documentElement)), lost: [...lost] };
  }
  return { build, parse };
})();
