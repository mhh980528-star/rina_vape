begin;

alter table rina_private.customer_staff
  add column is_deputy boolean not null default false,
  add constraint deputy_has_customer_permissions
    check (not is_deputy or (db_access and create_users and edit_users and delete_users));

create or replace function rina_private.customer_role() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not rina_private.has_customer_session() then 'none'
    when exists (select 1 from rina_private.account_admins where user_id = auth.uid()) then 'admin'
    else coalesce((
      select case when is_deputy then 'deputy' else 'staff' end
      from rina_private.customer_staff where user_id = auth.uid() and db_access
    ), 'none')
  end;
$$;

create or replace function rina_private.customer_operation_allowed(operation text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case rina_private.customer_role()
    when 'admin' then true
    when 'deputy' then operation in ('create', 'edit', 'delete')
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

alter policy "Read authorized customers" on public.rina_customers
  using (
    (select rina_private.customer_role()) in ('admin', 'deputy')
    or ((select rina_private.customer_role()) = 'staff'
      and (created_by = (select auth.uid()) or rina_private.customer_assigned(id)))
  );

alter policy "Update authorized customers" on public.rina_customers
  using (
    (select rina_private.customer_role()) in ('admin', 'deputy')
    or ((select rina_private.customer_operation_allowed('edit'))
      and (created_by = (select auth.uid()) or rina_private.customer_assigned(id)))
  )
  with check (
    (select rina_private.customer_role()) in ('admin', 'deputy')
    or ((select rina_private.customer_operation_allowed('edit'))
      and (created_by = (select auth.uid()) or rina_private.customer_assigned(id)))
  );

create or replace function rina_private.remove_shared_customers(target_id uuid, expected_revision integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if target_id is null and expected_revision is null then
    perform pg_catalog.pg_advisory_xact_lock(61205, 1);
    if rina_private.customer_role() <> 'admin' then
      raise exception using errcode = '42501', message = 'An administrator session is required to reset customers';
    end if;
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
      and (rina_private.customer_role() in ('admin', 'deputy')
        or created_by = auth.uid() or rina_private.customer_assigned(id));
  return found;
end;
$$;

create or replace function rina_private.staff_permissions(target_id uuid, permissions jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller_role text;
  requested_role text;
  target_role text;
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
      'db_access', caller_role <> 'none',
      'create_users', rina_private.customer_operation_allowed('create'),
      'edit_users', rina_private.customer_operation_allowed('edit'),
      'delete_users', rina_private.customer_operation_allowed('delete')
    );
  end if;

  if caller_role <> 'admin' or target_id is null or target_id = auth.uid() then
    raise exception using errcode = '42501', message = 'An administrator can only manage other accounts';
  end if;

  perform 1 from auth.users where id = target_id and deleted_at is null
    and not coalesce(is_anonymous, false) and email_confirmed_at is not null
    and (banned_until is null or banned_until <= now()) for share;
  if not found then
    raise exception using errcode = '22023', message = 'Choose a verified, active account';
  end if;

  if exists (select 1 from rina_private.account_admins where user_id = target_id) then
    target_role := 'admin';
  end if;

  if permissions is not null then
    if jsonb_typeof(permissions) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'Invalid staff permission values';
    end if;

    if permissions ? 'role' then
      requested_role := permissions->>'role';
      if requested_role is null or requested_role not in ('admin', 'deputy', 'none')
         or permissions - 'role' <> '{}'::jsonb then
        raise exception using errcode = '22023', message = 'Invalid account role';
      end if;
      if requested_role = 'admin' then
        insert into rina_private.account_admins (user_id) values (target_id)
          on conflict (user_id) do nothing;
      elsif target_role = 'admin' then
        delete from rina_private.account_admins where user_id = target_id;
      end if;
      target_role := requested_role;
      allow_db := requested_role = 'deputy';
      permissions := jsonb_build_object('create_users', allow_db, 'edit_users', allow_db, 'delete_users', allow_db);
    else
      if target_role = 'admin' then
        raise exception using errcode = '22023', message = 'Choose an account role to change administrator access';
      end if;
      if jsonb_typeof(permissions->'db_access') is distinct from 'boolean'
         or jsonb_typeof(permissions->'create_users') is distinct from 'boolean'
         or jsonb_typeof(permissions->'edit_users') is distinct from 'boolean'
         or jsonb_typeof(permissions->'delete_users') is distinct from 'boolean'
         or permissions - array['db_access', 'create_users', 'edit_users', 'delete_users'] <> '{}'::jsonb then
        raise exception using errcode = '22023', message = 'Invalid staff permission values';
      end if;
      allow_db := (permissions->>'db_access')::boolean;
    end if;

    insert into rina_private.customer_staff (user_id, db_access, create_users, edit_users, delete_users, is_deputy)
      values (target_id, allow_db, allow_db and (permissions->>'create_users')::boolean,
        allow_db and (permissions->>'edit_users')::boolean, allow_db and (permissions->>'delete_users')::boolean,
        coalesce(requested_role = 'deputy', false))
      on conflict (user_id) do update set db_access = excluded.db_access, create_users = excluded.create_users,
        edit_users = excluded.edit_users, delete_users = excluded.delete_users, is_deputy = excluded.is_deputy;
  end if;

  if target_role = 'admin' then
    return '{"role":"admin","db_access":true,"create_users":true,"edit_users":true,"delete_users":true}'::jsonb;
  end if;
  select jsonb_build_object(
    'role', case when is_deputy then 'deputy' when db_access then 'staff' else 'none' end,
    'db_access', db_access, 'create_users', create_users, 'edit_users', edit_users, 'delete_users', delete_users
  ) into result from rina_private.customer_staff where user_id = target_id;
  return coalesce(result, '{"role":"none","db_access":false,"create_users":false,"edit_users":false,"delete_users":false}'::jsonb);
end;
$$;

commit;
