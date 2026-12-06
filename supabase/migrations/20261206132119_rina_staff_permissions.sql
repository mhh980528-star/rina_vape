begin;

-- Deployment must never grant permissions or silently change an existing staff account.
lock table rina_private.customer_staff in access exclusive mode;
do $$
begin
  if exists (select 1 from rina_private.customer_staff) then
    raise exception 'Review existing approved staff before installing the permission switches';
  end if;
end;
$$;

alter table rina_private.customer_staff
  add column db_access boolean not null default false,
  add column create_users boolean not null default false,
  add column edit_users boolean not null default false,
  add column delete_users boolean not null default false;

create or replace function rina_private.customer_role() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not rina_private.has_customer_session() then 'none'
    when exists (select 1 from rina_private.account_admins where user_id = auth.uid()) then 'admin'
    when exists (select 1 from rina_private.customer_staff where user_id = auth.uid() and db_access) then 'staff'
    else 'none'
  end;
$$;

create function rina_private.customer_operation_allowed(operation text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case rina_private.customer_role()
    when 'admin' then true
    when 'staff' then exists (
      select 1 from rina_private.customer_staff where user_id = auth.uid()
      and case operation
        when 'create' then create_users
        when 'edit' then edit_users
        when 'delete' then delete_users
        else false
      end
    )
    else false
  end;
$$;
revoke all on function rina_private.customer_operation_allowed(text) from public, anon, authenticated;
grant execute on function rina_private.customer_operation_allowed(text) to authenticated;

alter policy "Add authorized customers" on public.rina_customers
  with check ((select rina_private.customer_operation_allowed('create')) and created_by = (select auth.uid()));
alter policy "Update authorized customers" on public.rina_customers
  using (
    (select rina_private.customer_role()) = 'admin'
    or ((select rina_private.customer_operation_allowed('edit'))
      and (created_by = (select auth.uid()) or rina_private.customer_assigned(id)))
  )
  with check (
    (select rina_private.customer_role()) = 'admin'
    or ((select rina_private.customer_operation_allowed('edit'))
      and (created_by = (select auth.uid()) or rina_private.customer_assigned(id)))
  );

create or replace function rina_private.remove_shared_customers(target_id uuid, expected_revision integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller_role text := rina_private.customer_role();
begin
  if target_id is null and expected_revision is null then
    if caller_role <> 'admin' then
      raise exception using errcode = '42501', message = 'An administrator session is required to reset customers';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(61205, 1);
    delete from public.rina_customers where id is not null;
    return true;
  end if;
  if target_id is null or expected_revision is null then
    raise exception using errcode = '22023', message = 'A customer ID and revision are required';
  end if;
  if not rina_private.customer_operation_allowed('delete') then
    raise exception using errcode = '42501', message = 'Customer deletion permission is required';
  end if;
  delete from public.rina_customers
    where id = target_id and revision = expected_revision
      and (caller_role = 'admin' or created_by = auth.uid() or rina_private.customer_assigned(id));
  return found;
end;
$$;

create function rina_private.staff_permissions(target_id uuid, permissions jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller_role text;
  allow_db boolean;
  result jsonb;
begin
  if permissions is not null then
    perform pg_catalog.pg_advisory_xact_lock(61205, 1);
  end if;
  caller_role := rina_private.customer_role();

  if target_id is null and permissions is null then
    return jsonb_build_object(
      'role', caller_role,
      'db_access', caller_role in ('admin', 'staff'),
      'create_users', rina_private.customer_operation_allowed('create'),
      'edit_users', rina_private.customer_operation_allowed('edit'),
      'delete_users', rina_private.customer_operation_allowed('delete')
    );
  end if;

  if caller_role <> 'admin' or target_id is null or exists (
    select 1 from rina_private.account_admins where user_id = target_id
  ) then
    raise exception using errcode = '42501', message = 'Administrator permission is required to manage staff access';
  end if;

  perform 1 from auth.users where id = target_id and deleted_at is null
    and not coalesce(is_anonymous, false) and email_confirmed_at is not null
    and (banned_until is null or banned_until <= now()) for share;
  if not found then
    raise exception using errcode = '22023', message = 'Choose a verified, active account';
  end if;

  if permissions is not null then
    if jsonb_typeof(permissions) is distinct from 'object'
       or jsonb_typeof(permissions->'db_access') is distinct from 'boolean'
       or jsonb_typeof(permissions->'create_users') is distinct from 'boolean'
       or jsonb_typeof(permissions->'edit_users') is distinct from 'boolean'
       or jsonb_typeof(permissions->'delete_users') is distinct from 'boolean'
       or permissions - array['db_access', 'create_users', 'edit_users', 'delete_users'] <> '{}'::jsonb then
      raise exception using errcode = '22023', message = 'Invalid staff permission values';
    end if;
    allow_db := (permissions->>'db_access')::boolean;
    insert into rina_private.customer_staff (user_id, db_access, create_users, edit_users, delete_users)
      values (target_id, allow_db, allow_db and (permissions->>'create_users')::boolean,
        allow_db and (permissions->>'edit_users')::boolean, allow_db and (permissions->>'delete_users')::boolean)
      on conflict (user_id) do update set db_access = excluded.db_access, create_users = excluded.create_users,
        edit_users = excluded.edit_users, delete_users = excluded.delete_users;
  end if;

  select jsonb_build_object('db_access', db_access, 'create_users', create_users,
    'edit_users', edit_users, 'delete_users', delete_users)
    into result from rina_private.customer_staff where user_id = target_id;
  return coalesce(result, '{"db_access":false,"create_users":false,"edit_users":false,"delete_users":false}'::jsonb);
end;
$$;

create function public.rina_staff_permissions(target_id uuid default null, permissions jsonb default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select rina_private.staff_permissions(target_id, permissions);
$$;
revoke all on function rina_private.staff_permissions(uuid, jsonb), public.rina_staff_permissions(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function rina_private.staff_permissions(uuid, jsonb), public.rina_staff_permissions(uuid, jsonb)
  to authenticated;

commit;
