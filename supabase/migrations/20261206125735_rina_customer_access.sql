begin;

update public.rina_signup_settings set enabled = false where singleton;
alter table public.rina_signup_settings alter column enabled set default false;

create table rina_private.customer_staff (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table rina_private.customer_assignments (
  user_id uuid not null references rina_private.customer_staff(user_id) on delete cascade,
  customer_id uuid not null references public.rina_customers(id) on delete cascade,
  primary key (user_id, customer_id)
);
create index customer_assignments_customer_id_idx on rina_private.customer_assignments(customer_id);
alter table rina_private.customer_staff enable row level security;
alter table rina_private.customer_assignments enable row level security;
revoke all on rina_private.customer_staff, rina_private.customer_assignments from public, anon, authenticated;

-- Existing customers have no implicit staff owner. New rows are assigned to their creator.
alter table public.rina_customers add column created_by uuid references auth.users(id) on delete set null;
alter table public.rina_customers alter column created_by set default auth.uid();
create index rina_customers_created_by_idx on public.rina_customers(created_by);
revoke select on public.rina_customers from authenticated;
grant select (id, name, history, total_memo, first_coupon_on, revision)
  on public.rina_customers to authenticated;

create function rina_private.customer_role() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not rina_private.has_customer_session() then 'none'
    when exists (select 1 from rina_private.account_admins where user_id = auth.uid()) then 'admin'
    when exists (select 1 from rina_private.customer_staff where user_id = auth.uid()) then 'staff'
    else 'none'
  end;
$$;

create function rina_private.customer_assigned(target_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from rina_private.customer_assignments
    where user_id = auth.uid() and customer_id = target_id
  );
$$;

revoke all on function rina_private.customer_role(), rina_private.customer_assigned(uuid)
  from public, anon, authenticated;
grant execute on function rina_private.customer_role(), rina_private.customer_assigned(uuid)
  to authenticated;

drop policy "Read shared customers" on public.rina_customers;
drop policy "Add shared customers" on public.rina_customers;
drop policy "Update shared customers" on public.rina_customers;

create policy "Read authorized customers" on public.rina_customers for select to authenticated
  using (
    (select rina_private.customer_role()) = 'admin'
    or ((select rina_private.customer_role()) = 'staff'
      and (created_by = (select auth.uid()) or rina_private.customer_assigned(id)))
  );
create policy "Add authorized customers" on public.rina_customers for insert to authenticated
  with check (
    (select rina_private.customer_role()) in ('admin', 'staff')
    and created_by = (select auth.uid())
  );
create policy "Update authorized customers" on public.rina_customers for update to authenticated
  using (
    (select rina_private.customer_role()) = 'admin'
    or ((select rina_private.customer_role()) = 'staff'
      and (created_by = (select auth.uid()) or rina_private.customer_assigned(id)))
  )
  with check (
    (select rina_private.customer_role()) = 'admin'
    or ((select rina_private.customer_role()) = 'staff'
      and (created_by = (select auth.uid()) or rina_private.customer_assigned(id)))
  );

create function public.rina_customer_access() returns text
language sql stable security invoker set search_path = '' as $$
  select rina_private.customer_role();
$$;
revoke all on function public.rina_customer_access() from public, anon, authenticated;
grant execute on function public.rina_customer_access() to authenticated;

create or replace function rina_private.remove_shared_customers(target_id uuid, expected_revision integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if rina_private.customer_role() <> 'admin' then
    raise exception using errcode = '42501', message = 'An administrator session is required to delete customers';
  end if;
  if target_id is null and expected_revision is null then
    perform pg_catalog.pg_advisory_xact_lock(61205, 1);
    delete from public.rina_customers where id is not null;
  elsif target_id is null or expected_revision is null then
    raise exception using errcode = '22023', message = 'A customer ID and revision are required';
  else
    delete from public.rina_customers where id = target_id and revision = expected_revision;
  end if;
  return found or (target_id is null and expected_revision is null);
end;
$$;
revoke all on function rina_private.remove_shared_customers(uuid, integer) from public, anon, authenticated;
revoke all on function public.rina_remove_shared_customers(uuid, integer) from public, anon, authenticated;
grant execute on function rina_private.remove_shared_customers(uuid, integer) to authenticated;
grant execute on function public.rina_remove_shared_customers(uuid, integer) to authenticated;

create function rina_private.export_customers(after_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if rina_private.customer_role() <> 'admin' then
    raise exception using errcode = '42501', message = 'An administrator session is required to export customers';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(customer) order by customer.id)
    from (
      select id, name, history, total_memo, first_coupon_on
      from public.rina_customers
      where after_id is null or id > after_id
      order by id limit 50
    ) customer
  ), '[]'::jsonb);
end;
$$;

create function public.rina_export_customers(after_id uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select rina_private.export_customers(after_id);
$$;
revoke all on function rina_private.export_customers(uuid), public.rina_export_customers(uuid)
  from public, anon, authenticated;
grant execute on function rina_private.export_customers(uuid), public.rina_export_customers(uuid)
  to authenticated;

commit;
