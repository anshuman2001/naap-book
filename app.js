'use strict';
/* Naap Book — tailoring measurement + order book.
   All data lives on this phone in IndexedDB. Backup/Restore via a JSON file.
   Flow: customer → Naya order → add kapde (each: naap, tag, rang/pattern, photo, qty × rate) → total, advance → slip → pickup. */

// ---------- Garments & fields ----------
const FIELDS = {
  length:['Length','लंबाई'], chest:['Chest','छाती'], waist:['Waist','कमर/पेट'], hip:['Seat / Hip','सीट'],
  shoulder:['Shoulder','कंधा'], sleeve:['Sleeve','बाजू'], collar:['Collar / Neck','कॉलर'], cuff:['Cuff','कफ'],
  armhole:['Armhole','मुड्ढा'], bicep:['Bicep','डोला'], thigh:['Thigh','जांघ'], knee:['Knee','घुटना'],
  bottom:['Bottom / Mohri','मोहरी'], rise:['Rise / Fly',''], ghera:['Ghera (Flare)','घेरा'], back:['Cross Back','पीठ'],
  bust:['Bust / Chest','छाती'], upperchest:['Upper Chest','ऊपरी छाती'], underbust:['Under Bust','नीचे छाती'],
  frontneck:['Front Neck','आगे गला'], backneck:['Back Neck','पीछे गला'], sleeveround:['Sleeve Round','बाजू मोहरी'],
  apex:['Apex / Point','पॉइंट'], slit:['Slit','चाक'],
};
const FIT = ['Slim','Regular','Loose'];
const BASE_FIELDS = Object.keys(FIELDS);
const BASE_GARMENTS = [
  {k:'shirt',  n:'Shirt',   f:['length','chest','waist','hip','shoulder','sleeve','collar','cuff','armhole'], o:{Fit:FIT, Sleeve:['Full','Half'], Pocket:['None','1','2']}},
  {k:'pant',   n:'Pant',    f:['length','waist','hip','thigh','knee','bottom','rise'], o:{Fit:FIT, Pleats:['Flat','1 Pleat','2 Pleat']}},
  {k:'kurta',  n:'Kurta',   f:['length','chest','waist','hip','shoulder','sleeve','collar','armhole','ghera'], o:{Fit:FIT}},
  {k:'pajama', n:'Pajama',  f:['length','waist','hip','thigh','knee','bottom'], o:{Style:['Churidar','Straight','Aligarhi']}},
  {k:'coat',   n:'Coat / Suit', f:['length','chest','waist','hip','shoulder','sleeve','collar','back','bicep'], o:{Fit:FIT, Buttons:['1','2','3','Double']}},
  {k:'safari', n:'Safari',  f:['length','chest','waist','hip','shoulder','sleeve','collar'], o:{Fit:FIT, Sleeve:['Full','Half']}},
  {k:'jacket', n:'Nehru Jacket', f:['length','chest','waist','hip','shoulder','collar'], o:{Fit:FIT}},
  {k:'sherwani',n:'Sherwani',f:['length','chest','waist','hip','shoulder','sleeve','collar','ghera'], o:{Fit:FIT}},
  // Ladies
  {k:'blouse', n:'Blouse',  f:['length','bust','upperchest','underbust','waist','shoulder','sleeve','sleeveround','armhole','frontneck','backneck','apex'],
    o:{Sleeve:['Sleeveless','Short','Elbow','3/4','Full'], Opening:['Front','Back','Side'], Padding:['No','Yes']}},
  {k:'suit',   n:'Suit / Kameez', f:['length','bust','waist','hip','shoulder','sleeve','sleeveround','armhole','frontneck','backneck','ghera','slit'],
    o:{Neck:['Round','V','Boat','Collar','Square'], Sleeve:['Sleeveless','Short','Elbow','3/4','Full']}},
  {k:'salwar', n:'Salwar / Bottom', f:['length','waist','hip','thigh','knee','bottom'], o:{Style:['Salwar','Patiala','Churidar','Palazzo','Straight Pant']}},
  {k:'lehenga',n:'Lehenga', f:['length','waist','hip','ghera'], o:{'Can-can':['No','Yes']}},
  {k:'gown',   n:'Gown / Frock', f:['length','bust','waist','hip','shoulder','sleeve','armhole','frontneck','backneck','ghera'], o:{Sleeve:['Sleeveless','Short','Elbow','3/4','Full']}},
  {k:'other',  n:'Other',   f:['length','chest','waist','hip','shoulder','sleeve'], o:{}},
];
for (const g of BASE_GARMENTS) g.s = ['blouse','suit','salwar','lehenga','gown'].includes(g.k) ? 'f' : g.k === 'other' ? 'b' : 'm';
// Live list = built-in garments (with any field changes) + the tailor's own garments, "Other" last.
// settings.customF {key:[label,'']}, settings.customG [{k,n,f}], settings.gFields {garmentKey:[fields]}
const GARMENTS = [];
let G = {};
const gOf = k => G[k] || G.other;
function applyCustom() {
  for (const k of Object.keys(FIELDS)) if (!BASE_FIELDS.includes(k)) delete FIELDS[k];
  const s = settings;   // called only after settings are loaded
  for (const [k, v] of Object.entries(s.customF || {})) FIELDS[k] = [v[0], v[1] || ''];
  const gf = s.gFields || {};
  const fix = g => ({...g, f: (gf[g.k] || g.f).filter(k => FIELDS[k])});
  const base = BASE_GARMENTS.map(fix);
  const custom = (s.customG || []).map(g => fix({k: g.k, n: g.n, f: g.f || [], o: {}, s: g.s || 'b', custom: true, hidden: !!g.hidden}));
  GARMENTS.length = 0;
  GARMENTS.push(...base.filter(g => g.k !== 'other'), ...custom.filter(g => !g.hidden), base.find(g => g.k === 'other'));
  G = Object.fromEntries([...GARMENTS, ...custom].map(g => [g.k, g]));   // hidden ones still name their old naap
}
// Customer Male/Female → sirf unke kapde (s: 'm' male, 'f' female, 'b' dono). Gender nahi chuna to sab.
const GENDER = {m: 'Male', f: 'Female'};
const garmentsFor = (c, keep) => {
  const gd = c && c.gender;
  return GARMENTS.filter(g => !gd || (g.s || 'b') === 'b' || g.s === gd || g.k === keep);
};

// ---------- Helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const app = $('#app');
const dayOf = ts => { const d = new Date(ts); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const today = () => dayOf(Date.now());
const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return dayOf(d.getTime()); };
const fmtMobile = m => m && m.length === 10 ? m.slice(0, 5) + ' ' + m.slice(5) : (m || '');
const fmtDate = s => {
  if (!s) return '';
  if (s === today()) return 'Today';
  const y = new Date(Date.now() - 864e5); y.setMinutes(y.getMinutes() - y.getTimezoneOffset());
  if (s === y.toISOString().slice(0, 10)) return 'Yesterday';
  return new Date(s + 'T00:00').toLocaleDateString('en-IN', {day:'numeric', month:'short', year:'numeric'});
};
const FR = {0.125:'⅛',0.25:'¼',0.375:'⅜',0.5:'½',0.625:'⅝',0.75:'¾',0.875:'⅞'};
function fmtVal(v, unit) {
  if (v === '' || v == null || isNaN(v)) return '';
  v = +v;
  if (unit !== 'cm') {
    const w = Math.floor(v), f = Math.round((v - w) * 1000) / 1000;
    if (f === 0) return String(w);
    if (FR[f]) return (w ? w : '') + FR[f];
  }
  return String(Math.round(v * 100) / 100);
}
const num = s => { s = String(s ?? '').trim().replace(',', '.'); if (!s) return null; const n = parseFloat(s); return isFinite(n) && n >= 0 ? n : null; };
const int = s => { s = String(s ?? '').replace(/[^\d.]/g, ''); return s ? Math.round(+s) : null; };
const rs = n => '₹' + Math.round(+n || 0).toLocaleString('en-IN');
const fieldLabel = k => (FIELDS[k] || [k])[0];
const COLORS = ['#22355a','#8a5a10','#1f7a5c','#7b3a6b','#2f5d8a','#9a4b2b','#4b5a1f','#5a3fa0'];
const avatarColor = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
const initials = n => n.trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
const avatar = (c, lg) => `<div class="avatar${lg ? ' lg' : ''}" style="background:${avatarColor(c.name + c.mobile)}">${esc(initials(c.name))}</div>`;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2400); }
const sortMeas = (a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt;
const naapSummary = (m, n = 4) => Object.entries((m && m.values) || {}).slice(0, n).map(([k, v]) => `${fieldLabel(k).split(' ')[0]} ${fmtVal(v, m.unit)}`).join(' · ');

const ICON = {
  search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  gear:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  edit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  phone:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>',
  wa:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1s-.5-.1-.7.1-.8 1-.9 1.2-.3.2-.6.1a8.2 8.2 0 0 1-4.1-3.6c-.3-.5.3-.5.9-1.6.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6a1.1 1.1 0 0 0-.8.4 3.4 3.4 0 0 0-1.1 2.5 5.9 5.9 0 0 0 1.2 3.1 13.5 13.5 0 0 0 5.2 4.6c1.9.8 2.7.9 3.6.8a3.1 3.1 0 0 0 2-1.4 2.5 2.5 0 0 0 .2-1.4c-.1-.1-.3-.2-.6-.3ZM12 21.8a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4a9.8 9.8 0 1 1 8.3 4.6ZM20.5 3.5A11.9 11.9 0 0 0 1.8 17.9L.1 24l6.3-1.6A11.9 11.9 0 0 0 24 12a11.8 11.8 0 0 0-3.5-8.5Z"/></svg>',
  share:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v14"/></svg>',
  copy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  chev:'<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>',
  camera:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
  slip:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
  bag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/></svg>',
  lock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  x:'<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

// ---------- Dialogs ----------
function ask(msg, okText = 'Haan', danger = true) {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlg-box fade"><p>${esc(msg)}</p><div class="btn-row" style="margin:0">
      <button class="btn ghost" data-a="0">Nahi</button><button class="btn ${danger ? 'red' : 'primary'}" data-a="1">${esc(okText)}</button></div></div>`;
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-a]');
      if (b || e.target === d) { d.remove(); res(!!(b && b.dataset.a === '1')); }
    });
    document.body.appendChild(d);
  });
}
function payDialog(due, title) {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlg-box fade"><p>${esc(title)}</p>
      ${due > 0 ? `<div class="small muted" style="margin:-8px 0 12px">Baaki: <b>${rs(due)}</b></div>` : ''}
      <input class="input" id="payamt" inputmode="numeric" placeholder="Amount ₹" value="${due > 0 ? due : ''}" style="font-size:24px;font-weight:700">
      ${due > 0 ? `<div class="chips wrap" style="margin:10px 0 0"><button class="chip sm" data-amt="${due}">Poora ${rs(due)}</button>
        ${due >= 200 ? `<button class="chip sm" data-amt="${Math.round(due / 2)}">Aadha ${rs(Math.round(due / 2))}</button>` : ''}</div>` : ''}
      <div class="err" id="payerr"></div>
      <div class="btn-row" style="margin:16px 0 0"><button class="btn ghost" data-a="0">Cancel</button><button class="btn primary" data-a="1">Save</button></div></div>`;
    const inp = d.querySelector('#payamt');
    d.addEventListener('click', e => {
      const ch = e.target.closest('[data-amt]'); if (ch) { inp.value = ch.dataset.amt; return; }
      const b = e.target.closest('[data-a]');
      if (e.target === d || (b && b.dataset.a === '0')) { d.remove(); return res(null); }
      if (b) {
        const v = int(inp.value);
        if (!v) { d.querySelector('#payerr').textContent = 'Sahi amount likhiye'; return; }
        d.remove(); res(v);
      }
    });
    document.body.appendChild(d); setTimeout(() => { inp.focus(); inp.select(); }, 50);
  });
}
function pickupDialog(due) {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlg-box fade"><p>Customer kapde le gaya?</p>
      ${due > 0 ? `<div class="small" style="margin:-8px 0 14px">Abhi <b style="color:var(--red)">${rs(due)}</b> baaki hai.</div>
        <button class="btn wa full" data-a="paid">Haan, ${rs(due)} bhi mil gaye</button>
        <button class="btn ghost full" data-a="only">Sirf pickup (paise baad me)</button>`
      : `<button class="btn wa full" data-a="only">Haan, pickup ho gaya</button>`}
      <button class="btn ghost full" data-a="0">Cancel</button></div>`;
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-a]');
      if (e.target === d || (b && b.dataset.a === '0')) { d.remove(); return res(null); }
      if (b) { d.remove(); res(b.dataset.a); }
    });
    document.body.appendChild(d);
  });
}

// ---------- Database (IndexedDB on the phone) ----------
let db;
function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('naapbook', 4);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('customers')) d.createObjectStore('customers', {keyPath:'id'}).createIndex('mobile', 'mobile');
      if (!d.objectStoreNames.contains('measurements')) d.createObjectStore('measurements', {keyPath:'id'}).createIndex('customerId', 'customerId');
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', {keyPath:'k'});
      if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', {keyPath:'id'}).createIndex('measurementId', 'measurementId');
      if (!d.objectStoreNames.contains('orders')) d.createObjectStore('orders', {keyPath:'id'}).createIndex('customerId', 'customerId');
      // v4: kharcha + karigar payments, voice notes per order, old notebook pages per customer
      if (!d.objectStoreNames.contains('ledger')) d.createObjectStore('ledger', {keyPath:'id'});
      if (!d.objectStoreNames.contains('voices')) d.createObjectStore('voices', {keyPath:'id'}).createIndex('orderId', 'orderId');
      if (!d.objectStoreNames.contains('pages')) d.createObjectStore('pages', {keyPath:'id'}).createIndex('customerId', 'customerId');
    };
    r.onblocked = () => toast('App ek aur tab me khula hai — use band karke dobara kholiye');
    r.onsuccess = () => { db = r.result; db.onversionchange = () => { db.close(); location.reload(); }; res(db); };
    r.onerror = () => rej(r.error);
  });
}
const P = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const store = (s, mode = 'readonly') => db.transaction(s, mode).objectStore(s);
const dbAll = s => P(store(s).getAll());
const dbGet = (s, k) => P(store(s).get(k));
const dbPut = (s, v) => P(store(s, 'readwrite').put(v));
const dbDel = (s, k) => P(store(s, 'readwrite').delete(k));
const measFor = async cid => (await P(store('measurements').index('customerId').getAll(cid))).sort(sortMeas);
const ordersFor = async cid => (await P(store('orders').index('customerId').getAll(cid))).filter(o => o.items.length).sort((a, b) => b.createdAt - a.createdAt);

// ---------- Cloth photos (kept 30 days, then deleted automatically) ----------
const PHOTO_DAYS = 30, MAX_PHOTOS = 3;
const photosFor = async mid => mid ? (await P(store('photos').index('measurementId').getAll(mid))).sort((a, b) => a.createdAt - b.createdAt) : [];
const photoDaysLeft = p => Math.max(0, PHOTO_DAYS - Math.floor((Date.now() - p.createdAt) / 864e5));
async function cleanupPhotos() {   // cloth photos and voice notes; notebook pages are kept forever
  const cut = Date.now() - PHOTO_DAYS * 864e5;
  for (const p of await dbAll('photos')) if (p.createdAt < cut) await dbDel('photos', p.id);
  for (const v of await dbAll('voices')) if (v.createdAt < cut) await dbDel('voices', v.id);
}
const voicesFor = async oid => (await P(store('voices').index('orderId').getAll(oid))).sort((a, b) => a.createdAt - b.createdAt);
const pagesFor = async cid => (await P(store('pages').index('customerId').getAll(cid))).sort((a, b) => a.createdAt - b.createdAt);
async function deletePhotosOf(mid) { for (const p of await photosFor(mid)) await dbDel('photos', p.id); }
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
async function compressImage(file, max = 1280, q = 0.72) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImg(url);
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * s); cv.height = Math.round(img.naturalHeight * s);
    const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height);
    x.drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise(r => cv.toBlob(r, 'image/jpeg', q));
  } finally { URL.revokeObjectURL(url); }
}
const blobToDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
const urlCache = new Map();
const photoURL = p => { if (!urlCache.has(p.id)) urlCache.set(p.id, URL.createObjectURL(p.blob)); return urlCache.get(p.id); };
function showPhoto(src) {
  const d = document.createElement('div'); d.className = 'dlg viewer';
  d.innerHTML = `<img src="${esc(src)}" alt="Kapde ki photo">`;
  d.addEventListener('click', () => d.remove());
  document.body.appendChild(d);
}
const voiceURL = v => { if (!urlCache.has(v.id)) urlCache.set(v.id, URL.createObjectURL(v.blob)); return urlCache.get(v.id); };
// Records from the mic (max 2 min). Resolves to a Blob, or null if cancelled / not possible.
async function recordVoice() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast('Is phone/browser me recording nahi chalti'); return null; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({audio: true}); }
  catch (e) { toast('Mic ki permission nahi mili'); return null; }
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
  let rec;
  try { rec = new MediaRecorder(stream, type ? {mimeType: type} : undefined); }
  catch (e) { stream.getTracks().forEach(t => t.stop()); toast('Recording shuru nahi ho payi'); return null; }
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlg-box fade" style="text-align:center"><div class="recdot"></div><p style="margin:10px 0 4px">Bol rahe hain… <b id="rect">0:00</b></p>
      <div class="small muted" style="margin-bottom:14px">Zyada se zyada 2 minute</div>
      <div class="btn-row" style="margin:0"><button class="btn ghost" data-a="0">Cancel</button><button class="btn primary" data-a="1">■ Stop & save</button></div></div>`;
    let keep = false, t0 = Date.now();
    const tick = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000); const el = d.querySelector('#rect');
      if (el) el.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      if (s >= 120) stop(true);
    }, 300);
    const stop = k => { keep = k; clearInterval(tick); if (rec.state !== 'inactive') rec.stop(); d.remove(); };
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      res(keep && chunks.length ? new Blob(chunks, {type: rec.mimeType || type || 'audio/webm'}) : null);
    };
    d.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) stop(b.dataset.a === '1'); });
    document.body.appendChild(d);
    rec.start(1000);
  });
}

// ---------- Orders & payment (whole rupees) ----------
// order = {id, customerId, no, date, delivery, items:[{id, measurementId, garment, qty, rate, color, tag}],
//          payments:[{id, amount, date, at, kind:'advance'|'payment'}], pickedUp:'YYYY-MM-DD'|null, createdAt, updatedAt,
//          stage:'new'|'cutting'|'silai'|'ready', readyAt, trial:'YYYY-MM-DD'}
// item also: karigar (id), kRate (karigar ko ek ka ₹)
const itemAmt = it => (it.rate || 0) * (it.qty || 1);
const orderTotal = o => o.items.some(it => it.rate != null) ? o.items.reduce((s, it) => s + itemAmt(it), 0) : null;
const sumPay = (o, kind) => o.payments.filter(p => !kind || p.kind === kind).reduce((s, p) => s + (+p.amount || 0), 0);
function payInfo(o) {
  const total = orderTotal(o), paid = sumPay(o), advance = sumPay(o, 'advance');
  const due = total != null ? Math.max(0, total - paid) : 0;
  const state = total == null ? '' : due === 0 ? 'Paid' : paid > 0 ? 'Partially paid' : 'Unpaid';
  return {total, paid, advance, due, state, cls: due === 0 ? 'ok' : paid > 0 ? 'part' : 'due', label: total == null ? '' : due ? 'Baaki ' + rs(due) : 'Paid'};
}
const itemsLabel = o => o.items.map(it => gOf(it.garment).n + (it.qty > 1 ? ' ×' + it.qty : '')).join(', ');
// Kaam ki stage: new → cutting → silai → ready; pickedUp means delivered.
const STAGES = [['new', 'Naya'], ['cutting', 'Cutting'], ['silai', 'Silai'], ['ready', 'Ready']];
const stageName = o => o.pickedUp ? 'Delivered' : (STAGES.find(s => s[0] === (o.stage || 'new')) || STAGES[0])[1];
function orderBadges(o) {
  const p = payInfo(o);
  const late = !o.pickedUp && o.delivery && o.delivery < today();
  const st = o.pickedUp ? `<span class="badge ok">Pickup ✓</span>`
    : (o.stage === 'ready' ? `<span class="badge ok">Ready ✓</span>` : o.stage && o.stage !== 'new' ? `<span class="badge part">${esc(stageName(o))}</span>` : '') +
      `<span class="badge ${late ? 'due' : 'wait'}">${late ? 'Late · ' : ''}${o.delivery ? 'Delivery ' + esc(fmtDate(o.delivery)) : 'Pending'}</span>` +
      (o.trial && o.trial >= today() ? `<span class="badge wait">Trial ${esc(fmtDate(o.trial))}</span>` : '');
  return st + (p.label ? `<span class="badge ${p.cls}">${esc(p.label)}</span>` : '');
}
function readyText(c, o) {
  const p = payInfo(o);
  const L = [`Namaste ${c.name} ji,`, '', `Aapke kapde taiyaar hain ✅`, `Order #${o.no}: ${itemsLabel(o)}`];
  if (p.total != null) L.push(p.due ? `Baaki: *${rs(p.due)}*` : 'Payment: poora mil gaya ✓');
  L.push('', 'Jab time mile, aakar le jaiye. Slip saath laayein.');
  if (settings.shop) L.push('', `— ${settings.shop}${settings.shopMobile ? ' (' + fmtMobile(settings.shopMobile) + ')' : ''}`);
  return L.join('\n');
}
const waLink = (c, text) => `https://wa.me/91${c.mobile}?text=${encodeURIComponent(text)}`;
const orderRow = (o, c, withName) => `
  <a class="row" href="#/o/${o.id}">${withName ? avatar(c) : `<div class="dot">#${esc(o.no || '')}</div>`}
    <div class="main"><div class="title">${withName ? esc(c.name) + ' <span class="muted small">· #' + esc(o.no || '') + '</span>' : esc(itemsLabel(o))}</div>
      <div class="meta">${withName ? esc(itemsLabel(o)) + ' · ' : ''}${esc(fmtDate(o.date))}${orderTotal(o) != null ? ' · ' + rs(orderTotal(o)) : ''}</div>
      <div class="meta badges">${orderBadges(o)}</div></div>${ICON.chev}</a>`;

// ---------- State ----------
let customers = [];          // kept in memory for instant search
let settings = {shop:'', shopMobile:'', unit:'in', lastBackup:0, nextNo:1, rates:{},
  karigars:[], kRates:{}, customG:[], customF:{}, gFields:{}};
const karigarName = id => ((settings.karigars || []).find(k => k.id === id) || {name: 'Karigar'}).name;
const state = {q:''};
const byId = id => customers.find(c => c.id === id);
async function saveSettings() { await dbPut('meta', {k:'settings', ...settings}); }
async function saveCustomer(c) {
  c.nameLower = c.name.toLowerCase();
  await dbPut('customers', c);
  const i = customers.findIndex(x => x.id === c.id);
  if (i >= 0) customers[i] = c; else customers.push(c);
}
async function touchCustomer(cid) {
  const c = byId(cid); if (!c) return;
  const ms = await measFor(cid);
  c.count = ms.length; c.lastGarment = ms[0] ? ms[0].garment : ''; c.lastDate = ms[0] ? ms[0].date : '';
  c.updatedAt = Date.now();
  await saveCustomer(c);
}
let persistAsked = false;
function askPersist() { if (persistAsked) return; persistAsked = true; navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); }

// ---------- Router ----------
let renderId = 0, replacing = null;
const curHash = () => location.hash.slice(1) || '/';
const stack = [curHash()];
const go = (h, replace) => {
  if (replace) { stack[stack.length - 1] = h; replacing = h; location.replace('#' + h); }
  else location.hash = h;
};
function back(parent) {
  if (stack.length > 1 && stack[stack.length - 2] === parent) history.back();
  else go(parent, true);
}
window.addEventListener('hashchange', () => {
  const h = curHash();
  if (replacing === h) replacing = null;
  else if (stack.length > 1 && stack[stack.length - 2] === h) stack.pop();
  else if (stack[stack.length - 1] !== h) stack.push(h);
  route();
});
function route() {
  const h = curHash();
  const [path, qs] = h.split('?');
  const p = path.split('/').filter(Boolean);
  const q = new URLSearchParams(qs || '');
  const id = ++renderId;
  window.scrollTo(0, 0);
  const done = () => id === renderId;
  if (!p.length) return Home(done);
  if (p[0] === 'new') return CustomerForm(null, q);
  if (p[0] === 'c' && p[2] === 'edit') return CustomerForm(p[1], q);
  if (p[0] === 'c' && p[2] === 'add') return NaapForm(p[1], null, q, done);
  if (p[0] === 'c' && p[2] === 'order') return NewOrder(p[1]);
  if (p[0] === 'c') return CustomerView(p[1], done);
  if (p[0] === 'm' && p[2] === 'edit') return NaapForm(null, p[1], q, done);
  if (p[0] === 'm') return NaapView(p[1], done);
  if (p[0] === 'o' && p[2] === 'item') return ItemForm(p[1], p[3] || null, q, done);
  if (p[0] === 'o') return OrderView(p[1], done);
  if (p[0] === 'orders') return Orders(q, done);
  if (p[0] === 'settings' && p[1] === 'garment') return GarmentEdit(p[2] || null, done);
  if (p[0] === 'settings') return Settings(done);
  if (p[0] === 'karigar' && p[1]) return KarigarView(p[1], done);
  if (p[0] === 'karigar') return Karigars(done);
  if (p[0] === 'report') return Report(q, done);
  if (p[0] === 'job' && p[1]) return JobView(decodeURIComponent(p[1]));
  if (p[0] === 'job') return JobImport(q);
  if (p[0] === 'jobs') return JobsList();
  if (p[0] === 'upd') return UpdateView(q, done);
  go('/', true);
}
const header = (title, sub, backTo, right = '') => `
  <header class="top">
    <button class="icon-btn" data-back="${esc(backTo)}" aria-label="Back">${ICON.back}</button>
    <div class="grow"><h1>${esc(title)}</h1>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}</div>${right}
  </header>`;
app.addEventListener('click', e => { const b = e.target.closest('[data-back]'); if (b) back(b.dataset.back); });

// ---------- Home: search + order tiles + recent ----------
function Home(done) {
  app.innerHTML = `
  <header class="top">
    <div class="brand"><div class="logo"></div><div class="grow"><h1>${esc(settings.shop || 'Naap Book')}</h1>
      <p class="sub">${customers.length} customer${customers.length === 1 ? '' : 's'} · phone me saved</p></div></div>
    ${hasPin() ? `<button class="icon-btn" id="lockbtn" aria-label="Lock">${ICON.lock}</button>` : ''}
    <a class="icon-btn" href="#/settings" aria-label="Settings">${ICON.gear}</a>
  </header>
  <div class="search-wrap"><div class="search">${ICON.search}
    <input id="q" type="search" enterkeyhint="search" placeholder="Naam ya mobile number…" autocomplete="off" value="${esc(state.q)}">
    <button class="clear" id="clr" aria-label="Clear" ${state.q ? '' : 'hidden'}>${ICON.x}</button></div></div>
  ${backupNudge()}
  ${jobs.length ? `<div class="sec">Mera kaam (karigar) <span>${jobs.filter(j => j.status !== 'done').length} baaki</span></div>
    <div class="list">${sortJobs(jobs).slice(0, 4).map(jobRow).join('')}</div>
    ${jobs.length > 4 ? `<a class="btn ghost block" href="#/jobs" style="margin-top:8px">Sab kaam dekho</a>` : ''}` : ''}
  <div id="otiles"></div>
  <div id="results" class="fade"></div>
  <a class="fab" href="#/new">${ICON.plus}<span>New customer</span></a>`;
  const lb = $('#lockbtn'); if (lb) lb.addEventListener('click', lockNow);
  const inp = $('#q'), clr = $('#clr');
  inp.addEventListener('input', () => { state.q = inp.value; clr.hidden = !state.q; renderResults(); });
  clr.addEventListener('click', () => { state.q = ''; inp.value = ''; clr.hidden = true; renderResults(); inp.focus(); });
  renderResults();
  allOrders().then(list => {
    const box = $('#otiles'); if (!box || !done() || !list.length) return;
    const t = today(), tm = addDays(t, 1);
    let pending = 0, late = 0, dueAmt = 0, dueCount = 0, todayIn = 0;
    for (const {o} of list) {
      if (!o.pickedUp) { pending++; if (o.delivery && o.delivery < t) late++; }
      const d = payInfo(o).due; if (d) { dueAmt += d; dueCount++; }
      for (const p of o.payments) if (p.date === t) todayIn += +p.amount || 0;
    }
    // Kaam ki list: late, aaj, kal ki delivery; aaj/kal ka trial
    const open = list.filter(x => !x.o.pickedUp);
    const grp = [
      ['Late — delivery nikal gayi', open.filter(x => x.o.delivery && x.o.delivery < t), 'due'],
      ['Aaj dena hai', open.filter(x => x.o.delivery === t), 'wait'],
      ['Kal dena hai', open.filter(x => x.o.delivery === tm), 'wait'],
      ['Trial aaj / kal', open.filter(x => x.o.trial === t || x.o.trial === tm), 'part'],
    ].filter(g => g[1].length);
    box.innerHTML = `<div class="tiles">
      <a class="tile" href="#/orders?f=pending"><b>${pending}</b><span>Dene baaki${late ? ` · <em>${late} late</em>` : ''}</span></a>
      <a class="tile" href="#/orders?f=due"><b>${rs(dueAmt)}</b><span>Paise baaki (${dueCount})</span></a></div>
      <div class="tiles">
      <a class="tile" href="#/report"><b>${rs(todayIn)}</b><span>Aaj aaye · Hisaab 📊</span></a>
      <a class="tile" href="#/karigar"><b>${(settings.karigars || []).length}</b><span>Karigar 👷</span></a></div>
      ${grp.map(([title, rows, cls]) => `<div class="sec"><span class="badge ${cls}" style="margin:0">${esc(title)}</span> <span>${rows.length}</span></div>
        <div class="list">${rows.map(({o, c}) => orderRow(o, c, true)).join('')}</div>`).join('')}`;
  }).catch(() => {});
}
function hl(text, q) {
  if (!q) return esc(text);
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
}
function renderResults() {
  const box = $('#results'); if (!box) return;
  const q = state.q.trim();
  if (!customers.length) {
    if (jobs.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="empty"><div class="big">✂️</div><h3>Naap Book me swagat hai</h3>
      <p>Customer aaye to neeche <b>New customer</b> dabaiye, phir <b>Naya order</b> me unke kapde jodiye.</p></div>`;
    return;
  }
  let list, title;
  const digits = q.replace(/\D/g, '');
  const isNum = q && /^[\d\s+-]+$/.test(q);
  if (!q) {
    list = [...customers].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40);
    title = 'Recent customers';
  } else {
    const ql = q.toLowerCase();
    list = customers.filter(c => isNum ? c.mobile.includes(digits) : c.nameLower.includes(ql));
    if (!isNum) {
      const starts = c => c.nameLower.startsWith(ql) || c.nameLower.includes(' ' + ql);
      list.sort((a, b) => (starts(b) - starts(a)) || b.updatedAt - a.updatedAt);
    } else list.sort((a, b) => b.updatedAt - a.updatedAt);
    list = list.slice(0, 100);
    title = list.length ? `${list.length} mile` : '';
  }
  const rows = list.map(c => `
    <a class="row" href="#/c/${c.id}">${avatar(c)}
      <div class="main"><div class="title">${isNum ? esc(c.name) : hl(c.name, q)}</div>
        <div class="meta">${isNum ? hl(fmtMobile(c.mobile), fmtMobile(digits).trim()) : esc(fmtMobile(c.mobile))}</div></div>
      <div class="end">${c.count ? `${c.count} naap<br>${esc(fmtDate(c.lastDate))}` : 'No naap'}</div>${ICON.chev}
    </a>`).join('');
  let add = '';
  if (q && !list.length) {
    const param = isNum ? 'mobile=' + encodeURIComponent(digits) : 'name=' + encodeURIComponent(q);
    add = `<div class="empty"><h3>“${esc(q)}” nahi mila</h3><p>Naya customer bana dein?</p>
      <a class="btn gold" href="#/new?${param}">${ICON.plus} Add “${esc(q)}”</a></div>`;
  }
  box.innerHTML = (title ? `<div class="sec">${title}</div>` : '') + (rows ? `<div class="list">${rows}</div>` : '') + add;
}
function backupNudge() {
  if (!customers.length) return '';
  const days = settings.lastBackup ? Math.floor((Date.now() - settings.lastBackup) / 864e5) : null;
  if (days !== null && days < 7) return '';
  return `<div class="banner">💾 <div>${days === null ? '<b>Abhi tak backup nahi liya.</b>' : `<b>${days} din</b> se backup nahi liya.`}</div>
    <a class="btn sm gold" href="#/settings">Backup</a></div>`;
}

// ---------- Customer add / edit ----------
function CustomerForm(id, q) {
  const c = id ? byId(id) : null;
  if (id && !c) return go('/', true);
  const name = c ? c.name : (q.get('name') || '');
  const mobile = c ? c.mobile : (q.get('mobile') || '');
  app.innerHTML = header(c ? 'Edit customer' : 'New customer', '', c ? '/c/' + c.id : '/') + `
  <form class="card form fade" id="f" novalidate>
    <div class="field"><label for="n">Naam (Name)</label>
      <input class="input" id="n" autocomplete="off" autocapitalize="words" value="${esc(name)}" placeholder="e.g. Ramesh Sharma" required></div>
    <div class="field"><label for="m">Mobile number</label>
      <input class="input" id="m" type="tel" inputmode="numeric" maxlength="14" value="${esc(mobile)}" placeholder="10 digit mobile">
      <div class="err" id="e"></div></div>
    <div class="field" style="margin:0"><label>Male / Female</label>
      <div class="chips wrap gpick" id="gd">${Object.entries(GENDER).map(([k, t]) => `<button type="button" class="chip${(c ? c.gender : q.get('g')) === k ? ' on' : ''}" data-gd="${k}">${k === 'm' ? '👨' : '👩'} ${t}</button>`).join('')}</div>
      <div class="small muted" style="margin-top:6px">Chunne par order me sirf unke kapde dikhenge.</div></div>
  </form>
  <div class="savebar"><div class="in">
    <button class="btn ghost" data-back="${c ? '/c/' + c.id : '/'}">Cancel</button>
    <button class="btn primary" id="save">${c ? 'Save' : 'Save customer'}</button></div></div>`;
  const n = $('#n'), m = $('#m'), e = $('#e');
  let gender = c ? (c.gender || '') : '';
  $('#gd').addEventListener('click', ev => {
    const b = ev.target.closest('[data-gd]'); if (!b) return;
    gender = gender === b.dataset.gd ? '' : b.dataset.gd;
    $$('#gd .chip').forEach(x => x.classList.toggle('on', x.dataset.gd === gender));
  });
  (name ? m : n).focus();
  const submit = async ev => {
    ev && ev.preventDefault();
    const nm = n.value.trim().replace(/\s+/g, ' ');
    let mb = m.value.replace(/\D/g, '');
    if (mb.length === 12 && mb.startsWith('91')) mb = mb.slice(2);
    if (mb.length === 11 && mb.startsWith('0')) mb = mb.slice(1);
    e.innerHTML = '';
    if (!nm) { e.textContent = 'Naam likhiye.'; n.focus(); return; }
    if (!/^[6-9]\d{9}$/.test(mb)) { e.textContent = 'Sahi 10 digit mobile number likhiye.'; m.focus(); return; }
    const dup = customers.find(x => x.mobile === mb && (!c || x.id !== c.id));
    if (dup) { e.innerHTML = `Ye number pehle se <b>${esc(dup.name)}</b> ke naam hai. <a href="#/c/${dup.id}" style="text-decoration:underline">Open karein</a>`; return; }
    const now = Date.now();
    const rec = c ? {...c, name:nm, mobile:mb, gender, updatedAt:now} : {id:uid(), name:nm, mobile:mb, gender, createdAt:now, updatedAt:now, count:0};
    await saveCustomer(rec);
    askPersist();
    toast(c ? 'Saved ✓' : 'Customer saved ✓');
    if (c) back('/c/' + rec.id);
    else { state.q = ''; go('/c/' + rec.id, true); }
  };
  $('#f').addEventListener('submit', submit);
  $('#save').addEventListener('click', submit);
}

// ---------- Customer profile: orders + naap history ----------
async function CustomerView(id, done) {
  const c = byId(id);
  if (!c) return go('/', true);
  const [ms, os, pages] = [await measFor(id), await ordersFor(id), await pagesFor(id)];
  if (!done()) return;
  const latest = {};
  ms.forEach(m => { if (!latest[m.garment]) latest[m.garment] = m; });
  const gcards = Object.values(latest).map(m => {
    const keys = Object.keys(m.values || {}).slice(0, 4);
    return `<a class="gcard" href="#/m/${m.id}"><div class="gname">${esc(gOf(m.garment).n)}</div><div class="gdate">${esc(fmtDate(m.date))}</div>
      ${keys.map(k => `<div class="kv"><span>${esc(fieldLabel(k))}</span><b>${esc(fmtVal(m.values[k], m.unit))}</b></div>`).join('')}</a>`;
  }).join('');
  const hist = ms.map(m => `<a class="row" href="#/m/${m.id}"><div class="dot">${esc(gOf(m.garment).n.slice(0, 2).toUpperCase())}</div>
      <div class="main"><div class="title">${esc(gOf(m.garment).n)} <span class="muted small">· ${esc(fmtDate(m.date))}</span></div>
      <div class="meta">${esc(naapSummary(m) || (m.notes || '').slice(0, 60) || '—')}</div></div>${ICON.chev}</a>`).join('');
  app.innerHTML = header(c.name, fmtMobile(c.mobile), '/', `<a class="icon-btn" href="#/c/${c.id}/edit" aria-label="Edit">${ICON.edit}</a>`) + `
  <div class="fade">
  <section class="card hero">${avatar(c, true)}
    <div class="grow"><h2>${esc(c.name)}</h2><div class="muted">${esc(fmtMobile(c.mobile))}${c.gender ? ' · ' + GENDER[c.gender] : ''}</div>
      ${c.gender ? '' : `<div class="chips wrap gpick" style="margin-top:8px">${Object.entries(GENDER).map(([k, t]) => `<button class="chip sm" data-setgd="${k}">${k === 'm' ? '👨' : '👩'} ${t}</button>`).join('')}</div>`}
      <div class="actions"><a class="pill" href="tel:+91${c.mobile}">${ICON.phone} Call</a>
        <a class="pill wa" href="https://wa.me/91${c.mobile}" target="_blank" rel="noopener">${ICON.wa} WhatsApp</a></div></div>
  </section>
  <div class="btn-row"><a class="btn gold" href="#/c/${c.id}/order">${ICON.bag} Naya order</a>
    <a class="btn ghost" href="#/c/${c.id}/add">${ICON.plus} Sirf naap</a></div>
  ${os.length ? `<div class="sec">Orders <span>${os.length}</span></div><div class="list">${os.map(o => orderRow(o, c, false)).join('')}</div>` : ''}
  ${ms.length ? `<div class="sec">Latest naap</div><div class="ggrid">${gcards}</div>
    <div class="sec">Naap history <span>${ms.length}</span></div><div class="list tl">${hist}</div>`
    : (os.length ? '' : `<div class="empty"><div class="big">🧵</div><h3>Abhi koi order nahi</h3><p>Upar <b>Naya order</b> dabaiye aur kapde jodiye.</p></div>`)}
  <div class="sec">Purani copy ke page <span>${pages.length || ''}</span></div>
  <div class="card">
    <div class="thumbs">${pages.map(pg => `<div class="thumb"><img src="${photoURL(pg)}" alt="Copy ka page" data-view>
      <button class="x" data-rmpg="${esc(pg.id)}" aria-label="Page hatao">${ICON.x}</button></div>`).join('')}
      <label class="thumb add">${ICON.camera}<span>Page ki photo</span><input type="file" accept="image/*" id="pgpic" hidden></label></div>
    <div class="small muted" style="margin-top:8px">Purani naap copy me is customer ka page ho to uski photo rakh lo. Ye photo <b>hamesha</b> rehti hai aur backup me jaati hai.</div>
  </div>
  <button class="btn danger block" id="delc" style="margin-top:28px">Delete customer</button>
  </div>`;
  $$('[data-view]').forEach(im => im.addEventListener('click', () => showPhoto(im.src)));
  $$('[data-setgd]').forEach(b => b.addEventListener('click', async () => {
    await saveCustomer({...c, gender: b.dataset.setgd, updatedAt: Date.now()}); toast(GENDER[b.dataset.setgd] + ' ✓'); route();
  }));
  $('#pgpic').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { await dbPut('pages', {id: uid(), customerId: c.id, blob: await compressImage(f, 1800, 0.8), createdAt: Date.now()}); askPersist(); toast('Page save ho gaya ✓'); route(); }
    catch (err) { toast('Photo load nahi hui'); }
  });
  $$('[data-rmpg]').forEach(b => b.addEventListener('click', async () => {
    if (!await ask('Ye page ki photo hata dein? Wapas nahi aayegi.', 'Hatao')) return;
    await dbDel('pages', b.dataset.rmpg); toast('Page hata diya'); route();
  }));
  $('#delc').addEventListener('click', async () => {
    if (!await ask(`${c.name}, unke ${os.length} order aur ${ms.length} naap delete karein? Ye wapas nahi aayega.`, 'Delete')) return;
    for (const m of ms) { await deletePhotosOf(m.id); await dbDel('measurements', m.id); }
    for (const o of await P(store('orders').index('customerId').getAll(c.id))) {
      for (const v of await voicesFor(o.id)) await dbDel('voices', v.id);
      await dbDel('orders', o.id);
    }
    for (const pg of pages) await dbDel('pages', pg.id);
    await dbDel('customers', c.id);
    customers = customers.filter(x => x.id !== c.id);
    toast('Deleted');
    go('/', true);
  });
}

// ---------- Naap editor (shared by "Sirf naap" and order items) ----------
function newDraft(m, from) {
  const src = m || from || {};
  const values = {}; for (const k in (src.values || {})) values[k] = String(src.values[k]);
  return {
    garment: src.garment || 'shirt', values, options: {...(src.options || {})}, extras: (src.extras || []).map(x => ({...x})),
    notes: m ? (m.notes || '') : '', date: m ? m.date : today(), photos: [], removed: [],
    origGarment: m ? m.garment : null, origKeys: m ? Object.keys(m.values || {}) : [],
  };
}
// Garment's fields, plus any field this saved naap already has (so nothing is lost if a field was removed later)
const fieldsFor = d => { const f = gOf(d.garment).f; return f.concat(d.garment === d.origGarment ? d.origKeys.filter(k => !f.includes(k)) : []); };
function syncDraft(d) {
  $$('[data-f]').forEach(i => { d.values[i.dataset.f] = i.value; });
  $$('.extra').forEach((row, i) => { if (d.extras[i]) { d.extras[i].label = row.querySelector('.l').value; d.extras[i].value = row.querySelector('.v').value; } });
  const v = (id, k, o = d) => { const e = $(id); if (e) o[k] = e.value; };
  v('#notes', 'notes'); v('#date', 'date');
  if (d.item) { v('#itag', 'tag', d.item); v('#icolor', 'color', d.item); v('#iqty', 'qty', d.item); v('#irate', 'rate', d.item); v('#ikrate', 'kRate', d.item); }
}
// ctx: {unit, lastOf(g), isNew, item:boolean, onGarment(g)}
function renderEditor(d, ctx) {
  const g = gOf(d.garment);
  const last = ctx.lastOf(d.garment);
  $$('#gchips .chip').forEach(b => b.classList.toggle('on', b.dataset.g === d.garment));
  const amt = d.item ? (int(d.item.rate) || 0) * Math.max(1, int(d.item.qty) || 1) : 0;
  $('#body').innerHTML = `
    <div class="card fade">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px">
        <div class="lbl" style="margin:0">Naap (${ctx.unit === 'cm' ? 'cm' : 'inch'})</div>
        ${last && ctx.isNew ? `<button class="btn sm ghost" id="copylast">${ICON.copy} Pichla naap bharo</button>` : ''}
      </div>
      ${d.prefilled ? `<div class="hint">Pichla naap (${esc(fmtDate(d.prefilled))}) bhar diya hai — badla ho to sudhar lijiye.</div>` : ''}
      <div class="mgrid">${fieldsFor(d).map(k => { const F = FIELDS[k] || [k, '']; return `
        <label class="mf"><div class="ml">${esc(F[0])}${F[1] ? `<span>${esc(F[1])}</span>` : ''}</div>
          <input data-f="${k}" inputmode="decimal" enterkeyhint="next" autocomplete="off" value="${esc(d.values[k] || '')}">
          <div class="last">${last && last.values && last.values[k] != null ? 'Pichla: ' + esc(fmtVal(last.values[k], last.unit)) : ''}</div></label>`; }).join('')}
      </div>
      <div style="margin-top:14px">${d.extras.map((x, i) => `
        <div class="extra"><input class="input l" placeholder="Naam (e.g. Belly)" value="${esc(x.label)}">
          <input class="input v" inputmode="decimal" placeholder="Naap" value="${esc(x.value)}">
          <button class="x" data-rm="${i}" aria-label="Remove">${ICON.x}</button></div>`).join('')}</div>
      <button class="btn sm ghost" id="addx">${ICON.plus} Aur naap jodo</button>
    </div>
    ${Object.keys(g.o).length ? `<div class="card">${Object.entries(g.o).map(([grp, opts]) => `
      <div class="lbl">${esc(grp)}</div><div class="chips wrap" style="margin-bottom:12px">${opts.map(o =>
        `<button class="chip sm${d.options[grp] === o ? ' on' : ''}" data-og="${esc(grp)}" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>`).join('')}</div>` : ''}
    <div class="card">
      <div class="lbl">${d.item ? 'Kapda (cloth) — pehchan ke liye' : 'Kapde ki photo'}</div>
      ${d.item ? `<div class="mgrid two" style="margin-bottom:12px">
        <div class="field" style="margin:0"><label for="itag">Tag / Article no.</label><input class="input" id="itag" autocomplete="off" value="${esc(d.item.tag)}" placeholder="e.g. A-102"></div>
        <div class="field" style="margin:0"><label for="icolor">Rang / Pattern</label><input class="input" id="icolor" autocomplete="off" value="${esc(d.item.color)}" placeholder="e.g. Blue check"></div>
      </div>` : ''}
      <div class="thumbs">${d.photos.map((p, i) => `
        <div class="thumb"><img src="${photoURL(p)}" alt="Kapde ki photo ${i + 1}" data-view="${i}">
          <button class="x" data-rmp="${i}" aria-label="Photo hatao">${ICON.x}</button></div>`).join('')}
        ${d.photos.length < MAX_PHOTOS ? `<label class="thumb add">${ICON.camera}<span>Photo lo</span>
          <input type="file" accept="image/*" id="pic" hidden></label>` : ''}
      </div>
      <div class="small muted" style="margin-top:8px">Photo ${PHOTO_DAYS} din baad apne aap hat jaati hai.</div>
    </div>
    ${d.item ? `<div class="card">
      <div class="lbl">Silai ka rate</div>
      <div class="mgrid two">
        <div class="field" style="margin:0"><label for="iqty">Qty (kitne)</label><input class="input" id="iqty" inputmode="numeric" value="${esc(d.item.qty)}"></div>
        <div class="field" style="margin:0"><label for="irate">Rate ₹ (ek ka)</label><input class="input" id="irate" inputmode="numeric" value="${esc(d.item.rate)}" placeholder="0"></div>
      </div>
      <div class="amtline" id="iamt">${amt ? `Is kapde ka total: <b>${rs(amt)}</b>` : ''}</div>
    </div>
    <div class="card">
      <div class="lbl">Karigar (kaun silega)</div>
      ${(settings.karigars || []).length ? `<div class="chips wrap" style="margin-bottom:10px">
        <button class="chip sm${!d.item.karigar ? ' on' : ''}" data-kg="">Khud / koi nahi</button>
        ${settings.karigars.map(k => `<button class="chip sm${d.item.karigar === k.id ? ' on' : ''}" data-kg="${esc(k.id)}">${esc(k.name)}</button>`).join('')}</div>
        ${d.item.karigar ? `<div class="field" style="margin:0"><label for="ikrate">Karigar ko ek ka ₹ (silai mazdoori)</label>
          <input class="input" id="ikrate" inputmode="numeric" value="${esc(d.item.kRate)}" placeholder="0"></div>` : ''}`
      : `<div class="small muted">Abhi koi karigar nahi jode. <a href="#/karigar" style="text-decoration:underline">Karigar jodo</a></div>`}
    </div>` : ''}
    <div class="card">
      <div class="field" ${d.item ? 'style="margin:0"' : ''}><label for="notes">Notes / Style</label>
        <textarea class="input" id="notes" placeholder="e.g. Pet thoda bahar, loose fitting pasand…">${esc(d.notes)}</textarea></div>
      ${d.item ? '' : `<div class="field" style="margin:0"><label for="date">Date</label>
        <input class="input" id="date" type="date" value="${esc(d.date)}" max="${today()}"></div>`}
    </div>`;
  const rerender = () => renderEditor(d, ctx);
  const inputs = $$('[data-f]');
  inputs.forEach((inp, i) => inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); (inputs[i + 1] || $('#itag') || $('#notes')).focus(); }
  }));
  if (d.item) {
    const upd = () => { const a = (int($('#irate').value) || 0) * Math.max(1, int($('#iqty').value) || 1); $('#iamt').innerHTML = a ? `Is kapde ka total: <b>${rs(a)}</b>` : ''; };
    $('#irate').addEventListener('input', upd); $('#iqty').addEventListener('input', upd);
  }
  const cl = $('#copylast');
  if (cl) cl.addEventListener('click', () => {
    syncDraft(d);
    for (const k in last.values) d.values[k] = String(last.values[k]);
    d.options = {...(last.options || {})}; d.extras = (last.extras || []).map(x => ({...x})); d.prefilled = last.date;
    rerender(); toast('Pichla naap bhar diya');
  });
  const pic = $('#pic');
  if (pic) pic.addEventListener('change', async () => {
    const f = pic.files[0]; if (!f) return;
    syncDraft(d);
    try { d.photos.push({id: uid(), blob: await compressImage(f), createdAt: Date.now(), isNew: true}); rerender(); }
    catch (e) { toast('Photo load nahi hui'); }
  });
  $$('[data-rmp]').forEach(b => b.addEventListener('click', e => {
    e.preventDefault(); syncDraft(d);
    const [p] = d.photos.splice(+b.dataset.rmp, 1);
    if (p && !p.isNew) d.removed.push(p.id);
    rerender();
  }));
  $$('[data-view]').forEach(im => im.addEventListener('click', () => showPhoto(im.src)));
  $('#addx').addEventListener('click', () => { syncDraft(d); d.extras.push({label:'', value:''}); rerender(); const ls = $$('.extra .l'); ls[ls.length - 1].focus(); });
  $$('[data-rm]').forEach(b => b.addEventListener('click', () => { syncDraft(d); d.extras.splice(+b.dataset.rm, 1); rerender(); }));
  $$('[data-kg]').forEach(b => b.addEventListener('click', () => {
    syncDraft(d); d.item.karigar = b.dataset.kg;
    const kr = settings.kRates || {};
    if (d.item.karigar && !String(d.item.kRate || '').trim() && kr[d.garment] != null) d.item.kRate = String(kr[d.garment]);
    rerender();
  }));
  $$('[data-og]').forEach(b => b.addEventListener('click', () => {
    syncDraft(d); const grp = b.dataset.og;
    if (d.options[grp] === b.dataset.o) delete d.options[grp]; else d.options[grp] = b.dataset.o;
    rerender();
  }));
}
const allChip = list => list.length < GARMENTS.length ? `<button class="chip more" data-all>Sab kapde ▸</button>` : '';
function editorShell(title, sub, backTo, saveText, list = GARMENTS, cur) {
  const chipsOf = l => l.map(g => `<button class="chip${g.k === cur ? ' on' : ''}" data-g="${g.k}">${esc(g.n)}</button>`).join('');
  app.innerHTML = header(title, sub, backTo) + `
    <div class="sec" style="margin-top:16px">Kapda (Garment)</div>
    <div class="chips" id="gchips">${chipsOf(list)}${allChip(list)}</div>
    <div id="body"></div>
    <div class="savebar"><div class="in">
      <button class="btn ghost" data-back="${esc(backTo)}">Cancel</button>
      <button class="btn primary" id="save">${esc(saveText)}</button></div></div>`;
  $('#gchips').addEventListener('click', e => {
    if (!e.target.closest('[data-all]')) return;
    const on = ($('#gchips .chip.on') || {}).dataset;
    cur = on && on.g; $('#gchips').innerHTML = chipsOf(GARMENTS);
  });
}
// Validates the draft and writes the measurement + photos. Returns the record, or null if invalid.
async function writeNaap(d, c, m, unit, extra = {}, allowEmpty = false) {
  syncDraft(d);
  const g = gOf(d.garment);
  const keys = fieldsFor(d);
  const bad = keys.find(k => String(d.values[k] || '').trim() && num(d.values[k]) == null);
  if (bad) { toast(`${fieldLabel(bad)}: sahi number likhiye`); $(`[data-f="${bad}"]`).focus(); return null; }
  const values = {};
  for (const k of keys) { const n = num(d.values[k]); if (n != null) values[k] = n; }
  const extras = d.extras.map(x => ({label:x.label.trim(), value:x.value.trim()})).filter(x => x.label || x.value);
  const notes = d.notes.trim();
  if (!allowEmpty && !Object.keys(values).length && !extras.length && !notes && !d.photos.length) { toast('Kam se kam ek naap likhiye'); return null; }
  const now = Date.now();
  const rec = {
    ...(m || {}), id: m ? m.id : uid(), customerId: c.id, garment: d.garment, unit,
    values, options: Object.fromEntries(Object.entries(d.options).filter(([grp]) => g.o[grp])),
    extras, notes, date: d.date || today(), createdAt: m ? m.createdAt : now, updatedAt: now, ...extra,
  };
  delete rec.order;
  await dbPut('measurements', rec);
  for (const pid of d.removed) await dbDel('photos', pid);
  for (const p of d.photos) if (p.isNew) { await dbPut('photos', {id: p.id, measurementId: rec.id, customerId: c.id, blob: p.blob, createdAt: p.createdAt}); p.isNew = false; }
  d.removed = [];
  askPersist();
  return rec;
}

// "Sirf naap" — measurement without an order
async function NaapForm(cid, mid, q, done) {
  let m = null;
  if (mid) {
    m = await dbGet('measurements', mid); if (!m) return go('/', true);
    if (m.orderId) {   // naap of an order item is edited from the order
      const o = await dbGet('orders', m.orderId);
      const it = o && o.items.find(x => x.measurementId === m.id);
      if (it) return go(`/o/${o.id}/item/${it.id}`, true);
    }
    cid = m.customerId;
  }
  const c = byId(cid); if (!c) return go('/', true);
  const ms = await measFor(cid);
  const from = q.get('from') ? ms.find(x => x.id === q.get('from')) : null;
  const d = newDraft(m, from);
  if (!m && !from) d.garment = q.get('g') || (ms[0] && ms[0].garment) || garmentsFor(c)[0].k;
  if (m) d.photos = await photosFor(m.id);
  if (!done()) return;
  const unit = m ? (m.unit || 'in') : settings.unit;
  const ctx = {unit, isNew: !m, lastOf: g => ms.find(x => x.garment === g && (!m || x.id !== m.id))};
  editorShell(m ? 'Edit naap' : 'Naya naap', c.name + ' · ' + fmtMobile(c.mobile), m ? '/m/' + m.id : '/c/' + c.id, 'Save naap', garmentsFor(c, d.garment), d.garment);
  $('#gchips').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; syncDraft(d); d.garment = b.dataset.g; renderEditor(d, ctx); });
  renderEditor(d, ctx);
  const on = $('#gchips .chip.on'); if (on) on.scrollIntoView({inline:'center', block:'nearest'});
  $('#save').addEventListener('click', async () => {
    const rec = await writeNaap(d, c, m, unit); if (!rec) return;
    await touchCustomer(c.id);
    toast('Naap saved ✓');
    go('/m/' + rec.id, true);
  });
}

// ---------- Orders ----------
async function NewOrder(cid) {
  const c = byId(cid); if (!c) return go('/', true);
  const no = String(settings.nextNo || 1);
  settings.nextNo = (+no || 0) + 1; await saveSettings();
  const now = Date.now();
  const o = {id: uid(), customerId: c.id, no, date: today(), delivery: '', items: [], payments: [], pickedUp: null, createdAt: now, updatedAt: now};
  await dbPut('orders', o);
  go('/o/' + o.id, true);
}
async function saveOrder(o) { o.updatedAt = Date.now(); await dbPut('orders', o); await touchCustomer(o.customerId); }

async function OrderView(oid, done) {
  const o = await dbGet('orders', oid);
  if (!done()) return;
  if (!o) return go('/', true);
  const c = byId(o.customerId); if (!c) return go('/', true);
  const items = [];
  for (const it of o.items) items.push({it, m: await dbGet('measurements', it.measurementId), photos: await photosFor(it.measurementId)});
  const voices = await voicesFor(o.id);
  if (!done()) return;
  const p = payInfo(o);
  const late = !o.pickedUp && o.delivery && o.delivery < today();
  const addChips = list => list.map(g => `<a class="chip" href="#/o/${o.id}/item?g=${g.k}">+ ${esc(g.n)}</a>`).join('');
  const kids = [...new Set(o.items.map(it => it.karigar).filter(k => k && (settings.karigars || []).some(x => x.id === k)))];
  const kStat = kid => {
    const its = o.items.filter(it => it.karigar === kid);
    const st = its.map(it => it.kStage).filter(Boolean);
    return st.length ? kStageName(st.sort((a, b) => kIdx(a) - kIdx(b))[0]) : its.some(it => it.kSent) ? 'Bheja, jawab nahi aaya' : 'Abhi bheja nahi';
  };
  app.innerHTML = header('Order #' + (o.no || ''), c.name + ' · ' + fmtMobile(c.mobile), '/c/' + c.id) + `
  <div class="fade">
    <div class="card">
      <div class="mgrid two">
        <div class="field" style="margin:0"><label for="ono">Order / Bill no.</label><input class="input" id="ono" value="${esc(o.no)}" autocomplete="off"></div>
        <div class="field" style="margin:0"><label for="odel">Delivery (kab lene aayein)</label><input class="input" id="odel" type="date" value="${esc(o.delivery)}"></div>
        <div class="field" style="margin:0"><label for="otrial">Trial / Fitting (optional)</label><input class="input" id="otrial" type="date" value="${esc(o.trial || '')}"></div>
      </div>
      <div style="margin-top:10px">${o.pickedUp ? `<span class="badge ok">Pickup ✓ ${esc(fmtDate(o.pickedUp))}</span>` : `<span class="badge ${late ? 'due' : 'wait'}">${late ? 'Late' : 'Pending'}</span>`}
        <span class="small muted">· Order date ${esc(fmtDate(o.date))}</span></div>
    </div>
    ${o.items.length && !o.pickedUp ? `<div class="card">
      <div class="lbl">Kaam kahan tak pahuncha?</div>
      <div class="stages">${STAGES.map(([k, t], i) => `<button class="stg${(o.stage || 'new') === k ? ' on' : ''}${STAGES.findIndex(s => s[0] === (o.stage || 'new')) > i ? ' past' : ''}" data-stage="${k}">${i + 1}. ${t}</button>`).join('')}</div>
      ${o.stage === 'ready' ? `<a class="btn wa block" style="margin-top:12px" target="_blank" rel="noopener" href="${waLink(c, readyText(c, o))}">${ICON.wa} Customer ko "Ready" message bhejo</a>` : ''}
    </div>` : ''}
    ${kids.length && !o.pickedUp ? `<div class="card">
      <div class="lbl">Karigar ko kaam bhejo</div>
      ${kids.map(kid => `<div class="krow"><div class="grow"><b>👷 ${esc(karigarName(kid))}</b>
          <div class="small muted">${o.items.filter(it => it.karigar === kid).map(it => esc(gOf(it.garment).n) + (it.qty > 1 ? ' ×' + it.qty : '')).join(', ')} · ${esc(kStat(kid))}</div></div>
        <button class="btn sm wa" data-sendk="${esc(kid)}">${ICON.wa} Bhejo</button>
        ${items.some(x => x.it.karigar === kid && x.photos.length) ? `<button class="btn sm ghost" data-kphoto="${esc(kid)}" aria-label="Photo bhejo">${ICON.camera}</button>` : ''}</div>`).join('')}
      <div class="small muted" style="margin-top:8px">Karigar ko WhatsApp par link jaata hai. Usme poora naap khulta hai. Kaam hone par wo "Ho gaya" dabayega aur aapko link aayega.</div>
    </div>` : ''}
    <div class="card">
      <div class="lbl">Silai ki baat (voice note)</div>
      <div id="voices">${voices.map(v => `<div class="voice"><audio controls preload="metadata" src="${voiceURL(v)}"></audio>
        <span class="small muted">${esc(fmtDate(dayOf(v.createdAt)))}</span>
        <button class="mini" data-rmv="${esc(v.id)}" aria-label="Voice hatao">${ICON.x}</button></div>`).join('')}</div>
      <button class="btn ghost block" id="rec" style="margin-top:${voices.length ? 10 : 0}px">🎤 Bolkar record karo</button>
      <div class="small muted" style="margin-top:6px">Voice note ${PHOTO_DAYS} din baad apne aap hat jaata hai.</div>
    </div>
    <div class="sec">Kapde <span>${o.items.length}</span></div>
    ${items.map(({it, m, photos}, i) => `
      <a class="card icard" href="#/o/${o.id}/item/${it.id}">
        ${photos[0] ? `<img class="ithumb" src="${photoURL(photos[0])}" alt="">` : `<div class="ithumb none">${esc(gOf(it.garment).n.slice(0, 2).toUpperCase())}</div>`}
        <div class="grow">
          <div class="ihead"><b>${i + 1}. ${esc(gOf(it.garment).n)}${it.qty > 1 ? ' × ' + it.qty : ''}</b><span>${it.rate != null ? rs(itemAmt(it)) : ''}</span></div>
          <div class="imeta">${[it.tag ? 'Tag ' + esc(it.tag) : '', it.color ? esc(it.color) : ''].filter(Boolean).join(' · ') || '<span class="muted">Tag / rang nahi likha</span>'}</div>
          ${it.karigar ? `<div class="imeta">👷 ${esc(karigarName(it.karigar))}${it.kRate != null ? ' · ' + rs(it.kRate * (it.qty || 1)) : ''}${it.kStage ? ' · <b>' + esc(kStageName(it.kStage)) + '</b>' : ''}</div>` : ''}
          <div class="imeta muted">${esc(naapSummary(m, 5) || 'Naap nahi likha')}</div>
        </div></a>`).join('')}
    <div class="card">
      <div class="lbl">${o.items.length ? 'Aur kapda jodo' : 'Kya banwana hai? Kapda chuno'}</div>
      <div class="chips wrap" id="ochips">${addChips(garmentsFor(c))}${allChip(garmentsFor(c))}</div>
    </div>
    ${o.items.length ? `
    <div class="card">
      <div class="lbl">Hisaab</div>
      <table class="mtable">
        ${o.items.map((it, i) => `<tr><td>${i + 1}. ${esc(gOf(it.garment).n)}${it.qty > 1 ? ` <span class="h">${it.qty} × ${it.rate != null ? rs(it.rate) : '—'}</span>` : ''}</td><td class="v sm">${it.rate != null ? rs(itemAmt(it)) : '—'}</td></tr>`).join('')}
        <tr class="bal"><td><b>Total</b></td><td class="v">${p.total != null ? rs(p.total) : '—'}</td></tr>
        ${o.payments.map(x => `<tr><td>${x.kind === 'advance' ? 'Advance' : 'Payment'} <span class="h">${esc(fmtDate(x.date))}</span></td>
          <td class="v pay">− ${rs(x.amount)}<button class="mini" data-rmpay="${esc(x.id)}" aria-label="Payment hatao">${ICON.x}</button></td></tr>`).join('')}
        ${p.total != null ? `<tr class="bal"><td><b>${p.due ? 'Baaki' : 'Status'}</b></td><td class="v ${p.due ? 'red' : 'green'}">${p.due ? rs(p.due) : 'Paid ✓'}</td></tr>` : ''}
      </table>
      ${p.state === 'Partially paid' ? `<div class="small" style="margin-top:6px;color:#8a5a10;font-weight:650">Partially paid · ${rs(p.paid)} mil gaye</div>` : ''}
      <div class="btn-row" style="margin:14px 0 0">
        ${p.total == null || p.due ? `<button class="btn ghost" id="paybtn">₹ ${o.payments.length || o.pickedUp ? 'Payment lo' : 'Advance lo'}</button>` : ''}
        ${o.pickedUp ? '' : `<button class="btn wa" id="pickbtn">✓ Pickup ho gaya</button>`}
      </div>
      ${o.pickedUp ? `<button class="linkbtn" id="unpick">Pickup galti se laga? Hatao</button>` : ''}
    </div>
    <button class="btn gold block" id="slipimg">${ICON.slip} Slip banao & WhatsApp karo</button>
    <div class="btn-row">
      <a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/91${c.mobile}?text=${encodeURIComponent(orderText(c, o, items))}">${ICON.wa} Text slip</a>
      <button class="btn ghost" id="share">${ICON.share} Share text</button>
    </div>` : ''}
    <button class="btn danger block" id="delo" style="margin-top:24px">Order delete karo</button>
  </div>`;

  $('#ono').addEventListener('change', async e => {
    o.no = e.target.value.trim(); const n = parseInt(o.no, 10);
    if (n >= (settings.nextNo || 1)) { settings.nextNo = n + 1; await saveSettings(); }
    await saveOrder(o); toast('Saved ✓'); $('.top h1').textContent = 'Order #' + o.no;
  });
  $('#odel').addEventListener('change', async e => { o.delivery = e.target.value; await saveOrder(o); toast('Delivery date saved ✓'); });
  $('#otrial').addEventListener('change', async e => { o.trial = e.target.value; await saveOrder(o); toast('Trial date saved ✓'); });
  $$('[data-stage]').forEach(b => b.addEventListener('click', async () => {
    const st = b.dataset.stage; if ((o.stage || 'new') === st) return;
    o.stage = st; if (st === 'ready') o.readyAt = today(); await saveOrder(o);
    if (st !== 'ready') return reload(`${stageName(o)} ✓`);
    route();
    if (await ask(`Order #${o.no} ready ✓. ${c.name} ko WhatsApp par bata dein?`, 'WhatsApp karo', false)) window.open(waLink(c, readyText(c, o)), '_blank');
  }));
  $$('[data-rmv]').forEach(b => b.addEventListener('click', async () => {
    if (!await ask('Ye voice note hata dein?', 'Hatao')) return;
    await dbDel('voices', b.dataset.rmv); reload('Voice note hata diya');
  }));
  $('#rec').addEventListener('click', async () => {
    const v = await recordVoice(); if (!v) return;
    await dbPut('voices', {id: uid(), orderId: o.id, customerId: c.id, blob: v, mime: v.type, createdAt: Date.now()});
    reload('Voice note save ho gaya ✓');
  });
  $$('[data-view]').forEach(im => im.addEventListener('click', () => showPhoto(im.src)));
  const reload = msg => { toast(msg); route(); };
  $('#ochips').addEventListener('click', e => { if (e.target.closest('[data-all]')) { e.preventDefault(); $('#ochips').innerHTML = addChips(GARMENTS); } });
  $$('[data-sendk]').forEach(b => b.addEventListener('click', async () => { if (await sendJob(o.id, b.dataset.sendk)) route(); }));
  $$('[data-kphoto]').forEach(b => b.addEventListener('click', () => shareJobPhotos(o, c, b.dataset.kphoto, items)));
  const pb = $('#paybtn');
  if (pb) pb.addEventListener('click', async () => {
    const first = !o.payments.length && !o.pickedUp;
    const v = await payDialog(payInfo(o).due, first ? 'Advance lo' : 'Payment lo');
    if (v == null) return;
    o.payments.push({id: uid(), amount: v, date: today(), at: Date.now(), kind: first ? 'advance' : 'payment'});
    await saveOrder(o);
    const q = payInfo(o);
    reload(q.total == null ? `${rs(v)} mila ✓` : q.due ? `${rs(v)} mila · Baaki ${rs(q.due)}` : `${rs(v)} mila · Poora paid ✓`);
  });
  const pk = $('#pickbtn');
  if (pk) pk.addEventListener('click', async () => {
    const due = payInfo(o).due;
    const r = await pickupDialog(due); if (!r) return;
    if (r === 'paid' && due) o.payments.push({id: uid(), amount: due, date: today(), at: Date.now(), kind: 'payment'});
    o.pickedUp = today(); await saveOrder(o);
    reload(r === 'paid' || !due ? 'Pickup ✓ · Poora paid ✓' : `Pickup ✓ · Baaki ${rs(due)}`);
  });
  const un = $('#unpick');
  if (un) un.addEventListener('click', async () => {
    if (!await ask('Pickup wapas "Pending" kar dein?', 'Haan', false)) return;
    o.pickedUp = null; await saveOrder(o); reload('Pickup hata diya');
  });
  $$('[data-rmpay]').forEach(b => b.addEventListener('click', async e => {
    e.preventDefault();
    const x = o.payments.find(y => y.id === b.dataset.rmpay); if (!x) return;
    if (!await ask(`${rs(x.amount)} (${fmtDate(x.date)}) wali payment hata dein?`, 'Hatao')) return;
    o.payments = o.payments.filter(y => y.id !== x.id); await saveOrder(o); reload('Payment hata di');
  }));
  const sh = $('#share');
  if (sh) sh.addEventListener('click', async () => {
    const text = orderText(c, o, items);
    if (navigator.share) { try { await navigator.share({text}); } catch (e) {} }
    else { try { await navigator.clipboard.writeText(text); toast('Copied ✓'); } catch (e) { toast('Share nahi ho paya'); } }
  });
  const si = $('#slipimg');
  if (si) si.addEventListener('click', async () => {
    si.disabled = true;
    try { showSlip(await makeOrderSlip(c, o, items), c); }
    catch (e) { toast('Slip nahi ban payi'); }
    finally { si.disabled = false; }
  });
  $('#delo').addEventListener('click', async () => {
    if (!await ask(`Order #${o.no} aur iske ${o.items.length} kapdon ka naap delete karein? Ye wapas nahi aayega.`, 'Delete')) return;
    for (const it of o.items) { await deletePhotosOf(it.measurementId); await dbDel('measurements', it.measurementId); }
    for (const v of voices) await dbDel('voices', v.id);
    await dbDel('orders', o.id); await touchCustomer(c.id);
    toast('Order deleted'); go('/c/' + c.id, true);
  });
}

// Add / edit one kapda in an order
async function ItemForm(oid, iid, q, done) {
  const o = await dbGet('orders', oid); if (!o) return go('/', true);
  const c = byId(o.customerId); if (!c) return go('/', true);
  const it = iid ? o.items.find(x => x.id === iid) : null;
  if (iid && !it) return go('/o/' + oid, true);
  const m = it ? await dbGet('measurements', it.measurementId) : null;
  const ms = await measFor(c.id);
  const lastOf = g => ms.find(x => x.garment === g && (!m || x.id !== m.id));
  const d = newDraft(m);
  if (m) d.photos = await photosFor(m.id);
  if (!done()) return;
  const fill = g => {   // new item: pre-fill the customer's last naap of this garment
    d.garment = g; const last = lastOf(g);
    const nd = newDraft(null, last); d.values = nd.values; d.options = nd.options; d.extras = nd.extras;
    d.prefilled = last ? last.date : null;
    if (d.item && !d.item.rateTouched) d.item.rate = settings.rates && settings.rates[g] != null ? String(settings.rates[g]) : '';
  };
  d.item = it ? {qty: String(it.qty || 1), rate: it.rate != null ? String(it.rate) : '', color: it.color || '', tag: it.tag || '',
      karigar: it.karigar || '', kRate: it.kRate != null ? String(it.kRate) : ''}
    : {qty: '1', rate: '', color: '', tag: '', karigar: '', kRate: ''};
  if (it) d.garment = it.garment; else fill(q.get('g') || garmentsFor(c)[0].k);
  const unit = m ? (m.unit || 'in') : settings.unit;
  const ctx = {unit, isNew: !it, lastOf};
  editorShell(it ? 'Kapda edit' : 'Kapda jodo', `${c.name} · Order #${o.no}`, '/o/' + o.id, it ? 'Save' : 'Order me jodo', garmentsFor(c, d.garment), d.garment);
  $('#gchips').addEventListener('click', e => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    syncDraft(d);
    if (!it) fill(b.dataset.g); else d.garment = b.dataset.g;
    renderEditor(d, ctx);
  });
  $('#body').addEventListener('input', e => { if (e.target.id === 'irate') d.item.rateTouched = true; });
  renderEditor(d, ctx);
  const on = $('#gchips .chip.on'); if (on) on.scrollIntoView({inline:'center', block:'nearest'});
  if (it) {
    const del = document.createElement('button');
    del.className = 'btn danger block'; del.textContent = 'Is kapde ko order se hatao'; del.style.marginTop = '20px';
    app.insertBefore(del, $('.savebar'));
    del.addEventListener('click', async () => {
      if (!await ask('Ye kapda (aur iska naap) order se hata dein?', 'Hatao')) return;
      await deletePhotosOf(it.measurementId); await dbDel('measurements', it.measurementId);
      o.items = o.items.filter(x => x.id !== it.id); await saveOrder(o);
      toast('Kapda hata diya'); back('/o/' + o.id);
    });
  }
  $('#save').addEventListener('click', async () => {
    syncDraft(d);
    const qty = Math.max(1, int(d.item.qty) || 1), rate = int(d.item.rate);
    const rec = await writeNaap(d, c, m, unit, {orderId: o.id, date: m ? m.date : o.date}, true); if (!rec) return;
    const kRate = d.item.karigar ? int(d.item.kRate) : null;
    const keepK = it && it.karigar === (d.item.karigar || '') ? {kStage: it.kStage, kSent: it.kSent, kAt: it.kAt} : {};   // karigar badla to status naya
    const item = {...keepK, id: it ? it.id : uid(), measurementId: rec.id, garment: d.garment, qty, rate, color: d.item.color.trim(), tag: d.item.tag.trim(),
      karigar: d.item.karigar || '', kRate};
    if (kRate != null) settings.kRates = {...(settings.kRates || {}), [d.garment]: kRate};
    const fresh = await dbGet('orders', o.id) || o;
    const i = fresh.items.findIndex(x => x.id === item.id);
    if (i >= 0) fresh.items[i] = item; else fresh.items.push(item);
    await saveOrder(fresh);
    if (rate != null) settings.rates = {...(settings.rates || {}), [d.garment]: rate};
    await saveSettings();
    toast(it ? 'Saved ✓' : `${gOf(d.garment).n} order me jud gaya ✓`);
    back('/o/' + o.id);
  });
}

// All orders screen
async function allOrders() {
  return (await dbAll('orders')).filter(o => o.items.length).map(o => ({o, c: byId(o.customerId)})).filter(x => x.c);
}
async function Orders(q, done) {
  const f = q.get('f') || 'pending';
  const list = await allOrders();
  if (!done()) return;
  let rows = list;
  if (f === 'pending') rows = list.filter(x => !x.o.pickedUp).sort((a, b) => (a.o.delivery || '9999').localeCompare(b.o.delivery || '9999'));
  if (f === 'due') rows = list.filter(x => payInfo(x.o).due > 0).sort((a, b) => payInfo(b.o).due - payInfo(a.o).due);
  if (f === 'done') rows = list.filter(x => x.o.pickedUp && !payInfo(x.o).due).sort((a, b) => b.o.pickedUp.localeCompare(a.o.pickedUp));
  const totalDue = list.reduce((s, x) => s + payInfo(x.o).due, 0);
  const tab = (k, t) => `<button class="chip${f === k ? ' on' : ''}" data-tab="${k}">${t}</button>`;
  app.innerHTML = header('Orders', `${list.filter(x => !x.o.pickedUp).length} dene baaki · ${rs(totalDue)} paise baaki`, '/') + `
  <div class="chips" style="margin-top:14px" id="otabs">${tab('pending', 'Dene baaki')}${tab('due', 'Paise baaki')}${tab('done', 'Ho gaye')}</div>
  <div class="fade">${rows.length ? `<div class="list" style="margin-top:6px">${rows.map(({o, c}) => orderRow(o, c, true)).join('')}</div>`
    : `<div class="empty"><div class="big">✅</div><h3>${f === 'due' ? 'Kisi ke paise baaki nahi' : f === 'done' ? 'Abhi koi complete order nahi' : 'Koi order pending nahi'}</h3></div>`}</div>`;
  $('#otabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) go('/orders?f=' + b.dataset.tab, true); });
}

// ---------- View one naap ----------
async function NaapView(id, done) {
  const m = await dbGet('measurements', id);
  if (!done()) return;
  if (!m) return go('/', true);
  const c = byId(m.customerId); if (!c) return go('/', true);
  const ms = await measFor(c.id);
  const photos = await photosFor(m.id);
  const o = m.orderId ? await dbGet('orders', m.orderId) : null;
  if (!done()) return;
  const idx = ms.findIndex(x => x.id === m.id);
  const prev = ms.slice(idx + 1).find(x => x.garment === m.garment);
  const rows = Object.entries(m.values || {}).map(([k, v]) => {
    let dd = '';
    if (prev && prev.values && prev.values[k] != null && prev.values[k] !== v && (prev.unit || 'in') === (m.unit || 'in')) {
      const diff = Math.round((v - prev.values[k]) * 1000) / 1000;
      dd = `<span class="diff ${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '+' : '−'}${fmtVal(Math.abs(diff), m.unit)}</span>`;
    }
    return `<tr><td>${esc(fieldLabel(k))}${FIELDS[k] && FIELDS[k][1] ? `<span class="h">${esc(FIELDS[k][1])}</span>` : ''}</td><td class="v">${esc(fmtVal(v, m.unit))}${dd}</td></tr>`;
  }).join('') + (m.extras || []).map(x => `<tr><td>${esc(x.label)}</td><td class="v">${esc(x.value)}</td></tr>`).join('');
  const opts = Object.entries(m.options || {});
  app.innerHTML = header(gOf(m.garment).n + ' naap', c.name + ' · ' + fmtDate(m.date), '/c/' + c.id,
    `<a class="icon-btn" href="#/m/${m.id}/edit" aria-label="Edit">${ICON.edit}</a>`) + `
  <div class="fade">
    ${o ? `<a class="banner" href="#/o/${o.id}">🧾 <div>Ye naap <b>Order #${esc(o.no)}</b> ka hai</div><span class="btn sm gold">Order dekho</span></a>` : ''}
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px">
        <div class="lbl" style="margin:0">${m.unit === 'cm' ? 'cm' : 'inch'}</div>
        ${prev ? `<div class="small muted">Change vs ${esc(fmtDate(prev.date))}</div>` : ''}</div>
      ${rows ? `<table class="mtable">${rows}</table>` : '<p class="muted">Koi number nahi.</p>'}
    </div>
    ${opts.length ? `<div class="card">${opts.map(([k, v]) => `<span class="tag">${esc(k)}: ${esc(v)}</span>`).join('')}</div>` : ''}
    ${m.notes ? `<div class="card"><div class="lbl">Notes</div><div class="notes">${esc(m.notes)}</div></div>` : ''}
    ${photos.length ? `<div class="card"><div class="lbl">Kapde ki photo</div><div class="thumbs">${photos.map(p => `
      <div class="thumb"><img src="${photoURL(p)}" alt="Kapde ki photo" data-view><span class="days">${photoDaysLeft(p)} din</span></div>`).join('')}</div></div>` : ''}
    <div class="btn-row">
      <a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/91${c.mobile}?text=${encodeURIComponent(naapText(c, m))}">${ICON.wa} Naap bhejo</a>
      <button class="btn ghost" data-back="/c/${c.id}">History</button>
    </div>
    <a class="btn primary block" href="#/c/${c.id}/add?from=${m.id}">${ICON.copy} Isse copy karke naya naap</a>
    ${o ? '' : `<button class="btn danger block" id="del" style="margin-top:20px">Delete this naap</button>`}
  </div>`;
  $$('[data-view]').forEach(im => im.addEventListener('click', () => showPhoto(im.src)));
  const del = $('#del');
  if (del) del.addEventListener('click', async () => {
    if (!await ask('Ye naap delete karein? Ye wapas nahi aayega.', 'Delete')) return;
    await deletePhotosOf(m.id); await dbDel('measurements', m.id); await touchCustomer(c.id);
    toast('Deleted'); go('/c/' + c.id, true);
  });
}

// ---------- Slips ----------
function naapLines(m) {
  const u = m.unit === 'cm' ? 'cm' : '"';
  const out = Object.entries(m.values || {}).map(([k, v]) => `${fieldLabel(k)}: *${fmtVal(v, m.unit)}${u}*`);
  for (const x of m.extras || []) out.push(`${x.label}: *${x.value}*`);
  const opts = Object.entries(m.options || {}); if (opts.length) out.push(opts.map(([k, v]) => `${k}: ${v}`).join(' | '));
  if (m.notes) out.push('Note: ' + m.notes);
  return out;
}
function naapText(c, m) {
  const lines = [];
  if (settings.shop) lines.push(`*${settings.shop}*`);
  lines.push(`*${gOf(m.garment).n} naap* – ${fmtDate(m.date)}`, `${c.name} (${fmtMobile(c.mobile)})`, '', ...naapLines(m));
  if (settings.shopMobile) lines.push('', 'Contact: ' + fmtMobile(settings.shopMobile));
  return lines.join('\n');
}
function orderText(c, o, items) {
  const p = payInfo(o);
  const L = [];
  if (settings.shop) L.push(`*${settings.shop}*`);
  L.push(`*Order #${o.no}* – ${fmtDate(o.date)}`, `${c.name} (${fmtMobile(c.mobile)})`);
  if (o.pickedUp) L.push('Pickup ho gaya: ' + fmtDate(o.pickedUp));
  else if (o.delivery) L.push(`Delivery (lene aayein): *${fmtDate(o.delivery)}*`);
  if (!o.pickedUp && o.trial) L.push(`Trial / Fitting: *${fmtDate(o.trial)}*`);
  items.forEach(({it, m}, i) => {
    L.push('', `*${i + 1}. ${gOf(it.garment).n}${it.qty > 1 ? ' × ' + it.qty : ''}*${it.rate != null ? ' — ' + rs(itemAmt(it)) : ''}`);
    if (it.tag) L.push('Tag: ' + it.tag);
    if (it.color) L.push('Rang/Pattern: ' + it.color);
    if (m) L.push(...naapLines(m));
  });
  L.push('');
  if (p.total != null) {
    L.push('Total: *' + rs(p.total) + '*');
    if (p.advance) L.push('Advance: ' + rs(p.advance));
    if (p.paid > p.advance) L.push('Baad me mila: ' + rs(p.paid - p.advance));
    L.push(p.due ? 'Baaki: *' + rs(p.due) + '*' : '*Poora payment mil gaya ✓*');
  }
  if (settings.shopMobile) L.push('', 'Contact: ' + fmtMobile(settings.shopMobile));
  return L.join('\n');
}
function rrect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
function fitText(x, t, w) { t = String(t); if (x.measureText(t).width <= w) return t; while (t.length > 1 && x.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; }
function wrapText(x, t, w) {
  const out = [];
  for (const para of String(t).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (x.measureText(test).width > w && line) { out.push(line); line = word; } else line = test;
    }
    out.push(line);
  }
  return out;
}
// One image slip for the whole order: every kapda with tag, rang, naap, photo and price; then totals.
async function makeOrderSlip(c, o, items) {
  const W = 1080, PAD = 60, F = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  const est = 900 + items.reduce((s, {m, photos}) => s + 360 + Math.ceil(Object.keys((m && m.values) || {}).length / 2) * 56 + (photos[0] ? 560 : 0) + 200, 0);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Math.min(15000, est);
  const x = cv.getContext('2d');
  const p = payInfo(o);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, cv.height);
  // Header
  x.fillStyle = '#16233b'; x.fillRect(0, 0, W, 180);
  x.fillStyle = '#d4a64f'; x.font = `700 54px ${F}`; x.fillText(fitText(x, settings.shop || 'Order Slip', W - 2 * PAD - 260), PAD, 92);
  x.fillStyle = '#c9d2e3'; x.font = `500 30px ${F}`; x.fillText(settings.shopMobile ? 'Mob: ' + fmtMobile(settings.shopMobile) : 'Order slip', PAD, 144);
  x.textAlign = 'right'; x.fillStyle = '#fff'; x.font = `800 44px ${F}`; x.fillText('#' + (o.no || ''), W - PAD, 92);
  x.fillStyle = '#c9d2e3'; x.font = `500 28px ${F}`; x.fillText(fmtDate(o.date), W - PAD, 144); x.textAlign = 'left';
  let y = 250;
  x.fillStyle = '#18181f'; x.font = `700 50px ${F}`; x.fillText(fitText(x, c.name, W - 2 * PAD), PAD, y);
  x.fillStyle = '#6c6977'; x.font = `500 34px ${F}`; x.fillText(fmtMobile(c.mobile), PAD, y + 48);
  y += 84;
  const box = (bx, by, bw, label, val, bg, fg) => {
    x.fillStyle = bg || '#f6ecd9'; rrect(x, bx, by, bw, 116, 20); x.fill();
    x.fillStyle = fg || '#8a6524'; x.font = `600 25px ${F}`; x.fillText(fitText(x, label, bw - 48), bx + 24, by + 42);
    x.fillStyle = fg || '#18181f'; x.font = `800 38px ${F}`; x.fillText(fitText(x, val, bw - 48), bx + 24, by + 92);
  };
  const boxes = list => {
    if (!list.length) return;
    const bw = (W - 2 * PAD - (list.length - 1) * 18) / list.length;
    list.forEach((b, i) => box(PAD + i * (bw + 18), y, bw, ...b));
    y += 136;
  };
  boxes([o.pickedUp ? ['Pickup ho gaya', fmtDate(o.pickedUp), '#e3f4eb', '#1f8a5b'] : ['Delivery (lene aayein)', o.delivery ? fmtDate(o.delivery) : '—'],
    ...(!o.pickedUp && o.trial ? [['Trial / Fitting', fmtDate(o.trial)]] : []),
    ['Kapde', String(o.items.reduce((s, it) => s + (it.qty || 1), 0))]]);
  // Items
  for (let i = 0; i < items.length; i++) {
    const {it, m, photos} = items[i];
    y += 14;
    x.fillStyle = '#16233b'; x.fillRect(PAD, y, W - 2 * PAD, 4); y += 58;
    x.fillStyle = '#16233b'; x.font = `800 42px ${F}`;
    x.fillText(`${i + 1}. ${gOf(it.garment).n}${it.qty > 1 ? ' × ' + it.qty : ''}`, PAD, y);
    if (it.rate != null) { x.textAlign = 'right'; x.fillText(rs(itemAmt(it)), W - PAD, y); x.textAlign = 'left'; }
    if (it.qty > 1 && it.rate != null) { y += 38; x.fillStyle = '#6c6977'; x.font = `500 28px ${F}`; x.textAlign = 'right'; x.fillText(`${it.qty} × ${rs(it.rate)}`, W - PAD, y); x.textAlign = 'left'; }
    const meta = [it.tag ? 'Tag: ' + it.tag : '', it.color ? 'Rang: ' + it.color : ''].filter(Boolean).join('    ');
    if (meta) { y += 46; x.fillStyle = '#8a5a10'; x.font = `700 32px ${F}`; x.fillText(fitText(x, meta, W - 2 * PAD), PAD, y); }
    // Naap in two columns
    const cells = m ? Object.entries(m.values || {}).map(([k, v]) => [fieldLabel(k), fmtVal(v, m.unit) + (m.unit === 'cm' ? '' : '"')])
      .concat((m.extras || []).map(e => [e.label, e.value])) : [];
    if (cells.length) {
      y += 24;
      const cw = (W - 2 * PAD - 30) / 2;
      cells.forEach(([k, v], j) => {
        const cx = PAD + (j % 2) * (cw + 30), cy = y + Math.floor(j / 2) * 56;
        x.fillStyle = '#faf7f1'; rrect(x, cx, cy, cw, 48, 10); x.fill();
        x.fillStyle = '#55525c'; x.font = `500 27px ${F}`; x.fillText(fitText(x, k, cw - 140), cx + 16, cy + 34);
        x.fillStyle = '#18181f'; x.font = `800 32px ${F}`; x.textAlign = 'right'; x.fillText(String(v), cx + cw - 16, cy + 35); x.textAlign = 'left';
      });
      y += Math.ceil(cells.length / 2) * 56;
    }
    const extra = m ? [Object.entries(m.options || {}).map(([k, v]) => `${k}: ${v}`).join(' · '), m.notes ? 'Note: ' + m.notes : ''].filter(Boolean).join('   ') : '';
    if (extra) { x.fillStyle = '#22355a'; x.font = `600 28px ${F}`; for (const l of wrapText(x, extra, W - 2 * PAD).slice(0, 4)) { y += 40; x.fillText(l, PAD, y); } }
    if (photos[0]) {
      try {
        const img = await loadImg(photoURL(photos[0]));
        const w = W - 2 * PAD, h = Math.min(520, Math.round(img.naturalHeight * w / img.naturalWidth));
        const sh = img.naturalWidth * h / w;
        y += 22;
        x.save(); rrect(x, PAD, y, w, h, 20); x.clip();
        x.drawImage(img, 0, (img.naturalHeight - sh) / 2, img.naturalWidth, sh, PAD, y, w, h);
        x.restore(); y += h;
      } catch (e) {}
    }
    y += 10;
  }
  // Totals
  y += 24; x.fillStyle = '#16233b'; x.fillRect(PAD, y, W - 2 * PAD, 4); y += 28;
  if (p.total != null) {
    boxes([['Total', rs(p.total)], ...(p.paid ? [[p.paid === p.advance ? 'Advance' : 'Paid', rs(p.paid)]] : []),
      p.due ? ['Baaki', rs(p.due), '#fbe6e4', '#c2413b'] : ['Payment', 'PAID ✓', '#e3f4eb', '#1f8a5b']]);
  }
  y += 30; x.textAlign = 'center'; x.fillStyle = '#a19d92'; x.font = `500 24px ${F}`;
  x.fillText('Kapda lene aate waqt ye slip saath laayein · Naap Book', W / 2, y); y += 40;
  const out = document.createElement('canvas'); out.width = W; out.height = Math.min(y, cv.height);
  out.getContext('2d').drawImage(cv, 0, 0);
  const blob = await new Promise(r => out.toBlob(r, 'image/jpeg', 0.88));
  const safe = c.name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'customer';
  return new File([blob], `order-${o.no || ''}-${safe}.jpg`, {type:'image/jpeg'});
}
function showSlip(file, c) {
  const url = URL.createObjectURL(file);
  const d = document.createElement('div'); d.className = 'dlg slipview';
  d.innerHTML = `<div class="dlg-box fade"><div class="slipimg"><img src="${url}" alt="Slip"></div>
    <div class="btn-row" style="margin:14px 0 0"><button class="btn wa" data-s="share">${ICON.wa} WhatsApp / Share</button></div>
    <div class="btn-row" style="margin:10px 0 0"><button class="btn ghost" data-s="save">Save</button><button class="btn ghost" data-s="close">Band karo</button></div></div>`;
  const close = () => { d.remove(); URL.revokeObjectURL(url); };
  d.addEventListener('click', async e => {
    if (e.target === d) return close();
    const b = e.target.closest('[data-s]'); if (!b) return;
    if (b.dataset.s === 'close') return close();
    if (b.dataset.s === 'save') { downloadFile(file); toast('Slip save ho gayi'); return; }
    if (navigator.canShare && navigator.canShare({files:[file]})) {
      try { await navigator.share({files:[file]}); } catch (err) { if (err.name !== 'AbortError') toast('Share nahi ho paya'); }
    } else { downloadFile(file); toast('Slip download hui — WhatsApp me photo ki tarah bhejein'); }
  });
  document.body.appendChild(d);
}

// ---------- Small form dialog ----------
// fields: [{id, label, value, type, mode, placeholder, chips:[...]}] → resolves {id:value} or null
function formDialog(title, fields, okText = 'Save', check) {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlg-box fade"><p>${esc(title)}</p>${fields.map(f => `
      <div class="field"><label for="fd_${f.id}">${esc(f.label)}</label>
        <input class="input" id="fd_${f.id}" type="${f.type || 'text'}" ${f.mode ? `inputmode="${f.mode}"` : ''} value="${esc(f.value ?? '')}" placeholder="${esc(f.placeholder || '')}" autocomplete="off">
        ${f.chips ? `<div class="chips wrap" style="margin-top:8px">${f.chips.map(c => `<button class="chip sm" data-fill="${f.id}" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}</div>`).join('')}
      <div class="err" id="fderr"></div>
      <div class="btn-row" style="margin:14px 0 0"><button class="btn ghost" data-a="0">Cancel</button><button class="btn primary" data-a="1">${esc(okText)}</button></div></div>`;
    d.addEventListener('click', e => {
      const ch = e.target.closest('[data-fill]'); if (ch) { d.querySelector('#fd_' + ch.dataset.fill).value = ch.dataset.v; return; }
      const b = e.target.closest('[data-a]');
      if (e.target === d || (b && b.dataset.a === '0')) { d.remove(); return res(null); }
      if (b) {
        const out = Object.fromEntries(fields.map(f => [f.id, d.querySelector('#fd_' + f.id).value.trim()]));
        const err = check ? check(out) : '';
        if (err) { d.querySelector('#fderr').textContent = err; return; }
        d.remove(); res(out);
      }
    });
    document.body.appendChild(d); setTimeout(() => { const i = d.querySelector('input'); if (i) i.focus(); }, 50);
  });
}

// ---------- Karigar (workers) ----------
// Kaam pura (order Ready ya Delivered) hone par karigar ki mazdoori judti hai. Payments 'ledger' me (kind 'kpay').
async function karigarBook() {
  const orders = await allOrders(), ledger = await dbAll('ledger');
  const book = {};
  for (const k of settings.karigars || []) book[k.id] = {k, done: [], running: [], earned: 0, paid: 0, pays: []};
  for (const {o, c} of orders) for (const it of o.items) {
    const b = book[it.karigar]; if (!b) continue;
    const amt = (it.kRate || 0) * (it.qty || 1), row = {o, c, it, amt};
    if (o.pickedUp || o.stage === 'ready') { b.done.push(row); b.earned += amt; } else b.running.push(row);
  }
  for (const l of ledger) if (l.kind === 'kpay' && book[l.karigarId]) { book[l.karigarId].paid += +l.amount || 0; book[l.karigarId].pays.push(l); }
  for (const b of Object.values(book)) { b.due = b.earned - b.paid; b.pays.sort((a, z) => z.at - a.at); }
  return book;
}
async function Karigars(done) {
  const book = await karigarBook();
  if (!done()) return;
  const list = Object.values(book);
  app.innerHTML = header('Karigar', `${list.length} karigar`, '/') + `
  <div class="fade">
    ${list.length ? `<div class="list" style="margin-top:14px">${list.map(b => `
      <a class="row" href="#/karigar/${esc(b.k.id)}">${avatar({name: b.k.name, mobile: b.k.mobile || ''})}
        <div class="main"><div class="title">${esc(b.k.name)}</div>
          <div class="meta">${b.running.length} kaam chal raha · ${b.done.length} pura</div></div>
        <div class="end">${b.due > 0 ? `<b style="color:var(--red)">${rs(b.due)}</b><br>dene hain` : b.due < 0 ? `${rs(-b.due)}<br>advance diya` : 'Hisaab saaf'}</div>${ICON.chev}</a>`).join('')}</div>`
    : `<div class="empty"><div class="big">👷</div><h3>Abhi koi karigar nahi</h3><p>Karigar jodo, phir order me har kapde par chuno ki kaun silega aur use kitna dena hai.</p></div>`}
    <button class="btn gold block" id="addk">${ICON.plus} Karigar jodo</button>
    <p class="small muted" style="margin:14px 20px">Mazdoori tab judti hai jab order <b>Ready</b> ya <b>Delivered</b> ho jaye.</p>
    <div class="card"><div class="lbl">Update paste karo</div>
      <div class="small muted" style="margin-bottom:8px">Karigar ka WhatsApp link app me na khule (jaise iPhone par), to link copy karke yahan daalo.</div>
      <div class="extra" style="grid-template-columns:1fr auto"><input class="input" id="updlink" placeholder="Link yahan paste karo" autocomplete="off"><button class="btn sm primary" id="updgo">Kholo</button></div></div>
  </div>`;
  $('#updgo').addEventListener('click', () => {
    const v = $('#updlink').value.trim(), mt = v.match(/#\/(upd|job)\?d=([\w-]+)/);
    if (!mt) return toast('Ye sahi link nahi hai');
    go(`/${mt[1]}?d=${mt[2]}`);
  });
  $('#addk').addEventListener('click', async () => {
    const r = await formDialog('Naya karigar', [{id: 'name', label: 'Naam', placeholder: 'e.g. Salim bhai'}, {id: 'mobile', label: 'Mobile (optional)', type: 'tel', mode: 'numeric'}],
      'Jodo', v => v.name ? '' : 'Naam likhiye');
    if (!r) return;
    settings.karigars = [...(settings.karigars || []), {id: uid(), name: r.name, mobile: r.mobile.replace(/\D/g, '').slice(-10)}];
    await saveSettings(); toast('Karigar jud gaya ✓'); route();
  });
}
async function KarigarView(id, done) {
  const book = await karigarBook();
  if (!done()) return;
  const b = book[id]; if (!b) return go('/karigar', true);
  const k = b.k;
  const workRow = ({o, c, it, amt}) => `<a class="row" href="#/o/${o.id}"><div class="dot">#${esc(o.no || '')}</div>
    <div class="main"><div class="title">${esc(gOf(it.garment).n)}${it.qty > 1 ? ' × ' + it.qty : ''} <span class="muted small">· ${esc(c.name)}</span></div>
      <div class="meta">${esc(stageName(o))}${it.kStage ? ' · 👷 ' + esc(kStageName(it.kStage)) : it.kSent ? ' · Bheja' : ''}${it.tag ? ' · Tag ' + esc(it.tag) : ''}${o.delivery && !o.pickedUp ? ' · Delivery ' + esc(fmtDate(o.delivery)) : ''}</div></div>
    <div class="end">${it.kRate != null ? rs(amt) : '—'}</div>${ICON.chev}</a>`;
  app.innerHTML = header(k.name, k.mobile ? fmtMobile(k.mobile) : 'Karigar', '/karigar', `<button class="icon-btn" id="editk" aria-label="Edit">${ICON.edit}</button>`) + `
  <div class="fade">
    <div class="stat"><div><b>${rs(b.earned)}</b><span class="small muted">Kaam pura</span></div>
      <div><b>${rs(b.paid)}</b><span class="small muted">Diya</span></div>
      <div><b style="color:${b.due > 0 ? 'var(--red)' : 'var(--green)'}">${rs(Math.abs(b.due))}</b><span class="small muted">${b.due >= 0 ? 'Dena baaki' : 'Advance diya'}</span></div></div>
    <div class="btn-row"><button class="btn gold" id="kpay">₹ Payment do</button>
      ${k.mobile ? `<a class="btn ghost" href="tel:+91${k.mobile}">${ICON.phone} Call</a>` : ''}</div>
    ${b.running.length ? `<div class="sec">Kaam chal raha <span>${b.running.length}</span></div><div class="list">${b.running.map(workRow).join('')}</div>` : ''}
    ${b.done.length ? `<div class="sec">Kaam pura <span>${b.done.length}</span></div><div class="list">${b.done.map(workRow).join('')}</div>` : ''}
    ${!b.running.length && !b.done.length ? `<div class="empty"><p>Abhi koi kaam nahi diya. Order me kapda kholkar <b>Karigar</b> chuno.</p></div>` : ''}
    ${b.pays.length ? `<div class="sec">Payments</div><div class="card"><table class="mtable">${b.pays.map(x => `<tr><td>${esc(fmtDate(x.date))}${x.note ? ` <span class="h">${esc(x.note)}</span>` : ''}</td>
      <td class="v pay">${rs(x.amount)}<button class="mini" data-rmk="${esc(x.id)}" aria-label="Payment hatao">${ICON.x}</button></td></tr>`).join('')}</table></div>` : ''}
    <button class="btn danger block" id="delk" style="margin-top:24px">Karigar hatao</button>
  </div>`;
  $('#kpay').addEventListener('click', async () => {
    const v = await payDialog(Math.max(0, b.due), `${k.name} ko payment`); if (v == null) return;
    await dbPut('ledger', {id: uid(), kind: 'kpay', karigarId: k.id, amount: v, date: today(), at: Date.now(), note: ''});
    toast(`${rs(v)} diya ✓`); route();
  });
  $$('[data-rmk]').forEach(x => x.addEventListener('click', async () => {
    if (!await ask('Ye payment hata dein?', 'Hatao')) return;
    await dbDel('ledger', x.dataset.rmk); toast('Payment hata di'); route();
  }));
  $('#editk').addEventListener('click', async () => {
    const r = await formDialog('Karigar edit', [{id: 'name', label: 'Naam', value: k.name}, {id: 'mobile', label: 'Mobile (optional)', type: 'tel', mode: 'numeric', value: k.mobile || ''}],
      'Save', v => v.name ? '' : 'Naam likhiye');
    if (!r) return;
    k.name = r.name; k.mobile = r.mobile.replace(/\D/g, '').slice(-10);
    await saveSettings(); toast('Saved ✓'); route();
  });
  $('#delk').addEventListener('click', async () => {
    if (!await ask(`${k.name} ko list se hata dein? Purane orders me unka naam "Karigar" dikhega aur unki payments hat jayengi.`, 'Hatao')) return;
    settings.karigars = settings.karigars.filter(x => x.id !== k.id); await saveSettings();
    for (const x of b.pays) await dbDel('ledger', x.id);
    toast('Karigar hata diya'); go('/karigar', true);
  });
}

// ---------- Karigar link (WhatsApp) ----------
// Dukaan → karigar: "#/job?d=…" link me order ka naap (koi server nahi, data link me hi hai).
// Karigar → dukaan: "#/upd?d=…" link; dabane par order me karigar ki stage lagti hai.
const KSTAGES = [['got', 'Kaam mila'], ['cutting', 'Cutting'], ['silai', 'Silai chal rahi'], ['done', 'Ho gaya ✓']];
const kIdx = s => KSTAGES.findIndex(x => x[0] === s);
const kStageName = s => (KSTAGES.find(x => x[0] === s) || ['', ''])[1];
const KMSG = {got: 'kaam mil gaya 👍', cutting: 'cutting shuru ho gayi ✂️', silai: 'silai chal rahi hai 🧵', done: 'kaam ho gaya ✅'};
function b64e(s) { let bin = ''; for (const x of new TextEncoder().encode(s)) bin += String.fromCharCode(x); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function b64d(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return new TextDecoder().decode(Uint8Array.from(atob(s), ch => ch.charCodeAt(0))); }
const appBase = () => location.origin + location.pathname;
const packLink = (r, obj) => `${appBase()}#/${r}?d=${b64e(JSON.stringify(obj))}`;
const unpack = d => { try { return JSON.parse(b64d(d || '')); } catch (e) { return null; } };
const cleanMobile = s => { let m = String(s || '').replace(/\D/g, ''); if (m.length > 10) m = m.slice(-10); return /^[6-9]\d{9}$/.test(m) ? m : ''; };
const waTo = (mobile, text) => `https://wa.me/${mobile ? '91' + mobile : ''}?text=${encodeURIComponent(text)}`;

async function jobPayload(o, c, kid) {
  const it = [];
  for (const x of o.items.filter(y => y.karigar === kid)) {
    const m = await dbGet('measurements', x.measurementId);
    it.push({i: x.id, g: gOf(x.garment).n, q: x.qty || 1, t: x.tag || '', r: x.color || '', kr: x.kRate, u: m && m.unit === 'cm' ? 'cm' : 'in',
      f: m ? Object.entries(m.values || {}).map(([k, v]) => [fieldLabel(k), fmtVal(v, m.unit)]) : [],
      x: m ? (m.extras || []).map(e => [e.label, e.value]) : [], op: (m && m.options) || {}, nt: (m && m.notes) || ''});
  }
  return {v: 1, s: settings.shop || '', sm: settings.shopMobile || '', o: o.id, n: o.no, c: c.name, dl: o.delivery || '', tr: o.trial || '',
    k: kid, kn: karigarName(kid), it, at: Date.now()};
}
// Returns true if WhatsApp was opened.
async function sendJob(oid, kid) {
  const k = (settings.karigars || []).find(x => x.id === kid); if (!k) return false;
  if (!settings.shopMobile) {
    const r = await formDialog('Aapka (dukaan ka) mobile — karigar isi par "Ho gaya" bhejega', [{id: 'm', label: 'Mobile', type: 'tel', mode: 'numeric'}],
      'Aage', v => cleanMobile(v.m) ? '' : 'Sahi 10 digit mobile likhiye');
    if (!r) return false;
    settings.shopMobile = cleanMobile(r.m); await saveSettings();
  }
  if (!k.mobile) {
    const r = await formDialog(`${k.name} ka mobile (WhatsApp)`, [{id: 'm', label: 'Mobile', type: 'tel', mode: 'numeric'}],
      'Aage', v => cleanMobile(v.m) ? '' : 'Sahi 10 digit mobile likhiye');
    if (!r) return false;
    k.mobile = cleanMobile(r.m); await saveSettings();
  }
  const o = await dbGet('orders', oid); const c = o && byId(o.customerId); if (!c) return false;
  const job = await jobPayload(o, c, kid);
  const L = [`${k.name} ji, naya kaam 🧵`, `Order #${o.no} · ${job.it.map(x => x.g + (x.q > 1 ? ' ×' + x.q : '')).join(', ')}`];
  if (o.delivery) L.push(`Delivery: ${fmtDate(o.delivery)}`);
  L.push('', 'Poora naap is link par kholo:', packLink('job', job));
  if (settings.shop) L.push('', `— ${settings.shop}`);
  window.open(waTo(k.mobile, L.join('\n')), '_blank');
  for (const it of o.items) if (it.karigar === kid) it.kSent = today();
  await saveOrder(o);
  return true;
}
async function shareJobPhotos(o, c, kid, items) {
  const files = [];
  for (const {it, photos} of items) if (it.karigar === kid) photos.forEach((p, i) => files.push(new File([p.blob], `order${o.no}-${gOf(it.garment).n}-${i + 1}.jpg`.replace(/[^\w.-]/g, '_'), {type: p.blob.type || 'image/jpeg'})));
  const text = `Order #${o.no} ke kapde ki photo`;
  if (files.length && navigator.canShare && navigator.canShare({files})) { try { await navigator.share({files, text}); } catch (e) {} }
  else toast('Is phone par photo share nahi hota. Photo WhatsApp se alag bhejo.');
}

// Dukaan: karigar ka update link khula
async function UpdateView(q, done) {
  const u = unpack(q.get('d'));
  if (!u || u.v !== 1 || !u.o || !u.k || !KMSG[u.s]) { app.innerHTML = header('Karigar update', '', '/') + `<div class="empty"><h3>Link sahi nahi hai</h3></div>`; return; }
  const o = await dbGet('orders', u.o);
  if (!done()) return;
  const c = o && byId(o.customerId);
  const its = o ? o.items.filter(it => it.karigar === u.k && (!u.i || u.i.includes(it.id))) : [];
  if (!c || !its.length) {
    app.innerHTML = header('Karigar update', '', '/') + `<div class="fade"><div class="card">
      <p><b>${esc(u.kn || 'Karigar')}</b>: Order #${esc(u.n || '')} — ${esc(KMSG[u.s])}</p>
      <p class="small muted">Ye order is app me nahi mila. iPhone par link Safari me khulta hai, app me nahi. Link copy karo, phir Naap Book app → <b>Karigar</b> → <b>Update paste karo</b> me daalo. Ya order kholkar stage khud badlo.</p>
      <button class="btn primary block" id="cp">${ICON.copy} Link copy karo</button></div></div>`;
    $('#cp').addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.href); toast('Copied ✓'); } catch (e) { toast('Copy nahi hua'); } });
    return;
  }
  app.innerHTML = header('Karigar update', c.name + ' · Order #' + o.no, '/o/' + o.id) + `<div class="fade">
    <div class="card"><p style="margin-top:0"><b>👷 ${esc(karigarName(u.k))}</b></p>
      <p>${its.map(it => esc(gOf(it.garment).n) + (it.qty > 1 ? ' ×' + it.qty : '')).join(', ')} — <b>${esc(KMSG[u.s])}</b></p>
      <p class="small muted" style="margin-bottom:0">${esc(fmtDate(dayOf(u.at || Date.now())))}</p></div>
    <button class="btn gold block" id="apply">Order me update karo</button>
    <a class="btn ghost block" href="#/o/${o.id}" style="margin-top:10px">Order kholo</a></div>`;
  $('#apply').addEventListener('click', async () => {
    const f = await dbGet('orders', o.id); if (!f) return;
    for (const it of f.items) if (it.karigar === u.k && (!u.i || u.i.includes(it.id)) && !(it.kAt > u.at)) { it.kStage = u.s; it.kAt = u.at || Date.now(); }
    const si = STAGES.findIndex(s => s[0] === (f.stage || 'new'));
    if (['cutting', 'silai'].includes(u.s) && STAGES.findIndex(s => s[0] === u.s) > si && !f.pickedUp) f.stage = u.s;
    await saveOrder(f);
    const kItems = f.items.filter(it => it.karigar);
    if (u.s === 'done' && !f.pickedUp && f.stage !== 'ready' && kItems.every(it => it.kStage === 'done')) {
      if (await ask(`Sab kapde ban gaye. Order #${f.no} Ready kar dein?`, 'Ready karo', false)) {
        f.stage = 'ready'; f.readyAt = today(); await saveOrder(f);
        if (await ask(`${c.name} ko WhatsApp par bata dein?`, 'WhatsApp karo', false)) window.open(waLink(c, readyText(c, f)), '_blank');
      }
    }
    toast('Update ho gaya ✓'); go('/o/' + o.id, true);
  });
}

// Karigar ka phone: "Mera kaam" (meta 'jobs' me save)
let jobs = [];
async function loadJobs() {
  const r = await dbGet('meta', 'jobs'); jobs = (r && Array.isArray(r.list)) ? r.list : [];
  const cut = Date.now() - 60 * 864e5, n = jobs.length;
  jobs = jobs.filter(j => !(j.status === 'done' && (j.doneAt || 0) < cut));
  if (jobs.length !== n) await saveJobs();
}
async function saveJobs() { await dbPut('meta', {k: 'jobs', list: jobs}); }
async function JobImport(q) {
  const j = unpack(q.get('d'));
  if (!j || j.v !== 1 || !j.o || !j.k || !Array.isArray(j.it)) { app.innerHTML = header('Kaam', '', '/') + `<div class="empty"><h3>Link sahi nahi hai</h3><p>Dukaan se link dobara mangwao.</p></div>`; return; }
  const id = j.o + '_' + j.k;
  const ex = jobs.find(x => x.id === id);
  const rec = {...j, id, status: ex ? ex.status : '', doneAt: ex ? ex.doneAt : 0, recvAt: ex ? ex.recvAt : Date.now()};
  jobs = [rec, ...jobs.filter(x => x.id !== id)];
  await saveJobs(); askPersist();
  go('/job/' + encodeURIComponent(id), true);
}
const jobDue = j => j.it.reduce((s, x) => s + (x.kr || 0) * (x.q || 1), 0);
const jobRow = j => `<a class="row" href="#/job/${encodeURIComponent(j.id)}"><div class="dot">#${esc(j.n || '')}</div>
  <div class="main"><div class="title">${esc(j.it.map(x => x.g + (x.q > 1 ? ' ×' + x.q : '')).join(', '))}</div>
    <div class="meta">${esc(j.s || 'Dukaan')}${j.c ? ' · ' + esc(j.c) : ''}</div>
    <div class="meta badges"><span class="badge ${j.status === 'done' ? 'ok' : j.status ? 'part' : 'wait'}">${esc(j.status ? kStageName(j.status) : 'Naya')}</span>
      ${j.dl && j.status !== 'done' ? `<span class="badge ${j.dl < today() ? 'due' : 'wait'}">Delivery ${esc(fmtDate(j.dl))}</span>` : ''}</div></div>${ICON.chev}</a>`;
const sortJobs = l => [...l].sort((a, b) => ((a.status === 'done') - (b.status === 'done')) || (a.dl || '9999').localeCompare(b.dl || '9999'));
function JobsList() {
  const open = jobs.filter(j => j.status !== 'done');
  app.innerHTML = header('Mera kaam', `${open.length} kaam baaki`, '/') + `<div class="fade">
    ${jobs.length ? `<div class="list" style="margin-top:14px">${sortJobs(jobs).map(jobRow).join('')}</div>`
      : `<div class="empty"><div class="big">🧵</div><h3>Abhi koi kaam nahi</h3><p>Dukaan se WhatsApp par link aayega. Use dabao, kaam yahan aa jayega.</p></div>`}
    <p class="small muted" style="margin:14px 20px">Link jis browser me khola, kaam usi me save hota hai.</p></div>`;
}
function JobView(id) {
  const j = jobs.find(x => x.id === id); if (!j) return go('/jobs', true);
  const total = jobDue(j);
  app.innerHTML = header('Order #' + (j.n || ''), j.s || 'Kaam', '/jobs') + `<div class="fade">
    <div class="card">
      <div class="kv"><span>Dukaan</span><b>${esc(j.s || '—')}</b></div>
      ${j.c ? `<div class="kv"><span>Customer</span><b>${esc(j.c)}</b></div>` : ''}
      ${j.dl ? `<div class="kv"><span>Delivery</span><b>${esc(fmtDate(j.dl))}</b></div>` : ''}
      ${j.tr ? `<div class="kv"><span>Trial</span><b>${esc(fmtDate(j.tr))}</b></div>` : ''}
      ${total ? `<div class="kv"><span>Aapki mazdoori</span><b>${rs(total)}</b></div>` : ''}
    </div>
    <div class="card">
      <div class="lbl">Kaam kahan tak pahuncha? (dabao, dukaan ko WhatsApp jayega)</div>
      <div class="stages">${KSTAGES.map(([k, t], i) => `<button class="stg${j.status === k ? ' on' : ''}${kIdx(j.status) > i ? ' past' : ''}" data-js="${k}">${i + 1}. ${esc(t)}</button>`).join('')}</div>
    </div>
    ${j.it.map((x, n) => `<div class="card">
      <div class="ihead"><b>${n + 1}. ${esc(x.g)}${x.q > 1 ? ' × ' + x.q : ''}</b><span>${x.kr != null ? rs(x.kr * (x.q || 1)) : ''}</span></div>
      ${x.t || x.r ? `<div class="imeta">${[x.t ? 'Tag ' + esc(x.t) : '', esc(x.r)].filter(Boolean).join(' · ')}</div>` : ''}
      <table class="mtable" style="margin-top:8px">${x.f.map(([l, v]) => `<tr><td>${esc(l)}</td><td class="v">${esc(v)}${x.u === 'cm' ? ' cm' : '"'}</td></tr>`).join('')}
        ${(x.x || []).map(([l, v]) => `<tr><td>${esc(l)}</td><td class="v">${esc(v)}</td></tr>`).join('')}</table>
      ${Object.keys(x.op || {}).length ? `<div class="imeta" style="margin-top:8px">${Object.entries(x.op).map(([k, v]) => esc(k) + ': <b>' + esc(v) + '</b>').join(' · ')}</div>` : ''}
      ${x.nt ? `<div class="hint" style="margin:10px 0 0">📝 ${esc(x.nt)}</div>` : ''}
    </div>`).join('')}
    ${j.sm ? `<a class="btn ghost block" href="tel:+91${esc(j.sm)}">${ICON.phone} Dukaan ko call</a>` : ''}
    <button class="btn danger block" id="deljob" style="margin-top:24px">Ye kaam list se hatao</button></div>`;
  $$('[data-js]').forEach(b => b.addEventListener('click', async () => {
    const s = b.dataset.js;
    j.status = s; j.doneAt = s === 'done' ? Date.now() : 0; await saveJobs();
    const link = packLink('upd', {v: 1, o: j.o, k: j.k, kn: j.kn, n: j.n, s, i: j.it.map(x => x.i), at: Date.now()});
    const txt = [`Order #${j.n}${j.c ? ' (' + j.c + ')' : ''}: ${j.it.map(x => x.g + (x.q > 1 ? ' ×' + x.q : '')).join(', ')} — ${KMSG[s]}`, '',
      'App me update karne ke liye link dabao:', link, '', `— ${j.kn || 'Karigar'}`].join('\n');
    route();
    window.open(waTo(j.sm, txt), '_blank');
  }));
  $('#deljob').addEventListener('click', async () => {
    if (!await ask('Ye kaam list se hata dein?', 'Hatao')) return;
    jobs = jobs.filter(x => x.id !== j.id); await saveJobs(); toast('Hata diya'); go('/jobs', true);
  });
}

// ---------- Hisaab: aamdani, kharcha, bachat (per month) ----------
const monthName = ym => new Date(ym + '-01T12:00').toLocaleDateString('en-IN', {month: 'long', year: 'numeric'});
const shiftMonth = (ym, n) => { const d = new Date(ym + '-01T12:00'); d.setMonth(d.getMonth() + n); return dayOf(d.getTime()).slice(0, 7); };
async function Report(q, done) {
  const cur = today().slice(0, 7);
  const ym = /^\d{4}-\d{2}$/.test(q.get('m') || '') ? q.get('m') : cur;
  const orders = await allOrders(), ledger = await dbAll('ledger');
  if (!done()) return;
  let income = 0, todayIn = 0, nOrders = 0, nKapde = 0, nDone = 0, dueAll = 0;
  const byDay = {};
  for (const {o} of orders) {
    for (const p of o.payments) {
      if ((p.date || '').startsWith(ym)) { income += +p.amount || 0; byDay[p.date] = (byDay[p.date] || 0) + (+p.amount || 0); }
      if (p.date === today()) todayIn += +p.amount || 0;
    }
    if ((o.date || '').startsWith(ym)) { nOrders++; nKapde += o.items.reduce((s, it) => s + (it.qty || 1), 0); }
    if ((o.pickedUp || '').startsWith(ym)) nDone++;
    dueAll += payInfo(o).due;
  }
  const inMonth = ledger.filter(l => (l.date || '').startsWith(ym)).sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
  const exp = inMonth.filter(l => l.kind === 'expense'), kp = inMonth.filter(l => l.kind === 'kpay');
  const expSum = exp.reduce((s, l) => s + (+l.amount || 0), 0), kpSum = kp.reduce((s, l) => s + (+l.amount || 0), 0);
  const net = income - expSum - kpSum;
  const days = Object.entries(byDay).sort((a, b) => b[0].localeCompare(a[0]));
  app.innerHTML = header('Hisaab', 'Kamai aur kharcha', '/') + `
  <div class="fade">
    <div class="monthbar"><button class="icon-btn dark" data-m="${shiftMonth(ym, -1)}" aria-label="Pichla mahina">${ICON.back}</button>
      <b>${esc(monthName(ym))}</b>
      <button class="icon-btn dark flip" data-m="${shiftMonth(ym, 1)}" aria-label="Agla mahina" ${ym >= cur ? 'disabled' : ''}>${ICON.back}</button></div>
    ${ym === cur ? `<div class="banner">💰 <div>Aaj aaye: <b>${rs(todayIn)}</b></div></div>` : ''}
    <div class="card">
      <table class="mtable">
        <tr><td>Aamdani <span class="h">customers se mile</span></td><td class="v green">${rs(income)}</td></tr>
        <tr><td>Kharcha</td><td class="v red">− ${rs(expSum)}</td></tr>
        <tr><td>Karigar ko diya</td><td class="v red">− ${rs(kpSum)}</td></tr>
        <tr class="bal"><td><b>Bachat</b></td><td class="v ${net >= 0 ? 'green' : 'red'}">${net < 0 ? '− ' : ''}${rs(Math.abs(net))}</td></tr>
      </table>
    </div>
    <div class="stat"><div><b>${nOrders}</b><span class="small muted">Naye order</span></div>
      <div><b>${nKapde}</b><span class="small muted">Kapde</span></div>
      <div><b>${nDone}</b><span class="small muted">Delivered</span></div></div>
    <a class="banner" href="#/orders?f=due">🧾 <div>Customers ke paise baaki (sab): <b>${rs(dueAll)}</b></div><span class="btn sm gold">Dekho</span></a>
    <div class="sec">Kharcha <span>${exp.length || ''}</span></div>
    <div class="card">
      ${exp.length ? `<table class="mtable">${exp.map(l => `<tr><td>${esc(l.note || 'Kharcha')} <span class="h">${esc(fmtDate(l.date))}</span></td>
        <td class="v pay">${rs(l.amount)}<button class="mini" data-rmx="${esc(l.id)}" aria-label="Kharcha hatao">${ICON.x}</button></td></tr>`).join('')}</table>` : '<p class="small muted" style="margin:0 0 4px">Is mahine koi kharcha nahi likha.</p>'}
      <button class="btn ghost block" id="addx" style="margin-top:10px">${ICON.plus} Kharcha likho</button>
    </div>
    ${kp.length ? `<div class="sec">Karigar ko diya</div><div class="card"><table class="mtable">${kp.map(l => `<tr><td>${esc(karigarName(l.karigarId))} <span class="h">${esc(fmtDate(l.date))}</span></td><td class="v pay">${rs(l.amount)}</td></tr>`).join('')}</table></div>` : ''}
    ${days.length ? `<div class="sec">Roz ki aamdani</div><div class="card"><table class="mtable">${days.map(([dt, v]) => `<tr><td>${esc(fmtDate(dt))}</td><td class="v">${rs(v)}</td></tr>`).join('')}</table></div>` : ''}
  </div>`;
  $$('[data-m]').forEach(b => b.addEventListener('click', () => go('/report?m=' + b.dataset.m, true)));
  $('#addx').addEventListener('click', async () => {
    const def = ym === cur ? today() : ym + '-01';
    const r = await formDialog('Kharcha likho', [
      {id: 'amount', label: 'Kitna ₹', mode: 'numeric', placeholder: 'e.g. 250'},
      {id: 'note', label: 'Kis cheez ka', placeholder: 'e.g. Dhaga', chips: ['Dhaga', 'Button', 'Kiraya', 'Bijli', 'Machine', 'Chai-pani', 'Other']},
      {id: 'date', label: 'Date', type: 'date', value: def}], 'Save', v => int(v.amount) ? '' : 'Sahi amount likhiye');
    if (!r) return;
    await dbPut('ledger', {id: uid(), kind: 'expense', amount: int(r.amount), note: r.note, date: r.date || today(), at: Date.now()});
    toast('Kharcha save ✓'); route();
  });
  $$('[data-rmx]').forEach(b => b.addEventListener('click', async () => {
    if (!await ask('Ye kharcha hata dein?', 'Hatao')) return;
    await dbDel('ledger', b.dataset.rmx); toast('Hata diya'); route();
  }));
}

// ---------- Apna kapda / naap ke field ----------
async function GarmentEdit(k, done) {
  const g = k ? G[k] : null;
  if (k && !g) return go('/settings', true);
  const base = g && !g.custom ? BASE_GARMENTS.find(x => x.k === g.k) : null;
  let sel = g ? [...g.f] : ['length', 'chest', 'waist', 'shoulder'];
  let name = g ? g.n : '';
  let sx = g ? (g.s || 'b') : 'b';
  const draw = () => {
    const rest = Object.keys(FIELDS).filter(f => !sel.includes(f));
    app.innerHTML = header(g ? g.n : 'Apna kapda', g ? 'Naap ke field chuno' : 'Naya kapda banao', '/settings') + `
    <div class="fade">
      <div class="card">
        <div class="field"><label for="gname">Kapde ka naam</label>
          <input class="input" id="gname" value="${esc(name)}" placeholder="e.g. Pathani suit" ${base ? 'disabled' : ''} autocomplete="off"></div>
        ${base ? '' : `<div class="lbl">Kiske liye</div><div class="chips wrap" style="margin-bottom:14px">${[['m', '👨 Male'], ['f', '👩 Female'], ['b', 'Dono']].map(([k, t]) =>
          `<button class="chip sm${sx === k ? ' on' : ''}" data-sx="${k}">${t}</button>`).join('')}</div>`}
        <div class="lbl">Ye naap lenge (${sel.length}) — hatane ke liye dabao</div>
        <div class="chips wrap" style="margin-bottom:14px">${sel.map(f => `<button class="chip sm on" data-tf="${esc(f)}">✓ ${esc(fieldLabel(f))}</button>`).join('') || '<span class="small muted">Koi field nahi</span>'}</div>
        <div class="lbl">Aur field — jodne ke liye dabao</div>
        <div class="chips wrap">${rest.map(f => `<button class="chip sm" data-tf="${esc(f)}">+ ${esc(fieldLabel(f))}</button>`).join('')}</div>
      </div>
      <div class="card">
        <div class="lbl">Naya naap field banao</div>
        <div class="extra" style="grid-template-columns:1fr auto"><input class="input" id="nf" placeholder="e.g. Pet (Belly)" autocomplete="off"><button class="btn sm primary" id="nfadd">Jodo</button></div>
      </div>
      <div class="btn-row"><button class="btn primary" id="gsave">Save</button></div>
      ${base ? `<button class="btn ghost block" id="greset">Default field wapas lao</button>` : ''}
      ${g && g.custom ? `<button class="btn danger block" id="gdel" style="margin-top:20px">Ye kapda hatao</button>` : ''}
      <p class="small muted" style="margin:14px 20px">Purane naap me jo number likhe hain wo kabhi nahi hat-te, field hatane par bhi.</p>
    </div>`;
    $('#gname').addEventListener('input', e => { name = e.target.value; });
    $$('[data-sx]').forEach(b => b.addEventListener('click', () => { sx = b.dataset.sx; draw(); }));
    $$('[data-tf]').forEach(b => b.addEventListener('click', () => {
      const f = b.dataset.tf; sel = sel.includes(f) ? sel.filter(x => x !== f) : [...sel, f]; draw();
    }));
    $('#nfadd').addEventListener('click', () => {
      const label = $('#nf').value.trim(); if (!label) return toast('Field ka naam likhiye');
      const ex = Object.keys(FIELDS).find(f => fieldLabel(f).toLowerCase() === label.toLowerCase());
      const key = ex || 'x' + uid();
      if (!ex) { settings.customF = {...(settings.customF || {}), [key]: [label, '']}; FIELDS[key] = [label, '']; }
      if (!sel.includes(key)) sel.push(key);
      draw();
    });
    $('#gsave').addEventListener('click', async () => {
      if (!sel.length) return toast('Kam se kam ek field chuno');
      if (base) {
        const same = sel.join() === base.f.join();
        settings.gFields = {...(settings.gFields || {})};
        if (same) delete settings.gFields[base.k]; else settings.gFields[base.k] = sel;
      } else {
        const n = name.trim(); if (!n) return toast('Kapde ka naam likhiye');
        const list = [...(settings.customG || [])];
        const i = g ? list.findIndex(x => x.k === g.k) : -1;
        const rec = {k: g ? g.k : 'c' + uid(), n, f: sel, s: sx};   // saving also un-hides
        if (i >= 0) list[i] = rec; else list.push(rec);
        settings.customG = list;
      }
      await saveSettings(); applyCustom(); toast('Saved ✓'); back('/settings');
    });
    const rs_ = $('#greset');
    if (rs_) rs_.addEventListener('click', () => { sel = [...base.f]; draw(); });
    const gd = $('#gdel');
    if (gd) gd.addEventListener('click', async () => {
      if (!await ask(`"${g.n}" ko list se hata dein? Purane naap bane rahenge.`, 'Hatao')) return;
      settings.customG = (settings.customG || []).map(x => x.k === g.k ? {...x, hidden: true} : x);
      await saveSettings(); applyCustom(); toast('Hata diya'); back('/settings');
    });
  };
  draw();
}

// ---------- Settings, backup, restore ----------
async function Settings(done) {
  const ms = await dbAll('measurements');
  const os = (await dbAll('orders')).filter(o => o.items.length);
  let persisted = null;
  try { persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (e) {}
  if (!done()) return;
  app.innerHTML = header('Settings', '', '/') + `
  <div class="fade">
    <div class="stat"><div><b>${customers.length}</b><span class="small muted">Customers</span></div>
      <div><b>${os.length}</b><span class="small muted">Orders</span></div>
      <div><b>${ms.length}</b><span class="small muted">Naap</span></div></div>
    <div class="card">
      <div class="field"><label for="shop">Dukaan ka naam (slip par aayega)</label><input class="input" id="shop" value="${esc(settings.shop)}" placeholder="e.g. Sharma Tailors"></div>
      <div class="field"><label for="smob">Dukaan ka mobile (optional)</label><input class="input" id="smob" type="tel" inputmode="numeric" value="${esc(settings.shopMobile)}"></div>
      <div class="field"><label for="nno">Agla order number</label><input class="input" id="nno" inputmode="numeric" value="${esc(settings.nextNo || 1)}"></div>
      <div class="lbl">Naap ki unit (naye naap ke liye)</div>
      <div class="chips wrap"><button class="chip${settings.unit !== 'cm' ? ' on' : ''}" data-u="in">Inch</button><button class="chip${settings.unit === 'cm' ? ' on' : ''}" data-u="cm">cm</button></div>
    </div>
    <div class="sec">Kapde aur naap ke field</div>
    <div class="card">
      <p class="small muted" style="margin:0 0 10px">Kisi kapde ke naap ke field badalne ke liye us par dabao.</p>
      <div class="chips wrap" style="margin-bottom:12px">${GARMENTS.map(g => `<a class="chip sm${g.custom ? ' on' : ''}" href="#/settings/garment/${esc(g.k)}">${esc(g.n)}</a>`).join('')}</div>
      <a class="btn ghost block" href="#/settings/garment">${ICON.plus} Apna kapda banao</a>
    </div>
    <div class="btn-row"><a class="btn ghost" href="#/karigar">👷 Karigar</a><a class="btn ghost" href="#/report">📊 Hisaab</a></div>
    <div class="sec">PIN lock</div>
    <div class="card">
      ${hasPin() ? `
      <p style="margin:0 0 10px">🔒 PIN lock <b>ON</b> hai. App kholne par PIN maanga jayega.</p>
      <div class="lbl">App band rahe to kitni der baad PIN maange</div>
      <div class="chips wrap">${[[0, 'Turant'], [1, '1 min'], [5, '5 min'], [15, '15 min']].map(([v, t]) =>
        `<button class="chip${(settings.lockAfter ?? 1) === v ? ' on' : ''}" data-la="${v}">${t}</button>`).join('')}</div>
      <div class="btn-row" style="margin:14px 0 0"><button class="btn ghost" id="pinchg">PIN badlo</button><button class="btn ghost" id="pinoff">PIN hatao</button></div>
      <p class="small muted" style="margin:12px 0 0">PIN bhool gaye to wapas nahi milega. Backup lete raho.</p>` : `
      <p style="margin:0 0 12px">App par 4 number ka PIN lagao, taaki phone kisi aur ke haath me jaye to customer ka data aur hisaab na dikhe.</p>
      <button class="btn primary full" id="pinon">🔒 PIN lagao</button>`}
    </div>
    <div class="sec">Backup</div>
    <div class="card">
      <p style="margin:0 0 12px">Saara data <b>sirf isi phone</b> me hai. Hafte me ek baar backup file WhatsApp (khud ko) ya Google Drive par bhej dijiye. Phone badle to <b>Restore</b> se wapas aa jayega.</p>
      <p class="small muted" style="margin:0 0 8px">Kapde ki photo ${PHOTO_DAYS} din baad phone se apne aap hat jaati hai, aur uske baad naye backup me bhi nahi jaati. Naap, orders aur history hamesha rehte hain.</p>
      <p class="small muted" style="margin:0 0 12px">Last backup: ${settings.lastBackup ? esc(new Date(settings.lastBackup).toLocaleString('en-IN')) : 'kabhi nahi'}
        ${persisted === true ? ' · Storage locked ✓' : ''}</p>
      <div class="btn-row" style="margin:0 0 10px"><button class="btn gold" id="bk">${ICON.share} Backup bhejo</button></div>
      <div class="btn-row" style="margin:0"><button class="btn ghost" id="dl">Download file</button><button class="btn ghost" id="rs">Restore</button></div>
      <input type="file" id="file" accept=".json,application/json" hidden>
    </div>
    <p class="small muted" style="text-align:center;margin:24px">Naap Book · offline · data phone me</p>
  </div>`;
  const saveField = async () => {
    settings.shop = $('#shop').value.trim(); settings.shopMobile = $('#smob').value.replace(/\D/g, '').slice(-10);
    settings.nextNo = Math.max(1, int($('#nno').value) || 1);
    await saveSettings(); toast('Saved ✓');
  };
  ['#shop', '#smob', '#nno'].forEach(s => $(s).addEventListener('change', saveField));
  $$('[data-u]').forEach(b => b.addEventListener('click', async () => {
    settings.unit = b.dataset.u; await saveSettings();
    $$('[data-u]').forEach(x => x.classList.toggle('on', x === b));
  }));
  const onClick = (s, f) => { const el = $(s); if (el) el.addEventListener('click', f); };
  onClick('#pinon', async () => { if (await pinSetupFlow()) { settings.lockAfter = settings.lockAfter ?? 1; await saveSettings(); toast('PIN lag gaya 🔒'); route(); } });
  onClick('#pinchg', async () => { if (await confirmCurrentPin() && await pinSetupFlow()) { toast('PIN badal gaya ✓'); route(); } });
  onClick('#pinoff', async () => {
    if (!await confirmCurrentPin()) return;
    delete settings.pin; await saveSettings(); toast('PIN hata diya'); route();
  });
  $$('[data-la]').forEach(b => b.addEventListener('click', async () => {
    settings.lockAfter = +b.dataset.la; await saveSettings();
    $$('[data-la]').forEach(x => x.classList.toggle('on', x === b));
  }));
  $('#bk').addEventListener('click', () => doBackup(true));
  $('#dl').addEventListener('click', () => doBackup(false));
  $('#rs').addEventListener('click', () => $('#file').click());
  $('#file').addEventListener('change', async e => { const f = e.target.files[0]; if (f) await doRestore(f); e.target.value = ''; });
}
async function backupFile() {
  await cleanupPhotos();   // expired photos never go into a backup
  const photos = [];
  for (const p of await dbAll('photos')) photos.push({id:p.id, measurementId:p.measurementId, customerId:p.customerId, createdAt:p.createdAt, data: await blobToDataURL(p.blob)});
  const voices = [], pages = [];
  for (const v of await dbAll('voices')) voices.push({id:v.id, orderId:v.orderId, customerId:v.customerId, createdAt:v.createdAt, data: await blobToDataURL(v.blob)});
  for (const p of await dbAll('pages')) pages.push({id:p.id, customerId:p.customerId, createdAt:p.createdAt, data: await blobToDataURL(p.blob)});
  const {pin, ...safeSettings} = settings;   // PIN never leaves the phone
  const data = {app:'naapbook', version:4, exportedAt:new Date().toISOString(), settings: safeSettings,
    customers: customers.map(({nameLower, ...c}) => c), measurements: await dbAll('measurements'),
    orders: (await dbAll('orders')).filter(o => o.items.length), photos, ledger: await dbAll('ledger'), voices, pages};
  return new File([JSON.stringify(data)], `naapbook-backup-${today()}.json`, {type:'application/json'});
}
async function doBackup(share) {
  const file = await backupFile();
  if (share && navigator.canShare && navigator.canShare({files:[file]})) {
    try { await navigator.share({files:[file], title:'Naap Book backup'}); }
    catch (e) { if (e.name === 'AbortError') return; downloadFile(file); }
  } else downloadFile(file);
  settings.lastBackup = Date.now(); await saveSettings();
  toast('Backup ready ✓');
  if (curHash() === '/settings') route();
}
function downloadFile(file) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function doRestore(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { return toast('Ye sahi backup file nahi hai'); }
  if (!data || data.app !== 'naapbook' || !Array.isArray(data.customers) || !Array.isArray(data.measurements)) return toast('Ye Naap Book ki backup file nahi hai');
  const nOrders = Array.isArray(data.orders) ? data.orders.length : 0;
  if (!await ask(`Backup me ${data.customers.length} customers, ${nOrders} orders aur ${data.measurements.length} naap hain. Is phone ke data ke saath jodein? (Kuch delete nahi hoga)`, 'Restore', false)) return;
  const remap = {};
  let addC = 0, addM = 0, addO = 0, addP = 0;
  for (const rc of data.customers) {
    if (!rc || !rc.id || !rc.name || !rc.mobile) continue;
    const sameMobile = customers.find(x => x.mobile === rc.mobile);
    if (sameMobile && sameMobile.id !== rc.id) { remap[rc.id] = sameMobile.id; continue; }
    const ex = byId(rc.id);
    if (!ex || (rc.updatedAt || 0) > (ex.updatedAt || 0)) { await saveCustomer({...rc}); if (!ex) addC++; }
  }
  const existing = new Set((await dbAll('measurements')).map(x => x.id));
  const touched = new Set();
  for (const rm of data.measurements) {
    if (!rm || !rm.id || !rm.customerId) continue;
    const cid = remap[rm.customerId] || rm.customerId;
    if (!byId(cid)) continue;
    if (!existing.has(rm.id)) addM++;
    await dbPut('measurements', {...rm, customerId:cid});
    touched.add(cid);
  }
  const haveOrders = new Map((await dbAll('orders')).map(o => [o.id, o]));
  for (const ro of (Array.isArray(data.orders) ? data.orders : [])) {
    if (!ro || !ro.id || !Array.isArray(ro.items)) continue;
    const cid = remap[ro.customerId] || ro.customerId;
    if (!byId(cid)) continue;
    const ex = haveOrders.get(ro.id);
    if (!ex || (ro.updatedAt || 0) > (ex.updatedAt || 0)) { await dbPut('orders', {...ro, customerId:cid, payments: ro.payments || []}); if (!ex) addO++; }
    touched.add(cid);
  }
  for (const cid of touched) await touchCustomer(cid);
  const cut = Date.now() - PHOTO_DAYS * 864e5;
  const haveMeas = new Set((await dbAll('measurements')).map(x => x.id));
  const havePhoto = new Set((await dbAll('photos')).map(x => x.id));
  for (const rp of (Array.isArray(data.photos) ? data.photos : [])) {
    if (!rp || !rp.id || havePhoto.has(rp.id) || !haveMeas.has(rp.measurementId) || !(rp.createdAt > cut)) continue;
    if (typeof rp.data !== 'string' || !rp.data.startsWith('data:image/')) continue;
    try {
      const blob = await (await fetch(rp.data)).blob();
      await dbPut('photos', {id:rp.id, measurementId:rp.measurementId, customerId:remap[rp.customerId] || rp.customerId, createdAt:rp.createdAt, blob});
      addP++;
    } catch (e) {}
  }
  // v4 data: kharcha/karigar payments, voice notes, notebook pages
  const haveLedger = new Set((await dbAll('ledger')).map(x => x.id));
  for (const l of (Array.isArray(data.ledger) ? data.ledger : [])) {
    if (!l || !l.id || haveLedger.has(l.id) || !(+l.amount > 0) || !['expense', 'kpay'].includes(l.kind)) continue;
    await dbPut('ledger', {...l});
  }
  const haveOrd = new Set((await dbAll('orders')).map(x => x.id)), haveVoice = new Set((await dbAll('voices')).map(x => x.id));
  const okData = (s, pre) => typeof s === 'string' && s.startsWith(pre);
  for (const v of (Array.isArray(data.voices) ? data.voices : [])) {
    if (!v || !v.id || haveVoice.has(v.id) || !haveOrd.has(v.orderId) || !(v.createdAt > cut) || !okData(v.data, 'data:audio/')) continue;
    try { const blob = await (await fetch(v.data)).blob(); await dbPut('voices', {id:v.id, orderId:v.orderId, customerId:remap[v.customerId] || v.customerId, createdAt:v.createdAt, blob, mime:blob.type}); } catch (e) {}
  }
  const havePage = new Set((await dbAll('pages')).map(x => x.id));
  for (const pg of (Array.isArray(data.pages) ? data.pages : [])) {
    const cid = pg && (remap[pg.customerId] || pg.customerId);
    if (!pg || !pg.id || havePage.has(pg.id) || !byId(cid) || !okData(pg.data, 'data:image/')) continue;
    try { await dbPut('pages', {id:pg.id, customerId:cid, createdAt:pg.createdAt || Date.now(), blob: await (await fetch(pg.data)).blob()}); addP++; } catch (e) {}
  }
  if (data.settings) {
    const ds = data.settings;
    if (!settings.shop && ds.shop) settings.shop = ds.shop;
    if (!settings.shopMobile && ds.shopMobile) settings.shopMobile = ds.shopMobile;
    settings.nextNo = Math.max(settings.nextNo || 1, ds.nextNo || 1);
    const fill = (a, b) => ({...(b && typeof b === 'object' ? b : {}), ...(a || {})});   // this phone wins
    settings.rates = fill(settings.rates, ds.rates); settings.kRates = fill(settings.kRates, ds.kRates);
    settings.customF = fill(settings.customF, ds.customF); settings.gFields = fill(settings.gFields, ds.gFields);
    const union = (a, b, key) => { const out = [...(a || [])]; for (const x of (Array.isArray(b) ? b : [])) if (x && x[key] && !out.some(y => y[key] === x[key])) out.push(x); return out; };
    settings.karigars = union(settings.karigars, ds.karigars, 'id');
    settings.customG = union(settings.customG, ds.customG, 'k');
    await saveSettings(); applyCustom();
  }
  await migrate();
  askPersist();
  toast(`Restore done: ${addC} customer, ${addO} order, ${addM} naap, ${addP} photo`);
  route();
}

// ---------- PIN lock (sirf is phone par; PIN ka hash hi save hota hai) ----------
async function hashPin(pin, salt) {
  const txt = 'naapbook:' + salt + ':' + pin;
  if (window.crypto && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 5381; for (const ch of txt) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'd' + h.toString(16);
}
const hasPin = () => !!(settings.pin && settings.pin.hash);
async function pinOk(pin) { return hasPin() && await hashPin(pin, settings.pin.salt) === settings.pin.hash; }
async function setPin(pin) {
  const salt = uid(); settings.pin = {salt, hash: await hashPin(pin, salt)}; await saveSettings();
}

// Full-screen keypad. check(pin) -> true (close), or a string error (stay). cancel: show a Cancel button.
function pinPad({title, sub = '', check, cancel = false, lock = false}) {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'pinpad' + (lock ? ' lock' : '');
    const keys = ['1','2','3','4','5','6','7','8','9', cancel ? 'x' : (lock ? '?' : ''), '0', 'del'];
    d.innerHTML = `<div class="pin-in fade">
      <div class="pin-logo">✂</div>
      <h2>${esc(title)}</h2><p class="pin-sub">${esc(sub)}</p>
      <div class="pin-dots">${'<i></i>'.repeat(4)}</div>
      <div class="pin-err"></div>
      <div class="pin-keys">${keys.map(k => k === '' ? '<span></span>'
        : k === 'del' ? '<button data-k="del" aria-label="Mitao">⌫</button>'
        : k === 'x' ? '<button data-k="x" class="txt">Cancel</button>'
        : k === '?' ? '<button data-k="?" class="txt">Bhool gaye?</button>'
        : `<button data-k="${k}">${k}</button>`).join('')}</div></div>`;
    let val = '', busy = false, fails = 0, waitTill = 0;
    const dots = d.querySelectorAll('.pin-dots i'), err = d.querySelector('.pin-err');
    const paint = () => dots.forEach((x, i) => x.classList.toggle('on', i < val.length));
    const close = v => { document.removeEventListener('keydown', onKey); d.remove(); res(v); };
    const press = async k => {
      if (busy) return;
      if (k === 'x') return close(null);
      if (k === '?') return forgotPin();
      if (Date.now() < waitTill) { err.textContent = `${Math.ceil((waitTill - Date.now()) / 1000)} sec ruko`; return; }
      if (k === 'del') { val = val.slice(0, -1); paint(); return; }
      if (val.length >= 4) return;
      val += k; paint(); err.textContent = '';
      if (val.length < 4) return;
      busy = true;
      const r = await check(val);
      if (r === true) return close(val);
      fails++;
      if (lock && fails >= 5) { waitTill = Date.now() + 30000; fails = 0; }
      err.textContent = typeof r === 'string' ? r : 'Galat PIN';
      d.querySelector('.pin-dots').classList.add('shake');
      setTimeout(() => { d.querySelector('.pin-dots').classList.remove('shake'); val = ''; paint(); busy = false; }, 450);
    };
    d.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); });
    const onKey = e => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
    document.addEventListener('keydown', onKey);
    document.body.appendChild(d);
  });
}
function forgotPin() {
  const d = document.createElement('div'); d.className = 'dlg'; d.style.zIndex = 1000;
  d.innerHTML = `<div class="dlg-box fade"><p><b>PIN bhool gaye?</b></p>
    <p class="small" style="margin:0 0 10px">PIN ke bina app nahi khulega. PIN kisi server par nahi hai, isliye wapas nahi mil sakta.</p>
    <p class="small" style="margin:0 0 14px">Rasta: phone ki Settings → Apps / Chrome → is app (site) ka data clear karo. Isse <b>saara data hat jayega</b>. Phir app kholkar <b>Settings → Restore</b> se apni backup file daalo. Backup ke baad ka data wapas nahi aayega.</p>
    <div class="btn-row" style="margin:0"><button class="btn primary" data-a="1">Theek hai</button></div></div>`;
  d.addEventListener('click', e => { if (e.target.closest('[data-a]') || e.target === d) d.remove(); });
  document.body.appendChild(d);
}
let locked = false, hiddenAt = 0;
async function lockNow() {
  if (!hasPin() || locked) return;
  locked = true;
  document.querySelectorAll('.dlg, .viewer').forEach(x => x.remove());
  await pinPad({title: 'Naap Book', sub: 'PIN daalo', check: pinOk, lock: true});
  locked = false;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  const after = (settings.lockAfter ?? 1) * 60000;
  if (hiddenAt && Date.now() - hiddenAt >= after) lockNow();
  hiddenAt = 0;
});
async function pinSetupFlow() {
  let first = null;
  const p1 = await pinPad({title: 'Naya PIN', sub: '4 number chuno', cancel: true, check: async v => { first = v; return true; }});
  if (!p1) return false;
  const p2 = await pinPad({title: 'PIN dobara daalo', sub: 'Confirm karne ke liye', cancel: true,
    check: async v => v === first ? true : 'PIN match nahi hua'});
  if (!p2) return false;
  await setPin(p2); return true;
}
async function confirmCurrentPin() {
  return !!await pinPad({title: 'Purana PIN', sub: 'Pehle abhi wala PIN daalo', cancel: true, check: pinOk});
}

// ---------- Data upgrades ----------
// v3 kept order details on a single naap (m.order). Move each into a real order with one kapda.
async function migrate() {
  for (const m of await dbAll('measurements')) {
    if (!m.order || m.orderId) continue;
    const o = m.order;
    const total = o.total != null ? o.total : (o.amount != null ? o.amount : null);
    const now = Date.now();
    const no = o.no || String(settings.nextNo || 1);
    if (!o.no) settings.nextNo = (settings.nextNo || 1) + 1;
    const ord = {id: uid(), customerId: m.customerId, no, date: m.date || today(), delivery: o.delivery || '',
      items: [{id: uid(), measurementId: m.id, garment: m.garment, qty: 1, rate: total, color: '', tag: ''}],
      payments: Array.isArray(o.payments) ? o.payments : [], pickedUp: o.pickedUp || null, createdAt: m.createdAt || now, updatedAt: now};
    await dbPut('orders', ord);
    const nm = {...m, orderId: ord.id}; delete nm.order;
    await dbPut('measurements', nm);
  }
  await saveSettings();
  // Empty orders (opened but no kapda added) from earlier sessions
  const cut = Date.now() - 6 * 3600e3;
  for (const o of await dbAll('orders')) if (!o.items.length && o.createdAt < cut) await dbDel('orders', o.id);
}

// ---------- iPhone home-screen icon (PNG made on the fly) ----------
function makeAppleIcon() {
  loadImg('icon-maskable.svg').then(img => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 180;
    const x = cv.getContext('2d'); x.fillStyle = '#16233b'; x.fillRect(0, 0, 180, 180); x.drawImage(img, 0, 0, 180, 180);
    $('#apple-icon').href = cv.toDataURL('image/png');
  }).catch(() => {});
}

// ---------- Boot ----------
(async function boot() {
  try {
    await openDB();
    const s = await dbGet('meta', 'settings'); if (s) { const {k, ...rest} = s; settings = {...settings, ...rest}; }
    applyCustom();
    await loadJobs();
    customers = (await dbAll('customers')).map(c => ({...c, nameLower:(c.name || '').toLowerCase()}));
    await migrate();
    if (hasPin()) await lockNow();
    route();
    cleanupPhotos().catch(() => {});
  } catch (e) {
    app.innerHTML = `<div class="empty"><div class="big">⚠️</div><h3>Storage nahi khul paya</h3><p>${esc(e && e.message || e)}</p><p>Private/Incognito mode band karke kholiye.</p></div>`;
  }
  makeAppleIcon();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
