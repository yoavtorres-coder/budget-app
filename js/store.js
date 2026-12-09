// שכבת הנתונים. לשני המימושים (מקומי / ענן) יש אותו ממשק, כך ששאר האפליקציה לא יודעת איפה הנתונים נשמרים.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { DEFAULT_CATEGORIES } from './categories.js';

export const uid = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 3) | 8).toString(16);
      });

const TX_FIELDS = ['wallet_id', 'kind', 'amount', 'category_id', 'date', 'note', 'method', 'paid_by'];
const CAT_FIELDS = ['wallet_id', 'name', 'kind', 'icon', 'color', 'budget', 'sort'];
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
const byDateDesc = (a, b) => b.date.localeCompare(a.date) || (b.created_at || '').localeCompare(a.created_at || '');

/* ---------------- מצב מקומי (localStorage) ---------------- */
function createLocalStore() {
  const KEY = 'budget-app-db-v1';
  let db = null;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { /* קובץ פגום – מתחילים מחדש */ }
  if (!db) {
    const wallets = [
      { id: uid(), name: 'אישי', type: 'personal' },
      { id: uid(), name: 'משק בית', type: 'shared' },
    ];
    const categories = wallets.flatMap((w) =>
      DEFAULT_CATEGORIES.map((c, i) => ({ ...c, id: uid(), wallet_id: w.id, sort: i, budget: null })),
    );
    db = { wallets, categories, transactions: [] };
    persist();
  }
  function persist() { localStorage.setItem(KEY, JSON.stringify(db)); }

  const listeners = new Set();
  // סנכרון בין לשוניות של אותו דפדפן
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue) return;
    db = JSON.parse(e.newValue);
    listeners.forEach((f) => f());
  });

  return {
    mode: 'local',
    async getUser() { return { id: 'local', email: null }; },
    onAuthChange() {},
    async signOut() {},
    async listWallets() { return db.wallets; },
    async listCategories(walletId) {
      return db.categories.filter((c) => c.wallet_id === walletId).sort((a, b) => a.sort - b.sort);
    },
    async saveCategory(cat) {
      const data = pick(cat, CAT_FIELDS);
      if (cat.id) Object.assign(db.categories.find((c) => c.id === cat.id), data);
      else db.categories.push({ ...data, id: uid() });
      persist();
    },
    async deleteCategory(id) {
      db.categories = db.categories.filter((c) => c.id !== id);
      db.transactions.forEach((t) => { if (t.category_id === id) t.category_id = null; });
      persist();
    },
    async listTransactions(walletId, from, to) {
      return db.transactions.filter((t) => t.wallet_id === walletId && t.date >= from && t.date <= to).sort(byDateDesc);
    },
    async listAllTransactions(walletId) {
      return db.transactions.filter((t) => t.wallet_id === walletId).sort(byDateDesc);
    },
    async saveTransaction(tx) {
      const data = pick(tx, TX_FIELDS);
      if (tx.id) Object.assign(db.transactions.find((t) => t.id === tx.id), data);
      else db.transactions.push({ ...data, id: uid(), created_at: new Date().toISOString() });
      persist();
      return 'sent';
    },
    async deleteTransaction(id) {
      db.transactions = db.transactions.filter((t) => t.id !== id);
      persist();
      return 'sent';
    },
    subscribe(_walletId, cb) { listeners.add(cb); return () => listeners.delete(cb); },
    async listMembers() { return []; },
    pendingCount() { return 0; },
    onSync() {},
  };
}

/* ---------------- מצב ענן (Supabase) ---------------- */
// לפני שהספרייה מנקה את הכתובת: האם הגענו מקישור "איפוס סיסמה" או מקישור שפג תוקפו
const HASH = new URLSearchParams(location.hash.slice(1));
const RECOVERY = HASH.get('type') === 'recovery';
const AUTH_ERROR = HASH.get('error_description');

const OUTBOX_KEY = 'budget-outbox-v1'; // פעולות שממתינות לחיבור
const CACHE_KEY = 'budget-cache-v1'; // עותק אחרון של הנתונים, לעבודה בלי קליטה
const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const writeJSON = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const isNetErr = (e) => !navigator.onLine || /fetch|network|load failed|timed? ?out/i.test(e?.message || String(e));
// בקליטה חלשה הספרייה מנסה שוב ושוב – לא מחכים יותר מזה
const withTimeout = (promise, ms) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
]);
const OFFLINE = () => new Error('network offline');
// קריאות בלי ניסיונות חוזרים: אם אין רשת, עוברים מיד לעותק השמור
const noRetry = (q) => (typeof q.retry === 'function' ? q.retry(false) : q);

async function createCloudStore() {
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const must = ({ data, error }) => { if (error) throw error; return data; };
  let uidNow = null;

  /* --- מטמון: אם אין רשת, מחזירים את מה שנטען בפעם האחרונה --- */
  async function cached(key, fn) {
    const k = `${uidNow}:${key}`;
    try {
      if (!navigator.onLine) throw OFFLINE();
      const data = await withTimeout(fn(), 6000);
      const c = readJSON(CACHE_KEY, {}); c[k] = data; writeJSON(CACHE_KEY, c);
      return data;
    } catch (e) {
      const c = readJSON(CACHE_KEY, {});
      if (isNetErr(e) && k in c) return c[k];
      throw e;
    }
  }

  /* --- תור פעולות לשליחה כשהחיבור חוזר --- */
  const outbox = () => readJSON(OUTBOX_KEY, []).filter((o) => o.uid === uidNow);
  const enqueue = (op) => writeJSON(OUTBOX_KEY, [...readJSON(OUTBOX_KEY, []), { ...op, uid: uidNow, at: new Date().toISOString() }]);
  const dequeue = (key) => writeJSON(OUTBOX_KEY, readJSON(OUTBOX_KEY, []).filter((o) => o.key !== key));
  async function runOp(op) {
    if (!navigator.onLine) throw OFFLINE();
    // אם לא הסתיים תוך 8 שניות – נכנס לתור. בטוח לשלוח שוב: הוספה היא upsert, עדכון ומחיקה לפי מזהה
    return withTimeout(runOpNow(op), 8000);
  }
  async function runOpNow(op) {
    const q = sb.from('transactions');
    if (op.op === 'insert') must(await q.upsert({ ...op.data, id: op.id })); // upsert: בטוח גם אם נשלח פעמיים
    else if (op.op === 'update') must(await q.update(op.data).eq('id', op.id));
    else must(await q.delete().eq('id', op.id));
  }
  // אם כבר יש תור – מצטרפים אליו כדי לשמור על הסדר; אחרת מנסים לשלוח מיד
  async function submit(op) {
    op.key = uid();
    if (!outbox().length) {
      try { await runOp(op); return 'sent'; } catch (e) { if (!isNetErr(e)) throw e; }
    }
    enqueue(op);
    flush();
    return 'queued';
  }
  const syncListeners = new Set();
  let flushing = false;
  async function flush() {
    if (flushing || !uidNow || !navigator.onLine) return;
    flushing = true;
    let synced = 0, failed = 0;
    try {
      for (const op of outbox()) {
        try { await runOp(op); synced++; }
        catch (e) { if (isNetErr(e)) break; failed++; console.warn('sync failed, dropping', op, e); }
        dequeue(op.key);
      }
    } finally { flushing = false; }
    if (synced || failed) syncListeners.forEach((f) => f({ synced, failed }));
  }
  window.addEventListener('online', flush);
  setInterval(() => outbox().length && flush(), 30000);

  // מציג את הפעולות שעוד בתור כאילו כבר נשמרו
  function withOutbox(list, walletId, from, to) {
    let out = list.map((t) => ({ ...t }));
    for (const op of outbox()) {
      if (op.op === 'delete') { out = out.filter((t) => t.id !== op.id); continue; }
      const i = out.findIndex((t) => t.id === op.id);
      if (i >= 0) out[i] = { ...out[i], ...op.data, _pending: true };
      else if (op.op === 'insert' && op.data.wallet_id === walletId && op.data.date >= from && op.data.date <= to) {
        out.push({ ...op.data, id: op.id, created_at: op.at, created_by: uidNow, _pending: true });
      }
    }
    return out.sort(byDateDesc);
  }

  const ref = new URL(SUPABASE_URL).hostname.split('.')[0];

  return {
    mode: 'cloud',
    recoveryMode: RECOVERY,
    authError: AUTH_ERROR,
    async getUser() {
      let user = null;
      try {
        const { data, error } = await sb.auth.getSession();
        user = data.session?.user ?? null;
        // בלי קליטה אי אפשר לחדש את הכניסה – ממשיכים עם המשתמש השמור
        if (!user && error && isNetErr(error)) user = readJSON(`sb-${ref}-auth-token`, null)?.user ?? null;
      } catch (e) {
        if (isNetErr(e)) user = readJSON(`sb-${ref}-auth-token`, null)?.user ?? null;
      }
      uidNow = user?.id ?? null;
      if (uidNow) flush();
      return user;
    },
    onAuthChange(cb) {
      sb.auth.onAuthStateChange((event, session) => {
        uidNow = session?.user?.id ?? uidNow;
        cb(session?.user ?? null, event);
      });
    },
    async signIn(email, password) { must(await sb.auth.signInWithPassword({ email, password })); },
    async signUp(email, password) {
      // הקישור במייל האישור יחזיר בדיוק לכתובת שממנה נרשמו (GitHub Pages או מחשב מקומי)
      const emailRedirectTo = location.origin + location.pathname;
      const data = must(await sb.auth.signUp({ email, password, options: { emailRedirectTo } }));
      return data.session ? 'signed-in' : 'confirm-email';
    },
    async resetPassword(email) {
      must(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
    },
    async updatePassword(password) { must(await sb.auth.updateUser({ password })); },
    async signOut() {
      await sb.auth.signOut();
      localStorage.removeItem(CACHE_KEY); // לא משאירים נתונים במכשיר אחרי התנתקות
      uidNow = null;
    },

    async listWallets() { return cached('wallets', async () => must(await noRetry(sb.from('wallets').select('*').order('created_at')))); },
    async createSharedWallet(name) { return must(await sb.rpc('create_shared_wallet', { wallet_name: name })); },
    async joinWallet(code) { return must(await sb.rpc('join_wallet', { code: code.trim() })); },
    async listMembers(walletId) {
      return cached(`members:${walletId}`, async () => must(await sb.rpc('wallet_members_info', { w: walletId })));
    },

    async listCategories(walletId) {
      return cached(`cats:${walletId}`, async () => must(await noRetry(sb.from('categories').select('*').eq('wallet_id', walletId).order('sort'))));
    },
    async saveCategory(cat) {
      const data = pick(cat, CAT_FIELDS);
      if (cat.id) must(await sb.from('categories').update(data).eq('id', cat.id));
      else must(await sb.from('categories').insert(data));
    },
    async deleteCategory(id) { must(await sb.from('categories').delete().eq('id', id)); },

    async listTransactions(walletId, from, to) {
      const rows = await cached(`tx:${walletId}:${from}:${to}`, async () => must(await noRetry(sb.from('transactions').select('*')
        .eq('wallet_id', walletId).gte('date', from).lte('date', to)
        .order('date', { ascending: false }).order('created_at', { ascending: false }))));
      return withOutbox(rows, walletId, from, to);
    },
    async listAllTransactions(walletId) {
      const all = [];
      for (let start = 0; ; start += 1000) {
        const page = must(await sb.from('transactions').select('*').eq('wallet_id', walletId)
          .order('date', { ascending: false }).range(start, start + 999));
        all.push(...page);
        if (page.length < 1000) return all;
      }
    },
    async saveTransaction(tx) {
      const data = pick(tx, TX_FIELDS);
      return submit(tx.id ? { op: 'update', id: tx.id, data } : { op: 'insert', id: uid(), data });
    },
    async deleteTransaction(id) { return submit({ op: 'delete', id }); },
    pendingCount() { return outbox().length; },
    onSync(cb) { syncListeners.add(cb); },

    subscribe(walletId, cb) {
      const filter = `wallet_id=eq.${walletId}`;
      const ch = sb.channel(`wallet-${walletId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions', filter }, cb)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'categories', filter }, cb)
        .subscribe();
      return () => sb.removeChannel(ch);
    },
  };
}

export const store = SUPABASE_URL && SUPABASE_ANON_KEY ? await createCloudStore() : createLocalStore();
