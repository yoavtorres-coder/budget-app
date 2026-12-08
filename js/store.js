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

const TX_FIELDS = ['wallet_id', 'kind', 'amount', 'category_id', 'date', 'note', 'method'];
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
    },
    async deleteTransaction(id) {
      db.transactions = db.transactions.filter((t) => t.id !== id);
      persist();
    },
    subscribe(_walletId, cb) { listeners.add(cb); return () => listeners.delete(cb); },
  };
}

/* ---------------- מצב ענן (Supabase) ---------------- */
async function createCloudStore() {
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const must = ({ data, error }) => { if (error) throw error; return data; };

  return {
    mode: 'cloud',
    async getUser() {
      const { data } = await sb.auth.getSession();
      return data.session?.user ?? null;
    },
    onAuthChange(cb) { sb.auth.onAuthStateChange((_event, session) => cb(session?.user ?? null)); },
    async signIn(email, password) { must(await sb.auth.signInWithPassword({ email, password })); },
    async signUp(email, password) {
      // הקישור במייל האישור יחזיר בדיוק לכתובת שממנה נרשמו (GitHub Pages או מחשב מקומי)
      const emailRedirectTo = location.origin + location.pathname;
      const data = must(await sb.auth.signUp({ email, password, options: { emailRedirectTo } }));
      return data.session ? 'signed-in' : 'confirm-email';
    },
    async signOut() { await sb.auth.signOut(); },

    async listWallets() { return must(await sb.from('wallets').select('*').order('created_at')); },
    async createSharedWallet(name) { return must(await sb.rpc('create_shared_wallet', { wallet_name: name })); },
    async joinWallet(code) { return must(await sb.rpc('join_wallet', { code: code.trim() })); },

    async listCategories(walletId) {
      return must(await sb.from('categories').select('*').eq('wallet_id', walletId).order('sort'));
    },
    async saveCategory(cat) {
      const data = pick(cat, CAT_FIELDS);
      if (cat.id) must(await sb.from('categories').update(data).eq('id', cat.id));
      else must(await sb.from('categories').insert(data));
    },
    async deleteCategory(id) { must(await sb.from('categories').delete().eq('id', id)); },

    async listTransactions(walletId, from, to) {
      return must(await sb.from('transactions').select('*').eq('wallet_id', walletId)
        .gte('date', from).lte('date', to)
        .order('date', { ascending: false }).order('created_at', { ascending: false }));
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
      if (tx.id) must(await sb.from('transactions').update(data).eq('id', tx.id));
      else must(await sb.from('transactions').insert(data));
    },
    async deleteTransaction(id) { must(await sb.from('transactions').delete().eq('id', id)); },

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
