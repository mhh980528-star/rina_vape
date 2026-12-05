begin;

-- Claim the table before replacing its ownership rules. A duplicate name
-- aborts the migration rather than merging unrelated customers.
lock table public.rina_customers in access exclusive mode;
alter table public.rina_customers add constraint rina_customers_name_key unique (name);

create function rina_private.has_customer_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id = s.user_id
    where s.user_id = auth.uid() and s.id::text = auth.jwt()->>'session_id'
      and (s.not_after is null or s.not_after > now())
      and u.deleted_at is null and not coalesce(u.is_anonymous, false)
      and (u.banned_until is null or u.banned_until <= now())
  );
$$;
revoke all on function rina_private.has_customer_session() from public, anon, authenticated;
grant execute on function rina_private.has_customer_session() to authenticated;

drop policy "Read own customers" on public.rina_customers;
drop policy "Add own customers" on public.rina_customers;
drop policy "Update own customers" on public.rina_customers;
drop policy "Delete own customers" on public.rina_customers;
alter table public.rina_customers drop column owner_id;
revoke delete on public.rina_customers from authenticated;

create policy "Read shared customers" on public.rina_customers for select to authenticated
  using ((select rina_private.has_customer_session()));
create policy "Add shared customers" on public.rina_customers for insert to authenticated
  with check ((select rina_private.has_customer_session()));
create policy "Update shared customers" on public.rina_customers for update to authenticated
  using ((select rina_private.has_customer_session()))
  with check ((select rina_private.has_customer_session()));

create function rina_private.remove_shared_customers(target_id uuid, expected_revision integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not rina_private.has_customer_session() then
    raise exception using errcode = '42501', message = 'A live account session is required';
  end if;
  if target_id is null and expected_revision is null then
    perform pg_catalog.pg_advisory_xact_lock(61205, 1);
    if rina_private.manage_accounts('access', null, null) is distinct from 'true'::jsonb then
      raise exception using errcode = '42501', message = 'An administrator session is required to reset shared data';
    end if;
    delete from public.rina_customers;
    return true;
  end if;
  delete from public.rina_customers where id = target_id and revision = expected_revision;
  return found;
end;
$$;
revoke all on function rina_private.remove_shared_customers(uuid, integer) from public, anon, authenticated;
grant execute on function rina_private.remove_shared_customers(uuid, integer) to authenticated;

create function public.rina_remove_shared_customers(
  target_id uuid default null, expected_revision integer default null
) returns boolean language sql security invoker set search_path = '' as $$
  select rina_private.remove_shared_customers(target_id, expected_revision);
$$;
revoke all on function public.rina_remove_shared_customers(uuid, integer) from public, anon, authenticated;
grant execute on function public.rina_remove_shared_customers(uuid, integer) to authenticated;

commit;
