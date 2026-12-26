/* node tests/smoke.js : drives the built one-file app like a user and checks it against a ledger worked out here. */
const fs = require('fs'), os = require('os'), path = require('path');
const vm = require('vm');
const { chromium } = require('playwright');
const APP = 'file://' + path.join(__dirname, '..', 'dist', 'money-app.html');
const box = vm.createContext({ Buffer, console, setTimeout, TextDecoder });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../vendor/xlsx.bundle.js'), 'utf8'), box);
const XLSX = vm.runInContext('XLSX', box);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'money-smoke-'));

let failed = 0, passed = 0;
const check = (name, got, want = true) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? passed++ : failed++;
  if (!ok) console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);
};
const fmt = (c) => (c < 0 ? '−' : '') + (Math.floor(Math.abs(c) / 100)).toLocaleString('en-US') + '.' + String(Math.abs(c) % 100).padStart(2, '0');
const pad = (n) => String(n).padStart(2, '0');

/* Three months ending with the current one; all money here is whole satang. */
const now = new Date();
const M = [2, 1, 0].map((b) => { const d = new Date(now.getFullYear(), now.getMonth() - b, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; });
const OPENING = 100050;
const entries = () => [
  [M[1] + '-05', 'out', 'อาหาร', 'ก๋วยเตี๋ยวเรือ น้ำตก', 10],
  [M[1] + '-05', 'out', 'อาหาร', 'ผู้ใหญ่ซื้อน้ำปั่น', 20],
  [M[1] + '-01', 'in', 'เงินเดือน', '', 2500000],
  [M[0] + '-28', 'out', 'ที่พัก', 'ค่าเช่า "ห้อง 5"', 650000],
  [M[0] + '-28', 'in', 'ค้าขาย', '=1+1', 123456],
  [M[0] + '-01', 'out', 'เดินทาง', '<img src=x onerror="window.pwned=1">', 4275],
  [M[2] + '-01', 'in', 'โบนัส', '=cmd|\' /C calc\'!A0', 1000001],
  [M[2] + '-01', 'out', 'ช้อปปิ้ง', 'ของขวัญ 🎁👨‍👩‍👧', 99999],
  [M[2] + '-01', 'out', 'สุขภาพ', "it's -5 & <b>", 33],
  [M[1] + '-28', 'out', 'บันเทิง', 'ก'.repeat(200), 76000],
  [M[1] + '-28', 'in', 'ดอกเบี้ย', '+66 81', 7],
  [M[0] + '-15', 'out', 'น้ำไฟเน็ต', '@home', 124065],
  [M[2] + '-01', 'out', 'อาหาร', 'ย้อนหลัง', 111],
  [M[1] + '-15', 'out', 'อาหาร', '007', 5555],
  [M[0] + '-15', 'in', 'งานเสริม', '1/2', 70000],
].map(([date, type, cat, note, c], i) => ({ date, type, cat, note, c, i }));
const ledger = (list, opening = OPENING) => {
  let bal = opening;
  return [...list].sort((a, b) => (a.date === b.date ? a.i - b.i : a.date < b.date ? -1 : 1))
    .map((t) => ({ ...t, bal: bal += t.type === 'in' ? t.c : -t.c }));
};
const brief = (l) => l.map((t) => [t.date, t.type, t.cat, t.note, t.c, t.bal]);

const run = async (browser, name, options) => {
  const ENTRIES = entries();
  const ctx = await browser.newContext({ acceptDownloads: true, ...options });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const T = (s) => `${name}: ${s}`;
  const text = (s, p = page) => p.locator(s).innerText();
  const stored = (p = page) => p.evaluate(() => Store.rows().map((t) => [t.date, t.type, t.cat, t.note, Math.round(t.amt * 100), Math.round(t.bal * 100)]));
  const go = async (where) => { await page.click('#nav-' + where); await page.waitForFunction((w) => !document.querySelector('#page-' + w).hidden && (w === 'home' || App.$('#xSumBal').textContent), where); };
  /* the spreadsheet as shown, for one sheet */
  const gridRows = () => page.evaluate(() => [...document.querySelectorAll('.xr')].sort((a, b) => a._r - b._r)
    .filter((r) => r._r > 0 && !r.classList.contains('draft')).map((r) => [...r.children].slice(1).map((c) => c.textContent)));
  const cell = async (ref, value) => {
    await page.fill('#xName', ref); await page.press('#xName', 'Enter');
    await page.keyboard.press('F2'); await page.locator('.xed').fill(value); await page.keyboard.press('Enter');
  };
  const month = async (m) => page.evaluate((v) => App.setMonth(v), m);

  await page.goto(APP);
  check(T('starts on sample data'), await page.locator('#sampleBar').isVisible());
  await page.click('#clearSample');
  check(T('cleared'), await text('#hClose'), '฿0.00');
  await page.click('#hOpen'); await page.fill('#oAmt', '1,000.50'); await page.press('#oAmt', 'Enter');
  check(T('opening'), await text('#hClose'), '฿' + fmt(OPENING));

  for (const t of ENTRIES) {
    await page.click(`#hForm [data-type=${t.type}]`);
    await page.click(`#hForm [data-cat="${t.cat}"]`);
    await page.fill('#qAmt', String(t.c / 100)); await page.fill('#qNote', t.note); await page.fill('#qDate', t.date);
    await page.press('#qNote', 'Enter');
  }
  let want = ledger(ENTRIES);
  check(T('stored ledger'), await stored(), brief(want));

  const verifyPages = async (label) => {
    for (const m of [...M, 'all']) {
      await go('home'); await month(m);
      const list = want.filter((t) => m === 'all' || t.date.startsWith(m));
      const sum = (k) => list.reduce((s, t) => s + (t.type === k ? t.c : 0), 0);
      const close = list.at(-1).bal;
      check(T(`${label} ${m} page 1 balance`), await text('#hClose'), (close < 0 ? '−฿' : '฿') + fmt(Math.abs(close)));
      check(T(`${label} ${m} page 1 totals`), [await text('#hIn'), await text('#hOut')], [(sum('in') ? '+' : '') + fmt(sum('in')), (sum('out') ? '−' : '') + fmt(sum('out'))]);
      check(T(`${label} ${m} page 1 rows`), await page.locator('.h-row .h-money small').allInnerTexts(), [...list].reverse().map((t) => 'เหลือ ' + fmt(t.bal)));
      await go('excel');
      check(T(`${label} ${m} page 2 totals`), [await text('#xSumIn'), await text('#xSumOut'), await text('#xSumBal')], [fmt(sum('in')), fmt(sum('out')), fmt(close)]);
      const shown = await gridRows();
      check(T(`${label} ${m} page 2 rows`), shown.map((r) => [r[1], r[2], r[3], r[4], r[5]]).slice(0, 8),
        list.map((t) => [t.note, t.cat, t.type === 'in' ? fmt(t.c) : '', t.type === 'out' ? fmt(t.c) : '', fmt(t.bal)]).slice(0, 8));
    }
  };
  await verifyPages('entered');

  /* page 2 edit -> page 1, and back; undo works from the other page */
  await month('all');
  const target = want[2], row = 5;
  await cell('E' + row, target.type === 'out' ? '=10.10+20.20' : '30.30');
  await go('home');
  target.type = 'out'; target.c = 3030;
  const orig = ENTRIES.find((e) => e.i === target.i), was = { ...orig };
  Object.assign(orig, { type: 'out', c: 3030, cat: (await page.evaluate(() => Store.rows()[2])).cat });
  want = ledger(ENTRIES);
  check(T('page 2 edit reaches page 1'), await text('#hClose'), '฿' + fmt(want.at(-1).bal));
  await page.click('#undoBtn');
  Object.assign(orig, was); want = ledger(ENTRIES);
  check(T('undo from page 1'), await stored(), brief(want));

  await page.locator('.h-row').first().click();
  await page.fill('#eNote', 'แก้จากหน้าแรก'); await page.fill('#eAmt', '๑๒.๓๔'); await page.press('#eAmt', 'Enter');
  Object.assign(ENTRIES.find((e) => e.i === want.at(-1).i), { note: 'แก้จากหน้าแรก', c: 1234 });
  want = ledger(ENTRIES);
  await verifyPages('edited');

  await page.reload();
  check(T('reload keeps everything'), await stored(), brief(want));

  /* search and delete with undo */
  await go('home'); await month('all');
  await page.fill('#hFind', 'น้ำปั่น');
  check(T('search'), await page.locator('.h-row').count(), 1);
  await page.locator('.h-row').click(); await page.click('#hDel');
  check(T('delete'), (await stored()).length, ENTRIES.length - 1);
  await page.click('#toast button');
  check(T('undo delete'), await stored(), brief(want));
  await page.fill('#hFind', '');

  /* second tab */
  const two = await ctx.newPage();
  await two.goto(APP + '#excel');
  await two.evaluate(() => Store.setOpening(5));
  await page.waitForFunction(() => Store.opening() === 5);
  check(T('other tab redraws'), (await text('#hCarry')).includes('฿5.00'));
  await page.evaluate(() => Store.setOpening(1000.5));
  await two.waitForFunction(() => Store.opening() === 1000.5);
  check(T('and back'), await stored(two), brief(want));
  await two.close();

  /* export: values, formulas, text cells */
  await go('excel'); await month('all');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#xExport')]);
  const file = path.join(tmp, name + '.xlsx');
  await dl.saveAs(file);
  const wb = XLSX.read(fs.readFileSync(file, 'base64'), { type: 'base64' }), ws = wb.Sheets[wb.SheetNames[0]];
  const v = (a) => ws[a]?.v ?? '';
  const serial = (d) => Date.UTC(...d.split('-').map((x, i) => x - (i === 1))) / 864e5 + 25569;
  check(T('export carry'), v('F2'), OPENING / 100);
  check(T('export rows'), want.map((_, i) => 'ABCDEF'.split('').map((c) => v(c + (i + 3)))),
    want.map((t) => [serial(t.date), t.note, t.cat, t.type === 'in' ? t.c / 100 : '', t.type === 'out' ? t.c / 100 : '', t.bal / 100]));
  check(T('export notes are text'), want.every((_, i) => !ws['B' + (i + 3)]?.f));
  let calc = v('F2');
  check(T('export formulas'), want.every((_, i) => { const n = i + 3; calc = Math.round((calc + (v('D' + n) || 0) - (v('E' + n) || 0)) * 100) / 100; return ws['F' + n].f === `F${n - 1}+D${n}-E${n}` && calc === v('F' + n); }));

  /* clear, import, append, replace */
  const load = async (button) => { await page.setInputFiles('#xFile', file); await page.click(`#askBtns button:text-is("${button}")`); };
  await page.evaluate(() => Store.clearAll());
  await load('นำเข้า');
  await page.waitForFunction(() => Store.rows().length > 0);
  check(T('export, clear, import is identical'), await stored(), brief(want));
  await load('เพิ่มต่อท้าย');
  await page.waitForFunction((n) => Store.rows().length > n, want.length);
  check(T('append doubles'), (await stored()).length, want.length * 2);
  await load('แทนที่ทั้งหมด');
  await page.waitForFunction((n) => Store.rows().length === n, want.length);
  check(T('replace is identical'), await stored(), brief(want));

  /* a new row typed on page 2 */
  await month('all'); await page.click('#xAdd');
  const n = want.length + 3;
  for (const [c, val] of [['A', '29/2/2567'], ['B', 'วันอธิกสุรทิน'], ['E', '0.30']]) await cell(c + n, val);
  check(T('typed leap-day row'), (await stored())[0].slice(0, 2).concat((await stored())[0].slice(3)), ['2024-02-29', 'out', 'วันอธิกสุรทิน', 30, OPENING - 30]);
  await go('home');
  check(T('its balance on page 1'), await text('#hClose'), '฿' + fmt(want.at(-1).bal - 30));

  for (const where of ['home', 'excel']) {
    await go(where);
    check(T(where + ' has no sideways scroll'), await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  check(T('notes never run'), await page.evaluate(() => window.pwned === undefined));
  check(T('no script errors'), errors, []);
  await ctx.close();
};

const typing = async (browser) => {
  const page = await browser.newPage();
  await page.goto(APP);
  await page.click('#clearSample');
  const add = async (keys, amt) => {
    await page.focus('#qDate'); await page.keyboard.type(keys);
    await page.fill('#qAmt', amt); await page.press('#qAmt', 'Enter');
  };
  await add('12202569', '50');
  check('Buddhist year in the date box', await page.evaluate(() => Store.rows()[0].date), '2026-12-20');
  await add('02292024', '1');
  check('typed 29 Feb is kept', await page.evaluate(() => Store.rows()[0].date), '2024-02-29');
  check('undo offer is showing', await page.locator('#toast').isVisible());
  await page.evaluate(() => Store.setOpening(9));
  check('undo offer goes away after a newer change', await page.locator('#toast').isVisible(), false);
  await page.locator('.h-row').first().click();
  await page.fill('#eDate', ''); await page.press('#eAmt', 'Enter');
  check('edit without a date is not saved as today', [await page.locator('#hEdit').isVisible(), await page.evaluate(() => Store.rows()[0].date)], [true, '2024-02-29']);
  await page.close();
};

const badStorage = async (browser) => {
  const open = async (init) => { const c = await browser.newContext(); await c.addInitScript(init); const p = await c.newPage(); await p.goto(APP); return p; };
  let p = await open(() => { if (!localStorage.getItem('money-app-v1')) localStorage.setItem('money-app-v1', '{"tx":[1,'); });
  check('corrupt storage: opens empty and keeps a copy', await p.evaluate(() => [Store.rows().length, localStorage.getItem('money-app-v1-broken')]), [0, '{"tx":[1,']);
  p = await open(() => { localStorage.setItem('money-app-v1', '{"tx":[null,{"date":"2026-01-01","type":"in","amt":5}]}'); });
  check('one broken row does not lose the others', await p.evaluate(() => Store.rows().map((t) => t.amt)), [5]);
  p = await open(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }));
  await p.fill('#qAmt', '0.1'); await p.press('#qAmt', 'Enter');
  await p.fill('#qAmt', '0.2'); await p.press('#qAmt', 'Enter');
  check('blocked storage: still works and warns', [await p.locator('#hClose').innerText(), await p.locator('#memoryBar').isVisible()], ['−฿0.30', true]);
};

(async () => {
  const browser = await chromium.launch();
  try {
    await run(browser, 'desktop', { viewport: { width: 1280, height: 900 } });
    await run(browser, 'phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await typing(browser);
    await badStorage(browser);
  } catch (e) { failed++; console.log('FAIL', e.stack); }
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
