/* Store: the single source of truth that both pages read and write. */
const Store = (() => {
  const KEY = 'money-app-v1';
  const CATS = {
    in: ['เงินเดือน', 'ค้าขาย', 'งานเสริม', 'โบนัส', 'ดอกเบี้ย', 'รายรับอื่น ๆ'],
    out: ['อาหาร', 'เดินทาง', 'ที่พัก', 'น้ำไฟเน็ต', 'ช้อปปิ้ง', 'สุขภาพ', 'บันเทิง', 'รายจ่ายอื่น ๆ'],
  };
  const subs = new Set();
  let undoStack = [];
  let memoryOnly = false;
  let state;

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const newId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* 'YYYY-MM-DD' that is a real calendar day */
  const isDate = (s) => {
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s);
    if (!m) return false;
    const d = new Date(+m[1], m[2] - 1, +m[3]);
    return +m[1] >= 1900 && iso(d) === s;
  };

  /* A Buddhist year typed into a date box (2569) means 2026. */
  const toCE = (s) => (/^\d{4}-/.test(s) && +s.slice(0, 4) >= 2400 ? +s.slice(0, 4) - 543 + s.slice(4) : s);

  const clean = (t) => {
    const amt = round2(t.amt);
    const type = t.type === 'in' ? 'in' : 'out';
    return {
      id: String(t.id || newId()),
      date: isDate(toCE(t.date)) ? toCE(t.date) : today(),
      type,
      cat: String(t.cat || '').trim().slice(0, 60) || CATS[type][CATS[type].length - 1],
      note: String(t.note || '').trim().slice(0, 200),
      amt: Number.isFinite(amt) ? Math.min(Math.abs(amt), 999999999999) : 0,
      ts: Number(t.ts) || Date.now(),
    };
  };

  const sampleState = () => {
    const now = new Date();
    const items = [];
    const put = (back, day, type, cat, note, amt) => {
      const d = new Date(now.getFullYear(), now.getMonth() - back, day);
      if (d <= now) items.push(clean({ date: iso(d), type, cat, note, amt, ts: items.length + 1 }));
    };
    for (let b = 5; b >= 0; b--) {
      put(b, 1, 'in', 'เงินเดือน', 'เงินเดือนประจำเดือน', 28000);
      put(b, 1, 'out', 'ที่พัก', 'ค่าเช่าห้อง', 6500);
      put(b, 2, 'out', 'อาหาร', 'ซื้อของเข้าครัว', 1850 + b * 90);
      put(b, 5, 'out', 'น้ำไฟเน็ต', 'ค่าไฟและค่าน้ำ', 1240 + b * 65);
      put(b, 8, 'in', 'ค้าขาย', 'ขายของออนไลน์', 5200 - b * 420);
      put(b, 10, 'out', 'เดินทาง', 'เติมน้ำมันรถ', 1200);
      put(b, 14, 'out', 'อาหาร', 'กินข้าวกับครอบครัว', 1480 - b * 60);
      put(b, 17, 'out', 'ช้อปปิ้ง', 'เสื้อผ้า', 990 + b * 230);
      put(b, 21, 'in', 'งานเสริม', 'รับงานออกแบบ', b % 2 ? 4500 : 7000);
      put(b, 24, 'out', 'บันเทิง', 'ดูหนังและคาเฟ่', 760);
    }
    return { v: 1, opening: 12000, sample: true, tx: items };
  };

  const parse = (raw) => {
    const s = JSON.parse(raw);
    if (!s || !Array.isArray(s.tx)) throw new Error('bad data');
    return { v: 1, opening: round2(s.opening) || 0, sample: !!s.sample, tx: s.tx.filter((t) => t && typeof t === 'object').map(clean) };
  };

  const load = () => {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch { memoryOnly = true; }
    if (!raw) return sampleState();
    try { return parse(raw); } catch {
      try { localStorage.setItem(KEY + '-broken', raw); } catch { /* storage is full */ }
      return { v: 1, opening: 0, sample: false, tx: [] };
    }
  };

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); memoryOnly = false; } catch { memoryOnly = true; }
  };
  const emit = () => subs.forEach((f) => f());

  /* Every change goes through here, so each one can be undone. */
  const change = (fn) => {
    const before = JSON.stringify(state);
    fn();
    if (JSON.stringify(state) === before) return;
    undoStack.push(before);
    if (undoStack.length > 50) undoStack.shift();
    save();
    emit();
  };

  state = load();
  addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue) return;
    try { state = parse(e.newValue); undoStack = []; emit(); } catch { /* ignore a bad write */ }
  });

  const byTime = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ts - b.ts);
  const cents = (n) => Math.round(n * 100);

  /* All rows, oldest first, each with its running balance `bal`. */
  const rows = () => {
    let bal = cents(state.opening);
    return [...state.tx].sort(byTime).map((t) => {
      bal += (t.type === 'in' ? 1 : -1) * cents(t.amt);
      return { ...t, bal: bal / 100 };
    });
  };

  return {
    CATS, today, isDate, toCE, rows,
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    isSample: () => state.sample,
    isMemoryOnly: () => memoryOnly,
    opening: () => state.opening,
    setOpening(n) { const v = round2(n); if (Number.isFinite(v)) change(() => {
      if (state.sample) { state.sample = false; state.tx = []; } /* a real opening balance starts real books */
      state.opening = v;
    }); },
    get: (id) => { const t = state.tx.find((x) => x.id === id); return t ? { ...t } : null; },
    /* The first real entry replaces the sample data. Returns the new id. */
    add(t) {
      const c = clean({ ...t, id: null, ts: null });
      change(() => {
        if (state.sample) { state.sample = false; state.tx = []; state.opening = 0; }
        state.tx.push(c);
      });
      return c.id;
    },
    update(id, patch) {
      change(() => {
        const i = state.tx.findIndex((x) => x.id === id);
        if (i >= 0) state.tx[i] = clean({ ...state.tx[i], ...patch, id });
      });
    },
    remove(ids) {
      const s = new Set([].concat(ids));
      change(() => { state.tx = state.tx.filter((x) => !s.has(x.id)); });
    },
    /* Bulk paste/import as one undo step. mode: 'append' | 'replace' */
    importMany(list, { mode = 'append', opening } = {}) {
      const base = Date.now();
      const added = list.map((t, i) => clean({ ...t, id: null, ts: base + i }));
      change(() => {
        if (state.sample || mode === 'replace') { state.tx = []; state.opening = 0; }
        state.sample = false;
        if (Number.isFinite(opening)) state.opening = round2(opening);
        state.tx.push(...added);
      });
      return added.length;
    },
    clearAll() { change(() => { state = { v: 1, opening: 0, sample: false, tx: [] }; }); },
    canUndo: () => undoStack.length > 0,
    undo() {
      if (!undoStack.length) return false;
      state = parse(undoStack.pop()); save(); emit(); return true;
    },
    /* month: 'YYYY-MM' or 'all'. carry = balance brought in, close = balance at the end. */
    summary(month = 'all') {
      const all = rows();
      const list = month === 'all' ? all : all.filter((t) => t.date.startsWith(month));
      const sum = (k) => list.reduce((s, t) => s + (t.type === k ? cents(t.amt) : 0), 0) / 100;
      let carry = state.opening;
      if (month !== 'all') for (const t of all) if (t.date.slice(0, 7) < month) carry = t.bal;
      const income = sum('in'), expense = sum('out');
      return { rows: list, income, expense, carry, net: round2(income - expense), close: round2(carry + income - expense) };
    },
    /* Months that hold data plus the current month, newest first. */
    months() {
      return [...new Set([today().slice(0, 7), ...state.tx.map((t) => t.date.slice(0, 7))])].sort().reverse();
    },
  };
})();
