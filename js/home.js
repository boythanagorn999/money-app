/* Page 1: overview, quick entry, transaction list and spending charts. */
(() => {
  const { $, esc, money, baht, thDate, thMonth, parseMoney } = App;
  const DRAFT = 'money-app-draft';
  const PAGE = 100;
  const MAX = 999999999999;
  const DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

  /* ---------- icons ---------- */
  const PATHS = {
    'เงินเดือน': '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 12h.01M17.5 12h.01"/>',
    'ค้าขาย': '<path d="M4 10v9h16v-9M3 10l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 19v-4h4v4"/>',
    'งานเสริม': '<rect x="3" y="8" width="18" height="11" rx="2"/><path d="M9 8V5h6v3M3 13h18"/>',
    'โบนัส': '<rect x="4" y="10" width="16" height="10" rx="1.5"/><path d="M3 7h18v3H3zM12 7v13M12 7C10 2 5 4 8 7M12 7c2-5 7-3 4 0"/>',
    'ดอกเบี้ย': '<path d="M4 18 10 12l4 3 6-8M15 7h5v5"/>',
    'อาหาร': '<path d="M3 11h18a9 9 0 0 1-6 8.5H9A9 9 0 0 1 3 11zM9 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4"/>',
    'เดินทาง': '<path d="M4 16v-4l2.5-6h11L20 12v4zM4 12h16M6 16v2.5M18 16v2.5M7.5 14h.01M16.5 14h.01"/>',
    'ที่พัก': '<path d="M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M10 20v-6h4v6"/>',
    'น้ำไฟเน็ต': '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
    'ช้อปปิ้ง': '<path d="M5 8h14l1 12H4zM8.5 11V7a3.5 3.5 0 0 1 7 0v4"/>',
    'สุขภาพ': '<path d="M12 20S3.5 15 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2c0 6-8.5 11-8.5 11zM12 10v5M9.5 12.5h5"/>',
    'บันเทิง': '<path d="M3 7h18v3.5a2 2 0 0 0 0 4V18H3v-3.500a2 2 0 0 0 0-4zM14 7v2M14 11.500v2M14 16v2"/>',
    tag: '<path d="M4 4h8l8.500 8.500-8 8L4 12zM8.500 8.500h.01"/>',
    left: '<path d="m14.500 5-7 7 7 7"/>',
    right: '<path d="m9.500 5 7 7-7 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    pen: '<path d="m4 20 1-4.500L16 4.500l3.500 3.500L8.500 19z"/>',
    find: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    sheet: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.500h18M3 14.700h18M9.500 4v16"/>',
  };
  const icon = (k) => `<svg class="h-i" viewBox="0 0 24 24" aria-hidden="true">${Object.hasOwn(PATHS, k) ? PATHS[k] : PATHS.tag}</svg>`;

  /* ---------- small helpers ---------- */
  const signed = (type, n) => (type === 'in' ? '+' : '−') + money(n);
  const net = (n) => (n > 0 ? '+' : '') + money(n);
  const add2 = (a, b) => Math.round((a + b) * 100) / 100;
  const thaiDigits = (s) => s.replace(/[๐-๙]/g, (c) => c.charCodeAt(0) - 0xe50);
  const daysIn = (m) => new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
  const shift = (m, by) => {
    const n = +m.slice(0, 4) * 12 + +m.slice(5) - 1 + by;
    return `${String(Math.floor(n / 12)).padStart(4, '0')}-${String(n % 12 + 1).padStart(2, '0')}`;
  };
  const weekday = (d) => DAYS[new Date(+d.slice(0, 4), d.slice(5, 7) - 1, +d.slice(8)).getDay()];
  /* Long numbers shrink to fit: CSS divides the container width by --n. */
  const fit = (el, text) => { el.textContent = text; el.style.setProperty('--n', text.length); };

  /* Returns a rounded amount, or { error } with the message to show. */
  const readAmount = (text, { negative = false } = {}) => {
    if (!String(text).trim()) return { error: 'ใส่จำนวนเงินก่อน' };
    const n = Math.round(parseMoney(text) * 100) / 100;
    if (Number.isNaN(n)) return { error: 'ใส่เป็นตัวเลข เช่น 120 หรือ 1,250.50' };
    if (!negative && n <= 0) return { error: 'จำนวนเงินต้องมากกว่า 0' };
    if (Math.abs(n) > MAX) return { error: 'จำนวนเงินมากเกินไป' };
    return { n };
  };
  const setError = (input, box, text) => {
    box.textContent = text || '';
    box.hidden = !text;
    text ? input.setAttribute('aria-invalid', 'true') : input.removeAttribute('aria-invalid');
  };

  /* ---------- entry fields, shared by the quick form and the edit dialog ---------- */
  const fieldsHTML = (p) => `
    <div class="h-type" role="group" aria-label="ประเภท">
      <button type="button" data-type="out">${icon('minus')}รายจ่าย</button>
      <button type="button" data-type="in">${icon('plus')}รายรับ</button>
    </div>
    <div class="h-field">
      <label for="${p}Amt">จำนวนเงิน (บาท)</label>
      <div class="h-amt"><span aria-hidden="true">฿</span><input id="${p}Amt" name="amt" inputmode="decimal" autocomplete="off" placeholder="0.00" maxlength="24" aria-describedby="${p}Err"></div>
      <p id="${p}Err" class="h-err" role="alert" hidden></p>
    </div>
    <div class="h-field">
      <span class="h-label" id="${p}CatL">หมวด</span>
      <div class="h-chips" role="group" aria-labelledby="${p}CatL"></div>
      <input name="custom" class="h-in" maxlength="60" autocomplete="off" placeholder="ตั้งชื่อหมวดเอง" aria-label="ชื่อหมวดที่ตั้งเอง" hidden>
    </div>
    <div class="h-two">
      <div class="h-field"><label for="${p}Note">บันทึกช่วยจำ</label><input id="${p}Note" name="note" class="h-in" maxlength="200" autocomplete="off" placeholder="เช่น ข้าวกลางวัน"></div>
      <div class="h-field"><label for="${p}Date">วันที่</label><input id="${p}Date" name="date" type="date" min="1900-01-01" max="9999-12-31" class="h-in"${p === 'e' ? ' required' : ''}></div>
    </div>`;

  /* Categories people typed themselves, most used first. */
  const ownCats = (type) => {
    const count = new Map();
    for (const t of Store.rows()) if (t.type === type && !Store.CATS[type].includes(t.cat)) count.set(t.cat, (count.get(t.cat) || 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).slice(0, 4).map((c) => c[0]);
  };

  const makeFields = (form, onInput = () => {}) => {
    const f = { amt: $('[name=amt]', form), custom: $('[name=custom]', form), note: $('[name=note]', form), date: $('[name=date]', form) };
    const err = $('.h-err', form), chips = $('.h-chips', form);
    const s = { type: 'out', cat: Store.CATS.out[0], own: false };
    let chipKey = '';

    const paint = () => {
      form.dataset.type = s.type;
      for (const b of form.querySelectorAll('[data-type]')) if (b !== form) b.setAttribute('aria-pressed', b.dataset.type === s.type);
      const list = [...Store.CATS[s.type], ...ownCats(s.type)];
      if (!s.own && !list.includes(s.cat)) list.push(s.cat);
      const key = JSON.stringify(list);
      if (key !== chipKey) {
        chipKey = key;
        chips.innerHTML = list.map((c) => `<button type="button" class="h-chip" data-cat="${esc(c)}">${icon(c)}<span>${esc(c)}</span></button>`).join('')
          + `<button type="button" class="h-chip" data-own>${icon('plus')}<span>ตั้งเอง</span></button>`;
      }
      for (const b of chips.children) b.setAttribute('aria-pressed', 'own' in b.dataset ? s.own : !s.own && b.dataset.cat === s.cat);
      f.custom.hidden = !s.own;
      f.amt.style.setProperty('--n', Math.max(f.amt.value.length, 1));
    };

    form.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !form.contains(b)) return;
      if (b.dataset.type) {
        if (s.type !== b.dataset.type) { s.type = b.dataset.type; if (!s.own) s.cat = Store.CATS[s.type][0]; }
      } else if (b.dataset.cat) { s.cat = b.dataset.cat; s.own = false; }
      else if ('own' in b.dataset) s.own = true;
      else return;
      paint();
      if ('own' in b.dataset) f.custom.focus();
      onInput();
    });
    form.addEventListener('input', (e) => {
      if (e.target === f.amt) { setError(f.amt, err, ''); paint(); }
      onInput();
    });
    f.date.addEventListener('change', () => { const d = Store.toCE(f.date.value); if (d !== f.date.value) f.date.value = d; });
    f.amt.addEventListener('blur', () => {
      const r = readAmount(f.amt.value);
      if (!r.error) { f.amt.value = money(r.n).replace(/\.00$/, ''); paint(); }
    });

    return {
      f, s, paint,
      set(v) {
        s.type = v.type === 'in' ? 'in' : 'out';
        s.cat = v.cat || Store.CATS[s.type][0];
        s.own = !!v.own;
        f.amt.value = v.amt ?? ''; f.custom.value = v.custom ?? ''; f.note.value = v.note ?? ''; f.date.value = v.date || Store.today();
        setError(f.amt, err, '');
        paint();
      },
      /* The record to store, or null after showing what is wrong. */
      read() {
        const r = readAmount(f.amt.value);
        setError(f.amt, err, r.error);
        if (r.error) { f.amt.focus(); return null; }
        if (!f.date.reportValidity()) return null;
        const own = f.custom.value.trim();
        return { type: s.type, amt: r.n, cat: s.own && own ? own : s.own ? '' : s.cat, note: f.note.value, date: Store.isDate(f.date.value) ? f.date.value : Store.today() };
      },
    };
  };

  /* ---------- charts ---------- */
  const niceStep = (span, count) => {
    const raw = span / count, p = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 2.5, 5, 10].find((k) => k * p >= raw) * p;
  };
  const scale = (lo, hi, count) => {
    if (hi === lo) hi = lo + (Math.abs(lo) || 100);
    const st = niceStep(hi - lo, count);
    const a = Math.floor(lo / st) * st, b = Math.ceil(hi / st) * st, ticks = [];
    for (let i = 0; i <= Math.round((b - a) / st); i++) ticks.push(a + i * st);
    return { lo: a, hi: b, ticks };
  };
  const axisText = (ticks) => {
    const big = Math.max(...ticks.map(Math.abs)) >= 1e6;
    const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
    return ticks.map((t) => (t < 0 ? '−' : '') + (big ? nf.format(Math.abs(t) / 1e6) + (t ? ' ล้าน' : '') : nf.format(Math.abs(t))));
  };

  /* Draws at the host's real size and wires pointer, touch and arrow-key reading.
     build(w, h) returns { svg, points: [{ x, ys, tip }] }. */
  const makeChart = (host) => {
    host.innerHTML = '<svg tabindex="0" role="img"></svg><div class="h-tip" hidden></div>';
    const svg = $('svg', host), tip = $('.h-tip', host);
    let build = null, pts = [], at = -1;

    const hide = () => { at = -1; tip.hidden = true; $('.cursor', svg)?.setAttribute('hidden', ''); };
    const show = (i) => {
      const p = pts[i];
      if (!p) return;
      at = i;
      const g = $('.cursor', svg);
      if (g) {
        g.removeAttribute('hidden');
        g.setAttribute('transform', `translate(${p.x} 0)`);
        const dot = $('circle', g);
        if (dot) dot.setAttribute('cy', p.y);
      }
      tip.innerHTML = p.tip;
      tip.hidden = false;
      const w = tip.offsetWidth, max = host.clientWidth - w;
      let x = p.x + 14;
      if (x > max) x = p.x - w - 14;
      tip.style.transform = `translate(${Math.round(Math.max(0, Math.min(x, max)))}px,0)`;
    };
    const draw = () => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h || !build) return;
      hide();
      const r = build(w, h);
      pts = r.points;
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.setAttribute('width', w); svg.setAttribute('height', h);
      svg.setAttribute('aria-label', r.label);
      svg.innerHTML = r.svg;
    };
    const near = (e) => {
      const x = e.clientX - svg.getBoundingClientRect().left;
      let best = 0;
      pts.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(pts[best].x - x)) best = i; });
      show(best);
    };
    svg.addEventListener('pointermove', near);
    svg.addEventListener('pointerdown', near);
    svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
    svg.addEventListener('blur', hide);
    document.addEventListener('pointerdown', (e) => { if (!host.contains(e.target)) hide(); });
    svg.addEventListener('keydown', (e) => {
      const to = { ArrowLeft: at < 0 ? pts.length - 1 : at - 1, ArrowRight: at + 1, Home: 0, End: pts.length - 1 }[e.key];
      if (e.key === 'Escape') hide();
      if (to === undefined) return;
      e.preventDefault();
      show(Math.max(0, Math.min(pts.length - 1, to)));
    });
    new ResizeObserver(draw).observe(host);
    return (fn) => { build = fn; draw(); };
  };

  const tipRow = (cls, name, value) => `<div><i class="${cls}"></i><span>${name}</span><b>${value}</b></div>`;
  const grid = (sc, labels, y, x0, x1) => sc.ticks.map((t, i) =>
    `<line class="${t === 0 ? 'zero' : 'grid'}" x1="${x0}" x2="${x1}" y1="${y(t)}" y2="${y(t)}"/><text x="${x0 - 8}" y="${y(t) + 4}" text-anchor="end">${labels[i]}</text>`).join('');

  /* Balance day by day inside one month, or month by month for the whole ledger. */
  const balanceSeries = (month, sum) => {
    const now = Store.today();
    const list = sum.rows;
    if (month === 'all') {
      const first = list[0].date.slice(0, 7), last = list.at(-1).date.slice(0, 7);
      if (first !== last) {
        const by = new Map();
        for (const t of list) {
          const k = t.date.slice(0, 7), m = by.get(k) || { in: 0, out: 0 };
          m[t.type] = add2(m[t.type], t.amt); m.bal = t.bal; by.set(k, m);
        }
        const pts = [{ name: 'ยอดเริ่มต้น', bal: sum.carry }];
        for (let k = first, bal = sum.carry; k <= last; k = shift(k, 1)) {
          const m = by.get(k);
          if (m) bal = m.bal;
          pts.push({ name: thMonth(k), tick: thMonth(k, false), bal, in: m?.in, out: m?.out });
        }
        return { pts, total: pts.length - 1, step: false, title: 'ยอดคงเหลือสิ้นเดือน' };
      }
      month = first;
    }
    const n = daysIn(month);
    const lastEntry = list.length ? +list.at(-1).date.slice(8) : 1;
    const end = month < now.slice(0, 7) ? n : month === now.slice(0, 7) ? Math.max(+now.slice(8), lastEntry) : lastEntry;
    const by = new Map();
    for (const t of list) {
      const d = +t.date.slice(8), m = by.get(d) || { in: 0, out: 0 };
      m[t.type] = add2(m[t.type], t.amt); m.bal = t.bal; by.set(d, m);
    }
    const pts = [{ name: 'ยกมา', bal: sum.carry }];
    for (let d = 1, bal = sum.carry; d <= end; d++) {
      const m = by.get(d);
      if (m) bal = m.bal;
      pts.push({ name: thDate(`${month}-${String(d).padStart(2, '0')}`), bal, in: m?.in, out: m?.out });
    }
    return { pts, total: n, step: true, title: 'ยอดคงเหลือรายวัน' };
  };

  const drawBalance = ({ pts, total, step, title }) => (w, h) => {
    const vals = pts.map((p) => p.bal);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (lo > 0 && lo < hi * 0.7) lo = 0;
    if (hi < 0 && hi > lo * 0.7) hi = 0;
    const sc = scale(lo, hi, h < 170 ? 2 : 4), labels = axisText(sc.ticks);
    const L = Math.max(...labels.map((s) => s.length)) * 7.4 + 12, R = 10, T = 10, B = 26;
    const x = (i) => L + (w - L - R) * i / total;
    const y = (v) => T + (h - T - B) * (sc.hi - v) / (sc.hi - sc.lo);
    let d = `M${x(0)} ${y(vals[0])}`;
    for (let i = 1; i < pts.length; i++) d += step ? `H${x(i)}V${y(vals[i])}` : `L${x(i)} ${y(vals[i])}`;
    const end = pts.length - 1;
    const hasZero = sc.lo <= 0 && sc.hi >= 0;
    let ticks = '';
    if (step) {
      for (const k of [1, 5, 10, 15, 20, 25, total]) ticks += `<text x="${x(k)}" y="${h - 6}" text-anchor="${k === total ? 'end' : 'middle'}">${k}</text>`;
    } else {
      const every = Math.ceil(total / Math.max(2, Math.floor((w - L) / 72)));
      for (let k = total; k > 0; k -= every) if (k === total || x(k) - L > 20) ticks += `<text x="${k === total ? x(k) + R : x(k)}" y="${h - 6}" text-anchor="${k === total ? 'end' : 'middle'}">${pts[k].tick}</text>`;
    }
    return {
      label: `${title} ตั้งแต่ ${baht(vals[0])} ถึง ${baht(vals[end])} ใช้ปุ่มลูกศรซ้ายขวาดูทีละจุด`,
      svg: grid(sc, labels, y, L, w - R) + ticks
        + `<path class="area" d="${d}V${y(hasZero ? 0 : sc.lo > 0 ? sc.lo : sc.hi)}H${x(0)}Z"/>`
        + `<path class="line" d="${d}"/><circle class="dot" cx="${x(end)}" cy="${y(vals[end])}" r="6"/>`
        + `<g class="cursor" hidden><line y1="${T}" y2="${h - B}"/><circle class="dot" r="6"/></g>`,
      points: pts.map((p, i) => ({
        x: x(i), y: y(p.bal),
        tip: `<strong>${p.name}</strong>${tipRow('k-bal', 'คงเหลือ', baht(p.bal))}${p.in ? tipRow('k-in', 'รายรับ', '+' + money(p.in)) : ''}${p.out ? tipRow('k-out', 'รายจ่าย', '−' + money(p.out)) : ''}`,
      })),
    };
  };

  const drawCompare = (data) => (w, h) => {
    const sc = scale(0, Math.max(...data.map((m) => Math.max(m.in, m.out))), 4), labels = axisText(sc.ticks);
    const L = Math.max(...labels.map((s) => s.length)) * 7.4 + 12, T = 10, B = 28;
    const band = (w - L) / data.length, bw = Math.min(20, band * 0.34);
    const y = (v) => T + (h - T - B) * (1 - v / sc.hi);
    const bar = (cls, bx, v) => {
      if (!v) return '';
      const top = Math.min(y(v), y(0) - 2), r = Math.min(4, y(0) - top);
      return `<path class="${cls}" d="M${bx} ${y(0)}V${top + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y(0)}Z"/>`;
    };
    const mid = (i) => L + band * (i + 0.5);
    return {
      label: 'รายรับเทียบรายจ่าย ' + data.map((m) => `${thMonth(m.key)} รับ ${money(m.in)} จ่าย ${money(m.out)}`).join(', '),
      svg: `<g class="cursor" hidden><rect x="${-band / 2 + 2}" y="0" width="${band - 4}" height="${h - B + 4}" rx="8"/></g>`
        + grid(sc, labels, y, L, w)
        + data.map((m, i) => bar('b-in', mid(i) - bw - 1, m.in) + bar('b-out', mid(i) + 1, m.out)
          + `<text class="${m.key === App.month() ? 'now' : ''}" x="${mid(i)}" y="${h - 7}" text-anchor="middle">${thMonth(m.key, false).split(' ')[0]}</text>`).join(''),
      points: data.map((m, i) => ({
        x: mid(i),
        tip: `<strong>${thMonth(m.key)}</strong>${tipRow('k-in', 'รายรับ', '+' + money(m.in))}${tipRow('k-out', 'รายจ่าย', '−' + money(m.out))}${tipRow('', 'ต่าง', net(add2(m.in, -m.out)))}`,
      })),
    };
  };

  /* ---------- page ---------- */
  const ART = `<svg class="h-art" viewBox="0 0 160 120" aria-hidden="true"><circle cx="112" cy="46" r="34" fill="var(--sun)"/><path d="M34 14h58v88l-9.700-7-9.700 7-9.600-7-9.700 7-9.600-7-9.700 7z" fill="var(--band)"/><path d="M48 36h30M48 50h20" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="110" cy="84" r="20" fill="var(--in-fill)"/><path d="M110 75v18M101 84h18" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg>`;

  let root, quick, edit, setBalance, setCompare;
  let dateTouched = false, editId = null, limit = PAGE, kind = 'all', flash = null, shownMonth = null;

  const HTML = `
  <div class="h-hero"><div class="h-wrap">
    <div class="h-sum">
      <div class="h-month">
        <button type="button" id="hPrev" aria-label="เดือนก่อนหน้า">${icon('left')}</button>
        <select id="hMonth" aria-label="เลือกเดือน"></select>
        <button type="button" id="hNext" aria-label="เดือนถัดไป">${icon('right')}</button>
      </div>
      <h2 class="h-bal"><span>คงเหลือ</span><b id="hClose"></b></h2>
      <div class="h-carry"><span id="hCarry"></span><button type="button" id="hOpen">${icon('pen')}ตั้งยอดเริ่มต้น</button></div>
      <div class="h-chartbox"><h3 id="hBalT"></h3><div id="hBalance" class="h-chart onband"></div><p id="hBalNone" class="h-none" hidden>กราฟยอดเงินจะขึ้นตรงนี้เมื่อมีรายการแรก</p></div>
      <div class="h-totals">
        <div class="t-in"><span>${icon('plus')}รายรับ</span><b id="hIn"></b></div>
        <div class="t-out"><span>${icon('minus')}รายจ่าย</span><b id="hOut"></b></div>
      </div>
    </div>
    <form id="hForm" class="h-card h-form" novalidate aria-label="เพิ่มรายการ">
      ${fieldsHTML('q')}
      <p class="h-past" id="hPast" hidden><span></span><button type="button" id="hToday">กลับเป็นวันนี้</button></p>
      <button class="btn sun h-save">บันทึกรายจ่าย</button>
    </form>
  </div></div>
  <div class="h-wrap h-body">
    <section class="h-list" aria-labelledby="hListT">
      <div class="h-head"><h2 id="hListT">รายการ</h2><a class="h-xl" href="#excel">${icon('sheet')}ดูเป็นตาราง</a></div>
      <div class="h-tools">
        <div class="h-search">${icon('find')}<input id="hFind" type="search" autocomplete="off" placeholder="ค้นหาหมวด บันทึก หรือจำนวนเงิน" aria-label="ค้นหารายการ"></div>
        <div class="h-kind" role="group" aria-label="แสดง"><button type="button" data-kind="all">ทั้งหมด</button><button type="button" data-kind="in">รายรับ</button><button type="button" data-kind="out">รายจ่าย</button></div>
      </div>
      <p id="hFound" class="h-found" role="status"></p>
      <div id="hRows"></div>
    </section>
    <div class="h-side">
      <section aria-labelledby="hCatT"><h2 id="hCatT">เงินไปอยู่ที่ไหน</h2><p class="h-sub" id="hCatS"></p><div id="hCats"></div></section>
      <section aria-labelledby="hCmpT"><h2 id="hCmpT">รายรับเทียบรายจ่าย</h2>
        <p class="h-sub" id="hCmpS"></p>
        <p class="h-legend"><span><i class="k-in"></i>รายรับ (แท่งซ้าย)</span><span><i class="k-out"></i>รายจ่าย (แท่งขวา)</span></p>
        <div id="hCompare" class="h-chart"></div></section>
    <section class="h-excel">
      <div class="h-sheet" aria-hidden="true">${'<i></i>'.repeat(20)}</div>
      <div><h2>ข้อมูลชุดเดียวกัน ในตาราง Excel</h2><p>ทุกรายการที่บันทึกในหน้านี้อยู่ในตารางแล้ว แก้ที่หน้าไหนอีกหน้าก็เปลี่ยนตาม</p></div>
      <button type="button" class="btn" id="hGo">${icon('sheet')}เปิดตาราง Excel</button>
    </section>
    </div>
  </div>
  <button type="button" id="hFab" class="btn sun" hidden>${icon('plus')}เพิ่มรายการ</button>
  <dialog id="hEdit" aria-labelledby="hEditT"><form class="h-form" novalidate>
    <div class="h-head"><h2 id="hEditT">แก้ไขรายการ</h2><button type="button" class="h-x" data-close aria-label="ปิด">${icon('close')}</button></div>
    ${fieldsHTML('e')}
    <div class="btns"><button class="btn">บันทึกการแก้ไข</button><button type="button" class="btn danger" id="hDel">ลบรายการ</button></div>
  </form></dialog>
  <dialog id="hOpening" aria-labelledby="hOpenT"><form novalidate>
    <div class="h-head"><h2 id="hOpenT">ยอดยกมาเริ่มต้น</h2><button type="button" class="h-x" data-close aria-label="ปิด">${icon('close')}</button></div>
    <p class="h-sub">เงินที่มีอยู่ก่อนรายการแรกในบัญชีนี้ ยอดคงเหลือทุกเดือนจะเริ่มนับจากตัวเลขนี้</p>
    <div class="h-field"><label for="oAmt">จำนวนเงิน (บาท)</label><div class="h-amt"><span aria-hidden="true">฿</span><input id="oAmt" inputmode="decimal" autocomplete="off" maxlength="24" aria-describedby="oErr"></div><p id="oErr" class="h-err" role="alert" hidden></p></div>
    <label class="h-check"><input type="checkbox" id="oNeg">ยอดติดลบ (เป็นหนี้อยู่)</label>
    <p class="h-sub" id="oSample" hidden>เมื่อบันทึก ข้อมูลตัวอย่างจะถูกล้าง แล้วเริ่มบัญชีของคุณเอง</p>
    <div class="btns"><button class="btn">บันทึกยอดเริ่มต้น</button></div>
  </form></dialog>`;

  /* ---------- draft ---------- */
  const saveDraft = () => {
    const { f, s } = quick;
    try {
      sessionStorage.setItem(DRAFT, JSON.stringify({ type: s.type, cat: s.cat, own: s.own, amt: f.amt.value, custom: f.custom.value, note: f.note.value, date: dateTouched ? f.date.value : '' }));
    } catch { /* storage blocked: the draft just does not survive a reload */ }
  };
  const loadDraft = () => {
    try {
      const d = JSON.parse(sessionStorage.getItem(DRAFT)) || {};
      const text = (v) => (typeof v === 'string' ? v : '');
      dateTouched = Store.isDate(text(d.date));
      return { type: d.type, cat: text(d.cat), own: d.own, amt: text(d.amt), custom: text(d.custom), note: text(d.note), date: dateTouched ? d.date : '' };
    } catch { return {}; }
  };
  const clearDraft = () => { try { sessionStorage.removeItem(DRAFT); } catch { /* nothing was stored */ } };

  /* ---------- list ---------- */
  const matcher = () => {
    const q = thaiDigits($('#hFind').value).trim().toLowerCase();
    const digits = q.replace(/[฿,\s+−-]/g, '');
    const numeric = /^[\d.]+$/.test(digits);
    return (t) => (kind === 'all' || t.type === kind)
      && (!q || t.cat.toLowerCase().includes(q) || t.note.toLowerCase().includes(q) || (numeric && t.amt.toFixed(2).includes(digits)));
  };

  const emptyHTML = (searching) => {
    const box = (title, text, action, label) => `<div class="h-empty">${ART}<h3>${title}</h3><p>${text}</p>${action ? `<button type="button" class="btn ${action === 'first' ? 'sun' : 'ghost'}" data-do="${action}">${label}</button>` : ''}</div>`;
    const any = Store.rows();
    if (!any.length) return box('ยังไม่มีรายการ', 'เริ่มจากค่าใช้จ่ายล่าสุดที่นึกออก ใส่แค่จำนวนเงินก็บันทึกได้', 'first', 'เพิ่มรายการแรก');
    if (!searching) return box('เดือนนี้ยังไม่มีรายการ', 'เพิ่มรายการใหม่ หรือย้อนดูเดือนอื่นที่บันทึกไว้แล้ว', 'all', 'ดูทุกเดือน');
    if (App.month() !== 'all' && any.some(matcher())) return box('ไม่พบในเดือนนี้', 'แต่มีรายการที่ตรงกันในเดือนอื่น', 'all', 'ค้นหาทุกเดือน');
    return box('ไม่พบรายการที่ตรงกัน', 'ลองใช้คำที่สั้นลง หรือค้นด้วยจำนวนเงิน', 'reset', 'ล้างการค้นหา');
  };

  const renderList = (sum = Store.summary(App.month())) => {
    for (const b of root.querySelectorAll('[data-kind]')) b.setAttribute('aria-pressed', b.dataset.kind === kind);
    const searching = kind !== 'all' || !!$('#hFind').value.trim();
    const list = sum.rows.filter(matcher()).reverse();
    if (flash) limit = Math.max(limit, Math.ceil((list.findIndex((t) => t.id === flash) + 1) / PAGE) * PAGE);

    let found = list.length ? `${list.length.toLocaleString('en-US')} รายการ` : '';
    if (searching && list.length) found = `พบ ${found} รวม ${net(list.reduce((s, t) => add2(s, t.type === 'in' ? t.amt : -t.amt), 0))} บาท`;
    $('#hFound').textContent = found;

    const days = new Map();
    for (const t of list) { const d = days.get(t.date) || { n: 0, net: 0 }; d.n++; d.net = add2(d.net, t.type === 'in' ? t.amt : -t.amt); days.set(t.date, d); }
    let html = '', day = '';
    for (const t of list.slice(0, limit)) {
      if (t.date !== day) {
        if (day) html += '</ul>';
        day = t.date;
        html += `<h3 class="h-day"><span>${day === Store.today() ? 'วันนี้ ' : 'วัน' + weekday(day)} <small>${thDate(day)}</small></span>${days.get(day).n > 1 ? `<span class="num">รวม ${net(days.get(day).net)}</span>` : ''}</h3><ul>`;
      }
      html += `<li><button type="button" class="h-row${t.id === flash ? ' new' : ''}" data-id="${esc(t.id)}" data-t="${t.type}">
        <span class="h-ic">${icon(t.cat)}</span>
        <span class="h-what"><b>${esc(t.cat)}</b>${t.note ? `<small>${esc(t.note)}</small>` : ''}</span>
        <span class="h-money"><b class="num">${signed(t.type, t.amt)}</b><small class="num">เหลือ ${money(t.bal)}</small></span></button></li>`;
    }
    if (day) html += '</ul>';
    if (list.length > limit) html += `<button type="button" class="btn ghost h-more" data-do="more">แสดงเพิ่มอีก ${Math.min(PAGE, list.length - limit)} จาก ${(list.length - limit).toLocaleString('en-US')} รายการ</button>`;

    const box = $('#hRows');
    const focused = box.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    box.innerHTML = html || emptyHTML(searching);
    if (focused) box.querySelector(`[data-id="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    flash = null;
  };

  /* Bring a saved row into the rendered list, whatever month or filter is on. */
  const reveal = (id) => {
    const t = Store.get(id);
    if (!t) return;
    if (!matcher()(t)) { kind = 'all'; $('#hFind').value = ''; }
    flash = id;
    const m = App.month();
    if (m !== 'all' && !t.date.startsWith(m)) App.setMonth(t.date.slice(0, 7)); else render();
  };

  /* ---------- render ---------- */
  const renderMonths = () => {
    const sel = $('#hMonth'), m = App.month(), list = Store.months();
    const key = list.join();
    if (sel.dataset.key !== key) {
      sel.dataset.key = key;
      sel.replaceChildren(...['all', ...list].map((k) => new Option(thMonth(k), k)));
    }
    sel.value = m;
    const i = list.indexOf(m);
    $('#hPrev').disabled = m !== 'all' && i === list.length - 1;
    $('#hNext').disabled = m === 'all' || i === 0;
  };

  const renderCats = (sum) => {
    const by = new Map();
    for (const t of sum.rows) if (t.type === 'out') by.set(t.cat, add2(by.get(t.cat) || 0, t.amt));
    let list = [...by].sort((a, b) => b[1] - a[1]);
    if (list.length > 8) {
      const rest = list.slice(7);
      list = [...list.slice(0, 7), [`อีก ${rest.length} หมวด`, rest.reduce((s, c) => add2(s, c[1]), 0)]];
    }
    const top = Math.max(...list.map((c) => c[1]), 0);
    $('#hCatS').textContent = `รายจ่ายแยกตามหมวด ${App.month() === 'all' ? 'ทุกเดือน' : 'เดือน' + thMonth(App.month())}`;
    $('#hCats').innerHTML = list.length ? `<ul>${list.map(([c, v]) => {
      const pct = v / sum.expense * 100;
      return `<li><div class="h-cat">${icon(c)}<span>${esc(c)}</span><b class="num">${money(v)}</b><small class="num">${pct > 0 && pct < 1 ? '<1' : Math.round(pct)}%</small></div><div class="h-bar"><i style="width:${v / top * 100}%"></i></div></li>`;
    }).join('')}</ul>` : '<p class="h-quiet">ยังไม่มีรายจ่ายในช่วงนี้</p>';
  };

  const renderCompare = () => {
    const all = Store.rows();
    const end = App.month() !== 'all' ? App.month() : (all.at(-1)?.date || Store.today()).slice(0, 7);
    const data = Array.from({ length: 6 }, (_, i) => ({ key: shift(end, i - 5), in: 0, out: 0 }));
    const by = new Map(data.map((m) => [m.key, m]));
    for (const t of all) { const m = by.get(t.date.slice(0, 7)); if (m) m[t.type] = add2(m[t.type], t.amt); }
    $('#hCmpS').textContent = `6 เดือน ${thMonth(data[0].key, false)} ถึง ${thMonth(end, false)}`;
    setCompare(drawCompare(data));
  };

  const render = () => {
    const m = App.month();
    const sum = Store.summary(m);
    if (m !== shownMonth) {
      shownMonth = m; limit = PAGE;
      root.classList.remove('fresh'); void root.offsetWidth; root.classList.add('fresh');
    }
    renderMonths();
    fit($('#hClose'), baht(sum.close));
    fit($('#hIn'), (sum.income ? '+' : '') + money(sum.income));
    fit($('#hOut'), (sum.expense ? '−' : '') + money(sum.expense));
    $('#hCarry').textContent = `${m === 'all' ? 'ยอดเริ่มต้น' : 'ยกมา'} ${baht(sum.carry)}`;

    const any = Store.rows().length > 0;
    $('#hBalance').hidden = !any;
    $('#hBalNone').hidden = any;
    if (any) { const s = balanceSeries(m, sum); $('#hBalT').textContent = s.title; setBalance(drawBalance(s)); }
    else $('#hBalT').textContent = '';

    renderList(sum);
    renderCats(sum);
    renderCompare();
    paintQuick();
    if ($('#hEdit').open && !Store.get(editId)) { $('#hEdit').close(); App.toast('รายการนี้ถูกลบไปแล้ว'); }
  };

  const paintQuick = () => {
    if (!dateTouched && document.activeElement !== quick.f.date) quick.f.date.value = Store.today();
    const past = dateTouched && Store.isDate(quick.f.date.value) && quick.f.date.value !== Store.today();
    $('#hPast').hidden = !past;
    if (past) $('#hPast span').textContent = `จะบันทึกเป็นวันที่ ${thDate(quick.f.date.value)}`;
    quick.paint();
    $('.h-save', root).textContent = quick.s.type === 'in' ? 'บันทึกรายรับ' : 'บันทึกรายจ่าย';
  };

  const focusQuick = () => {
    quick.f.amt.focus({ preventScroll: true });
    $('#hForm').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  /* ---------- actions ---------- */
  const submitQuick = (e) => {
    e.preventDefault();
    const t = quick.read();
    if (!t) return;
    if (!dateTouched) t.date = Store.today();
    const id = Store.add(t);
    clearDraft();
    quick.f.amt.value = ''; quick.f.note.value = '';
    /* a category that was just typed is now one of the chips */
    if (quick.s.own) { quick.s.own = false; quick.s.cat = Store.get(id).cat; quick.f.custom.value = ''; }
    reveal(id);
    quick.f.amt.focus({ preventScroll: true });
    App.toast(`บันทึกแล้ว ${Store.get(id).cat} ${signed(t.type, t.amt)}`, { undo: true });
  };

  const openEdit = (id) => {
    const t = Store.get(id);
    if (!t) return;
    editId = id;
    edit.set({ ...t, amt: money(t.amt).replace(/\.00$/, '') });
    $('#hEdit').showModal();
  };
  const submitEdit = (e) => {
    e.preventDefault();
    const t = edit.read();
    if (!t) return;
    const before = Store.get(editId);
    const id = editId;
    $('#hEdit').close();
    if (Object.keys(t).every((k) => t[k] === before[k])) return;
    Store.update(id, t);
    reveal(id);
    App.toast('แก้ไขแล้ว', { undo: true });
  };

  const openOpening = () => {
    const sample = Store.isSample(), v = sample ? 0 : Store.opening(), a = $('#oAmt');
    a.value = v ? money(Math.abs(v)).replace(/\.00$/, '') : '';
    a.style.setProperty('--n', Math.max(a.value.length, 1));
    $('#oNeg').checked = v < 0;
    $('#oSample').hidden = !sample;
    setError(a, $('#oErr'), '');
    $('#hOpening').showModal();
    a.focus();
  };
  const submitOpening = (e) => {
    e.preventDefault();
    const a = $('#oAmt');
    const r = a.value.trim() ? readAmount(a.value, { negative: true }) : { n: 0 };
    setError(a, $('#oErr'), r.error);
    if (r.error) { a.focus(); return; }
    const n = $('#oNeg').checked ? -Math.abs(r.n) : r.n;
    $('#hOpening').close();
    /* On sample data the first Store.add would reset the opening balance, so start the real ledger now. */
    if (Store.isSample()) Store.importMany([], { mode: 'replace', opening: n }); else Store.setOpening(n);
    App.toast(`ตั้งยอดเริ่มต้นเป็น ${baht(n)}`, { undo: true });
  };

  const doAction = (what) => {
    if (what === 'more') {
      const from = limit;
      limit += PAGE;
      renderList();
      root.querySelectorAll('.h-row')[from]?.focus({ preventScroll: true });
    } else if (what === 'all') App.setMonth('all');
    else if (what === 'first') focusQuick();
    else if (what === 'reset') { kind = 'all'; $('#hFind').value = ''; renderList(); $('#hFind').focus({ preventScroll: true }); }
  };

  const init = () => {
    root = $('#page-home');
    root.innerHTML = HTML;
    setBalance = makeChart($('#hBalance'));
    setCompare = makeChart($('#hCompare'));

    quick = makeFields($('#hForm'), () => { paintQuick(); saveDraft(); });
    quick.set(loadDraft());
    quick.f.date.addEventListener('change', () => {
      dateTouched = Store.isDate(quick.f.date.value) && quick.f.date.value !== Store.today();
      /* later, because Chrome drops focus for a moment between day, month and year, and a reset then would wipe a half-typed 29 Feb */
      setTimeout(paintQuick);
      saveDraft();
    });
    $('#hToday').onclick = () => { dateTouched = false; paintQuick(); saveDraft(); quick.f.amt.focus(); };
    quick.f.date.addEventListener('blur', paintQuick);
    $('#hForm').addEventListener('submit', submitQuick);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !root.hidden) paintQuick(); });

    edit = makeFields($('#hEdit form'));
    $('#hEdit form').addEventListener('submit', submitEdit);
    $('#hDel').onclick = () => { $('#hEdit').close(); Store.remove(editId); App.toast('ลบรายการแล้ว', { undo: true }); };
    $('#hOpen').onclick = openOpening;
    $('#hOpening form').addEventListener('submit', submitOpening);
    $('#oAmt').addEventListener('input', (e) => { e.target.style.setProperty('--n', Math.max(e.target.value.length, 1)); setError(e.target, $('#oErr'), ''); });
    for (const d of root.querySelectorAll('dialog')) {
      d.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) d.close(); });
    }

    $('#hMonth').onchange = (e) => App.setMonth(e.target.value);
    $('#hPrev').onclick = () => { const l = Store.months(), m = App.month(); App.setMonth(m === 'all' ? l[0] : l[l.indexOf(m) + 1] || m); };
    $('#hNext').onclick = () => { const l = Store.months(), i = l.indexOf(App.month()); if (i > 0) App.setMonth(l[i - 1]); };

    $('#hFind').addEventListener('input', () => { limit = PAGE; renderList(); });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.kind) { kind = b.dataset.kind; limit = PAGE; renderList(); }
      else if (b.dataset.do) doAction(b.dataset.do);
      else if (b.classList.contains('h-row')) openEdit(b.dataset.id);
    });
    $('#hGo').onclick = () => App.go('excel');
    $('#hFab').onclick = focusQuick;
    new IntersectionObserver(([e]) => { $('#hFab').hidden = e.isIntersecting || e.boundingClientRect.top > 0; }).observe($('#hForm'));

    /* Keep the side column in view beside a long list, even when it is taller than the window. */
    const side = $('.h-side', root);
    const stick = () => { side.style.top = Math.min(20, innerHeight - side.offsetHeight - 20) + 'px'; };
    new ResizeObserver(stick).observe(side);
    addEventListener('resize', stick);
  };

  App.register('home', { init, render });
})();
