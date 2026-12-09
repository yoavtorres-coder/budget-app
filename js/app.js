import { store } from './store.js';
import { METHODS, PALETTE, EMOJIS, PAYERS } from './categories.js';
import { donut, bars } from './charts.js';

/* ================= עזרים ================= */
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const num2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// "₪1,234" / "-₪56.50" – עטוף בבידוד LTR כדי שיוצג נכון בתוך טקסט עברי (כולל בתוך SVG)
const fmt = (n, showPlus = false) => {
  const v = Math.round(n * 100) / 100;
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : showPlus && v > 0 ? '+' : '';
  return `⁦${sign}₪${(abs % 1 ? num2 : num0).format(abs)}⁩`;
};

const pad = (n) => String(n).padStart(2, '0');
const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => toDateStr(new Date());
const monthOf = (dateStr) => dateStr.slice(0, 7);
const addMonths = (key, n) => {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
const daysInMonth = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const monthStart = (key) => `${key}-01`;
const monthEnd = (key) => `${key}-${pad(daysInMonth(key))}`;
const monthLabel = (key, opts = { month: 'long', year: 'numeric' }) => {
  const [y, m] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('he-IL', opts).format(new Date(y, m - 1, 1));
};
const dayLabel = (ds) => {
  if (ds === todayStr()) return 'היום';
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (ds === toDateStr(y)) return 'אתמול';
  const [yy, mm, dd] = ds.split('-').map(Number);
  return new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(yy, mm - 1, dd));
};

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  charts: '<path d="M3 21h18"/><rect x="5" y="11" width="3.5" height="7" rx="1"/><rect x="10.25" y="5" width="3.5" height="13" rx="1"/><rect x="15.5" y="8.5" width="3.5" height="9.5" rx="1"/>',
  budget: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  prev: '<path d="m9 6 6 6-6 6"/>',
  next: '<path d="m15 6-6 6 6 6"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;

const TABS = [
  { id: 'home', label: 'ראשי' },
  { id: 'list', label: 'תנועות' },
  { id: 'charts', label: 'גרפים' },
  { id: 'budget', label: 'תקציב' },
  { id: 'settings', label: 'הגדרות' },
];

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}
const errText = (e) => e?.message || 'משהו השתבש, נסו שוב';

/* ================= מצב ================= */
const state = {
  user: null,
  wallets: [],
  walletId: localStorage.getItem('walletId'),
  month: monthOf(todayStr()),
  view: 'home',
  categories: [],
  txs: [], // 6 החודשים האחרונים עד החודש המוצג
  filterKind: 'all',
  filterCat: null,
  members: [], // [{user_id, email}] – רק בארנק משותף
};

const memberName = (userId) => {
  if (!userId) return '';
  if (userId === state.user?.id) return 'אני';
  const m = state.members.find((x) => x.user_id === userId);
  return m ? m.email.split('@')[0] : '';
};

/* ---------- מי שילם (רק בארנק משק הבית) ---------- */
const isSharedWallet = () => wallet()?.type === 'shared';
function payerSplit(txs) {
  const sums = Object.fromEntries(PAYERS.map((p) => [p.name, 0]));
  let none = 0;
  for (const t of txs) {
    if (t.kind !== 'expense') continue;
    if (t.paid_by in sums) sums[t.paid_by] += +t.amount; else none += +t.amount;
  }
  return { sums, none, total: Object.values(sums).reduce((a, b) => a + b, 0) };
}
const splitBar = (sums, total) => `<div class="split-bar">${total
  ? PAYERS.filter((p) => sums[p.name]).map((p) => `<i style="width:${(sums[p.name] / total) * 100}%;background:${p.color}"></i>`).join('')
  : ''}</div>`;
function payersCard(txs) {
  const { sums, none, total } = payerSplit(txs);
  if (!total && !none) return '';
  const [a, b] = PAYERS;
  const diff = (sums[a.name] - sums[b.name]) / 2; // כמה צריך לעבור כדי שכל אחד ישלם חצי
  const settle = Math.abs(diff) < 1
    ? '⚖️ מאוזן – כל אחד שילם בערך חצי'
    : `⚖️ כדי להתחלק חצי-חצי: העברה של <b>${fmt(Math.abs(diff))}</b> מ${esc(diff > 0 ? b.name : a.name)} ל${esc(diff > 0 ? a.name : b.name)}`;
  return `<section class="card">
    <h2>👫 מי שילם החודש</h2>
    ${splitBar(sums, total)}
    <ul class="compare">${PAYERS.map((p) => `
      <li><span class="c-name"><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</span>
        <span class="c-vals"><b>${fmt(sums[p.name])}</b>${total ? Math.round((sums[p.name] / total) * 100) : 0}% מההוצאות</span></li>`).join('')}</ul>
    ${total ? `<div class="insight">${settle}</div>` : ''}
    ${none ? `<p class="small muted">${fmt(none)} בהוצאות בלי סימון של מי שילם – לחצו על התנועה כדי לסמן</p>` : ''}
  </section>`;
}

const NO_CAT = { id: 'none', name: 'ללא קטגוריה', icon: '❔', color: '#A0A7B8' };
const catById = (id) => state.categories.find((c) => c.id === id) || NO_CAT;
const monthTxs = (key = state.month) => state.txs.filter((t) => monthOf(t.date) === key);
const wallet = () => state.wallets.find((w) => w.id === state.walletId);

function totals(txs) {
  let income = 0, expense = 0;
  for (const t of txs) t.kind === 'income' ? (income += +t.amount) : (expense += +t.amount);
  return { income, expense, balance: income - expense };
}
function byCategory(txs, kind = 'expense') {
  const map = new Map();
  for (const t of txs) {
    if (t.kind !== kind) continue;
    const key = t.category_id || 'none';
    map.set(key, (map.get(key) || 0) + +t.amount);
  }
  return [...map].map(([id, sum]) => ({ cat: catById(id === 'none' ? null : id), sum })).sort((a, b) => b.sum - a.sum);
}
function budgetRows() {
  const spent = Object.fromEntries(byCategory(monthTxs()).map((r) => [r.cat.id, r.sum]));
  return state.categories.filter((c) => c.kind === 'expense').map((c) => {
    const s = spent[c.id] || 0;
    const b = c.budget ? +c.budget : 0;
    return { cat: c, spent: s, budget: b, ratio: b ? s / b : 0 };
  });
}

/* ================= טעינה ================= */
async function loadWalletData() {
  const from = monthStart(addMonths(state.month, -5));
  const to = monthEnd(state.month);
  const isShared = wallet()?.type === 'shared';
  const [cats, txs, members] = await Promise.all([
    store.listCategories(state.walletId),
    store.listTransactions(state.walletId, from, to),
    isShared ? store.listMembers(state.walletId).catch(() => []) : [],
  ]);
  state.categories = cats;
  state.txs = txs;
  state.members = members;
}
async function refresh() {
  try { await loadWalletData(); } catch (e) { toast(errText(e)); }
  render();
}

let unsubscribe = null, refreshTimer = null;
function subscribeWallet() {
  unsubscribe?.();
  unsubscribe = store.subscribe(state.walletId, () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, 250);
  });
}

async function setWallet(id) {
  state.walletId = id;
  localStorage.setItem('walletId', id);
  state.filterCat = null;
  subscribeWallet();
  await refresh();
}

async function start() {
  if (!state.user) { unsubscribe?.(); return renderAuth(); }
  try {
    state.wallets = await store.listWallets();
  } catch (e) {
    $('#app').innerHTML = `<div class="boot">שגיאה בטעינה: ${esc(errText(e))}</div>`;
    return;
  }
  if (!state.wallets.length) {
    $('#app').innerHTML = '<div class="boot">לא נמצא ארנק לחשבון. ודאו שהרצתם את supabase/schema.sql</div>';
    return;
  }
  if (!wallet()) state.walletId = (state.wallets.find((w) => w.type === 'personal') || state.wallets[0]).id;
  await setWallet(state.walletId);
}

/* ================= ציור ================= */
function render() {
  if (!state.user) return renderAuth();
  const isDark = document.documentElement.dataset.theme === 'dark';
  const hasShared = state.wallets.some((w) => w.type === 'shared');
  const isCurMonth = state.month === monthOf(todayStr());
  const scrollY = window.scrollY;

  $('#app').innerHTML = `
    <header class="topbar">
      <div class="seg">
        ${state.wallets.map((w) => `<button class="${w.id === state.walletId ? 'on' : ''}" data-action="wallet" data-id="${w.id}">
          ${w.type === 'shared' ? '🏠' : '👤'} ${esc(w.name)}</button>`).join('')}
        ${hasShared ? '' : '<button data-action="nav" data-view="settings">＋ משק בית</button>'}
      </div>
      <button class="icon-btn" data-action="theme" aria-label="מצב בהיר / כהה">${icon(isDark ? 'sun' : 'moon')}</button>
    </header>
    ${syncBanner()}
    ${state.view === 'settings' ? '' : `
    <div class="month-nav">
      <button data-action="month" data-d="-1" aria-label="חודש קודם">${icon('prev')}</button>
      <div class="label">${monthLabel(state.month)}</div>
      <button data-action="month" data-d="1" aria-label="חודש הבא" ${isCurMonth ? 'disabled' : ''}>${icon('next')}</button>
      ${isCurMonth ? '' : '<button class="today" data-action="month" data-d="0">החודש</button>'}
    </div>`}
    <main>${VIEWS[state.view]()}</main>
    <nav class="tabbar"><div class="tabbar-inner">
      ${TABS.map((t) => `<button class="${state.view === t.id ? 'on' : ''}" data-action="nav" data-view="${t.id}" aria-label="${t.label}">${icon(t.id)}<span>${t.label}</span></button>`).join('')}
    </div></nav>
    <button class="fab" data-action="add" aria-label="הוספת תנועה">+</button>`;
  window.scrollTo(0, scrollY);
}

function syncBanner() {
  const pending = store.pendingCount();
  if (!navigator.onLine) {
    return `<div class="sync-banner off">📴 אין חיבור לאינטרנט – אפשר להמשיך להוסיף, הכול יעלה לבד כשהחיבור יחזור${pending ? ` (ממתינות: ${pending})` : ''}</div>`;
  }
  return pending ? `<div class="sync-banner">⏳ מסנכרן… (ממתינות: ${pending})</div>` : '';
}

const empty = (emoji, title, text = '') =>
  `<div class="empty"><div class="e-icon">${emoji}</div><b>${title}</b>${text ? `<span class="small">${text}</span>` : ''}</div>`;

function txRow(t) {
  const c = catById(t.category_id);
  const m = METHODS.find((x) => x.id === t.method);
  const shared = isSharedWallet();
  const who = shared && !t.paid_by ? memberName(t.created_by) : '';
  const sub = [
    t._pending && '⏳ ממתין לסנכרון',
    t.note && esc(t.note),
    m && m.label,
    shared && t.paid_by && `💳 שולם ע״י ${esc(t.paid_by)}`,
    who && `👤 ${esc(who)}`,
  ].filter(Boolean).join(' · ');
  return `<li class="tx" data-action="edit" data-id="${t.id}">
    <span class="tx-icon" style="background:${c.color}26">${c.icon}</span>
    <span class="tx-main"><b>${esc(c.name)}</b>${sub ? `<small>${sub}</small>` : ''}</span>
    <span class="tx-amt ${t.kind}">${fmt(t.kind === 'income' ? +t.amount : -t.amount, true)}</span>
  </li>`;
}

/* ---------- מסך ראשי ---------- */
function viewHome() {
  const txs = monthTxs();
  const t = totals(txs);
  const cats = byCategory(txs);
  const alerts = budgetRows().filter((r) => r.budget && r.ratio >= 0.8).sort((a, b) => b.ratio - a.ratio);

  const pie = cats.length
    ? `<div class="pie-wrap">${donut(cats.map((c) => ({ value: c.sum, color: c.cat.color })), { center: fmt(t.expense), sub: 'סה״כ הוצאות' })}</div>
       <ul class="legend">${cats.map((c) => `
         <li data-action="filter-cat" data-id="${c.cat.id}">
           <span class="dot" style="background:${c.cat.color}"></span>
           <span class="lg-name">${c.cat.icon} ${esc(c.cat.name)}</span>
           <span class="lg-pct">${Math.round((c.sum / t.expense) * 100)}%</span>
           <b>${fmt(c.sum)}</b>
         </li>`).join('')}</ul>`
    : empty('🥧', 'עוד אין הוצאות החודש', 'לחצו על + כדי להוסיף הוצאה');

  return `
    <section class="card hero">
      <div class="hero-label">נשאר החודש</div>
      <div class="hero-amount ${t.balance < 0 ? 'neg' : ''}">${fmt(t.balance)}</div>
      <div class="hero-row">
        <div class="pill inc"><span>הכנסות</span><b>${fmt(t.income)}</b></div>
        <div class="pill exp"><span>הוצאות</span><b>${fmt(t.expense)}</b></div>
      </div>
    </section>
    <div class="grid-2">
      <section class="card"><h2>לאן הלך הכסף</h2>${pie}</section>
      <div>
        ${alerts.length ? `<section class="card">
          <div class="card-head"><h2>⚠️ שימו לב לתקציב</h2><button class="link" data-action="nav" data-view="budget">לתקציב</button></div>
          ${alerts.map((r) => `<div class="alert-row">${r.cat.icon} ${esc(r.cat.name)}
            <span class="vals ${r.ratio >= 1 ? 'over' : 'warn'}">${Math.round(r.ratio * 100)}% מהתקציב</span></div>`).join('')}
        </section>` : ''}
        ${isSharedWallet() ? payersCard(txs) : ''}
        <section class="card">
          <div class="card-head"><h2>תנועות אחרונות</h2>${txs.length ? '<button class="link" data-action="nav" data-view="list">לכל התנועות</button>' : ''}</div>
          ${txs.length ? `<ul class="tx-list">${txs.slice(0, 6).map(txRow).join('')}</ul>` : empty('📝', 'אין עדיין תנועות החודש')}
        </section>
      </div>
    </div>`;
}

/* ---------- תנועות ---------- */
function viewList() {
  const all = monthTxs();
  let txs = all;
  if (state.filterKind !== 'all') txs = txs.filter((t) => t.kind === state.filterKind);
  if (state.filterCat) txs = txs.filter((t) => (t.category_id || 'none') === state.filterCat);

  const catsInMonth = [...new Set(all.filter((t) => state.filterKind === 'all' || t.kind === state.filterKind).map((t) => t.category_id || 'none'))]
    .map((id) => catById(id === 'none' ? null : id));

  const groups = [];
  for (const t of txs) {
    const g = groups[groups.length - 1];
    if (g && g.date === t.date) g.items.push(t); else groups.push({ date: t.date, items: [t] });
  }
  const tot = totals(txs);

  return `
    <div class="filters">
      <div class="seg full">
        ${[['all', 'הכל'], ['expense', 'הוצאות'], ['income', 'הכנסות']].map(([k, l]) =>
          `<button class="${state.filterKind === k ? 'on' : ''}" data-action="filter-kind" data-k="${k}">${l}</button>`).join('')}
      </div>
      ${catsInMonth.length > 1 || state.filterCat ? `<div class="chips">
        <button class="chip ${state.filterCat ? '' : 'on'}" data-action="filter-cat" data-id="">כל הקטגוריות</button>
        ${catsInMonth.map((c) => `<button class="chip ${state.filterCat === c.id ? 'on' : ''}" data-action="filter-cat" data-id="${c.id}">${c.icon} ${esc(c.name)}</button>`).join('')}
      </div>` : ''}
    </div>
    <section class="card">
      ${groups.length ? `<ul class="tx-list">${groups.map((g) => {
        const dayTot = totals(g.items);
        return `<li class="day-head"><span>${dayLabel(g.date)}</span><span>${dayTot.expense ? fmt(dayTot.expense) : ''}</span></li>${g.items.map(txRow).join('')}`;
      }).join('')}</ul>
      <div class="list-total"><span>${txs.length} תנועות</span>
        <span>${state.filterKind !== 'income' ? `הוצאות ${fmt(tot.expense)}` : ''}${state.filterKind === 'all' && tot.income ? ' · ' : ''}${state.filterKind !== 'expense' && tot.income ? `הכנסות ${fmt(tot.income)}` : ''}</span></div>`
      : empty('🔍', 'אין תנועות להצגה', all.length ? 'נסו לשנות את הסינון' : 'לחצו על + כדי להוסיף')}
    </section>`;
}

/* ---------- גרפים ---------- */
function viewCharts() {
  const months = [-5, -4, -3, -2, -1, 0].map((i) => addMonths(state.month, i));
  const data = months.map((m) => ({ ...totals(monthTxs(m)), label: monthLabel(m, { month: 'short' }), current: m === state.month }));

  const prevKey = addMonths(state.month, -1);
  const cur = byCategory(monthTxs());
  const prev = byCategory(monthTxs(prevKey));
  const prevMap = new Map(prev.map((r) => [r.cat.id, r.sum]));
  const ids = new Set([...cur.map((r) => r.cat.id), ...prev.map((r) => r.cat.id)]);
  const rows = [...ids].map((id) => {
    const c = cur.find((r) => r.cat.id === id);
    const cat = c ? c.cat : prev.find((r) => r.cat.id === id).cat;
    return { cat, now: c ? c.sum : 0, before: prevMap.get(id) || 0 };
  }).sort((a, b) => b.now - a.now);

  const delta = (now, before) => {
    if (!before && !now) return '<span class="delta same">—</span>';
    if (!before) return '<span class="delta up">חדש</span>';
    const p = Math.round(((now - before) / before) * 100);
    if (p === 0) return '<span class="delta same">0%</span>';
    return `<span class="delta ${p > 0 ? 'up' : 'down'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%</span>`;
  };

  const tNow = totals(monthTxs()).expense, tPrev = totals(monthTxs(prevKey)).expense;
  let insight = '';
  if (tPrev && tNow) {
    const p = Math.round(((tNow - tPrev) / tPrev) * 100);
    insight = p > 0
      ? `📈 הוצאתם ${p}% יותר מ${monthLabel(prevKey, { month: 'long' })} (${fmt(tNow - tPrev)} יותר)`
      : p < 0 ? `🎉 כל הכבוד! הוצאתם ${Math.abs(p)}% פחות מ${monthLabel(prevKey, { month: 'long' })} (חסכתם ${fmt(tPrev - tNow)})`
      : `ההוצאות זהות ל${monthLabel(prevKey, { month: 'long' })}`;
    const top = rows.filter((r) => r.before && r.now > r.before).sort((a, b) => (b.now - b.before) - (a.now - a.before))[0];
    if (top && p > 0) insight += `<br><span class="small muted">העלייה הגדולה ביותר: ${top.cat.icon} ${esc(top.cat.name)} (+${fmt(top.now - top.before)})</span>`;
  }

  const payersHistory = isSharedWallet() ? `
    <section class="card">
      <h2>👫 מי שילם – חצי שנה</h2>
      <div class="bars-legend">${PAYERS.map((p) => `<span><i class="dot" style="background:${p.color}"></i>${esc(p.name)}</span>`).join('')}</div>
      <ul class="payer-months">${months.slice().reverse().map((m) => {
        const { sums, total } = payerSplit(monthTxs(m));
        return `<li class="${m === state.month ? 'cur' : ''}">
          <span class="pm-label">${monthLabel(m, { month: 'short' })}</span>
          <div class="pm-main">${splitBar(sums, total)}
            <div class="pm-vals">${PAYERS.map((p) => `<span>${esc(p.name)} <b>${fmt(sums[p.name])}</b></span>`).join('')}</div></div>
        </li>`;
      }).join('')}</ul>
    </section>` : '';

  return `
    ${payersHistory}
    <section class="card">
      <h2>הכנסות מול הוצאות – חצי שנה</h2>
      ${bars(data)}
      <div class="bars-legend"><span><i class="dot" style="background:var(--inc)"></i>הכנסות</span><span><i class="dot" style="background:var(--exp)"></i>הוצאות</span></div>
    </section>
    <section class="card">
      <h2>השוואה ל${monthLabel(prevKey, { month: 'long' })}</h2>
      ${insight ? `<div class="insight">${insight}</div>` : ''}
      ${rows.length ? `<ul class="compare">${rows.map((r) => `
        <li><span class="c-name">${r.cat.icon} ${esc(r.cat.name)}</span>
          <span class="c-vals"><b>${fmt(r.now)}</b>קודם: ${fmt(r.before)}</span>
          ${delta(r.now, r.before)}</li>`).join('')}</ul>`
      : empty('📊', 'אין עדיין נתונים להשוואה')}
    </section>`;
}

/* ---------- תקציב ---------- */
function viewBudget() {
  const rows = budgetRows();
  const withBudget = rows.filter((r) => r.budget);
  const sumBudget = withBudget.reduce((s, r) => s + r.budget, 0);
  const sumSpent = withBudget.reduce((s, r) => s + r.spent, 0);
  const isCur = state.month === monthOf(todayStr());
  const daysLeft = daysInMonth(state.month) - new Date().getDate();

  const row = (r) => {
    const cls = r.ratio >= 1 ? 'over' : r.ratio >= 0.8 ? 'warn' : '';
    return `<div class="budget-row" data-action="budget" data-id="${r.cat.id}">
      <div class="budget-top">
        <span class="tx-icon" style="background:${r.cat.color}26">${r.cat.icon}</span>
        <span class="name">${esc(r.cat.name)}</span>
        ${r.budget
          ? `<span class="vals"><b>${fmt(r.spent)}</b> מתוך ${fmt(r.budget)}</span>`
          : `<span class="vals">${r.spent ? fmt(r.spent) + ' · ' : ''}<span class="set-budget">הגדרת תקציב</span></span>`}
      </div>
      ${r.budget ? `<div class="progress ${cls}"><i style="width:${Math.min(r.ratio, 1) * 100}%"></i></div>` : ''}
    </div>`;
  };

  return `
    ${withBudget.length ? `<section class="card">
      <div class="budget-sum">
        <div><span>תקציב</span><b>${fmt(sumBudget)}</b></div>
        <div><span>הוצאתם</span><b>${fmt(sumSpent)}</b></div>
        <div><span>${sumBudget - sumSpent >= 0 ? 'נשאר' : 'חריגה'}</span><b style="color:var(${sumBudget - sumSpent >= 0 ? '--inc' : '--exp'})">${fmt(Math.abs(sumBudget - sumSpent))}</b></div>
      </div>
      <div class="progress ${sumSpent >= sumBudget ? 'over' : sumSpent >= sumBudget * 0.8 ? 'warn' : ''}" style="margin-top:14px"><i style="width:${Math.min(sumSpent / sumBudget, 1) * 100}%"></i></div>
      ${isCur && sumBudget > sumSpent && daysLeft > 0 ? `<p class="small muted" style="margin:10px 0 0;text-align:center">נשארו ${daysLeft} ימים בחודש – אפשר להוציא בערך ${fmt((sumBudget - sumSpent) / daysLeft)} ביום</p>` : ''}
    </section>` : `<section class="card"><div class="notice">💡 הגדירו תקרה חודשית לכל קטגוריה, והאפליקציה תתריע כשמתקרבים אליה. לחצו על קטגוריה כדי להתחיל.</div></section>`}
    <section class="card">
      <h2>תקציב לפי קטגוריה</h2>
      ${rows.sort((a, b) => (b.budget ? 1 : 0) - (a.budget ? 1 : 0) || b.ratio - a.ratio).map(row).join('')}
    </section>`;
}

/* ---------- הגדרות ---------- */
function viewSettings() {
  const w = wallet();
  const cloud = store.mode === 'cloud';
  const shared = state.wallets.filter((x) => x.type === 'shared');
  const isDark = document.documentElement.dataset.theme === 'dark';
  const catList = (kind) => state.categories.filter((c) => c.kind === kind).map((c) => `
    <div class="set-row cat-row" data-action="edit-cat" data-id="${c.id}">
      <span class="tx-icon" style="background:${c.color}26">${c.icon}</span>
      <span class="grow">${esc(c.name)}</span><span class="dot" style="background:${c.color}"></span>
    </div>`).join('');

  return `
    <section class="card">
      <h2>חשבון</h2>
      ${cloud
        ? `<div class="set-row"><span class="grow">${esc(state.user.email)}</span><button class="btn soft" data-action="logout">התנתקות</button></div>
           <div class="set-row"><span class="grow">סיסמה</span><button class="btn soft" data-action="change-password">שינוי סיסמה</button></div>`
        : `<div class="notice">📱 <b>מצב מקומי</b> – הנתונים נשמרים רק בדפדפן הזה. כדי לסנכרן בין הטלפון למחשב ולשתף ארנק עם בן/בת הזוג, יש לחבר את האפליקציה ל-Supabase (הוראות בקובץ README.md).</div>`}
    </section>

    <section class="card">
      <h2>🏠 ארנק משק בית</h2>
      ${!cloud ? '<p class="small muted">שיתוף עם בן/בת הזוג יהיה זמין אחרי החיבור לענן. בינתיים ארנק משק הבית עובד במכשיר הזה.</p>' : `
        ${w?.type === 'shared' && state.members.length ? `<div class="sub-title">חברים בארנק "${esc(w.name)}"</div>
          <div class="member-list">${state.members.map((m) => `<span class="chip">👤 ${esc(memberName(m.user_id))}</span>`).join('')}</div>` : ''}
        ${shared.map((s) => `<p class="small muted" style="margin:0">שלחו לבן/בת הזוג את הקוד של "<b>${esc(s.name)}</b>". הם יזינו אותו כאן אחרי שיירשמו:</p>
          <div class="code-box"><b>${esc(s.invite_code)}</b><button class="btn soft" data-action="copy" data-text="${esc(s.invite_code)}">העתקה</button></div>`).join('')}
        ${shared.length ? '' : `<p class="small muted" style="margin:0">ארנק משותף לניהול הוצאות הבית יחד. כל אחד רואה ומוסיף, והארנק האישי נשאר פרטי.</p>
          <button class="btn primary block" style="margin-top:10px" data-action="create-shared">יצירת ארנק משק בית</button>`}
        <div class="sub-title">קיבלתם קוד הזמנה?</div>
        <form class="inline-form" data-form="join"><input name="code" placeholder="קוד הזמנה" autocomplete="off" dir="ltr" required><button class="btn soft">הצטרפות</button></form>`}
    </section>

    <section class="card">
      <div class="card-head"><h2>קטגוריות – ${esc(w?.name || '')}</h2></div>
      <div class="sub-title">הוצאות</div>${catList('expense')}
      <button class="btn soft block" style="margin-top:8px" data-action="new-cat" data-k="expense">＋ קטגוריית הוצאה</button>
      <div class="sub-title">הכנסות</div>${catList('income')}
      <button class="btn soft block" style="margin-top:8px" data-action="new-cat" data-k="income">＋ קטגוריית הכנסה</button>
    </section>

    <section class="card">
      <h2>תצוגה וגיבוי</h2>
      <div class="set-row"><span class="grow">מצב תצוגה</span>
        <div class="seg"><button class="${isDark ? '' : 'on'}" data-action="set-theme" data-t="light">☀️ בהיר</button><button class="${isDark ? 'on' : ''}" data-action="set-theme" data-t="dark">🌙 כהה</button></div>
      </div>
      <div class="set-row"><span class="grow">ייצוא כל התנועות של "${esc(w?.name || '')}" ל-Excel</span><button class="btn soft" data-action="export">ייצוא</button></div>
    </section>
    <p class="small muted" style="text-align:center">התקציב שלי · גרסה 1.0</p>`;
}

const VIEWS = { home: viewHome, list: viewList, charts: viewCharts, budget: viewBudget, settings: viewSettings };

/* ================= חלון תחתון (sheet) ================= */
function openSheet(html) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="sheet-backdrop"></div><div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  $('.sheet-backdrop', root).addEventListener('click', closeSheet);
  return $('.sheet', root);
}
function closeSheet() { $('#sheet-root').innerHTML = ''; }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

const parseAmount = (s) => {
  const n = parseFloat(String(s).replace(/[,\s₪]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

function openTxSheet(tx) {
  const isEdit = Boolean(tx);
  const curMonth = monthOf(todayStr());
  const d = tx ? { ...tx } : {
    kind: 'expense',
    amount: '',
    category_id: null,
    date: state.month === curMonth ? todayStr() : monthStart(state.month),
    note: '',
    method: null,
    paid_by: null,
  };
  const shared = isSharedWallet();
  if (shared && !isEdit) {
    const last = localStorage.getItem(`lastPayer-${state.walletId}`);
    d.paid_by = PAYERS.some((p) => p.name === last) ? last : null;
  }
  const lastCat = (kind) => {
    const id = localStorage.getItem(`lastCat-${state.walletId}-${kind}`);
    return state.categories.some((c) => c.id === id) ? id : null;
  };
  if (!isEdit) d.category_id = lastCat('expense');

  const sheet = openSheet(`
    <h3>${isEdit ? 'עריכת תנועה' : 'תנועה חדשה'} · ${esc(wallet()?.name || '')}</h3>
    <div class="seg full kind">
      <button type="button" data-k="expense">הוצאה</button><button type="button" data-k="income">הכנסה</button>
    </div>
    <label class="amount-field"><span>₪</span><input id="amt" inputmode="decimal" placeholder="0" autocomplete="off" value="${tx ? +tx.amount : ''}"></label>
    ${shared ? `<div class="field payer-field" id="payer-wrap"><span>מי שילם?</span>
      <div class="seg full" id="payers">${PAYERS.map((p) => `<button type="button" data-p="${esc(p.name)}" style="--pc:${p.color}">${esc(p.name)}</button>`).join('')}</div>
    </div>` : ''}
    <div class="err-msg" id="err"></div>
    <div class="cat-grid" id="cats"></div>
    <details class="more" ${isEdit && (d.note || d.method || d.date !== todayStr()) ? 'open' : ''}>
      <summary>פרטים נוספים (תאריך, תיאור, אמצעי תשלום)</summary>
      <label class="field"><span>תאריך</span><input type="date" id="date" value="${d.date}"></label>
      <label class="field"><span>תיאור</span><input id="note" maxlength="80" placeholder="למשל: סופר, מתנה ליום הולדת…" value="${esc(d.note || '')}"></label>
      <div class="field"><span>אמצעי תשלום</span><div class="chips" id="methods">
        ${METHODS.map((m) => `<button type="button" class="chip" data-m="${m.id}">${m.icon} ${m.label}</button>`).join('')}
      </div></div>
    </details>
    <div class="sheet-actions">
      ${isEdit ? '<button type="button" class="btn danger" id="del">מחיקה</button>' : ''}
      <button type="button" class="btn primary" id="save">שמירה</button>
    </div>`);

  const drawKind = () => sheet.querySelectorAll('.kind button').forEach((b) => b.classList.toggle('on', b.dataset.k === d.kind));
  const drawCats = () => {
    const cats = state.categories.filter((c) => c.kind === d.kind);
    $('#cats', sheet).innerHTML = cats.length
      ? cats.map((c) => `<button type="button" class="cat-btn ${c.id === d.category_id ? 'on' : ''}" style="--c:${c.color}" data-c="${c.id}"><span class="ci">${c.icon}</span>${esc(c.name)}</button>`).join('')
      : '<p class="small muted">אין קטגוריות מסוג זה – אפשר להוסיף בהגדרות.</p>';
  };
  const drawMethods = () => sheet.querySelectorAll('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === d.method));
  const drawPayers = () => {
    const wrap = $('#payer-wrap', sheet);
    if (!wrap) return;
    wrap.hidden = d.kind !== 'expense';
    wrap.querySelectorAll('[data-p]').forEach((b) => b.classList.toggle('on', b.dataset.p === d.paid_by));
  };
  drawKind(); drawCats(); drawMethods(); drawPayers();

  sheet.addEventListener('click', async (e) => {
    const k = e.target.closest('.kind button');
    if (k && k.dataset.k !== d.kind) {
      d.kind = k.dataset.k;
      d.category_id = isEdit ? null : lastCat(d.kind);
      drawKind(); drawCats(); drawPayers();
    }
    const p = e.target.closest('[data-p]');
    if (p) { d.paid_by = p.dataset.p; drawPayers(); $('#err', sheet).textContent = ''; }
    const c = e.target.closest('[data-c]');
    if (c) { d.category_id = c.dataset.c; drawCats(); $('#err', sheet).textContent = ''; }
    const m = e.target.closest('[data-m]');
    if (m) { d.method = d.method === m.dataset.m ? null : m.dataset.m; drawMethods(); }
  });

  const save = async () => {
    const amount = parseAmount($('#amt', sheet).value);
    const err = $('#err', sheet);
    if (!(amount > 0)) { err.textContent = 'נא להזין סכום'; $('#amt', sheet).focus(); return; }
    if (!d.category_id) {
      err.textContent = 'נא לבחור קטגוריה';
      const g = $('#cats', sheet); g.classList.remove('shake'); void g.offsetWidth; g.classList.add('shake');
      return;
    }
    if (shared && d.kind === 'expense' && !d.paid_by && !isEdit) {
      err.textContent = 'נא לבחור מי שילם';
      return;
    }
    const date = $('#date', sheet).value || todayStr();
    const btn = $('#save', sheet); btn.disabled = true;
    try {
      const result = await store.saveTransaction({
        id: tx?.id, wallet_id: state.walletId, kind: d.kind, amount, category_id: d.category_id,
        date, note: $('#note', sheet).value.trim() || null, method: d.method,
        ...(shared ? { paid_by: d.kind === 'expense' ? d.paid_by : null } : {}),
      });
      if (shared && d.paid_by) localStorage.setItem(`lastPayer-${state.walletId}`, d.paid_by);
      localStorage.setItem(`lastCat-${state.walletId}-${d.kind}`, d.category_id);
      closeSheet();
      toast(result === 'queued' ? 'נשמר בטלפון ✓ יעלה כשיחזור החיבור' : isEdit ? 'עודכן ✓' : 'נשמר ✓');
      if (monthOf(date) !== state.month && monthOf(date) <= curMonth) state.month = monthOf(date);
      await refresh();
    } catch (e) { btn.disabled = false; err.textContent = errText(e); }
  };
  $('#save', sheet).addEventListener('click', save);
  $('#amt', sheet).addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  $('#del', sheet)?.addEventListener('click', async () => {
    if (!confirm('למחוק את התנועה?')) return;
    try { await store.deleteTransaction(tx.id); closeSheet(); toast('נמחק'); await refresh(); }
    catch (e) { toast(errText(e)); }
  });
  if (!isEdit) setTimeout(() => $('#amt', sheet)?.focus(), 60);
}

function openBudgetSheet(cat) {
  const sheet = openSheet(`
    <h3>תקציב חודשי · ${cat.icon} ${esc(cat.name)}</h3>
    <label class="amount-field"><span>₪</span><input id="amt" inputmode="decimal" placeholder="0" value="${cat.budget ? +cat.budget : ''}"></label>
    <p class="small muted" style="text-align:center;margin:0">התקציב חל על כל חודש בארנק "${esc(wallet()?.name || '')}"</p>
    <div class="sheet-actions">
      ${cat.budget ? '<button type="button" class="btn danger" id="clear">ביטול תקציב</button>' : ''}
      <button type="button" class="btn primary" id="save">שמירה</button>
    </div>`);
  const saveBudget = async (budget) => {
    try { await store.saveCategory({ ...cat, budget }); closeSheet(); toast('התקציב עודכן ✓'); await refresh(); }
    catch (e) { toast(errText(e)); }
  };
  const save = () => {
    const v = parseAmount($('#amt', sheet).value);
    if (!(v > 0)) return $('#amt', sheet).focus();
    saveBudget(v);
  };
  $('#save', sheet).addEventListener('click', save);
  $('#amt', sheet).addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  $('#clear', sheet)?.addEventListener('click', () => saveBudget(null));
  setTimeout(() => $('#amt', sheet).focus(), 60);
}

function openCategorySheet(cat, kind) {
  const isEdit = Boolean(cat);
  const d = cat ? { ...cat } : { name: '', kind, icon: kind === 'income' ? '💰' : '📦', color: PALETTE[state.categories.length % PALETTE.length] };
  const sheet = openSheet(`
    <h3>${isEdit ? 'עריכת קטגוריה' : d.kind === 'income' ? 'קטגוריית הכנסה חדשה' : 'קטגוריית הוצאה חדשה'}</h3>
    <label class="field"><span>שם</span><input id="name" maxlength="24" value="${esc(d.name)}" placeholder="למשל: חיות מחמד"></label>
    <div class="field"><span>אייקון</span><div class="emoji-grid">${EMOJIS.map((x) => `<button type="button" data-e="${x}">${x}</button>`).join('')}</div></div>
    <div class="field"><span>צבע</span><div class="color-grid">${PALETTE.map((x) => `<button type="button" data-col="${x}" style="background:${x}" aria-label="צבע"></button>`).join('')}</div></div>
    <div class="err-msg" id="err"></div>
    <div class="sheet-actions">
      ${isEdit ? '<button type="button" class="btn danger" id="del">מחיקה</button>' : ''}
      <button type="button" class="btn primary" id="save">שמירה</button>
    </div>`);
  const draw = () => {
    sheet.querySelectorAll('[data-e]').forEach((b) => b.classList.toggle('on', b.dataset.e === d.icon));
    sheet.querySelectorAll('[data-col]').forEach((b) => b.classList.toggle('on', b.dataset.col === d.color));
  };
  draw();
  sheet.addEventListener('click', (e) => {
    const em = e.target.closest('[data-e]'); if (em) { d.icon = em.dataset.e; draw(); }
    const co = e.target.closest('[data-col]'); if (co) { d.color = co.dataset.col; draw(); }
  });
  $('#save', sheet).addEventListener('click', async () => {
    d.name = $('#name', sheet).value.trim();
    if (!d.name) { $('#err', sheet).textContent = 'נא לתת שם'; return; }
    if (!isEdit) {
      d.wallet_id = state.walletId;
      d.sort = Math.max(-1, ...state.categories.map((c) => c.sort ?? 0)) + 1;
      d.budget = null;
    }
    try { await store.saveCategory(d); closeSheet(); toast('נשמר ✓'); await refresh(); }
    catch (e) { $('#err', sheet).textContent = errText(e); }
  });
  $('#del', sheet)?.addEventListener('click', async () => {
    const n = state.txs.filter((t) => t.category_id === cat.id).length;
    if (!confirm(`למחוק את "${cat.name}"?${n ? `\nתנועות בקטגוריה הזו יישארו, ויסומנו "ללא קטגוריה".` : ''}`)) return;
    try { await store.deleteCategory(cat.id); closeSheet(); toast('נמחק'); await refresh(); }
    catch (e) { toast(errText(e)); }
  });
}

/* ================= פעולות ================= */
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  localStorage.setItem('theme', t);
  $('meta[name="theme-color"]').content = t === 'dark' ? '#10131A' : '#F5F7FB';
  render();
}

async function exportCsv() {
  const w = wallet();
  try {
    const txs = await store.listAllTransactions(state.walletId);
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['תאריך', 'סוג', 'קטגוריה', 'סכום', 'אמצעי תשלום', 'מי שילם', 'תיאור'].map(q).join(',')];
    for (const t of txs) {
      lines.push([t.date, t.kind === 'income' ? 'הכנסה' : 'הוצאה', catById(t.category_id).name, t.amount,
        METHODS.find((m) => m.id === t.method)?.label || '', t.paid_by || '', t.note || ''].map(q).join(','));
    }
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `תקציב-${w.name}-${todayStr()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`יוצאו ${txs.length} תנועות`);
  } catch (e) { toast(errText(e)); }
}

const ACTIONS = {
  nav: (el) => { state.view = el.dataset.view; window.scrollTo(0, 0); render(); },
  wallet: (el) => el.dataset.id !== state.walletId && setWallet(el.dataset.id),
  month: (el) => {
    const dlt = +el.dataset.d;
    state.month = dlt === 0 ? monthOf(todayStr()) : addMonths(state.month, dlt);
    refresh();
  },
  theme: () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'),
  'set-theme': (el) => setTheme(el.dataset.t),
  add: () => openTxSheet(null),
  edit: (el) => openTxSheet(state.txs.find((t) => t.id === el.dataset.id)),
  'filter-kind': (el) => { state.filterKind = el.dataset.k; state.filterCat = null; render(); },
  'filter-cat': (el) => { state.filterCat = el.dataset.id || null; state.view = 'list'; render(); },
  budget: (el) => openBudgetSheet(state.categories.find((c) => c.id === el.dataset.id)),
  'edit-cat': (el) => openCategorySheet(state.categories.find((c) => c.id === el.dataset.id)),
  'new-cat': (el) => openCategorySheet(null, el.dataset.k),
  export: exportCsv,
  copy: async (el) => {
    try { await navigator.clipboard.writeText(el.dataset.text); toast('הקוד הועתק ✓'); }
    catch { toast(el.dataset.text); }
  },
  logout: async () => {
    const n = store.pendingCount();
    if (!confirm(n ? `יש ${n} פעולות שעוד לא עלו לענן. הן יעלו בכניסה הבאה. להתנתק?` : 'להתנתק?')) return;
    await store.signOut();
  },
  'change-password': () => openPasswordSheet(),
  'create-shared': async () => {
    try {
      const w = await store.createSharedWallet('משק בית');
      state.wallets = await store.listWallets();
      toast('ארנק משק הבית נוצר ✓');
      await setWallet(w.id);
    } catch (e) { toast(errText(e)); }
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('#app [data-action]');
  if (el) ACTIONS[el.dataset.action]?.(el);
});

document.addEventListener('submit', async (e) => {
  const form = e.target.closest('#app form[data-form="join"]');
  if (!form) return;
  e.preventDefault();
  try {
    const w = await store.joinWallet(form.code.value);
    state.wallets = await store.listWallets();
    toast(`הצטרפתם ל"${w.name}" ✓`);
    await setWallet(w.id);
  } catch (err) { toast(err?.message?.includes('invalid') ? 'קוד לא נמצא' : errText(err)); }
});

/* ================= מסך כניסה (מצב ענן) ================= */
const AUTH_TEXT = {
  in: { btn: 'כניסה', toggle: 'אין לך חשבון? להרשמה' },
  up: { btn: 'הרשמה', toggle: 'כבר יש לך חשבון? לכניסה' },
  reset: { btn: 'שליחת קישור לאיפוס', toggle: 'חזרה לכניסה' },
};
const authErrText = (ex) => {
  const m = ex?.message || '';
  if (/invalid login/i.test(m)) return 'אימייל או סיסמה שגויים';
  if (/email not confirmed/i.test(m)) return 'צריך קודם לאשר את המייל – בדקו את תיבת הדואר';
  if (/rate limit|too many/i.test(m)) return 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות';
  if (/already registered/i.test(m)) return 'המייל הזה כבר רשום – אפשר להיכנס או לאפס סיסמה';
  if (/same.*password|different from the old/i.test(m)) return 'הסיסמה החדשה חייבת להיות שונה מהקודמת';
  if (/weak|at least/i.test(m)) return 'הסיסמה חלשה מדי – לפחות 6 תווים';
  if (isOfflineErr(ex)) return 'אין חיבור לאינטרנט';
  return errText(ex);
};
const isOfflineErr = (e) => !navigator.onLine || /fetch|network|load failed/i.test(e?.message || '');

function renderAuth(notice = '') {
  let mode = 'in';
  $('#app').innerHTML = `
    <div class="auth"><div class="auth-card">
      <img class="logo" src="icons/icon.svg" alt="">
      <h1>התקציב שלי</h1>
      <p class="muted">מעקב פשוט אחרי ההכנסות וההוצאות</p>
      <form id="authForm" class="card">
        <input type="email" name="email" placeholder="אימייל" autocomplete="email" dir="ltr" required>
        <input type="password" name="password" placeholder="סיסמה (6 תווים לפחות)" minlength="6" autocomplete="current-password" dir="ltr" required>
        <div class="err-msg" id="authErr"></div>
        <button class="btn primary block" id="authBtn">כניסה</button>
        <button type="button" class="link" id="authForgot">שכחתי סיסמה</button>
        <button type="button" class="link" id="authToggle">אין לך חשבון? להרשמה</button>
      </form>
    </div></div>`;
  const form = $('#authForm'), err = $('#authErr');
  const say = (text, ok = false) => { err.style.color = ok ? 'var(--inc)' : ''; err.textContent = text; };
  if (notice) say(notice);

  const setMode = (m) => {
    mode = m;
    $('#authBtn').textContent = AUTH_TEXT[m].btn;
    $('#authToggle').textContent = AUTH_TEXT[m].toggle;
    $('#authForgot').hidden = m !== 'in';
    form.password.hidden = m === 'reset';
    form.password.required = m !== 'reset';
    form.password.autocomplete = m === 'up' ? 'new-password' : 'current-password';
    say('');
  };
  $('#authToggle').addEventListener('click', () => setMode(mode === 'in' ? 'up' : 'in'));
  $('#authForgot').addEventListener('click', () => setMode('reset'));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#authBtn'), email = form.email.value.trim();
    say(''); btn.disabled = true;
    try {
      if (mode === 'in') await store.signIn(email, form.password.value);
      else if (mode === 'up') {
        if ((await store.signUp(email, form.password.value)) === 'confirm-email') say('נשלח אליך מייל לאישור. אחרי האישור אפשר להיכנס.', true);
      } else {
        await store.resetPassword(email);
        say('אם המייל רשום, נשלח אליו קישור לבחירת סיסמה חדשה. בדקו גם בספאם.', true);
      }
    } catch (ex) { say(authErrText(ex)); }
    finally { btn.disabled = false; }
  });
}

/* ---------- בחירת סיסמה חדשה (אחרי קישור איפוס, או משינוי סיסמה בהגדרות) ---------- */
const PASSWORD_FORM = `
  <input type="password" name="p1" placeholder="סיסמה חדשה (6 תווים לפחות)" minlength="6" autocomplete="new-password" dir="ltr" required>
  <input type="password" name="p2" placeholder="שוב את הסיסמה החדשה" minlength="6" autocomplete="new-password" dir="ltr" required>
  <div class="err-msg" id="pwErr"></div>`;

async function submitNewPassword(form, btn) {
  const err = form.querySelector('#pwErr');
  err.style.color = '';
  if (form.p1.value !== form.p2.value) { err.textContent = 'הסיסמאות לא זהות'; return false; }
  btn.disabled = true;
  try { await store.updatePassword(form.p1.value); return true; }
  catch (ex) { err.textContent = authErrText(ex); return false; }
  finally { btn.disabled = false; }
}

function renderNewPassword() {
  $('#app').innerHTML = `
    <div class="auth"><div class="auth-card">
      <img class="logo" src="icons/icon.svg" alt="">
      <h1>בחירת סיסמה חדשה</h1>
      <p class="muted">${esc(state.user?.email || '')}</p>
      <form id="pwForm" class="card">${PASSWORD_FORM}<button class="btn primary block" id="pwBtn">שמירת הסיסמה</button></form>
    </div></div>`;
  $('#pwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (await submitNewPassword(e.target, $('#pwBtn'))) { toast('הסיסמה עודכנה ✓'); start(); }
  });
}

function openPasswordSheet() {
  const sheet = openSheet(`<h3>שינוי סיסמה</h3>
    <form id="pwForm" style="display:flex;flex-direction:column;gap:10px">${PASSWORD_FORM}
      <div class="sheet-actions"><button class="btn primary" id="pwBtn">שמירה</button></div></form>`);
  $('#pwForm', sheet).addEventListener('submit', async (e) => {
    e.preventDefault();
    if (await submitNewPassword(e.target, $('#pwBtn', sheet))) { closeSheet(); toast('הסיסמה עודכנה ✓'); }
  });
  setTimeout(() => $('#pwForm', sheet).p1.focus(), 60);
}

/* ================= הפעלה ================= */
async function boot() {
  $('meta[name="theme-color"]').content = document.documentElement.dataset.theme === 'dark' ? '#10131A' : '#F5F7FB';
  state.user = await store.getUser();
  store.onAuthChange((user, event) => {
    if (event === 'PASSWORD_RECOVERY') { state.user = user; return renderNewPassword(); }
    if ((user?.id ?? null) === (state.user?.id ?? null)) return;
    state.user = user;
    start();
  });
  // סנכרון: כשפעולות שנשמרו בלי קליטה עולות לענן
  store.onSync(({ synced, failed }) => {
    if (synced) toast(synced === 1 ? 'פעולה אחת סונכרנה לענן ✓' : `${synced} פעולות סונכרנו לענן ✓`);
    if (failed) toast(failed === 1 ? 'פעולה אחת לא נשמרה בענן' : `${failed} פעולות לא נשמרו בענן`);
    refresh();
  });
  window.addEventListener('online', () => state.user && render());
  window.addEventListener('offline', () => state.user && render());

  if (store.recoveryMode && state.user) return renderNewPassword();
  if (store.authError && !state.user) {
    return renderAuth(/expired|invalid/i.test(store.authError)
      ? 'הקישור פג תוקף או כבר נוצל. אפשר לבקש קישור חדש דרך "שכחתי סיסמה", או פשוט להיכנס.'
      : store.authError);
  }
  await start();
}
boot();

// Service worker – מאפשר התקנה כאפליקציה ועבודה בלי קליטה. לא נרשם בפיתוח מקומי כדי שלא יוצגו קבצים ישנים.
if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  navigator.serviceWorker.register('sw.js');
}
