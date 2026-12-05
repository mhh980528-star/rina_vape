begin;

create table public.rina_customers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 240),
  history jsonb not null default '[]'::jsonb check (jsonb_typeof(history) = 'array'),
  total_memo text not null default '',
  first_coupon_on date,
  revision integer not null default 1,
  constraint rina_customers_owner_name unique (owner_id, name)
);

create index rina_customers_owner_id_idx on public.rina_customers (owner_id, id);

alter table public.rina_customers enable row level security;
revoke all on public.rina_customers from public, anon, authenticated;
grant select, delete on public.rina_customers to authenticated;
grant insert (id, name, history, total_memo, first_coupon_on) on public.rina_customers to authenticated;
grant update (name, history, total_memo, first_coupon_on) on public.rina_customers to authenticated;

create policy "Read own customers" on public.rina_customers for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "Add own customers" on public.rina_customers for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "Update own customers" on public.rina_customers for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "Delete own customers" on public.rina_customers for delete to authenticated
  using ((select auth.uid()) = owner_id);

create function public.rina_bump_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  return new;
end;
$$;
revoke all on function public.rina_bump_revision() from public;
create trigger rina_customer_revision before update on public.rina_customers
  for each row execute function public.rina_bump_revision();

commit;
