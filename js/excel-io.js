/* ExcelIO: .xlsx export, .xlsx/.xls/.csv import, and the date/amount text parsers the grid shares. */
const ExcelIO = (() => {
  const MAIN = 'รายการทั้งหมด', SUMMARY = 'สรุป', CARRY = 'ยอดยกมา', TOTAL = 'รวม';
  const HEAD = ['วันที่', 'รายการ', 'หมวดหมู่', 'รายรับ', 'รายจ่าย', 'คงเหลือ'];
  const MAX_AMOUNT = 999999999999;

  /* ---------- text parsing ---------- */
  const arabic = (v) => String(v ?? '').replace(/[๐-๙]/g, (c) => c.charCodeAt(0) - 0xe50).trim();
  const pad = (n) => String(n).padStart(2, '0');
  const MONTHS = {};
  [['มค', 'มกราคม', 'jan'], ['กพ', 'กุมภาพันธ์', 'feb'], ['มีค', 'มีนาคม', 'mar'], ['เมย', 'เมษายน', 'apr'], ['พค', 'พฤษภาคม', 'may'], ['มิย', 'มิถุนายน', 'jun'],
    ['กค', 'กรกฎาคม', 'jul'], ['สค', 'สิงหาคม', 'aug'], ['กย', 'กันยายน', 'sep'], ['ตค', 'ตุลาคม', 'oct'], ['พย', 'พฤศจิกายน', 'nov'], ['ธค', 'ธันวาคม', 'dec'],
  ].forEach((names, i) => names.forEach((n) => { MONTHS[n] = i + 1; }));

  const fullYear = (text, fallback) => {
    if (!text) return fallback;
    const y = Number(text);
    if (text.length === 2) {
      /* 69 means 2569, 26 means 2026: whichever reading is closer to now */
      const now = Number(Store.today().slice(0, 4));
      const be = 1957 + y, ce = 2000 + y;
      return Math.abs(be - now) <= Math.abs(ce - now) ? be : ce;
    }
    return y >= 2400 ? y - 543 : y;
  };
  const makeDate = (y, m, d) => {
    const s = `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
    return Store.isDate(s) ? s : null;
  };
  /* Day-first text to 'YYYY-MM-DD', or null. `year` fills in for "25/12". */
  const parseDate = (v, year = Number(Store.today().slice(0, 4))) => {
    const s = arabic(v);
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ]+\d{1,2}:.*)?$/.exec(s);
    if (m) return makeDate(fullYear(m[1]), +m[2], +m[3]);
    m = /^(\d{1,2})\s*[-/. ]\s*(\d{1,2})(?:\s*[-/. ]\s*(\d{4}|\d{2}))?(?:[T ]+\d{1,2}:.*)?$/.exec(s);
    if (m) return makeDate(fullYear(m[3], year), +m[2], +m[1]);
    m = /^(\d{1,2})[\s-]*([^\d\s-]+(?:\s*[^\d\s-]+)?)[\s-]*(\d{4}|\d{2})?$/.exec(s);
    if (m) {
      const name = m[2].replace(/[.\s,]/g, '').toLowerCase();
      const mo = MONTHS[name] || (/^[a-z]{3,}$/.test(name) && MONTHS[name.slice(0, 3)]);
      if (mo) return makeDate(fullYear(m[3], year), mo, +m[1]);
    }
    return null;
  };
  const fmtDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d}/${m}/${y + 543}`; };

  /* + - * / ( ) only: a small recursive-descent parser, NaN on anything else */
  const calc = (text) => {
    const s = text.replace(/[,\s฿]/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
    if (!s || s.length > 200) return NaN;
    let i = 0;
    const factor = () => {
      if (s[i] === '-') { i++; return -factor(); }
      if (s[i] === '+') { i++; return factor(); }
      if (s[i] === '(') { i++; const v = sum(); if (s[i] !== ')') return NaN; i++; return v; }
      const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (!m) return NaN;
      i += m[0].length;
      return Number(m[0]);
    };
    const product = () => {
      let v = factor();
      while (s[i] === '*' || s[i] === '/') v = s[i++] === '*' ? v * factor() : v / factor();
      return v;
    };
    const sum = () => {
      let v = product();
      while (s[i] === '+' || s[i] === '-') v = s[i++] === '+' ? v + product() : v - product();
      return v;
    };
    const v = sum();
    return i === s.length && Number.isFinite(v) ? v : NaN;
  };
  /* Number to 2 decimals, null when blank, NaN when unreadable */
  const parseAmount = (v) => {
    if (typeof v === 'number') return Math.round(v * 100) / 100;
    const s = arabic(v);
    if (!s || /^[-–—−]$/.test(s)) return null;
    const paren = /^\((.+)\)$/.exec(s);
    const n = s[0] === '=' ? calc(s.slice(1)) : paren ? -App.parseMoney(paren[1]) : App.parseMoney(s.replace(/\s*(บาท|thb)\.?$/i, ''));
    return Math.abs(n) > MAX_AMOUNT ? NaN : Math.round(n * 100) / 100;
  };

  /* ---------- export ---------- */
  /* Excel day number, computed in UTC so no time zone can move it by a day. */
  const toSerial = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    const n = Date.UTC(y, m - 1, d) / 864e5 + 25569;
    return n < 61 ? n - 1 : n;
  };
  const fromSerial = (n, d1904) => {
    let days = Math.floor(n) + (d1904 ? 1462 : 0);
    if (days < 60) days += 1;
    const d = new Date((days - 25569) * 864e5);
    if (Number.isNaN(d.getTime())) return null;
    const y = d.getUTCFullYear();
    return makeDate(y >= 2400 ? y - 543 : y, d.getUTCMonth() + 1, d.getUTCDate());
  };

  const DATE_FMT = '[$-1070000]d/m/yyyy', MONTH_FMT = '[$-107041E]mmmm yyyy', MONEY_FMT = '#,##0.00;[Red]-#,##0.00';
  const FONT = 'Tahoma';
  const line = { style: 'thin', color: { rgb: 'D5DBF5' } };
  const border = { top: line, bottom: line, left: line, right: line };
  const style = ({ fill, color = '121A3E', bold = false, size = 11, align, wrap, z } = {}) => ({
    font: { name: FONT, sz: size, bold, color: { rgb: color } },
    alignment: { vertical: 'center', ...(align && { horizontal: align }), ...(wrap && { wrapText: true }) },
    border,
    ...(fill && { fill: { patternType: 'solid', fgColor: { rgb: fill } } }),
    ...(z && { numFmt: z }),
  });
  const S = {
    head: style({ fill: '2742F0', color: 'FFFFFF', bold: true, align: 'center' }),
    date: style({ align: 'center', z: DATE_FMT }),
    text: style({}),
    in: style({ fill: 'EBFBF5', color: '00704F', z: MONEY_FMT }),
    out: style({ fill: 'FFF1F1', color: 'B52233', z: MONEY_FMT }),
    bal: style({ bold: true, z: MONEY_FMT }),
    carry: style({ fill: 'EEF1FF' }),
    carryBal: style({ fill: 'EEF1FF', bold: true, z: MONEY_FMT }),
    total: style({ fill: 'FFC72E', bold: true }),
    totalNum: style({ fill: 'FFC72E', bold: true, z: MONEY_FMT }),
    title: { font: { name: FONT, sz: 16, bold: true, color: { rgb: '2742F0' } }, alignment: { vertical: 'center' } },
    month: style({ align: 'left', z: MONTH_FMT }),
  };
  const str = (v, s) => ({ t: 's', v: String(v), s });
  const num = (v, s) => ({ t: 'n', v, s, ...(s.numFmt && { z: s.numFmt }) });
  const fx = (f, v, s) => ({ ...num(v, s), f });
  /* written as an empty <v>, which polish() removes: the library drops styled blank cells */
  const blank = (s) => ({ t: 'n', v: '', s });

  const toSheet = (rows, widths, heights = {}) => {
    const ws = {};
    let cols = 1;
    rows.forEach((row, r) => row.forEach((cell, c) => {
      if (!cell) return;
      cols = Math.max(cols, c + 1);
      ws[XLSX.utils.encode_cell({ r, c })] = cell;
    }));
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(rows.length, 1) - 1, c: cols - 1 } });
    ws['!cols'] = widths.map((wch) => ({ wch }));
    ws['!rows'] = rows.map((_, r) => ({ hpt: heights[r] || 21 }));
    return ws;
  };

  /* One ledger: header, carry row, records, total. Same cell addresses as the on-screen grid. */
  const ledger = (sum, carryCell) => {
    const rows = [HEAD.map((h) => str(h, S.head))];
    rows.push([blank(S.carry), str(CARRY, S.carry), blank(S.carry), blank(S.carry), blank(S.carry), carryCell]);
    for (const t of sum.rows) {
      const n = rows.length + 1;
      rows.push([
        num(toSerial(t.date), S.date), str(t.note, S.text), str(t.cat, S.text),
        t.type === 'in' ? num(t.amt, S.in) : blank(S.in),
        t.type === 'out' ? num(t.amt, S.out) : blank(S.out),
        fx(`F${n - 1}+D${n}-E${n}`, t.bal, S.bal),
      ]);
    }
    const last = rows.length, n = last + 1;
    rows.push([blank(S.total), str(TOTAL, S.total), blank(S.total),
      fx(`SUM(D2:D${last})`, sum.income, S.totalNum), fx(`SUM(E2:E${last})`, sum.expense, S.totalNum),
      fx(`F2+D${n}-E${n}`, sum.close, S.totalNum)]);
    const ws = toSheet(rows, [13, 36, 20, 16, 16, 18], { 0: 26, [last]: 26 });
    if (last > 2) ws['!autofilter'] = { ref: `A1:F${last}` };
    return { ws, last };
  };

  const summarySheet = (all, months, last) => {
    const R = (c) => `'${MAIN}'!$${c}$2:$${c}$${last}`;
    const T = (c) => `'${MAIN}'!${c}${last + 1}`;
    const rows = [
      [{ t: 's', v: 'สรุปบัญชีรายรับรายจ่าย', s: S.title }],
      [],
      [str(CARRY, S.carry), fx(`'${MAIN}'!F2`, all.carry, S.carryBal)],
      [str('รวมรายรับ', S.text), fx(T('D'), all.income, S.in)],
      [str('รวมรายจ่าย', S.text), fx(T('E'), all.expense, S.out)],
      [str('คงเหลือ', S.total), fx('B3+B4-B5', all.close, S.totalNum)],
      [],
      ['เดือน', CARRY, 'รายรับ', 'รายจ่าย', 'รับลบจ่าย', 'คงเหลือสิ้นเดือน'].map((h) => str(h, S.head)),
    ];
    const first = rows.length + 1;
    months.forEach(({ m, sum }, i) => {
      const n = rows.length + 1;
      const inMonth = (c) => `SUMIFS(${R(c)},${R('A')},">="&A${n},${R('A')},"<"&EDATE(A${n},1))`;
      rows.push([
        num(toSerial(m + '-01'), S.month), fx(i ? `F${n - 1}` : 'B3', sum.carry, S.bal),
        fx(inMonth('D'), sum.income, S.in), fx(inMonth('E'), sum.expense, S.out),
        fx(`C${n}-D${n}`, sum.net, S.bal), fx(`B${n}+E${n}`, sum.close, S.bal),
      ]);
    });
    if (months.length) {
      const n = rows.length;
      rows.push([str(TOTAL, S.total), blank(S.total), fx(`SUM(C${first}:C${n})`, all.income, S.totalNum),
        fx(`SUM(D${first}:D${n})`, all.expense, S.totalNum), fx(`C${n + 1}-D${n + 1}`, all.net, S.totalNum), fx(`F${n}`, all.close, S.totalNum)]);
    }
    for (const [type, title, col] of [['out', 'รายจ่ายตามหมวดหมู่', 'E'], ['in', 'รายรับตามหมวดหมู่', 'D']]) {
      const totals = new Map();
      for (const t of all.rows) if (t.type === type) totals.set(t.cat, (totals.get(t.cat) || 0) + Math.round(t.amt * 100));
      if (!totals.size) continue;
      rows.push([], [str(title, S.head), str('จำนวนเงิน', S.head)]);
      for (const [cat, c] of [...totals].sort((a, b) => b[1] - a[1])) {
        const n = rows.length + 1;
        /* EXACT, not SUMIF: a category such as "*" or ">5" must not act as a pattern */
        rows.push([str(cat, S.text), fx(`SUMPRODUCT(--EXACT(${R('C')},A${n}),${R(col)})`, c / 100, S[type])]);
      }
    }
    return toSheet(rows, [26, 18, 16, 16, 16, 20], { 0: 30, 7: 26 });
  };

  const workbook = () => {
    const wb = XLSX.utils.book_new();
    wb.Props = { Title: 'บัญชีรายรับรายจ่าย' };
    const all = Store.summary('all');
    const main = ledger(all, num(all.carry, S.carryBal));
    const months = [...new Set(all.rows.map((t) => t.date.slice(0, 7)))].map((m) => ({ m, sum: Store.summary(m) }));
    XLSX.utils.book_append_sheet(wb, main.ws, MAIN);
    XLSX.utils.book_append_sheet(wb, summarySheet(all, months, main.last), SUMMARY);
    let before = `'${MAIN}'!F2`;
    for (const { m, sum } of months) {
      const name = App.thMonth(m);
      const s = ledger(sum, fx(before, sum.carry, S.carryBal));
      XLSX.utils.book_append_sheet(wb, s.ws, name);
      before = `'${name}'!F${s.last + 1}`;
    }
    return wb;
  };
  /* What the library cannot write itself: truly blank styled cells, frozen header, fit to page width. */
  const polish = (wb, bytes) => {
    const zip = XLSX.CFB.read(bytes, { type: 'array' });
    const pane = (y) => `<pane ySplit="${y}" topLeftCell="A${y + 1}" activePane="bottomLeft" state="frozen"/>`;
    wb.SheetNames.forEach((name, i) => {
      const file = XLSX.CFB.find(zip, `/xl/worksheets/sheet${i + 1}.xml`);
      const xml = new TextDecoder().decode(new Uint8Array(file.content))
        .replace(/ t="n"><v><\/v><\/c>|><v><\/v><\/c>/g, '/>')
        .replace(/<sheetView([^>]*)\/>/, (all, attrs) => (name === SUMMARY ? all : `<sheetView${attrs}>${pane(1)}</sheetView>`))
        .replace('<dimension ', '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ')
        .replace(/(<ignoredErrors|<\/worksheet>)/, '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>$1');
      file.content = new TextEncoder().encode(xml);
      file.size = file.content.length;
    });
    return new Uint8Array(XLSX.CFB.write(zip, { type: 'array', fileType: 'zip', compression: true }));
  };
  const toBytes = () => {
    const wb = workbook();
    return polish(wb, new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true, bookSST: true })));
  };
  const toBlob = () => new Blob([toBytes()],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const exportFile = () => App.saveFile(`บัญชีรายรับรายจ่าย-${Store.today()}.xlsx`, toBlob());

  /* ---------- import ---------- */
  /* An Error whose message is ready to show to the user */
  const fail = (msg) => Object.assign(new Error(msg), { friendly: true });

  const decodeText = (bytes) => {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-874').decode(bytes); }
  };
  const openBook = (bytes) => {
    if (!bytes.length) throw fail('ไฟล์นี้ว่างเปล่า');
    const zip = bytes[0] === 0x50 && bytes[1] === 0x4b, ole = bytes[0] === 0xd0 && bytes[1] === 0xcf;
    try {
      /* raw keeps CSV dates as typed; otherwise 5/12 would be read the American way */
      return zip || ole ? XLSX.read(bytes, { type: 'array' }) : XLSX.read(decodeText(bytes), { type: 'string', raw: true });
    } catch (e) {
      throw fail(/password/i.test(e.message) ? 'ไฟล์นี้ใส่รหัสผ่านไว้ ให้เอารหัสออกใน Excel ก่อนแล้วลองใหม่' : 'เปิดไฟล์นี้ไม่ได้ ไฟล์อาจเสียหรือไม่ใช่ไฟล์ Excel / CSV');
    }
  };

  /* [{n: sheet row number, c: [values]}], only rows that hold something */
  const sheetRows = (ws) => {
    const rows = new Map();
    for (const k of Object.keys(ws)) {
      if (k[0] === '!') continue;
      const cell = ws[k], v = cell.t === 'e' ? '#ERR' : cell.v;
      if (v == null || v === '' || cell.t === 'z') continue;
      const { r, c } = XLSX.utils.decode_cell(k);
      if (!rows.has(r)) rows.set(r, { n: r + 1, c: [] });
      rows.get(r).c[c] = v;
    }
    return [...rows.values()].sort((a, b) => a.n - b.n);
  };

  const WORDS = {
    date: ['วันที่', 'วันเดือนปี', 'วดป', 'วัน', 'date', 'transactiondate', 'day'],
    bal: ['คงเหลือ', 'ยอดคงเหลือ', 'balance'],
    in: ['รายรับ', 'รับ', 'เงินเข้า', 'รายได้', 'ฝาก', 'income', 'credit', 'deposit', 'in'],
    out: ['รายจ่าย', 'จ่าย', 'เงินออก', 'ค่าใช้จ่าย', 'ถอน', 'expense', 'expenses', 'debit', 'withdrawal', 'out'],
    cat: ['หมวดหมู่', 'หมวด', 'category'],
    type: ['ประเภท', 'ชนิด', 'type'],
    amount: ['จำนวนเงิน', 'จำนวน', 'ยอดเงิน', 'amount'],
    note: ['รายการ', 'รายละเอียด', 'คำอธิบาย', 'บันทึก', 'หมายเหตุ', 'note', 'notes', 'description', 'details', 'detail', 'memo', 'item'],
  };
  const norm = (v) => String(v).toLowerCase().replace(/\(.*?\)|[\s./_:*-]/g, '');
  const headerOf = (cells) => {
    const map = {};
    const put = (k, i) => { if (map[k] === undefined) map[k] = i; };
    cells.forEach((v, i) => {
      if (typeof v !== 'string') return;
      const h = norm(v);
      const exact = Object.keys(WORDS).find((k) => WORDS[k].includes(h));
      if (exact) return put(exact, i);
      if (h.length > 24) return;
      const near = Object.keys(WORDS).filter((k) => WORDS[k].some((w) => w.length > 3 && h.includes(w)));
      if (near.includes('in') && near.includes('out')) return;
      if (near.length) put(near[0], i);
    });
    if (map.date === undefined || (map.in === undefined && map.out === undefined && map.amount === undefined)) return null;
    /* a lone "ประเภท" beside รายรับ/รายจ่าย columns is a category */
    if (map.amount === undefined && map.cat === undefined && map.type !== undefined) { map.cat = map.type; delete map.type; }
    return map;
  };
  const findHeader = (rows) => {
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const map = headerOf(rows[i].c);
      if (map) return { i, map };
    }
    return null;
  };

  const IS_CARRY = /^(ยอด|เงิน|คงเหลือ)*(ยกมา|ยกไป)|^(opening|brought forward|balance b\/?f)/i;
  const IS_TOTAL = /^(ยอด)?รวม(ยอด|เงิน|ทั้งหมด|ทั้งสิ้น|สุทธิ|รายรับ|รายจ่าย|เดือน.*)*\s*:?$|^(grand |sub)?total\b|^sum$/i;
  const typeOf = (v) => {
    const s = String(v ?? '').trim().toLowerCase();
    if (/จ่าย|ออก|ถอน|expense|debit|withdraw|^out$|^dr\.?$|^-$/.test(s)) return 'out';
    if (/รับ|เข้า|ฝาก|รายได้|income|credit|deposit|^in$|^cr\.?$|^\+$/.test(s)) return 'in';
    return null;
  };

  const readRows = (rows, { i, map }, { own, d1904 }) => {
    const out = { records: [], opening: null, skipped: [], filledDates: 0, guessed: 0 };
    const body = rows.slice(i + 1);
    const signed = map.amount !== undefined && body.some((r) => parseAmount(r.c[map.amount]) < 0);
    let prev = null;
    for (const { n, c } of body) {
      const at = (k) => (map[k] === undefined ? undefined : c[map[k]]);
      const rawDate = at('date'), texts = c.filter((v) => typeof v === 'string').map((v) => v.trim());
      const date = rawDate == null ? null : typeof rawDate === 'number' ? fromSerial(rawDate, d1904) : parseDate(rawDate);
      const skip = (why) => out.skipped.push({ row: n, why });
      if (!date && texts.some((t) => IS_TOTAL.test(t))) continue;
      if (own ? !date && texts[0] === CARRY : texts.some((t) => IS_CARRY.test(t)) && !parseAmount(at('in')) && !parseAmount(at('out'))) {
        const v = parseAmount(at('bal') ?? at('amount'));
        if (out.opening === null && !out.records.length && Number.isFinite(v)) out.opening = v;
        continue;
      }
      const amounts = [];
      if (map.amount !== undefined && map.in === undefined && map.out === undefined) {
        const v = parseAmount(at('amount'));
        if (v === null) { skip('ไม่มีจำนวนเงิน'); continue; }
        if (Number.isNaN(v)) { skip('อ่านจำนวนเงินไม่ได้'); continue; }
        let type = typeOf(at('type'));
        if (!type && signed) type = v < 0 ? 'out' : 'in';
        if (!type) { type = Store.CATS.in.includes(String(at('cat') ?? '').trim()) ? 'in' : 'out'; out.guessed++; }
        amounts.push([type, Math.abs(v)]);
      } else {
        const vin = parseAmount(at('in')), vout = parseAmount(at('out'));
        if (Number.isNaN(vin) || Number.isNaN(vout) || vin < 0) { skip('อ่านจำนวนเงินไม่ได้'); continue; }
        if (vin || (own && vin === 0)) amounts.push(['in', vin]);
        if (vout || (own && vout === 0)) amounts.push(['out', Math.abs(vout)]);
      }
      if (!own && amounts.every(([, a]) => !a)) { skip('ไม่มีจำนวนเงิน'); continue; }
      if (!amounts.length) { skip('ไม่มีจำนวนเงิน'); continue; }
      let day = date;
      if (!day && rawDate == null && prev && !own) { day = prev; out.filledDates++; }
      if (!day) { skip(rawDate == null ? 'ไม่มีวันที่' : 'อ่านวันที่ไม่ได้'); continue; }
      prev = day;
      const text = (k) => String(at(k) ?? '').trim();
      for (const [type, amt] of amounts) out.records.push({ date: day, type, cat: text('cat'), note: text('note'), amt });
    }
    return out;
  };

  /* File -> {records, opening, skipped, sheet, otherSheets, ...}; throws an Error with a Thai message. */
  const read = async (file) => {
    let bytes;
    try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { throw fail('อ่านไฟล์นี้ไม่ได้ ลองเลือกไฟล์ใหม่อีกครั้ง'); }
    const wb = openBook(bytes);
    const d1904 = !!wb.Workbook?.WBProps?.date1904;
    const names = wb.SheetNames.includes(MAIN) ? [MAIN, ...wb.SheetNames.filter((n) => n !== MAIN)] : wb.SheetNames;
    for (const name of names) {
      const rows = sheetRows(wb.Sheets[name] || {});
      const head = findHeader(rows);
      if (!head) continue;
      const own = name === MAIN && HEAD.every((h, c) => rows[head.i].c[c] === h);
      return { ...readRows(rows, head, { own, d1904 }), own, sheet: name, otherSheets: own ? 0 : wb.SheetNames.length - 1 };
    }
    throw fail('ไม่พบหัวตารางในไฟล์นี้ ต้องมีคอลัมน์ "วันที่" และ "รายรับ" / "รายจ่าย" หรือ "จำนวนเงิน"');
  };

  return { HEAD, CARRY, TOTAL, MAX_AMOUNT, parseDate, fmtDate, parseAmount, workbook, toBlob, exportFile, read };
})();
