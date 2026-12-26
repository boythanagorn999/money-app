/* Page 2: a spreadsheet over the same Store records. Rows are windowed, so only the visible ones exist in the DOM. */
{
  const { $ } = App;
  const { HEAD, CARRY, TOTAL } = ExcelIO;
  const LETTERS = 'ABCDEF';
  const DATE = 0, NOTE = 1, CAT = 2, IN = 3, OUT = 4, BAL = 5;
  const BLANKS = 12;
  const MSG = {
    date: 'อ่านวันที่ไม่ได้ พิมพ์แบบ 25/12/2569',
    amount: 'ใส่ตัวเลข เช่น 1,250 หรือสูตร =120+35*2',
    positive: 'จำนวนเงินต้องมากกว่า 0',
    noDate: 'ทุกรายการต้องมีวันที่',
    locked: 'ช่องนี้คำนวณให้เอง แก้ไม่ได้',
    carry: 'ยอดยกมาแก้ได้ที่แผ่น "ทุกเดือน" ช่อง F2',
  };
  const ICONS = {
    out: '<path d="M12 15V4m0 0L8 8m4-4 4 4M5 14v5h14v-5"/>',
    in: '<path d="M12 4v11m0 0 4-4m-4 4-4-4M5 14v5h14v-5"/>',
    add: '<path d="M4 5h16v5H4zM12 13v7m-3.500-3.500h7"/>',
    del: '<path d="M4 5h16v5H4zM9 14l6 6m0-6-6 6"/>',
    copy: '<path d="M9 9h10v11H9zM5 15V4h10"/>',
    ok: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
    no: '<path d="m6 6 12 12M18 6 6 18"/>',
    find: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
    down: '<path d="m7 10 5 5 5-5"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

  let el = {};
  let ready = false;

  /* ---------- model: row 0 = carry, 1..R = records, then draft rows ---------- */
  let sheet = null, sum = null, recs = [], rowOfId = new Map();
  const draftSheets = new Map();
  let draftLog = [];
  let drafts = [];
  const isBlank = (d) => !d.date && !d.note && !d.cat;
  const newDraft = () => ({ date: '', note: '', cat: '' });

  const padDrafts = () => {
    let used = drafts.length;
    while (used && isBlank(drafts[used - 1])) used--;
    drafts.length = Math.min(drafts.length, used + BLANKS);
    while (drafts.length < used + BLANKS) drafts.push(newDraft());
  };
  const lastRow = () => recs.length + drafts.length;
  const draftIndex = (r) => r - recs.length - 1;
  const isRec = (r) => r >= 1 && r <= recs.length;
  const isDraft = (r) => r > recs.length;
  const keyOf = (r) => (r === 0 ? 'open' : isRec(r) ? 'r:' + recs[r - 1].id : 'd:' + draftIndex(r));
  const rowOf = (key) => {
    if (key === 'open') return 0;
    if (key.startsWith('d:')) return Math.min(recs.length + 1 + Number(key.slice(2)), lastRow());
    return rowOfId.get(key.slice(2)) ?? -1;
  };
  const defaultDate = () => {
    const now = Store.today();
    if (sheet === 'all' || now.startsWith(sheet)) return now;
    return recs.length ? recs[recs.length - 1].date : sheet + '-01';
  };

  const readModel = () => {
    sheet = App.month();
    sum = Store.summary(sheet);
    recs = sum.rows;
    rowOfId = new Map(recs.map((t, i) => [t.id, i + 1]));
    if (!draftSheets.has(sheet)) draftSheets.set(sheet, []);
    drafts = draftSheets.get(sheet);
    padDrafts();
  };

  const canEdit = (r, c) => (r === 0 ? c === BAL && sheet === 'all' : c !== BAL);
  const plain = (n) => String(Math.round(n * 100) / 100);
  /* what the editor and the clipboard get */
  const raw = (r, c) => {
    if (r === 0) return c === BAL ? plain(sum.carry) : c === NOTE ? CARRY : '';
    if (isRec(r)) {
      const t = recs[r - 1];
      if (c === DATE) return ExcelIO.fmtDate(t.date);
      if (c === NOTE) return t.note;
      if (c === CAT) return t.cat;
      if (c === BAL) return plain(t.bal);
      return (c === IN) === (t.type === 'in') ? plain(t.amt) : '';
    }
    const d = drafts[draftIndex(r)];
    if (!d) return '';
    return c === DATE ? (d.date && ExcelIO.fmtDate(d.date)) : c === NOTE ? d.note : c === CAT ? d.cat : '';
  };
  const shown = (r, c) => {
    const v = raw(r, c);
    return c >= IN && v !== '' ? App.money(Number(v)) : v;
  };
  const barText = (r, c) => (c === BAL && isRec(r) ? `=F${r + 1}+D${r + 2}-E${r + 2}` : raw(r, c));
  const numberAt = (r, c) => { const v = c >= IN ? raw(r, c) : ''; return v === '' ? null : Number(v); };

  /* ---------- selection ---------- */
  const sel = { ar: 1, ac: 0, r: 1, c: 0, whole: false, ak: null, k: null };
  let tabFrom = null;
  const box = () => ({
    r1: Math.min(sel.ar, sel.r), r2: Math.max(sel.ar, sel.r),
    c1: sel.whole ? 0 : Math.min(sel.ac, sel.c), c2: sel.whole ? BAL : Math.max(sel.ac, sel.c),
  });
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const select = (r, c, { extend = false, whole = false, reveal = true } = {}) => {
    r = clamp(r, 0, lastRow()); c = clamp(c, 0, BAL);
    sel.r = r; sel.c = c; sel.k = keyOf(r);
    if (!extend) { sel.ar = r; sel.ac = c; sel.ak = sel.k; }
    sel.whole = whole;
    if (reveal) ensureVisible(r, c);
    paint();
  };
  const selectRange = (r1, c1, r2, c2, whole = false) => {
    select(r1, c1, { whole, reveal: false });
    select(r2, c2, { extend: true, whole, reveal: false });
  };
  const resolveSelection = () => {
    const keep = (k, r) => { const at = k ? rowOf(k) : -1; return at >= 0 ? at : clamp(r, 0, lastRow()); };
    sel.r = keep(sel.k, sel.r); sel.ar = keep(sel.ak, sel.ar);
    sel.k = keyOf(sel.r); sel.ak = keyOf(sel.ar);
  };

  /* ---------- geometry and windowed rows ---------- */
  let RH = 36, HH = 72, FH = 56, colX = [], colW = [];
  const pool = new Map();
  const measure = () => {
    const css = getComputedStyle(el.grid);
    RH = parseFloat(css.getPropertyValue('--rh')) || 36;
    HH = el.head.offsetHeight; FH = el.foot.offsetHeight;
    const cells = [...el.letters.children];
    colX = cells.slice(1).map((n) => n.offsetLeft);
    colW = cells.slice(1).map((n) => n.offsetWidth);
  };
  const ensureVisible = (r, c) => {
    const g = el.grid, top = r * RH, h = g.clientHeight - HH - FH;
    if (top < g.scrollTop) g.scrollTop = top;
    else if (top + RH > g.scrollTop + h) g.scrollTop = top + RH - h;
    const left = colX[c] - colX[0], w = g.clientWidth - colX[0];
    if (left < g.scrollLeft) g.scrollLeft = left;
    else if (left + colW[c] > g.scrollLeft + w) g.scrollLeft = Math.min(left, left + colW[c] - w);
  };

  const makeRow = () => {
    const row = document.createElement('div');
    row.className = 'xr'; row.setAttribute('role', 'row');
    for (let c = -1; c <= BAL; c++) {
      const cell = document.createElement('div');
      cell.className = c < 0 ? 'xn' : 'xc c' + c;
      cell.setAttribute('role', c < 0 ? 'rowheader' : 'gridcell');
      cell.setAttribute('aria-colindex', c + 2);
      row.append(cell);
    }
    return row;
  };
  const setAttr = (n, k, v) => { if (n.getAttribute(k) !== v) n.setAttribute(k, v); };
  const setClass = (n, v) => { if (n.className !== v) n.className = v; };
  const setText = (n, v) => { if (n.textContent !== v) n.textContent = v; };

  const fillRow = (row, r, b) => {
    const open = r === 0, draft = isDraft(r), ghost = draft && draftIndex(r) === firstBlank() && isBlank(drafts[draftIndex(r)]);
    row._r = r;
    row.style.top = r * RH + 'px';
    setAttr(row, 'aria-rowindex', String(r + 3));
    setClass(row, 'xr' + (open ? ' open' : draft ? ' draft' : '') + (ghost ? ' ghost' : ''));
    const picked = r >= b.r1 && r <= b.r2;
    const hit = hits.rows.has(r);
    [...row.children].forEach((cell, i) => {
      const c = i - 1;
      if (c < 0) {
        setText(cell, String(r + 2));
        setClass(cell, 'xn' + (picked ? ' on' : '') + (picked && sel.whole ? ' whole' : ''));
        return;
      }
      const text = shown(r, c);
      setText(cell, ghost && c === NOTE && !text ? 'พิมพ์รายการใหม่ที่นี่' : text);
      const on = picked && c >= b.c1 && c <= b.c2;
      let cls = 'xc c' + c;
      if (on) cls += ' sel';
      if (hit && hits.test(r, c)) cls += ' hit';
      if (c === BAL && isRec(r) && recs[r - 1].bal < 0) cls += ' neg';
      setClass(cell, cls);
      cell.id = `x-${r}-${c}`;
      setAttr(cell, 'aria-selected', String(on));
      setAttr(cell, 'aria-readonly', String(!canEdit(r, c)));
    });
  };
  const firstBlank = () => drafts.findIndex(isBlank);

  const paintRows = () => {
    const g = el.grid;
    const first = Math.max(0, Math.floor(g.scrollTop / RH) - 6);
    const last = Math.min(lastRow(), Math.ceil((g.scrollTop + g.clientHeight) / RH) + 6);
    const spare = [];
    for (const [r, row] of pool) if (r < first || r > last) { spare.push(row); pool.delete(r); }
    const b = box();
    for (let r = first; r <= last; r++) {
      let row = pool.get(r);
      if (!row) {
        row = spare.pop() || makeRow();
        pool.set(r, row);
        if (!row.parentNode) el.body.append(row);
      }
      fillRow(row, r, b);
    }
    spare.forEach((row) => row.remove());
  };

  const place = (node, r1, c1, r2 = r1, c2 = c1) => {
    node.style.top = r1 * RH + 'px'; node.style.left = colX[c1] + 'px';
    node.style.width = colX[c2] + colW[c2] - colX[c1] + 'px';
    node.style.height = (r2 - r1 + 1) * RH + 'px';
  };
  /* selection, name box, formula bar, status: everything that depends on where the user is */
  const paint = () => {
    paintRows();
    const b = box();
    place(el.range, b.r1, b.c1, b.r2, b.c2);
    el.range.hidden = b.r1 === b.r2 && b.c1 === b.c2;
    place(el.active, sel.r, sel.c);
    el.active.hidden = sel.whole;
    el.drop.hidden = !!edit || sel.whole || sel.c !== CAT || !canEdit(sel.r, CAT);
    el.drop.style.top = sel.r * RH + 'px';
    el.drop.style.left = colX[CAT] + colW[CAT] - RH + 'px';
    [...el.letters.children].forEach((n, i) => setClass(n, i ? (i - 1 >= b.c1 && i - 1 <= b.c2 ? 'on' : '') : 'corner'));
    setAttr(el.grid, 'aria-activedescendant', `x-${sel.r}-${sel.c}`);

    if (document.activeElement !== el.name) {
      const one = LETTERS[sel.c] + (sel.r + 2);
      el.name.value = sel.whole ? `${b.r1 + 2}:${b.r2 + 2}` : b.r1 === b.r2 && b.c1 === b.c2 ? one : `${LETTERS[b.c1]}${b.r1 + 2}:${LETTERS[b.c2]}${b.r2 + 2}`;
    }
    if (!edit) {
      el.fx.value = barText(sel.r, sel.c);
      el.fx.readOnly = !canEdit(sel.r, sel.c);
      el.fx.inputMode = sel.c >= IN ? 'decimal' : 'text';
    }
    el.fxBtns.hidden = !edit;
    el.del.disabled = !deletable(b);
    paintStatus(b);
  };
  const deletable = (b) => {
    for (let r = b.r1; r <= b.r2; r++) if (isRec(r) || (isDraft(r) && !isBlank(drafts[draftIndex(r)]))) return true;
    return false;
  };
  const part = (label, v) => { const s = document.createElement('span'), t = document.createElement('b'); t.textContent = v; s.append(label + ' ', t); return s; };
  const paintStatus = (b) => {
    const one = b.r1 === b.r2 && b.c1 === b.c2;
    if (one) {
      const n = document.createElement('span');
      n.textContent = `${recs.length.toLocaleString('en-US')} รายการในแผ่นนี้`;
      const bal = part('คงเหลือ', App.money(sum.close));
      bal.className = 'only-narrow';
      el.stats.replaceChildren(n, bal);
      return;
    }
    let cents = 0, nums = 0, filled = 0;
    for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) {
      if (raw(r, c) !== '') filled++;
      const n = numberAt(r, c);
      if (n !== null) { cents += Math.round(n * 100); nums++; }
    }
    el.stats.replaceChildren(...(nums ? [part('ผลรวม', App.money(cents / 100))] : []), part('จำนวน', filled.toLocaleString('en-US')),
      ...(nums ? [part('เฉลี่ย', App.money(cents / 100 / nums))] : []));
  };

  /* ---------- inline messages ---------- */
  let tipTimer;
  const showTip = (text, r = sel.r, c = sel.c) => {
    el.tip.textContent = text; el.tip.hidden = false;
    const w = el.wrap.getBoundingClientRect(), g = el.grid;
    const y = HH + r * RH - g.scrollTop, x = colX[c] - (c < 0 ? 0 : g.scrollLeft);
    const below = y + RH + 6 + el.tip.offsetHeight < g.clientHeight - FH;
    el.tip.style.top = (below ? y + RH + 6 : Math.max(4, y - el.tip.offsetHeight - 6)) + 'px';
    el.tip.style.left = clamp(x, 6, Math.max(6, w.width - el.tip.offsetWidth - 6)) + 'px';
    clearTimeout(tipTimer);
    tipTimer = setTimeout(hideTip, 5000);
  };
  const hideTip = () => { el.tip.hidden = true; };

  /* ---------- editing ---------- */
  /* {key, c, raw, src: 'cell'|'fx', quick}; quick = started by typing, so arrows leave the cell */
  let edit = null;
  const lockedTip = (r, c) => showTip(r === 0 ? (c === BAL ? MSG.carry : 'แถวนี้คือยอดยกมา') : MSG.locked, r, c);

  const startEdit = ({ text, src = 'cell', quick = false } = {}) => {
    const { r, c } = sel;
    if (!canEdit(r, c)) { lockedTip(r, c); return false; }
    hideTip();
    const was = raw(r, c);
    select(r, c);
    edit = { key: keyOf(r), c, raw: was, src, quick };
    el.ed.className = 'xed c' + c;
    el.ed.inputMode = c >= IN ? 'decimal' : 'text';
    el.ed.value = text ?? was;
    el.fx.value = el.ed.value;
    setAttr(el.ed, 'aria-label', `แก้ไขช่อง ${LETTERS[c]}${r + 2} ${HEAD[c]}`);
    place(el.ed, r, c);
    el.ed.hidden = false;
    if (src === 'cell') { el.ed.focus({ preventScroll: true }); if (text === undefined) el.ed.select(); }
    paint();
    if (c === CAT) openList(text !== undefined);
    return true;
  };
  const endEdit = () => {
    edit = null;
    el.ed.hidden = true;
    closeList();
  };
  const cancelEdit = () => { endEdit(); hideTip(); focusGrid(); paint(); };
  const focusGrid = () => el.grid.focus({ preventScroll: true });

  /* text -> {patch} | {error} */
  const parseCell = (r, c, text) => {
    const v = text.trim();
    if (r === 0) {
      const n = ExcelIO.parseAmount(v);
      return Number.isNaN(n) ? { error: MSG.amount } : { opening: n ?? 0 };
    }
    if (c === DATE) {
      if (!v) return isRec(r) ? { error: MSG.noDate } : { patch: { date: '' } };
      const date = ExcelIO.parseDate(v, sheet === 'all' ? undefined : Number(sheet.slice(0, 4)));
      return date ? { patch: { date } } : { error: MSG.date };
    }
    if (c === NOTE) return { patch: { note: v.slice(0, 200) } };
    if (c === CAT) return { patch: { cat: v.slice(0, 60) } };
    const n = ExcelIO.parseAmount(v);
    if (Number.isNaN(n)) return { error: MSG.amount };
    const type = c === IN ? 'in' : 'out';
    if (n < 0) return { error: MSG.positive };
    if (!n) {
      if (isRec(r)) return recs[r - 1].type === type ? { patch: { amt: 0 } } : { patch: {} };
      return v ? { error: MSG.positive } : { patch: {} };
    }
    return { patch: amountPatch(type, n, isRec(r) ? recs[r - 1].cat : drafts[draftIndex(r)].cat) };
  };
  const defaultCat = (type) => Store.CATS[type][Store.CATS[type].length - 1];
  const amountPatch = (type, amt, cat) => ({ type, amt, ...(cat === defaultCat(type === 'in' ? 'out' : 'in') && { cat: defaultCat(type) }) });

  const logDrafts = () => { draftLog.push({ sheet, rows: JSON.stringify(drafts) }); if (draftLog.length > 50) draftLog.shift(); };
  const toRecord = (d) => ({ date: d.date || defaultDate(), type: d.type, cat: d.cat, note: d.note, amt: d.amt });
  const tellMoved = (date) => {
    if (sheet !== 'all' && !date.startsWith(sheet)) App.toast(`รายการนี้อยู่ในแผ่น ${App.thMonth(date.slice(0, 7), false)}`, { undo: true });
  };

  /* Writes one parsed cell. Returns the id of a record it touched, and `made` when a draft row became one. */
  const applyCell = (r, parsed) => {
    if (r === 0) {
      const wasSample = Store.isSample();
      Store.setOpening(parsed.opening);
      if (wasSample && !Store.isSample()) App.toast('ล้างข้อมูลตัวอย่างแล้ว เริ่มจากยอดยกมาของคุณ', { undo: true });
      return {};
    }
    if (isRec(r)) {
      const { id } = recs[r - 1];
      if (Object.keys(parsed.patch).length) Store.update(id, parsed.patch);
      if (parsed.patch.date) tellMoved(parsed.patch.date);
      return { id };
    }
    const k = draftIndex(r), next = { ...drafts[k], ...parsed.patch };
    if (next.amt) {
      const rec = toRecord(next), wasSample = Store.isSample();
      drafts.splice(k, 1);
      const id = Store.add(rec);
      if (wasSample) App.toast('บันทึกรายการแรกของคุณแล้ว ข้อมูลตัวอย่างถูกล้างออก', { undo: true });
      else tellMoved(rec.date);
      return { id, made: true, k };
    }
    logDrafts();
    drafts[k] = next;
    padDrafts();
    return {};
  };

  /* move: 'down' | 'up' | 'right' | 'left' | null. False when the text is invalid and the editor stays open. */
  const commit = (move = null) => {
    if (!edit) return true;
    const { key, c } = edit, r = rowOf(key), text = el.ed.value;
    let done = {};
    if (r >= 0 && text !== edit.raw) {
      const parsed = parseCell(r, c, text);
      if (parsed.error) {
        showTip(parsed.error, r, c);
        return false;
      }
      endEdit();
      done = applyCell(r, parsed);
      refresh();
    } else endEdit();
    hideTip();
    if (move) {
      focusGrid();
      let at = done.made ? rowOf('r:' + done.id) : rowOf(key);
      const jumped = !done.made && at !== r;
      if (move === 'down') {
        const col = tabFrom ?? c;
        tabFrom = null;
        if (done.made) select(rowOf('d:' + done.k), col);
        else select(jumped && at >= 0 ? at : at + 1, jumped ? c : col);
      } else if (move === 'up') select((at < 0 ? r : at) - 1, c);
      else {
        /* the new record may live in another month's sheet: carry on in the next empty row */
        if (at < 0) at = done.made ? rowOf('d:' + done.k) : r;
        select(at, c, { reveal: false });
        step(move === 'right' ? 1 : -1);
      }
    } else paint();
    return true;
  };
  /* Before anything outside the cell acts: an invalid cell keeps its text and takes the focus back. */
  const settle = () => {
    if (commit()) return true;
    el.ed.focus({ preventScroll: true });
    return false;
  };
  /* Tab order skips the read-only balance column */
  const step = (d) => {
    if (tabFrom === null && d > 0) tabFrom = sel.c;
    let r = sel.r, c = sel.c + d;
    if (c > OUT) { c = 0; r++; tabFrom = 0; }
    if (c < 0) { c = OUT; r--; }
    if (r < 0) { r = 0; c = 0; }
    select(r, c);
  };

  /* ---------- category list ---------- */
  let listAt = -1;
  const openList = (filter = false) => {
    if (!edit || edit.c !== CAT) return;
    const r = rowOf(edit.key);
    const { CATS } = Store;
    const all = isRec(r) ? CATS[recs[r - 1].type] : [...CATS.out, ...CATS.in];
    const used = [...new Set(recs.filter((t) => !isRec(r) || t.type === recs[r - 1].type).map((t) => t.cat))];
    const q = filter ? el.ed.value.trim().toLowerCase() : '';
    const items = [...new Set([...all, ...used])].filter((x) => x.toLowerCase().includes(q)).slice(0, 40);
    listAt = -1;
    el.list.replaceChildren(...items.map((x, i) => {
      const o = document.createElement('div');
      o.id = 'x-opt-' + i; o.className = 'opt'; o.textContent = x;
      o.setAttribute('role', 'option'); o.setAttribute('aria-selected', 'false');
      return o;
    }));
    el.list.hidden = !items.length;
    setAttr(el.ed, 'aria-expanded', String(!!items.length));
    el.ed.removeAttribute('aria-activedescendant');
    placeList();
  };
  const placeList = () => {
    if (el.list.hidden || !edit) return;
    const g = el.grid, y = HH + rowOf(edit.key) * RH - g.scrollTop, x = colX[CAT] - g.scrollLeft;
    const below = g.clientHeight - y - RH - 8, above = y - 8;
    const up = below < 180 && above > below;
    el.list.style.maxHeight = Math.max(100, Math.min(280, up ? above : below)) + 'px';
    el.list.style.left = clamp(x, 4, Math.max(4, g.clientWidth - el.list.offsetWidth - 4)) + 'px';
    el.list.style.top = (up ? y - el.list.offsetHeight - 2 : y + RH + 2) + 'px';
  };
  const closeList = () => { el.list.hidden = true; listAt = -1; setAttr(el.ed, 'aria-expanded', 'false'); el.ed.removeAttribute('aria-activedescendant'); };
  const moveList = (d) => {
    const items = [...el.list.children];
    listAt = (listAt + d + items.length + (listAt < 0 && d < 0 ? 1 : 0)) % items.length;
    items.forEach((n, i) => setAttr(n, 'aria-selected', String(i === listAt)));
    items[listAt].scrollIntoView({ block: 'nearest' });
    setAttr(el.ed, 'aria-activedescendant', items[listAt].id);
    el.ed.value = el.fx.value = items[listAt].textContent;
  };

  /* ---------- bulk changes: paste, clear, delete ---------- */
  /* patches: Map(id -> patch); adds: records. One undo step, except on sample data. Returns ids of all touched rows. */
  const bulk = (patches, adds) => {
    const before = Store.rows();
    if (!patches.size && !adds.length) return [];
    if (patches.size === 1 && !adds.length) { const [[id, p]] = patches; Store.update(id, p); return [id]; }
    const ids = [...patches.keys()];
    if (Store.isSample() && !adds.length) { ids.forEach((id) => Store.update(id, patches.get(id))); return ids; }
    /* On sample data only the rows the user pasted survive, together with the new ones. */
    const kept = Store.isSample() ? before.filter((t) => patches.has(t.id)) : patches.size ? before : [];
    const list = [...kept.map((t) => ({ ...t, ...patches.get(t.id) })), ...adds];
    const old = new Set(before.map((t) => t.id));
    Store.importMany(list, patches.size && !Store.isSample() ? { mode: 'replace', opening: Store.opening() } : {});
    const fresh = Store.rows().filter((t) => !old.has(t.id)).sort((a, b) => a.ts - b.ts);
    return fresh.filter((_, i) => i >= kept.length || patches.has(kept[i].id)).map((t) => t.id);
  };

  const deleteRows = () => {
    const b = box(), ids = [], gone = new Set();
    for (let r = b.r1; r <= b.r2; r++) {
      if (isRec(r)) ids.push(recs[r - 1].id);
      else if (isDraft(r) && !isBlank(drafts[draftIndex(r)])) gone.add(draftIndex(r));
    }
    if (!ids.length && !gone.size) return;
    if (gone.size) { logDrafts(); drafts.splice(0, drafts.length, ...drafts.filter((_, i) => !gone.has(i))); padDrafts(); }
    if (ids.length) Store.remove(ids);
    refresh();
    select(b.r1, sel.c, { whole: false });
    App.toast(`ลบแล้ว ${(ids.length + gone.size).toLocaleString('en-US')} แถว`, { undo: ids.length > 0 });
  };

  const clearCells = () => {
    if (sel.whole) return deleteRows();
    const b = box(), patches = new Map();
    let datesKept = 0, locked = 0, changedDrafts = false, opening = false;
    for (let r = b.r1; r <= b.r2; r++) {
      const patch = {};
      for (let c = b.c1; c <= b.c2; c++) {
        if (!canEdit(r, c)) { locked++; continue; }
        if (raw(r, c) === '') continue;
        if (r === 0) opening = true;
        else if (c === NOTE) patch.note = '';
        else if (c === CAT) patch.cat = '';
        else if (c === DATE) { if (isRec(r)) datesKept++; else patch.date = ''; }
        else patch.amt = 0;
      }
      if (!Object.keys(patch).length) continue;
      if (isRec(r)) patches.set(recs[r - 1].id, patch);
      else { if (!changedDrafts) logDrafts(); changedDrafts = true; Object.assign(drafts[draftIndex(r)], patch); }
    }
    if (opening && !patches.size) applyCell(0, { opening: 0 });
    const many = patches.size > 1;
    bulk(patches, []);
    refresh();
    selectRange(b.r1, b.c1, b.r2, b.c2);
    if (datesKept) showTip(MSG.noDate, b.r1, b.c1);
    else if (locked && !patches.size && !changedDrafts && !opening) lockedTip(sel.r, sel.c);
    if (many) App.toast(`ล้างข้อมูลแล้ว ${patches.size} แถว`, { undo: !Store.isSample() });
  };

  const undo = () => {
    const last = draftLog.pop();
    if (last) {
      draftSheets.set(last.sheet, JSON.parse(last.rows));
      if (last.sheet !== sheet) App.setMonth(last.sheet); else refresh();
    } else if (!Store.undo()) showTip('ไม่มีอะไรให้เลิกทำแล้ว');
  };

  /* ---------- clipboard ---------- */
  const quote = (v) => {
    /* the leading ' stops Excel from running a note such as "=1+1" as a formula */
    const s = /^[=+@]|^-(?!\d)/.test(v) ? "'" + v : v;
    return /[\t\n\r"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  /* ISO dates: the one form every Excel language setting turns into a real date */
  const clip = (r, c) => {
    if (c === DATE) return isRec(r) ? recs[r - 1].date : isDraft(r) ? drafts[draftIndex(r)].date : '';
    return c >= IN ? raw(r, c) : quote(raw(r, c));
  };
  const rangeText = ({ r1, r2, c1, c2 }) => {
    const lines = [];
    for (let r = r1; r <= r2; r++) {
      const cells = [];
      for (let c = c1; c <= c2; c++) cells.push(clip(r, c));
      lines.push(cells.join('\t'));
    }
    return lines.join('\r\n');
  };
  const wholeTable = () => [HEAD.join('\t'), rangeText({ r1: 0, r2: recs.length, c1: 0, c2: BAL }),
    ['', TOTAL, '', plain(sum.income), plain(sum.expense), plain(sum.close)].join('\t')].join('\r\n');

  let forced = null;
  const copyAll = async () => {
    const text = wholeTable();
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      focusGrid();
      forced = text;
      try { ok = document.execCommand('copy') && forced === null; } catch { ok = false; }
      forced = null;
    }
    App.toast(ok ? `คัดลอกแล้ว ${recs.length.toLocaleString('en-US')} รายการ เปิด Excel แล้วกดวางได้เลย` : 'คัดลอกไม่ได้ ให้คลิกมุมซ้ายบนของตาราง แล้วกด Ctrl+C');
  };

  const parseTSV = (text) => {
    const rows = [[]];
    let i = 0;
    while (i <= text.length) {
      let v = '';
      if (text[i] === '"') {
        const m = /^"((?:[^"]|"")*)"(?=[\t\r\n]|$)/.exec(text.slice(i, i + 5000));
        if (m) { v = m[1].replace(/""/g, '"'); i += m[0].length; }
      }
      while (i < text.length && !/[\t\r\n]/.test(text[i])) v += text[i++];
      rows[rows.length - 1].push(v.replace(/^'(?=[=+@-])/, ''));
      if (i >= text.length) break;
      if (text[i] === '\t') { i++; continue; }
      if (text[i] === '\r' && text[i + 1] === '\n') i++;
      i++;
      if (i >= text.length) break;
      rows.push([]);
    }
    return rows;
  };

  const paste = (text) => {
    let m = parseTSV(text);
    const b = box();
    /* our own copied table: leave out its header, carry and total rows */
    m = m.filter((c) => !(c[0]?.trim() === HEAD[0] && c.length > 1) && !(!c[0]?.trim() && [CARRY, TOTAL].includes(c[1]?.trim())));
    if (!m.length || m.every((c) => c.every((v) => !v.trim()))) return;
    if (b.r1 === 0 && m.length === 1 && m[0].length === 1) {
      if (b.c1 !== BAL || !canEdit(0, BAL)) return lockedTip(0, b.c1);
      const p = parseCell(0, BAL, m[0][0]);
      if (p.error) return showTip(p.error, 0, BAL);
      applyCell(0, p); refresh();
      return undefined;
    }
    if (b.c1 === BAL) return lockedTip(b.r1, BAL);
    if (m.length === 1 && m[0].length === 1 && (b.r2 > b.r1 || b.c2 > b.c1)) {
      m = Array.from({ length: b.r2 - b.r1 + 1 }, () => Array(b.c2 - b.c1 + 1).fill(m[0][0]));
    }
    const top = Math.max(1, b.r1), year = sheet === 'all' ? undefined : Number(sheet.slice(0, 4));
    const patches = new Map(), merged = drafts.map((d) => ({ ...d })), adds = [];
    let bad = 0, touched = 0;
    m.forEach((cells, i) => {
      const r = top + i, v = {};
      cells.forEach((x, j) => { if (b.c1 + j < BAL) v[b.c1 + j] = x.trim(); });
      if (!Object.values(v).some(Boolean) && !isRec(r)) return;
      const patch = {};
      if (v[DATE]) { const d = ExcelIO.parseDate(v[DATE], year); if (d) patch.date = d; else bad++; }
      if (v[NOTE] !== undefined) patch.note = v[NOTE].slice(0, 200);
      if (v[CAT]) patch.cat = v[CAT].slice(0, 60);
      const nin = ExcelIO.parseAmount(v[IN]), nout = Math.abs(ExcelIO.parseAmount(v[OUT]) ?? 0);
      if (Number.isNaN(nin) || nin < 0) bad++;
      if (Number.isNaN(nout)) bad++;
      touched++;
      const hasIn = nin > 0, hasOut = nout > 0;
      if (isRec(r)) {
        const t = recs[r - 1];
        if (hasIn && hasOut) bad++;
        if (hasIn || hasOut) Object.assign(patch, amountPatch(hasIn ? 'in' : 'out', hasIn ? nin : nout, patch.cat ?? t.cat));
        if (Object.keys(patch).length) patches.set(t.id, patch);
        return;
      }
      const k = draftIndex(r);
      while (merged.length <= k) merged.push(newDraft());
      Object.assign(merged[k], patch);
      if (!hasIn && !hasOut) return;
      const made = [];
      if (hasIn) made.push(toRecord({ ...merged[k], ...amountPatch('in', nin, merged[k].cat) }));
      if (hasOut) made.push(toRecord({ ...merged[k], ...amountPatch('out', nout, merged[k].cat) }));
      adds.push(...made);
      merged[k].used = true;
    });
    const wasSample = Store.isSample();
    const storeChange = patches.size + adds.length > 0;
    if (!storeChange) logDrafts();
    drafts.splice(0, drafts.length, ...merged.filter((d) => !d.used));
    padDrafts();
    const ids = bulk(patches, adds);
    refresh();
    const rows = ids.map((id) => rowOf('r:' + id)).filter((r) => r >= 0).sort((x, y) => x - y);
    const c2 = Math.min(OUT, b.c1 + Math.max(...m.map((c) => c.length)) - 1);
    if (rows.length && rows[rows.length - 1] - rows[0] === rows.length - 1) selectRange(rows[0], b.c1, rows[rows.length - 1], c2);
    else if (rows.length) select(rows[0], b.c1);
    else if (!storeChange) selectRange(top, b.c1, top + m.length - 1, c2);
    if (rows.length) ensureVisible(rows[0], b.c1);
    const away = ids.length - rows.length;
    App.toast([`วางแล้ว ${touched.toLocaleString('en-US')} แถว`, bad && `อ่านไม่ได้ ${bad} ช่อง จึงข้ามไป`, away > 0 && `${away} รายการอยู่ในแผ่นเดือนอื่น`,
      wasSample && adds.length && 'ข้อมูลตัวอย่างถูกล้างออก'].filter(Boolean).join(' · '), { undo: storeChange && !(wasSample && !adds.length && patches.size > 1) });
    return undefined;
  };

  /* ---------- search ---------- */
  const hits = { q: '', rows: new Set(), order: [], at: -1, test: () => false };
  const find = () => {
    const q = el.find.value.trim().toLowerCase();
    hits.q = q;
    const match = (r, c) => {
      if (raw(r, c) === '') return false;
      return shown(r, c).toLowerCase().includes(q) || (c >= IN && raw(r, c).includes(q.replace(/,/g, '')));
    };
    hits.test = (r, c) => q !== '' && c !== BAL && match(r, c);
    hits.order = [];
    if (q) for (let r = 1; r <= recs.length; r++) for (let c = 0; c < BAL; c++) if (match(r, c)) hits.order.push([r, c]);
    hits.rows = new Set(hits.order.map(([r]) => r));
    if (hits.at >= hits.order.length) hits.at = -1;
    el.count.textContent = !q ? '' : !hits.order.length ? 'ไม่พบ' : `${hits.at + 1 || hits.order.length}${hits.at >= 0 ? '/' + hits.order.length : ' ช่อง'}`;
  };
  const nextHit = (d) => {
    if (!hits.order.length) return;
    hits.at = (hits.at + d + hits.order.length + (hits.at < 0 && d < 0 ? 1 : 0)) % hits.order.length;
    const [r, c] = hits.order[hits.at];
    find();
    select(r, c);
  };

  /* ---------- import ---------- */
  const importFile = async (file) => {
    let d;
    try { d = await ExcelIO.read(file); } catch (e) {
      App.toast(e.friendly ? e.message : 'อ่านไฟล์นี้ไม่ได้ ไฟล์อาจเสียหรือไม่ใช่ไฟล์ Excel / CSV');
      return;
    }
    const n = d.records.length, count = (x) => x.toLocaleString('en-US');
    const rowsOf = (list) => list.slice(0, 5).map((s) => `แถว ${s.row} (${s.why})`).join(', ') + (list.length > 5 ? ' และอื่น ๆ' : '');
    const skipped = d.skipped.length ? `ข้าม ${count(d.skipped.length)} แถวที่ใช้ไม่ได้: ${rowsOf(d.skipped)}` : '';
    if (!n && d.opening === null) { App.toast(skipped ? `ไม่มีรายการให้นำเข้า ${skipped}` : 'ไฟล์นี้ไม่มีรายการให้นำเข้า'); return; }
    const fresh = Store.isSample() || (!Store.rows().length && !Store.opening());
    const sig = (t) => [t.date, t.type, t.note, t.amt].join('\u0001');
    const have = fresh ? new Set() : new Set(Store.rows().map(sig));
    const same = d.records.filter((t) => have.has(sig(t))).length;
    const total = (k) => App.baht(d.records.reduce((s, t) => s + (t.type === k ? Math.round(t.amt * 100) : 0), 0) / 100);
    const body = [
      `รายรับรวม ${total('in')} รายจ่ายรวม ${total('out')}`,
      d.opening !== null && `ยอดยกมา ${App.baht(d.opening)}${fresh ? '' : ' (ใช้เฉพาะเมื่อแทนที่ทั้งหมด)'}`,
      d.opening === null && !fresh && Store.opening() && 'ไฟล์นี้ไม่มียอดยกมา ถ้าแทนที่ทั้งหมด ยอดยกมาจะเป็น 0',
      skipped,
      d.filledDates && `${count(d.filledDates)} แถวไม่มีวันที่ จึงใช้วันที่ของแถวก่อนหน้า`,
      d.guessed && `${count(d.guessed)} แถวไม่ได้บอกว่ารับหรือจ่าย จึงเดาจากหมวดหมู่ ที่เหลือนับเป็นรายจ่าย`,
      d.otherSheets && `อ่านเฉพาะแผ่น "${d.sheet}" ในไฟล์นี้ยังมีอีก ${d.otherSheets} แผ่น`,
      same && `มี ${count(same)} รายการที่เหมือนกับของเดิม ถ้าเพิ่มต่อท้ายจะซ้ำ`,
    ].filter(Boolean).join(' · ');
    const mode = await App.ask(`พบ ${count(n)} รายการในไฟล์`, body, fresh ? [{ label: 'นำเข้า', value: 'replace' }]
      : [{ label: 'เพิ่มต่อท้าย', value: 'append' }, { label: 'แทนที่ทั้งหมด', value: 'replace', kind: 'danger' }]);
    if (!mode) return;
    const added = Store.importMany(d.records, { mode, ...(mode === 'replace' && d.opening !== null && { opening: d.opening }) });
    if (added && !Store.summary(App.month()).rows.length) App.setMonth('all');
    App.toast(`นำเข้าแล้ว ${count(added)} รายการ${d.skipped.length ? ` ข้าม ${count(d.skipped.length)} แถว` : ''}`, { undo: true });
  };

  /* ---------- sheet tabs ---------- */
  let tabsKey = '';
  const paintTabs = () => {
    const list = ['all', ...Store.months()], key = list.join();
    if (key !== tabsKey) {
      tabsKey = key;
      const had = el.tabs.contains(document.activeElement);
      el.tabs.replaceChildren(...list.map((m) => {
        const b = document.createElement('button');
        b.type = 'button'; b.dataset.m = m; b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'xGrid');
        b.textContent = App.thMonth(m, false);
        if (m !== 'all') b.title = App.thMonth(m);
        return b;
      }));
      if (had) [...el.tabs.children].find((b) => b.dataset.m === sheet)?.focus({ preventScroll: true });
    }
    for (const b of el.tabs.children) {
      const on = b.dataset.m === sheet;
      setAttr(b, 'aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && el.tabs.dataset.on !== sheet) {
        el.tabs.dataset.on = sheet;
        el.tabs.scrollLeft = b.offsetLeft - (el.tabs.clientWidth - b.offsetWidth) / 2;
      }
    }
  };

  /* ---------- render ---------- */
  const refresh = () => {
    const before = sheet;
    if (edit && App.month() !== before) endEdit();
    readModel();
    const switched = before !== sheet;
    if (switched) {
      Object.assign(sel, { ar: 1, r: 1, ac: 0, c: 0, whole: false, ak: null, k: null });
      tabFrom = null; hits.at = -1; hideTip();
    }
    resolveSelection();
    if (edit && rowOf(edit.key) < 0) endEdit();
    el.body.style.height = (lastRow() + 1) * RH + 'px';
    measure();
    el.body.style.height = (lastRow() + 1) * RH + 'px';
    if (switched) { el.grid.scrollTop = 0; el.grid.scrollLeft = 0; }
    find();
    setAttr(el.grid, 'aria-rowcount', String(lastRow() + 4));
    setAttr(el.grid, 'aria-label', `ตารางรายรับรายจ่าย ${App.thMonth(sheet)}`);
    setText(el.sumIn, App.money(sum.income));
    setText(el.sumOut, App.money(sum.expense));
    setText(el.sumBal, App.money(sum.close));
    el.sumBal.classList.toggle('neg', sum.close < 0);
    if (edit) { place(el.ed, rowOf(edit.key), edit.c); placeList(); }
    paintTabs();
    paint();
  };

  /* ---------- events ---------- */
  const hitTest = (e) => {
    const b = el.body.getBoundingClientRect();
    const y = e.clientY - b.top, x = e.clientX - b.left;
    const r = clamp(Math.floor(y / RH), 0, lastRow());
    const c = colX.findIndex((left, i) => x >= left && x < left + colW[i]);
    return { r, c: c >= 0 ? c : x < colX[0] ? 0 : BAL };
  };
  /* The same grid position after a commit may have re-sorted the rows */
  const commitThen = (r) => {
    const key = isRec(r) ? keyOf(r) : null;
    if (!settle()) return -1;
    const at = key ? rowOf(key) : r;
    return at >= 0 ? at : r;
  };

  const bindPointer = () => {
    const g = el.grid;
    let drag = null, touch = false, blocked = false, lastTap = null;
    const inBody = (t) => t.closest('.xc, .xn') && el.body.contains(t);
    g.addEventListener('pointerdown', (e) => {
      touch = e.pointerType === 'touch'; blocked = false;
      if (touch || e.button !== 0 || !inBody(e.target)) return;
      const whole = !!e.target.closest('.xn');
      let { r, c } = hitTest(e);
      r = commitThen(r);
      if (r < 0) { blocked = true; return; }
      tabFrom = null; hideTip();
      select(r, whole ? 0 : c, { extend: e.shiftKey, whole, reveal: !whole });
      drag = { whole };
      g.setPointerCapture(e.pointerId);
    });
    /* an invalid cell keeps its editor open, as in Excel */
    g.addEventListener('mousedown', (e) => { if (blocked) e.preventDefault(); });
    g.addEventListener('pointermove', (e) => {
      if (!drag || edit) return;
      const { r, c } = hitTest(e);
      if (r !== sel.r || (!drag.whole && c !== sel.c)) select(r, drag.whole ? 0 : c, { extend: true, whole: drag.whole });
    });
    const stop = () => { drag = null; };
    g.addEventListener('pointerup', stop);
    g.addEventListener('pointercancel', stop);
    g.addEventListener('dblclick', (e) => {
      if (touch || edit || sel.whole || e.target.closest('.xh, .xf')) return;
      startEdit();
    });
    g.addEventListener('click', (e) => {
      const letter = e.target.closest('.xl > div');
      if (letter) {
        if (!settle()) return;
        const c = [...el.letters.children].indexOf(letter) - 1;
        if (c < 0) selectRange(0, 0, lastRow(), BAL, true); else selectRange(0, c, recs.length, c);
        return;
      }
      if (!touch || !inBody(e.target)) return;
      const whole = !!e.target.closest('.xn');
      let { r, c } = hitTest(e);
      r = commitThen(r);
      if (r < 0) return;
      const now = Date.now(), again = !whole && lastTap && now - lastTap.t < 450 && lastTap.r === r && lastTap.c === c;
      lastTap = { r, c, t: now };
      tabFrom = null; hideTip();
      select(r, whole ? 0 : c, { whole });
      if (again) startEdit(); else focusGrid();
    });
    g.addEventListener('scroll', () => { paintRows(); placeList(); if (!el.tip.hidden && !edit) hideTip(); }, { passive: true });
    el.drop.addEventListener('mousedown', (e) => e.preventDefault());
    el.drop.addEventListener('click', (e) => { e.stopPropagation(); startEdit(); });
    el.list.addEventListener('mousedown', (e) => e.preventDefault());
    el.list.addEventListener('click', (e) => {
      const o = e.target.closest('.opt');
      if (o && edit) { el.ed.value = o.textContent; commit('right'); }
    });
  };

  const onGridKey = (e) => {
    if (e.target !== el.grid) return;
    if (edit && !settle()) { e.preventDefault(); return; }
    const mod = e.ctrlKey || e.metaKey, { key } = e;
    const go = (r, c) => { e.preventDefault(); tabFrom = null; hideTip(); select(r, c, { extend: e.shiftKey, whole: e.shiftKey && sel.whole }); };
    const page = Math.max(1, Math.floor((el.grid.clientHeight - HH - FH) / RH) - 1);
    if (key === 'Escape') { leaving = true; hideTip(); select(sel.r, sel.c); return; }
    if (key === 'Tab') {
      /* Esc then Tab leaves the grid, so keyboard users are never trapped */
      if (leaving) { leaving = false; return; }
      e.preventDefault(); hideTip(); step(e.shiftKey ? -1 : 1);
      return;
    }
    if (key !== 'Shift') leaving = false;
    if (key === 'ArrowDown') go(mod ? (sel.r < recs.length ? recs.length : lastRow()) : sel.r + 1, sel.c);
    else if (key === 'ArrowUp') go(mod ? (sel.r > recs.length + 1 ? recs.length : 0) : sel.r - 1, sel.c);
    else if (key === 'ArrowLeft') go(sel.r, mod ? 0 : sel.c - 1);
    else if (key === 'ArrowRight') go(sel.r, mod ? BAL : sel.c + 1);
    else if (key === 'PageDown') go(sel.r + page, sel.c);
    else if (key === 'PageUp') go(sel.r - page, sel.c);
    else if (key === 'Home') go(mod ? 0 : sel.r, 0);
    else if (key === 'End') go(mod ? recs.length : sel.r, BAL);
    else if (key === 'Enter') { e.preventDefault(); const c = tabFrom ?? sel.c; tabFrom = null; select(sel.r + (e.shiftKey ? -1 : 1), c); }
    else if (key === 'F2') { e.preventDefault(); if (!sel.whole) startEdit(); }
    else if (key === 'Delete') { e.preventDefault(); clearCells(); }
    else if (key === 'Backspace') { e.preventDefault(); if (sel.whole) deleteRows(); else startEdit({ text: '', quick: true }); }
    else if (mod && !e.altKey && e.code === 'KeyZ' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (mod && !e.altKey && e.code === 'KeyA') { e.preventDefault(); selectRange(0, 0, lastRow(), BAL, true); }
    else if (!mod && !e.altKey && (key.length === 1 || key === 'Process' || key === 'Dead' || e.keyCode === 229) && !sel.whole) {
      /* focus moves before the browser inserts the character, so it (or the IME) lands in the editor */
      if (!startEdit({ text: '', quick: true })) e.preventDefault();
    }
  };
  let leaving = false;

  const onEditKey = (e) => {
    if (!edit) return;
    if (e.isComposing) return;
    const { key } = e, stop = () => { e.preventDefault(); e.stopPropagation(); };
    const list = !el.list.hidden;
    if (key === 'Enter') { stop(); commit(e.shiftKey ? 'up' : 'down'); }
    else if (key === 'Tab') { stop(); commit(e.shiftKey ? 'left' : 'right'); }
    else if (key === 'Escape') { stop(); cancelEdit(); }
    else if (list && (key === 'ArrowDown' || key === 'ArrowUp')) { stop(); moveList(key === 'ArrowDown' ? 1 : -1); }
    else if (key === 'ArrowDown' && edit.c === CAT && e.altKey) { stop(); openList(); }
    else if (edit.quick && edit.src === 'cell' && /^Arrow/.test(key) && !e.shiftKey) { stop(); commit({ ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' }[key]); }
    else e.stopPropagation();
  };

  const bindEditors = () => {
    const { ed, fx } = el;
    ed.addEventListener('keydown', onEditKey);
    fx.addEventListener('keydown', onEditKey);
    ed.addEventListener('input', () => { fx.value = ed.value; hideTip(); if (edit?.c === CAT) openList(true); });
    fx.addEventListener('input', () => { if (!edit) return; ed.value = fx.value; hideTip(); if (edit.c === CAT) openList(true); });
    ed.addEventListener('focus', () => { if (edit) edit.src = 'cell'; });
    fx.addEventListener('focus', () => {
      if (edit) { edit.src = 'fx'; edit.quick = false; return; }
      if (sel.whole) select(sel.r, sel.c);
      if (canEdit(sel.r, sel.c)) startEdit({ src: 'fx' });
    });
    /* read-only cells: say why instead of silently ignoring the tap */
    fx.addEventListener('click', () => { if (!edit) lockedTip(sel.r, sel.c); });
    const blur = (e) => {
      if (!edit || e.relatedTarget === ed || e.relatedTarget === fx || document.activeElement === e.target) return;
      commit();
    };
    ed.addEventListener('blur', blur);
    fx.addEventListener('blur', blur);
    el.fxBtns.addEventListener('mousedown', (e) => e.preventDefault());
    $('#xOk').onclick = () => commit('down');
    $('#xNo').onclick = cancelEdit;

    el.name.addEventListener('focus', () => el.name.select());
    el.name.addEventListener('blur', () => paint());
    el.name.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { focusGrid(); return; }
      if (e.key !== 'Enter' || !settle()) return;
      const m = /^([A-F])(\d+)$/i.exec(el.name.value.trim());
      focusGrid();
      if (m) select(Number(m[2]) - 2, LETTERS.indexOf(m[1].toUpperCase())); else paint();
    });
  };

  const bindClipboard = () => {
    const mine = () => document.activeElement === el.grid && !edit;
    const give = (e) => {
      if (forced !== null) { e.clipboardData.setData('text/plain', forced); forced = null; e.preventDefault(); return true; }
      if (!mine()) return false;
      e.clipboardData.setData('text/plain', rangeText(box()));
      e.preventDefault();
      return true;
    };
    document.addEventListener('copy', give);
    document.addEventListener('cut', (e) => { if (give(e)) clearCells(); });
    document.addEventListener('paste', (e) => {
      if (!mine()) return;
      e.preventDefault();
      paste(e.clipboardData.getData('text/plain').replace(/\u0000/g, ''));
    });
  };

  const init = () => {
    const btn = (id, ic, label, cls = 'ghost') => `<button id="${id}" class="btn ${cls}" type="button">${icon(ic)}<span>${label}</span></button>`;
    const cells = (list, role, first) => first + list.map((t, i) => `<div role="${role}" aria-colindex="${i + 2}" class="c${i}">${t}</div>`).join('');
    $('#page-excel').innerHTML = `
<div class="xbar">
  ${btn('xExport', 'out', 'ส่งออก Excel', 'mint')}${btn('xImport', 'in', 'นำเข้า Excel', 'sun')}
  ${btn('xAdd', 'add', 'เพิ่มแถว')}${btn('xDel', 'del', 'ลบแถว')}${btn('xCopy', 'copy', 'คัดลอกทั้งตาราง')}
  <label class="xfind">${icon('find')}<input id="xFind" type="search" placeholder="ค้นหาในแผ่นนี้" aria-label="ค้นหาในแผ่นนี้" autocomplete="off" enterkeyhint="search"><span id="xCount" role="status"></span></label>
  <input id="xFile" type="file" accept=".xlsx,.xls,.csv" hidden>
</div>
<div class="xbook">
  <div class="xfx">
    <input id="xName" aria-label="ช่องที่เลือก พิมพ์ชื่อช่องเพื่อไปที่ช่องนั้น" autocomplete="off" spellcheck="false">
    <i aria-hidden="true">fx</i>
    <input id="xFx" aria-label="แถบสูตร แก้ค่าของช่องที่เลือก" autocomplete="off" spellcheck="false" enterkeyhint="done">
    <span id="xFxBtns" hidden><button id="xOk" type="button" aria-label="ตกลง">${icon('ok')}</button><button id="xNo" type="button" aria-label="ยกเลิก">${icon('no')}</button></span>
  </div>
  <div class="xwrap">
    <div id="xGrid" role="grid" tabindex="0" aria-multiselectable="true" aria-colcount="7" aria-describedby="xHelp">
      <div class="xin" role="presentation">
        <div class="xh" role="rowgroup">
          <div class="xl" role="row" aria-rowindex="1">${cells([...LETTERS], 'columnheader', '<div class="corner" role="columnheader" aria-colindex="1" aria-label="เลือกทั้งตาราง"></div>')}</div>
          <div class="xt" role="row" aria-rowindex="2">${cells(HEAD, 'columnheader', '<div class="xn" role="rowheader" aria-colindex="1">1</div>')}</div>
        </div>
        <div class="xb" role="rowgroup">
          <div class="xrange" aria-hidden="true"></div><div class="xactive" aria-hidden="true"></div>
          <button class="xdrop" type="button" tabindex="-1" aria-label="เลือกหมวดหมู่" hidden>${icon('down')}</button>
          <input class="xed" role="combobox" aria-expanded="false" aria-controls="xList" aria-autocomplete="list" autocomplete="off" spellcheck="false" enterkeyhint="done" hidden>
        </div>
        <div class="xf" role="rowgroup"><div role="row">
          <div class="xn" role="rowheader" aria-colindex="1"></div><div class="c0" role="gridcell" aria-colindex="2">${TOTAL}</div><div class="c1" role="gridcell" aria-colindex="3"></div><div class="c2" role="gridcell" aria-colindex="4"></div>
          <div class="c3" role="gridcell" aria-colindex="5"><small>รวมรายรับ</small><b id="xSumIn"></b></div>
          <div class="c4" role="gridcell" aria-colindex="6"><small>รวมรายจ่าย</small><b id="xSumOut"></b></div>
          <div class="c5" role="gridcell" aria-colindex="7"><small>คงเหลือ</small><b id="xSumBal"></b></div>
        </div></div>
      </div>
    </div>
    <div id="xList" role="listbox" aria-label="หมวดหมู่" hidden></div>
    <div id="xTip" role="alert" hidden></div>
  </div>
  <div class="xfoot"><div id="xTabs" role="tablist" aria-label="แผ่นงานรายเดือน"></div><div id="xStats"></div></div>
</div>
<p id="xHelp" class="xhelp">ดับเบิลคลิกหรือพิมพ์ในช่องเพื่อแก้ แล้วกด Enter ระบบบันทึกให้ทันที บนมือถือแตะช่องแล้วแก้ที่แถบ fx ด้านบนตาราง ใช้แป้นพิมพ์กด Esc แล้ว Tab เพื่อออกจากตาราง</p>`;
    const p = $('#page-excel'), q = (s) => $(s, p);
    el = {
      grid: q('#xGrid'), wrap: q('.xwrap'), head: q('.xh'), letters: q('.xl'), body: q('.xb'), foot: q('.xf'), range: q('.xrange'), active: q('.xactive'), drop: q('.xdrop'), ed: q('.xed'),
      list: q('#xList'), tip: q('#xTip'), name: q('#xName'), fx: q('#xFx'), fxBtns: q('#xFxBtns'), del: q('#xDel'), tabs: q('#xTabs'), stats: q('#xStats'),
      find: q('#xFind'), count: q('#xCount'), sumIn: q('#xSumIn'), sumOut: q('#xSumOut'), sumBal: q('#xSumBal'),
    };
    bindPointer(); bindEditors(); bindClipboard();
    el.grid.addEventListener('keydown', onGridKey);

    const act = (id, fn) => { q(id).onclick = () => { if (settle()) fn(); }; };
    act('#xExport', async () => {
      try { if (await ExcelIO.exportFile()) App.toast(`ส่งออกแล้ว ${Store.rows().length.toLocaleString('en-US')} รายการ`); } catch { App.toast('สร้างไฟล์ Excel ไม่สำเร็จ ลองใหม่อีกครั้ง'); }
    });
    act('#xImport', () => q('#xFile').click());
    q('#xFile').onchange = (e) => { const [f] = e.target.files; e.target.value = ''; if (f) importFile(f); };
    act('#xAdd', () => { focusGrid(); select(recs.length + 1 + firstBlank(), 0); });
    act('#xDel', deleteRows);
    act('#xCopy', copyAll);

    el.find.addEventListener('input', () => { if (!settle()) return; hits.at = -1; find(); if (hits.order.length) nextHit(1); else paint(); });
    el.find.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); nextHit(e.shiftKey ? -1 : 1); }
      if (e.key === 'Escape') { el.find.value = ''; hits.at = -1; find(); paint(); }
    });

    el.tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && settle()) App.setMonth(b.dataset.m); });
    el.tabs.addEventListener('keydown', (e) => {
      const list = [...el.tabs.children], i = list.indexOf(document.activeElement);
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: list.length - 1 }[e.key];
      if (to === undefined || !list[to]) return;
      e.preventDefault();
      App.setMonth(list[to].dataset.m);
      [...el.tabs.children].find((b) => b.dataset.m === App.month())?.focus({ preventScroll: true });
    });

    Store.subscribe(() => { draftLog = []; });
    new ResizeObserver(() => { if (ready && el.grid.clientWidth) refresh(); }).observe(el.grid);
    ready = true;
  };

  App.register('excel', { init, render: refresh });
}
