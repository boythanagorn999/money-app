/* App shell: page routing, the month filter shared by both pages, dialogs, toasts, formatting. */
const App = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const TH_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const nf = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (n) => (n < 0 ? '−' : '') + nf.format(Math.abs(n));
  const baht = (n) => (n < 0 ? '−' : '') + '฿' + nf.format(Math.abs(n));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const thDate = (s) => { const [y, m, d] = s.split('-').map(Number); return `${d} ${TH[m - 1]} ${y + 543}`; };
  const thMonth = (s, full = true) => { if (s === 'all') return 'ทุกเดือน'; const [y, m] = s.split('-').map(Number); return full ? `${TH_FULL[m - 1]} ${y + 543}` : `${TH[m - 1]} ${String(y + 543).slice(2)}`; };

  /* "1,250.50", "฿1250", "๑๒๓" -> number; NaN when it is not a number */
  const parseMoney = (v) => {
    const s = String(v).replace(/[๐-๙]/g, (c) => c.charCodeAt(0) - 0xe50).replace(/[฿,\s]/g, '').replace(/^−/, '-');
    return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
  };

  let month = Store.today().slice(0, 7);
  const pages = {};
  let page = 'home';

  const render = () => {
    if (month !== 'all' && !Store.months().includes(month)) month = Store.today().slice(0, 7);
    $('#sampleBar').hidden = !Store.isSample();
    $('#memoryBar').hidden = !Store.isMemoryOnly();
    $('#undoBtn').disabled = !Store.canUndo();
    pages[page]?.render();
  };
  const route = () => {
    page = location.hash === '#excel' ? 'excel' : 'home';
    for (const p of ['home', 'excel']) {
      $('#page-' + p).hidden = p !== page;
      const a = $('#nav-' + p);
      p === page ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
    }
    scrollTo(0, 0);
    render();
  };

  let toastTimer;
  const toast = (text, { undo = false } = {}) => {
    const t = $('#toast');
    t.replaceChildren(document.createTextNode(text));
    if (undo) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = 'เลิกทำ';
      b.onclick = () => { Store.undo(); t.hidden = true; };
      t.append(b);
    }
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
  };

  /* In-page replacement for confirm(). buttons: [{label, value, kind}] ; resolves null when dismissed. */
  const ask = (title, body, buttons, cancel = 'ยกเลิก') => new Promise((done) => {
    const d = $('#askDlg');
    $('#askTitle').textContent = title;
    $('#askBody').textContent = body;
    let value = null;
    $('#askBtns').replaceChildren(...[...buttons, { label: cancel, value: null, kind: 'ghost' }].map((b) => {
      const el = document.createElement('button');
      el.type = 'button'; el.className = 'btn ' + (b.kind || ''); el.textContent = b.label;
      el.onclick = () => { value = b.value; d.close(); };
      return el;
    }));
    d.onclose = () => done(value);
    d.showModal();
  });

  /* Saves a Blob: through the claude.ai viewer when present, else a normal browser download. */
  const saveFile = async (filename, blob) => {
    if (window.claude?.use) {
      const dl = await Promise.race([window.claude.use('downloads'), new Promise((r) => setTimeout(r, 8000, null))]);
      if (!dl) { toast('หน้านี้ดาวน์โหลดไม่ได้ ให้ใช้ปุ่มคัดลอกแล้ววางใน Excel แทน'); return false; }
      try { await dl.save({ filename, data: blob }); return true; } catch { toast('ยังไม่ได้บันทึกไฟล์'); return false; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return true;
  };

  const start = () => {
    /* a message still showing would offer to undo the wrong change */
    Store.subscribe(() => { $('#toast').hidden = true; render(); });
    addEventListener('hashchange', route);
    $('#undoBtn').onclick = () => { if (Store.undo()) toast('เลิกทำแล้ว'); };
    $('#clearSample').onclick = () => { Store.clearAll(); toast('พร้อมเริ่มบันทึกของคุณแล้ว', { undo: true }); };
    for (const p of Object.values(pages)) p.init?.();
    route();
  };

  return {
    $, esc, money, baht, thDate, thMonth, parseMoney, toast, ask, saveFile, start,
    register(name, api) { pages[name] = api; },
    month: () => month,
    setMonth(m) { month = m; render(); },
    go(p) { location.hash = p === 'excel' ? 'excel' : 'home'; },
  };
})();
