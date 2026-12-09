-- סכמת מסד הנתונים של "התקציב שלי".
-- להרצה פעם אחת: Supabase → SQL Editor → New query → להדביק את כל הקובץ → Run.

-- ---------- טבלאות ----------
create table public.wallets (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  type        text not null check (type in ('personal', 'shared')),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  invite_code text unique default upper(substr(md5(random()::text), 1, 8)),
  created_at  timestamptz not null default now()
);

create table public.wallet_members (
  wallet_id uuid not null references public.wallets (id) on delete cascade,
  user_id   uuid not null references auth.users (id) on delete cascade,
  primary key (wallet_id, user_id)
);

create table public.categories (
  id        uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.wallets (id) on delete cascade,
  name      text not null,
  kind      text not null check (kind in ('expense', 'income')),
  icon      text,
  color     text,
  budget    numeric(12, 2) check (budget is null or budget > 0),
  sort      int not null default 0
);

create table public.transactions (
  id          uuid primary key default gen_random_uuid(),
  wallet_id   uuid not null references public.wallets (id) on delete cascade,
  kind        text not null check (kind in ('expense', 'income')),
  amount      numeric(12, 2) not null check (amount > 0),
  category_id uuid references public.categories (id) on delete set null,
  date        date not null default current_date,
  note        text,
  method      text check (method in ('cash', 'credit', 'bit', 'transfer')),
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

create index on public.categories (wallet_id);
create index on public.transactions (wallet_id, date desc);
create index on public.wallet_members (user_id);

-- ---------- הרשאות: כל אחד רואה רק ארנקים שהוא חבר בהם ----------
create or replace function public.is_member(w uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.wallet_members where wallet_id = w and user_id = auth.uid());
$$;

alter table public.wallets        enable row level security;
alter table public.wallet_members enable row level security;
alter table public.categories     enable row level security;
alter table public.transactions   enable row level security;

create policy "members read wallet"   on public.wallets for select using (public.is_member(id));
create policy "members rename wallet" on public.wallets for update using (public.is_member(id)) with check (public.is_member(id));

create policy "members see members" on public.wallet_members for select using (public.is_member(wallet_id));

create policy "members manage categories" on public.categories for all
  using (public.is_member(wallet_id)) with check (public.is_member(wallet_id));

create policy "members manage transactions" on public.transactions for all
  using (public.is_member(wallet_id)) with check (public.is_member(wallet_id));

-- ---------- קטגוריות ברירת מחדל (תואם ל-js/categories.js) ----------
create or replace function public.seed_categories(w uuid)
returns void language sql security definer set search_path = public as $$
  insert into public.categories (wallet_id, name, kind, icon, color, sort) values
    (w, 'מזון', 'expense', '🛒', '#4CB98F', 0),
    (w, 'מסעדות', 'expense', '🍔', '#F4A261', 1),
    (w, 'אלכוהול', 'expense', '🍷', '#A23B5B', 2),
    (w, 'דלק ותחבורה', 'expense', '⛽', '#5B8DEF', 3),
    (w, 'דיור', 'expense', '🏠', '#E76F51', 4),
    (w, 'חשבונות', 'expense', '💡', '#E9B949', 5),
    (w, 'בילויים', 'expense', '🎉', '#B57EDC', 6),
    (w, 'קניות', 'expense', '🛍️', '#EF7EB0', 7),
    (w, 'בריאות', 'expense', '💊', '#3FB6D9', 8),
    (w, 'מנויים', 'expense', '📱', '#7D8BA6', 9),
    (w, 'אחר', 'expense', '📦', '#A3B18A', 10),
    (w, 'משכורת', 'income', '💼', '#2A9D8F', 11),
    (w, 'bit / העברה', 'income', '📲', '#5B8DEF', 12),
    (w, 'מזומן', 'income', '💵', '#7FB77E', 13),
    (w, 'אחר', 'income', '✨', '#B8A1E3', 14);
$$;
revoke execute on function public.seed_categories(uuid) from public, anon, authenticated;

-- ---------- משתמש חדש מקבל ארנק אישי אוטומטית ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare w uuid;
begin
  insert into public.wallets (name, type, owner_id) values ('אישי', 'personal', new.id) returning id into w;
  insert into public.wallet_members (wallet_id, user_id) values (w, new.id);
  perform public.seed_categories(w);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- ארנק משק בית: יצירה והצטרפות עם קוד ----------
create or replace function public.create_shared_wallet(wallet_name text default 'משק בית')
returns public.wallets language plpgsql security definer set search_path = public as $$
declare w public.wallets;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.wallets (name, type, owner_id) values (wallet_name, 'shared', auth.uid()) returning * into w;
  insert into public.wallet_members (wallet_id, user_id) values (w.id, auth.uid());
  perform public.seed_categories(w.id);
  return w;
end;
$$;

create or replace function public.join_wallet(code text)
returns public.wallets language plpgsql security definer set search_path = public as $$
declare w public.wallets;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into w from public.wallets where invite_code = upper(trim(code)) and type = 'shared';
  if w.id is null then raise exception 'invalid invite code'; end if;
  insert into public.wallet_members (wallet_id, user_id) values (w.id, auth.uid()) on conflict do nothing;
  return w;
end;
$$;

revoke execute on function public.create_shared_wallet(text) from public, anon;
revoke execute on function public.join_wallet(text) from public, anon;
grant execute on function public.create_shared_wallet(text) to authenticated;
grant execute on function public.join_wallet(text) to authenticated;

-- ---------- מי חבר בארנק (כדי להציג מי הוסיף כל תנועה). רק חבר בארנק יכול לראות ----------
create or replace function public.wallet_members_info(w uuid)
returns table (user_id uuid, email text) language sql stable security definer set search_path = public as $$
  select m.user_id, u.email::text
  from public.wallet_members m join auth.users u on u.id = m.user_id
  where m.wallet_id = w and public.is_member(w);
$$;
revoke execute on function public.wallet_members_info(uuid) from public, anon;
grant execute on function public.wallet_members_info(uuid) to authenticated;

-- ---------- הרשאות טבלה למשתמשים מחוברים (RLS מגביל לאילו שורות) ----------
grant usage on schema public to authenticated;
grant select on public.wallets, public.wallet_members to authenticated;
grant update (name) on public.wallets to authenticated;
grant select, insert, update, delete on public.categories, public.transactions to authenticated;
grant execute on function public.is_member(uuid) to authenticated;

-- ---------- עדכונים בזמן אמת (סנכרון בין מכשירים ובין בני הזוג) ----------
alter publication supabase_realtime add table public.transactions, public.categories;

-- ---------- עדכון: מי שילם על הוצאה בארנק משק הבית ----------
alter table public.transactions add column if not exists paid_by text check (paid_by is null or char_length(paid_by) <= 30);

-- ---------- עדכון: קטגוריית אלכוהול (אחרי מסעדות) בכל הארנקים הקיימים ----------
update public.categories c set sort = sort + 1
  where sort >= 2 and not exists (select 1 from public.categories x where x.wallet_id = c.wallet_id and x.name = 'אלכוהול');
insert into public.categories (wallet_id, name, kind, icon, color, sort)
  select w.id, 'אלכוהול', 'expense', '🍷', '#A23B5B', 2 from public.wallets w
  where not exists (select 1 from public.categories x where x.wallet_id = w.id and x.name = 'אלכוהול');
