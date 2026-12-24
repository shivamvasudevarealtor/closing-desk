-- Automatic nightly backup, kept inside the database (the free plan has none of its own).
-- One copy a night per owner: contacts, settings, and the Tasks, Builders and other documents.
-- Kept: the last 14 nights, plus the first copy of each of the last 3 months.
-- The app can only read its owner's copies. Nothing signed in can change or delete them.
create table if not exists public.backups (
  owner uuid not null,
  day date not null,
  made timestamptz not null default now(),
  contacts integer not null,
  data jsonb not null,
  primary key (owner, day)
);
alter table public.backups enable row level security;
revoke all on public.backups from public, anon, authenticated;
grant select on public.backups to authenticated;
drop policy if exists "owner can read" on public.backups;
create policy "owner can read" on public.backups for select to authenticated using (owner = (select auth.uid()));

create or replace function public.make_backups() returns integer
language plpgsql security invoker set search_path = '' as $$
declare d date := (now() at time zone 'America/Edmonton')::date; n integer;
begin
  insert into public.backups (owner, day, contacts, data)
  select o.owner, d, (select count(*) from public.contacts c where c.owner = o.owner),
    jsonb_build_object(
      'format', 'closing-desk-backup', 'version', 1, 'exported', now(),
      'settings', (select s.data from public.settings s where s.owner = o.owner and s.id = 'main'),
      'contacts', coalesce((select jsonb_agg(c.data || jsonb_build_object('id', c.id) order by c.id) from public.contacts c where c.owner = o.owner), '[]'::jsonb),
      'docs', coalesce((select jsonb_object_agg(x.id, x.data) from public.os_docs x where x.owner = o.owner), '{}'::jsonb))
  from (select distinct c.owner from public.contacts c) o
  on conflict (owner, day) do nothing;
  get diagnostics n = row_count;
  delete from public.backups b
  where b.day < d - 14
    and not (b.day >= (date_trunc('month', d) - interval '3 months')::date
      and b.day = (select min(m.day) from public.backups m where m.owner = b.owner and date_trunc('month', m.day) = date_trunc('month', b.day)));
  return n;
end $$;
revoke execute on function public.make_backups() from public, anon, authenticated;

-- 08:30 UTC is 1:30 or 2:30 at night in Calgary.
select cron.schedule('nightly-backup', '30 8 * * *', 'select public.make_backups()');
