'use strict';
/* Naap Book — tailoring measurement book.
   All data lives on this phone in IndexedDB. Backup/Restore via a JSON file. */

// ---------- Garments & fields ----------
const FIELDS = {
  length:['Length','लंबाई'], chest:['Chest','छाती'], waist:['Waist','कमर/पेट'], hip:['Seat / Hip','सीट'],
  shoulder:['Shoulder','कंधा'], sleeve:['Sleeve','बाजू'], collar:['Collar / Neck','कॉलर'], cuff:['Cuff','कफ'],
  armhole:['Armhole','मुड्ढा'], bicep:['Bicep','डोला'], thigh:['Thigh','जांघ'], knee:['Knee','घुटना'],
  bottom:['Bottom / Mohri','मोहरी'], rise:['Rise / Fly',''], ghera:['Ghera (Flare)','घेरा'], back:['Cross Back','पीठ'],
};
const FIT = ['Slim','Regular','Loose'];
const GARMENTS = [
  {k:'shirt',  n:'Shirt',   f:['length','chest','waist','hip','shoulder','sleeve','collar','cuff','armhole'], o:{Fit:FIT, Sleeve:['Full','Half'], Pocket:['None','1','2']}},
  {k:'pant',   n:'Pant',    f:['length','waist','hip','thigh','knee','bottom','rise'], o:{Fit:FIT, Pleats:['Flat','1 Pleat','2 Pleat']}},
  {k:'kurta',  n:'Kurta',   f:['length','chest','waist','hip','shoulder','sleeve','collar','armhole','ghera'], o:{Fit:FIT}},
  {k:'pajama', n:'Pajama',  f:['length','waist','hip','thigh','knee','bottom'], o:{Style:['Churidar','Straight','Aligarhi']}},
  {k:'coat',   n:'Coat / Suit', f:['length','chest','waist','hip','shoulder','sleeve','collar','back','bicep'], o:{Fit:FIT, Buttons:['1','2','3','Double']}},
  {k:'safari', n:'Safari',  f:['length','chest','waist','hip','shoulder','sleeve','collar'], o:{Fit:FIT, Sleeve:['Full','Half']}},
  {k:'jacket', n:'Nehru Jacket', f:['length','chest','waist','hip','shoulder','collar'], o:{Fit:FIT}},
  {k:'sherwani',n:'Sherwani',f:['length','chest','waist','hip','shoulder','sleeve','collar','ghera'], o:{Fit:FIT}},
  {k:'other',  n:'Other',   f:['length','chest','waist','hip','shoulder','sleeve'], o:{}},
];
const G = Object.fromEntries(GARMENTS.map(g => [g.k, g]));

// ---------- Helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const app = $('#app');
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fmtMobile = m => m && m.length === 10 ? m.slice(0, 5) + ' ' + m.slice(5) : (m || '');
const fmtDate = s => {
  if (!s) return '';
  const t = today();
  if (s === t) return 'Today';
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
const fieldLabel = k => (FIELDS[k] || [k])[0];
const COLORS = ['#22355a','#8a5a10','#1f7a5c','#7b3a6b','#2f5d8a','#9a4b2b','#4b5a1f','#5a3fa0'];
const avatarColor = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
const initials = n => n.trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
const avatar = (c, lg) => `<div class="avatar${lg ? ' lg' : ''}" style="background:${avatarColor(c.name + c.mobile)}">${esc(initials(c.name))}</div>`;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200); }
// In-app confirm dialog (window.confirm is blocked in some installed apps/frames)
function ask(msg, okText = 'Haan', danger = true) {
  return new Promise(res => {
    const d = document.createElement('div');
    d.className = 'dlg';
    d.innerHTML = `<div class="dlg-box fade"><p>${esc(msg)}</p><div class="btn-row" style="margin:0">
      <button class="btn ghost" data-a="0">Nahi</button><button class="btn ${danger ? 'red' : 'primary'}" data-a="1">${esc(okText)}</button></div></div>`;
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-a]');
      if (b || e.target === d) { d.remove(); res(!!(b && b.dataset.a === '1')); }
    });
    document.body.appendChild(d);
  });
}
const sortMeas =(a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt;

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
  x:'<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

// ---------- Database (IndexedDB on the phone) ----------
let db;
function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('naapbook', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('customers')) d.createObjectStore('customers', {keyPath:'id'}).createIndex('mobile', 'mobile');
      if (!d.objectStoreNames.contains('measurements')) d.createObjectStore('measurements', {keyPath:'id'}).createIndex('customerId', 'customerId');
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', {keyPath:'k'});
    };
    r.onsuccess = () => { db = r.result; res(db); };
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

let customers = [];          // kept in memory for instant search
let settings = {shop:'', shopMobile:'', unit:'in', lastBackup:0};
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
// Own nav stack so the header back button always goes to the right parent page.
let renderId = 0;
const curHash = () => location.hash.slice(1) || '/';
const stack = [curHash()];
const go = (h, replace) => {
  if (replace) { stack[stack.length - 1] = h; replacing = h; location.replace('#' + h); }
  else location.hash = h;
};
let replacing = null;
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
  const h = location.hash.slice(1) || '/';
  const [path, qs] = h.split('?');
  const p = path.split('/').filter(Boolean);
  const q = new URLSearchParams(qs || '');
  const id = ++renderId;
  window.scrollTo(0, 0);
  const done = () => id === renderId;
  if (!p.length) return Home();
  if (p[0] === 'new') return CustomerForm(null, q);
  if (p[0] === 'c' && p[2] === 'edit') return CustomerForm(p[1], q);
  if (p[0] === 'c' && p[2] === 'add') return MeasureForm(p[1], null, q, done);
  if (p[0] === 'c') return CustomerView(p[1], done);
  if (p[0] === 'm' && p[2] === 'edit') return MeasureForm(null, p[1], q, done);
  if (p[0] === 'm') return MeasureView(p[1], done);
  if (p[0] === 'settings') return Settings();
  go('/', true);
}
const header = (title, sub, backTo, right = '') => `
  <header class="top">
    <button class="icon-btn" data-back="${esc(backTo)}" aria-label="Back">${ICON.back}</button>
    <div class="grow"><h1>${esc(title)}</h1>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}</div>${right}
  </header>`;
app.addEventListener('click', e => { const b = e.target.closest('[data-back]'); if (b) back(b.dataset.back); });

// ---------- Home: search + recent ----------
function Home() {
  app.innerHTML = `
  <header class="top">
    <div class="brand"><div class="logo"></div><div class="grow"><h1>${esc(settings.shop || 'Naap Book')}</h1>
      <p class="sub">${customers.length} customer${customers.length === 1 ? '' : 's'} · phone me saved</p></div></div>
    <a class="icon-btn" href="#/settings" aria-label="Settings">${ICON.gear}</a>
  </header>
  <div class="search-wrap"><div class="search">${ICON.search}
    <input id="q" type="search" enterkeyhint="search" placeholder="Naam ya mobile number…" autocomplete="off" value="${esc(state.q)}">
    <button class="clear" id="clr" aria-label="Clear" ${state.q ? '' : 'hidden'}>${ICON.x}</button></div></div>
  ${backupNudge()}
  <div id="results" class="fade"></div>
  <a class="fab" href="#/new">${ICON.plus}<span>New customer</span></a>`;
  const inp = $('#q'), clr = $('#clr');
  inp.addEventListener('input', () => { state.q = inp.value; clr.hidden = !state.q; renderResults(); });
  clr.addEventListener('click', () => { state.q = ''; inp.value = ''; clr.hidden = true; renderResults(); inp.focus(); });
  renderResults();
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
    box.innerHTML = `<div class="empty"><div class="big">✂️</div><h3>Naap Book me swagat hai</h3>
      <p>Notebook ki jagah ab yahan naap likhiye. Pehla customer add karne ke liye neeche <b>New customer</b> dabaiye.</p></div>`;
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
        <div class="meta">${isNum ? hl(fmtMobile(c.mobile), fmtMobile(digits).trim()) || hl(c.mobile, digits) : esc(fmtMobile(c.mobile))}</div></div>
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
  </form>
  <div class="savebar"><div class="in">
    <button class="btn ghost" data-back="${c ? '/c/' + c.id : '/'}">Cancel</button>
    <button class="btn primary" id="save">${c ? 'Save' : 'Save customer'}</button></div></div>`;
  const n = $('#n'), m = $('#m'), e = $('#e');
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
    const rec = c ? {...c, name:nm, mobile:mb, updatedAt:now} : {id:uid(), name:nm, mobile:mb, createdAt:now, updatedAt:now, count:0};
    await saveCustomer(rec);
    askPersist();
    toast(c ? 'Saved ✓' : 'Customer saved ✓');
    if (c) back('/c/' + rec.id);
    else { state.q = ''; go('/c/' + rec.id, true); setTimeout(() => go('/c/' + rec.id + '/add'), 0); }
  };
  $('#f').addEventListener('submit', submit);
  $('#save').addEventListener('click', submit);
}

// ---------- Customer profile + history ----------
async function CustomerView(id, done) {
  const c = byId(id);
  if (!c) return go('/', true);
  const ms = await measFor(id);
  if (!done()) return;
  const latest = {};
  ms.forEach(m => { if (!latest[m.garment]) latest[m.garment] = m; });
  const gcards = Object.values(latest).map(m => {
    const g = G[m.garment] || G.other;
    const keys = Object.keys(m.values || {}).slice(0, 4);
    return `<a class="gcard" href="#/m/${m.id}"><div class="gname">${esc(g.n)}</div><div class="gdate">${esc(fmtDate(m.date))}</div>
      ${keys.map(k => `<div class="kv"><span>${esc(fieldLabel(k))}</span><b>${esc(fmtVal(m.values[k], m.unit))}</b></div>`).join('')}</a>`;
  }).join('');
  const hist = ms.map(m => {
    const g = G[m.garment] || G.other;
    const summary = Object.entries(m.values || {}).slice(0, 4).map(([k, v]) => `${fieldLabel(k).split(' ')[0]} ${fmtVal(v, m.unit)}`).join(' · ');
    return `<a class="row" href="#/m/${m.id}"><div class="dot">${esc(g.n.slice(0, 2).toUpperCase())}</div>
      <div class="main"><div class="title">${esc(g.n)} <span class="muted small">· ${esc(fmtDate(m.date))}</span></div>
      <div class="meta">${esc(summary || (m.notes || '').slice(0, 60) || '—')}</div></div>${ICON.chev}</a>`;
  }).join('');
  app.innerHTML = header(c.name, fmtMobile(c.mobile), '/', `<a class="icon-btn" href="#/c/${c.id}/edit" aria-label="Edit">${ICON.edit}</a>`) + `
  <div class="fade">
  <section class="card hero">${avatar(c, true)}
    <div class="grow"><h2>${esc(c.name)}</h2><div class="muted">${esc(fmtMobile(c.mobile))}</div>
      <div class="actions"><a class="pill" href="tel:+91${c.mobile}">${ICON.phone} Call</a>
        <a class="pill wa" href="https://wa.me/91${c.mobile}" target="_blank" rel="noopener">${ICON.wa} WhatsApp</a></div></div>
  </section>
  <a class="btn gold block" href="#/c/${c.id}/add">${ICON.plus} Naya naap lein</a>
  ${ms.length ? `<div class="sec">Latest naap</div><div class="ggrid">${gcards}</div>
    <div class="sec">Puri history <span>${ms.length}</span></div><div class="list tl">${hist}</div>`
    : `<div class="empty"><div class="big">📏</div><h3>Abhi koi naap nahi</h3><p>Upar <b>Naya naap lein</b> dabaiye.</p></div>`}
  <button class="btn danger block" id="delc" style="margin-top:28px">Delete customer</button>
  </div>`;
  $('#delc').addEventListener('click', async () => {
    if (!await ask(`${c.name} aur unke saare ${ms.length} naap delete karein? Ye wapas nahi aayega.`, 'Delete')) return;
    for (const m of ms) await dbDel('measurements', m.id);
    await dbDel('customers', c.id);
    customers = customers.filter(x => x.id !== c.id);
    toast('Deleted');
    go('/', true);
  });
}

// ---------- Add / edit measurement ----------
async function MeasureForm(cid, mid, q, done) {
  let m = null;
  if (mid) { m = await dbGet('measurements', mid); if (!m) return go('/', true); cid = m.customerId; }
  const c = byId(cid);
  if (!c) return go('/', true);
  const ms = await measFor(cid);
  if (!done()) return;
  const from = q.get('from') ? ms.find(x => x.id === q.get('from')) : null;
  const unit = m ? (m.unit || 'in') : settings.unit;
  const draft = {
    garment: m ? m.garment : (from ? from.garment : (q.get('g') || (ms[0] && ms[0].garment) || 'shirt')),
    values: {...((m || from || {}).values || {})},
    options: {...((m || from || {}).options || {})},
    extras: ((m || from || {}).extras || []).map(x => ({...x})),
    notes: m ? (m.notes || '') : '',
    date: m ? m.date : today(),
  };
  const lastOf = g => ms.find(x => x.garment === g && (!m || x.id !== m.id));
  const strVals = {}; for (const k in draft.values) strVals[k] = String(draft.values[k]);
  draft.values = strVals;

  app.innerHTML = header(m ? 'Edit naap' : 'Naya naap', c.name + ' · ' + fmtMobile(c.mobile), m ? '/m/' + m.id : '/c/' + c.id) + `
    <div class="sec" style="margin-top:16px">Kapda (Garment)</div>
    <div class="chips" id="gchips">${GARMENTS.map(g => `<button class="chip" data-g="${g.k}">${esc(g.n)}</button>`).join('')}</div>
    <div id="body"></div>
    <div class="savebar"><div class="in">
      <button class="btn ghost" data-back="${m ? '/m/' + m.id : '/c/' + c.id}">Cancel</button>
      <button class="btn primary" id="save">Save naap</button></div></div>`;

  const syncInputs = () => {
    document.querySelectorAll('[data-f]').forEach(i => { draft.values[i.dataset.f] = i.value; });
    document.querySelectorAll('.extra').forEach((row, i) => { if (draft.extras[i]) { draft.extras[i].label = row.querySelector('.l').value; draft.extras[i].value = row.querySelector('.v').value; } });
    const nt = $('#notes'); if (nt) draft.notes = nt.value;
    const dt = $('#date'); if (dt) draft.date = dt.value;
  };
  const renderBody = () => {
    const g = G[draft.garment] || G.other;
    const last = lastOf(draft.garment);
    document.querySelectorAll('#gchips .chip').forEach(b => b.classList.toggle('on', b.dataset.g === draft.garment));
    $('#body').innerHTML = `
    <div class="card fade">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
        <div class="lbl" style="margin:0">Naap (${unit === 'cm' ? 'cm' : 'inch'})</div>
        ${last && !m ? `<button class="btn sm ghost" id="copylast">${ICON.copy} Pichla naap bharo</button>` : ''}
      </div>
      <div class="mgrid">${g.f.map(k => `
        <label class="mf"><div class="ml">${esc(FIELDS[k][0])}${FIELDS[k][1] ? `<span>${esc(FIELDS[k][1])}</span>` : ''}</div>
          <input data-f="${k}" inputmode="decimal" enterkeyhint="next" autocomplete="off" value="${esc(draft.values[k] || '')}">
          <div class="last">${last && last.values && last.values[k] != null ? 'Pichla: ' + esc(fmtVal(last.values[k], last.unit)) : ''}</div></label>`).join('')}
      </div>
      <div style="margin-top:14px" id="extras">${draft.extras.map((x, i) => `
        <div class="extra"><input class="input l" placeholder="Naam (e.g. Belly)" value="${esc(x.label)}">
          <input class="input v" inputmode="decimal" placeholder="Naap" value="${esc(x.value)}">
          <button class="x" data-rm="${i}" aria-label="Remove">${ICON.x}</button></div>`).join('')}</div>
      <button class="btn sm ghost" id="addx">${ICON.plus} Aur naap jodo</button>
    </div>
    ${Object.keys(g.o).length ? `<div class="card">${Object.entries(g.o).map(([grp, opts]) => `
      <div class="lbl">${esc(grp)}</div><div class="chips wrap" style="margin-bottom:12px">${opts.map(o =>
        `<button class="chip sm${draft.options[grp] === o ? ' on' : ''}" data-og="${esc(grp)}" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>`).join('')}</div>` : ''}
    <div class="card">
      <div class="field"><label for="notes">Notes / Style</label>
        <textarea class="input" id="notes" placeholder="e.g. Pet thoda bahar, loose fitting pasand, 2 pocket…">${esc(draft.notes)}</textarea></div>
      <div class="field" style="margin:0"><label for="date">Date</label>
        <input class="input" id="date" type="date" value="${esc(draft.date)}" max="${today()}"></div>
    </div>`;
    const inputs = [...document.querySelectorAll('[data-f]')];
    inputs.forEach((inp, i) => inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); (inputs[i + 1] || $('#notes')).focus(); }
    }));
    const cl = $('#copylast');
    if (cl) cl.addEventListener('click', () => {
      syncInputs();
      for (const k in last.values) draft.values[k] = String(last.values[k]);
      draft.options = {...(last.options || {})};
      draft.extras = (last.extras || []).map(x => ({...x}));
      renderBody(); toast('Pichla naap bhar diya — badlav kar lijiye');
    });
    $('#addx').addEventListener('click', () => { syncInputs(); draft.extras.push({label:'', value:''}); renderBody(); const ls = document.querySelectorAll('.extra .l'); ls[ls.length - 1].focus(); });
    document.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => { syncInputs(); draft.extras.splice(+b.dataset.rm, 1); renderBody(); }));
    document.querySelectorAll('[data-og]').forEach(b => b.addEventListener('click', () => {
      syncInputs(); const grp = b.dataset.og;
      draft.options[grp] = draft.options[grp] === b.dataset.o ? undefined : b.dataset.o;
      if (!draft.options[grp]) delete draft.options[grp];
      renderBody();
    }));
  };
  $('#gchips').addEventListener('click', e => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    syncInputs(); draft.garment = b.dataset.g; renderBody();
  });
  renderBody();
  const on = $('#gchips .chip.on'); if (on) on.scrollIntoView({inline:'center', block:'nearest'});

  $('#save').addEventListener('click', async () => {
    syncInputs();
    const g = G[draft.garment] || G.other;
    const values = {};
    for (const k of g.f) { const n = num(draft.values[k]); if (n != null) values[k] = n; }
    const bad = g.f.find(k => String(draft.values[k] || '').trim() && num(draft.values[k]) == null);
    if (bad) { toast(`${fieldLabel(bad)}: sahi number likhiye`); $(`[data-f="${bad}"]`).focus(); return; }
    const extras = draft.extras.map(x => ({label:x.label.trim(), value:x.value.trim()})).filter(x => x.label || x.value);
    const notes = draft.notes.trim();
    if (!Object.keys(values).length && !extras.length && !notes) { toast('Kam se kam ek naap likhiye'); return; }
    const now = Date.now();
    const rec = {
      id: m ? m.id : uid(), customerId: c.id, garment: draft.garment, unit,
      values, options: Object.fromEntries(Object.entries(draft.options).filter(([grp]) => g.o[grp])),
      extras, notes, date: draft.date || today(), createdAt: m ? m.createdAt : now, updatedAt: now,
    };
    await dbPut('measurements', rec);
    await touchCustomer(c.id);
    askPersist();
    toast('Naap saved ✓');
    go('/m/' + rec.id, true);
  });
}

// ---------- View one measurement ----------
function slipText(c, m) {
  const g = G[m.garment] || G.other;
  const u = m.unit === 'cm' ? 'cm' : '"';
  const lines = [];
  if (settings.shop) lines.push(`*${settings.shop}*`);
  lines.push(`*${g.n} naap* – ${fmtDate(m.date)}`, `${c.name} (${fmtMobile(c.mobile)})`, '');
  for (const [k, v] of Object.entries(m.values || {})) lines.push(`${fieldLabel(k)}: *${fmtVal(v, m.unit)}${u}*`);
  for (const x of m.extras || []) lines.push(`${x.label}: *${x.value}*`);
  const opts = Object.entries(m.options || {});
  if (opts.length) lines.push('', opts.map(([k, v]) => `${k}: ${v}`).join(' | '));
  if (m.notes) lines.push('', 'Note: ' + m.notes);
  if (settings.shopMobile) lines.push('', 'Contact: ' + fmtMobile(settings.shopMobile));
  return lines.join('\n');
}
async function MeasureView(id, done) {
  const m = await dbGet('measurements', id);
  if (!done()) return;
  if (!m) return go('/', true);
  const c = byId(m.customerId);
  if (!c) return go('/', true);
  const ms = await measFor(c.id);
  if (!done()) return;
  const g = G[m.garment] || G.other;
  const idx = ms.findIndex(x => x.id === m.id);
  const prev = ms.slice(idx + 1).find(x => x.garment === m.garment);
  const rows = Object.entries(m.values || {}).map(([k, v]) => {
    let d = '';
    if (prev && prev.values && prev.values[k] != null && prev.values[k] !== v && (prev.unit || 'in') === (m.unit || 'in')) {
      const diff = Math.round((v - prev.values[k]) * 1000) / 1000;
      d = `<span class="diff ${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '+' : '−'}${fmtVal(Math.abs(diff), m.unit)}</span>`;
    }
    return `<tr><td>${esc(fieldLabel(k))}${FIELDS[k] && FIELDS[k][1] ? `<span class="h">${esc(FIELDS[k][1])}</span>` : ''}</td><td class="v">${esc(fmtVal(v, m.unit))}${d}</td></tr>`;
  }).join('') + (m.extras || []).map(x => `<tr><td>${esc(x.label)}</td><td class="v">${esc(x.value)}</td></tr>`).join('');
  const opts = Object.entries(m.options || {});
  app.innerHTML = header(g.n + ' naap', c.name + ' · ' + fmtDate(m.date), '/c/' + c.id,
    `<a class="icon-btn" href="#/m/${m.id}/edit" aria-label="Edit">${ICON.edit}</a>`) + `
  <div class="fade">
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px">
        <div class="lbl" style="margin:0">${m.unit === 'cm' ? 'cm' : 'inch'}</div>
        ${prev ? `<div class="small muted">Change vs ${esc(fmtDate(prev.date))}</div>` : ''}</div>
      ${rows ? `<table class="mtable">${rows}</table>` : '<p class="muted">Koi number nahi.</p>'}
    </div>
    ${opts.length ? `<div class="card">${opts.map(([k, v]) => `<span class="tag">${esc(k)}: ${esc(v)}</span>`).join('')}</div>` : ''}
    ${m.notes ? `<div class="card"><div class="lbl">Notes</div><div class="notes">${esc(m.notes)}</div></div>` : ''}
    <div class="btn-row">
      <a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/91${c.mobile}?text=${encodeURIComponent(slipText(c, m))}">${ICON.wa} WhatsApp slip</a>
      <button class="btn ghost" id="share">${ICON.share} Share</button>
    </div>
    <a class="btn primary block" href="#/c/${c.id}/add?from=${m.id}">${ICON.copy} Isse copy karke naya naap</a>
    <button class="btn ghost block" data-back="/c/${c.id}">Customer ki puri history</button>
    <button class="btn danger block" id="del" style="margin-top:20px">Delete this naap</button>
  </div>`;
  $('#share').addEventListener('click', async () => {
    const text = slipText(c, m);
    if (navigator.share) { try { await navigator.share({text}); } catch (e) {} }
    else { try { await navigator.clipboard.writeText(text); toast('Copied ✓'); } catch (e) { toast('Share nahi ho paya'); } }
  });
  $('#del').addEventListener('click', async () => {
    if (!await ask('Ye naap delete karein? Ye wapas nahi aayega.', 'Delete')) return;
    await dbDel('measurements', m.id);
    await touchCustomer(c.id);
    toast('Deleted');
    go('/c/' + c.id, true);
  });
}

// ---------- Settings, backup, restore ----------
async function Settings() {
  const ms = await dbAll('measurements');
  let persisted = null;
  try { persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (e) {}
  app.innerHTML = header('Settings', '', '/') + `
  <div class="fade">
    <div class="stat"><div><b>${customers.length}</b><span class="small muted">Customers</span></div>
      <div><b>${ms.length}</b><span class="small muted">Naap</span></div></div>
    <div class="card">
      <div class="field"><label for="shop">Dukaan ka naam (slip par aayega)</label><input class="input" id="shop" value="${esc(settings.shop)}" placeholder="e.g. Sharma Tailors"></div>
      <div class="field"><label for="smob">Dukaan ka mobile (optional)</label><input class="input" id="smob" type="tel" inputmode="numeric" value="${esc(settings.shopMobile)}"></div>
      <div class="lbl">Naap ki unit (naye naap ke liye)</div>
      <div class="chips wrap"><button class="chip${settings.unit !== 'cm' ? ' on' : ''}" data-u="in">Inch</button><button class="chip${settings.unit === 'cm' ? ' on' : ''}" data-u="cm">cm</button></div>
    </div>
    <div class="sec">Backup</div>
    <div class="card">
      <p style="margin:0 0 12px">Saara data <b>sirf isi phone</b> me hai. Hafte me ek baar backup file WhatsApp (khud ko) ya Google Drive par bhej dijiye. Phone badle to <b>Restore</b> se wapas aa jayega.</p>
      <p class="small muted" style="margin:0 0 12px">Last backup: ${settings.lastBackup ? esc(new Date(settings.lastBackup).toLocaleString('en-IN')) : 'kabhi nahi'}
        ${persisted === true ? ' · Storage locked ✓' : ''}</p>
      <div class="btn-row" style="margin:0 0 10px"><button class="btn gold" id="bk">${ICON.share} Backup bhejo</button></div>
      <div class="btn-row" style="margin:0"><button class="btn ghost" id="dl">Download file</button><button class="btn ghost" id="rs">Restore</button></div>
      <input type="file" id="file" accept=".json,application/json" hidden>
    </div>
    <p class="small muted" style="text-align:center;margin:24px">Naap Book · offline · data phone me</p>
  </div>`;
  const saveField = async () => { settings.shop = $('#shop').value.trim(); settings.shopMobile = $('#smob').value.replace(/\D/g, '').slice(-10); await saveSettings(); };
  $('#shop').addEventListener('change', () => saveField().then(() => toast('Saved ✓')));
  $('#smob').addEventListener('change', () => saveField().then(() => toast('Saved ✓')));
  document.querySelectorAll('[data-u]').forEach(b => b.addEventListener('click', async () => {
    settings.unit = b.dataset.u; await saveSettings();
    document.querySelectorAll('[data-u]').forEach(x => x.classList.toggle('on', x === b));
  }));
  $('#bk').addEventListener('click', () => doBackup(true));
  $('#dl').addEventListener('click', () => doBackup(false));
  $('#rs').addEventListener('click', () => $('#file').click());
  $('#file').addEventListener('change', async e => { const f = e.target.files[0]; if (f) await doRestore(f); e.target.value = ''; });
}
async function backupFile() {
  const data = {app:'naapbook', version:1, exportedAt:new Date().toISOString(), settings,
    customers: customers.map(({nameLower, ...c}) => c), measurements: await dbAll('measurements')};
  const name = `naapbook-backup-${today()}.json`;
  return new File([JSON.stringify(data)], name, {type:'application/json'});
}
async function doBackup(share) {
  const file = await backupFile();
  if (share && navigator.canShare && navigator.canShare({files:[file]})) {
    try { await navigator.share({files:[file], title:'Naap Book backup'}); }
    catch (e) { if (e.name === 'AbortError') return; downloadFile(file); }
  } else downloadFile(file);
  settings.lastBackup = Date.now(); await saveSettings();
  toast('Backup ready ✓');
  if (location.hash === '#/settings') Settings();
}
function downloadFile(file) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function doRestore(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { return toast('Ye sahi backup file nahi hai'); }
  if (!data || data.app !== 'naapbook' || !Array.isArray(data.customers) || !Array.isArray(data.measurements)) return toast('Ye Naap Book ki backup file nahi hai');
  if (!await ask(`Backup me ${data.customers.length} customers aur ${data.measurements.length} naap hain. Is phone ke data ke saath jodein? (Kuch delete nahi hoga)`, 'Restore', false)) return;
  const remap = {};
  let addC = 0, addM = 0;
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
  for (const cid of touched) await touchCustomer(cid);
  if (!settings.shop && data.settings && data.settings.shop) { settings.shop = data.settings.shop; await saveSettings(); }
  askPersist();
  toast(`Restore done: ${addC} naye customer, ${addM} naye naap`);
  Settings();
}

// ---------- iPhone home-screen icon (PNG made on the fly) ----------
function makeAppleIcon() {
  try {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 180;
      const x = cv.getContext('2d'); x.fillStyle = '#16233b'; x.fillRect(0, 0, 180, 180); x.drawImage(img, 0, 0, 180, 180);
      $('#apple-icon').href = cv.toDataURL('image/png');
    };
    img.src = 'icon-maskable.svg';
  } catch (e) {}
}

// ---------- Boot ----------
(async function boot() {
  try {
    await openDB();
    const s = await dbGet('meta', 'settings'); if (s) { const {k, ...rest} = s; settings = {...settings, ...rest}; }
    customers = (await dbAll('customers')).map(c => ({...c, nameLower:(c.name || '').toLowerCase()}));
    route();
  } catch (e) {
    app.innerHTML = `<div class="empty"><div class="big">⚠️</div><h3>Storage nahi khul paya</h3><p>${esc(e && e.message || e)}</p><p>Private/Incognito mode band karke kholiye.</p></div>`;
  }
  makeAppleIcon();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
