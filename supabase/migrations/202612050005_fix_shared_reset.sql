create or replace function rina_private.remove_shared_customers(target_id uuid, expected_revision integer)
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
    -- PostgREST requires an explicit predicate even for an authorized reset.
    delete from public.rina_customers where id is not null;
    return true;
  end if;
  delete from public.rina_customers where id = target_id and revision = expected_revision;
  return found;
end;
$$;
