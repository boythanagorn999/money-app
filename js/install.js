/* Makes the hosted copy installable: offline cache plus a bar that offers the install. */
{
  const HIDE = 'money-app-install-hidden';
  const ua = navigator.userAgent;
  const bar = document.getElementById('installBar');
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const inChatApp = /\bLine\/|FBAN|FBAV|Instagram/.test(ua);
  let prompt = null;
  let later = false;
  try { later = !!localStorage.getItem(HIDE); } catch { /* storage is blocked */ }

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* still works online */ });
  }
  /* Ask the browser not to clear the saved records when the disk runs low. */
  if (installed) navigator.storage?.persist?.().catch(() => {});

  const show = () => { bar.hidden = installed || later; };
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; show(); });
  addEventListener('appinstalled', () => { bar.hidden = true; App.toast('ติดตั้งแล้ว เปิดจากไอคอนได้เลย'); });
  if (isIOS || inChatApp) show();

  document.getElementById('installBtn').onclick = async () => {
    if (prompt) {
      const p = prompt;
      prompt = null; /* the browser allows one use */
      p.prompt();
      await p.userChoice;
      bar.hidden = true;
    } else if (inChatApp) {
      App.ask('เปิดในเบราว์เซอร์ก่อน', 'หน้านี้เปิดอยู่ในแอปแชต จึงยังติดตั้งไม่ได้\nแตะเมนูที่มุมจอ แล้วเลือกเปิดใน Safari หรือ Chrome จากนั้นกดติดตั้งอีกครั้ง\n\nรายการที่บันทึกในแอปแชตจะไม่ตามไปด้วย', [], 'เข้าใจแล้ว');
    } else {
      App.ask('ติดตั้งบน iPhone หรือ iPad', '1. แตะปุ่มแชร์ของเบราว์เซอร์\n2. เลือก “เพิ่มไปยังหน้าจอโฮม”\n3. แตะ “เพิ่ม”\n\nให้เริ่มบันทึกหลังเปิดจากไอคอน เพราะแอปที่ติดตั้งเก็บข้อมูลแยกจากเบราว์เซอร์', [], 'เข้าใจแล้ว');
    }
  };
  document.getElementById('installLater').onclick = () => {
    later = true; bar.hidden = true;
    try { localStorage.setItem(HIDE, '1'); } catch { /* only for this visit */ }
  };
}
